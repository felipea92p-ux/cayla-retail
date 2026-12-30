import { useState } from "react";
import { validarPrecioEnRecepcion } from "@/lib/recepcion-conteo-acciones";
import {
  ALCANCE_DE_FABRICA,
  hoyDelPrecio,
  precioComoTexto,
  type CambioDePrecio,
  type PrecioDeHoy,
  type PrecioEditado,
  type RangoDePrecio,
} from "@/lib/recepcion-conteo-reglas";
import { conPreciosGuardados } from "@/lib/recepcion-distinto-reglas";
import type { Firma } from "@/lib/responsable-reglas";

/**
 * El precio de venta de cada prenda ya identificada (por producto): su precio de hoy, lo escrito, dónde vale y por qué la base no lo aceptaría. Lo
 * comparten el cierre (las prendas separadas al contar) y «Hacer ahora» (las que se identifican después, en «Para después»); cada pantalla aplica
 * los cambios en su momento, después de validarlos y confirmarlos (`validar`, `ConfirmarPrecios`).
 */
export function usePreciosDeVenta() {
  const [ventas, setVentas] = useState<Record<string, PrecioEditado>>({});

  /**
   * El precio de hoy ya se leyó (el general y el de esta sede): se guarda para decirlo al lado. La caja queda vacía (Felipe 2026-12-29: «ingresado
   * manualmente siempre, pero que muestre los últimos»), salvo que el precio se haya escrito para esta misma mercadería (`yaEscrito`, ver
   * `precioYaEscritoAqui`): entonces llega puesto, como si se hubiera tocado «Queda igual».
   */
  const ponerActual = (productoId: string, general: RangoDePrecio | null, enSede: RangoDePrecio | null | undefined, yaEscrito = false, porVariante?: Record<string, PrecioDeHoy>) =>
    setVentas((v) => {
      const hay = v[productoId];
      if (hay && hay.actual !== undefined) return v;
      const base: PrecioEditado = { actual: general, actualSede: enSede, valor: hay?.valor ?? "", alcance: hay?.alcance ?? ALCANCE_DE_FABRICA, porVariante };
      return { ...v, [productoId]: yaEscrito && !base.valor ? conElDeHoy(base) : base };
    });

  /** «Queda igual»: el precio de hoy, dicho por quien recibe. */
  const dejarIgual = (productoId: string) => setVentas((v) => (v[productoId] ? { ...v, [productoId]: conElDeHoy(v[productoId]) } : v));

  /**
   * Lo escrito o el alcance cambió: el motivo de un rechazo anterior ya no vale. Escribir quita «Queda igual»; cambiar de alcance lo conserva, con el
   * precio de hoy del alcance nuevo (el de la sede puede ser otro que el general).
   */
  const cambiarVenta = (productoId: string, cambio: Partial<Pick<PrecioEditado, "valor" | "alcance">>) =>
    setVentas((v) => {
      const e: PrecioEditado = v[productoId] ?? { actual: undefined, valor: "", alcance: ALCANCE_DE_FABRICA };
      const n: PrecioEditado = { ...e, ...cambio, igual: cambio.valor === undefined && e.igual, rechazo: null };
      return { ...v, [productoId]: n.igual ? conElDeHoy(n) : n };
    });

  /** La base no guardaría este precio: el motivo sale junto al campo. */
  const rechazar = (productoId: string, texto: string) =>
    setVentas((v) => (v[productoId] ? { ...v, [productoId]: { ...v[productoId], rechazo: texto } } : v));

  /**
   * El cambio ya quedó aplicado en la base: lo escrito pasa a ser el precio de hoy y deja de ser un cambio (un reintento no lo manda otra vez). `despues`: el
   * de toda la prenda o, al llevarla al stock, el de cada combinación que salió.
   */
  const aplicado = (productoId: string, despues: number | Readonly<Record<string, number>>, alcance: "todas" | "sede") =>
    setVentas((v) => {
      const e = v[productoId];
      if (typeof despues !== "number") return e ? { ...v, [productoId]: conPreciosGuardados(e, despues, alcance) } : v;
      const hoy: RangoDePrecio = { desde: despues, hasta: despues };
      return { ...v, [productoId]: { ...e, ...(alcance === "sede" ? { actualSede: hoy } : { actual: hoy }), rechazo: null } as PrecioEditado };
    });

  /**
   * Antes de pedir la confirmación: la base dice si cada precio se podría guardar y, si no, por qué (la misma regla de siempre, sin guardar nada). Los
   * que no valen quedan marcados junto a su campo; devuelve cuáles, con su motivo. Si no se pudo preguntar, no frena: la base decide al guardar.
   */
  const validar = async (despachoId: string, cambios: readonly (CambioDePrecio & { productoId: string })[], firma: Firma | null) => {
    const rechazos: { productoId: string; nombre: string; texto: string }[] = [];
    for (const c of cambios) {
      const r = await validarPrecioEnRecepcion({ p_despacho_id: despachoId, p_producto_id: c.productoId, p_precio: c.despues, p_alcance: c.alcance ?? ALCANCE_DE_FABRICA }, firma);
      if (r.estado !== "rechazado") continue;
      rechazar(c.productoId, r.texto);
      rechazos.push({ productoId: c.productoId, nombre: c.nombre, texto: r.texto });
    }
    return rechazos;
  };

  return { ventas, ponerActual, dejarIgual, cambiarVenta, rechazar, aplicado, validar };
}

/** El precio de hoy puesto en la caja. Con tallas que valen distinto la caja queda vacía: no hay un solo número que escribir, y ninguna cambia. */
function conElDeHoy(e: PrecioEditado): PrecioEditado {
  const hoy = hoyDelPrecio(e);
  return { ...e, valor: precioComoTexto(hoy), igual: !!hoy, rechazo: null };
}
