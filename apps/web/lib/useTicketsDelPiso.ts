"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { relojDelPulso, suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { ticketsDelPulso } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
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
 */
export function useTicketsDelPiso(ubicacionId: string, activo: boolean) {
  const [tickets, setTickets] = useState<TicketCompartido[]>([]);
  // Cuándo se leyó la lista: el reloj de «hace 3 min» (se actualiza con cada pregunta, sin un reloj aparte).
  const [leidoEn, setLeidoEn] = useState(0);
  const enCurso = useRef<AbortController | null>(null);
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

  /** Le pregunta la lista a la base por su cuenta: lo que hace la caja tras mandar o abrir un ticket, y cada vuelta cuando no hay pulso. */
  const refrescar = useCallback(async () => {
    if (!activo || (typeof document !== "undefined" && document.visibilityState !== "visible")) return;
    if (!(await haySesion())) return;
    enCurso.current?.abort();
    const control = new AbortController();
    enCurso.current = control;
    const pedidoEn = relojDelPulso();
    pedidaEn.current = Math.max(pedidaEn.current, pedidoEn);
    const r = await listarTicketsCompartidos(createClient(), ubicacionId, control.signal);
    if (control.signal.aborted) return;
    if (r.error === null) poner(r.dato, pedidoEn);
  }, [activo, ubicacionId, poner]);

  useEffect(() => {
    if (!activo) return;
    const pulso = suscribirAlPulso({ ubicacionId, senales: ["tickets"], cadaMs: CADA_CUANTO_PISO_MS }, (latido, pedidoEn) => {
      const lista = ticketsDelPulso(latido);
      // Sin pulso (o esta cuenta no puede leerlos por él): se pregunta como siempre.
      if (lista === null) return void refrescar();
      poner(leerTicketsCompartidos(lista), pedidoEn);
    });
    return () => {
      pulso.soltar();
      enCurso.current?.abort();
    };
  }, [activo, refrescar, poner, ubicacionId]);

  const quitar = useCallback((id: string) => setTickets((ts) => ts.filter((t) => t.id !== id)), []);

  return { tickets: activo ? tickets : [], leidoEn, refrescar, quitar };
}
