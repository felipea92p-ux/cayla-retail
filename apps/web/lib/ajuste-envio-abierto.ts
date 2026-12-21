import { listaDicha } from "./lista-dicha";

// «Ajustar stock» y los envíos de Recibir que siguen abiertos (ENV-000049, 2026-12-16): lo que entró por una tanda («Llevar al stock») lo
// sigue contando el envío aunque después se reste con «Ajustar». La base dice qué prendas entraron así (`fn_envios_abiertos_de_las_prendas`);
// aquí se decide si hay que decirlo y con qué palabras. Es un aviso, no un candado: nada de esto cambia lo que se puede guardar.

/** Una prenda que entró por una tanda vigente de un envío abierto de la sede. */
export type EnvioDePrenda = {
  varianteId: string;
  despachoId: string;
  /** El número como se lee: «ENV-000049». */
  envio: string;
  /** Recibir todavía puede deshacer esa tanda (sigue en el almacén, sin factura ni dañadas): los mismos candados de `corregir_salida`. */
  seDeshace: boolean;
};

export type EnviosAbiertos = {
  /** La cuenta ve «Recibir mercadería»: sin eso, el enlace llevaría a «Sin acceso». */
  abreRecibir: boolean;
  envios: EnvioDePrenda[];
};

export const SIN_ENVIOS_ABIERTOS: EnviosAbiertos = { abreRecibir: false, envios: [] };

/** Lo que responde `fn_envios_abiertos_de_las_prendas`. Una fila que no se entiende se ignora: un aviso nunca inventa un envío. */
export function enviosAbiertosDesdeJson(data: unknown): EnviosAbiertos {
  if (!data || typeof data !== "object" || Array.isArray(data)) return SIN_ENVIOS_ABIERTOS;
  const d = data as Record<string, unknown>;
  const envios: EnvioDePrenda[] = [];
  for (const fila of Array.isArray(d.envios) ? d.envios : []) {
    if (!fila || typeof fila !== "object") continue;
    const f = fila as Record<string, unknown>;
    if (typeof f.variante_id !== "string" || typeof f.despacho_id !== "string" || typeof f.envio !== "string") continue;
    envios.push({ varianteId: f.variante_id, despachoId: f.despacho_id, envio: f.envio, seDeshace: f.se_deshace === true });
  }
  return { abreRecibir: d.abre_recibir === true, envios };
}

export type AvisoEnvioAbierto = { titulo: string; texto: string; enlaces: { href: string; texto: string }[] };

/**
 * El aviso de lo que se va a guardar: solo cuando se RESTA una prenda que entró por un envío abierto. `null` en los demás casos (sumar,
 * restar otra prenda, no haber leído todavía). Si Recibir ya no puede deshacer ninguna de esas tandas, no se manda allá a corregirlo (la
 * mayoría de las veces la prenda ya bajó al piso o se vendió): solo se dice que el envío la seguirá contando.
 */
export function avisoDeEnvioAbierto(
  lineas: readonly { variante: { varianteId: string }; delta: number }[],
  abiertos: EnviosAbiertos
): AvisoEnvioAbierto | null {
  const restan = new Set(lineas.filter((l) => l.delta < 0).map((l) => l.variante.varianteId));
  const suyas = abiertos.envios.filter((e) => restan.has(e.varianteId));
  if (suyas.length === 0) return null;
  const envios = [...new Map(suyas.map((e) => [e.despachoId, e])).values()].sort((a, b) => a.envio.localeCompare(b.envio));
  const uno = envios.length === 1;
  return {
    titulo: `Entró por ${listaDicha(envios.map((e) => e.envio))}`,
    texto: suyas.some((e) => e.seDeshace) ? "Corrígelo en Recibir." : uno ? "El envío lo seguirá contando." : "Los envíos lo seguirán contando.",
    enlaces: abiertos.abreRecibir
      ? envios.map((e) => ({ href: `/recibir/envio/${e.despachoId}`, texto: uno ? "Ver el envío" : `Ver ${e.envio}` }))
      : [],
  };
}
