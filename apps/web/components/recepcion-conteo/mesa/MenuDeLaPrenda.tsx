import { Ban, Camera, Check, Clock, Grid3x3, MessageSquarePlus, Pencil, RotateCcw, SlidersHorizontal } from "lucide-react";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { useEnCelular } from "@/components/ui/useEnCelular";
import { conMiles, type ModeloDelConteo } from "@/lib/recepcion-modelos-reglas";

// El «⋯» de la prenda (ADR-0781): lo que se usa a veces. Lo de siempre —Nota, Quitar, Tallas, Dañada— está a la vista.
export function MenuDeLaPrenda({
  modelo,
  onNota,
  onPoner,
  onLlenar,
  onDistinto,
  onDespues,
  onFotos,
  onCorregir,
}: {
  modelo: ModeloDelConteo;
  /** En el celular la cabecera solo tiene lugar para «Quitar»: la nota va aquí. */
  onNota: () => void;
  /** «Llegaron las 18», «No llegó nada», «Poner en cero»: pisan lo contado, y el aviso ofrece deshacerlo. */
  onPoner: (n: number) => void;
  onLlenar: () => void;
  /** Abre «Distinto por color o talla». Falta si todas son del mismo color y la misma talla. */
  onDistinto?: () => void;
  onDespues: () => void;
  /** La foto de cada color (Felipe 2026-11-14): la hoja completa de la prenda, que también las sube. */
  onFotos?: () => void;
  /** Solo un modelo de la compra que todavía se puede corregir. */
  onCorregir?: () => void;
}) {
  const { contadas, enStock, esperadas, contado } = modelo;
  const esperan = contadas > enStock;
  const icono = (Icono: typeof Check) => <Icono aria-hidden className="h-4 w-4" />;
  const enCelular = useEnCelular();
  const items: ItemMenu[] = [];
  if (enCelular) items.push({ clave: "nota", etiqueta: "Nota", icono: icono(MessageSquarePlus), onSelect: onNota });
  if (esperadas !== null && esperadas > 0 && contadas !== esperadas && esperadas >= enStock) items.push({ clave: "llegaron", etiqueta: `Llegaron las ${conMiles(esperadas)}`, icono: icono(Check), onSelect: () => onPoner(esperadas) });
  if (esperadas !== null && enStock === 0 && !(contado && contadas === 0)) items.push({ clave: "no-llego", etiqueta: "No llegó nada", icono: icono(Ban), onSelect: () => onPoner(0) });
  if (esperan) items.push({ clave: "cero", etiqueta: "Poner en cero", icono: icono(RotateCcw), onSelect: () => onPoner(enStock) });
  items.push({ clave: "llenar", etiqueta: "Llenar todas con…", icono: icono(Grid3x3), onSelect: onLlenar });
  if (onDistinto) items.push({ clave: "distinto", etiqueta: "Costo distinto por color o talla", icono: icono(SlidersHorizontal), onSelect: onDistinto });
  if (esperan) items.push({ clave: "despues", etiqueta: "Dejar sus tallas para después", icono: icono(Clock), onSelect: onDespues });
  if (onFotos) items.push({ clave: "fotos", etiqueta: "Fotos por color", icono: icono(Camera), onSelect: onFotos });
  if (onCorregir) items.push({ clave: "corregir", etiqueta: "Corregir la categoría y la marca", icono: icono(Pencil), onSelect: onCorregir });
  return <MenuAcciones etiqueta={`Más acciones de ${modelo.nombre}`} guia="recepcion.mas-de-la-prenda" items={items} />;
}
