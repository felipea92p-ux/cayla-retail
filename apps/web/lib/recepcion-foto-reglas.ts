// La foto de un modelo nuevo mientras se cuenta (Recibir ▸ Contar, ADR-0699; Felipe 2026-11-24: «que cuando detecte que se subió una foto salga
// cargándose… que haya la opción de quitar el fondo… y de quitar la foto o mantenerla»).
//
// CONTRATO
//   PROMETE: qué se ve en la miniatura (la foto tal cual o la sin fondo), qué franja dice que algo está en camino, cuándo toca pedir la versión
//            sin fondo y qué pasa a «Crear la prenda». Sin red, sin azar: lo mismo entra, lo mismo sale.
//   ASUME:   que «sin fondo» es la foto de catálogo con IA de siempre (`/api/fotos/catalogo`, ADR-0659): se paga por pedido, así que se pide
//            una vez por foto y se guarda, y apagar el interruptor solo vuelve a mostrar la original.
//   NO HACE: no decide si la cuenta puede usar la IA (lo dice `leerPermisoDeFotos`) ni sube nada: la foto vive en el navegador hasta crear.

/** La foto tomada de UN modelo. `sinFondo` es lo que eligió la persona para ESTA foto; `ia`, la versión sin fondo si ya llegó. */
export type FotoDelModelo<B = Blob, F = File> = {
  archivo: F;
  vista: string;
  sinFondo: boolean;
  ia?: { png: B; vista: string };
  /** La IA está preparando la versión sin fondo (≈25 s). */
  quitandoFondo?: boolean;
};

/**
 * Lo que entra a «Fotos y colores» al crear la prenda: la foto y, si ya se preparó, su versión sin fondo (no se vuelve a pagar). Si la versión sin
 * fondo todavía viene en camino (se pidió al contar o en el primer paso de la hoja), `iaEnCamino`: «Fotos y colores» espera ESA respuesta en vez de
 * pedir otra.
 */
export type FotoInicial<B = Blob, F = File> = { archivo: F; ia?: { png: B; usar: boolean }; iaEnCamino?: Promise<B | null> };

/** Los archivos que acepta «Tomar foto» o «Cambiar foto» de lo que se recibe: lo que `abrirFotoElegida` abre (HEIC y AVIF se convierten). */
export const ACEPTA_FOTO_TOMADA = "image/jpeg,image/png,image/webp,image/heic,image/heif,image/avif,.jpg,.jpeg,.png,.webp,.heic,.heif,.avif";

/** La foto que se ve: la sin fondo si se eligió y ya llegó; si no, la original. */
export function vistaDeLaFoto(f: Pick<FotoDelModelo<unknown, unknown>, "vista" | "sinFondo" | "ia"> | null | undefined): string | null {
  if (!f) return null;
  return f.sinFondo && f.ia ? f.ia.vista : f.vista;
}

/** La franja sobre la miniatura: algo está en camino. Lo que llega del celular manda: sin foto todavía no hay fondo que quitar. */
export type EstadoDeLaFoto = "cargando" | "quitando-fondo" | null;
export function estadoDeLaFoto(cargando: boolean, f: Pick<FotoDelModelo<unknown, unknown>, "sinFondo" | "quitandoFondo"> | null | undefined): EstadoDeLaFoto {
  if (cargando) return "cargando";
  if (f?.sinFondo && f.quitandoFondo) return "quitando-fondo";
  return null;
}

export const TEXTO_DEL_ESTADO: Record<Exclude<EstadoDeLaFoto, null>, string> = {
  cargando: "Cargando foto…",
  "quitando-fondo": "Quitando el fondo…",
};

/** ¿Hay que pedir la versión sin fondo? Solo si se eligió, la cuenta puede, no llegó todavía y no se está pidiendo ya. */
export function pideSinFondo(f: Pick<FotoDelModelo<unknown, unknown>, "sinFondo" | "ia" | "quitandoFondo"> | null | undefined, puedeIA: boolean): boolean {
  return Boolean(f && puedeIA && f.sinFondo && !f.ia && !f.quitandoFondo);
}

/**
 * Lo que pasa a «Crear la prenda». La versión sin fondo va aunque se haya apagado: allá queda «Usar la de IA» a mano, sin pagar otra vez. La que
 * todavía se está preparando va como `iaEnCamino` (el pedido que ya se hizo), para que no se pida otra.
 */
export function fotoParaCrear<B, F>(f: FotoDelModelo<B, F> | null | undefined, enCamino?: Promise<B | null> | null): FotoInicial<B, F>[] {
  if (!f) return [];
  if (f.ia) return [{ archivo: f.archivo, ia: { png: f.ia.png, usar: f.sinFondo } }];
  return [f.quitandoFondo && enCamino ? { archivo: f.archivo, iaEnCamino: enCamino } : { archivo: f.archivo }];
}

/** «Quitar fondo» en el primer paso de «Crear la prenda» arranca como llegó de Contar: encendido si ya trae su versión sin fondo elegida o si viene en camino. */
export function sinFondoAlLlegar(f: Pick<FotoInicial<unknown, unknown>, "ia" | "iaEnCamino">): boolean {
  return f.ia ? f.ia.usar : Boolean(f.iaEnCamino);
}

/**
 * La foto vuelve de «Crear la prenda» a Contar (se cambió o se le quitó el fondo en el primer paso): solo si Contar todavía tiene la que la hoja
 * reemplaza (`en`), para que una respuesta que llega tarde no pise una foto que se tomó después. La misma foto sin versión sin fondo no trae nada
 * nuevo. Dice qué se reusa de lo que ya estaba (sus vistas) y cómo queda «Quitar fondo».
 */
export function fotoQueVuelve<B, F>(
  antes: Pick<FotoDelModelo<B, F>, "archivo" | "ia"> | null | undefined,
  foto: FotoInicial<B, F>,
  en: F,
): { mismaFoto: boolean; mismaIA: boolean; sinFondo: boolean } | null {
  if (!antes || antes.archivo !== en) return null;
  const mismaFoto = antes.archivo === foto.archivo;
  if (mismaFoto && !foto.ia) return null;
  return { mismaFoto, mismaIA: mismaFoto && Boolean(antes.ia && foto.ia && antes.ia.png === foto.ia.png), sinFondo: foto.ia?.usar ?? false };
}

// ---- La foto contada, guardada en el aparato hasta crear la prenda (Felipe 2026-12-07; `lib/fotos-del-conteo-aparato.ts`) ----

/** Lo que se guarda de una foto contada: la foto, su versión sin fondo (si ya llegó) y lo elegido. */
export type FotoParaGuardar<B = Blob, F = File> = { archivo: F; ia: B | null; sinFondo: boolean };
/** Tal como queda en el aparato: por envío y por modelo (la llave de su parada), con cuándo se guardó. */
export type FotoGuardadaDelConteo<B = Blob, F = File> = FotoParaGuardar<B, F> & { llave: string; despachoId: string; clave: string; en: number };

/**
 * Lo que se guarda de la foto de AHORA. La versión sin fondo solo si ya llegó: una que se estaba preparando no sobrevive a recargar la página, y
 * entonces «Quitar fondo» vuelve apagado (lo que se ve es lo que se guardará; se enciende otra vez a mano).
 */
export function paraGuardar<B, F>(f: Pick<FotoDelModelo<B, F>, "archivo" | "ia" | "sinFondo">): FotoParaGuardar<B, F> {
  return { archivo: f.archivo, ia: f.ia?.png ?? null, sinFondo: Boolean(f.ia) && f.sinFondo };
}

/**
 * Qué cambió entre lo guardado en el aparato y lo de ahora: qué guardar (nuevo o distinto) y qué soltar (se quitó, o ya es de su prenda). El
 * «quitando el fondo…» de paso no cuenta: solo la foto, su versión sin fondo y lo elegido.
 */
export function cambiosDelAparato<B, F>(
  guardadas: ReadonlyMap<string, FotoParaGuardar<B, F>>,
  ahora: ReadonlyMap<string, Pick<FotoDelModelo<B, F>, "archivo" | "ia" | "sinFondo">>,
  deLaPrenda: ReadonlySet<string>,
): { guardar: string[]; soltar: string[] } {
  const guardar: string[] = [];
  for (const [clave, f] of ahora) {
    if (deLaPrenda.has(clave)) continue;
    const g = guardadas.get(clave);
    const p = paraGuardar(f);
    if (!g || g.archivo !== p.archivo || g.ia !== p.ia || g.sinFondo !== p.sinFondo) guardar.push(clave);
  }
  const soltar = [...guardadas.keys()].filter((clave) => !ahora.has(clave) || deLaPrenda.has(clave));
  return { guardar, soltar };
}

/** Una foto que nadie tocó en `dias` se borra del aparato: el envío ya se cerró, o la prenda se creó en otro aparato. */
export function fotoGuardadaVieja(g: Pick<FotoGuardadaDelConteo<unknown, unknown>, "en">, ahora: number, dias = 14): boolean {
  return ahora - g.en > dias * 24 * 60 * 60 * 1000;
}
