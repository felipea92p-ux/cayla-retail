#!/usr/bin/env node
/**
 * Pruebas de «Recibir: lo que hoy cuida solo la pantalla lo cuida también la base» (ADR-0781, auditoría del 2026-12-30) —
 * migración `20261230221000_recibir_defensas_en_la_base.sql`.
 *
 * LO QUE VIGILA. Cuatro cosas que la pantalla sola no puede garantizar:
 *   · que la portada no diga «falta el proveedor» de lo que no tiene marca (el cierre no lo pide) y que diga cuántas dañadas entraron;
 *   · que una pantalla que no vio que una prenda ya entró al stock no la devuelva a «por llevar» (entraría dos veces);
 *   · que «Anular» no descarte lo que otra persona contó mientras la hoja estaba abierta;
 *   · que el precio nuevo y el stock entren juntos o no entre ninguno.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; la migración se carga DOS veces dentro de cada caso). Micaela, de Tienda Trujillo y con
 * un rol de prueba que solo ve Recibir, abre envíos sin aviso, cuenta, lleva al stock y anula, con sus encabezados de siempre.
 *   P  LA PORTADA: «Sin marca» no pide proveedor, una marca sin proveedor sí, y las dañadas se dicen sin cambiar «en el stock» ni «completo».
 *   G  GUARDAR LO CONTADO: una versión vieja no reparte de más una prenda que ya entró; todo lo demás sigue siendo «gana el último».
 *   A  ANULAR: el encabezado `x-contadas-vistas` (opcional) frena si lo contado ya es otro; sin él, como siempre.
 *   L  PRECIO Y STOCK: `llevar_al_stock_con_precio` hace las dos cosas o ninguna, con las reglas de siempre de cada una.
 *   F  LA FORMA: una sola firma de «Anular», y quién puede ejecutar cada función.
 *
 * QUÉ NO PRUEBA. Dos sesiones de verdad a la vez (los candados son los de `llevar_al_stock_ahora` y `guardar_conteo_envio`, que tienen sus pruebas):
 * aquí «otra persona guardó mientras tanto» se arma en orden, dentro de la misma transacción.
 *
 * USO
 *   node scripts/pruebas/recibir_defensas.mjs                              → contra el stack local compartido
 *   node scripts/pruebas/recibir_defensas.mjs --contenedor supabase_db_x   → contra otro stack (un banco de pruebas propio)
 *   node scripts/pruebas/recibir_defensas.mjs --sin-migracion              → sin cargar la migración: en una base que no la tiene, tiene que FALLAR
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
const MIGRACION = SIN_MIGRACION
  ? ""
  : readFileSync(join(RAIZ, "supabase", "migrations", "20261230221000_recibir_defensas_en_la_base.sql"), "utf8")
      .replace(/^set lock_timeout.*$/m, "")
      .replace(/^reset lock_timeout;$/m, "");

const FELIPE = "22222222-2222-4222-8222-000000000001";
const MICAELA = "22222222-2222-4222-8222-000000000003";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}
const como = (auth) =>
  `reset role;\nset local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\nset local role authenticated;\n`;
// Lo que la web manda en cada llamada: quién firma (el combo «Responsable») y en qué tienda. `extra` suma otros encabezados (los de esta migración).
const ENCABEZADOS = (extra = {}) =>
  `select set_config('request.headers', (jsonb_build_object('x-responsable', :'micaela_p', 'x-ubicacion', :'tru') || '${JSON.stringify(extra)}'::jsonb)::text, true) \\g /dev/null\n`;
const SIN_ENCABEZADOS = `select set_config('request.headers', '', true) \\g /dev/null\n`;
// Micaela, que recibe en Trujillo.
const SOY = `${como(MICAELA)}${ENCABEZADOS()}`;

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

const PRELUDIO = `
set client_min_messages = warning;
begin;
${MIGRACION}
${MIGRACION}
set local search_path = retail, public, extensions;
-- «OK» si respondió, o «sqlstate|hint» si falló.
create function pg_temp.c(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then (p ->> 'error') || '|' || coalesce(p ->> 'hint', '') else 'OK' end;
$f$;
grant execute on function pg_temp.c(jsonb) to authenticated;
-- La portada de UN envío, y su resumen en una línea.
create function pg_temp.p(p_u uuid, p_d uuid) returns jsonb language sql as $f$
  select x from jsonb_array_elements(retail.fn_portada_de_recibir(p_u)) x where x ->> 'id' = p_d::text;
$f$;
create function pg_temp.r(x jsonb) returns text language sql as $f$
  select concat_ws(' ', 'danadas=' || coalesce(x ->> 'danadas', 'NO_VIENE'), 'contadas=' || (x ->> 'contadas'), 'stock=' || (x ->> 'en_stock'),
                   'faltan=' || (x ->> 'faltan'), 'calza=' || (x ->> 'calza'));
$f$;
grant execute on function pg_temp.p(uuid, uuid), pg_temp.r(jsonb) to authenticated;
${atrapa("sinaviso", "p_u uuid, p_prov uuid", "retail.abrir_envio_sin_aviso(p_u, p_prov, 'G-99', null, gen_random_uuid())")}
${atrapa("abre", "p_id uuid, p_version integer", "retail.abrir_despacho(p_id, p_version)")}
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
  "lleva_p",
  "p_d uuid, p_item uuid, p_extra integer, p_ver integer, p_prod uuid, p_vars jsonb, p_costo numeric, p_conf boolean, p_token uuid, p_precios jsonb, p_alcance text",
  "retail.llevar_al_stock_con_precio(p_d, p_item, p_extra, p_ver, p_prod, p_vars, p_costo, p_conf, p_token, p_precios, p_alcance)",
)}
${atrapa("cancela", "p_d uuid, p_version integer, p_motivo text", "retail.cancelar_recepcion_envio(p_d, p_version, p_motivo)")}

-- Datos propios de la prueba, creados como Felipe (líder): las prendas de catálogo nacen aprobadas.
select set_config('request.jwt.claim.sub', '${FELIPE}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Defensas Prueba') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Defensas Prueba') returning id as marca \\gset
insert into retail.marcas (nombre) values ('Marca Defensas Suelta') returning id as marca2 \\gset
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.categorias (nombre, familia) values ('Chompas Defensas', 'accesorios') returning id as cat \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
select id as t_m from retail.tallas where valor = 'M' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'t_s'), (:'cat', :'t_m');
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
-- Dos roles de prueba (sin clave, como los roles a medida): uno ve solo Recibir y es el de Micaela; el otro, solo Vender.
insert into retail.roles (nombre) values ('ZZ Prueba defensas ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir');
insert into retail.roles (nombre) values ('ZZ Prueba defensas ' || substr(md5(random()::text), 1, 8)) returning id as rol_v \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol_v', 'vender');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';
-- La chompa (S y M: precio S/ 79.90, costo S/ 25) y un chaleco de la misma categoría y marca.
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Defensas', :'marca', :'prov') returning id as prod_a \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_a', :'t_s', :'c1', 79.90, 25) returning id as a_s \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_a', :'t_m', :'c1', 79.90, 25) returning id as a_m \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chaleco Defensas', :'marca', :'prov') returning id as prod_b \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_b', :'t_s', :'c1', 59.90, 20) returning id as b_s \\gset
-- Una orden de compra a Trujillo, de Felipe: 20 chompas a S/ 30 (para el caso de una línea CON guía).
insert into retail.ordenes_compra (proveedor_id, ubicacion_destino_id, creada_por) values (:'prov', :'tru', :'felipe_p') returning id as o1 \\gset
insert into retail.orden_compra_items (orden_compra_id, posicion, categoria_id, marca_id, producto_id, cantidad, precio_unitario)
  values (:'o1', 1, :'cat', :'marca', :'prod_a', 20, 30) returning id as l1 \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null
`;

// SQL de jsonb.
const J = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(", ")})`;
const A = (...xs) => `jsonb_build_array(${xs.join(", ")})`;
const V = (v, cantidad, danadas = 0, sol = null) => J({ variante_id: `:'${v}'`, cantidad, danadas, danada_solucion: sol ? `'${sol}'` : "null::text" });
// Lo separado: prendas [producto, cantidad, variantes?].
const SEP = (prendas = []) =>
  J({
    prendas: A(...prendas.map(([p, n, vars]) => J({ producto_id: `:'${p}'`, cantidad: n, ...(vars ? { variantes: A(...vars) } : {}) }))),
    nuevas: "'[]'::jsonb",
  });
const NADA = `'{"prendas":[],"nuevas":[]}'::jsonb`;
const PRECIOS = (pares) => `jsonb_build_object(${pares.map(([v, p]) => `:'${v}'::text, ${p}`).join(", ")})`;

// Micaela abre un envío sin aviso en Trujillo: :d y su versión :vd.
const ABRE = (prov = "null::uuid") => `${SOY}select pg_temp.sinaviso(:'tru', ${prov}) as sa \\gset
select (:'sa'::jsonb ->> 'despacho_id') as d \\gset
select (:'sa'::jsonb ->> 'version')::int as vd \\gset
`;
// Guarda una línea de fuera de la guía (en un envío sin aviso, todas lo son). Sin `extra` es una línea NUEVA; con `extra`, la que ya está.
const CUENTA = (contadas, sep = NADA, { marca = ":'marca'", version = "null::int", extra = "null::int" } = {}) =>
  `pg_temp.guarda(:'d', null::uuid, ${contadas}, ${sep}, ${version}, ${extra}, null::uuid, :'cat', ${marca})`;
// La primera línea del envío: su posición en :pos y la versión que se ve AHORA en :<nombre>. Vuelve como Micaela.
const LEE = (nombre) => `reset role;
select extra_posicion as pos, version as ${nombre} from retail.despacho_conteos where despacho_id = :'d' order by extra_posicion limit 1 \\gset
${SOY}`;
const LLEVA = (vars, { ver = ":v1", costo = 25, token = "gen_random_uuid()", prod = "prod_a" } = {}) =>
  `pg_temp.lleva(:'d', null::uuid, :pos, ${ver}, :'${prod}', ${A(...vars)}, ${costo}, true, ${token})`;
const LLEVA_P = (vars, precios, { ver = ":v1", costo = 25, token = "gen_random_uuid()", alcance = "todas" } = {}) =>
  `pg_temp.lleva_p(:'d', null::uuid, :pos, ${ver}, :'prod_a', ${A(...vars)}, ${costo}, true, ${token}, ${precios}, '${alcance}')`;

// Lo que quedó, leído como postgres. La línea: «contadas:por repartir de la chompa:cuántas veces subió la versión desde :v1».
const LINEA = `(select concat_ws(':', k.contadas, coalesce((select x ->> 'cantidad' from jsonb_array_elements(k.separado -> 'prendas') x where x ->> 'producto_id' = :'prod_a'), '-'), k.version - :v1)
    from retail.despacho_conteos k where k.despacho_id = :'d' and k.extra_posicion = :pos)`;
const STOCK = (...vs) => `coalesce((select sum(s.cantidad) from retail.stock s where s.variante_id in (${vs.map((v) => `:'${v}'`).join(", ")}) and s.ubicacion_id = :'tru'), 0)`;
const PRECIO_DE = (v) => `(select precio from retail.variantes where id = :'${v}')`;
const EN_TRUJILLO = (v) => `retail.fn_precio_en_sede(:'${v}', :'tru')`;
const ESTADO = `(select estado from retail.despachos where id = :'d')`;
const PORTADA = `pg_temp.p(:'tru', :'d')`;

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

// ---- P · la portada ----------------------------------------------------------------------------------------------------
caso(
  "P1 · una línea «Sin marca» y sin proveedor no pide proveedor (el cierre tampoco lo pide)",
  `${ABRE()}select pg_temp.c(${CUENTA(3, NADA, { marca: "null::uuid" })}) as g \\gset
   select concat_ws(' ', :'g', ${PORTADA} ->> 'contadas', ${PORTADA} -> 'sin_proveedor');`,
  "OK 3 []",
);
caso(
  "P2 · una marca sin proveedor que proponer sí lo pide; la que tiene uno, no",
  `${ABRE()}select ${CUENTA(3)} \\g /dev/null
   select ${CUENTA(2, NADA, { marca: ":'marca2'" })} \\g /dev/null
   select ${PORTADA} -> 'sin_proveedor';`,
  '["Marca Defensas Suelta"]',
);
caso(
  "P2b · «Sin marca» junto a una marca sin proveedor: solo se nombra la marca",
  `${ABRE()}select ${CUENTA(3, NADA, { marca: "null::uuid" })} \\g /dev/null
   select ${CUENTA(2, NADA, { marca: ":'marca2'" })} \\g /dev/null
   select concat_ws(' ', ${PORTADA} ->> 'contadas', ${PORTADA} -> 'sin_proveedor');`,
  '5 ["Marca Defensas Suelta"]',
);
const SEIS_CHOMPAS = `${ABRE()}select ${CUENTA(6, SEP([["prod_a", 6, [V("a_s", 6)]]]))} \\g /dev/null\n${LEE("v1")}`;
caso(
  "P3 · las dañadas que entraron se dicen aparte; «en el stock» y «completo» siguen contando todo lo que entró",
  `${SEIS_CHOMPAS}select pg_temp.c(${LLEVA([V("a_s", 6, 2, "pendiente")])}) as l \\gset
   select concat_ws(' ', :'l', pg_temp.r(${PORTADA}));`,
  "OK danadas=2 contadas=6 stock=6 faltan=0 calza=true",
);
caso(
  "P3b · llevada una parte con una dañada: falta el resto y no está completo",
  `${SEIS_CHOMPAS}select pg_temp.c(${LLEVA([V("a_s", 4, 1, "sin_solucion")])}) as l \\gset
   select concat_ws(' ', :'l', pg_temp.r(${PORTADA}));`,
  "OK danadas=1 contadas=6 stock=4 faltan=2 calza=false",
);
caso(
  "P3c · dos tandas con dañadas se suman",
  `${SEIS_CHOMPAS}select pg_temp.c(${LLEVA([V("a_s", 3, 1, "pendiente")])}) as l1 \\gset
   select pg_temp.c(${LLEVA([V("a_s", 3, 2, "sin_solucion")], { ver: ":v1 + 1" })}) as l2 \\gset
   select concat_ws(' ', :'l1', :'l2', pg_temp.r(${PORTADA}));`,
  "OK OK danadas=3 contadas=6 stock=6 faltan=0 calza=true",
);
caso(
  "P3d · sin dañadas, y recién abierto, el dato viene en 0 (no falta)",
  `${SEIS_CHOMPAS}select pg_temp.r(${PORTADA}) as antes \\gset
   select pg_temp.c(${LLEVA([V("a_s", 6)])}) as l \\gset
   select concat_ws(' / ', :'antes', :'l', pg_temp.r(${PORTADA}));`,
  "danadas=0 contadas=6 stock=0 faltan=6 calza=false / OK / danadas=0 contadas=6 stock=6 faltan=0 calza=true",
);
caso(
  "P4 · la portada sigue sin decir un costo ni un precio",
  `${SEIS_CHOMPAS}select ${LLEVA([V("a_s", 6, 2, "pendiente")])} \\g /dev/null
   select (retail.fn_portada_de_recibir(:'tru')::text !~* 'costo|precio|monto')::text;`,
  "true",
);

// ---- G · guardar lo contado ----------------------------------------------------------------------------------------------
// Se contaron 12 chompas y, con esa versión (:v1), se llevaron 6. La línea queda: 12 contadas, 6 por repartir, una versión más.
const ENTRO_LA_MITAD = `${ABRE()}select ${CUENTA(12, SEP([["prod_a", 12, [V("a_s", 12)]]]))} \\g /dev/null
${LEE("v1")}select pg_temp.c(${LLEVA([V("a_s", 6)])}) as llevo \\gset
`;
const EN_LA_LINEA = { extra: ":pos" };
const GUARDO = (contadas, sep, version) => `select ${CUENTA(contadas, sep, { ...EN_LA_LINEA, version })} as r \\gset
reset role;
`;
const QUIEN_PISO = `coalesce('pisó la +' || ((:'r'::jsonb -> 'pisaste' ->> 'version')::int - :v1), 'no pisó')`;
caso(
  "G1 · con la versión vieja no se vuelven a repartir las 12: 6 ya entraron (y nada cambia)",
  `${ENTRO_LA_MITAD}${GUARDO(18, SEP([["prod_a", 12, [V("a_s", 12)]]]), ":v1")}
   select concat_ws(' / ', :'llevo', pg_temp.c(:'r'::jsonb), :'r'::jsonb ->> 'msg', ${LINEA}, ${STOCK("a_s")});`,
  "OK / PT409|recepcion_ya_entro / Una parte de Chompas Defensas · Marca Defensas Prueba (fuera de la guía) ya entró al stock mientras contabas: mira lo que falta y vuelve a contar / 12:6:1 / 6",
);
caso(
  "G1b · sin decir qué versión se vio cuenta como vieja",
  `${ENTRO_LA_MITAD}${GUARDO(18, SEP([["prod_a", 12, [V("a_s", 12)]]]), "null::int")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA});`,
  "PT409|recepcion_ya_entro / 12:6:1",
);
caso(
  "G1c · lo que la pantalla vieja mandaría tal cual (12 de 12) ya lo frenaba la cuenta de siempre",
  `${ENTRO_LA_MITAD}${GUARDO(12, SEP([["prod_a", 12, [V("a_s", 12)]]]), ":v1")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA});`,
  "P0001|conteo_separado_de_mas / 12:6:1",
);
caso(
  "G2 · con la versión al día sí: llegaron 6 más y se reparten 12",
  `${ENTRO_LA_MITAD}${GUARDO(18, SEP([["prod_a", 12, [V("a_s", 12)]]]), ":v1 + 1")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA}, ${QUIEN_PISO});`,
  "OK / 18:12:2 / no pisó",
);
caso(
  "G3 · un reintento con la versión vieja que manda lo que ya está guardado pasa, sin avisar que pisó",
  `${ENTRO_LA_MITAD}${GUARDO(12, SEP([["prod_a", 6]]), ":v1")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA}, ${QUIEN_PISO});`,
  "OK / 12:6:2 / no pisó",
);
caso(
  "G4 · en una línea que no metió nada al stock sigue ganando el último, y avisa lo que pisó",
  `${ABRE()}select ${CUENTA(12, SEP([["prod_a", 12, [V("a_s", 12)]]]))} \\g /dev/null
   ${LEE("v1")}select ${CUENTA(12, SEP([["prod_a", 8, [V("a_s", 8)]]]), { ...EN_LA_LINEA, version: ":v1" })} \\g /dev/null
   ${GUARDO(12, SEP([["prod_a", 12, [V("a_s", 12)]]]), ":v1")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA}, ${QUIEN_PISO}, :'r'::jsonb -> 'pisaste' -> 'separado' -> 'prendas' -> 0 ->> 'cantidad');`,
  "OK / 12:12:2 / pisó la +1 / 8",
);
caso(
  "G5 · con la versión vieja, cambiar solo cuántas llegaron y dejar las 6 que la base tiene por repartir pasa",
  `${ENTRO_LA_MITAD}${GUARDO(15, SEP([["prod_a", 6]]), ":v1")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA}, ${STOCK("a_s")});`,
  "OK / 15:6:2 / 6",
);
caso(
  "G6 · con la versión vieja, sumar OTRA prenda que no entró al stock pasa",
  `${ENTRO_LA_MITAD}${GUARDO(15, SEP([["prod_a", 6], ["prod_b", 3, [V("b_s", 3)]]]), ":v1")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA},
     (select x ->> 'cantidad' from retail.despacho_conteos k, jsonb_array_elements(k.separado -> 'prendas') x where k.despacho_id = :'d' and x ->> 'producto_id' = :'prod_b'));`,
  "OK / 15:6:2 / 3",
);
caso(
  "G7 · con la versión vieja, repartir MENOS de la prenda que ya entró pasa",
  `${ENTRO_LA_MITAD}${GUARDO(12, SEP([["prod_a", 4]]), ":v1")}
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${LINEA});`,
  "OK / 12:4:2",
);
caso(
  "G8 · entró TODO (ya no queda nada por repartir) y la versión vieja la vuelve a mandar: se rechaza",
  `${ABRE()}select ${CUENTA(6, SEP([["prod_a", 6, [V("a_s", 6)]]]))} \\g /dev/null
   ${LEE("v1")}select pg_temp.c(${LLEVA([V("a_s", 6)])}) as llevo \\gset
   ${GUARDO(12, SEP([["prod_a", 6, [V("a_s", 6)]]]), ":v1")}
   select concat_ws(' / ', :'llevo', pg_temp.c(:'r'::jsonb), ${LINEA}, ${STOCK("a_s")});`,
  "OK / PT409|recepcion_ya_entro / 6:-:1 / 6",
);
caso(
  "G9 · en una línea de la guía (envío de Compras), igual",
  `${como(FELIPE)}${SIN_ENCABEZADOS}
   select (retail.crear_envio(:'tru', ${A(J({ orden_compra_item_id: ":'l1'", cantidad: 20 }))}, 'T001-88', null, null) ->> 'despacho_id') as d \\gset
   reset role;
   select version as vd from retail.despachos where id = :'d' \\gset
   select id as di from retail.despacho_items where despacho_id = :'d' \\gset
   ${SOY}select pg_temp.c(pg_temp.abre(:'d', :vd)) as abrio \\gset
   select pg_temp.guarda(:'d', :'di', 12, ${SEP([["prod_a", 12, [V("a_s", 12)]]])}, null::int, null::int, null::uuid, null::uuid, null::uuid) \\g /dev/null
   reset role;
   select version as v1 from retail.despacho_conteos where despacho_id = :'d' and despacho_item_id = :'di' \\gset
   ${SOY}select pg_temp.c(pg_temp.lleva(:'d', :'di', null::int, :v1, :'prod_a', ${A(V("a_s", 6))}, null::numeric, true, gen_random_uuid())) as llevo \\gset
   select pg_temp.c(pg_temp.guarda(:'d', :'di', 18, ${SEP([["prod_a", 12, [V("a_s", 12)]]])}, :v1, null::int, null::uuid, null::uuid, null::uuid)) as vieja \\gset
   select pg_temp.c(pg_temp.guarda(:'d', :'di', 18, ${SEP([["prod_a", 12, [V("a_s", 12)]]])}, :v1 + 1, null::int, null::uuid, null::uuid, null::uuid)) as al_dia \\gset
   select concat_ws(' / ', :'abrio', :'llevo', :'vieja', :'al_dia');`,
  "OK / OK / PT409|recepcion_ya_entro / OK",
);

// ---- A · anular ------------------------------------------------------------------------------------------------------------
// Un envío sin aviso con 6 prendas contadas (sin decir cuáles). `vistas`: lo que la hoja «Anular» dijo que se descartaba.
const CONTADO = `${ABRE()}select ${CUENTA(6)} \\g /dev/null\n`;
const CANCELA = (vistas) => `${vistas === undefined ? "" : ENCABEZADOS({ "x-contadas-vistas": vistas })}select pg_temp.cancela(:'d', :vd, 'Se abrió por error') as a \\gset\n`;
const ANULA = (vistas) => `${CANCELA(vistas)}reset role;\nselect concat_ws(' / ', pg_temp.c(:'a'::jsonb), ${ESTADO});`;
caso("A1 · sin el encabezado se anula como siempre", `${CONTADO}${ANULA()}`, "OK / anulado");
caso("A2 · la hoja vio las 6 contadas y siguen siendo 6: se anula", `${CONTADO}${ANULA("6")}`, "OK / anulado");
caso(
  "A3 · la hoja vio otra cantidad: no se anula, lo dice y el envío sigue abierto",
  `${CONTADO}${CANCELA("4")}reset role;
   select concat_ws(' / ', pg_temp.c(:'a'::jsonb), :'a'::jsonb ->> 'msg', ${ESTADO}, (select sum(contadas) from retail.despacho_conteos where despacho_id = :'d'));`,
  "PT409|envio_conteo_cambiado / Alguien contó en este envío mientras lo anulabas: mira lo contado y decide de nuevo / abierto / 6",
);
caso(
  "A4 · un encabezado que no es un número entero sin signo se rechaza igual",
  `${CONTADO}${["seis", "6.0", "-6", "6 prendas", "1234567"].map((v, i) => `${CANCELA(v)}select pg_temp.c(:'a'::jsonb) as a${i} \\gset\n`).join("")}reset role;
   select concat_ws(' / ', :'a0', :'a1', :'a2', :'a3', :'a4', ${ESTADO});`,
  `${Array(5).fill("PT409|envio_conteo_cambiado").join(" / ")} / abierto`,
);
caso(
  "A5 · alguien contó mientras la hoja estaba abierta: se frena y su conteo queda; con el número de ahora, se anula",
  `${CONTADO}${SOY}select ${CUENTA(4, NADA, { marca: ":'marca2'" })} \\g /dev/null
   ${CANCELA("6")}select pg_temp.c(:'a'::jsonb) as viejo \\gset
   reset role;
   select sum(contadas) as quedo from retail.despacho_conteos where despacho_id = :'d' \\gset
   ${SOY}${CANCELA("10")}reset role;
   select concat_ws(' / ', :'viejo', :'quedo', pg_temp.c(:'a'::jsonb), ${ESTADO});`,
  "PT409|envio_conteo_cambiado / 10 / OK / anulado",
);
caso(
  "A6 · sin nada contado: «0» anula y cualquier otro número no",
  `${ABRE()}${CANCELA("3")}select pg_temp.c(:'a'::jsonb) as tres \\gset
   ${CANCELA("0")}reset role;
   select concat_ws(' / ', :'tres', pg_temp.c(:'a'::jsonb), ${ESTADO});`,
  "PT409|envio_conteo_cambiado / OK / anulado",
);
caso("A7 · el encabezado vacío es como no mandarlo", `${CONTADO}${ANULA("")}`, "OK / anulado");
caso("A7b · con espacios alrededor vale el número", `${CONTADO}${ANULA(" 6 ")}`, "OK / anulado");
caso(
  "A8 · el reintento de una anulación que ya quedó responde «repetido» sin volver a mirar lo contado",
  `${CONTADO}${CANCELA("6")}select pg_temp.c(:'a'::jsonb) as uno \\gset
   ${CANCELA("99")}reset role;
   select concat_ws(' / ', :'uno', pg_temp.c(:'a'::jsonb), :'a'::jsonb ->> 'repetido', ${ESTADO});`,
  "OK / OK / true / anulado",
);
caso(
  "A9 · las reglas de siempre van primero: un envío que ya metió stock no se anula aunque el número calce",
  `${SEIS_CHOMPAS}select ${LLEVA([V("a_s", 2)])} \\g /dev/null
   ${ANULA("6")}`,
  "P0001|envio_ya_tuvo_stock / abierto",
);

// ---- L · precio y stock ----------------------------------------------------------------------------------------------------
// 6 chompas contadas: 4 en S y 2 en M. Su precio general es S/ 79.90 y su costo de catálogo, S/ 25.
const CHOMPAS_CONTADAS = `${ABRE()}select ${CUENTA(6, SEP([["prod_a", 6, [V("a_s", 4), V("a_m", 2)]]]))} \\g /dev/null\n${LEE("v1")}`;
const EXCEPCIONES = `((select count(*) from retail.precios_sede_variante where ubicacion_id = :'tru' and variante_id in (:'a_s', :'a_m') and archivado_en is null)
    + (select count(*) from retail.precios_sede_prenda where ubicacion_id = :'tru' and producto_id = :'prod_a' and archivado_en is null))`;
caso(
  "L1 · el precio nuevo (todas las sedes) y el stock entran juntos; la respuesta es la de llevar al stock, con el precio",
  `${CHOMPAS_CONTADAS}select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]))} as r \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), :'r'::jsonb ->> 'unidades', :'r'::jsonb ->> 'repetido', (:'r'::jsonb ->> 'salida_id') is not null,
     :'r'::jsonb -> 'precio' ->> 'alcance', :'r'::jsonb -> 'precio' ->> 'variantes', ${PRECIO_DE("a_s")}, ${PRECIO_DE("a_m")}, ${STOCK("a_s")}, ${LINEA});`,
  "OK / 4 / false / t / todas / 1 / 99.90 / 79.90 / 4 / 6:2:1",
);
caso(
  "L1b · solo en esta tienda: el precio de Trujillo cambia y el general no",
  `${CHOMPAS_CONTADAS}select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { alcance: "sede" })} as r \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), :'r'::jsonb -> 'precio' ->> 'alcance', ${EN_TRUJILLO("a_s")}::numeric(12,2), ${PRECIO_DE("a_s")}, ${STOCK("a_s")});`,
  "OK / sede / 99.90 / 79.90 / 4",
);
caso(
  "L2 · si el stock no entra (otra persona guardó la línea), el precio no queda cambiado",
  `${CHOMPAS_CONTADAS}select ${CUENTA(7, SEP([["prod_a", 6, [V("a_s", 4), V("a_m", 2)]]]), { ...EN_LA_LINEA, version: ":v1" })} \\g /dev/null
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]))} as r \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { alcance: "sede" })} as r2 \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), pg_temp.c(:'r2'::jsonb), ${PRECIO_DE("a_s")}, ${EN_TRUJILLO("a_s")}::numeric(12,2), ${EXCEPCIONES}, ${STOCK("a_s")});`,
  "PT409|conteo_cambiado / PT409|conteo_cambiado / 79.90 / 79.90 / 0 / 0",
);
caso(
  "L2b · si el stock no entra por el reparto (más de lo contado), el precio tampoco queda",
  `${CHOMPAS_CONTADAS}select ${LLEVA_P([V("a_s", 7)], PRECIOS([["a_s", 99.9]]))} as r \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${PRECIO_DE("a_s")}, ${STOCK("a_s")}, ${LINEA});`,
  "P0001|salida_de_mas / 79.90 / 0 / 6:6:0",
);
caso(
  "L3 · el mismo pedido otra vez (respuesta perdida) responde «repetido» sin fallar, aunque la prenda ya no esté por repartir; no entra dos veces",
  `${CHOMPAS_CONTADAS}select gen_random_uuid() as tok \\gset
   select ${LLEVA_P([V("a_s", 4), V("a_m", 2)], PRECIOS([["a_s", 99.9], ["a_m", 99.9]]), { token: ":'tok'" })} as r1 \\gset
   select ${LLEVA_P([V("a_s", 4), V("a_m", 2)], PRECIOS([["a_s", 99.9], ["a_m", 99.9]]), { token: ":'tok'" })} as r2 \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r1'::jsonb), :'r1'::jsonb ->> 'repetido', pg_temp.c(:'r2'::jsonb), :'r2'::jsonb ->> 'repetido',
     (:'r1'::jsonb ->> 'salida_id') = (:'r2'::jsonb ->> 'salida_id'), ${STOCK("a_s", "a_m")}, ${PRECIO_DE("a_s")}, ${LINEA},
     (select count(*) from retail.despacho_salidas where despacho_id = :'d'));`,
  "OK / false / OK / true / t / 6 / 99.90 / 6:-:1 / 1",
);
caso(
  // La pantalla no debe leer `precio` de una respuesta repetida: el precio quedó la primera vez y esta solo confirma que la tanda entró.
  "L3b · la respuesta repetida no trae `precio`; la primera, sí",
  `${CHOMPAS_CONTADAS}select gen_random_uuid() as tok \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { token: ":'tok'" })} as r1 \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { token: ":'tok'" })} as r2 \\gset
   select concat_ws(' / ', :'r1'::jsonb ? 'precio', :'r2'::jsonb ? 'precio');`,
  "t / f",
);
caso(
  "L3c · el mismo código con OTRO reparto no es un reintento: se rechaza y el precio que venía con él no queda",
  `${CHOMPAS_CONTADAS}select gen_random_uuid() as tok \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { token: ":'tok'" })} as r1 \\gset
   select ${LLEVA_P([V("a_m", 2)], PRECIOS([["a_m", 120]]), { token: ":'tok'", ver: ":v1 + 1" })} as r2 \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r1'::jsonb), pg_temp.c(:'r2'::jsonb), ${PRECIO_DE("a_s")}, ${PRECIO_DE("a_m")}, ${STOCK("a_s", "a_m")});`,
  "OK / P0001|salida_otros_datos / 99.90 / 79.90 / 4",
);
caso(
  // El precio no entra en la huella de la tanda: quien reintenta con el mismo código recibe «repetido» y el precio de la primera vez.
  "L3d · el mismo código y el mismo reparto con OTRO precio responde «repetido» y deja el precio de la primera vez",
  `${CHOMPAS_CONTADAS}select gen_random_uuid() as tok \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { token: ":'tok'" })} as r1 \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 120]]), { token: ":'tok'" })} as r2 \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r2'::jsonb), :'r2'::jsonb ->> 'repetido', ${PRECIO_DE("a_s")}, ${STOCK("a_s")});`,
  "OK / true / 99.90 / 4",
);
caso(
  "L4 · la regla del precio es la de siempre (contra el costo de catálogo de la talla): un precio sobre ese costo y bajo el costo que entra pasa",
  `${CHOMPAS_CONTADAS}select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 40]]), { costo: 50, alcance: "sede" })} as r \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${EN_TRUJILLO("a_s")}::numeric(12,2), ${PRECIO_DE("a_s")}, ${STOCK("a_s")});`,
  "OK / 40.00 / 79.90 / 4",
);
caso(
  "L4b · un precio bajo el costo de catálogo se rechaza con la pista de siempre (por sede y general) y no entra nada al stock",
  `${CHOMPAS_CONTADAS}select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 20]]), { alcance: "sede" })} as r \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 20]]))} as r2 \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), pg_temp.c(:'r2'::jsonb), ${PRECIO_DE("a_s")}, ${EN_TRUJILLO("a_s")}::numeric(12,2), ${EXCEPCIONES}, ${STOCK("a_s")}, ${LINEA},
     (select count(*) from retail.despacho_salidas where despacho_id = :'d'));`,
  "P0001|precio_sede_bajo_costo / P0001|precio_bajo_costo / 79.90 / 79.90 / 0 / 0 / 6:6:0 / 0",
);
caso(
  "L4c · una prenda que no está por repartir en este envío no cambia de precio por esta puerta, y nada entra",
  `${CHOMPAS_CONTADAS}select pg_temp.c(pg_temp.lleva_p(:'d', null::uuid, :pos, :v1, :'prod_b', ${A(V("b_s", 1))}, 20, true, gen_random_uuid(), ${PRECIOS([["b_s", 89.9]])}, 'todas')) as r \\gset
   reset role;
   select concat_ws(' / ', :'r', ${PRECIO_DE("b_s")}, ${STOCK("b_s")});`,
  "P0001|precio_prenda_ajena / 59.90 / 0",
);
caso(
  "L5 · sin el módulo Recibir no se puede (y no cambia nada)",
  `${CHOMPAS_CONTADAS}reset role;
   update retail.colaboradores set rol_id = :'rol_v' where persona_id = :'micaela_p';
   ${SOY}select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]))} as r \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${PRECIO_DE("a_s")}, ${STOCK("a_s")});`,
  "42501|recibir_sin_modulo / 79.90 / 0",
);
caso(
  "L5b · sin decir quién firma, tampoco",
  `${CHOMPAS_CONTADAS}${SIN_ENCABEZADOS}select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]))} as r \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${PRECIO_DE("a_s")}, ${STOCK("a_s")});`,
  "42501|responsable_requerido / 79.90 / 0",
);
caso(
  "L6 · sin el código de la acción se rechaza y el precio no queda cambiado",
  `${CHOMPAS_CONTADAS}select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { token: "null::uuid" })} as r \\gset
   select ${LLEVA_P([V("a_s", 4)], PRECIOS([["a_s", 99.9]]), { token: "null::uuid", alcance: "sede" })} as r2 \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), pg_temp.c(:'r2'::jsonb), ${PRECIO_DE("a_s")}, ${EN_TRUJILLO("a_s")}::numeric(12,2), ${EXCEPCIONES}, ${STOCK("a_s")}, ${LINEA});`,
  "P0001|salida_sin_token / P0001|salida_sin_token / 79.90 / 79.90 / 0 / 0 / 6:6:0",
);
caso(
  "L7 · sin precios que cambiar, esta puerta no lleva nada (para eso está la de siempre)",
  `${CHOMPAS_CONTADAS}select ${LLEVA_P([V("a_s", 4)], "'{}'::jsonb")} as r \\gset
   reset role;
   select concat_ws(' / ', pg_temp.c(:'r'::jsonb), ${STOCK("a_s")});`,
  "P0001|precio_sede_sin_combinaciones / 0",
);

// ---- F · la forma ----------------------------------------------------------------------------------------------------------
caso(
  "F1 · «Anular» sigue con UNA sola firma (dos confundirían a la web) y lee el encabezado",
  `reset role;
   select concat_ws(' / ', count(*), string_agg(pg_get_function_identity_arguments(p.oid), ';'), bool_and(position('x-contadas-vistas' in pg_get_functiondef(p.oid)) > 0))
     from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'cancelar_recepcion_envio';`,
  "1 / p_despacho_id uuid, p_version integer, p_motivo text / t",
);
caso(
  "F2 · las cuatro: security definer, la web sí las ejecuta y quien no entró no",
  `reset role;
   select string_agg(concat_ws(' ', p.proname, p.prosecdef, has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute')), ' / ' order by p.proname)
     from pg_proc p
    where p.pronamespace = 'retail'::regnamespace
      and p.proname in ('cancelar_recepcion_envio', 'fn_portada_de_recibir', 'guardar_conteo_envio', 'llevar_al_stock_con_precio');`,
  "cancelar_recepcion_envio t t f / fn_portada_de_recibir t t f / guardar_conteo_envio t t f / llevar_al_stock_con_precio t t f",
);
caso(
  "F3 · la portada sigue siendo solo lectura, y guardar lo contado lleva la defensa",
  `reset role;
   select concat_ws(' / ', (select provolatile from pg_proc where oid = 'retail.fn_portada_de_recibir(uuid)'::regprocedure),
     position('recepcion_ya_entro' in pg_get_functiondef('retail.guardar_conteo_envio(uuid,uuid,integer,jsonb,integer,integer,uuid,uuid,uuid)'::regprocedure)) > 0);`,
  "s / t",
);

console.log(`\n${casos - fallas} de ${casos} casos`);
process.exit(fallas ? 1 : 0);
