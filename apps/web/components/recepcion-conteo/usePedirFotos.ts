import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { leerFotosPrincipales } from "@/lib/fotos-principales";

export type FotosPorPrenda = ReadonlyMap<string, string | null>;

/** Pide la foto principal de cada prenda (sus ids, separados por comas), una sola vez por prenda. La que no tiene, o si la lectura falla, queda en `null`. */
export function usePedirFotos(prendas: string, setFotos: Dispatch<SetStateAction<FotosPorPrenda>>) {
  const pedidas = useRef(new Set<string>());
  useEffect(() => {
    const faltan = prendas.split(",").filter((id) => id && !pedidas.current.has(id));
    if (faltan.length === 0) return;
    for (const id of faltan) pedidas.current.add(id);
    void leerFotosPrincipales(faltan).then((leidas) => setFotos((f) => new Map([...f, ...faltan.map((id) => [id, leidas.get(id) ?? f.get(id) ?? null] as const)])));
  }, [prendas, setFotos]);
}
