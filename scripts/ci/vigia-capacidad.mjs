#!/usr/bin/env node
/**
 * ¿Le alcanza a la base? — el vigía de capacidad (`.github/workflows/vigia-capacidad.yml`, ADR-0727).
 *
 * EL PROBLEMA. El 2026-11-30 el panel de Supabase pintó «Memory commitment: PROBLEMATIC» (3,48 GB de 4,77) y no había forma de saber si era
 * grave sin abrir la base a mano. Medido ese día: ese gráfico suma memoria PROMETIDA a los procesos (`Committed_AS`), no usada; la usada era
 * ~1,3 GB de 4 GB y quedaban 2,7 GB libres (`MemAvailable`), sin un solo «out of memory» en 24 h. Supabase la documenta como aviso adelantado
 * de un «out of memory» cuando cruza su tope; pero esa misma tarde estuvo en 105 % de su tope con 60 % de la memoria libre y ningún error:
 * en esta máquina el núcleo no hace cumplir ese tope, y una alarma ahí sonaría todas las tardes. Por eso se muestra y no avisa: lo que de
 * verdad se acaba lo dice la memoria libre.
 *
 * QUÉ PROMETE. Cada 15 minutos lee la lista de métricas de Supabase (la «Metrics API», formato Prometheus) y mira cinco cifras, todas como
 * proporción para que sigan sirviendo si la máquina crece:
 *   · memoria libre de verdad  (`node_memory_MemAvailable_bytes` / `MemTotal`)          — alarma bajo 15 %, calma desde 20 %
 *   · memoria comprometida     (`node_memory_Committed_AS_bytes` / `CommitLimit`)       — solo informa (la tendencia queda en cada corrida)
 *   · carga de la CPU          (`node_load15` / núcleos, el promedio de 15 min)        — alarma desde 100 %, calma hasta 80 %
 *   · conexiones               (`pg_stat_database_num_backends` / el tope de la máquina) — alarma desde 80 %, calma hasta 70 %
 *   · disco libre              (`node_filesystem_avail_bytes` / `size` de `/data`)    — alarma bajo 10 %, calma desde 15 %
 * La lista no trae el tope de conexiones: sale de `pg_settings_max_connections` si algún día viene y, si no, del tamaño de la máquina con la
 * tabla de Supabase (`TOPE_POR_MEMORIA`; medido: Micro 60, Small 90, Medium 120). El disco avisa recién bajo 10 % libre porque Supabase lo
 * agranda solo al llegar a 90 % usado: si sigue bajo 10 %, es que no lo agrandó.
 * Si alguna cruza su alarma abre UN aviso «Base al límite (vigía de capacidad)» con qué cruzó, cuánto y qué mirar, y deja la corrida en rojo
 * (GitHub avisa). Mientras siga abierto no repite ni el aviso ni el rojo. Lo cierra solo cuando TODAS vuelven a su zona de calma: el hueco entre
 * alarma y calma evita que una cifra que baila en el borde abra y cierre avisos cada 15 minutos.
 *
 * QUÉ NO PROMETE. Si la base responde: eso es del vigía de salud (ADR-0450, cada 5 min). Si la lista de métricas no contesta, este vigía lo
 * anota y no avisa (el de salud ya mira la caída). La CPU es la carga de 15 minutos de Linux: cuenta lo que espera CPU y lo que espera disco,
 * así que es una aproximación, no el «% de CPU» exacto del panel. GitHub puede atrasar un trabajo programado unos minutos.
 *
 * QUÉ ASUME. La variable `SUPABASE_REF` (la referencia del proyecto, la misma que va en la dirección pública de la base) y el secreto
 * `SUPABASE_LLAVE_METRICAS` (una llave secreta `sb_secret_…` creada solo para esto). Sin alguna de las dos no puede medir: abre el aviso
 * `TITULO_SIN_LLAVE` y deja la corrida en rojo una vez (act. 2026-12-29: antes terminaba en verde y nadie supo que estaba apagado). El repo es
 * público: el aviso y el registro llevan solo proporciones, tamaños y frases fijas; nunca la dirección, la llave ni lo que la lista diga
 * fuera de las cifras que se leen aquí.
 *
 * USO
 *   node scripts/ci/vigia-capacidad.mjs                → lo que corre el workflow (lee SUPABASE_REF, SUPABASE_LLAVE_METRICAS, GH_TOKEN…)
 *   node scripts/ci/vigia-capacidad.mjs --ensayo       → mide y dice qué haría: no abre, comenta ni cierra ningún aviso
 *   node scripts/ci/vigia-capacidad.mjs --solo-medir   → mide y muestra las cifras, sin tocar GitHub (para probarlo desde tu Mac)
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { clienteGitHub } from "./vigia-vercel.mjs";

export const TITULO_AVISO = "Base al límite (vigía de capacidad)";
export const TITULO_SIN_LLAVE = "Vigía de capacidad sin llave";
const ADR = "ADR-0727";

/**
 * Los umbrales, en proporción (0,15 = 15 %). `sentido: "bajo"` = el riesgo es quedarse sin (memoria, disco); `"alto"` = pasarse (CPU,
 * conexiones). Entre `alarma` y `calma` está la zona «atento»: no abre aviso ni deja cerrar el que hay.
 */
export const UMBRALES = {
  memoria: { sentido: "bajo", alarma: 0.15, calma: 0.2, nombre: "Memoria libre" },
  // Solo informa: el 2026-11-30 pasó de 94 % a 105 % de su tope en una hora, con 60 % de la memoria libre y ningún error (ver arriba).
  // Si algún día se quiere que avise, primero hay que juntar su historia en los resúmenes de las corridas y elegir el umbral mirándola.
  comprometida: { sentido: "alto", soloInforma: true, nombre: "Memoria comprometida" },
  cpu: { sentido: "alto", alarma: 1.0, calma: 0.8, nombre: "Carga de la CPU (15 min)" },
  conexiones: { sentido: "alto", alarma: 0.8, calma: 0.7, nombre: "Conexiones en uso" },
  disco: { sentido: "bajo", alarma: 0.1, calma: 0.15, nombre: "Disco libre" },
};

/**
 * El tope de conexiones de Postgres según la RAM de la máquina (tabla de Supabase, «Compute and Disk»), por si la lista no trae
 * `pg_settings_max_connections` (el 2026-11-30 no lo traía). `[GiB hasta, tope]`, de menor a mayor. Medidos en producción: Micro 60
 * (ADR-0408), Small 90 (ADR-0450), Medium 120 (2026-11-30).
 */
export const TOPE_POR_MEMORIA = [
  [1.5, 60],
  [3, 90],
  [6, 120],
  [12, 160],
  [24, 240],
  [48, 380],
  [96, 480],
  [160, 490],
  [Infinity, 500],
];

/** El tope de conexiones que corresponde a `memTotalBytes`, o `null` si no hay dato. */
export function topePorMemoria(memTotalBytes) {
  if (!memTotalBytes) return null;
  const gib = memTotalBytes / 1024 ** 3;
  return TOPE_POR_MEMORIA.find(([hasta]) => gib <= hasta)[1];
}

// ---------------------------------------------------------------- Leer la lista de métricas

/**
 * Lee el texto de Prometheus: una línea por serie, `nombre{etiqueta="valor",…} número`. Ignora comentarios y lo que no entienda.
 * Devuelve `[{ nombre, etiquetas, valor }]`.
 */
export function leerPrometheus(texto) {
  const series = [];
  for (const linea of texto.split("\n")) {
    if (!linea || linea.startsWith("#")) continue;
    const m = linea.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})?\s+(\S+)/);
    if (!m) continue;
    const valor = Number(m[3]);
    if (!Number.isFinite(valor)) continue;
    const etiquetas = {};
    for (const e of (m[2] ?? "").matchAll(/([a-zA-Z_][a-zA-Z0-9_]*)="((?:[^"\\]|\\.)*)"/g)) etiquetas[e[1]] = e[2];
    series.push({ nombre: m[1], etiquetas, valor });
  }
  return series;
}

/**
 * Las series de la base: las de la máquina (`service_type="db"`), las de Postgres (`"postgresql"`, donde vienen las conexiones) y las que no
 * dicen de qué servicio son (por si Supabase deja de ponerlo). Las de Auth (`"gotrue"`) y demás servicios no se mezclan.
 */
const deLaBase = (s) => s.etiquetas.service_type === undefined || s.etiquetas.service_type === "db" || s.etiquetas.service_type === "postgresql";

/** El valor de una serie de la base, o `null` si no está. */
function uno(series, nombre, filtro = () => true) {
  return series.find((s) => s.nombre === nombre && deLaBase(s) && filtro(s))?.valor ?? null;
}

/** El volumen donde vive la base: `/data` si existe; si no, `/`. */
function volumenDeDatos(series) {
  const montajes = new Set(series.filter((s) => s.nombre === "node_filesystem_size_bytes" && deLaBase(s)).map((s) => s.etiquetas.mountpoint));
  return montajes.has("/data") ? "/data" : montajes.has("/") ? "/" : null;
}

/**
 * Las cuatro cifras, sin red. Cada una: `{ clave, proporcion, detalle }`, con `proporcion: null` si la lista no trae lo necesario
 * (y `detalle` dice qué faltó, para ajustarlo). `detalle` lleva tamaños y cuentas, nada más.
 */
export function medir(series) {
  const gb = (b) => `${(b / 1024 ** 3).toFixed(1).replace(".", ",")} GB`;
  const lecturas = [];

  const total = uno(series, "node_memory_MemTotal_bytes");
  const libre = uno(series, "node_memory_MemAvailable_bytes");
  lecturas.push(
    total && libre !== null
      ? { clave: "memoria", proporcion: libre / total, detalle: `${gb(libre)} libres de ${gb(total)}` }
      : { clave: "memoria", proporcion: null, detalle: "faltan node_memory_MemTotal_bytes o node_memory_MemAvailable_bytes" },
  );

  const prometida = uno(series, "node_memory_Committed_AS_bytes");
  const topePrometida = uno(series, "node_memory_CommitLimit_bytes");
  lecturas.push(
    topePrometida && prometida !== null
      ? { clave: "comprometida", proporcion: prometida / topePrometida, detalle: `${gb(prometida)} prometidos de un tope de ${gb(topePrometida)}` }
      : { clave: "comprometida", proporcion: null, detalle: "faltan node_memory_Committed_AS_bytes o node_memory_CommitLimit_bytes" },
  );

  const nucleos = new Set(series.filter((s) => s.nombre === "node_cpu_seconds_total" && deLaBase(s) && s.etiquetas.mode === "idle").map((s) => s.etiquetas.cpu)).size;
  const carga15 = uno(series, "node_load15");
  lecturas.push(
    nucleos > 0 && carga15 !== null
      ? { clave: "cpu", proporcion: carga15 / nucleos, detalle: `carga ${carga15.toFixed(2).replace(".", ",")} con ${nucleos} núcleo${nucleos === 1 ? "" : "s"}` }
      : { clave: "cpu", proporcion: null, detalle: "faltan node_load15 o node_cpu_seconds_total" },
  );

  // `pg_stat_database_num_backends` viene como UNA serie con el total (así el 2026-11-30); el nombre del exportador estándar,
  // `pg_stat_database_numbackends`, viene una por base y se suma.
  const total1 = uno(series, "pg_stat_database_num_backends");
  const porBase = series.filter((s) => s.nombre === "pg_stat_database_numbackends" && deLaBase(s));
  const usadas = total1 ?? (porBase.length > 0 ? porBase.reduce((a, s) => a + s.valor, 0) : null);
  const topeDicho = uno(series, "pg_settings_max_connections");
  const tope = topeDicho ?? topePorMemoria(total);
  const deDonde = topeDicho ? "" : ` (el tope de una máquina de ${gb(total)})`;
  lecturas.push(
    tope && usadas !== null
      ? { clave: "conexiones", proporcion: usadas / tope, detalle: `${usadas} de ${tope}${deDonde}` }
      : { clave: "conexiones", proporcion: null, detalle: "faltan pg_stat_database_num_backends o el tope (pg_settings_max_connections o la RAM)" },
  );

  const volumen = volumenDeDatos(series);
  const tamano = volumen && uno(series, "node_filesystem_size_bytes", (s) => s.etiquetas.mountpoint === volumen);
  const queda = volumen && uno(series, "node_filesystem_avail_bytes", (s) => s.etiquetas.mountpoint === volumen);
  lecturas.push(
    tamano && queda !== null
      ? { clave: "disco", proporcion: queda / tamano, detalle: `${gb(queda)} libres de ${gb(tamano)}` }
      : { clave: "disco", proporcion: null, detalle: "faltan node_filesystem_size_bytes o node_filesystem_avail_bytes del volumen de datos" },
  );

  return lecturas.map((l) => ({ ...l, estado: estadoDe(l) }));
}

/** «alarma», «atento», «bien», «informa» (una cifra que se muestra y nunca avisa) o «sin_dato», según los umbrales de su clave. */
export function estadoDe({ clave, proporcion }) {
  if (proporcion === null) return "sin_dato";
  const u = UMBRALES[clave];
  if (u.soloInforma) return "informa";
  if (u.sentido === "bajo") return proporcion < u.alarma ? "alarma" : proporcion < u.calma ? "atento" : "bien";
  return proporcion >= u.alarma ? "alarma" : proporcion > u.calma ? "atento" : "bien";
}

/**
 * Lee la lista UNA vez. `{ ok: true, texto }`, o `{ ok: false, motivo }` con motivo «llave_rechazada» (401/403: la llave no sirve, hay que
 * cambiarla) o «sin_respuesta» (la red, un 5xx o la espera agotada).
 */
export async function pedirMetricas({ ref, llave, fetchImpl = fetch, topeMs = 20_000 }) {
  let r;
  try {
    r = await fetchImpl(`https://${ref}.supabase.co/customer/v1/privileged/metrics`, {
      headers: { authorization: `Basic ${Buffer.from(`service_role:${llave}`).toString("base64")}` },
      signal: AbortSignal.timeout(topeMs),
    });
  } catch {
    return { ok: false, motivo: "sin_respuesta" };
  }
  if (r.status === 401 || r.status === 403) return { ok: false, motivo: "llave_rechazada" };
  if (r.status !== 200) return { ok: false, motivo: "sin_respuesta" };
  return { ok: true, texto: await r.text() };
}

/** Hasta `intentos` veces, con `pausaS` entre una y otra; una llave rechazada no se reintenta. */
export async function pedirConReintentos(opciones, { intentos = 3, pausaS = 20, dormir = (s) => new Promise((r) => setTimeout(r, s * 1000)) } = {}) {
  let ultimo = { ok: false, motivo: "sin_respuesta" };
  for (let i = 1; i <= intentos; i++) {
    ultimo = await pedirMetricas(opciones);
    if (ultimo.ok || ultimo.motivo === "llave_rechazada") return ultimo;
    if (i < intentos) await dormir(pausaS);
  }
  return ultimo;
}

// ---------------------------------------------------------------- Decidir

/**
 * La decisión, sin red. `lecturas`: lo que devuelve `medir`. `avisoAbierto`: el número del aviso si ya hay uno.
 * `{ accion: "nada" | "abrir" | "seguir" | "cerrar", alarmas }`. Solo «abrir» deja la corrida en rojo. Una cifra sin dato o que solo informa
 * no abre ni impide cerrar: si falta, se arregla el vigía, no se asusta a nadie.
 */
export function decidir({ lecturas, avisoAbierto }) {
  const alarmas = lecturas.filter((l) => l.estado === "alarma");
  if (!avisoAbierto) return { accion: alarmas.length > 0 ? "abrir" : "nada", alarmas };
  const todasEnCalma = lecturas.every((l) => l.estado === "bien" || l.estado === "sin_dato" || l.estado === "informa");
  return { accion: todasEnCalma ? "cerrar" : "seguir", alarmas };
}

// ---------------------------------------------------------------- Los textos (públicos: el repo lo es)

const pct = (p) => `${Math.round(p * 100)} %`;
const horaLima = (ms) =>
  new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));

/** Una línea por cifra, para el registro y el aviso. */
export function lineaDe(l) {
  const u = UMBRALES[l.clave];
  if (l.proporcion === null) return `${u.nombre}: sin dato (${l.detalle})`;
  if (l.estado === "informa") return `${u.nombre}: ${pct(l.proporcion)} — ${l.detalle} (solo informa: aquí pasa del 100 % sin fallar; lo que se acaba lo dice la memoria libre)`;
  const marca = { alarma: "ALARMA", atento: "atento", bien: "bien" }[l.estado];
  const limite = u.sentido === "bajo" ? `alarma bajo ${pct(u.alarma)}` : `alarma desde ${pct(u.alarma)}`;
  return `${u.nombre}: ${pct(l.proporcion)} — ${l.detalle} (${marca}; ${limite})`;
}

/** Qué mirar, por cifra en alarma. Frases fijas. */
export const QUE_MIRAR = {
  memoria:
    "**Memoria libre:** Supabase ▸ Reports ▸ Database ▸ «Memory usage» y «Database connections»: casi siempre es una ola de conexiones o varias consultas grandes a la vez. Si vuelve a pasar en horario de tienda, es hora de bajar las conexiones (Database ▸ Settings ▸ Pool size) o subir la máquina (Settings ▸ Compute and Disk). No reinicies en horario de venta.",
  cpu: "**CPU:** Supabase ▸ Reports ▸ Query performance, ordenado por tiempo total: la de arriba es la que más come. Si coincide con una migración recién pegada, espera 15 minutos: la recarga pasa sola.",
  conexiones:
    "**Conexiones:** algo dejó conexiones abiertas o pide más de las que hay. Pregúntale a la base qué usuario las tiene (`select usename, application_name, count(*) from pg_stat_activity group by 1, 2 order by 3 desc`).",
  disco:
    "**Disco:** Supabase agranda el disco solo al llegar a 90 % usado, y como mucho una vez cada 6 horas: si sigue bajo 10 % libre, no alcanzó. Mira Settings ▸ Compute and Disk y qué tabla creció (Database ▸ Tables, por tamaño).",
};

/** El texto del aviso. `tipo`: "abrir" | "cerrar". */
export function textoAviso({ tipo, lecturas, alarmas = [], ahora }) {
  const cuando = `**${horaLima(ahora)}** (Lima)`;
  if (tipo === "cerrar") {
    return [`${cuando} — Todas las cifras volvieron a su zona de calma. Cierro este aviso. ${ADR}.`, "", ...lecturas.map((l) => `- ${lineaDe(l)}`)].join("\n");
  }
  return [
    `${cuando} — La base de producción cruzó ${alarmas.length === 1 ? "un límite" : `${alarmas.length} límites`}:`,
    "",
    ...lecturas.map((l) => `- ${lineaDe(l)}`),
    "",
    "**Qué mirar:**",
    ...alarmas.map((l) => `- ${QUE_MIRAR[l.clave]}`),
    "",
    `Este aviso no se repite mientras siga abierto y se cierra solo cuando todo vuelve a su zona de calma. ${ADR}.`,
  ].join("\n");
}

export function textoSinLlave({ tipo, motivo = "llave_rechazada", ahora }) {
  const cuando = `**${horaLima(ahora)}** (Lima)`;
  if (tipo === "cerrar") return `${cuando} — La llave de métricas vuelve a funcionar. Cierro este aviso. ${ADR}.`;
  return [
    motivo === "sin_configurar"
      ? `${cuando} — El vigía de capacidad está apagado: falta la variable \`SUPABASE_REF\` o el secreto \`SUPABASE_LLAVE_METRICAS\`. Nadie está mirando si a la base le alcanza.`
      : `${cuando} — Supabase rechazó la llave de la lista de métricas (401/403): el vigía de capacidad no puede medir la base.`,
    "",
    "Crea una llave secreta nueva en Supabase ▸ Project Settings ▸ API Keys ▸ Secret keys (nómbrala `metricas`) y pégala en GitHub ▸ Settings ▸ Secrets and variables ▸ Actions ▸ `SUPABASE_LLAVE_METRICAS`.",
    "",
    `Este aviso se cierra solo cuando la llave vuelve a funcionar. ${ADR}.`,
  ].join("\n");
}

// ---------------------------------------------------------------- Correr

export async function vigilar({ pedir, github, ahora = () => Date.now(), ensayo = false, registrar = () => {} }) {
  const respuesta = await pedir();
  const avisoLlave = await github.avisoAbierto(TITULO_SIN_LLAVE);

  if (!respuesta.ok) {
    if (respuesta.motivo === "llave_rechazada" || respuesta.motivo === "sin_configurar") {
      const { motivo } = respuesta;
      registrar(`${motivo === "sin_configurar" ? "falta SUPABASE_REF o SUPABASE_LLAVE_METRICAS" : "la llave fue rechazada"}${avisoLlave ? " (el aviso ya está abierto)" : ""}`);
      if (!avisoLlave && !ensayo) await github.crearAviso(TITULO_SIN_LLAVE, textoSinLlave({ tipo: "abrir", motivo, ahora: ahora() }));
      return { codigo: avisoLlave ? 0 : 1, decision: { accion: avisoLlave ? "seguir" : "abrir_llave" } };
    }
    // Sin respuesta: lo cubre el vigía de salud. Se anota y no se avisa.
    registrar("la lista de métricas no contestó (3 intentos): no se mide esta vez");
    return { codigo: 0, decision: { accion: "sin_medir" } };
  }

  if (avisoLlave && !ensayo) {
    await github.comentar(avisoLlave, textoSinLlave({ tipo: "cerrar", ahora: ahora() }));
    await github.cerrar(avisoLlave);
  }

  const lecturas = medir(leerPrometheus(respuesta.texto));
  for (const l of lecturas) registrar(lineaDe(l));
  const avisoAbierto = await github.avisoAbierto(TITULO_AVISO);
  const decision = decidir({ lecturas, avisoAbierto });
  registrar(`decisión: ${decision.accion}${ensayo ? " (ensayo: no escribe nada)" : ""}`);
  if (!ensayo) {
    if (decision.accion === "abrir") await github.crearAviso(TITULO_AVISO, textoAviso({ tipo: "abrir", lecturas, alarmas: decision.alarmas, ahora: ahora() }));
    if (decision.accion === "cerrar") {
      await github.comentar(avisoAbierto, textoAviso({ tipo: "cerrar", lecturas, ahora: ahora() }));
      await github.cerrar(avisoAbierto);
    }
  }
  return { codigo: decision.accion === "abrir" ? 1 : 0, decision, lecturas };
}

/** Un GitHub que no escribe ni lee nada: para `--solo-medir` (desde tu Mac, sin token). */
const githubMudo = { avisoAbierto: async () => null, crearAviso: async () => {}, comentar: async () => {}, cerrar: async () => {} };

async function main() {
  const soloMedir = process.argv.includes("--solo-medir");
  const ensayo = soloMedir || process.argv.includes("--ensayo") || process.env.ENSAYO === "true";
  const ref = process.env.SUPABASE_REF?.trim();
  const llave = process.env.SUPABASE_LLAVE_METRICAS?.trim();
  const sinConfigurar = !ref || !llave;
  if (sinConfigurar) {
    console.log("::error::El vigía de capacidad está apagado: falta la variable SUPABASE_REF o el secreto SUPABASE_LLAVE_METRICAS (Settings ▸ Secrets and variables ▸ Actions).");
    if (soloMedir) process.exit(1);
  }
  let github = githubMudo;
  if (!soloMedir) {
    const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN;
    if (!token) {
      console.error("Falta GH_TOKEN (en el workflow es el token del job). Para medir sin GitHub: --solo-medir.");
      process.exit(1);
    }
    github = clienteGitHub({ api: process.env.GITHUB_API_URL ?? "https://api.github.com", repo: process.env.GITHUB_REPOSITORY ?? "felipea92p-ux/cayla-retail", token });
  }
  const lineas = [];
  const { codigo, decision } = await vigilar({
    pedir: () => (sinConfigurar ? { ok: false, motivo: "sin_configurar" } : pedirConReintentos({ ref, llave })),
    github,
    ensayo,
    registrar: (l) => (console.log(l), lineas.push(`- ${l}`)),
  });
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${[`### Vigía de capacidad — ${decision.accion}`, ...lineas].join("\n")}\n`);
  if (decision.accion === "seguir") console.log("::warning::La base sigue al límite; el aviso ya está abierto (no se repite).");
  process.exit(codigo);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`El vigía de capacidad no pudo correr: ${e.message}`);
    process.exit(1);
  });
}
