#!/usr/bin/env node
/**
 * Prueba de ADR-0738, corte 7c — La devolución al Taller (`20261208205000_devolucion_al_taller.sql`).
 *
 * EL PROBLEMA. El Taller decide el reparto y cobra contra el pedido (7b). El tercer candado es que la tienda le pueda devolver lo que no vende,
 * hasta 90 días desde que llegó, deshaciendo lo que el Taller cobró al precio con que llegó (Felipe 2026-12-08). Después de 90 días no se
 * devuelve; una tienda no le manda al Taller una caja común; y lo a prueba vuelve primero (también en una falla).
 *
 * QUÉ CUBRE
 *   1. lo pagado: Lima pide 4 (a S/ 30, cosidas a 18) y devuelve 2; la lista lo dice (4, ninguna a prueba, vencen en 90 días); la caja sale del
 *      almacén («Devolución: …»), pasa la puerta y dice qué deshace; el diario no se mueve hasta que el Taller la recibe; al recibirla, 7019
 *      contra 1699 (60) y 201 contra 691 (36) en el Taller, 1699 contra 201 en Lima; las prendas entran al stock del Taller, no a su cuarentena;
 *   2. lo a prueba primero: Lima pidió 5 y le llegaron 10 de más; devuelve 12: vuelven las 10 a prueba (se liberan: 4697 contra 1699 y 201 contra
 *      2097) y 2 pagadas (7019 y 691); el Taller sigue con su venta de las 3 pedidas que quedan; nada se cobra; el margen a prueba queda en cero;
 *      y aunque la caja a prueba sea la más vieja, vuelve primero ella y no la más nueva;
 *   3. el plazo: a los 91 días ya no aparece ni se acepta; a los 90, sí;
 *   4. la puerta: una caja común de Lima al Taller se frena al terminar la operación, con su frase; y la de la devolución pasa;
 *   5. si la caja se anula antes de llegar, las prendas vuelven al almacén y se pueden devolver otra vez;
 *   6. si llega con menos: de 10 a prueba llegan 8 y se cierra con diferencia: se liberan 8 y las 2 que no llegaron se cobran ese día (la tienda
 *      las perdió); la 4697 y la 2097 quedan en cero;
 *   7. el mismo intento dos veces responde la misma caja; el mismo token con otra nota se rechaza; otra sede, 42501; más de lo que se puede, con
 *      su frase; algo que no llegó del Taller, con su frase;
 *   8. la red: una fila escrita a mano que deshace lo pagado mientras queda algo a prueba se rechaza; lo a prueba lo pone la red;
 *   9. la falla también toma primero lo a prueba: una prenda dañada que llegó a prueba vuelve y solo se libera;
 *  10. nadie llama por fuera las funciones de adentro; la migración se pega dos veces y vuelve encima al pegar otra vez la 7b-2.
 *
 * CÓMO. Como `lo_a_prueba_se_cobra.mjs`: cada bloque en su transacción con ROLLBACK, con una prenda nueva y una orden terminada en el Taller; las
 * cajas y la devolución van con las funciones de la web como la API (`set local role authenticated`), con la sesión de Felipe (líder). Dentro de
 * una transacción todos los movimientos llevan la misma hora: después de cada paso, `pg_temp.tic()` les da la del reloj, para que lo cobrado los
 * lea en orden. El plazo se prueba moviendo «hoy» (`fn_hoy_lima`) dentro de la transacción.
 *
 * USO
 *   pnpm pruebas:devolucion-al-taller
 */

import { execFileSync } from "node:child_process";
import { REHACER_COBRADO } from "./_deshacer_20261208195000.mjs";
import { REHACER_DEVOLUCION } from "./_deshacer_20261208205000.mjs";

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

const sesion = (quien) => `set local request.jwt.claim.sub = '${quien}';
set local request.jwt.claims = '{"sub":"${quien}","role":"authenticated"}';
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
-- Lo de esta transacción toma la hora del reloj (dentro de una transacción todo lleva la misma): lo cobrado lee los movimientos en orden.
create function pg_temp.tic() returns void language plpgsql as $f$
declare v_t timestamptz := clock_timestamp();
begin
  -- Las reglas diferidas pendientes se revisan antes: con eventos pendientes no se puede tocar la tabla.
  set constraints all immediate;
  set constraints all deferred;
  alter table retail.movimientos disable trigger movimientos_inmutables;
  update retail.movimientos set created_at = v_t where created_at = now();
  alter table retail.movimientos enable trigger movimientos_inmutables;
  update retail.transferencias set cerrado_en = v_t where cerrado_en = now();
end $f$;
-- Las entradas de un traslado (lo que la sede de destino recibió).
create function pg_temp.entradas(p_tr uuid) returns uuid[] language sql as $f$
  select coalesce(array_agg(m.id), '{}') from retail.movimientos m join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
   where tr.transferencia_id = p_tr and m.tipo = 'entrada'
$f$;
-- Las líneas del diario de hoy de una regla que dejaron esas entradas, por sede (T: el Taller; L: la tienda) y cuenta: «T1699:0.00:30.00,…».
create function pg_temp.asientos(p_movs uuid[], p_taller uuid, p_regla text) returns text language sql as $f$
  select coalesce(string_agg(case when a.ubicacion_id = p_taller then 'T' else 'L' end || a.cuenta || ':' || round(a.debe, 2) || ':' || round(a.haber, 2), ','
                             order by (a.ubicacion_id = p_taller) desc, a.cuenta, a.debe), '-')
    from (select a.ubicacion_id, a.cuenta, sum(a.debe) as debe, sum(a.haber) as haber
            from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.regla = p_regla and a.origen_id = any (p_movs)
           group by a.ubicacion_id, a.cuenta) a
$f$;
-- Lo que el Taller cobró hoy de lo a prueba, por cuenta: «2097:0.00:72.00,4697:120.00:0.00,…» (o «-»).
create function pg_temp.cobrado(p_taller uuid) returns text language sql as $f$
  select coalesce(string_agg(x.cuenta || ':' || x.debe || ':' || x.haber, ',' order by x.cuenta), '-')
    from (select a.cuenta, round(sum(a.debe), 2) as debe, round(sum(a.haber), 2) as haber
            from retail.fn_asientos(${HOY}, ${HOY}, null) a
           where a.asiento like 'venta\\_a\\_prueba:%' and a.ubicacion_id = p_taller
           group by a.cuenta) x
$f$;
-- Lo que el diario de hoy deja en la 4697 y la 2097 del Taller (lo a prueba): «4697|2097», haber − debe y debe − haber.
create function pg_temp.a_prueba(p_taller uuid) returns text language sql as $f$
  select round(coalesce(sum(a.haber - a.debe) filter (where a.cuenta = '4697'), 0), 2) || '|' ||
         round(coalesce(sum(a.debe - a.haber) filter (where a.cuenta = '2097'), 0), 2)
    from retail.fn_asientos(${HOY}, ${HOY}, null) a where a.ubicacion_id = p_taller
$f$;
-- El estado de resultados de hoy: el Taller (T), Lima (L), «Venta interna» y CAYLA → [ventas, costo, mermas].
create function pg_temp.er(p_taller uuid, p_lima uuid) returns jsonb language sql as $f$
  select coalesce(jsonb_object_agg(x.clave, jsonb_build_array(x.ventas_netas, x.costo_ventas, x.mermas)), '{}') from (
    select case when e.ubicacion_id = p_taller then 'T' when e.ubicacion_id = p_lima then 'L' else e.unidad end as clave,
           e.ventas_netas, e.costo_ventas, e.mermas
      from retail.fn_estado_resultados(${HOY}, ${HOY}, null) e
     where e.ubicacion_id in (p_taller, p_lima) or e.unidad in ('venta_interna', 'consolidado')) x
$f$;
-- Qué deshace cada fila de la caja de vuelta: «orden:caja (A: la de p_tr; B: otra):cantidad:a prueba:motivo,…».
create function pg_temp.vueltas(p_vuelta uuid, p_tr uuid) returns text language sql as $f$
  select coalesce(string_agg(concat_ws(':', v.orden, case when v.entrada_id = any (pg_temp.entradas(p_tr)) then 'A' else 'B' end, v.cantidad,
                                       v.a_prueba, v.motivo), ',' order by v.orden), '-')
    from retail.vueltas_al_taller v join retail.transferencia_items ti on ti.id = v.transferencia_item_id where ti.transferencia_id = p_vuelta
$f$;
-- «Devolver al Taller» y su lista como los llama la pantalla: la respuesta, o {error, hint, msg} si se rechazó.
create function pg_temp.devuelve(p_tienda uuid, p_items jsonb, p_nota text, p_token uuid) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.devolver_al_taller(p_tienda, p_items, now() + interval '1 day', p_nota, p_token);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.devuelve(uuid, jsonb, text, uuid) to authenticated;
create function pg_temp.lista(p_tienda uuid) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.fn_por_devolver_al_taller(p_tienda);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.lista(uuid) to authenticated;
-- La prenda en la lista: «puede|a prueba|días hasta que vencen|cuántas vencen», o «-» si no está.
create function pg_temp.en_lista(p_lista jsonb, p_var uuid) returns text language sql as $f$
  select coalesce((select concat_ws('|', x ->> 'puede', x ->> 'a_prueba', (x ->> 'vence')::date - ${HOY}, x ->> 'vencen')
                     from jsonb_array_elements(case when jsonb_typeof(p_lista) = 'array' then p_lista else '[]'::jsonb end) x
                    where x ->> 'variante_id' = p_var::text), '-')
$f$;
grant execute on function pg_temp.en_lista(jsonb, uuid) to authenticated;
-- «OK» si respondió, o «sqlstate|hint» si se rechazó.
create function pg_temp.e(p jsonb) returns text language sql as $f$
  select case when jsonb_typeof(p) = 'object' and p ? 'error' then (p ->> 'error') || '|' || coalesce(p ->> 'hint', '') else 'OK' end;
$f$;
grant execute on function pg_temp.e(jsonb) to authenticated;
-- «SIN_ERROR», o «hint» de una sentencia que se rechazó (con las restricciones diferidas revisadas en el momento).
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_msg text; v_hint text;
begin
  execute p_sql;
  set constraints all immediate;
  set constraints all deferred;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint;
  return coalesce(nullif(v_hint, ''), v_msg);
end $f$;
grant execute on function pg_temp.intento(text) to authenticated;
`;

/** El Taller, Lima y Trujillo con piso, almacén y cuarentena; la prenda A (150), su orden de 20 cosida a S/ 18 y su precio del Taller: 30. */
const ESCENA = `
set client_min_messages = warning;
begin;
${AYUDAS}
${sesion(FELIPE)}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u.id, x.nombre, x.tipo
    from retail.ubicaciones u
    cross join (values ('Piso de venta', 'piso_venta'), ('Almacén de tienda', 'almacen_tienda'), ('Cuarentena', 'cuarentena')) x (nombre, tipo)
   where u.id in (:'lima', :'tru')
     and not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = u.id and s.tipo = x.tipo);
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Devolucion A', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_a \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_a', 'ZZ-DV-A', 150, 0, true) returning id as a \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_a', 'terminada', 20, 20, 360, now() - interval '1 day') returning id as ord_a \\gset
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset
${COMO_API}select retail.fijar_precio_taller(:'ord_a', 30) as _p \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
`;
/** Lima recibe :tr (:n de A) donde entra un traslado (el almacén), o en el piso. */
const RECIBIR = (tr, n, destino = null) => `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'a', ${n}) as _r \\gset
select resultado as _c from retail.confirmar_traslado(:'${tr}'${destino ? `, '${destino}'` : ""}) \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
`;
/** Lima pide :n de A al Taller, el Taller manda el pedido y Lima lo recibe: es venta del Taller. */
const PEDIDO = (tr, n, destino = null) => `${COMO_API}select retail.enviar_pedido_a_otra_sede(retail.pedir_a_otra_sede(:'lima', :'taller',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n}))), now() + interval '1 day') as ${tr} \\gset
${COMO_POSTGRES}${RECIBIR(tr, n, destino)}`;
/** El Taller manda :n de A a Lima sin que nadie las pidiera, y Lima las recibe: a prueba. */
const SIN_PEDIDO = (tr, n, destino = null) => `${COMO_API}select retail.iniciar_traslado(:'taller', :'lima', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n})), now() + interval '1 day') as ${tr} \\gset
${COMO_POSTGRES}${RECIBIR(tr, n, destino)}`;
/** Lima le devuelve al Taller :n de A; la caja queda en :nombre (y la respuesta, en :r_<nombre>). */
const DEVOLVER = (nombre, n, token = "gen_random_uuid()", nota = "null") => `${COMO_API}select pg_temp.devuelve(:'lima',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n})), ${nota}, ${token}) as r_${nombre} \\gset
${COMO_POSTGRES}select (:'r_${nombre}'::jsonb ->> 'traslado_id') as ${nombre} \\gset
select pg_temp.tic() as _t \\gset
`;
/** El Taller cuenta :n de la caja :tr y confirma. */
const TALLER_RECIBE = (tr, n) => `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'a', ${n}) as _rt \\gset
select resultado as confirmado_${tr} from retail.confirmar_traslado(:'${tr}') \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
`;
/** Lo que hay de A en el almacén de Lima y en el stock (sin cuarentena) del Taller: «almacén|Taller|cuarentena del Taller». */
const STOCKS = `(select coalesce((select sum(s.cantidad) from retail.stock s where s.variante_id = :'a' and s.ubicacion_id = :'lima'
                                    and s.sububicacion_id = retail.fn_sububicacion_por_defecto(:'lima', 'traslado_salida')), 0) || '|' ||
                 coalesce((select sum(s.cantidad) from retail.stock s left join retail.sububicaciones sb on sb.id = s.sububicacion_id
                            where s.variante_id = :'a' and s.ubicacion_id = :'taller' and coalesce(sb.tipo, '') <> 'cuarentena'), 0) || '|' ||
                 coalesce((select sum(s.cantidad) from retail.stock s join retail.sububicaciones sb on sb.id = s.sububicacion_id
                            where s.variante_id = :'a' and s.ubicacion_id = :'taller' and sb.tipo = 'cuarentena'), 0))`;
/** Lo que se movió entre dos fotos del estado de resultados: «T:-60.00:-36.00:0.00|…». */
const DELTA_ER = (antes) => `(select coalesce(string_agg(d.k || ':' || round(d.v, 2) || ':' || round(d.c, 2) || ':' || round(d.m, 2), '|'
                             order by case d.k when 'T' then 1 when 'L' then 2 when 'venta_interna' then 3 else 4 end), '-')
    from (select ks.k,
                 coalesce((x.d -> ks.k ->> 0)::numeric, 0) - coalesce((x.a -> ks.k ->> 0)::numeric, 0) as v,
                 coalesce((x.d -> ks.k ->> 1)::numeric, 0) - coalesce((x.a -> ks.k ->> 1)::numeric, 0) as c,
                 coalesce((x.d -> ks.k ->> 2)::numeric, 0) - coalesce((x.a -> ks.k ->> 2)::numeric, 0) as m
            from (select :'${antes}'::jsonb as a, pg_temp.er(:'taller', :'lima') as d) x
            cross join lateral (select jsonb_object_keys(x.a) as k union select jsonb_object_keys(x.d)) ks) d
   where d.v <> 0 or d.c <> 0 or d.m <> 0)`;
const HUELLA = `(select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text))
                   from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f')`;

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
const lineas = (r) => (r.ok ? r.salida.split("\n").filter((l) => l !== "") : []);

console.log("La devolución al Taller (ADR-0738, 7c)\n");

// 1. Lo pagado: aparece, vuelve en su caja (que pasa la puerta), el diario espera al Taller y al recibirla deshace la venta.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr", 4)}
${COMO_API}select pg_temp.en_lista(pg_temp.lista(:'lima'), :'a');
${COMO_POSTGRES}select pg_temp.er(:'taller', :'lima') as er0 \\gset
${DEVOLVER("vuelta", 2)}
select pg_temp.e(:'r_vuelta'::jsonb) || '|' || (select left(t.nota, 11) || '|' || t.estado from retail.transferencias t where t.id = :'vuelta');
select pg_temp.intento('select 1');
select pg_temp.vueltas(:'vuelta', :'tr');
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
${TALLER_RECIBE("vuelta", 2)}
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select ${STOCKS};
select ${DELTA_ER("er0")};
${COMO_API}select pg_temp.en_lista(pg_temp.lista(:'lima'), :'a');`);
  const [lista0, caja, puerta, vueltas, antes, despues, stocks, er, lista1] = lineas(r);
  esperar("1. lo pagado aparece para devolver: 4, ninguna a prueba, y vencen en 90 días", r.ok && lista0 === "4|0|90|4", r);
  esperar("   «Devolver al Taller» arma la caja desde el almacén, con su nota", r.ok && caja === "OK|Devolución:|en_transito", r);
  esperar("   y la caja pasa la puerta de vuelta al Taller", r.ok && puerta === "SIN_ERROR", r);
  esperar("   dice qué deshace: 2 de la caja pedida, nada a prueba, por devolución", r.ok && vueltas === "1:A:2:0:devolucion", r);
  esperar("   el diario no se mueve hasta que el Taller la recibe", r.ok && antes === "-", r);
  esperar(
    "   al recibirla, el Taller deja de tener la venta (7019 contra 1699, 60) y su costo (201 contra 691, 36), y Lima ya no le debe",
    r.ok && despues === "T1699:0.00:60.00,T201:36.00:0.00,T691:0.00:36.00,T7019:60.00:0.00,L1699:60.00:0.00,L201:0.00:60.00",
    r,
  );
  esperar("   las prendas entran al stock del Taller, no a su cuarentena (Lima: 2 en el almacén)", r.ok && stocks === "2|18|0", r);
  esperar("   el estado de resultados le resta al Taller 60 de venta y 36 de costo", r.ok && er.startsWith("T:-60.00:-36.00:0.00"), r);
  esperar("   y quedan 2 por devolver", r.ok && lista1 === "2|0|90|2", r);
}

// 2. Lo a prueba primero: de 5 pedidas y 10 de más, devolver 12 libera las 10 y deshace 2 pagadas; nada se cobra.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr", 5)}
${SIN_PEDIDO("tr2", 10)}
${COMO_API}select pg_temp.en_lista(pg_temp.lista(:'lima'), :'a');
${COMO_POSTGRES}select retail.fn_margen_a_prueba_al(${HOY}) as map0, pg_temp.er(:'taller', :'lima') as er0 \\gset
${DEVOLVER("vuelta", 12)}
select pg_temp.vueltas(:'vuelta', :'tr2');
${TALLER_RECIBE("vuelta", 12)}
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select pg_temp.cobrado(:'taller');
select :'map0' || '|' || retail.fn_margen_a_prueba_al(${HOY});
select pg_temp.a_prueba(:'taller');
select ${DELTA_ER("er0")};`);
  const [lista0, vueltas, asientos, cobrado, margen, aPrueba, er] = lineas(r);
  esperar("2. con 5 pedidas y 10 de más, se pueden devolver 15, de las que 10 están a prueba (las dos cajas llegaron hoy: vencen juntas)", r.ok && lista0 === "15|10|90|15", r);
  esperar("   devolver 12: primero las 10 a prueba (la caja de más) y después 2 pagadas", r.ok && vueltas === "1:A:10:10:devolucion,2:B:2:0:devolucion", r);
  esperar(
    "   al recibir, lo a prueba solo se libera (4697 contra 1699, 300; 201 contra 2097, 180) y lo pagado deshace la venta (7019, 60; 691, 36)",
    r.ok && asientos === "T1699:0.00:360.00,T201:216.00:0.00,T2097:0.00:180.00,T4697:300.00:0.00,T691:0.00:36.00,T7019:60.00:0.00,L1699:360.00:0.00,L201:0.00:360.00",
    r,
  );
  esperar("   nada se cobra de lo a prueba (lo que salió en la caja no es una venta)", r.ok && cobrado === "-", r);
  esperar("   el margen a prueba pasa de 120 a cero", r.ok && margen === "120.00|0.00", r);
  esperar("   la 4697 y la 2097 quedan en cero", r.ok && aPrueba === "0.00|0.00", r);
  esperar("   el Taller pierde solo la venta de las 2 pagadas que volvieron (60, costo 36): conserva la de las 3 que quedan", r.ok && er.startsWith("T:-60.00:-36.00:0.00"), r);
}

// 2b. Aunque la caja a prueba sea la más vieja: vuelve primero lo a prueba, no la caja más nueva.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr", 4)}
${PEDIDO("tr2", 3)}
${DEVOLVER("vuelta", 2)}
select pg_temp.vueltas(:'vuelta', :'tr');`);
  const [vueltas] = lineas(r);
  esperar("   con 4 a prueba que llegaron antes y 3 pedidas después, devolver 2 toma las 2 de la caja a prueba", r.ok && vueltas === "1:A:2:2:devolucion", r);
}

// 3. El plazo: a los 91 días ya no; a los 90, sí.
{
  const hoyMas = (n) => `create or replace function retail.fn_hoy_lima() returns date language sql stable as $h$ select (now() at time zone 'America/Lima')::date + ${n} $h$;`;
  const r = correr(`${ESCENA}
${PEDIDO("tr", 3)}
${hoyMas(91)}
${COMO_API}select pg_temp.en_lista(pg_temp.lista(:'lima'), :'a');
${COMO_POSTGRES}${DEVOLVER("v91", 1)}
select pg_temp.e(:'r_v91'::jsonb);
${hoyMas(90)}
${COMO_API}select pg_temp.en_lista(pg_temp.lista(:'lima'), :'a');
${COMO_POSTGRES}${DEVOLVER("v90", 1)}
select pg_temp.e(:'r_v90'::jsonb);`);
  const [lista91, e91, lista90, e90] = lineas(r);
  esperar("3. a los 91 días ya no aparece", r.ok && lista91 === "-", r);
  esperar("   ni se acepta, con su frase", r.ok && e91 === "P0001|devolucion_sin_venta", r);
  esperar("   a los 90, aparece (vencen hoy)", r.ok && lista90 === "3|0|0|3", r);
  esperar("   y se acepta", r.ok && e90 === "OK", r);
}

// 4. La puerta: una caja común de Lima al Taller se frena, con su frase.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr", 2)}
${COMO_API}select pg_temp.intento($s$select retail.iniciar_traslado('$s$ || :'lima' || $s$', '$s$ || :'taller' || $s$', jsonb_build_array(jsonb_build_object('variante_id', '$s$ || :'a' || $s$', 'cantidad', 1)), now() + interval '1 day')$s$);
select pg_temp.intento($s$select retail.iniciar_traslado('$s$ || :'lima' || $s$', '$s$ || :'tru' || $s$', jsonb_build_array(jsonb_build_object('variante_id', '$s$ || :'a' || $s$', 'cantidad', 1)), now() + interval '1 day')$s$);`);
  const [alTaller, aOtra] = lineas(r);
  esperar("4. una caja común de Lima al Taller se frena al terminar la operación", r.ok && alTaller === "taller_una_sola_puerta", r);
  esperar("   y una caja a otra tienda sale como siempre", r.ok && aOtra === "SIN_ERROR", r);
}

// 5. Si la caja se anula antes de llegar, las prendas vuelven al almacén y se pueden devolver otra vez.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr", 4)}
${DEVOLVER("vuelta", 3)}
${COMO_API}select pg_temp.en_lista(pg_temp.lista(:'lima'), :'a');
select retail.anular_traslado(:'vuelta', 'Se equivocó de prenda', gen_random_uuid()) as _an \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
select ${STOCKS};
${COMO_API}select pg_temp.en_lista(pg_temp.lista(:'lima'), :'a');
${COMO_POSTGRES}${DEVOLVER("otra", 4)}
select pg_temp.e(:'r_otra'::jsonb);`);
  const [enCamino, stocks, despues, otra] = lineas(r);
  esperar("5. mientras viaja, queda 1 por devolver", r.ok && enCamino === "1|0|90|1", r);
  esperar("   si se anula, las 3 vuelven al almacén", r.ok && stocks === "4|16|0", r);
  esperar("   y se pueden devolver otra vez, las 4", r.ok && despues === "4|0|90|4" && otra === "OK", r);
}

// 6. Llega con menos: de 10 a prueba llegan 8; se liberan 8 y las 2 que no llegaron se cobran ese día.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr", 10)}
${DEVOLVER("vuelta", 10)}
${TALLER_RECIBE("vuelta", 8)}
${COMO_API}select lineas_recibidas as _l from retail.cerrar_traslado_con_diferencia(:'vuelta', 'Llegaron 8') \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
select :'confirmado_vuelta';
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select pg_temp.cobrado(:'taller');
select pg_temp.a_prueba(:'taller');
select retail.fn_margen_a_prueba_al(${HOY});`);
  const [estado, asientos, cobrado, aPrueba, margen] = lineas(r);
  esperar("6. el Taller cuenta 8 de 10: queda con diferencia y se cierra", r.ok && estado === "recibido_con_diferencia", r);
  esperar(
    "   las 8 que llegaron se liberan (4697 contra 1699, 240; 201 contra 2097, 144)",
    r.ok && asientos === "T1699:0.00:240.00,T201:144.00:0.00,T2097:0.00:144.00,T4697:240.00:0.00,L1699:240.00:0.00,L201:0.00:240.00",
    r,
  );
  esperar("   las 2 que no llegaron las perdió la tienda: el Taller las cobra ese día (60, costo 36)", r.ok && cobrado === "2097:0.00:36.00,4697:60.00:0.00,691:36.00:0.00,7019:0.00:60.00", r);
  esperar("   la 4697 y la 2097 quedan en cero, y el margen a prueba también", r.ok && aPrueba === "0.00|0.00" && margen === "0.00", r);
}

// 7. El mismo intento, otra sede, más de lo que se puede y algo que no llegó del Taller.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr", 2)}
select gen_random_uuid() as tk \\gset
${DEVOLVER("v1", 1, ":'tk'")}
${DEVOLVER("v2", 1, ":'tk'")}
select (:'r_v1'::jsonb ->> 'traslado_id') = (:'r_v2'::jsonb ->> 'traslado_id'), :'r_v2'::jsonb ->> 'ya_registrada';
${DEVOLVER("v3", 1, ":'tk'", "'otra nota'")}
select pg_temp.e(:'r_v3'::jsonb);
${DEVOLVER("v4", 5)}
select pg_temp.e(:'r_v4'::jsonb), :'r_v4'::jsonb ->> 'msg';
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Devolucion B', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1 returning id as prod_b \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_b', 'ZZ-DV-B', 90, 10, true) returning id as b \\gset
${COMO_API}select pg_temp.e(pg_temp.devuelve(:'lima', jsonb_build_array(jsonb_build_object('variante_id', :'b', 'cantidad', 1)), null, gen_random_uuid()));
${COMO_POSTGRES}${sesion(MICAELA)}${COMO_API}select pg_temp.e(pg_temp.devuelve(:'lima', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 1)), null, gen_random_uuid()));
select pg_temp.e(pg_temp.lista(:'lima'));`);
  const [mismo, token, deMas, noVino, otraSede, otraLista] = lineas(r);
  esperar("7. el mismo intento dos veces responde la misma caja, sin otra", r.ok && mismo === "t|true", r);
  esperar("   el mismo token con otra nota se rechaza", r.ok && token.startsWith("P0001|") && token !== "P0001|", r);
  esperar("   más de lo que se puede, con su frase y su número", r.ok && deMas === "P0001|devolucion_no_alcanza|De Zz Devolucion A se pueden devolver 1, no 5.", r);
  esperar("   algo que no llegó del Taller, con su frase", r.ok && noVino === "P0001|devolucion_sin_venta", r);
  esperar("   otra sede: ni devuelve ni ve la lista (42501)", r.ok && otraSede === "42501|devolucion_sin_tienda" && otraLista === "42501|devolucion_sin_tienda", r);
}

// 8. La red: lo pagado no vuelve mientras queda algo a prueba; lo a prueba de cada fila lo pone la red.
{
  const r = correr(`${ESCENA}
${PEDIDO("tr", 5)}
${SIN_PEDIDO("tr2", 10)}
${COMO_API}select retail.iniciar_traslado(:'lima', :'taller', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 4)), now() + interval '1 day') as caja \\gset
${COMO_POSTGRES}select id as linea from retail.transferencia_items where transferencia_id = :'caja' \\gset
select (pg_temp.entradas(:'tr'))[1] as ent_pedida, (pg_temp.entradas(:'tr2'))[1] as ent_prueba \\gset
select pg_temp.intento($s$insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad, motivo) values ('$s$ || :'linea' || $s$', 1, '$s$ || :'ent_pedida' || $s$', 2, 'devolucion')$s$);
insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad, a_prueba, motivo) values (:'linea', 1, :'ent_prueba', 4, 0, 'devolucion');
select pg_temp.vueltas(:'caja', :'tr2');`);
  const [pagadaPrimero, filas] = lineas(r);
  esperar("8. una fila a mano que deshace lo pagado mientras quedan 10 a prueba se rechaza", r.ok && pagadaPrimero === "vuelta_a_prueba_primero", r);
  esperar("   y en la que deshace lo a prueba, cuánto era a prueba lo pone la red (4, no el 0 escrito)", r.ok && filas === "1:A:4:4:devolucion", r);
}

// 9. La falla también toma primero lo a prueba: una dañada que llegó a prueba vuelve y solo se libera.
{
  const r = correr(`${ESCENA}
${SIN_PEDIDO("tr", 4, "piso_venta")}
${COMO_API}select (retail.reportar_danada(:'lima', :'a', 1, 'piso', 'Costura abierta en la manga', gen_random_uuid(), 'descosido') ->> 'id') as pd \\gset
select (retail.devolver_danada_al_taller(:'pd', null, gen_random_uuid()) ->> 'traslado_id') as vuelta \\gset
${COMO_POSTGRES}select pg_temp.tic() as _t \\gset
select pg_temp.vueltas(:'vuelta', :'tr');
${TALLER_RECIBE("vuelta", 1)}
select pg_temp.asientos(pg_temp.entradas(:'vuelta'), :'taller', 'vuelta_al_taller');
select pg_temp.cobrado(:'taller');`);
  const [vueltas, asientos, cobrado] = lineas(r);
  esperar("9. la falla de una prenda que llegó a prueba deshace esa caja, a prueba, por falla", r.ok && vueltas === "1:A:1:1:falla", r);
  esperar(
    "   al recibirla solo se libera (4697 contra 1699, 30; 201 contra 2097, 18)",
    r.ok && asientos === "T1699:0.00:30.00,T201:18.00:0.00,T2097:0.00:18.00,T4697:30.00:0.00,L1699:30.00:0.00,L201:0.00:30.00",
    r,
  );
  esperar("   y nada se cobra", r.ok && cobrado === "-", r);
}

// 10. Nadie llama por fuera las funciones de adentro; la migración se pega dos veces y vuelve encima al pegar otra vez la 7b-2.
{
  const r = correr(`set client_min_messages = warning;
begin;
select concat_ws(',',
  has_function_privilege('authenticated', 'retail.fn_vueltas_partes(timestamptz)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_vuelta_disponible(uuid, uuid, uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_vuelta_reparto_desde(uuid, uuid, integer, timestamptz)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_a_prueba_cobrado_de(timestamptz, uuid, uuid, uuid)', 'execute'),
  has_function_privilege('anon', 'retail.devolver_al_taller(uuid, jsonb, timestamptz, text, uuid)', 'execute'),
  has_function_privilege('anon', 'retail.fn_por_devolver_al_taller(uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.devolver_al_taller(uuid, jsonb, timestamptz, text, uuid)', 'execute'));
select ${HUELLA} as huella0 \\gset
\\o /dev/null
${REHACER_DEVOLUCION}
${REHACER_DEVOLUCION}
\\o
select ${HUELLA} = :'huella0';
\\o /dev/null
${REHACER_COBRADO}
\\o
select ${HUELLA} = :'huella0';`);
  const [permisos, dosVeces, conLa7b2] = lineas(r);
  esperar("10. nadie llama por fuera las de adentro; las de la pantalla, solo con sesión", r.ok && permisos === "f,f,f,f,f,f,t", r);
  esperar("    la migración se pega dos veces: las mismas funciones", r.ok && dosVeces === "t", r);
  esperar("    volver a pegar la 7b-2 la vuelve a poner encima: las mismas funciones", r.ok && conLa7b2 === "t", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
