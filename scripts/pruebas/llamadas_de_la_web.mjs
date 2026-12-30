#!/usr/bin/env node
/**
 * Lo que el ERP le pide a la base existe en la base, contra el Postgres LOCAL.
 *
 * POR QUÉ EXISTE. Una pantalla que llama a una función que no está, o con un parámetro que no acepta, compila igual: `tsc` compara con
 * `packages/database/src/types.ts`, que se escribe a mano y no conoce 306 de las 686 funciones que usa la web (auditoría del 2026-12-29). Le pasó
 * a `registrar_gasto`, a `recibir_lote` y a `registrar_produccion`: el error salió con el cliente esperando. `pnpm datos:comparar` ya sabía verlo,
 * pero contra una foto de producción y solo si alguien se acordaba de correrlo.
 *
 * QUÉ PROMETE. Corre ese mismo comparador contra las funciones de ESTA base (en el CI, `main` más las migraciones del PR). Sale roja si una
 * llamada no tiene su función, si manda un parámetro que no existe o si una función quedó con dos firmas.
 *
 * LO QUE NO VE. Los parámetros que se arman en una variable aparte (el comparador los cuenta como «no analizadas»; que la función exista sí se
 * mira) ni los tipos de cada parámetro. No dice nada de producción: eso es del check «SQL pegado» y de la revisión diaria.
 *
 * CONTROL. Le quita a la lista una función que la web usa, y le cambia el nombre a un parámetro de otra: las dos veces tiene que salir roja y
 * nombrarla.
 *
 * USO: pnpm pruebas:llamadas-de-la-web [--base <otra>] · RETAIL_CONTENEDOR_PG=<otro contenedor>
 */
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const BASE = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "postgres";
const COMPARADOR = fileURLToPath(new URL("../datos/comparar.mjs", import.meta.url));

// La misma consulta que arma `funciones-produccion.txt` (cabecera del comparador).
const FIRMAS = execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-X", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-At", "-f", "-"], {
  input: `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') -> ' || pg_get_function_result(p.oid)
               || case when p.prosecdef then ' [definer]' else ' [invoker]' end
            from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f' order by 1;`,
  encoding: "utf8", maxBuffer: 1 << 26,
}).trim();
const lineas = FIRMAS.split("\n");
assert.ok(lineas.length > 1000, `la base trae ${lineas.length} funciones: ¿están todas las migraciones?`);

const carpeta = mkdtempSync(join(tmpdir(), "llamadas-de-la-web-"));
function comparar(firmas) {
  const archivo = join(carpeta, "firmas.txt");
  writeFileSync(archivo, firmas.join("\n"));
  const r = spawnSync(process.execPath, [COMPARADOR], { encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env, COMPARAR_FIRMAS: archivo } });
  return { limpio: r.status === 0 && !r.stdout.includes("✗ SOBRECARGAS"), informe: r.stdout + r.stderr };
}

try {
  // Los controles primero: un comparador ciego daría verde siempre.
  const sinFuncion = comparar(lineas.filter((l) => !l.startsWith("abrir_caja(")));
  assert.ok(!sinFuncion.limpio && /abrir_caja/.test(sinFuncion.informe), "control: sin `abrir_caja` en la base tenía que salir roja y nombrarla");
  const otroParametro = comparar(lineas.map((l) => (l.startsWith("abrir_caja(") ? l.replace("p_monto_apertura", "p_otro") : l)));
  assert.ok(!otroParametro.limpio && /p_monto_apertura/.test(otroParametro.informe), "control: con otro parámetro en `abrir_caja` tenía que salir roja y nombrarlo");

  const hoy = comparar(lineas);
  const cuantas = /Comparando (\d+) llamadas/.exec(hoy.informe)?.[1];
  assert.ok(Number(cuantas) > 800, `solo se leyeron ${cuantas} llamadas de la web`);
  if (!hoy.limpio) {
    console.error(hoy.informe.split("· Avisos")[0].replaceAll("la FOTO DE PRODUCCIÓN", "ESTA BASE").replaceAll("LA FOTO DE PRODUCCIÓN", "ESTA BASE"));
    console.error("✗ El ERP llama a algo que esta base no tiene. Falta la migración en el PR, o la llamada quedó con el nombre viejo.");
    process.exitCode = 1;
  } else {
    console.log(`✓ llamadas_de_la_web: ${cuantas} llamadas del ERP contra ${lineas.length} funciones de esta base; ninguna sin respaldo. Controles en rojo, como toca.`);
  }
} finally {
  rmSync(carpeta, { recursive: true, force: true });
}
