"use client";

import { createClient } from "@/lib/supabase/client";
import { crearPulso, leerRespuestaDelPulso, type OyenteDelPulso, type RespuestaDelPulso, type SuscripcionAlPulso } from "@/lib/pulso-de-pestana";
import type { Pedido } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";

/**
 * El reloj del pulso: con él se cuenta cuándo le toca a cada pieza y cuándo se pidió cada latido (`pedidoEn`). Solo avanza. La hora del
 * equipo no sirve: cuando Windows la corrige hacia atrás (una computadora que arrancó con la hora mal), un pulso contado con `Date.now()`
 * se queda mudo hasta volver a esa hora, y con él los tickets, la caja y las estaciones; los `setInterval` de antes ni se enteraban.
 * Quien compare un `pedidoEn` con un momento suyo, lo toma de aquí.
 */
export const relojDelPulso = () => performance.now();

/**
 * El pulso de ESTA pestaña (ADR-0758): el motor de `lib/pulso-de-pestana.ts` armado con lo real. Una sola instancia por pestaña, compartida por
 * el marco, Vender, Caja, Apartar, el combo «Responsable» y las dos estaciones de impresión.
 *
 * La petición es `retail.fn_pulso` (migración 20261223014000). Lleva el prefijo `fn_`, así que no enciende el loader (ADR-0149). Cómo
 * se lee lo que devuelve lo decide `leerRespuestaDelPulso` (2026-12-30): si la base RESPONDE que no (no tiene la función, esta cuenta
 * no puede llamarla, o la función está rota), la pestaña queda «sin pulso»: cada pieza sondea como antes y se vuelve a intentar a los
 * 5 minutos, después a los 10, y así hasta una vez por hora. Si NO responde (sin red, cortada por tiempo, un 5xx), el pulso FALLA:
 * mientras dure, cada pieza pregunta por su cuenta cada vez más espaciado.
 */
const pulso = crearPulso({
  pedir: async ({ ubicacionId, cajaId, senales }, topeMs): Promise<RespuestaDelPulso> => {
    // Si no responde antes de que toque el siguiente latido, se corta: cada pieza pregunta por su cuenta y nadie se queda esperando.
    const control = new AbortController();
    const corte = window.setTimeout(() => control.abort(), topeMs);
    try {
      const { data, error, status } = await createClient()
        .rpc("fn_pulso" as never, { p_ubicacion_id: ubicacionId, p_senales: senales, p_caja_id: cajaId } as never)
        .abortSignal(control.signal);
      return leerRespuestaDelPulso({ data, error, status });
    } finally {
      window.clearTimeout(corte);
    }
  },
  haySesion,
  visible: () => document.visibilityState === "visible",
  ahora: relojDelPulso,
  // El desfase de las esperas cuando el pulso falla: cada pestaña el suyo, para que no vuelvan a preguntar todas en el mismo segundo.
  azar: Math.random,
  enUnRato: (fn, ms) => {
    const id = window.setTimeout(fn, ms);
    return () => window.clearTimeout(id);
  },
  alCambiarLaPestana: (alVolver, alOcultarse) => {
    const alCambiar = () => (document.visibilityState === "visible" ? alVolver() : alOcultarse());
    const alEnfocar = () => {
      if (document.visibilityState === "visible") alVolver();
    };
    document.addEventListener("visibilitychange", alCambiar);
    // Volver a la ventana (la caja suele quedar visible detrás del kiosco de asistencia) y volver la red: se pregunta al toque.
    window.addEventListener("focus", alEnfocar);
    window.addEventListener("online", alVolver);
    return () => {
      document.removeEventListener("visibilitychange", alCambiar);
      window.removeEventListener("focus", alEnfocar);
      window.removeEventListener("online", alVolver);
    };
  },
});

/**
 * Suscribe una pieza al pulso de la pestaña. Late al llegar; devuelve cómo soltarla, cómo pedir un latido suyo ya y cómo decirle al
 * pulso si SU propia pregunta falló (`anotar`: la que falla espacia sus latidos).
 */
export function suscribirAlPulso(pedido: Pedido, oyente: OyenteDelPulso): SuscripcionAlPulso {
  return pulso.suscribir(pedido, oyente);
}
