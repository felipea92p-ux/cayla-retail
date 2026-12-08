#!/usr/bin/env node
/**
 * Prueba de ADR-0734, actividad 5a-1 — una orden del Taller sin tela anotada entra al almacén con costo estimado
 * (`20261208001000_orden_con_costo_estimado.sql`, decisiones 45 a 48).
 *
 * EL PROBLEMA. Sin la tela anotada, el costo de una orden sale sin tela y el candado de la tela no la deja pasar: el 7-dic la orden 6 (156
 * pantalones) llevaba tres semanas fuera del almacén. La salida era que un líder firmara un costo casi cero. Ahora la base estima el costo por
 * prenda con lo que el Taller ya cosió, la orden entra a ese costo y queda «costo por completar».
 *
 * QUÉ CUBRE
 *   M  la migración se vuelve a pegar sin error; la cuenta llama la lectura y la puerta, nunca las piezas internas ni la tabla.
 *   E  el estimado: sin historia no hay; después, del Taller, de la categoría y del modelo, en ese orden; ponderado por prendas; sin contar
 *      muestras, órdenes que pasaron sin tela ni órdenes estimadas sin completar.
 *   G  guardar: entra al stock, al libro del Taller y al diario a la cifra estimada y deja su fila; si la cifra cambió, no guarda nada; no se
 *      ofrece si no hace falta; dos veces, la segunda la encuentra cerrada; lo guarda quien opera el Taller sin ser líder; quien no lo opera, no;
 *      el costo atípico sigue preguntando.
 *   R  revertir una orden estimada deja el estimado revertido y la orden vuelve a pedir su tela; se puede estimar otra vez.
 *   I  la fila no se cambia ni se borra.
 *   C  completar el costo (5a-2, `20261208140000`): la lectura y la vista previa (la tela a costo de sus lotes, PEPS); completar descuenta la tela,
 *      la declara si faltaba, deja el costo real y la diferencia, y la diferencia va al diario del Taller (6919 contra 231) sin tocar el costo de
 *      las prendas; frena si la diferencia cambió; no completa dos veces, ni sin estimado, ni con tela que no alcanza, ni quien no opera el Taller;
 *      una orden completada no se revierte; y desde ahí cuenta para el estimado con su costo real.
 *
 * CÓMO. Cada caso en su transacción con ROLLBACK, con la migración pegada otra vez al empezar (mide esta versión). Las órdenes se abren, avanzan y
 * cierran con las funciones de la pantalla (`abrir_orden_produccion`, `registrar_avance`, `cerrar_produccion_con_motivo`). La base local no trae
 * órdenes cerradas: el promedio solo ve las de cada caso.
 *
 * USO
 *   pnpm pruebas:orden-costo-estimado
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
// La 5a-1 (entrar con estimado) y la 5a-2 (completar el costo), en su orden.
const MIGRACION = ["20261208001000_orden_con_costo_estimado.sql", "20261208140000_completar_el_costo_de_una_orden.sql"]
  .map((m) => readFileSync(join(RAIZ, "supabase", "migrations", m), "utf8").replace(/^set lock_timeout.*$/gm, "").replace(/^reset lock_timeout;$/gm, ""))
  .join("\n");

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
const COMO = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n`;
const COMO_POSTGRES = "reset role;\n";

const ENVOLTURAS = `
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
-- Lo que devuelve una llamada, o {error, hint, msg}.
create function pg_temp.atrapa(p_sql text) returns jsonb language plpgsql as $f$
declare v_r jsonb; v_estado text; v_hint text; v_msg text;
begin
  execute p_sql into v_r;
  return v_r;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint, v_msg = message_text;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end;
$f$;
create function pg_temp.h(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then coalesce(p ->> 'hint', p ->> 'error' || ':' || (p ->> 'msg')) else 'OK' end;
$f$;
create table pg_temp.ultima (id uuid);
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
-- Lo que lee la hoja, en una línea: «hace falta:base:costo:órdenes:prendas».
create function pg_temp.lee(p_oid uuid) returns text language sql as $f$
  select case when x ? 'error' then coalesce(x ->> 'hint', x ->> 'error')
              else concat_ws(':', x ->> 'hace_falta', coalesce(x ->> 'base', '-'), coalesce(x ->> 'costo', '-'), coalesce(x ->> 'ordenes', '-'), coalesce(x ->> 'prendas', '-')) end
    from (select pg_temp.atrapa(format('select retail.fn_costo_estimado_de_la_orden(%L)', p_oid)) as x) y;
$f$;
grant execute on all functions in schema pg_temp to authenticated;
grant all on table pg_temp.ultima to authenticated;
`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
${MIGRACION}
set local search_path = retail, public, extensions;
${ENVOLTURAS}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by nombre limit 1 \\gset
-- Dos modelos de una misma categoría (A y B) y uno de otra (C), cada uno con una talla y color.
select c.id as cat_ab from retail.categorias c
 where (select count(distinct p.id) from retail.productos p where p.categoria_id = c.id and p.es_prueba is not true and p.estado <> 'descontinuado'
          and exists (select 1 from retail.variantes v where v.producto_id = p.id and v.activo)) >= 2
 order by c.nombre limit 1 \\gset
select p.id as prod_a from retail.productos p where p.categoria_id = :'cat_ab' and p.es_prueba is not true and p.estado <> 'descontinuado'
   and exists (select 1 from retail.variantes v where v.producto_id = p.id and v.activo) order by p.created_at, p.id limit 1 \\gset
select p.id as prod_b from retail.productos p where p.categoria_id = :'cat_ab' and p.id <> :'prod_a' and p.es_prueba is not true and p.estado <> 'descontinuado'
   and exists (select 1 from retail.variantes v where v.producto_id = p.id and v.activo) order by p.created_at, p.id limit 1 \\gset
select p.id as prod_c from retail.productos p where p.categoria_id <> :'cat_ab' and p.es_prueba is not true and p.estado <> 'descontinuado'
   and exists (select 1 from retail.variantes v where v.producto_id = p.id and v.activo) order by p.created_at, p.id limit 1 \\gset
select v.id as va from retail.variantes v where v.producto_id = :'prod_a' and v.activo order by v.id limit 1 \\gset
select v.id as vb from retail.variantes v where v.producto_id = :'prod_b' and v.activo order by v.id limit 1 \\gset
select v.id as vc from retail.variantes v where v.producto_id = :'prod_c' and v.activo order by v.id limit 1 \\gset
-- Todas parten en S/ 10 en tienda y en el Taller, con precio de S/ 99: los costos de la prueba quedan dentro de lo normal.
update retail.variantes set costo = 10.00, precio = 99.00 where id in (:'va', :'vb', :'vc');
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen)
select v.id, :'taller', (select coalesce(sum(s.cantidad), 0) from retail.stock s where s.variante_id = v.id and s.ubicacion_id = :'taller'), 10.00, 0, 10.00, 10.00, 'apertura'
  from retail.variantes v where v.id in (:'va', :'vb', :'vc');
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
${COMO(FELIPE)}
`;

const FASE = (clave) => `jsonb_build_object('clave', '${clave}', 'quien', 'taller')`;
const ESPINA = `jsonb_build_array(${FASE("corte")}, ${FASE("costura")}, ${FASE("acabado")})`;
const BUENAS = (v, n) => `jsonb_build_array(jsonb_build_object('variante_id', :'${v}', 'cantidad', '${n}'))`;
const APERTURA = (prod, v, n, muestra) => `jsonb_build_object(
  'ubicacion_id', :'taller', 'producto_id', :'${prod}', 'es_muestra', ${muestra}, 'fecha_entrega', (retail.fn_hoy_lima() + 10)::text,
  'lineas', jsonb_build_array(jsonb_build_object('variante_id', :'${v}', 'cantidad', '${n}')))`;

/** Una orden con sus tres pasos hechos, lista para guardar en el almacén; su id queda en :<id>. */
const ORDEN = (id, prod, v, n, muestra = false) => `
select pg_temp.abre(${APERTURA(prod, v, n, muestra)}, ${ESPINA}) as _abre \\gset
select id as ${id} from pg_temp.ultima \\gset
select retail.registrar_avance(f.id, ${BUENAS(v, n)}, null) as _a from retail.produccion_fases f where f.produccion_id = :'${id}' and f.clave = 'corte' \\gset
select retail.registrar_avance(f.id, ${BUENAS(v, n)}, null) as _b from retail.produccion_fases f where f.produccion_id = :'${id}' and f.clave = 'costura' \\gset
select retail.registrar_avance(f.id, ${BUENAS(v, n)}, null) as _c from retail.produccion_fases f where f.produccion_id = :'${id}' and f.clave = 'acabado' \\gset
`;
/** Cierra una orden con su costo completo (la tela en monto): una orden de la historia. Su resultado queda en :<como>. */
const CIERRA = (id, v, n, total, como = "_cierra") =>
  `select pg_temp.intento(format('select retail.cerrar_produccion_con_motivo(%L, %L::jsonb, ${total}, 0, 0, true, %L)', :'${id}', ${BUENAS(v, n)}, 'motivo de prueba')) as ${como} \\gset\n`;
/** Una orden de la historia, de punta a punta. */
const HISTORIA = (id, prod, v, n, total) => `${ORDEN(id, prod, v, n)}${CIERRA(id, v, n, total)}`;
/** Guardar con el costo estimado; su respuesta (jsonb o {error}) queda en :<como>. */
const ESTIMA = (como, id, v, n, visto, confirma = false) =>
  `select pg_temp.atrapa(format('select retail.cerrar_produccion_con_costo_estimado(%L, %L::jsonb, %s, ${confirma}, %L)', :'${id}', ${BUENAS(v, n)}, ${visto === null ? "'null'" : `'${visto}'`}, ${confirma ? "'Lo revisé con el Taller'" : "null"})) as ${como} \\gset\n`;

/** Una tela en el estante del Taller con dos lotes: 10 m a S/ 5 (el más viejo) y 100 m a S/ 8. Su id queda en :<id>. */
const TELA = (id = "lino") => `${COMO_POSTGRES}insert into retail.insumos (codigo, nombre, tipo, unidad_medida) values ('ZZ-LINO-' || substr(md5(random()::text), 1, 6), 'Lino de prueba', 'tela', 'metro')
  returning id as ${id} \\gset
insert into retail.insumo_lotes (insumo_id, ubicacion_id, cantidad_ingresada, costo_unitario, fecha_ingreso) values (:'${id}', :'taller', 10, 5.00, retail.fn_hoy_lima() - 20)
  returning id as ${id}_l1 \\gset
insert into retail.insumo_lotes (insumo_id, ubicacion_id, cantidad_ingresada, costo_unitario, fecha_ingreso) values (:'${id}', :'taller', 100, 8.00, retail.fn_hoy_lima() - 5)
  returning id as ${id}_l2 \\gset
insert into retail.movimientos_insumo (insumo_id, insumo_lote_id, ubicacion_id, tipo, cantidad, costo_unitario)
  values (:'${id}', :'${id}_l1', :'taller', 'compra', 10, 5.00), (:'${id}', :'${id}_l2', :'taller', 'compra', 100, 8.00);
${COMO(FELIPE)}`;
const TELAS = (id, metros) => `jsonb_build_array(jsonb_build_object('insumo_id', :'${id}', 'usado', '${metros}'))`;
/** Completar el costo; su respuesta (jsonb o {error}) queda en :<como>. */
const COMPLETA = (como, oid, tela, metros, vista) =>
  `select pg_temp.atrapa(format('select retail.completar_costo_de_la_orden(%L, %L::jsonb, %s)', :'${oid}', ${TELAS(tela, metros)}, '${vista}')) as ${como} \\gset\n`;
const SALDO = (tela) => `retail.fn_insumo_saldo_en(:'${tela}', :'taller')`;
/** Una orden de 20 que ya entró con su estimado de S/ 12 (con la historia de una orden de 10 a S/ 12 en el Taller): :hc, :oa. */
const ESTIMADA = `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   ${ESTIMA("_estimada", "oa", "va", 20, "12.00")}`;

const COSTO_TALLER = (v) => `retail.fn_costo_taller(:'${v}', :'taller')`;
const EN_TALLER = (v) => `(select coalesce(sum(s.cantidad), 0) from retail.stock s where s.variante_id = :'${v}' and s.ubicacion_id = :'taller')`;
const ESTADO = (id) => `(select p.estado from retail.producciones p where p.id = :'${id}')`;
const FILAS_ESTIMADO = (id) => `(select count(*) from retail.produccion_costo_estimado e where e.produccion_id = :'${id}')`;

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
  "M1 se vuelve a pegar sin error; la cuenta llama la lectura y la puerta, nunca las piezas internas, y no lee la tabla",
  `${COMO_POSTGRES}${MIGRACION}
   select concat_ws(',',
     has_function_privilege('authenticated', 'retail.fn_costo_estimado_de_la_orden(uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.cerrar_produccion_con_costo_estimado(uuid,jsonb,numeric,boolean,text)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_costo_estimado_produccion(uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_produccion_le_falta_la_tela(uuid)', 'execute'),
     has_table_privilege('authenticated', 'retail.produccion_costo_estimado', 'select'),
     has_table_privilege('authenticated', 'retail.produccion_costo_estimado', 'insert'),
     (select relrowsecurity from pg_class where oid = 'retail.produccion_costo_estimado'::regclass));`,
  "t,t,f,f,f,f,t"
);

// E. EL ESTIMADO -----------------------------------------------------------------------------------------------------------
caso(
  "E1 sin historia no hay estimado; después sale del Taller, de la categoría y del modelo, en ese orden",
  `${ORDEN("oa", "prod_a", "va", 20)}
   select pg_temp.lee(:'oa') as sin_historia \\gset
   ${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   select pg_temp.lee(:'oa') as del_taller \\gset
   ${HISTORIA("hb", "prod_b", "vb", 10, 110)}
   select pg_temp.lee(:'oa') as de_la_categoria \\gset
   ${HISTORIA("ha", "prod_a", "va", 10, 90)}
   select concat_ws(' / ', :'sin_historia', :'del_taller', :'de_la_categoria', pg_temp.lee(:'oa'));`,
  "true:-:-:-:- / true:taller:12.00:1:10 / true:categoria:11.00:1:10 / true:modelo:9.00:1:10"
);

caso(
  "E2 el promedio pesa por prendas: 10 a S/ 12 y 30 a S/ 8 dan S/ 9.00, no S/ 10.00",
  `${HISTORIA("h1", "prod_c", "vc", 10, 120)}
   ${HISTORIA("h2", "prod_c", "vc", 30, 240)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   select pg_temp.lee(:'oa');`,
  "true:taller:9.00:2:40"
);

caso(
  "E3 no cuentan una muestra, una orden que pasó sin tela ni una estimada sin completar",
  `${HISTORIA("h1", "prod_c", "vc", 10, 120)}
   ${ORDEN("mu", "prod_c", "vc", 10, true)}
   select pg_temp.intento(format('select retail.cerrar_produccion_con_motivo(%L, %L::jsonb, 10, 0, 0, true, %L)', :'mu', ${BUENAS("vc", 10)}, 'muestra')) as _mu \\gset
   ${ORDEN("st", "prod_b", "vb", 10)}
   select retail.permitir_pasar_sin_tela(:'st', 'Se cortó con retazos sin registrar') as _permiso \\gset
   ${CIERRA("st", "vb", 10, 20)}
   ${ORDEN("es", "prod_b", "vb", 10)}
   ${ESTIMA("_es", "es", "vb", 10, "12.00")}
   ${ORDEN("oa", "prod_a", "va", 20)}
   select concat_ws(' / ', :'_mu', :'_cierra', pg_temp.h(:'_es'::jsonb), pg_temp.lee(:'oa'));`,
  "OK / OK / OK / true:taller:12.00:1:10"
);

// G. GUARDAR ---------------------------------------------------------------------------------------------------------------
caso(
  "G1 entra al stock, al libro del Taller y al diario a la cifra estimada, deja su fila y la orden ya no pide estimado",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   select ${EN_TALLER("va")} as antes \\gset
   ${ESTIMA("r", "oa", "va", 20, "12.00")}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), :'r'::jsonb ->> 'costo', :'r'::jsonb ->> 'base', :'r'::jsonb ->> 'buenas', ${ESTADO("oa")}, ${EN_TALLER("va")} - :antes,
     -- El Taller ya puede tener esa talla a S/ 10: las 20 entran a 12 y se promedian con lo que había.
     ${COSTO_TALLER("va")} = round((:antes * 10.00 + 240) / (:antes + 20), 2),
     (select h.costo_unitario_nuevo from retail.costo_taller_historial h join retail.movimientos m on m.id = h.movimiento_id where m.produccion_id = :'oa'),
     (select sum(a.debe) from retail.fn_asientos_produccion(retail.fn_hoy_lima(), retail.fn_hoy_lima(), true, null) a
       where a.cuenta = '201' and a.oid in (select m.id from retail.movimientos m where m.produccion_id = :'oa')),
     (select concat_ws(':', e.costo_por_prenda, e.base, e.ordenes, e.prendas, e.buenas, e.estimado_por = :'felipe_p', e.completado_en is null, e.revertido_en is null)
        from retail.produccion_costo_estimado e where e.produccion_id = :'oa'),
     pg_temp.lee(:'oa'));`,
  "OK / 12.00 / taller / 20 / terminada / 20 / t / 12.00 / 240.00 / 12.00:taller:1:10:20:t:t:t / false:-:-:-:-"
);

caso(
  "G2 si la cifra cambió desde que se mostró, no guarda nada y dice la nueva",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   select ${EN_TALLER("va")} as antes \\gset
   ${ESTIMA("r", "oa", "va", 20, "11.00")}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), (:'r'::jsonb ->> 'msg') = 'El costo estimado cambió a S/' || chr(160) || '12.00 mientras mirabas. Revísalo y vuelve a guardar.', ${ESTADO("oa")}, ${FILAS_ESTIMADO("oa")}, ${EN_TALLER("va")} - :antes);`,
  "costo_estimado_cambio / t / en_proceso / 0 / 0"
);

caso(
  "G3 sin historia no guarda, con la frase que dice qué hacer",
  `${ORDEN("oa", "prod_a", "va", 20)}
   ${ESTIMA("r", "oa", "va", 20, null)}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), (:'r'::jsonb ->> 'msg') like '%Anota la tela de esta orden.', ${ESTADO("oa")}, ${FILAS_ESTIMADO("oa")});`,
  "costo_estimado_sin_historia / t / en_proceso / 0"
);

caso(
  "G4 no se ofrece ni se acepta donde no hace falta: una muestra y una orden «ya estaban registradas»",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("mu", "prod_a", "va", 5, true)}
   ${ESTIMA("r1", "mu", "va", 5, "12.00")}
   ${ORDEN("ye", "prod_b", "vb", 5)}
   update retail.producciones set ingreso_al_stock = 'ya_estaba' where id = :'ye';
   ${ESTIMA("r2", "ye", "vb", 5, "12.00")}
   select concat_ws(' / ', pg_temp.lee(:'mu'), pg_temp.h(:'r1'::jsonb), pg_temp.lee(:'ye'), pg_temp.h(:'r2'::jsonb), ${FILAS_ESTIMADO("mu")} + ${FILAS_ESTIMADO("ye")});`,
  "false:-:-:-:- / costo_estimado_no_hace_falta / false:-:-:-:- / costo_estimado_no_hace_falta / 0"
);

caso(
  "G5 dos veces la misma orden: la segunda la encuentra cerrada y no escribe otra fila",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   select ${EN_TALLER("va")} as antes \\gset
   ${ESTIMA("r1", "oa", "va", 20, "12.00")}
   ${ESTIMA("r2", "oa", "va", 20, "12.00")}
   select concat_ws(' / ', pg_temp.h(:'r1'::jsonb), pg_temp.h(:'r2'::jsonb), ${FILAS_ESTIMADO("oa")}, ${EN_TALLER("va")} - :antes);`,
  "OK / orden_cerrada / 1 / 20"
);

caso(
  "G6 la guarda quien opera el Taller sin ser líder; quien no lo opera, no",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   ${COMO_POSTGRES}select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
   insert into retail.roles (nombre) values ('ZZ Prueba estimado ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
   insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'produccion');
   update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';
   ${COMO(MICAELA)}
   select pg_temp.lee(:'oa') as lee_en_trujillo \\gset
   ${ESTIMA("r1", "oa", "va", 20, "12.00")}
   ${COMO_POSTGRES}update retail.colaboradores set ubicacion_asignada_id = :'taller' where persona_id = :'micaela_p';
   ${COMO(MICAELA)}
   ${ESTIMA("r2", "oa", "va", 20, "12.00")}
   ${COMO_POSTGRES}
   select concat_ws(' / ', :'lee_en_trujillo', pg_temp.h(:'r1'::jsonb), pg_temp.h(:'r2'::jsonb),
     (select e.estimado_por = :'micaela_p' from retail.produccion_costo_estimado e where e.produccion_id = :'oa'), ${ESTADO("oa")});`,
  "produccion_sin_taller / produccion_sin_taller / OK / t / terminada"
);

caso(
  "G7 el costo atípico sigue preguntando: sin confirmar no guarda; un líder confirma con su porqué y queda en la nota",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   ${COMO_POSTGRES}update retail.variantes set precio = 11.00 where id = :'va';
   ${COMO(FELIPE)}
   ${ESTIMA("r1", "oa", "va", 20, "12.00")}
   select ${ESTADO("oa")} as tras_r1 \\gset
   select ${FILAS_ESTIMADO("oa")} as filas_r1 \\gset
   ${ESTIMA("r2", "oa", "va", 20, "12.00", true)}
   select concat_ws(' / ', pg_temp.h(:'r1'::jsonb), :'tras_r1', :'filas_r1', pg_temp.h(:'r2'::jsonb), ${ESTADO("oa")},
     (select p.nota like '%Lo revisé con el Taller%' from retail.producciones p where p.id = :'oa'));`,
  "P0001:costo_atipico / en_proceso / 0 / OK / terminada / t"
);

caso(
  "G8 una orden que declaró su tela y no la anotó: el cierre de siempre la frena (ADR-0570); con el estimado entra",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   ${COMO_POSTGRES}insert into retail.insumos (codigo, nombre, tipo, unidad_medida) values ('ZZ-LINO-' || substr(md5(random()::text), 1, 6), 'Lino de prueba', 'tela', 'metro')
     returning id as lino \\gset
   insert into retail.produccion_insumos (produccion_id, insumo_id, consumo_por_prenda, cantidad_plan) values (:'oa', :'lino', 1.2, 24);
   ${COMO(FELIPE)}
   select cardinality(retail.fn_produccion_tela_sin_anotar(:'oa')) as sin_anotar \\gset
   select pg_temp.intento(format('select retail.cerrar_produccion(%L, %L::jsonb, null, null, null, false)', :'oa', ${BUENAS("va", 20)})) as de_siempre \\gset
   select pg_temp.lee(:'oa') as lee \\gset
   ${ESTIMA("r", "oa", "va", 20, "12.00")}
   select concat_ws(' / ', :'sin_anotar', :'de_siempre', :'lee', pg_temp.h(:'r'::jsonb), ${ESTADO("oa")});`,
  "1 / cierre_sin_tela / true:taller:12.00:1:10 / OK / terminada"
);

// R. REVERTIR --------------------------------------------------------------------------------------------------------------
caso(
  "R1 revertir una orden estimada deja su estimado revertido, la orden vuelve a pedir su tela y se puede estimar otra vez",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   select ${EN_TALLER("va")} as antes \\gset
   ${ESTIMA("r1", "oa", "va", 20, "12.00")}
   select pg_temp.intento(format('select retail.revertir_produccion(%L)', :'oa')) as rev \\gset
   select concat_ws(':', ${ESTADO("oa")}, ${EN_TALLER("va")} - :antes, ${COSTO_TALLER("va")},
     (select e.revertido_en is not null and e.revertido_por = :'felipe_p' from retail.produccion_costo_estimado e where e.produccion_id = :'oa'),
     cardinality(retail.fn_produccion_tela_sin_anotar(:'oa')) > 0 or retail.fn_produccion_le_falta_la_tela(:'oa')) as tras \\gset
   select pg_temp.lee(:'oa') as lee \\gset
   ${ESTIMA("r2", "oa", "va", 20, "12.00")}
   select concat_ws(' / ', pg_temp.h(:'r1'::jsonb), :'rev', :'tras', :'lee', pg_temp.h(:'r2'::jsonb), ${FILAS_ESTIMADO("oa")},
     (select count(*) from retail.produccion_costo_estimado e where e.produccion_id = :'oa' and e.revertido_en is null));`,
  "OK / OK / en_proceso:0:10.00:t:t / true:taller:12.00:1:10 / OK / 2 / 1"
);

// I. LA FILA ES HISTORIA ---------------------------------------------------------------------------------------------------
caso(
  "I1 la cifra no se cambia, la fila no se borra y una reversión no se deshace",
  `${HISTORIA("hc", "prod_c", "vc", 10, 120)}
   ${ORDEN("oa", "prod_a", "va", 20)}
   ${ESTIMA("r1", "oa", "va", 20, "12.00")}
   ${COMO_POSTGRES}
   select concat_ws(' / ',
     pg_temp.intento(format('update retail.produccion_costo_estimado set costo_por_prenda = 1 where produccion_id = %L', :'oa')),
     pg_temp.intento(format('delete from retail.produccion_costo_estimado where produccion_id = %L', :'oa')),
     pg_temp.intento(format('update retail.produccion_costo_estimado set revertido_en = now() where produccion_id = %L', :'oa')),
     pg_temp.intento(format('update retail.produccion_costo_estimado set revertido_en = null where produccion_id = %L', :'oa')),
     pg_temp.intento(format('insert into retail.produccion_costo_estimado (produccion_id, costo_por_prenda, base, ordenes, prendas, buenas, estimado_por) values (%L, 12, %L, 1, 10, 20, %L)', :'oa', 'taller', :'felipe_p')),
     pg_temp.intento(format('update retail.produccion_costo_estimado set completado_en = now() where produccion_id = %L', :'oa')));`,
  "costo_estimado_inmutable / costo_estimado_inmutable / OK / costo_estimado_inmutable / OK / 23514:new row for relation \"produccion_costo_estimado\" violates check constraint \"costo_estimado_completado_entero\""
);

// C. COMPLETAR EL COSTO (5a-2) -----------------------------------------------------------------------------------------------
caso(
  "C1 la página lee el estimado por completar y las telas del estante; la vista previa valora por lotes (10 a S/ 5 y 20 a S/ 8) y dice lo que no alcanza",
  `${ESTIMADA}
   ${TELA()}
   select retail.fn_costo_por_completar_de_la_orden(:'oa') as lectura \\gset
   select concat_ws(' / ', :'lectura'::jsonb ->> 'por_completar', :'lectura'::jsonb ->> 'costo_por_prenda', :'lectura'::jsonb ->> 'base', :'lectura'::jsonb ->> 'buenas',
     (select x ->> 'saldo' from jsonb_array_elements(:'lectura'::jsonb -> 'telas') x where x ->> 'insumo_id' = :'lino'),
     (select concat_ws(':', y ->> 'tela', y ->> 'costo_real_por_prenda', y ->> 'diferencia', y ->> 'no_alcanza') from (select retail.fn_completar_costo_vista_previa(:'oa', ${TELAS("lino", 30)}) as y) z),
     (select y ->> 'no_alcanza' from (select retail.fn_completar_costo_vista_previa(:'oa', ${TELAS("lino", 500)}) as y) z),
     round(retail.fn_insumo_valor_peps(:'lino', :'taller', 30), 2));`,
  'true / 12.00 / taller / 20 / 110.000 / 210.00:10.50:-30.00:[] / ["Lino de prueba"] / 210.00'
);

caso(
  "C2 completar descuenta la tela al mismo valor que mostró, la declara, deja el costo real y la diferencia, y el diario lleva la diferencia sin tocar el costo de las prendas",
  `${ESTIMADA}
   ${TELA()}
   select ${COSTO_TALLER("va")} as costo_antes \\gset
   ${COMPLETA("r", "oa", "lino", 30, "-30.00")}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), :'r'::jsonb ->> 'costo_real_por_prenda', :'r'::jsonb ->> 'diferencia', ${SALDO("lino")},
     (select p.costo_tela from retail.producciones p where p.id = :'oa'),
     (select round(sum(mi.cantidad * mi.costo_unitario), 2) from retail.movimientos_insumo mi where mi.produccion_id = :'oa' and mi.tipo = 'consumo'),
     (select concat_ws(':', pi.cantidad_plan, pi.consumo_por_prenda, pi.nota) from retail.produccion_insumos pi where pi.produccion_id = :'oa' and pi.insumo_id = :'lino'),
     (select concat_ws(':', e.costo_real_por_prenda, e.diferencia, e.completado_por = :'felipe_p') from retail.produccion_costo_estimado e where e.produccion_id = :'oa'),
     (select string_agg(a.cuenta || '=' || a.debe || '/' || a.haber, ',' order by a.cuenta)
        from retail.fn_asientos_costo_estimado(retail.fn_hoy_lima(), retail.fn_hoy_lima(), true, null) a),
     (select count(*) from retail.fn_asientos(retail.fn_hoy_lima(), retail.fn_hoy_lima(), null) a where a.regla = 'costo_estimado'),
     ${COSTO_TALLER("va")} = :costo_antes,
     (select p.cuenta from (select retail.fn_costo_por_completar_de_la_orden(:'oa') ->> 'por_completar' as cuenta) p));`,
  "OK / 10.50 / -30.00 / 80.000 / 210.00 / 210.00 / 30.000:1.500:Declarada al completar el costo / 10.50:-30.00:t / 231=30.00/0,6919=0/30.00 / 2 / t / false"
);

caso(
  "C3 si la tela costó más que lo estimado, la 6919 recibe la diferencia (100 m: 10 a S/ 5 y 90 a S/ 8 son S/ 770, S/ 530 más)",
  `${ESTIMADA}
   ${TELA()}
   ${COMPLETA("r", "oa", "lino", 100, "530.00")}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), :'r'::jsonb ->> 'costo_real_por_prenda',
     (select string_agg(a.cuenta || '=' || a.debe || '/' || a.haber, ',' order by a.cuenta)
        from retail.fn_asientos_costo_estimado(retail.fn_hoy_lima(), retail.fn_hoy_lima(), true, null) a));`,
  "OK / 38.50 / 231=0/530.00,6919=530.00/0"
);

caso(
  "C4 si la diferencia cambió desde que se mostró, no completa ni descuenta nada y dice la nueva",
  `${ESTIMADA}
   ${TELA()}
   ${COMPLETA("r", "oa", "lino", 30, "-20.00")}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), (:'r'::jsonb ->> 'msg') = 'La diferencia cambió a S/' || chr(160) || '-30.00 mientras mirabas. Revísala y vuelve a completar.',
     ${SALDO("lino")}, (select p.costo_tela from retail.producciones p where p.id = :'oa'),
     (select e.completado_en is null from retail.produccion_costo_estimado e where e.produccion_id = :'oa'),
     (select count(*) from retail.produccion_insumos pi where pi.produccion_id = :'oa'));`,
  "costo_completar_cambio / t / 110.000 / 0.00 / t / 0"
);

caso(
  "C5 no completa dos veces, ni una orden sin estimado, ni con tela que no alcanza, ni quien no opera el Taller",
  `${ESTIMADA}
   ${TELA()}
   ${COMPLETA("dos_1", "oa", "lino", 30, "-30.00")}
   ${COMPLETA("dos_2", "oa", "lino", 30, "-30.00")}
   ${ORDEN("ob", "prod_b", "vb", 10)}
   ${COMPLETA("sin_estimado", "ob", "lino", 5, "0")}
   ${COMPLETA("sin_estimado_cerrada", "hc", "lino", 5, "0")}
   ${ORDEN("oc", "prod_b", "vb", 10)}
   -- Ya completada, la orden de prod_a cuenta con su costo real para su categoría: S/ 210 / 20 = S/ 10.50.
   ${ESTIMA("_est_c", "oc", "vb", 10, "10.50")}
   ${COMPLETA("no_alcanza", "oc", "lino", 500, "0")}
   ${COMO_POSTGRES}select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
   insert into retail.roles (nombre) values ('ZZ Prueba completar ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
   insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'produccion');
   update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';
   ${COMO(MICAELA)}
   ${COMPLETA("ajena", "oc", "lino", 5, "0")}
   ${COMO_POSTGRES}
   select concat_ws(' / ', pg_temp.h(:'dos_1'::jsonb), pg_temp.h(:'dos_2'::jsonb), pg_temp.h(:'sin_estimado'::jsonb), pg_temp.h(:'sin_estimado_cerrada'::jsonb),
     pg_temp.h(:'_est_c'::jsonb), pg_temp.h(:'no_alcanza'::jsonb), pg_temp.h(:'ajena'::jsonb), ${SALDO("lino")});`,
  "OK / costo_ya_completo / sin_costo_por_completar / sin_costo_por_completar / OK / uso_no_alcanza / produccion_sin_taller / 80.000"
);

caso(
  "C6 una orden con su costo completado no se revierte; y desde ahí cuenta para el estimado con su costo real",
  `${ESTIMADA}
   ${TELA()}
   ${COMPLETA("r", "oa", "lino", 30, "-30.00")}
   select pg_temp.intento(format('select retail.revertir_produccion(%L)', :'oa')) as rev \\gset
   ${ORDEN("ob", "prod_b", "vb", 10)}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb), :'rev', ${ESTADO("oa")}, pg_temp.lee(:'ob'));`,
  // Antes de completarse, la de prod_a no contaba y un pantalón de su categoría salía del Taller (S/ 12). Completada, cuenta con su costo real:
  // de su categoría, S/ 210 / 20 = S/ 10.50.
  "OK / revertir_costo_completado / terminada / true:categoria:10.50:1:20"
);

caso(
  "C8 Estados financieros: la 6919 está en el costo de ventas del Taller, y su lectura por sede dice cuánto de ese costo es el ajuste",
  `${ESTIMADA}
   ${TELA()}
   ${COMPLETA("r", "oa", "lino", 30, "-30.00")}
   select concat_ws(' / ', pg_temp.h(:'r'::jsonb),
     (select string_agg(a.monto::text, ',') from retail.fn_ajuste_costo_estimado_por_sede(retail.fn_hoy_lima(), retail.fn_hoy_lima()) a where a.ubicacion_id = :'taller'),
     (select e.costo_ventas from retail.fn_estado_resultados(retail.fn_hoy_lima(), retail.fn_hoy_lima(), null) e where e.ubicacion_id = :'taller'));`,
  // Sin ventas ese día en el Taller: su costo de ventas es solo el ajuste (−30, la tela costó menos que lo estimado).
  "OK / -30.00 / -30.00"
);

caso(
  "C7 la cuenta llama la lectura, la vista previa y la puerta, nunca el valor por lotes ni los asientos; la cuenta 6919 es costo de ventas",
  `select concat_ws(',',
     has_function_privilege('authenticated', 'retail.fn_costo_por_completar_de_la_orden(uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_completar_costo_vista_previa(uuid,jsonb)', 'execute'),
     has_function_privilege('authenticated', 'retail.completar_costo_de_la_orden(uuid,jsonb,numeric)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_insumo_valor_peps(uuid,uuid,numeric)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_asientos_costo_estimado(date,date,boolean,uuid[])', 'execute'),
     (select k.tipo || ':' || k.seccion_resultados from retail.cuentas k where k.codigo = '6919'));`,
  "t,t,t,f,f,gasto:costo_ventas"
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
