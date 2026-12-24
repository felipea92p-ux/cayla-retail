/**
 * Qué funciones de la base puede llamar una ruta de cron, leído del código (lo usa `permisos_de_los_cron.mjs`).
 *
 * EL PROBLEMA. El nombre no siempre está en `route.ts`: `foto-diario` llama desde `lib/foto-diario-cron.ts`, y el vigía de invariantes pasa
 * el nombre como argumento a `llamar(…)`. Y seguir los imports archivo por archivo trae funciones que el cron nunca llama: `transmitir-guia.ts`
 * también emite guías, y la misma ruta de Lucode tiene un `POST` con la sesión de una persona.
 *
 * QUÉ PROMETE. Empieza en el `GET` de la ruta (Vercel llama con GET) y sigue declaración por declaración, no archivo por archivo: de cada
 * función que se nombra, solo su cuerpo, y de ahí las que nombra ella. Entra a los módulos de `apps/web` (`@/…` o relativos), no a los
 * paquetes ni a los tipos. Devuelve:
 *   `deRpc`       el nombre escrito en un `.rpc("…")`: es una función de la base aunque la base no la tenga;
 *   `textos`      todo texto con forma de nombre de función (`minusculas_con_guion`), para los que viajan como argumento o constante: quien
 *                 llama se queda con los que la base conoce;
 *   `ilegibles`   los `.rpc(…)` cuyo nombre se arma en tiempo de ejecución (una plantilla, una suma): ahí no hay nombre que leer.
 *
 * LO QUE NO VE. Una función guardada en un objeto que se arma lejos y se llama por otro nombre. Se equivoca hacia traer de más: si un
 * parámetro se llama igual que una función del archivo, sigue también esa.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";

const FORMA_DE_NOMBRE = /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/;

/** `leer(ruta)` = el texto del archivo o `null`. `web` = la carpeta a la que apunta `@/`. */
export function lectorDeLlamadas(web, leer = (ruta) => (existsSync(ruta) ? readFileSync(ruta, "utf8") : null)) {
  const modulos = new Map();

  function resolver(desde, pedido) {
    const base = pedido.startsWith("@/") ? join(web, pedido.slice(2)) : pedido.startsWith(".") ? join(dirname(desde), pedido) : null;
    if (!base) return null; // un paquete: no llama a nuestra base
    return [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find((r) => /\.tsx?$/.test(r) && leer(r) !== null) ?? null;
  }

  /** Las declaraciones de primer nivel de un archivo y de dónde viene cada nombre importado. */
  function modulo(ruta) {
    if (modulos.has(ruta)) return modulos.get(ruta);
    const fuente = ts.createSourceFile(ruta, leer(ruta) ?? "", ts.ScriptTarget.Latest, true, ruta.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const m = { ruta, propias: new Map(), importadas: new Map(), exportadas: new Map(), estrellas: [] };
    const anotar = (patron, nodo) => {
      if (ts.isIdentifier(patron)) m.propias.set(patron.text, nodo);
      else for (const e of patron.elements) if (!ts.isOmittedExpression(e)) anotar(e.name, nodo);
    };
    for (const s of fuente.statements) {
      if (ts.isImportDeclaration(s) && s.importClause && !s.importClause.isTypeOnly) {
        const de = resolver(ruta, s.moduleSpecifier.text);
        if (!de) continue;
        const { name, namedBindings } = s.importClause;
        if (name) m.importadas.set(name.text, { de, nombre: "default" });
        if (namedBindings && ts.isNamespaceImport(namedBindings)) m.importadas.set(namedBindings.name.text, { de, nombre: "*" });
        else for (const e of namedBindings?.elements ?? []) if (!e.isTypeOnly) m.importadas.set(e.name.text, { de, nombre: (e.propertyName ?? e.name).text });
      } else if (ts.isExportDeclaration(s) && !s.isTypeOnly) {
        const de = s.moduleSpecifier ? resolver(ruta, s.moduleSpecifier.text) : ruta;
        if (!de) continue;
        if (!s.exportClause) m.estrellas.push(de);
        else if (ts.isNamedExports(s.exportClause)) for (const e of s.exportClause.elements) m.exportadas.set(e.name.text, { de, nombre: (e.propertyName ?? e.name).text });
      } else if (ts.isVariableStatement(s)) for (const d of s.declarationList.declarations) anotar(d.name, d);
      else if ((ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s)) && (s.name || s.modifiers?.some((x) => x.kind === ts.SyntaxKind.DefaultKeyword))) {
        if (s.name) m.propias.set(s.name.text, s);
        if (s.modifiers?.some((x) => x.kind === ts.SyntaxKind.DefaultKeyword)) m.propias.set("default", s);
      } else if (ts.isExportAssignment(s)) m.propias.set("default", s);
    }
    modulos.set(ruta, m);
    return m;
  }

  return function llamadasDe(ruta, entrada = "GET") {
    const deRpc = new Set(), textos = new Set(), ilegibles = [], vistos = new Set();
    const pendientes = [];

    /** Sigue un nombre hasta su declaración; `true` si la encontró. */
    function seguir(archivo, nombre, porEstrella = new Set()) {
      const m = modulo(archivo);
      if (nombre === "*") {
        for (const n of [...m.propias.keys(), ...m.exportadas.keys()]) seguir(archivo, n);
        for (const de of m.estrellas) if (!porEstrella.has(de)) seguir(de, "*", porEstrella.add(de));
        return true;
      }
      const nodo = m.propias.get(nombre);
      if (nodo) {
        if (!vistos.has(nodo)) vistos.add(nodo), pendientes.push({ m, nodo });
        return true;
      }
      const otra = m.importadas.get(nombre) ?? m.exportadas.get(nombre);
      if (otra) return otra.de === archivo && otra.nombre === nombre ? false : seguir(otra.de, otra.nombre);
      return m.estrellas.some((de) => !porEstrella.has(de) && seguir(de, nombre, porEstrella.add(de)));
    }

    /** El nombre escrito en el primer argumento de `.rpc(…)`: un texto, los dos lados de un `a ? "x" : "y"`, o nada que leer aquí. */
    function anotarRpc(m, arg) {
      while (arg && (ts.isAsExpression(arg) || ts.isParenthesizedExpression(arg) || ts.isSatisfiesExpression(arg) || ts.isNonNullExpression(arg))) arg = arg.expression;
      if (!arg) return;
      if (ts.isStringLiteralLike(arg)) deRpc.add(arg.text);
      else if (ts.isConditionalExpression(arg)) anotarRpc(m, arg.whenTrue), anotarRpc(m, arg.whenFalse);
      else if (ts.isTemplateExpression(arg) || ts.isBinaryExpression(arg)) ilegibles.push(`${m.ruta}: .rpc(${arg.getText().slice(0, 60)})`);
      // Una variable, una constante o un parámetro: su texto está en el código que se sigue y sale en `textos`.
    }

    function mirar(m, nodo) {
      if (ts.isTypeNode(nodo) || ts.isTypeAliasDeclaration(nodo) || ts.isInterfaceDeclaration(nodo)) return;
      if (ts.isStringLiteralLike(nodo) && FORMA_DE_NOMBRE.test(nodo.text)) textos.add(nodo.text);
      if (ts.isCallExpression(nodo)) {
        if (ts.isPropertyAccessExpression(nodo.expression) && nodo.expression.name.text === "rpc") anotarRpc(m, nodo.arguments[0]);
        if (nodo.expression.kind === ts.SyntaxKind.ImportKeyword && nodo.arguments[0] && ts.isStringLiteralLike(nodo.arguments[0])) {
          const de = resolver(m.ruta, nodo.arguments[0].text);
          if (de) seguir(de, "*");
        }
      }
      if (ts.isPropertyAccessExpression(nodo)) {
        // `lib.funcion` de un `import * as lib`: solo esa; de lo demás, `x.nombre` no nombra una declaración.
        const espacio = ts.isIdentifier(nodo.expression) ? m.importadas.get(nodo.expression.text) : undefined;
        if (espacio?.nombre === "*") seguir(espacio.de, nodo.name.text);
        else mirar(m, nodo.expression);
        return;
      }
      if (ts.isPropertyAssignment(nodo)) {
        if (ts.isComputedPropertyName(nodo.name)) mirar(m, nodo.name);
        mirar(m, nodo.initializer);
        return;
      }
      if (ts.isIdentifier(nodo)) seguir(m.ruta, nodo.text);
      ts.forEachChild(nodo, (hijo) => mirar(m, hijo));
    }

    if (!seguir(ruta, entrada)) return null;
    while (pendientes.length) {
      const { m, nodo } = pendientes.pop();
      mirar(m, nodo);
    }
    return { deRpc: [...deRpc].sort(), textos: [...textos].sort(), ilegibles };
  };
}
