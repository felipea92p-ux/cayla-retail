/* ====================================================================
   El detalle de una prenda en el celular (2026-12-23, imágenes de referencia del pedido): lo que dicen sus líneas y sus dos tablas por
   talla. Lógica pura, con su prueba; los componentes (`components/existencias/DetalleEnCelular.tsx` y sus hojas) solo la dibujan. No agrega
   reglas de negocio: los números son los de `celdaTarjeta` (la tarjeta y «Todas») y los de `enRed` (las otras sedes).
   ==================================================================== */

import { celdaTarjeta, type EstadoColumna } from "./existencias-tarjeta-compacta";
import type { FilaPrenda } from "./existencias-prendas";
import { listaDicha } from "./lista-dicha";
import { compararTallas } from "./recepcion-matriz-reglas";
import { cantidadEnSede, nombreCortoSede, type SedeConStockId } from "./stock-por-sede";

type Talla = FilaPrenda & { enRed?: readonly SedeConStockId[] };

export type TablaDeTallas = {
  /** `rotulo`, el encabezado; `lectura`, cómo la dice el lector de pantalla después del número («6 en almacén»). */
  columnas: { rotulo: string; lectura: string }[];
  filas: { varianteId: string; talla: string; valores: number[]; total: number }[];
  /** La última fila: cuánto suma cada columna, y todo. */
  totales: number[];
  total: number;
};

const nombreTalla = (t: { talla?: string | null }) => t.talla?.trim() || "Única";
const suma = (ns: readonly number[]) => ns.reduce((n, x) => n + x, 0);

function armar(columnas: TablaDeTallas["columnas"], filas: Omit<TablaDeTallas["filas"][number], "total">[]): TablaDeTallas {
  const totales = columnas.map((_, i) => suma(filas.map((f) => f.valores[i])));
  return { columnas, filas: filas.map((f) => ({ ...f, total: suma(f.valores) })), totales, total: suma(totales) };
}

/** Qué se mira en «Todas las tallas»: las dos mitades, solo lo colgado o solo lo guardado. */
export type CapaDeStock = "piso" | "almacen" | null;

export type CeldaDeMatriz = { varianteId: string; talla: string; piso: number; almacen: number; danado: number; estado: EstadoColumna };

export type MatrizDelModelo = {
  tallas: string[];
  /** Un bloque por color; `null` donde ese color no viene en esa talla, para que las columnas sigan alineadas. */
  colores: { clave: string; celdas: (CeldaDeMatriz | null)[]; piso: number; almacen: number }[];
  /** Lo de cada talla sumando los colores. */
  porTalla: { talla: string; piso: number; almacen: number }[];
  piso: number;
  almacen: number;
};

/** «Todas las tallas» del modelo: cada color con cada talla, lo del piso y lo del almacén por separado (la matriz de «Todas» de la
 *  computadora, ADR-0391). Lo libre para vender: lo apartado y lo dañado van aparte. */
export function matrizDelModelo(colores: readonly { clave: string; tallas: readonly Talla[] }[], separa: boolean): MatrizDelModelo {
  const tallas = [...new Set(colores.flatMap((c) => c.tallas.map(nombreTalla)))].sort(compararTallas);
  const filas = colores.map((c) => {
    const celdas = tallas.map((nombre): CeldaDeMatriz | null => {
      const t = c.tallas.find((x) => nombreTalla(x) === nombre);
      if (!t) return null;
      const { piso, almacen, estado } = celdaTarjeta(t, separa);
      return { varianteId: t.varianteId, talla: nombre, piso, almacen, danado: Math.max(0, t.danado ?? 0), estado };
    });
    return { clave: c.clave, celdas, piso: suma(celdas.map((x) => x?.piso ?? 0)), almacen: suma(celdas.map((x) => x?.almacen ?? 0)) };
  });
  const porTalla = tallas.map((talla, i) => ({ talla, piso: suma(filas.map((f) => f.celdas[i]?.piso ?? 0)), almacen: suma(filas.map((f) => f.celdas[i]?.almacen ?? 0)) }));
  return {
    tallas,
    colores: filas,
    porTalla,
    piso: suma(porTalla.map((t) => t.piso)),
    almacen: suma(porTalla.map((t) => t.almacen)),
  };
}

/** Cuánto suma un color (o el modelo) en lo que se está mirando, con su palabra: «12 en total», «1 en piso», «11 en almacén». */
export function sumaDicha(n: { piso: number; almacen: number }, capa: CapaDeStock, separa: boolean): string {
  if (!separa) return `${n.piso} ${n.piso === 1 ? "disponible" : "disponibles"}`;
  if (capa === "piso") return `${n.piso} en piso`;
  if (capa === "almacen") return `${n.almacen} en almacén`;
  return `${n.piso + n.almacen} en total`;
}

/** Cómo dice una celda el lector de pantalla: «Beige, talla S: 0 en piso, falta colgar, 6 en almacén». Con una capa puesta, solo esa. */
export function lecturaDeCelda(color: string, celda: CeldaDeMatriz, capa: CapaDeStock, separa: boolean): string {
  const partes: string[] = [];
  if (celda.estado === "agotada") partes.push("se acabó");
  else if (!separa) partes.push(sumaDicha(celda, null, false));
  else {
    if (capa !== "almacen") partes.push(`${celda.piso} en piso`);
    if (capa !== "almacen" && celda.estado === "falta") partes.push("falta colgar");
    if (capa !== "piso") partes.push(`${celda.almacen} en almacén`);
  }
  if (celda.danado > 0) partes.push(`${celda.danado} ${celda.danado === 1 ? "dañada" : "dañadas"} aparte`);
  return `${color}, talla ${celda.talla}: ${partes.join(", ")}`;
}

/** «Otras sedes»: cuánto tiene cada una de cada talla de este color. Solo las sedes que tienen algo; la que más tiene, primero. `null` si
 *  ninguna otra sede tiene este color. */
export function otrasSedesPorTalla(tallas: readonly Talla[]): TablaDeTallas | null {
  const sedes = new Map<string, { nombre: string; suma: number }>();
  for (const s of tallas.flatMap((t) => t.enRed ?? [])) {
    if (s.cantidad <= 0) continue;
    sedes.set(s.ubicacionId, { nombre: nombreCortoSede(s.sede), suma: (sedes.get(s.ubicacionId)?.suma ?? 0) + s.cantidad });
  }
  if (sedes.size === 0) return null;
  const orden = [...sedes.entries()].sort((a, b) => b[1].suma - a[1].suma || a[1].nombre.localeCompare(b[1].nombre, "es"));
  return armar(
    orden.map(([, s]) => ({ rotulo: s.nombre, lectura: `en ${s.nombre}` })),
    tallas.map((t) => ({ varianteId: t.varianteId, talla: nombreTalla(t), valores: orden.map(([id]) => cantidadEnSede(t.enRed, id)) }))
  );
}

/** Lo que dice la fila «Otras sedes», de ESTA talla: «Taller 14», «Lima 3 y Taller 14» o «Ninguna». */
export function quienLaTiene(enRed: readonly SedeConStockId[] | undefined): string {
  const con = (enRed ?? []).filter((s) => s.cantidad > 0).sort((a, b) => b.cantidad - a.cantidad);
  return con.length ? listaDicha(con.map((s) => `${nombreCortoSede(s.sede)} ${s.cantidad}`)) : "Ninguna";
}

/** La insignia junto a «Stock en Trujillo»: cuántas se pueden vender de esta talla. */
export function insigniaDisponibles(n: number): { texto: string; tono: "verde" | "rojo" } {
  if (n <= 0) return { texto: "Sin stock", tono: "rojo" };
  return { texto: `${n} ${n === 1 ? "disponible" : "disponibles"}`, tono: "verde" };
}

/** Cómo dice una fila de «Otras sedes» el lector de pantalla: «Talla S: 14 en Taller, 1 en Lima, 15 en total». Con una sola sede, sin el total repetido. */
export function lecturaDeFila(tabla: TablaDeTallas, fila: TablaDeTallas["filas"][number]): string {
  const partes = tabla.columnas.map((c, i) => `${fila.valores[i]} ${c.lectura}`);
  if (partes.length > 1) partes.push(`${fila.total} en total`);
  return `Talla ${fila.talla}: ${partes.join(", ")}`;
}

/** Con el piso en pausa, lo que hay que mirar antes de colgar (la nota en ámbar de «Colgar en el piso»). `null`: no hay nada que advertir. */
export function notaDeColgar(insignia: { texto: string }): string | null {
  return insignia.texto === "Piso en pausa" ? "Piso en pausa: revisa lo colgado" : null;
}

/** La sede dentro de una frase: «en Lima», «en el Taller» (el Taller es un lugar con artículo; una tienda se llama por su ciudad). */
export function sedeEnFrase(sedeCorta: string): string {
  return sedeCorta === "Taller" ? "el Taller" : sedeCorta;
}
