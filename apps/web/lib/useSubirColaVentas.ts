"use client";

import { useEffect } from "react";
import { conCandadoDeSubida } from "@/lib/candado-subida";
import { claveColaVentas, guardarVentaEncolada, leerColaVentas, mudarColaVieja, quitarVentaEncolada } from "@/lib/cola-ventas";
import { conDuenoPorLineas, duenoDeLasLineas } from "@/lib/dueno-reglas";
import { enviarVentaASunat } from "@/lib/envio-sunat";
import { firmar } from "@/lib/responsable-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { subirColaVentas } from "@/lib/subir-cola-ventas";
import { createClient } from "@/lib/supabase/client";
import { avisarColaVentas } from "@/lib/useColaVentas";
import { EVENTO_COLA } from "@/lib/useColaOffline";
import { firmaDeVentaEncolada } from "@/lib/ventas-offline";

/** Una pasada por sede a la vez en esta pestaña: cubre que montar, volver la red y el latido coincidan, y el doble montaje de desarrollo. */
const pasadasEnCurso = new Map<string, Promise<void>>();

/**
 * Sube las ventas guardadas sin conexión de la sede activa, esté la persona en la pantalla que esté (ADR-0780): al montar, al volver la red,
 * apenas se encola o se toca «Reintentar», y cada 30 s por si el navegador nunca avisa. Lo monta UNA vez `ColasSinConexion`.
 *
 * Antes vivía dentro de Vender, y una venta guardada solo subía con Vender abierto: en Caja la pantalla pedía esperar «unos segundos» a unas
 * ventas que nadie estaba subiendo, y no dejaba cerrar. Vender y Caja ahora solo miran (`useColaVentas`).
 *
 * Solo la sede ACTIVA, a propósito: la base comprueba que la cuenta opere en la tienda de la venta. Subir las de otra sede con esta cuenta
 * las dejaría rechazadas por permiso.
 */
export function useSubirColaVentas(ubicacionId: string | null): void {
  useEffect(() => {
    if (!ubicacionId) return;
    const sede = ubicacionId;
    const nombre = claveColaVentas(sede);
    const supabase = createClient();

    async function pasada() {
      mudarColaVieja(sede);
      const cambio = await subirColaVentas({
        leer: () => leerColaVentas(sede),
        quitar: (v) => quitarVentaEncolada(sede, v.token),
        rechazar: (v) => void guardarVentaEncolada(v),
        haySesion,
        // Sube con el responsable que se eligió al cobrar y la HORA DE LA VENTA (`x-momento`), no la de ahora (ADR-0162): con ella la base
        // sabe a qué turno pertenece. `x-espera: no`: subir por detrás no tapa la pantalla de quien está trabajando (ADR-0149).
        registrar: (v) =>
          conDuenoPorLineas(firmar(supabase.rpc("registrar_venta", v.params), firmaDeVentaEncolada(v)), duenoDeLasLineas(v.params.p_items)).setHeader("x-espera", "no"),
        // Y se manda sola a SUNAT (D-60), igual que un cobro en línea.
        alSubir: enviarVentaASunat,
      });
      if (cambio) avisarColaVentas(sede);
    }

    function intentarSubir(): void {
      if (pasadasEnCurso.has(nombre)) return;
      // Entre pestañas del mismo navegador sube UNA (`navigator.locks`): las otras se enteran por el evento `storage`.
      const enCurso = conCandadoDeSubida(nombre, pasada)
        .then(() => undefined)
        .catch((e) => console.error("No se pudo completar la subida de las ventas guardadas sin conexión; se intenta de nuevo sola:", e))
        .finally(() => pasadasEnCurso.delete(nombre));
      pasadasEnCurso.set(nombre, enCurso);
    }
    const alEncolar = (e: Event) => (e as CustomEvent<string>).detail === nombre && intentarSubir();

    intentarSubir();
    window.addEventListener("online", intentarSubir);
    window.addEventListener(EVENTO_COLA, alEncolar);
    const latido = setInterval(intentarSubir, 30_000);
    return () => {
      window.removeEventListener("online", intentarSubir);
      window.removeEventListener(EVENTO_COLA, alEncolar);
      clearInterval(latido);
    };
  }, [ubicacionId]);
}
