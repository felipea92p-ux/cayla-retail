#!/usr/bin/env node
/**
 * Pruebas de «los avíos salen del estante al anotar Terminé del Habilitado» (Felipe, 2026-12-03) — migración
 * `20261203212000_avios_salen_al_habilitar.sql`. CAYLA V2.
 *
 * LO QUE VIGILA. Que habilitar N prendas saque del estante el kit de N (consumo por prenda × habilitadas de ese color, redondeado como el cierre),
 * el lote más antiguo primero; que habilitar más saque solo lo nuevo; que un estante corto saque lo que hay y lo diga, sin frenar; que el «Deshacer»
 * del aviso devuelva cada avío a su lote y deje el estante como estaba; que el cierre no descuente dos veces y que una orden sin Habilitado (o con el
 * Habilitado afuera) siga descontando al cerrar; que un reintento con el mismo token no descuente dos veces; y que todo camino que baja las habilitadas
 * («Deshacer» suelto, «Eliminar», «Corregir») devuelva su parte, y «Restaurar» la vuelva a sacar.
 *
 * USO
 *   node scripts/pruebas/produccion_avios_al_habilitar.mjs                             → contra el stack local compartido (todo con ROLLBACK)
 *   node scripts/pruebas/produccion_avios_al_habilitar.mjs --contenedor supabase_db_x  → contra otro stack
 *   node scripts/pruebas/produccion_avios_al_habilitar.mjs --base otra                 → contra otra base del mismo contenedor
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
const MIGRACION = sinCandadosDePegado(readFileSync(join(RAIZ, "supabase", "migrations", "20261203212000_avios_salen_al_habilitar.sql"), "utf8"));

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // Integrante de Tienda Trujillo (seed)

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const como = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n`;

// Envolturas que nunca abortan el caso: «SIN_ERROR» o «<sqlstate>|<hint>|<mensaje>» (una subtransacción: el error deshace lo que esa llamada escribió).
const ENVOLTURAS = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_msg text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint, v_msg = message_text;
  return v_estado || '|' || coalesce(v_hint, '') || '|' || v_msg;
end;
$f$;
create function pg_temp.eh(p text) returns text language sql as $f$ select split_part(p, '|', 1) || '|' || split_part(p, '|', 2) $f$;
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
-- «Terminé» como lo manda la pantalla: con token. Devuelve la respuesta entera (jsonb como texto).
create function pg_temp.termine(p_fase uuid, p_lineas jsonb, p_token uuid default gen_random_uuid(), p_fallas jsonb default null) returns jsonb language sql as $f$
  select retail.anotar_termine_con_tela(p_fase, p_lineas, null, null, p_fallas, null, p_token)
$f$;
-- «Deshacer» del aviso, con los ids que devolvió el envío.
create function pg_temp.deshace(p_r jsonb) returns text language plpgsql as $f$
declare v_estado text; v_hint text; v_msg text;
begin
  perform retail.deshacer_termine(
    array(select jsonb_array_elements_text(p_r -> 'avance_ids')::uuid),
    array(select jsonb_array_elements_text(p_r -> 'falla_ids')::uuid),
    array(select jsonb_array_elements_text(p_r -> 'consumo_ids')::uuid));
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint, v_msg = message_text;
  return v_estado || '|' || coalesce(v_hint, '') || '|' || v_msg;
end;
$f$;
-- Lo que dice la respuesta de un avío: «cantidad/falto».
create function pg_temp.salio(p_r jsonb, p_avio uuid) returns text language sql as $f$
  select coalesce((select (x ->> 'cantidad') || '/' || (x ->> 'falto') from jsonb_array_elements(p_r -> 'avios') x where (x ->> 'insumo_id')::uuid = p_avio), '-')
$f$;
-- El neto consumido de un avío en una orden y el saldo de un lote.
create function pg_temp.neto(p_oid uuid, p_avio uuid) returns numeric language sql as $f$
  select coalesce(sum(case when mi.tipo = 'consumo' then mi.cantidad else -mi.cantidad end), 0)::numeric(12,3)
    from retail.movimientos_insumo mi where mi.produccion_id = p_oid and mi.insumo_id = p_avio and mi.tipo in ('consumo', 'devolucion')
$f$;
create function pg_temp.saldo_lote(p_lote uuid) returns numeric language sql as $f$
  select (l.cantidad_ingresada
          - coalesce((select sum(m.cantidad) from retail.movimientos_insumo m where m.insumo_lote_id = l.id and m.tipo in ('consumo', 'merma')), 0)
          + coalesce((select sum(m.cantidad) from retail.movimientos_insumo m where m.insumo_lote_id = l.id and m.tipo = 'devolucion'), 0))::numeric(12,3)
    from retail.insumo_lotes l where l.id = p_lote
$f$;
`;

// Datos propios: un modelo del seed con dos colores (v1 y v2), el Taller, un Botón solo del color de v1 (1 por prenda) en DOS lotes (el viejo, chico y a
// S/ 1; el nuevo, a S/ 2) y una Etiqueta para toda la orden (media por prenda: se redondea hacia arriba).
const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
${MIGRACION}
set local search_path = retail, public, extensions;
${ENVOLTURAS}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by nombre limit 1 \\gset
select p.id as prod from retail.productos p
  where p.es_prueba is not true and p.estado <> 'descontinuado'
    and (select count(distinct v.color_codigo) from retail.variantes v where v.producto_id = p.id and v.activo and v.color_codigo is not null) >= 2
  order by p.created_at limit 1 \\gset
select v.id as v1, v.color_codigo as c1 from retail.variantes v where v.producto_id = :'prod' and v.activo and v.color_codigo is not null order by v.color_codigo, v.id limit 1 \\gset
select v.id as v2 from retail.variantes v where v.producto_id = :'prod' and v.activo and v.color_codigo is not null and v.color_codigo <> :'c1' order by v.color_codigo, v.id limit 1 \\gset
update retail.variantes set costo = 8.00 where id in (:'v1', :'v2');
insert into retail.proveedores_produccion (nombre, rubro) values ('Habilitado Prueba Avíos', 'maquila') returning id as maquila \\gset
${como(FELIPE)}
insert into retail.insumos (codigo, nombre, tipo, unidad_medida) values ('AV-BOT-PRUEBA', 'Botón prueba', 'avio', 'unidad') returning id as boton \\gset
insert into retail.insumos (codigo, nombre, tipo, unidad_medida) values ('AV-ETI-PRUEBA', 'Etiqueta prueba', 'avio', 'unidad') returning id as etiqueta \\gset
`;

/** El estante: :lote_viejo (Botón, 5 a S/ 1, de hace 10 días) y :lote_nuevo (Botón, :n a S/ 2, de hoy); :lote_eti (Etiqueta, 100). */
const ESTANTE = (botonesNuevos = 100) => `
select retail.recibir_insumo(:'boton', :'taller', 5::numeric, 5::numeric, p_origen => 'saldo_inicial') as lote_viejo \\gset
update retail.insumo_lotes set fecha_ingreso = current_date - 10 where id = :'lote_viejo';
${botonesNuevos > 0 ? `select retail.recibir_insumo(:'boton', :'taller', ${botonesNuevos}::numeric, ${botonesNuevos * 2}::numeric, p_origen => 'saldo_inicial') as lote_nuevo \\gset` : ""}
select retail.recibir_insumo(:'etiqueta', :'taller', 100::numeric, 50::numeric, p_origen => 'saldo_inicial') as lote_eti \\gset`;

const FASE = (o) => `jsonb_build_object(${Object.entries(o).map(([k, v]) => `'${k}', ${v}`).join(", ")})`;
const TALLER = (clave) => FASE({ clave: `'${clave}'`, quien: `'taller'` });
const HAB_AFUERA = FASE({ clave: `'habilitado'`, quien: `'servicio'`, proveedor_id: `:'maquila'`, tarifa_prenda: `'1.00'` });
// La ruta de hoy (los cinco pasos fijos: Ploteo, Corte, Habilitado, Costura y Planchado) y la de antes (Corte, Costura y Acabado), que no tiene Habilitado.
const RUTA_CON_HAB = `jsonb_build_array(${TALLER("ploteo")}, ${TALLER("corte")}, ${TALLER("habilitado")}, ${TALLER("costura")}, ${TALLER("planchado")})`;
const RUTA_SIN_HAB = `jsonb_build_array(${TALLER("corte")}, ${TALLER("costura")}, ${TALLER("acabado")})`;
const RUTA_HAB_AFUERA = `jsonb_build_array(${TALLER("ploteo")}, ${TALLER("corte")}, ${HAB_AFUERA}, ${TALLER("costura")}, ${TALLER("planchado")})`;
const APERTURA = `jsonb_build_object('ubicacion_id', :'taller', 'producto_id', :'prod', 'es_muestra', false, 'fecha_entrega', (retail.fn_hoy_lima() + 10)::text,
  'lineas', jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', '20'), jsonb_build_object('variante_id', :'v2', 'cantidad', '20')))`;
// [[variante, cantidad], …] → [{variante_id, cantidad}, …]
const L = (...pares) => `jsonb_build_array(${pares.map(([v, n]) => `jsonb_build_object('variante_id', :'${v}', 'cantidad', '${n}')`).join(", ")})`;
const VUELTA = (...pares) => `jsonb_build_array(${pares.map(([v, n]) => `jsonb_build_object('variante_id', :'${v}', 'buenas', '${n}')`).join(", ")})`;

/** Una orden de 20 + 20 con el Corte hecho, el Botón (color de v1, 1 por prenda) y la Etiqueta (toda la orden, 0,5 por prenda) declarados. Deja :oid y sus fases. */
const ORDEN = (ruta = RUTA_CON_HAB) => `select pg_temp.abre(${APERTURA}, ${ruta}) as r \\gset
   select id as oid from pg_temp.ultima \\gset
   insert into retail.produccion_insumos (produccion_id, insumo_id, color_codigo, consumo_por_prenda, cantidad_plan) values (:'oid', :'boton', :'c1', 1, 20);
   insert into retail.produccion_insumos (produccion_id, insumo_id, color_codigo, consumo_por_prenda, cantidad_plan) values (:'oid', :'etiqueta', null, 0.5, 20);
   select f.id as f_corte from retail.produccion_fases f where f.produccion_id = :'oid' and f.clave = 'corte' \\gset
   select f.id as f_hab from retail.produccion_fases f where f.produccion_id = :'oid' and f.clave = 'habilitado' \\gset
   select f.id as f_cost from retail.produccion_fases f where f.produccion_id = :'oid' and f.clave = 'costura' \\gset
   select f.id as f_acab from retail.produccion_fases f where f.produccion_id = :'oid' and f.clave in ('acabado', 'planchado') \\gset
   select retail.registrar_avance(:'f_corte', ${L(["v1", 20], ["v2", 20])}, null) as _corte \\gset`;
const ORDEN_SIN_HAB = `select pg_temp.abre(${APERTURA}, ${RUTA_SIN_HAB}) as r \\gset
   select id as oid from pg_temp.ultima \\gset
   insert into retail.produccion_insumos (produccion_id, insumo_id, color_codigo, consumo_por_prenda, cantidad_plan) values (:'oid', :'boton', :'c1', 1, 20);
   insert into retail.produccion_insumos (produccion_id, insumo_id, color_codigo, consumo_por_prenda, cantidad_plan) values (:'oid', :'etiqueta', null, 0.5, 20);
   select f.id as f_corte from retail.produccion_fases f where f.produccion_id = :'oid' and f.clave = 'corte' \\gset
   select f.id as f_cost from retail.produccion_fases f where f.produccion_id = :'oid' and f.clave = 'costura' \\gset
   select f.id as f_acab from retail.produccion_fases f where f.produccion_id = :'oid' and f.clave in ('acabado', 'planchado') \\gset
   select retail.registrar_avance(:'f_corte', ${L(["v1", 20], ["v2", 20])}, null) as _corte \\gset`;
const CIERRA = `pg_temp.intento(format('select retail.cerrar_produccion_con_motivo(%L, %L::jsonb, null, null, null, true, %L)', :'oid', ${L(["v1", 20], ["v2", 20])}, 'motivo de prueba'))`;
const NETO = (avio) => `pg_temp.neto(:'oid', :'${avio}')`;
const SALDO = (lote) => `pg_temp.saldo_lote(:'${lote}')`;
/** La anotación viva de Habilitado de una talla y color (su avance de origen taller, sin deshacer). */
const AVANCE_VIVO = (v) => `(select a.id from retail.produccion_avances a where a.fase_id = :'f_hab' and a.variante_id = :'${v}' and a.origen = 'taller'
     and not exists (select 1 from retail.produccion_avances d where d.deshace_id = a.id) order by a.created_at desc limit 1)`;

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

// H. HABILITAR ------------------------------------------------------------------------------------------------------------------
caso(
  "H1 habilitar 10 de un color y 4 del otro saca el kit: 10 botones (solo el color de v1) y 7 etiquetas (0,5 × 14, hacia arriba); el lote viejo primero; la respuesta lo dice y trae sus consumos",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10], ["v2", 4])}) as r1 \\gset
   select concat_ws(',', ${NETO("boton")}, ${NETO("etiqueta")}, ${SALDO("lote_viejo")}, ${SALDO("lote_nuevo")},
     pg_temp.salio(:'r1'::jsonb, :'boton'), pg_temp.salio(:'r1'::jsonb, :'etiqueta'),
     jsonb_array_length(:'r1'::jsonb -> 'consumo_ids'),
     (select count(*) from retail.movimientos_insumo mi where mi.produccion_id = :'oid' and mi.tipo = 'consumo' and mi.nota = 'Salió con el Habilitado'),
     (select costo_avios > 0 from retail.producciones where id = :'oid'));`,
  "10.000,7.000,0.000,95.000,10/0,7/0,3,3,t"
);
caso(
  "H2 habilitar 6 más de v1 saca solo lo nuevo: 6 botones y 3 etiquetas (0,5 × 20 = 10)",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10], ["v2", 4])}) as r1 \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 6])}) as r2 \\gset
   select concat_ws(',', ${NETO("boton")}, ${NETO("etiqueta")}, pg_temp.salio(:'r2'::jsonb, :'boton'), pg_temp.salio(:'r2'::jsonb, :'etiqueta'));`,
  "16.000,10.000,6/0,3/0"
);
caso(
  "H3 con el estante corto saca lo que hay, no frena y avisa lo que faltó (5 botones de 10); la fase queda anotada",
  `${ESTANTE(0)}
   ${ORDEN()}
   select pg_temp.intento(format('select pg_temp.termine(%L, %L::jsonb)', :'f_hab', ${L(["v1", 10])})) as i \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 2])}) as r \\gset
   select concat_ws(',', :'i', ${NETO("boton")}, ${SALDO("lote_viejo")}, pg_temp.salio(:'r'::jsonb, :'boton'),
     (select sum(a.cantidad) from retail.produccion_avances a where a.fase_id = :'f_hab'));`,
  "SIN_ERROR,5.000,0.000,0/7,12"
);
caso(
  "H4 una anotación con solo fallas no saca avíos (las prendas con falla no llevan kit)",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', '[]'::jsonb, gen_random_uuid(),
     jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', 2, 'destino', 'perdida', 'motivo', 'Mancha'))) as r \\gset
   select concat_ws(',', ${NETO("boton")}, ${NETO("etiqueta")}, jsonb_array_length(:'r'::jsonb -> 'avios'), jsonb_array_length(:'r'::jsonb -> 'consumo_ids'));`,
  "0.000,0.000,0,0"
);
caso(
  "H5 otra fase del Taller (la costura) no saca avíos",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10])}) as r1 \\gset
   select pg_temp.termine(:'f_cost', ${L(["v1", 10])}) as r2 \\gset
   select concat_ws(',', ${NETO("boton")}, jsonb_array_length(:'r2'::jsonb -> 'avios'), jsonb_array_length(:'r2'::jsonb -> 'consumo_ids'));`,
  "10.000,0,0"
);

// T. REINTENTO ------------------------------------------------------------------------------------------------------------------
caso(
  "T1 un reintento con el mismo token responde «repetido» y no saca nada más",
  `${ESTANTE()}
   ${ORDEN()}
   select gen_random_uuid() as tok \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 10])}, :'tok') as r1 \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 10])}, :'tok') as r2 \\gset
   select concat_ws(',', :'r2'::jsonb ->> 'repetido', ${NETO("boton")}, ${NETO("etiqueta")}, (select sum(a.cantidad) from retail.produccion_avances a where a.fase_id = :'f_hab'));`,
  "true,10.000,5.000,10"
);

// D. DESHACER DEL AVISO ---------------------------------------------------------------------------------------------------------
caso(
  "D1 «Deshacer» devuelve cada avío a SU lote (5 al viejo, 5 al nuevo, enlazados al consumo) y el estante queda como antes; la fase, también",
  `${ESTANTE()}
   ${ORDEN()}
   select ${SALDO("lote_viejo")} as viejo0, ${SALDO("lote_nuevo")} as nuevo0, ${SALDO("lote_eti")} as eti0 \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 10], ["v2", 4])}) as r1 \\gset
   select pg_temp.deshace(:'r1'::jsonb) as d \\gset
   select concat_ws(',', :'d', ${NETO("boton")}, ${NETO("etiqueta")},
     ${SALDO("lote_viejo")} = :viejo0, ${SALDO("lote_nuevo")} = :nuevo0, ${SALDO("lote_eti")} = :eti0,
     (select count(*) from retail.movimientos_insumo mi where mi.produccion_id = :'oid' and mi.tipo = 'devolucion' and mi.deshace_id is not null),
     (select count(*) from retail.movimientos_insumo d join retail.movimientos_insumo c on c.id = d.deshace_id where d.produccion_id = :'oid' and d.insumo_lote_id <> c.insumo_lote_id),
     (select coalesce(sum(a.cantidad), 0) from retail.produccion_avances a where a.fase_id = :'f_hab'));`,
  "SIN_ERROR,0.000,0.000,t,t,t,3,0,0"
);
caso(
  "D2 «Deshacer» del segundo Habilitado devuelve solo lo suyo (6 botones y 3 etiquetas): queda el kit del primero",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10], ["v2", 4])}) as r1 \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 6])}) as r2 \\gset
   select pg_temp.deshace(:'r2'::jsonb) as d \\gset
   select concat_ws(',', :'d', ${NETO("boton")}, ${NETO("etiqueta")});`,
  "SIN_ERROR,10.000,7.000"
);
caso(
  "D3 con el estante corto, «Deshacer» devuelve exactamente lo que salió (5), ni uno más",
  `${ESTANTE(0)}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10])}) as r1 \\gset
   select pg_temp.deshace(:'r1'::jsonb) as d \\gset
   select concat_ws(',', :'d', ${NETO("boton")}, ${SALDO("lote_viejo")});`,
  "SIN_ERROR,0.000,5.000"
);
caso(
  "D4 «Deshacer» dos veces no devuelve dos veces (la segunda se frena entera)",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10])}) as r1 \\gset
   select pg_temp.deshace(:'r1'::jsonb) as d1 \\gset
   select pg_temp.deshace(:'r1'::jsonb) as d2 \\gset
   select concat_ws(',', :'d1', split_part(:'d2', '|', 1), ${NETO("boton")}, ${SALDO("lote_viejo")});`,
  "SIN_ERROR,P0001,0.000,5.000"
);

// C. EL CIERRE -------------------------------------------------------------------------------------------------------------------
caso(
  "C1 con todo habilitado, el cierre no descuenta dos veces: 20 botones y 20 etiquetas (0,5 × 40) antes y después de cerrar",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 20], ["v2", 20])}) as r1 \\gset
   select ${NETO("boton")} as b0, ${NETO("etiqueta")} as e0 \\gset
   select retail.registrar_avance(:'f_cost', ${L(["v1", 20], ["v2", 20])}, null) as _b \\gset
   select retail.registrar_avance(:'f_acab', ${L(["v1", 20], ["v2", 20])}, null) as _c \\gset
   select ${CIERRA} as c \\gset
   select concat_ws(',', :'c', :b0, :e0, ${NETO("boton")}, ${NETO("etiqueta")}, (select estado from retail.producciones where id = :'oid'));`,
  "SIN_ERROR,20.000,20.000,20.000,20.000,terminada"
);
caso(
  "C2 una orden SIN Habilitado sigue como hoy: nada sale antes, todo al cerrar",
  `${ESTANTE()}
   ${ORDEN_SIN_HAB}
   select retail.registrar_avance(:'f_cost', ${L(["v1", 20], ["v2", 20])}, null) as _b \\gset
   select ${NETO("boton")} as antes \\gset
   select retail.registrar_avance(:'f_acab', ${L(["v1", 20], ["v2", 20])}, null) as _c \\gset
   select ${CIERRA} as c \\gset
   select concat_ws(',', :'antes', :'c', ${NETO("boton")}, ${NETO("etiqueta")});`,
  "0.000,SIN_ERROR,20.000,20.000"
);
caso(
  "C3 un Habilitado AFUERA (servicio) no saca nada al volver: sale al cerrar, como hoy",
  `${ESTANTE()}
   ${ORDEN(RUTA_HAB_AFUERA)}
   select retail.registrar_salida(:'f_hab', ${L(["v1", 20], ["v2", 20])}, null, null) as _s \\gset
   select retail.registrar_vuelta(:'f_hab', ${VUELTA(["v1", 20], ["v2", 20])}, null, null) as _v \\gset
   select ${NETO("boton")} as tras_vuelta \\gset
   select retail.registrar_avance(:'f_cost', ${L(["v1", 20], ["v2", 20])}, null) as _b \\gset
   select retail.registrar_avance(:'f_acab', ${L(["v1", 20], ["v2", 20])}, null) as _c \\gset
   select ${CIERRA} as c \\gset
   select concat_ws(',', :'tras_vuelta', :'c', ${NETO("boton")}, ${NETO("etiqueta")});`,
  "0.000,SIN_ERROR,20.000,20.000"
);
caso(
  "C4 si al habilitar el estante no alcanzó y después llegó más, el cierre completa solo lo que falta (5 al habilitar, 15 al cerrar)",
  `${ESTANTE(0)}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 20], ["v2", 20])}) as r1 \\gset
   select ${NETO("boton")} as b0, pg_temp.salio(:'r1'::jsonb, :'boton') as s0 \\gset
   select retail.recibir_insumo(:'boton', :'taller', 100::numeric, 200::numeric, p_origen => 'saldo_inicial') as lote_tarde \\gset
   select retail.registrar_avance(:'f_cost', ${L(["v1", 20], ["v2", 20])}, null) as _b \\gset
   select retail.registrar_avance(:'f_acab', ${L(["v1", 20], ["v2", 20])}, null) as _c \\gset
   select ${CIERRA} as c \\gset
   select concat_ws(',', :b0, :'s0', :'c', ${NETO("boton")}, ${NETO("etiqueta")},
     (select sum(mi.cantidad) from retail.movimientos_insumo mi where mi.produccion_id = :'oid' and mi.insumo_id = :'boton' and mi.nota = 'Se descontó solo al pasar al stock'));`,
  "5.000,5/15,SIN_ERROR,20.000,20.000,15.000"
);

// B. LOS OTROS CAMINOS QUE BAJAN LAS HABILITADAS -------------------------------------------------------------------------------
caso(
  "B1 «Deshacer» suelto (deshacer_avance) de un avance del Habilitado devuelve el kit de sus prendas al estante",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10])}) as r1 \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 6])}) as r2 \\gset
   select pg_temp.intento(format('select retail.deshacer_avance(%L)', ${AVANCE_VIVO("v1")})) as d \\gset
   select concat_ws(',', :'d', ${NETO("boton")}, ${NETO("etiqueta")}, ${SALDO("lote_viejo")}, ${SALDO("lote_nuevo")},
     (select count(*) from retail.movimientos_insumo mi where mi.produccion_id = :'oid' and mi.tipo = 'devolucion' and mi.nota = 'Volvió al estante: hay menos prendas habilitadas'));`,
  "SIN_ERROR,10.000,5.000,0.000,95.000,2"
);
caso(
  "B2 «Eliminar» del historial devuelve el kit de las prendas que ya no están habilitadas; «Restaurar» lo vuelve a sacar",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10], ["v2", 4])}) as r1 \\gset
   select pg_temp.intento(format('select retail.eliminar_anotacion_orden(%L::uuid[], %L)',
     array(select jsonb_array_elements_text(:'r1'::jsonb -> 'avance_ids')::uuid), 'Se anotó en la orden equivocada')) as e \\gset
   select ${NETO("boton")} as b_el, ${NETO("etiqueta")} as e_el, ${SALDO("lote_viejo")} as viejo_el \\gset
   select c.id as cambio from retail.produccion_cambios c where c.produccion_id = :'oid' and c.accion = 'eliminar' \\gset
   select pg_temp.intento(format('select retail.restaurar_anotacion_orden(%L, %L)', :'cambio', 'Sí era de esta orden')) as rs \\gset
   select concat_ws(',', :'e', :'b_el', :'e_el', :'viejo_el', :'rs', ${NETO("boton")}, ${NETO("etiqueta")});`,
  "SIN_ERROR,0.000,0.000,5.000,SIN_ERROR,10.000,7.000"
);
caso(
  "B3 «Corregir» de 10 a 7 devuelve 3 botones (y 1 etiqueta: 0,5 × 11 hacia arriba es 6); de vuelta a 12, saca lo que falta",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10], ["v2", 4])}) as r1 \\gset
   select pg_temp.intento(format('select retail.corregir_anotacion_orden(%L::uuid[], %L::jsonb, null, null, %L)',
     array(select jsonb_array_elements_text(:'r1'::jsonb -> 'avance_ids')::uuid), ${L(["v1", 7], ["v2", 4])}, 'Se contaron mal')) as c1 \\gset
   select ${NETO("boton")} as b1, ${NETO("etiqueta")} as e1 \\gset
   select array_to_string(array(select a.id from retail.produccion_avances a where a.fase_id = :'f_hab' and a.origen = 'taller'
     and not exists (select 1 from retail.produccion_avances d where d.deshace_id = a.id)), ',') as vivos \\gset
   select pg_temp.intento(format('select retail.corregir_anotacion_orden(%L::uuid[], %L::jsonb, null, null, %L)',
     ('{' || :'vivos' || '}')::uuid[], ${L(["v1", 12], ["v2", 4])}, 'Eran doce')) as c2 \\gset
   select concat_ws(',', :'c1', :'b1', :'e1', :'c2', ${NETO("boton")}, ${NETO("etiqueta")});`,
  "SIN_ERROR,7.000,6.000,SIN_ERROR,12.000,8.000"
);
caso(
  "B4 con el estante corto al habilitar, bajar las habilitadas no devuelve lo que nunca salió (salieron 5 de 10: eliminar 3 no devuelve nada; quedan 7 por 5)",
  `${ESTANTE(0)}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 7])}) as r1 \\gset
   select pg_temp.termine(:'f_hab', ${L(["v1", 3])}) as r2 \\gset
   select pg_temp.intento(format('select retail.eliminar_anotacion_orden(%L::uuid[], %L)',
     array(select jsonb_array_elements_text(:'r2'::jsonb -> 'avance_ids')::uuid), 'Eran siete')) as e \\gset
   select concat_ws(',', :'e', ${NETO("boton")}, ${SALDO("lote_viejo")});`,
  "SIN_ERROR,5.000,0.000"
);
caso(
  "B5 anular la orden devuelve al estante los avíos que salieron con el Habilitado (como siempre: todo lo consumido que no es tela)",
  `${ESTANTE()}
   ${ORDEN()}
   select pg_temp.termine(:'f_hab', ${L(["v1", 10], ["v2", 4])}) as r1 \\gset
   select pg_temp.intento(format('select retail.anular_produccion(%L, %L)', :'oid', 'prueba')) as a \\gset
   select concat_ws(',', :'a', ${NETO("boton")}, ${NETO("etiqueta")}, ${SALDO("lote_viejo")}, ${SALDO("lote_nuevo")});`,
  "SIN_ERROR,0.000,0.000,5.000,100.000"
);

// P. PERMISOS Y FORMA -----------------------------------------------------------------------------------------------------------
caso(
  "P1 quien no opera el Taller no anota el Habilitado (y nada sale del estante)",
  `${ESTANTE()}
   ${ORDEN()}
   ${como(MICAELA)}
   select pg_temp.intento(format('select pg_temp.termine(%L, %L::jsonb)', :'f_hab', ${L(["v1", 10])})) as i \\gset
   select concat_ws(',', split_part(:'i', '|', 1) <> 'SIN_ERROR', ${NETO("boton")});`,
  "t,0.000"
);
caso(
  "M1 la migración se vuelve a cargar sin error; ninguna firma nueva de las de siempre; las tres piezas nuevas, cerradas a la API; las de siempre, abiertas a la cuenta y no a anon",
  `${MIGRACION}
   set local search_path = retail, public, extensions;
   reset role;
   select concat_ws(',',
     (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'retail'
        and p.proname in ('anotar_termine_con_tela', 'deshacer_termine', 'deshacer_avance', 'corregir_anotacion_orden', 'eliminar_anotacion_orden', 'restaurar_anotacion_orden')),
     (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'retail'
        and p.proname in ('fn_produccion_avios_meta', 'fn_produccion_avios_al_dia', 'fn_produccion_deshacer_avance')),
     has_function_privilege('authenticated', 'retail.fn_produccion_avios_al_dia(uuid, jsonb, uuid)', 'execute')
       or has_function_privilege('authenticated', 'retail.fn_produccion_avios_meta(uuid)', 'execute')
       or has_function_privilege('authenticated', 'retail.fn_produccion_deshacer_avance(uuid, boolean)', 'execute'),
     (select bool_and(has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute') and p.prosecdef)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'retail'
        and p.proname in ('anotar_termine_con_tela', 'deshacer_termine', 'deshacer_avance', 'corregir_anotacion_orden', 'eliminar_anotacion_orden', 'restaurar_anotacion_orden')));`,
  "6,3,f,t"
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
