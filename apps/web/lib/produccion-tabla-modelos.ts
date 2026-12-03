import { agotadasQueSeVendian, baseDelRitmo, textoAgotadas, type EstadoModelo, type FilaModelo } from "./produccion-decisiones";
import { barraDeStock, cuantoDura, ventaPorSemanaDeModelo } from "./produccion-en-orden";
import { lineaDeOrigen, type HojaDeModelo } from "./produccion-hoja-modelo";
import type { PresentacionDeModelo } from "./produccion-presentacion";

// «Los demás modelos» del Resumen de Producción: lo que el navegador necesita para dibujar cada fila, ya calculado en el servidor.
//
// Por qué existe (medido el 2026-12-03): la tabla tiene casi todo el catálogo (744 modelos en producción) y viene PLEGADA dentro de «Lo demás está
// en orden». Antes el servidor la dibujaba entera y la mandaba con la página aunque nadie la abriera: cada fila con su marcado (~2 KB) y su hoja
// «Ver el modelo» (~3 KB), unos 4 MB que el navegador recibía y armaba (~15.000 nodos escondidos) antes de mostrar el Resumen. Ahora la tabla la
// dibuja el navegador recién al abrirla, con estas filas cortas: cada cifra y cada texto ya resueltos aquí, sin las variantes del modelo.

export type FilaDeLaTabla = {
  productoId: string;
  referencia: string;
  /** De quién es y a quién se le compra; `null` si no se pudo leer la ficha. */
  origen: { marca: string; proveedor: string } | null;
  /** «Se agotaron M Negro y L Azul, que sí se vendían»; `null` si no hay ninguna. */
  agotadas: string | null;
  /** «3 por semana»; `null` sin ventas medidas. */
  porSemana: string | null;
  pocaBase: boolean;
  barra: { pct: number; marcas: [number, number] } | null;
  /** «Alcanza para 12 días», «Agotado en las tiendas» o «Sin ventas todavía». */
  dura: string;
  /** Se vendía y en las tiendas ya no queda: «Cuánto dura» va en ámbar. */
  agotadoEnTiendas: boolean;
  stockRed: number;
  stockTaller: number;
  enProduccion: number;
  estado: EstadoModelo;
};

export function filaDeLaTabla(m: FilaModelo, hoja: Pick<HojaDeModelo, "ficha"> | undefined): FilaDeLaTabla {
  const porSemana = ventaPorSemanaDeModelo(m);
  return {
    productoId: m.productoId,
    referencia: m.referencia,
    origen: lineaDeOrigen(hoja?.ficha ?? null),
    agotadas: textoAgotadas(agotadasQueSeVendian(m)) || null,
    porSemana,
    pocaBase: porSemana !== null && baseDelRitmo(m.ventasBase).pocaBase,
    barra: barraDeStock(m),
    dura: cuantoDura(m),
    agotadoEnTiendas: m.diasRed !== null && m.stockRed <= 0,
    stockRed: m.stockRed,
    stockTaller: m.stockTaller,
    enProduccion: m.enProduccion,
    estado: m.estado,
  };
}

/** Lo que viaja con la tabla: sus filas y, de cada modelo, SOLO su hoja y su foto (no las de todo el catálogo). */
export function datosDeLaTabla(
  modelos: readonly FilaModelo[],
  hojas: Readonly<Record<string, HojaDeModelo>>,
  presentaciones: Readonly<Record<string, PresentacionDeModelo>>,
): { filas: FilaDeLaTabla[]; hojas: Record<string, HojaDeModelo>; presentaciones: Record<string, PresentacionDeModelo> } {
  const filas = modelos.map((m) => filaDeLaTabla(m, hojas[m.productoId]));
  const propias = <T>(de: Readonly<Record<string, T>>) => Object.fromEntries(modelos.flatMap((m) => (de[m.productoId] ? [[m.productoId, de[m.productoId]] as const] : [])));
  return { filas, hojas: propias(hojas), presentaciones: propias(presentaciones) };
}
