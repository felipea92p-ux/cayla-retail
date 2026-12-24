-- ============================================================================
-- 20261223213000 — Al guardar en «Depósito de la máquina», no se toma otro envío por el mismo ni se suma lo que no se vio
--
-- DOS FALLOS, los dos anteriores al PR del 2026-12-23:
--   1. POR DÍAS la base suma lo cobrado al guardar (`fn_pos_pendientes`). Un cobro de un día marcado que entraba entre abrir la hoja
--      y guardar subía la comisión sin que la hoja la mostrara.
--   2. LA HOJA MANDA UN SOLO TOKEN mientras está abierta. Si un envío quedaba sin respuesta y la persona cambiaba de máquina o de monto
--      y volvía a tocar «Registrar», recibía el depósito anterior como si fuera el nuevo. Lo mismo, por la misma razón, en las otras
--      ramas de la hoja: Pagar a SUNAT con otro reparto (además sumaba líneas al pago anterior: las líneas quedaban por más que el
--      movimiento), la planilla con otra parte o mes, y un retiro con otra persona u otra aliada.
--
-- CONTRATO (Liskov)
--   PROMETE: con la cabecera `x-cobrado-visto`, `registrar_abono_pos` no guarda si los días marcados suman otra cosa (`P0001`, hint
--            `cobrado_cambio`). El mismo token con el mismo contenido devuelve lo mismo que hoy (doble clic); con otro contenido, o para
--            otra clase de movimiento, se rechaza (`token_reusado`); un depósito deshecho ya no vuelve como recién hecho
--            (`deposito_deshecho`).
--   ASUME:   `fn_intento_con_huella` (20261013200000) y la pantalla manda lo que sumaban los días marcados en `x-cobrado-visto`.
--   FALLA:   sin la cabecera («Cuadrar depósitos», la web de antes) no se compara lo visto: sigue como hoy.
--   NO HACE: no cambia firmas, tablas ni datos; no toca «Cuadrar depósitos» (compara lo visto por su cuenta).
--
-- DECIDÍ una cabecera para lo visto, como `x-se-la-lleva` (ADR-0713): un parámetro nuevo obliga a borrar y recrear la función y deja
-- la web sin depositar si se publica antes de pegar esto. Para el token, la huella de siempre (ADR-0398) más una comprobación de que el
-- movimiento del token es de la misma clase.
--
-- CÓMO. Reemplazos anclados sobre las funciones VIVAS (`pg_temp.reemplazar`, el patrón de 20261127150000): aborta sin cambiar nada si
-- el texto que espera no está exactamente una vez. Una sola parte, sin `alter`, políticas ni triggers. Se puede pegar dos veces.
-- CÓMO VERIFICAR. node scripts/pruebas/deposito_guardado.mjs
-- CÓMO SE PEGA. Entera, en cualquier orden respecto de publicar la web: la web de antes no manda la cabecera (no se compara lo visto)
-- y la web nueva con la base vieja funciona (la cabecera se ignora).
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

-- ---------- 1. Depósito por días: su huella, su clase y lo que se vio ----------
select pg_temp.reemplazar('retail.registrar_abono_pos(uuid,uuid,date,numeric,text[],text,uuid)',
$a$    perform pg_advisory_xact_lock(hashtextextended('movimientos_dinero:' || p_token::text, 0));$a$,
$n$    -- El mismo token solo vale para el mismo contenido: otro monto, otra máquina u otros días no son el mismo depósito.
    perform retail.fn_intento_con_huella('registrar_abono_pos', p_token, md5(row(p_cuenta_id, p_banco_id, p_fecha, v_neto,
      (select array_agg(c order by c) from unnest(v_claves) c), nullif(btrim(p_referencia), ''))::text));
    perform pg_advisory_xact_lock(hashtextextended('movimientos_dinero:' || p_token::text, 0));$n$, 1);

select pg_temp.reemplazar('retail.registrar_abono_pos(uuid,uuid,date,numeric,text[],text,uuid)',
$a$    if found then
      return (select jsonb_build_object('movimiento_id', d.id, 'neto', d.monto,$a$,
$n$    if found then
      if (select d.estado from retail.movimientos_dinero d where d.id = v_id) <> 'vigente' then
        raise exception 'Ese depósito ya se deshizo. Cierra la hoja y vuelve a registrarlo.' using errcode = 'P0001', hint = 'deposito_deshecho';
      end if;
      -- El token pudo gastarse en otra clase de movimiento (la persona cambió «Qué pasó»): eso no es este depósito.
      if not exists (select 1 from retail.pos_abonos_lotes a where a.movimiento_dinero_id = v_id)
         or exists (select 1 from retail.pos_abonos_pagos a where a.movimiento_dinero_id = v_id) then
        raise exception 'Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar.'
          using errcode = 'P0001', hint = 'token_reusado';
      end if;
      return (select jsonb_build_object('movimiento_id', d.id, 'neto', d.monto,$n$, 1);

select pg_temp.reemplazar('retail.registrar_abono_pos(uuid,uuid,date,numeric,text[],text,uuid)',
$a$  v_comision numeric;
  v_id uuid;$a$,
$n$  v_comision numeric;
  v_visto numeric;
  v_id uuid;$n$, 1);

select pg_temp.reemplazar('retail.registrar_abono_pos(uuid,uuid,date,numeric,text[],text,uuid)',
$a$  v_comision := round(v_bruto - v_neto, 2);$a$,
$n$  -- Lo que se confirma es lo que se vio: la pantalla manda cuánto sumaban los días marcados (`x-cobrado-visto`). Si entró o salió un
  -- cobro mientras tanto, la comisión saldría distinta sin que nadie la haya visto. Sin la cabecera no se compara.
  v_visto := (nullif(current_setting('request.headers', true), '')::json ->> 'x-cobrado-visto')::numeric;
  if v_visto is not null and abs(v_bruto - v_visto) >= 0.005 then
    raise exception 'Lo cobrado de esos días cambió: ahora suman S/ %, no S/ %. Míralo y vuelve a registrar.',
      to_char(v_bruto, 'FM999G999G990D00'), to_char(v_visto, 'FM999G999G990D00') using errcode = 'P0001', hint = 'cobrado_cambio';
  end if;
  v_comision := round(v_bruto - v_neto, 2);$n$, 1);

-- ---------- 2. Depósito pago por pago: su huella y su clase ----------
select pg_temp.reemplazar('retail.registrar_abono_pos_pagos(uuid,uuid,date,numeric,jsonb,text,uuid)',
$a$    perform pg_advisory_xact_lock(hashtextextended('movimientos_dinero:' || p_token::text, 0));$a$,
$n$    -- El mismo token solo vale para el mismo contenido (los pagos, en cualquier orden).
    perform retail.fn_intento_con_huella('registrar_abono_pos_pagos', p_token, md5(row(p_cuenta_id, p_banco_id, p_fecha, v_neto,
      case when jsonb_typeof(p_pagos) = 'array'
           then (select jsonb_agg(x order by x ->> 'origen', x ->> 'origen_id') from jsonb_array_elements(p_pagos) x)
           else p_pagos end,
      nullif(btrim(p_referencia), ''))::text));
    perform pg_advisory_xact_lock(hashtextextended('movimientos_dinero:' || p_token::text, 0));$n$, 1);

select pg_temp.reemplazar('retail.registrar_abono_pos_pagos(uuid,uuid,date,numeric,jsonb,text,uuid)',
$a$    if v_id is not null then
      return (select jsonb_build_object('movimiento_id', d.id, 'neto', d.monto,$a$,
$n$    if v_id is not null then
      if (select d.estado from retail.movimientos_dinero d where d.id = v_id) <> 'vigente' then
        raise exception 'Ese depósito ya se deshizo. Cierra la hoja y vuelve a registrarlo.' using errcode = 'P0001', hint = 'deposito_deshecho';
      end if;
      if not exists (select 1 from retail.pos_abonos_pagos a where a.movimiento_dinero_id = v_id) then
        raise exception 'Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar.'
          using errcode = 'P0001', hint = 'token_reusado';
      end if;
      return (select jsonb_build_object('movimiento_id', d.id, 'neto', d.monto,$n$, 1);

-- ---------- 3. Pagar a SUNAT: las líneas también son el contenido ----------
select pg_temp.reemplazar('retail.registrar_pago_sunat(uuid,date,jsonb,text,uuid)',
$a$  v_total := (select sum((l ->> 'monto')::numeric) from jsonb_array_elements(p_lineas) l);$a$,
$n$  -- El total y la nota no dicen qué mes ni cuánto de IGV o de renta: sin las líneas en la huella, el pago anterior recibía las nuevas.
  perform retail.fn_intento_con_huella('registrar_pago_sunat', p_token, md5(row(p_cuenta_id, p_fecha,
    (select jsonb_agg(l order by l ->> 'mes', l ->> 'concepto') from jsonb_array_elements(p_lineas) l), nullif(btrim(p_referencia), ''))::text));
  v_total := (select sum((l ->> 'monto')::numeric) from jsonb_array_elements(p_lineas) l);$n$, 1);

-- ---------- 4. La planilla: la parte y el mes también son el contenido ----------
select pg_temp.reemplazar('retail.registrar_pago_de_planilla(uuid,date,numeric,text,date,text,uuid)',
$a$  v_mov := retail.registrar_movimiento_dinero('pago_planilla',$a$,
$n$  perform retail.fn_intento_con_huella('registrar_pago_de_planilla', p_token,
    md5(row(p_cuenta_id, p_fecha, p_monto, p_concepto, p_mes, nullif(btrim(p_referencia), ''))::text));
  -- Los sueldos se guardan sin concepto (van por el movimiento de siempre): si este token ya guardó unos, no es este pago.
  if p_token is not null and exists (
    select 1 from retail.movimientos_dinero d where d.token_cliente = p_token
       and not exists (select 1 from retail.planilla_pagos_concepto c where c.movimiento_id = d.id)) then
    raise exception 'Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar.'
      using errcode = 'P0001', hint = 'token_reusado';
  end if;
  v_mov := retail.registrar_movimiento_dinero('pago_planilla',$n$, 1);

-- ---------- 5. El movimiento de siempre: quién se la lleva y la aliada, que viajan en cabeceras ----------
-- Va DESPUÉS de la huella de siempre, no antes: así su bloque (comentario y `perform`, ADR-0412) sigue entero para quien lo busca.
select pg_temp.reemplazar('retail.registrar_movimiento_dinero(text,numeric,uuid,uuid,date,text,numeric,uuid,uuid,uuid)',
$a$p_comision, p_caja_id, p_caja_movimiento_id)::text));$a$,
$n$p_comision, p_caja_id, p_caja_movimiento_id)::text));
  -- Quién se lleva la plata (`x-se-la-lleva`) y a qué aliada se paga (`x-aliada`) viajan en cabeceras: también son el contenido.
  -- Con su propia operación, para no cambiar la huella de los envíos de antes.
  perform retail.fn_intento_con_huella('registrar_movimiento_dinero:cabeceras', p_token, md5(row(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-se-la-lleva',
    nullif(current_setting('request.headers', true), '')::json ->> 'x-aliada')::text));$n$, 1);

reset lock_timeout;
