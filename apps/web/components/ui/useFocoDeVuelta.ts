"use client";

import { useCallback, useMemo, useState, type RefObject } from "react";
import { aQuienDevolverElFoco, cadenaAlAbrir, type Candidato, type FocoAlCerrar } from "@/lib/hojas-foco-de-vuelta";

/* ====================================================================
   useFocoDeVuelta · al cerrarse, la hoja devuelve el foco a quien la abrió (ADR-0736, 2026-12-07)

   `<Modal>` no tiene disparador (es controlado): Radix intentaba devolverle el foco a uno que no existe y el foco caía en `<body>`.
   Quien usa el teclado perdía su lugar al cerrar cada hoja. Ahora la hoja lo arregla sola y una pantalla nueva no hace nada;
   `alCerrarEnfocar` queda para un destino DISTINTO de quien abrió (Vender: el escáner; después de guardar: la fila siguiente).
   Las decisiones, sin navegador y con su prueba, en `lib/hojas-foco-de-vuelta.ts`; aquí solo se le pregunta al documento.

   Cómo se usa (`<Modal>`): `enlazar` en el ref del `Dialog.Content` y `alCerrar` en su `onCloseAutoFocus`. Radix llama a
   `onCloseAutoFocus` un tick DESPUÉS de desmontar la hoja (`setTimeout` del FocusScope): para entonces el foco ya cayó en
   `<body>` o lo tomó otra hoja. Llamar `preventDefault` le quita a Radix su intento de enfocar el disparador inexistente.
   ==================================================================== */

/** Lo que recordó cada hoja abierta, por su `Dialog.Content`: la lee una hoja que se abre desde adentro de otra. */
const cadenas = new WeakMap<Element, readonly HTMLElement[]>();

/** Una hoja de Radix (o un diálogo cualquiera): lo que el foco puede tener «en otra hoja». */
const HOJA = '[role="dialog"], [role="alertdialog"]';

/** Verdadero solo mientras dura el `focus()` de una vuelta: el navegador corre los eventos de foco adentro de esa llamada. */
let volviendo = false;

/**
 * ¿Este foco lo devuelve una hoja que se cerró? Lo pregunta en su `onFocus` la pieza que abre algo al recibir el foco (el combo
 * despliega su lista): la persona no entró, volvió, y la pieza queda como estaba antes de abrir la hoja (ADR-0736). El foco que
 * pide la pantalla con `alCerrarEnfocar` no cuenta: ese llega como siempre.
 */
export function esFocoQueVuelve(): boolean {
  return volviendo;
}

/** El elemento con el foco, o `null` si el foco no está en ninguno (`<body>`: se perdió). */
function conElFoco(): Element | null {
  const activo = document.activeElement;
  return !activo || activo === document.body || activo === document.documentElement ? null : activo;
}

export function useFocoDeVuelta(pedido?: RefObject<HTMLElement | null>) {
  // Al ABRIR: en el primer render de la hoja, antes de que Radix lleve el foco adentro (lo hace en un efecto, con la hoja ya en el
  // documento). Es un estado y no un efecto a propósito: si esta hoja reemplaza a otra en el mismo instante, la de antes todavía
  // está en el documento mientras se dibuja la nueva, y su cadena se puede leer.
  const [cadena] = useState<readonly HTMLElement[]>(() => {
    if (typeof document === "undefined") return [];
    const activo = conElFoco();
    const abridor = activo instanceof HTMLElement ? activo : null;
    const suHoja = abridor?.closest(HOJA);
    return cadenaAlAbrir(abridor, suHoja ? cadenas.get(suHoja) : undefined);
  });

  const enlazar = useCallback(
    (hoja: HTMLElement | null) => {
      if (hoja) cadenas.set(hoja, cadena);
    },
    [cadena]
  );

  const alCerrar = useCallback(
    (e: Event) => {
      e.preventDefault();
      const hoja = e.target instanceof Element ? e.target : null;
      const activo = conElFoco();
      const hojaDelFoco = activo?.closest(HOJA) ?? null;
      const foco: FocoAlCerrar = activo === null ? "perdido" : hojaDelFoco ? "en-otra-hoja" : "en-la-pantalla";
      const describir = (el: HTMLElement): Candidato<HTMLElement> => ({ el, conectado: el.isConnected, enLaHojaDelFoco: hojaDelFoco?.contains(el) ?? false });
      const destinos = aQuienDevolverElFoco({
        cerrada: !hoja?.isConnected,
        foco,
        pedido: pedido ? (pedido.current ? describir(pedido.current) : null) : undefined,
        cadena: cadena.map(describir),
      });
      // Se prueban en orden: uno deshabilitado, oculto o inerte no toma el foco y se pasa al siguiente.
      for (const { el, tipo } of destinos) {
        const vuelta = tipo === "vuelta";
        volviendo = vuelta;
        try {
          el.focus(vuelta ? { preventScroll: true } : undefined);
        } finally {
          volviendo = false;
        }
        if (document.activeElement === el) return;
      }
    },
    [cadena, pedido]
  );

  // El mismo objeto mientras la hoja vive, como `useHojaArrastre`: la hoja lo pone en las dependencias de su ref y no debe rehacerlo
  // en cada redibujo. Hoy no se nota porque Radix envuelve ese ref en uno fijo (`Presence`), pero eso es de Radix y puede cambiar.
  return useMemo(() => ({ enlazar, alCerrar }), [enlazar, alCerrar]);
}
