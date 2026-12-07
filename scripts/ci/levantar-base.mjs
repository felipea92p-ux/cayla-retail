#!/usr/bin/env node
/**
 * Levanta la base local del CI (`supabase start`): la usan las tandas de Postgres, los caminos del dinero (`ci.yml`) y la
 * deriva diaria (`deriva-diaria.yml`).
 *
 * EL PROBLEMA. `supabase start` a veces falla por algo que no es del PR: Docker no puede publicar la base en el puerto 54422
 * del runner porque ya lo tiene otra conexión («failed to bind host port … address already in use», ver `.github/workflows/
 * ci.yml`). Pasó con la reserva de puertos puesta (5 tandas entre el 13-nov y el 7-dic de 2026, las cinco con el reintento
 * también caído), y nadie sabía QUIÉN lo tenía: sin eso, cualquier cura es una apuesta.
 *
 * QUÉ PROMETE. Corre `npx <cli> start -x <servicios>`. Si falla, baja lo que haya quedado (`stop --no-backup`), espera 15 s y
 * lo intenta UNA vez más. Sale con el código del último intento: un error de verdad (una migración, la semilla) falla igual en
 * el segundo. Lo que dice el CLI se ve tal cual y en el momento: el registro del CI guarda la hora de cada línea.
 * Cuando un intento cae porque el puerto estaba ocupado, deja en el registro quién lo tenía (cada conexión en ese puerto: su
 * estado, cuánto le falta para soltarlo y qué programa la abrió) y un aviso arriba de la corrida. Cuando la base queda
 * arriba, dice en qué puerto del runner quedó. Nada de eso cambia qué sale: solo se lee.
 *
 * QUÉ ASUME. Docker arriba, `sudo` sin contraseña (el runner de GitHub) y `supabase/config.toml` en la carpeta desde la que se
 * llama (la raíz del repo). El contenedor de la base se llama `supabase_db_cayla-retail` (el `project_id` de config.toml).
 *
 * USO
 *   node scripts/ci/levantar-base.mjs "$SUPABASE_CLI" "$SIN_SERVICIOS"
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** Segundos entre el primer intento y el segundo. */
export const PAUSA_S = 15;
const CONTENEDOR = "supabase_db_cayla-retail";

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

/** Levanta la base con UN reintento. Devuelve el código de salida del último intento (0 = la base quedó arriba). */
export async function levantar({ cli, sinServicios, correr: correrImpl = correr, dormir = dormirDeVerdad, leer = leerDelSistema, registrar = console.log }) {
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
  if (codigo === 0) {
    registrar(`La base quedó publicada en el runner en (docker port ${CONTENEDOR} 5432/tcp):`);
    await correrImpl("docker", ["port", CONTENEDOR, "5432/tcp"]);
  }
  return codigo;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cli, sinServicios] = process.argv.slice(2);
  if (!cli || !sinServicios) {
    console.error('uso: node scripts/ci/levantar-base.mjs "$SUPABASE_CLI" "$SIN_SERVICIOS"');
    process.exit(2);
  }
  process.exitCode = await levantar({ cli, sinServicios });
}
