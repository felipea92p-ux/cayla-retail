#!/usr/bin/env node
/**
 * Pruebas del cobro de lo que falta y de las segundas en una Vuelta (ADR-0732, decisión 2 y su ampliación; Felipe 2026-12-03) — migración
 * `20261203213000_faltantes_cobrables_en_la_vuelta.sql`. CAYLA V2.
 *
 * LO QUE VIGILA. Que una vuelta con faltantes no se guarde sin decidir si se le cobra a la maquila la tela y los avíos de esas prendas (y que sin la
 * decisión no quede NADA escrito); que una vuelta sin faltantes no pregunte; que el «sí» baje lo devengado de la fase exactamente en valor × faltantes
 * (y con él el costo de servicios de la orden y lo sin papel de Por pagar) y que el «no» quede anotado con monto 0; que anular la vuelta suelte el
 * cobro; que un reintento con el mismo token no anote dos vueltas ni dos cobros; que decida una integrante del Taller con el módulo y no una cuenta sin
 * él; que la tabla no se lea ni se escriba directo; que lo devengado nunca baje de cero (la orden sigue cerrando); y que `registrar_vuelta` vieja siga
 * igual. Las segundas de una vuelta llevan su PROPIA decisión (S*): sin ella no se guarda (`decidir_segundas`), y el monto suma solo lo que se decidió
 * cobrar de cada una. Lo que vuelve a la maquila para arreglo (R*) no se anota: sigue afuera, deja su nota y se paga una sola vez, cuando vuelve
 * bueno. El valor del material por prenda: la tela consumida neta ÷ cortadas (o el estimado si aún no hay consumo) + los avíos.
 *
 * LA ORDEN DE PRUEBA. 20 prendas de una talla y color. Corte en el Taller, Costura afuera (S/ 8.00 por prenda), Acabado en el Taller. Tela: 1.5 m por
 * prenda, lote de 100 m a S/ 10.00. Avío: 4 botones por prenda, lote de 500 a S/ 0.50. Se consumen 32 m de tela (S/ 320) y se cortan las 20: tela
 * S/ 16.00 por prenda + botones S/ 2.00 = S/ 18.00 por prenda. Sin consumo anotado, el estimado: 1.5 × 10 + 4 × 0.50 = S/ 17.00.
 *
 * USO
 *   node scripts/pruebas/produccion_faltantes_cobrables.mjs                             → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/produccion_faltantes_cobrables.mjs --contenedor supabase_db_x  → contra otro stack
 *   node scripts/pruebas/produccion_faltantes_cobrables.mjs --base otra                 → contra otra base del mismo contenedor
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
const MIGRACION = sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", "20261203213000_faltantes_cobrables_en_la_vuelta.sql"), "utf8"));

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

// Envolturas que nunca abortan el caso. Un error dentro de una envoltura deshace lo que esa llamada escribió (es una subtransacción), igual que lo haría
// la transacción propia de una RPC.
const ENVOLTURAS = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_msg text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint, v_msg = message_text;
  return v_estado || '|' || case when v_hint like 'Grant the required%' then '' else coalesce(v_hint, '') end;
end;
$f$;
create table pg_temp.ultima (id uuid);
create table pg_temp.respuesta (r jsonb);
create function pg_temp.abre(p_apertura jsonb, p_fases jsonb, p_insumos jsonb) returns text language plpgsql as $f$
declare v_fila record;
begin
  for v_fila in select r.id, r.numero from retail.abrir_orden_produccion(p_apertura, p_fases, p_insumos) r loop
    delete from pg_temp.ultima; insert into pg_temp.ultima values (v_fila.id);
    return 'OK';
  end loop;
  return 'SIN_FILA';
end;
$f$;
-- La Vuelta con la decisión: «OK» (y deja la respuesta en pg_temp.respuesta) o «<sqlstate>|<hint>».
create function pg_temp.vuelve(p_fase uuid, p_lineas jsonb, p_cobrar boolean default null, p_token uuid default null, p_cobrar_segundas boolean default null)
returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_r jsonb;
begin
  v_r := retail.registrar_vuelta_con_cobro(p_fase_id => p_fase, p_lineas => p_lineas, p_guia => null, p_nota => null,
                                           p_cobrar_faltantes => p_cobrar, p_cobrar_segundas => p_cobrar_segundas, p_token => p_token);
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
insert into retail.proveedores_produccion (nombre, rubro) values ('Costura Cobro Prueba', 'maquila') returning id as maquila \\gset
insert into retail.insumos (codigo, nombre, tipo, unidad_medida, merma_pct) values ('CF-TELA', 'Tela Cobro Prueba', 'tela', 'metro', 0) returning id as tela \\gset
insert into retail.insumos (codigo, nombre, tipo, unidad_medida, merma_pct) values ('CF-BOTON', 'Botón Cobro Prueba', 'avio', 'unidad', 0) returning id as boton \\gset
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by nombre limit 1 \\gset
select p.id as prod from retail.productos p
  where p.es_prueba is not true and p.estado <> 'descontinuado'
    and (select count(*) from retail.variantes v where v.producto_id = p.id and v.activo and v.color_codigo is not null) >= 1
  order by p.created_at limit 1 \\gset
select v.id as v1 from retail.variantes v where v.producto_id = :'prod' and v.activo and v.color_codigo is not null order by v.id limit 1 \\gset
update retail.variantes set costo = 30.00 where id = :'v1';
insert into retail.insumo_lotes (insumo_id, ubicacion_id, cantidad_ingresada, costo_unitario, origen) values (:'tela', :'taller', 100, 10.00, 'compra') returning id as lote_tela \\gset
insert into retail.movimientos_insumo (insumo_id, insumo_lote_id, ubicacion_id, tipo, cantidad, costo_unitario, usuario_id)
  values (:'tela', :'lote_tela', :'taller', 'compra', 100, 10.00, :'felipe_p');
insert into retail.insumo_lotes (insumo_id, ubicacion_id, cantidad_ingresada, costo_unitario, origen) values (:'boton', :'taller', 500, 0.50, 'compra') returning id as lote_boton \\gset
insert into retail.movimientos_insumo (insumo_id, insumo_lote_id, ubicacion_id, tipo, cantidad, costo_unitario, usuario_id)
  values (:'boton', :'lote_boton', :'taller', 'compra', 500, 0.50, :'felipe_p');
${como(FELIPE)}
`;

const FASE = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(", ")})`;
const TALLER = (clave) => FASE({ clave: `'${clave}'`, quien: `'taller'` });
const COSTURA = FASE({ clave: `'costura'`, quien: `'servicio'`, proveedor_id: `:'maquila'`, tarifa_prenda: `'8.00'` });
const APERTURA = `jsonb_build_object('ubicacion_id', :'taller', 'producto_id', :'prod', 'es_muestra', false, 'fecha_entrega', (retail.fn_hoy_lima() + 10)::text,
  'lineas', jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', '20')))`;
const INSUMOS = `jsonb_build_array(jsonb_build_object('insumo_id', :'tela', 'consumo_por_prenda', '1.5'), jsonb_build_object('insumo_id', :'boton', 'consumo_por_prenda', '4'))`;
const L = (n) => `jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', '${n}'))`;
const VL = (buenas, faltantes, segundas = 0) =>
  `jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'buenas', '${buenas}', 'faltantes', '${faltantes}', 'segundas', '${segundas}', 'motivo', ${faltantes + segundas > 0 ? "'se perdieron o vinieron falladas'" : "null"}))`;

/** La orden abierta, con su tela consumida (o no) y el corte hecho: deja :oid, :f_corte, :f_cost y :f_acab. */
const ABRIR = ({ consumir = true } = {}) => `select pg_temp.abre(${APERTURA}, jsonb_build_array(${TALLER("corte")}, ${COSTURA}, ${TALLER("acabado")}), ${INSUMOS}) as r \\gset
   select id as oid from pg_temp.ultima \\gset
   select id as f_corte from retail.produccion_fases where produccion_id = :'oid' and clave = 'corte' \\gset
   select id as f_cost from retail.produccion_fases where produccion_id = :'oid' and clave = 'costura' \\gset
   select id as f_acab from retail.produccion_fases where produccion_id = :'oid' and clave = 'acabado' \\gset
   ${consumir ? "select retail.registrar_consumo_insumo(:'oid', :'tela', 32, 'tendido') as _c \\gset" : ""}
   select retail.registrar_avance(:'f_corte', ${L(20)}, null) as _a \\gset`;
const SALE = (n) => `select retail.registrar_salida(:'f_cost', ${L(n)}, null, null) as _s \\gset`;
/** Un campo de la fase de Costura en la lectura de las fases. */
const COSTURA_DICE = (campo) => `(select f ->> '${campo}' from jsonb_array_elements(retail.fn_fases_de_orden(:'oid')) f where f ->> 'clave' = 'costura')`;
const COBROS = `(select count(*) from retail.produccion_vuelta_cobros where fase_id = :'f_cost')`;
const VUELTAS = `(select count(*) from retail.produccion_vueltas where fase_id = :'f_cost')`;
// faltantes/cobrar_faltantes/segundas/cobrar_segundas/valor/monto («-» donde no hay decisión porque no hay prendas de eso).
const COBRO = `(select concat_ws('/', faltantes, coalesce(cobrar_faltantes::text, '-'), segundas, coalesce(cobrar_segundas::text, '-'), valor_por_prenda, monto)
  from retail.produccion_vuelta_cobros where fase_id = :'f_cost' order by created_at desc limit 1)`;
const POR_PAGAR = `coalesce((select concat_ws('/', s.devengado, s.documentado, s.falta) from retail.fn_servicios_por_pagar() s where s.fase_id = :'f_cost'), 'nada')`;
const RESPUESTA = (ruta) => `(select r #>> '{${ruta}}' from pg_temp.respuesta)`;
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
  "M1 la migración se vuelve a cargar sin error (idempotente): la tabla con RLS y sin permisos para la cuenta, una función de cada una, registrar_vuelta sigue siendo una, y las nuevas no se llaman sin sesión",
  `${MIGRACION}
   set local search_path = retail, public, extensions;
   select concat_ws(',',
     (select relrowsecurity from pg_class where oid = 'retail.produccion_vuelta_cobros'::regclass),
     (select count(*) from pg_policies where schemaname = 'retail' and tablename = 'produccion_vuelta_cobros'),
     has_table_privilege('authenticated', 'retail.produccion_vuelta_cobros', 'select'),
     has_table_privilege('authenticated', 'retail.produccion_vuelta_cobros', 'insert'),
     has_table_privilege('anon', 'retail.produccion_vuelta_cobros', 'select'),
     (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'retail' and p.proname in ('registrar_vuelta_con_cobro', 'fn_valor_material_por_prenda', 'registrar_vuelta', 'fn_fases_de_orden')),
     has_function_privilege('authenticated', 'retail.registrar_vuelta_con_cobro(uuid, jsonb, text, text, boolean, boolean, uuid)', 'execute'),
     has_function_privilege('anon', 'retail.registrar_vuelta_con_cobro(uuid, jsonb, text, text, boolean, boolean, uuid)', 'execute'),
     has_function_privilege('authenticated', 'retail.fn_valor_material_por_prenda(uuid)', 'execute'),
     has_function_privilege('anon', 'retail.fn_valor_material_por_prenda(uuid)', 'execute'),
     (select count(*) from pg_trigger where tgrelid = 'retail.produccion_vuelta_cobros'::regclass and tgname = 'produccion_vuelta_cobros_inmutable'));`,
  "t,0,f,f,f,4,t,f,t,f,1"
);
caso(
  "M2 la pantalla la llama con sus nombres de parámetros (p_fase_id, p_lineas, p_guia, p_nota, p_cobrar_faltantes, p_cobrar_segundas, p_token): el plan se arma",
  `select count(*) > 0 from (select 1) x where exists (select 1);
   explain (costs off) select retail.registrar_vuelta_con_cobro(p_fase_id => gen_random_uuid(), p_lineas => '[]'::jsonb, p_guia => null, p_nota => null,
     p_cobrar_faltantes => true, p_cobrar_segundas => false, p_token => gen_random_uuid()) \\g /dev/null
   select 'plan';`,
  "plan"
);

// V. EL VALOR DEL MATERIAL POR PRENDA -------------------------------------------------------------------------------------------
caso(
  "V1 sin tela consumida, el estimado (1.5 m × S/ 10 + 4 botones × S/ 0.50 = 17.00); con 32 m consumidos para 20 cortadas, 320 ÷ 20 + 2 = 18.00",
  `${ABRIR({ consumir: false })}
   select retail.fn_valor_material_por_prenda(:'oid') as estimado \\gset
   select retail.registrar_consumo_insumo(:'oid', :'tela', 32, 'tendido') as _c \\gset
   select concat_ws(',', :'estimado', retail.fn_valor_material_por_prenda(:'oid'));`,
  "17.00,18.00"
);
caso(
  "V2 quien no ve los costos del Taller (sin el módulo) recibe null; una integrante del Taller con el módulo ve el valor",
  `${ABRIR()}
   ${MICAELA_SIN_MODULO}
   ${como(MICAELA)}
   select coalesce(retail.fn_valor_material_por_prenda(:'oid')::text, 'NULL') as sin \\gset
   ${MICAELA_EN_EL_TALLER}
   ${como(MICAELA)}
   select concat_ws(',', :'sin', retail.fn_valor_material_por_prenda(:'oid'));`,
  "NULL,18.00"
);

// A. LA VUELTA Y SU DECISIÓN ----------------------------------------------------------------------------------------------------
caso(
  "A1 una vuelta sin faltantes no pide decisión: se guarda, no deja fila de cobro y se debe lo de siempre (20 × 8.00)",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(20, 0)}) as r \\gset
   select concat_ws(',', :'r', ${COBROS}, ${COSTURA_DICE("devengado")}, ${COSTURA_DICE("cobrado")}, coalesce(${RESPUESTA("cobro")}, 'sin_cobro'));`,
  "OK,0,160.00,0,sin_cobro"
);
caso(
  "A2 con faltantes y sin decisión no se guarda NADA (decidir_faltantes): ni la vuelta, ni sus prendas, ni el cobro, ni el token, ni Actividad",
  `${ABRIR()}
   ${SALE(20)}
   select count(*) as av0 from retail.produccion_avances where fase_id = :'f_cost' \\gset
   -- Los tokens se cuentan como diferencia: la base puede traer vueltas reales de antes (un banco de pruebas usado desde el navegador).
   select count(*) as tk0 from retail.intentos_con_token where operacion = 'registrar_vuelta_con_cobro' \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(18, 2)}, null, gen_random_uuid()) as r \\gset
   select concat_ws(',', :'r', ${VUELTAS}, (select count(*) from retail.produccion_avances where fase_id = :'f_cost') - :'av0', ${COBROS},
     (select count(*) from retail.intentos_con_token where operacion = 'registrar_vuelta_con_cobro') - :'tk0',
     (select count(*) from retail.actividad a where a.registro_id = :'oid' and a.accion in ('produccion_vuelta', 'produccion_vuelta_cobro')),
     ${COSTURA_DICE("afuera")});`,
  "P0001|decidir_faltantes,0,0,0,0,0,20"
);
caso(
  "A3 «sí»: la fila congela 2 × 18.00 = 36.00 a nombre de quien decidió; lo devengado baja de 144.00 a 108.00, igual el costo de servicios y lo sin papel; Actividad sin montos",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(18, 2)}, true, gen_random_uuid()) as r \\gset
   select concat_ws(',', :'r', ${COBRO},
     (select decidido_por = :'felipe_p' from retail.produccion_vuelta_cobros where fase_id = :'f_cost'),
     ${COSTURA_DICE("devengado")}, ${COSTURA_DICE("cobrado")}, retail.fn_costo_servicios_orden(:'oid'), ${POR_PAGAR},
     ${RESPUESTA("cobro,monto")}, ${RESPUESTA("repetido")},
     (select f ->> 'devengado' from pg_temp.respuesta, jsonb_array_elements(r -> 'fases') f where f ->> 'clave' = 'costura'),
     (select count(*) from retail.actividad a where a.registro_id = :'oid' and a.accion = 'produccion_vuelta_cobro'
        and a.descripcion like 'decidió cobrarle la tela y los avíos de 2 prendas que faltaron a Costura Cobro Prueba en %' and a.descripcion not like '%S/%'
        and not (a.detalle ? 'monto')));`,
  "OK,2/true/0/-/18.00/36.00,t,108.00,36.00,108.00,108.00/0/108.00,36.00,false,108.00,1"
);
caso(
  "A4 «no»: la fila queda con monto 0 (y el valor que tenía) y lo devengado no cambia (18 × 8.00 = 144.00)",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(18, 2)}, false) as r \\gset
   select concat_ws(',', :'r', ${COBRO}, ${COSTURA_DICE("devengado")}, ${COSTURA_DICE("cobrado")}, retail.fn_costo_servicios_orden(:'oid'),
     (select count(*) from retail.actividad a where a.registro_id = :'oid' and a.accion = 'produccion_vuelta_cobro' and a.descripcion like 'decidió no cobrarle%'));`,
  "OK,2/false/0/-/18.00/0.00,144.00,0.00,144.00,1"
);
caso(
  "A5 anular la vuelta suelta su cobro: dos vueltas (9 buenas + 1 faltante cobrado, luego 10 buenas) deben 19 × 8 − 18 = 134.00; anulada la primera, 10 × 8 = 80.00 y nada cobrado, y la fila del cobro sigue ahí",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true) as r1 \\gset
   select (select vuelta_id from retail.produccion_vuelta_cobros where fase_id = :'f_cost') as vuelta1 \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(10, 0)}) as r2 \\gset
   select ${COSTURA_DICE("devengado")} as antes \\gset
   select retail.anular_vuelta(:'vuelta1', 'se anotó mal') as _an \\gset
   select concat_ws(',', :'r1', :'r2', :'antes', ${COSTURA_DICE("devengado")}, ${COSTURA_DICE("cobrado")}, ${COBROS}, retail.fn_costo_servicios_orden(:'oid'));`,
  "OK,OK,134.00,80.00,0,1,80.00"
);
caso(
  "A6 el mismo token dos veces (se cortó la red): la segunda devuelve «repetido» y no anota otra vuelta ni otro cobro; el mismo token con otra decisión, token_reusado",
  `${ABRIR()}
   ${SALE(20)}
   select gen_random_uuid() as tk \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true, :'tk') as r1 \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true, :'tk') as r2 \\gset
   select ${RESPUESTA("repetido")} as rep \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, false, :'tk') as r3 \\gset
   select concat_ws(',', :'r1', :'r2', :'rep', :'r3', ${VUELTAS}, ${COBROS}, ${COSTURA_DICE("devengado")});`,
  "OK,OK,true,P0001|token_reusado,1,1,54.00"
);
caso(
  "A7 una integrante del Taller con el módulo decide (la fila queda a su nombre); una cuenta sin el módulo no puede (produccion_sin_modulo) y no deja nada",
  `${ABRIR()}
   ${SALE(20)}
   ${MICAELA_SIN_MODULO}
   ${como(MICAELA)}
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true) as sin \\gset
   select ${COBROS} as cobros_sin \\gset
   ${MICAELA_EN_EL_TALLER}
   ${como(MICAELA)}
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true) as con \\gset
   select concat_ws(',', :'sin', :'cobros_sin', :'con', ${COBRO}, (select decidido_por = :'micaela_p' from retail.produccion_vuelta_cobros where fase_id = :'f_cost'));`,
  "42501|produccion_sin_modulo,0,OK,1/true/0/-/18.00/18.00,t"
);
caso(
  "A8 la tabla no se lee ni se escribe directo con la llave de la cuenta (permiso negado a leer, agregar, cambiar y borrar)",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true) as r \\gset
   set local role authenticated;
   select concat_ws(',',
     pg_temp.intento('select count(*) from retail.produccion_vuelta_cobros'),
     pg_temp.intento(format('insert into retail.produccion_vuelta_cobros (vuelta_id, fase_id, faltantes, cobrar_faltantes, valor_por_prenda, monto, decidido_por) select vuelta_id, fase_id, 1, false, 0, 0, decidido_por from retail.produccion_vuelta_cobros')),
     pg_temp.intento('update retail.produccion_vuelta_cobros set monto = 0'),
     pg_temp.intento('delete from retail.produccion_vuelta_cobros')) as directo \\gset
   reset role;
   select concat_ws(',', :'r', :'directo', ${COBRO});`,
  "OK,42501|,42501|,42501|,42501|,1/true/0/-/18.00/18.00"
);
caso(
  "A9 lo decidido no se edita ni se borra, ni siquiera desde una función de la base (el disparador de lo anotado en una orden)",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true) as r \\gset
   select concat_ws(',', :'r',
     pg_temp.intento('update retail.produccion_vuelta_cobros set monto = 0'),
     pg_temp.intento('delete from retail.produccion_vuelta_cobros'), ${COBRO});`,
  "OK,42501|,42501|,1/true/0/-/18.00/18.00"
);
caso(
  "A10 registrar_vuelta vieja sigue igual: guarda los faltantes sin pedir decisión y sin cobro (144.00)",
  `${ABRIR()}
   ${SALE(20)}
   select retail.registrar_vuelta(:'f_cost', ${VL(18, 2)}, null, null) as _v \\gset
   select concat_ws(',', ${VUELTAS}, ${COBROS}, ${COSTURA_DICE("devengado")}, ${COSTURA_DICE("faltantes")});`,
  "1,0,144.00,2"
);
caso(
  "A11 lo decidido queda congelado: consumir más tela después no cambia un cobro ya anotado (sí cambia el valor de la próxima decisión)",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(9, 1)}, true) as r \\gset
   select retail.registrar_consumo_insumo(:'oid', :'tela', 8, 'retazo') as _c \\gset
   select concat_ws(',', :'r', ${COBRO}, retail.fn_valor_material_por_prenda(:'oid'));`,
  "OK,1/true/0/-/18.00/18.00,22.00"
);

// S. LAS SEGUNDAS, CON SU PROPIA DECISIÓN -------------------------------------------------------------------------------------
caso(
  "S1 con segundas y sin su decisión no se guarda NADA (decidir_segundas), aunque los faltantes sí estén decididos; con solo segundas no se pide la de faltantes",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(16, 2, 2)}, true, gen_random_uuid(), null) as r1 \\gset
   select concat_ws(',', :'r1', ${VUELTAS}, ${COBROS}) as antes \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(18, 0, 2)}, null, gen_random_uuid(), false) as r2 \\gset
   select concat_ws(',', :'antes', :'r2', ${COBRO}, ${COSTURA_DICE("devengado")});`,
  "P0001|decidir_segundas,0,0,OK,0/-/2/false/18.00/0.00,144.00"
);
caso(
  "S2 cada decisión cobra lo suyo: faltantes sí y segundas no = 2 × 18; faltantes no y segundas sí = 3 × 18; las dos = 5 × 18 (lo devengado baja en eso)",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(1, 2, 3)}, true, gen_random_uuid(), false) as r1 \\gset
   select ${COBRO} as c1 \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(1, 2, 3)}, false, gen_random_uuid(), true) as r2 \\gset
   select ${COBRO} as c2 \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(2, 2, 3)}, true, gen_random_uuid(), true) as r3 \\gset
   select concat_ws(',', :'r1', :'c1', :'r2', :'c2', :'r3', ${COBRO}, ${COSTURA_DICE("cobrado")}, ${COSTURA_DICE("devengado")});`,
  // cobrado 36 + 54 + 90 = 180; bruto 4 buenas × 8 = 32 → lo devengado queda en 0 (no baja de cero).
  "OK,2/true/3/false/18.00/36.00,OK,2/false/3/true/18.00/54.00,OK,2/true/3/true/18.00/90.00,180.00,0"
);
caso(
  "S3 Actividad dice las dos decisiones, sin montos; la respuesta trae las dos",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(15, 2, 3)}, true, gen_random_uuid(), false) as r \\gset
   select concat_ws(',', :'r', ${RESPUESTA("cobro,cobrar_faltantes")}, ${RESPUESTA("cobro,cobrar_segundas")}, ${RESPUESTA("cobro,monto")},
     (select count(*) from retail.actividad a where a.registro_id = :'oid' and a.accion = 'produccion_vuelta_cobro'
        and a.descripcion like 'decidió cobrarle la tela y los avíos de 2 prendas que faltaron y no cobrarle la tela y los avíos de 3 segundas a Costura Cobro Prueba en %'
        and a.descripcion not like '%S/%' and not (a.detalle ? 'monto')));`,
  "OK,true,false,36.00,1"
);
caso(
  "S4 la fila no acepta una decisión sin prendas ni prendas sin decisión (CHECK), ni un monto que no sea la cuenta",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(18, 0, 2)}, null, gen_random_uuid(), true) as r \\gset
   alter table retail.produccion_vuelta_cobros disable trigger produccion_vuelta_cobros_inmutable;
   select concat_ws(',', :'r',
     pg_temp.intento('update retail.produccion_vuelta_cobros set cobrar_segundas = null'),
     pg_temp.intento('update retail.produccion_vuelta_cobros set cobrar_faltantes = true'),
     pg_temp.intento('update retail.produccion_vuelta_cobros set monto = 0'));`,
  "OK,23514|,23514|,23514|"
);

// R. VUELVEN A ARREGLO (Felipe 2026-12-03): no se anotan, siguen afuera y se pagan una sola vez, cuando vuelven buenas ----------
caso(
  "R1 de 20 afuera: 15 buenas, 2 faltaron (no se cobran) y 3 vuelven a arreglo, que no se anotan y solo dejan la nota; quedan 3 afuera y se deben 15 × 8.00; cuando vuelven buenas se deben 18 × 8.00, no 21",
  `${ABRIR()}
   ${SALE(20)}
   select retail.registrar_vuelta_con_cobro(p_fase_id => :'f_cost', p_lineas => ${VL(15, 2)}, p_nota => '3 vuelven para arreglo',
     p_cobrar_faltantes => false, p_token => gen_random_uuid()) as _v1 \\gset
   select concat_ws('/', ${COSTURA_DICE("afuera")}, ${COSTURA_DICE("devengado")},
     (select v.nota from retail.produccion_vueltas v where v.fase_id = :'f_cost' order by v.created_at desc limit 1)) as primera \\gset
   select pg_temp.vuelve(:'f_cost', ${VL(3, 0)}) as r2 \\gset
   select concat_ws(',', :'primera', :'r2', ${COSTURA_DICE("afuera")}, ${COSTURA_DICE("devengado")}, ${COBRO});`,
  "3/120.00/3 vuelven para arreglo,OK,0,144.00,2/false/0/-/18.00/0.00"
);

// Z. LO DEVENGADO NUNCA BAJA DE CERO --------------------------------------------------------------------------------------------
caso(
  "Z1 2 buenas y 18 faltantes cobradas (18 × 18.00 = 324.00 contra 16.00 que se le debía): lo devengado queda en 0, no en negativo, y la orden cierra con costo de servicios 0",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(2, 18)}, true) as r \\gset
   select retail.registrar_avance(:'f_acab', ${L(2)}, null) as _ac \\gset
   select pg_temp.intento(format('select retail.cerrar_produccion_con_motivo(%L, %L::jsonb, null, null, null, true, %L)', :'oid',
     jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', 2))::text, 'motivo de prueba')) as cierre \\gset
   select concat_ws(',', :'r', ${COBRO}, ${COSTURA_DICE("devengado")}, ${COSTURA_DICE("cobrado")}, :'cierre',
     (select concat_ws('/', estado, costo_maquila) from retail.producciones where id = :'oid'));`,
  "OK,18/true/0/-/18.00/324.00,0,324.00,SIN_ERROR,terminada/0.00"
);

// F. POR PAGAR, HOY (para la decisión de Finanzas; ADR-0732 «Se rompe si») ------------------------------------------------------
caso(
  "F1 hoy: con el cobro (108.00 sin papel) y una factura de la maquila por el total sin descontar (144.00), la fase sale de Por pagar (108 − 144 < 0) y la factura queda con su saldo de 144.00",
  `${ABRIR()}
   ${SALE(20)}
   select pg_temp.vuelve(:'f_cost', ${VL(18, 2)}, true) as r \\gset
   select ${POR_PAGAR} as antes \\gset
   insert into retail.comprobantes_produccion (proveedor_id, tipo, serie, numero, condicion, fecha_vencimiento, subtotal, igv, total)
     values (:'maquila', 'factura', 'F001', '91', 'credito', retail.fn_hoy_lima() + 7, 144, 0, 144) returning id as comp \\gset
   insert into retail.comprobantes_produccion_items (comprobante_id, descripcion, cantidad, costo_unitario, fase_id) values (:'comp', 'Costura', 1, 144, :'f_cost');
   select concat_ws(',', :'r', :'antes', ${POR_PAGAR},
     (select d.saldo from retail.fn_deuda_consolidada() d where d.origen = 'produccion' and d.proveedor_id = :'maquila'));`,
  "OK,108.00/0/108.00,nada,144.00"
);

console.log(`\n${casos - fallas}/${casos} casos bien`);
process.exit(fallas > 0 ? 1 : 0);
