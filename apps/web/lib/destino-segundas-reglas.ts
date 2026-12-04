// El destino de las segundas de una orden (ADR-0732, decisión 5; Felipe 2026-12-03). Una segunda es una prenda con falla que ya no tiene
// arreglo: no entra al stock (ADR-0400 d.4) y ahora se anota a dónde va (remate, por kilo, donación o destrucción), para que ninguna prenda
// quede en el Taller sin que el sistema sepa dónde está. Aquí vive lo que la hoja decide sin la base: cómo se lee lo que devuelve
// `fn_segundas_de_orden`, qué falta para anotar, los textos y el ejemplo de la nota según el destino. La base vuelve a revisar todo
// (`anotar_destino_de_segundas`): lo de aquí sale de sus mismos candados, no agrega reglas.

import type { CampoDeGuia } from "./guia-campos";
import { textoCantidadRechazada } from "./alta-producto";
import { diaYHoraLima } from "./fechas-lima";

export const RPC_SEGUNDAS_DE_ORDEN = "fn_segundas_de_orden";
export const RPC_ANOTAR_DESTINO_SEGUNDAS = "anotar_destino_de_segundas";
export const RPC_DESHACER_DESTINO_SEGUNDAS = "deshacer_destino_de_segundas";

/** El tope de la nota: el mismo CHECK de `produccion_segundas_destinos.nota`. */
export const MAX_NOTA_DESTINO = 200;

export type DestinoSegunda = "remate" | "kilo" | "donacion" | "destruccion";

/** Los cuatro destinos, en el orden en que se ofrecen (los que traen algo de vuelta, primero). `pideNota`: la base no los acepta sin nota. */
export const DESTINOS_SEGUNDA: readonly { valor: DestinoSegunda; texto: string; pideNota: boolean }[] = [
  { valor: "remate", texto: "Remate", pideNota: false },
  { valor: "kilo", texto: "Por kilo", pideNota: false },
  { valor: "donacion", texto: "Donación", pideNota: true },
  { valor: "destruccion", texto: "Destrucción", pideNota: true },
];

const esDestino = (v: unknown): v is DestinoSegunda => DESTINOS_SEGUNDA.some((d) => d.valor === v);

export const pideNota = (destino: DestinoSegunda | null): boolean => DESTINOS_SEGUNDA.find((d) => d.valor === destino)?.pideNota ?? false;

/** Una anotación viva (sin Deshacer): la lista de lo ya anotado. */
export type AnotacionDestino = {
  id: string;
  destino: DestinoSegunda;
  cantidad: number;
  nota: string | null;
  quien: string | null;
  /** El instante en que se anotó (timestamptz de la base). */
  cuando: string;
};

/** Lo que devuelve `fn_segundas_de_orden` (y, con `repetido`, las dos funciones que escriben). */
export type SegundasDeOrden = {
  total: number;
  delTaller: number;
  deLaMaquila: number;
  porDestino: Record<DestinoSegunda, number>;
  anotadas: number;
  porDecidir: number;
  /** Lo anotado de más: una falla se deshizo o una vuelta se anuló después de anotar su destino. */
  deMas: number;
  /** La cuenta puede anotar (módulo, Taller y orden no anulada). El responsable se pide aparte. */
  puedeAnotar: boolean;
  anotaciones: AnotacionDestino[];
  /** Un reintento con el mismo token: la base no anotó nada nuevo. */
  repetido: boolean;
};

const entero = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/** Lee la respuesta de la base. `null` si no se parece a lo que la base devuelve: una falla de lectura, no «sin segundas». */
export function leerSegundasDeOrden(raw: unknown): SegundasDeOrden | null {
  if (typeof raw !== "object" || raw === null) return null;
  const x = raw as Record<string, unknown>;
  const total = entero(x.total);
  const delTaller = entero(x.del_taller);
  const deLaMaquila = entero(x.de_la_maquila);
  const anotadas = entero(x.anotadas);
  const porDecidir = entero(x.por_decidir);
  const deMas = entero(x.de_mas);
  if (total === null || delTaller === null || deLaMaquila === null || anotadas === null || porDecidir === null || deMas === null) return null;
  const pd = (typeof x.por_destino === "object" && x.por_destino !== null ? x.por_destino : {}) as Record<string, unknown>;
  const porDestino = { remate: entero(pd.remate) ?? 0, kilo: entero(pd.kilo) ?? 0, donacion: entero(pd.donacion) ?? 0, destruccion: entero(pd.destruccion) ?? 0 };
  const anotaciones = (Array.isArray(x.anotaciones) ? x.anotaciones : []).flatMap((a): AnotacionDestino[] => {
    if (typeof a !== "object" || a === null) return [];
    const f = a as Record<string, unknown>;
    const id = texto(f.id);
    const cantidad = entero(f.cantidad);
    const cuando = texto(f.created_at);
    if (!id || !esDestino(f.destino) || cantidad === null || cantidad <= 0 || !cuando) return [];
    return [{ id, destino: f.destino, cantidad, nota: texto(f.nota), quien: texto(f.hecho_por_nombre), cuando }];
  });
  return { total, delTaller, deLaMaquila, porDestino, anotadas, porDecidir, deMas, puedeAnotar: x.puede_anotar === true, anotaciones, repetido: x.repetido === true };
}

/** Lo que la persona va escribiendo en la hoja. La cantidad, tal como está en la caja. */
export type BorradorDestino = { destino: DestinoSegunda | null; cantidad: string; nota: string };

export const BORRADOR_VACIO: BorradorDestino = { destino: null, cantidad: "", nota: "" };

/** La cantidad escrita como entero, o `null` si está vacía o no es un entero de cero en adelante. */
export function cantidadEscrita(cantidad: string): number | null {
  const t = cantidad.trim();
  return /^\d{1,7}$/.test(t) ? Number(t) : null;
}

/** Lo que impide anotar, campo por campo (`null` = listo). Los mismos rechazos de la base, en palabras de la hoja. */
export function problemasDestino(b: BorradorDestino, porDecidir: number): { destino: string | null; cantidad: string | null; nota: string | null } {
  const destino = b.destino === null ? "Elige a dónde van." : null;
  const escrita = b.cantidad.trim();
  const n = cantidadEscrita(escrita);
  let cantidad: string | null = null;
  if (escrita === "") cantidad = "Escribe cuántas.";
  else if (n === null) cantidad = textoCantidadRechazada(escrita, false, "");
  else if (n === 0) cantidad = "Escribe cuántas: por lo menos una.";
  else if (n > porDecidir) cantidad = porDecidir === 1 ? "Queda 1 por decidir." : `Quedan ${porDecidir} por decidir.`;
  const nota = b.nota.trim();
  let problemaNota: string | null = null;
  if (nota.length > MAX_NOTA_DESTINO) problemaNota = `La nota es muy larga: hasta ${MAX_NOTA_DESTINO} letras.`;
  else if (nota === "" && b.destino === "donacion") problemaNota = "Escribe a quién se donan.";
  else if (nota === "" && b.destino === "destruccion") problemaNota = "Escribe el acta o quién la vio.";
  return { destino, cantidad, nota: problemaNota };
}

/** La guía de foco de la hoja: destino, cuántas, la nota (solo cuenta si el destino la pide) y quién anota. Sale de `problemasDestino`. */
export function camposDeDestino(b: BorradorDestino, porDecidir: number, responsableListo: boolean): CampoDeGuia[] {
  const p = problemasDestino(b, porDecidir);
  return [
    { id: "destino", nombre: "A dónde van", requerido: true, hecho: p.destino === null, pendiente: p.destino ?? "" },
    { id: "cantidad", nombre: "Cuántas", requerido: true, hecho: p.cantidad === null, pendiente: p.cantidad ?? "" },
    { id: "nota", nombre: etiquetaNota(b.destino), requerido: pideNota(b.destino) || p.nota !== null, hecho: p.nota === null && b.nota.trim() !== "", pendiente: p.nota ?? "" },
    { id: "quien", nombre: "Quién lo anota", requerido: true, hecho: responsableListo, pendiente: "Elige quién lo anota." },
  ];
}

/** Lo primero que impide anotar (para el aviso cuando la guía no alcanza), o `null`. */
export function primerProblema(b: BorradorDestino, porDecidir: number): string | null {
  const p = problemasDestino(b, porDecidir);
  return p.destino ?? p.cantidad ?? p.nota;
}

/** El título de la caja de la nota: lo que se pide según el destino. Sin destino, la nota a secas. */
export function etiquetaNota(destino: DestinoSegunda | null): string {
  if (destino === "donacion") return "Para quién";
  if (destino === "destruccion") return "Acta o quién la vio";
  return "Nota";
}

/** El ejemplo de la nota sigue al destino elegido (regla «Sugerencias coherentes», ADR-0290). Sin destino, nada: no promete un ejemplo de otro. */
export function sugerenciaDeNota(destino: DestinoSegunda | null): string {
  switch (destino) {
    case "remate":
      return "Ej. feria del sábado en el Taller";
    case "kilo":
      return "Ej. 3 kg al reciclador del mercado";
    case "donacion":
      return "Ej. Parroquia San José";
    case "destruccion":
      return "Ej. acta 12, la vio la encargada";
    default:
      return "";
  }
}

/** El pie de la caja de la nota: si se pide o no. */
export function pieNota(destino: DestinoSegunda | null): string {
  return pideNota(destino) ? `Se pide, hasta ${MAX_NOTA_DESTINO} letras` : "Opcional";
}

/** El pie de la caja de cuántas: el rango que acepta. */
export function pieCantidad(porDecidir: number): string {
  return porDecidir <= 1 ? "Queda 1 por decidir" : `De 1 a ${porDecidir}`;
}

/** La bajada de la hoja: cuántas quedan, en una línea corta. */
export function subtituloSegundas(s: Pick<SegundasDeOrden, "total" | "porDecidir">): string {
  if (s.total === 0) return "Esta orden no tiene segundas.";
  if (s.porDecidir === 0) return s.total === 1 ? "La segunda ya tiene destino." : `Las ${s.total} segundas ya tienen destino.`;
  // «Quedan 1 de 1 por decidir» se leía raro (/formidable 2026-12-04): si faltan todas, se dice así; si falta una, en singular.
  if (s.porDecidir >= s.total) return s.total === 1 ? "La segunda está por decidir." : `Las ${s.total} segundas están por decidir.`;
  return s.porDecidir === 1 ? `Queda 1 de ${s.total} por decidir.` : `Quedan ${s.porDecidir} de ${s.total} por decidir.`;
}

/**
 * El botón de la cabecera de la orden que abre la hoja. Con segundas por decidir y permiso para anotar, lo dice con su cuenta; si ya todas tienen destino (o
 * la cuenta solo puede mirar), «Destino de las segundas». `null` si la orden no tiene segundas ni nada anotado: no hay botón.
 */
export function botonDeSegundas(s: Pick<SegundasDeOrden, "total" | "porDecidir" | "puedeAnotar" | "anotaciones"> | null): string | null {
  if (!s || (s.total === 0 && s.anotaciones.length === 0)) return null;
  if (s.puedeAnotar && s.porDecidir > 0) return `Segundas por decidir (${s.porDecidir})`;
  return "Destino de las segundas";
}

/** Lo que la página sabe de cada fase sin pedir las segundas (`FasePagina`, sin importarla: estas reglas no dependen de la página). */
type FaseParaSegundas = { empezada: boolean; hechas: number; salieron: number; segundas: number; porVariante: readonly { fallasSegundas: number }[] };

/**
 * ¿La página de la orden pide sus segundas (`getSegundasDeOrden`)? Si la orden ya empezó, aunque hoy no tenga ninguna: una vuelta anulada o una falla
 * deshecha DESPUÉS de anotar el destino dejan 0 segundas con la anotación viva («Hay 1 anotada de más»), y solo la hoja deja deshacerla. Mirar solo las
 * segundas de hoy escondía el botón (/chaos 2026-12-03, semilla 2093). Una orden que no empezó no puede tener ni segundas ni destinos: no se pregunta.
 */
export function hayQueLeerSegundas(fases: readonly FaseParaSegundas[]): boolean {
  return fases.some((f) => f.empezada || f.hechas > 0 || f.salieron > 0 || f.segundas > 0 || f.porVariante.some((v) => v.fallasSegundas > 0));
}

/** Lo anotado de más, en una frase que dice qué hacer. `null` si no hay. */
export function avisoDeMas(deMas: number): string | null {
  if (deMas <= 0) return null;
  return deMas === 1 ? "Hay 1 anotada de más: deshaz una." : `Hay ${deMas} anotadas de más: deshaz las que sobran.`;
}

/** «2 a remate», «1 por kilo», «3 en donación», «1 a destrucción». */
export function fraseDeAnotacion(a: Pick<AnotacionDestino, "destino" | "cantidad">): string {
  const n = a.cantidad;
  switch (a.destino) {
    case "remate":
      return `${n} a remate`;
    case "kilo":
      return `${n} por kilo`;
    case "donacion":
      return `${n} en donación`;
    case "destruccion":
      return `${n} a destrucción`;
  }
}

/** Quién y cuándo, en frase: «Rosa Paz el 03/12 a las 16:34». */
export function quienYCuando(a: Pick<AnotacionDestino, "quien" | "cuando">): string {
  const { dia, hora } = diaYHoraLima(a.cuando);
  return `${a.quien ?? "Alguien"} el ${dia} a las ${hora}`;
}

/** El aviso de éxito al anotar: «Anotaste 2 a remate». */
export function textoAnotado(b: { destino: DestinoSegunda; cantidad: number }): string {
  return `Anotaste ${fraseDeAnotacion(b)}`;
}

/** Los argumentos de `anotar_destino_de_segundas`, con la nota vacía como `null`. */
export function argsAnotarDestino(produccionId: string, b: BorradorDestino, token: string) {
  const nota = b.nota.trim();
  return { p_produccion_id: produccionId, p_destino: b.destino, p_cantidad: cantidadEscrita(b.cantidad), p_nota: nota === "" ? null : nota, p_token: token };
}

/** Los errores que la base devuelve para un campo de la hoja: se dicen bajo ese campo (`guia.marcarError`). */
export function campoDelError(hint: string | null | undefined): "destino" | "cantidad" | "nota" | null {
  if (hint === "destino_invalido") return "destino";
  if (hint === "destino_cantidad_invalida" || hint === "destino_excede") return "cantidad";
  if (hint === "destino_sin_nota" || hint === "destino_nota_larga") return "nota";
  return null;
}
