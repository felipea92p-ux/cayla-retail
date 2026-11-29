"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { margenObjetivo, REGLAS_DE_FABRICA, type ListasDeRasgos, type Rasgo, type ReglasDePrecio, type ReglasYListas } from "@/lib/margen-por-rasgos";
import { pedirRasgosDePrenda } from "@/lib/rasgos-de-prendas-cliente";

// Las reglas del precio sugerido (ADR-0700) llegan a toda hoja que fija un precio sin pasarlas por props: el layout de la app las lee una vez
// por carga (`getReglasParaLasHojas`) y las deja aquí, como la sede activa. Fuera del proveedor (una prueba, una hoja suelta) vale la regla de
// fábrica, la misma con la que arranca la base, y las listas vacías.

type Valor = { reglas: ReglasDePrecio; listas: ListasDeRasgos };
const Contexto = createContext<Valor>({ reglas: REGLAS_DE_FABRICA, listas: { marcasConocidas: new Set(), tejidosQueSeNotan: new Set() } });

export function ReglasDePrecioProveedor({ valor, children }: { valor: ReglasYListas; children: ReactNode }) {
  const v = useMemo<Valor>(
    () => ({ reglas: valor.reglas, listas: { marcasConocidas: new Set(valor.marcasConocidas), tejidosQueSeNotan: new Set(valor.tejidosQueSeNotan) } }),
    [valor],
  );
  return <Contexto.Provider value={v}>{children}</Contexto.Provider>;
}

/** La base y lo que suma cada casilla. */
export function useReglasDePrecio(): ReglasDePrecio {
  return useContext(Contexto).reglas;
}

/** Las marcas que el cliente conoce y los tejidos que se notan, como ids. */
export function useListasDeRasgos(): ListasDeRasgos {
  return useContext(Contexto).listas;
}

/** El margen objetivo de una prenda con lo que tiene: la base del Admin más lo que suman sus casillas. Sin casillas, la base. */
export function useMargenObjetivo(rasgos: readonly Rasgo[] = []): number {
  return margenObjetivo(useContext(Contexto).reglas, rasgos);
}

/**
 * Lo que tienen las prendas que ya existen, por id (ADR-0700; Recibir, 2026-11-29): para medir cada una contra SU objetivo. Mientras llega, o si
 * la consulta falla, la prenda no está en el mapa y se mide con la base, como antes.
 */
export function useRasgosDePrendas(ids: readonly string[]): ReadonlyMap<string, readonly Rasgo[]> {
  const clave = [...new Set(ids)].sort().join(",");
  const [mapa, setMapa] = useState<ReadonlyMap<string, readonly Rasgo[]>>(() => new Map());
  useEffect(() => {
    let vivo = true;
    const lista = clave ? clave.split(",") : [];
    void Promise.all(lista.map(async (id) => [id, await pedirRasgosDePrenda(id)] as const)).then((pares) => {
      if (vivo) setMapa(new Map(pares));
    });
    return () => {
      vivo = false;
    };
  }, [clave]);
  return mapa;
}
