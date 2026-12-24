"use client";

import type { ComponentProps } from "react";
import { Modal } from "@/components/ui/Modal";
import { CifrasExistencias } from "@/components/existencias/CifrasExistencias";
import { ValorInventarioExistencias } from "@/components/existencias/ValorInventarioExistencias";

/* ====================================================================
   La hoja «Resumen» de Existencias en el celular (Felipe 2026-11-17: «realizar un resumen u otro ícono para ver lo del KPI y el valor a costo»)

   Bajo 640 px, las cifras de la cabecera (colgadas · guardadas · en camino) y «Ver el valor a costo» viven aquí, y la lista de prendas
   sube unos 170 px. La abre «Resumen» del menú de la cabecera (`OpcionesExistencias`, 2026-12-23; antes, su propio ícono). Desde 640 px
   no cambia nada: las cifras siguen a la derecha de la cabecera y el valor a costo bajo ella.

   Es un `<Modal>` y no un `<Cajon>`: en el celular el cajón mide siempre el 92 % de la pantalla y con dos cifras quedaba vacío; la hoja
   mide lo que tiene adentro y, como solo se lee, lleva la × (ADR-0358, «Las hojas»). Adentro van las MISMAS piezas con sus props: tocar
   «Colgadas» o «Guardadas» filtra la lista igual que en la cabecera y cierra la hoja para que se vea el resultado.
   ==================================================================== */
export function HojaResumen({
  cifras,
  valor,
  onClose,
}: {
  cifras: Omit<ComponentProps<typeof CifrasExistencias>, "alElegir">;
  /** `null` si la cuenta no ve el valor a costo: la hoja muestra solo las cifras. */
  valor: ComponentProps<typeof ValorInventarioExistencias> | null;
  onClose: () => void;
}) {
  return (
    <Modal titulo="Resumen" subtitulo={cifras.sede} onClose={onClose} conCerrar>
      <div className="space-y-5">
        <CifrasExistencias {...cifras} alElegir={onClose} />
        {valor && <ValorInventarioExistencias {...valor} />}
      </div>
    </Modal>
  );
}
