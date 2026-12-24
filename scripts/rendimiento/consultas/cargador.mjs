/**
 * Carga las pantallas del ERP en Node, sin Next ni su compilador, para poder correr su carga de datos y contar sus consultas (ADR-0767).
 *
 * QUÉ HACE. Instala dos ganchos de Node (`module.registerHooks`) que valen para todo lo que se importe después:
 *   · resolver: `@/lib/x` es `apps/web/lib/x`; una ruta sin extensión busca su `.ts` o `.tsx`; y lo de Next que una pantalla usa
 *     para armarse (`next/headers`, `next/navigation`, `next/cache`, `next/server`, `cache()` de React) sale de las simulaciones de
 *     esta carpeta.
 *   · cargar: un `.ts`/`.tsx` se pasa a JavaScript con el compilador de TypeScript, archivo por archivo (sin revisar tipos, como hace
 *     Next). Un archivo `"use client"` NO se carga: del lado del servidor es una referencia, y aquí también (sus exportaciones son
 *     marcas). Eso es lo que hace Next, deja afuera todo el código de navegador y le dice al recorrido dónde termina el servidor.
 *
 * QUÉ NO HACE. No dibuja nada ni revisa tipos. Las librerías de `node_modules` se cargan como siempre.
 */
import { createRequire, registerHooks } from "node:module";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve as rutaAbsoluta } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { RAIZ, WEB, cargarTS } from "../comun.mjs";

const AQUI = dirname(fileURLToPath(import.meta.url));
const url = (archivo) => pathToFileURL(join(AQUI, archivo)).href;

/** Lo de Next (y de sus vecinos) que se cambia por una simulación cuando lo importa el código de la web. */
const SIMULADOS = {
  "next/headers": url("next-headers.mjs"),
  "next/navigation": url("next-navigation.mjs"),
  "next/cache": url("next-cache.mjs"),
  "next/server": url("next-server.mjs"),
  // Componentes de Next que corren en el navegador: del lado del servidor son una referencia, como cualquier "use client".
  "next/link": url("next-de-cliente.mjs"),
  "next/image": url("next-de-cliente.mjs"),
  "next/script": url("next-de-cliente.mjs"),
  "next/form": url("next-de-cliente.mjs"),
  "next/dynamic": url("next-dynamic.mjs"),
  // Solo avisan si se importan del lado equivocado: aquí no hay lado equivocado.
  "server-only": url("vacio.mjs"),
  "client-only": url("vacio.mjs"),
};
// `react` visto desde la web: el contenido lo arma `reactSimulado()` al cargar; el archivo existe para tener una dirección de verdad.
const REACT_SIMULADO = url("react.mjs");

const EXTENSIONES = ["", ".ts", ".tsx", ".mjs", ".js", ".json", "/index.ts", "/index.tsx"];
function conExtension(base) {
  for (const e of EXTENSIONES) {
    const ruta = base + e;
    if (existsSync(ruta) && statSync(ruta).isFile()) return ruta;
  }
  return null;
}

const DIRECTIVA_DE_CLIENTE = /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*["']use client["']/;
const deNodeModules = (ruta) => ruta.includes("/node_modules/");

/** Los archivos de la web que se cargaron, para el informe. */
export const cargados = new Set();

let instalado = false;
/** Instala los ganchos (una vez). Todo lo que se importe después pasa por ellos. */
export function instalarCargador() {
  if (instalado) return;
  instalado = true;
  if (typeof registerHooks !== "function") {
    throw new Error(`Este Node (${process.version}) no tiene module.registerHooks: hace falta el de .nvmrc (24) o uno más nuevo.`);
  }
  const ts = cargarTS();
  const reactDeVerdad = createRequire(join(WEB, "package.json")).resolve("react");

  registerHooks({
    resolve(especificador, contexto, siguiente) {
      const desde = contexto.parentURL?.startsWith("file:") ? fileURLToPath(contexto.parentURL) : null;
      // Solo se toca lo que importa un archivo del repo (la web, sus paquetes o una pantalla de prueba): lo de `node_modules`, nunca.
      if (desde && !deNodeModules(desde)) {
        if (especificador === "react") return { url: REACT_SIMULADO, shortCircuit: true };
        if (SIMULADOS[especificador]) return { url: SIMULADOS[especificador], shortCircuit: true };
        const base = especificador.startsWith("@/") ? join(WEB, especificador.slice(2)) : especificador.startsWith(".") ? rutaAbsoluta(dirname(desde), especificador) : null;
        const ruta = base && conExtension(base);
        if (ruta) return { url: pathToFileURL(ruta).href, shortCircuit: true };
        // Un paquete (`@supabase/ssr`, `react/jsx-runtime`…) pedido por una pantalla de prueba de `scripts/`: se busca desde la web.
        if (!base && /\.tsx?$/.test(desde) && desde.startsWith(join(RAIZ, "scripts") + "/")) {
          return siguiente(especificador, { ...contexto, parentURL: pathToFileURL(join(WEB, "package.json")).href });
        }
      }
      return siguiente(especificador, contexto);
    },

    load(direccion, contexto, siguiente) {
      if (direccion === REACT_SIMULADO) return { format: "module", source: reactSimulado(reactDeVerdad), shortCircuit: true };
      if (!direccion.startsWith("file:")) return siguiente(direccion, contexto);
      const ruta = fileURLToPath(direccion);
      if (deNodeModules(ruta)) return siguiente(direccion, contexto);
      if (ruta.endsWith(".json")) return { format: "module", source: `export default ${readFileSync(ruta, "utf8")};`, shortCircuit: true };
      if (!/\.(ts|tsx)$/.test(ruta)) {
        // Una hoja de estilos o una imagen importada: al servidor le basta con que exista.
        if (/\.(css|svg|png|jpe?g|gif|webp|woff2?)$/.test(ruta)) return { format: "module", source: "export default {};", shortCircuit: true };
        return siguiente(direccion, contexto);
      }
      const fuente = readFileSync(ruta, "utf8");
      cargados.add(ruta);
      if (DIRECTIVA_DE_CLIENTE.test(fuente)) return { format: "module", source: referenciasDeCliente(ts, fuente, ruta), shortCircuit: true };
      const { outputText } = ts.transpileModule(fuente, {
        fileName: ruta,
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, isolatedModules: true, esModuleInterop: true },
      });
      return { format: "module", source: outputText, shortCircuit: true };
    },
  });
}

/**
 * Un archivo `"use client"` visto desde el servidor: cada exportación es una referencia (no el componente). El recorrido no entra
 * en ellas, y llamarlas lanza el mismo error que da Next («se llamó desde el servidor a algo que es del cliente»).
 */
function referenciasDeCliente(ts, fuente, ruta) {
  const sf = ts.createSourceFile(ruta, fuente, ts.ScriptTarget.Latest, false, ruta.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const nombres = new Set();
  const enteros = [];
  let porDefecto = false;
  for (const s of sf.statements) {
    const modificadores = ts.canHaveModifiers(s) ? (ts.getModifiers(s) ?? []) : [];
    const exporta = modificadores.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const esDefault = modificadores.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (ts.isExportAssignment(s) || (exporta && esDefault)) {
      porDefecto = true;
    } else if (exporta && (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isEnumDeclaration(s)) && s.name) {
      nombres.add(s.name.text);
    } else if (exporta && ts.isVariableStatement(s)) {
      for (const d of s.declarationList.declarations) if (ts.isIdentifier(d.name)) nombres.add(d.name.text);
    } else if (ts.isExportDeclaration(s) && !s.isTypeOnly) {
      if (!s.exportClause && s.moduleSpecifier) enteros.push(s.moduleSpecifier.text);
      else if (s.exportClause && ts.isNamedExports(s.exportClause)) {
        for (const e of s.exportClause.elements) {
          if (e.isTypeOnly) continue;
          if (e.name.text === "default") porDefecto = true;
          else nombres.add(e.name.text);
        }
      }
    }
  }
  const archivo = JSON.stringify(ruta.startsWith(WEB + "/") ? ruta.slice(WEB.length + 1) : ruta);
  const lineas = [`import { referenciaDeCliente } from ${JSON.stringify(url("cliente.mjs"))};`];
  for (const n of nombres) lineas.push(`export const ${n} = referenciaDeCliente(${archivo}, ${JSON.stringify(n)});`);
  for (const e of enteros) lineas.push(`export * from ${JSON.stringify(e)};`);
  if (porDefecto) lineas.push(`export default referenciaDeCliente(${archivo}, "default");`);
  return lineas.join("\n");
}

/**
 * React, con `cache()` haciendo lo que hace mientras se arma una pantalla: recordar una vez por petición. El React de la web sin
 * Next es el del navegador, donde `cache()` no recuerda nada: sin esto cada `requirePersonaActualV2()` volvería a preguntar quién es.
 * Lo demás (`Suspense`, `Fragment`, `createElement`…) es el React de verdad. Se arma aquí para exportar exactamente lo que trae.
 */
function reactSimulado(reactDeVerdad) {
  const nombres = Object.keys(createRequire(reactDeVerdad)(reactDeVerdad)).filter((n) => n !== "default" && n !== "cache" && /^[A-Za-z_$][\w$]*$/.test(n));
  return [
    `import React from ${JSON.stringify(pathToFileURL(reactDeVerdad).href)};`,
    `export { cache } from ${JSON.stringify(url("react-cache.mjs"))};`,
    `export const { ${nombres.join(", ")} } = React;`,
    "export default React;",
  ].join("\n");
}
