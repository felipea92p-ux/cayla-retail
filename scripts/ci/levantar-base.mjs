#!/usr/bin/env node
/**
 * Levanta la base local del CI (`supabase start`): la usan las tandas de Postgres, los caminos del dinero (`ci.yml`) y la
 * deriva diaria (`deriva-diaria.yml`).
 *
 * EL PROBLEMA. `supabase start` a veces falla por algo que no es del PR (el puerto de la base ocupado en el runner: «failed to
 * bind host port … address already in use», ver `.github/workflows/ci.yml`). Los cuatro lugares que levantan la base lo
 * reintentaban con la misma línea copiada; arreglar o mirar mejor ese reintento obligaba a tocar las cuatro copias.
 *
 * QUÉ PROMETE. Corre `npx <cli> start -x <servicios>`. Si falla, baja lo que haya quedado (`stop --no-backup`), espera 15 s y
 * lo intenta UNA vez más. Sale con el código del último intento: un error de verdad (una migración, la semilla) falla igual en
 * el segundo. Lo que dice el CLI se ve tal cual y en el momento: el registro del CI guarda la hora de cada línea.
 *
 * QUÉ ASUME. Docker arriba y `supabase/config.toml` en la carpeta desde la que se llama (la raíz del repo).
 *
 * USO
 *   node scripts/ci/levantar-base.mjs "$SUPABASE_CLI" "$SIN_SERVICIOS"
 */
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

/** Segundos entre el primer intento y el segundo. */
export const PAUSA_S = 15;

/** Corre un programa con su salida a la vista; devuelve su código de salida. */
function correr(programa, argumentos) {
  return new Promise((resolve) => {
    const hijo = spawn(programa, argumentos, { stdio: ["ignore", "inherit", "inherit"] });
    hijo.on("error", () => resolve(127));
    hijo.on("close", (codigo) => resolve(codigo ?? 1));
  });
}

const dormirDeVerdad = (s) => new Promise((resolve) => setTimeout(resolve, s * 1000));

/** Levanta la base con UN reintento. Devuelve el código de salida del último intento (0 = la base quedó arriba). */
export async function levantar({ cli, sinServicios, correr: correrImpl = correr, dormir = dormirDeVerdad }) {
  const iniciar = () => correrImpl("npx", [cli, "start", "-x", sinServicios]);
  if ((await iniciar()) === 0) return 0;
  await correrImpl("npx", [cli, "stop", "--no-backup"]);
  await dormir(PAUSA_S);
  return iniciar();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cli, sinServicios] = process.argv.slice(2);
  if (!cli || !sinServicios) {
    console.error('uso: node scripts/ci/levantar-base.mjs "$SUPABASE_CLI" "$SIN_SERVICIOS"');
    process.exit(2);
  }
  process.exitCode = await levantar({ cli, sinServicios });
}
