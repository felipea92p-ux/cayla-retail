// Pruebas de «¿el PR toca los caminos del dinero?» (ADR-0723). `node --test scripts/ci/caminos-del-dinero.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { leerWeb } from "../focus/escanear.mjs";
import { PANTALLAS, loQueUsan, tocaLosCaminos } from "./caminos-del-dinero.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// Un `apps/web` de juguete: Vender importa el botón de cobrar, que llama una ruta de la API y una función de la base.
const WEB = new Map([
  ["apps/web/app/(app)/vender/page.tsx", 'import { Cobrar } from "@/components/Cobrar";'],
  ["apps/web/app/(app)/layout.tsx", 'import { Marco } from "@/components/Marco";'],
  ["apps/web/app/layout.tsx", ""],
  ["apps/web/components/Cobrar.tsx", 'import { Boton } from "./ui/Boton"; fetch("/api/lucode/emitir"); supabase.rpc("registrar_venta_nueva");'],
  ["apps/web/components/ui/Boton.tsx", ""],
  ["apps/web/components/Marco.tsx", ""],
  ["apps/web/app/api/lucode/emitir/route.ts", 'import { transmitir } from "@/lib/transmitir";'],
  ["apps/web/lib/transmitir.ts", ""],
  ["apps/web/app/api/compras/route.ts", 'import { x } from "@/lib/compras";'],
  ["apps/web/lib/compras.ts", ""],
  ["apps/web/app/(app)/compras/page.tsx", 'import { x } from "@/lib/compras";'],
]);
const MIGRACIONES = {
  "supabase/migrations/20261201000000_nombra_la_funcion.sql": "create or replace function retail.registrar_venta_nueva() returns void",
  "supabase/migrations/20261201000100_nombra_una_tabla.sql": "alter table retail.venta_pagos add column x int;",
  "supabase/migrations/20261201000200_otra_cosa.sql": "alter table retail.proveedores add column x int;",
};
const caso = (cambiados) => tocaLosCaminos(cambiados, { archivos: WEB, leer: (r) => MIGRACIONES[r] ?? null }).toca;

test("lo que importa una pantalla del dinero, aunque sea un botón compartido, toca los caminos", () => {
  assert.equal(caso(["apps/web/components/Cobrar.tsx"]), true);
  assert.equal(caso(["apps/web/components/ui/Boton.tsx"]), true);
});

test("el marco que envuelve a la pantalla (sus layout.tsx) también, aunque ella no lo importe", () => {
  assert.equal(caso(["apps/web/components/Marco.tsx"]), true);
});

test("una ruta de la API que la pantalla llama por fetch, y lo que esa ruta importa", () => {
  assert.equal(caso(["apps/web/app/api/lucode/emitir/route.ts"]), true);
  assert.equal(caso(["apps/web/lib/transmitir.ts"]), true);
});

test("una pantalla que el dinero no usa, ni lo que solo ella importa, no toca los caminos", () => {
  assert.equal(caso(["apps/web/app/(app)/compras/page.tsx"]), false);
  assert.equal(caso(["apps/web/lib/compras.ts", "apps/web/app/api/compras/route.ts"]), false);
  assert.equal(caso(["docs/x.md", "apps/tienda/app/page.tsx"]), false);
});

test("una migración toca si nombra una función que llaman las pantallas o una tabla del dinero; si se borró, también", () => {
  assert.equal(caso(["supabase/migrations/20261201000000_nombra_la_funcion.sql"]), true);
  assert.equal(caso(["supabase/migrations/20261201000100_nombra_una_tabla.sql"]), true);
  assert.equal(caso(["supabase/migrations/20261201000200_otra_cosa.sql"]), false);
  assert.equal(caso(["supabase/migrations/20261201000300_borrada.sql"]), true);
});

test("un nombre dentro de otro no cuenta: `stock` no aparece en `restockear`, ni `ventas` en `ventas_web`", () => {
  const leer = () => "create table retail.ventas_web (restockear int);";
  assert.equal(tocaLosCaminos(["supabase/migrations/20261201000400_x.sql"], { archivos: WEB, leer }).toca, false);
});

test("lo que arma el entorno de las pruebas toca siempre: las pruebas, el seed, el Lucode falso, las dependencias y el CI", () => {
  for (const archivo of [
    "apps/web/e2e/vender.e2e.ts",
    "supabase/seed.sql",
    "scripts/pruebas/lucode_falso.mjs",
    "scripts/chaos/invariantes.mjs",
    "packages/shared/src/index.ts",
    "pnpm-lock.yaml",
    ".github/workflows/ci.yml",
  ]) {
    assert.equal(caso([archivo]), true, archivo);
  }
});

test("el job de los caminos del dinero usa la misma versión del CLI de Supabase que las pruebas de Postgres", () => {
  const ci = readFileSync(join(RAIZ, ".github", "workflows", "ci.yml"), "utf8");
  const de = (clave) => ci.match(new RegExp(`^\\s+${clave}: (.+)$`, "m"))?.[1];
  assert.ok(de("SUPABASE_CLI_E2E"), "ci.yml ya no declara SUPABASE_CLI_E2E");
  assert.equal(de("SUPABASE_CLI_E2E"), de("SUPABASE_CLI"), "si se sube el CLI de las pruebas de Postgres, se sube también el de los caminos del dinero");
});

test("en el repo de hoy: las pantallas de los caminos existen, las alcanzan sus piezas y llaman a registrar_venta", () => {
  for (const pantalla of PANTALLAS) assert.ok(existsSync(join(RAIZ, pantalla)), `${pantalla} no existe: si la pantalla se movió, actualiza PANTALLAS`);
  const archivos = leerWeb(RAIZ);
  const { usados, funciones } = loQueUsan(archivos);
  assert.ok(usados.has("apps/web/app/(app)/layout.tsx"), "el marco de las pantallas cuenta");
  assert.ok(funciones.has("registrar_venta"), "Vender cobra con registrar_venta");
  const leer = (r) => (existsSync(join(RAIZ, r)) ? readFileSync(join(RAIZ, r), "utf8") : null);
  assert.equal(tocaLosCaminos(["docs/adr/x.md"], { archivos, leer }).toca, false);
});
