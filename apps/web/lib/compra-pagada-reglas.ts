import { IGV_PORCENTAJE } from "./comprobantes-produccion-reglas";

// «Lo que pagué» (ADR-0707, actividad 1). Puro: sin React ni red.
//
// EL PROBLEMA. Quien compra tela para el Taller sabe dos cosas: cuántos metros llegaron de cada color y cuánto pagó en total. La hoja le
// pedía una tercera que no tiene: el precio por metro, sin IGV. En producción, la única compra con factura del Taller quedó anotada como
// «1 metro a S/ 4,319.00»: el total, escrito donde iba el precio.
//
// CONTRATO
//   PROMETE: partir lo pagado entre las líneas de la compra al céntimo (la suma de las partes ES lo pagado sin IGV, siempre), y dar por
//            línea un costo por unidad a 4 decimales que la base redondea de vuelta a esa misma parte.
//   ASUME:   las cantidades ya vienen en la unidad del libro (metros, unidades) y son mayores que cero; lo pagado es un monto en soles.
//   NO HACE: no decide si hubo factura (lo contesta la persona) ni toca pagos, proveedor o papel (eso es de `insumo-compra-reglas.ts`).

/** «¿Te van a dar factura?» Con «no sé», todo lo pagado cuenta como costo y la compra queda por revisar. */
export type HayFactura = "si" | "no" | "no_se";

const aCentimos = (soles: number): number => Math.round((soles + Number.EPSILON) * 100);

/**
 * Lo pagado, partido en lo que es costo y lo que es IGV. Solo una factura separa IGV: una nota de venta o un pago sin papel es costo entero.
 * Ej.: S/ 4,319.00 con factura → S/ 3,660.17 de costo y S/ 658.83 de IGV. Sin factura → S/ 4,319.00 de costo.
 */
export function separarIgv(pagado: number, factura: HayFactura): { costo: number; igv: number; porRevisar: boolean } {
  const total = aCentimos(pagado);
  if (factura !== "si") return { costo: total / 100, igv: 0, porRevisar: factura === "no_se" };
  const costo = Math.round((total * 100) / (100 + IGV_PORCENTAJE));
  return { costo: costo / 100, igv: (total - costo) / 100, porRevisar: false };
}

export type LineaComprada = {
  clave: string;
  /** En la unidad del libro (metros, unidades). */
  cantidad: number;
  /** Solo si este color costó distinto y la persona sabe cuánto fue (sin IGV). Sin dato, se lleva su parte de lo que queda. */
  importePropio?: number;
};

export type ParteDeLaCompra = {
  clave: string;
  /** Su parte de lo pagado, sin IGV, en soles con dos decimales. */
  importe: number;
  /** Por unidad del libro, a 4 decimales: lo que se le manda a la base. */
  costoUnitario: number;
  /** Lo que la base va a calcular con ese costo (cantidad × costo, a centavos). Distinto de `importe` solo si `cuadra` es falso. */
  importeEnLaBase: number;
  cuadra: boolean;
};

export type RepartoDeLoPagado =
  | { ok: true; partes: ParteDeLaCompra[]; cuadra: boolean }
  | { ok: false; problema: "sin_lineas" | "cantidad_invalida" | "sin_monto" | "lo_propio_pasa_del_total" | "sobra_sin_donde_ponerlo" };

/**
 * Parte el costo (lo pagado sin IGV) entre las líneas. Las que traen `importePropio` lo conservan; lo que queda se reparte entre las demás
 * en proporción a su cantidad, por resto mayor: los céntimos que sobran van a las fracciones más grandes y, a igual fracción, en el orden
 * de la hoja. Mismo ingreso, mismo resultado, y la suma de las partes es exactamente el costo.
 */
export function repartirLoPagado(lineas: readonly LineaComprada[], costo: number): RepartoDeLoPagado {
  if (lineas.length === 0) return { ok: false, problema: "sin_lineas" };
  if (lineas.some((l) => !Number.isFinite(l.cantidad) || l.cantidad <= 0)) return { ok: false, problema: "cantidad_invalida" };
  const total = aCentimos(costo);
  if (!Number.isFinite(costo) || total <= 0) return { ok: false, problema: "sin_monto" };

  const propios = lineas.map((l) => (l.importePropio === undefined ? null : aCentimos(l.importePropio)));
  if (propios.some((p) => p !== null && p <= 0)) return { ok: false, problema: "sin_monto" };
  const fijo = propios.reduce<number>((s, p) => s + (p ?? 0), 0);
  const libres = lineas.map((l, i) => ({ i, cantidad: l.cantidad })).filter(({ i }) => propios[i] === null);
  const queda = total - fijo;
  if (queda < 0 || (queda === 0 && libres.length > 0)) return { ok: false, problema: "lo_propio_pasa_del_total" };
  if (queda > 0 && libres.length === 0) return { ok: false, problema: "sobra_sin_donde_ponerlo" };

  const centimos = propios.map((p) => p ?? 0);
  if (libres.length > 0) {
    // Las cantidades llevan hasta 3 decimales (53.300 m): se pasan a milésimas para repartir con enteros, sin punto flotante.
    const pesos = libres.map((l) => Math.round(l.cantidad * 1000));
    const pesoTotal = pesos.reduce((s, p) => s + p, 0);
    const abajo = pesos.map((p) => Math.floor((queda * p) / pesoTotal));
    let resto = queda - abajo.reduce((s, c) => s + c, 0);
    const orden = pesos.map((p, k) => ({ k, fraccion: (queda * p) % pesoTotal })).sort((a, b) => b.fraccion - a.fraccion || a.k - b.k);
    for (const { k } of orden) {
      if (resto === 0) break;
      abajo[k]! += 1;
      resto -= 1;
    }
    libres.forEach((l, k) => (centimos[l.i] = abajo[k]!));
  }
  if (centimos.some((c) => c <= 0)) return { ok: false, problema: "sin_monto" };

  const partes = lineas.map((l, i) => {
    const importe = centimos[i]! / 100;
    const { costoUnitario, importeEnLaBase } = costoQueCuadra(l.cantidad, importe);
    return { clave: l.clave, importe, costoUnitario, importeEnLaBase, cuadra: importeEnLaBase === importe };
  });
  return { ok: true, partes, cuadra: partes.every((p) => p.cuadra) };
}

/**
 * Los céntimos que la base va a guardar por una línea: `round(cantidad × costo, 2)` con sus decimales exactos (mitad hacia arriba), no en
 * coma flotante. 750 m a S/ 10.1549 son S/ 7,616.175: la base guarda 7,616.18 y una cuenta en coma flotante daba 7,616.17.
 * `costoEnDiezmilesimas`: el costo por unidad × 10 000, entero.
 */
function centimosEnLaBase(cantidad: number, costoEnDiezmilesimas: number): number {
  const producto = BigInt(Math.round(cantidad * 1000)) * BigInt(costoEnDiezmilesimas);
  return Number((producto + BigInt(50000)) / BigInt(100000));
}

/**
 * El costo por unidad, a 4 decimales, que la base redondea de vuelta al importe: `round(cantidad × costo, 2) = importe`.
 * La base guarda el costo por unidad, no el importe; si se manda el cociente a secas, 75 m de S/ 1,165.19 pueden volver como 1,165.20.
 * Hasta 100 unidades por línea siempre existe uno que cuadra (cada 0.0001 mueve menos de un céntimo). Con más, puede no existir:
 * entonces se devuelve el más cercano y `importeEnLaBase` dice lo que va a quedar, para que la hoja lo muestre antes de guardar.
 */
export function costoQueCuadra(cantidad: number, importe: number): { costoUnitario: number; importeEnLaBase: number } {
  const objetivo = aCentimos(importe);
  const centro = Math.round((importe / cantidad) * 10000);
  let mejor = { costo: centro, diferencia: Number.POSITIVE_INFINITY };
  for (const paso of [0, 1, -1, 2, -2, 3, -3]) {
    const costo = centro + paso;
    if (costo <= 0) continue;
    const diferencia = Math.abs(centimosEnLaBase(cantidad, costo) - objetivo);
    if (diferencia < mejor.diferencia) mejor = { costo, diferencia };
    if (diferencia === 0) break;
  }
  return { costoUnitario: mejor.costo / 10000, importeEnLaBase: centimosEnLaBase(cantidad, mejor.costo) / 100 };
}

/** Por debajo de esto, un precio por metro casi seguro es un error de tecleo (hay una tela en producción a S/ 0.34 el metro). */
export const COSTO_MINIMO_CREIBLE = 1;
/** Cuántas veces puede alejarse del último precio de la misma tela antes de avisar. */
export const VECES_DEL_ULTIMO_PRECIO = 5;

/**
 * Un aviso, nunca un freno: el precio que salió de la cuenta se ve raro. `ultimo` es el costo del último ingreso de esa misma tela, si hubo.
 * Solo aplica a telas: un botón de S/ 0.20 es un precio normal.
 */
export function precioRaro(costoUnitario: number, ultimo?: number | null): "muy_bajo" | "muy_distinto_del_ultimo" | null {
  if (costoUnitario < COSTO_MINIMO_CREIBLE) return "muy_bajo";
  if (ultimo && ultimo > 0 && (costoUnitario >= ultimo * VECES_DEL_ULTIMO_PRECIO || costoUnitario * VECES_DEL_ULTIMO_PRECIO <= ultimo)) return "muy_distinto_del_ultimo";
  return null;
}
