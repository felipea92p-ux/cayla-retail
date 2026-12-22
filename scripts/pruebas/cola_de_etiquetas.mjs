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
 *   · Tomar devuelve la más antigua de la sede con lo que hay que imprimir y dice cuántas faltan; tomar otra vez no devuelve la misma.
 *   · Marcar impresa la cierra; marcar dos veces no hace nada; marcar un fallo la devuelve a la cola.
 *   · Una tomada que no se marcó en 2 minutos vuelve a la cola; tras 5 intentos se deja; lo pedido hace más de 24 horas no se toma.
 *   · DOS ESTACIONES A LA VEZ (dos sesiones de verdad): con una tanda, una sola la toma.
 *   · Rótulos: una prenda, hasta 4 «todas en uno» o una marca, de 1 a 20 copias; la estación los recibe con su tipo; lo demás se rechaza.
 * CONTROL: sin el índice único del token, el mismo token entra dos veces: la prueba de «un toque, una tanda» muerde.
 *
 * CÓMO. Cada caso carga la migración dentro de una transacción que termina en ROLLBACK (la base local la comparten otras
 * sesiones). Los casos «a la vez» necesitan dos sesiones que vean la misma fila: usan la cola que la base ya tiene (la aplican
 * solo si falta, ver `aplicarSiFalta`) y, al final, borran la tanda que dejaron.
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

/**
 * La cola guardada de verdad, para los casos «a la vez»: se aplica fuera de una transacción solo si la base no tiene la tabla.
 * Aplicarla encima no es inocuo: su `drop function … tomar_etiquetas` y sus `create or replace` devuelven cada función a esta
 * versión y borran lo que les cambió una migración posterior. Le pasó a `20261222013000` (ADR-0751): `tomar_etiquetas` perdía
 * la columna `consignadas` y la estación dejaba de imprimir las prendas de BHKM, sin ningún aviso. Con la tabla ya creada, esos
 * casos prueban las funciones que la base tiene; si alguna falta, el caso falla a la vista en vez de reponerla en silencio.
 */
function aplicarSiFalta() {
  const falta = psql("select to_regclass('retail.impresiones_etiquetas') is null;");
  return falta.ok && falta.salida === "t" ? psql(MIGRACION) : falta;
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
select id as p1 from retail.productos order by id limit 1 \\gset
select id as p2 from retail.productos order by id offset 1 limit 1 \\gset
select id as m1 from retail.marcas order by id limit 1 \\gset
-- Lo que ya había en la cola de la base local (un ensayo en el navegador) no se cruza con el caso: queda impreso dentro del ROLLBACK.
update retail.impresiones_etiquetas set estado = 'impresa', impresa_en = now(), tomada_en = coalesce(tomada_en, now()) where estado <> 'impresa';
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
  ["más de 250 prendas distintas en una tanda", "(select jsonb_object_agg(gen_random_uuid()::text, 1) from generate_series(1, 251))", /demasiadas_prendas/],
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

// --- Tomar y marcar (la estación del almacén) -----------------------------------------------------------------------------------
{
  const r = caso(`
select ${pedir("jsonb_build_object(:'a', 2)")} as p1 \\gset
select retail.pedir_etiquetas(:'lima', jsonb_build_object(:'b', 1), true, true, gen_random_uuid()) as p2 \\gset
-- Dentro de una transacción now() no avanza: la primera se pidió un minuto antes, como pasaría con dos de verdad.
update retail.impresiones_etiquetas set pedida_en = now() - interval '1 minute' where id = :'p1';
select impresion_id as t1, unidades as u1, pendientes as falta1 from retail.tomar_etiquetas(:'lima', 'Almacén de prueba') \\gset
select impresion_id as t2, sin_descuento as sd2, con_rotulo as cr2 from retail.tomar_etiquetas(:'lima', 'Almacén de prueba') \\gset
select coalesce(impresion_id::text, 'nada') as t3 from retail.tomar_etiquetas(:'lima', 'Almacén de prueba') \\gset
select retail.marcar_etiquetas(:'t1', true);
select retail.marcar_etiquetas(:'t1', true);
select concat_ws('|', (:'t1' = :'p1'), (:'u1'::jsonb = jsonb_build_object(:'a', 2)), :'falta1', (:'t2' = :'p2'), :'sd2', :'cr2', :'t3',
  (select estado from retail.impresiones_etiquetas where id = :'t1'),
  (select tomada_por_equipo from retail.impresiones_etiquetas where id = :'t2'));`);
  const [orden, unidades, falta, segunda, sd, cr, nada, estado, equipo] = (lineas(r).at(-1) ?? "").split("|");
  esperar("tomar devuelve la más antigua de la sede, con lo que hay que imprimir, y dice cuántas faltan", r.ok && orden === "t" && unidades === "t" && falta === "1", r.error ?? r.salida);
  esperar("tomar otra vez devuelve la siguiente con sus opciones; sin más, nada", r.ok && segunda === "t" && sd === "t" && cr === "t" && nada === "nada", r.error ?? r.salida);
  esperar("marcar impresa la cierra, y marcarla dos veces no hace nada", r.ok && estado === "impresa", r.error ?? r.salida);
  esperar("la tanda tomada dice qué equipo la tomó", r.ok && equipo === "Almacén de prueba", r.error ?? r.salida);
}
{
  const r = caso(`
select ${pedir("jsonb_build_object(:'a', 1)")} as p \\gset
select impresion_id as t from retail.tomar_etiquetas(:'lima', 'Almacén A') \\gset
select retail.marcar_etiquetas(:'t', false);
select (select estado from retail.impresiones_etiquetas where id = :'p') as tras_fallo \\gset
select coalesce(impresion_id::text, 'nada') as otra_vez from retail.tomar_etiquetas(:'lima', 'Almacén A') \\gset
select coalesce(impresion_id::text, 'nada') as recien from retail.tomar_etiquetas(:'lima', 'Almacén B') \\gset
update retail.impresiones_etiquetas set tomada_en = now() - interval '3 minutes' where id = :'p';
select coalesce(impresion_id::text, 'nada') as colgada from retail.tomar_etiquetas(:'lima', 'Almacén B') \\gset
update retail.impresiones_etiquetas set estado = 'pendiente', intentos = 5 where id = :'p';
select coalesce(impresion_id::text, 'nada') as cinco from retail.tomar_etiquetas(:'lima', 'Almacén B') \\gset
update retail.impresiones_etiquetas set intentos = 0, pedida_en = now() - interval '23 hours' where id = :'p';
select coalesce(impresion_id::text, 'nada') as ayer from retail.tomar_etiquetas(:'lima', 'Almacén B') \\gset
update retail.impresiones_etiquetas set estado = 'pendiente', intentos = 0, pedida_en = now() - interval '25 hours' where id = :'p';
select coalesce(impresion_id::text, 'nada') as vieja from retail.tomar_etiquetas(:'lima', 'Almacén B') \\gset
select coalesce(impresion_id::text, 'nada') as otra_sede from retail.tomar_etiquetas(:'trujillo', 'Almacén TRU') \\gset
select concat_ws('|', :'tras_fallo', (:'otra_vez' = :'p'), :'recien', (:'colgada' = :'p'), :'cinco', (:'ayer' = :'p'), :'vieja', :'otra_sede');`);
  const [trasFallo, otraVez, recien, colgada, cinco, ayer, vieja, otraSede] = (lineas(r).at(-1) ?? "").split("|");
  esperar("un fallo de impresión la devuelve a la cola y se vuelve a tomar", r.ok && trasFallo === "pendiente" && otraVez === "t", r.error ?? r.salida);
  esperar("una recién tomada no la toma otra estación", r.ok && recien === "nada", r.error ?? r.salida);
  esperar("una tomada hace 3 minutos sin marcar vuelve a la cola", r.ok && colgada === "t", r.error ?? r.salida);
  esperar("tras 5 intentos se deja (no gasta el rollo en bucle)", r.ok && cinco === "nada", r.error ?? r.salida);
  esperar("lo pedido ayer en la tarde sí sale hoy (menos de 24 horas)", r.ok && ayer === "t", r.error ?? r.salida);
  esperar("lo pedido hace más de 24 horas no se toma", r.ok && vieja === "nada", r.error ?? r.salida);
  esperar("la estación de otra sede no la ve", r.ok && otraSede === "nada", r.error ?? r.salida);
}
for (const [nombre, sql] of [
  ["tomar", "select * from retail.tomar_etiquetas(:'lima', 'Almacén A');"],
  ["marcar", `select ${pedir("jsonb_build_object(:'a', 1)")} as p \\gset\nset local request.jwt.claim.sub = '${MICAELA}';\nselect retail.marcar_etiquetas(:'p', true);`],
]) {
  const cuerpo = nombre === "tomar" ? `set local request.jwt.claim.sub = '${MICAELA}';\n${sql}` : sql;
  const r = caso(cuerpo);
  esperar(`${nombre} en una sede que la cuenta no opera: 42501`, !r.ok && /sede_ajena|No operas/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select * from retail.tomar_etiquetas(:'lima', '  ');`);
  esperar("tomar sin nombre de equipo se rechaza", !r.ok && /equipo_invalido/.test(r.error), r.error ?? r.salida);
}

// --- Rótulos de anaquel ------------------------------------------------------------------------------------------------------
{
  const token = randomUUID();
  const r = caso(`
select retail.pedir_rotulos(:'lima', jsonb_build_array(
  jsonb_build_object('clave', :'p1', 'copias', 2),
  jsonb_build_object('clave', :'p1' || '+' || :'p2', 'copias', 1),
  jsonb_build_object('clave', 'marca:' || :'m1', 'copias', 3)), '${token}') as r1 \\gset
select retail.pedir_rotulos(:'lima', '[]'::jsonb, '${token}') as r2 \\gset
select impresion_id as t, tipo as tt, rotulos as tr from retail.tomar_etiquetas(:'lima', 'Almacén de prueba') \\gset
select concat_ws('|', (:'r1' = :'r2'), (select total from retail.impresiones_etiquetas where id = :'r1'), (:'t' = :'r1'), :'tt', jsonb_array_length(:'tr'::jsonb));`);
  const [mismo, total, tomada, tipo, cuantos] = (lineas(r).at(-1) ?? "").split("|");
  esperar("pedir rótulos (una prenda, dos juntas y una marca) suma sus copias; el mismo token es la misma tanda", r.ok && mismo === "t" && total === "6", r.error ?? r.salida);
  esperar("la estación la toma como tanda de rótulos, con sus rótulos", r.ok && tomada === "t" && tipo === "rotulos" && cuantos === "3", r.error ?? r.salida);
}
for (const [nombre, rotulos, error] of [
  ["una lista vacía de rótulos", "'[]'::jsonb", /sin_rotulos/],
  ["un rótulo sin copias", "jsonb_build_array(jsonb_build_object('clave', :'p1'))", /rotulo_invalido/],
  ["un rótulo con 21 copias", "jsonb_build_array(jsonb_build_object('clave', :'p1', 'copias', 21))", /copias_fuera_de_rango/],
  ["un rótulo que no es una prenda ni una marca", "jsonb_build_array(jsonb_build_object('clave', 'blusa', 'copias', 1))", /rotulo_invalido/],
  ["cinco prendas en un solo rótulo", "jsonb_build_array(jsonb_build_object('clave', :'p1' || '+' || :'p2' || '+' || :'p1' || '+' || :'p2' || '+' || :'p1', 'copias', 1))", /rotulo_invalido/],
  ["una prenda que no existe", "jsonb_build_array(jsonb_build_object('clave', gen_random_uuid()::text, 'copias', 1))", /producto_no_existe/],
  ["una marca que no existe", "jsonb_build_array(jsonb_build_object('clave', 'marca:' || gen_random_uuid()::text, 'copias', 1))", /marca_no_existe/],
  ["más de 100 rótulos", "(select jsonb_agg(jsonb_build_object('clave', :'p1', 'copias', 1)) from generate_series(1, 101))", /demasiados_rotulos/],
]) {
  const r = caso(`select retail.pedir_rotulos(:'lima', ${rotulos}, gen_random_uuid());`);
  esperar(`se rechaza ${nombre}`, !r.ok && error.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`set local request.jwt.claim.sub = '${MICAELA}';\nselect retail.pedir_rotulos(:'lima', jsonb_build_array(jsonb_build_object('clave', :'p1', 'copias', 1)), gen_random_uuid());`);
  esperar("pedir rótulos en una sede que la cuenta no opera: 42501", !r.ok && /sede_ajena|No operas/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, tipo, total) values (:'lima', gen_random_uuid(), 'rotulos', 1);`);
  esperar("una tanda de rótulos sin su lista no entra a la tabla", !r.ok && /impresiones_etiquetas_rotulos_lista/.test(r.error), r.error ?? r.salida);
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
  const aplicada = aplicarSiFalta();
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

// --- Dos estaciones a la vez (dos sesiones de verdad) --------------------------------------------------------------------------
{
  const datos = psql(`select (select id from retail.ubicaciones where nombre = 'Tienda Lima') || E'\\t' || (select id from retail.variantes order by id limit 1);`);
  const [sede, variante] = (datos.ok ? datos.salida : "").split("\t");
  const aplicada = aplicarSiFalta();
  if (!aplicada.ok || !variante) {
    console.log("- dos estaciones a la vez: omitido (no se pudo aplicar la migración o la base no tiene prendas)");
  } else {
    // La más antigua que todavía se toma (casi 24 h): una tanda que quedó en la base local de un ensayo en el navegador sale después que esta.
    const pedida = psql(`insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, unidades, total, pedida_en) values ('${sede}', gen_random_uuid(), '{"${variante}": 1}', 1, now() - interval '23 hours 55 minutes') returning id;`);
    const id = pedida.ok ? pedida.salida : null;
    const sesion = (nombre) =>
      new Promise((listo) => {
        const p = spawn("docker", ARGS);
        let salida = "";
        p.stdout.on("data", (d) => (salida += d));
        p.stderr.on("data", (d) => (salida += d));
        p.on("close", () => listo(salida.trim()));
        p.stdin.end(`begin;
set local request.jwt.claim.sub = '${FELIPE}';
select coalesce(impresion_id::text, 'nada') from retail.tomar_etiquetas('${sede}', '${nombre}');
select pg_sleep(1.5);
rollback;`);
      });
    const [a, b] = await Promise.all([sesion("Almacén A"), sesion("Almacén B")]);
    const tomaron = [a, b].filter((s) => s.split("\n").some((l) => l.trim() === id)).length;
    esperar("dos estaciones a la vez: una sola toma la tanda", tomaron === 1, `Almacén A: ${a}\nAlmacén B: ${b}`);
    psql(`delete from retail.impresiones_etiquetas where id = '${id}';`);
  }
}

console.log(`\n${total - fallas}/${total} verificaciones en verde.`);
process.exit(fallas ? 1 : 0);
