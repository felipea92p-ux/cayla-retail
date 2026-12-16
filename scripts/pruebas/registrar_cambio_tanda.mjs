#!/usr/bin/env node
/**
 * Pruebas de `retail.registrar_cambio_tanda` contra el Postgres local — CAYLA V2 (ADR-0747, Felipe 2026-12-15).
 *
 * EL PROBLEMA. Un cliente que trae VARIAS prendas de una misma boleta y se lleva otras no podía cambiarlas juntas: cada prenda era un cambio
 * aparte, con su propia diferencia que cobrar o devolver, su propia nota de crédito y su propio comprobante nuevo. Felipe pidió una sola
 * cuenta: la diferencia de toda la tanda se cobra o se devuelve UNA vez y sale UN comprobante nuevo y UNA nota de crédito.
 *
 * CÓMO SE RESUELVE. La tanda llama a `registrar_cambio_varias` una vez por cada prenda que trae, todas en la misma transacción (todo o nada).
 * Así cada prenda que trae queda como un cambio de los de siempre (su entrada, sus salidas, su diferencia, sus candados) y ninguna lectura
 * de Caja, Finanzas, Claure, metas o del vigía tiene que aprender nada nuevo. Lo único de la tanda: `cambios.tanda_id` en las filas que
 * siguen a la primera, y los documentos, que salen UNA vez colgados de la primera (`fn_documentos_de_la_tanda`).
 *
 * QUÉ CUBRE (la venta de partida: blusa con S/ 10 de descuento + falda, en una boleta de Tienda Lima):
 *    1. Dos prendas por dos: dos cambios normales (cada uno con su entrada y sus salidas), una tanda, y la suma de sus diferencias.
 *    2. Los documentos salen UNA vez: un comprobante nuevo (todo lo que se llevó) y una nota de crédito (todo lo que trajo), colgados de la
 *       primera fila; nuevo − nota = la diferencia total; las líneas suman; ninguna otra fila tiene documentos.
 *    3. Una fila negativa y otra positiva, en efectivo: la tanda cuadra con la suma y el cajón no queda negativo.
 *    4. Todo o nada: si la segunda prenda falla (sin precio), no queda NADA de la primera; y la marca de tanda no queda puesta.
 *    5. Doble clic con el mismo token: la misma tanda, sin duplicar filas ni documentos; el mismo token con OTRA tanda se rechaza.
 *    6. «Revisar si se guardó» encuentra la tanda.
 *    7. Una sola boleta y de 2 a 10 prendas: ventas distintas, una línea repetida, una sola prenda, once, o una sin lo que se lleva, se rechazan.
 *    8. Boleta sin aceptar: el comprobante nuevo sale, la nota queda por emitir (una sola) y la emite el barrido.
 *    9. Nota 06 si la tanda cubre toda la boleta; 07 si cubre solo parte, con SOLO esas prendas.
 *   10. Una prenda con defecto va a cuarentena (y solo ella); las otras vuelven al piso.
 *   11. Sin diferencia en ninguna prenda: no sale ningún documento (como un cambio de siempre).
 *   12. Un regalo: el comprobante nuevo sale al cliente que se indica; la nota, siempre al de la compra.
 *   13. Una venta de prueba no emite nada.
 *   14. El vigía (INV-30) mira el grupo: una tanda sana no se marca, y una cuyo comprobante nuevo cobra de más sí.
 *   15. `registrar_cambio_varias` suelto sigue emitiendo sus documentos después de una tanda (la marca no se le pega).
 *   16. Sin token también se guarda (sin idempotencia).
 *   17. Cada prenda que trae lleva su propio motivo (la cajera cambia «por turnos»); el de la tanda es el de las que no lo traen.
 *   18. Traer dos y llevarse UNA más cara (parte 4): la prenda sin reemplazo queda con `variante_nueva_id` nulo, su valor resta de la cuenta, y los
 *       documentos salen una vez (una nota por las dos, una boleta por la que se lleva).
 *   19. Una tanda donde nadie se lleva nada se rechaza (es una devolución) y no deja nada.
 *   20. Fuera de una tanda no se puede: ni sin prendas, ni con la marca a medias, ni forzando la marca (el disparador diferido lo para).
 *   21. Dos prendas por una más barata, en efectivo: el neto es una devolución de plata y el cajón la refleja.
 *   22. Lo que leen los demás: la actividad lo dice, los asientos devuelven su costo al inventario, los tres lectores de ventas no se rompen y el
 *       vigía (INV-30 e INV-31) lo ve sano; y grita si se corrompe.
 *   23 y 24. Dos sesiones a la vez: la tanda toma sus candados (prendas y líneas de la compra) en orden fijo, antes de su primera fila, así que
 *       no se espera en círculo con una venta, otra tanda o una devolución.
 *   25. La vista previa de los documentos rechaza lo mal armado con su mensaje, no con un error de Postgres.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK (nunca se commitea nada), como Felipe (líder) con `request.jwt.claim.sub`; se habla con
 * Postgres por `docker exec … psql`. `PRUEBAS_BASE=otra_base` la corre contra una copia.
 *
 * USO
 *   pnpm pruebas:registrar-cambio-tanda
 */

import { execFileSync, spawn } from "node:child_process";

const CONTENEDOR_LOCAL = process.env.CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const BASE = process.env.PRUEBAS_BASE ?? "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)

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
// `pg_temp.inv30(lead)` cuenta lo que INV-30 marca para ese cambio (la consulta tal como está sembrada en `retail.invariantes`).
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
create function pg_temp.inv30(p_cambio uuid) returns integer language plpgsql as $f$
declare n integer;
begin
  execute 'select count(*) from (' || (select i.sql from retail.invariantes i where i.id = 'INV-30') || ') x where x.cambio_id = $1' into n using p_cambio;
  return n;
end $f$;
create function pg_temp.inv22(p_cambio uuid) returns integer language plpgsql as $f$
declare n integer;
begin
  execute 'select count(*) from (' || (select i.sql from retail.invariantes i where i.id = 'INV-22') || ') x where x.cambio_id = $1' into n using p_cambio;
  return n;
end $f$;
create function pg_temp.inv31(p_cambio uuid) returns integer language plpgsql as $f$
declare n integer;
begin
  execute 'select count(*) from (' || (select i.sql from retail.invariantes i where i.id = 'INV-31') || ') x where x.cambio_id = $1' into n using p_cambio;
  return n;
end $f$;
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
/** La llamada a la tanda, sin abortar: devuelve «ok» o el mensaje con su pista. */
const TANDA = (filas, { metodo = "tarjeta", token = "tok", motivo = "talla_chica", cliente = null } = {}) =>
  `select pg_temp.intentar(format('select retail.registrar_cambio_tanda(%L, %L::jsonb, %L, ${token ? "%L" : "null"}, %L, %L::jsonb)', :'ubic', (${filas})::text, '${metodo}', ${
    token ? `:'${token}', ` : ""
  }'${motivo}', ${cliente ? `'${cliente}'` : "null"}));`;

// Dos prendas por dos, la forma más común: la blusa (pagó 69.90) por un pantalón (99.90) y la falda (74.90) por una casaca (159.90).
const DOS_POR_DOS = cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_cas"]]));
const LEAD = `(select id from retail.cambios where token_cliente = :'tok')`;
const CAMBIOS_DE_LA_VENTA = `retail.cambios c where c.venta_item_id in (:'item1', :'item2')`;
const PAGADO_BLU_FAL = `((:'precio_blu')::numeric - 10 + (:'precio_fal')::numeric)`;

let fallos = 0;
function esperar(nombre, ok, detalle) {
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    console.log(`    ${JSON.stringify(detalle).slice(0, 1800)}`);
  }
}
const resumen = (...columnas) => `select concat_ws('|', ${columnas.join(", ")});`;

// ---------------------------------------------------------------------------------------------------------------------------------------
// 1 · Dos prendas por dos: dos cambios de siempre, una tanda
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(DOS_POR_DOS)}
${resumen(
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select count(*) from retail.cambios where token_cliente = :'tok' and venta_item_id = :'item1' and tanda_id is null)`,
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA} and c.venta_item_id = :'item2' and c.tanda_id = ${LEAD})`,
  `(select count(*) from retail.movimientos m join retail.cambios c on c.id = m.cambio_id where c.venta_item_id in (:'item1', :'item2') and m.tipo = 'entrada')`,
  `(select count(*) from retail.movimientos m join retail.cambios c on c.id = m.cambio_id where c.venta_item_id in (:'item1', :'item2') and m.tipo = 'salida')`,
  `(select count(*) from retail.cambio_salidas s join retail.cambios c on c.id = s.cambio_id where c.venta_item_id in (:'item1', :'item2'))`,
  `(select (sum(c.diferencia) = (select sum(s.precio_unitario * s.cantidad) from retail.cambio_salidas s join retail.cambios c2 on c2.id = s.cambio_id where c2.venta_item_id in (:'item1', :'item2')) - ${PAGADO_BLU_FAL}) from ${CAMBIOS_DE_LA_VENTA})`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "1 · dos prendas por dos: dos cambios de siempre (cada uno con su entrada y su salida), el primero lleva el token y el segundo es de su tanda; la suma de las diferencias es lo que se lleva menos lo que pagó",
    r.ok && l[0] === "ok" && l[1] === "2|1|1|2|2|2|t",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 2 · Los documentos salen UNA vez, colgados de la primera fila
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(DOS_POR_DOS)}
${resumen(
  `(select count(*) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo <> 'nota_credito')`,
  `(select n.tipo from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo <> 'nota_credito')`,
  `(select count(*) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select n.motivo from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select jsonb_array_length(n.items) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select (round(nu.total - nc.total, 2) = (select round(sum(c.diferencia), 2) from ${CAMBIOS_DE_LA_VENTA}))
     from retail.comprobantes nu, retail.comprobantes nc where nu.cambio_id = ${LEAD} and nu.tipo <> 'nota_credito' and nc.cambio_id = ${LEAD} and nc.tipo = 'nota_credito')`,
  `(select count(*) from retail.comprobantes n where n.cambio_id in (select c.id from ${CAMBIOS_DE_LA_VENTA}) and n.cambio_id <> ${LEAD})`,
  `(select bool_and(pg_temp.suma_lineas(n.items) = n.total and round(n.subtotal + n.igv, 2) = n.total) from retail.comprobantes n where n.cambio_id = ${LEAD})`,
  `(select (nc.total = round(${PAGADO_BLU_FAL}, 2)) from retail.comprobantes nc where nc.cambio_id = ${LEAD} and nc.tipo = 'nota_credito')`,
  `(select n.venta_id is null from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo <> 'nota_credito')`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "2 · los documentos salen UNA vez colgados del primer cambio: un comprobante nuevo (boleta, sin venta) y una nota 06 con las dos prendas; nuevo − nota = la diferencia total; las líneas suman; ningún otro cambio de la tanda tiene documentos",
    r.ok && l[0] === "ok" && l[1] === "1|boleta|1|06|2|t|0|t|t|t",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 3 · Una fila negativa y otra positiva, en efectivo
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  // La blusa (69.90) por un pantalón (99.90): +30. La falda (74.90) por otra falda (64.90): −10. Neto +20.
  const r = correr(`${TANDA(cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_fal2"]])), { metodo: "efectivo" })}
set constraints all immediate;
${resumen(
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select round(sum(c.diferencia), 2) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select string_agg(c.diferencia::text, '/' order by c.diferencia desc) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select round(sum(c.diferencia), 2) from retail.cambios c where c.caja_id = :'caja_id' and c.metodo_pago_diferencia = 'efectivo')`,
  `(select round(nu.total - nc.total, 2) from retail.comprobantes nu, retail.comprobantes nc where nu.cambio_id = ${LEAD} and nu.tipo <> 'nota_credito' and nc.cambio_id = ${LEAD} and nc.tipo = 'nota_credito')`,
)}`);
  const l = r.ok ? r.lineas : [];
  const [filas, neto, porFila, cajon, docs] = (l[1] ?? "").split("|");
  esperar(
    "3 · una prenda sube S/ 30 y otra baja S/ 10 en efectivo: dos cambios, neto +20.00 (cada fila con su signo), el cajón suma lo mismo y el comprobante nuevo menos la nota da lo mismo",
    r.ok && l[0] === "ok" && filas === "2" && Number(neto) === 20 && porFila === "30.00/-10.00" && Number(cajon) === 20 && Number(docs) === 20,
    r.ok ? l : r.mensaje,
  );
}
{
  // Las dos bajan: la blusa por otra blusa de 69.90 (0) y la falda por otra falda de 64.90 (−10), todo en efectivo: devuelve S/ 10 del cajón.
  const r = correr(`${TANDA(cambios(fila("item1", [["v_blu2"]]), fila("item2", [["v_fal2"]])), { metodo: "efectivo" })}
set constraints all immediate;
${resumen(
  `(select round(sum(c.diferencia), 2) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select round(sum(c.diferencia), 2) from retail.cambios c where c.caja_id = :'caja_id' and c.metodo_pago_diferencia = 'efectivo')`,
)}`);
  const l = r.ok ? r.lineas : [];
  const [neto, cajon] = (l[1] ?? "").split("|");
  esperar("3b · si en total se devuelve plata en efectivo, el cajón la tiene y baja lo mismo", r.ok && l[0] === "ok" && Number(neto) === -10 && Number(cajon) === -10, r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 4 · Todo o nada
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  // La segunda prenda que se lleva no tiene precio (la bolsa de obsequio): la tanda entera se rechaza.
  const r = correr(`select coalesce((select sum(cantidad) from retail.stock where variante_id = :'v_pan' and ubicacion_id = :'ubic'), 0) as stock_pan_antes \\gset
${TANDA(cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_sinprecio"]])))}
${resumen(
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select count(*) from retail.movimientos m join retail.cambios c on c.id = m.cambio_id where c.venta_item_id in (:'item1', :'item2'))`,
  `(select count(*) from retail.comprobantes where cambio_id in (select c.id from ${CAMBIOS_DE_LA_VENTA}))`,
  `(coalesce((select sum(cantidad) from retail.stock where variante_id = :'v_pan' and ubicacion_id = :'ubic'), 0) - :'stock_pan_antes')`,
  `(coalesce(current_setting('retail.en_tanda', true), ''))`,
)}
-- Y la marca no queda puesta: un cambio de una por varias sigue emitiendo sus documentos.
select pg_temp.intentar(format('select retail.registrar_cambio_varias(%L, %L, %L::jsonb, 1, %L, %L)', :'item1', :'ubic',
  jsonb_build_array(jsonb_build_object('variante_id', :'v_pan', 'cantidad', 1))::text, 'tarjeta', gen_random_uuid()));
select (select count(*) from retail.comprobantes n join retail.cambios c on c.id = n.cambio_id where c.venta_item_id = :'item1');`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "4 · si una prenda falla (sin precio) no queda NADA: ni cambios, ni stock movido, ni documentos; y la marca de tanda no queda puesta (el cambio suelto de después sí emite sus dos documentos)",
    r.ok && /^cambio_sin_precio/.test(l[0] ?? "") && l[1] === "0|0|0|0|" && l[2] === "ok" && l[3] === "2",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 5 · Doble clic con el mismo token, y token reusado con otra tanda
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(DOS_POR_DOS)}
${TANDA(DOS_POR_DOS)}
${resumen(
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select count(*) from retail.movimientos m join retail.cambios c on c.id = m.cambio_id where c.venta_item_id in (:'item1', :'item2'))`,
  `(select count(*) from retail.comprobantes where cambio_id = ${LEAD})`,
)}
${TANDA(cambios(fila("item1", [["v_cas"]]), fila("item2", [["v_pan"]])))}`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "5 · el mismo token dos veces devuelve la misma tanda (dos cambios, cuatro movimientos, un comprobante nuevo y una nota); el mismo token con OTRA tanda se rechaza",
    r.ok && l[0] === "ok" && l[1] === "ok" && l[2] === "2|4|2" && /token_reusado/.test(l[3] ?? ""),
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 6 · «Revisar si se guardó»
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(DOS_POR_DOS)}
select retail.fn_resolver_intento('registrar_cambio_tanda', :'tok')->>'estado';
select retail.fn_resolver_intento('registrar_cambio_tanda', gen_random_uuid())->>'estado';`);
  const l = r.ok ? r.lineas : [];
  esperar("6 · «revisar si se guardó» encuentra la tanda que sí quedó, y dice «no llegó» de un token que nunca llegó", r.ok && l[0] === "ok" && l[1] === "hecho" && l[2] === "no_llego", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 7 · Una sola boleta, de 2 a 10 prendas
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(
    `-- Una segunda venta (otra boleta) con el pantalón, para mezclar prendas de dos compras.
select retail.registrar_venta(p_ubicacion_id => :'ubic',
  p_items => jsonb_build_array(jsonb_build_object('variante_id', :'v_pan', 'cantidad', 1, 'precio_unitario', (:'precio_pan')::numeric, 'descuento_unitario', 0)),
  p_pagos => jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', (:'precio_pan')::numeric)), p_token => gen_random_uuid(),
  p_tipo_comprobante => 'boleta', p_cliente_tipo_doc => 'sin_documento') as venta2 \\gset
select id as item_otra from retail.venta_items where venta_id = :'venta2' \\gset
${TANDA(cambios(fila("item1", [["v_cas"]]), fila("item_otra", [["v_cas"]])), { token: null })}
${TANDA(cambios(fila("item1", [["v_cas"]]), fila("item1", [["v_pan"]])), { token: null })}
${TANDA(cambios(fila("item1", [["v_cas"]])), { token: null })}
${TANDA(`jsonb_build_array(${Array.from({ length: 11 }, () => fila("item1", [["v_cas"]])).join(", ")})`, { token: null })}
select count(*) from ${CAMBIOS_DE_LA_VENTA};`,
  );
  const l = r.ok ? r.lineas : [];
  esperar(
    "7 · prendas de dos boletas, una línea repetida, una sola prenda o once prendas: todo se rechaza y no queda nada (una prenda sin lo que se lleva ya no se rechaza si otra sí se lleva algo: casos 18 a 21)",
    r.ok &&
      /tanda_de_dos_compras/.test(l[0] ?? "") &&
      /tanda_prenda_repetida/.test(l[1] ?? "") &&
      /tanda_necesita_dos/.test(l[2] ?? "") &&
      /tanda_demasiadas/.test(l[3] ?? "") &&
      l[4] === "0",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 8 · Boleta sin aceptar: el comprobante nuevo sale, la nota queda por emitir
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(
    `${TANDA(DOS_POR_DOS)}
${resumen(
  `(select count(*) from retail.comprobantes where cambio_id = ${LEAD} and tipo <> 'nota_credito')`,
  `(select count(*) from retail.comprobantes where cambio_id = ${LEAD} and tipo = 'nota_credito')`,
  `(select count(*) from retail.cambio_notas where cambio_id = ${LEAD})`,
)}
update retail.comprobantes set estado = 'aceptado', entorno_transmision = 'sandbox' where id = :'original';
do $$ begin perform retail.fn_emitir_notas_de_cambios_pendientes(); end $$;
do $$ begin perform retail.fn_emitir_notas_de_cambios_pendientes(); end $$;
${resumen(
  `(select count(*) from retail.comprobantes where cambio_id = ${LEAD} and tipo = 'nota_credito')`,
  `(select (n.total = round(${PAGADO_BLU_FAL}, 2)) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
)}`,
    { aceptar: false },
  );
  const l = r.ok ? r.lineas : [];
  esperar(
    "8 · con la boleta sin aceptar el comprobante nuevo sale ya y la nota queda por emitir (una sola, congelada con lo pagado por las dos prendas); al aceptarse, el barrido la emite una vez aunque corra dos",
    r.ok && l[0] === "ok" && l[1] === "1|0|1" && l[2] === "1|t",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 9 · Nota 06 si cubre toda la boleta, 07 si solo parte (con SOLO esas prendas)
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(
    `${TANDA(cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_cas"]])))}
${resumen(
  `(select n.motivo from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select jsonb_array_length(n.items) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select count(*) from retail.comprobantes n, jsonb_array_elements(n.items) e where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito' and e ->> 'variante_id' = :'v_pan')`,
  `(select (n.total = round(${PAGADO_BLU_FAL}, 2)) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
)}`,
    { lineas: 3 },
  );
  const l = r.ok ? r.lineas : [];
  esperar(
    "9 · con tres prendas en la boleta y una tanda de dos: nota 07 (no 06) con SOLO esas dos prendas (la tercera no aparece) y por lo que pagó por ellas",
    r.ok && l[0] === "ok" && l[1] === "07|2|0|t",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 10 · Una prenda con defecto va a cuarentena (y solo ella)
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_cas"]], { condicion: "no_vendible" })))}
${resumen(
  `(select count(*) from retail.prendas_danadas pd join retail.cambios c on c.id = pd.cambio_id where c.venta_item_id = :'item2')`,
  `(select count(*) from retail.prendas_danadas pd join retail.cambios c on c.id = pd.cambio_id where c.venta_item_id = :'item1')`,
  `(select count(*) from retail.movimientos m join retail.cambios c on c.id = m.cambio_id where c.venta_item_id = :'item2' and m.tipo = 'entrada' and m.sububicacion_id = :'sub_cuarentena')`,
  `(select count(*) from retail.movimientos m join retail.cambios c on c.id = m.cambio_id where c.venta_item_id = :'item1' and m.tipo = 'entrada' and m.sububicacion_id = :'sub_piso')`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar("10 · la prenda con defecto entra a cuarentena y queda anotada como dañada; la otra vuelve al piso", r.ok && l[0] === "ok" && l[1] === "1|0|1|1", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 11 · Sin diferencia: ningún documento
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  // La blusa (69.90) por otra blusa de 69.90 y la falda (74.90) por la misma falda en beige (mismo modelo, mismo precio): nada que cobrar.
  const r = correr(`${TANDA(cambios(fila("item1", [["v_blu2"]]), fila("item2", [["v_falb"]])))}
${resumen(
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select round(sum(c.diferencia), 2) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select count(*) from retail.comprobantes where cambio_id in (select c.id from ${CAMBIOS_DE_LA_VENTA}))`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar("11 · si ninguna prenda cambia de precio, la tanda se guarda y no sale ningún documento", r.ok && l[0] === "ok" && l[1] === "2|0.00|0", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 12 · Un regalo
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(
    `${TANDA(DOS_POR_DOS, { cliente: '{"tipo_doc":"dni","num_doc":"45879632","nombre":"Ana Regalo"}' })}
${resumen(
  `(select n.cliente_tipo_doc || '/' || n.cliente_num_doc || '/' || n.cliente_nombre from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo <> 'nota_credito')`,
  `(select n.cliente_tipo_doc || '/' || coalesce(n.cliente_num_doc, '-') from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
)}`,
  );
  const l = r.ok ? r.lineas : [];
  esperar("12 · un regalo: el comprobante nuevo sale a nombre del cliente que se indica; la nota, al de la compra", r.ok && l[0] === "ok" && l[1] === "dni/45879632/Ana Regalo|sin_documento/-", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 13 · Una venta de prueba no emite nada
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(DOS_POR_DOS)}
${resumen(
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select count(*) from retail.comprobantes where cambio_id in (select c.id from ${CAMBIOS_DE_LA_VENTA}))`,
)}`, { prueba: true });
  const l = r.ok ? r.lineas : [];
  esperar("13 · una venta de prueba se cambia sin emitir ningún documento", r.ok && l[0] === "ok" && l[1] === "2|0", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 14 · El vigía mira el grupo
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(DOS_POR_DOS)}
select pg_temp.inv30(${LEAD}), (select count(*) from retail.cambios c where c.tanda_id = ${LEAD} and pg_temp.inv30(c.id) > 0);
-- El comprobante nuevo de la tanda cobra S/ 5 más que lo que se llevó el cliente (la corrupción de INV-30): se ve en el cambio que lo lleva.
update retail.comprobantes set total = total + 5 where cambio_id = ${LEAD} and tipo <> 'nota_credito';
select pg_temp.inv30(${LEAD}) > 0;`);
  const l = r.ok ? r.lineas : [];
  esperar("14 · el vigía no marca una tanda sana (ni al cambio que lleva los documentos ni a los demás) y sí marca una cuyo comprobante nuevo cobra de más", r.ok && l[0] === "ok" && l[1] === "0|0" && l[2] === "t", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 15 · Un cambio suelto después de una tanda sigue emitiendo; 16 · sin token
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(
    `${TANDA(cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_cas"]])))}
select pg_temp.intentar(format('select retail.registrar_cambio_varias(%L, %L, %L::jsonb, 1, %L, %L)', :'item3', :'ubic',
  jsonb_build_array(jsonb_build_object('variante_id', :'v_cas', 'cantidad', 1))::text, 'tarjeta', gen_random_uuid()));
select (select count(*) from retail.comprobantes n join retail.cambios c on c.id = n.cambio_id where c.venta_item_id = :'item3');
select coalesce(current_setting('retail.en_tanda', true), '') = '';`,
    { lineas: 3 },
  );
  const l = r.ok ? r.lineas : [];
  esperar("15 · después de una tanda, un cambio de una prenda por varias sigue emitiendo su comprobante nuevo y su nota (la marca no se pega)", r.ok && l[0] === "ok" && l[1] === "ok" && l[2] === "2" && l[3] === "t", r.ok ? l : r.mensaje);
}
{
  const r = correr(`${TANDA(DOS_POR_DOS, { token: null })}
select count(*) from ${CAMBIOS_DE_LA_VENTA};
select count(*) from retail.cambios c where c.tanda_id is not null and c.venta_item_id in (:'item1', :'item2');
select count(*) from retail.comprobantes n join retail.cambios c on c.id = n.cambio_id where c.venta_item_id in (:'item1', :'item2');`);
  const l = r.ok ? r.lineas : [];
  esperar("16 · sin token también se guarda: dos cambios, uno de ellos de la tanda del otro, y sus dos documentos", r.ok && l[0] === "ok" && l[1] === "2" && l[2] === "1" && l[3] === "2", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 17 · Cada prenda que trae lleva su propio motivo
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(cambios(fila("item1", [["v_pan"]], { motivo: "talla_chica" }), fila("item2", [["v_cas"]], { motivo: "defecto", condicion: "no_vendible" })), { motivo: "otro" })}
${resumen(
  `(select c.motivo from retail.cambios c where c.venta_item_id = :'item1')`,
  `(select c.motivo from retail.cambios c where c.venta_item_id = :'item2')`,
  `(select count(*) from retail.prendas_danadas pd join retail.cambios c on c.id = pd.cambio_id where c.venta_item_id = :'item2')`,
  `(select count(*) from retail.prendas_danadas pd join retail.cambios c on c.id = pd.cambio_id where c.venta_item_id = :'item1')`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar("17 · cada prenda que trae lleva su motivo (una por talla, otra por defecto): solo la del defecto va a cuarentena", r.ok && l[0] === "ok" && l[1] === "talla_chica|defecto|1|0", r.ok ? l : r.mensaje);
}
{
  // Una prenda sin motivo propio toma el de la tanda; y un defecto que vuelve al piso se rechaza por esa prenda y no deja nada.
  const r = correr(`${TANDA(cambios(fila("item1", [["v_pan"]]), fila("item2", [["v_cas"]], { motivo: "defecto", condicion: "vendible" })), { motivo: "talla_chica", token: null })}
select count(*) from ${CAMBIOS_DE_LA_VENTA};`);
  const l = r.ok ? r.lineas : [];
  esperar("17b · un defecto que vuelve al piso se rechaza por esa prenda y no deja nada de la otra", r.ok && /no puede volver al piso/i.test(l[0] ?? "") && l[1] === "0", r.ok ? l : r.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 18 · Traer dos y llevarse UNA más cara: la prenda sin reemplazo resta de la cuenta
// ---------------------------------------------------------------------------------------------------------------------------------------
const DOS_POR_UNA = cambios(fila("item1", [["v_cas"]]), fila("item2", []));
const SIN_REEMPLAZO = `(select c.id from retail.cambios c where c.venta_item_id = :'item2')`;
{
  const r = correr(`${TANDA(DOS_POR_UNA, { metodo: "tarjeta" })}
${resumen(
  `(select count(*) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select (c.variante_nueva_id is null) from retail.cambios c where c.id = ${SIN_REEMPLAZO})`,
  `(select count(*) from retail.cambio_salidas s where s.cambio_id = ${SIN_REEMPLAZO})`,
  `(select (c.tanda_id = ${LEAD}) from retail.cambios c where c.id = ${SIN_REEMPLAZO})`,
  `(select (c.diferencia = -round((:'precio_fal')::numeric, 2)) from retail.cambios c where c.id = ${SIN_REEMPLAZO})`,
  `(select (round(sum(c.diferencia), 2) = round((select sum(s.precio_unitario * s.cantidad) from retail.cambio_salidas s where s.cambio_id = ${LEAD}) - ${PAGADO_BLU_FAL}, 2)) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select count(*) from retail.movimientos m where m.cambio_id = ${SIN_REEMPLAZO} and m.tipo = 'entrada')`,
  `(select count(*) from retail.movimientos m where m.cambio_id = ${SIN_REEMPLAZO} and m.tipo = 'salida')`,
  `(select count(*) from retail.movimientos m join retail.cambios c on c.id = m.cambio_id where c.venta_item_id in (:'item1', :'item2') and m.tipo = 'salida')`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "18a · dos prendas por una más cara: dos cambios; el segundo sin prenda nueva (nulo, sin salidas, de la tanda del primero, con diferencia = menos lo que pagó); la suma es lo que se lleva menos lo pagado por las dos; entra la que volvió y sale solo la casaca",
    r.ok && l[0] === "ok" && l[1] === "2|t|0|t|t|t|1|0|1",
    r.ok ? l : r.mensaje,
  );
}
{
  const r = correr(`${TANDA(DOS_POR_UNA, { metodo: "tarjeta" })}
${resumen(
  `(select count(*) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo <> 'nota_credito')`,
  `(select count(*) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select jsonb_array_length(n.items) from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select n.motivo from retail.comprobantes n where n.cambio_id = ${LEAD} and n.tipo = 'nota_credito')`,
  `(select (nc.total = round(${PAGADO_BLU_FAL}, 2)) from retail.comprobantes nc where nc.cambio_id = ${LEAD} and nc.tipo = 'nota_credito')`,
  `(select (nu.total = (select sum(s.precio_unitario * s.cantidad) from retail.cambio_salidas s where s.cambio_id = ${LEAD})) from retail.comprobantes nu where nu.cambio_id = ${LEAD} and nu.tipo <> 'nota_credito')`,
  `(select count(*) from retail.comprobantes n where n.cambio_id = ${SIN_REEMPLAZO})`,
  `pg_temp.inv30(${LEAD})`,
  `pg_temp.inv31(${SIN_REEMPLAZO})`,
  `pg_temp.inv22(${LEAD})`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "18b · los documentos salen UNA vez: una boleta por lo que se lleva, una nota 06 por las dos que volvieron (una línea cada una); la prenda sin reemplazo no tiene documentos; INV-30 e INV-31 en paz",
    r.ok && l[0] === "ok" && l[1] === "1|1|2|06|t|t|0|0|0|0",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 19 · Nadie se lleva nada: es una devolución, no una tanda
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`${TANDA(cambios(fila("item1", []), fila("item2", [])), { metodo: "tarjeta" })}
select count(*) from ${CAMBIOS_DE_LA_VENTA};`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "19 · una tanda donde nadie se lleva nada se rechaza (tanda_sin_prenda_nueva) y no deja ningún cambio",
    r.ok && /una devolución/i.test(l[0] ?? "") && /tanda_sin_prenda_nueva/.test(l[0] ?? "") && l[1] === "0",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 20 · Fuera de una tanda no se puede
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const VARIAS = (salidas = "'[]'::jsonb") => `select pg_temp.intentar(format('select retail.registrar_cambio_varias(%L, %L, ${salidas.replaceAll("'", "''")}, 1, ''tarjeta'', null, ''otro'', ''vendible'', null)', :'item1', :'ubic'));`;
  const r = correr(`${VARIAS()}
-- La marca de la tanda sola, sin la de la fila: se rechaza igual.
select set_config('retail.en_tanda', 'si', true) is not null;
${VARIAS()}
-- La marca de la fila sola, sin la de la tanda: se rechaza igual.
select set_config('retail.en_tanda', '', true) is not null;
select set_config('retail.tanda_fila_sin_prenda', :'item1', true) is not null;
${VARIAS()}
-- Forzando las dos marcas a mano (solo posible con SQL directo): la fila entra, pero el disparador diferido para el final de la transacción.
select set_config('retail.en_tanda', 'si', true) is not null;
${VARIAS()}
select set_config('retail.en_tanda', '', true) is not null;
select set_config('retail.tanda_fila_sin_prenda', '', true) is not null;
select pg_temp.intentar('set constraints all immediate');`);
  const l = r.ok ? r.lineas.filter((x) => x !== "t") : [];
  esperar(
    "20 · fuera de una tanda un cambio sin prendas se rechaza: sin marcas, con una sola marca, y forzando las dos lo para el disparador diferido (cambio_sin_prenda_fuera_de_tanda)",
    r.ok && /Indica qué prendas/.test(l[0] ?? "") && /Indica qué prendas/.test(l[1] ?? "") && /Indica qué prendas/.test(l[2] ?? "") && l[3] === "ok" && /cambio_sin_prenda_fuera_de_tanda/.test(l[4] ?? ""),
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 21 · Dos prendas por una más barata, en efectivo: el neto es plata que sale del cajón
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  // La blusa (69.90) por un pantalón (99.90): +30.00. La falda (74.90) sin reemplazo: −74.90. Neto −44.90, en efectivo.
  const r = correr(`${TANDA(cambios(fila("item1", [["v_pan"]]), fila("item2", [])), { metodo: "efectivo" })}
set constraints all immediate;
${resumen(
  `(select round(sum(c.diferencia), 2) from ${CAMBIOS_DE_LA_VENTA})`,
  `(select round(sum(c.diferencia), 2) from retail.cambios c where c.caja_id = :'caja_id' and c.metodo_pago_diferencia = 'efectivo')`,
  `(select round(nu.total - nc.total, 2) from retail.comprobantes nu, retail.comprobantes nc where nu.cambio_id = ${LEAD} and nu.tipo <> 'nota_credito' and nc.cambio_id = ${LEAD} and nc.tipo = 'nota_credito')`,
  `(select string_agg(c.diferencia::text, '/' order by c.diferencia desc) from ${CAMBIOS_DE_LA_VENTA})`,
)}`);
  const l = r.ok ? r.lineas : [];
  const [neto, cajon, docs, porFila] = (l[1] ?? "").split("|");
  esperar(
    "21 · una prenda sube y la otra vuelve sin reemplazo, en efectivo: neto −44.90, el cajón lo refleja y el comprobante nuevo menos la nota da lo mismo",
    r.ok && l[0] === "ok" && Number(neto) === -44.9 && Number(cajon) === -44.9 && Number(docs) === -44.9 && porFila === "30.00/-74.90",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 22 · Lo que leen los demás
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const r = correr(`update retail.venta_items set costo_unitario = 30 where id = :'item2';
${TANDA(DOS_POR_UNA, { metodo: "tarjeta" })}
${resumen(
  // La actividad lo cuenta con sus palabras y sin el «se le devolvió»
  `(select count(*) from retail.actividad a where a.tabla = 'cambios' and a.registro_id = (${SIN_REEMPLAZO})::text and a.descripcion like '%sin llevarse otra por ella%' and a.descripcion not like '%se le devolvió%')`,
  `(select count(*) from retail.actividad a where a.tabla = 'cambios' and a.registro_id = ${LEAD}::text and a.descripcion like '% por «%')`,
  // Los asientos: el costo de la prenda que volvió regresa al inventario (201) y se revierte del costo de lo vendido (691)
  `(select count(*) from retail.fn_asientos(retail.fn_hoy_lima(), retail.fn_hoy_lima(), :'ubic') a where a.origen_id = (${SIN_REEMPLAZO}) and a.cuenta in ('201', '691') and (a.debe + a.haber) = 30)`,
  // Los lectores de ventas no se rompen y no cuentan una venta de «nada»
  `(select count(*) from retail.fn_piso_plan_lectura(:'ubic')) >= 0`,
  `(select count(*) from retail.fn_demanda_sede(:'ubic', 30)) >= 0`,
  `(select count(*) from retail.fn_analisis_sede(:'ubic')) >= 0`,
)}`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "22a · lo que leen los demás: la actividad lo dice sin «se le devolvió», los asientos devuelven su costo al inventario (201 y 691 por S/ 30), y Análisis, Demanda y el plan del piso corren sin tropezar con el nulo",
    r.ok && l[0] === "ok" && l[1] === "1|1|2|t|t|t",
    r.ok ? l : r.mensaje,
  );
}
{
  // El vigía grita si alguien rompe una prenda sin reemplazo a mano: su diferencia, y sacarla de la tanda.
  const r = correr(`${TANDA(DOS_POR_UNA, { metodo: "tarjeta" })}
update retail.cambios set diferencia = diferencia + 5 where id = ${SIN_REEMPLAZO};
${resumen(`pg_temp.inv31(${SIN_REEMPLAZO})`)}
update retail.cambios set tanda_id = null where id = ${SIN_REEMPLAZO};
${resumen(`pg_temp.inv31(${SIN_REEMPLAZO})`)}`);
  const l = r.ok ? r.lineas : [];
  esperar(
    "22b · INV-31 grita si la diferencia de una prenda sin reemplazo deja de ser lo que pagó (1), y también si la sacan de su tanda (2 en total)",
    r.ok && l[0] === "ok" && l[1] === "1" && l[2] === "2",
    r.ok ? l : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 25 · La vista previa de los documentos rechaza lo mal armado con palabras, no con un error de Postgres (hallazgo de /chaos, 2026-12-16)
// ---------------------------------------------------------------------------------------------------------------------------------------
{
  const PREVIA = (lineas, total = "100") =>
    `select pg_temp.intentar(format('select retail.previsualizar_documentos_tanda(%L::jsonb, %L, %L::numeric)', (${lineas})::text, :'ubic', '${total}'));`;
  const linea = (item, cantidad = "1") => `jsonb_build_object('venta_item_id', :'${item}', 'cantidad', ${cantidad})`;
  const BUENAS = `jsonb_build_array(${linea("item1")}, ${linea("item2")})`;
  const malas = [
    ["una línea que no es un código", PREVIA(`'[{"venta_item_id":"x","cantidad":1}]'::jsonb`)],
    ["un elemento que no es un objeto", PREVIA(`'[1]'::jsonb`)],
    ["una cantidad que no es un número", PREVIA(`jsonb_build_array(${linea("item1", "'x'")}, ${linea("item2")})`)],
    ["una cantidad negativa", PREVIA(`jsonb_build_array(${linea("item1", "-5")}, ${linea("item2")})`)],
    ["más unidades de las compradas", PREVIA(`jsonb_build_array(${linea("item1", "9")}, ${linea("item2")})`)],
    ["la misma línea dos veces", PREVIA(`jsonb_build_array(${linea("item1")}, ${linea("item1")})`)],
    ["más de diez líneas", PREVIA(`(select jsonb_agg(${linea("item1")}) from generate_series(1, 11))`)],
    ["un total negativo", PREVIA(BUENAS, "-50")],
    ["un total disparatado", PREVIA(BUENAS, "1000000000000")],
    ["un total que no es un número", PREVIA(BUENAS, "NaN")],
  ];
  const r = correr(`${malas.map(([, sql]) => sql).join("\n")}
select retail.previsualizar_documentos_tanda(${BUENAS}, :'ubic', 100) ->> 'emite';`);
  const l = r.ok ? r.lineas : [];
  const flojas = malas.filter((_, i) => !/:: tanda_(mal_armada|demasiadas)$/.test(l[i] ?? "")).map(([que], _i) => que);
  esperar(
    "25 · la vista previa rechaza lo mal armado con su mensaje (10 casos) y una consulta buena sigue respondiendo",
    r.ok && flojas.length === 0 && l[malas.length] === "true",
    r.ok ? { sinMensajePropio: flojas, respuestas: l } : r.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// 23 y 24 · Dos sesiones: la tanda toma sus candados en orden fijo (hallazgo de /chaos, 2026-12-16)
// ---------------------------------------------------------------------------------------------------------------------------------------
// EL PROBLEMA. La tanda llama a `registrar_cambio_varias` una vez por fila y cada llamada bloquea lo suyo: entre filas no había orden. Contra otra
// tanda, una venta o una devolución que tomaba las mismas cosas al revés, Postgres cancelaba una de las dos (`deadlock detected`).
// CÓMO SE PRUEBA. Otra sesión hace de operación bien portada: toma la PRIMERA en orden, espera a que la tanda quede esperando y pide la SEGUNDA sin
// esperar (`nowait`). La tanda manda sus filas al revés: si tomó la segunda antes de pedir la primera, el `nowait` falla (es el círculo). No se
// pide que la tanda termine bien: en la base limpia la compra de dos prendas del seed ya trae una devolución; lo que importa es el orden de los
// candados. Todo termina en ROLLBACK: solo se bloquea lo que el seed ya tiene guardado.
const APP = "prueba-tanda-candados";
const ESCENA_CANDADOS = `
set local lock_timeout = '20s';
set local request.jwt.claim.sub = '${FELIPE}';
select id as ubic from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
-- Una compra YA guardada con dos líneas o más: así la ven las dos sesiones.
select vi.venta_id as venta from retail.venta_items vi join retail.ventas v on v.id = vi.venta_id
 where v.ubicacion_id = :'ubic' group by vi.venta_id having count(*) >= 2 order by vi.venta_id limit 1 \\gset
select id as linea_a from retail.venta_items where venta_id = :'venta' order by id limit 1 \\gset
select id as linea_b from retail.venta_items where venta_id = :'venta' order by id offset 1 limit 1 \\gset
-- Dos prendas para llevarse, con stock ya guardado en el piso y precio, que no son de esa compra: v1 ordena antes que v2.
select array_agg(x.variante_id order by x.variante_id) as dos from (
  select st.variante_id from retail.stock st
   where st.ubicacion_id = :'ubic' and st.sububicacion_id = retail.fn_sububicacion_por_defecto(:'ubic', 'venta') and st.cantidad >= 1
     and retail.fn_precio_en_sede(st.variante_id, :'ubic') > 0
     and st.variante_id not in (select variante_id from retail.venta_items where venta_id = :'venta')
   order by st.variante_id limit 2) x \\gset
select (:'dos'::uuid[])[1] as v1, (:'dos'::uuid[])[2] as v2 \\gset
`;
const salida = (linea, v) =>
  `jsonb_build_object('venta_item_id', :'${linea}', 'cantidad', 1, 'condicion', 'vendible', 'salidas', jsonb_build_array(jsonb_build_object('variante_id', :'${v}', 'cantidad', 1)))`;

function psqlAsync(sql) {
  return new Promise((resolve) => {
    const p = spawn("docker", ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-f", "-"]);
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (code) => resolve({ code, stdout, stderr }));
    p.stdin.end(sql);
  });
}

/** `toma`: lo que la otra sesión bloquea primero; `pide`: lo que pide, sin esperar, cuando la tanda ya está esperando. */
async function carrera(nombre, { toma, pide, filas }) {
  const portero = psqlAsync(`begin;${ESCENA_CANDADOS}
${toma};
do $p$ begin
  for i in 1..300 loop
    perform pg_stat_clear_snapshot();
    if exists (select 1 from pg_stat_activity where application_name = '${APP}' and wait_event_type = 'Lock') then return; end if;
    perform pg_sleep(0.05);
  end loop;
  raise exception 'la tanda nunca llegó a esperar ese candado: se detuvo antes o no lo pide primero';
end $p$;
${pide} nowait;
rollback;
`);
  await new Promise((r) => setTimeout(r, 800));
  const tanda = await psqlAsync(`begin;${ESCENA_CANDADOS}
set local application_name = '${APP}';
create function pg_temp.intentar(p_sql text) returns text language plpgsql as $f$
declare v_msg text;
begin execute p_sql; return 'ok';
exception when others then get stacked diagnostics v_msg = message_text; return v_msg;
end $f$;
select pg_temp.intentar(format('select retail.registrar_cambio_tanda(%L, %L::jsonb, %L)', :'ubic', jsonb_build_array(${filas.join(", ")})::text, 'tarjeta'));
rollback;
`);
  const p = await portero;
  const dicho = tanda.stdout.trim().split("\n").pop();
  esperar(nombre, tanda.code === 0 && p.code === 0 && dicho !== "" && !/deadlock/.test(dicho), {
    tanda: dicho || tanda.stderr,
    otraSesion: p.stderr.trim() || "ok",
  });
}

await carrera("23 · toma las prendas en orden antes de su primera fila: contra una venta u otra tanda no hay espera en círculo", {
  toma: `select 1 from retail.stock where ubicacion_id = :'ubic' and variante_id = :'v1' for update`,
  pide: `select 1 from retail.stock where ubicacion_id = :'ubic' and variante_id = :'v2' for update`,
  filas: [salida("linea_a", "v2"), salida("linea_b", "v1")],
});
await carrera("24 · y las líneas de la compra también en orden: contra una devolución, tampoco", {
  toma: `select 1 from retail.venta_items where id = :'linea_a' for no key update`,
  pide: `select 1 from retail.venta_items where id = :'linea_b' for no key update`,
  filas: [salida("linea_b", "v1"), salida("linea_a", "v2")],
});

console.log(fallos === 0 ? "\nTodas las pruebas en verde." : `\n${fallos} prueba(s) en rojo.`);
process.exit(fallos === 0 ? 0 : 1);
