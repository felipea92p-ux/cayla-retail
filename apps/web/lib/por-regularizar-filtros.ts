// Los filtros de Ventas sin registrar (Felipe 2026-11-30: «tiene que haber bastantes opciones de filtros… por fecha concreta, por categorías,
// precios, etc.»; innovación ventas-sin-registrar#8). Lógica pura, sin React ni red.
//
// CONTRATO
//   PROMETE: leer y escribir los filtros en la URL (así se comparten, sobreviven a recargar y «Atrás» vuelve a ellos), decir si una venta los
//            cumple, armar las opciones de cada filtro con lo que hay en la cola y los textos de las píldoras de lo puesto.
//   ASUME:   que las fechas de la URL son días de Lima (AAAA-MM-DD) y que `vendidoEn` es un instante; se compara el DÍA de Lima de la venta.
//   NO HACE: no ordena (eso es `ordenarVentas`) ni sabe qué venta tiene sugerida: se lo dice quien llama (`tieneSugerida`), que la reparte
//            para toda la cola (`repartirSugeridas`).
import { diaLima, esFechaQueExiste, sumarDias } from "./fechas-lima";
import { listaDicha } from "./lista-dicha";

export type FiltrosCola = {
  desde: string | null;
  hasta: string | null;
  categoria: string | null;
  talla: string | null;
  color: string | null;
  precioMin: number | null;
  precioMax: number | null;
  motivo: string | null;
  quien: string | null;
  sugerida: "con" | "sin" | null;
};

export const SIN_FILTROS: FiltrosCola = {
  desde: null,
  hasta: null,
  categoria: null,
  talla: null,
  color: null,
  precioMin: null,
  precioMax: null,
  motivo: null,
  quien: null,
  sugerida: null,
};

/** El nombre de cada filtro en la URL: corto y en español (`?desde=2026-11-01&cat=Faldas`). */
const LLAVE: Record<keyof FiltrosCola, string> = {
  desde: "desde",
  hasta: "hasta",
  categoria: "cat",
  talla: "talla",
  color: "color",
  precioMin: "pmin",
  precioMax: "pmax",
  motivo: "motivo",
  quien: "vendio",
  sugerida: "sug",
};

type Lector = { get(nombre: string): string | null };

const texto = (v: string | null) => (v && v.trim() ? v.trim() : null);
const monto = (v: string | null) => {
  const n = v === null || v.trim() === "" ? NaN : Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

/** Lo que dice la URL. Lo que no se entiende (una fecha que no existe, un precio negativo) se ignora: nunca deja la lista vacía por un error. */
export function filtrosDeLaUrl(url: Lector): FiltrosCola {
  const fecha = (v: string | null) => (esFechaQueExiste(v) ? v : null);
  const sug = url.get(LLAVE.sugerida);
  return {
    desde: fecha(url.get(LLAVE.desde)),
    hasta: fecha(url.get(LLAVE.hasta)),
    categoria: texto(url.get(LLAVE.categoria)),
    talla: texto(url.get(LLAVE.talla)),
    color: texto(url.get(LLAVE.color)),
    precioMin: monto(url.get(LLAVE.precioMin)),
    precioMax: monto(url.get(LLAVE.precioMax)),
    motivo: texto(url.get(LLAVE.motivo)),
    quien: texto(url.get(LLAVE.quien)),
    sugerida: sug === "con" || sug === "sin" ? sug : null,
  };
}

/** La búsqueda de la URL con estos filtros, sin tocar lo demás que ya tenía (`?ubicacion=`, `?item=`). Sin «?» al inicio. */
export function urlConFiltros(filtros: FiltrosCola, actual: string): string {
  const url = new URLSearchParams(actual);
  for (const clave of Object.keys(LLAVE) as (keyof FiltrosCola)[]) {
    const valor = filtros[clave];
    if (valor === null || valor === "") url.delete(LLAVE[clave]);
    else url.set(LLAVE[clave], String(valor));
  }
  return url.toString();
}

export type VentaFiltrable = {
  id: string;
  vendidoEn: string;
  categoria: string;
  talla: string;
  color: string;
  precioCobrado: number;
  motivo?: string | null;
  vendidoPor: string;
};

/** ¿La venta cumple TODOS los filtros puestos? Un filtro vacío no filtra. «Desde» y «hasta» incluyen sus días. */
export function cumpleFiltros(venta: VentaFiltrable, f: FiltrosCola, tieneSugerida: (id: string) => boolean): boolean {
  const dia = diaLima(venta.vendidoEn);
  if (f.desde && (!dia || dia < f.desde)) return false;
  if (f.hasta && (!dia || dia > f.hasta)) return false;
  if (f.categoria && venta.categoria !== f.categoria) return false;
  if (f.talla && venta.talla !== f.talla) return false;
  if (f.color && venta.color !== f.color) return false;
  if (f.precioMin !== null && venta.precioCobrado < f.precioMin) return false;
  if (f.precioMax !== null && venta.precioCobrado > f.precioMax) return false;
  if (f.motivo && (venta.motivo ?? "") !== f.motivo) return false;
  if (f.quien && venta.vendidoPor !== f.quien) return false;
  if (f.sugerida && tieneSugerida(venta.id) !== (f.sugerida === "con")) return false;
  return true;
}

const unicos = (valores: (string | null | undefined)[]) =>
  [...new Set(valores.map((v) => (v ?? "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));

/** Las opciones de cada lista, con lo que de verdad hay en la cola (no un catálogo entero que daría listas vacías). */
export function opcionesDeFiltros(ventas: readonly VentaFiltrable[]): { categorias: string[]; tallas: string[]; colores: string[]; motivos: string[]; vendedoras: string[] } {
  return {
    categorias: unicos(ventas.map((v) => v.categoria)),
    tallas: unicos(ventas.map((v) => v.talla)),
    colores: unicos(ventas.map((v) => v.color)),
    motivos: unicos(ventas.map((v) => v.motivo)),
    vendedoras: unicos(ventas.map((v) => v.vendidoPor).filter((q) => q !== "—")),
  };
}

const soles = (n: number) => `S/ ${n.toFixed(2)}`;
const diaCorto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export type FiltroPuestoDicho = { clave: "fecha" | "precio" | keyof FiltrosCola; texto: string };

/** Lo puesto, como píldoras que se quitan: «Del 01/11 al 15/11», «Faldas», «Talla M», «De S/ 40.00 a S/ 80.00», «Con sugerida». */
export function filtrosPuestos(f: FiltrosCola): FiltroPuestoDicho[] {
  const puestos: FiltroPuestoDicho[] = [];
  if (f.desde && f.hasta) puestos.push({ clave: "fecha", texto: f.desde === f.hasta ? `El ${diaCorto(f.desde)}` : `Del ${diaCorto(f.desde)} al ${diaCorto(f.hasta)}` });
  else if (f.desde) puestos.push({ clave: "fecha", texto: `Desde el ${diaCorto(f.desde)}` });
  else if (f.hasta) puestos.push({ clave: "fecha", texto: `Hasta el ${diaCorto(f.hasta)}` });
  if (f.categoria) puestos.push({ clave: "categoria", texto: f.categoria });
  if (f.talla) puestos.push({ clave: "talla", texto: `Talla ${f.talla}` });
  if (f.color) puestos.push({ clave: "color", texto: `Color ${f.color}` });
  if (f.precioMin !== null && f.precioMax !== null) puestos.push({ clave: "precio", texto: `De ${soles(f.precioMin)} a ${soles(f.precioMax)}` });
  else if (f.precioMin !== null) puestos.push({ clave: "precio", texto: `Desde ${soles(f.precioMin)}` });
  else if (f.precioMax !== null) puestos.push({ clave: "precio", texto: `Hasta ${soles(f.precioMax)}` });
  if (f.motivo) puestos.push({ clave: "motivo", texto: `Por qué a mano: ${f.motivo}` });
  if (f.quien) puestos.push({ clave: "quien", texto: `Vendió ${f.quien}` });
  if (f.sugerida) puestos.push({ clave: "sugerida", texto: f.sugerida === "con" ? "Con sugerida" : "Sin sugerida" });
  return puestos;
}

/** Quita una píldora: la fecha y el precio se quitan enteros (sus dos extremos). */
export function quitarFiltro(f: FiltrosCola, clave: FiltroPuestoDicho["clave"]): FiltrosCola {
  if (clave === "fecha") return { ...f, desde: null, hasta: null };
  if (clave === "precio") return { ...f, precioMin: null, precioMax: null };
  return { ...f, [clave]: null };
}

/** Cuántos filtros hay puestos (el número del botón «Filtros»). */
export function cuantosFiltros(f: FiltrosCola): number {
  return filtrosPuestos(f).length;
}

/** «Faldas, talla M y color Beige»: lo puesto en una frase, para el vacío de «ninguna venta con estos filtros». */
export function fraseDeFiltros(f: FiltrosCola): string {
  return listaDicha(filtrosPuestos(f).map((p) => p.texto));
}

// ── Las píldoras de fecha y de precio (Felipe 2026-11-30: los filtros con la cara del ERP, no una hoja de formulario) ────────────────

/** Los períodos de la píldora «Vendida». «rango» = las fechas que se escriban a mano (o cualquier otra combinación que traiga la URL). */
export type PeriodoCola = "todas" | "hoy" | "ayer" | "7" | "mes" | "rango";

export const PERIODOS_COLA: { valor: PeriodoCola; texto: string }[] = [
  { valor: "todas", texto: "Cualquier día" },
  { valor: "hoy", texto: "Hoy" },
  { valor: "ayer", texto: "Ayer" },
  { valor: "7", texto: "Últimos 7 días" },
  { valor: "mes", texto: "Este mes" },
  { valor: "rango", texto: "Un día o un rango" },
];

/** Las fechas de un período, en días de Lima. «rango» no las decide: las escribe la persona. */
export function fechasDePeriodo(p: Exclude<PeriodoCola, "rango">, hoy: string): { desde: string | null; hasta: string | null } {
  if (p === "hoy") return { desde: hoy, hasta: hoy };
  if (p === "ayer") return { desde: sumarDias(hoy, -1), hasta: sumarDias(hoy, -1) };
  if (p === "7") return { desde: sumarDias(hoy, -6), hasta: null };
  if (p === "mes") return { desde: `${hoy.slice(0, 7)}-01`, hasta: null };
  return { desde: null, hasta: null };
}

/** Qué período dicen las fechas puestas: el que coincide exacto, o «rango» si son otras. */
export function periodoDeFiltros(f: Pick<FiltrosCola, "desde" | "hasta">, hoy: string): PeriodoCola {
  if (!f.desde && !f.hasta) return "todas";
  for (const p of ["hoy", "ayer", "7", "mes"] as const) {
    const r = fechasDePeriodo(p, hoy);
    if (r.desde === f.desde && r.hasta === f.hasta) return p;
  }
  return "rango";
}

/** Los tramos de la píldora «Cobrado» (los precios de CAYLA van de S/ 19.90 a S/ 149.90). «otro» = un rango que vino en la URL. */
export const PRECIOS_COLA: { valor: string; texto: string; min: number | null; max: number | null }[] = [
  { valor: "todos", texto: "Cualquier precio", min: null, max: null },
  { valor: "-40", texto: "Menos de S/\u00a040", min: null, max: 39.99 },
  { valor: "40-80", texto: "De S/\u00a040 a S/\u00a079.90", min: 40, max: 79.99 },
  { valor: "80-", texto: "S/\u00a080 o más", min: 80, max: null },
];

/** Qué tramo dicen los precios puestos: el que coincide exacto, o «otro». */
export function precioDeFiltros(f: Pick<FiltrosCola, "precioMin" | "precioMax">): string {
  return PRECIOS_COLA.find((t) => t.min === f.precioMin && t.max === f.precioMax)?.valor ?? "otro";
}
