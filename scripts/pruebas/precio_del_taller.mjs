#!/usr/bin/env node
/**
 * Prueba de ADR-0733, actividad 1 — El precio del Taller (`20261204154000_precio_del_taller.sql`).
 *
 * EL PROBLEMA. El Taller fija el precio al que le entrega cada modelo a las tiendas, pero la base no tenía dónde guardarlo: aparecía recién
 * cuando una tienda registraba la prenda por Recibir con el proveedor «CAYLA SAC». Ahora se guarda por modelo, con su historia, y la hoja
 * recibe lo que necesita para sugerirlo.
 *
 * QUÉ CUBRE
 *   1. quién: una integrante de otra sede no ve ni fija el precio; una del Taller sí, y queda su firma; nadie lee ni escribe las tablas por
 *      fuera de las funciones;
 *   2. qué orden: una muestra, una orden sin terminar, una que no existe o un precio de 0, nulo o absurdo no se guardan;
 *   3. el precio: el primero entra sin motivo; el mismo precio no agrega fila; otro precio sin motivo (o con un motivo en blanco) no entra y
 *      con motivo sí; el vigente es el último;
 *   4. un precio fijado no se cambia ni se borra;
 *   5. el doble toque: el mismo token dos veces deja una sola fila, aunque la segunda traiga otro precio;
 *   6. el mes normal: se guarda una vez, con su historia en Configuración; repetirlo no agrega historia; 0 no entra;
 *   7. el contexto: costo de la orden, margen 10 %, vigente; el gasto del Taller sale nulo sin planilla y, con planilla, toma el último
 *      período ya cerrado del Taller más sus gastos de esas fechas; «antes» toma lo que entró por Recibir con el alias del Taller y lo
 *      reemplaza por el precio fijado; «afuera» no cuenta lo que entró con el alias;
 *   K. (solo con BASE_DESECHABLE=1, porque commitea) dos personas fijan a la vez dos precios distintos del mismo modelo, sin motivo: la
 *      segunda ESPERA el candado del modelo, ve el precio de la primera y se rechaza. Sin el candado, las dos entrarían sin motivo.
 *
 * CÓMO. Como `retiro_quien_y_para_que.mjs`: cada escenario en su transacción con ROLLBACK y sesión simulada con `request.jwt.claim.sub`.
 * La vista de la planilla (`planilla_por_sede`, de Dynamic) se aparta y se reemplaza por una de prueba dentro de la transacción.
 *
 * USO
 *   pnpm pruebas:precio-del-taller
 *   pnpm pruebas:precio-del-taller -- --con-migracion supabase/migrations/20261204154000_precio_del_taller.sql
 *   BASE_DESECHABLE=1 pnpm pruebas:precio-del-taller      → además, la carrera K (solo contra un Postgres desechable)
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

/** El intento devuelve la pista del error (`hint`) o, sin pista, su código; `SIN_ERROR` si pasó. */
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
`;

/** El Taller con su alias «CAYLA SAC», dos modelos (vestidos si hay, en una categoría solo de la prueba) y cuatro órdenes: A terminada (10 buenas, S/ 114 → S/ 11.40 por prenda),
 *  A abierta, A muestra y B terminada. */
const ESCENA = `
begin;
${MIGRACION_EN_LA_TRANSACCION}
${INTENTO}
${cambiaA(FELIPE)}
select set_config('request.headers', '{}', true) as _h \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
select id as alias from retail.proveedores where lower(btrim(nombre)) = 'cayla sac' order by created_at, id limit 1 \\gset
insert into retail.taller_parametros (ubicacion_id, proveedor_alias_id) values (:'taller', :'alias')
  on conflict (ubicacion_id) do update set proveedor_alias_id = excluded.proveedor_alias_id, prendas_mes_normal = null, margen_pct = 10;
select id as vestidos from retail.categorias where nombre = 'Vestidos' \\gset
-- Dos modelos sin precio del Taller (los vestidos primero; B, con una compra reciente: el escenario 7 la pasa al alias), movidos a una
-- categoría solo de la prueba: así ningún precio que alguien ya fijó en la base local cambia «antes» ni «afuera». Todo se deshace al final.
select p.id as prod_b from retail.productos p
 where not exists (select 1 from retail.precios_taller pt where pt.producto_id = p.id)
   and exists (select 1 from retail.costo_historial ch join retail.variantes v on v.id = ch.variante_id
                where v.producto_id = p.id and ch.origen = 'compra' and ch.created_at >= now() - interval '180 days')
 order by p.categoria_id is not distinct from :'vestidos' desc, p.id limit 1 \\gset
select p.id as prod_a from retail.productos p
 where p.id <> :'prod_b' and not exists (select 1 from retail.precios_taller pt where pt.producto_id = p.id)
 order by p.categoria_id is not distinct from :'vestidos' desc, p.id limit 1 \\gset
insert into retail.categorias (nombre) values ('Prueba del precio del Taller') returning id as cat \\gset
update retail.productos set categoria_id = :'cat' where id in (:'prod_a', :'prod_b');
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, costo_avios)
  values (:'taller', :'prod_a', 'terminada', 10, 10, 100, 14) returning id as orden \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan)
  values (:'taller', :'prod_a', 'en_proceso', 10) returning id as abierta \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, es_muestra, cantidad_plan, cantidad_buenas)
  values (:'taller', :'prod_a', 'terminada', true, 1, 1) returning id as muestra \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela)
  values (:'taller', :'prod_b', 'terminada', 5, 5, 60) returning id as orden_b \\gset
select id as micaela from public.personas where auth_user_id = '${MICAELA}' \\gset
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

// 1. Quién: otra sede no; el Taller sí, con su firma; las tablas no se tocan por fuera.
{
  const r = correr(`${ESCENA}
${cambiaA(MICAELA)}
select pg_temp.intento(format('select retail.fn_precio_taller_contexto(%L)', :'orden'));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 25)', :'orden'));
update retail.colaboradores set ubicacion_asignada_id = :'taller' where persona_id = :'micaela';
select pg_temp.intento(format('select retail.fn_precio_taller_contexto(%L)', :'orden'));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 25)', :'orden'));
select fijado_por = :'micaela' from retail.precios_taller where produccion_id = :'orden';
set local role authenticated;
select pg_temp.intento(format('insert into retail.precios_taller (producto_id, ubicacion_id, precio, fijado_por) values (%L, %L, 1, %L)', :'prod_a', :'taller', :'micaela'));
select pg_temp.intento('select count(*) from retail.precios_taller');
select pg_temp.intento('select count(*) from retail.taller_parametros');
reset role;`);
  const [verOtra, fijarOtra, verTaller, fijarTaller, firma, insertarFuera, leerPrecios, leerParametros] = lineas(r);
  esperar("una integrante de otra sede no ve el contexto", r.ok && verOtra === "42501", r);
  esperar("ni fija el precio", r.ok && fijarOtra === "42501", r);
  esperar("una integrante del Taller ve el contexto", r.ok && verTaller === "SIN_ERROR", r);
  esperar("y fija el precio", r.ok && fijarTaller === "SIN_ERROR", r);
  esperar("el precio queda firmado por ella", r.ok && firma === "t", r);
  esperar("nadie escribe los precios por fuera de la función", r.ok && insertarFuera === "42501", r);
  esperar("ni los lee", r.ok && leerPrecios === "42501", r);
  esperar("ni lee los parámetros del Taller", r.ok && leerParametros === "42501", r);
}

// 2. Qué orden y qué precio no se guardan.
{
  const r = correr(`${ESCENA}
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 25)', :'muestra'));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 25)', :'abierta'));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 25)', gen_random_uuid()));
select pg_temp.intento(format('select retail.fn_precio_taller_contexto(%L)', gen_random_uuid()));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 0)', :'orden'));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, null)', :'orden'));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 100000)', :'orden'));
select count(*) from retail.precios_taller where producto_id = :'prod_a';`);
  const [muestra, abierta, noExiste, contextoNoExiste, cero, nulo, absurdo, filas] = lineas(r);
  esperar("una muestra no lleva precio", r.ok && muestra === "precio_de_muestra", r);
  esperar("una orden sin terminar tampoco", r.ok && abierta === "precio_orden_no_terminada", r);
  esperar("una orden que no existe se dice", r.ok && noExiste === "orden_no_existe" && contextoNoExiste === "orden_no_existe", r);
  esperar("un precio de 0, nulo o absurdo no entra", r.ok && cero === "precio_invalido" && nulo === "precio_invalido" && absurdo === "precio_invalido", r);
  esperar("ninguno dejó fila", r.ok && filas === "0", r);
}

// 3. El primero sin motivo; el mismo no agrega; otro pide motivo; el vigente es el último.
{
  const r = correr(`${ESCENA}
select retail.fijar_precio_taller(:'orden', 25, null, 28) ->> 'cambio';
select retail.fijar_precio_taller(:'orden', 25.00) ->> 'cambio';
select count(*) from retail.precios_taller where producto_id = :'prod_a';
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 27)', :'orden'));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 27, %L)', :'orden', '   '));
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 27, %L)', :'orden', chr(8203) || ' ' || chr(65279)));
select retail.fijar_precio_taller(:'orden', 27, '  Subió la tela  ') ->> 'cambio';
select c -> 'vigente' ->> 'precio', c -> 'vigente' ->> 'motivo' from (select retail.fn_precio_taller_contexto(:'orden') c) x;
select count(*), max(sugerido) from retail.precios_taller where producto_id = :'prod_a';`);
  const [primero, mismo, filasTrasMismo, sinMotivo, motivoBlanco, motivoInvisible, conMotivo, vigente, total] = lineas(r);
  esperar("el primer precio entra sin motivo", r.ok && primero === "true", r);
  esperar("el mismo precio no es un cambio", r.ok && mismo === "false" && filasTrasMismo === "1", r);
  esperar("otro precio sin motivo no entra", r.ok && sinMotivo === "precio_cambio_sin_motivo", r);
  esperar("un motivo en blanco cuenta como sin motivo", r.ok && motivoBlanco === "precio_cambio_sin_motivo", r);
  // /chaos (30-oct): un U+200B pegado de WhatsApp no se ve y `btrim` no lo quita; la base lo limpia con `fn_sin_invisibles`.
  esperar("un motivo hecho solo de caracteres que no se ven, también", r.ok && motivoInvisible === "precio_cambio_sin_motivo", r);
  esperar("con motivo, entra", r.ok && conMotivo === "true", r);
  esperar("el vigente es el último, con su motivo sin espacios de más", r.ok && vigente === "27.00|Subió la tela", r);
  esperar("quedan dos filas y el sugerido que se vio", r.ok && total === "2|28.00", r);
}

// 4. Un precio fijado no se cambia ni se borra.
{
  const r = correr(`${ESCENA}
select retail.fijar_precio_taller(:'orden', 25) ->> 'id' as pid \\gset
select pg_temp.intento(format('update retail.precios_taller set precio = 1 where id = %L', :'pid'));
select pg_temp.intento(format('delete from retail.precios_taller where id = %L', :'pid'));`);
  const [cambiar, borrar] = lineas(r);
  esperar("un precio fijado no se cambia", r.ok && cambiar === "precio_taller_inmutable", r);
  esperar("ni se borra", r.ok && borrar === "precio_taller_inmutable", r);
}

// 5. El doble toque.
{
  const r = correr(`${ESCENA}
select gen_random_uuid() as tok \\gset
select retail.fijar_precio_taller(:'orden', 25, null, null, null, null, null, null, :'tok') ->> 'repetido';
select retail.fijar_precio_taller(:'orden', 25, null, null, null, null, null, null, :'tok') ->> 'repetido';
select retail.fijar_precio_taller(:'orden', 26, null, null, null, null, null, null, :'tok') ->> 'precio';
select count(*) from retail.precios_taller where producto_id = :'prod_a';`);
  const [primera, segunda, otroPrecio, filas] = lineas(r);
  esperar("el primer toque guarda", r.ok && primera === "false", r);
  esperar("el segundo toque devuelve lo que ya quedó", r.ok && segunda === "true", r);
  esperar("aunque traiga otro precio", r.ok && otroPrecio === "25.00", r);
  esperar("y queda una sola fila", r.ok && filas === "1", r);
}

// 6. El mes normal.
{
  const r = correr(`${ESCENA}
select pg_temp.intento(format('select retail.fijar_precio_taller(%L, 25, null, null, null, null, null, 0)', :'orden'));
select count(*) as h0 from retail.configuracion_historial where que = 'taller_prendas_mes_normal' \\gset
select retail.fijar_precio_taller(:'orden', 25, null, null, null, null, null, 700) is not null as _a \\gset
select retail.fijar_precio_taller(:'orden', 25, null, null, null, null, null, 700) is not null as _b \\gset
select prendas_mes_normal, actualizado_por is not null from retail.taller_parametros where ubicacion_id = :'taller';
select count(*) - :h0 from retail.configuracion_historial where que = 'taller_prendas_mes_normal';
select retail.fn_precio_taller_contexto(:'orden') ->> 'prendas_mes_normal';`);
  const [cero, parametros, historia, enContexto] = lineas(r);
  esperar("un mes normal de 0 no entra", r.ok && cero === "mes_normal_invalido", r);
  esperar("el mes normal se guarda con quién", r.ok && parametros === "700|t", r);
  esperar("con una sola línea de historia aunque se repita", r.ok && historia === "1", r);
  esperar("y el contexto lo devuelve", r.ok && enContexto === "700", r);
}

// 7. El contexto: costo, margen, gasto del Taller, antes y afuera.
{
  const afueraSql = `select coalesce(sum(ch.cantidad_nueva), 0)
  from retail.costo_historial ch join retail.movimientos m on m.id = ch.movimiento_id join retail.lotes l on l.id = m.lote_id
  join retail.variantes v on v.id = ch.variante_id join retail.productos p on p.id = v.producto_id
 where ch.origen = 'compra' and p.categoria_id = :'cat' and l.id = :'lote_b' and ch.created_at >= now() - interval '180 days'`;
  const r = correr(`${ESCENA}
do $d$ begin
  if to_regclass('retail.planilla_por_sede') is not null then
    execute 'alter view retail.planilla_por_sede rename to planilla_por_sede_apartada_en_prueba';
  end if;
end $d$;
select c ->> 'costo_material', (c ->> 'margen_pct')::numeric = 10, c ->> 'terminada', c ->> 'categoria', c -> 'vigente' = 'null'::jsonb, c -> 'gasto_mes' = 'null'::jsonb
  from (select retail.fn_precio_taller_contexto(:'orden') c) x;
select c -> 'costo_material' = 'null'::jsonb, c ->> 'terminada' from (select retail.fn_precio_taller_contexto(:'abierta') c) x;
create view retail.planilla_por_sede as
  select 'taller'::text as sede_tipo, retail.fn_hoy_lima() - 40 as fecha_ini, retail.fn_hoy_lima() - 10 as fecha_fin, 7000.00::numeric as costo_total
  union all select 'taller', retail.fn_hoy_lima() - 70, retail.fn_hoy_lima() - 41, 9999
  union all select 'taller', retail.fn_hoy_lima() - 9, retail.fn_hoy_lima() + 20, 1234
  union all select 'tienda', retail.fn_hoy_lima() - 40, retail.fn_hoy_lima() - 10, 5555;
select coalesce(sum(monto_total), 0) as gastos_taller from retail.gastos
 where ubicacion_id = :'taller' and estado = 'vigente' and fecha between retail.fn_hoy_lima() - 40 and retail.fn_hoy_lima() - 10 \\gset
select (g ->> 'monto')::numeric = round(7000 + :gastos_taller, 2), (g ->> 'planilla')::numeric, (g ->> 'hasta')::date = retail.fn_hoy_lima() - 10
  from (select retail.fn_precio_taller_contexto(:'orden') -> 'gasto_mes' g) x;
select retail.fn_precio_taller_contexto(:'orden') -> 'antes' = 'null'::jsonb;
select (retail.fn_precio_taller_contexto(:'orden') -> 'afuera' ->> 'prendas')::numeric as afuera_antes \\gset
select l.id as lote_b, ch.costo_unitario_nuevo as costo_b
  from retail.costo_historial ch join retail.movimientos m on m.id = ch.movimiento_id join retail.lotes l on l.id = m.lote_id
  join retail.variantes v on v.id = ch.variante_id
 where v.producto_id = :'prod_b' and ch.origen = 'compra' and ch.created_at >= now() - interval '180 days'
 order by ch.created_at desc, ch.id desc limit 1 \\gset
-- Una recepción de ANTES de la puerta única (ADR-0734, actividad 6: 20261208173000 ya no deja escribir un lote con el alias): se apaga su
-- disparador solo para armar la historia, como las de noviembre en producción.
do $d$ begin
  if exists (select 1 from pg_trigger where tgname = 'trg_lotes_no_del_taller') then execute 'alter table retail.lotes disable trigger trg_lotes_no_del_taller'; end if;
end $d$;
update retail.lotes set proveedor_id = :'alias' where id = :'lote_b';
do $d$ begin
  if exists (select 1 from pg_trigger where tgname = 'trg_lotes_no_del_taller') then execute 'alter table retail.lotes enable trigger trg_lotes_no_del_taller'; end if;
end $d$;
select (a ->> 'modelos')::int, (a ->> 'min')::numeric = :costo_b from (select retail.fn_precio_taller_contexto(:'orden') -> 'antes' a) x;
select coalesce((retail.fn_precio_taller_contexto(:'orden') -> 'afuera' ->> 'prendas')::numeric, 0) = :afuera_antes - (${afueraSql});
select retail.fijar_precio_taller(:'orden_b', 30) is not null as _b \\gset
select a ->> 'modelos', a ->> 'min', a ->> 'max' from (select retail.fn_precio_taller_contexto(:'orden') -> 'antes' a) x;`);
  const [base, abierta, gasto, sinAntes, porRecibir, afuera, porModelo] = lineas(r);
  esperar("el contexto trae el costo de la orden, el margen de 10 %, sin vigente ni planilla", r.ok && base === "11.40|t|true|Prueba del precio del Taller|t|t", r);
  esperar("una orden abierta no trae costo", r.ok && abierta === "t|false", r);
  esperar("con planilla, el gasto es el último período cerrado del Taller más sus gastos", r.ok && gasto === "t|7000.00|t", r);
  esperar("sin nada cobrado antes, «antes» va vacío", r.ok && sinAntes === "t", r);
  esperar("«antes» toma lo que entró por Recibir con el alias del Taller", r.ok && porRecibir === "1|t", r);
  esperar("«afuera» deja de contar lo que entró con el alias", r.ok && afuera === "t", r);
  esperar("y el precio fijado del otro modelo reemplaza lo de Recibir", r.ok && porModelo === "1|30.00|30.00", r);
}

// K. Dos personas a la vez, el mismo modelo, dos precios, sin motivo: la segunda espera y se rechaza. Commitea.
if (process.env.BASE_DESECHABLE === "1") {
  const preparar = psql(`
begin;
${cambiaA(FELIPE)}
select id as taller from retail.ubicaciones where tipo = 'taller' order by created_at limit 1 \\gset
-- Fuera de Vestidos (la categoría de los escenarios 1–7) y sin precio: lo que K commitea no ensucia la siguiente corrida.
select p.id as prod from retail.productos p
 where p.categoria_id is distinct from (select c.id from retail.categorias c where c.nombre = 'Vestidos')
   and not exists (select 1 from retail.precios_taller pt where pt.producto_id = p.id) order by p.id limit 1 \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela)
  values (:'taller', :'prod', 'terminada', 3, 3, 30) returning id as orden \\gset
select :'orden';
commit;`).trim();
  const orden = preparar.split("\n").pop();
  const sesion = `begin;\n${cambiaA(FELIPE)}select set_config('request.headers', '{}', true) as _h \\gset\n${INTENTO}`;
  const p1 = psqlAsync(`${sesion}select pg_temp.intento('select retail.fijar_precio_taller(''${orden}'', 40)');\nselect pg_sleep(1.5);\ncommit;\n`);
  await dormir(400);
  const p2 = psqlAsync(`${sesion}select pg_temp.intento('select retail.fijar_precio_taller(''${orden}'', 41)');\ncommit;\n`);
  const [s1, s2] = await Promise.all([p1, p2]);
  const r1 = s1.stdout.trim().split("\n").pop();
  const r2 = s2.stdout.trim().split("\n").pop();
  const filas = psql(`select count(*) || '|' || max(precio) from retail.precios_taller where produccion_id = '${orden}';`).trim();
  esperar("K: la primera fija su precio", r1 === "SIN_ERROR", s1);
  esperar("K: la segunda espera el candado del modelo", s2.ms >= 1000, s2);
  esperar("K: y, al ver el precio de la primera, se rechaza por falta de motivo", r2 === "precio_cambio_sin_motivo", s2);
  esperar("K: queda un solo precio, el de la primera", filas === "1|40.00", filas);
} else {
  console.log("· K (dos sesiones a la vez) no corre: commitea. Para correrla: BASE_DESECHABLE=1, solo contra un Postgres desechable.");
}

console.log(fallos ? `\n${fallos} de ${casos} casos fallaron` : `\nTodo en orden (${casos} casos)`);
process.exit(fallos ? 1 : 0);
