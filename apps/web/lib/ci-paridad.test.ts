import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Paridad package.json ↔ .github/workflows/ci.yml (causa raíz de las 15 pruebas de Postgres que pasaron semanas sin correr
// en ningún sitio, 2026-09-25). Un script `pruebas:*` que nadie invoca en el CI es una intención, no un candado; y nada
// comparaba las dos listas. Esta prueba las compara, en el job `verificar` (bloqueante, sin base de datos):
//   1. Todo `pnpm pruebas:*` de package.json corre en ci.yml o está en EXCLUIDAS con su motivo. Uno nuevo sin cablear → rojo.
//   2. Ninguna excluida corre ya en ci.yml (se arregló y se cableó: hay que sacarla de la lista) y toda excluida existe.
//   3. Todo `pnpm pruebas:*` de ci.yml existe en package.json: un paso con el nombre viejo no correría nada, y como el job
//      de Postgres es `continue-on-error` nadie lo notaría.
// Desde el 2026-10-12 (ADR-0381) el job de Postgres corre en tandas y su lista vive en `scripts/ci/pruebas-postgres.mjs`
// (`PRUEBAS`), no en pasos de ci.yml: «cableada» es estar en esa lista o en un paso de ci.yml.

/**
 * Lo que package.json declara y ci.yml NO corre, a propósito, con su porqué. Cablear una prueba roja enseña a ignorar el
 * rojo: el día que el job se ponga rojo por una de estas, nadie sabrá si es un bug nuevo o el de siempre. Medido el
 * 2026-09-25 contra una base con todas las migraciones y el seed. Cada una entra al CI el día que se arregle (y sale de aquí).
 */
const EXCLUIDAS: Record<string, string> = {
  // No PUEDE correr en el job `pruebas-postgres` tal como está armado hoy: ese job solo levanta `supabase start` +
  // migraciones + `seed.sql`, nunca `pnpm carga:preparar` (copia la base a `cayla_carga`, ~2 min, y le carga un año
  // sintético de ventas/asistencia). Sin esa base, el propio script se niega a correr (guarda: `_carga_actores`
  // debe tener 60 filas). Y aunque se armara esa base en CI, la sección 4 (cambio × venta a la vez, ADR-0194) mide
  // milisegundos de verdad entre dos sesiones concurrentes — el propio script documenta que esos tiempos "varían
  // mucho" según la carga de la máquina y que comparar antes/después solo vale corriendo las dos bases intercaladas
  // en la misma sesión: exactamente lo que un runner compartido de CI no garantiza. Es una herramienta de regresión
  // de carga para correr a mano antes de un cambio grande a `fn_ventas_del_dia`/`fn_productos`/`registrar_cambio`
  // (ya dio 17/17 contra una copia de producción con la migración, docs/BACKLOG.md), no un candado de PR. Revisado
  // 2026-09-27: sigue siendo así — no se cablea.
  "pruebas:lecturas-rapidas-y-cambio": "no PUEDE correr en el job: necesita la base `cayla_carga` (volumen + asistencia, la arma `pnpm carga:preparar`) y el job no la crea",
  // El disparador se probó en local con 12 casos equivalentes, pero ESTE script todavía no corrió nunca (la base local de
  // quien lo escribió estaba en el 15-09). No está en ci.yml solo porque el token de la sesión que la escribió no podía
  // tocar `.github/workflows/` (GitHub pide el permiso `workflow`). Se cablea con un paso junto a `pruebas:editar-marca`
  // y sale de aquí.
  "pruebas:categorias-candados": "falta cablearla en ci.yml: la sesión que la escribió no podía tocar workflows (2026-09-26)",
  "pruebas:compras-por-bolsa-concurrencia": "hace COMMIT de verdad (dos sesiones a la vez guardando la misma compra o el mismo sticker): sus papeles quedarían para los pasos siguientes del job. Aborta sin `BASE_DESECHABLE=1`; se corre contra un Postgres desechable propio (ADR-0721, caos semilla 721)",
  "pruebas:bajada-al-piso-concurrencia": "hace COMMIT de verdad (dos sesiones a la vez) y `movimientos` no se puede borrar: sus filas quedarían para los pasos siguientes del job. Aborta sin `BASE_DESECHABLE=1`; se corre contra un Postgres desechable propio (ADR-0208)",
  "pruebas:barrido-piso-concurrencia": "hace COMMIT de verdad (cinco sesiones a la vez) y las lecturas de un barrido no se pueden borrar: quedarían para los pasos siguientes del job. Aborta sin `BASE_DESECHABLE=1`; se corre contra un Postgres desechable propio (ADR-0690)",
  "pruebas:danadas-concurrencia": "hace COMMIT de verdad (dos sesiones a la vez: reportes y «Se arregló» de Dañadas) y `movimientos` no se puede borrar: sus filas quedarían para los pasos siguientes del job. Aborta sin `BASE_DESECHABLE=1`; se corre contra un Postgres desechable propio (ADR-0328 act. 10)",
  "pruebas:bajar-en-mano-concurrencia": "hace COMMIT de verdad (dos sesiones a la vez: el candado de la prenda y el de la marca de `bajar_en_mano`) y `movimientos` no se puede borrar. Aborta sin `BASE_DESECHABLE=1`; se corre contra un Postgres desechable propio (ADR-0328, actividad 9)",
  "pruebas:pago-produccion-concurrencia": "hace COMMIT de verdad (dos sesiones a la vez pagando el mismo comprobante del Taller con el mismo token): sus proveedores, comprobantes y pagos quedarían para los pasos siguientes del job. Aborta sin `BASE_DESECHABLE=1` y sin `--base`; se corre contra una copia desechable de la base (20261012214000). En el CI la forma la vigila `pruebas:produccion-punta-a-punta`",
  "pruebas:sunat-estado-no-retrocede-concurrencia": "hace COMMIT de verdad (dos sesiones a la vez sobre la misma boleta, para ver la espera del `for update`): mientras corre, otra prueba del job vería sus boletas de prueba (serie ZPRU), aunque las borra al terminar. Aborta sin `BASE_DESECHABLE=1`; se corre contra un Postgres desechable propio (ADR-0386)",
  "pruebas:cola-arranque-concurrencia":"hace COMMIT de verdad (dos sesiones a la vez): deja ventas sin registrar, un cierre y una regularización confirmados que las pruebas siguientes del job verían (p. ej. `eliminar-producto` cuenta las líneas de venta de «Blusa Emma»). Aborta sin `BASE_DESECHABLE=1`; se corre contra un Postgres desechable propio (ADR-0334)",
};

const leer = (ruta: string) => readFileSync(new URL(`../../../${ruta}`, import.meta.url), "utf8");

/** Los `pruebas:*` que declara un package.json. */
function declaradas(packageJson: string): string[] {
  const scripts = (JSON.parse(packageJson) as { scripts?: Record<string, string> }).scripts ?? {};
  return Object.keys(scripts).filter((k) => k.startsWith("pruebas:"));
}

/** Los `pnpm pruebas:*` que ci.yml invoca de verdad: las líneas de comentario no cuentan (un paso comentado no corre). */
function cableadas(yml: string): Set<string> {
  const vivo = yml
    .split("\n")
    .filter((linea) => !linea.trimStart().startsWith("#"))
    .join("\n");
  return new Set([...vivo.matchAll(/\bpnpm\s+(?:run\s+)?(pruebas:[\w:-]+)/g)].map((m) => m[1]));
}

/** Los `pruebas:*` de la lista `PRUEBAS` de las tandas: cada uno es un texto entre comillas fuera de un comentario. */
function listadas(script: string): Set<string> {
  const vivo = script
    .split("\n")
    .filter((linea) => !linea.trimStart().startsWith("//") && !linea.trimStart().startsWith("*"))
    .join("\n");
  return new Set([...vivo.matchAll(/^\s*"(pruebas:[\w:-]+)",\s*$/gm)].map((m) => m[1]));
}

/** Todo lo que rompe la paridad, en frases que dicen qué hacer. */
function problemas(declared: string[], wired: Set<string>, excluidas: Record<string, string>): string[] {
  const salida: string[] = [];
  for (const nombre of declared) {
    if (!wired.has(nombre) && !(nombre in excluidas)) {
      salida.push(`\`pnpm ${nombre}\` está en package.json pero ni corre en ci.yml ni está en EXCLUIDAS: agrégalo a PRUEBAS de scripts/ci/pruebas-postgres.mjs, o a EXCLUIDAS con su motivo.`);
    }
  }
  for (const [nombre, motivo] of Object.entries(excluidas)) {
    if (!declared.includes(nombre)) salida.push(`\`${nombre}\` está en EXCLUIDAS pero ya no existe en package.json: bórralo de la lista.`);
    if (wired.has(nombre)) salida.push(`\`${nombre}\` está en EXCLUIDAS y a la vez corre en ci.yml: ya se cableó, bórralo de la lista.`);
    if (motivo.trim() === "") salida.push(`\`${nombre}\` está en EXCLUIDAS sin motivo: di por qué no corre.`);
  }
  for (const nombre of wired) {
    if (!declared.includes(nombre)) salida.push(`ci.yml corre \`pnpm ${nombre}\` pero package.json no lo declara: un paso con un nombre que no existe no ejecuta nada.`);
  }
  return salida;
}

describe("paridad package.json ↔ ci.yml", () => {
  const declared = declaradas(leer("package.json"));
  const wired = new Set([...cableadas(leer(".github/workflows/ci.yml")), ...listadas(leer("scripts/ci/pruebas-postgres.mjs"))]);

  it("lee de verdad las dos listas (no compara vacío con vacío)", () => {
    expect(declared.length).toBeGreaterThan(50);
    expect(wired.size).toBeGreaterThan(50);
  });

  it("todo `pnpm pruebas:*` de package.json corre en ci.yml o está en EXCLUIDAS con su motivo, y ninguno del CI es un nombre muerto", () => {
    expect(problemas(declared, wired, EXCLUIDAS)).toEqual([]);
  });
});

describe("el detector de paridad muerde (entradas sintéticas)", () => {
  const paquete = JSON.stringify({ scripts: { build: "x", "pruebas:a": "node a", "pruebas:b": "node b" } });
  const yml = "      - run: pnpm pruebas:a\n      - run: pnpm pruebas:b\n";

  it("una prueba cableada y declarada no da problemas", () => {
    expect(problemas(declaradas(paquete), cableadas(yml), {})).toEqual([]);
  });

  it("un script nuevo sin cablear ni excluir se delata", () => {
    const nuevo = JSON.stringify({ scripts: { "pruebas:a": "x", "pruebas:b": "x", "pruebas:c": "x" } });
    expect(problemas(declaradas(nuevo), cableadas(yml), {})).toEqual([expect.stringContaining("pruebas:c")]);
  });

  it("quitar un paso del ci.yml se delata", () => {
    expect(problemas(declaradas(paquete), cableadas("      - run: pnpm pruebas:a\n"), {})).toEqual([expect.stringContaining("pruebas:b")]);
  });

  it("un paso comentado no cuenta como cableado", () => {
    const comentado = "      - run: pnpm pruebas:a\n      # - run: pnpm pruebas:b\n";
    expect(problemas(declaradas(paquete), cableadas(comentado), {})).toEqual([expect.stringContaining("pruebas:b")]);
  });

  it("una excluida con motivo no da problemas, pero sin motivo, ya cableada o inexistente sí", () => {
    const sola = "      - run: pnpm pruebas:a\n";
    expect(problemas(declaradas(paquete), cableadas(sola), { "pruebas:b": "está rota" })).toEqual([]);
    expect(problemas(declaradas(paquete), cableadas(sola), { "pruebas:b": " " })).toEqual([expect.stringContaining("sin motivo")]);
    expect(problemas(declaradas(paquete), cableadas(yml), { "pruebas:b": "está rota" })).toEqual([expect.stringContaining("ya se cableó")]);
    expect(problemas(declaradas(paquete), cableadas(yml), { "pruebas:z": "borrada" })).toEqual([expect.stringContaining("ya no existe")]);
  });

  it("una prueba en la lista de las tandas cuenta como cableada; una comentada, no", () => {
    const lista = 'export const PRUEBAS = [\n  // "pruebas:b",\n  "pruebas:a",\n];\n';
    expect([...listadas(lista)]).toEqual(["pruebas:a"]);
  });

  it("un paso del ci.yml con un nombre que package.json no declara se delata", () => {
    expect(problemas(declaradas(paquete), cableadas(`${yml}      - run: pnpm pruebas:fantasma\n`), {})).toEqual([expect.stringContaining("pruebas:fantasma")]);
  });
});
