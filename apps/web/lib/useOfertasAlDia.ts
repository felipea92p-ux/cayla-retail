"use client";

import { useEffect, useRef } from "react";
import { firmaReleida } from "@/lib/apartar-ofertas-al-dia";
import { suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { textoDelPulso } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { leerCampanas, leerOfertas } from "@/lib/usePreciosEnVivo";

/**
 * Mantiene al día las campañas y las ofertas de hoy de la tienda para Apartar, y llama a `alCambiar` cuando, para las prendas de la pantalla,
 * ya no son las que la pantalla tiene (`firmaActual`). Es lo que la caja ya hace con `usePreciosEnVivo` (ADR-0655, casuística 2026-11-16).
 * Nunca con la pestaña oculta ni sin sesión; una lectura que falla no llama a nada. Avisa una sola vez por cada cambio: la pantalla se rehace
 * con `router.refresh()` y la firma nueva llega con ella.
 *
 * Cada `cadaMs` el pulso de la pestaña (ADR-0758) trae la llave de campañas, y las dos listas se bajan solo si esa llave cambió desde la
 * última vez que se leyeron bien (antes, las dos listas en cada vuelta); con la misma llave se compara lo ya leído contra las prendas que
 * la pantalla muestra ahora, sin ir a la red. Sin pulso las baja en cada vuelta, como antes.
 */
export function useOfertasAlDia(ubicacionId: string, activo: boolean, varianteIds: readonly string[], firmaActual: string, alCambiar: () => void, cadaMs = 10_000) {
  const idsRef = useRef(varianteIds);
  const firmaRef = useRef(firmaActual);
  const alCambiarRef = useRef(alCambiar);
  const avisadaRef = useRef<string | null>(null);
  useEffect(() => {
    idsRef.current = varianteIds;
    firmaRef.current = firmaActual;
    alCambiarRef.current = alCambiar;
  });

  useEffect(() => {
    if (!activo) return;
    let cancelado = false;
    let enCurso = false;
    // Las dos listas de la última lectura buena y la llave del pulso con la que se leyeron: con la misma llave no se bajan de nuevo.
    let leidas: { campanas: NonNullable<Awaited<ReturnType<typeof leerCampanas>>>; ofertas: NonNullable<Awaited<ReturnType<typeof leerOfertas>>> } | null = null;
    let llaveLeida: string | null = null;

    /** Compara lo leído con lo que la pantalla tiene, para las prendas que la pantalla muestra AHORA (pueden haber cambiado sin que
     *  cambien las listas: una prenda que se suma al apartado), y avisa una vez por cada cambio. No va a la red. */
    const comparar = () => {
      if (!leidas) return;
      const firma = firmaReleida(idsRef.current, leidas.campanas, leidas.ofertas.grupo, leidas.ofertas.monto);
      if (firma === firmaRef.current || firma === avisadaRef.current) return;
      avisadaRef.current = firma;
      alCambiarRef.current();
    };

    /** Baja las dos listas y compara. Dice si pudo leerlas. */
    const sondear = async (): Promise<boolean> => {
      if (enCurso || document.visibilityState !== "visible") return false;
      enCurso = true;
      try {
        if (!(await haySesion()) || cancelado) return false;
        const [campanas, ofertas] = await Promise.all([leerCampanas(ubicacionId), leerOfertas(ubicacionId)]);
        if (cancelado) return false;
        // Las dos listas se cortan a los 10 s (`corteDeSondeo`): si una no bajó, el pulso espacia el próximo latido de esta pieza
        // (20 s, 40 s, y de ahí cada minuto) en vez de repetirla cada 10 s; cuando bajan, vuelve a su ritmo (2026-12-30).
        pulso.anotar(campanas !== null && ofertas !== null);
        if (!campanas || !ofertas) return false;
        leidas = { campanas, ofertas };
        comparar();
        return true;
      } finally {
        enCurso = false;
      }
    };

    const pulso = suscribirAlPulso({ ubicacionId, senales: ["campanas"], cadaMs, segundoViaje: true }, (latido) => {
      const llave = textoDelPulso(latido, "campanas");
      // Sin pulso: las dos listas en cada vuelta, como antes.
      if (llave === null) return void sondear();
      // La misma llave: las listas son las que ya se leyeron; solo se vuelve a comparar con las prendas de ahora.
      if (llave === llaveLeida) return comparar();
      void sondear().then((leyo) => {
        if (leyo && !cancelado) llaveLeida = llave;
      });
    });
    return () => {
      cancelado = true;
      pulso.soltar();
    };
  }, [activo, cadaMs, ubicacionId]);
}
