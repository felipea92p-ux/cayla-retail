"use client";

import { useRef } from "react";
import { Ban, Camera, Check, Hash, Images, MessageSquarePlus, Pencil, QrCode, RotateCcw, Trash2, Wand2 } from "lucide-react";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";
import { useConDedo, useEnCelular } from "@/components/ui/useEnCelular";
import { ACEPTA_FOTO_TOMADA } from "@/lib/recepcion-foto-reglas";
import { conMiles } from "@/lib/recepcion-modelos-reglas";

/** El «⋯» de una fila que todavía no dice qué prenda es (ADR-0781): cuántas son, cómo se anotó y su foto. */
export function MenuPorDecir({
  nombre,
  contadas,
  esperadas,
  enStock,
  onNota,
  onPoner,
  onCantidad,
  onEditar,
  onCorregir,
  foto,
}: {
  nombre: string;
  contadas: number;
  esperadas: number | null;
  enStock: number;
  onNota: () => void;
  onPoner: (n: number) => void;
  onCantidad: () => void;
  /** Su nombre, su categoría y su marca: solo lo que agregó quien cuenta. */
  onEditar?: () => void;
  /** La categoría y la marca de lo que anotó Compras. */
  onCorregir?: () => void;
  foto: {
    puesta: boolean;
    onTomar: (archivo: File) => void;
    onCelular: () => void;
    onQuitar: () => void;
    /** Quitarle el fondo con IA; sin él, esta cuenta no puede. */
    sinFondo?: { activo: boolean; onCambiar: (si: boolean) => void };
  } | null;
}) {
  const camara = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const enCelular = useEnCelular();
  const conDedo = useConDedo();
  const icono = (Icono: typeof Check) => <Icono aria-hidden className="h-4 w-4" />;
  const deLaFoto: ItemMenu[] = foto
    ? [
        ...(conDedo ? [{ clave: "tomar", etiqueta: foto.puesta ? "Tomar otra foto" : "Tomar foto", icono: icono(Camera), onSelect: () => camara.current?.click() }] : []),
        { clave: "elegir", etiqueta: foto.puesta ? "Cambiar la foto" : "Subir una foto", icono: icono(Images), onSelect: () => archivo.current?.click() },
        ...(conDedo ? [] : [{ clave: "celular", etiqueta: "Foto con el celular", icono: icono(QrCode), onSelect: foto.onCelular }]),
        ...(foto.puesta && foto.sinFondo ? [{ clave: "fondo", etiqueta: "Quitar el fondo", icono: icono(Wand2), elegida: foto.sinFondo.activo, onSelect: () => foto.sinFondo?.onCambiar(!foto.sinFondo.activo) }] : []),
        ...(foto.puesta ? [{ clave: "sin-foto", etiqueta: "Quitar la foto", icono: icono(Trash2), onSelect: foto.onQuitar }] : []),
      ]
    : [];
  const items: ItemMenu[] = [
    ...(enCelular ? [{ clave: "nota", etiqueta: "Nota", icono: icono(MessageSquarePlus), onSelect: onNota }] : []),
    ...(esperadas !== null && esperadas > 0 && contadas !== esperadas && esperadas >= enStock ? [{ clave: "llegaron", etiqueta: `Llegaron las ${conMiles(esperadas)}`, icono: icono(Check), onSelect: () => onPoner(esperadas) }] : []),
    { clave: "cantidad", etiqueta: contadas > 0 ? "Cambiar la cantidad" : "Escribir cuántas llegaron", icono: icono(Hash), onSelect: onCantidad },
    ...(esperadas !== null && enStock === 0 && contadas === 0 ? [{ clave: "no-llego", etiqueta: "No llegó nada", icono: icono(Ban), onSelect: () => onPoner(0) }] : []),
    ...(contadas > enStock ? [{ clave: "cero", etiqueta: "Poner en cero", icono: icono(RotateCcw), onSelect: () => onPoner(enStock) }] : []),
    ...(onEditar ? [{ clave: "editar", etiqueta: "Editar nombre, categoría y marca", icono: icono(Pencil), onSelect: onEditar }] : []),
    ...(onCorregir ? [{ clave: "corregir", etiqueta: "Corregir la categoría y la marca", icono: icono(Pencil), onSelect: onCorregir }] : []),
    ...deLaFoto,
  ];
  const alElegir = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) foto?.onTomar(f);
  };
  return (
    <>
      <input ref={camara} type="file" accept={ACEPTA_FOTO_TOMADA} capture="environment" hidden onChange={alElegir} />
      <input ref={archivo} type="file" accept={ACEPTA_FOTO_TOMADA} hidden onChange={alElegir} />
      <MenuAcciones etiqueta={`Más acciones de ${nombre}`} guia="recepcion.mas-de-la-prenda" items={items} />
    </>
  );
}
