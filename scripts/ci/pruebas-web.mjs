#!/usr/bin/env node
/**
 * Las pruebas de Postgres que leen `apps/web` — las únicas que un PR «solo web» puede romper (ADR-0259).
 *
 * Un PR que solo cambia `apps/web/` deja la base igual que la de `main`, así que casi todas las pruebas del job darían lo
 * mismo que en `main`. Las que NO: las que leen archivos de la web (hoy `roles-cobertura` lee cada `.rpc("…")` de las
 * pantallas; `frescura-lectura` y `fn-movimientos-busqueda-especial` comparan contra un fixture de `apps/web/lib`).
 *
 * La lista no se escribe a mano: se deduce leyendo cada `pnpm pruebas:*` de package.json y los módulos que importa
 * (imports relativos, en cadena). Una prueba nueva que lea la web entra sola; no hay una lista que alguien tenga que
 * acordarse de mover.
 *
 * LAS QUE GUARDAN DE VERDAD (`AL_FINAL` de `pruebas-postgres.mjs`) exigen `BASE_DESECHABLE=1` y dejan cambios confirmados. Si una de
 * ellas lee la web, aquí corre como en las tandas: al final y con esa marca (`planDeCorrida`). El 2027-01-02 no era así: la primera
 * prueba que lee la web y además guarda (`pruebas:cupo-de-lecturas-pesadas`) se negaba a correr sin la marca, y la tanda salía roja en
 * todo PR que solo tocara la web. Fuera del CI la base es la del equipo: esas pruebas se saltan, salvo que quien llama ya puso la marca.
 *
 * USO
 *   node scripts/ci/pruebas-web.mjs           → corre esas pruebas (todas, aunque una falle) y sale con 1 si alguna falló
 *   node scripts/ci/pruebas-web.mjs --listar  → solo las nombra
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AL_FINAL } from "./pruebas-postgres.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// `apps/web/…` escrito como ruta, o armado por partes: join(RAIZ, "apps", "web", …).
const LEE_LA_WEB = /apps\/web|["']apps["']\s*,\s*["']web["']/;
const IMPORT_RELATIVO = /(?:from\s+|import\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g;

/** ¿El archivo, o algo que importa en cadena, lee `apps/web`? `leer(ruta)` devuelve el texto o null si no existe. */
export function leeLaWeb(ruta, leer, vistos = new Set()) {
  if (vistos.has(ruta)) return false;
  vistos.add(ruta);
  const texto = leer(ruta);
  if (texto === null) return false;
  if (LEE_LA_WEB.test(texto)) return true;
  for (const [, relativo] of texto.matchAll(IMPORT_RELATIVO)) {
    if (leeLaWeb(resolve(dirname(ruta), relativo), leer, vistos)) return true;
  }
  return false;
}

/** Nombres `pruebas:*` cuyo script corre un archivo que lee la web. */
export function pruebasQueLeenLaWeb(scripts, raiz, leer) {
  return Object.entries(scripts)
    .filter(([nombre]) => nombre.startsWith("pruebas:"))
    .filter(([, comando]) => {
      const archivo = /^node\s+(\S+\.m?js)\b/.exec(comando)?.[1];
      return archivo ? leeLaWeb(resolve(raiz, archivo), leer) : true;
    })
    .map(([nombre]) => nombre)
    .sort();
}

/**
 * En qué orden corre cada prueba, con qué variables de entorno de más, y cuál se salta. Las de `alFinal` (guardan de verdad) van
 * después de todas las que terminan en ROLLBACK y llevan `BASE_DESECHABLE=1`, que ellas mismas exigen. En el CI la base del job se
 * tira al terminar; fuera del CI solo corren si quien llama ya la marcó como desechable (`desechable`).
 */
export function planDeCorrida(nombres, alFinal, { enCI, desechable }) {
  const guardan = nombres.filter((nombre) => alFinal.includes(nombre));
  const resto = nombres.filter((nombre) => !alFinal.includes(nombre));
  return [
    ...resto.map((nombre) => ({ nombre, entorno: {}, saltar: false })),
    ...guardan.map((nombre) => ({ nombre, entorno: { BASE_DESECHABLE: "1" }, saltar: !(enCI || desechable) })),
  ];
}

function main() {
  const leer = (ruta) => (existsSync(ruta) ? readFileSync(ruta, "utf8") : null);
  const { scripts } = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8"));
  const nombres = pruebasQueLeenLaWeb(scripts, RAIZ, leer);

  if (nombres.length === 0) {
    console.error("✗ Ninguna prueba lee la web: casi seguro que la detección se rompió. Revisa scripts/ci/pruebas-web.mjs.");
    process.exit(1);
  }
  console.log(`Pruebas que leen apps/web (${nombres.length}): ${nombres.join(", ")}`);
  const plan = planDeCorrida(nombres, AL_FINAL, { enCI: process.env.GITHUB_ACTIONS === "true", desechable: process.env.BASE_DESECHABLE === "1" });
  const alFinal = plan.filter((paso) => paso.entorno.BASE_DESECHABLE === "1");
  if (alFinal.length > 0) console.log(`Al final, porque guardan de verdad (${alFinal.length}): ${alFinal.map((paso) => paso.nombre).join(", ")}`);
  if (process.argv.includes("--listar")) return;

  const fallaron = [];
  const saltadas = [];
  for (const { nombre, entorno, saltar } of plan) {
    if (saltar) {
      console.log(`\n· ${nombre} se salta: guarda de verdad, y fuera del CI solo corre con BASE_DESECHABLE=1 contra una base desechable.`);
      saltadas.push(nombre);
      continue;
    }
    console.log(`\n::group::pnpm ${nombre}`);
    try {
      execFileSync("pnpm", [nombre], { cwd: RAIZ, stdio: "inherit", env: { ...process.env, ...entorno } });
    } catch {
      fallaron.push(nombre);
    }
    console.log("::endgroup::");
  }
  if (fallaron.length > 0) {
    console.error(`\n✗ Fallaron: ${fallaron.join(", ")}`);
    process.exit(1);
  }
  const corridas = plan.length - saltadas.length;
  console.log(`\n✓ Las ${corridas} pruebas que leen la web pasaron${saltadas.length > 0 ? ` (${saltadas.length} sin correr: ${saltadas.join(", ")})` : ""}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
