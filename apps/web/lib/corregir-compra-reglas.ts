import { TEXTO_POR_DEFINIR, TIPOS_PAPEL, faltaEnPaso, leerCantidad, leerPrecio, leerPrecioVenta, nombreCortoTienda, type MedioPagoCompra, type TipoPapel } from "./compra-rapida-reglas";
import { diaMes } from "./fechas-lima";
import { leerMontoPlata } from "./monto-plata-reglas";
import { soles } from "./compras-reglas";

// «Corregir una compra» (ADR-0561, maqueta docs/maquetas/mis-compras-corregir-2026-10/, Felipe 2026-10-28): la compradora cambia lo que anotó mal de
// una compra, mientras Compras no la complete y su ronda siga abierta. Esta es la parte pura: leer lo que manda `fn_compra_para_corregir`, decir qué
// está mal en cada prenda (LO MISMO que rechaza `corregir_compra_rapida`: la guía no agrega reglas, ADR-0284), armar lo que se manda y calcular la
// cuenta que la hoja le muestra antes de guardar (la misma que hace la base: el papel acompaña a las prendas solo si ya cuadraba con ellas).

export const RPC_COMPRA_PARA_CORREGIR = "fn_compra_para_corregir";
export const RPC_CORREGIR_COMPRA = "corregir_compra_rapida";
export const RPC_COMPRA_CORRECCIONES = "fn_compra_correcciones";

export type PrendaParaCorregir = {
  /** La línea de la orden (`orden_compra_items.id`): lo que se manda para corregirla. */
  id: string;
  nombre: string;
  categoriaId: string;
  categoria: string;
  marcaId: string;
  marca: string;
  destinoId: string | null;
  destino: string | null;
  productoId: string | null;
  /** De «Del catálogo»: su nombre, categoría y marca no se cambian desde aquí. */
  esCatalogo: boolean;
  cantidad: number;
  costo: number;
  precioVenta: number | null;
  admitePrecioCero: boolean;
  /** Lo que ya salió en un envío. */
  enviadas: number;
  /** Hasta cuánto puede bajar (20261116215000): lo que la tienda ya recibió, y 1 por cada envío que todavía no llega. Sin envíos, 1. */
  minimo: number;
  /** Se puede quitar porque se anotó por error: la tienda todavía no la contó ni llegó nada de ella. */
  quitable: boolean;
  /** Por qué no se puede quitar, en palabras de tienda («la tienda ya la está contando»), o `null`. */
  noSeQuita: string | null;
};

export type CompraParaCorregir = {
  id: string;
  proveedor: string;
  tipo: string;
  monto: number;
  pagado: number;
  medioPago: string | null;
  fecha: string;
  sePuede: boolean;
  motivo: string | null;
  /** El papel dice lo mismo que suman las prendas: solo entonces acompaña a las prendas al corregir. */
  cuadra: boolean;
  totalPrendas: number;
  prendas: PrendaParaCorregir[];
  /** Las activas, para elegir la categoría y la marca de una prenda de «Algo nuevo». */
  categorias: Opcion[];
  marcas: Opcion[];
  /** Las tiendas activas, para cambiar a qué tienda va una prenda que todavía no salió. */
  tiendas: Opcion[];
};

export type Opcion = { id: string; nombre: string };

const redondear = (n: number): number => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Lo que manda `fn_compra_para_corregir`. Un dato que no se entiende deja la compra en `null`: la hoja dice que no se pudo leer. */
export function leerCompraParaCorregir(data: unknown): CompraParaCorregir | null {
  if (!esObjeto(data) || !esObjeto(data.papel) || !Array.isArray(data.lineas)) return null;
  const p = data.papel;
  const id = texto(p.id);
  const monto = num(p.monto);
  const pagado = num(p.pagado);
  const totalPrendas = num(data.total_prendas);
  if (!id || monto == null || pagado == null || totalPrendas == null) return null;
  const prendas: PrendaParaCorregir[] = [];
  for (const l of data.lineas) {
    if (!esObjeto(l)) return null;
    const lid = texto(l.id);
    const cantidad = num(l.cantidad);
    const costo = num(l.costo);
    if (!lid || cantidad == null || costo == null) return null;
    const enviadas = num(l.enviadas) ?? 0;
    // Una base sin 20261116215000 no manda `envios`: la regla de antes (no baja de lo enviado, no se quita).
    const envios = esObjeto(l.envios) ? l.envios : null;
    prendas.push({
      id: lid,
      nombre: texto(l.descripcion) ?? texto(l.categoria) ?? "Prenda",
      categoriaId: texto(l.categoria_id) ?? "",
      // Sin categoría: se anotó «por definir» (ADR-0660), y así se dice.
      categoria: texto(l.categoria) ?? (texto(l.categoria_id) ? "" : TEXTO_POR_DEFINIR),
      marcaId: texto(l.marca_id) ?? "",
      marca: texto(l.marca) ?? "",
      destinoId: texto(l.destino_id),
      destino: texto(l.destino),
      productoId: texto(l.producto_id),
      esCatalogo: l.es_catalogo === true,
      cantidad,
      costo,
      precioVenta: num(l.precio_venta),
      admitePrecioCero: l.admite_precio_cero === true,
      enviadas,
      minimo: num(envios?.minimo) ?? Math.max(1, enviadas),
      quitable: envios?.quitable === true,
      noSeQuita: texto(envios?.por_que),
    });
  }
  return {
    id,
    proveedor: texto(p.proveedor) ?? "el proveedor",
    tipo: texto(p.tipo) ?? "",
    monto,
    pagado,
    medioPago: texto(p.medio_pago),
    fecha: texto(p.fecha) ?? "",
    sePuede: data.se_puede === true,
    motivo: texto(data.motivo),
    cuadra: data.cuadra === true,
    totalPrendas,
    prendas,
    categorias: leerOpciones(data.categorias),
    marcas: leerOpciones(data.marcas),
    tiendas: leerOpciones(data.tiendas),
  };
}

function leerOpciones(v: unknown): Opcion[] {
  if (!Array.isArray(v)) return [];
  const lista: Opcion[] = [];
  for (const o of v) {
    if (!esObjeto(o)) continue;
    const id = texto(o.id);
    const nombre = texto(o.nombre);
    if (id && nombre) lista.push({ id, nombre });
  }
  return lista;
}

/** Por qué una compra ya no se corrige, en palabras de tienda (las claves son las de `fn_compra_corregible`). */
export function textoMotivo(motivo: string | null): string {
  switch (motivo) {
    case "completada":
      return "Compras ya completó esta compra: ya no se corrige desde aquí. Avísale a Compras.";
    case "facturada":
      return "Compras ya registró la factura de esta compra: ya no se corrige desde aquí. Avísale a Compras.";
    case "ronda_cerrada":
      return "Esta compra es de una ronda que ya cerraste: ya no se corrige.";
    case "orden_anulada":
      return "Una de las órdenes de esta compra está anulada: avísale a Compras.";
    default:
      return "Esta compra ya no se puede corregir.";
  }
}

/** Lo que la persona escribe de una prenda (siempre texto: así se ve mientras se escribe), y si la quita porque se anotó por error. */
export type Borrador = {
  cantidad: string;
  costo: string;
  venta: string;
  nombre: string;
  categoriaId: string;
  marcaId: string;
  destinoId: string;
  quitar: boolean;
};

/** Lo que se escribe de una prenda (todo menos «quitar», que es un botón). */
export type CampoDeBorrador = Exclude<keyof Borrador, "quitar">;

/** ¿Se puede cambiar a qué tienda va? Solo si todavía no salió nada de la prenda y la orden dice a cuál va (las de antes pueden ir «por repartir»). */
export const puedeCambiarDeTienda = (p: PrendaParaCorregir): boolean => p.enviadas === 0 && p.destinoId !== null;

/** El nombre más largo que admite una línea de una orden (`fn_orden_compra_validar`). */
export const NOMBRE_MAXIMO = 200;

const dosDecimales = (n: number): string => n.toFixed(2);

export function borradorDe(p: PrendaParaCorregir): Borrador {
  return {
    cantidad: String(p.cantidad),
    costo: dosDecimales(p.costo),
    venta: p.precioVenta == null ? "" : dosDecimales(p.precioVenta),
    nombre: p.nombre,
    categoriaId: p.categoriaId,
    marcaId: p.marcaId,
    destinoId: p.destinoId ?? "",
    quitar: false,
  };
}

/** Lo que dice bajo la cantidad cuando no puede bajar más: lo que ya salió y, si todavía puede bajar algo, hasta cuánto. */
export function textoDelMinimo(p: Pick<PrendaParaCorregir, "enviadas" | "minimo">): string | null {
  if (p.enviadas === 0) return null;
  return p.minimo >= p.enviadas
    ? `Ya salieron ${p.enviadas} en un envío: no puede quedar en menos.`
    : `Ya salieron ${p.enviadas} en un envío que no llega: puede bajar hasta ${p.minimo}.`;
}

/** Lo que hay que arreglar de cada dato, o nada. Lo mismo que rechaza la base: cantidad entera de 1 a 99 999 y no menos del mínimo (lo que la
 *  tienda ya recibió, y 1 por envío que no llega), costo de S/ 0 a S/ 99 999.99, y el precio de venta de S/ 0 a S/ 5 000 (el 0 solo donde el
 *  catálogo lo admite). Una prenda que se quita no tiene nada que arreglar. */
export function problemasDePrenda(
  p: PrendaParaCorregir,
  b: Borrador,
): {
  cantidad: string | null;
  costo: string | null;
  venta: string | null;
  nombre: string | null;
  categoria: string | null;
  marca: string | null;
  tienda: string | null;
} {
  if (b.quitar) return { cantidad: null, costo: null, venta: null, nombre: null, categoria: null, marca: null, tienda: null };
  const cantidad = leerCantidad(b.cantidad);
  const venta = b.venta.trim() === "" ? (p.precioVenta == null ? "sin-cambio" : null) : leerPrecioVenta(b.venta, p.admitePrecioCero);
  // El nombre, la categoría y la marca son de «Algo nuevo»: las del catálogo no se tocan desde aquí.
  const nombre = b.nombre.trim();
  return {
    nombre: p.esCatalogo ? null : nombre === "" ? "Escribe el nombre de la prenda" : nombre.length > NOMBRE_MAXIMO ? `El nombre llega hasta ${NOMBRE_MAXIMO} letras` : null,
    // Lo que ya venía sin categoría («por definir», ADR-0660) o sin marca (opcional desde el 2026-11-11) puede seguir así: corregir otra cosa
    // no obliga a definirlo. Lo que sí tenía no se vacía.
    categoria: p.esCatalogo || b.categoriaId !== "" || p.categoriaId === "" ? null : "Elige la categoría",
    marca: p.esCatalogo || b.marcaId !== "" || p.marcaId === "" ? null : "Elige la marca",
    tienda: !puedeCambiarDeTienda(p) || b.destinoId !== "" ? null : "Elige a qué tienda va",
    cantidad:
      cantidad == null
        ? "Escribe cuántas unidades: un número entero, desde 1"
        : cantidad < p.minimo
          ? p.minimo >= p.enviadas
            ? `Ya salieron ${p.enviadas} en un envío: no puede quedar en menos`
            : `Puede bajar hasta ${p.minimo}: lo demás ya salió en un envío`
          : null,
    costo: leerPrecio(b.costo) == null ? "Escribe el precio, con hasta dos decimales" : null,
    venta:
      venta === "sin-cambio"
        ? null
        : venta == null
          ? (faltaEnPaso("venta", b.venta, p.admitePrecioCero) ?? "Escribe el precio de venta")
          : null,
  };
}

export function prendaConProblema(p: PrendaParaCorregir, b: Borrador): boolean {
  const x = problemasDePrenda(p, b);
  return Object.values(x).some((v) => v !== null);
}

/** Lo que cambió respecto a lo guardado. Un dato mal escrito no cuenta como cambio (la hoja no deja guardar mientras haya uno). */
export type CambiosDePrenda = {
  cantidad?: number;
  costo?: number;
  precioVenta?: number | null;
  descripcion?: string;
  categoriaId?: string;
  marcaId?: string;
  destinoId?: string;
  /** Se quita entera (se anotó por error): no viaja con ningún otro cambio. */
  quitar?: true;
};

/**
 * El costo que se ve en la tarjeta mientras se corrige: lo escrito, leído IGUAL que lo que se guarda (`leerPrecio`, como `cambiosDePrenda`); si
 * no se entiende, el guardado. Antes la tarjeta leía con `Number("1,299".replace(",", "."))` = 1.299 y mostraba S/ 1.30 mientras se guardaba
 * S/ 1,299 (auditoría 2026-11-12).
 */
export function costoQueSeVe(p: Pick<PrendaParaCorregir, "costo">, b: Pick<Borrador, "costo">): number {
  return leerPrecio(b.costo) ?? p.costo;
}

export function cambiosDePrenda(p: PrendaParaCorregir, b: Borrador): CambiosDePrenda {
  // Quitarla manda sobre todo lo demás: lo escrito antes de tocar «Quitar» no se manda. Solo si la base dice que se puede.
  if (b.quitar) return p.quitable ? { quitar: true } : {};
  const cambios: CambiosDePrenda = {};
  if (puedeCambiarDeTienda(p) && b.destinoId !== "" && b.destinoId !== p.destinoId) cambios.destinoId = b.destinoId;
  if (!p.esCatalogo) {
    const nombre = b.nombre.trim();
    if (nombre !== "" && nombre !== p.nombre) cambios.descripcion = nombre;
    if (b.categoriaId !== "" && b.categoriaId !== p.categoriaId) cambios.categoriaId = b.categoriaId;
    if (b.marcaId !== "" && b.marcaId !== p.marcaId) cambios.marcaId = b.marcaId;
  }
  const cantidad = leerCantidad(b.cantidad);
  if (cantidad != null && cantidad !== p.cantidad) cambios.cantidad = cantidad;
  const costo = leerPrecio(b.costo);
  if (costo != null && Math.abs(costo - p.costo) > 0.001) cambios.costo = costo;
  if (b.venta.trim() === "") {
    if (p.precioVenta != null) cambios.precioVenta = null;
  } else {
    const venta = leerPrecioVenta(b.venta, p.admitePrecioCero);
    if (venta != null && (p.precioVenta == null || Math.abs(venta - p.precioVenta) > 0.001)) cambios.precioVenta = venta;
  }
  return cambios;
}

export function prendaCambio(p: PrendaParaCorregir, b: Borrador): boolean {
  return Object.keys(cambiosDePrenda(p, b)).length > 0;
}

/** Las prendas con cambios, como las recibe `corregir_compra_rapida` (solo lo que cambió). */
export function cambiosParaLaBase(prendas: readonly PrendaParaCorregir[], borradores: ReadonlyMap<string, Borrador>): Record<string, unknown>[] {
  const lista: Record<string, unknown>[] = [];
  for (const p of prendas) {
    const b = borradores.get(p.id);
    if (!b) continue;
    const c = cambiosDePrenda(p, b);
    if (Object.keys(c).length === 0) continue;
    if (c.quitar) {
      lista.push({ item_id: p.id, quitar: true });
      continue;
    }
    lista.push({
      item_id: p.id,
      ...(c.cantidad !== undefined ? { cantidad: c.cantidad } : {}),
      ...(c.costo !== undefined ? { costo: c.costo } : {}),
      ...(c.precioVenta !== undefined ? { precio_venta: c.precioVenta } : {}),
      ...(c.descripcion !== undefined ? { descripcion: c.descripcion } : {}),
      ...(c.categoriaId !== undefined ? { categoria_id: c.categoriaId } : {}),
      ...(c.marcaId !== undefined ? { marca_id: c.marcaId } : {}),
      ...(c.destinoId !== undefined ? { destino_id: c.destinoId } : {}),
    });
  }
  return lista;
}

// ---------- El papel y el pago ----------
// Por defecto el papel acompaña a las prendas (si ya cuadraba) y lo pagado acompaña al papel: la persona no hace nada. Si el papel o el pago están mal
// anotados, los escribe a mano y lo escrito manda sobre esa cuenta (`p_papel` de `corregir_compra_rapida`).

/** Lo que escribe: cuánto dice el papel, cuánto pagó y cómo. Siempre texto, como se ve mientras se escribe. */
export type PapelBorrador = { monto: string; pagado: string; medio: MedioPagoCompra | "" };

/** El tope del papel (`monto <= 1000000` de `compra_papeles`). */
export const PAPEL_MAXIMO = 1_000_000;

const MEDIOS: readonly string[] = ["yape", "efectivo", "transferencia"];

/** Con qué se abre la pantalla del papel: lo que saldría solo (la cuenta automática). */
export function papelBorradorDe(monto: number, pagado: number, medio: string | null): PapelBorrador {
  return { monto: monto.toFixed(2), pagado: pagado.toFixed(2), medio: medio && MEDIOS.includes(medio) ? (medio as MedioPagoCompra) : pagado > 0 ? "yape" : "" };
}

/** Lo que hay que arreglar del papel y del pago, o nada. Lo mismo que rechaza la base: el papel de más de cero a S/ 1 000 000, lo pagado de cero al
 *  papel (cero = lo paga Compras) y, si pagó algo, cómo. */
export function problemasDePapel(b: PapelBorrador): { monto: string | null; pagado: string | null; medio: string | null } {
  const monto = leerMontoPlata(b.monto);
  const pagado = leerMontoPlata(b.pagado);
  const montoMal =
    monto == null || monto <= 0 || monto > PAPEL_MAXIMO || Math.abs(Math.round(monto * 100) - monto * 100) > 1e-6
      ? "Escribe lo que dice el papel, con hasta dos decimales"
      : null;
  const pagadoMal =
    pagado == null || pagado < 0
      ? "Escribe cuánto pagaste (0 si se lo paga Compras)"
      : monto != null && pagado > monto + 1e-9
        ? "No puede ser más que lo que dice el papel"
        : null;
  const medioMal = pagado != null && pagado > 0 && b.medio === "" ? "Elige cómo pagaste: Yape, efectivo o transferencia" : null;
  return { monto: montoMal, pagado: pagadoMal, medio: medioMal };
}

export function papelConProblema(b: PapelBorrador): boolean {
  return Object.values(problemasDePapel(b)).some((v) => v !== null);
}

/** Lo que se manda como `p_papel`: los tres datos leídos. Con cero pagado, sin método. */
export function papelParaLaBase(b: PapelBorrador): { monto: number; pagado: number; medio_pago: MedioPagoCompra | null } {
  const pagado = leerMontoPlata(b.pagado) ?? 0;
  return { monto: leerMontoPlata(b.monto) ?? 0, pagado, medio_pago: pagado > 0 && b.medio !== "" ? b.medio : null };
}

export type CuentaDeLaCorreccion = {
  /** Cuántos datos cambian (unidades, costo y venta de cada prenda cuentan por separado). */
  datos: number;
  /** Cuántas prendas tienen algún cambio. */
  prendas: number;
  monto: number;
  pagado: number;
  /** Lo que cambia tu plata para comprar: positivo, sube (te vuelve plata); negativo, baja. */
  plata: number;
  /** Lo que le falta pagar a Compras después de corregir. */
  falta: number;
  papelAcompana: boolean;
  /** Lo que suman las prendas con lo escrito (para decir si cuadra con el papel). */
  prendasSuman: number;
};

/** La cuenta de `corregir_compra_rapida`: el papel acompaña si ya cuadraba con las prendas; lo pagado acompaña (pagó todo → todo el monto nuevo;
 *  una parte → no pasa del monto nuevo). */
export function cuentaDeLaCorreccion(
  c: CompraParaCorregir,
  borradores: ReadonlyMap<string, Borrador>,
  /** Lo que la persona escribió del papel y el pago: si está bien escrito, manda sobre la cuenta automática. */
  papel?: PapelBorrador | null,
): CuentaDeLaCorreccion {
  let datos = 0;
  let prendas = 0;
  let despues = 0;
  for (const p of c.prendas) {
    const b = borradores.get(p.id);
    // Una prenda con un dato que no se entiende no suma a la cuenta: el botón de guardar sigue apagado hasta que se arregle.
    const cambios = b && !prendaConProblema(p, b) ? cambiosDePrenda(p, b) : {};
    const n = Object.keys(cambios).length;
    datos += n;
    if (n > 0) prendas += 1;
    if (cambios.quitar) continue;
    despues += (cambios.cantidad ?? p.cantidad) * (cambios.costo ?? p.costo);
  }
  const papelAcompana = c.cuadra;
  let monto = papelAcompana ? redondear(despues) : c.monto;
  const pagoTodo = Math.abs(c.pagado - c.monto) < 0.005;
  let pagado = redondear(pagoTodo ? monto : Math.min(c.pagado, monto));
  if (papel && !papelConProblema(papel)) {
    // Lo escrito manda; cuenta como cambio de la persona lo que se aparta de lo que habría salido solo (y el método, si cambia).
    const escrito = papelParaLaBase(papel);
    datos += (Math.abs(escrito.monto - monto) > 0.005 ? 1 : 0) + (Math.abs(escrito.pagado - pagado) > 0.005 ? 1 : 0);
    datos += escrito.pagado > 0 && escrito.medio_pago !== c.medioPago ? 1 : 0;
    monto = escrito.monto;
    pagado = escrito.pagado;
  }
  return { datos, prendas, monto, pagado, plata: redondear(c.pagado - pagado), falta: redondear(monto - pagado), papelAcompana, prendasSuman: redondear(despues) };
}

/** Una compra se queda con al menos una prenda (la base lo exige): ¿se están quitando todas? */
export function seQuitanTodas(c: Pick<CompraParaCorregir, "prendas">, borradores: ReadonlyMap<string, Borrador>): boolean {
  return c.prendas.length > 0 && c.prendas.every((p) => borradores.get(p.id)?.quitar === true);
}

/** Lo que pasa con su plata, dicho en una frase. */
export function textoDeLaPlata(plata: number): string {
  if (Math.abs(plata) < 0.005) return "Tu plata para comprar no cambia";
  return plata > 0 ? `Tu plata sube ${soles(plata)}` : `Tu plata baja ${soles(-plata)}`;
}

/** «3 cambios» o «1 cambio»: lo que cuenta el pie de la hoja. */
export function textoDeCambios(datos: number): string {
  return datos === 1 ? "1 cambio" : `${datos} cambios`;
}

// ---------- Revisar antes de guardar: «Antes → Ahora» ----------

export type LineaAntesAhora = { clave: string; titulo: string; antes: string; ahora: string };

const unidades = (n: number): string => (n === 1 ? "1 unidad" : `${n} unidades`);

/** Solo lo que cambió, una línea por dato, en el orden de la compra (las prendas primero, el papel y el pago al final), con la cuenta ya hecha. */
export function lineasAntesAhora(
  c: CompraParaCorregir,
  borradores: ReadonlyMap<string, Borrador>,
  papel: PapelBorrador | null,
): LineaAntesAhora[] {
  const lineas: LineaAntesAhora[] = [];
  for (const p of c.prendas) {
    const b = borradores.get(p.id);
    if (!b || prendaConProblema(p, b)) continue;
    const x = cambiosDePrenda(p, b);
    if (x.quitar) {
      lineas.push({ clave: `${p.id}-quitar`, titulo: p.nombre, antes: `${unidades(p.cantidad)} · ${soles(p.cantidad * p.costo)}`, ahora: "Se quita: se anotó por error" });
      continue;
    }
    const de = (campo: string) => `${p.nombre} · ${campo}`;
    if (x.descripcion !== undefined) lineas.push({ clave: `${p.id}-nombre`, titulo: de("nombre"), antes: p.nombre, ahora: x.descripcion });
    if (x.categoriaId !== undefined)
      lineas.push({ clave: `${p.id}-categoria`, titulo: de("categoría"), antes: p.categoria, ahora: c.categorias.find((o) => o.id === x.categoriaId)?.nombre ?? "otra" });
    if (x.marcaId !== undefined)
      lineas.push({ clave: `${p.id}-marca`, titulo: de("marca"), antes: p.marca, ahora: c.marcas.find((o) => o.id === x.marcaId)?.nombre ?? "otra" });
    if (x.destinoId !== undefined)
      lineas.push({ clave: `${p.id}-tienda`, titulo: de("tienda"), antes: p.destino ?? "sin tienda", ahora: c.tiendas.find((o) => o.id === x.destinoId)?.nombre ?? "otra" });
    if (x.cantidad !== undefined) lineas.push({ clave: `${p.id}-cantidad`, titulo: de("unidades"), antes: unidades(p.cantidad), ahora: unidades(x.cantidad) });
    if (x.costo !== undefined) lineas.push({ clave: `${p.id}-costo`, titulo: de("costo"), antes: soles(p.costo), ahora: soles(x.costo) });
    if (x.precioVenta !== undefined)
      lineas.push({ clave: `${p.id}-venta`, titulo: de("se vende a"), antes: p.precioVenta == null ? "sin precio" : soles(p.precioVenta), ahora: x.precioVenta == null ? "sin precio" : soles(x.precioVenta) });
  }
  const cuenta = cuentaDeLaCorreccion(c, borradores, papel);
  if (Math.abs(cuenta.monto - c.monto) > 0.005) lineas.push({ clave: "monto", titulo: "Lo que dice el papel", antes: soles(c.monto), ahora: soles(cuenta.monto) });
  if (Math.abs(cuenta.pagado - c.pagado) > 0.005) lineas.push({ clave: "pagado", titulo: "Lo que pagaste", antes: soles(c.pagado), ahora: soles(cuenta.pagado) });
  if (papel && !papelConProblema(papel)) {
    const medio = papelParaLaBase(papel).medio_pago;
    if (cuenta.pagado > 0 && medio !== c.medioPago) lineas.push({ clave: "medio", titulo: "Cómo pagaste", antes: textoMedio(c.medioPago), ahora: textoMedio(medio) });
  }
  return lineas;
}

function textoMedio(m: string | null): string {
  return m === "yape" ? "Yape" : m === "efectivo" ? "Efectivo" : m === "transferencia" ? "Transferencia" : "Nada";
}

// ---------- El rastro, tal como lo manda `fn_compra_correcciones` ----------

/** `bolsa`: la tienda de la bolsa que cambió, en una compra anotada por bolsa (ADR-0782). */
export type CambioHecho = { campo: string; antes: string | null; despues: string | null; prenda: string | null; bolsa?: string | null };
export type CorreccionHecha = { lote: string; cuando: string; quien: string | null; cambios: CambioHecho[] };

const NOMBRE_DE_CAMPO: Record<string, string> = {
  cantidad: "unidades",
  costo: "costo",
  precio_venta: "se vende a",
  nombre: "nombre",
  categoria: "categoría",
  marca: "marca",
  tienda: "tienda",
  monto: "lo que dice el papel",
  pagado: "lo que pagó",
  medio_pago: "cómo pagó",
  quitada: "se quitó",
  proveedor: "quién la vendió",
  tipo: "qué papel dieron",
  fecha: "el día",
  foto: "la foto del papel",
  prendas: "prendas",
  sticker: "sticker",
  bolsa_agregada: "bolsa",
  bolsa_quitada: "bolsa",
};
/** En el orden del formulario: la base no promete ninguno. */
const ORDEN_DE_CAMPO = ["marca", "proveedor", "tienda", "monto", "pagado", "medio_pago", "tipo", "fecha", "foto", "sticker", "prendas", "bolsa_agregada", "bolsa_quitada"];

/** Lo que manda la base; lo ilegible se descarta (nunca una corrección a medias). */
export function leerCorrecciones(data: unknown): CorreccionHecha[] {
  if (!Array.isArray(data)) return [];
  const lista: CorreccionHecha[] = [];
  for (const d of data) {
    if (!esObjeto(d) || !Array.isArray(d.cambios)) continue;
    const lote = texto(d.lote);
    const cuando = texto(d.cuando);
    if (!lote || !cuando) continue;
    const cambios: CambioHecho[] = [];
    for (const c of d.cambios) {
      if (!esObjeto(c)) continue;
      const campo = texto(c.campo);
      if (campo) cambios.push({ campo, antes: typeof c.antes === "string" ? c.antes : null, despues: typeof c.despues === "string" ? c.despues : null, prenda: texto(c.prenda), ...(texto(c.bolsa) ? { bolsa: texto(c.bolsa) } : {}) });
    }
    // Una compra por bolsa: primero el papel y después, tienda por tienda, sus bolsas. Con prendas, o un gasto, como vienen.
    if (cambios.every((c) => c.prenda === null && ORDEN_DE_CAMPO.includes(c.campo))) {
      const lugar = (c: CambioHecho) => ORDEN_DE_CAMPO.indexOf(c.campo);
      cambios.sort((a, b) => (a.bolsa ?? "").localeCompare(b.bolsa ?? "") || lugar(a) - lugar(b));
    }
    if (cambios.length > 0) lista.push({ lote, cuando, quien: texto(d.quien), cambios });
  }
  return lista;
}

/** Un cambio del rastro, por partes: qué dato y cómo pasó de uno a otro. */
export function partesDeCambio(c: CambioHecho): { dato: string; cambio: string } {
  // Una prenda quitada ya no existe: su nombre y lo que decía vienen en «antes» («Lentes · 3 × S/ 5.40»).
  if (c.campo === "quitada") return { dato: c.antes ?? "Una prenda", cambio: "se quitó, se anotó por error" };
  const de = c.prenda ?? (c.bolsa ? `Bolsa de ${nombreCortoTienda(c.bolsa)}` : null);
  const cuantas = (v: string | null) => `${v ?? "0"} ${v === "1" ? "prenda" : "prendas"}`;
  if (c.campo === "bolsa_agregada") return { dato: de ?? "Una bolsa", cambio: `se agregó, con ${cuantas(c.despues)}` };
  if (c.campo === "bolsa_quitada") return { dato: de ?? "Una bolsa", cambio: `se quitó, tenía ${cuantas(c.antes)}` };
  const dato = `${de ? `${de}, ` : ""}${c.bolsa && c.campo === "monto" ? "su parte del papel" : (NOMBRE_DE_CAMPO[c.campo] ?? c.campo)}`;
  if (c.campo === "foto") return { dato, cambio: c.antes === null ? "se agregó" : "se cambió por otra" };
  const dinero = c.campo === "costo" || c.campo === "precio_venta" || c.campo === "monto" || c.campo === "pagado";
  const ver = (v: string | null): string => {
    if (v == null) return "nada";
    if (dinero) return Number.isFinite(Number(v)) ? soles(Number(v)) : v;
    if (c.campo === "medio_pago") return textoMedio(v);
    if (c.campo === "tipo") return TIPOS_PAPEL[v as TipoPapel]?.nombre ?? v;
    if (c.campo === "fecha") return diaMes(v);
    if (c.campo === "tienda" && c.bolsa) return nombreCortoTienda(v);
    return v;
  };
  return { dato, cambio: `${ver(c.antes)} → ${ver(c.despues)}` };
}

/** Un cambio del rastro en una frase: «Polo Venus, costo: S/ 22.00 → S/ 25.50». */
export function textoDeCambio(c: CambioHecho): string {
  const { dato, cambio } = partesDeCambio(c);
  return `${dato}: ${cambio}`;
}
