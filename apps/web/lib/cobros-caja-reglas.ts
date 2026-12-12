// Reglas puras de «Cobros por medio de pago» de Caja (ADR-0740): agrupar los cobros de un turno para ponerlos al lado del papel que
// imprime la máquina (Izipay, Vendemás), darles la vuelta y decir si el total del papel cuadra. Sin React ni Supabase.
//
// Lo que devuelve la base (`fn_cobros_de_caja`) ya viene del primero al último. Los montos se suman en céntimos.

import { claveDeMetodo, type MetodoCobrado } from "./caja-tablero-reglas";
import { leerMontoPlata } from "./monto-plata-reglas";

export type CobroDeCaja = {
  origen: "venta" | "apartado" | "cambio";
  pagoId: string;
  hora: string;
  metodo: string;
  monto: number;
  maquinaId: string | null;
  maquina: string | null;
  prendas: number;
  documento: string | null;
  anulada: boolean;
};

export type MaquinaDeLaTienda = { maquinaId: string; maquina: string; metodo: "tarjeta" | "qr" };
export type CuadrePos = { maquinaId: string; maquina: string; metodo: string; montoPos: number; montoSistema: number };

export type CobrosDeCaja = {
  sede: string;
  abiertaEn: string;
  cerradaEn: string | null;
  cobros: CobroDeCaja[];
  maquinas: MaquinaDeLaTienda[];
  cuadres: CuadrePos[];
};

export type OrdenCobros = "primero" | "ultimo";

export type GrupoDeCobros = {
  /** Única por medio y máquina: «qr:<id>», «efectivo». */
  clave: string;
  metodo: MetodoCobrado["clave"];
  /** «QR», «Tarjeta», «Efectivo». */
  nombre: string;
  maquinaId: string | null;
  maquina: string | null;
  /** Lo que suma: sin las anuladas, del primero al último. */
  cobros: CobroDeCaja[];
  /** Las ventas anuladas, aparte: si el POS no las anuló, ahí está el descuadre. */
  anulados: CobroDeCaja[];
  total: number;
  prendas: number;
  /** El total del papel ya guardado para esta caja, si se anotó. */
  cuadre: CuadrePos | null;
};

const ORDEN: MetodoCobrado["clave"][] = ["efectivo", "qr", "tarjeta", "yape", "transferencia", "otro"];
const NOMBRE: Record<MetodoCobrado["clave"], string> = {
  efectivo: "Efectivo",
  qr: "QR",
  tarjeta: "Tarjeta",
  yape: "Yape o Plin",
  transferencia: "Transferencia",
  otro: "Otro medio",
};

type FilaJson = Record<string, unknown>;
const lista = (v: unknown): FilaJson[] => (Array.isArray(v) ? (v as FilaJson[]) : []);
const textoONada = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);

/** El JSON de `fn_cobros_de_caja` → los tipos de la pantalla. Los montos pueden llegar como texto. */
export function leerCobrosDeCaja(json: unknown): CobrosDeCaja {
  const j = (json ?? {}) as FilaJson;
  return {
    sede: String(j.sede ?? ""),
    abiertaEn: String(j.abierta_en ?? ""),
    cerradaEn: textoONada(j.cerrada_en),
    cobros: lista(j.cobros).map((c) => ({
      origen: c.origen === "apartado" || c.origen === "cambio" ? c.origen : "venta",
      pagoId: String(c.pago_id),
      hora: String(c.hora),
      metodo: String(c.metodo),
      monto: Number(c.monto),
      maquinaId: textoONada(c.maquina_id),
      maquina: textoONada(c.maquina),
      prendas: Number(c.prendas ?? 0),
      documento: textoONada(c.documento),
      anulada: c.anulada === true,
    })),
    maquinas: lista(j.maquinas).flatMap((m) =>
      m.metodo === "qr" || m.metodo === "tarjeta" ? [{ maquinaId: String(m.maquina_id), maquina: String(m.maquina), metodo: m.metodo }] : [],
    ),
    cuadres: lista(j.cuadres).map((q) => ({
      maquinaId: String(q.maquina_id),
      maquina: String(q.maquina),
      metodo: String(q.metodo),
      montoPos: Number(q.monto_pos),
      montoSistema: Number(q.monto_sistema),
    })),
  };
}

const claveDeGrupo = (metodo: MetodoCobrado["clave"], maquinaId: string | null) => (maquinaId ? `${metodo}:${maquinaId}` : metodo);
const sumar = (montos: number[]) => montos.reduce((a, m) => a + Math.round(m * 100), 0) / 100;

/**
 * Un grupo por medio y máquina. Una venta pagada con dos medios deja en cada grupo solo su parte. La máquina de la tienda sale aunque no
 * tenga cobros: si el papel trae uno y aquí no hay ninguno, la venta se anotó con otro medio.
 */
export function agruparCobros(datos: Pick<CobrosDeCaja, "cobros" | "maquinas" | "cuadres">): GrupoDeCobros[] {
  const grupos = new Map<string, GrupoDeCobros>();
  const grupo = (metodo: MetodoCobrado["clave"], maquinaId: string | null, maquina: string | null) => {
    const clave = claveDeGrupo(metodo, maquinaId);
    let g = grupos.get(clave);
    if (!g) {
      const cuadre = datos.cuadres.find((q) => q.maquinaId === maquinaId && q.metodo === metodo) ?? null;
      g = { clave, metodo, nombre: NOMBRE[metodo], maquinaId, maquina, cobros: [], anulados: [], total: 0, prendas: 0, cuadre };
      grupos.set(clave, g);
    }
    return g;
  };
  for (const m of datos.maquinas) grupo(m.metodo, m.maquinaId, m.maquina);
  for (const c of datos.cobros) {
    const g = grupo(claveDeMetodo(c.metodo), c.maquinaId, c.maquina);
    (c.anulada ? g.anulados : g.cobros).push(c);
  }
  for (const g of grupos.values()) {
    g.total = sumar(g.cobros.map((c) => c.monto));
    g.prendas = g.cobros.reduce((a, c) => a + c.prendas, 0);
  }
  return [...grupos.values()].sort((a, b) => ORDEN.indexOf(a.metodo) - ORDEN.indexOf(b.metodo) || (a.maquina ?? "").localeCompare(b.maquina ?? "", "es"));
}

/** Cuántos cobros hay y cuánto suman, sin las anuladas. */
export function resumenDeCobros(grupos: readonly GrupoDeCobros[]): { cobros: number; total: number } {
  return { cobros: grupos.reduce((a, g) => a + g.cobros.length, 0), total: sumar(grupos.map((g) => g.total)) };
}

/** «QR con Izipay», «Efectivo». */
export const tituloDelGrupo = (g: Pick<GrupoDeCobros, "nombre" | "maquina">) => (g.maquina ? `${g.nombre} con ${g.maquina}` : g.nombre);

export type LineaNumerada = { n: number; cobro: CobroDeCaja };

/** Las líneas en el orden del papel. El número es el puesto en la lista que se ve: la línea 3 de aquí es la 3 del papel. */
export function enOrden(cobros: readonly CobroDeCaja[], orden: OrdenCobros): LineaNumerada[] {
  const filas = orden === "ultimo" ? [...cobros].reverse() : [...cobros];
  return filas.map((cobro, i) => ({ n: i + 1, cobro }));
}

const HORA = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DIA = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit", year: "numeric" });
const DIA_CORTO = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "2-digit" });

export const horaDeCobro = (iso: string) => HORA.format(new Date(iso));
export const diaDe = (iso: string) => DIA.format(new Date(iso));

/** La hora de cada línea; si los cobros son de más de un día (una caja que no se cerró), también el día. */
export function cuandoFue(iso: string, cobros: readonly CobroDeCaja[]): string {
  const varios = new Set(cobros.map((c) => diaDe(c.hora))).size > 1;
  return varios ? `${DIA_CORTO.format(new Date(iso))} ${horaDeCobro(iso)}` : horaDeCobro(iso);
}

export const textoPrendas = (n: number) => `${n} ${n === 1 ? "prenda" : "prendas"}`;
export const textoCobros = (n: number) => (n === 0 ? "Sin cobros" : `${n} ${n === 1 ? "cobro" : "cobros"}`);

/** Cómo se encuentra ese cobro: el N.º de su boleta o, si no es una venta, de dónde viene. */
export function documentoDeCobro(c: Pick<CobroDeCaja, "origen" | "documento">): string {
  if (c.origen === "apartado") return c.documento ? `Apartado ${c.documento}` : "Apartado";
  if (c.origen === "cambio") return "Cambio";
  return c.documento ?? "Sin boleta";
}

/** Más que esto no es el total de un turno: es un N.º de operación o un dedo de más. */
export const TOPE_DEL_PAPEL = 999_999.99;

/** El total del papel tal como se entiende; `null` si está vacío o no es un monto posible. */
export function leerTotalDelPapel(texto: string): number | null {
  const monto = leerMontoPlata(texto);
  return monto !== null && monto >= 0 && monto <= TOPE_DEL_PAPEL ? monto : null;
}

/** Qué está mal escrito. Sin esto, un total ilegible se ignoraba al cerrar y la persona creía que quedó anotado. */
export function problemaDelPapel(texto: string): string | null {
  return texto.trim() !== "" && leerTotalDelPapel(texto) === null ? "No se entiende el monto: escríbelo como 369.70, o bórralo." : null;
}

export type ResultadoCuadre = { estado: "cuadra" | "papel_mayor" | "papel_menor"; diferencia: number };

/** El total del papel contra lo que suma CAYLA. `null` si no se escribió nada que se entienda. */
export function compararConElPapel(textoOMonto: string | number, totalSistema: number): ResultadoCuadre | null {
  const papel = typeof textoOMonto === "number" ? textoOMonto : leerTotalDelPapel(textoOMonto);
  if (papel === null || !Number.isFinite(papel)) return null;
  const diferencia = (Math.round(papel * 100) - Math.round(totalSistema * 100)) / 100;
  return { estado: diferencia === 0 ? "cuadra" : diferencia > 0 ? "papel_mayor" : "papel_menor", diferencia: Math.abs(diferencia) };
}

/** Lo que se manda a `anotar_cuadre_pos`: solo los grupos con máquina y un total que se entiende. */
export function cuadresParaGuardar(grupos: readonly GrupoDeCobros[], escritos: Readonly<Record<string, string>>): { maquina_id: string; metodo: string; monto: number }[] {
  return grupos.flatMap((g) => {
    const monto = leerTotalDelPapel(escritos[g.clave] ?? "");
    return g.maquinaId && monto !== null ? [{ maquina_id: g.maquinaId, metodo: g.metodo, monto }] : [];
  });
}
