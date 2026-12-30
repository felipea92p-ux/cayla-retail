#!/usr/bin/env node
/**
 * Pruebas de 20261130161000 (ADR-0725, Felipe 2026-11-30) contra el Postgres local: una venta y una llegada hechas sin conexión quedan
 * con la hora en que se hicieron, no con la de subida.
 *
 * QUÉ PRUEBA.
 *   Venta (`registrar_venta`):
 *     · en línea (sin `x-momento`): la hora es la de ahora y no queda marca;
 *     · sin conexión, hoy y con su caja abierta: la venta y su salida de stock quedan con la hora declarada, y la marca dice cuándo subió;
 *     · sin conexión, declarada ANTES de que se abriera la caja: queda con la apertura (nunca antes de que la caja reciba la plata);
 *     · sin conexión, de OTRO día con la caja abierta desde ayer: queda con el inicio de hoy en Lima (la fecha ante SUNAT es la de hoy);
 *     · la hora declarada en una llamada que no es la venta (otra ruta de PostgREST) no cuenta.
 *   Llegada (`recibir_lote`):
 *     · en línea: ahora; sin conexión de hace 3 días: el lote y sus entradas quedan con esa hora y la marca de subida;
 *     · una hora que cae en un mes ya cerrado de Finanzas para la sede queda con el inicio del mes en curso.
 *   La migración se puede pegar dos veces.
 *
 * CÓMO. Cada escenario en su transacción con ROLLBACK. Tienda Lima con caja abierta y stock de sobra, como `venta_sin_conexion_oferta.mjs`.
 *
 * USO
 *   pnpm pruebas:hora-sin-conexion
 *   pnpm pruebas:hora-sin-conexion -- --base otra --contenedor supabase_db_<mi-pila>
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const arg = (n, d) => (process.argv.indexOf(n) > 0 ? process.argv[process.argv.indexOf(n) + 1] : d);
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");
const MIGRACION = "supabase/migrations/20261130161000_venta_y_llegada_sin_conexion_con_su_hora.sql";
const FELIPE = "22222222-2222-4222-8222-000000000001";

function correr(sql) {
  try {
    const salida = execFileSync(
      "docker",
      ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
      { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
    );
    return { ok: true, salida: salida.trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
let total = 0;
let fallos = 0;
function esperar(nombre, ok, detalle) {
  total++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 6).join("\n    ")}`);
  }
}
const ultima = (r) => (r.ok ? (r.salida.split("\n").filter(Boolean).at(-1) ?? "") : "");
const esperarValor = (nombre, r, esperado) => esperar(nombre, r.ok && ultima(r) === esperado, r.ok ? `dio «${ultima(r)}», se esperaba «${esperado}»` : r.mensaje);

if (!correr("select 1;").ok) {
  console.error(`No hay Postgres local en ${CONTENEDOR}/${BASE}. Levántalo con: npx supabase start`);
  process.exit(2);
}
if (correr("select to_regprocedure('retail.fn_venta_sin_conexion()') is null;").salida === "t") {
  console.error("La base no tiene la venta sin conexión de ADR-0655 (20261116174000): aplica las migraciones antes.");
  process.exit(2);
}
const MIGRACION_SQL = readFileSync(MIGRACION, "utf8");

// La migración dos veces: la segunda no cambia nada.
const dosVeces = correr(`begin;\n${MIGRACION_SQL}\n${MIGRACION_SQL}\nselect md5(pg_get_functiondef('retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)'::regprocedure));\nrollback;`);
esperar("la migración se puede pegar dos veces", dosVeces.ok, dosVeces.mensaje);

const INICIO_HOY = "(retail.fn_hoy_lima()::timestamp at time zone 'America/Lima')";
const PARTIDA = `begin;
${MIGRACION_SQL}
set local request.jwt.claim.sub = '${FELIPE}';
select id as u from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select v.id as a1 from retail.variantes v where v.sku = 'BLU-EMMA-NEG-M' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo) select :'u', 'Piso de venta', 'piso_venta'
  where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'u' and tipo = 'piso_venta');
select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'u' and estado = 'abierta') x) as _cerro \\gset
-- Los turnos ya cerrados de la semilla, lejos: desde ADR-0780 una venta hecha DENTRO de uno queda en él (\`venta_tardia.mjs\`), y aquí se mira la caja abierta.
update retail.cajas set abierta_en = now() - interval '400 days', cerrada_en = now() - interval '399 days' where ubicacion_id = :'u' and estado = 'cerrada';
select retail.abrir_caja(:'u', 100.00, 'prueba automatizada') as caja \\gset
select retail.fn_sububicacion_por_defecto(:'u', 'venta') as sub \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'a1', :'u', :'sub', 'entrada', 100, 'colchón de prueba') returning id as colchon \\gset
select retail.fn_aplicar_movimiento(:'colchon') as _ap \\gset
select retail.fn_precio_en_sede(:'a1', :'u') as p1 \\gset
-- La hora «de la venta»: hoy en Lima, a mitad de camino entre el inicio del día y ahora (nunca de ayer, corra la prueba a la hora que corra).
select ${INICIO_HOY} + (now() - ${INICIO_HOY}) / 2 as hoy_antes \\gset
`;
const caja = (desde) => `update retail.cajas set abierta_en = ${desde} where id = :'caja';\n`;
const sinRed = (hora) =>
  `select set_config('request.headers', json_build_object('x-momento', to_char((${hora}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text, true) as _h \\gset\n`;
const VENTA = `select retail.registrar_venta(:'u', jsonb_build_array(jsonb_build_object('variante_id', :'a1', 'cantidad', 1, 'precio_unitario', :'p1'::numeric, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', :'p1'::numeric)), null, gen_random_uuid()) as venta \\gset\n`;
// Lo que queda: la hora de la venta, la de su salida de stock, la declarada y si quedó marca de subida; todo comparado, no impreso.
const FOTO_VENTA = (esperada) => `select concat_ws(',',
  (v.created_at = ${esperada})::text,
  (select bool_and(m.created_at = v.created_at) from retail.movimientos m join retail.venta_items i on i.id = m.venta_item_id where i.venta_id = v.id)::text,
  case when v.hora_declarada is null then 'sin declarada' else 'true' end,
  coalesce((v.subida_en = now())::text, 'sin marca'))
  from retail.ventas v where v.id = :'venta';\n`;
const caso = (cuerpo) => correr(`${PARTIDA}${cuerpo}rollback;`);

console.log("\n— La venta —");
esperarValor("en línea: la hora es la de ahora y no queda marca", caso(`${caja("now() - interval '1 second'")}${VENTA}${FOTO_VENTA("now()")}`), "true,true,sin declarada,sin marca");
esperarValor(
  "sin conexión, hoy y con su caja abierta: la venta y su salida de stock quedan con la hora en que se hizo, y la marca dice cuándo subió",
  caso(`${caja(INICIO_HOY)}${sinRed(":'hoy_antes'::timestamptz")}${VENTA}${FOTO_VENTA(":'hoy_antes'::timestamptz")}`),
  "true,true,true,true",
);
esperarValor(
  "sin conexión, declarada antes de que se abriera la caja: queda con la apertura de la caja",
  caso(`${caja("now() - interval '1 second'")}${sinRed(":'hoy_antes'::timestamptz")}${VENTA}${FOTO_VENTA("now() - interval '1 second'")}`),
  "true,true,true,true",
);
esperarValor(
  "sin conexión, de otro día con la caja abierta desde ayer: queda con el inicio de hoy en Lima",
  caso(`${caja(`${INICIO_HOY} - interval '1 day'`)}${sinRed("now() - interval '2 days'")}${VENTA}${FOTO_VENTA(INICIO_HOY)}`),
  "true,true,true,true",
);
esperarValor(
  "…y guarda la hora que mandó la cola, para revisarla",
  caso(`${caja(`${INICIO_HOY} - interval '1 day'`)}${sinRed("now() - interval '2 days'")}${VENTA}select (abs(extract(epoch from hora_declarada - (now() - interval '2 days'))) < 1)::text from retail.ventas where id = :'venta';\n`),
  "true",
);
esperarValor(
  "la hora declarada en otra función (otra ruta de PostgREST) no cuenta: ahora y sin marca",
  caso(`${caja(INICIO_HOY)}${sinRed(":'hoy_antes'::timestamptz")}select set_config('request.path', '/rpc/entregar_separacion', true) as _p \\gset\n${VENTA}${FOTO_VENTA("now()")}`),
  "true,true,sin declarada,sin marca",
);
esperarValor(
  "por la ruta de la venta sí cuenta",
  caso(`${caja(INICIO_HOY)}${sinRed(":'hoy_antes'::timestamptz")}select set_config('request.path', '/rpc/registrar_venta', true) as _p \\gset\n${VENTA}${FOTO_VENTA(":'hoy_antes'::timestamptz")}`),
  "true,true,true,true",
);

console.log("\n— La llegada —");
const LLEGADA = `select proveedor_id as prov from retail.marca_proveedores limit 1 \\gset
select retail.recibir_lote(:'u', :'prov', jsonb_build_array(jsonb_build_object('variante_id', :'a1', 'cantidad', 2)), null, 'prueba hora', gen_random_uuid()) as lote \\gset
`;
const FOTO_LLEGADA = (esperada) => `select concat_ws(',',
  (l.fecha_recepcion = ${esperada})::text,
  (select bool_and(m.created_at = l.fecha_recepcion) from retail.movimientos m where m.lote_id = l.id)::text,
  coalesce((l.subida_en = now())::text, 'sin marca'))
  from retail.lotes l where l.id = :'lote';\n`;
esperarValor("en línea: ahora y sin marca", caso(`${LLEGADA}${FOTO_LLEGADA("now()")}`), "true,true,sin marca");
esperarValor(
  "sin conexión, contada hace 3 días: el lote y sus entradas quedan con esa hora y la marca de subida",
  caso(`select now() - interval '3 days' as hace3 \\gset\n${sinRed(":'hace3'::timestamptz")}${LLEGADA}${FOTO_LLEGADA(":'hace3'::timestamptz")}`),
  "true,true,true",
);
esperarValor(
  "una hora en un mes ya cerrado para la sede queda con el inicio del mes en curso",
  caso(`select date_trunc('month', retail.fn_hoy_lima())::date - 1 as ayer_mes \\gset
-- Un mes cerrado de verdad trae su cierre con huella; aquí basta la fila (la restricción cae con el ROLLBACK).
alter table retail.periodos drop constraint if exists periodos_cerrado_con_cierre;
insert into retail.periodos (mes, alcance, ubicacion_id, estado) values (date_trunc('month', :'ayer_mes'::date)::date, 'ubicacion', :'u', 'cerrado');
select (retail.fn_hora_de_la_llegada((:'ayer_mes'::date + time '12:00') at time zone 'America/Lima', :'u')
        = (date_trunc('month', retail.fn_hoy_lima())::timestamp at time zone 'America/Lima'))::text;\n`),
  "true",
);
esperarValor(
  "…y con el mes abierto, la hora declarada se respeta",
  caso(`select date_trunc('month', retail.fn_hoy_lima())::date - 1 as ayer_mes \\gset
select (retail.fn_hora_de_la_llegada((:'ayer_mes'::date + time '12:00') at time zone 'America/Lima', :'u')
        = ((:'ayer_mes'::date + time '12:00') at time zone 'America/Lima'))::text;\n`),
  "true",
);

console.log(`\n${total - fallos}/${total} casos`);
process.exit(fallos ? 1 : 0);
