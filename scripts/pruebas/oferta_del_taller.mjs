#!/usr/bin/env node
/**
 * Prueba de ADR-0738, corte 7a — el Taller ofrece y la sede pide (`20261208175000_oferta_del_taller_a_las_sedes.sql`).
 *
 * EL PROBLEMA. El reparto lo decide el Taller y el Taller cobra cuando la sede recibe: sin un pedido de la sede podría fabricarse ingreso
 * mandando prendas. Felipe (2026-12-08): el sistema propone, la sede confirma. Lo que la sede pide es un pedido de siempre («Pedir a otra
 * sede»), con el Taller como origen.
 *
 * QUÉ CUBRE
 *   M  la migración se pega dos veces; la cuenta llama las cuatro funciones y no toca las tablas.
 *   O  ofrecer: crea una oferta por tienda; nunca más de lo libre (stock menos lo ya pedido y lo ofrecido a otras tiendas sin responder);
 *      ofrecer otra vez a una tienda retira su oferta anterior; un reintento con el mismo token no ofrece dos veces.
 *   R  responder: pedir crea el pedido de siempre (origen el Taller, estado «pedido»); «No, gracias» no crea nada; no se pide más de lo
 *      ofrecido; una oferta respondida no se responde otra vez (el reintento con su token devuelve lo mismo).
 *   P  permisos: solo quien opera el Taller ofrece; solo la tienda ofrecida ve y responde.
 *   E  estados imposibles en las tablas.
 *   D  el pedido entre sedes: una tienda pide al Taller; el Taller no le pide a una tienda.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK, con la migración pegada otra vez al empezar. Stock del Taller cargado como carga inicial.
 *
 * USO
 *   pnpm pruebas:oferta-del-taller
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
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261208175000_oferta_del_taller_a_las_sedes.sql"), "utf8").replace(/^set lock_timeout.*$/gm, "");

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora de Trujillo (seed)

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const COMO = (auth) => `reset role;
set local request.jwt.claim.sub = '${auth}';
set local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';
select set_config('request.headers', '{}', true) \\g /dev/null
set local role authenticated;
`;
const COMO_POSTGRES = "reset role;\n";

const PRELUDIO = `
begin;
set client_min_messages = warning;
${MIGRACION}
reset search_path;
-- OK, o el hint del error (o su código y su mensaje si no trae hint).
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_msg text;
begin
  execute p_sql;
  return 'OK';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint, v_msg = message_text;
  return coalesce(nullif(v_hint, ''), v_estado);
end;
$f$;
grant execute on function pg_temp.intento(text) to authenticated;
-- Lo que devuelve una función que responde jsonb, o {"error": hint}.
create function pg_temp.j(p_sql text) returns jsonb language plpgsql as $f$
declare v jsonb; v_estado text; v_hint text;
begin
  execute p_sql into v;
  return v;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint;
  return jsonb_build_object('error', coalesce(nullif(v_hint, ''), v_estado));
end;
$f$;
grant execute on function pg_temp.j(text) to authenticated;
create function pg_temp.cargar(p_var uuid, p_ubic uuid, p_cant int) returns void language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
    values (p_var, p_ubic, retail.fn_sububicacion_por_defecto(p_ubic, 'entrada'), 'entrada', p_cant, 'carga_inicial') returning id into v_mov;
  perform retail.fn_aplicar_movimiento(v_mov);
end $f$;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz, fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u, 'Almacén de tienda', 'almacen_tienda' from unnest(array[:'tru', :'lim']::uuid[]) u
   where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = u and s.tipo = 'almacen_tienda');
-- Un modelo propio de la prueba, con dos tallas: el seed ya tiene stock del Taller en todos los suyos.
select c.id as cat from retail.categorias c
 where c.activo and (select count(*) from retail.categoria_tallas ct join retail.tallas t on t.id = ct.talla_id and t.activo where ct.categoria_id = c.id) >= 2
 order by c.nombre limit 1 \\gset
insert into retail.productos (categoria_id, referencia) values (:'cat', 'ZZ Blusa de la oferta') returning id as prod \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo)
  select :'prod', t.id, (select codigo from retail.colores where activo order by codigo limit 1), 89, 30
    from retail.categoria_tallas ct join retail.tallas t on t.id = ct.talla_id and t.activo
   where ct.categoria_id = :'cat' order by t.id limit 2;
select v.id as v1 from retail.variantes v where v.producto_id = :'prod' order by v.talla_id limit 1 \\gset
select v.id as v2 from retail.variantes v where v.producto_id = :'prod' order by v.talla_id offset 1 limit 1 \\gset
select v.id as ajena from retail.variantes v where v.producto_id <> :'prod' and v.activo order by v.id limit 1 \\gset
select pg_temp.cargar(:'v1', :'taller', 10), pg_temp.cargar(:'v2', :'taller', 4) \\g /dev/null
-- Con su precio del Taller (actividad 1): sin él, no se ofrece (el caso O6 lo quita).
insert into retail.precios_taller (producto_id, ubicacion_id, precio, fijado_por)
  values (:'prod', :'taller', 45, (select id from public.personas where auth_user_id = '${FELIPE}'));
`;

// Las ofertas, como las manda la pantalla: [[sede, [[variante, cantidad], …]], …].
const OFERTAS = (...ofertas) =>
  `jsonb_build_array(${ofertas
    .map(([sede, lineas]) => `jsonb_build_object('sede_id', :'${sede}', 'lineas', jsonb_build_array(${lineas.map(([v, n]) => `jsonb_build_object('variante_id', :'${v}', 'cantidad', ${n})`).join(", ")}))`)
    .join(", ")})`;
const OFRECER = (ofertas, token = "null") =>
  `pg_temp.j(format('select retail.ofrecer_a_las_sedes(%L, %L, %L::jsonb, %s)', :'taller', :'prod', ${ofertas}, ${token === "null" ? "'null'" : `quote_literal(${token})`}))`;
const LINEAS = (...lineas) => `jsonb_build_array(${lineas.map(([v, n]) => `jsonb_build_object('variante_id', :'${v}', 'cantidad', ${n})`).join(", ")})`;
const RESPONDER = (oferta, lineas, token = "null") =>
  `pg_temp.j(format('select retail.responder_oferta_taller(%L, %L::jsonb, %s)', ${oferta}, ${lineas}, ${token === "null" ? "'null'" : `quote_literal(${token})`}))`;

const OFERTA_DE = (sede) => `(select o.id from retail.ofertas_taller o where o.sede_id = :'${sede}' and o.producto_id = :'prod' and o.estado = 'ofrecida')`;
const ID_OFERTA = (sede) => `${COMO_POSTGRES}select ${OFERTA_DE(sede)} as of_${sede} \\gset\n`;
const ESTADOS = `(select string_agg(u.nombre || ':' || o.estado, ',' order by u.nombre, o.cerrada_en nulls last) from retail.ofertas_taller o join retail.ubicaciones u on u.id = o.sede_id where o.producto_id = :'prod')`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  if (!r.ok && process.env.DETALLE) console.log(r.mensaje);
  if (obtenido === esperado) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

// M. LA MIGRACIÓN ----------------------------------------------------------------------------------------------------------
caso(
  "M1 se pega dos veces; la cuenta llama las cuatro funciones y no lee ni escribe las tablas",
  `${COMO_POSTGRES}${MIGRACION}
   select concat_ws(',',
     has_function_privilege('authenticated', 'retail.fn_reparto_del_taller(uuid,uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.ofrecer_a_las_sedes(uuid,uuid,jsonb,uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_ofertas_taller_de_la_sede(uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.responder_oferta_taller(uuid,jsonb,uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_taller_libre_para_ofrecer(uuid,uuid,uuid[])', 'execute'),
     has_table_privilege('authenticated', 'retail.ofertas_taller', 'select'),
     has_table_privilege('authenticated', 'retail.oferta_taller_lineas', 'insert'));`,
  "t,t,t,t,f,f,f"
);

// O. OFRECER ---------------------------------------------------------------------------------------------------------------
caso(
  "O1 el Taller ofrece a dos tiendas: una oferta por tienda, con sus líneas, sin responder",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 6], ["v2", 2]]], ["lim", [["v1", 3]]]))} as r \\gset
   ${COMO_POSTGRES}
   select concat_ws('|', jsonb_array_length(:'r'::jsonb), ${ESTADOS},
     (select sum(l.propuesta) from retail.oferta_taller_lineas l join retail.ofertas_taller o on o.id = l.oferta_id where o.producto_id = :'prod'));`,
  "2|Tienda Lima:ofrecida,Tienda Trujillo:ofrecida|11"
);

caso(
  "O2 nunca más de lo libre: ni a una tienda ni sumando las dos",
  `${COMO(FELIPE)}
   select concat_ws('|',
     ${OFRECER(OFERTAS(["tru", [["v1", 11]]]))} ->> 'error',
     ${OFRECER(OFERTAS(["tru", [["v1", 6]]], ["lim", [["v1", 5]]]))} ->> 'error',
     coalesce(${OFRECER(OFERTAS(["tru", [["v1", 6]]], ["lim", [["v1", 4]]]))} ->> 'error', 'ok'));`,
  "oferta_mas_de_lo_libre|oferta_mas_de_lo_libre|ok"
);

caso(
  "O3 ofrecer otra vez a una tienda retira su oferta anterior (y lo libre ya no la cuenta)",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 6]]]))} \\g /dev/null
   select coalesce(${OFRECER(OFERTAS(["tru", [["v1", 10]]]))} ->> 'error', 'ok') as r \\gset
   ${COMO_POSTGRES}
   select concat_ws('|', :'r', ${ESTADOS});`,
  "ok|Tienda Trujillo:retirada,Tienda Trujillo:ofrecida"
);

caso(
  "O4 lo ofrecido a otra tienda sin responder cuenta; lo que esa tienda ya pidió, también",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["lim", [["v1", 5]]]))} \\g /dev/null
   select ${OFRECER(OFERTAS(["tru", [["v1", 6]]]))} ->> 'error' as con_oferta \\gset
   ${ID_OFERTA("lim")}${COMO(FELIPE)}
   select ${RESPONDER(":'of_lim'", LINEAS(["v1", 5]))} \\g /dev/null
   select ${OFRECER(OFERTAS(["tru", [["v1", 6]]]))} ->> 'error' as con_pedido \\gset
   select coalesce(${OFRECER(OFERTAS(["tru", [["v1", 5]]]))} ->> 'error', 'ok') as justo \\gset
   select concat_ws('|', :'con_oferta', :'con_pedido', :'justo');`,
  "oferta_mas_de_lo_libre|oferta_mas_de_lo_libre|ok"
);

caso(
  "O5 un reintento con el mismo token no ofrece dos veces",
  `${COMO(FELIPE)}
   select gen_random_uuid() as tok \\gset
   select ${OFRECER(OFERTAS(["tru", [["v1", 3]]]), ":'tok'")} \\g /dev/null
   select ${OFRECER(OFERTAS(["tru", [["v1", 3]]]), ":'tok'")} as r2 \\gset
   ${COMO_POSTGRES}
   select concat_ws('|', jsonb_array_length(:'r2'::jsonb), ${ESTADOS});`,
  "1|Tienda Trujillo:ofrecida"
);

caso(
  "O6 sin precio del Taller no se ofrece: el modelo no podría salir",
  `${COMO_POSTGRES}
   alter table retail.precios_taller disable trigger user;
   delete from retail.precios_taller where producto_id = :'prod';
   alter table retail.precios_taller enable trigger user;
   ${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 1]]]))} ->> 'error';`,
  "oferta_sin_precio"
);

// R. RESPONDER -------------------------------------------------------------------------------------------------------------
caso(
  "R1 la tienda pide menos de lo ofrecido: nace un pedido de siempre, del Taller, con lo pedido",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 6], ["v2", 2]]]))} \\g /dev/null
   ${ID_OFERTA("tru")}${COMO(MICAELA)}
   select ${RESPONDER(":'of_tru'", LINEAS(["v1", 4], ["v2", 0]))} as r \\gset
   ${COMO_POSTGRES}
   select concat_ws('|', :'r'::jsonb ->> 'estado',
     (select string_agg(sp.estado || ':' || sp.cantidad, ',') from retail.separacion_pedidos sp
       where sp.grupo_id = (:'r'::jsonb ->> 'grupo_id')::uuid and sp.ubicacion_origen_id = :'taller' and sp.ubicacion_id = :'tru'),
     (select string_agg(coalesce(l.pedida::text, '-'), ',' order by l.propuesta desc) from retail.oferta_taller_lineas l join retail.ofertas_taller o on o.id = l.oferta_id
       where o.producto_id = :'prod'));`,
  "pedida|pedido:4|4,0"
);

caso(
  "R2 «No, gracias»: todo en cero cierra la oferta sin pedido",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 6]]]))} \\g /dev/null
   ${ID_OFERTA("tru")}${COMO(MICAELA)}
   select ${RESPONDER(":'of_tru'", LINEAS(["v1", 0]))} as r \\gset
   ${COMO_POSTGRES}
   select concat_ws('|', :'r'::jsonb ->> 'estado', (select count(*) from retail.separacion_pedidos sp where sp.ubicacion_origen_id = :'taller'));`,
  "declinada|0"
);

caso(
  "R3 no se pide más de lo ofrecido, ni una talla que no se ofreció",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 6]]]))} \\g /dev/null
   ${ID_OFERTA("tru")}${COMO(MICAELA)}
   select concat_ws('|', ${RESPONDER(":'of_tru'", LINEAS(["v1", 7]))} ->> 'error', ${RESPONDER(":'of_tru'", LINEAS(["v2", 1]))} ->> 'error');`,
  "oferta_pide_de_mas|oferta_lineas_invalidas"
);

caso(
  "R4 una oferta respondida no se responde otra vez; el reintento con su token devuelve lo mismo",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 6]]]))} \\g /dev/null
   ${COMO_POSTGRES}
   select ${OFERTA_DE("tru")} as oferta \\gset
   ${COMO(MICAELA)}
   select gen_random_uuid() as tok \\gset
   select ${RESPONDER(":'oferta'", LINEAS(["v1", 2]), ":'tok'")} as r1 \\gset
   select ${RESPONDER(":'oferta'", LINEAS(["v1", 2]), ":'tok'")} as r2 \\gset
   select concat_ws('|', (:'r1'::jsonb ->> 'grupo_id') = (:'r2'::jsonb ->> 'grupo_id'), ${RESPONDER(":'oferta'", LINEAS(["v1", 1]))} ->> 'error');`,
  "t|oferta_ya_respondida"
);

// P. PERMISOS --------------------------------------------------------------------------------------------------------------
caso(
  "P1 la colaboradora de una tienda no ofrece; ve lo que se le ofrece a su tienda y no lo de otra",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 2]]], ["lim", [["v1", 2]]]))} \\g /dev/null
   ${ID_OFERTA("lim")}${COMO(MICAELA)}
   select concat_ws('|',
     ${OFRECER(OFERTAS(["tru", [["v1", 1]]]))} ->> 'error',
     jsonb_array_length(retail.fn_ofertas_taller_de_la_sede(:'tru')),
     pg_temp.intento(format('select retail.fn_ofertas_taller_de_la_sede(%L)', :'lim')),
     ${RESPONDER(":'of_lim'", LINEAS(["v1", 1]))} ->> 'error',
     pg_temp.intento(format('select retail.fn_reparto_del_taller(%L, %L)', :'taller', :'prod')));`,
  "reparto_sin_permiso|1|oferta_sin_permiso|oferta_sin_permiso|reparto_sin_permiso"
);

// L. LA LECTURA DEL TALLER -------------------------------------------------------------------------------------------------
caso(
  "L1 el reparto del Taller dice lo libre (sin lo ya pedido) y la última oferta de cada tienda",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 4]]]))} \\g /dev/null
   ${ID_OFERTA("tru")}${COMO(FELIPE)}
   select ${RESPONDER(":'of_tru'", LINEAS(["v1", 3]))} \\g /dev/null
   select retail.fn_reparto_del_taller(:'taller', :'prod') as r \\gset
   select concat_ws('|',
     (select (x ->> 'libre') || '/' || (x ->> 'disponible') from jsonb_array_elements(:'r'::jsonb -> 'variantes') x where x ->> 'variante_id' = :'v1'),
     (select (x -> 'oferta' ->> 'estado') || ':' || (x -> 'oferta' ->> 'pedida') from jsonb_array_elements(:'r'::jsonb -> 'sedes') x where x ->> 'sede_id' = :'tru'),
     (select count(*) from jsonb_array_elements(:'r'::jsonb -> 'sedes') x where x ->> 'vendidas' is not null) >= 2);`,
  "7/10|pedida:3|t"
);

// E. ESTADOS IMPOSIBLES ----------------------------------------------------------------------------------------------------
caso(
  "E1 la base no deja: ofrecer desde una tienda, a un taller, una línea de otro modelo, dos ofertas vivas, pedir de más",
  `${COMO_POSTGRES}
   select id as felipe from public.personas where auth_user_id = '${FELIPE}' \\gset
   insert into retail.ofertas_taller (taller_id, sede_id, producto_id, ofrecida_por) values (:'taller', :'tru', :'prod', :'felipe') returning id as o1 \\gset
   insert into retail.oferta_taller_lineas (oferta_id, variante_id, propuesta) values (:'o1', :'v1', 2);
   select concat_ws('|',
     pg_temp.intento(format('insert into retail.ofertas_taller (taller_id, sede_id, producto_id, ofrecida_por) values (%L, %L, %L, %L)', :'tru', :'lim', :'prod', :'felipe')),
     pg_temp.intento(format('insert into retail.ofertas_taller (taller_id, sede_id, producto_id, ofrecida_por) values (%L, %L, %L, %L)', :'taller', :'taller', :'prod', :'felipe')),
     pg_temp.intento(format('insert into retail.oferta_taller_lineas (oferta_id, variante_id, propuesta) values (%L, %L, 1)', :'o1', :'ajena')),
     pg_temp.intento(format('insert into retail.ofertas_taller (taller_id, sede_id, producto_id, ofrecida_por) values (%L, %L, %L, %L)', :'taller', :'tru', :'prod', :'felipe')),
     pg_temp.intento(format('update retail.oferta_taller_lineas set pedida = 3 where oferta_id = %L', :'o1')),
     pg_temp.intento(format('update retail.ofertas_taller set estado = %L where id = %L', 'pedida', :'o1')));`,
  "oferta_no_es_del_taller|oferta_no_es_a_una_tienda|oferta_linea_de_otro_modelo|23505|23514|23514"
);

// D. EL PEDIDO ENTRE SEDES -------------------------------------------------------------------------------------------------
caso(
  "D1 una tienda pide al Taller sin oferta: es un pedido válido",
  `${COMO(MICAELA)}
   select pg_temp.intento(format('select retail.pedir_a_otra_sede(%L, %L, %L::jsonb)', :'tru', :'taller', ${LINEAS(["v1", 1])}));`,
  "OK"
);

caso(
  "D2 el Taller no le pide a una tienda (el destino es siempre una tienda)",
  `${COMO(FELIPE)}
   select pg_temp.intento(format('select retail.pedir_a_otra_sede(%L, %L, %L::jsonb)', :'taller', :'tru', ${LINEAS(["v1", 1])}));`,
  "P0001"
);

// F. LA FUSIÓN DE PRODUCTOS -----------------------------------------------------------------------------------------------
caso(
  "F1 una oferta sin responder frena fusionar su modelo en otro (no al revés); respondida, ya no",
  `${COMO(FELIPE)}
   select ${OFRECER(OFERTAS(["tru", [["v1", 2]]]))} \\g /dev/null
   ${ID_OFERTA("tru")}
   insert into retail.productos (categoria_id, referencia) values (:'cat', 'ZZ Blusa que queda') returning id as otro \\gset
   select (retail.fn_fusion_productos_plan(:'otro', array[:'prod']::uuid[], '{}'::jsonb) -> 'bloqueos') @> '[{"codigo": "oferta_del_taller"}]' as frena_duplicado,
          (retail.fn_fusion_productos_plan(:'prod', array[:'otro']::uuid[], '{}'::jsonb) -> 'bloqueos') @> '[{"codigo": "oferta_del_taller"}]' as frena_queda \\gset
   ${COMO(MICAELA)}
   select ${RESPONDER(":'of_tru'", LINEAS(["v1", 0]))} \\g /dev/null
   ${COMO_POSTGRES}
   select concat_ws(',', :'frena_duplicado', :'frena_queda',
     (retail.fn_fusion_productos_plan(:'otro', array[:'prod']::uuid[], '{}'::jsonb) -> 'bloqueos') @> '[{"codigo": "oferta_del_taller"}]');`,
  "t,f,f"
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
