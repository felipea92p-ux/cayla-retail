#!/usr/bin/env node
/**
 * Prueba de ADR-0734, actividad 3a de la opción A — El Taller y la tienda con dos costos (`20261204202000_dos_costos_taller_y_tienda.sql`).
 *
 * EL PROBLEMA. Una prenda tenía UN costo (ADR-0067): el promedio de todo lo que entró, esté donde esté. Cuando el Taller cierra una orden de 20
 * prendas a S/ 18 y en Lima quedan 60 compradas a S/ 64, el promedio único (S/ 52.50) no es lo que le costó la orden al Taller ni lo que valen las
 * de Lima: el precio del Taller (ADR-0733) y su margen se calcularían sobre un número que no es de nadie.
 *
 * QUÉ CUBRE
 *   1. la orden entra al costo del Taller y no se mezcla con lo de la tienda (18 y 64, no 52.50);
 *   2. una compra de la tienda no mueve el costo del Taller: justo antes de que el de tienda cambie, el Taller guarda el de antes (una apertura);
 *   3. sin libro (costo declarado en la ficha) no se separa nada: corregir la ficha corrige los dos, también después de que una caja cruce
 *      entre el Taller y una tienda (cruzar no vuelve oficial un costo que nadie compró);
 *   4. sin prendas fuera de los talleres, la tienda sigue al Taller;
 *   5. la caja que sale del Taller lleva su costo real (el del Taller, no el de tienda) y su precio; al entrar a una tienda se promedia ahí, al
 *      precio (la 3b, `venta_interna_taller.mjs`): el stock sube el margen del Taller y el redondeo, que el balance explica; la caja de una
 *      tienda al Taller entra al costo del Taller con el de la tienda;
 *   6. Existencias y el balance valen cada prenda al costo de su sede; hoy, la vista y la regla de a una dicen lo mismo en todo el stock; a una
 *      fecha, el Taller vale su última fila que llegó hasta entonces (por orden de llegada, también si dos transacciones se cruzan) y la tienda,
 *      el costo único de entonces, como antes;
 *   7. revertir un cierre devuelve el costo del Taller, y una compra de la tienda después ya no lo frena; un cierre de antes de los dos costos
 *      se revierte como siempre y el Taller vuelve con él (no se congela en el costo que se deshace);
 *   8. el costo atípico al cerrar una orden se pregunta contra el costo del Taller, no contra el de tienda;
 *   9. corregir una compra que entró al Taller se niega, con un aviso que lo dice;
 *  10. el historial del Taller solo agrega filas y solo de un Taller; nadie lo lee (ni su vista) ni lo escribe por fuera de las funciones; la
 *      migración se puede pegar dos veces;
 *  11. candados de forma: Existencias y el balance de hoy no preguntan fila por fila, el balance a una fecha pregunta por sede, `fn_costo_en_al`
 *      sigue en PL/pgSQL y ninguna función que la cuenta puede llamar lee el costo del Taller sin ser security definer.
 *
 * CÓMO. Cada bloque en su transacción con ROLLBACK, con prendas nuevas (un producto por prenda: sin talla ni color, dos variantes de un producto
 * chocarían en su código). Las órdenes se cosen y se revierten con las mismas funciones que usan `cerrar_produccion` y `revertir_produccion`
 * (`fn_recalcular_costo_variante`, `fn_revertir_costo_del_cierre`); las cajas, con las de Traslados, como la API (`set local role authenticated`).
 *
 * USO
 *   pnpm pruebas:dos-costos
 *   pnpm pruebas:dos-costos --base cayla_x   → contra otra base del mismo contenedor (una copia)
 */

import { execFileSync } from "node:child_process";
import { REHACER_DOS_COSTOS } from "./_deshacer_20261204202000.mjs";

const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: opera cualquier sede
const ARG_BASE = process.argv.indexOf("--base");
const BASE = ARG_BASE > 0 ? process.argv[ARG_BASE + 1] : "postgres";
const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

function correr(sql) {
  try {
    const salida = execFileSync("docker", ARGS, { input: `${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
    return { ok: true, salida: salida.trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const COMO_API = `set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
set local role authenticated;
`;
const COMO_POSTGRES = "reset role;\n";

/** `intento` devuelve la pista del error (`hint`) o, sin pista, su código; `mensaje`, el texto. `SIN_ERROR` si pasó. */
const AYUDAS = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_hint text; v_estado text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_hint = pg_exception_hint, v_estado = returned_sqlstate;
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
grant execute on function pg_temp.intento(text) to authenticated;
grant execute on function pg_temp.mensaje(text) to authenticated;
-- Coser y revertir como cerrar_produccion y revertir_produccion: el costo ANTES de aplicar el movimiento.
create function pg_temp.coser(p_orden uuid, p_var uuid, p_cant int, p_costo numeric) returns uuid language plpgsql as $f$
declare v_mov uuid; v_taller uuid;
begin
  select o.ubicacion_id into v_taller from retail.producciones o where o.id = p_orden;
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, produccion_id)
    values (p_var, v_taller, retail.fn_sububicacion_por_defecto(v_taller, 'entrada'), 'entrada', p_cant, 'produccion', p_orden)
    returning id into v_mov;
  perform retail.fn_recalcular_costo_variante(p_var, p_cant, p_costo, 'produccion', v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return v_mov;
end $f$;
create function pg_temp.revertir(p_orden uuid, p_var uuid, p_cant int) returns text language plpgsql as $f$
declare v_mov uuid; v_taller uuid;
begin
  select o.ubicacion_id into v_taller from retail.producciones o where o.id = p_orden;
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, produccion_id)
    values (p_var, v_taller, retail.fn_sububicacion_por_defecto(v_taller, 'venta'), 'salida', p_cant, 'reversion_produccion', p_orden)
    returning id into v_mov;
  perform retail.fn_revertir_costo_del_cierre(p_var, p_cant, p_orden, v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return 'OK';
exception when others then
  return coalesce(nullif(sqlerrm, ''), 'error');
end $f$;
-- Una compra recibida en una sede (con su costo) y una carga sin costo (como la carga inicial).
create function pg_temp.comprar(p_var uuid, p_ubic uuid, p_cant int, p_costo numeric) returns uuid language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
    values (p_var, p_ubic, retail.fn_sububicacion_por_defecto(p_ubic, 'entrada'), 'entrada', p_cant, 'recepcion') returning id into v_mov;
  perform retail.fn_recalcular_costo_variante(p_var, p_cant, p_costo, 'compra', v_mov);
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
-- Lo que vale hoy la prenda en el Taller y en la tienda: «taller|tienda».
create function pg_temp.costos(p_var uuid, p_taller uuid) returns text language sql as $f$
  select retail.fn_costo_taller(p_var, p_taller) || '|' || (select v.costo from retail.variantes v where v.id = p_var)
$f$;
-- Las filas del costo del Taller de una prenda, en orden: «origen:stock_previo:costo_resultante».
create function pg_temp.filas_taller(p_var uuid) returns text language sql as $f$
  select coalesce(string_agg(h.origen || ':' || h.stock_previo || ':' || h.costo_resultante, ',' order by h.orden), '-')
    from retail.costo_taller_historial h where h.variante_id = p_var
$f$;
`;

/** Una prenda nueva con su producto: `prenda("a", 150, 0)` deja :prod_a y :a. */
const prenda = (clave, precio, costo) => `insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Dos costos ${clave.toUpperCase()}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_${clave} \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_${clave}', 'ZZ-DC-${clave.toUpperCase()}', ${precio}, ${costo}, true)
  returning id as ${clave} \\gset`;
/** Una orden ya terminada del modelo en el Taller (como las cierra cerrar_produccion), para coserla con `pg_temp.coser`. */
const orden = (nombre, clave, cant, costoTela) => `insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_${clave}', 'terminada', ${cant}, ${cant}, ${costoTela}, now() - interval '1 day') returning id as ${nombre} \\gset`;

const ESCENA = `
set client_min_messages = warning;
begin;
${AYUDAS}
select set_config('request.headers', '{}', true) as _h \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
-- Autocuración: este Postgres puede no tener piso y almacén en Lima.
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'piso_venta');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Almacén de tienda', 'almacen_tienda' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'almacen_tienda');
${prenda("a", 150, 0)}
${orden("ord_a", "a", 20, 360)}
`;
/** A: 60 compradas en Lima a S/ 64 y una orden de 20 a S/ 18 cosida en el Taller. */
const A_COSIDA = `select pg_temp.comprar(:'a', :'lima', 60, 64) as _ca \\gset
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset`;
/** Manda :n de :a del Taller a Lima (con precio del Taller) y la deja en :tr, sin recibir. */
const ENVIAR_A_LIMA = (n) => `${COMO_API}select retail.fijar_precio_taller(:'ord_a', 30) as _p \\gset
select retail.iniciar_traslado(:'taller', :'lima', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n})), now() + interval '1 day') as tr \\gset
${COMO_POSTGRES}`;
const RECIBIR = (tr, v, n) => `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'${v}', ${n}) as _r \\gset
select retail.confirmar_traslado(:'${tr}') as _c \\gset
${COMO_POSTGRES}`;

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

// 1 y 6. La orden entra al costo del Taller; la tienda sigue con el suyo; Existencias y el balance valen cada sede a su costo.
// Existencias la pide la cuenta (sin sesión no ve ninguna sede); una suma vacía cuenta 0 (psql deja sin valor la variable de un NULL).
const EXISTENCIAS = (sede) => `coalesce((select valor from retail.fn_valor_inventario_existencias() where ubicacion_id = :'${sede}'), 0)`;
const BALANCE = (sede) => `coalesce((select valor from retail.fn_bal_stock(retail.fn_hoy_lima()) where ubicacion_id = :'${sede}'), 0)`;
{
  const r = correr(`${ESCENA}
${COMO_API}select ${EXISTENCIAS("taller")} as ex_taller0, ${EXISTENCIAS("lima")} as ex_lima0 \\gset
${COMO_POSTGRES}select ${BALANCE("taller")} as bal_taller0 \\gset
${A_COSIDA}
select pg_temp.costos(:'a', :'taller');
select retail.fn_costo_en(:'a', :'taller') || '|' || retail.fn_costo_en(:'a', :'lima');
select pg_temp.filas_taller(:'a');
${COMO_API}select ${EXISTENCIAS("taller")} - :ex_taller0, ${EXISTENCIAS("lima")} - :ex_lima0;
${COMO_POSTGRES}select ${BALANCE("taller")} - :bal_taller0;`);
  const [costos, porSede, filas, existencias, balance] = lineas(r);
  esperar("1. la orden de 20 a S/ 18 entra al costo del Taller (18) y las 60 de Lima siguen a 64: no se mezclan en 52.50", r.ok && costos === "18.00|64.00", r);
  esperar("   fn_costo_en vale cada sede a su costo", r.ok && porSede === "18.00|64.00", r);
  esperar("   el Taller tiene una fila, la de la orden", r.ok && filas === "produccion:0:18.00", r);
  esperar("6. Existencias suma lo del Taller a 18 (20 × 18 = 360) y lo de Lima a 64 (60 × 64 = 3840)", r.ok && existencias === "360.00|3840.00", r);
  esperar("   y el balance, lo del Taller a 18", r.ok && balance === "360.00", r);
}

// 2. Una compra de la tienda no mueve el costo del Taller: el de antes queda guardado con una apertura, una sola vez.
{
  const r = correr(`${ESCENA}
${prenda("b", 100, 20)}
select pg_temp.cargar(:'b', :'taller', 10) as _cb \\gset
select pg_temp.costos(:'b', :'taller'), pg_temp.filas_taller(:'b');
select pg_temp.comprar(:'b', :'lima', 5, 30) as _c1 \\gset
select pg_temp.costos(:'b', :'taller'), pg_temp.filas_taller(:'b');
select pg_temp.comprar(:'b', :'lima', 5, 40) as _c2 \\gset
select pg_temp.costos(:'b', :'taller'), pg_temp.filas_taller(:'b');`);
  const [antes, trasPrimera, trasSegunda] = lineas(r);
  esperar("2. sin libro, las 10 del Taller valen el costo de la ficha (20), sin filas propias", r.ok && antes === "20.00|20.00|-", r);
  esperar("   la primera compra de Lima (5 a S/ 30) deja la tienda en 30 y el Taller en 20: la apertura guarda el de antes", r.ok && trasPrimera === "20.00|30.00|apertura:10:20.00", r);
  esperar("   la segunda (5 a S/ 40) promedia la tienda (35) y no abre otra fila", r.ok && trasSegunda === "20.00|35.00|apertura:10:20.00", r);
}

// 3 y 4. Sin libro, corregir la ficha corrige los dos; sin prendas fuera de los talleres, la tienda sigue al Taller.
{
  const r = correr(`${ESCENA}
${prenda("c", 100, 15)}
select pg_temp.cargar(:'c', :'taller', 4) as _cc \\gset
update retail.variantes set costo = 18 where id = :'c';
select pg_temp.costos(:'c', :'taller'), pg_temp.filas_taller(:'c');
${prenda("d", 100, 0)}
${orden("ord_d", "d", 10, 180)}
select pg_temp.coser(:'ord_d', :'d', 10, 18) as _od \\gset
select pg_temp.costos(:'d', :'taller'), pg_temp.filas_taller(:'d');`);
  const [ficha, sigue] = lineas(r);
  esperar("3. sin libro, la ficha pasa de 15 a 18 y el Taller la sigue: no se abre nada", r.ok && ficha === "18.00|18.00|-", r);
  esperar("4. sin prendas fuera de los talleres, la orden de 10 a S/ 18 deja la tienda también en 18", r.ok && sigue === "18.00|18.00|produccion:0:18.00", r);
}

// 3. Sin libro, una caja que cruza del Taller a Lima no cambia nada: el costo declarado no se vuelve oficial y la ficha lo sigue corrigiendo.
{
  const r = correr(`${ESCENA}
${prenda("n", 100, 15)}
select pg_temp.cargar(:'n', :'taller', 10) as _cn \\gset
${COMO_API}select retail.iniciar_traslado(:'taller', :'lima', jsonb_build_array(jsonb_build_object('variante_id', :'n', 'cantidad', 5)), now() + interval '1 day') as tr3 \\gset
${COMO_POSTGRES}${RECIBIR("tr3", "n", 5)}
select pg_temp.costos(:'n', :'taller'), pg_temp.filas_taller(:'n'), (select count(*) from retail.costo_historial where variante_id = :'n');
update retail.variantes set costo = 18 where id = :'n';
select pg_temp.costos(:'n', :'taller');`);
  const [cruce, ficha] = lineas(r);
  esperar("3. sin libro, la caja del Taller a Lima no toca el costo: 15 en los dos y ninguna fila en ningún libro", r.ok && cruce === "15.00|15.00|-|0", r);
  esperar("   el costo declarado sigue sin ser oficial: la ficha lo corrige a 18 y el Taller lo sigue", r.ok && ficha === "18.00|18.00", r);
}

// 5 y 6. La caja del Taller a Lima lleva el costo del Taller y su precio; entra a Lima al precio (3b) y el stock sube el margen del Taller
// (el balance explica el redondeo). La de Lima al Taller entra al costo del Taller con el de Lima.
{
  const r = correr(`${ESCENA}
${A_COSIDA}
${ENVIAR_A_LIMA(10)}
select (select x.costo_real || '|' || pt.precio from retail.transferencia_items ti
          join retail.transferencia_items_taller x on x.transferencia_item_id = ti.id
          join retail.precios_taller pt on pt.id = x.precio_taller_id
         where ti.transferencia_id = :'tr');
select coalesce((select sum(valor) from retail.fn_bal_stock(retail.fn_hoy_lima())), 0) + coalesce(retail.fn_bal_transito(retail.fn_hoy_lima()), 0) as valor0,
       coalesce((select monto from retail.fn_bal_causas_mercaderia(retail.fn_hoy_lima(), retail.fn_hoy_lima()) where clave = 'redondeo'), 0) as redondeo0 \\gset
${RECIBIR("tr", "a", 10)}
select pg_temp.costos(:'a', :'taller'),
       (select origen || ':' || stock_previo || ':' || costo_anterior || ':' || costo_unitario_nuevo || ':' || costo_resultante
          from retail.costo_historial where variante_id = :'a' order by orden desc limit 1);
select round((coalesce((select sum(valor) from retail.fn_bal_stock(retail.fn_hoy_lima())), 0) + coalesce(retail.fn_bal_transito(retail.fn_hoy_lima()), 0) - :valor0)
             + (coalesce((select monto from retail.fn_bal_causas_mercaderia(retail.fn_hoy_lima(), retail.fn_hoy_lima()) where clave = 'redondeo'), 0) - :redondeo0), 2),
       round(coalesce((select sum(valor) from retail.fn_bal_stock(retail.fn_hoy_lima())), 0) + coalesce(retail.fn_bal_transito(retail.fn_hoy_lima()), 0) - :valor0, 2);
select pg_temp.costos(:'a', :'taller');`);
  const [caja, trasLima, cuadre, alFinal] = lineas(r);
  esperar("5. la caja guarda el costo real del Taller (18), no el de tienda (64), y el precio del Taller (30)", r.ok && caja === "18.00|30.00", r);
  esperar("   al entrar a Lima se promedia ahí, al precio del Taller (3b): (60 × 64 + 10 × 30) / 70 = 59.14; el Taller sigue en 18 y la fila es 'traslado'",
    r.ok && trasLima === "18.00|59.14|traslado:60:64.00:30.00:59.14", r);
  esperar("6. el stock sube 119.80: el margen del Taller (10 × (30 − 18) = 120) menos 0.20 de redondeo, que el balance explica", r.ok && cuadre === "120.00|119.80", r);
  esperar("   y el Taller no se movió: sigue en 18", r.ok && alFinal === "18.00|59.14", r);
}

// 5. La caja de una tienda al Taller entra al costo del Taller con lo que costaba en la tienda al salir. (Su propia prenda: dentro de UNA
// transacción todas las filas del libro llevan la misma hora, y lo que costaba «al salir» tiene que salir de una sola fila.)
{
  const r = correr(`${ESCENA}
${prenda("h", 100, 20)}
select pg_temp.cargar(:'h', :'taller', 10) as _ch \\gset
select pg_temp.comprar(:'h', :'lima', 10, 40) as _c4 \\gset
select pg_temp.costos(:'h', :'taller'), pg_temp.filas_taller(:'h');
${COMO_API}select retail.iniciar_traslado(:'lima', :'taller', jsonb_build_array(jsonb_build_object('variante_id', :'h', 'cantidad', 5)), now() + interval '1 day') as tr2 \\gset
${COMO_POSTGRES}${RECIBIR("tr2", "h", 5)}
select pg_temp.costos(:'h', :'taller'), pg_temp.filas_taller(:'h');`);
  const [antes, vuelta] = lineas(r);
  esperar("5. el Taller tiene 10 a 20 y Lima compró 10 a 40", r.ok && antes === "20.00|40.00|apertura:10:20.00", r);
  esperar("   la caja de Lima al Taller (5 a 40) entra al costo del Taller: (10 × 20 + 5 × 40) / 15 = 26.67; Lima sigue en 40", r.ok && vuelta === "26.67|40.00|apertura:10:20.00,traslado:10:26.67", r);
}

// 6. Las tres lecturas del costo por sede dicen lo mismo. HOY, de a muchas (la vista `costo_taller_hoy`) y de a una (`fn_costo_en`), en todo el
// stock. A UNA FECHA (`fn_costo_en_al`), el Taller toma la última fila que llegó hasta entonces y la tienda, el costo único de entonces, como antes.
// Las filas del Taller llevan su hora a mano: dentro de UNA transacción todas llevarían la misma.
{
  const FILA_TALLER = (v, costo, hace) => `(:'${v}', :'taller', 5, ${costo}, 0, ${costo}, ${costo}, 'apertura', now() - interval '${hace}')`;
  const r = correr(`${ESCENA}
${A_COSIDA}
${prenda("k", 100, 10)}
${prenda("m", 100, 10)}
select pg_temp.cargar(:'k', :'taller', 5) as _ck \\gset
select pg_temp.cargar(:'m', :'taller', 5) as _cm \\gset
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, created_at)
  values ${FILA_TALLER("k", 12, "3 days")}, ${FILA_TALLER("k", 15, "1 day")};
-- Dos transacciones que se cruzan: la que empezó antes (su hora es la más vieja) espera el candado y escribe DESPUÉS, sobre lo que dejó la otra.
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, created_at)
  values ${FILA_TALLER("m", 20, "1 minute")};
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, created_at)
  values ${FILA_TALLER("m", 22, "2 minutes")};
select concat_ws('|', retail.fn_costo_en_al(:'k', :'taller', now() - interval '5 days'), retail.fn_costo_en_al(:'k', :'taller', now() - interval '2 days'),
                      retail.fn_costo_en_al(:'k', :'taller', now() - interval '12 hours'), retail.fn_costo_en_al(:'k', :'lima', now() - interval '2 days'),
                      retail.fn_costo_en(:'k', :'taller'));
select retail.fn_costo_en(:'m', :'taller') || '|' || retail.fn_costo_en_al(:'m', :'taller', now());
select count(*) filter (where coalesce(ct.costo, v.costo) is distinct from retail.fn_costo_en(s.variante_id, s.ubicacion_id)) || '|'
       || (count(*) filter (where ct.costo is not null) >= 3)
  from retail.stock s
  join retail.variantes v on v.id = s.variante_id
  left join retail.costo_taller_hoy ct on ct.variante_id = s.variante_id and ct.ubicacion_id = s.ubicacion_id;
select count(*) filter (where retail.fn_costo_en_al(s.variante_id, s.ubicacion_id, now()) is distinct from retail.fn_costo_variante_al(s.variante_id, now())
                           or retail.fn_costo_en_al(s.variante_id, s.ubicacion_id, now() - interval '2 days')
                              is distinct from retail.fn_costo_variante_al(s.variante_id, now() - interval '2 days')) || '|' || (count(*) > 0)
  from retail.stock s
 where retail.fn_taller_de_la_sede(s.ubicacion_id) is null;
select count(*) filter (where retail.fn_costo_en_al(ct.variante_id, ct.ubicacion_id, now()) is distinct from ct.costo)
  from retail.costo_taller_hoy ct;`);
  const [k, cruce, hoy, tiendas, aLaHora] = lineas(r);
  esperar("6. a una fecha, el Taller vale lo de entonces: antes de su primera fila, el costo único (10); luego 12 y 15; Lima, el costo único (10)", r.ok && k === "10.00|12.00|15.00|10.00|15.00", r);
  esperar("   dos transacciones cruzadas: hoy y «a la hora de ahora» toman la fila que llegó última (22), aunque su hora sea la más vieja", r.ok && cruce === "22.00|22.00", r);
  esperar("   hoy, la vista y fn_costo_en dan lo mismo en todo el stock (y la vista trae las prendas con libro del Taller)", r.ok && hoy === "0|true", r);
  esperar("   en las tiendas, a una fecha, nada cambió: fn_costo_en_al da lo mismo que el costo único (fn_costo_variante_al)", r.ok && tiendas === "0|true", r);
  esperar("   en el Taller, «a la hora de ahora» es lo mismo que hoy", r.ok && aLaHora === "0", r);
}

// 7. Revertir un cierre devuelve el costo del Taller: una compra de la tienda después ya no lo frena.
{
  const r = correr(`${ESCENA}
${A_COSIDA}
select pg_temp.comprar(:'a', :'lima', 10, 70) as _c3 \\gset
select pg_temp.revertir(:'ord_a', :'a', 20);
select pg_temp.costos(:'a', :'taller'), pg_temp.filas_taller(:'a'),
       (select count(*) from retail.costo_historial where variante_id = :'a' and origen = 'reversion');`);
  const [rev, despues] = lineas(r);
  esperar("7. con una compra de Lima después del cierre, revertirlo igual se puede (son costos distintos)", r.ok && rev === "OK", r);
  esperar("   el Taller vuelve a lo de antes de la orden (64, lo que valía entonces) y Lima sigue en su promedio (64.86)", r.ok && despues === "64.00|64.86|produccion:0:18.00,reversion:20:64.00|1", r);
}

// 7. Un cierre de antes de los dos costos (sin fila del Taller) se revierte como siempre, y el Taller vuelve con él.
{
  const r = correr(`${ESCENA}
${prenda("e", 100, 12)}
${orden("ord_e", "e", 10, 180)}
select pg_temp.coser(:'ord_e', :'e', 10, 18) as _oe \\gset
-- Así quedaba un cierre de antes: sin su fila del Taller (se quita dentro de la transacción, saltando el candado de solo agregar).
alter table retail.costo_taller_historial disable trigger costo_taller_historial_sin_update;
delete from retail.costo_taller_historial where variante_id = :'e';
alter table retail.costo_taller_historial enable trigger costo_taller_historial_sin_update;
select pg_temp.costos(:'e', :'taller'), pg_temp.filas_taller(:'e');
select pg_temp.revertir(:'ord_e', :'e', 10);
select pg_temp.costos(:'e', :'taller'), pg_temp.filas_taller(:'e');`);
  const [antes, rev, despues] = lineas(r);
  esperar("7. el cierre de antes dejó un solo costo, 18, sin filas del Taller", r.ok && antes === "18.00|18.00|-", r);
  esperar("   se revierte", r.ok && rev === "OK", r);
  esperar("   y los dos costos vuelven a 12: el Taller abre en el de antes del cierre, no se congela en el 18 que se deshace", r.ok && despues === "12.00|12.00|apertura:10:12.00", r);
}

// 8. El costo atípico al cerrar una orden se pregunta contra el costo del Taller (18), no contra el de tienda (64).
{
  const r = correr(`${ESCENA}
${A_COSIDA}
-- abrir_produccion no la llama una cuenta (la llama otra función): se abre como postgres con la sesión de Felipe.
${COMO_API}${COMO_POSTGRES}select retail.abrir_produccion(:'taller', :'prod_a', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 10)), 0, 0, 0, false) as ord_x \\gset
update retail.producciones set costo_tela = 180 where id = :'ord_x';
${COMO_API}select pg_temp.intento(format('select retail.cerrar_produccion(%L, %L::jsonb, null, null, null)', :'ord_x',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 10))::text));
${COMO_POSTGRES}select pg_temp.costos(:'a', :'taller');`);
  const [cierre, costos] = lineas(r);
  esperar("8. una orden a S/ 18 cierra sin preguntar: el Taller está en 18 (contra los 64 de tienda habría salido «bajó mucho»)", r.ok && cierre === "SIN_ERROR", r);
  esperar("   y entra al Taller (18) sin tocar la tienda (64)", r.ok && costos === "18.00|64.00", r);
}

// 9. Corregir una compra que entró al Taller se niega; una de tienda, no.
{
  const r = correr(`${ESCENA}
${prenda("f", 100, 10)}
${prenda("g", 100, 10)}
select pg_temp.comprar(:'f', :'taller', 5, 25) as _cf \\gset
select pg_temp.comprar(:'g', :'lima', 5, 25) as _cg \\gset
select max(created_at) as en_f from retail.costo_historial where variante_id = :'f' \\gset
select max(created_at) as en_g from retail.costo_historial where variante_id = :'g' \\gset
select coalesce(retail.fn_costo_compra_corregible(:'prod_f', :'en_f'), 'corregible') || '|' || coalesce(retail.fn_costo_compra_corregible(:'prod_g', :'en_g'), 'corregible');
${COMO_API}select pg_temp.intento(format('select retail.corregir_costo_de_compra(%L, %L::timestamptz, 30, %L, false)', :'prod_f', :'en_f', 'el papel decía 30'));
${COMO_POSTGRES}select pg_temp.costos(:'f', :'taller');`);
  const [codigos, aviso, costos] = lineas(r);
  esperar("9. la compra que entró al Taller no se corrige desde Costo (costo_del_taller); la de Lima sí", r.ok && codigos === "costo_del_taller|corregible", r);
  esperar("   el aviso dice por qué, también por una caja que llegó del Taller", r.ok && (aviso ?? "").startsWith("Este costo lo movió el Taller") && (aviso ?? "").includes("una caja que llegó de allá"), r);
  esperar("   y no cambió nada: el Taller en 25, la tienda sigue al Taller (no hay ninguna fuera)", r.ok && costos === "25.00|25.00", r);
}

// 10. El historial del Taller: solo agrega filas, solo de un Taller, nadie lo toca por fuera; la migración se pega dos veces.
{
  const r = correr(`${ESCENA}
${A_COSIDA}
select pg_temp.intento(format('update retail.costo_taller_historial set costo_resultante = 1 where variante_id = %L', :'a'));
select pg_temp.intento(format('delete from retail.costo_taller_historial where variante_id = %L', :'a'));
select pg_temp.mensaje(format($q$insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva,
  costo_unitario_nuevo, costo_resultante, origen) values (%L, %L, 0, 5, 0, 5, 5, 'apertura')$q$, :'a', :'lima'));
select concat_ws(',',
  has_table_privilege('authenticated', 'retail.costo_taller_historial', 'select'), has_table_privilege('anon', 'retail.costo_taller_historial', 'select'),
  has_table_privilege('authenticated', 'retail.costo_taller_historial', 'insert'),
  has_table_privilege('authenticated', 'retail.costo_taller_hoy', 'select'), has_table_privilege('anon', 'retail.costo_taller_hoy', 'select'),
  has_function_privilege('authenticated', 'retail.fn_costo_en(uuid,uuid)', 'execute'), has_function_privilege('anon', 'retail.fn_costo_taller(uuid,uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_costo_en_al(uuid,uuid,timestamptz)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_costo_taller_se_separa()', 'execute'), has_function_privilege('anon', 'retail.fn_costo_cruza_al_entrar()', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_recalcular_costo_variante(uuid,integer,numeric,text,uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_revertir_costo_del_cierre(uuid,integer,uuid,uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_valor_inventario_existencias()', 'execute'));
select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text)) as huella0
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f' \\gset
select count(*) as filas0 from retail.costo_taller_historial \\gset
${REHACER_DOS_COSTOS}
${REHACER_DOS_COSTOS}
select (select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text))
          from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f') = :'huella0',
       (select count(*) from retail.costo_taller_historial) = :filas0,
       (select count(*) from pg_trigger where tgname in ('trg_costo_taller_se_separa', 'trg_costo_cruza_al_entrar', 'costo_taller_historial_sin_update',
                                                         'costo_taller_historial_solo_del_taller') and not tgisinternal);`);
  const [cambiar, borrar, otraSede, permisos, pegar] = lineas(r).filter((l) => l !== "");
  esperar("10. el historial del Taller no se cambia ni se borra", r.ok && cambiar === "costo_taller_inmutable" && borrar === "costo_taller_inmutable", r);
  esperar("    y solo guarda costos de un Taller (una tienda se rechaza)", r.ok && otraSede !== "SIN_ERROR" && /taller/i.test(otraSede ?? ""), r);
  esperar("    nadie lee ni escribe el historial o su vista por fuera, ni llama sus funciones; Existencias sí la llama la cuenta", r.ok && permisos === "f,f,f,f,f,f,f,f,f,f,f,f,t", r);
  esperar("    la migración se pega dos veces: las mismas funciones, las mismas filas, los mismos cuatro disparadores", r.ok && pegar === "t|t|4", r);
}

// 11. Candados de forma: lo que valoriza muchas prendas no vuelve a preguntar fila por fila (Existencias pasaba de 12 a 180 ms), el balance a una
// fecha pregunta por sede, y ninguna función que la cuenta puede llamar lee el costo del Taller sin ser security definer (sería «permiso denegado»).
{
  const r = correr(`set client_min_messages = warning;
begin;
select (select bool_and(position('costo_taller_hoy' in pg_get_functiondef(f::regprocedure)) > 0
                        and position('fn_costo_en(' in pg_get_functiondef(f::regprocedure)) = 0)
          from unnest(array['retail.fn_valor_inventario_existencias()', 'retail.fn_bal_stock(date)', 'retail.fn_bal_transito(date)']) f);
-- La mercadería a una fecha (ADR-0761) no llama a fn_costo_en_al prenda por prenda (144 mil llamadas): cruza una vez con las dos historias, y la del
-- Taller, por sede. Que dé lo mismo que fn_costo_en_al, prenda por prenda, lo prueba finanzas_bajo_el_tope.mjs. Lo que viaja sí la llama.
select (select position('fn_costo_variante_al(' in f) = 0 and position('fn_costo_en_al(' in f) = 0
               and position('retail.costo_taller_historial h' in f) > 0 and position('dt.ubicacion_id = a.ubicacion_id' in f) > 0
          from pg_get_functiondef('retail.fn_bal_stock(date)'::regprocedure) f)
   and (select position('fn_costo_variante_al(' in f) = 0 and position('fn_costo_en_al(' in f) > 0
          from pg_get_functiondef('retail.fn_bal_transito(date)'::regprocedure) f);
select l.lanname from pg_proc p join pg_language l on l.oid = p.prolang where p.oid = 'retail.fn_costo_en_al(uuid,uuid,timestamptz)'::regprocedure;
select coalesce(string_agg(p.oid::regprocedure::text, ', '), 'ninguna')
  from pg_proc p
 where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f' and not p.prosecdef
   and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))
   -- El case: pg_get_functiondef falla con un agregado, y el WHERE no promete en qué orden evalúa.
   and case when p.prokind = 'f' then pg_get_functiondef(p.oid) ~ 'costo_taller_hoy|costo_taller_historial|fn_costo_en\\(|fn_costo_en_al\\(|fn_costo_taller\\(' end;`);
  const [deAMuchas, aUnaFecha, lenguaje, sueltas] = lineas(r);
  esperar("11. Existencias y el balance de hoy juntan la vista una vez: ninguno pregunta fn_costo_en fila por fila", r.ok && deAMuchas === "t", r);
  esperar("    el balance a una fecha valoriza al costo de cada sede (su historia o fn_costo_en_al), no al costo único", r.ok && aUnaFecha === "t", r);
  esperar("    fn_costo_en_al es PL/pgSQL: guarda su consulta preparada entre filas (en SQL, el diario tardaba 14 veces más)", r.ok && lenguaje === "plpgsql", r);
  esperar("    ninguna función que la cuenta puede llamar lee el costo del Taller sin ser security definer", r.ok && sueltas === "ninguna", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
