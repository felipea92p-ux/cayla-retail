// Pruebas del contador de rojos del check «Caminos del dinero» (ADR-0723). `node --test scripts/ci/rojos-caminos-dinero.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { haceDias, resumir } from "./rojos-caminos-dinero.mjs";

test("cuenta verdes, rojas, canceladas y saltadas; las saltadas no cuentan como corridas", () => {
  const r = resumir([
    { conclusion: "success", url: "u1", rama: "a", fecha: "2026-12-01T10:00:00Z" },
    { conclusion: "failure", url: "u2", rama: "b", fecha: "2026-12-02T10:00:00Z" },
    { conclusion: "timed_out", url: "u3", rama: "c", fecha: "2026-12-03T10:00:00Z" },
    { conclusion: "cancelled", url: "u4", rama: "d", fecha: "2026-12-03T11:00:00Z" },
    { conclusion: "skipped", url: "u5", rama: "e", fecha: "2026-12-03T12:00:00Z" },
  ]);
  assert.equal(r.corrieron, 4);
  assert.equal(r.verdes, 1);
  assert.equal(r.canceladas, 1);
  assert.equal(r.saltadas, 1);
  assert.deepEqual(r.rojas.map((x) => x.url), ["u3", "u2"], "un tiempo agotado también es rojo, y van de la más nueva a la más vieja");
});

test("sin corridas, todo en cero", () => {
  assert.deepEqual(resumir([]), { corrieron: 0, verdes: 0, rojas: [], canceladas: 0, saltadas: 0 });
});

test("hace 14 días es una fecha AAAA-MM-DD", () => {
  assert.equal(haceDias(14, new Date("2026-12-14T12:00:00Z")), "2026-11-30");
});
