// La ronda POR PASOS del vigía de invariantes (ADR-0757): abrir, mirar una invariante por llamada y cerrar.
//
// EL PROBLEMA. Hasta el 2026-12-22 la ruta del cron llamaba a `retail.fn_correr_invariantes()`: TODAS las invariantes en una sola
// sentencia, que PostgREST corta a los 8 s. En 40 días se cortó unas 9 veces: la transacción se deshacía entera y esa madrugada no
// quedaba mirada ninguna. Aquí cada invariante (o cada parte de una que se mira por partes: INV-29, un mes por vez) va en su propia
// llamada, que es su propia transacción con su propio tope: una lenta no tumba a las demás y queda escrito cuál fue.
//
// CONTRATO
//   PROMETE: recorre los pasos EN ORDEN y de a uno (nunca en paralelo: el vigía no le pelea la base a nadie). Un paso que falla o se
//            corta no detiene la ronda: se anota, se saltan las partes que le quedaban a ESA invariante y se sigue con la siguiente. Si
//            se acaba el presupuesto de tiempo, lo que falta se anota «no le llegó el turno». Al cerrar le pasa a la base todo lo que no se
//            pudo mirar, y la base lo deja como `error` (nunca `limpia`). Devuelve lo que respondió la base al cerrar (el resumen de
//            `fn_invariantes_estado`), sin leerlo: eso lo hace `leerEstadoVigia`.
//   ASUME:   la migración 20261223010000. Si la base todavía no la tiene (`PGRST202` o `42883` al abrir), devuelve `sin_migracion` y
//            quien llama usa la función de siempre: la web se puede publicar antes o después de pegarla.
//   NO HACE: no avisa a Sentry ni decide qué es grave (la ruta y `vigia-invariantes-reglas.ts`). No reintenta un paso: un reintento de
//            una consulta que se cortó por tiempo volvería a cortarse y se comería el presupuesto de las demás.

/** Una llamada a una función de la base con la llave de servicio, cortada a los `topeMs` por quien llama. */
export type LlamarALaBase = (
  funcion: string,
  argumentos: Record<string, unknown>,
  topeMs: number,
) => Promise<{ data: unknown; error: { message: string; code?: string } | null }>;

/** Lo que la ronda no pudo mirar, como lo recibe `fn_invariantes_cerrar_ronda`. */
export type PasoSinMirar = { id: string; motivo: string; ms: number };

export type RondaDelVigia =
  | { tipo: "ya_corriendo" }
  | { tipo: "sin_migracion" }
  | { tipo: "fallo"; donde: "fn_invariantes_abrir_ronda" | "fn_invariantes_cerrar_ronda"; error: { message: string; code?: string } }
  | { tipo: "cerrada"; datos: unknown; pasos: number; sinMirar: PasoSinMirar[]; ms: number };

/**
 * La base corta cada paso a los 60 s (el `statement_timeout` de `fn_correr_invariante`); 5 s más para la red. Si PostgREST no
 * aplicara ese tope, el suyo (8 s) corta antes y el paso vuelve con 57014: tampoco se queda colgado.
 */
export const MS_TOPE_DE_UN_PASO = 65_000;
/** La ruta vive 300 s (`maxDuration`). La ronda se da 240: lo que sobra es para cerrar y avisar. */
export const MS_PRESUPUESTO_DE_LA_RONDA = 240_000;
/** Abrir y cerrar son escrituras chicas: si no responden en 20 s, la base no está para una ronda. */
const MS_TOPE_DE_ABRIR_Y_CERRAR = 20_000;

type Paso = { id: string; parte?: string };

const esTexto = (x: unknown): x is string => typeof x === "string" && x.length > 0;

/** `{ ok: true, ronda, pasos: [{ id, parte? }] }`, `"ya_corriendo"`, o `null` si la base respondió otra cosa. */
function leerRondaAbierta(datos: unknown): { ronda: string; pasos: Paso[] } | "ya_corriendo" | null {
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return null;
  const d = datos as Record<string, unknown>;
  if (d.ok === false) return d.motivo === "ya_corriendo" ? "ya_corriendo" : null;
  if (d.ok !== true || !esTexto(d.ronda) || !Array.isArray(d.pasos)) return null;
  const pasos: Paso[] = [];
  for (const p of d.pasos) {
    if (typeof p !== "object" || p === null) return null;
    const { id, parte } = p as Record<string, unknown>;
    if (!esTexto(id) || (parte !== undefined && parte !== null && !esTexto(parte))) return null;
    pasos.push(esTexto(parte) ? { id, parte } : { id });
  }
  return { ronda: d.ronda, pasos };
}

/** ¿El error de una llamada es «esa función todavía no existe en la base»? */
const faltaLaFuncion = (codigo: string | undefined) => codigo === "PGRST202" || codigo === "42883";

/** Por qué no se pudo mirar un paso, en una frase corta con el código: va a `invariantes_corridas.mensaje`, nunca a una pantalla. */
export function motivoDelCorte(error: { message: string; code?: string }): string {
  if (error.code === "57014") return "se cortó por tiempo (57014)";
  if (/TimeoutError|AbortError|aborted/i.test(error.message)) return "la base no respondió a tiempo";
  return `la llamada falló (${error.code || "sin código"}): ${error.message.slice(0, 160)}`;
}

export async function correrRondaPorPasos(
  llamar: LlamarALaBase,
  reloj: () => number = Date.now,
  presupuestoMs: number = MS_PRESUPUESTO_DE_LA_RONDA,
): Promise<RondaDelVigia> {
  const empezo = reloj();
  const abrir = await llamar("fn_invariantes_abrir_ronda", {}, MS_TOPE_DE_ABRIR_Y_CERRAR);
  if (abrir.error) {
    return faltaLaFuncion(abrir.error.code) ? { tipo: "sin_migracion" } : { tipo: "fallo", donde: "fn_invariantes_abrir_ronda", error: abrir.error };
  }
  const abierta = leerRondaAbierta(abrir.data);
  if (abierta === "ya_corriendo") return { tipo: "ya_corriendo" };
  if (abierta === null) {
    return { tipo: "fallo", donde: "fn_invariantes_abrir_ronda", error: { message: "fn_invariantes_abrir_ronda devolvió una forma inesperada" } };
  }

  const sinMirar: PasoSinMirar[] = [];
  const cortadas = new Set<string>();
  let sinTiempo = false;
  for (const paso of abierta.pasos) {
    // Una parte de esta invariante ya falló: sus otras partes no cambian nada (queda `error` igual) y le costarían tiempo a las demás.
    if (cortadas.has(paso.id)) continue;
    // Sin tiempo para otro paso entero: lo que falta queda anotado, no a medias.
    if (sinTiempo || reloj() - empezo + MS_TOPE_DE_UN_PASO > presupuestoMs) {
      sinTiempo = true;
      cortadas.add(paso.id);
      sinMirar.push({ id: paso.id, motivo: "no le llegó el turno: se acabó el tiempo de la ronda", ms: 0 });
      continue;
    }
    const antes = reloj();
    const r = await llamar(
      "fn_correr_invariante",
      paso.parte === undefined ? { p_ronda: abierta.ronda, p_invariante: paso.id } : { p_ronda: abierta.ronda, p_invariante: paso.id, p_parte: paso.parte },
      MS_TOPE_DE_UN_PASO,
    );
    const respondio = typeof r.data === "object" && r.data !== null && (r.data as { ok?: unknown }).ok === true;
    if (r.error || !respondio) {
      cortadas.add(paso.id);
      const parte = paso.parte === undefined ? "" : ` en la parte ${paso.parte}`;
      sinMirar.push({
        id: paso.id,
        motivo: `${r.error ? motivoDelCorte(r.error) : "la base respondió con otra forma"}${parte}`,
        ms: Math.max(0, Math.round(reloj() - antes)),
      });
    }
  }

  const cerrar = await llamar("fn_invariantes_cerrar_ronda", { p_ronda: abierta.ronda, p_sin_mirar: sinMirar }, MS_TOPE_DE_ABRIR_Y_CERRAR);
  if (cerrar.error) return { tipo: "fallo", donde: "fn_invariantes_cerrar_ronda", error: cerrar.error };
  return { tipo: "cerrada", datos: cerrar.data, pasos: abierta.pasos.length, sinMirar, ms: Math.max(0, Math.round(reloj() - empezo)) };
}
