"use client";

import type { FilaPorRegularizar } from "@/lib/por-regularizar";
import { estaVencida } from "@/lib/por-regularizar-reglas";
import { diaYHoraLima } from "@/lib/fechas-lima";
import { Chip } from "@/components/ui/Chip";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { LineaCorregida } from "./LineaCorregida";
import { MosaicoDeVenta, soles } from "./piezas";

/**
 * La venta de turno de «Una a la vez» (Felipe 2026-11-30, maqueta `docs/maquetas/ventas-sin-registrar-2026-11/?v=a`; ficha
 * `docs/milimetro/ventas-sin-registrar-una-a-la-vez.md`): lo que se vendió, en grande, para compararlo con las prendas de la derecha.
 * Lo que anotó caja es lo que manda la comparación: categoría, talla y color, el precio cobrado, quién y cuándo, y por qué la anotó a mano.
 * Si caja anotó mal, «Corregir lo anotado» (ADR-0369) abre su hoja antes de elegir la prenda.
 */
/** «Micaela, el 29/11 a las 09:42» (con «en Tienda TRU» si se ven varias tiendas); sin quién, «El 29/11 a las 09:42». */
function quienYCuando(quien: string, dia: string, hora: string, sede: string | null): string {
  const nombre = quien.trim() && quien.trim() !== "—" ? quien.trim() : null;
  const cuando = `${nombre ? "el" : "El"} ${dia} a las ${hora}${sede ? ` en ${sede}` : ""}`;
  return nombre ? `${nombre}, ${cuando}` : cuando;
}

export function VentaDeTurno({
  venta,
  ahora,
  variasSedes,
  bloqueado,
  compacta = false,
  onCorregir,
}: {
  venta: FilaPorRegularizar;
  ahora: Date;
  variasSedes: boolean;
  bloqueado: boolean;
  /** Ya hay una prenda elegida: la venta se achica (miniatura al lado del nombre) para que «¿Cómo estaba?» y «Regularizar» quepan a la vista
   *  debajo (Felipe 2026-11-30: «la pieza de abajo se pierde»). Lo que dice no cambia. */
  compacta?: boolean;
  onCorregir: () => void;
}) {
  const { dia, hora } = diaYHoraLima(venta.vendidoEn);
  // «Vencida» es de lo que sigue pendiente; lo ya resuelto no vence. Y lo anotado solo se corrige donde la base lo deja: pendiente o
  // cerrada sin prenda (ADR-0369; una regularizada ya dice qué prenda era).
  const vencida = venta.estado === "pendiente" && estaVencida(venta.vendidoEn, ahora);
  const corregible = venta.estado === "pendiente" || venta.estado === "cerrada_sin_prenda";
  return (
    <section className="vsr-vt vd-placa" data-compacta={compacta ? "" : undefined} data-guia="regularizar.venta" aria-label="La venta de turno">
      <div className="vsr-vt-cab">
        <span className="vsr-vt-rot">Se vendió</span>
        {vencida && (
          <Chip tono="rojo" vivo>
            Vencida
          </Chip>
        )}
      </div>
      <span className="vsr-vt-foto">
        <MosaicoDeVenta venta={venta} />
      </span>
      <h3 className="vsr-vt-cat">{venta.categoria || venta.descripcion}</h3>
      <div className="vsr-vt-datos">
        <Pares>
          {venta.talla && (
            <ParDato rotulo="Talla" grande>
              {venta.talla}
            </ParDato>
          )}
          {venta.color && (
            <ParDato rotulo="Color" grande>
              {venta.color}
            </ParDato>
          )}
        </Pares>
      </div>
      <p className="vsr-vt-precio">
        {soles(venta.precioCobrado)}
        <small>cobrado</small>
      </p>
      <p className="vsr-vt-quien">{quienYCuando(venta.vendidoPor, dia, hora, variasSedes ? venta.sede : null)}</p>
      {/* Por qué la anotó a mano (20261106233000): las de antes no lo tienen y no dicen nada. */}
      {venta.motivo && <p className="vsr-vt-quien" data-motivo-sin-registrar>Por qué a mano: {venta.motivo}</p>}
      <LineaCorregida fila={venta} />
      {corregible && (
        <button type="button" onClick={onCorregir} disabled={bloqueado} className="btn-cayla btn-enlace self-start text-detalle">
          Corregir lo anotado
        </button>
      )}
    </section>
  );
}
