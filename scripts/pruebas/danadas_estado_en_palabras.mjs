#!/usr/bin/env node
/**
 * Prueba de `20261205145000_danadas_estado_en_palabras.sql` (ADR-0640, actualización del 2026-12-05) — Dañadas: el desenlace de
 * una prenda se dice en palabras en UN solo lugar de la base.
 *
 * EL PROBLEMA. «Se arregló» y «Devolver al proveedor» rechazan una dañada que otra persona ya resolvió con «Esta prenda ya se
 * resolvió como «…»», y cada una traducía el estado con su propio `case`. A ninguna le llegó 'no_estaba_danada' (ADR-0640): si
 * perdían la carrera contra «No estaba dañada», la pantalla mostraba «no_estaba_danada».
 *
 * QUÉ CUBRE
 *   E1 forma: UNA `fn_estado_danada_en_palabras(p_estado text)`, inmutable, que solo ejecutan las funciones de la base (anon y
 *      authenticated no); da palabras a CADA desenlace que acepta la regla viva `prendas_danadas_estado_check` (sin «_» y
 *      distintas del código). Un desenlace nuevo sin sus palabras la pone en rojo, venga de la migración que venga.
 *   E2 una sola traducción: toda función de `retail` que dice «ya se resolvió como «%»» la usa y no trae su propio `case`.
 *      `resolver_prenda_danada` y `liquidar_prenda_danada` no entran: dicen el estado crudo («…como se_boto») y lo traduce la
 *      pantalla (`textoErrorDeResolucion`, en `lib/danadas-reglas.ts` de la web). Esta prueba no abre ningún archivo de la
 *      web: por eso ese camino no se escribe entero aquí, o `scripts/ci/pruebas-web.mjs` la contaría entre las que lo hacen.
 *   E3 la carrera: la dañada se cerró con «No estaba dañada» y llegan tarde «Se arregló» y «Devolver al proveedor»: cada rechazo
 *      dice «No estaba dañada», con su pista de siempre, y nunca el código. Con un desenlace de antes («Se botó») dicen lo mismo
 *      que decían.
 *   E4 la migración pegada dos veces deja lo mismo; no crea políticas ni quita disparadores (ADR-0195) ni lleva un
 *      `select … into` entre comillas (ADR-0288).
 *
 * CÓMO. Igual que `danadas_corregir.mjs`: cada caso en su transacción con ROLLBACK (nunca se commitea nada), sesión simulada con
 * `request.jwt.claim.sub`. La prenda es NUEVA en cada caso. La carrera con dos personas de verdad (dos sesiones, COMMIT) no cabe
 * aquí: el candado (`for update`) ya lo prueba `danadas_concurrencia.mjs`; aquí se prueba lo que dice quien llega segundo.
 *
 * USO
 *   pnpm pruebas:danadas-estado-en-palabras    → con las migraciones ya aplicadas en el Postgres local
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const MIGRACION = "20261205145000_danadas_estado_en_palabras.sql";
const TEXTO_MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", MIGRACION), "utf8");
const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }
  );
}
function correr(sql) {
  try {
    return { ok: true, lineas: psql(`${PRELUDIO}\n${sql}\nrollback;\n`).trim().split("\n") };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

/** Envuelve una llamada para que devuelva {ok, res} o {ok:false, estado, hint, msg} en vez de abortar la transacción. */
const envolver = (nombre, firma, llamada) => `create function pg_temp.${nombre}(${firma}) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return jsonb_build_object('ok', true, 'res', ${llamada});
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('ok', false, 'estado', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end;
$f$;`;

const PRELUDIO = `
begin;
${envolver("reportar", "p_v uuid, p_token uuid", "retail.reportar_danada((select id from retail.ubicaciones where nombre = 'Tienda Trujillo'), p_v, 1, 'almacen', null, p_token, 'mancha')")}
${envolver("sin_dano", "p_id uuid, p_token uuid", "retail.devolver_danada_sin_dano(p_id, null, p_token)")}
${envolver("arreglar", "p_id uuid, p_token uuid", "retail.arreglar_prenda_danada(p_id, 'Se le quitó la mancha', p_token)")}
${envolver("devolver", "p_id uuid, p_token uuid", "retail.devolver_danada_al_proveedor(p_id, null, p_token)")}
${envolver("botar", "p_id uuid", "retail.resolver_prenda_danada(p_id, 'se_boto', 'prueba')")}
create function pg_temp.intento(p_sql text) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  execute p_sql;
  return jsonb_build_object('ok', true);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('ok', false, 'estado', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end;
$f$;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
set local request.jwt.claim.sub = '${FELIPE}';
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', x.nombre, x.tipo from (values ('Piso de venta', 'piso_venta'), ('Almacén de tienda', 'almacen_tienda'), ('Cuarentena', 'cuarentena')) x(nombre, tipo)
  where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = :'tru' and s.tipo = x.tipo);
select id as alm from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'almacen_tienda' \\gset
insert into retail.productos (referencia, marca_id, proveedor_id)
  select 'Vestido Palabras Prueba', marca_id, proveedor_id from retail.productos order by created_at limit 1 returning id as prod \\gset
select codigo as color from retail.colores order by codigo limit 1 \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, sku, precio)
  select :'prod', t.id, :'color', 'PALABRAS-PRUEBA-1', 99 from retail.tallas t order by valor, id limit 1 returning id as v \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'v', :'tru', :'alm', 'entrada', 1, 'prueba palabras: colchón') returning id as m0 \\gset
select retail.fn_aplicar_movimiento(:'m0') as _colchon \\gset
select gen_random_uuid() as tok1 \\gset
select gen_random_uuid() as tok2 \\gset
select gen_random_uuid() as tok3 \\gset
select gen_random_uuid() as tok4 \\gset
`;

const COMO_API = "set local role authenticated;\n";
const COMO_POSTGRES = "reset role;\n";
const sesion = (auth) => `reset role;
set local request.jwt.claim.sub = '${auth}';
set local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';
select set_config('request.headers', '{}', true) as _h \\gset
`;
/** Reporta la prenda desde el almacén como el líder y guarda el id en :did. */
const REPORTE = `${sesion(FELIPE)}${COMO_API}select pg_temp.reportar(:'v', :'tok1') as rep \\gset
${COMO_POSTGRES}select (:'rep')::jsonb -> 'res' ->> 'id' as did \\gset
`;
/** La huella de las tres piezas que la migración deja: la traducción y las dos funciones que la usan. */
const HUELLAS = `select string_agg(md5(pg_get_functiondef(p.oid)), ',' order by p.proname) from pg_proc p
  where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_estado_danada_en_palabras', 'arreglar_prenda_danada', 'devolver_danada_al_proveedor')`;

let fallos = 0;
let total = 0;
function esperar(nombre, ok, detalle = "") {
  total++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (detalle) console.log(`    ${String(detalle).slice(0, 2000).replace(/\n/g, "\n    ")}`);
  }
}
function caso(nombre, sql, verificar) {
  const r = correr(sql);
  if (!r.ok) return esperar(nombre, false, r.mensaje);
  let ok = false;
  try {
    ok = typeof verificar === "string" ? r.lineas[r.lineas.length - 1] === verificar : !!verificar(r.lineas);
  } catch {
    ok = false;
  }
  esperar(nombre, ok, typeof verificar === "string" ? `esperaba «${verificar}», salió:\n${r.lineas.join("\n")}` : r.lineas.join("\n"));
}
/** El rechazo de quien llegó tarde: P0001, su pista de siempre y exactamente el aviso de la casa con las palabras dadas. */
const yaResuelta = (linea, hint, palabras) => {
  const j = JSON.parse(linea);
  return j.ok === false && j.estado === "P0001" && j.hint === hint && j.msg === `Esta prenda ya se resolvió como «${palabras}». Recarga la pantalla.`;
};

// E1 · Forma
caso(
  "E1 · una sola versión, inmutable, con el search_path de la casa; solo la ejecutan las funciones de la base (anon y authenticated no)",
  `select string_agg(concat_ws(',', pg_get_function_identity_arguments(p.oid), p.provolatile, has_function_privilege('anon', p.oid, 'execute'),
                    has_function_privilege('authenticated', p.oid, 'execute'), coalesce(p.proconfig::text like '%search_path=retail, public, extensions%', false)), ';')
     from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'fn_estado_danada_en_palabras';`,
  "p_estado text,i,f,f,t"
);
caso(
  "E1 · cada desenlace que acepta la regla viva de la base tiene sus palabras (ninguno se devuelve crudo)",
  `with regla as (
  select pg_get_constraintdef(c.oid) as def from pg_constraint c
   where c.conrelid = 'retail.prendas_danadas'::regclass and c.conname = 'prendas_danadas_estado_check'
), estados as (
  select (regexp_matches(def, '''([a-z_]+)''', 'g'))[1] as estado from regla
)
select count(*) || '|' || coalesce(string_agg(estado, ',' order by estado) filter (where
         retail.fn_estado_danada_en_palabras(estado) is null or retail.fn_estado_danada_en_palabras(estado) = estado
         or position('_' in retail.fn_estado_danada_en_palabras(estado)) > 0), 'ninguno')
  from estados where estado <> 'en_cuarentena';`,
  (l) => {
    const [cuantos, crudos] = l[l.length - 1].split("|");
    // Seis desenlaces hoy (ADR-0640 sumó no_estaba_danada); uno nuevo entra solo y también tiene que traer sus palabras.
    return Number(cuantos) >= 6 && crudos === "ninguno";
  }
);
caso(
  "E1 · las palabras son las de la pantalla y las de siempre",
  `select string_agg(e || '=' || retail.fn_estado_danada_en_palabras(e), ';' order by e)
     from unnest(array['se_arreglo', 'no_estaba_danada', 'liquidada', 'se_boto', 'donada', 'devuelta_proveedor']) e;`,
  "devuelta_proveedor=Devuelta al proveedor;donada=Donada;liquidada=Liquidada;no_estaba_danada=No estaba dañada;se_arreglo=Se arregló;se_boto=Se botó"
);

// E2 · Una sola traducción
caso(
  "E2 · toda función que dice «ya se resolvió como «%»» usa la traducción de la base y no trae su propio case",
  `select count(*) || '|' || coalesce(string_agg(p.proname, ',' order by p.proname) filter (where
         position('fn_estado_danada_en_palabras(' in p.prosrc) = 0 or p.prosrc ~ $re$when\\s+'se_arreglo'\\s+then$re$), 'ninguna')
     from pg_proc p
    where p.pronamespace = 'retail'::regnamespace and position('ya se resolvió como «%»' in p.prosrc) > 0;`,
  (l) => {
    const [cuantas, propias] = l[l.length - 1].split("|");
    // Hoy «Se arregló» y «Devolver al proveedor»; «Devolver al Taller» (rama business-units) se sumará y entra sola.
    return Number(cuantas) >= 2 && propias === "ninguna";
  }
);

// E3 · La carrera: quien llega tarde dice el desenlace en palabras
caso(
  "E3 · cerrada con «No estaba dañada», «Se arregló» que llega tarde dice «No estaba dañada» y nunca el código",
  `${REPORTE}${sesion(FELIPE)}${COMO_API}select pg_temp.sin_dano(:'did', :'tok4') ->> 'ok';
select pg_temp.arreglar(:'did', :'tok2');`,
  (l) => l[l.length - 2] === "true" && yaResuelta(l[l.length - 1], "arreglo_ya_resuelta", "No estaba dañada") && !l[l.length - 1].includes("no_estaba_danada")
);
caso(
  "E3 · cerrada con «No estaba dañada», «Devolver al proveedor» que llega tarde dice «No estaba dañada» y nunca el código",
  `${REPORTE}${sesion(FELIPE)}${COMO_API}select pg_temp.sin_dano(:'did', :'tok4') ->> 'ok';
select pg_temp.devolver(:'did', :'tok3');`,
  (l) => l[l.length - 2] === "true" && yaResuelta(l[l.length - 1], "danada_devolver_ya_resuelta", "No estaba dañada") && !l[l.length - 1].includes("no_estaba_danada")
);
caso(
  "E3 · con un desenlace de antes («Se botó»), los dos avisos dicen lo mismo que decían",
  `${REPORTE}${sesion(FELIPE)}${COMO_API}select pg_temp.botar(:'did') ->> 'ok';
select pg_temp.arreglar(:'did', :'tok2');
select pg_temp.devolver(:'did', :'tok3');`,
  (l) => l[l.length - 3] === "true" && yaResuelta(l[l.length - 2], "arreglo_ya_resuelta", "Se botó") && yaResuelta(l[l.length - 1], "danada_devolver_ya_resuelta", "Se botó")
);

// E4 · La migración
caso(
  "E4 · pegada dos veces sobre la base de hoy deja lo mismo",
  `select (${HUELLAS}) as antes \\gset
select pg_temp.intento(${"$"}m$${TEXTO_MIGRACION}${"$"}m$) as p1 \\gset
select pg_temp.intento(${"$"}m$${TEXTO_MIGRACION}${"$"}m$) as p2 \\gset
select coalesce((:'p1')::jsonb ->> 'msg', '-') || ' / ' || coalesce((:'p2')::jsonb ->> 'msg', '-');
select concat_ws(',', (:'p1')::jsonb ->> 'ok', (:'p2')::jsonb ->> 'ok', (${HUELLAS}) = :'antes');`,
  "true,true,t"
);
{
  const sinComentarios = TEXTO_MIGRACION.replace(/--[^\n]*/g, "");
  esperar(
    "E4 · no crea políticas ni quita disparadores (ADR-0195) ni deja un select … into entre comillas (ADR-0288)",
    !/\bdrop\s+trigger\b|\b(create|drop)\s+policy\b/i.test(sinComentarios) && !/'[^'\n]*\bselect\b[^'\n]*\binto\b[^'\n]*'/i.test(sinComentarios)
  );
}

console.log(`\n${total - fallos}/${total} casos en verde`);
process.exit(fallos ? 1 : 0);
