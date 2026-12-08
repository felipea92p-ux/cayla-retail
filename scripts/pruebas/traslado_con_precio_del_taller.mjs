#!/usr/bin/env node
/**
 * Prueba de ADR-0733, actividad 2 — Lo que sale del Taller lleva su precio y su costo real (`20261204175000_traslado_con_precio_del_taller.sql`).
 *
 * EL PROBLEMA. El Taller ya fija a cuánto entrega cada modelo (actividad 1), pero el traslado que lleva las prendas a una tienda salía con la
 * cantidad y nada más. Sin el precio en la línea no hay de dónde sacar el ingreso del Taller (actividad 3), y sin el costo real en la misma
 * línea lo que el Taller gana con cada caja se pierde en cuanto la orden siguiente cambia el costo.
 *
 * QUÉ CUBRE
 *   1. sin precio no sale nada: ni la línea del modelo del Taller ni las otras de la misma caja, y el error dice qué modelo;
 *   2. con precio, cada línea de un modelo del Taller guarda el vigente y su costo real; la prenda que el Taller no cosió no guarda nada;
 *   3. el costo real es el costo de la prenda en el ERP al enviarla (el promedio ponderado de ADR-0067), sin la orden revertida; el precio
 *      queda congelado aunque el Taller lo cambie después;
 *   4. lo que el Taller no cosió (comprado, o con solo una muestra) sale sin precio;
 *   5. entre tiendas, y de vuelta al Taller, no se pide precio;
 *   6. lo enviado no se cambia ni se borra; anular la caja no lo borra;
 *   7. nadie lee ni escribe la tabla ni las cuentas internas por fuera de las funciones;
 *   8. la lectura del formulario: qué modelos tienen precio, desde qué orden ponerlo y quién puede;
 *   9. la lectura del detalle: el precio a quien ve costos, el costo real solo a quien ve los del Taller;
 *   K. (solo con BASE_DESECHABLE=1, porque commitea) el Taller cambia el precio mientras otra persona manda una caja del mismo modelo: la caja
 *      no espera y sale con el precio que ya estaba guardado.
 *
 * CÓMO. Como `precio_del_taller.mjs`: cada escenario en su transacción con ROLLBACK y sesión simulada con `request.jwt.claim.sub`. Las órdenes
 * se cosen con las mismas funciones que usa `cerrar_produccion` (`fn_recalcular_costo_variante`) y se revierten con las de
 * `revertir_produccion` (`fn_revertir_costo_del_cierre`).
 *
 * USO
 *   pnpm pruebas:traslado-con-precio-del-taller
 *   pnpm pruebas:traslado-con-precio-del-taller -- --con-migracion supabase/migrations/20261204175000_traslado_con_precio_del_taller.sql
 *   BASE_DESECHABLE=1 pnpm pruebas:traslado-con-precio-del-taller      → además, la carrera K (solo contra un Postgres desechable)
 */

import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const ARG_MIGRACION = process.argv.indexOf("--con-migracion");
const MIGRACION_EN_LA_TRANSACCION = ARG_MIGRACION > 0 ? readFileSync(process.argv[ARG_MIGRACION + 1], "utf8") : "";
const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante — Tienda Trujillo, ve Producción
const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

function psql(sql) {
  return execFileSync("docker", ARGS, { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
}
function psqlAsync(sql) {
  const inicio = Date.now();
  return new Promise((resolve) => {
    const p = spawn("docker", ARGS, { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (d) => (stdout += d));
    p.stderr.on("data", (d) => (stderr += d));
    p.on("close", (code) => resolve({ code, stdout, stderr, ms: Date.now() - inicio }));
    p.stdin.write(sql);
    p.stdin.end();
  });
}
function correr(sql) {
  try {
    return { ok: true, salida: psql(`${sql}\nrollback;\n`).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const cambiaA = (id) => `set local request.jwt.claim.sub = '${id}';\n`;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/** `intento` devuelve la pista del error (`hint`) o, sin pista, su código; `mensaje`, el texto del error. `SIN_ERROR` si pasó. */
const INTENTO = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_hint text; v_estado text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint, v_estado = returned_sqlstate;
  -- Un permiso que niega Postgres mismo trae, desde su versión del CI de 2026-12, la pista «Grant the required privileges…»: lo que cuenta es el código.
  if v_estado = '42501' and coalesce(v_hint, '') like 'Grant the required privileges%' then
    return v_estado;
  end if;
  return coalesce(nullif(v_hint, ''), v_estado);
end;
$f$;
create function pg_temp.mensaje(p_sql text) returns text language plpgsql as $f$
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  return sqlerrm;
end;
$f$;
`;

/** Coser y revertir como lo hacen `cerrar_produccion` y `revertir_produccion`; cargar stock como una carga inicial. */
const AYUDAS = `
create function pg_temp.coser(p_orden uuid, p_var uuid, p_cant int, p_costo numeric) returns uuid language plpgsql as $f$
declare v_mov uuid; v_taller uuid;
begin
  select o.ubicacion_id into v_taller from retail.producciones o where o.id = p_orden;
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, produccion_id, usuario_id)
    values (p_var, v_taller, retail.fn_sububicacion_por_defecto(v_taller, 'entrada'), 'entrada', p_cant, 'produccion', p_orden, retail.fn_actor_persona_id(true))
    returning id into v_mov;
  perform retail.fn_recalcular_costo_variante(p_var, p_cant, p_costo, 'produccion', v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return v_mov;
end $f$;
create function pg_temp.revertir(p_orden uuid, p_var uuid, p_cant int) returns uuid language plpgsql as $f$
declare v_mov uuid; v_taller uuid;
begin
  select o.ubicacion_id into v_taller from retail.producciones o where o.id = p_orden;
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, produccion_id, usuario_id)
    values (p_var, v_taller, retail.fn_sububicacion_por_defecto(v_taller, 'venta'), 'salida', p_cant, 'reversion_produccion', p_orden, retail.fn_actor_persona_id(true))
    returning id into v_mov;
  perform retail.fn_revertir_costo_del_cierre(p_var, p_cant, p_orden, v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return v_mov;
end $f$;
create function pg_temp.cargar(p_var uuid, p_ubic uuid, p_cant int) returns void language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
    values (p_var, p_ubic, retail.fn_sububicacion_por_defecto(p_ubic, 'entrada'), 'entrada', p_cant, 'carga_inicial') returning id into v_mov;
  perform retail.fn_aplicar_movimiento(v_mov);
end $f$;
create function pg_temp.enviar(p_origen uuid, p_destino uuid, p_lineas jsonb) returns uuid language sql as $f$
  select retail.iniciar_traslado(p_origen, p_destino, p_lineas, now() + interval '1 day')
$f$;
create function pg_temp.linea(p_var uuid, p_cant int) returns jsonb language sql as $f$
  select jsonb_build_object('variante_id', p_var, 'cantidad', p_cant)
$f$;
/** Lo que guardó cada línea de un traslado: «código:precio:costo», en orden de código. */
create function pg_temp.guardado(p_tras uuid) returns text language sql as $f$
  select count(*) || '|' || coalesce(string_agg(v.sku || ':' || pt.precio || ':' || coalesce(x.costo_real::text, 'nulo'), ',' order by v.sku), '')
    from retail.transferencia_items_taller x
    join retail.transferencia_items ti on ti.id = x.transferencia_item_id
    join retail.variantes v on v.id = ti.variante_id
    join retail.precios_taller pt on pt.id = x.precio_taller_id
   where ti.transferencia_id = p_tras
$f$;
`;

/**
 * El Taller, la tienda de Micaela (destino) y otra tienda. Tres prendas nuevas, una por modelo (dos variantes de un modelo sin talla ni color
 * chocarían en su código): A, que el Taller cosió en tres órdenes (8 a S/ 10, 5 a S/ 50 que se revirtió, 4 a S/ 20: quedan 12); C, comprada,
 * que llegó al Taller por un arreglo (3); y M, que solo tiene una muestra (1).
 */
const ESCENA = `
begin;
${MIGRACION_EN_LA_TRANSACCION}
${INTENTO}
${AYUDAS}
${cambiaA(FELIPE)}
select set_config('request.headers', '{}', true) as _h \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
select p.id as micaela, c.ubicacion_asignada_id as tienda, c.rol_id as rol_micaela
  from public.personas p join retail.colaboradores c on c.persona_id = p.id where p.auth_user_id = '${MICAELA}' \\gset
select id as tienda2 from retail.ubicaciones where tipo = 'tienda' and id <> :'tienda' order by created_at limit 1 \\gset
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Precio en el traslado A', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_a \\gset
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Precio en el traslado C', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_c \\gset
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Precio en el traslado M', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_m \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_a', 'ZZ-PTT-A', 100, 0, true) returning id as a1 \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_c', 'ZZ-PTT-C', 100, 15, true) returning id as c1 \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_m', 'ZZ-PTT-M', 100, 0, true) returning id as m1 \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_a', 'terminada', 8, 8, 80, now() - interval '3 days') returning id as ord1 \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan)
  values (:'taller', :'prod_a', 'en_proceso', 5) returning id as ord2 \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_a', 'terminada', 4, 4, 80, now() - interval '1 day') returning id as ord3 \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, es_muestra, cantidad_plan, cantidad_buenas)
  values (:'taller', :'prod_m', 'terminada', true, 1, 1) returning id as ord_m \\gset
select pg_temp.coser(:'ord1', :'a1', 8, 10) as _l1 \\gset
select pg_temp.coser(:'ord2', :'a1', 5, 50) as _l2 \\gset
select pg_temp.revertir(:'ord2', :'a1', 5) as _r2 \\gset
select pg_temp.coser(:'ord3', :'a1', 4, 20) as _l3 \\gset
select pg_temp.coser(:'ord_m', :'m1', 1, 90) as _lm \\gset
select pg_temp.cargar(:'c1', :'taller', 3) as _cc \\gset
-- Roles de prueba (solo dentro de la transacción): uno que ve Traslados y nada de costos, y otro que además ve Productos.
insert into retail.roles (id, nombre, descripcion) values ('44444444-4444-4444-8444-0000000000c1', 'Solo Traslados (prueba precio en el traslado)', 'temporal');
insert into retail.rol_modulos (rol_id, modulo) values ('44444444-4444-4444-8444-0000000000c1', 'traslados');
insert into retail.roles (id, nombre, descripcion) values ('44444444-4444-4444-8444-0000000000c2', 'Traslados y Productos (prueba precio en el traslado)', 'temporal');
insert into retail.rol_modulos (rol_id, modulo) values ('44444444-4444-4444-8444-0000000000c2', 'traslados'), ('44444444-4444-4444-8444-0000000000c2', 'productos');
`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 1500)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n") : []);
const ENVIAR_C_Y_A = (cA) => `format('select pg_temp.enviar(%L, %L, jsonb_build_array(pg_temp.linea(%L, 1), pg_temp.linea(%L, ${cA})))', :'taller', :'tienda', :'c1', :'a1')`;

// 0. La escena es la que dicen los casos: 12 de A en el almacén, el modelo es del Taller, C y M no.
{
  const r = correr(`${ESCENA}
select (select sum(cantidad) from retail.stock where ubicacion_id = :'taller' and variante_id = :'a1'),
       retail.fn_es_modelo_del_taller(:'prod_a', :'taller'), retail.fn_es_modelo_del_taller(:'prod_c', :'taller'), retail.fn_es_modelo_del_taller(:'prod_m', :'taller');`);
  const [escena] = lineas(r);
  esperar("la escena: 12 de A en el almacén del Taller; A es modelo del Taller, C (comprada) y M (solo muestra) no", r.ok && escena === "12|t|f|f", r);
}

// 1. Sin precio no sale nada.
{
  const r = correr(`${ESCENA}
select count(*) as traslados_antes from retail.transferencias \\gset
select pg_temp.intento(${ENVIAR_C_Y_A(2)});
select pg_temp.mensaje(${ENVIAR_C_Y_A(2)});
select (select count(*) from retail.transferencias) - :traslados_antes,
       (select sum(cantidad) from retail.stock where ubicacion_id = :'taller' and variante_id = :'c1'),
       (select sum(cantidad) from retail.stock where ubicacion_id = :'taller' and variante_id = :'a1');`);
  const [pista, mensaje, nada] = lineas(r);
  esperar("un modelo del Taller sin precio frena el envío", r.ok && pista === "traslado_sin_precio_taller", r);
  // La base escribe el nombre del modelo a su manera («Zz Precio en el Traslado A»): se compara sin mayúsculas.
  esperar("y el error dice qué modelo", r.ok && mensaje.toLowerCase().includes("«zz precio en el traslado a» todavía no tiene precio del taller"), r);
  esperar("no sale nada: ni la caja ni la otra prenda de la misma caja", r.ok && nada === "0|3|12", r);
}

// 2 y 3. Con precio, cada línea del Taller guarda el vigente y el costo de la prenda en el ERP; el precio queda congelado.
{
  const r = correr(`${ESCENA}
select retail.fijar_precio_taller(:'ord3', 30) as _p \\gset
select pg_temp.enviar(:'taller', :'tienda', jsonb_build_array(pg_temp.linea(:'c1', 1), pg_temp.linea(:'a1', 6))) as tras \\gset
select pg_temp.guardado(:'tras');
select x.precio_taller_id = (select pt.id from retail.precios_taller pt where pt.producto_id = :'prod_a' order by pt.created_at desc, pt.id desc limit 1)
  from retail.transferencia_items_taller x join retail.transferencia_items ti on ti.id = x.transferencia_item_id where ti.transferencia_id = :'tras';
select retail.fijar_precio_taller(:'ord3', 35, 'Subió la tela') as _p2 \\gset
select pg_temp.enviar(:'taller', :'tienda', jsonb_build_array(pg_temp.linea(:'a1', 2))) as tras2 \\gset
select pg_temp.guardado(:'tras');
select pg_temp.guardado(:'tras2');`);
  const [primera, esVigente, congelada, segunda] = lineas(r);
  // El promedio del ERP: 8 a S/ 10; la de 5 a S/ 50 lo subió a 25.38 y al revertirse lo devolvió a 10; 4 a S/ 20 → 160 / 12 = 13.33.
  // Sin revertir la de S/ 50 sería (13 × 25.38 + 4 × 20) / 17 = 24.11.
  esperar("con precio sale, y solo la línea del modelo del Taller guarda precio y costo (sin la orden revertida)", r.ok && primera === "1|ZZ-PTT-A:30.00:13.33", r);
  esperar("la línea guarda la fila del precio vigente", r.ok && esVigente === "t", r);
  esperar("un precio nuevo no cambia el de la caja que ya salió", r.ok && congelada === "1|ZZ-PTT-A:30.00:13.33", r);
  // Lo que sale no cambia el promedio del ERP: la caja siguiente lleva el mismo costo, 13.33.
  esperar("la caja siguiente sale con el precio nuevo y el mismo costo del ERP", r.ok && segunda === "1|ZZ-PTT-A:35.00:13.33", r);
}

// 3b. Una talla del modelo que el Taller no cosió (llegó de otro lado) sale con el precio del modelo, pero sin costo del Taller: nunca se inventa.
{
  const r = correr(`${ESCENA}
select retail.fijar_precio_taller(:'ord3', 30) as _p \\gset
insert into retail.variantes (producto_id, sku, precio, costo, talla_id, activo)
  values (:'prod_a', 'ZZ-PTT-A2', 100, 15, (select id from retail.tallas order by id limit 1), true) returning id as a2 \\gset
select pg_temp.cargar(:'a2', :'taller', 2) as _c2 \\gset
select pg_temp.enviar(:'taller', :'tienda', jsonb_build_array(pg_temp.linea(:'a2', 1), pg_temp.linea(:'a1', 1))) as tras \\gset
select pg_temp.guardado(:'tras');
select coalesce(retail.fn_traslado_precios_taller(:'tras') ->> 'total_costo', 'nulo');`);
  const [guardado, totalCosto] = lineas(r);
  esperar("la talla que el Taller no cosió sale con el precio del modelo y sin costo del Taller", r.ok && guardado === "2|ZZ-PTT-A:30.00:13.33,ZZ-PTT-A2:30.00:nulo", r);
  esperar("y el detalle no suma un costo a medias", r.ok && totalCosto === "nulo", r);
}

// 4 y 5. Lo que el Taller no cosió sale sin precio; entre tiendas y de vuelta al Taller tampoco se pide.
{
  const r = correr(`${ESCENA}
select count(*) as filas_antes from retail.transferencia_items_taller \\gset
select pg_temp.intento(format('select pg_temp.enviar(%L, %L, jsonb_build_array(pg_temp.linea(%L, 1), pg_temp.linea(%L, 1)))', :'taller', :'tienda', :'c1', :'m1'));
select pg_temp.cargar(:'a1', :'tienda', 3) as _ct \\gset
select pg_temp.intento(format('select pg_temp.enviar(%L, %L, jsonb_build_array(pg_temp.linea(%L, 1)))', :'tienda', :'tienda2', :'a1'));
select pg_temp.intento(format('select pg_temp.enviar(%L, %L, jsonb_build_array(pg_temp.linea(%L, 1)))', :'tienda', :'taller', :'a1'));
select count(*) - :filas_antes from retail.transferencia_items_taller;`);
  const [noCosido, entreTiendas, alTaller, sinFilas] = lineas(r);
  esperar("una prenda comprada y una con solo muestra salen del Taller sin pedir precio", r.ok && noCosido === "SIN_ERROR", r);
  esperar("entre tiendas no se pide precio del Taller", r.ok && entreTiendas === "SIN_ERROR", r);
  esperar("ni de vuelta al Taller", r.ok && alTaller === "SIN_ERROR", r);
  esperar("y ninguna de esas cajas guarda precio del Taller", r.ok && sinFilas === "0", r);
}

// 6. Lo enviado no se toca; anular la caja no lo borra.
{
  const r = correr(`${ESCENA}
select retail.fijar_precio_taller(:'ord3', 30) as _p \\gset
select pg_temp.enviar(:'taller', :'tienda', jsonb_build_array(pg_temp.linea(:'a1', 2))) as tras \\gset
select pg_temp.intento('update retail.transferencia_items_taller set costo_real = 1');
select pg_temp.intento('delete from retail.transferencia_items_taller');
select retail.anular_traslado(:'tras', 'Prueba: se anuló antes de salir', gen_random_uuid()) is not null as _a \\gset
select pg_temp.guardado(:'tras');`);
  const [cambiar, borrar, trasAnular] = lineas(r);
  esperar("el precio y el costo con que salió no se cambian", r.ok && cambiar === "envio_taller_inmutable", r);
  esperar("ni se borran", r.ok && borrar === "envio_taller_inmutable", r);
  esperar("anular la caja no los borra (el ingreso lo decide la recepción, actividad 3)", r.ok && trasAnular === "1|ZZ-PTT-A:30.00:13.33", r);
}

// 7. Por fuera de las funciones, nada.
{
  const r = correr(`${ESCENA}
set local role authenticated;
select pg_temp.intento('select count(*) from retail.transferencia_items_taller');
select pg_temp.intento(format('insert into retail.transferencia_items_taller (transferencia_item_id, precio_taller_id) values (%L, %L)', gen_random_uuid(), gen_random_uuid()));
select pg_temp.intento(format('select retail.fn_costo_real_taller(%L, %L)', :'a1', :'taller'));
select pg_temp.intento(format('select retail.fn_es_modelo_del_taller(%L, %L)', :'prod_a', :'taller'));
select pg_temp.intento(format('select retail.fn_taller_precios_para_enviar(%L)', :'taller'));
reset role;`);
  const [leer, escribir, costo, modelo, lectura] = lineas(r);
  esperar("nadie lee la tabla directo", r.ok && leer === "42501", r);
  esperar("ni escribe en ella", r.ok && escribir === "42501", r);
  esperar("ni pide el costo real por fuera", r.ok && costo === "42501", r);
  esperar("ni la cuenta de qué modelo es del Taller", r.ok && modelo === "42501", r);
  esperar("la lectura del formulario sí se puede llamar", r.ok && lectura === "SIN_ERROR", r);
}

// 8. Lo que lee el formulario de envío.
{
  const r = correr(`${ESCENA}
select j ->> 'es_taller', j ->> 'puede_fijar',
       not exists (select 1 from jsonb_array_elements(j -> 'modelos') m where m ->> 'producto_id' in (:'prod_c', :'prod_m')),
       (select m ->> 'tiene_precio' || '|' || coalesce(m ->> 'precio', 'nulo') || '|' || (m ->> 'produccion_id' = :'ord3') || '|' || (m -> 'variantes' = jsonb_build_array(:'a1'))
          from jsonb_array_elements(j -> 'modelos') m where m ->> 'producto_id' = :'prod_a')
  from (select retail.fn_taller_precios_para_enviar(:'taller') j) x;
select retail.fijar_precio_taller(:'ord3', 30) as _p \\gset
select m ->> 'tiene_precio' || '|' || (m ->> 'precio')
  from jsonb_array_elements(retail.fn_taller_precios_para_enviar(:'taller') -> 'modelos') m where m ->> 'producto_id' = :'prod_a';
select retail.fn_taller_precios_para_enviar(:'tienda') ->> 'es_taller';
${cambiaA(MICAELA)}
select pg_temp.intento(format('select retail.fn_taller_precios_para_enviar(%L)', :'taller'));
update retail.colaboradores set ubicacion_asignada_id = :'taller' where persona_id = :'micaela';
select j ->> 'puede_fijar', (select m ->> 'precio' from jsonb_array_elements(j -> 'modelos') m where m ->> 'producto_id' = :'prod_a')
  from (select retail.fn_taller_precios_para_enviar(:'taller') j) x;
update retail.colaboradores set rol_id = '44444444-4444-4444-8444-0000000000c1' where persona_id = :'micaela';
select j ->> 'puede_fijar', (select (m ->> 'tiene_precio') || '|' || coalesce(m ->> 'precio', 'nulo') from jsonb_array_elements(j -> 'modelos') m where m ->> 'producto_id' = :'prod_a')
  from (select retail.fn_taller_precios_para_enviar(:'taller') j) x;`);
  const [antes, despues, tienda, otraSede, delTaller, sinCostos] = lineas(r);
  esperar("el formulario ve que A no tiene precio, desde qué orden ponerlo y qué prendas son (sin C ni M)", r.ok && antes === "true|true|t|false|nulo|true|true", r);
  esperar("con precio, lo ve con su monto", r.ok && despues === "true|30.00", r);
  esperar("desde una tienda no hay nada del Taller", r.ok && tienda === "false", r);
  esperar("una integrante de otra sede no lo lee", r.ok && otraSede === "42501", r);
  esperar("una del Taller que ve Producción puede poner el precio y lo ve", r.ok && delTaller === "true|30.00", r);
  esperar("una del Taller sin Producción ni costos sabe que tiene precio, pero no cuál ni puede fijarlo", r.ok && sinCostos === "false|true|nulo", r);
}

// 9. Lo que lee el detalle del traslado.
{
  const r = correr(`${ESCENA}
select retail.fijar_precio_taller(:'ord3', 30) as _p \\gset
select pg_temp.enviar(:'taller', :'tienda', jsonb_build_array(pg_temp.linea(:'a1', 6), pg_temp.linea(:'c1', 1))) as tras \\gset
select j ->> 've_costo', jsonb_array_length(j -> 'lineas'), j -> 'lineas' -> 0 ->> 'precio', j -> 'lineas' -> 0 ->> 'costo_real', j ->> 'total_precio', j ->> 'total_costo'
  from (select retail.fn_traslado_precios_taller(:'tras') j) x;
select pg_temp.cargar(:'c1', :'tienda', 1) as _ct \\gset
select pg_temp.enviar(:'tienda', :'tienda2', jsonb_build_array(pg_temp.linea(:'c1', 1))) as entre \\gset
${cambiaA(MICAELA)}
update retail.colaboradores set rol_id = '44444444-4444-4444-8444-0000000000c1' where persona_id = :'micaela';
select coalesce(retail.fn_traslado_precios_taller(:'tras')::text, 'nulo');
update retail.colaboradores set rol_id = '44444444-4444-4444-8444-0000000000c2' where persona_id = :'micaela';
select j ->> 've_costo', j -> 'lineas' -> 0 ->> 'precio', coalesce(j -> 'lineas' -> 0 ->> 'costo_real', 'nulo'), coalesce(j ->> 'total_costo', 'nulo')
  from (select retail.fn_traslado_precios_taller(:'tras') j) x;
update retail.colaboradores set rol_id = :'rol_micaela', ubicacion_asignada_id = :'taller' where persona_id = :'micaela';
select j ->> 've_costo', j -> 'lineas' -> 0 ->> 'costo_real' from (select retail.fn_traslado_precios_taller(:'tras') j) x;
${cambiaA(FELIPE)}
select coalesce(retail.fn_traslado_precios_taller(:'entre')::text, 'nulo');`);
  const [lider, sinCostos, conProductos, delTaller, entreTiendas] = lineas(r);
  // 6 × S/ 30 = 180; 6 × 13.33 = 79.98.
  esperar("el líder ve el precio y el costo de cada línea del Taller, y sus totales (la prenda comprada no cuenta)", r.ok && lider === "true|1|30.00|13.33|180.00|79.98", r);
  esperar("quien recibe sin ver costos no ve el precio", r.ok && sinCostos === "nulo", r);
  esperar("quien ve costos de prenda ve el precio, pero no el costo del Taller", r.ok && conProductos === "false|30.00|nulo|nulo", r);
  esperar("quien es del Taller y ve Producción ve también el costo real", r.ok && delTaller === "true|13.33", r);
  esperar("un traslado entre tiendas no trae precio del Taller", r.ok && entreTiendas === "nulo", r);
}

// K. El Taller cambia el precio mientras otra persona manda una caja del mismo modelo. Commitea.
if (process.env.BASE_DESECHABLE === "1") {
  const sufijo = Date.now().toString(36);
  const preparar = psql(`
begin;
${AYUDAS}
${cambiaA(FELIPE)}
select set_config('request.headers', '{}', true) as _h \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Carrera del precio ${sufijo}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod', 'ZZ-CPT-${sufijo}', 100, 0, true) returning id as var \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod', 'terminada', 5, 5, 50, now()) returning id as orden \\gset
select pg_temp.coser(:'orden', :'var', 5, 10) as _l \\gset
select retail.fijar_precio_taller(:'orden', 30) as _p \\gset
select :'orden' || '|' || :'var' || '|' || :'taller' || '|' || (select id from retail.ubicaciones where tipo = 'tienda' order by created_at limit 1);
commit;`).trim();
  const [orden, variante, taller, tienda] = preparar.split("\n").pop().split("|");
  const sesion = `begin;\n${cambiaA(FELIPE)}select set_config('request.headers', '{}', true) as _h \\gset\n${INTENTO}`;
  const p1 = psqlAsync(`${sesion}select pg_temp.intento('select retail.fijar_precio_taller(''${orden}'', 40, ''Subió la tela'')');\nselect pg_sleep(1.5);\ncommit;\n`);
  await dormir(400);
  const p2 = psqlAsync(
    `${sesion}select retail.iniciar_traslado('${taller}', '${tienda}', jsonb_build_array(jsonb_build_object('variante_id', '${variante}', 'cantidad', 1)), now() + interval '1 day') as tras \\gset\nselect pt.precio from retail.transferencia_items_taller x join retail.transferencia_items ti on ti.id = x.transferencia_item_id join retail.precios_taller pt on pt.id = x.precio_taller_id where ti.transferencia_id = :'tras';\ncommit;\n`,
  );
  const [s1, s2] = await Promise.all([p1, p2]);
  const r1 = s1.stdout.trim().split("\n").pop();
  const precioCaja = s2.stdout.trim().split("\n").pop();
  const vigente = psql(`select precio from retail.precios_taller where produccion_id = '${orden}' order by created_at desc, id desc limit 1;`).trim();
  esperar("K: el Taller cambia el precio", r1 === "SIN_ERROR", s1);
  esperar("K: la caja no espera a que termine", s2.code === 0 && s2.ms < 1000, s2);
  esperar("K: y sale con el precio que ya estaba guardado", precioCaja === "30.00", s2);
  esperar("K: al terminar, el vigente es el nuevo", vigente === "40.00", vigente);
} else {
  console.log("· K (dos sesiones a la vez) no corre: commitea. Para correrla: BASE_DESECHABLE=1, solo contra un Postgres desechable.");
}

console.log(fallos ? `\n${fallos} de ${casos} casos fallaron` : `\nTodo en orden (${casos} casos)`);
process.exit(fallos ? 1 : 0);
