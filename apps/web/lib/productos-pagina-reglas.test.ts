import { describe, expect, it } from "vitest";
import { agruparFilasDelListado, partesDeLaPagina, type FilaListado } from "./productos-pagina-reglas";

// Tres filas como las entrega `fn_productos_listado`: una prenda con dos variantes (una sin foto, sin costo a la vista y sin códigos) y
// otra con una. El total (41) viene repetido en cada fila.
const fila = (cambios: Partial<Record<keyof FilaListado, unknown>>): FilaListado =>
  ({
    total_productos: 41,
    producto_id: "p-blusa",
    referencia: "Blusa Emma",
    codigo: "BLU-0001",
    categoria_id: "c-blusas",
    categoria_nombre: "Blusas",
    estado: "activo",
    stock_minimo: 4,
    stock_total: 17,
    demanda_diaria: 0.3333333333333333,
    lead_time_dias: 14,
    punto_reorden: 9,
    reponer_de_proveedor: false,
    variante_id: "v-blusa-s",
    variante_codigo: "BLU-0001-BEI-S",
    sku: "SKU-1",
    talla: "S",
    color_codigo: "BEI",
    color_nombre: "Beige",
    color_hex: "#e8dcc8",
    foto_url: "https://fotos.example/blusa-beige.jpg",
    precio: 79.9,
    costo: 31.5,
    activo: true,
    codigos_barras: ["7750000000017"],
    marca_id: "m-cayla",
    marca_nombre: "CAYLA",
    proveedor_id: "pr-uno",
    proveedor_nombre: "Proveedor Uno",
    ...cambios,
  }) as FilaListado;

const FILAS: FilaListado[] = [
  fila({}),
  fila({ variante_id: "v-blusa-m", variante_codigo: "BLU-0001-BEI-M", sku: "SKU-2", talla: "M", foto_url: null, precio: "84.90", costo: null, activo: false, codigos_barras: null }),
  fila({
    producto_id: "p-falda",
    referencia: "Falda Renata",
    codigo: null,
    categoria_id: null,
    categoria_nombre: null,
    estado: "descontinuado",
    stock_minimo: null,
    stock_total: 0,
    demanda_diaria: "0",
    lead_time_dias: "21.5",
    punto_reorden: 0,
    reponer_de_proveedor: true,
    variante_id: "v-falda",
    variante_codigo: null,
    sku: "",
    talla: null,
    color_nombre: null,
    color_hex: null,
    marca_nombre: null,
    proveedor_nombre: null,
  }),
];
const FACETAS = { total: 41, facetas: { estado: { activo: 40, descontinuado: 1 } }, precio: { min: 59.9, max: 129.9 }, tramos: [] };

describe("partesDeLaPagina: el sobre de fn_productos_pagina trae las dos respuestas de antes", () => {
  it("las filas son las del listado, tal cual y en su orden, y los conteos van sin tocar", () => {
    const partes = partesDeLaPagina({ data: { listado: FILAS, facetas: FACETAS }, error: null });
    expect(partes).toEqual({ filas: FILAS, facetas: FACETAS });
    expect(partes?.filas).toBe(FILAS);
    expect(partes?.facetas).toBe(FACETAS);
  });

  it("una página sin filas es una respuesta buena (la página que ya no existe), no un fallo", () => {
    expect(partesDeLaPagina({ data: { listado: [], facetas: FACETAS }, error: null })).toEqual({ filas: [], facetas: FACETAS });
  });

  it("si el sobre no trae conteos, van nulos: la pantalla los lee como «no se pudo» y sigue", () => {
    expect(partesDeLaPagina({ data: { listado: FILAS }, error: null })).toEqual({ filas: FILAS, facetas: null });
  });

  it.each([
    ["la función todavía no está en la base (PGRST202)", { data: null, error: { code: "PGRST202", message: "Could not find the function" } }],
    ["la base no conoce esa firma (42883)", { data: null, error: { code: "42883", message: "function does not exist" } }],
    ["se le quitó el permiso para volver atrás (42501)", { data: null, error: { code: "42501", message: "permission denied for function fn_productos_pagina" } }],
    ["se pasó de tiempo (57014)", { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }],
    ["la base no respondió", { data: null, error: { message: "fetch failed" } }],
    ["vino vacía", { data: null, error: null }],
    ["vino una lista suelta y no un sobre", { data: FILAS, error: null }],
    ["el listado no es una lista", { data: { listado: { filas: FILAS }, facetas: FACETAS }, error: null }],
    ["una fila viene sin su prenda", { data: { listado: [FILAS[0], { ...FILAS[1], producto_id: null }], facetas: FACETAS }, error: null }],
    ["una fila viene sin su variante", { data: { listado: [{ ...FILAS[0], variante_id: undefined }], facetas: FACETAS }, error: null }],
    ["una fila viene sin el total", { data: { listado: [{ ...FILAS[0], total_productos: "41" }], facetas: FACETAS }, error: null }],
  ])("%s: hay que pedir las dos de antes (null), nunca armar una lista a medias", (_caso, respuesta) => {
    expect(partesDeLaPagina(respuesta)).toBeNull();
  });
});

describe("agruparFilasDelListado: de una fila por variante a la página que dibuja la pantalla", () => {
  it("cada prenda con sus variantes en el orden en que llegaron, los números como números y lo que no vino, vacío", () => {
    expect(agruparFilasDelListado(FILAS, 2, 20)).toEqual({
      productos: [
        {
          productoId: "p-blusa",
          referencia: "Blusa Emma",
          descripcion: null,
          tejido: null,
          patron: null,
          codigo: "BLU-0001",
          categoriaId: "c-blusas",
          categoria: "Blusas",
          marca: "CAYLA",
          proveedor: "Proveedor Uno",
          estado: "activo",
          stockMinimo: 4,
          stockTotal: 17,
          demandaDiaria: 0.3333333333333333,
          leadTimeDias: 14,
          puntoReorden: 9,
          reponerDeProveedor: false,
          variantes: [
            {
              varianteId: "v-blusa-s",
              sku: "SKU-1",
              codigo: "BLU-0001-BEI-S",
              talla: "S",
              color: "Beige",
              colorHex: "#e8dcc8",
              fotoUrl: "https://fotos.example/blusa-beige.jpg",
              precio: 79.9,
              costo: 31.5,
              activo: true,
              productoId: "p-blusa",
              referencia: "Blusa Emma",
              categoria: "Blusas",
              codigosBarras: ["7750000000017"],
            },
            {
              varianteId: "v-blusa-m",
              sku: "SKU-2",
              codigo: "BLU-0001-BEI-M",
              talla: "M",
              color: "Beige",
              colorHex: "#e8dcc8",
              fotoUrl: null,
              precio: 84.9,
              costo: null,
              activo: false,
              productoId: "p-blusa",
              referencia: "Blusa Emma",
              categoria: "Blusas",
              codigosBarras: [],
            },
          ],
        },
        {
          productoId: "p-falda",
          referencia: "Falda Renata",
          descripcion: null,
          tejido: null,
          patron: null,
          codigo: null,
          categoriaId: null,
          categoria: null,
          marca: null,
          proveedor: null,
          estado: "descontinuado",
          stockMinimo: null,
          stockTotal: 0,
          demandaDiaria: 0,
          leadTimeDias: 21.5,
          puntoReorden: 0,
          reponerDeProveedor: true,
          variantes: [
            {
              varianteId: "v-falda",
              sku: "",
              codigo: null,
              talla: null,
              color: null,
              colorHex: null,
              fotoUrl: "https://fotos.example/blusa-beige.jpg",
              precio: 79.9,
              costo: 31.5,
              activo: true,
              productoId: "p-falda",
              referencia: "Falda Renata",
              categoria: null,
              codigosBarras: ["7750000000017"],
            },
          ],
        },
      ],
      totalProductos: 41,
      totalPaginas: 3,
      pagina: 2,
    });
  });

  it("una página sin filas no trae el total: vale 0 y hay una sola página (la pantalla vuelve a la primera si pidieron otra)", () => {
    expect(agruparFilasDelListado([], 5, 20)).toEqual({ productos: [], totalProductos: 0, totalPaginas: 1, pagina: 5 });
  });

  it("las páginas se cuentan hacia arriba: 40 prendas de a 20 son 2, 41 son 3", () => {
    expect(agruparFilasDelListado([fila({ total_productos: 40 })], 1, 20).totalPaginas).toBe(2);
    expect(agruparFilasDelListado([fila({ total_productos: 41 })], 1, 20).totalPaginas).toBe(3);
  });

  it("por los dos caminos sale la misma página: del sobre de fn_productos_pagina o de las filas de fn_productos_listado", () => {
    const delSobre = partesDeLaPagina({ data: { listado: FILAS, facetas: FACETAS }, error: null });
    expect(agruparFilasDelListado(delSobre!.filas, 1, 20)).toEqual(agruparFilasDelListado(FILAS, 1, 20));
  });
});
