#!/usr/bin/env node
/**
 * Prendas en consignación, paso 1 (migración `20261222013000_prendas_en_consignacion.sql`, ADR-0751): etiquetar una tanda de prendas de
 * BHKM sin pasar por el catálogo.
 *
 * PROMETE
 *   · Una tanda guarda una fila por unidad, con el código correlativo del dueño (BHKM-0001…), en tienda, en su sede, firmada por quien
 *     etiqueta, con su historia; el correlativo del dueño avanza lo que se etiquetó y lo que se guardó es lo que devuelve.
 *   · El mismo token devuelve la misma tanda (doble toque, reintento) sin mover el correlativo; otro token es otra tanda y sigue la cuenta.
 *   · Se rechaza lo que no es una tanda (vacía, mal armada, cantidades y precios fuera de rango, más de 500 etiquetas o 100 líneas) y lo que
 *     no existe (categoría, talla, color, dueño); una talla ajena a su categoría, y en una categoría sin tallas, toda talla que no sea «Única».
 *   · Permisos: sin sesión, sin operar la sede, sin Recibir mercadería o en el Taller, no se etiqueta; la lectura sin permiso sale vacía.
 *   · Candados: una prenda no se borra; la historia no se edita ni se borra; la tabla no acepta una vendida sin su línea, un código mal
 *     escrito ni un precio en cero.
 *   · Corregir: cambia lo que se etiquetó mal y deja antes y después en la historia, firmado; sin cambios no deja nada; con las mismas
 *     reglas que etiquetar (talla de su categoría, precio en rango); solo en tienda, en la sede propia y con Recibir.
 *   · Anular: con su motivo, la prenda deja de estar en tienda y su historia lo dice; el mismo día, quien etiqueta; de otro día, solo el
 *     líder; una anulada no se corrige ni se anula otra vez.
 *   · La cola del almacén (parte 2): el celular pide las etiquetas de prendas en tienda (un token, una tanda; nada de otra tienda, anulado,
 *     repetido o de más); la estación la toma con sus prendas y lee sus etiquetas con el permiso de la sede, sin pedir Recibir.
 *   · DOS TANDAS A LA VEZ (dos sesiones de Postgres de verdad): códigos sin repetir y sin huecos. EL MISMO TOQUE A LA VEZ: una sola tanda,
 *     y las dos sesiones reciben los mismos códigos.
 * CONTROL: sin el `for update` del dueño, dos tandas a la vez chocan (una cae por el número repetido): la prueba de «a la vez» muerde.
 *
 * CÓMO. Cada caso carga la migración dentro de una transacción que termina en ROLLBACK (la base local la comparten otras sesiones). Los
 * casos de dos sesiones necesitan ver lo que la otra guardó: usan las funciones que la base ya tiene (si faltan, aplican la migración:
 * `aplicarSiFalta`), un dueño de prueba (ZZPRU) que al final borran con la cuenta de administración (los disparadores no dejan borrar una
 * prenda ni su historia, y está bien que no dejen). El CONTROL le quita el `for update` a la función que hay EN LA BASE y la devuelve tal
 * cual (misma huella): volver a pegar el archivo devolvería a esta versión lo que una migración posterior haya cambiado (lo encontró la
 * sesión que arregló lo mismo en `cola_de_etiquetas.mjs`, 2026-12-22).
 *
 * USO: pnpm pruebas:consignacion   (necesita el stack local: `npx supabase start`)
 */

import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = process.env.CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261222013000_prendas_en_consignacion.sql"), "utf8");
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante, fija a Tienda Trujillo, con Recibir
const SIGLA_PRUEBA = "ZZPRU";

const argumentos = (usuario) => ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", usuario, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "\t", "-f", "-"];
const ARGS = argumentos("postgres");

function correr(sql, usuario = "postgres") {
  try {
    return { ok: true, salida: execFileSync("docker", argumentos(usuario), { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, error: String(e.stderr ?? e.message) };
  }
}
const psql = (sql) => correr(sql);

/** Abre la transacción con la migración, las sedes, el dueño BHKM, una categoría con dos de sus tallas, una talla ajena y un color. */
const preparar = `
begin;
${MIGRACION}
set local request.jwt.claim.sub = '${FELIPE}';
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as trujillo from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
select id as bhkm from retail.consignantes where sigla = 'BHKM' \\gset
select siguiente_numero as n0 from retail.consignantes where sigla = 'BHKM' \\gset
select ct.categoria_id as cat, ct.talla_id as t1
  from retail.categoria_tallas ct
  join retail.categorias c on c.id = ct.categoria_id and c.activo
  join retail.tallas t on t.id = ct.talla_id and t.activo and t.estado = 'aprobado'
 where (select count(*) from retail.categoria_tallas o where o.categoria_id = ct.categoria_id) >= 2
 order by c.nombre, t.valor limit 1 \\gset
select ct.talla_id as t2 from retail.categoria_tallas ct join retail.tallas t on t.id = ct.talla_id and t.activo and t.estado = 'aprobado'
 where ct.categoria_id = :'cat' and ct.talla_id <> :'t1' order by t.valor limit 1 \\gset
select t.id as ajena from retail.tallas t where t.activo and t.estado = 'aprobado'
   and not exists (select 1 from retail.categoria_tallas ct where ct.categoria_id = :'cat' and ct.talla_id = t.id) order by t.valor limit 1 \\gset
select id as unica from retail.tallas where valor = 'Única' \\gset
select codigo as color from retail.colores where activo order by orden, codigo limit 1 \\gset
select id as yo from public.personas where auth_user_id = '${FELIPE}' \\gset
`;
const caso = (cuerpo) => psql(`${preparar}\n${cuerpo}\nrollback;`);

/** Una línea de la tanda (los valores son expresiones de psql: `:'cat'`, `59.9`…). */
const linea = ({ cat = ":'cat'", talla = ":'t1'", color = ":'color'", precio = "59.9", cantidad = "1" } = {}) =>
  `jsonb_build_object('categoria_id', ${cat}, 'talla_id', ${talla}, 'color_codigo', ${color}, 'precio', ${precio}, 'cantidad', ${cantidad})`;
const tanda = (...lineas) => `jsonb_build_array(${lineas.join(", ")})`;
const etiquetar = (prendas, token = randomUUID(), sede = ":'lima'", dueno = ":'bhkm'") =>
  `retail.etiquetar_prendas_consignadas(${sede}, ${dueno}, ${prendas}, '${token}')`;
/** El código que le toca al número `n0 + k` (como lo arma la base: la sigla y 4 cifras como mínimo). */
const codigoEsperado = (k) => `'BHKM-' || lpad((:n0 + ${k})::text, greatest(4, length((:n0 + ${k})::text)), '0')`;

let fallas = 0;
let total = 0;
function esperar(nombre, ok, detalle) {
  total++;
  if (ok) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    ${String(detalle ?? "").split("\n").filter(Boolean).slice(0, 8).join("\n    ")}`);
  }
}
const ultima = (r) => (r.ok ? (r.salida.split("\n").filter(Boolean).at(-1) ?? "") : "");

// --- Una tanda ------------------------------------------------------------------------------------------------------------------
{
  const token = randomUUID();
  const r = caso(`
select ${etiquetar(tanda(linea({ cantidad: "3" }), linea({ talla: ":'t2'", precio: "120", cantidad: "1" })), token)} as dev \\gset
select concat_ws('|',
  (select count(*) from retail.prendas_consignadas where tanda_id = '${token}'),
  (select string_agg(codigo, ',' order by numero) from retail.prendas_consignadas where tanda_id = '${token}')
    = concat_ws(',', ${codigoEsperado(0)}, ${codigoEsperado(1)}, ${codigoEsperado(2)}, ${codigoEsperado(3)}),
  (select bool_and(estado = 'en_tienda' and ubicacion_id = :'lima' and etiquetada_por = :'yo') from retail.prendas_consignadas where tanda_id = '${token}'),
  (select count(*) from retail.prendas_consignadas where tanda_id = '${token}' and talla_id = :'t1' and precio = 59.90),
  (select count(*) from retail.prendas_consignadas_historia h join retail.prendas_consignadas p on p.id = h.prenda_id
    where p.tanda_id = '${token}' and h.evento = 'etiquetada' and h.persona_id = :'yo' and (h.detalle ->> 'precio')::numeric = p.precio),
  (select siguiente_numero from retail.consignantes where id = :'bhkm') = :n0 + 4,
  jsonb_array_length(:'dev'::jsonb),
  (select string_agg(e ->> 'codigo', ',' order by (e ->> 'numero')::int) from jsonb_array_elements(:'dev'::jsonb) e)
    = (select string_agg(codigo, ',' order by numero) from retail.prendas_consignadas where tanda_id = '${token}'),
  (select bool_and(e ->> 'sigla' = 'BHKM' and e ->> 'categoria' is not null and e ->> 'talla' is not null and e ->> 'color' is not null)
     from jsonb_array_elements(:'dev'::jsonb) e));`);
  const [filas, codigos, enTienda, iguales, historia, avanzo, devueltas, mismos, conEtiqueta] = ultima(r).split("|");
  esperar("una tanda de 3 + 1 guarda 4 prendas, una fila por unidad", r.ok && filas === "4", r.error ?? r.salida);
  esperar("los códigos siguen el correlativo del dueño, sin huecos (BHKM-n…)", r.ok && codigos === "t", r.error ?? r.salida);
  esperar("nacen en tienda, en su sede y firmadas por quien etiqueta", r.ok && enTienda === "t", r.error ?? r.salida);
  esperar("las 3 iguales llevan su talla y su precio (59.90)", r.ok && iguales === "3", r.error ?? r.salida);
  esperar("cada una deja su «etiquetada» en la historia, con el precio y quién", r.ok && historia === "4", r.error ?? r.salida);
  esperar("el correlativo del dueño avanza lo que se etiquetó", r.ok && avanzo === "t", r.error ?? r.salida);
  esperar("devuelve las 4 que guardó, con lo que dice su etiqueta", r.ok && devueltas === "4" && mismos === "t" && conEtiqueta === "t", r.error ?? r.salida);
}

// --- El mismo toque, otra vez ---------------------------------------------------------------------------------------------------
{
  const token = randomUUID();
  const r = caso(`
select ${etiquetar(tanda(linea({ cantidad: "2" })), token)} as a \\gset
select ${etiquetar(tanda(linea({ cantidad: "2" })), token)} as b \\gset
select ${etiquetar(tanda(linea({ cantidad: "5" }), linea({ precio: "1", cantidad: "1" })), token)} as c \\gset
select ${etiquetar(tanda(linea({ cantidad: "1" })))} as d \\gset
select concat_ws('|',
  (select count(*) from retail.prendas_consignadas where tanda_id = '${token}'),
  :'a'::jsonb = :'b'::jsonb, :'a'::jsonb = :'c'::jsonb,
  (select (e ->> 'numero')::int from jsonb_array_elements(:'d'::jsonb) e) = :n0 + 2,
  (select siguiente_numero from retail.consignantes where id = :'bhkm') = :n0 + 3);`);
  const [filas, mismaB, mismaC, sigue, avanzo] = ultima(r).split("|");
  esperar("el mismo token dos veces deja UNA tanda y devuelve lo mismo", r.ok && filas === "2" && mismaB === "t", r.error ?? r.salida);
  esperar("el reintento devuelve la tanda de antes aunque traiga otra lista", r.ok && mismaC === "t", r.error ?? r.salida);
  esperar("otro token es otra tanda y sigue la cuenta donde quedó", r.ok && sigue === "t" && avanzo === "t", r.error ?? r.salida);
}

// --- Lo que no es una tanda ---------------------------------------------------------------------------------------------------
for (const [nombre, prendas, error] of [
  ["una tanda vacía", "'[]'::jsonb", /sin_prendas/],
  ["una tanda que no es una lista", "'{}'::jsonb", /sin_prendas/],
  ["una línea que no es un objeto", "'[1]'::jsonb", /prenda_invalida/],
  ["una categoría que no es un id", tanda(linea({ cat: "'blusa'" })), /prenda_invalida/],
  ["una línea sin color", tanda(`(${linea()}) - 'color_codigo'`), /prenda_incompleta/],
  ["un precio en cero", tanda(linea({ precio: "0" })), /precio_fuera_de_rango/],
  ["un precio negativo", tanda(linea({ precio: "-10" })), /precio_fuera_de_rango/],
  ["un precio con tres decimales", tanda(linea({ precio: "10.555" })), /precio_fuera_de_rango/],
  ["un precio sobre S/ 99,999.99", tanda(linea({ precio: "100000" })), /precio_fuera_de_rango/],
  ["un precio escrito como texto", tanda(linea({ precio: "'59.90'" })), /precio_invalido/],
  ["una cantidad en cero", tanda(linea({ cantidad: "0" })), /cantidad_fuera_de_rango/],
  ["más de 200 de una prenda", tanda(linea({ cantidad: "201" })), /cantidad_fuera_de_rango/],
  ["una cantidad con decimales", tanda(linea({ cantidad: "2.5" })), /cantidad_invalida/],
  ["una cantidad escrita como texto", tanda(linea({ cantidad: "'3'" })), /cantidad_invalida/],
  ["una categoría que no existe", tanda(linea({ cat: "gen_random_uuid()" })), /categoria_no_existe/],
  ["una talla que no existe", tanda(linea({ talla: "gen_random_uuid()" })), /talla_no_existe/],
  ["una talla que no es de la categoría", tanda(linea({ talla: ":'ajena'" })), /talla_ajena/],
  ["un color que no existe", tanda(linea({ color: "'no-existe'" })), /color_no_existe/],
  ["más de 500 etiquetas en una tanda", tanda(linea({ cantidad: "200" }), linea({ cantidad: "200" }), linea({ cantidad: "101" })), /demasiadas_etiquetas/],
  ["más de 100 prendas distintas en una tanda", `(select jsonb_agg(${linea()}) from generate_series(1, 101))`, /demasiadas_lineas/],
]) {
  const r = caso(`select ${etiquetar(prendas)};`);
  esperar(`se rechaza ${nombre}`, !r.ok && error.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`update retail.categorias set activo = false where id = :'cat';\nselect ${etiquetar(tanda(linea()))};`);
  esperar("se rechaza una categoría desactivada", !r.ok && /categoria_no_existe/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`update retail.colores set activo = false where codigo = :'color';\nselect ${etiquetar(tanda(linea()))};`);
  esperar("se rechaza un color desactivado", !r.ok && /color_no_existe/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select ${etiquetar(tanda(linea()), randomUUID(), ":'lima'", "gen_random_uuid()")};`);
  esperar("se rechaza un dueño que no existe", !r.ok && /dueno_no_existe/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`update retail.consignantes set activo = false where id = :'bhkm';\nselect ${etiquetar(tanda(linea()))};`);
  esperar("se rechaza un dueño que ya no deja prendas", !r.ok && /dueno_no_existe/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select retail.etiquetar_prendas_consignadas(:'lima', :'bhkm', ${tanda(linea())}, null);`);
  esperar("se rechaza una tanda sin su token", !r.ok && /sin_token/.test(r.error), r.error ?? r.salida);
}

// --- Una categoría sin tallas configuradas: solo «Única» ------------------------------------------------------------------------
{
  const r = caso(`
insert into retail.categorias (nombre, activo) values ('Prueba sin tallas ${randomUUID().slice(0, 8)}', true) returning id as sin \\gset
select jsonb_array_length(${etiquetar(tanda(linea({ cat: ":'sin'", talla: ":'unica'" })))});`);
  esperar("una categoría sin tallas configuradas acepta la talla «Única»", r.ok && ultima(r) === "1", r.error ?? r.salida);
}
{
  const r = caso(`
insert into retail.categorias (nombre, activo) values ('Prueba sin tallas ${randomUUID().slice(0, 8)}', true) returning id as sin \\gset
select ${etiquetar(tanda(linea({ cat: ":'sin'", talla: ":'t1'" })))};`);
  esperar("una categoría sin tallas configuradas rechaza otra talla", !r.ok && /talla_ajena/.test(r.error), r.error ?? r.salida);
}

// --- Permisos -----------------------------------------------------------------------------------------------------------------
{
  const r = caso(`set local request.jwt.claim.sub = '';\nselect ${etiquetar(tanda(linea()))};`);
  esperar("sin sesión no se etiqueta (42501)", !r.ok && /sin_sesion/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`set local request.jwt.claim.sub = '${MICAELA}';\nselect ${etiquetar(tanda(linea()))};`);
  esperar("quien no opera la sede no etiqueta en ella (Micaela en Lima: 42501)", !r.ok && /sede_ajena/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`set local request.jwt.claim.sub = '${MICAELA}';\nselect jsonb_array_length(${etiquetar(tanda(linea()), randomUUID(), ":'trujillo'")});`);
  esperar("una integrante con Recibir etiqueta en su tienda", r.ok && ultima(r) === "1", r.error ?? r.salida);
}
{
  const r = caso(`set local request.jwt.claim.sub = '${MICAELA}';
delete from retail.rol_modulos where rol_id = retail.fn_mi_rol_id() and modulo = 'recibir';
select ${etiquetar(tanda(linea()), randomUUID(), ":'trujillo'")};`);
  esperar("sin Recibir mercadería no se etiqueta (42501)", !r.ok && /sin_modulo/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select ${etiquetar(tanda(linea()), randomUUID(), ":'taller'")};`);
  esperar("en el Taller no se etiqueta: no es una tienda", !r.ok && /no_es_tienda/.test(r.error), r.error ?? r.salida);
}

// --- Leer -------------------------------------------------------------------------------------------------------------------
{
  const token = randomUUID();
  const r = caso(`
select ${etiquetar(tanda(linea({ cantidad: "2" })), token)} as x \\gset
select concat_ws('|',
  (select count(*) from retail.fn_prendas_consignadas(:'lima') where tanda_id = '${token}'),
  (select count(*) from retail.fn_prendas_consignadas(:'lima', '${token}')),
  (select count(*) from retail.fn_consignantes() where sigla = 'BHKM'));
set local request.jwt.claim.sub = '${MICAELA}';
select concat_ws('|',
  (select count(*) from retail.fn_prendas_consignadas(:'lima')),
  (select count(*) from retail.fn_consignantes() where sigla = 'BHKM'));
delete from retail.rol_modulos where rol_id = retail.fn_mi_rol_id() and modulo = 'recibir';
select concat_ws('|', (select count(*) from retail.fn_prendas_consignadas(:'trujillo')), (select count(*) from retail.fn_consignantes()));`);
  const filas = r.ok ? r.salida.split("\n").filter(Boolean) : [];
  const [enTienda, deLaTanda, dueno] = (filas.at(-3) ?? "").split("|");
  const [ajenaLima, duenoMicaela] = (filas.at(-2) ?? "").split("|");
  const [sinModulo, sinModuloDuenos] = (filas.at(-1) ?? "").split("|");
  esperar("«En tienda» de la sede y las de una tanda traen lo guardado", r.ok && enTienda === "2" && deLaTanda === "2" && dueno === "1", r.error ?? r.salida);
  esperar("quien no opera la sede no ve sus prendas (lista vacía); con Recibir ve a los dueños", r.ok && ajenaLima === "0" && duenoMicaela === "1", r.error ?? r.salida);
  esperar("sin Recibir mercadería no se ve nada", r.ok && sinModulo === "0" && sinModuloDuenos === "0", r.error ?? r.salida);
}

// --- Candados de las tablas ---------------------------------------------------------------------------------------------------
{
  const r = caso(`select ${etiquetar(tanda(linea()))} as x \\gset
delete from retail.prendas_consignadas where id = ((:'x'::jsonb) -> 0 ->> 'id')::uuid;`);
  esperar("una prenda no se borra", !r.ok && /consignada_no_se_borra/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select ${etiquetar(tanda(linea()))} as x \\gset
update retail.prendas_consignadas_historia set evento = 'corregida' where prenda_id = ((:'x'::jsonb) -> 0 ->> 'id')::uuid;`);
  esperar("la historia no se edita", !r.ok && /historia_solo_agregar/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select ${etiquetar(tanda(linea()))} as x \\gset
delete from retail.prendas_consignadas_historia where prenda_id = ((:'x'::jsonb) -> 0 ->> 'id')::uuid;`);
  esperar("la historia no se borra", !r.ok && /historia_solo_agregar/.test(r.error), r.error ?? r.salida);
}
for (const [nombre, valores, candado] of [
  ["una vendida sin su línea de venta", "'BHKM-999001', 999001, 59.9, 'vendida'", /prendas_consignadas_vendida_con_linea/],
  ["un código mal escrito", "'bhkm 1', 999002, 59.9, 'en_tienda'", /prendas_consignadas_codigo_valido/],
  ["un precio en cero", "'BHKM-999003', 999003, 0, 'en_tienda'", /prendas_consignadas_precio_valido/],
  ["una perdida sin lo que se le reconoce al dueño", "'BHKM-999004', 999004, 59.9, 'perdida'", /prendas_consignadas_perdida_con_monto/],
]) {
  const r = caso(`insert into retail.prendas_consignadas (consignante_id, codigo, numero, precio, estado, ubicacion_id, categoria_id, talla_id, color_codigo, tanda_id, etiquetada_por)
values (:'bhkm', ${valores}, :'lima', :'cat', :'t1', :'color', gen_random_uuid(), :'yo');`);
  esperar(`la tabla no acepta ${nombre}`, !r.ok && candado.test(r.error), r.error ?? r.salida);
}

// --- Corregir -------------------------------------------------------------------------------------------------------------------
/** Etiqueta una prenda (59.90, talla t1) y la deja en `:'x'` (su id), dentro del mismo caso. */
const conUna = (cuerpo, sede = ":'lima'") => caso(`select ((${etiquetar(tanda(linea()), randomUUID(), sede)}) -> 0 ->> 'id') as x \\gset\n${cuerpo}`);
const corregir = ({ talla = ":'t2'", precio = "79.9", cat = ":'cat'", color = ":'color'" } = {}) =>
  `retail.corregir_prenda_consignada(:'x', ${cat}, ${talla}, ${color}, ${precio})`;
{
  const r = conUna(`select ${corregir()} as y \\gset
select concat_ws('|',
  (select precio from retail.prendas_consignadas where id = :'x'),
  (select talla_id = :'t2' from retail.prendas_consignadas where id = :'x'),
  (select count(*) from retail.prendas_consignadas_historia where prenda_id = :'x' and evento = 'corregida' and persona_id = :'yo'),
  (select (detalle -> 'antes' ->> 'precio')::numeric = 59.9 and (detalle -> 'despues' ->> 'precio')::numeric = 79.9
     from retail.prendas_consignadas_historia where prenda_id = :'x' and evento = 'corregida'),
  (:'y'::jsonb ->> 'precio')::numeric = 79.9 and (:'y'::jsonb ->> 'codigo') = (select codigo from retail.prendas_consignadas where id = :'x'));`);
  const [precio, talla, historia, antesDespues, devuelve] = ultima(r).split("|");
  esperar("corregir cambia la talla y el precio de la prenda", r.ok && precio === "79.90" && talla === "t", r.error ?? r.salida);
  esperar("la corrección queda en la historia con lo de antes y lo de después, firmada", r.ok && historia === "1" && antesDespues === "t", r.error ?? r.salida);
  esperar("corregir devuelve la prenda con su código de siempre y el precio nuevo", r.ok && devuelve === "t", r.error ?? r.salida);
}
{
  const r = conUna(`select ${corregir({ talla: ":'t1'", precio: "59.90" })} as y \\gset
select count(*) from retail.prendas_consignadas_historia where prenda_id = :'x' and evento = 'corregida';`);
  esperar("corregir sin cambiar nada no deja nada en la historia", r.ok && ultima(r) === "0", r.error ?? r.salida);
}
for (const [nombre, cambios, error] of [
  ["una talla que no es de la categoría", { talla: ":'ajena'" }, /talla_ajena/],
  ["un precio en cero", { precio: "0" }, /precio_fuera_de_rango/],
  ["un precio con tres decimales", { precio: "10.555" }, /precio_fuera_de_rango/],
  ["un color que no existe", { color: "'no-existe'" }, /color_no_existe/],
]) {
  const r = conUna(`select ${corregir(cambios)};`);
  esperar(`corregir rechaza ${nombre}`, !r.ok && error.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`set local request.jwt.claim.sub = '${MICAELA}';\nselect ${corregir()};`);
  esperar("quien no opera la sede no corrige sus prendas (42501)", !r.ok && /sede_ajena/.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`set local request.jwt.claim.sub = '${MICAELA}';
delete from retail.rol_modulos where rol_id = retail.fn_mi_rol_id() and modulo = 'recibir';
select ${corregir()};`, ":'trujillo'");
  esperar("sin Recibir mercadería no se corrige (42501)", !r.ok && /sin_modulo/.test(r.error), r.error ?? r.salida);
}
{
  const r = caso(`select retail.corregir_prenda_consignada(gen_random_uuid(), :'cat', :'t1', :'color', 59.9);`);
  esperar("corregir una prenda que no existe", !r.ok && /prenda_no_existe/.test(r.error), r.error ?? r.salida);
}

// --- Anular ---------------------------------------------------------------------------------------------------------------------
{
  const r = conUna(`select retail.anular_prenda_consignada(:'x', '  Etiqueta de más  ') as y \\gset
select concat_ws('|',
  (select estado from retail.prendas_consignadas where id = :'x'),
  (select detalle ->> 'motivo' from retail.prendas_consignadas_historia where prenda_id = :'x' and evento = 'anulada' and persona_id = :'yo'),
  (select count(*) from retail.fn_prendas_consignadas(:'lima') where id = :'x'),
  (select count(*) from retail.fn_prendas_consignadas(:'lima', (select tanda_id from retail.prendas_consignadas where id = :'x')) where id = :'x'),
  :'y'::jsonb ->> 'estado');`);
  const [estado, motivo, enTienda, enSuTanda, devuelve] = ultima(r).split("|");
  esperar("anular deja la prenda anulada, con su motivo en la historia (sin los blancos de más)", r.ok && estado === "anulada" && motivo === "Etiqueta de más", r.error ?? r.salida);
  esperar("una anulada sale de «En tienda» pero sigue en su tanda", r.ok && enTienda === "0" && enSuTanda === "1" && devuelve === "anulada", r.error ?? r.salida);
}
{
  const r = conUna(`select retail.anular_prenda_consignada(:'x', '   ');`);
  esperar("anular sin motivo se rechaza", !r.ok && /motivo_requerido/.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`select retail.anular_prenda_consignada(:'x', repeat('a', 201));`);
  esperar("un motivo de más de 200 letras se rechaza", !r.ok && /motivo_largo/.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`select retail.anular_prenda_consignada(:'x', 'Etiqueta de más') as y \\gset
select retail.anular_prenda_consignada(:'x', 'Otra vez');`);
  esperar("una anulada no se anula otra vez", !r.ok && /no_en_tienda/.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`select retail.anular_prenda_consignada(:'x', 'Etiqueta de más') as y \\gset
select ${corregir()};`);
  esperar("una anulada no se corrige", !r.ok && /no_en_tienda/.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`set local request.jwt.claim.sub = '${MICAELA}';
select retail.anular_prenda_consignada(:'x', 'Etiqueta de más') ->> 'estado';`, ":'trujillo'");
  esperar("el mismo día, la integrante que etiqueta anula su etiqueta", r.ok && ultima(r) === "anulada", r.error ?? r.salida);
}
{
  const r = conUna(`update retail.prendas_consignadas set etiquetada_en = now() - interval '2 days' where id = :'x';
set local request.jwt.claim.sub = '${MICAELA}';
select retail.anular_prenda_consignada(:'x', 'Etiqueta de más');`, ":'trujillo'");
  esperar("una etiqueta de otro día no la anula una integrante (solo el líder)", !r.ok && /anular_solo_lider/.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`update retail.prendas_consignadas set etiquetada_en = now() - interval '2 days' where id = :'x';
select retail.anular_prenda_consignada(:'x', 'Etiqueta de más') ->> 'estado';`, ":'trujillo'");
  esperar("una etiqueta de otro día la anula el líder", r.ok && ultima(r) === "anulada", r.error ?? r.salida);
}
{
  const r = conUna(`set local request.jwt.claim.sub = '${MICAELA}';\nselect retail.anular_prenda_consignada(:'x', 'Etiqueta de más');`);
  esperar("quien no opera la sede no anula sus prendas (42501)", !r.ok && /sede_ajena/.test(r.error), r.error ?? r.salida);
}

// --- La cola del almacén -----------------------------------------------------------------------------------------------------------
/** Lo que ya estaba en la cola de la base local (un ensayo en el navegador) queda impreso dentro del caso: no se cruza con lo que se prueba. */
const colaLimpia = `update retail.impresiones_etiquetas set estado = 'impresa', impresa_en = now(), tomada_en = coalesce(tomada_en, now()) where estado <> 'impresa';`;
{
  const token = randomUUID();
  const r = caso(`${colaLimpia}
select ${etiquetar(tanda(linea({ cantidad: "2" })))} as x \\gset
select array_agg((e ->> 'id')::uuid order by (e ->> 'numero')::int)::text as ids from jsonb_array_elements(:'x'::jsonb) e \\gset
select retail.pedir_etiquetas_consignacion(:'lima', :'ids'::uuid[], '${token}') as p1 \\gset
select retail.pedir_etiquetas_consignacion(:'lima', :'ids'::uuid[], '${token}') as p2 \\gset
select * from retail.tomar_etiquetas(:'lima', 'Almacén de prueba') \\gset t_
select concat_ws('|',
  :'p1' = :'p2',
  (select count(*) from retail.impresiones_etiquetas where token_cliente = '${token}'),
  (select total from retail.impresiones_etiquetas where id = :'p1'),
  :'t_impresion_id' = :'p1', :'t_tipo',
  jsonb_array_length(:'t_consignadas'::jsonb),
  (select count(*) from retail.fn_etiquetas_consignadas(:'lima', :'ids'::uuid[])));`);
  const [mismo, filas, total, tomo, tipo, enLaTanda, etiquetas] = ultima(r).split("|");
  esperar("pedir dos veces con el mismo token deja una sola tanda de consignación", r.ok && mismo === "t" && filas === "1" && total === "2", r.error ?? r.salida);
  esperar("la estación la toma con su tipo y sus prendas", r.ok && tomo === "t" && tipo === "consignacion" && enLaTanda === "2", r.error ?? r.salida);
  esperar("y lee sus dos etiquetas", r.ok && etiquetas === "2", r.error ?? r.salida);
}
{
  const r = caso(`${colaLimpia}
select retail.pedir_etiquetas(:'lima', jsonb_build_object((select id from retail.variantes order by id limit 1), 1), false, false, gen_random_uuid()) as p \\gset
select concat_ws('|', t.tipo, t.consignadas is null) from retail.tomar_etiquetas(:'lima', 'Almacén de prueba') t;`);
  esperar("una tanda de etiquetas de CAYLA sigue saliendo igual (sin prendas en consignación)", r.ok && ultima(r) === "etiquetas|t", r.error ?? r.salida);
}
/** Etiqueta una prenda en `sede` y la deja en `:'y'`. */
const unaEn = (sede = ":'lima'") => `select ((${etiquetar(tanda(linea()), randomUUID(), sede)}) -> 0 ->> 'id') as y \\gset`;
for (const [nombre, preparar, prendas, error] of [
  ["una lista vacía", "", "'{}'::uuid[]", /sin_etiquetas/],
  ["más de 500 etiquetas", "", "(select array_agg(gen_random_uuid()) from generate_series(1, 501))", /demasiadas_etiquetas/],
  ["una prenda dos veces", unaEn(), "array[:'y', :'y']::uuid[]", /prenda_repetida/],
  ["una prenda que no existe", "", "array[gen_random_uuid()]", /prenda_no_esta/],
  ["una prenda de otra tienda", unaEn(":'trujillo'"), "array[:'y']::uuid[]", /prenda_no_esta/],
  ["una prenda anulada", `${unaEn()}\nselect retail.anular_prenda_consignada(:'y', 'Etiqueta de más') as z \\gset`, "array[:'y']::uuid[]", /prenda_no_esta/],
]) {
  const r = caso(`${preparar}\nselect retail.pedir_etiquetas_consignacion(:'lima', ${prendas}, gen_random_uuid());`);
  esperar(`la cola rechaza ${nombre}`, !r.ok && error.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`set local request.jwt.claim.sub = '${MICAELA}';\nselect retail.pedir_etiquetas_consignacion(:'lima', array[:'x']::uuid[], gen_random_uuid());`);
  esperar("quien no opera la sede no pide sus etiquetas (42501)", !r.ok && /sede_ajena/.test(r.error), r.error ?? r.salida);
}
{
  const r = conUna(`set local request.jwt.claim.sub = '${MICAELA}';
delete from retail.rol_modulos where rol_id = retail.fn_mi_rol_id() and modulo = 'recibir';
select concat_ws('|', (select count(*) from retail.fn_etiquetas_consignadas(:'trujillo', array[:'x']::uuid[])), (select count(*) from retail.fn_etiquetas_consignadas(:'lima', array[:'x']::uuid[])));`, ":'trujillo'");
  esperar("la estación de la sede lee las etiquetas sin pedir Recibir; de otra sede, nada", r.ok && ultima(r) === "1|0", r.error ?? r.salida);
}
{
  const r = caso(`insert into retail.impresiones_etiquetas (ubicacion_id, token_cliente, tipo, total) values (:'lima', gen_random_uuid(), 'consignacion', 1);`);
  esperar("la cola no acepta una tanda de consignación sin sus prendas", !r.ok && /impresiones_etiquetas_consignadas_lista/.test(r.error), r.error ?? r.salida);
}

// --- Dos sesiones a la vez ----------------------------------------------------------------------------------------------------
/** Borra el dueño de prueba y lo suyo. Con la cuenta de administración y sin disparadores: es la limpieza de esta prueba, nada más. */
const limpiarPrueba = () =>
  correr(
    `set session_replication_role = replica;
delete from retail.prendas_consignadas_historia where prenda_id in (select p.id from retail.prendas_consignadas p join retail.consignantes c on c.id = p.consignante_id where c.sigla = '${SIGLA_PRUEBA}');
delete from retail.prendas_consignadas where consignante_id in (select id from retail.consignantes where sigla = '${SIGLA_PRUEBA}');
delete from retail.consignantes where sigla = '${SIGLA_PRUEBA}';`,
    "supabase_admin",
  );

/** Una sesión de verdad que etiqueta y se queda con el dueño tomado 1 s antes de confirmar. Devuelve los códigos que recibió. */
const sesion = (sede, dueno, prendas, token) =>
  new Promise((listo) => {
    const p = spawn("docker", ARGS);
    let salida = "";
    p.stdout.on("data", (d) => (salida += d));
    p.stderr.on("data", (d) => (salida += d));
    p.on("close", () => listo(salida.trim()));
    p.stdin.end(`begin;
set local request.jwt.claim.sub = '${FELIPE}';
select 'codigos:' || string_agg(e ->> 'codigo', ',' order by (e ->> 'numero')::int)
  from jsonb_array_elements(retail.etiquetar_prendas_consignadas('${sede}', '${dueno}', '${prendas}'::jsonb, '${token}')) e;
select pg_sleep(1);
commit;`);
  });
const codigosDe = (s) => s.split("\n").find((l) => l.startsWith("codigos:"))?.slice("codigos:".length) ?? null;

/** Los casos de dos sesiones necesitan las funciones confirmadas en la base. Si ya están (la base local las tiene; el CI aplicó todas las
 *  migraciones), no se vuelve a pegar el archivo: devolvería a esta versión lo que una migración posterior haya cambiado. */
function aplicarSiFalta() {
  const falta = psql("select to_regclass('retail.prendas_consignadas') is null;");
  return falta.ok && falta.salida === "t" ? psql(MIGRACION) : falta;
}

const ETIQUETAR = "retail.etiquetar_prendas_consignadas(uuid, uuid, jsonb, uuid)";
const huellaDeEtiquetar = () => psql(`select md5(prosrc) from pg_proc where oid = '${ETIQUETAR}'::regprocedure;`);

async function aLaVez(mismoToken) {
  const datos = psql(`select concat_ws(E'\\t',
  (select id from retail.ubicaciones where nombre = 'Tienda Lima'),
  (select id from retail.consignantes where sigla = '${SIGLA_PRUEBA}'),
  (select ct.categoria_id || ',' || ct.talla_id from retail.categoria_tallas ct join retail.categorias c on c.id = ct.categoria_id and c.activo
     join retail.tallas t on t.id = ct.talla_id and t.activo and t.estado = 'aprobado' order by c.nombre, t.valor limit 1),
  (select codigo from retail.colores where activo order by orden, codigo limit 1));`);
  const [sede, dueno, catTalla, color] = (datos.ok ? datos.salida : "").split("\t");
  const [cat, talla] = (catTalla ?? "").split(",");
  const prendas = JSON.stringify([{ categoria_id: cat, talla_id: talla, color_codigo: color, precio: 49.9, cantidad: 5 }]);
  const token = randomUUID();
  const [a, b] = await Promise.all([sesion(sede, dueno, prendas, token), sesion(sede, dueno, prendas, mismoToken ? token : randomUUID())]);
  const cuenta = psql(`select concat_ws('|', count(*), count(distinct numero), min(numero), max(numero)) from retail.prendas_consignadas where consignante_id = '${dueno}';`);
  return { a, b, cuenta: cuenta.ok ? cuenta.salida : cuenta.error };
}

{
  const aplicada = aplicarSiFalta();
  const prep = aplicada.ok ? (limpiarPrueba(), psql(`insert into retail.consignantes (nombre, sigla) values ('Prueba de dos sesiones', '${SIGLA_PRUEBA}');`)) : aplicada;
  if (!prep.ok) {
    console.log(`- dos sesiones a la vez: omitido (${prep.error?.split("\n")[0] ?? "no se pudo preparar"})`);
  } else {
    const r1 = await aLaVez(false);
    const ca = codigosDe(r1.a);
    const cb = codigosDe(r1.b);
    esperar(
      "dos tandas a la vez (dos sesiones): 10 prendas, números del 1 al 10 sin repetir ni saltar",
      r1.cuenta === "10|10|1|10" && ca && cb && new Set([...ca.split(","), ...cb.split(",")]).size === 10,
      `A: ${r1.a}\nB: ${r1.b}\ncuenta: ${r1.cuenta}`,
    );

    limpiarPrueba();
    psql(`insert into retail.consignantes (nombre, sigla) values ('Prueba de dos sesiones', '${SIGLA_PRUEBA}');`);
    const r2 = await aLaVez(true);
    esperar(
      "el mismo toque a la vez (dos sesiones, el mismo token): una sola tanda, y las dos reciben los mismos códigos",
      r2.cuenta === "5|5|1|5" && codigosDe(r2.a) && codigosDe(r2.a) === codigosDe(r2.b),
      `A: ${r2.a}\nB: ${r2.b}\ncuenta: ${r2.cuenta}`,
    );

    // CONTROL: la función que hay en la base, sin el `for update` del dueño. Dos tandas a la vez leen el mismo número y la segunda choca.
    const actual = psql(`select pg_get_functiondef('${ETIQUETAR}'::regprocedure);`);
    const antes = huellaDeEtiquetar();
    const sinCandado = actual.ok ? actual.salida.replace(/\n\s+for update;\n(\s+if v_sigla is null)/, ";\n$1") : "";
    if (!actual.ok || !antes.ok || sinCandado === actual.salida) {
      esperar("CONTROL: la función de la base tiene el `for update` que la prueba quita", false, actual.error ?? antes.error ?? "no encontré el texto a reemplazar");
    } else {
      limpiarPrueba();
      psql(`${sinCandado};`);
      psql(`insert into retail.consignantes (nombre, sigla) values ('Prueba de dos sesiones', '${SIGLA_PRUEBA}');`);
      const r3 = await aLaVez(false);
      const choco = !codigosDe(r3.a) || !codigosDe(r3.b);
      esperar("CONTROL: sin el `for update` del dueño, dos tandas a la vez chocan (la prueba muerde)", choco, `A: ${r3.a}\nB: ${r3.b}\ncuenta: ${r3.cuenta}`);
      // Vuelve la función que había, tal cual (no la del archivo).
      const devuelta = psql(`${actual.salida};`);
      const despues = huellaDeEtiquetar();
      esperar("la función que había vuelve tal cual después del control (misma huella)", devuelta.ok && despues.ok && despues.salida === antes.salida, devuelta.error ?? `antes ${antes.salida}, después ${despues.salida ?? despues.error}`);
    }
    limpiarPrueba();
  }
}

console.log(`\n${total - fallas}/${total} casos en verde`);
process.exit(fallas ? 1 : 0);
