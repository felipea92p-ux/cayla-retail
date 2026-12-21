import "server-only";
import { horaDelXml, qrDeLaConstancia, qrDeLaGuia, type QrDeGuia } from "./guia-impresa-reglas";
import { urlDeLucodePermitida, type GuiaRemision } from "./guias-remision-reglas";
import { capturarError } from "./errores";

// Lo que la guía impresa necesita de afuera (Felipe 2026-12-17: «QR de SUNAT»): la constancia (CDR) de la guía aceptada, de donde sale el
// texto del QR, y el XML firmado, de donde sale la hora de emisión. Las dos las tiene Lucode en las direcciones que la base guardó al
// aceptarse. Solo servidor: el navegador no puede leer otro dominio, y aquí se baja solo de Lucode (`urlDeLucodePermitida`).
//
// Todo puede fallar (principio 9): si Lucode no responde o la constancia no trae el QR, el papel sale igual, con el enlace de Lucode
// como QR de respaldo y sin la hora. Nunca se inventa un QR.

const TIEMPO_MS = 10_000;

async function leerTexto(url: string | null, lucodeLocal: string | null, que: string, guia: string): Promise<string | null> {
  if (!url || !urlDeLucodePermitida(url, lucodeLocal)) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(TIEMPO_MS), cache: "no-store", redirect: "error" });
    if (!r.ok) return null;
    return await r.text();
  } catch (e) {
    capturarError(`guia impresa: no se pudo leer ${que} de Lucode`, e, { guia });
    // relleno-a-proposito: sin la constancia o el XML, el papel sale con el QR de respaldo y sin la hora
    return null;
  }
}

/** El QR (de SUNAT, o el respaldo de Lucode) y la hora de emisión de una guía aceptada. */
export async function leerQrYHoraDeGuia(
  g: Pick<GuiaRemision, "serie" | "numero" | "cdr_url" | "xml_url" | "pdf_url">,
): Promise<{ qr: QrDeGuia | null; hora: string | null }> {
  const lucodeLocal = process.env.NODE_ENV === "development" ? (process.env.LUCODE_URL_LOCAL ?? null) : null;
  const numero = `${g.serie}-${g.numero}`;
  const [cdr, xml] = await Promise.all([leerTexto(g.cdr_url, lucodeLocal, "la constancia", numero), leerTexto(g.xml_url, lucodeLocal, "el XML", numero)]);
  const enlaceLucode = g.pdf_url && urlDeLucodePermitida(g.pdf_url, lucodeLocal) ? g.pdf_url : null;
  return { qr: qrDeLaGuia(qrDeLaConstancia(cdr), enlaceLucode), hora: horaDelXml(xml) };
}
