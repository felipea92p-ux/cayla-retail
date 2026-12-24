#!/usr/bin/env node
/**
 * Catálogo ▸ Productos en un viaje: `retail.fn_productos_pagina` devuelve la página y los conteos, y cada parte es EXACTAMENTE lo que hoy
 * devuelven `fn_productos_listado` y `fn_productos_facetas` (ADR-0756; migración `20261223005000_productos_pagina_en_un_viaje.sql`). CAYLA V2.
 *
 * EL PROBLEMA QUE CUIDA. La función nueva calcula el filtro del catálogo una vez y arma las dos respuestas con la regla de cada función,
 * copiada tal cual adentro. Las dos de antes siguen vivas (son el respaldo de la web y las llaman otras pruebas). Si alguien cambia una
 * regla en una y no en la copia, la pantalla mostraría una cosa u otra según qué camino tomó. Las dos de antes son aquí el oráculo.
 *
 * QUÉ PRUEBA
 *   1. CADA PARTE ES IDÉNTICA. `fn_productos_pagina(…) -> 'listado'` son las filas de `fn_productos_listado(…)`, en su orden y con sus
 *      nombres; `-> 'facetas'` es el JSON de `fn_productos_facetas(…)`. Con los mismos argumentos: sin filtros, con búsqueda, por categoría,
 *      con y sin descontinuadas, cada página del paginado (y la que ya no existe), por empresa, por marca y proveedor (y «sin»), colores,
 *      familias, tallas, temporada, lo que falta en la ficha, precio, las cinco disponibilidades y los seis órdenes; con la sede elegida y
 *      sin ella; como líder y como integrante. La escena trae prendas en cada etapa del Taller (ADR-0614): en producción y terminada no
 *      salen por ningún camino; en tienda, sí.
 *   2. LA COMPARACIÓN MUERDE. Las respuestas son distintas entre sí, traen filas, y la escena tiene varias páginas.
 *   3. CONTROLES. Con una regla cambiada a propósito en la copia (el orden por precio; el stock de la sede) la parte que toca sale
 *      distinta. Y si alguien cambia `fn_productos_facetas` sin cambiar la copia, también.
 *   4. LA COPIA ES EL TEXTO VIVO. La cadena de cada función está tal cual dentro de `fn_productos_pagina`: quien parche una, parcha la otra
 *      con el mismo texto (y esta prueba le dice cuál falta).
 *   5. EL FILTRO, UNA VEZ. Por la función nueva, `fn_productos_filtro` y la etapa de las prendas corren una vez; por las dos de antes, dos.
 *   6. ES UNA PUERTA COMO SUS VECINAS. `security definer`, su `search_path`, plan a medida; la llama `authenticated` y no `anon`; sin
 *      sesión de retail no lee; rechaza lo mismo que la lista, con el mismo mensaje.
 *   7. LA MIGRACIÓN se pega dos veces; si una de las dos funciones de antes tiene otro cuerpo, o la nueva ya existe con otro, aborta.
 *
 * CÓMO. Cada bloque corre en UNA transacción (`repeatable read`: las tres funciones ven la misma foto) que termina en ROLLBACK. La escena
 * crea sus prendas adentro, con «zqpagina» en el nombre para poder mirarlas solas. Si la base todavía no tiene la función (aún no se pegó
 * la migración), se pega adentro: la base del CI ya la trae. Sin `analyze` y sin fechas fijas.
 *
 * USO
 *   pnpm pruebas:productos-pagina                    → contra la base `postgres` del stack local
 *   node scripts/pruebas/productos_pagina.mjs --base cayla_x [--contenedor supabase_db_x]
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

const sinTopes = (sql) => sql.replace(/^set lock_timeout.*$/gm, "").replace(/^reset lock_timeout;$/gm, "");
const MIGRACION = sinTopes(readFileSync(join(RAIZ, "supabase", "migrations", "20261223005000_productos_pagina_en_un_viaje.sql"), "utf8"));

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de Tienda Trujillo (seed)
const CAYLA = "ca71a000-0000-4000-8000-000000000001";
const CLAURE = "c1a07e00-0000-4000-8000-000000000002";
const PAGINA = "retail.fn_productos_pagina(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid)";
const LISTADO = "retail.fn_productos_listado(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid)";
const FACETAS = "retail.fn_productos_facetas(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, uuid)";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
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

// ¿La base ya tiene la función? Si no, la migración se pega dentro de cada transacción.
const hay = correr(`select to_regprocedure('${PAGINA}') is not null;`);
if (!hay.ok) {
  console.log(`✗ no se pudo hablar con la base ${BASE} (contenedor ${CONTENEDOR})\n    ${elError(hay.mensaje)}`);
  process.exit(1);
}
const PEGAR = hay.salida === "t" ? "" : `\\o /dev/null\n${MIGRACION}\n\\o\n`;

// ── La escena ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Prendas con «zqpagina» en el nombre, para mirarlas solas con el buscador. Cada una toma una categoría activa y una pareja
// marca–proveedor ya registrada (`marca_proveedores`: la base no deja otra), por turno. `sede` es la tienda elegida arriba; `otra`,
// una tienda distinta.
const PRELUDIO = `
set client_min_messages = warning;
begin isolation level repeatable read;
set local search_path = retail, public, extensions;
${PEGAR}
set local search_path = retail, public, extensions;
${sesion(FELIPE)}
select id as sede from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as otra from retail.ubicaciones where tipo = 'tienda' and activo and nombre <> 'Tienda Trujillo' order by nombre limit 1 \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by nombre limit 1 \\gset
create temp table escena (clave text primary key, producto_id uuid not null) on commit drop;

-- Una prenda de la escena: sus variantes son las primeras «p_tallas» tallas por los primeros «p_colores» colores; cada color cuesta 5 más.
create function pg_temp.prenda(p_clave text, p_tallas integer, p_colores integer, p_precio numeric, p_de integer default 1, p_activas boolean default true)
returns uuid language plpgsql as $f$
declare
  v_prod uuid;
  v_categorias integer := greatest((select count(*) from retail.categorias where activo), 1);
  v_parejas integer := greatest((select count(*) from retail.marca_proveedores), 1);
begin
  insert into retail.productos (referencia, categoria_id, marca_id, proveedor_id)
    values ('Zqpagina ' || p_clave,
            (select c.id from retail.categorias c where c.activo order by c.nombre, c.id offset (p_de - 1) % v_categorias limit 1),
            (select mp.marca_id from retail.marca_proveedores mp order by mp.marca_id, mp.proveedor_id offset (p_de - 1) % v_parejas limit 1),
            (select mp.proveedor_id from retail.marca_proveedores mp order by mp.marca_id, mp.proveedor_id offset (p_de - 1) % v_parejas limit 1))
    returning id into v_prod;
  insert into retail.variantes (producto_id, precio, color_codigo, talla_id, activo)
    select v_prod, p_precio + 5 * (c.n - 1), c.codigo, t.id, p_activas
      from (select id, row_number() over (order by id) as n from retail.tallas) t
      cross join (select codigo, row_number() over (order by codigo) as n from retail.colores where activo) c
     where t.n <= p_tallas and c.n <= p_colores;
  insert into escena values (p_clave, v_prod);
  return v_prod;
end $f$;
create function pg_temp.variante(p_clave text, p_n integer default 1) returns uuid language sql as $f$
  select v.id from retail.variantes v join escena e on e.producto_id = v.producto_id where e.clave = p_clave order by v.color_codigo, v.talla_id offset p_n - 1 limit 1;
$f$;
create function pg_temp.stock(p_clave text, p_n integer, p_lugar uuid, p_cantidad integer) returns void language sql as $f$
  insert into retail.stock (variante_id, ubicacion_id, cantidad) values (pg_temp.variante(p_clave, p_n), p_lugar, p_cantidad);
$f$;

\\o /dev/null
-- Dos colores y dos tallas, con poco stock, ventas recientes y un mínimo alto: cae en «bajo» y en «pedir a proveedor».
select pg_temp.prenda('uno', 2, 2, 50, 1);
select pg_temp.stock('uno', 1, :'sede', 1);
select pg_temp.stock('uno', 2, :'otra', 1);
update retail.productos set stock_minimo = 10, temporada = 'verano' where id = (select producto_id from escena where clave = 'uno');
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (pg_temp.variante('uno', 1), :'sede', 'salida', 3, 'venta');
insert into retail.codigos_barras (variante_id, codigo) values (pg_temp.variante('uno', 1), 'ZQPAGINA0001');
-- Solo en la otra tienda: «sin stock en la sede».
select pg_temp.prenda('dos', 1, 1, 120, 2);
select pg_temp.stock('dos', 1, :'otra', 5);
update retail.productos set marca_id = null, proveedor_id = null where id = (select producto_id from escena where clave = 'dos');
-- Descontinuada, con stock en la sede.
select pg_temp.prenda('tres', 1, 2, 80, 3);
select pg_temp.stock('tres', 1, :'sede', 2);
update retail.productos set estado = 'descontinuado' where id = (select producto_id from escena where clave = 'tres');
-- Con todas sus tallas apagadas: sigue en la lista (para poder reactivarla) y su stock no cuenta.
select pg_temp.prenda('cuatro', 2, 1, 65, 4, false);
select pg_temp.stock('cuatro', 1, :'sede', 3);
-- Las tres etapas del Taller (ADR-0614): en producción y terminada no son del catálogo todavía; en tienda, sí.
select pg_temp.prenda('cinco en produccion', 1, 1, 70, 5);
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) select :'taller', producto_id, 'en_proceso', 10 from escena where clave = 'cinco en produccion';
select pg_temp.prenda('seis terminada', 1, 1, 70, 6);
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, inventariado_at)
  select :'taller', producto_id, 'terminada', 10, 10, now() from escena where clave = 'seis terminada';
select pg_temp.stock('seis terminada', 1, :'taller', 10);
select pg_temp.prenda('siete en tienda', 1, 1, 75, 7);
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) select :'taller', producto_id, 'en_proceso', 10 from escena where clave = 'siete en tienda';
select pg_temp.stock('siete en tienda', 1, :'sede', 4);
-- De la otra empresa y sin stock en ninguna parte: «sin stock en ninguna».
select pg_temp.prenda('ocho', 1, 1, 90, 8);
update retail.productos set empresa_id = '${CLAURE}' where id = (select producto_id from escena where clave = 'ocho');
-- De prueba: no se vende, así que no cuenta para las alertas.
select pg_temp.prenda('nueve', 1, 1, 55, 9);
update retail.productos set es_prueba = true where id = (select producto_id from escena where clave = 'nueve');
-- Tres más, para que haya varias páginas y tramos de precio (hacen falta cuatro prendas).
select pg_temp.prenda('diez', 1, 1, 55, 10);
select pg_temp.stock('diez', 1, :'sede', 6);
select pg_temp.prenda('once', 1, 1, 95, 11);
select pg_temp.stock('once', 1, :'sede', 6);
select pg_temp.prenda('doce', 1, 1, 140, 12);
select pg_temp.stock('doce', 1, :'otra', 6);
\\o
select codigo as color1 from retail.colores where activo order by codigo limit 1 \\gset
select codigo as color2 from retail.colores where activo order by codigo offset 1 limit 1 \\gset
select familia_color as familia from retail.colores where codigo = :'color1' \\gset
select id as talla1 from retail.tallas order by id limit 1 \\gset
select categoria_id as cat from retail.productos where id = (select producto_id from escena where clave = 'uno') \\gset
select coalesce((select marca_id::text from retail.productos where id = (select producto_id from escena where clave = 'uno')), '00000000-0000-0000-0000-000000000000') as marca \\gset
`;

// Compara las tres funciones con los mismos argumentos y dice, parte por parte, si la nueva da lo mismo. Las filas se comparan en su
// orden; si dos variantes de una prenda empatan en talla y color (el orden de la lista no las distingue), se comparan sin ese empate.
const COMPARAR = `
create function pg_temp.comparar(p_filtros text, p_pagina text default '', p_fn text default 'retail.fn_productos_pagina') returns text language plpgsql as $f$
declare
  v_listado jsonb;
  v_facetas jsonb;
  v_pagina jsonb;
  v_args text := concat_ws(', ', nullif(p_filtros, ''), nullif(p_pagina, ''));
  v_filas text;
begin
  execute format('select coalesce(jsonb_agg(to_jsonb(l) - %L order by l.ordinality), %L::jsonb) from retail.fn_productos_listado(%s) with ordinality l', 'ordinality', '[]', v_args) into v_listado;
  execute format('select retail.fn_productos_facetas(%s)', p_filtros) into v_facetas;
  execute format('select %s(%s)', p_fn, v_args) into v_pagina;
  v_filas := case
    when (v_pagina -> 'listado') = v_listado then 'IGUAL'
    when pg_temp.sin_empates(v_pagina -> 'listado') = pg_temp.sin_empates(v_listado) then 'IGUAL'
    else 'DISTINTO' end;
  return v_filas || '|' || jsonb_array_length(v_listado) || '|' || left(md5(v_listado::text), 8)
         || '|' || case when (v_pagina -> 'facetas') = v_facetas then 'IGUAL' else 'DISTINTO' end
         || '|' || coalesce(v_facetas ->> 'total', '?') || '|' || left(md5(v_facetas::text), 8)
         || '|' || (select string_agg(k, ',' order by k) from jsonb_object_keys(v_pagina) k)
         || '|' || coalesce((v_listado -> 0 ->> 'total_productos'), '0');
end $f$;
-- Las filas en el orden de sus prendas y, dentro de cada prenda, por talla, color y variante: el mismo orden salvo donde la lista empata.
create function pg_temp.sin_empates(p_filas jsonb) returns jsonb language sql as $f$
  select coalesce(jsonb_agg(x.fila order by x.primera, x.fila ->> 'talla', x.fila ->> 'color_codigo', x.fila ->> 'variante_id'), '[]'::jsonb)
    from (select f.fila, min(f.n) over (partition by f.fila ->> 'producto_id') as primera
            from jsonb_array_elements(p_filas) with ordinality f(fila, n)) x;
$f$;
grant execute on function pg_temp.comparar(text, text, text) to authenticated;
grant execute on function pg_temp.sin_empates(jsonb) to authenticated;
`;

// Los casos: [nombre, filtros, lo de la lista]. `Z` = solo la escena (búsqueda), con la sede elegida y de a 3 por página.
const SEDE = "p_ubicacion_id => :'sede'";
const Z = `p_busqueda => 'zqpagina', ${SEDE}`;
const DE_A_3 = (pagina = 1, orden = null) => `p_pagina => ${pagina}, p_por_pagina => 3${orden ? `, p_orden => '${orden}'` : ""}`;
const CASOS = [
  // El catálogo entero, como se entra a la pantalla.
  ["sin filtros ni sede (CAYLA Global)", "", "p_pagina => 1, p_por_pagina => 20"],
  ["activas con la sede elegida, página 1 (como abre la pantalla)", `p_estado => 'activo', ${SEDE}`, "p_pagina => 1, p_por_pagina => 20"],
  ["activas con la sede elegida, página 2", `p_estado => 'activo', ${SEDE}`, "p_pagina => 2, p_por_pagina => 20"],
  ["por categoría", `p_estado => 'activo', ${SEDE}, p_categoria_id => :'cat'`, "p_pagina => 1, p_por_pagina => 20"],
  ["solo descontinuadas", `p_estado => 'descontinuado', ${SEDE}`, "p_pagina => 1, p_por_pagina => 20"],
  // La escena, página por página (son diez prendas a la vista, de a 3: cuatro páginas, y una que ya no existe).
  ["búsqueda, activas y descontinuadas, página 1", Z, DE_A_3(1)],
  ["búsqueda, página 2", Z, DE_A_3(2)],
  ["búsqueda, página 3", Z, DE_A_3(3)],
  ["búsqueda, página 4", Z, DE_A_3(4)],
  ["búsqueda, una página que ya no existe", Z, DE_A_3(9)],
  ["búsqueda sin sede", "p_busqueda => 'zqpagina'", DE_A_3(1)],
  ["búsqueda, solo activas", `${Z}, p_estado => 'activo'`, DE_A_3(1)],
  ["búsqueda, solo descontinuadas", `${Z}, p_estado => 'descontinuado'`, DE_A_3(1)],
  ["búsqueda de dos palabras", `p_busqueda => 'zqpagina uno', ${SEDE}`, DE_A_3(1)],
  ["búsqueda que no encuentra nada", `p_busqueda => 'zqpaginaquenoexiste', ${SEDE}`, DE_A_3(1)],
  // Por empresa (ADR-0467).
  ["empresa CAYLA", `${Z}, p_empresa_id => '${CAYLA}'`, DE_A_3(1)],
  ["empresa CLAURE", `${Z}, p_empresa_id => '${CLAURE}'`, DE_A_3(1)],
  // Las cinco disponibilidades (las de la red paginan distinto: se mira también su página 2).
  ["hay en la sede", `${Z}, p_disponibilidad => 'en_sede'`, DE_A_3(1)],
  ["sin stock en la sede", `${Z}, p_disponibilidad => 'sin_sede'`, DE_A_3(1)],
  ["sin stock en ninguna", `${Z}, p_disponibilidad => 'sin_red'`, DE_A_3(1)],
  ["sin stock en ninguna, página 2", `${Z}, p_disponibilidad => 'sin_red'`, DE_A_3(2)],
  ["stock bajo", `${Z}, p_disponibilidad => 'bajo'`, DE_A_3(1)],
  ["pedir a proveedor", `${Z}, p_disponibilidad => 'reponer'`, DE_A_3(1)],
  ["pedir a proveedor sin sede", "p_busqueda => 'zqpagina', p_disponibilidad => 'reponer'", DE_A_3(1)],
  // Los seis órdenes.
  ...["precio_asc", "precio_desc", "recientes", "antiguos", "vendidos_desc", "vendidos_asc"].map((o) => [`orden ${o}`, Z, DE_A_3(1, o)]),
  ["orden precio_asc, página 2", Z, DE_A_3(2, "precio_asc")],
  // Lo que se exige a UNA misma variante.
  ["un color", `${Z}, p_colores => array[:'color1']`, DE_A_3(1)],
  ["dos colores", `${Z}, p_colores => array[:'color1', :'color2']`, DE_A_3(1)],
  ["una familia de color", `${Z}, p_familias => array[:'familia']`, DE_A_3(1)],
  ["un color y una familia", `${Z}, p_colores => array[:'color2'], p_familias => array[:'familia']`, DE_A_3(1)],
  ["una talla", `${Z}, p_tallas => array[:'talla1']::uuid[]`, DE_A_3(1)],
  ["precio de 60 a 100", `${Z}, p_precio_min => 60, p_precio_max => 100`, DE_A_3(1)],
  ["precio hasta 55 y el segundo color", `${Z}, p_precio_max => 55, p_colores => array[:'color2']`, DE_A_3(1)],
  ["temporada verano", `${Z}, p_temporada => 'verano'`, DE_A_3(1)],
  ["sin temporada", `${Z}, p_temporada => 'sin'`, DE_A_3(1)],
  // Marca y proveedor, y los que no tienen (el uuid nulo, ADR-0283).
  ["una marca", `${Z}, p_marca_id => :'marca'`, DE_A_3(1)],
  ["sin marca", `${Z}, p_marca_id => '00000000-0000-0000-0000-000000000000'`, DE_A_3(1)],
  ["sin proveedor", `${Z}, p_proveedor_id => '00000000-0000-0000-0000-000000000000'`, DE_A_3(1)],
  // Lo que le falta a la ficha.
  ...["foto", "temporada", "marca", "proveedor", "costo"].map((f) => [`falta ${f}`, `${Z}, p_falta => '${f}'`, DE_A_3(1)]),
  // Los bordes del paginado: la base acota la página y el tamaño.
  ["página 0 y 500 por página", Z, "p_pagina => 0, p_por_pagina => 500"],
  ["página y tamaño nulos", Z, "p_pagina => null, p_por_pagina => null"],
  ["sin decir página (los valores por defecto)", Z, ""],
];
// Lo que se repite como integrante (la mayoría no depende de quién mira; estas sí pueden: el costo, la sede).
const CASOS_INTEGRANTE = [0, 1, 5, 6, 17, 18, 22].map((k) => CASOS[k]).concat(CASOS.filter(([n]) => n === "falta costo"));

const lineaDe = (filtros, pagina, fn) =>
  `select pg_temp.comparar(format($q$${filtros.replace(/:'(\w+)'/g, "%L")}$q$${argsFormat(filtros)}), $q$${pagina}$q$${fn ? `, '${fn}'` : ""});`;
// `comparar` arma su consulta con `execute`: las variables de psql (:'sede') se le pasan ya puestas con `format(… %L …, :'sede')`.
function argsFormat(filtros) {
  const variables = [...filtros.matchAll(/:'(\w+)'/g)].map((m) => `:'${m[1]}'`);
  return variables.length ? `, ${variables.join(", ")}` : "";
}

function comparados(salida, lista, quien) {
  const lineas = salida.split("\n");
  const leidos = [];
  lista.forEach(([nombre], k) => {
    const [filas, nFilas, md5Filas, conteos, total, md5Conteos, claves, totalLista] = (lineas[k] ?? "").split("|");
    leidos.push({ nFilas: Number(nFilas), md5Filas, md5Conteos, total: Number(total), totalLista: Number(totalLista) });
    esperar(
      `${quien}: ${nombre} → la página igual (${nFilas} filas, md5 ${md5Filas}) y los conteos iguales (total ${total}, md5 ${md5Conteos})`,
      filas === "IGUAL" && conteos === "IGUAL" && claves === "facetas,listado",
      `página ${filas}, conteos ${conteos}, claves del sobre: ${claves}\n${lineas[k] ?? "sin respuesta"}`,
    );
  });
  return { leidos, resto: lineas.slice(lista.length) };
}

// ── 1, 2 y 3 · cada parte idéntica, como líder; la comparación muerde; los controles ─────────────────────────────────────────────────
{
  // Las copias con una regla cambiada a propósito: se arman desde la definición viva, con otro nombre.
  const ROTA = (nombre, viejo, nuevo) => `
do $rota$
declare
  v_def text := pg_get_functiondef('${PAGINA}'::regprocedure);
begin
  if position($v$${viejo}$v$ in v_def) = 0 then
    raise exception 'el control no encontró el texto que iba a cambiar: %', $v$${viejo}$v$;
  end if;
  execute replace(replace(v_def, 'retail.fn_productos_pagina(', 'pg_temp.${nombre}('), $v$${viejo}$v$, $n$${nuevo}$n$);
end $rota$;
grant execute on function pg_temp.${nombre}(text, uuid, uuid, uuid, text[], text[], uuid[], text, text, text, numeric, numeric, text, uuid, text, integer, integer, uuid) to authenticated;`;
  const ACTIVAS = `p_estado => 'activo', ${SEDE}`;
  const r = correr(`${PRELUDIO}${COMPARAR}
${CASOS.map(([, filtros, pagina]) => lineaDe(filtros, pagina)).join("\n")}
select (select count(*) from escena) || '|' || (select count(*) from retail.fn_productos_listado(p_busqueda => 'zqpagina', p_por_pagina => 100) l where l.producto_id in (select producto_id from escena where clave in ('cinco en produccion', 'seis terminada')))
       || '|' || (select count(distinct l.producto_id) from retail.fn_productos_listado(p_busqueda => 'zqpagina', p_por_pagina => 100) l where l.producto_id = (select producto_id from escena where clave = 'siete en tienda'));
${ROTA("pagina_orden_roto", "min(fi.precio) as precio_min", "max(fi.precio) as precio_min")}
${lineaDe(Z, DE_A_3(1, "precio_asc"), "pg_temp.pagina_orden_roto")}
${ROTA("pagina_sin_stock_de_sede", "p_disponibilidad, p_ubicacion_id, p_ubicacion_id is not null, p_empresa_id)", "p_disponibilidad, p_ubicacion_id, false, p_empresa_id)")}
${lineaDe(`${Z}, p_disponibilidad => 'en_sede'`, DE_A_3(1), "pg_temp.pagina_sin_stock_de_sede")}
${lineaDe(ACTIVAS, "p_pagina => 1, p_por_pagina => 20", "pg_temp.pagina_sin_stock_de_sede")}
do $cambio$
declare
  v_def text := pg_get_functiondef('${FACETAS}'::regprocedure);
begin
  if position($v$'total', (select n from total),$v$ in v_def) = 0 then
    raise exception 'el control no encontró el total de fn_productos_facetas';
  end if;
  execute replace(v_def, $v$'total', (select n from total),$v$, $n$'total', (select n from total) + 1,$n$);
end $cambio$;
${lineaDe(Z, DE_A_3(1))}
rollback;`);
  if (!r.ok) {
    esperar("la escena se arma y las tres funciones responden", false, elError(r.mensaje));
  } else {
    const { leidos, resto } = comparados(r.salida, CASOS, "líder");
    const [prendas, ocultas, enTienda] = (resto[0] ?? "").split("|").map(Number);
    esperar(
      `la escena muerde: ${prendas} prendas; las dos que aún no llegan a una tienda no salen en la lista y la que llegó, sí`,
      prendas === 12 && ocultas === 0 && enTienda === 1,
      `prendas ${prendas}, de las ocultas salieron ${ocultas} filas, de la que llegó a tienda ${enTienda}`,
    );
    const distintasFilas = new Set(leidos.map((l) => l.md5Filas)).size;
    const distintosConteos = new Set(leidos.map((l) => l.md5Conteos)).size;
    const conFilas = leidos.filter((l) => l.nFilas > 0).length;
    const k1 = CASOS.findIndex(([n]) => n === "búsqueda, activas y descontinuadas, página 1");
    esperar(
      `la comparación muerde: ${distintasFilas} páginas distintas y ${distintosConteos} conteos distintos en ${CASOS.length} casos; ${conFilas} traen filas; la búsqueda tiene ${leidos[k1]?.totalLista} prendas en páginas de 3`,
      distintasFilas >= 15 && distintosConteos >= 10 && conFilas >= 25 && leidos[k1]?.totalLista === 10 && leidos[k1]?.total === 10,
      `páginas distintas ${distintasFilas}, conteos distintos ${distintosConteos}, casos con filas ${conFilas}, total de la búsqueda ${leidos[k1]?.totalLista} (conteos: ${leidos[k1]?.total})`,
    );
    const [ordenRoto, sinStockEnSede, sinStockConteos, oraculoCambiado] = resto.slice(1, 5).map((l) => (l ?? "").split("|"));
    esperar("control: con el orden por precio cambiado en la copia, la página sale distinta (y los conteos no)", ordenRoto[0] === "DISTINTO" && ordenRoto[3] === "IGUAL", resto[1]);
    esperar("control: sin el stock de la sede en el filtro, «hay en la sede» da otra página", sinStockEnSede[0] === "DISTINTO", resto[2]);
    esperar("control: sin el stock de la sede en el filtro, los conteos de la entrada salen distintos (y la página no: no lo mira)", sinStockConteos[0] === "IGUAL" && sinStockConteos[3] === "DISTINTO", resto[3]);
    esperar("control: si alguien cambia fn_productos_facetas y no la copia, los conteos salen distintos", oraculoCambiado[0] === "IGUAL" && oraculoCambiado[3] === "DISTINTO", resto[4]);
  }
}

// ── 1 · como integrante (Micaela, de Tienda Trujillo) ────────────────────────────────────────────────────────────────────────────────
{
  const r = correr(`${PRELUDIO}${COMPARAR}
${sesion(MICAELA)}
set local role authenticated;
${CASOS_INTEGRANTE.map(([, filtros, pagina]) => lineaDe(filtros, pagina)).join("\n")}
select (retail.fn_productos_pagina(p_busqueda => 'zqpagina', p_por_pagina => 100) -> 'listado' -> 0 ->> 'costo') is null;
reset role;
rollback;`);
  if (!r.ok) {
    esperar("las tres funciones responden como integrante", false, elError(r.mensaje));
  } else {
    const { resto } = comparados(r.salida, CASOS_INTEGRANTE, "integrante");
    esperar("a quien no ve el dinero de Compras el costo le llega vacío, igual que por la lista", resto[0] === "t", `¿costo vacío?: ${resto[0]}`);
  }
}

// ── 4 · la copia es el texto vivo ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const r = correr(`begin;
set local search_path = retail, public, extensions;
${PEGAR}
select jsonb_build_object(
  'pagina', (select p.prosrc from pg_proc p where p.oid = '${PAGINA}'::regprocedure),
  'listado', (select p.prosrc from pg_proc p where p.oid = '${LISTADO}'::regprocedure),
  'facetas', (select p.prosrc from pg_proc p where p.oid = '${FACETAS}'::regprocedure))::text;
rollback;`);
  if (!r.ok) {
    esperar("se pueden leer las tres funciones", false, elError(r.mensaje));
  } else {
    const { pagina, listado, facetas } = JSON.parse(r.salida.split("\n").pop());
    // Sin la sangría (la copia va más adentro): el resto, carácter por carácter.
    const plano = (s) => s.split("\n").map((l) => l.trim()).join("\n");
    const entre = (s, desde, hasta) => {
      const i = s.indexOf(desde);
      const j = hasta ? s.indexOf(hasta, i) : s.length;
      return i < 0 || j < 0 ? null : s.slice(i, j);
    };
    const tramos = [
      ["las puertas de fn_productos_listado (lo que rechaza y con qué mensaje)", entre(listado, "  if not retail.fn_tiene_acceso_retail() then", "\n\n  return query")],
      ["la cadena de fn_productos_listado, de por_producto a pagina", entre(listado, "  -- Una prenda pasa si UNA MISMA variante cumple todo", "\n  select pg.total, pg.id,")],
      ["las columnas de fn_productos_listado y de dónde salen", entre(listado, "  select pg.total, pg.id,", "\n  from pagina pg")],
      ["los cruces de fn_productos_listado (tallas, colores, foto, códigos)", entre(listado, "  from pagina pg", "\n  order by\n    case when p_orden = 'precio_asc' then pg.precio_min end asc,")],
      ["el orden de las filas de fn_productos_listado", entre(listado, "    case when p_orden = 'precio_asc' then pg.precio_min end asc,", ";\nend;")],
      ["la cadena de fn_productos_facetas, de f a tramos_n, y su respuesta", entre(facetas, "  -- Una marca por filtro que se «suelta»", "\n  into v_salida;")],
    ];
    for (const [nombre, tramo] of tramos) {
      esperar(
        `la copia lleva tal cual ${nombre}`,
        !!tramo && plano(pagina).includes(plano(tramo)),
        tramo ? "ese texto ya no está igual dentro de fn_productos_pagina: aplica en las dos el mismo cambio" : "no encontré ese tramo en la función de antes: ¿cambió su forma?",
      );
    }
  }
}

// ── 5 · el filtro, una vez ────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const CUENTA = `select coalesce(string_agg(funcname || '=' || calls, ',' order by funcname), '')
  from pg_stat_xact_user_functions where schemaname = 'retail' and funcname in ('fn_productos_filtro', 'fn_productos_por_etapa', 'fn_productos_buscar_palabras');`;
  const dentro = (llamadas) =>
    correr(`${PRELUDIO}
set local track_functions = 'all';
\\o /dev/null
${llamadas}
\\o
${CUENTA}
rollback;`);
  const ARGS = `p_busqueda => 'zqpagina', p_estado => 'activo', p_ubicacion_id => :'sede'`;
  const una = dentro(`select retail.fn_productos_pagina(${ARGS}, p_pagina => 1, p_por_pagina => 20);`);
  const dos = dentro(`select count(*) from retail.fn_productos_listado(${ARGS}, p_pagina => 1, p_por_pagina => 20);\nselect retail.fn_productos_facetas(${ARGS});`);
  esperar(
    "por la función nueva, el filtro, el buscador y la etapa de las prendas corren UNA vez",
    una.ok && una.salida.split("\n").pop() === "fn_productos_buscar_palabras=1,fn_productos_filtro=1,fn_productos_por_etapa=1",
    una.ok ? `llamadas: ${una.salida.split("\n").pop()}` : elError(una.mensaje),
  );
  esperar(
    "control: por las dos de antes, corren dos veces (el medidor cuenta lo que pasa adentro)",
    dos.ok && dos.salida.split("\n").pop() === "fn_productos_buscar_palabras=2,fn_productos_filtro=2,fn_productos_por_etapa=2",
    dos.ok ? `llamadas: ${dos.salida.split("\n").pop()}` : elError(dos.mensaje),
  );
}

// ── 6 · es una puerta como sus vecinas ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const FICHA = (firma) => `(select l.lanname || '|' || p.prosecdef::text || '|' || coalesce(array_to_string(p.proconfig, ';'), '-') || '|' || p.provolatile::text
       || '|' || has_function_privilege('authenticated', p.oid, 'execute')::text || '|' || has_function_privilege('anon', p.oid, 'execute')::text
       || '|' || has_function_privilege('service_role', p.oid, 'execute')::text
  from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = '${firma}'::regprocedure)`;
  // El mismo rechazo y el mismo mensaje que la lista, argumento malo por argumento malo. Y sin sesión de retail, ninguna lee.
  const RECHAZOS = [
    ["un estado que no existe", "p_estado => 'archivado'"],
    ["una disponibilidad que no existe", "p_disponibilidad => 'agotado'"],
    ["«hay en la sede» sin sede", "p_disponibilidad => 'en_sede'"],
    ["«sin stock en la sede» sin sede", "p_disponibilidad => 'sin_sede'"],
    ["una falta que no existe", "p_falta => 'precio'"],
    ["un orden que no existe", "p_orden => 'alfabetico'"],
  ];
  const r = correr(`begin;
set local search_path = retail, public, extensions;
${PEGAR}
create function pg_temp.rechazo(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'no rechazó';
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $f$;
grant execute on function pg_temp.rechazo(text) to authenticated;
select ${FICHA(PAGINA)};
select ${FICHA(LISTADO)};
select count(*) from pg_proc where pronamespace = 'retail'::regnamespace and proname = 'fn_productos_pagina';
select obj_description('${PAGINA}'::regprocedure, 'pg_proc') is not null;
${sesion(FELIPE)}
set local role authenticated;
${RECHAZOS.map(([, a]) => `select pg_temp.rechazo($q$select retail.fn_productos_pagina(${a})$q$) || '~' || pg_temp.rechazo($q$select count(*) from retail.fn_productos_listado(${a})$q$);`).join("\n")}
set local request.jwt.claim.sub = '';
set local request.jwt.claims = '';
select pg_temp.rechazo($q$select retail.fn_productos_pagina()$q$) || '~' || pg_temp.rechazo($q$select count(*) from retail.fn_productos_listado()$q$);
reset role;
rollback;`);
  if (!r.ok) {
    esperar("se puede leer la ficha de la función", false, elError(r.mensaje));
  } else {
    const [nueva, vecina, firmas, comentada, ...rechazos] = r.salida.split("\n");
    esperar(
      "es una puerta: PL/pgSQL, security definer, su search_path y plan a medida; la llama authenticated y no anon",
      nueva === "plpgsql|true|search_path=retail, public, extensions;plan_cache_mode=force_custom_plan|s|true|false|true",
      `obtenido: ${nueva}`,
    );
    esperar("con los mismos ajustes y permisos que fn_productos_listado", nueva === vecina, `nueva:  ${nueva}\nvecina: ${vecina}`);
    esperar("una sola firma (con dos, una llamada sin algún parámetro sería ambigua) y con su comentario", firmas === "1" && comentada === "t", `firmas ${firmas}, ¿comentario? ${comentada}`);
    RECHAZOS.forEach(([nombre], k) => {
      const [deLaNueva, deLaLista] = (rechazos[k] ?? "").split("~");
      esperar(`rechaza ${nombre} igual que la lista (${deLaLista})`, !!deLaNueva && deLaNueva === deLaLista && deLaNueva !== "no rechazó", `nueva: ${deLaNueva}\nlista: ${deLaLista}`);
    });
    const [sinSesionNueva, sinSesionLista] = (rechazos[RECHAZOS.length] ?? "").split("~");
    esperar(
      `sin sesión de retail no lee, igual que la lista (${sinSesionLista})`,
      sinSesionNueva === sinSesionLista && /^42501 Sin acceso al catálogo/.test(sinSesionNueva ?? ""),
      `nueva: ${sinSesionNueva}\nlista: ${sinSesionLista}`,
    );
  }
}

// ── 7 · la migración ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const MD5 = `select md5(p.prosrc) from pg_proc p where p.oid = '${PAGINA}'::regprocedure;`;
  const dosVeces = correr(`begin;
set local search_path = retail, public, extensions;
\\o /dev/null
${MIGRACION}
\\o
${MD5}
\\o /dev/null
${MIGRACION}
\\o
${MD5}
rollback;`);
  if (!dosVeces.ok) {
    esperar("la migración se pega", false, elError(dosVeces.mensaje));
  } else {
    const [una, dos] = dosVeces.salida.split("\n");
    const delArchivo = /c_md5_nuevo constant text := '([0-9a-f]{32})'/.exec(MIGRACION)?.[1];
    esperar("la migración deja el cuerpo que dice su candado, y pegada dos veces queda el mismo", !!una && una === dos && una === delArchivo, `una vez ${una}, dos veces ${dos}, el archivo dice ${delArchivo}`);
  }
  // Una de las funciones de las que se copió cambió: la copia ya no sería su texto.
  const fuenteCambiada = correr(`begin;
set local search_path = retail, public, extensions;
do $cambio$ begin
  execute replace(pg_get_functiondef('${LISTADO}'::regprocedure), 'Orden de catálogo desconocido', 'Orden del catálogo desconocido');
end $cambio$;
\\o /dev/null
${MIGRACION}
\\o
rollback;`);
  esperar(
    "si fn_productos_listado ya no es la que se copió, la migración aborta y lo dice",
    !fuenteCambiada.ok && /fn_productos_listado.*tiene otro cuerpo/.test(fuenteCambiada.mensaje),
    fuenteCambiada.ok ? "se pegó aunque la función de la que se copió cambió" : elError(fuenteCambiada.mensaje),
  );
  // La función nueva ya existe con un cuerpo que no es el de este archivo (un parche posterior): no se pisa.
  const yaParchada = correr(`begin;
set local search_path = retail, public, extensions;
\\o /dev/null
${MIGRACION}
\\o
do $cambio$ begin
  execute replace(pg_get_functiondef('${PAGINA}'::regprocedure), 'EL FILTRO, UNA VEZ', 'El filtro, una vez (parchado después)');
end $cambio$;
\\o /dev/null
${MIGRACION}
\\o
rollback;`);
  esperar(
    "si fn_productos_pagina ya existe con otro cuerpo, la migración no la pisa",
    !yaParchada.ok && /fn_productos_pagina.*tiene otro cuerpo/.test(yaParchada.mensaje),
    yaParchada.ok ? "pisó un cuerpo que no era el suyo" : elError(yaParchada.mensaje),
  );
}

console.log(
  `\n${casos - fallas}/${casos} casos en verde${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE}${PEGAR ? "; la migración se pegó dentro de cada transacción: esta base aún no la tenía" : ""})`,
);
process.exit(fallas ? 1 : 0);
