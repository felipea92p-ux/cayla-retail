#!/usr/bin/env node
/**
 * La firma barata de campañas (`20261223013000_campanas_firma_barata.sql`, ADR-0758) contra el Postgres local.
 *
 * QUÉ PRUEBA. `retail.campanas_firma(tienda)` dejó de ser el md5 de la lista de campañas y pasó a ser una llave (versión del catálogo,
 * versión de campañas, día de Lima y firma de las funciones). El ERP la sondea para saber si tiene que releer. Si la llave no cambiara
 * con algo que cambia la lista, una caja abierta se quedaría con un descuento viejo hasta recargar. Por eso:
 *   1. PROPIEDAD, escenario por escenario: si la firma de ANTES cambia (el md5 de `campanas_vigentes`, guardado aquí con otro nombre), la
 *      llave cambia. Lo mismo para las tres listas que la llave también cubre: `ofertas_de_grupo_vigentes`, `ofertas_de_monto_vigentes` y
 *      `fn_precios_en_sede`. Los escenarios tocan cada tabla del árbol, las sedes de una campaña, las prendas que entran o salen, el
 *      cruce de día (una campaña que empieza mañana, una que ya terminó, una oferta de un solo día de la semana) y el reemplazo de una
 *      de las funciones que arman las listas.
 *   2. SIN CAMBIOS, NO CAMBIA: la misma llave dos veces seguidas, y después de escribir en una tabla que no alimenta las campañas.
 *   3. COBERTURA (el candado contra el olvido): recorre en la base las funciones que arman las cuatro listas y falla si alguna lee una
 *      tabla sin disparador de contador, si alguna falta en la firma de funciones de la llave, si el tiempo entra al árbol por otro lado
 *      que `fn_hoy_lima()`, o si una tabla de campañas gana una columna de hora.
 *   4. Los disparadores son por sentencia, están encendidos y ninguno cuelga de una tabla caliente (`stock`, `ventas`, `movimientos`…).
 *   5. Permisos: la llama `authenticated` y no `anon`; nadie de afuera lee ni escribe el contador.
 *   6. La migración se puede pegar dos veces, no pisa una `campanas_firma` que alguien cambió después, y aborta nombrando la tabla si
 *      en esa base una de las dieciocho no sube su contador (el disparador apagado, o uno que solo mira las altas).
 *   7. CONTROLES (mutantes): una llave sin el contador de campañas, sin el día, sin la versión del catálogo, y un disparador apagado.
 *      Cada uno tiene que hacer fallar su escenario: una prueba que no mata a ningún mutante no está probando nada.
 *
 * CÓMO. Todo en transacciones que terminan en ROLLBACK. Los escenarios corren en UNA transacción, cada uno entre un `savepoint` y su
 * `rollback to savepoint`, sobre un mundo propio que se arma adentro (dos familias, tres categorías, cuatro prendas, cuatro etiquetas y
 * cuatro ofertas): no depende de qué prendas traiga la base. Las fechas son relativas a hoy; el cruce de día se simula con un ajuste
 * de sesión (`set local prueba.dias`), sin escribir en ninguna tabla.
 *
 * EL ORÁCULO. La firma de antes es el md5 de `campanas_vigentes(tienda)`, que resuelve TODAS las prendas de la tienda (2,4 s con un año
 * de datos). Aquí se calcula igual pero sobre las prendas del mundo de la prueba (`fn_campanas_en_sede` las recibe en su tercer
 * argumento): si esa parte de la lista cambia, la lista entera cambió. En dos escenarios se calcula además la entera, para comprobar
 * que las dos se mueven juntas.
 *
 * DA POR SENTADO: `Tienda Trujillo` y `Tienda Lima`, Felipe (líder) del seed, dos tallas y una empresa aliada.
 *
 * USO
 *   node scripts/pruebas/campanas_firma_barata.mjs                    → contra la base `postgres` del stack local
 *   node scripts/pruebas/campanas_firma_barata.mjs --base cayla_x     → contra otra base del mismo contenedor
 *   … --contenedor supabase_db_<mi-pila>
 *   … --medir    → no prueba: mide la firma de antes y la llave de ahora con un Aniversario armado sobre las prendas de esa base
 *                  (ms y bloques, mediana de 3 corridas), dentro de una transacción con ROLLBACK
 *   … --solo "cruce de día"   → solo los escenarios cuyo nombre contiene ese texto
 *
 * CUÁNTO TARDA. Con el seed, segundos. Con un año de datos (24 mil prendas) unos minutos: la firma de antes tarda 3 s cada vez, que es
 * justo lo que esta migración quita.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const arg = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const CONTENEDOR = arg("--contenedor") ?? "supabase_db_cayla-retail";
const BASE = arg("--base") ?? "postgres";
const MEDIR = process.argv.includes("--medir");
const SOLO = arg("--solo"); // corre solo los escenarios cuyo nombre contiene ese texto (para iterar: con un año de datos cada uno tarda segundos)
const MIGRACION = "supabase/migrations/20261223013000_campanas_firma_barata.sql";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder del seed

// Ninguna sentencia de la prueba pasa de 2 minutos: una consulta que se cuelga no deja tomada la base que comparten las demás pruebas.
const TOPE = "set statement_timeout = '120s';\n";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: TOPE + sql, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}
// No lanza: un escenario que DEBE fallar no es un error del script, es lo que se está probando.
function correr(sql) {
  try {
    return { ok: true, salida: psql(sql).trim() };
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
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 10).join("\n    ")}`);
  }
}

if (!correr("select 1;").ok) {
  console.error(`No hay Postgres local en el contenedor ${CONTENEDOR} (base ${BASE}). Levántalo con: npx supabase start`);
  process.exit(2);
}

const TEXTO_MIGRACION = readFileSync(MIGRACION, "utf8");
const YA_ESTA = correr("select to_regclass('retail.campanas_version') is not null;").salida === "t";
const MIGRAR = YA_ESTA ? "" : TEXTO_MIGRACION;

// ---------------------------------------------------------------------------------------------------------------------------------
// El mundo de la prueba y los oráculos. Todo dentro de la transacción.
const PRELUDIO = `
begin;
${MIGRAR}
set local search_path = retail, public, extensions;
select set_config('request.jwt.claim.sub', '${FELIPE}', true) as _s \\gset
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) as _c \\gset
-- El día se corre sin escribir en ninguna tabla ni tocar una función a mitad de la prueba: \`set local prueba.dias = '1'\`.
create or replace function retail.fn_hoy_lima() returns date language sql stable as $f$
  select (now() at time zone 'America/Lima')::date + coalesce(nullif(current_setting('prueba.dias', true), ''), '0')::int $f$;
-- La firma de ANTES (el cuerpo de 20261030223000), guardada con otro nombre: el oráculo entero.
create function pg_temp.firma_entera(p uuid) returns text language sql stable as $f$
  select md5(coalesce(string_agg(c.variante_id::text || ':' || c.etiqueta_id::text || ':' || trim_scale(c.descuento_pct)::text, ','
                                 order by c.variante_id), ''))
    from retail.campanas_vigentes(p) c $f$;
-- La misma firma sobre las prendas del mundo de la prueba: la misma lista de campanas_vigentes (una fila por prenda, la de mayor %),
-- pedida solo para esas prendas. Si esta parte cambia, la entera cambió.
create function pg_temp.firma_de_antes(p uuid) returns text language sql stable as $f$
  select md5(coalesce(string_agg(c.variante_id::text || ':' || c.etiqueta_id::text || ':' || trim_scale(c.descuento_pct)::text, ','
                                 order by c.variante_id), ''))
    from (select distinct on (x.variante_id) x.variante_id, x.etiqueta_id, x.descuento_pct
            from retail.fn_campanas_en_sede(retail.fn_hoy_lima(), 0,
                   (select array_agg(v.id) from retail.variantes v join retail.productos pr on pr.id = v.producto_id where pr.referencia like 'ZZ firma prenda %'), p) x
           order by x.variante_id, x.descuento_pct desc, x.etiqueta_nombre, x.etiqueta_id) c $f$;
-- Las otras tres listas que la caja relee: una huella de cada una, entera.
create function pg_temp.huella_grupo(p uuid) returns text language sql stable as $f$
  select md5(coalesce(string_agg(to_jsonb(g)::text, ',' order by g.variante_id), '')) from retail.ofertas_de_grupo_vigentes(p) g $f$;
create function pg_temp.huella_monto(p uuid) returns text language sql stable as $f$
  select md5(coalesce(string_agg(to_jsonb(m)::text, ',' order by m.regla_id), '')) from retail.ofertas_de_monto_vigentes(p) m $f$;
create function pg_temp.huella_propios(p uuid) returns text language sql stable as $f$
  select md5(coalesce(string_agg(x.variante_id::text || ':' || x.precio::text, ',' order by x.variante_id), '')) from retail.fn_precios_en_sede(p) x $f$;

select id as a from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as b from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select (now() at time zone 'America/Lima')::date as hoy \\gset
select id as persona from public.personas where auth_user_id = '${FELIPE}' \\gset
select id as aliada from retail.empresas where clave <> 'cayla' order by orden, id limit 1 \\gset
select (array_agg(id order by id))[1] as t1, (array_agg(id order by id))[2] as t2 from retail.tallas \\gset

-- Una familia, tres categorías y cuatro prendas: P1 (categoría de la campaña), P2 y P4 (categoría de las ofertas; P4 es de la aliada) y P3.
insert into retail.familias (nombre, codigo) values ('ZZ familia de la firma', '') returning codigo as fam \\gset
insert into retail.familias (nombre, codigo) values ('ZZ otra familia de la firma', '') returning codigo as fam2 \\gset
insert into retail.categorias (nombre, familia, prefijo) values ('ZZ firma campaña', :'fam', 'ZQA') returning id as ca \\gset
insert into retail.categorias (nombre, familia, prefijo) values ('ZZ firma ofertas', :'fam', 'ZQB') returning id as cb \\gset
insert into retail.categorias (nombre, familia, prefijo) values ('ZZ firma libre', :'fam', 'ZQC') returning id as cc \\gset
insert into retail.productos (referencia, categoria_id) values ('ZZ firma prenda 1', :'ca') returning id as p1 \\gset
insert into retail.productos (referencia, categoria_id) values ('ZZ firma prenda 2', :'cb') returning id as p2 \\gset
insert into retail.productos (referencia, categoria_id) values ('ZZ firma prenda 3', :'cc') returning id as p3 \\gset
insert into retail.productos (referencia, categoria_id, empresa_id) values ('ZZ firma prenda 4', :'cb', :'aliada') returning id as p4 \\gset
insert into retail.variantes (producto_id, precio, talla_id) values (:'p1', 100, :'t1') returning id as v1a \\gset
insert into retail.variantes (producto_id, precio, talla_id) values (:'p1', 100, :'t2') returning id as v1b \\gset
insert into retail.variantes (producto_id, precio, talla_id) values (:'p2', 80, :'t1') returning id as v2a \\gset
insert into retail.variantes (producto_id, precio, talla_id) values (:'p2', 80, :'t2') returning id as v2b \\gset
insert into retail.variantes (producto_id, precio, talla_id) values (:'p3', 60, :'t1') returning id as v3 \\gset
insert into retail.variantes (producto_id, precio, talla_id) values (:'p4', 50, :'t1') returning id as v4 \\gset
update retail.empresas set entra_a_campanas = true where id = :'aliada';

-- Cuatro etiquetas: la campaña por categoría (todas las tiendas), la marcada a mano (solo Trujillo), la que empieza mañana y una insignia.
insert into retail.etiquetas (nombre, estilo, descuento_pct, vigente_desde, vigente_hasta)
  values ('ZZ firma campaña', 'campana', 20, :'hoy'::date - 1, :'hoy'::date + 5) returning id as camp \\gset
insert into retail.etiqueta_categorias (etiqueta_id, categoria_id) values (:'camp', :'ca');
insert into retail.etiquetas (nombre, estilo, descuento_pct, vigente_desde, vigente_hasta)
  values ('ZZ firma a mano', 'campana', 30, :'hoy'::date - 2, :'hoy'::date + 2) returning id as mano \\gset
insert into retail.variante_etiquetas (variante_id, etiqueta_id) values (:'v3', :'mano');
insert into retail.campana_sedes (etiqueta_id, ubicacion_id) values (:'mano', :'a');
insert into retail.etiquetas (nombre, estilo, descuento_pct, vigente_desde, vigente_hasta)
  values ('ZZ firma de mañana', 'campana', 15, :'hoy'::date + 1, :'hoy'::date + 9) returning id as manana \\gset
insert into retail.etiqueta_categorias (etiqueta_id, categoria_id) values (:'manana', :'cc');
insert into retail.etiquetas (nombre, estilo) values ('ZZ firma insignia', 'neutral') returning id as insignia \\gset
insert into retail.variante_etiquetas (variante_id, etiqueta_id) values (:'v2a', :'insignia');

-- Las ofertas de la campaña: «% menos» en la categoría de ofertas (con la aliada), un 3x2 en la categoría de la campaña, un monto,
-- y una de un solo día de la semana (el de hoy).
insert into retail.campana_reglas (etiqueta_id, nombre, tipo, porcentaje, desde, hasta, incluye_claure, estado, creada_por, activada_por, activada_en)
  values (:'camp', 'ZZ 35 % en ofertas', 'pct', 35, :'hoy'::date - 1, :'hoy'::date + 5, true, 'activa', :'persona', :'persona', now()) returning id as r1 \\gset
insert into retail.campana_regla_categorias (regla_id, categoria_id, modo) values (:'r1', :'cb', 'solo');
insert into retail.campana_reglas (etiqueta_id, nombre, tipo, lleva, paga, desde, hasta, estado, creada_por, activada_por, activada_en)
  values (:'camp', 'ZZ 3x2', 'nxm', 3, 2, :'hoy'::date - 1, :'hoy'::date + 5, 'activa', :'persona', :'persona', now()) returning id as r2 \\gset
insert into retail.campana_regla_categorias (regla_id, categoria_id, modo) values (:'r2', :'ca', 'solo');
insert into retail.campana_reglas (etiqueta_id, nombre, tipo, escalones, ahorro_en, cuenta, desde, hasta, estado, creada_por, activada_por, activada_en)
  values (:'camp', 'ZZ gasta y ahorra', 'monto', '[{"desde": 300, "ahorra": 40}]'::jsonb, 'soles', 'campana', :'hoy'::date - 1, :'hoy'::date + 5, 'activa', :'persona', :'persona', now()) returning id as r3 \\gset
insert into retail.campana_reglas (etiqueta_id, nombre, tipo, porcentaje, desde, hasta, dias_semana, estado, creada_por, activada_por, activada_en)
  values (:'camp', 'ZZ solo hoy en la semana', 'pct', 45, :'hoy'::date - 1, :'hoy'::date + 5, array[extract(isodow from :'hoy'::date)::smallint], 'activa', :'persona', :'persona', now()) returning id as r4 \\gset
insert into retail.campana_regla_productos (regla_id, producto_id) values (:'r4', :'p2');
-- Lo que rige hoy, para leer los escenarios:
--   prenda 1 (tallas a y b): la campaña, 20 %, en las dos tiendas, y el 3x2.
--   prenda 2 (tallas a y b): la oferta de un solo día, 45 % (le gana a la de 35 %). La talla a lleva además la insignia.
--   prenda 3: la campaña marcada a mano, 30 %, solo en Trujillo. Desde mañana, además, la campaña de mañana (15 %).
--   prenda 4 (de la aliada): la oferta de 35 %, porque incluye a la aliada.
`;

/**
 * Una línea con las huellas de ahora: la llave en las dos tiendas y los precios propios de Trujillo, siempre. La firma de antes (en
 * Trujillo «a», en Lima «b»), las listas de grupo y de monto y la firma de antes entera cuestan una pasada por todas las prendas de la
 * tienda (segundos con un año de datos): se piden solo donde el escenario las mira (`con`), y todas en la foto de partida.
 */
const FOTO = (marca, con) => `select '@@${marca}|' || concat_ws('|',
  ${con.includes("a") ? "pg_temp.firma_de_antes(:'a')" : "'-'"}, ${con.includes("b") ? "pg_temp.firma_de_antes(:'b')" : "'-'"},
  retail.campanas_firma(:'a'), retail.campanas_firma(:'b'),
  pg_temp.huella_propios(:'a'),
  ${con.includes("grupo") ? "pg_temp.huella_grupo(:'a')" : "'-'"},
  ${con.includes("monto") ? "pg_temp.huella_monto(:'a')" : "'-'"},
  ${con.includes("entera") ? "pg_temp.firma_entera(:'a')" : "'-'"});`;
const TODAS = ["a", "b", "grupo", "monto", "entera"];
/** Lo que mira un escenario: la firma de antes donde tiene que cambiar (o en Trujillo, para decir que no cambió) y su otra lista. */
const loQueMira = (espera) => [...(espera.vieja ?? "a"), ...(espera.otra && espera.otra !== "propios" ? [espera.otra] : [])];

/** Una oferta de «% menos» activa en la campaña de la prueba. `conAliada` (", true"): también alcanza a las prendas de la empresa aliada. */
const REGLA_PCT = (id, pct, conAliada = "") =>
  `insert into retail.campana_reglas (id, etiqueta_id, nombre, tipo, porcentaje, desde, hasta, estado, creada_por, activada_por, activada_en${conAliada ? ", incluye_claure" : ""})
     values ('${id}', :'camp', 'ZZ escenario', 'pct', ${pct}, :'hoy'::date - 1, :'hoy'::date + 5, 'activa', :'persona', :'persona', now()${conAliada});`;
const R5 = "eeeeeeee-0000-4000-8000-000000000005";

/**
 * Los escenarios. `vieja`: en qué tiendas TIENE que cambiar la firma de antes («a», «b», «ab») para que el escenario muerda; `otra`: qué
 * otra lista tiene que cambiar («grupo», «monto», «propios»). Sin ninguna de las dos, el escenario solo exige que la llave cambie:
 * es un cambio que la firma de antes no veía (y la llave sí, que es lo permitido).
 */
const ESCENARIOS = [
  // ---- etiquetas
  ["etiquetas: cambia el % de la campaña", `update retail.etiquetas set descuento_pct = 25 where id = :'camp';`, { vieja: "ab", otra: "entera" }],
  ["etiquetas: se desactiva la campaña", `update retail.etiquetas set activo = false where id = :'camp';`, { vieja: "ab", otra: "grupo" }],
  ["etiquetas: la campaña marcada a mano se vence ayer", `update retail.etiquetas set vigente_hasta = :'hoy'::date - 1 where id = :'mano';`, { vieja: "a" }],
  ["etiquetas: la de mañana se adelanta a hoy", `update retail.etiquetas set vigente_desde = :'hoy'::date where id = :'manana';`, { vieja: "b" }],
  ["etiquetas: se renombra la campaña (la lista de «% menos» no cambia; las ofertas de grupo llevan su nombre)", `update retail.etiquetas set nombre = 'ZZ firma renombrada' where id = :'camp';`, { otra: "grupo" }],
  ["etiquetas: nace una insignia sin descuento (la firma de antes no la veía)", `insert into retail.etiquetas (nombre, estilo) values ('ZZ firma otra insignia', 'neutral');`, {}],
  // ---- variante_etiquetas
  ["variante_etiquetas: se marca una prenda con la campaña a mano", `insert into retail.variante_etiquetas (variante_id, etiqueta_id) values (:'v1a', :'mano');`, { vieja: "a" }],
  ["variante_etiquetas: se le quita la campaña a una prenda", `delete from retail.variante_etiquetas where variante_id = :'v3' and etiqueta_id = :'mano';`, { vieja: "a" }],
  ["variante_etiquetas: se pone una insignia que no es campaña (la firma de antes no la veía)", `insert into retail.variante_etiquetas (variante_id, etiqueta_id) values (:'v3', :'insignia');`, {}],
  // ---- etiqueta_categorias
  ["etiqueta_categorias: la campaña suma una categoría", `insert into retail.etiqueta_categorias (etiqueta_id, categoria_id) values (:'camp', :'cc');`, { vieja: "b" }],
  ["etiqueta_categorias: la campaña pierde su categoría", `delete from retail.etiqueta_categorias where etiqueta_id = :'camp';`, { vieja: "ab" }],
  // ---- campana_sedes
  ["campana_sedes: la campaña de todas las tiendas pasa a regir solo en Lima", `insert into retail.campana_sedes (etiqueta_id, ubicacion_id) values (:'camp', :'b');`, { vieja: "a" }],
  ["campana_sedes: la campaña de Trujillo pasa a regir en todas", `delete from retail.campana_sedes where etiqueta_id = :'mano';`, { vieja: "b" }],
  ["campana_sedes: la campaña de Trujillo suma a Lima", `insert into retail.campana_sedes (etiqueta_id, ubicacion_id) values (:'mano', :'b');`, { vieja: "b" }],
  // ---- campana_reglas
  ["campana_reglas: nace una oferta de «% menos» activa", `${REGLA_PCT(R5, 50)} insert into retail.campana_regla_productos (regla_id, producto_id) values ('${R5}', :'p3');`, { vieja: "ab" }],
  ["campana_reglas: cambia el % de una oferta", `update retail.campana_reglas set porcentaje = 40 where id = :'r1';`, { vieja: "ab" }],
  ["campana_reglas: se desactiva una oferta", `update retail.campana_reglas set estado = 'desactivada' where id = :'r1';`, { vieja: "ab" }],
  ["campana_reglas: la oferta empieza mañana", `update retail.campana_reglas set desde = :'hoy'::date + 1 where id = :'r1';`, { vieja: "ab" }],
  ["campana_reglas: la oferta deja de regir el día de hoy", `update retail.campana_reglas set dias_semana = array[(extract(isodow from :'hoy'::date)::int % 7 + 1)::smallint] where id = :'r4';`, { vieja: "ab" }],
  ["campana_reglas: la oferta deja de incluir a la empresa aliada", `update retail.campana_reglas set incluye_claure = false where id = :'r1';`, { vieja: "ab" }],
  ["campana_reglas: se desactiva el 3x2 (la firma de antes no lo veía)", `update retail.campana_reglas set estado = 'desactivada' where id = :'r2';`, { otra: "grupo" }],
  ["campana_reglas: cambian los escalones del monto (la firma de antes no lo veía)", `update retail.campana_reglas set escalones = '[{"desde": 200, "ahorra": 30}]'::jsonb where id = :'r3';`, { otra: "monto" }],
  // ---- lo que cuelga de una oferta
  ["campana_regla_sedes: la oferta pasa a regir solo en Lima", `insert into retail.campana_regla_sedes (regla_id, ubicacion_id) values (:'r1', :'b');`, { vieja: "a" }],
  ["campana_regla_categorias: la oferta deja fuera una categoría", `insert into retail.campana_regla_categorias (regla_id, categoria_id, modo) values (:'r4', :'cb', 'fuera');`, { vieja: "ab" }],
  ["campana_regla_categorias: la oferta cambia de categoría", `update retail.campana_regla_categorias set categoria_id = :'cc' where regla_id = :'r1';`, { vieja: "ab" }],
  ["campana_regla_productos: la oferta suma un modelo", `insert into retail.campana_regla_productos (regla_id, producto_id) values (:'r4', :'p3');`, { vieja: "ab" }],
  ["campana_regla_productos: la oferta pierde su modelo (pasa a regir en las prendas de su campaña)", `delete from retail.campana_regla_productos where regla_id = :'r4';`, { vieja: "ab" }],
  ["campana_regla_insignias: una oferta pasa a regir por una insignia", `${REGLA_PCT(R5, 50)} insert into retail.campana_regla_insignias (regla_id, etiqueta_id) values ('${R5}', :'insignia');`, { vieja: "ab" }],
  ["campana_regla_variantes: una oferta suma una talla suelta", `${REGLA_PCT(R5, 50)} insert into retail.campana_regla_variantes (regla_id, variante_id) values ('${R5}', :'v3');`, { vieja: "ab" }],
  ["campana_regla_cesiones: una oferta cede ante otra",
    `${REGLA_PCT(R5, 10, ", true")} insert into retail.campana_regla_variantes (regla_id, variante_id) values ('${R5}', :'v4');
     ${"@@FOTO_INTERMEDIA@@"}
     insert into retail.campana_regla_cesiones (cede_regla_id, gana_regla_id, creada_por) values (:'r1', '${R5}', :'persona');`, { vieja: "ab", desdeIntermedia: true }],
  // ---- empresas y familias
  ["empresas: la aliada deja de entrar a las campañas", `update retail.empresas set entra_a_campanas = false where id = :'aliada';`, { vieja: "ab" }],
  ["familias: la familia sale de los motores (un monto de toda la compra ya no alcanza a sus prendas y deja de callar a la oferta que le cedió)",
    `update retail.campana_reglas set estado = 'desactivada' where id = :'r4';
     insert into retail.campana_reglas (id, etiqueta_id, nombre, tipo, escalones, ahorro_en, cuenta, desde, hasta, estado, creada_por, activada_por, activada_en)
       values ('${R5}', :'camp', 'ZZ monto de toda la compra', 'monto', '[{"desde": 300, "ahorra": 40}]'::jsonb, 'soles', 'compra', :'hoy'::date - 1, :'hoy'::date + 5, 'activa', :'persona', :'persona', now());
     insert into retail.campana_regla_cesiones (cede_regla_id, gana_regla_id, creada_por) values (:'r1', '${R5}', :'persona');
     ${"@@FOTO_INTERMEDIA@@"}
     update retail.familias set entra_a_motores = false where codigo = :'fam';`, { vieja: "ab", desdeIntermedia: true }],
  ["familias: una prenda de precio 0 con precio propio pasa a admitir el precio 0 (los precios propios de la tienda cambian)",
    `update retail.variantes set precio = 0 where id = :'v3';
     insert into retail.precios_sede_variante (variante_id, ubicacion_id, precio, motivo) values (:'v3', :'a', 55, 'prueba de la firma');
     ${"@@FOTO_INTERMEDIA@@"}
     update retail.familias set entra_a_motores = false where codigo = :'fam';`, { otra: "propios", desdeIntermedia: true }],
  // ---- el catálogo (lo cubre la versión del catálogo, que va dentro de la llave)
  ["variantes: nace una talla en una prenda de la campaña", `insert into retail.variantes (producto_id, precio) values (:'p1', 100);`, { vieja: "ab" }],
  ["variantes: se retira una talla (el 3x2 ya no la alcanza; la firma de antes no lo veía)", `update retail.variantes set activo = false where id = :'v1b';`, { otra: "grupo" }],
  ["productos: una prenda entra a la categoría de la campaña", `update retail.productos set categoria_id = :'ca' where id = :'p3';`, { vieja: "b" }],
  ["productos: una prenda sale de la categoría de la campaña", `update retail.productos set categoria_id = :'cc' where id = :'p1';`, { vieja: "ab" }],
  ["productos: una prenda de la aliada pasa a ser de la casa",
    `update retail.empresas set entra_a_campanas = false where id = :'aliada';
     ${"@@FOTO_INTERMEDIA@@"}
     update retail.productos set empresa_id = retail.fn_empresa_casa_id() where id = :'p4';`, { vieja: "ab", desdeIntermedia: true }],
  ["categorias: una categoría cambia a una familia fuera de los motores (los precios propios de la tienda cambian)",
    `update retail.familias set entra_a_motores = false where codigo = :'fam2';
     update retail.variantes set precio = 0 where id = :'v3';
     insert into retail.precios_sede_variante (variante_id, ubicacion_id, precio, motivo) values (:'v3', :'a', 55, 'prueba de la firma');
     ${"@@FOTO_INTERMEDIA@@"}
     update retail.categorias set familia = :'fam2' where id = :'cc';`, { otra: "propios", desdeIntermedia: true }],
  ["precios_sede_variante: una talla gana precio propio en la tienda", `insert into retail.precios_sede_variante (variante_id, ubicacion_id, precio, motivo) values (:'v1a', :'a', 90, 'prueba de la firma');`, { otra: "propios" }],
  // ---- el tiempo: nadie escribe nada
  ["cruce de día: mañana empieza una campaña", `set local prueba.dias = '1';`, { vieja: "b", otra: "entera" }],
  ["cruce de día: mañana ya no rige la oferta de un solo día de la semana", `set local prueba.dias = '1';`, { vieja: "a" }],
  ["cruce de día: en tres días ya terminó la campaña marcada a mano", `set local prueba.dias = '3';`, { vieja: "a" }],
  ["cruce de día: en seis días terminaron la campaña y sus ofertas", `set local prueba.dias = '6';`, { vieja: "ab", otra: "grupo" }],
  // ---- una migración que cambia una regla sin escribir en ninguna tabla
  ["se reemplaza una función del árbol (una migración que cambia en qué tienda rige una campaña)",
    `create or replace function retail.fn_campana_rige_en_sede(p_etiqueta_id uuid, p_ubicacion_id uuid) returns boolean
       language sql stable security definer set search_path = retail, public as $f$ select p_ubicacion_id is not null and p_ubicacion_id = (select id from retail.ubicaciones where nombre = 'Tienda Lima') $f$;`, { vieja: "a" }],
];

/** Lo que NO tiene que mover la llave. */
const SIN_CAMBIO = [
  ["sin tocar nada, la llave es la misma", `select 1 as _nada \\gset`],
  // Una sede que cambia de nombre ya no va aquí: desde ADR-0765 (20261223035000) las sedes suben la versión del catálogo, y con ella la
  // llave. Eso cuesta una relectura a quien la sondea, no un dato viejo; y con esa migración sin pegar no la mueve. Las dos cosas valen.
  ["una caja, una venta y un cliente nuevos no mueven la llave",
    `update retail.cajas set monto_apertura = monto_apertura where false;
     update retail.ventas set es_prueba = es_prueba where false;
     insert into retail.clientas (documento_tipo, documento_numero, nombre) values ('dni', '49999917', 'ZZ Cliente de la firma');`],
  ["una hora distinta del mismo día no mueve la llave (la vigencia es por día)", `set local prueba.dias = '0';`],
];

function armar(escenarios, { mutante = "", base = TODAS } = {}) {
  const partes = [PRELUDIO, mutante, FOTO("BASE", base), "savepoint e;"];
  escenarios.forEach(([, sql, espera = {}], i) => {
    const con = loQueMira(espera);
    partes.push(sql.replace("@@FOTO_INTERMEDIA@@", FOTO(`MEDIO${i}`, con)), FOTO(`ESC${i}`, con), "rollback to savepoint e;");
  });
  partes.push("rollback;");
  return partes.join("\n");
}

/** Lee las líneas `@@MARCA|…` de una corrida. */
function leerFotos(salida) {
  const fotos = new Map();
  for (const linea of salida.split("\n")) {
    if (!linea.startsWith("@@")) continue;
    const [marca, viejaA, viejaB, llaveA, llaveB, propios, grupo, monto, entera] = linea.slice(2).split("|");
    fotos.set(marca, { viejaA, viejaB, llaveA, llaveB, propios, grupo, monto, entera });
  }
  return fotos;
}

/**
 * La propiedad, para un escenario: qué cambió y qué se le reprocha. `violaciones` es lo que importa: algo que la caja muestra cambió y
 * la llave no. Una lista que el escenario no pidió («-») no se compara.
 */
function revisar(antes, despues) {
  const distinto = (campo) => antes[campo] !== "-" && despues[campo] !== "-" && antes[campo] !== despues[campo];
  const cambio = Object.fromEntries(["viejaA", "viejaB", "llaveA", "llaveB", "propios", "grupo", "monto", "entera"].map((c) => [c, distinto(c)]));
  const violaciones = [];
  if (cambio.viejaA && !cambio.llaveA) violaciones.push("la firma de antes cambió en Trujillo y la llave no");
  if (cambio.viejaB && !cambio.llaveB) violaciones.push("la firma de antes cambió en Lima y la llave no");
  if (cambio.entera && !cambio.llaveA) violaciones.push("la firma de antes entera cambió en Trujillo y la llave no");
  for (const lista of ["grupo", "monto", "propios"]) if (cambio[lista] && !cambio.llaveA) violaciones.push(`la lista de ${lista} cambió en Trujillo y la llave no`);
  return { cambio, violaciones };
}

function correrEscenarios(escenarios, opciones) {
  const r = correr(armar(escenarios, opciones));
  if (!r.ok) return { error: r.mensaje };
  const fotos = leerFotos(r.salida);
  return {
    resultados: escenarios.map(([nombre, , espera = {}], i) => {
      const antes = fotos.get(espera.desdeIntermedia ? `MEDIO${i}` : "BASE");
      const despues = fotos.get(`ESC${i}`);
      if (!antes || !despues) return { nombre, espera, falta: true };
      return { nombre, espera, ...revisar(antes, despues) };
    }),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// --medir: antes y después con volumen. Un Aniversario sobre las prendas que la base tenga: cinco categorías enteras en campaña en
// todas las tiendas, 1.500 prendas marcadas a mano en dos tiendas, tres ofertas de «% menos», un 3x2 y un monto.
if (MEDIR) {
  const plan = (consulta) => `explain (analyze, buffers, costs off, timing on) ${consulta};`;
  const r = correr(`${PRELUDIO.replace("begin;", "begin;\nset local jit = off;")}
create temp table grandes on commit drop as
  select c.id, row_number() over (order by count(v.id) desc, c.id) as n
    from retail.categorias c join retail.productos p on p.categoria_id = c.id join retail.variantes v on v.producto_id = p.id
   where c.nombre not like 'ZZ %' group by c.id;
insert into retail.etiqueta_categorias (etiqueta_id, categoria_id) select :'camp', id from grandes where n <= 5;
insert into retail.variante_etiquetas (variante_id, etiqueta_id)
  select v.id, :'mano' from retail.variantes v join retail.productos p on p.id = v.producto_id join grandes g on g.id = p.categoria_id
   where g.n between 6 and 8 order by v.id limit 1500 on conflict do nothing;
insert into retail.campana_sedes (etiqueta_id, ubicacion_id) values (:'mano', :'b') on conflict do nothing;
update retail.campana_regla_categorias set categoria_id = (select id from grandes where n = 1) where regla_id = :'r1';
update retail.campana_regla_categorias set categoria_id = (select id from grandes where n = 2) where regla_id = :'r2';
insert into retail.campana_regla_productos (regla_id, producto_id)
  select :'r4', p.id from retail.productos p where p.categoria_id = (select id from grandes where n = 3) order by p.id limit 50 on conflict do nothing;
analyze retail.variante_etiquetas; analyze retail.etiqueta_categorias; analyze retail.campana_reglas;
select '@@MEDIDA|variantes=' || (select count(*) from retail.variantes) || '|en campaña en Trujillo=' || (select count(*) from retail.campanas_vigentes(:'a'));
select pg_temp.firma_entera(:'a') as _f1 \\gset
select retail.campanas_firma(:'a') as _f2 \\gset
select '@@ANTES';
${plan("select pg_temp.firma_entera(:'a')")}
${plan("select pg_temp.firma_entera(:'a')")}
${plan("select pg_temp.firma_entera(:'a')")}
select '@@DESPUES';
${plan("select retail.campanas_firma(:'a')")}
${plan("select retail.campanas_firma(:'a')")}
${plan("select retail.campanas_firma(:'a')")}
rollback;`);
  if (!r.ok) {
    console.log(`\n--medir: no se pudo medir\n${r.mensaje}`);
  } else {
    const lineas = r.salida.split("\n");
    const tramo = (desde, hasta) => {
      const i = lineas.indexOf(desde);
      const j = hasta ? lineas.indexOf(hasta) : lineas.length;
      const t = lineas.slice(i + 1, j);
      const ms = t.filter((l) => l.startsWith("Execution Time")).map((l) => Number(l.match(/([\d.]+) ms/)[1]));
      // La primera línea «Buffers» de cada plan es la del nodo raíz: el total de la consulta.
      const bloquesDe = (l) => [...l.matchAll(/(?:shared|local) (?:hit|read)=(\d+)|(?:hit|read)=(\d+)/g)].reduce((s, m) => s + Number(m[1] ?? m[2]), 0);
      const bloques = [];
      t.forEach((l, k) => {
        if (/^\S/.test(l) && !l.startsWith("Planning") && !l.startsWith("Execution") && t[k + 1]?.trim().startsWith("Buffers:")) bloques.push(bloquesDe(t[k + 1]));
      });
      const mediana = (xs) => [...xs].sort((x, y) => x - y)[Math.floor(xs.length / 2)];
      return { ms: mediana(ms), bloques: mediana(bloques) };
    };
    const antes = tramo("@@ANTES", "@@DESPUES");
    const despues = tramo("@@DESPUES");
    console.log(`\n--medir (base ${BASE}; ${lineas.find((l) => l.startsWith("@@MEDIDA"))?.slice(9).replaceAll("|", ", ")}; mediana de 3 corridas)`);
    console.log(`  la firma de antes: ${antes.ms} ms, ${antes.bloques} bloques`);
    console.log(`  la llave de ahora: ${despues.ms} ms, ${despues.bloques} bloques`);
  }
  process.exit(r.ok ? 0 : 1);
}


// ---------------------------------------------------------------------------------------------------------------------------------
// 1. La propiedad, escenario por escenario.
{
  const elegidos = SOLO ? ESCENARIOS.filter(([n]) => n.includes(SOLO)) : ESCENARIOS;
  const { resultados, error } = correrEscenarios(elegidos);
  if (error) {
    esperar("los escenarios corren", false, error.split("\n").filter((l) => l.includes("ERROR") || l.includes("@@")).slice(-6).join("\n") || error);
  } else {
    let conLaVieja = 0;
    for (const { nombre, espera, cambio, violaciones, falta } of resultados) {
      if (falta) {
        esperar(nombre, false, "el escenario no dejó sus huellas");
        continue;
      }
      const debia = [];
      if (espera.vieja?.includes("a") && !cambio.viejaA) debia.push("la firma de antes tenía que cambiar en Trujillo (el escenario no muerde)");
      if (espera.vieja?.includes("b") && !cambio.viejaB) debia.push("la firma de antes tenía que cambiar en Lima (el escenario no muerde)");
      if (espera.otra && !cambio[espera.otra]) debia.push(`${espera.otra === "entera" ? "la firma de antes entera" : `la lista de ${espera.otra}`} tenía que cambiar (el escenario no muerde)`);
      if (!cambio.llaveA || !cambio.llaveB) debia.push("la llave tenía que cambiar en las dos tiendas");
      if (cambio.viejaA || cambio.viejaB) conLaVieja++;
      const que = [cambio.viejaA || cambio.viejaB ? `la de antes cambió${cambio.viejaA && cambio.viejaB ? "" : cambio.viejaA ? " en Trujillo" : " en Lima"}` : "la de antes no cambió", "la llave cambió"];
      esperar(`${nombre}: ${que.join(", ")}`, violaciones.length === 0 && debia.length === 0, [...violaciones, ...debia].join("\n"));
    }
    if (!SOLO)
      esperar(
        `la firma de antes cambió en ${conLaVieja} de ${resultados.length} escenarios, y en todos cambió la llave`,
        conLaVieja >= 25,
        `solo ${conLaVieja} escenarios movieron la firma de antes: ¿el mundo de la prueba se armó?`,
      );
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 2. Sin cambios de datos ni de día, la llave no cambia.
{
  const { resultados, error } = correrEscenarios(SIN_CAMBIO.map(([n, sql]) => [n, sql, {}]), { base: ["a"] });
  if (error) esperar("los escenarios sin cambio corren", false, error);
  else
    for (const { nombre, cambio, falta } of resultados) {
      const quieto = !falta && !cambio.llaveA && !cambio.llaveB && !cambio.viejaA && !cambio.viejaB;
      esperar(nombre, quieto, falta ? "el escenario no dejó sus huellas" : `cambió: ${Object.entries(cambio).filter(([, v]) => v).map(([k]) => k).join(", ")}`);
    }
  // La forma de la llave: lo que la web publicada necesita (un texto sin «|» ni «#») y lo que la hace legible.
  const forma = correr(`begin;\n${MIGRAR}\nselect retail.campanas_firma(null);\nrollback;`);
  const llave = forma.ok ? forma.salida.split("\n").at(-1) : "";
  esperar(
    "la llave se lee v<catálogo>.c<campañas>.d<día>.f<funciones>, sin «|» ni «#», y es la misma con o sin tienda",
    /^v\d+\.c\d+\.d\d{4}-\d{2}-\d{2}\.f\d+-\d+$/.test(llave),
    forma.ok ? `dio «${llave}»` : forma.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 3 y 4. Cobertura: el árbol de funciones, sus tablas, el tiempo y los disparadores. Lee la base como la deja el repo.
const TABLAS_DE_CAMPANAS = [
  "etiquetas", "variante_etiquetas", "etiqueta_categorias", "campana_sedes", "campana_reglas", "campana_regla_sedes",
  "campana_regla_categorias", "campana_regla_productos", "campana_regla_insignias", "campana_regla_variantes", "campana_regla_cesiones", "empresas",
];
const RAICES = ["campanas_vigentes", "ofertas_de_grupo_vigentes", "ofertas_de_monto_vigentes", "fn_precios_en_sede"];
const CALIENTES = ["stock", "ventas", "venta_items", "venta_pagos", "movimientos", "cajas", "caja_movimientos", "comprobantes", "separaciones", "separacion_items"];
// Marcas de tiempo de auditoría (cuándo se creó o se aprobó algo): no deciden qué rige.
const HORAS_DE_AUDITORIA = new Set(["created_at", "creada_en", "activada_en", "actualizada_en", "aprobado_en"]);
{
  const r = correr(
    `begin;\n${MIGRAR}\n` +
      "select json_agg(json_build_object('n', p.proname, 's', p.prosrc)) from pg_proc p where p.pronamespace = 'retail'::regnamespace;\n" +
      "select json_agg(c.relname) from pg_class c where c.relnamespace = 'retail'::regnamespace and c.relkind in ('r', 'v', 'm', 'p');\n" +
      `select coalesce(json_agg(json_build_object('tabla', c.relname, 'funcion', p.proname, 'encendido', t.tgenabled = 'O',
                'por_sentencia', t.tgtype & 1 = 0, 'despues', t.tgtype & 2 = 0, 'eventos', (t.tgtype & 60) = 60)), '[]')
         from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
        where not t.tgisinternal and c.relnamespace = 'retail'::regnamespace and p.proname in ('fn_campanas_cambio', 'fn_catalogo_cambio');\n` +
      `select coalesce(json_agg(json_build_object('tabla', table_name, 'columna', column_name, 'tipo', data_type)), '[]')
         from information_schema.columns
        where table_schema = 'retail' and table_name = any (array['${TABLAS_DE_CAMPANAS.filter((t) => t !== "empresas").join("','")}'])
          and data_type in ('time without time zone', 'time with time zone', 'timestamp without time zone', 'timestamp with time zone', 'interval');\n` +
      "rollback;",
  );
  if (!r.ok) {
    esperar("cobertura: leer las funciones, las tablas y los disparadores de la base", false, r.mensaje);
  } else {
    const [funcionesJson, tablasJson, disparadoresJson, horasJson] = r.salida.split("\n").filter((l) => l.trim()).slice(-4);
    const fuentes = new Map();
    for (const { n, s } of JSON.parse(funcionesJson)) fuentes.set(n, `${fuentes.get(n) ?? ""} ${s}`);
    const tablas = new Set(JSON.parse(tablasJson));
    const disparadores = JSON.parse(disparadoresJson);
    // Sin comentarios ni textos entre comillas: nombrar una función en un comentario no es llamarla.
    const limpia = (s) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/'(?:[^']|'')*'/g, " ");
    const vistas = new Set();
    const leidas = new Set();
    const pendientes = [...RAICES];
    // La puerta del equipo (ADR-0770) dice QUIÉN recibe, no qué campaña rige: no se sigue por ahí.
    while (pendientes.length) {
      const f = pendientes.pop();
      if (vistas.has(f)) continue;
      vistas.add(f);
      for (const id of new Set(limpia(fuentes.get(f) ?? "").match(/\b[a-z_][a-z0-9_]*\b/g) ?? [])) {
        if (tablas.has(id)) leidas.add(id);
        else if (fuentes.has(id) && id !== f && id !== "fn_tiene_acceso_retail") pendientes.push(id);
      }
    }
    const conContador = (funcion) => new Set(disparadores.filter((d) => d.funcion === funcion).map((d) => d.tabla));
    const porCampanas = conContador("fn_campanas_cambio");
    const porCatalogo = conContador("fn_catalogo_cambio");
    const sinCubrir = [...leidas].filter((t) => !porCampanas.has(t) && !porCatalogo.has(t));
    esperar(
      `cobertura: las ${leidas.size} tablas que leen las cuatro listas suben un contador (el de campañas o el del catálogo)`,
      leidas.size >= 16 && sinCubrir.length === 0,
      `sin contador: ${sinCubrir.join(", ") || "—"} · leídas: ${[...leidas].sort().join(", ")}`,
    );
    const esperadas = [...TABLAS_DE_CAMPANAS].sort().join(",");
    esperar(
      "cobertura: el contador de campañas cuelga de las 12 tablas de campañas, ofertas y etiquetas, y de ninguna otra",
      [...porCampanas].sort().join(",") === esperadas,
      `tiene: ${[...porCampanas].sort().join(", ")}`,
    );
    esperar("cobertura: `familias` sube la versión del catálogo (decide el precio 0 y el alcance de un monto de toda la compra)", porCatalogo.has("familias"), `el contador del catálogo cuelga de: ${[...porCatalogo].sort().join(", ")}`);
    const defectuosos = disparadores.filter((d) => d.funcion === "fn_campanas_cambio" || d.tabla === "familias").filter((d) => !(d.encendido && d.por_sentencia && d.despues && d.eventos));
    esperar(
      "los disparadores del contador están encendidos, son por sentencia, van después y miran insertar, cambiar, borrar y vaciar",
      defectuosos.length === 0,
      JSON.stringify(defectuosos),
    );
    const enCalientes = disparadores.filter((d) => CALIENTES.includes(d.tabla));
    esperar("ningún contador cuelga de una tabla caliente (stock, ventas, movimientos, cajas…): ahí una fila de contador traba ventas", enCalientes.length === 0, JSON.stringify(enCalientes));

    const firma = fuentes.get("fn_campanas_llave") ?? "";
    const lista = new Set((firma.match(/p\.proname = any \(array\[([\s\S]*?)\]::name\[\]\)/)?.[1].match(/'([a-z_0-9]+)'/g) ?? []).map((x) => x.slice(1, -1)));
    const faltan = [...vistas].filter((f) => !lista.has(f));
    const sobran = [...lista].filter((f) => !vistas.has(f));
    esperar(
      `cobertura: las ${vistas.size} funciones que arman las listas están en la firma de funciones de la llave (un reemplazo la cambia)`,
      vistas.size >= 18 && faltan.length === 0,
      `faltan en la llave: ${faltan.join(", ")}`,
    );
    esperar("cobertura: la llave no nombra funciones que ya no arman las listas", sobran.length === 0, `sobran: ${sobran.join(", ")}`);

    // El tiempo entra al árbol por un solo lugar. Si una función mirara la hora por su cuenta, el día en la llave no alcanzaría.
    const RELOJES = /\b(now|clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)\s*\(|\b(current_timestamp|current_date|current_time|localtimestamp|localtime)\b/i;
    const conReloj = [...vistas].filter((f) => f !== "fn_hoy_lima" && RELOJES.test(limpia(fuentes.get(f) ?? "")));
    esperar("el tiempo entra al árbol solo por fn_hoy_lima() (por eso alcanza con el día en la llave)", conReloj.length === 0, `miran el reloj por su cuenta: ${conReloj.join(", ")}`);
    esperar(
      "fn_hoy_lima() es el día de Lima, sin hora",
      limpia(fuentes.get("fn_hoy_lima") ?? "").replace(/\s+/g, " ").trim() === "select (now() at time zone )::date",
      `su cuerpo: ${(fuentes.get("fn_hoy_lima") ?? "").trim()}`,
    );
    const horas = JSON.parse(horasJson).filter((c) => !HORAS_DE_AUDITORIA.has(c.columna));
    esperar(
      "ninguna tabla de campañas tiene una vigencia por hora (si la gana, la llave tiene que llevar el tramo horario)",
      horas.length === 0,
      horas.map((c) => `${c.tabla}.${c.columna} (${c.tipo})`).join(", "),
    );

    // Quien escribe en los dos lados lo hace siempre en el mismo orden: primero el catálogo, después las campañas (interbloqueo).
    const CATALOGO = [...porCatalogo].join("|");
    const CAMPANAS = TABLAS_DE_CAMPANAS.join("|");
    const escribe = (texto, cuales) => texto.search(new RegExp(`\\b(insert\\s+into|update|delete\\s+from)\\s+(only\\s+)?(retail\\.)?(${cuales})\\b`, "i"));
    const alReves = [...fuentes.entries()]
      .map(([n, s]) => [n, escribe(limpia(s), CATALOGO), escribe(limpia(s), CAMPANAS)])
      .filter(([, catalogo, campanas]) => catalogo >= 0 && campanas >= 0 && campanas < catalogo)
      .map(([n]) => n);
    esperar(
      "las funciones que escriben en el catálogo y en las campañas lo hacen en el mismo orden (primero el catálogo): sin interbloqueo entre los dos contadores",
      alReves.length === 0,
      `escriben primero las campañas: ${alReves.join(", ")}`,
    );
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 5. Permisos.
{
  const r = correr(`begin;\n${MIGRAR}
select concat_ws('|', p.prosecdef, coalesce(array_to_string(p.proconfig, ';'), '-'), p.provolatile,
         has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute'))
  from pg_proc p where p.oid = 'retail.campanas_firma(uuid)'::regprocedure;
select concat_ws('|', has_table_privilege('authenticated', 'retail.campanas_version', 'select'), has_table_privilege('authenticated', 'retail.campanas_version', 'update'),
         has_table_privilege('anon', 'retail.campanas_version', 'select'),
         (select relrowsecurity from pg_class where oid = 'retail.campanas_version'::regclass),
         has_function_privilege('authenticated', 'retail.fn_campanas_cambio()', 'execute'),
         has_function_privilege('authenticated', 'retail.fn_campanas_llave()', 'execute'));
rollback;`);
  const [funcion, tabla] = r.ok ? r.salida.split("\n").slice(-2) : [];
  esperar(
    "campanas_firma es una puerta: security definer con su search_path, estable, la llama authenticated y no anon",
    funcion === "true|search_path=retail, public, extensions|s|true|false" || funcion === "t|search_path=retail, public, extensions|s|t|f",
    r.ok ? `obtenido: ${funcion}` : r.mensaje,
  );
  esperar(
    "el contador no se lee ni se escribe desde afuera (sin permisos de tabla, RLS encendido), y ni su disparador ni la llave son funciones de la pantalla",
    tabla === "false|false|false|true|false|false" || tabla === "f|f|f|t|f|f",
    r.ok ? `obtenido: ${tabla}` : r.mensaje,
  );
  const comoIntegrante = correr(`begin;\n${MIGRAR}
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) as _c \\gset
select retail.campanas_firma(null) ~ '^v';
rollback;`);
  esperar("una cuenta con sesión recibe la llave", comoIntegrante.ok && comoIntegrante.salida.split("\n").at(-1) === "t", comoIntegrante.ok ? comoIntegrante.salida : comoIntegrante.mensaje);
  const anon = correr(`begin;\n${MIGRAR}\nset local role anon;\nselect retail.campanas_firma(null);\nrollback;`);
  esperar("sin sesión (anon) no se puede pedir la llave", !anon.ok && anon.mensaje.includes("permission denied"), anon.ok ? anon.salida : anon.mensaje);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 6. Se puede pegar dos veces, y no pisa una firma que alguien cambió después.
{
  const dos = correr(`begin;\n${TEXTO_MIGRACION}\n${TEXTO_MIGRACION}\nselect retail.campanas_firma(null) ~ '^v';\nrollback;`);
  esperar("la migración se puede pegar dos veces y la llave sigue respondiendo", dos.ok && dos.salida.split("\n").at(-1) === "t", dos.ok ? dos.salida : dos.mensaje);
  const ajena = correr(`begin;
create or replace function retail.campanas_firma(p_ubicacion_id uuid default null) returns text language sql stable as $f$ select 'otra cosa'::text $f$;
${TEXTO_MIGRACION}
rollback;`);
  esperar(
    "el candado: sobre una campanas_firma que alguien cambió, la migración aborta y dice su huella",
    !ajena.ok && ajena.mensaje.includes("campanas_firma cambió desde 20261030223000"),
    ajena.ok ? "se aplicó encima de una función ajena" : ajena.mensaje,
  );
}

// La migración comprueba, en la base donde se pega, que las dieciocho tablas suben un contador. Con el disparador del catálogo apagado
// en una de ellas (o colgado de otra función), aborta nombrándola y no toca campanas_firma.
{
  const apagado = correr(`begin;
alter table retail.productos disable trigger catalogo_version_cambio;
select md5(prosrc) as antes from pg_proc where oid = 'retail.campanas_firma(uuid)'::regprocedure \\gset
${TEXTO_MIGRACION}
rollback;`);
  esperar(
    "el candado de cobertura: con el disparador del catálogo apagado en `productos`, la migración aborta y nombra la tabla",
    !apagado.ok && /no suben ningún contador: productos\./.test(apagado.mensaje),
    apagado.ok ? "se aplicó con una tabla sin contador" : apagado.mensaje,
  );
  const soloInsertar = correr(`begin;
create or replace trigger catalogo_version_cambio after insert on retail.precios_sede_variante for each statement execute function retail.fn_catalogo_cambio();
${TEXTO_MIGRACION}
rollback;`);
  esperar(
    "el candado de cobertura: un disparador que solo mira las altas no alcanza (un precio propio que cambia no subiría el contador)",
    !soloInsertar.ok && /no suben ningún contador: precios_sede_variante\./.test(soloInsertar.mensaje),
    soloInsertar.ok ? "se aplicó con un disparador que no mira los cambios" : soloInsertar.mensaje,
  );
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 7. Controles: cada mutante tiene que hacer fallar su escenario.
{
  const LLAVE = (partes) => `create or replace function retail.fn_campanas_llave() returns text
    language plpgsql stable security definer set search_path = retail, public, extensions as $f$ begin return ${partes}; end $f$;`;
  const CATALOGO = `'v' || (select c.version from retail.catalogo_version c where c.id = 1)`;
  const CAMPANAS = `'.c' || (select c.version from retail.campanas_version c where c.id = 1)`;
  const DIA = `'.d' || to_char(retail.fn_hoy_lima(), 'YYYY-MM-DD')`;
  const buscar = (nombre) => ESCENARIOS.find(([n]) => n.startsWith(nombre));
  const MUTANTES = [
    ["una llave sin el contador de campañas", LLAVE(`${CATALOGO} || ${DIA}`), buscar("variante_etiquetas: se marca una prenda")],
    ["una llave sin el día", LLAVE(`${CATALOGO} || ${CAMPANAS}`), buscar("cruce de día: mañana empieza una campaña")],
    ["una llave sin la versión del catálogo", LLAVE(`${CAMPANAS} || ${DIA}`), buscar("productos: una prenda sale de la categoría")],
    ["el disparador de variante_etiquetas apagado", "alter table retail.variante_etiquetas disable trigger campanas_version_cambio;", buscar("variante_etiquetas: se le quita la campaña")],
    ["una llave sin la firma de las funciones", LLAVE(`${CATALOGO} || ${CAMPANAS} || ${DIA}`), buscar("se reemplaza una función del árbol")],
  ];
  for (const [nombre, mutante, escenario] of MUTANTES) {
    if (!escenario) {
      esperar(`CONTROL (${nombre})`, false, "no se encontró el escenario del control");
      continue;
    }
    const { resultados, error } = correrEscenarios([escenario], { mutante, base: loQueMira(escenario[2]) });
    const visto = !error && resultados[0] && !resultados[0].falta && resultados[0].violaciones.length > 0;
    esperar(`CONTROL (${nombre}): «${escenario[0]}» sale en rojo`, visto, error ?? `no se detectó: ${JSON.stringify(resultados?.[0]?.cambio)}`);
  }
}

console.log(`\n${total - fallos}/${total} pasaron${YA_ESTA ? "" : " (con la migración metida en cada transacción: la base no la tiene)"} (base: ${BASE}).`);
process.exit(fallos ? 1 : 0);
