import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// El cableado de las reglas de Recibir ▸ Contar, leído del código fuente. Las reglas puras tienen su prueba (`contadorDeParada`, `conservaLaCifra`,
// `celdaVecina`), pero si alguien reescribe a mano las líneas que las llaman, esas pruebas siguen en verde y la pantalla vuelve a cortar una cifra a medio
// escribir o a pisar el conteo de otra prenda. Estas pruebas fallan si eso pasa.
//
// Contrato. PROMETE: (a) Enter en una talla va a la casilla vecina de la MISMA prenda y nunca abre otra; (b) al pasar la última, el cursor sale de las tallas
// por `alTerminar`; (c) la fila de la lista pregunta `conservaLaCifra` con la fila activa, la casilla de una talla y el botón principal, y entonces hace
// `preventDefault`; (d) la fila dibuja el número con `contadorDeParada`. NO PROMETE: que la pantalla se comporte así (eso se ve en el navegador); solo que las
// líneas siguen ahí.

const raiz = join(__dirname, "..", "components", "recepcion-conteo");

/** El código sin sus comentarios, que nombran las reglas sin llamarlas. */
function sinComentarios(ts: string): string {
  return ts.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

const fuente = (archivo: string): string => sinComentarios(readFileSync(join(raiz, archivo), "utf8"));

/** Una función de nivel superior entera: desde su `function` hasta la siguiente. Vacío si no está. */
function funcion(ts: string, nombre: string): string {
  const inicio = ts.indexOf(`function ${nombre}(`);
  if (inicio < 0) return "";
  const fin = ts.indexOf("\nfunction ", inicio + 1);
  return ts.slice(inicio, fin < 0 ? undefined : fin);
}

/** El bloque `{ … }` que abre la primera llave después de `ancla`, con sus llaves anidadas. `null` si el ancla no está. */
function bloqueDesde(ts: string, ancla: string | RegExp): string | null {
  const m = typeof ancla === "string" ? { index: ts.indexOf(ancla), largo: ancla.length } : (() => { const r = ancla.exec(ts); return { index: r ? r.index : -1, largo: r ? r[0].length : 0 }; })();
  if (m.index < 0) return null;
  const inicio = ts.indexOf("{", m.index + m.largo - 1);
  if (inicio < 0) return null;
  let profundidad = 0;
  for (let i = inicio; i < ts.length; i++) {
    if (ts[i] === "{") profundidad++;
    else if (ts[i] === "}" && --profundidad === 0) return ts.slice(inicio, i + 1);
  }
  return null;
}

describe("cómo se leen las líneas vigiladas", () => {
  it("toma el bloque con sus llaves anidadas y nada más", () => {
    expect(bloqueDesde("a={() => { if (x) { y(); } }} b={() => { z(); }}", "a={() =>")).toBe("{ if (x) { y(); } }");
    expect(bloqueDesde("nada", "a={")).toBeNull();
  });
  it("no toma por código lo que solo se menciona en un comentario", () => {
    expect(sinComentarios("// celdaVecina(columnas)\n  x();\n/* select() */ y(); {/* .rl-mod */}")).not.toMatch(/celdaVecina|select|rl-mod/);
  });
});

describe("Enter en una talla: se queda en la prenda que se cuenta", () => {
  const alTeclear = bloqueDesde(fuente("mesa/TableroDeTallas.tsx"), "function alTeclear(e: KeyboardEvent<HTMLInputElement>, id: string)") ?? "";

  it("(a) pide la casilla vecina a celdaVecina y no elige otra prenda", () => {
    expect(alTeclear, "no se encontró alTeclear en TableroDeTallas.tsx").not.toBe("");
    expect(alTeclear).toMatch(/celdaVecina\(columnas, id, mov\)/);
    expect(alTeclear).not.toMatch(/onElegir|siguientePendiente|primeroPorContar/);
  });

  it("(b) pasada la última talla, sale por alTerminar solo con Enter hacia adelante", () => {
    expect(alTeclear).toMatch(/if \(e\.key === "Enter" && mov\.sentido === 1\) alTerminar\(\);/);
  });
});

describe("tocar la fila del modelo que se cuenta no corta la cifra", () => {
  const fila = funcion(fuente("mesa/ListaDeLaMesa.tsx"), "FilaDeParada");

  it("(c) la fila pregunta conservaLaCifra con la fila activa, la casilla de una talla y el botón principal, y hace preventDefault", () => {
    const alPresionar = bloqueDesde(fila, "onMouseDown={(e) =>") ?? "";
    expect(alPresionar, "la fila ya no tiene su onMouseDown").not.toBe("");
    const pregunta = bloqueDesde(alPresionar, "conservaLaCifra(") ?? "";
    expect(pregunta).toMatch(/filaActiva:\s*activa\b/);
    expect(pregunta).toMatch(/matches\("input\[data-variante\]"\)/);
    expect(fuente("mesa/TableroDeTallas.tsx"), "la casilla de una talla ya no lleva data-variante").toMatch(/<input[\s\S]{0,240}?data-variante=\{v\.id\}/);
    expect(pregunta).toMatch(/botonPrincipal:\s*e\.button\s*===\s*0/);
    expect(alPresionar.slice(alPresionar.indexOf("conservaLaCifra("))).toMatch(/\)\s*\)\s*e\.preventDefault\(\)/);
  });
});

describe("una sola regla para el número del contador", () => {
  it("(d) la fila lo dibuja con contadorDeParada, sin calcularlo a mano", () => {
    const fila = funcion(fuente("mesa/ListaDeLaMesa.tsx"), "FilaDeParada");
    expect(fila).toMatch(/const contadas = contadorDeParada\(p\);/);
    expect(fila).not.toMatch(/\.contadas\s*:\s*sinIdentificarDelGrupo/);
  });
});

// Auditoría 2026-11-15: tres cableados que dejaban cerrar o contar lo que la base no tenía.
describe("lo que la base no tiene guardado no se cierra ni se cuenta de un toque", () => {
  it("(f) el cierre se frena con una línea cuyo guardado falló, no solo con una que está viajando", () => {
    const cerrar = fuente("CerrarElEnvio.tsx");
    expect(cerrar).toMatch(/const espera = esperandoGuardar \|\| sinGuardar > 0 \|\| /);
    // El camino que cierra y el botón preguntan lo mismo.
    expect(cerrar).toMatch(/if \(espera\) return;\s*setGuardando\(true\);/);
    expect(cerrar).toMatch(/disabled=\{espera\}/);
    expect(cerrar).not.toMatch(/disabled=\{esperandoGuardar\}/);
  });

  it("(g) la versión del envío es la más alta que se conoce: reabrir y volver a cerrar en la misma visita no manda la vieja", () => {
    const pantalla = fuente("RecibirContando.tsx");
    expect(pantalla).toMatch(/const version = Math\.max\(apertura\?\.version \?\? 0, detalle\.version\);/);
    expect(pantalla).not.toMatch(/apertura\?\.version \?\? detalle\.version/);
  });

  it("(h) la fila no ofrece «Llegaron las N» en una prenda por definir: la base rechaza ese conteo", () => {
    const fila = funcion(fuente("mesa/ListaDeLaMesa.tsx"), "FilaDeParada");
    expect(fila).toMatch(/const porDefinir = !!cat && esCategoriaPorDefinir\(cat\);/);
    expect(fila).toMatch(/const llegaron = !porDefinir && /);
  });
});

describe("la galería «¿Esta prenda ya existe?» no toma un corte por «no hay ninguna»", () => {
  it("(i) en todas las marcas pide la búsqueda CON su error, para decir «No se pudo buscar» y no ofrecer «Crearla como nueva»", () => {
    const galeria = sinComentarios(readFileSync(join(raiz, "..", "recepcion-envio", "ElegirPrendaExistente.tsx"), "utf8"));
    expect(galeria).toMatch(/await buscarParecidasEnTodasLasMarcas\(categoria\.id, busqueda\)/);
    expect(galeria).not.toMatch(/error:\s*null\s*\}\)\)/);
  });
});
