#!/usr/bin/env node
/**
 * Pruebas de que los motores del piso, la demanda, el plan de campaña, Análisis, Frescura y la preparación del motor de demanda IGNORAN una
 * familia apagada (Bolsas de despacho, actividades 2 y 3) contra el Postgres local — CAYLA V2. Migraciones:
 * `20261010232000_piso_demanda_y_plan_ignoran_familias_apagadas.sql`, `20261010233000_analisis_y_frescura_ignoran_familias_apagadas.sql`,
 * `20261012220000_preparacion_motor_ignora_familias_apagadas.sql` y `20261013130000_plan_del_piso_grupos_ignoran_familias_apagadas.sql`.
 *
 * LO QUE VIGILA. `familias.entra_a_motores = false` (la familia «Empaque» de las bolsas) tiene que sacar de TRES lecturas todo lo de sus
 * categorías: prendas con stock, ventas escaneadas, ventas «sin registrar» y lo que se pidió y no había. El error caro es que la bolsa de
 * S/ 0.50 vuelva a contar como demanda («colgar otra igual», «pedir al Taller», «comprar para la campaña») sin que ninguna pantalla falle.
 * Cada caso pone LA MISMA fixture en una categoría de una familia apagada (bolsas) y en una de una familia normal (polos) y lee las dos.
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; una sede NUEVA por caso).
 *   P  PISO (`fn_piso_plan_lectura`): `tallas`, `ventas`, `curvas` y `anotadas_recientes` traen el polo y no la bolsa; al encender la familia,
 *      la bolsa vuelve (el interruptor es en vivo).
 *   D  DEMANDA (`fn_demanda_sede`): `variantes` y `grupos` (anotadas y perdidas) traen el polo y no la bolsa.
 *   M  PLAN (`fn_plan_compra`): `categorias`, `stock`, `stock_sedes`, `curvas`, `vendido`, `vendido_30` y `catalogo` traen el polo y no la bolsa.
 *   A  ANÁLISIS (`fn_analisis_sede`): `prendas` trae el polo y no la bolsa, y la cifra «rebaja_de_100» solo mira mercadería (la bolsa, a precio de
 *      lista, no la diluye).
 *   F  FRESCURA (`fn_frescura_sede`): `prendas` trae el polo y no la bolsa.
 *   E  PREPARACIÓN DEL MOTOR (`fn_motor_demanda_preparacion`, 20261012220000): «¿ya puede recomendar?» no cuenta la bolsa ni en las
 *      unidades ni en las identificadas (una bolsa por ticket inflaba el % de venta identificada).
 *   G  GRUPOS DEL PLAN (`fn_categorias_grupo_mix` y `fijar_grupos_de_categorias`, 20261013130000): la pestaña Grupos lista el polo y no la
 *      bolsa (no le pide grupo al líder); la base tampoco le da grupo a la bolsa; al encender la familia, la bolsa vuelve a listarse.
 *   V  VENTA INTACTA: la venta de la bolsa SIGUE en `ventas`/`venta_items` (los motores la ignoran, la caja no).
 *   R  RE-EJECUTABLE: cargar la migración dos veces no cambia nada ni falla.
 *
 * LAS FECHAS DE M NO DEPENDEN DEL DÍA EN QUE CORRE. El plan cuenta en tres ventanas: la campaña (sus fechas), los últimos 30 días y los
 * últimos 90 días (las dos se cuentan desde `now()`). M arma algo para cada una y espera que no se crucen. Antes la campaña quedaba en sus
 * fechas sembradas (1 al 31 de diciembre de 2026) y su venta tenía fecha fija, el 5 de diciembre. Desde ese día al mediodía esa venta
 * también caía en los 30 días, y desde el 6 la anotada de hace 5 días caía en la campaña: el CI de todo el repo quedó en rojo el
 * 2026-12-07. Ahora `pg_temp.campana_lejos()` corre la campaña a «hace 150 a 121 días», solo dentro de la transacción del caso, y su
 * venta queda hace 135 días.
 *
 * USO (necesita la base AL DÍA con las migraciones del repo, como la del CI: los anclajes parchan la definición viva)
 *   pnpm pruebas:motores-familias-apagadas              → contra la base `postgres` del stack local
 *   pnpm pruebas:motores-familias-apagadas --base otra  → contra otra base del mismo contenedor
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sqlDeshacer } from "./_deshacer_claure.mjs";
import { ANALISIS_0762, DEMANDA_0762, PLAN_0762, deshacer0762 } from "./_deshacer_0762.mjs";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const leer = (n) => readFileSync(join(RAIZ, "supabase", "migrations", n), "utf8");
const MARCA = leer("20261010231000_familias_entran_a_motores.sql");
const MOTORES = leer("20261010232000_piso_demanda_y_plan_ignoran_familias_apagadas.sql");
const ANALISIS_FRESCURA = leer("20261010233000_analisis_y_frescura_ignoran_familias_apagadas.sql");
const PREPARACION = leer("20261012220000_preparacion_motor_ignora_familias_apagadas.sql");
const GRUPOS = leer("20261013130000_plan_del_piso_grupos_ignoran_familias_apagadas.sql");
// 20261029041000 (ADR-0560, 6d) parcha a propósito estas mismas funciones (lo vendido de CLAURE no es demanda de CAYLA) con reemplazos anclados DESPUÉS de los de
// familias apagadas: aquí se recargan las migraciones de familias sobre la función viva, así que primero se deshacen los de CLAURE (dentro de la transacción).
// 20261104032000 (ADR-0607) parcha a propósito el motor del piso, la demanda y la preparación con reemplazos anclados DESPUÉS de los de CLAURE: se deshace primero (dentro de la transacción).
// 20261203174000 (ADR-0658, act. 2026-12-03) cambia después la línea de CLAURE de la demanda y la preparación por `fn_lineas_de_claure`: se deshace antes que todo.
const DESHACER_UNA_PASADA_DEMANDA = sqlDeshacer("20261203174000_claure_de_una_pasada_en_demanda_y_motor.sql", [
  "retail.fn_demanda_sede(uuid, integer)",
  "retail.fn_motor_demanda_preparacion(uuid)",
]);
const DESHACER_CANAL = sqlDeshacer("20261104032000_motores_del_piso_solo_tienda.sql", [
  "retail.fn_piso_plan_lectura(uuid)",
  "retail.fn_demanda_sede(uuid, integer)",
  "retail.fn_motor_demanda_preparacion(uuid)",
]);
const DESHACER_CLAURE = sqlDeshacer("20261029041000_claure_fuera_de_analisis_y_motores.sql", [
  "retail.fn_piso_plan_lectura(uuid)",
  "retail.fn_demanda_sede(uuid, integer)",
  "retail.fn_plan_compra(uuid)",
  "retail.fn_analisis_sede(uuid)",
  "retail.fn_motor_demanda_preparacion(uuid)",
]);
// 20261223031000 (ADR-0762, rendimiento) pregunta después la familia apagada UNA vez por categoría (y no una vez por prenda) en la demanda, el plan de
// campaña y Análisis: cambió justo el texto que estas migraciones dejan, así que se deshace antes que todo (es la más nueva). Los casos de aquí
// miden entonces la regla como la dejaron estas migraciones; que la versión nueva responde lo mismo —y que la bolsa tampoco sale en ella— lo
// prueba `analisis_bajo_el_tope.mjs`, con su control.
const DESHACER_BAJO_EL_TOPE = deshacer0762([ANALISIS_0762, PLAN_0762, DEMANDA_0762]);
const sinControl = (sql) => sql.replace(/^set lock_timeout.*$/m, "").replace(/^reset lock_timeout;$/m, "").replace(/^notify pgrst.*$/m, "");

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const CENTINELA = "22222222-2222-4222-8222-222222222222";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}
function correr(sql) {
  try {
    return { ok: true, salida: psql(sql).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
const como = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n`;

const PRELUDIO = `
begin;
${DESHACER_BAJO_EL_TOPE}
${DESHACER_UNA_PASADA_DEMANDA}
${DESHACER_CANAL}
${DESHACER_CLAURE}
set local search_path = retail, public, extensions;
${sinControl(MARCA)}
set local search_path = retail, public, extensions;
${sinControl(MOTORES)}
set local search_path = retail, public, extensions;
${sinControl(ANALISIS_FRESCURA)}
set local search_path = retail, public, extensions;
${sinControl(PREPARACION)}
set local search_path = retail, public, extensions;
${sinControl(GRUPOS)}
set local search_path = retail, public, extensions;
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz, fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);

create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_msg text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text;
  return v_estado || '|' || v_msg;
end;
$f$;

-- Una sede nueva (sin ventas ni stock de nadie más) y dos categorías: bolsas en una familia APAGADA y polos en una normal.
insert into retail.ubicaciones (nombre, tipo, activo) values ('Sede BF', 'tienda', true);
select id as sede from retail.ubicaciones where nombre = 'Sede BF' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo) values
  (:'sede', 'Piso de venta', 'piso_venta'), (:'sede', 'Almacén de tienda', 'almacen_tienda');
select set_config('bf.sede', :'sede', true) as _1 \\gset

insert into retail.familias (codigo, nombre, entra_a_motores) values ('zz_empaque', 'ZZ Empaque', false);
insert into retail.categorias (nombre, familia) values ('BF Bolsas', 'zz_empaque'), ('BF Polos', 'indumentaria');
select id as cat_b from retail.categorias where nombre = 'BF Bolsas' \\gset
select id as cat_p from retail.categorias where nombre = 'BF Polos' \\gset
select set_config('bf.cat_b', :'cat_b', true) as _2, set_config('bf.cat_p', :'cat_p', true) as _3 \\gset
select id as t_m from retail.tallas where valor = 'M' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat_b', :'t_m'), (:'cat_p', :'t_m');
select codigo as neutro from retail.colores where familia_color = 'neutro' order by codigo limit 1 \\gset
select set_config('bf.neutro', :'neutro', true) as _4 \\gset

-- Una prenda (producto + variante) en la categoría dada.
create function pg_temp.prenda(p_cat uuid, p_sku text) returns uuid language plpgsql as $$
declare p uuid; v uuid;
begin
  insert into retail.productos (referencia, categoria_id, marca_id, proveedor_id)
    select 'ZZ BF ' || p_sku, p_cat, mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
    returning id into p;
  insert into retail.variantes (producto_id, sku, precio, costo, talla_id, color_codigo)
    values (p, p_sku, 100, 40, (select id from retail.tallas where valor = 'M'), current_setting('bf.neutro'))
    returning id into v;
  return v;
end $$;
-- Stock en el piso de la sede (la forma real: un movimiento aplicado).
create function pg_temp.mueve(v uuid, n int) returns void language plpgsql as $$
declare m uuid; u uuid := current_setting('bf.sede')::uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
    values (v, u, (select id from retail.sububicaciones where ubicacion_id = u and tipo = 'piso_venta'), 'entrada', n, 'prueba', now() - interval '3 days') returning id into m;
  perform retail.fn_aplicar_movimiento(m);
end $$;
-- Una venta de la prenda, hecha en la sede en la fecha dada.
create function pg_temp.vende(v uuid, n int, cuando timestamptz default now()) returns uuid language plpgsql as $$
declare vt uuid; li uuid; u uuid := current_setting('bf.sede')::uuid;
begin
  insert into retail.ventas (ubicacion_id, estado, created_at) values (u, 'completada', cuando) returning id into vt;
  insert into retail.venta_items (venta_id, variante_id, cantidad, precio_unitario, costo_unitario) values (vt, v, n, 100, 40) returning id into li;
  return li;
end $$;
-- La campaña «Diciembre 2026», corrida a «hace 150 a 121 días» solo en esta transacción: así la campaña, los 30 días y los 90 días de la
-- curva no se cruzan, sea el día que sea (ver «Las fechas de M» arriba). Si no corrió ninguna fila, falla en vez de medir con las fechas sembradas.
create function pg_temp.campana_lejos() returns void language plpgsql as $$
begin
  update retail.planes_compra set desde = retail.fn_hoy_lima() - 150, hasta = retail.fn_hoy_lima() - 121 where nombre = 'Diciembre 2026';
  if not found then
    raise exception 'No está el plan «Diciembre 2026»: M no tiene campaña que leer.';
  end if;
end $$;
-- Una venta «sin registrar» pendiente anotada en la categoría dada.
create function pg_temp.anota(p_cat uuid, cuando timestamptz default now()) returns uuid language plpgsql as $$
declare vt uuid; li uuid; u uuid := current_setting('bf.sede')::uuid;
begin
  insert into retail.ventas (ubicacion_id, estado, created_at) values (u, 'completada', cuando) returning id into vt;
  insert into retail.venta_items (venta_id, variante_id, cantidad, precio_unitario, costo_unitario) values (vt, '${CENTINELA}', 1, 60, 0) returning id into li;
  insert into retail.prendas_por_regularizar (venta_item_id, ubicacion_id, descripcion, categoria_id, talla_id, color_codigo, precio_cobrado, vendido_en)
    values (li, u, 'Anotada', p_cat, (select id from retail.tallas where valor = 'M'), current_setting('bf.neutro'), 60, cuando);
  return li;
end $$;
-- Cuántas veces aparece una categoría en una lista de la lectura (por la clave que la nombra).
create function pg_temp.veces(p_lista jsonb, p_clave text, p_cat uuid) returns integer language sql immutable as $$
  select count(*)::integer from jsonb_array_elements(coalesce(p_lista, '[]'::jsonb)) e where e ->> p_clave = p_cat::text
$$;

${como(FELIPE)}
`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  if (process.env.MD_DEBUG && !r.ok) console.log(r.mensaje);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  const bien = typeof esperado === "function" ? esperado(obtenido) : obtenido === esperado;
  if (!bien) {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${typeof esperado === "function" ? "(condición)" : esperado}\n    obtenido: ${obtenido}`);
  } else {
    console.log(`✓ ${nombre}`);
  }
}

// Las dos prendas (bolsa y polo) con stock y una venta hoy cada una; deja :vb, :vp, :cat_b, :cat_p listos.
const DOS_PRENDAS = `
   select pg_temp.prenda(:'cat_b', 'BF-BOL') as vb \\gset
   select pg_temp.prenda(:'cat_p', 'BF-POL') as vp \\gset
   select pg_temp.mueve(:'vb', 9);
   select pg_temp.mueve(:'vp', 9);
   select pg_temp.vende(:'vb', 2);
   select pg_temp.vende(:'vp', 2);
`;

// P. PISO -----------------------------------------------------------------------------------------------------------------
caso(
  "P1 el motor del piso trae el polo y NO la bolsa en tallas, ventas y curvas",
  `${DOS_PRENDAS}
   select concat_ws(',',
     (select count(*) from jsonb_array_elements(retail.fn_piso_plan_lectura(:'sede') -> 'tallas') t where t ->> 'variante_id' = :'vp'),
     (select count(*) from jsonb_array_elements(retail.fn_piso_plan_lectura(:'sede') -> 'tallas') t where t ->> 'variante_id' = :'vb'),
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'ventas', 'categoria_id', :'cat_p'),
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'ventas', 'categoria_id', :'cat_b'),
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'curvas', 'categoria_id', :'cat_p'),
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'curvas', 'categoria_id', :'cat_b'));`,
  "1,0,1,0,1,0",
);
caso(
  "P2 el motor del piso no cuenta la venta anotada de la bolsa (ventas y anotadas_recientes), y sí la del polo",
  `select pg_temp.anota(:'cat_b');
   select pg_temp.anota(:'cat_p');
   select concat_ws(',',
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'ventas', 'categoria_id', :'cat_p'),
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'ventas', 'categoria_id', :'cat_b'),
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'anotadas_recientes', 'categoria_id', :'cat_p'),
     pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'anotadas_recientes', 'categoria_id', :'cat_b'));`,
  "1,0,1,0",
);
caso(
  "P3 el interruptor es en vivo: al encender la familia, la bolsa vuelve al motor del piso; al apagarla, se va",
  `${DOS_PRENDAS}
   select pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'ventas', 'categoria_id', :'cat_b') as apagada \\gset
   update retail.familias set entra_a_motores = true where codigo = 'zz_empaque';
   select pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'ventas', 'categoria_id', :'cat_b') as encendida \\gset
   update retail.familias set entra_a_motores = false where codigo = 'zz_empaque';
   select concat_ws(',', :'apagada', :'encendida', pg_temp.veces(retail.fn_piso_plan_lectura(:'sede') -> 'ventas', 'categoria_id', :'cat_b'));`,
  "0,1,0",
);

// D. DEMANDA --------------------------------------------------------------------------------------------------------------
caso(
  "D1 la demanda trae la prenda del polo y NO la de la bolsa; ni sus anotadas ni lo que se pidió y no había",
  `${DOS_PRENDAS}
   select pg_temp.anota(:'cat_b', now() - interval '2 days');
   select pg_temp.anota(:'cat_p', now() - interval '2 days');
   insert into retail.pedidos_no_atendidos (ubicacion_id, producto_id, variante_id, motivo, created_at) values
     (:'sede', (select producto_id from retail.variantes where id = :'vb'), :'vb', 'no_habia_talla', now() - interval '2 days'),
     (:'sede', (select producto_id from retail.variantes where id = :'vp'), :'vp', 'no_habia_talla', now() - interval '2 days');
   select concat_ws(',',
     (select count(*) from jsonb_array_elements(retail.fn_demanda_sede(:'sede', 28) -> 'variantes') x where x ->> 'variante_id' = :'vp'),
     (select count(*) from jsonb_array_elements(retail.fn_demanda_sede(:'sede', 28) -> 'variantes') x where x ->> 'variante_id' = :'vb'),
     (select coalesce(sum((g ->> 'anotadas')::int + (g ->> 'perdidas')::int), 0) from jsonb_array_elements(retail.fn_demanda_sede(:'sede', 28) -> 'grupos') g where g ->> 'categoria_id' = :'cat_p'),
     (select coalesce(sum((g ->> 'anotadas')::int + (g ->> 'perdidas')::int), 0) from jsonb_array_elements(retail.fn_demanda_sede(:'sede', 28) -> 'grupos') g where g ->> 'categoria_id' = :'cat_b'));`,
  "1,0,2,0",
);

// M. PLAN DE CAMPAÑA ------------------------------------------------------------------------------------------------------
caso(
  "M1 la hoja del plan ofrece el polo con su stock, su curva y lo vendido, y NO la bolsa en ninguna de sus siete listas",
  `select pg_temp.prenda(:'cat_b', 'BF-BOL') as vb \\gset
   select pg_temp.prenda(:'cat_p', 'BF-POL') as vp \\gset
   select pg_temp.mueve(:'vb', 9);
   select pg_temp.mueve(:'vp', 9);
   select pg_temp.campana_lejos();
   select pg_temp.vende(:'vb', 3, now() - interval '10 days');
   select pg_temp.vende(:'vp', 3, now() - interval '10 days');
   select pg_temp.vende(:'vb', 4, now() - interval '135 days');
   select pg_temp.vende(:'vp', 4, now() - interval '135 days');
   select pg_temp.anota(:'cat_b', now() - interval '5 days');
   select pg_temp.anota(:'cat_p', now() - interval '5 days');
   select retail.fn_plan_compra((select id from retail.planes_compra where nombre = 'Diciembre 2026')) as h \\gset
   select concat_ws(' ',
     'cats=' || pg_temp.veces(:'h'::jsonb -> 'categorias', 'id', :'cat_p') || pg_temp.veces(:'h'::jsonb -> 'categorias', 'id', :'cat_b'),
     'stock=' || pg_temp.veces(:'h'::jsonb -> 'stock', 'categoria_id', :'cat_p') || pg_temp.veces(:'h'::jsonb -> 'stock', 'categoria_id', :'cat_b'),
     'sedes=' || pg_temp.veces(:'h'::jsonb -> 'stock_sedes', 'categoria_id', :'cat_p') || pg_temp.veces(:'h'::jsonb -> 'stock_sedes', 'categoria_id', :'cat_b'),
     'curvas=' || pg_temp.veces(:'h'::jsonb -> 'curvas', 'categoria_id', :'cat_p') || pg_temp.veces(:'h'::jsonb -> 'curvas', 'categoria_id', :'cat_b'),
     'vendido=' || pg_temp.veces(:'h'::jsonb -> 'vendido', 'categoria_id', :'cat_p') || pg_temp.veces(:'h'::jsonb -> 'vendido', 'categoria_id', :'cat_b'),
     'v30=' || pg_temp.veces(:'h'::jsonb -> 'vendido_30', 'categoria_id', :'cat_p') || pg_temp.veces(:'h'::jsonb -> 'vendido_30', 'categoria_id', :'cat_b'),
     'cat=' || pg_temp.veces(:'h'::jsonb -> 'catalogo', 'categoria_id', :'cat_p') || pg_temp.veces(:'h'::jsonb -> 'catalogo', 'categoria_id', :'cat_b'));`,
  "cats=10 stock=10 sedes=10 curvas=10 vendido=10 v30=10 cat=10",
);
caso(
  "M2 lo vendido del polo en el plan suma lo suyo (3 + 1 anotada en 30 días; 4 dentro de la campaña) y nada de la bolsa",
  `select pg_temp.prenda(:'cat_b', 'BF-BOL') as vb \\gset
   select pg_temp.prenda(:'cat_p', 'BF-POL') as vp \\gset
   select pg_temp.campana_lejos();
   select pg_temp.vende(:'vb', 3, now() - interval '10 days');
   select pg_temp.vende(:'vp', 3, now() - interval '10 days');
   select pg_temp.vende(:'vb', 4, now() - interval '135 days');
   select pg_temp.vende(:'vp', 4, now() - interval '135 days');
   select pg_temp.anota(:'cat_b', now() - interval '5 days');
   select pg_temp.anota(:'cat_p', now() - interval '5 days');
   select retail.fn_plan_compra((select id from retail.planes_compra where nombre = 'Diciembre 2026')) as h \\gset
   select concat_ws(',',
     (select coalesce(sum((e ->> 'unidades')::int), 0) from jsonb_array_elements(:'h'::jsonb -> 'vendido_30') e where e ->> 'categoria_id' = :'cat_p'),
     (select coalesce(sum((e ->> 'unidades')::int), 0) from jsonb_array_elements(:'h'::jsonb -> 'vendido_30') e where e ->> 'categoria_id' = :'cat_b'),
     (select coalesce(sum((e ->> 'unidades')::int), 0) from jsonb_array_elements(:'h'::jsonb -> 'vendido') e where e ->> 'categoria_id' = :'cat_p'),
     (select coalesce(sum((e ->> 'unidades')::int), 0) from jsonb_array_elements(:'h'::jsonb -> 'vendido') e where e ->> 'categoria_id' = :'cat_b'));`,
  "4,0,4,0",
);

// A. ANÁLISIS ------------------------------------------------------------------------------------------------------------
caso(
  "A1 Análisis lista la prenda del polo y NO la de la bolsa",
  `${DOS_PRENDAS}
   select concat_ws(',',
     (select count(*) from jsonb_array_elements(retail.fn_analisis_sede(:'sede') -> 'prendas') x where x ->> 'variante_id' = :'vp'),
     (select count(*) from jsonb_array_elements(retail.fn_analisis_sede(:'sede') -> 'prendas') x where x ->> 'variante_id' = :'vb'));`,
  "1,0",
);
caso(
  "A2 la rebaja de Análisis solo cuenta mercadería: 1 línea de polo con rebaja y 1 de bolsa a precio de lista dan 100 de cada 100, no 50",
  `select pg_temp.prenda(:'cat_b', 'BF-BOL') as vb \\gset
   select pg_temp.prenda(:'cat_p', 'BF-POL') as vp \\gset
   select pg_temp.vende(:'vb', 1);
   select pg_temp.vende(:'vp', 1);
   update retail.venta_items set descuento_unitario = 10, motivo_descuento = 'cerrar_venta' where variante_id = :'vp';
   select (retail.fn_analisis_sede(:'sede') ->> 'rebaja_de_100');`,
  "100",
);

// F. FRESCURA -------------------------------------------------------------------------------------------------------------
caso(
  "F1 Frescura trae la prenda del polo y NO la de la bolsa (su universo es el de todas sus lecturas)",
  `${DOS_PRENDAS}
   select concat_ws(',',
     (select count(*) from jsonb_array_elements(retail.fn_frescura_sede(:'sede', 28) -> 'prendas') x where x ->> 'variante_id' = :'vp'),
     (select count(*) from jsonb_array_elements(retail.fn_frescura_sede(:'sede', 28) -> 'prendas') x where x ->> 'variante_id' = :'vb'));`,
  "1,0",
);

// E. PREPARACIÓN DEL MOTOR -----------------------------------------------------------------------------------------------
caso(
  "E1 «¿ya puede recomendar?» no cuenta la bolsa: polo 2 + sin registrar 1 = 3 unidades, 2 identificadas (no 5 y 4)",
  `${DOS_PRENDAS}
   select pg_temp.anota(:'cat_p');
   select concat_ws(',', sum((d ->> 'unidades')::int), sum((d ->> 'identificadas')::int))
     from retail.fn_motor_demanda_preparacion(:'sede') p, jsonb_array_elements(p.dias) d;`,
  "3,2",
);

// G. GRUPOS DEL PLAN DEL PISO (la pestaña Grupos y su guardado, 20261013130000) --------------------------------------------
caso(
  "G1 la pestaña Grupos lista el polo (sin grupo, por ubicar) y NO la bolsa: no le pide al líder ubicar en el riel lo que no va al riel",
  `select concat_ws(',',
     (select count(*) from retail.fn_categorias_grupo_mix() x where x.categoria_id = :'cat_p'),
     (select count(*) from retail.fn_categorias_grupo_mix() x where x.categoria_id = :'cat_b'));`,
  "1,0",
);
caso(
  "G2 la base tampoco le da grupo a la bolsa (una pestaña abierta desde antes no la cuela): 22023 grupos_mix_categoria_fuera_del_plan, sin escribir nada",
  `select pg_temp.intento(format(
     'select retail.fijar_grupos_de_categorias(%L::jsonb)',
     jsonb_build_array(jsonb_build_object('categoria_id', :'cat_b', 'grupo_clave', (select clave from retail.grupos_mix order by orden limit 1), 'version', 0))
   )) as r \\gset
   select concat_ws(',', split_part(:'r', '|', 1), (select count(*) from retail.categoria_grupo_mix where categoria_id = :'cat_b'),
     (select count(*) from retail.configuracion_historial where que = 'grupo_mix' and detalle::text like '%' || :'cat_b' || '%'));`,
  "22023,0,0",
);
caso(
  "G3 el interruptor es en vivo: al encender la familia, la bolsa vuelve a listarse en Grupos (apagada 0, encendida 1)",
  `select count(*) as apagada from retail.fn_categorias_grupo_mix() x where x.categoria_id = :'cat_b' \\gset
   update retail.familias set entra_a_motores = true where codigo = 'zz_empaque';
   select count(*) as encendida from retail.fn_categorias_grupo_mix() x where x.categoria_id = :'cat_b' \\gset
   select concat_ws(',', :'apagada', :'encendida');`,
  "0,1",
);

// V. LA VENTA SIGUE SIENDO VENTA ------------------------------------------------------------------------------------------
caso(
  "V1 la venta de la bolsa sigue entera en ventas y venta_items: los motores la ignoran, la caja no",
  `${DOS_PRENDAS}
   select pg_temp.anota(:'cat_b');
   select count(*) || ',' || coalesce(sum(vi.cantidad * vi.precio_unitario), 0)
     from retail.ventas v join retail.venta_items vi on vi.venta_id = v.id
    where v.ubicacion_id = :'sede' and v.estado = 'completada';`,
  "3,460.00",
);

// R. RE-EJECUTABLE --------------------------------------------------------------------------------------------------------
caso(
  "R1 cargar las migraciones otra vez no falla ni agrega preguntas de más (5 / 3 / 10 · 2 / 1 · 1 · 1 / 1)",
  `${sinControl(MOTORES)}
   ${sinControl(ANALISIS_FRESCURA)}
   ${sinControl(PREPARACION)}
   ${sinControl(GRUPOS)}
   select concat_ws(',',
     (length(pg_get_functiondef('retail.fn_piso_plan_lectura(uuid)'::regprocedure)) - length(replace(pg_get_functiondef('retail.fn_piso_plan_lectura(uuid)'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'),
     (length(pg_get_functiondef('retail.fn_demanda_sede(uuid, integer)'::regprocedure)) - length(replace(pg_get_functiondef('retail.fn_demanda_sede(uuid, integer)'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'),
     (length(pg_get_functiondef('retail.fn_plan_compra(uuid)'::regprocedure)) - length(replace(pg_get_functiondef('retail.fn_plan_compra(uuid)'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'),
     (length(pg_get_functiondef('retail.fn_analisis_sede(uuid)'::regprocedure)) - length(replace(pg_get_functiondef('retail.fn_analisis_sede(uuid)'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'),
     (length(pg_get_functiondef('retail.fn_frescura_sede(uuid, integer)'::regprocedure)) - length(replace(pg_get_functiondef('retail.fn_frescura_sede(uuid, integer)'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'),
     (length(pg_get_functiondef('retail.fn_motor_demanda_preparacion(uuid)'::regprocedure)) - length(replace(pg_get_functiondef('retail.fn_motor_demanda_preparacion(uuid)'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'),
     (length(pg_get_functiondef('retail.fn_categorias_grupo_mix()'::regprocedure)) - length(replace(pg_get_functiondef('retail.fn_categorias_grupo_mix()'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'),
     (length(pg_get_functiondef('retail.fijar_grupos_de_categorias(jsonb)'::regprocedure)) - length(replace(pg_get_functiondef('retail.fijar_grupos_de_categorias(jsonb)'::regprocedure), 'fn_categoria_entra_a_motores', ''))) / length('fn_categoria_entra_a_motores'));`,
  "5,3,10,2,1,1,1,1",
);

console.log(`\n${casos - fallas}/${casos} casos bien.`);
if (fallas > 0) process.exit(1);
