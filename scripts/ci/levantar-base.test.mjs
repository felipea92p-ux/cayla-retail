// Vigila `levantar-base.mjs`, el único lugar del CI que levanta la base local:
//   node --test scripts/ci/levantar-base.test.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { PAUSA_S, levantar } from "./levantar-base.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLI = "supabase@2.118.0";
const SIN = "gotrue,kong";

/** Un `npx` falso: responde con los códigos de `codigos`, en orden, y anota cada llamada. */
function npxFalso(codigos) {
  const llamadas = [];
  const pausas = [];
  return {
    llamadas,
    pausas,
    correr: async (programa, argumentos) => {
      llamadas.push([programa, ...argumentos].join(" "));
      return codigos.shift() ?? 0;
    },
    dormir: async (s) => {
      pausas.push(s);
    },
  };
}

describe("levantar: supabase start con un reintento", () => {
  it("si arranca a la primera, no baja nada ni espera", async () => {
    const f = npxFalso([0]);
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 0);
    assert.deepEqual(f.llamadas, [`npx ${CLI} start -x ${SIN}`]);
    assert.deepEqual(f.pausas, []);
  });

  it("si falla, baja lo que quedó, espera 15 s y lo intenta una vez más", async () => {
    const f = npxFalso([1, 0, 0]);
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 0);
    assert.deepEqual(f.llamadas, [`npx ${CLI} start -x ${SIN}`, `npx ${CLI} stop --no-backup`, `npx ${CLI} start -x ${SIN}`]);
    assert.deepEqual(f.pausas, [PAUSA_S]);
    assert.equal(PAUSA_S, 15);
  });

  it("un error de verdad falla igual en el segundo intento: sale con su código, aunque `stop` también falle", async () => {
    const f = npxFalso([1, 1, 3]);
    assert.equal(await levantar({ cli: CLI, sinServicios: SIN, ...f }), 3);
    assert.equal(f.llamadas.length, 3);
  });
});

describe("los workflows levantan la base con este script, no con una copia del reintento", () => {
  for (const archivo of ["ci.yml", "deriva-diaria.yml"]) {
    it(archivo, () => {
      const yml = readFileSync(join(RAIZ, ".github", "workflows", archivo), "utf8");
      assert.doesNotMatch(yml, /\bstart -x\b/, `${archivo}: una línea con su propio «start -x»; usa scripts/ci/levantar-base.mjs`);
      assert.match(yml, /node scripts\/ci\/levantar-base\.mjs "\$SUPABASE_CLI(_E2E)?" "\$SIN_SERVICIOS(_E2E)?"/);
    });
  }
});
