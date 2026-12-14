#!/usr/bin/env node
/**
 * Prueba de ADR-0734, parte 3b (actividad 3 de la opción A de ADR-0733) — La venta interna del Taller
 * (`20261204224000_venta_interna_del_taller.sql`).
 *
 * EL PROBLEMA. Desde la actividad 2 cada caja que sale del Taller lleva su precio y lo que le costó, pero nadie los usaba: la tienda recibía al
 * costo del Taller, el Taller no registraba ningún ingreso y su columna del estado de resultados solo tenía gastos. Así no se sabe si el
 * Taller gana o pierde.
 *
 * QUÉ CUBRE
 *   1. con Lima vacía, la caja de 10 a S/ 30 entra a Lima a 30 (el precio del Taller) y el Taller sigue en 18;
 *   2. el diario lo asienta el día en que Lima recibe: en el Taller, la venta (1699 contra 7019, 300) y la prenda que sale a su costo (691 contra
 *      201, 180); en Lima, la prenda que entra al precio (201 contra 1699, 300); cada asiento cuadra solo, en su sede;
 *   3. el estado de resultados: el Taller vende 300 y le cuesta 180; la columna «Venta interna» resta 300 de ventas y 180 de costo (300 menos
 *      los 120 de margen que siguen en lo que Lima no vendió, actividad 4): CAYLA no cambia; cuando Lima vende 6, su costo es 6 × 30 y el de
 *      CAYLA, el real (6 × 18); el cuadre de Ventas no ve la venta interna;
 *   4. con 60 compradas a S/ 64 en Lima, la caja se promedia al precio: (60 × 64 + 10 × 30) / 70 = 59.14; el diario suma el margen (120) y el
 *      balance lo explica: lo que sube la 201 del diario = lo que sube el stock valorizado + el redondeo;
 *   5. recibir 8 de 10: los asientos van por lo recibido (240 y 144); los 2 que faltaron son merma del traslado en el Taller (2 × 18); el
 *      balance sigue cuadrando;
 *   6. la prenda de más que «salió del origen» también se vende a 30, al costo con que salió ESE día (21, después de otra orden), no al que la
 *      caja congeló (18): con el congelado, el balance no cuadraría;
 *   7. la caja de vuelta (de Lima al Taller) no lleva precio: cruza como en la 3a (el Taller la promedia con lo que costaba en Lima) y no asienta
 *      venta; entre dos tiendas, nada;
 *   8. el presupuesto: CAYLA no cambia sus ventas, el Taller las suma, y la columna «Venta interna» no hereda los topes de «De la empresa»;
 *   9. nadie llama las funciones nuevas por fuera; la migración se pega dos veces, se deshace y se rehace, también al volver a pegar la 3a.
 *
 * CÓMO. Como `dos_costos.mjs`: cada bloque en su transacción con ROLLBACK, con una prenda nueva y una orden ya terminada en el Taller. Las cajas
 * van con las funciones de Traslados como la API (`set local role authenticated`); Finanzas se lee con la sesión de Felipe (líder: ve todo).
 * Todo pasa HOY y dentro de una transacción: cada cifra es la diferencia entre una foto antes y otra después.
 *
 * USO
 *   pnpm pruebas:venta-interna-taller
 */

import { execFileSync } from "node:child_process";
import { REHACER_DOS_COSTOS } from "./_deshacer_20261204202000.mjs";
import { DESHACER_VENTA_INTERNA, REHACER_VENTA_INTERNA } from "./_deshacer_20261204224000.mjs";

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

/** La sesión de Felipe queda puesta toda la transacción; COMO_API además cambia el rol, como lo llama la web. */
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
-- Lo que vale hoy la prenda en el Taller y en la tienda: «taller|tienda».
create function pg_temp.costos(p_var uuid, p_taller uuid) returns text language sql as $f$
  select retail.fn_costo_taller(p_var, p_taller) || '|' || (select v.costo from retail.variantes v where v.id = p_var)
$f$;
-- Las entradas de un traslado (lo que la sede de destino recibió).
create function pg_temp.entradas(p_tr uuid) returns uuid[] language sql as $f$
  select coalesce(array_agg(m.id), '{}') from retail.movimientos m join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
   where tr.transferencia_id = p_tr and m.tipo = 'entrada'
$f$;
-- Las líneas del diario de hoy que dejaron esas entradas, por sede (T: el Taller; L: la tienda) y cuenta: «T1699:300.00:0.00,…».
create function pg_temp.asientos(p_movs uuid[], p_taller uuid) returns text language sql as $f$
  select coalesce(string_agg(case when a.ubicacion_id = p_taller then 'T' else 'L' end || a.cuenta || ':' || round(a.debe, 2) || ':' || round(a.haber, 2), ','
                             order by (a.ubicacion_id = p_taller) desc, a.cuenta, a.debe), '-')
    from retail.fn_asientos(${HOY}, ${HOY}, null) a
   where a.regla = 'venta_interna' and a.origen_id = any (p_movs)
$f$;
-- El estado de resultados de hoy en las columnas que importan: el Taller (T), Lima (L), «Venta interna» y CAYLA → [ventas, costo, mermas].
create function pg_temp.er(p_taller uuid, p_lima uuid) returns jsonb language sql as $f$
  select coalesce(jsonb_object_agg(x.clave, jsonb_build_array(x.ventas_netas, x.costo_ventas, x.mermas)), '{}') from (
    select case when e.ubicacion_id = p_taller then 'T' when e.ubicacion_id = p_lima then 'L' else e.unidad end as clave,
           e.ventas_netas, e.costo_ventas, e.mermas
      from retail.fn_estado_resultados(${HOY}, ${HOY}, null) e
     where e.ubicacion_id in (p_taller, p_lima) or e.unidad in ('venta_interna', 'consolidado')) x
$f$;
-- Lo que se movió entre dos fotos del estado de resultados, solo las columnas que cambiaron: «T:300.00:180.00:0.00|…».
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
-- La mercadería en el balance (como la conciliación de la 201): lo que dice el diario, lo que vale el stock con lo que viaja, y las causas
-- que explican la diferencia. Lo que no explican es «sin explicar».
create function pg_temp.bal() returns jsonb language sql as $f$
  select jsonb_build_array(
    (select coalesce(sum(a.debe - a.haber), 0) from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.cuenta = '201'),
    coalesce((select sum(s.valor) from retail.fn_bal_stock(${HOY}) s), 0) + coalesce(retail.fn_bal_transito(${HOY}), 0),
    coalesce((select sum(c.monto) from retail.fn_bal_causas_mercaderia(${HOY}, ${HOY}) c), 0))
$f$;
-- «diario|stock|causas|sin explicar»: lo que se movió cada uno entre dos fotos.
create function pg_temp.delta_bal(p_antes jsonb, p_despues jsonb) returns text language sql as $f$
  select concat_ws('|', round(x.d, 2), round(x.s, 2), round(x.c, 2), round(x.d - x.s - x.c, 2))
    from (select (p_despues ->> 0)::numeric - (p_antes ->> 0)::numeric as d, (p_despues ->> 1)::numeric - (p_antes ->> 1)::numeric as s,
                 (p_despues ->> 2)::numeric - (p_antes ->> 2)::numeric as c) x
$f$;
-- El cuadre de Ventas con Finanzas de hoy: «ventas netas|otras diferencias», sumadas en todas las sedes.
create function pg_temp.cuadre() returns text language sql as $f$
  select round(coalesce(sum(c.ventas_netas), 0), 2) || '|' || round(coalesce(sum(c.otras), 0), 2) from retail.fn_cuadre_ventas_finanzas(${HOY}, ${HOY}) c
$f$;
`;

/** Una prenda nueva con su producto: `prenda("a", 150, 0)` deja :prod_a y :a. */
const prenda = (clave, precio, costo) => `insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Venta interna ${clave.toUpperCase()}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_${clave} \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_${clave}', 'ZZ-VI-${clave.toUpperCase()}', ${precio}, ${costo}, true)
  returning id as ${clave} \\gset`;
/** Una orden ya terminada del modelo en el Taller (como las cierra cerrar_produccion), para coserla con `pg_temp.coser`. */
const orden = (nombre, clave, cant, costoTela) => `insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_${clave}', 'terminada', ${cant}, ${cant}, ${costoTela}, now() - interval '1 day') returning id as ${nombre} \\gset`;

/** El Taller, Lima con piso y almacén, la prenda A (precio de venta 150) y su orden de 20 cosida a S/ 18. */
const ESCENA = `
set client_min_messages = warning;
begin;
${AYUDAS}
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
${prenda("a", 150, 0)}
${orden("ord_a", "a", 20, 360)}
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset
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
const FOTOS = (n) => `select pg_temp.er(:'taller', :'lima') as er${n}, pg_temp.bal() as bal${n}, pg_temp.cuadre() as cuadre${n} \\gset`;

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
const lineas = (r) => (r.ok ? r.salida.split("\n") : []);

console.log("La venta interna del Taller (ADR-0734, 3b)\n");

// 1, 2 y 3. Con Lima vacía: entra al precio, el diario asienta los dos lados y el estado de resultados muestra la venta sin contarla en CAYLA.
{
  const r = correr(`${ESCENA}
${ENVIAR_A_LIMA(10)}
${FOTOS(0)}
${RECIBIR("tr", "a", 10, "piso_venta")}
select pg_temp.costos(:'a', :'taller');
select pg_temp.asientos(pg_temp.entradas(:'tr'), :'taller');
select count(*) from retail.fn_asientos_descuadrados(${HOY}, ${HOY}, null) where asiento like 'venta\\_interna%';
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());
select pg_temp.cuadre() = :'cuadre0';
-- Lima vende 6 de las 10, en su caja.
${COMO_API}select count(*) as _cerradas from (select retail.cerrar_caja(c.id, 0) from retail.cajas c where c.ubicacion_id = :'lima' and c.estado = 'abierta') x \\gset
select retail.abrir_caja(:'lima', 100.00, 'prueba automatizada') as caja \\gset
select retail.registrar_venta(:'lima',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 6, 'precio_unitario', 150, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', 900)), null, gen_random_uuid()) as venta \\gset
${COMO_POSTGRES}set constraints all immediate;
select (select string_agg(vi.cantidad || '×' || vi.costo_unitario, ',') from retail.venta_items vi where vi.venta_id = :'venta');
select round((pg_temp.er(:'taller', :'lima') -> 'L' ->> 1)::numeric - (:'er0'::jsonb -> 'L' ->> 1)::numeric, 2) || '|'
       || round((pg_temp.er(:'taller', :'lima') -> 'consolidado' ->> 1)::numeric - (:'er0'::jsonb -> 'consolidado' ->> 1)::numeric, 2) || '|'
       || round((pg_temp.er(:'taller', :'lima') -> 'consolidado' ->> 0)::numeric - (:'er0'::jsonb -> 'consolidado' ->> 0)::numeric
                - ((pg_temp.er(:'taller', :'lima') -> 'L' ->> 0)::numeric - (:'er0'::jsonb -> 'L' ->> 0)::numeric), 2);`);
  const [costos, asientos, descuadrados, er, bal, cuadre, venta, trasVender] = lineas(r);
  esperar("1. con Lima vacía, la caja de 10 a S/ 30 entra a Lima a 30 (el precio del Taller); el Taller sigue en 18", r.ok && costos === "18.00|30.00", r);
  esperar(
    "2. el Taller vende a 300 (1699 contra 7019) y la prenda le sale a 180 (691 contra 201); Lima la recibe a 300 (201 contra 1699)",
    r.ok && asientos === "T1699:300.00:0.00,T201:0.00:180.00,T691:180.00:0.00,T7019:0.00:300.00,L1699:0.00:300.00,L201:300.00:0.00",
    r,
  );
  esperar("   cada asiento cuadra solo, en su sede", r.ok && descuadrados === "0", r);
  esperar(
    "3. estado de resultados: el Taller vende 300 y le cuesta 180; «Venta interna» resta 300 de ventas y 180 de costo (los 120 de margen siguen en Lima): CAYLA no cambia",
    r.ok && er === "T:300.00:180.00:0.00|venta_interna:-300.00:-180.00:0.00",
    r,
  );
  esperar("   la 201 del diario sube 120 (300 en Lima, −180 en el Taller), lo mismo que el stock valorizado: nada sin explicar", r.ok && bal === "120.00|120.00|0.00|0.00", r);
  esperar("   el cuadre de Ventas con Finanzas no ve la venta interna: ni ventas netas ni diferencias nuevas", r.ok && cuadre === "t", r);
  esperar("   Lima vende 6 a su costo de tienda, el precio del Taller (6 × 30)", r.ok && venta === "6×30.00", r);
  esperar(
    "   tras vender: el costo de Lima sube 180 y el de CAYLA, 108: el real (6 × 18), porque las 4 que quedan se llevan su margen; CAYLA vende lo que vendió Lima",
    r.ok && trasVender === "180.00|108.00|0.00",
    r,
  );
}

// 4. Con 60 compradas a S/ 64 en Lima: la caja se promedia al precio y el balance explica el redondeo.
{
  const r = correr(`${ESCENA}
select pg_temp.comprar(:'a', :'lima', 60, 64) as _ca \\gset
${ENVIAR_A_LIMA(10)}
${FOTOS(0)}
${RECIBIR("tr", "a", 10)}
select pg_temp.costos(:'a', :'taller'),
       (select h.origen || ':' || h.stock_previo || ':' || h.costo_anterior || ':' || h.costo_unitario_nuevo || ':' || h.costo_resultante
          from retail.costo_historial h where h.variante_id = :'a' order by h.orden desc limit 1);
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());`);
  const [costos, bal] = lineas(r);
  esperar("4. con 60 a 64 en Lima, la caja entra al precio: (60 × 64 + 10 × 30) / 70 = 59.14; el Taller sigue en 18", r.ok && costos === "18.00|59.14|traslado:60:64.00:30.00:59.14", r);
  esperar("   la 201 del diario sube 120 y el stock 119.80: los 0.20 son el redondeo del promedio, que el balance explica", r.ok && bal === "120.00|119.80|0.20|0.00", r);
}

// 5. Recibir 8 de 10: la venta va por lo recibido; lo que faltó es merma del traslado en el Taller, a su costo.
{
  const r = correr(`${ESCENA}
${ENVIAR_A_LIMA(10)}
${FOTOS(0)}
${RECIBIR("tr", "a", 8)}
${COMO_API}select lineas_recibidas as _l from retail.cerrar_traslado_con_diferencia(:'tr', 'faltaron dos en la caja') \\gset
${COMO_POSTGRES}select :'confirmado', pg_temp.costos(:'a', :'taller');
select pg_temp.asientos(pg_temp.entradas(:'tr'), :'taller');
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());`);
  const [costos, asientos, er, bal] = lineas(r);
  esperar("5. Lima cuenta 8 de 10: queda con diferencia, se cierra, y las 8 entran a 30", r.ok && costos === "recibido_con_diferencia|18.00|30.00", r);
  esperar(
    "   la venta va por lo recibido: 8 × 30 = 240 y 8 × 18 = 144",
    r.ok && asientos === "T1699:240.00:0.00,T201:0.00:144.00,T691:144.00:0.00,T7019:0.00:240.00,L1699:0.00:240.00,L201:240.00:0.00",
    r,
  );
  esperar(
    "   las 2 que faltaron son merma del traslado en el Taller, a su costo (2 × 18 = 36); «Venta interna» resta 240 y 144 (las 8 sin vender llevan 96): CAYLA solo ve la merma",
    r.ok && er === "T:240.00:144.00:36.00|venta_interna:-240.00:-144.00:0.00|consolidado:0.00:0.00:36.00",
    r,
  );
  esperar("   el balance sigue cuadrando: la 201 y el stock suben 60 (240 − 144 − 36 contra 240 − 180 en camino)", r.ok && bal === "60.00|60.00|0.00|0.00", r);
}

// 6. La prenda de más que «salió del origen» se vende a 30, al costo con que salió ese día.
{
  const r = correr(`${ESCENA}
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 11)}
${COMO_API}select lineas_recibidas as _l from retail.cerrar_traslado_con_diferencia(:'tr', 'vino una de más en la caja') \\gset
${COMO_POSTGRES}-- Días después, el Taller cose otra orden de A (10 a S/ 24): su costo pasa a (10 × 18 + 10 × 24) / 20 = 21.
${orden("ord_a2", "a", 10, 240)}
select pg_temp.coser(:'ord_a2', :'a', 10, 24) as _ob \\gset
select s.id as sobrante from retail.traslado_sobrantes s where s.transferencia_id = :'tr' \\gset
-- Hoy el stock del Taller vive sin sububicación y «salió del origen» no lo encuentra (resolver_sobrante_traslado busca la prenda en una
-- sububicación: va aparte). Aquí la prenda está en un rack del Taller, como quedará cuando eso se arregle.
update retail.stock set sububicacion_id = (select sb.id from retail.sububicaciones sb where sb.ubicacion_id = :'taller' and sb.tipo <> 'cuarentena'
                                            order by sb.nombre limit 1)
 where variante_id = :'a' and ubicacion_id = :'taller' and sububicacion_id is null;
${FOTOS(0)}
${COMO_API}select retail.resolver_sobrante_traslado(:'sobrante', 'salio_del_origen', 'revisamos la caja con calma') as _s \\gset
${COMO_POSTGRES}select pg_temp.costos(:'a', :'taller');
select pg_temp.asientos(array[(select s.movimiento_entrada_id from retail.traslado_sobrantes s where s.transferencia_id = :'tr')], :'taller');
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());`);
  const [costos, asientos, bal] = lineas(r);
  esperar("6. la prenda de más entra a Lima a 30 (sigue en 30) y el Taller queda en 21", r.ok && costos === "21.00|30.00", r);
  // ADR-0738 (7b-1): Lima pidió 10 y llegaron 11: la de más queda a prueba. Su precio va a la 4697 (no es venta del Taller hasta que se venda)
  // y su costo, el de ESE día (21), a la 2097. Lima la recibe igual (201 contra 1699).
  esperar(
    "   queda a prueba: su precio va a la 4697 y su costo, el de ESE día (21) y no el congelado (18), a la 2097",
    r.ok && asientos === "T1699:30.00:0.00,T201:0.00:21.00,T2097:21.00:0.00,T4697:0.00:30.00,L1699:0.00:30.00,L201:30.00:0.00",
    r,
  );
  esperar("   el balance cuadra: la 201 y el stock suben 9 (30 en Lima, −21 en el Taller)", r.ok && bal === "9.00|9.00|0.00|0.00", r);
}

// 7. La caja de vuelta (Lima → Taller) no lleva precio: cruza como en la 3a y no asienta venta. Entre dos tiendas, nada.
// La cifra del promedio al volver la mide `dos_costos.mjs` con una prenda de una sola fila: dentro de UNA transacción todas las filas del libro
// de tienda llevan la misma hora, y lo que costaba en Lima «al salir» (`fn_costo_variante_al`) no distingue cuál fue la última.
{
  const r = correr(`${ESCENA}
${ENVIAR_A_LIMA(10)}
${RECIBIR("tr", "a", 10)}
${COMO_API}select retail.iniciar_traslado(:'lima', :'taller', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 5)), now() + interval '1 day') as tr2 \\gset
${COMO_POSTGRES}${RECIBIR("tr2", "a", 5)}
select (select count(*) from retail.transferencia_items_taller x join retail.transferencia_items ti on ti.id = x.transferencia_item_id where ti.transferencia_id = :'tr2'),
       pg_temp.asientos(pg_temp.entradas(:'tr2'), :'taller'),
       (select string_agg(h.origen || ':' || h.stock_previo || ':' || h.cantidad_nueva, ',') from retail.costo_taller_historial h where h.movimiento_id = any (pg_temp.entradas(:'tr2'))),
       (select v.costo from retail.variantes v where v.id = :'a');
${COMO_API}select retail.iniciar_traslado(:'lima', :'tru', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 3)), now() + interval '1 day') as tr3 \\gset
${COMO_POSTGRES}${RECIBIR("tr3", "a", 3)}
select pg_temp.asientos(pg_temp.entradas(:'tr3'), :'taller'),
       (select count(*) from retail.costo_historial h where h.movimiento_id = any (pg_temp.entradas(:'tr3')))
         + (select count(*) from retail.costo_taller_historial h where h.movimiento_id = any (pg_temp.entradas(:'tr3'))),
       (select v.costo from retail.variantes v where v.id = :'a');`);
  const [vuelta, entreTiendas] = lineas(r);
  esperar(
    "7. la caja de Lima al Taller (5) no lleva precio ni asienta venta: cruza al libro del Taller como en la 3a (10 + 5) y Lima sigue en 30",
    r.ok && vuelta === "0|-|traslado:10:5|30.00",
    r,
  );
  esperar("   entre Lima y Trujillo no pasa nada: ni asiento ni fila en ningún libro, y el costo de tienda sigue en 30", r.ok && entreTiendas === "-|0|30.00", r);
}

// 8. El presupuesto: CAYLA no vende más por la venta interna, el Taller sí, y «Venta interna» no hereda los topes de «De la empresa».
{
  const PPTO = `retail.fn_presupuesto_vs_real(date_trunc('month', ${HOY})::date, null, ${HOY})`;
  const r = correr(`${ESCENA}
-- Un tope de gasto de la empresa (sin sede): una columna sin ubicación lo heredaría si nadie la separa.
insert into retail.presupuestos (mes, ubicacion_id, cuenta, monto) values (date_trunc('month', ${HOY})::date, null, '625', 100);
${ENVIAR_A_LIMA(10)}
select (select a_la_fecha from ${PPTO} where unidad = 'consolidado' and linea = 'ventas') as cayla0,
       coalesce((select a_la_fecha from ${PPTO} where ubicacion_id = :'taller' and linea = 'ventas'), 0) as taller0 \\gset
${RECIBIR("tr", "a", 10)}
select round((select a_la_fecha from ${PPTO} where unidad = 'consolidado' and linea = 'ventas') - :cayla0, 2) || '|'
       || round(coalesce((select a_la_fecha from ${PPTO} where ubicacion_id = :'taller' and linea = 'ventas'), 0) - :taller0, 2);
select coalesce(string_agg(p.linea || ':' || p.tipo || ':' || round(p.a_la_fecha, 2), ',' order by p.orden_linea), '-') from ${PPTO} p where p.unidad = 'venta_interna';
select count(*) from ${PPTO} p where p.unidad = 'empresa' and p.linea = '625';`);
  const [ventas, columna, empresa] = lineas(r);
  esperar("8. presupuesto: las ventas de CAYLA no cambian y las del Taller suben 300", r.ok && ventas === "0.00|300.00", r);
  esperar("   la columna «Venta interna» solo tiene su línea de ventas (−300): no hereda el tope de la empresa", r.ok && columna === "ventas:meta:-300.00", r);
  esperar("   y la empresa sigue con su tope", r.ok && empresa === "1", r);
}

// 9. Nadie llama las funciones nuevas por fuera; la migración se pega dos veces, se deshace y se rehace (también al volver a pegar la 3a).
{
  const HUELLA = `(select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text))
                     from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f')`;
  const r = correr(`set client_min_messages = warning;
begin;
select concat_ws(',',
  has_function_privilege('authenticated', 'retail.fn_precio_del_taller(uuid,uuid)', 'execute'), has_function_privilege('anon', 'retail.fn_precio_del_taller(uuid,uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_costo_al_salir(uuid,uuid)', 'execute'), has_function_privilege('anon', 'retail.fn_costo_al_salir(uuid,uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])', 'execute'),
  has_function_privilege('anon', 'retail.fn_asientos_venta_interna(date,date,boolean,uuid[])', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_costo_cruza_al_entrar()', 'execute'));
select ${HUELLA} as huella0, (select count(*) from retail.cuentas) as cuentas0 \\gset
${REHACER_VENTA_INTERNA}
${REHACER_VENTA_INTERNA}
select ${HUELLA} = :'huella0', (select count(*) from retail.cuentas) = :cuentas0;
${DESHACER_VENTA_INTERNA}
select ${HUELLA} <> :'huella0', (select count(*) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f'
  and p.proname in ('fn_asientos', 'fn_estado_resultados', 'fn_cuadre_ventas_finanzas', 'fn_presupuesto_vs_real_de')
  and pg_get_functiondef(p.oid) ~ 'ADR-0734[ ,(]+3b');
${REHACER_VENTA_INTERNA}
select ${HUELLA} = :'huella0';
${REHACER_DOS_COSTOS}
select ${HUELLA} = :'huella0', position('fn_precio_del_taller' in pg_get_functiondef('retail.fn_costo_cruza_al_entrar()'::regprocedure)) > 0;`);
  const [permisos, dosVeces, deshecha, rehecha, conLa3a] = lineas(r).filter((l) => l !== "");
  esperar("9. nadie lee el precio, el costo de salida ni los asientos de la venta interna por fuera (ni llama al disparador)", r.ok && permisos === "f,f,f,f,f,f,f", r);
  esperar("   la migración se pega dos veces: las mismas funciones y las mismas cuentas", r.ok && dosVeces === "t|t", r);
  esperar("   se deshace (las cuatro funciones vuelven a su texto de antes)…", r.ok && deshecha === "t|0", r);
  esperar("   …y se rehace igual", r.ok && rehecha === "t", r);
  esperar("   volver a pegar la 3a la vuelve a pegar encima: el disparador sigue mirando el precio", r.ok && conLa3a === "t|t", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
