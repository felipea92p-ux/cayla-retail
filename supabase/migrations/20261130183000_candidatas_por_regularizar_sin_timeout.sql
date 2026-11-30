-- ============================================================================
-- Ventas sin registrar: `fn_candidatas_por_regularizar` deja de cortarse por tiempo (Felipe 2026-11-30: «al darle clic a Regularizar en
-- Existencias demora muchísimo y pareciera que no tuvo efecto»).
--
-- EL PROBLEMA, MEDIDO EN PRODUCCIÓN (2026-11-30, 341 ventas pendientes: AQP 150, TRU 190, LIM 1). Cada llamada desde la web volvía 500
-- a los 8,0 s: «canceling statement due to statement timeout» (el tope de `authenticated`). La página esperaba esos 8 s antes de mostrarse
-- y, al final, «¿Cómo estaba?» se quedaba sin sugerencia: nunca la tuvo con esta cola. Con `EXPLAIN ANALYZE` (sin tope), dos causas:
--   1. Armar las candidatas: 3,5 s. El planificador estima 1 fila para el stock (`fn_existencias_base`, 2.254 reales) y para las ventas
--      (341), y cruza cada fila de stock con TODAS las ventas pendientes de su tienda (364.028 pares) antes de mirar la talla y la
--      categoría: 1,7 millones de lecturas en memoria.
--   2. El libro: 48 s. `por_sede` y `libro` no estaban materializados y el planificador los metió dentro del cruce con las elegidas:
--      llamaba a `fn_ledger_puntos` una vez POR CANDIDATA (2.024 veces × 23 ms) en vez de una por tienda. Y el último cruce de cada
--      candidata con su saldo comparaba 2.024 × 2.024 filas (1,2 s).
--
-- LA CORRECCIÓN (mismo resultado, otro orden): el stock de cada tienda se arma UNA vez con su talla, categoría y color
-- (`stock_de_sede`, 2.222 filas) y se cruza con las ventas por (tienda, talla, categoría) con un hash; `por_sede` y `libro` van
-- materializados (el libro se lee una vez por tienda, como dice su comentario de siempre); y el saldo se toma en el mismo paso que une
-- cada candidata con el libro (`con_saldo`), sin un segundo cruce. Medido en producción: **220 ms** las tres tiendas.
--
-- MISMA RESPUESTA. Comprobado en producción el 2026-11-30, en solo lectura y sin tope: el cuerpo viejo y el nuevo devuelven las mismas
-- 2.024 filas, con cero diferencias en prenda, variante, color exacto, los dos hex, piso, almacén, disponible, orden y saldo. La primera
-- entrada y el cambio posterior son las mismas consultas de antes, sin tocar. La firma y las columnas no cambian (`create or replace`).
--
-- CONTRATO (el de 20261004203000, sin cambios): solo sedes que la cuenta opera (`fn_puede_operar_ubicacion`); solo variantes con
-- disponible > 0; hasta 20 candidatas por venta, en el mismo orden; sin costo.
--
-- CÓMO SE PEGA EN PRODUCCIÓN: una parte; solo reemplaza una función de lectura (no toca tablas ni políticas). Idempotente.
-- SE ROMPE SI: alguien vuelve a escribir el cruce empezando por el stock, o quita un `materialized` de `por_sede`, `libro` o
-- `con_saldo`: el resultado sería el mismo (lo cuidan los casos B y Q de `scripts/pruebas/ventas_sin_registrar.mjs`), pero con la cola
-- de producción volvería a cortarse por tiempo. Antes de cambiarla, medir con `EXPLAIN ANALYZE` en producción (solo lectura).
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

create or replace function retail.fn_candidatas_por_regularizar(p_ubicacion_id uuid default null, p_categoria_de jsonb default null)
returns table (
  prenda_id uuid,
  variante_id uuid,
  color_exacto boolean,
  color_hex text,
  color_hex_anotado text,
  piso_libre integer,
  almacen_libre integer,
  disponible integer,
  primera_entrada timestamptz,
  primera_entrada_motivo text,
  saldo_a_la_venta integer,
  cambio_posterior timestamptz,
  cambio_posterior_motivo text
)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  with sedes as (
    -- La puerta se evalúa una vez por sede (≤ 4), no una por fila.
    select u.id
    from ubicaciones u
    where (p_ubicacion_id is null or u.id = p_ubicacion_id)
      and fn_puede_operar_ubicacion(u.id)
  ),
  pendientes as materialized (
    -- Con `p_categoria_de` ({"<id de la venta>": "<id de categoría>"}): solo esas ventas, cada una buscada en la categoría que se
    -- pide y no en la que anotó la caja (revisión R3 de la cola). Sin él, todas las pendientes con su categoría anotada.
    select p.id, p.ubicacion_id, p.vendido_en,
           coalesce((p_categoria_de ->> p.id::text)::uuid, p.categoria_id) as categoria_id,
           p.talla_id, p.color_codigo, p.precio_cobrado, c.familia_color, c.hex
    from prendas_por_regularizar p
    join sedes s on s.id = p.ubicacion_id
    left join colores c on c.codigo = p.color_codigo
    where p.estado = 'pendiente'
      and (p_categoria_de is null or p_categoria_de ? p.id::text)
  ),
  stock_de_sede as materialized (
    -- El stock libre de cada tienda, UNA vez, con lo que hace falta para calzar (talla, categoría, color y su familia, precio). Antes se
    -- cruzaba cada fila de stock con todas las ventas de su tienda antes de mirar la talla (2026-11-30: 364.028 pares, 3,5 s).
    select e.variante_id, e.ubicacion_id, e.piso_libre, e.almacen_libre, e.disponible,
           v.talla_id, v.color_codigo, v.precio, pr.categoria_id, cv.hex, cv.familia_color
    from fn_existencias_base(p_ubicacion_id, null) e
    join sedes s on s.id = e.ubicacion_id
    join variantes v on v.id = e.variante_id and v.activo and v.id <> '22222222-2222-4222-8222-222222222222'
    join productos pr on pr.id = v.producto_id and not pr.es_prueba
    left join colores cv on cv.codigo = v.color_codigo
    where e.disponible > 0 and not e.talla_retirada
  ),
  candidatas as (
    select pe.id as prenda_id,
           sd.variante_id,
           sd.color_codigo = pe.color_codigo as color_exacto,
           sd.hex as color_hex,
           pe.hex as color_hex_anotado,
           sd.piso_libre,
           sd.almacen_libre,
           sd.disponible,
           pe.ubicacion_id,
           pe.vendido_en,
           row_number() over (
             partition by pe.id
             order by sd.color_codigo = pe.color_codigo desc, sd.piso_libre > 0 desc, abs(sd.precio - pe.precio_cobrado), sd.disponible desc, sd.variante_id
           ) as orden
    from pendientes pe
    join stock_de_sede sd on sd.ubicacion_id = pe.ubicacion_id and sd.talla_id = pe.talla_id and sd.categoria_id = pe.categoria_id
    where sd.color_codigo = pe.color_codigo
       or (pe.familia_color is not null and sd.familia_color = pe.familia_color)
  ),
  elegidas as materialized (
    select * from candidatas where orden <= 20
  ),
  por_sede as materialized (
    -- El libro único (ADR-0202) se lee UNA vez por sede (≤ 4): desde la venta pendiente más antigua de esa sede y solo con sus
    -- candidatas. Materializado: sin eso el planificador lo repetía por cada candidata (2026-11-30: 2.024 veces, 48 s).
    select el.ubicacion_id, min(el.vendido_en) as desde, array_agg(distinct el.variante_id) as variantes
    from elegidas el
    join ubicaciones u on u.id = el.ubicacion_id and u.activo
    group by el.ubicacion_id
  ),
  libro as materialized (
    select ps.ubicacion_id, lp.variante_id, lp.ts, lp.ord, lp.oid, lp.nivel
    from por_sede ps
    cross join lateral fn_ledger_puntos(ps.ubicacion_id, ps.desde, ps.variantes) lp
    where lp.bucket = 'total'
  ),
  con_saldo as materialized (
    -- Cada candidata con cuántas tenía el sistema de esa prenda en esa sede JUSTO ANTES de la venta (sin Cuarentena; las apartadas sí):
    -- el último punto del libro antes de la venta, o su saldo inicial; un movimiento a la misma hora cuenta como después. Sin punto,
    -- el saldo queda en null (sede apagada). En el mismo paso, sin un segundo cruce de las candidatas con sus saldos.
    select distinct on (el.prenda_id, el.variante_id) el.*, l.nivel as saldo
    from elegidas el
    left join libro l on l.ubicacion_id = el.ubicacion_id and l.variante_id = el.variante_id and (l.ord = 0 or l.ts < el.vendido_en)
    order by el.prenda_id, el.variante_id, l.ts desc nulls last, l.ord desc nulls last, l.oid desc nulls last
  )
  select el.prenda_id, el.variante_id, el.color_exacto, el.color_hex, el.color_hex_anotado, el.piso_libre, el.almacen_libre, el.disponible,
         ent.cuando, ent.motivo, el.saldo, pos.cuando, pos.motivo
  from con_saldo el
  left join lateral (
    -- La primera vez que esa prenda SUMÓ a esa sede: una entrada, un ajuste a favor o un traslado que llegó de otra sede.
    select x.cuando, x.motivo
    from (
      (select m.created_at as cuando, m.motivo, m.id
         from movimientos m
        where m.variante_id = el.variante_id and m.ubicacion_id = el.ubicacion_id
          and ((m.tipo = 'entrada' and m.motivo is distinct from 'ingreso_regularizado') or (m.tipo = 'ajuste' and m.cantidad > 0))
        order by m.created_at, m.id
        limit 1)
      union all
      (select m.created_at, m.motivo, m.id
         from movimientos m
        where m.ubicacion_destino_id = el.ubicacion_id and m.variante_id = el.variante_id
          and m.tipo = 'traslado' and m.ubicacion_id <> el.ubicacion_id
        order by m.created_at, m.id
        limit 1)
    ) x
    order by x.cuando, x.id
    limit 1
  ) ent on true
  left join lateral (
    -- Lo primero que cambió lo CONTADO de esa prenda en esa sede después de la venta: una llegada (recepción, carga, traslado de
    -- otra sede, Taller) o un ajuste de cualquier signo. No cuentan las que VUELVEN (devolución, cambio, venta anulada, traslado
    -- anulado: ya estaban contadas) ni el ingreso_regularizado.
    select x.cuando, x.motivo
    from (
      (select m.created_at as cuando, m.motivo, m.id
         from movimientos m
        where m.variante_id = el.variante_id and m.ubicacion_id = el.ubicacion_id and m.created_at >= el.vendido_en
          and ((m.tipo = 'entrada'
                and coalesce(m.motivo, '') not in ('ingreso_regularizado', 'devolucion', 'cambio', 'anulacion_venta', 'traslado_anulado'))
               or m.tipo = 'ajuste')
        order by m.created_at, m.id
        limit 1)
      union all
      (select m.created_at, m.motivo, m.id
         from movimientos m
        where m.ubicacion_destino_id = el.ubicacion_id and m.variante_id = el.variante_id
          and m.tipo = 'traslado' and m.ubicacion_id <> el.ubicacion_id and m.created_at >= el.vendido_en
        order by m.created_at, m.id
        limit 1)
    ) x
    order by x.cuando, x.id
    limit 1
  ) pos on true
  order by el.prenda_id, el.orden;
$$;

revoke all on function retail.fn_candidatas_por_regularizar(uuid, jsonb) from public, anon;
grant execute on function retail.fn_candidatas_por_regularizar(uuid, jsonb) to authenticated;
