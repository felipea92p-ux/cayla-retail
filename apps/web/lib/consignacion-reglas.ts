// Prendas en consignación (ADR-0751): las reglas de la pantalla que las etiqueta (`/recibir/consignacion`). Sin React ni red.
//
// CONTRATO
//   PROMETE: armar la tanda que se va a guardar —cada línea es una prenda con cuántas unidades iguales lleva— con los mismos límites que
//            pone la base (`etiquetar_prendas_consignadas`, migración 20261222013000): 1 a 200 por línea, 100 líneas y 500 etiquetas por
//            tanda, precio de S/ 0.01 a S/ 99,999.99 con dos decimales. Dos prendas iguales (categoría, talla, color y precio) son una
//            línea con su cantidad, nunca dos filas.
//   ASUME:   lo que se elige sale de las listas cerradas de la pantalla (categorías, tallas de la categoría, colores); la base vuelve a
//            revisar todo al guardar.
//   NO HACE: no habla con la base ni dibuja; los textos de la guía de foco viven en `consignacion-guia.ts`.
import { esRespuestaIncierta, traducirError, type ErrorEscritura } from "./error-escritura";
import { diaLima, diaMes, diasEntreFechas } from "./fechas-lima";
import { WEB_DE_LA_ETIQUETA, type EtiquetaPrecio as DatosEtiqueta } from "./etiqueta-precio-reglas";
import { leerMontoPlata, MONTO_ILEGIBLE } from "./monto-plata-reglas";

/** Los límites de la base (`etiquetar_prendas_consignadas`): la pantalla los dice antes de gastar el viaje. */
export const MAX_POR_LINEA = 200;
export const MAX_LINEAS = 100;
export const MAX_ETIQUETAS = 500;
/** El de `precio_fuera_de_rango` en `etiquetar_prendas_consignadas`. */
const PRECIO_MAXIMO = 99999.99;

/** Un dueño que deja prendas (`fn_consignantes`). */
export type Consignante = { id: string; nombre: string; sigla: string };

/** Una prenda guardada, con lo que dice su etiqueta (`fn_prendas_consignadas`, y lo que devuelve `etiquetar_prendas_consignadas`). */
export type PrendaConsignada = {
  id: string;
  codigo: string;
  numero: number;
  sigla: string;
  categoriaId: string;
  categoria: string;
  categoriaPrefijo: string | null;
  categoriaFamilia: string | null;
  tallaId: string;
  talla: string;
  colorCodigo: string;
  color: string;
  colorHex: string | null;
  precio: number;
  estado: string;
  etiquetadaEn: string;
  tandaId: string;
};

/** La fila de la base (snake_case, el precio como texto o número) → la prenda de la pantalla. */
export function aPrendaConsignada(f: Record<string, unknown>): PrendaConsignada {
  const texto = (v: unknown) => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
  const tal = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);
  return {
    id: texto(f.id),
    codigo: texto(f.codigo),
    numero: Number(f.numero),
    sigla: texto(f.sigla),
    categoriaId: texto(f.categoria_id),
    categoria: texto(f.categoria),
    categoriaPrefijo: tal(f.categoria_prefijo),
    categoriaFamilia: tal(f.categoria_familia),
    tallaId: texto(f.talla_id),
    talla: texto(f.talla),
    colorCodigo: texto(f.color_codigo),
    color: texto(f.color),
    colorHex: tal(f.color_hex),
    precio: Number(f.precio),
    estado: texto(f.estado),
    etiquetadaEn: texto(f.etiquetada_en),
    tandaId: texto(f.tanda_id),
  };
}

/** Lo que la persona va eligiendo para la prenda de ahora. El precio es lo escrito (texto): se valida al agregar. */
export type PrendaEnForma = { categoriaId: string | null; tallaId: string | null; colorCodigo: string | null; precio: string };

/** Una línea de la tanda: una prenda y cuántas iguales lleva (cada una, una etiqueta). */
export type LineaTanda = { clave: string; categoriaId: string; tallaId: string; colorCodigo: string; precio: number; cantidad: number };

/** El precio escrito, si vale: más de cero y hasta S/ 99,999.99. Se lee como todo monto escrito del ERP (`leerMontoPlata`, ADR-0419):
 *  «1,299.50» y «1.299,50» son 1299.50, «69,90» y «69.» se entienden, y lo ambiguo («12.500») no se adivina (/chaos ENT-07). */
export function precioValido(texto: string): number | null {
  const n = leerMontoPlata(texto);
  return n !== null && Number.isFinite(n) && n > 0 && n <= PRECIO_MAXIMO ? n : null;
}

/** Por qué no vale el precio escrito, dicho para su campo; `null` si vale. */
export function motivoDelPrecio(texto: string): string | null {
  if (texto.trim() === "") return "Escribe el precio.";
  const n = leerMontoPlata(texto);
  if (n === null) return MONTO_ILEGIBLE;
  if (!(n > 0)) return "El precio tiene que ser mayor que cero.";
  if (n > PRECIO_MAXIMO) return "El precio va hasta S/\u00a099,999.99.";
  return null;
}

/** Dos prendas con la misma categoría, talla, color y precio son la misma línea. */
function claveDeLinea(p: { categoriaId: string; tallaId: string; colorCodigo: string; precio: number }): string {
  return `${p.categoriaId}|${p.tallaId}|${p.colorCodigo}|${p.precio.toFixed(2)}`;
}

/** La prenda de ahora, lista para la tanda (sin cantidad), o `null` si le falta algo. */
export function prendaLista(p: PrendaEnForma): Omit<LineaTanda, "cantidad"> | null {
  const precio = precioValido(p.precio);
  if (!p.categoriaId || !p.tallaId || !p.colorCodigo || precio === null) return null;
  const base = { categoriaId: p.categoriaId, tallaId: p.tallaId, colorCodigo: p.colorCodigo, precio };
  return { ...base, clave: claveDeLinea(base) };
}

const acotar = (n: number) => Math.min(MAX_POR_LINEA, Math.max(1, Math.trunc(n)));

/** Suma una unidad (o `cuantas`) de la prenda: a su línea si ya está, o al final como línea nueva. Lo que pasa de 200 se queda en 200. */
export function agregarALaTanda(tanda: readonly LineaTanda[], prenda: Omit<LineaTanda, "cantidad">, cuantas = 1): LineaTanda[] {
  const i = tanda.findIndex((l) => l.clave === prenda.clave);
  if (i === -1) return [...tanda, { ...prenda, cantidad: acotar(cuantas) }];
  return tanda.map((l, j) => (j === i ? { ...l, cantidad: acotar(l.cantidad + cuantas) } : l));
}

/** Cambia cuántas lleva una línea (de 1 a 200; para quitarla está `quitarDeLaTanda`). */
export function cambiarCantidad(tanda: readonly LineaTanda[], clave: string, cantidad: number): LineaTanda[] {
  if (!Number.isFinite(cantidad)) return [...tanda];
  return tanda.map((l) => (l.clave === clave ? { ...l, cantidad: acotar(cantidad) } : l));
}

export function quitarDeLaTanda(tanda: readonly LineaTanda[], clave: string): LineaTanda[] {
  return tanda.filter((l) => l.clave !== clave);
}

/** Cuántas etiquetas salen de la tanda: una por unidad. */
export function etiquetasDeLaTanda(tanda: readonly LineaTanda[]): number {
  return tanda.reduce((a, l) => a + l.cantidad, 0);
}

/** Por qué no se puede guardar esta tanda (lo mismo que la base rechazaría), o `null`. Una tanda vacía la dice la guía, no esto. */
export function frenoDeLaTanda(tanda: readonly LineaTanda[]): string | null {
  if (tanda.length > MAX_LINEAS) return `Son demasiadas prendas distintas para una tanda: guarda estas y arma otra (máximo ${MAX_LINEAS}).`;
  const n = etiquetasDeLaTanda(tanda);
  if (n > MAX_ETIQUETAS) return `Son ${n} etiquetas: guarda hasta ${MAX_ETIQUETAS} de una vez y arma otra tanda con el resto.`;
  return null;
}

/** Lo que viaja a `etiquetar_prendas_consignadas`: una línea por prenda, con su cantidad. */
export function paraLaBase(tanda: readonly LineaTanda[]): { categoria_id: string; talla_id: string; color_codigo: string; precio: number; cantidad: number }[] {
  return tanda.map((l) => ({ categoria_id: l.categoriaId, talla_id: l.tallaId, color_codigo: l.colorCodigo, precio: l.precio, cantidad: l.cantidad }));
}

/** La huella de la tanda: mientras no cambie, un reintento usa el MISMO token (la base no guarda dos veces). */
export function claveDeLaTanda(tanda: readonly LineaTanda[]): string {
  return tanda.map((l) => `${l.clave}×${l.cantidad}`).join(";");
}

/** «Guardar e imprimir 7 etiquetas»: el botón dice lo que va a pasar. */
export function textoGuardar(etiquetas: number): string {
  if (etiquetas <= 0) return "Guardar e imprimir";
  return etiquetas === 1 ? "Guardar e imprimir 1 etiqueta" : `Guardar e imprimir ${etiquetas} etiquetas`;
}

/** Lo que dice el aviso cuando las etiquetas salieron por el diálogo de Chrome (no se sabe si se imprimieron). */
export function textoDeEnviadas(cuantas: number, sigla: string): string {
  return cuantas === 1 ? `La etiqueta de ${sigla} fue a la impresora.` : `${cuantas} etiquetas de ${sigla} fueron a la impresora.`;
}

/** El papel de una prenda guardada: la misma hoja que las de CAYLA (ADR-0180), con la sigla del dueño arriba y su talla sola. */
export function etiquetaDeConsignada(p: PrendaConsignada): DatosEtiqueta {
  return {
    varianteId: p.id,
    codigo: p.codigo,
    prenda: p.categoria,
    color: p.color || null,
    colorMuestra: p.colorHex,
    talla: p.talla || null,
    marca: null,
    empresa: { nombre: p.sigla, conLogo: false, web: WEB_DE_LA_ETIQUETA },
    consignacion: { sigla: p.sigla },
    tallasDelModelo: p.talla ? [p.talla] : [],
    precio: p.precio,
    campana: null,
    iconos: [],
    iconosSinDescuento: [],
    cantidad: 1,
  };
}

/** Lo que el papel diría de la prenda que se está armando (la vista previa). El código lo pone la base al guardar. */
export function etiquetaEnVivo({
  sigla,
  categoria,
  talla,
  color,
  colorHex,
  precio,
}: {
  sigla: string;
  categoria: string | null;
  talla: string | null;
  color: string | null;
  colorHex: string | null;
  precio: number | null;
}): DatosEtiqueta {
  return etiquetaDeConsignada({
    id: "en-vivo",
    codigo: "Al guardar",
    numero: 0,
    sigla,
    categoriaId: "",
    categoria: categoria ?? "Categoría",
    categoriaPrefijo: null,
    categoriaFamilia: null,
    tallaId: "",
    talla: talla ?? "",
    colorCodigo: "",
    color: color ?? "",
    colorHex,
    precio: precio ?? 0,
    estado: "en_tienda",
    etiquetadaEn: "",
    tandaId: "",
  });
}

/** Ordena los códigos por su número (BHKM-0009 antes que BHKM-0010). */
export function ordenarCodigos(codigos: readonly string[]): string[] {
  const numero = (c: string) => Number(c.slice(c.lastIndexOf("-") + 1));
  return [...codigos].sort((a, b) => numero(a) - numero(b) || a.localeCompare(b));
}

/** El aviso al guardar: «7 etiquetas de BHKM guardadas: BHKM-0001 a BHKM-0007». */
export function avisoDeGuardado(codigos: readonly string[], sigla: string): string {
  const orden = ordenarCodigos(codigos);
  if (orden.length === 0) return "No se guardó ninguna etiqueta.";
  if (orden.length === 1) return `1 etiqueta de ${sigla} guardada: ${orden[0]}.`;
  return `${orden.length} etiquetas de ${sigla} guardadas: ${orden[0]} a ${orden.at(-1)}.`;
}

/** Las negativas de `etiquetar_prendas_consignadas`: su mensaje ya viene en castellano de tienda y dice qué hacer. */
const HINTS_CONSIGNACION = new Set([
  "sede_ajena",
  "sin_modulo",
  "no_es_tienda",
  "sin_token",
  "dueno_no_existe",
  "sin_prendas",
  "demasiadas_lineas",
  "prenda_invalida",
  "prenda_incompleta",
  "precio_invalido",
  "precio_fuera_de_rango",
  "cantidad_invalida",
  "cantidad_fuera_de_rango",
  "categoria_no_existe",
  "talla_no_existe",
  "talla_ajena",
  "color_no_existe",
  "demasiadas_etiquetas",
  "prenda_no_existe",
  "no_en_tienda",
  "motivo_requerido",
  "motivo_largo",
  "anular_solo_lider",
]);

/**
 * ¿La base no dio su veredicto (un corte, un error sin código)? Entonces pudo haber guardado (ADR-0410): la tanda se queda quieta y solo
 * se puede reenviar la misma, con el mismo token. Repetir es seguro: la base devuelve la tanda si ya la tenía, nunca la guarda dos veces.
 */
export const quedoIncierta = (error: ErrorEscritura): boolean => esRespuestaIncierta(error);

/** Lo que dice la pantalla si no se guardó. Si la respuesta quedó incierta, pide volver a tocar «Guardar» sin cambiar la tanda. */
export function fraseDelErrorAlEtiquetar(error: ErrorEscritura): string {
  if (quedoIncierta(error)) return "No llegó la respuesta. Vuelve a tocar «Guardar» sin cambiar la tanda: si ya se había guardado, no se repite.";
  if (error?.hint && HINTS_CONSIGNACION.has(error.hint) && error.message) return error.message;
  return traducirError(error, "guardar las etiquetas");
}

/** Desde cuándo está una prenda en tienda, como se dice en la tienda: «Hoy», «Ayer», «Hace 5 días» y, pasado un mes, su fecha («12/11»). */
export function desdeCuando(etiquetadaEn: string, hoy: string): string {
  const dia = diaLima(etiquetadaEn);
  if (!dia) return "—";
  const dias = diasEntreFechas(dia, hoy);
  if (dias <= 0) return "Hoy";
  if (dias === 1) return "Ayer";
  if (dias <= 30) return `Hace ${dias} días`;
  return diaMes(dia);
}

/** La prenda guardada, como la pantalla la edita (Corregir arranca con lo que tiene). */
export function prendaEnFormaDe(p: Pick<PrendaConsignada, "categoriaId" | "tallaId" | "colorCodigo" | "precio">): PrendaEnForma {
  return { categoriaId: p.categoriaId, tallaId: p.tallaId, colorCodigo: p.colorCodigo, precio: p.precio.toFixed(2) };
}

/** ¿Lo que se va a guardar cambia algo? Si no, «Guardar» no tiene nada que corregir (la base tampoco anotaría nada). */
export function hayCambios(antes: Pick<PrendaConsignada, "categoriaId" | "tallaId" | "colorCodigo" | "precio">, ahora: PrendaEnForma): boolean {
  const precio = precioValido(ahora.precio);
  return (
    ahora.categoriaId !== antes.categoriaId ||
    ahora.tallaId !== antes.tallaId ||
    ahora.colorCodigo !== antes.colorCodigo ||
    precio === null ||
    precio.toFixed(2) !== antes.precio.toFixed(2)
  );
}

/** Por qué se anula una etiqueta: lo de siempre a un toque, y «Otro» con lo que se escriba. */
export const MOTIVOS_ANULAR = ["Etiqueta de más", "Me equivoqué de prenda", "Otro"] as const;
export type MotivoAnular = (typeof MOTIVOS_ANULAR)[number];
/** Lo que acepta la base (`anular_prenda_consignada`). */
export const MAX_MOTIVO_ANULAR = 200;

/** El motivo que viaja: el elegido, o lo escrito si es «Otro». Vacío si falta (la base lo rechaza igual). */
export function motivoDeAnular(elegido: MotivoAnular | null, escrito: string): string {
  if (elegido === null) return "";
  return elegido === "Otro" ? escrito.trim() : elegido;
}

/**
 * Si esta cuenta no puede anular la etiqueta, por qué (lo mismo que `anular_prenda_consignada`): el mismo día la anula quien etiqueta;
 * de otro día, solo el líder (Felipe, 2026-12-21). `null` si puede.
 */
export function motivoParaNoAnular(etiquetadaEn: string, hoy: string, esLider: boolean): string | null {
  if (esLider) return null;
  return diaLima(etiquetadaEn) === hoy ? null : "Es de otro día: la anula un líder.";
}

/** Lo que dice una hoja de Corregir o de Anular si no se guardó. Sin respuesta de la base pudo haberse hecho: se mira antes de repetir. */
export function fraseDelErrorAlCambiar(error: ErrorEscritura, accion: "corregir" | "anular"): string {
  if (quedoIncierta(error)) return `No llegó la respuesta. Mira en «En tienda» si ya se pudo ${accion} antes de volver a intentarlo.`;
  if (error?.hint && HINTS_CONSIGNACION.has(error.hint) && error.message) return error.message;
  return traducirError(error, `${accion} la prenda`);
}
