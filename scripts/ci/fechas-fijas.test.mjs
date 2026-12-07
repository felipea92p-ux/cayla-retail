// Pruebas del candado de fechas fijas en las suites de Postgres. Sin dependencias: `node --test scripts/ci/fechas-fijas.test.mjs`.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { fechasFijas, LEGADO, leerSuites, problemas, suitesQueMezclan, usaReloj } from "./fechas-fijas.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(AQUI, "fechas-fijas.mjs");
const PRUEBAS = join(AQUI, "..", "pruebas");

// La bomba del 2026-12-07 (#2112), tal como estaba en motores_familias_apagadas.mjs: una venta fija junto a otra de «hace 10 días».
const BOMBA = `
insert into retail.ventas (created_at) values (timestamptz '2026-12-05 12:00-05');
insert into retail.ventas (created_at) values (now() - interval '10 days');
`;

test("una fecha fija se cuenta en cada forma en que se escribe, con su línea", () => {
  assert.deepEqual(fechasFijas("select date '2026-12-05';"), { total: 1, lineas: [1] });
  assert.deepEqual(fechasFijas("x\ninsert … values (timestamptz '2026-12-05 12:00-05');"), { total: 1, lineas: [2] });
  assert.deepEqual(fechasFijas(`pago("2027-01-10", 40), pago('2027-02-10', 30)`), { total: 2, lineas: [1] });
  assert.deepEqual(fechasFijas("format('… date ''2026-12-01'' …')"), { total: 1, lineas: [1] });
  assert.deepEqual(fechasFijas("`2026-11-05`"), { total: 1, lineas: [1] });
  assert.deepEqual(fechasFijas("select make_date(2027, 1, 10), MAKE_DATE( 2026 , 12, 31);"), { total: 2, lineas: [1] });
});

test("lo que no caduca no es fecha fija: lo de antes de 2025, el «sin fin» y lo que se calcula", () => {
  assert.equal(fechasFijas("select date '2024-01-10', date '1900-01-01';").total, 0);
  assert.equal(fechasFijas("select date '2099-12-31', date '9999-12-31';").total, 0);
  assert.equal(fechasFijas("select make_date(:y, 12, 31), make_date(extract(year from now())::int + 1, 1, 15);").total, 0);
  assert.equal(fechasFijas("-- versión 20261205150000, sin comillas").total, 0);
  assert.equal(fechasFijas("select '2026-13-01', '2026-12-32';").total, 0, "un mes o un día que no existen no son una fecha");
});

test("el reloj se reconoce en SQL y en JS; una fecha armada a mano no es el reloj", () => {
  for (const reloj of ["now()", "NOW()", "current_date", "CURRENT_TIMESTAMP", "localtimestamp", "retail.fn_hoy_lima()", "clock_timestamp()", "new Date()", "Date.now()"])
    assert.ok(usaReloj(`select ${reloj};`), reloj);
  for (const quieto of ["new Date('2026-12-05')", "select date '2026-12-05'", "-- nowhere", "const now = 1", "fn_hoy_lima_de(x)"])
    assert.ok(!usaReloj(quieto), quieto);
});

test("la bomba del 7-dic se ve: una fecha fija y el reloj en la misma suite", () => {
  assert.deepEqual(suitesQueMezclan([["bomba.mjs", BOMBA]]), [["bomba.mjs", { total: 1, lineas: [2] }]]);
  const [p] = problemas([["bomba.mjs", BOMBA]], new Map());
  assert.equal(p.tipo, "nueva");
  assert.match(p.mensaje, /mezcla 1 fecha\(s\) fija\(s\) con el reloj \(líneas 2\)/);
});

test("solo fechas fijas, o solo el reloj, no mezclan", () => {
  assert.deepEqual(problemas([["fija.mjs", "select date '2026-12-05';"], ["reloj.mjs", "select now() - interval '10 days';"]], new Map()), []);
});

test("el legado: lo de antes pasa; una fecha fija más, no; una menos pide bajar el número", () => {
  const legado = new Map([["bomba.mjs", 1]]);
  assert.deepEqual(problemas([["bomba.mjs", BOMBA]], legado), []);
  const mas = problemas([["bomba.mjs", `${BOMBA}select date '2027-01-10';`]], legado);
  assert.deepEqual(mas.map((p) => p.tipo), ["subio"]);
  const menos = problemas([["bomba.mjs", BOMBA]], new Map([["bomba.mjs", 3]]));
  assert.deepEqual(menos.map((p) => p.tipo), ["bajo"]);
});

test("el legado no guarda muertos: una suite que ya no mezcla o que ya no existe sale de la lista", () => {
  const legado = new Map([["arreglada.mjs", 2], ["borrada.mjs", 1]]);
  const salida = problemas([["arreglada.mjs", "select now() - interval '135 days';"]], legado);
  assert.deepEqual(salida.map((p) => [p.archivo, p.tipo]), [["arreglada.mjs", "ya_no_mezcla"], ["borrada.mjs", "no_existe"]]);
});

test("las suites de hoy cuadran con el legado (y el escáner no está ciego)", () => {
  const archivos = leerSuites(PRUEBAS);
  assert.ok(archivos.length > 400, `se leyeron ${archivos.length} suites`);
  assert.ok(suitesQueMezclan(archivos).length >= 40, "el escáner ve las suites que mezclan");
  assert.ok([...LEGADO.values()].every((n) => Number.isInteger(n) && n > 0), "un número del legado es un entero mayor que cero");
  assert.deepEqual(problemas(archivos).map((p) => `${p.archivo}: ${p.mensaje}`), []);
});

test("el script sale con 1 y nombra la suite nueva que mezcla; con 0 si no hay ninguna", (t) => {
  const carpeta = mkdtempSync(join(tmpdir(), "fechas-fijas-"));
  t.after(() => rmSync(carpeta, { recursive: true, force: true }));
  writeFileSync(join(carpeta, "quieta.mjs"), "select now() - interval '10 days';");
  const bien = spawnSync(process.execPath, [SCRIPT, carpeta], { encoding: "utf8" });
  assert.equal(bien.status, 0, bien.stderr);
  writeFileSync(join(carpeta, "bomba.mjs"), BOMBA);
  const mal = spawnSync(process.execPath, [SCRIPT, carpeta], { encoding: "utf8" });
  assert.equal(mal.status, 1);
  assert.match(mal.stderr, /bomba\.mjs: mezcla 1 fecha\(s\) fija\(s\) con el reloj/);
});
