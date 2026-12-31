"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { SuscripcionAlPulso } from "@/lib/pulso-de-pestana";
import { relojDelPulso, suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { ticketsDelPulso } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { MS_TOPE_DE_UN_SONDEO } from "@/lib/sondeo-suelto";
import { listarTicketsCompartidos } from "@/lib/tickets-compartidos";
import { leerTicketsCompartidos, type TicketCompartido } from "@/lib/tickets-compartidos-reglas";

/** Cada cuánto pregunta la caja qué mandaron del piso. Cinco segundos: la asesora camina con su cliente hasta la caja en más que
 *  eso, así que el ticket ya está en la lista cuando llegan. Es una lectura liviana (solo los que esperan, sin su contenido). */
const CADA_CUANTO_PISO_MS = 5_000;

/**
 * Los tickets que el piso mandó a la caja de esta sede (ADR-0701), al día. Cada 5 s, mientras la pestaña está a la vista y hay sesión, y
 * enseguida al volver a ella, la lista llega en el pulso de la pestaña (`fn_pulso`, ADR-0758): la misma lista de `fn_tickets_compartidos`,
 * en la petición que comparten las demás piezas que sondean. Sin pulso la pregunta por su cuenta, como antes. Si una pregunta falla (sin
 * red, la base lenta), se queda con la última lista buena en vez de vaciarla: una lista que parpadea vacía haría creer que el ticket se
 * perdió. `quitar` saca uno al abrirlo, sin esperar a la próxima pregunta.
 *
 * Cuando pregunta por su cuenta no insiste (2026-12-30): el pulso, mientras falla, la invita cada vez más espaciado (10 s, 20 s, 40 s
 * y de ahí cada minuto); la pregunta se corta a los 10 s, y el sondeo no lanza otra si la anterior no volvió. Antes cortaba la
 * anterior y lanzaba otra cada 5 s: cortarla en el navegador no la cancela en la base, donde se iban apilando. Y si lo que falla es
 * su propia pregunta (con el pulso sano, pero sin la lista en él), se lo dice al pulso (`anotar`), que la espacia igual.
 */
export function useTicketsDelPiso(ubicacionId: string, activo: boolean) {
  const [tickets, setTickets] = useState<TicketCompartido[]>([]);
  // Cuándo se leyó la lista: el reloj de «hace 3 min» (se actualiza con cada pregunta, sin un reloj aparte).
  const [leidoEn, setLeidoEn] = useState(0);
  /** La pregunta que está en camino, la haya pedido la caja o el sondeo: una a la vez. */
  const enCurso = useRef<AbortController | null>(null);
  /** La suscripción al pulso: a ella se le dice cómo le fue a cada pregunta del sondeo. */
  const delPulso = useRef<SuscripcionAlPulso | null>(null);
  // Cuándo se pidió la última lista (la que está a la vista, o la que la caja acaba de pedir por su cuenta): una respuesta pedida
  // antes no la pisa. Antes del pulso, una pregunta nueva cortaba la que estaba en camino; un latido no se puede cortar, se descarta.
  const pedidaEn = useRef(0);

  /** Pone a la vista una lista, salvo que ya se haya pedido otra después. */
  const poner = useCallback((lista: TicketCompartido[], pedidoEn: number) => {
    if (pedidoEn < pedidaEn.current) return;
    pedidaEn.current = pedidoEn;
    setTickets(lista);
    setLeidoEn(Date.now());
  }, []);

  /**
   * Le pregunta la lista a la base por su cuenta. `deLaCaja`: lo pide la caja tras mandar o abrir un ticket, y necesita una lista
   * pedida DESPUÉS de eso: corta la que estuviera en camino y lanza la suya. El sondeo (cada vuelta sin pulso) no: si la anterior
   * no volvió, no lanza otra. Las dos se cortan a su tiempo de espera.
   */
  const preguntar = useCallback(
    async (deLaCaja: boolean) => {
      if (!activo || (typeof document !== "undefined" && document.visibilityState !== "visible")) return;
      if (!deLaCaja && enCurso.current) return;
      if (!(await haySesion())) return;
      if (!deLaCaja && enCurso.current) return;
      enCurso.current?.abort();
      const control = new AbortController();
      enCurso.current = control;
      // Dos maneras de cortarla: se cumplió su tiempo de espera (falló), o la caja lanzó otra (eso no dice nada de la base).
      const tope = { vencio: false };
      const corte = setTimeout(() => {
        tope.vencio = true;
        control.abort();
      }, MS_TOPE_DE_UN_SONDEO);
      const pedidoEn = relojDelPulso();
      pedidaEn.current = Math.max(pedidaEn.current, pedidoEn);
      try {
        const r = await listarTicketsCompartidos(createClient(), ubicacionId, control.signal);
        if (control.signal.aborted && !tope.vencio) return;
        // Al pulso se le dice cómo le fue al SONDEO: el que se cortó por tiempo, o volvió con error, falló, y él espacia el que sigue.
        // Lo que pidió la caja no cuenta: con el pulso sano la lista llega en el latido, y una falla suya no tiene por qué atrasarlo.
        if (!deLaCaja) delPulso.current?.anotar(r.error === null && !tope.vencio);
        if (control.signal.aborted) return;
        if (r.error === null) poner(r.dato, pedidoEn);
      } finally {
        clearTimeout(corte);
        if (enCurso.current === control) enCurso.current = null;
      }
    },
    [activo, ubicacionId, poner],
  );

  /** Lo que hace la caja tras mandar o abrir un ticket: pide la lista ya. */
  const refrescar = useCallback(() => preguntar(true), [preguntar]);

  useEffect(() => {
    if (!activo) return;
    const pulso = suscribirAlPulso({ ubicacionId, senales: ["tickets"], cadaMs: CADA_CUANTO_PISO_MS }, (latido, pedidoEn) => {
      const lista = ticketsDelPulso(latido);
      // Sin pulso (o esta cuenta no puede leerlos por él): se pregunta como siempre, de a una.
      if (lista === null) return void preguntar(false);
      poner(leerTicketsCompartidos(lista), pedidoEn);
    });
    delPulso.current = pulso;
    return () => {
      delPulso.current = null;
      pulso.soltar();
      enCurso.current?.abort();
    };
  }, [activo, preguntar, poner, ubicacionId]);

  const quitar = useCallback((id: string) => setTickets((ts) => ts.filter((t) => t.id !== id)), []);

  return { tickets: activo ? tickets : [], leidoEn, refrescar, quitar };
}
