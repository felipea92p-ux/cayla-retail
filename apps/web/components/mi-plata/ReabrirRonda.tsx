"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { avisar } from "@/components/ui/Avisos";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { usePorOtra } from "./PorOtra";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { reabrirRonda } from "@/lib/mi-plata-acciones";
import { puedeReabrirLaRonda, type RondaCerrada } from "@/lib/mi-plata-reglas";

// Reabrir la última ronda (ADR-0569, Felipe 2026-10-29): si se le olvidó anotar un gasto a la ronda que cerró, o quiere cambiar qué hizo con lo
// que le quedó, la reabre de un toque, anota y la cierra otra vez. Solo mientras Compras no recibió su cierre: la base lo exige. Reabrir no mueve
// plata (el cierre se archiva y se vuelve a elegir al cerrar), así que no pregunta antes: se puede volver a cerrar.
//
// Va en la placa que dice cómo quedó la última ronda, junto a «Ver RC-…» (Felipe 2026-10-29: «ya que aquí se ve la última ronda»). Sin ronda que se
// pueda reabrir no dibuja nada.
export function ReabrirRonda({ ultimaCerrada }: { ultimaCerrada: RondaCerrada | null }) {
  const router = useRouter();
  const por = usePorOtra();
  const [reabriendo, setReabriendo] = useState(false);
  const [rechazo, setRechazo] = useState<{ titulo: string; texto: string; tono: "error" | "atencion" } | null>(null);

  if (!ultimaCerrada || !puedeReabrirLaRonda({ abierta: null, ultimaCerrada })) return null;

  async function reabrir() {
    if (reabriendo) return;
    setRechazo(null);
    setReabriendo(true);
    const { error } = await reabrirRonda(firmaOmitida("compra_ronda_reabrir", por?.personaId));
    setReabriendo(false);
    if (error) {
      return setRechazo(
        esFalloDeRed(error)
          ? { titulo: "Se cortó la conexión", texto: "No sabemos si se reabrió. Vuelve a tocar el botón: si ya se reabrió, no se repite.", tono: "atencion" }
          : { titulo: "No se reabrió", texto: traducirError(error, "reabrir tu ronda"), tono: "error" },
      );
    }
    avisar.exito(`Reabriste tu ronda ${ultimaCerrada?.texto ?? ""}`.trim(), {
      detalle: "Anota lo que falte y ciérrala otra vez: ahí eliges de nuevo qué haces con lo que te queda.",
    });
    router.refresh();
  }

  return (
    <>
      <Boton type="button" cargando={reabriendo} textoCargando="Reabriendo…" onClick={() => void reabrir()} aria-label={`Reabrir ${ultimaCerrada.texto}`} data-guia="mi-plata.reabrir-ronda">
        <span className="inline-flex items-center gap-2">
          <RotateCcw aria-hidden className="h-4 w-4" />
          Reabrirla
        </span>
      </Boton>
      {rechazo && (
        <div className="w-full">
          <Aviso tono={rechazo.tono} titulo={rechazo.titulo}>
            {rechazo.texto}
          </Aviso>
        </div>
      )}
    </>
  );
}
