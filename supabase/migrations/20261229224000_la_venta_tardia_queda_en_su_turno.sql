-- ============================================================================
-- 20261229224000 — Una venta hecha sin conexión que llega con su turno ya cerrado queda en SU turno, sin cambiar el cierre
--                  (ADR-0780, Felipe 2026-12-29)
--
-- EL PROBLEMA (auditoría del 2026-12-29, reproducido en local). Una caja vende sin internet, se cierra el turno y la red vuelve después.
--   · Sin otra caja abierta, `registrar_venta` respondía «No hay una caja abierta» y la venta, ya cobrada, no entraba.
--   · Con la caja del turno SIGUIENTE abierta, la venta entraba ahí (ADR-0725): el turno que la cobró quedaba con un sobrante sin explicación
--     y el siguiente con un faltante del mismo monto, a nombre de otras personas.
--
-- LO QUE DECIDIÓ FELIPE (2026-12-29): «la venta tardía queda en su turno». Con su hora real y ligada a la caja que la cobró; el cierre
--   guardado NO se reescribe (ni `monto_cierre_sistema`, ni `diferencia`), nadie aprueba nada, y su efectivo explica el sobrante de ese día.
--   Reemplaza, solo para este caso, el «hora real solo el mismo día» de ADR-0725. Lo que ese ADR temía era una boleta con número posterior y
--   fecha anterior: no pasa, porque la fecha ante SUNAT es el día de `comprobantes.created_at` y el comprobante sigue naciendo al subir.
--
-- LO QUE HACE.
--   1. `fn_turno_de_la_venta(sede, declarada)`: la caja CERRADA de esa sede que estaba abierta a esa hora (con 5 min de holgura: la hora es la
--      del equipo, no la del servidor). Nula si no hay hora declarada, si la caja abierta de ahora ya cubría esa hora, o si el mes de ese turno
--      está cerrado en Finanzas (ADR-0195 F9: un mes cerrado no cambia); en esos casos sigue el camino de siempre.
--   2. `fn_hora_de_la_venta`: con una caja cerrada, la hora declarada dentro de ese turno (nunca antes de abrirlo ni después de cerrarlo: INV-04).
--   3. `registrar_venta`: usa ese turno. Y «No hay una caja abierta» lleva el hint `sin_caja_abierta`: la cola del navegador espera a que se abra
--      en vez de dar la venta por rechazada.
--   4. `fn_efectivo_tardio()`: por caja cerrada, cuántas ventas llegaron después de cerrarla y cuánto fue en efectivo. LA cuenta de «tardía»:
--      subida_en > cerrada_en, sin anuladas ni de prueba. La pantalla la repite en `ventasTardias` (lib/historial-cierres-reglas.ts).
--   5. `fn_asientos_dinero_y_caja`: el sobrante o faltante del cierre va al diario SIN lo que explican las ventas tardías. Sin esto, S/ 149,90
--      cobrados una vez entraban dos veces a la 101: como sobrante del cierre y como venta.
--   6. `fn_cierres_con_diferencia` (Cuentas y dinero): lista lo que queda POR EXPLICAR.
--
-- QUÉ NO HACE. No reescribe ningún cierre. No mueve las tardías que entraron antes a la caja siguiente (`hora_declarada` distinta de `created_at`
--   dice cuáles son). No cambia qué se acepta vender: precio, stock, ofertas y permisos se revisan igual.
--   Una venta hecha DESPUÉS de cerrar la caja (otro equipo la cerró y este no se enteró) no es de ese turno: su plata no se contó ahí. Sigue el
--   camino de siempre y entra a la caja que se abra después.
--
-- SE ROMPE SI alguien cambia esas líneas de `registrar_venta` o de `fn_asientos_dinero_y_caja` antes de pegar esto: el ancla no aparece y se
--   detiene sin aplicar nada. Las suites que deshacen los parches de la venta lo conocen (`DESHACER_TURNO`).
-- CÓMO SE PEGA. Una sola parte, idempotente, `lock_timeout` 3 s: un índice parcial chico y funciones; ni políticas ni `drop trigger`
--   (ADR-0195). Va ANTES de publicar la web de esta rama; si fuera al revés, la web nueva espera a que haya caja y no pierde ninguna venta.
-- PRUEBA. `pnpm pruebas:venta-tardia` (scripts/pruebas/venta_tardia.mjs) y `pnpm pruebas:hora-sin-conexion`.
-- ============================================================================

set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- Las que subieron de la cola son un puñado entre todas: sin él, buscarlas recorre la tabla de ventas entera.
create index if not exists ventas_subidas_idx on retail.ventas (caja_id) where subida_en is not null;

-- 1. A qué turno pertenece. ---------------------------------------------------------------------------------------------------------

create or replace function retail.fn_turno_de_la_venta(p_ubicacion_id uuid, p_declarada timestamptz)
returns uuid
language sql
stable
set search_path to 'retail', 'public'
as $function$
  select c.id
    from retail.cajas c
   where p_declarada is not null
     and c.ubicacion_id = p_ubicacion_id
     and c.estado = 'cerrada'
     and not c.es_prueba
     and c.abierta_en <= p_declarada
     and p_declarada <= c.cerrada_en + interval '5 minutes'
     and not exists (select 1 from retail.cajas a where a.ubicacion_id = p_ubicacion_id and a.estado = 'abierta' and a.abierta_en <= p_declarada)
     and not retail.fn_mes_cerrado(p_ubicacion_id, (least(p_declarada, c.cerrada_en) at time zone 'America/Lima')::date)
     and not retail.fn_mes_cerrado(p_ubicacion_id, (c.cerrada_en at time zone 'America/Lima')::date)
   order by c.abierta_en desc
   limit 1;
$function$;

comment on function retail.fn_turno_de_la_venta(uuid, timestamptz) is
  'ADR-0780 (Felipe 2026-12-29, «la venta tardía queda en su turno»). La caja ya CERRADA que estaba abierta cuando se hizo una venta sin conexión; nula si la cubre la caja abierta de ahora, si no hay ninguna o si su mes está cerrado en Finanzas.';

-- 2. Con qué hora queda. ------------------------------------------------------------------------------------------------------------

create or replace function retail.fn_hora_de_la_venta(p_declarada timestamptz, p_caja_id uuid)
returns timestamptz
language sql
stable
set search_path to 'retail', 'public'
as $function$
  -- Sin hora declarada: ahora (la venta en línea no cambia). En un turno ya cerrado (ADR-0780): la declarada, dentro de ese turno. En la
  -- caja abierta (ADR-0725): nunca antes de que se abriera ni antes del inicio de hoy en Lima. `greatest` ignora una caja nula.
  select case
    when p_declarada is null then now()
    when exists (select 1 from retail.cajas c where c.id = p_caja_id and c.estado = 'cerrada')
      then (select least(greatest(p_declarada, c.abierta_en), c.cerrada_en) from retail.cajas c where c.id = p_caja_id)
    else greatest(
      p_declarada,
      (select c.abierta_en from retail.cajas c where c.id = p_caja_id),
      retail.fn_hoy_lima()::timestamp at time zone 'America/Lima'
    )
  end;
$function$;

comment on function retail.fn_hora_de_la_venta(timestamptz, uuid) is
  'ADR-0725 y ADR-0780. La hora con que queda una venta: ahora; o la declarada sin conexión, dentro de su turno si ya cerró, y si no acotada a la apertura de su caja y al inicio de hoy en Lima.';

-- 4. Lo que explican las ventas tardías. ----------------------------------------------------------------------------------------------

create or replace function retail.fn_efectivo_tardio()
returns table(caja_id uuid, ventas integer, efectivo numeric)
language sql
stable
set search_path to 'retail', 'public'
as $function$
  select v.caja_id, count(distinct v.id)::integer, coalesce(sum(vp.monto) filter (where vp.metodo = 'efectivo'), 0)::numeric
    from retail.ventas v
    join retail.cajas c on c.id = v.caja_id and c.estado = 'cerrada'
    left join retail.venta_pagos vp on vp.venta_id = v.id
   where v.subida_en is not null and v.subida_en > c.cerrada_en
     and v.estado <> 'anulada' and not coalesce(v.es_prueba, false)
   group by v.caja_id;
$function$;

comment on function retail.fn_efectivo_tardio() is
  'ADR-0780 (Felipe 2026-12-29). Por caja cerrada: las ventas hechas sin conexión que entraron a la base después de cerrarla, y cuánto fue en efectivo. Ese efectivo ya estaba en el cajón al contar: explica el sobrante del cierre.';

revoke all on function retail.fn_turno_de_la_venta(uuid, timestamptz) from public, anon, authenticated;
revoke all on function retail.fn_hora_de_la_venta(timestamptz, uuid) from public, anon, authenticated;
revoke all on function retail.fn_efectivo_tardio() from public, anon, authenticated;

-- 3, 5 y 6. Los reemplazos anclados sobre las funciones VIVAS. ------------------------------------------------------------------------
-- Abortan sin cambiar nada si el texto que esperan no está las veces exactas. Si el texto nuevo ya está, no hacen nada (se pega dos veces).

create or replace function pg_temp.reemplazar_turno(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
returns void
language plpgsql
as $f$
declare
  v_def text := pg_get_functiondef(p_firma::regprocedure);
  v_n integer;
begin
  if position(p_nuevo in v_def) > 0 then
    return; -- ya aplicado
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> p_veces then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba %). No se aplicó nada.', p_firma, v_n, p_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

select pg_temp.reemplazar_turno(
  'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)',
  $tv$  if v_caja_id is null then
    raise exception 'No hay una caja abierta en esta ubicación — ábrela antes de registrar una venta';
  end if;$tv$,
  $tn$  -- ADR-0780: hecha sin conexión en un turno que ya cerró, queda en ESE turno con su hora; el cierre no se toca.
  if v_declarada is not null then
    v_caja_id := coalesce(retail.fn_turno_de_la_venta(p_ubicacion_id, v_declarada), v_caja_id);
    v_ocurrido := retail.fn_hora_de_la_venta(v_declarada, v_caja_id);
  end if;
  if v_caja_id is null then
    raise exception 'No hay una caja abierta en esta ubicación — ábrela antes de registrar una venta' using hint = 'sin_caja_abierta';
  end if;$tn$,
1);

select pg_temp.reemplazar_turno(
  'retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])',
  $tv$k.diferencia as dif, 'cierre'::text as cuando
      from retail.cajas k cross join lim
     where k.estado = 'cerrada' and not k.es_prueba and coalesce(k.diferencia, 0) <> 0$tv$,
  $tn$coalesce(k.diferencia, 0) - coalesce(et.efectivo, 0) as dif, 'cierre'::text as cuando
      from retail.cajas k cross join lim
      -- ADR-0780: el efectivo de una venta que llegó después de cerrar entra por la venta; aquí solo va lo que nadie explica.
      left join retail.fn_efectivo_tardio() et on et.caja_id = k.id
     where k.estado = 'cerrada' and not k.es_prueba and coalesce(k.diferencia, 0) - coalesce(et.efectivo, 0) <> 0$tn$,
1);

select pg_temp.reemplazar_turno(
  'retail.fn_cierres_con_diferencia(uuid, integer)',
  $tv$  select k.id, u.nombre, k.cerrada_en, k.diferencia, trim(concat_ws(' ', pe.nombres, pe.apellidos))
    from retail.cajas k join retail.ubicaciones u on u.id = k.ubicacion_id$tv$,
  $tn$  -- ADR-0780: lo que queda por explicar, sin el efectivo de las ventas que llegaron después de cerrar.
  select k.id, u.nombre, k.cerrada_en, coalesce(k.diferencia, 0) - coalesce(et.efectivo, 0), trim(concat_ws(' ', pe.nombres, pe.apellidos))
    from retail.cajas k join retail.ubicaciones u on u.id = k.ubicacion_id
    left join retail.fn_efectivo_tardio() et on et.caja_id = k.id$tn$,
1);
select pg_temp.reemplazar_turno(
  'retail.fn_cierres_con_diferencia(uuid, integer)',
  $tv$abs(coalesce(k.diferencia, 0)) >= 0.01$tv$,
  $tn$abs(coalesce(k.diferencia, 0) - coalesce(et.efectivo, 0)) >= 0.01$tn$,
1);

reset lock_timeout;
