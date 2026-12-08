/* ====================================================================
   El foco vuelve a quien abrió la hoja (ADR-0736, 2026-12-07) · las decisiones, sin navegador

   El problema: `<Modal>` es controlado (no tiene botón disparador propio), así que al cerrarse Radix intentaba devolver el foco a
   un disparador que no existe y el foco caía en `<body>`. Quien usa el teclado perdía su lugar cada vez que cerraba una hoja: el
   próximo Tab arrancaba desde el principio de la página (WCAG 2.4.3, orden del foco). Solo las pantallas que pasaban
   `alCerrarEnfocar` lo resolvían, cada una a mano.

   La regla, en orden:
     · Al ABRIR, la hoja recuerda quién tenía el foco (`cadenaAlAbrir`). Si ese elemento vive dentro de otra hoja, recuerda también
       la cadena de esa: si la de abajo se va primero («¿Salir sin guardar?» → «Salir»), el foco vuelve a quien abrió la de abajo.
     · Al CERRAR, devuelve el foco solo si se PERDIÓ (quedó en `<body>`, se fue con la hoja). Si otra hoja ya lo tiene (una que
       reemplazó a esta) o la pantalla enfocó algo a propósito, es de ellos.
     · `alCerrarEnfocar` (lo que pidió la pantalla) sigue mandando, con su regla de siempre; quien abrió queda de respaldo.
     · Si la hoja sigue en el documento no es un cierre (React en modo estricto ensaya desmontar al abrir): nadie se mueve.

   Contrato. PROMETE: la lista de destinos en orden, sin repetidos y solo de elementos que siguen en el documento; quien la recorre
   los prueba uno por uno hasta que uno toma el foco (uno deshabilitado u oculto no lo toma). ASUME: quien llama sabe si la hoja
   sigue en el documento y dónde está el foco ahora (`components/ui/useFocoDeVuelta.ts`). NO PROMETE: que el foco llegue (eso
   lo dice el navegador al probar), ni elegir otro elemento cuando quien abrió desapareció (después de guardar, «la fila
   siguiente» la sigue eligiendo la pantalla con `alCerrarEnfocar`).
   ==================================================================== */

/** Dónde está el foco cuando la hoja termina de irse. */
export type FocoAlCerrar =
  /** En `<body>` o en ningún lado: se fue con la hoja. Es lo único que la hoja arregla sin que nadie se lo pida. */
  | "perdido"
  /** En otra hoja: una que se abrió en el lugar de esta (Vender: «Venta registrada» tras el ticket) o encima. Es suyo. */
  | "en-otra-hoja"
  /** En algo de la pantalla que alguien enfocó a propósito después del cierre. */
  | "en-la-pantalla";

/** Un elemento que podría recibir el foco, con lo que el navegador sabe de él en el momento del cierre. */
export type Candidato<E> = {
  el: E;
  /** Sigue en el documento (`isConnected`): una fila borrada o una hoja ya cerrada no. */
  conectado: boolean;
  /** Vive dentro de la hoja que tiene el foco ahora. Solo cuenta con `foco: "en-otra-hoja"`. */
  enLaHojaDelFoco?: boolean;
};

/** A quién darle el foco y cómo llega. */
export type Destino<E> = {
  el: E;
  /** «pedido» (`alCerrarEnfocar`), como siempre: se trae a la vista (suele ser «la fila siguiente», que puede quedar abajo) y la
      pieza que lo recibe reacciona como a cualquier foco. «vuelta» (quien abrió): devuelve el lugar y nada más. No mueve la página
      (quien abrió estaba a la vista cuando se tocó, como en el `<dialog>` del navegador) ni abre lo que se abre al recibir el foco:
      el combo no despliega su lista, porque la persona no entró a él, volvió. */
  tipo: "pedido" | "vuelta";
};

/**
 * Lo que la hoja recuerda al abrir: quién tenía el foco y, si vivía en otra hoja, la cadena que recordó esa al abrir.
 * `abridor` es `null` si el foco no estaba en ningún elemento (en Safari un clic no enfoca botones): no hay a quién volver.
 */
export function cadenaAlAbrir<E>(abridor: E | null, cadenaDeSuHoja: readonly E[] | undefined): E[] {
  if (abridor === null) return [];
  return [abridor, ...(cadenaDeSuHoja ?? [])];
}

/** A quién devolverle el foco al cerrar la hoja, en orden de preferencia (ver la regla arriba). Vacío: no se toca nada. */
export function aQuienDevolverElFoco<E>(c: {
  /** La hoja ya salió del documento. */
  cerrada: boolean;
  foco: FocoAlCerrar;
  /** `alCerrarEnfocar`: `undefined` si la pantalla no pidió nada; `null` si pidió y su ref está vacía. */
  pedido?: Candidato<E> | null;
  /** Lo que la hoja recordó al abrir (`cadenaAlAbrir`). */
  cadena: readonly Candidato<E>[];
}): Destino<E>[] {
  if (!c.cerrada) return [];
  const destinos: Destino<E>[] = [];
  const sumar = (candidato: Candidato<E>, tipo: Destino<E>["tipo"]) => {
    if (candidato.conectado && !destinos.some((d) => d.el === candidato.el)) destinos.push({ el: candidato.el, tipo });
  };
  // Lo pedido, con la regla de siempre: solo cede si otra hoja tiene el foco y no lo contiene.
  if (c.pedido && (c.foco !== "en-otra-hoja" || c.pedido.enLaHojaDelFoco)) sumar(c.pedido, "pedido");
  // Quien abrió (y la cadena de su hoja), solo si el foco se perdió: nunca se le quita a nadie.
  if (c.foco === "perdido") for (const candidato of c.cadena) sumar(candidato, "vuelta");
  return destinos;
}
