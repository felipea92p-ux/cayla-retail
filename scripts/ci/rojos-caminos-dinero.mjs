#!/usr/bin/env node
/**
 * Los rojos del check «Caminos del dinero (navegador)» en un período (ADR-0723).
 *
 * POR QUÉ. El check nació informativo: no está en el ruleset y un rojo no frena la fusión. Pasa a obligatorio solo si, en dos
 * semanas de corridas, casi no hay rojos FALSOS (los de la prueba o del entorno, no del código). Para decidirlo hay que contar
 * cada rojo y mirarlo. Este script hace la parte que no piensa: busca las corridas del CI de los PR, toma el resultado de ese job
 * en cada una y lista las rojas con su enlace. Clasificar cada roja (¿falsa o real?) es de una persona, en el ADR-0723.
 *
 * QUÉ NO HACE. No clasifica, no reintenta y no escribe nada: solo lee la API de GitHub con el `gh` de la máquina.
 *
 * USO
 *   node scripts/ci/rojos-caminos-dinero.mjs                     → los últimos 14 días
 *   node scripts/ci/rojos-caminos-dinero.mjs --desde 2026-11-30  → desde esa fecha
 */
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const NOMBRE_DEL_JOB = "Caminos del dinero (navegador)";

/**
 * `corridas` = `[{ conclusion, url, rama, fecha }]`, una por corrida del CI en que el job corrió (`conclusion` del job:
 * success, failure, cancelled, skipped…). Devuelve las cuentas y las rojas, de la más nueva a la más vieja.
 */
export function resumir(corridas) {
  const cuenta = (c) => corridas.filter((x) => x.conclusion === c).length;
  const rojas = corridas.filter((x) => x.conclusion === "failure" || x.conclusion === "timed_out").sort((a, b) => b.fecha.localeCompare(a.fecha));
  return {
    corrieron: corridas.filter((x) => x.conclusion !== "skipped").length,
    verdes: cuenta("success"),
    rojas,
    canceladas: cuenta("cancelled"),
    saltadas: cuenta("skipped"),
  };
}

/** La fecha de hace `dias` días, `AAAA-MM-DD`. */
export const haceDias = (dias, hoy = new Date()) => new Date(hoy.getTime() - dias * 86_400_000).toISOString().slice(0, 10);

const gh = (args) => JSON.parse(execFileSync("gh", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }));

function main(argv) {
  const i = argv.indexOf("--desde");
  const desde = i >= 0 ? argv[i + 1] : haceDias(14);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde ?? "")) {
    console.error("--desde AAAA-MM-DD");
    process.exit(2);
  }
  const runs = gh(["run", "list", "--workflow", "ci.yml", "--event", "pull_request", "--created", `>=${desde}`, "--limit", "1000", "--json", "databaseId,headBranch,createdAt"]);
  const corridas = [];
  for (const run of runs) {
    const { jobs } = gh(["run", "view", String(run.databaseId), "--json", "jobs"]);
    const job = jobs.find((j) => j.name === NOMBRE_DEL_JOB);
    if (job) corridas.push({ conclusion: job.conclusion || "en_curso", url: job.url, rama: run.headBranch, fecha: run.createdAt });
  }
  const r = resumir(corridas);
  console.log(`«${NOMBRE_DEL_JOB}» desde el ${desde}: corrió ${r.corrieron} veces (de ${runs.length} corridas del CI en PR).`);
  console.log(`  ${r.verdes} verdes, ${r.rojas.length} rojas, ${r.canceladas} canceladas y ${r.saltadas} saltadas (el PR no tocaba los caminos).`);
  for (const roja of r.rojas) console.log(`  ✘ ${roja.fecha.slice(0, 10)}  ${roja.rama}  ${roja.url}`);
  if (r.rojas.length) console.log("Clasifica cada roja en el ADR-0723: falsa (la prueba o el entorno) o real (el código la rompió).");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
