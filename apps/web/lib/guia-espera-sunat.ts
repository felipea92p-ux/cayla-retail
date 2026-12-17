// Esperar a SUNAT después de emitir una guía de remisión (Felipe 2026-12-17: «que se quede cargando hasta obtener una respuesta de éxito o
// rechazo»). Lucode recibe la guía y SUNAT contesta unos segundos después: mientras tanto la guía queda «enviada». La hoja pregunta cada
// pocos segundos (`POST /api/lucode/guia/consultar`, que no envía nada) hasta que SUNAT la acepta o la rechaza, o hasta el tope: pasado el
// tope no se inventa una respuesta, se dice que sigue en trámite y el barrido de cada 5 minutos sigue preguntando (principio 9).
// Lógica pura: quién pregunta, el reloj y la pausa llegan de afuera, para probarla sin red y sin esperar.

/** Cada cuánto se le pregunta a SUNAT. */
export const PAUSA_ENTRE_PREGUNTAS_MS = 3_000;
/** Hasta cuándo espera la hoja antes de decir «sigue en trámite». */
export const TOPE_DE_ESPERA_MS = 45_000;

/** SUNAT ya contestó: la guía no va a cambiar sola. */
export const sunatYaContesto = (estado: string | null | undefined): boolean => estado === "aceptado" || estado === "rechazado";

type Opciones = {
  pausaMs?: number;
  topeMs?: number;
  /** Para las pruebas: la pausa y el reloj. */
  dormir?: (ms: number) => Promise<void>;
  ahora?: () => number;
};

/**
 * Pregunta hasta que SUNAT conteste o se acabe el tiempo. `preguntar` devuelve lo que dijo el servidor, o `null` si no se pudo preguntar
 * (sin conexión, un error): eso no es una respuesta de SUNAT y se vuelve a intentar. Devuelve la respuesta definitiva, o `null` si el tope
 * llegó con la guía todavía en trámite.
 */
export async function esperarASunat<T extends { estado?: string | null }>(preguntar: () => Promise<T | null>, opciones: Opciones = {}): Promise<T | null> {
  const {
    pausaMs = PAUSA_ENTRE_PREGUNTAS_MS,
    topeMs = TOPE_DE_ESPERA_MS,
    dormir = (ms) => new Promise<void>((listo) => setTimeout(listo, ms)),
    ahora = Date.now,
  } = opciones;
  const limite = ahora() + topeMs;
  while (ahora() + pausaMs <= limite) {
    await dormir(pausaMs);
    const respuesta = await preguntar();
    if (respuesta && sunatYaContesto(respuesta.estado)) return respuesta;
  }
  return null;
}
