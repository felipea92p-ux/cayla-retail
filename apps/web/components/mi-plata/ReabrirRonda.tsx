"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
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
// Vive en «Tu última ronda» (Felipe 2026-10-29: «por aquí no colocaste el botón de reabrir, ya que aquí se ve la última ronda»): es la tarjeta
// que muestra la ronda que se reabre, así que el botón está junto a ella y no en «¿Sales a comprar?». Sin ronda que se pueda reabrir no dibuja nada.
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

  // Va en la fila de «Ver lo que anoté» y «Mis envíos» (`UltimaRonda`), pegado a la derecha (Felipe 2026-10-29: «ahí hay espacio»), sin frase
  // que lo explique: «Reabrir RC-…» ya dice qué hace, y la guía interactiva cuenta cuándo sirve. En la tarjeta angosta (bajo 30 rem, el celular)
  // no cabe en esa fila: baja a su renglón y lo llena de margen a margen (Felipe 2026-11-17). Si la base lo rechaza, el aviso baja a su propia
  // línea (`w-full`) bajo la fila.
  return (
    <>
      <div className="grow @min-[30rem]:ml-auto @min-[30rem]:grow-0" data-guia="mi-plata.reabrir-ronda">
        <Boton peso="fantasma" className="btn-chico w-full" cargando={reabriendo} textoCargando="Reabriendo…" onClick={() => void reabrir()}>
          Reabrir {ultimaCerrada.texto}
        </Boton>
      </div>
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
