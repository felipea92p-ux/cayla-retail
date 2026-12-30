"use client";

import { useState, type RefObject } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import type { OfrecidoEnCategoria } from "@/lib/recepcion-altas-reglas";
import { cuantasHay, gruposAlEscribir, gruposDeTallas, yaEsta } from "@/lib/recepcion-campo-lista-reglas";
import { BuscarEnLaLista, CrearDeLaLista, OpcionesDeCampo } from "./OpcionesDeCampo";
import { PanelDeCampo } from "./PanelDeCampo";
import { useOfrecer } from "./useOfrecer";

/** «Tallas que llegaron» (ADR-0781): las de su categoría primero, las demás del catálogo después y, si no está, se crea. Lo marcado se aplica entero al cerrar. */
export function ListaDeTallas({
  control,
  deLaCategoria,
  todas,
  categoria,
  categoriaId,
  elegidas,
  onListo,
  onOfrecido,
  onCerrar,
}: {
  control: RefObject<HTMLElement | null>;
  deLaCategoria: readonly { id: string; valor: string }[];
  todas: readonly { id: string; valor: string }[];
  categoria: string | null;
  categoriaId: string | null;
  elegidas: readonly string[];
  onListo: (tallas: string[]) => Promise<string | null>;
  /** La categoría empezó a ofrecer tallas que no tenía. */
  onOfrecido: (o: OfrecidoEnCategoria) => void;
  onCerrar: () => void;
}) {
  const { ofrecer, crear } = useOfrecer(categoriaId, onOfrecido);
  const [creadas, setCreadas] = useState<readonly { id: string; valor: string }[]>([]);
  const [marcas, setMarcas] = useState<readonly string[]>(elegidas);
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const conocidas = [...todas, ...creadas.filter((c) => !todas.some((t) => t.id === c.id))];
  const grupos = gruposDeTallas(deLaCategoria, conocidas, categoria);
  const filtrados = gruposAlEscribir(grupos, q);
  const nueva = q.trim().toLocaleUpperCase("es").replace(/\s+/g, " ");

  function tocar(id: string) {
    setError(null);
    setMarcas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));
  }
  async function alCerrar(desde: "listo" | "afuera"): Promise<boolean> {
    if (guardando) return false;
    const igual = marcas.length === elegidas.length && marcas.every((t) => elegidas.includes(t));
    if (igual || marcas.length === 0 || (error && desde === "afuera")) return true;
    setGuardando(true);
    // Una talla que la categoría no usa se le suma antes: sin eso la base no crea la combinación.
    const deAfuera = conocidas.filter((t) => marcas.includes(t.id) && !deLaCategoria.some((x) => x.id === t.id));
    const fallo = (await ofrecer({ tallas: deAfuera })) ?? (await onListo([...marcas]));
    setGuardando(false);
    setError(fallo);
    return fallo === null;
  }
  async function crearLa() {
    if (guardando) return;
    setGuardando(true);
    setError(null);
    const r = await crear("tallas", nueva);
    setGuardando(false);
    if (!r.valor) return setError(r.error);
    const { id, texto } = r.valor;
    setCreadas((c) => [...c, { id, valor: texto }]);
    setMarcas((m) => (m.includes(id) ? m : [...m, id]));
    setQ("");
  }
  return (
    <PanelDeCampo control={control} titulo="Tallas que llegaron" ancho={290} bloqueado={guardando} alCerrar={alCerrar} onCerrar={onCerrar}>
      {(listo) => (
        <>
          <BuscarEnLaLista
            total={cuantasHay(grupos)}
            q={q}
            onQ={setQ}
            onEnter={() => {
              const primera = filtrados[0]?.opciones[0];
              if (!primera) return;
              tocar(primera.valor);
              setQ("");
            }}
          />
          <OpcionesDeCampo key={q.trim()} varias grupos={filtrados} elegidos={marcas} onTocar={tocar} nada="">
            {nueva && !yaEsta(grupos, nueva) && <CrearDeLaLista texto={`Crear la talla ${nueva}`} onClick={() => void crearLa()} />}
          </OpcionesDeCampo>
          {error && (
            <Aviso tono="error" chico className="mx-3 mb-2 flex-none">
              {error}
            </Aviso>
          )}
          <footer className="rf-pie pie-hoja-fijo">
            <Boton type="button" peso="primario" cargando={guardando} onClick={listo}>
              {error ? "Reintentar" : "Listo"}
            </Boton>
          </footer>
        </>
      )}
    </PanelDeCampo>
  );
}
