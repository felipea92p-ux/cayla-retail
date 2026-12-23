#!/usr/bin/env node
/**
 * La etapa de una prenda del Taller: prenda por prenda y con las mismas respuestas (ADR-0756; migración
 * `20261223004000_etapa_de_prenda_desde_las_ordenes.sql`). CAYLA V2.
 *
 * EL PROBLEMA QUE CUIDA. `fn_productos_por_etapa` (ADR-0614) leía en producción 162 mil bloques para clasificar 7 prendas: armaba la lista de
 * todo el stock y de todos los movimientos de la red. Se reescribió para ir de las prendas con orden hacia afuera. Una reescritura así
 * puede fallar de dos formas que no se ven: cambiar una respuesta en un caso raro, o volver a leer de más con la respuesta intacta.
 *
 * QUÉ PRUEBA
 *   1. MISMA RESPUESTA. La función viva da, por md5 de su salida ordenada, lo mismo que la de antes (el cuerpo de `20261106014000`, recreado
 *      con otro nombre dentro de la transacción: es el mismo que el candado de la migración llama «main»), con una escena que pasa por cada
 *      rama de la regla y con cada forma de `p_ids` (nulo, vacío, uno, varios, uno sin orden, uno que no existe, con un nulo, repetidos).
 *   2. LA ESCENA MUERDE. Cada prenda de la escena cae en la etapa que dice ADR-0614: si las dos funciones devolvieran vacío, esto sale rojo.
 *   3. CONTROL DE LA RESPUESTA. Con una regla cambiada a propósito (no mirar el destino de un traslado), el md5 es otro.
 *   4. LA PUERTA. `fn_productos_aun_no_en_tienda` (lo que leen Vender, Apartados, Cambios, Buscar y Existencias) da lo mismo con la función
 *      de antes y con la de ahora, como líder y como integrante.
 *   5. RÁPIDA. Lee solo filas de `stock` y de `movimientos` de las prendas con orden: nunca más que las que esas prendas tienen, ni la
 *      primera vez ni con el plan ya guardado (la octava llamada). Se cuenta con el plan que Postgres elige solo, con 300 prendas SIN orden al
 *      lado que suman tanto stock y tantos movimientos como tenía producción el 2026-12-23 (10.800 y 21.600 filas). En una base de semilla
 *      las tablas caben en un par de páginas y le da lo mismo recorrerlas enteras: ahí la cuenta no dice nada, y así salió roja en el CI.
 *      CONTROL: una versión que arma la lista entera de lo que pasó por una tienda da la MISMA respuesta (mismo md5) y lee, además, todas
 *      las filas de las prendas sin orden. El md5 solo no cuida la velocidad; esta cuenta sí. Se imprime también cuánto lee la de antes.
 *   6. SIGUE SIENDO UNA REGLA. PL/pgSQL (en SQL la tienda web tardaba 3 s más: `20261106014000`), `security definer`, su `search_path`, y
 *      nadie de afuera la ejecuta.
 *   7. EL CANDADO. Desde el cuerpo de main, la migración deja el suyo; pegada dos veces, el mismo; sobre un cuerpo que no es ninguno de
 *      los dos, aborta sin tocar nada y lo dice.
 *
 * CÓMO. Cada caso corre en UNA transacción que termina en ROLLBACK: la base no cambia. La escena crea sus prendas adentro; toma además
 * hasta dos prendas que ya existen con stock en una tienda (en una copia con volumen, con un año de movimientos) y les abre una orden.
 * Si la base todavía tiene el cuerpo de main (aún no se pegó la migración), se pega adentro de la transacción: la base del CI ya la trae.
 * La única huella que queda es la del caso 5: sus filas deshechas ocupan sitio y su `analyze` deja la cuenta de filas aunque la transacción
 * se deshaga. Por eso ese caso termina con un `vacuum analyze` de las cuatro tablas que infló. Sin fechas fijas.
 *
 * USO
 *   pnpm pruebas:productos-por-etapa-rapida                  → contra la base `postgres` del stack local
 *   node scripts/pruebas/productos_por_etapa_rapida.mjs --base cayla_x [--contenedor supabase_db_x]
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");

const leer = (archivo) => readFileSync(join(RAIZ, "supabase", "migrations", archivo), "utf8");
// Dentro de la transacción de la prueba no hacen falta los topes de espera del pegado.
const sinTopes = (sql) => sql.replace(/^set lock_timeout.*$/gm, "").replace(/^reset lock_timeout;$/gm, "");
const MIGRACION = sinTopes(leer("20261223004000_etapa_de_prenda_desde_las_ordenes.sql"));
const DE_ANTES = leer("20261106014000_etapa_de_prenda_sin_replanear.sql");

// El cuerpo de main y el de la migración, como los llama su candado. Salen de su archivo: si alguien lo cambia, la prueba mira lo nuevo.
const MD5_MAIN = /c_md5_main constant text := '([0-9a-f]{32})'/.exec(MIGRACION)?.[1];
const MD5_NUEVO = /c_md5_nuevo constant text := '([0-9a-f]{32})'/.exec(MIGRACION)?.[1];
// La función de antes, tal cual está en su migración (la primera de las dos que define ese archivo).
const FUNCION_DE_ANTES = /create or replace function retail\.fn_productos_por_etapa\([\s\S]*?\n\$\$;/.exec(DE_ANTES)?.[0];
if (!MD5_MAIN || !MD5_NUEVO || !FUNCION_DE_ANTES) {
  console.log("✗ no se pudo leer el candado de la migración o la función de antes: ¿cambió la forma de esos archivos?");
  process.exit(1);
}
const conOtroNombre = (sql, nombre) => sql.replace("retail.fn_productos_por_etapa(", `${nombre}(`);

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de Tienda Trujillo (seed)

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  ).trim();
}
// No lanza: un caso que DEBE fallar (el candado) no es un error del script.
function correr(sql) {
  try {
    return { ok: true, salida: psql(sql) };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const elError = (mensaje) => mensaje.split("\n").find((l) => l.includes("ERROR")) ?? mensaje.split("\n")[0];

let casos = 0;
let fallas = 0;
function esperar(nombre, ok, detalle) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallas++;
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 12).join("\n    ")}`);
  }
}

const sesion = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';`;

// ¿La base ya tiene la migración? Si todavía tiene el cuerpo de main, se pega dentro de cada transacción.
const vivo = correr(`select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('retail.fn_productos_por_etapa(uuid[])');`);
if (!vivo.ok || !vivo.salida) {
  console.log(`✗ no se pudo leer retail.fn_productos_por_etapa en ${BASE} (contenedor ${CONTENEDOR})\n    ${vivo.ok ? "la función no existe" : elError(vivo.mensaje)}`);
  process.exit(1);
}
const PEGAR = vivo.salida === MD5_MAIN ? MIGRACION : "";

// ── La escena ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Una prenda por cada rama de la regla (ADR-0614), más hasta dos que ya existen con stock en una tienda (el Chaleco: en una tienda y con
// una orden abierta). `esperado` es la etapa que la regla dice; null = la función no la devuelve.
const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
\\o /dev/null
${PEGAR}
\\o
set local search_path = retail, public, extensions;
${sesion(FELIPE)}
${conOtroNombre(FUNCION_DE_ANTES, "pg_temp.etapa_de_antes")}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by nombre limit 1 \\gset
select id as tienda from retail.ubicaciones where tipo = 'tienda' and activo order by nombre limit 1 \\gset
select id as tienda2 from retail.ubicaciones where tipo = 'tienda' and activo order by nombre offset 1 limit 1 \\gset
insert into retail.ubicaciones (nombre, tipo, activo) values ('Almacén de la escena de etapas', 'almacen', true) returning id as almacen \\gset
create temp table escena (clave text primary key, producto_id uuid not null, esperado text) on commit drop;

create function pg_temp.modelo(p_clave text, p_variantes integer, p_esperado text) returns void language plpgsql as $f$
declare
  v_prod uuid;
begin
  insert into retail.productos (referencia, categoria_id)
    values ('Escena etapas ' || p_clave, (select c.id from retail.categorias c where retail.fn_categoria_entra_a_motores(c.id) order by c.nombre limit 1))
    returning id into v_prod;
  insert into retail.variantes (producto_id, precio, color_codigo, talla_id, activo)
    select v_prod, 50, (select codigo from retail.colores order by codigo limit 1), t.id, true
      from (select id from retail.tallas order by id limit p_variantes) t;
  insert into escena values (p_clave, v_prod, p_esperado);
end $f$;
-- La variante n de una prenda de la escena (por talla, para que sea siempre la misma).
create function pg_temp.variante(p_clave text, p_n integer default 1) returns uuid language sql as $f$
  select v.id from retail.variantes v join escena e on e.producto_id = v.producto_id where e.clave = p_clave order by v.talla_id offset p_n - 1 limit 1;
$f$;
create function pg_temp.orden(p_clave text, p_estado text) returns void language plpgsql as $f$
declare
  v_taller uuid := (select id from retail.ubicaciones where tipo = 'taller' and activo order by nombre limit 1);
begin
  if p_estado = 'terminada' then
    insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, inventariado_at)
      select v_taller, e.producto_id, 'terminada', 10, 10, now() from escena e where e.clave = p_clave;
  else
    insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan)
      select v_taller, e.producto_id, p_estado, 10 from escena e where e.clave = p_clave;
  end if;
end $f$;
create function pg_temp.stock(p_clave text, p_n integer, p_lugar uuid, p_cantidad integer) returns void language sql as $f$
  insert into retail.stock (variante_id, ubicacion_id, cantidad) values (pg_temp.variante(p_clave, p_n), p_lugar, p_cantidad);
$f$;

\\o /dev/null
select pg_temp.modelo('a_abierta_sin_nada', 3, 'en_produccion');
select pg_temp.orden('a_abierta_sin_nada', 'en_proceso');

select pg_temp.modelo('b_terminada_en_taller', 3, 'terminada');
select pg_temp.orden('b_terminada_en_taller', 'terminada');
select pg_temp.stock('b_terminada_en_taller', 2, :'taller', 10);

select pg_temp.modelo('c_terminada_en_tienda', 3, 'en_tienda');
select pg_temp.orden('c_terminada_en_tienda', 'terminada');
select pg_temp.stock('c_terminada_en_tienda', 3, :'tienda', 5);

select pg_temp.modelo('d_solo_anulada', 2, null);
select pg_temp.orden('d_solo_anulada', 'anulada');

select pg_temp.modelo('e_abierta_con_stock_en_taller', 2, 'terminada');
select pg_temp.orden('e_abierta_con_stock_en_taller', 'en_proceso');
select pg_temp.stock('e_abierta_con_stock_en_taller', 1, :'taller', 4);

select pg_temp.modelo('f_abierta_con_stock_en_tienda', 2, 'en_tienda');
select pg_temp.orden('f_abierta_con_stock_en_tienda', 'en_proceso');
select pg_temp.stock('f_abierta_con_stock_en_tienda', 2, :'tienda2', 66);

-- Sin stock hoy, pero pasó por una tienda: como origen (una venta) y como destino (el traslado al salir del Taller).
select pg_temp.modelo('g_paso_por_tienda_origen', 2, 'en_tienda');
select pg_temp.orden('g_paso_por_tienda_origen', 'en_proceso');
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo)
  values (pg_temp.variante('g_paso_por_tienda_origen', 2), :'tienda', 'salida', 1, 'venta de prueba');

select pg_temp.modelo('h_paso_por_tienda_destino', 2, 'en_tienda');
select pg_temp.orden('h_paso_por_tienda_destino', 'en_proceso');
insert into retail.movimientos (variante_id, ubicacion_id, ubicacion_destino_id, tipo, cantidad, motivo)
  values (pg_temp.variante('h_paso_por_tienda_destino', 1), :'taller', :'tienda2', 'traslado', 1, 'prueba');

select pg_temp.modelo('i_terminada_sin_nada', 2, null);
select pg_temp.orden('i_terminada_sin_nada', 'terminada');

select pg_temp.modelo('j_anulada_y_abierta', 2, 'en_produccion');
select pg_temp.orden('j_anulada_y_abierta', 'anulada');
select pg_temp.orden('j_anulada_y_abierta', 'en_proceso');

select pg_temp.modelo('k_stock_en_cero_en_tienda', 2, 'en_produccion');
select pg_temp.orden('k_stock_en_cero_en_tienda', 'en_proceso');
select pg_temp.stock('k_stock_en_cero_en_tienda', 1, :'tienda', 0);

select pg_temp.modelo('l_sin_variantes', 0, 'en_produccion');
select pg_temp.orden('l_sin_variantes', 'en_proceso');

select pg_temp.modelo('m_terminada_con_stock_en_cero_en_taller', 2, null);
select pg_temp.orden('m_terminada_con_stock_en_cero_en_taller', 'terminada');
select pg_temp.stock('m_terminada_con_stock_en_cero_en_taller', 1, :'taller', 0);

select pg_temp.modelo('n_en_taller_y_en_tienda', 3, 'en_tienda');
select pg_temp.orden('n_en_taller_y_en_tienda', 'terminada');
select pg_temp.stock('n_en_taller_y_en_tienda', 1, :'taller', 7);
select pg_temp.stock('n_en_taller_y_en_tienda', 2, :'tienda', 3);

-- Un almacén no es ni Taller ni tienda: ni su stock ni sus movimientos dicen nada de la etapa.
select pg_temp.modelo('o_abierta_solo_en_almacen', 2, 'en_produccion');
select pg_temp.orden('o_abierta_solo_en_almacen', 'en_proceso');
select pg_temp.stock('o_abierta_solo_en_almacen', 1, :'almacen', 9);
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo)
  values (pg_temp.variante('o_abierta_solo_en_almacen', 1), :'almacen', 'entrada', 9, 'prueba');

select pg_temp.modelo('p_terminada_solo_en_almacen', 2, null);
select pg_temp.orden('p_terminada_solo_en_almacen', 'terminada');
select pg_temp.stock('p_terminada_solo_en_almacen', 1, :'almacen', 9);

select pg_temp.modelo('q_en_taller_y_paso_por_tienda', 2, 'en_tienda');
select pg_temp.orden('q_en_taller_y_paso_por_tienda', 'terminada');
select pg_temp.stock('q_en_taller_y_paso_por_tienda', 1, :'taller', 10);
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo)
  values (pg_temp.variante('q_en_taller_y_paso_por_tienda', 2), :'tienda', 'salida', 1, 'venta de prueba');

select pg_temp.modelo('r_sin_orden_con_stock', 2, null);
select pg_temp.stock('r_sin_orden_con_stock', 1, :'tienda', 2);

select pg_temp.modelo('s_dos_ordenes_terminadas_en_taller', 2, 'terminada');
select pg_temp.orden('s_dos_ordenes_terminadas_en_taller', 'terminada');
select pg_temp.orden('s_dos_ordenes_terminadas_en_taller', 'terminada');
select pg_temp.stock('s_dos_ordenes_terminadas_en_taller', 1, :'taller', 1);

-- Prendas que YA existen con stock en una tienda (en una copia con volumen traen un año de movimientos) y una orden abierta. Si ya
-- tenían una orden, se quedan con la suya.
insert into escena
  select 'v_ya_en_tienda_' || row_number() over (order by p.id), p.id, 'en_tienda'
    from retail.productos p
   where p.id not in (select e.producto_id from escena e)
     and exists (select 1 from retail.variantes v
                   join retail.stock s on s.variante_id = v.id and s.cantidad > 0
                   join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'tienda'
                  where v.producto_id = p.id)
   order by p.id limit 2;
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan)
  select :'taller', e.producto_id, 'en_proceso', 10 from escena e where e.clave like 'v_ya_en_tienda_%';
\\o
`;

// md5 de la salida ordenada de una de las dos funciones, con un p_ids.
const HUELLA = `
create function pg_temp.huella(p_fn text, p_ids uuid[]) returns text language plpgsql as $f$
declare
  v text;
begin
  execute format('select md5(coalesce(string_agg(r.producto_id::text || %L || r.etapa, %L order by r.producto_id, r.etapa), %L)) || %L || count(*) from %s($1) r',
                 ':', ',', '', ' filas=', p_fn)
    into v using p_ids;
  return v;
end $f$;
`;
const VIVA = "retail.fn_productos_por_etapa";
const ANTES = "pg_temp.etapa_de_antes";

// ── 1, 2 y 3 · misma respuesta, la escena muerde, control ───────────────────────────────────────────────────────────────────────
{
  const CASOS_IDS = [
    ["nulo (todas)", "null"],
    ["vacío", "'{}'"],
    ["una en producción", "array[(select producto_id from escena where clave = 'a_abierta_sin_nada')]"],
    ["una terminada", "array[(select producto_id from escena where clave = 'b_terminada_en_taller')]"],
    ["una en tienda", "array[(select producto_id from escena where clave = 'c_terminada_en_tienda')]"],
    ["una con solo órdenes anuladas", "array[(select producto_id from escena where clave = 'd_solo_anulada')]"],
    ["una sin orden", "array[(select producto_id from escena where clave = 'r_sin_orden_con_stock')]"],
    ["una que no existe", "array['00000000-0000-4000-8000-00000000abcd'::uuid]"],
    ["una que ya estaba en una tienda", "(select array_agg(producto_id) from escena where clave = 'v_ya_en_tienda_1')"],
    ["varias", "(select array_agg(producto_id) from escena where clave in ('a_abierta_sin_nada', 'c_terminada_en_tienda', 'g_paso_por_tienda_origen', 'i_terminada_sin_nada', 'o_abierta_solo_en_almacen'))"],
    ["varias con una sin orden", "(select array_agg(producto_id) from escena where clave in ('b_terminada_en_taller', 'r_sin_orden_con_stock', 'h_paso_por_tienda_destino'))"],
    ["con un nulo adentro", "(select array[null::uuid] || array_agg(producto_id) from escena where clave in ('e_abierta_con_stock_en_taller', 'f_abierta_con_stock_en_tienda'))"],
    ["repetidas", "(select array[producto_id, producto_id, producto_id] from escena where clave = 'q_en_taller_y_paso_por_tienda')"],
    ["toda la escena", "(select array_agg(producto_id) from escena)"],
  ];
  // La regla cambiada a propósito: la función de antes sin mirar el destino del traslado (la prenda «h» deja de estar en tienda).
  const ROTA = conOtroNombre(FUNCION_DE_ANTES, "pg_temp.etapa_rota").replace("u.id in (m.ubicacion_id, m.ubicacion_destino_id)", "u.id in (m.ubicacion_id)");
  const r = correr(`${PRELUDIO}${HUELLA}
${ROTA}
select (select md5(p.prosrc) from pg_proc p where p.pronamespace = pg_my_temp_schema() and p.proname = 'etapa_de_antes');
${CASOS_IDS.map(([, ids]) => `select pg_temp.huella('${ANTES}', ${ids}) || '~' || pg_temp.huella('${VIVA}', ${ids});`).join("\n")}
select coalesce(string_agg(e.clave || ': esperaba ' || coalesce(e.esperado, 'nada') || ' y salió ' || coalesce(r.etapa, 'nada'), '; ' order by e.clave), '')
  from escena e left join ${VIVA}() r on r.producto_id = e.producto_id
 where e.esperado is distinct from r.etapa;
select (select count(*) from escena) || '/' || (select count(distinct esperado) from escena where esperado is not null) || '/' || (select count(*) from escena where clave like 'v_ya_en_tienda_%');
select pg_temp.huella('pg_temp.etapa_rota', null) || '~' || pg_temp.huella('${VIVA}', null);
rollback;`);
  if (!r.ok) {
    esperar("la escena se arma y las dos funciones responden", false, elError(r.mensaje));
  } else {
    const lineas = r.salida.split("\n");
    const [md5Antes, ...resto] = lineas;
    esperar(
      "la función de antes con la que se compara es el cuerpo que el candado llama «main»",
      md5Antes === MD5_MAIN,
      `md5 de la de antes: ${md5Antes}; el candado espera ${MD5_MAIN}`,
    );
    CASOS_IDS.forEach(([nombre], k) => {
      const [antes, viva] = (resto[k] ?? "").split("~");
      esperar(`misma respuesta que antes con p_ids ${nombre} (${viva ?? "sin respuesta"})`, !!antes && antes === viva, `antes: ${antes}\nahora: ${viva}`);
    });
    const distintas = resto[CASOS_IDS.length];
    esperar("cada prenda de la escena cae en la etapa que dice la regla (ADR-0614)", distintas === "", distintas);
    const [prendas, etapas, yaEnTienda] = (resto[CASOS_IDS.length + 1] ?? "").split("/").map(Number);
    esperar(
      `la escena muerde: ${prendas} prendas, las tres etapas, y ${yaEnTienda} que ya estaban en una tienda`,
      prendas >= 19 && etapas === 3,
      `prendas ${prendas}, etapas distintas ${etapas}`,
    );
    const [rota, viva] = (resto[CASOS_IDS.length + 2] ?? "").split("~");
    esperar("control: con una regla cambiada a propósito (sin mirar el destino del traslado) el md5 es otro", !!rota && !!viva && rota !== viva, `rota: ${rota}\nviva: ${viva}`);
  }
}

// ── 4 · la puerta que lee la web, con la función de antes y con la de ahora, como líder y como integrante ─────────────────────────────
{
  const PUERTA = `(select md5(coalesce(string_agg(e.producto_id::text || ':' || e.etapa, ',' order by e.producto_id), '')) || ' filas=' || count(*) from retail.fn_productos_aun_no_en_tienda() e)`;
  const comoCuenta = (auth) => `${sesion(auth)}\nset local role authenticated;\nselect ${PUERTA};\nreset role;`;
  // La de ahora queda guardada con otro nombre; la viva pasa a ser la de antes; y al final vuelve la de ahora.
  const r = correr(`${PRELUDIO}
${comoCuenta(FELIPE)}
${comoCuenta(MICAELA)}
create temp table la_de_ahora on commit drop as select pg_get_functiondef('retail.fn_productos_por_etapa(uuid[])'::regprocedure) as def;
${FUNCION_DE_ANTES}
${comoCuenta(FELIPE)}
${comoCuenta(MICAELA)}
do $volver$ begin execute (select def from la_de_ahora); end $volver$;
rollback;`);
  if (!r.ok) {
    esperar("la puerta responde con las dos funciones", false, elError(r.mensaje));
  } else {
    const [liderAhora, integranteAhora, liderAntes, integranteAntes] = r.salida.split("\n");
    esperar(`fn_productos_aun_no_en_tienda, como líder: lo mismo con la de antes y con la de ahora (${liderAhora})`, !!liderAhora && liderAhora === liderAntes, `antes: ${liderAntes}\nahora: ${liderAhora}`);
    esperar(`y como integrante (${integranteAhora})`, !!integranteAhora && integranteAhora === integranteAntes, `antes: ${integranteAntes}\nahora: ${integranteAhora}`);
    esperar("la puerta trae prendas que esconder (si viniera vacía, la comparación no diría nada)", !/ filas=0$/.test(liderAhora ?? " filas=0"), liderAhora);
  }
}

// ── 5 · rápida: lee solo filas de las prendas con orden ─────────────────────────────────────────────────────────────────────────────
{
  // La versión que arma la lista entera de lo que pasó por una tienda: la misma regla y la misma respuesta, pero la tercera pregunta ya
  // no se hace prenda por prenda. Es lo que Postgres hacía en producción con la función de antes.
  const LISTA_ENTERA = `
create function pg_temp.etapa_lista_entera(p_ids uuid[] default null)
returns table (producto_id uuid, etapa text)
language plpgsql stable security definer set search_path = retail, public
as $$
#variable_conflict use_column
begin
  return query
  with con_orden as materialized (
    select o.producto_id, bool_or(o.estado = 'en_proceso') as abierta
    from retail.producciones o
    where o.estado <> 'anulada' and (p_ids is null or o.producto_id = any (p_ids))
    group by o.producto_id
  ),
  leida as materialized (
    select c.producto_id, c.abierta, t.en_taller, coalesce(a.llego, b.llego, false) as llego_a_tienda
    from con_orden c
    left join lateral (
      select true as en_taller from retail.variantes v
        join retail.stock s on s.variante_id = v.id and s.cantidad > 0
        join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'taller'
       where v.producto_id = c.producto_id limit 1
    ) t on true
    left join lateral (
      select true as llego from retail.variantes v
        join retail.stock s on s.variante_id = v.id and s.cantidad > 0
        join retail.ubicaciones u on u.id = s.ubicacion_id and u.tipo = 'tienda'
       where v.producto_id = c.producto_id limit 1
    ) a on true
    left join lateral (
      select true as llego
       where c.producto_id = any (array(
               select v.producto_id from retail.variantes v
                 join retail.movimientos m on m.variante_id = v.id
                 join retail.ubicaciones u on u.id in (m.ubicacion_id, m.ubicacion_destino_id) and u.tipo = 'tienda'))
    ) b on a.llego is null
  )
  select l.producto_id,
         case when l.llego_a_tienda then 'en_tienda' when coalesce(l.en_taller, false) then 'terminada' else 'en_produccion' end
  from leida l
  where l.llego_a_tienda or coalesce(l.en_taller, false) or l.abierta;
end
$$;`;
  // Cuántas filas de `stock` y de `movimientos` leyó una consulta (lo cuenta Postgres por tabla, dentro de la transacción).
  const MEDIDOR = `
create function pg_temp.filas_leidas(p_sql text) returns bigint language plpgsql as $f$
declare
  v_antes bigint;
  v_despues bigint;
begin
  select coalesce(sum(coalesce(seq_tup_read, 0) + coalesce(idx_tup_fetch, 0)), 0) into v_antes
    from pg_stat_xact_user_tables where schemaname = 'retail' and relname in ('movimientos', 'stock');
  execute p_sql;
  select coalesce(sum(coalesce(seq_tup_read, 0) + coalesce(idx_tup_fetch, 0)), 0) into v_despues
    from pg_stat_xact_user_tables where schemaname = 'retail' and relname in ('movimientos', 'stock');
  return v_despues - v_antes;
end $f$;
create function pg_temp.bloques(p_sql text) returns text language plpgsql as $f$
declare
  v_plan jsonb;
begin
  execute p_sql;
  execute 'explain (analyze, buffers, format json) ' || p_sql into v_plan;
  return (coalesce((v_plan -> 0 -> 'Plan' ->> 'Shared Hit Blocks')::bigint, 0) + coalesce((v_plan -> 0 -> 'Plan' ->> 'Shared Read Blocks')::bigint, 0))
         || ' bloques, ' || round((v_plan -> 0 ->> 'Execution Time')::numeric, 1) || ' ms';
end $f$;`;
  // El tope: las filas de stock (dos preguntas las miran) y de movimientos de las prendas con una orden viva. Y el volumen: 300 prendas SIN
  // orden, sin disparadores (son filas de relleno) y con sus estadísticas al día, para que Postgres elija como en producción.
  const LLAMAR = (n) => `do $llamar$ begin for i in 1..${n} loop perform count(*) from ${VIVA}(); end loop; end $llamar$;`;
  const r = correr(`${PRELUDIO}${HUELLA}${LISTA_ENTERA}${MEDIDOR}
select (select 2 * count(*) from retail.stock s join retail.variantes v on v.id = s.variante_id
         where v.producto_id in (select o.producto_id from retail.producciones o where o.estado <> 'anulada'))
     + (select count(*) from retail.movimientos m join retail.variantes v on v.id = m.variante_id
         where v.producto_id in (select o.producto_id from retail.producciones o where o.estado <> 'anulada')) as tope \\gset
set local session_replication_role = replica;
create temp table ruido on commit drop as select gen_random_uuid() as id, n from generate_series(1, 300) n;
insert into retail.productos (id, referencia, categoria_id)
  select r.id, 'Ruido de la prueba ' || r.n, (select c.id from retail.categorias c order by c.nombre limit 1) from ruido r;
insert into retail.variantes (producto_id, precio, color_codigo, talla_id)
  select r.id, 50, c.codigo, t.id
    from ruido r
    cross join (select codigo from retail.colores order by codigo limit 3) c
    cross join (select id from retail.tallas order by id limit 4) t;
insert into retail.stock (variante_id, ubicacion_id, cantidad)
  select v.id, u.id, 3 from retail.variantes v join ruido r on r.id = v.producto_id
   cross join (values (:'tienda'::uuid), (:'tienda2'::uuid), (:'taller'::uuid)) u(id);
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo)
  select v.id, case when n.n % 2 = 0 then :'tienda'::uuid else :'tienda2'::uuid end, 'salida', 1, 'ruido de la prueba'
    from retail.variantes v join ruido r on r.id = v.producto_id cross join generate_series(1, 6) n(n);
set local session_replication_role = origin;
analyze retail.productos;
analyze retail.variantes;
analyze retail.stock;
analyze retail.movimientos;
select :tope;
select pg_temp.filas_leidas('select count(*) from ${VIVA}()');
${LLAMAR(6)}
select pg_temp.filas_leidas('select count(*) from ${VIVA}()');
select pg_temp.filas_leidas('select count(*) from pg_temp.etapa_lista_entera()');
select pg_temp.huella('pg_temp.etapa_lista_entera', null) || '~' || pg_temp.huella('${VIVA}', null);
-- Informativo: dependen de la máquina y de lo que Postgres crea sobre las órdenes.
select pg_temp.bloques('select count(*) from ${VIVA}()');
select pg_temp.filas_leidas('select count(*) from pg_temp.etapa_de_antes()') || ' filas, ' || pg_temp.bloques('select count(*) from pg_temp.etapa_de_antes()');
rollback;`);
  // Las filas deshechas ocupan sitio hasta que alguien limpia: se devuelve la base a su tamaño y a sus estadísticas.
  const limpio = correr("vacuum analyze retail.productos, retail.variantes, retail.stock, retail.movimientos;");
  if (!limpio.ok) console.log(`  (no se pudo limpiar el volumen de la prueba: ${elError(limpio.mensaje)})`);
  if (!r.ok) {
    esperar("se puede contar lo que lee la función", false, elError(r.mensaje));
  } else {
    const [tope, viva, octava, entera, huellas, informativo, antes] = r.salida.split("\n");
    const [md5Entera, md5Viva] = (huellas ?? "").split("~");
    esperar(
      `rápida: con 300 prendas sin orden al lado lee ${viva} filas de stock y movimientos, y las prendas con orden tienen ${tope} (${informativo}; la de antes, ${antes})`,
      Number(tope) > 0 && Number(viva) <= Number(tope),
      `leyó ${viva} filas y el tope son ${tope}: está leyendo filas de prendas sin orden`,
    );
    esperar(
      `y con el plan ya guardado (la octava llamada seguida), ${octava}`,
      Number(octava) > 0 && Number(octava) <= Number(tope),
      `leyó ${octava} filas y el tope son ${tope}: el plan guardado lee filas de prendas sin orden`,
    );
    esperar(
      `control: la versión que arma la lista entera da la misma respuesta y lee ${entera} filas, más que el tope`,
      !!md5Entera && md5Entera === md5Viva && Number(entera) > Number(tope),
      `md5 lista entera ${md5Entera}, md5 viva ${md5Viva}; leyó ${entera} con tope ${tope}`,
    );
  }
}

// ── 6 · sigue siendo una regla ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const r = correr(`begin;
set local search_path = retail, public, extensions;
\\o /dev/null
${PEGAR}
\\o
select l.lanname || '|' || p.prosecdef::text || '|' || coalesce(array_to_string(p.proconfig, ';'), '-') || '|' || p.provolatile::text
       || '|' || has_function_privilege('authenticated', p.oid, 'execute')::text || '|' || has_function_privilege('anon', p.oid, 'execute')::text
       || '|' || pg_get_function_result(p.oid) || '|' || pg_get_function_arguments(p.oid)
  from pg_proc p join pg_language l on l.oid = p.prolang
 where p.oid = 'retail.fn_productos_por_etapa(uuid[])'::regprocedure;
rollback;`);
  const esperado = "plpgsql|true|search_path=retail, public|s|false|false|TABLE(producto_id uuid, etapa text)|p_ids uuid[] DEFAULT NULL::uuid[]";
  esperar(
    "sigue siendo una regla: PL/pgSQL, security definer con su search_path, estable, la misma firma, y nadie de afuera la ejecuta",
    r.ok && r.salida === esperado,
    r.ok ? `obtenido: ${r.salida}\nesperado: ${esperado}` : elError(r.mensaje),
  );
}

// ── 7 · el candado ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const MD5_VIVO = `select md5(p.prosrc) from pg_proc p where p.oid = 'retail.fn_productos_por_etapa(uuid[])'::regprocedure;`;
  // Desde el cuerpo de main (se vuelve a él adentro: así el caso no depende de qué tenga hoy la base).
  const desdeMain = correr(`begin;
set local search_path = retail, public, extensions;
${FUNCION_DE_ANTES}
${MD5_VIVO}
\\o /dev/null
${MIGRACION}
\\o
${MD5_VIVO}
\\o /dev/null
${MIGRACION}
\\o
${MD5_VIVO}
rollback;`);
  if (!desdeMain.ok) {
    esperar("la migración se pega sobre el cuerpo de main", false, elError(desdeMain.mensaje));
  } else {
    const [antes, una, dos] = desdeMain.salida.split("\n");
    esperar("el candado conoce el cuerpo de main (el de 20261106014000)", antes === MD5_MAIN, `md5 al volver a main: ${antes}; el candado espera ${MD5_MAIN}`);
    esperar("desde el cuerpo de main, la migración deja el suyo", una === MD5_NUEVO, `quedó ${una}; el candado dice ${MD5_NUEVO}`);
    esperar("pegada dos veces, queda el mismo", dos === MD5_NUEVO, `quedó ${dos}`);
  }
  const ajeno = correr(`begin;
set local search_path = retail, public, extensions;
${FUNCION_DE_ANTES.replace("Una orden anulada no cuenta", "Un parche en vivo que nadie anotó")}
\\o /dev/null
${MIGRACION}
\\o
rollback;`);
  esperar(
    "sobre un cuerpo que no es el de main ni el suyo, aborta y lo dice",
    !ajeno.ok && /tiene otro cuerpo en esta base/.test(ajeno.mensaje),
    ajeno.ok ? "se pegó encima de un cuerpo ajeno" : elError(ajeno.mensaje),
  );
}

console.log(
  `\n${casos - fallas}/${casos} casos en verde${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE}${PEGAR ? "; la migración se pegó dentro de cada transacción: esta base aún no la tenía" : ""})`,
);
process.exit(fallas ? 1 : 0);
