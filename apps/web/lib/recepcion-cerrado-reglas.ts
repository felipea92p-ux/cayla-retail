import { CAUSAS_FALTANTE, CAUSAS_SOBRANTE, textoCausa, VALOR_OTRO, type CategoriaDeLinea, type DetalleEnvio, type DiferenciaEnvio, type RecibidoEnvio } from "./recepcion-envio-reglas";
import { nombreDeTipo, type ObservacionDeEnvio } from "./observaciones-envio-reglas";
import { claveDe, contadasDe, loQueEntroPorPrenda, paraDespues, prendasAnotadasDe, textoPrendas, type CierreDelEnvio, type LineaParaContar, type ParaDespues, type PrendaQueEntro } from "./recepcion-conteo-reglas";
import { textoDanadasAparte } from "./recepcion-modelos-reglas";
import type { SalidaDelEnvio } from "./recepcion-salida-reglas";

// El envío ya cerrado (ADR-0781): qué quedó por terminar, qué no cuadró, de qué imprimir y qué pasó con él, dicho de a una fila por prenda. Cómo se ve, en
// `EnvioCerrado.tsx` y `mesa/`. Nada de esto decide si algo entra al stock: eso ya pasó en la base.

export type FilaDelCerrado = {
  clave: string;
  nombre: string;
  marca: string | null;
  categoria: CategoriaDeLinea | null;
  /** Para dibujar su foto; `null` si todavía no es una prenda del catálogo. */
  productoId: string | null;
};

/** Algo que se contó y todavía no está en el stock. */
export type PorHacer = FilaDelCerrado & { falta: string; cantidad: number; pendiente: ParaDespues; linea: LineaParaContar | null };

const FALTA: Record<ParaDespues["tipo"], string> = { separar: "Falta decir cuál es", detalle: "Faltan sus tallas", crear: "Falta crearla" };

export function porHacer(lineas: readonly LineaParaContar[]): PorHacer[] {
  const linea = new Map(lineas.map((l) => [l.clave, l]));
  return paraDespues(lineas).map((p) => {
    const l = linea.get(p.linea);
    const suyo = p.tipo === "separar" ? null : p.pendiente;
    return {
      clave: `${p.tipo}:${suyo?.id ?? p.linea}`,
      nombre: suyo?.producto?.nombre ?? suyo?.descripcion ?? l?.categoria?.nombre ?? "Sin categoría",
      marca: l?.marca?.nombre ?? null,
      categoria: l?.categoria ?? null,
      productoId: suyo?.producto?.id ?? null,
      falta: FALTA[p.tipo],
      cantidad: p.cantidad,
      pendiente: p,
      linea: l ?? null,
    };
  });
}

/** Lo que faltó o vino de más, con lo que se contestó al cerrar. */
export type LoQueNoCuadro = FilaDelCerrado & {
  tipo: DiferenciaEnvio["tipo"];
  cantidad: number;
  /** «No vino», «Otro: «la caja llegó abierta»». */
  causa: string;
  /** Qué pasa con eso: la misma ayuda que se lee al elegir la causa. */
  despues: string | null;
  /** No llegó ni una: va en «No llegaron». */
  nadaLlego: boolean;
  linea: LineaParaContar | null;
};

function consecuencia(d: DiferenciaEnvio): string | null {
  if (!d.causa) return null;
  // «Otro» de menos lo asume CAYLA; de más, no tiene una (Felipe 2026-11-16).
  if (d.causa === VALOR_OTRO) return d.tipo === "faltante" ? "Lo asume CAYLA." : null;
  return [...CAUSAS_FALTANTE, ...CAUSAS_SOBRANTE].find((c) => c.valor === d.causa)?.ayuda ?? null;
}

/** La prenda de una línea: la que anotó Compras o la única que se contó en ella. Con varias no hay una sola, y se dice su categoría. */
function prendaDeLaLinea(l: LineaParaContar): { nombre: string; productoId: string | null } | null {
  const anotada = prendasAnotadasDe(l)[0];
  if (anotada) return { nombre: anotada.nombre, productoId: anotada.productoId };
  const contadas = new Map<string, string | null>();
  for (const n of l.conteo?.prendasEnStock ?? []) contadas.set(n, null);
  for (const p of l.conteo?.pendientes ?? []) {
    const nombre = p.producto?.nombre ?? p.descripcion;
    if (nombre) contadas.set(nombre, p.producto?.id ?? null);
  }
  const [unica, otra] = [...contadas];
  return unica && !otra ? { nombre: unica[0], productoId: unica[1] } : null;
}

/** Una fila por línea que no cuadró: primero lo que falta y después lo que vino de más. `idDe`: el id de una prenda que ya entró, por su nombre. */
export function loQueNoCuadro(diferencias: readonly DiferenciaEnvio[] | null, lineas: readonly LineaParaContar[], idDe: (nombre: string) => string | null = () => null): LoQueNoCuadro[] {
  const porClave = new Map(lineas.map((l) => [l.clave, l]));
  const filas = (diferencias ?? [])
    .filter((d) => d.cantidad > 0)
    .map((d): LoQueNoCuadro => {
      const clave = claveDe({ despachoItemId: d.despachoItemId, extraPosicion: d.extra ?? 0 });
      const l = porClave.get(clave) ?? null;
      const prenda = l && prendaDeLaLinea(l);
      const dicha = textoCausa(d.causa) ?? "Sin decir qué pasó";
      return {
        clave: `${d.tipo}:${clave}`,
        tipo: d.tipo,
        cantidad: d.cantidad,
        nombre: prenda?.nombre ?? l?.categoria?.nombre ?? d.categoria ?? "Sin categoría",
        marca: l?.marca?.nombre ?? d.marca,
        categoria: l?.categoria ?? null,
        productoId: prenda ? (prenda.productoId ?? idDe(prenda.nombre)) : null,
        causa: d.nota ? `${dicha}: «${d.nota}»` : dicha,
        despues: consecuencia(d),
        nadaLlego: d.tipo === "faltante" && !!l && contadasDe(l) === 0,
        linea: l,
      };
    });
  return [...filas.filter((f) => f.tipo === "faltante"), ...filas.filter((f) => f.tipo === "sobrante")];
}

/** «−9» o «+7». */
export const conSigno = (f: Pick<LoQueNoCuadro, "tipo" | "cantidad">): string => `${f.tipo === "faltante" ? "−" : "+"}${f.cantidad.toLocaleString("es-PE")}`;

/** Con el sello, qué quedó: lo que entró, o por qué no entró nada. */
export function textoDelCerrado(c: { prendas: number; modelos: number; danadas?: number }, porTerminar: number): string {
  // Las dañadas no están «en el stock»: se dicen aparte, igual que en la hoja de cierre.
  const danadas = Math.min(c.danadas ?? 0, c.prendas);
  const buenas = c.prendas - danadas;
  if (buenas > 0) return `${textoPrendas(buenas)} de ${c.modelos === 1 ? "1 modelo" : `${c.modelos.toLocaleString("es-PE")} modelos`}${danadas > 0 ? ` y ${textoDanadasAparte(danadas)}` : ""}.`;
  if (danadas > 0) return `Ninguna a la venta: ${textoDanadasAparte(danadas)}.`;
  return porTerminar > 0 ? `${textoPrendas(porTerminar)} por terminar.` : "No entró ninguna prenda.";
}

/** Las categorías del envío, una vez cada una y en su orden: con ellas se junta y se dibuja lo que entró. */
export function categoriasDelCerrado(lineas: readonly LineaParaContar[]): { clave: string; categoria: CategoriaDeLinea }[] {
  const vistas = new Map<string, CategoriaDeLinea>();
  for (const l of lineas) if (l.categoria && !vistas.has(l.categoria.id)) vistas.set(l.categoria.id, l.categoria);
  return [...vistas].map(([clave, categoria]) => ({ clave, categoria }));
}

/** Las líneas del envío por las que entró una prenda: de ahí salen lo que anotó Compras y sus notas. */
export function lineasDeLoQueEntro(recibidos: readonly Pick<RecibidoEnvio, "despachoItemId" | "extra" | "prenda" | "productoId">[] | null, lineas: readonly LineaParaContar[], y: { prenda: string; productoId: string | null }): LineaParaContar[] {
  const suyas = new Set((recibidos ?? []).filter((r) => (y.productoId ? r.productoId === y.productoId : r.prenda?.trim() === y.prenda)).map((r) => claveDe({ despachoItemId: r.despachoItemId, extraPosicion: r.extra ?? 0 })));
  return lineas.filter((l) => suyas.has(l.clave));
}

const llano = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("es");

/** Lo escrito en el buscador contra el nombre, la categoría y la marca de cada fila. */
export function buscarEnElCerrado<T extends FilaDelCerrado>(filas: readonly T[], texto: string): T[] {
  const q = llano(texto);
  return q ? filas.filter((f) => llano(`${f.nombre} ${f.categoria?.nombre ?? ""} ${f.marca ?? ""}`).includes(q)) : [...filas];
}

/** La primera fila de cada causa lleva el «?» que dice qué pasa con eso; las demás no lo repiten. */
export function conSuAyuda<T extends Pick<LoQueNoCuadro, "clave" | "causa" | "despues">>(filas: readonly T[]): ReadonlySet<string> {
  const dichas = new Set<string>();
  return new Set(filas.filter((f) => f.despues && !dichas.has(f.despues) && dichas.add(f.despues)).map((f) => f.clave));
}

// ---- Elegir de qué imprimir la etiqueta ----------------------------------------------------------------------------------------------

/** Lo que se puede etiquetar: cada prenda que entró, con su foto y su categoría. */
export const prendasParaEtiquetar = <C>(recibidos: Parameters<typeof loQueEntroPorPrenda>[0], yaEntro: readonly { prenda: string; productoId: string | null; categoria: string | null }[], categoriaDe: (nombre: string | null) => C | null) =>
  loQueEntroPorPrenda(recibidos).map((p) => {
    const y = yaEntro.find((x) => x.prenda === p.nombre);
    return { ...p, productoId: y?.productoId ?? null, categoria: categoriaDe(y?.categoria ?? null) };
  });

/** Cuántas etiquetas salen de cada variante. Lo que no está, sale entero: una por prenda que entró. */
export type EtiquetasElegidas = Readonly<Record<string, number>>;

const salen = (c: { varianteId: string; cantidad: number }, e: EtiquetasElegidas): number => Math.min(c.cantidad, Math.max(0, e[c.varianteId] ?? c.cantidad));

export const etiquetasDe = (p: Pick<PrendaQueEntro, "combinaciones">, e: EtiquetasElegidas): number => p.combinaciones.reduce((a, c) => a + salen(c, e), 0);

/** Las etiquetas elegidas (`/etiquetas-de-precio?unidades=…&envio=…`); sin ninguna, `null`. */
export function urlDeLasEtiquetas(despachoId: string, prendas: readonly Pick<PrendaQueEntro, "combinaciones">[], e: EtiquetasElegidas = {}): { href: string; etiquetas: number } | null {
  const lineas = prendas.flatMap((p) => p.combinaciones.map((c) => ({ id: c.varianteId, n: salen(c, e) }))).filter((l) => l.n > 0);
  if (lineas.length === 0) return null;
  return { href: `/etiquetas-de-precio?unidades=${lineas.map((l) => `${l.id}:${l.n}`).join(",")}&envio=${encodeURIComponent(despachoId)}`, etiquetas: lineas.reduce((a, l) => a + l.n, 0) };
}

/** Todas las de una prenda, o ninguna. */
export const ponerEtiquetas = (e: EtiquetasElegidas, p: Pick<PrendaQueEntro, "combinaciones">, todas: boolean): EtiquetasElegidas => ({ ...e, ...Object.fromEntries(p.combinaciones.map((c) => [c.varianteId, todas ? c.cantidad : 0])) });

/** «Negro, M»: la talla y el color de una etiqueta. Sin ninguno de los dos, «Única». */
export const combinacionDicha = (c: { talla: string | null; color: string | null }): string => [c.color?.trim(), c.talla?.trim()].filter(Boolean).join(", ") || "Única";

// ---- Lo que pasó con el envío --------------------------------------------------------------------------------------------------------

export type HechoDelEnvio = { clave: string; que: string; /** Lo que alguien escribió. */ nota: string | null; quien: string | null; cuando: string };

/** De lo último a lo primero. */
export function historialDelEnvio(p: {
  detalle: Pick<DetalleEnvio, "despachadoEn" | "despachadoPor" | "abiertoEn" | "abiertoPor" | "cerradoEn" | "cerradoPor" | "nota" | "notaRecepcion">;
  salidas: readonly SalidaDelEnvio[];
  cierres: readonly CierreDelEnvio[];
  observaciones: readonly ObservacionDeEnvio[];
}): HechoDelEnvio[] {
  const { detalle: d } = p;
  const hechos: (Omit<HechoDelEnvio, "cuando"> & { cuando: string | null })[] = [
    { clave: "salio", que: "Salió el envío", nota: d.nota, quien: d.despachadoPor, cuando: d.despachadoEn },
    { clave: "abierto", que: "Se empezó a recibir", nota: null, quien: d.abiertoPor, cuando: d.abiertoEn },
    ...p.salidas.map((s) => ({ clave: `salida:${s.id}`, que: `${textoPrendas(s.unidades)} de ${s.prenda} al stock`, nota: null, quien: s.quien, cuando: s.creadoEn || null })),
    ...p.observaciones.map((o) => ({ clave: `nota:${o.id}`, que: nombreDeTipo(o.tipo), nota: o.mensaje, quien: o.creadoPor, cuando: o.creadoEn })),
    ...p.cierres.map((c, i) => ({ clave: `cierre:${i}`, que: c.tipo === "cierre" ? "Se cerró el envío" : "Se reabrió el envío", nota: c.motivo, quien: c.hechoPor?.nombre ?? null, cuando: c.hechoEn })),
    // Una base que no manda el rastro de cierres igual dice el último.
    ...(d.cerradoEn && !p.cierres.some((c) => c.tipo === "cierre") ? [{ clave: "cerrado", que: "Se cerró el envío", nota: null, quien: d.cerradoPor, cuando: d.cerradoEn }] : []),
  ];
  // Están escritos en el orden en que pasan: al darlos vuelta antes de ordenar, lo de la misma hora también queda de lo último a lo primero.
  const conFecha = hechos.filter((h): h is HechoDelEnvio => !!h.cuando && !Number.isNaN(Date.parse(h.cuando))).reverse().sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
  // La nota de quien recibió es del último cierre.
  const ultimo = conFecha.find((h) => h.clave === "cerrado" || h.que === "Se cerró el envío");
  return conFecha.map((h) => (h === ultimo && !h.nota ? { ...h, nota: d.notaRecepcion } : h));
}
