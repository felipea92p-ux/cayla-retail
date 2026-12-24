#!/usr/bin/env node
/**
 * «Bajo el tope» (ADR-0762; migraciones 20261223030000 y 20261223031000): las siete lecturas de análisis que rozaban el corte de
 * 8 s responden EXACTAMENTE lo mismo que antes de reescribirlas.
 *
 * QUÉ PRUEBA
 *   T0  Forma. La base tiene las dos migraciones (el md5 del cuerpo vivo de cada función es el que nombra su candado), «la de antes»
 *       que arma esta prueba es de verdad la de main (su md5 es el md5 de main del candado), la nueva conserva su firma y sus
 *       permisos (security definer, volatilidad, quién la ejecuta), y el plan de campaña planifica siempre a la medida.
 *   H   `fn_historial_prenda`: las mismas filas que la de antes (el cuerpo de 20261006180000) para una prenda con cambios en el modelo
 *       y en sus tallas, una fila «eliminado», filas de costo, una excepción de temporada por color y el ledger de OTRA prenda en
 *       medio; como líder, como integrante sin el dinero de compras (no ve el costo) y con él (lo ve), y desde una terminal; y para
 *       una prenda sin historia y una que no existe. LA PUERTA, que sí cambia a propósito: sin sesión y con cuatro cuentas sin acceso a
 *       Retail (persona solo de Dynamic, alta pendiente, cesada, sin persona) no sale ninguna fila.
 *   R   `fn_rendimiento_serie` y `fn_rendimiento_persona_dias`: en la sede donde opera CLAURE y en una sin ella, con las ventanas que
 *       manda la pantalla (el mes y los dos meses), el día de hoy solo, y los bordes del arranque de la cuenta de CLAURE.
 *   A   `fn_analisis_sede`: las dos sedes, con una familia apagada, una prenda sin categoría, un cambio, una devolución, una línea de
 *       cuarentena liquidada y una venta online.
 *   P   `fn_plan_compra`: tres campañas (una que empieza dentro de los últimos 90 días, una de hace más de 90 y una futura) y la
 *       vigente sin argumento. Sus listas no llevan `order by`: se comparan como conjuntos (la web las lee a un mapa por categoría).
 *   D   `fn_demanda_sede`: 28 días (lo que manda la pantalla), 120 y 1; con grupos sin talla ni color (la llave con vacíos), lo
 *       anotado «sin registrar», lo pedido que no había y la familia apagada.
 *   F   `fn_frescura_sede`: 120 días (lo que manda la pantalla), 30 y 1; con carga inicial y su bajada en el mismo instante, lote,
 *       producción inventariada y sin inventariar, traslado directo al piso desde otra sede, el pedido que sube al piso y se aparta
 *       en el mismo instante (no es exhibición), dos entradas a la vez con una apartada, la liberación sin entrega (sí es exhibición) y
 *       con entrega (no), retiro, ajuste, devolución a cuarentena y temporadas por modelo, por color y por categoría.
 *   Cada comparación va como líder y como integrante (con los módulos de esas pantallas en su rol y sin ellos), y —si la base trae
 *   tiendas con datos de antes— también sobre ellas (`--tiendas`, ver USO).
 *   LA FAMILIA APAGADA (ADR-0377) se afirma además de frente: la bolsa de la escena no sale en ninguna de las lecturas nuevas.
 *
 *   CONTROL. Para cada función se rompe A PROPÓSITO, dentro de la transacción, la regla que se reescribió (se quita la exclusión de
 *   CLAURE, se enciende la familia apagada, se ignora lo apartado al instante, se deja ver el costo…) y se exige que la comparación
 *   salga DISTINTA. Si un control no detecta la rotura, la escena dejó de ejercitar esa regla y la prueba falla.
 *
 * CÓMO. Mismo patrón que `mi_sesion.mjs`: cada caso en UNA transacción con ROLLBACK (y con `statement_timeout` de 120 s: una
 * consulta colgada no puede tomar el contenedor que comparten las demás sesiones); la sesión se simula con `request.jwt.claims`.
 * «La de antes» se arma ahí mismo: se leen los reemplazos anclados de las dos migraciones y se aplican al revés sobre la definición
 * viva, con otro nombre (`…_vieja`); el historial, que se reescribió entero, sale de su migración original. Las fechas son todas
 * relativas a hoy (`.claude/rules/pruebas.md`).
 *
 * SI UNA MIGRACIÓN POSTERIOR CAMBIA UNA DE LAS SIETE, esta prueba sale roja en T0 (el cuerpo vivo ya no es el de ADR-0762) y hay que
 * deshacer ese cambio al principio de cada caso, en `VIEJAS`, antes de armar «la de antes»: igual que hacen las demás suites con un
 * parche más nuevo (`_deshacer_0762.mjs`, las listas `DESHACER_*` de Frescura).
 *
 * USO
 *   node scripts/pruebas/analisis_bajo_el_tope.mjs                  → contra la base `postgres` del stack local
 *   node scripts/pruebas/analisis_bajo_el_tope.mjs --base cayla_x   → contra otra base del mismo contenedor
 *   … --solo H,F   → solo esos casos (T0, H, R, A, P, D, F: en una copia con volumen el plan de campaña tarda, porque lee toda la red)
 *   … --ver        → imprime cada comparación con sus dos huellas (para ver cuál difiere)
 *   … --tiendas todas | ninguna | chicas   → además de la escena, compara sobre las tiendas que la base ya trae: `chicas` (por
 *       defecto) solo las de menos de 5.000 filas de stock (en una copia con un año de volumen, la función de antes tarda minutos
 *       por tienda); `todas`, todas; `ninguna`, solo la escena.
 *   … --volver-atras   → no prueba nada: imprime el SQL que deja las siete como estaban antes de ADR-0762 (para pegarlo si hiciera falta)
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const BASE = arg("--base", "postgres");
const TIENDAS = arg("--tiendas", "chicas");
/** `--solo H,F`: corre solo esos casos (T0, H, R, A, P, D, F). `--ver`: imprime cada comparación con sus dos huellas. */
const SOLO = arg("--solo", "").split(",").filter(Boolean);
const VER = process.argv.includes("--ver");
const leer = (n) => readFileSync(join(RAIZ, "supabase", "migrations", n), "utf8");

const ARCHIVO_1 = "20261223030000_analisis_bajo_el_tope_historial_y_frescura.sql";
const ARCHIVO_2 = "20261223031000_analisis_bajo_el_tope_rendimiento_analisis_plan_y_demanda.sql";
const M1 = leer(ARCHIVO_1);
const M2 = leer(ARCHIVO_2);
const M_HISTORIAL = leer("20261006180000_historial_de_la_prenda.sql");

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}

// ───────────────────────── Lo que dicen las migraciones ─────────────────────────

/** Los reemplazos anclados de las dos migraciones, en el orden en que se aplican: `[{ firma, viejo, nuevo }]`. */
const REEMPLAZOS = [
  ...[...M1.matchAll(/reemplazar_anclado\(\s*'([^']+)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$n\$([\s\S]*?)\$n\$\s*\)/g)],
  ...[...M2.matchAll(/pg_temp\.reemplazar\('([^']+)',\n\$v\$([\s\S]*?)\$v\$,\n\$n\$([\s\S]*?)\$n\$,\n\d+\);/g)],
].map((m) => ({ firma: m[1], viejo: m[2], nuevo: m[3] }));

/** Las siete funciones: su firma, sus argumentos (para el permiso) y cómo se llaman «la de antes» y la viva. */
const FUNCIONES = [
  { clave: "historial", firma: "retail.fn_historial_prenda(uuid)" },
  { clave: "frescura", firma: "retail.fn_frescura_sede(uuid, integer)" },
  { clave: "serie", firma: "retail.fn_rendimiento_serie(uuid, date, date)" },
  { clave: "persona_dias", firma: "retail.fn_rendimiento_persona_dias(uuid, date, date)" },
  { clave: "analisis", firma: "retail.fn_analisis_sede(uuid)" },
  { clave: "plan", firma: "retail.fn_plan_compra(uuid)" },
  { clave: "demanda", firma: "retail.fn_demanda_sede(uuid, integer)" },
].map((f) => ({ ...f, nombre: f.firma.slice(0, f.firma.indexOf("(")), args: f.firma.slice(f.firma.indexOf("(")) }));

/** Los md5 que nombra el candado de cada función: `{ main, nuevo }` (el historial acepta además el de producción, sin comentarios). */
function md5DelCandado(firma) {
  const literal = firma.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const lista = M1.match(new RegExp(`\\('${literal}', array\\['([0-9a-f]{32})', '([0-9a-f]{32})'`));
  const par = M2.match(new RegExp(`\\('${literal}', '([0-9a-f]{32})', '([0-9a-f]{32})'\\)`));
  const m = lista ?? par;
  if (!m) throw new Error(`No encontré el candado de ${firma} en las migraciones.`);
  return { main: m[1], nuevo: m[2] };
}

/** El `create function` original del historial (20261006180000), con otro nombre. */
const HISTORIAL_DE_ANTES = (() => {
  const i = M_HISTORIAL.indexOf("create function retail.fn_historial_prenda(");
  const f = M_HISTORIAL.indexOf("\n$$;", i);
  if (i < 0 || f < 0) throw new Error("No encontré fn_historial_prenda en 20261006180000.");
  return M_HISTORIAL.slice(i, f + 4).replace("retail.fn_historial_prenda(", "retail.fn_historial_prenda_vieja(");
})();

/**
 * El historial para `--volver-atras`: la consulta de antes CON la puerta de 20261223030000. Se vuelve atrás por lentitud, no para
 * devolverle el historial a quien no tiene acceso a Retail. Su md5 está en el candado, para poder pegar la migración otra vez.
 */
const HISTORIAL_PARA_VOLVER = (() => {
  const puerta = "       and (select retail.fn_tiene_acceso_retail())\n";
  const sql = HISTORIAL_DE_ANTES.replace("create function retail.fn_historial_prenda_vieja(", "create or replace function retail.fn_historial_prenda(")
    .replace("       and h.campo <> 'eliminado'\n", (linea) => linea + puerta)
    .replace("     where p.id = p_producto_id\n", (linea) => linea + puerta);
  if (sql.split(puerta).length !== 3) throw new Error("La puerta no entró en las dos lecturas del historial de antes (ledger y nacimiento).");
  return sql;
})();
const md5DelCuerpo = (sql) => {
  const inicio = sql.indexOf("$$") + 2;
  return createHash("md5").update(sql.slice(inicio, sql.indexOf("$$", inicio)), "utf8").digest("hex");
};

/**
 * El SQL que crea `<función>_vieja` para las siete, dentro de la transacción del caso: los reemplazos de la migración aplicados al
 * revés (el último primero) sobre la definición viva. Como dueño (`reset role`), y `authenticated` las puede ejecutar.
 */
const VIEJAS = `
reset role;
${HISTORIAL_DE_ANTES}
do $viejas$
declare v text;
begin
${FUNCIONES.filter((f) => f.clave !== "historial")
  .map((f) => {
    const pasos = REEMPLAZOS.filter((r) => r.firma === f.firma).reverse();
    if (!pasos.length) throw new Error(`No encontré los reemplazos de ${f.firma}.`);
    return `  v := pg_get_functiondef('${f.firma}'::regprocedure);
${pasos.map((p) => `  if position($n$${p.nuevo}$n$ in v) = 0 then raise exception 'El cuerpo vivo de ${f.nombre} no tiene el reemplazo de ADR-0762: o falta pegar sus dos migraciones, o una posterior cambió la función y hay que deshacerla antes (cabecera de esta prueba).'; end if;\n  v := replace(v, $n$${p.nuevo}$n$, $v$${p.viejo}$v$);`).join("\n")}
  execute replace(v, '${f.nombre}(', '${f.nombre}_vieja(');`;
  })
  .join("\n")}
end
$viejas$;
${FUNCIONES.map((f) => `grant execute on function ${f.nombre}_vieja${f.args} to authenticated;`).join("\n")}
`;

/**
 * `--volver-atras`: imprime el SQL que deja las siete como estaban antes de ADR-0762 y termina, sin tocar ninguna base. Sale de las mismas
 * migraciones (los reemplazos al revés y el historial original con su puerta), se pega de una vez y aborta si algo no quedó con su md5.
 */
if (process.argv.includes("--volver-atras")) {
  const parchadas = FUNCIONES.filter((f) => f.clave !== "historial");
  console.log(`-- Vuelta atrás de ADR-0762 (20261223030000 y 20261223031000): las siete lecturas, con el cuerpo de antes. Una sola ejecución.
set search_path = retail, public, extensions;
set lock_timeout = '3s';
${HISTORIAL_PARA_VOLVER}
do $volver$
declare v text;
begin
${parchadas
  .map(
    (f) => `  v := pg_get_functiondef('${f.firma}'::regprocedure);
${REEMPLAZOS.filter((r) => r.firma === f.firma)
  .reverse()
  .map((p) => `  v := replace(v, $n$${p.nuevo}$n$, $v$${p.viejo}$v$);`)
  .join("\n")}
  execute v;`,
  )
  .join("\n")}
end
$volver$;
alter function retail.fn_plan_compra(uuid) reset plan_cache_mode;
do $comprobar$
begin
${FUNCIONES.map(
  (f) => `  if (select md5(p.prosrc) from pg_proc p where p.oid = '${f.firma}'::regprocedure) <> '${f.clave === "historial" ? md5DelCuerpo(HISTORIAL_PARA_VOLVER) : md5DelCandado(f.firma).main}' then
    raise exception '${f.nombre} no volvió al cuerpo de antes de ADR-0762: no se cambió nada.';
  end if;`,
).join("\n")}
end
$comprobar$;
reset lock_timeout;
select 'ADR-0762 · VUELTA ATRÁS HECHA: las siete lecturas quedaron como estaban (el historial, con su puerta)' as resultado;`);
  process.exit(0);
}

// ───────────────────────── La escena ─────────────────────────

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante (seed)
const CENTINELA = "22222222-2222-4222-8222-222222222222"; // «Prenda sin registrar» (ADR-0179)
const como = (auth) => `set local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n`;
const sinSesion = `set local request.jwt.claim.sub = '';\nset local request.jwt.claims = '';\n`;

/** Una hora de Lima, `dias` días antes de hoy. */
const LIMA = (dias, hora) => `((:'hoy'::date - ${dias}) + time '${hora}')::timestamp at time zone 'America/Lima'`;

/**
 * Dos tiendas nuevas (A con CLAURE desde hace 10 días; B sin ella), un catálogo chico y la historia que ejercita cada regla que las
 * migraciones reescribieron. Se inserta con los disparadores apagados (es historia ya ocurrida, como en `lineas_de_claure.mjs`): el
 * stock se escribe a mano.
 *   A1 A2 (modelo PA, color 1) y A3 (PA, color 2): de CLAURE.   B1 (PB, color 1) y B2 (PB, sin color ni talla): de CAYLA.
 *   K1: una bolsa, de una familia APAGADA.   N1: una prenda sin categoría.   X1: un producto de prueba.
 *   S1: el pedido de otra sede que sube al piso y se aparta en el mismo instante; después se libera SIN entregarse.
 *   E1: lo mismo, pero se libera y se entrega (se cobra a los 3 minutos); y dos más que entran en dos filas a la vez que una se aparta.
 */
const ESCENA = `
set local timezone = 'UTC';
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz, fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
select (now() at time zone 'America/Lima')::date::text as hoy \\gset
select gen_random_uuid() as s, gen_random_uuid() as t, gen_random_uuid() as sp, gen_random_uuid() as sa, gen_random_uuid() as sc,
       gen_random_uuid() as tp, gen_random_uuid() as ta, gen_random_uuid() as cat_p, gen_random_uuid() as cat_b,
       gen_random_uuid() as pa, gen_random_uuid() as pb, gen_random_uuid() as pk, gen_random_uuid() as pn, gen_random_uuid() as px,
       gen_random_uuid() as ps, gen_random_uuid() as pe \\gset
select gen_random_uuid() as a1, gen_random_uuid() as a2, gen_random_uuid() as a3, gen_random_uuid() as b1, gen_random_uuid() as b2,
       gen_random_uuid() as k1, gen_random_uuid() as n1, gen_random_uuid() as x1, gen_random_uuid() as s1, gen_random_uuid() as e1,
       gen_random_uuid() as lote, gen_random_uuid() as prod_si, gen_random_uuid() as prod_no, gen_random_uuid() as dev,
       gen_random_uuid() as plan_hoy, gen_random_uuid() as plan_viejo, gen_random_uuid() as plan_futuro, gen_random_uuid() as rol \\gset
select id as felipe_p from public.personas where auth_user_id = '${FELIPE}' \\gset
select id as mica_p from public.personas where auth_user_id = '${MICAELA}' \\gset
select id as cayla from retail.empresas where clave = 'cayla' \\gset
select id as claure from retail.empresas where clave = 'claure' \\gset
select codigo as fam from retail.familias where entra_a_motores order by codigo limit 1 \\gset
select codigo as c1 from retail.colores where familia_color is not null order by codigo limit 1 \\gset
select codigo as c2 from retail.colores where familia_color is not null order by codigo offset 1 limit 1 \\gset
select id as t_m from retail.tallas order by valor, id limit 1 \\gset
select id as t_l from retail.tallas order by valor, id offset 1 limit 1 \\gset
select proveedor_id as prov from retail.marca_proveedores order by created_at limit 1 \\gset
select id as taller from retail.ubicaciones where tipo = 'taller' order by nombre limit 1 \\gset
-- Ids de venta e ítem previsibles: v01…v27 y su ítem i01…i27 (el ticket mixto v01 lleva además i51).
select ${Array.from({ length: 27 }, (_, k) => `gen_random_uuid() as v${String(k + 1).padStart(2, "0")}, gen_random_uuid() as i${String(k + 1).padStart(2, "0")}`).join(", ")}, gen_random_uuid() as i51 \\gset

set local session_replication_role = replica;

insert into retail.ubicaciones (id, nombre, tipo, activo) values (:'s', 'ZZ Tope A', 'tienda', true), (:'t', 'ZZ Tope B', 'tienda', true);
insert into retail.sububicaciones (id, ubicacion_id, nombre, tipo) values
  (:'sp', :'s', 'Piso de venta', 'piso_venta'), (:'sa', :'s', 'Almacén de tienda', 'almacen_tienda'), (:'sc', :'s', 'Cuarentena', 'cuarentena'),
  (:'tp', :'t', 'Piso de venta', 'piso_venta'), (:'ta', :'t', 'Almacén de tienda', 'almacen_tienda');
insert into retail.empresa_sedes (empresa_id, ubicacion_id) values (:'cayla', :'s'), (:'cayla', :'t'), (:'claure', :'s');
update retail.empresas set activo = true, cuenta_corriente_desde = :'hoy'::date - 10 where id = :'claure';

insert into retail.familias (codigo, nombre, entra_a_motores) values ('zz_tope_empaque', 'ZZ Tope empaque', false);
insert into retail.categorias (id, nombre, familia, activo, temporada) values
  (:'cat_p', 'ZZ Tope polos', :'fam', true, 'clasico'), (:'cat_b', 'ZZ Tope bolsas', 'zz_tope_empaque', true, null);
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat_p', :'t_m'), (:'cat_p', :'t_l'), (:'cat_b', :'t_m');

insert into retail.productos (id, referencia, categoria_id, empresa_id, temporada, es_prueba, created_at) values
  (:'pa', 'ZZ Tope PA', :'cat_p', :'claure', 'invierno', false, now() - interval '110 days'),
  (:'pb', 'ZZ Tope PB', :'cat_p', :'cayla', null, false, now() - interval '110 days'),
  (:'pk', 'ZZ Tope bolsa', :'cat_b', :'cayla', null, false, now() - interval '110 days'),
  (:'pn', 'ZZ Tope sin categoría', null, :'cayla', null, false, now() - interval '110 days'),
  (:'px', 'ZZ Tope de prueba', :'cat_p', :'cayla', null, true, now() - interval '110 days'),
  (:'ps', 'ZZ Tope pedido sin entrega', :'cat_p', :'cayla', null, false, now() - interval '110 days'),
  (:'pe', 'ZZ Tope pedido entregado', :'cat_p', :'cayla', null, false, now() - interval '110 days');
insert into retail.producto_color_temporadas (producto_id, color_codigo, temporada) values (:'pa', :'c2', 'verano');
insert into retail.variantes (id, producto_id, color_codigo, talla_id, sku, codigo, precio, costo, activo, created_at) values
  (:'a1', :'pa', :'c1', :'t_m', 'ZZTOPE-A1', 'ZZTOPE-A1', 100, 40, true, now() - interval '110 days'),
  (:'a2', :'pa', :'c1', :'t_l', 'ZZTOPE-A2', 'ZZTOPE-A2', 100, 40, false, now() - interval '110 days'),
  (:'a3', :'pa', :'c2', :'t_m', 'ZZTOPE-A3', 'ZZTOPE-A3', 120, 50, true, now() - interval '110 days'),
  (:'b1', :'pb', :'c1', :'t_m', 'ZZTOPE-B1', 'ZZTOPE-B1', 80, 30, true, now() - interval '110 days'),
  (:'b2', :'pb', null, null, 'ZZTOPE-B2', 'ZZTOPE-B2', 80, 30, true, now() - interval '110 days'),
  (:'k1', :'pk', :'c1', :'t_m', 'ZZTOPE-K1', 'ZZTOPE-K1', 1, 0.2, true, now() - interval '110 days'),
  (:'n1', :'pn', :'c1', :'t_m', 'ZZTOPE-N1', 'ZZTOPE-N1', 60, 20, true, now() - interval '110 days'),
  (:'x1', :'px', :'c1', :'t_m', 'ZZTOPE-X1', 'ZZTOPE-X1', 60, 20, true, now() - interval '110 days'),
  (:'s1', :'ps', :'c2', :'t_m', 'ZZTOPE-S1', 'ZZTOPE-S1', 90, 35, true, now() - interval '110 days'),
  (:'e1', :'pe', :'c2', :'t_m', 'ZZTOPE-E1', 'ZZTOPE-E1', 90, 35, true, now() - interval '110 days');

-- De dónde llegó: un lote, una orden del Taller que SIGUE inventariada y una que no llegó a inventariarse.
insert into retail.lotes (id, ubicacion_id, proveedor_id, fecha_recepcion) values (:'lote', :'s', :'prov', now() - interval '80 days');
insert into retail.producciones (id, ubicacion_id, producto_id, cantidad_plan, estado, cantidad_buenas, inventariado_at) values
  (:'prod_si', :'taller', :'pa', 6, 'terminada', 6, now() - interval '60 days');
insert into retail.producciones (id, ubicacion_id, producto_id, cantidad_plan, estado) values (:'prod_no', :'taller', :'pb', 5, 'en_proceso');

-- El libro de la tienda A (y lo poco de la B). Cada bloque es una transacción de la vida real: comparte su hora exacta.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, ubicacion_destino_id, sububicacion_destino_id, tipo, cantidad, motivo, lote_id, produccion_id, created_at) values
  -- Hace 100 días: la carga inicial (al almacén y directo al piso) y la bajada de A1 en el mismo instante.
  (:'a1', :'s', :'sa', null, null, 'entrada', 30, 'carga_inicial', null, null, now() - interval '100 days'),
  (:'a1', :'s', :'sa', :'s', :'sp', 'traslado', 20, 'movimiento_interno', null, null, now() - interval '100 days'),
  (:'b1', :'s', :'sp', null, null, 'entrada', 12, 'carga_inicial', null, null, now() - interval '100 days'),
  (:'b2', :'s', :'sp', null, null, 'entrada', 5, 'carga_inicial', null, null, now() - interval '100 days'),
  (:'k1', :'s', :'sp', null, null, 'entrada', 40, 'carga_inicial', null, null, now() - interval '100 days'),
  (:'n1', :'s', :'sp', null, null, 'entrada', 6, 'carga_inicial', null, null, now() - interval '100 days'),
  (:'x1', :'s', :'sp', null, null, 'entrada', 3, 'carga_inicial', null, null, now() - interval '100 days'),
  (:'b1', :'t', :'tp', null, null, 'entrada', 9, 'carga_inicial', null, null, now() - interval '105 days'),
  (:'a1', :'t', :'tp', null, null, 'entrada', 4, 'carga_inicial', null, null, now() - interval '105 days'),
  (:'s1', :'t', :'ta', null, null, 'entrada', 3, 'carga_inicial', null, null, now() - interval '105 days'),
  (:'e1', :'t', :'ta', null, null, 'entrada', 3, 'carga_inicial', null, null, now() - interval '105 days'),
  -- Hace 80 y 79 días: A2 llega por lote al almacén y baja al piso.
  (:'a2', :'s', :'sa', null, null, 'entrada', 8, 'recepcion', :'lote', null, now() - interval '80 days'),
  (:'a2', :'s', :'sa', :'s', :'sp', 'traslado', 3, 'movimiento_interno', null, null, now() - interval '79 days'),
  -- Hace 60 y 59 días: A3 llega del Taller (orden inventariada) y baja; B1 «llega» de una orden que no se inventarió.
  (:'a3', :'s', :'sa', null, null, 'entrada', 6, 'produccion', null, :'prod_si', now() - interval '60 days'),
  (:'b1', :'s', :'sa', null, null, 'entrada', 5, 'produccion', null, :'prod_no', now() - interval '60 days'),
  (:'a3', :'s', :'sa', :'s', :'sp', 'traslado', 2, 'movimiento_interno', null, null, now() - interval '59 days'),
  -- Hace 50 días: los dos pedidos de la tienda B suben al piso de A y se apartan EN EL MISMO INSTANTE.
  (:'s1', :'t', :'ta', :'s', :'sp', 'traslado', 1, 'traslado_directo', null, null, now() - interval '50 days'),
  (:'s1', :'s', :'sp', null, null, 'apartado', 1, 'apartado', null, null, now() - interval '50 days'),
  (:'e1', :'t', :'ta', :'s', :'sp', 'traslado', 1, 'traslado_directo', null, null, now() - interval '50 days'),
  (:'e1', :'s', :'sp', null, null, 'apartado', 1, 'apartado', null, null, now() - interval '50 days'),
  -- Hace 48 días: dos E1 entran al piso en DOS filas de la misma transacción y una se aparta ahí mismo. La regla mira cada fila por
  -- separado (1 no es más que 1): no es exhibición. Sumadas (2 es más que 1), lo sería.
  (:'e1', :'s', :'sp', null, null, 'entrada', 1, 'recepcion', null, null, now() - interval '48 days'),
  (:'e1', :'s', :'sp', null, null, 'entrada', 1, 'recepcion', null, null, now() - interval '48 days'),
  (:'e1', :'s', :'sp', null, null, 'apartado', 1, 'apartado', null, null, now() - interval '48 days'),
  -- Hace 45 días: S1 se libera sin entregarse (queda colgado: desde aquí es exhibición).
  (:'s1', :'s', :'sp', null, null, 'liberacion_apartado', 1, 'liberacion', null, null, now() - interval '45 days'),
  -- Hace 40 días: un conteo sube B1 y baja N1.
  (:'b1', :'s', :'sp', null, null, 'ajuste', 2, 'conteo', null, null, now() - interval '40 days'),
  (:'n1', :'s', :'sp', null, null, 'ajuste', -1, 'conteo', null, null, now() - interval '40 days'),
  -- Hace 20 días: una devolución dañada entra a la cuarentena. Hace 10: se retira una A2 del piso.
  (:'a1', :'s', :'sc', null, null, 'entrada', 1, 'devolucion', null, null, now() - interval '20 days'),
  (:'a2', :'s', :'sp', :'s', :'sa', 'traslado', 1, 'movimiento_interno', null, null, now() - interval '10 days'),
  -- Hace 5 días: llegan 2 B1 de la tienda B directo al piso. Hace 3: se aparta una A1 en el piso.
  (:'b1', :'t', :'tp', :'s', :'sp', 'traslado', 2, 'traslado_directo', null, null, now() - interval '5 days'),
  (:'a1', :'s', :'sp', null, null, 'apartado', 1, 'apartado', null, null, now() - interval '3 days');
-- E1 se libera hace 2 días a las 11:00 de Lima y se cobra a las 11:03: una entrega, no una clienta que no vino.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at) values
  (:'e1', :'s', :'sp', 'liberacion_apartado', 1, 'liberacion', ${LIMA(2, "11:00")});

-- Las ventas. La hora es de Lima. asesora: Felipe, Micaela o nadie.
insert into retail.ventas (id, ubicacion_id, created_at, estado, asesora_id, usuario_id, canal, es_prueba, descuento_pct) values
  (:'v01', :'s', ${LIMA(0, "00:10")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v02', :'s', ${LIMA(3, "10:00")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v03', :'s', ${LIMA(12, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v04', :'s', ${LIMA(10, "00:30")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v05', :'s', ${LIMA(11, "23:30")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v06', :'t', ${LIMA(0, "00:20")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v07', :'s', ${LIMA(0, "00:30")}, 'completada', null, :'felipe_p', 'tienda', false, 0),
  (:'v08', :'s', ${LIMA(0, "00:40")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v09', :'s', ${LIMA(2, "10:00")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v10', :'s', ${LIMA(1, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v11', :'s', ${LIMA(1, "11:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v13', :'s', ${LIMA(1, "12:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v14', :'s', ${LIMA(1, "12:10")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v15', :'s', ${LIMA(1, "12:20")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v16', :'s', ${LIMA(1, "12:30")}, 'completada', :'mica_p', :'mica_p', 'tienda', true, 0),
  (:'v17', :'s', ${LIMA(25, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v18', :'s', ${LIMA(40, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 10),
  (:'v19', :'s', ${LIMA(95, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v20', :'s', ${LIMA(135, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v21', :'s', ${LIMA(1, "13:00")}, 'completada', :'felipe_p', :'felipe_p', 'online', false, 0),
  (:'v22', :'s', ${LIMA(6, "10:00")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v23', :'s', ${LIMA(2, "11:03")}, 'completada', :'mica_p', :'mica_p', 'tienda', false, 0),
  (:'v24', :'s', ${LIMA(4, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v25', :'s', ${LIMA(8, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v26', :'t', ${LIMA(7, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0),
  (:'v27', :'s', ${LIMA(130, "10:00")}, 'completada', :'felipe_p', :'felipe_p', 'tienda', false, 0);
insert into retail.ventas (id, ubicacion_id, created_at, estado, anulado_en, motivo_anulacion, asesora_id) values
  (:'v12', :'s', ${LIMA(0, "00:50")}, 'anulada', now(), 'Prueba ADR-0762', :'felipe_p');
--   i01 A hoy, ticket mixto ........ CLAURE        i51 el mismo ticket, B ×2 ............ CAYLA
--   i02 A hace 3 días, devuelta .... CLAURE        i03 A2 hace 12 días (antes del arranque) CAYLA
--   i04 A el día del arranque 00:30  CLAURE        i05 A la víspera 23:30 ............... CAYLA
--   i06 A en la tienda B ........... CAYLA         i07 B, pero salió como de CLAURE ...... CLAURE
--   i08 A, pero salió como de CAYLA  CAYLA         i09 A hace 2 días, cambiada por B ..... CLAURE
--   i10 anotada «sin registrar» (polo)             i11 anotada «sin registrar» (bolsa: familia apagada)
--   i12 A, venta anulada             i13 la bolsa  i14 sin categoría   i15 producto de prueba   i16 venta de prueba
--   i17 B con rebaja en la línea     i18 B con rebaja en el ticket (fuera de los 30 días)   i19 B hace 95 días   i20 B hace 135
--   i21 B, venta online              i22 B2 (sin talla ni color)   i23 E1, la entrega   i24 B de cuarentena liquidada
--   i25 A3 hace 8 días ............. CLAURE        i26 B en la tienda B hace 7 días
--   i27 A hace 130 días (dentro de la campaña vieja; de CAYLA mientras CLAURE haya arrancado hace 10 días)
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, costo_unitario, descuento_unitario, motivo_descuento, motivo_descuento_detalle) values
  (:'i01', :'v01', :'a1', 1, 100, 40, 0, null, null), (:'i51', :'v01', :'b1', 2, 80, 30, 0, null, null),
  (:'i02', :'v02', :'a1', 1, 100, 40, 0, null, null), (:'i03', :'v03', :'a2', 1, 100, 40, 0, null, null),
  (:'i04', :'v04', :'a1', 1, 100, 40, 0, null, null), (:'i05', :'v05', :'a1', 1, 100, 40, 0, null, null),
  (:'i06', :'v06', :'a1', 1, 100, 40, 0, null, null), (:'i07', :'v07', :'b1', 1, 80, 30, 0, null, null),
  (:'i08', :'v08', :'a1', 1, 100, 40, 0, null, null), (:'i09', :'v09', :'a1', 1, 100, 40, 0, null, null),
  (:'i10', :'v10', '${CENTINELA}', 1, 70, 0, 0, null, null), (:'i11', :'v11', '${CENTINELA}', 1, 1, 0, 0, null, null),
  (:'i12', :'v12', :'a1', 1, 100, 40, 0, null, null), (:'i13', :'v13', :'k1', 3, 1, 0.2, 0, null, null),
  (:'i14', :'v14', :'n1', 1, 60, 20, 0, null, null), (:'i15', :'v15', :'x1', 1, 60, 20, 0, null, null),
  (:'i16', :'v16', :'b1', 1, 80, 30, 0, null, null),
  (:'i17', :'v17', :'b1', 1, 80, 30, 10, 'otro', 'Prueba ADR-0762'), (:'i18', :'v18', :'b1', 1, 80, 30, 0, null, null),
  (:'i19', :'v19', :'b1', 1, 80, 30, 0, null, null), (:'i20', :'v20', :'b1', 1, 80, 30, 0, null, null),
  (:'i21', :'v21', :'b1', 1, 80, 30, 0, null, null), (:'i22', :'v22', :'b2', 1, 80, 30, 0, null, null),
  (:'i23', :'v23', :'e1', 1, 90, 35, 0, null, null), (:'i24', :'v24', :'b1', 1, 80, 30, 0, null, null),
  (:'i25', :'v25', :'a3', 2, 120, 50, 0, null, null), (:'i26', :'v26', :'b1', 1, 80, 30, 0, null, null),
  (:'i27', :'v27', :'a1', 1, 100, 40, 0, null, null);
-- La salida de cada línea, del piso y a la hora de su venta. i07 y i08 dicen su dueño en la salida; i24 salió de la cuarentena.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, empresa_id, created_at)
  select vi.variante_id, v.ubicacion_id, case when v.ubicacion_id = :'s' then :'sp'::uuid else :'tp'::uuid end, 'salida', vi.cantidad, 'venta', vi.id,
         case vi.id when :'i07'::uuid then :'claure'::uuid when :'i08'::uuid then :'cayla'::uuid end, v.created_at
    from retail.venta_items vi join retail.ventas v on v.id = vi.venta_id
   where v.id in (${Array.from({ length: 27 }, (_, k) => `:'v${String(k + 1).padStart(2, "0")}'`).join(", ")})
     and vi.variante_id <> '${CENTINELA}' and vi.id not in (:'i12', :'i24');
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, venta_item_id, created_at) values
  (:'b1', :'s', :'sc', 'salida', 1, 'cuarentena_liquidada', :'i24', ${LIMA(4, "10:00")});
insert into retail.devoluciones (id, venta_id, ubicacion_id, motivo, estado, aprobado_en) values (:'dev', :'v02', :'s', 'Prueba ADR-0762', 'aprobada', now());
insert into retail.devolucion_items (devolucion_id, venta_item_id, cantidad, condicion) values (:'dev', :'i02', 1, 'danada_reparacion');
insert into retail.cambios (venta_item_id, ubicacion_id, variante_nueva_id, cantidad, motivo) values (:'i09', :'s', :'b1', 1, 'talla_chica');
insert into retail.prendas_por_regularizar (venta_item_id, ubicacion_id, descripcion, categoria_id, talla_id, color_codigo, precio_cobrado, estado) values
  (:'i10', :'s', 'Prueba ADR-0762 polo anotado', :'cat_p', :'t_m', :'c1', 70, 'pendiente'),
  (:'i11', :'s', 'Prueba ADR-0762 bolsa anotada', :'cat_b', :'t_m', :'c1', 1, 'pendiente');
insert into retail.pedidos_no_atendidos (ubicacion_id, producto_id, variante_id, motivo, created_at) values
  (:'s', :'pb', :'b1', 'no_habia_talla', ${LIMA(2, "15:00")}), (:'s', :'pb', :'b2', 'no_habia_talla', ${LIMA(3, "15:00")}),
  (:'s', :'pk', :'k1', 'no_habia_talla', ${LIMA(2, "16:00")}), (:'t', :'pb', :'b1', 'no_habia_talla', ${LIMA(2, "17:00")}),
  (:'s', :'pn', :'n1', 'no_habia_talla', ${LIMA(5, "15:00")}), (:'s', :'pb', :'b1', 'se_probo_no_llevo', ${LIMA(2, "18:00")});

-- El stock de hoy (a mano: los disparadores están apagados). A1 tiene una apartada en el piso y una en la cuarentena.
insert into retail.stock (variante_id, ubicacion_id, sububicacion_id, cantidad, cantidad_apartada) values
  (:'a1', :'s', :'sp', 14, 1), (:'a1', :'s', :'sa', 10, 0), (:'a1', :'s', :'sc', 1, 0),
  (:'a2', :'s', :'sp', 1, 0), (:'a2', :'s', :'sa', 6, 0),
  (:'a3', :'s', :'sp', 0, 0), (:'a3', :'s', :'sa', 4, 0),
  (:'b1', :'s', :'sp', 7, 0), (:'b1', :'s', :'sa', 5, 0), (:'b2', :'s', :'sp', 4, 0),
  (:'k1', :'s', :'sp', 37, 0), (:'n1', :'s', :'sp', 4, 0), (:'x1', :'s', :'sp', 2, 0),
  (:'s1', :'s', :'sp', 1, 0), (:'e1', :'s', :'sp', 2, 1),
  (:'b1', :'t', :'tp', 6, 0), (:'a1', :'t', :'tp', 3, 0), (:'s1', :'t', :'ta', 2, 0), (:'e1', :'t', :'ta', 2, 0);

-- Tres campañas: una que empieza dentro de los últimos 90 días, una de hace más de 90 y una futura (todas relativas a hoy).
update retail.planes_compra set archivado_en = now(), archivado_por = :'felipe_p' where archivado_en is null;
insert into retail.planes_compra (id, nombre, desde, hasta) values
  (:'plan_hoy', 'ZZ Tope campaña de hoy', :'hoy'::date - 20, :'hoy'::date + 10),
  (:'plan_viejo', 'ZZ Tope campaña vieja', :'hoy'::date - 150, :'hoy'::date - 121),
  (:'plan_futuro', 'ZZ Tope campaña futura', :'hoy'::date + 30, :'hoy'::date + 60);
insert into retail.planes_compra_lineas (plan_id, categoria_id, flojo, normal, bueno, precio, costo, recupero_pct, actualizado_por) values
  (:'plan_hoy', :'cat_p', 1, 2, 3, 100, 40, 50, :'felipe_p');

-- Un rol con los módulos de estas pantallas, para la integrante (se le asigna en los casos «con módulos»).
insert into retail.roles (id, nombre, descripcion) values (:'rol', 'ZZ Tope: análisis', 'Prueba ADR-0762');
insert into retail.rol_modulos (rol_id, modulo)
  select :'rol', m.clave from retail.modulos m where m.clave in ('frescura', 'rendimiento', 'analisis', 'plan_compra', 'facturas_compra');

set local session_replication_role = origin;
-- Las huellas se piden con SQL armado en un texto (psql no interpola dentro de \$…\$): los ids viajan como ajustes de la transacción.
select set_config('tope.' || x.k, x.v, true) from (values ('s', :'s'), ('t', :'t'), ('hoy', :'hoy'), ('pa', :'pa'), ('pb', :'pb'), ('pk', :'pk'),
  ('taller', :'taller'), ('plan_hoy', :'plan_hoy'), ('plan_viejo', :'plan_viejo'), ('plan_futuro', :'plan_futuro')) x(k, v);
`;
/** Un id de la escena (o el día de hoy), dentro de un SQL armado en un texto. */
const ID = (n) => `current_setting('tope.${n}')::uuid`;
const HOY = `current_setting('tope.hoy')::date`;

/** La integrante pasa a trabajar en la tienda A, con los módulos de estas pantallas en su rol (o sin ellos). */
const MICAELA_EN_A = (conModulos) => `
reset role;
update retail.colaboradores set ubicacion_asignada_id = :'s', rol_id = ${conModulos ? ":'rol'" : "(select id from retail.roles where clave = 'integrante')"}
 where persona_id = :'mica_p';
`;

// ───────────────────────── Comparar ─────────────────────────

/**
 * Lo que se usa dentro de la base.
 *   · `pg_temp.huella(sql)` corre una consulta que devuelve UN texto y lo resume; si falla, devuelve su error (estado y mensaje):
 *     dos funciones que rechazan igual también «responden lo mismo».
 *   · `pg_temp.canon` ordena los elementos de cada lista de un jsonb, para comparar las listas que la base entrega sin `order by`.
 *   · `vivas` guarda la definición viva de las siete: cada control rompe una y `RESTAURAR` la devuelve.
 */
const AYUDANTES = `
create or replace function pg_temp.huella(p_sql text) returns text language plpgsql as $h$
declare v text; v_estado text; v_msg text;
begin
  execute p_sql into v;
  return coalesce(md5(v), 'NULO');
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text;
  return 'ERROR ' || v_estado || ' ' || v_msg;
end $h$;
create or replace function pg_temp.canon(j jsonb) returns jsonb language sql immutable as $c$
  select case jsonb_typeof(j)
    when 'array' then coalesce((select jsonb_agg(pg_temp.canon(e) order by pg_temp.canon(e)::text) from jsonb_array_elements(j) e), '[]'::jsonb)
    when 'object' then coalesce((select jsonb_object_agg(k, pg_temp.canon(v)) from jsonb_each(j) as x(k, v)), '{}'::jsonb)
    else j end
$c$;
create temp table vivas on commit drop as
  select p.oid::regprocedure::text as firma, pg_get_functiondef(p.oid) as def
    from pg_proc p where p.oid in (${FUNCIONES.map((f) => `'${f.firma}'::regprocedure`).join(", ")});
`;
const RESTAURAR = `
reset role;
do $r$ declare r record; begin for r in select def from vivas loop execute r.def; end loop; end $r$;`;
/** Rompe a propósito la función viva: cambia un texto exacto por otro (y falla si ese texto ya no está: el control quedó viejo). */
const ROMPER = (firma, viejo, nuevo) => `
reset role;
do $c$ declare v text; n text;
begin
  v := pg_get_functiondef('${firma}'::regprocedure);
  n := replace(v, $a$${viejo}$a$, $b$${nuevo}$b$);
  if n = v then raise exception 'El control de ${firma} no encontró su texto: la función cambió y el control quedó viejo.'; end if;
  execute n;
end $c$;`;
/** La línea que pregunta CLAURE de una pasada, tal como la dejó la migración en esa función. */
const lineaDeClaure = (firma) => {
  const m = REEMPLAZOS.filter((r) => r.firma === firma)
    .map((r) => r.nuevo.match(/and vi\.id not in \(select l from retail\.fn_lineas_de_claure\(.*\) l\)/))
    .find(Boolean);
  if (!m) throw new Error(`No encontré la línea de CLAURE de ${firma} en la migración.`);
  return m[0];
};
const SIN_CLAURE = (firma) => ROMPER(firma, lineaDeClaure(firma), "and true");
const CON_LA_BOLSA = (firma) => ROMPER(firma, "where not retail.fn_categoria_entra_a_motores(c.id)", "where false");

/** La consulta que devuelve, como UN texto, la salida de una función (`f` es su nombre: el vivo o el de antes). */
const SALIDAS = {
  historial: (f, a) => `select coalesce(string_agg(x::text, E'\\n' order by x::text), '') from ${f}(${a}) x`,
  serie: (f, a) => `select coalesce(string_agg(x::text, E'\\n' order by x::text), '') from ${f}(${a}) x`,
  persona_dias: (f, a) => `select coalesce(string_agg(x::text, E'\\n' order by x::text), '') from ${f}(${a}) x`,
  analisis: (f, a) => `select ${f}(${a})::text`,
  demanda: (f, a) => `select ${f}(${a})::text`,
  frescura: (f, a) => `select ${f}(${a})::text`,
  // Las listas del plan no llevan `order by` (la web las lee a un mapa por categoría): se comparan como conjuntos.
  plan: (f, a) => `select pg_temp.canon(${f}(${a}))::text`,
};
const FN = Object.fromEntries(FUNCIONES.map((f) => [f.clave, f.nombre]));
/** `ETIQUETA=<huella de antes>|<huella de ahora>`: una línea por comparación. */
const comparar = (etiqueta, clave, args) =>
  `select '${etiqueta}=' || pg_temp.huella($q$${SALIDAS[clave](`${FN[clave]}_vieja`, args)}$q$) || '|' || pg_temp.huella($q$${SALIDAS[clave](FN[clave], args)}$q$);`;
const k = (nombre, expr) => `select '${nombre}=' || coalesce((${expr})::text, 'NULO');`;

function leerSalida(salida) {
  const o = {};
  for (const l of salida.split("\n")) {
    const i = l.indexOf("=");
    if (i > 0 && /^[A-Za-z0-9_]+$/.test(l.slice(0, i))) o[l.slice(0, i)] = l.slice(i + 1);
  }
  return o;
}

let fallas = 0;
let hechas = 0;
function afirmar(nombre, ok, detalle = "") {
  hechas += 1;
  if (ok) console.log(`  ✔ ${nombre}`);
  else {
    fallas += 1;
    console.log(`  ✘ ${nombre}${detalle ? `\n      ${String(detalle).slice(0, 1200)}` : ""}`);
  }
}
/** Corre un caso (transacción con ROLLBACK) y devuelve sus líneas `CLAVE=valor`; si el SQL falla, lo dice y devuelve `null`. */
function caso(titulo, sql, { conEscena = true } = {}) {
  if (SOLO.length && !SOLO.includes(titulo.split(" ")[0])) return null;
  console.log(`\n${titulo}`);
  if (VER) console.log(`    (--ver) cada comparación: clave = huella de antes | huella de ahora`);
  try {
    const o = leerSalida(psql(`begin;\nset local statement_timeout = '120s';\n\\o /dev/null\n${VIEJAS}\n${AYUDANTES}\n${conEscena ? ESCENA : ""}\n\\o\n${sql}\nrollback;`));
    if (VER) for (const [clave, valor] of Object.entries(o)) console.log(`    ${clave} = ${valor.slice(0, 160)}`);
    return o;
  } catch (e) {
    afirmar("el caso corre", false, `${e.stderr ?? ""}${e.message ?? ""}`);
    return null;
  }
}
const partes = (v) => {
  const i = (v ?? "").indexOf("|");
  return i < 0 ? ["", ""] : [v.slice(0, i), v.slice(i + 1)];
};
/** Todas las comparaciones de un caso con ese prefijo: tienen que dar lo mismo antes y ahora. Devuelve los pares. */
function exigirIguales(o, prefijo, descripcion) {
  const pares = Object.entries(o).filter(([clave]) => clave.startsWith(prefijo));
  const distintas = pares.filter(([, v]) => {
    const [antes, ahora] = partes(v);
    return !antes || antes !== ahora;
  });
  afirmar(`${descripcion} (${pares.length} comparaciones)`, pares.length > 0 && distintas.length === 0, distintas.map(([c, v]) => `${c}: ${v}`).join(" · "));
  return pares;
}
/** Que no sea un empate de errores ni de vacíos: esas comparaciones tienen que traer una respuesta de verdad. */
function exigirRespuestas(o, claves, descripcion) {
  const sin = claves.filter((c) => !o[c] || o[c].startsWith("ERROR") || o[c].startsWith("NULO"));
  afirmar(`${descripcion} (${claves.length} respuestas)`, claves.length > 0 && sin.length === 0, sin.map((c) => `${c}: ${o[c]}`).join(" · "));
}
/** Las comparaciones que sí tienen que RECHAZAR (las dos igual): un error o un vacío. */
function exigirRechazos(o, claves, descripcion) {
  const con = claves.filter((c) => !o[c] || !(o[c].startsWith("ERROR") || o[c].startsWith("NULO")));
  afirmar(`${descripcion} (${claves.length} rechazos)`, claves.length > 0 && con.length === 0, con.map((c) => `${c}: ${o[c]}`).join(" · "));
}
/** Un control: con la regla rota a propósito, la comparación tiene que salir DISTINTA (o igual, si `distinta` es false). */
function exigirControl(o, clave, que, distinta = true) {
  const [antes, ahora] = partes(o[clave]);
  const respondio = !!antes && !!ahora && !antes.startsWith("ERROR") && !ahora.startsWith("ERROR");
  afirmar(que, respondio && (distinta ? antes !== ahora : antes === ahora), o[clave]);
}

// ───────────────────────── Las sedes y las sesiones de cada comparación ─────────────────────────

/** Las tiendas activas que la base ya trae, según `--tiendas`: se comparan además de las dos de la escena. */
const TIENDAS_DE_LA_BASE = (() => {
  if (TIENDAS === "ninguna") return [];
  const tope = TIENDAS === "todas" ? "" : "having count(s.*) < 5000";
  return psql(
    `set statement_timeout = '120s';\nselect u.id from retail.ubicaciones u left join retail.stock s on s.ubicacion_id = u.id where u.activo and u.tipo = 'tienda' group by u.id, u.nombre ${tope} order by u.nombre limit 6;`,
  )
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
})();
const SEDES = [ID("s"), ID("t"), ...TIENDAS_DE_LA_BASE.map((id) => `'${id}'::uuid`)];
const porSede = (fn) => SEDES.map((s, i) => fn(s, i)).join("\n");
/** Las cuatro sesiones de cada lectura: líder, integrante de la tienda A con los módulos, la misma sin ellos, y sin sesión. */
const CUATRO_SESIONES = (cuerpo) => `
${como(FELIPE)}
${cuerpo("lider")}
${MICAELA_EN_A(true)}
${como(MICAELA)}
${cuerpo("integrante")}
${MICAELA_EN_A(false)}
${como(MICAELA)}
${cuerpo("sin_modulo")}
${sinSesion}
${cuerpo("sin_sesion")}
${como(FELIPE)}`;

// ───────────────────────── T0 · Forma ─────────────────────────
{
  const o = caso(
    "T0 · la base tiene las dos migraciones, «la de antes» es la de main y la nueva conserva sus ajustes y permisos",
    FUNCIONES.map(
      (f) => `${k(`VIVA_${f.clave}`, `select md5(prosrc) from pg_proc where oid = '${f.firma}'::regprocedure`)}
${k(`VIEJA_${f.clave}`, `select md5(prosrc) from pg_proc where oid = '${f.nombre}_vieja${f.args}'::regprocedure`)}
${k(
  `AJUSTES_${f.clave}`,
  `select (a.prosecdef, a.provolatile, a.proconfig, a.prolang, a.proretset, a.prorettype, a.proargtypes, a.proallargtypes, a.proargnames)::text
        = (b.prosecdef, b.provolatile, b.proconfig, b.prolang, b.proretset, b.prorettype, b.proargtypes, b.proallargtypes, b.proargnames)::text
     from pg_proc a, pg_proc b where a.oid = '${f.firma}'::regprocedure and b.oid = '${f.nombre}_vieja${f.args}'::regprocedure`,
)}
${k(`PERMISOS_${f.clave}`, `select has_function_privilege('authenticated', '${f.firma}', 'execute') || ',' || has_function_privilege('anon', '${f.firma}', 'execute')`)}`,
    ).join("\n") +
      `\n${k("A_LA_MEDIDA", `select string_agg(p.proname, ',' order by p.proname) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in (${FUNCIONES.map((f) => `'${f.nombre.replace("retail.", "")}'`).join(", ")}) and 'plan_cache_mode=force_custom_plan' = any (p.proconfig)`)}`,
    { conEscena: false },
  );
  if (o) {
    for (const f of FUNCIONES) {
      const c = md5DelCandado(f.firma);
      afirmar(`${f.nombre}: el cuerpo vivo es el de la migración`, o[`VIVA_${f.clave}`] === c.nuevo, `vivo ${o[`VIVA_${f.clave}`]}, candado ${c.nuevo}`);
      afirmar(`${f.nombre}: «la de antes» es el cuerpo de main`, o[`VIEJA_${f.clave}`] === c.main, `armada ${o[`VIEJA_${f.clave}`]}, main ${c.main}`);
      afirmar(`${f.nombre}: mismos ajustes y misma firma (definer, volatilidad, search_path, lenguaje, lo que recibe y lo que devuelve)`, o[`AJUSTES_${f.clave}`] === "true", o[`AJUSTES_${f.clave}`]);
      afirmar(`${f.nombre}: authenticated la ejecuta y anon no`, o[`PERMISOS_${f.clave}`] === "true,false", o[`PERMISOS_${f.clave}`]);
    }
    // Desde la sexta llamada de una conexión PL/pgSQL puede pasar a un plan genérico, que no conoce las fechas: el plan de campaña leía
    // cuatro veces más bloques. Las dos que lo sufrían planifican siempre a la medida (el plan de campaña, desde 20261223031000).
    afirmar("fn_frescura_sede y fn_plan_compra planifican siempre a la medida (plan_cache_mode = force_custom_plan)", o.A_LA_MEDIDA === "fn_frescura_sede,fn_plan_compra", o.A_LA_MEDIDA);
  }
}

// ───────────────────────── H · El historial de la prenda ─────────────────────────
/** El ledger de la escena: cambios del modelo PA y de sus tallas, filas «eliminado», costos, y el de OTRA prenda en medio. */
const LEDGER = `
reset role;
set local session_replication_role = replica;
insert into retail.historial_producto_cambios (entidad, entidad_id, campo, valor_anterior, valor_nuevo, usuario_id, ubicacion_id, created_at) values
  ('producto', :'pa', 'referencia', 'ZZ Tope PA (antes)', 'ZZ Tope PA', :'felipe_p', :'s', now() - interval '30 days'),
  ('producto', :'pa', 'categoria_id', :'cat_b', :'cat_p', :'felipe_p', :'s', now() - interval '29 days'),
  ('producto', :'pa', 'temporada', 'verano', 'invierno', :'mica_p', null, now() - interval '28 days'),
  ('producto', :'pa', 'temporada:' || :'c2', null, 'verano', :'felipe_p', :'s', now() - interval '27 days'),
  ('producto', :'pa', 'foto', null, 'https://ejemplo.invalid/zz-tope.jpg', :'felipe_p', :'s', now() - interval '26 days'),
  ('producto', :'pa', 'eliminado', null, 'si', :'felipe_p', :'s', now() - interval '25 days'),
  ('producto', :'pa', 'costo', '38.00', '40.00', :'felipe_p', :'s', now() - interval '24 days'),
  ('variante', :'a1', 'precio', '90.00', '100.00', :'felipe_p', :'s', now() - interval '20 days'),
  ('variante', :'a1', 'costo', '35.00', '40.00', :'felipe_p', :'s', now() - interval '20 days'),
  ('variante', :'a2', 'costo_declarado', '36.00', '40.00', null, :'t', now() - interval '19 days'),
  ('variante', :'a2', 'color', :'c2', :'c1', :'mica_p', :'s', now() - interval '18 days'),
  ('variante', :'a3', 'variante_nueva', null, jsonb_build_object('color', :'c2', 'talla', 'M', 'precio', 120)::text, :'felipe_p', :'s', now() - interval '17 days'),
  ('variante', :'a3', 'talla_id', :'t_l', :'t_m', :'felipe_p', :'s', now() - interval '16 days'),
  ('variante', :'a3', 'eliminado', null, 'si', :'felipe_p', :'s', now() - interval '15 days'),
  -- De otra prenda (no tiene que salir) y de una talla que ya no existe.
  ('producto', :'pb', 'referencia', 'ZZ Tope PB (antes)', 'ZZ Tope PB', :'felipe_p', :'s', now() - interval '14 days'),
  ('variante', :'b1', 'costo', '25.00', '30.00', :'felipe_p', :'s', now() - interval '13 days'),
  ('variante', gen_random_uuid(), 'precio', '1.00', '2.00', :'felipe_p', :'s', now() - interval '12 days');
set local session_replication_role = origin;
`;
/** Cuentas que entran a la base pero no tienen acceso a Retail: ninguna puede ver el historial (la misma puerta que la ficha). */
const SIN_ACCESO = {
  solo_dynamic: "77777777-0762-4762-8762-000000000001", // persona de Dynamic que no es colaboradora de Retail
  pendiente: "77777777-0762-4762-8762-000000000002", // con el alta de Retail sin aprobar
  cesada: "77777777-0762-4762-8762-000000000003", // cesada en Dynamic, con su fila de Retail todavía activa
  sin_persona: "77777777-0762-4762-8762-000000000004", // una cuenta suelta
};
/** La terminal de la tienda A: no tiene persona, pero sí acceso (ADR-0162). */
const TERMINAL = "77777777-0762-4762-8762-000000000005";
const CUENTAS_DE_LA_PUERTA = `
reset role;
set local session_replication_role = replica;
${[...Object.entries(SIN_ACCESO), ["terminal", TERMINAL]]
  .map(([quien, uid]) => `insert into auth.users (id, aud, role, email) values ('${uid}', 'authenticated', 'authenticated', 'zz-tope-${quien}@prueba.local');`)
  .join("\n")}
${["solo_dynamic", "pendiente", "cesada"]
  .map(
    (quien) => `insert into public.personas (id, auth_user_id, nombres, apellidos, rol, estado, sede_base_id)
  values ('${SIN_ACCESO[quien]}', '${SIN_ACCESO[quien]}', 'ZZ Tope', '${quien}', 'integrante', '${quien === "cesada" ? "cesado" : "activo"}',
          (select m.sede_base_id from public.personas m where m.id = :'mica_p'));`,
  )
  .join("\n")}
insert into retail.colaboradores (persona_id, rol, estado, ubicacion_asignada_id, rol_id) values
  ('${SIN_ACCESO.pendiente}', 'colaborador', 'pendiente_aprobacion', :'s', (select id from retail.roles where clave = 'integrante')),
  ('${SIN_ACCESO.cesada}', 'colaborador', 'activo', :'s', (select id from retail.roles where clave = 'integrante'));
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
  values (:'s', 'ZZ Tope terminal', (select id from retail.roles where clave = 'integrante'), '${TERMINAL}', true);
set local session_replication_role = origin;
`;
/** `<filas que daba la de antes>:<filas que da la de ahora>` para PA, con la sesión puesta. */
const PUERTA_DE = (quien) =>
  k(`HP_${quien}`, `select (select count(*) from retail.fn_historial_prenda_vieja(:'pa')) || ':' || (select count(*) from retail.fn_historial_prenda(:'pa'))`);
const HISTORIAL_DE = (quien) => `
${comparar(`H_${quien}_pa`, "historial", ID("pa"))}
${comparar(`H_${quien}_pb`, "historial", ID("pb"))}
${comparar(`H_${quien}_pk`, "historial", ID("pk"))}
${comparar(`H_${quien}_nadie`, "historial", "'00000000-0000-4000-8000-000000000000'::uuid")}
${comparar(`H_${quien}_nulo`, "historial", "null::uuid")}`;
const CUENTA_HISTORIAL = `select count(*) || ':' || count(*) filter (where campo in ('costo', 'costo_declarado')) || ':' || count(*) filter (where campo = 'alta') || ':' || count(*) filter (where campo = 'eliminado') from retail.fn_historial_prenda(:'pa')`;
{
  const o = caso(
    "H · fn_historial_prenda: las mismas filas a quien tiene acceso a Retail, y ninguna a quien no lo tiene",
    `\\o /dev/null
${LEDGER}
${CUENTAS_DE_LA_PUERTA}
\\o
${como(FELIPE)}
${HISTORIAL_DE("lider")}
${k("HN_LIDER", CUENTA_HISTORIAL)}
${como(MICAELA)}
${HISTORIAL_DE("integrante")}
${k("HN_INTEGRANTE", CUENTA_HISTORIAL)}
${MICAELA_EN_A(true)}
${como(MICAELA)}
${HISTORIAL_DE("con_dinero")}
${k("HN_CON_DINERO", CUENTA_HISTORIAL)}
${como(TERMINAL)}
${HISTORIAL_DE("terminal")}
-- LA PUERTA: sin sesión y con cada cuenta sin acceso.
${sinSesion}
${PUERTA_DE("sin_sesion")}
${Object.entries(SIN_ACCESO)
  .map(([quien, uid]) => `${como(uid)}\n${PUERTA_DE(quien)}`)
  .join("\n")}
-- CONTROL 0: la puerta abierta a propósito. La persona de Dynamic sin Retail vuelve a ver todas las filas.
${ROMPER("retail.fn_historial_prenda(uuid)", "select retail.fn_tiene_acceso_retail() as si", "select true as si")}
${como(SIN_ACCESO.solo_dynamic)}
${k("HC_puerta", "select count(*) from retail.fn_historial_prenda(:'pa')")}
${RESTAURAR}
-- CONTROL 1: el permiso roto a propósito (el costo se deja ver siempre). La integrante sin el dinero de compras lo tiene que notar.
${ROMPER("retail.fn_historial_prenda(uuid)", "select retail.fn_puede_ver_dinero_de_compras() as ve_dinero", "select true as ve_dinero")}
${MICAELA_EN_A(false)}
${como(MICAELA)}
${comparar("HC_costo", "historial", ID("pa"))}
${RESTAURAR}
-- CONTROL 2: las tallas, olvidadas (solo se lee el modelo).
${ROMPER("retail.fn_historial_prenda(uuid)", "     where v.producto_id = p_producto_id\n       and h.campo <> 'eliminado'", "     where v.producto_id = p_producto_id and false\n       and h.campo <> 'eliminado'")}
${como(FELIPE)}
${comparar("HC_tallas", "historial", ID("pa"))}`,
  );
  if (o) {
    exigirIguales(o, "H_", "antes y ahora devuelven las mismas filas a quien tiene acceso: líder, integrante con y sin el dinero de compras, y la terminal");
    exigirRespuestas(o, ["lider", "integrante", "con_dinero", "terminal"].flatMap((q) => ["pa", "pb", "pk"].map((x) => `H_${q}_${x}`)), "…y son filas de verdad, no un empate de errores");
    // Del ledger de PA y sus tallas: 14 filas − 2 «eliminado» = 12, más el nacimiento = 13; 3 son de costo.
    afirmar("el líder ve las 13 filas de PA: 3 de costo, 1 nacimiento y ninguna «eliminado»", o.HN_LIDER === "13:3:1:0", o.HN_LIDER);
    afirmar("la integrante sin el dinero de compras no ve las 3 de costo", o.HN_INTEGRANTE === "10:0:1:0", o.HN_INTEGRANTE);
    afirmar("la integrante con Facturas de compra en su rol sí las ve", o.HN_CON_DINERO === "13:3:1:0", o.HN_CON_DINERO);
    for (const quien of ["sin_sesion", ...Object.keys(SIN_ACCESO)])
      afirmar(`${quien}: la de antes le daba las 10 filas sin costo y la de ahora, ninguna`, o[`HP_${quien}`] === "10:0", o[`HP_${quien}`]);
    afirmar("CONTROL: con la puerta abierta a propósito, la persona de Dynamic sin Retail vuelve a ver las 10", o.HC_puerta === "10", o.HC_puerta);
    exigirControl(o, "HC_costo", "CONTROL: con el permiso roto a propósito, la comparación sale distinta");
    exigirControl(o, "HC_tallas", "CONTROL: sin las filas de las tallas, la comparación sale distinta");
  }
}

// ───────────────────────── R · Rendimiento ─────────────────────────
const MES = `date_trunc('month', ${HOY})::date, (date_trunc('month', ${HOY}) + interval '1 month - 1 day')::date`;
const DOS_MESES = `(date_trunc('month', ${HOY}) - interval '1 month')::date, (date_trunc('month', ${HOY}) + interval '1 month - 1 day')::date`;
const RENDIMIENTO_DE = (quien) =>
  `${porSede(
    (s, i) => `
${comparar(`R_${quien}_serie_mes_${i}`, "serie", `${s}, ${MES}`)}
${comparar(`R_${quien}_serie_hoy_${i}`, "serie", `${s}, ${HOY}, ${HOY}`)}
${comparar(`R_${quien}_serie_borde_${i}`, "serie", `${s}, ${HOY} - 12, ${HOY} - 9`)}
${comparar(`R_${quien}_serie_45_${i}`, "serie", `${s}, ${HOY} - 45, ${HOY}`)}
${comparar(`R_${quien}_persona_2m_${i}`, "persona_dias", `${s}, ${DOS_MESES}`)}
${comparar(`R_${quien}_persona_hoy_${i}`, "persona_dias", `${s}, ${HOY}, ${HOY}`)}
${comparar(`R_${quien}_persona_borde_${i}`, "persona_dias", `${s}, ${HOY} - 12, ${HOY} - 9`)}`,
  )}
${comparar(`R_${quien}_serie_rango_malo`, "serie", `${ID("s")}, ${HOY}, ${HOY} - 1`)}
${comparar(`R_${quien}_persona_rango_largo`, "persona_dias", `${ID("s")}, ${HOY} - 200, ${HOY}`)}
${comparar(`R_${quien}_serie_sin_sede`, "serie", `null::uuid, ${HOY}, ${HOY}`)}`;
{
  const o = caso(
    "R · fn_rendimiento_serie y fn_rendimiento_persona_dias: lo mismo en la sede de CLAURE, en una sin ella y en los bordes",
    `${CUATRO_SESIONES(RENDIMIENTO_DE)}
${k("RN_HOY_A", `select total || '/' || ventas from retail.fn_rendimiento_serie(:'s', :'hoy'::date, :'hoy'::date)`)}
${k("RN_HOY_B", `select total || '/' || ventas from retail.fn_rendimiento_serie(:'t', :'hoy'::date, :'hoy'::date)`)}
${k("RN_BORDE_A", `select string_agg(total::text, ',' order by fecha) from retail.fn_rendimiento_serie(:'s', :'hoy'::date - 12, :'hoy'::date - 10)`)}
${k("RN_PERSONAS_HOY_A", `select string_agg(case when persona_id is null then 'nadie' else 'alguien' end || ':' || total || '/' || ventas || '/' || prendas, ',' order by total, persona_id) from retail.fn_rendimiento_persona_dias(:'s', :'hoy'::date, :'hoy'::date)`)}
${SIN_CLAURE("retail.fn_rendimiento_serie(uuid, date, date)")}
${SIN_CLAURE("retail.fn_rendimiento_persona_dias(uuid, date, date)")}
${como(FELIPE)}
${comparar("RC_serie", "serie", `${ID("s")}, ${MES}`)}
${comparar("RC_persona", "persona_dias", `${ID("s")}, ${DOS_MESES}`)}
${comparar("RC_serie_sin_claure", "serie", `${ID("t")}, ${MES}`)}`,
  );
  if (o) {
    exigirIguales(o, "R_", "antes y ahora devuelven las mismas filas, con las cuatro sesiones");
    const lecturas = ["serie_mes", "serie_hoy", "serie_borde", "serie_45", "persona_2m", "persona_hoy", "persona_borde"];
    exigirRespuestas(
      o,
      [...lecturas.flatMap((l) => [`R_lider_${l}_0`, `R_lider_${l}_1`]), ...lecturas.map((l) => `R_integrante_${l}_0`)],
      "…y son filas de verdad: el líder en las dos tiendas y la integrante en la suya",
    );
    exigirRechazos(
      o,
      [...lecturas.map((l) => `R_integrante_${l}_1`), ...lecturas.flatMap((l) => [`R_sin_modulo_${l}_0`, `R_sin_sesion_${l}_0`]), "R_lider_serie_rango_malo", "R_lider_persona_rango_largo", "R_lider_serie_sin_sede"],
      "…y las dos rechazan igual la tienda ajena, la cuenta sin el módulo, la falta de sesión y los rangos malos",
    );
    // Hoy en A, solo de CAYLA: i51 (B ×2 = 160) y i08 (A que salió como de CAYLA = 100): 260 en 2 ventas. i01 y i07 son de CLAURE; i12, anulada.
    afirmar("hoy en la sede de CLAURE suma solo lo de CAYLA: 260.00 en 2 ventas", o.RN_HOY_A === "260.00/2", o.RN_HOY_A);
    afirmar("hoy en la sede sin CLAURE la misma prenda sí suma: 100.00 en 1 venta", o.RN_HOY_B === "100.00/1", o.RN_HOY_B);
    // Hace 12 días (antes del arranque) A2 = 100; hace 11 (la víspera, 23:30) A1 = 100; el día del arranque (00:30) A1 ya es de CLAURE.
    afirmar("los bordes del arranque: antes cuenta (100 y 100) y desde ese día no (0)", o.RN_BORDE_A === "100.00,100.00,0", o.RN_BORDE_A);
    afirmar("por persona hoy: las dos ventas de CAYLA de quien las atendió; la venta sin quien atendió era de CLAURE y no sale", o.RN_PERSONAS_HOY_A === "alguien:260.00/2/3", o.RN_PERSONAS_HOY_A);
    exigirControl(o, "RC_serie", "CONTROL: sin la exclusión de CLAURE, la serie sale distinta");
    exigirControl(o, "RC_persona", "CONTROL: sin la exclusión de CLAURE, lo de cada persona sale distinto");
    exigirControl(o, "RC_serie_sin_claure", "…y en la sede sin CLAURE esa rotura no cambia nada (la regla solo pesa donde opera la aliada)", false);
  }
}

// ───────────────────────── A · Análisis ─────────────────────────
const ANALISIS_DE = (quien) => `${porSede((s, i) => comparar(`A_${quien}_${i}`, "analisis", s))}\n${comparar(`A_${quien}_nulo`, "analisis", "null::uuid")}`;
{
  const o = caso(
    "A · fn_analisis_sede: lo mismo en las dos tiendas, con la familia apagada, la prenda sin categoría, el cambio y la devolución",
    `${CUATRO_SESIONES(ANALISIS_DE)}
${k("AN_PRENDAS", `select string_agg(distinct p ->> 'nombre', ',' order by p ->> 'nombre') from jsonb_array_elements(retail.fn_analisis_sede(:'s') -> 'prendas') p`)}
${k("AN_REBAJA", `select retail.fn_analisis_sede(:'s') ->> 'rebaja_de_100'`)}
${SIN_CLAURE("retail.fn_analisis_sede(uuid)")}
${como(FELIPE)}
${comparar("AC_claure", "analisis", ID("s"))}
${comparar("AC_claure_sin_ella", "analisis", ID("t"))}
${RESTAURAR}
${CON_LA_BOLSA("retail.fn_analisis_sede(uuid)")}
${como(FELIPE)}
${comparar("AC_bolsa", "analisis", ID("s"))}`,
  );
  if (o) {
    exigirIguales(o, "A_", "antes y ahora devuelven el mismo documento, con las cuatro sesiones");
    exigirRespuestas(o, ["A_lider_0", "A_lider_1", "A_integrante_0", "A_integrante_1"], "…y son documentos de verdad: el líder y la integrante con Análisis, en las dos tiendas");
    exigirRechazos(o, ["A_sin_modulo_0", "A_sin_sesion_0", "A_lider_nulo"], "…y las dos rechazan igual a quien no tiene Análisis, la falta de sesión y la tienda vacía");
    const nombres = o.AN_PRENDAS ?? "";
    afirmar(
      "la bolsa (familia apagada) y el producto de prueba no salen; la prenda sin categoría sí",
      !nombres.includes("bolsa") && !nombres.includes("de prueba") && nombres.includes("sin categoría") && nombres.includes("ZZ Tope PB"),
      nombres,
    );
    exigirControl(o, "AC_claure", "CONTROL: sin la exclusión de CLAURE, la comparación sale distinta");
    exigirControl(o, "AC_claure_sin_ella", "…y en la sede sin CLAURE esa rotura no cambia nada", false);
    exigirControl(o, "AC_bolsa", "CONTROL: con la familia apagada encendida, la comparación sale distinta");
  }
}

// ───────────────────────── P · El plan de campaña ─────────────────────────
const PLAN_DE = (quien) => `
${comparar(`P_${quien}_vigente`, "plan", "")}
${comparar(`P_${quien}_hoy`, "plan", ID("plan_hoy"))}
${comparar(`P_${quien}_viejo`, "plan", ID("plan_viejo"))}
${comparar(`P_${quien}_futuro`, "plan", ID("plan_futuro"))}
${comparar(`P_${quien}_nadie`, "plan", "'00000000-0000-4000-8000-000000000000'::uuid")}`;
const PLAN = "retail.fn_plan_compra(uuid)";
/** Lo vendido de la categoría de la escena en la campaña de hoy y en la vieja, como «12/2». */
const VENDIDO_DEL_PLAN = `select (select x ->> 'unidades' from jsonb_array_elements(retail.fn_plan_compra(:'plan_hoy') -> 'vendido') x where x ->> 'categoria_id' = :'cat_p') || '/' || (select x ->> 'unidades' from jsonb_array_elements(retail.fn_plan_compra(:'plan_viejo') -> 'vendido') x where x ->> 'categoria_id' = :'cat_p')`;
{
  const o = caso(
    "P · fn_plan_compra: lo mismo con una campaña dentro de los últimos 90 días, una más vieja, una futura y la vigente",
    `${CUATRO_SESIONES(PLAN_DE)}
${k("PN_VENDIDO_10", VENDIDO_DEL_PLAN)}
-- La misma escena con CLAURE operando desde hace 200 días: ahora la campaña vieja también tiene una línea de CLAURE adentro (i27).
reset role;
update retail.empresas set cuenta_corriente_desde = :'hoy'::date - 200 where id = :'claure';
${como(FELIPE)}
${PLAN_DE("antigua")}
${k("PN_VENDIDO_200", VENDIDO_DEL_PLAN)}
${k("PN_CATEGORIAS", `select string_agg(c ->> 'nombre', ',' order by c ->> 'nombre') from jsonb_array_elements(retail.fn_plan_compra(:'plan_hoy') -> 'categorias') c where c ->> 'nombre' like 'ZZ Tope%'`)}
${k("PN_BOLSA", `select count(*) from jsonb_each(retail.fn_plan_compra(:'plan_hoy')) e, jsonb_array_elements(case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) x where x ->> 'categoria_id' = :'cat_b'`)}
-- CONTROL 1: las listas de CLAURE, vacías (como si nadie la hubiera preguntado).
${ROMPER(PLAN, "v_claure_30 := v_claure_90;", "v_claure_90 := '{}'; v_claure_campana := '{}'; v_claure_30 := v_claure_90;")}
${como(FELIPE)}
${comparar("PC_claure", "plan", ID("plan_hoy"))}
${RESTAURAR}
-- CONTROL 2: la lista compartida mal usada (siempre una sola lista desde hace 90 días): vale para la campaña que empieza dentro de
-- esos 90 días y NO para la más vieja, cuya ventana no cabe en ella.
${ROMPER(PLAN, "if v_desde_ts >= v_curva_desde then", "if true then")}
${como(FELIPE)}
${comparar("PC_ventana_hoy", "plan", ID("plan_hoy"))}
${comparar("PC_ventana_vieja", "plan", ID("plan_viejo"))}
${RESTAURAR}
-- CONTROL 3: la familia apagada, encendida.
${ROMPER(PLAN, "v_fuera_de_motores := array(select c.id from retail.categorias c where not retail.fn_categoria_entra_a_motores(c.id));", "v_fuera_de_motores := '{}';")}
${como(FELIPE)}
${comparar("PC_bolsa", "plan", ID("plan_hoy"))}`,
  );
  if (o) {
    exigirIguales(o, "P_", "antes y ahora devuelven el mismo documento, con las cuatro sesiones, y con CLAURE desde hace 10 días y desde hace 200");
    const campanas = ["vigente", "hoy", "viejo", "futuro"];
    exigirRespuestas(
      o,
      [...campanas.map((c) => `P_lider_${c}`), ...campanas.map((c) => `P_integrante_${c}`), ...campanas.map((c) => `P_antigua_${c}`)],
      "…y son documentos de verdad: el líder y la integrante con el módulo, en las cuatro campañas",
    );
    exigirRechazos(
      o,
      [...campanas.map((c) => `P_sin_modulo_${c}`), ...campanas.map((c) => `P_sin_sesion_${c}`), "P_lider_nadie"],
      "…y las dos rechazan igual a quien no tiene el módulo, la falta de sesión y la campaña que no existe",
    );
    // Campaña de hoy (hace 20 días → en 10), sin CLAURE, la bolsa, la prenda sin categoría, la de prueba ni la anulada: 11 con prenda
    // (i51 ×2, i06, i08, i21, i23, i24, i22, i26, i05, i03) + 1 anotada = 12. La vieja: i20 e i27 = 2. Con CLAURE desde hace 200 días
    // salen además i05, i03 (de la campaña de hoy) e i27 (de la vieja): 10 y 1.
    afirmar("lo vendido de la categoría: 12 en la campaña de hoy y 2 en la vieja", o.PN_VENDIDO_10 === "12/2", o.PN_VENDIDO_10);
    afirmar("…y con CLAURE desde hace 200 días, 10 y 1 (sus líneas de antes ya no son de CAYLA)", o.PN_VENDIDO_200 === "10/1", o.PN_VENDIDO_200);
    afirmar("la categoría de la familia apagada no está entre las del plan", o.PN_CATEGORIAS === "ZZ Tope polos", o.PN_CATEGORIAS);
    afirmar("…ni en ninguna de sus sumas (stock, curvas, vendido, catálogo…)", o.PN_BOLSA === "0", o.PN_BOLSA);
    exigirControl(o, "PC_claure", "CONTROL: con las listas de CLAURE vacías, la comparación sale distinta");
    exigirControl(o, "PC_ventana_hoy", "CONTROL: una sola lista desde hace 90 días le sirve a la campaña que empieza dentro de ellos", false);
    exigirControl(o, "PC_ventana_vieja", "CONTROL: …y NO a la campaña más vieja: ahí la comparación sale distinta");
    exigirControl(o, "PC_bolsa", "CONTROL: con la familia apagada encendida, la comparación sale distinta");
  }
}

// ───────────────────────── D · La demanda por sede ─────────────────────────
const DEMANDA = "retail.fn_demanda_sede(uuid, integer)";
const DEMANDA_DE = (quien) =>
  `${porSede(
    (s, i) => `
${comparar(`D_${quien}_28_${i}`, "demanda", `${s}, 28`)}
${comparar(`D_${quien}_120_${i}`, "demanda", `${s}, 120`)}
${comparar(`D_${quien}_1_${i}`, "demanda", `${s}, 1`)}`,
  )}
${comparar(`D_${quien}_dias_malos`, "demanda", `${ID("s")}, 0`)}
${comparar(`D_${quien}_sin_sede`, "demanda", `null::uuid, 28`)}`;
{
  const o = caso(
    "D · fn_demanda_sede: lo mismo a 28, 120 y 1 día, con grupos sin talla ni color, lo anotado, lo pedido que no había y la familia apagada",
    `${CUATRO_SESIONES(DEMANDA_DE)}
${k("DN_GRUPOS", `select count(*) || ':' || count(*) filter (where g ->> 'talla_id' is null) || ':' || coalesce(sum((g ->> 'anotadas')::int), 0) || ':' || coalesce(sum((g ->> 'perdidas')::int), 0) from jsonb_array_elements(retail.fn_demanda_sede(:'s', 28) -> 'grupos') g`)}
${k("DN_BOLSA", `select count(*) from jsonb_array_elements(retail.fn_demanda_sede(:'s', 28) -> 'variantes') x where x ->> 'variante_id' = :'k1'`)}
${k("DN_SIN_CATEGORIA", `select count(*) from jsonb_array_elements(retail.fn_demanda_sede(:'s', 28) -> 'variantes') x where x ->> 'variante_id' = :'n1'`)}
-- CONTROL 1: los grupos, rotos a propósito (se deja de sumar lo pedido que no había).
${ROMPER(DEMANDA, "coalesce(max(k.perdidas), 0) as perdidas", "0 as perdidas")}
${como(FELIPE)}
${comparar("DC_grupos", "demanda", `${ID("s")}, 28`)}
${RESTAURAR}
-- CONTROL 2: los grupos sin talla ni color, perdidos (la llave con vacíos tratada como distinta).
${ROMPER(DEMANDA, "       group by k.categoria_id, k.talla_id, k.familia_color\n    )", "       where k.talla_id is not null\n       group by k.categoria_id, k.talla_id, k.familia_color\n    )")}
${como(FELIPE)}
${comparar("DC_vacios", "demanda", `${ID("s")}, 28`)}
${RESTAURAR}
${CON_LA_BOLSA(DEMANDA)}
${como(FELIPE)}
${comparar("DC_bolsa", "demanda", `${ID("s")}, 28`)}`,
  );
  if (o) {
    exigirIguales(o, "D_", "antes y ahora devuelven el mismo documento, con las cuatro sesiones");
    const dias = ["28", "120", "1"];
    exigirRespuestas(
      o,
      [...dias.flatMap((d) => [`D_lider_${d}_0`, `D_lider_${d}_1`]), ...dias.map((d) => `D_integrante_${d}_0`)],
      "…y son documentos de verdad: el líder en las dos tiendas y la integrante en la suya",
    );
    exigirRechazos(
      o,
      [...dias.map((d) => `D_integrante_${d}_1`), ...dias.map((d) => `D_sin_sesion_${d}_0`), "D_lider_dias_malos", "D_lider_sin_sede"],
      "…y las dos rechazan igual la tienda ajena, la falta de sesión, los días fuera de rango y la sede vacía",
    );
    const [grupos, sinTalla, anotadas, perdidas] = (o.DN_GRUPOS ?? "").split(":").map(Number);
    afirmar(
      "la escena trae varios grupos, uno sin talla ni color, 1 anotada (la de la bolsa no cuenta) y 3 pedidos que no había (el de la bolsa no cuenta)",
      grupos >= 3 && sinTalla >= 1 && anotadas === 1 && perdidas === 3,
      o.DN_GRUPOS,
    );
    afirmar("la bolsa no está entre las prendas; la prenda sin categoría sí", o.DN_BOLSA === "0" && o.DN_SIN_CATEGORIA === "1", `${o.DN_BOLSA} / ${o.DN_SIN_CATEGORIA}`);
    exigirControl(o, "DC_grupos", "CONTROL: sin lo pedido que no había, la comparación sale distinta");
    exigirControl(o, "DC_vacios", "CONTROL: sin los grupos sin talla, la comparación sale distinta");
    exigirControl(o, "DC_bolsa", "CONTROL: con la familia apagada encendida, la comparación sale distinta");
  }
}

// ───────────────────────── F · La frescura del piso ─────────────────────────
const FRESCURA = "retail.fn_frescura_sede(uuid, integer)";
const FRESCURA_DE = (quien) =>
  `${porSede(
    (s, i) => `
${comparar(`F_${quien}_120_${i}`, "frescura", `${s}, 120`)}
${comparar(`F_${quien}_30_${i}`, "frescura", `${s}, 30`)}
${comparar(`F_${quien}_1_${i}`, "frescura", `${s}, 1`)}`,
  )}
${comparar(`F_${quien}_taller`, "frescura", `${ID("taller")}, 120`)}
${comparar(`F_${quien}_dias_malos`, "frescura", `${ID("s")}, 121`)}
${comparar(`F_${quien}_sin_sede`, "frescura", `null::uuid, 120`)}`;
const PRENDA = (variante, campo) => `(select p ->> '${campo}' from jsonb_array_elements(retail.fn_frescura_sede(:'s', 120) -> 'prendas') p where p ->> 'variante_id' = :'${variante}')`;
/** Cada regla de la lista de prendas que la migración reescribió, rota a propósito: [etiqueta, texto vivo, texto roto, qué se rompe]. */
const CONTROLES_FRESCURA = [
  ["FC_apartado", "        having max(p.entra) > coalesce(sum(p.se_aparta), 0)", "        having max(p.entra) > 0", "ignorar lo que se apartó en el mismo instante (el pedido de otra sede)"],
  ["FC_suma", "        having max(p.entra) > coalesce(sum(p.se_aparta), 0)", "        having sum(p.entra) > coalesce(sum(p.se_aparta), 0)", "sumar las entradas de un mismo instante en vez de mirarlas una por una"],
  ["FC_traslado", "             where m.tipo = 'traslado' and m.ubicacion_destino_id = p_ubicacion_id and m.sububicacion_destino_id = v_piso", "             where m.tipo = 'traslado' and m.ubicacion_destino_id = p_ubicacion_id and m.sububicacion_destino_id = v_alm", "no contar lo que llega por traslado al piso"],
  ["FC_liberacion", "         where m.sububicacion_id = v_piso and m.tipo = 'liberacion_apartado'", "         where m.sububicacion_id = v_piso and m.tipo = 'liberacion_apartado' and false", "no contar lo liberado sin entregarse"],
  ["FC_entrega", "s.created_at >= m.created_at and s.created_at <= m.created_at + v_entrega", "s.created_at >= m.created_at and s.created_at <= m.created_at", "no reconocer la entrega (la venta a los 3 minutos de liberar)"],
  ["FC_produccion", "       and (m.produccion_id is null or pr.inventariado_at is not null)\n     group by m.variante_id", "     group by m.variante_id", "contar la orden del Taller que no se inventarió"],
  ["FC_carga", "select x.clave, coalesce(max(t.ultima_con_origen), min(t.primera_carga)) as llegada", "select x.clave, coalesce(min(t.primera_carga), max(t.ultima_con_origen)) as llegada", "preferir la carga inicial al lote"],
  ["FC_stock", "coalesce(st.piso, 0) - coalesce(st.apartadas_piso, 0) as piso_libre", "coalesce(st.piso, 0) as piso_libre", "no restar lo apartado del piso"],
  ["FC_llegada", "     where fn_es_llegada(m.tipo, m.motivo, m.lote_id, m.produccion_id, m.transferencia_recepcion_id)\n     group by m.variante_id", "     where m.tipo = 'entrada'\n     group by m.variante_id", "tomar cualquier entrada como llegada a la tienda"],
  ["FC_modelo", "join variantes v2 on v2.producto_id = x.producto_id and v2.color_codigo is not distinct from x.color_codigo\n          join exhibida e on e.variante_id = v2.id", "join variantes v2 on v2.producto_id = x.producto_id\n          join exhibida e on e.variante_id = v2.id", "mezclar los colores de un modelo en su primera exhibición"],
];
{
  const o = caso(
    "F · fn_frescura_sede: lo mismo a 120, 30 y 1 día, con cada regla de la lista de prendas en la escena",
    `${CUATRO_SESIONES(FRESCURA_DE)}
${k("FN_PRENDAS", `select string_agg(p ->> 'codigo', ',' order by p ->> 'codigo') from jsonb_array_elements(retail.fn_frescura_sede(:'s', 120) -> 'prendas') p`)}
${k("FN_S1", `select ${PRENDA("s1", "primera_exhibicion")}::timestamptz = (select created_at from retail.movimientos where variante_id = :'s1' and tipo = 'liberacion_apartado')`)}
${k("FN_E1", `select coalesce(${PRENDA("e1", "primera_exhibicion")}, 'nunca')`)}
${k("FN_A1", `select ${PRENDA("a1", "piso_hoy")} || '/' || ${PRENDA("a1", "almacen_hoy")} || '/' || ${PRENDA("a1", "apartadas_hoy")} || '/' || ${PRENDA("a1", "apartadas_piso_hoy")}`)}
${k("FN_A2", `select ${PRENDA("a2", "ultima_llegada_cayla")}::timestamptz = (select created_at from retail.movimientos where variante_id = :'a2' and lote_id is not null)`)}
${k("FN_B1", `select ${PRENDA("b1", "ultima_llegada_cayla")}::timestamptz = (select min(created_at) from retail.movimientos where variante_id = :'b1' and motivo = 'carga_inicial')`)}
${k("FN_TEMPORADAS", `select ${PRENDA("a1", "temporada")} || ':' || ${PRENDA("a1", "temporada_origen")} || ',' || ${PRENDA("a3", "temporada")} || ':' || ${PRENDA("a3", "temporada_origen")} || ',' || ${PRENDA("b1", "temporada")} || ':' || ${PRENDA("b1", "temporada_origen")}`)}
${CONTROLES_FRESCURA.map(
  ([etiqueta, vivo, roto]) => `${ROMPER(FRESCURA, vivo, roto)}
${como(FELIPE)}
${comparar(etiqueta, "frescura", `${ID("s")}, 120`)}
${RESTAURAR}`,
).join("\n")}
${como(FELIPE)}
${comparar("FC_sana", "frescura", `${ID("s")}, 120`)}`,
  );
  if (o) {
    exigirIguales(o, "F_", "antes y ahora devuelven el mismo documento, con las cuatro sesiones");
    const ventanas = ["120", "30", "1"];
    exigirRespuestas(
      o,
      [...ventanas.flatMap((d) => [`F_lider_${d}_0`, `F_lider_${d}_1`]), ...ventanas.map((d) => `F_integrante_${d}_0`), "F_lider_taller"],
      "…y son documentos de verdad: el líder en las dos tiendas (y el Taller, que no separa piso) y la integrante en la suya",
    );
    exigirRechazos(
      o,
      [...ventanas.map((d) => `F_integrante_${d}_1`), ...ventanas.flatMap((d) => [`F_sin_modulo_${d}_0`, `F_sin_sesion_${d}_0`]), "F_lider_dias_malos"],
      "…y las dos rechazan igual la tienda ajena, la cuenta sin el módulo, la falta de sesión y los días fuera de rango",
    );
    afirmar(
      "la lista trae las prendas de la escena, sin la bolsa (familia apagada) ni el producto de prueba",
      o.FN_PRENDAS === "ZZTOPE-A1,ZZTOPE-A2,ZZTOPE-A3,ZZTOPE-B1,ZZTOPE-B2,ZZTOPE-E1,ZZTOPE-N1,ZZTOPE-S1",
      o.FN_PRENDAS,
    );
    afirmar("el pedido apartado al instante no es exhibición: S1 cuenta desde que se liberó sin entregarse", o.FN_S1 === "true", o.FN_S1);
    afirmar("…y E1, que se liberó para entregarse, nunca estuvo exhibida", o.FN_E1 === "nunca", o.FN_E1);
    // A1: piso 14 − 1 apartada = 13 libres; almacén 10; 1 apartada (la cuarentena no cuenta) y está en el piso.
    afirmar("A1 hoy: 13 libres en el piso, 10 en el almacén, 1 apartada y en el piso", o.FN_A1 === "13/10/1/1", o.FN_A1);
    afirmar("la llegada a CAYLA del modelo A (color 1) es la de su lote, no la carga inicial", o.FN_A2 === "true", o.FN_A2);
    afirmar("la de B1 es su PRIMERA carga (la de la otra tienda): la orden sin inventariar no cuenta", o.FN_B1 === "true", o.FN_B1);
    afirmar("la temporada sale del modelo, del color y de la categoría", o.FN_TEMPORADAS === "invierno:producto,verano:color,clasico:categoria", o.FN_TEMPORADAS);
    for (const [etiqueta, , , que] of CONTROLES_FRESCURA) exigirControl(o, etiqueta, `CONTROL: al ${que}, la comparación sale distinta`);
    exigirControl(o, "FC_sana", "…y con la función restaurada vuelve a salir igual", false);
  }
}

console.log(fallas ? `\n✘ ${fallas} de ${hechas} verificaciones fallaron` : `\n✔ ${hechas}/${hechas} verificaciones`);
process.exit(fallas ? 1 : 0);
