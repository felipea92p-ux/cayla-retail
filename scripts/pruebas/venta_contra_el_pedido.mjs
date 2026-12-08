#!/usr/bin/env node
/**
 * Prueba de ADR-0738, corte 7b-1 — El Taller cobra lo que la tienda pidió; lo de más queda a prueba
 * (`20261208184000_venta_del_taller_contra_el_pedido.sql`).
 *
 * EL PROBLEMA. Desde la 3b el Taller cobra TODO lo que una tienda recibe de él. Con el reparto en manos del Taller (ADR-0738), eso le deja
 * fabricarse ingreso mandando prendas que nadie pidió. Felipe (2026-12-08): se cobra lo pedido; lo de más entra a la tienda igual («Entra igual,
 * el cobro espera») y su ingreso espera, en la 4697 (el precio) y la 2097 (el costo) del Taller.
 *
 * QUÉ CUBRE
 *   1. una caja del Taller sin pedido es toda a prueba: el Taller no vende (ni 7019 ni 691), su precio va a la 4697 y su costo a la 2097; la
 *      tienda la recibe igual, al precio del Taller; el estado de resultados no se mueve en ninguna columna; el Balance de CAYLA no muestra la
 *      4697 ni la 2097, quita el margen de lo a prueba de la mercadería y no infla el activo ni el pasivo (con su mutante);
 *   2. un pedido de 6 y una caja sin pedido de 4: el Taller cobra 6 (180 y 108) y deja 4 a prueba (120 y 72); el margen sin vender es el de las
 *      10 menos el de las 4 a prueba (120 − 48 = 72); lo que la 4697 tiene de más que la 2097 es, al céntimo, el margen a prueba;
 *   3. una entrada con parte pedida y parte de más (pedido de 4 en una caja de 10): el asiento se parte, 4 a la venta y 6 a prueba, y cuadra;
 *   4. la tienda vende 4 de las 10 a prueba: su costo es el del Taller (4 × 30); CAYLA ve el real (4 × 18), aunque el Taller todavía no cobra
 *      (eso es la 7b-2): el margen sin vender queda bajo cero, y está bien (con el mutante del piso en cero, CAYLA vería 120);
 *   5. el diario lee el pedido: la foto del diario se vence con él (su disparador);
 *   6. nadie llama las funciones nuevas por fuera; la migración se pega dos veces, se deshace y se rehace, también al volver a pegar las capas de
 *      abajo (la actividad 4, la 3c, la 3b).
 *
 * NO CUBRE (y por qué). Cobrar lo a prueba cuando se vende (la 7b-2: va en el mismo pegado). La falla que vuelve de una prenda a prueba: con la
 * 7b-2 una salida de la tienda la cobra primero y la vuelta la resta, como hoy (`falla_vuelve_al_taller.mjs`). Un pedido para apartar
 * (`enviar_pedido_para_apartar` anota la caja igual que un pedido de reposición).
 *
 * CÓMO. Como `venta_interna_taller.mjs`: cada bloque en su transacción con ROLLBACK, con una prenda nueva y una orden ya terminada en el Taller. Las
 * cajas van con las funciones de Traslados como la API; Finanzas se lee con la sesión de Felipe (líder). Todo pasa HOY: cada cifra es la
 * diferencia entre una foto antes y otra después.
 *
 * USO
 *   pnpm pruebas:venta-contra-el-pedido
 */

import { execFileSync } from "node:child_process";
import { REHACER_FALLA } from "./_deshacer_20261205003000.mjs";
import { REHACER_MARGEN } from "./_deshacer_20261205152000.mjs";
import { REHACER_VENTA_INTERNA } from "./_deshacer_20261204224000.mjs";
import { DESHACER_A_PRUEBA, REHACER_A_PRUEBA, reemplazosAPrueba } from "./_deshacer_20261208184000.mjs";
import { DESHACER_COBRADO } from "./_deshacer_20261208195000.mjs";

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

/** Un reemplazo anclado de la migración, devuelto a su texto de antes dentro de la transacción: así se arma un mutante. */
const sinReemplazo = (firma, n = 0) => {
  const r = reemplazosAPrueba().filter((x) => x.firma === firma);
  const elegidos = n === "todos" ? r : [r[n]];
  return `do $mutante$\nbegin\n${elegidos
    .reverse()
    .map(({ viejo, nuevo }) => `  execute replace(pg_get_functiondef('${firma}'::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
    .join("\n")}\nend $mutante$;\n`;
};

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
-- Lo que suman hoy en el Taller unas cuentas de la venta interna: «7019:4697:691:2097», cada una en su lado (haber, haber, debe, debe).
create function pg_temp.taller(p_movs uuid[], p_taller uuid) returns text language sql as $f$
  select concat_ws(':', round(coalesce(sum(a.haber) filter (where a.cuenta = '7019'), 0), 2), round(coalesce(sum(a.haber) filter (where a.cuenta = '4697'), 0), 2),
                        round(coalesce(sum(a.debe) filter (where a.cuenta = '691'), 0), 2), round(coalesce(sum(a.debe) filter (where a.cuenta = '2097'), 0), 2))
    from retail.fn_asientos(${HOY}, ${HOY}, null) a
   where a.regla = 'venta_interna' and a.origen_id = any (p_movs) and a.ubicacion_id = p_taller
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
-- El Balance de CAYLA de hoy, en lo que importa aquí.
create function pg_temp.balg() returns jsonb language sql as $f$
  select jsonb_build_object(
    'm201', coalesce(sum(b.monto) filter (where b.cuenta = '201'), 0),
    'margen', coalesce(sum(b.monto) filter (where b.cuenta = 'margen_taller'), 0),
    'activo', coalesce(sum(b.monto) filter (where b.seccion = 'activo'), 0),
    'pasivo', coalesce(sum(b.monto) filter (where b.seccion = 'pasivo'), 0),
    'patrimonio', coalesce(sum(b.monto) filter (where b.seccion = 'patrimonio'), 0),
    'a_prueba', count(*) filter (where b.cuenta in ('2097', '4697')))
    from retail.fn_balance_general(${HOY}) b
$f$;
-- «201|margen del Taller|activo|pasivo + patrimonio|líneas de la 2097 y la 4697»: lo que se movió entre dos fotos del Balance.
create function pg_temp.delta_balg(a jsonb, b jsonb) returns text language sql as $f$
  select concat_ws('|', round((b ->> 'm201')::numeric - (a ->> 'm201')::numeric, 2), round((b ->> 'margen')::numeric - (a ->> 'margen')::numeric, 2),
                   round((b ->> 'activo')::numeric - (a ->> 'activo')::numeric, 2),
                   round((b ->> 'pasivo')::numeric + (b ->> 'patrimonio')::numeric - (a ->> 'pasivo')::numeric - (a ->> 'patrimonio')::numeric, 2),
                   b ->> 'a_prueba')
$f$;
`;

/** Una prenda nueva con su producto: `prenda("a", 150, 0)` deja :prod_a y :a. */
const prenda = (clave, precio, costo) => `insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Contra el pedido ${clave.toUpperCase()}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_${clave} \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_${clave}', 'ZZ-CP-${clave.toUpperCase()}', ${precio}, ${costo}, true)
  returning id as ${clave} \\gset`;

/** El Taller, Lima con piso y almacén, la prenda A (precio de venta 150) y su orden de 20 cosida a S/ 18, con el precio del Taller en 30. */
const ESCENA = `
set client_min_messages = warning;
begin;
${AYUDAS}
select set_config('request.headers', '{}', true) as _h \\gset
${SESION}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'piso_venta');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Almacén de tienda', 'almacen_tienda' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'almacen_tienda');
${prenda("a", 150, 0)}
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_a', 'terminada', 20, 20, 360, now() - interval '1 day') returning id as ord_a \\gset
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset
${COMO_API}select retail.fijar_precio_taller(:'ord_a', 30) as _p \\gset
${COMO_POSTGRES}-- El arranque de hoy (si la base no tiene uno), para que haya Balance: la propuesta del sistema y el capital que la cuadra, como
-- \`margen_sin_vender.mjs\`.
create temp table prop on commit drop as select * from retail.fn_saldos_iniciales_propuesta(${HOY});
select coalesce((select jsonb_agg(jsonb_build_object('cuenta', p.cuenta, 'monto', p.monto, 'origen', 'sistema')) from prop p where p.origen = 'sistema'), '[]'::jsonb)
    || jsonb_build_array(jsonb_build_object('cuenta', '50', 'monto',
         coalesce((select sum(case when p.tipo = 'activo' and p.cuenta not like '39%' then p.monto when p.cuenta like '39%' then -p.monto
                                   when p.tipo = 'pasivo' then -p.monto else 0 end) from prop p where p.origen = 'sistema'), 0))) as lineas_arranque \\gset
select count(*) as _arranque from (select retail.registrar_saldo_inicial(${HOY}, :'lineas_arranque'::jsonb) where retail.fn_fecha_de_arranque() is null) x \\gset
`;
/** Lima pide :n de A al Taller y el Taller manda el pedido: deja la caja en :<tr>. */
const PEDIDO = (tr, n) => `${COMO_API}select retail.enviar_pedido_a_otra_sede(retail.pedir_a_otra_sede(:'lima', :'taller', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n}))), now() + interval '1 day') as ${tr} \\gset
${COMO_POSTGRES}`;
/** El Taller manda :n de A a Lima sin que nadie las pidiera: deja la caja en :<tr>. */
const SIN_PEDIDO = (tr, n) => `${COMO_API}select retail.iniciar_traslado(:'taller', :'lima', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n})), now() + interval '1 day') as ${tr} \\gset
${COMO_POSTGRES}`;
/** Lima cuenta :n de A en :<tr> y confirma, al piso de venta. */
const RECIBIR = (tr, n) => `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'a', ${n}) as _r \\gset
select resultado as _c from retail.confirmar_traslado(:'${tr}', 'piso_venta') \\gset
${COMO_POSTGRES}`;
const FOTOS = (n) => `select pg_temp.er(:'taller', :'lima') as er${n}, pg_temp.balg() as bal${n}, retail.fn_margen_sin_vender_al(${HOY}) as msv${n},
       retail.fn_margen_a_prueba_al(${HOY}) as map${n} \\gset`;
const DELTA_MARGENES = (n) => `round(retail.fn_margen_sin_vender_al(${HOY}) - :'msv${n}'::numeric, 2) || '|' || round(retail.fn_margen_a_prueba_al(${HOY}) - :'map${n}'::numeric, 2)`;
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
const lineas = (r) => (r.ok ? r.salida.split("\n") : []);

console.log("El Taller cobra lo que la tienda pidió; lo de más queda a prueba (ADR-0738, 7b-1)\n");

// 1. Una caja sin pedido: toda a prueba.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr", 10)}
${FOTOS(0)}
${RECIBIR("tr", 10)}
select pg_temp.asientos(pg_temp.entradas(:'tr'), :'taller');
select count(*) from retail.fn_asientos_descuadrados(${HOY}, ${HOY}, null) where asiento like 'venta\\_interna%';
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select ${DELTA_MARGENES(0)};
select pg_temp.delta_balg(:'bal0'::jsonb, pg_temp.balg());
${sinReemplazo("retail.fn_balance_general(date,uuid)", "todos")}
select pg_temp.delta_balg(:'bal0'::jsonb, pg_temp.balg());`);
  const [asientos, descuadrados, er, margenes, bal, sinBalance] = lineas(r);
  esperar(
    "1. sin pedido, toda la caja queda a prueba: el precio a la 4697 (300) y el costo a la 2097 (180), sin 7019 ni 691; Lima la recibe igual a 300",
    r.ok && asientos === "T1699:300.00:0.00,T201:0.00:180.00,T2097:180.00:0.00,T4697:0.00:300.00,L1699:0.00:300.00,L201:300.00:0.00",
    r,
  );
  esperar("   cada asiento cuadra solo, en su sede", r.ok && descuadrados === "0", r);
  esperar("   el estado de resultados no se mueve: ni el Taller, ni Lima, ni «Venta interna», ni CAYLA", r.ok && er === "-", r);
  esperar("   el margen a prueba es 10 × 12 = 120, y el margen sin vender que CAYLA quita de sus resultados no cambia (120 − 120)", r.ok && margenes === "0.00|120.00", r);
  esperar(
    "   el Balance de CAYLA: la mercadería sube 120 y el margen del Taller la baja 120; el activo y el pasivo no se inflan y no muestra la 2097 ni la 4697",
    r.ok && bal === "120.00|-120.00|0.00|0.00|0",
    r,
  );
  esperar(
    "   (mutante: sin el arreglo del Balance, CAYLA mostraría 300 de activo y 300 de pasivo que no tiene, en dos líneas de gestión)",
    r.ok && sinBalance === "120.00|0.00|300.00|300.00|2",
    r,
  );
}

// 2. Un pedido de 6 y una caja sin pedido de 4: el Taller cobra 6 y deja 4 a prueba.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr1", 6)}
${SIN_PEDIDO("tr2", 4)}
${FOTOS(0)}
${RECIBIR("tr1", 6)}
${RECIBIR("tr2", 4)}
select pg_temp.taller(pg_temp.entradas(:'tr1') || pg_temp.entradas(:'tr2'), :'taller');
select ${DELTA_MARGENES(0)};
select round(retail.fn_margen_a_prueba_al(${HOY}) - :'map0'::numeric, 2)
       = (select round(sum(a.haber - a.debe) filter (where a.cuenta = '4697') - sum(a.debe - a.haber) filter (where a.cuenta = '2097'), 2)
            from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.regla = 'venta_interna' and a.origen_id = any (pg_temp.entradas(:'tr2')));
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_balg(:'bal0'::jsonb, pg_temp.balg());`);
  const [taller, margenes, alCentimo, er, bal] = lineas(r);
  esperar("2. lo pedido es venta (6 × 30 = 180 y 6 × 18 = 108) y lo de la caja sin pedido, a prueba (4 × 30 = 120 y 4 × 18 = 72)", r.ok && taller === "180.00:120.00:108.00:72.00", r);
  esperar("   el margen sin vender es el de las 10 menos el de las 4 a prueba: 120 − 48 = 72; el a prueba, 48", r.ok && margenes === "72.00|48.00", r);
  esperar("   el margen a prueba es, al céntimo, lo que la 4697 tiene de más que la 2097", r.ok && alCentimo === "t", r);
  esperar(
    "   el estado de resultados: el Taller vende 180 y le cuesta 108; «Venta interna» los resta (180 y 180 − 72): CAYLA no cambia",
    r.ok && er === "T:180.00:108.00:0.00|venta_interna:-180.00:-108.00:0.00",
    r,
  );
  esperar("   el Balance de CAYLA: la mercadería sube 120 (10 × 12) y el margen la baja 120, lo cobrado y lo a prueba", r.ok && bal === "120.00|-120.00|0.00|0.00|0", r);
}

// 3. Una entrada con parte pedida y parte de más: el asiento se parte.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr", 10)}
-- La tienda pidió 4 de esa caja de 10 (lo que hoy deja una caja armada a mano a partir de un pedido más chico).
update retail.separacion_pedidos set cantidad = 4 where transferencia_id = :'tr';
${RECIBIR("tr", 10)}
select retail.fn_a_prueba_de(m) from unnest(pg_temp.entradas(:'tr')) m;
select pg_temp.asientos(pg_temp.entradas(:'tr'), :'taller');
select count(*) from retail.fn_asientos_descuadrados(${HOY}, ${HOY}, null) where asiento like 'venta\\_interna%';`);
  const [aPrueba, asientos, descuadrados] = lineas(r);
  esperar("3. de las 10 que entraron, 6 llegaron de más que las 4 pedidas", r.ok && aPrueba === "6", r);
  esperar(
    "   el Taller vende 4 (7019 120, 691 72) y deja 6 a prueba (4697 180, 2097 108); Lima recibe las 10 a 300",
    r.ok && asientos === "T1699:300.00:0.00,T201:0.00:180.00,T2097:108.00:0.00,T4697:0.00:180.00,T691:72.00:0.00,T7019:0.00:120.00,L1699:0.00:300.00,L201:300.00:0.00",
    r,
  );
  esperar("   y cuadra", r.ok && descuadrados === "0", r);
}

// 4. Lima vende 4 de las 10 a prueba: CAYLA ve su costo real aunque el Taller todavía no cobre. Prueba esta capa sola: con la 7b-2 encima
// (20261208195000) esa venta ya se cobra, así que el caso la deshace dentro de su transacción (lo cobrado lo prueba `lo_a_prueba_se_cobra.mjs`).
{
  const vender = `${COMO_API}select count(*) as _cerradas from (select retail.cerrar_caja(c.id, 0) from retail.cajas c where c.ubicacion_id = :'lima' and c.estado = 'abierta') x \\gset
select retail.abrir_caja(:'lima', 100.00, 'prueba automatizada') as caja \\gset
select retail.registrar_venta(:'lima',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 4, 'precio_unitario', 150, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'tarjeta', 'monto', 600)), null, gen_random_uuid()) as venta \\gset
${COMO_POSTGRES}set constraints all immediate;`;
  const lectura = `select round((pg_temp.er(:'taller', :'lima') -> 'L' ->> 1)::numeric - (:'er1'::jsonb -> 'L' ->> 1)::numeric, 2) || '|'
       -- «Venta interna» no sale cuando no mueve nada: cuenta como cero.
       || round(coalesce((pg_temp.er(:'taller', :'lima') -> 'venta_interna' ->> 1)::numeric, 0) - coalesce((:'er1'::jsonb -> 'venta_interna' ->> 1)::numeric, 0), 2) || '|'
       || round((pg_temp.er(:'taller', :'lima') -> 'consolidado' ->> 1)::numeric - (:'er1'::jsonb -> 'consolidado' ->> 1)::numeric, 2);`;
  const r = correr(`${ESCENA}
${DESHACER_COBRADO}
${SIN_PEDIDO("tr", 10)}
${RECIBIR("tr", 10)}
${FOTOS(1)}
${vender}
select pg_temp.taller(pg_temp.entradas(:'tr'), :'taller');
${lectura}
select ${DELTA_MARGENES(1)};
select pg_temp.delta_balg(:'bal1'::jsonb, pg_temp.balg());
-- Mutante: el margen sin vender con piso en cero (la primera versión de esta migración).
do $mutante$
begin
  execute replace(pg_get_functiondef('retail.fn_margen_sin_vender_al(date)'::regprocedure),
    $q$select coalesce(round(sum(q.cantidad * mg.margen), 2), 0) - retail.fn_margen_a_prueba_al(p_corte)$q$,
    $q$select greatest(coalesce(round(sum(q.cantidad * mg.margen), 2), 0) - retail.fn_margen_a_prueba_al(p_corte), 0)$q$);
end $mutante$;
${lectura}`);
  const [taller, costos, margenes, bal, conPiso] = lineas(r);
  esperar("4. Lima vende 4 de las 10 a prueba: el Taller todavía no cobra (eso es la 7b-2)", r.ok && taller === "0.00:300.00:0.00:180.00", r);
  esperar("   Lima las vende a su costo, el precio del Taller (4 × 30 = 120); «Venta interna» le quita 48 y CAYLA ve el real, 4 × 18 = 72", r.ok && costos === "120.00|-48.00|72.00", r);
  esperar("   el margen sin vender baja 48 (queda bajo cero: la tienda ya vendió margen que el Taller no cobra) y el a prueba no se mueve", r.ok && margenes === "-48.00|0.00", r);
  const [m201, margen, activo, pasivo, lineasAPrueba] = (bal ?? "").split("|");
  esperar(
    "   el Balance de CAYLA: la mercadería baja 120 y el margen del Taller sube 48 (quedan 6 × 12 = 72); cuadra y sigue sin la 2097 ni la 4697",
    r.ok && m201 === "-120.00" && margen === "48.00" && activo === pasivo && lineasAPrueba === "0",
    r,
  );
  esperar("   (mutante: con el margen sin vender en cero como piso, CAYLA vería el costo de la tienda, 120)", r.ok && conPiso === "120.00|0.00|120.00", r);
}

// 5. El diario lee el pedido: la foto del diario se vence con él.
{
  const r = correr(`set client_min_messages = warning;
begin;
select count(*) from pg_trigger t where t.tgrelid = 'retail.separacion_pedidos'::regclass and t.tgname = 'diario_vence' and not t.tgisinternal
   and t.tgfoid = 'retail.fn_diario_vence()'::regprocedure;`);
  esperar("5. un cambio en un pedido vence la foto del diario (su disparador)", r.ok && r.salida === "1", r);
}

// 6. Nadie llama las funciones nuevas por fuera; la migración se pega dos veces, se deshace y se rehace, también con las capas de abajo.
{
  const menciones = `(select count(*) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f'
     and p.proname in ('fn_asientos_venta_interna', 'fn_margen_sin_vender_al', 'fn_balance_general')
     and pg_get_functiondef(p.oid) ~ '20261208184000')`;
  const r = correr(`set client_min_messages = warning;
begin;
select concat_ws(',',
  has_function_privilege('authenticated', 'retail.fn_a_prueba_de(uuid)', 'execute'), has_function_privilege('anon', 'retail.fn_a_prueba_de(uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_margen_a_prueba_al(date)', 'execute'), has_function_privilege('anon', 'retail.fn_margen_a_prueba_al(date)', 'execute'));
select ${HUELLA} as huella0, (select count(*) from retail.cuentas) as cuentas0 \\gset
${REHACER_A_PRUEBA}
${REHACER_A_PRUEBA}
select ${HUELLA} = :'huella0' and (select count(*) from retail.cuentas) = :'cuentas0'::int;
select ${menciones};
${DESHACER_A_PRUEBA}
select ${HUELLA} <> :'huella0', ${menciones};
${REHACER_A_PRUEBA}
select ${HUELLA} = :'huella0';
${REHACER_MARGEN}
select ${HUELLA} = :'huella0';
${REHACER_FALLA}
select ${HUELLA} = :'huella0';
${REHACER_VENTA_INTERNA}
select ${HUELLA} = :'huella0';`);
  // Pegar la migración deja líneas vacías (cada reemplazo anclado devuelve una fila sin nada): se saltan.
  const [permisos, dosVeces, conMarca, deshecha, rehecha, conMargen, conFalla, conVentaInterna] = lineas(r).filter((l) => l !== "");
  esperar("6. nadie llama por fuera cuánto llegó de más ni el margen a prueba", r.ok && permisos === "f,f,f,f", r);
  esperar("   la migración se pega dos veces: las mismas funciones y las mismas cuentas", r.ok && dosVeces === "t", r);
  esperar("   parcha tres funciones: el asiento de la venta interna, el margen sin vender y el Balance", r.ok && conMarca === "3", r);
  esperar("   se deshace: las tres vuelven a su texto de antes…", r.ok && deshecha === "t|0", r);
  esperar("   …y se rehace igual", r.ok && rehecha === "t", r);
  esperar("   volver a pegar la actividad 4 la deja igual (esta capa se deshace antes y se vuelve a pegar después)", r.ok && conMargen === "t", r);
  esperar("   volver a pegar la 3c, también", r.ok && conFalla === "t", r);
  esperar("   y la 3b, también", r.ok && conVentaInterna === "t", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
