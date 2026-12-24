#!/usr/bin/env node
/**
 * Las dos huellas de la tienda y los niveles de stock aparte (ADR-0760; migración 20261223022000) contra el Postgres local — CAYLA V2.
 *
 * QUÉ PRUEBA. La tienda guarda el catálogo y el probador mientras no cambie `tienda_huella_estable()`, y les pone el stock de ahora desde
 * `tienda_niveles(sede)`, que guarda (como los filtros, los looks y la ficha) mientras no cambien ni esa ni `tienda_huella_stock()`. Si una
 * huella no cambiara con algo que esas lecturas muestran, la tienda mostraría un precio o un stock viejo hasta el cambio de día. Por eso:
 *   1. Permisos: las dos huellas y los niveles son puertas de la tienda (security definer, con su search_path, solo de `tienda_web`), y
 *      `fn_tienda_libres_web` es regla interna. Como `tienda_web` responden, dos veces seguidas lo mismo.
 *   2. LA PROMESA: el catálogo y el probador con su stock BORRADO y vuelto a poner desde `tienda_niveles` son, byte por byte (md5), lo que
 *      devuelven `tienda_catalogo` y `tienda_probador`: con la base como está y con stock armado (Cuarentena, apartado, almacén, el
 *      Taller, una talla retirada, cada umbral, sin tiendas en la web), con «Todas», con cada tienda de la web y con una que no lo está.
 *      Las dos funciones de siempre son el oráculo: no se tocan.
 *   3. Las filas que mira la huella del stock (`fn_tienda_libres_web`) son las de la regla (`fn_tienda_disponible`), con tope en 4; y las
 *      tallas que suman en los niveles (`fn_tienda_ofrecidas`), las que ofrece la regla del precio (`fn_tienda_precios`).
 *   4. LO QUE PIDIÓ FELIPE:
 *        · una VENTA que no cambia ningún nivel (de 9 a 8, o de 5 a 4) NO mueve ninguna huella, y lo que se ve no cambia. CONTROL: la
 *          huella de antes (`tienda_catalogo_version`, que cuenta movimientos) sí cambia con esa misma venta;
 *        · una venta que AGOTA una talla, o que la deja en 3, mueve la del stock (no la estable) y cambia lo que se ve;
 *        · un PRECIO, una PRENDA NUEVA en la Vitrina, una CAMPAÑA que empieza o termina por fecha (sin escribir nada), una foto, un
 *          look, un recorte, una orden del Taller, una prenda que LLEGA por primera vez a una tienda («Lo nuevo» y la etapa) mueven la estable.
 *   5. Lo que la tienda no muestra no mueve ninguna: un apartado sí (baja lo libre), pero no un movimiento del piso al almacén, el stock
 *      del Taller, una tienda que no está en la web, una prenda sin publicar, una caja que se abre ni un cliente nuevo.
 *   6. «Más vendidos», A PROPÓSITO fuera de la huella: una venta puede mover el puesto y la huella estable no cambia (su copia se rehace
 *      con el día de Lima). La prueba lo deja escrito para que nadie lo tome por un descuido.
 *   7. COBERTURA (el candado contra el olvido): recorre en la base todas las funciones que llaman las lecturas guardadas por huella y falla si
 *      alguna lee una tabla que la huella estable no mira (ni por su suma de hashes ni por el contador del catálogo), si una función que lee
 *      `stock` o `movimientos` no está en la lista de «cómo la cubre la huella», si falta una función en la lista de la huella, o si una
 *      mira el reloj: hasta el 2026-12-22 una copia vivía 10 minutos como mucho; ahora, lo que cambie con la hora no se vería hasta mañana.
 *   8. MUTANTES: la estable sin la Vitrina, la que vuelve a contar todos los movimientos, la que no mira lo que se subió tarde, las tallas
 *      que ofrecen lo que está en S/ 0, la del stock con el tope en 2 y la que no resta lo apartado hacen fallar su caso.
 *   9. La migración se puede pegar dos veces.
 *  10. La conexión sin la consulta de tipos (`fetch_types: false` en apps/tienda/lib/base.ts): ninguna función que la tienda llama devuelve
 *      un arreglo ni filas (el driver ya no sabría leerlos), y las únicas que reciben un arreglo son las dos de los avisos, que la tienda
 *      manda como texto JSON (lo vigila apps/tienda/lib/candados.test.ts).
 *
 * CÓMO. Cada escenario corre en su transacción con ROLLBACK, como Felipe (líder): nunca se commitea nada. Si la base todavía no tiene la
 * migración, la mete dentro de cada transacción.
 *
 * DA POR SENTADO: el seed (Felipe líder; «Blusa Emma» CMS en BEI y NEG, tallas S/M/L; «Pantalón Carla»; Tienda Trujillo y Tienda Lima con
 * piso, almacén y Cuarentena; el Taller) y la tienda online con su huella (20261113202000 y las que la siguieron).
 *
 * USO
 *   node scripts/pruebas/tienda_huellas.mjs                  → contra la base `postgres` del stack local
 *   node scripts/pruebas/tienda_huellas.mjs --base cayla_x   → contra otra base del mismo contenedor
 *   … --romper <mutante> (vitrina, movimientos, tarde, precio, tope, apartado) → metido en cada transacción: tiene que salir en ROJO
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
const MIGRACION = "supabase/migrations/20261223022000_tienda_huellas_y_niveles.sql";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (y Admin): publica en la Vitrina

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 128 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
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
if (correr("select to_regprocedure('retail.tienda_catalogo_version()') is not null;").salida !== "t") {
  console.error("Falta la tienda online con su huella en la base: aplica las migraciones de supabase/migrations.");
  process.exit(2);
}

const TEXTO_MIGRACION = readFileSync(MIGRACION, "utf8");
const YA_ESTA = correr("select to_regprocedure('retail.tienda_huella_estable()') is not null;").salida === "t";

/** La migración con UN texto cambiado (un mutante). Falla si el texto no aparece exactamente `veces`. */
function mutante(viejo, nuevo, veces = 1) {
  const partes = TEXTO_MIGRACION.split(viejo);
  if (partes.length - 1 !== veces) throw new Error(`el mutante «${viejo.slice(0, 60)}…» esperaba ${veces} aparición(es) y encontró ${partes.length - 1}`);
  return partes.join(nuevo);
}
const MUTANTES = {
  // La estable sin la Vitrina: quitar una prenda de la web no la mueve.
  vitrina: () => mutante("    (select coalesce(sum(hash_record_extended(t, 0)), 0) from retail.vitrina_productos t)::text,\n", ""),
  // La estable que vuelve a contar TODOS los movimientos desde ayer (lo de antes): cualquier venta la mueve.
  movimientos: () =>
    mutante(
      "    -- 4. Las tablas chicas que la tienda lee y el contador no cubre: suma de un hash de 64 bits por fila (exacta en numeric).\n",
      "    (select count(*) from retail.movimientos m where m.created_at >= ((retail.fn_hoy_lima() - 1)::timestamp at time zone 'America/Lima'))::text,\n",
    ),
  // La estable que solo mira las llegadas por su hora: no ve la que se contó sin conexión hace días y se subió recién.
  tarde: () => mutante("where l.subida_en >= ", "where false and l.subida_en >= "),
  // Las tallas que se ofrecen, también las que están en S/ 0.
  precio: () =>
    mutante("from tallas t where t.precio > 0", "from tallas t where t.precio >= 0").replace("from tallas t where not t.precio > 0", "from tallas t where not t.precio >= 0"),
  // La del stock con el tope en 2: no ve una talla que pasa de 4 a 3.
  tope: () => mutante("- sum(s.cantidad_apartada), 4)::integer", "- sum(s.cantidad_apartada), 2)::integer"),
  // La del stock que no resta lo apartado: no ve un apartado.
  apartado: () => mutante(" - sum(s.cantidad_apartada)", "", 2),
};
// `--romper <mutante>` lo mete en CADA transacción, para VER la prueba en rojo (el control de una entrega). No es para el CI: sin la
// bandera, la sección 8 ya exige que cada mutante haga fallar su caso.
const ROMPER = arg("--romper");
if (ROMPER && !MUTANTES[ROMPER]) {
  console.error(`--romper acepta: ${Object.keys(MUTANTES).join(", ")}`);
  process.exit(2);
}
const APLICAR = ROMPER ? MUTANTES[ROMPER]() : YA_ESTA ? "" : TEXTO_MIGRACION;

// Lo que hace la tienda con una copia guardada, escrito en SQL para comparar con la base: borra el stock que traía y pone el de los niveles.
const MEZCLA = `
create function pg_temp.nivel(p_lista jsonb, p_sedes jsonb) returns jsonb language sql immutable as $f$
  select jsonb_build_object(
    'total', coalesce(p_lista -> 0, to_jsonb(0)),
    'sedes', coalesce((select jsonb_object_agg(s.id, coalesce(p_lista -> (s.n::integer), to_jsonb(0)))
                         from jsonb_array_elements_text(p_sedes) with ordinality as s (id, n)), '{}'::jsonb))
$f$;
create function pg_temp.catalogo_con_niveles(p_catalogo jsonb, p_niveles jsonb) returns jsonb language sql immutable as $f$
  select jsonb_set(p_catalogo, '{prendas}', coalesce((
    select jsonb_agg(jsonb_set(x - 'stock', '{stock}', pg_temp.nivel(p_niveles -> 'prendas' -> (x ->> 'id') -> 'n', p_niveles -> 'sedes')) order by ord)
      from jsonb_array_elements(p_catalogo -> 'prendas') with ordinality as p (x, ord)), '[]'::jsonb))
$f$;
create function pg_temp.probador_con_niveles(p_probador jsonb, p_niveles jsonb) returns jsonb language sql immutable as $f$
  select jsonb_set(p_probador, '{prendas}', coalesce((
    select jsonb_agg(jsonb_set(x, '{colores}', coalesce((
             select jsonb_agg(jsonb_set(c - 'stock', '{stock}', pg_temp.nivel(p_niveles -> 'prendas' -> (x ->> 'id') -> 'c' -> (c ->> 'codigo'), p_niveles -> 'sedes')) order by ord2)
               from jsonb_array_elements(x -> 'colores') with ordinality as k (c, ord2)), '[]'::jsonb)) order by ord)
      from jsonb_array_elements(p_probador -> 'prendas') with ordinality as p (x, ord)), '[]'::jsonb))
$f$;
-- «t» si, en esa tienda, el catálogo y el probador rearmados desde los niveles son los de la base; si no, qué falló.
create function pg_temp.iguales(p_sede uuid) returns text language sql as $f$
  select case when md5(c::text) <> md5(pg_temp.catalogo_con_niveles(c, n)::text) then 'el catálogo difiere'
              when md5(p::text) <> md5(pg_temp.probador_con_niveles(p, n)::text) then 'el probador difiere'
              else 't' end
    from (select retail.tienda_catalogo(p_sede) as c, retail.tienda_probador(p_sede) as p, retail.tienda_niveles(p_sede) as n) x
$f$;
-- Las filas que mira la huella del stock contra las de la regla (con tope en 4): cuántas de diferencia (0 = las mismas).
create function pg_temp.filas_de_mas_o_de_menos() returns bigint language sql as $f$
  with regla as (
    select d.variante_id, d.ubicacion_id, least(d.disponible, 4) as libre
      from retail.fn_tienda_disponible(array(select vp.producto_id from retail.vitrina_productos vp where vp.publicado), retail.fn_tienda_sedes_web()) d
  ),
  huella as (select l.variante_id, l.ubicacion_id, l.libre from retail.fn_tienda_libres_web() l)
  select (select count(*) from (select * from huella except all select * from regla) a) + (select count(*) from (select * from regla except all select * from huella) b)
$f$;
`;
/** En todas las tiendas que se pueden pedir: «Todas», cada una de la web y el Taller (que no está en la web y cuenta como «Todas»). */
const IGUALES_EN_TODAS = `(select coalesce(string_agg(distinct pg_temp.iguales(s.id), ', '), 'sin tiendas')
   from (select null::uuid as id union all select unnest(retail.fn_tienda_sedes_web())
         union all (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.nombre limit 1)) s)`;

const ALMACEN = "https://prueba.supabase.co/storage/v1/object/public/retail-productos-fotos/";

/** El punto de partida: Trujillo y Lima en la web, umbral 3, sin campañas, Emma publicada con 2 NEG M en el piso de Lima y nada más. */
function preparar(aplicar = APLICAR) {
  return `
begin;
${aplicar}
${MEZCLA}
set local request.jwt.claim.sub = '${FELIPE}';
update retail.vitrina_productos set publicado = false where publicado;
update retail.etiquetas set activo = false where activo and descuento_pct is not null;
update retail.vitrina_looks set publicado = false where publicado;
update retail.configuracion_tienda_web set quedan_pocas_desde = 3 where id;
update retail.ubicacion_datos_web set mostrar = false where mostrar;
select id as emma, categoria_id as emma_cat from retail.productos where referencia = 'Blusa Emma' \\gset
select id as carla from retail.productos where referencia = 'Pantalón Carla' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
select id as lim_piso from retail.sububicaciones where ubicacion_id = :'lim' and tipo = 'piso_venta' \\gset
select id as lim_alm from retail.sububicaciones where ubicacion_id = :'lim' and tipo = 'almacen_tienda' \\gset
select id as lim_cua from retail.sububicaciones where ubicacion_id = :'lim' and tipo = 'cuarentena' \\gset
select id as tru_piso from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'piso_venta' \\gset
select v.id as neg_m from retail.variantes v join retail.tallas ta on ta.id = v.talla_id where v.producto_id = :'emma' and v.color_codigo = 'NEG' and ta.valor = 'M' \\gset
select v.id as neg_s from retail.variantes v join retail.tallas ta on ta.id = v.talla_id where v.producto_id = :'emma' and v.color_codigo = 'NEG' and ta.valor = 'S' \\gset
select v.id as bei_m from retail.variantes v join retail.tallas ta on ta.id = v.talla_id where v.producto_id = :'emma' and v.color_codigo = 'BEI' and ta.valor = 'M' \\gset
select v.id as carla_1 from retail.variantes v where v.producto_id = :'carla' and v.activo order by v.codigo limit 1 \\gset
update retail.stock set cantidad = 0, cantidad_apartada = 0
 where variante_id in (select id from retail.variantes where producto_id in (:'emma', :'carla')) and (cantidad <> 0 or cantidad_apartada <> 0);
update retail.ubicaciones set whatsapp_numero = '987000001' where id = :'tru';
update retail.ubicaciones set whatsapp_numero = '987000002' where id = :'lim';
-- Sin orden propio: la web las ordena por nombre («ZZ Lima» y después «ZZ Trujillo»), traiga lo que traiga la base.
insert into retail.ubicacion_datos_web (ubicacion_id, nombre_web, direccion, mostrar, orden)
values (:'tru', 'ZZ Trujillo', 'Av. de prueba 1', true, null), (:'lim', 'ZZ Lima', 'Av. de prueba 2', true, null)
on conflict (ubicacion_id) do update set nombre_web = excluded.nombre_web, direccion = excluded.direccion, mostrar = true, orden = null;
select retail.vitrina_mostrar(array[:'emma']::uuid[], true) \\gset
${poner("neg_m", "lim", "lim_piso", 2)}`;
}
/** Deja EXACTAMENTE `cantidad` (y `apartada`) de una talla en un lugar (`lugar`: una variable de psql, o null = sin lugar). */
function poner(variante, sede, lugar, cantidad, apartada = 0) {
  return `insert into retail.stock (variante_id, ubicacion_id, sububicacion_id, cantidad, cantidad_apartada)
values (:'${variante}', :'${sede}', ${lugar ? `:'${lugar}'` : "null"}, ${cantidad}, ${apartada})
on conflict on constraint stock_variante_ubicacion_sububicacion_key do update set cantidad = excluded.cantidad, cantidad_apartada = excluded.cantidad_apartada;
`;
}
const FIN = "rollback;\n";
const COMO_TIENDA = `grant tienda_web to current_user with set true;\nset local role tienda_web;\n`;

// Lo que se ve, para comparar antes y después. «Más vendidos» va aparte (sección 6): su puesto sale de las ventas de 30 días.
const SIN_VENDIDOS = (catalogo) => `(select coalesce(jsonb_agg(x - 'vendidos' order by ord), '[]'::jsonb) from jsonb_array_elements(${catalogo} -> 'prendas') with ordinality as p (x, ord))`;
const SE_VE = {
  catalogo: `md5(${SIN_VENDIDOS("retail.tienda_catalogo(null)")}::text)`,
  catalogo_lim: `md5(${SIN_VENDIDOS("retail.tienda_catalogo(:'lim')")}::text)`,
  catalogo_tru: `md5(${SIN_VENDIDOS("retail.tienda_catalogo(:'tru')")}::text)`,
  probador: "md5(retail.tienda_probador(null)::text)",
  filtros_lim: "md5(retail.tienda_filtros(:'lim')::text)",
  ficha_lim: "md5(coalesce(retail.tienda_ficha(:'emma', :'lim'), 'null'::jsonb)::text)",
  looks: "md5(retail.tienda_looks(null)::text)",
  niveles: "md5(retail.tienda_niveles(null)::text)",
};
/** La foto de antes del cambio: las tres huellas (la de antes y las dos nuevas) y lo que muestra cada lectura. */
const FOTO = `select retail.tienda_catalogo_version() as v0, retail.tienda_huella_estable() as e0, retail.tienda_huella_stock() as s0,
       ${Object.entries(SE_VE).map(([k, expr]) => `${expr} as ${k}_0`).join(",\n       ")} \\gset
`;
/** «¿cambió la estable?|¿la del stock?|¿lo que se ve en `lecturas`?» (una letra por lectura), y deshace todo. */
const CAMBIO = (...lecturas) =>
  `select concat_ws('|', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0'${lecturas.map((l) => `, ${SE_VE[l]} <> :'${l}_0'`).join("")});\n${FIN}`;
/** Lo mismo, con la huella de antes delante: «¿cambió la de antes?|¿la estable?|¿la del stock?|…». */
const CAMBIO_CON_LA_DE_ANTES = (...lecturas) =>
  `select concat_ws('|', retail.tienda_catalogo_version() <> :'v0', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0'${lecturas.map((l) => `, ${SE_VE[l]} <> :'${l}_0'`).join("")});\n${FIN}`;

/** Vende una unidad en Lima con una caja abierta de prueba (lo mismo que tienda_catalogo_version.mjs). */
const VENDER_EN_LIMA = (variante) =>
  `select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'lim' and estado = 'abierta') c) as _cerro \\gset
select retail.abrir_caja(:'lim', 100.00, 'prueba de las huellas de la tienda') as _caja \\gset
select retail.registrar_venta(:'lim',
  jsonb_build_array(jsonb_build_object('variante_id', :'${variante}', 'cantidad', 1, 'precio_unitario', retail.fn_precio_en_sede(:'${variante}', :'lim'), 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', retail.fn_precio_en_sede(:'${variante}', :'lim'))),
  null, gen_random_uuid()) as _venta \\gset
`;

/** `fn_hoy_lima` que mira un día de prueba (`prueba.hoy`) o, sin él, el de verdad. Se pone ANTES de la foto: así la huella solo cambia por la fecha. */
const RELOJ_DE_PRUEBA = `create or replace function retail.fn_hoy_lima() returns date language sql stable as $f$
  select coalesce(nullif(current_setting('prueba.hoy', true), '')::date, (now() at time zone 'America/Lima')::date)
$f$;
`;
const MANANA = `select set_config('prueba.hoy', ((now() at time zone 'America/Lima')::date + 1)::text, true) as _hoy \\gset\n`;

/** Una prenda nueva que nunca llegó a una tienda (sin stock ni movimientos), publicada. `:'nueva'` es su id y `:'nueva_1'` una talla. */
const PRENDA_NUEVA = `
insert into retail.productos (categoria_id, referencia, descripcion, estado, codigo, marca_id, proveedor_id, estado_alta)
select p.categoria_id, 'ZZ Blusa de las huellas', 'Prueba de las huellas', 'activo', 'ZZH-0001', p.marca_id, p.proveedor_id, 'aprobado'
  from retail.productos p where p.id = :'emma' returning id as nueva \\gset
insert into retail.variantes (producto_id, color_codigo, talla_id, sku, codigo, precio, costo, activo)
select :'nueva', v.color_codigo, v.talla_id, 'ZZH-0001-' || row_number() over (order by v.codigo), 'ZZH0001' || row_number() over (order by v.codigo), v.precio, v.costo, true
  from retail.variantes v where v.producto_id = :'emma' and v.color_codigo = 'BEI';
select v.id as nueva_1 from retail.variantes v where v.producto_id = :'nueva' order by v.codigo limit 1 \\gset
insert into retail.vitrina_productos (producto_id, publicado, publicado_en) values (:'nueva', true, now())
on conflict (producto_id) do update set publicado = true, publicado_en = now();
`;
/** ¿Está esa prenda en el catálogo de «Todas»?, y su «Lo nuevo». */
const EN_EL_CATALOGO = (producto) => `exists (select 1 from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'${producto}')`;

// ---------------------------------------------------------------- 1. Permisos
console.log("1. Permisos");
for (const [firma, nombre] of [
  ["retail.tienda_huella_estable()", "tienda_huella_estable"],
  ["retail.tienda_huella_stock()", "tienda_huella_stock"],
  ["retail.tienda_niveles(uuid)", "tienda_niveles"],
]) {
  esperarValor(
    `${nombre}: security definer con su search_path, y solo de tienda_web`,
    correr(`begin;\n${APLICAR}\nselect concat_ws('|', p.prosecdef, exists (select 1 from unnest(p.proconfig) x where x like 'search\\_path=%'),
        has_function_privilege('public', p.oid, 'EXECUTE'), has_function_privilege('anon', p.oid, 'EXECUTE'),
        has_function_privilege('authenticated', p.oid, 'EXECUTE'), has_function_privilege('tienda_web', p.oid, 'EXECUTE'))
      from pg_proc p where p.oid = '${firma}'::regprocedure;\n${FIN}`),
    "t|t|f|f|f|t",
  );
}
for (const firma of ["retail.fn_tienda_libres_web()", "retail.fn_tienda_ofrecidas(uuid[], uuid)"]) {
  esperarValor(
    `${firma.replace(/^retail\.|\(.*$/g, "")}: regla interna (sin security definer; ni public, ni anon, ni authenticated, ni tienda_web la ejecutan)`,
    correr(`begin;\n${APLICAR}\nselect concat_ws('|', p.prosecdef, has_function_privilege('public', p.oid, 'EXECUTE'), has_function_privilege('anon', p.oid, 'EXECUTE'),
        has_function_privilege('authenticated', p.oid, 'EXECUTE'), has_function_privilege('tienda_web', p.oid, 'EXECUTE'))
      from pg_proc p where p.oid = '${firma}'::regprocedure;\n${FIN}`),
    "f|f|f|f|f",
  );
}
esperarValor(
  "como tienda_web: cada huella son 32 letras, dos veces seguidas la misma y la misma que junto a la lectura (la misma foto de la base); los niveles traen las tiendas de la web",
  correr(`${preparar()}${COMO_TIENDA}
    select concat_ws('|', length(retail.tienda_huella_estable()), length(retail.tienda_huella_stock()),
      retail.tienda_huella_estable() = retail.tienda_huella_estable(), retail.tienda_huella_stock() = retail.tienda_huella_stock(),
      (select x.e = retail.tienda_huella_estable() and x.s = retail.tienda_huella_stock()
         from (select retail.tienda_huella_estable() as e, retail.tienda_huella_stock() as s, retail.tienda_catalogo(null) as c, retail.tienda_niveles(null) as n) x),
      jsonb_array_length(retail.tienda_niveles(null) -> 'sedes'));\n${FIN}`),
  "32|32|t|t|t|2",
);

// ---------------------------------------------------------------- 2. La promesa: lo rearmado desde los niveles es lo que arma la base
console.log("2. El catálogo y el probador rearmados desde los niveles son, byte por byte, los de la base");
esperarValor(
  "con la base como está (todo lo publicado): «Todas», cada tienda de la web y el Taller",
  correr(`begin;\n${APLICAR}\n${MEZCLA}\nselect ${IGUALES_EN_TODAS};\n${FIN}`),
  "t",
);
// Emma con recortes (entra al probador) y stock de todo tipo: en Lima, NEG M 5 en el piso y 2 en el almacén con 1 apartada, NEG S 1,
// BEI M 3 con 3 apartadas (0 libres) y 4 en Cuarentena (0 libres); en Trujillo, NEG S 2; en el Taller, NEG M 84 (no es tienda).
const CON_PROBADOR = `update retail.vitrina_productos set largo_cm = 62 where producto_id = :'emma';
insert into retail.producto_fotos (producto_id, url, color_codigo, es_principal, orden)
values (:'emma', '${ALMACEN}productos/prueba-huellas.webp', 'NEG', true, 0);
insert into retail.foto_recortes (foto, recorte, proporcion, estado) values ('productos/prueba-huellas.webp', 'recortes/prueba-huellas.png', 0.5, 'listo');
`;
const STOCK_VARIADO = [
  poner("neg_m", "lim", "lim_piso", 5),
  poner("neg_m", "lim", "lim_alm", 2, 1),
  poner("neg_s", "lim", "lim_piso", 1),
  poner("bei_m", "lim", "lim_piso", 3, 3),
  poner("bei_m", "lim", "lim_cua", 4),
  poner("neg_s", "tru", "tru_piso", 2),
  poner("neg_m", "taller", null, 84),
].join("");
esperarValor(
  "con stock de todo tipo (piso, almacén, apartado, Cuarentena, el Taller) y Emma en el probador: iguales, y las filas de la huella son las de la regla",
  correr(`${preparar()}${CON_PROBADOR}${STOCK_VARIADO}
    select concat_ws('|', ${IGUALES_EN_TODAS}, pg_temp.filas_de_mas_o_de_menos(), jsonb_array_length(retail.tienda_probador(null) -> 'prendas'),
      retail.tienda_niveles(null) -> 'prendas' -> :'emma' ->> 'n', retail.tienda_niveles(null) -> 'prendas' -> :'emma' -> 'c' ->> 'NEG',
      retail.tienda_niveles(null) -> 'prendas' -> :'emma' -> 'c' ? 'BEI');\n${FIN}`),
  // Cada lista va en el orden de las tiendas de la web (por nombre: «ZZ Lima» y después «ZZ Trujillo»). Todas: 6 + 1 + 2 = 9 («hay»);
  // Lima 7 («hay»); Trujillo 2. El beige no tiene nada libre: no aparece.
  't|0|1|["hay", "hay", 2]|["hay", "hay", 2]|f',
);
for (const umbral of [1, 2]) {
  esperarValor(
    `con «quedan pocas» desde ${umbral}: iguales (el nivel de 2 en Trujillo ${umbral === 1 ? "pasa a «hay»" : "sigue en 2"})`,
    correr(`${preparar()}${CON_PROBADOR}${STOCK_VARIADO}update retail.configuracion_tienda_web set quedan_pocas_desde = ${umbral} where id;
      select concat_ws('|', ${IGUALES_EN_TODAS}, retail.tienda_niveles(null) -> 'prendas' -> :'emma' ->> 'n');\n${FIN}`),
    umbral === 1 ? 't|["hay", "hay", "hay"]' : 't|["hay", "hay", 2]',
  );
}
esperarValor(
  "una talla retirada no cuenta, una prenda sin nada libre no aparece en los niveles y el catálogo la muestra en 0: iguales",
  correr(`${preparar()}${CON_PROBADOR}${poner("neg_m", "lim", "lim_piso", 0)}${poner("neg_s", "lim", "lim_piso", 0)}update retail.variantes set activo = false where id = :'neg_s';
    ${poner("bei_m", "lim", "lim_cua", 4)}
    select concat_ws('|', ${IGUALES_EN_TODAS}, pg_temp.filas_de_mas_o_de_menos(), retail.tienda_niveles(null) -> 'prendas' ? :'emma',
      (select x -> 'stock' ->> 'total' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'emma'));\n${FIN}`),
  "t|0|f|0",
);
esperarValor(
  "la web sin tiendas: iguales (nadie tiene nivel y el catálogo no nombra ninguna tienda)",
  correr(`${preparar()}${CON_PROBADOR}${STOCK_VARIADO}update retail.ubicacion_datos_web set mostrar = false where mostrar;
    select concat_ws('|', ${IGUALES_EN_TODAS}, retail.tienda_niveles(null) ->> 'sedes', retail.tienda_niveles(null) ->> 'prendas', pg_temp.filas_de_mas_o_de_menos());\n${FIN}`),
  "t|[]|{}|0",
);
esperarValor(
  "una talla en S/ 0 con stock no suma donde no se ofrece: al precio de Trujillo (sin precio propio) Lima tiene 2; al de Lima (con precio propio), 4 («hay»). Iguales en las dos",
  correr(`${preparar()}${CON_PROBADOR}${poner("neg_m", "lim", "lim_piso", 2)}${poner("neg_s", "lim", "lim_piso", 2)}update retail.variantes set precio = 0 where id = :'neg_s';
    select retail.poner_precio_sede(:'emma', :'lim', 85.00, 'prueba de las huellas') as _p \\gset
    select concat_ws('|', ${IGUALES_EN_TODAS}, retail.tienda_niveles(:'tru') -> 'prendas' -> :'emma' ->> 'n', retail.tienda_niveles(:'lim') -> 'prendas' -> :'emma' ->> 'n');\n${FIN}`),
  't|[2, 2, 0]|["hay", "hay", 0]',
);

// ---------------------------------------------------------------- 3. Las filas de la huella del stock son las de la regla
console.log("3. La huella del stock mira las filas de la regla (fn_tienda_disponible), con tope en 4");
esperarValor(
  "con la base como está: ni una fila de más ni de menos",
  correr(`begin;\n${APLICAR}\n${MEZCLA}\nselect pg_temp.filas_de_mas_o_de_menos();\n${FIN}`),
  "0",
);
esperarValor(
  "una prenda de prueba publicada no cuenta (la regla la deja fuera)",
  correr(`${preparar()}${STOCK_VARIADO}update retail.productos set es_prueba = true where id = :'emma';
    select concat_ws('|', pg_temp.filas_de_mas_o_de_menos(), (select count(*) from retail.fn_tienda_libres_web()));\n${FIN}`),
  "0|0",
);

// Las tallas que suman en los niveles (`fn_tienda_ofrecidas`) son las que ofrece la regla del precio (`fn_tienda_precios`), sin resolver campañas.
/** Cuántas tallas de diferencia hay entre las dos para esas prendas en esa tienda (0 = las mismas). */
const DIFERENCIAS = (ids, sede) => `(select count(*) from (
    (select o.variante_id, o.producto_id, o.color_codigo from retail.fn_tienda_ofrecidas(${ids}, ${sede}) o
     except all select pv.variante_id, pv.producto_id, pv.color_codigo from retail.fn_tienda_precios(${ids}, ${sede}) pv)
    union all
    (select pv.variante_id, pv.producto_id, pv.color_codigo from retail.fn_tienda_precios(${ids}, ${sede}) pv
     except all select o.variante_id, o.producto_id, o.color_codigo from retail.fn_tienda_ofrecidas(${ids}, ${sede}) o)) d)`;
const PUBLICADAS = "array(select vp.producto_id from retail.vitrina_productos vp where vp.publicado)";
const LAS_DOS = "array[:'emma', :'carla']::uuid[]";
/** Las tallas negras de Emma en S/ 0 en su ficha, y Lima con precio propio para toda la prenda. */
const NEGRO_EN_CERO = `update retail.variantes set precio = 0 where producto_id = :'emma' and color_codigo = 'NEG';
    select retail.poner_precio_sede(:'emma', :'lim', 85.00, 'prueba de las huellas') as _p \\gset
`;
/** «diferencias con «Todas»|en Trujillo|en Lima|en el Taller|tallas activas que NO se ofrecen con «Todas»|en Trujillo|en Lima». */
const OFRECIDAS_EN_TODAS = (ids) => {
  const activas = `(select count(*) from retail.variantes v where v.producto_id = any (${ids}) and v.activo)`;
  const noOfrece = (sede) => `${activas} - (select count(*) from retail.fn_tienda_ofrecidas(${ids}, ${sede}))`;
  return `select concat_ws('|', ${["null", ":'tru'", ":'lim'", ":'taller'"].map((sede) => DIFERENCIAS(ids, sede)).join(", ")}, ${["null", ":'tru'", ":'lim'"].map(noOfrece).join(", ")});\n`;
};
console.log("3b. fn_tienda_ofrecidas da las mismas tallas que fn_tienda_precios");
esperarValor(
  "con la base como está: todo lo publicado, con «Todas», con cada tienda de la web y con el Taller (que no está en la web)",
  correr(`begin;\n${APLICAR}\nselect ${DIFERENCIAS(PUBLICADAS, "null")}
      + (select coalesce(sum(${DIFERENCIAS(PUBLICADAS, "s.id")}), 0) from unnest(retail.fn_tienda_sedes_web()) as s (id))
      + ${DIFERENCIAS(PUBLICADAS, "(select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.nombre limit 1)")};\n${FIN}`),
  "0",
);
esperarValor(
  "el negro de Emma en S/ 0 y Lima con precio propio: se ofrece en Lima y con «Todas», no en Trujillo (faltan sus 3 tallas)",
  correr(`${preparar()}${NEGRO_EN_CERO}${OFRECIDAS_EN_TODAS(LAS_DOS)}${FIN}`),
  "0|0|0|0|0|3|0",
);
esperarValor(
  "un obsequio (S/ 0 en una familia que admite el 0) no se ofrece ni con precio de tienda; una talla retirada, tampoco; sin prendas, nada",
  correr(`${preparar()}${NEGRO_EN_CERO}
    update retail.familias set entra_a_motores = false where codigo = (select c.familia from retail.categorias c where c.id = :'emma_cat');
    update retail.variantes set activo = false where id = :'carla_1';
    select concat_ws('|', ${DIFERENCIAS(LAS_DOS, "null")}, ${DIFERENCIAS(LAS_DOS, ":'lim'")},
      (select count(*) from retail.fn_tienda_ofrecidas(array[:'emma']::uuid[], :'lim') o join retail.variantes v on v.id = o.variante_id where v.color_codigo = 'NEG'),
      exists (select 1 from retail.fn_tienda_ofrecidas(array[:'carla']::uuid[], null) o where o.variante_id = :'carla_1'),
      (select count(*) from retail.fn_tienda_ofrecidas('{}'::uuid[], null)), (select count(*) from retail.fn_tienda_ofrecidas(null, :'lim')));\n${FIN}`),
  "0|0|0|f|0|0",
);

// ---------------------------------------------------------------- 4. Lo que pidió Felipe
console.log("4. Qué mueve cada huella");
esperarValor(
  "una VENTA que no cambia ningún nivel (de 9 a 8): la huella de ANTES cambia (control: es una venta de verdad) y NINGUNA de las nuevas; lo que se ve, igual",
  correr(`${preparar()}${poner("neg_m", "lim", "lim_piso", 9)}${FOTO}${VENDER_EN_LIMA("neg_m")}
    ${CAMBIO_CON_LA_DE_ANTES("catalogo", "catalogo_lim", "ficha_lim", "filtros_lim", "niveles")}`),
  "t|f|f|f|f|f|f|f",
);
esperarValor(
  "una venta de 5 a 4 tampoco: de 4 para arriba la tienda dice «hay»",
  correr(`${preparar()}${poner("neg_m", "lim", "lim_piso", 5)}${FOTO}${VENDER_EN_LIMA("neg_m")}${CAMBIO_CON_LA_DE_ANTES("catalogo_lim", "ficha_lim", "niveles")}`),
  "t|f|f|f|f|f",
);
esperarValor(
  "una venta que AGOTA una talla (la última NEG M de Lima): cambia la del stock y NO la estable; cambian el catálogo de Lima (por sus niveles), la ficha y los filtros",
  correr(`${preparar()}${poner("neg_m", "lim", "lim_piso", 1)}${FOTO}${VENDER_EN_LIMA("neg_m")}${CAMBIO("catalogo_lim", "ficha_lim", "filtros_lim", "niveles")}`),
  "f|t|t|t|t|t",
);
esperarValor(
  "una venta de 4 a 3: «hay» pasa a «quedan 3». Cambia la del stock y lo que se ve",
  correr(`${preparar()}${poner("neg_m", "lim", "lim_piso", 4)}${FOTO}${VENDER_EN_LIMA("neg_m")}${CAMBIO("catalogo_lim", "ficha_lim", "niveles")}`),
  "f|t|t|t|t",
);
esperarValor(
  "y con la del stock cambiada, el catálogo guardado ANTES de la venta más los niveles de DESPUÉS es el catálogo de después (lo que la tienda arma)",
  correr(`${preparar()}${poner("neg_m", "lim", "lim_piso", 1)}select retail.tienda_catalogo(:'lim') as guardado \\gset
    ${VENDER_EN_LIMA("neg_m")}
    select concat_ws('|', md5(${SIN_VENDIDOS("pg_temp.catalogo_con_niveles(:'guardado'::jsonb, retail.tienda_niveles(:'lim'))")}::text) = md5(${SIN_VENDIDOS("retail.tienda_catalogo(:'lim')")}::text),
      md5(${SIN_VENDIDOS(":'guardado'::jsonb")}::text) = md5(${SIN_VENDIDOS("retail.tienda_catalogo(:'lim')")}::text));\n${FIN}`),
  "t|f",
);
esperarValor(
  "un CAMBIO DE PRECIO en Trujillo (poner_precio_sede): cambia la estable, no la del stock; cambia el catálogo de Trujillo",
  correr(`${preparar()}${FOTO}select retail.poner_precio_sede(:'emma', :'tru', 123.40, 'prueba de las huellas') as _p \\gset\n${CAMBIO("catalogo_tru")}`),
  "t|f|t",
);
esperarValor(
  "una PRENDA NUEVA en la Vitrina (Carla, con 2 en Lima): cambian la estable y la del stock, y el catálogo",
  correr(`${preparar()}${poner("carla_1", "lim", "lim_piso", 2)}${FOTO}select retail.vitrina_mostrar(array[:'carla']::uuid[], true) as _v \\gset\n${CAMBIO("catalogo")}`),
  "t|t|t",
);
esperarValor(
  "una prenda nueva SIN stock en la Vitrina: cambia la estable (la del stock no: no tiene niveles) y el catálogo",
  correr(`${preparar()}${FOTO}select retail.vitrina_mostrar(array[:'carla']::uuid[], true) as _v \\gset\n${CAMBIO("catalogo")}`),
  "t|f|t",
);
esperarValor(
  "una CAMPAÑA QUE EMPIEZA MAÑANA: hoy no se ve; mañana, sin escribir nada, cambian la estable y el precio, y Emma lleva la campaña",
  correr(`${preparar()}${RELOJ_DE_PRUEBA}
    insert into retail.etiquetas (nombre, estado, activo, descuento_pct, vigente_desde, estilo)
    values ('ZZ Campaña de las huellas', 'aprobado', true, 20, (now() at time zone 'America/Lima')::date + 1, 'campana') returning id as camp \\gset
    insert into retail.etiqueta_categorias (etiqueta_id, categoria_id) values (:'camp', :'emma_cat');
    ${FOTO}${MANANA}
    select concat_ws('|', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0', ${SE_VE.catalogo} <> :'catalogo_0',
      (select x -> 'campana' ->> 'nombre' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'emma'));\n${FIN}`),
  "t|f|t|ZZ Campaña de las huellas",
);
esperarValor(
  "una CAMPAÑA QUE TERMINA HOY: hoy se ve; mañana, sin escribir nada, cambian la estable y el precio, y Emma ya no la lleva",
  correr(`${preparar()}${RELOJ_DE_PRUEBA}
    insert into retail.etiquetas (nombre, estado, activo, descuento_pct, vigente_hasta, estilo)
    values ('ZZ Campaña de las huellas', 'aprobado', true, 20, (now() at time zone 'America/Lima')::date, 'campana') returning id as camp \\gset
    insert into retail.etiqueta_categorias (etiqueta_id, categoria_id) values (:'camp', :'emma_cat');
    select (select x -> 'campana' ->> 'nombre' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'emma') as hoy_lleva \\gset
    ${FOTO}${MANANA}
    select concat_ws('|', :'hoy_lleva', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0', ${SE_VE.catalogo} <> :'catalogo_0',
      coalesce((select x -> 'campana' ->> 'nombre' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'emma'), 'sin campaña'));\n${FIN}`),
  "ZZ Campaña de las huellas|t|f|t|sin campaña",
);
const CASOS_ESTABLES = [
  ["una FOTO NUEVA de Emma", `insert into retail.producto_fotos (producto_id, url, color_codigo, es_principal, orden)
    values (:'emma', '${ALMACEN}productos/prueba-huellas.webp', 'NEG', true, 0);`, "catalogo"],
  ["quitar a Emma de la Vitrina", "select retail.vitrina_mostrar(array[:'emma']::uuid[], false) as _v \\gset", "catalogo", "t|t|t"],
  ["una insignia (sin descuento) en una talla de Emma", `insert into retail.etiquetas (nombre, estado, activo, estilo) values ('ZZ Insignia de las huellas', 'aprobado', true, 'positivo') returning id as ins \\gset
    insert into retail.variante_etiquetas (variante_id, etiqueta_id) values (:'neg_m', :'ins');`, "catalogo"],
  ["«quedan pocas» desde 1 (el nivel de 2 pasa a «hay»)", "update retail.configuracion_tienda_web set quedan_pocas_desde = 1 where id;", "catalogo_lim"],
  ["Lima deja de mostrarse en la web", "update retail.ubicacion_datos_web set mostrar = false where ubicacion_id = :'lim';", "catalogo", "t|t|t"],
];
for (const [nombre, cambio, lectura, esperado = "t|f|t"] of CASOS_ESTABLES) {
  esperarValor(`${nombre}: cambia la estable${esperado === "t|t|t" ? " (y la del stock: sus niveles ya no cuentan)" : ", no la del stock"}, y lo que se ve`, correr(`${preparar()}${FOTO}${cambio}\n${CAMBIO(lectura)}`), esperado);
}
esperarValor(
  "un LOOK nuevo publicado (antes iban cada medio minuto, sin huella): cambia la estable y lo que devuelve tienda_looks",
  correr(`${preparar()}select retail.vitrina_mostrar(array[:'carla']::uuid[], true) as _v \\gset
    ${poner("carla_1", "lim", "lim_piso", 2)}${FOTO}
    insert into retail.vitrina_looks (nombre, publicado, orden, piezas, publicado_en) values ('ZZ Look de las huellas', true, 1, 2, now()) returning id as look \\gset
    insert into retail.vitrina_look_piezas (look_id, posicion, producto_id, color_codigo, x, y, ancho, giro)
    select :'look'::uuid, 1, :'emma'::uuid, 'NEG', 10, 10, 30, 0
    union all select :'look'::uuid, 2, :'carla'::uuid, (select v.color_codigo from retail.variantes v where v.id = :'carla_1'), 50, 10, 30, 0;
    select concat_ws('|', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0', ${SE_VE.looks} <> :'looks_0',
      jsonb_array_length(retail.tienda_looks(null) -> 'looks'));\n${FIN}`),
  "t|f|t|1",
);
esperarValor(
  "un recorte LISTO de la foto de Emma: cambia la estable y Emma entra al probador",
  correr(`${preparar()}update retail.vitrina_productos set largo_cm = 62 where producto_id = :'emma';
    insert into retail.producto_fotos (producto_id, url, color_codigo, es_principal, orden) values (:'emma', '${ALMACEN}productos/prueba-huellas.webp', 'NEG', true, 0);
    ${FOTO}insert into retail.foto_recortes (foto, recorte, proporcion, estado) values ('productos/prueba-huellas.webp', 'recortes/prueba-huellas.png', 0.5, 'listo');
    select concat_ws('|', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0', ${SE_VE.probador} <> :'probador_0',
      exists (select 1 from jsonb_array_elements(retail.tienda_probador(null) -> 'prendas') x where x ->> 'id' = :'emma'));\n${FIN}`),
  "t|f|t|t",
);
esperarValor(
  "una orden del Taller cambia de estado: cambia la estable (la etapa de la prenda depende de ella)",
  correr(`${preparar()}insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) values (:'taller', :'emma', 'en_proceso', 12) returning id as orden \\gset
    ${FOTO}update retail.producciones set estado = 'anulada' where id = :'orden';
    select concat_ws('|', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0');\n${FIN}`),
  "t|f",
);
esperarValor(
  "una prenda con orden abierta en el Taller que LLEGA por primera vez a una tienda: no estaba en el catálogo; al llegar cambia la estable y aparece",
  correr(`${preparar()}${PRENDA_NUEVA}insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) values (:'taller', :'nueva', 'en_proceso', 12);
    select ${EN_EL_CATALOGO("nueva")} as estaba \\gset
    ${FOTO}${poner("nueva_1", "lim", "lim_piso", 3)}
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (:'nueva_1', :'lim', :'lim_piso', 'entrada', 3, 'carga_inicial');
    select concat_ws('|', :'estaba', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0', ${EN_EL_CATALOGO("nueva")});\n${FIN}`),
  "f|t|t|t",
);
esperarValor(
  "la misma prenda, terminada y guardada en el Taller: entra stock al Taller y la estable cambia (la etapa pasa de «en producción» a «terminada»); sigue sin verse",
  correr(`${preparar()}${PRENDA_NUEVA}insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) values (:'taller', :'nueva', 'en_proceso', 12);
    ${FOTO}${poner("nueva_1", "taller", null, 12)}
    select concat_ws('|', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0', ${EN_EL_CATALOGO("nueva")});\n${FIN}`),
  "t|f|f",
);
esperarValor(
  "«Lo nuevo»: una prenda publicada que nunca había llegado recibe su primera llegada a una tienda: cambia la estable y pasa a «nuevo» (0 días)",
  correr(`${preparar()}${PRENDA_NUEVA}
    select coalesce((select x -> 'nuevo' ->> 'dias' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'nueva'), 'no es nuevo') as antes \\gset
    ${FOTO}insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (:'nueva_1', :'tru', :'tru_piso', 'entrada', 1, 'carga_inicial');
    select concat_ws('|', :'antes', retail.tienda_huella_estable() <> :'e0',
      coalesce((select x -> 'nuevo' ->> 'dias' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'nueva'), 'no es nuevo'));\n${FIN}`),
  "no es nuevo|t|0",
);
esperarValor(
  "una SEGUNDA llegada de una prenda que ya había llegado (hace 40 días) no mueve la estable ni «Lo nuevo»: la recepción de algo que ya estaba en la web no rearma el catálogo",
  correr(`${preparar()}${PRENDA_NUEVA}
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
    values (:'nueva_1', :'tru', :'tru_piso', 'entrada', 1, 'carga_inicial', now() - interval '40 days');
    ${FOTO}insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (:'nueva_1', :'lim', :'lim_piso', 'entrada', 1, 'carga_inicial');
    select concat_ws('|', retail.tienda_catalogo_version() <> :'v0', retail.tienda_huella_estable() <> :'e0', ${SE_VE.catalogo} <> :'catalogo_0');\n${FIN}`),
  "t|f|f",
);
/** La primera llegada de la prenda nueva, contada sin conexión hace 3 días y subida recién (ADR-0725), con la función de «Llegó mercadería». */
const LLEGA_TARDE = `select id as prov from retail.proveedores where activo and tipo = 'mercaderia' order by nombre limit 1 \\gset
    select set_config('request.headers', json_build_object('x-momento', (now() - interval '3 days')::text)::text, true) as _h \\gset
    select retail.recibir_lote(:'tru', :'prov', jsonb_build_array(jsonb_build_object('variante_id', :'nueva_1', 'cantidad', 1)), 'ZZ-HUELLAS', 'prueba de las huellas') as _l \\gset
`;
const NUEVO_DE_LA_NUEVA = `coalesce((select x -> 'nuevo' ->> 'dias' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'nueva'), 'no es nuevo')`;
esperarValor(
  "«Lo nuevo»: la primera llegada CONTADA SIN CONEXIÓN hace 3 días y subida recién (recibir_lote): cambia la estable, sin que suba el contador del catálogo, y pasa a «nuevo» (3 días)",
  correr(`${preparar()}${PRENDA_NUEVA}select ${NUEVO_DE_LA_NUEVA} as antes, retail.fn_catalogo_version() as c0 \\gset
    ${FOTO}${LLEGA_TARDE}
    select concat_ws('|', :'antes', retail.fn_catalogo_version() = :c0, retail.tienda_huella_estable() <> :'e0', ${NUEVO_DE_LA_NUEVA});\n${FIN}`),
  "no es nuevo|t|t|3",
);
esperarValor(
  "y si esa prenda ya había llegado (hace 40 días), lo que se sube tarde no mueve la estable ni «Lo nuevo»",
  correr(`${preparar()}${PRENDA_NUEVA}
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
    values (:'nueva_1', :'lim', :'lim_piso', 'entrada', 1, 'carga_inicial', now() - interval '40 days');
    ${FOTO}${LLEGA_TARDE}
    select concat_ws('|', retail.tienda_huella_estable() <> :'e0', ${SE_VE.catalogo} <> :'catalogo_0', ${NUEVO_DE_LA_NUEVA});\n${FIN}`),
  "f|t|no es nuevo",
);
esperarValor(
  "una entrada de producción al Taller de una prenda con orden que YA se vende en tienda (Emma) no mueve la estable: su etapa sigue siendo «en tienda»",
  correr(`${preparar()}insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) values (:'taller', :'emma', 'en_proceso', 12);
    select (select e.etapa from retail.fn_productos_por_etapa(array[:'emma']::uuid[]) e) as etapa \\gset
    ${FOTO}${poner("neg_m", "taller", null, 12)}
    select concat_ws('|', :'etapa', retail.tienda_huella_estable() <> :'e0', retail.tienda_huella_stock() <> :'s0', ${SE_VE.catalogo} <> :'catalogo_0');\n${FIN}`),
  "en_tienda|f|f|f",
);
esperarValor(
  "una función de las lecturas se reemplaza (una migración que cambia una regla): cambia la estable",
  correr(`${preparar()}${FOTO}select pg_get_functiondef('retail.fn_tienda_nivel(integer,integer)'::regprocedure) \\gexec
    select retail.tienda_huella_estable() <> :'e0';\n${FIN}`),
  "t",
);

// ---------------------------------------------------------------- 5. Lo que cambia lo libre, y lo que no
console.log("5. El stock que la tienda muestra, y el que no");
const CASOS_DE_STOCK = [
  ["un APARTADO (de 2 libres queda 1)", poner("neg_m", "lim", "lim_piso", 2, 1), "f|t|t"],
  ["lo que pasa a CUARENTENA deja de estar libre", `${poner("neg_m", "lim", "lim_piso", 0)}${poner("neg_m", "lim", "lim_cua", 2)}`, "f|t|t"],
  ["una talla que llega a Trujillo (de 0 a 1)", poner("neg_m", "tru", "tru_piso", 1), "f|t|t"],
  ["del piso al ALMACÉN de la misma tienda (sigue libre)", `${poner("neg_m", "lim", "lim_piso", 1)}${poner("neg_m", "lim", "lim_alm", 1)}`, "f|f|f"],
  ["stock en el TALLER de una prenda sin orden (no es una tienda)", poner("neg_m", "taller", null, 50), "f|f|f"],
  ["stock de una prenda SIN PUBLICAR (Carla)", poner("carla_1", "lim", "lim_piso", 7), "f|f|f"],
];
for (const [nombre, cambio, esperado] of CASOS_DE_STOCK) {
  esperarValor(`${nombre}: ${esperado === "f|t|t" ? "cambia la del stock y la ficha" : "no cambia ninguna huella ni la ficha"}`, correr(`${preparar()}${FOTO}${cambio}${CAMBIO("ficha_lim")}`), esperado);
}
esperarValor(
  "stock en una tienda que NO está en la web (Trujillo, escondida antes): no cambia ninguna huella ni lo que se ve",
  correr(`${preparar()}update retail.ubicacion_datos_web set mostrar = false where ubicacion_id = :'tru';\n${FOTO}${poner("neg_m", "tru", "tru_piso", 6)}${CAMBIO("catalogo", "ficha_lim", "niveles")}`),
  "f|f|f|f|f",
);
esperarValor(
  "una caja que se cierra y se abre, un cliente nuevo y el AVANCE de una orden del Taller (su nota, su costo) no mueven ninguna huella",
  correr(`${preparar()}insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan) values (:'taller', :'emma', 'en_proceso', 12) returning id as orden \\gset
    ${FOTO}
    select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'lim' and estado = 'abierta') c) as _cerro \\gset
    select retail.abrir_caja(:'lim', 100.00, 'prueba de las huellas de la tienda') as _caja \\gset
    insert into retail.clientas (documento_tipo, documento_numero, nombre) values ('dni', '49999992', 'ZZ Cliente de las huellas');
    update retail.producciones set nota = 'avance de prueba de las huellas', costo_maquila = costo_maquila + 1 where id = :'orden';
    select concat_ws('|', (select count(*) from retail.producciones where id = :'orden' and nota is not null), retail.tienda_huella_estable() = :'e0', retail.tienda_huella_stock() = :'s0');\n${FIN}`),
  "1|t|t",
);

// ---------------------------------------------------------------- 6. «Más vendidos», a propósito fuera de la huella
console.log("6. «Más vendidos» queda fuera de la huella, a propósito (se rehace con el día de Lima)");
esperarValor(
  "con Emma primera, una venta grande de Carla le da el primer puesto en la base, y NINGUNA huella cambia: la copia guardada lleva el puesto de cuando se armó",
  // Emma vende 1.000 (primera, traiga lo que traiga la base) ANTES de la foto; Carla vende 5.000 después. Solo el movimiento: el puesto sale de ahí.
  correr(`${preparar()}select retail.vitrina_mostrar(array[:'carla']::uuid[], true) as _v \\gset
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (:'neg_m', :'tru', :'tru_piso', 'salida', 1000, 'venta');
    select (select coalesce(x ->> 'vendidos', 'sin puesto') from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'carla') as antes \\gset
    ${FOTO}insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (:'carla_1', :'tru', :'tru_piso', 'salida', 5000, 'venta');
    select concat_ws('|', :'antes' <> '1', (select x ->> 'vendidos' from jsonb_array_elements(retail.tienda_catalogo(null) -> 'prendas') x where x ->> 'id' = :'carla'),
      retail.tienda_huella_estable() = :'e0', retail.tienda_huella_stock() = :'s0');\n${FIN}`),
  "t|1|t|t",
);

// ---------------------------------------------------------------- 7. Cobertura: nada de lo que leen las lecturas queda fuera de las huellas
console.log("7. Cobertura");
{
  // En una transacción con lo que a la base le falte (y se deshace): la cobertura mira la base como la deja el repo.
  const r = correr(
    `begin;\n${YA_ESTA ? "" : TEXTO_MIGRACION}\n` +
      "select json_agg(json_build_object('n', p.proname, 's', p.prosrc)) from pg_proc p where p.pronamespace = 'retail'::regnamespace;" +
      "\nselect json_agg(c.relname) from pg_class c where c.relnamespace = 'retail'::regnamespace and c.relkind in ('r', 'v', 'm', 'p');" +
      "\nselect json_agg(distinct c.relname) from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgfoid = 'retail.fn_catalogo_cambio()'::regprocedure;" +
      "\nrollback;",
  );
  if (!r.ok) {
    esperar("cobertura: leer las funciones y tablas de la base", false, r.mensaje);
  } else {
    // Las tres últimas líneas son las de las consultas (las migraciones aplicadas antes pueden imprimir alguna).
    const [funcionesJson, tablasJson, contadorJson] = r.salida.split("\n").filter((l) => l.trim()).slice(-3);
    const fuentes = new Map();
    for (const { n, s } of JSON.parse(funcionesJson)) fuentes.set(n, `${fuentes.get(n) ?? ""} ${s}`);
    const tablas = new Set(JSON.parse(tablasJson));
    // Sin comentarios ni textos entre comillas: nombrar una función en un comentario no es llamarla.
    const limpia = (s) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ").replace(/'(?:[^']|'')*'/g, " ");
    const vistas = new Set();
    const leidas = new Map(); // tabla → funciones que la leen
    // Todo lo que la tienda guarda por huella, y lo que se guarda con ellas.
    const pendientes = ["tienda_catalogo", "tienda_filtros", "tienda_probador", "tienda_looks", "tienda_look", "tienda_ficha", "tienda_niveles"];
    // La puerta del equipo (ADR-0770) dice QUIÉN recibe, no qué se muestra, y la tienda entra sin sesión: no se sigue por ahí.
    while (pendientes.length) {
      const f = pendientes.pop();
      if (vistas.has(f)) continue;
      vistas.add(f);
      for (const id of new Set(limpia(fuentes.get(f) ?? "").match(/\b[a-z_][a-z0-9_]*\b/g) ?? [])) {
        if (tablas.has(id)) leidas.set(id, (leidas.get(id) ?? new Set()).add(f));
        else if (fuentes.has(id) && id !== f && id !== "fn_tiene_acceso_retail") pendientes.push(id);
      }
    }
    const estable = TEXTO_MIGRACION.slice(TEXTO_MIGRACION.indexOf("create or replace function retail.tienda_huella_estable()"), TEXTO_MIGRACION.indexOf("comment on function retail.tienda_huella_estable()"));
    const listaDeFunciones = new Set(estable.match(/p\.proname = any \(array\[([\s\S]*?)\]::name\[\]\)/)[1].match(/'([a-z_0-9]+)'/g).map((x) => x.slice(1, -1)));
    const conHash = new Set([...estable.matchAll(/from retail\.([a-z_]+) t\)::text/g)].map((m) => m[1]));
    const porElContador = new Set(JSON.parse(contadorJson));
    // `stock` y `movimientos` ya no los cubre una cuenta de movimientos: cada función que los lee dice CÓMO la cubren las huellas.
    const LEEN_STOCK_O_MOVIMIENTOS = new Map([
      ["fn_existencias_base", "stock: lo libre de cada talla. Lo cubre tienda_huella_stock (fn_tienda_libres_web, que ella hashea, mira esas mismas filas; sección 3)"],
      ["fn_productos_por_etapa", "stock y movimientos: la etapa de las prendas con orden del Taller. Lo cubre la huella estable (punto 3a: sus tres preguntas, por prenda)"],
      ["fn_tienda_lo_nuevo", "movimientos: la primera llegada de la prenda a una tienda. Lo cubre la huella estable (punto 3b: las prendas que llegan por primera vez)"],
      ["fn_tienda_mas_vendidos", "movimientos: las ventas de 30 días. A PROPÓSITO fuera de la huella: su copia se rehace con el día de Lima (sección 6)"],
    ]);
    const leenSinDecirlo = [...new Set(["stock", "movimientos"].flatMap((t) => [...(leidas.get(t) ?? [])]))].filter((f) => !LEEN_STOCK_O_MOVIMIENTOS.has(f));
    esperar(
      `cobertura: las ${LEEN_STOCK_O_MOVIMIENTOS.size} funciones que leen stock o movimientos dicen cómo las cubre la huella (una nueva tiene que decidirlo)`,
      leenSinDecirlo.length === 0,
      `leen stock o movimientos y no están en la lista: ${leenSinDecirlo.join(", ")}`,
    );
    const yaNoLeen = [...LEEN_STOCK_O_MOVIMIENTOS.keys()].filter((f) => !(leidas.get("stock")?.has(f) || leidas.get("movimientos")?.has(f)));
    esperar("cobertura: las de esa lista todavía leen stock o movimientos (si no, sobran)", yaNoLeen.length === 0, `ya no leen: ${yaNoLeen.join(", ")}`);
    // Lo que se lee pero no cambia lo que se muestra (cada motivo, verificado en su función).
    const FUERA_A_PROPOSITO = new Map([
      ["transferencias", "fn_existencias_base: solo «en camino», que la tienda no muestra (filtra lo libre > 0 de tallas activas)"],
      ["transferencia_items", "lo mismo que transferencias"],
      ["ubicacion_horario_web", "tienda_sedes: el horario va al JSON de las sedes; estas lecturas solo usan su id y su nombre (fn_tienda_sedes_web, la ficha)"],
      ["ubicacion_cierres_web", "lo mismo que el horario"],
    ]);
    const sinCubrir = [...leidas.keys()].filter((t) => !conHash.has(t) && !porElContador.has(t) && t !== "stock" && t !== "movimientos" && !FUERA_A_PROPOSITO.has(t));
    esperar(
      `cobertura: las ${leidas.size} tablas que leen las lecturas están en una huella (hash, contador del catálogo, niveles o las tres preguntas de la etapa)`,
      leidas.size > 25 && sinCubrir.length === 0,
      `sin cubrir: ${sinCubrir.join(", ") || "—"} · leídas: ${[...leidas.keys()].sort().join(", ")}`,
    );
    const faltan = [...vistas].filter((f) => !listaDeFunciones.has(f));
    esperar(
      `cobertura: las ${vistas.size} funciones que arman las lecturas están en la lista de la huella estable (un reemplazo la cambia)`,
      vistas.size > 30 && faltan.length === 0,
      `faltan en la lista: ${faltan.join(", ")}`,
    );
    // La huella lleva el DÍA de Lima, no la hora: una regla que cambie a media tarde (una campaña de 3 a 6, «quedó hace una hora») no la movería.
    const MIRAN_EL_RELOJ = new Map([
      ["fn_hoy_lima", "el día de Lima: es lo primero que lleva la huella estable"],
      ["fn_tienda_mas_vendidos", "las ventas de 30 días: a propósito fuera de la huella (sección 6)"],
      ["tienda_sedes", "los cierres por venir, en el JSON de las sedes; estas lecturas solo usan su id y su nombre"],
    ]);
    const miraElReloj = (cuerpo) => /\b(now|clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)\s*\(|\b(current_(date|time|timestamp)|localtime(stamp)?)\b/i.test(limpia(cuerpo));
    const conReloj = [...vistas].filter((f) => miraElReloj(fuentes.get(f) ?? ""));
    const sinDecirlo = conReloj.filter((f) => !MIRAN_EL_RELOJ.has(f));
    esperar(
      `cobertura: las ${MIRAN_EL_RELOJ.size} funciones que miran el reloj dicen por qué no hace falta que la huella lo siga (una nueva tiene que decidirlo)`,
      sinDecirlo.length === 0 && conReloj.length === MIRAN_EL_RELOJ.size,
      `miran el reloj y no están en la lista: ${sinDecirlo.join(", ") || "—"} · encontradas: ${conReloj.join(", ")}`,
    );
    esperar(
      "control: esa búsqueda ve un `now()` y un `current_date`, y no uno nombrado en un comentario o entre comillas",
      miraElReloj("select now() - interval '1 hour'") && miraElReloj("select current_date") && !miraElReloj("-- now()\nselect 'now()', v_nowhere"),
    );
    const ociosas = [...FUERA_A_PROPOSITO.keys()].filter((t) => !leidas.has(t));
    esperar("cobertura: lo que se deja fuera a propósito todavía se lee (si no, sobra en la lista)", ociosas.length === 0, `ya no se leen: ${ociosas.join(", ")}`);
  }
}

// ---------------------------------------------------------------- 8. Mutantes: cada uno tiene que hacer fallar su caso
console.log("8. Control: lo que se rompe a propósito sale en rojo");
esperarValor(
  "MUTANTE sin la Vitrina en la estable: quitar a Emma cambia lo que se ve pero NO la estable (la prueba lo ve)",
  correr(`${preparar(MUTANTES.vitrina())}${poner("neg_m", "lim", "lim_piso", 0)}${FOTO}select retail.vitrina_mostrar(array[:'emma']::uuid[], false) as _v \\gset\n${CAMBIO("catalogo")}`),
  "f|f|t",
);
esperarValor(
  "MUTANTE que vuelve a contar todos los movimientos en la estable: la venta de 9 a 8 SÍ la mueve (rearmaría el catálogo con cada venta: la prueba lo ve)",
  correr(`${preparar(MUTANTES.movimientos())}${poner("neg_m", "lim", "lim_piso", 9)}${FOTO}${VENDER_EN_LIMA("neg_m")}${CAMBIO("catalogo_lim")}`),
  "t|f|f",
);
esperarValor(
  "MUTANTE que no mira lo subido tarde: la prenda pasa a «nuevo» y la estable NO cambia (la prueba lo ve)",
  correr(`${preparar(MUTANTES.tarde())}${PRENDA_NUEVA}${FOTO}${LLEGA_TARDE}
    select concat_ws('|', retail.tienda_huella_estable() <> :'e0', ${NUEVO_DE_LA_NUEVA});\n${FIN}`),
  "f|3",
);
esperarValor(
  "MUTANTE que ofrece también lo que está en S/ 0: ya no son las tallas de la regla del precio (la prueba lo ve)",
  correr(`${preparar(MUTANTES.precio())}${NEGRO_EN_CERO}select ${DIFERENCIAS(LAS_DOS, ":'tru'")};\n${FIN}`),
  "3",
);
esperarValor(
  "MUTANTE con el tope en 2: la venta de 4 a 3 cambia lo que se ve pero NO la del stock, y sus filas ya no son las de la regla (la prueba lo ve)",
  correr(`${preparar(MUTANTES.tope())}${poner("neg_m", "lim", "lim_piso", 4)}${FOTO}${VENDER_EN_LIMA("neg_m")}
    select concat_ws('|', retail.tienda_huella_stock() <> :'s0', ${SE_VE.ficha_lim} <> :'ficha_lim_0', pg_temp.filas_de_mas_o_de_menos() > 0);\n${FIN}`),
  "f|t|t",
);
esperarValor(
  "MUTANTE que no resta lo apartado: un apartado cambia la ficha pero NO la del stock (la prueba lo ve)",
  correr(`${preparar(MUTANTES.apartado())}${FOTO}${poner("neg_m", "lim", "lim_piso", 2, 1)}${CAMBIO("ficha_lim")}`),
  "f|f|t",
);

// ---------------------------------------------------------------- 9. Se puede pegar dos veces
console.log("9. La migración se puede pegar dos veces");
esperarValor(
  "pegada dos veces seguidas, las huellas responden y lo rearmado sigue siendo lo de la base",
  correr(`${preparar(`${TEXTO_MIGRACION}\n${TEXTO_MIGRACION}`)}${CON_PROBADOR}${STOCK_VARIADO}
    select concat_ws('|', length(retail.tienda_huella_estable()), length(retail.tienda_huella_stock()), ${IGUALES_EN_TODAS});\n${FIN}`),
  "32|32|t",
);

// ---------------------------------------------------------------- 10. La conexión sin la consulta de tipos
console.log("10. La conexión sin la consulta de tipos (fetch_types: false)");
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
