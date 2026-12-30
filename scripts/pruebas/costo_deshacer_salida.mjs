#!/usr/bin/env node
/**
 * Pruebas de «deshacer una tanda devuelve el costo y deja su fila en el libro» (ADR-0735) — migración
 * `20261204205000_deshacer_una_tanda_devuelve_el_costo.sql`. CAYLA V2.
 *
 * LO QUE VIGILA. Una tanda de «Llevar al stock» con costo promedia en `variantes.costo` y escribe su fila en `costo_historial` (ADR-0067).
 * Deshacerla (`corregir_salida`) tiene que devolver el costo POR EL LIBRO: una fila `reversion` que apunta a la entrada, igual que deshacer el
 * cierre de una orden del Taller (ADR-0614). Antes devolvía el número con un `update` propio y el libro seguía diciendo el promedio con la tanda:
 * `variantes.costo` y el libro (lo que lee el Balance y «corregir la última compra») quedaban contando cosas distintas.
 *
 * EL EJEMPLO. 10 prendas a S/ 20 (primera tanda) y 10 a S/ 30 (segunda): el costo queda en S/ 25. Deshacer la segunda lo devuelve a S/ 20,
 * con una fila de reversión; deshacer la primera después lo devuelve a lo que decía la ficha (S/ 25) — porque la primera partió de ese costo.
 *
 * CON LOS DOS COSTOS (ADR-0734). Lo que está en el Taller vale lo que le costaron sus órdenes y lo que está en una tienda, su costo de tienda.
 * La regla de los dos costos entra a la misma puerta con `20261207234000_dos_costos_al_deshacer_una_entrada.sql`: deshacer una tanda que entró al
 * Taller devuelve el costo del Taller, y una que entró a una tienda, el de tienda, contando solo lo que hay fuera de los talleres. Por eso esta prueba
 * carga las DOS migraciones, en el orden en que quedan en producción (primero la de ADR-0735, después la de los dos costos): mide la puerta vigente.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; las migraciones se cargan antes de cada caso).
 *   M  las migraciones se vuelven a cargar sin error y sus permisos: las dos funciones internas no las llama la cuenta; `corregir_salida` sí. La
 *      puerta que queda es la de los dos costos.
 *   T  el camino feliz: costo, stock, la fila de reversión entera, la cadena del libro y lo que lee la pestaña «Costo». Quien deshace es quien solo recibe.
 *   B  el Balance: la salida de la corrección se valúa al costo con que entró, y el par entrada + corrección no deja nada sin explicar.
 *   R  los rechazos, sin dejar NADA escrito: otra tanda encima (mezclado), un costo movido por fuera (desalineado), una compra que entró después.
 *   S  lo que no cambia: una tanda sin costo se deshace sin tocar el libro; una con dos tallas escribe una fila por talla.
 *   D  los dos costos: una tanda que entró al Taller vuelve al costo del Taller sin mover el de tienda; una que entró a la tienda, con prendas en el
 *      Taller sin costo propio, no mueve lo que vale el Taller y el Balance no ve nada sin explicar.
 *
 * USO
 *   node scripts/pruebas/costo_deshacer_salida.mjs                            → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/costo_deshacer_salida.mjs --contenedor supabase_db_x → contra otro stack
 *   node scripts/pruebas/costo_deshacer_salida.mjs --base otra                → contra otra base del mismo contenedor
 *   node scripts/pruebas/costo_deshacer_salida.mjs --sin-migracion            → sin cargar las migraciones: mide lo que la base ya tiene (en una
 *                                                                               base sin ellas tiene que FALLAR: el defecto de antes)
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
// En el orden de producción: la puerta de ADR-0735 y, encima, la regla de los dos costos (ADR-0734), que es la que queda.
const MIGRACIONES = ["20261204205000_deshacer_una_tanda_devuelve_el_costo.sql", "20261207234000_dos_costos_al_deshacer_una_entrada.sql"];
const MIGRACION = SIN_MIGRACION
  ? ""
  : MIGRACIONES.map((m) => sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", m), "utf8"))).join("\n");

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed): ve el dinero de Compras
const MICAELA = "22222222-2222-4222-8222-000000000003"; // con un rol de prueba que solo ve «Recibir»: no ve el dinero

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
const SOY_FELIPE = SOY_FELIPE_EN("tru");
const SOY_MICAELA = `${como(MICAELA)}${encabezados("micaela_p")}`;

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
${atrapa("corrige_salida", "p_id uuid, p_motivo text, p_token uuid", "retail.corregir_salida(p_id, p_motivo, p_token)")}

-- Datos propios de la prueba, creados como Felipe (líder): la prenda de catálogo nace aprobada.
select set_config('request.jwt.claim.sub', '${FELIPE}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Costo Tanda') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Costo Tanda') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Chompas Costo Tanda', 'accesorios') returning id as cat \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
select id as t_m from retail.tallas where valor = 'M' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'t_s'), (:'cat', :'t_m');
select codigo as c1 from retail.colores where activo order by orden, codigo limit 1 \\gset
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
select id as tru, sede_dynamic_id as sede_tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
-- Como en producción: el responsable obligatorio encendido; Micaela marcó su entrada en Trujillo.
insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
  on conflict (id) do update set exige_responsable = true;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  values (:'micaela_p', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
-- Una prenda del catálogo con dos tallas. Su costo de ficha (S/ 25) es lo que había ANTES de la primera compra.
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Costo Tanda', :'marca', :'prov')
  returning id as prod_p \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_p', :'t_s', :'c1', 79.90, 25)
  returning id as pv_s \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod_p', :'t_m', :'c1', 79.90, 25)
  returning id as pv_m \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null

-- Micaela con un rol de prueba que ve SOLO «Recibir»: puede deshacer una tanda, pero no ve el dinero de Compras. Se va con el ROLLBACK.
reset role;
insert into retail.roles (nombre) values ('ZZ Prueba tanda ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';

-- Micaela abre un envío sin aviso en Trujillo y cuenta 30 de la prenda (para varias tandas). Lo demás lo hace cada caso.
${SOY_MICAELA}
select pg_temp.sinaviso(:'tru', :'prov', 'G-77', null, gen_random_uuid()) as sa \\gset
select (:'sa'::jsonb ->> 'despacho_id') as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', null, 30, ${J({ prendas: A(J({ producto_id: ":'prod_p'", cantidad: 30 })), nuevas: A() })}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado \\gset
reset role;
select k.extra_posicion as extra from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
`;

// Una tanda que lleva Felipe (que ve el dinero): su resultado queda en :<nombre>. El costo se confirma junto con el monto (ADR-0668).
// Por defecto, del envío de Trujillo; `TANDA_EN` la lleva de otro envío (el del Taller) en su sede.
const TANDA_EN = (envio, extra, sede, nombre, variantes, costo) => `
reset role;
select k.version as ver from retail.despacho_conteos k where k.despacho_id = :'${envio}' \\gset
${SOY_FELIPE_EN(sede)}
select pg_temp.lleva(:'${envio}', null, :${extra}, :ver, :'prod_p', ${A(...variantes)}, ${costo === null ? "null::numeric" : costo}, ${costo !== null}, gen_random_uuid()) as ${nombre} \\gset
`;
// Una tanda de antes de 20261229232000, cuando la prenda todavía podía entrar sin costo: en producción hay, y deshacerlas tiene que seguir
// funcionando. Apaga el candado solo dentro de la transacción del caso.
const COMO_ANTES = `
reset role;
create or replace function retail.fn_recepcion_lo_que_falta(p_despacho_id uuid, p_ubicacion_id uuid, p_unidades jsonb)
returns table (falta text, prenda text, prendas integer) language sql as $f$ select null::text, null::text, 0 where false $f$;
`;
const TANDA = (nombre, variantes, costo) => TANDA_EN("d", "extra", "tru", nombre, variantes, costo);
// Un envío sin aviso que llega al Taller y se cuenta (Felipe, líder, opera cualquier sede): queda en :dt, con su posición en :extra_t.
const ENVIO_AL_TALLER = (cantidad) => `
${SOY_FELIPE_EN("taller")}
select pg_temp.sinaviso(:'taller', :'prov', 'G-78', null, gen_random_uuid()) as sat \\gset
select (:'sat'::jsonb ->> 'despacho_id') as dt \\gset
select pg_temp.h(pg_temp.guarda(:'dt', null, ${cantidad}, ${J({ prendas: A(J({ producto_id: ":'prod_p'", cantidad })), nuevas: A() })}, null::int, null::int, null::uuid, :'cat', :'marca')) as contado_t \\gset
reset role;
select k.extra_posicion as extra_t from retail.despacho_conteos k where k.despacho_id = :'dt' \\gset
`;
const SALIDA = (nombre) => `(:'${nombre}'::jsonb ->> 'salida_id')::uuid`;
// Las filas de lo recibido de una tanda, y de ellas la ENTRADA de una talla: el movimiento que mueve el costo en el libro.
// Se lee ANTES de deshacerla: deshacer una tanda borra esas filas.
const RECIBIDOS = (nombre) => `(select unnest(s.recibidos) from retail.despacho_salidas s where s.id = ${SALIDA(nombre)})`;
const ENTRADA = (nombre, v = "pv_s") =>
  `(select r.movimiento_id from retail.despacho_recibidos r where r.id in ${RECIBIDOS(nombre)} and r.variante_id = :'${v}')`;
// psql imprime un booleano como t/f: aquí se dice con palabras.
const SN = (e) => `((${e})::text)`;
// Deshace la tanda como quien recibe (sin ver el dinero): su resultado queda en :<como>.
const DESHACE = (como_, nombre, token = "gen_random_uuid()") => `
${SOY_MICAELA}
select pg_temp.corrige_salida(${SALIDA(nombre)}, 'Era otra talla', ${token}) as ${como_} \\gset
reset role;
`;
// Deshace una tanda del Taller (Micaela es de Trujillo y no opera el Taller: lo hace Felipe).
const DESHACE_EN_EL_TALLER = (como_, nombre) => `
${SOY_FELIPE_EN("taller")}
select pg_temp.corrige_salida(${SALIDA(nombre)}, 'Era otra talla', gen_random_uuid()) as ${como_} \\gset
reset role;
`;

const COSTO = (v = "pv_s") => `(select costo from retail.variantes where id = :'${v}')`;
const EN_ALMACEN = (v = "pv_s") => `(select coalesce(sum(s.cantidad), 0) from retail.stock s where s.variante_id = :'${v}' and s.ubicacion_id = :'tru')`;
const FILAS = (v = "pv_s") => `(select count(*) from retail.costo_historial where variante_id = :'${v}')`;
const REVERSIONES = (v = "pv_s") => `(select count(*) from retail.costo_historial where variante_id = :'${v}' and origen = 'reversion')`;
// La cadena del libro: el costo con que cada fila dice quedar es el costo con que empieza la siguiente.
const CADENA_ROTA = (v = "pv_s") => `(select count(*) from (select h.costo_anterior, lag(h.costo_resultante) over (order by h.orden) as antes
   from retail.costo_historial h where h.variante_id = :'${v}') x where x.antes is not null and x.antes is distinct from x.costo_anterior)`;
// El invariante que ADR-0067 promete: el costo de la prenda es lo que dice la última fila del libro.
const COSTO_ES_EL_DEL_LIBRO = (v = "pv_s") =>
  SN(`select ${COSTO(v)} is not distinct from (select h.costo_resultante from retail.costo_historial h where h.variante_id = :'${v}' order by h.orden desc limit 1)`);
const EN_ESTADO = (v = "pv_s") => `${COSTO(v)} || ':' || ${EN_ALMACEN(v)} || ':' || ${FILAS(v)}`;
// El Taller (ADR-0734): su costo de hoy, su stock y las reversiones de su libro.
const COSTO_TALLER = (v = "pv_s") => `(select retail.fn_costo_taller(:'${v}', :'taller'))`;
const EN_TALLER = (v = "pv_s") => `(select coalesce(sum(s.cantidad), 0) from retail.stock s where s.variante_id = :'${v}' and s.ubicacion_id = :'taller')`;
const REVERSIONES_TALLER = (v = "pv_s") =>
  `(select count(*) from retail.costo_taller_historial where variante_id = :'${v}' and ubicacion_id = :'taller' and origen = 'reversion')`;
// Las causas de hoy de la mercadería en el Balance, sumadas (como B1): el par tanda + corrección tiene que anularse.
const CAUSAS_DE_HOY = `(select coalesce(sum(monto), 0) from retail.fn_bal_causas_mercaderia(retail.fn_hoy_lima(), retail.fn_hoy_lima()))`;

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
  "M1 las migraciones se vuelven a cargar sin error; las funciones internas no las llama la cuenta y corregir_salida sí, y la puerta que queda es la de los dos costos",
  `${MIGRACION}
   set local search_path = retail, public, extensions;
   select concat_ws(' / ',
     has_function_privilege('authenticated', 'retail.fn_revertir_costo_de_entrada(uuid,integer,uuid,uuid)', 'execute')::text,
     coalesce(has_function_privilege('authenticated', to_regprocedure('retail.fn_devolver_costo_de_tanda(uuid,uuid,integer,uuid)'), 'execute')::text, 'sin_funcion'),
     has_function_privilege('authenticated', 'retail.corregir_salida(uuid,text,uuid)', 'execute')::text,
     (select p.prosecdef from pg_proc p where p.oid = 'retail.corregir_salida(uuid,text,uuid)'::regprocedure)::text,
     (position('fn_devolver_costo_de_tanda' in pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure)) > 0)::text,
     (position('set costo' in pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure)) > 0)::text,
     (position('for no key update' in pg_get_functiondef('retail.fn_revertir_costo_de_entrada(uuid,integer,uuid,uuid)'::regprocedure)) > 0)::text,
     (position('costo_taller_historial' in pg_get_functiondef('retail.fn_revertir_costo_de_entrada(uuid,integer,uuid,uuid)'::regprocedure)) > 0)::text);`,
  "false / false / true / true / true / false / true / true",
);

// T. EL CAMINO FELIZ -------------------------------------------------------------------------------------------------------
caso(
  "T1 10 a S/ 20 y 10 a S/ 30 dejan S/ 25; quien solo recibe deshace la segunda y el costo vuelve a S/ 20, con UNA fila de reversión que lo cuenta todo",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   ${TANDA("t2", [V("pv_s", 10)], 30)}
   reset role;
   select ${COSTO()} as tras \\gset
   select ${ENTRADA("t2")} as e2 \\gset
   ${DESHACE("c", "t2")}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'t2'::jsonb), :'tras', pg_temp.h(:'c'::jsonb), ${COSTO()}, ${EN_ALMACEN()}, ${FILAS()}, ${REVERSIONES()},
     (select concat_ws(':', h.stock_previo, h.costo_anterior, h.cantidad_nueva, h.costo_unitario_nuevo, h.costo_resultante,
                       (h.revierte_movimiento_id = :'e2')::text, m.tipo || '/' || m.motivo)
        from retail.costo_historial h join retail.movimientos m on m.id = h.movimiento_id
       where h.variante_id = :'pv_s' and h.origen = 'reversion'),
     ${CADENA_ROTA()}, ${COSTO_ES_EL_DEL_LIBRO()});`,
  "OK / OK / 25.00 / OK / 20.00 / 10 / 3 / 1 / 20:25.00:10:30.00:20.00:true:salida/correccion_recepcion / 0 / true",
);

caso(
  "T2 en orden inverso se puede todo: deshacer la segunda y después la primera devuelve S/ 25, el costo de la ficha, y el libro queda coherente",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   ${TANDA("t2", [V("pv_s", 10)], 30)}
   ${DESHACE("c2", "t2")}
   ${DESHACE("c1", "t1")}
   select concat_ws(' / ', pg_temp.h(:'c2'::jsonb), pg_temp.h(:'c1'::jsonb), ${COSTO()}, ${EN_ALMACEN()}, ${FILAS()}, ${REVERSIONES()}, ${CADENA_ROTA()}, ${COSTO_ES_EL_DEL_LIBRO()});`,
  "OK / OK / 25.00 / 0 / 4 / 2 / 0 / true",
);

caso(
  "T3 el par tanda + corrección no sale en lo que lee la pestaña «Costo»: queda solo lo que sigue vivo",
  `select count(*) as antes from retail.fn_costo_historial_efectivo(:'prod_p') \\gset
   ${TANDA("t1", [V("pv_s", 10)], 20)}
   ${TANDA("t2", [V("pv_s", 10)], 30)}
   reset role;
   select count(*) as con_las_dos from retail.fn_costo_historial_efectivo(:'prod_p') \\gset
   ${DESHACE("c", "t2")}
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), (:'con_las_dos'::int - :'antes'::int),
     (select count(*) from retail.fn_costo_historial_efectivo(:'prod_p')) - :'antes'::int,
     (select count(*) from retail.fn_costo_historial_efectivo(:'prod_p') e where e.origen = 'reversion'));`,
  "OK / 2 / 1 / 0",
);

// B. EL BALANCE ------------------------------------------------------------------------------------------------------------
caso(
  "B1 la salida de la corrección se valúa al costo con que entró: el par tanda + corrección no deja nada sin explicar en el Balance",
  `select retail.fn_hoy_lima() as hoy \\gset
   select coalesce(sum(monto), 0) as b0 from retail.fn_bal_causas_mercaderia(:'hoy'::date, :'hoy'::date) \\gset
   ${TANDA("t1", [V("pv_s", 10)], 20)}
   ${TANDA("t2", [V("pv_s", 10)], 30)}
   ${DESHACE("c", "t2")}
   select coalesce(sum(monto), 0) as b1 from retail.fn_bal_causas_mercaderia(:'hoy'::date, :'hoy'::date) \\gset
   -- Lo que queda vivo es la primera tanda (10 a S/ 20, sin factura: -200). La segunda y su corrección se anulan entre sí, al peso.
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), (:'b1'::numeric - :'b0'::numeric),
     (select h.costo_unitario_nuevo from retail.costo_historial h where h.variante_id = :'pv_s' and h.origen = 'reversion'));`,
  "OK / -200.00 / 30.00",
);

// R. LOS RECHAZOS ----------------------------------------------------------------------------------------------------------
caso(
  "R1 con otra tanda encima, deshacer la de abajo se rechaza («costo mezclado») y no deja NADA escrito",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   ${TANDA("t2", [V("pv_s", 10)], 30)}
   reset role;
   select ${EN_ESTADO()} as antes \\gset
   select count(*) as movs_antes from retail.movimientos where variante_id = :'pv_s' \\gset
   ${DESHACE("c1", "t1")}
   select concat_ws(' / ', pg_temp.h(:'c1'::jsonb), ${SN(`(${EN_ESTADO()}) = :'antes'`)}, ${SN(`(select count(*) from retail.movimientos where variante_id = :'pv_s') = :'movs_antes'::bigint`)},
     ${SN(`select s.corregida_en is null from retail.despacho_salidas s where s.id = ${SALIDA("t1")}`)},
     (select count(*) from retail.despacho_recibidos r where r.id in ${RECIBIDOS("t1")}),
     ${REVERSIONES()});`,
  "revertir_costo_mezclado / true / true / true / 1 / 0",
);

caso(
  "R2 el aviso de «costo mezclado» le dice a quien deshace qué hacer, sin jerga",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   ${TANDA("t2", [V("pv_s", 10)], 30)}
   ${DESHACE("c1", "t1")}
   select concat_ws(' / ', ${SN(`(:'c1'::jsonb ->> 'msg') like 'Después de esta tanda entró otra compra%'`)}, ${SN(`(:'c1'::jsonb ->> 'msg') like '%corrige esa primero%'`)}, ${SN(`(:'c1'::jsonb ->> 'msg') like '%«Ajustar stock»%'`)});`,
  "true / true / true",
);

caso(
  "R3 una compra que entró después de la tanda también la deja mezclada, y nada queda escrito",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   reset role;
   select id as sub from retail.sububicaciones where ubicacion_id = :'tru' order by nombre limit 1 \\gset
   insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (:'pv_s', :'tru', :'sub', 'entrada', 5, 'compra') returning id as m \\gset
   select retail.fn_recalcular_costo_variante(:'pv_s', 5, 12.00, 'compra', :'m') as _costo \\gset
   select retail.fn_aplicar_movimiento(:'m') as _ap \\gset
   select ${EN_ESTADO()} as antes \\gset
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), ${SN(`(${EN_ESTADO()}) = :'antes'`)}, ${REVERSIONES()});`,
  "revertir_costo_mezclado / true / 0",
);

caso(
  "R4 si algo movió el costo por fuera, deshacer se detiene en vez de pisarlo («costo desalineado») y no deja nada escrito",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   reset role;
   update retail.variantes set costo = 99.00 where id = :'pv_s';
   select ${EN_ESTADO()} as antes \\gset
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), ${SN(`(${EN_ESTADO()}) = :'antes'`)}, ${COSTO()}, ${REVERSIONES()},
     ${SN(`(:'c'::jsonb ->> 'msg') like 'El costo de % no es el que dejó esta tanda%'`)});`,
  "revertir_costo_desalineado / true / 99.00 / 0 / true",
);

// S. LO QUE NO CAMBIA ------------------------------------------------------------------------------------------------------
caso(
  "S1 una tanda sin costo no movió el libro: deshacerla devuelve el stock, no escribe ninguna fila y no toca el costo",
  `${COMO_ANTES}
   ${TANDA("t1", [V("pv_s", 4)], null)}
   reset role;
   select ${EN_ESTADO()} as antes \\gset
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', :'antes', pg_temp.h(:'c'::jsonb), ${COSTO()}, ${EN_ALMACEN()}, ${FILAS()}, ${REVERSIONES()});`,
  "25.00:4:0 / OK / 25.00 / 0 / 0 / 0",
);

caso(
  "S2 una tanda con dos tallas escribe una fila de reversión por talla y devuelve el costo de cada una",
  `${TANDA("t1", [V("pv_s", 6), V("pv_m", 4)], 20)}
   ${TANDA("t2", [V("pv_s", 6), V("pv_m", 4)], 30)}
   ${DESHACE("c", "t2")}
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), ${COSTO("pv_s")}, ${COSTO("pv_m")}, ${REVERSIONES("pv_s")}, ${REVERSIONES("pv_m")}, ${EN_ALMACEN("pv_s")}, ${EN_ALMACEN("pv_m")},
     ${CADENA_ROTA("pv_s")}, ${CADENA_ROTA("pv_m")}, ${COSTO_ES_EL_DEL_LIBRO("pv_s")}, ${COSTO_ES_EL_DEL_LIBRO("pv_m")});`,
  "OK / 20.00 / 20.00 / 1 / 1 / 6 / 4 / 0 / 0 / true / true",
);

caso(
  "S3 deshacer dos veces la misma tanda (doble clic) no repite la reversión; con otro token se rechaza",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   select gen_random_uuid() as tk \\gset
   ${DESHACE("c1", "t1", ":'tk'")}
   ${DESHACE("c2", "t1", ":'tk'")}
   ${DESHACE("c3", "t1")}
   select concat_ws(' / ', pg_temp.h(:'c1'::jsonb), :'c2'::jsonb ->> 'repetido', pg_temp.h(:'c3'::jsonb), ${COSTO()}, ${REVERSIONES()}, ${EN_ALMACEN()});`,
  "OK / true / salida_ya_corregida / 25.00 / 1 / 0",
);

// D. LOS DOS COSTOS (ADR-0734) ---------------------------------------------------------------------------------------------
caso(
  "D1 una tanda que entró al Taller se deshace al costo del Taller: vuelve al suyo de antes (S/ 15, no el de tienda) y el de tienda no se mueve",
  `${TANDA("t1", [V("pv_s", 10)], 20)}
   ${ENVIO_AL_TALLER(20)}
   ${TANDA_EN("dt", "extra_t", "taller", "tt1", [V("pv_s", 10)], 15)}
   reset role;
   select ${CAUSAS_DE_HOY} as b0 \\gset
   ${TANDA_EN("dt", "extra_t", "taller", "tt2", [V("pv_s", 10)], 12)}
   reset role;
   select ${COSTO_TALLER()} as taller_con_las_dos \\gset
   ${DESHACE_EN_EL_TALLER("c", "tt2")}
   select concat_ws(' / ', :'contado_t', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'tt1'::jsonb), pg_temp.h(:'tt2'::jsonb), :'taller_con_las_dos', pg_temp.h(:'c'::jsonb),
     ${COSTO_TALLER()}, ${COSTO()}, ${EN_TALLER()}, ${EN_ALMACEN()}, ${REVERSIONES_TALLER()}, ${REVERSIONES()},
     (select concat_ws(':', h.stock_previo, h.costo_anterior, h.cantidad_nueva, h.costo_unitario_nuevo, h.costo_resultante)
        from retail.costo_taller_historial h where h.variante_id = :'pv_s' and h.origen = 'reversion'),
     ${CAUSAS_DE_HOY} - :'b0'::numeric, ${CADENA_ROTA()}, ${COSTO_ES_EL_DEL_LIBRO()});`,
  "OK / OK / OK / OK / 13.50 / OK / 15.00 / 20.00 / 10 / 10 / 1 / 1 / 20:13.50:10:12.00:15.00 / 0.00 / 0 / true",
);

caso(
  "D2 con prendas en el Taller sin costo propio, deshacer una tanda de la tienda devuelve solo el de tienda: el Taller sigue en S/ 25, la fila cuenta lo de fuera de los talleres y el Balance no ve nada sin explicar",
  `${COMO_ANTES}
   ${ENVIO_AL_TALLER(5)}
   ${TANDA_EN("dt", "extra_t", "taller", "tt0", [V("pv_s", 5)], null)}
   ${TANDA("t1", [V("pv_s", 10)], 20)}
   reset role;
   select ${CAUSAS_DE_HOY} as b0 \\gset
   ${TANDA("t2", [V("pv_s", 10)], 30)}
   ${DESHACE("c", "t2")}
   select concat_ws(' / ', :'contado_t', pg_temp.h(:'tt0'::jsonb), pg_temp.h(:'t1'::jsonb), pg_temp.h(:'t2'::jsonb), pg_temp.h(:'c'::jsonb),
     ${COSTO()}, ${COSTO_TALLER()}, ${EN_TALLER()}, ${EN_ALMACEN()}, ${REVERSIONES_TALLER()},
     (select concat_ws(':', h.stock_previo, h.costo_anterior, h.cantidad_nueva, h.costo_unitario_nuevo, h.costo_resultante)
        from retail.costo_historial h where h.variante_id = :'pv_s' and h.origen = 'reversion'),
     ${CAUSAS_DE_HOY} - :'b0'::numeric, ${CADENA_ROTA()}, ${COSTO_ES_EL_DEL_LIBRO()});`,
  "OK / OK / OK / OK / OK / 20.00 / 25.00 / 5 / 10 / 0 / 20:25.00:10:30.00:20.00 / 0.00 / 0 / true",
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
