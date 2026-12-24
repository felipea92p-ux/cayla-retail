#!/usr/bin/env node
/**
 * Finanzas bajo el tope de 8 segundos (ADR-0761; `20261223024000_finanzas_bajo_el_tope.sql`): las funciones que la migración cambia
 * responden EXACTAMENTE lo mismo que antes. Es plata: una cifra distinta en el estado de resultados, el presupuesto o el balance no se ve,
 * así que se compara todo, no una muestra.
 *
 * QUÉ PRUEBA
 *   · `fn_estado_resultados` (cinco listas que se armaban una vez por unidad, ahora una sola vez), `fn_presupuesto_vs_real` (las metas de
 *     cada tienda, una vez y con cada día preguntado una vez) y `fn_balance_por_tienda` / `fn_bal_stock` (el costo de cada prenda a una fecha
 *     pasada, en una pasada por la historia de costos) dan la misma respuesta con la versión nueva y con la de antes: md5 de la salida
 *     ordenada, caso por caso. También lo que las usa por dentro: `fn_resumen_finanzas_partes`, `fn_balance_general` de una sede y
 *     `fn_bal_otro_camino`.
 *   · Los casos: como líder, como integrante con «Reportes financieros» (ve todo sin ser líder), como una terminal de una sola sede (ve la suya:
 *     es el camino que no usa la foto del diario) y sin cuenta (el mismo error antes y después). Con sede y sin sede. El mes en curso, un mes
 *     con la foto del diario al día, otro con la foto VENCIDA (un gasto le llegó tarde: se arma en vivo), un año entero, un rango vacío y uno
 *     al revés. El balance a hoy y a seis fechas pasadas; el valor del stock, además, a cinco fechas con historias de costo al azar.
 *   · CONTROL (la prueba puede fallar): con una de las funciones rota a propósito dentro de la transacción (un sol de más en el costo, la
 *     historia de costos leída al revés, un día de menos en la meta, un sol de más en el IGV, una línea sin costo que no se cuenta), la
 *     comparación SÍ sale distinta. Si saliera igual, la escena no ejercita lo que dice y la prueba falla por ciega.
 *   · La migración está aplicada (si no, comparar la función consigo misma no prueba nada) y sus permisos no cambiaron.
 *   · Con `--ocho`: OCHO llamadas seguidas en una misma conexión, como las que hace la API. Desde la sexta, PL/pgSQL puede cambiar a un plan que
 *     no conoce las fechas (el «plan genérico»): las ocho responden lo mismo y ninguna lee más bloques que la versión de antes en su lugar.
 *
 * LA ESCENA se arma dentro de la transacción, con fechas relativas a hoy: metas por día de la semana, por mes y por fecha (una en 0), topes
 * del presupuesto, gastos de tiendas, de la empresa y de las cuentas del Taller (tela y maquila, anotados en el Taller, en una tienda y sin
 * sede), un gasto fijo que llegó y otro que no, el punto de partida del Balance si la base no tiene, y tres prendas con stock de hace meses:
 * una con cuatro costos en su historia, una sin historia y una del Taller con su costo propio. Más historias de costo al azar (con semilla fija)
 * para la mitad de las prendas con stock, una venta de hoy con una línea sin costo y un cambio pagado con dos medios, efectivo y Yape (ADR-0753;
 * `_escena_cambio_partido.mjs`). Al final enciende la foto del diario, se la toma a los dos meses anteriores y vence la del último.
 *
 * CÓMO. Todo en UNA transacción con ROLLBACK; cada lectura es una sentencia (con tope de tiempo); la sesión se simula con
 * `request.jwt.claims` (las funciones son `security definer` y deciden por `auth.uid()`). La versión de antes se arma deshaciendo los
 * reemplazos de la propia migración (`_deshacer_20261223024000.mjs`).
 *
 * USO
 *   node scripts/pruebas/finanzas_bajo_el_tope.mjs                    → contra la base `postgres` del stack local
 *   node scripts/pruebas/finanzas_bajo_el_tope.mjs --base cayla_x     → contra otra base del mismo contenedor (una copia)
 *   … --rapida        → tres sedes en vez de todas (en una copia con un año de datos, todas tardan varios minutos)
 *   … --solo PRES     → solo los casos cuyo nombre empieza así (ER, PRES, BAL, STOCK, RES): para correr por tandas en una copia con volumen
 *   … --ocho          → en vez de lo anterior, ocho llamadas seguidas de cada lectura pesada, antes y después, cada una en su conexión: bloques,
 *                       milisegundos y respuesta. Quita y repone índices dentro de su transacción: solo contra una copia propia
 *   … --tope 300      → segundos que puede tardar una sentencia (120 si no se dice)
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { DESHACER_BAJO_EL_TOPE, REHACER_BAJO_EL_TOPE, reemplazosBajoElTope } from "./_deshacer_20261223024000.mjs";
import { escenaCambioPartido, REVISAR_CAMBIO_PARTIDO } from "./_escena_cambio_partido.mjs";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const argumento = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const BASE = argumento("--base") ?? "postgres";
const SOLO = argumento("--solo");
const TOPE = Number(argumento("--tope") ?? 120);
const RAPIDA = process.argv.includes("--rapida");
const OCHO = process.argv.includes("--ocho");
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de una tienda (seed)
const TERMINAL = "44444444-4444-4444-8444-0000000007a1"; // se crea dentro: una terminal con «Reportes financieros» ve solo su sede
const NADIE = "99999999-9999-4999-8999-999999999999"; // una cuenta que no existe
const FIRMA_ER = "retail.fn_estado_resultados(date,date,uuid)";
const CUERPO_ER = "retail.fn_estado_resultados_de(date,date,uuid,retail.diario_armado)"; // donde vive su cuerpo desde 20261224171000 (ADR-0774)
const FIRMA_PRES = "retail.fn_presupuesto_vs_real_de(date,uuid,date,retail.fila_estado_resultados[],date,date,uuid)";
const FIRMA_STOCK = "retail.fn_bal_stock(date)";

function psql(sql) {
  return execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"], {
    input: sql,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

let casos = 0;
let fallas = 0;
function esperar(nombre, ok, detalle) {
  casos++;
  if (!ok) fallas++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}${!ok && detalle ? `\n    ${String(detalle).slice(0, 900)}` : ""}`);
}

// Qué funciones cambia la migración (se lee de ella): solo se rompen a propósito las que cambió.
const FUNCIONES = new Set(reemplazosBajoElTope().map((r) => r.firma));
if (FUNCIONES.size === 0) {
  console.error("No encuentro los reemplazos de supabase/migrations/20261223024000_finanzas_bajo_el_tope.sql: sin ellos no hay versión de antes que comparar.");
  process.exit(1);
}
const MIGRACION = readFileSync(new URL("../../supabase/migrations/20261223024000_finanzas_bajo_el_tope.sql", import.meta.url), "utf8");
// Los índices de las PARTES 2 a 4 (se leen de ahí): con `--ocho`, la versión de antes se mide sin ellos.
const INDICES = [...MIGRACION.matchAll(/^create index if not exists (\w+) on/gm)].map((m) => m[1]);

// ---- --ocho: ocho llamadas seguidas en una misma conexión, como las que hace la API ---------------------------------------------------------
if (OCHO) {
  if (BASE === "postgres") {
    console.error("✗ --ocho mide la versión de antes sin los índices, y eso bloquea movimientos y ventas mientras dura: córrelo contra una copia tuya, con --base.");
    process.exit(1);
  }
  const hoy = "retail.fn_hoy_lima()";
  const mes = `date_trunc('month', ${hoy})::date`;
  const mesAnterior = `(${mes} - interval '1 month')::date`;
  const finAnterior = `(${mes} - 1)`;
  const resumen = (partes) => `select (retail.fn_resumen_finanzas_partes(null, false, ${partes}) - 'ms')::text as r`;
  const LECTURAS = [
    ["ER", "estado de resultados, mes en curso", `select * from retail.fn_estado_resultados(${mes}, ${hoy}, null)`],
    ["ER", "estado de resultados, mes anterior", `select * from retail.fn_estado_resultados(${mesAnterior}, ${finAnterior}, null)`],
    ["ER", "estado de resultados, un año", `select * from retail.fn_estado_resultados((${hoy} - interval '1 year')::date + 1, ${hoy}, null)`],
    ["PRES", "presupuesto, mes en curso", `select * from retail.fn_presupuesto_vs_real(${mes}, null, null)`],
    ["BAL", "balance por tienda, hoy", "select * from retail.fn_balance_por_tienda(null)"],
    ["BAL", "balance por tienda, fin del mes anterior", `select * from retail.fn_balance_por_tienda(${finAnterior})`],
    ["STOCK", "valor del stock, fin del mes anterior", `select * from retail.fn_bal_stock(${finAnterior})`],
    ["RES", "Resumen, el mes con el balance", resumen("array['resultados_mes','presupuesto','balance']")],
    ["RES", "Resumen, el mes anterior", resumen("array['resultados_anterior']")],
  ].filter(([grupo]) => !SOLO || SOLO.startsWith(grupo));
  // Cada versión en su propia conexión: si compartieran una, la segunda empezaría con los planes que dejó la primera.
  const seguidas = (consulta, deAntes) =>
    psql(`
set statement_timeout = '${TOPE}s';
set lock_timeout = '10s';
begin;
set local search_path = retail, public, extensions;
create function pg_temp.una(i int, q text) returns text language plpgsql as $f$
declare j json; h text;
begin
  execute format('explain (analyze, buffers, timing off, format json) create temp table ocho_%s on commit drop as %s', i, q) into j;
  execute format('select md5(coalesce(string_agg(t::text, chr(10) order by t::text), '''')) from ocho_%s t', i) into h;
  j := j -> 0;
  return concat_ws('|', 'OCHO', (j -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (j -> 'Plan' ->> 'Shared Read Blocks')::bigint, j -> 'Plan' ->> 'Temp Read Blocks',
                   round((j ->> 'Execution Time')::numeric), h);
end $f$;
${deAntes ? `${DESHACER_BAJO_EL_TOPE}drop index if exists ${INDICES.map((n) => `retail.${n}`).join(", ")};` : ""}
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) as _lider \\gset
${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `select pg_temp.una(${n}, $q$${consulta}$q$);`).join("\n")}
rollback;
`)
      .split("\n")
      .filter((l) => l.startsWith("OCHO|"))
      .map((l) => l.split("|"))
      .map(([, bloques, temporales, ms, huella]) => ({ bloques: Number(bloques), temporales: Number(temporales), ms: Number(ms), huella }));
  const miles = (n) => (n / 1000).toFixed(1);
  const enLinea = (v) => `bloques (miles) ${v.map((x) => miles(x.bloques)).join(" ")} · temporales ${miles(v[7].temporales)} · ms ${v.map((x) => x.ms).join(" ")}`;
  console.log(`Ocho llamadas seguidas en una conexión, como líder · base: ${BASE}\n`);
  for (const [, nombre, consulta] of LECTURAS) {
    try {
      const antes = seguidas(consulta, true);
      const despues = seguidas(consulta, false);
      const respuestas = new Set([...antes, ...despues].map((x) => x.huella));
      const costo = (x) => x.bloques + x.temporales;
      const peores = despues.filter((x, n) => costo(x) > costo(antes[n]) * 1.02 + 100).length;
      esperar(`${nombre}: las ocho responden lo mismo que la versión de antes`, antes.length === 8 && despues.length === 8 && respuestas.size === 1, [...respuestas].join(" "));
      esperar("  y ninguna lee más que la de antes en su lugar, tampoco desde la sexta", peores === 0, `${peores} de 8 leen más`);
      console.log(`    antes    ${enLinea(antes)}\n    después  ${enLinea(despues)}`);
    } catch (err) {
      esperar(nombre, false, err.stderr ?? err.message);
    }
  }
  console.log(`\n${casos - fallas} de ${casos} · base: ${BASE}${SOLO ? ` · solo ${SOLO}` : ""}`);
  process.exit(fallas ? 1 : 0);
}

// ---- Las sedes de la base (se leen antes: cada caso es una sentencia con su sede escrita) -------------------------------------------------
let sedes, T1, T2, TALLER;
try {
  const previa = psql(`
select 'SEDE|' || u.id || '|' || u.tipo || '|' || u.nombre from retail.ubicaciones u where u.activo and u.tipo in ('tienda', 'taller') order by u.nombre;
with t1 as (select c.ubicacion_asignada_id as id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${MICAELA}')
select 'ELEGIDAS|' || coalesce((select id::text from t1), '') || '|' ||
       -- La otra tienda: donde opera una empresa aliada si la hay (ahí el diario pregunta de quién es cada línea); si no, cualquier otra.
       coalesce((select es.ubicacion_id::text from retail.empresa_sedes es join retail.ubicaciones u on u.id = es.ubicacion_id
                  where es.empresa_id <> retail.fn_empresa_casa_id() and u.tipo = 'tienda' and u.activo and u.id <> (select id from t1) order by u.nombre limit 1),
                (select u.id::text from retail.ubicaciones u where u.tipo = 'tienda' and u.activo and u.id <> (select id from t1) order by u.nombre limit 1), '') || '|' ||
       coalesce((select u.id::text from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1), '');`);
  const filas = previa.split("\n").map((l) => l.split("|"));
  sedes = filas.filter((f) => f[0] === "SEDE").map(([, id, tipo, ...nombre]) => ({ id, tipo, nombre: nombre.join("|") }));
  [, T1, T2, TALLER] = filas.find((f) => f[0] === "ELEGIDAS") ?? [];
} catch (err) {
  console.error(`✗ No se pudieron leer las sedes de «${BASE}»:\n${String(err.stderr ?? err.message).slice(0, 2000)}`);
  process.exit(1);
}
if (!T1 || !T2 || !TALLER) {
  console.error(`✗ La base «${BASE}» no tiene lo que la escena necesita: la tienda de la integrante del seed, otra tienda activa y un Taller.`);
  process.exit(1);
}
const SEDES = RAPIDA ? sedes.filter((s) => [T1, T2, TALLER].includes(s.id)) : sedes;

// ---- Ayudantes de la transacción ------------------------------------------------------------------------------------------------------
const AYUDANTES = `
create temp table k (n text primary key, id uuid not null default gen_random_uuid());
create function pg_temp.k(p text) returns uuid language sql as $f$
  insert into k (n) values (p) on conflict (n) do update set n = excluded.n returning id
$f$;
-- Un movimiento de inventario con su fecha, aplicado al stock como lo hace el sistema (como en balance.mjs).
create function pg_temp.mov(p_n text, p_var uuid, p_ubic uuid, p_tipo text, p_cant int, p_motivo text, p_cuando timestamptz, p_venta_item uuid default null)
returns uuid language plpgsql as $f$
begin
  insert into retail.movimientos (id, variante_id, ubicacion_id, tipo, cantidad, motivo, created_at, venta_item_id)
  values (pg_temp.k(p_n), p_var, p_ubic, p_tipo, p_cant, p_motivo, p_cuando, p_venta_item);
  perform retail.fn_aplicar_movimiento(pg_temp.k(p_n));
  return pg_temp.k(p_n);
end $f$;
-- Una entrada que deja su fila en la historia de costos con la fecha de la escena.
create function pg_temp.entrada_con_costo(p_n text, p_var uuid, p_ubic uuid, p_cant int, p_anterior numeric, p_costo numeric, p_cuando timestamptz)
returns void language plpgsql as $f$
begin
  insert into retail.movimientos (id, variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
  values (pg_temp.k(p_n), p_var, p_ubic, 'entrada', p_cant, 'compra', p_cuando);
  insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (p_var, 0, p_anterior, p_cant, p_costo, p_costo, 'compra', pg_temp.k(p_n), p_cuando);
  perform retail.fn_aplicar_movimiento(pg_temp.k(p_n));
end $f$;
create temp table huellas (fase text, caso text, quien text, huella text, filas bigint);
create function pg_temp.soy(p_quien text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', case p_quien
      when 'lider' then '${FELIPE}' when 'integrante' then '${MICAELA}' when 'terminal' then '${TERMINAL}' else '${NADIE}' end,
    'role', 'authenticated')::text, true);
end $f$;
-- La huella de una lectura para una cuenta: md5 de sus filas ordenadas. Un error (sin permiso, rango inválido) también es una respuesta.
create function pg_temp.tomar(p_fase text, p_caso text, p_quien text, p_sql text) returns void language plpgsql as $f$
declare v_h text; v_n bigint;
begin
  perform pg_temp.soy(p_quien);
  begin
    execute format('select md5(coalesce(string_agg(t::text, E''\\n'' order by t::text), '''')), count(*) from (%s) t', p_sql) into v_h, v_n;
  exception when others then
    v_h := 'ERROR ' || sqlstate || ' ' || sqlerrm; v_n := -1;
  end;
  insert into huellas values (p_fase, p_caso, p_quien, v_h, v_n);
end $f$;
`;

// ---- La escena --------------------------------------------------------------------------------------------------------------------------
const ESCENA = `
create temp table e as
select h.hoy, date_trunc('month', h.hoy)::date as mes, (date_trunc('month', h.hoy) - interval '1 month')::date as mes_ant,
       (date_trunc('month', h.hoy) - interval '1 day')::date as fin_ant, (date_trunc('month', h.hoy) - interval '2 months')::date as mes_foto,
       (date_trunc('month', h.hoy) - interval '1 month' - interval '1 day')::date as fin_foto,
       '${T1}'::uuid as t1, '${T2}'::uuid as t2, '${TALLER}'::uuid as taller,
       null::uuid as va, null::uuid as vb, null::uuid as vc
  from (select retail.fn_hoy_lima() as hoy) h;
-- Tres prendas que ya existen (no se crea catálogo): sus movimientos y costos de la escena se deshacen con la transacción.
update e set va = x.a[1], vb = x.a[2], vc = x.a[3]
  from (select array_agg(v.id order by v.id) as a
          from (select id from retail.variantes where id <> '22222222-2222-4222-8222-222222222222' order by id limit 3) v) x;
select 'ESCENA|prendas|' || (vc is not null) from e;

-- Quién mira: la integrante con «Reportes financieros» (ve todo) y una terminal de la otra tienda con el mismo módulo (ve solo la suya).
insert into retail.rol_modulos (rol_id, modulo)
select r, 'reportes_financieros' from unnest(array[retail.fn_rol_por_clave('integrante'), retail.fn_rol_por_clave('terminal_administrativa')]) r
on conflict do nothing;
insert into auth.users (id, aud, role, email) values ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal@prueba-bajo-el-tope.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
select e.t2, 'Terminal (prueba bajo el tope)', retail.fn_rol_por_clave('terminal_administrativa'), '${TERMINAL}', true from e;

-- Metas de las dos tiendas: por día de la semana (los siete, así no dependen de la meta suelta de la sede), una por mes y dos por fecha
-- (una en 0: ese día no tiene meta).
insert into retail.ubicacion_metas_dia (ubicacion_id, dia_semana, meta)
select x.u, d, 2000 + 317.25 * d + x.mas from e cross join lateral (values (e.t1, 0), (e.t2, 450.5)) x(u, mas), generate_series(0, 6) d
  on conflict (ubicacion_id, dia_semana) do update set meta = excluded.meta;
insert into retail.ubicacion_metas_mes (ubicacion_id, mes, dia_semana, meta) select e.t2, e.mes, 4, 3333.33 from e
  on conflict (ubicacion_id, mes, dia_semana) do update set meta = excluded.meta;
insert into retail.ubicacion_metas_fecha (ubicacion_id, fecha, meta)
select x.u, x.f, x.m from e cross join lateral (values (e.t1, e.mes + 2, 7777.77), (e.t2, e.mes + 1, 0), (e.t1, e.mes_ant + 9, 4321)) x(u, f, m)
  on conflict (ubicacion_id, fecha) do update set meta = excluded.meta;
-- Topes del presupuesto (una tienda, la otra, la empresa y el Taller) y uno del mes anterior.
insert into retail.presupuestos (mes, ubicacion_id, cuenta, monto)
select x.m, x.u, x.c, x.v
  from e cross join lateral (values (e.mes, e.t1, '635', 2000), (e.mes, e.t2, '636', 150), (e.mes, null::uuid, '636', 500),
                                    (e.mes, e.taller, '241', 800), (e.mes_ant, e.t1, '635', 1900)) x(m, u, c, v)
  on conflict (mes, ubicacion_id, cuenta) do update set monto = excluded.monto;
-- Gastos de hoy: de las dos tiendas, de la empresa, y los que caen en las cuentas del Taller (tela 241, maquila 231) anotados en el Taller,
-- en una tienda y sin sede. Sin IGV: un gasto con IGV pide su comprobante.
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
select x.u, x.c, x.d, e.hoy, x.v, 0, 'transferencia', 'vigente'
  from e cross join lateral (values (e.t1, 'alquileres', 'Alquiler (prueba bajo el tope)', 2360), (e.t2, 'luz', 'Luz (prueba bajo el tope)', 236),
                                    (e.taller, 'telas_insumos', 'Tela del Taller (prueba)', 1180), (e.taller, 'maquila', 'Maquila (prueba)', 590),
                                    (e.t2, 'telas_insumos', 'Tela anotada en una tienda (prueba)', 118),
                                    (null::uuid, 'internet', 'Internet de la empresa (prueba)', 354),
                                    (null::uuid, 'telas_insumos', 'Tela sin sede (prueba)', 59)) x(u, c, d, v);
-- Un gasto fijo que todavía no llega y otro que ya llegó.
with f as (
  insert into retail.gastos_fijos (ubicacion_id, categoria, descripcion, comprobante_tipo, monto, dia_del_mes, activo)
  select x.u, x.c, x.d, x.t, x.v, 28, true
    from e cross join lateral (values (e.t2, 'internet', 'Internet fijo (prueba)', 'factura', 118),
                                      (e.t1, 'alquileres', 'Alquiler fijo (prueba)', 'sin_comprobante', 1500)) x(u, c, d, t, v)
  returning id, ubicacion_id, categoria, monto, comprobante_tipo
)
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado, gasto_fijo_id)
select f.ubicacion_id, f.categoria, 'El fijo que ya llegó (prueba)', (select hoy from e), f.monto, 0, 'transferencia', 'vigente', f.id
  from f where f.comprobante_tipo = 'sin_comprobante';
-- El punto de partida del Balance, si la base no tiene: sin él no hay tela, en proceso ni a prueba del Taller que leer.
insert into retail.saldos_iniciales (fecha, cuenta, debe, haber, origen, nota)
select (e.mes - interval '3 months')::date, x.c, x.d, x.h, 'manual', 'prueba bajo el tope'
  from e cross join lateral (values ('101', 1000, 0), ('241', 300, 0), ('231', 200, 0), ('50', 0, 1500)) x(c, d, h)
 where not exists (select 1 from retail.saldos_iniciales);
-- Stock de hace meses, para valorizarlo a una fecha pasada. La prenda A entró hace 220 días SIN fila de costo (a esa fecha vale el costo
-- «anterior» de su primera fila: 25), y después tiene cuatro filas en su historia: 40 hace 200 días, 70 hace 100, 55,50 hace 160 y, anotada
-- la última, una de hace 190 días (61): manda el orden en que se anotó, no la fecha. La B no tiene historia (vale su costo de hoy). La C
-- está en el Taller, con su costo propio de hace 170 días.
select pg_temp.mov('a0', e.va, e.t1, 'entrada', 3, 'compra', now() - interval '220 days') from e;
select pg_temp.entrada_con_costo('a1', e.va, e.t1, 10, 25.00, 40.00, now() - interval '200 days') from e;
select pg_temp.entrada_con_costo('a2', e.va, e.t1, 5, 40.00, 70.00, now() - interval '100 days') from e;
select pg_temp.entrada_con_costo('a3', e.va, e.t1, 2, 31.00, 55.50, now() - interval '160 days') from e;
select pg_temp.entrada_con_costo('a4', e.va, e.t1, 1, 44.00, 61.00, now() - interval '190 days') from e;
select pg_temp.mov('b1', e.vb, e.t2, 'entrada', 8, 'compra', now() - interval '150 days') from e;
select pg_temp.mov('c1', e.vc, e.taller, 'entrada', 6, 'compra', now() - interval '180 days') from e;
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, created_at)
select e.vc, e.taller, 6, 33.33, 0, 33.33, 33.33, 'apertura', now() - interval '170 days' from e;
-- Una venta de hoy en la primera tienda, con una línea sin costo (el estado de resultados la cuenta aparte) y su IGV.
insert into retail.ventas (id, ubicacion_id, estado, created_at) select pg_temp.k('v1'), e.t1, 'completada', now() from e;
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario)
select pg_temp.k('v1a'), pg_temp.k('v1'), e.va, 1, 118.00, 0, 0 from e;
insert into retail.venta_pagos (venta_id, metodo, monto) values (pg_temp.k('v1'), 'efectivo', 118.00);
select pg_temp.mov('v1m', e.va, e.t1, 'salida', 1, 'venta', now(), pg_temp.k('v1a')) from e;
-- Una venta y un gasto en cada uno de los dos meses anteriores: así su diario tiene líneas aunque la base esté recién sembrada.
insert into retail.ventas (id, ubicacion_id, estado, created_at)
select pg_temp.k(x.n), x.u, 'completada', (x.f + time '12:00') at time zone 'America/Lima'
  from e cross join lateral (values ('v2', e.t1, e.mes_foto + 9), ('v3', e.t2, e.mes_ant + 9)) x(n, u, f);
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario)
select pg_temp.k(x.n || 'a'), pg_temp.k(x.n), e.vb, 1, 59.90, 0, 21.50 from e cross join (values ('v2'), ('v3')) x(n);
insert into retail.venta_pagos (venta_id, metodo, monto) select pg_temp.k(x.n), 'yape', 59.90 from (values ('v2'), ('v3')) x(n);
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
select x.u, 'alquileres', 'Alquiler de un mes pasado (prueba)', x.f, 1180, 0, 'transferencia', 'vigente'
  from e cross join lateral (values (e.t2, e.mes_foto + 4), (null::uuid, e.mes_foto + 4), (e.t1, e.mes_ant + 4)) x(u, f);
-- Historias de costo al azar (semilla fija) para la mitad de las prendas con stock: tres filas cada una, con fechas en cualquier orden y, en el
-- Taller, las suyas. Lo que decide es la última que se anotó hasta esa fecha, no la de fecha mayor. Sin disparadores ni movimientos: aquí solo
-- importa cómo se lee la historia.
select setseed(0.761);
set local session_replication_role = replica;
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
select x.v, 1, round((5 + random() * 90)::numeric, 2), 1, 1, round((5 + random() * 90)::numeric, 2), 'compra', gen_random_uuid(), now() - random() * interval '400 days'
  from (select s.v, g from (select distinct st.variante_id as v from retail.stock st where st.cantidad > 0) s, generate_series(1, 3) g
         where get_byte(uuid_send(s.v), 15) % 2 = 0 order by g, s.v) x;
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
select x.v, x.u, 1, round((5 + random() * 90)::numeric, 2), 1, 1, round((5 + random() * 90)::numeric, 2), 'compra', gen_random_uuid(), now() - random() * interval '400 days'
  from (select s.v, s.u, g from (select distinct st.variante_id as v, st.ubicacion_id as u from retail.stock st join retail.ubicaciones ub on ub.id = st.ubicacion_id and ub.tipo = 'taller'
                                  where st.cantidad > 0) s, generate_series(1, 2) g
         where get_byte(uuid_send(s.v), 14) % 2 = 0 order by g, s.v) x;
set local session_replication_role = origin;
select 'ESCENA|costos al azar|' || (count(*) > 20) from retail.costo_historial h where not exists (select 1 from retail.movimientos m where m.id = h.movimiento_id);
${escenaCambioPartido(`'${T2}'`)}
${REVISAR_CAMBIO_PARTIDO}
-- La foto del diario, encendida y tomada para los dos meses anteriores con la escena ya puesta: es el diario de esos meses, línea por línea. Todo
-- lo de arriba tocó fechas pasadas y configuración, y eso vence fotos: como se vuelven a tomar, sus marcas se quitan.
update retail.parametros_finanzas set usar_foto_diario = true where id;
delete from retail.diario_vencido_marcas;
select set_config('request.jwt.claims', '{"role":"service_role"}', true) as _servicio \\gset
select 'ESCENA|fotos tomadas|' || ((retail.tomar_foto_diario(e.mes_foto) ->> 'lineas')::int > 0 and (retail.tomar_foto_diario(e.mes_ant) ->> 'lineas')::int > 0) from e;
-- Y un gasto que llega tarde al mes anterior: su disparador vence la foto de ese mes (el diario lo arma en vivo) y la del otro sigue al día.
select pg_temp.soy('lider');
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
select e.t1, 'luz', 'Luz que llegó tarde (prueba)', e.mes_ant + 11, 177, 0, 'transferencia', 'vigente' from e;
select 'ESCENA|un mes con la foto al día y otro vencido|' || (retail.fn_foto_diario_vale(e.mes_foto) and not retail.fn_foto_diario_vale(e.mes_ant)) from e;
-- Que los dos caminos se recorren de verdad: una línea marcada a mano en cada foto aparece en el diario del mes al día y no en el del vencido.
savepoint testigo;
update retail.diario_foto_lineas f set glosa = 'TESTIGO' where f.ctid in (select min(x.ctid) from retail.diario_foto_lineas x, e where x.mes in (e.mes_foto, e.mes_ant) group by x.mes);
select 'ESCENA|el mes al día se lee de su foto y el vencido, en vivo|' ||
       (exists (select 1 from e, retail.fn_diario(e.mes_foto, e.fin_foto, null) d where d.glosa = 'TESTIGO')
        and not exists (select 1 from e, retail.fn_diario(e.mes_ant, e.fin_ant, null) d where d.glosa = 'TESTIGO'));
rollback to savepoint testigo;
`;

// ---- Los casos: cada lectura es UNA sentencia; la misma lista corre con la versión nueva y con la de antes --------------------------------
const comilla = (s) => s.replace(/'/g, "''");
const e = (columna) => `(select ${columna} from e)`;
const uuid = (id) => `'${id}'::uuid`;
const lista = [];
const tomar = (caso, quien, plantilla, ...args) =>
  lista.push({ caso, sql: `select pg_temp.tomar(:'fase', '${comilla(caso)}', '${quien}', format($s$${plantilla}$s$${args.map((a) => `, ${a}`).join("")}));` });
const QUIENES = ["lider", "integrante", "terminal", "nadie"];

// Estado de resultados: cada cuenta, cada rango; el líder, además, por cada sede; la terminal, su tienda pedida y una ajena.
const RANGOS = [
  ["mes en curso", e("mes"), e("hoy")],
  ["mes con la foto al día", e("mes_foto"), e("fin_foto")],
  ["mes con la foto vencida", e("mes_ant"), e("fin_ant")],
  ["un año", "(select (hoy - interval '1 year')::date + 1 from e)", e("hoy")],
  ["vacío", e("hoy - 11000"), e("hoy - 10970")],
  ["un día", e("hoy"), e("hoy")],
  ["al revés", e("hoy"), e("mes_ant")],
];
for (const [nombre, desde, hasta] of RANGOS) {
  for (const q of QUIENES) tomar(`ER ${nombre} · lo suyo`, q, "select * from retail.fn_estado_resultados(%L, %L, null)", desde, hasta);
  for (const s of SEDES) tomar(`ER ${nombre} · ${s.nombre}`, "lider", "select * from retail.fn_estado_resultados(%L, %L, %L)", desde, hasta, uuid(s.id));
  tomar(`ER ${nombre} · su tienda, pedida`, "terminal", "select * from retail.fn_estado_resultados(%L, %L, %L)", desde, hasta, uuid(T2));
  tomar(`ER ${nombre} · una tienda ajena`, "terminal", "select * from retail.fn_estado_resultados(%L, %L, %L)", desde, hasta, uuid(T1));
}
// Presupuesto contra lo real: el mes en curso (a hoy, al día 1 y al último día), los dos anteriores y el que viene.
const MESES = [
  ["mes en curso", e("mes"), "null::date"],
  ["mes en curso, al día 1", e("mes"), e("mes")],
  ["mes en curso, al último día", e("mes"), "(select (mes + interval '1 month - 1 day')::date from e)"],
  ["mes con la foto al día", e("mes_foto"), "null::date"],
  ["mes con la foto vencida", e("mes_ant"), "null::date"],
  ["mes con la foto vencida, a su día 12", e("mes_ant"), e("mes_ant + 11")],
  ["mes que viene", "(select (mes + interval '1 month')::date from e)", "null::date"],
];
for (const [nombre, mes, hoy] of MESES) {
  for (const q of QUIENES) tomar(`PRES ${nombre} · lo suyo`, q, "select * from retail.fn_presupuesto_vs_real(%L, null, %L)", mes, hoy);
  for (const s of SEDES) tomar(`PRES ${nombre} · ${s.nombre}`, "lider", "select * from retail.fn_presupuesto_vs_real(%L, %L, %L)", mes, uuid(s.id), hoy);
  tomar(`PRES ${nombre} · una tienda ajena`, "terminal", "select * from retail.fn_presupuesto_vs_real(%L, %L, %L)", mes, uuid(T1), hoy);
}
// El balance de cada sede y el valor de su mercadería: hoy y seis fechas pasadas.
const CORTES = [
  ["hoy", "null::date"],
  ["ayer", e("hoy - 1")],
  ["fin del mes vencido", e("fin_ant")],
  ["fin del mes con foto", e("fin_foto")],
  ["hace 120 días", e("hoy - 120")],
  ["hace 210 días", e("hoy - 210")],
  ["antes de todo", e("hoy - 11000")],
];
for (const [nombre, corte] of CORTES) {
  for (const q of QUIENES) tomar(`BAL por tienda ${nombre}`, q, "select * from retail.fn_balance_por_tienda(%L)", corte);
  tomar(`BAL de una sede ${nombre}`, "lider", "select * from retail.fn_balance_general(%L, %L)", corte, uuid(TALLER));
  tomar(`STOCK valor ${nombre}`, "lider", "select * from retail.fn_bal_stock(%L)", `coalesce(${corte}, ${e("hoy")})`);
}
// El Balance general sin sede (CAYLA entera), con cada cuenta, y el de una tienda, a tres fechas.
for (const [nombre, corte] of CORTES.filter(([n]) => ["hoy", "fin del mes vencido", "hace 120 días"].includes(n))) {
  for (const q of ["lider", "integrante", "terminal"]) tomar(`BAL general ${nombre}`, q, "select * from retail.fn_balance_general(%L, null)", corte);
  tomar(`BAL de una tienda ${nombre}`, "lider", "select * from retail.fn_balance_general(%L, %L)", corte, uuid(T2));
}
// Más fechas para el valor del stock: con las historias al azar, cada una decide el costo de otra manera.
for (const dias of [30, 75, 160, 250, 330]) tomar(`STOCK valor hace ${dias} días`, "lider", "select * from retail.fn_bal_stock(%L)", e(`hoy - ${dias}`));
tomar("STOCK por el otro camino, fin del mes vencido", "lider", "select * from retail.fn_bal_otro_camino(%L)", e("fin_ant"));
// El Resumen por partes (sin «ms», que es su cronómetro): los grupos que pide la web, el balance junto al mes y la lectura entera.
const PARTES = [
  ["rápido", "array['cuentas','por_pagar','flujo','igv','campanas','egresos','fijos','raros','cierre','sin_cuenta']"],
  ["mes", "array['resultados_mes','presupuesto']"],
  ["mes con balance", "array['resultados_mes','presupuesto','balance']"],
  ["avisos", "array['resultados_anterior']"],
  ["solo el balance", "array['balance']"],
  ["entero", "null"],
];
for (const [nombre, partes] of PARTES) {
  const leer = (sede, empresa) => `select (retail.fn_resumen_finanzas_partes(${sede}, ${empresa}, ${partes}) - 'ms')::text`;
  for (const q of QUIENES) tomar(`RES ${nombre} · lo suyo`, q, leer("null", "false"));
  tomar(`RES ${nombre} · la empresa`, "lider", leer("null", "true"));
  for (const [sede, cual] of [[T1, "una tienda"], [T2, "la otra tienda"], [TALLER, "el Taller"]]) tomar(`RES ${nombre} · ${cual}`, "lider", leer(`'${sede}'`, "false"));
}
const elegidos = SOLO ? lista.filter((c) => c.caso.startsWith(SOLO)) : lista;
if (elegidos.length === 0) {
  console.error(`✗ Ningún caso empieza con «${SOLO}» (ER, PRES, BAL, STOCK, RES).`);
  process.exit(1);
}
const CASOS = elegidos.map((c) => c.sql).join("\n");

// ---- Los controles: cada función rota a propósito, y la lectura que tiene que notarlo (contra su referencia, tomada justo antes) -----------
const romper = (firma, de, a) => `do $romper$
declare v_def text := pg_get_functiondef('${firma}'::regprocedure);
begin
  if position($q$${de}$q$ in v_def) = 0 then
    raise exception 'El control no encuentra el texto que rompe en ${firma}: actualiza finanzas_bajo_el_tope.mjs.';
  end if;
  execute replace(v_def, $q$${de}$q$, $q$${a}$q$);
end $romper$;`;
const control = (nombre, firma, de, a, plantilla, ...args) => {
  const leer = (fase) => `select pg_temp.tomar('${fase}', '${nombre}', 'lider', format($s$${plantilla}$s$${args.map((x) => `, ${x}`).join("")}));`;
  return `${leer("referencia")}\n${romper(firma, de, a)}\n${leer("rota")}\n${romper(firma, a, de)}`;
};
const COSTO = "else coalesce(dt.costo, hc.costo, dc.costo, v.costo, 0) end";
const CONTROLES_POSIBLES = [
  [FIRMA_STOCK, "un sol de más por prenda", "con un sol de más por prenda, el valor del stock a una fecha pasada SÍ sale distinto",
    [COSTO, COSTO.replace(" end", " + 1 end"), "select * from retail.fn_bal_stock(%L)", e("hoy - 120")]],
  [FIRMA_STOCK, "un sol de más por prenda, en el balance", "y el balance de cada sede a esa fecha también",
    [COSTO, COSTO.replace(" end", " + 1 end"), "select * from retail.fn_balance_por_tienda(%L)", e("hoy - 120")]],
  [FIRMA_STOCK, "la historia de costos leída al revés", "con la historia de costos leída al revés, la prenda de varios costos vale otra cosa",
    [COSTO, "else coalesce(dt.costo, dc.costo, hc.costo, v.costo, 0) end", "select * from retail.fn_bal_stock(%L)", e("hoy - 120")]],
  [FIRMA_PRES, "un día de menos en la meta a la fecha", "con un día de menos en la meta a la fecha, el presupuesto SÍ sale distinto",
    ["filter (where d::date <= v_corte)", "filter (where d::date < v_corte)", "select * from retail.fn_presupuesto_vs_real(%L, null, null)", e("mes")]],
  [FIRMA_ER, "un sol de más en el IGV de lo vendido", "con un sol de más en el IGV de lo vendido, el estado de resultados SÍ sale distinto",
    ["select a.ubicacion_id as u, sum(a.haber - a.debe) as igv", "select a.ubicacion_id as u, sum(a.haber - a.debe) + 1 as igv",
      "select * from retail.fn_estado_resultados(%L, %L, null)", e("mes"), e("hoy")]],
  [FIRMA_ER, "la línea vendida sin costo, sin contar", "sin contar la línea vendida sin costo, el estado de resultados SÍ sale distinto",
    ["and vi.costo_unitario = 0 and vi.variante_id <>", "and vi.costo_unitario = -1 and vi.variante_id <>",
      "select * from retail.fn_estado_resultados(%L, %L, null)", e("mes"), e("hoy")]],
].filter(([firma]) => FUNCIONES.has(firma));
const CONTROLES = CONTROLES_POSIBLES.map(([firma, clave, , args]) => control(clave, firma === FIRMA_ER ? CUERPO_ER : firma, ...args)).join("\n");

// ---- La corrida -------------------------------------------------------------------------------------------------------------------------
const HUELLA_FUNCIONES = `(select md5(string_agg(md5(p.prosrc), ',' order by p.proname)) from pg_proc p
   where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_estado_resultados', 'fn_estado_resultados_de', 'fn_presupuesto_vs_real_de', 'fn_bal_stock'))`;
const def = (firma) => `pg_get_functiondef('${firma}'::regprocedure)`;
const todas = (xs) => xs.filter(Boolean).join("\n   and ");
const GUION = `
set statement_timeout = '${TOPE}s';
set lock_timeout = '10s';
begin;
set local search_path = retail, public, extensions;
${AYUDANTES}
${ESCENA}
select 'ESTRUCTURA|aplicada|' || (${todas([
  FUNCIONES.has(FIRMA_ER) && `position('iv as materialized (' in ${def(CUERPO_ER)}) > 0 and position('dz as materialized (' in ${def(CUERPO_ER)}) > 0`,
  FUNCIONES.has(FIRMA_PRES) && `position('metas as materialized (' in ${def(FIRMA_PRES)}) > 0`,
  FUNCIONES.has(FIRMA_STOCK) && `position('hasta_el_corte' in ${def(FIRMA_STOCK)}) > 0`,
])});
select 'ESTRUCTURA|permisos|' || (not has_function_privilege('authenticated', '${FIRMA_STOCK}', 'execute')
   and not has_function_privilege('authenticated', '${FIRMA_PRES}', 'execute')
   and has_function_privilege('authenticated', '${FIRMA_ER}', 'execute')
   and not has_function_privilege('anon', '${FIRMA_ER}', 'execute'));
select 'ESTRUCTURA|indices|' || (${todas(INDICES.map((i) => `to_regclass('retail.${i}') is not null`))});
create temp table huella_nueva as select ${HUELLA_FUNCIONES} as h;
\\set fase nueva
${CASOS}
${DESHACER_BAJO_EL_TOPE}
select 'ESTRUCTURA|deshecha|' || ((select h from huella_nueva) <> ${HUELLA_FUNCIONES}
   and ${todas([
     FUNCIONES.has(FIRMA_ER) && `position('iv as materialized (' in ${def(FIRMA_ER)}) = 0`,
     FUNCIONES.has(FIRMA_PRES) && `position('retail.fn_meta_mes(un.u, v_ini)' in ${def(FIRMA_PRES)}) > 0`,
     FUNCIONES.has(FIRMA_STOCK) && `position('fn_costo_en_al' in ${def(FIRMA_STOCK)}) > 0`,
   ])});
\\set fase vieja
${CASOS}
${REHACER_BAJO_EL_TOPE}
select 'ESTRUCTURA|rehecha|' || ((select h from huella_nueva) = ${HUELLA_FUNCIONES});
${CONTROLES}
select 'ESTRUCTURA|tras los controles|' || ((select h from huella_nueva) = ${HUELLA_FUNCIONES});
select 'CASO|' || n.caso || '|' || n.quien || '|' || (n.huella = v.huella) || '|' || n.filas || '|' || left(n.huella, 60) || '|' || left(v.huella, 60)
  from huellas n join huellas v on v.fase = 'vieja' and v.caso = n.caso and v.quien = n.quien
 where n.fase = 'nueva' order by n.caso, n.quien;
select 'SOLO|' || count(*) from huellas n where n.fase = 'nueva' and not exists (select 1 from huellas v where v.fase = 'vieja' and v.caso = n.caso and v.quien = n.quien);
select 'CONTROL|' || r.caso || '|' || (r.huella <> n.huella) || '|' || n.filas || '|' || left(r.huella, 40)
  from huellas r join huellas n on n.fase = 'referencia' and n.caso = r.caso
 where r.fase = 'rota' order by r.caso;
rollback;
`;

let salida;
try {
  salida = psql(GUION);
} catch (err) {
  console.error(`✗ La corrida se cortó en «${BASE}»:\n${String(err.stderr ?? err.message).slice(0, 3000)}`);
  process.exit(1);
}
const lineas = salida.split("\n").filter((l) => /^(ESCENA|ESTRUCTURA|CASO|SOLO|CONTROL)\|/.test(l)).map((l) => l.split("|"));
const de = (tipo) => lineas.filter((l) => l[0] === tipo);
const estructura = new Map(de("ESTRUCTURA").map((l) => [l[1], l[2]]));

const escena = new Map(de("ESCENA").map((l) => [l[1], l[2]]));
esperar("la escena tiene tres prendas para su stock, y prendas con historias de costo al azar", escena.get("prendas") === "true" && escena.get("costos al azar") === "true", salida.slice(0, 400));
esperar("la escena tiene un cambio pagado con efectivo y Yape: el diario de hoy lo reparte entre Caja y Bancos, y cuadra (ADR-0753)", escena.get("cambio partido") === "true", JSON.stringify([...escena]));
esperar("y otro de una prenda de la empresa aliada, que su cuenta ve (sin aliada en la base, no aplica)", ["true", "no hay aliada"].includes(escena.get("cambio partido de la aliada")), JSON.stringify([...escena]));
esperar("la escena tiene un mes con la foto del diario al día y otro con la foto vencida por un gasto que llegó tarde", escena.get("fotos tomadas") === "true" && escena.get("un mes con la foto al día y otro vencido") === "true", JSON.stringify([...escena]));
esperar("y los dos caminos se recorren: el mes al día se lee de su foto y el vencido se arma en vivo", escena.get("el mes al día se lee de su foto y el vencido, en vivo") === "true", JSON.stringify([...escena]));
esperar("la migración 20261223024000 está aplicada en esta base (cada función con su cuerpo nuevo)", estructura.get("aplicada") === "true", "Aplícala antes: sin ella se compararía cada función consigo misma.");
esperar(`los ${INDICES.length} índices de las PARTES 2 a 4 están`, INDICES.length > 0 && estructura.get("indices") === "true");
esperar("los permisos no cambiaron: las dos de uso interno siguen cerradas y el estado de resultados lo llama solo quien tiene sesión", estructura.get("permisos") === "true");
esperar("la versión de antes se pudo armar (los reemplazos de la migración, al revés)", estructura.get("deshecha") === "true", "El ayudante _deshacer_20261223024000.mjs no devolvió las funciones a su cuerpo de main.");
esperar("y al rehacerlos, y después de los controles, las funciones quedan al byte como las dejó la migración", estructura.get("rehecha") === "true" && estructura.get("tras los controles") === "true");

const comparaciones = de("CASO").map(([, caso, quien, igual, filas, nueva, vieja]) => ({ caso, quien, igual: igual === "true", filas: Number(filas), nueva, vieja }));
const GRUPOS = [
  ["ER ", "el estado de resultados"],
  ["PRES ", "el presupuesto contra lo real"],
  ["BAL por tienda ", "el balance de cada sede"],
  ["BAL de una ", "el balance de una sede (fn_balance_general)"],
  ["BAL general ", "el Balance general de CAYLA entera"],
  ["STOCK ", "el valor de la mercadería (fn_bal_stock y fn_bal_otro_camino)"],
  ["RES ", "el Resumen por partes"],
];
for (const [prefijo, nombre] of GRUPOS) {
  if (!elegidos.some((c) => c.caso.startsWith(prefijo))) continue;
  const suyos = comparaciones.filter((c) => c.caso.startsWith(prefijo));
  const malos = suyos.filter((c) => !c.igual);
  const conDatos = suyos.filter((c) => c.filas > 0).length;
  const conError = suyos.filter((c) => c.filas < 0).length;
  esperar(
    `${nombre}: ${suyos.length} comparaciones, la versión nueva responde lo mismo que la de antes (${conDatos} con filas, ${conError} con el mismo error)`,
    suyos.length > 0 && malos.length === 0,
    malos.slice(0, 6).map((c) => `${c.caso} [${c.quien}]: nueva ${c.nueva} ≠ vieja ${c.vieja}`).join("\n    "),
  );
  esperar(`${nombre}: algún caso trae filas (la comparación no es de vacíos)`, conDatos > 0, `${suyos.length} casos, ninguno con filas`);
}
esperar("ningún caso quedó sin su pareja de la versión de antes", de("SOLO").some((l) => l[1] === "0") && comparaciones.length === elegidos.length, `${comparaciones.length} de ${elegidos.length}`);
if (!SOLO) {
  esperar(
    "los errores son los mismos: sin cuenta no se ve nada (42501), un rango al revés no es válido (P0001) y una terminal no ve una tienda ajena",
    comparaciones.some((c) => c.quien === "nadie" && c.nueva.startsWith("ERROR 42501")) &&
      comparaciones.some((c) => c.caso.startsWith("ER al revés") && c.nueva.startsWith("ERROR P0001")) &&
      comparaciones.some((c) => c.caso.includes("una tienda ajena") && c.quien === "terminal" && c.nueva.startsWith("ERROR 42501")),
  );
  esperar(
    "una terminal ve solo su sede y la integrante con el módulo lo ve todo: son caminos distintos del diario y los dos se compararon",
    (() => {
      const t = comparaciones.find((c) => c.caso === "ER mes en curso · lo suyo" && c.quien === "terminal");
      const g = comparaciones.find((c) => c.caso === "ER mes en curso · lo suyo" && c.quien === "integrante");
      return !!t && !!g && t.filas === 1 && g.filas > 1;
    })(),
  );
}

const controles = new Map(de("CONTROL").map(([, caso, distinta, filas]) => [caso, { distinta: distinta === "true", filas: Number(filas) }]));
for (const [, clave, nombre] of CONTROLES_POSIBLES) {
  esperar(`CONTROL · ${nombre}`, controles.get(clave)?.distinta === true && controles.get(clave)?.filas > 0, JSON.stringify([...controles]));
}

console.log(`\n${casos - fallas} de ${casos} · ${comparaciones.length} comparaciones · base: ${BASE}${RAPIDA ? " · rápida" : ""}${SOLO ? ` · solo ${SOLO}` : ""}`);
process.exit(fallas ? 1 : 0);
