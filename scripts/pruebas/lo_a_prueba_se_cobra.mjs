#!/usr/bin/env node
/**
 * Prueba de ADR-0738, corte 7b-2 — Lo que el Taller mandó a prueba se cobra cuando la tienda lo vende
 * (`20261208195000_lo_a_prueba_se_cobra_al_venderse.sql`).
 *
 * EL PROBLEMA. Desde la 7b-1, lo que llega a una tienda de más que lo pedido espera en la 4697 (su precio) y la 2097 (su costo) del Taller.
 * Falta cobrarlo cuando la tienda lo vende. Felipe (2026-12-08): «lo pagado primero»: lo a prueba es lo último que sale.
 *
 * QUÉ CUBRE
 *   1. Lima recibe 10 a prueba y vende 4: ese día el Taller cobra 4 (4697 contra 7019, 120; 691 contra 2097, 72); el estado de resultados lo
 *      muestra en el Taller y «Venta interna» lo quita: CAYLA ve el costo real (4 × 18); el margen a prueba baja 48 y el Balance cuadra;
 *   2. lo pagado primero: con 6 pedidas y 4 a prueba, vender 5 no cobra nada; vender 3 más cobra 2 (las 6 pagadas salieron antes);
 *   3. nunca baja: tras cobrar 4, llegan 5 pedidas; vender 3 no cobra (salen las pagadas) y vender 5 más cobra 3;
 *   4. cualquier salida cobra: un traslado de Lima a Trujillo de 3 prendas a prueba las cobra ese día;
 *   5. entre cajas, en el orden en que llegaron: 3 a S/ 30 y después 3 a S/ 40; vender 4 cobra 3 × 30 + 1 × 40 = 130; vendidas las 6, la 4697
 *      y la 2097 de esas cajas quedan en cero y el margen a prueba también;
 *   6. con el costo promedio: 60 compradas a S/ 64 y 10 a prueba; vender 60 no cobra (quedan 10 = las a prueba) y CAYLA igual ve su costo real
 *      (el margen que se fue con las 60 vuelve a su costo), con el mutante del margen sin vender con piso en cero;
 *   7. nadie llama la función nueva por fuera; la migración se pega dos veces, se deshace y se rehace, también al volver a pegar la 7b-1, la
 *      actividad 4, la 3c y la 3b.
 *
 * NO CUBRE. La devolución (7c): una salida de vuelta al Taller también cobra, como cualquier salida, y la vuelta de una falla lo resta (3c).
 *
 * CÓMO. Como `venta_contra_el_pedido.mjs`: cada bloque en su transacción con ROLLBACK, con una prenda nueva y una orden ya terminada en el
 * Taller; cajas y ventas con las funciones de la API; Finanzas con la sesión de Felipe. Todo pasa HOY: cada cifra es la diferencia entre dos fotos.
 *
 * USO
 *   pnpm pruebas:lo-a-prueba-se-cobra
 */

import { execFileSync } from "node:child_process";
import { REHACER_VENTA_INTERNA } from "./_deshacer_20261204224000.mjs";
import { REHACER_FALLA } from "./_deshacer_20261205003000.mjs";
import { REHACER_MARGEN } from "./_deshacer_20261205152000.mjs";
import { REHACER_A_PRUEBA } from "./_deshacer_20261208184000.mjs";
import { DESHACER_COBRADO, REHACER_COBRADO } from "./_deshacer_20261208195000.mjs";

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
-- Una compra recibida en una sede, con su costo.
create function pg_temp.comprar(p_var uuid, p_ubic uuid, p_cant int, p_costo numeric) returns uuid language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
    values (p_var, p_ubic, retail.fn_sububicacion_por_defecto(p_ubic, 'entrada'), 'entrada', p_cant, 'recepcion') returning id into v_mov;
  perform retail.fn_recalcular_costo_variante(p_var, p_cant, p_costo, 'compra', v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return v_mov;
end $f$;
-- Dentro de una transacción todo movimiento lleva la misma hora (now()): lo cobrado depende del orden de los movimientos, así que cada paso
-- deja los suyos a la hora en que terminó, como si fuera su propia transacción (la de cada venta o recepción real).
create function pg_temp.tic() returns void language plpgsql as $f$
declare v_t timestamptz := clock_timestamp();
begin
  alter table retail.movimientos disable trigger movimientos_inmutables;
  update retail.movimientos set created_at = v_t where created_at = now();
  alter table retail.movimientos enable trigger movimientos_inmutables;
end $f$;
-- Lo que el Taller cobró hoy de lo a prueba, por cuenta: «2097:0.00:72.00,4697:120.00:0.00,…» (o «-»).
create function pg_temp.cobrado(p_taller uuid) returns text language sql as $f$
  select coalesce(string_agg(x.cuenta || ':' || x.debe || ':' || x.haber, ',' order by x.cuenta), '-')
    from (select a.cuenta, round(sum(a.debe), 2) as debe, round(sum(a.haber), 2) as haber
            from retail.fn_asientos(${HOY}, ${HOY}, null) a
           where a.asiento like 'venta\\_a\\_prueba:%' and a.ubicacion_id = p_taller
           group by a.cuenta) x
$f$;
-- Cuántos asientos de hoy no cuadran (los de la venta interna).
create function pg_temp.descuadrados() returns bigint language sql as $f$
  select count(*) from retail.fn_asientos_descuadrados(${HOY}, ${HOY}, null) where asiento like 'venta\\_%'
$f$;
-- El estado de resultados de hoy: el Taller (T), Lima (L), «Venta interna» y CAYLA → [ventas, costo].
create function pg_temp.er(p_taller uuid, p_lima uuid) returns jsonb language sql as $f$
  select coalesce(jsonb_object_agg(x.clave, jsonb_build_array(x.ventas_netas, x.costo_ventas)), '{}') from (
    select case when e.ubicacion_id = p_taller then 'T' when e.ubicacion_id = p_lima then 'L' else e.unidad end as clave,
           e.ventas_netas, e.costo_ventas
      from retail.fn_estado_resultados(${HOY}, ${HOY}, null) e
     where e.ubicacion_id in (p_taller, p_lima) or e.unidad in ('venta_interna', 'consolidado')) x
$f$;
-- Lo que se movió una cifra (0 ventas, 1 costo) de una columna entre dos fotos (una columna que no sale cuenta como cero).
create function pg_temp.d(p_antes jsonb, p_despues jsonb, p_clave text, p_i int) returns numeric language sql as $f$
  select round(coalesce((p_despues -> p_clave ->> p_i)::numeric, 0) - coalesce((p_antes -> p_clave ->> p_i)::numeric, 0), 2)
$f$;
-- El Balance de CAYLA de hoy: el margen del Taller y si cuadra (activo = pasivo + patrimonio).
create function pg_temp.balg() returns jsonb language sql as $f$
  select jsonb_build_object(
    'margen', coalesce(sum(b.monto) filter (where b.cuenta = 'margen_taller'), 0),
    'descuadre', coalesce(sum(b.monto) filter (where b.seccion = 'activo'), 0)
                 - coalesce(sum(b.monto) filter (where b.seccion in ('pasivo', 'patrimonio')), 0))
    from retail.fn_balance_general(${HOY}) b
$f$;
`;

/** Una prenda nueva con su producto: `prenda("a", 150, 0)` deja :prod_a y :a. */
const prenda = (clave, precio, costo) => `insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ A prueba ${clave.toUpperCase()}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_${clave} \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_${clave}', 'ZZ-AP-${clave.toUpperCase()}', ${precio}, ${costo}, true)
  returning id as ${clave} \\gset`;

/** El Taller, Lima y Trujillo con piso, la prenda A (precio de venta 150), su orden de 30 cosida a S/ 18 con precio del Taller 30, el
 *  arranque del Balance y la caja de Lima abierta. */
const ESCENA = `
set client_min_messages = warning;
begin;
${AYUDAS}
select set_config('request.headers', '{}', true) as _h \\gset
${SESION}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u, 'Piso de venta', 'piso_venta' from unnest(array[:'lima', :'tru']::uuid[]) u
   where not exists (select 1 from retail.sububicaciones where ubicacion_id = u and tipo = 'piso_venta');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u, 'Almacén de tienda', 'almacen_tienda' from unnest(array[:'lima', :'tru']::uuid[]) u
   where not exists (select 1 from retail.sububicaciones where ubicacion_id = u and tipo = 'almacen_tienda');
${prenda("a", 150, 0)}
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_a', 'terminada', 30, 30, 540, now() - interval '1 day') returning id as ord_a \\gset
select pg_temp.coser(:'ord_a', :'a', 30, 18) as _oa \\gset
${COMO_API}select retail.fijar_precio_taller(:'ord_a', 30) as _p \\gset
${COMO_POSTGRES}create temp table prop on commit drop as select * from retail.fn_saldos_iniciales_propuesta(${HOY});
select coalesce((select jsonb_agg(jsonb_build_object('cuenta', p.cuenta, 'monto', p.monto, 'origen', 'sistema')) from prop p where p.origen = 'sistema'), '[]'::jsonb)
    || jsonb_build_array(jsonb_build_object('cuenta', '50', 'monto',
         coalesce((select sum(case when p.tipo = 'activo' and p.cuenta not like '39%' then p.monto when p.cuenta like '39%' then -p.monto
                                   when p.tipo = 'pasivo' then -p.monto else 0 end) from prop p where p.origen = 'sistema'), 0))) as lineas_arranque \\gset
select count(*) as _arranque from (select retail.registrar_saldo_inicial(${HOY}, :'lineas_arranque'::jsonb) where retail.fn_fecha_de_arranque() is null) x \\gset
${COMO_API}select count(*) as _cerradas from (select retail.cerrar_caja(c.id, 0) from retail.cajas c where c.ubicacion_id = :'lima' and c.estado = 'abierta') x \\gset
select retail.abrir_caja(:'lima', 100.00, 'prueba automatizada') as caja \\gset
${COMO_POSTGRES}`;

/** Lima pide :n de A al Taller y el Taller manda el pedido; Lima lo recibe en el piso. */
const PEDIDO = (tr, n) => `${COMO_API}select retail.enviar_pedido_a_otra_sede(retail.pedir_a_otra_sede(:'lima', :'taller', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n}))), now() + interval '1 day') as ${tr} \\gset
${COMO_POSTGRES}${RECIBIR(tr, n)}`;
/** El Taller manda :n de A a Lima sin que nadie las pidiera; Lima las recibe (en el piso, o donde entra un traslado): a prueba. */
const SIN_PEDIDO = (tr, n, destino = "piso_venta") => `${COMO_API}select retail.iniciar_traslado(:'taller', :'lima', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n})), now() + interval '1 day') as ${tr} \\gset
${COMO_POSTGRES}${RECIBIR(tr, n, destino)}`;
function RECIBIR(tr, n, destino = "piso_venta") {
  return `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'a', ${n}) as _r \\gset
select resultado as _c from retail.confirmar_traslado(:'${tr}'${destino ? `, '${destino}'` : ""}) \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
`;
}
/** Lima le vende :n de A a un cliente, a 150 con tarjeta. */
const VENDER = (n) => `${COMO_API}select retail.registrar_venta(:'lima',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n}, 'precio_unitario', 150, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', ${n * 150})), null, gen_random_uuid()) as _v \\gset
${COMO_POSTGRES}set constraints all immediate;
select pg_temp.tic() as _t \\gset
`;
const FOTOS = (n) => `select pg_temp.er(:'taller', :'lima') as er${n}, pg_temp.balg() as bal${n}, retail.fn_margen_sin_vender_al(${HOY}) as msv${n},
       retail.fn_margen_a_prueba_al(${HOY}) as map${n} \\gset`;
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

console.log("Lo que el Taller mandó a prueba se cobra cuando la tienda lo vende (ADR-0738, 7b-2)\n");

// 1. Lima recibe 10 a prueba y vende 4: el Taller cobra 4 ese día.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr", 10)}
${FOTOS(0)}
${VENDER(4)}
select pg_temp.cobrado(:'taller'), pg_temp.descuadrados();
select concat_ws('|', pg_temp.d(:'er0', pg_temp.er(:'taller', :'lima'), 'T', 0), pg_temp.d(:'er0', pg_temp.er(:'taller', :'lima'), 'T', 1),
                      pg_temp.d(:'er0', pg_temp.er(:'taller', :'lima'), 'venta_interna', 0), pg_temp.d(:'er0', pg_temp.er(:'taller', :'lima'), 'venta_interna', 1),
                      pg_temp.d(:'er0', pg_temp.er(:'taller', :'lima'), 'L', 1), pg_temp.d(:'er0', pg_temp.er(:'taller', :'lima'), 'consolidado', 1));
select round(retail.fn_margen_sin_vender_al(${HOY}) - :'msv0'::numeric, 2) || '|' || round(retail.fn_margen_a_prueba_al(${HOY}) - :'map0'::numeric, 2);
select round((pg_temp.balg() ->> 'margen')::numeric - (:'bal0'::jsonb ->> 'margen')::numeric, 2) || '|' || round((pg_temp.balg() ->> 'descuadre')::numeric - (:'bal0'::jsonb ->> 'descuadre')::numeric, 2);
${DESHACER_COBRADO}
select pg_temp.cobrado(:'taller');`);
  const [cobrado, er, margenes, bal, sinLaCapa] = lineas(r);
  esperar(
    "1. Lima vende 4 de las 10 a prueba: ese día el Taller cobra 4 (4697 contra 7019, 4 × 30; 691 contra 2097, 4 × 18) y cuadra",
    r.ok && cobrado === "2097:0.00:72.00,4697:120.00:0.00,691:72.00:0.00,7019:0.00:120.00|0",
    r,
  );
  esperar(
    "   el estado de resultados: el Taller vende 120 y le cuesta 72; «Venta interna» quita 120 y 120; Lima cuesta 120 y CAYLA ve el real, 72",
    r.ok && er === "120.00|72.00|-120.00|-120.00|120.00|72.00",
    r,
  );
  esperar("   el margen a prueba baja 48 (lo cobrado) y el margen sin vender no cambia (72 − 72)", r.ok && margenes === "0.00|-48.00", r);
  esperar("   el Balance de CAYLA: el margen del Taller sube 48 (quedan 6 × 12) y sigue cuadrando", r.ok && bal === "48.00|0.00", r);
  esperar("   (mutante: sin esta capa, el Taller no cobraría nada)", r.ok && sinLaCapa === "-", r);
}

// 2. Lo pagado primero: con 6 pedidas y 4 a prueba, vender 5 no cobra; vender 3 más cobra 2.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr1", 6)}
${SIN_PEDIDO("tr2", 4)}
${VENDER(5)}
select pg_temp.cobrado(:'taller');
${VENDER(3)}
select pg_temp.cobrado(:'taller'), round(retail.fn_margen_a_prueba_al(${HOY}), 2);`);
  const [primero, segundo] = lineas(r);
  esperar("2. con 6 pedidas y 4 a prueba, vender 5 no cobra nada: salen primero las pagadas", r.ok && primero === "-", r);
  esperar(
    "   vender 3 más cobra 2 (quedaba 1 pagada): 60 y 36; quedan 2 a prueba con su margen, 24",
    r.ok && segundo === "2097:0.00:36.00,4697:60.00:0.00,691:36.00:0.00,7019:0.00:60.00|24.00",
    r,
  );
}

// 3. Nunca baja: tras cobrar 4, llegan 5 pedidas; vender 3 no cobra y vender 5 más cobra 3.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr1", 10)}
${VENDER(4)}
${PEDIDO("tr2", 5)}
${VENDER(3)}
select pg_temp.cobrado(:'taller');
${VENDER(5)}
select pg_temp.cobrado(:'taller');`);
  const [conPedidas, despues] = lineas(r);
  esperar("3. tras cobrar 4, llegan 5 pedidas y vender 3 no cobra más (salen las pagadas): sigue en 4", r.ok && conPedidas === "2097:0.00:72.00,4697:120.00:0.00,691:72.00:0.00,7019:0.00:120.00", r);
  esperar("   vender 5 más cobra 3 (2 pagadas y 3 a prueba): en total 7, 210 y 126", r.ok && despues === "2097:0.00:126.00,4697:210.00:0.00,691:126.00:0.00,7019:0.00:210.00", r);
}

// 4. Cualquier salida cobra: un traslado de Lima a Trujillo.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr1", 10, null)}
${COMO_API}select retail.iniciar_traslado(:'lima', :'tru', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 3)), now() + interval '1 day') as tr2 \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
select pg_temp.cobrado(:'taller'), pg_temp.descuadrados();`);
  const [cobrado] = lineas(r);
  esperar(
    "4. mandar 3 de las 10 a prueba de Lima a Trujillo también las cobra ese día (cualquier salida): 90 y 54, y cuadra",
    r.ok && cobrado === "2097:0.00:54.00,4697:90.00:0.00,691:54.00:0.00,7019:0.00:90.00|0",
    r,
  );
}

// 5. Entre cajas, en el orden en que llegaron; vendidas todas, lo a prueba de esas cajas queda en cero.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr1", 3)}
${COMO_API}select retail.fijar_precio_taller(:'ord_a', 40, 'Subió la tela') as _p2 \\gset
${COMO_POSTGRES}${SIN_PEDIDO("tr2", 3)}
${FOTOS(0)}
${VENDER(4)}
select pg_temp.cobrado(:'taller');
${VENDER(2)}
select (select round(sum(a.haber - a.debe) filter (where a.cuenta = '4697'), 2) || '|' || round(sum(a.debe - a.haber) filter (where a.cuenta = '2097'), 2)
          from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.ubicacion_id = :'taller' and a.cuenta in ('4697', '2097')
           and (a.origen_id = any (array(select m.id from retail.movimientos m join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
                                         where tr.transferencia_id in (:'tr1', :'tr2') and m.tipo = 'entrada'))
                or a.asiento like 'venta\\_a\\_prueba:%')),
       round(retail.fn_margen_a_prueba_al(${HOY}) - :'map0'::numeric, 2);`);
  const [cuatro, todas] = lineas(r);
  esperar(
    "5. 3 a S/ 30 y después 3 a S/ 40: vender 4 cobra primero la caja que llegó antes, 3 × 30 + 1 × 40 = 130 (y 4 × 18 de costo)",
    r.ok && cuatro === "2097:0.00:72.00,4697:130.00:0.00,691:72.00:0.00,7019:0.00:130.00",
    r,
  );
  esperar("   vendidas las 6, la 4697 y la 2097 de esas cajas quedan en cero, y el margen a prueba vuelve a lo de antes", r.ok && todas === "0.00|0.00|-102.00", r);
}

// 6. Con el costo promedio: vender las 60 compradas no cobra, y CAYLA igual ve su costo real.
{
  const lectura = `select concat_ws('|', pg_temp.d(:'er1', pg_temp.er(:'taller', :'lima'), 'L', 1), pg_temp.d(:'er1', pg_temp.er(:'taller', :'lima'), 'venta_interna', 1),
                      pg_temp.d(:'er1', pg_temp.er(:'taller', :'lima'), 'consolidado', 1));`;
  const r = correr(`${ESCENA}
select pg_temp.comprar(:'a', :'lima', 60, 64) as _c \\gset
-- Las 60 van al piso para poder venderlas.
update retail.stock set sububicacion_id = (select sb.id from retail.sububicaciones sb where sb.ubicacion_id = :'lima' and sb.tipo = 'piso_venta' limit 1)
 where variante_id = :'a' and ubicacion_id = :'lima';
${SIN_PEDIDO("tr", 10)}
${FOTOS(1)}
${VENDER(60)}
select pg_temp.cobrado(:'taller');
${lectura}
select round(retail.fn_margen_sin_vender_al(${HOY}), 2) - round(:'msv1'::numeric, 2);
-- Mutante: el margen sin vender con piso en cero.
do $mutante$
begin
  execute replace(pg_get_functiondef('retail.fn_margen_sin_vender_al(date)'::regprocedure),
    $q$select coalesce(round(sum(q.cantidad * mg.margen), 2), 0) - retail.fn_margen_a_prueba_al(p_corte)$q$,
    $q$select greatest(coalesce(round(sum(q.cantidad * mg.margen), 2), 0) - retail.fn_margen_a_prueba_al(p_corte), 0)$q$);
end $mutante$;
${lectura}`);
  const [cobrado, costos, margen, conPiso] = lineas(r);
  esperar("6. con 60 compradas a 64 y 10 a prueba, vender 60 no cobra nada: quedan 10, las a prueba", r.ok && cobrado === "-", r);
  esperar(
    "   Lima las vende a su promedio (60 × 59.14); «Venta interna» le quita el margen que se fue con ellas (102.86) y CAYLA ve 3,445.54",
    r.ok && costos === "3548.40|-102.86|3445.54",
    r,
  );
  esperar("   el margen sin vender queda bajo cero: 10 × 1.714286 − 120 = −102.86", r.ok && margen === "-102.86", r);
  esperar("   (mutante: con piso en cero, CAYLA vería el costo de la tienda, 3,548.40)", r.ok && conPiso === "3548.40|0.00|3548.40", r);
}

// 7. Nadie llama la función nueva por fuera; la migración se pega dos veces, se deshace y se rehace, también con las capas de abajo.
{
  const menciones = `(select count(*) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f'
     and p.proname in ('fn_asientos_venta_interna', 'fn_margen_a_prueba_al') and pg_get_functiondef(p.oid) ~ '20261208195000')`;
  const r = correr(`set client_min_messages = warning;
begin;
select has_function_privilege('authenticated', 'retail.fn_a_prueba_cobrado(timestamptz)', 'execute') || ',' || has_function_privilege('anon', 'retail.fn_a_prueba_cobrado(timestamptz)', 'execute');
select ${HUELLA} as huella0 \\gset
${REHACER_COBRADO}
${REHACER_COBRADO}
select ${HUELLA} = :'huella0';
select ${menciones};
${DESHACER_COBRADO}
select ${HUELLA} <> :'huella0', ${menciones};
${REHACER_COBRADO}
select ${HUELLA} = :'huella0';
${REHACER_A_PRUEBA}
select ${HUELLA} = :'huella0';
${REHACER_MARGEN}
select ${HUELLA} = :'huella0';
${REHACER_FALLA}
select ${HUELLA} = :'huella0';
${REHACER_VENTA_INTERNA}
select ${HUELLA} = :'huella0';`);
  const [permisos, dosVeces, conMarca, deshecha, rehecha, conLa7b1, conLa4, conLa3c, conLa3b] = lineas(r);
  esperar("7. nadie llama por fuera lo cobrado de lo a prueba", r.ok && permisos === "false,false", r);
  esperar("   la migración se pega dos veces: las mismas funciones", r.ok && dosVeces === "t", r);
  esperar("   parcha dos funciones: el margen a prueba y el asiento", r.ok && conMarca === "2", r);
  esperar("   se deshace: las dos vuelven a su texto de antes…", r.ok && deshecha === "t|0", r);
  esperar("   …y se rehace igual", r.ok && rehecha === "t", r);
  esperar("   volver a pegar la 7b-1 la deja igual (esta capa se deshace antes y se vuelve a pegar después)", r.ok && conLa7b1 === "t", r);
  esperar("   la actividad 4, también", r.ok && conLa4 === "t", r);
  esperar("   la 3c, también", r.ok && conLa3c === "t", r);
  esperar("   y la 3b, también", r.ok && conLa3b === "t", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
