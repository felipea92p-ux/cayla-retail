import { CarTaxiFront, Ellipsis, Forklift, HandCoins, Package, ShoppingBag, Truck, Utensils, type LucideIcon } from "lucide-react";
import type { ConceptoGasto, MovimientoCompradora } from "@/lib/mi-plata-reglas";

// El ícono de cada gasto que no es ropa: el mismo en «Otro gasto», en la lista de Mis compras y en Finanzas.
export const ICONO_GASTO: Record<ConceptoGasto, LucideIcon> = {
  taxi: CarTaxiFront,
  cargador: Forklift,
  comida: Utensils,
  envio: Truck,
  bolsas: Package,
  otro: Ellipsis,
};

/** El ícono de una fila de la ronda: la bolsa de una compra, las monedas de la plata, el de cada concepto de gasto. */
export const ICONO_MOVIMIENTO: Record<MovimientoCompradora["icono"], LucideIcon> = { compra: ShoppingBag, plata: HandCoins, ...ICONO_GASTO };
