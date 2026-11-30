-- ============================================================================
-- Ventas sin registrar: el libro de la prenda ELEGIDA, aunque no tenga unidades libres (innovación ventas-sin-registrar#6, Felipe
-- 2026-11-30, `docs/innovacion/2026-11-30-ventas-sin-registrar.md`).
--
-- EL PROBLEMA. «¿Cómo estaba esta prenda en el sistema?» se sugiere con el libro de la prenda a la hora de la venta (ADR-0328 act. 5,
-- `deducirForma`): si el sistema no tenía ninguna, «llegó nueva»; si tenía y después no llegó ni se ajustó nada, «ya estaba
-- registrada». Ese libro lo trae `fn_candidatas_por_regularizar` (20261004203000), pero solo de las variantes con disponible > 0. Justo
-- la prenda que HOY tiene 0 —la de una venta en la que caja anotó «el sistema dice que no hay», o la que un conteo ya descontó— se
-- quedaba sin sugerencia, que es donde más falta: con 0 libres, «ya estaba registrada» no tiene de dónde descontar
-- (`prenda_sin_stock_para_descontar`) y la respuesta correcta casi siempre es «llegó nueva».
--
-- POR QUÉ UNA FUNCIÓN APARTE Y NO QUITAR EL FILTRO. `fn_candidatas_por_regularizar` también alimenta «Identificar con sugerencias»
-- (`regularizar_prendas_sugeridas`, ADR-0334), que regulariza en bloque como «ya estaba registrada»: sumarle prendas con 0 la haría
-- proponer lo que la base rechaza. Esta función responde UNA venta y UNA prenda, la que la persona eligió, y la web la pide solo cuando
-- la prenda no vino en el libro de siempre.
--
-- CONTRATO
--   PROMETE: para la venta `p_id` (pendiente o no) y la variante `p_variante_id`, en la sede de la venta: `saldo_a_la_venta` (el nivel del
--            libro único, sin Cuarentena y con las apartadas, justo antes de `vendido_en`; un movimiento a la misma hora cuenta como
--            después; `null` si la sede está apagada), `primera_entrada` y `cambio_posterior` con sus motivos, con las MISMAS reglas de
--            `fn_candidatas_por_regularizar` (copiadas tal cual). Cero filas si la venta no existe o la cuenta no opera esa sede
--            (`fn_puede_operar_ubicacion`, la puerta de la RLS de `prendas_por_regularizar`). No devuelve costo.
--   ASUME:   lo mismo que la función hermana: que `vendido_en` es la hora de la venta y que una llegada se registra al llegar.
--   NO HACE: no deduce (eso es `deducirForma`, en la web, que explica el porqué) ni escribe nada.
--
-- ESTADO QUE DEJA DE SER POSIBLE: ninguno en la base (es una lectura). En la pantalla, deja de faltar la sugerencia para la prenda sin
-- unidades libres.
--
-- COSTO: una venta y una variante: `fn_ledger_puntos` de una sede con una sola variante desde la hora de la venta, y dos `limit 1` por el
-- índice `movimientos_variante_ubicacion_idx` (y `movimientos_destino_fecha_idx` para los traslados). Se pide al elegir una prenda.
--
-- CÓMO SE PEGA EN PRODUCCIÓN: tal cual en el SQL Editor, en UNA parte: solo crea una función de lectura y su comentario; no toca tablas
-- ni políticas (ADR-0195 no aplica). Idempotente (`create or replace`). Si la web llega antes que la función, la pantalla sigue como hoy:
-- sin sugerencia para la prenda con 0 (la lectura falla, se anota y no se muestra nada).
--
-- SE ROMPE SI: cambian las reglas de `fn_candidatas_por_regularizar` y no se copian aquí (las dos sugerirían distinto para la misma
-- prenda); lo cuida la prueba `scripts/pruebas/libro_prenda_elegida.mjs`, que compara las dos funciones para una prenda con stock.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

create or replace function retail.fn_libro_de_prenda_en_venta(p_id uuid, p_variante_id uuid)
returns table (
  saldo_a_la_venta integer,
  primera_entrada timestamptz,
  primera_entrada_motivo text,
  cambio_posterior timestamptz,
  cambio_posterior_motivo text
)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  with venta as (
    select p.id, p.ubicacion_id, p.vendido_en
    from prendas_por_regularizar p
    where p.id = p_id
      and fn_puede_operar_ubicacion(p.ubicacion_id)
  ),
  libro as (
    -- Una sede apagada no se lee (`fn_ledger_puntos` la da en 0): su saldo queda sin saber (null), no en 0.
    select lp.ts, lp.ord, lp.oid, lp.nivel
    from venta v
    join ubicaciones u on u.id = v.ubicacion_id and u.activo
    cross join lateral fn_ledger_puntos(v.ubicacion_id, v.vendido_en, array[p_variante_id]) lp
    where lp.bucket = 'total' and lp.variante_id = p_variante_id
  ),
  saldo as (
    select l.nivel
    from libro l, venta v
    where l.ord = 0 or l.ts < v.vendido_en
    order by l.ts desc, l.ord desc, l.oid desc
    limit 1
  )
  select (select s.nivel from saldo s)::integer,
         ent.cuando, ent.motivo, pos.cuando, pos.motivo
  from venta v
  left join lateral (
    -- La primera vez que esa prenda SUMÓ a esa sede (igual que `fn_candidatas_por_regularizar`).
    select x.cuando, x.motivo
    from (
      (select m.created_at as cuando, m.motivo, m.id
         from movimientos m
        where m.variante_id = p_variante_id and m.ubicacion_id = v.ubicacion_id
          and ((m.tipo = 'entrada' and m.motivo is distinct from 'ingreso_regularizado') or (m.tipo = 'ajuste' and m.cantidad > 0))
        order by m.created_at, m.id
        limit 1)
      union all
      (select m.created_at, m.motivo, m.id
         from movimientos m
        where m.ubicacion_destino_id = v.ubicacion_id and m.variante_id = p_variante_id
          and m.tipo = 'traslado' and m.ubicacion_id <> v.ubicacion_id
        order by m.created_at, m.id
        limit 1)
    ) x
    order by x.cuando, x.id
    limit 1
  ) ent on true
  left join lateral (
    -- Lo primero que cambió lo CONTADO después de la venta (igual que `fn_candidatas_por_regularizar`).
    select x.cuando, x.motivo
    from (
      (select m.created_at as cuando, m.motivo, m.id
         from movimientos m
        where m.variante_id = p_variante_id and m.ubicacion_id = v.ubicacion_id and m.created_at >= v.vendido_en
          and ((m.tipo = 'entrada'
                and coalesce(m.motivo, '') not in ('ingreso_regularizado', 'devolucion', 'cambio', 'anulacion_venta', 'traslado_anulado'))
               or m.tipo = 'ajuste')
        order by m.created_at, m.id
        limit 1)
      union all
      (select m.created_at, m.motivo, m.id
         from movimientos m
        where m.ubicacion_destino_id = v.ubicacion_id and m.variante_id = p_variante_id
          and m.tipo = 'traslado' and m.ubicacion_id <> v.ubicacion_id and m.created_at >= v.vendido_en
        order by m.created_at, m.id
        limit 1)
    ) x
    order by x.cuando, x.id
    limit 1
  ) pos on true;
$$;

comment on function retail.fn_libro_de_prenda_en_venta(uuid, uuid) is
  'Innovación ventas-sin-registrar#6 (2026-11-30): el libro de UNA prenda para UNA venta sin registrar, aunque la prenda no tenga unidades libres: saldo justo antes de la venta (fn_ledger_puntos), primera entrada y primer cambio de lo contado después, con las mismas reglas de fn_candidatas_por_regularizar. La web lo pide al elegir una prenda que no vino en el libro de siempre, para sugerir «¿Cómo estaba?». Cero filas si la cuenta no opera la sede de la venta. Solo lectura; sin costo.';

revoke all on function retail.fn_libro_de_prenda_en_venta(uuid, uuid) from public, anon;
grant execute on function retail.fn_libro_de_prenda_en_venta(uuid, uuid) to authenticated;
