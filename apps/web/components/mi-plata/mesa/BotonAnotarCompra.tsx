"use client";

import { Pencil, Plus } from "lucide-react";
import { BotonEnlace } from "@/components/ui/campos";
import { estaAMedias } from "@/lib/mis-compras-mesa-reglas";
import { useBorrador, useClaveDelBorrador } from "./useBorrador";

/** El botón negro de Mis compras: abre la mesa. Con una compra a medias, dice «Seguir la compra»: nada se perdió. */
export function BotonAnotarCompra() {
  const aMedias = estaAMedias(useBorrador(useClaveDelBorrador()));
  const Icono = aMedias ? Pencil : Plus;
  return (
    <BotonEnlace href="/compras/mi-plata/bolsa" peso="primario" className="mcs-grande" data-guia="mi-plata.compre">
      <span className="inline-flex items-center gap-2">
        <Icono aria-hidden className="h-4 w-4" />
        {aMedias ? "Seguir la compra" : "Anotar compra"}
      </span>
    </BotonEnlace>
  );
}
