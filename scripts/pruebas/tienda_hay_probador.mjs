#!/usr/bin/env node
/**
 * La cabecera de la tienda pregunta «¿hay probador?» sin bajar el probador (ADR-0760; migración 20261223021000) — CAYLA V2.
 *
 * QUÉ PRUEBA
 *   1. Permisos: `tienda_hay_probador` es puerta de la tienda (security definer, con su search_path, solo de `tienda_web`) y
 *      `fn_tienda_ofrecidas` es regla interna (nadie de afuera la ejecuta).
 *   2. LA PROMESA: `tienda_hay_probador()` da, prenda por prenda y color por color, lo mismo que se deduce de `tienda_probador(null)`
 *      (las prendas que la tienda acepta de esa lectura —con al menos un recorte y un color— y los códigos de sus colores). Con la base
 *      como está, y caso por caso: sin probador, con un recorte por revisar, con una foto de otro sitio, sin largo, sin publicar, un
 *      color que ya no se ofrece, una talla en S/ 0 con y sin precio de tienda, una prenda de otra empresa, una prenda que todavía
 *      está en el Taller, una familia fuera de los motores y la web sin tiendas. `tienda_probador` es el oráculo: no se toca.
 *   3. `fn_tienda_ofrecidas` da las mismas tallas que `fn_tienda_precios` (la regla del precio de la tienda, que sí resuelve campañas),
 *      con «Todas», con cada tienda de la web y con una que no está en la web.
 *   4. CONTROL: dos mutantes (la lista que acepta un recorte sin revisar; las tallas que ofrecen también lo que está en S/ 0) hacen
 *      fallar su caso. Una prueba que no mata a ningún mutante no está probando nada.
 *   5. La migración se puede pegar dos veces.
 *   6. La conexión sin la consulta de tipos (`fetch_types: false` en apps/tienda/lib/base.ts): ninguna función que la tienda llama
 *      devuelve un arreglo ni filas (el driver ya no sabría leerlos), y las únicas que reciben un arreglo son las dos de los avisos,
 *      que la tienda manda como texto JSON (lo vigila apps/tienda/lib/candados.test.ts).
 *
 * CÓMO. Cada escenario corre en su transacción con ROLLBACK, como Felipe (líder): nunca se commitea nada. Cada uno parte con la vitrina
 * vacía, sin campañas, sin recortes, con Trujillo y Lima en la web; después pone lo que mira. Si la base todavía no tiene la migración,
 * la mete dentro de cada transacción.
 *
 * DA POR SENTADO: el seed (Felipe líder; «Blusa Emma» CMS en BEI y NEG; «Pantalón Carla» PAN; «Falda Renata» FAL; Tienda Trujillo y
 * Tienda Lima; el Taller; las empresas CAYLA y CLAURE) y la tienda con su probador (20261017025000).
 *
 * USO
 *   node scripts/pruebas/tienda_hay_probador.mjs                  → contra la base `postgres` del stack local
 *   node scripts/pruebas/tienda_hay_probador.mjs --base cayla_x   → contra otra base del mismo contenedor
 *   … --romper recorte | --romper precio                          → con un mutante metido en cada transacción: tiene que salir en ROJO
 */

import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const arg = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const CONTENEDOR_LOCAL = arg("--contenedor") ?? "supabase_db_cayla-retail";
const BASE = arg("--base") ?? "postgres";
const MIGRACION = "supabase/migrations/20261223021000_tienda_hay_probador.sql";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (y Admin): publica en la Vitrina

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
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
    if (detalle) console.log(`    ${String(detalle).trim().split("\n").slice(0, 8).join("\n    ")}`);
  }
}
/** Compara la ÚLTIMA línea de la salida (lo de antes son los `\gset` y lo que imprima una migración metida en la transacción). */
function esperarValor(nombre, r, esperado) {
  const ultima = r.ok ? r.salida.split("\n").at(-1) : null;
  esperar(nombre, r.ok && ultima === esperado, r.ok ? `dio «${ultima}», se esperaba «${esperado}»` : r.mensaje);
}

if (!correr("select 1;").ok) {
  console.error(`No hay Postgres local en el contenedor ${CONTENEDOR_LOCAL} (base ${BASE}). Levántalo con: npx supabase start`);
  process.exit(2);
}
if (correr("select to_regprocedure('retail.tienda_probador(uuid)') is not null;").salida !== "t") {
  console.error("Falta el probador de la tienda en la base: aplica las migraciones de supabase/migrations.");
  process.exit(2);
}

const TEXTO_MIGRACION = readFileSync(MIGRACION, "utf8");
const YA_ESTA = correr("select to_regprocedure('retail.tienda_hay_probador()') is not null;").salida === "t";

/** La migración con UN texto cambiado (un mutante). Falla si el texto no aparece exactamente `veces`. */
function mutante(viejo, nuevo, veces = 1) {
  const partes = TEXTO_MIGRACION.split(viejo);
  if (partes.length - 1 !== veces) throw new Error(`el mutante «${viejo}» esperaba ${veces} aparición(es) y encontró ${partes.length - 1}`);
  return partes.join(nuevo);
}
/** La lista que acepta un recorte sin revisar, y las tallas que ofrecen también lo que está en S/ 0. */
const MUTANTES = {
  recorte: () => mutante("and r.estado = 'listo'", "and r.estado <> 'descartado'"),
  precio: () =>
    mutante("from tallas t where t.precio > 0", "from tallas t where t.precio >= 0").replace("from tallas t where not t.precio > 0", "from tallas t where not t.precio >= 0"),
};
// `--romper recorte` o `--romper precio` mete ese mutante en CADA transacción, para VER la prueba en rojo (el control de una entrega). No es
// para el CI: sin la bandera, la sección 4 ya exige que cada mutante haga fallar su caso.
const ROMPER = arg("--romper");
if (ROMPER && !MUTANTES[ROMPER]) {
  console.error(`--romper acepta: ${Object.keys(MUTANTES).join(", ")}`);
  process.exit(2);
}
const APLICAR = ROMPER ? MUTANTES[ROMPER]() : YA_ESTA ? "" : TEXTO_MIGRACION;

const ALMACEN = "http://127.0.0.1:54321/storage/v1/object/public/retail-productos-fotos/";
const FOTO_A = "fotos/cccccccc-0000-4000-8000-000000000001.jpg"; // de Emma, beige, la principal
const FOTO_B = "fotos/cccccccc-0000-4000-8000-000000000002.jpg"; // de Emma, sin color
const FOTO_N = "fotos/cccccccc-0000-4000-8000-000000000003.jpg"; // de Emma, negra: su recorte está por revisar
const FOTO_C = "fotos/cccccccc-0000-4000-8000-000000000004.jpg"; // de Carla, sin color
const FOTO_F = "fotos/cccccccc-0000-4000-8000-000000000005.jpg"; // de Renata, beige (en este punto de partida, Faldas no tiene largo típico)
const FOTO_T = "fotos/cccccccc-0000-4000-8000-000000000006.jpg"; // de la prenda del Taller que arma su caso
const recorte = (foto) => foto.replace(/^fotos\//, "recortes/").replace(/\.jpg$/, "-1.png");

/** El punto de partida: Emma, Carla y Renata publicadas con sus fotos y recortes; sin campañas; Trujillo y Lima en la web. */
function preparar(aplicar = APLICAR) {
  return `
begin;
${aplicar}
set local request.jwt.claim.sub = '${FELIPE}';
update retail.vitrina_productos set publicado = false where publicado;
update retail.etiquetas set activo = false where activo and descuento_pct is not null;
update retail.ubicacion_datos_web set mostrar = false where mostrar;
delete from retail.foto_recortes;
select id as emma, categoria_id as emma_cat from retail.productos where referencia = 'Blusa Emma' \\gset
select familia as emma_fam from retail.categorias where id = :'emma_cat' \\gset
select id as carla from retail.productos where referencia = 'Pantalón Carla' \\gset
select id as falda, categoria_id as falda_cat from retail.productos where referencia = 'Falda Renata' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
select id as claure from retail.empresas where clave = 'claure' \\gset
-- Sin stock: lo que la cabecera pregunta no depende de él, y una talla con prendas no se puede retirar (fn_talla_con_prendas_no_se_retira).
update retail.stock set cantidad = 0, cantidad_apartada = 0
 where variante_id in (select v.id from retail.variantes v where v.producto_id in (:'emma', :'carla', :'falda')) and (cantidad <> 0 or cantidad_apartada <> 0);
update retail.ubicaciones set whatsapp_numero = '987000001' where id = :'tru';
update retail.ubicaciones set whatsapp_numero = '987000002' where id = :'lim';
insert into retail.ubicacion_datos_web (ubicacion_id, nombre_web, direccion, mostrar)
values (:'tru', 'ZZ Trujillo', 'Av. de prueba 1', true), (:'lim', 'ZZ Lima', 'Av. de prueba 2', true)
on conflict (ubicacion_id) do update set nombre_web = excluded.nombre_web, direccion = excluded.direccion, mostrar = true;
select retail.vitrina_mostrar(array[:'emma', :'carla', :'falda']::uuid[], true) \\gset
update retail.vitrina_productos set largo_cm = null where producto_id in (:'emma', :'carla', :'falda');
-- Los largos típicos de este punto de partida: Camisas 65, Pantalones 100 y Faldas sin típico (otra base puede traer otros).
delete from retail.vitrina_largos_tipicos where categoria_id = :'falda_cat';
insert into retail.vitrina_largos_tipicos (categoria_id, largo_cm)
select p.categoria_id, case p.id when :'emma' then 65 else 100 end from retail.productos p where p.id in (:'emma', :'carla')
on conflict (categoria_id) do update set largo_cm = excluded.largo_cm;
delete from retail.producto_fotos where producto_id in (:'emma', :'carla', :'falda');
insert into retail.producto_fotos (producto_id, url, orden, es_principal, color_codigo) values
  (:'emma', '${ALMACEN}${FOTO_N}', 2, false, 'NEG'),
  (:'emma', '${ALMACEN}${FOTO_B}', 1, false, null),
  (:'emma', '${ALMACEN}${FOTO_A}?v=3', 0, true, 'BEI'),
  (:'carla', '${ALMACEN}${FOTO_C}', 0, true, null),
  (:'falda', '${ALMACEN}${FOTO_F}', 0, true, 'BEI');
insert into retail.foto_recortes (foto, recorte, proporcion, estado, motivo) values
  ('${FOTO_A}', '${recorte(FOTO_A)}', 0.8, 'listo', null),
  ('${FOTO_B}', '${recorte(FOTO_B)}', 0.9, 'listo', null),
  ('${FOTO_N}', '${recorte(FOTO_N)}', 1.1, 'por_revisar', 'huecos'),
  ('${FOTO_C}', '${recorte(FOTO_C)}', 0.45, 'listo', null),
  ('${FOTO_F}', '${recorte(FOTO_F)}', 0.7, 'listo', null);
`;
}
const FIN = "rollback;\n";
const COMO_TIENDA = `grant tienda_web to current_user with set true;\nset local role tienda_web;\n`;

/** Lo que la tienda deduce de `tienda_probador(null)`: las prendas con al menos un recorte y un color, y los códigos de sus colores. */
const DEDUCIDO = `(select coalesce(jsonb_object_agg(x ->> 'id', (select jsonb_agg(c ->> 'codigo' order by c ->> 'codigo') from jsonb_array_elements(x -> 'colores') c)), '{}'::jsonb)
    from jsonb_array_elements(retail.tienda_probador(null) -> 'prendas') x
   where case when jsonb_typeof(x -> 'recortes') = 'array' then jsonb_array_length(x -> 'recortes') > 0 else false end
     and case when jsonb_typeof(x -> 'colores') = 'array' then jsonb_array_length(x -> 'colores') > 0 else false end)`;
/** «¿la lista nueva es la deducida?|quiénes están, con sus colores»: `t|Blusa Emma=BEI+NEG,…` (sin nadie, «—»). */
const COMPARAR = `select concat_ws('|', ${DEDUCIDO} = (retail.tienda_hay_probador() -> 'prendas'),
  (select coalesce(string_agg(p.referencia || '=' || (select string_agg(c, '+' order by c) from jsonb_array_elements_text(e.v) c), ',' order by p.referencia), '—')
     from jsonb_each(retail.tienda_hay_probador() -> 'prendas') e (k, v) join retail.productos p on p.id = e.k::uuid));
`;
/** Cuántas tallas de diferencia hay entre `fn_tienda_ofrecidas` y `fn_tienda_precios` para esas prendas en esa tienda (0 = las mismas). */
const DIFERENCIAS = (ids, sede) => `(select count(*) from (
    (select o.variante_id, o.producto_id, o.color_codigo from retail.fn_tienda_ofrecidas(${ids}, ${sede}) o
     except all select pv.variante_id, pv.producto_id, pv.color_codigo from retail.fn_tienda_precios(${ids}, ${sede}) pv)
    union all
    (select pv.variante_id, pv.producto_id, pv.color_codigo from retail.fn_tienda_precios(${ids}, ${sede}) pv
     except all select o.variante_id, o.producto_id, o.color_codigo from retail.fn_tienda_ofrecidas(${ids}, ${sede}) o)) d)`;
const LAS_TRES = "array[:'emma', :'carla', :'falda']::uuid[]";
const PUBLICADAS = "array(select vp.producto_id from retail.vitrina_productos vp where vp.publicado)";

/** Las tallas negras de Emma quedan en S/ 0 en su ficha. */
const NEGRO_EN_CERO = `update retail.variantes set precio = 0 where producto_id = :'emma' and color_codigo = 'NEG';\n`;
/** Una prenda nueva que nunca llegó a una tienda, publicada, con su foto y su recorte listo. `:'nueva'` es su id. */
const PRENDA_DEL_TALLER = `
insert into retail.productos (categoria_id, referencia, descripcion, estado, codigo, marca_id, proveedor_id, estado_alta)
select p.categoria_id, 'ZZ Blusa del Taller', 'Prueba de la cabecera', 'activo', 'ZZT-0001', p.marca_id, p.proveedor_id, 'aprobado'
  from retail.productos p where p.id = :'emma' returning id as nueva \\gset
insert into retail.variantes (producto_id, color_codigo, talla_id, sku, codigo, precio, costo, activo)
select :'nueva', v.color_codigo, v.talla_id, 'ZZT-0001-' || row_number() over (order by v.codigo), 'ZZT0001' || row_number() over (order by v.codigo), v.precio, v.costo, true
  from retail.variantes v where v.producto_id = :'emma' and v.color_codigo = 'BEI';
insert into retail.vitrina_productos (producto_id, publicado, publicado_en) values (:'nueva', true, now())
on conflict (producto_id) do update set publicado = true, publicado_en = now();
insert into retail.producto_fotos (producto_id, url, orden, es_principal, color_codigo) values (:'nueva', '${ALMACEN}${FOTO_T}', 0, true, 'BEI');
insert into retail.foto_recortes (foto, recorte, proporcion, estado) values ('${FOTO_T}', '${recorte(FOTO_T)}', 0.7, 'listo');
`;

// ---------------------------------------------------------------- 1. Permisos
console.log("1. Permisos");
esperarValor(
  "tienda_hay_probador: security definer con su search_path, y solo de tienda_web",
  correr(`begin;\n${APLICAR}\nselect concat_ws('|', p.prosecdef, exists (select 1 from unnest(p.proconfig) x where x like 'search\\_path=%'),
      has_function_privilege('public', p.oid, 'EXECUTE'), has_function_privilege('anon', p.oid, 'EXECUTE'),
      has_function_privilege('authenticated', p.oid, 'EXECUTE'), has_function_privilege('tienda_web', p.oid, 'EXECUTE'))
    from pg_proc p where p.oid = 'retail.tienda_hay_probador()'::regprocedure;\n${FIN}`),
  "t|t|f|f|f|t",
);
esperarValor(
  "fn_tienda_ofrecidas: regla interna (sin security definer; ni public, ni anon, ni authenticated, ni tienda_web la ejecutan)",
  correr(`begin;\n${APLICAR}\nselect concat_ws('|', p.prosecdef, has_function_privilege('public', p.oid, 'EXECUTE'), has_function_privilege('anon', p.oid, 'EXECUTE'),
      has_function_privilege('authenticated', p.oid, 'EXECUTE'), has_function_privilege('tienda_web', p.oid, 'EXECUTE'))
    from pg_proc p where p.oid = 'retail.fn_tienda_ofrecidas(uuid[], uuid)'::regprocedure;\n${FIN}`),
  "f|f|f|f|f",
);
esperarValor(
  "como tienda_web, responde la lista (2 prendas), y es la que se deduce de tienda_probador con sus mismos permisos",
  correr(`${preparar()}${COMO_TIENDA}select concat_ws('|', ${DEDUCIDO} = (retail.tienda_hay_probador() -> 'prendas'),
      (select count(*) from jsonb_object_keys(retail.tienda_hay_probador() -> 'prendas')));\n${FIN}`),
  "t|2",
);
{
  const r = correr(`${preparar()}${COMO_TIENDA}select count(*) from retail.fn_tienda_ofrecidas(${LAS_TRES}, null);\n${FIN}`);
  esperar("como tienda_web, la regla interna se niega (solo se llega por la puerta)", !r.ok && r.mensaje.includes("permission denied"), r.ok ? `no falló: ${r.salida}` : r.mensaje);
}

// ---------------------------------------------------------------- 2. La promesa: lo mismo que se deduce de tienda_probador(null)
console.log("2. La lista de la cabecera es la que se deduce de tienda_probador(null)");
esperarValor(
  "con la base como está (todo lo publicado): las mismas prendas y los mismos colores",
  correr(`begin;\n${APLICAR}\nselect ${DEDUCIDO} = (retail.tienda_hay_probador() -> 'prendas');\n${FIN}`),
  "t",
);
esperarValor(
  "el punto de partida: Emma y Carla, con sus dos colores (el recorte por revisar del negro no quita el color: lo trae el beige); Renata no, sin largo",
  correr(`${preparar()}${COMPARAR}${FIN}`),
  "t|Blusa Emma=BEI+NEG,Pantalón Carla=BEI+NEG",
);
const CASOS = [
  ["SIN PROBADOR: ningún recorte listo", "update retail.foto_recortes set estado = 'por_revisar', motivo = 'huecos';", "t|—"],
  ["con largo propio entra una categoría sin largo típico (Renata)", "update retail.vitrina_productos set largo_cm = 55 where producto_id = :'falda';",
    "t|Blusa Emma=BEI+NEG,Falda Renata=BEI+NEG,Pantalón Carla=BEI+NEG"],
  ["la foto de Carla vive en otro sitio: su recorte no cuenta", `update retail.producto_fotos set url = 'https://otro-sitio.example/${FOTO_C}' where producto_id = :'carla';`,
    "t|Blusa Emma=BEI+NEG"],
  ["Emma sale de la Vitrina", "select retail.vitrina_mostrar(array[:'emma']::uuid[], false) as _v \\gset", "t|Pantalón Carla=BEI+NEG"],
  ["el negro de Emma ya no se ofrece (sus tallas, retiradas)", "update retail.variantes set activo = false where producto_id = :'emma' and color_codigo = 'NEG';",
    "t|Blusa Emma=BEI,Pantalón Carla=BEI+NEG"],
  ["el negro de Emma en S/ 0 en su ficha: no se ofrece", NEGRO_EN_CERO, "t|Blusa Emma=BEI,Pantalón Carla=BEI+NEG"],
  ["el negro de Emma en S/ 0, pero Lima le puso precio a la prenda: con «Todas» se ofrece (el mayor entre las tiendas de la web)",
    `${NEGRO_EN_CERO}select retail.poner_precio_sede(:'emma', :'lim', 85.00, 'prueba de la cabecera') as _p \\gset`, "t|Blusa Emma=BEI+NEG,Pantalón Carla=BEI+NEG"],
  ["toda Emma en S/ 0 y sin precio de tienda: la Vitrina ya no la deja mostrar", "update retail.variantes set precio = 0 where producto_id = :'emma';", "t|Pantalón Carla=BEI+NEG"],
  ["Emma pasa a ser de CLAURE: con «Todas» solo se ve la casa", "update retail.productos set empresa_id = :'claure' where id = :'emma';", "t|Pantalón Carla=BEI+NEG"],
  ["la familia de Emma sale de los motores (bolsas, empaque): nada de esa familia entra", "update retail.familias set entra_a_motores = false where codigo = :'emma_fam';", "t|—"],
  ["la web sin tiendas: manda el precio de la grilla y la lista es la misma", "update retail.ubicacion_datos_web set mostrar = false where mostrar;",
    "t|Blusa Emma=BEI+NEG,Pantalón Carla=BEI+NEG"],
  ["la web sin tiendas y el negro en S/ 0: el precio de Lima ya no cuenta y el negro no se ofrece",
    `${NEGRO_EN_CERO}select retail.poner_precio_sede(:'emma', :'lim', 85.00, 'prueba de la cabecera') as _p \\gset\nupdate retail.ubicacion_datos_web set mostrar = false where mostrar;`,
    "t|Blusa Emma=BEI,Pantalón Carla=BEI+NEG"],
];
for (const [nombre, cambio, esperado] of CASOS) {
  esperarValor(nombre, correr(`${preparar()}${cambio}\n${COMPARAR}${FIN}`), esperado);
}
esperarValor(
  "una prenda nueva con su recorte listo entra; con una orden abierta en el Taller y sin haber llegado a una tienda, no; con la orden anulada, vuelve",
  correr(`${preparar()}${PRENDA_DEL_TALLER}
    select ${DEDUCIDO} = (retail.tienda_hay_probador() -> 'prendas') as igual_1, (retail.tienda_hay_probador() -> 'prendas') ? :'nueva' as esta_1 \\gset
    insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) values (:'taller', :'nueva', 'en_proceso', 12) returning id as orden \\gset
    select ${DEDUCIDO} = (retail.tienda_hay_probador() -> 'prendas') as igual_2, (retail.tienda_hay_probador() -> 'prendas') ? :'nueva' as esta_2 \\gset
    update retail.producciones set estado = 'anulada' where id = :'orden';
    select concat_ws('|', :'igual_1', :'esta_1', :'igual_2', :'esta_2', ${DEDUCIDO} = (retail.tienda_hay_probador() -> 'prendas'), (retail.tienda_hay_probador() -> 'prendas') ? :'nueva');\n${FIN}`),
  "t|t|t|f|t|t",
);
esperarValor(
  "la respuesta sin probador es exactamente {\"prendas\": {}} (la tienda la lee como «nada que probar», no como un fallo)",
  correr(`${preparar()}update retail.foto_recortes set estado = 'descartado';\nselect retail.tienda_hay_probador()::text;\n${FIN}`),
  '{"prendas": {}}',
);

// ---------------------------------------------------------------- 3. Las tallas ofrecidas son las de la regla del precio
console.log("3. fn_tienda_ofrecidas da las mismas tallas que fn_tienda_precios");
esperarValor(
  "con la base como está: todo lo publicado, con «Todas», con cada tienda de la web y con el Taller (que no está en la web)",
  correr(`begin;\n${APLICAR}\nselect ${DIFERENCIAS(PUBLICADAS, "null")}
      + (select coalesce(sum(${DIFERENCIAS(PUBLICADAS, "s.id")}), 0) from unnest(retail.fn_tienda_sedes_web()) as s (id))
      + ${DIFERENCIAS(PUBLICADAS, "(select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.nombre limit 1)")};\n${FIN}`),
  "0",
);
/** «diferencias con «Todas»|en Trujillo|en Lima|en el Taller|cuántas tallas activas NO se ofrecen con «Todas»|en Trujillo|en Lima». */
const TODAS_LAS_TIENDAS = (ids) => {
  const activas = `(select count(*) from retail.variantes v where v.producto_id = any (${ids}) and v.activo)`;
  return `select concat_ws('|', ${DIFERENCIAS(ids, "null")}, ${DIFERENCIAS(ids, ":'tru'")}, ${DIFERENCIAS(ids, ":'lim'")}, ${DIFERENCIAS(ids, ":'taller'")},
    ${activas} - (select count(*) from retail.fn_tienda_ofrecidas(${ids}, null)), ${activas} - (select count(*) from retail.fn_tienda_ofrecidas(${ids}, :'tru')),
    ${activas} - (select count(*) from retail.fn_tienda_ofrecidas(${ids}, :'lim')));\n`;
};
esperarValor(
  "el punto de partida: todas las tallas activas de las tres prendas se ofrecen, en toda tienda",
  correr(`${preparar()}${TODAS_LAS_TIENDAS(LAS_TRES)}${FIN}`),
  "0|0|0|0|0|0|0",
);
esperarValor(
  "el negro de Emma en S/ 0 y Lima con precio propio: se ofrece en Lima y con «Todas», no en Trujillo (faltan sus 3 tallas)",
  correr(`${preparar()}${NEGRO_EN_CERO}select retail.poner_precio_sede(:'emma', :'lim', 85.00, 'prueba de la cabecera') as _p \\gset\n${TODAS_LAS_TIENDAS(LAS_TRES)}${FIN}`),
  "0|0|0|0|0|3|0",
);
esperarValor(
  "un obsequio (S/ 0 en una familia que admite el 0) no se ofrece ni con precio de tienda; una talla retirada, tampoco",
  correr(`${preparar()}${NEGRO_EN_CERO}select retail.poner_precio_sede(:'emma', :'lim', 85.00, 'prueba de la cabecera') as _p \\gset
    update retail.familias set entra_a_motores = false where codigo = :'emma_fam';
    select v.id as retirada from retail.variantes v where v.producto_id = :'carla' order by v.codigo limit 1 \\gset
    update retail.variantes set activo = false where id = :'retirada';
    select concat_ws('|', ${DIFERENCIAS("array[:'emma', :'carla']::uuid[]", "null")}, ${DIFERENCIAS("array[:'emma', :'carla']::uuid[]", ":'lim'")},
      (select count(*) from retail.fn_tienda_ofrecidas(array[:'emma']::uuid[], :'lim') o join retail.variantes v on v.id = o.variante_id where v.color_codigo = 'NEG'),
      exists (select 1 from retail.fn_tienda_ofrecidas(array[:'carla']::uuid[], null) o where o.variante_id = :'retirada'),
      (select count(*) from retail.fn_tienda_ofrecidas(array[:'carla']::uuid[], null)) = (select count(*) from retail.variantes v where v.producto_id = :'carla' and v.activo));\n${FIN}`),
  "0|0|0|f|t",
);
esperarValor(
  "sin prendas (lista vacía o null) no ofrece nada, como la regla del precio",
  correr(`${preparar()}select concat_ws('|', (select count(*) from retail.fn_tienda_ofrecidas('{}'::uuid[], null)), (select count(*) from retail.fn_tienda_ofrecidas(null, :'lim')),
      (select count(*) from retail.fn_tienda_precios('{}'::uuid[], null)), (select count(*) from retail.fn_tienda_precios(null, :'lim')));\n${FIN}`),
  "0|0|0|0",
);

// ---------------------------------------------------------------- 4. Control: cada mutante hace fallar su caso
console.log("4. Control: lo que se rompe a propósito sale en rojo");
esperarValor(
  "MUTANTE que acepta un recorte sin revisar: sin recortes listos, la lista ya NO es la que se deduce del probador (la prueba lo ve)",
  correr(`${preparar(MUTANTES.recorte())}update retail.foto_recortes set estado = 'por_revisar', motivo = 'huecos';\n${COMPARAR}${FIN}`),
  "f|Blusa Emma=BEI+NEG,Pantalón Carla=BEI+NEG",
);
esperarValor(
  "MUTANTE que ofrece también lo que está en S/ 0: el negro de Emma en S/ 0 sale en la lista y ya NO coincide con el probador ni con la regla del precio",
  correr(`${preparar(MUTANTES.precio())}${NEGRO_EN_CERO}
    select concat_ws('|', ${DEDUCIDO} = (retail.tienda_hay_probador() -> 'prendas'), ${DIFERENCIAS(LAS_TRES, "null")});\n${FIN}`),
  "f|3",
);

// ---------------------------------------------------------------- 5. Se puede pegar dos veces
console.log("5. La migración se puede pegar dos veces");
esperarValor(
  "pegada dos veces seguidas, la lista sigue siendo la del probador",
  correr(`${preparar(`${TEXTO_MIGRACION}\n${TEXTO_MIGRACION}`)}${COMPARAR}${FIN}`),
  "t|Blusa Emma=BEI+NEG,Pantalón Carla=BEI+NEG",
);

// ---------------------------------------------------------------- 6. La conexión sin la consulta de tipos
console.log("6. La conexión sin la consulta de tipos (fetch_types: false)");
{
  // Las funciones que la tienda nombra en su código (sin las pruebas): `retail.tienda_x(`.
  const archivos = (dir) =>
    readdirSync(dir).flatMap((nombre) => {
      const ruta = join(dir, nombre);
      if (statSync(ruta).isDirectory()) return nombre === "node_modules" ? [] : archivos(ruta);
      return /\.(ts|tsx)$/.test(nombre) && !/\.test\.tsx?$/.test(nombre) ? [ruta] : [];
    });
  const nombres = new Set(
    ["app", "components", "lib"].flatMap((c) => archivos(join("apps/tienda", c))).flatMap((ruta) => [...readFileSync(ruta, "utf8").matchAll(/\bretail\.(tienda_[a-z0-9_]+)\s*\(/g)].map((m) => m[1])),
  );
  const lista = [...nombres].map((n) => `'${n}'`).join(", ");
  const r = correr(`begin;\n${APLICAR}\nselect json_build_object(
      'encontradas', (select count(distinct p.proname) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in (${lista})),
      'devuelven_arreglo_o_filas', (select coalesce(json_agg(p.proname order by p.proname), '[]'::json) from pg_proc p join pg_type t on t.oid = p.prorettype
                                     where p.pronamespace = 'retail'::regnamespace and p.proname in (${lista}) and (p.proretset or t.typcategory in ('A', 'C'))),
      'reciben_arreglo', (select coalesce(json_agg(distinct p.proname order by p.proname), '[]'::json) from pg_proc p
                           where p.pronamespace = 'retail'::regnamespace and p.proname in (${lista})
                             and exists (select 1 from unnest(p.proargtypes::oid[]) a join pg_type t on t.oid = a where t.typcategory = 'A')));\n${FIN}`);
  if (!r.ok) {
    esperar("leer en la base las funciones que la tienda llama", false, r.mensaje);
  } else {
    const d = JSON.parse(r.salida.split("\n").at(-1));
    // «Casi todas»: una base a la que le falta una migración posterior de la tienda (la prueba solo mete la suya) no tiene las últimas.
    esperar(`el código de la tienda nombra ${nombres.size} funciones retail.tienda_* y la base tiene ${d.encontradas} (si no encuentra casi todas, no prueba nada)`, nombres.size > 60 && d.encontradas >= nombres.size * 0.9);
    esperar(
      "ninguna devuelve un arreglo, un tipo compuesto ni filas: todas responden jsonb, texto, número, sí/no o nada, que el driver lee sin la consulta de tipos",
      d.devuelven_arreglo_o_filas.length === 0,
      `devuelven algo que el driver ya no sabe leer: ${d.devuelven_arreglo_o_filas.join(", ")}`,
    );
    esperar(
      "solo las dos de los avisos reciben un arreglo (la tienda se lo manda como texto JSON: lib/candados.test.ts)",
      JSON.stringify(d.reciben_arreglo) === JSON.stringify(["tienda_avisos_borrar", "tienda_avisos_quitar_de_bandeja"]),
      `reciben un arreglo: ${d.reciben_arreglo.join(", ")}. Una nueva tiene que mandarse como texto JSON y sumarse aquí y en lib/candados.test.ts.`,
    );
  }
}

console.log(
  `\n${total - fallos}/${total} pasaron${ROMPER ? ` (con el mutante «${ROMPER}» metido en cada transacción: tiene que haber rojos)` : YA_ESTA ? "" : " (con la migración metida en cada transacción: la base no la tiene)"}.`,
);
process.exit(fallos ? 1 : 0);
