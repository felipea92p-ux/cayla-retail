"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { guardar, leer as leerLocal } from "@/lib/almacen-local";
import { claveTurnoGuardado, type FilaDeTurno, type TurnoGuardado } from "@/lib/responsable-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { crearTurnoCompartido, FOTO_SIN_TURNO, type FotoDeTurno } from "@/lib/turno-compartido";

export type DeTurno = FotoDeTurno & {
  /** Relee ahora (botón «Actualizar lista», o tras un rechazo de la base). */
  recargar: () => Promise<void>;
  recargando: boolean;
};

/**
 * La lista de turno de esta pestaña: una por sede, compartida por todos los combos montados (`lib/turno-compartido.ts`, ADR-0758).
 * Sin mirar `navigator.onLine`: el 2026-10-10 la caja de TRU lo tuvo en «sin red» toda la mañana con internet, se dejó de preguntar
 * y quien volvía del refrigerio seguía «en pausa» en el combo. Se pregunta siempre: sin red de verdad la lectura falla al instante y
 * el combo dice «no se pudo leer» en vez de quedarse en «Leyendo quién está de turno…».
 */
const turno = crearTurnoCompartido({
  leer: async (ubicacionId) => {
    const { data, error } = await createClient().rpc("fn_asesoras_de_turno", { p_ubicacion_id: ubicacionId });
    return error ? null : ((data ?? []) as FilaDeTurno[]);
  },
  puedeSondear: async () => document.visibilityState === "visible" && (await haySesion()),
  memoria: {
    leer: (ubicacionId) => leerLocal<TurnoGuardado | null>(claveTurnoGuardado(ubicacionId), null),
    guardar: (ubicacionId, guardado) => void guardar(claveTurnoGuardado(ubicacionId), guardado),
  },
  ahora: () => new Date(),
  cadaCuanto: (fn, ms) => {
    const id = window.setInterval(fn, ms);
    return () => window.clearInterval(id);
  },
  alVolver: (fn) => {
    const alVolver = () => {
      if (document.visibilityState === "visible") fn();
    };
    document.addEventListener("visibilitychange", alVolver);
    // Volver a la ventana (la caja suele quedar visible detrás del kiosco de asistencia): se relee al toque.
    window.addEventListener("focus", alVolver);
    // Volvió la red: se relee al toque, sin esperar el próximo latido (la lista de memoria se reemplaza por la real).
    window.addEventListener("online", fn);
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("focus", alVolver);
      window.removeEventListener("online", fn);
    };
  },
});

const sinNadie = () => {};
const fotoDelServidor = () => FOTO_SIN_TURNO;

/**
 * Quién está en la tienda ahora, según la asistencia de Dynamic (`fn_asesoras_de_turno`). Nació para la fila
 * «Atendió» del Punto de venta (ADR-0163) y hoy alimenta el combo «Responsable» de toda operación de tienda
 * (ADR-0161). Las REGLAS de quién se ofrece viven en `listaResponsable` (lib/responsable-reglas.ts); esto solo lee.
 *
 * Una pantalla de tienda queda abierta todo el día y la asistencia cambia (almuerzos, turnos), así que se vuelve a
 * preguntar cada `cadaMs` (20 s desde el 2026-10-10: quien marca su vuelta del refrigerio aparece casi al instante),
 * al volver a la pestaña o a la ventana y al abrir el combo — sin sondear con la pestaña oculta ni sin sesión. Si una lectura
 * falla se conserva la última lista buena: una venta sin conexión sigue pudiendo elegir a quien estaba presente. `fn_` está
 * en la lista de lectura de `espera-reglas.ts`, así que el sondeo no enciende el loader general.
 *
 * Un solo reloj por pestaña y sede (ADR-0758): todos los combos montados leen la misma lista, no cada uno la suya.
 *
 * Memoria (ADR-0210): cada lectura buena se guarda en este navegador, por sede. Una pantalla que se ABRE sin red
 * (servida por el service worker) arranca con esa lista si tiene menos de 12 h (`turnoGuardadoVigente`), y el combo
 * lo dice. No es un permiso nuevo: al subir, la base vuelve a validar que esa persona estaba de turno a esa hora.
 */
export function useDeTurno(ubicacionId: string | null, cadaMs = 20_000): DeTurno {
  const suscribir = useCallback(
    (oyente: () => void) => (ubicacionId ? turno.suscribir(ubicacionId, cadaMs, oyente) : sinNadie),
    [ubicacionId, cadaMs],
  );
  const foto = useSyncExternalStore(suscribir, () => (ubicacionId ? turno.foto(ubicacionId) : FOTO_SIN_TURNO), fotoDelServidor);
  const [recargando, setRecargando] = useState(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const recargar = useCallback(async () => {
    setRecargando(true);
    try {
      if (ubicacionId) await turno.recargar(ubicacionId);
    } finally {
      if (vivo.current) setRecargando(false);
    }
  }, [ubicacionId]);

  return { ...foto, recargar, recargando };
}
