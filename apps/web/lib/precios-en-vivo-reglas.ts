// Reglas puras de `usePreciosEnVivo.ts`, aparte por la misma razón que `stock-en-vivo-reglas.ts`: el hook importa
// `@/lib/supabase/client`, y esa cadena no se prueba con Vitest. Lo puro se prueba acá. Al final va también la regla de qué pantallas
// rehace el marco cuando cambia el catálogo (`refrescaConElCatalogo`, de `components/PreciosEnVivo.tsx`).
//
// EL PROBLEMA (Felipe, 2026-10-08): con Vender abierta, cambió el precio de una prenda y le quitó una etiqueta de
// descuento desde otra pestaña, y la caja siguió mostrando el precio y el descuento de antes. Vender lee el catálogo
// y las campañas UNA vez al abrir; el stock ya se relee cada 10 s (`useStockEnVivo`), el precio no. La base nunca
// cobró mal —`registrar_venta` rechaza con `venta_precio_cambiado` o `venta_campana_no_vigente`—, pero la cajera se
// enteraba al cobrar, con el cliente delante, y tenía que recargar.

import { conCampanas, esDescuentoDeCampana, type CampanaLinea } from "./vender-reglas";
import type { FilaOfertaDeMonto, OfertaDeGrupoDeVariante } from "./ofertas-de-grupo";

/** Lo releído de la base: el precio de etiqueta de cada prenda y la campaña que rige hoy por prenda. `campanas` es
 *  `null` si esa lectura falló: la pantalla se queda con las campañas que ya mostraba (nunca las borra por un error). */
export type PreciosReleidos = {
  precios: Map<string, number>;
  campanas: Map<string, CampanaLinea> | null;
  /** Las prendas cuyo precio de `precios` es el de ESTA tienda (precio propio, Felipe 2026-10-09). Ausente: no se sabe y cada
   *  prenda conserva su marca. */
  propios?: Set<string> | null;
  /** Las ofertas de grupo y los montos de hoy (ADR-0655). Ausente o `null`: no se leyeron y la caja se queda con las que tenía. */
  ofertas?: OfertasReleidas | null;
};

/** Las ofertas de grupo (por prenda) y los montos de hoy en la tienda, con una firma que cambia si cambia cualquiera de los dos. */
export type OfertasReleidas = {
  grupo: Readonly<Record<string, OfertaDeGrupoDeVariante>>;
  monto: readonly FilaOfertaDeMonto[];
  firma: string;
};

/** La firma de unas ofertas: igual para las mismas ofertas, leídas en cualquier orden. Con ella la caja sabe si un 3x2 o un monto se activó,
 *  cambió o se retiró desde que abrió la pantalla (antes solo se enteraba al cobrar, con `venta_grupo_omitido`). */
export function firmaDeOfertas(grupo: Readonly<Record<string, OfertaDeGrupoDeVariante>>, monto: readonly FilaOfertaDeMonto[]): string {
  const g = Object.keys(grupo)
    .sort()
    .map((v) => {
      const o = grupo[v];
      return [v, o.reglaId, o.tipo, o.lleva, o.paga, o.monto, o.porcentaje, o.agrupa, o.modeloId].join(":");
    });
  const m = [...monto]
    .map((f) => JSON.stringify([f.regla_id, f.escalones, f.ahorro_en, f.cuenta, [...(f.variantes ?? [])].sort(), [...(f.excluidas ?? [])].sort()]))
    .sort();
  return JSON.stringify([g, m]);
}

/**
 * ¿Hay que bajar otra vez la lista de campañas de la tienda? (ADR-0758). La caja la bajaba entera cada 10 s (en el Aniversario,
 * 2.518 filas y ~420 KB por vuelta) aunque nadie hubiera tocado una campaña. Ahora pregunta primero su firma (`campanas_firma`) y
 * solo se salta la lista si es la MISMA de la última lectura buena. Sin firma (la base todavía no la tiene, o la pregunta falló),
 * sin firma recordada o sin lista todavía, se baja siempre: más lento, nunca viejo.
 *
 * Solo las campañas: esa firma no dice nada de los 3x2, de los montos ni de los precios propios, que se siguen leyendo en cada
 * vuelta mientras la caja pregunta por su cuenta.
 */
export function hayQueReleerCampanas(firmaRecordada: string | null, firma: string | null, hayLista: boolean): boolean {
  return !hayLista || firma === null || firmaRecordada === null || firma !== firmaRecordada;
}

/**
 * Qué firma recordar después de bajar la lista. La firma se pide ANTES de la lista; si algo cambió en medio y después volvió
 * exacto (poner y quitar la misma etiqueta), la firma siguiente coincidiría con la recordada y la caja se quedaría con la lista
 * intermedia. Por eso se pide otra DESPUÉS de la lista y solo se recuerda si las dos coinciden (la misma regla que
 * `huellaParaRecordar` del stock): si no, `null`, y la próxima vuelta la baja de nuevo.
 */
export function firmaParaRecordar(antes: string | null, despues: string | null): string | null {
  return antes !== null && antes === despues ? antes : null;
}

/**
 * Qué relee la caja en un latido del pulso (ADR-0758). El pulso trae la versión del catálogo y la LLAVE de campañas (`fn_campanas_llave`),
 * que a diferencia de la firma de antes cambia con todo lo que mueve las cuatro listas de la caja: las campañas, los 3x2, los montos y
 * los precios propios (y con el catálogo, el día y las funciones que las arman). Por eso con la misma llave no se baja ninguna.
 *   · `precios`: el precio de etiqueta de cada prenda, solo si subió la versión del catálogo (o todavía no se leyó).
 *   · `listas`: las cuatro listas, solo si cambió la llave. `llaveRecordada` es `null` hasta que las cuatro se leyeron bien con ella:
 *     si una lectura falla, la próxima vuelta lo intenta de nuevo.
 */
export function queReleerConElPulso(v: {
  version: number;
  versionRecordada: number | null;
  hayPrecios: boolean;
  llave: string;
  llaveRecordada: string | null;
}): { precios: boolean; listas: boolean } {
  return { precios: !v.hayPrecios || v.version !== v.versionRecordada, listas: v.llave !== v.llaveRecordada };
}

function mismaCampana(a: CampanaLinea | null | undefined, b: CampanaLinea | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.etiquetaId === b.etiquetaId && a.pct === b.pct && a.nombre === b.nombre;
}

/** ¿Dos lecturas dicen lo mismo? Evita repintar la grilla entera cada 10 s cuando nadie tocó nada. */
export function mismosPrecios(a: PreciosReleidos, b: PreciosReleidos): boolean {
  if (a.precios.size !== b.precios.size) return false;
  for (const [k, v] of a.precios) if (b.precios.get(k) !== v) return false;
  if ((a.ofertas?.firma ?? null) !== (b.ofertas?.firma ?? null)) return false;
  if (a.campanas === null || b.campanas === null) return a.campanas === b.campanas;
  if (a.campanas.size !== b.campanas.size) return false;
  for (const [k, v] of a.campanas) if (!mismaCampana(v, b.campanas.get(k))) return false;
  return true;
}

/** Las prendas de la grilla y del buscador con el precio y la campaña de AHORA. Una prenda que la lectura no trajo
 *  conserva su precio (no se inventa un 0); sin campañas releídas, conserva la suya. Devuelve el MISMO arreglo si nada
 *  cambió, para no recalcular lo que depende de él. */
export function conPreciosAlDia<V extends { varianteId: string; precio: number; campana?: CampanaLinea | null; precioDeSede?: boolean }>(
  variantes: V[],
  releido: PreciosReleidos | null,
): V[] {
  if (!releido) return variantes;
  let cambio = false;
  const nuevas = variantes.map((v) => {
    const precio = releido.precios.get(v.varianteId) ?? v.precio;
    const campana = releido.campanas ? (releido.campanas.get(v.varianteId) ?? null) : (v.campana ?? null);
    const precioDeSede = releido.propios ? releido.propios.has(v.varianteId) : v.precioDeSede;
    if (precio === v.precio && mismaCampana(campana, v.campana) && Boolean(precioDeSede) === Boolean(v.precioDeSede)) return v;
    cambio = true;
    return { ...v, precio, campana, precioDeSede };
  });
  return cambio ? nuevas : variantes;
}

type LineaDelTicket = {
  claveLinea: string;
  varianteId: string;
  referencia: string;
  precioUnitario: number;
  descuentoUnitario: number;
  razonDescuento: string;
  razonDescuentoOtro: string;
  argumentoDescuento: string;
  campana?: CampanaLinea | null;
  prendaLibre?: unknown;
};

/**
 * El ticket que ya está armado, con el precio y la campaña de AHORA — lo que la base va a exigir al cobrar.
 * · Línea sin descuento o con el de campaña: toma el precio nuevo y su campaña se re-evalúa (`conCampanas`, la misma
 *   regla que al retomar un ticket en espera). Va en `cambiaron` si su total por unidad cambió.
 * · Línea con un descuento puesto a mano o el de una proforma: NO se toca su precio. Ese descuento es un monto que
 *   alguien decidió sobre el precio de antes; recalcularlo en silencio podría cobrarle al cliente más de lo prometido.
 *   Va en `porRevisar`: la cajera la quita y la vuelve a agregar (la base la rechazaría igual).
 * · «Prenda sin registrar»: su precio lo puso la caja, no el catálogo; no se toca.
 * Devuelve el MISMO carrito si nada cambió.
 */
export function ticketConPreciosAlDia<L extends LineaDelTicket>(
  carrito: L[],
  releido: PreciosReleidos,
): { carrito: L[]; cambiaron: string[]; porRevisar: string[] } {
  const cambiaron: string[] = [];
  const porRevisar: string[] = [];
  let cambio = false;
  const nuevo = carrito.map((l) => {
    if (l.prendaLibre) return l;
    const precio = releido.precios.get(l.varianteId);
    const precioCambio = precio !== undefined && precio !== l.precioUnitario;
    const conDescuentoAMano = l.descuentoUnitario > 0 && !esDescuentoDeCampana(l);
    if (conDescuentoAMano) {
      if (precioCambio) porRevisar.push(l.referencia);
      // Sin cambio de precio, la campaña igual se re-evalúa: `conCampanas` respeta el descuento a mano mayor.
      if (!releido.campanas) return l;
    }
    const conPrecio = precioCambio && !conDescuentoAMano ? { ...l, precioUnitario: precio } : l;
    const campanas = releido.campanas ?? new Map(l.campana ? [[l.varianteId, l.campana] as const] : []);
    const [linea] = conCampanas([conPrecio], campanas);
    const antes = l.precioUnitario - l.descuentoUnitario;
    const ahora = linea.precioUnitario - linea.descuentoUnitario;
    if (antes !== ahora) cambiaron.push(l.referencia);
    if (linea.precioUnitario === l.precioUnitario && linea.descuentoUnitario === l.descuentoUnitario && mismaCampana(linea.campana, l.campana) && linea.razonDescuento === l.razonDescuento) {
      return l;
    }
    cambio = true;
    return linea;
  });
  return { carrito: cambio ? nuevo : carrito, cambiaron, porRevisar };
}

// ---- El refresco del marco (`components/PreciosEnVivo.tsx`) ------------------------------------------------------------------------

/**
 * Las pantallas que el marco NO rehace cuando cambia el catálogo o una campaña. Va la raíz de la ruta: cubre todo lo que cuelga de ella.
 *
 * POR QUÉ FINANZAS. `<PreciosEnVivo />` rehace la pantalla abierta cada vez que sube la versión del catálogo, y esa versión sube unas
 * 294 veces al día: con un precio, pero también con un costo, una foto o un código de barras. En Finanzas nadie vende ni mira precios de
 * etiqueta, y sus pantallas son de las más caras de armar (cada una rearma el libro diario): rehacerlas con cada foto era pagar esa
 * cuenta por nada (ADR-0786: el 2026-12-30 las lecturas de Finanzas acumuladas dejaron la base sin responder). Lo que alguna tome del catálogo o de las campañas (un
 * costo, el reporte de campañas) ya no se pone al día solo mientras la pantalla está abierta: se lee al entrar a ella.
 *
 * QUÉ PASA AHÍ. El refresco no se pierde: queda debiéndose y se hace UNA vez al salir a otra pantalla, por muchos cambios que hubiera
 * (`PreciosEnVivo`). Hace falta porque «atrás» dibuja la copia que el navegador guardó de la pantalla anterior (y un enlace también,
 * antes de los 30 s de `staleTimes`): sin ese refresco, Productos o Existencias volverían con el precio de antes y nada los pondría al
 * día. Con él se ponen al día además los contadores del menú y las reglas del precio sugerido, que viajan en el marco.
 *
 * CÓMO SUMAR OTRA RUTA. Solo si se comprobó que nada de lo que muestra depende del catálogo ni de las campañas: se agrega su raíz aquí
 * y en la prueba «de todas las pantallas del menú…» de `precios-en-vivo-reglas.test.ts`, que hoy exige que sean solo las de Finanzas.
 * Vender, Apartar y todo lo que muestre un precio no entran nunca.
 */
const SIN_REHACER_CON_EL_CATALOGO: readonly string[] = ["/finanzas"];

/** ¿El marco rehace esta pantalla cuando cambia el catálogo o una campaña? Recibe la ruta sin la consulta (`/finanzas/resumen`). */
export function refrescaConElCatalogo(pathname: string): boolean {
  return !SIN_REHACER_CON_EL_CATALOGO.some((ruta) => pathname === ruta || pathname.startsWith(`${ruta}/`));
}
