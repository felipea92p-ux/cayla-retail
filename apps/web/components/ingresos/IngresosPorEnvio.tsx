"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ChevronRight, SearchX } from "lucide-react";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { Buscador } from "@/components/ui/Buscador";
import { Boton } from "@/components/ui/campos";
import { Chip } from "@/components/ui/Chip";
import { Tabla, celda, fila } from "@/components/ui/Tabla";
import { SeparadorDia } from "@/components/ui/TituloSeccion";
import { Vacio } from "@/components/ui/Vacio";
import type { Apariencia } from "@/lib/ingresos";
import {
  ABRE_SOLO_HASTA,
  armarGrupos,
  buscarEnGrupos,
  cuandoEntro,
  cuantasDelGrupo,
  deQuien,
  diasDeIngreso,
  tituloDelGrupo,
  type GrupoCrudo,
  type GrupoDeIngreso,
} from "@/lib/ingresos-envio-reglas";
import { diaLargo, prendasTexto, type ModeloIngresado } from "@/lib/ingresos-reglas";
import { etiquetaDia } from "@/lib/movimientos-reglas";
import { IngresosTabla } from "./IngresosTabla";

// Ingresos «Por envío» (ADR-0752; Felipe 2026-12-22: «todas las prendas asociadas por fecha y por el envío en el que se recibieron juntas, para que a
// las chicas les sea más fácil buscar»; ficha: docs/milimetro/ingresos-por-envio.md). Por día, el más nuevo arriba, una fila por envío que se abre en su
// lugar con sus prendas: la misma tabla de «Por modelo», que ahí baja o imprime solo ese envío. Todo se busca en el navegador: el rango ya lo trajo.

const PLANTILLA = "grid-cols-[1.25rem_minmax(0,1fr)_minmax(5rem,auto)]";

export function IngresosPorEnvio({
  crudos,
  modelos,
  apariencia,
  veCosto,
  puedeRecibir,
  sede,
  hoy,
}: {
  crudos: readonly GrupoCrudo[];
  modelos: readonly ModeloIngresado[];
  apariencia: Record<string, Apariencia>;
  veCosto: boolean;
  puedeRecibir: boolean;
  sede: string;
  hoy: string;
}) {
  const [busqueda, setBusqueda] = useState("");
  // Lo que la persona abrió o cerró a mano; lo demás sigue la regla (cerrado, o abierto si la búsqueda deja pocos).
  const [tocados, setTocados] = useState<Readonly<Record<string, boolean>>>({});
  const grupos = useMemo(() => armarGrupos(crudos, modelos), [crudos, modelos]);
  const visibles = useMemo(() => buscarEnGrupos(grupos, busqueda), [grupos, busqueda]);
  const dias = diasDeIngreso(visibles);
  const q = busqueda.trim();
  const abreSolo = q !== "" && visibles.length <= ABRE_SOLO_HASTA;

  function buscar(texto: string) {
    setBusqueda(texto);
    setTocados({});
  }

  return (
    <div className="space-y-6">
      <Buscador
        valor={busqueda}
        onCambio={buscar}
        placeholder="Buscar modelo, envío o proveedor"
        etiqueta="Buscar por modelo, número de envío, proveedor o guía"
        atajo
        guia="movimientos.ingresos-buscar-envio"
        className="w-full sm:max-w-sm"
      />
      {dias.length === 0 && (
        <div className="card-cayla">
          <Vacio
            icono={<SearchX />}
            titulo={`Nada coincide con «${q}»`}
            acciones={
              <Boton type="button" onClick={() => buscar("")}>
                Limpiar
              </Boton>
            }
          >
            Prueba con otro nombre o con más días.
          </Vacio>
        </div>
      )}
      {dias.map((d, i) => {
        const etiqueta = etiquetaDia(d.dia, hoy);
        return (
          <section key={d.dia} aria-label={etiqueta} className="space-y-2">
            <SeparadorDia hoy={d.dia === hoy} total={prendasTexto(d.unidades)}>
              {etiqueta}
            </SeparadorDia>
            <Tabla>
              {d.grupos.map((g, j) => {
                const abierto = tocados[g.clave] ?? abreSolo;
                return (
                  <FilaDeEnvio key={g.clave} g={g} hoy={hoy} abierto={abierto} onAlternar={() => setTocados((s) => ({ ...s, [g.clave]: !abierto }))} guia={i === 0 && j === 0 ? "movimientos.ingresos-envio" : undefined}>
                    <IngresosTabla
                      modelos={g.modelos}
                      apariencia={apariencia}
                      veCosto={veCosto}
                      rangoTexto={g.tipo === "envio" ? `con el envío ${tituloDelGrupo(g)}` : `el ${diaLargo(g.primerDia, hoy)}`}
                      sede={sede}
                      desde={g.primerDia}
                      hasta={g.ultimoDia}
                      hoy={hoy}
                      dentroDe={{
                        clave: g.clave,
                        nombre: tituloDelGrupo(g),
                        accion: puedeRecibir && g.tipo === "envio" && g.despachoId && (
                          <BotonVer href={`/recibir/envio/${g.despachoId}`} chico etiqueta={`Ver ${tituloDelGrupo(g)} en Recibir`}>
                            Ver el envío
                          </BotonVer>
                        ),
                      }}
                    />
                  </FilaDeEnvio>
                );
              })}
            </Tabla>
          </section>
        );
      })}
    </div>
  );
}

function FilaDeEnvio({ g, hoy, abierto, onAlternar, guia, children }: { g: GrupoDeIngreso; hoy: string; abierto: boolean; onAlternar: () => void; guia?: string; children: ReactNode }) {
  const id = `envio-${g.clave}`;
  const quien = deQuien(g);
  const cuando = cuandoEntro(g, hoy);
  const { cifra, nota } = cuantasDelGrupo(g);
  return (
    <>
      <button type="button" data-guia={guia} aria-expanded={abierto} aria-controls={id} onClick={onAlternar} className={`${fila(PLANTILLA, "w-full items-center text-left")} ${abierto ? "bg-tinta/[0.03]" : ""} max-sm:gap-x-3`}>
        <ChevronRight aria-hidden className={`h-4 w-4 text-secundario transition-transform duration-(--t-cambio) ease-cayla ${abierto ? "rotate-90" : ""}`} />
        <span className={celda("izq", "whitespace-normal")}>
          <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-semibold text-tinta">
            {tituloDelGrupo(g)}
            {g.abierto && <Chip tono="ambar">Abierto</Chip>}
          </span>
          {quien && <span className="block text-sm text-secundario">{quien}</span>}
          {cuando && <span className="block text-sm text-secundario">{cuando}</span>}
        </span>
        <span className={celda("der", "font-medium tabular-nums text-tinta max-sm:max-w-24 whitespace-normal")}>
          {cifra}
          {nota && <span className="block text-detalle font-normal text-secundario">{nota}</span>}
        </span>
      </button>
      {abierto && (
        <div id={id} className="anim-revelar space-y-3 px-3 pt-3 pb-5 sm:px-5">
          {children}
        </div>
      )}
    </>
  );
}
