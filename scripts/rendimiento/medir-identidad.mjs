#!/usr/bin/env node
/**
 * Cuánto cuesta cada puerta de identidad y de permisos («quién eres» y «qué puedes»), en una conexión recién abierta y en una ya usada
 * (ADR-0755, hallazgo H6 del informe de rendimiento del 2026-12-22).
 *
 * EL PROBLEMA. Postgres 17 no guarda el plan de una función `language sql`: la vuelve a analizar y a planificar en cada llamada, y a las
 * funciones que ella llama, en cada ejecución. PL/pgSQL sí guarda sus planes, pero por CONEXIÓN, y PostgREST abre una conexión nueva
 * cada pocas peticiones. Por eso una sola cifra engaña: hay que medir la 1.ª llamada de una conexión (en frío: además de planificar,
 * carga el catálogo de cada tabla), las siguientes (2.ª a 7.ª: lo que ve una conexión de PostgREST antes de cerrarse) y la conexión ya
 * caliente.
 *
 * QUÉ HACE. Por cada llamada y cada cuenta:
 *   · EN FRÍO: `--frio` conexiones nuevas (cada `psql` es una); en cada una, la misma sentencia 7 veces seguidas con
 *     `explain (analyze, buffers)`. Da la mediana de la 1.ª y la media de las medianas de la 2.ª a la 7.ª.
 *   · EN CALIENTE: una conexión, 10 llamadas para calentar y `--caliente` medidas. Da la mediana.
 * Los milisegundos son «Planning Time» + «Execution Time»; los bloques, los de 8 kB que tocó (memoria + disco), plan y ejecución. Los
 * bloques no dependen de lo cargada que esté la máquina; los milisegundos sí: por eso van los dos.
 *
 * DOS COPIAS A LA VEZ (`--base antes --contra despues`). Con la máquina ocupada, medir «antes» a las 5 y «después» a las 6 compara dos
 * máquinas distintas. Con `--contra` cada medición se hace en las dos copias, una detrás de la otra (una conexión en frío en «antes»,
 * la siguiente en «después», y así), y la tabla sale ya comparada: lo que cambia entre las dos columnas es la función, no la carga.
 * Las dos copias tienen que salir de la misma plantilla y tener la terminal de medición (`--preparar` en cada una).
 *
 * LA ÚLTIMA FILA ES LA QUE IMPORTA: «una conexión de 7 peticiones». Una conexión nueva hace siete peticiones DISTINTAS, como las de
 * una pantalla (el marco, dos vocabularios, dos lecturas por sede, un permiso de módulo y uno de sede), y se suma lo que costaron. En
 * frío es la vida entera de una conexión de PostgREST; «2.ª a 7.ª» ahí son la 2.ª y la 3.ª vuelta de las mismas siete.
 *
 * CADA LLAMADA ES UNA SENTENCIA SUELTA, a propósito. Dentro de un bucle de PL/pgSQL la función SQL se planifica una sola vez (su plan
 * vive en la expresión que la llama, y esa expresión dura la transacción), y el bucle escondería justo lo que se mide.
 *
 * LAS CUENTAS. El líder y Admin y la integrante del seed, y una terminal de ventas de Trujillo que `--preparar` deja GUARDADA en la copia
 * (una conexión nueva no ve lo que otra no confirmó). Las funciones internas (`fn_exigir_modulo`, `fn_exigir_tickets_de_sede`) se miden
 * como su dueño, que es como corren dentro de una función `security definer`.
 *
 * DÓNDE. Nunca contra `postgres` (la comparten otras sesiones), ni las plantillas, ni producción: se niega.
 *
 * USO
 *   node scripts/rendimiento/medir-identidad.mjs --base cayla_x --preparar      → deja la terminal de medición en la copia (una vez)
 *   node scripts/rendimiento/medir-identidad.mjs --base cayla_x                 → la tabla de una copia (15 en frío, 200 en caliente)
 *   node scripts/rendimiento/medir-identidad.mjs --base cayla_antes --contra cayla_despues   → las dos, intercaladas y comparadas
 *   … --frio 25 --caliente 300 --solo 'fn_ve_modulo|fn_mi_sesion' --cuentas lider,terminal
 *   … --json /ruta/medida.json                                                  → además, las cifras en JSON
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const arg = (nombre, porDefecto = null) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : porDefecto;
};
const hay = (nombre) => process.argv.includes(`--${nombre}`);

const mediana = (xs) => {
  const o = [...xs].sort((a, b) => a - b);
  return o.length ? (o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2) : NaN;
};
const media = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const ms = (x) => (Number.isFinite(x) ? x.toFixed(x < 10 ? 3 : 1) : "—");
const entero = (x) => (Number.isFinite(x) ? String(Math.round(x)) : "—");
const tabla = (cabeceras, filas) => {
  const l = (c) => `| ${c.join(" | ")} |`;
  return [l(cabeceras), l(cabeceras.map(() => "---")), ...filas.map(l)].join("\n");
};

const BASE = arg("base");
const CONTRA = arg("contra");
const FRIO = Number(arg("frio", "15"));
const CALIENTE = Number(arg("caliente", "200"));
const SOLO = arg("solo") ? new RegExp(arg("solo")) : null;
const SEGUIDAS = 7; // lo que vive, en promedio, una conexión de PostgREST en producción (informe del 2026-12-22, H5)
const BASES = CONTRA ? [BASE, CONTRA] : [BASE];

if (!BASE) throw new Error("Falta --base <copia>: se mide en una copia, nunca en la base compartida.");
for (const b of BASES)
  if (["postgres", "cayla_perf_base", "cayla_perf_vol"].includes(b))
    throw new Error(`No se mide en «${b}»: la comparten otras sesiones o es una plantilla. Usa una copia.`);

// Cada sesión lleva un tope de 120 s por sentencia (va en las opciones de la conexión, así no cuenta como una sentencia más), para
// que una consulta colgada no trabe el contenedor. Si la base se cae un momento (un reinicio), la llamada se repite.
function psql(base, sql, { varias = [], intentos = 3 } = {}) {
  const args = ["exec", "-e", "PGOPTIONS=-c statement_timeout=120s", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", base, "-v", "ON_ERROR_STOP=1", "-t", "-A"];
  if (varias.length) for (const c of varias) args.push("-c", c);
  else args.push("-f", "-");
  for (let k = 1; ; k++) {
    try {
      return execFileSync("docker", args, { input: varias.length ? "" : sql, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
    } catch (e) {
      const caida = /server closed the connection|recovery mode|starting up|connection to server|terminating connection/.test(`${e.stderr ?? ""}`);
      if (!caida || k >= intentos) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15000);
    }
  }
}

// La terminal de medición: una cuenta de aparato en Trujillo, con el rol «Terminal de ventas». Se guarda (commit) porque cada medición
// en frío es una conexión nueva. Idempotente.
const TERMINAL = "55555555-5555-4555-8555-000000000001";
if (hay("preparar")) {
  for (const b of BASES) {
    psql(
      b,
      `
begin;
insert into auth.users (id, aud, role, email)
  values ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal-medir-identidad@medicion.local')
  on conflict (id) do nothing;
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id)
  select (select id from retail.ubicaciones where nombre = 'Tienda Trujillo'), 'Terminal de medición (identidad)',
         retail.fn_rol_por_clave('terminal_ventas'), '${TERMINAL}'
   where not exists (select 1 from retail.terminales where auth_user_id = '${TERMINAL}');
commit;`
    );
    console.log(`Terminal de medición lista en ${b}.`);
  }
  if (!hay("medir")) process.exit(0);
}

const TRU = psql(BASE, "", { varias: ["select id from retail.ubicaciones where nombre = 'Tienda Trujillo'"] }).trim();
if (!TRU) throw new Error("La copia no tiene «Tienda Trujillo»: ¿es una copia del local (seed)?");

const CUENTAS_TODAS = [
  ["lider", "líder y Admin", "22222222-2222-4222-8222-000000000001"],
  ["integrante", "integrante", "22222222-2222-4222-8222-000000000003"],
  ["terminal", "terminal de ventas", TERMINAL],
];
const pedidas = arg("cuentas")?.split(",");
const CUENTAS = CUENTAS_TODAS.filter(([clave]) => !pedidas || pedidas.includes(clave));

// [nombre, sentencia (o varias: una vuelta), «dueno» si no se le da a `authenticated`]. Las últimas son escenas: lo que paga una
// petición de verdad.
const LLAMADAS_TODAS = [
  ["fn_es_lider()", "select retail.fn_es_lider()"],
  ["fn_es_admin()", "select retail.fn_es_admin()"],
  ["fn_mi_rol_id()", "select retail.fn_mi_rol_id()"],
  ["fn_terminal_actual()", "select * from retail.fn_terminal_actual()"],
  ["fn_mi_persona_id()", "select retail.fn_mi_persona_id()"],
  ["fn_mi_terminal()", "select retail.fn_mi_terminal()"],
  ["fn_persona_actual_resumen()", "select * from retail.fn_persona_actual_resumen()"],
  ["fn_mi_pantalla_principal()", "select retail.fn_mi_pantalla_principal()"],
  ["fn_tiene_acceso_retail()", "select retail.fn_tiene_acceso_retail()"],
  ["fn_ubicacion_actual_persona()", "select retail.fn_ubicacion_actual_persona()"],
  ["fn_ve_modulo('vender')", "select retail.fn_ve_modulo('vender')"],
  ["fn_mis_modulos()", "select * from retail.fn_mis_modulos()"],
  ["fn_mi_sesion()", "select retail.fn_mi_sesion()"],
  ["fn_puede_operar_ubicacion(Trujillo)", `select retail.fn_puede_operar_ubicacion('${TRU}')`],
  ["fn_exigir_modulo('vender')", "select retail.fn_exigir_modulo('vender')", "dueno"],
  ["fn_exigir_tickets_de_sede(Trujillo)", `select retail.fn_exigir_tickets_de_sede('${TRU}')`, "dueno"],
  ["escena: leer ubicaciones (política «tiene acceso»)", "select count(*) from retail.ubicaciones"],
  ["escena: leer cajas (política «líder o su sede»)", "select count(*) from retail.cajas"],
  [
    "escena: una conexión de 7 peticiones",
    [
      "select retail.fn_mi_sesion()",
      "select count(*) from retail.ubicaciones",
      "select count(*) from retail.cajas",
      "select retail.fn_ve_modulo('vender')",
      "select count(*) from retail.stock",
      `select retail.fn_puede_operar_ubicacion('${TRU}')`,
      "select count(*) from retail.categorias",
    ],
  ],
];
const LLAMADAS = LLAMADAS_TODAS.filter(([nombre]) => !SOLO || SOLO.test(nombre));

const sesion = (uid, dueno) => [
  ...(dueno ? [] : ["set role authenticated"]),
  `set request.jwt.claims = '{"sub":"${uid}","role":"authenticated"}'`,
];
const EXPLAIN = (sentencia) => `explain (analyze, buffers, format json) ${sentencia}`;

// De la salida de psql (-t -A) saca cada plan en JSON: empiezan en una línea «[» y terminan en una «]».
function planes(salida) {
  const fuera = [];
  let actual = null;
  for (const linea of salida.split("\n")) {
    if (linea === "[") actual = [];
    if (actual) actual.push(linea);
    if (linea === "]" && actual) {
      fuera.push(JSON.parse(actual.join("\n"))[0]);
      actual = null;
    }
  }
  return fuera.map((p) => {
    const b = (o) => (o?.["Shared Hit Blocks"] ?? 0) + (o?.["Shared Read Blocks"] ?? 0) + (o?.["Local Hit Blocks"] ?? 0) + (o?.["Local Read Blocks"] ?? 0);
    return { ms: p["Planning Time"] + p["Execution Time"], bloques: b(p.Planning) + b(p.Plan) };
  });
}
const sumar = (ps) => ({ ms: ps.reduce((a, p) => a + p.ms, 0), bloques: ps.reduce((a, p) => a + p.bloques, 0) });
const enVueltas = (ps, n) => Array.from({ length: Math.floor(ps.length / n) }, (_, v) => sumar(ps.slice(v * n, v * n + n)));

const filas = [];
// Las cifras se guardan celda por celda: si la medición se corta, lo medido no se pierde.
const json = arg("json");
const guardar = () => {
  if (json) writeFileSync(json, JSON.stringify({ base: BASE, contra: CONTRA, cuando: new Date().toISOString(), frio: FRIO, caliente: CALIENTE, filas }, null, 2));
};
for (const [nombre, sentencia, quien] of LLAMADAS) {
  // Una «vuelta» es la llamada una vez; en la escena de la conexión, sus siete peticiones.
  const vuelta = Array.isArray(sentencia) ? sentencia : [sentencia];
  const vueltasEnFrio = vuelta.length > 1 ? 3 : SEGUIDAS;
  const dueno = quien === "dueno";
  for (const [, cuenta, uid] of CUENTAS) {
    // ¿Esta cuenta puede hacer esta llamada? Una que rechaza (la integrante sin el módulo) no se mide.
    try {
      for (const b of BASES) psql(b, "", { varias: [...sesion(uid, dueno), ...vuelta] });
    } catch (e) {
      if (/server closed the connection|recovery mode|starting up|connection to server/.test(`${e.stderr ?? ""}`)) throw e;
      continue;
    }
    // En frío: cada psql es una conexión nueva; `vueltasEnFrio` vueltas seguidas en cada una. Con dos copias, se alternan.
    const porOrden = new Map(BASES.map((b) => [b, Array.from({ length: vueltasEnFrio }, () => ({ ms: [], bloques: [] }))]));
    for (let k = 0; k < FRIO; k++) {
      for (const b of k % 2 ? [...BASES].reverse() : BASES) {
        const ps = planes(psql(b, "", { varias: [...sesion(uid, dueno), ...Array(vueltasEnFrio).fill(vuelta.map(EXPLAIN)).flat()] }));
        enVueltas(ps, vuelta.length).forEach((p, n) => {
          porOrden.get(b)[n].ms.push(p.ms);
          porOrden.get(b)[n].bloques.push(p.bloques);
        });
      }
    }
    // En caliente: una conexión; vueltas para calentar (pasan el umbral de 5 de los planes a medida) y las medidas. Con dos
    // copias, dos tandas por copia alternadas (A, B, B, A) y se juntan.
    const paraCalentar = vuelta.length > 1 ? 6 : 10;
    const medidas = Math.max(10, Math.ceil(CALIENTE / vuelta.length));
    const guion = [
      ...sesion(uid, dueno).map((x) => `${x};`),
      ...Array(paraCalentar).fill(vuelta.map((x) => `${x};`)).flat(),
      ...Array(medidas).fill(vuelta.map((x) => `${EXPLAIN(x)};`)).flat(),
    ].join("\n");
    const calientes = new Map(BASES.map((b) => [b, []]));
    for (const b of CONTRA ? [BASE, CONTRA, CONTRA, BASE] : [BASE]) calientes.get(b).push(...enVueltas(planes(psql(b, guion)), vuelta.length));

    const de = (b) => {
      const o = porOrden.get(b);
      const c = calientes.get(b);
      return {
        frio_ms: mediana(o[0].ms),
        frio_bloques: mediana(o[0].bloques),
        tibia_ms: media(o.slice(1).map((x) => mediana(x.ms))),
        tibia_bloques: media(o.slice(1).map((x) => mediana(x.bloques))),
        caliente_ms: mediana(c.map((p) => p.ms)),
        caliente_bloques: mediana(c.map((p) => p.bloques)),
        por_orden_ms: o.map((x) => mediana(x.ms)),
        por_orden_bloques: o.map((x) => mediana(x.bloques)),
      };
    };
    const fila = { llamada: nombre, cuenta, antes: de(BASE), despues: CONTRA ? de(CONTRA) : null };
    filas.push(fila);
    guardar();
    const corta = (m) => `frío ${ms(m.frio_ms)} ms (${entero(m.frio_bloques)} bl) · 2.ª–7.ª ${ms(m.tibia_ms)} ms · caliente ${ms(m.caliente_ms)} ms (${entero(m.caliente_bloques)} bl)`;
    process.stderr.write(`· ${nombre} · ${cuenta}: ${corta(fila.antes)}${fila.despues ? `\n    → ${corta(fila.despues)}` : ""}\n`);
  }
}

const CABECERAS = ["Llamada", "Cuenta", "1.ª de la conexión (ms)", "bloques", "2.ª a 7.ª (ms)", "bloques", "Caliente (ms)", "bloques"];
const par = (a, d, fmt) => (d === null ? fmt(a) : `${fmt(a)} → ${fmt(d)}`);
console.log(
  tabla(
    CABECERAS,
    filas.map(({ llamada, cuenta, antes: a, despues: d }) => [
      llamada,
      cuenta,
      par(a.frio_ms, d?.frio_ms ?? null, ms),
      par(a.frio_bloques, d?.frio_bloques ?? null, entero),
      par(a.tibia_ms, d?.tibia_ms ?? null, ms),
      par(a.tibia_bloques, d?.tibia_bloques ?? null, entero),
      par(a.caliente_ms, d?.caliente_ms ?? null, ms),
      par(a.caliente_bloques, d?.caliente_bloques ?? null, entero),
    ])
  )
);
console.log(
  `\n${FRIO} conexiones en frío por celda (${SEGUIDAS} llamadas seguidas en cada una), ${CALIENTE} llamadas en caliente. ` +
    (CONTRA ? `Antes: ${BASE} · después: ${CONTRA} (intercaladas).` : `Base: ${BASE}.`)
);

if (json) {
  guardar();
  console.log(`Cifras en ${json}`);
}
