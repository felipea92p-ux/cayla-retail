-- ============================================================================
-- 20261223222000 — «Cuadrar depósitos» no da por guardado un envío anterior cuando lo nuevo es distinto
--
-- DOS FALLOS, de la misma familia que arregló 20261223213000 en «Depósito de la máquina» (20261106012000, ADR-0552):
--   1. `cuadrar_deposito_maquina` devolvía el depósito que ya tenía ese token sin mirar la máquina, los días ni el neto, y la web
--      guarda un token por máquina mientras la hoja está abierta. Un envío sin respuesta, un día más que vence y otro clic: «Depósito
--      cuadrado», con el día nuevo sin registrar. Lo mismo con un depósito ya deshecho: se anunciaba como recién cuadrado.
--   2. `reemplazar_deposito_estimado` devolvía lo que ya había reemplazado sin mirar el monto, la fecha ni la nota: la persona
--      corregía el monto y creía guardado el nuevo. Igual para otra hoja u otra persona con la pantalla vieja.
--
-- CONTRATO (Liskov)
--   PROMETE: el mismo envío con el mismo contenido devuelve lo de siempre (doble clic). Con otro contenido se rechaza
--            (`token_reusado`). Un depósito deshecho no vuelve como recién hecho (`deposito_deshecho`). Un estimado ya cambiado solo se
--            «repite» si lo que se manda es lo que quedó guardado; si no, `ya_reemplazado`, venga del envío que venga.
--   ASUME:   `fn_intento_con_huella` (20261013200000) y que la nota guardada es la que se manda, sin espacios a los lados, o
--            «Depósito real» si viene vacía.
--   FALLA:   sin token no se compara el envío; el estimado ya cambiado se sigue comparando con lo guardado.
--   NO HACE: no cambia firmas, tablas ni datos.
--
-- CÓMO. Reemplazos anclados sobre las funciones VIVAS (`pg_temp.reemplazar`, el patrón de 20261127150000): aborta sin cambiar nada si
-- el texto que espera no está exactamente una vez. Una sola parte, sin `alter`, políticas ni triggers. Se puede pegar dos veces.
-- CÓMO VERIFICAR. node scripts/pruebas/cuadrar_mismo_envio.mjs
-- CÓMO SE PEGA. Entera, en cualquier orden respecto de publicar la web: la web de antes muestra el mensaje de la base y la nueva con
-- la base vieja sigue como hoy. Pide 20261223213000 solo por el orden de la fila; no depende de ella.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function pg_temp.reemplazar(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> p_veces then
    raise exception '% cambió desde que se escribió esta migración: se esperaban % apariciones de «%» y hay %. Regenera el reemplazo desde su definición real.',
      p_firma, p_veces, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ---------- 1. Cuadrar: la máquina, los días y el neto son el contenido ----------
select pg_temp.reemplazar('retail.cuadrar_deposito_maquina(uuid,text[],numeric,uuid)',
$a$  if p_token is not null then
    v_mov := (select d.id from retail.movimientos_dinero d where d.token_cliente = p_token);
    if v_mov is not null then
      return v_mov;
    end if;
  end if;$a$,
$n$  -- El mismo envío solo vale para lo mismo: otra máquina, otros días u otro neto no son el depósito de antes.
  perform retail.fn_intento_con_huella('cuadrar_deposito_maquina', p_token, md5(row(p_cuenta_id,
    (select array_agg(c order by c) from unnest(p_claves) c), round(p_neto, 2))::text));
  if p_token is not null then
    v_mov := (select d.id from retail.movimientos_dinero d where d.token_cliente = p_token);
    if v_mov is not null then
      if (select d.estado from retail.movimientos_dinero d where d.id = v_mov) <> 'vigente' then
        raise exception 'Ese depósito ya se deshizo. Cierra la hoja y vuelve a cuadrarlo.' using errcode = 'P0001', hint = 'deposito_deshecho';
      end if;
      return v_mov;
    end if;
  end if;$n$, 1);

-- ---------- 2. Cambiar el estimado por lo real: el monto, la fecha y la nota son el contenido ----------
select pg_temp.reemplazar('retail.reemplazar_deposito_estimado(uuid,numeric,date,text,uuid)',
$a$  perform pg_advisory_xact_lock(hashtextextended('pos_estimado:' || p_movimiento_id::text, 0));$a$,
$n$  perform pg_advisory_xact_lock(hashtextextended('pos_estimado:' || p_movimiento_id::text, 0));
  -- El mismo envío solo vale para lo mismo: corregido el monto, la fecha o la nota, ya no es el de antes.
  perform retail.fn_intento_con_huella('reemplazar_deposito_estimado', p_token, md5(row(p_movimiento_id, round(p_neto, 2), p_fecha,
    nullif(btrim(p_referencia), ''))::text));$n$, 1);

-- Con otro envío (hoja reabierta, otra persona) la huella no alcanza: se compara con lo que de verdad quedó guardado.
select pg_temp.reemplazar('retail.reemplazar_deposito_estimado(uuid,numeric,date,text,uuid)',
$a$  if v_e.reemplazado_por is not null then
    return v_e.reemplazado_por;
  end if;$a$,
$n$  if v_e.reemplazado_por is not null then
    -- Ya se cambió: repetirlo solo vale si lo que se manda es lo que quedó guardado.
    if (select d.estado from retail.movimientos_dinero d where d.id = v_e.reemplazado_por) <> 'vigente' then
      raise exception 'El depósito real que se registró ya se deshizo. Cierra la hoja y vuelve a registrarlo.'
        using errcode = 'P0001', hint = 'deposito_deshecho';
    end if;
    if not exists (select 1 from retail.movimientos_dinero d, retail.movimientos_dinero o
                    where d.id = v_e.reemplazado_por and o.id = p_movimiento_id
                      and d.monto = round(p_neto, 2) and d.fecha = coalesce(p_fecha, o.fecha)
                      and d.referencia = coalesce(nullif(trim(p_referencia), ''), 'Depósito real')) then
      raise exception 'Ese estimado ya se cambió por S/ %, y esto es distinto. Cierra la hoja y revísalo en los movimientos.',
        to_char((select d.monto from retail.movimientos_dinero d where d.id = v_e.reemplazado_por), 'FM999G999G990D00')
        using errcode = 'P0001', hint = 'ya_reemplazado';
    end if;
    return v_e.reemplazado_por;
  end if;$n$, 1);

reset lock_timeout;
