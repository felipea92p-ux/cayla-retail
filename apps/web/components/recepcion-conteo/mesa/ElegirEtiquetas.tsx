"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { Aviso } from "@/components/ui/Aviso";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { Buscador } from "@/components/ui/Buscador";
import { Boton } from "@/components/ui/campos";
import { Casilla } from "@/components/ui/Casilla";
import { Modal } from "@/components/ui/Modal";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { buscarEnElCerrado, combinacionDicha, etiquetasDe, ponerEtiquetas, urlDeLasEtiquetas, type EtiquetasElegidas } from "@/lib/recepcion-cerrado-reglas";
import type { CombinacionQueEntro, PrendaQueEntro } from "@/lib/recepcion-conteo-reglas";
import { conBuscador } from "@/lib/recepcion-lista-reglas";
import { conMiles } from "@/lib/recepcion-modelos-reglas";
import { Filas } from "./PartesDeLaLista";
import { Tela, type CategoriaDeLaTela } from "./Tela";

export type PrendaParaEtiquetar = PrendaQueEntro & { productoId: string | null; categoria: CategoriaDeLaTela };

const CUANTAS_ETIQUETAS = reglaDeEntero();
const entraron = (n: number) => (n === 1 ? "Entró 1" : `Entraron ${conMiles(n)}`);

/**
 * «Elegir etiquetas» (ADR-0781): de qué prendas, tallas y colores, y cuántas. Arranca con todas: una por prenda que entró. Con una sola prenda se ven de una vez
 * sus tallas; con varias, cada una se abre.
 */
export function ElegirEtiquetas({ envioId, de, prendas, fotos, onCerrar }: { envioId: string; /** «Envío del 10 de noviembre» o el nombre de la prenda. */ de: string; prendas: readonly PrendaParaEtiquetar[]; fotos: ReadonlyMap<string, string | null>; onCerrar: () => void }) {
  const [elegidas, setElegidas] = useState<EtiquetasElegidas>({});
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const [texto, setTexto] = useState("");
  const escrita = useCantidadEscrita(CUANTAS_ETIQUETAS);
  const ir = urlDeLasEtiquetas(envioId, prendas, elegidas);
  const n = ir?.etiquetas ?? 0;
  const hay = prendas.reduce((a, p) => a + p.cantidad, 0);
  const poner = (c: CombinacionQueEntro, cuantas: number) => setElegidas((e) => ({ ...e, [c.varianteId]: Math.min(c.cantidad, Math.max(0, cuantas)) }));
  const todas = (si: boolean) => setElegidas((e) => prendas.reduce((a, p) => ponerEtiquetas(a, p, si), e));

  const paso = (c: CombinacionQueEntro, nombre: string) => {
    const va = etiquetasDe({ combinaciones: [c] }, elegidas);
    const pasar = (cuantas: number) => {
      escrita.olvidar();
      poner(c, cuantas);
    };
    return (
      <PasoCantidad
        tono={escrita.invalida(c.varianteId) ? "error" : undefined}
        menos={{ onClick: () => pasar(va - 1), deshabilitado: va === 0, etiqueta: `Una menos de ${nombre}` }}
        mas={{ onClick: () => pasar(va + 1), deshabilitado: va === c.cantidad, etiqueta: `Una más de ${nombre}` }}
        campo={{ "aria-label": `Etiquetas de ${nombre}`, ...escrita.campo(c.varianteId, String(va), (t) => poner(c, Number(t)), c.cantidad) }}
      />
    );
  };
  const combinaciones = (p: PrendaParaEtiquetar) => (
    <Filas
      filas={p.combinaciones}
      fila={(c) => {
        const cual = combinacionDicha(c);
        const va = etiquetasDe({ combinaciones: [c] }, elegidas);
        return (
          <li key={c.varianteId} className="rz-reng rz-reng-talla">
            <label className="rz-marca">
              <Casilla marcada={va > 0} aMedias={va > 0 && va < c.cantidad} etiqueta={`Imprimir ${p.nombre}, ${cual}`} onCambio={() => poner(c, va > 0 ? 0 : c.cantidad)} />
              <span className="rz-que">
                {cual}
                <small>{entraron(c.cantidad)}</small>
              </span>
            </label>
            {paso(c, `${p.nombre}, ${cual}`)}
          </li>
        );
      }}
    />
  );
  const una = prendas.length === 1 && prendas[0].combinaciones.length > 1 ? prendas[0] : null;
  const vistas = buscarEnElCerrado(prendas.map((p) => ({ ...p, clave: p.nombre, marca: null, categoria: p.categoria && { id: "", ...p.categoria } })), texto);

  return (
    <Modal titulo="Elegir etiquetas" subtitulo={de} tamano="ancha" onClose={onCerrar} focoEnLaHoja>
      {(cerrar) => (
        <div className="rz-etiquetas" data-guia="recepcion.elegir-etiquetas">
          {!una && prendas.length > 1 && (
            <div className="rz-etq-arriba">
              <label className="rz-marca">
                <Casilla marcada={n > 0} aMedias={n > 0 && n < hay} etiqueta="Imprimir todas" onCambio={() => todas(n === 0)} />
                <span>{n === 0 ? "Marcar todas" : "Desmarcar todas"}</span>
              </label>
              {conBuscador(prendas.length) && (
                <Buscador
                  valor={texto}
                  onCambio={setTexto}
                  etiqueta="Buscar una prenda por nombre o categoría"
                  placeholder="Buscar" // sugerir-fijo: dice qué hace la caja, no depende de nada elegido antes
                />
              )}
            </div>
          )}
          {una ? (
            combinaciones(una)
          ) : (
            <Filas
              filas={vistas}
              fila={(v) => {
                const p = prendas.find((x) => x.nombre === v.nombre) as PrendaParaEtiquetar;
                const va = etiquetasDe(p, elegidas);
                const sola = p.combinaciones.length === 1 ? p.combinaciones[0] : null;
                const abierta = abiertas.has(p.nombre);
                return (
                  <li key={p.nombre}>
                    <div className="rz-reng">
                      <label className="rz-marca">
                        <Casilla marcada={va > 0} aMedias={va > 0 && va < p.cantidad} etiqueta={`Imprimir las de ${p.nombre}`} onCambio={() => setElegidas((e) => ponerEtiquetas(e, p, va === 0))} />
                        <Tela foto={p.productoId ? (fotos.get(p.productoId) ?? null) : null} categoria={p.categoria} ancho={36} />
                        <span className="rz-que">
                          {p.nombre}
                          <small>{entraron(p.cantidad)}</small>
                        </span>
                      </label>
                      {sola ? (
                        paso(sola, p.nombre)
                      ) : (
                        <button
                          type="button"
                          className="rz-tallas"
                          aria-expanded={abierta}
                          aria-label={`Elegir tallas de ${p.nombre}. Van ${conMiles(va)} de ${conMiles(p.cantidad)}`}
                          onClick={() =>
                            setAbiertas((a) => {
                              const s = new Set(a);
                              if (!s.delete(p.nombre)) s.add(p.nombre);
                              return s;
                            })
                          }
                        >
                          <b>{conMiles(va)}</b>
                          <ChevronDown aria-hidden className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    {abierta && !sola && <div className="rz-sus-tallas">{combinaciones(p)}</div>}
                  </li>
                );
              }}
            />
          )}
          {vistas.length === 0 && <p className="rl-vacio">Ninguna prenda así</p>}
          {escrita.problema && (
            <Aviso tono="error" chico>
              {escrita.problema}
            </Aviso>
          )}
          <div className="pie-acciones pie-hoja-fijo pt-1">
            <Boton type="button" peso="fantasma" onClick={cerrar}>
              Cancelar
            </Boton>
            {ir ? (
              <BotonImprimir peso="primario" href={ir.href}>
                {`Imprimir ${conMiles(n)} ${n === 1 ? "etiqueta" : "etiquetas"}`}
              </BotonImprimir>
            ) : (
              <Boton type="button" peso="primario" disabled>
                Elige alguna
              </Boton>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
