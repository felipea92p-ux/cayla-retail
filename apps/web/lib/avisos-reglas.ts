/**
 * Reglas puras de los avisos de arriba a la derecha (`components/ui/Avisos.tsx`, ADR-0146): cuánto dura
 * cada uno y qué pasa con la pila cuando la pantalla se ocupa con otra petición (ADR-0149). Sin React ni
 * DOM, para poder probarlas (`avisos-reglas.test.ts`).
 *
 * Nacen del 2026-10-14 (ADR-0146, «Actualización 2026-10-14»): en Producción, «Traer de vuelta» y luego
 * «Enviar a maquila» dejaban DOS «Deshacer» a la vista, y el primero volvía a aplicar una etapa vieja. Pasaba
 * porque, con otra petición en curso, las tarjetas se desmontaban y al liberarse la pantalla se montaban de
 * nuevo con el reloj desde cero: un aviso que la persona ya había visto resucitaba como si fuera nuevo.
 */

export type TonoAviso = "exito" | "error" | "aviso" | "proceso";

/** Lo que se va solo: éxito 4 s, advertencia 6 s, error 8 s. Un proceso no tiene reloj: lo cierra el código. */
export const DURACION: Record<TonoAviso, number | null> = { exito: 4000, aviso: 6000, error: 8000, proceso: null };

/**
 * Un aviso con un botón («Deshacer», «Recargar», «Agregar y registrar la bajada») hay que leerlo Y decidir:
 * 7 s como mínimo. Un «Deshacer» de 4 s es una trampa (lo dijo el comentario de `avisar.exito` desde el
 * 2026-09-21, pero cada pantalla tenía que acordarse de pasar `duracion`; Producción no lo hacía).
 */
export const DURACION_CON_ACCION = 7000;

/**
 * Cuánto dura un aviso a la vista, en ms, o `null` si no tiene reloj (proceso). Quien pide una `duracion`
 * decide (más larga o más corta); sin ella, un aviso con acción no baja de `DURACION_CON_ACCION`.
 */
export function duracionDe(tono: TonoAviso, opciones?: { accion?: unknown; duracion?: number }): number | null {
  if (tono === "proceso") return null;
  if (opciones?.duracion !== undefined) return opciones.duracion;
  const base = DURACION[tono] as number;
  return opciones?.accion ? Math.max(base, DURACION_CON_ACCION) : base;
}

export type EnLaPila = { id: number; tono: TonoAviso; visto: boolean };

/**
 * Cuánto tiene que estar un aviso a la vista para darlo por visto (2026-12-16). Antes «visto» era «se montó» (con las animaciones
 * apagadas, lo de fábrica desde el ADR-0625) o los 520 ms del anillo: el `router.refresh()` que sigue a un guardado ocupaba la pantalla
 * 1 ms después de pintarlo y el aviso, ya «visto», no volvía nunca (en Vitrina, Proveedores y Procesos duraba 1 ms). Un aviso que nadie
 * alcanzó a leer no está visto: espera a que la pantalla se libere y sale entero.
 */
export const MS_PARA_DARLO_POR_VISTO = 1500;

/**
 * Vigila una tarjeta que está a la vista: avisa UNA vez que ya cuenta como vista, a los `MS_PARA_DARLO_POR_VISTO` o antes si la persona
 * tocó o tecleó algo que no es un aviso (ya siguió con lo suyo: su «Deshacer» quedó viejo, como en «Traer de vuelta» y luego «Enviar a
 * maquila»). Devuelve cómo dejar de vigilar: la tarjeta lo llama al desmontarse, y si se desmontó antes de tiempo (la pantalla se ocupó)
 * no cuenta como vista. `pagina` es el `document`; se pide por parámetro para probarlo sin DOM.
 */
export function vigilarSiSeVio(pagina: EventTarget, esDeUnAviso: (objetivo: EventTarget | null) => boolean, alVerse: () => void): () => void {
  const eventos = ["pointerdown", "keydown"] as const;
  // Como objeto y no `true`: el `removeEventListener` de Node ignora el booleano y en la prueba los escuchas quedaban puestos.
  const enCaptura = { capture: true };
  let listo = false;
  const dejar = () => {
    clearTimeout(reloj);
    eventos.forEach((e) => pagina.removeEventListener(e, alTocar, enCaptura));
  };
  const ver = () => {
    if (listo) return;
    listo = true;
    dejar();
    alVerse();
  };
  const alTocar = (e: Event) => {
    if (!esDeUnAviso(e.target)) ver();
  };
  const reloj = setTimeout(ver, MS_PARA_DARLO_POR_VISTO);
  // En captura: un control que detiene el evento (un combo, una hoja que se queda con el Escape) no esconde que la persona siguió.
  eventos.forEach((e) => pagina.addEventListener(e, alTocar, enCaptura));
  return dejar;
}

/**
 * El aviso estuvo a la vista lo suficiente, o la persona siguió con otra cosa: desde ahí cuenta como visto (`vigilarSiSeVio`).
 * Devuelve la misma referencia si no cambia nada (`useSyncExternalStore` compara por identidad).
 */
export function conVisto<T extends EnLaPila>(pila: readonly T[], id: number): readonly T[] {
  const aviso = pila.find((a) => a.id === id);
  if (!aviso || aviso.visto) return pila;
  return pila.map((a) => (a.id === id ? { ...a, visto: true } : a));
}

/**
 * La pantalla se ocupó (otra carga o guardado, ADR-0149): lo que ya se vio no vuelve. La persona ya leyó
 * «Guardado» y pasó a lo siguiente; si vuelve a aparecer con el reloj nuevo parece otro guardado, y su
 * «Deshacer» ya es viejo (puede deshacer sobre un estado que cambió después). Lo que todavía no se vio se
 * queda esperando a que la pantalla se libere, como siempre. Un proceso nunca se retira: sigue corriendo.
 * Devuelve la misma referencia si no cambia nada.
 */
export function retirarLoVisto<T extends EnLaPila>(pila: readonly T[]): readonly T[] {
  const quedan = pila.filter((a) => a.tono === "proceso" || !a.visto);
  return quedan.length === pila.length ? pila : quedan;
}

/*
 * Apartar un aviso con el dedo (ADR-0479, actividad 8). En el teléfono no hay mouse que lo pause ni ✕ que aparezca al
 * pasar por encima: el aviso se aparta como una notificación del celular, de lado (a cualquiera de los dos) o hacia
 * arriba. Hacia abajo no hay a dónde: resiste y vuelve.
 */

/** Recorrido mínimo antes de decidir (el mismo de la hoja, `lib/hoja-gesto.ts`): un toque que tiembla no arrastra. */
const MINIMO_AVISO = 6;
/** Un tirón: 0,45 px/ms en el sentido en que se va (el mismo de pasar de registro en el cajón). */
const TIRON_AVISO = 0.45;

export type SalidaAviso = "izquierda" | "derecha" | "arriba";

/** ¿Hacia qué eje va el dedo? `null` mientras no recorre lo mínimo. Lo que va más de lado que de alto es de lado. */
export function ejeDelAviso(dx: number, dy: number): "x" | "y" | null {
  if (Math.abs(dx) < MINIMO_AVISO && Math.abs(dy) < MINIMO_AVISO) return null;
  return Math.abs(dx) > Math.abs(dy) ? "x" : "y";
}

/**
 * Dónde queda la tarjeta mientras el dedo la lleva: de lado, 1 a 1; hacia arriba, 1 a 1; hacia abajo, con resistencia
 * (se frena como la hoja más arriba de abierta, sin rebote).
 */
export function posicionDelAviso(eje: "x" | "y", d: number): number {
  if (eje === "x" || d <= 0) return d;
  const tope = 24;
  return tope * (1 - Math.exp(-d / tope));
}

/**
 * Al soltar: se va si recorrió un tercio del ancho (de lado) o la mitad de su alto (hacia arriba), o si fue un tirón en ese
 * sentido. Si no, `null`: vuelve a su lugar.
 */
export function salidaDelAviso(eje: "x" | "y", d: number, v: number, tamano: number): SalidaAviso | null {
  if (eje === "x") {
    if (d === 0) return null;
    const decidido = Math.abs(d) > tamano / 3 || (Math.abs(v) > TIRON_AVISO && Math.sign(v) === Math.sign(d));
    return decidido ? (d < 0 ? "izquierda" : "derecha") : null;
  }
  return d < 0 && (-d > tamano / 2 || v < -TIRON_AVISO) ? "arriba" : null;
}

/** Cuánto se ve la tarjeta mientras se aparta: se apaga con el recorrido, nunca del todo (todavía la lleva el dedo). */
export function opacidadDelAviso(eje: "x" | "y", d: number, tamano: number): number {
  if (tamano <= 0 || (eje === "y" && d > 0)) return 1;
  return Math.max(0.25, 1 - (Math.abs(d) / tamano) * 0.75);
}
