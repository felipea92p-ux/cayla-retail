#!/usr/bin/env node
/**
 * Pruebas de la portada de Recibir (ADR-0781) — migración `20261229233000_la_portada_de_recibir_en_una_lectura.sql`.
 *
 * LO QUE VIGILA. La portada dice «Faltan 12 prendas» y «13 envíos están completos, solo falta cerrarlos». Si esa cuenta miente, alguien cierra un
 * envío con prendas afuera del stock, o sigue buscando prendas que ya entraron. Y es una lectura `security definer`: no puede contarle nada a quien
 * no recibe en esa sede.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; la migración se carga DOS veces dentro de cada caso).
 *   A  SIN AVISO: vacío, contado sin llevar, a medias y completo.
 *   B  DE COMPRAS: en camino, y una línea que no llegó (contada en 0) no «falta» pero tampoco calza.
 *   P  LA PUERTA: sin el módulo, otra sede, sin sesión; y nunca un costo ni un precio.
 *   C  ¿CUÁL ES?: la prenda se halla por su nombre, su color o su etiqueta; una rechazada o archivada no sale; sin el módulo, se rechaza.
 *
 * USO
 *   node scripts/pruebas/portada_de_recibir.mjs                              → contra el stack local compartido
 *   node scripts/pruebas/portada_de_recibir.mjs --contenedor supabase_db_x   → contra otro stack (un banco de pruebas propio)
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
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261229233000_la_portada_de_recibir_en_una_lectura.sql"), "utf8")
  .replace(/^set lock_timeout.*$/m, "")
  .replace(/^select 'QUEDÓ BIEN'.*$/m, "");

const FELIPE = "22222222-2222-4222-8222-000000000001";
const MICAELA = "22222222-2222-4222-8222-000000000003";

function psql(sql) {
  return execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"], {
    input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
  });
}
const como = (auth) => `reset role;\nset local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\nset local role authenticated;\n`;
// Micaela con un rol de prueba (sin clave, como los roles a medida) que ve SOLO esos módulos. Se va con el ROLLBACK.
const micaelaCon = (...modulos) => `
reset role;
insert into retail.roles (nombre) values ('ZZ Prueba portada ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
${modulos.map((m) => `insert into retail.rol_modulos (rol_id, modulo) values (:'rol', '${m}');`).join("\n")}
update retail.colaboradores set rol_id = :'rol' where persona_id = (select id from public.personas where auth_user_id = '${MICAELA}');
${como(MICAELA)}`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
${MIGRACION}
${MIGRACION}
set local search_path = retail, public, extensions;
set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
insert into retail.proveedores (nombre) values ('Proveedor Portada Prueba') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Portada Prueba') returning id as marca \\gset
insert into retail.marcas (nombre) values ('Marca Portada Suelta') returning id as marca2 \\gset
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.categorias (nombre, familia) values ('Chompas Portada', 'accesorios') returning id as cat \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'t_s');
select codigo as c1 from retail.colores where activo order by orden, codigo limit 1 \\gset
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Portada', :'marca', :'prov') returning id as prod \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod', :'t_s', :'c1', 79.90, 25) returning id as var \\gset
insert into retail.producto_fotos (producto_id, url, es_principal, orden) values (:'prod', 'https://ejemplo.pe/chompa.jpg', true, 0);
-- O1: 10 de la chompa del catálogo y 4 de otra cosa, hacia Trujillo.
insert into retail.ordenes_compra (proveedor_id, ubicacion_destino_id, creada_por) values (:'prov', :'tru', :'felipe_p') returning id as o1 \\gset
insert into retail.orden_compra_items (orden_compra_id, posicion, categoria_id, marca_id, producto_id, cantidad, precio_unitario) values (:'o1', 1, :'cat', :'marca', :'prod', 10, 30) returning id as l1 \\gset
insert into retail.orden_compra_items (orden_compra_id, posicion, categoria_id, marca_id, cantidad, precio_unitario) values (:'o1', 2, :'cat', :'marca', 4, 50) returning id as l2 \\gset
-- La portada de un envío, y su resumen en una línea.
create function pg_temp.p(p_u uuid, p_d uuid) returns jsonb language sql as $f$
  select x from jsonb_array_elements(retail.fn_portada_de_recibir(p_u)) x where x ->> 'id' = p_d::text;
$f$;
create function pg_temp.r(x jsonb) returns text language sql as $f$
  select concat_ws(' ', x ->> 'estado', 'aviso=' || case when (x ->> 'sin_aviso')::boolean then 'no' else 'si' end, 'contadas=' || (x ->> 'contadas'), 'stock=' || (x ->> 'en_stock'),
                   'esperadas=' || (x ->> 'esperadas'), 'faltan=' || (x ->> 'faltan'), 'calza=' || (x ->> 'calza'));
$f$;
grant execute on function pg_temp.p(uuid, uuid), pg_temp.r(jsonb) to authenticated;
${como(FELIPE)}`;

const VAR = (n) => `jsonb_build_array(jsonb_build_object('variante_id', :'var', 'cantidad', ${n}, 'danadas', 0, 'danada_solucion', null))`;
const ABRE = `select retail.abrir_envio_sin_aviso(:'tru', null, null, null, gen_random_uuid()) \\g /dev/null
reset role;
select id as d from retail.despachos order by numero desc limit 1 \\gset
${como(FELIPE)}`;
/** Cuenta `n` de la chompa (o de lo que nadie dijo cuál es) fuera de la guía. */
const CUENTA = (n, { sinDecir = false, marca = "marca" } = {}) =>
  `select retail.guardar_conteo_envio(:'d', null, ${n}, ${sinDecir ? `'{"prendas":[],"nuevas":[]}'::jsonb` : `jsonb_build_object('prendas', jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'cantidad', ${n}, 'variantes', ${VAR(n)})), 'nuevas', '[]'::jsonb)`}, null, null, null, :'cat', :'${marca}') \\g /dev/null\n`;
const LLEVA = (n) => `reset role;
select extra_posicion as pos, version as ver from retail.despacho_conteos where despacho_id = :'d' order by extra_posicion limit 1 \\gset
${como(FELIPE)}select retail.llevar_al_stock_ahora(:'d', null, :pos, :ver, :'prod', ${VAR(n)}, 25, true, gen_random_uuid()) \\g /dev/null\n`;
const RESUMEN = `select pg_temp.r(pg_temp.p(:'tru', :'d'));`;
/** El envío de la O1, en camino. */
const ENVIA = `select (retail.crear_envio(:'tru', jsonb_build_array(jsonb_build_object('orden_compra_item_id', :'l1', 'cantidad', 10), jsonb_build_object('orden_compra_item_id', :'l2', 'cantidad', 4)), 'T001-88', null, null) ->> 'despacho_id') as d \\gset\n`;

let casos = 0;
let fallas = 0;
function caso(nombre, sql, esperado) {
  casos++;
  let obtenido;
  try {
    obtenido = psql(`${PRELUDIO}${sql}\nreset role;\nset constraints all immediate;\nrollback;`).trim().split("\n").filter(Boolean).at(-1);
  } catch (e) {
    if (process.env.DEPURAR) console.log(String(e.stderr ?? e.message));
    obtenido = `ERROR: ${String(e.stderr ?? e.message).split("\n").filter((l) => /ERROR|DETAIL|HINT|CONTEXT|LINE/.test(l)).slice(0, 4).join(" ")}`;
  }
  if (obtenido === esperado) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

// ---- A · sin aviso
caso("A1 · recién abierto y sin contar: no falta nada, pero tampoco está completo", `${ABRE}${RESUMEN}`, "abierto aviso=no contadas=0 stock=0 esperadas=0 faltan=0 calza=false");
caso("A2 · contado y sin llevar al stock: falta todo", `${ABRE}${CUENTA(6)}${RESUMEN}`, "abierto aviso=no contadas=6 stock=0 esperadas=0 faltan=6 calza=false");
caso("A3 · se llevó una parte: falta el resto", `${ABRE}${CUENTA(6)}${LLEVA(4)}${RESUMEN}`, "abierto aviso=no contadas=6 stock=4 esperadas=0 faltan=2 calza=false");
caso("A4 · todo lo contado entró: solo falta cerrarlo", `${ABRE}${CUENTA(6)}${LLEVA(6)}${RESUMEN}`, "abierto aviso=no contadas=6 stock=6 esperadas=0 faltan=0 calza=true");
caso("A5 · contado sin decir cuál es: falta, con su categoría y sin prenda", `${ABRE}${CUENTA(3, { sinDecir: true })}select concat_ws(' ', pg_temp.p(:'tru', :'d') ->> 'faltan', pg_temp.p(:'tru', :'d') -> 'prendas' -> 0 -> 'id', pg_temp.p(:'tru', :'d') -> 'prendas' -> 0 ->> 'categoria', pg_temp.p(:'tru', :'d') ->> 'modelos');`, "3 null Chompas Portada 0");
caso(
  "A6 · la prenda, con su foto, su nombre y cuánto entró",
  `${ABRE}${CUENTA(6)}${LLEVA(4)}select concat_ws(' ', x ->> 'nombre', x ->> 'foto', x ->> 'en_stock', x ->> 'falta') from jsonb_array_elements(pg_temp.p(:'tru', :'d') -> 'prendas') x;`,
  "Chompa Portada https://ejemplo.pe/chompa.jpg 4 2",
);
caso("A7 · su marca, su proveedor propuesto y su versión", `${ABRE}${CUENTA(6)}select concat_ws(' ', pg_temp.p(:'tru', :'d') -> 'marcas', pg_temp.p(:'tru', :'d') -> 'sin_proveedor', (select (pg_temp.p(:'tru', :'d') ->> 'version')::int = (retail.fn_envio_detalle(:'d') ->> 'version')::int));`, '["Marca Portada Prueba"] [] t');
caso("A8 · una marca sin proveedor que proponer se dice: cerrarlo pediría elegirlo", `${ABRE}${CUENTA(3, { sinDecir: true, marca: "marca2" })}select pg_temp.p(:'tru', :'d') -> 'sin_proveedor';`, '["Marca Portada Suelta"]');

// ---- B · de Compras
caso("B1 · en camino: falta todo lo que dice la guía", `${ENVIA}${RESUMEN}`, "en_camino aviso=si contadas=0 stock=0 esperadas=14 faltan=14 calza=false");
caso("B2 · en camino: la foto sale de la prenda que eligió Compras", `${ENVIA}select concat_ws(' ', x ->> 'nombre', x ->> 'falta') from jsonb_array_elements(pg_temp.p(:'tru', :'d') -> 'prendas') x where x ->> 'id' is not null;`, "Chompa Portada 10");
caso(
  "B3 · una línea contada en 0 («no llegó») ya está dicha: no falta, pero no calza con la guía",
  `${ENVIA}${como(MICAELA)}reset role;
update retail.despachos set estado = 'abierto', abierto_en = now(), abierto_por = :'felipe_p' where id = :'d';
insert into retail.despacho_conteos (despacho_id, despacho_item_id, contadas, contado_por) select :'d', di.id, 0, :'felipe_p' from retail.despacho_items di where di.despacho_id = :'d' and di.orden_compra_item_id = :'l2';
${como(FELIPE)}${RESUMEN}`,
  "abierto aviso=si contadas=0 stock=0 esperadas=14 faltan=10 calza=false",
);

// ---- P · la puerta
const QUE_VE = (sede) => `select case when pg_temp.p(:'${sede}', :'d') is null then 'nada' else 'lo ve' end;`;
caso("P1 · quien recibe en la sede lo ve", `${ABRE}${CUENTA(6)}${micaelaCon("recibir")}${QUE_VE("tru")}`, "lo ve");
caso("P2 · sin el módulo Recibir ni Órdenes de compra, nada", `${ABRE}${CUENTA(6)}${micaelaCon("vender")}select retail.fn_portada_de_recibir(:'tru')::text;`, "[]");
caso("P3 · quien recibe en Trujillo no lee lo de Lima", `${micaelaCon("recibir")}select retail.fn_portada_de_recibir(:'lim')::text;`, "[]");
caso("P4 · nunca un costo ni un precio", `${ABRE}${CUENTA(6)}${LLEVA(4)}select (retail.fn_portada_de_recibir(:'tru')::text !~* 'costo|precio|monto')::text;`, "true");
caso(
  "P5 · la forma: security definer, authenticated sí, anon no, y solo lectura",
  `reset role;
select concat_ws(' ', p.prosecdef, p.provolatile, has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute'))
  from pg_proc p where p.oid = 'retail.fn_portada_de_recibir(uuid)'::regprocedure;`,
  "t s t f",
);

// ---- C · «¿Cuál es?»: buscar en todo el catálogo
const HALLA = (q, categoria = "null", marcas = "null") => `select concat_ws(' ', count(*), bool_or(x ->> 'id' = :'prod'), bool_or(x ->> 'id' = :'prod' and (x ->> 'exacta')::boolean)) from jsonb_array_elements(retail.fn_catalogo_para_recibir(${categoria}, ${q}, ${marcas})) x;`;
caso("C1 · por su nombre, sin tildes ni mayúsculas, la encuentra; no es una etiqueta leída", HALLA("'CHOMPA pórtada'"), "1 t f");
caso("C2 · por su color, junto con su nombre", `reset role;
select nombre as color from retail.colores where codigo = :'c1' \\gset
${como(FELIPE)}select (exists (select 1 from jsonb_array_elements(retail.fn_catalogo_para_recibir(null, 'chompa portada ' || :'color', null)) x where x ->> 'id' = :'prod'))::text;`, "true");
caso("C3 · con el código de una de sus tallas, entero, es la exacta y va primera", `reset role;
select codigo as cod from retail.variantes where id = :'var' \\gset
${como(FELIPE)}select concat_ws(' ', r -> 0 ->> 'id' = :'prod', r -> 0 ->> 'exacta') from (select retail.fn_catalogo_para_recibir(null, lower(:'cod'), null) as r) q;`, "t true");
caso("C4 · trae lo que la pantalla dibuja: categoría, marca, foto, tallas y colores", `select concat_ws(' ', x -> 'categoria' ->> 'nombre', x -> 'marca' ->> 'nombre', x ->> 'foto', x -> 'variantes' -> 0 ->> 'talla', x -> 'variantes' -> 0 ->> 'color_codigo' = :'c1') from jsonb_array_elements(retail.fn_catalogo_para_recibir(null, 'chompa portada', null)) x;`, "Chompas Portada Marca Portada Prueba https://ejemplo.pe/chompa.jpg S t");
caso("C5 · sin escribir nada, las de la marca del envío van primero", `select retail.fn_catalogo_para_recibir(null, null, array[:'marca'::uuid]) -> 0 ->> 'id' = :'prod';`, "t");
caso("C6 · con su categoría, solo las de esa; con otra, no sale", `${HALLA("null", ":'cat'")}`, "1 t f");
caso("C7 · sin categoría, hasta 80: la galería no carga el catálogo entero", `reset role;
insert into retail.productos (categoria_id, referencia) select :'cat', 'Portada de relleno ' || g from generate_series(1, 90) g;
${como(FELIPE)}select concat_ws(' ', jsonb_array_length(retail.fn_catalogo_para_recibir(null, null, null)), jsonb_array_length(retail.fn_catalogo_para_recibir(:'cat', null, null)));`, "80 91");
caso("C8 · una prenda archivada no se ofrece", `reset role;
update retail.productos set estado = 'descontinuado' where id = :'prod';
${como(FELIPE)}${HALLA("'chompa portada'")}`, "0");
caso("C9 · lo que no existe devuelve una lista vacía, no un error", `select retail.fn_catalogo_para_recibir(null, 'zzqx no existe', null)::text;`, "[]");
caso("C10 · sin el módulo, se rechaza y dice cuál falta", `${micaelaCon("vender")}do $d$
declare v_pista text;
begin
  perform retail.fn_catalogo_para_recibir(null, 'chompa', null);
  perform set_config('prueba.r', 'la dejó pasar', true);
exception when insufficient_privilege then
  get stacked diagnostics v_pista = pg_exception_hint;
  perform set_config('prueba.r', v_pista, true);
end $d$;
select current_setting('prueba.r');`, "recibir_sin_modulo");
caso(
  "C11 · la forma: security definer, authenticated sí, anon no, y solo lectura",
  `reset role;
select concat_ws(' ', p.prosecdef, p.provolatile, has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute'))
  from pg_proc p where p.oid = 'retail.fn_catalogo_para_recibir(uuid, text, uuid[])'::regprocedure;`,
  "t s t f",
);

console.log(`\n${casos - fallas} de ${casos} casos`);
process.exit(fallas ? 1 : 0);
