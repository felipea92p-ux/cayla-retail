/**
 * El precio que una terminal escribe en la tabla de «Precios», con ALCANCE (Felipe 2026-12-24: «cambiar todo o solo una talla o color»;
 * ADR-0370, act. 2026-12-24).
 *
 * Desde el 2026-10-27 escribir en una casilla cambiaba toda la prenda: no había cómo vender solo el Negro a otro precio. La base ya sabía
 * hacerlo (`precios_sede_variante`, 2026-10-28) y solo Recibir lo usaba. Aquí vive la parte pura: qué casillas cambian al escribir, a cuánto
 * queda cada una y qué se manda a la base. Qué precio vale en cada tienda lo sigue decidiendo `fn_precio_en_sede`.
 *
 * LA TRAMPA QUE CUIDA. «Toda la prenda» y «un color» se guardan en dos lugares distintos, y el segundo gana: poner un precio NUEVO de la
 * prenda en la tienda borra los de color y talla, pero volver al de siempre no los toca. Por eso el plan compara talla por talla lo que se
 * VEÍA en la tabla con lo que quedaría, y quita lo que sobre: lo que se ve es lo que se cobra (lo prueba una propiedad, caso por caso).
 */

import { FRASE_PRECIO_CON_TOPE, MAX_PRECIO_PRENDA } from "./catalogo-topes";
import { listaDicha } from "./lista-dicha";
import { FRASE_BAJO_COSTO, cambioPrecioAqui, leerMonto, problemaPrecioAqui, quedaBajoElCosto, soles, type CambioPrecioAqui, type ExcepcionDeSede } from "./precio-sede-reglas";
import { nombreVariante, type NombresFicha } from "./variantes-ficha-reglas";

/** A qué alcanza lo que se escribe en una casilla. */
export type AlcancePrecio = "toda" | "color" | "talla";

/** Una variante guardada y activa de la prenda, con lo que esta regla mira de ella. */
export type TallaAqui = {
  id: string;
  colorCodigo: string | null;
  tallaId: string | null;
  /** El precio de la prenda GUARDADO de esta variante (`variantes.precio`). */
  precio: number;
  /** Lo que cuesta; null si esta cuenta no lo ve (la base lo rechaza igual). */
  costo: number | null;
  /** Vale S/ 0 en una categoría que lo admite: ninguna tienda le pone precio (ADR-0384). */
  obsequio: boolean;
};

/** Lo escrito y sin guardar: el precio de toda la prenda y, encima, el de cada variante que se cambió por color o por talla. */
export type EscritoAqui = { toda: string | null; porTalla: Readonly<Record<string, string>> };
export const NADA_ESCRITO: EscritoAqui = { toda: null, porTalla: {} };

const iguales = (a: number, b: number) => Math.abs(a - b) < 0.005;
const distintos = (xs: readonly (string | null)[]) => [...new Set(xs)];

/** Las opciones del selector, tras «Cambiar el precio de»: solo las que distinguen algo en esta prenda. Con una sola combinación, ninguna.
 *  «Todo» y no «Toda la prenda»: con tres opciones, esa no cabe en su cápsula a 375 px (medido el 2026-12-24). */
export function alcancesDePrecio(tallas: readonly TallaAqui[]): { clave: AlcancePrecio; etiqueta: string }[] {
  const porColor = distintos(tallas.map((t) => t.colorCodigo)).length > 1;
  const porTalla = distintos(tallas.map((t) => t.tallaId)).length > 1;
  if (!porColor && !porTalla) return [];
  return [
    { clave: "toda", etiqueta: "Todo" },
    ...(porColor ? [{ clave: "color" as const, etiqueta: "Un color" }] : []),
    ...(porTalla ? [{ clave: "talla" as const, etiqueta: "Una talla" }] : []),
  ];
}

/** Lo escrito después de teclear `texto` en la casilla de `id`. «Toda la prenda» reemplaza lo que hubiera por color o por talla. */
export function escribirPrecioAqui(escrito: EscritoAqui, alcance: AlcancePrecio, tallas: readonly TallaAqui[], id: string, texto: string): EscritoAqui {
  if (alcance === "toda") return { toda: texto, porTalla: {} };
  const tocada = tallas.find((t) => t.id === id);
  if (!tocada) return escrito;
  const alcanza = tallas.filter((t) => !t.obsequio && (alcance === "color" ? t.colorCodigo === tocada.colorCodigo : t.tallaId === tocada.tallaId));
  return { ...escrito, porTalla: { ...escrito.porTalla, ...Object.fromEntries(alcanza.map((t) => [t.id, texto])) } };
}

/** Lo que cobra hoy la tienda por esta variante: el suyo, el de la prenda en la tienda o el de la prenda (`fn_precio_en_sede`). */
export function precioHoyAqui(t: Pick<TallaAqui, "id" | "precio" | "obsequio">, propio: number | null, excepciones: ReadonlyMap<string, number>): number {
  return t.obsequio ? t.precio : (excepciones.get(t.id) ?? propio ?? t.precio);
}

/** Los precios por color y talla de cada tienda: tienda → variante → precio. */
export function excepcionesPorTienda(excepciones: readonly ExcepcionDeSede[] | null): Map<string, Map<string, number>> {
  const salida = new Map<string, Map<string, number>>();
  for (const e of excepciones ?? []) salida.set(e.ubicacionId, (salida.get(e.ubicacionId) ?? new Map<string, number>()).set(e.varianteId, e.precio));
  return salida;
}

/** Lo que se ve en la casilla: lo escrito para ella, lo escrito para toda la prenda o lo que cobra hoy. */
export function valorAqui(escrito: EscritoAqui, t: Pick<TallaAqui, "id">, hoy: number): string {
  return escrito.porTalla[t.id] ?? escrito.toda ?? hoy.toFixed(2);
}

export type PlanPrecioAqui = {
  /** Hay algo que guardar (o algo mal escrito que corregir). */
  hayCambio: boolean;
  /** El precio de la prenda entera en la tienda. */
  toda: CambioPrecioAqui;
  /** Variantes que quedan con un precio propio de su color o talla. */
  poner: { id: string; precio: number }[];
  /** Variantes que dejan de tenerlo y vuelven al de la prenda. */
  quitar: string[];
  /** Variantes con algo escrito que no es un monto. */
  invalidas: string[];
  /** Las que pasan a cobrarse a otro precio. */
  cambian: { id: string; antes: number; despues: number }[];
  /** A cuánto queda cada variante al guardar. */
  despues: ReadonlyMap<string, number>;
  /** Las que quedan con precio propio de su color o talla, para lo que se imprime y se avisa después. */
  excepciones: ReadonlyMap<string, number>;
};

export function planPrecioAqui(h: {
  escrito: EscritoAqui;
  tallas: readonly TallaAqui[];
  /** El precio propio vigente de la prenda en la tienda; null si vende al de la prenda. */
  propio: number | null;
  /** El precio de la prenda guardado, si todas sus variantes valen igual; si no, null. */
  general: number | null;
  /** Los precios vigentes por color y talla en la tienda. */
  excepciones: ReadonlyMap<string, number>;
}): PlanPrecioAqui {
  const toda = cambioPrecioAqui({ escrito: h.escrito.toda, propio: h.propio, general: h.general });
  const montoDeToda = h.escrito.toda === null ? null : leerMonto(h.escrito.toda);
  // Lo que queda en la base DESPUÉS de guardar el precio de la prenda y ANTES de tocar los de color y talla.
  const propioTras = toda.que === "poner" ? toda.precio : toda.que === "quitar" ? null : h.propio;
  const quedan = toda.que === "poner" ? new Map<string, number>() : h.excepciones;

  const poner: PlanPrecioAqui["poner"] = [];
  const quitar: string[] = [];
  const invalidas: string[] = [];
  const cambian: PlanPrecioAqui["cambian"] = [];
  const despues = new Map<string, number>();
  const excepciones = new Map<string, number>();
  for (const t of h.tallas) {
    const hoy = precioHoyAqui(t, h.propio, h.excepciones);
    if (t.obsequio) {
      despues.set(t.id, hoy);
      continue;
    }
    const suyo = h.escrito.porTalla[t.id];
    const meta = suyo !== undefined ? leerMonto(suyo) : (montoDeToda ?? hoy);
    if (meta === null) {
      invalidas.push(t.id);
      despues.set(t.id, hoy);
      continue;
    }
    const abajo = propioTras ?? t.precio;
    if (!iguales(meta, abajo)) excepciones.set(t.id, meta);
    if (!iguales(meta, quedan.get(t.id) ?? abajo)) {
      if (iguales(meta, abajo)) quitar.push(t.id);
      else poner.push({ id: t.id, precio: meta });
    }
    despues.set(t.id, meta);
    if (!iguales(meta, hoy)) cambian.push({ id: t.id, antes: hoy, despues: meta });
  }
  return { hayCambio: toda.que === "invalido" || invalidas.length > 0 || cambian.length > 0, toda, poner, quitar, invalidas, cambian, despues, excepciones };
}

/** Lo que se manda a la base, en orden: primero la prenda entera (que borra lo de color y talla), después lo de cada color o talla. */
export type PasoPrecioAqui =
  | { que: "poner-toda"; precio: number }
  | { que: "quitar-toda" }
  | { que: "poner-tallas"; precios: Record<string, number> }
  | { que: "quitar-talla"; id: string };

export function pasosPrecioAqui(plan: PlanPrecioAqui): PasoPrecioAqui[] {
  if (!plan.hayCambio) return [];
  return [
    ...(plan.toda.que === "poner" ? [{ que: "poner-toda" as const, precio: plan.toda.precio }] : []),
    ...(plan.toda.que === "quitar" ? [{ que: "quitar-toda" as const }] : []),
    ...(plan.poner.length > 0 ? [{ que: "poner-tallas" as const, precios: Object.fromEntries(plan.poner.map((p) => [p.id, p.precio])) }] : []),
    // Quitar va aparte y no como «ponle el mismo»: volver al precio de la prenda nunca se frena por el costo (ADR-0370, 2026-10-11).
    ...plan.quitar.map((id) => ({ que: "quitar-talla" as const, id })),
  ];
}

/** Un renglón de la hoja «Revisa y guarda». `antes` null = cambiaba según la talla. `dicho` va dentro de una frase. */
export type LineaPrecioAqui = { texto: string; dicho: string; antes: number | null; despues: number };

/** Los cambios agrupados como se piensan: toda la prenda, un color, una talla o, si no calza, la variante suelta. */
export function lineasPrecioAqui(plan: PlanPrecioAqui, tallas: readonly TallaAqui[], n: NombresFicha): LineaPrecioAqui[] {
  const vivas = tallas.filter((t) => !t.obsequio);
  const cambio = new Map(plan.cambian.map((c) => [c.id, c] as const));
  const linea = (grupo: readonly TallaAqui[], texto: string, dicho = texto): LineaPrecioAqui | null => {
    const cs = grupo.map((t) => cambio.get(t.id));
    const primero = cs[0];
    if (!primero || !cs.every((c) => c && iguales(c.despues, primero.despues))) return null;
    return { texto, dicho, antes: cs.every((c) => iguales(c!.antes, primero.antes)) ? primero.antes : null, despues: primero.despues };
  };
  const entera = linea(vivas, "Toda la prenda", "toda la prenda");
  if (entera) return [entera];

  const agrupar = (orden: readonly ("color" | "talla")[]) => {
    const salida: LineaPrecioAqui[] = [];
    const dichas = new Set<string>();
    for (const eje of orden) {
      const de = (t: TallaAqui) => (eje === "color" ? t.colorCodigo : t.tallaId);
      for (const valor of distintos(vivas.map(de))) {
        const grupo = vivas.filter((t) => de(t) === valor);
        if (grupo.some((t) => dichas.has(t.id))) continue;
        const nombreTalla = eje === "talla" ? n.talla(valor) || "única" : "";
        const l = eje === "color" ? linea(grupo, n.color(valor)) : linea(grupo, `Talla ${nombreTalla}`, `la talla ${nombreTalla}`);
        if (!l) continue;
        salida.push(l);
        for (const t of grupo) dichas.add(t.id);
      }
    }
    for (const t of vivas) {
      const l = dichas.has(t.id) ? null : linea([t], nombreVariante(t, n));
      if (l) salida.push(l);
    }
    return salida;
  };
  // Se dice con los menos renglones: la talla S/M de cuatro colores es un cambio, no cuatro.
  const porColor = agrupar(["color", "talla"]);
  const porTalla = agrupar(["talla", "color"]);
  return porTalla.length < porColor.length ? porTalla : porColor;
}

/** «Negro a S/ 59.90», «Arena a S/ 45.00 y Negro a S/ 59.90»; con más de tres, «8 variantes a otro precio». */
export function fraseDeLineas(lineas: readonly LineaPrecioAqui[], variantes: number): string {
  if (lineas.length > 3) return `${variantes} variantes a otro precio`;
  return listaDicha(lineas.map((l) => `${l.dicho} a ${soles(l.despues)}`));
}

/** Por qué no se puede guardar lo escrito (lo que la base rechazaría) y en qué casilla; `id` null = vale para toda la prenda. */
export function problemaDelPlan(
  plan: PlanPrecioAqui,
  tallas: readonly TallaAqui[],
  sede: string,
  general: number | null,
  /** Lo que cuesta la variante que MÁS cuesta: el piso del precio de toda la prenda. */
  costoMaximo: number | null,
): { texto: string; id: string | null } | null {
  if (!plan.hayCambio) return null;
  const deToda = problemaPrecioAqui(plan.toda, sede, general, costoMaximo);
  if (deToda) return { texto: deToda, id: null };
  const invalida = plan.invalidas[0];
  if (invalida !== undefined) return { texto: problemaPrecioAqui({ que: "invalido" }, sede, general, costoMaximo)!, id: invalida };
  for (const { id, precio } of plan.poner) {
    if (precio > MAX_PRECIO_PRENDA) return { texto: FRASE_PRECIO_CON_TOPE, id };
    if (quedaBajoElCosto(precio, tallas.find((t) => t.id === id)?.costo ?? null)) return { texto: FRASE_BAJO_COSTO, id };
  }
  return null;
}
