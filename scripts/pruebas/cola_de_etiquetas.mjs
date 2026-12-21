#!/usr/bin/env node
/**
 * La cola de etiquetas (migración `20261221215000_cola_de_etiquetas.sql`): pedir las etiquetas desde el celular y que salgan en la
 * Brother del almacén.
 *
 * PROMETE
 *   · Pedir dos veces con el mismo token (doble toque, reintento) deja UNA tanda; con otro token, otra.
 *   · El total es la suma de lo pedido; lo que no es una lista de prendas con cantidades enteras de 1 a 999 se rechaza, y también
 *     una prenda que no existe, una lista vacía y más de 2000 etiquetas.
 *   · Sin operar la sede, la base rechaza con 42501; quien opera la sede ve el estado de la tanda y quien no, nada.
 *   · DOS TOQUES A LA VEZ (dos sesiones de Postgres de verdad, el mismo token): una sola tanda.
 * CONTROL: sin el índice único del token, el mismo token entra dos veces: la prueba de «un toque, una tanda» muerde.
 *
 * CÓMO. Cada caso carga la migración dentro de una transacción que termina en ROLLBACK (la base local la comparten otras
 * sesiones). El caso de dos toques necesita dos sesiones que vean la misma fila, así que aplica la migración (idempotente) y, al
 * final, borra la tanda que dejó.
 *
 * USO: pnpm pruebas:cola-de-etiquetas   (necesita el stack local: `npx supabase start`)
 */

import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261221215000_cola_de_etiquetas.sql"), "utf8");
const FELIPE = "22222222-2222-4222-8222-000000000001";
const MICAELA = "22222222-2222-4222-8222-000000000003"; // opera Trujillo, no Lima

const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "\t", "-f", "-"];

function psql(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS, { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, error: String(e.stderr ?? e.message) };
  }
}

/** Abre la transacción con la migración, las dos sedes, tres prendas cualquiera y Felipe como usuario. */
const preparar = `
begin;
${MIGRACION}
set local request.jwt.claim.sub = '${FELIPE}';
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as trujillo from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as a from retail.variantes order by id limit 1 \\gset
select id as b from retail.variantes order by id offset 1 limit 1 \\gset
select id as c from retail.variantes order by id offset 2 limit 1 \\gset
`;
const caso = (cuerpo) => psql(`${preparar}\n${cuerpo}\nrollback;`);
const pedir = (unidades, token = randomUUID(), sede = ":'lima'") => `retail.pedir_etiquetas(${sede}, ${unidades}, false, false, '${token}')`;

let fallas = 0;
let total = 0;
function esperar(nombre, ok, detalle) {
  total++;
  if (ok) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    ${String(detalle ?? "").split("\n").filter(Boolean).slice(0, 6).join("\n    ")}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n").filter(Boolean) : []);

// --- Pedir ---------------------------------------------------------------------------------------------------------------
{
  const token = randomUUID();
  const r = caso(`
select ${pedir("jsonb_build_object(:'a', 3, :'b', 2)", token)} as p1 \\gset
select ${pedir("jsonb_build_object(:'a', 3, :'b', 2)", token)} as p2 \\gset
select ${pedir("jsonb_build_object(:'a', 1)")} as p3 \\gset
select concat_ws('|', (:'p1' = :'p2'), (:'p3' <> :'p1'),
  (select count(*) from retail.impresiones_etiquetas where token_cliente = '${token}'),
  (select total from retail.impresiones_etiquetas where id = :'p1'),
  (select estado from retail.impresiones_etiquetas where id = :'p1'),
  (select pedida_por = '${FELIPE}' from retail.impresiones_etiquetas where id = :'p1'));`);
  const [mismo, otra, filas, suma, estado, quien] = (lineas(r).at(-1) ?? "").split("|");
  esperar("pedir dos veces con el mismo token deja una sola tanda", r.ok && mismo === "t" && filas === "1", r.error ?? r.salida);
  esperar("con otro token es otra tanda", r.ok && otra === "t", r.error ?? r.salida);
  esperar("el total es la suma de lo pedido y nace pendiente, con la cuenta que la pidió", r.ok && suma === "5" && estado === "pendiente" && quien === "t", r.error ?? r.salida);
}
{
  const r = caso(`
select ${pedir("jsonb_build_object(:'a', 1)")} as p \\gset
select retail.pedir_etiquetas(:'lima', jsonb_build_object(:'a', 1), true, true, (select token_cliente from retail.impresiones_etiquetas where id = :'p')) as q \\gset
select ${pedir("jsonb_build_object(:'b', 1)")} as s \\gset
select concat_ws('|', (:'q' = :'p'), (select sin_descuento or con_rotulo from retail.impresiones_etiquetas where id = :'p'));`);
  const [mismo, cambio] = (lineas(r).at(-1) ?? "").split("|");
  esperar("el reintento con el mismo token devuelve la tanda de antes, sin cambiarla", r.ok && mismo === "t" && cambio === "f", r.error ?? r.salida);
}

// --- Lo que no es una tanda ------------------------------------------------------------------------------------------------
for (const [nombre, unidades, error] of [
  ["una lista que no es de prendas", "'[1, 2]'::jsonb", /unidades_invalidas/],
  ["una lista vacía", "'{}'::jsonb", /sin_etiquetas/],
  ["una cantidad en cero", "jsonb_build_object(:'a', 0)", /cantidad_fuera_de_rango/],
  ["más de 999 de una prenda", "jsonb_build_object(:'a', 1000)", /cantidad_fuera_de_rango/],
  ["una cantidad con decimales", "jsonb_build_object(:'a', 2.5)", /cantidad_invalida/],
  ["una cantidad escrita como texto", "jsonb_build_object(:'a', '3')", /cantidad_invalida/],
  ["una prenda que no es un id", "jsonb_build_object('blusa', 1)", /variante_invalida/],
  ["una prenda que no existe", "jsonb_build_object(gen_random_uuid()::text, 1)", /variante_no_existe/],
  ["más de 2000 etiquetas en una tanda", "jsonb_build_object(:'a', 999, :'b', 999, :'c', 999)", /demasiadas_etiquetas/],
]) {
  const r = caso(`select ${pedir(unidades)};`);
  esperar(`se rechaza ${nombre}`, !r.ok && error.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select retail.pedir_etiquetas(:'lima', jsonb_build_object(:'a', 1), false, false, null);`);
  esperar("se rechaza un pedido sin token", !r.ok && /sin_token/.test(r.error), r.error ?? r.salida);
}

// --- Permisos ----------------------------------------------------------------------------------------------------------------
{
  const r = caso(`set local request.jwt.claim.sub = '${MICAELA}';\nselect ${pedir("jsonb_build_object(:'a', 1)")};`);
  esperar("pedir en una sede que la cuenta no opera: 42501", !r.ok && /sede_ajena|No operas/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`
set local request.jwt.claim.sub = '${MICAELA}';
select ${pedir("jsonb_build_object(:'a', 1)", randomUUID(), ":'trujillo'")} as p \\gset
select coalesce(retail.fn_etiquetas_estado(:'p'), 'nada') as suya \\gset
set local request.jwt.claim.sub = '${FELIPE}';
select ${pedir("jsonb_build_object(:'a', 1)")} as l \\gset
set local request.jwt.claim.sub = '${MICAELA}';
select concat_ws('|', :'suya', coalesce(retail.fn_etiquetas_estado(:'l'), 'nada'));`);
  const [suya, ajena] = (lineas(r).at(-1) ?? "").split("|");
  esperar("quien opera la sede ve el estado de su tanda", r.ok && suya === "pendiente", r.error ?? r.salida);
  esperar("quien no opera la sede no ve el estado de otra", r.ok && ajena === "nada", r.error ?? r.salida);
}
{
  const r = caso(`reset request.jwt.claim.sub;\nset local request.jwt.claim.sub = '';\nselect ${pedir("jsonb_build_object(:'a', 1)")};`);
  esperar("sin sesión no se pide", !r.ok, r.error ?? r.salida);
}

// --- Control: el índice único es lo que impide la tanda doble -----------------------------------------------------------------
{
  const token = randomUUID();
  const r = caso(`
drop index retail.impresiones_etiquetas_token;
insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, unidades, total)
values (:'lima', '${token}', jsonb_build_object(:'a', 1), 1), (:'lima', '${token}', jsonb_build_object(:'a', 1), 1);
select count(*) from retail.impresiones_etiquetas where token_cliente = '${token}';`);
  esperar("CONTROL: sin el índice único, el mismo token entra dos veces", r.ok && lineas(r).at(-1) === "2", r.error ?? r.salida);
}

// --- Dos toques a la vez (dos sesiones de verdad, el mismo token) -----------------------------------------------------------
{
  const aplicada = psql(MIGRACION);
  const datos = psql(`select (select id from retail.ubicaciones where nombre = 'Tienda Lima') || E'\\t' || (select id from retail.variantes order by id limit 1);`);
  const [sede, variante] = (datos.ok ? datos.salida : "").split("\t");
  if (!aplicada.ok || !variante) {
    console.log(`- dos toques a la vez: omitido (${!aplicada.ok ? "no se pudo aplicar la migración" : "la base no tiene prendas"})`);
  } else {
    const token = randomUUID();
    const sesion = () =>
      new Promise((listo) => {
        const p = spawn("docker", ARGS);
        let salida = "";
        p.stdout.on("data", (d) => (salida += d));
        p.stderr.on("data", (d) => (salida += d));
        p.on("close", () => listo(salida.trim()));
        p.stdin.end(`begin;
set local request.jwt.claim.sub = '${FELIPE}';
select retail.pedir_etiquetas('${sede}', '{"${variante}": 2}'::jsonb, false, false, '${token}');
select pg_sleep(1.5);
commit;`);
      });
    const [a, b] = await Promise.all([sesion(), sesion()]);
    const filas = psql(`select count(*) from retail.impresiones_etiquetas where token_cliente = '${token}';`);
    const ids = [a, b].map((s) => s.split("\n").find((l) => /^[0-9a-f-]{36}$/.test(l.trim()))?.trim());
    esperar("dos toques a la vez con el mismo token: una sola tanda, y los dos reciben la misma", filas.ok && filas.salida === "1" && ids[0] && ids[0] === ids[1], `A: ${a}\nB: ${b}\nfilas: ${filas.salida ?? filas.error}`);
    psql(`delete from retail.impresiones_etiquetas where token_cliente = '${token}';`);
  }
}

console.log(`\n${total - fallas}/${total} verificaciones en verde.`);
process.exit(fallas ? 1 : 0);
