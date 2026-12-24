-- ============================================================================================================
-- 20261223210000 — «Depósito de la máquina»: que leer los pagos por depositar no vuelva a acercarse al corte de 8 s
--
-- EL PROBLEMA (medido en producción el 2026-12-23, solo lectura). La hoja pide lo que la máquina todavía no depositó a
--   `fn_pos_pagos_por_depositar`. La cuenta que inicia sesión (`authenticated`) corta a los 8 s (`statement_timeout`) y, con la máquina de
--   Izipay, la consulta llegaba a 5–9 s: sin los pagos, la hoja solo dejaba marcar días enteros y los bancos terminaban descuadrados. La
--   20261223194000 (ya pegada) la bajó a 1.7–2.2 s leyendo la tarifa una sola vez por comisión; como crece con cada venta, quedan dos
--   cuentas que se repiten por cada fila:
--     1. `fn_pos_comision_pago` (dos por fila): es `language sql` y adentro llama a otra `language sql` (`fn_pos_tarifa`), que antes de PG18
--        se vuelve a leer y planear en CADA llamada. En plpgsql, el plan de la tarifa se guarda y se reutiliza.
--     2. `sin_detalle` (los días con un depósito que no dice qué pagos cubrió): como se usa una sola vez, el planificador lo pega dentro del
--        `exists` y vuelve a sumar los depósitos UNA VEZ POR FILA. `materialized` lo calcula una vez.
--   Con los dos cambios sobre lo que hoy está en producción (copias en pg_temp que se deshicieron): Izipay 1.7–2.2 s → 0.37–0.50 s y
--   Vendemás 0.27–0.36 s → 0.09–0.11 s, con EXACTAMENTE las mismas filas (`except all` en los dos sentidos: 0 y 0; 2,204 y 474 filas). Lo
--   vigila `pnpm pruebas:pagos-por-depositar`.
--
-- LO QUE NO CAMBIA: ni una cifra, ni un permiso, ni una firma; la tarifa se sigue leyendo una vez por comisión. `registrar_abono_pos_pagos`
--   usa la misma consulta, así que registrar el depósito también queda más rápido.
--
-- DESCARTÉ: subir el `statement_timeout` (esconde el problema, que crece con cada venta) y guardar los pagos ya calculados en otra tabla (una
--   segunda fuente de plata que puede atrasarse). `fn_pos_tarifa` no se toca: llamada desde plpgsql ya es rápida.
--
-- PRODUCCIÓN. Una parte, solo funciones: sin tocar tablas, políticas ni disparadores. Se puede volver a pegar (el reemplazo es anclado e
--   idempotente). No depende de la web: se pega antes o después de publicarla.
-- ============================================================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- El ayudante de siempre (ADR-0747): reemplaza un texto de una función viva solo si aparece las veces esperadas; si el nuevo ya está, no hace nada.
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

-- ---------- 1. La comisión de un pago: la misma cuenta, en plpgsql ----------
create or replace function retail.fn_pos_comision_pago(p_maquina_id uuid, p_medio text, p_monto numeric, p_fecha date)
returns numeric
language plpgsql stable set search_path = retail, public, extensions as $$
declare
  t retail.pos_tarifas;
  v_base numeric;
begin
  t := retail.fn_pos_tarifa(p_maquina_id, p_medio, p_fecha);
  if t.id is null then
    return null;
  end if;
  if extract(day from p_fecha) <= t.gratis_hasta_dia then
    return 0;
  end if;
  v_base := round(p_monto * t.tasa_pct / 100, 2);
  return v_base + case when t.igv_sobre_tasa then round(v_base * retail.fn_tasa_igv(p_fecha), 2) else 0 end + t.cargo_fijo;
end $$;
comment on function retail.fn_pos_comision_pago(uuid, text, numeric, date) is
  'ADR-0629 Fase B: la comisión de UN pago como la descuenta la máquina (comisión e IGV redondeados por separado, cargo fijo; 0 en los días gratis). Nula sin tarifa. En plpgsql: en SQL, la tarifa se vuelve a planear en cada llamada (20261223210000).';
revoke all on function retail.fn_pos_comision_pago(uuid, text, numeric, date) from public, anon, authenticated;

-- ---------- 2. Los días con un depósito sin lista: se calculan una sola vez ----------
select pg_temp.reemplazar('retail.fn_pos_pagos_por_depositar(uuid,date,date)',
$v$sin_detalle as ($v$, $n$sin_detalle as materialized ($n$, 1);

select case
         when (select l.lanname from pg_proc p join pg_language l on l.oid = p.prolang
                where p.oid = 'retail.fn_pos_comision_pago(uuid,text,numeric,date)'::regprocedure) = 'plpgsql'
              and position('sin_detalle as materialized (' in pg_get_functiondef('retail.fn_pos_pagos_por_depositar(uuid,date,date)'::regprocedure)) > 0
         then '20261223210000 · QUEDÓ BIEN: los pagos por depositar se leen rápido'
         else 'REVISAR'
       end as resultado;
