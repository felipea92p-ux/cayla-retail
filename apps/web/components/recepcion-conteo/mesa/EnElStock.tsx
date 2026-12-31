"use client";

import type { ReactNode } from "react";
import { Check, MessageSquarePlus } from "lucide-react";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { useFotosDeEstampados } from "@/components/recepcion-envio/useFotosDeEstampados";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { Boton, BotonEnlace } from "@/components/ui/campos";
import { Chip } from "@/components/ui/Chip";
import { Volver } from "@/components/ui/Volver";
import type { ColorAlta } from "@/lib/alta-producto";
import { hoyLima } from "@/lib/fechas-lima";
import { cuandoEntro } from "@/lib/recepcion-lista-reglas";
import { primerNombre } from "@/lib/recepcion-conteo-reglas";
import { esDensa } from "@/lib/recepcion-mesa-reglas";
import { buenasDe, conMiles, textoDanadasAparte } from "@/lib/recepcion-modelos-reglas";
import type { SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import type { EnElStockDeLaMesa } from "./ListaDeLaMesa";
import { Tela, type CategoriaDeLaTela } from "./Tela";

// Una prenda que ya entró al stock (ADR-0781, `vVer` de la maqueta): el mismo tablero con el que se contó, de solo lectura, y lo que se puede hacer con ella:
// imprimir sus etiquetas o corregirla. Lo que salió antes de cerrar se corrige aquí mientras siga en el almacén; lo demás, en Existencias.

const llano = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("es");

export function EnElStock({
  y,
  foto,
  categoria,
  coloresCatalogo,
  notas,
  veExistencias,
  onNota,
  onCorregir,
  onEtiquetas,
  onVolver,
}: {
  y: Omit<EnElStockDeLaMesa, "parada">;
  foto: string | null;
  categoria: CategoriaDeLaTela;
  coloresCatalogo: readonly ColorAlta[];
  /** Lo que ya se anotó de ella al recibirla. */
  notas: ReactNode;
  veExistencias: boolean;
  onNota?: () => void;
  /** Sin ella el envío ya se cerró: lo que entró se corrige en Existencias. */
  onCorregir?: (s: SalidaDelEnvio) => void;
  /** «Elegir etiquetas»: de cuáles tallas y cuántas. */
  onEtiquetas?: () => void;
  /** De vuelta al resumen del envío cerrado. */
  onVolver?: () => void;
}) {
  // El recibido dice el color por su nombre: se busca en el catálogo para tener su foto y su tono.
  const colorDe = (nombre: string | null) => (nombre ? (coloresCatalogo.find((c) => llano(c.nombre) === llano(nombre)) ?? null) : null);
  const colores = y.colores.map((c) => ({ ...c, catalogo: colorDe(c.color) }));
  const fotos = useFotosDeEstampados(y.productoId ?? "", colores.flatMap((c) => (c.catalogo ? [c.catalogo.codigo] : [])));
  const n = y.tallas.length;
  return (
    <div className="rm-prenda rl-ver" data-densa={esDensa(n) || undefined}>
      <header className="rm-tit">
        {onVolver && <Volver onClick={onVolver} a="Volver al resumen del envío" />}
        <span className="rm-mini">
          <Tela foto={foto} categoria={categoria} ancho={60} />
        </span>
        <div className="rm-quees">
          <h2 title={y.prenda}>{y.prenda}</h2>
          <p className="rm-ligas">{y.marca && <span>{y.marca}</span>}</p>
        </div>
        {/* A la altura del nombre (Felipe 2026-12-30): a la derecha sobraba lugar y el tablero sube. */}
        <div className="rm-total">
          <strong>{conMiles(buenasDe(y))}</strong>
          <p>{buenasDe(y) === 1 ? "prenda" : "prendas"}</p>
          <Chip tono="verde" versalitas={false}>
            <Check aria-hidden className="h-3 w-3" />
            En el stock
          </Chip>
          {y.danadas > 0 && (
            <Chip tono="rojo" versalitas={false} title="Están en cuarentena, no a la venta">
              {textoDanadasAparte(y.danadas)}
            </Chip>
          )}
          {y.salida?.creadoEn && (
            <span className="rl-cuando">
              {cuandoEntro(y.salida.creadoEn, hoyLima())}
              {y.salida.quien ? `, ${primerNombre(y.salida.quien)}` : ""}
            </span>
          )}
        </div>
        {onNota && (
          <div className="rm-acc">
            <Boton type="button" peso="discreto" aria-label={`Anotar algo de ${y.prenda}`} onClick={onNota}>
              <span className="inline-flex items-center gap-2">
                <MessageSquarePlus aria-hidden className="h-4 w-4 shrink-0" />
                <span className="rm-acc-texto">Nota</span>
              </span>
            </Boton>
          </div>
        )}
      </header>
      <div className="rm-cuerpo scroll-cayla">
        <div className="rm-cuantas">
          <div className="rm-foto">
            {foto ? (
              <FotoQueSeAgranda src={foto} nombre={y.prenda} className="rm-foto-boton">
                <Tela foto={foto} categoria={categoria} ancho={270} />
              </FotoQueSeAgranda>
            ) : (
              <Tela foto={null} categoria={categoria} ancho={270} />
            )}
          </div>
          <div>
            <div
              className="rm-tablero"
              role="table"
              aria-label={`Tallas y colores de ${y.prenda} que ya entraron`}
              style={{ "--rm-n": n, "--rm-col": Math.min(Math.max(n, 1), 4) } as React.CSSProperties}
            >
              <div role="row" className="rm-fila rl-cabeza">
                <span
                  role="columnheader" // unificar-fijo: el tablero de tallas de la mesa (maqueta aprobada, ADR-0781), el mismo donde se cuenta, aquí solo para leer
                  className="rm-esquina rm-th"
                >
                  <span className="sr-only">Color</span>
                </span>
                {[...y.tallas.map((t) => t ?? "Única"), "Total"].map((t, i) => (
                  <span
                    key={t}
                    role="columnheader" // unificar-fijo: el mismo tablero de arriba
                    className={i < y.tallas.length ? "rm-th" : "rm-th rm-th-total"}
                  >
                    {t}
                  </span>
                ))}
              </div>
              {colores.map((c) => (
                <div key={c.color ?? ""} role="row" className="rm-fila">
                  <div role="rowheader" className="rm-rh">
                    <Tela foto={(c.catalogo && fotos.get(c.catalogo.codigo)) ?? null} categoria={categoria} colorHex={c.catalogo?.hex ?? null} ancho={42} />
                    <b>{c.color ?? "Sin color"}</b>
                  </div>
                  {c.porTalla.map((cuantas, i) => (
                    <div key={y.tallas[i] ?? ""} role="cell" className="rl-leer" data-cero={cuantas === 0 ? "" : undefined}>
                      <span aria-hidden className="rm-tl">
                        {y.tallas[i] ?? "Única"}
                      </span>
                      {cuantas > 0 ? conMiles(cuantas) : <span aria-label="Ninguna">—</span>}
                    </div>
                  ))}
                  <span role="cell" className="rm-ft">
                    {conMiles(c.total)}
                  </span>
                </div>
              ))}
            </div>
            {notas}
          </div>
        </div>
      </div>
      <footer className="rl-ver-pie">
        {y.etiquetas && (
          <BotonImprimir href={y.etiquetas} guia="recepcion.etiquetas-de-lo-que-entro">
            Imprimir {conMiles(y.lineas.reduce((a, l) => a + l.cantidad, 0))}
          </BotonImprimir>
        )}
        {onEtiquetas && (
          <Boton type="button" peso="discreto" onClick={onEtiquetas}>
            <span className="sm:hidden">Etiquetas</span>
            <span className="max-sm:hidden">Elegir etiquetas</span>
          </Boton>
        )}
        {y.salida && onCorregir ? (
          <Boton type="button" peso="fantasma" className="rl-corregir" data-guia="recepcion.corregir-lo-que-entro" onClick={() => onCorregir(y.salida as SalidaDelEnvio)}>
            Corregir
          </Boton>
        ) : veExistencias ? (
          <BotonEnlace href={`/inventario?q=${encodeURIComponent(y.prenda)}`} peso="fantasma" className="rl-corregir">
            Ajustar stock
          </BotonEnlace>
        ) : null}
      </footer>
    </div>
  );
}
