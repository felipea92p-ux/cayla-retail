"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, type ComponentProps } from "react";
import { ChartNoAxesColumn, Download, PencilLine, ReceiptText, ScanLine, TriangleAlert, Volume2, VolumeX } from "lucide-react";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { useSedeActiva } from "@/components/SedeActiva";
import { pedirAjusteDeStock } from "@/components/existencias/BotonAjustarStock";
import { useLoQueSabeElPanel } from "@/components/existencias/cabecera-existencias";
import { HojaAvisos } from "@/components/existencias/AvisosExistencias";
import { HojaResumen } from "@/components/existencias/ResumenExistencias";
import { avisar } from "@/components/ui/Avisos";
import { fijarSonidoConfirmar, sonidoConfirmar } from "@/lib/sonido-confirmar";

/* ====================================================================
   La cabecera de Existencias en el celular (2026-12-23): cuántos productos hay y UN botón «⋯» con todo lo que se puede hacer

   Bajo 640 px la cabecera llevaba seis botones de solo ícono (lápiz, escáner, recibo, panel, deslizadores, alerta) y nadie sabía qué
   hacía cada uno sin tocarlo. Ahora es un solo botón: al tocarlo se despliegan las MISMAS acciones con su ícono y su nombre
   (`<MenuAcciones>`, el menú «Más» del sistema). Lo pendiente no se esconde: su número va en ámbar en la esquina del «⋯» y, adentro,
   en la opción que lo tiene. «Filtros» volvió al costado del buscador, que es lo que filtra.

   Al final van «Descargar CSV» y el sonido al confirmar, que estaban al pie de la lista (Felipe 2026-12-23).

   Desde 640 px no se dibuja: ahí siguen los botones con su palabra, las cifras y la franja del piso sin cuadrar.
   Las reglas de quién ve qué son las de esos botones (la página decide; «Ajustar stock» pide además mirar la sede activa).
   ==================================================================== */
export function OpcionesExistencias({
  ubicacionId,
  puedeAjustar,
  conBarrido,
  porRegularizar,
  pisoSinCuadrarAntes,
  puedeCuadrar,
  cifras,
  valor,
}: {
  ubicacionId: string;
  puedeAjustar: boolean;
  /** Se puede barrer el piso y no hay un barrido abierto (con uno abierto, su banda ya lleva a él). */
  conBarrido: boolean;
  /** `undefined`: la opción no se dibuja (no es una tienda). `null`: el número no se pudo leer. */
  porRegularizar: number | null | undefined;
  /** Lo que el servidor ya sabe al dibujar la página; el panel lo corrige cuando llega el plan del piso. */
  pisoSinCuadrarAntes: boolean;
  puedeCuadrar: boolean;
} & Omit<ComponentProps<typeof HojaResumen>, "onClose">) {
  const router = useRouter();
  const activa = useSedeActiva();
  const panel = useLoQueSabeElPanel();
  const [hoja, setHoja] = useState<"resumen" | "avisos" | null>(null);
  const pisoSinCuadrar = panel?.pisoSinCuadrar ?? pisoSinCuadrarAntes;
  const suena = useSyncExternalStore(sonidoConfirmar.suscribir, sonidoConfirmar.leer, sonidoConfirmar.leerEnServidor) === "si";
  const icono = "h-4 w-4 shrink-0 text-secundario";

  const items: ItemMenu[] = [];
  if (pisoSinCuadrar) items.push({ clave: "avisos", etiqueta: "Avisos", icono: <TriangleAlert aria-hidden className={icono} />, n: 1, queCuenta: "aviso", guia: "existencias.avisos", onSelect: () => setHoja("avisos") });
  items.push({ clave: "resumen", etiqueta: "Resumen", icono: <ChartNoAxesColumn aria-hidden className={icono} />, guia: "existencias.resumen", onSelect: () => setHoja("resumen") });
  if (puedeAjustar && activa?.ubicacionId === ubicacionId)
    items.push({ clave: "ajustar", etiqueta: "Ajustar stock", icono: <PencilLine aria-hidden className={icono} />, guia: "existencias.ajustar-stock", onSelect: pedirAjusteDeStock });
  if (conBarrido) items.push({ clave: "barrido", etiqueta: "Barrido del piso", icono: <ScanLine aria-hidden className={icono} />, guia: "existencias.barrido", onSelect: () => router.push("/inventario/barrido") });
  if (porRegularizar !== undefined)
    items.push({
      clave: "por-regularizar",
      etiqueta: "Por regularizar",
      icono: <ReceiptText aria-hidden className={icono} />,
      n: porRegularizar ?? 0,
      queCuenta: "por regularizar",
      guia: "existencias.por-regularizar",
      onSelect: () => router.push(`/inventario/por-regularizar?ubicacion=${ubicacionId}`),
    });
  if (panel?.descargarCsv) items.push({ clave: "csv", etiqueta: "Descargar CSV", icono: <Download aria-hidden className={icono} />, onSelect: panel.descargarCsv }); // unificar-fijo: una opción del menú «⋯», no un botón de descargar
  // Dice lo que hará al tocarla. El menú se cierra al elegir, así que el aviso confirma cómo quedó.
  const Sonido = suena ? VolumeX : Volume2;
  items.push({
    clave: "sonido",
    etiqueta: suena ? "Silenciar sonido" : "Activar sonido",
    icono: <Sonido aria-hidden className={icono} />,
    onSelect: () => {
      fijarSonidoConfirmar(!suena);
      avisar.exito(suena ? "Ya no suena al confirmar" : "Ahora suena al confirmar");
    },
  });

  return (
    <>
      {panel && (
        <p aria-live="polite" className="whitespace-nowrap text-detalle tabular-nums text-secundario">
          {panel.conteo}
        </p>
      )}
      <MenuAcciones redondo="cabecera" etiqueta="Opciones de Existencias" guia="existencias.opciones" items={items} pendientes={(pisoSinCuadrar ? 1 : 0) + (porRegularizar ?? 0)} />
      {hoja === "resumen" && <HojaResumen cifras={cifras} valor={valor} onClose={() => setHoja(null)} />}
      {hoja === "avisos" && <HojaAvisos puedeCuadrar={puedeCuadrar} onClose={() => setHoja(null)} />}
    </>
  );
}
