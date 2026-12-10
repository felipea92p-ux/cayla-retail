#!/usr/bin/env node
/**
 * Prueba de ADR-0734, parte 3c (actividad 3 de la opción A de ADR-0733) — La falla vuelve al Taller
 * (`20261205003000_falla_vuelve_al_taller.sql`).
 *
 * EL PROBLEMA. Desde la 3b el Taller registra una venta cuando una tienda recibe su caja con precio. Si una prenda de esa caja sale con una
 * falla de confección, no había cómo deshacer esa venta: el Taller se quedaba con el ingreso de una prenda que no servía (Felipe 2026-12-04,
 * «Devolver al Taller»: «se le resta el precio con que la entregó»).
 *
 * QUÉ CUBRE
 *   1. una prenda dañada de una caja del Taller (4 a S/ 30, cosidas a 18) aparece para volver al Taller; «Devolver al Taller» la saca de la
 *      cuarentena en una caja propia («Falla: …», una línea, sin precio del Taller) que dice qué venta deshace; el diario no se mueve hasta
 *      que el Taller la recibe; al recibirla, el Taller sigue en 18 y el diario deshace la venta: 7019 contra 1699 (30) y 201 contra 691 (18)
 *      en el Taller, 1699 contra 201 (30, lo que valía en Lima al salir, congelado en la vuelta) en Lima; el estado de resultados le resta al Taller 30 de venta y 18 de costo; el balance no deja nada
 *      sin explicar; la 1699 suma cero; el Taller no tiene Dañadas: la prenda entra a su stock;
 *   2. una falla de 2 que deshace dos cajas: primero la más nueva (S/ 36, costo 20.31) y después la otra (30, 18); vuelve al Taller a su
 *      promedio (19.16, redondeado) y el diario dice lo mismo que la existencia (38.32, no 38.31); en Lima sale a lo que valía (31.20) y la
 *      diferencia con el precio (3.60) le baja el costo de ventas; el balance no deja nada sin explicar;
 *   3. lo que no puede volver, con su frase y sin escribir nada: más prendas de las que el Taller le vendió a la tienda, una prenda que no vino
 *      del Taller, una que salió a arreglar; sin token, nota larga, una que no existe; y la que volvió sin arreglo sí puede;
 *   4. el Taller recibe 1 de 2 y se cierra con diferencia: se deshace 1; la otra es merma del traslado en Lima (a 30) y ya no vuelve a contar;
 *   5. si la caja se anula antes de llegar, la prenda vuelve a Dañadas, su stock a la cuarentena y lo que deshacía queda libre: vuelve otra vez;
 *   6. el mismo intento dos veces responde lo mismo, sin otra caja; el mismo token con otra nota se rechaza; otro intento, «ya se resolvió»;
 *   7. permisos: sin Existencias, 42501 (también la lista); sin responsable, 42501; otra sede, 42501; con todo, firma quien lo hizo y queda en
 *      la actividad;
 *   8. la última red: un insert directo que deshace más de lo que trajo la caja, más que su línea, algo que no es una venta del Taller o en
 *      una caja anulada se rechaza; lo guardado no se cambia ni se borra; lo que valía en la tienda lo pone la red, no quien escribe;
 *   9. nadie llama por fuera las funciones de adentro; la migración se pega dos veces y vuelve encima al pegar otra vez la 3b o la 3a;
 *  10. el Taller cuenta 2 cuando volvió 1: la de más que «salió de la tienda» cruza a lo que valía en Lima y no deshace otra venta.
 *
 * CÓMO. Como `venta_interna_taller.mjs`: cada bloque en su transacción con ROLLBACK, con una prenda nueva y una orden ya terminada en el Taller.
 * Las cajas, Dañadas y «Devolver al Taller» van con las funciones de la web como la API (`set local role authenticated`), con la sesión de Felipe
 * (líder: opera y ve todas las sedes) o la de Micaela (permisos). Todo pasa HOY: cada cifra es la diferencia entre una foto antes y otra después.
 * Dentro de UNA transacción todas las filas del libro de tienda llevan la misma hora: lo que se busca por la hora (la merma del traslado) no
 * distingue cuál fue la última, y el bloque 4 arma una escena donde todas dicen lo mismo.
 * Que dos personas no deshagan la misma caja a la vez (el candado de la variante) se mide con dos conexiones reales y commit, en una base
 * desechable: ADR-0734, «Cómo se verifica la 3c».
 *
 * USO
 *   pnpm pruebas:falla-vuelve-al-taller
 */

import { execFileSync } from "node:child_process";
import { REHACER_DOS_COSTOS } from "./_deshacer_20261204202000.mjs";
import { REHACER_VENTA_INTERNA } from "./_deshacer_20261204224000.mjs";
import { REHACER_FALLA } from "./_deshacer_20261205003000.mjs";

const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: opera y ve todas las sedes
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora de Trujillo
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
select set_config('request.headers', '{}', true) as _h \\gset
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
-- Una compra recibida en una sede (entra a su almacén), con su costo.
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
-- Las líneas del diario de hoy de una regla que dejaron esas entradas, por sede (T: el Taller; L: la tienda) y cuenta: «T1699:0.00:30.00,…».
create function pg_temp.asientos(p_movs uuid[], p_taller uuid, p_regla text) returns text language sql as $f$
  select coalesce(string_agg(case when a.ubicacion_id = p_taller then 'T' else 'L' end || a.cuenta || ':' || round(a.debe, 2) || ':' || round(a.haber, 2), ','
                             order by (a.ubicacion_id = p_taller) desc, a.cuenta, a.debe), '-')
    from retail.fn_asientos(${HOY}, ${HOY}, null) a
   where a.regla = p_regla and a.origen_id = any (p_movs)
$f$;
-- El estado de resultados de hoy en las columnas que importan: el Taller (T), Lima (L), «Venta interna» y CAYLA → [ventas, costo, mermas].
create function pg_temp.er(p_taller uuid, p_lima uuid) returns jsonb language sql as $f$
  select coalesce(jsonb_object_agg(x.clave, jsonb_build_array(x.ventas_netas, x.costo_ventas, x.mermas)), '{}') from (
    select case when e.ubicacion_id = p_taller then 'T' when e.ubicacion_id = p_lima then 'L' else e.unidad end as clave,
           e.ventas_netas, e.costo_ventas, e.mermas
      from retail.fn_estado_resultados(${HOY}, ${HOY}, null) e
     where e.ubicacion_id in (p_taller, p_lima) or e.unidad in ('venta_interna', 'consolidado')) x
$f$;
-- Lo que se movió entre dos fotos del estado de resultados, solo las columnas que cambiaron: «T:-30.00:-18.00:0.00|…».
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
-- «Devolver al Taller» y su lista como los llama la pantalla: la respuesta, o {error, hint, msg} si se rechazó.
create function pg_temp.vuelve(p_id uuid, p_nota text, p_token uuid) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.devolver_danada_al_taller(p_id, p_nota, p_token);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.vuelve(uuid, text, uuid) to authenticated;
create function pg_temp.lista(p_ubic uuid) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.fn_danadas_al_taller(p_ubic);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.lista(uuid) to authenticated;
-- «OK» si respondió, o «sqlstate|hint|mensaje» si se rechazó.
create function pg_temp.e(p jsonb) returns text language sql as $f$
  select case when jsonb_typeof(p) = 'object' and p ? 'error' then (p ->> 'error') || '|' || coalesce(p ->> 'hint', '') || '|' || (p ->> 'msg') else 'OK' end;
$f$;
grant execute on function pg_temp.e(jsonb) to authenticated;
-- «SIN_ERROR», o «hint|mensaje» de una sentencia que se rechazó.
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_msg text; v_hint text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint;
  return coalesce(v_hint, '') || '|' || v_msg;
end $f$;
`;

/** Una prenda nueva con su producto: `prenda("a", 150, 0)` deja :prod_a y :a. */
const prenda = (clave, precio, costo) => `insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Falla ${clave.toUpperCase()}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_${clave} \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_${clave}', 'ZZ-FT-${clave.toUpperCase()}', ${precio}, ${costo}, true)
  returning id as ${clave} \\gset`;
/** Una orden ya terminada del modelo en el Taller (como las cierra cerrar_produccion), para coserla con `pg_temp.coser`. */
const orden = (nombre, clave, cant, costoTela) => `insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_${clave}', 'terminada', ${cant}, ${cant}, ${costoTela}, now() - interval '1 day') returning id as ${nombre} \\gset`;
/** El Taller le pone precio a la prenda A (desde la orden :ord). */
const PRECIO = (ord, precio, motivo = null) =>
  `${COMO_API}select retail.fijar_precio_taller(:'${ord}', ${precio}${motivo ? `, '${motivo}'` : ""}) as _p \\gset\n${COMO_POSTGRES}`;

/** El Taller, Lima y Trujillo con piso, almacén y cuarentena, la prenda A (precio de venta 150), su orden de 20 cosida a S/ 18 y su precio: 30.
 * `antes`: lo que pasa con A antes de coserla. */
const escena = (antes = "") => `
set client_min_messages = warning;
begin;
${AYUDAS}
${SESION}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
-- Autocuración: este Postgres puede no separar piso, almacén y cuarentena en las tiendas.
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u.id, x.nombre, x.tipo
    from retail.ubicaciones u
    cross join (values ('Piso de venta', 'piso_venta'), ('Almacén de tienda', 'almacen_tienda'), ('Cuarentena', 'cuarentena')) x (nombre, tipo)
   where u.id in (:'lima', :'tru')
     and not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = u.id and s.tipo = x.tipo);
${prenda("a", 150, 0)}
${antes}
${orden("ord_a", "a", 20, 360)}
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset
${PRECIO("ord_a", 30)}`;
const ESCENA = escena();
/** Una caja de :n de A del Taller a :destino, al precio del Taller, que queda en :nombre sin recibir. */
// ADR-0738 (7b-1, 20261208184000): la caja sale de un pedido de la tienda, el camino real: lo pedido es venta del Taller al recibir (sin pedido,
// todo quedaría a prueba).
const ENVIAR = (nombre, destino, n) => `${COMO_API}select retail.enviar_pedido_a_otra_sede(retail.pedir_a_otra_sede(:'${destino}', :'taller',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n}))), now() + interval '1 day') as ${nombre} \\gset
${COMO_POSTGRES}`;
/** La sede de destino cuenta :n de A en :tr y confirma (`destino`: el piso, para venderlas o reportarlas; sin él, donde entra un traslado). */
const RECIBIR = (tr, n, destino = null) => `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'a', ${n}) as _r \\gset
select resultado as confirmado from retail.confirmar_traslado(:'${tr}'${destino ? `, '${destino}'` : ""}) \\gset
${COMO_POSTGRES}`;
/** :n de A se reportan dañadas en :sede (desde el piso o el almacén) y quedan en :nombre. */
const DANADA = (nombre, sede, n, desde = "piso") => `${COMO_API}select (retail.reportar_danada(:'${sede}', :'a', ${n}, '${desde}',
  'Costura abierta en la manga', gen_random_uuid(), 'descosido') ->> 'id') as ${nombre} \\gset
${COMO_POSTGRES}`;
/** «Devolver al Taller» la prenda dañada :pd; la caja queda en :nombre (y la respuesta, en :r_<nombre>). */
const VOLVER = (pd, nombre, nota = "null") => `${COMO_API}select pg_temp.vuelve(:'${pd}', ${nota}, gen_random_uuid()) as r_${nombre} \\gset
${COMO_POSTGRES}select (:'r_${nombre}'::jsonb ->> 'traslado_id') as ${nombre} \\gset
`;
const FOTOS = (n) => `select pg_temp.er(:'taller', :'lima') as er${n}, pg_temp.bal() as bal${n}, pg_temp.cuadre() as cuadre${n} \\gset`;
/** Qué ventas deshace la línea de una caja de vuelta: «orden:¿es de :tr?:cantidad:lo que valía en la tienda al salir,…». */
const DESHACE = (vuelta, tr) => `(select string_agg(concat_ws(':', v.orden, v.entrada_id = any (pg_temp.entradas(:'${tr}')), v.cantidad, v.costo_tienda), ',' order by v.orden)
   from retail.vueltas_al_taller v join retail.transferencia_items ti on ti.id = v.transferencia_item_id where ti.transferencia_id = :'${vuelta}')`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 3000)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n") : []);

console.log("La falla vuelve al Taller (ADR-0734, 3c)\n");

// 1. Una prenda de una caja: aparece, vuelve en su caja, el diario espera al Taller y al recibirla deshace la venta.
{
  const r = correr(`${ESCENA}
${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
${DANADA("pd", "lima", 1)}
${COMO_API}select pg_temp.lista(:'lima') as lista0 \\gset
${COMO_POSTGRES}${FOTOS(0)}
${COMO_API}select pg_temp.vuelve(:'pd', 'Se abrió al probarla', gen_random_uuid()) as r \\gset
select pg_temp.lista(:'lima') as lista1 \\gset
${COMO_POSTGRES}select (:'r'::jsonb ->> 'traslado_id') as vuelta \\gset
select concat_ws('|', (select count(*) from jsonb_array_elements(:'lista0'::jsonb) x where x ->> 'id' = :'pd' and x ->> 'taller_id' = :'taller'),
                      (select count(*) from jsonb_array_elements(:'lista1'::jsonb) x where x ->> 'id' = :'pd'));
select concat_ws('|', :'r'::jsonb ->> 'ya_registrada', :'r'::jsonb ->> 'unidades',
                 (:'r'::jsonb ->> 'taller') = (select u.nombre from retail.ubicaciones u where u.id = :'taller'),
                 (:'r'::jsonb ->> 'numero')::integer = (select t.numero from retail.transferencias t where t.id = :'vuelta'));
select concat_ws('|', t.ubicacion_origen_id = :'lima', t.ubicacion_destino_id = :'taller', t.estado, t.nota,
                 (select string_agg(ti.cantidad::text, ',') from retail.transferencia_items ti where ti.transferencia_id = t.id),
                 (select count(*) from retail.transferencia_items_taller x join retail.transferencia_items ti on ti.id = x.transferencia_item_id
                   where ti.transferencia_id = t.id))
  from retail.transferencias t where t.id = :'vuelta';
select concat_ws('|', m.motivo, s.tipo, m.cantidad, pd.estado, pd.vuelta_item_id = ti.id, pd.movimiento_salida_id = m.id, pd.nota)
  from retail.transferencia_items ti
  join retail.movimientos m on m.id = ti.movimiento_id
  join retail.sububicaciones s on s.id = m.sububicacion_id
  join retail.prendas_danadas pd on pd.id = :'pd'
 where ti.transferencia_id = :'vuelta';
select ${DESHACE("vuelta", "tr")};
select count(*) from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.regla = 'vuelta_al_taller';
${RECIBIR("vuelta", 1)}
select pg_temp.costos(:'a', :'taller');
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select count(*) from retail.fn_asientos_descuadrados(${HOY}, ${HOY}, null) where asiento like 'vuelta\\_al\\_taller%';
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());
select pg_temp.cuadre() = :'cuadre0';
select round(coalesce(sum(a.debe - a.haber), 0), 2) from retail.fn_asientos(${HOY}, ${HOY}, null) a
 where a.cuenta = '1699' and a.regla in ('venta_interna', 'vuelta_al_taller');
select concat_ws('|', (select count(*) from retail.prendas_danadas pd where pd.ubicacion_id = :'taller' and pd.variante_id = :'a'),
                      (select coalesce(sum(s.cantidad), 0) from retail.stock s left join retail.sububicaciones sb on sb.id = s.sububicacion_id
                        where s.variante_id = :'a' and s.ubicacion_id = :'taller' and sb.tipo is distinct from 'cuarentena'),
                      (select coalesce(sum(s.cantidad), 0) from retail.stock s join retail.sububicaciones sb on sb.id = s.sububicacion_id
                        where s.variante_id = :'a' and s.ubicacion_id = :'taller' and sb.tipo = 'cuarentena'));`);
  const [lista, respuesta, caja, salida, deshace, antes, costos, asientos, descuadrados, er, bal, cuadre, cero1699, taller] = lineas(r);
  esperar("1. la prenda dañada que llegó del Taller con precio aparece para volver al Taller, y deja de aparecer cuando vuelve", r.ok && lista === "1|0", r);
  esperar("   «Devolver al Taller» responde la caja, su número y a qué Taller va", r.ok && respuesta === "false|1|t|t", r);
  esperar("   una caja propia de Lima al Taller, en camino, «Falla: …», de una línea y sin precio del Taller", r.ok && caja === "t|t|en_transito|Falla: Se abrió al probarla|1|0", r);
  esperar(
    "   la prenda sale de la cuarentena por la caja y queda «Devuelta al Taller» con su línea, su salida y su nota",
    r.ok && salida === "traslado_salida|cuarentena|1|devuelta_taller|t|t|Se abrió al probarla",
    r,
  );
  esperar("   la línea deshace la venta de la caja que trajo la prenda, y guarda lo que valía en Lima al salir (30)", r.ok && deshace === "1:t:1:30.00", r);
  esperar("   mientras viaja, el diario no se mueve: la venta se deshace cuando el Taller la recibe", r.ok && antes === "0", r);
  esperar("   el Taller la recibe a lo que le costó (18) y Lima sigue en 30", r.ok && costos === "18.00|30.00", r);
  esperar(
    "   el diario deshace la venta: en el Taller 7019 contra 1699 (30) y 201 contra 691 (18); en Lima 1699 contra 201 (30)",
    r.ok && asientos === "T1699:0.00:30.00,T201:18.00:0.00,T691:0.00:18.00,T7019:30.00:0.00,L1699:30.00:0.00,L201:0.00:30.00",
    r,
  );
  esperar("   cada asiento cuadra solo, en su sede", r.ok && descuadrados === "0", r);
  esperar(
    "   estado de resultados: el Taller vende 30 menos y le cuesta 18 menos; «Venta interna» resta 30 y 18 menos (la falla se lleva su margen de 12, actividad 4): CAYLA no cambia",
    r.ok && er === "T:-30.00:-18.00:0.00|venta_interna:30.00:18.00:0.00",
    r,
  );
  esperar("   la 201 del diario baja 12 (−30 en Lima, +18 en el Taller), lo mismo que el stock valorizado: nada sin explicar", r.ok && bal === "-12.00|-12.00|0.00|0.00", r);
  esperar("   el cuadre de Ventas con Finanzas no ve la vuelta", r.ok && cuadre === "t", r);
  esperar("   la 1699 de CAYLA suma cero: lo que Lima le debía al Taller y lo que ya no le debe", r.ok && cero1699 === "0.00", r);
  esperar(
    "   el Taller no tiene Dañadas: la prenda entra a su cuarentena (3d), no a su stock (16 fuera, 1 dentro), hasta que Producción la resuelve",
    r.ok && taller === "0|16|1",
    r,
  );
}

// 2. Una falla de 2 que deshace dos cajas: la más nueva primero; vuelve a su promedio y el diario dice lo mismo que la existencia.
{
  const r = correr(`${ESCENA}
${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
-- El Taller cose otra orden de A (10 a S/ 24): su costo pasa a (16 × 18 + 10 × 24) / 26 = 20.31, y le sube el precio a 36.
${orden("ord_a2", "a", 10, 240)}
select pg_temp.coser(:'ord_a2', :'a', 10, 24) as _ob \\gset
${PRECIO("ord_a2", 36, "Subió la tela")}
${ENVIAR("tr2", "lima", 1)}
${RECIBIR("tr2", 1, "piso_venta")}
${DANADA("pd", "lima", 2)}
${FOTOS(0)}
${VOLVER("pd", "vuelta")}
select ${DESHACE("vuelta", "tr2")};
select concat_ws('|', (select x.queda from retail.fn_ventas_internas_por_devolver(:'lima', :'a') x where x.entrada_id = any (pg_temp.entradas(:'tr'))),
                      (select x.queda from retail.fn_ventas_internas_por_devolver(:'lima', :'a') x where x.entrada_id = any (pg_temp.entradas(:'tr2'))));
${RECIBIR("vuelta", 2)}
select pg_temp.costos(:'a', :'taller'),
       (select concat_ws(':', h.origen, h.stock_previo, h.costo_anterior, h.cantidad_nueva, h.costo_unitario_nuevo, h.costo_resultante)
          from retail.costo_taller_historial h where h.movimiento_id = any (pg_temp.entradas(:'vuelta')));
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select count(*) from retail.fn_asientos_descuadrados(${HOY}, ${HOY}, null) where asiento like 'vuelta\\_al\\_taller%';
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());`);
  const [deshace, queda, costos, asientos, descuadrados, er, bal] = lineas(r);
  esperar(
    "2. una falla de 2 deshace primero la caja más nueva (1 a S/ 36) y después la otra (1 a S/ 30); las dos salen de Lima a lo que valían (31.20)",
    r.ok && deshace === "1:t:1:31.20,2:f:1:31.20",
    r,
  );
  esperar("   a la caja vieja le quedan 3 por devolver y a la nueva, ninguna", r.ok && queda === "3|0", r);
  esperar(
    "   vuelve al Taller al promedio de lo que le costaron, (20.31 + 18) / 2 = 19.16; el Taller queda en 20.22 y Lima sigue en 31.20",
    r.ok && costos === "20.22|31.20|traslado:25:20.31:2:19.16:20.22",
    r,
  );
  esperar(
    "   el diario dice lo mismo que la existencia (2 × 19.16 = 38.32); en Lima sale a 62.40 y la diferencia con el precio (3.60) le baja el costo",
    r.ok && asientos === "T1699:0.00:66.00,T201:38.32:0.00,T691:0.00:38.32,T7019:66.00:0.00,L1699:66.00:0.00,L201:0.00:62.40,L691:0.00:3.60",
    r,
  );
  esperar("   cada asiento cuadra solo, en su sede", r.ok && descuadrados === "0", r);
  esperar(
    "   estado de resultados: el Taller vende 66 menos y le cuesta 38.32 menos; Lima, 3.60 menos de costo; «Venta interna», 66 y 66 − 2 × 12.738 de margen promedio = 40.52; " +
      "CAYLA no cambia sus ventas y su costo baja 1.40: el Taller las recibe a lo que le costaron (38.32) y salen de Lima a su costo real promedio (2 × 18.46)",
    r.ok && er === "T:-66.00:-38.32:0.00|L:0.00:-3.60:0.00|venta_interna:66.00:40.52:0.00|consolidado:0.00:-1.40:0.00",
    r,
  );
  esperar("   el balance lo explica: la 201 baja 24.08, el stock 24.21 y los 0.13 son el redondeo del promedio del Taller", r.ok && bal === "-24.08|-24.21|0.13|0.00", r);
}

// 3. Lo que no puede volver: ni aparece ni se acepta, con su frase, y nada se escribe. Lo que volvió sin arreglo, sí.
{
  const r = correr(`${ESCENA}
${prenda("b", 120, 0)}
${ENVIAR("tr", "lima", 2)}
${RECIBIR("tr", 2, "piso_venta")}
-- Lima también compra A y B a un proveedor (entran a su almacén).
select pg_temp.comprar(:'a', :'lima', 5, 64) as _ca \\gset
select pg_temp.comprar(:'b', :'lima', 2, 50) as _cb \\gset
${DANADA("pd3", "lima", 3, "almacen")}
${COMO_API}select (retail.reportar_danada(:'lima', :'b', 1, 'almacen', 'Mancha en la espalda', gen_random_uuid(), 'mancha') ->> 'id') as pdb \\gset
${COMO_POSTGRES}${DANADA("pdc", "lima", 1)}
${COMO_API}select retail.sacar_danada_a_arreglar(:'pdc', 'cerca', 'A la costurera de la esquina') as _ar \\gset
select pg_temp.lista(:'lima') as lista \\gset
select concat_ws(' / ',
  pg_temp.e(pg_temp.vuelve(:'pd3', null, gen_random_uuid())),
  pg_temp.e(pg_temp.vuelve(:'pdb', null, gen_random_uuid())),
  pg_temp.e(pg_temp.vuelve(:'pdc', null, gen_random_uuid())),
  pg_temp.e(pg_temp.vuelve(:'pd3', null, null)),
  pg_temp.e(pg_temp.vuelve(:'pd3', repeat('x', 201), gen_random_uuid())),
  pg_temp.e(pg_temp.vuelve(gen_random_uuid(), null, gen_random_uuid()))) as errores \\gset
${COMO_POSTGRES}select (select count(*) from jsonb_array_elements(:'lista'::jsonb) x where x ->> 'id' in (:'pd3', :'pdb', :'pdc'));
select :'errores';
select concat_ws('|',
  (select count(*) from retail.transferencias t join retail.transferencia_items ti on ti.transferencia_id = t.id
    where t.ubicacion_origen_id = :'lima' and t.ubicacion_destino_id = :'taller' and ti.variante_id in (:'a', :'b')),
  (select string_agg(distinct pd.estado, ',') from retail.prendas_danadas pd where pd.id in (:'pd3', :'pdb', :'pdc')),
  (select count(*) from retail.vueltas_al_taller v where v.entrada_id = any (pg_temp.entradas(:'tr'))));
-- La costurera no pudo: vuelve a la cuarentena y ahora sí puede volver al Taller.
${COMO_API}select retail.no_se_pudo_arreglar(:'pdc', 'La tela no aguanta otra costura') as _ns \\gset
select pg_temp.lista(:'lima') as lista2 \\gset
select pg_temp.e(pg_temp.vuelve(:'pdc', null, gen_random_uuid())) as vuelve2 \\gset
${COMO_POSTGRES}select (select count(*) from jsonb_array_elements(:'lista2'::jsonb) x where x ->> 'id' = :'pdc') || '|' || :'vuelve2';`);
  const [lista, errores, nada, sinArreglo] = lineas(r);
  esperar("3. no aparecen: 3 cuando el Taller le vendió 2, una prenda de proveedor, una que salió a arreglar", r.ok && lista === "0", r);
  esperar(
    "   y no se aceptan, cada una con su frase; tampoco sin token, con nota larga o una que no existe",
    r.ok &&
      errores ===
        [
          "P0001|danada_al_taller_no_alcanza|Del Taller le quedan a esta tienda 2 de esta prenda por devolver, y aquí hay 3. Elige otro destino.",
          "P0001|danada_al_taller_sin_venta|Esta prenda no le llegó del Taller con precio a esta tienda, o ya volvieron todas: no hay una venta del Taller que deshacer. Elige otro destino.",
          "P0001|danada_al_taller_en_arreglo|Esta prenda salió a arreglar. Cuando vuelva, la devuelves al Taller desde aquí.",
          "P0001|danada_al_taller_sin_token|Falta la marca de este intento. Cierra la ventana y vuelve a abrirla.",
          "P0001|danada_al_taller_nota_larga|La nota va hasta 200 letras",
          "P0001|danada_al_taller_no_existe|Esa prenda dañada ya no está en la lista. Recarga la pantalla.",
        ].join(" / "),
    r,
  );
  esperar("   nada se escribe: ninguna caja, las tres siguen en la cuarentena y ninguna venta se deshizo", r.ok && nada === "0|en_cuarentena|0", r);
  esperar("   la que volvió sin arreglo aparece y vuelve al Taller", r.ok && sinArreglo === "1|OK", r);
}

// 4. El Taller recibe 1 de 2 y se cierra con diferencia: se deshace lo recibido; la otra es merma del traslado en Lima.
// Antes de coser, Trujillo compra una A a 30. La merma del traslado busca el costo de tienda por la hora (`fn_costo_en_al`), y dentro de UNA
// transacción todas las filas del libro de tienda llevan la misma: con la compra, todas dicen 30 (la de coser también, porque ya hay prendas
// fuera del Taller) y la merma no depende de cuál tome.
{
  const r = correr(`${escena(`select pg_temp.comprar(:'a', :'tru', 1, 30) as _ct \\gset`)}
${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
${DANADA("pd", "lima", 2)}
${FOTOS(0)}
${VOLVER("pd", "vuelta")}
${RECIBIR("vuelta", 1)}
${COMO_API}select lineas_recibidas as _l from retail.cerrar_traslado_con_diferencia(:'vuelta', 'Llegó una sola') \\gset
${COMO_POSTGRES}select :'confirmado', pg_temp.costos(:'a', :'taller');
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());
select x.queda from retail.fn_ventas_internas_por_devolver(:'lima', :'a') x;`);
  const [costos, asientos, er, bal, queda] = lineas(r);
  esperar("4. el Taller cuenta 1 de 2: queda con diferencia, se cierra, y la que llegó entra a 18", r.ok && costos === "recibido_con_diferencia|18.00|30.00", r);
  esperar(
    "   se deshace por lo recibido: 1 × 30 y 1 × 18",
    r.ok && asientos === "T1699:0.00:30.00,T201:18.00:0.00,T691:0.00:18.00,T7019:30.00:0.00,L1699:30.00:0.00,L201:0.00:30.00",
    r,
  );
  esperar(
    "   la que no llegó es merma del traslado en Lima, a lo que valía en ella (30); las dos se llevan su margen (2 × 9.60) y CAYLA pierde 22.80: " +
      "la merma a su costo real promedio (30 − 9.60) y los 2.40 que la que volvió vale en el Taller (18) por debajo de ese promedio",
    r.ok && er === "T:-30.00:-18.00:0.00|L:0.00:0.00:30.00|venta_interna:30.00:10.80:0.00|consolidado:0.00:-7.20:30.00",
    r,
  );
  esperar("   el balance sigue cuadrando: la 201 y el stock bajan 42 (−60 en Lima, +18 en el Taller)", r.ok && bal === "-42.00|-42.00|0.00|0.00", r);
  esperar("   y ya no vuelve a contar: a la caja le quedan 2 por devolver, no 3", r.ok && queda === "2", r);
}

// 5. Si la caja se anula antes de llegar: la prenda vuelve a Dañadas y a la cuarentena, y lo que deshacía queda libre.
{
  const r = correr(`${ESCENA}
${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
${DANADA("pd", "lima", 1)}
${VOLVER("pd", "vuelta")}
select x.queda as queda_en_camino from retail.fn_ventas_internas_por_devolver(:'lima', :'a') x \\gset
${COMO_API}select retail.anular_traslado(:'vuelta', 'Era otra la prenda con falla') as _an \\gset
select pg_temp.lista(:'lima') as lista \\gset
${COMO_POSTGRES}select concat_ws('|', pd.estado, pd.vuelta_item_id is null, pd.movimiento_salida_id is null, pd.resuelto_en is null, pd.resuelto_por is null)
  from retail.prendas_danadas pd where pd.id = :'pd';
select concat_ws('|', :'queda_en_camino', (select x.queda from retail.fn_ventas_internas_por_devolver(:'lima', :'a') x),
  (select sum(s.cantidad) from retail.stock s join retail.sububicaciones sb on sb.id = s.sububicacion_id
    where s.variante_id = :'a' and s.ubicacion_id = :'lima' and sb.tipo = 'cuarentena'),
  (select count(*) from jsonb_array_elements(:'lista'::jsonb) x where x ->> 'id' = :'pd'));
select count(*) from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.regla = 'vuelta_al_taller';
${VOLVER("pd", "vuelta2")}
select concat_ws('|', :'vuelta2' <> :'vuelta', ${DESHACE("vuelta2", "tr")}, (select pd.estado from retail.prendas_danadas pd where pd.id = :'pd'));`);
  const [prendaDanada, libre, diario, otraVez] = lineas(r);
  esperar("5. al anular la caja, la prenda vuelve a «En cuarentena», sin caja, sin salida y sin quién la resolvió", r.ok && prendaDanada === "en_cuarentena|t|t|t|t", r);
  esperar("   lo que deshacía queda libre (3 → 4), la prenda está otra vez en la cuarentena y vuelve a aparecer", r.ok && libre === "3|4|1|1", r);
  esperar("   el diario no ve la caja anulada", r.ok && diario === "0", r);
  esperar("   y se puede devolver otra vez, en otra caja que deshace la misma venta", r.ok && otraVez === "t|1:t:1:30.00|devuelta_taller", r);
}

// 6. El mismo intento dos veces: la misma caja; el mismo token con otra nota se rechaza; otro intento, «ya se resolvió».
{
  const r = correr(`${ESCENA}
${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
${DANADA("pd", "lima", 1)}
select gen_random_uuid() as tok \\gset
${COMO_API}select pg_temp.vuelve(:'pd', 'Se abrió', :'tok') as r1 \\gset
select pg_temp.vuelve(:'pd', 'Se abrió', :'tok') as r2 \\gset
select pg_temp.e(pg_temp.vuelve(:'pd', 'Otra nota', :'tok')) as r3 \\gset
select pg_temp.e(pg_temp.vuelve(:'pd', 'Se abrió', gen_random_uuid())) as r4 \\gset
${COMO_POSTGRES}select concat_ws('|', :'r1'::jsonb ->> 'ya_registrada', :'r2'::jsonb ->> 'ya_registrada',
                 (:'r1'::jsonb ->> 'traslado_id') = (:'r2'::jsonb ->> 'traslado_id'), (:'r1'::jsonb ->> 'numero') = (:'r2'::jsonb ->> 'numero'));
select :'r3';
select :'r4';
select count(*) from retail.transferencias t join retail.transferencia_items ti on ti.transferencia_id = t.id
 where t.ubicacion_origen_id = :'lima' and t.ubicacion_destino_id = :'taller' and ti.variante_id = :'a';`);
  const [dosVeces, otraNota, otroIntento, cajas] = lineas(r);
  esperar("6. el mismo intento dos veces responde la misma caja, la segunda como ya registrada", r.ok && dosVeces === "false|true|t|t", r);
  esperar(
    "   el mismo token con otra nota se rechaza",
    r.ok && otraNota === "P0001|token_reusado|Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar.",
    r,
  );
  esperar(
    "   otro intento: «ya se resolvió como Devuelta al Taller»",
    r.ok && otroIntento === "P0001|danada_al_taller_ya_resuelta|Esta prenda ya se resolvió como «Devuelta al Taller». Recarga la pantalla.",
    r,
  );
  esperar("   y hay una sola caja", r.ok && cajas === "1", r);
}

// 7. Permisos: sin Existencias, sin responsable u otra sede, 42501; con todo, firma quien lo hizo y queda en la actividad.
{
  const ROL_DE_MICAELA = (...modulos) => `${COMO_POSTGRES}insert into retail.roles (nombre) values ('ZZ Prueba falla ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
${modulos.map((m) => `insert into retail.rol_modulos (rol_id, modulo) values (:'rol', '${m}');`).join("\n")}
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';
`;
  const COMO_MICAELA = `set local request.jwt.claim.sub = '${MICAELA}';
set local request.jwt.claims = '{"sub":"${MICAELA}","role":"authenticated"}';
select set_config('request.headers', json_build_object('x-responsable', :'micaela_p', 'x-ubicacion', :'tru')::text, true) \\g /dev/null
${COMO_API}`;
  const SIN_ENCABEZADOS = `select set_config('request.headers', '', true) \\g /dev/null\n`;
  const r = correr(`${ESCENA}
-- Como en producción: el responsable obligatorio encendido; Micaela marcó su entrada en Trujillo.
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
select sede_dynamic_id as sede_tru from retail.ubicaciones where id = :'tru' \\gset
insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
  on conflict (id) do update set exige_responsable = true;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz, fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  values (:'micaela_p', :'sede_tru', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
${ENVIAR("tr", "tru", 2)}
${RECIBIR("tr", 2, "piso_venta")}
${ENVIAR("trl", "lima", 1)}
${RECIBIR("trl", 1, "piso_venta")}
${DANADA("pdl", "lima", 1)}
${ROL_DE_MICAELA("existencias")}
${COMO_MICAELA}select (retail.reportar_danada(:'tru', :'a', 1, 'piso', 'Costura abierta', gen_random_uuid(), 'descosido') ->> 'id') as pd \\gset
${SIN_ENCABEZADOS}select pg_temp.e(pg_temp.vuelve(:'pd', null, gen_random_uuid())) as sin_resp \\gset
${COMO_MICAELA}select pg_temp.e(pg_temp.vuelve(:'pdl', null, gen_random_uuid())) as otra_sede \\gset
${ROL_DE_MICAELA("recibir")}
${COMO_MICAELA}select pg_temp.e(pg_temp.vuelve(:'pd', null, gen_random_uuid())) as sin_modulo \\gset
select pg_temp.e(pg_temp.lista(:'tru')) as lista_sin_modulo \\gset
${ROL_DE_MICAELA("existencias")}
${COMO_MICAELA}select pg_temp.lista(:'tru') as lista \\gset
select pg_temp.vuelve(:'pd', 'Se descosió en el probador', gen_random_uuid()) as r \\gset
${COMO_POSTGRES}select concat_ws(' / ', :'sin_resp', :'otra_sede', :'sin_modulo', :'lista_sin_modulo');
select concat_ws('|', (select count(*) from jsonb_array_elements(:'lista'::jsonb) x where x ->> 'id' = :'pd'), pg_temp.e(:'r'::jsonb),
  (select t.creado_por = :'micaela_p' from retail.transferencias t where t.id = (:'r'::jsonb ->> 'traslado_id')::uuid),
  (select pd.resuelto_por = :'micaela_p' from retail.prendas_danadas pd where pd.id = :'pd'),
  (select m.usuario_id = :'micaela_p' from retail.transferencia_items ti join retail.movimientos m on m.id = ti.movimiento_id
    where ti.transferencia_id = (:'r'::jsonb ->> 'traslado_id')::uuid));
select string_agg(concat_ws(':', a.modulo, a.accion, a.persona_id = :'micaela_p', a.ubicacion_id = :'tru', a.ubicacion_destino_id = :'taller',
                            case when a.descripcion like 'devolvió al Taller por falla 1 de '
                                                         || (select p.referencia from retail.productos p where p.id = :'prod_a') || ' (traslado %)' then 't'
                                 else coalesce(a.descripcion, 'sin texto') end), ',')
  from retail.actividad a where a.accion = 'danada_devuelta_taller' and a.registro_id = :'pd';`);
  const [rechazos, firma, actividad] = lineas(r);
  esperar(
    "7. sin responsable, de otra sede o sin Existencias (también la lista), 42501 con su frase",
    r.ok &&
      rechazos ===
        [
          "42501|responsable_requerido|Elige quién hace esta operación",
          "42501|danada_al_taller_sin_tienda|No puedes devolver al Taller una prenda de esa tienda: no es tu sede.",
          "42501|danada_al_taller_sin_modulo|Devolver al Taller una prenda dañada necesita el módulo Existencias en tu rol",
          "42501|danada_al_taller_sin_modulo|Ver qué prendas dañadas pueden volver al Taller necesita el módulo Existencias en tu rol",
        ].join(" / "),
    r,
  );
  esperar("   con Existencias y su nombre en el combo, la ve y la devuelve: la caja, la salida y la prenda las firma ella", r.ok && firma === "1|OK|t|t|t", r);
  esperar("   y queda en la actividad de Existencias, de Trujillo al Taller, sin montos", r.ok && actividad === "existencias:danada_devuelta_taller:t:t:t:t", r);
}

// 8. La última red: lo que se guarda calza con su caja y no pasa de lo que trajo la venta; lo guardado no se cambia ni se borra.
// La caja tr entra al almacén de Lima: de ahí sale, al final, una caja común al Taller con lugar en su línea.
{
  const r = correr(`${ESCENA}
${ENVIAR("tr", "lima", 1)}
${RECIBIR("tr", 1)}
${ENVIAR("tr2", "lima", 1)}
${RECIBIR("tr2", 1, "piso_venta")}
${ENVIAR("tr3", "lima", 1)}
${RECIBIR("tr3", 1, "piso_venta")}
-- Dos fallas, una por caja: la primera deshace la caja más nueva (tr3), la segunda la siguiente (tr2); a tr le queda 1.
${DANADA("pd", "lima", 1)}
${VOLVER("pd", "vuelta")}
${DANADA("pd2", "lima", 1)}
${VOLVER("pd2", "vuelta2")}
select ti.id as linea, ti.movimiento_id as salida from retail.transferencia_items ti where ti.transferencia_id = :'vuelta' \\gset
select ti.id as linea2 from retail.transferencia_items ti where ti.transferencia_id = :'vuelta2' \\gset
select ti.id as linea_tr from retail.transferencia_items ti where ti.transferencia_id = :'tr' \\gset
select (pg_temp.entradas(:'tr'))[1] as e1, (pg_temp.entradas(:'tr3'))[1] as e3 \\gset
select concat_ws('|', ${DESHACE("vuelta", "tr3")}, ${DESHACE("vuelta2", "tr2")});
select concat_ws(' / ',
  pg_temp.intento(format('insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad) values (%L, 2, %L, 1)', :'linea2', :'e3')),
  pg_temp.intento(format('insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad) values (%L, 2, %L, 1)', :'linea', :'e1')),
  pg_temp.intento(format('insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad) values (%L, 3, %L, 1)', :'linea', :'salida')),
  pg_temp.intento(format('insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad) values (%L, 1, %L, 1)', :'linea_tr', :'e1')),
  pg_temp.intento(format('update retail.vueltas_al_taller set cantidad = 2 where transferencia_item_id = %L', :'linea')),
  pg_temp.intento(format('delete from retail.vueltas_al_taller where transferencia_item_id = %L', :'linea')));
${COMO_API}select retail.anular_traslado(:'vuelta2', 'Era otra la prenda con falla') as _an \\gset
${COMO_POSTGRES}select pg_temp.intento(format('insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad) values (%L, 2, %L, 1)', :'linea2', :'e1'));
select string_agg(concat_ws(':', x.queda, x.entrada_id = :'e1'), ',' order by x.queda, x.entrada_id = :'e1')
  from retail.fn_ventas_internas_por_devolver(:'lima', :'a') x;
-- Una caja común de Lima al Taller con lugar en su línea: un insert directo que trae su propio costo de tienda guarda el del momento.
${COMO_API}select retail.iniciar_traslado(:'lima', :'taller', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 1)), now() + interval '1 day') as libre \\gset
${COMO_POSTGRES}select ti.id as linea_libre from retail.transferencia_items ti where ti.transferencia_id = :'libre' \\gset
select pg_temp.intento(format('insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad, costo_tienda) values (%L, 1, %L, 1, 999)',
                              :'linea_libre', :'e1')) as directo \\gset
select :'directo' || '|' || coalesce((select v.costo_tienda::text from retail.vueltas_al_taller v where v.transferencia_item_id = :'linea_libre'), 'sin fila');`);
  const [deshacen, red, anulada, quedan, costoTienda] = lineas(r);
  esperar("8. dos fallas, una por caja: la primera deshace la caja más nueva y la segunda la siguiente", r.ok && deshacen === "1:t:1:30.00|1:t:1:30.00", r);
  esperar(
    "   un insert directo que pasa de lo que trajo la caja, más que su línea o algo que no es una venta del Taller a esa tienda se rechaza; lo guardado no se cambia ni se borra",
    r.ok &&
      red ===
        [
          "vuelta_de_mas|De esa caja del Taller quedan 0 por devolver: no pueden volver 1.",
          "vuelta_mas_que_la_linea|Esa línea de la caja lleva 1 en total: no deshace más.",
          "vuelta_no_corresponde|La caja no le devuelve esa venta al Taller: es otra prenda, otra tienda u otro Taller, o esa entrada no fue una venta del Taller.",
          "vuelta_no_corresponde|La caja no le devuelve esa venta al Taller: es otra prenda, otra tienda u otro Taller, o esa entrada no fue una venta del Taller.",
          "vuelta_inmutable|Lo que deshace una caja de vuelta al Taller no se cambia ni se borra: si fue un error, se anula la caja.",
          "vuelta_inmutable|Lo que deshace una caja de vuelta al Taller no se cambia ni se borra: si fue un error, se anula la caja.",
        ].join(" / "),
    r,
  );
  esperar("   una caja anulada ya no deshace nada", r.ok && anulada === "vuelta_sin_caja|Esa línea no es de una caja que siga en pie.", r);
  esperar("   y lo que deshacía queda libre: a tr2 y a tr les queda 1 a cada una, a tr3 ninguna", r.ok && quedan === "0:f,1:f,1:t", r);
  esperar("   lo que valía en la tienda lo pone la red, no quien escribe: un insert directo que trae 999 guarda 30", r.ok && costoTienda === "SIN_ERROR|30.00", r);
}

// 9. Nadie llama por fuera las funciones de adentro; la migración se pega dos veces y vuelve encima al pegar otra vez la 3b o la 3a.
{
  const HUELLA = `(select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text))
                     from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f')`;
  const r = correr(`set client_min_messages = warning;
begin;
select concat_ws(',',
  has_function_privilege('authenticated', 'retail.fn_venta_interna_de(uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_ventas_internas_por_devolver(uuid,uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_vuelta_reparto(uuid,uuid,integer)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_vuelta_recibida(uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_vuelta_al_taller_valida()', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_vuelta_al_taller_inmutable()', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_falla_vuelve_a_danadas()', 'execute'),
  has_function_privilege('anon', 'retail.devolver_danada_al_taller(uuid,text,uuid)', 'execute'),
  has_function_privilege('anon', 'retail.fn_danadas_al_taller(uuid)', 'execute'));
select concat_ws(',', has_function_privilege('authenticated', 'retail.devolver_danada_al_taller(uuid,text,uuid)', 'execute'),
                      has_function_privilege('authenticated', 'retail.fn_danadas_al_taller(uuid)', 'execute'),
                      (select c.relrowsecurity from pg_class c where c.oid = 'retail.vueltas_al_taller'::regclass),
                      (select count(*) from pg_policies p where p.schemaname = 'retail' and p.tablename = 'vueltas_al_taller'));
select ${HUELLA} as huella0 \\gset
${REHACER_FALLA}
${REHACER_FALLA}
select ${HUELLA} = :'huella0', (select count(*) from pg_constraint c where c.conname = 'prendas_danadas_estado_check' and pg_get_constraintdef(c.oid) ~ 'devuelta_taller');
${REHACER_VENTA_INTERNA}
select ${HUELLA} = :'huella0', position('fn_vuelta_recibida' in pg_get_functiondef('retail.fn_costo_cruza_al_entrar()'::regprocedure)) > 0;
${REHACER_DOS_COSTOS}
select ${HUELLA} = :'huella0', position('vuelta_al_taller' in pg_get_functiondef('retail.fn_asientos_venta_interna(date,date,boolean,uuid[])'::regprocedure)) > 0;`);
  const [adentro, pantalla, dosVeces, con3b, con3a] = lineas(r).filter((l) => l !== "");
  esperar("9. nadie llama por fuera las funciones de adentro ni los disparadores; sin sesión, tampoco las dos de la pantalla", r.ok && adentro === "f,f,f,f,f,f,f,f,f", r);
  esperar("   con sesión, las dos de la pantalla sí; la tabla nueva solo la leen las funciones (seguridad de filas sin políticas)", r.ok && pantalla === "t,t,t,0", r);
  esperar("   la migración se pega dos veces: las mismas funciones y «Devuelta al Taller» en la regla de estados", r.ok && dosVeces === "t|1", r);
  esperar("   volver a pegar la 3b la vuelve a pegar encima: el costo al entrar sigue mirando la vuelta", r.ok && con3b === "t|t", r);
  esperar("   volver a pegar la 3a, también: el diario sigue asentando la vuelta", r.ok && con3a === "t|t", r);
}

// 10. El Taller cuenta 2 cuando volvió 1: entra 1 y deshace 1. La de más, si «salió de la tienda» (ADR-0404), entra después con la misma
// recepción y cruza como en la 3a, a lo que valía en Lima: no deshace otra venta. Como en el bloque 4, Trujillo compra antes una A a 30, porque
// lo que cruza sin precio busca su costo de tienda por la hora.
{
  const r = correr(`${escena(`select pg_temp.comprar(:'a', :'tru', 1, 30) as _ct \\gset`)}
${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
${DANADA("pd", "lima", 1)}
${VOLVER("pd", "vuelta")}
${RECIBIR("vuelta", 2)}
${COMO_API}select lineas_recibidas as _l from retail.cerrar_traslado_con_diferencia(:'vuelta', 'Vino una de más') \\gset
${COMO_POSTGRES}select s.id as sobrante from retail.traslado_sobrantes s where s.transferencia_id = :'vuelta' \\gset
${FOTOS(0)}
${COMO_API}select retail.resolver_sobrante_traslado(:'sobrante', 'salio_del_origen', 'revisamos la caja con calma') as _s \\gset
${COMO_POSTGRES}select s.movimiento_entrada_id as de_mas from retail.traslado_sobrantes s where s.id = :'sobrante' \\gset
select concat_ws('|', (select count(*) from retail.fn_vuelta_recibida(:'de_mas')),
                      (select string_agg(x.cantidad::text, ',') from unnest(pg_temp.entradas(:'vuelta')) e (id)
                         cross join lateral retail.fn_vuelta_recibida(e.id) x));
select pg_temp.costos(:'a', :'taller');
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());
select x.queda from retail.fn_ventas_internas_por_devolver(:'lima', :'a') x;`);
  const [recibida, costos, asientos, bal, queda] = lineas(r);
  esperar("10. el Taller cuenta 2 cuando volvió 1: la de más, que salió de Lima, no deshace otra venta (solo la de la línea, 1)", r.ok && recibida === "0|1", r);
  esperar("    entra a lo que valía en Lima (30): el Taller pasa de 18 a (17 × 18 + 30) / 18 = 18.67; Lima sigue en 30", r.ok && costos === "18.67|30.00", r);
  esperar(
    "    el diario deshace una sola venta: 1 × 30 y 1 × 18",
    r.ok && asientos === "T1699:0.00:30.00,T201:18.00:0.00,T691:0.00:18.00,T7019:30.00:0.00,L1699:30.00:0.00,L201:0.00:30.00",
    r,
  );
  esperar("    y el balance lo explica: la de más no mueve el diario; el stock sube 0.06, el redondeo del promedio del Taller", r.ok && bal === "0.00|0.06|-0.06|0.00", r);
  esperar("    a la caja de Lima le quedan 3 por devolver", r.ok && queda === "3", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
