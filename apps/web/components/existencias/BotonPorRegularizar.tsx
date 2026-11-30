import { ReceiptText } from "lucide-react";
import { PendienteDeCabecera } from "@/components/PendienteDeCabecera";
import { BotonEnlace } from "@/components/ui/campos";

/* ====================================================================
   BotonPorRegularizar · la entrada fija a «Ventas sin registrar» desde Existencias (ADR-0709, act. 2026-11-30, Felipe)

   Las ventas sin registrar viven en Existencias (ADR-0330), pero desde el 2026-11-26 la pantalla no tenía cómo llegar a ellas: la única
   puerta era la ventana «Pendientes», que se fue con «Existencias sin ruido», y el aviso de Inicio solo cuenta las que pasaron 2 días.
   Felipe pidió que la ruta sea notoria: el botón queda siempre en la cabecera, junto a «Ajustar stock» y «Barrido del piso».
   · Con pendientes, es la pieza de lo pendiente (`PendienteDeCabecera`): su número en ámbar en la esquina.
   · Sin pendientes, o si el número no se pudo leer, el mismo botón sin número (nunca un «0» que pide, ni un 0 que no se sabe).
   En el celular es solo el ícono, como sus vecinos. La página decide si se dibuja: solo en una tienda (estas ventas nacen en Vender).
   ==================================================================== */

const PALABRA = "Por regularizar";

export function BotonPorRegularizar({ ubicacionId, pendientes }: { ubicacionId: string; pendientes: number | null }) {
  // La lista lee la misma sede que cuenta el número (`?ubicacion=`): la cifra y la lista dicen lo mismo.
  const href = `/inventario/por-regularizar?ubicacion=${ubicacionId}`;
  const icono = <ReceiptText aria-hidden className="h-4 w-4" />;
  if (pendientes !== null && pendientes > 0) {
    return (
      <PendienteDeCabecera
        icono={icono}
        palabra={PALABRA}
        titulo={`${pendientes} ${pendientes === 1 ? "venta" : "ventas"} sin registrar por regularizar`}
        n={pendientes}
        queCuenta="por regularizar"
        guia="existencias.por-regularizar"
        href={href}
      />
    );
  }
  return (
    <BotonEnlace href={href} data-guia="existencias.por-regularizar" title="Ventas sin registrar" className="max-sm:min-w-11 max-sm:!px-3">
      {icono}
      <span className="max-sm:sr-only">{PALABRA}</span>
    </BotonEnlace>
  );
}
