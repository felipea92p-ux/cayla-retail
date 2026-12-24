#!/usr/bin/env node
/**
 * El presupuesto de consultas por pantalla (ADR-0767): cuántas consultas le hace a la base cada pantalla con solo entrar.
 * Es el gemelo del presupuesto de bloques de ADR-0656 (`presupuesto.mjs`): aquel cuida cuánto lee cada función; este, cuántas se piden.
 *
 * EL PROBLEMA. Cada pantalla del ERP le hace decenas de consultas a una base de 2 núcleos (2026-12-22: Inicio ~42, Caja ~38) y nada
 * avisaba cuando una pantalla pasaba a hacer más: un `getUbicaciones()` de más en un componente no rompe ninguna prueba.
 *
 * QUÉ MIDE. La carga de datos DE VERDAD de cada pantalla de `PANTALLAS`: se cargan su página y sus layouts, se arman como los arma
 * Next (`consultas/`: sin Next, sin navegador y sin base) y las peticiones las arma `supabase-js` contra una base de mentira que
 * responde con datos fijos (`consultas/escenario.mjs`: una líder, su tienda, la caja abierta, lo demás vacío). El número es el
 * que dice el contador de la web (`apps/web/lib/consultas-por-peticion.ts`): el mismo de la línea «consultas /caja: 38 a la base»
 * que sale en `next dev`. Cada pantalla se mide dos veces: con la copia del catálogo vacía y con la copia ya guardada.
 *
 * QUÉ FRENA. Una pantalla que pide más que lo aceptado (más `HOLGURA`), una que no se puede armar, una sin número o un número de una
 * pantalla que ya no se mide. Pedir MENOS no frena: avisa, para que se acepte el número nuevo y la mejora quede protegida.
 *
 * DÓNDE. En el CI, en su propio paso: `node --test scripts/rendimiento/consultas.test.mjs` (mide y compara; no necesita base ni
 * navegador). No va dentro de las pruebas de la web porque medir carga unos 500 archivos y ocupa unos 400 MB durante unos segundos.
 * Su parte pura (qué frena y qué no) sí corre allá: `apps/web/lib/presupuesto-consultas.test.ts`.
 *
 * USO
 *   node scripts/rendimiento/consultas.mjs                  → mide y compara con consultas.json
 *   node scripts/rendimiento/consultas.mjs --ver /caja      → lista, una por una, las consultas de esa pantalla
 *   node scripts/rendimiento/consultas.mjs --aceptar        → mide y reescribe consultas.json (después de entender por qué cambió)
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { WEB } from "./comun.mjs";
import { URL_DE_LA_BASE } from "./consultas/escenario.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const PRESUPUESTO = join(AQUI, "consultas.json");
const MEDIDOR = join(AQUI, "consultas", "medir.mjs");

/**
 * Cuántas consultas puede sumar una pantalla sobre lo aceptado sin frenar. Cero: la cuenta es exacta (el reloj está quieto y los
 * datos son fijos), así que no hay ruido que perdonar, y cada consulta nueva la acepta quien la agrega, mirándola.
 */
export const HOLGURA = 0;

const RAIZ_DE_LA_APP = "app/(app)";

/** Los `layout.tsx` que hay entre el marco de la app y una página, de afuera hacia adentro: al entrar a la pantalla desde otro módulo, Next los arma con ella. */
export function layoutsDe(pagina, existe = (archivo) => existsSync(join(WEB, archivo))) {
  const tramos = dirname(pagina).slice(RAIZ_DE_LA_APP.length).split("/").filter(Boolean);
  const layouts = [];
  let carpeta = RAIZ_DE_LA_APP;
  for (const tramo of tramos) {
    carpeta = `${carpeta}/${tramo}`;
    if (existe(`${carpeta}/layout.tsx`)) layouts.push(`${carpeta}/layout.tsx`);
  }
  return layouts;
}

const pantalla = (clave, pagina, que) => ({ clave, ruta: clave, archivos: [...layoutsDe(pagina), pagina], que });

/**
 * Lo que se mide: el marco y las siete pantallas más pesadas del informe del 2026-12-22. `clave` es la dirección de la pantalla.
 * El marco va aparte porque Next no lo vuelve a armar al pasar de una pantalla a otra: cada pantalla se mide sin él.
 */
export const PANTALLAS = [
  { clave: "marco", ruta: "/", archivos: [`${RAIZ_DE_LA_APP}/layout.tsx`], que: "El marco de toda la app: menú, cabecera y avisos" },
  pantalla("/", `${RAIZ_DE_LA_APP}/page.tsx`, "Inicio"),
  pantalla("/caja", `${RAIZ_DE_LA_APP}/caja/page.tsx`, "Caja, con la caja abierta"),
  pantalla("/vender", `${RAIZ_DE_LA_APP}/vender/page.tsx`, "Vender"),
  pantalla("/inventario", `${RAIZ_DE_LA_APP}/inventario/page.tsx`, "Existencias"),
  pantalla("/recibir", `${RAIZ_DE_LA_APP}/recibir/page.tsx`, "Recibir"),
  pantalla("/productos", `${RAIZ_DE_LA_APP}/productos/page.tsx`, "Productos"),
  pantalla("/inventario/traslados", `${RAIZ_DE_LA_APP}/inventario/traslados/(billetera)/page.tsx`, "Traslados"),
];

/**
 * Mide las pantallas en un proceso aparte (el que carga la web con los ganchos de `consultas/cargador.mjs` y el reloj quieto).
 * Devuelve `{ medidas: { clave: { fria, tibia } }, archivos, ms }`; cada medida trae `total`, `consultas` (por nombre), `identicas`,
 * `aLaVez`, `recibidas` y, si la pantalla no se pudo armar, `error`. `sueltas`: promesas que fallaron sin que nadie las esperara.
 * `aLaVez`: mide con el tope de consultas a la vez encendido en ese número (`CONSULTAS_A_LA_VEZ`); sin él, apagado, como en producción.
 */
export function medir(pantallas = PANTALLAS, { pila = false, aLaVez = 0 } = {}) {
  const salida = execFileSync(process.execPath, [MEDIDOR], {
    input: JSON.stringify({ pantallas }),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
    // Un entorno limpio: lo que tenga puesto quien llama (una prueba, una terminal con el tope encendido) no cambia la medida.
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      TZ: "UTC",
      // Como en producción: la web escribe su línea de registro, y desde la primera consulta.
      NODE_ENV: "production",
      CONSULTAS_AVISO_DESDE: "1",
      NEXT_PUBLIC_SUPABASE_URL: URL_DE_LA_BASE,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_de_mentira",
      ...(aLaVez > 0 ? { CONSULTAS_A_LA_VEZ: String(aLaVez) } : {}),
      ...(pila ? { CONSULTAS_PILA: "1" } : {}),
    },
  });
  return JSON.parse(salida);
}

const suma = (cuenta) => Object.values(cuenta).reduce((a, b) => a + b, 0);
const ordenada = (cuenta) => Object.fromEntries(Object.entries(cuenta).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** Lo que una cuenta tiene de más sobre otra, por nombre: `{ fn_x: 2 }` = dos `fn_x` más. */
export function deMas(medida, aceptada) {
  const extra = {};
  for (const [nombre, veces] of Object.entries(medida)) {
    const sobra = veces - (aceptada[nombre] ?? 0);
    if (sobra > 0) extra[nombre] = sobra;
  }
  return ordenada(extra);
}

/** De una medida (`{ fria, tibia }`) a lo que se guarda: la visita de siempre y lo que se suma al llenar la copia del catálogo. */
export function aGuardar({ fria, tibia }) {
  return {
    total: tibia.total,
    con_la_copia_vacia: fria.total,
    consultas: ordenada(tibia.consultas),
    al_llenar_la_copia: deMas(fria.consultas, tibia.consultas),
  };
}

const lista = (cuenta) =>
  Object.entries(cuenta)
    .map(([nombre, veces]) => (veces > 1 ? `${nombre} ×${veces}` : nombre))
    .join(", ");

/**
 * Compara lo medido con lo aceptado. Una fila por pantalla (medida o aceptada) con su veredicto:
 *   `ok`, `baja` (pide menos: aceptar), `excede`, `error` (no se pudo armar), `sin-presupuesto` o `sobra` (ya no se mide).
 * `detalle` dice, para quien lo lee en el CI, qué pantalla, cuánto y qué consultas son las nuevas.
 */
export function comparar(medidas, presupuesto, claves = PANTALLAS.map((p) => p.clave)) {
  const filas = [];
  for (const clave of claves) {
    const m = medidas[clave];
    const aceptada = presupuesto[clave];
    if (!m) {
      filas.push({ clave, veredicto: "error", detalle: "no se midió (¿el medidor cortó antes?)" });
      continue;
    }
    const fallo = m.fria.error ?? m.tibia.error;
    if (fallo) {
      filas.push({ clave, veredicto: "error", detalle: `no se pudo armar con los datos de mentira: ${fallo}` });
      continue;
    }
    const medida = aGuardar(m);
    if (!aceptada) {
      filas.push({ clave, veredicto: "sin-presupuesto", ...medida, detalle: `${medida.total} consultas y todavía no tiene número aceptado` });
      continue;
    }
    const aceptadaFria = { ...aceptada.consultas };
    for (const [nombre, veces] of Object.entries(aceptada.al_llenar_la_copia ?? {})) aceptadaFria[nombre] = (aceptadaFria[nombre] ?? 0) + veces;
    const sube = medida.total > aceptada.total + HOLGURA;
    const subeFria = medida.con_la_copia_vacia > aceptada.con_la_copia_vacia + HOLGURA;
    const baja = medida.total < aceptada.total || medida.con_la_copia_vacia < aceptada.con_la_copia_vacia;
    const partes = [];
    if (sube) {
      partes.push(`${medida.total} consultas (aceptadas ${aceptada.total}); de más: ${lista(deMas(medida.consultas, aceptada.consultas)) || "las mismas, más veces"}`);
    }
    if (subeFria && (!sube || medida.con_la_copia_vacia - aceptada.con_la_copia_vacia !== medida.total - aceptada.total)) {
      partes.push(`${medida.con_la_copia_vacia} con la copia del catálogo vacía (aceptadas ${aceptada.con_la_copia_vacia}); de más: ${lista(deMas(m.fria.consultas, aceptadaFria)) || "las mismas, más veces"}`);
    }
    if (!sube && !subeFria && baja) {
      partes.push(`${medida.total} consultas (aceptadas ${aceptada.total}) y ${medida.con_la_copia_vacia} con la copia vacía (aceptadas ${aceptada.con_la_copia_vacia})`);
    }
    filas.push({ clave, veredicto: sube || subeFria ? "excede" : baja ? "baja" : "ok", ...medida, aceptada, ...(partes.length ? { detalle: partes.join("; ") } : {}) });
  }
  for (const clave of Object.keys(presupuesto)) {
    if (!claves.includes(clave)) filas.push({ clave, veredicto: "sobra", detalle: "tiene número aceptado y ya no se mide" });
  }
  return filas;
}

export const FRENA = new Set(["excede", "error", "sin-presupuesto", "sobra"]);
const ICONO = { ok: "✓", baja: "↓", excede: "✗", error: "✗", "sin-presupuesto": "✗", sobra: "✗" };

/** El informe, línea por línea: lo que se lee en la terminal y en el registro del CI. */
export function informe(filas) {
  const lineas = filas.map((f) => {
    const cifras = f.total === undefined ? "" : `${f.total} consultas, ${f.con_la_copia_vacia} con la copia vacía`;
    return `${ICONO[f.veredicto]} ${f.clave}: ${f.veredicto === "ok" ? cifras : `${f.detalle} → ${f.veredicto}`}`;
  });
  const frenan = filas.filter((f) => FRENA.has(f.veredicto));
  const bajan = filas.filter((f) => f.veredicto === "baja");
  if (bajan.length) {
    lineas.push("", `↓ ${bajan.map((f) => f.clave).join(", ")}: piden menos que lo aceptado. Acepta el número nuevo para que la mejora quede protegida (node scripts/rendimiento/consultas.mjs --aceptar).`);
  }
  if (frenan.length === 0) lineas.push("", `✓ Las ${filas.length} pantallas están dentro de su presupuesto de consultas.`);
  else {
    lineas.push(
      "",
      `✗ ${frenan.length} fuera de presupuesto: ${frenan.map((f) => f.clave).join(", ")}.`,
      "  Mira cuáles son con `node scripts/rendimiento/consultas.mjs --ver <pantalla>`. Si la pantalla de verdad necesita la consulta nueva (no se",
      "  puede sacar de una que ya pide, ni juntar con otra), acepta el número con `node scripts/rendimiento/consultas.mjs --aceptar` y sube consultas.json.",
      "  Si dice «no se pudo armar», lo que cambió es qué necesita la pantalla para dibujarse: se le da en scripts/rendimiento/consultas/escenario.mjs.",
    );
  }
  return lineas;
}

export function leerPresupuesto(ruta = PRESUPUESTO) {
  return JSON.parse(readFileSync(ruta, "utf8")).pantallas ?? {};
}

function escribirPresupuesto(medidas) {
  const pantallas = Object.fromEntries(PANTALLAS.map((p) => [p.clave, aGuardar(medidas[p.clave])]));
  const json = {
    _: "ADR-0767. Consultas que cada pantalla le hace a la base con solo entrar (una líder, su tienda, la caja abierta y la de ayer cerrada; lo demás vacío). `consultas`: la visita de siempre; `al_llenar_la_copia`: las que se suman cuando la copia del catálogo está vacía. No se edita a mano: node scripts/rendimiento/consultas.mjs --aceptar.",
    pantallas,
  };
  writeFileSync(PRESUPUESTO, `${JSON.stringify(json, null, 2)}\n`);
}

function ver(clave, medida) {
  if (!medida) return console.log(`No se mide «${clave}». Las que se miden: ${PANTALLAS.map((p) => p.clave).join(", ")}.`);
  for (const [nombre, m] of [
    ["La visita de siempre (la copia del catálogo ya guardada)", medida.tibia],
    ["Con la copia del catálogo vacía", medida.fria],
  ]) {
    console.log(`\n${nombre}: ${m.total} consultas${m.identicas ? `, y ${m.identicas} lecturas idénticas que no viajan` : ""}`);
    if (m.error) console.log(`  ✗ no se pudo armar: ${m.error}`);
    for (const [consulta, veces] of Object.entries(m.consultas)) console.log(`  ${String(veces).padStart(3)}  ${consulta}`);
    if (m.avisos) console.log(`  Avisó (una lectura secundaria que no le sirvió vacía):\n${m.avisos.map((a) => `    · ${a}`).join("\n")}`);
    if (m.sinForma) console.log(`  Funciones que ninguna migración define y que el escenario no responde (respondieron null): ${m.sinForma.join(", ")}`);
  }
}

function main() {
  const args = process.argv.slice(2);
  const resultado = medir(PANTALLAS, { pila: args.includes("--pila") });
  const { medidas } = resultado;
  if (args.includes("--json")) return console.log(JSON.stringify(resultado, null, 2));
  if (args.includes("--ver")) return ver(args[args.indexOf("--ver") + 1], medidas[args[args.indexOf("--ver") + 1]]);

  if (args.includes("--aceptar")) {
    const fallan = Object.entries(medidas).filter(([, m]) => m.fria.error ?? m.tibia.error);
    if (fallan.length) throw new Error(`No se acepta un presupuesto con pantallas que no se pudieron armar: ${fallan.map(([c, m]) => `${c} (${m.fria.error ?? m.tibia.error})`).join("; ")}`);
    const antes = existsSync(PRESUPUESTO) ? leerPresupuesto() : {};
    escribirPresupuesto(medidas);
    for (const p of PANTALLAS) {
      const nueva = aGuardar(medidas[p.clave]);
      const vieja = antes[p.clave];
      const cambio = !vieja ? "nueva" : vieja.total === nueva.total && vieja.con_la_copia_vacia === nueva.con_la_copia_vacia ? "igual" : `antes ${vieja.total} y ${vieja.con_la_copia_vacia}`;
      console.log(`  ${p.clave}: ${nueva.total} consultas, ${nueva.con_la_copia_vacia} con la copia vacía (${cambio})`);
    }
    console.log(`✓ consultas.json reescrito (${PANTALLAS.length} pantallas). Revisa el diff antes de commitear: cada línea nueva es una consulta más en cada visita.`);
    return;
  }

  const filas = comparar(medidas, existsSync(PRESUPUESTO) ? leerPresupuesto() : {});
  console.log(informe(filas).join("\n"));
  console.log(`\n(${resultado.archivos} archivos de la web cargados, ${(resultado.ms / 1000).toFixed(1)} s)`);
  if (resultado.sueltas) console.log(`(${resultado.sueltas.length} promesa(s) fallaron sin que nadie las esperara: ${resultado.sueltas.join(" | ")})`);
  if (filas.some((f) => FRENA.has(f.veredicto))) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
