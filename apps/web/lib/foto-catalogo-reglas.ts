// «Catálogo con IA» (Editar y Nuevo producto): lo que no depende del navegador ni del servidor. El pedido a OpenAI vive en
// `openai-imagen-reglas.ts`; aquí, las medidas, los límites y el tope por persona.

/** La IA entrega 1024×1280: más de 1.600 px por lado no le suma nada y hace pasar el pedido del tope de Vercel (4,5 MB). */
export const LADO_MAXIMO_IA = 1600;
/** Lo que el servidor acepta por foto ya achicada. Cuatro fotos de 1 MB entran bajo los 4,5 MB de Vercel. */
export const MAX_BYTES_POR_FOTO_IA = 1024 * 1024;
/**
 * Pedidos por persona por minuto. Una prenda tiene a lo sumo 6 u 8 colores; 12 por minuto alcanza para prepararlos todos y frena un bucle
 * desbocado que gastaría el saldo de la cuenta (el mismo criterio que el padrón, `app/api/padron/route.ts`).
 */
export const TOPE_POR_MINUTO = 12;

/**
 * Cuánto espera el NAVEGADOR la respuesta de `/api/fotos/catalogo`. El servidor corta a OpenAI a los 120 s y Vercel corta la función a los 150 (`maxDuration`):
 * pasado eso ya no va a llegar nada. Sin tope, una red que se queda muda dejaba la tarjeta en «Arreglando la foto con IA…» para siempre, sin poder crear la
 * prenda ni quitar la foto (auditoría 2026-11-15). Va por encima de los 150 para no cortar una respuesta que sí viene en camino.
 */
export const ESPERA_DEL_NAVEGADOR_MS = 160_000;

/**
 * Los lados (el mayor) con los que se intenta achicar una foto para la IA hasta que entre bajo `MAX_BYTES_POR_FOTO_IA`: primero `maximo` y después de a 20 %
 * menos, nunca bajo 480 px (la IA entrega 1024×1280: menos que eso ya no sirve de molde). El molde viaja en WebP para conservar su transparencia; un navegador
 * que no escribe WebP devuelve PNG sin avisar, que con 1.600 px pesa más de 1 MB: el servidor lo rechazaba con «pesa demasiado» en cada color después del
 * primero, y reintentar daba lo mismo (auditoría 2026-11-15).
 */
export function ladosParaAchicar(maximo: number = LADO_MAXIMO_IA, minimo = 480): number[] {
  const lados: number[] = [];
  for (let lado = maximo; lado >= minimo; lado = Math.floor(lado * 0.8)) lados.push(lado);
  return lados.length > 0 ? lados : [maximo];
}

/** El tamaño al que se achica una foto para la IA: el lado mayor a `maximo` como mucho, sin agrandar nunca y sin deformarla. */
export function medidasParaIA(ancho: number, alto: number, maximo: number): { ancho: number; alto: number } {
  const escala = Math.min(1, maximo / Math.max(ancho, alto));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

/**
 * El tope por persona: `usos` es la ventana de cada persona (desde cuándo cuenta y cuántos lleva). Devuelve la ventana nueva y si se pasó.
 * Pura para poder probarla; el servidor guarda las ventanas en memoria (es un freno razonable, no un candado: cada instancia cuenta las suyas).
 */
export function contarPedido(
  ventana: { desde: number; usos: number } | undefined,
  ahora: number,
  tope = TOPE_POR_MINUTO,
): { ventana: { desde: number; usos: number }; excede: boolean } {
  if (!ventana || ahora - ventana.desde > 60_000) return { ventana: { desde: ahora, usos: 1 }, excede: false };
  const nueva = { desde: ventana.desde, usos: ventana.usos + 1 };
  return { ventana: nueva, excede: nueva.usos > tope };
}

// ---------- El par: la foto real y su versión de catálogo ----------
// La foto real se sube tal cual, como siempre (`fotos/<id>.<ext>`, ADR-0442), y su versión de catálogo vive a su lado con el mismo nombre más
// `.ia.png` (`fotos/<id>.jpg.ia.png`). Así, desde la foto de IA se llega a la real sin otra tabla ni columna: «Usar mi foto» y el molde salen
// del nombre. La base no cambia (la fila de `producto_fotos` guarda la URL que se elige).

const SUFIJO_IA = ".ia.png";

/** Dónde se guarda la versión de catálogo de una foto real ya subida. */
export function rutaDeLaFotoIA(rutaOriginal: string): string {
  return `${rutaOriginal}${SUFIJO_IA}`;
}

/** ¿Esta URL es una foto de catálogo hecha con IA? */
export function esFotoIA(url: string): boolean {
  return url.split("?")[0].endsWith(SUFIJO_IA);
}

/** La foto real de la que salió una foto de catálogo, o `null` si la URL no es de IA. */
export function originalDeLaFotoIA(url: string): string | null {
  const limpia = url.split("?")[0];
  return limpia.endsWith(SUFIJO_IA) ? limpia.slice(0, -SUFIJO_IA.length) : null;
}

/**
 * El MOLDE de una prenda: la foto de catálogo del primer color (en el orden de sus variantes) que ya la tiene, para que los demás colores salgan
 * con la misma estructura (Felipe 2026-11-13; medido: 99 % de la silueta). `null` si ningún color tiene foto de IA todavía.
 */
export function moldeDeLaPrenda(colores: readonly string[], fotos: readonly { url: string; colorCodigo: string | null }[]): string | null {
  for (const c of colores) {
    const ia = fotos.find((f) => f.colorCodigo === c && esFotoIA(f.url));
    if (ia) return ia.url;
  }
  // La foto «para todos los colores» (sin color) nunca es molde: puede mostrar la prenda en otra forma (formidable, 2026-11-13).
  return fotos.find((f) => f.colorCodigo !== null && esFotoIA(f.url))?.url ?? null;
}

/**
 * Qué molde usa el color que se va a preparar, con la MISMA regla que la hoja usa para decir «saldrá con la misma forma de…» (revisión del
 * 2026-11-16: la hoja y el pedido usaban reglas distintas):
 * - «molde»: el molde de la prenda es de OTRO color: se usa ese;
 * - «sin-molde»: se rehace el color que ES el molde, o es la foto «para todos los colores»: va sin molde y no espera a nadie. Rehacer el molde con
 *   otro color hecho a partir de él traería de vuelta lo que se quiere arreglar (el pantalón de lino que salió buzo, y su segundo color, copia suya);
 * - «ninguno»: la prenda todavía no tiene molde: el color espera al que se está preparando, o pasa a serlo.
 */
export function moldeAlPreparar(
  colores: readonly string[],
  fotos: readonly { url: string; colorCodigo: string | null }[],
  color: string | null,
): { tipo: "molde"; url: string } | { tipo: "sin-molde" } | { tipo: "ninguno" } {
  if (color === null) return { tipo: "sin-molde" };
  const url = moldeDeLaPrenda(colores, fotos);
  if (!url) return { tipo: "ninguno" };
  const colorDelMolde = fotos.find((f) => f.url === url)?.colorCodigo ?? null;
  return colorDelMolde === color ? { tipo: "sin-molde" } : { tipo: "molde", url };
}

/**
 * Qué imagen es un archivo por sus primeros bytes (JPEG, PNG o WebP), o `null` si no es ninguna. El servidor no confía en el nombre ni en el
 * tipo que declara el navegador: un texto con nombre «.jpg» llegaba a OpenAI y se pagaba una llamada inútil (/chaos, 2026-11-13).
 */
export function firmaDeImagen(b: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return "png";
  const ascii = (desde: number, hasta: number) => String.fromCharCode(...b.slice(desde, hasta));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

/** El aviso cuando la IA falla y queda la foto real; `deQue` es «de Verde agua» o «para todos los colores» (/chaos, 2026-11-13). */
export function avisoIANoRespondio(deQue: string): string {
  return `La IA no respondió: quedó tu foto ${deQue}.`;
}

/**
 * Los módulos con los que una cuenta puede pedir la foto de catálogo con IA: basta UNO. Productos es quien sube fotos; Recibir, quien toma la
 * foto de una prenda que llega sin aviso y la crea ahí mismo (Felipe 2026-12-07: «que la imagen se pase por la IA… como desde editar producto»,
 * y que la use quien recibe aunque no tenga Productos). Guardarla al recibir lo decide `fn_puede_guardar_fotos_al_recibir` (ADR-0737), no esta lista.
 */
export const MODULOS_CON_FOTO_IA = ["productos", "recibir"] as const;

/** ¿Ve alguno de `MODULOS_CON_FOTO_IA`? Una respuesta que no llegó (`null`) cuenta como no. */
export function puedePedirFotoIA(ve: Readonly<Record<(typeof MODULOS_CON_FOTO_IA)[number], boolean | null>>): boolean {
  return MODULOS_CON_FOTO_IA.some((m) => ve[m] === true);
}
