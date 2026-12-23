#!/usr/bin/env node
/**
 * La mezcla de la tienda contra lo que arma la base (ADR-0760) — SOLO LECTURA, a mano, contra una base local.
 *
 * QUÉ COMPRUEBA. La tienda guarda `tienda_catalogo` y `tienda_probador` mientras no cambie lo que no es stock, y les pone el stock de
 * ahora desde `tienda_niveles` con `catalogoConNiveles` y `probadorConNiveles` (apps/tienda/lib/niveles.ts). Este script hace lo mismo
 * con el código de verdad: por cada tienda que se puede pedir («Todas», cada una de la web y el Taller, que no está en la web) lee las
 * tres respuestas de la base, le BORRA el stock a la copia pesada (como si fuera una copia guardada de otro momento), la mezcla con los
 * niveles y la compara, valor por valor, con lo que la base devolvió. Tiene que ser igual en todas.
 *
 * CONTROL. Con los niveles sin una de sus prendas, la mezcla NO es la de la base: si dijera «igual», el script no estaría comparando nada.
 *
 * `scripts/pruebas/tienda_huellas.mjs` prueba lo mismo dentro de Postgres (la mezcla escrita en SQL) y corre en el CI; este usa el
 * TypeScript de la tienda, y por eso es para correr a mano: importa un `.ts` (Node 24 lo lee solo) y es más útil sobre una base con
 * muchas prendas publicadas (`scripts/rendimiento/tienda-web-sobre-volumen.sql`).
 *
 * USO
 *   node scripts/rendimiento/tienda-niveles-contra-la-base.mjs --base cayla_x     (una base del contenedor local; nunca producción)
 */

import { execFileSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { catalogoConNiveles, probadorConNiveles } from "../../apps/tienda/lib/niveles.ts";

const arg = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const CONTENEDOR_LOCAL = arg("--contenedor") ?? "supabase_db_cayla-retail";
const BASE = arg("--base");
if (!BASE) {
  console.error("Falta --base <nombre>: la base del contenedor local donde están las migraciones 20261223021000 y 20261223022000.");
  process.exit(2);
}

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-f", "-"],
    { input: `set statement_timeout = '120s';\nset default_transaction_read_only = on;\n${sql}`, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  ).trim();
}

/** La copia pesada como quedaría guardada de otro momento: sin el stock que traía. */
const sinStock = (lectura, deColores) => ({
  ...lectura,
  prendas: lectura.prendas.map((p) => (deColores ? { ...p, colores: p.colores.map((c) => ({ ...c, stock: "BORRADO" })) } : { ...p, stock: "BORRADO" })),
});

const tiendas = JSON.parse(
  psql(`select jsonb_build_object('web', to_jsonb(retail.fn_tienda_sedes_web()),
          'taller', (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.nombre limit 1));`),
);
const pedidas = [["Todas", null], ...tiendas.web.map((id, i) => [`Tienda ${i + 1} de la web`, id]), ...(tiendas.taller ? [["El Taller (no está en la web)", tiendas.taller]] : [])];

let fallos = 0;
let ultima = null;
for (const [nombre, sede] of pedidas) {
  const s = sede ? `'${sede}'::uuid` : "null::uuid";
  const fila = JSON.parse(psql(`select jsonb_build_object('catalogo', retail.tienda_catalogo(${s}), 'probador', retail.tienda_probador(${s}), 'niveles', retail.tienda_niveles(${s}));`));
  const catalogoIgual = isDeepStrictEqual(catalogoConNiveles(sinStock(fila.catalogo, false), fila.niveles), fila.catalogo);
  const probadorIgual = isDeepStrictEqual(probadorConNiveles(sinStock(fila.probador, true), fila.niveles), fila.probador);
  if (!catalogoIgual || !probadorIgual) fallos++;
  const colores = fila.probador.prendas.reduce((n, p) => n + p.colores.length, 0);
  console.log(
    `${catalogoIgual && probadorIgual ? "✓" : "✗"} ${nombre}: catálogo de ${fila.catalogo.prendas.length} prendas ${catalogoIgual ? "igual" : "DISTINTO"}; ` +
      `probador de ${fila.probador.prendas.length} prendas y ${colores} colores ${probadorIgual ? "igual" : "DISTINTO"} ` +
      `(${JSON.stringify(fila.catalogo).length} bytes el catálogo, ${JSON.stringify(fila.niveles).length} los niveles)`,
  );
  ultima = fila;
}

// Control: sin una de sus prendas, los niveles ya no reconstruyen el catálogo de la base.
const conStock = ultima ? Object.keys(ultima.niveles.prendas).find((id) => ultima.catalogo.prendas.some((p) => p.id === id)) : undefined;
if (!conStock) {
  console.log("· control: esta base no tiene ninguna prenda con stock en la web; no hay con qué romper la mezcla (sirve una base con la tienda de prueba).");
} else {
  const rotos = { ...ultima.niveles, prendas: Object.fromEntries(Object.entries(ultima.niveles.prendas).filter(([id]) => id !== conStock)) };
  const sigueIgual = isDeepStrictEqual(catalogoConNiveles(sinStock(ultima.catalogo, false), rotos), ultima.catalogo);
  if (sigueIgual) fallos++;
  console.log(`${sigueIgual ? "✗" : "✓"} control: con los niveles sin una prenda, la mezcla ${sigueIgual ? "SIGUE siendo igual (el script no compara nada)" : "deja de ser la de la base"}`);
}

console.log(fallos ? `\n${fallos} diferencia(s).` : "\nLa mezcla de la tienda es lo que arma la base.");
process.exit(fallos ? 1 : 0);
