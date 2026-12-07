#!/usr/bin/env node
/**
 * Levanta la base local del CI (`supabase start`): la usan las tandas de Postgres, los caminos del dinero (`ci.yml`) y la
 * deriva diaria (`deriva-diaria.yml`).
 *
 * EL PROBLEMA. `supabase start` caía por algo que no era del PR: Docker no podía publicar la base en el puerto 54422 del runner
 * porque ya lo tenía otra conexión («failed to bind host port … address already in use»). El 54422 cae en el rango que Linux
 * presta a las conexiones salientes; la reserva de puertos no alcanzó (5 tandas cayeron con ella entre el 13-nov y el 7-dic de
 * 2026, las cinco con el reintento también caído). Desde el 2026-12-07 el CI publica la base fuera de ese rango
 * (`SUPABASE_DB_PORT`, y `SUPABASE_API_PORT` en los caminos del dinero, ver `.github/workflows/ci.yml`).
 *
 * QUÉ PROMETE. Corre `npx <cli> start -x <servicios>`. Si falla, baja lo que haya quedado (`stop --no-backup`), espera 15 s y
 * lo intenta UNA vez más. Sale con el código del último intento: un error de verdad (una migración, la semilla) falla igual en
 * el segundo. Lo que dice el CLI se ve tal cual y en el momento: el registro del CI guarda la hora de cada línea.
 * Cuando un intento cae porque un puerto estaba ocupado, deja en el registro quién lo tenía (cada conexión en ese puerto: su
 * estado, cuánto le falta para soltarlo y qué programa la abrió) y un aviso arriba de la corrida.
 * Con la base arriba, comprueba que quedó en el puerto que pide `SUPABASE_DB_PORT` (y la API en el de `SUPABASE_API_PORT`, si
 * se pide): si el CLI dejara de tomar esas variables, el choque volvería en silencio, así que sale en rojo y lo dice. Si el
 * puerto pedido cae dentro del rango que Linux presta en ESE runner, avisa (no falla).
 *
 * QUÉ ASUME. Docker arriba, `sudo` sin contraseña (el runner de GitHub) y `supabase/config.toml` en la carpeta desde la que se
 * llama (la raíz del repo). Los contenedores se llaman `supabase_<servicio>_cayla-retail` (el `project_id` de config.toml).
 *
 * USO
 *   node scripts/ci/levantar-base.mjs "$SUPABASE_CLI" "$SIN_SERVICIOS"
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Segundos entre el primer intento y el segundo. */
export const PAUSA_S = 15;

/**
 * Lo que el CI publica en el runner, con la variable que fija su puerto (el CLI la toma antes que `supabase/config.toml`):
 * la base siempre; la API (Kong) solo donde corre, en los caminos del dinero.
 */
export const PUBLICADOS = [
  { variable: "SUPABASE_DB_PORT", nombre: "La base", contenedor: "supabase_db_cayla-retail", interno: "5432/tcp" },
  { variable: "SUPABASE_API_PORT", nombre: "La API", contenedor: "supabase_kong_cayla-retail", interno: "8000/tcp" },
];

/** Corre un programa con su salida a la vista y en el momento; devuelve su código y lo que escribió (para leer el error). */
function correr(programa, argumentos) {
  return new Promise((resolve) => {
    const hijo = spawn(programa, argumentos, { stdio: ["ignore", "pipe", "pipe"] });
    let texto = "";
    hijo.stdout.on("data", (trozo) => {
      process.stdout.write(trozo);
      texto += trozo;
    });
    hijo.stderr.on("data", (trozo) => {
      process.stderr.write(trozo);
      texto += trozo;
    });
    hijo.on("error", (e) => resolve({ codigo: 127, texto: String(e) }));
    hijo.on("close", (codigo) => resolve({ codigo: codigo ?? 1, texto }));
  });
}

const dormirDeVerdad = (s) => new Promise((resolve) => setTimeout(resolve, s * 1000));

function leerDelSistema(ruta) {
  try {
    return readFileSync(ruta, "utf8").trim().replace(/\s+/g, "–");
  } catch {
    // relleno-a-proposito: fuera de Linux (una Mac) no hay /proc; el diagnóstico lo dice en vez de caerse.
    return "no se pudo leer";
  }
}

/**
 * El puerto del runner que Docker no pudo tomar, leído del error de `supabase start`; null si el error es otro. Entiende el
 * mensaje de Docker 28+ («failed to bind host port 0.0.0.0:54422/tcp») y el de antes («… for 0.0.0.0:54422:172.18.0.2:5432/tcp»).
 */
export function puertoDelChoque(texto) {
  const m = texto.match(
    /failed to bind host port (?:for )?(?:\d{1,3}(?:\.\d{1,3}){3}|\[[0-9a-fA-F:.]*\]):(\d+)(?::[^\s/]*)?\/tcp: address already in use/,
  );
  return m ? Number(m[1]) : null;
}

/**
 * Deja en el registro quién tenía el puerto: el rango que Linux reparte a las conexiones salientes, lo reservado y cada
 * conexión que lo usa (`ss`: estado, temporizador —`timewait` dice cuánto le falta para soltarlo— y programa). Solo lee.
 */
export async function quienTieneElPuerto(puerto, { correr: correrImpl = correr, leer = leerDelSistema, registrar = console.log } = {}) {
  registrar(
    `::warning title=Puerto ${puerto} del runner ocupado::Docker no pudo publicar la base en el puerto ${puerto} (address already in use). Quién lo tenía está en el registro de este paso.`,
  );
  registrar(`Puerto ${puerto} ocupado al levantar la base. Rango de puertos salientes de Linux (ip_local_port_range): ${leer("/proc/sys/net/ipv4/ip_local_port_range")}; reservados (ip_local_reserved_ports): ${leer("/proc/sys/net/ipv4/ip_local_reserved_ports") || "ninguno"}.`);
  registrar(`Conexiones en el puerto ${puerto} ahora (sudo ss -tanpoe):`);
  const r = await correrImpl("sudo", ["ss", "-tanpoe", `sport = :${puerto}`]);
  if (r.codigo !== 0) registrar(`(ss no pudo responder: código ${r.codigo})`);
  else if (r.texto.trim().split("\n").length < 2) registrar("(ninguna: ya lo soltaron)");
}

/** «32768–60999» (lo que da `leer`) → [32768, 60999]; null si no se pudo leer. */
function rango(texto) {
  const m = texto.match(/^(\d+)\D+(\d+)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/**
 * Con la base arriba: ¿quedó cada cosa en el puerto que pidió su variable? 0 si sí (o si no se pidió ninguno: solo muestra
 * dónde quedó la base), 1 si alguna quedó en otro puerto o no se pudo saber.
 */
export async function comprobarPuertos({ correr: correrImpl = correr, leer = leerDelSistema, registrar = console.log, entorno = process.env } = {}) {
  const saliente = rango(leer("/proc/sys/net/ipv4/ip_local_port_range"));
  let codigo = 0;
  for (const { variable, nombre, contenedor, interno } of PUBLICADOS) {
    const pedido = entorno[variable] ? Number(entorno[variable]) : null;
    if (pedido === null && variable !== "SUPABASE_DB_PORT") continue;
    registrar(`${nombre} quedó publicada en el runner en (docker port ${contenedor} ${interno}):`);
    const r = await correrImpl("docker", ["port", contenedor, interno]);
    if (pedido === null) continue;
    // Una línea por familia de direcciones (0.0.0.0 y [::]): el mismo puerto dos veces.
    const publicados = [...new Set([...r.texto.matchAll(/:(\d+)\s*$/gm)].map((m) => Number(m[1])))];
    if (r.codigo !== 0 || publicados.length === 0 || publicados.some((p) => p !== pedido)) {
      registrar(
        `::error title=${nombre} no quedó en el puerto ${pedido}::${variable}=${pedido}, pero Docker la publicó en «${publicados.join(", ") || "ninguno"}». Si el CLI de Supabase dejó de tomar esa variable, el choque de puertos de las tandas vuelve sin avisar: revisa la versión del CLI (SUPABASE_CLI en ci.yml) antes de seguir.`,
      );
      codigo = 1;
    } else if (saliente && pedido >= saliente[0] && pedido <= saliente[1]) {
      registrar(
        `::warning title=${variable} dentro de los puertos que Linux presta::El ${pedido} cae en el rango de este runner (${saliente.join("–")}): una conexión saliente puede volver a tomarlo. Elige uno por debajo de ${saliente[0]}.`,
      );
    } else if (saliente) {
      registrar(`${nombre} quedó en el ${pedido}, fuera de los puertos que Linux presta en este runner (${saliente.join("–")}).`);
    } else {
      registrar(`${nombre} quedó en el ${pedido} (no se pudo leer qué puertos presta Linux en esta máquina).`);
    }
  }
  return codigo;
}

/** Levanta la base con UN reintento. Devuelve el código de salida del último intento (0 = la base quedó arriba). */
export async function levantar({
  cli,
  sinServicios,
  correr: correrImpl = correr,
  dormir = dormirDeVerdad,
  leer = leerDelSistema,
  registrar = console.log,
  entorno = process.env,
}) {
  const iniciar = async () => {
    const r = await correrImpl("npx", [cli, "start", "-x", sinServicios]);
    const puerto = r.codigo === 0 ? null : puertoDelChoque(r.texto);
    if (puerto !== null) await quienTieneElPuerto(puerto, { correr: correrImpl, leer, registrar });
    return r.codigo;
  };
  let codigo = await iniciar();
  if (codigo !== 0) {
    await correrImpl("npx", [cli, "stop", "--no-backup"]);
    await dormir(PAUSA_S);
    codigo = await iniciar();
  }
  if (codigo !== 0) return codigo;
  return comprobarPuertos({ correr: correrImpl, leer, registrar, entorno });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cli, sinServicios] = process.argv.slice(2);
  if (!cli || !sinServicios) {
    console.error('uso: node scripts/ci/levantar-base.mjs "$SUPABASE_CLI" "$SIN_SERVICIOS"');
    process.exit(2);
  }
  process.exitCode = await levantar({ cli, sinServicios });
}
