#!/usr/bin/env node
/**
 * Prueba de ADR-0734, actividad 6 de ADR-0733 — una sola puerta: Recibir deja de aceptar el proveedor del Taller («CAYLA SAC»)
 * (`20261208173000_una_sola_puerta_del_taller.sql`, decisiones 55 y 56).
 *
 * EL PROBLEMA. Las prendas del Taller tenían dos puertas a una tienda: su orden y su traslado (con precio y costo), o Recibir con «CAYLA SAC», con
 * el precio del Taller como costo y sin orden. Por la segunda entraron 299 en noviembre y 14 chompas el 7-dic en Tienda AQP, por el alta de
 * Nuevo producto: su confección se cuenta dos veces y el Taller no registra su venta. Felipe (2026-12-08): cerrarla para todo, sin excepción.
 *
 * QUÉ CUBRE
 *   M  la migración se vuelve a pegar sin error; deja el disparador, archiva el alias y solo el alias; la cuenta pregunta la regla, nunca corre
 *      el disparador suelto.
 *   R  Recibir («Llegó mercadería», `recibir_lote`) con el alias no deja nada; con otro proveedor, sí; y aunque alguien reactive el alias.
 *   A  el alta con llegada (la puerta de las chompas de AQP): con el alias archivado la base lo rechaza por inactivo; reactivado, por el candado.
 *   T  el candado está en la tabla: cualquier puerta que escriba un lote (también una función que todavía no existe) choca; una recepción vieja
 *      con el alias se edita y su proveedor se corrige, pero nada pasa a ser del Taller.
 *   L  las listas: la marca ya no lo sugiere y crear o reactivar un producto con él se rechaza.
 *   F  una sola fuente: la regla lee el alias de `taller_parametros` también desde una cuenta normal (la tabla tiene RLS sin políticas), y sin
 *      alias no hay candado.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK, con la migración pegada otra vez al empezar (mide esta versión). Se llama a las funciones de la
 * pantalla como la cuenta de Felipe (líder del seed).
 *
 * USO
 *   pnpm pruebas:una-sola-puerta-del-taller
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
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261208173000_una_sola_puerta_del_taller.sql"), "utf8").replace(/^set lock_timeout.*$/gm, "");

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
-- En producción la fila y su alias ya están desde la actividad 1 (20261204154000 los siembra por el tipo de sede y por el nombre). En la base de
-- pruebas el seed crea el Taller y «CAYLA SAC» DESPUÉS de las migraciones y la tabla queda vacía: se siembra aquí, igual que en producción, antes
-- de pegar la migración.
insert into retail.taller_parametros (ubicacion_id, proveedor_alias_id)
select u.id, (select p.id from retail.proveedores p where lower(btrim(p.nombre)) = 'cayla sac' order by p.created_at, p.id limit 1)
  from retail.ubicaciones u
 where u.tipo = 'taller'
on conflict (ubicacion_id) do update set proveedor_alias_id = coalesce(retail.taller_parametros.proveedor_alias_id, excluded.proveedor_alias_id);
${MIGRACION}
reset search_path;
-- Lo que devuelve una sentencia: OK, o el hint de su error (o su código y su mensaje si no trae hint).
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_msg text;
begin
  execute p_sql;
  return 'OK';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint, v_msg = message_text;
  return coalesce(nullif(v_hint, ''), v_estado || ':' || v_msg);
end;
$f$;
grant execute on function pg_temp.intento(text) to authenticated;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz, fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select tp.proveedor_alias_id as alias from retail.taller_parametros tp where tp.proveedor_alias_id is not null limit 1 \\gset
select p.id as otro from retail.proveedores p where p.activo and p.id <> :'alias' and not coalesce(p.por_confirmar, false) order by p.created_at, p.id limit 1 \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', 'Almacén de tienda', 'almacen_tienda'
   where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = :'tru' and s.tipo = 'almacen_tienda');
select v.id as var from retail.variantes v join retail.productos p on p.id = v.producto_id where v.activo and p.estado = 'activo' order by v.id limit 1 \\gset
select set_config('prueba.items', jsonb_build_array(jsonb_build_object('variante_id', :'var', 'cantidad', 2))::text, true) \\g /dev/null
`;

// «Llegó mercadería» de Felipe en Tienda Trujillo, con el proveedor que se le pase: OK o el hint.
const RECIBIR = (proveedor) =>
  `pg_temp.intento(format('select retail.recibir_lote(p_ubicacion_id => %L, p_proveedor_id => %L, p_items => %L::jsonb, p_token => gen_random_uuid())', :'tru', ${proveedor}, current_setting('prueba.items')))`;
const LOTES_DE = (proveedor) => `(select count(*) from retail.lotes l where l.proveedor_id = ${proveedor})`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  if (!r.ok && process.env.DETALLE) console.log(r.mensaje);
  const bien = obtenido === esperado;
  if (bien) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

// M. LA MIGRACIÓN ----------------------------------------------------------------------------------------------------------
caso(
  "M1 se vuelve a pegar sin error; deja el disparador, archiva el alias y solo el alias; la cuenta pregunta la regla y no corre el disparador",
  `${COMO_POSTGRES}select count(*) filter (where activo) as activos_antes from retail.proveedores \\gset
   ${MIGRACION}
   select concat_ws(',',
     (select count(*) from pg_trigger t where t.tgrelid = 'retail.lotes'::regclass and t.tgname = 'trg_lotes_no_del_taller' and not t.tgisinternal),
     (select p.activo from retail.proveedores p where p.id = :'alias'),
     (select count(*) filter (where activo) from retail.proveedores) = :'activos_antes'::bigint,
     has_function_privilege('authenticated', 'retail.fn_proveedor_es_del_taller(uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_lote_no_del_taller()', 'execute'),
     has_function_privilege('anon', 'retail.fn_proveedor_es_del_taller(uuid)', 'execute'));`,
  // El alias ya quedó archivado al pegarla en el preludio: pegarla otra vez no apaga a nadie más.
  "1,f,t,t,f,f"
);

// R. RECIBIR ---------------------------------------------------------------------------------------------------------------
caso(
  "R1 «Llegó mercadería» con el proveedor del Taller no deja nada y dice por dónde llega",
  `select ${LOTES_DE(":'alias'")} as antes \\gset
   ${COMO(FELIPE)}
   select ${RECIBIR(":'alias'")} as r \\gset
   ${COMO_POSTGRES}
   -- Se cuenta como dueño: con la cuenta de Felipe, la seguridad por filas esconde lotes y la resta saldría 0 aunque hubiera entrado uno.
   select concat_ws('|', :'r', ${LOTES_DE(":'alias'")} - :'antes'::bigint);`,
  "recibir_proveedor_del_taller|0"
);

caso(
  "R2 con otro proveedor recibe como siempre",
  `select ${LOTES_DE(":'otro'")} as antes \\gset
   ${COMO(FELIPE)}
   select ${RECIBIR(":'otro'")} as r \\gset
   ${COMO_POSTGRES}
   -- Se cuenta como dueño: con la cuenta de Felipe, la seguridad por filas esconde lotes y la resta saldría 0 aunque hubiera entrado uno.
   select concat_ws('|', :'r', ${LOTES_DE(":'otro'")} - :'antes'::bigint);`,
  "OK|1"
);

caso(
  "R3 aunque alguien vuelva a activar «CAYLA SAC» en Proveedores, Recibir lo sigue rechazando",
  `update retail.proveedores set activo = true where id = :'alias';
   ${COMO(FELIPE)}
   select ${RECIBIR(":'alias'")};`,
  "recibir_proveedor_del_taller"
);

// A. EL ALTA CON LLEGADA (la puerta de las chompas de AQP) -----------------------------------------------------------------
const ALTA = `
select c.id as cat from retail.categorias c join retail.familias f on f.codigo = c.familia
 where c.activo and not f.exige_tejido_patron
   and exists (select 1 from retail.categoria_tallas ct join retail.tallas t on t.id = ct.talla_id and t.activo where ct.categoria_id = c.id)
 order by c.nombre limit 1 \\gset
select t.id as talla from retail.categoria_tallas ct join retail.tallas t on t.id = ct.talla_id and t.activo where ct.categoria_id = :'cat' order by t.id limit 1 \\gset
select codigo as color from retail.colores where activo order by codigo limit 1 \\gset
insert into retail.marcas (nombre) values ('ZZ Marca del Taller') returning id as marca \\gset
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'alias');
select set_config('prueba.variantes', jsonb_build_array(jsonb_build_object('talla_id', :'talla', 'color_codigo', :'color', 'precio', 89, 'costo', 30, 'cantidad', 1))::text, true) \\g /dev/null
`;
const CREAR = `pg_temp.intento(format('select retail.crear_producto_con_llegada(p_referencia => %L, p_categoria_id => %L, p_variantes => %L::jsonb, p_ubicacion_id => %L, p_proveedor_id => %L, p_token => gen_random_uuid(), p_marca_id => %L)',
  'ZZ Chompa del Taller', :'cat', current_setting('prueba.variantes'), :'tru', :'alias', :'marca'))`;
caso(
  "A1 el alta con llegada con «CAYLA SAC»: archivado, la base lo rechaza por inactivo; reactivado, por el candado; y no queda la prenda",
  `${ALTA}
   ${COMO(FELIPE)}
   select ${CREAR} as archivado \\gset
   ${COMO_POSTGRES}update retail.proveedores set activo = true where id = :'alias';
   ${COMO(FELIPE)}
   select ${CREAR} as reactivado \\gset
   ${COMO_POSTGRES}
   select concat_ws('|', :'archivado', :'reactivado', (select count(*) from retail.productos where referencia = 'ZZ Chompa del Taller'));`,
  "proveedor_invalido|recibir_proveedor_del_taller|0"
);

// T. EL CANDADO ESTÁ EN LA TABLA -------------------------------------------------------------------------------------------
caso(
  "T1 cualquier puerta que escriba un lote con el alias choca, también una que no pasa por ninguna función",
  `select pg_temp.intento(format('insert into retail.lotes (ubicacion_id, proveedor_id) values (%L, %L)', :'tru', :'alias'));`,
  "recibir_proveedor_del_taller"
);

caso(
  "T2 una recepción vieja con el alias se edita y su proveedor se corrige; una de otro proveedor no pasa a ser del Taller",
  `alter table retail.lotes disable trigger trg_lotes_no_del_taller;
   insert into retail.lotes (ubicacion_id, proveedor_id, nota) values (:'tru', :'alias', 'de noviembre') returning id as viejo \\gset
   alter table retail.lotes enable trigger trg_lotes_no_del_taller;
   insert into retail.lotes (ubicacion_id, proveedor_id) values (:'tru', :'otro') returning id as nuevo \\gset
   select concat_ws(',',
     pg_temp.intento(format('update retail.lotes set nota = %L where id = %L', 'corregida', :'viejo')),
     pg_temp.intento(format('update retail.lotes set proveedor_id = %L where id = %L', :'alias', :'viejo')),
     pg_temp.intento(format('update retail.lotes set proveedor_id = %L where id = %L', :'alias', :'nuevo')),
     pg_temp.intento(format('update retail.lotes set proveedor_id = %L where id = %L', :'otro', :'viejo')));`,
  // Ponerle el alias a la vieja que ya lo tenía no cambia nada (OK); a una de otro proveedor, no; quitárselo a la vieja, sí.
  "OK,OK,recibir_proveedor_del_taller,OK"
);

// L. LAS LISTAS ------------------------------------------------------------------------------------------------------------
caso(
  "L1 una marca que solo trae el alias ya no lo sugiere; crear un producto con él se rechaza por inactivo",
  `insert into retail.marcas (nombre) values ('ZZ Marca del Taller') returning id as marca \\gset
   insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'alias');
   select concat_ws('|', coalesce(retail.fn_proveedor_unico_de_marca(:'marca')::text, 'ninguno'),
     pg_temp.intento(format('select retail.fn_validar_marca_proveedor(%L, %L)', :'marca', :'alias')));`,
  "ninguno|proveedor_invalido"
);

// F. UNA SOLA FUENTE -------------------------------------------------------------------------------------------------------
caso(
  "F1 la regla lee el alias también desde una cuenta normal (la tabla del Taller tiene RLS sin políticas)",
  `${COMO(MICAELA)}
   select concat_ws(',', retail.fn_proveedor_es_del_taller(:'alias'), retail.fn_proveedor_es_del_taller(:'otro'), retail.fn_proveedor_es_del_taller(null));`,
  "t,f,f"
);

caso(
  "F2 sin alias en los parámetros del Taller no hay candado: la regla no tiene una segunda lista",
  `update retail.taller_parametros set proveedor_alias_id = null;
   select pg_temp.intento(format('insert into retail.lotes (ubicacion_id, proveedor_id) values (%L, %L)', :'tru', :'alias'));`,
  "OK"
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
