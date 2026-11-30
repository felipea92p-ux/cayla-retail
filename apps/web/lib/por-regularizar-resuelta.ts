// Lo que dice «Una a la vez» de una venta sin registrar que ya no está pendiente (Felipe 2026-11-30: «los filtros siguen mostrando la
// interfaz anterior»; ficha `docs/milimetro/ventas-sin-registrar-una-a-la-vez.md`, «Ampliación»). Lógica pura: `ResumenResuelta` solo
// la dibuja. Rutas relativas: vitest no resuelve `@/`.
//
// CONTRATO
//   PROMETE: cada dato en su pieza (nunca «·», ADR-0716) y nunca «null» a la vista; el veredicto de una regularizada se mide contra el
//            precio OFICIAL que guardó la base al regularizar, no contra el de hoy (el precio pudo cambiar después).
//   ASUME:   que `prenda` es la prenda real del catálogo de la pantalla, o `null` si ya no está (desactivada).
//   NO HACE: no lee la base ni decide nada: dice lo que pasó.
import { motivoLegible } from "./cola-arranque-reglas";
import { diaYHoraLima } from "./fechas-lima";
import { calceDe, FORMAS, rotuloDeDiferencia, veredictoDe, type PrendaParaRegularizar } from "./por-regularizar-mesa";
import type { FilaPorRegularizar } from "./por-regularizar";

export type ResumenDeResuelta =
  | {
      estado: "regularizada";
      nombre: string;
      /** Si calza con lo que anotó caja; `null` si la prenda ya no está en el catálogo (no hay con qué compararla). */
      veredicto: { texto: string; tono: "ok" | "casi" | "otra" } | null;
      talla: string | null;
      color: string | null;
      precioOficial: number | null;
      cobrado: number;
      /** «Mismo precio», «−S/ 10.00», «+S/ 4.00». */
      diferencia: string;
      diferenciaTono: "verde" | "ambar";
      /** «Perdió la etiqueta» o «Llegó nueva». */
      comoEstaba: string | null;
      /** «Regularizó Micaela, el 29/11 a las 10:12». */
      quien: string | null;
    }
  | { estado: "cerrada"; motivo: string; cuando: string | null }
  | { estado: "anulada" };

/** «Regularizó Micaela, el 29/11 a las 10:12»; sin nombre, «Se regularizó el 29/11 a las 10:12». */
export function quienRegularizo(por: string, en: string): string {
  const { dia, hora } = diaYHoraLima(en);
  return por.trim() && por.trim() !== "—" ? `Regularizó ${por.trim()}, el ${dia} a las ${hora}` : `Se regularizó el ${dia} a las ${hora}`;
}

export function resumenDeResuelta(fila: FilaPorRegularizar, prenda: PrendaParaRegularizar | null): ResumenDeResuelta {
  if (fila.estado === "cerrada_sin_prenda") {
    const c = fila.cierre ? diaYHoraLima(fila.cierre.cerradoEn) : null;
    return { estado: "cerrada", motivo: motivoLegible(fila.cierre?.motivo), cuando: c ? `${c.dia} a las ${c.hora}` : null };
  }
  if (fila.estado !== "regularizada") return { estado: "anulada" };
  const r = fila.regularizacion;
  const diferencia = fila.diferencia ?? 0;
  const v = prenda && r ? veredictoDe(calceDe(fila, { categoria: prenda.categoria, talla: prenda.talla, color: prenda.color, precio: r.precioOficial })) : null;
  return {
    estado: "regularizada",
    nombre: prenda?.nombre || fila.prendaReal || "Prenda sin nombre",
    veredicto: v ? { texto: v.texto, tono: v.tono } : null,
    talla: prenda?.talla || null,
    color: prenda?.color || null,
    precioOficial: r?.precioOficial ?? null,
    cobrado: fila.precioCobrado,
    diferencia: rotuloDeDiferencia(diferencia),
    diferenciaTono: diferencia === 0 ? "verde" : "ambar",
    comoEstaba: fila.forma ? FORMAS[fila.forma].titulo : null,
    quien: r ? quienRegularizo(r.por, r.en) : null,
  };
}
