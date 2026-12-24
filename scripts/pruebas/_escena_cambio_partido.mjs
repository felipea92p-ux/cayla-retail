/**
 * Un cambio pagado con DOS medios (ADR-0753), para las pruebas que comparan lecturas de dinero (`finanzas_bajo_el_tope.mjs` y
 * `diario_en_una_lectura.mjs`, ADR-0761). Desde ese ADR un cambio partido dice `'mixto'` en `cambios` y su plata vive en `cambio_pagos`: el
 * diario, el libro del dinero, la caja y la cuenta con las empresas aliadas la leen de la vista `cambios_por_medio`.
 *
 * `escenaCambioPartido(tienda)` (la expresión SQL que da el id de la tienda) devuelve el SQL que, dentro de la transacción de la prueba y con
 * fecha de hoy, deja en esa tienda:
 *   1. UN CAMBIO DE CAYLA por el camino de verdad: una venta con boleta, y `registrar_cambio_con_pagos` con S/ 12 en efectivo y el resto por
 *      Yape. Es la función que llama la web: mueve stock, emite comprobantes y anota los dos pagos.
 *   2. UN CAMBIO DE UNA PRENDA DE LA EMPRESA ALIADA, si en esa tienda opera una (en el seed, CLAURE en Tienda Lima): la prenda que se lleva es
 *      de la aliada y vale S/ 20 más, S/ 8 en efectivo y S/ 12 por Yape. Se anota directo en las tablas, como en `claure_cambios.mjs`: lo que se
 *      prueba es cómo se lee (`fn_aliada_cambios`, que busca las salidas del cambio por `movimientos.cambio_id`).
 *
 * Deja `:'cambio_partido'` y `:'cambio_aliada'` (este último, vacío si no hay aliada) y cuenta con `pg_temp.soy('lider')`, que define la
 * prueba. `REVISAR_CAMBIO_PARTIDO` imprime `ESCENA|cambio partido|…`: que el diario de hoy lo asienta en Caja (101) y en Bancos (104), que
 * cuadra, y que la cuenta de la aliada ve el suyo.
 */
export const escenaCambioPartido = (tienda) => `
select pg_temp.soy('lider');
select (${tienda})::text as cp_tienda \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
select :'cp_tienda', x.n, x.t from (values ('Piso de venta', 'piso_venta'), ('Almacén de tienda', 'almacen_tienda'), ('Cuarentena', 'cuarentena')) x(n, t)
 where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = :'cp_tienda' and s.tipo = x.t);
select count(*) as _cp_cerradas from (select retail.cerrar_caja(c.id, 0) from retail.cajas c where c.ubicacion_id = :'cp_tienda' and c.estado = 'abierta') x \\gset
select retail.abrir_caja(:'cp_tienda', 500.00, 'prueba: cambio partido') as cp_caja \\gset
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero)
select :'cp_tienda', 'nota_credito', 'BC97', 1
 where not exists (select 1 from retail.series_comprobantes where ubicacion_id = :'cp_tienda' and tipo = 'nota_credito' and serie like 'B%' and archivada_at is null);
select id as cp_trae from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
select id as cp_lleva from retail.variantes where sku = 'PAN-CARL-NEG-30' \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
select v, :'cp_tienda', retail.fn_sububicacion_por_defecto(:'cp_tienda', 'venta'), 'entrada', 20, 'colchón del cambio partido'
  from unnest(array[:'cp_trae', :'cp_lleva']::uuid[]) v;
select count(*) as _cp_stock from (select retail.fn_aplicar_movimiento(m.id) from retail.movimientos m
  where m.ubicacion_id = :'cp_tienda' and m.motivo = 'colchón del cambio partido' and m.created_at = now()) x \\gset
select retail.fn_precio_en_sede(:'cp_trae', :'cp_tienda') as cp_precio, retail.fn_precio_en_sede(:'cp_lleva', :'cp_tienda') - retail.fn_precio_en_sede(:'cp_trae', :'cp_tienda') as cp_sube \\gset
select retail.registrar_venta(
  p_ubicacion_id => :'cp_tienda',
  p_items => jsonb_build_array(jsonb_build_object('variante_id', :'cp_trae', 'cantidad', 1, 'precio_unitario', (:'cp_precio')::numeric, 'descuento_unitario', 0)),
  p_pagos => jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', (:'cp_precio')::numeric)),
  p_token => gen_random_uuid(), p_tipo_comprobante => 'boleta', p_cliente_tipo_doc => 'sin_documento') as cp_venta \\gset
update retail.comprobantes set estado = 'aceptado', entorno_transmision = 'sandbox' where venta_id = :'cp_venta';
select retail.registrar_cambio_con_pagos(
  :'cp_tienda',
  jsonb_build_array(jsonb_build_object('venta_item_id', (select id from retail.venta_items where venta_id = :'cp_venta'), 'cantidad', 1, 'condicion', 'vendible',
                                       'salidas', jsonb_build_array(jsonb_build_object('variante_id', :'cp_lleva', 'cantidad', 1)))),
  jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', 12), jsonb_build_object('metodo', 'yape', 'monto', (:'cp_sube')::numeric - 12)),
  gen_random_uuid(), 'talla_chica') as cambio_partido \\gset
set constraints all immediate;
set constraints all deferred;

-- El de la empresa aliada, si opera en esa tienda. Sin disparadores: lo que se prueba es cómo se lee.
select coalesce((select es.empresa_id::text from retail.empresa_sedes es join retail.empresas em on em.id = es.empresa_id
                  where es.ubicacion_id = :'cp_tienda' and es.empresa_id <> retail.fn_empresa_casa_id() and em.cuenta_corriente_desde <= retail.fn_hoy_lima()
                  order by em.clave limit 1), '') as cp_aliada \\gset
select case when :'cp_aliada' <> '' then gen_random_uuid()::text else '' end as cambio_aliada, gen_random_uuid() as cp_venta2, gen_random_uuid() as cp_item2 \\gset
set local session_replication_role = replica;
insert into retail.ventas (id, ubicacion_id, created_at, estado, es_prueba, caja_id) select :'cp_venta2', :'cp_tienda', now(), 'completada', false, :'cp_caja' where :'cp_aliada' <> '';
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario)
select :'cp_item2', :'cp_venta2', :'cp_trae', 1, 100, 0, 10 where :'cp_aliada' <> '';
insert into retail.venta_pagos (venta_id, metodo, monto, cuenta_dinero_id)
select :'cp_venta2', 'yape', 100, (select id from retail.cuentas_dinero where nombre = 'Interbank') where :'cp_aliada' <> '';
insert into retail.cambios (id, venta_item_id, ubicacion_id, variante_nueva_id, cantidad, diferencia, metodo_pago_diferencia, caja_id, motivo, condicion)
select nullif(:'cambio_aliada', '')::uuid, :'cp_item2', :'cp_tienda', :'cp_lleva', 1, 20, 'mixto', :'cp_caja', 'otro', 'vendible' where :'cp_aliada' <> '';
insert into retail.cambio_pagos (cambio_id, metodo, monto, cuenta_dinero_id)
select nullif(:'cambio_aliada', '')::uuid, x.m, x.v, case when x.m = 'yape' then (select id from retail.cuentas_dinero where nombre = 'Interbank') end
  from (values ('efectivo', 8.00), ('yape', 12.00)) x(m, v) where :'cp_aliada' <> '';
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, cambio_id, empresa_id)
select :'cp_lleva', :'cp_tienda', 'salida', 1, 'cambio', nullif(:'cambio_aliada', '')::uuid, nullif(:'cp_aliada', '')::uuid where :'cp_aliada' <> '';
set local session_replication_role = origin;
`;

export const REVISAR_CAMBIO_PARTIDO = `
select pg_temp.soy('lider');
with d as (select a.* from retail.fn_asientos(retail.fn_hoy_lima(), retail.fn_hoy_lima(), null) a where a.origen_tabla = 'cambios' and a.origen_id = :'cambio_partido')
select 'ESCENA|cambio partido|' || (
     (select c.metodo_pago_diferencia = 'mixto' and c.diferencia = (:'cp_sube')::numeric from retail.cambios c where c.id = :'cambio_partido')
     and (select string_agg(p.metodo || '=' || p.monto, ' ' order by p.metodo) from retail.cambio_pagos p where p.cambio_id = :'cambio_partido')
         = 'efectivo=12.00 yape=' || ((:'cp_sube')::numeric - 12)
     and (select sum(d.debe - d.haber) from d where d.cuenta = '101') = 12
     and (select sum(d.debe - d.haber) from d where d.cuenta = '104') = (:'cp_sube')::numeric - 12
     and (select sum(d.debe) = sum(d.haber) from d));
select 'ESCENA|cambio partido de la aliada|' || case when :'cp_aliada' = '' then 'no hay aliada'
  else (exists (select 1 from retail.fn_aliada_cambios(nullif(:'cp_aliada', '')::uuid, retail.fn_hoy_lima(), retail.fn_hoy_lima(), array[:'cp_tienda']::uuid[]) x
                 where x.cambio_id = nullif(:'cambio_aliada', '')::uuid and x.delta <> 0))::text end;
`;
