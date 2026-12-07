// Pruebas de «qué toca el PR», de «qué corre en un push a main» (ADR-0345) y de «qué pruebas leen la web» (ADR-0259). `node --test scripts/ci/alcance.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { clasificar, clasificarPush, compilaLaTienda, compilaLaWeb, seMideComoPr, vieneDeUnPr } from "./alcance.mjs";
import { leeLaWeb, pruebasQueLeenLaWeb } from "./pruebas-web.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("solo documentos → nada", () => {
  assert.equal(clasificar(["docs/bitacora/2026-09-29-x.md", "CLAUDE.md", "supabase/README.md", ".claude/skills/a/SKILL.md"]), "nada");
});

test("sin archivos → nada", () => {
  assert.equal(clasificar([]), "nada");
});

test("pantallas (con o sin documentos) → web", () => {
  assert.equal(clasificar(["apps/web/components/ProductoForm.tsx"]), "web");
  assert.equal(clasificar(["docs/backlog/2026-09-29-x.md", "apps/web/lib/a.ts", "apps/web/package.json"]), "web");
});

test("cualquier cosa fuera de la web y los documentos → completo, aunque venga con pantallas", () => {
  for (const archivo of [
    "supabase/migrations/20260929000000_x.sql",
    "scripts/pruebas/x.mjs",
    "packages/database/src/types.ts",
    "package.json",
    "pnpm-lock.yaml",
    ".github/workflows/ci.yml",
    ".nvmrc",
    "algo-nuevo/que-nadie-conoce.ts",
  ]) {
    assert.equal(clasificar(["apps/web/lib/a.ts", archivo]), "completo", archivo);
  }
});

test("una prueba que lee la web por ruta, por partes o por un import en cadena se detecta", () => {
  const archivos = {
    "/r/a.mjs": 'readFileSync(new URL("../../apps/web/lib/x.json", import.meta.url))',
    "/r/b.mjs": 'const WEB = join(RAIZ, "apps", "web");',
    "/r/c.mjs": 'import { f } from "./ayuda.mjs";',
    "/r/ayuda.mjs": 'import { g } from "../otra/reglas.mjs";',
    "/otra/reglas.mjs": 'export * from "../../apps/web/lib/reglas.ts";',
    "/r/d.mjs": 'import { f } from "./ciclo.mjs"; const x = "supabase";',
    "/r/ciclo.mjs": 'import "./d.mjs";',
  };
  const leer = (ruta) => archivos[ruta] ?? null;
  assert.equal(leeLaWeb("/r/a.mjs", leer), true);
  assert.equal(leeLaWeb("/r/b.mjs", leer), true);
  assert.equal(leeLaWeb("/r/c.mjs", leer), true);
  assert.equal(leeLaWeb("/r/d.mjs", leer), false, "un ciclo de imports no se cuelga ni inventa");
});

test("un script de pruebas que no es `node archivo.mjs` se trata como que lee la web (hacia correr de más)", () => {
  const leer = () => "nada de la web";
  const scripts = { "pruebas:a": "node scripts/pruebas/a.mjs", "pruebas:b": "bash raro.sh", build: "next build" };
  assert.deepEqual(pruebasQueLeenLaWeb(scripts, "/r", leer), ["pruebas:b"]);
});

test("en el repo de hoy: las tres que leen la web, y solo pocas", () => {
  const leer = (ruta) => (existsSync(ruta) ? readFileSync(ruta, "utf8") : null);
  const { scripts } = JSON.parse(readFileSync(join(RAIZ, "package.json"), "utf8"));
  const nombres = pruebasQueLeenLaWeb(scripts, RAIZ, leer);
  for (const esperada of ["pruebas:roles-cobertura", "pruebas:frescura-lectura", "pruebas:fn-movimientos-busqueda-especial"]) {
    assert.ok(nombres.includes(esperada), `${esperada} lee apps/web y debería estar`);
  }
  assert.ok(nombres.length < 15, `se detectaron ${nombres.length}: el modo «web» ya no ahorraría tiempo, revisar`);
});

// --- El push a main (ADR-0345) ---------------------------------------------------------------------------------------

test("un push viene de un PR si su asunto lo dice (squash o merge); un commit directo no", () => {
  assert.equal(vieneDeUnPr("feat(inventario): Existencias táctil — un icono por tarjeta (ADR-0344) (#819)"), true);
  assert.equal(vieneDeUnPr("Merge pull request #815 from felipea92p-ux/claude/catalog-product-modal-design-c2e80a"), true);
  // Directos de verdad: sin número de PR al final, o con un «(#12)» a media frase.
  assert.equal(vieneDeUnPr("docs(inventario): ADR-0328 y backlog — la ola 1 queda publicada"), false);
  assert.equal(vieneDeUnPr("fix(caja): corrige lo del (#12) y sigue"), false);
  assert.equal(vieneDeUnPr("Merge branch 'main' into claude/algo"), false);
  assert.equal(vieneDeUnPr(""), false);
});

test("push de un commit directo → todo corre, nadie lo revisó antes", () => {
  for (const archivos of [[], ["docs/a.md"], ["apps/web/lib/a.ts"], ["supabase/migrations/20261005000000_x.sql"]]) {
    const r = clasificarPush("docs(inventario): ADR-0328 y backlog", archivos);
    assert.equal(r.alcance, "completo");
    assert.equal(r.verificar, "si");
  }
});

test("push de un PR que ya corrió completo o solo documentos → nada que repetir", () => {
  for (const archivos of [["supabase/migrations/20261005000000_x.sql", "apps/web/lib/a.ts"], ["package.json"], ["docs/a.md", "CLAUDE.md"], []]) {
    const r = clasificarPush("feat(x): algo (#800)", archivos);
    assert.equal(r.alcance, "nada", archivos.join());
    assert.equal(r.verificar, "no", archivos.join());
  }
});

test("push de un PR «solo web» → Postgres ENTERO (la red del ADR-0259), pero sin repetir tipos, lint y pruebas", () => {
  const r = clasificarPush("Merge pull request #815 from x/y", ["apps/web/components/A.tsx", "docs/bitacora/x.md"]);
  assert.equal(r.alcance, "completo");
  assert.equal(r.verificar, "no");
});

test("el motivo siempre dice algo (sale en el log del CI)", () => {
  for (const [asunto, archivos] of [["x (#1)", []], ["x (#1)", ["apps/web/a.ts"]], ["x (#1)", ["package.json"]], ["x", []]]) {
    assert.ok(clasificarPush(asunto, archivos).motivo.length > 20);
  }
});

test("ci.yml: `Tipos, lint y pruebas` junta tres jobs paralelos que esperan a «Qué toca el PR» y solo se saltan con `verificar == 'no'`", () => {
  const yml = readFileSync(join(RAIZ, ".github", "workflows", "ci.yml"), "utf8");
  /** El bloque de un job: desde su clave hasta la siguiente clave de job (dos espacios + nombre + «:»). */
  const job = (clave) => {
    const desde = yml.indexOf(`\n  ${clave}:\n`);
    assert.ok(desde >= 0, `falta el job ${clave}`);
    const resto = yml.slice(desde + 1);
    const hasta = resto.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n/);
    return hasta < 0 ? resto : resto.slice(0, hasta + 2);
  };
  // `!cancelled()` y `!= 'no'`: si «Qué toca el PR» falla, su salida llega vacía y el job corre. Nunca se salta por no saber.
  const condicion = /if: \$\{\{ !cancelled\(\) && needs\.alcance\.outputs\.verificar != 'no' \}\}/;
  for (const clave of ["tipos", "lint", "pruebas-unidad"]) {
    assert.match(job(clave), /\n {4}needs: alcance\n/);
    assert.match(job(clave), condicion);
  }
  assert.match(job("tipos"), /pnpm typecheck/);
  assert.match(job("lint"), /pnpm lint/);
  assert.match(job("pruebas-unidad"), /pnpm test/);
  // El ruleset `main-protegida` exige un check llamado exactamente así: si cambia, ningún PR se puede fusionar.
  const verificar = job("verificar");
  assert.match(verificar, /\n {4}name: Tipos, lint y pruebas\n/);
  assert.match(verificar, /needs: \[alcance, tipos, lint, pruebas-unidad\]/);
  assert.match(verificar, condicion);
  for (const resultado of ["needs.tipos.result", "needs.lint.result", "needs.pruebas-unidad.result"]) assert.ok(verificar.includes(resultado));
  assert.match(yml, /verificar: \$\{\{ steps\.medir\.outputs\.verificar \}\}/);
});

test("compilar: la web, los paquetes, el lockfile y la versión de Node cambian `next build`; documentos, migraciones y scripts no", () => {
  for (const archivo of [
    "apps/web/lib/a.ts",
    "apps/web/next.config.ts",
    "packages/shared/src/index.ts",
    "package.json",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    "turbo.json",
    ".nvmrc",
    ".github/workflows/ci.yml", // quien edite el job de compilar lo ve correr en su PR
  ]) {
    assert.equal(compilaLaWeb(["docs/a.md", archivo]), true, archivo);
  }
  for (const archivo of [
    "docs/adr/0407-x.md",
    "supabase/migrations/20261014000000_x.sql",
    "scripts/pruebas/x.mjs",
    ".github/workflows/sql-pegado.yml",
    "CLAUDE.md",
    "apps/webhooks/x.ts", // no es apps/web/
  ]) {
    assert.equal(compilaLaWeb([archivo]), false, archivo);
  }
  assert.equal(compilaLaWeb([]), false);
});

test("ci.yml: `Compila la web` espera a «Qué toca el PR», corre `next build` y solo se salta con `compilar == 'no'`", () => {
  const ci = readFileSync(join(RAIZ, ".github", "workflows", "ci.yml"), "utf8");
  const job = ci.slice(ci.indexOf("  compilar-web:"));
  assert.ok(job.includes("name: Compila la web"), "falta el job «Compila la web»");
  assert.match(job, /needs: alcance/);
  // `!= 'no'` y no `== 'si'`: si `alcance` falla su salida llega vacía y el job corre; nunca se salta por no saber.
  assert.match(job, /needs\.alcance\.outputs\.compilar != 'no'/);
  assert.match(job, /next build/);
});

test("compilar la tienda: la tienda y lo que comparten las dos apps; el ERP, documentos, migraciones y scripts no", () => {
  for (const archivo of [
    "apps/tienda/app/page.tsx",
    "apps/tienda/package.json",
    "packages/shared/src/index.ts",
    "package.json",
    "pnpm-lock.yaml",
    ".nvmrc",
    ".github/workflows/ci.yml",
  ]) {
    assert.equal(compilaLaTienda(["docs/a.md", archivo]), true, archivo);
  }
  for (const archivo of ["apps/web/lib/a.ts", "docs/adr/0408-x.md", "supabase/migrations/20261014220000_x.sql", "scripts/pruebas/x.mjs"]) {
    assert.equal(compilaLaTienda([archivo]), false, archivo);
  }
  // La tienda no compila el ERP, pero su puerta son funciones de la base: Postgres corre entero.
  assert.equal(compilaLaWeb(["apps/tienda/app/page.tsx"]), false);
  assert.equal(clasificar(["apps/tienda/lib/base.ts"]), "completo");
});

test("ci.yml: `Compila la tienda` espera a «Qué toca el PR», compila apps/tienda y solo se salta con `compilar_tienda == 'no'`", () => {
  const ci = readFileSync(join(RAIZ, ".github", "workflows", "ci.yml"), "utf8");
  assert.match(ci, /compilar_tienda: \$\{\{ steps\.medir\.outputs\.compilar_tienda \}\}/);
  const job = ci.slice(ci.indexOf("  compilar-tienda:"));
  assert.ok(job.includes("name: Compila la tienda"), "falta el job «Compila la tienda»");
  assert.match(job, /needs: alcance/);
  assert.match(job, /needs\.alcance\.outputs\.compilar_tienda != 'no'/);
  assert.match(job, /pnpm --filter tienda build/);
});

test("la cola de fusión se mide como un PR (lo que cambia contra su base); el push a main y lo demás, no", () => {
  assert.equal(seMideComoPr("pull_request"), true);
  assert.equal(seMideComoPr("merge_group"), true);
  for (const evento of ["push", "workflow_dispatch", "schedule", undefined]) assert.equal(seMideComoPr(evento), false, String(evento));
});

test("ci.yml y sql-pegado.yml escuchan la cola de fusión: sin `merge_group` la cola esperaría para siempre sus checks obligatorios", () => {
  const ci = readFileSync(join(RAIZ, ".github", "workflows", "ci.yml"), "utf8");
  assert.match(ci.slice(ci.indexOf("\non:"), ci.indexOf("\nconcurrency:")), /^\s+merge_group:/m);
  const sql = readFileSync(join(RAIZ, ".github", "workflows", "sql-pegado.yml"), "utf8");
  assert.match(sql.slice(sql.indexOf("\non:"), sql.indexOf("\nconcurrency:")), /^\s+merge_group:/m);
  // Sin número de PR en la cola: el grupo cae en la rama de la cola, nunca en uno vacío que compartirían todas las filas.
  assert.match(sql, /group: sql-pegado-\$\{\{ github\.event\.pull_request\.number \|\| github\.ref \}\}/);
});

test("ci.yml: las tandas de Postgres reservan los puertos de la base antes de instalar y levantarla (address already in use)", () => {
  const ci = readFileSync(join(RAIZ, ".github", "workflows", "ci.yml"), "utf8");
  const job = ci.slice(ci.indexOf("  pruebas-postgres-tandas:"), ci.indexOf("  pruebas-postgres:\n"));
  const reserva = job.indexOf("net.ipv4.ip_local_reserved_ports=54420-54429");
  assert.ok(reserva > 0, "falta reservar los puertos de la base en las tandas");
  assert.ok(reserva < job.indexOf("pnpm install --frozen-lockfile"), "la reserva va antes de instalar");
  assert.ok(reserva < job.indexOf("scripts/ci/levantar-base.mjs"), "la reserva va antes de levantar la base");
  // Los puertos de `supabase/config.toml` siguen dentro de lo reservado.
  const config = readFileSync(join(RAIZ, "supabase", "config.toml"), "utf8");
  for (const [, puerto] of config.matchAll(/^(?:port|shadow_port) = (\d+)$/gm)) {
    if (Number(puerto) >= 54400 && Number(puerto) < 54500) assert.ok(Number(puerto) >= 54420 && Number(puerto) <= 54429, `puerto ${puerto} fuera de la reserva`);
  }
});
