#!/usr/bin/env node
/**
 * Pruebas de `fn_envios_abiertos_de_las_prendas` (migración `20261217015000_envios_abiertos_de_las_prendas.sql`). CAYLA V2.
 *
 * LO QUE VIGILA. «Ajustar stock» avisa cuando la prenda que se resta entró por una tanda vigente («Llevar al stock») de un envío abierto
 * de esa sede: el ajuste no toca el envío, que la sigue contando (ENV-000049: 31 vestidos en vez de 18). La función dice además si
 * Recibir todavía puede deshacer esa tanda, así que su `se_deshace` tiene que coincidir SIEMPRE con lo que responde `corregir_salida`.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; la migración se carga antes de cada caso).
 *   T  la tanda vigente sale con su envío y su prenda; la otra talla no; dos tallas de dos envíos, cada una con el suyo.
 *   N  no sale: tanda corregida, envío cerrado, otra sede.
 *   D  `se_deshace`: verdadero solo si `corregir_salida` la deshace (ya no está en el almacén, apartada o con dañadas: falso).
 *   P  quien no opera la sede no lee nada; sin el módulo «Recibir» se lee pero no se ofrece abrirlo.
 *
 * USO
 *   node scripts/pruebas/envios_abiertos_de_las_prendas.mjs                            → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/envios_abiertos_de_las_prendas.mjs --contenedor supabase_db_x → contra otro stack
 *   node scripts/pruebas/envios_abiertos_de_las_prendas.mjs --sin-migracion            → mide lo que la base ya tiene (sin ella, FALLA)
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
const sinCandadosDePegado = (sql) => sql.replace(/^set lock_timeout.*$/gm, "").replace(/^reset lock_timeout;$/gm, "");
const MIGRACION = process.argv.includes("--sin-migracion")
  ? ""
  : sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", "20261217015000_envios_abiertos_de_las_prendas.sql"), "utf8"));

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // con un rol de prueba: «Recibir» o solo «Existencias»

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
const SOY_FELIPE_EN = (sede) => `${como(FELIPE)}${encabezados("felipe_p", sede)}`;
const SOY_MICAELA = `${como(MICAELA)}${encabezados("micaela_p")}`;

// Cada llamada devuelve su respuesta (jsonb) o {error, hint}.
const atrapa = (nombre, firma, llamada) => `
create function pg_temp.${nombre}(${firma}) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return (${llamada})::jsonb;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end;
$f$;
grant execute on function pg_temp.${nombre}(${firma.replace(/p_\w+ /g, "")}) to authenticated;`;

const J = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(", ")})`;
const A = (...xs) => `jsonb_build_array(${xs.join(", ")})`;
const V = (v, cantidad, danadas = 0) =>
  J({ variante_id: `:'${v}'`, cantidad, danadas, danada_solucion: danadas ? "'sin_solucion'" : "null::text" });

const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
${MIGRACION}
set local search_path = retail, public, extensions;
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
${atrapa("corrige_salida", "p_id uuid, p_motivo text, p_token uuid", "retail.corregir_salida(p_id, p_motivo, p_token)")}
${atrapa("abiertos", "p_u uuid, p_vars uuid[]", "retail.fn_envios_abiertos_de_las_prendas(p_u, p_vars)")}
-- Las prendas que respondió, como «talla:envío:se_deshace», ordenadas.
create function pg_temp.dice(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then coalesce(p ->> 'hint', p ->> 'error')
    else coalesce((select string_agg(t.valor || ':' || (e ->> 'envio') || ':' || (e ->> 'se_deshace'), ' ' order by t.valor, e ->> 'envio')
                     from jsonb_array_elements(p -> 'envios') e
                     join retail.variantes v on v.id = (e ->> 'variante_id')::uuid
                     join retail.tallas t on t.id = v.talla_id), 'nada') end;
$f$;
grant execute on function pg_temp.dice(jsonb) to authenticated;

select set_config('request.jwt.claim.sub', '${FELIPE}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Aviso Ajuste') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Aviso Ajuste') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Vestidos Aviso Ajuste', 'accesorios') returning id as cat \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
select id as t_m from retail.tallas where valor = 'M' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'t_s'), (:'cat', :'t_m');
select codigo as c1 from retail.colores where activo order by orden, codigo limit 1 \\gset
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
select id as tru, sede_dynamic_id as sede_tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
  on conflict (id) do update set exige_responsable = true;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  values (:'micaela_p', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Vestido Aviso Ajuste', :'marca', :'prov')
  returning id as prod_p \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_p', :'t_s', :'c1', 79.90, 25)
  returning id as pv_s \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_p', :'t_m', :'c1', 79.90, 25)
  returning id as pv_m \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null

reset role;
insert into retail.roles (nombre) values ('ZZ Prueba aviso ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir'), (:'rol', 'existencias');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';

-- Micaela abre un envío sin aviso en Trujillo y cuenta 30 de la prenda. Lo demás lo hace cada caso.
${SOY_MICAELA}
select pg_temp.sinaviso(:'tru', :'prov', 'G-1', null, gen_random_uuid()) as sa \\gset
select (:'sa'::jsonb ->> 'despacho_id') as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', null, 30, ${J({ prendas: A(J({ producto_id: ":'prod_p'", cantidad: 30 })), nuevas: A() })}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado \\gset
reset role;
select k.extra_posicion as extra from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
select retail.fn_envio_numero_texto(numero) as env from retail.despachos where id = :'d' \\gset
`;

const TANDA_EN = (envio, extra, sede, nombre, variantes) => `
reset role;
select k.version as ver from retail.despacho_conteos k where k.despacho_id = :'${envio}' \\gset
${SOY_FELIPE_EN(sede)}
select pg_temp.lleva(:'${envio}', null, :${extra}, :ver, :'prod_p', ${A(...variantes)}, null::numeric, false, gen_random_uuid()) as ${nombre} \\gset
reset role;
`;
const TANDA = (nombre, variantes) => TANDA_EN("d", "extra", "tru", nombre, variantes);
const ENVIO_AL_TALLER = `
${SOY_FELIPE_EN("taller")}
select pg_temp.sinaviso(:'taller', :'prov', 'G-2', null, gen_random_uuid()) as sat \\gset
select (:'sat'::jsonb ->> 'despacho_id') as dt \\gset
select pg_temp.h(pg_temp.guarda(:'dt', null, 10, ${J({ prendas: A(J({ producto_id: ":'prod_p'", cantidad: 10 })), nuevas: A() })}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado_t \\gset
reset role;
select k.extra_posicion as extra_t from retail.despacho_conteos k where k.despacho_id = :'dt' \\gset
`;
const SALIDA = (nombre) => `(:'${nombre}'::jsonb ->> 'salida_id')::uuid`;
// Lo que ve quien ajusta (Micaela, Trujillo) al pedir las dos tallas.
const VE = (sede = "tru", vars = "array[:'pv_s', :'pv_m']::uuid[]") => `
${SOY_MICAELA}
select pg_temp.abiertos(:'${sede}', ${vars}) as r \\gset
reset role;
`;
// Atajo solo de prueba: saca del almacén una unidad como si se hubiera bajado, vendido o apartado.
const MENOS_EN_ALMACEN = (columna = "cantidad", delta = -1) => `
update retail.stock set ${columna} = ${columna} + (${delta})
 where variante_id = :'pv_s' and ubicacion_id = :'tru' and sububicacion_id = retail.fn_sububicacion_por_defecto(:'tru', 'entrada');
`;
const DESHACE = `
${SOY_MICAELA}
select pg_temp.corrige_salida(${SALIDA("t1")}, 'Era otra talla', gen_random_uuid()) as c \\gset
reset role;
`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  if (obtenido === esperado) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

// T. LA TANDA VIGENTE ------------------------------------------------------------------------------------------------------
caso(
  "T1 la tanda vigente de un envío abierto sale con su prenda y su envío; la talla que no entró, no",
  `${TANDA("t1", [V("pv_s", 10)])}
   ${VE()}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), replace(pg_temp.dice(:'r'::jsonb), :'env', 'ENV'), :'r'::jsonb ->> 'abre_recibir',
     (:'r'::jsonb -> 'envios' -> 0 ->> 'despacho_id' = :'d')::text);`,
  "OK / S:ENV:true / true / true",
);
caso(
  "T2 pedir solo la otra talla no responde nada",
  `${TANDA("t1", [V("pv_s", 10)])}
   ${VE("tru", "array[:'pv_m']::uuid[]")}
   select pg_temp.dice(:'r'::jsonb);`,
  "nada",
);
caso(
  "T3 dos tandas de la misma prenda en el mismo envío salen una sola vez",
  `${TANDA("t1", [V("pv_s", 5)])}
   ${TANDA("t2", [V("pv_s", 5), V("pv_m", 3)])}
   ${VE()}
   select concat_ws(' / ', replace(pg_temp.dice(:'r'::jsonb), :'env', 'ENV'), jsonb_array_length(:'r'::jsonb -> 'envios'));`,
  "M:ENV:true S:ENV:true / 2",
);

// N. LO QUE NO SALE --------------------------------------------------------------------------------------------------------
caso(
  "N1 una tanda corregida ya no avisa",
  `${TANDA("t1", [V("pv_s", 10)])}
   ${DESHACE}
   ${VE()}
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), pg_temp.dice(:'r'::jsonb));`,
  "OK / nada",
);
caso(
  "N2 un envío cerrado ya no avisa",
  `${TANDA("t1", [V("pv_s", 10)])}
   set local session_replication_role = replica;
   update retail.despachos set estado = 'cerrado', cerrado_por = :'felipe_p', cerrado_en = now() where id = :'d';
   set local session_replication_role = origin;
   ${VE()}
   select pg_temp.dice(:'r'::jsonb);`,
  "nada",
);
caso(
  "N3 la tanda de otra sede no avisa en esta (y sí en la suya)",
  `${ENVIO_AL_TALLER}
   ${TANDA_EN("dt", "extra_t", "taller", "tt", [V("pv_s", 4)])}
   ${VE()}
   ${SOY_FELIPE_EN("taller")}
   select pg_temp.abiertos(:'taller', array[:'pv_s']::uuid[]) as r2 \\gset
   reset role;
   select concat_ws(' / ', pg_temp.h(:'tt'::jsonb), pg_temp.dice(:'r'::jsonb), jsonb_array_length(:'r2'::jsonb -> 'envios'));`,
  "OK / nada / 1",
);

// D. «SE DESHACE» COINCIDE CON corregir_salida -----------------------------------------------------------------------------
caso(
  "D1 todo sigue en el almacén: se_deshace y corregir_salida la deshace",
  `${TANDA("t1", [V("pv_s", 10)])}
   ${VE()}
   ${DESHACE}
   select concat_ws(' / ', :'r'::jsonb -> 'envios' -> 0 ->> 'se_deshace', pg_temp.h(:'c'::jsonb));`,
  "true / OK",
);
caso(
  "D2 una unidad ya salió del almacén (bajada o venta): se_deshace falso y corregir_salida la rechaza",
  `${TANDA("t1", [V("pv_s", 10)])}
   ${MENOS_EN_ALMACEN()}
   ${VE()}
   ${DESHACE}
   select concat_ws(' / ', :'r'::jsonb -> 'envios' -> 0 ->> 'se_deshace', pg_temp.h(:'c'::jsonb));`,
  "false / salida_ya_bajo",
);
caso(
  "D3 una unidad apartada para un cliente: igual",
  `${TANDA("t1", [V("pv_s", 10)])}
   ${MENOS_EN_ALMACEN("cantidad_apartada", 1)}
   ${VE()}
   ${DESHACE}
   select concat_ws(' / ', :'r'::jsonb -> 'envios' -> 0 ->> 'se_deshace', pg_temp.h(:'c'::jsonb));`,
  "false / salida_ya_bajo",
);
caso(
  "D4 la tanda que trajo una dañada: se_deshace falso y corregir_salida manda a «Ajustar stock»",
  `${TANDA("t1", [V("pv_s", 10, 1)])}
   ${VE()}
   ${DESHACE}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), :'r'::jsonb -> 'envios' -> 0 ->> 'se_deshace', pg_temp.h(:'c'::jsonb));`,
  "OK / false / salida_no_se_deshace",
);

// P. QUIÉN -----------------------------------------------------------------------------------------------------------------
caso(
  "P1 quien no opera la sede no lee nada de ella",
  `${TANDA("t1", [V("pv_s", 10)])}
   ${VE("taller")}
   select pg_temp.dice(:'r'::jsonb);`,
  "ajuste_sin_tienda",
);
caso(
  "P2 sin el módulo «Recibir» se avisa igual, pero no se ofrece abrirlo",
  `${TANDA("t1", [V("pv_s", 10)])}
   delete from retail.rol_modulos where rol_id = :'rol' and modulo = 'recibir';
   ${VE()}
   select concat_ws(' / ', :'r'::jsonb ->> 'abre_recibir', jsonb_array_length(:'r'::jsonb -> 'envios'));`,
  "false / 1",
);

console.log(`\n${casos - fallas}/${casos}`);
process.exit(fallas ? 1 : 0);
