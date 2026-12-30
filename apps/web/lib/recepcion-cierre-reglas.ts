// «¿La caja quedó vacía?»: cerrar un envío (ADR-0781, parte 7). Lógica pura, sin React ni red.
//
// Al cerrar ya no se revisa el envío entero: cada prenda pidió su costo y su precio al llevarse al stock. Lo que queda por decir es qué pasó con lo que no
// cuadró, de quién llegó lo que vino sin aviso y quién cierra. Estas reglas no agregan ninguna: lo que falta sale de `faltaParaCerrar`, que es lo que la base exige
// (`cerrar_conteo_envio`), y la prueba comprueba que las dos digan lo mismo.

import type { CampoDeGuia } from "./guia-campos";
import { deudaDe, type DeudaDelEnvio } from "./nos-debe-reglas";
import {
  claveDe,
  contadasDe,
  DECISION_VACIA,
  esRegaloFuera,
  faltaParaCerrar,
  idCampoCierre,
  idCampoProveedor,
  leerCostoCierre,
  marcaDeLinea,
  PIE_SIN_MARCA,
  prendasAnotadasDe,
  SEPARADO_VACIO,
  type ClaveLinea,
  type ConteoDeLinea,
  type DecisionCierre,
  type FilaDeQuien,
  type LineaParaContar,
} from "./recepcion-conteo-reglas";
import { esCategoriaPorDefinir, VALOR_OTRO, type CausaFaltante, type CausaSobrante } from "./recepcion-envio-reglas";
import { agruparLineasDelCierre, causasDelGrupo, type CausaDelGrupo, type GrupoDeLineas } from "./recepcion-grupos-reglas";
import { conMiles, porLlevarAlStock, type CategoriaDelEnvio, type ParadaDelConteo } from "./recepcion-modelos-reglas";

type Decisiones = Readonly<Record<string, DecisionCierre>>;
const decisionDe = (d: Decisiones, clave: ClaveLinea): DecisionCierre => d[clave] ?? DECISION_VACIA;

/** Una línea de la guía que nadie contó, vista como «no llegó ninguna». `version: 0`: todavía no existe en la base, y al cerrar se guarda primero. */
const conteoEnCero = (l: LineaParaContar): ConteoDeLinea => ({
  despachoItemId: l.linea?.id ?? null,
  extraPosicion: null,
  proveedor: null,
  categoria: null,
  marca: null,
  contadas: 0,
  separado: SEPARADO_VACIO,
  costoUnitario: null,
  costosPrendas: {},
  version: 0,
  contadoPor: null,
  contadoEn: null,
  enStock: 0,
  sinSeparar: 0,
  pendientes: [],
});

/**
 * Lo que la caja no trajo. Si la caja quedó vacía, lo que nadie contó no llegó: antes había que entrar a cada una y decir «No llegó nada». La hoja las muestra
 * como faltantes, con su «¿Qué pasó?», y al cerrar se guardan en 0 (la base pide un número por línea).
 */
export const conLoQueNoLlego = (lineas: readonly LineaParaContar[]): LineaParaContar[] => lineas.map((l) => (l.linea && !l.conteo ? { ...l, conteo: conteoEnCero(l) } : l));

/** Las líneas de la guía que nadie contó: las que se guardan en 0 justo antes de cerrar. */
export const sinContarDeLaGuia = (lineas: readonly LineaParaContar[]): LineaParaContar[] => lineas.filter((l) => l.linea !== null && l.conteo === null);

/**
 * De las filas que esta pantalla cree sin contar, las que en la base YA tienen algo contado o en el stock: las contó otra persona desde otro
 * aparato después de que esta pantalla leyó la lista. Esas no se ponen en 0.
 */
export function filasQueYaSeContaron(sinContar: readonly LineaParaContar[], ahora: readonly ConteoDeLinea[]): LineaParaContar[] {
  const conAlgo = new Set(ahora.filter((c) => c.contadas > 0 || c.enStock > 0).map((c) => claveDe(c) as string));
  return sinContar.filter((l) => conAlgo.has(l.clave));
}

/** Lo que hay que hacer antes de poder cerrar, con la prenda adonde se lleva a la persona. */
export type AntesDeCerrar = { que: "llevar" | "decir"; categoria: CategoriaDelEnvio; parada: ParadaDelConteo | null; nombre: string };

/**
 * Lo que se lleva primero: una prenda contada con sus tallas que todavía no entró al stock (Felipe eligió «con una así no se cierra: primero se lleva o se quita»), y
 * una que Compras anotó sin decir qué es y nadie contó (la base no deja ponerle ni un 0: `recepcion_por_definir`). `null` si ya se puede preguntar por la caja.
 */
export function antesDeCerrar(categorias: readonly CategoriaDelEnvio[], nombreDe: (p: ParadaDelConteo) => string): AntesDeCerrar | null {
  for (const c of categorias) {
    const parada = c.paradas.find(porLlevarAlStock);
    if (parada) return { que: "llevar", categoria: c, parada, nombre: nombreDe(parada) };
  }
  for (const c of categorias) {
    if (!c.categoria || !esCategoriaPorDefinir(c.categoria)) continue;
    const sinContar = c.grupos.some((g) => g.lineas.some((l) => l.linea && !l.conteo));
    if (sinContar) return { que: "decir", categoria: c, parada: c.paradas[0] ?? null, nombre: c.paradas[0] ? nombreDe(c.paradas[0]) : "una prenda" };
  }
  return null;
}

/** Algo que no cuadró: una fila de la hoja, con su «¿Qué pasó?». */
export type FilaDeDiferencia = {
  /** También el id de su campo en la guía y en el DOM. */
  id: string;
  tipo: CausaDelGrupo["tipo"];
  /** Cuántas faltan o cuántas son de más. */
  cantidad: number;
  /** Lo que dijeron; `null` si no venía en la guía. */
  dijeron: number | null;
  nombre: string;
  marca: string | null;
  /** Para su foto; `null` si la fila son varias prendas o todavía no se sabe cuál es. */
  productoId: string | null;
  categoria: LineaParaContar["categoria"];
  opciones: CausaDelGrupo["opciones"];
  /** Las líneas en las que se guarda lo que se conteste. */
  claves: ClaveLinea[];
  /** De esas, las que además piden costo: lo que no venía en la guía y no entró entero al stock. */
  pidenCosto: ClaveLinea[];
};

/** La prenda de la fila: la que anotó Compras, o la única que se contó en ella. Con varias, no hay una sola. */
function prendaDeLaFila(g: GrupoDeLineas): { nombre: string; productoId: string | null } | null {
  const anotada = g.principal.linea ? prendasAnotadasDe(g.principal)[0] : undefined;
  if (anotada) return { nombre: anotada.nombre, productoId: anotada.productoId };
  const enStock = [...new Set(g.lineas.flatMap((l) => l.conteo?.prendasEnStock ?? []))];
  const sueltas = g.separado.prendas;
  const nuevas = g.separado.nuevas.filter((n) => n.descripcion);
  if (g.principal.linea) return null;
  if (sueltas.length === 1 && nuevas.length === 0 && enStock.every((n) => n === sueltas[0].nombre)) return { nombre: sueltas[0].nombre ?? sueltas[0].codigo ?? "La prenda", productoId: sueltas[0].productoId };
  if (sueltas.length === 0 && nuevas.length === 0 && enStock.length === 1) return { nombre: enStock[0], productoId: null };
  if (sueltas.length === 0 && nuevas.length === 1 && enStock.length === 0) return { nombre: nuevas[0].descripcion as string, productoId: null };
  return null;
}

/** Lo que no cuadró, en el orden del envío: primero lo que falta y después lo que vino de más. `costoInicial`: lo que ya se sabe que costó cada línea. */
export function filasDeDiferencia(
  lineas: readonly LineaParaContar[],
  p: { sinAviso: boolean; deudas?: readonly DeudaDelEnvio[] | null; costoInicial?: (l: LineaParaContar) => string },
): FilaDeDiferencia[] {
  const filas = agruparLineasDelCierre(lineas).flatMap((g) => {
    const deuda = deudaDe(p.deudas, g.principal.proveedor?.id, g.principal.categoria?.id ?? "", g.principal.marca?.id ?? "");
    const prenda = prendaDeLaFila(g);
    return causasDelGrupo(g, deuda?.pendiente ?? 0, p.sinAviso, deuda?.prendas).map((c): FilaDeDiferencia => ({
      id: idCampoCierre("causa", c.lineas[0].clave),
      tipo: c.tipo,
      cantidad: c.cantidad,
      dijeron: c.lineas[0].linea ? c.lineas.reduce((a, l) => a + (l.dijeron ?? 0), 0) : null,
      nombre: prenda?.nombre ?? g.principal.categoria?.nombre ?? "Sin categoría",
      marca: g.principal.marca ? marcaDeLinea(g.principal).nombre : null,
      productoId: prenda?.productoId ?? null,
      categoria: g.principal.categoria,
      opciones: c.opciones,
      claves: c.lineas.map((l) => l.clave),
      pidenCosto: p.sinAviso ? [] : c.lineas.filter((l) => !l.linea && contadasDe(l) > 0 && !(p.costoInicial?.(l) ?? "").trim()).map((l) => l.clave),
    }));
  });
  return [...filas.filter((f) => f.tipo === "faltante"), ...filas.filter((f) => f.tipo === "sobrante")];
}

/** «Faltan 3 de 20», «Sobra 1» o, si nadie lo anunció, «2 que no venían». */
export function textoDeLaDiferencia(f: Pick<FilaDeDiferencia, "tipo" | "cantidad" | "dijeron">): string {
  const n = conMiles(f.cantidad);
  if (f.tipo === "faltante") return `${f.cantidad === 1 ? "Falta" : "Faltan"} ${n}${f.dijeron != null ? ` de ${conMiles(f.dijeron)}` : ""}`;
  if (f.dijeron == null) return f.cantidad === 1 ? "1 que no venía" : `${n} que no venían`;
  return `${f.cantidad === 1 ? "Sobra" : "Sobran"} ${n}`;
}

/** Lo que se contestó en una fila (todas sus líneas llevan lo mismo): la causa y, con «Otro», su línea. */
export function respuestaDe(f: FilaDeDiferencia, d: Decisiones): { causa: string | null; nota: string } {
  const x = decisionDe(d, f.claves[0]);
  return { causa: f.tipo === "faltante" ? x.faltanteCausa : x.sobranteCausa, nota: x.nota };
}

/** Guarda lo contestado en todas las líneas de la fila. */
export function conRespuesta(d: Decisiones, f: FilaDeDiferencia, r: { causa?: string; nota?: string; costo?: string }): Record<string, DecisionCierre> {
  const n: Record<string, DecisionCierre> = { ...d };
  for (const clave of f.claves) {
    const x = decisionDe(d, clave);
    n[clave] = {
      ...x,
      ...(r.causa !== undefined ? (f.tipo === "faltante" ? { faltanteCausa: r.causa as CausaFaltante } : { sobranteCausa: r.causa as CausaSobrante }) : {}),
      ...(r.nota !== undefined ? { nota: r.nota } : {}),
      ...(r.costo !== undefined && f.pidenCosto.includes(clave) ? { costo: r.costo } : {}),
    };
  }
  return n;
}

/** Desde cuántos faltantes se ofrece «Todo lo que falta»: con uno o dos, contestarlos es igual de rápido. */
export const TODO_LO_QUE_FALTA_DESDE = 3;
export const faltantesDe = (filas: readonly FilaDeDiferencia[]): FilaDeDiferencia[] => filas.filter((f) => f.tipo === "faltante");
/** Las causas que valen para todo lo que falta a la vez: «Otro» pide contar qué pasó con cada una, así que no entra. */
export const causasParaTodo = (filas: readonly FilaDeDiferencia[]): CausaDelGrupo["opciones"] => (faltantesDe(filas)[0]?.opciones ?? []).filter((o) => o.valor !== VALOR_OTRO);
/** La misma causa en todo lo que falta. */
export const ponerLoMismo = (d: Decisiones, filas: readonly FilaDeDiferencia[], causa: string): Record<string, DecisionCierre> =>
  faltantesDe(filas).reduce<Record<string, DecisionCierre>>((a, f) => conRespuesta(a, f, { causa }), { ...d });
/** La causa que tienen todas; `null` si son distintas o falta alguna. */
export function causaDeTodas(filas: readonly FilaDeDiferencia[], d: Decisiones): string | null {
  const cs = new Set(faltantesDe(filas).map((f) => respuestaDe(f, d).causa));
  return cs.size === 1 ? ([...cs][0] ?? null) : null;
}

type ParaCerrar = {
  /** Ya con lo que no llegó en 0 (`conLoQueNoLlego`). */
  lineas: readonly LineaParaContar[];
  filas: readonly FilaDeDiferencia[];
  decisiones: Decisiones;
  sinAviso: boolean;
  responsable: boolean;
  deQuien: readonly FilaDeQuien[];
};

export const idCostoDeLaFila = (f: FilaDeDiferencia): string => idCampoCierre("costo", f.claves[0]);

/** ¿La fila pide su costo? Un regalo no: entra a S/ 0. */
export const pideCosto = (f: FilaDeDiferencia, lineas: readonly LineaParaContar[], d: Decisiones): boolean =>
  f.pidenCosto.length > 0 && f.claves.some((k) => { const l = lineas.find((x) => x.clave === k); return !!l && !esRegaloFuera(l, decisionDe(d, k)); });

/** Los campos de la guía de foco de la hoja, en el orden en que se ven. Lo hecho y lo que falta salen de `faltaParaCerrar`. */
export function camposDeCerrar(p: ParaCerrar): CampoDeGuia[] {
  const falta = faltaParaCerrar(p);
  const leFalta = (clave: "causa" | "costo", claves: readonly ClaveLinea[]) => falta.some((x) => x.clave === clave && x.linea !== null && claves.includes(x.linea));
  const campos: CampoDeGuia[] = [];
  for (const f of p.filas) {
    const { causa, nota } = respuestaDe(f, p.decisiones);
    campos.push({
      id: f.id,
      nombre: `Qué pasó con ${f.nombre}`,
      requerido: true,
      hecho: !leFalta("causa", f.claves),
      pendiente: causa === VALOR_OTRO && !nota.trim() ? "Cuéntalo en una línea." : "Di qué pasó.",
    });
    if (pideCosto(f, p.lineas, p.decisiones)) campos.push({ id: idCostoDeLaFila(f), nombre: `Costo de ${f.nombre}`, requerido: true, hecho: !leFalta("costo", f.claves), pendiente: "Escribe cuánto costó cada una." });
  }
  for (const q of p.deQuien) {
    campos.push({
      id: idCampoProveedor(q.clave),
      nombre: q.marca ? `De quién llegó ${q.marca.nombre}` : "De quién llegó lo sin marca",
      requerido: q.marca !== null,
      hecho: q.proveedor !== null,
      pendiente: q.marca ? "Elige de quién llegó: si no sabes, pregúntale a Compras." : PIE_SIN_MARCA,
    });
  }
  campos.push({ id: "responsable", nombre: "Quién cierra", requerido: true, hecho: p.responsable, pendiente: "Elige quién cierra." });
  return campos;
}

/** El botón de la hoja dice qué falta: «Di qué pasó con lo que falta», «Di de quién llegó», «Elige quién cierra» o «Sí, cerrar envío». */
export function textoDeCerrar(p: ParaCerrar): string {
  const falta = faltaParaCerrar(p);
  const sinCausa = p.filas.filter((f) => falta.some((x) => x.clave === "causa" && x.linea !== null && f.claves.includes(x.linea)));
  if (sinCausa.length > 0) {
    const porContar = sinCausa.every((f) => respuestaDe(f, p.decisiones).causa === VALOR_OTRO);
    if (porContar) return "Cuenta qué pasó";
    return p.filas.every((f) => f.tipo === "faltante") ? "Di qué pasó con lo que falta" : "Di qué pasó";
  }
  if (falta.some((x) => x.clave === "costo")) return "Falta el costo";
  if (p.deQuien.some((q) => q.marca && !q.proveedor)) return "Di de quién llegó";
  if (!p.responsable) return "Elige quién cierra";
  return "Sí, cerrar envío";
}

/** Lo que dice la hoja arriba: cuántas quedan en el stock, de cuántos modelos y de cuántas marcas. */
export function cifrasDeLaCaja(enElStock: readonly { prenda: string; productoId: string | null; marca: string | null; cantidad: number; danadas?: number }[]): { prendas: number; danadas: number; modelos: number; marcas: number } {
  return {
    prendas: enElStock.reduce((a, y) => a + y.cantidad, 0),
    // De esas, las que llegaron con falla: están aparte, no «en el stock».
    danadas: enElStock.reduce((a, y) => a + (y.danadas ?? 0), 0),
    modelos: new Set(enElStock.map((y) => y.productoId ?? y.prenda)).size,
    marcas: new Set(enElStock.flatMap((y) => (y.marca ? [y.marca] : []))).size,
  };
}

/**
 * Los costos por prenda (o por combinación) que el conteo ya tenía: `cerrar_conteo_envio` los reescribe con lo que llega, y sin mandarlos se perderían los de lo que
 * queda por terminar. `anotado` es el que quedó escrito solo en este aparato (sin internet al crear la prenda). La base salta lo que ya no está en la línea.
 */
export function costosQueYaTenia(lineas: readonly LineaParaContar[], anotado: (clave: ClaveLinea, productoId: string) => string | null | undefined = () => null): Record<string, Record<string, number>> {
  const r: Record<string, Record<string, number>> = {};
  for (const l of lineas) {
    const costos: Record<string, number> = { ...(l.conteo?.costosPrendas ?? {}) };
    for (const p of l.conteo?.separado.prendas ?? []) {
      if (costos[p.productoId] != null) continue;
      const c = leerCostoCierre(anotado(l.clave, p.productoId) ?? "").valor;
      if (c != null) costos[p.productoId] = c;
    }
    if (Object.keys(costos).length > 0) r[l.clave] = costos;
  }
  return r;
}
