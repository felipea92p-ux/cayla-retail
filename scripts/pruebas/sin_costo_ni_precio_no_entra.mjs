#!/usr/bin/env node
/**
 * Sin costo y sin precio de venta, la prenda no entra al stock (migración 20261229232000, ADR-0699 act. 2026-12-29 c). CAYLA V2.
 *
 * LA REGLA (Felipe, 2026-12-29). «El costo debe ser ingresado manualmente siempre y el precio de venta también»; si nadie sabe el costo, «no
 * entra al stock». Lo exigen las hojas de Recibir y, desde esta migración, la puerta única al stock (`fn_recepcion_entrar`): una pestaña vieja o
 * una pantalla nueva que se olvide de pedirlo tampoco lo logra.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; la migración se carga DOS veces dentro de cada caso, porque tiene que poder pegarse otra
 * vez). Quien recibe es una cuenta con un rol que solo ve «Recibir».
 *   M  la función interna no se llama desde la web.
 *   C  EL COSTO: llevar una tanda sin costo, o a S/ 0 aunque se confirme, no entra y no deja nada escrito; con él, entra; el de la orden de compra
 *      y el que se anotó al crear la prenda alcanzan; una sola talla sin costo frena la tanda; el mensaje nombra la prenda y cuántas más.
 *   D  PARA DESPUÉS: el envío se cierra con lo que falta detallar o crear, sin pedir su costo; al detallarlo, sí lo pide.
 *   R  EL REGALO de fuera de la guía entra a S/ 0, al cerrar y también si sus tallas se detallan después; otra causa no lo salta.
 *   P  EL PRECIO DE VENTA: en S/ 0 no entra; cuenta el de ESA tienda; una categoría que admite S/ 0 (bolsas) no lo pide.
 *
 * USO
 *   pnpm pruebas:sin-costo-ni-precio-no-entra                                       → contra el Postgres local (todo con ROLLBACK)
 *   node scripts/pruebas/sin_costo_ni_precio_no_entra.mjs --contenedor supabase_db_x → contra otro stack
 *   node scripts/pruebas/sin_costo_ni_precio_no_entra.mjs --sin-migracion            → sin cargarla: en una base que no la tenga, tiene que FALLAR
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
const MIGRACION = process.argv.includes("--sin-migracion")
  ? ""
  : readFileSync(join(RAIZ, "supabase", "migrations", "20261229232000_sin_costo_ni_precio_no_entra_al_stock.sql"), "utf8")
      .replace(/^set lock_timeout.*$/gm, "")
      .replace(/^reset lock_timeout;$/gm, "");

const LIDER = "22222222-2222-4222-8222-000000000001"; // la cuenta líder del seed: hace la orden y manda el envío
const RECIBE = "22222222-2222-4222-8222-000000000003"; // con un rol de prueba que solo ve «Recibir»

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const soy = (auth, encabezados) => `set local request.jwt.claim.sub = '${auth}';
set local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';
set local role authenticated;
select set_config('request.headers', ${encabezados}, true) \\g /dev/null
`;
const SOY_LIDER = soy(LIDER, "''");
const SOY_RECIBE = soy(RECIBE, "json_build_object('x-responsable', :'recibe_p', 'x-ubicacion', :'tru')::text");

// Cada llamada devuelve su respuesta (jsonb) o {error, hint, msg}.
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

const PRELUDIO = `
set client_min_messages = warning;
begin;
${MIGRACION}
${MIGRACION}
set local search_path = retail, public, extensions;
create function pg_temp.h(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then coalesce(p ->> 'hint', (p ->> 'error') || ' ' || (p ->> 'msg')) else 'OK' end;
$f$;
grant execute on function pg_temp.h(jsonb) to authenticated;
${atrapa("sinaviso", "p_u uuid, p_prov uuid", "retail.abrir_envio_sin_aviso(p_u, p_prov, 'G-99', null, gen_random_uuid())")}
${atrapa("abre", "p_id uuid, p_version integer", "retail.abrir_despacho(p_id, p_version)")}
${atrapa(
  "guarda",
  "p_d uuid, p_item uuid, p_cont integer, p_sep jsonb, p_cat uuid, p_marca uuid",
  "retail.guardar_conteo_envio(p_d, p_item, p_cont, p_sep, null, null, null, p_cat, p_marca)",
)}
${atrapa(
  "lleva",
  "p_d uuid, p_item uuid, p_extra integer, p_ver integer, p_prod uuid, p_vars jsonb, p_costo numeric, p_conf boolean",
  "retail.llevar_al_stock_ahora(p_d, p_item, p_extra, p_ver, p_prod, p_vars, p_costo, p_conf, gen_random_uuid())",
)}
${atrapa("cierra", "p_d uuid, p_version integer, p_lineas jsonb", "retail.cerrar_conteo_envio(p_d, p_version, p_lineas, null, gen_random_uuid())")}
${atrapa(
  "resuelve",
  "p_d uuid, p_extra integer, p_pend uuid, p_sep jsonb, p_conf boolean",
  "retail.resolver_pendiente_envio(p_d, null, p_extra, p_pend, p_sep, p_conf, gen_random_uuid())",
)}

-- Datos propios, creados como la cuenta líder: tres chompas (S y M la primera) y una bolsa, de una marca con un proveedor.
select set_config('request.jwt.claim.sub', '${LIDER}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${LIDER}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Sin Costo') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Sin Costo') returning id as marca \\gset
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.categorias (nombre, familia) values ('Chompas Sin Costo', 'accesorios') returning id as cat \\gset
insert into retail.familias (codigo, nombre, entra_a_motores) values ('zz_empaque_prueba', 'ZZ Empaque prueba', false);
insert into retail.categorias (nombre, familia) values ('Bolsas Sin Costo', 'zz_empaque_prueba') returning id as cat_b \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
select id as t_m from retail.tallas where valor = 'M' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'t_s'), (:'cat', :'t_m'), (:'cat_b', :'t_s');
select codigo as color from retail.colores where activo order by orden, codigo limit 1 \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Alba', :'marca', :'prov') returning id as p1 \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Brisa', :'marca', :'prov') returning id as p2 \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Coral', :'marca', :'prov') returning id as p3 \\gset
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat_b', 'Bolsa de Regalo', :'marca', :'prov') returning id as pb \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'p1', :'t_s', :'color', 79.90, 25) returning id as v1s \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'p1', :'t_m', :'color', 79.90, 25) returning id as v1m \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'p2', :'t_s', :'color', 69.90, 20) returning id as v2 \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'p3', :'t_s', :'color', 59.90, 18) returning id as v3 \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'pb', :'t_s', :'color', 0, 1) returning id as vb \\gset
select p.id as lider_p from public.personas p where p.auth_user_id = '${LIDER}' \\gset
select p.id as recibe_p from public.personas p where p.auth_user_id = '${RECIBE}' \\gset
select id as tru, sede_dynamic_id as sede_tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
  on conflict (id) do update set exige_responsable = true;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  values (:'recibe_p', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
-- La orden del envío de Compras: 6 chompas a S/ 30.
insert into retail.ordenes_compra (proveedor_id, ubicacion_destino_id, creada_por) values (:'prov', :'tru', :'lider_p') returning id as orden \\gset
insert into retail.orden_compra_items (orden_compra_id, posicion, categoria_id, marca_id, cantidad, precio_unitario)
  values (:'orden', 1, :'cat', :'marca', 6, 30) returning id as linea \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null
insert into retail.roles (nombre) values ('ZZ Prueba sin costo ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'recibe_p';
`;

// SQL de jsonb. Una prenda separada: [producto, variantes [[variante, cantidad]] o solo cuántas (sin repartir)].
const J = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(", ")})`;
const A = (...xs) => `jsonb_build_array(${xs.join(", ")})`;
const V = ([v, cantidad]) => J({ variante_id: `:'${v}'`, cantidad, danadas: 0, danada_solucion: "null::text" });
const PRENDA = ([p, detalle]) =>
  typeof detalle === "number"
    ? J({ producto_id: `:'${p}'`, cantidad: detalle })
    : J({ producto_id: `:'${p}'`, cantidad: detalle.reduce((n, [, c]) => n + c, 0), variantes: A(...detalle.map(V)) });
const SEP = (prendas = [], nuevas = [], mas = {}) =>
  J({ prendas: A(...prendas.map(PRENDA)), nuevas: A(...nuevas.map(([n, d]) => J({ cantidad: n, descripcion: `'${d}'` }))), ...mas });
const COSTOS = (pares) => J(Object.fromEntries(pares.map(([, c], i) => [`@${i}`, c]))).replace(/'@(\d+)'/g, (_, i) => `lower(:'${pares[i][0]}')`);

// Un envío sin aviso abierto por quien recibe, con lo contado en una sola línea (posición 1): queda en :d.
const SIN_AVISO = (cantidad, sep, cat = "cat") => `
${SOY_RECIBE}
select pg_temp.sinaviso(:'tru', :'prov') ->> 'despacho_id' as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', null, ${cantidad}, ${sep}, :'${cat}', :'marca')) as contado \\gset
reset role;
`;
// El envío de Compras con las 6 chompas a S/ 30, abierto por quien recibe: :d y su línea :di.
const DE_COMPRAS = `
${SOY_LIDER}
select retail.crear_envio(:'tru', ${A(J({ orden_compra_item_id: ":'linea'", cantidad: 6 }))}, 'T001-99', null, null) ->> 'despacho_id' as d \\gset
reset role;
select id as di from retail.despacho_items where despacho_id = :'d' \\gset
select version as vd from retail.despachos where id = :'d' \\gset
${SOY_RECIBE}
select pg_temp.h(pg_temp.abre(:'d', :vd)) as abierto \\gset
reset role;
`;
const GUARDA_LINEA = (cantidad, sep) => `${SOY_RECIBE}select pg_temp.h(pg_temp.guarda(:'d', :'di', ${cantidad}, ${sep}, null, null)) as c_linea \\gset\nreset role;\n`;
const GUARDA_EXTRA = (cantidad, sep) => `${SOY_RECIBE}select pg_temp.h(pg_temp.guarda(:'d', null, ${cantidad}, ${sep}, :'cat', :'marca')) as c_extra \\gset\nreset role;\n`;

const LLEVA = (nombre, prod, vars, costo, { confirma = false, linea = false } = {}) => `
reset role;
select k.version as ver from retail.despacho_conteos k where k.despacho_id = :'d' and ${linea ? "k.despacho_item_id is not null" : "k.extra_posicion = 1"} \\gset
${SOY_RECIBE}
select pg_temp.lleva(:'d', ${linea ? ":'di'" : "null"}, ${linea ? "null" : "1"}, :ver, :'${prod}', ${A(...vars.map(V))}, ${costo ?? "null::numeric"}, ${confirma}) as ${nombre} \\gset
reset role;
`;
// Lo que decide quien cierra por cada línea: { extra | linea, costo, costos, causa, nota }.
const CIERRA = (nombre, lineas) => `
reset role;
select version as vd from retail.despachos where id = :'d' \\gset
select jsonb_object_agg(coalesce(k.extra_posicion::text, 'linea'), k.version) as vers from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
${SOY_RECIBE}
select pg_temp.cierra(:'d', :vd, ${A(
  ...lineas.map(({ extra, costo = null, costos = null, causa = null, nota = null, confirma = false }) =>
    J({
      ...(extra ? { extra_posicion: extra } : { despacho_item_id: ":'di'" }),
      version: `(:'vers'::jsonb ->> '${extra ?? "linea"}')::integer`,
      costo_unitario: costo ?? "null::numeric",
      ...(costos ? { costos_prendas: COSTOS(costos) } : {}),
      confirma_costo: confirma ? "true" : "false",
      faltante_causa: "null::text",
      sobrante_causa: causa ? `'${causa}'` : "null::text",
      nota: nota ? `'${nota}'` : "null::text",
    }),
  ),
)}) as ${nombre} \\gset
reset role;
`;
// Terminar lo que quedó para después en la línea de la posición dada (la de Compras no hace falta aquí).
const RESUELVE = (nombre, extra, tipo, sep, { confirma = false } = {}) => `
reset role;
select x.id as pend from retail.despacho_pendientes x where x.despacho_id = :'d' and x.extra_posicion = ${extra} and x.tipo = '${tipo}' and x.estado = 'pendiente' \\gset
${SOY_RECIBE}
select pg_temp.resuelve(:'d', ${extra}, :'pend', ${sep}, ${confirma}) as ${nombre} \\gset
reset role;
`;

const H = (r) => `pg_temp.h(:'${r}'::jsonb)`;
const MSG = (r) => `(:'${r}'::jsonb ->> 'msg')`;
// Lo que entró, como «costo x cantidad»; «nada» si no entró.
const ENTRO = `coalesce((select string_agg(coalesce(r.costo_unitario::text, 'sin costo') || 'x' || r.cantidad, ',' order by r.costo_unitario, r.cantidad)
  from retail.despacho_recibidos r where r.despacho_id = :'d'), 'nada')`;
const EN_STOCK = `(select coalesce(sum(s.cantidad), 0) from retail.stock s where s.ubicacion_id = :'tru' and s.variante_id in (:'v1s', :'v1m', :'v2', :'v3', :'vb'))`;
const ESTADO = `(select estado from retail.despachos where id = :'d')`;
const PENDIENTES = `coalesce((select string_agg(x.tipo || ':' || x.cantidad || ':' || x.estado, ',' order by x.tipo) from retail.despacho_pendientes x where x.despacho_id = :'d'), '-')`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nset constraints all immediate;\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  if (obtenido === esperado) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

// M. LA MIGRACIÓN ----------------------------------------------------------------------------------------------------------
caso(
  "M1 la función que mira lo que falta corre como su dueña y no se llama desde la web",
  `select concat_ws(' / ', p.prosecdef, has_function_privilege('authenticated', p.oid, 'execute'), has_function_privilege('anon', p.oid, 'execute'))
     from pg_proc p where p.oid = 'retail.fn_recepcion_lo_que_falta(uuid,uuid,jsonb)'::regprocedure;`,
  "t / f / f",
);

// C. EL COSTO --------------------------------------------------------------------------------------------------------------
caso(
  "C1 llevar al stock sin costo no entra, dice qué prenda y no deja nada escrito",
  `${SIN_AVISO(5, SEP([["p1", 5]]))}
   ${LLEVA("t", "p1", [["v1s", 5]], null)}
   select concat_ws(' / ', :'contado', ${H("t")}, ${MSG("t")}, ${ENTRO}, ${EN_STOCK}, (select count(*) from retail.despacho_salidas s where s.despacho_id = :'d'));`,
  "OK / recepcion_falta_costo / Falta el costo de Chompa Alba. Sin costo no entra al stock. / nada / 0 / 0",
);
caso(
  "C2 a S/ 0, tampoco: ni diciendo que sí a la duda de costo",
  `${SIN_AVISO(5, SEP([["p1", 5]]))}
   ${LLEVA("t", "p1", [["v1s", 5]], 0, { confirma: true })}
   select concat_ws(' / ', ${H("t")}, ${ENTRO});`,
  "recepcion_falta_costo / nada",
);
caso(
  "C3 con su costo, entra",
  `${SIN_AVISO(5, SEP([["p1", 5]]))}
   ${LLEVA("t", "p1", [["v1s", 5]], 26)}
   select concat_ws(' / ', ${H("t")}, ${ENTRO}, ${EN_STOCK});`,
  "OK / 26.00x5 / 5",
);
caso(
  "C4 el que se anotó al crear la prenda alcanza: no se vuelve a pedir",
  `${SIN_AVISO(5, SEP([["p1", 5]]))}
   update retail.despacho_conteos set costos_prendas = jsonb_build_object(lower(:'p1'), 27) where despacho_id = :'d';
   ${LLEVA("t", "p1", [["v1s", 5]], null)}
   select concat_ws(' / ', ${H("t")}, ${ENTRO});`,
  "OK / 27.00x5",
);
caso(
  "C5 el de la orden de compra alcanza, al llevar y al cerrar",
  `${DE_COMPRAS}
   ${GUARDA_LINEA(6, SEP([["p1", 4], ["p2", [["v2", 2]]]]))}
   ${LLEVA("t", "p1", [["v1s", 4]], null, { linea: true })}
   ${CIERRA("c", [{}])}
   select concat_ws(' / ', :'abierto', :'c_linea', ${H("t")}, ${H("c")}, ${ENTRO}, ${ESTADO});`,
  "OK / OK / OK / OK / 30.00x2,30.00x4 / cerrado",
);
caso(
  "C6 cerrar sin el costo de varias prendas: el mensaje nombra una y cuenta las demás; el envío sigue abierto",
  `${SIN_AVISO(6, SEP([["p1", [["v1s", 2], ["v1m", 1]]], ["p2", [["v2", 2]]], ["p3", [["v3", 1]]]]))}
   ${CIERRA("tres", [{ extra: 1 }])}
   ${CIERRA("dos", [{ extra: 1, costos: [["p2", 20]] }])}
   ${CIERRA("una", [{ extra: 1, costos: [["p2", 20], ["p3", 18]] }])}
   select concat_ws(' / ', ${MSG("tres")}, ${MSG("dos")}, ${MSG("una")}, ${ENTRO}, ${ESTADO});`,
  "Falta el costo de Chompa Alba y de 2 prendas más. Sin costo no entra al stock. / " +
    "Falta el costo de Chompa Alba y de 1 prenda más. Sin costo no entra al stock. / " +
    "Falta el costo de Chompa Alba. Sin costo no entra al stock. / nada / abierto",
);
caso(
  "C7 una talla con costo y la otra sin él: frena hasta que las dos lo tengan",
  `${SIN_AVISO(3, SEP([["p1", [["v1s", 2], ["v1m", 1]]]]))}
   ${CIERRA("una", [{ extra: 1, costos: [["v1s", 24]] }])}
   ${CIERRA("dos", [{ extra: 1, costos: [["v1s", 24], ["v1m", 26]] }])}
   select concat_ws(' / ', ${H("una")}, ${H("dos")}, ${ENTRO}, ${ESTADO});`,
  "recepcion_falta_costo / OK / 24.00x2,26.00x1 / cerrado",
);

// D. PARA DESPUÉS ----------------------------------------------------------------------------------------------------------
caso(
  "D1 el envío se cierra con lo que falta detallar o crear, sin pedir su costo; al detallarlo, lo pide",
  `${SIN_AVISO(6, SEP([["p1", [["v1s", 1]]], ["p2", 2]], [[3, "Chompa con lazo"]]))}
   ${CIERRA("c", [{ extra: 1, costos: [["p1", 25]] }])}
   select ${PENDIENTES} as quedo \\gset
   ${RESUELVE("sin", 1, "detalle", SEP([["p2", [["v2", 2]]]]))}
   select ${PENDIENTES} as sigue \\gset
   ${RESUELVE("con", 1, "detalle", SEP([["p2", [["v2", 2]]]], [], { costos: COSTOS([["p2", 20]]) }))}
   select concat_ws(' / ', ${H("c")}, ${ESTADO}, :'quedo', ${H("sin")}, (:'sigue' = :'quedo'), ${H("con")}, ${ENTRO}, ${PENDIENTES});`,
  "OK / cerrado / crear:3:pendiente,detalle:2:pendiente / recepcion_falta_costo / t / OK / 20.00x2,25.00x1 / crear:3:pendiente,detalle:2:resuelto",
);

// R. EL REGALO -------------------------------------------------------------------------------------------------------------
caso(
  "R1 lo que llegó de regalo fuera de la guía entra a S/ 0 al cerrar",
  `${DE_COMPRAS}
   ${GUARDA_LINEA(6, SEP([["p1", [["v1s", 6]]]]))}
   ${GUARDA_EXTRA(2, SEP([["p2", [["v2", 2]]]]))}
   ${CIERRA("c", [{}, { extra: 1, causa: "regalo" }])}
   select concat_ws(' / ', :'c_extra', ${H("c")}, ${ENTRO});`,
  "OK / OK / 0.00x2,30.00x6",
);
caso(
  "R2 y también si sus tallas se detallan después del cierre (con el «sí» que manda la pantalla)",
  `${DE_COMPRAS}
   ${GUARDA_LINEA(6, SEP([["p1", [["v1s", 6]]]]))}
   ${GUARDA_EXTRA(2, SEP([["p2", 2]]))}
   ${CIERRA("c", [{}, { extra: 1, causa: "regalo" }])}
   ${RESUELVE("r", 1, "detalle", SEP([["p2", [["v2", 2]]]]), { confirma: true })}
   select concat_ws(' / ', ${H("c")}, ${H("r")}, ${ENTRO}, ${PENDIENTES});`,
  "OK / OK / 0.00x2,30.00x6 / detalle:2:resuelto",
);
caso(
  "R3 si no es regalo, detallarlo después pide su costo aunque la línea haya cerrado en S/ 0",
  `${DE_COMPRAS}
   ${GUARDA_LINEA(6, SEP([["p1", [["v1s", 6]]]]))}
   ${GUARDA_EXTRA(2, SEP([["p2", 2]]))}
   ${CIERRA("c", [{}, { extra: 1, causa: "cobra_aparte", costo: 0, confirma: true }])}
   ${RESUELVE("r", 1, "detalle", SEP([["p2", [["v2", 2]]]]), { confirma: true })}
   select concat_ws(' / ', ${H("c")}, ${H("r")}, ${ENTRO});`,
  "OK / recepcion_falta_costo / 30.00x6",
);
caso(
  "R4 un regalo en una línea no exime a la otra",
  `${DE_COMPRAS}
   ${GUARDA_LINEA(6, SEP([["p1", [["v1s", 6]]]]))}
   ${GUARDA_EXTRA(2, SEP([["p2", [["v2", 2]]]]))}
   ${SOY_RECIBE}
   select pg_temp.h(pg_temp.guarda(:'d', null, 1, ${SEP([["pb", [["vb", 1]]]])}, :'cat_b', :'marca')) as c_otra \\gset
   ${CIERRA("c", [{}, { extra: 1, causa: "regalo" }, { extra: 2, causa: "cobra_aparte", costo: 0, confirma: true }])}
   select concat_ws(' / ', :'c_otra', ${H("c")}, ${MSG("c")}, ${ENTRO});`,
  "OK / recepcion_falta_costo / Falta el costo de Bolsa de Regalo. Sin costo no entra al stock. / nada",
);

// P. EL PRECIO DE VENTA ----------------------------------------------------------------------------------------------------
caso(
  "P1 con el precio de venta en S/ 0 no entra; con precio, sí",
  `update retail.variantes set precio = 0 where id = :'v2';
   ${SIN_AVISO(2, SEP([["p2", 2]]))}
   ${LLEVA("sin", "p2", [["v2", 2]], 20)}
   select ${ENTRO} as nada \\gset
   update retail.variantes set precio = 69.90 where id = :'v2';
   ${LLEVA("con", "p2", [["v2", 2]], 20)}
   select concat_ws(' / ', ${H("sin")}, ${MSG("sin")}, :'nada', ${H("con")}, ${ENTRO});`,
  "recepcion_falta_precio / Falta el precio de venta de Chompa Brisa. Sin precio no entra al stock. / nada / OK / 20.00x2",
);
caso(
  "P2 cuenta el precio de esa tienda: en S/ 0 en su ficha y con precio en Trujillo, entra",
  `update retail.variantes set precio = 0 where id = :'v2';
   set local session_replication_role = replica;
   insert into retail.precios_sede_prenda (producto_id, ubicacion_id, precio, motivo) values (:'p2', :'tru', 65, 'Precio de prueba');
   set local session_replication_role = origin;
   ${SIN_AVISO(2, SEP([["p2", 2]]))}
   ${LLEVA("t", "p2", [["v2", 2]], 20)}
   select concat_ws(' / ', ${H("t")}, ${ENTRO});`,
  "OK / 20.00x2",
);
caso(
  "P3 una bolsa se vende a S/ 0: no pide precio, pero sí su costo",
  `${SIN_AVISO(4, SEP([["pb", 4]]), "cat_b")}
   ${LLEVA("sin", "pb", [["vb", 4]], null)}
   ${LLEVA("con", "pb", [["vb", 4]], 1)}
   select concat_ws(' / ', :'contado', ${H("sin")}, ${H("con")}, ${ENTRO});`,
  "OK / recepcion_falta_costo / OK / 1.00x4",
);
caso(
  "P4 si faltan los dos, primero dice el costo, como la pantalla",
  `update retail.variantes set precio = 0 where id = :'v2';
   ${SIN_AVISO(2, SEP([["p2", 2]]))}
   ${LLEVA("t", "p2", [["v2", 2]], null)}
   select ${H("t")};`,
  "recepcion_falta_costo",
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
