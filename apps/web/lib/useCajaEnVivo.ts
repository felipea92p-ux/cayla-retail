"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { selloDeCaja, hayNovedad } from "@/lib/caja-en-vivo";
import { relojDelPulso, suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { textoDelPulso } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { corteDeSondeo } from "@/lib/sondeo-suelto";
import { useCambiosEnVivo } from "@/lib/useCambiosEnVivo";

/**
 * Mantiene el tablero de Caja al día sin que nadie recargue. Cada `cadaMs` mira el sello de la caja (`fn_sello_caja`,
 * ADR-0191: cuántas ventas, anuladas, movimientos, devoluciones y cambios tiene) —sin traer filas, con la misma regla de
 * lectura que la RLS— y, solo si el sello cambió, le pide a Next que vuelva a leer la pantalla (`router.refresh()`). Lo demás
 * (los conteos, las gráficas, el aviso de "nueva venta") lo hacen los componentes al recibir los datos nuevos.
 *
 * El sello llega en el pulso de la pestaña (`fn_pulso`, ADR-0758), en la petición que comparten las demás piezas que sondean;
 * sin pulso se lo pide por su cuenta a `fn_sello_caja`, como antes.
 *
 * Sondeo + WebSocket (ADR-0603): un disparador de `ventas` avisa por Broadcast al canal de la sede (ADR-0759), así que una
 * venta nueva adelanta el sondeo al instante. Las demás tablas del sello (movimientos de caja, devoluciones, cambios) no
 * avisan, por eso el sondeo cada `cadaMs` se queda: es el respaldo de siempre (ADR-0018).
 *
 * No sondea con la pestaña oculta, sin red ni sin sesión (al volver a verla sondea de inmediato). Un sondeo que
 * falla no rompe el tablero: el siguiente reintenta.
 *
 * Cuando pregunta por su cuenta no insiste: la pregunta se corta a los 10 s (`corteDeSondeo`), tiene su retroceso de siempre (abajo)
 * y, con el pulso fallando, el propio pulso la invita cada vez más espaciado (2026-12-30).
 */
export function useCajaEnVivo(cajaId: string, ubicacionId: string, cadaMs = 5000) {
  const router = useRouter();
  // Una venta nueva de esta sede llega por WebSocket (ADR-0603) y adelanta el sondeo; el sello también cuenta movimientos,
  // devoluciones y cambios, que no emiten, así que el sondeo de `cadaMs` sigue igual.
  const sondearRef = useRef<(() => Promise<void>) | null>(null);
  useCambiosEnVivo({ tabla: "ventas", ubicacionId, alCambiar: () => void sondearRef.current?.() });
  useEffect(() => {
    const supabase = createClient();
    let previa: string | null = null;
    let enCurso = false;
    let vivo = true;
    // Retroceso: si el sondeo falla (sesión vencida, base caída) cada intento espera el doble que el anterior, hasta
    // 12 turnos (un minuto a 5 s), en vez de golpear cada 5 s algo que no responde. Un éxito lo reinicia.
    let fallos = 0;
    let saltar = 0;
    // Cuándo se pidió el último sello que se aplicó: uno pedido antes (un latido que llega después de la pregunta que adelantó una
    // venta) no lo pisa. Sin esto, un sello viejo que llega tarde haría rehacer la pantalla dos veces por la misma venta.
    let aplicadoEn = 0;

    /** Aplica un sello bueno: si cambió respecto del anterior, la pantalla se vuelve a leer. */
    function aplicar(sello: string, pedidoEn: number) {
      if (pedidoEn < aplicadoEn) return;
      aplicadoEn = pedidoEn;
      fallos = 0;
      saltar = 0;
      if (hayNovedad(previa, sello)) router.refresh();
      previa = sello;
    }

    async function sondear() {
      // Sin mirar `navigator.onLine`: puede decir «sin red» con internet (caja de TRU, 2026-10-10). Sin red de verdad,
      // la lectura falla al instante y el retroceso de abajo espacia los intentos.
      if (enCurso || document.visibilityState !== "visible") return;
      if (saltar > 0) {
        saltar--;
        return;
      }
      enCurso = true;
      try {
        if (!(await haySesion()) || !vivo) return;
        const pedidoEn = relojDelPulso();
        const res = await supabase.rpc("fn_sello_caja", { p_caja_id: cajaId }).abortSignal(corteDeSondeo());
        if (!vivo) return;
        const actual = selloDeCaja(res);
        if (actual === null) {
          fallos++;
          saltar = Math.min(2 ** fallos, 12) - 1;
        } else {
          aplicar(actual, pedidoEn);
        }
      } catch {
        fallos++;
        saltar = Math.min(2 ** fallos, 12) - 1;
      } finally {
        enCurso = false;
      }
    }

    sondearRef.current = sondear;
    // El pulso late cada `cadaMs` con la pestaña a la vista, al llegar y al volver a ella. Sin pulso (o si no trae el sello), el
    // sondeo de siempre, con su retroceso.
    const pulso = suscribirAlPulso({ ubicacionId, senales: ["caja"], cadaMs, cajaId }, (latido, pedidoEn) => {
      const sello = textoDelPulso(latido, "caja");
      if (sello === null) return void sondear();
      if (vivo) aplicar(sello, pedidoEn);
    });
    return () => {
      vivo = false;
      sondearRef.current = null;
      pulso.soltar();
    };
  }, [cajaId, cadaMs, router, ubicacionId]);
}
