/**
 * El presupuesto de consultas por pantalla, de punta a punta (ADR-0767). Aquí corre la medida DE VERDAD: un proceso aparte carga la
 * página y los layouts de cada pantalla, los arma como Next (sin Next, sin navegador y sin base) y cuenta con el contador de la web
 * las peticiones que `supabase-js` le hace a una base de mentira. Lo medido se compara con `consultas.json`.
 *
 * Va aparte de las pruebas de la web (y no dentro de vitest) porque medir carga unos 500 archivos y ocupa unos 400 MB durante unos
 * segundos: la suite de la web no puede cargar con eso. Su parte pura (qué frena y qué no) sí corre allá, en
 * `apps/web/lib/presupuesto-consultas.test.ts`.
 *
 * Correr:  node --test scripts/rendimiento/consultas.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FRENA, PANTALLAS, aGuardar, comparar, informe, leerPresupuesto, medir } from "./consultas.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
// La pantalla de control: existe para probar el medidor. Pide un número conocido de consultas y, con `?deMas=1`, una más.
const CONTROL = ["layout.tsx", "pantalla.tsx"].map((archivo) => join(AQUI, "consultas", "control", archivo));
const control = (clave, searchParams = {}) => ({ clave, ruta: "/control?q=juana", archivos: CONTROL, props: { searchParams } });

// UNA medida para todo el archivo, en el mismo proceso: las pantallas del ERP y la de control (sin y con su consulta de más; y una que
// falla a medias, seguida de otra sana).
const { medidas } = medir([
  ...PANTALLAS,
  control("control"),
  control("control-con-una-de-mas", { deMas: "1" }),
  control("control-lenta", { lenta: "1" }),
  control("control-que-falla", { romper: "1" }),
  control("control-lenta-despues-de-la-que-falla", { lenta: "1" }),
]);

test("el medidor cuenta lo que la pantalla pide de verdad (la pantalla de control)", () => {
  const { fria, tibia } = medidas.control;
  assert.equal(fria.error, undefined);
  // Con la copia vacía: la identidad (UNA, aunque la piden el layout y la página), dos tablas, una función, la versión del catálogo,
  // los colores (que se guardan entre visitas) y la lectura del componente de adentro.
  assert.deepEqual(fria.consultas, { cajas: 1, colores: 1, fn_catalogo_version: 1, fn_horas_de_cierre: 1, fn_mi_sesion: 1, sububicaciones: 1, ubicaciones: 1 });
  assert.equal(fria.total, 7);
  // La segunda visita ya no pide los colores: salen de la copia.
  assert.deepEqual(tibia.consultas, { cajas: 1, fn_catalogo_version: 1, fn_horas_de_cierre: 1, fn_mi_sesion: 1, sububicaciones: 1, ubicaciones: 1 });
  assert.equal(tibia.total, 6);
  // `ubicaciones` se pidió dos veces igual: Next la junta, así que viaja una y la otra se anota aparte.
  assert.equal(fria.identicas, 1);
  assert.equal(tibia.identicas, 1);
  // La línea trae la pantalla, sin lo que iba detrás del «?».
  assert.equal(fria.ruta, "/control");
});

test("EL CONTROL: una pantalla con una consulta de más sale en rojo, y el mensaje dice cuál", () => {
  const aceptado = { control: aGuardar(medidas.control) };

  // Antes: lo medido es lo aceptado, y pasa.
  assert.deepEqual(
    comparar({ control: medidas.control }, aceptado, ["control"]).map((f) => f.veredicto),
    ["ok"],
  );

  // Con la consulta de más (un Server Component de adentro que llama a `fn_nombres_personas`): rojo.
  const filas = comparar({ control: medidas["control-con-una-de-mas"] }, aceptado, ["control"]);
  assert.equal(filas[0].veredicto, "excede");
  assert.ok(FRENA.has("excede"));
  const texto = informe(filas).join("\n");
  assert.ok(texto.includes("✗ control: 7 consultas (aceptadas 6); de más: fn_nombres_personas → excede"), texto);
  assert.ok(texto.includes("✗ 1 fuera de presupuesto: control."), texto);
  assert.ok(texto.includes("--aceptar"), texto);

  // Al revés (la pantalla pide una menos) no frena: avisa para aceptar el número nuevo.
  const alReves = comparar({ control: medidas.control }, { control: aGuardar(medidas["control-con-una-de-mas"]) }, ["control"]);
  assert.equal(alReves[0].veredicto, "baja");
  assert.ok(!FRENA.has("baja"));
});

test("una pantalla que falla a medias lo dice, y lo que dejó corriendo no se le cuenta a la que se mide después", () => {
  assert.match(medidas["control-que-falla"].fria.error, /falló a propósito/);
  // La pantalla rota dejó dos lecturas que salen 10 ms después de fallar, con la siguiente (que tarda 40 ms) ya midiéndose. Siguen
  // siendo de la rota: la de después tiene que dar lo mismo que dio antes de que nada fallara.
  for (const estado of ["fria", "tibia"]) {
    const antes = medidas["control-lenta"][estado];
    const despues = medidas["control-lenta-despues-de-la-que-falla"][estado];
    assert.equal(despues.error, undefined);
    assert.deepEqual(despues.consultas, antes.consultas, estado);
    assert.equal(despues.recibidas, antes.recibidas, estado);
  }
});

test("lo que dice el contador cuadra con lo que le llegó a la base de mentira, en todas las pantallas", () => {
  for (const [clave, medida] of Object.entries(medidas)) {
    for (const [estado, una] of Object.entries(medida)) {
      if (una.error) continue; // lo dice la prueba de abajo, con su mensaje
      // A la base de mentira le llegan todas (ahí nadie junta las idénticas): las que viajarían más las que Next juntaría.
      assert.equal(una.recibidas, una.total + una.identicas, `${clave} (${estado})`);
      assert.equal(
        Object.values(una.consultas).reduce((a, b) => a + b, 0),
        una.total,
        `${clave} (${estado})`,
      );
    }
  }
});

test("todas las pantallas se pudieron armar con el escenario, por su camino de siempre", () => {
  for (const p of PANTALLAS) {
    assert.equal(medidas[p.clave].fria.error, undefined, p.clave);
    assert.equal(medidas[p.clave].tibia.error, undefined, p.clave);
    // Toda pantalla pregunta quién es la cuenta, una sola vez.
    assert.equal(medidas[p.clave].tibia.consultas.fn_mi_sesion, 1, p.clave);
  }
  // La Caja se mide con la caja abierta (su tablero, no «Abrir caja»).
  assert.equal(medidas["/caja"].tibia.consultas.fn_resumen_caja, 1);
});

test("con el tope de consultas encendido (2 a la vez), las mismas pantallas se arman completas y piden lo mismo", () => {
  // El tope nace apagado (ADR-0767, parte 2). El día que se encienda, ninguna pantalla puede quedarse trabada ni pedir distinto.
  const conTope = medir(PANTALLAS, { aLaVez: 2 }).medidas;
  for (const p of PANTALLAS) {
    for (const estado of ["fria", "tibia"]) {
      const una = conTope[p.clave][estado];
      assert.equal(una.error, undefined, `${p.clave} (${estado})`);
      assert.deepEqual(una.consultas, medidas[p.clave][estado].consultas, `${p.clave} (${estado})`);
      assert.ok(una.aLaVez <= 2, `${p.clave} (${estado}): ${una.aLaVez} a la vez`);
    }
  }
  // Y sin tope, la misma pantalla lanza muchas más juntas: es lo que el tope reparte.
  assert.ok(medidas["/caja"].fria.aLaVez > 2, `Caja sin tope: ${medidas["/caja"].fria.aLaVez} a la vez`);
});

test("ninguna pantalla del ERP pide más consultas que las aceptadas (consultas.json)", () => {
  const filas = comparar(medidas, leerPresupuesto());
  const frenan = filas.filter((f) => FRENA.has(f.veredicto)).map((f) => f.clave);
  // Si falla, el mensaje es el informe entero: qué pantalla, cuánto y qué consultas son las nuevas.
  assert.deepEqual(frenan, [], `\n${informe(filas).join("\n")}\n`);
  const bajan = filas.filter((f) => f.veredicto === "baja");
  if (bajan.length) console.log(informe(filas).join("\n"));
});
