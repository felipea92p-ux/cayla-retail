// Cambios conectado con las pantallas vecinas (spike 2026-09-26, `docs/maquetas/cambios-mejoras-2026-09/`).
// Lógica pura, sin DOM ni Supabase, para que la pantalla solo pinte:
//   · qué buscar después de leer un código con la cámara (la etiqueta de una prenda o el QR de una boleta);
//   · qué salidas ofrecer cuando la talla elegida no está en esta sede (traslado, apartado, pedido no atendido);
//   · el texto del ticket del cambio que se le manda a la clienta por WhatsApp.
// Nada de esto mueve stock ni dinero: los accesos llevan a la pantalla que sí lo hace, con lo elegido ya puesto.

import { guionDeLaPistola } from "./escaner-guion";
import { nombreCortoSede, type SedeConStock } from "./stock-por-sede";

/**
 * Lo que se busca en Cambios después de una lectura de la pistola o de la cámara. La etiqueta de la prenda trae su código tal cual
 * («CMS-0001-NEG-M»), y la búsqueda de ventas ya lo entiende. El QR de una boleta o factura electrónica es el de SUNAT
 * (`RUC|03|B004|00000031|…`, `textoQrSunat`): de ahí sale «B004-31», que es como se busca una boleta.
 *
 * La pistola de Trujillo escribe el guion como apóstrofo (teclado en español, `guionDeLaPistola`): Vender y el paso «Reemplazo» lo
 * corrigen al comparar en el navegador, pero esta búsqueda sale al servidor y allí la comparación es exacta, así que se corrige
 * aquí, antes de salir. Solo se llama con LECTURAS (nunca con lo tecleado), y ningún código de CAYLA lleva un apóstrofo de verdad.
 */
export function busquedaDesdeLectura(crudo: string): string {
  const texto = guionDeLaPistola(crudo.trim());
  const partes = texto.split("|");
  if (partes.length >= 4 && /^\d{11}$/.test(partes[0]!) && /^(01|03)$/.test(partes[1]!)) {
    const serie = partes[2]!.trim().toUpperCase();
    const numero = Number(partes[3]);
    if (/^[A-Z0-9]{4}$/.test(serie) && Number.isInteger(numero) && numero > 0) return `${serie}-${numero}`;
  }
  return texto;
}

/**
 * Lo que abre una LECTURA (la pistola o la cámara) en Cambios y Devoluciones (Felipe 2026-10-09: «sí, ábrelo directo si es
 * una sola venta»). Si la búsqueda trajo UNA sola compra, se entra directo a ella, con la prenda leída ya marcada si se
 * puede cambiar o devolver (`puede`); si no se puede, o lo leído era la boleta, se entra sin nada marcado y el paso de las
 * prendas dice por qué sí o por qué no — igual que al llegar con `?item=`. Con dos compras o ninguna: `null`, la lista se
 * queda para que la persona elija. Lo tecleado a mano nunca pasa por aquí.
 */
export function abrirDesdeLectura<L extends { ventaId: string; ventaItemId: string; coincideConBusqueda: boolean }>(
  lineas: readonly L[],
  puede: (linea: L) => boolean,
): { venta: L[]; lineaId: string | null } | null {
  if (new Set(lineas.map((l) => l.ventaId)).size !== 1) return null;
  const leida = lineas.find((l) => l.coincideConBusqueda);
  return { venta: [...lineas], lineaId: leida && puede(leida) ? leida.ventaItemId : null };
}

/**
 * ¿El campo de búsqueda debe quedar con el foco, esperando la pistola, sin que nadie lo toque? (Felipe 2026-12-15: «debe estar esperando el
 * escaneo en todo momento, como en punto de venta».) Sí mientras se ve la búsqueda; no con el flujo de un cambio abierto (tiene sus propios
 * campos) ni con la cámara encima, y no con pantalla táctil: sin pistola, el foco solo abriría el teclado del teléfono.
 */
export function elEscanerEsperaSolo(e: { hayFlujo: boolean; hayCamara: boolean; tactil: boolean }): boolean {
  return !e.hayFlujo && !e.hayCamara && !e.tactil;
}

export type SedeConId = { id: string; nombre: string };

/** Una sede donde sí hay la prenda elegida, con su id (para prellenar el traslado) y cuántas hay. */
export type SedeOrigen = { id: string; sede: string; cantidad: number };

/**
 * Las sedes desde donde se podría pedir la prenda, de más a menos. `stockOtrasSedes` trae nombres cortos
 * («AQP»), no ids (`agruparStockPorSede`); se cruzan con la lista de sedes por ese mismo nombre corto. Una sede que no
 * se puede identificar no se ofrece: mejor una salida menos que un traslado prellenado con la sede equivocada.
 */
export function sedesDeOrigen(otrasSedes: readonly SedeConStock[], sedes: readonly SedeConId[]): SedeOrigen[] {
  const idPorNombre = new Map(sedes.map((s) => [nombreCortoSede(s.nombre), s.id]));
  return otrasSedes.flatMap((o) => {
    const id = idPorNombre.get(o.sede);
    return id && o.cantidad > 0 ? [{ id, sede: o.sede, cantidad: o.cantidad }] : [];
  });
}

/**
 * El traslado prellenado (`/inventario/mover`, ADR-0101): de la sede que tiene la prenda a esta, una unidad. El origen
 * por URL solo lo respeta un líder (la página lo ignora para una integrante, que siempre despacha desde su sede); por eso
 * la pantalla solo ofrece el enlace a quien puede usarlo.
 */
export function hrefPedirTraslado(origenId: string, destinoId: string, varianteId: string, cantidad: number): string {
  const p = new URLSearchParams({ origen: origenId, destino: destinoId, variante: varianteId, cantidad: String(Math.max(1, cantidad)) });
  return `/inventario/mover?${p}`;
}

/** Lo que la clienta se lleva escrito del cambio: qué devolvió, qué se llevó y la diferencia. El resumen no es comprobante de SUNAT:
 *  si el cambio emitió los suyos (ADR-0671: la nota de crédito y el comprobante nuevo), los nombra; si no, lo dice, para que nadie
 *  tome el resumen por una boleta. */
export function textoTicketCambio(t: {
  operacion: string;
  comprobante: string | null;
  devolvio: string;
  sellevo: string;
  diferencia: number;
  sede: string;
  /** Los documentos que emitió el cambio, ya nombrados («Boleta B005-000301», «Nota de crédito BC05-000012»). Vacío o ausente: ninguno. */
  documentos?: readonly string[];
}): string {
  const diferencia =
    t.diferencia === 0
      ? "Sin diferencia de precio"
      : t.diferencia > 0
        ? `Pagaste S/\u00a0${t.diferencia.toFixed(2)} de diferencia`
        : `Te devolvimos S/\u00a0${(-t.diferencia).toFixed(2)}`;
  return [
    `Hola, este es el resumen de tu cambio en CAYLA ${t.sede}:`,
    `Cambio N.º ${t.operacion}${t.comprobante ? ` · de la ${t.comprobante}` : ""}`,
    `Devolviste: ${t.devolvio}`,
    `Te llevaste: ${t.sellevo}`,
    diferencia,
    t.documentos && t.documentos.length > 0 ? `Comprobantes: ${t.documentos.join(" · ")}` : "(Resumen del cambio, no es un comprobante de pago.)",
  ].join("\n");
}
