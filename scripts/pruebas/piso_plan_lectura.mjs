#!/usr/bin/env node
/**
 * Pruebas de la lectura del motor del piso (ADR-0328, actividad 7) — `retail.fn_piso_plan_lectura(p_ubicacion_id)`,
 * migraciones `20261004213000_piso_plan_lectura.sql` (la lectura) y `20261005160100_piso_plan_cuenta_cerradas_sin_prenda.sql`
 * (el contrato con ADR-0334: la anotada cuenta mientras no tenga prenda, también si se cerró sin prenda). CAYLA V2.
 *
 * LO QUE VIGILA. La lectura junta, en UN jsonb, lo que el motor puro de la web (`apps/web/lib/piso-plan.ts`) necesita de una sede:
 * lo libre en piso y almacén de cada talla, lo vendido escaneado de cada prenda (hoy, ayer, 14 días) y lo vendido en 14 días por
 * categoría × talla × familia de color, contando también las ventas «sin registrar» que siguen sin prenda (pendientes o
 * cerradas sin prenda por el cierre de arranque, ADR-0334). El error caro es
 * contar una venta dos veces —en la cola y como escaneada— o en el día en que se regularizó: Polos parecería vender el doble esa
 * semana y el Taller produciría de más (ADR-0328, decisión técnica 1, «SE ROMPE SI»).
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK; una sede NUEVA por caso, así nada del seed se mezcla).
 *   F   FORMA: una sola firma, SECURITY DEFINER, STABLE, search_path fijo, devuelve jsonb; anon sin EXECUTE y authenticated con
 *       EXECUTE; las claves del contrato; `hoy` es el día de Lima y `desde` 13 días antes (14 días, hoy incluido); y lo que dibuja
 *       la prenda sin foto en el Inicio de Almacén (ADR-0333): el hex del color en la talla, el prefijo y la familia en la curva.
 *   P   PUERTAS: la de todas las lecturas (`fn_tiene_acceso_retail()`; el PR #781 enseñó que una copia dejaba afuera a las
 *       terminales) y la de la sede (`fn_puede_operar_ubicacion`, revisión adversarial): el líder lee cualquier sede; una
 *       integrante y una terminal de ventas ACTIVA leen la suya y reciben NULL de otra; reciben NULL —nunca un jsonb vacío que
 *       diga «al día»— una terminal apagada, una cuenta de Auth sin persona y quien no tiene sesión. La puerta se evalúa UNA vez.
 *   S   STOCK: lo libre en piso y almacén y lo en camino de cada talla es EXACTAMENTE lo de `fn_existencias_base` (ADR-0270),
 *       con su categoría, talla, color y familia; lo apartado no cuenta; la talla retirada con unidades sale marcada.
 *   E   ESCANEADAS por prenda: hoy, ayer, 14 días (el día 13 entra, el 14 no) en días de LIMA (las 20:00 de ayer en Lima ya
 *       son hoy en UTC); anulada, de prueba o de otra sede no cuentan, ni un producto de prueba vendido en una venta normal.
 *   A   ANOTADAS: la «sin registrar» pendiente suma en su categoría × talla × familia y no en ninguna talla de la sede; anulada
 *       o fuera de la ventana, no. Y las de hoy y ayer, por categoría × talla × color exacto (el reloj rápido de lo anotado),
 *       hasta que se regularizan y pasan a su prenda. Y las CERRADAS sin prenda (ADR-0334, con las funciones reales
 *       `cerrar_cola_arranque` y `reabrir_prenda_cerrada`): la venta fue real y sigue sin prenda, así que cuenta igual que una
 *       pendiente, una sola vez (A8), prende el reloj rápido (A9), reabrirla no cambia nada y regularizarla después la pasa a
 *       escaneada sin duplicar (A10). A11 es el control: con el filtro viejo (solo 'pendiente', el cuerpo de 20261004213000) la
 *       misma cerrada desaparece de la cuenta y del reloj, así que A8 y A9 no pasan por casualidad.
 *   U   UNA SOLA VEZ: al regularizarla con la función real (`regularizar_prenda`), la venta pasa de «anotada» a «escaneada» en el
 *       día en que se COBRÓ (hace 5 días), no hoy: el total de la sede no cambia, `vendidas_hoy` tampoco. Y la lectura asume
 *       que `regularizar_prenda` mueve la línea de venta a la prenda real: si alguien lo cambia, el caso lo dice.
 *   X   LO QUE EL CLIENTE SE LLEVÓ: un cambio cuenta como la prenda nueva (con la fecha de la venta), lo devuelto con devolución
 *       aprobada no cuenta, y una liquidación de prenda dañada no es demanda; y lo que eso asume de registrar_cambio y de
 *       liquidar_prenda_danada.
 *   C   CURVAS: las tallas de cada categoría que aparece (por stock o por ventas), y ninguna categoría de más.
 *   K   CUADRE: `cuadrado_en` es el último cuadre del piso de SU sede (actividad 3, `retail.cuadres_piso`), NULL si nunca se
 *       cuadró o la base todavía no guarda cuadres; y es la misma fecha que `fn_cuadre_piso_estado` cuando las dos existen.
 *   T   TALLER: sin piso ni almacén → `separa_piso` falso. Sede nula → error 22004.
 *   V   TALLAS DE LA BASE = la lista que recorre `apps/web/lib/piso-plan.test.ts` (TALLAS_DE_LA_BASE): si una migración o el seed
 *       agregan una talla, esta prueba pide sumarla allí, y así la regla de talla central la clasifica antes de que llegue a
 *       una tienda.
 *   M   LAS MIGRACIONES: la de 20261004213000 se detiene si la puerta todavía no conoce a las terminales (M2). La que cuenta las
 *       cerradas (20261005160100) es ANCLADA: se puede pegar dos veces (M1); sobre el cuerpo de 20261004213000 deja la huella de
 *       su cabecera, la que se pegó el 2026-10-05 (M3); conserva lo que la función tenga en otro lugar (M4); sobre la de hoy no
 *       cambia nada (M5); se detiene sin tocar nada si alguien cambió justo un filtro (M6); y antes o después del parche de
 *       familias de 20261010232000 deja la misma función (M7: el CI aplica las migraciones de un PR después de las de main).
 *   N   NÚMEROS: ~800 unidades y ~150 ventas en una sede; se mide la lectura (mediana de 7) y `fn_existencias_base` se llama
 *       UNA sola vez por lectura (la CTE materializada; memoria «CTE con función cara»).
 *
 * USO
 *   pnpm pruebas:piso-plan                 → contra la base `postgres` del stack local
 *   pnpm pruebas:piso-plan --base otra     → contra otra base del mismo contenedor
 */

import { execFileSync } from "node:child_process";
import { sqlDeshacer } from "./_deshacer_claure.mjs";
import { DEMANDA_0762, PLAN_0762, deshacer0762 } from "./_deshacer_0762.mjs";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const leerMigracion = (nombre) => readFileSync(join(RAIZ, "supabase", "migrations", nombre), "utf8");
// La que cuenta las anotadas pendientes Y las cerradas sin prenda (ADR-0334), anclada. La vigilan M1 y M3–M7.
const MIGRACION = leerMigracion("20261005160100_piso_plan_cuenta_cerradas_sin_prenda.sql");
// La de antes (PR #787, en producción desde el 2026-10-04): solo las pendientes. El control de A11, la guarda de M2 y el punto de partida de M1, M3, M4, M6 y M7.
const MIGRACION_ANTERIOR = leerMigracion("20261004213000_piso_plan_lectura.sql");
const HUELLA_ANTERIOR = "faff73d2a6db4c0692775c1f6d6e284d";
// El parche por ancla de las bolsas de despacho, que también toca esta función: M7 prueba que el orden entre los dos no importa.
// 20261029041000 (ADR-0560, 6d) parcha estas funciones DESPUÉS del parche de familias: M7 vuelve a cargar el de familias sobre la función viva, así que primero se deshace.
// 20261104032000 (ADR-0607) parcha a propósito el motor del piso y la demanda con reemplazos anclados DESPUÉS de los de CLAURE: se deshace primero (dentro de la transacción), antes que los de CLAURE.
// 20261203174000 (ADR-0658, act. 2026-12-03) cambia después la línea de CLAURE de la demanda por `fn_lineas_de_claure`: se deshace antes que el canal y CLAURE.
const DESHACER_UNA_PASADA_DEMANDA = sqlDeshacer("20261203174000_claure_de_una_pasada_en_demanda_y_motor.sql", ["retail.fn_demanda_sede(uuid, integer)"]);
const DESHACER_CANAL = sqlDeshacer("20261104032000_motores_del_piso_solo_tienda.sql", ["retail.fn_piso_plan_lectura(uuid)", "retail.fn_demanda_sede(uuid, integer)"]);
const DESHACER_CLAURE = sqlDeshacer("20261029041000_claure_fuera_de_analisis_y_motores.sql", ["retail.fn_piso_plan_lectura(uuid)", "retail.fn_demanda_sede(uuid, integer)"]);
// 20261223031000 (ADR-0762, rendimiento) cambia después, en la demanda y el plan de campaña, la pregunta por la familia apagada (una vez por categoría): es
// el parche más nuevo y se deshace antes que todos, o el de familias no encuentra su texto.
const DESHACER_BAJO_EL_TOPE = deshacer0762([PLAN_0762, DEMANDA_0762]);
const MIGRACION_FAMILIAS = leerMigracion("20261010232000_piso_demanda_y_plan_ignoran_familias_apagadas.sql");
// La puerta ANTES de que ADR-0289 le enseñara la terminal (20260922170000): para probar la guarda.
const PUERTA_SIN_TERMINAL = leerMigracion("20260922170000_alta_colaborador_requiere_aprobacion.sql").match(
  /create or replace function retail\.fn_tiene_acceso_retail\(\)[\s\S]*?\$\$;/
)?.[0];
if (!PUERTA_SIN_TERMINAL) throw new Error("No encontré fn_tiene_acceso_retail() en 20260922170000.");

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de Tienda Trujillo (seed)
const T_VENTAS = "33333333-3333-4333-8333-0000000007a1";
const T_APAGADA = "33333333-3333-4333-8333-0000000007a2";
const AFUERA = "33333333-3333-4333-8333-0000000007d1"; // cuenta de Auth sin persona ni terminal
const CENTINELA = "22222222-2222-4222-8222-222222222222"; // «Prenda sin registrar» (ADR-0179)

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }
  );
}

function correr(sql) {
  try {
    return { ok: true, salida: psql(sql).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

/**
 * Todo caso empieza igual: una sede NUEVA («Sede PP», tienda con piso y almacén), una categoría con tallas S/M/L/XL, dos colores
 * de familias distintas, Felipe en sesión, y las piezas para armar stock y ventas con hora fijada. Nada del seed entra en las
 * cifras: la sede no tiene historia.
 */
const PRELUDIO = `
begin;
set local search_path = retail, public, extensions;
-- fn_actor_persona_id (regularizar_prenda) consulta la asistencia de Dynamic: en un Postgres sin Dynamic esas tablas no existen.
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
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

insert into retail.ubicaciones (nombre, tipo, activo) values ('Sede PP', 'tienda', true), ('Sede PP Lejos', 'tienda', true);
select id as sede from retail.ubicaciones where nombre = 'Sede PP' \\gset
select id as otra from retail.ubicaciones where nombre = 'Sede PP Lejos' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo) values
  (:'sede', 'Piso de venta', 'piso_venta'), (:'sede', 'Almacén de tienda', 'almacen_tienda'), (:'sede', 'Cuarentena', 'cuarentena'),
  (:'otra', 'Piso de venta', 'piso_venta'), (:'otra', 'Almacén de tienda', 'almacen_tienda');
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset

-- Una categoría propia con su curva S · M · L · XL, y otra sin stock que solo aparece por una venta anotada.
insert into retail.categorias (nombre, familia) values ('PP Polos', 'indumentaria'), ('PP Faldas', 'indumentaria');
select id as cat from retail.categorias where nombre = 'PP Polos' \\gset
select id as cat2 from retail.categorias where nombre = 'PP Faldas' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id)
  select :'cat', t.id from retail.tallas t where t.valor in ('S', 'M', 'L', 'XL');
insert into retail.categoria_tallas (categoria_id, talla_id)
  select :'cat2', t.id from retail.tallas t where t.valor in ('S', 'M');
select id as t_m from retail.tallas where valor = 'M' \\gset
select id as t_s from retail.tallas where valor = 'S' \\gset
-- Dos colores de familias distintas (el seed trae Negro neutro y Rosado).
select codigo as neutro from retail.colores where familia_color = 'neutro' order by codigo limit 1 \\gset
select codigo as otro_color from retail.colores where familia_color = 'rosado' order by codigo limit 1 \\gset

-- psql no sustituye variables dentro de cuerpos entre $$: la sede y sus lugares viajan como parámetros de sesión.
select set_config('pp.sede', :'sede', true) as _1,
       set_config('pp.piso', (select id::text from retail.sububicaciones where ubicacion_id = :'sede' and tipo = 'piso_venta'), true) as _2,
       set_config('pp.almacen', (select id::text from retail.sububicaciones where ubicacion_id = :'sede' and tipo = 'almacen_tienda'), true) as _3 \\gset

-- Una prenda nueva (su propio producto, en la categoría y con talla y color).
create function pg_temp.prenda(p_sku text, p_cat uuid, p_talla text, p_color text) returns uuid language plpgsql as $$
declare p uuid; v uuid;
begin
  insert into retail.productos (referencia, categoria_id, marca_id, proveedor_id)
    select 'ZZ PP ' || p_sku, p_cat, mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
    returning id into p;
  insert into retail.variantes (producto_id, sku, precio, costo, talla_id, color_codigo)
    values (p, p_sku, 100, 40, (select id from retail.tallas where valor = p_talla), p_color)
    returning id into v;
  return v;
end $$;
-- Stock por el libro (entradas aplicadas): lo que el sistema cree que hay colgado y guardado en la Sede PP.
create function pg_temp.stock(v uuid, p_piso int, p_almacen int, p_sede uuid default null) returns void language plpgsql as $$
declare m uuid; u uuid := coalesce(p_sede, current_setting('pp.sede')::uuid);
begin
  if p_piso > 0 then
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
      values (v, u, (select id from retail.sububicaciones where ubicacion_id = u and tipo = 'piso_venta'), 'entrada', p_piso, 'prueba') returning id into m;
    perform retail.fn_aplicar_movimiento(m);
  end if;
  if p_almacen > 0 then
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
      values (v, u, (select id from retail.sububicaciones where ubicacion_id = u and tipo = 'almacen_tienda'), 'entrada', p_almacen, 'prueba') returning id into m;
    perform retail.fn_aplicar_movimiento(m);
  end if;
end $$;
-- Las 12:00 de Lima de hace k días (0 = hoy).
create function pg_temp.dia(k int) returns timestamptz language sql stable as $$
  select ((retail.fn_hoy_lima() - k) + time '12:00') at time zone 'America/Lima'
$$;
-- Una venta escaneada de una línea, con su hora; devuelve la línea. No mueve stock (la lectura no lo necesita).
create function pg_temp.vende(v uuid, n int, cuando timestamptz, p_estado text default 'completada', p_sede uuid default null,
                              p_prueba boolean default false) returns uuid language plpgsql as $$
declare vt uuid; li uuid; u uuid := coalesce(p_sede, current_setting('pp.sede')::uuid);
begin
  if p_estado = 'anulada' then
    insert into retail.ventas (ubicacion_id, estado, anulado_en, motivo_anulacion, created_at, es_prueba)
      values (u, 'anulada', cuando + interval '1 hour', 'prueba', cuando, p_prueba) returning id into vt;
  else
    insert into retail.ventas (ubicacion_id, estado, created_at, es_prueba) values (u, 'completada', cuando, p_prueba) returning id into vt;
  end if;
  insert into retail.venta_items (venta_id, variante_id, cantidad, precio_unitario, costo_unitario) values (vt, v, n, 100, 40) returning id into li;
  return li;
end $$;
-- Una venta «sin registrar» como la deja registrar_venta (ADR-0179): la línea de la centinela y su fila pendiente en la cola.
create function pg_temp.anota(p_cat uuid, p_talla uuid, p_color text, cuando timestamptz) returns uuid language plpgsql as $$
declare vt uuid; li uuid; u uuid := current_setting('pp.sede')::uuid;
begin
  insert into retail.ventas (ubicacion_id, estado, created_at) values (u, 'completada', cuando) returning id into vt;
  insert into retail.venta_items (venta_id, variante_id, cantidad, precio_unitario, costo_unitario)
    values (vt, '${CENTINELA}', 1, 60, 0) returning id into li;
  insert into retail.prendas_por_regularizar (venta_item_id, ubicacion_id, descripcion, categoria_id, talla_id, color_codigo, precio_cobrado, vendido_en)
    values (li, u, 'Polo anotado a mano', p_cat, p_talla, p_color, 60, cuando);
  return li;
end $$;

-- La lectura, y sus pedazos.
create function pg_temp.lee(u uuid) returns jsonb language sql as $$ select retail.fn_piso_plan_lectura(u) $$;
create function pg_temp.talla(u uuid, v uuid) returns jsonb language sql as $$
  select t from jsonb_array_elements(retail.fn_piso_plan_lectura(u) -> 'tallas') t where t ->> 'variante_id' = v::text
$$;
create function pg_temp.atributo(u uuid, p_cat uuid, p_talla text, p_familia text) returns text language sql as $$
  select coalesce((select (x ->> 'escaneadas') || ',' || (x ->> 'anotadas')
                     from jsonb_array_elements(retail.fn_piso_plan_lectura(u) -> 'ventas') x
                    where x ->> 'categoria_id' = p_cat::text and x ->> 'talla' = p_talla
                      and x ->> 'familia_color' is not distinct from p_familia), 'nada')
$$;
create function pg_temp.reciente(u uuid, p_cat uuid, p_talla uuid, p_color text) returns text language sql as $$
  select coalesce((select (x ->> 'hoy') || ',' || (x ->> 'ayer')
                     from jsonb_array_elements(retail.fn_piso_plan_lectura(u) -> 'anotadas_recientes') x
                    where x ->> 'categoria_id' = p_cat::text and x ->> 'talla_id' = p_talla::text and x ->> 'color_codigo' = p_color), 'nada')
$$;
create function pg_temp.total_ventas(u uuid) returns int language sql as $$
  select coalesce(sum((x ->> 'escaneadas')::int + (x ->> 'anotadas')::int), 0)::int
    from jsonb_array_elements(retail.fn_piso_plan_lectura(u) -> 'ventas') x
$$;

set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
`;

const como = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n`;
const SIN_SESION = `set local request.jwt.claim.sub = '';\nset local request.jwt.claims = '{}';\n`;

let fallas = 0;
let casos = 0;
function registrar(nombre, obtenido, esperado) {
  casos++;
  const bien = typeof esperado === "function" ? esperado(obtenido) : obtenido === esperado;
  if (!bien) {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${typeof esperado === "function" ? "(condición)" : esperado}\n    obtenido: ${obtenido}`);
  } else {
    console.log(`✓ ${nombre}`);
  }
}
function caso(nombre, sql, esperado) {
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  registrar(nombre, obtenido, esperado);
  return obtenido;
}

const OID = `'retail.fn_piso_plan_lectura(uuid)'::regprocedure`;

// ===========================================================================
// F. FORMA
// ===========================================================================

caso(
  "F1 una sola firma, SECURITY DEFINER, STABLE, con search_path fijo y devuelve jsonb",
  `select concat_ws(',', (select count(*) from pg_proc where pronamespace = 'retail'::regnamespace and proname = 'fn_piso_plan_lectura'),
     (select prosecdef from pg_proc where oid = ${OID}),
     (select provolatile = 's' from pg_proc where oid = ${OID}),
     (select coalesce(array_to_string(proconfig, ';') like '%search_path=retail, public, extensions%', false) from pg_proc where oid = ${OID}),
     (select pg_get_function_result(oid) from pg_proc where oid = ${OID}));`,
  "1,t,t,t,jsonb"
);
caso(
  "F2 anon sin EXECUTE, authenticated con EXECUTE, y un comentario que dice qué es (y que la anotada cuenta mientras no tenga prenda)",
  `select concat_ws(',', has_function_privilege('anon', ${OID}, 'execute'), has_function_privilege('authenticated', ${OID}, 'execute'),
     coalesce(obj_description(${OID}, 'pg_proc'), '') like 'ADR-0328 act. 7%',
     coalesce(obj_description(${OID}, 'pg_proc'), '') like '%la anotada cuenta mientras no tenga prenda%');`,
  "f,t,t,t"
);
caso(
  "F3 las claves del contrato; hoy = día de Lima, desde = hoy − 13 (14 días, hoy incluido), separa_piso y tipo de la sede",
  `select concat_ws(',',
     (select string_agg(k, ';' order by k) from jsonb_object_keys(pg_temp.lee(:'sede')) k),
     (pg_temp.lee(:'sede') ->> 'hoy')::date = retail.fn_hoy_lima(),
     (pg_temp.lee(:'sede') ->> 'desde')::date = retail.fn_hoy_lima() - 13,
     pg_temp.lee(:'sede') ->> 'dias', pg_temp.lee(:'sede') ->> 'separa_piso', pg_temp.lee(:'sede') ->> 'ubicacion_tipo');`,
  "anotadas_recientes;cuadrado_en;curvas;desde;dias;hoy;separa_piso;tallas;ubicacion_id;ubicacion_tipo;ventas,t,t,14,true,tienda"
);
caso(
  "F4 una sede sin historia: tallas, ventas, anotadas recientes y curvas son listas vacías (no NULL: NULL es «no se pudo leer»)",
  `select concat_ws(',', pg_temp.lee(:'sede') -> 'tallas', pg_temp.lee(:'sede') -> 'ventas', pg_temp.lee(:'sede') -> 'anotadas_recientes',
                    pg_temp.lee(:'sede') -> 'curvas');`,
  "[],[],[],[]"
);
caso(
  "F5 cada talla trae las claves que el motor lee (y ninguna cifra en soles)",
  `select pg_temp.prenda('PP-F5', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 2);
   select string_agg(k, ';' order by k) from jsonb_object_keys(pg_temp.talla(:'sede', :'v')) k;`,
  "almacen_libre;categoria_id;color;color_codigo;color_hex;en_camino;familia_color;foto_url;piso_libre;producto_id;referencia;retirada;talla;talla_id;variante_id;vendidas_14;vendidas_ayer;vendidas_hoy"
);
caso(
  "F6 la prenda sin foto se dibuja con lo que trae la lectura (ADR-0333): la talla, el hex de su color; la curva, el nombre, el prefijo y la familia de su categoría",
  `update retail.categorias set prefijo = 'QPP' where id = :'cat';
   select pg_temp.prenda('PP-F6', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 2);
   select concat_ws(',',
     (pg_temp.talla(:'sede', :'v') ->> 'color_hex') = (select hex from retail.colores where codigo = :'neutro'),
     (select c ->> 'categoria' || '|' || coalesce(c ->> 'prefijo', '∅') || '|' || coalesce(c ->> 'familia', '∅')
        from jsonb_array_elements(pg_temp.lee(:'sede') -> 'curvas') c where c ->> 'categoria_id' = :'cat'));`,
  "t,PP Polos|QPP|indumentaria"
);

// ===========================================================================
// P. PUERTA
// ===========================================================================

const CON_TERMINALES = `
insert into auth.users (id, aud, role, email) values
  ('${T_VENTAS}', 'authenticated', 'authenticated', 'pp-t-ventas@prueba.local'),
  ('${T_APAGADA}', 'authenticated', 'authenticated', 'pp-t-apagada@prueba.local'),
  ('${AFUERA}', 'authenticated', 'authenticated', 'pp-afuera@prueba.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id) values
  (:'sede', 'Terminal Ventas PP', retail.fn_rol_por_clave('terminal_ventas'), '${T_VENTAS}'),
  (:'sede', 'Terminal Apagada PP', retail.fn_rol_por_clave('terminal_ventas'), '${T_APAGADA}');
update retail.terminales set activo = false, desactivada_at = now() where auth_user_id = '${T_APAGADA}';
`;
const LEE_ALGO = `select (pg_temp.lee(:'sede') is not null)::text;`;
const TRU = `(select id from retail.ubicaciones where nombre = 'Tienda Trujillo')`;
const LEE_OTRA = `select (pg_temp.lee(:'otra') is not null)::text;`;
caso("P1 el LÍDER lee su sede y cualquier otra (comparar sedes es suyo)", `select (pg_temp.lee(:'sede') is not null and pg_temp.lee(:'otra') is not null)::text;`, "true");
caso("P2 una INTEGRANTE activa lee SU sede (Micaela, Tienda Trujillo)", como(MICAELA) + `select (pg_temp.lee(${TRU}) is not null)::text;`, "true");
caso(
  "P2b una INTEGRANTE de otra sede recibe NULL: lo vendido por prenda y por día no se salta el RLS de ventas (revisión, caso R1)",
  `select pg_temp.prenda('PP-P2b', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 3, pg_temp.dia(1)) as _ \\gset
` +
    como(MICAELA) +
    `set local role authenticated;
     select concat_ws(',', (select count(*) from retail.ventas where ubicacion_id = :'sede'), retail.fn_puede_operar_ubicacion(:'sede'),
                      retail.fn_piso_plan_lectura(:'sede') is null);`,
  "0,f,t"
);
caso("P3 una TERMINAL de ventas activa lee su sede (lo que el PR #781 arregló en fn_stock_por_sede)", CON_TERMINALES + como(T_VENTAS) + LEE_ALGO, "true");
caso("P3b una TERMINAL de ventas activa recibe NULL de OTRA sede", CON_TERMINALES + como(T_VENTAS) + LEE_OTRA, "false");
caso("P4 una terminal DESACTIVADA recibe NULL", CON_TERMINALES + como(T_APAGADA) + LEE_ALGO, "false");
caso("P5 una cuenta de Auth sin persona ni terminal recibe NULL", CON_TERMINALES + como(AFUERA) + LEE_ALGO, "false");
caso("P6 sin sesión recibe NULL (nunca un jsonb vacío que diga «al día»)", SIN_SESION + LEE_ALGO, "false");
caso(
  "P7 con el rol `authenticated` (como PostgREST) la terminal de ventas lee lo mismo que el líder",
  CON_TERMINALES +
    `select pg_temp.prenda('PP-P7', :'cat', 'M', :'neutro') as v \\gset
     select pg_temp.stock(:'v', 2, 1);
     select md5(pg_temp.lee(:'sede')::text) as m_lider \\gset\n` +
    como(T_VENTAS) +
    `set local role authenticated;\nselect (md5(retail.fn_piso_plan_lectura(:'sede')::text) = :'m_lider')::text;`,
  "true"
);
caso(
  "P8 la puerta se evalúa UNA vez por lectura, no una vez por talla",
  `select pg_temp.prenda('PP-P8a', :'cat', 'M', :'neutro') as a \\gset
   select pg_temp.prenda('PP-P8b', :'cat', 'L', :'neutro') as b \\gset
   select pg_temp.stock(:'a', 1, 1); select pg_temp.stock(:'b', 1, 1);
   set local track_functions = 'all';
   select retail.fn_piso_plan_lectura(:'sede') is not null as _l \\gset
   select (select calls from pg_stat_xact_user_functions where schemaname = 'retail' and funcname = 'fn_tiene_acceso_retail');`,
  "1"
);

// ===========================================================================
// S. STOCK
// ===========================================================================

caso(
  "S1 lo libre en piso y almacén sale tal cual: piso 2, almacén 3, en camino 0; con su categoría, talla, color y familia",
  `select pg_temp.prenda('PP-S1', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 2, 3);
   select concat_ws(',', t ->> 'piso_libre', t ->> 'almacen_libre', t ->> 'en_camino', t ->> 'categoria_id' = :'cat', t ->> 'talla',
                    t ->> 'color_codigo' = :'neutro', t ->> 'familia_color', t ->> 'retirada')
     from pg_temp.talla(:'sede', :'v') t;`,
  "2,3,0,t,M,t,neutro,false"
);
caso(
  "S2 lo apartado para un cliente no está libre: 3 en el piso con 1 apartada → piso_libre 2",
  `select pg_temp.prenda('PP-S2', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 3, 0);
   update retail.stock set cantidad_apartada = 1 where variante_id = :'v' and sububicacion_id = current_setting('pp.piso')::uuid;
   select pg_temp.talla(:'sede', :'v') ->> 'piso_libre';`,
  "2"
);
caso(
  "S3 la talla retirada sale marcada: retirada sin unidades y con algo en camino hacia la sede (lo que todavía puede llegar)",
  `select pg_temp.prenda('PP-S3', :'cat', 'XL', :'neutro') as v \\gset
   update retail.variantes set activo = false where id = :'v';
   insert into retail.transferencias (ubicacion_origen_id, ubicacion_destino_id, estado) values (:'otra', :'sede', 'en_transito') returning id as tr \\gset
   insert into retail.transferencia_items (transferencia_id, variante_id, cantidad) values (:'tr', :'v', 2);
   select concat_ws(',', t ->> 'retirada', t ->> 'en_camino', t ->> 'piso_libre') from pg_temp.talla(:'sede', :'v') t;`,
  "true,2,0"
);
caso(
  "S4 LA MISMA CIFRA: para TODA talla de Tienda Trujillo (el seed), piso, almacén y en camino son los de fn_existencias_base",
  `select count(*) as n from retail.fn_existencias_base((select id from retail.ubicaciones where nombre = 'Tienda Trujillo'), null) \\gset
   select concat_ws(',', :n > 0, (
     select count(*) = 0 from (
       select e.variante_id::text, e.piso_libre, e.almacen_libre, e.en_camino
         from retail.fn_existencias_base((select id from retail.ubicaciones where nombre = 'Tienda Trujillo'), null) e
       except
       select t ->> 'variante_id', (t ->> 'piso_libre')::int, (t ->> 'almacen_libre')::int, (t ->> 'en_camino')::int
         from jsonb_array_elements(pg_temp.lee((select id from retail.ubicaciones where nombre = 'Tienda Trujillo')) -> 'tallas') t
     ) faltan),
     (select jsonb_array_length(pg_temp.lee((select id from retail.ubicaciones where nombre = 'Tienda Trujillo')) -> 'tallas')) = :n);`,
  "t,t,t"
);

// ===========================================================================
// E. ESCANEADAS POR PRENDA
// ===========================================================================

caso(
  "E1 hoy 2, ayer 1, hace 13 días 1 (entra), hace 14 días 1 (no entra) → hoy 2, ayer 1, 14 días 4",
  `select pg_temp.prenda('PP-E1', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 2, pg_temp.dia(0)) as _ \\gset
   select pg_temp.vende(:'v', 1, pg_temp.dia(1)) as _ \\gset
   select pg_temp.vende(:'v', 1, pg_temp.dia(13)) as _ \\gset
   select pg_temp.vende(:'v', 1, pg_temp.dia(14)) as _ \\gset
   select concat_ws(',', t ->> 'vendidas_hoy', t ->> 'vendidas_ayer', t ->> 'vendidas_14') from pg_temp.talla(:'sede', :'v') t;`,
  "2,1,4"
);
caso(
  "E2 el borde de la ventana es la medianoche de LIMA: 00:00:01 del día 13 entra, 23:59:59 del día 14 no",
  `select pg_temp.prenda('PP-E2', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 1, ((retail.fn_hoy_lima() - 13) + time '00:00:01') at time zone 'America/Lima') as _ \\gset
   select pg_temp.vende(:'v', 5, ((retail.fn_hoy_lima() - 14) + time '23:59:59') at time zone 'America/Lima') as _ \\gset
   select pg_temp.talla(:'sede', :'v') ->> 'vendidas_14';`,
  "1"
);
caso(
  "E2b el DÍA es el de Lima, no el de UTC: una venta de ayer a las 20:00 de Lima (01:00 UTC de hoy) es de AYER (revisión, caso R2)",
  `select pg_temp.prenda('PP-E2b', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 1, ((retail.fn_hoy_lima() - 1) + time '20:00') at time zone 'America/Lima') as _ \\gset
   select pg_temp.vende(:'v', 2, ((retail.fn_hoy_lima() - 1) + time '00:30') at time zone 'America/Lima') as _ \\gset
   select concat_ws(',', t ->> 'vendidas_hoy', t ->> 'vendidas_ayer') from pg_temp.talla(:'sede', :'v') t;`,
  "0,3"
);
caso(
  "E3b un PRODUCTO de prueba vendido (en una venta normal) no cuenta en ninguna cifra: ni en sus tallas ni en su categoría × talla × familia",
  `select pg_temp.prenda('PP-E3b', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 2, pg_temp.dia(1)) as _ \\gset
   update retail.productos set es_prueba = true where id = (select producto_id from retail.variantes where id = :'v');
   select concat_ws(',', coalesce(pg_temp.talla(:'sede', :'v')::text, 'sin fila'), pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'),
                    pg_temp.total_ventas(:'sede'));`,
  "sin fila,nada,0"
);
caso(
  "E3 una venta anulada, una de prueba y una de OTRA sede no cuentan",
  `select pg_temp.prenda('PP-E3', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 1, pg_temp.dia(2), 'anulada') as _ \\gset
   select pg_temp.vende(:'v', 1, pg_temp.dia(2), 'completada', null, true) as _ \\gset
   select pg_temp.vende(:'v', 1, pg_temp.dia(2), 'completada', :'otra') as _ \\gset
   select concat_ws(',', t ->> 'vendidas_14', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro')) from pg_temp.talla(:'sede', :'v') t;`,
  "0,nada"
);
caso(
  "E4 lo escaneado también suma en su categoría × talla × familia (dos colores neutros de dos modelos se juntan)",
  `select pg_temp.prenda('PP-E4a', :'cat', 'M', :'neutro') as a \\gset
   select pg_temp.prenda('PP-E4b', :'cat', 'M', :'neutro') as b \\gset
   select pg_temp.prenda('PP-E4c', :'cat', 'M', :'otro_color') as c \\gset
   select pg_temp.stock(:'a', 1, 0); select pg_temp.stock(:'b', 1, 0); select pg_temp.stock(:'c', 1, 0);
   select pg_temp.vende(:'a', 2, pg_temp.dia(3)) as _ \\gset
   select pg_temp.vende(:'b', 1, pg_temp.dia(4)) as _ \\gset
   select pg_temp.vende(:'c', 1, pg_temp.dia(4)) as _ \\gset
   select concat_ws(';', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'), pg_temp.atributo(:'sede', :'cat', 'M', 'rosado'));`,
  "3,0;1,0"
);
caso(
  "E5 una prenda que ya no tiene stock pero se vendió sigue en la lista con lo vendido (su fila de stock queda en 0)",
  `select pg_temp.prenda('PP-E5', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 0);
   insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id)
     values (:'v', :'sede', current_setting('pp.piso')::uuid, 'salida', 1, 'venta', pg_temp.vende(:'v', 1, pg_temp.dia(0))) returning id as m \\gset
   select retail.fn_aplicar_movimiento(:'m');
   select concat_ws(',', t ->> 'piso_libre', t ->> 'almacen_libre', t ->> 'vendidas_hoy') from pg_temp.talla(:'sede', :'v') t;`,
  "0,0,1"
);

// ===========================================================================
// A. ANOTADAS «SIN REGISTRAR»
// ===========================================================================

caso(
  "A1 la anotada pendiente suma en su categoría × talla × familia como «anotada», y no aparece como talla de la sede",
  `select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(2)) as _ \\gset
   select concat_ws(',', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'),
     (select count(*) from jsonb_array_elements(pg_temp.lee(:'sede') -> 'tallas') t where t ->> 'variante_id' = '${CENTINELA}'));`,
  "0,1,0"
);
caso(
  "A2 escaneadas y anotadas de la misma llave van en UNA fila (2 escaneadas + 1 anotada)",
  `select pg_temp.prenda('PP-A2', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 0);
   select pg_temp.vende(:'v', 2, pg_temp.dia(1)) as _ \\gset
   select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(1)) as _ \\gset
   select concat_ws(',', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'),
     (select count(*) from jsonb_array_elements(pg_temp.lee(:'sede') -> 'ventas') x where x ->> 'categoria_id' = :'cat'));`,
  "2,1,1"
);
caso(
  "A3 anular la venta saca la anotada de la cola y de la cuenta",
  `select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(2)) as li \\gset
   update retail.ventas set estado = 'anulada', anulado_en = now(), motivo_anulacion = 'prueba'
     where id = (select venta_id from retail.venta_items where id = :'li');
   select concat_ws(',', (select estado from retail.prendas_por_regularizar where venta_item_id = :'li'), pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'));`,
  "anulada,nada"
);
caso(
  "A4 la anotada de hace 14 días queda fuera de la ventana; la de hace 13, dentro",
  `select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(14)) as _ \\gset
   select pg_temp.anota(:'cat', :'t_s', :'neutro', pg_temp.dia(13)) as _ \\gset
   select concat_ws(';', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'), pg_temp.atributo(:'sede', :'cat', 'S', 'neutro'));`,
  "nada;0,1"
);
caso(
  "A5 una categoría que solo aparece por una anotada trae su curva (para decidir sus tallas centrales)",
  `select pg_temp.anota(:'cat2', :'t_s', :'otro_color', pg_temp.dia(1)) as _ \\gset
   select string_agg(c ->> 'categoria' || ':' || (select string_agg(x ->> 'talla', '·' order by x ->> 'talla') from jsonb_array_elements(c -> 'tallas') x), ';')
     from jsonb_array_elements(pg_temp.lee(:'sede') -> 'curvas') c;`,
  "PP Faldas:M·S"
);

caso(
  "A6 el reloj rápido de lo anotado: las anotadas pendientes de HOY y AYER, por categoría × talla × color exacto (no la de hace 2 días)",
  `select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(0)) as _ \\gset
   select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(1)) as _ \\gset
   select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(1)) as _ \\gset
   select pg_temp.anota(:'cat', :'t_s', :'neutro', pg_temp.dia(2)) as _ \\gset
   select pg_temp.anota(:'cat', :'t_m', :'otro_color', pg_temp.dia(0)) as _ \\gset
   select concat_ws(';', pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro'), pg_temp.reciente(:'sede', :'cat', :'t_s', :'neutro'),
                    pg_temp.reciente(:'sede', :'cat', :'t_m', :'otro_color'), jsonb_array_length(pg_temp.lee(:'sede') -> 'anotadas_recientes'));`,
  "1,2;nada;1,0;2"
);
caso(
  "A7 una anotada de ayer ya REGULARIZADA sale de las recientes y cuenta en vendidas_ayer de su prenda (una sola vez)",
  `select pg_temp.prenda('PP-A7', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(1)) as li \\gset
   select pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro') as antes \\gset
   select retail.regularizar_prenda((select id from retail.prendas_por_regularizar where venta_item_id = :'li'), :'v', 'llego_nueva') as _dif \\gset
   select concat_ws(';', :'antes', pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro'), pg_temp.talla(:'sede', :'v') ->> 'vendidas_ayer');`,
  "0,1;nada;1"
);

// Las CERRADAS sin prenda (ADR-0334): un líder cierra en bloque las anotadas de arranque de una tienda con la función real. La
// Sede PP no tiene plazo (la siembra de 20261005100000 solo ve las tiendas que ya existían): se le abre uno aquí, como hace
// `pnpm pruebas:cola-arranque`. `pg_temp.cierra(hasta)` cierra todas las pendientes de la Sede PP vendidas hasta ese momento.
const CON_COLA = `
insert into retail.cola_arranque_plazo (ubicacion_id, hasta) values (:'sede', retail.fn_hoy_lima() + 11);
create function pg_temp.cierra(p_hasta timestamptz) returns uuid language sql as $$
  -- Cerrar en bloque exige un cuadre del piso guardado después de la última venta que se cierra (20261027174000).
  -- Uno solo por transacción; con nota, porque la sede puede ya tener un cuadre (cuadre_nota_requerida).
  insert into retail.cuadres_piso (ubicacion_id, persona_id, token_cliente, huella, escaneo_desde, resumen, nota)
    select current_setting('pp.sede')::uuid, (select id from public.personas where auth_user_id = '${FELIPE}'), gen_random_uuid(),
           md5('fixture plan del piso'), now(), '{}'::jsonb, 'Cuadre de prueba (fixture)'
     where not exists (select 1 from retail.cuadres_piso c where c.ubicacion_id = current_setting('pp.sede')::uuid and c.created_at >= p_hasta);
  select retail.cerrar_cola_arranque(current_setting('pp.sede')::uuid, p_hasta, 'no_se_sabe', 'Prueba del motor del piso')
$$;
`;
caso(
  "A8 una venta CERRADA SIN PRENDA sigue sumando como «anotada» en su categoría × talla × familia, una sola vez: el cierre no le pone prenda (la línea sigue en la centinela) ni escribe en el libro",
  CON_COLA +
    `select pg_temp.prenda('PP-A8', :'cat', 'M', :'neutro') as v \\gset
     select pg_temp.stock(:'v', 1, 1);
     select pg_temp.vende(:'v', 1, pg_temp.dia(3)) as _ \\gset
     select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(3)) as li \\gset
     select pg_temp.atributo(:'sede', :'cat', 'M', 'neutro') as antes \\gset
     select pg_temp.cierra(now()) as _cierre \\gset
     select concat_ws(';', :'antes', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'), pg_temp.total_ventas(:'sede'),
       (select estado from retail.prendas_por_regularizar where venta_item_id = :'li'),
       (select (variante_id = '${CENTINELA}')::text from retail.venta_items where id = :'li'),
       (select count(*) from retail.movimientos where venta_item_id = :'li'));`,
  "1,1;1,1;2;cerrada_sin_prenda;true;0"
);
caso(
  "A9 una cerrada de AYER prende el reloj rápido igual que una pendiente de ayer: cerrar la cola no cambia lo que se vendió ayer",
  CON_COLA +
    `select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(1)) as _ \\gset
     select pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro') as antes \\gset
     select pg_temp.cierra(now()) as _cierre \\gset
     select pg_temp.anota(:'cat', :'t_s', :'neutro', pg_temp.dia(1)) as _ \\gset
     select concat_ws(';', :'antes', pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro'), pg_temp.reciente(:'sede', :'cat', :'t_s', :'neutro'),
       (select string_agg(p.estado, '·' order by p.talla_id = :'t_m' desc) from retail.prendas_por_regularizar p where p.ubicacion_id = :'sede'));`,
  "0,1;0,1;0,1;cerrada_sin_prenda·pendiente"
);
{
  // La foto de cada paso: llave (escaneadas,anotadas) · reloj (hoy,ayer) · total de la sede · vendidas_ayer de la prenda · estado.
  const foto = (nombre) =>
    `select concat_ws(' ', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'), pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro'),
       pg_temp.total_ventas(:'sede'), pg_temp.talla(:'sede', :'v') ->> 'vendidas_ayer',
       (select estado from retail.prendas_por_regularizar where venta_item_id = :'li')) as ${nombre} \\gset\n`;
  caso(
    "A10 reabrir una cerrada no cambia la cifra (vuelve a pendiente: sigue contando una vez), y regularizarla después la pasa a escaneada en el día en que se cobró, sin duplicar",
    CON_COLA +
      `select pg_temp.prenda('PP-A10', :'cat', 'M', :'neutro') as v \\gset
       select pg_temp.stock(:'v', 1, 1);
       select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(1)) as li \\gset
       select id as pid from retail.prendas_por_regularizar where venta_item_id = :'li' \\gset
` +
      foto("pendiente") +
      `select pg_temp.cierra(now()) as _cierre \\gset\n` +
      foto("cerrada") +
      `select retail.reabrir_prenda_cerrada(:'pid', 'ya_se_sabe') as _reabre \\gset\n` +
      foto("reabierta") +
      `select retail.regularizar_prenda(:'pid', :'v', 'llego_nueva') as _dif \\gset\n` +
      foto("regularizada") +
      `select concat_ws(' → ', :'pendiente', :'cerrada', :'reabierta', :'regularizada');`,
    "0,1 0,1 1 0 pendiente → 0,1 0,1 1 0 cerrada_sin_prenda → 0,1 0,1 1 0 pendiente → 1,0 nada 1 1 regularizada"
  );
}
caso(
  "A11 EL CONTROL (la prueba muerde): con el cuerpo de 20261004213000 (solo 'pendiente'), la MISMA cerrada desaparece de la cuenta y del reloj — A8 y A9 estarían en rojo",
  CON_COLA +
    `${MIGRACION_ANTERIOR}
     select md5(prosrc) = '${HUELLA_ANTERIOR}' as es_la_anterior from pg_proc where oid = ${OID} \\gset
     select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(1)) as _ \\gset
     select pg_temp.atributo(:'sede', :'cat', 'M', 'neutro') || '|' || pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro') as antes \\gset
     select pg_temp.cierra(now()) as _cierre \\gset
     select concat_ws(';', :'es_la_anterior', :'antes', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'),
                      pg_temp.reciente(:'sede', :'cat', :'t_m', :'neutro'), pg_temp.total_ventas(:'sede'));`,
  "t;0,1|0,1;nada;nada;0"
);

// ===========================================================================
// U. UNA SOLA VEZ (lo que ADR-0328 pide que «una prueba vigile»)
// ===========================================================================

const ANTES_DE_REGULARIZAR = `
select pg_temp.prenda('PP-U', :'cat', 'M', :'neutro') as v \\gset
select pg_temp.stock(:'v', 1, 1);
select pg_temp.vende(:'v', 1, pg_temp.dia(0)) as _ \\gset
select pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(5)) as li \\gset
select pg_temp.total_ventas(:'sede') as total_antes, pg_temp.atributo(:'sede', :'cat', 'M', 'neutro') as attr_antes \\gset
select (pg_temp.talla(:'sede', :'v') ->> 'vendidas_hoy') as hoy_antes, (pg_temp.talla(:'sede', :'v') ->> 'vendidas_14') as v14_antes \\gset
`;
caso(
  "U1 al regularizarla HOY con la función real, la venta de hace 5 días pasa de anotada a escaneada: el total no cambia y hoy tampoco",
  ANTES_DE_REGULARIZAR +
    `select retail.regularizar_prenda((select id from retail.prendas_por_regularizar where venta_item_id = :'li'), :'v', 'llego_nueva') as _dif \\gset
     select concat_ws(';', :'attr_antes', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'),
       :total_antes || '→' || pg_temp.total_ventas(:'sede'),
       'hoy ' || :'hoy_antes' || '→' || (pg_temp.talla(:'sede', :'v') ->> 'vendidas_hoy'),
       '14 días ' || :'v14_antes' || '→' || (pg_temp.talla(:'sede', :'v') ->> 'vendidas_14'),
       (select estado from retail.prendas_por_regularizar where venta_item_id = :'li'));`,
  "1,1;2,0;2→2;hoy 1→1;14 días 1→2;regularizada"
);
caso(
  // Desde 20261130145000 la salida lleva la fecha de la VENTA (hace 5 días), no la de regularizar: la primera cifra lo comprueba.
  "U2 la regularizada no se cuenta otra vez por su salida del libro (que lleva la fecha de la venta): la lectura no mira movimientos",
  ANTES_DE_REGULARIZAR +
    `select retail.regularizar_prenda((select id from retail.prendas_por_regularizar where venta_item_id = :'li'), :'v', 'llego_nueva') as _dif \\gset
     select concat_ws(',', (select count(*) from retail.movimientos m join retail.prendas_por_regularizar p on p.venta_item_id = m.venta_item_id
                             where m.venta_item_id = :'li' and m.motivo = 'venta' and m.created_at = p.vendido_en),
       pg_temp.talla(:'sede', :'v') ->> 'vendidas_ayer', pg_temp.talla(:'sede', :'v') ->> 'vendidas_hoy');`,
  "1,0,1"
);
caso(
  "U3 LO QUE LA LECTURA ASUME de regularizar_prenda: mueve la línea de venta de la centinela a la prenda real (si deja de hacerlo, las regularizadas desaparecen de la cuenta)",
  `select concat_ws(',',
     (select prosrc ~ 'update venta_items set variante_id = p_variante_id' from pg_proc where oid = 'retail.regularizar_prenda(uuid, uuid, text)'::regprocedure),
     (select prosrc !~ 'insert into venta_items' from pg_proc where oid = 'retail.regularizar_prenda(uuid, uuid, text)'::regprocedure));`,
  "t,t"
);
caso(
  "U4 contar una sola vez, en grande: 20 anotadas de distintos días, se regularizan 12; el total de la ventana no se mueve",
  `select pg_temp.prenda('PP-U4', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select count(pg_temp.anota(:'cat', :'t_m', :'neutro', pg_temp.dia(k % 14))) as _n from generate_series(1, 20) k \\gset
   select pg_temp.total_ventas(:'sede') as antes \\gset
   select count(retail.regularizar_prenda(p.id, :'v', 'llego_nueva')) as _r from (
     select id from retail.prendas_por_regularizar where ubicacion_id = :'sede' order by vendido_en, id limit 12) p \\gset
   select concat_ws(',', :antes, pg_temp.total_ventas(:'sede'), pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'),
                    pg_temp.talla(:'sede', :'v') ->> 'vendidas_14');`,
  "20,20,12,8,12"
);

// ===========================================================================
// X. LO QUE EL CLIENTE SE LLEVÓ DE VERDAD: cambios, devoluciones y liquidaciones (revisión adversarial)
// ===========================================================================

caso(
  "X1 un CAMBIO de M por L cuenta como L, con la fecha de la VENTA (ayer), y la M deja de contar: la señal para el Taller va a L",
  `select pg_temp.prenda('PP-X1M', :'cat', 'M', :'neutro') as m \\gset
   select pg_temp.prenda('PP-X1L', :'cat', 'L', :'neutro') as l \\gset
   select pg_temp.stock(:'m', 1, 1); select pg_temp.stock(:'l', 1, 1);
   select pg_temp.vende(:'m', 1, pg_temp.dia(1)) as li \\gset
   insert into retail.cambios (venta_item_id, ubicacion_id, variante_nueva_id, cantidad, created_at) values (:'li', :'sede', :'l', 1, now());
   select concat_ws(';',
     (select concat_ws(',', t ->> 'vendidas_hoy', t ->> 'vendidas_ayer', t ->> 'vendidas_14') from pg_temp.talla(:'sede', :'m') t),
     (select concat_ws(',', t ->> 'vendidas_hoy', t ->> 'vendidas_ayer', t ->> 'vendidas_14') from pg_temp.talla(:'sede', :'l') t),
     pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'), pg_temp.atributo(:'sede', :'cat', 'L', 'neutro'), pg_temp.total_ventas(:'sede'));`,
  "0,0,0;0,1,1;nada;1,0;1"
);
caso(
  "X2 lo DEVUELTO con devolución aprobada no cuenta; una devolución pendiente todavía no devolvió nada",
  `select pg_temp.prenda('PP-X2', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 3, pg_temp.dia(2)) as li \\gset
   select venta_id as vt from retail.venta_items where id = :'li' \\gset
   insert into retail.devoluciones (venta_id, ubicacion_id, estado, motivo, aprobado_en) values (:'vt', :'sede', 'aprobada', 'prueba', now()) returning id as d1 \\gset
   insert into retail.devolucion_items (devolucion_id, venta_item_id, cantidad, condicion) values (:'d1', :'li', 1, 'vendible');
   insert into retail.devoluciones (venta_id, ubicacion_id, estado, motivo) values (:'vt', :'sede', 'pendiente', 'prueba') returning id as d2 \\gset
   insert into retail.devolucion_items (devolucion_id, venta_item_id, cantidad, condicion) values (:'d2', :'li', 1, 'vendible');
   select concat_ws(',', pg_temp.talla(:'sede', :'v') ->> 'vendidas_14', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'));`,
  "2,2,0"
);
caso(
  "X3 una LIQUIDACIÓN de prenda dañada es venta para la caja pero no demanda: no pide colgar otra igual",
  `select pg_temp.prenda('PP-X3', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 1, 1);
   select pg_temp.vende(:'v', 1, pg_temp.dia(1)) as li \\gset
   insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id)
     values (:'v', :'sede', (select id from retail.sububicaciones where ubicacion_id = :'sede' and tipo = 'cuarentena'), 'salida', 1,
             'cuarentena_liquidada', :'li');
   select pg_temp.vende(:'v', 1, pg_temp.dia(1)) as _ \\gset
   select concat_ws(',', pg_temp.talla(:'sede', :'v') ->> 'vendidas_ayer', pg_temp.atributo(:'sede', :'cat', 'M', 'neutro'));`,
  "1,1,0"
);
caso(
  "X4 LO QUE LA LECTURA ASUME: registrar_cambio NO reescribe la línea de venta (si lo hiciera, el cambio contaría dos veces) y liquidar_prenda_danada deja su salida como «cuarentena_liquidada»",
  `select concat_ws(',',
     (select bool_and(prosrc !~* 'update\\s+(retail\\.)?venta_items' and prosrc !~* 'insert\\s+into\\s+(retail\\.)?venta_items')
        from pg_proc where pronamespace = 'retail'::regnamespace and proname = 'registrar_cambio'),
     (select bool_and(prosrc ~ 'cuarentena_liquidada') from pg_proc where pronamespace = 'retail'::regnamespace and proname = 'liquidar_prenda_danada'));`,
  "t,t"
);

// ===========================================================================
// C, T. CURVAS, TALLER Y SEDE NULA
// ===========================================================================

caso(
  "C1 la curva de la categoría con stock trae sus 4 tallas y no aparece ninguna categoría de más",
  `select pg_temp.prenda('PP-C1', :'cat', 'M', :'neutro') as v \\gset
   select pg_temp.stock(:'v', 0, 1);
   select string_agg(c ->> 'categoria' || ':' || (select string_agg(x ->> 'talla', '·' order by x ->> 'talla') from jsonb_array_elements(c -> 'tallas') x), ';')
     from jsonb_array_elements(pg_temp.lee(:'sede') -> 'curvas') c;`,
  "PP Polos:L·M·S·XL"
);
caso("T1 el Taller no separa piso y almacén", `select pg_temp.lee(:'taller') ->> 'separa_piso';`, "false");
caso(
  "T1b un STAND con solo piso de venta separa, como lo decide Existencias (antes: «Hoy» en N/D sin aviso)",
  `insert into retail.ubicaciones (nombre, tipo, activo) values ('Stand PP', 'tienda', true) returning id as stand \\gset
   insert into retail.sububicaciones (ubicacion_id, nombre, tipo) values (:'stand', 'Piso de venta', 'piso_venta');
   select pg_temp.lee(:'stand') ->> 'separa_piso';`,
  "true"
);
caso(
  "T2 la sede nula es un error del que llama (22004), no un estado",
  `select pg_temp.intento($q$select retail.fn_piso_plan_lectura(null)$q$);`,
  (s) => s.startsWith("22004|")
);

// ===========================================================================
// K. LA FECHA DEL CUADRE DEL PISO (actividad 3; sin ella el motor pausa «Por colgar», ADR-0328 decisión 5)
// ===========================================================================

// Los cuadres se guardan en `retail.cuadres_piso` (actividad 3). Si la base todavía no la tiene, cada caso crea, dentro de su
// transacción, una tabla con las columnas que la lectura usa; si ya la tiene, inserta filas válidas en la real (con sus candados).
const CON_CUADRES = `
create table if not exists retail.cuadres_piso (id uuid primary key default gen_random_uuid(), ubicacion_id uuid not null,
  persona_id uuid, token_cliente uuid, huella text, escaneo_desde timestamptz, resumen jsonb, nota text,
  created_at timestamptz not null default now());
create function pg_temp.cuadra(u uuid, cuando timestamptz) returns void language sql as $$
  insert into retail.cuadres_piso (ubicacion_id, persona_id, token_cliente, huella, escaneo_desde, resumen, nota, created_at)
  values (u, (select id from public.personas where auth_user_id = '${FELIPE}'), gen_random_uuid(), md5(random()::text),
          cuando - interval '20 minutes', '{}'::jsonb, 'Prueba del motor del piso', cuando)
$$;
`;
caso(
  "K1 una sede que nunca se cuadró (o una base sin cuadres todavía) trae cuadrado_en NULL: para el motor, «sin cuadrar»",
  `select coalesce(pg_temp.lee(:'sede') ->> 'cuadrado_en', 'NULL') || ',' || (pg_temp.lee(:'sede') ? 'cuadrado_en')::text;`,
  "NULL,true"
);
caso(
  "K2 con cuadres, trae el ÚLTIMO de SU sede (no el de otra sede)",
  CON_CUADRES +
    `select pg_temp.cuadra(:'sede', '2026-09-30 10:05-05');
     select pg_temp.cuadra(:'sede', '2026-10-02 09:30-05');
     select pg_temp.cuadra(:'otra', '2026-10-03 18:00-05');
     select concat_ws(',', (pg_temp.lee(:'sede') ->> 'cuadrado_en')::timestamptz = '2026-10-02 09:30-05'::timestamptz,
                      (pg_temp.lee(:'otra') ->> 'cuadrado_en')::timestamptz = '2026-10-03 18:00-05'::timestamptz,
                      coalesce(pg_temp.lee(:'taller') ->> 'cuadrado_en', 'NULL'));`,
  "t,t,NULL"
);
caso(
  "K3 la fecha es la MISMA que la de fn_cuadre_piso_estado (actividad 3) en cuanto las dos viven en la misma base",
  CON_CUADRES +
    `create function pg_temp.k3(u uuid) returns text language plpgsql as $f$
     declare e timestamptz;
     begin
       if to_regprocedure('retail.fn_cuadre_piso_estado(uuid)') is null then return 'sin actividad 3'; end if;
       execute 'select (retail.fn_cuadre_piso_estado($1) ->> ''cuadrado_en'')::timestamptz' into e using u;
       return (e is not distinct from (retail.fn_piso_plan_lectura(u) ->> 'cuadrado_en')::timestamptz)::text;
     end $f$;
     select pg_temp.cuadra(:'sede', '2026-10-02 09:30-05');
     select pg_temp.k3(:'sede') || ',' || pg_temp.k3(:'otra');`,
  (s) => s === "sin actividad 3,sin actividad 3" || s === "true,true"
);

// ===========================================================================
// V. LAS TALLAS DE LA BASE = LAS QUE RECORRE LA PRUEBA DEL MOTOR
// ===========================================================================

{
  let prueba = "";
  try {
    prueba = readFileSync(join(RAIZ, "apps", "web", "lib", "piso-plan.test.ts"), "utf8");
  } catch {
    // Sin el archivo, la lista queda vacía y el caso sale en rojo con el aviso de abajo.
  }
  const lista = prueba.match(/TALLAS_DE_LA_BASE\s*=\s*\[([\s\S]*?)\]/)?.[1];
  const enLaPrueba = lista ? [...lista.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort().join("·") : "(no encontré TALLAS_DE_LA_BASE)";
  caso(
    "V1 las tallas de la base (migraciones + seed) son EXACTAMENTE las que recorre piso-plan.test.ts: una talla nueva se clasifica antes de llegar a una tienda",
    `select string_agg(valor, '·' order by valor collate "C") from retail.tallas;`,
    (s) => {
      const base = s.split("·").sort().join("·");
      if (base !== enLaPrueba) console.log(`    base:   ${base}\n    prueba: ${enLaPrueba}`);
      return base === enLaPrueba;
    }
  );
}

// ===========================================================================
// M. LA MIGRACIÓN
// ===========================================================================

caso(
  "M1 se puede pegar dos veces: el cuerpo no cambia",
  `${MIGRACION_ANTERIOR}\n${MIGRACION}\nselect md5(prosrc) as m1 from pg_proc where oid = ${OID} \\gset\n${MIGRACION}\n` +
    `select (md5(prosrc) = :'m1')::text from pg_proc where oid = ${OID};`,
  "true"
);
caso(
  "M2 la guarda de 20261004213000 se detiene si la puerta todavía NO conoce a las terminales (la lectura les daría NULL), sin tocar la función",
  `${PUERTA_SIN_TERMINAL}
   select md5(prosrc) as m0 from pg_proc where oid = ${OID} \\gset
   select pg_temp.intento($migracion$${MIGRACION_ANTERIOR}$migracion$) as intento \\gset
   select (:'intento' like 'P0001|La puerta retail.fn_tiene_acceso_retail() todavía no reconoce a las terminales%') || ',' ||
          (select md5(prosrc) = :'m0' from pg_proc where oid = ${OID});`,
  "true,true"
);

{
  const md5Cabecera = MIGRACION.match(/→ `([0-9a-f]{32})` \(el cuerpo de este archivo/)?.[1] ?? "(sin md5 en la cabecera)";
  caso(
    "M3 la huella que la cabecera manda verificar es la que deja este archivo sobre el cuerpo de 20261004213000 (la que se pegó el 2026-10-05)",
    // Primero el cuerpo de 20261004213000: la huella es la de ESTE archivo sobre él, no la de lo que cualquier migración posterior le
    // haya parchado (20261010232000 le suma el filtro de familias apagadas; sin esto, este caso se ponía en rojo con cada parche nuevo).
    `${MIGRACION_ANTERIOR}\n${MIGRACION}\nselect md5(prosrc) from pg_proc where oid = ${OID};`,
    md5Cabecera
  );
}
caso(
  "M4 es anclada: un cambio que la función viva tiene en OTRO lugar (a mano, u otra migración) se conserva, y los dos filtros quedan",
  `${MIGRACION_ANTERIOR.split("c_dias constant integer := 14;").join("c_dias constant integer := 14;  -- cambio hecho a mano en la base viva")}
   ${MIGRACION}
   select concat_ws(',', prosrc like '%-- cambio hecho a mano en la base viva%',
     (length(prosrc) - length(replace(prosrc, $t$p.estado in ('pendiente', 'cerrada_sin_prenda')$t$, ''))) / length($t$p.estado in ('pendiente', 'cerrada_sin_prenda')$t$),
     position($t$p.estado = 'pendiente'$t$ in prosrc) = 0)
     from pg_proc where oid = ${OID};`,
  "t,2,t"
);
caso(
  "M5 sobre la función de HOY (con los parches posteriores, como el filtro de familias apagadas de 20261010232000), volver a pegar este archivo no cambia nada",
  `select md5(prosrc) as m0 from pg_proc where oid = ${OID} \\gset
   ${MIGRACION}
   select concat_ws(',', (select md5(prosrc) = :'m0' from pg_proc where oid = ${OID}),
     (select prosrc like '%fn_categoria_entra_a_motores%' from pg_proc where oid = ${OID}));`,
  "t,t"
);
caso(
  "M6 si la función cambió JUSTO donde se ancla (alguien tocó un filtro), se detiene sin tocar nada: hay que mirarla antes",
  `${MIGRACION_ANTERIOR.replace("        and p.estado = 'pendiente'", "        and p.estado = any (array['pendiente'])")}
   select md5(prosrc) as m0 from pg_proc where oid = ${OID} \\gset
   select pg_temp.intento($migracion$${MIGRACION}$migracion$) as intento \\gset
   select concat_ws(',', :'intento' like 'P0001|retail.fn_piso_plan_lectura(uuid) cambió desde que se escribió esta migración%',
     (select md5(prosrc) = :'m0' from pg_proc where oid = ${OID}));`,
  "t,t"
);
caso(
  "M7 el orden con el parche de familias (20261010232000) no importa: antes o después de él, la función queda letra por letra igual (el CI aplica las migraciones de un PR después de las de main)",
  `${DESHACER_BAJO_EL_TOPE}\n${DESHACER_UNA_PASADA_DEMANDA}\n${DESHACER_CANAL}\n${DESHACER_CLAURE}\n${MIGRACION_ANTERIOR}\n${MIGRACION}\n${MIGRACION_FAMILIAS}
   select md5(prosrc) as primero_esta from pg_proc where oid = ${OID} \\gset
   ${MIGRACION_ANTERIOR}\n${MIGRACION_FAMILIAS}\n${MIGRACION}
   select concat_ws(',', (select md5(prosrc) = :'primero_esta' from pg_proc where oid = ${OID}),
     (select prosrc like '%fn_categoria_entra_a_motores%' from pg_proc where oid = ${OID}),
     (select (length(prosrc) - length(replace(prosrc, $t$p.estado in ('pendiente', 'cerrada_sin_prenda')$t$, ''))) / length($t$p.estado in ('pendiente', 'cerrada_sin_prenda')$t$)
        from pg_proc where oid = ${OID}));`,
  "t,t,2"
);

// ===========================================================================
// N. NÚMEROS: ~800 unidades y ~150 ventas
// ===========================================================================

const medicion = caso(
  "N1 ~800 unidades (160 tallas × 5) y 150 ventas (110 escaneadas + 40 anotadas): una lectura completa, fn_existencias_base una vez, y el tiempo (mediana de 7)",
  `select count(pg_temp.prenda('PP-N-' || k, :'cat', (array['S','M','L','XL'])[1 + k % 4], case when k % 3 = 0 then :'otro_color' else :'neutro' end))
     as _p from generate_series(1, 160) k \\gset
   create temp table pp_vs as select id from retail.variantes where sku like 'PP-N-%';
   select count(pg_temp.stock(id, 2, 3)) as _s from pp_vs \\gset
   select count(pg_temp.vende(v.id, 1, pg_temp.dia(k % 14)))
     as _v from generate_series(1, 110) k cross join lateral (select id from pp_vs order by id offset (k * 7) % 160 limit 1) v \\gset
   select count(pg_temp.anota(:'cat', (select id from retail.tallas where valor = (array['S','M','L','XL'])[1 + k % 4]),
                              case when k % 2 = 0 then :'otro_color' else :'neutro' end, pg_temp.dia(k % 14)))
     as _a from generate_series(1, 40) k \\gset
   set local track_functions = 'all';
   select retail.fn_piso_plan_lectura(:'sede') is not null as _1 \\gset
   select (select calls from pg_stat_xact_user_functions where schemaname = 'retail' and funcname = 'fn_existencias_base') as llamadas \\gset
   create temp table pp_t (ms numeric);
   do $$ declare t0 timestamptz; j jsonb; begin
     for k in 1..7 loop
       t0 := clock_timestamp();
       j := retail.fn_piso_plan_lectura(current_setting('pp.sede')::uuid);
       insert into pp_t values (extract(epoch from clock_timestamp() - t0) * 1000);
     end loop; end $$;
   select concat_ws(',',
     (select sum((t ->> 'piso_libre')::int + (t ->> 'almacen_libre')::int) from jsonb_array_elements(pg_temp.lee(:'sede') -> 'tallas') t),
     pg_temp.total_ventas(:'sede'), :llamadas,
     (select round(percentile_cont(0.5) within group (order by ms)::numeric, 1) from pp_t));`,
  (s) => {
    const [unidades, ventas, llamadas, ms] = s.split(",");
    console.log(`    → ${unidades} unidades, ${ventas} ventas, fn_existencias_base ${llamadas} vez, mediana ${ms} ms`);
    return unidades === "800" && ventas === "150" && llamadas === "1" && Number(ms) < 2000;
  }
);

console.log(`\n${casos - fallas}/${casos} casos en verde${fallas ? ` — ${fallas} en rojo` : ""} (base: ${BASE})`);
process.exit(fallas ? 1 : 0);
