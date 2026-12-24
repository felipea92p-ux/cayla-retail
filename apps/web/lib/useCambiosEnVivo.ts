"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { crearCanalesDeSede, crearJuntador, ESPERA_JUNTAR_MS, sePuedeEscuchar, type CanalesDeSede, type TablaEnVivo, type TiempoReal } from "@/lib/cambios-en-vivo-reglas";

/**
 * El tiempo real de Supabase, con lo justo que usan los canales de sede: la sesión en el socket y un canal PRIVADO de Broadcast
 * por tema (ADR-0759). Es la receta que Dynamic ya usa contra este mismo proyecto, más el `setAuth` que pide la documentación
 * de Supabase antes de un canal privado.
 */
function tiempoRealDe(supabase: ReturnType<typeof createClient>): TiempoReal {
  return {
    autenticar: () => supabase.realtime.setAuth(),
    abrir(tema, eventos, alAviso, alEstado) {
      // `channel(tema)` devuelve el canal que ya exista con ese nombre, y uno ya unido no vuelve a avisar su estado: si quedó
      // alguno (una recarga en caliente al desarrollar), se quita antes de abrir el nuevo.
      for (const viejo of supabase.getChannels()) if (viejo.topic === `realtime:${tema}`) void supabase.removeChannel(viejo);
      const canal = supabase.channel(tema, { config: { private: true } });
      for (const evento of eventos) canal.on("broadcast", { event: evento }, () => alAviso(evento));
      canal.subscribe((estado, error) => alEstado(estado, error?.message));
      return () => void supabase.removeChannel(canal);
    },
  };
}

let canalesDeLaPestana: CanalesDeSede | null = null;

/** Los canales de esta pestaña: uno por sede, compartido por todo lo que la escucha. `null` si no hay cliente de Supabase. */
function canales(): CanalesDeSede | null {
  if (canalesDeLaPestana) return canalesDeLaPestana;
  try {
    canalesDeLaPestana = crearCanalesDeSede(tiempoRealDe(createClient()));
  } catch {
    // relleno-a-proposito: sin cliente de Supabase no hay socket; la pantalla sigue con su sondeo de respaldo
    return null;
  }
  return canalesDeLaPestana;
}

/**
 * Escucha por WebSocket (Supabase Realtime, ADR-0603) los cambios de una tabla en una sede y avisa a la pantalla, que sigue
 * leyendo por su camino de siempre. El socket NO trae datos que se pinten: solo dice «algo cambió». Así la autorización sigue
 * en un solo lugar (la lectura de siempre, con sus permisos) y un cambio perdido se recupera en el sondeo.
 *
 * El aviso llega por Broadcast (ADR-0759): lo manda un disparador de la base al canal privado de la sede, y la base decide al
 * unirse si esta cuenta puede escucharlo (`retail.fn_tiempo_real_puede_escuchar`: la misma sede que ya lee en `stock` y
 * `ventas`). Este hook NO se suscribe a los cambios de las tablas, en ningún caso: ver `cambios-en-vivo-reglas.ts`.
 *
 * Devuelve `true` mientras el canal está unido. Quien tiene un sondeo de respaldo lo espacia con eso
 * (`vueltasPorLectura`); con `false` —sin red, sin permiso, sin sede, la base sin la migración— todo sigue como antes.
 *
 * - Una ráfaga de avisos se junta en uno (`esperaMs`).
 * - Al (re)conectar avisa una vez: lo que pasó mientras el socket estaba caído se recupera.
 * - Tablas que avisan: `stock` y `ventas` (migración `20261223015000`). Otra tabla no avisa hasta que tenga su disparador.
 * - Sin `ubicacionId` no escucha: los canales son por sede, no hay uno de «todo lo que la cuenta ve».
 */
export function useCambiosEnVivo({
  tabla,
  ubicacionId = null,
  activo = true,
  esperaMs = ESPERA_JUNTAR_MS,
  alCambiar,
}: {
  tabla: TablaEnVivo;
  /** La sede que se escucha. Sin ella no hay canal y la pantalla queda con su sondeo. */
  ubicacionId?: string | null;
  activo?: boolean;
  esperaMs?: number;
  alCambiar: () => void;
}): boolean {
  const [conectado, setConectado] = useState(false);
  const alCambiarRef = useRef(alCambiar);
  useEffect(() => {
    alCambiarRef.current = alCambiar;
  });

  useEffect(() => {
    if (!activo || !ubicacionId || !sePuedeEscuchar(ubicacionId)) return;
    const deLaPestana = canales();
    if (!deLaPestana) return;
    const juntador = crearJuntador(esperaMs, () => alCambiarRef.current());
    const dejar = deLaPestana.escuchar(ubicacionId, { tabla, alAviso: juntador.avisar, alCambiarConexion: setConectado });
    return () => {
      dejar();
      juntador.cancelar();
      setConectado(false);
    };
  }, [tabla, ubicacionId, activo, esperaMs]);

  return conectado;
}
