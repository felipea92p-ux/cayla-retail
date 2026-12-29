#!/usr/bin/env node
/**
 * Pruebas de «el costo que se escribe al crear una prenda queda en el envío» (ADR-0737) — migración
 * `20261207224000_recibir_costo_al_crear_la_prenda.sql`. CAYLA V2.
 *
 * LO QUE VIGILA. Al crear una prenda que llegó (Recibir ▸ «Crear la prenda que llegó», paso «Precio»), quien recibe escribe su costo. Ese costo
 * quedaba en el navegador (`localStorage`) hasta «Llevar al stock» o el cierre: si el envío se seguía en otro aparato, lo cerraba otra persona o
 * se limpiaba el navegador, la prenda entraba al stock sin ese costo y nadie lo notaba. `anotar_costo_al_recibir` lo guarda en `costos_prendas`
 * del conteo de su línea: la misma llave que ya leen «Llevar al stock» (`llevar_al_stock_ahora`), «Hacer ahora» y el cierre.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; la migración se carga antes de cada caso).
 *   M  la migración se vuelve a cargar sin error; la cuenta la llama, el anónimo no, y corre como su dueña.
 *   T  el camino feliz: quien solo recibe anota el costo y queda en el envío (la respuesta trae la versión, que no cambia); no cambia lo contado, no mueve stock ni el costo de la
 *      prenda, y deja su fila en la actividad SIN el monto; «Llevar al stock» sin costo entra a ese costo (sin anotarlo, no entra); anotarlo
 *      otra vez lo cambia, también a S/ 0.
 *   R  los rechazos, sin dejar NADA escrito: costo fuera de rango, con tres decimales o vacío; la línea mal dicha; una prenda de otra categoría o
 *      que no existe; un envío anulado o que no existe; sin el módulo, en otra sede, sin responsable, y sin el permiso de poner costo.
 *
 * USO
 *   node scripts/pruebas/costo_al_crear_la_prenda.mjs                            → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/costo_al_crear_la_prenda.mjs --contenedor supabase_db_x → contra otro stack
 *   node scripts/pruebas/costo_al_crear_la_prenda.mjs --base otra                → contra otra base del mismo contenedor
 *   node scripts/pruebas/costo_al_crear_la_prenda.mjs --sin-migracion            → sin cargar la migración (en una base que no la tenga, falla)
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
  : sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", "20261207224000_recibir_costo_al_crear_la_prenda.sql"), "utf8"));

// Sin costo, la prenda no entra al stock (ADR-0699, act. 2026-12-29 c): lo mide T3.
const CANDADO = sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", "20261229232000_sin_costo_ni_precio_no_entra_al_stock.sql"), "utf8"));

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
insert into retail.roles (nombre) values ('ZZ Prueba costo ' || substr(md5(random()::text), 1, 8)) returning id as rol_b \\gset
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
  "anota",
  "p_d uuid, p_item uuid, p_extra integer, p_prod uuid, p_costo numeric",
  "retail.anotar_costo_al_recibir(p_d, p_item, p_extra, p_prod, p_costo)",
)}

-- Datos propios de la prueba, creados como Felipe (líder): la prenda de catálogo nace aprobada.
select set_config('request.jwt.claim.sub', '${FELIPE}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Costo Al Crear') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Costo Al Crear') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Chompas Costo Al Crear', 'accesorios') returning id as cat \\gset
insert into retail.categorias (nombre, familia) values ('Gorros Costo Al Crear', 'accesorios') returning id as cat2 \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'t_s'), (:'cat2', :'t_s');
select codigo as c1 from retail.colores where activo order by orden, codigo limit 1 \\gset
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
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Costo Al Crear', :'marca', :'prov')
  returning id as prod_p \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_p', :'t_s', :'c1', 79.90, 25)
  returning id as pv_s \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat2', 'Gorro Costo Al Crear', :'marca', :'prov')
  returning id as prod_g \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null

-- Micaela con un rol de prueba que ve SOLO «Recibir». Se va con el ROLLBACK.
reset role;
insert into retail.roles (nombre) values ('ZZ Prueba costo ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';

-- Micaela abre un envío sin aviso en Trujillo y cuenta 10 de la prenda (fuera de la guía). Lo demás lo hace cada caso.
${SOY_MICAELA}
select pg_temp.sinaviso(:'tru', :'prov', 'G-77', null, gen_random_uuid()) as sa \\gset
select (:'sa'::jsonb ->> 'despacho_id') as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', null, 10, ${CONTADO("prod_p", 10)}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado \\gset
reset role;
select k.extra_posicion as extra, k.version as ver0, md5(concat_ws('|', k.contadas, k.separado::text)) as lo_contado
  from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
`;

// Lo que dice el envío del costo de la prenda (vacío si no hay).
const COSTO_EN_ENVIO = (d = "d", prod = "prod_p") =>
  `coalesce((select k.costos_prendas ->> :'${prod}' from retail.despacho_conteos k where k.despacho_id = :'${d}'), '-')`;
const ANOTADOS = (d = "d") =>
  `(select count(*) from retail.actividad a where a.tabla = 'despachos' and a.registro_id = :'${d}' and a.accion = 'despacho_costo_anotado')`;
// Nada escrito: el envío sin costos anotados y sin la fila de la actividad.
const NADA = (d = "d") =>
  `((select coalesce(k.costos_prendas, '{}'::jsonb) = '{}'::jsonb from retail.despacho_conteos k where k.despacho_id = :'${d}') and ${ANOTADOS(d)} = 0)::text`;
const COSTO_FICHA = `(select costo from retail.variantes where id = :'pv_s')`;
// Micaela anota: su resultado queda en :<nombre>.
const ANOTA = (nombre, costo, { item = "null::uuid", extra = ":extra", prod = ":'prod_p'", d = ":'d'" } = {}) =>
  `select pg_temp.anota(${d}, ${item}, ${extra}, ${prod}, ${costo}) as ${nombre} \\gset\n`;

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
  "M1 la migración se vuelve a cargar sin error; la cuenta la llama, el anónimo no, y corre como su dueña",
  `${MIGRACION}
   set local search_path = retail, public, extensions;
   select concat_ws(' / ',
     has_function_privilege('authenticated', 'retail.anotar_costo_al_recibir(uuid,uuid,integer,uuid,numeric)', 'execute')::text,
     has_function_privilege('anon', 'retail.anotar_costo_al_recibir(uuid,uuid,integer,uuid,numeric)', 'execute')::text,
     (select p.prosecdef from pg_proc p where p.oid = 'retail.anotar_costo_al_recibir(uuid,uuid,integer,uuid,numeric)'::regprocedure)::text);`,
  "true / false / true",
);

// T. EL CAMINO FELIZ -------------------------------------------------------------------------------------------------------
caso(
  "T1 quien solo recibe anota S/ 25 y queda en el envío; lo contado, su versión, el stock y el costo de la ficha no cambian; la actividad lo cuenta sin el monto",
  `${SOY_MICAELA}
   ${ANOTA("r", 25)}
   reset role;
   select concat_ws(' / ', :'contado', pg_temp.h(:'r'::jsonb), ${COSTO_EN_ENVIO()}, :'r'::jsonb -> 'costos_prendas' ->> :'prod_p',
     ((:'r'::jsonb ->> 'version')::int = :'ver0'::int)::text,
     (select concat_ws(':', (k.version = :'ver0'::int)::text, (md5(concat_ws('|', k.contadas, k.separado::text)) = :'lo_contado')::text)
        from retail.despacho_conteos k where k.despacho_id = :'d'),
     (select count(*) from retail.movimientos m where m.variante_id = :'pv_s'), ${COSTO_FICHA},
     (select count(*) from retail.despacho_salidas s where s.despacho_id = :'d'),
     ${ANOTADOS()},
     (select concat_ws(':', (a.persona_id = :'micaela_p'::uuid)::text, (a.ubicacion_id = :'tru'::uuid)::text, (a.detalle ? 'costo')::text,
                       -- El nombre sale como lo guarda la ficha (la base pone en minúscula el «al»).
                       (a.descripcion ~ '^anotó el costo de Chompa Costo al Crear en ENV-[0-9]+$')::text, (position('S/' in a.descripcion) > 0)::text)
        from retail.actividad a where a.registro_id = :'d' and a.accion = 'despacho_costo_anotado'));`,
  "OK / OK / 25 / 25 / true / true:true / 0 / 25.00 / 0 / 1 / true:true:false:true:false",
);

caso(
  "T2 «Llevar al stock» sin costo usa el que se anotó: la prenda entra a S/ 31.50",
  `${SOY_MICAELA}
   ${ANOTA("r", 31.5)}
   reset role;
   select k.version as ver from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
   ${SOY_MICAELA}
   select pg_temp.lleva(:'d', null, :extra, :ver, :'prod_p', ${A(V("pv_s", 10))}, null::numeric, true, gen_random_uuid()) as t \\gset
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), pg_temp.h(:'t'::jsonb), ${COSTO_FICHA}, ${COSTO_EN_ENVIO()},
     (select coalesce(sum(s.cantidad), 0) from retail.stock s where s.variante_id = :'pv_s' and s.ubicacion_id = :'tru'));`,
  "OK / OK / 31.50 / 31.5 / 10",
);

caso(
  "T3 sin anotarlo, la misma tanda no entra: pide el costo, y no toca el de la ficha (20261229232000)",
  `reset role;
   ${CANDADO}
   set local search_path = retail, public, extensions;
   ${SOY_MICAELA}
   select pg_temp.lleva(:'d', null, :extra, :'ver0'::int, :'prod_p', ${A(V("pv_s", 10))}, null::numeric, true, gen_random_uuid()) as t \\gset
   reset role;
   select concat_ws(' / ', pg_temp.h(:'t'::jsonb), ${COSTO_FICHA}, ${COSTO_EN_ENVIO()});`,
  "recepcion_falta_costo / 25.00 / -",
);

caso(
  "T4 anotarlo otra vez lo cambia (también a S/ 0), cada vez con su fila en la actividad",
  `${SOY_MICAELA}
   ${ANOTA("r1", 25)}
   ${ANOTA("r2", 27.9)}
   reset role;
   select ${COSTO_EN_ENVIO()} as tras_dos \\gset
   ${SOY_MICAELA}
   ${ANOTA("r3", 0)}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'r1'::jsonb), pg_temp.h(:'r2'::jsonb), :'tras_dos', pg_temp.h(:'r3'::jsonb), ${COSTO_EN_ENVIO()}, ${ANOTADOS()});`,
  "OK / OK / 27.9 / OK / 0 / 3",
);

// R. LOS RECHAZOS ----------------------------------------------------------------------------------------------------------
caso(
  "R1 un costo negativo, con tres decimales, de más de S/ 99 999.99 o vacío se rechaza y no deja nada",
  `${SOY_MICAELA}
   ${ANOTA("n", -1)}
   ${ANOTA("tres", 25.555)}
   ${ANOTA("mucho", 100000)}
   ${ANOTA("vacio", "null::numeric")}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'n'::jsonb), pg_temp.h(:'tres'::jsonb), pg_temp.h(:'mucho'::jsonb), pg_temp.h(:'vacio'::jsonb), ${NADA()});`,
  "recepcion_costo / recepcion_costo / recepcion_costo / recepcion_costo / true",
);

caso(
  "R2 la línea mal dicha (ninguna, las dos, una que no es de este envío) se rechaza y no deja nada",
  `${SOY_MICAELA}
   ${ANOTA("ninguna", 25, { extra: "null::int" })}
   ${ANOTA("las_dos", 25, { item: "gen_random_uuid()" })}
   ${ANOTA("otra_pos", 25, { extra: "999" })}
   ${ANOTA("otro_item", 25, { item: "gen_random_uuid()", extra: "null::int" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'ninguna'::jsonb), pg_temp.h(:'las_dos'::jsonb), pg_temp.h(:'otra_pos'::jsonb), pg_temp.h(:'otro_item'::jsonb), ${NADA()});`,
  "recepcion_linea_ajena / recepcion_linea_ajena / recepcion_linea_ajena / recepcion_linea_ajena / true",
);

caso(
  "R3 una prenda de otra categoría o que no existe se rechaza y no deja nada",
  `${SOY_MICAELA}
   ${ANOTA("otra_cat", 25, { prod: ":'prod_g'" })}
   ${ANOTA("no_existe", 25, { prod: "gen_random_uuid()" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'otra_cat'::jsonb), pg_temp.h(:'no_existe'::jsonb), ${NADA()});`,
  "recepcion_prenda_ajena / recepcion_prenda_ajena / true",
);

caso(
  "R4 un envío anulado (ya no se está contando) o que no existe se rechaza y no deja nada",
  `reset role;
   select set_config('retail.cancelando', 'si', true) \\g /dev/null
   update retail.despachos set estado = 'anulado', anulado_por = :'felipe_p', anulado_en = now(), motivo_anulacion = 'Prueba del costo'
    where id = :'d';
   select set_config('retail.cancelando', '', true) \\g /dev/null
   ${SOY_MICAELA}
   ${ANOTA("anulado", 25)}
   ${ANOTA("no_existe", 25, { d: "gen_random_uuid()" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'anulado'::jsonb), pg_temp.h(:'no_existe'::jsonb), ${NADA()});`,
  "envio_no_abierto / envio_no_existe / true",
);

caso(
  "R5 sin el módulo Recibir, sin responsable o con el envío de otra sede se rechaza y no deja nada",
  `${rolDeMicaela("existencias")}
   ${SOY_MICAELA}
   ${ANOTA("sin_modulo", 25)}
   ${rolDeMicaela("recibir")}
   ${como(MICAELA)}${SIN_ENCABEZADOS}
   ${ANOTA("sin_resp", 25)}
   reset role;
   -- Felipe abre y cuenta un envío sin aviso en Lima; Micaela, de Trujillo, no le pone costo.
   ${como(FELIPE)}${encabezados("felipe_p", "lim")}
   select pg_temp.sinaviso(:'lim', :'prov', 'G-78', null, gen_random_uuid()) as sa2 \\gset
   select (:'sa2'::jsonb ->> 'despacho_id') as d2 \\gset
   select pg_temp.h(pg_temp.guarda(:'d2', null, 5, ${CONTADO("prod_p", 5)}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado2 \\gset
   reset role;
   select k.extra_posicion as extra2 from retail.despacho_conteos k where k.despacho_id = :'d2' \\gset
   ${SOY_MICAELA}
   ${ANOTA("otra_sede", 25, { d: ":'d2'", extra: ":extra2" })}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'sin_modulo'::jsonb), pg_temp.h(:'sin_resp'::jsonb), :'contado2', pg_temp.h(:'otra_sede'::jsonb), ${NADA()}, ${NADA("d2")});`,
  "recibir_sin_modulo / responsable_requerido / OK / recibir_otra_sede / true / true",
);

caso(
  "R6 si el permiso de poner costo se angosta (hoy lo tiene quien ve Recibir: 20261107194000), lo de fuera de la guía sin aviso se rechaza y no deja nada",
  `reset role;
   create or replace function retail.fn_puede_poner_costo_al_recibir() returns boolean language sql stable as $f$ select false $f$;
   ${SOY_MICAELA}
   ${ANOTA("sin_permiso", 25)}
   reset role;
   select concat_ws(' / ', pg_temp.h(:'sin_permiso'::jsonb), ${NADA()});`,
  "recepcion_costo_sin_permiso / true",
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
