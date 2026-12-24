"use client";

import { useSyncExternalStore } from "react";

/* ====================================================================
   El puente entre la cabecera de Existencias y su lista (Felipe 2026-11-17)

   La cabecera la dibuja el servidor (`inventario/page.tsx`); los filtros, el plan del piso y lo que se ve viven en el navegador
   (`InventarioPanel`). En el celular la cabecera (`OpcionesExistencias`) dice dos cosas que solo el panel sabe y hace una que solo él puede: cuántos productos trae
   la lista con lo que hay puesto («506 productos», al costado del título) y si el piso sigue sin cuadrar (lo dice el plan del piso, que
   llega después que la página), y baja el CSV de lo filtrado (Felipe 2026-12-23: del pie de la lista al «⋯»). El panel lo PUBLICA; mientras nadie publica (`null`: antes de hidratar, o sin panel), la cabecera se
   queda con lo que el servidor le dio. («Filtros» ya no se pide desde aquí: volvió al costado del buscador, 2026-12-23.)
   ==================================================================== */

export type LoQueSabeElPanel = {
  conteo: string;
  pisoSinCuadrar: boolean;
  /** Baja la lista tal como se ve, con sus filtros. `null`: no hay nada que bajar. Siempre la misma función mientras el panel viva. */
  descargarCsv: (() => void) | null;
};

let publicado: LoQueSabeElPanel | null = null;
const oyentes = new Set<() => void>();

function suscribir(avisar: () => void) {
  oyentes.add(avisar);
  return () => {
    oyentes.delete(avisar);
  };
}

/** El panel dice lo que sabe; `null` al desmontarse (otra sede, otra pantalla): un dato viejo no se queda en la cabecera. */
export function publicarEnCabecera(dato: LoQueSabeElPanel | null) {
  // El mismo objeto mientras no cambie nada: `useSyncExternalStore` compara por identidad.
  if (dato && publicado && dato.conteo === publicado.conteo && dato.pisoSinCuadrar === publicado.pisoSinCuadrar && dato.descargarCsv === publicado.descargarCsv) return;
  if (dato === publicado) return;
  publicado = dato;
  for (const o of oyentes) o();
}

/** Lo que el panel publicó, o `null` si todavía no hay panel en el navegador. */
export function useLoQueSabeElPanel(): LoQueSabeElPanel | null {
  return useSyncExternalStore(
    suscribir,
    () => publicado,
    () => null
  );
}
