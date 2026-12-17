// La guía de remisión impresa por el ERP (Felipe 2026-12-17: «un PDF más elaborado como se hace con las boletas, manteniendo todos los datos
// relevantes»), con el código QR que vale ante SUNAT (Felipe: «QR de SUNAT»). Lógica pura: qué dice el papel y qué codifica su QR.
//
// El QR. Una guía que sale por un PSE (Lucode) no trae un QR de SUNAT ya dibujado: la RS 255-2015, art. 6 (texto de la RS 000123-2022), dice
// que se exhibe «el [QR] generado por el contribuyente a partir de la información proporcionada por la SUNAT en el CDR». Esa información es
// una dirección `https` de `sunat.gob.pe` en `DocumentResponse/DocumentReference/DocumentDescription` de la constancia (CDR) de una guía
// aceptada: el QR codifica EXACTAMENTE ese texto, y al abrirlo SUNAT muestra la guía. El QR del PDF de Lucode, en cambio, solo abre ese mismo
// PDF en su web (leído el 2026-12-17 en T003-1 de producción y en una guía del sandbox): sirve de respaldo si la constancia no lo trae.

import { type EntradaDelBorrador } from "./guias-remision-borrador";
import { fechaDelTraslado, type GuiaRemision } from "./guias-remision-reglas";

/** Una dirección `https` de un dominio de SUNAT (`sunat.gob.pe` o un subdominio). Cualquier otra no es el QR de SUNAT. */
export function esUrlHttpsDeSunat(valor: string | null | undefined): boolean {
  let u: URL;
  try {
    u = new URL(valor ?? "");
  } catch {
    // relleno-a-proposito: lo que no se lee como dirección no es el QR de SUNAT; el papel usa el respaldo de Lucode
    return false;
  }
  return u.protocol === "https:" && !u.username && !u.password && (u.hostname === "sunat.gob.pe" || u.hostname.endsWith(".sunat.gob.pe"));
}

const ENTIDADES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const desescapar = (t: string): string =>
  t
    .replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, "$1")
    .replace(/&(amp|lt|gt|quot|apos);/g, (m) => ENTIDADES[m] ?? m)
    .trim();

/** El texto del QR que SUNAT entrega en la constancia (CDR) de una guía aceptada, o null si no lo trae (o no es de SUNAT). */
export function qrDeLaConstancia(xml: string | null | undefined): string | null {
  if (!xml) return null;
  // Sin importar el prefijo del espacio de nombres (`cac:`, `cbc:` o ninguno).
  const m = /<(?:\w+:)?DocumentReference\b[^>]*>[\s\S]*?<(?:\w+:)?DocumentDescription\b[^>]*>([\s\S]*?)<\/(?:\w+:)?DocumentDescription>/.exec(xml);
  if (!m) return null;
  const texto = desescapar(m[1]);
  return esUrlHttpsDeSunat(texto) ? texto : null;
}

/** «14:35», la hora de emisión que dice el XML firmado de la guía (`IssueTime`), o null. */
export function horaDelXml(xml: string | null | undefined): string | null {
  const m = /<(?:\w+:)?IssueTime\b[^>]*>\s*(\d{2}):(\d{2})/.exec(xml ?? "");
  return m ? `${m[1]}:${m[2]}` : null;
}

export type QrDeGuia = { texto: string; deSunat: boolean };

/** Lo que codifica el QR del papel: el de SUNAT si la constancia lo trae; si no, el enlace a la guía en Lucode; si tampoco, nada. */
export function qrDeLaGuia(qrSunat: string | null, enlaceLucode: string | null): QrDeGuia | null {
  if (qrSunat && esUrlHttpsDeSunat(qrSunat)) return { texto: qrSunat, deSunat: true };
  if (enlaceLucode && /^https?:\/\//.test(enlaceLucode)) return { texto: enlaceLucode, deSunat: false };
  return null;
}

/** «T003-00000002»: el número como lo imprime un papel de SUNAT (el correlativo con 8 cifras). */
export function numeroImpreso(g: { serie: string; numero: number }): string {
  return `${g.serie}-${String(g.numero).padStart(8, "0")}`;
}

/** Lo que dice el papel, desde la guía tal como se guardó al emitirse (no desde lo que hoy diga el catálogo): lo mismo que el borrador. */
export function entradaDelPapel(g: GuiaRemision, hora: string | null): EntradaDelBorrador {
  const punto = (p: GuiaRemision["punto_partida"]) => ({ sede: p.sede, direccion: p.direccion, ubigeo: p.ubigeo, codigo: p.codigo_establecimiento });
  return {
    numero: numeroImpreso(g),
    hoy: g.fecha_emision,
    hora,
    modalidad: g.modalidad_transporte,
    fecha: fechaDelTraslado(g),
    empresa: { ruc: g.destinatario.numero_de_documento, razon_social: g.destinatario.denominacion },
    partida: punto(g.punto_partida),
    llegada: punto(g.punto_llegada),
    transportista: g.transportista ? { ruc: g.transportista.ruc, razon_social: g.transportista.denominacion } : null,
    vehiculo: g.vehiculo ? { placa: g.vehiculo.placa, categoria_m1_l: Boolean(g.vehiculo_m1_l) } : null,
    autoOMoto: g.modalidad_transporte === "02" && Boolean(g.vehiculo_m1_l),
    conductor: g.conductor,
    lineas: g.items.map((i) => ({ codigo: i.codigo_interno, descripcion: i.descripcion, cantidad: i.cantidad })),
    prendas: g.items.reduce((acc, i) => acc + i.cantidad, 0),
    traslado: null,
    pesoKg: Number(g.peso_bruto_total),
    bultos: g.numero_bultos,
    nota: g.observaciones,
  };
}

/** El nombre del PDF que guarda el navegador al imprimir: «Guia-de-remision-T003-2». */
export function tituloDeImpresionDeGuia(g: { serie: string; numero: number }): string {
  return `Guia-de-remision-${g.serie}-${g.numero}`;
}
