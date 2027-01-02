#!/usr/bin/env node
/**
 * El cupo de las lecturas pesadas (ADR-0786, `20261230230000_las_lecturas_pesadas_hacen_fila.sql`), con varias sesiones reales a la vez.
 *
 * EL PROBLEMA QUE VIGILA. Nueve aperturas de pantallas de Finanzas lanzaron más de 150 lecturas pesadas a la vez sobre una base de dos núcleos:
 * 11 minutos sin responder, y la caja sin poder cobrar. El cupo les pone fila: corren `a_la_vez`, esperan `en_fila`, y a la que no cabe se le
 * contesta al instante con `PT429` (HTTP 429). Si un día alguien saca la llamada de `fn_asientos`, la mueve antes del permiso, o cambia un
 * candado de transacción por uno de sesión, ninguna prueba de una sola sesión lo vería: aquí se ve.
 *
 * POR QUÉ APARTE Y CON COMMIT. El cupo se lee de una fila (`retail.cupo_de_lecturas`) y lo que frena a una sesión es lo que tiene OTRA: la fila
 * tiene que estar guardada para que todas la vean. Por eso esta prueba SÍ guarda (enciende el cupo, le cambia los números y, en su control,
 * devuelve cinco funciones a su texto anterior) y solo corre en una base DESECHABLE: aborta sin `BASE_DESECHABLE=1`, y fuera del CI no acepta la
 * base compartida del equipo. Deja todo como lo encontró: la fila con sus valores de antes y las cinco funciones con su texto de hoy. En el CI corre
 * al final de su tanda (`AL_FINAL`), sobre la base del job, que se tira al terminar; en un PR que solo toca la web corre igual, al final de las
 * que leen la web (`scripts/ci/pruebas-web.mjs`). Una base desechable se arma copiando la local:
 *   docker exec supabase_db_cayla-retail psql -U supabase_admin -d postgres -c "create database cupo_prueba template template0"
 *   docker exec supabase_db_cayla-retail bash -c "pg_dump -U supabase_admin -d postgres | psql -q -U supabase_admin -d cupo_prueba > /dev/null 2>&1"
 *   (y al terminar: docker exec supabase_db_cayla-retail psql -U supabase_admin -d postgres -c "drop database cupo_prueba with (force)")
 *
 * CÓMO ENTRA CADA SESIÓN. Como la API: `begin read only`, `set local role authenticated` y `request.jwt.claims` con el `sub` de una cuenta de la
 * semilla (Felipe y Sandra, líderes; Micaela, sin Finanzas). PostgREST corre así toda función STABLE. Cada sesión es un `psql` con la entrada
 * abierta: la prueba le manda una sentencia, mira en `pg_locks` y `pg_stat_activity` qué tiene y qué espera cada una, y recién ahí manda la
 * siguiente. No duerme a ciegas: espera a ver el estado.
 *
 * QUÉ CUBRE
 *   T0  la forma: una fila, apagada de nacimiento, sin permisos para la API; la función es interna; cada llamada está después del permiso y antes del trabajo.
 *   T1  apagado no toma candados (ni rechaza a nadie).
 *   T2  dos corren; la tercera de la MISMA cuenta se rechaza al instante (`cuenta`); la de OTRA cuenta espera y entra cuando una termina.
 *   T3  las que esperan entran en orden de llegada.
 *   T4  fila llena → rechazo inmediato (`fila`).
 *   T5  espera vencida → rechazo a los ~`espera_ms` (`espera`).
 *   T6  `a_la_vez = 0` rechaza siempre (`pausa`); la escritura y la llave de servicio pasan igual.
 *   T7  con el cupo lleno no hacen fila: una transacción que escribe, la llave de servicio y el editor SQL.
 *   T8  una cuenta sin permiso recibe su «sin permiso», no un lugar.
 *   T9  dos llamadas en una transacción toman un solo lugar; armar el libro del dinero también hace fila, y reutilizar el que llega, no.
 *   T10 tras un error no queda ningún candado, y el lugar se puede usar al instante.
 *   T11 `fn_asientos` (y el libro del dinero) devuelven lo mismo, byte por byte, con el cupo encendido que apagado.
 *   T12 el Resumen de Finanzas (cada parte en su `when others`) pide su turno al entrar: con todo ocupado por OTRA cuenta termina en PT429, sin
 *       ninguna parte con «falla», y espera UNA vez, no una por parte.
 *   T13 con lugar, el Resumen toma un solo lugar y sus partes dan lo mismo, byte por byte, que con el cupo apagado.
 *   T14 las lecturas que pesan solas y no pasan por las dos bases (`fn_costo_estimado_resumen`, `fn_finanzas_confianza`): cada una toma UN lugar,
 *       con todo ocupado por otra cuenta y la espera vencida termina en PT429, y devuelve lo mismo, byte por byte, encendido que apagado.
 *   T15 lo tomado dentro de un bloque `begin … exception` que termina en excepción (el candado y la marca) se suelta al deshacerse ese bloque.
 *   T16 EL VIGÍA: los puntos donde se pide turno son los que esta prueba conoce (uno nuevo entra con sus casos), y ninguna función de `retail`
 *       que no sea volátil y atrape `when others` llega a uno de ellos sin pedir su turno al entrar (las exentas, con su motivo comprobado).
 *   T17 EL CONTROL: con el cuerpo anterior de `fn_asientos`, la tercera lectura NO se rechaza (esta prueba puede fallar).
 *
 * LO QUE NO VE. El 429 por HTTP (las tandas del CI levantan la base sin PostgREST): se comprobó a mano contra el PostgREST local, ver ADR-0786.
 * Tampoco el reintento de la web (`apps/web`), que tiene sus pruebas.
 *
 * USO
 *   BASE_DESECHABLE=1 node scripts/pruebas/cupo_de_lecturas_pesadas.mjs --base cupo_prueba
 *   … --sin-migracion   → no pega la migración antes (para verla en rojo contra una base que no la tiene)
 *   RETAIL_CONTENEDOR_PG=<otro contenedor> … --base postgres   → contra otro contenedor, también desechable
 */

import { execFileSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_CUPO, REHACER_CUPO, md5DelCupo } from "./_deshacer_20261230230000.mjs";

const EN_EL_CI = process.env.GITHUB_ACTIONS === "true";
const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? process.env.CONTENEDOR_PG ?? CONTENEDOR_LOCAL;
const iBase = process.argv.indexOf("--base");
const BASE = iBase > 0 ? process.argv[iBase + 1] : EN_EL_CI ? "postgres" : null;
if (process.env.BASE_DESECHABLE !== "1" || !BASE || (BASE === "postgres" && CONTENEDOR === CONTENEDOR_LOCAL && !EN_EL_CI)) {
  console.error(
    "Esta prueba GUARDA: enciende el cupo de lecturas y, en su control, cambia dos funciones (al final deja todo como estaba).\n" +
      "Córrela solo contra una base desechable, nunca la compartida del equipo:\n" +
      "  BASE_DESECHABLE=1 node scripts/pruebas/cupo_de_lecturas_pesadas.mjs --base cupo_prueba\n" +
      "(cómo armar esa base: el encabezado de este archivo)",
  );
  process.exit(1);
}

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261230230000_las_lecturas_pesadas_hacen_fila.sql"), "utf8");
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const SANDRA = "22222222-2222-4222-8222-000000000005"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante sin Finanzas (seed)
const ASIENTOS = "retail.fn_asientos(date,date,uuid)";
const LIBRO = "retail.fn_dinero_libro_armar(date,retail.dinero_libro_armado)";
const RESUMEN = "retail.fn_resumen_finanzas_partes(uuid,boolean,text[])";
/**
 * Las que atrapan `when others`, llegan a las dos bases y NO piden su turno en su propio cuerpo, a propósito. Antes de sumar una: ¿qué envuelve su
 * `when others`? Si adentro hay un camino al diario o al libro del dinero, no va aquí: pide su turno al entrar. El vigía (T16) comprueba el motivo:
 * que tenga UN solo bloque y que nada de lo que ese bloque llama llegue a las bases.
 */
const EXENTAS_DEL_VIGIA = {
  "retail.fn_flujo_caja_proyeccion_de(integer,retail.dinero_libro_armado)":
    "arma el libro del dinero (y ahí pide su turno) ANTES de su único `when others`, que solo envuelve los impuestos del mes: nada de lo que ese bloque llama llega al diario ni al libro",
};
/** Las llaves del cupo (la forma de dos enteros): el turno, la admisión y, desde 720111, los lugares de cada cuenta. */
const TURNO = 720101;
const ADMISION = 720102;
const CUENTA = 720110;
/** Todas las sesiones de esta prueba se llaman así en `pg_stat_activity`: por ese nombre se las mira (y se las barre al terminar). */
const APP = "cupo:";

const ARGS = ["exec", "-i", CONTENEDOR, "psql", "-X", "-q", "-U", "postgres", "-d", BASE, "-t", "-A", "-F", "|"];
/** Una consulta suelta, en su propia conexión: lo que hace el que mira (y el que configura). */
function psql(sql, extra = []) {
  return execFileSync("docker", [...ARGS, "-v", "ON_ERROR_STOP=1", ...extra, "-f", "-"], { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }).trim();
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  execFileSync("docker", ["exec", CONTENEDOR, "true"]);
} catch {
  console.error(`No se pudo hablar con el contenedor ${CONTENEDOR}.`);
  process.exit(1);
}

let fallos = 0;
let total = 0;
function esperar(nombre, ok, detalle = "") {
  total++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (detalle) console.log(`    ${String(detalle).slice(0, 2500).replace(/\n/g, "\n    ")}`);
  }
}

/** El error de una sentencia, leído de lo que escribe psql con `VERBOSITY verbose`: código, mensaje, detalle y pista. */
function leerError(texto) {
  const m = /ERROR:\s+([0-9A-Z]{5}): ([^\n]*)(?:\n(?:psql:[^\n]*: )?DETAIL:\s+([^\n]*))?(?:\n(?:psql:[^\n]*: )?HINT:\s+([^\n]*))?/.exec(texto);
  return m ? { codigo: m[1], mensaje: m[2], detalle: m[3] ?? null, pista: m[4] ?? null } : null;
}

/**
 * Una sesión de verdad: un `psql` con la entrada abierta. `paso(sql)` manda una sentencia y promete lo que contestó cuando psql terminó de
 * ejecutarla (si la sentencia espera un candado, la promesa espera con ella). Una sola sentencia en curso por sesión.
 */
class Sesion {
  static abiertas = new Set();
  constructor(nombre) {
    this.nombre = nombre;
    this.n = 0;
    this.out = "";
    this.err = "";
    this.pendientes = [];
    this.proc = spawn("docker", [...ARGS, "-f", "-"], { stdio: ["pipe", "pipe", "pipe"] });
    const llego = () => {
      for (const mirar of this.pendientes.splice(0)) mirar();
    };
    this.proc.stdout.on("data", (d) => {
      this.out += d;
      llego();
    });
    this.proc.stderr.on("data", (d) => {
      this.err += d;
      llego();
    });
    this.cerrada = new Promise((r) => this.proc.on("close", r));
    Sesion.abiertas.add(this);
    this.proc.stdin.write(`\\set VERBOSITY verbose\nset application_name = '${APP}${nombre}';\n`);
  }
  /** Las dos marcas (una por cada salida) dicen que psql ya pasó por la sentencia, haya terminado bien o con error. */
  paso(sql, ms = 40000) {
    const marca = `<<FIN:${++this.n}>>`;
    const desdeOut = this.out.length;
    const desdeErr = this.err.length;
    const t0 = Date.now();
    this.proc.stdin.write(`${sql}\n\\echo ${marca}\n\\warn ${marca}\n`);
    return new Promise((resolve, reject) => {
      const reloj = setTimeout(() => reject(new Error(`la sesión ${this.nombre} no contestó en ${ms} ms a: ${sql.slice(0, 200)}`)), ms);
      const mirar = () => {
        const io = this.out.indexOf(marca, desdeOut);
        const ie = this.err.indexOf(marca, desdeErr);
        if (io < 0 || ie < 0) {
          this.pendientes.push(mirar);
          return;
        }
        clearTimeout(reloj);
        const errores = this.err.slice(desdeErr, ie).trim();
        resolve({ salida: this.out.slice(desdeOut, io).trim(), errores, error: leerError(errores), ms: Date.now() - t0 });
      };
      mirar();
    });
  }
  /** Entra como la API: solo lectura (salvo `escribe`), con el rol y la cuenta en `request.jwt.claims`. */
  entrar(sub, { escribe = false, rol = "authenticated" } = {}) {
    const claims = JSON.stringify(sub ? { sub, role: rol } : { role: rol });
    return this.paso(`begin${escribe ? "" : " read only"};\nset local role ${rol};\nselect set_config('request.jwt.claims', '${claims}', true) is not null;`);
  }
  async cerrar() {
    Sesion.abiertas.delete(this);
    try {
      this.proc.stdin.end("rollback;\n");
    } catch {
      // relleno-a-proposito: la sesión ya se había ido; no hay nada que cerrar.
    }
    await Promise.race([this.cerrada, dormir(3000)]);
    this.proc.kill();
  }
}

/**
 * «Hoy» en Lima, preguntado UNA vez al empezar: todas las lecturas de la corrida miran el mismo rango aunque la prueba cruce la medianoche (la
 * comparación byte por byte lo necesita), y la llave de servicio no tiene que poder llamar a `fn_hoy_lima`. No es una fecha fija: sale del reloj.
 */
const HOY = `date '${psql("select retail.fn_hoy_lima();")}'`;
/** La lectura pesada de la prueba: el diario de los últimos 400 días (lo que haya sembrado el seed, que vende «hoy»). */
const RANGO = `${HOY} - 400, ${HOY}`;
const LEER_DIARIO = `select 'FILAS|' || count(*) from retail.fn_asientos(${RANGO});`;
const DIARIO_ENTERO = `select coalesce(string_agg(a::text, E'\\n' order by a::text), '') from retail.fn_asientos(${RANGO}) a;`;
const LEER_LIBRO = `select 'LIBRO|' || length(retail.fn_flujo_caja_real_dias(array[${HOY}])::text);`;
/** El libro del dinero, por su función interna (solo la llama el dueño): armado de cero, o reutilizando uno que ya llega armado hasta hoy. */
const ARMAR_LIBRO = `select 'LIBRO|' || coalesce(cardinality((retail.fn_dinero_libro_armar(${HOY}, null)).filas), 0);`;
const REUSAR_LIBRO = `select 'LIBRO|' || coalesce(cardinality((retail.fn_dinero_libro_armar(${HOY}, row(${HOY}, '{}')::retail.dinero_libro_armado)).filas), 0);`;
/** El Resumen entero, sin sus tiempos por parte (`ms` cambia en cada lectura): un texto que se puede comparar byte por byte. */
const RESUMEN_ENTERO = "select (retail.fn_resumen_finanzas_partes(null, false, null) - 'ms')::text;";
/**
 * Las lecturas que piden su turno por sí solas: pesan solas (más de ~300 ms con el volumen de producción) y no pasan por el diario ni por el
 * libro del dinero. La lista crece en la etapa 3: una nueva se suma aquí, con la lectura que la llama y lo que marca su primer trabajo, y con
 * eso recibe sus casos (T0 y T14) y entra al vigía (T16).
 */
const LECTURAS_SUELTAS = [
  {
    firma: "retail.fn_costo_estimado_resumen(date,date,uuid)",
    nombre: "fn_costo_estimado_resumen",
    leer: `select coalesce(string_agg(c::text, E'\\n'), '') from retail.fn_costo_estimado_resumen(${RANGO}) c;`,
    primerTrabajo: "return query",
  },
  {
    firma: "retail.fn_finanzas_confianza(date,uuid)",
    nombre: "fn_finanzas_confianza",
    leer: `select retail.fn_finanzas_confianza(${HOY}, null)::text;`,
    primerTrabajo: "select jsonb_build_object",
  },
];
/** Todos los puntos donde se pide turno: las dos bases, el Resumen (que atrapa los errores de sus partes) y las que pesan solas. */
const PUNTOS = ["fn_asientos", "fn_dinero_libro_armar", "fn_resumen_finanzas_partes", ...LECTURAS_SUELTAS.map((l) => l.nombre)];
const LIBRO_ENTERO = `select md5((retail.fn_dinero_libro_armar(${HOY}, null))::text) || '|' || cardinality((retail.fn_dinero_libro_armar(${HOY}, null)).filas);`;
const leyo = (r) => r.error === null && /^(FILAS|LIBRO)\|\d+$/m.test(r.salida);
const rechazo = (r, detalle) =>
  r.error?.codigo === "PT429" && r.error.mensaje === "Las lecturas pesadas están ocupadas" && r.error.detalle === detalle && r.error.pista === "Reintenta en unos segundos";
const como = (r) => (r.error ? `${r.error.codigo} «${r.error.mensaje}» detalle=${r.error.detalle} pista=${r.error.pista} (${r.ms} ms)` : `sin error: ${r.salida.slice(0, 200)} (${r.ms} ms)`);

/** Qué tiene y qué espera cada sesión de la prueba, ahora: `Map(nombre → { estado, espera, candados: [{ clase, llave, tomado }] })`. */
function estado() {
  const filas = JSON.parse(
    psql(`select coalesce(json_agg(x), '[]') from (
      select a.application_name as sesion, a.state as estado, a.wait_event as espera,
             coalesce((select json_agg(json_build_object('clase', l.classid::bigint, 'llave', l.objid::bigint, 'tomado', l.granted) order by l.classid, l.objid)
                         from pg_locks l where l.pid = a.pid and l.locktype = 'advisory' and l.objsubid = 2 and l.classid between ${TURNO} and ${CUENTA + 99}), '[]'::json) as candados
        from pg_stat_activity a
       where a.datname = current_database() and a.application_name like '${APP}%' and a.pid <> pg_backend_pid()) x;`),
  );
  return new Map(filas.map((f) => [f.sesion.slice(APP.length), f]));
}
const de = (e, clase, tomado = true) => e?.candados.find((c) => c.clase === clase && c.tomado === tomado)?.llave ?? null;
const turnoDe = (e) => de(e, TURNO);
const enFilaPor = (e) => de(e, TURNO, false);
const admisionDe = (e) => de(e, ADMISION);
const lugaresDe = (e) => (e?.candados ?? []).filter((c) => c.clase > CUENTA && c.tomado);
const cuantos = (e) => e?.candados.length ?? 0;
/** Todos los candados del cupo que hay en esta base, de quien sean. */
const candadosDelCupo = () =>
  Number(psql(`select count(*) from pg_locks l where l.locktype = 'advisory' and l.objsubid = 2 and l.classid between ${TURNO} and ${CUENTA + 99}
                and l.database = (select d.oid from pg_database d where d.datname = current_database());`));
/** Corta las sesiones de esta prueba que sigan en la base: una corrida anterior que se interrumpió, o una que se quedó esperando un candado. */
const barrer = () => psql(`select count(pg_terminate_backend(a.pid)) from pg_stat_activity a where a.datname = current_database() and a.application_name like '${APP}%' and a.pid <> pg_backend_pid();`);
const pinta = (e) => JSON.stringify([...e].map(([n, s]) => `${n}: ${s.estado}${s.espera ? `/${s.espera}` : ""} ${s.candados.map((c) => `${c.clase}:${c.llave}${c.tomado ? "" : "?"}`).join(" ")}`));

/** Mira hasta que `condicion(estado)` se cumpla; si no llega, lanza diciendo qué había. */
async function hasta(que, condicion, ms = 20000) {
  const t0 = Date.now();
  for (;;) {
    const e = estado();
    if (condicion(e)) return e;
    if (Date.now() - t0 > ms) throw new Error(`no llegó a «${que}» en ${ms} ms. Había: ${pinta(e)}`);
    await dormir(50);
  }
}

const filaDelCupo = () => {
  const [activo, aLaVez, enFila, porCuenta, esperaMs] = psql("select activo, a_la_vez, en_fila, por_cuenta, espera_ms from retail.cupo_de_lecturas where clave = 'pesadas';").split("|");
  return { activo: activo === "t", a_la_vez: Number(aLaVez), en_fila: Number(enFila), por_cuenta: Number(porCuenta), espera_ms: Number(esperaMs) };
};
/** Guarda la fila del cupo (se COMMITEA: las demás sesiones tienen que verla). */
function configurar({ activo = true, a_la_vez = 2, en_fila = 4, por_cuenta = 2, espera_ms = 30000 }) {
  psql(`update retail.cupo_de_lecturas set activo = ${activo}, a_la_vez = ${a_la_vez}, en_fila = ${en_fila}, por_cuenta = ${por_cuenta}, espera_ms = ${espera_ms} where clave = 'pesadas';`);
}
const md5De = (firma) => psql(`select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('${firma}');`);

/** Corre un caso con sus sesiones y las cierra pase lo que pase; un caso que revienta cuenta como rojo, y los demás siguen. */
async function caso(nombre, cuerpo) {
  const sesiones = [];
  const abrir = (n) => {
    const s = new Sesion(n);
    sesiones.push(s);
    return s;
  };
  try {
    await cuerpo(abrir);
  } catch (e) {
    esperar(`${nombre} · el caso no pudo terminar`, false, e?.stack ?? String(e));
  } finally {
    await Promise.all(sesiones.map((s) => s.cerrar()));
    // Nada del caso anterior puede quedar esperando: el siguiente parte de una base sin sesiones del cupo. Una que se quedó esperando un
    // candado (un caso que salió mal) no lee su entrada hasta que la espera termine: se la corta desde afuera.
    barrer();
    await hasta(`${nombre}: sin sesiones abiertas`, (e) => e.size === 0).catch((e) => esperar(`${nombre} · quedaron sesiones abiertas`, false, e.message));
  }
}

// ======================================================================================================================
function t0LaForma() {
  const [tabla, funcion] = psql("select to_regclass('retail.cupo_de_lecturas') is not null, to_regprocedure('retail.fn_cupo_de_lectura_pesada()') is not null;").split("|");
  esperar("T0 existen la fila del cupo (`retail.cupo_de_lecturas`) y su función (`fn_cupo_de_lectura_pesada`)", tabla === "t" && funcion === "t", `tabla=${tabla} función=${funcion}`);
  if (tabla !== "t" || funcion !== "t") return false;

  const forma = psql(`select (select count(*) from retail.cupo_de_lecturas), (select count(*) from retail.cupo_de_lecturas where clave = 'pesadas'),
      (select c.relrowsecurity from pg_class c where c.oid = 'retail.cupo_de_lecturas'::regclass),
      (select count(*) from pg_policies p where p.schemaname = 'retail' and p.tablename = 'cupo_de_lecturas'),
      (select column_default from information_schema.columns where table_schema = 'retail' and table_name = 'cupo_de_lecturas' and column_name = 'activo'),
      (select bool_or(has_table_privilege(r, 'retail.cupo_de_lecturas', 'select') or has_table_privilege(r, 'retail.cupo_de_lecturas', 'update')
                      or has_table_privilege(r, 'retail.cupo_de_lecturas', 'insert') or has_table_privilege(r, 'retail.cupo_de_lecturas', 'delete'))
         from unnest(array['anon', 'authenticated']) r),
      (select bool_or(has_function_privilege(r, 'retail.fn_cupo_de_lectura_pesada()', 'execute')) from unnest(array['anon', 'authenticated']) r),
      (select p.prosecdef::text || ',' || p.provolatile::text || ',' || coalesce(array_to_string(p.proconfig, ';'), '') from pg_proc p where p.oid = 'retail.fn_cupo_de_lectura_pesada()'::regprocedure);`).split("|");
  esperar("T0 la fila es una sola, la de `pesadas`", forma[0] === "1" && forma[1] === "1", forma.join("|"));
  esperar("T0 la tabla tiene las reglas de fila encendidas y ninguna política (solo la lee la función)", forma[2] === "t" && forma[3] === "0", forma.join("|"));
  esperar("T0 nace apagado: `activo` vale falso si nadie dice otra cosa", forma[4] === "false", forma.join("|"));
  if (EN_EL_CI) esperar("T0 en una base recién armada el cupo está apagado", filaDelCupo().activo === false, JSON.stringify(filaDelCupo()));
  esperar("T0 ni `anon` ni una cuenta leen o cambian la fila por la API", forma[5] === "f", forma.join("|"));
  esperar("T0 ni `anon` ni una cuenta pueden llamar a la función: solo la usan otras funciones (ADR-0770)", forma[6] === "f", forma.join("|"));
  esperar("T0 la función corre como su dueño, con su `search_path` fijo, y es VOLATILE", forma[7] === "true,v,search_path=retail, public, extensions", forma[7]);
  // El diario lee esta tabla al pasar por el cupo: tiene que estar exenta, con su motivo, o `pruebas:foto-diario` se pone roja (ADR-0633).
  const exenta = psql("select count(*) from retail.diario_fuentes_exentas e where e.tabla = 'retail.cupo_de_lecturas' and length(e.motivo) >= 20;");
  esperar("T0 la tabla del cupo está entre las que el diario lee sin vencer su foto: no cambia ninguna cifra", exenta === "1", exenta);

  const md5 = md5DelCupo();
  esperar("T0 `fn_asientos` es, byte por byte, la que dejó la migración", md5De(ASIENTOS) === md5[ASIENTOS]?.nueva, `${md5De(ASIENTOS)} ≠ ${md5[ASIENTOS]?.nueva}`);
  esperar("T0 `fn_dinero_libro_armar` es, byte por byte, la que dejó la migración", md5De(LIBRO) === md5[LIBRO]?.nueva, `${md5De(LIBRO)} ≠ ${md5[LIBRO]?.nueva}`);

  // Dónde quedó cada llamada: después del último «sin permiso» y antes del primer trabajo. Se mira el cuerpo sin sus comentarios (cada uno
  // cambiado por espacios, para que las posiciones sigan valiendo): un comentario que nombre la función o un `when others` no cuenta.
  const cuerpoDe = (firma) => psql(`select p.prosrc from pg_proc p where p.oid = '${firma}'::regprocedure;`).replace(/--[^\n]*/g, (c) => " ".repeat(c.length));
  const asientos = cuerpoDe(ASIENTOS);
  const llamada = asientos.indexOf("perform retail.fn_cupo_de_lectura_pesada();");
  const ultimoPermiso = asientos.lastIndexOf("errcode = '42501'", llamada);
  const trabajo = asientos.indexOf("return query");
  const sinNada = asientos.indexOf("return;");
  esperar(
    "T0 en `fn_asientos` la llamada va UNA vez, después del permiso y del rango que no trae nada, y antes del primer trabajo",
    llamada > 0 && asientos.split("fn_cupo_de_lectura_pesada").length === 2 && ultimoPermiso > 0 && asientos.indexOf("errcode = '42501'", llamada) < 0 && sinNada > 0 && sinNada < llamada && llamada < trabajo,
    `llamada=${llamada} últimoPermiso=${ultimoPermiso} return=${sinNada} trabajo=${trabajo}`,
  );
  const libro = cuerpoDe(LIBRO);
  const reusa = libro.indexOf("return p_libro;");
  const llamadaLibro = libro.indexOf("perform retail.fn_cupo_de_lectura_pesada();");
  esperar("T0 en `fn_dinero_libro_armar` la llamada va después de devolver el libro que ya alcanza y antes de armar uno", reusa > 0 && reusa < llamadaLibro && llamadaLibro < libro.indexOf("return row("), `reusa=${reusa} llamada=${llamadaLibro}`);
  esperar("T0 `fn_resumen_finanzas_partes` es, byte por byte, la que dejó la migración", md5De(RESUMEN) === md5[RESUMEN]?.nueva, `${md5De(RESUMEN)} ≠ ${md5[RESUMEN]?.nueva}`);
  const resumen = cuerpoDe(RESUMEN);
  const llamadaResumen = resumen.indexOf("perform retail.fn_cupo_de_lectura_pesada();");
  esperar(
    "T0 en el Resumen la llamada va UNA vez, después de sus permisos y antes de su primer `when others` (fuera de todos)",
    llamadaResumen > 0 && resumen.split("fn_cupo_de_lectura_pesada").length === 2 && resumen.lastIndexOf("errcode = '42501'", llamadaResumen) > 0 &&
      resumen.indexOf("errcode = '42501'", llamadaResumen) < 0 && llamadaResumen < resumen.search(/\n\s*exception\s*\n/) && llamadaResumen < resumen.search(/when\s+others/),
    `llamada=${llamadaResumen} primer bloque con exception=${resumen.search(/\n\s*exception\s*\n/)} primer when others=${resumen.search(/when\s+others/)}`,
  );
  for (const l of LECTURAS_SUELTAS) {
    const cuerpo = cuerpoDe(l.firma);
    const llamada = cuerpo.indexOf("perform retail.fn_cupo_de_lectura_pesada();");
    const empieza = cuerpo.search(/\nbegin\n/);
    esperar(`T0 \`${l.nombre}\` es, byte por byte, la que dejó la migración`, md5De(l.firma) === md5[l.firma]?.nueva, `${md5De(l.firma)} ≠ ${md5[l.firma]?.nueva}`);
    esperar(
      `T0 en \`${l.nombre}\` la llamada va UNA vez, después de su permiso y antes de su primer trabajo`,
      llamada > 0 && cuerpo.split("fn_cupo_de_lectura_pesada").length === 2 && empieza > 0 && cuerpo.lastIndexOf("raise insufficient_privilege", llamada) > empieza &&
        cuerpo.indexOf("raise insufficient_privilege", llamada) < 0 && llamada < cuerpo.indexOf(l.primerTrabajo, empieza),
      `llamada=${llamada} empieza=${empieza} último permiso=${cuerpo.lastIndexOf("raise insufficient_privilege", llamada)} primer trabajo=${cuerpo.indexOf(l.primerTrabajo, empieza)}`,
    );
  }
  return true;
}

// T1 — Apagado: con los números más chicos que hay (uno a la vez, sin fila), tres lecturas de la misma cuenta pasan y nadie toma nada.
const t1Apagado = (abrir) => async () => {
  configurar({ activo: false, a_la_vez: 1, en_fila: 0, por_cuenta: 1 });
  const lecturas = [];
  for (const n of ["A1", "A2", "A3"]) {
    const s = abrir(n);
    await s.entrar(FELIPE);
    lecturas.push(await s.paso(LEER_DIARIO));
  }
  const e = await hasta("las tres con su transacción abierta", (x) => ["A1", "A2", "A3"].every((n) => x.get(n)?.estado === "idle in transaction"));
  esperar("T1 apagado: tres lecturas a la vez de la misma cuenta pasan todas", lecturas.every(leyo), lecturas.map(como).join(" · "));
  esperar("T1 apagado: ninguna tomó un candado", candadosDelCupo() === 0 && ["A1", "A2", "A3"].every((n) => cuantos(e.get(n)) === 0), pinta(e));
};

// T2 — Dos corren. La tercera de la MISMA cuenta se rechaza ya; la de OTRA cuenta espera, y entra cuando una termina.
const t2DosCorren = (abrir) => async () => {
  configurar({ a_la_vez: 2, en_fila: 4, por_cuenta: 2 });
  const [a1, a2, a3, b1] = ["A1", "A2", "A3", "B1"].map(abrir);
  await a1.entrar(FELIPE);
  const r1 = await a1.paso(LEER_DIARIO);
  await a2.entrar(FELIPE);
  const r2 = await a2.paso(LEER_DIARIO);
  let e = estado();
  esperar("T2 las dos primeras lecturas corren", leyo(r1) && leyo(r2), `${como(r1)} · ${como(r2)}`);
  esperar(
    "T2 cada una tiene su turno, su admisión y un lugar de su cuenta (tres candados, y los turnos son distintos)",
    cuantos(e.get("A1")) === 3 && cuantos(e.get("A2")) === 3 && turnoDe(e.get("A1")) !== null && turnoDe(e.get("A2")) !== null && turnoDe(e.get("A1")) !== turnoDe(e.get("A2")) &&
      admisionDe(e.get("A1")) !== admisionDe(e.get("A2")) && lugaresDe(e.get("A1")).length === 1 && lugaresDe(e.get("A2")).length === 1 &&
      lugaresDe(e.get("A1"))[0].clase !== lugaresDe(e.get("A2"))[0].clase && lugaresDe(e.get("A1"))[0].llave === lugaresDe(e.get("A2"))[0].llave,
    pinta(e),
  );

  await a3.entrar(FELIPE);
  const r3 = await a3.paso(LEER_DIARIO);
  esperar("T2 la tercera de la MISMA cuenta se rechaza con PT429, detalle `cuenta` y la pista de reintentar", rechazo(r3, "cuenta"), como(r3));
  esperar(`T2 y se rechaza al instante (${r3.ms} ms)`, r3.ms < 1500, como(r3));
  e = estado();
  esperar("T2 la rechazada no se queda con nada, aun con su transacción todavía abierta", e.get("A3")?.estado === "idle in transaction (aborted)" && cuantos(e.get("A3")) === 0, pinta(e));

  await b1.entrar(SANDRA);
  await b1.paso("set local lock_timeout = '25s';");
  let entro = false;
  const p1 = b1.paso(LEER_DIARIO).then((r) => {
    entro = true;
    return r;
  });
  e = await hasta("B1 en la fila", (x) => enFilaPor(x.get("B1")) !== null);
  const turnoQueEspera = enFilaPor(e.get("B1"));
  const dueno = turnoDe(e.get("A1")) === turnoQueEspera ? a1 : a2;
  esperar(
    "T2 la tercera de OTRA cuenta no se rechaza: espera en la fila, con su admisión y su lugar de cuenta ya tomados",
    !entro && admisionDe(e.get("B1")) !== null && lugaresDe(e.get("B1")).length === 1 && lugaresDe(e.get("B1"))[0].llave !== lugaresDe(e.get("A1"))[0].llave && e.get("B1").espera === "advisory",
    pinta(e),
  );
  await dormir(400);
  esperar("T2 y sigue esperando mientras las dos de adelante no terminan", !entro);
  const t0 = Date.now();
  await dueno.paso("commit;");
  const rb = await p1;
  e = estado();
  esperar(`T2 cuando termina la que tenía su turno, entra (esperó ${rb.ms} ms)`, leyo(rb) && rb.ms >= 400 && turnoDe(e.get("B1")) === turnoQueEspera && cuantos(e.get("B1")) === 3 && cuantos(e.get(dueno.nombre)) === 0, `${como(rb)} · ${pinta(e)} · ${Date.now() - t0} ms tras el commit`);
  const lt = await b1.paso("select 'LT|' || current_setting('lock_timeout');");
  esperar("T2 al entrar, `lock_timeout` vuelve a valer lo que valía antes de esperar", lt.salida === "LT|25s", como(lt));
};

// T3 — Las que esperan entran en orden de llegada (un solo turno, para que todas esperen el mismo).
const t3EnOrden = (abrir) => async () => {
  configurar({ a_la_vez: 1, en_fila: 3, por_cuenta: 3 });
  const x = abrir("X");
  await x.entrar(FELIPE);
  await x.paso(LEER_DIARIO);
  const orden = [];
  const fila = [];
  for (const [n, cuenta] of [["W1", SANDRA], ["W2", FELIPE], ["W3", SANDRA]]) {
    const s = abrir(n);
    await s.entrar(cuenta);
    fila.push({ s, promesa: s.paso(LEER_DIARIO).then((r) => (orden.push(n), r)) });
    await hasta(`${n} en la fila`, (e) => enFilaPor(e.get(n)) !== null);
  }
  let e = estado();
  esperar("T3 una corre y tres esperan el mismo turno", turnoDe(e.get("X")) === 1 && ["W1", "W2", "W3"].every((n) => enFilaPor(e.get(n)) === 1) && orden.length === 0, pinta(e));
  const visto = [];
  const respuestas = [];
  await x.paso("commit;");
  for (const { s, promesa } of fila) {
    e = await hasta(`${s.nombre} con el turno`, (y) => turnoDe(y.get(s.nombre)) === 1);
    visto.push([...e].filter(([, v]) => enFilaPor(v) !== null).map(([n]) => n).sort().join(","));
    respuestas.push(await promesa);
    await s.paso("commit;");
  }
  esperar("T3 entran en orden de llegada: W1, W2, W3", orden.join(",") === "W1,W2,W3" && respuestas.every(leyo), `orden=${orden.join(",")} · ${respuestas.map(como).join(" · ")}`);
  esperar("T3 mientras entra una, las de atrás siguen en la fila (nadie se cuela)", visto.join(" | ") === "W2,W3 | W3 | ", visto.join(" | "));
};

// T4 — Fila llena: la que no cabe se va ya, sin esperar.
const t4FilaLlena = (abrir) => async () => {
  configurar({ a_la_vez: 1, en_fila: 1, por_cuenta: 3 });
  const [x, w, y] = ["X", "W", "Y"].map(abrir);
  await x.entrar(FELIPE);
  await x.paso(LEER_DIARIO);
  await w.entrar(SANDRA);
  let entro = false;
  const pw = w.paso(LEER_DIARIO).then((r) => ((entro = true), r));
  await hasta("W en la fila", (e) => enFilaPor(e.get("W")) !== null);
  await y.entrar(FELIPE);
  const ry = await y.paso(LEER_DIARIO);
  let e = estado();
  esperar("T4 fila llena: la que no cabe se rechaza con PT429 y detalle `fila`", rechazo(ry, "fila"), como(ry));
  esperar(`T4 y se rechaza al instante (${ry.ms} ms), sin quedarse con nada`, ry.ms < 1500 && cuantos(e.get("Y")) === 0, `${como(ry)} · ${pinta(e)}`);
  esperar("T4 la que corría y la que esperaba siguen igual", turnoDe(e.get("X")) === 1 && enFilaPor(e.get("W")) === 1 && !entro, pinta(e));
  await x.paso("commit;");
  esperar("T4 y la que esperaba entra cuando le toca", leyo(await pw));
};

// T5 — La espera tiene tope: a los ~espera_ms la que sigue en la fila se rechaza.
const t5EsperaVencida = (abrir) => async () => {
  const ESPERA = 1200;
  configurar({ a_la_vez: 1, en_fila: 2, por_cuenta: 3, espera_ms: ESPERA });
  const [x, w] = ["X", "W"].map(abrir);
  await x.entrar(FELIPE);
  await x.paso(LEER_DIARIO);
  await w.entrar(SANDRA);
  const rw = await w.paso(LEER_DIARIO);
  const e = estado();
  esperar("T5 espera vencida: se rechaza con PT429 y detalle `espera`", rechazo(rw, "espera"), como(rw));
  esperar(`T5 y se rechaza a los ~${ESPERA} ms (${rw.ms} ms): ni antes, ni mucho después`, rw.ms >= ESPERA - 100 && rw.ms < ESPERA + 3000, como(rw));
  esperar("T5 la que venció no se queda con su admisión ni con su lugar de cuenta; la que corría sigue", cuantos(e.get("W")) === 0 && cuantos(e.get("X")) === 3, pinta(e));
};

// T6 — En pausa (`a_la_vez = 0`): toda lectura pesada se rechaza; lo que nunca hace fila sigue pasando.
const t6Pausa = (abrir) => async () => {
  configurar({ a_la_vez: 0 });
  const [a, b, e1, s1] = ["A", "B", "E", "S"].map(abrir);
  await a.entrar(FELIPE);
  const ra = await a.paso(LEER_DIARIO);
  await b.entrar(SANDRA);
  const rb = await b.paso(LEER_LIBRO);
  esperar("T6 en pausa: la lectura del diario se rechaza con PT429 y detalle `pausa`, al instante", rechazo(ra, "pausa") && ra.ms < 1500, como(ra));
  esperar("T6 en pausa: la que arma el libro del dinero también", rechazo(rb, "pausa"), como(rb));
  await e1.entrar(FELIPE, { escribe: true });
  const re = await e1.paso(LEER_DIARIO);
  await s1.entrar(null, { rol: "service_role" });
  const rs = await s1.paso(LEER_DIARIO);
  esperar("T6 en pausa: una transacción que escribe y la llave de servicio pasan igual", leyo(re) && leyo(rs), `${como(re)} · ${como(rs)}`);
  esperar("T6 en pausa nadie toma un candado", candadosDelCupo() === 0);
};

// T7 — Con el cupo LLENO (uno a la vez, sin fila, y ya hay una corriendo), lo que no es una lectura de una cuenta no hace fila.
const t7NoHacenFila = (abrir) => async () => {
  configurar({ a_la_vez: 1, en_fila: 0, por_cuenta: 3 });
  const [x, z, e1, s1, q] = ["X", "Z", "E", "S", "Q"].map(abrir);
  await x.entrar(FELIPE);
  await x.paso(LEER_DIARIO);
  await z.entrar(SANDRA);
  const rz = await z.paso(LEER_DIARIO);
  esperar("T7 el cupo está lleno de verdad: otra lectura de una cuenta se rechaza (`fila`)", rechazo(rz, "fila"), como(rz));

  await e1.entrar(SANDRA, { escribe: true });
  const re = await e1.paso(LEER_DIARIO);
  await s1.entrar(null, { rol: "service_role" });
  const rs = await s1.paso(LEER_DIARIO);
  // El editor SQL y un cron: sin `request.jwt.claims`. `fn_asientos` les pide una cuenta, así que entran por el libro del dinero.
  await q.paso("begin read only;");
  const rq = await q.paso(ARMAR_LIBRO);
  const e = estado();
  esperar("T7 una transacción que escribe (cobrar, cerrar un periodo) no hace fila", leyo(re) && re.ms < 3000 && cuantos(e.get("E")) === 0, `${como(re)} · ${pinta(e)}`);
  esperar("T7 la llave de servicio no hace fila", leyo(rs) && rs.ms < 3000 && cuantos(e.get("S")) === 0, `${como(rs)} · ${pinta(e)}`);
  esperar("T7 el editor SQL o un cron (sin cuenta) no hacen fila", leyo(rq) && cuantos(e.get("Q")) === 0, `${como(rq)} · ${pinta(e)}`);
  esperar("T7 y la que corría sigue con lo suyo: tres candados en toda la base", candadosDelCupo() === 3 && cuantos(e.get("X")) === 3, pinta(e));
};

// T8 — El permiso va antes: quien no puede ver Finanzas recibe su «sin permiso» (también en pausa) y no ocupa lugar.
const t8SinPermiso = (abrir) => async () => {
  configurar({ a_la_vez: 0 });
  const m = abrir("M");
  await m.entrar(MICAELA);
  const rm = await m.paso(LEER_DIARIO);
  esperar("T8 una cuenta sin Finanzas recibe «sin permiso» (42501), no un PT429: el permiso se mira antes que la fila", rm.error?.codigo === "42501", como(rm));
  configurar({ a_la_vez: 1, en_fila: 0, por_cuenta: 3 });
  const m2 = abrir("M2");
  await m2.entrar(MICAELA);
  const rm2 = await m2.paso(LEER_DIARIO);
  const a = abrir("A");
  await a.entrar(FELIPE);
  const ra = await a.paso(LEER_DIARIO);
  esperar("T8 y no ocupa ningún lugar: la siguiente lectura con permiso corre", rm2.error?.codigo === "42501" && leyo(ra) && candadosDelCupo() === 3, `${como(rm2)} · ${como(ra)}`);
};

// T9 — Una transacción, un lugar. Y el libro del dinero: armarlo hace fila; reutilizar el que llega, no.
const t9UnSoloLugar = (abrir) => async () => {
  configurar({ a_la_vez: 1, en_fila: 2, por_cuenta: 2 });
  const [a, r, n] = ["A", "R", "N"].map(abrir);
  await a.entrar(FELIPE);
  const lecturas = [await a.paso(LEER_DIARIO)];
  const tras1 = estado();
  lecturas.push(await a.paso(LEER_DIARIO), await a.paso(LEER_LIBRO), await a.paso(LEER_DIARIO));
  const tras4 = estado();
  esperar("T9 cuatro lecturas pesadas en UNA transacción (el diario tres veces y el libro del dinero) pasan sin esperarse a sí mismas", lecturas.every(leyo) && lecturas.every((x) => x.ms < 5000), lecturas.map(como).join(" · "));
  esperar("T9 y toman un solo lugar: los mismos tres candados después de la primera y de la cuarta", cuantos(tras1.get("A")) === 3 && JSON.stringify(tras4.get("A").candados) === JSON.stringify(tras1.get("A").candados) && candadosDelCupo() === 3, `${pinta(tras1)} → ${pinta(tras4)}`);
  await a.paso("commit;");

  // Como el dueño (la función es interna), con la cuenta en los claims: así se llega a sus dos ramas.
  const comoCuenta = `begin read only;\nselect set_config('request.jwt.claims', '${JSON.stringify({ sub: SANDRA, role: "authenticated" })}', true) is not null;`;
  await r.paso(comoCuenta);
  const rr = await r.paso(REUSAR_LIBRO);
  let e = estado();
  esperar("T9 el libro del dinero que ya llega armado se devuelve tal cual: no ocupa lugar", leyo(rr) && cuantos(e.get("R")) === 0 && candadosDelCupo() === 0, `${como(rr)} · ${pinta(e)}`);
  await n.paso(comoCuenta);
  const rn = await n.paso(ARMAR_LIBRO);
  e = estado();
  esperar("T9 armar el libro del dinero sí hace fila: toma su turno, su admisión y su lugar de cuenta", leyo(rn) && cuantos(e.get("N")) === 3 && turnoDe(e.get("N")) === 1, `${como(rn)} · ${pinta(e)}`);
};

// T10 — Un error en cualquier punto suelta el lugar en el acto, aunque la transacción siga abierta sin cerrar.
const t10TrasUnError = (abrir) => async () => {
  configurar({ a_la_vez: 1, en_fila: 0, por_cuenta: 3 });
  const [a, b] = ["A", "B"].map(abrir);
  await a.entrar(FELIPE);
  await a.paso(LEER_DIARIO);
  esperar("T10 la lectura tiene su lugar", candadosDelCupo() === 3);
  const ra = await a.paso("select 1/0;");
  const e = estado();
  esperar("T10 tras un error (aquí, una división entre cero) no queda ningún candado, con la transacción todavía abierta", ra.error?.codigo === "22012" && e.get("A")?.estado === "idle in transaction (aborted)" && cuantos(e.get("A")) === 0 && candadosDelCupo() === 0, `${como(ra)} · ${pinta(e)}`);
  await b.entrar(SANDRA);
  const rb = await b.paso(LEER_DIARIO);
  esperar(`T10 y el lugar se puede usar al instante (${rb.ms} ms)`, leyo(rb) && rb.ms < 3000, como(rb));
};

// T11 — El cupo no cambia ninguna cifra.
const t11MismaRespuesta = (abrir) => async () => {
  const leerTodo = async (nombre) => {
    const s = abrir(nombre);
    await s.entrar(FELIPE);
    const diario = await s.paso(DIARIO_ENTERO);
    const tomados = cuantos(estado().get(nombre));
    await s.paso("commit;");
    await s.paso(`begin read only;\nselect set_config('request.jwt.claims', '${JSON.stringify({ sub: FELIPE, role: "authenticated" })}', true) is not null;`);
    const libro = await s.paso(LIBRO_ENTERO);
    await s.paso("commit;");
    return { diario, libro, tomados };
  };
  configurar({ activo: false });
  const apagado = await leerTodo("APAGADO");
  configurar({ a_la_vez: 2, en_fila: 4, por_cuenta: 2 });
  const encendido = await leerTodo("ENCENDIDO");
  const filas = apagado.diario.salida === "" ? 0 : apagado.diario.salida.split("\n").length;
  esperar(`T11 hay algo que comparar: el diario trae ${filas} líneas (si da 0, la base no tiene ventas en 400 días y este caso no prueba nada)`, apagado.diario.error === null && filas > 0, como(apagado.diario));
  esperar("T11 la lectura encendida de verdad pasó por la fila (tres candados) y la apagada no (ninguno)", encendido.tomados === 3 && apagado.tomados === 0, `encendido=${encendido.tomados} apagado=${apagado.tomados}`);
  esperar(`T11 \`fn_asientos\` devuelve lo mismo, byte por byte, encendido que apagado (${apagado.diario.salida.length} caracteres)`, encendido.diario.error === null && encendido.diario.salida === apagado.diario.salida, `${como(apagado.diario).slice(0, 300)} ≠ ${como(encendido.diario).slice(0, 300)}`);
  esperar("T11 y el libro del dinero también", apagado.libro.error === null && /^[0-9a-f]{32}\|\d+$/.test(apagado.libro.salida) && encendido.libro.salida === apagado.libro.salida, `${como(apagado.libro)} ≠ ${como(encendido.libro)}`);
};

/** Las partes del Resumen que traen «falla» (un `when others` se quedó con un error), leídas de su JSON. */
const partesConFalla = (texto) => {
  try {
    return Object.entries(JSON.parse(texto)).filter(([, v]) => v && typeof v === "object" && !Array.isArray(v) && "falla" in v).map(([k, v]) => `${k}: ${v.falla}`);
  } catch {
    // relleno-a-proposito: lo que no es un JSON no es una respuesta del Resumen; el caso lo dice con su propia comprobación.
    return ["(la respuesta no es un JSON)"];
  }
};

// T12 — El Resumen atrapa cada parte con `when others`. Pide su turno al entrar: con todo ocupado, el rechazo sale entero y una sola vez.
const t12ResumenOcupado = (abrir) => async () => {
  const ESPERA = 1200;
  configurar({ a_la_vez: 1, en_fila: 0, por_cuenta: 3 });
  const [x, r1, r2] = ["X", "R1", "R2"].map(abrir);
  await x.entrar(FELIPE);
  await x.paso(LEER_DIARIO);
  await r1.entrar(SANDRA);
  const sinFila = await r1.paso(RESUMEN_ENTERO);
  esperar("T12 con todos los lugares de OTRA cuenta y sin fila, el Resumen termina en PT429 (`fila`), al instante", rechazo(sinFila, "fila") && sinFila.ms < 1500, como(sinFila));
  esperar("T12 y no devuelve nada: ninguna parte con «falla» adentro de una respuesta que parece buena", sinFila.salida === "", sinFila.salida.slice(0, 300));

  configurar({ a_la_vez: 1, en_fila: 1, por_cuenta: 3, espera_ms: ESPERA });
  await r2.entrar(SANDRA);
  const vencida = await r2.paso(RESUMEN_ENTERO);
  const e = estado();
  esperar("T12 con fila y la espera vencida, el Resumen termina en PT429 (`espera`) y tampoco devuelve nada", rechazo(vencida, "espera") && vencida.salida === "", `${como(vencida)} · ${vencida.salida.slice(0, 200)}`);
  esperar(`T12 y esperó UNA vez (${vencida.ms} ms para ${ESPERA} ms de espera), no una por cada parte pesada`, vencida.ms >= ESPERA - 100 && vencida.ms < 2 * ESPERA - 100, como(vencida));
  esperar("T12 el Resumen rechazado no se queda con ningún lugar; la que corría sigue", cuantos(e.get("R1")) === 0 && cuantos(e.get("R2")) === 0 && cuantos(e.get("X")) === 3, pinta(e));
};

// T13 — Con lugar, el Resumen toma UNO y no cambia ninguna cifra.
const t13ResumenConLugar = (abrir) => async () => {
  const leer = async (nombre) => {
    const s = abrir(nombre);
    await s.entrar(FELIPE);
    const r = await s.paso(RESUMEN_ENTERO);
    const visto = { r, candados: estado().get(nombre)?.candados ?? [], todos: candadosDelCupo() };
    await s.paso("commit;");
    return visto;
  };
  const tresLecturas = async (sufijo) => {
    const dia = psql("select retail.fn_hoy_lima();");
    configurar({ activo: false });
    const apagado = await leer(`APAGADO${sufijo}`);
    const otraVez = await leer(`APAGADO2${sufijo}`);
    configurar({ a_la_vez: 2, en_fila: 4, por_cuenta: 2 });
    const encendido = await leer(`ENCENDIDO${sufijo}`);
    return { apagado, otraVez, encendido, mismoDia: psql("select retail.fn_hoy_lima();") === dia };
  };
  // El Resumen pregunta «hoy» por dentro: si la medianoche de Lima cae entre las tres lecturas, no son comparables y se leen de nuevo.
  let lecturas = await tresLecturas("");
  if (!lecturas.mismoDia) lecturas = await tresLecturas("_B");
  const { apagado, otraVez, encendido } = lecturas;
  const partes = apagado.r.error ? [] : Object.keys(JSON.parse(apagado.r.salida));
  esperar(`T13 hay algo que comparar: el Resumen trae ${partes.length} partes y dos lecturas seguidas con el cupo apagado dan lo mismo`, apagado.r.error === null && partes.length >= 13 && otraVez.r.salida === apagado.r.salida, `${como(apagado.r).slice(0, 300)}`);
  esperar("T13 con el cupo encendido y libre, el Resumen toma UN solo lugar (un turno, una admisión, un lugar de su cuenta) aunque arme el diario y el libro", encendido.candados.length === 3 && encendido.todos === 3 && apagado.todos === 0, `${JSON.stringify(encendido.candados)} · en toda la base ${encendido.todos}`);
  esperar(`T13 y sus partes dan lo mismo, byte por byte, que con el cupo apagado (${apagado.r.salida.length} caracteres)`, encendido.r.error === null && encendido.r.salida === apagado.r.salida, `${como(encendido.r).slice(0, 300)}`);
  esperar("T13 ninguna parte trae «falla», ni apagado ni encendido", partesConFalla(apagado.r.salida).length === 0 && partesConFalla(encendido.r.salida).length === 0, `${partesConFalla(apagado.r.salida).join(" · ")} | ${partesConFalla(encendido.r.salida).join(" · ")}`);
};

// T14 — Las que pesan solas (no pasan por el diario ni por el libro del dinero): cada una pide su turno, y nada más cambia.
const t14PesanSolas = (abrir) => async () => {
  const ESPERA = 1200;
  for (const [i, l] of LECTURAS_SUELTAS.entries()) {
    const leer = async (nombre) => {
      const s = abrir(nombre);
      await s.entrar(SANDRA);
      const r = await s.paso(l.leer);
      const visto = { r, candados: estado().get(nombre)?.candados ?? [], todos: candadosDelCupo() };
      await s.paso("commit;");
      return visto;
    };
    const tresLecturas = async (sufijo) => {
      const dia = psql("select retail.fn_hoy_lima();");
      configurar({ activo: false });
      const apagado = await leer(`L${i}_APAGADO${sufijo}`);
      const otraVez = await leer(`L${i}_APAGADO2${sufijo}`);
      configurar({ a_la_vez: 2, en_fila: 4, por_cuenta: 2 });
      const encendido = await leer(`L${i}_ENCENDIDO${sufijo}`);
      return { apagado, otraVez, encendido, mismoDia: psql("select retail.fn_hoy_lima();") === dia };
    };
    // Estas lecturas preguntan «hoy» por dentro: si la medianoche de Lima cae entre las tres, no son comparables y se leen de nuevo.
    let lecturas = await tresLecturas("");
    if (!lecturas.mismoDia) lecturas = await tresLecturas("_B");
    const { apagado, otraVez, encendido } = lecturas;
    esperar(`T14 \`${l.nombre}\` responde, y dos lecturas seguidas con el cupo apagado dan lo mismo (${apagado.r.salida.length} caracteres)`, apagado.r.error === null && apagado.r.salida.length > 0 && otraVez.r.salida === apagado.r.salida && apagado.todos === 0, como(apagado.r).slice(0, 300));
    esperar(`T14 \`${l.nombre}\` con el cupo encendido toma UN lugar (un turno, una admisión, un lugar de su cuenta)`, encendido.candados.length === 3 && encendido.todos === 3, `${JSON.stringify(encendido.candados)} · en toda la base ${encendido.todos}`);
    esperar(`T14 \`${l.nombre}\` devuelve lo mismo, byte por byte, con el cupo encendido que apagado`, encendido.r.error === null && encendido.r.salida === apagado.r.salida, `${como(apagado.r).slice(0, 250)} ≠ ${como(encendido.r).slice(0, 250)}`);

    // Con todos los lugares de OTRA cuenta y la espera vencida.
    configurar({ a_la_vez: 1, en_fila: 1, por_cuenta: 3, espera_ms: ESPERA });
    const x = abrir(`L${i}_X`);
    await x.entrar(FELIPE);
    await x.paso(LEER_DIARIO);
    const w = abrir(`L${i}_W`);
    await w.entrar(SANDRA);
    const vencida = await w.paso(l.leer);
    const e = estado();
    esperar(
      `T14 \`${l.nombre}\` con todo ocupado por otra cuenta y la espera vencida termina en PT429 (\`espera\`, ${vencida.ms} ms), sin devolver nada ni quedarse con un lugar`,
      rechazo(vencida, "espera") && vencida.salida === "" && vencida.ms >= ESPERA - 100 && vencida.ms < 2 * ESPERA - 100 && cuantos(e.get(`L${i}_W`)) === 0 && cuantos(e.get(`L${i}_X`)) === 3,
      `${como(vencida)} · ${pinta(e)}`,
    );
    // Las dos cierran aquí: si esta lectura no se hubiera rechazado, se quedaría con un lugar y ensuciaría la que sigue en la lista.
    await w.paso("rollback;");
    await x.paso("commit;");
  }
};

// T15 — Lo que el diseño da por cierto: un candado de transacción y la marca tomados DENTRO de un bloque con `exception` se van con él si falla.
const t15BloqueQueFalla = (abrir) => async () => {
  configurar({ a_la_vez: 1, en_fila: 0, por_cuenta: 3 });
  const s = abrir("B");
  const MIOS = `(select count(*) from pg_locks l where l.locktype = 'advisory' and l.objsubid = 2 and l.classid between ${TURNO} and ${CUENTA + 99} and l.pid = pg_backend_pid())`;
  const MARCA = "coalesce(nullif(current_setting('retail.cupo_tomado', true), ''), 'sin marca')";
  // Como el dueño (la función es interna), con la cuenta en los claims.
  await s.paso(`begin read only;\nselect set_config('request.jwt.claims', '${JSON.stringify({ sub: SANDRA, role: "authenticated" })}', true) is not null;`);
  const dentro = await s.paso(`do $bloque$
begin
  begin
    perform retail.fn_cupo_de_lectura_pesada();
    raise exception 'ADENTRO|%|%', ${MIOS}, ${MARCA};
  exception when others then
    raise notice '%', sqlerrm;
  end;
end
$bloque$;`);
  const fuera = await s.paso(`select 'AFUERA|' || ${MIOS} || '|' || ${MARCA};`);
  await s.paso("select retail.fn_cupo_de_lectura_pesada();");
  const otraVez = await s.paso(`select 'OTRA VEZ|' || ${MIOS} || '|' || ${MARCA};`);
  esperar("T15 dentro del bloque, la lectura tenía su lugar (tres candados) y su marca", /ADENTRO\|3\|1/.test(dentro.errores) && dentro.error === null, dentro.errores.slice(0, 300));
  esperar("T15 al deshacerse el bloque por su excepción, se sueltan los tres candados y la marca (la transacción sigue viva)", fuera.salida === "AFUERA|0|sin marca", `${fuera.salida} ${fuera.errores.slice(0, 200)}`);
  esperar("T15 y la siguiente llamada de la misma transacción vuelve a pedir su lugar: no cree que ya lo tiene", otraVez.salida === "OTRA VEZ|3|1", `${otraVez.salida} ${otraVez.errores.slice(0, 200)}`);
};

// T16 — EL VIGÍA. Una función que atrapa `when others` se queda con el rechazo si el turno se pide adentro: la web no ve el 429. Toda función de
// `retail` que no sea volátil (las volátiles no hacen fila), atrape `when others` y llegue a un punto donde se pide turno —directo o por las
// funciones que llama— lo pide ella en su propio cuerpo y al entrar, o está entre las exentas con su motivo. Los puntos se leen de la base (toda
// función que llama al cupo en su cuerpo) y el cierre sale de `pg_proc.prosrc`, sin comentarios, con una consulta recursiva.
const VIGIA = `with recursive
  fn as (
    select p.oid, p.proname::text collate "default" as proname, p.provolatile,
           regexp_replace(regexp_replace(p.prosrc, '/\\*.*?\\*/', ' ', 'g'), '--[^\\n]*', ' ', 'g') as cuerpo
      from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f'
  ),
  llama as (
    select distinct f.proname as quien, m[1] as a
      from fn f cross join lateral regexp_matches(f.cuerpo, '\\m([a-z_][a-z0-9_]*)\\s*\\(', 'g') m
     where m[1] <> f.proname and exists (select 1 from fn g where g.proname = m[1])
  ),
  puntos as (select f.proname as nombre from fn f where f.proname <> 'fn_cupo_de_lectura_pesada' and f.cuerpo ~ '\\mfn_cupo_de_lectura_pesada\\s*\\('),
  llega(nombre) as (
    select p.nombre from puntos p
    union
    select l.quien from llama l join llega x on x.nombre = l.a
  )
  select json_build_object(
    'puntos', (select coalesce(json_agg(p.nombre order by p.nombre), '[]'::json) from puntos p),
    'llegan', (select count(*) from llega),
    'atrapan', coalesce((select json_agg(json_build_object('firma', f.oid::regprocedure::text, 'cuerpo', f.cuerpo,
                             'pide', f.cuerpo ~ '\\mfn_cupo_de_lectura_pesada\\s*\\(',
                             'llaman_a_las_bases', (select coalesce(json_agg(l.a), '[]'::json) from llama l where l.quien = f.proname and l.a in (select nombre from llega))) order by f.oid::regprocedure::text)
                     from fn f
                    where f.proname in (select nombre from llega) and f.provolatile <> 'v' and f.cuerpo ~* 'when\\s+others'), '[]'::json));`;
/** Lo que ve el vigía; `antes` es SQL que corre en la misma transacción, que se deshace (para plantar las funciones del control). */
const mirarVigia = (antes = "") => JSON.parse(psql(`begin;\n${antes}\n${VIGIA}\nrollback;`));

/** Todo lo que el vigía encuentra mal, en frases; vacío si todo cumple. */
function problemasDelVigia(filas, exentas) {
  const problemas = [];
  const sinTurno = filas.atrapan.filter((f) => !f.pide).map((f) => f.firma);
  for (const f of sinTurno.filter((x) => !(x in exentas))) {
    problemas.push(
      `${f} atrapa \`when others\`, llega a un punto donde se pide turno y no lo pide ella. Qué hacer: que lo pida UNA vez al entrar, después de su permiso y ` +
        "fuera de todo `when others` (`perform retail.fn_cupo_de_lectura_pesada();`), como el Resumen. Si su `when others` no envuelve ningún camino que pida turno, va en EXENTAS_DEL_VIGIA con ese motivo.",
    );
  }
  for (const f of Object.keys(exentas).filter((x) => !sinTurno.includes(x))) problemas.push(`${f} está en EXENTAS_DEL_VIGIA y ya no hace falta: sácala (la lista no guarda permisos viejos).`);
  // La que pide su turno lo pide AL ENTRAR: antes de abrir ningún bloque (un solo `begin`, el suyo, queda arriba de la llamada). Pedirlo dentro de
  // un bloque con `exception` sería lo mismo que no pedirlo: el rechazo se quedaría ahí.
  for (const f of filas.atrapan.filter((x) => x.pide)) {
    const llamada = f.cuerpo.search(/\bfn_cupo_de_lectura_pesada\s*\(/);
    const bloquesArriba = [...f.cuerpo.slice(0, llamada).matchAll(/\bbegin\b/gi)].length;
    if (bloquesArriba !== 1) problemas.push(`${f.firma} pide su turno DENTRO de un bloque (hay ${bloquesArriba} «begin» antes de la llamada): tiene que pedirlo al entrar, fuera de todo \`when others\`.`);
  }
  // El motivo de cada exenta, comprobado: un solo bloque, y lo que llama a las bases queda todo ANTES de ese bloque.
  for (const f of filas.atrapan.filter((x) => !x.pide && x.firma in exentas)) {
    const bloques = f.cuerpo.match(/when\s+others/gi)?.length ?? 0;
    const fin = f.cuerpo.search(/\bexception\s+when\s+others\b/i);
    const inicio = Math.max(-1, ...[...f.cuerpo.slice(0, Math.max(fin, 0)).matchAll(/\bbegin\b/gi)].map((m) => m.index));
    const llamaEn = (texto) => f.llaman_a_las_bases.filter((n) => new RegExp(`\\b${n}\\s*\\(`).test(texto));
    const adentro = llamaEn(f.cuerpo.slice(inicio, fin));
    const despues = llamaEn(f.cuerpo.slice(fin));
    if (bloques !== 1 || fin <= 0 || inicio <= 0 || f.llaman_a_las_bases.length === 0 || adentro.length > 0 || despues.length > 0) {
      problemas.push(
        `${f.firma} ya no cumple el motivo por el que está exenta (un solo \`when others\`, y lo que llega a las bases se llama antes de ese bloque): bloques=${bloques}, ` +
          `dentro del bloque llama a ${adentro.join(", ") || "nada"}, después a ${despues.join(", ") || "nada"}.`,
      );
    }
  }
  return problemas;
}

function t16Vigia() {
  const filas = mirarVigia();
  esperar(
    `T16 (vigía) el cierre se leyó de verdad: ${filas.llegan} funciones llegan a un punto donde se pide turno, y ${filas.atrapan.length} de ellas atrapan \`when others\``,
    filas.llegan >= 20 && filas.atrapan.length >= 2 && filas.atrapan.some((f) => f.firma === RESUMEN && f.pide),
    JSON.stringify({ llegan: filas.llegan, atrapan: filas.atrapan.map((f) => `${f.firma}${f.pide ? " (pide)" : ""}`) }),
  );
  // Los puntos donde se pide turno son los que esta prueba conoce. Uno nuevo (la lista crece en la etapa 3) entra con sus casos; uno que
  // desaparece, sale: así ninguna lectura pide turno sin que algo compruebe que toma UN lugar, que rechaza con PT429 y que no cambia cifras.
  const nuevos = filas.puntos.filter((n) => !PUNTOS.includes(n));
  const faltan = PUNTOS.filter((n) => !filas.puntos.includes(n));
  esperar(
    `T16 (vigía) los puntos donde se pide turno son los ${PUNTOS.length} que esta prueba cubre: ${PUNTOS.join(", ")}`,
    nuevos.length === 0 && faltan.length === 0,
    `${nuevos.length ? `piden turno y la prueba no las conoce: ${nuevos.join(", ")}. Súmalas a LECTURAS_SUELTAS (con la lectura que las llama) para que reciban sus casos. ` : ""}` +
      `${faltan.length ? `la prueba las espera y ya no piden turno: ${faltan.join(", ")}.` : ""}`,
  );
  const problemas = problemasDelVigia(filas, EXENTAS_DEL_VIGIA);
  esperar(
    "T16 (vigía) ninguna función que atrapa `when others` llega a un punto donde se pide turno sin pedirlo ella al entrar (las exentas, con su motivo comprobado)",
    problemas.length === 0,
    problemas.join("\n"),
  );

  // EL CONTROL DEL VIGÍA: dos funciones plantadas en una transacción que se deshace. Una atrapa y no pide; la otra pide, pero dentro del bloque.
  const plantar = (nombre, adentro) => `create function retail.${nombre}() returns bigint language plpgsql stable set search_path = retail, public, extensions as $c$
declare
  n bigint;
begin
  begin
    ${adentro}
    n := (select count(*) from retail.fn_asientos(current_date, current_date));
  exception when others then
    n := -1;
  end;
  return n;
end
$c$;`;
  const conControl = mirarVigia(`${plantar("zz_vigia_no_pide", "")}\n${plantar("zz_vigia_pide_adentro", "perform retail.fn_cupo_de_lectura_pesada();")}`);
  const vistos = problemasDelVigia(conControl, EXENTAS_DEL_VIGIA);
  esperar(
    "T16 (vigía, control) una función plantada que atrapa `when others` sobre el diario sale roja: la que no pide su turno, y la que lo pide dentro del bloque",
    vistos.length === 2 && vistos.some((x) => x.startsWith("retail.zz_vigia_no_pide()") && x.includes("no lo pide ella")) && vistos.some((x) => x.startsWith("retail.zz_vigia_pide_adentro()") && x.includes("DENTRO de un bloque")),
    vistos.join("\n"),
  );
  esperar("T16 (vigía, control) y lo plantado no quedó en la base", psql("select count(*) from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname like 'zz\\_vigia\\_%';") === "0");
}

// T17 — EL CONTROL. Con el cuerpo de `fn_asientos` de antes de la migración, el mismo arranque de T2 no rechaza a nadie: lo que frena es la llamada.
async function t17Control() {
  const md5 = md5DelCupo();
  let cambiada = false;
  try {
    psql(DESHACER_CUPO);
    cambiada = true;
    esperar("T17 (control) `fn_asientos` volvió a su cuerpo anterior, el de antes de la migración", md5De(ASIENTOS) === md5[ASIENTOS].antes, md5De(ASIENTOS));
    await caso("T17", async (abrir) => {
      configurar({ a_la_vez: 2, en_fila: 4, por_cuenta: 2 });
      const lecturas = [];
      for (const n of ["A1", "A2", "A3"]) {
        const s = abrir(n);
        await s.entrar(FELIPE);
        lecturas.push(await s.paso(LEER_DIARIO));
      }
      esperar("T17 (control) con el cuerpo anterior, la tercera lectura de la misma cuenta NO se rechaza y nadie toma un candado: lo que frena es la llamada al cupo", lecturas.every(leyo) && candadosDelCupo() === 0, lecturas.map(como).join(" · "));
    });
  } finally {
    if (cambiada) psql(REHACER_CUPO);
  }
  const quedaron = Object.entries(md5).map(([firma, m]) => ({ firma, ahora: md5De(firma), nueva: m.nueva }));
  esperar(
    `T17 (control) y las ${quedaron.length} funciones que piden turno quedaron otra vez como las dejó la migración`,
    quedaron.length === PUNTOS.length && quedaron.every((q) => q.ahora === q.nueva),
    quedaron.filter((q) => q.ahora !== q.nueva).map((q) => `${q.firma}: ${q.ahora} ≠ ${q.nueva}`).join(" · "),
  );
}

// ======================================================================================================================
// Fuera del CI (donde la base ya trae todas las migraciones), la pega antes: así una corrida local mide el archivo de hoy. En una transacción,
// como el SQL Editor. Si su candado se niega (la base trae un borrador viejo de estas funciones), arma la base desechable de nuevo.
if (!EN_EL_CI && !process.argv.includes("--sin-migracion")) {
  try {
    psql(MIGRACION, ["-1"]);
  } catch (e) {
    console.error(`✗ No se pudo pegar la migración en «${BASE}»:\n${String(e?.stderr ?? e).slice(0, 1500)}`);
    process.exit(1);
  }
}

let deAntes = null;
let salida = 1;
try {
  barrer();
  if (t0LaForma()) {
    deAntes = filaDelCupo();
    const casos = { T1: t1Apagado, T2: t2DosCorren, T3: t3EnOrden, T4: t4FilaLlena, T5: t5EsperaVencida, T6: t6Pausa, T7: t7NoHacenFila, T8: t8SinPermiso, T9: t9UnSoloLugar, T10: t10TrasUnError, T11: t11MismaRespuesta, T12: t12ResumenOcupado, T13: t13ResumenConLugar, T14: t14PesanSolas, T15: t15BloqueQueFalla };
    for (const [nombre, armar] of Object.entries(casos)) await caso(nombre, (abrir) => armar(abrir)());
    t16Vigia();
    await t17Control();
  } else {
    console.log("    La base no tiene el cupo (20261230230000): no hay nada más que medir.");
  }
  salida = fallos ? 1 : 0;
} catch (e) {
  console.error(`✗ La prueba se cortó: ${e?.stack ?? e}`);
} finally {
  // Todo como estaba: la fila con sus valores de antes (el cupo apagado, si así estaba) y ninguna sesión de la prueba abierta.
  for (const s of [...Sesion.abiertas]) await s.cerrar();
  try {
    barrer();
    if (deAntes) {
      configurar(deAntes);
      esperar("al terminar, la fila del cupo quedó con los valores que tenía", JSON.stringify(filaDelCupo()) === JSON.stringify(deAntes), `${JSON.stringify(filaDelCupo())} ≠ ${JSON.stringify(deAntes)}`);
      if (fallos) salida = 1;
    }
  } catch (e) {
    console.error(`✗ No se pudo dejar la base como estaba: ${e?.message ?? e}`);
    salida = 1;
  }
}

console.log(`\n${total - fallos}/${total} comprobaciones pasaron`);
process.exit(salida);
