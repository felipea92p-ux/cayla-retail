"use client";

import { PackageCheck, Truck } from "lucide-react";
import { EnlaceVer } from "@/components/ui/EnlaceVer";
import { resumenDeEnvios, type EnvioMio } from "@/lib/mis-envios-reglas";
import { FilaEnvio } from "./FilaEnvio";
import { PlegableEnCelular } from "./PlegableEnCelular";

// «Envíos de esta ronda» (maqueta docs/maquetas/mis-compras-compacto-2026-11/, Felipe 2026-11-30): los envíos con su código, en la columna de
// lo pendiente. Antes iban al pie de «Para mandar»; el botón de mandar pasó a «Lo que sigue». Si «Mis envíos» no se pudo leer, no se dibuja:
// no se inventa «no mandaste nada».

/** Cuántos envíos se ven aquí: los más nuevos. El resto, en Mis envíos («Ver todos»): la tarjeta no se come la columna. */
const VISIBLES = 3;

export function EnviosDeLaRonda({ envios, texto, hoy }: { envios: EnvioMio[] | null; texto: string; hoy: string }) {
  if (envios === null) return null;
  const resumen = resumenDeEnvios(envios, hoy);
  return (
    <PlegableEnCelular
      icono={<Truck className="h-5 w-5" aria-hidden />}
      titulo="Envíos de esta ronda"
      resumen={envios.length === 0 ? "Aún no mandas nada" : (resumen.chip?.texto ?? resumen.texto)}
      cuenta={envios.length}
      guia="mi-plata.envios"
    >
      {envios.length === 0 ? (
        <p className="flex items-start gap-2.5 text-detalle text-secundario">
          <PackageCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Aún no mandas nada en la ronda <span className="whitespace-nowrap">{texto}</span>. Cuando mandes un envío, aparece aquí con su código.
          </span>
        </p>
      ) : (
        <>
          <ul className="divide-y divide-sand border-t border-sand">
            {envios.slice(0, VISIBLES).map((e) => (
              <FilaEnvio key={e.id} e={e} hoy={hoy} />
            ))}
          </ul>
          <EnlaceVer href="/compras/mi-plata/envios">{envios.length > VISIBLES ? `Ver los ${envios.length} envíos` : "Ver todos los envíos"}</EnlaceVer>
        </>
      )}
    </PlegableEnCelular>
  );
}
