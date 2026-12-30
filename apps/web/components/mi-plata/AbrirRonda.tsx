"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Boton } from "@/components/ui/campos";
import { avisar } from "@/components/ui/Avisos";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { usePorOtra } from "./PorOtra";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { abrirRonda } from "@/lib/mi-plata-acciones";
import { textoCierre, type RondaCerrada } from "@/lib/mi-plata-reglas";
import { primerNombreDe } from "@/lib/por-otra-persona-reglas";

// Abrir la ronda de compras (20261023183000, Felipe 2026-10-23): sin una abierta, la compradora no anota compras ni gastos. La abre ella misma, de un
// toque y sin preguntas: abrir no mueve plata, y dos toques no abren dos (la base devuelve la que ya estaba). La tarjeta «¿Sales a comprar?» la
// usan «Anotar compra» y «Compré ropa» si se llega ahí sin ronda; en Mis compras el botón va en la cabecera (ADR-0782). Reabrir la última vive en la
// placa de lo que sigue (`ReabrirRonda`).
export function AbrirRonda({ ultimaCerrada }: { ultimaCerrada: RondaCerrada | null }) {
  return (
    <section className="card-cayla flex flex-col gap-3 p-4" aria-label="Tu ronda de compras">
      <span className="flex flex-col gap-1">
        <span className="block font-serif text-2xl leading-tight text-tinta">¿Sales a comprar?</span>
        <span className="block text-sm text-secundario">Abre tu ronda: lo que compres y gastes queda junto, y al volver la cierras.</span>
      </span>
      {ultimaCerrada && !ultimaCerrada.resuelto && ultimaCerrada.decision !== "se_queda" && (
        <p className="nota-cayla text-sm">
          Cerraste {ultimaCerrada.texto}. {textoCierre(ultimaCerrada)}
        </p>
      )}
      <BotonAbrirRonda className="w-full" />
    </section>
  );
}

/** El botón que abre la ronda: en la cabecera de Mis compras, en la isla del teléfono y en la tarjeta de arriba. Lo que responda la base sale en
 *  un aviso, no pegado al botón: en la cabecera empujaría el título. */
export function BotonAbrirRonda({ className = "" }: { className?: string }) {
  const router = useRouter();
  const por = usePorOtra();
  const [abriendo, setAbriendo] = useState(false);

  async function abrir() {
    if (abriendo) return;
    setAbriendo(true);
    const { error } = await abrirRonda(firmaOmitida("compra_ronda_abrir", por?.personaId));
    setAbriendo(false);
    if (error) {
      return esFalloDeRed(error)
        ? avisar.error("Se cortó la conexión", { detalle: "No sabemos si se abrió. Vuelve a tocar el botón: si ya se abrió, no se abre otra." })
        : avisar.error("No se abrió", { detalle: traducirError(error, por ? "abrir su ronda" : "abrir tu ronda") });
    }
    avisar.exito(por ? `Abriste la ronda de ${primerNombreDe(por.nombre)}` : "Abriste tu ronda de compras", {
      detalle: por ? "Lo que anotes por esa persona queda en ella." : "Lo que compres y gastes queda en ella. Al terminar, ciérrala.",
    });
    router.refresh();
  }

  return (
    <Boton type="button" peso="primario" className={className} cargando={abriendo} textoCargando="Abriendo…" onClick={() => void abrir()} data-guia="mi-plata.abrir-ronda">
      {por ? "Abrir su ronda" : "Abrir mi ronda"}
    </Boton>
  );
}
