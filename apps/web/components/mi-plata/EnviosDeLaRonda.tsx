"use client";

import { Truck } from "lucide-react";
import { resumenDeEnvios, type EnvioMio } from "@/lib/mis-envios-reglas";
import { FilaEnvio } from "./FilaEnvio";
import { PlegableEnCelular } from "./PlegableEnCelular";

// «Envíos» de la ronda abierta (maqueta docs/maquetas/mis-compras-compacto-2026-11/, Felipe 2026-11-30), en la columna de lo pendiente: a qué
// tienda, cuántas prendas y cómo va. Palabras precisas (Felipe 2026-11-30: «evitar texto innecesario»): sin envíos, la tarjeta no se dibuja
// («Lo que sigue» ya dice qué mandar), y «Ver todos» vive en la cabecera («Mis envíos»), no otra vez aquí. Si «Mis envíos» no se pudo leer,
// tampoco: no se inventa «no mandaste nada».

/** Cuántos envíos se ven aquí: los más nuevos. El resto, en Mis envíos: la tarjeta no se come la columna. */
const VISIBLES = 3;

export function EnviosDeLaRonda({ envios, hoy }: { envios: EnvioMio[] | null; hoy: string }) {
  if (envios === null || envios.length === 0) return null;
  const resumen = resumenDeEnvios(envios, hoy);
  return (
    <PlegableEnCelular
      icono={<Truck className="h-5 w-5" aria-hidden />}
      titulo="Envíos"
      resumen={resumen.chip?.texto ?? resumen.texto}
      cuenta={envios.length}
      guia="mi-plata.envios"
    >
      <ul className="divide-y divide-sand border-t border-sand">
        {envios.slice(0, VISIBLES).map((e) => (
          <FilaEnvio key={e.id} e={e} hoy={hoy} corta />
        ))}
      </ul>
    </PlegableEnCelular>
  );
}
