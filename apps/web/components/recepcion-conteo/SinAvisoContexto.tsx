"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { PackageOpen } from "lucide-react";
import { Boton } from "@/components/ui/campos";

// El botón «Sin Aviso» y el formulario que abre viven en lugares distintos de Recibir (el botón, a la derecha del título de «Envíos por
// recibir»; el formulario, debajo de la tabla): este contexto les comparte si está abierto. Sin proveedor (otra pantalla que dibuje el
// formulario) cada pieza se arregla sola: `LlegoSinAviso` guarda su propio estado.

type Estado = { abierto: boolean; cambiar: (abierto: boolean | ((a: boolean) => boolean)) => void };
const Contexto = createContext<Estado | null>(null);

export function SinAvisoProvider({ children }: { children: ReactNode }) {
  const [abierto, cambiar] = useState(false);
  return <Contexto.Provider value={{ abierto, cambiar }}>{children}</Contexto.Provider>;
}

export const useSinAviso = () => useContext(Contexto);

/** El botón que abre y esconde el formulario «Sin aviso». */
export function BotonSinAviso({ abierto, onCambiar }: { abierto?: boolean; onCambiar?: () => void } = {}) {
  const ctx = useSinAviso();
  const estaAbierto = abierto ?? ctx?.abierto ?? false;
  // El ancla de la guía va en el botón, que se dibuja en tres lugares (junto al título de la tabla, en la fila de herramientas del celular y,
  // sin lista, sobre el formulario): la guía enciende el que se ve. En la caja del formulario quedaba vacía con lista y el paso se saltaba.
  return (
    <Boton type="button" peso="fantasma" aria-expanded={estaAbierto} aria-controls="sin-aviso-formulario" onClick={onCambiar ?? (() => ctx?.cambiar((a) => !a))} data-guia="recibir.sin-aviso">
      <span className="inline-flex items-center gap-2">
        <PackageOpen aria-hidden className="h-4 w-4" />
        Sin aviso
      </span>
    </Boton>
  );
}

/** Lo que va a la derecha del título de la tabla de envíos: la pregunta y, junto a ella, el botón. La pregunta, arriba y el botón debajo, se va cuando el formulario está abierto. */
export function AccionSinAviso() {
  const ctx = useSinAviso();
  return (
    <div className="flex flex-col items-end gap-2">
      {!ctx?.abierto && <p className="text-sm text-secundario">¿Llegó algo sin aviso? Ábrelo aquí.</p>}
      <BotonSinAviso />
    </div>
  );
}
