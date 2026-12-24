#!/usr/bin/env node
/**
 * El libro del dinero se arma UNA vez por lectura (ADR-0769; `20261223214000_libro_del_dinero_una_vez.sql`) y ninguna respuesta cambia. Es la plata
 * que ve Finanzas: una cifra distinta no se nota mirando, así que se compara la respuesta entera, no una muestra.
 *
 * QUÉ PRUEBA
 *   · LA IGUALDAD: los saldos de las cuentas, el Flujo de varios días («Movimientos»), el Flujo entre dos fechas, la proyección, lo que no tiene
 *     cuenta y el Resumen por partes dan lo mismo con la versión nueva y con la de antes: md5 de la respuesta, caso por caso, error incluido.
 *     Como la API (rol `authenticated`), con siete cuentas: el líder, la integrante con cuatro juegos de módulos distintos, una terminal y una
 *     cuenta que no existe. Todas las sedes, y fechas a los dos lados de cada borde (el arranque de una cuenta, un cierre pasada la medianoche).
 *   · EL LIBRO SE PUEDE CORTAR POR FECHA: el libro hasta hoy, cortado en cada uno de los últimos 80 días, es renglón por renglón el libro armado
 *     hasta ese día. Es la regla que sostiene todo. Si `fn_dinero_libro` cambia, la prueba lo dice y pide revisar que lo nuevo se corte por la fecha de
 *     su renglón y sumarlo a la escena: una fuente que la escena no tiene no se vería.
 *   · SE ARMA UNA VEZ: se cuenta cuántas veces se llama a `fn_dinero_libro` en cada lectura. Ahora una; antes, trece en seis días y cinco en el Resumen.
 *   · UN LIBRO CORTO NO ENGAÑA: si a una lectura le dan un libro que no llega a su fecha, arma el suyo y responde lo mismo.
 *   · CERRADO POR DENTRO: nadie con sesión puede llamar a las internas, que reciben el libro (podría pasarles uno inventado).
 *   · CONTROL (la prueba puede fallar): con una regla rota a propósito —la puerta sin cortar por fecha, el día anterior cambiado por el mismo día, la
 *     tarjeta de crédito sumada como plata, un fondo gastado de más o archivado contado como «por volver»…— la comparación SÍ sale distinta. Y con
 *     cada una de las nueve fuentes del libro sin su corte por fecha, de a una, el libro largo cortado SÍ deja de ser el corto.
 *   · Con `--ocho`: OCHO llamadas seguidas en una misma conexión, como las que hace la API. Desde la sexta, PL/pgSQL puede pasar a un plan que no
 *     conoce las fechas (el «plan genérico»): las ocho responden lo mismo y ninguna lee más bloques que la versión de antes en su lugar.
 *
 * LA ESCENA se arma dentro de la transacción, con fechas relativas a hoy y azar de semilla fija, 75 días de plata por TODAS las fuentes del libro:
 * ventas, apartados, cambios (también con dos medios), devoluciones, pedidos web, pagos a proveedores y del Taller, reembolsos, gastos, activos,
 * movimientos de cada tipo y traslados del cierre; cuentas con arranque a media historia, una archivada, una tarjeta de crédito, una de otra empresa y
 * tres fondos de compras (uno gastado de más, otro archivado). Entra sin disparadores: aquí solo importa cómo se lee. Y se comprueba que está todo.
 *
 * CÓMO. Todo en UNA transacción con ROLLBACK. La versión de antes se arma deshaciendo los reemplazos de la propia migración (`_deshacer_20261223214000.mjs`).
 *
 * USO
 *   pnpm pruebas:libro-una-vez                     → contra la base `postgres` del stack local
 *   pnpm pruebas:libro-una-vez --base cayla_x      → contra otra base del mismo contenedor (una copia)
 *   … --ocho         → en vez de lo anterior, ocho llamadas seguidas de cada lectura, antes y después, cada una en su conexión
 *   … --ocho --solo resumen → solo las lecturas cuyo nombre lleva ese texto (para medir por partes)
 *   … --tope 300     → segundos que puede tardar una sentencia (120 si no se dice)
 */
import { execFileSync } from "node:child_process";
import { DESHACER_LIBRO_UNA_VEZ, REHACER_LIBRO_UNA_VEZ, md5DeAntes } from "./_deshacer_20261223214000.mjs";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const argumento = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const BASE = argumento("--base") ?? "postgres";
const TOPE = Number(argumento("--tope") ?? 120);
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de una tienda (seed)
const SANDRA = "22222222-2222-4222-8222-000000000005"; // líder (seed): aquí, la dueña de dos fondos
const TERMINAL = "44444444-4444-4444-8444-0000000007b9"; // se crea dentro de la transacción
const NADIE = "99999999-9999-4999-8999-999999999999"; // una cuenta que no existe
const LIBRO = "retail.dinero_libro_armado";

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
  console.log(`${ok ? "✓" : "✗"} ${nombre}${!ok && detalle ? `\n    ${String(detalle).slice(0, 1200)}` : ""}`);
}

if (!DESHACER_LIBRO_UNA_VEZ) {
  console.error("✗ No encuentro supabase/migrations/20261223214000_libro_del_dinero_una_vez.sql: sin ella no hay versión de antes que comparar.");
  process.exit(1);
}

// ---- --ocho: ocho llamadas seguidas en una misma conexión, como las que hace la API ---------------------------------------------------------
if (process.argv.includes("--ocho")) {
  const hoy = "retail.fn_hoy_lima()";
  const mes = `date_trunc('month', ${hoy})::date`;
  const LECTURAS = [
    ["«Movimientos», seis días", `select retail.fn_flujo_caja_real_dias(array(select ${hoy} - n from generate_series(0, 5) n))::text as r`],
    ["«Movimientos», un día", `select retail.fn_flujo_caja_real_dias(array[${hoy} - 1])::text as r`],
    ["el Flujo del mes", `select retail.fn_flujo_caja_real(${mes}, ${hoy})::text as r`],
    ["el Flujo de un año", `select retail.fn_flujo_caja_real(${hoy} - 365, ${hoy})::text as r`],
    ["la proyección", "select retail.fn_flujo_caja_proyeccion(6)::text as r"],
    ["los saldos de las cuentas", "select * from retail.fn_cuentas_dinero_saldos(null, null)"],
    ["lo que no tiene cuenta", "select * from retail.fn_dinero_sin_cuenta(null, null)"],
    ["lo rápido del Resumen", "select (retail.fn_resumen_finanzas_partes(null, false, array['cuentas','por_pagar','flujo','igv','campanas','egresos','fijos','raros','cierre','sin_cuenta']) - 'ms')::text as r"],
  ].filter(([nombre]) => nombre.toLowerCase().includes((argumento("--solo") ?? "").toLowerCase()));
  if (LECTURAS.length === 0) {
    console.error(`✗ «--solo ${argumento("--solo")}» no nombra ninguna lectura: no se midió nada.`);
    process.exit(1);
  }
  // Cada versión en su propia conexión: si compartieran una, la segunda empezaría con los planes que dejó la primera. Y las dos empiezan igual: la de
  // antes se arma deshaciendo la migración, y eso deja leído el catálogo; la nueva la deshace y la rehace, o su primera llamada saldría más cara de lo
  // que es (medido el 2026-12-23: parecían 1.800 bloques más y en dos bases naturales son 160).
  const seguidas = (consulta, deAntes) =>
    psql(`
set statement_timeout = '${TOPE}s';
begin;
create function pg_temp.libro_una_vez_una(i int, q text) returns text language plpgsql as $f$
declare j json; h text;
begin
  execute format('explain (analyze, buffers, timing off, format json) create temp table ocho_%s on commit drop as %s', i, q) into j;
  execute format('select md5(coalesce(string_agg(t::text, chr(10) order by t::text), '''')) from ocho_%s t', i) into h;
  j := j -> 0;
  return concat_ws('|', 'OCHO', (j -> 'Plan' ->> 'Shared Hit Blocks')::bigint + (j -> 'Plan' ->> 'Shared Read Blocks')::bigint, j -> 'Plan' ->> 'Temp Read Blocks',
                   round((j ->> 'Execution Time')::numeric), h);
end $f$;
${DESHACER_LIBRO_UNA_VEZ}
${deAntes ? "" : REHACER_LIBRO_UNA_VEZ}
select set_config('request.jwt.claims', '{"sub":"${FELIPE}","role":"authenticated"}', true) as _lider \\gset
${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `select pg_temp.libro_una_vez_una(${n}, $q$${consulta}$q$);`).join("\n")}
rollback;
`)
      .split("\n")
      .filter((l) => l.startsWith("OCHO|"))
      .map((l) => l.split("|"))
      .map(([, bloques, temporales, ms, huella]) => ({ bloques: Number(bloques), temporales: Number(temporales), ms: Number(ms), huella }));
  const miles = (n) => (n / 1000).toFixed(1);
  const enLinea = (v) => `bloques (miles) ${v.map((x) => miles(x.bloques)).join(" ")} · temporales ${miles(v[7].temporales)} · ms ${v.map((x) => x.ms).join(" ")}`;
  console.log(`Ocho llamadas seguidas en una conexión, como líder · base: ${BASE}\n`);
  for (const [nombre, consulta] of LECTURAS) {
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
  console.log(`\n${casos - fallas} de ${casos} · base: ${BASE}`);
  process.exit(fallas ? 1 : 0);
}

// ---- Las sedes de la base (se leen antes: cada caso es una sentencia con su sede escrita) -------------------------------------------------
let sedes, T1, T2, TALLER;
try {
  const filas = psql(`
select 'SEDE|' || u.id || '|' || u.tipo || '|' || u.nombre from retail.ubicaciones u where u.activo and u.tipo in ('tienda', 'taller') order by u.nombre;
with t1 as (select c.ubicacion_asignada_id as id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${MICAELA}')
select 'ELEGIDAS|' || coalesce((select id::text from t1), '') || '|' ||
       coalesce((select u.id::text from retail.ubicaciones u where u.tipo = 'tienda' and u.activo and u.id <> (select id from t1) order by u.nombre limit 1), '') || '|' ||
       coalesce((select u.id::text from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1), '');`)
    .split("\n")
    .map((l) => l.split("|"));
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

// ---- Ayudantes de la transacción ------------------------------------------------------------------------------------------------------
const QUIENES = {
  lider: { sub: FELIPE },
  // La integrante, con cuatro juegos de módulos: cada uno abre otra parte de las mismas lecturas.
  estados: { sub: MICAELA, modulos: ["reportes_financieros"] }, // ve CAYLA entera, pero no lo que hay en una caja abierta
  estados_y_caja: { sub: MICAELA, modulos: ["reportes_financieros", "caja"] }, // y esa también
  cuentas: { sub: MICAELA, modulos: ["cuentas_dinero"] }, // solo las cuentas de su tienda
  configuracion: { sub: MICAELA, modulos: ["configuracion", "reportes_financieros"] }, // también «lo que no tiene cuenta»
  terminal: { sub: TERMINAL },
  nadie: { sub: NADIE },
};
const AYUDANTES = `
create temp table k (n text primary key, id uuid not null default gen_random_uuid());
create function pg_temp.libro_una_vez_k(p text) returns uuid language sql as $f$
  insert into k (n) values (p) on conflict (n) do update set n = excluded.n returning id
$f$;
create function pg_temp.libro_una_vez_uno(p text[]) returns text language sql volatile as $f$ select p[1 + floor(random() * cardinality(p))::int] $f$;
create function pg_temp.libro_una_vez_azar(p_de numeric, p_a numeric) returns numeric language sql volatile as $f$ select round((p_de + random()::numeric * (p_a - p_de)), 2) $f$;
create function pg_temp.libro_una_vez_dia(p_hasta int) returns date language sql volatile as $f$ select retail.fn_hoy_lima() - floor(random() * p_hasta)::int $f$;
create function pg_temp.libro_una_vez_hora(p_dia date) returns timestamptz language sql volatile as $f$
  select (p_dia + time '08:00' + random() * interval '15 hours 30 minutes') at time zone 'America/Lima'
$f$;
create temp table huellas (fase text, caso text, quien text, huella text, filas bigint);
create temp table quienes (quien text primary key, sub text not null, modulos text[]);
insert into quienes values ${Object.entries(QUIENES)
  .map(([quien, { sub, modulos }]) => `('${quien}', '${sub}', ${modulos ? `array[${modulos.map((m) => `'${m}'`).join(", ")}]` : "null"})`)
  .join(", ")};
-- Entrar como alguien: su sesión y, para la integrante, los módulos de ese juego en su rol (se quitan todos los de plata y se ponen los suyos).
create function pg_temp.libro_una_vez_soy(p_quien text) returns void language plpgsql as $f$
declare v record;
begin
  select * into strict v from quienes q where q.quien = p_quien;
  if v.modulos is not null then
    delete from retail.rol_modulos where rol_id = retail.fn_rol_por_clave('integrante')
      and modulo in ('reportes_financieros', 'caja', 'cuentas_dinero', 'configuracion', 'cierre_mes', 'cayla_global');
    insert into retail.rol_modulos (rol_id, modulo) select retail.fn_rol_por_clave('integrante'), m from unnest(v.modulos) m;
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', v.sub, 'role', 'authenticated')::text, true);
end $f$;
-- La huella de una lectura para una cuenta: md5 de sus filas, en el orden en que llegan (también es parte de la respuesta). Un error (sin permiso, un
-- rango inválido) es una respuesta más. \`p_api\`: con el rol de la API; las internas, con el dueño (nadie más puede llamarlas).
create function pg_temp.libro_una_vez_tomar(p_fase text, p_caso text, p_quien text, p_api boolean, p_sql text) returns void language plpgsql as $f$
declare v_h text; v_n bigint;
begin
  perform pg_temp.libro_una_vez_soy(p_quien);
  begin
    if p_api then perform set_config('role', 'authenticated', true); end if;
    execute format('select md5(coalesce(string_agg(t.n || t.f, E''\\n'' order by t.n), '''')), count(*) from (select row_number() over () as n, x::text as f from (%s) x) t', p_sql)
      into v_h, v_n;
  exception when others then
    v_h := 'ERROR ' || sqlstate || ' ' || sqlerrm; v_n := -1;
  end;
  perform set_config('role', 'none', true);
  insert into huellas values (p_fase, p_caso, p_quien, v_h, v_n);
end $f$;
`;

// ---- La escena --------------------------------------------------------------------------------------------------------------------------
const uno = (...xs) => `pg_temp.libro_una_vez_uno(array[${xs.map((x) => `'${x}'`).join(", ")}])`;
const azar = (a, b) => `pg_temp.libro_una_vez_azar(${a}, ${b})`;
const dia = (n = 75) => `pg_temp.libro_una_vez_dia(${n})`;
const hora = (d) => `pg_temp.libro_una_vez_hora(${d})`;
const k = (n) => `pg_temp.libro_una_vez_k('${n}')`;
const lima = (col) => `(${col} at time zone 'America/Lima')::date`;
const TIENDA = `(case when random() < 0.5 then e.t1 else e.t2 end)`;
// Una cuenta sellada en cuatro de cada diez renglones; el resto la deduce el libro (o no la sabe).
const SELLADA = `(case when random() < 0.4 then pg_temp.libro_una_vez_cuenta() end)`;
const ESCENA = `
create temp table e as
select h.hoy, date_trunc('month', h.hoy)::date as mes, '${T1}'::uuid as t1, '${T2}'::uuid as t2, '${TALLER}'::uuid as taller, retail.fn_empresa_casa_id() as casa,
       (select x.id from retail.empresas x where x.id <> retail.fn_empresa_casa_id() order by x.orden, x.nombre limit 1) as otra,
       (select p.id from public.personas p where p.auth_user_id = '${MICAELA}') as micaela, (select p.id from public.personas p where p.auth_user_id = '${SANDRA}') as sandra,
       (select p.id from public.personas p where p.auth_user_id = '${FELIPE}') as felipe
  from (select retail.fn_hoy_lima() as hoy) h;
select 'ESCENA|empresa aliada y personas|' || (otra is not null and micaela is not null and sandra is not null) from e;

-- La terminal: con los dos módulos de plata que se le pueden dar.
insert into auth.users (id, aud, role, email) values ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal@prueba-libro-una-vez.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo) select e.t2, 'Terminal (prueba libro)', retail.fn_rol_por_clave('terminal_administrativa'), '${TERMINAL}', true from e;

select setseed(0.769);
set local session_replication_role = replica;
insert into retail.rol_modulos (rol_id, modulo) select retail.fn_rol_por_clave('terminal_administrativa'), m from unnest(array['reportes_financieros', 'cuentas_dinero']) m on conflict do nothing;

-- El cajón y la caja fuerte de cada sede de la escena, si la base no los tiene (las tiendas de una carga de volumen nacen sin ellos).
insert into retail.cuentas_dinero (nombre, tipo, cuenta_contable, ubicacion_id, empresa_id, orden)
select x.t || ' de la prueba · ' || u.nombre, x.t, '101', u.id, e.casa, 500
  from e cross join lateral (values (e.t1), (e.t2), (e.taller)) s(id) join retail.ubicaciones u on u.id = s.id cross join (values ('cajon'), ('caja_fuerte')) x(t)
 where not exists (select 1 from retail.cuentas_dinero c where c.ubicacion_id = u.id and c.tipo = x.t);

-- Las cuentas: un banco que arranca hace 35 días, otro sin arranque, uno archivado con saldo, una máquina de cobro que arranca hace 20, una tarjeta de
-- crédito, un banco de la otra empresa y tres fondos: uno con plata, uno gastado de más y uno archivado con saldo.
update retail.cuentas_dinero c set archivada_en = now() from e where c.tipo = 'fondo' and c.persona_id in (e.micaela, e.sandra) and c.archivada_en is null;
insert into retail.cuentas_dinero (id, nombre, tipo, cuenta_contable, saldo_inicial, saldo_desde, archivada_en, persona_id, empresa_id, orden)
select ${"pg_temp.libro_una_vez_k(x.n)"}, x.n || ' (prueba libro)', x.tipo, x.contable, x.saldo, x.desde, x.archivada, x.persona, x.empresa, x.orden
  from e cross join lateral (values
    ('banco', 'banco', '104', 1500.50, e.hoy - 35, null::timestamptz, null::uuid, e.casa, 501),
    ('banco2', 'banco', '104', 0, null::date, null, null, e.casa, 502),
    ('archivado', 'banco', '104', 300, e.hoy - 60, now() - interval '10 days', null, e.casa, 503),
    ('maquina', 'por_abonar', '105', 80.25, e.hoy - 20, null, null, e.casa, 504),
    ('tarjeta', 'tarjeta_credito', '451', 0, null, null, null, e.casa, 1),
    ('ajena', 'banco', '104', 0, null, null, null, e.otra, 505),
    ('fondo_con_plata', 'fondo', '1413', 0, null, null, e.micaela, e.casa, 506),
    ('fondo_en_rojo', 'fondo', '1413', 0, null, null, e.sandra, e.casa, 507),
    ('fondo_archivado', 'fondo', '1413', 0, null, now() - interval '5 days', e.sandra, e.casa, 508)
  ) x(n, tipo, contable, saldo, desde, archivada, persona, empresa, orden);
create temp table cuentas as select c.id, c.tipo from retail.cuentas_dinero c where c.nombre like '% (prueba libro)' or c.tipo in ('caja_fuerte', 'por_rendir');
-- Una cuenta al azar, sorteada en cada renglón (una subconsulta suelta se sortearía una sola vez por sentencia).
create function pg_temp.libro_una_vez_cuenta() returns uuid language plpgsql volatile as $f$ begin return (select c.id from cuentas c order by random() limit 1); end $f$;
-- A qué cuenta entra cada cobro: en la primera tienda cambia a mitad de la historia; en la otra, la transferencia no tiene cuenta.
insert into retail.medios_de_cobro (ubicacion_id, medio, cuenta_id, vigente_desde)
select x.u, x.m, x.c, x.d
  from e cross join lateral (values (e.t1, 'yape', ${k("banco")}, e.hoy - 60), (e.t1, 'yape', ${k("banco2")}, e.hoy - 12), (e.t1, 'transferencia', ${k("banco")}, e.hoy - 70),
                                    (e.t1, 'tarjeta', ${k("maquina")}, e.hoy - 65), (e.t2, 'plin', ${k("ajena")}, e.hoy - 65), (e.t2, 'qr', ${k("maquina")}, e.hoy - 65)) x(u, m, c, d);

-- Una caja por sede y por día (casi todos los días), que cierra entre las 9 y la medianoche; la de hoy de la primera tienda sigue abierta.
create temp table cajas_prueba as
select gen_random_uuid() as id, x.u, e.hoy - n as dia, (e.hoy - n + time '21:00' + random() * interval '2 hours 59 minutes') at time zone 'America/Lima' as cierre
  from e cross join generate_series(0, 74) n cross join lateral (values (e.t1), (e.t2), (e.taller)) x(u)
 where random() < 0.85 and (n > 0 or x.u <> e.t1);
insert into cajas_prueba select ${k("noche")}, e.t1, e.hoy - 200, (e.hoy - 200 + time '23:58') at time zone 'America/Lima' from e;
insert into cajas_prueba select ${k("noche cercana")}, e.t2, e.hoy - 3, (e.hoy - 3 + time '23:58') at time zone 'America/Lima' from e;
insert into retail.cajas (id, ubicacion_id, estado, monto_apertura, monto_cierre_sistema, monto_cierre_real, monto_fondo, abierta_en, cerrada_en, es_prueba)
select c.id, c.u, 'cerrada', ${azar(50, 200)}, case when random() < 0.9 then ${azar(200, 900)} end, ${azar(200, 900)}, case when random() < 0.8 then ${azar(50, 200)} end,
       (c.dia + time '09:00') at time zone 'America/Lima', c.cierre, random() < 0.04 and c.id not in (select id from k)
  from cajas_prueba c;
insert into retail.cajas (id, ubicacion_id, estado, monto_apertura, abierta_en)
select ${k("abierta")}, e.t1, 'abierta', 120.40, (e.hoy + time '00:30') at time zone 'America/Lima' from e
 where not exists (select 1 from retail.cajas x where x.ubicacion_id = e.t1 and x.estado = 'abierta');
insert into cajas_prueba select k.id, e.t1, e.hoy, null from e, k where k.n = 'abierta' and exists (select 1 from retail.cajas x where x.id = k.id);

-- Los traslados del cierre: hasta hora y media después, así que varios caen al día siguiente. Dos lo hacen seguro.
insert into retail.caja_traslados (caja_id, destino, monto, referencia, creado_en, cuenta_dinero_id, empresa_id)
select x.id, x.destino, ${azar(50, 400)}, 'prueba libro', x.cierre + random() * interval '90 minutes', case when x.destino = 'banco' and random() < 0.5 then ${k("banco")} end,
       case when x.destino = 'claudia' then e.otra end
  from e, (select c.*, ${uno("caja_fuerte", "caja_fuerte", "banco", "lider", "claudia")} as destino from cajas_prueba c, generate_series(1, 2) i where c.cierre is not null and random() < 0.6 offset 0) x;
insert into retail.caja_traslados (caja_id, destino, monto, creado_en)
select c.id, 'caja_fuerte', 77.70, c.cierre + interval '9 minutes' from cajas_prueba c where c.id in (select id from k where n in ('noche', 'noche cercana'));

-- Entradas y salidas del cajón, cada una con lo que la respalda (o sin nada: «por clasificar»).
create temp table del_cajon as
select gen_random_uuid() as id, x.*, case x.tipo when 'ingreso' then ${uno("nada", "apartado", "pedido", "reembolso", "aporte")}
         else ${uno("nada", "deposito", "retiro", "no es gasto", "gasto", "activo", "pago", "pago del Taller", "devuelve apartado", "devuelve pedido")} end as uso
  from (select c.id as caja_id, c.u, c.dia, ${uno("ingreso", "egreso", "egreso")} as tipo, ${azar(5, 120)} as monto from cajas_prueba c, generate_series(1, 4) i where random() < 0.6 offset 0) x;
insert into retail.caja_movimientos (id, caja_id, tipo, monto, motivo, created_at) select d.id, d.caja_id, d.tipo, d.monto, 'prueba libro', ${hora("d.dia")} from del_cajon d;
insert into retail.egresos_no_gasto (caja_movimiento_id, tipo, motivo, revisado_en, revertido_en)
select d.id, x.t, 'prueba libro', now() - interval '1 day', case when random() < 0.15 then now() end
  from (select id, ${uno("deposito", "retiro", "ajuste", "otro")} as t from del_cajon where uso = 'no es gasto' offset 0) x join del_cajon d on d.id = x.id;

-- Movimientos de dinero: los que salen o entran por el cajón y, entre las demás cuentas, los de cada tipo; algunos anulados.
insert into retail.movimientos_dinero (tipo, fecha, cuenta_origen_id, cuenta_destino_id, monto, caja_movimiento_id, caja_ingreso_id, referencia)
select case d.uso when 'deposito' then 'deposito' when 'retiro' then 'retiro' else 'aporte' end, d.dia,
       case when d.uso <> 'aporte' then (select c.id from retail.cuentas_dinero c where c.tipo = 'cajon' and c.ubicacion_id = d.u) end,
       case d.uso when 'deposito' then ${k("banco")} when 'aporte' then (select c.id from retail.cuentas_dinero c where c.tipo = 'cajon' and c.ubicacion_id = d.u) end,
       d.monto, case when d.uso <> 'aporte' then d.id end, case when d.uso = 'aporte' then d.id end, 'prueba libro'
  from del_cajon d where d.uso in ('deposito', 'retiro', 'aporte');
create temp table movs as
select gen_random_uuid() as id, x.*, case when x.tipo = 'abono_tarjeta' and random() < 0.6 then ${azar(1, 9)} else 0 end as comision, random() < 0.08 as anulado
  from (select ${uno("aporte", "prestamo", "sobrante_por_explicar", "pago_deuda_fondo", "retiro", "devolucion_prestamo", "pago_planilla", "pago_sunat", "pago_claure", "faltante_por_explicar", "faltante_fondo_asumido", "deposito", "entre_cuentas", "entrega_fondo", "devolucion_fondo", "pago_tarjeta", "abono_tarjeta", "abono_tarjeta")} as tipo,
               ${dia()} as fecha, ${azar(10, 900)} as monto from generate_series(1, 260) offset 0) x;
insert into retail.gastos (id, categoria, descripcion, fecha, monto_total, medio_pago, cuenta_dinero_id)
select gen_random_uuid(), 'comision_bancaria', 'comisión ' || m.id, m.fecha, m.comision, 'transferencia', ${k("maquina")} from movs m where m.comision > 0;
insert into retail.movimientos_dinero (id, tipo, fecha, cuenta_origen_id, cuenta_destino_id, monto, comision, gasto_comision_id, rendicion_id, empresa_id, referencia, estado, motivo_anulacion, anulado_en)
select m.id, m.tipo, m.fecha,
       case when m.tipo in ('aporte', 'prestamo', 'sobrante_por_explicar', 'pago_deuda_fondo') then null when m.tipo = 'abono_tarjeta' then ${k("maquina")}
            when m.tipo in ('devolucion_fondo', 'faltante_fondo_asumido') then m.un_fondo else m.una end,
       case when m.tipo in ('retiro', 'devolucion_prestamo', 'pago_planilla', 'pago_sunat', 'pago_claure', 'faltante_por_explicar', 'faltante_fondo_asumido') then null
            when m.tipo = 'abono_tarjeta' then ${k("banco")} when m.tipo = 'pago_tarjeta' then ${k("tarjeta")} when m.tipo = 'entrega_fondo' then m.un_fondo
            when m.tipo = 'devolucion_fondo' then m.una else m.otra_cuenta end,
       m.monto, m.comision, (select g.id from retail.gastos g where g.descripcion = 'comisión ' || m.id), case when m.tipo in ('faltante_fondo_asumido', 'pago_deuda_fondo') then gen_random_uuid() end,
       case when m.tipo = 'pago_claure' then e.otra end, 'prueba libro', case when m.anulado then 'anulado' else 'vigente' end, case when m.anulado then 'prueba' end, case when m.anulado then now() end
  from e, (select x.*, (select c.id from cuentas c where c.tipo in ('banco', 'caja_fuerte', 'por_abonar') and x.id is not null order by random() limit 1) as una,
                  (select c.id from cuentas c where c.tipo in ('por_rendir', 'fondo', 'tarjeta_credito') and x.id is not null order by random() limit 1) as otra_cuenta,
                  (select c.id from cuentas c where c.tipo = 'fondo' and x.id is not null order by random() limit 1) as un_fondo from movs x offset 0) m;
-- Los tres fondos, seguros: uno con plata, uno gastado de más y el archivado con saldo a favor.
insert into retail.movimientos_dinero (tipo, fecha, cuenta_origen_id, cuenta_destino_id, monto)
select 'entrega_fondo', e.hoy - x.d, ${k("banco2")}, x.c, x.m from e cross join lateral (values (${k("fondo_con_plata")}, 90000, 74), (${k("fondo_archivado")}, 70000, 50)) x(c, m, d)
union all select 'devolucion_fondo', e.hoy - 40, ${k("fondo_en_rojo")}, ${k("banco2")}, 120000 from e;

-- Ventas con uno o dos medios, algunas anuladas o de prueba.
create temp table ventas_prueba as
select gen_random_uuid() as id, x.*, (select c.id from cajas_prueba c where c.u = x.u and c.dia = x.dia limit 1) as caja_id
  from (select ${TIENDA} as u, ${dia()} as dia, random() as suerte from e, generate_series(1, 520) offset 0) x;
insert into retail.ventas (id, ubicacion_id, caja_id, created_at, estado, motivo_anulacion, anulado_en, es_prueba)
select v.id, v.u, v.caja_id, ${hora("v.dia")}, case when v.suerte < 0.07 then 'anulada' else 'completada' end, case when v.suerte < 0.07 then 'prueba' end, case when v.suerte < 0.07 then now() end, v.suerte > 0.97
  from ventas_prueba v;
insert into retail.venta_pagos (venta_id, metodo, monto, cuenta_dinero_id)
select x.id, x.metodo, ${azar(9, 260)}, case when x.metodo in ('efectivo', 'anticipo') then null else ${SELLADA} end
  from (select v.id, ${uno("efectivo", "yape", "plin", "tarjeta", "transferencia", "qr", "anticipo")} as metodo from ventas_prueba v, generate_series(1, 2) i where i = 1 or random() < 0.25 offset 0) x;

-- Apartados: su adelanto (en efectivo entra al cajón) y los que se devuelven.
create temp table apartados as
select gen_random_uuid() as id, x.*, row_number() over () as n from (select ${TIENDA} as u, ${dia()} as dia, random() < 0.3 as devuelto, ${uno("yape", "plin", "transferencia", "tarjeta")} as medio, ${azar(20, 90)} as adelanto from e, generate_series(1, 60) offset 0) x;
insert into apartados select gen_random_uuid(), d.u, d.dia, d.uso = 'devuelve apartado', 'efectivo', d.monto, 1000 + row_number() over () from del_cajon d where d.uso in ('apartado', 'devuelve apartado');
insert into retail.separaciones (id, codigo, ubicacion_id, caja_id, clienta_nombres, clienta_apellidos, comprobante_tipo, creado_por, total, adelanto, vence_el, devolucion_medio, devolucion_numero, estado,
                                 liberada_en, liberada_por, liberada_motivo, devuelta_en, devuelta_por, devolucion_medio_real, devolucion_cuenta_id, devolucion_caja_movimiento_id, created_at)
select a.id, 'PRUEBA-LIBRO-' || a.n, a.u, coalesce((select c.id from cajas_prueba c where c.u = a.u and c.dia = a.dia limit 1), gen_random_uuid()), 'Prueba', 'Libro', 'boleta', e.felipe, 200, a.adelanto, a.dia + 30, 'yape', '999999999',
       case when a.devuelto then 'devuelta' else 'abierta' end, case when a.devuelto then ${hora("least(a.dia + 3, e.hoy)")} end, case when a.devuelto then e.felipe end, case when a.devuelto then 'vencio' end,
       case when a.devuelto then ${hora("least(a.dia + 4, e.hoy)")} end, case when a.devuelto then e.felipe end, case when a.devuelto then a.medio end, case when a.devuelto and a.medio <> 'efectivo' then ${SELLADA} end,
       case when a.devuelto and a.medio = 'efectivo' then d.id end, ${hora("a.dia")}
  from e, apartados a left join (select d.*, 1000 + row_number() over () as n from del_cajon d where d.uso in ('apartado', 'devuelve apartado')) d on d.n = a.n;
insert into retail.separacion_pagos (separacion_id, metodo, monto, created_at, cuenta_dinero_id) select a.id, a.medio, a.adelanto, ${hora("a.dia")}, ${SELLADA} from apartados a where a.medio <> 'efectivo';
insert into retail.separacion_pagos (separacion_id, metodo, monto, created_at, caja_movimiento_id) select gen_random_uuid(), 'efectivo', d.monto, ${hora("d.dia")}, d.id from del_cajon d where d.uso = 'apartado';

-- Cambios con diferencia a favor de la clienta o de CAYLA, algunos pagados con dos medios; y devoluciones.
create temp table cambios_prueba as
select gen_random_uuid() as id, x.*, (select c.id from cajas_prueba c where c.u = x.u and c.dia = x.dia limit 1) as caja_id
  from (select ${TIENDA} as u, ${dia()} as dia, ${uno("efectivo", "yape", "plin", "tarjeta", "transferencia", "qr", "mixto")} as medio, ${azar(-90, 90)} as diferencia from e, generate_series(1, 90) offset 0) x;
insert into retail.cambios (id, venta_item_id, ubicacion_id, cantidad, diferencia, metodo_pago_diferencia, created_at, caja_id, cuenta_dinero_id)
select c.id, gen_random_uuid(), c.u, 1, c.diferencia, c.medio, ${hora("c.dia")}, c.caja_id, case when c.medio not in ('efectivo', 'mixto') then ${SELLADA} end from cambios_prueba c;
insert into retail.cambio_pagos (cambio_id, metodo, monto, cuenta_dinero_id)
select c.id, x.m, x.v, case when x.m <> 'efectivo' then ${SELLADA} end from cambios_prueba c cross join lateral (values ('efectivo', 12.30), ('yape', 21.40), ('tarjeta', -5.10)) x(m, v) where c.medio = 'mixto';
insert into retail.devoluciones (venta_id, ubicacion_id, estado, motivo, reembolso_monto, reembolso_metodo, aprobado_en, created_at, caja_id, reembolso_cuenta_id)
select x.id, x.u, x.estado, 'prueba libro', ${azar(10, 150)}, x.medio, case when x.estado <> 'pendiente' then ${hora("x.dia")} end, ${hora("x.dia")}, x.caja_id, case when x.medio <> 'efectivo' then ${SELLADA} end
  from (select v.id, v.u, v.dia, v.caja_id, ${uno("aprobada", "aprobada", "aprobada", "pendiente", "rechazada")} as estado, ${uno("efectivo", "yape", "plin", "tarjeta", "transferencia")} as medio from ventas_prueba v where v.suerte between 0.1 and 0.25 offset 0) x;

-- Pedidos web: pagos aprobados, anulados por error y devueltos al cliente.
insert into retail.pedidos_web (id, clienta_id, ubicacion_id, estado, total, confirmado_en, confirmado_por, creado_en)
select ${"pg_temp.libro_una_vez_k('pedido ' || n)"}, gen_random_uuid(), ${TIENDA}, 'confirmado', 500, now(), e.felipe, now() - interval '80 days' from e, generate_series(1, 6) n;
insert into retail.pedido_web_pagos (pedido_id, origen, medio, monto, estado, numero_operacion, registrado_por, registrado_en, anulado_en, anulado_por, anulado_motivo, cuenta_dinero_id)
select x.pedido, 'tienda', x.medio, ${azar(10, 90)}, case when x.fin = 'aprobado' then 'aprobado' else 'anulado' end, (76900000 + x.n)::text, e.felipe, ${hora("x.dia")},
       case when x.fin <> 'aprobado' then ${hora("least(x.dia + 2, e.hoy)")} end, case when x.fin <> 'aprobado' then e.felipe end, case when x.fin <> 'aprobado' then x.fin end, ${SELLADA}
  from e, (select n, pg_temp.libro_una_vez_k('pedido ' || (1 + n % 6)) as pedido, ${uno("yape", "plin", "transferencia")} as medio, ${uno("aprobado", "aprobado", "devuelto_al_cliente", "error_al_anotar")} as fin, ${dia()} as dia from generate_series(1, 48) n offset 0) x;
insert into retail.pedido_web_pagos (pedido_id, origen, medio, monto, estado, registrado_por, registrado_en, caja_movimiento_id, anulado_en, anulado_por, anulado_motivo, anulado_caja_movimiento_id)
select ${k("pedido 1")}, 'tienda', 'efectivo', d.monto, case d.uso when 'pedido' then 'aprobado' else 'anulado' end, e.felipe, ${hora("d.dia")}, case d.uso when 'pedido' then d.id else gen_random_uuid() end,
       case when d.uso <> 'pedido' then ${hora("d.dia")} end, case when d.uso <> 'pedido' then e.felipe end, case when d.uso <> 'pedido' then 'devuelto_al_cliente' end, case when d.uso <> 'pedido' then d.id end
  from e, del_cajon d where d.uso in ('pedido', 'devuelve pedido');

-- Compras de mercadería, gasto y activo con sus pagos (también del cajón); lo que devuelve un proveedor; los pagos del Taller.
create temp table facturas as select gen_random_uuid() as id, n, ${uno("mercaderia", "mercaderia", "gasto", "activo")} as naturaleza, ${dia()} as dia from generate_series(1, 40) n;
insert into retail.compras (id, proveedor_id, tipo, serie, numero, fecha_emision, condicion, subtotal, igv, total, naturaleza, ubicacion_gestion_id)
select f.id, (select p.id from retail.proveedores p order by p.id limit 1), 'nota_venta', 'PRUL', (769000 + f.n)::text, f.dia, 'contado', 5000, 0, 5000, f.naturaleza, e.t1 from facturas f, e;
insert into retail.compra_pagos (id, compra_id, fecha, monto, metodo, ubicacion_id, cuenta_dinero_id)
select gen_random_uuid(), x.f, x.dia, ${azar(20, 700)}, x.metodo, case when random() < 0.7 then ${TIENDA} end, case when x.metodo <> 'saldo_a_favor' then ${SELLADA} end
  from e, (select (select f.id from facturas f where i > 0 order by random() limit 1) as f, ${dia()} as dia, ${uno("transferencia", "yape", "plin", "efectivo", "deposito", "tarjeta", "otro", "saldo_a_favor")} as metodo from generate_series(1, 110) i offset 0) x;
insert into retail.compra_pagos (compra_id, fecha, monto, metodo, ubicacion_id, caja_movimiento_id) select (select f.id from facturas f where d.id is not null order by random() limit 1), d.dia, d.monto, 'efectivo', d.u, d.id from del_cajon d where d.uso = 'pago';
insert into retail.proveedor_creditos (proveedor_id, tipo, monto, fecha, metodo, cuenta_dinero_id, caja_movimiento_id)
select (select p.id from retail.proveedores p order by p.id limit 1), 'reembolso', x.monto, x.dia, x.metodo, x.cuenta, x.cm
  from (select ${azar(10, 200)} as monto, ${dia()} as dia, 'transferencia' as metodo, ${SELLADA} as cuenta, null::uuid as cm from generate_series(1, 24)
        union all select d.monto, d.dia, 'efectivo', null, d.id from del_cajon d where d.uso = 'reembolso') x;
insert into retail.proveedores_produccion (id, nombre, rubro) select ${k("taller externo")}, 'Taller externo (prueba libro)', coalesce((select p.rubro from retail.proveedores_produccion p limit 1), 'maquila');
insert into retail.comprobantes_produccion (id, proveedor_id, tipo, serie, numero, fecha_emision, condicion, subtotal, igv, total) select ${k("papel del Taller")}, ${k("taller externo")}, 'nota_venta', 'PRUL', '769', e.hoy - 70, 'contado', 9000, 0, 9000 from e;
insert into retail.comprobantes_produccion_pagos (comprobante_id, fecha, monto, metodo, cuenta_dinero_id, caja_movimiento_id)
select ${k("papel del Taller")}, x.dia, x.monto, x.metodo, x.cuenta, x.cm
  from (select ${dia()} as dia, ${azar(10, 300)} as monto, 'transferencia' as metodo, ${SELLADA} as cuenta, null::uuid as cm from generate_series(1, 30)
        union all select d.dia, d.monto, 'efectivo', null, d.id from del_cajon d where d.uso = 'pago del Taller') x;

-- Gastos y activos sin comprobante; en efectivo salen del cajón o de una cuenta.
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, medio_pago, cuenta_dinero_id, caja_movimiento_id, estado, motivo_anulacion, anulado_en)
select x.u, x.categoria, 'gasto de la prueba', x.dia, x.monto, x.medio, x.cuenta, x.cm, case when x.suerte < 0.06 then 'anulado' else 'vigente' end, case when x.suerte < 0.06 then 'prueba' end, case when x.suerte < 0.06 then now() end
  from (select case when random() < 0.7 then ${TIENDA} end as u, ${uno("alquileres", "luz", "internet")} as categoria, ${dia()} as dia, ${azar(10, 600)} as monto, ${uno("yape", "plin", "transferencia", "tarjeta")} as medio, ${SELLADA} as cuenta, null::uuid as cm, random() as suerte
          from e, generate_series(1, 120)
        union all select d.u, 'luz', d.dia, d.monto, 'efectivo', null, d.id, random() from del_cajon d where d.uso = 'gasto'
        union all select e.t1, 'luz', e.hoy - 6 * n, 33.30, 'efectivo', (select c.id from retail.cuentas_dinero c where c.tipo = 'caja_fuerte' and c.ubicacion_id = e.t1), null, 1 from e, generate_series(1, 5) n) x;
insert into retail.activos_fijos (ubicacion_id, nombre, costo, vida_util_meses, tasa_anual, fecha_adquisicion, medio_pago, cuenta_dinero_id, caja_movimiento_id)
select x.u, 'activo de la prueba', x.monto, 48, 0.25, x.dia, x.medio, x.cuenta, x.cm
  from (select ${TIENDA} as u, ${azar(100, 900)} as monto, ${dia()} as dia, ${uno("yape", "plin", "transferencia", "tarjeta")} as medio, ${SELLADA} as cuenta, null::uuid as cm from e, generate_series(1, 26)
        union all select d.u, d.monto, d.dia, 'efectivo', null, d.id from del_cajon d where d.uso = 'activo') x;
-- La cuenta que alguien dijo después para un pago que no la tenía.
insert into retail.cuentas_asignadas (origen, origen_id, cuenta_id)
select x.o, x.id, ${k("banco2")}
  from (select 'pago' as o, id from retail.compra_pagos where cuenta_dinero_id is null and caja_movimiento_id is null and metodo in ('efectivo', 'transferencia')
        union all select 'pagoprod', id from retail.comprobantes_produccion_pagos where cuenta_dinero_id is null and caja_movimiento_id is null
        union all select 'reembolso', id from retail.proveedor_creditos where tipo = 'reembolso' and cuenta_dinero_id is null and caja_movimiento_id is null
        union all select 'gasto', id from retail.gastos where compra_id is null and cuenta_dinero_id is null and caja_movimiento_id is null
        union all select 'activo', id from retail.activos_fijos where compra_id is null and cuenta_dinero_id is null and caja_movimiento_id is null
        union all select 'traslado', t.id from retail.caja_traslados t join cajas_prueba c on c.id = t.caja_id where t.destino = 'banco' and t.cuenta_dinero_id is null) x
 where random() < 0.4 on conflict do nothing;
-- Lo gastado de los fondos que todavía no se completa: papeles y gastos del viaje.
insert into retail.compra_papeles (id, persona_id, proveedor_id, tipo, monto, fecha, huella, registrado_por, pagado, medio_pago, estado)
select gen_random_uuid(), case when random() < 0.7 then e.micaela else e.sandra end, (select p.id from retail.proveedores p order by p.id limit 1), 'nota_venta', 300, ${dia(60)}, 'prueba', e.micaela, ${azar(10, 290)}, 'efectivo', ${uno("por_completar", "por_completar", "anulado")}
  from e, generate_series(1, 24);
insert into retail.compra_gastos (id, persona_id, concepto, monto, fecha, huella, registrado_por, estado)
select gen_random_uuid(), case when random() < 0.7 then e.micaela else e.sandra end, 'taxi', ${azar(5, 40)}, ${dia(60)}, 'prueba', e.micaela, ${uno("por_completar", "por_completar", "anulado")} from e, generate_series(1, 24);
set local session_replication_role = origin;
analyze retail.ventas, retail.venta_pagos, retail.cajas, retail.caja_movimientos, retail.caja_traslados, retail.movimientos_dinero, retail.gastos, retail.compra_pagos;

-- Que la escena tiene lo que dice: cada fuente del libro, con cuenta y sin ella, a los dos lados de un arranque.
create temp table libro_hoy as select l.* from e, retail.fn_dinero_libro(e.hoy) l;
select 'ESCENA|todas las fuentes, con cuenta y sin ella|' || (
  (select array_agg(distinct origen order by origen) from libro_hoy where cuenta_id is not null) @> array['activo', 'cobros', 'gasto', 'movimiento', 'pago', 'reembolso', 'traslado']
  and (select array_agg(distinct origen order by origen) from libro_hoy where cuenta_id is null) @> array['activo', 'cobros', 'gasto', 'pago', 'reembolso', 'traslado']
  and (select count(distinct split_part(clave, ':', 4)) from libro_hoy where origen = 'cobros') = 5
  and exists (select 1 from libro_hoy where clave like 'pagoprod:%'));
select 'ESCENA|renglones antes y después del arranque de una cuenta|' || (count(*) filter (where l.fecha < c.saldo_desde) > 5 and count(*) filter (where l.fecha >= c.saldo_desde) > 5)
  from libro_hoy l join retail.cuentas_dinero c on c.id = l.cuenta_id where c.id in (select id from k where n in ('banco', 'maquina'));
select 'ESCENA|los movimientos de todos los tipos|' || (count(distinct d.tipo) >= 16) from retail.movimientos_dinero d where d.estado = 'vigente' and (d.cuenta_origen_id in (select id from cuentas) or d.cuenta_destino_id in (select id from cuentas));
select 'ESCENA|un cierre pasada la medianoche se lee distinto con el día siguiente|' || (
  exists (select 1 from e, retail.fn_flujo_lineas(e.hoy - 3, e.hoy - 3) l where l.categoria = 'deposito_sin_cuenta' and l.monto = -77.70)
  and not exists (select 1 from e, retail.fn_flujo_lineas(e.hoy - 3, e.hoy - 2) l where l.categoria = 'deposito_sin_cuenta' and l.monto = -77.70)) from e;
select pg_temp.libro_una_vez_soy('lider');
select 'ESCENA|un fondo con plata, uno en rojo y uno archivado con saldo|' || (
  (select s.saldo from retail.fn_cuentas_dinero_saldos(null, null) s where s.id = ${k("fondo_con_plata")}) > 0
  and (select s.saldo from retail.fn_cuentas_dinero_saldos(null, null) s where s.id = ${k("fondo_en_rojo")}) < 0
  and (select s.saldo from retail.fn_cuentas_dinero_saldos(null, null) s where s.id = ${k("fondo_archivado")}) > 0);
select 'ESCENA|la plata de la otra empresa no entra al libro|' || (exists (select 1 from retail.venta_pagos p where p.cuenta_dinero_id = ${k("ajena")}) and not exists (select 1 from libro_hoy where cuenta_id = ${k("ajena")}));
`;

// ---- Los casos: cada lectura es UNA sentencia; la misma lista corre con la versión nueva y con la de antes --------------------------------
const comilla = (s) => s.replace(/'/g, "''");
const e = (columna) => `(select ${columna} from e)`;
const hace = (n) => e(`hoy - ${n}`);
const uuid = (id) => `'${id}'::uuid`;
const lista = [];
const plantilla = (sql, args) => `format($s$${sql}$s$${args.map((a) => `, ${a}`).join("")})`;
const tomar = (api) => (caso, quien, sql, ...args) =>
  lista.push({ caso, sql: `select pg_temp.libro_una_vez_tomar(:'fase', '${comilla(caso)}', '${quien}', ${api}, ${plantilla(sql, args)});` });
const comoApi = tomar(true);
const porDentro = tomar(false);
const TODOS = Object.keys(QUIENES);

// Los saldos: cada cuenta y cada sede, a fechas a los dos lados de cada borde de la escena.
const CORTES = [["hoy", "null::date"], ["mañana", e("hoy + 1")], ...[1, 2, 3, 4, 12, 13, 20, 21, 34, 35, 36, 59, 60, 61, 74, 200].map((n) => [`hace ${n} días`, hace(n)]), ["antes de todo", hace(11000)], ["infinito", "'infinity'::date"], ["menos infinito", "'-infinity'::date"]];
for (const [nombre, corte] of CORTES) {
  for (const q of /^(hoy|hace (1|3|35) días|infinito)$/.test(nombre) ? TODOS : ["lider", "estados", "cuentas"]) comoApi(`SALDOS ${nombre} · todo`, q, "select * from retail.fn_cuentas_dinero_saldos(%L, null)", corte);
  for (const s of sedes) comoApi(`SALDOS ${nombre} · ${s.nombre}`, "lider", "select * from retail.fn_cuentas_dinero_saldos(%L, %L)", corte, uuid(s.id));
}
for (const s of sedes) for (const q of ["estados", "cuentas", "terminal"]) comoApi(`SALDOS hoy · ${s.nombre}, pedida`, q, "select * from retail.fn_cuentas_dinero_saldos(null, %L)", uuid(s.id));

// «Movimientos»: seis días (lo que pide la web), un mes, uno solo, sueltos y repetidos, y lo que no se puede.
const serie = (de, a) => `(select array_agg(hoy - n) from e, generate_series(${de}, ${a}) n)`;
const DIAS = [
  ["los últimos seis", serie(0, 5)],
  ["los últimos 31", serie(0, 30)],
  ["31 de hace dos meses", serie(44, 74)],
  ["hoy", serie(0, 0)],
  ["el del cierre pasada la medianoche", serie(3, 3)],
  ["ese y el siguiente", serie(2, 3)],
  ["sueltos, en desorden y repetidos", "(select array[hoy - 3, hoy, hoy - 36, hoy - 3, hoy - 200, hoy - 20] from e)"],
  ["los del arranque de una cuenta", serie(33, 37)],
  ["antes de todo", serie(11000, 11003)],
  ["ninguno", "'{}'::date[]"],
  ["nulo", "null::date[]"],
  ["32 días", serie(0, 31)],
  ["con un día vacío", "(select array[hoy, null] from e)"],
  ["con un día futuro", "(select array[hoy, hoy + 1] from e)"],
  ["infinito", "array['infinity']::date[]"],
  ["menos infinito", "array['-infinity']::date[]"],
  ["una lista de listas", "(select array[array[hoy, hoy - 1], array[hoy - 2, hoy - 3]] from e)"],
];
// Las de 31 días son las más lentas: con el líder y con quien ve lo mismo menos la caja abierta alcanza (las demás cuentas ya van en las otras).
for (const [nombre, dias] of DIAS) for (const q of /31/.test(nombre) ? ["lider", "estados"] : TODOS) comoApi(`DIAS ${nombre}`, q, "select retail.fn_flujo_caja_real_dias(%L)::text", dias);

// El Flujo entre dos fechas.
const RANGOS = [
  ["el mes", e("mes"), e("hoy")],
  ["el mes, sin decir hasta cuándo", e("mes"), "null::date"],
  ["30 días", hace(29), e("hoy")],
  ["un día", hace(1), hace(1)],
  ["el día del cierre pasada la medianoche", hace(3), hace(3)],
  ["ese y el siguiente", hace(3), hace(2)],
  ["alrededor del arranque", hace(40), hace(30)],
  ["toda la historia", hace(210), e("hoy")],
  ["un año", hace(366), e("hoy")],
  ["más de un año", hace(367), e("hoy")],
  ["hasta el futuro", hace(10), e("hoy + 10")],
  ["al revés", e("hoy"), hace(5)],
  ["desde nunca", "null::date", e("hoy")],
  ["antes de todo", hace(11000), hace(10900)],
  ["infinito", "'-infinity'::date", "'infinity'::date"],
];
for (const [nombre, desde, hasta] of RANGOS) for (const q of TODOS) comoApi(`FLUJO ${nombre}`, q, "select retail.fn_flujo_caja_real(%L, %L)::text", desde, hasta);
for (const n of ["6", "1", "12", "0", "99", "null::int"]) for (const q of TODOS) comoApi(`PROYECCION a ${n} semanas`, q, "select retail.fn_flujo_caja_proyeccion(%L)::text", n);
for (const [nombre, desde, hasta] of [["del mes", "null::date", "null::date"], ...RANGOS]) for (const q of ["lider", "configuracion", "estados", "terminal", "nadie"]) comoApi(`SIN CUENTA ${nombre}`, q, "select * from retail.fn_dinero_sin_cuenta(%L, %L)", desde, hasta);

// El Resumen: los grupos que pide la web, cada parte que lee el libro sola y en otro orden, y la lectura entera (sin «ms», que es su cronómetro).
const PARTES = [
  ["rápido", "array['cuentas','por_pagar','flujo','igv','campanas','egresos','fijos','raros','cierre','sin_cuenta']"],
  ["entero", "null"],
  ["solo cuentas", "array['cuentas']"],
  ["solo flujo", "array['flujo']"],
  ["solo sin cuenta", "array['sin_cuenta']"],
  ["cuentas y sin cuenta", "array['sin_cuenta','cuentas']"],
  ["una parte que no existe", "array['cuentas','otra']"],
];
for (const [nombre, partes] of PARTES) {
  const leer = (sede, empresa) => `select (retail.fn_resumen_finanzas_partes(${sede}, ${empresa}, ${partes}) - 'ms')::text`;
  for (const q of TODOS) comoApi(`RESUMEN ${nombre} · lo suyo`, q, leer("null", "false"));
  comoApi(`RESUMEN ${nombre} · la empresa`, "lider", leer("null", "true"));
  for (const s of sedes) comoApi(`RESUMEN ${nombre} · ${s.nombre}`, "lider", leer(`'${s.id}'`, "false"));
}
comoApi("RESUMEN fn_resumen_finanzas", "lider", "select (retail.fn_resumen_finanzas(null, false) - 'ms')::text");

// Lo de adentro (nadie con sesión lo llama): cada función que cambió, sola; y las que leen los saldos desde afuera de este arreglo.
for (const [nombre, corte] of CORTES.filter(([n]) => n !== "hoy")) {
  porDentro(`DENTRO disponible ${nombre}`, "lider", "select retail.fn_flujo_disponible(%L)", corte);
  porDentro(`DENTRO por volver ${nombre}`, "lider", "select retail.fn_flujo_por_volver(%L)", corte);
}
for (const [nombre, desde, hasta] of RANGOS) {
  porDentro(`DENTRO líneas ${nombre}`, "lider", "select l::text from retail.fn_flujo_lineas(%L, %L) l order by 1", desde, hasta);
  porDentro(`DENTRO antes del arranque ${nombre}`, "lider", "select retail.fn_flujo_antes_del_arranque(%L, %L)::text", desde, hasta);
}
for (const cuenta of ["banco", "banco2", "maquina", "fondo_con_plata", "tarjeta"]) {
  porDentro(`DENTRO cuadre del banco · ${cuenta}`, "lider", "select x::text from retail.fn_banco_cuadre(%L) x", `(select id from k where n = '${cuenta}')`);
  porDentro(`DENTRO efectivo en cuenta · ${cuenta}`, "lider", "select x::text from retail.fn_exigir_efectivo_en_cuenta(%L) x", `(select id from k where n = '${cuenta}')`);
}
const CASOS = lista.map((c) => c.sql).join("\n");

// ---- El libro cortado, contado y corto -----------------------------------------------------------------------------------------------------
// El libro hasta hoy, cortado en cada fecha, contra el armado hasta esa fecha: cuántas fechas, cuántos renglones de diferencia y cuántos hay hoy.
const corte = (marca, fechas) => `
create temp table armado as select retail.fn_dinero_libro_armar(e.hoy, null) as libro from e;
select '${marca}|' || count(*) || '|' || coalesce(sum(x.de_mas + x.de_menos), -1) || '|' || coalesce(min(x.renglones) filter (where x.n = 0), 0)
  from (
    select n,
           (select count(*) from (select l.cuenta_id, l.fecha, l.monto, l.clave, l.origen from retail.fn_dinero_libro_al(e.hoy - n, a.libro) l
                                  except all select l.cuenta_id, l.fecha, l.monto, l.clave, l.origen from retail.fn_dinero_libro(e.hoy - n) l) d) as de_mas,
           (select count(*) from (select l.cuenta_id, l.fecha, l.monto, l.clave, l.origen from retail.fn_dinero_libro(e.hoy - n) l
                                  except all select l.cuenta_id, l.fecha, l.monto, l.clave, l.origen from retail.fn_dinero_libro_al(e.hoy - n, a.libro) l) d) as de_menos,
           (select count(*) from retail.fn_dinero_libro_al(e.hoy - n, a.libro)) as renglones
      from e, armado a, ${fechas} n) x;
drop table armado;
`;
const CORTADO = `${corte("CORTE", "generate_series(0, 80)")}
-- Un libro que solo llega a hace diez días, dado a lecturas que piden hasta hoy: cada una arma el suyo.
select pg_temp.libro_una_vez_soy('lider');
select 'CORTO|' || (
  (select md5(string_agg(s::text, ',' order by s::text)) from e, retail.fn_cuentas_dinero_saldos_de(e.hoy, null, c.libro) s) = (select md5(string_agg(s::text, ',' order by s::text)) from retail.fn_cuentas_dinero_saldos(null, null) s)
  and retail.fn_flujo_caja_real_de(e.hoy - 5, e.hoy, null, null, null, c.libro) = retail.fn_flujo_caja_real(e.hoy - 5, e.hoy)
  and retail.fn_flujo_caja_proyeccion_de(6, c.libro) = retail.fn_flujo_caja_proyeccion(6)
  and (select md5(string_agg(s::text, ',' order by s::text)) from retail.fn_dinero_sin_cuenta_de(e.hoy - 30, e.hoy, c.libro) s) = (select md5(string_agg(s::text, ',' order by s::text)) from retail.fn_dinero_sin_cuenta(e.hoy - 30, e.hoy) s))
  from e, (select retail.fn_dinero_libro_armar(e.hoy - 10, null) as libro from e offset 0) c;
`;
const CONTADAS = [
  ["seis días", `select retail.fn_flujo_caja_real_dias(${serie(0, 5)})`, 13],
  ["31 días", `select retail.fn_flujo_caja_real_dias(${serie(0, 30)})`, 63],
  ["el Resumen rápido", `select retail.fn_resumen_finanzas_partes(null, false, ${PARTES[0][1]})`, 5],
  ["el Flujo del mes", `select retail.fn_flujo_caja_real(${e("mes")}, ${e("hoy")})`, 4],
  ["la proyección", "select retail.fn_flujo_caja_proyeccion(6)", 3],
  ["los saldos", "select count(*) from retail.fn_cuentas_dinero_saldos(null, null)", 1],
  ["lo que no tiene cuenta", "select count(*) from retail.fn_dinero_sin_cuenta(null, null)", 1],
];
// Se cuenta con un doble: `fn_dinero_libro` cambia de nombre y en su lugar queda una que anota la llamada y responde lo mismo.
const contar = (fase) => `
savepoint contar;
create temp sequence libro_una_vez_armadas;
alter function retail.fn_dinero_libro(date) rename to fn_dinero_libro_contada;
create function retail.fn_dinero_libro(p_hasta date) returns table (cuenta_id uuid, fecha date, monto numeric, clave text, detalle text, ubicacion_id uuid, origen text)
language plpgsql as $f$ begin perform nextval('pg_temp.libro_una_vez_armadas'); return query select * from retail.fn_dinero_libro_contada(p_hasta); end $f$;
select pg_temp.libro_una_vez_soy('lider');
${CONTADAS.map(([nombre, sql]) => `select setval('pg_temp.libro_una_vez_armadas', 1, false) as _cero \\gset
create temp table contada as ${sql};
drop table contada;
select 'ARMADAS|${fase}|${nombre}|' || (case when is_called then last_value else 0 end) from pg_temp.libro_una_vez_armadas;`).join("\n")}
rollback to savepoint contar;
`;
const INTERNAS = [
  `fn_dinero_libro_armar(null::date, null::${LIBRO})`,
  `fn_dinero_libro_al(null::date, null::${LIBRO})`,
  `fn_cuentas_dinero_saldos_de(null::date, null::uuid, null::${LIBRO})`,
  `fn_flujo_saldos_al(null::date, null::${LIBRO})`,
  `fn_flujo_lineas_de(null::date, null::date, null::${LIBRO})`,
  `fn_flujo_antes_del_arranque_de(null::date, null::date, null::${LIBRO})`,
  `fn_dinero_sin_cuenta_de(null::date, null::date, null::${LIBRO})`,
  `fn_flujo_caja_proyeccion_de(null::int, null::${LIBRO})`,
  `fn_flujo_caja_real_de(null::date, null::date, null::numeric, null::numeric, null::numeric, null::${LIBRO})`,
  "fn_flujo_disponible(null::date)",
  "fn_flujo_por_volver(null::date)",
  "fn_flujo_lineas(null::date, null::date)",
  "fn_flujo_antes_del_arranque(null::date, null::date)",
];
const CERRADAS = `
create function pg_temp.libro_una_vez_cerrada(p_rol text, p_sql text) returns boolean language plpgsql as $f$
declare v boolean := false;
begin
  begin
    perform set_config('role', p_rol, true);
    execute p_sql;
  exception when insufficient_privilege then v := sqlerrm like 'permission denied for function%';
    when others then v := false;
  end;
  perform set_config('role', 'none', true);
  return v;
end $f$;
select pg_temp.libro_una_vez_soy('lider');
${INTERNAS.flatMap((f) => ["authenticated", "anon"].map((rol) => `select 'CERRADA|${rol} · ${f.slice(0, f.indexOf("("))}|' || pg_temp.libro_una_vez_cerrada('${rol}', $q$select * from retail.${f}$q$);`)).join("\n")}
`;

// ---- Los controles: una regla rota a propósito, y la lectura que tiene que notarlo (contra su referencia, tomada justo antes) ---------------
const PUERTA = `retail.fn_dinero_libro_al(date,${LIBRO})`;
const SUMAS = `retail.fn_flujo_saldos_al(date,${LIBRO})`;
const VARIOS = "retail.fn_flujo_caja_real_dias(date[])";
const SEIS = ["select retail.fn_flujo_caja_real_dias(%L)::text", serie(0, 5)];
const CONTROLES = [
  ["la puerta sin cortar por fecha", PUERTA, " where l.fecha <= p_hasta", "", ...SEIS],
  ["la puerta que corta un día antes", PUERTA, "l.fecha <= p_hasta", "l.fecha < p_hasta", ...SEIS],
  ["la puerta que corta un día antes, en el Flujo del mes", PUERTA, "l.fecha <= p_hasta", "l.fecha < p_hasta", "select retail.fn_flujo_caja_real(%L, %L)::text", e("mes"), e("hoy")],
  ["la puerta que corta un día antes, en el Resumen", PUERTA, "l.fecha <= p_hasta", "l.fecha < p_hasta", `select (retail.fn_resumen_finanzas_partes(null, false, ${PARTES[0][1]}) - 'ms')::text`],
  ["la tarjeta de crédito sumada como plata", SUMAS, "s.tipo <> 'tarjeta_credito'", "true", ...SEIS],
  ["un fondo gastado de más que resta de lo por volver", SUMAS, "sum(greatest(s.saldo, 0))", "sum(s.saldo)", ...SEIS],
  ["un fondo archivado contado como por volver", SUMAS, " and not s.archivada", "", ...SEIS],
  ["un fondo archivado contado como por volver, en la proyección", SUMAS, " and not s.archivada", "", "select retail.fn_flujo_caja_proyeccion(6)::text"],
  ["el saldo del día anterior cambiado por el del mismo día", VARIOS, "antes.f = d.d - 1", "antes.f = d.d", ...SEIS],
  ["los días leídos como un solo rango", VARIOS, "retail.fn_flujo_caja_real_de(d.d, d.d,", "retail.fn_flujo_caja_real_de(d.d, d.d + 1,", ...SEIS],
];
const ROTOS = CONTROLES.map(([nombre, firma, de, a, sql, ...args]) => {
  const leer = (fase) => `select pg_temp.libro_una_vez_tomar('${fase}', '${nombre}', 'lider', true, ${plantilla(sql, args)});`;
  return `${leer("referencia")}
savepoint control;
do $romper$
declare v_def text := pg_get_functiondef('${firma}'::regprocedure);
begin
  if position($q$${de}$q$ in v_def) = 0 then
    raise exception 'El control «${nombre}» no encuentra el texto que rompe en ${firma}: actualiza libro_del_dinero_una_vez.mjs.';
  end if;
  execute replace(v_def, $q$${de}$q$, $q$${a}$q$);
end $romper$;
${leer("rota")}
create temp table rota as select huella, filas from huellas where fase = 'rota' and caso = '${nombre}';
select 'CONTROL|${nombre}|' || (r.huella <> n.huella and n.filas > 0) || '|' || left(n.huella, 60) || '|' || left(r.huella, 60) from rota r, huellas n where n.fase = 'referencia' and n.caso = '${nombre}';
rollback to savepoint control;`;
}).join("\n");
// Las nueve fuentes de `fn_dinero_libro`, cada una con el filtro que la corta por la fecha de su renglón: el control las rompe de a una.
const LIBRO_REVISADO = "4795034ab8c8bf18afaecb5b06a38bf2";
const FUENTES = [
  ["lo que entra a una cuenta", " and d.caja_ingreso_id is null and d.fecha <= p_hasta", " and d.caja_ingreso_id is null"],
  ["lo que sale de una cuenta", " and o.tipo <> 'cajon' and d.fecha <= p_hasta", " and o.tipo <> 'cajon'"],
  ["los traslados del cierre", " and (t.creado_en at time zone 'America/Lima')::date <= p_hasta", ""],
  ["los cobros", " where b.fecha <= p_hasta", ""],
  ["los pagos a proveedores", " and cp.fecha <= p_hasta", ""],
  ["los pagos del Taller", " where pp.fecha <= p_hasta", ""],
  ["lo que devuelve un proveedor", " and pc.fecha <= p_hasta", ""],
  ["los gastos", " and g.fecha <= p_hasta", ""],
  ["los activos", " and a.fecha_adquisicion <= p_hasta", ""],
];
const CORTES_ROTOS = FUENTES.map(
  ([nombre, de, a]) => `
savepoint control;
do $romper$
declare v_def text := pg_get_functiondef('retail.fn_dinero_libro(date)'::regprocedure);
begin
  if length(v_def) - length(replace(v_def, $q$${de}$q$, '')) <> length($q$${de}$q$) then
    raise exception 'El control del corte no encuentra (una vez) el filtro por fecha de «${nombre}» en fn_dinero_libro: actualiza FUENTES en libro_del_dinero_una_vez.mjs.';
  end if;
  execute replace(v_def, $q$${de}$q$, $q$${a}$q$);
end $romper$;
${corte(`CORTE ROTO|${nombre}`, "unnest(array[5, 40])")}
rollback to savepoint control;`,
).join("\n");
// El libro armado corto Y la puerta que no mira si alcanza: por separado la respuesta sigue bien (la puerta arma otro); juntos, faltaría plata.
const CORTO_Y_CREDULA = `
savepoint control;
do $romper$
declare v_def text := pg_get_functiondef('${VARIOS}'::regprocedure);
begin
  if position('select max(d) from' in v_def) = 0 then raise exception 'El control del libro corto no encuentra su texto en ${VARIOS}.'; end if;
  execute replace(v_def, 'select max(d) from', 'select min(d) from');
end $romper$;
select pg_temp.libro_una_vez_tomar('corta', 'libro corto', 'lider', true, ${plantilla(SEIS[0], [SEIS[1]])});
do $romper$
declare v_def text; v_firma text;
begin
  foreach v_firma in array array['${PUERTA}', 'retail.fn_dinero_libro_armar(date,${LIBRO})'] loop
    v_def := pg_get_functiondef(v_firma::regprocedure);
    if position('(p_libro).hasta >= p_hasta and ' in v_def) = 0 then raise exception 'El control del libro corto no encuentra su texto en %.', v_firma; end if;
    execute replace(v_def, '(p_libro).hasta >= p_hasta and ', '');
  end loop;
end $romper$;
select pg_temp.libro_una_vez_tomar('credula', 'libro corto', 'lider', true, ${plantilla(SEIS[0], [SEIS[1]])});
select 'CORTO Y CREDULA|' || (c.huella = n.huella) || '|' || (x.huella <> n.huella)
  from huellas c, huellas x, huellas n where c.fase = 'corta' and x.fase = 'credula' and n.fase = 'nueva' and n.caso = 'DIAS los últimos seis' and n.quien = 'lider';
rollback to savepoint control;
`;

// ---- La corrida -------------------------------------------------------------------------------------------------------------------------
const HUELLA_FUNCIONES = `(select md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, ''), ',' order by p.oid::regprocedure::text collate "C"))
   from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f')`;
const GUION = `
set statement_timeout = '${TOPE}s';
begin;
set local search_path = retail, public, extensions;
${AYUDANTES}
${ESCENA}
select 'ESTRUCTURA|aplicada|' || (to_regprocedure('${PUERTA}') is not null and to_regprocedure('retail.fn_flujo_caja_real_de(date,date,numeric,numeric,numeric)') is null);
create temp table huella_nueva as select ${HUELLA_FUNCIONES} as h;
select 'ESTRUCTURA|el libro|' || (select md5(p.prosrc) from pg_proc p where p.oid = 'retail.fn_dinero_libro(date)'::regprocedure);
${CORTADO}
${CERRADAS}
\\set fase nueva
${CASOS}
${contar("ahora")}
${ROTOS}
${CORTES_ROTOS}
${CORTO_Y_CREDULA}
select 'ESTRUCTURA|tras los controles|' || ((select h from huella_nueva) = ${HUELLA_FUNCIONES});
${DESHACER_LIBRO_UNA_VEZ}
select 'ESTRUCTURA|deshecha|' || (to_regprocedure('${PUERTA}') is null and ${Object.entries(md5DeAntes())
  .map(([firma, md5]) => `(select md5(p.prosrc) = '${md5}' from pg_proc p where p.oid = '${firma}'::regprocedure)`)
  .join(" and ")});
\\set fase vieja
${CASOS}
${contar("antes")}
${REHACER_LIBRO_UNA_VEZ}
select 'ESTRUCTURA|rehecha|' || ((select h from huella_nueva) = ${HUELLA_FUNCIONES});
select 'CASO|' || n.caso || '|' || n.quien || '|' || (n.huella = v.huella) || '|' || n.filas || '|' || left(n.huella, 90) || '|' || left(v.huella, 90)
  from huellas n join huellas v on v.fase = 'vieja' and v.caso = n.caso and v.quien = n.quien
 where n.fase = 'nueva' order by n.caso, n.quien;
rollback;
`;

let salida;
try {
  salida = psql(GUION);
} catch (err) {
  console.error(`✗ La corrida se cortó en «${BASE}»:\n${String(err.stderr ?? err.message).slice(0, 3000)}`);
  process.exit(1);
}
const lineas = salida.split("\n").map((l) => l.split("|"));
const de = (tipo) => lineas.filter((l) => l[0] === tipo);
const valor = (tipo, clave) => de(tipo).find((l) => l[1] === clave)?.[2];

for (const [, nombre, ok] of de("ESCENA")) esperar(`ESCENA · ${nombre}`, ok === "true", salida.slice(0, 600));
esperar("ESCENA · se comprobaron sus siete puntos", de("ESCENA").length === 7, de("ESCENA").map((l) => l[1]).join(", "));
esperar("la migración 20261223214000 está aplicada en esta base", valor("ESTRUCTURA", "aplicada") === "true", "Aplícala antes: sin ella se compararía cada función consigo misma.");
esperar("la versión de antes se armó deshaciendo la migración, y cada función quedó con el md5 que tenía en main", valor("ESTRUCTURA", "deshecha") === "true");
esperar("al rehacerla y después de los controles, todas las funciones y sus permisos quedan como los dejó la migración", valor("ESTRUCTURA", "rehecha") === "true" && valor("ESTRUCTURA", "tras los controles") === "true");

// La regla que sostiene todo: el libro largo, cortado, es el corto.
esperar(
  `fn_dinero_libro es el que se revisó: sus ${FUENTES.length} fuentes se cortan por la fecha de su renglón`,
  valor("ESTRUCTURA", "el libro") === LIBRO_REVISADO,
  `Cambió (md5 ${valor("ESTRUCTURA", "el libro")}). Mira que cada fuente filtre «<= p_hasta» por la MISMA fecha que devuelve su renglón; suma lo nuevo a la escena y a FUENTES, y pon ese md5 en LIBRO_REVISADO.`,
);
const [, dias, diferencias, renglones] = de("CORTE")[0] ?? [];
esperar(`el libro hasta hoy, cortado en cada uno de los últimos ${Number(dias) - 1} días, es renglón por renglón el libro armado hasta ese día`, dias === "81" && diferencias === "0" && Number(renglones) > 500, `${diferencias} renglones de diferencia en ${dias} fechas; ${renglones} renglones hoy`);
esperar("un libro que no llega a la fecha pedida no engaña: la lectura arma el suyo y responde lo mismo", de("CORTO")[0]?.[1] === "true");

// La igualdad, por lectura.
const comparaciones = de("CASO").map(([, caso, quien, igual, filas, nueva, vieja]) => ({ caso, quien, igual: igual === "true", filas: Number(filas), nueva, vieja }));
for (const [prefijo, nombre] of [
  ["SALDOS ", "los saldos de las cuentas"],
  ["DIAS ", "«Movimientos», varios días de una vez"],
  ["FLUJO ", "el Flujo entre dos fechas"],
  ["PROYECCION ", "la proyección de caja"],
  ["SIN CUENTA ", "lo que no tiene cuenta"],
  ["RESUMEN ", "el Resumen por partes"],
  ["DENTRO ", "las internas y quienes leen los saldos desde afuera"],
]) {
  const suyos = comparaciones.filter((c) => c.caso.startsWith(prefijo));
  const malos = suyos.filter((c) => !c.igual);
  const conDatos = suyos.filter((c) => c.filas > 0);
  esperar(
    `${nombre}: ${suyos.length} comparaciones, la misma respuesta que antes (${conDatos.length} con datos, ${new Set(conDatos.map((c) => c.nueva)).size} respuestas distintas entre sí, ${suyos.filter((c) => c.filas < 0).length} con el mismo error)`,
    malos.length === 0 && conDatos.length > 0 && new Set(conDatos.map((c) => c.nueva)).size > 3,
    malos.slice(0, 6).map((c) => `${c.caso} [${c.quien}]: ahora ${c.nueva} ≠ antes ${c.vieja}`).join("\n    "),
  );
}
esperar("ningún caso quedó sin su pareja", comparaciones.length === lista.length, `${comparaciones.length} de ${lista.length}`);
const respuesta = (caso, quien) => comparaciones.find((c) => c.caso === caso && c.quien === quien)?.nueva ?? "";
esperar(
  "las cuentas ven cosas distintas: sin «Caja» no se ve la caja abierta, con «Cuentas y dinero» solo su tienda, y sin cuenta es un 42501",
  new Set(["lider", "estados", "cuentas"].map((q) => respuesta("SALDOS hoy · todo", q))).size === 3 &&
    respuesta("SALDOS hoy · todo", "estados") !== respuesta("SALDOS hoy · todo", "estados_y_caja") &&
    respuesta("SALDOS hoy · todo", "nadie").startsWith("ERROR 42501") &&
    respuesta("DIAS los últimos seis", "cuentas").startsWith("ERROR 42501") &&
    !respuesta("SIN CUENTA del mes", "configuracion").startsWith("ERROR") &&
    respuesta("SIN CUENTA del mes", "estados").startsWith("ERROR 42501"),
  JSON.stringify(TODOS.map((q) => [q, respuesta("SALDOS hoy · todo", q)])),
);

// Cuántas veces se arma.
const armadas = (fase, nombre) => Number(de("ARMADAS").find((l) => l[1] === fase && l[2] === nombre)?.[3] ?? NaN);
for (const [nombre, , antes] of CONTADAS) {
  esperar(`${nombre}: el libro se arma una vez (antes, ${armadas("antes", nombre)})`, armadas("ahora", nombre) === 1 && armadas("antes", nombre) >= antes, `ahora ${armadas("ahora", nombre)}, antes ${armadas("antes", nombre)} (se esperaban ${antes} o más)`);
}
const abiertas = de("CERRADA").filter((l) => l[2] !== "true");
esperar(`las ${INTERNAS.length} internas están cerradas para quien tiene sesión y para quien no`, de("CERRADA").length === INTERNAS.length * 2 && abiertas.length === 0, abiertas.map((l) => l[1]).join(", "));

for (const [nombre] of CONTROLES) {
  const c = de("CONTROL").find((l) => l[1] === nombre);
  esperar(`CONTROL · ${nombre}: la comparación SÍ sale distinta`, c?.[2] === "true", c?.join(" | ") ?? "no corrió");
}
const calladas = FUENTES.map(([nombre]) => nombre).filter((nombre) => !(Number(de("CORTE ROTO").find((l) => l[1] === nombre)?.[3]) > 0));
esperar(`CONTROL · con cualquiera de las ${FUENTES.length} fuentes sin su corte por fecha, el libro largo cortado SÍ deja de ser el corto`, calladas.length === 0, `no se notó en: ${calladas.join(", ")}`);
const [, cortoIgual, credulaDistinta] = de("CORTO Y CREDULA")[0] ?? [];
esperar("CONTROL · si el libro se arma corto, la puerta lo nota y la respuesta sigue igual; si la puerta no mirara, SÍ saldría distinta", cortoIgual === "true" && credulaDistinta === "true", `${cortoIgual} / ${credulaDistinta}`);

console.log(`\n${casos - fallas} de ${casos} · ${comparaciones.length} comparaciones · base: ${BASE}`);
process.exit(fallas ? 1 : 0);
