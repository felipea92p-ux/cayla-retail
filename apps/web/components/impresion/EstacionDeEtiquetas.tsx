"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { useSedeActiva } from "@/components/SedeActiva";
import { etiquetasPorAyudante } from "@/lib/ayudante-de-boletas";
import { estacionDeEtiquetas, estacionDeEtiquetasActiva } from "@/lib/estacion-de-etiquetas";
import { ventanaDelEquipo } from "@/lib/ventana-de-impresion";

// La estación de etiquetas del almacén (migración 20261221215000), montada una vez en el marco del ERP, junto a la de la caja. Solo
// trabaja donde se imprime en la Brother sin cuadro: la ventana de etiquetas de Windows (`--kiosk-printing`) o la computadora cuyo
// ayudante ve la Brother —la Mac (ADR-0304) o, desde ADR-0750 (2026-12-21), Windows, sin marcar la ventana—. En todo otro equipo —el
// celular del piso, la caja— no hace nada: aquí vive solo la pregunta, y la estación de verdad se descarga recién cuando está encendida
// (ADR-0674), como `EstacionDeImpresion`.
const EstacionDeEtiquetasActiva = dynamic(() => import("@/components/impresion/EstacionDeEtiquetasActiva").then((m) => m.EstacionDeEtiquetasActiva), { ssr: false });

export function EstacionDeEtiquetas() {
  const sede = useSedeActiva();
  const ventana = useSyncExternalStore(ventanaDelEquipo.suscribir, ventanaDelEquipo.leer, ventanaDelEquipo.leerEnServidor);
  const estacion = useSyncExternalStore(estacionDeEtiquetas.suscribir, estacionDeEtiquetas.leer, estacionDeEtiquetas.leerEnServidor);
  const porAyudante = useSyncExternalStore(etiquetasPorAyudante.suscribir, etiquetasPorAyudante.leer, etiquetasPorAyudante.leerEnServidor);
  return estacionDeEtiquetasActiva(ventana, estacion, porAyudante) && sede?.ubicacionId ? <EstacionDeEtiquetasActiva porAyudante={porAyudante} /> : null;
}
