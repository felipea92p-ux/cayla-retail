"use client";

import { useCallback, useSyncExternalStore } from "react";
import { avisar } from "@/components/ui/Avisos";
import { createClient } from "@/lib/supabase/client";
import { haySesion } from "@/lib/sesion-del-navegador";
import { caraDelPedido, faseDeLaBase, type FaseDelPedido, type PiezaDelAlmacen } from "@/lib/etiquetas-en-el-almacen";

/**
 * Las tandas de etiquetas que ESTE equipo pidió al almacén (`retail.pedir_etiquetas`, migración 20261221215000) y cómo va cada una. Vive
 * en memoria, fuera de la pantalla, como la cola de boletas (`colaDeLaCaja.ts`): quien pide sigue trabajando —vuelve a Recibir, abre
 * otra prenda— y el aviso «Impresas en el almacén» le llega donde esté.
 *
 * Cada toque de «Imprimir en el almacén» inventa su token: si el pedido se corta y se reintenta, la base devuelve la misma tanda y no
 * imprime dos veces. Pregunta cada 3 s durante los primeros 3 minutos y después cada 20 s hasta 3 horas (el almacén puede estar dormido).
 * Todo va con `x-espera: no`: no tapa la pantalla con el loader (ADR-0149). Al recargar se pierde la lista, no la tanda: sigue en la base
 * y el almacén la imprime igual.
 */

const RAPIDO_MS = 3000;
const LENTO_MS = 20_000;
const RAPIDO_HASTA_MS = 3 * 60 * 1000;
const HASTA_MS = 3 * 60 * 60 * 1000;

/** Una tanda de etiquetas de precio (`pedir_etiquetas`), de rótulos de anaquel sueltos (`pedir_rotulos`) o de prendas en consignación
 *  (`pedir_etiquetas_consignacion`, ADR-0751: una etiqueta por prenda). */
export type PedidoAlAlmacen =
  | { tipo: "etiquetas"; ubicacionId: string; unidades: Record<string, number>; total: number; sinDescuento: boolean; conRotulo: boolean }
  | { tipo: "rotulos"; ubicacionId: string; rotulos: { clave: string; copias: number }[]; total: number }
  | { tipo: "consignacion"; ubicacionId: string; prendas: string[]; total: number };

type EstadoDelPedido = { fase: FaseDelPedido; total: number; pieza: PiezaDelAlmacen };

const piezaDe = (p: PedidoAlAlmacen): PiezaDelAlmacen => (p.tipo === "rotulos" ? "rotulo" : "etiqueta");

/** `estado` es el mismo objeto mientras no cambie: `useSyncExternalStore` lo compara por referencia. */
type Pedido = PedidoAlAlmacen & { estado: EstadoDelPedido; id: string | null; inicio: number; reloj?: number; vuelta: number };

const pedidos = new Map<string, Pedido>();
const oyentes = new Set<() => void>();

function avisarCambio() {
  for (const o of oyentes) o();
}

function fijar(token: string, fase: FaseDelPedido, id?: string) {
  const p = pedidos.get(token);
  if (!p) return;
  p.estado = { fase, total: p.total, pieza: piezaDe(p) };
  if (id) p.id = id;
  avisarCambio();
}

function arrancar(token: string) {
  const p = pedidos.get(token);
  if (!p) return;
  window.clearTimeout(p.reloj);
  p.vuelta += 1;
  p.inicio = Date.now();
  p.estado = { fase: "mandando", total: p.total, pieza: piezaDe(p) };
  avisarCambio();
  const vuelta = p.vuelta;
  // Una respuesta que llega después de un «Reintentar» no pisa la vuelta nueva.
  const vigente = () => pedidos.get(token)?.vuelta === vuelta;
  const supabase = createClient();

  const preguntar = async (id: string) => {
    if (!vigente()) return;
    // Sin sesión no se le pregunta a la base (ADR-0758); se vuelve a mirar en la próxima vuelta.
    const { data } = (await haySesion())
      ? await supabase.rpc("fn_etiquetas_estado" as never, { p_impresion_id: id } as never).setHeader("x-espera", "no")
      : { data: null };
    if (!vigente()) return;
    if (faseDeLaBase(data) === "impresa") {
      fijar(token, "impresa");
      avisar.exito(caraDelPedido("impresa", p.total, piezaDe(p)).texto);
      return;
    }
    const pasado = Date.now() - p.inicio;
    if (pasado < HASTA_MS) p.reloj = window.setTimeout(() => void preguntar(id), pasado < RAPIDO_HASTA_MS ? RAPIDO_MS : LENTO_MS);
  };

  void (async () => {
    const { data, error } = await (p.tipo === "rotulos"
      ? supabase.rpc("pedir_rotulos" as never, { p_ubicacion_id: p.ubicacionId, p_rotulos: p.rotulos, p_token: token } as never)
      : p.tipo === "consignacion"
        ? supabase.rpc("pedir_etiquetas_consignacion" as never, { p_ubicacion_id: p.ubicacionId, p_prendas: p.prendas, p_token: token } as never)
        : supabase.rpc("pedir_etiquetas" as never, {
          p_ubicacion_id: p.ubicacionId,
          p_unidades: p.unidades,
          p_sin_descuento: p.sinDescuento,
          p_con_rotulo: p.conRotulo,
          p_token: token,
        } as never)
    ).setHeader("x-espera", "no");
    if (!vigente()) return;
    if (error || typeof data !== "string") {
      fijar(token, "error");
      avisar.error("No se pudo mandar al almacén", { detalle: error?.message ?? "Vuelve a intentarlo en un momento." });
      return;
    }
    fijar(token, "en-cola", data);
    p.reloj = window.setTimeout(() => void preguntar(data), RAPIDO_MS);
  })();
}

/** Pide una tanda al almacén. Devuelve el token del pedido, con el que se sigue cómo va. */
export function pedirAlAlmacen(pedido: PedidoAlAlmacen): string {
  const token = crypto.randomUUID();
  pedidos.set(token, { ...pedido, estado: { fase: "mandando", total: pedido.total, pieza: piezaDe(pedido) }, id: null, inicio: Date.now(), vuelta: 0 });
  arrancar(token);
  return token;
}

/** Vuelve a mandarla con el MISMO token: si la primera sí llegó a la base, es la misma tanda (no sale dos veces). */
function reintentarAlAlmacen(token: string): void {
  arrancar(token);
}

function estadoEnElAlmacen(token: string): EstadoDelPedido | null {
  return pedidos.get(token)?.estado ?? null;
}

function suscribirAlAlmacen(alCambiar: () => void): () => void {
  oyentes.add(alCambiar);
  return () => oyentes.delete(alCambiar);
}

const nada = () => null;

/** Cómo va la tanda de ese token (`null`: no se pidió nada todavía), y cómo reintentarla. */
export function usePedidoAlAlmacen(token: string | null) {
  const estado = useSyncExternalStore(suscribirAlAlmacen, () => (token ? estadoEnElAlmacen(token) : null), nada);
  const reintentar = useCallback(() => {
    if (token) reintentarAlAlmacen(token);
  }, [token]);
  return { estado, reintentar };
}
