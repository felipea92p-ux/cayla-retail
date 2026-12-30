"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { PackageOpen } from "lucide-react";
import { Boton } from "@/components/ui/campos";

// El botón «Sin aviso» y la hoja que abre viven en lugares distintos de Recibir (el botón, en la cabecera y, en el celular, flotando abajo; la
// hoja, al final de la página): este contexto les comparte si está abierta. Sin proveedor (otra pantalla que dibuje la hoja) cada pieza se arregla
// sola: `LlegoSinAviso` guarda su propio estado.

type Estado = { abierto: boolean; cambiar: (abierto: boolean | ((a: boolean) => boolean)) => void };
const Contexto = createContext<Estado | null>(null);

export function SinAvisoProvider({ children }: { children: ReactNode }) {
  const [abierto, cambiar] = useState(false);
  return <Contexto.Provider value={{ abierto, cambiar }}>{children}</Contexto.Provider>;
}

export const useSinAviso = () => useContext(Contexto);

/** El botón que abre la hoja «Sin aviso». `principal`: el de la isla del celular, la gota ahumada. */
export function BotonSinAviso({ principal = false }: { principal?: boolean }) {
  const ctx = useSinAviso();
  const abierto = ctx?.abierto ?? false;
  // El ancla de la guía va en el botón, que se dibuja en dos lugares: la guía enciende el que se ve.
  return (
    <Boton type="button" peso={principal ? "primario" : "fantasma"} aria-haspopup="dialog" aria-expanded={abierto} onClick={() => ctx?.cambiar(true)} data-guia="recibir.sin-aviso">
      <span className="flex items-center gap-1.5">
        <PackageOpen aria-hidden className="h-4 w-4" />
        Sin aviso
      </span>
    </Boton>
  );
}
