// La guía de foco de las hojas de Tienda web ▸ Pedidos (ADR-0284, ADR-0408 act. 8 y 9). No agrega reglas: cada «falta» es exactamente
// lo que `confirmar_pedido_web`, `no_confirmar_pedido_web`, `anular_pedido_web`, `reservar_linea_pedido_web`, `enviar_pedido_web_desde`,
// `registrar_pago_pedido_web`, `anular_pago_pedido_web`, `anular_pedido_web_pagado`, `aplazar_pedido_web` y `reabrir_pedido_web` rechazarían (o lo que apaga el botón), y la prueba lo
// compara contra `problemaParaConfirmar`, `faltaDeLlegada`, `problemaDelPago`, `problemaParaAnular` y `problemaParaAnularPagado`.

import type { CampoDeGuia } from "./guia-campos";
import {
  faltaDeDecision,
  faltaDeLlegada,
  problemaDelCodigo,
  type CaminoBoleta,
  type DecisionLinea,
  type LineaDetalle,
  type MotivoAnularPagado,
} from "./pedidos-web-reglas";
import { problemaParaAnularPagado } from "./pedidos-web-anular-reglas";
import {
  esDigital,
  problemaDeCaja,
  problemaDeOperacion,
  problemaDelMedio,
  problemaDelMonto,
  problemaParaAnular,
  type CampoDelPago,
  type FormPago,
  type MotivoAnularPago,
} from "./pedidos-web-cobro-reglas";

type Responsable = { responsableListo: boolean; responsableMotivo: string | null };

const responsable = (h: Responsable): CampoDeGuia => ({
  id: "responsable",
  nombre: "Quién lo hace",
  requerido: true,
  hecho: h.responsableListo,
  pendiente: h.responsableMotivo ?? "Elige quién lo hace.",
});

/** El id de la guía para una prenda del pedido (su `data-campo`). */
export const campoDeLinea = (lineaId: string) => `linea-${lineaId}`;

/** Confirmar: una decisión por prenda (de dónde sale, por conseguir con su fecha, o quitarla) y quién confirma. Si se quitan TODAS,
 *  no se confirma: se cierra con «No se puede confirmar» (la base lo rechaza con `pedido_web_sin_prendas`). */
export function camposConfirmar(
  h: {
    lineas: readonly Pick<LineaDetalle, "lineaId" | "referencia" | "talla">[];
    decisiones: Readonly<Record<string, DecisionLinea | null>>;
    hoy: string;
  } & Responsable,
): CampoDeGuia[] {
  const todasQuitadas = h.lineas.length > 0 && h.lineas.every((l) => h.decisiones[l.lineaId]?.tipo === "quitar");
  return [
    ...h.lineas.map((l): CampoDeGuia => {
      const falta = faltaDeDecision(h.decisiones[l.lineaId], h.hoy);
      return {
        id: campoDeLinea(l.lineaId),
        nombre: [l.referencia, l.talla].filter(Boolean).join(" · "),
        requerido: true,
        hecho: falta === null && !todasQuitadas,
        pendiente: falta ?? (todasQuitadas ? "Deja al menos una prenda, o ciérralo con «No se puede confirmar»." : ""),
      };
    }),
    responsable(h),
  ];
}

/** No confirmar o anular: el motivo (uno de los de la base) y quién lo hace. */
export function camposMotivo(h: { motivo: string | null } & Responsable): CampoDeGuia[] {
  return [{ id: "motivo", nombre: "Por qué", requerido: true, hecho: h.motivo !== null, pendiente: "Elige por qué." }, responsable(h)];
}

/** Dar más tiempo (ADR-0724): cuánto (una de las opciones, todas dentro de lo que acepta `aplazar_pedido_web`) y quién lo hace. */
export function camposMasTiempo(h: { horas: number | null } & Responsable): CampoDeGuia[] {
  return [{ id: "tiempo", nombre: "Cuánto tiempo más", requerido: true, hecho: h.horas !== null, pendiente: "Elige cuánto tiempo más." }, responsable(h)];
}

/** Volver a abrir un vencido (ADR-0724): solo quién lo hace (el plazo nuevo es el de Configuración, desde ahora). */
export function camposReabrir(h: Responsable): CampoDeGuia[] {
  return [responsable(h)];
}

/** Reservar una prenda que estaba por conseguir y ya llegó: solo quién lo hace (de dónde sale viene elegido, el almacén primero). */
export function camposReservar(h: Responsable): CampoDeGuia[] {
  return [responsable(h)];
}

/** Enviar a la tienda del pedido: cuándo llega (de hoy a 60 días) y quién lo envía. */
export function camposEnviar(h: { llega: string; hoy: string } & Responsable): CampoDeGuia[] {
  const falta = faltaDeLlegada(h.llega, h.hoy);
  return [{ id: "llega", nombre: "Cuándo llega", requerido: true, hecho: falta === null, pendiente: falta ?? "" }, responsable(h)];
}

/** Registrar un pago: cuánto, cómo pagó, su n.º de operación (solo si es digital: el efectivo no lo lleva y la guía no lo pide) y quién
 *  lo registra. El efectivo sin caja abierta deja el medio «por hacer»: la base no lo cobraría. `rechazo`: lo que la base acaba de
 *  rechazar de un campo (el n.º que ya se usó en otro pedido): ese campo vuelve a faltar, con la frase de la base, hasta que se cambie. */
export function camposPago(
  h: { form: FormPago; falta: number; cajaAbierta: boolean | null; tienda: string; rechazo?: { campo: CampoDelPago; detalle: string } | null } & Responsable,
): CampoDeGuia[] {
  const rechazado = (campo: CampoDelPago) => (h.rechazo?.campo === campo ? h.rechazo.detalle : null);
  const monto = rechazado("monto") ?? problemaDelMonto(h.form.monto, h.falta);
  const medio = rechazado("medio") ?? problemaDelMedio(h.form.medio, h.cajaAbierta, h.tienda);
  const campos: CampoDeGuia[] = [
    { id: "monto", nombre: "Monto", requerido: true, hecho: monto === null, pendiente: monto ?? "" },
    { id: "medio", nombre: "Cómo pagó", requerido: true, hecho: medio === null, pendiente: medio ?? "" },
  ];
  if (esDigital(h.form.medio)) {
    const operacion = rechazado("operacion") ?? problemaDeOperacion(h.form.medio, h.form.operacion);
    campos.push({ id: "operacion", nombre: "N.º de operación", requerido: true, hecho: operacion === null, pendiente: operacion ?? "" });
  }
  // Actividad 10: el pago que completa el total hace nacer la boleta, que va en la caja del día. Sin caja abierta, falta eso.
  const caja = problemaDeCaja(h.form, h.falta, h.cajaAbierta, h.tienda);
  if (caja) campos.push({ id: "caja", nombre: "Caja abierta", requerido: true, hecho: false, pendiente: caja });
  return [...campos, responsable(h)];
}

/** Entregar (actividad 10): el código que el cliente muestra (4 cifras; si es EL de su pedido lo dice la base) y quién entrega.
 *  `rechazo`: lo que la base acaba de rechazar del código (de otro pedido): falta otra vez, con la frase de la base, hasta que se cambie. */
export function camposEntregar(h: { codigo: string; rechazo?: string | null } & Responsable): CampoDeGuia[] {
  const codigo = h.rechazo ?? problemaDelCodigo(h.codigo);
  return [{ id: "codigo", nombre: "Código para recoger", requerido: true, hecho: codigo === null, pendiente: codigo ?? "" }, responsable(h)];
}

/** Anular (o devolver) un pago: por qué y quién lo hace. Si es efectivo, primero la caja abierta de hoy (de ella sale la plata): sin
 *  caja, falta eso antes que nada. */
export function camposAnularPago(
  h: { medio: string; motivo: MotivoAnularPago | null; cajaAbierta: boolean | null; tienda: string } & Responsable,
): CampoDeGuia[] {
  const campos: CampoDeGuia[] = [];
  if (h.medio === "efectivo") {
    const caja = problemaParaAnular({ medio: h.medio }, "devuelto_al_cliente", h.cajaAbierta, h.tienda);
    campos.push({ id: "caja", nombre: "Caja abierta", requerido: true, hecho: caja === null, pendiente: caja ?? "" });
  }
  campos.push({ id: "motivo", nombre: "Por qué", requerido: true, hecho: h.motivo !== null, pendiente: "Elige por qué se anula." });
  return [...campos, responsable(h)];
}

/** Anular un pedido PAGADO (20261015114000): en el orden de la hoja, que su boleta se pueda anular ya (si no, la frase de la base dice qué
 *  hacer: se está enviando, pudo llegar a SUNAT, falta la serie de nota de crédito…), que no tenga un cobro de la pasarela, la caja abierta
 *  de hoy si hay efectivo que devolver, el motivo y quién lo hace. Cada «falta» es el reparo de `problemaParaAnularPagado`. */
export function camposAnularPagado(
  h: { camino: CaminoBoleta | null; efectivo: number; cajaAbierta: boolean | null; tienda: string; pasarela: boolean; motivo: MotivoAnularPagado | null } & Responsable,
): CampoDeGuia[] {
  const sinMotivo = { ...h, motivo: "cliente_desistio" as const };
  const campos: CampoDeGuia[] = [];
  const boleta = h.camino?.camino === "esperar" ? h.camino.explicacion : null;
  campos.push({ id: "boleta", nombre: "La boleta", requerido: true, hecho: boleta === null, pendiente: boleta ?? "" });
  if (h.pasarela) {
    const pasarela = problemaParaAnularPagado({ ...sinMotivo, camino: null });
    campos.push({ id: "pasarela", nombre: "El cobro de la pasarela", requerido: true, hecho: false, pendiente: pasarela?.detalle ?? "" });
  }
  if (h.efectivo > 0) {
    const caja = problemaParaAnularPagado({ ...sinMotivo, camino: null, pasarela: false });
    // «La caja de hoy» y no «Caja abierta»: también falta cuando la caja está abierta pero no tiene ese efectivo (lo dice la base).
    campos.push({ id: "caja", nombre: "La caja de hoy", requerido: true, hecho: caja === null, pendiente: caja?.detalle ?? "" });
  }
  campos.push({ id: "motivo", nombre: "Por qué", requerido: true, hecho: h.motivo !== null, pendiente: "Elige por qué se anula." });
  return [...campos, responsable(h)];
}
