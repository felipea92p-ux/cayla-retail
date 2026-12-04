// Los avíos salen del estante al anotar el Habilitado (ADR-0732, decisión de Felipe del 2026-12-03; migración 20261203212000).
//
// El problema: hasta hoy los botones, las etiquetas y los cierres de una orden salían del estante recién al cerrarla («Pasar al stock»). Mientras
// tanto el estante del Taller decía que seguían ahí, aunque ya estaban cosidos en las prendas: otra orden los contaba como libres y la compra
// llegaba tarde. Ahora salen cuando el Taller anota «Terminé» del Habilitado, que es cuando de verdad se juntan con la prenda.
//
// Esta lib hace dos cosas, las dos puras (sin React):
// 1. ANTES de guardar, cuenta lo que va a salir, con la misma regla que la base (`retail.fn_produccion_avios_meta` y `fn_produccion_avios_al_dia`),
//    para que la hoja lo diga en una línea. Es un aviso: no cambia qué se puede confirmar. Si el estante no alcanza, la base igual anota y lo que
//    falte se completa después (con el Habilitado siguiente o al cerrar la orden).
// 2. DESPUÉS de guardar, lee lo que la base dice que salió (la clave `avios` de `anotar_termine_con_tela`) y arma la frase del aviso de éxito.
//
// La regla de la meta (la misma de la base): por cada avío, la suma de sus filas de la orden de «consumo por prenda × prendas habilitadas», contando
// solo las del color de la fila si el avío tiene color. Si se cuenta entero (unidad, cono, par, docena), hacia arriba; si no, a 3 decimales. Lo que
// sale es la meta menos lo que la orden ya usó de ese avío, solo si la meta subió con lo que se anota, y nunca más de lo que hay en el estante.

import { cantidadConUnidad, type FasePagina, type InsumoPagina, type LineaPagina } from "./orden-pagina-reglas";
import { listaDicha } from "./lista-dicha";

/** Las unidades que no se parten (`retail.fn_unidad_se_cuenta_entera`): un botón no sale en mitades. */
const UNIDADES_ENTERAS = new Set(["unidad", "cono", "par", "docena"]);

export function seCuentaEntera(unidad: string): boolean {
  return UNIDADES_ENTERAS.has(unidad);
}

/** Quita el ruido de coma flotante (1,1 × 10 = 11,000000000000002) antes de redondear: la base hace la cuenta exacta. */
const limpio = (n: number) => Math.round(n * 1e6) / 1e6;

/** El redondeo de la base: hacia arriba si la unidad se cuenta entera; si no, a 3 decimales. */
export function redondearMeta(n: number, unidad: string): number {
  const x = limpio(n);
  return seCuentaEntera(unidad) ? Math.ceil(x) : Math.round(x * 1000) / 1000;
}

/** Lo que va a salir de un avío al anotar: `sale` del estante y lo que `falta` en el estante (se completa después). */
export type AvioQueSale = { insumoId: string; nombre: string; unidad: string; sale: number; falta: number };

/** Lo que se anota en la hoja: las prendas buenas por talla y color (las con falla no pasan al Habilitado ni llevan su kit). */
type Anotada = { variante_id: string; cantidad: number };

/**
 * Lo que va a salir del estante si se anotan `anotadas` en la fase `fase`. Vacío si la fase no es el Habilitado del Taller o si no hay avíos
 * declarados. `lineas` dice el color de cada talla y color de la orden; `fase.porVariante[].hechas` es lo habilitado hasta hoy (neto de lo deshecho).
 */
export function aviosQueSalen(
  insumos: readonly InsumoPagina[],
  lineas: readonly Pick<LineaPagina, "varianteId" | "colorCodigo">[],
  fase: Pick<FasePagina, "clave" | "quien" | "porVariante">,
  anotadas: readonly Anotada[]
): AvioQueSale[] {
  if (fase.clave !== "habilitado" || fase.quien !== "taller") return [];
  const avios = insumos.filter((i) => i.tipo === "avio");
  if (avios.length === 0) return [];

  const colorDe = new Map(lineas.map((l) => [l.varianteId, l.colorCodigo] as const));
  const antes = new Map<string, number>();
  const despues = new Map<string, number>();
  for (const v of fase.porVariante) antes.set(v.varianteId, v.hechas);
  for (const v of fase.porVariante) despues.set(v.varianteId, v.hechas);
  for (const a of anotadas) despues.set(a.variante_id, (despues.get(a.variante_id) ?? 0) + Math.max(a.cantidad, 0));

  // Las habilitadas de un color (o de todos, si la fila del avío no tiene color).
  const habilitadas = (porVariante: Map<string, number>, color: string | null) => {
    let n = 0;
    for (const [varianteId, hechas] of porVariante) if (color === null || colorDe.get(varianteId) === color) n += hechas;
    return n;
  };

  // Un avío puede tener una fila por color: se suman en una sola meta, como en la base (el libro de insumos no sabe de colores).
  const porInsumo = new Map<string, InsumoPagina[]>();
  for (const a of avios) porInsumo.set(a.insumoId, [...(porInsumo.get(a.insumoId) ?? []), a]);

  const salida: AvioQueSale[] = [];
  for (const [insumoId, filas] of porInsumo) {
    const base = filas[0];
    const meta = (porVariante: Map<string, number>) =>
      redondearMeta(
        filas.reduce((s, f) => s + f.consumoPorPrenda * habilitadas(porVariante, f.colorCodigo), 0),
        base.unidad
      );
    const metaAntes = meta(antes);
    const metaDespues = meta(despues);
    // Lo usado y el saldo vienen repetidos en cada fila del mismo avío: se toman una vez.
    const usado = Math.max(...filas.map((f) => f.usado));
    if (metaDespues <= metaAntes || usado >= metaDespues) continue;
    const necesita = limpio(metaDespues - usado);
    const hay = Math.max(base.saldo, 0);
    const toma = Math.min(necesita, hay);
    const sale = seCuentaEntera(base.unidad) ? Math.floor(limpio(toma)) : Math.round(toma * 1000) / 1000;
    const falta = limpio(necesita - sale);
    if (sale > 0 || falta > 0) salida.push({ insumoId, nombre: base.nombre, unidad: base.unidad, sale, falta });
  }
  return salida.sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** La línea corta de la hoja (como mucho 8 palabras con un nombre de una palabra) y lo que explica su «?». */
export type LineaDeAvios = { tono: "info" | "atencion"; texto: string; explicacion: string };

/** «20 und de Botón», o «5 und de Botón, faltan 15 und» si el estante no alcanza. */
function itemDe(a: AvioQueSale): string {
  const sale = `${cantidadConUnidad(a.sale, a.unidad)} de ${a.nombre}`;
  if (a.falta <= 0) return sale;
  return a.sale > 0 ? `${sale}, faltan ${cantidadConUnidad(a.falta, a.unidad)}` : `nada de ${a.nombre}, faltan ${cantidadConUnidad(a.falta, a.unidad)}`;
}

/** La línea de la hoja del Habilitado, o null si no sale nada. Con un faltante va en tono de atención; nunca bloquea. */
export function lineaDeAvios(avios: readonly AvioQueSale[]): LineaDeAvios | null {
  if (avios.length === 0) return null;
  const faltan = avios.filter((a) => a.falta > 0);
  const explicacion =
    `Al anotar el Habilitado salen del estante los avíos de estas prendas: ${listaDicha(avios.map(itemDe))}.` +
    (faltan.length > 0 ? " Lo que falta en el estante no frena nada: sale con el Habilitado que sigue o al cerrar la orden." : "");
  if (faltan.length === 0) {
    const texto = avios.length === 1 ? `Salen del estante ${cantidadConUnidad(avios[0].sale, avios[0].unidad)} de ${avios[0].nombre}` : `Salen del estante ${avios.length} avíos`;
    return { tono: "info", texto, explicacion };
  }
  const texto = faltan.length === 1 ? `Faltan ${cantidadConUnidad(faltan[0].falta, faltan[0].unidad)} de ${faltan[0].nombre} en el estante` : `Faltan ${faltan.length} avíos en el estante`;
  return { tono: "atencion", texto, explicacion };
}

/** Lo que la base dice que salió de cada avío al anotar (`anotar_termine_con_tela`, clave `avios`). */
export type AvioSalido = { insumoId: string; nombre: string; unidad: string; salio: number; falto: number };

const numeroDe = (x: unknown) => {
  const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
  return Number.isFinite(n) ? n : 0;
};

/** Lee la clave `avios` de la respuesta. Lo que no se entiende se descarta: el aviso de éxito nunca se cae por esto. */
export function leerAviosDelEnvio(json: unknown): AvioSalido[] {
  if (!json || typeof json !== "object") return [];
  const crudo = (json as Record<string, unknown>).avios;
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((x): AvioSalido[] => {
    if (!x || typeof x !== "object") return [];
    const r = x as Record<string, unknown>;
    const nombre = typeof r.nombre === "string" && r.nombre.trim() !== "" ? r.nombre : null;
    if (!nombre) return [];
    const salio = Math.max(numeroDe(r.cantidad), 0);
    const falto = Math.max(numeroDe(r.falto), 0);
    if (salio <= 0 && falto <= 0) return [];
    return [{ insumoId: typeof r.insumo_id === "string" ? r.insumo_id : "", nombre, unidad: typeof r.unidad === "string" ? r.unidad : "unidad", salio, falto }];
  });
}

/** «Salieron del estante 20 und de Botón; faltaron 15 und de Etiqueta», para el aviso de éxito. null si no se movió nada. */
export function fraseDeAviosSalidos(avios: readonly AvioSalido[]): string | null {
  const salieron = avios.filter((a) => a.salio > 0).map((a) => `${cantidadConUnidad(a.salio, a.unidad)} de ${a.nombre}`);
  const faltaron = avios.filter((a) => a.falto > 0).map((a) => `${cantidadConUnidad(a.falto, a.unidad)} de ${a.nombre}`);
  if (salieron.length === 0 && faltaron.length === 0) return null;
  if (faltaron.length === 0) return `Salieron del estante ${listaDicha(salieron)}`;
  if (salieron.length === 0) return `Faltaron en el estante ${listaDicha(faltaron)}`;
  return `Salieron del estante ${listaDicha(salieron)}; faltaron ${listaDicha(faltaron)}`;
}

/** Lo que volvió al estante al deshacer: la tela, los avíos o los dos. null si no volvió nada. */
export function fraseDeLoQueVolvio({ tela, avios }: { tela: boolean; avios: boolean }): string | null {
  if (tela && avios) return "La tela y los avíos volvieron al estante";
  if (tela) return "La tela volvió al estante";
  if (avios) return "Los avíos volvieron al estante";
  return null;
}

/**
 * El detalle del aviso de éxito de «Terminé», en frases y sin «·» (regla «Separar sin punto», ADR-0716): «OP-000012 de Pantalón Lía (3 con falla).
 * Usaste 33 m de Drill. Salieron del estante 20 und de Botón». `conFalla` solo se dice si también hubo buenas (si no, ya lo dice el título).
 */
export function detalleDelTermine({
  numeroTexto,
  referencia,
  conFalla,
  usaste,
  avios,
}: {
  numeroTexto: string;
  referencia: string;
  conFalla: number;
  usaste: string | null;
  avios: readonly AvioSalido[];
}): string {
  const cabeza = `${numeroTexto} de ${referencia}${conFalla > 0 ? ` (${conFalla} con falla)` : ""}`;
  return [cabeza, usaste, fraseDeAviosSalidos(avios)].filter((x): x is string => x !== null && x !== "").join(". ");
}

/** El detalle del aviso de éxito de «Deshacer»: el número de la orden y, si volvió algo al estante, qué. */
export function detalleDelDeshacer(numeroTexto: string, vuelta: { tela: boolean; avios: boolean }): string {
  const volvio = fraseDeLoQueVolvio(vuelta);
  return volvio ? `${numeroTexto}. ${volvio}` : numeroTexto;
}
