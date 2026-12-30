#!/usr/bin/env node
/**
 * Los selectores que hacen rehacer la página (ADR-0778). Definición única: la usa `lib/fluidez-selectores.test.ts` y esta misma
 * lista por consola (`pnpm --filter web fluidez:selectores`).
 *
 * EL PROBLEMA. Cuando algo cambia en la página, el navegador decide a qué elementos volver a calcularles el estilo. Con `:has()` esa
 * cuenta se hace con atajos, y dos formas de escribir un selector le quitan el atajo y lo obligan a rehacer la página ENTERA:
 *
 *   1. `[style]` en un selector. Desde que un selector mira el atributo `style` dentro de un `:has()`, cada estilo escrito desde código
 *      (`el.style.transform = …`, que es como una hoja sigue al dedo y como el menú ubica su marca) cuenta como «cambió algo que un
 *      :has() mira». Medido en Chromium a 375 px: 680 de 692 elementos por cada escritura; sin la regla, 1 o 2.
 *
 *   2. Un `:has()` que NO está en el último tramo del selector, seguido de un último tramo que no nombra nada propio:
 *      `.tarjeta:has(> .toque) > *`, `.fila:has(.x) > :not(.y)`. El navegador guarda UNA sola lista, compartida por todos los `:has()`
 *      de la página, de «a quién hay que rehacer cuando un :has() cambia de respuesta». Un último tramo sin clase, id ni atributo mete
 *      en esa lista «todo lo que haya debajo», y como <html> y <body> también tienen reglas con `:has()`, «debajo» es la página
 *      entera: abrir un grupo del menú (`aria-expanded`), abrir una hoja (`aria-hidden`) o enfocar un campo la rehacía completa.
 *      Un último tramo que solo nombra una etiqueta (`span`, `button`) no llega a tanto, pero alcanza a todos los de esa etiqueta.
 *
 * QUÉ SE PIDE. Ningún selector mira `[style]`. Y si un `:has()` va antes del último tramo, el último tramo nombra una clase, un id o
 * un atributo (fuera de un `:not()`). Lo que de verdad necesita la forma ancha lo dice justo arriba:
 * `/* has-ancho: <por qué, 10 letras o más> *\/`.
 *
 * CÓMO SE ARREGLA casi siempre: que lo diga quien lo sabe (el componente pone una clase y el selector ya no necesita `:has()`), o
 * llevar el `:has()` al último tramo (`.padre > :not(:only-child)` en vez de `.padre:has(> :nth-child(2)) > *`).
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Corta `texto` por `separador` solo fuera de paréntesis, corchetes y comillas. */
function cortarAfuera(texto, esCorte) {
  const partes = [];
  let hondo = 0;
  let comilla = "";
  let desde = 0;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (comilla) {
      if (c === "\\") i++;
      else if (c === comilla) comilla = "";
      continue;
    }
    if (c === '"' || c === "'") comilla = c;
    else if (c === "\\") i++;
    else if (c === "(" || c === "[") hondo++;
    else if (c === ")" || c === "]") hondo--;
    else if (hondo === 0 && esCorte(c)) {
      partes.push(texto.slice(desde, i));
      desde = i + 1;
    }
  }
  partes.push(texto.slice(desde));
  return partes;
}

/** Los tramos (compuestos) de un selector: lo que queda entre combinadores (espacio, `>`, `+`, `~`) de primer nivel. */
export function tramos(selector) {
  return cortarAfuera(selector.trim(), (c) => c === " " || c === ">" || c === "+" || c === "~" || c === "\n" || c === "\t")
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Quita de un tramo cada `:nombre(…)` de la lista, con su contenido. Devuelve lo que queda y lo que había dentro. */
function sacarFunciones(tramo, nombres) {
  let resto = "";
  const dentro = [];
  for (let i = 0; i < tramo.length; i++) {
    const m = /^:(-?[a-z-]+)\(/.exec(tramo.slice(i));
    if (m && tramo[i - 1] !== "\\") {
      let hondo = 1;
      let j = i + m[0].length;
      for (; j < tramo.length && hondo > 0; j++) {
        if (tramo[j] === "\\") j++;
        else if (tramo[j] === "(") hondo++;
        else if (tramo[j] === ")") hondo--;
      }
      if (nombres.includes(m[1])) dentro.push({ nombre: m[1], texto: tramo.slice(i + m[0].length, j - 1) });
      else resto += tramo.slice(i, j).replace(/\([\s\S]*\)$/, "()"); // otra función (:nth-child, :not…): no aporta rasgos
      i = j - 1;
      continue;
    }
    resto += tramo[i];
  }
  return { resto, dentro };
}

/**
 * Qué nombra un tramo: `propio` si trae una clase, un id o un atributo fuera de `:not()`; `etiqueta` si solo trae una etiqueta;
 * `nada` si no trae ninguna de las dos (`*`, `:not(.x)`, `:nth-child(2)`). `:is()` y `:where()` valen lo que su opción más floja:
 * el navegador tiene que cubrirlas todas.
 */
export function queNombra(tramo) {
  const sinElemento = tramo.replace(/::[a-z-]+(\([^)]*\))?/g, "");
  const { resto, dentro } = sacarFunciones(sinElemento, ["is", "where", "matches", "-webkit-any"]);
  const limpio = resto.replace(/\\./g, "x");
  if (/[.#][\w-]/.test(limpio) || /\[[^\]]+\]/.test(limpio)) return "propio";
  // <html>, <body> y <main> hay uno solo por página: nombrarlos es tan preciso como una clase.
  if (/^(html|body|main)(?![\w-])/.test(limpio)) return "propio";
  const etiqueta = /^[a-zA-Z][\w-]*/.test(limpio);
  let peor = etiqueta ? "etiqueta" : "nada";
  if (dentro.length === 0) return peor;
  // Sin rasgo propio afuera: manda la opción más floja de cada `:is()` (si hay etiqueta afuera, ya es al menos «etiqueta»).
  const orden = { nada: 0, etiqueta: 1, propio: 2 };
  let deLasOpciones = "propio";
  for (const f of dentro) {
    for (const opcion of cortarAfuera(f.texto, (c) => c === ",")) {
      const t = tramos(opcion);
      const q = t.length ? queNombra(t[t.length - 1]) : "nada";
      if (orden[q] < orden[deLasOpciones]) deLasOpciones = q;
    }
  }
  return orden[deLasOpciones] > orden[peor] ? deLasOpciones : peor;
}

/**
 * Recorre una hoja de estilos (a mano, sin dependencias: sigue las llaves y salta comentarios y textos) y devuelve cada selector con
 * su línea, las @-reglas que lo envuelven y el comentario pegado arriba.
 */
function selectoresDe(css) {
  const salida = [];
  const pila = [];
  let prelude = "";
  let lineaDelPrelude = 0;
  let comentarioPrevio = "";
  let linea = 1;
  const reiniciar = () => {
    prelude = "";
    comentarioPrevio = "";
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const fin = css.indexOf("*/", i + 2);
      const texto = css.slice(i, fin < 0 ? css.length : fin + 2);
      linea += (texto.match(/\n/g) ?? []).length;
      if (prelude.trim() === "") comentarioPrevio = texto;
      i = fin < 0 ? css.length : fin + 1;
      continue;
    }
    if (c === '"' || c === "'") {
      const fin = css.indexOf(c, i + 1);
      const texto = css.slice(i, fin < 0 ? css.length : fin + 1);
      linea += (texto.match(/\n/g) ?? []).length;
      prelude += texto;
      i = fin < 0 ? css.length : fin;
      continue;
    }
    if (c === "{") {
      const p = prelude.trim().replace(/\s+/g, " ");
      const enFotogramas = pila.some((x) => /^@(-\w+-)?keyframes\b/.test(x));
      if (p && !p.startsWith("@") && !enFotogramas) {
        for (const selector of cortarAfuera(p, (ch) => ch === ",")) {
          const s = selector.trim();
          if (s) salida.push({ linea: lineaDelPrelude, selector: s, envoltorio: pila.filter((x) => x.startsWith("@")), comentario: comentarioPrevio });
        }
      }
      pila.push(p);
      reiniciar();
      continue;
    }
    if (c === "}") {
      pila.pop();
      reiniciar();
      continue;
    }
    if (c === ";") {
      reiniciar();
      continue;
    }
    if (c === "\n") linea++;
    if (prelude.trim() === "" && !/\s/.test(c)) lineaDelPrelude = linea;
    prelude += c;
  }
  return salida;
}

const EXENTO = /has-ancho:\s*\S[^*]{9,}/;

/**
 * Lo que una hoja de estilos tiene de las dos formas: `{ linea, selector, motivo }`, con motivo `style` (mira el atributo `style`),
 * `todo` (el último tramo no nombra nada: rehace la página entera) o `etiqueta` (solo nombra una etiqueta: alcanza a todas).
 */
export function selectoresQueRehacen(css) {
  const hallados = [];
  for (const { linea, selector, comentario, envoltorio } of selectoresDe(css)) {
    // Lo que solo vale al imprimir no entra a la cuenta de la pantalla: el navegador ni lo carga hasta que se imprime.
    if (envoltorio.some((x) => /^@media\s+print\b/.test(x))) continue;
    if (/\[\s*style\s*([~|^$*]?=|\])/.test(selector)) {
      hallados.push({ linea, selector, motivo: "style" });
      continue;
    }
    if (!selector.includes(":has(")) continue;
    const t = tramos(selector);
    if (t.length < 2 || !t.slice(0, -1).some((x) => x.includes(":has("))) continue;
    if (EXENTO.test(comentario)) continue;
    const q = queNombra(t[t.length - 1]);
    if (q === "nada") hallados.push({ linea, selector, motivo: "todo" });
    else if (q === "etiqueta") hallados.push({ linea, selector, motivo: "etiqueta" });
  }
  return hallados;
}

/** Lo mismo en una clase de Tailwind escrita en un componente: una variante a mano que mira `[style]`. */
function clasesQueMiranStyle(fuente) {
  const hallados = [];
  const lineas = fuente.split("\n");
  lineas.forEach((texto, i) => {
    for (const m of texto.matchAll(/[\w:-]*\[[^\s"'`]*\[style[^\s"'`]*/g)) hallados.push({ linea: i + 1, selector: m[0], motivo: "style" });
  });
  return hallados;
}

function archivos(dir, extensiones, salida = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const ruta = join(dir, e.name);
    if (e.isDirectory()) archivos(ruta, extensiones, salida);
    else if (extensiones.some((x) => e.name.endsWith(x))) salida.push(ruta);
  }
  return salida;
}

/** Todo lo que hay hoy en el ERP: las hojas de `app/` y las clases de `app/` y `components/`. */
export function revisarElErp(raiz = join(dirname(fileURLToPath(import.meta.url)), "..")) {
  const hallados = [];
  for (const ruta of archivos(join(raiz, "app"), [".css"])) {
    for (const h of selectoresQueRehacen(readFileSync(ruta, "utf8"))) hallados.push({ archivo: relative(raiz, ruta), ...h });
  }
  for (const carpeta of ["app", "components"]) {
    for (const ruta of archivos(join(raiz, carpeta), [".tsx"])) {
      for (const h of clasesQueMiranStyle(readFileSync(ruta, "utf8"))) hallados.push({ archivo: relative(raiz, ruta), ...h });
    }
  }
  return hallados;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const hallados = revisarElErp();
  const decir = { style: "mira [style]", todo: "rehace la página entera", etiqueta: "alcanza a toda una etiqueta (deuda de antes de la regla)" };
  for (const h of hallados) console.log(`${h.archivo}:${h.linea}  ${decir[h.motivo]}\n    ${h.selector}`);
  // Solo lo que rehace la página entera corta: lo que alcanza a una etiqueta es la deuda que cuenta `lib/fluidez-selectores.test.ts`.
  const graves = hallados.filter((h) => h.motivo !== "etiqueta").length;
  console.log(`\n${graves} que rehacen la página entera · ${hallados.length - graves} que alcanzan a toda una etiqueta.`);
  process.exit(graves ? 1 : 0);
}
