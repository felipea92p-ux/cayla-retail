import type { CampoDeGuia } from "./guia-campos";
import { diaLima, diaMes } from "./fechas-lima";
import { listaDicha } from "./lista-dicha";

// Lo que llegó sin aviso, ya se cerró y sigue sin proveedor (ADR-0752): la tienda no puede saber de quién es lo que viene sin marca, así que el
// envío se cierra igual y lo completa Compras. Esta es la lógica pura del aviso y de su hoja; la regla vive en `fn_llegadas_por_confirmar` (qué falta)
// y en `corregir_proveedor_de_marca` (quién puede, y qué cambia: el lote y lo recibido, nunca el stock ni el costo).

export const RPC_LLEGADAS_POR_CONFIRMAR = "fn_llegadas_por_confirmar";
export const RPC_CORREGIR_PROVEEDOR_DE_MARCA = "corregir_proveedor_de_marca";

/** La base pide un motivo para la Actividad. Aquí siempre es el mismo: se escribe solo. */
/** Ya era de ese proveedor: es lo que la persona pidió. Pasa si la respuesta se perdió y se vuelve a guardar; no es un error. */
export function yaQuedoAsi(e: { hint?: string | null } | null): boolean {
  return e?.hint === "proveedor_igual";
}

export const MOTIVO_POR_CONFIRMAR = "No se sabía al cerrar el envío: lo completó Compras";

export type LlegadaPorConfirmar = {
  despachoId: string;
  numero: string;
  sede: string;
  /** El día de Lima en que se cerró (aaaa-mm-dd). */
  dia: string | null;
  marca: { id: string; nombre: string } | null;
  prendas: number;
  categorias: string[];
  modelos: string[];
};

const objeto = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const texto = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);
const textos = (v: unknown): string[] => (Array.isArray(v) ? v.flatMap((x) => texto(x) ?? []) : []);

/** `null` si lo que llegó no es una lista: quien llama no dibuja nada en vez de decir «no falta nada». */
export function leerLlegadasPorConfirmar(data: unknown): LlegadaPorConfirmar[] | null {
  if (!Array.isArray(data)) return null;
  return data.flatMap((x) => {
    const o = objeto(x);
    const despachoId = texto(o?.despacho_id);
    const prendas = typeof o?.prendas === "number" ? o.prendas : 0;
    if (!o || !despachoId || prendas <= 0) return [];
    const m = objeto(o.marca);
    const marcaId = texto(m?.id);
    return [
      {
        despachoId,
        numero: texto(o.numero) ?? "",
        sede: texto(o.sede) ?? "",
        dia: diaLima(texto(o.cerrado_en)),
        marca: marcaId ? { id: marcaId, nombre: texto(m?.nombre) ?? "" } : null,
        prendas,
        categorias: textos(o.categorias),
        modelos: textos(o.modelos),
      },
    ];
  });
}

/** Una llegada es un envío y una marca. */
export const claveDeLlegada = (l: LlegadaPorConfirmar): string => `${l.despachoId}|${l.marca?.id ?? ""}`;

export function tituloDelAviso(llegadas: readonly LlegadaPorConfirmar[]): string {
  const n = llegadas.reduce((a, l) => a + l.prendas, 0);
  return n === 1 ? "Falta decir de quién llegó 1 prenda" : `Falta decir de quién llegaron ${n.toLocaleString("es-PE")} prendas`;
}

export function queLlego(l: LlegadaPorConfirmar): string {
  return `${l.prendas.toLocaleString("es-PE")} ${l.prendas === 1 ? "prenda" : "prendas"} ${l.marca ? `de ${l.marca.nombre}` : "sin marca"}`;
}

const MODELOS_A_LA_VISTA = 4;
/** Cómo se llaman, para reconocerlas: hasta cuatro modelos; si ninguno entró todavía al stock, sus categorías. */
export function comoSeLlaman(l: LlegadaPorConfirmar): string {
  if (l.modelos.length === 0) return listaDicha(l.categorias);
  const resto = l.modelos.length - MODELOS_A_LA_VISTA;
  return listaDicha(resto > 0 ? [...l.modelos.slice(0, MODELOS_A_LA_VISTA), `${resto} más`] : l.modelos);
}

/** «Tienda Trujillo, el 22/12 (ENV-002018)». */
export const dondeLlego = (l: LlegadaPorConfirmar): string => `${l.sede}${l.dia ? `, el ${diaMes(l.dia)}` : ""} (${l.numero})`;

/** Lo que pide la hoja: al menos una, no todas (quizá hoy solo se sabe de una), y quién lo dice. */
export function camposDeLaHoja(p: { elegidas: number; responsable: boolean; motivo?: string | null }): CampoDeGuia[] {
  return [
    { id: "llegadas", nombre: "De quién llegó", requerido: true, hecho: p.elegidas > 0, pendiente: "Elige el proveedor de al menos una." },
    { id: "llegadas-quien", nombre: "Quién lo dice", requerido: true, hecho: p.responsable, pendiente: p.motivo ?? "Elige quién lo dice." },
  ];
}
