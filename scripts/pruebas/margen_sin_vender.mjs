#!/usr/bin/env node
/**
 * Prueba de ADR-0734, actividad 4 (opción A de ADR-0733) — El margen del Taller en lo que las tiendas no vendieron
 * (`20261205152000_margen_del_taller_sin_vender.sql`).
 *
 * EL PROBLEMA. Desde la 3b la tienda recibe la prenda del Taller a su precio y el Taller registra esa venta. La columna «Venta interna» quitaba
 * de CAYLA esa venta y el MISMO monto del costo, y eso solo vale para lo que la tienda ya vendió: lo que sigue en el estante lleva adentro una
 * ganancia del Taller que CAYLA todavía no ganó. CAYLA la mostraba como ganancia, y el Balance como mercadería.
 *
 * QUÉ CUBRE (el Taller cose 20 de A a S/ 18 y le pone precio 30; Lima la vende a 150)
 *   1. mientras la caja de 10 viaja desde el Taller no hay margen (vale a su costo); Lima, vacía, la recibe: el margen de A es 30 − 18 = 12 y lo
 *      que Lima no vendió lleva 10 × 12 = 120;
 *   2. estado de resultados: «Venta interna» resta 300 de ventas y 180 de costo (300 menos los 120 que siguen en el estante): CAYLA no cambia.
 *      Balance: la 201 sube 120, «Margen del Taller en prendas sin vender» resta 120; el activo, el patrimonio y el resultado del mes de CAYLA
 *      no cambian; «Cambios en el patrimonio», tampoco;
 *   3. Lima vende 4: el costo de CAYLA es el real (4 × 18 = 72) y Taller + Lima + «Venta interna» = lo que Lima vendió − 72, al céntimo; el
 *      resultado del mes del Balance y la ganancia del patrimonio son los del estado de resultados de CAYLA;
 *   4. un rango que empieza mañana no ve venta interna ni margen (lo que había al empezar se resta); uno desde ayer ve lo mismo que hoy;
 *   5. el Balance a fin del mes que viene: el margen sigue restando en la mercadería y sale de las utilidades acumuladas, no del resultado del mes;
 *   6. con 60 compradas a S/ 64 en Lima el margen se promedia como el costo: (60 × 0 + 10 × 12) / 70 = 1.714286 y las 70 llevan 120; vendidas
 *      35, quedan 60; el costo de CAYLA es el de Lima menos el margen de lo vendido;
 *   7. lo que viaja de Lima a Trujillo sigue llevando su margen; lo que está en el Taller no lleva;
 *   8. deshacer una compra en Lima (la reversión de `corregir_salida`, ADR-0735) devuelve el margen al de antes de esa compra;
 *   9. los mutantes: sin promediar, sin la regla de la reversión, contando el Taller, sin lo que viaja y sin restar lo de antes del rango:
 *      cada uno cambia una cifra de arriba;
 *  10. el relleno anota lo que ya pasó igual que el disparador; el margen anotado no se cambia ni se borra;
 *  11. nadie lee el margen por fuera; la migración se pega dos veces, se deshace y se rehace, también al volver a pegar la 3b y la 3a.
 *
 * CÓMO. Como `venta_interna_taller.mjs`: cada bloque en su transacción con ROLLBACK, con una prenda nueva y una orden ya terminada en el Taller;
 * las cajas van con las funciones de Traslados como la API y Finanzas se lee con la sesión de Felipe (líder: ve todo). El Balance necesita un
 * arranque: se registra hoy con la propuesta del sistema (y el capital que cuadra), como `balance.mjs`. Todo pasa HOY: cada cifra es la
 * diferencia entre una foto antes y otra después.
 *
 * USO
 *   pnpm pruebas:margen-sin-vender
 */

import { execFileSync } from "node:child_process";
import { REHACER_DOS_COSTOS } from "./_deshacer_20261204202000.mjs";
import { REHACER_VENTA_INTERNA } from "./_deshacer_20261204224000.mjs";
import { DESHACER_MARGEN, REHACER_MARGEN } from "./_deshacer_20261205152000.mjs";

const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: opera y ve todas las sedes
const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

function correr(sql) {
  try {
    const salida = execFileSync("docker", ARGS, { input: `${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
    return { ok: true, salida: salida.trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const SESION = `set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
`;
const COMO_API = "set local role authenticated;\n";
const COMO_POSTGRES = "reset role;\n";

const HOY = "retail.fn_hoy_lima()";
const FIN_DEL_MES_QUE_VIENE = `(date_trunc('month', ${HOY}) + interval '2 month' - interval '1 day')::date`;
const AYUDAS = `
-- Coser como cerrar_produccion: el costo ANTES de aplicar el movimiento.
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
-- Una compra recibida en una sede, con su costo (en el piso si se pide, para venderla; si no, donde entra una compra).
create function pg_temp.comprar(p_var uuid, p_ubic uuid, p_cant int, p_costo numeric, p_al_piso boolean default false) returns uuid language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
    values (p_var, p_ubic,
            case when p_al_piso then (select sb.id from retail.sububicaciones sb where sb.ubicacion_id = p_ubic and sb.tipo = 'piso_venta' order by sb.created_at limit 1)
                 else retail.fn_sububicacion_por_defecto(p_ubic, 'entrada') end,
            'entrada', p_cant, 'recepcion') returning id into v_mov;
  perform retail.fn_recalcular_costo_variante(p_var, p_cant, p_costo, 'compra', v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return v_mov;
end $f$;
-- El margen de la prenda hoy: el de su última fila anotada («-» si nunca tuvo una).
create function pg_temp.margen(p_var uuid) returns text language sql as $f$
  select coalesce((select g.margen::text from retail.margen_en_costo_tienda g join retail.costo_historial h on h.id = g.costo_historial_id
                    where h.variante_id = p_var order by h.orden desc limit 1), '-')
$f$;
-- El estado de resultados de un rango (hoy, si no se dice) en las columnas que importan: el Taller (T), Lima (L), «Venta interna» y CAYLA
-- → [ventas, costo, mermas, resultado].
create function pg_temp.er(p_taller uuid, p_lima uuid, p_desde date default retail.fn_hoy_lima(), p_hasta date default retail.fn_hoy_lima())
returns jsonb language sql as $f$
  select coalesce(jsonb_object_agg(x.clave, jsonb_build_array(x.ventas_netas, x.costo_ventas, x.mermas, x.resultado)), '{}') from (
    select case when e.ubicacion_id = p_taller then 'T' when e.ubicacion_id = p_lima then 'L' else e.unidad end as clave,
           e.ventas_netas, e.costo_ventas, e.mermas, e.resultado
      from retail.fn_estado_resultados(p_desde, p_hasta, null) e
     where e.ubicacion_id in (p_taller, p_lima) or e.unidad in ('venta_interna', 'consolidado')) x
$f$;
-- Lo que se movió entre dos fotos del estado de resultados, solo las columnas que cambiaron: «T:300.00:180.00:0.00|…» (ventas:costo:mermas).
create function pg_temp.delta_er(p_antes jsonb, p_despues jsonb) returns text language sql as $f$
  select coalesce(string_agg(d.k || ':' || round(d.v, 2) || ':' || round(d.c, 2) || ':' || round(d.m, 2), '|'
                             order by case d.k when 'T' then 1 when 'L' then 2 when 'venta_interna' then 3 else 4 end), '-')
    from (select ks.k,
                 coalesce((p_despues -> ks.k ->> 0)::numeric, 0) - coalesce((p_antes -> ks.k ->> 0)::numeric, 0) as v,
                 coalesce((p_despues -> ks.k ->> 1)::numeric, 0) - coalesce((p_antes -> ks.k ->> 1)::numeric, 0) as c,
                 coalesce((p_despues -> ks.k ->> 2)::numeric, 0) - coalesce((p_antes -> ks.k ->> 2)::numeric, 0) as m
            from (select jsonb_object_keys(p_antes) as k union select jsonb_object_keys(p_despues)) ks) d
   where d.v <> 0 or d.c <> 0 or d.m <> 0
$f$;
-- Cuánto se movió una cifra (0 ventas, 1 costo, 2 mermas, 3 resultado) de una columna entre dos fotos.
create function pg_temp.delta(p_antes jsonb, p_despues jsonb, p_clave text, p_i int) returns numeric language sql as $f$
  select coalesce((p_despues -> p_clave ->> p_i)::numeric, 0) - coalesce((p_antes -> p_clave ->> p_i)::numeric, 0)
$f$;
-- El Balance de CAYLA a una fecha, en lo que importa aquí.
create function pg_temp.balg(p_corte date) returns jsonb language sql as $f$
  select jsonb_build_object(
    'm201', coalesce(sum(b.monto) filter (where b.cuenta = '201'), 0),
    'margen', coalesce(sum(b.monto) filter (where b.cuenta = 'margen_taller'), 0),
    'activo', coalesce(sum(b.monto) filter (where b.seccion = 'activo'), 0),
    'pasivo', coalesce(sum(b.monto) filter (where b.seccion = 'pasivo'), 0),
    'patrimonio', coalesce(sum(b.monto) filter (where b.seccion = 'patrimonio'), 0),
    'mes', coalesce(sum(b.monto) filter (where b.cuenta = 'resultado_mes'), 0),
    'u591', coalesce(sum(b.monto) filter (where b.cuenta = '591'), 0))
    from retail.fn_balance_general(p_corte) b
$f$;
-- «201|margen del Taller|activo|pasivo + patrimonio|resultado del mes|utilidades acumuladas»: lo que se movió entre dos fotos del Balance.
create function pg_temp.delta_balg(a jsonb, b jsonb) returns text language sql as $f$
  select concat_ws('|', round((b ->> 'm201')::numeric - (a ->> 'm201')::numeric, 2), round((b ->> 'margen')::numeric - (a ->> 'margen')::numeric, 2),
                   round((b ->> 'activo')::numeric - (a ->> 'activo')::numeric, 2),
                   round((b ->> 'pasivo')::numeric + (b ->> 'patrimonio')::numeric - (a ->> 'pasivo')::numeric - (a ->> 'patrimonio')::numeric, 2),
                   round((b ->> 'mes')::numeric - (a ->> 'mes')::numeric, 2), round((b ->> 'u591')::numeric - (a ->> 'u591')::numeric, 2))
$f$;
-- «Cambios en el patrimonio» de hoy, las dos lecturas: por fechas (f) y del mes (c).
create function pg_temp.pat() returns jsonb language sql as $f$
  select jsonb_build_object('f', retail.fn_patrimonio_en_fechas(retail.fn_hoy_lima(), retail.fn_hoy_lima()), 'c', retail.fn_patrimonio_cambios(null, 1))
$f$;
-- «ganancia|otros|lo tuyo al final» de cada lectura: lo que se movió entre dos fotos.
create function pg_temp.delta_pat(a jsonb, b jsonb) returns text language sql as $f$
  select string_agg(concat_ws('|', round((b -> k ->> 'ganancia')::numeric - (a -> k ->> 'ganancia')::numeric, 2),
                                   round((b -> k ->> 'otros')::numeric - (a -> k ->> 'otros')::numeric, 2),
                                   round((b -> k -> 'fin' ->> 'total')::numeric - (a -> k -> 'fin' ->> 'total')::numeric, 2)), ' ' order by k)
    from unnest(array['c', 'f']) k
$f$;
-- Lo que dice un intento que la base rechaza: su pista (o su mensaje); «ok» si pasó.
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_pista text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_pista = pg_exception_hint;
  return coalesce(nullif(v_pista, ''), sqlerrm);
end $f$;
`;

/** Una prenda nueva con su producto: `prenda("a", 150, 0)` deja :prod_a y :a. */
const prenda = (clave, precio, costo) => `insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Margen sin vender ${clave.toUpperCase()}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_${clave} \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_${clave}', 'ZZ-MSV-${clave.toUpperCase()}', ${precio}, ${costo}, true)
  returning id as ${clave} \\gset`;
/** Una orden ya terminada del modelo en el Taller (como las cierra cerrar_produccion), para coserla con `pg_temp.coser`. */
const orden = (nombre, clave, cant, costoTela) => `insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_${clave}', 'terminada', ${cant}, ${cant}, ${costoTela}, now() - interval '1 day') returning id as ${nombre} \\gset`;

/** Un cambio a una función viva, dentro de la transacción (aborta si no encuentra su ancla). */
const MUTAR = (nombre, firma, ancla, nuevo) => `do $m$
declare
  d text := pg_get_functiondef('${firma}'::regprocedure);
begin
  if position($a$${ancla}$a$ in d) = 0 then
    raise exception 'el mutante «${nombre}» no encontró su ancla en ${firma}';
  end if;
  execute replace(d, $a$${ancla}$a$, $a$${nuevo}$a$);
end $m$;`;
/** Un mutante de lo que se LEE: cambia la función, pregunta `mira` (que diga «t» si la prueba lo ve) y deja todo como estaba. */
const MUTANTE = (nombre, firma, ancla, nuevo, mira) => `savepoint antes_del_mutante;
${MUTAR(nombre, firma, ancla, nuevo)}
select ${mira};
rollback to savepoint antes_del_mutante;`;

/** El Taller, Lima con piso y almacén y su caja abierta, la prenda A (precio de venta 150) y su orden de 20 cosida a S/ 18. */
const escena = (alEmpezar = "") => `
set client_min_messages = warning;
begin;
${alEmpezar}${AYUDAS}
select set_config('request.headers', '{}', true) as _h \\gset
${SESION}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
-- Autocuración: este Postgres puede no tener piso y almacén en Lima.
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'piso_venta');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Almacén de tienda', 'almacen_tienda' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'almacen_tienda');
-- La caja de Lima abierta ANTES de las fotos: cerrar las que quedaron abiertas mueve el diario.
${COMO_API}select count(*) as _cerradas from (select retail.cerrar_caja(c.id, 0) from retail.cajas c where c.ubicacion_id = :'lima' and c.estado = 'abierta') x \\gset
select retail.abrir_caja(:'lima', 100.00, 'prueba automatizada') as caja \\gset
${COMO_POSTGRES}${prenda("a", 150, 0)}
${orden("ord_a", "a", 20, 360)}
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset
-- El margen que la base ya traía (de otras prendas): cada cifra de abajo se mide contra él.
select retail.fn_margen_sin_vender_al(${HOY}) as up0 \\gset
`;
const ESCENA = escena();
/** El arranque de hoy (si la base no tiene uno): la propuesta del sistema y el capital que la cuadra, como `balance.mjs`. */
const ARRANQUE = `create temp table prop on commit drop as select * from retail.fn_saldos_iniciales_propuesta(${HOY});
select coalesce((select jsonb_agg(jsonb_build_object('cuenta', p.cuenta, 'monto', p.monto, 'origen', 'sistema')) from prop p where p.origen = 'sistema'), '[]'::jsonb)
    || jsonb_build_array(jsonb_build_object('cuenta', '50', 'monto',
         coalesce((select sum(case when p.tipo = 'activo' and p.cuenta not like '39%' then p.monto when p.cuenta like '39%' then -p.monto
                                   when p.tipo = 'pasivo' then -p.monto else 0 end) from prop p where p.origen = 'sistema'), 0))) as lineas_arranque \\gset
select count(*) as _arranque from (select retail.registrar_saldo_inicial(${HOY}, :'lineas_arranque'::jsonb) where retail.fn_fecha_de_arranque() is null) x \\gset
`;
/** Manda :n de A del Taller a Lima al precio del Taller (S/ 30) y la deja en :tr, sin recibir. */
const ENVIAR_A_LIMA = (n) => `${COMO_API}select retail.fijar_precio_taller(:'ord_a', 30) as _p \\gset
-- ADR-0738 (7b-1, 20261208184000): la caja sale de un pedido de la tienda, el camino real: lo pedido es venta del Taller al recibir (sin
-- pedido, todo quedaría a prueba).
select retail.enviar_pedido_a_otra_sede(retail.pedir_a_otra_sede(:'lima', :'taller', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n}))), now() + interval '1 day') as tr \\gset
${COMO_POSTGRES}`;
/** Lima cuenta :n de A en :tr y confirma (`destino`: el piso, para venderlas; sin él, donde entra un traslado). */
const RECIBIR = (tr, v, n, destino = null) => `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'${v}', ${n}) as _r \\gset
select resultado as confirmado from retail.confirmar_traslado(:'${tr}'${destino ? `, '${destino}'` : ""}) \\gset
${COMO_POSTGRES}`;
/** Lima le vende :n de A a un cliente, a 150 en efectivo (sin comisión de tarjeta), en su caja abierta. */
const VENDER = (n) => `${COMO_API}select retail.registrar_venta(:'lima',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n}, 'precio_unitario', 150, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', ${n * 150})), null, gen_random_uuid()) as venta \\gset
${COMO_POSTGRES}set constraints all immediate;
`;
/** El margen sin vender de hoy menos el que la base ya traía: solo lo de esta prueba. */
const MARGEN_HOY = `round(retail.fn_margen_sin_vender_al(${HOY}) - :'up0'::numeric, 2)`;
const HUELLA = `(select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text))
                   from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f')`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 2000)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n").filter((l) => l !== "") : []);

console.log("El margen del Taller en lo que las tiendas no vendieron (ADR-0734, actividad 4)\n");

// 1 a 5. La caja, la venta, los rangos y el Balance del mes que viene.
{
  const r = correr(`${ESCENA}
${ARRANQUE}
${ENVIAR_A_LIMA(10)}
select pg_temp.er(:'taller', :'lima') as er0, pg_temp.balg(${HOY}) as balg0, pg_temp.balg(${FIN_DEL_MES_QUE_VIENE}) as balgf0, pg_temp.pat() as pat0 \\gset
select pg_temp.margen(:'a') || '|' || ${MARGEN_HOY};
${RECIBIR("tr", "a", 10, "piso_venta")}
select pg_temp.margen(:'a') || '|' || ${MARGEN_HOY};
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_balg(:'balg0'::jsonb, pg_temp.balg(${HOY}));
select pg_temp.delta_pat(:'pat0'::jsonb, pg_temp.pat());
-- Como lo lee la pantalla: con el rol de la API.
${COMO_API}select (select count(*) from retail.fn_estado_resultados(${HOY}, ${HOY}, null) e where e.unidad = 'venta_interna') || '|'
       || (select count(*) from retail.fn_balance_general(${HOY}) b where b.cuenta = 'margen_taller') || '|'
       || (retail.fn_patrimonio_en_fechas(${HOY}, ${HOY}) ->> 'sin_arranque');
${COMO_POSTGRES}-- 4. Un rango que empieza mañana; uno desde ayer.
select (select count(*) from retail.fn_estado_resultados(${HOY} + 1, ${HOY} + 1, null) e where e.unidad = 'venta_interna') || '|'
       || ((pg_temp.er(:'taller', :'lima', ${HOY} - 1, ${HOY}) -> 'venta_interna') = (pg_temp.er(:'taller', :'lima') -> 'venta_interna'));
${MUTANTE(
  "sin restar lo de antes del rango",
  "retail.fn_estado_resultados_de(date,date,uuid,retail.diario_armado)",
  " - retail.fn_margen_sin_vender_al(p_desde - 1) as delta",
  " as delta",
  `(select count(*) from retail.fn_estado_resultados(${HOY} + 1, ${HOY} + 1, null) e where e.unidad = 'venta_interna') > 0`,
)}
-- 3. Lima vende 4.
${VENDER(4)}
select ${MARGEN_HOY} || '|' || (select string_agg(vi.cantidad || '×' || vi.costo_unitario, ',') from retail.venta_items vi where vi.venta_id = :'venta');
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select concat_ws('|',
         round(pg_temp.delta(:'er0'::jsonb, e, 'T', 3) + pg_temp.delta(:'er0'::jsonb, e, 'L', 3) + pg_temp.delta(:'er0'::jsonb, e, 'venta_interna', 3), 2),
         round(pg_temp.delta(:'er0'::jsonb, e, 'L', 0) - 4 * 18, 2),
         round(pg_temp.delta(:'er0'::jsonb, e, 'consolidado', 3), 2),
         round((pg_temp.balg(${HOY}) ->> 'mes')::numeric - (:'balg0'::jsonb ->> 'mes')::numeric, 2),
         round((pg_temp.pat() -> 'f' ->> 'ganancia')::numeric - (:'pat0'::jsonb -> 'f' ->> 'ganancia')::numeric, 2),
         round((pg_temp.pat() -> 'c' ->> 'ganancia')::numeric - (:'pat0'::jsonb -> 'c' ->> 'ganancia')::numeric, 2))
  from (select pg_temp.er(:'taller', :'lima') as e) z;
select pg_temp.delta_balg(:'balg0'::jsonb, pg_temp.balg(${HOY}));
-- 5. El Balance a fin del mes que viene.
select pg_temp.delta_balg(:'balgf0'::jsonb, pg_temp.balg(${FIN_DEL_MES_QUE_VIENE})) || '|'
       || round(pg_temp.delta(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'), 'consolidado', 3), 2);`);
  const [viaja, recibida, er, bal, pat, comoApi, rangos, sinAntes, vendida, erVenta, aceptacion, balVenta, balMesQueViene] = lineas(r);
  esperar("1. mientras la caja viaja desde el Taller, A no tiene margen (vale a su costo)", r.ok && viaja === "-|0.00", r);
  esperar("   Lima, vacía, la recibe a 30: el margen de A es 30 − 18 = 12 y lo que Lima no vendió lleva 10 × 12 = 120", r.ok && recibida === "12.000000|120.00", r);
  esperar(
    "2. estado de resultados: el Taller vende 300 a 180; «Venta interna» resta 300 de ventas y 180 de costo (300 − 120 sin vender): CAYLA no cambia",
    r.ok && er === "T:300.00:180.00:0.00|venta_interna:-300.00:-180.00:0.00",
    r,
  );
  esperar(
    "   Balance: la 201 sube 120 y «Margen del Taller en prendas sin vender» resta 120; el activo, el patrimonio y el resultado del mes no cambian",
    r.ok && bal === "120.00|-120.00|0.00|0.00|0.00|0.00",
    r,
  );
  esperar("   «Cambios en el patrimonio», del mes y por fechas: ni la ganancia, ni «otros», ni lo tuyo cambian", r.ok && pat === "0.00|0.00|0.00 0.00|0.00|0.00", r);
  esperar("   con el rol de la API (la pantalla del líder): la fila «Venta interna», la línea del margen en el Balance y el patrimonio se leen", r.ok && comoApi === "1|1|false", r);
  esperar("4. un rango que empieza mañana no ve venta interna ni margen; uno desde ayer ve lo mismo que hoy", r.ok && rangos === "0|true", r);
  esperar("   (mutante: sin restar el margen de antes del rango, el de mañana mostraría una «Venta interna» que no hubo)", r.ok && sinAntes === "t", r);
  esperar("3. Lima vende 4 a su costo de tienda (4 × 30) y quedan 6 con margen: 6 × 12 = 72", r.ok && vendida === "72.00|4×30.00", r);
  esperar(
    "   el costo de Lima sube 120; «Venta interna» resta 300 − 72 = 228; el costo de CAYLA es el real: 4 × 18 = 72",
    r.ok && /^T:300\.00:180\.00:0\.00\|L:[0-9.]+:120\.00:0\.00\|venta_interna:-300\.00:-228\.00:0\.00\|consolidado:[0-9.]+:72\.00:0\.00$/.test(erVenta ?? ""),
    r,
  );
  const [suma, esperado, cayla, balMes, patF, patC] = (aceptacion ?? "").split("|");
  esperar(
    "   Taller + Lima + «Venta interna» = lo que Lima vendió − 72, al céntimo; y es el resultado de CAYLA, el del mes del Balance y la ganancia del patrimonio",
    r.ok && suma === esperado && [cayla, balMes, patF, patC].every((x) => x === suma),
    r,
  );
  const [b201, bMargen, bActivo, bPasPat] = (balVenta ?? "").split("|");
  esperar(
    "   Balance tras vender: la 201 vuelve a lo de antes de la caja, el margen resta 72 y el Balance cuadra",
    r.ok && b201 === "0.00" && bMargen === "-72.00" && bActivo === bPasPat,
    r,
  );
  const partes = (balMesQueViene ?? "").split("|");
  esperar(
    "5. a fin del mes que viene el margen sigue restando 72 en la mercadería y sale de las utilidades acumuladas, no del resultado del mes",
    r.ok && partes[0] === "0.00" && partes[1] === "-72.00" && partes[2] === partes[3] && partes[4] === "0.00" && partes[5] === partes[6],
    r,
  );
}

// 6. Con 60 compradas a S/ 64 en Lima: el margen se promedia como el costo.
{
  const r = correr(`${ESCENA}
select pg_temp.comprar(:'a', :'lima', 60, 64, true) as _ca \\gset
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 10, "piso_venta")}
select pg_temp.margen(:'a') || '|' || (select v.costo from retail.variantes v where v.id = :'a') || '|' || ${MARGEN_HOY};
select pg_temp.er(:'taller', :'lima') as er0 \\gset
${VENDER(35)}
select ${MARGEN_HOY} || '|' || round(pg_temp.delta(:'er0'::jsonb, e, 'L', 1), 2) || '|' || round(pg_temp.delta(:'er0'::jsonb, e, 'consolidado', 1), 2)
  from (select pg_temp.er(:'taller', :'lima') as e) z;`);
  const [promedio, vendidas] = lineas(r);
  esperar("6. con 60 a 64 en Lima, la caja promedia el costo, (60 × 64 + 10 × 30) / 70 = 59.14, y el margen, (60 × 0 + 10 × 12) / 70 = 1.714286: las 70 llevan 120", r.ok && promedio === "1.714286|59.14|120.00", r);
  esperar(
    "   vendidas 35, las 35 que quedan llevan 35 × 1.714286 = 60; Lima cuesta 35 × 59.14 = 2,069.90 y CAYLA, eso menos el margen de lo vendido: 2,069.90 − 60 = 2,009.90",
    r.ok && vendidas === "60.00|2069.90|2009.90",
    r,
  );
}

// 7. Lo que viaja de Lima a Trujillo sigue llevando su margen; lo que está en el Taller no lleva.
{
  const r = correr(`${ESCENA}
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 10)}
${COMO_API}select retail.iniciar_traslado(:'lima', :'tru', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 3)), now() + interval '1 day') as tr2 \\gset
${COMO_POSTGRES}select ${MARGEN_HOY};
${MUTANTE(
  "cuenta el Taller",
  "retail.fn_margen_sin_vender_al(date)",
  "where retail.fn_taller_de_la_sede(l.ubicacion_id) is null",
  "where true",
  `${MARGEN_HOY} <> 120`,
)}
${MUTANTE(
  "sin lo que viaja",
  "retail.fn_margen_sin_vender_al(date)",
  "where t.variante_id = any (v_lista) and retail.fn_taller_de_la_sede(t.ubicacion_origen_id) is null",
  "where false",
  `${MARGEN_HOY} <> 120`,
)}`);
  const [conViaje, cuentaTaller, sinViaje] = lineas(r);
  esperar("7. Lima manda 3 a Trujillo: las 7 de Lima y las 3 que viajan siguen llevando 12; las 10 del Taller, no: 10 × 12 = 120", r.ok && conViaje === "120.00", r);
  esperar("   (mutante: contando lo del Taller, la cuenta cambia)", r.ok && cuentaTaller === "t", r);
  esperar("   (mutante: sin lo que viaja, la cuenta cambia)", r.ok && sinViaje === "t", r);
}

// 8. Deshacer una compra en Lima devuelve el margen al de antes de esa compra (con y sin la regla de la reversión).
{
  const DESHACER_COMPRA = `select pg_temp.comprar(:'a', :'lima', 10, 64) as compra \\gset
select pg_temp.margen(:'a') || '|' || (select v.costo from retail.variantes v where v.id = :'a');
-- Como \`corregir_salida\` (ADR-0735, en main): la salida escrita, la fila de reversión que apunta a la entrada, el costo de antes, y la salida.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'a', :'lima', retail.fn_sububicacion_por_defecto(:'lima', 'entrada'), 'salida', 10, 'correccion') returning id as salida \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, revierte_movimiento_id)
  values (:'a', 20, 47, 10, 64, 30, 'reversion', :'salida', :'compra');
update retail.variantes set costo = 30 where id = :'a';
select retail.fn_aplicar_movimiento(:'salida') as _s \\gset
select pg_temp.margen(:'a') || '|' || ${MARGEN_HOY};`;
  const r = correr(`${ESCENA}
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 10)}
${DESHACER_COMPRA}`);
  const [conCompra, deshecha] = lineas(r);
  esperar("8. con la caja en Lima (12) entran 10 compradas a 64: costo (10 × 30 + 10 × 64) / 20 = 47 y margen (10 × 12) / 20 = 6", r.ok && conCompra === "6.000000|47.00", r);
  esperar("   deshacer esa compra devuelve el costo a 30 y el margen a 12: las 10 que quedan llevan 120", r.ok && deshecha === "12.000000|120.00", r);
  const m = correr(`${ESCENA}
${MUTAR("sin la regla de la reversión", "retail.fn_margen_anotar(uuid)", "if v_h.revierte_movimiento_id is not null then", "if false then")}
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 10)}
${DESHACER_COMPRA}`);
  const [, mutada] = lineas(m);
  esperar("   (mutante: sin la regla de la reversión, el margen se perdería)", m.ok && mutada !== undefined && mutada !== "12.000000|120.00", m);
}

// 9. El mutante del promedio: sin promediar, la caja dejaría su margen entero sobre las 70.
{
  const m = correr(`${ESCENA}
${MUTAR(
  "sin promediar",
  "retail.fn_margen_anotar(uuid)",
  "else round((v_h.stock_previo * v_previo + v_mu) / (v_h.stock_previo + v_h.cantidad_nueva), 6) end",
  "else round(v_mu / v_h.cantidad_nueva, 6) end",
)}
select pg_temp.comprar(:'a', :'lima', 60, 64) as _ca \\gset
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 10)}
select pg_temp.margen(:'a') || '|' || ${MARGEN_HOY};`);
  const [mutada] = lineas(m);
  esperar("9. (mutante: sin promediar, el margen de la caja se pondría sobre las 70 de Lima)", m.ok && mutada !== undefined && mutada !== "1.714286|120.00", m);
}

// 10. El relleno anota lo que ya pasó igual que el disparador; el margen anotado no se cambia ni se borra.
{
  // El disparador se apaga antes de escribir nada (toma la tabla entera desde el comienzo: nadie espera a medias).
  const r = correr(`${escena("alter table retail.costo_historial disable trigger anota_margen;\n")}
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 10)}
select pg_temp.comprar(:'a', :'lima', 60, 64) as _ca \\gset
select pg_temp.margen(:'a');
alter table retail.costo_historial enable trigger anota_margen;
${REHACER_MARGEN}
select pg_temp.margen(:'a') || '|' || ${MARGEN_HOY};
select pg_temp.intento(format('update retail.margen_en_costo_tienda set margen = 0 where costo_historial_id in (select h.id from retail.costo_historial h where h.variante_id = %L)', :'a'))
       || '|' ||
       pg_temp.intento(format('delete from retail.margen_en_costo_tienda where costo_historial_id in (select h.id from retail.costo_historial h where h.variante_id = %L)', :'a'));`);
  const [sinAnotar, rellenado, inmutable] = lineas(r);
  esperar("10. sin el disparador, la caja y la compra no anotan margen", r.ok && sinAnotar === "-", r);
  esperar("    el relleno de la migración las anota en su orden, igual que el disparador: 1.714286, y las 70 llevan 120", r.ok && rellenado === "1.714286|120.00", r);
  esperar("    el margen anotado no se cambia ni se borra", r.ok && inmutable === "margen_inmutable|margen_inmutable", r);
}

// 11. Nadie lee el margen por fuera; la migración se pega dos veces, se deshace y se rehace (también al volver a pegar la 3b y la 3a).
{
  const r = correr(`set client_min_messages = warning;
begin;
select concat_ws(',',
  has_function_privilege('authenticated', 'retail.fn_margen_sin_vender_al(date)', 'execute'), has_function_privilege('anon', 'retail.fn_margen_sin_vender_al(date)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_margen_anotar(uuid)', 'execute'), has_function_privilege('anon', 'retail.fn_margen_anotar(uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_costo_historial_anota_margen()', 'execute'),
  has_table_privilege('authenticated', 'retail.margen_en_costo_tienda', 'select'), has_table_privilege('anon', 'retail.margen_en_costo_tienda', 'select'),
  has_table_privilege('authenticated', 'retail.margen_en_costo_tienda', 'insert'));
select ${HUELLA} as huella0 \\gset
${REHACER_MARGEN}
${REHACER_MARGEN}
select ${HUELLA} = :'huella0';
${DESHACER_MARGEN}
select ${HUELLA} <> :'huella0', (select count(*) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f'
  and p.proname in ('fn_estado_resultados', 'fn_balance_general', 'fn_patrimonio_cambios', 'fn_patrimonio_en_fechas')
  and pg_get_functiondef(p.oid) ~ 'fn_margen_sin_vender_al'),
  position('de lo que sigue sin venderse es la actividad 4' in pg_get_functiondef('retail.fn_estado_resultados(date,date,uuid)'::regprocedure)) > 0;
${REHACER_MARGEN}
select ${HUELLA} = :'huella0';
${REHACER_VENTA_INTERNA}
select ${HUELLA} = :'huella0';
${REHACER_DOS_COSTOS}
select ${HUELLA} = :'huella0';`);
  const [permisos, dosVeces, deshecha, rehecha, conLa3b, conLa3a] = lineas(r);
  esperar("11. nadie lee ni escribe el margen por fuera (ni llama a sus funciones ni al disparador)", r.ok && permisos === "f,f,f,f,f,f,f,f", r);
  esperar("    la migración se pega dos veces: las mismas funciones", r.ok && dosVeces === "t", r);
  esperar("    se deshace: las cuatro funciones vuelven a su texto de antes (el estado de resultados, al de la 3b)…", r.ok && deshecha === "t|0|t", r);
  esperar("    …y se rehace igual", r.ok && rehecha === "t", r);
  esperar("    volver a pegar la 3b la deja igual (la capa del margen se deshace antes y se vuelve a pegar después)", r.ok && conLa3b === "t", r);
  esperar("    volver a pegar la 3a, también", r.ok && conLa3a === "t", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
