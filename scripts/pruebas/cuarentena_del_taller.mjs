#!/usr/bin/env node
/**
 * Prueba de ADR-0734, parte 3d (actividad 3 de la opción A de ADR-0733) — La cuarentena del Taller
 * (`20261207171000_cuarentena_del_taller.sql`).
 *
 * EL PROBLEMA. Desde la 3c una prenda con falla vuelve de la tienda al Taller, pero entraba a su stock como cualquier prenda terminada: la
 * próxima caja podía llevarla otra vez a una tienda sin que nadie la arreglara, y si no tenía arreglo no había dónde decirlo (Felipe
 * 2026-12-05, «Cuarentena del Taller»: no sale hasta que alguien diga «Se arregló» o la dé de baja).
 *
 * QUÉ CUBRE
 *   1. la falla entra a la cuarentena del Taller (que nace con ella), una fila por prenda, y la regla de la cuarentena la acepta; la lista de
 *      Producción la muestra con su tienda, su caja, lo que dijo la tienda y lo que le costó al Taller;
 *   2. no sale sin su desenlace: ni en una caja, ni con un movimiento suelto, ni con uno interno, ni vendida o ajustada; tampoco entra nada
 *      que no sea una falla; el estante y la lista siguen diciendo lo mismo;
 *   3. «Se arregló»: vuelve a su stock a su mismo costo, firma quien lo hizo, sale de la lista y ya se puede mandar;
 *   4. «Dar de baja»: pérdida de prenda dañada a lo que le cuesta al Taller (18), la misma cifra que decía la lista; anota a dónde va (a
 *      remate, con su nota), en la fila, en el movimiento y en la actividad; el diario y el balance lo explican; el mismo intento con otro
 *      destino se rechaza;
 *   5. el mismo intento dos veces responde lo mismo, y la marca del intento se lee con la prenda ya tomada (el mismo intento que llega
 *      mientras el primero guarda espera y recibe lo hecho); el token con otra nota se rechaza; otra vez la misma prenda, «ya se resolvió»;
 *      y los datos que faltan: una baja sin destino o con otro, un arreglo con destino, una donación o una destrucción sin su nota;
 *   6. la fila no se toca: nace solo con la entrada de una falla y sin pasarse de las prendas, no se borra, no cambia, se resuelve una vez y
 *      con el movimiento que la saca; y, aunque alguien se salte la función, la tabla no guarda una baja sin destino, un destino sin baja,
 *      otro destino ni una donación sin su nota;
 *   7. lo contado de más no es falla (entra al stock), y lo recibido con diferencia entra a la cuarentena por lo que llegó;
 *   8. permisos: sin Producción, 42501 (también la lista); con Producción pero en Trujillo, 42501 y la lista vacía; sin responsable, 42501;
 *      quien ve la lista ve lo que le costó al Taller, como ve los costos de la orden;
 *   9. nadie llama por fuera las funciones de adentro; la tabla solo la leen las funciones; la migración se pega dos veces;
 *  10. lo que no toca la cuarentena del Taller no deja su regla pendiente;
 *  11. la baja se frena si la pérdida cambió desde que la confirmación la mostró (decisión 44): dice la cifra nueva, no mueve nada y no
 *      gasta la marca; con la nueva pasa, y lo que pierde el Taller es lo que se confirmó. `pg_temp.resuelve` manda, como la pantalla, la
 *      pérdida que la lista mostró; con un parámetro más, la que se le diga.
 *
 * CÓMO. Como `falla_vuelve_al_taller.mjs`: cada bloque en su transacción con ROLLBACK, con una prenda nueva cosida en el Taller (20 a S/ 18,
 * precio 30) que viaja a Lima y vuelve por falla. Las cajas, Dañadas, «Devolver al Taller» y la cuarentena van con las funciones de la web como
 * la API (`set local role authenticated`), con la sesión de Felipe (líder) o la de Micaela (permisos). La regla de la cuarentena se revisa al
 * terminar la operación, y un bloque que termina en ROLLBACK nunca termina: `pg_temp.intento` y `pg_temp.revisar` la adelantan con
 * `set constraints … immediate`. Que dos personas no resuelvan la misma prenda a la vez se mide con dos conexiones reales y commit, en una base
 * desechable: ADR-0734, «Cómo se verifica la 3d».
 *
 * USO
 *   pnpm pruebas:cuarentena-del-taller
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: opera y ve todas las sedes
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora de Trujillo
const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
const SIN_CANDADO = (sql) => sql.replace(/^set lock_timeout.*$/m, "").replace(/^reset lock_timeout;$/m, "");
const MIGRACION = SIN_CANDADO(
  readFileSync(fileURLToPath(new URL("../../supabase/migrations/20261207171000_cuarentena_del_taller.sql", import.meta.url)), "utf8"),
);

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
  select coalesce(array_agg(m.id order by m.created_at, m.id), '{}') from retail.movimientos m
    join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
   where tr.transferencia_id = p_tr and m.tipo = 'entrada'
$f$;
-- El estante del Taller para una prenda: «fuera de la cuarentena|en la cuarentena|filas por resolver».
create function pg_temp.estante(p_var uuid, p_taller uuid) returns text language sql as $f$
  select concat_ws('|',
    coalesce((select sum(s.cantidad) from retail.stock s left join retail.sububicaciones sb on sb.id = s.sububicacion_id
               where s.variante_id = p_var and s.ubicacion_id = p_taller and sb.tipo is distinct from 'cuarentena'), 0),
    coalesce((select sum(s.cantidad) from retail.stock s join retail.sububicaciones sb on sb.id = s.sububicacion_id
               where s.variante_id = p_var and s.ubicacion_id = p_taller and sb.tipo = 'cuarentena'), 0),
    (select count(*) from retail.fallas_del_taller f join retail.movimientos m on m.id = f.movimiento_entrada_id
      where m.variante_id = p_var and m.ubicacion_id = p_taller and f.estado = 'en_cuarentena'))
$f$;
-- El estado de resultados de hoy en las columnas que importan: el Taller (T), Lima (L), «Venta interna» y CAYLA → [ventas, costo, mermas].
create function pg_temp.er(p_taller uuid, p_lima uuid) returns jsonb language sql as $f$
  select coalesce(jsonb_object_agg(x.clave, jsonb_build_array(x.ventas_netas, x.costo_ventas, x.mermas)), '{}') from (
    select case when e.ubicacion_id = p_taller then 'T' when e.ubicacion_id = p_lima then 'L' else e.unidad end as clave,
           e.ventas_netas, e.costo_ventas, e.mermas
      from retail.fn_estado_resultados(${HOY}, ${HOY}, null) e
     where e.ubicacion_id in (p_taller, p_lima) or e.unidad in ('venta_interna', 'consolidado')) x
$f$;
-- Lo que se movió entre dos fotos del estado de resultados, solo las columnas que cambiaron: «T:0.00:0.00:18.00|…».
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
-- La mercadería en el balance (como la conciliación de la 201): lo que dice el diario, lo que vale el stock con lo que viaja, y las causas.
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
-- «Devolver al Taller», «Se arregló» o «Dar de baja» y la lista, como los llama la pantalla: la respuesta, o {error, hint, msg}.
create function pg_temp.vuelve(p_id uuid, p_nota text, p_token uuid) returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.devolver_danada_al_taller(p_id, p_nota, p_token);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.vuelve(uuid, text, uuid) to authenticated;
-- La pérdida que la confirmación muestra (decisión 44): el costo de la prenda en su Taller, como lo dice la lista. Se lee como la base
-- (security definer) y no de la lista: una prenda ya resuelta sale de la lista, y la pantalla repite el pedido con la cifra que tenía.
create function pg_temp.costo_de(p_id uuid) returns numeric language sql security definer as $f$
  select retail.fn_costo_en(m.variante_id, m.ubicacion_id)
    from retail.fallas_del_taller f join retail.movimientos m on m.id = f.movimiento_entrada_id
   where f.id = p_id
$f$;
grant execute on function pg_temp.costo_de(uuid) to authenticated;
-- Con la cifra vista que se le pase: para mandar otra que la de ahora.
create function pg_temp.resuelve(p_id uuid, p_desenlace text, p_destino text, p_nota text, p_costo_visto numeric, p_token uuid)
returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.resolver_falla_del_taller(p_id, p_desenlace, p_destino, p_nota, p_costo_visto, p_token);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.resuelve(uuid, text, text, text, numeric, uuid) to authenticated;
-- Como la pantalla: la baja manda la pérdida que la lista mostró; el arreglo, ninguna.
create function pg_temp.resuelve(p_id uuid, p_desenlace text, p_destino text, p_nota text, p_token uuid) returns jsonb language sql as $f$
  select pg_temp.resuelve(p_id, p_desenlace, p_destino, p_nota, case when p_desenlace = 'de_baja' then pg_temp.costo_de(p_id) end, p_token)
$f$;
grant execute on function pg_temp.resuelve(uuid, text, text, text, uuid) to authenticated;
create function pg_temp.fallas() returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.fn_fallas_del_taller();
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.fallas() to authenticated;
-- «OK» si respondió, o «sqlstate|hint|mensaje» si se rechazó.
create function pg_temp.e(p jsonb) returns text language sql as $f$
  select case when jsonb_typeof(p) = 'object' and p ? 'error' then (p ->> 'error') || '|' || coalesce(p ->> 'hint', '') || '|' || (p ->> 'msg') else 'OK' end;
$f$;
grant execute on function pg_temp.e(jsonb) to authenticated;
-- «SIN_ERROR», o «hint|mensaje» de una sentencia que se rechazó, revisando en el acto lo que la cuarentena del Taller revisa al terminar la
-- operación. Si se rechaza, se deshace la sentencia entera, con lo que dejó para revisar.
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_msg text; v_hint text;
begin
  execute p_sql;
  set constraints retail.movimientos_cuarentena_del_taller_solo_fallas immediate;
  set constraints retail.movimientos_cuarentena_del_taller_solo_fallas deferred;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint;
  return coalesce(v_hint, '') || '|' || v_msg;
end $f$;
grant execute on function pg_temp.intento(text) to authenticated;
-- Lo que la cuarentena del Taller revisaría si la operación terminara aquí: «SIN_ERROR» o «hint|mensaje».
create function pg_temp.revisar() returns text language sql as $f$ select pg_temp.intento('select 1') $f$;
`;

/** Una prenda nueva con su producto: `prenda("a", 150, 0)` deja :prod_a y :a. */
const prenda = (clave, precio, costo) => `insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Cuarentena ${clave.toUpperCase()}', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_${clave} \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_${clave}', 'ZZ-CT-${clave.toUpperCase()}', ${precio}, ${costo}, true)
  returning id as ${clave} \\gset`;

/** El Taller, Lima y Trujillo con piso, almacén y cuarentena; la prenda A (precio de venta 150), su orden de 20 cosida a S/ 18 y su precio: 30.
 * `antes`: lo que pasa con A antes de coserla. */
const escena = (antes = "") => `
set client_min_messages = warning;
begin;
${AYUDAS}
${SESION}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select p.id as felipe_p from public.personas p where p.auth_user_id = '${FELIPE}' \\gset
-- Autocuración: este Postgres puede no separar piso, almacén y cuarentena en las tiendas.
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select u.id, x.nombre, x.tipo
    from retail.ubicaciones u
    cross join (values ('Piso de venta', 'piso_venta'), ('Almacén de tienda', 'almacen_tienda'), ('Cuarentena', 'cuarentena')) x (nombre, tipo)
   where u.id in (:'lima', :'tru')
     and not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = u.id and s.tipo = x.tipo);
${prenda("a", 150, 0)}
${antes}
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_a', 'terminada', 20, 20, 360, now() - interval '1 day') returning id as ord_a \\gset
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset
${COMO_API}select retail.fijar_precio_taller(:'ord_a', 30) as _p \\gset
${COMO_POSTGRES}`;
const ESCENA = escena();

/** Una caja de :n de A del Taller a :destino, al precio del Taller, que queda en :nombre sin recibir. */
const ENVIAR = (nombre, destino, n) => `${COMO_API}select retail.iniciar_traslado(:'taller', :'${destino}',
  jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', ${n})), now() + interval '1 day') as ${nombre} \\gset
${COMO_POSTGRES}`;
/** La sede de destino cuenta :n de A en :tr y confirma (`destino`: el piso; sin él, donde entra un traslado). */
const RECIBIR = (tr, n, destino = null) => `${COMO_API}select retail.registrar_recepcion_traslado(:'${tr}', :'a', ${n}) as _r \\gset
select resultado as confirmado from retail.confirmar_traslado(:'${tr}'${destino ? `, '${destino}'` : ""}) \\gset
${COMO_POSTGRES}`;
/**
 * Una caja de 4 de A a Lima, recibida en el piso; :falla de ellas se reportan dañadas («Costura abierta en la manga») y vuelven al Taller en
 * :vuelta, que el Taller cuenta (`cuenta`, por defecto las que vienen). Deja :cuar, la cuarentena del Taller, y :f1, la primera fila.
 */
const FALLA = (falla, cuenta = falla) => `${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
${COMO_API}select (retail.reportar_danada(:'lima', :'a', ${falla}, 'piso', 'Costura abierta en la manga', gen_random_uuid(), 'descosido') ->> 'id') as pd \\gset
select (pg_temp.vuelve(:'pd', null, gen_random_uuid()) ->> 'traslado_id') as vuelta \\gset
${COMO_POSTGRES}${RECIBIR("vuelta", cuenta)}
select coalesce((select s.id::text from retail.sububicaciones s where s.ubicacion_id = :'taller' and s.tipo = 'cuarentena'), 'sin cuarentena') as cuar \\gset
select coalesce((select f.id::text from retail.fallas_del_taller f join retail.movimientos m on m.id = f.movimiento_entrada_id
                  where m.variante_id = :'a' order by f.unidad limit 1), 'sin fila') as f1 \\gset
`;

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
const REGLA = "cuarentena_del_taller_solo_fallas|La cuarentena del Taller es solo para las prendas que vuelven de una tienda con una falla: entran en su caja y salen desde Producción, arregladas o dadas de baja.";

console.log("La cuarentena del Taller (ADR-0734, 3d)\n");

// 1. La falla entra a la cuarentena del Taller, que nace con ella, con una fila por prenda; la lista de Producción la muestra.
{
  const r = correr(`${ESCENA}
select count(*) as antes from retail.sububicaciones s where s.ubicacion_id = :'taller' and s.tipo = 'cuarentena' \\gset
${FALLA(2)}
${COMO_API}select pg_temp.fallas() as lista \\gset
${COMO_POSTGRES}select concat_ws('|', :'antes', (select string_agg(s.nombre, ',') from retail.sububicaciones s where s.ubicacion_id = :'taller' and s.tipo = 'cuarentena'));
select pg_temp.estante(:'a', :'taller');
select concat_ws('|', m.cantidad, m.sububicacion_id = :'cuar',
                 (select string_agg(f.unidad || ':' || f.estado, ',' order by f.unidad) from retail.fallas_del_taller f where f.movimiento_entrada_id = m.id))
  from retail.movimientos m where m.id = (pg_temp.entradas(:'vuelta'))[1];
select pg_temp.revisar();
select concat_ws('|', jsonb_array_length(l.lista),
                 (l.lista -> 0 ->> 'referencia') = (select p.referencia from retail.productos p where p.id = :'prod_a'), l.lista -> 0 ->> 'tienda',
                 (l.lista -> 0 ->> 'numero')::integer = (select t.numero from retail.transferencias t where t.id = :'vuelta'),
                 l.lista -> 0 ->> 'que_tiene', l.lista -> 0 ->> 'tipo_dano',
                 (l.lista -> 0 ->> 'taller') = (select u.nombre from retail.ubicaciones u where u.id = :'taller'),
                 l.lista -> 0 -> 'fotos', (l.lista -> 0 ->> 'llego_en') is not null, l.lista -> 0 ->> 'id' = :'f1',
                 (l.lista -> 0 ->> 'unidad') || ' de ' || (l.lista -> 0 ->> 'de'), (l.lista -> 1 ->> 'unidad') || ' de ' || (l.lista -> 1 ->> 'de'))
  from (select jsonb_agg(y order by i) as lista from jsonb_array_elements(:'lista'::jsonb) with ordinality t (y, i)
         where y ->> 'variante_id' = :'a') l;
select coalesce((select round((y ->> 'costo')::numeric, 2)::text from jsonb_array_elements(:'lista'::jsonb) y where y ->> 'id' = :'f1'), 'sin costo');`);
  const [cuarentena, estante, entrada, revision, lista, costo] = lineas(r);
  esperar("1. el Taller no tenía cuarentena y nace con la primera falla, llamada «Cuarentena»", r.ok && cuarentena === "0|Cuarentena", r);
  esperar("   las 2 prendas con falla entran a la cuarentena y no al stock (16 fuera, 2 dentro), con sus 2 filas por resolver", r.ok && estante === "16|2|2", r);
  esperar("   la entrada de la caja es la de la cuarentena, y lleva una fila por prenda: 1 y 2, en cuarentena", r.ok && entrada === "2|t|1:en_cuarentena,2:en_cuarentena", r);
  esperar("   la regla de la cuarentena la acepta: es la entrada de una falla, con sus filas", r.ok && revision === "SIN_ERROR", r);
  esperar(
    "   la lista de Producción muestra las 2, con la prenda, la tienda que la devolvió, el número de la caja, lo que dijo la tienda y el Taller",
    r.ok && lista === "2|t|Tienda Lima|t|Costura abierta en la manga|descosido|t|[]|t|t|1 de 2|2 de 2",
    r,
  );
  esperar("   y lo que la prenda le costó al Taller: 18, lo que perdería si la da de baja (Felipe 2026-12-07)", r.ok && costo === "18.00", r);
}

// 2. No sale sin su desenlace, y no entra nada que no sea una falla: ni caja, ni movimiento suelto, ni interno, ni venta, ni ajuste.
{
  const r = correr(`${ESCENA}
${FALLA(1)}
${COMO_API}select concat_ws(' / ',
  pg_temp.intento(format($q$select retail.iniciar_traslado(%L, %L, jsonb_build_array(jsonb_build_object('variante_id', %L, 'cantidad', 17)), now() + interval '1 day')$q$, :'taller', :'lima', :'a')) <> 'SIN_ERROR',
  pg_temp.intento(format($q$select retail.registrar_movimiento(%L, %L, 'salida', 1, 'cuarentena_se_boto', null, %L)$q$, :'a', :'taller', :'cuar')),
  pg_temp.intento(format($q$select retail.registrar_movimiento(%L, %L, 'entrada', 1, 'Encontré una', null, %L)$q$, :'a', :'taller', :'cuar')),
  pg_temp.intento(format($q$select retail.registrar_movimiento(%L, %L, 'ajuste', -1, 'Merma', null, %L)$q$, :'a', :'taller', :'cuar'))) as api \\gset
${COMO_POSTGRES}select concat_ws(' / ',
  pg_temp.intento(format($q$select retail.mover_interno(%L, %L, 1, %L, null, null, null)$q$, :'taller', :'a', :'cuar')),
  pg_temp.intento(format($q$select retail.mover_interno(%L, %L, 1, null, %L, null, null)$q$, :'taller', :'a', :'cuar')),
  pg_temp.intento(format($q$insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
                            values (%L, %L, %L, 'salida', 1, 'traslado_salida')$q$, :'a', :'taller', :'cuar')),
  split_part(pg_temp.intento(format($q$insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
                            values (%L, %L, %L, 'salida', 1, 'venta')$q$, :'a', :'taller', :'cuar')), ':', 1)) as postgres \\gset
select :'api';
select :'postgres';
select pg_temp.estante(:'a', :'taller');
select pg_temp.revisar();
${COMO_API}select pg_temp.intento(format($q$select retail.iniciar_traslado(%L, %L, jsonb_build_array(jsonb_build_object('variante_id', %L, 'cantidad', 16)), now() + interval '1 day')$q$, :'taller', :'lima', :'a'));`);
  const [api, postgres, estante, revision, dieciseis] = lineas(r);
  esperar(
    "2. una caja de 17 no se arma (hay 16 fuera); un movimiento suelto no saca la falla ni mete otra cosa a la cuarentena; un ajuste, tampoco",
    r.ok &&
      api ===
        [
          "t",
          REGLA,
          REGLA,
          "cuarentena_no_se_ajusta|La cuarentena no se ajusta a mano: si la prenda está dañada, repórtala desde Existencias; si ya se decidió qué hacer con ella, resuélvela en Dañadas. Un ajuste aquí dejaría el stock y la lista de Dañadas diciendo cosas distintas.",
        ].join(" / "),
    r,
  );
  esperar(
    "   un movimiento interno no la saca ni mete otra; una caja directa desde la cuarentena, tampoco; venderla, tampoco",
    r.ok && postgres === [REGLA, REGLA, REGLA, "|Esa prenda está en Cuarentena"].join(" / "),
    r,
  );
  esperar("   el estante y la lista siguen diciendo lo mismo: 16 fuera, 1 dentro, 1 por resolver; y nada quedó para revisar", r.ok && estante === "16|1|1" && revision === "SIN_ERROR", r);
  esperar("   las 16 de afuera sí viajan", r.ok && dieciseis === "SIN_ERROR", r);
}

// 3. «Se arregló»: vuelve a su stock a su mismo costo, firma quien lo hizo, sale de la lista y ya se puede mandar.
{
  const r = correr(`${ESCENA}
${FALLA(1)}
select pg_temp.costos(:'a', :'taller') as costo0 \\gset
${COMO_API}select pg_temp.resuelve(:'f1', 'se_arreglo', null, '  Se recosió la manga  ', gen_random_uuid()) as r \\gset
select pg_temp.fallas() as lista \\gset
${COMO_POSTGRES}select concat_ws('|', pg_temp.e(:'r'::jsonb), :'r'::jsonb ->> 'ya_registrada', :'r'::jsonb ->> 'estado');
select pg_temp.estante(:'a', :'taller');
select concat_ws('|', f.estado, f.resuelto_por = :'felipe_p', f.nota, f.movimiento_salida_id::text = :'r'::jsonb ->> 'movimiento_id', f.resuelto_en is not null,
                 coalesce(f.destino, 'sin destino'))
  from retail.fallas_del_taller f where f.id = :'f1';
select concat_ws('|', m.tipo, m.motivo, m.sububicacion_id = :'cuar', m.sububicacion_destino_id is null, m.cantidad, m.nota, m.usuario_id = :'felipe_p')
  from retail.movimientos m where m.id = (:'r'::jsonb ->> 'movimiento_id')::uuid;
select pg_temp.revisar();
select pg_temp.costos(:'a', :'taller') = :'costo0';
select (select count(*) from jsonb_array_elements(:'lista'::jsonb) y where y ->> 'id' = :'f1');
${COMO_API}select pg_temp.intento(format($q$select retail.iniciar_traslado(%L, %L, jsonb_build_array(jsonb_build_object('variante_id', %L, 'cantidad', 17)), now() + interval '1 day')$q$, :'taller', :'lima', :'a'));`);
  const [respuesta, estante, fila, mov, revision, costo, enLista, diecisiete] = lineas(r);
  esperar("3. «Se arregló» responde lo hecho", r.ok && respuesta === "OK|false|se_arreglo", r);
  esperar("   la prenda vuelve al stock del Taller: 17 fuera, 0 dentro, 0 por resolver", r.ok && estante === "17|0|0", r);
  esperar("   la fila queda «se arregló», firmada por Felipe, con la nota limpia y su movimiento, y sin destino", r.ok && fila === "se_arreglo|t|Se recosió la manga|t|t|sin destino", r);
  esperar(
    "   el movimiento es interno, de la cuarentena a donde entra lo que llega al Taller, de 1, con la nota y quien lo hizo",
    r.ok && mov === "traslado|movimiento_interno|t|t|1|Se arregló en el Taller: Se recosió la manga|t",
    r,
  );
  esperar("   la regla de la cuarentena lo acepta: es el desenlace de su fila", r.ok && revision === "SIN_ERROR", r);
  esperar("   su costo no cambia (arreglarla es trabajo del mes del Taller)", r.ok && costo === "t", r);
  esperar("   sale de la lista, y ya puede viajar en una caja de 17", r.ok && enLista === "0" && diecisiete === "SIN_ERROR", r);
}

// 4. «Dar de baja»: pérdida de prenda dañada a lo que le cuesta al Taller (18), la misma cifra que decía la lista; anota a dónde va; el diario
//    y el balance lo explican; queda en la actividad; el mismo intento con otro destino se rechaza.
{
  const r = correr(`${ESCENA}
${FALLA(1)}
select pg_temp.er(:'taller', :'lima') as er0, pg_temp.bal() as bal0, gen_random_uuid() as t1 \\gset
${COMO_API}select coalesce((select round((y ->> 'costo')::numeric, 2)::text from jsonb_array_elements(pg_temp.fallas()) y where y ->> 'id' = :'f1'),
                'sin costo') as costo_lista \\gset
select pg_temp.resuelve(:'f1', 'de_baja', ' Remate ', '  feria del sábado  ', :'t1') as r \\gset
${COMO_POSTGRES}select concat_ws('|', pg_temp.e(:'r'::jsonb), :'r'::jsonb ->> 'estado', :'r'::jsonb ->> 'destino');
select pg_temp.estante(:'a', :'taller');
select concat_ws('|', m.tipo, m.motivo, m.sububicacion_id = :'cuar', m.cantidad, m.nota, m.usuario_id = :'felipe_p', retail.fn_perdida_razon(m.tipo, m.motivo, m.cantidad))
  from retail.movimientos m where m.id = (:'r'::jsonb ->> 'movimiento_id')::uuid;
select pg_temp.revisar();
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima'));
select pg_temp.delta_bal(:'bal0'::jsonb, pg_temp.bal());
select string_agg(concat_ws(':', a.modulo, a.accion, a.persona_id = :'felipe_p', a.ubicacion_id = :'taller', a.tabla,
                            a.descripcion = 'dio de baja en el Taller una prenda con falla, a remate: '
                                            || (select p.referencia from retail.productos p where p.id = :'prod_a'),
                            a.detalle ->> 'destino'), ',')
  from retail.actividad a where a.accion = 'falla_dada_de_baja' and a.registro_id = :'f1';
select :'costo_lista';
select concat_ws('|', f.estado, f.destino, f.nota) from retail.fallas_del_taller f where f.id = :'f1';
${COMO_API}select concat_ws(' / ', pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'kilo', 'feria del sábado', :'t1')),
                 (select (x ->> 'ya_registrada') || '|' || (x ->> 'destino')
                    from (select pg_temp.resuelve(:'f1', 'de_baja', 'remate', 'feria del sábado', :'t1') as x) y)) as repetidos \\gset
${COMO_POSTGRES}select :'repetidos';`);
  const [respuesta, estante, mov, revision, er, bal, actividad, costoLista, fila, repetidos] = lineas(r);
  esperar("4. «Dar de baja» responde lo hecho, con su destino limpio", r.ok && respuesta === "OK|de_baja|remate", r);
  esperar("   la prenda sale de la cuarentena y no vuelve al stock: 16 fuera, 0 dentro, 0 por resolver", r.ok && estante === "16|0|0", r);
  esperar(
    "   sale como prenda dañada que se botó (cuarentena_se_boto), de 1, con su destino, su nota y quien lo hizo: Pérdidas la cuenta como dañada",
    r.ok && mov === "salida|cuarentena_se_boto|t|1|Falla sin arreglo: se dio de baja en el Taller, a remate (feria del sábado)|t|danada",
    r,
  );
  esperar("   la fila dice a dónde fue y la nota limpia (decisión 43)", r.ok && fila === "de_baja|remate|feria del sábado", r);
  esperar(
    "   el mismo intento con otro destino se rechaza; el mismo, igual, responde lo hecho y su destino",
    r.ok &&
      repetidos ===
        "P0001|token_reusado|Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar. / true|remate",
    r,
  );
  esperar("   la regla de la cuarentena lo acepta: es el desenlace de su fila", r.ok && revision === "SIN_ERROR", r);
  esperar("   estado de resultados: el Taller pierde 18, lo que le costó, y CAYLA lo mismo", r.ok && er === "T:0.00:0.00:18.00|consolidado:0.00:0.00:18.00", r);
  esperar(
    "   lo que la lista decía que perdía es lo que pierde: la confirmación no promete otra cifra",
    r.ok && costoLista === er.split("|")[0].split(":")[3],
    r,
  );
  esperar("   el balance lo explica: la 201 y el stock bajan 18, nada sin explicar", r.ok && bal === "-18.00|-18.00|0.00|0.00", r);
  esperar(
    "   queda en la actividad de Producción, en el Taller, con quién la dio de baja, a dónde fue y qué prenda era, sin montos",
    r.ok && actividad === "produccion:falla_dada_de_baja:t:t:fallas_del_taller:t:remate",
    r,
  );
}

// 5. El mismo intento dos veces, el token con otra nota, otra vez la misma prenda, y los datos que faltan.
{
  const r = correr(`${ESCENA}
${FALLA(1)}
select gen_random_uuid() as t1 \\gset
${COMO_API}select pg_temp.resuelve(:'f1', 'se_arreglo', null, 'Recosida', :'t1') as r1 \\gset
select pg_temp.resuelve(:'f1', 'se_arreglo', null, 'Recosida', :'t1') as r2 \\gset
select concat_ws(' / ',
  pg_temp.e(pg_temp.resuelve(:'f1', 'se_arreglo', null, 'Otra nota', :'t1')),
  pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(:'f1', 'se_arreglo', null, null, null)),
  pg_temp.e(pg_temp.resuelve(:'f1', 'se_vendio', null, null, gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'remate', repeat('x', 201), gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(gen_random_uuid(), 'de_baja', 'remate', null, gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', null, null, gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'regalo', null, gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(:'f1', 'se_arreglo', 'remate', null, gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'donacion', '   ', gen_random_uuid())),
  pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'destruccion', null, gen_random_uuid()))) as errores \\gset
${COMO_POSTGRES}select concat_ws('|', :'r1'::jsonb ->> 'ya_registrada', :'r2'::jsonb ->> 'ya_registrada', :'r2'::jsonb ->> 'estado',
                 (:'r1'::jsonb ->> 'movimiento_id') = (:'r2'::jsonb ->> 'movimiento_id'));
select :'errores';
select count(*) from retail.movimientos m where m.sububicacion_id = :'cuar' and m.tipo <> 'entrada';
select pg_temp.estante(:'a', :'taller');
-- La carrera de verdad necesita commit (ADR-0734, «Cómo se verifica la 3d»). Aquí se cuida el orden que la gana: la marca del intento se lee
-- DESPUÉS de tomar la fila. Leída antes, el mismo intento que llega mientras el primero guarda no ve su marca y responde «ya se resolvió».
select strpos(d, 'where x.id = p_id for update') between 1 and strpos(d, 'from retail.intentos_con_token i') - 1
   and strpos(d, 'where x.id = p_id for update') < strpos(d, 'perform retail.fn_intento_con_huella(')
  from (select pg_get_functiondef('retail.resolver_falla_del_taller(uuid, text, text, text, numeric, uuid)'::regprocedure) as d) x;`);
  const [repetido, errores, salidas, estante, orden] = lineas(r);
  esperar("5. el mismo intento dos veces responde lo mismo: la segunda, como ya registrada y con el mismo movimiento", r.ok && repetido === "false|true|se_arreglo|t", r);
  esperar(
    "   la marca del intento se lee con la prenda ya tomada: el mismo intento que llega mientras el primero guarda espera y recibe lo hecho (decisión 40)",
    r.ok && orden === "t",
    r,
  );
  esperar(
    "   el mismo token con otra nota se rechaza; otra vez la misma prenda, «ya se resolvió»; sin token, otro desenlace, nota larga, una que no existe, una baja sin destino o con otro, un arreglo con destino, una donación o una destrucción sin su nota: cada uno con su frase",
    r.ok &&
      errores ===
        [
          "P0001|token_reusado|Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar.",
          "P0001|falla_del_taller_ya_resuelta|Esta prenda ya se resolvió: se arregló.",
          "P0001|falla_del_taller_sin_token|Falta la marca de este intento. Cierra la ventana y vuelve a abrirla.",
          "P0001|falla_del_taller_desenlace|Elige si la prenda se arregló o se da de baja.",
          "P0001|falla_del_taller_nota_larga|La nota va hasta 200 letras.",
          "P0001|falla_del_taller_no_existe|Esa prenda ya no está en la lista.",
          "P0001|falla_del_taller_destino|Elige a dónde va: remate, por kilo, donación o destrucción.",
          "P0001|falla_del_taller_destino|Elige a dónde va: remate, por kilo, donación o destrucción.",
          "P0001|falla_del_taller_destino|Una prenda que se arregló vuelve al almacén del Taller: no lleva destino.",
          "P0001|falla_del_taller_destino_sin_nota|Escribe a quién se dona.",
          "P0001|falla_del_taller_destino_sin_nota|Escribe el acta o quién la vio.",
        ].join(" / "),
    r,
  );
  esperar("   y salió una sola vez de la cuarentena: 17 fuera, 0 dentro", r.ok && salidas === "1" && estante === "17|0|0", r);
}

// 6. La fila no se toca: nace solo con la entrada de una falla, no se borra, no cambia y se resuelve una vez, con el movimiento que la saca.
{
  const r = correr(`${ESCENA}
${FALLA(2)}
select (pg_temp.entradas(:'vuelta'))[1] as entrada, (pg_temp.entradas(:'tr'))[1] as entrada_lima \\gset
select f.id as f2 from retail.fallas_del_taller f where f.movimiento_entrada_id = :'entrada' and f.unidad = 2 \\gset
select concat_ws(' / ',
  pg_temp.intento(format('update retail.fallas_del_taller set unidad = 5 where id = %L', :'f1')),
  pg_temp.intento(format('delete from retail.fallas_del_taller where id = %L', :'f1')),
  pg_temp.intento(format('update retail.fallas_del_taller set estado = %L, movimiento_salida_id = %L, resuelto_por = %L, resuelto_en = now() where id = %L',
                         'se_arreglo', :'entrada', :'felipe_p', :'f1')),
  pg_temp.intento(format('insert into retail.fallas_del_taller (movimiento_entrada_id, unidad) values (%L, 1)', :'entrada_lima')),
  pg_temp.intento(format('insert into retail.fallas_del_taller (movimiento_entrada_id, unidad) values (%L, 3)', :'entrada')),
  pg_temp.intento(format('insert into retail.fallas_del_taller (movimiento_entrada_id, unidad, estado, movimiento_salida_id, resuelto_por, resuelto_en) values (%L, 2, %L, %L, %L, now())',
                         :'entrada', 'se_arreglo', :'entrada', :'felipe_p')),
  pg_temp.intento(format('insert into retail.fallas_del_taller (movimiento_entrada_id, unidad) values (%L, 1)', :'entrada'))) as antes \\gset
${COMO_API}select pg_temp.resuelve(:'f1', 'de_baja', 'kilo', null, gen_random_uuid()) as r \\gset
${COMO_POSTGRES}select concat_ws(' / ',
  pg_temp.intento(format('update retail.fallas_del_taller set nota = %L where id = %L', 'otra', :'f1')),
  pg_temp.intento(format('update retail.fallas_del_taller set estado = %L, destino = %L, movimiento_salida_id = %L, resuelto_por = %L, resuelto_en = now() where id = %L',
                         'de_baja', 'kilo', :'r'::jsonb ->> 'movimiento_id', :'felipe_p', :'f2'))) as despues \\gset
-- El destino lo cuida la tabla, no solo la función: con el disparador de la fila apagado (solo en esta prueba, que termina en ROLLBACK),
-- lo que se escriba a mano choca con sus reglas.
alter table retail.fallas_del_taller disable trigger fallas_del_taller_inmutable;
select concat_ws(' / ',
  pg_temp.intento(format('update retail.fallas_del_taller set estado = %L, movimiento_salida_id = %L, resuelto_por = %L, resuelto_en = now() where id = %L',
                         'de_baja', :'entrada', :'felipe_p', :'f2')),
  pg_temp.intento(format('update retail.fallas_del_taller set estado = %L, destino = %L, movimiento_salida_id = %L, resuelto_por = %L, resuelto_en = now() where id = %L',
                         'se_arreglo', 'remate', :'entrada', :'felipe_p', :'f2')),
  pg_temp.intento(format('update retail.fallas_del_taller set estado = %L, destino = %L, nota = %L, movimiento_salida_id = %L, resuelto_por = %L, resuelto_en = now() where id = %L',
                         'de_baja', 'regalo', 'a una vecina', :'entrada', :'felipe_p', :'f2')),
  pg_temp.intento(format('update retail.fallas_del_taller set estado = %L, destino = %L, nota = %L, movimiento_salida_id = %L, resuelto_por = %L, resuelto_en = now() where id = %L',
                         'de_baja', 'destruccion', '   ', :'entrada', :'felipe_p', :'f2'))) as sin_la_funcion \\gset
alter table retail.fallas_del_taller enable trigger fallas_del_taller_inmutable;
select :'antes';
select :'despues';
select :'sin_la_funcion';
select pg_temp.estante(:'a', :'taller');`);
  const [antes, despues, sinLaFuncion, estante] = lineas(r);
  esperar(
    "6. por resolver no cambia ni se borra; no se resuelve con un movimiento que no la saca; no nace de otra entrada, de más ni resuelta, ni dos veces",
    r.ok &&
      antes ===
        [
          "falla_del_taller_inmutable|De una prenda con falla solo se anota su desenlace.",
          "falla_del_taller_inmutable|Una prenda con falla del Taller no se borra: se resuelve.",
          "falla_del_taller_salida_no_calza|El desenlace de una prenda con falla va con el movimiento que la saca de la cuarentena del Taller.",
          "falla_del_taller_sin_entrada|Solo se anota como falla del Taller una prenda que volvió al Taller por falla.",
          "falla_del_taller_unidad|Esa caja trajo 2 prendas con falla: no hay una prenda número 3.",
          "falla_del_taller_nace_resuelta|Una falla del Taller nace en la cuarentena: se resuelve después.",
          '|duplicate key value violates unique constraint "fallas_del_taller_movimiento_entrada_id_unidad_key"',
        ].join(" / "),
    r,
  );
  esperar(
    "   resuelta no se cambia, y un movimiento no resuelve dos filas",
    r.ok &&
      despues ===
        ["falla_del_taller_inmutable|Esta prenda ya se resolvió: no se cambia.", '|duplicate key value violates unique constraint "fallas_del_taller_salida_key"'].join(" / "),
    r,
  );
  esperar(
    "   aun saltándose la función, la tabla no guarda una baja sin destino, un destino sin baja, otro destino ni una destrucción sin su nota (decisión 43)",
    r.ok &&
      sinLaFuncion ===
        [
          '|new row for relation "fallas_del_taller" violates check constraint "fallas_del_taller_baja_con_destino"',
          '|new row for relation "fallas_del_taller" violates check constraint "fallas_del_taller_baja_con_destino"',
          '|new row for relation "fallas_del_taller" violates check constraint "fallas_del_taller_destino_valido"',
          '|new row for relation "fallas_del_taller" violates check constraint "fallas_del_taller_destino_con_nota"',
        ].join(" / "),
    r,
  );
  esperar("   el estante sigue con su lista: 16 fuera, 1 dentro, 1 por resolver", r.ok && estante === "16|1|1", r);
}

// 7. Lo contado de más no es falla (entra al stock) y lo recibido con diferencia entra a la cuarentena por lo que llegó.
// Como en la 3c, Trujillo compra antes una A a 30: lo que cruza sin precio busca su costo de tienda por la hora.
{
  const r = correr(`${escena(`select pg_temp.comprar(:'a', :'tru', 1, 30) as _ct \\gset`)}
${FALLA(1, 2)}
${COMO_API}select lineas_recibidas as _l from retail.cerrar_traslado_con_diferencia(:'vuelta', 'Vino una de más') \\gset
${COMO_POSTGRES}select s.id as sobrante from retail.traslado_sobrantes s where s.transferencia_id = :'vuelta' \\gset
${COMO_API}select retail.resolver_sobrante_traslado(:'sobrante', 'salio_del_origen', 'revisamos la caja con calma') as _s \\gset
${COMO_POSTGRES}select pg_temp.estante(:'a', :'taller');
select string_agg(concat_ws(':', m.cantidad, coalesce(sb.tipo, 'stock'), (select count(*) from retail.fallas_del_taller f where f.movimiento_entrada_id = m.id)), ',' order by m.created_at, sb.tipo nulls last)
  from unnest(pg_temp.entradas(:'vuelta')) e (id) join retail.movimientos m on m.id = e.id left join retail.sububicaciones sb on sb.id = m.sububicacion_id;
select pg_temp.revisar();`);
  const [estante, entradas, revision] = lineas(r);
  esperar("7. el Taller cuenta 2 cuando volvió 1: la falla entra a la cuarentena y la de más, al stock (17 fuera, 1 dentro, 1 por resolver)", r.ok && estante === "17|1|1", r);
  esperar("   la entrada de la falla lleva su fila y la de más ninguna", r.ok && entradas === "1:cuarentena:1,1:stock:0", r);
  esperar("   la regla de la cuarentena acepta las dos", r.ok && revision === "SIN_ERROR", r);
  const r2 = correr(`${ESCENA}
${FALLA(2, 1)}
${COMO_API}select lineas_recibidas as _l from retail.cerrar_traslado_con_diferencia(:'vuelta', 'Llegó una sola') \\gset
${COMO_POSTGRES}select pg_temp.estante(:'a', :'taller');
select pg_temp.revisar();`);
  const [estante2, revision2] = lineas(r2);
  esperar("   vuelven 2 y llega 1: entra 1 a la cuarentena con su fila (16 fuera, 1 dentro, 1 por resolver)", r2.ok && estante2 === "16|1|1" && revision2 === "SIN_ERROR", r2);
}

// 8. Permisos, con una integrante que no es Admin (un Admin firma a su nombre sin elegir a nadie: `fn_actor_persona_id`):
//    sin Producción, 42501 (también la lista); con Producción pero en Trujillo, 42501 y la lista vacía; en el Taller sin responsable,
//    42501; en el Taller, de turno y con su nombre en el combo, la ve, la resuelve y firma ella. Como en producción (consultado el
//    2026-12-07): el responsable obligatorio encendido, el Taller con su sede de Dynamic y sus integrantes asignadas al Taller.
{
  const MICAELA_HABLA = `set local request.jwt.claim.sub = '${MICAELA}';
set local request.jwt.claims = '{"sub":"${MICAELA}","role":"authenticated"}';
`;
  const RESUELVE = `(select split_part(x.e, '|', 1) || '|' || split_part(x.e, '|', 2)
                     from (select pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, gen_random_uuid())) as e) x)`;
  const r = correr(`${ESCENA}
${FALLA(1)}
select p.id as micaela_p from public.personas p where p.auth_user_id = '${MICAELA}' \\gset
insert into retail.roles (nombre) values ('ZZ Prueba cuarentena ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'existencias');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'micaela_p';
insert into retail.configuracion_empresa (id, ruc, razon_social, exige_responsable) values (true, '20000000001', 'Prueba', true)
  on conflict (id) do update set exige_responsable = true;
insert into public.sedes (codigo, nombre, tipo) values ('ZZT' || substr(md5(random()::text), 1, 6), 'ZZ Taller de prueba', 'taller')
  returning id as sede_taller \\gset
update retail.ubicaciones set sede_dynamic_id = :'sede_taller' where id = :'taller';
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz, fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
${MICAELA_HABLA}${COMO_API}select concat_ws(' / ', ${RESUELVE}, pg_temp.e(pg_temp.fallas())) as sin_modulo \\gset
${COMO_POSTGRES}insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'produccion');
${COMO_API}select concat_ws(' / ', ${RESUELVE}, (select count(*) from jsonb_array_elements(pg_temp.fallas()) y where y ->> 'id' = :'f1')) as en_trujillo \\gset
${COMO_POSTGRES}update retail.colaboradores set ubicacion_asignada_id = :'taller' where persona_id = :'micaela_p';
select set_config('request.headers', '', true) \\g /dev/null
${COMO_API}select pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, gen_random_uuid())) as sin_responsable \\gset
${COMO_POSTGRES}select pg_temp.estante(:'a', :'taller') as quieto \\gset
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  values (:'micaela_p', :'sede_taller', 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date);
select set_config('request.headers', json_build_object('x-responsable', :'micaela_p', 'x-ubicacion', :'taller')::text, true) \\g /dev/null
${COMO_API}select (select count(*) from jsonb_array_elements(pg_temp.fallas()) y where y ->> 'id' = :'f1') as la_ve \\gset
select concat_ws('|', coalesce((select round((y ->> 'costo')::numeric, 2)::text from jsonb_array_elements(pg_temp.fallas()) y where y ->> 'id' = :'f1'),
                               'sin costo'),
                 retail.fn_orden_produccion(:'ord_a') -> 'permisos' ->> 've_costos') as sus_costos \\gset
select pg_temp.resuelve(:'f1', 'se_arreglo', null, 'Recosida', gen_random_uuid()) as r \\gset
${COMO_POSTGRES}select :'sin_modulo';
select :'en_trujillo';
select :'sin_responsable';
select :'quieto';
select concat_ws('|', :'la_ve', pg_temp.e(:'r'::jsonb),
                 (select f.resuelto_por = :'micaela_p' from retail.fallas_del_taller f where f.id = :'f1'),
                 (select m.usuario_id = :'micaela_p' from retail.movimientos m where m.id = (:'r'::jsonb ->> 'movimiento_id')::uuid),
                 pg_temp.estante(:'a', :'taller'));
select :'sus_costos';`);
  const [sinModulo, enTrujillo, sinResponsable, quieto, firma, susCostos] = lineas(r);
  esperar(
    "8. sin Producción en su rol, 42501: no la resuelve ni ve la lista",
    r.ok && sinModulo === "42501|produccion_sin_modulo / 42501|produccion_sin_modulo|Ver las prendas con falla del Taller necesita el módulo «Producción» en tu rol",
    r,
  );
  esperar("   con Producción pero parada en Trujillo, 42501 y la lista no le muestra la del Taller", r.ok && enTrujillo === "42501|produccion_sin_taller / 0", r);
  esperar("   en el Taller pero sin responsable, 42501 con su frase", r.ok && sinResponsable === "42501|responsable_requerido|Elige quién hace esta operación", r);
  esperar("   y nada se movió: 16 fuera, 1 dentro, 1 por resolver", r.ok && quieto === "16|1|1", r);
  esperar("   de turno en el Taller y con su nombre en el combo, la ve, la arregla y firma ella: la fila y el movimiento", r.ok && firma === "1|OK|t|t|17|0|0", r);
  esperar(
    "   ve lo que la prenda le costó al Taller (18) porque ve los costos de la orden: es la misma regla (Felipe 2026-12-07, «a quien ve costos»)",
    r.ok && susCostos === "18.00|true",
    r,
  );
}

// 9. Nadie llama por fuera las funciones de adentro; la tabla solo la leen las funciones; la migración se pega dos veces.
{
  const r = correr(`${ESCENA}
select concat_ws(',',
  has_function_privilege('authenticated', 'retail.fn_cuarentena_del_taller(uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_es_cuarentena_de_taller(uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_es_falla_al_taller(uuid,uuid,uuid,uuid)', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_fallas_del_taller_valida()', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_fallas_del_taller_inmutable()', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_falla_entra_a_la_cuarentena_del_taller()', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_falla_queda_anotada_en_el_taller()', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_cuarentena_del_taller_solo_fallas()', 'execute'),
  has_function_privilege('anon', 'retail.resolver_falla_del_taller(uuid,text,text,text,numeric,uuid)', 'execute'),
  has_function_privilege('anon', 'retail.fn_fallas_del_taller()', 'execute'));
select concat_ws(',', has_function_privilege('authenticated', 'retail.resolver_falla_del_taller(uuid,text,text,text,numeric,uuid)', 'execute'),
                      has_function_privilege('authenticated', 'retail.fn_fallas_del_taller()', 'execute'),
                      (select c.relrowsecurity from pg_class c where c.oid = 'retail.fallas_del_taller'::regclass),
                      (select count(*) from pg_policies p where p.schemaname = 'retail' and p.tablename = 'fallas_del_taller'));
select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.proname)) as huella from pg_proc p
 where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_cuarentena_del_taller', 'fn_es_cuarentena_de_taller', 'fn_es_falla_al_taller',
   'fn_fallas_del_taller_valida', 'fn_fallas_del_taller_inmutable', 'fn_falla_entra_a_la_cuarentena_del_taller', 'fn_falla_queda_anotada_en_el_taller',
   'fn_cuarentena_del_taller_solo_fallas', 'resolver_falla_del_taller', 'fn_fallas_del_taller') \\gset
${MIGRACION}
${MIGRACION}
${FALLA(1)}
-- Leer la tabla a mano, con sesión: «sin permiso», o lo que la seguridad de filas deja ver.
create function pg_temp.a_mano() returns text language plpgsql as $f$
declare v integer;
begin
  select count(*) into v from retail.fallas_del_taller;
  return v::text;
exception when insufficient_privilege then
  return 'sin permiso';
end $f$;
grant execute on function pg_temp.a_mano() to authenticated;
${COMO_API}select pg_temp.a_mano() as a_mano, (select count(*) from jsonb_array_elements(pg_temp.fallas()) y where y ->> 'id' = :'f1') as en_lista \\gset
${COMO_POSTGRES}select concat_ws('|', md5(string_agg(pg_get_functiondef(p.oid), '' order by p.proname)) = :'huella',
                 (select count(*) from pg_trigger t where t.tgrelid in ('retail.movimientos'::regclass, 'retail.fallas_del_taller'::regclass)
                     and t.tgname in ('movimientos_falla_entra_a_la_cuarentena_del_taller', 'movimientos_falla_queda_anotada_en_el_taller',
                                      'movimientos_cuarentena_del_taller_solo_fallas', 'fallas_del_taller_valida', 'fallas_del_taller_inmutable')),
                 pg_temp.estante(:'a', :'taller'), :'a_mano', :'en_lista')
  from pg_proc p
 where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_cuarentena_del_taller', 'fn_es_cuarentena_de_taller', 'fn_es_falla_al_taller',
   'fn_fallas_del_taller_valida', 'fn_fallas_del_taller_inmutable', 'fn_falla_entra_a_la_cuarentena_del_taller', 'fn_falla_queda_anotada_en_el_taller',
   'fn_cuarentena_del_taller_solo_fallas', 'resolver_falla_del_taller', 'fn_fallas_del_taller');`);
  const [adentro, pantalla, dosVeces] = lineas(r);
  esperar("9. nadie llama por fuera las funciones de adentro ni los disparadores; sin sesión, tampoco las dos de la pantalla", r.ok && adentro === "f,f,f,f,f,f,f,f,f,f", r);
  esperar("   con sesión, las dos de la pantalla sí; la tabla tiene seguridad de filas y ninguna política", r.ok && pantalla === "t,t,t,0", r);
  esperar(
    "   la migración se pega dos veces: las mismas funciones, un disparador de cada uno, la falla entra igual y con sesión no se lee la tabla a mano (sí por la lista)",
    r.ok && /^t\|5\|16\|1\|1\|(0|sin permiso)\|1$/.test(dosVeces ?? ""),
    r,
  );
}

// 10. Lo que no toca la cuarentena del Taller no deja la regla pendiente. Con la regla pendiente, Postgres no deja tocar la tabla en la misma
// operación («pending trigger events», 55006), y dos funciones que producción ya usa apagan y vuelven a encender el candado de movimientos:
// `corregir_proveedor_de_una_marca_y_unir_con_faltante` y `completar_lote_por_confirmar_por_marca`. Aquí, una caja que Lima recibe en su piso
// (entradas con sububicación) y, enseguida, lo mismo que hacen ellas. Que la regla sí queda pendiente para lo que toca la cuarentena lo
// prueban los bloques 2 y 6, que se frenan al terminar la operación.
{
  const r = correr(`${ESCENA}
${ENVIAR("tr", "lima", 4)}
${RECIBIR("tr", 4, "piso_venta")}
alter table retail.movimientos disable trigger movimientos_inmutables;
alter table retail.movimientos enable trigger movimientos_inmutables;
select count(*) from retail.movimientos m where m.ubicacion_id = :'lima' and m.sububicacion_id is not null and m.created_at = now();`);
  const [conLugar] = lineas(r);
  esperar(
    "10. una caja que Lima recibe en su piso no deja la regla pendiente: en la misma operación se apaga y se enciende el candado de movimientos",
    r.ok && Number(conLugar) > 0,
    r,
  );
}

// 11. La baja se frena si la pérdida cambió desde que la confirmación la mostró (decisión 44). La lista dice 18; cierra en el Taller otra
//     orden de la misma prenda (4 a S/ 30) y la baja que manda 18 no se anota: dice la cifra nueva y no mueve nada. Sin cifra tampoco pasa.
//     La baja frenada no gasta la marca: con la cifra nueva (y un decimal de más, como puede llegar del navegador) la misma marca pasa, y la
//     pérdida es la que se confirmó. Y el mismo pedido que ya se guardó responde lo hecho aunque el costo cambie después (decisión 40).
//     El diario valoriza por la hora y en un bloque todo tiene la misma: por eso aquí la única baja es la de después del cierre.
{
  const r = correr(`${ESCENA}
${FALLA(1)}
select pg_temp.er(:'taller', :'lima') as er0, gen_random_uuid() as t1 \\gset
${COMO_API}select coalesce((select round((y ->> 'costo')::numeric, 2)::text from jsonb_array_elements(pg_temp.fallas()) y where y ->> 'id' = :'f1'),
                'sin costo') as costo_lista \\gset
${COMO_POSTGRES}select pg_temp.coser(:'ord_a', :'a', 4, 30) is not null as _cosio \\gset
select to_char(retail.fn_costo_taller(:'a', :'taller'), 'FM999999990.00') as nuevo \\gset
${COMO_API}select pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, (:'costo_lista')::numeric, :'t1')) as frenada \\gset
select pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, null::numeric, gen_random_uuid())) as sin_cifra \\gset
${COMO_POSTGRES}select pg_temp.estante(:'a', :'taller') as quieto \\gset
${COMO_API}select pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, (:'nuevo')::numeric + 0.001, :'t1') as r \\gset
${COMO_POSTGRES}select pg_temp.estante(:'a', :'taller') as despues \\gset
select pg_temp.delta_er(:'er0'::jsonb, pg_temp.er(:'taller', :'lima')) as er \\gset
select pg_temp.coser(:'ord_a', :'a', 4, 40) is not null as _otra \\gset
${COMO_API}select concat_ws(' / ', pg_temp.e(pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, 18::numeric, :'t1')),
                 (select (x ->> 'ya_registrada') || '|' || (x ->> 'estado')
                    from (select pg_temp.resuelve(:'f1', 'de_baja', 'remate', null, (:'nuevo')::numeric + 0.001, :'t1') as x) y)) as repetido \\gset
${COMO_POSTGRES}select :'costo_lista';
select :'nuevo';
select :'frenada';
select :'sin_cifra';
select :'quieto';
select concat_ws('|', pg_temp.e(:'r'::jsonb), :'despues');
select :'er';
select :'repetido';
-- Una carrera de verdad necesita commit (ADR-0734, «Cómo se verifica la 3d»). Aquí se cuida lo que la gana: la baja toma el candado del
-- costo de la prenda (el que toman el cierre y la compra) y compara DESPUÉS de mirar la marca, para que el pedido repetido reciba lo hecho.
select strpos(d, 'fn_bloquear_en_orden(e.ubicacion_id, array[e.variante_id], true)') > 0
   and strpos(d, 'perform retail.fn_intento_con_huella(') < strpos(d, 'if v_costo is distinct from v_visto then')
  from (select pg_get_functiondef('retail.resolver_falla_del_taller(uuid, text, text, text, numeric, uuid)'::regprocedure) as d) x;`);
  const [costoLista, nuevo, frenada, sinCifra, quieto, paso, er, repetido, orden] = lineas(r);
  const dice = `P0001|falla_del_taller_costo_cambio|La pérdida cambió a S/ ${nuevo} mientras mirabas. Revísala y vuelve a confirmar.`;
  esperar(
    `11. la lista dice 18 y cierra otra orden de la prenda (4 a S/ 30): el Taller pasa a ${nuevo}`,
    r.ok && costoLista === "18.00" && nuevo !== "18.00" && /^\d+\.\d\d$/.test(nuevo ?? ""),
    r,
  );
  esperar("   la baja que manda 18 se frena y dice la pérdida nueva (decisión 44)", r.ok && frenada === dice, r);
  esperar("   sin cifra tampoco pasa: la prenda tiene costo", r.ok && sinCifra === dice, r);
  esperar("   frenada no mueve nada: la prenda sigue en la cuarentena, por resolver", r.ok && quieto === "20|1|1", r);
  esperar(
    "   con la cifra nueva pasa, con la misma marca (la frenada no la gastó) y al céntimo (un decimal de más no la frena)",
    r.ok && paso === "OK|20|0|0",
    r,
  );
  esperar(`   y la pérdida es la que se confirmó: el Taller pierde ${nuevo}, y CAYLA lo mismo`, r.ok && er === `T:0.00:0.00:${nuevo}|consolidado:0.00:0.00:${nuevo}`, r);
  esperar(
    "   la misma marca con otra cifra vista se rechaza; el mismo pedido, repetido después de otro cambio de costo, responde lo hecho (decisión 40)",
    r.ok &&
      repetido ===
        "P0001|token_reusado|Lo que mandas ahora no es lo que se mandó la primera vez. Revisa si el envío anterior se guardó antes de volver a intentar. / true|de_baja",
    r,
  );
  esperar(
    "   la baja toma el candado del costo de la prenda y compara después de mirar la marca: un cierre a la vez la espera o la frena",
    r.ok && orden === "t",
    r,
  );
}

console.log(`\n${casos - fallos}/${casos} casos bien`);
process.exit(fallos ? 1 : 0);
