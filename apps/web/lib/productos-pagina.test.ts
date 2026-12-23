import { describe, expect, it, vi } from "vitest";
import { leerFilasYFacetas } from "./productos-pagina";
import { leerFacetas } from "./productos-facetas";

// Lo que la base responde, igual por los dos caminos: las filas de `fn_productos_listado` y el JSON de `fn_productos_facetas`.
const FILAS = [
  { total_productos: 2, producto_id: "p-blusa", variante_id: "v-blusa-s", referencia: "Blusa Emma", precio: 79.9 },
  { total_productos: 2, producto_id: "p-blusa", variante_id: "v-blusa-m", referencia: "Blusa Emma", precio: 84.9 },
  { total_productos: 2, producto_id: "p-falda", variante_id: "v-falda", referencia: "Falda Renata", precio: 59.9 },
];
const FACETAS = {
  total: 2,
  facetas: { estado: { activo: 2, descontinuado: 1 }, categoria: { "c-blusas": 1, sin: 1 }, disponibilidad: { sin_red: 0 } },
  precio: { min: 59.9, max: 84.9 },
  tramos: [{ desde: null, hasta: 70, n: 1 }],
};
const FILTROS = { p_busqueda: "emma", p_estado: "activo", p_ubicacion_id: "u-tru", p_colores: ["BEI"] };
const PAGINADO = { orden: "precio_asc", pagina: 2, porPagina: 20 };
const DE_LA_LISTA = { ...FILTROS, p_orden: "precio_asc", p_pagina: 2, p_por_pagina: 20 };

const NO_EXISTE = { data: null, error: { code: "PGRST202", message: "Could not find the function retail.fn_productos_pagina" } };

/** Un `supabase.rpc(...)` de mentira: responde lo que se le diga por nombre de función y anota cada llamada. */
function cliente(respuestas: Record<string, { data: unknown; error: unknown }>) {
  const rpc = vi.fn<(nombre: string, args: object) => Promise<unknown>>(async (nombre) => respuestas[nombre] ?? NO_EXISTE);
  return { rpc };
}
const leer = (c: ReturnType<typeof cliente>, paginado: { orden?: string; pagina: number; porPagina: number } = PAGINADO) =>
  leerFilasYFacetas(c as never, FILTROS, paginado);

describe("leerFilasYFacetas: la lista y sus conteos, en un viaje", () => {
  it("pide UNA función, con los filtros y lo de la lista, y devuelve las filas y los conteos ya leídos", async () => {
    const c = cliente({ fn_productos_pagina: { data: { listado: FILAS, facetas: FACETAS }, error: null } });
    const leido = await leer(c);
    expect(c.rpc).toHaveBeenCalledTimes(1);
    expect(c.rpc).toHaveBeenCalledWith("fn_productos_pagina", DE_LA_LISTA);
    expect(leido).toEqual({ filas: FILAS, facetas: leerFacetas(FACETAS) });
    expect(leido.facetas?.facetas.estado).toEqual({ activo: 2, descontinuado: 1 });
  });

  it("sin orden elegido no manda `p_orden` (la base ordena por referencia, como siempre)", async () => {
    const c = cliente({ fn_productos_pagina: { data: { listado: [], facetas: FACETAS }, error: null } });
    await leer(c, { pagina: 1, porPagina: 20 });
    expect(c.rpc).toHaveBeenCalledWith("fn_productos_pagina", { ...FILTROS, p_pagina: 1, p_por_pagina: 20 });
  });
});

describe("leerFilasYFacetas: si la función nueva no entrega, la pantalla pide las dos de antes y recibe lo mismo", () => {
  const LAS_DOS = { fn_productos_listado: { data: FILAS, error: null }, fn_productos_facetas: { data: FACETAS, error: null } };

  it("la base todavía no la tiene (web publicada antes de pegar la migración): mismas filas y mismos conteos que por el viaje único", async () => {
    const porElViaje = await leer(cliente({ fn_productos_pagina: { data: { listado: FILAS, facetas: FACETAS }, error: null } }));
    const c = cliente(LAS_DOS);
    const porLasDos = await leer(c);
    expect(porLasDos).toEqual(porElViaje);
    // La lista recibe lo que recibía (filtros, orden y página) y los conteos solo los filtros: no paginan ni ordenan.
    expect(c.rpc.mock.calls).toEqual([
      ["fn_productos_pagina", DE_LA_LISTA],
      ["fn_productos_listado", DE_LA_LISTA],
      ["fn_productos_facetas", FILTROS],
    ]);
  });

  it.each([
    ["se le quitó el permiso (la forma de volver atrás sin publicar)", { data: null, error: { code: "42501", message: "permission denied" } }],
    ["se pasó de tiempo", { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }],
    ["devolvió algo que no es el sobre", { data: { listado: "no es una lista", facetas: FACETAS }, error: null }],
  ])("%s: también", async (_caso, respuesta) => {
    const c = cliente({ ...LAS_DOS, fn_productos_pagina: respuesta });
    expect(await leer(c)).toEqual({ filas: FILAS, facetas: leerFacetas(FACETAS) });
    expect(c.rpc).toHaveBeenCalledTimes(3);
  });

  it("por las dos de antes, los conteos pueden faltar (opciones sin número) y la lista sigue", async () => {
    const c = cliente({ ...LAS_DOS, fn_productos_facetas: { data: null, error: { code: "57014", message: "se pasó de tiempo" } } });
    expect(await leer(c)).toEqual({ filas: FILAS, facetas: null });
  });

  it("por las dos de antes, sin la lista la pantalla no se dibuja: el error sube con su causa, como antes", async () => {
    const c = cliente({ ...LAS_DOS, fn_productos_listado: { data: null, error: { message: "Sin acceso al catálogo" } } });
    await expect(leer(c)).rejects.toThrow("No se pudo leer el catálogo de productos: Sin acceso al catálogo");
  });
});
