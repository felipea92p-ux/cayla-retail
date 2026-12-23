import { createClient } from "@/lib/supabase/server";
import { apartadoDeFila, estadoVisible, ORDEN_ESTADO, type ClaveEstado } from "@/lib/separaciones-reglas";
import { getGastosDeCaja } from "@/lib/gastos";
import { tieneComprobante } from "@/lib/gastos-reglas";
import { getDevolucionesPendientes } from "@/lib/devoluciones";
import { getTrasladosPorAtender } from "@/lib/traslados";
import { diaYHoraLima } from "@/lib/fechas-lima";
import type { TarjetaCaja } from "@/lib/caja-tablero-reglas";
import { leerPagosDeCambios } from "@/lib/cambio-pagos";
import { plataDelCambio } from "@/lib/cambio-pagos-reglas";

// Lo que el tablero de Caja muestra de las pantallas vecinas (spike docs/maquetas/caja-tablero-spike-2026-09/):
// Apartados, Gastos del turno, Cambios y devoluciones, y los Pendientes antes de cerrar. SOLO LECTURA: todo sale de
// lecturas que esas pantallas ya usan, sin RPC nuevas.
//
// Reglas de esta capa:
//  - Cada bloque se pide solo si la cuenta ve ese módulo (ADR-0161): quien no ve Apartados no recibe su tarjeta.
//  - Ninguna lectura tumba la Caja (principio 9): si una falla, esa tarjeta llega con `null` y dice que no pudo leer.
//  - Apartados se leen con `buscar_separaciones` a secas, SIN `fn_vencer_separaciones` (que libera lo vencido y
//    escribe): la Caja se relee cada vez que entra una venta, y eso lo hace la pantalla de Apartados al abrirse.

export type ApartadoCaja = { id: string; clienta: string; prendas: string; saldo: number; estado: ClaveEstado; estadoTexto: string };
/** `medio`: nulo si salió del cajón; «yape» o «plin» si se pagó con el de la tienda (no toca el cajón). */
export type GastoCaja = { id: string; descripcion: string; categoria: string; hora: string; monto: number; conComprobante: boolean; medio: "yape" | "plin" | null };
export type PosventaCaja = { id: string; tipo: "cambio" | "devolucion"; hora: string; texto: string; efectivo: number };
export type PendienteCaja = { clave: string; cantidad: number; texto: string; href: string };

export type ContextoTableroCaja = {
  /** Las tarjetas que esta cuenta puede prender («Tu caja muestra»), en orden. */
  disponibles: TarjetaCaja[];
  apartados: { lista: ApartadoCaja[]; porCobrar: number; activos: number } | null;
  /** `total`: lo que salió del cajón. `totalApp`: lo pagado con Yape o Plin, que el cajón no descuenta. */
  gastos: { lista: GastoCaja[]; total: number; totalApp: number } | null;
  /** ¿«Ver en Finanzas» lleva a algún lado? Registrar un gasto desde la caja no pide el módulo Gastos (ADR-0491); verlos ahí, sí. */
  gastosEnFinanzas: boolean;
  posventa: { lista: PosventaCaja[]; efectivoDevuelto: number } | null;
  pendientes: PendienteCaja[];
};

type Permisos = {
  apartados: boolean;
  /** Registra el gasto de hoy desde la caja: el módulo Caja o el de Gastos (ADR-0491). */
  gastos: boolean;
  /** Ve Finanzas ▸ Gastos (el módulo Gastos). */
  gastosEnFinanzas: boolean;
  cambios: boolean;
  devoluciones: boolean;
  traslados: boolean;
  facturar: boolean;
  /** Quien puede cerrar un traslado con diferencia (lo usa el contador del menú, `getTrasladosPorAtender`). */
  ajustarInventario: boolean;
};

export async function getContextoTableroCaja(args: {
  cajaId: string;
  ubicacionId: string;
  hoy: string;
  /** Los movimientos manuales de ESTA caja (id y hora de Lima): un gasto del turno es uno que salió de ellos. */
  movimientos: readonly { id: string; hora: string }[];
  /** Cuántas ventas de hoy tienen el comprobante sin llegar a SUNAT (sale de `fn_ventas_del_dia`, ya leída). */
  comprobantesPorEnviar: number;
  /** Los cambios y devoluciones de ESTA caja, ya leídos para la lista del turno (`leerPosventaDeCaja`): la tarjeta no los vuelve a pedir. */
  posventa: readonly PosventaDeCaja[] | null;
  permisos: Permisos;
}): Promise<ContextoTableroCaja> {
  const { permisos: p } = args;
  const posventa = p.cambios || p.devoluciones ? tarjetaPosventa(args.posventa) : null;
  const [apartados, gastos, devolucionesPorAprobar, traslados] = await Promise.all([
    p.apartados ? leerApartados(args.ubicacionId, args.hoy) : Promise.resolve(null),
    p.gastos ? leerGastos(args.ubicacionId, args.hoy, args.movimientos) : Promise.resolve(null),
    p.devoluciones ? getDevolucionesPendientes(args.ubicacionId).then((d) => d.length, () => null) : Promise.resolve(null),
    p.traslados ? getTrasladosPorAtender(args.ubicacionId, p.ajustarInventario) : Promise.resolve(null),
  ]);

  const pendientes: PendienteCaja[] = [];
  if (p.facturar && args.comprobantesPorEnviar > 0)
    pendientes.push({ clave: "comprobantes", cantidad: args.comprobantesPorEnviar, texto: plural(args.comprobantesPorEnviar, "comprobante sin llegar a SUNAT", "comprobantes sin llegar a SUNAT"), href: "/vender/comprobantes" });
  if (apartados) {
    const urgentes = apartados.lista.filter((a) => a.estado === "porvencer" || a.estado === "vencida" || a.estado === "devolver").length;
    if (urgentes > 0) pendientes.push({ clave: "apartados", cantidad: urgentes, texto: plural(urgentes, "separación por atender hoy", "separaciones por atender hoy"), href: "/vender/apartados" });
  }
  if (devolucionesPorAprobar)
    pendientes.push({ clave: "devoluciones", cantidad: devolucionesPorAprobar, texto: plural(devolucionesPorAprobar, "devolución por aprobar", "devoluciones por aprobar"), href: "/devoluciones" });
  if (traslados)
    pendientes.push({ clave: "traslados", cantidad: traslados, texto: plural(traslados, "traslado por recibir", "traslados por recibir"), href: "/inventario/traslados" });

  const disponibles: TarjetaCaja[] = ["pendientes"];
  if (p.apartados) disponibles.push("apartados");
  if (p.gastos) disponibles.push("gastos");
  if (p.cambios || p.devoluciones) disponibles.push("posventa");

  return { disponibles, apartados, gastos, gastosEnFinanzas: p.gastosEnFinanzas, posventa, pendientes };
}

/** Las separaciones abiertas o por devolver de la tienda, lo urgente primero. */
async function leerApartados(ubicacionId: string, hoy: string): Promise<ContextoTableroCaja["apartados"]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("buscar_separaciones", { p_ubicacion_id: ubicacionId });
  if (error) return null;
  const lista = (data ?? [])
    .map((f) => apartadoDeFila(f as unknown as Record<string, unknown>))
    .filter((a) => a.estado === "abierta" || a.estado === "liberada")
    .map((a) => {
      const e = estadoVisible(a, hoy);
      return {
        id: a.id,
        clienta: `${a.nombres} ${a.apellidos}`.trim(),
        prendas: a.prendas.length === 1 ? "1 prenda" : `${a.prendas.length} prendas`,
        saldo: a.saldo,
        estado: e.clave,
        estadoTexto: e.texto,
        venceEl: a.venceEl,
      };
    })
    .sort((x, y) => ORDEN_ESTADO[x.estado] - ORDEN_ESTADO[y.estado] || x.venceEl.localeCompare(y.venceEl));
  const abiertas = lista.filter((a) => a.estado !== "devolver");
  return {
    lista: lista.map((a) => ({ id: a.id, clienta: a.clienta, prendas: a.prendas, saldo: a.saldo, estado: a.estado, estadoTexto: a.estadoTexto })),
    porCobrar: Math.round(abiertas.reduce((s, a) => s + a.saldo, 0) * 100) / 100,
    activos: abiertas.length,
  };
}

/**
 * Los gastos de hoy de la tienda que salieron de ESTE cajón (su egreso es un movimiento de esta caja) y los que se pagaron hoy con el Yape
 * o el Plin de la tienda (2026-10-12: se registran desde la misma hoja; si no se vieran aquí, quien lo registró creería que no se guardó).
 * Un gasto con factura dice su medio por su pago (`fn_gastos_lista` ya lo trae así).
 */
async function leerGastos(ubicacionId: string, hoy: string, movimientos: readonly { id: string; hora: string }[]): Promise<ContextoTableroCaja["gastos"]> {
  const todos = await getGastosDeCaja(ubicacionId, hoy).catch(() => null);
  if (!todos) return null;
  // La hora es la del egreso del cajón: el gasto solo guarda la fecha.
  const horaDe = new Map(movimientos.map((m) => [m.id, m.hora]));
  const delCajon = (g: (typeof todos)[number]) => g.cajaMovimientoId !== null && horaDe.has(g.cajaMovimientoId);
  const porApp = (g: (typeof todos)[number]) => g.cajaMovimientoId === null && (g.medioPago === "yape" || g.medioPago === "plin");
  const lista: GastoCaja[] = todos
    .filter((g) => delCajon(g) || porApp(g))
    .map((g) => ({
      id: g.id,
      descripcion: g.descripcion || g.categoriaNombre,
      categoria: g.categoriaNombre,
      hora: delCajon(g) ? (horaDe.get(g.cajaMovimientoId!) ?? "") : g.creadoEn ? diaYHoraLima(g.creadoEn).hora : "",
      monto: g.montoTotal,
      // Un gasto del viaje trae su papel de su ficha: la planilla de movilidad es «sin comprobante»; un ticket, no.
      conComprobante: tieneComprobante(g.comprobanteTipo),
      medio: delCajon(g) ? null : (g.medioPago as "yape" | "plin"),
    }));
  const suma = (filas: GastoCaja[]) => Math.round(filas.reduce((s, g) => s + g.monto, 0) * 100) / 100;
  return { lista, total: suma(lista.filter((g) => g.medio === null)), totalApp: suma(lista.filter((g) => g.medio !== null)) };
}

/** Un cambio o una devolución que pasó por ESTA caja: lo leen la lista «Movimientos del turno» y la tarjeta de posventa. */
export type PosventaDeCaja = {
  id: string;
  tipo: "cambio" | "devolucion";
  /** Cuándo se movió la plata: la aprobación de una devolución (ahí la base fija `caja_id`) o el registro del cambio. */
  en: string;
  /** La venta de la que salió la prenda: tocar la fila abre esa venta. */
  ventaId: string | null;
  /** Lo que le hizo a la caja, con signo: una devolución resta lo reembolsado; un cambio suma o resta su diferencia. */
  monto: number;
  /** Con qué se pagó o se devolvió; `null` si no hubo plata de por medio. Un cambio partido: «efectivo + yape» (ADR-0753). */
  metodo: string | null;
  /** Cuánto de eso movió el cajón, con su signo: en un cambio partido, solo la parte en efectivo. */
  efectivo: number;
  /** Quién aprobó la devolución o registró el cambio. */
  quien: string | null;
};

/**
 * Cambios y devoluciones que pasaron por ESTA caja (`caja_id`, lo fija la base al mover la plata: `aprobar_devolucion`,
 * `registrar_cambio`). Lo lee quien opera la sede (`cambios_select`, `devoluciones_select`), tenga o no los módulos: la
 * lista del turno los necesita para no callar lo que salió del cajón. `null` si la base no responde (principio 9: la
 * Caja no se cae, y la lista avisa que le faltan).
 */
export async function leerPosventaDeCaja(cajaId: string): Promise<PosventaDeCaja[] | null> {
  const supabase = await createClient();
  const [cambios, devoluciones] = await Promise.all([
    supabase.from("cambios").select("id, created_at, diferencia, metodo_pago_diferencia, usuario_id, venta_item:venta_items ( venta_id )").eq("caja_id", cajaId),
    supabase
      .from("devoluciones")
      .select("id, created_at, aprobado_en, venta_id, reembolso_monto, reembolso_metodo, aprobado_por")
      .eq("caja_id", cajaId)
      .eq("estado", "aprobada"),
  ]);
  if (cambios.error || devoluciones.error) return null;
  const pagos = await leerPagosDeCambios(supabase, cambios.data ?? []);
  if (pagos.error) return null;
  const filas = [
    ...(cambios.data ?? []).map((c) => {
      return { id: c.id, tipo: "cambio" as const, en: c.created_at, ventaId: c.venta_item?.venta_id ?? null, monto: Number(c.diferencia), ...plataDelCambio(c, pagos.data), idQuien: c.usuario_id };
    }),
    ...(devoluciones.data ?? []).map((d) => {
      const monto = Number(d.reembolso_monto ?? 0);
      return { id: d.id, tipo: "devolucion" as const, en: d.aprobado_en ?? d.created_at, ventaId: d.venta_id, monto: -monto, metodo: monto === 0 ? null : d.reembolso_metodo, efectivo: d.reembolso_metodo === "efectivo" ? -monto : 0, idQuien: d.aprobado_por };
    }),
  ];
  const ids = [...new Set(filas.map((f) => f.idQuien).filter((v): v is string => v !== null))];
  // `personas` vive en Dynamic: PostgREST no la embebe, se resuelve aparte, como en `getMovimientosCaja`. Si los nombres no llegan,
  // la fila sale igual con «—»: el monto y la hora son lo que importa para cuadrar.
  const nombres = ids.length ? await supabase.rpc("fn_nombres_personas", { p_ids: ids }) : null;
  const nombrePorId = new Map((nombres?.data ?? []).map((n) => [n.id, n.nombre]));
  return filas
    .map(({ idQuien, ...f }) => ({ ...f, quien: idQuien ? (nombrePorId.get(idQuien) ?? null) : null }))
    .sort((a, b) => b.en.localeCompare(a.en));
}

/** La tarjeta «Cambios y devoluciones», armada con lo que ya se leyó para la lista del turno (una sola lectura). */
function tarjetaPosventa(filas: readonly PosventaDeCaja[] | null): ContextoTableroCaja["posventa"] {
  if (!filas) return null;
  const lista = filas.map((x) => {
    const soles = `S/ ${Math.abs(x.monto).toFixed(2)}`;
    const texto =
      x.tipo === "cambio"
        ? x.monto === 0
          ? "Cambio · sin diferencia de precio"
          : `Cambio · ${x.monto > 0 ? "pagó" : "se le devolvió"} ${soles}`
        : x.monto !== 0
          ? `Devolución · ${soles} por ${x.metodo ?? "—"}`
          : "Devolución · sin reembolso";
    return { id: x.id, tipo: x.tipo, hora: diaYHoraLima(x.en).hora, texto, efectivo: x.efectivo };
  });
  return { lista, efectivoDevuelto: Math.round(lista.reduce((s, x) => s + (x.efectivo < 0 ? -x.efectivo : 0), 0) * 100) / 100 };
}

function plural(n: number, uno: string, varios: string): string {
  return n === 1 ? uno : varios;
}
