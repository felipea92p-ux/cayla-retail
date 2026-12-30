#!/usr/bin/env node
/**
 * Pruebas de 20261229224000 (ADR-0780, Felipe 2026-12-29) contra el Postgres local: una venta hecha sin conexión que llega con su turno ya
 * cerrado queda en SU turno, con su hora, sin cambiar el cierre; y su efectivo no se cuenta dos veces en Finanzas.
 *
 * QUÉ PRUEBA.
 *   · Sin caja abierta: antes «No hay una caja abierta»; ahora entra en el turno que la cobró, y el cierre guardado queda idéntico.
 *   · Con la caja del turno siguiente abierta: no se le mete; lo que esa caja espera no cambia.
 *   · De ayer: en el turno de ayer, con la hora de ayer, y su comprobante con fecha de hoy (la que va a SUNAT).
 *   · Los bordes: la caja abierta la cubre, un reloj adelantado, hecha después de cerrar, mes cerrado, otra tienda, sin hora declarada.
 *   · Repetir el envío devuelve la misma venta.
 *   · El diario: la 101 del turno da lo mismo antes y después de que llegue la venta. Y «cierres con diferencia» deja de pedir explicación.
 *   · Las invariantes INV-04 e INV-05 siguen limpias. La migración se puede pegar dos veces.
 *
 * CÓMO. Cada escenario en su transacción con ROLLBACK. Las horas van relativas a `now()`: ninguna fecha fija.
 *
 * USO
 *   pnpm pruebas:venta-tardia
 *   pnpm pruebas:venta-tardia -- --base otra --contenedor supabase_db_<mi-pila>
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { INVARIANTES } from "../chaos/invariantes.mjs";

const arg = (n, d) => (process.argv.indexOf(n) > 0 ? process.argv[process.argv.indexOf(n) + 1] : d);
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");
const MIGRACION = readFileSync("supabase/migrations/20261229224000_la_venta_tardia_queda_en_su_turno.sql", "utf8");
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

const FIRMA = "'retail.registrar_venta(uuid, jsonb, jsonb, uuid, uuid, text, text, text, text, text, text, uuid, text, numeric, uuid, text, boolean, boolean)'::regprocedure";
const HUELLA = `select md5(pg_get_functiondef(${FIRMA}) || pg_get_functiondef('retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])'::regprocedure) || pg_get_functiondef('retail.fn_cierres_con_diferencia(uuid, integer)'::regprocedure));`;
const unaYDos = correr(`begin;\n${MIGRACION}\n${HUELLA}\n${MIGRACION}\n${HUELLA}\nrollback;`);
const huellas = unaYDos.ok ? unaYDos.salida.split("\n").filter((l) => /^[0-9a-f]{32}$/.test(l)) : [];
esperar("la migración se puede pegar dos veces y la segunda no cambia nada", huellas.length === 2 && huellas[0] === huellas[1], unaYDos.mensaje ?? unaYDos.salida);

/**
 * Tienda Lima, con stock de sobra y UN turno ya cerrado: abrió hace 6 horas y cerró hace 2, contando el efectivo de una venta que todavía no
 * llegó (sobró su precio). `ini` y `fin` son su apertura y su cierre; `en_turno`, una hora en medio.
 */
const PARTIDA = `begin;
${MIGRACION}
set local request.jwt.claim.sub = '${FELIPE}';
select id as u from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select v.id as a1 from retail.variantes v where v.sku = 'BLU-EMMA-NEG-M' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo) select :'u', 'Piso de venta', 'piso_venta'
  where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'u' and tipo = 'piso_venta');
select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'u' and estado = 'abierta') x) as _cerro \\gset
update retail.cajas set abierta_en = now() - interval '400 days', cerrada_en = now() - interval '399 days' where ubicacion_id = :'u' and estado = 'cerrada';
select retail.fn_sububicacion_por_defecto(:'u', 'venta') as sub \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'a1', :'u', :'sub', 'entrada', 100, 'colchón de prueba') returning id as colchon \\gset
select retail.fn_aplicar_movimiento(:'colchon') as _ap \\gset
select retail.fn_precio_en_sede(:'a1', :'u') as p1 \\gset
select retail.abrir_caja(:'u', 100.00, 'prueba automatizada') as turno \\gset
select monto_real as _c from retail.cerrar_caja(:'turno', 100.00 + :'p1'::numeric) \\gset
update retail.cajas set abierta_en = now() - interval '6 hours', cerrada_en = now() - interval '2 hours' where id = :'turno';
select now() - interval '6 hours' as ini, now() - interval '2 hours' as fin, now() - interval '4 hours' as en_turno \\gset
select md5(c::text) as cierre_antes from retail.cajas c where id = :'turno' \\gset
`;
const abrirOtra = (desde) => `select retail.abrir_caja(:'u', 100.00, 'turno siguiente') as otra \\gset\nupdate retail.cajas set abierta_en = ${desde} where id = :'otra';\n`;
const sinRed = (hora) =>
  `select set_config('request.headers', json_build_object('x-momento', to_char((${hora}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text, true) as _h \\gset\n`;
const venta = ({ metodo = "efectivo", token = "gen_random_uuid()", comprobante = "null", como = "venta" } = {}) =>
  `select retail.registrar_venta(:'u', jsonb_build_array(jsonb_build_object('variante_id', :'a1', 'cantidad', 1, 'precio_unitario', :'p1'::numeric, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', '${metodo}', 'monto', :'p1'::numeric)), null, ${token}, ${comprobante}) as ${como} \\gset\n`;
/** Lo que queda: ¿en el turno cerrado?, ¿con esa hora (y su salida de stock también)?, ¿el cierre guardado, idéntico? */
const FOTO = (hora) => `select concat_ws(',',
  case when v.caja_id = :'turno' then 'su turno' when v.caja_id is null then 'sin caja' else 'otra caja' end,
  (v.created_at = ${hora})::text,
  (select bool_and(m.created_at = v.created_at) from retail.movimientos m join retail.venta_items i on i.id = m.venta_item_id where i.venta_id = v.id)::text,
  (v.subida_en = now())::text,
  (select md5(c::text) = :'cierre_antes' from retail.cajas c where c.id = :'turno')::text)
  from retail.ventas v where v.id = :'venta';\n`;
const caso = (cuerpo) => correr(`${PARTIDA}${cuerpo}rollback;`);
const TARDIA = sinRed(":'en_turno'::timestamptz");

console.log("\n— A qué turno entra —");
esperarValor("sin caja abierta: entra en el turno que la cobró, con su hora, y el cierre guardado no cambia", caso(`${TARDIA}${venta()}${FOTO(":'en_turno'::timestamptz")}`), "su turno,true,true,true,true");
esperarValor(
  "con la caja del turno siguiente abierta: igual entra en el suyo, y lo que la otra espera no cambia",
  caso(`${abrirOtra("now() - interval '1 hour'")}select esperado as antes from retail.fn_calcular_esperado_caja(:'otra') \\gset
${TARDIA}${venta()}select concat_ws(',', (v.caja_id = :'turno')::text, (v.created_at = :'en_turno'::timestamptz)::text, ((select esperado from retail.fn_calcular_esperado_caja(:'otra')) = :'antes'::numeric)::text) from retail.ventas v where v.id = :'venta';\n`),
  "true,true,true",
);
esperarValor(
  "de ayer: en el turno de ayer con la hora de ayer, y el comprobante nace hoy (su fecha ante SUNAT)",
  caso(`update retail.cajas set abierta_en = now() - interval '30 hours', cerrada_en = now() - interval '26 hours' where id = :'turno';
${sinRed("now() - interval '28 hours'")}${venta({ comprobante: "'boleta'" })}select concat_ws(',', (v.caja_id = :'turno')::text, (v.created_at = now() - interval '28 hours')::text,
  (select bool_and(c.created_at = now()) from retail.comprobantes c where c.venta_id = v.id)::text) from retail.ventas v where v.id = :'venta';\n`),
  "true,true,true",
);
esperarValor("reloj del equipo 3 minutos adelantado al cerrar: es de ese turno, a la hora del cierre", caso(`${sinRed(":'fin'::timestamptz + interval '3 minutes'")}${venta()}${FOTO(":'fin'::timestamptz")}`), "su turno,true,true,true,true");
esperarValor(
  "la caja abierta de ahora ya cubría esa hora: entra en ella, como siempre",
  caso(`${abrirOtra("now() - interval '5 hours'")}${TARDIA}${venta()}select (v.caja_id = :'otra')::text from retail.ventas v where v.id = :'venta';\n`),
  "true",
);
esperarValor(
  "en línea (sin hora declarada), con la caja abierta: ahora, en ella y sin marca",
  caso(`${abrirOtra("now() - interval '1 hour'")}${venta()}select concat_ws(',', (v.caja_id = :'otra')::text, (v.created_at = now())::text, (v.subida_en is null)::text) from retail.ventas v where v.id = :'venta';\n`),
  "true,true,true",
);

console.log("\n— Lo que NO entra en un turno cerrado —");
const rechazo = (nombre, cuerpo) => {
  const r = caso(cuerpo);
  esperar(nombre, !r.ok && /No hay una caja abierta/.test(r.mensaje) && /sin_caja_abierta/.test(r.mensaje), r.ok ? "la venta entró" : r.mensaje);
};
rechazo("en línea y sin caja abierta: pide abrirla, con el hint que la cola entiende", venta());
rechazo("hecha una hora DESPUÉS de cerrar (su plata no se contó ahí): espera a que se abra una caja", `${sinRed(":'fin'::timestamptz + interval '1 hour'")}${venta()}`);
rechazo("el turno es de otra tienda", `update retail.cajas set ubicacion_id = (select id from retail.ubicaciones where nombre = 'Tienda Trujillo') where id = :'turno';\n${TARDIA}${venta()}`);
rechazo("la caja era de prueba", `update retail.cajas set es_prueba = true where id = :'turno';\n${TARDIA}${venta()}`);
esperarValor(
  "un turno de un mes ya cerrado en Finanzas no se toca: sigue el camino de siempre (la caja abierta)",
  caso(`select date_trunc('month', retail.fn_hoy_lima())::date - 1 as ayer_mes \\gset
alter table retail.periodos drop constraint if exists periodos_cerrado_con_cierre;
insert into retail.periodos (mes, alcance, ubicacion_id, estado) values (date_trunc('month', :'ayer_mes'::date)::date, 'ubicacion', :'u', 'cerrado');
update retail.cajas set abierta_en = (:'ayer_mes'::date + time '10:00') at time zone 'America/Lima', cerrada_en = (:'ayer_mes'::date + time '20:00') at time zone 'America/Lima' where id = :'turno';
select coalesce(retail.fn_turno_de_la_venta(:'u', (:'ayer_mes'::date + time '15:00') at time zone 'America/Lima')::text, 'ninguno');\n`),
  "ninguno",
);

console.log("\n— Una sola vez —");
esperarValor(
  "repetir el envío devuelve la misma venta: ni otra venta ni otra salida de stock",
  caso(`select gen_random_uuid() as tk \\gset\n${TARDIA}${venta({ token: ":'tk'" })}${venta({ token: ":'tk'", como: "otra_vez" })}select concat_ws(',', (:'venta' = :'otra_vez')::text, (select count(*) from retail.ventas where caja_id = :'turno'),
  (select count(*) from retail.movimientos m join retail.venta_items i on i.id = m.venta_item_id where i.venta_id = :'venta'));\n`),
  "true,1,1",
);

console.log("\n— Finanzas no la cuenta dos veces —");
// Todo lo que el diario anota en la 101 de esta tienda en los días del turno: el sobrante del cierre más la venta. `control`: con la función
// de antes, el mismo efectivo entraba dos veces (así se sabe que la prueba mide lo que dice).
const CAJA_101 = (n) => `select coalesce(sum(a.debe - a.haber), 0) as ${n} from retail.fn_asientos((:'ini'::timestamptz at time zone 'America/Lima')::date, retail.fn_hoy_lima(), :'u') a where a.cuenta = '101' \\gset\n`;
const [, DIARIO_ANTES, DIARIO_AHORA] = MIGRACION.match(/'retail\.fn_asientos_dinero_y_caja\([^']*',\s*\$tv\$([\s\S]*?)\$tv\$,\s*\$tn\$([\s\S]*?)\$tn\$/);
const SIN_EL_AJUSTE = `do $ctl$ begin execute replace(pg_get_functiondef('retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])'::regprocedure), $q$${DIARIO_AHORA}$q$, $q$${DIARIO_ANTES}$q$); end $ctl$;\n`;
const SOBRANTE = (n) => `select coalesce(sum(a.debe - a.haber), 0) as ${n} from retail.fn_asientos((:'ini'::timestamptz at time zone 'America/Lima')::date, retail.fn_hoy_lima(), :'u') a where a.cuenta = '101' and a.asiento = 'caja_cierre:' || :'turno' \\gset\n`;
esperarValor(
  "el sobrante del cierre pasa a ser la venta: la 101 de la tienda da lo mismo antes y después",
  caso(`${CAJA_101("antes")}${SOBRANTE("sobro")}${TARDIA}${venta()}${CAJA_101("despues")}${SOBRANTE("queda")}select concat_ws(',', (:'antes'::numeric = :'despues'::numeric)::text, (:'sobro'::numeric = :'p1'::numeric)::text, (:'queda'::numeric = 0)::text);\n`),
  "true,true,true",
);
esperarValor(
  "(control) con el diario de antes, el mismo efectivo se contaba dos veces",
  caso(`${SIN_EL_AJUSTE}${CAJA_101("antes")}${TARDIA}${venta()}${CAJA_101("despues")}select (:'despues'::numeric - :'antes'::numeric = :'p1'::numeric)::text;\n`),
  "true",
);
esperarValor(
  "pagada con tarjeta no explica efectivo: el sobrante se queda",
  caso(`${TARDIA}${venta({ metodo: "tarjeta" })}select concat_ws(',', t.ventas, t.efectivo) from retail.fn_efectivo_tardio() t where t.caja_id = :'turno';\n`),
  "1,0",
);
esperarValor(
  "una venta sin conexión que subió ANTES de cerrar ya estaba en lo esperado: no es tardía",
  caso(`${TARDIA}${venta()}update retail.ventas set subida_en = :'fin'::timestamptz - interval '1 minute' where id = :'venta';\nselect count(*) from retail.fn_efectivo_tardio() t where t.caja_id = :'turno';\n`),
  "0",
);
esperarValor(
  "«Cierres con diferencia» pedía explicar el sobrante; al llegar la venta, deja de pedirlo",
  caso(`select count(*) as antes from retail.fn_cierres_con_diferencia(:'u', 2) f where f.caja_id = :'turno' and f.diferencia = :'p1'::numeric \\gset
${TARDIA}${venta()}select concat_ws(',', :'antes', (select count(*) from retail.fn_cierres_con_diferencia(:'u', 2) f where f.caja_id = :'turno'));\n`),
  "1,0",
);
esperarValor(
  "si el cierre había cuadrado, la tardía deja a la vista un faltante de verdad",
  caso(`update retail.cajas set monto_cierre_real = monto_cierre_sistema, monto_fondo = monto_cierre_sistema, diferencia = 0 where id = :'turno';
${TARDIA}${venta()}select (f.diferencia = -:'p1'::numeric)::text from retail.fn_cierres_con_diferencia(:'u', 2) f where f.caja_id = :'turno';\n`),
  "true",
);

console.log("\n— Lo que siempre tiene que ser cierto —");
for (const id of ["INV-04", "INV-05"]) {
  const inv = INVARIANTES.find((i) => i.id === id);
  esperarValor(`${id} (${inv.nombre}) sigue limpia con una venta tardía`, caso(`${TARDIA}${venta()}select count(*) from (${inv.sql}) x where to_jsonb(x) ->> 'caja_id' = :'turno';\n`), "0");
}
esperarValor(
  "nadie la llama desde afuera: son piezas internas",
  correr("select bool_or(has_function_privilege(r, f, 'execute'))::text from unnest(array['anon','authenticated']) r, unnest(array['retail.fn_turno_de_la_venta(uuid, timestamptz)','retail.fn_efectivo_tardio()','retail.fn_hora_de_la_venta(timestamptz, uuid)']) f;"),
  "false",
);

console.log(`\n${total - fallos}/${total} casos`);
process.exit(fallos ? 1 : 0);
