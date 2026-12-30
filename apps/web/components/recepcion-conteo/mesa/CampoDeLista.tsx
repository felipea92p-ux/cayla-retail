"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { IconoCategoria } from "@/components/IconoCategoria";
import { cuantasHay, filtrarGrupos, gruposAlEscribir, yaEsta, type GrupoDeCampo } from "@/lib/recepcion-campo-lista-reglas";
import type { Familia } from "@cayla-retail/shared";
import { BuscarEnLaLista, CrearDeLaLista, OpcionesDeCampo } from "./OpcionesDeCampo";
import { PanelDeCampo } from "./PanelDeCampo";

/**
 * Un campo que se elige de una lista que crece: la categoría, la marca, el tejido (ADR-0781). Cerrado dice lo elegido; al tocarlo abre la lista con lo que más
 * llega primero, buscador y, si se puede, «Crear …». `pildora` es su cara junto al buscador de «¿Cuál es?».
 */
export function CampoDeLista({
  etiqueta,
  titulo,
  valor,
  texto,
  marcador,
  grupos,
  icono,
  iconoDe,
  todas,
  onElegir,
  onCrear,
  pildora = false,
  deshabilitado = false,
  guia,
}: {
  /** Lo que oye el lector: «Categoría». */
  etiqueta: string;
  /** El nombre de la lista abierta. */
  titulo: string;
  valor: string;
  /** Lo elegido, como se lee. Vacío: se ve `marcador`. */
  texto: string;
  marcador: string;
  grupos: readonly GrupoDeCampo[];
  icono?: ReactNode;
  /** El dibujo de cada opción. */
  iconoDe?: (valor: string) => ReactNode;
  /** La opción que suelta lo elegido: «Todas las categorías». */
  todas?: string;
  onElegir: (valor: string) => void;
  /** Lo escrito que no está en la lista. */
  onCrear?: (nombre: string) => void;
  pildora?: boolean;
  deshabilitado?: boolean;
  guia?: string;
}) {
  const boton = useRef<HTMLButtonElement>(null);
  const [abierta, setAbierta] = useState(false);
  return (
    <>
      <button
        ref={boton}
        type="button"
        className={pildora ? "rq-elige rq-pildora" : "rq-elige"}
        aria-haspopup="dialog"
        aria-expanded={abierta}
        aria-label={`${etiqueta}: ${texto || marcador}`}
        disabled={deshabilitado}
        data-guia={guia}
        onClick={() => setAbierta(true)}
      >
        {icono}
        <span data-vacio={texto ? undefined : ""}>{texto || marcador}</span>
        <ChevronDown aria-hidden className="h-4 w-4 shrink-0" />
      </button>
      {abierta && (
        <Lista
          control={boton}
          titulo={titulo}
          valor={valor}
          grupos={todas ? [{ titulo: "", opciones: [{ valor: "", texto: todas }] }, ...grupos] : grupos}
          iconoDe={iconoDe}
          onElegir={onElegir}
          onCrear={onCrear}
          onCerrar={() => setAbierta(false)}
        />
      )}
    </>
  );
}

function Lista({ control, titulo, valor, grupos, iconoDe, onElegir, onCrear, onCerrar }: { control: React.RefObject<HTMLButtonElement | null>; titulo: string; valor: string; grupos: readonly GrupoDeCampo[]; iconoDe?: (valor: string) => ReactNode; onElegir: (valor: string) => void; onCrear?: (nombre: string) => void; onCerrar: () => void }) {
  const [q, setQ] = useState("");
  const filtrados = onCrear ? gruposAlEscribir(grupos, q) : filtrarGrupos(grupos, q);
  const nombre = q.trim().replace(/\s+/g, " ");
  return (
    <PanelDeCampo control={control} titulo={titulo} ancho={290} onCerrar={onCerrar}>
      {(listo) => {
        const tocar = (v: string) => {
          onElegir(v);
          listo();
        };
        const primera = filtrados.flatMap((g) => g.opciones).find((o) => !o.motivo);
        return (
          <>
            <BuscarEnLaLista total={cuantasHay(grupos)} q={q} onQ={setQ} onEnter={() => primera && tocar(primera.valor)} />
            <OpcionesDeCampo grupos={filtrados} elegidos={[valor]} icono={iconoDe ? (o) => iconoDe(o.valor) : undefined} onTocar={tocar} nada={onCrear && nombre ? "" : "No está en la lista."}>
              {onCrear && nombre && !yaEsta(grupos, nombre) && (
                <CrearDeLaLista
                  texto={`Crear «${nombre}»`}
                  onClick={() => {
                    listo();
                    onCrear(nombre);
                  }}
                />
              )}
            </OpcionesDeCampo>
          </>
        );
      }}
    </PanelDeCampo>
  );
}

/** El dibujo de una categoría, en una lista o en su campo. */
export const dibujoDe = (c: { prefijo: string | null; familia: string | null } | null | undefined): ReactNode => <IconoCategoria prefijo={c?.prefijo} familia={(c?.familia ?? null) as Familia | null} className="h-5 w-5 shrink-0" />;
