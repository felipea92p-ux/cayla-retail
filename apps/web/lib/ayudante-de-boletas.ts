/**
 * ¿Esta Mac es la caja? Lo es si su ayudante (ADR-0304, `public/mac-etiquetas/servidor.sh`) tiene la ticketera: entonces la boleta sale
 * sin cuadro desde el Chrome de siempre y la estación imprime lo que se vende en el piso (ADR-0670). Aquí vive la pregunta al ayudante y
 * su respuesta, compartida por la estación, «Venta registrada» e `imprimirBoleta` (`components/impresion/imprimirBoleta.ts`).
 *
 * La MISMA pregunta dice si el ayudante ve la Brother (la estación de etiquetas del almacén). Desde ADR-0750 (2026-12-21) esa parte vale
 * también en una computadora con Windows (`public/windows-etiquetas/servidor.ps1`, mismo contrato): ahí `window.print()` con
 * `--kiosk-printing` se queda en espera si la pestaña no se ve, y por el ayudante la hoja sale igual. Las boletas NO: el ayudante de
 * Windows no las imprime y la caja de Windows sigue con su ventana «CAYLA Caja»; `comprobarBoletasPorAyudante` sigue siendo solo de la Mac.
 *
 * En Windows el marco pregunta solo con la marca `cayla-ayudante-windows` («este equipo ya vio al ayudante listo»): así Chrome no le
 * muestra el aviso «acceso a la red local» a cada caja y oficina. La ponen las pantallas que imprimen etiquetas
 * (`recordarAyudanteListo`, desde `useImpresionBrother`); el marco la escucha y empieza a preguntar sin recargar. La regla es pura
 * (`seLePreguntaAlAyudante`, `marcaTrasLaPregunta` en `lib/mac-etiquetas.ts`).
 *
 * Solo corre en el navegador. Sale de `imprimirBoleta.ts` (2026-11-24) para poder probar que la caja vuelve sola
 * (`lib/boletas-por-ayudante.test.ts`): las pruebas no resuelven el atajo `@/` de ese archivo.
 */
import {
  ayudanteImprimeBoletas,
  equipoConAyudante,
  estadoDelAyudante,
  marcaTrasLaPregunta,
  resultadoDeLaFalla,
  resultadoDeLaRespuesta,
  seLePreguntaAlAyudante,
  URL_AYUDANTE,
  type EquipoConAyudante,
  type ResultadoDeLaPregunta,
} from "./mac-etiquetas";
import { preferenciaLocal } from "./preferencia-local";

/** Cuánto se espera al ayudante al preguntarle si está. En una computadora sin él la respuesta llega al instante (conexión rechazada); lo
 *  que tarda es el aviso de Chrome «acceso a la red local» la primera vez, mientras la persona elige Permitir. */
const ESPERA_ESTADO_MS = 5000;
/** Cada cuánto se vuelve a preguntar mientras alguien escucha (la estación, «Venta registrada»). Instalar el ayudante o conectar la
 *  ticketera se nota sin recargar, y una respuesta fallida (el ayudante tardó más de 5 s, la ticketera estaba dormida) no deja a la
 *  caja apagada para siempre: el 2026-11-24 la estación de TRU se apagó así entre dos ventas del piso y dos boletas quedaron en la
 *  cola hasta recargar, porque solo se preguntaba al abrir la página. */
const VIGENCIA_MS = 30_000;

let conocido: boolean | null = null;
/** De la MISMA respuesta: ¿el ayudante ve la Brother? Esta computadora es entonces la estación de etiquetas del almacén (2026-12-21,
 *  `lib/estacion-de-etiquetas.ts`). Se lee de la pregunta de siempre: no se le pregunta dos veces al ayudante. */
let conBrother = false;
let cuando = 0;
let enCurso: Promise<void> | null = null;
const oyentes = new Set<() => void>();

/** El equipo de este navegador, si tiene ayudante: una Mac o una computadora con Windows (`equipoConAyudante`). Un celular o una tablet, `null`. */
export const equipoDelNavegador = (): EquipoConAyudante | null =>
  typeof navigator === "undefined" ? null : equipoConAyudante(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);

export const esMac = () => equipoDelNavegador() === "mac";

/** «Este equipo con Windows ya vio a su ayudante listo» (ADR-0750, 2026-12-21). Es del equipo, como la marca de la ventana. Sin ella, en
 *  Windows el marco no pregunta; «no» vale lo mismo que no tenerla. */
const marcaWindows = preferenciaLocal<"si" | "no">("cayla-ayudante-windows", ["si", "no"], "no");
const conMarca = () => marcaWindows.leer() === "si";
/** ¿El marco del ERP le pregunta al ayudante? En la Mac, siempre; en Windows, con la marca; en un celular, nunca. */
const elMarcoPregunta = () => seLePreguntaAlAyudante(equipoDelNavegador(), "marco", conMarca());
/** Desde cuándo el ayudante de Windows no contesta, seguido (`marcaTrasLaPregunta`). Vive con la pestaña: al recargar, empieza de nuevo. */
let fallandoDesde: number | null = null;

/** En Windows, lo que una respuesta del marco le hace a la marca: la pone con «listo»; la borra si no es el ayudante o si lleva 5 min
 *  seguidos sin conexión. Un tope de espera no la toca. */
function anotarEnLaMarca(resultado: ResultadoDeLaPregunta): void {
  const { accion, fallandoDesde: desde } = marcaTrasLaPregunta(resultado, fallandoDesde, Date.now());
  fallandoDesde = desde;
  if (accion === "poner" && !conMarca()) marcaWindows.fijar("si");
  if (accion === "borrar" && conMarca()) marcaWindows.fijar("no");
}

/** La pregunta del marco al ayudante, en una Mac o en un Windows con la marca; a lo más cada 30 s (`fresca`: ya, sin mirar la última
 *  respuesta). En otro equipo, no pregunta. De su respuesta salen las dos cosas: si imprime boletas (solo en una Mac) y si ve la Brother. */
function preguntarAlAyudante(fresca = false): Promise<void> {
  const equipo = equipoDelNavegador();
  if (!seLePreguntaAlAyudante(equipo, "marco", conMarca())) return Promise.resolve();
  if (!fresca && conocido !== null && Date.now() - cuando < VIGENCIA_MS) return Promise.resolve();
  enCurso ??= fetch(`${URL_AYUDANTE}/estado`, { cache: "no-store", signal: AbortSignal.timeout(ESPERA_ESTADO_MS) })
    .then((r) => r.json())
    // Las boletas, solo en una Mac (ADR-0750): en Windows la caja es la ventana «CAYLA Caja», diga lo que diga el ayudante.
    .then((j: unknown) => ({ si: equipo === "mac" && ayudanteImprimeBoletas(j), brother: estadoDelAyudante(j) === "listo", resultado: resultadoDeLaRespuesta(j) }))
    // relleno-a-proposito: sin respuesta del ayudante esta computadora no imprime boletas ni etiquetas sin cuadro; el reloj vuelve a preguntar en 30 s
    .catch((error: unknown) => ({ si: false, brother: false, resultado: resultadoDeLaFalla(error) }))
    .then(({ si, brother, resultado }) => {
      const cambio = si !== conocido || brother !== conBrother;
      conBrother = brother;
      conocido = si;
      cuando = Date.now();
      enCurso = null;
      // Después de guardar la respuesta: si borra la marca, `alCambiarLaMarca` avisa a la estación con todo ya al día.
      if (equipo === "windows") anotarEnLaMarca(resultado);
      if (cambio) oyentes.forEach((f) => f());
    });
  return enCurso;
}

/** ¿Esta Mac imprime la boleta por el ayudante? Pregunta a lo más cada 30 s (`fresca`: ya, sin mirar la última respuesta). Solo en una Mac:
 *  en Windows (aunque tenga el ayudante de etiquetas, ADR-0750) y en un celular responde `false` sin preguntar, y la boleta sigue por el
 *  cuadro o por la ventana «CAYLA Caja» como siempre, sin esperar a nadie. */
export function comprobarBoletasPorAyudante(fresca = false): Promise<boolean> {
  if (!esMac()) return Promise.resolve(false);
  return preguntarAlAyudante(fresca).then(() => conocido === true);
}

let reloj: number | undefined;
let soltarMarca: (() => void) | undefined;
/** La marca cambió (una pantalla vio al ayudante listo, aquí o en otra pestaña; o el marco la borró): con marca se pregunta ya, sin
 *  recargar; sin ella, la estación se apaga en el acto (`etiquetasPorAyudante.leer` la mira). */
const alCambiarLaMarca = () => {
  fallandoDesde = null;
  if (conMarca()) void preguntarAlAyudante(true);
  oyentes.forEach((f) => f());
};
/** Al volver a la pestaña (o al despertar la computadora), se pregunta de nuevo sin esperar al reloj: es cuando la persona mira la insignia. */
const alVolverALaPestana = () => {
  if (document.visibilityState === "visible") void preguntarAlAyudante(true);
};

/** Un solo reloj y un solo oyente de la pestaña para todos los que escuchan; nacen con el primero y se van con el último. Solo en una Mac o
 *  en Windows: en un celular o una tablet no hay ayudante a quien preguntar. Se escucha también la marca (solo cambia en Windows: en la
 *  Mac `recordarAyudanteListo` no la toca); en Windows sin ella el reloj corre pero no pregunta (`preguntarAlAyudante`): no hay viaje a
 *  la red. */
function vigilarAlAyudante(activo: boolean): void {
  if (activo && reloj === undefined && equipoDelNavegador() !== null) {
    reloj = window.setInterval(() => void preguntarAlAyudante(true), VIGENCIA_MS);
    document.addEventListener("visibilitychange", alVolverALaPestana);
    soltarMarca = marcaWindows.suscribir(alCambiarLaMarca);
  } else if (!activo && reloj !== undefined) {
    window.clearInterval(reloj);
    reloj = undefined;
    document.removeEventListener("visibilitychange", alVolverALaPestana);
    soltarMarca?.();
    soltarMarca = undefined;
  }
}

/** Para `useSyncExternalStore`: esta Mac es «la caja» porque su ayudante tiene la ticketera (la estación y «Venta registrada»). Mientras
 *  alguien escucha, se vuelve a preguntar cada 30 s y al volver a la pestaña. En Windows siempre es `false` (ADR-0750). */
export const boletasPorAyudante = {
  suscribir(alCambiar: () => void) {
    oyentes.add(alCambiar);
    void preguntarAlAyudante();
    vigilarAlAyudante(true);
    return () => {
      oyentes.delete(alCambiar);
      if (oyentes.size === 0) vigilarAlAyudante(false);
    };
  },
  leer: () => conocido === true,
  leerEnServidor: () => false,
};

/**
 * Un envío al ayudante falló: algo cambió en esta computadora (se desconectó la ticketera o la Brother, se detuvo el ayudante). Se
 * pregunta de nuevo ya y, hasta que conteste, vale la última respuesta. Antes se borraba la respuesta sin avisar a nadie: la caja se
 * apagaba en el siguiente dibujo de la pantalla y nadie volvía a preguntar hasta recargar.
 */
export function repreguntarAlAyudante(): void {
  void preguntarAlAyudante(true);
}

/** Para `useSyncExternalStore`: esta computadora (una Mac, o Windows desde ADR-0750) imprime etiquetas sin cuadro porque su ayudante ve
 *  la Brother (la estación de etiquetas del almacén). Comparte la pregunta, el reloj y los oyentes con `boletasPorAyudante`. Mira también
 *  si el marco puede preguntar: un Windows que perdió la marca deja de ser la estación en el acto, sin quedarse con la última respuesta. */
export const etiquetasPorAyudante = {
  suscribir: boletasPorAyudante.suscribir,
  leer: () => conBrother && elMarcoPregunta(),
  leerEnServidor: () => false,
};

/**
 * Una pantalla que imprime etiquetas (`useImpresionBrother`: Etiquetas, Rótulos, la hoja de Recibir) vio al ayudante listo. En Windows,
 * este equipo queda marcado y el marco empieza a preguntar sin recargar (`alCambiarLaMarca`): la estación aparece sola. En la Mac no hace
 * nada: ahí el marco ya pregunta.
 */
export function recordarAyudanteListo(): void {
  if (equipoDelNavegador() === "windows" && !conMarca()) marcaWindows.fijar("si");
}
