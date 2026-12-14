#!/usr/bin/env node
/**
 * Prueba de ADR-0739 (actividad 8d de ADR-0733): el mes normal y el margen del precio sugerido del Taller (`20261208233000_parametros_del_taller.sql`).
 *
 * QUÉ CUBRE
 *   · Se leen (un Taller sin fila arranca en 10 % y sin mes normal) y se cambian; cada cambio deja su fila en la historia, con lo de antes y lo
 *     de después; guardar lo mismo no deja nada (un doble toque no duplica).
 *   · El mes normal va de 1 a 100,000 o sin dato; el margen, de 0 a menos de 100 %.
 *   · Solo un Taller, y solo el líder o quien ve Producción parado en él (42501).
 *   · Dos personas que guardan a la vez: la historia encadena (la segunda dice «antes» lo que dejó la primera).
 *
 * CÓMO. Cada escena en su transacción con ROLLBACK; la de dos personas a la vez, con dos conexiones que se esperan con un candado de la base.
 *
 * USO
 *   pnpm pruebas:parametros-del-taller
 */

import { execFileSync, spawn } from "node:child_process";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora — Tienda Trujillo

const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function psql(sql) {
  return execFileSync("docker", ARGS, { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
}
function correr(sql) {
  try {
    return { ok: true, salida: psql(`${sql}\nrollback;\n`).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
function enParalelo(sql) {
  return new Promise((resolver) => {
    const p = spawn("docker", ARGS, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("close", (code) => resolver({ ok: code === 0, salida: out.trim(), mensaje: err }));
    p.stdin.end(sql);
  });
}
const sesion = (id) => `set local request.jwt.claim.sub = '${id}';
set local request.jwt.claims = '{"sub":"${id}","role":"authenticated"}';
`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 1500)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n").filter((l) => l.length > 0) : []);

const INTENTO = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_hint text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint;
  return sqlstate || '|' || coalesce(v_hint, '');
end $f$;
`;
const ESCENA = `
begin;
${INTENTO}
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
delete from retail.taller_parametros where ubicacion_id = :'taller';
select count(*) as h0 from retail.configuracion_historial \\gset
${sesion(FELIPE)}
`;

// 1. Leer, cambiar, repetir.
{
  const r = correr(`${ESCENA}
select (p ->> 'margen_pct')::numeric || '|' || coalesce(p ->> 'prendas_mes_normal', 'null') from retail.fn_parametros_taller(:'taller') p;
select (x ->> 'cambio') from retail.guardar_parametros_taller(:'taller', 700, 12.5) x;
select (p ->> 'margen_pct')::numeric || '|' || (p ->> 'prendas_mes_normal') || '|' || (p ->> 'actualizado_por' is not null) from retail.fn_parametros_taller(:'taller') p;
select count(*) - :h0 from retail.configuracion_historial;
select string_agg(que || ':' || coalesce(detalle ->> 'antes', 'null') || '>' || (detalle ->> 'despues'), ',' order by que) from retail.configuracion_historial where id > (select max(id) - 2 from retail.configuracion_historial);
select (x ->> 'cambio') from retail.guardar_parametros_taller(:'taller', 700, 12.5) x;
select count(*) - :h0 from retail.configuracion_historial;
select (x ->> 'cambio') from retail.guardar_parametros_taller(:'taller', null, 12.5) x;
select coalesce((p ->> 'prendas_mes_normal'), 'null') from retail.fn_parametros_taller(:'taller') p;`);
  const [inicial, cambio1, despues, historia1, detalle, cambio2, historia2, sinMes, mesVacio] = lineas(r);
  esperar("un Taller sin fila arranca en 10 % y sin mes normal", r.ok && inicial === "10|null", r);
  esperar("guardar cambia las dos cifras y dice quién", r.ok && cambio1 === "true" && despues === "12.50|700|true", r);
  esperar("cada cambio deja su fila en la historia, con lo de antes y lo de después", r.ok && historia1 === "2" && detalle === "taller_margen_pct:10.00>12.50,taller_prendas_mes_normal:null>700", r);
  esperar("guardar lo mismo no deja nada (un doble toque no duplica)", r.ok && cambio2 === "false" && historia2 === "2", r);
  esperar("el mes normal puede quedar sin dato", r.ok && sinMes === "true" && mesVacio === "null", r);
}

// 2. Lo que no se acepta.
{
  const r = correr(`${ESCENA}
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), 0, 10)$q$);
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), 100001, 10)$q$);
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), 700, 100)$q$);
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), 700, 99.995)$q$);
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), 700, -1)$q$);
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), 700, null)$q$);
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where nombre = 'Tienda Trujillo'), 700, 10)$q$);
select count(*) - :h0 from retail.configuracion_historial;`);
  const [cero, demas, cien, casiCien, negativo, sinMargen, tienda, historia] = lineas(r);
  esperar("mes normal 0 o más de 100,000: no", r.ok && cero === "P0001|mes_normal_invalido" && demas === "P0001|mes_normal_invalido", r);
  esperar("margen de 100 % (también 99.995, que se guardaría como 100.00), negativo o sin dato: no", r.ok && cien === "P0001|margen_invalido" && casiCien === "P0001|margen_invalido" && negativo === "P0001|margen_invalido" && sinMargen === "P0001|margen_invalido", r);
  esperar("solo un Taller", r.ok && tienda === "P0001|solo_del_taller", r);
  esperar("y nada de eso deja historia", r.ok && historia === "0", r);
}

// 3. Permisos: una colaboradora de una tienda, sin Producción, ni lo lee ni lo cambia.
{
  const r = correr(`${ESCENA}
${sesion(MICAELA)}
select pg_temp.intento($q$select retail.fn_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1))$q$);
select pg_temp.intento($q$select retail.guardar_parametros_taller((select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1), 700, 10)$q$);`);
  const [leer, guardar] = lineas(r);
  esperar("sin Producción en el Taller no se lee (42501)", r.ok && leer?.startsWith("42501|"), r);
  esperar("ni se cambia (42501)", r.ok && guardar?.startsWith("42501|"), r);
}

// 4. Dos personas a la vez: la segunda espera a la primera y su historia dice «antes» lo que la primera dejó.
{
  const preparar = psql(`
select id from retail.ubicaciones where tipo = 'taller' order by created_at limit 1;`).trim();
  const taller = preparar;
  const marca = `zz-param-${Date.now()}`;
  const una = (margen, esperarCandado) => `
begin;
${sesion(FELIPE)}
${esperarCandado ? "select pg_sleep(0.3);" : ""}
select (retail.guardar_parametros_taller('${taller}', 800, ${margen}) ->> 'cambio');
${esperarCandado ? "" : "select pg_sleep(1.0);"}
commit;`;
  // Antes, una fila conocida (se restaura al final).
  const antes = psql(`select coalesce(prendas_mes_normal::text, 'null') || '|' || margen_pct from retail.taller_parametros where ubicacion_id = '${taller}';`).trim();
  const h0 = Number(psql("select coalesce(max(id), 0) from retail.configuracion_historial;").trim());
  const [a, b] = await Promise.all([enParalelo(una(11, false)), enParalelo(una(13, true))]);
  const historia = psql(`select string_agg(coalesce(detalle ->> 'antes', 'null') || '>' || (detalle ->> 'despues'), ',' order by id) from retail.configuracion_historial where id > ${h0} and que = 'taller_margen_pct';`).trim();
  const final = psql(`select margen_pct from retail.taller_parametros where ubicacion_id = '${taller}';`).trim();
  // Se deja como estaba: la fila del Taller y la historia de esta prueba.
  const [mesAntes, margenAntes] = antes ? antes.split("|") : ["null", "10"];
  psql(`
update retail.taller_parametros set prendas_mes_normal = ${mesAntes === "null" ? "null" : Number(mesAntes)}, margen_pct = ${Number(margenAntes ?? 10)} where ubicacion_id = '${taller}';
delete from retail.configuracion_historial where id > ${h0} and que in ('taller_margen_pct', 'taller_prendas_mes_normal');`);
  const partes = historia.split(",");
  esperar("las dos guardan", a.ok && b.ok, { a, b, marca });
  esperar("la historia encadena: la segunda dice «antes» lo que dejó la primera", partes.length === 2 && partes[1]?.split(">")[0] === partes[0]?.split(">")[1], { historia });
  esperar("queda lo de la segunda", Number(final) === 13, { final });
}

console.log(`\n${casos - fallos}/${casos} casos en verde`);
if (fallos > 0) process.exit(1);
