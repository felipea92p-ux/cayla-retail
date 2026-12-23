#!/usr/bin/env node
/**
 * Pruebas de la diferencia de un cambio pagada con VARIOS medios contra el Postgres local — CAYLA V2 (ADR-0753, Felipe 2026-12-22).
 *
 * EL PROBLEMA. Un cambio guardaba UN medio de pago. Quien pagaba S/ 40 en efectivo y S/ 35 por Yape quedaba anotado con uno solo, y el cajón o el
 * Yape no cuadraban por la otra mitad.
 *
 * CÓMO SE RESUELVE. `registrar_cambio_con_pagos` llama a las funciones de siempre con el medio 'mixto' y anota cada pago en `cambio_pagos`, todo en
 * una transacción. Quien suma plata por medio lee la vista `cambios_por_medio`, que para un cambio de un solo medio devuelve la misma fila.
 *
 * QUÉ CUBRE (la venta de partida: blusa con S/ 10 de descuento + falda, en una boleta de Tienda Lima):
 *    1. Una prenda, paga el cliente: 'mixto', dos pagos que suman la diferencia, los comprobantes de siempre y la actividad con sus dos medios.
 *    2. Lo que leen los demás: el cajón solo cuenta el efectivo; los cobros de la caja, una fila por medio; el Diario, 101 y 104, y cuadra.
 *    3. Se le devuelve: los pagos van en negativo y el cajón baja solo su parte.
 *    4. Una tanda donde una prenda sube y otra baja: cada fila cuadra sola, cada medio suma lo que de verdad se movió, y la tarjeta nunca carga con
 *       lo que va en contra (la máquina esperaría un depósito que no es).
 *    5. Una prenda que vuelve sin reemplazo, dentro de una tanda partida.
 *    6. Tandas al azar: 40 repartos distintos, de dos a cinco medios; siempre cuadra por fila y por medio.
 *    7. Lo que no se puede: montos que no suman la diferencia, un solo medio, uno repetido, desconocido, en cero, negativo o con tres decimales,
 *       un cambio sin diferencia y prendas mal armadas. No queda nada.
 *    8. Sin caja abierta, un reparto con efectivo se rechaza; uno sin efectivo, no.
 *    9. El cajón nunca queda en negativo.
 *   10. Doble clic: el mismo cambio, sin duplicar pagos. El mismo token con otro reparto, o de un cambio de un solo medio, se rechaza.
 *   11. «Revisar si se guardó» lo encuentra.
 *   12. Los candados de la tabla: un pago no se edita ni se borra; un cambio de un medio no admite pagos partidos; uno 'mixto' sin sus pagos no existe.
 *   13. Permisos: la sesión de la web lee y no escribe; quien no ve el cambio no ve sus pagos; sin sesión, nada.
 *   14. Tarjeta y QR en la misma diferencia: dos pagos por depositar, cada uno con su propio id.
 *   15. Un cambio de un solo medio sale en la vista idéntico a su fila de `cambios`.
 *   16. EL VIGÍA DE LECTORES: ninguna función de la base lee `metodo_pago_diferencia` de `cambios` sin estar en la lista de abajo, con su porqué.
 *   17. Las invariantes del vigía ven sano un cambio partido, y la suya grita si se corrompe.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK (nunca se commitea nada), como Felipe (líder) con `request.jwt.claim.sub`; se habla con
 * Postgres por `docker exec … psql`. `PRUEBAS_BASE=otra_base` la corre contra una copia.
 *
 * USO
 *   pnpm pruebas:cambio-varios-medios
 */

import { execFileSync } from "node:child_process";

const CONTENEDOR_LOCAL = process.env.CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const BASE = process.env.PRUEBAS_BASE ?? "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000002"; // integrante de Trujillo (seed): no ve los cambios de Lima

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}

/** Corre un caso en su transacción: la venta de partida (`lineas` prendas en un comprobante de `tipo`) y después `sql`. */
function correr(sql, { lineas = 2, tipo = "boleta", prueba = false, aceptar = true } = {}) {
  try {
    const salida = psql(`begin;\n${PRELUDIO}\n${VENTA({ lineas, tipo, prueba, aceptar })}\n${sql}\nrollback;\n`);
    return { ok: true, lineas: salida.trim().split("\n").filter((x) => x !== "") };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

// `pg_temp.intentar(sql)` devuelve «ok» o «mensaje :: pista» en vez de abortar. `pg_temp.suma_lineas` suma las líneas de un comprobante.
// `pg_temp.invariante(id, cambio)` cuenta lo que esa invariante marca para ese cambio (la consulta tal como está sembrada).
const PRELUDIO = `
create function pg_temp.intentar(p_sql text) returns text language plpgsql as $f$
declare v_msg text; v_hint text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint;
  return v_msg || ' :: ' || coalesce(nullif(v_hint, ''), '-');
end $f$;
create function pg_temp.suma_lineas(p_items jsonb) returns numeric language sql as $f$
  select round(sum(((e ->> 'precio_unitario')::numeric - coalesce((e ->> 'descuento_unitario')::numeric, 0)) * (e ->> 'cantidad')::numeric), 2)
    from jsonb_array_elements(p_items) e;
$f$;
create function pg_temp.invariante(p_id text, p_cambio uuid) returns integer language plpgsql as $f$
declare n integer;
begin
  execute 'select count(*) from (' || (select i.sql from retail.invariantes i where i.id = p_id) || ') x where x.cambio_id = $1' into n using p_cambio;
  return n;
end $f$;
-- Lo que sumó cada medio en los cambios de la venta de partida, como lo ve quien lee la vista: «efectivo=40.00 yape=35.00».
create function pg_temp.medios(p_venta uuid) returns text language sql as $f$
  select string_agg(x.m || '=' || x.s, ' ' order by x.m) from (
    select k.metodo_pago_diferencia as m, sum(k.diferencia)::text as s from retail.cambios_por_medio k join retail.venta_items vi on vi.id = k.venta_item_id
     where vi.venta_id = p_venta and k.diferencia <> 0 group by 1) x;
$f$;
set local request.jwt.claim.sub = '${FELIPE}';
select id as ubic from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'ubic', 'Piso de venta', 'piso_venta'
  where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'ubic' and tipo = 'piso_venta');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'ubic', 'Almacén de tienda', 'almacen_tienda'
  where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'ubic' and tipo = 'almacen_tienda');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'ubic', 'Cuarentena', 'cuarentena'
  where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'ubic' and tipo = 'cuarentena');
select id as sub_cuarentena from retail.sububicaciones where ubicacion_id = :'ubic' and tipo = 'cuarentena' \\gset
select (select count(*) from (
  select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'ubic' and estado = 'abierta'
) x) as _cerro_previa \\gset
select retail.abrir_caja(:'ubic', 500.00, 'prueba automatizada') as caja_id \\gset
-- Series de nota de crédito (B y F) y de nota de venta: la semilla local solo trae boleta y factura.
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero)
  select :'ubic', 'nota_credito', 'BC01', 1
  where not exists (select 1 from retail.series_comprobantes where ubicacion_id = :'ubic' and tipo = 'nota_credito' and serie like 'B%' and archivada_at is null);
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero)
  select :'ubic', 'nota_credito', 'FC01', 1
  where not exists (select 1 from retail.series_comprobantes where ubicacion_id = :'ubic' and tipo = 'nota_credito' and serie like 'F%' and archivada_at is null);
insert into retail.series_comprobantes (ubicacion_id, tipo, serie, siguiente_numero)
  select :'ubic', 'nota_venta', 'NV91', 1
  where not exists (select 1 from retail.series_comprobantes where ubicacion_id = :'ubic' and tipo = 'nota_venta' and archivada_at is null);
-- Las que trae (blusa, falda, pantalón) y las que se lleva (otra casaca, otro pantalón, otra blusa, otra falda, y la misma falda en beige).
select id as v_blu from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
select id as v_fal from retail.variantes where sku = 'FAL-RENA-NEG-M' \\gset
select id as v_pan from retail.variantes where sku = 'PAN-CARL-NEG-30' \\gset
select id as v_cas from retail.variantes where sku = 'CAS-LUCI-BEI-M' \\gset
select id as v_blu2 from retail.variantes where sku = 'BLU-VALE-BLA-M' \\gset
select id as v_fal2 from retail.variantes where sku = 'FAL-ARIA-ROS-M' \\gset
select id as v_falb from retail.variantes where sku = 'FAL-RENA-BEI-M' \\gset
select id as v_sinprecio from retail.variantes where sku = 'CARGO-ESPECIAL-01' \\gset
select retail.fn_sububicacion_por_defecto(:'ubic', 'venta') as sub_piso \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  select x, :'ubic', :'sub_piso', 'entrada', 50, 'colchón de prueba'
    from unnest(array[:'v_blu', :'v_fal', :'v_pan', :'v_cas', :'v_blu2', :'v_fal2', :'v_falb', :'v_sinprecio']::uuid[]) x;
select count(*) as _aplicados from (select retail.fn_aplicar_movimiento(m.id) from retail.movimientos m
  where m.ubicacion_id = :'ubic' and m.motivo = 'colchón de prueba' and m.created_at = now()) a \\gset
select retail.fn_precio_en_sede(:'v_blu', :'ubic') as precio_blu \\gset
select retail.fn_precio_en_sede(:'v_fal', :'ubic') as precio_fal \\gset
select retail.fn_precio_en_sede(:'v_pan', :'ubic') as precio_pan \\gset
select gen_random_uuid() as tok \\gset
`;

/** La venta de partida: blusa con S/ 10 de descuento + falda (+ pantalón con 3 líneas), con su comprobante (aceptado, salvo `aceptar: false`). */
const VENTA = ({ lineas, tipo, prueba, aceptar }) => `
select retail.registrar_venta(
  p_ubicacion_id => :'ubic',
  p_items => jsonb_build_array(
    jsonb_build_object('variante_id', :'v_blu', 'cantidad', 1, 'precio_unitario', (:'precio_blu')::numeric, 'descuento_unitario', 10, 'motivo_descuento', 'liquidacion_temporada'),
    jsonb_build_object('variante_id', :'v_fal', 'cantidad', 1, 'precio_unitario', (:'precio_fal')::numeric, 'descuento_unitario', 0)${
      lineas >= 3 ? `,\n    jsonb_build_object('variante_id', :'v_pan', 'cantidad', 1, 'precio_unitario', (:'precio_pan')::numeric, 'descuento_unitario', 0)` : ""
    }),
  p_pagos => jsonb_build_array(jsonb_build_object('metodo', 'tarjeta',
    'monto', (:'precio_blu')::numeric - 10 + (:'precio_fal')::numeric${lineas >= 3 ? " + (:'precio_pan')::numeric" : ""})),
  p_token => gen_random_uuid(),
  p_tipo_comprobante => '${tipo}',
  p_cliente_tipo_doc => '${tipo === "factura" ? "ruc" : "sin_documento"}',
  p_cliente_num_doc => ${tipo === "factura" ? "'20123456789'" : "null"},
  p_cliente_nombre => ${tipo === "factura" ? "'Empresa de Prueba SAC'" : "null"}) as venta_id \\gset
select id as item1 from retail.venta_items where venta_id = :'venta_id' and variante_id = :'v_blu' \\gset
select id as item2 from retail.venta_items where venta_id = :'venta_id' and variante_id = :'v_fal' \\gset
${lineas >= 3 ? `select id as item3 from retail.venta_items where venta_id = :'venta_id' and variante_id = :'v_pan' \\gset` : ""}
select id as original from retail.comprobantes where venta_id = :'venta_id' \\gset
${prueba ? `update retail.ventas set es_prueba = true where id = :'venta_id';` : ""}
${aceptar ? `update retail.comprobantes set estado = 'aceptado', entorno_transmision = 'sandbox' where id = :'original';` : ""}
`;

/** Una prenda que trae: su línea, lo que se lleva por ella ([variante, cantidad]) y su estado. */
const fila = (item, salidas, { cantidad = 1, condicion = "vendible", motivo = null } = {}) =>
  `jsonb_build_object('venta_item_id', :'${item}', 'cantidad', ${cantidad}, 'condicion', '${condicion}'${motivo ? `, 'motivo', '${motivo}'` : ""}, 'salidas', jsonb_build_array(${salidas
    .map(([v, n = 1]) => `jsonb_build_object('variante_id', :'${v}', 'cantidad', ${n})`)
    .join(", ")}))`;
const cambios = (...filas) => `jsonb_build_array(${filas.join(", ")})`;

/** `registrar_cambio_con_pagos` sin abortar: «ok» o el mensaje con su pista. `pagos`: [[medio, monto SQL], …]. */
const pagosSql = (pagos) => `jsonb_build_array(${pagos.map(([m, monto]) => `jsonb_build_object('metodo', '${m}', 'monto', ${monto})`).join(", ")})`;
const CON_PAGOS = (filas, pagos, { token = "tok", motivo = "talla_chica" } = {}) =>
  `select pg_temp.intentar(format('select retail.registrar_cambio_con_pagos(%L, %L::jsonb, %L::jsonb, ${token ? "%L" : "null"}, %L)', :'ubic', (${filas})::text, (${
    Array.isArray(pagos) ? pagosSql(pagos) : pagos
  })::text, ${token ? `:'${token}', ` : ""}'${motivo}'));`;
/** Lo mismo, y además obliga a los candados diferidos a decir lo suyo ahora. */
const Y_CIERRA = "set constraints all immediate;\nset constraints all deferred;";

const LEAD = `(select id from retail.cambios where token_cliente = :'tok')`;
const DE_LA_VENTA = `retail.cambios c join retail.venta_items vi on vi.id = c.venta_item_id where vi.venta_id = :'venta_id'`;
const PAGOS = `retail.cambio_pagos p where p.cambio_id in (select c.id from ${DE_LA_VENTA})`;
const HOY = `retail.fn_hoy_lima()`;
// La blusa (pagó 69.90) por un pantalón (99.90): +30.00. La falda (74.90) por una casaca (159.90): +85.00; por otra falda (64.90): −10.00.
const SUBE_30 = cambios(fila("item1", [["v_pan"]]));
const BAJA_10 = cambios(fila("item2", [["v_fal2"]]));

let fallos = 0;
function esperar(nombre, ok, detalle) {
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    console.log(`    ${JSON.stringify(detalle).slice(0, 1800)}`);
  }
}
const resumen = (...columnas) => `select concat_ws('|', ${columnas.join(", ")});`;
/** Compara línea por línea; cada esperado es un texto exacto o una expresión. */
function caso(nombre, sql, esperado, opciones) {
  const r = correr(sql, opciones);
  const l = r.ok ? r.lineas : [];
  const ok = r.ok && l.length === esperado.length && esperado.every((e, i) => (e instanceof RegExp ? e.test(l[i]) : l[i] === e));
  esperar(nombre, ok, r.ok ? { salio: l, esperado: esperado.map(String) } : r.mensaje);
}

caso(
  "1 · S/ 30.00 en efectivo (20) y Yape (10): un cambio 'mixto' sin cuenta propia, dos pagos que suman la diferencia, sus dos comprobantes una vez y la actividad con los dos medios",
  `${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10.00"]])}
${Y_CIERRA}
${resumen(
  `(select c.metodo_pago_diferencia || ' ' || c.diferencia || ' ' || (c.cuenta_dinero_id is null) || ' ' || (c.caja_id = :'caja_id') from retail.cambios c where c.id = ${LEAD})`,
  `pg_temp.medios(:'venta_id')`,
  `(select count(*) from ${PAGOS})`,
  `(select string_agg(n.tipo, '+' order by n.tipo) from retail.comprobantes n where n.cambio_id = ${LEAD})`,
  `(select round(nu.total - nc.total, 2) from retail.comprobantes nu, retail.comprobantes nc where nu.cambio_id = ${LEAD} and nu.tipo = 'boleta' and nc.cambio_id = ${LEAD} and nc.tipo = 'nota_credito')`,
  `(select a.detalle ->> 'medio' from retail.actividad a where a.accion = 'cambio_registrado' and a.registro_id = ${LEAD}::text)`,
)}`,
  ["ok", "mixto 30.00 true true|efectivo=20.00 yape=10.00|2|boleta+nota_credito|30.00|efectivo + yape"],
);

caso(
  "2 · el cajón cuenta solo el efectivo; los cobros de la caja, una fila por medio; el Diario lo reparte entre 101 y 104 y cuadra",
  `select cambios_efectivo as caja_antes from retail.fn_calcular_esperado_caja(:'caja_id') \\gset
${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]])}
${resumen(
  `(select cambios_efectivo - (:'caja_antes')::numeric from retail.fn_calcular_esperado_caja(:'caja_id'))`,
  `(select string_agg(x.metodo || '=' || x.monto, ' ' order by x.metodo) || ' ids:' || count(distinct x.pago_id) || '/' || count(distinct x.origen_id) from retail.fn_cobros_de_caja_base(:'caja_id') x where x.origen = 'cambio')`,
  `(select string_agg(z.cuenta || '=' || z.m, ' ' order by z.cuenta) from (select a.cuenta, sum(a.debe - a.haber) as m from retail.fn_asientos(${HOY}, ${HOY}, null) a
      where a.origen_tabla = 'cambios' and a.origen_id = ${LEAD} and a.cuenta in ('101', '104') group by 1) z)`,
  `(select sum(a.debe) = sum(a.haber) from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.origen_tabla = 'cambios' and a.origen_id = ${LEAD})`,
)}`,
  ["ok", "20.00|efectivo=20.00 yape=10.00 ids:2/1|101=20.00 104=10.00|t"],
);

caso(
  "3 · se le devuelven S/ 10.00, S/ 6.50 en efectivo y S/ 3.50 por Plin: los pagos van en negativo y el cajón baja solo S/ 6.50",
  `select cambios_efectivo as caja_antes from retail.fn_calcular_esperado_caja(:'caja_id') \\gset
${CON_PAGOS(BAJA_10, [["efectivo", "6.5"], ["plin", "3.50"]])}
${Y_CIERRA}
${resumen(`pg_temp.medios(:'venta_id')`, `(select cambios_efectivo - (:'caja_antes')::numeric from retail.fn_calcular_esperado_caja(:'caja_id'))`)}`,
  ["ok", "efectivo=-6.50 plin=-3.50|-6.50"],
);

caso(
  "4 · una tanda que sube S/ 30 y baja S/ 10 (neto 20), con tarjeta (12) y efectivo (8): cada fila cuadra, cada medio suma lo que se movió, y la tarjeta no carga con lo que va en contra",
  `${CON_PAGOS(cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_fal2"]])), [["tarjeta", "12"], ["efectivo", "8"]])}
${Y_CIERRA}
${resumen(
  `pg_temp.medios(:'venta_id')`,
  `(select bool_and(c.diferencia = (select sum(p.monto) from retail.cambio_pagos p where p.cambio_id = c.id)) from ${DE_LA_VENTA})`,
  `(select string_agg(p.metodo || '=' || p.monto, ' ' order by p.monto) from ${PAGOS})`,
  `(select round(sum(c.diferencia), 2) from ${DE_LA_VENTA})`,
)}`,
  ["ok", "efectivo=8.00 tarjeta=12.00|t|efectivo=-10.00 tarjeta=12.00 efectivo=18.00|20.00"],
);

caso(
  "5 · trae dos y se lleva una más cara: la prenda sin reemplazo resta entera de un solo medio y la cuenta (S/ 15.10) se paga con dos",
  `${CON_PAGOS(cambios(fila("item1", []), fila("item2", [["v_cas"]])), [["yape", "10"], ["plin", "5.10"]])}
${Y_CIERRA}
${resumen(`(select round(sum(c.diferencia), 2) from ${DE_LA_VENTA})`, `pg_temp.medios(:'venta_id')`, `(select count(*) from ${DE_LA_VENTA} and c.variante_nueva_id is null)`)}`,
  ["ok", "15.10|plin=5.10 yape=10.00|1"],
);

caso(
  "6 · 40 tandas al azar, de dos a cinco medios: cada fila suma su diferencia y cada medio suma lo que se dijo",
  `create temp table azar (dice text);
do $$
declare
  i integer; v_neto numeric; v_resto numeric; v_monto numeric; v_pagos jsonb; v_id uuid; v_mal text; v_n integer; v_medios text[]; v_filas jsonb; k integer;
  v_vars uuid[] := array(select v.id from retail.variantes v where v.sku in ('PAN-CARL-NEG-30', 'CAS-LUCI-BEI-M', 'BLU-VALE-BLA-M', 'FAL-ARIA-ROS-M', 'FAL-RENA-BEI-M') order by v.sku);
  v_items uuid[] := array(select vi.id from retail.venta_items vi where vi.venta_id = current_setting('prueba.venta')::uuid order by vi.id);
  v_ubic uuid := current_setting('prueba.ubic')::uuid;
begin
  perform setseed(0.42);
  for i in 1 .. 40 loop
    begin
      v_filas := jsonb_build_array(
        jsonb_build_object('venta_item_id', v_items[1], 'salidas', jsonb_build_array(jsonb_build_object('variante_id', v_vars[1 + floor(random() * 5)::int], 'cantidad', 1 + floor(random() * 2)::int))),
        jsonb_build_object('venta_item_id', v_items[2], 'salidas', case when random() < 0.3 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('variante_id', v_vars[1 + floor(random() * 5)::int], 'cantidad', 1)) end),
        jsonb_build_object('venta_item_id', v_items[3], 'salidas', jsonb_build_array(jsonb_build_object('variante_id', v_vars[1 + floor(random() * 5)::int], 'cantidad', 1))));
      -- La diferencia la dice la base: se registra con un medio, se lee y se deshace.
      begin
        v_id := retail.registrar_cambio_tanda(v_ubic, v_filas, 'transferencia', null, 'otro');
        v_neto := (select sum(c.diferencia) from retail.cambios c where c.id = v_id or c.tanda_id = v_id);
        raise exception 'deshacer' using errcode = 'P0099';
      exception when sqlstate 'P0099' then null; end;
      if abs(v_neto) < 1 then raise exception 'sin diferencia' using errcode = 'P0098'; end if;
      v_n := 2 + floor(random() * 4)::int;
      v_medios := array(select m from unnest(array['efectivo', 'tarjeta', 'yape', 'plin', 'transferencia', 'qr']) m order by random() limit v_n);
      v_resto := abs(v_neto); v_pagos := '[]';
      for k in 1 .. v_n loop
        v_monto := case when k = v_n then v_resto else greatest(0.01, round((v_resto * random() * 0.6)::numeric, 2)) end;
        v_resto := v_resto - v_monto;
        v_pagos := v_pagos || jsonb_build_object('metodo', v_medios[k], 'monto', v_monto);
      end loop;
      v_id := retail.registrar_cambio_con_pagos(v_ubic, v_filas, v_pagos, null, 'otro');
      set constraints all immediate;
      set constraints all deferred;
      v_mal := (select string_agg(x.dice, '; ') from (
        select 'fila ' || c.diferencia || ' vs ' || coalesce(sum(p.monto), 0) as dice from retail.cambios c left join retail.cambio_pagos p on p.cambio_id = c.id
         where c.id = v_id or c.tanda_id = v_id group by c.id having c.diferencia <> coalesce(sum(p.monto), 0)
        union all
        select 'medio ' || (e ->> 'metodo') from jsonb_array_elements(v_pagos) e
         where (e ->> 'monto')::numeric * sign(v_neto) <> (select coalesce(sum(p.monto), 0) from retail.cambio_pagos p join retail.cambios c on c.id = p.cambio_id
                                                            where (c.id = v_id or c.tanda_id = v_id) and p.metodo = e ->> 'metodo')) x);
      raise exception '%', coalesce('MAL ' || v_mal || ' ' || v_pagos::text || ' ' || v_filas::text, 'cuadra ' || v_n) using errcode = 'P0098';
    exception when sqlstate 'P0098' then insert into azar values (split_part(sqlerrm, ' ', 1) || case when sqlerrm like 'MAL%' then sqlerrm else '' end);
    end;
  end loop;
end $$;
select (select count(*) from azar where dice = 'cuadra') >= 35, (select count(*) from azar where dice like 'MAL%'), (select min(dice) from azar where dice like 'MAL%');`.replace(
    "create temp table azar",
    "select set_config('prueba.venta', :'venta_id', true) as _a, set_config('prueba.ubic', :'ubic', true) as _b \\gset\ncreate temp table azar",
  ),
  ["t|0|"],
  { lineas: 3 },
);

{
  const malos = [
    ["no suman la diferencia (falta)", [["efectivo", "20"], ["yape", "9.99"]], /La diferencia es S\/ 30\.00 y lo anotado suma S\/ 29\.99.*pagos_no_cuadran/],
    ["no suman la diferencia (sobra)", [["efectivo", "20"], ["yape", "20"]], /pagos_no_cuadran/],
    ["un solo medio", [["yape", "30"]], /pagos_mal_armados/],
    ["un medio repetido", [["yape", "10"], ["yape", "20"]], /pagos_mal_armados/],
    ["un medio que no existe", [["cheque", "10"], ["yape", "20"]], /pagos_mal_armados/],
    ["'mixto' como medio", [["mixto", "10"], ["yape", "20"]], /pagos_mal_armados/],
    ["un monto en cero", [["efectivo", "0"], ["yape", "30"]], /pagos_mal_armados/],
    ["un monto negativo", [["efectivo", "-10"], ["yape", "40"]], /pagos_mal_armados/],
    ["tres decimales", [["efectivo", "10.005"], ["yape", "19.995"]], /pagos_mal_armados/],
  ];
  const r = correr(`${malos.map(([, pagos]) => CON_PAGOS(SUBE_30, pagos, { token: null })).join("\n")}
${CON_PAGOS(SUBE_30, "'null'::jsonb", { token: null })}
${CON_PAGOS(SUBE_30, `'{"metodo":"yape"}'::jsonb`, { token: null })}
${CON_PAGOS(cambios(fila("item2", [["v_falb"]])), [["efectivo", "1"], ["yape", "1"]], { token: null })}
${CON_PAGOS("'[]'::jsonb", [["efectivo", "1"], ["yape", "1"]], { token: null })}
${CON_PAGOS(`'[{"venta_item_id":"no-es-un-id","salidas":[]}]'::jsonb`, [["efectivo", "1"], ["yape", "1"]], { token: null })}
${CON_PAGOS(cambios(fila("item1", [])), [["efectivo", "1"], ["yape", "1"]], { token: null })}
${resumen(`(select count(*) from ${DE_LA_VENTA})`, `(select count(*) from retail.comprobantes n where n.cambio_id is not null and n.created_at = now())`, `coalesce(current_setting('retail.cambio_medios', true), '')`, `coalesce(current_setting('retail.en_tanda', true), '')`)}`);
  const l = r.ok ? r.lineas : [];
  malos.forEach(([dice, , patron], i) => esperar(`7 · se rechaza: ${dice}`, patron.test(l[i] ?? ""), r.ok ? l[i] : r.mensaje));
  const n = malos.length;
  esperar("7 · se rechazan los pagos que no son una lista, un cambio sin diferencia, y las prendas vacías, mal escritas o sin llevarse nada", /pagos_mal_armados/.test(l[n] ?? "") && /pagos_mal_armados/.test(l[n + 1] ?? "") && /pagos_no_cuadran/.test(l[n + 2] ?? "") && /tanda_mal_armada/.test(l[n + 3] ?? "") && /tanda_mal_armada/.test(l[n + 4] ?? "") && /Indica qué prendas se lleva/.test(l[n + 5] ?? ""), l.slice(n));
  esperar("7 · y de todo eso no queda nada: ni cambios, ni comprobantes, ni marcas de la transacción", l[n + 6] === "0|0||", l[n + 6]);
}

caso(
  "8 · sin caja abierta: con efectivo en el reparto se rechaza; con Yape y tarjeta, se guarda",
  `do $$ begin perform retail.cerrar_caja(id, 0) from retail.cajas where estado = 'abierta'; end $$;
${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]], { token: null })}
${CON_PAGOS(SUBE_30, [["tarjeta", "20"], ["yape", "10"]])}
${Y_CIERRA}
select pg_temp.medios(:'venta_id');`,
  [/^No hay una caja abierta/, "ok", "tarjeta=20.00 yape=10.00"],
);

caso(
  "9 · el cajón nunca queda en negativo: devolver en efectivo más de lo que hay se rechaza al cerrar la transacción",
  `select esperado as hay from retail.fn_calcular_esperado_caja(:'caja_id') \\gset
select retail.registrar_movimiento_caja(p_caja_id => :'caja_id', p_tipo => 'egreso', p_monto => (:'hay')::numeric - 2, p_motivo => 'Retiro de efectivo') as _r \\gset
${CON_PAGOS(BAJA_10, [["efectivo", "6"], ["yape", "4"]], { token: null })}
select pg_temp.intentar('set constraints all immediate');`,
  ["ok", /caj/i],
);

caso(
  "10 · el mismo token dos veces: un cambio y dos pagos; con otro reparto, o de un cambio de un solo medio, se rechaza",
  `${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]])}
${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]])}
${CON_PAGOS(SUBE_30, [["yape", "10.00"], ["efectivo", "20.00"]])}
${CON_PAGOS(SUBE_30, [["efectivo", "10"], ["yape", "20"]])}
${resumen(`(select count(*) from ${DE_LA_VENTA})`, `(select count(*) from ${PAGOS})`, `(select count(*) from retail.comprobantes where cambio_id = ${LEAD})`)}
select gen_random_uuid() as tok2 \\gset
select pg_temp.intentar(format('select retail.registrar_cambio(%L, %L, %L, 1, %L, %L, %L)', :'item2', :'ubic', :'v_cas', 'yape', :'tok2', 'otro'));
${CON_PAGOS(cambios(fila("item2", [["v_cas"]])), [["efectivo", "80"], ["yape", "5"]], { token: "tok2" })}`,
  ["ok", "ok", "ok", /token_reusado/, "1|2|2", "ok", /token_reusado/],
);

caso(
  "11 · «revisar si se guardó» encuentra el que quedó y dice «no llegó» del que nunca llegó",
  `${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]])}
select retail.fn_resolver_intento('registrar_cambio_con_pagos', :'tok')->>'estado';
select retail.fn_resolver_intento('registrar_cambio_con_pagos', gen_random_uuid())->>'estado';`,
  ["ok", "hecho", "no_llego"],
);

caso(
  "12 · los candados: un pago no se edita ni se borra; un cambio de un medio no admite pagos partidos; uno 'mixto' sin sus pagos, o con uno al revés, no existe",
  `${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]])}
${Y_CIERRA}
select pg_temp.intentar(format('update retail.cambio_pagos set monto = 5 where cambio_id = %L', ${LEAD}));
select pg_temp.intentar(format('delete from retail.cambio_pagos where cambio_id = %L', ${LEAD}));
select pg_temp.intentar(format('insert into retail.cambio_pagos (cambio_id, metodo, monto) values (%L, ''plin'', 5); set constraints all immediate', ${LEAD}));
select pg_temp.intentar(format('insert into retail.cambio_pagos (cambio_id, metodo, monto) values (%L, ''plin'', 5), (%L, ''qr'', -5); set constraints all immediate', ${LEAD}, ${LEAD}));
select pg_temp.intentar(format('select retail.registrar_cambio(%L, %L, %L, 1, ''yape'', null, ''otro''); insert into retail.cambio_pagos (cambio_id, metodo, monto) select id, ''plin'', 85 from retail.cambios where venta_item_id = %L; set constraints all immediate', :'item2', :'ubic', :'v_cas', :'item2'));
select pg_temp.intentar(format('select retail.registrar_cambio(%L, %L, %L, 1, ''mixto'', null, ''otro''); set constraints all immediate', :'item2', :'ubic', :'v_cas'));
select pg_temp.medios(:'venta_id');`,
  ["ok", /cambio_pago_sellado/, /cambio_pago_sellado/, /cambio_pagos_no_cuadran/, /cambio_pagos_no_cuadran/, /cambio_pagos_no_cuadran/, /cambio_pagos_no_cuadran/, "efectivo=20.00 yape=10.00"],
);

caso(
  "13 · la sesión de la web lee los pagos de lo que ve y no puede escribirlos; quien no ve el cambio no ve sus pagos; sin sesión, nada",
  `${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]])}
${Y_CIERRA}
select ${LEAD} as lead \\gset
set local role authenticated;
select count(*) from retail.cambio_pagos where cambio_id = :'lead';
select count(*) from retail.cambios_por_medio where id = :'lead';
select pg_temp.intentar(format('insert into retail.cambio_pagos (cambio_id, metodo, monto) values (%L, ''plin'', 5)', :'lead'));
set local request.jwt.claim.sub = '${MICAELA}';
select (select count(*) from retail.cambios where id = :'lead'), (select count(*) from retail.cambio_pagos where cambio_id = :'lead'), (select count(*) from retail.cambios_por_medio where id = :'lead');
set local role anon;
select pg_temp.intentar('select count(*) from retail.cambio_pagos');
select pg_temp.intentar('select retail.registrar_cambio_con_pagos(gen_random_uuid(), ''[]'', ''[]'')');
reset role;`,
  ["ok", "2", "2", /permission denied/, "0|0|0", /permission denied/, /permission denied/],
);

caso(
  "14 · tarjeta y QR en la misma diferencia: dos pagos por depositar, cada uno con su id y su monto, y ninguno con el id del cambio",
  `${CON_PAGOS(SUBE_30, [["tarjeta", "18"], ["qr", "12"]])}
select string_agg(x.medio || '=' || x.monto, ' ' order by x.medio), count(distinct x.origen_id), bool_or(x.origen_id = ${LEAD})
  from retail.cuentas_dinero cd cross join lateral retail.fn_pos_pagos_por_depositar(cd.id, ${HOY}, ${HOY}) x
 where cd.tipo = 'por_abonar' and x.origen = 'cambio' and x.origen_id in (select p.id from ${PAGOS} union select ${LEAD});`,
  ["ok", "qr=12.00 tarjeta=18.00|2|f"],
);

caso(
  "15 · un cambio de un solo medio (o sin diferencia) sale en la vista idéntico a su fila de `cambios`",
  `select pg_temp.intentar(format('select retail.registrar_cambio(%L, %L, %L, 1, ''yape'', null, ''otro'')', :'item1', :'ubic', :'v_pan'));
select pg_temp.intentar(format('select retail.registrar_cambio(%L, %L, %L, 1, null, null, ''otro_color'')', :'item2', :'ubic', :'v_falb'));
select count(*), bool_and(k.pago_id = c.id and k.diferencia = c.diferencia and k.metodo_pago_diferencia is not distinct from c.metodo_pago_diferencia
                          and k.cuenta_dinero_id is not distinct from c.cuenta_dinero_id and k.caja_id is not distinct from c.caja_id and k.created_at = c.created_at)
  from retail.cambios c join retail.venta_items vi on vi.id = c.venta_item_id join retail.cambios_por_medio k on k.id = c.id where vi.venta_id = :'venta_id';`,
  ["ok", "ok", "2|t"],
);

{
  // Quien lea `metodo_pago_diferencia` de `cambios` no ve los medios de un cambio partido. Cada función de esta lista tiene su porqué; una nueva lee
  // `retail.cambios_por_medio` o se suma aquí con el suyo.
  const PUEDEN = {
    registrar_cambio: "escribe el medio",
    registrar_cambio_varias: "escribe el medio",
    registrar_cambio_tanda: "pasa el medio a cada fila",
    registrar_cambio_con_pagos: "escribe 'mixto' y sus pagos",
    fn_cambios_sellar: "sella la cuenta de un cambio de un solo medio",
    fn_cambio_pagos_cuadran: "el candado de 'mixto'",
    fn_actividad_cambio: "nombra los medios de un cambio partido",
    fn_aliada_cambios: "solo lo nombra (la plata la suma desde la vista)",
    fn_aliada_filas: "una lista que ya no se usa (`cambiados`, ADR-0560)",
    fn_claure_filas: "una lista que ya no se usa (`cambiados`, ADR-0560)",
    fn_asientos: "lo trae en su lista de cambios; las dos líneas de plata leen la vista",
  };
  const lectores = psql(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'retail' and p.prosrc like '%metodo_pago_diferencia%' and p.prosrc ~* '(from|join)\\s+(retail\\.)?cambios\\y' order by 1;`)
    .trim()
    .split("\n")
    .filter(Boolean);
  const nuevos = [...new Set(lectores)].filter((f) => !(f in PUEDEN));
  esperar("16 · ninguna función nueva suma plata de `cambios` por su medio: leen `cambios_por_medio`, o están en la lista con su porqué", nuevos.length === 0, nuevos);
}

caso(
  "17 · el vigía ve sano un cambio partido (INV-22, INV-30 y la suya, INV-32), y la suya grita si alguien corrompe un pago por fuera",
  `${CON_PAGOS(SUBE_30, [["efectivo", "20"], ["yape", "10"]])}
${Y_CIERRA}
select pg_temp.invariante('INV-22', ${LEAD}), pg_temp.invariante('INV-30', ${LEAD}), pg_temp.invariante('INV-32', ${LEAD});
alter table retail.cambio_pagos disable trigger cambio_pagos_sellar;
update retail.cambio_pagos set monto = monto + 5 where cambio_id = ${LEAD} and metodo = 'yape';
select pg_temp.invariante('INV-32', ${LEAD});`,
  ["ok", "0|0|0", "1"],
);

console.log(fallos === 0 ? "\nTodas las pruebas en verde." : `\n${fallos} prueba(s) en rojo.`);
process.exit(fallos === 0 ? 0 : 1);
