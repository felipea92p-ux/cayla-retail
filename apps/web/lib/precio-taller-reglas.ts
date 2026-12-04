// El precio del Taller (ADR-0733, actividad 1): a cuánto le entrega el Taller cada modelo a las tiendas, y la cuenta de su sugerido.
//
// EL PROBLEMA. El Taller fija ese precio a mano («lo que costó, más un margen ligero») y Felipe pidió que el sistema lo proponga al terminar
// cada orden (2026-12-04). La gente del Taller lo hace desde el teléfono y sin conocer el sistema: la hoja muestra un número y un botón para
// usarlo; la cuenta va detrás del «?».
//
// LA CUENTA (decisiones de Felipe del 2026-12-04):
//   material   = lo que costó cada prenda de ESTA orden (tela, avíos y servicios de afuera, entre las buenas: `producciones.costo_unitario`);
//   gasto fijo = la planilla y los gastos del Taller de su último período cerrado, repartidos entre las prendas de UN MES NORMAL (no las de ese
//                mes: un mes flojo no encarece las prendas; NIC 2 párr. 13);
//   sugerido   = (material + gasto fijo) × (1 + margen), redondeado HACIA ARRIBA al sol (el Taller cobra en soles enteros; medido en producción).
//   Margen de arranque: 10 %.
// Sin costo de la orden no hay sugerido. Sin gasto del Taller o sin mes normal, sale el sugerido sin gasto fijo y la hoja dice qué falta.
//
// La base guarda el precio y lo que vio quien lo fijó (`fijar_precio_taller`); la cuenta vive aquí, como `precio_venta_sugerido` en Compras.

import { cts } from "./cuenta-de-precio";
import type { CampoDeGuia } from "./guia-campos";
import { leerMontoPlata } from "./monto-plata-reglas";
import { claveTexto } from "./nombres-parecidos";
import { MAX_MOTIVO_CAMBIO } from "./orden-pagina-reglas";

export const RPC_PRECIO_TALLER_CONTEXTO = "fn_precio_taller_contexto";
export const RPC_FIJAR_PRECIO_TALLER = "fijar_precio_taller";
/** El margen con que arranca el sugerido si la base no trae otro (Felipe, 2026-12-04). */
export const MARGEN_INICIAL_PCT = 10;
/** El tope de la base (`precios_taller.precio < 100000`). */
const PRECIO_MAXIMO = 100_000;
const MES_NORMAL_MAXIMO = 100_000;

export type GastoDelMes = { monto: number; planilla: number | null; gastos: number; desde: string; hasta: string };
export type PrecioVigente = { precio: number; fecha: string; motivo: string | null };
export type CobradoAntes = { modelos: number; min: number; max: number; promedio: number };
export type CobranAfuera = { prendas: number; promedio: number };

/** Lo que `fn_precio_taller_contexto` le da a la hoja y a la tarjeta. */
export type ContextoPrecioTaller = {
  produccionId: string;
  productoId: string;
  referencia: string;
  categoria: string | null;
  terminada: boolean;
  esMuestra: boolean;
  buenas: number | null;
  costoMaterial: number | null;
  prendasMesNormal: number | null;
  margenPct: number;
  gastoMes: GastoDelMes | null;
  vigente: PrecioVigente | null;
  antes: CobradoAntes | null;
  afuera: CobranAfuera | null;
};

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const txt = (v: unknown): string | null => (typeof v === "string" ? v : null);
const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** Lee lo que devolvió la base. Lo que no tiene la forma esperada, `null`: la hoja dice que no pudo leerlo, no inventa un precio. */
export function leerContextoPrecioTaller(crudo: unknown): ContextoPrecioTaller | null {
  const o = obj(crudo);
  const produccionId = txt(o?.produccion_id);
  const productoId = txt(o?.producto_id);
  if (!o || !produccionId || !productoId) return null;
  const g = obj(o.gasto_mes);
  const gMonto = num(g?.monto);
  const v = obj(o.vigente);
  const vPrecio = num(v?.precio);
  const a = obj(o.antes);
  const af = obj(o.afuera);
  const aMin = num(a?.min);
  const aMax = num(a?.max);
  const afPromedio = num(af?.promedio);
  return {
    produccionId,
    productoId,
    referencia: txt(o.referencia) ?? "",
    categoria: txt(o.categoria),
    terminada: o.terminada === true,
    esMuestra: o.es_muestra === true,
    buenas: num(o.buenas),
    costoMaterial: num(o.costo_material),
    prendasMesNormal: num(o.prendas_mes_normal),
    margenPct: num(o.margen_pct) ?? MARGEN_INICIAL_PCT,
    gastoMes: g && gMonto !== null ? { monto: gMonto, planilla: num(g.planilla), gastos: num(g.gastos) ?? 0, desde: txt(g.desde) ?? "", hasta: txt(g.hasta) ?? "" } : null,
    vigente: v && vPrecio !== null ? { precio: vPrecio, fecha: txt(v.fecha) ?? "", motivo: txt(v.motivo) } : null,
    antes: a && aMin !== null && aMax !== null ? { modelos: num(a.modelos) ?? 0, min: aMin, max: aMax, promedio: num(a.promedio) ?? aMin } : null,
    afuera: af && afPromedio !== null ? { prendas: num(af.prendas) ?? 0, promedio: afPromedio } : null,
  };
}

/** «S/ 28» si es entero; «S/ 11.40» si tiene céntimos. Con espacio que no se parte: a 375 px «S/» nunca queda solo al final de una línea. */
export function solesTaller(n: number): string {
  const entero = cts(n) % 100 === 0;
  const cifras = (entero ? Math.round(n) : n).toLocaleString("en-US", { minimumFractionDigits: entero ? 0 : 2, maximumFractionDigits: entero ? 0 : 2 });
  return `S/ ${cifras}`;
}

export type Sugerido = {
  /** En soles enteros. `null` = sin costo de la orden no se puede sugerir. */
  precio: number | null;
  material: number | null;
  /** Gasto del Taller por prenda, al céntimo. `null` = falta el gasto del mes o el mes normal. */
  gastoFijo: number | null;
  margenPct: number;
  mesNormal: number | null;
  /** Qué le falta a la cuenta, en orden: el costo de la orden, el gasto del Taller (planilla), o cuántas prendas son un mes normal. */
  falta: "costo" | "gasto" | "mes_normal" | null;
};

/**
 * La cuenta del sugerido, en céntimos enteros (ni un céntimo de coma flotante: «Dinero exacto»). `mesNormal` es lo que la persona acaba de
 * escribir en la hoja, si la base todavía no lo tenía; si no, el de la base.
 */
export function calcularSugerido(ctx: Pick<ContextoPrecioTaller, "costoMaterial" | "gastoMes" | "prendasMesNormal" | "margenPct">, mesNormal: number | null = null): Sugerido {
  const mes = mesNormal ?? ctx.prendasMesNormal;
  const margenPct = ctx.margenPct;
  const material = ctx.costoMaterial;
  const gastoFijoCts = ctx.gastoMes && mes && mes > 0 ? Math.round(cts(ctx.gastoMes.monto) / mes) : null;
  const falta = material === null ? "costo" : ctx.gastoMes === null ? "gasto" : !mes ? "mes_normal" : null;
  if (material === null) return { precio: null, material, gastoFijo: gastoFijoCts === null ? null : gastoFijoCts / 100, margenPct, mesNormal: mes, falta };
  const baseCts = cts(material) + (gastoFijoCts ?? 0);
  // (base en céntimos) × (10000 + margen en centésimas de punto) da diezmilésimas de céntimo; al sol entero, hacia arriba.
  const numerador = baseCts * (10_000 + Math.round(margenPct * 100));
  const precio = Math.floor((numerador + 999_999) / 1_000_000);
  return { precio: precio > 0 ? precio : null, material, gastoFijo: gastoFijoCts === null ? null : gastoFijoCts / 100, margenPct, mesNormal: mes, falta };
}

const pct = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} %`;
const prendas = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "prenda" : "prendas"}`;

/** El «?» del sugerido: la cuenta en palabras, con los números de esta orden. */
export function textoDeLaCuenta(s: Sugerido): string {
  if (s.material === null) return "Todavía no se puede sugerir: la orden no tiene costo.";
  const partes = [`Costo de esta orden ${solesTaller(s.material)}`];
  if (s.gastoFijo !== null && s.mesNormal) partes.push(`más el gasto del Taller ${solesTaller(s.gastoFijo)} por prenda (un mes normal de ${prendas(s.mesNormal)})`);
  partes.push(`más ${pct(s.margenPct)}, redondeado al sol.`);
  const cuenta = partes.join(", ");
  if (s.falta === "gasto") return `${cuenta} Falta el gasto del Taller: no hay planilla cerrada del Taller, así que el sugerido sale sin él.`;
  if (s.falta === "mes_normal") return `${cuenta} Falta cuántas prendas cose el Taller en un mes normal, así que el sugerido sale sin el gasto del Taller.`;
  return cuenta;
}

/** Los datos que acompañan al precio en la hoja: el que rige hoy (si ya hay uno: quien entra a «Cambiar» parte de ahí), el sugerido, lo que el Taller
 *  cobró antes en la categoría y lo de afuera. Un par sin dato no va. */
export function paresDelPrecio(ctx: Pick<ContextoPrecioTaller, "categoria" | "antes" | "afuera" | "vigente">, s: Sugerido): { clave: string; nombre: string; valor: string }[] {
  const en = ctx.categoria ? ` en ${ctx.categoria}` : "";
  const pares: { clave: string; nombre: string; valor: string }[] = [];
  if (ctx.vigente) pares.push({ clave: "hoy", nombre: "Hoy", valor: solesTaller(ctx.vigente.precio) });
  if (s.precio !== null) pares.push({ clave: "sugerido", nombre: "Sugerido", valor: solesTaller(s.precio) });
  if (ctx.antes) {
    const { min, max } = ctx.antes;
    pares.push({ clave: "antes", nombre: `Antes${en}`, valor: cts(min) === cts(max) ? solesTaller(min) : `${solesTaller(min)} a ${solesTaller(max)}` });
  }
  if (ctx.afuera) pares.push({ clave: "afuera", nombre: `Afuera${en}`, valor: `${solesTaller(ctx.afuera.promedio)} en promedio` });
  return pares;
}

/** El precio que escribió la persona, o `null` si todavía no se entiende. Lee igual que todo campo de plata (`leerMontoPlata`: «28», «28,50»). */
export function leerPrecio(texto: string): number | null {
  const n = leerMontoPlata(texto);
  return n === null ? null : Math.round(n * 100) / 100;
}

/** Lo que dice el campo del precio. `null` = la base lo aceptaría. */
export function problemaDelPrecio(texto: string): string | null {
  if (texto.trim() === "") return "Escribe el precio por prenda.";
  const n = leerPrecio(texto);
  if (n === null) return "No se entiende el precio: escríbelo así, 28 o 28.50.";
  if (n <= 0) return "El precio tiene que ser mayor que cero.";
  if (n >= PRECIO_MAXIMO) return "Ese precio es demasiado alto: revisa las cifras.";
  return null;
}

/** El modelo ya tiene precio y el escrito es otro: la base pide motivo (`precio_cambio_sin_motivo`). */
export function pideMotivo(vigente: PrecioVigente | null, precio: number | null): boolean {
  return vigente !== null && precio !== null && cts(precio) !== cts(vigente.precio);
}

/** El porqué de un cambio de precio: obligatorio y de hasta 300 letras, como todo motivo de cambio en Producción. */
export function problemaDelMotivo(motivo: string): string | null {
  // Un motivo hecho solo de caracteres que no se ven (U+200B pegado de WhatsApp) es un motivo vacío: la base lo limpia con `fn_sin_invisibles`.
  if (claveTexto(motivo) === "") return "Cuenta por qué cambia el precio.";
  if (motivo.trim().length > MAX_MOTIVO_CAMBIO) return `El motivo es muy largo: hasta ${MAX_MOTIVO_CAMBIO} letras.`;
  return null;
}

/** Cuántas prendas cose el Taller en un mes normal, escrito como «700» o «1,200». `null` si no es un entero de 1 a 100,000.
 *  El espacio no separa miles: «700 800» pegado de dos celdas no es 700800, es algo que no se entiende (regla «pegado de celdas»). */
export function leerMesNormal(texto: string): number | null {
  const t = texto.trim();
  if (!/^(\d{1,3}([.,]\d{3})+|\d+)$/.test(t)) return null;
  const n = Number(t.replace(/[.,]/g, ""));
  return Number.isSafeInteger(n) && n >= 1 && n <= MES_NORMAL_MAXIMO ? n : null;
}

/** El mes normal se pregunta una vez y no es obligatorio: sin él, el sugerido sale sin el gasto del Taller. Solo se queja de lo que no se entiende. */
export function problemaDelMesNormal(texto: string): string | null {
  if (texto.trim() === "") return null;
  return leerMesNormal(texto) === null ? "Escribe cuántas prendas, de 1 a 100,000." : null;
}

export type EleccionPrecio = {
  precio: string;
  /** Se pregunta solo si la base no lo tiene. */
  preguntaMes: boolean;
  mes: string;
  /** Hay precio vigente y el escrito es otro. */
  conMotivo: boolean;
  motivo: string;
  responsableListo: boolean;
};

/** La guía de foco de la hoja (ADR-0284): el precio, el mes normal si se pregunta, el porqué si cambia y quién lo fija. */
export function camposDelPrecio(e: EleccionPrecio): CampoDeGuia[] {
  const problemaPrecio = problemaDelPrecio(e.precio);
  const problemaMes = problemaDelMesNormal(e.mes);
  const problemaMotivo = problemaDelMotivo(e.motivo);
  return [
    { id: "precio", nombre: "Precio por prenda", requerido: true, hecho: problemaPrecio === null, pendiente: problemaPrecio ?? "Escribe el precio por prenda." },
    ...(e.preguntaMes
      ? [{ id: "mes", nombre: "Prendas de un mes normal", requerido: false, sugerido: true, hecho: e.mes.trim() !== "" && problemaMes === null, pendiente: problemaMes ?? "Escribe cuántas prendas cose el Taller en un mes normal." }]
      : []),
    ...(e.conMotivo ? [{ id: "motivo", nombre: "Por qué cambia", requerido: true, hecho: problemaMotivo === null, pendiente: problemaMotivo ?? "Cuenta por qué cambia el precio." }] : []),
    { id: "quien", nombre: "Quién lo fija", requerido: true, hecho: e.responsableListo, pendiente: "Elige quién fija el precio." },
  ];
}

/** La hoja se abre sola al guardar una orden de lote en el almacén (una muestra no va a las tiendas; «ya estaban registradas» no entra de nuevo). */
export function abrePrecioAlGuardar(o: { esMuestra: boolean; yaEstaba: boolean }): boolean {
  return !o.esMuestra && !o.yaEstaba;
}

/** El aviso al guardar. */
export function textoPrecioGuardado(referencia: string, precio: number, cambio: boolean): string {
  return cambio ? `Precio de ${referencia}: ${solesTaller(precio)} por prenda` : `${referencia} ya tenía ese precio: ${solesTaller(precio)} por prenda`;
}

/** La tarjeta de la orden: el precio vigente del modelo o «Sin precio», y qué hacer. */
export function tarjetaDelPrecio(ctx: Pick<ContextoPrecioTaller, "vigente">): { valor: string; pie: string | null; accion: string } {
  if (!ctx.vigente) return { valor: "Sin precio", pie: "Las tiendas todavía no saben a cuánto lo reciben.", accion: "Poner precio" };
  return { valor: `${solesTaller(ctx.vigente.precio)} por prenda`, pie: ctx.vigente.motivo ? `Último cambio: ${ctx.vigente.motivo}` : null, accion: "Cambiar" };
}

// ---------- Actividad 2: lo que sale del Taller lleva su precio ----------
//
// La base frena la caja si lleva un modelo del Taller sin precio (`traslado_sin_precio_taller`) y guarda en cada línea el precio y el costo
// real (`transferencia_items_taller`). Aquí vive lo que el formulario y el detalle hacen con eso: el formulario lo avisa en la línea, con
// «Poner precio», antes de que la base lo rechace (Felipe 2026-12-04: «se frena y lo pone ahí»).

export const RPC_TALLER_PRECIOS_PARA_ENVIAR = "fn_taller_precios_para_enviar";
export const RPC_TRASLADO_PRECIOS_TALLER = "fn_traslado_precios_taller";
/** La pista con que la base frena una caja del Taller que lleva un modelo sin precio. */
export const PISTA_SIN_PRECIO_TALLER = "traslado_sin_precio_taller";

/** Un modelo que cosió el Taller y tiene prendas en su almacén. `precio` es nulo si no tiene o si quien mira no ve costos. */
export type ModeloParaEnviar = {
  productoId: string;
  referencia: string;
  tienePrecio: boolean;
  precio: number | null;
  /** La orden desde la que se pone el precio (la última de lote ya guardada en el almacén). */
  produccionId: string | null;
  variantes: string[];
};
/** Lo que el formulario de traslado sabe del precio del Taller. `null` = no sale del Taller o no se pudo leer: la pantalla no frena nada y la base frena igual. */
export type PreciosParaEnviar = { puedeFijar: boolean; modelos: ModeloParaEnviar[] };

export function leerPreciosParaEnviar(crudo: unknown): PreciosParaEnviar | null {
  const o = obj(crudo);
  if (!o || o.es_taller !== true || !Array.isArray(o.modelos)) return null;
  const modelos: ModeloParaEnviar[] = [];
  for (const m of o.modelos) {
    const x = obj(m);
    const productoId = txt(x?.producto_id);
    if (!x || !productoId) continue;
    modelos.push({
      productoId,
      referencia: txt(x.referencia) ?? "Este modelo",
      tienePrecio: x.tiene_precio === true,
      precio: num(x.precio),
      produccionId: txt(x.produccion_id),
      variantes: Array.isArray(x.variantes) ? x.variantes.filter((v): v is string => typeof v === "string") : [],
    });
  }
  return { puedeFijar: o.puede_fijar === true, modelos };
}

/** El modelo del Taller de una prenda del formulario; `null` si el Taller no la cosió o no se sabe. */
export function modeloDelTaller(precios: PreciosParaEnviar | null, varianteId: string): ModeloParaEnviar | null {
  if (!precios || !varianteId) return null;
  return precios.modelos.find((m) => m.variantes.includes(varianteId)) ?? null;
}

/** El modelo de la línea, si es del Taller y todavía no tiene precio: así la caja no sale. */
export function faltaPrecioDelTaller(precios: PreciosParaEnviar | null, varianteId: string): ModeloParaEnviar | null {
  const m = modeloDelTaller(precios, varianteId);
  return m && !m.tienePrecio ? m : null;
}

/** La primera línea que no puede salir por falta de precio del Taller (para llevar el cursor ahí), o `null`. */
export function primeraLineaSinPrecio(precios: PreciosParaEnviar | null, lineas: { varianteId: string }[]): number | null {
  const i = lineas.findIndex((l) => faltaPrecioDelTaller(precios, l.varianteId) !== null);
  return i < 0 ? null : i;
}

/** Lo que dice la línea. Quien no puede fijar el precio sabe a quién pedírselo. */
export function textoSinPrecioDelTaller(puedeFijar: boolean): string {
  return puedeFijar ? "Este modelo todavía no tiene precio del Taller." : "Este modelo todavía no tiene precio del Taller: pídeselo a quien lleva Producción.";
}

/** El precio junto a la cantidad de la línea, en la misma frase: «1 de 13, a S/ 31 cada una». */
export function textoPrecioDeLinea(precio: number): string {
  return `a ${solesTaller(precio)} cada una`;
}

/** Lo que el detalle de un traslado muestra del precio del Taller. `totalCosto` nulo: no lo ve, o a alguna prenda le falta el costo de su orden. */
export type PreciosDelTraslado = { veCosto: boolean; totalPrecio: number; totalCosto: number | null };

export function leerPreciosDelTraslado(crudo: unknown): PreciosDelTraslado | null {
  const o = obj(crudo);
  const total = num(o?.total_precio);
  if (!o || total === null) return null;
  return { veCosto: o.ve_costo === true, totalPrecio: total, totalCosto: num(o.total_costo) };
}

/**
 * La frase del detalle: lo que vale la caja al precio del Taller y, a quien ve los costos del Taller, lo que le costó. El costo de una orden es
 * su tela, sus avíos y sus servicios de afuera; el sueldo y el local del Taller se ven aparte, por mes (ADR-0400 d.5, ADR-0597). Sin decirlo,
 * «vale S/ 128, le costó S/ 86» se lee como un margen que el Taller no tiene.
 */
export function textoPrecioDelTraslado(p: PreciosDelTraslado): string {
  const vale = `Al precio del Taller, la caja vale ${solesTaller(p.totalPrecio)}.`;
  if (!p.veCosto) return vale;
  return p.totalCosto === null
    ? `${vale} A alguna prenda le falta el costo de su orden.`
    : `${vale} Al Taller le costó ${solesTaller(p.totalCosto)}, sin contar su gente ni su local.`;
}
