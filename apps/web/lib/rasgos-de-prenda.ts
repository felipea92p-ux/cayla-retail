import type { Rasgo } from "./margen-por-rasgos";

// «¿Qué tiene esta prenda?» (ADR-0700, versión A elegida por Felipe el 2026-11-29 en docs/maquetas/casillas-precio-2026-11/): el ícono de cada
// casilla y la pregunta que ayuda a reconocerla. Va por `codigo`, nunca por el nombre visible (el Admin lo puede renombrar), como ADR-0290 con
// `prefijo`. Una casilla que crea el Admin no tiene ícono ni pregunta propios: lleva el de respaldo y solo su ayuda. Los íconos no se usaban en
// otra parte del ERP cuando se eligieron (Sparkles es la IA, Scissors el Taller, Ruler las tallas, Layers las categorías, Tag las etiquetas).

/** Los nombres de lucide que puede llevar una casilla; el componente los convierte en su ícono. */
export type IconoDeRasgo = "gem" | "flame" | "waves" | "pen-tool" | "spool" | "badge-check" | "asterisk";

const ICONOS: Readonly<Record<Rasgo, IconoDeRasgo>> = {
  nadie_la_tiene: "gem", // lo único y escaso
  en_tendencia: "flame", // lo que está caliente esta temporada
  tela_que_se_nota: "waves", // la caída y el peso de la tela
  detalle_de_diseno: "pen-tool", // el trazo propio
  acabado_y_confeccion: "spool", // el hilo de la costura bien hecha
  marca_conocida: "badge-check", // el sello que el cliente reconoce
};

/** El respaldo de una casilla nueva del Admin: «algo más que tiene», sin significado previo en el ERP. */
export const ICONO_DE_RESPALDO: IconoDeRasgo = "asterisk";

export function iconoDeRasgo(codigo: Rasgo): IconoDeRasgo {
  return ICONOS[codigo] ?? ICONO_DE_RESPALDO;
}

const PREGUNTAS: Readonly<Record<Rasgo, string>> = {
  nadie_la_tiene: "Pregúntate: ¿la venden en la tienda de al lado?",
  en_tendencia: "Pregúntate: ¿te la pidieron o la viste en redes este mes?",
  detalle_de_diseno: "Pregúntate: ¿se ve desde la puerta de la tienda?",
  acabado_y_confeccion: "Pregúntate: ¿por dentro está igual de limpia que por fuera?",
};

/** La pregunta para reconocer una casilla que se marca a mano; `null` para las que llegan solas y las que creó el Admin. */
export function preguntaDeRasgo(codigo: Rasgo): string | null {
  return PREGUNTAS[codigo] ?? null;
}

/** Lo que dice todo «?» de una casilla al final: el +N es un punto de partida (ADR-0700: se calibra con las ventas). */
export function pieDeRasgo(puntos: number): string {
  return `El +${puntos} % es un punto de partida: se ajusta con tus ventas.`;
}
