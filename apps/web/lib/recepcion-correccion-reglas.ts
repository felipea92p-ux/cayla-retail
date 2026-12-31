// Corregir lo que salió sin empezar de nuevo (cambio 1 de la prueba de «Llevar al stock», 2026-12-07; ficha en docs/milimetro/corregir-lo-que-salio.md).
// De 224 tandas se habían deshecho 16: casi siempre por la talla, el color o la plata, y quien corregía volvía a repartir todo desde cero y escribía «mal».
// Ahora se elige qué quedó mal con un toque y la tabla vuelve como estaba. Lógica pura: la base sigue siendo `corregir_salida` y `llevar_al_stock_ahora`.

import { costoComoTexto, type VarianteSeparada } from "./recepcion-conteo-reglas";
import type { PrendaRecepcion, TallaDeLaCategoria } from "./recepcion-envio-reglas";
import type { LineaDeSalida } from "./recepcion-salida-reglas";
import { borradorDeTallas, type BorradorTallas } from "./recepcion-tallas-reglas";
import { compararTallas } from "./tallas";

export type QueQuedoMal = "talla" | "color" | "cantidad" | "precio" | "otra-prenda" | "otra";

export const OPCIONES_DE_CORRECCION: readonly { clave: QueQuedoMal; etiqueta: string }[] = [
  { clave: "talla", etiqueta: "Talla" },
  { clave: "color", etiqueta: "Color" },
  { clave: "cantidad", etiqueta: "Cantidad" },
  { clave: "precio", etiqueta: "Precio o costo" },
  { clave: "otra-prenda", etiqueta: "Era otra prenda" },
  { clave: "otra", etiqueta: "Otra cosa" },
];

const ROTULO_OTRA = "Otra cosa: ";

/** Lo que se puede escribir en «Otra cosa»: con su rótulo no pasa de las 300 letras que acepta la base. */
export const MAXIMO_DETALLE = 300 - ROTULO_OTRA.length;

/** Lo que guarda `corregida_motivo` (la base pide de 3 a 300 letras): la opción elegida o, con «Otra cosa», lo escrito con su rótulo. `null`: falta escribirlo. */
export function motivoParaLaBase(que: QueQuedoMal, detalle: string): string | null {
  if (que !== "otra") return OPCIONES_DE_CORRECCION.find((o) => o.clave === que)!.etiqueta;
  const texto = detalle.trim();
  return texto.length >= 3 ? `${ROTULO_OTRA}${texto.slice(0, MAXIMO_DETALLE)}` : null;
}

/**
 * A dónde se vuelve: a la tabla ya escrita, directo a la confirmación (precio o costo) o, si era otra prenda, a elegir cuál. Si de ese modelo quedaban otras sin
 * llevar (`habiaMas`), cambiar de prenda cambiaría también las que sí eran: ahí se vuelve a la tabla.
 */
export function destinoDeLaCorreccion(que: QueQuedoMal, habiaMas = false): "tabla" | "precio" | "prenda" {
  return que === "precio" ? "precio" : que === "otra-prenda" && !habiaMas ? "prenda" : "tabla";
}

/**
 * Si la tabla que vuelve se guarda sola. Solo con precio o costo, donde las tallas estaban bien. Con lo demás, la tabla vuelve escrita pero sin guardar: la base la
 * dejó sin tallas (`corregir_salida`) y así sigue hasta que alguien la toque o la lleve. Si nadie lo hace, entra al cerrar sin tallas, nunca con las que se dijo que estaban mal.
 */
export function seGuardaAlVolver(que: QueQuedoMal): boolean {
  return que === "precio";
}

/**
 * El costo que la base soltó al deshacer por «Precio o costo» (ADR-0735 act. 2026-12-07), para decirlo en la confirmación y ofrecerlo: si lo malo era solo el precio de venta,
 * se usa con un toque. `antes`: lo que la confirmación proponía antes de deshacer (`undefined`: no se viene de corregir); `propone`: lo que propone ya releído; `casilla`:
 * lo que dice el campo. `null`: nada que decir (no cambió, no había, o la persona ya escribió).
 */
export function costoQueSeSolto(antes: number | null | undefined, propone: string, casilla: string): number | null {
  if (antes == null || casilla.trim() !== propone.trim() || costoComoTexto(antes) === propone.trim()) return null;
  return antes;
}

/** Con la talla o el color mal puestos el total está bien: solo se mueven de casilla. Ahí el pie de la tabla no ofrece cambiar lo contado (la prueba a ciegas casi lo cambia de 3 a 6). */
export function soloSeMueve(que: QueQuedoMal): boolean {
  return que === "talla" || que === "color";
}

/** La línea de la tabla que vuelve: dice qué hacer según lo que quedó mal. Mover son dos pasos y se dicen los dos: la tabla no resta sola de donde estaban. */
export function fraseDeLaTabla(que: QueQuedoMal, lineas: readonly LineaDeSalida[]): string {
  if (que === "cantidad") return "Corrige la cantidad y vuelve a llevar.";
  const unidades = lineas.reduce((a, l) => a + l.cantidad, 0);
  if (que === "otra-prenda") return `Reparte las que sí son; agrega ${unidades === 1 ? "la otra" : "las otras"}.`;
  if (que !== "talla" && que !== "color") return "Revisa y vuelve a llevar al stock.";
  const puestasEn = new Set(lineas.map((l) => l[que] ?? ""));
  if (puestasEn.size > 1) return "Quita las mal puestas y ponlas donde van.";
  const donde = [...puestasEn][0] || "ahí";
  return unidades === 1 ? `Quítala de ${donde} y ponla donde va.` : `Quítalas de ${donde} y ponlas donde van.`;
}

/** La bajada de «¿Qué quedó mal?»: lo que pasa con el stock al corregir. */
export function subtituloDeCorregir(prenda: string, unidades: number): string {
  return unidades === 1 ? `${prenda}: 1 sale del stock hasta que la lleves.` : `${prenda}: ${unidades.toLocaleString("es-PE")} salen del stock hasta que las lleves.`;
}

/** Corregir y cerrar sin volver a llevar deja las unidades fuera del stock: la prenda lo sigue diciendo mientras sea así. */
export function sinVolverAlStock(unidades: number): string {
  return `${unidades.toLocaleString("es-PE")} todavía no ${unidades === 1 ? "está" : "están"} en el stock`;
}

/** No se sabe si se imprimieron (se puede corregir desde la lista, después de recargar): se dice con «si». */
export const AVISO_ETIQUETAS = "Si imprimiste sus etiquetas, bótalas";

/** Se llevó al stock con el nombre de otra: lo que toca al volver. */
export const FRASE_ES_OTRA = "Elige la que sí es: lo contado pasa a ella.";

/**
 * Lo que la tabla trae escrito al volver: lo que seguía repartido más lo que salió, por variante. Si era otra prenda, lo que salió NO vuelve escrito: la tabla es de este modelo y
 * volver a ponerlo ahí sería repetir el error. Una tanda con dañadas no se puede deshacer, así que lo que sale no las trae.
 */
export function escritoAlVolver(que: QueQuedoMal, antes: readonly VarianteSeparada[], salidas: readonly LineaDeSalida[]): VarianteSeparada[] {
  if (que === "otra-prenda") return [...antes];
  const todas = new Map(antes.map((v) => [v.varianteId, { ...v }]));
  for (const l of salidas) {
    const ya = todas.get(l.varianteId);
    if (ya) ya.cantidad += l.cantidad;
    else todas.set(l.varianteId, { varianteId: l.varianteId, cantidad: l.cantidad, danadas: 0, solucion: null, talla: l.talla ?? null, color: l.color ?? null, codigo: null });
  }
  return [...todas.values()];
}

/** La tabla que vuelve: los colores que trae y todas las tallas de siempre. Los demás colores no van en cero (Felipe, 2026-12-29): esperan debajo del tablero, a un toque. */
export function tablaQueVuelve(prenda: Pick<PrendaRecepcion, "variantes">, ordenColores: readonly string[], categoria: readonly TallaDeLaCategoria[], variantes: readonly VarianteSeparada[]): BorradorTallas {
  const enBlanco = borradorDeTallas(prenda, ordenColores, categoria, null);
  const escrita = borradorDeTallas(prenda, ordenColores, categoria, variantes);
  return { ...escrita, tallas: [...new Set([...enBlanco.tallas, ...escrita.tallas])] };
}

/** Cómo estaba una parada de la prenda antes de corregir. */
export type FotoDeParada = { clave: string; cantidad: number; variantes: readonly VarianteSeparada[] };

/**
 * Cuál parada de la prenda recibió lo que volvió, cuando ya se releyó (`null`: todavía no). La base devuelve las unidades a la línea de la tanda, y la pantalla no sabe
 * cuál es: es la que creció. La que no estaba (todo había entrado) cuenta desde cero.
 */
export function paradaQueRecibio(antes: readonly FotoDeParada[], ahora: readonly { clave: string; cantidad: number }[], unidades: number): FotoDeParada | null {
  for (const p of ahora) {
    const previa = antes.find((a) => a.clave === p.clave);
    if (p.cantidad >= (previa?.cantidad ?? 0) + unidades) return previa ?? { clave: p.clave, cantidad: 0, variantes: [] };
  }
  return null;
}

/** La tanda dicha por color (en el orden del rollo de etiquetas) y, dentro de cada uno, las tallas de la chica a la grande. */
export function resumenDeLaTanda(lineas: readonly { cantidad: number; talla?: string | null; color?: string | null }[]): { color: string | null; tallas: { talla: string | null; cantidad: number }[] }[] {
  const porColor = new Map<string | null, Map<string | null, number>>();
  for (const l of lineas) {
    const tallas = porColor.get(l.color ?? null) ?? new Map<string | null, number>();
    tallas.set(l.talla ?? null, (tallas.get(l.talla ?? null) ?? 0) + l.cantidad);
    porColor.set(l.color ?? null, tallas);
  }
  return [...porColor]
    .sort(([a], [b]) => (a ?? "").localeCompare(b ?? "", "es"))
    .map(([color, tallas]) => ({
      color,
      tallas: [...tallas].sort(([a], [b]) => compararTallas(a ?? "", b ?? "")).map(([talla, cantidad]) => ({ talla, cantidad })),
    }));
}

/**
 * El aviso de esquina al cerrar la hoja de «ya está en el stock» (Felipe 2026-12-08: «tiene que salir flotante en la parte superior derecha como aviso
 * nada más y que se quite solo después de unos segundos, ya que es muy invasivo»). Antes era una franja fija sobre el contador, con cada talla y color en
 * una pastilla: con 9 colores ocupaba un tercio del panel. Ahora es una línea: cuántas, de qué prenda y en cuántos colores. El detalle lo tiene «Corregir».
 */
export function avisoDeLaTanda(nombre: string, unidades: number, lineas: readonly { cantidad: number; talla?: string | null; color?: string | null }[], danadas = 0): { texto: string; detalle: string } {
  const colores = resumenDeLaTanda(lineas.filter((l) => l.cantidad > 0)).filter((g) => g.color != null).length;
  const buenas = unidades - danadas;
  // Las dañadas van a la cuarentena de la sede: no se pueden vender, y el botón que se tocó tampoco las contaba («Llevar 5 al stock»).
  const aparte = danadas === 0 ? "" : danadas === 1 ? ". La dañada quedó aparte" : `. Las ${danadas.toLocaleString("es-PE")} dañadas quedaron aparte`;
  if (buenas <= 0 && danadas > 0) return { texto: danadas === 1 ? "La dañada quedó aparte" : `${danadas.toLocaleString("es-PE")} dañadas quedaron aparte`, detalle: `${nombre}: no ${danadas === 1 ? "entra" : "entran"} al stock` };
  const cuantas = `${buenas.toLocaleString("es-PE")} de ${nombre}`;
  return { texto: "Acaba de entrar al stock", detalle: `${colores > 1 ? `${cuantas}, en ${colores} colores` : cuantas}${aparte}` };
}
