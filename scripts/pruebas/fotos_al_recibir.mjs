#!/usr/bin/env node
/**
 * Pruebas de «quien recibe guarda las fotos de la prenda que llegó» (ADR-0737) — migración
 * `20261207225000_recibir_fotos_al_crear_la_prenda.sql`, y la de una prenda creada antes de contarla (ADR-0781),
 * `20261230193000_foto_de_la_prenda_nacida_en_el_envio.sql`. CAYLA V2.
 *
 * LO QUE VIGILA. Al crear la prenda que llegó (Recibir ▸ «Crear la prenda que llegó») sus fotos van a `producto_fotos`, y esa tabla solo deja
 * escribir a quien edita el catálogo. Quien solo ve Recibir —lo normal en una sede— no podía guardarlas: la prenda quedaba sin foto. Felipe
 * (2026-12-07): «en la prenda, y nadie revisa ni aprueba: cualquiera puede hacerlo». `anotar_fotos_al_recibir` las anota en la prenda que se
 * recibe, detrás de las que ya tiene, sin abrir la tabla a nadie.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; la migración se carga antes de cada caso).
 *   M  la migración se vuelve a cargar sin error; la cuenta la llama, el anónimo no, y corre como su dueña; la regla dice sí a quien ve Recibir.
 *   T  el camino feliz: quien solo recibe guarda dos fotos (la primera, principal) y la actividad lo cuenta; sigue sin poder escribir directo en
 *      la tabla; en una prenda con fotos van detrás y no le cambian la principal; una sin principal la recibe; repetir (doble clic) no duplica; la
 *      prenda creada en el envío guarda la suya aunque de su categoría no se haya contado nada.
 *   R  los rechazos, sin dejar NADA escrito: una dirección de afuera o un archivo que no está; ninguna foto, más de 20 o no una lista; un color
 *      que no existe; una prenda que no es del envío (también la que nació en otro) o no existe; un envío anulado o que no existe; sin el módulo, sin responsable u otra sede.
 *
 * USO
 *   node scripts/pruebas/fotos_al_recibir.mjs                            → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/fotos_al_recibir.mjs --contenedor supabase_db_x → contra otro stack
 *   node scripts/pruebas/fotos_al_recibir.mjs --base otra                → contra otra base del mismo contenedor
 *   node scripts/pruebas/fotos_al_recibir.mjs --sin-migracion            → sin cargar la migración (en una base que no la tenga, falla)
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
const SIN_MIGRACION = process.argv.includes("--sin-migracion");
const sinCandadosDePegado = (sql) => sql.replace(/^set lock_timeout.*$/gm, "").replace(/^reset lock_timeout;$/gm, "");
const MIGRACION = SIN_MIGRACION
  ? ""
  : ["20261207225000_recibir_fotos_al_crear_la_prenda.sql", "20261230193000_foto_de_la_prenda_nacida_en_el_envio.sql"]
      .map((f) => sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", f), "utf8")))
      .join("\n");

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // con un rol de prueba que solo ve «Recibir»

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const como = (auth) =>
  `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\nset local role authenticated;\n`;
// Quién firma y en qué sede: el combo «Responsable» (ADR-0162) llega por encabezado.
const encabezados = (persona, sede = "tru") =>
  `select set_config('request.headers', json_build_object('x-responsable', :'${persona}', 'x-ubicacion', :'${sede}')::text, true) \\g /dev/null\n`;
const SIN_ENCABEZADOS = `select set_config('request.headers', '', true) \\g /dev/null\n`;
const SOY_MICAELA = `${como(MICAELA)}${encabezados("micaela_p")}`;
const rolDeMicaela = (...modulos) => `
reset role;
insert into retail.roles (nombre) values ('ZZ Prueba fotos ' || substr(md5(random()::text), 1, 8)) returning id as rol_b \\gset
${modulos.map((m) => `insert into retail.rol_modulos (rol_id, modulo) values (:'rol_b', '${m}');`).join("\n")}
update retail.colaboradores set rol_id = :'rol_b' where persona_id = :'micaela_p';
`;

// Cada llamada devuelve su respuesta (jsonb) o {error, hint, msg, detail}.
const atrapa = (nombre, firma, llamada) => `
create function pg_temp.${nombre}(${firma}) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text; v_detail text;
begin
  return (${llamada})::jsonb;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint, v_detail = pg_exception_detail;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg, 'detail', nullif(v_detail, ''));
end;
$f$;
grant execute on function pg_temp.${nombre}(${firma.replace(/p_\w+ /g, "")}) to authenticated;`;

// SQL de jsonb.
const J = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(", ")})`;
const A = (...xs) => `jsonb_build_array(${xs.join(", ")})`;
const V = (v, cantidad) => J({ variante_id: `:'${v}'`, cantidad, danadas: 0, danada_solucion: "null::text" });
const CONTADO = (prod, n) => J({ prendas: A(J({ producto_id: `:'${prod}'`, cantidad: n })), nuevas: A() });

const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
${MIGRACION}
set local search_path = retail, public, extensions;
-- «OK» si respondió, o la pista (o el código) del error.
create function pg_temp.h(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then coalesce(p ->> 'hint', p ->> 'error') else 'OK' end;
$f$;
grant execute on function pg_temp.h(jsonb) to authenticated;
${atrapa("sinaviso", "p_u uuid, p_prov uuid, p_guia text, p_nota text, p_token uuid", "retail.abrir_envio_sin_aviso(p_u, p_prov, p_guia, p_nota, p_token)")}
${atrapa(
  "guarda",
  "p_d uuid, p_item uuid, p_cont integer, p_sep jsonb, p_ver integer, p_extra integer, p_prov uuid, p_cat uuid, p_marca uuid",
  "retail.guardar_conteo_envio(p_d, p_item, p_cont, p_sep, p_ver, p_extra, p_prov, p_cat, p_marca)",
)}
${atrapa(
  "lleva",
  "p_d uuid, p_item uuid, p_extra integer, p_ver integer, p_prod uuid, p_vars jsonb, p_costo numeric, p_conf boolean, p_token uuid",
  "retail.llevar_al_stock_ahora(p_d, p_item, p_extra, p_ver, p_prod, p_vars, p_costo, p_conf, p_token)",
)}
${atrapa(
  "crea",
  "p_d uuid, p_cat uuid, p_marca uuid, p_nombre text, p_vars jsonb, p_token uuid, p_prov uuid",
  "retail.preparar_prenda_al_recibir(p_despacho_id => p_d, p_despacho_item_id => null, p_categoria_id => p_cat, p_marca_id => p_marca, p_producto_id => null, p_referencia => p_nombre, p_variantes => p_vars, p_precio => 59.90, p_descripcion => null, p_tejido_id => null, p_patron_id => null, p_confirmo_distinto => true, p_token => p_token, p_proveedor_id => p_prov)",
)}
${atrapa("fotos", "p_d uuid, p_prod uuid, p_f jsonb", "retail.anotar_fotos_al_recibir(p_d, p_prod, p_f)")}
-- Escribir directo en la tabla, como lo hacía la pantalla: para quien no edita el catálogo tiene que seguir cerrado.
create function pg_temp.directo(p_prod uuid, p_url text) returns jsonb language plpgsql as $f$
declare v_estado text;
begin
  insert into retail.producto_fotos (producto_id, url, orden, es_principal) values (p_prod, p_url, 0, true);
  return '{}'::jsonb;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate;
  return jsonb_build_object('error', v_estado);
end;
$f$;
grant execute on function pg_temp.directo(uuid, text) to authenticated;

-- Datos propios de la prueba, creados como Felipe (líder): la prenda de catálogo nace aprobada.
select set_config('request.jwt.claim.sub', '${FELIPE}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Fotos Al Recibir') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Fotos Al Recibir') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Chompas Fotos Al Recibir', 'accesorios') returning id as cat \\gset
insert into retail.categorias (nombre, familia) values ('Gorros Fotos Al Recibir', 'accesorios') returning id as cat2 \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'t_s'), (:'cat2', :'t_s');
select codigo as c1 from retail.colores where activo order by orden, codigo limit 1 \\gset
select codigo as c2 from retail.colores where activo order by orden, codigo offset 1 limit 1 \\gset
-- Tres archivos de prueba en el almacén de fotos de prendas (se van con el ROLLBACK) y la dirección pública de cada uno.
select 'fotos/zz-prueba-' || substr(md5(random()::text), 1, 10) as base_f \\gset
insert into storage.objects (bucket_id, name) values ('retail-productos-fotos', :'base_f' || '-1.png'), ('retail-productos-fotos', :'base_f' || '-2.png'),
  ('retail-productos-fotos', :'base_f' || '-3.png');
select 'http://127.0.0.1:54421/storage/v1/object/public/retail-productos-fotos/' || :'base_f' as url_f \\gset
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
select id as tru, sede_dynamic_id as sede_tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
-- Como en producción: el responsable obligatorio encendido; Micaela marcó su entrada en Trujillo.
insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
  on conflict (id) do update set exige_responsable = true;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  values (:'micaela_p', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
-- La prenda recién creada (su ficha dice S/ 25) y otra de otra categoría.
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Fotos Al Recibir', :'marca', :'prov')
  returning id as prod_p \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_p', :'t_s', :'c1', 79.90, 25)
  returning id as pv_s \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat2', 'Gorro Fotos Al Recibir', :'marca', :'prov')
  returning id as prod_g \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null

-- Micaela con un rol de prueba que ve SOLO «Recibir». Se va con el ROLLBACK.
reset role;
insert into retail.roles (nombre) values ('ZZ Prueba fotos ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';

-- Micaela abre un envío sin aviso en Trujillo y cuenta 10 de la prenda (fuera de la guía), como antes de crearla. Lo demás lo hace cada caso.
${SOY_MICAELA}
select pg_temp.sinaviso(:'tru', :'prov', 'G-77', null, gen_random_uuid()) as sa \\gset
select (:'sa'::jsonb ->> 'despacho_id') as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', null, 10, ${CONTADO("prod_p", 10)}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado \\gset
reset role;
`;

// Una foto: la dirección del archivo N de prueba (o la que se pase) y su color.
const FOTO = (n, color = "null::text") => J({ url: typeof n === "number" ? `:'url_f' || '-${n}.png'` : n, color_codigo: color });
// Micaela guarda: su resultado queda en :<nombre>.
const GUARDA = (nombre, fotos, { prod = ":'prod_p'", d = ":'d'" } = {}) => `select pg_temp.fotos(${d}, ${prod}, ${fotos}) as ${nombre} \\gset\n`;
// Las fotos de la prenda: «orden:principal:color» de cada una, en orden.
const FOTOS_DE = (prod = "prod_p") =>
  `coalesce((select string_agg(f.orden || ':' || f.es_principal || ':' || coalesce(f.color_codigo, '-'), ',' order by f.orden) from retail.producto_fotos f where f.producto_id = :'${prod}'), '-')`;
const ANOTADAS = (d = "d") =>
  `(select count(*) from retail.actividad a where a.tabla = 'despachos' and a.registro_id = :'${d}' and a.accion = 'despacho_fotos_anotadas')`;
// Nada escrito: la prenda sin fotos y sin la fila de la actividad.
const NADA = (prod = "prod_p", d = "d") => `(${FOTOS_DE(prod)} = '-' and ${ANOTADAS(d)} = 0)::text`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  const bien = typeof esperado === "function" ? esperado(obtenido) : obtenido === esperado;
  if (bien) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${typeof esperado === "function" ? "(condición)" : esperado}\n    obtenido: ${obtenido}`);
  }
}

// M. LA MIGRACIÓN ----------------------------------------------------------------------------------------------------------
caso(
  "M1 la migración se vuelve a cargar sin error; la cuenta la llama, el anónimo no, corre como su dueña, y la regla dice sí a quien solo ve Recibir",
  `${MIGRACION}
   set local search_path = retail, public, extensions;
   select concat_ws(' / ',
     has_function_privilege('authenticated', 'retail.anotar_fotos_al_recibir(uuid,uuid,jsonb)', 'execute')::text,
     has_function_privilege('anon', 'retail.anotar_fotos_al_recibir(uuid,uuid,jsonb)', 'execute')::text,
     (select p.prosecdef from pg_proc p where p.oid = 'retail.anotar_fotos_al_recibir(uuid,uuid,jsonb)'::regprocedure)::text,
     has_function_privilege('anon', 'retail.fn_puede_guardar_fotos_al_recibir()', 'execute')::text) as gr \\gset
   ${SOY_MICAELA}
   select retail.fn_puede_guardar_fotos_al_recibir()::text as micaela, retail.fn_puede_editar_catalogo()::text as catalogo \\gset
   ${rolDeMicaela("existencias")}
   ${SOY_MICAELA}
   select retail.fn_puede_guardar_fotos_al_recibir()::text as sin_recibir \\gset
   reset role;
   select concat_ws(' / ', :'gr', :'micaela', :'catalogo', :'sin_recibir');`,
  "true / false / true / false / true / false / false",
);

// T. EL CAMINO FELIZ -------------------------------------------------------------------------------------------------------
caso(
  "T1 quien solo recibe guarda dos fotos (la primera, principal, cada una con su color) y la actividad lo cuenta; directo en la tabla sigue sin poder",
  `${SOY_MICAELA}
   ${GUARDA("r", A(FOTO(1, ":'c1'"), FOTO(2, ":'c2'")))}
   select pg_temp.h(pg_temp.directo(:'prod_p', :'url_f' || '-3.png')) as directo \\gset
   reset role;
   select concat_ws(' / ', :'contado', pg_temp.h(:'r'::jsonb), :'r'::jsonb ->> 'anotadas', :'r'::jsonb ->> 'ya_estaban',
     (${FOTOS_DE()} = '0:true:' || :'c1' || ',1:false:' || :'c2')::text, ${ANOTADAS()},
     (select concat_ws(':', (a.persona_id = :'micaela_p'::uuid)::text, (a.ubicacion_id = :'tru'::uuid)::text,
                       (a.descripcion ~ '^guardó 2 fotos de Chompa Fotos al Recibir en ENV-[0-9]+$')::text)
        from retail.actividad a where a.registro_id = :'d' and a.accion = 'despacho_fotos_anotadas'),
     :'directo');`,
  "OK / OK / 2 / 0 / true / 1 / true:true:true / 42501",
);

caso(
  "T2 en una prenda que ya tiene fotos, van detrás y no le cambian la principal",
  `reset role;
   insert into retail.producto_fotos (producto_id, url, orden, es_principal) values (:'prod_p', 'http://x/ya-1.png', 3, true), (:'prod_p', 'http://x/ya-2.png', 4, false);
   ${SOY_MICAELA}
   ${GUARDA("r", A(FOTO(1), FOTO(2)))}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), ${FOTOS_DE()});`,
  "OK / 3:true:-,4:false:-,5:false:-,6:false:-",
);

caso(
  "T3 en una prenda con fotos pero sin principal, la primera que se guarda lo es",
  `reset role;
   insert into retail.producto_fotos (producto_id, url, orden, es_principal) values (:'prod_p', 'http://x/ya-1.png', 0, false);
   ${SOY_MICAELA}
   ${GUARDA("r", A(FOTO(1), FOTO(2)))}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), ${FOTOS_DE()});`,
  "OK / 0:false:-,1:true:-,2:false:-",
);

caso(
  "T4 repetir lo mismo (un doble clic, un reintento) no duplica: la segunda vez no anota nada ni suma otra fila en la actividad",
  `${SOY_MICAELA}
   ${GUARDA("r1", A(FOTO(1), FOTO(2)))}
   ${GUARDA("r2", A(FOTO(1), FOTO(2), FOTO(3)))}
   reset role;
   select concat_ws(' / ', :'r1'::jsonb ->> 'anotadas', :'r2'::jsonb ->> 'anotadas', :'r2'::jsonb ->> 'ya_estaban', ${FOTOS_DE()}, ${ANOTADAS()});`,
  "2 / 1 / 2 / 0:true:-,1:false:-,2:false:- / 2",
);

// Micaela crea un gorro desde un envío: de esa categoría no se ha contado nada.
const CREA_GORRO = (nombre, d = "d") =>
  `select pg_temp.crea(:'${d}', :'cat2', :'marca', 'Gorro Nacido Al Recibir', ${A(J({ talla_id: ":'t_s'", color_codigo: ":'c1'" }))}, gen_random_uuid(), :'prov') as ${nombre} \\gset\n`;
caso(
  "T5 la prenda creada en este envío guarda su foto aunque de su categoría no se haya contado nada todavía",
  `${SOY_MICAELA}
   ${CREA_GORRO("g")}
   select (:'g'::jsonb ->> 'producto_id') as nacida \\gset
   ${GUARDA("r", A(FOTO(1, ":'c1'")), { prod: ":'nacida'" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'g'::jsonb), (select count(*) from retail.despacho_conteos k where k.despacho_id = :'d' and k.categoria_id = :'cat2'),
     pg_temp.h(:'r'::jsonb), :'r'::jsonb ->> 'anotadas', (${FOTOS_DE("nacida")} = '0:true:' || :'c1')::text, ${ANOTADAS()});`,
  "OK / 0 / OK / 1 / true / 1",
);

// R. LOS RECHAZOS ----------------------------------------------------------------------------------------------------------
caso(
  "R1 una dirección de afuera, un archivo que no está en el almacén o una foto sin dirección se rechaza y no deja nada (tampoco las buenas de la misma vez)",
  `${SOY_MICAELA}
   ${GUARDA("afuera", A(FOTO(1), FOTO("'https://otro.sitio/foto.png'")))}
   ${GUARDA("no_esta", A(FOTO(`:'url_f' || '-9.png'`)))}
   ${GUARDA("sin_url", A(J({ color_codigo: "null::text" })))}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'afuera'::jsonb), pg_temp.h(:'no_esta'::jsonb), pg_temp.h(:'sin_url'::jsonb), ${NADA()});`,
  "recepcion_foto_no_existe / recepcion_foto_no_existe / recepcion_foto_no_existe / true",
);

caso(
  "R2 ninguna foto, más de 20 o algo que no es una lista se rechaza y no deja nada",
  `${SOY_MICAELA}
   ${GUARDA("ninguna", A())}
   ${GUARDA("muchas", `(select jsonb_agg(${FOTO(1)}) from generate_series(1, 21))`)}
   ${GUARDA("no_lista", FOTO(1))}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'ninguna'::jsonb), pg_temp.h(:'muchas'::jsonb), pg_temp.h(:'no_lista'::jsonb), ${NADA()});`,
  "recepcion_fotos / recepcion_fotos / recepcion_fotos / true",
);

caso(
  "R3 un color que no existe se rechaza y no deja nada",
  `${SOY_MICAELA}
   ${GUARDA("color", A(FOTO(1, "'ZZ-NO-EXISTE'")))}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'color'::jsonb), ${NADA()});`,
  "recepcion_foto_color / true",
);

caso(
  "R4 una prenda que no es de este envío (otra categoría, o nacida en otro envío) o que no existe se rechaza y no deja nada",
  `${SOY_MICAELA}
   select pg_temp.sinaviso(:'tru', :'prov', 'G-79', null, gen_random_uuid()) as sa3 \\gset
   select (:'sa3'::jsonb ->> 'despacho_id') as d3 \\gset
   ${CREA_GORRO("g", "d3")}
   select (:'g'::jsonb ->> 'producto_id') as de_otro \\gset
   ${GUARDA("nacio_en_otro", A(FOTO(1)), { prod: ":'de_otro'" })}
   ${GUARDA("otra_cat", A(FOTO(1)), { prod: ":'prod_g'" })}
   ${GUARDA("no_existe", A(FOTO(1)), { prod: "gen_random_uuid()" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'otra_cat'::jsonb), pg_temp.h(:'no_existe'::jsonb), pg_temp.h(:'g'::jsonb), pg_temp.h(:'nacio_en_otro'::jsonb),
     ${NADA("prod_g")}, ${NADA("de_otro")}, ${NADA()});`,
  "recepcion_prenda_ajena / recepcion_prenda_ajena / OK / recepcion_prenda_ajena / true / true / true",
);

caso(
  "R5 un envío anulado (ya no se está contando) o que no existe se rechaza y no deja nada",
  `reset role;
   select set_config('retail.cancelando', 'si', true) \\g /dev/null
   update retail.despachos set estado = 'anulado', anulado_por = :'felipe_p', anulado_en = now(), motivo_anulacion = 'Prueba de las fotos'
    where id = :'d';
   select set_config('retail.cancelando', '', true) \\g /dev/null
   ${SOY_MICAELA}
   ${GUARDA("anulado", A(FOTO(1)))}
   ${GUARDA("no_existe", A(FOTO(1)), { d: "gen_random_uuid()" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'anulado'::jsonb), pg_temp.h(:'no_existe'::jsonb), ${NADA()});`,
  "envio_no_abierto / envio_no_existe / true",
);

caso(
  "R6 sin el módulo Recibir, sin responsable o con el envío de otra sede se rechaza y no deja nada",
  `${rolDeMicaela("existencias")}
   ${SOY_MICAELA}
   ${GUARDA("sin_modulo", A(FOTO(1)))}
   ${rolDeMicaela("recibir")}
   ${como(MICAELA)}${SIN_ENCABEZADOS}
   ${GUARDA("sin_resp", A(FOTO(1)))}
   reset role;
   -- Felipe abre y cuenta un envío sin aviso en Lima; Micaela, de Trujillo, no le guarda fotos.
   ${como(FELIPE)}${encabezados("felipe_p", "lim")}
   select pg_temp.sinaviso(:'lim', :'prov', 'G-78', null, gen_random_uuid()) as sa2 \\gset
   select (:'sa2'::jsonb ->> 'despacho_id') as d2 \\gset
   select pg_temp.h(pg_temp.guarda(:'d2', null, 5, ${CONTADO("prod_p", 5)}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado2 \\gset
   reset role;
   ${SOY_MICAELA}
   ${GUARDA("otra_sede", A(FOTO(1)), { d: ":'d2'" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'sin_modulo'::jsonb), pg_temp.h(:'sin_resp'::jsonb), :'contado2', pg_temp.h(:'otra_sede'::jsonb), ${NADA()}, ${ANOTADAS("d2")});`,
  "recibir_sin_modulo / responsable_requerido / OK / recibir_otra_sede / true / 0",
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
