// Tienda web ▸ Pedidos: «Dar más tiempo» y «Volver a abrir» (ADR-0724). La parte pura, sin React ni red.
//
// CONTRATO
//   PROMETE: decir qué reloj corre en un pedido (el de confirmar, el de pagar o el de recoger), hasta cuándo y qué pasa al llegar, en
//            palabras de tienda; cuándo vencería con el tiempo extra que se elige (la misma cuenta que `aplazar_pedido_web`: desde que
//            vence, o desde ahora si ya pasó); si se puede volver a abrir y, si no, por qué; la historia del tiempo extra; y el mensaje de
//            WhatsApp para avisarle al cliente.
//   ASUME:   que la base manda: los vencimientos (`vence_en`, `pagar_hasta`, `recoger_hasta`) ya traen el tiempo extra, y quién puede,
//            cuánto y en qué estado lo decide `aplazar_pedido_web` / `reabrir_pedido_web`. Aquí solo se muestra y no se ofrece lo que
//            la base rechazaría.
//   NO HACE: guardar nada ni calcular un plazo de Configuración: los lee del pedido.

import { enlaceWhatsAppA } from "./facturacion-comprobantes-reglas";
import { cuandoEnLima, type MotivoNoReabrir, type PedidoDetalle, type ProrrogaWeb } from "./pedidos-web-reglas";

const HORA = 3_600_000;

export type EtapaConReloj = "por_confirmar" | "confirmado" | "pagado";

/** El reloj que corre en un pedido: de qué etapa es, hasta cuándo y qué pasa si llega. */
export type RelojQueCorre = {
  etapa: EtapaConReloj;
  hasta: string;
  /** Lo que pasa al llegar, para completar «… hoy a las 18:00»: «se cierra solo», «se anula solo», «avisa que no paga»… */
  quePasa: string;
  /** Ya pasó (el aviso «sin pagar» o «sin recoger» ya salta): el tiempo extra se cuenta desde ahora. */
  paso: boolean;
};

/**
 * El reloj al que se le puede dar más tiempo, o null si no hay ninguno: por confirmar TODAVÍA vigente (uno vencido se reabre); confirmado
 * con plazo para pagar (sin él, espera una prenda con su adelanto pagado); pagado y listo para recoger. Lo mismo que acepta la base.
 */
export function relojQueCorre(
  p: Pick<PedidoDetalle, "estado" | "venceEn" | "pagado" | "pagarHasta" | "recogerHasta">,
  ahora: number,
): RelojQueCorre | null {
  const paso = (x: string) => Date.parse(x) <= ahora;
  if (p.estado === "por_confirmar") {
    if (!p.venceEn || paso(p.venceEn)) return null;
    return { etapa: "por_confirmar", hasta: p.venceEn, quePasa: "se cierra solo", paso: false };
  }
  if (p.estado === "confirmado") {
    if (!p.pagarHasta) return null;
    return { etapa: "confirmado", hasta: p.pagarHasta, quePasa: p.pagado > 0 ? "avisa que no termina de pagar" : "se anula solo si no paga", paso: paso(p.pagarHasta) };
  }
  if (p.estado === "pagado") {
    if (!p.recogerHasta) return null;
    return { etapa: "pagado", hasta: p.recogerHasta, quePasa: "avisa que no lo recoge", paso: paso(p.recogerHasta) };
  }
  return null;
}

/** Las opciones de cuánto tiempo más (la base acepta de 1 a 168 horas). */
export const OPCIONES_DE_TIEMPO: readonly { horas: number; etiqueta: string }[] = [
  { horas: 24, etiqueta: "1 día" },
  { horas: 48, etiqueta: "2 días" },
  { horas: 72, etiqueta: "3 días" },
  { horas: 168, etiqueta: "1 semana" },
];

/** Cuándo vencerá con `horas` más: desde que vence, o desde ahora si ya pasó (la misma cuenta que `aplazar_pedido_web`). */
export function nuevoVencimiento(hasta: string, horas: number, ahora: number): string {
  return new Date(Math.max(Date.parse(hasta), ahora) + horas * HORA).toISOString();
}

/** «Se cierra solo hoy a las 18:00» o, si ya pasó, «Ya pasó: avisa que no lo recoge desde ayer a las 18:00». */
export function textoDelReloj(r: RelojQueCorre, ahora: number): string {
  const cuando = cuandoEnLima(r.hasta, ahora);
  const frase = r.quePasa.charAt(0).toLocaleUpperCase("es") + r.quePasa.slice(1);
  return r.paso ? `Ya pasó su plazo: ${r.quePasa} desde ${cuando}` : `${frase} ${cuando}`;
}

/** «Con 2 días más: se cierra solo el 3 dic a las 10:44». */
export function textoDelNuevoPlazo(r: RelojQueCorre, horas: number, ahora: number): string {
  const opcion = OPCIONES_DE_TIEMPO.find((o) => o.horas === horas)?.etiqueta ?? `${horas} h`;
  return `Con ${opcion} más: ${r.quePasa} ${cuandoEnLima(nuevoVencimiento(r.hasta, horas, ahora), ahora)}`;
}

/** ¿Se vuelve a abrir? Un vencido (o un «por confirmar» que ya pasó su plazo y el cierre programado todavía no cerró), si la base dice que sí. */
export function reabrir(
  p: Pick<PedidoDetalle, "estado" | "venceEn" | "noSeReabre">,
  ahora: number,
): { puede: true } | { puede: false; porque: string | null } {
  const vencio = p.estado === "vencido" || (p.estado === "por_confirmar" && !!p.venceEn && Date.parse(p.venceEn) <= ahora);
  if (!vencio || p.noSeReabre === "sin_base" || p.noSeReabre === "no_vencido") return { puede: false, porque: null };
  if (p.noSeReabre === null) return { puede: true };
  return { puede: false, porque: porQueNoSeReabre(p.noSeReabre) };
}

/** Por qué no se vuelve a abrir, en una línea. */
export function porQueNoSeReabre(m: MotivoNoReabrir): string | null {
  if (m === "cupon") return "Usaba un cupón del club que ya volvió al cliente. Que separe de nuevo.";
  if (m === "viejo") return "Venció hace más de 7 días. Que separe de nuevo: sus precios pueden haber cambiado.";
  return null;
}

/** Una línea de la historia del tiempo extra: «Micaela le dio 2 días más ayer a las 18:02» o «Micaela lo volvió a abrir hoy a las 10:00». */
export function textoDeProrroga(x: ProrrogaWeb, ahora: number): string {
  const quien = x.persona ?? "Alguien";
  const cuando = cuandoEnLima(x.creadoEn, ahora);
  if (x.que === "reabrir") return `${quien} lo volvió a abrir ${cuando}`;
  const opcion = OPCIONES_DE_TIEMPO.find((o) => o.horas === x.horas)?.etiqueta ?? `${x.horas ?? 0} h`;
  return `${quien} le dio ${opcion} más ${cuando}`;
}

const primerNombre = (nombre: string) => nombre.trim().split(/\s+/)[0] ?? nombre;

/** El mensaje para el cliente después de darle tiempo o volver a abrir su pedido. */
export function mensajeMasTiempo(
  p: Pick<PedidoDetalle, "codigo" | "cliente" | "tiendaWeb">,
  que: { etapa: EtapaConReloj | "reabierto"; hasta: string },
  ahora: number,
): string {
  const n = primerNombre(p.cliente.nombre);
  const cuando = cuandoEnLima(que.hasta, ahora);
  const tienda = `CAYLA ${p.tiendaWeb.nombre}`;
  if (que.etapa === "reabierto") return `¡Hola ${n}! 😊 Volvimos a abrir tu pedido ${p.codigo} en ${tienda}.\nLo revisamos y te confirmamos antes de ${cuando} 🛍️`;
  if (que.etapa === "por_confirmar") return `¡Hola ${n}! 😊 Seguimos revisando tu pedido ${p.codigo} en ${tienda}.\nTe confirmamos antes de ${cuando} 🛍️`;
  if (que.etapa === "confirmado") return `¡Hola ${n}! 😊 Te guardamos tu pedido ${p.codigo} en ${tienda} hasta ${cuando}.\n¿Te pasamos los datos para pagarlo? 💜`;
  return `¡Hola ${n}! 😊 Tu pedido ${p.codigo} te espera en ${tienda} hasta ${cuando}.\nTu código está en «Mis pedidos» 🔑`;
}

/** El enlace de WhatsApp de ese mensaje, al celular del cliente. */
export function enlaceMasTiempo(
  p: Pick<PedidoDetalle, "codigo" | "cliente" | "tiendaWeb">,
  que: { etapa: EtapaConReloj | "reabierto"; hasta: string },
  ahora: number,
): string {
  return enlaceWhatsAppA(p.cliente.celular, mensajeMasTiempo(p, que, ahora));
}
