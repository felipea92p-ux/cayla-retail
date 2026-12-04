#!/usr/bin/env node
/**
 * Pruebas del destino de las segundas (ADR-0732, decisión 5; Felipe 2026-12-03) — migración `20261203214000_destino_de_las_segundas.sql`. CAYLA V2.
 *
 * LO QUE VIGILA. Que las segundas de una orden se cuenten de sus dos orígenes (las fallas del Taller con destino `segunda` y las vueltas de un
 * servicio), netas: una falla deshecha no cuenta y una vuelta anulada tampoco. Que anotar un destino (remate, kilo, donación o destrucción) baje lo
 * «por decidir» exactamente en lo anotado, nunca por encima de lo que queda, y sin tocar el stock. Que donación y destrucción pidan nota (en la
 * función y en el esquema). Que «Deshacer» devuelva a «por decidir», una sola vez, y que un Deshacer no se deshaga. Que un reintento con el mismo
 * token no anote dos veces. Que una orden anulada rechace y una cerrada acepte. Que anote una integrante del Taller con el módulo (no solo el líder)
 * y no una cuenta sin él. Que la tabla no se lea ni se escriba directo como `authenticated`.
 *
 * LA ORDEN DE PRUEBA. 20 prendas de una talla y color. Corte en el Taller, Costura afuera, Acabado en el Taller. En el Corte: 14 buenas y 3 segundas;
 * después 2 segundas más que se deshacen (quedan 3). Salen 14 a Costura: vuelven 8 buenas y 4 segundas (vuelta 1) y otra vuelta de 2 segundas que se
 * anula (no cuenta). Segundas: 3 del Taller + 4 de la maquila = 7.
 *
 * USO
 *   node scripts/pruebas/produccion_destino_de_segundas.mjs                             → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/produccion_destino_de_segundas.mjs --contenedor supabase_db_x  → contra otro stack
 *   node scripts/pruebas/produccion_destino_de_segundas.mjs --base otra                 → contra otra base del mismo contenedor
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
const MIGRACION = sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", "20261203214000_destino_de_las_segundas.sql"), "utf8"));

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // Integrante de Tienda Trujillo (seed); aquí se la pasa al Taller cuando el caso lo pide

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const como = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n`;

// Envolturas que nunca abortan el caso: «OK» (y la respuesta queda en pg_temp.respuesta) o «<sqlstate>|<hint>». Un error dentro de una envoltura
// deshace lo que esa llamada escribió (es una subtransacción), igual que lo haría la transacción propia de una RPC.
const ENVOLTURAS = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_hint text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint;
  return v_estado || '|' || coalesce(v_hint, '');
end;
$f$;
create table pg_temp.ultima (id uuid);
create table pg_temp.respuesta (r jsonb);
create function pg_temp.abre(p_apertura jsonb, p_fases jsonb) returns text language plpgsql as $f$
declare v_fila record;
begin
  for v_fila in select r.id, r.numero from retail.abrir_orden_produccion(p_apertura, p_fases, null) r loop
    delete from pg_temp.ultima; insert into pg_temp.ultima values (v_fila.id);
    return 'OK';
  end loop;
  return 'SIN_FILA';
end;
$f$;
create function pg_temp.anota(p_oid uuid, p_destino text, p_cantidad integer, p_nota text default null, p_token uuid default null) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_r jsonb;
begin
  v_r := retail.anotar_destino_de_segundas(p_produccion_id => p_oid, p_destino => p_destino, p_cantidad => p_cantidad, p_nota => p_nota, p_token => p_token);
  delete from pg_temp.respuesta; insert into pg_temp.respuesta values (v_r);
  return 'OK';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint;
  return v_estado || '|' || coalesce(v_hint, '');
end;
$f$;
create function pg_temp.deshace(p_id uuid) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_r jsonb;
begin
  v_r := retail.deshacer_destino_de_segundas(p_id => p_id);
  delete from pg_temp.respuesta; insert into pg_temp.respuesta values (v_r);
  return 'OK';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint;
  return v_estado || '|' || coalesce(v_hint, '');
end;
$f$;
`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
${MIGRACION}
set local search_path = retail, public, extensions;
${ENVOLTURAS}
insert into retail.proveedores_produccion (nombre, rubro) values ('Costura Segundas Prueba', 'maquila') returning id as maquila \\gset
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by nombre limit 1 \\gset
select p.id as prod from retail.productos p
  where p.es_prueba is not true and p.estado <> 'descontinuado'
    and (select count(*) from retail.variantes v where v.producto_id = p.id and v.activo and v.color_codigo is not null) >= 1
  order by p.created_at limit 1 \\gset
select v.id as v1 from retail.variantes v where v.producto_id = :'prod' and v.activo and v.color_codigo is not null order by v.id limit 1 \\gset
${como(FELIPE)}
`;

const FASE = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(", ")})`;
const TALLER = (clave) => FASE({ clave: `'${clave}'`, quien: `'taller'` });
const COSTURA = FASE({ clave: `'costura'`, quien: `'servicio'`, proveedor_id: `:'maquila'`, tarifa_prenda: `'8.00'` });
const APERTURA = `jsonb_build_object('ubicacion_id', :'taller', 'producto_id', :'prod', 'es_muestra', false, 'fecha_entrega', (retail.fn_hoy_lima() + 10)::text,
  'lineas', jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', '20')))`;
const L = (n) => `jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', '${n}'))`;
const FALLA = (n, motivo) => `jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', '${n}', 'destino', 'segunda', 'motivo', '${motivo}'))`;
const VUELTA = (buenas, segundas) =>
  `jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'buenas', '${buenas}', 'segundas', '${segundas}', 'motivo', 'mancha que no sale'))`;

/** La orden con sus segundas (ver el encabezado): deja :oid, :f_corte, :f_cost. 3 del Taller + 4 de la maquila = 7. */
const ARMAR = `select pg_temp.abre(${APERTURA}, jsonb_build_array(${TALLER("corte")}, ${COSTURA}, ${TALLER("acabado")})) as r \\gset
   select id as oid from pg_temp.ultima \\gset
   select id as f_corte from retail.produccion_fases where produccion_id = :'oid' and clave = 'corte' \\gset
   select id as f_cost from retail.produccion_fases where produccion_id = :'oid' and clave = 'costura' \\gset
   select retail.anotar_termine(:'f_corte', ${L(14)}, null, null, ${FALLA(3, "tela con hilos corridos")}) as _t1 \\gset
   select retail.anotar_termine(:'f_corte', '[]'::jsonb, null, null, ${FALLA(2, "corte torcido")}) as _t2 \\gset
   select id as falla_b from retail.produccion_fallas where fase_id = :'f_corte' and cantidad = 2 and deshace_id is null \\gset
   select retail.deshacer_falla(:'falla_b') as _df \\gset
   select retail.registrar_salida(:'f_cost', ${L(14)}, null, null) as _s \\gset
   select retail.registrar_vuelta(:'f_cost', ${VUELTA(8, 4)}, null, null) as _v1 \\gset
   select retail.registrar_vuelta(:'f_cost', ${VUELTA(0, 2)}, null, null) as _v2 \\gset
   select id as vuelta2 from retail.produccion_vueltas where fase_id = :'f_cost' and anula_id is null order by created_at desc limit 1 \\gset
   select retail.anular_vuelta(:'vuelta2', 'se anotó dos veces') as _av \\gset`;

const LEE = (campo) => `(retail.fn_segundas_de_orden(:'oid') #>> '{${campo}}')`;
const RESP = (campo) => `(select r #>> '{${campo}}' from pg_temp.respuesta)`;
const FILAS = `(select count(*) from retail.produccion_segundas_destinos where produccion_id = :'oid')`;
const MICAELA_EN_EL_TALLER = `update retail.colaboradores set ubicacion_asignada_id = :'taller' where persona_id = :'micaela_p';
   insert into retail.rol_modulos (rol_id, modulo) select c.rol_id, 'produccion' from retail.colaboradores c where c.persona_id = :'micaela_p' on conflict do nothing;`;
const MICAELA_SIN_MODULO = `update retail.colaboradores set ubicacion_asignada_id = :'taller' where persona_id = :'micaela_p';
   delete from retail.rol_modulos where modulo = 'produccion' and rol_id = (select c.rol_id from retail.colaboradores c where c.persona_id = :'micaela_p');`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  if (process.env.MD_DEBUG && !r.ok) console.log(r.mensaje);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  if (obtenido === esperado) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

// M. LA MIGRACIÓN ---------------------------------------------------------------------------------------------------------------
caso(
  "M1 la migración se vuelve a cargar sin error (idempotente): la tabla con RLS, sin políticas ni permisos para la cuenta, su disparador de solo agregar, las cuatro funciones una vez cada una; la cuenta interna no se llama directo y las de la pantalla no se llaman sin sesión",
  `${MIGRACION}
   set local search_path = retail, public, extensions;
   select concat_ws(',',
     (select relrowsecurity from pg_class where oid = 'retail.produccion_segundas_destinos'::regclass),
     (select count(*) from pg_policies where schemaname = 'retail' and tablename = 'produccion_segundas_destinos'),
     has_table_privilege('authenticated', 'retail.produccion_segundas_destinos', 'select'),
     has_table_privilege('authenticated', 'retail.produccion_segundas_destinos', 'insert'),
     has_table_privilege('anon', 'retail.produccion_segundas_destinos', 'select'),
     (select count(*) from pg_trigger where tgrelid = 'retail.produccion_segundas_destinos'::regclass and tgname = 'produccion_segundas_destinos_inmutable'),
     (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'retail'
        and p.proname in ('fn_segundas_cuenta', 'fn_segundas_de_orden', 'anotar_destino_de_segundas', 'deshacer_destino_de_segundas')),
     has_function_privilege('authenticated', 'retail.fn_segundas_cuenta(uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_segundas_de_orden(uuid)', 'execute'),
     has_function_privilege('anon', 'retail.fn_segundas_de_orden(uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.anotar_destino_de_segundas(uuid, text, integer, text, uuid)', 'execute'),
     has_function_privilege('anon', 'retail.anotar_destino_de_segundas(uuid, text, integer, text, uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.deshacer_destino_de_segundas(uuid)', 'execute'),
     has_function_privilege('anon', 'retail.deshacer_destino_de_segundas(uuid)', 'execute'));`,
  "t,0,f,f,f,1,4,f,t,f,t,f,t,f"
);

// C. LA CUENTA ------------------------------------------------------------------------------------------------------------------
caso(
  "C1 cuenta las segundas de los dos orígenes: 3 del Taller (la falla deshecha no cuenta) + 4 de la maquila (la vuelta anulada no cuenta) = 7, todas por decidir y ninguna anotada",
  `${ARMAR}
   select concat_ws(',', ${LEE("total")}, ${LEE("del_taller")}, ${LEE("de_la_maquila")}, ${LEE("por_decidir")}, ${LEE("anotadas")},
     ${LEE("de_mas")}, jsonb_array_length(retail.fn_segundas_de_orden(:'oid') -> 'anotaciones'), ${LEE("puede_anotar")}, ${LEE("estado")});`,
  "7,3,4,7,0,0,0,true,en_proceso"
);
caso(
  "C2 una orden sin segundas dice 0 y no deja anotar nada",
  `select pg_temp.abre(${APERTURA}, jsonb_build_array(${TALLER("corte")}, ${TALLER("costura")}, ${TALLER("acabado")})) as r \\gset
   select id as oid from pg_temp.ultima \\gset
   select pg_temp.anota(:'oid', 'remate', 1) as a \\gset
   select concat_ws(',', ${LEE("total")}, ${LEE("por_decidir")}, :'a', ${FILAS});`,
  "0,0,P0001|destino_excede,0"
);

// A. ANOTAR ---------------------------------------------------------------------------------------------------------------------
caso(
  "A1 anotar 2 a remate deja por decidir = 7 − 2, remate en 2, una anotación viva con quién, la Actividad anotada y el stock sin tocar (ningún movimiento de la orden)",
  `${ARMAR}
   select (select coalesce(sum(cantidad), 0) from retail.stock where variante_id = :'v1') as stock_antes \\gset
   select pg_temp.anota(:'oid', 'remate', 2, 'feria del sábado') as a \\gset
   select concat_ws(',', :'a', ${RESP("repetido")}, ${RESP("por_decidir")}, ${RESP("por_destino,remate")}, ${RESP("anotadas")},
     jsonb_array_length((select r -> 'anotaciones' from pg_temp.respuesta)), ${RESP("anotaciones,0,hecho_por_nombre")} is not null,
     (select count(*) from retail.actividad a where a.registro_id = :'oid'::text and a.accion = 'produccion_segundas_destino'),
     (select count(*) from retail.movimientos where produccion_id = :'oid'),
     (select coalesce(sum(cantidad), 0) from retail.stock where variante_id = :'v1') = :'stock_antes'::numeric);`,
  "OK,false,5,2,2,1,t,1,0,t"
);
caso(
  "A2 no deja anotar más de lo que queda: 8 de 7 no; las 7 en dos veces sí; y con 0 por decidir, nada más (ningún rechazo deja una fila)",
  `${ARMAR}
   select pg_temp.anota(:'oid', 'kilo', 8) as a1 \\gset
   select ${FILAS} as f1 \\gset
   select pg_temp.anota(:'oid', 'kilo', 4) as a2 \\gset
   select pg_temp.anota(:'oid', 'remate', 3) as a3 \\gset
   select ${LEE("por_decidir")} as pd \\gset
   select pg_temp.anota(:'oid', 'remate', 1) as a4 \\gset
   select concat_ws(',', :'a1', :'f1', :'a2', :'a3', :'pd', :'a4', ${FILAS});`,
  "P0001|destino_excede,0,OK,OK,0,P0001|destino_excede,2"
);
caso(
  "A3 donación y destrucción piden nota (y una nota en blanco no vale); con nota se anotan; un destino que no existe y una cantidad de 0 o negativa no",
  `${ARMAR}
   select concat_ws(',', pg_temp.anota(:'oid', 'donacion', 1), pg_temp.anota(:'oid', 'donacion', 1, '   '), pg_temp.anota(:'oid', 'destruccion', 1),
     pg_temp.anota(:'oid', 'regalo', 1, 'a quien sea'), pg_temp.anota(:'oid', 'remate', 0), pg_temp.anota(:'oid', 'remate', -2)) as rechazos \\gset
   select ${FILAS} as f1 \\gset
   select pg_temp.anota(:'oid', 'donacion', 1, 'Parroquia San José') as a1 \\gset
   select pg_temp.anota(:'oid', ' Destruccion ', 1, 'Acta 12, la vio Rosa') as a2 \\gset
   select concat_ws(',', :'rechazos', :'f1', :'a1', :'a2', ${FILAS}, ${LEE("por_destino,donacion")}, ${LEE("por_destino,destruccion")});`,
  "P0001|destino_sin_nota,P0001|destino_sin_nota,P0001|destino_sin_nota,P0001|destino_invalido,P0001|destino_cantidad_invalida,P0001|destino_cantidad_invalida,0,OK,OK,2,1,1"
);
caso(
  "A4 el esquema también lo cuida (aunque se salte la función): una donación sin nota, un destino raro, una cantidad 0 y un Deshacer positivo no entran; y lo anotado no se edita ni se borra",
  `${ARMAR}
   select pg_temp.anota(:'oid', 'remate', 1) as a \\gset
   select id as d1 from retail.produccion_segundas_destinos where produccion_id = :'oid' \\gset
   select concat_ws(',',
     pg_temp.intento(format('insert into retail.produccion_segundas_destinos (produccion_id, destino, cantidad, hecho_por) values (%L, %L, 1, %L)', :'oid', 'donacion', :'felipe_p')),
     pg_temp.intento(format('insert into retail.produccion_segundas_destinos (produccion_id, destino, cantidad, hecho_por) values (%L, %L, 1, %L)', :'oid', 'regalo', :'felipe_p')),
     pg_temp.intento(format('insert into retail.produccion_segundas_destinos (produccion_id, destino, cantidad, hecho_por) values (%L, %L, 0, %L)', :'oid', 'remate', :'felipe_p')),
     pg_temp.intento(format('insert into retail.produccion_segundas_destinos (produccion_id, destino, cantidad, deshace_id, hecho_por) values (%L, %L, 1, %L, %L)', :'oid', 'remate', :'d1', :'felipe_p')),
     pg_temp.intento(format('update retail.produccion_segundas_destinos set cantidad = 5 where id = %L', :'d1')),
     pg_temp.intento(format('delete from retail.produccion_segundas_destinos where id = %L', :'d1')));`,
  "23514|,23514|,23514|,23514|,42501|,42501|"
);

// D. DESHACER -------------------------------------------------------------------------------------------------------------------
caso(
  "D1 deshacer devuelve las 2 a por decidir y quita la anotación de la lista; una segunda vez no; el Deshacer mismo no se deshace; uno que no existe tampoco",
  `${ARMAR}
   select pg_temp.anota(:'oid', 'remate', 2, 'feria del sábado') as a \\gset
   select ${RESP("id")} as d1 \\gset
   select pg_temp.deshace(:'d1') as x1 \\gset
   select id as neg from retail.produccion_segundas_destinos where deshace_id = :'d1' \\gset
   select concat_ws(',', :'x1', ${RESP("por_decidir")}, ${RESP("por_destino,remate")}, jsonb_array_length((select r -> 'anotaciones' from pg_temp.respuesta))) as primero \\gset
   select concat_ws(',', pg_temp.deshace(:'d1'), pg_temp.deshace(:'neg'), pg_temp.deshace(gen_random_uuid())) as rechazos \\gset
   select concat_ws(',', :'primero', :'rechazos', ${FILAS},
     (select nota from retail.produccion_segundas_destinos where id = :'neg'),
     (select count(*) from retail.actividad a where a.registro_id = :'oid'::text and a.accion = 'produccion_segundas_destino_deshecho'));`,
  "OK,7,0,0,P0001|deshacer_ya_hecho,P0001|deshacer_origen,P0001|destino_inexistente,2,feria del sábado,1"
);

// T. EL TOKEN -------------------------------------------------------------------------------------------------------------------
caso(
  "T1 un reintento con el mismo token no anota dos veces (responde «repetido» con lo de siempre); el mismo token con otra cosa se rechaza; otro token sí anota",
  `${ARMAR}
   select gen_random_uuid() as tk \\gset
   select pg_temp.anota(:'oid', 'kilo', 2, null, :'tk') as a1 \\gset
   select pg_temp.anota(:'oid', 'kilo', 2, null, :'tk') as a2 \\gset
   select ${RESP("repetido")} as rep, ${RESP("por_decidir")} as pd \\gset
   select ${FILAS} as f1 \\gset
   select pg_temp.anota(:'oid', 'kilo', 3, null, :'tk') as a3 \\gset
   select pg_temp.anota(:'oid', 'kilo', 2, null, gen_random_uuid()) as a4 \\gset
   select concat_ws(',', :'a1', :'a2', :'rep', :'pd', :'f1', :'a3', :'a4', ${FILAS});`,
  "OK,OK,true,5,1,P0001|token_reusado,OK,2"
);

// O. EL ESTADO DE LA ORDEN ------------------------------------------------------------------------------------------------------
caso(
  "O1 una orden anulada rechaza anotar y deshacer, y la lectura dice que no se puede anotar",
  `${ARMAR}
   select pg_temp.anota(:'oid', 'remate', 1) as a \\gset
   select ${RESP("id")} as d1 \\gset
   update retail.producciones set estado = 'anulada' where id = :'oid';
   select concat_ws(',', pg_temp.anota(:'oid', 'remate', 1), pg_temp.deshace(:'d1')) as rechazos \\gset
   select concat_ws(',', :'rechazos', ${LEE("puede_anotar")}, ${FILAS});`,
  "P0001|orden_anulada,P0001|orden_anulada,false,1"
);
caso(
  "O2 una orden ya cerrada (pasó al stock) sí recibe destinos: las segundas se deciden después",
  `${ARMAR}
   update retail.producciones set estado = 'terminada', cantidad_buenas = 8 where id = :'oid';
   select pg_temp.anota(:'oid', 'kilo', 7) as a \\gset
   select concat_ws(',', :'a', ${LEE("estado")}, ${LEE("por_decidir")}, ${LEE("puede_anotar")});`,
  "OK,terminada,0,true"
);

// P. LOS PERMISOS ---------------------------------------------------------------------------------------------------------------
caso(
  "P1 una integrante del Taller con el módulo anota (no solo el líder) y la fila queda a su nombre",
  `${ARMAR}
   ${MICAELA_EN_EL_TALLER}
   ${como(MICAELA)}
   select pg_temp.anota(:'oid', 'remate', 1) as a \\gset
   select concat_ws(',', :'a',
     (select hecho_por = :'micaela_p'::uuid from retail.produccion_segundas_destinos where produccion_id = :'oid'), ${LEE("puede_anotar")});`,
  "OK,t,true"
);
caso(
  "P2 una cuenta sin el módulo Producción no anota ni deshace, y la lectura no le devuelve nada",
  `${ARMAR}
   select pg_temp.anota(:'oid', 'remate', 1) as a \\gset
   select ${RESP("id")} as d1 \\gset
   ${MICAELA_SIN_MODULO}
   ${como(MICAELA)}
   select concat_ws(',', pg_temp.anota(:'oid', 'remate', 1), pg_temp.deshace(:'d1')) as rechazos \\gset
   select concat_ws(',', :'rechazos', coalesce(retail.fn_segundas_de_orden(:'oid')::text, 'nada'), ${FILAS});`,
  "42501|produccion_sin_modulo,42501|produccion_sin_modulo,nada,1"
);
caso(
  "P3 la tabla no se lee ni se escribe directo como authenticated (solo por las funciones)",
  `${ARMAR}
   select pg_temp.anota(:'oid', 'remate', 1) as a \\gset
   set local role authenticated;
   select concat_ws(',',
     split_part(pg_temp.intento('select count(*) from retail.produccion_segundas_destinos'), '|', 1),
     split_part(pg_temp.intento(format('insert into retail.produccion_segundas_destinos (produccion_id, destino, cantidad, hecho_por) values (%L, %L, 1, %L)', :'oid', 'remate', :'felipe_p')), '|', 1),
     split_part(pg_temp.intento('select * from retail.fn_segundas_cuenta(gen_random_uuid())'), '|', 1)) as directo \\gset
   reset role;
   select :'directo';`,
  "42501,42501,42501"
);

console.log(`\n${casos - fallas}/${casos} casos bien`);
process.exit(fallas > 0 ? 1 : 0);
