// Los niveles de stock de la tienda, aparte del catálogo (ADR-0760).
//
// El catálogo y el probador son lecturas caras (cientos de KB; el precio y la campaña de cada prenda) y casi todo lo que traen no cambia
// con una venta: lo único que una venta puede mover es el nivel de stock («hay», «quedan 2», «última», «no hay»). Por eso la tienda guarda
// la lectura cara mientras no cambie nada de lo demás, y el stock lo pone al día con `retail.tienda_niveles(sede)`, que es chica y barata:
//   { sede, sedes: [id…], prendas: { "<id>": { n: [todas, tienda 1, …], c: { "<color>": [todas, tienda 1, …] } } } }
// Cada lista va en el orden de `sedes` y cada cifra ya es un nivel (0 a 3 o "hay"). Una prenda o un color que no aparece no tiene nada
// libre en ninguna tienda de la web.
//
// Aquí no hay nada de Next ni de la base: recibe el JSON crudo de las dos lecturas y devuelve el JSON crudo del catálogo (o del probador)
// tal como lo arma `retail.tienda_catalogo` (o `tienda_probador`) en ese momento. Se interpreta después, como siempre. Lógica pura, con su
// prueba al lado; que lo armado sea IGUAL a lo que arma la base lo prueba `scripts/pruebas/tienda_huellas.mjs` contra Postgres.

type Lista = readonly unknown[];
type NivelesLeidos = { sedes: readonly string[]; prendas: Readonly<Record<string, unknown>> };

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** Lo que devuelve `retail.tienda_niveles(sede)`, o `null` si no tiene la forma esperada. */
function leerNiveles(dato: unknown): NivelesLeidos | null {
  if (!esObjeto(dato) || !Array.isArray(dato.sedes) || !dato.sedes.every((s) => typeof s === "string") || !esObjeto(dato.prendas)) return null;
  return { sedes: dato.sedes as string[], prendas: dato.prendas };
}

/** Sin los niveles no se sabe cuánto hay: mejor que la lectura falle (la página dice que no se pudo cargar y se reintenta) que mostrar el
 *  stock de cuando se armó la copia guardada. */
function nivelesOError(dato: unknown): NivelesLeidos {
  const niveles = leerNiveles(dato);
  if (!niveles) throw new Error("los niveles de stock llegaron con una forma inesperada");
  return niveles;
}

/** `[todas, tienda 1, …]` como lo escribe la base en cada prenda: `{ total, sedes: { <id>: nivel } }`. Sin lista, nada libre: todo en 0. */
function stockDe(lista: Lista | null, sedes: readonly string[]): { total: unknown; sedes: Record<string, unknown> } {
  return { total: lista?.[0] ?? 0, sedes: Object.fromEntries(sedes.map((id, i) => [id, lista?.[i + 1] ?? 0])) };
}

const listaDe = (x: unknown): Lista | null => (Array.isArray(x) ? x : null);

/**
 * El catálogo guardado (`retail.tienda_catalogo`), con el stock de cada prenda puesto al día desde los niveles. Lo demás no se toca. Un
 * catálogo sin forma se devuelve tal cual (quien lo interpreta dirá que no se pudo cargar); unos niveles sin forma son un fallo.
 */
export function catalogoConNiveles(catalogo: unknown, nivelesCrudos: unknown): unknown {
  if (!esObjeto(catalogo) || !Array.isArray(catalogo.prendas)) return catalogo;
  const niveles = nivelesOError(nivelesCrudos);
  return {
    ...catalogo,
    prendas: catalogo.prendas.map((prenda: unknown) => {
      if (!esObjeto(prenda) || typeof prenda.id !== "string") return prenda;
      const suya = niveles.prendas[prenda.id];
      return { ...prenda, stock: stockDe(esObjeto(suya) ? listaDe(suya.n) : null, niveles.sedes) };
    }),
  };
}

/**
 * Lo del probador guardado (`retail.tienda_probador`), con el stock de cada COLOR de cada prenda puesto al día desde los niveles.
 * Lo demás (largo, recortes, precio de cada color, con qué combina) no se toca.
 */
export function probadorConNiveles(probador: unknown, nivelesCrudos: unknown): unknown {
  if (!esObjeto(probador) || !Array.isArray(probador.prendas)) return probador;
  const niveles = nivelesOError(nivelesCrudos);
  return {
    ...probador,
    prendas: probador.prendas.map((prenda: unknown) => {
      if (!esObjeto(prenda) || typeof prenda.id !== "string" || !Array.isArray(prenda.colores)) return prenda;
      const suya = niveles.prendas[prenda.id];
      const porColor = esObjeto(suya) && esObjeto(suya.c) ? suya.c : {};
      return {
        ...prenda,
        colores: prenda.colores.map((color: unknown) =>
          esObjeto(color) && typeof color.codigo === "string" ? { ...color, stock: stockDe(listaDe(porColor[color.codigo]), niveles.sedes) } : color,
        ),
      };
    }),
  };
}
