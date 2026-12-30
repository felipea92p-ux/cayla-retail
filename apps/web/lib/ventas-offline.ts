/**
 * La cola de ventas offline (BACKLOG "resiliencia sin internet"; diseño original ADR-0036,
 * V1, 2026-09-11 — se borró en el corte V1→V2 sin haber estado mal, y se recupera acá
 * adaptada a lo que cambió desde entonces).
 *
 * EL PROBLEMA. Si se corta la red a mitad de una venta, `registrar_venta` (ADR-0032) ya
 * sabe no duplicar un reintento — pero el navegador todavía necesita algo que reintentar.
 * Sin esto, la Encargada ve un error, la clienta está pagando en el mostrador, y la venta
 * se pierde o se anota en papel.
 *
 * LA REGLA DE NEGOCIO (ADR-0013 §C, decisión de Felipe): vender sin red se permite SOLO
 * si queda al menos 1 unidad de PISO después de la venta. Dos sedes no pueden coordinarse
 * mientras están offline, así que la única defensa real es no dejar que el stock local
 * llegue a cero sin que el servidor lo confirme.
 *
 * QUÉ CAMBIÓ DESDE V1, Y POR QUÉ ESTE ARCHIVO NO ES UNA COPIA:
 * 1. `registrar_venta` pasó de 5 a 11 parámetros (piso/almacén, descuento con motivo y
 *    escalonado, código, nota, comprobante+clienta) — `ParamsRegistrarVenta` es el
 *    payload de HOY, y se guarda tal cual para reenviarlo sin recalcular nada desde un
 *    carrito que pudo haber cambiado.
 * 2. El stock ahora es piso+almacén por sububicación (`lib/stock-por-sede.ts`,
 *    `getStockPorUbicacion` en `lib/inventario-v2.ts`) — el umbral se evalúa sobre el
 *    PISO (`stockAqui` que ya trae esa cuenta), nunca el almacén en silencio (principio 4).
 * 3. La cola vive en `lib/cola-ventas.ts`: una llave POR VENTA, dentro de su sede
 *    (`cayla:vender:<sede>:cola:<token>`, ADR-0780; antes, una lista por sede que dos
 *    pestañas se pisaban). A diferencia de V1 no hace falta filtrar por `sedeCodigo`.
 * 4. `esFalloDeRed()` vive en `lib/error-escritura.ts` (reusa `SIN_RED`, la misma lista
 *    de huellas que ya traduce errores de escritura) — acá no se duplica.
 *
 * QUÉ VIVE ACÁ (puro, sin React ni Supabase, para poder probarlo sin montar nada):
 * la aritmética del overlay de stock comprometido y el umbral de sobra. QUÉ NO VIVE ACÁ:
 * el cliente de Supabase y el trío de sincronización (mount / evento `online` / latido de
 * 30 s) — necesitan `useEffect` y viven en `PuntoDeVenta.tsx` (ADR-0043: es el único
 * componente con estado del módulo), con el mismo patrón que ya usa `enEspera`.
 */

import type { MetodoPagoVenta } from "@cayla-retail/shared";
import { ID_CARGO_ESPECIAL } from "./cargo-especial";
import type { TipoDocComprobante } from "./documento-comprobante-reglas";
import type { TipoFalloSubida } from "./error-escritura";
import type { Firma } from "./responsable-reglas";
import { totalDeLineas } from "./vender-reglas";

export type ItemVentaEncolada = { varianteId: string; cantidad: number };

/** Un ítem de `p_items`, tal cual lo arma `cobrar()` hoy en `PuntoDeVenta.tsx`. */
export type ItemRegistrarVenta = {
  variante_id: string;
  /** ADR-0542: de qué empresa sale esta prenda (solo si en la sede hay de las dos). `registrar_venta` la ignora: viaja en `x-dueno-lineas`. */
  empresa_id?: string;
  cantidad: number;
  precio_unitario: number;
  descuento_unitario: number;
  motivo_descuento?: string;
  motivo_descuento_detalle?: string;
  argumento_descuento?: string;
  /** La etiqueta de campaña que dio el descuento; solo con `motivo_descuento: "campana"`. */
  descuento_etiqueta_id?: string;
  /** La parte de `descuento_unitario` (que sigue siendo el TOTAL) que es del cupón del Club (programa de puntos, con su código en
   *  `p_codigo_descuento`; reparto de `ticketConVale`, la base lo recalcula y rechaza si no coincide, `cupon_descuento_distinto`). Se
   *  arma con `descuentosParaRegistrar` de `lib/club-cupon-reparto-reglas.ts`. */
  descuento_club_unitario?: number;
  /** La parte de `descuento_unitario` que es de una oferta de grupo (3x2, N por S/, la N.ª al X %; ADR-0655) y de cuál. La base vuelve a
   *  armar los grupos y la rechaza si no coincide (`venta_grupo_omitido`, `venta_grupo_no_coincide`). Cada prenda de un grupo va en su línea. */
  descuento_grupo_unitario?: number;
  oferta_grupo_id?: string;
  /** Solo en una «Prenda sin registrar» (ADR-0179): lo que almacén necesita para regularizarla. */
  descripcion_libre?: string;
  categoria_id?: string;
  talla_id?: string;
  color_codigo?: string;
  /** Solo en una «Prenda sin registrar»: por qué se anotó a mano (20261106233000) y, con «otro», su texto. */
  motivo_sin_registrar?: string;
  motivo_sin_registrar_detalle?: string;
};

/** El payload de `registrar_venta` que manda la caja (`p_cliente_id` se sumó en la tanda 1a del club, ADR-0288; el cupón del Club
 *  viaja en `p_codigo_descuento`. `p_canjear_cumpleanos` y `p_canjear_aniversario` siguen en la firma de la base, pero el 10 % y el
 *  vale se retiraron el 2026-10-19 y la caja ya no los manda). Se guarda entero en la cola y se reenvía sin cambios al subir — el
 *  `p_token` adentro es el mismo que dejó el envío que falló, así que un reintento (desde esta pestaña o desde otra) no duplica. Una
 *  venta con cupón NUNCA entra a la cola (`llevaCanje`). */
export type ParamsRegistrarVenta = {
  p_ubicacion_id: string;
  p_items: ItemRegistrarVenta[];
  /** Los pagos como viajan a `registrar_venta`, con la fila `redondeo` cuando el efectivo se cobró redondeado (ADR-0311). */
  p_pagos: { metodo: MetodoPagoVenta | "redondeo"; monto: number; recibido?: number; referencia?: string }[];
  p_token: string;
  p_tipo_comprobante: "boleta" | "factura" | "nota_venta";
  p_cliente_tipo_doc: TipoDocComprobante;
  p_cliente_num_doc?: string;
  p_cliente_nombre?: string;
  /** La ficha de la clienta del ticket (ADR-0288 D-1): la venta queda en su ficha. Viaja también en la cola sin conexión;
   *  si al subir la ficha ya se unió a otra, la base la liga a la que quedó, y si se anonimizó, la rechaza
   *  (`clienta_anonimizada`) y la cola la muestra como rechazo, igual que una caja cerrada (ADR-0036). */
  p_cliente_id?: string;
  /** Ya no se manda (Felipe, 2026-10-01: el descuento no pide código). Queda opcional porque una venta encolada antes
   *  puede traerlo; la base lo acepta y no lo lee. */
  p_codigo_descuento?: string;
  p_nota?: string;
  /** El RESPONSABLE de la venta (combo del ADR-0161; antes, la fila «Atendió» del ADR-0163). Es el mismo uuid que
   *  viaja en `x-responsable`: la venta queda a nombre de quien la hizo, no de la cuenta. */
  p_asesora_id?: string;
};

export type VentaEncolada = {
  /** El mismo `p_token` que ADR-0032 usa para no duplicar un reintento; también identifica
   *  la fila dentro de la cola (reemplaza, nunca duplica). */
  token: string;
  ubicacionId: string;
  creadoEn: string;
  /** Liviano, solo para el overlay de stock — el payload real para subir es `params`. */
  items: ItemVentaEncolada[];
  params: ParamsRegistrarVenta;
  /** `null` mientras sigue sin subir (el latido la sigue reintentando sola). Con un motivo
   *  traducido: la base la miró y dijo que no (ej. ya no hay stock) — deja de reintentarse
   *  sola y espera a una persona: «Reintentar», cuando arregló lo que faltaba, o «Descartar»
   *  (ADR-0036 y ADR-0780). Reintentar a ciegas solo repetiría el mismo rechazo cada 30 s. */
  rechazo: string | null;
};

/**
 * Lo que se anota en Actividad al descartar una venta que la base rechazó (`descartar_venta_guardada`, ADR-0780 act. 2026-12-30): lo justo para
 * encontrar esa plata después. Sin el documento ni el nombre del cliente: para eso no hace falta.
 */
export function argumentosDelDescarte(venta: VentaEncolada) {
  const { p_items, p_pagos, p_asesora_id } = venta.params;
  return {
    p_ubicacion_id: venta.ubicacionId,
    p_token: venta.token,
    p_vendida_en: venta.creadoEn,
    p_total: totalDeLineas(p_items.map((i) => ({ cantidad: i.cantidad, precioUnitario: i.precio_unitario, descuentoUnitario: i.descuento_unitario }))),
    p_prendas: p_items.map((i) => ({ variante_id: i.variante_id, cantidad: i.cantidad, precio: i.precio_unitario, descuento: i.descuento_unitario })),
    p_pagos: p_pagos.map((p) => ({ metodo: p.metodo, monto: p.monto })),
    p_rechazo: venta.rechazo ?? "",
    p_vendio: p_asesora_id ?? null,
  };
}

/** Cuánto de cada variante está comprometido por ventas encoladas que todavía no
 *  subieron (sumando entre todas las de la cola: dos ventas offline seguidas de la misma
 *  prenda comprometen las dos). El "Monto manual" (`ID_CARGO_ESPECIAL`) no controla
 *  stock — no entra acá. Una venta ya RECHAZADA (`rechazo !== null`) tampoco: el servidor
 *  la rechazó de verdad, así que no existe (la transacción de `registrar_venta` se
 *  revierte entera al fallar) — seguir descontándola dejaría la pantalla mostrando MENOS
 *  stock del que en realidad hay, y podría bloquear una venta válida por un fantasma. */
export function stockComprometido(cola: readonly VentaEncolada[]): Map<string, number> {
  const mapa = new Map<string, number>();
  for (const venta of cola) {
    if (venta.rechazo !== null) continue;
    for (const item of venta.items) {
      if (item.varianteId === ID_CARGO_ESPECIAL) continue;
      mapa.set(item.varianteId, (mapa.get(item.varianteId) ?? 0) + item.cantidad);
    }
  }
  return mapa;
}

/** El overlay: descuenta de `stockAqui` (el PISO que ya trae cada variante) lo que la
 *  cola ya comprometió. Sin esto, una segunda venta sin red vería el mismo stock que vio
 *  la primera — es lo que permite que dos ventas sin red de la última unidad pasen las
 *  dos. Se aplica en `PuntoDeVenta.tsx` sobre las `variantes` que llegan por props del
 *  servidor, ANTES de derivar catálogo, búsqueda y grilla — así toda la pantalla, no solo
 *  el chequeo del umbral, ve el stock real disponible. */
export function conStockComprometidoDescontado<T extends { varianteId: string; stockAqui: number }>(
  variantes: readonly T[],
  cola: readonly VentaEncolada[],
): T[] {
  const comprometido = stockComprometido(cola);
  if (comprometido.size === 0) return variantes as T[];
  return variantes.map((v) => {
    const c = comprometido.get(v.varianteId);
    return c ? { ...v, stockAqui: Math.max(0, v.stockAqui - c) } : v;
  });
}

/** La regla del umbral (ADR-0013 §C): tras vender `cantidad`, ¿queda al menos 1 unidad de
 *  PISO? `stockAqui` tiene que venir YA con el overlay aplicado — es lo que la Encargada
 *  está viendo en pantalla, así que es sobre ESE número que se juzga. */
export function pasaElUmbralDeSobra(stockAqui: number, cantidad: number): boolean {
  return stockAqui - cantidad >= 1;
}

/** Si TODO el carrito puede venderse sin red — todo o nada, no se puede encolar la mitad
 *  de una venta. Agrupa por variante (dos líneas de la misma prenda comprometen juntas,
 *  igual que `stockComprometido`) y exige el umbral en cada una contra el mapa de stock
 *  YA overlayed que llega desde `PuntoDeVenta.tsx`. El "Monto manual" nunca bloquea. */
export function carritoPasaElUmbral(items: readonly ItemVentaEncolada[], stockPisoOverlay: ReadonlyMap<string, number>): boolean {
  const pedido = new Map<string, number>();
  for (const it of items) {
    if (it.varianteId === ID_CARGO_ESPECIAL) continue;
    pedido.set(it.varianteId, (pedido.get(it.varianteId) ?? 0) + it.cantidad);
  }
  for (const [varianteId, cantidad] of pedido) {
    if (!pasaElUmbralDeSobra(stockPisoOverlay.get(varianteId) ?? 0, cantidad)) return false;
  }
  return true;
}

/** ¿Esta venta usa un cupón del Club? Entonces NO se encola (programa de puntos): el cupón es de una sola vez y, sin conexión, otra
 *  caja podría gastarlo a la vez; cuando la venta subiera y la base la rechazara, el cliente ya se habría ido con el precio rebajado.
 *  Mira las dos señales (el código y la parte del club de cada ítem): la base exige que vayan juntas. */
export function llevaCanje(params: Pick<ParamsRegistrarVenta, "p_items" | "p_codigo_descuento">): boolean {
  return (
    Boolean(params.p_codigo_descuento) ||
    params.p_items.some((it) => (it.descuento_club_unitario ?? 0) > 0)
  );
}

/** Cuánto de lo encolado sin subir es en EFECTIVO. Importa porque `retail.cerrar_caja`
 *  solo suma `ventas.metodo_pago = 'efectivo'` que YA está en la base para calcular el
 *  "esperado" del cajón — una venta en efectivo atrapada en la cola no entra en ese
 *  cálculo todavía, así que el conteo físico (que SÍ tiene ese billete, la clienta ya
 *  pagó) se leería como un sobrante que no es un error de nadie. Expuesto acá para quien
 *  integre esto a `CerrarCajaModalV2` (fuera del alcance de esta sesión — ver BACKLOG);
 *  una venta rechazada (`rechazo !== null`) no está "guardada esperando subir", así que
 *  no se cuenta como plata en camino al cajón.
 */
export function totalEfectivoEncolado(cola: readonly VentaEncolada[]): number {
  return cola
    .filter((v) => v.rechazo === null)
    .flatMap((v) => v.params.p_pagos)
    .filter((p) => p.metodo === "efectivo")
    .reduce((acc, p) => acc + p.monto, 0);
}

/**
 * La firma con la que se sube una venta encolada (ADR-0161/0162): el responsable que se eligió al cobrar
 * (`p_asesora_id`), la tienda de la venta y —la diferencia con una venta en línea— `x-momento` con la HORA DE LA
 * VENTA, no la de la sincronización (Felipe, 2026-09-22, igual que `timestamp_cliente` en Dynamic). Así la base
 * valida que la persona estaba presente cuando cobró, aunque suba horas después, cuando ya marcó su salida.
 * `null` para una venta encolada antes de existir el combo: sube como antes (la base decide si la acepta).
 */
export function firmaDeVentaEncolada(venta: Pick<VentaEncolada, "ubicacionId" | "creadoEn" | "params">): Firma | null {
  const responsableId = venta.params.p_asesora_id;
  if (!responsableId) return null;
  return { responsableId, ubicacionId: venta.ubicacionId, momento: venta.creadoEn };
}

/**
 * Qué queda en la cola cuando subir una venta falló. `null` = no se toca: sigue en la cola con `rechazo: null` y la
 * próxima pasada (latido de 30 s, evento `online`) la repite tal cual, con el mismo token. Solo un fallo `definitivo`
 * —la base respondió con código de Postgres y no es «intenta de nuevo»— la deja rechazada, esperando a una persona.
 *
 * POR QUÉ LO PASAJERO NO SE RECHAZA (cobro a mano duplicado). Vuelve la red y el servidor responde 504 o un deadlock: la
 * venta pudo haberse guardado igual. Si aquí se marcara «rechazada», la cajera la descartaría y la cobraría de nuevo a
 * mano: dos ventas, dos comprobantes y el stock baja dos veces. Sin tope de intentos a propósito (Felipe, 2026-10-12):
 * un «Descartar» que aparezca por un fallo del camino es justo lo que invita a duplicar; la venta sigue contada como
 * pendiente en la cabecera, así que no se esconde.
 */
export function ventaTrasFallo(venta: VentaEncolada, tipo: TipoFalloSubida, mensaje: string): VentaEncolada | null {
  return tipo === "definitivo" ? { ...venta, rechazo: mensaje } : null;
}

/**
 * «Reintentar» una venta que la base rechazó: vuelve a la cola con el MISMO token y la misma hora. Lo toca una persona después de arreglar lo
 * que faltaba (repuso la prenda, corrigió el stock); nunca solo: si la venta ya se cobró de nuevo a mano, subirla sola la duplicaría.
 */
export function paraReintentar(venta: VentaEncolada): VentaEncolada {
  return { ...venta, rechazo: null };
}

/**
 * Las ventas que SUBIERON entre dos fotos de la cola: esperaban (sin rechazo) y ya no están. Lo usa una pestaña de
 * Vender cuando OTRA pestaña del mismo navegador subió la cola (evento `storage`): sus prendas ya salieron de `stock`
 * y esta pantalla tiene que descontarlas como si las hubiera subido ella. Un descarte no cuenta (lo descartado estaba
 * rechazado: la base no lo registró).
 */
export function ventasSubidasEntre(previa: readonly VentaEncolada[], actual: readonly VentaEncolada[]): VentaEncolada[] {
  const siguen = new Set(actual.map((v) => v.token));
  return previa.filter((v) => v.rechazo === null && !siguen.has(v.token));
}
