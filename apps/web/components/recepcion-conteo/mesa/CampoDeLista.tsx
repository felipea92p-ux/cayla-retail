"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { IconoCategoria } from "@/components/IconoCategoria";
import { cuantasHay, filaDeCrear, filtrarGrupos, gruposAlEscribir, type GrupoDeCampo } from "@/lib/recepcion-campo-lista-reglas";
import type { Familia } from "@cayla-retail/shared";
import { CartaDeMuestras } from "./CartaDeMuestras";
import { BuscarEnLaLista, CrearDeLaLista, OpcionesDeCampo } from "./OpcionesDeCampo";
import { PanelDeCampo } from "./PanelDeCampo";

/**
 * Un campo que se elige de una lista que crece: la categoría, la marca, el tejido (ADR-0781). Cerrado dice lo elegido; al tocarlo abre la lista con lo que más
 * llega primero, buscador y, si se puede, la fila de crear al pie, que no se va al bajar. `pildora` es su cara junto al buscador de «¿Cuál es?».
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
  conCarta = false,
  todas,
  onElegir,
  onCrear,
  crearNueva,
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
  /** «Todos», al final del campo y junto al buscador, como en los colores: la carta con el dibujo de cada opción en grande. Pide `iconoDe`. */
  conCarta?: boolean;
  /** La opción que suelta lo elegido: «Todas las categorías». */
  todas?: string;
  onElegir: (valor: string) => void;
  /** Lo escrito que no está en la lista; vacío, si se tocó la fila de `crearNueva` sin escribir. */
  onCrear?: (nombre: string) => void;
  /** Con `onCrear`: lo que dice la fila de crear antes de escribir («Marca nueva»). Sin esto, sale recién con un nombre que no está. */
  crearNueva?: string;
  pildora?: boolean;
  deshabilitado?: boolean;
  guia?: string;
}) {
  const boton = useRef<HTMLButtonElement>(null);
  const [abierta, setAbierta] = useState<"lista" | "carta" | null>(null);
  const campo = (
    <button
      ref={boton}
      type="button"
      className={pildora ? "rq-elige rq-pildora" : "rq-elige"}
      aria-haspopup="dialog"
      aria-expanded={abierta !== null}
      aria-label={`${etiqueta}: ${texto || marcador}`}
      disabled={deshabilitado}
      data-guia={guia}
      onClick={() => setAbierta("lista")}
    >
      {icono}
      <span data-vacio={texto ? undefined : ""}>{texto || marcador}</span>
      {!conCarta && <ChevronDown aria-hidden className="h-4 w-4 shrink-0" />}
    </button>
  );
  return (
    <>
      {conCarta ? (
        // `data-vacia`: lo elegido es uno solo y «Todos» le cabe siempre al lado, también en el celular.
        <div className="rq-con-todos" data-vacia="">
          {campo}
          <button type="button" className="rf-todos" aria-label={`Ver todos: ${etiqueta.toLocaleLowerCase("es")}`} aria-haspopup="dialog" disabled={deshabilitado} onClick={() => setAbierta("carta")}>
            Todos
            <ChevronDown aria-hidden className="h-4 w-4 shrink-0" />
          </button>
        </div>
      ) : (
        campo
      )}
      {abierta && (
        <Lista
          control={boton}
          titulo={titulo}
          valor={valor}
          grupos={todas ? [{ titulo: "", opciones: [{ valor: "", texto: todas }] }, ...grupos] : grupos}
          iconoDe={iconoDe}
          carta={conCarta ? abierta === "carta" : null}
          onElegir={onElegir}
          onCrear={onCrear}
          crearNueva={crearNueva}
          onCerrar={() => setAbierta(null)}
        />
      )}
    </>
  );
}

/** `carta`: si abre con la carta desplegada; `null`, sin carta. */
function Lista({ control, titulo, valor, grupos, iconoDe, carta, onElegir, onCrear, crearNueva, onCerrar }: { control: React.RefObject<HTMLButtonElement | null>; titulo: string; valor: string; grupos: readonly GrupoDeCampo[]; iconoDe?: (valor: string) => ReactNode; carta: boolean | null; onElegir: (valor: string) => void; onCrear?: (nombre: string) => void; crearNueva?: string; onCerrar: () => void }) {
  const [q, setQ] = useState("");
  const [enCarta, setEnCarta] = useState(carta === true);
  const filtrados = onCrear ? gruposAlEscribir(grupos, q) : filtrarGrupos(grupos, q);
  const fila = onCrear ? filaDeCrear(grupos, q, crearNueva) : null;
  return (
    <PanelDeCampo control={control} titulo={titulo} carta={enCarta} ancho={290} onCerrar={onCerrar}>
      {(listo) => {
        const tocar = (v: string) => {
          onElegir(v);
          listo();
        };
        const primera = filtrados.flatMap((g) => g.opciones).find((o) => !o.motivo);
        const nada = fila?.nombre ? "" : "No está en la lista.";
        return (
          <>
            <BuscarEnLaLista
              total={cuantasHay(grupos)}
              q={q}
              onQ={setQ}
              onEnter={() => primera && tocar(primera.valor)}
              alLado={
                carta !== null && (
                  <button type="button" className="rf-todos" aria-expanded={enCarta} onClick={() => setEnCarta((v) => !v)}>
                    Todos
                    <ChevronDown aria-hidden className="h-4 w-4" />
                  </button>
                )
              }
            />
            {enCarta && iconoDe ? (
              <CartaDeMuestras grupos={filtrados} elegido={valor} muestra={iconoDe} onTocar={tocar} nada={nada} />
            ) : (
              <OpcionesDeCampo grupos={filtrados} elegidos={[valor]} icono={iconoDe ? (o) => iconoDe(o.valor) : undefined} onTocar={tocar} nada={nada} />
            )}
            {/* Fuera de lo que se desplaza: con ochenta marcas, la fila de crear sigue a la vista. */}
            {fila && onCrear && (
              <div className="rf-pie-crea">
                <CrearDeLaLista
                  texto={fila.texto}
                  onClick={() => {
                    listo();
                    onCrear(fila.nombre);
                  }}
                />
              </div>
            )}
          </>
        );
      }}
    </PanelDeCampo>
  );
}

/** El dibujo de una categoría, en una lista o en su campo. */
export const dibujoDe = (c: { prefijo: string | null; familia: string | null } | null | undefined): ReactNode => <IconoCategoria prefijo={c?.prefijo} familia={(c?.familia ?? null) as Familia | null} className="h-5 w-5 shrink-0" />;
