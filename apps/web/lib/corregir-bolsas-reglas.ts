import { apunteParaBase, leerBolsas, textoSticker, type BolsaDelPapel, type MarcaDeLaBolsa } from "./compra-bolsas-reglas";
import { TIPOS_PAPEL, nombreSinSociedad, type MedioPagoCompra, type TipoPapel } from "./compra-rapida-reglas";
import { apunteDe, compraNueva, type BorradorDeCompra } from "./mis-compras-mesa-reglas";

// Corregir una compra anotada por bolsa (ADR-0782, parte 5): el mismo formulario de la mesa, ya lleno. La base recibe la compra como debe quedar
// (`corregir_compra_por_bolsas`), cambia solo lo distinto y deja el rastro. Aquí: leer cómo está hoy, llenar el formulario con eso y saber si algo cambió.
// Las que se anotaron prenda por prenda siguen en lib/corregir-compra-reglas.ts. Sin Supabase ni React.

export const RPC_CORREGIR_POR_BOLSAS = "corregir_compra_por_bolsas";

/** Lo que ya se movió no se toca: la que salió no cambia de tienda ni se quita; la que la tienda abrió, tampoco sus prendas ni su sticker. */
export type BolsaParaCorregir = BolsaDelPapel & { tiendaId: string; abierta: boolean };

export type CompraPorBolsas = {
  id: string;
  /** Cómo está la compra al leerla: si alguien la cambia mientras tanto, la base no deja pisarla. */
  huella: string;
  sePuede: boolean;
  motivo: string | null;
  proveedorId: string;
  proveedor: string;
  marcaId: string | null;
  marca: string | null;
  tipo: TipoPapel;
  monto: number;
  pagado: number;
  medioPago: MedioPagoCompra | null;
  fecha: string;
  conFoto: boolean;
  bolsas: BolsaParaCorregir[];
};

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);
const numero = (x: unknown): number | null => (x !== null && x !== "" && x !== undefined && Number.isFinite(Number(x)) ? Number(x) : null);

/** Lo que manda `fn_compra_para_corregir`, en limpio. `null` si algo no se entiende: corregir sobre una lectura a medias borraría lo que falta. */
export function leerCompraPorBolsas(data: unknown): CompraPorBolsas | null {
  if (!esObjeto(data) || !esObjeto(data.papel) || !Array.isArray(data.bolsas)) return null;
  const p = data.papel;
  const id = texto(p.id);
  const huella = texto(data.huella);
  const proveedorId = texto(p.proveedor_id);
  const tipo = texto(p.tipo);
  const monto = numero(p.monto);
  const pagado = numero(p.pagado);
  const fecha = texto(p.fecha);
  if (!id || !huella || !proveedorId || !tipo || !(tipo in TIPOS_PAPEL) || monto === null || pagado === null || !fecha) return null;
  const crudas = data.bolsas;
  const leidas = leerBolsas(crudas);
  const bolsas = leidas.flatMap((b): BolsaParaCorregir[] => {
    const cruda = crudas.find((x) => esObjeto(x) && x.id === b.id) as Record<string, unknown>;
    const tiendaId = texto(cruda.tienda_id);
    return tiendaId ? [{ ...b, tiendaId, abierta: cruda.envio_estado === "abierto" || cruda.envio_estado === "cerrado" }] : [];
  });
  if (bolsas.length === 0 || bolsas.length !== crudas.length) return null;
  return {
    id,
    huella,
    sePuede: data.se_puede === true,
    motivo: texto(data.motivo),
    proveedorId,
    proveedor: texto(p.proveedor) ?? "el proveedor",
    marcaId: texto(p.marca_id),
    marca: bolsas[0].marca,
    tipo: tipo as TipoPapel,
    monto,
    pagado,
    medioPago: texto(p.medio_pago) as MedioPagoCompra | null,
    fecha,
    conFoto: p.con_foto === true,
    bolsas,
  };
}

/** La marca que tiene hoy, aunque ya no se pueda elegir entre las de siempre. Anotada sin marca, se nombra por quién la vendió. */
export const marcaQueTiene = (c: CompraPorBolsas): MarcaDeLaBolsa => ({
  id: c.marcaId,
  nombre: c.marca ?? nombreSinSociedad(c.proveedor),
  proveedorId: c.proveedorId,
  proveedorNombre: c.proveedor,
});

/** El formulario, lleno con lo que ya se anotó. Con una sola bolsa todo va ahí; con varias, cada una con lo suyo. */
export function borradorDeCorreccion<Foto>(c: CompraPorBolsas): BorradorDeCompra<Foto> {
  const varias = c.bolsas.length > 1;
  return {
    ...compraNueva<Foto>(c.id, null),
    sinFoto: true,
    yaConFoto: c.conFoto,
    marcaId: c.marcaId,
    proveedorId: c.proveedorId,
    total: c.monto.toFixed(2),
    prendas: String(c.bolsas.reduce((s, b) => s + b.prendas, 0)),
    pago: c.pagado > 0 ? { forma: "ahora", pagado: c.pagado.toFixed(2), medio: c.medioPago } : { forma: "despues", pagado: "", medio: null },
    // Lo que pagó completo sigue al total si lo corrige; una parte, no.
    pagadoPropio: c.pagado > 0 && c.pagado !== c.monto,
    bolsas: c.bolsas.map((b) => ({
      tiendaId: b.tiendaId,
      sticker: textoSticker(b.sticker),
      ...(varias ? { prendas: String(b.prendas), monto: b.monto.toFixed(2) } : {}),
      id: b.id,
      ...(b.envio !== null ? { salio: true } : {}),
      ...(b.abierta ? { abierta: true } : {}),
    })),
    tipo: c.tipo,
    fecha: c.fecha,
  };
}

/** Lo que va a la base, sin la foto (se sube aparte) ni la marca del envío. */
export function correccionParaBase(c: CompraPorBolsas, b: BorradorDeCompra, marca: MarcaDeLaBolsa, hoy: string) {
  const { p_bolsas, ...papel } = apunteParaBase({ ...apunteDe(b, marca, hoy), fecha: undefined });
  const puestas = new Set(b.bolsas.flatMap((x) => (x.id ? [x.id] : [])));
  const fecha = b.fecha ?? hoy;
  return {
    p_papel_id: c.id,
    p_huella: c.huella,
    ...papel,
    ...(fecha === c.fecha ? {} : { p_fecha: fecha }),
    p_bolsas: p_bolsas.map((x) => {
      // La que se quitó y se volvió a poner es la misma bolsa: sin su identificador, el rastro diría que se quitó una y se agregó otra.
      const id = b.bolsas.find((y) => y.tiendaId === x.destino_id)?.id ?? c.bolsas.find((y) => y.tiendaId === x.destino_id && !puestas.has(y.id))?.id;
      return id ? { id, ...x } : x;
    }),
  };
}

/** Si lo escrito ya es distinto de lo guardado: sin eso no hay nada que guardar ni que perder. */
export function hayCorreccion(c: CompraPorBolsas, b: BorradorDeCompra, hoy: string): boolean {
  if (b.foto !== null || b.marcaId !== c.marcaId || b.proveedorId !== c.proveedorId || b.bolsas.length !== c.bolsas.length) return true;
  const como = (x: BorradorDeCompra) => {
    const { p_bolsas, ...resto } = correccionParaBase(c, x, marcaQueTiene(c), hoy);
    return JSON.stringify([resto, [...p_bolsas].sort((p, q) => p.destino_id.localeCompare(q.destino_id))]);
  };
  return como(b) !== como(borradorDeCorreccion(c));
}
