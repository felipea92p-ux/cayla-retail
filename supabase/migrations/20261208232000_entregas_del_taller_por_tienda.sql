-- ============================================================================
-- 20261208232000_entregas_del_taller_por_tienda.sql — CAYLA V2 (ADR-0739, actividad 8c de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   En Finanzas ▸ Flujo ▸ «¿Y si…?», si todas las tiendas venden más, el Taller les entrega más y su venta se mueve con ellas (ADR-0734,
--   decisión 20). Pero si solo UNA tienda vende más, al Taller no le llegaba nada: hacía falta saber cuánto le entrega a cada tienda, y ninguna
--   lectura lo decía. Con eso la palanca de una sola tienda le pasa al Taller su parte.
--
-- QUÉ HACE.
--   `fn_entregas_del_taller(desde, hasta)`: por tienda, lo que el Taller le entregó en esas fechas a su precio, menos lo que la tienda le devolvió.
--   Sale del diario, de la cuenta entre sedes (1699) del lado de cada tienda: la venta interna la abona al recibir la caja y la vuelta al Taller la
--   carga (ADR-0734, 3b y 3c; ADR-0738, 7c). Es la misma fuente que el estado de resultados del Taller, no una cuenta aparte.
--
-- CONTRATO (Liskov)
--   PROMETE: una fila por tienda con movimientos con el Taller en esas fechas; la suma de todas es lo que las tiendas le deben al Taller por lo
--            recibido en esas fechas (la 1699 de las tiendas). Solo lectura.
--   ASUME:   el diario (`fn_diario`) y su permiso: quien no ve los números financieros recibe el error de siempre (42501).
--   NO HACE: no dice lo que el Taller cobró (lo a prueba se entrega y se cobra después): dice lo que le entregó. Para la palanca de «¿Y si…?» es la
--            parte de cada tienda en lo que el Taller saca, que es lo que se mueve si esa tienda vende más.
--
-- DECIDÍ leer lo entregado (la 1699 de la tienda) y no lo cobrado (la 7019 del Taller partida por tienda). DESCARTÉ lo cobrado: su asiento no
-- dice siempre a qué tienda va (la vuelta se asienta en el movimiento del Taller), y partirlo pedía una segunda regla de a quién le toca cada
-- línea. SE ROMPE SI una tienda recibe mucho a prueba y vende poco: su parte en lo entregado es mayor que en lo cobrado, y la palanca le pasa al
-- Taller algo más de lo que cobraría.
--
-- CÓMO VERIFICAR. pnpm pruebas:entregas-del-taller (y las de la web: lib/flujo-caja-reglas.test.ts).
-- CÓMO SE PEGA. Después de la 7c (20261208205000), en cualquier ventana. Una sola parte: crea una función de lectura. Sin políticas, sin `alter`,
-- sin `drop trigger` y sin `select … into` dentro de un texto entre comillas. Se puede pegar dos veces.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.`.
set lock_timeout = '3s';

create or replace function retail.fn_entregas_del_taller(p_desde date, p_hasta date)
returns table(tienda_id uuid, entregado numeric)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select d.ubicacion_id, round(sum(d.haber - d.debe), 2)
    from retail.fn_diario(p_desde, p_hasta, null) d
    join retail.ubicaciones u on u.id = d.ubicacion_id and u.tipo = 'tienda'
   where d.cuenta = '1699' and d.regla in ('venta_interna', 'vuelta_al_taller')
   group by d.ubicacion_id
$$;
comment on function retail.fn_entregas_del_taller(date, date) is
  'ADR-0739 (8c): por tienda, lo que el Taller le entregó en esas fechas a su precio, menos lo que le devolvió (la 1699 del lado de la tienda, en el diario). Lo usa «¿Y si…?» para pasarle al Taller su parte cuando una sola tienda vende más.';
revoke all on function retail.fn_entregas_del_taller(date, date) from public, anon;
grant execute on function retail.fn_entregas_del_taller(date, date) to authenticated;

reset lock_timeout;
