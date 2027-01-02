"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useSedeActiva } from "@/components/SedeActiva";
import { sedeDeLaUrl, sedesDeLaUrl, SEDE_TODAS } from "@/lib/finanzas-telar-reglas";
import { claveDeTeToca, crearMemoriaDeTeToca, type GuardadaDeTeToca, type MiradaDeTeToca, type RespuestaDeTeToca } from "@/lib/finanzas-te-toca-reglas";

/**
 * La memoria de «Te toca» de esta pestaña (`crearMemoriaDeTeToca`, con sus reglas y su prueba). Vive fuera de los componentes para que la
 * respuesta sobreviva al cambio de pantalla dentro de Finanzas: cada pregunta son unas 22 lecturas en la base y antes se repetía en cada
 * pantalla. No se guarda en el navegador: se va al salir de Finanzas, al recargar y al cerrar la pestaña. En el servidor este archivo
 * también se carga, pero ahí nadie pregunta ni se suscribe, así que queda vacía y no cruza nada entre cuentas.
 */
const memoria = crearMemoriaDeTeToca({
  pedir: (url) =>
    fetch(url, { headers: { "x-espera": "no" }, cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<RespuestaDeTeToca>) : null))
      .catch(() => null),
  ahora: () => Date.now(),
});

/** En el servidor, y mientras la página se hidrata, todavía no hay nada guardado. */
const sinNada = () => null;

/**
 * Los pendientes de Finanzas de la sede elegida, sin loader. Pregunta al abrir Finanzas, al cambiar de sede, tras un guardado y, al
 * volver a la pestaña, solo si pasaron 5 minutos desde la última respuesta. Al pasar de una pantalla de Finanzas a otra NO pregunta:
 * muestra la última respuesta de esa sede (el cuándo lo decide `hayQueVolverAPreguntar`). `lista` es `null` si no respondió (`leyendo`
 * dice si todavía puede responder), que no es lo mismo que no tener nada. `varias`: hay más de una sede marcada, y la respuesta es de todas.
 *
 * `leidaEn` lo pasa solo la mesa de mando: la marca con que el servidor dibujó Finanzas. Cambia cuando la vuelve a dibujar (tras un
 * `router.refresh()`, que sigue a todo guardado, o al volver a abrirla) y no al pasar de una pantalla de Finanzas a otra; entonces lo de
 * antes deja de valer. Las demás piezas («Hoy te toca») leen la misma respuesta.
 */
export function usePendientesTelar(leidaEn?: number) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const activa = useSedeActiva();
  const sede = sedeDeLaUrl({ sede: sp.get("sede"), ver: sp.get("ver") });
  const varias = sedesDeLaUrl({ sede: sp.get("sede"), ver: sp.get("ver") }).length > 1;
  const clave = claveDeTeToca({ cuenta: activa?.personaSesionId ?? activa?.nombreSesion ?? "", sedeActiva: activa?.ubicacionId ?? "", sede });
  const url = `/api/finanzas/te-toca${sede === SEDE_TODAS ? "" : `?sede=${encodeURIComponent(sede)}`}`;

  const guardada = useSyncExternalStore(memoria.suscribir, () => memoria.leer(clave), sinNada);
  // Lo último que respondió se sigue viendo mientras llega lo nuevo (otra sede, la respuesta de después de guardar), como siempre.
  const [vista, setVista] = useState<GuardadaDeTeToca | null>(guardada);
  if (guardada !== null && guardada !== vista) setVista(guardada);
  const ver = guardada ?? vista;

  // Al dibujarse, al cambiar de pantalla o de sede y cuando la pantalla se volvió a leer, la memoria decide si hay que preguntar. La
  // pantalla está entre lo que se mira para que una respuesta que no llegó se vuelva a pedir al pasar a otra, no para preguntar en cada una.
  const miraba = useRef<MiradaDeTeToca | null>(null);
  useEffect(() => {
    miraba.current = memoria.mirar(miraba.current, { clave, marca: leidaEn }, url);
  }, [pathname, clave, url, leidaEn]);

  useEffect(() => {
    const alVolver = () => memoria.alVolver(clave, url);
    window.addEventListener("focus", alVolver);
    return () => window.removeEventListener("focus", alVolver);
  }, [clave, url]);

  return {
    lista: ver ? (ver.respuesta?.pendientes ?? null) : null,
    incompleto: ver ? !ver.respuesta || ver.respuesta.incompleto : false,
    leyendo: ver === null,
    varias,
  };
}
