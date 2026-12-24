"use client";

import { Trash2 } from "lucide-react";
import type { CantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import type { ItemCarrito } from "@/components/PuntoDeVenta";
import { ElegirDueno } from "@/components/existencias/ElegirDueno";
import { PieDeGrupo } from "@/components/punto-de-venta/PieDeGrupo";
import { Aviso } from "@/components/ui/Aviso";
import { Chip } from "@/components/ui/Chip";
import { ImagenDePrenda } from "@/components/ui/ImagenDePrenda";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { SinFoto } from "@/components/ui/PrendaCelda";
import type { EmpresaElegible } from "@/lib/dueno-reglas";
import { prendaDicha } from "@/lib/lista-dicha";
import type { GrupoEnTicket } from "@/lib/ofertas-de-grupo";
import { filaDelTicket, type DetalleVariante } from "@/lib/ticket-linea-reglas";
import { textoDePrendaEnOtroTicket } from "@/lib/tickets-abiertos-reglas";

/** Una prenda del mostrador del celular (ADR-0773): foto grande, nombre, «Cereza, talla S», la cantidad y el precio. Lo que dice sale de la
 *  MISMA cuenta que la fila del ticket (`filaDelTicket`). Tocar el precio abre el descuento de esa prenda, y el «−» en 1 la quita (la
 *  pantalla ofrece «Deshacer»): por eso no hace falta una papelera. */
export function LineaDelMostrador({
  linea,
  detalle,
  grupo,
  tambienEn,
  duenos,
  duenoElegido,
  onDueno,
  bloqueado,
  escrita,
  soles,
  onQuitar,
  onCantidad,
  onDescuento,
}: {
  linea: ItemCarrito;
  detalle?: DetalleVariante;
  grupo?: GrupoEnTicket;
  tambienEn?: readonly string[];
  duenos: readonly EmpresaElegible[] | null;
  duenoElegido?: string;
  onDueno: (varianteId: string, empresaId: string) => void;
  bloqueado: boolean;
  escrita: CantidadEscrita;
  soles: (n: number) => string;
  onQuitar: (claveLinea: string) => void;
  onCantidad: (claveLinea: string, valor: number) => void;
  onDescuento: (claveLinea: string) => void;
}) {
  const f = filaDelTicket(linea, detalle);
  const nombre = linea.referencia;
  const mini = detalle?.miniatura;
  const sinFoto = <SinFoto tamano="h-full w-full" colorHex={mini?.colorHex} {...mini?.categoria} />;
  const cambiar = (n: number) => {
    escrita.olvidar();
    onCantidad(linea.claveLinea, n);
  };
  return (
    <article className="mv-fila">
      <span className="mv-foto">
        {mini?.fotoUrl ? <ImagenDePrenda src={mini.fotoUrl} alt="" fill sizes="88px" className="object-cover" fallback={sinFoto} /> : sinFoto}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1" title={f.titulo}>
            <h3 className="line-clamp-2 text-sm leading-snug font-semibold">{/* unificar-fijo: el nombre de la prenda en el ticket es un dato */}{nombre}</h3>
            <p className="mt-0.5 text-detalle leading-snug text-secundario">
              {f.sinRegistrar ? "Prenda sin registrar" : prendaDicha({ color: detalle?.color, talla: detalle?.talla }) || f.detalle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onDescuento(linea.claveLinea)}
            disabled={bloqueado}
            aria-label={`Descuento para ${nombre} (importe ${soles(f.importe)})`}
            className="area-dedo shrink-0 text-right leading-snug"
          >
            <span className="block text-sm font-semibold tabular-nums">{soles(f.importe)}</span>
            {f.importeLista !== null && <s className="block text-detalle tabular-nums text-tenue">{soles(f.importeLista)}</s>}
          </button>
        </div>
        {f.motivo && (
          <Chip tono="rojo" versalitas={false} className="mt-1.5 max-w-full overflow-hidden text-ellipsis">
            <b className="font-semibold tabular-nums">−{f.pct} %</b> {f.motivo}
          </Chip>
        )}
        <div className="mt-2 flex items-center gap-3">
          {f.conPaso ? (
            <PasoCantidad
              tono={escrita.invalida(linea.claveLinea) ? "error" : undefined}
              menos={
                linea.cantidad <= 1
                  ? { onClick: () => onQuitar(linea.claveLinea), etiqueta: `Quitar ${nombre}` }
                  : { onClick: () => cambiar(linea.cantidad - 1), etiqueta: `Una menos de ${nombre}` }
              }
              mas={{ onClick: () => cambiar(linea.cantidad + 1), deshabilitado: f.alTope, etiqueta: `Una más de ${nombre}` }}
              campo={{
                "aria-label": `Cantidad de ${nombre}`,
                ...escrita.campo(linea.claveLinea, String(linea.cantidad), (v) => onCantidad(linea.claveLinea, Number(v)), Math.max(1, linea.stockAqui)),
              }}
            />
          ) : (
            <button type="button" onClick={() => onQuitar(linea.claveLinea)} aria-label={`Quitar ${nombre}`} className="mv-chip">
              <Trash2 className="h-4 w-4" aria-hidden />
              Quitar
            </button>
          )}
          {/* El stock solo se dice cuando importa: quedan pocas o ya no alcanza. */}
          {f.stock && f.stock.tono !== "verde" && (
            <span className={`text-detalle ${f.stock.tono === "excedido" ? "text-rojo-profundo" : "text-ambar-profundo"}`}>
              {f.stock.cantidad <= 0 ? "No queda en el piso" : f.stock.cantidad === 1 ? "Queda 1" : `Quedan ${f.stock.cantidad}`}
            </span>
          )}
        </div>
        {duenos && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-detalle text-secundario">
            <span>¿De quién sale?</span>
            <ElegirDueno empresas={duenos} duenoId={duenoElegido ?? ""} onElegir={(id) => onDueno(linea.varianteId, id)} deshabilitado={bloqueado} chico guia="vender.dueno" />
          </div>
        )}
        {grupo && (
          <div className="mt-1.5 text-detalle leading-snug text-secundario">
            <PieDeGrupo g={grupo} />
          </div>
        )}
        {tambienEn && tambienEn.length > 0 && (
          <Aviso tono="atencion" chico className="mt-1.5">
            {textoDePrendaEnOtroTicket(tambienEn, linea.stockAqui)}
          </Aviso>
        )}
      </div>
    </article>
  );
}
