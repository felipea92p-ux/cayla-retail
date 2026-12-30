import { claveDe, separadoParaBase, type ClaveLinea, type ConteoDeLinea, type ConteosDelEnvio, type Separado } from "./recepcion-conteo-reglas";

// Lo último que ESTA PESTAÑA supo de cada línea de un envío que se está contando (Recibir ▸ Contar).
//
// POR QUÉ EXISTE (medido en local el 2026-11-11, envío ENV-001244). Contar se guarda solo, línea por línea, y no le avisa al router: un
// `router.refresh()` por toque rehace la página entera. Al volver a la pantalla con «atrás», Next no le pregunta al servidor: dibuja la
// página que guardó, con lo contado de cuando se leyó (lo mismo por un enlace antes de los 30 s de `staleTimes`). La pantalla mostraba el
// número de ANTES del último guardado, y el siguiente toque guardaba encima de ese número viejo: `guardar_conteo_envio` recibe el número
// entero y gana el último. Una prenda contada se perdía sin que nadie lo pidiera, y lo contado en una recepción termina en el stock.
//
// QUÉ HACE. Recuerda, por envío y por línea, la versión más alta que esta pestaña guardó o releyó, y la pantalla arranca de ahí. Vive en
// la memoria de la pestaña, igual que la página que guarda el router: nacen y mueren juntas (una recarga vacía las dos, y entonces la
// página viene nueva del servidor). Por eso no va a `localStorage`: ahí sobreviviría a la lectura que la corrige.
//
// CONTRATO
//   PROMETE: que lo recordado de una línea nunca retrocede (`despacho_conteos.version` solo sube y ninguna función borra filas), y que al
//            mezclar manda la versión más alta; en un empate manda la página, que trae al día lo que no lleva versión (lo que ya entró al
//            stock, lo pendiente).
//   ASUME: que quien guarda o relee una línea lo anota aquí (`RecibirContando`) y que la pantalla se dibuja con `conLoMasNuevo`. En el
//          servidor nadie anota: la memoria está vacía y no se comparte entre personas.
//   TAMBIÉN (auditoría 2026-12-30): `conteoTrasLlevar` dice, sin esperar la relectura, cómo queda una línea cuando una prenda suya entra
//            al stock, y `loQueLaLecturaNoTrae` cuida que una relectura que salió antes de un guardado no lo tape.
//            `lineaRecienCreada` reconoce, entre lo recién leído, la línea que se mandó a crear cuando su respuesta se perdió.
//   NO HACE: no sabe lo que otra persona u otra pestaña guardó después de la lectura de la página, y no recuerda el estado del envío ni
//            sus cierres: solo las líneas contadas. Eso llega pidiendo la página de nuevo cuando lo que se dibuja es una copia guardada
//            (`lib/copia-de-pagina.ts`, la misma idea que el Conteo de inventario); mientras llega, y si no llega, vale lo recordado.

const recordados = new Map<string, Map<ClaveLinea, ConteoDeLinea>>();

/** Anota líneas de un envío recién guardadas o releídas. De cada una se queda la versión más alta; con la misma, la que llega (se leyó después). */
export function recordarConteos(despachoId: string, conteos: readonly ConteoDeLinea[]): void {
  if (conteos.length === 0) return;
  const delEnvio = recordados.get(despachoId) ?? new Map<ClaveLinea, ConteoDeLinea>();
  for (const c of conteos) {
    const clave = claveDe(c);
    const ya = delEnvio.get(clave);
    if (!ya || c.version >= ya.version) delEnvio.set(clave, c);
  }
  recordados.set(despachoId, delEnvio);
}

/** Lo que la pestaña recuerda de un envío, por clave de línea. Vacío si no guardó ni releyó nada de él desde que se cargó. */
export function conteosRecordados(despachoId: string): Record<string, ConteoDeLinea> {
  return Object.fromEntries(recordados.get(despachoId) ?? []);
}

/**
 * Lo contado que vale: lo que leyó la página y, encima, las líneas que se supieron después. Línea por línea gana la versión más alta
 * (una línea que la página todavía no traía, entra); con la misma versión manda la página.
 */
export function conLoMasNuevo(base: ConteosDelEnvio | null, masNuevos: Readonly<Record<string, ConteoDeLinea>>): ConteosDelEnvio | null {
  if (!base) return null;
  const porClave = new Map(base.conteos.map((c) => [claveDe(c), c] as const));
  for (const [clave, c] of Object.entries(masNuevos)) {
    const ya = porClave.get(clave as ClaveLinea);
    if (!ya || c.version > ya.version) porClave.set(clave as ClaveLinea, c);
  }
  return { ...base, conteos: [...porClave.values()] };
}

/**
 * Cómo queda una línea cuando una prenda suya entra al stock (`llevar_al_stock_ahora`), dicho en la pantalla en el mismo instante en que
 * la base responde. Hace lo mismo que la base: lo contado no cambia, lo que entró sale de lo separado (si de esa prenda queda algo, queda
 * sin tallas), sube lo que ya está en el stock y la versión avanza una vez por tanda.
 *
 * POR QUÉ (reproducido en local el 2026-12-30): la pantalla esperaba la relectura para enterarse. En ese rato la línea seguía mostrando la
 * prenda como «por llevar»; un toque en otra prenda de la misma línea armaba lo escrito sobre esa foto vieja y, al guardarse, la prenda que
 * ya había entrado volvía a quedar separada, lista para entrar otra vez.
 *
 * Devuelve `null` si la línea que se conoce ya no tiene esa prenda separada con esas unidades (ya se supo por otro lado): ahí no se inventa
 * nada y manda la relectura.
 */
export function conteoTrasLlevar(c: ConteoDeLinea, productoId: string, unidades: number, tandas = 1): ConteoDeLinea | null {
  const suya = c.separado.prendas.find((p) => p.productoId === productoId);
  if (!suya || unidades <= 0 || suya.cantidad < unidades) return null;
  const prendas = c.separado.prendas.flatMap((p) => (p.productoId !== productoId ? [p] : p.cantidad > unidades ? [{ ...p, cantidad: p.cantidad - unidades, variantes: null }] : []));
  return { ...c, separado: { ...c.separado, prendas }, enStock: c.enStock + unidades, version: c.version + Math.max(1, tandas) };
}

/**
 * De lo que esta pestaña guardó, lo que una relectura todavía no trae (salió antes de ese guardado): se conserva. Lo demás se suelta, porque
 * la relectura ya lo dice. Vaciar todo borraba de la pantalla un toque guardado entre que la relectura salió y volvió.
 */
export function loQueLaLecturaNoTrae(locales: Readonly<Record<string, ConteoDeLinea>>, leidos: readonly ConteoDeLinea[]): Record<string, ConteoDeLinea> {
  const versiones = new Map(leidos.map((c) => [claveDe(c) as string, c.version] as const));
  return Object.fromEntries(Object.entries(locales).filter(([clave, c]) => c.version > (versiones.get(clave) ?? -1)));
}

/** Lo que se mandó al crear una línea fuera de la guía. */
export type LineaMandadaACrear = { contadas: number; separado: Separado; proveedorId: string | null; categoriaId: string; marcaId: string | null };

/**
 * Se mandó a crear una línea fuera de la guía y no volvió respuesta: pudo crearse (`guardar_conteo_envio` no lleva marca de intento, así que
 * repetirlo crea OTRA línea igual). Entre lo recién leído, la que esta pestaña no conocía y calza con lo que se mandó (de quién, qué
 * categoría, qué marca, cuántas y el mismo reparto) es esa: se adopta en vez de crearla otra vez. Con varias iguales, la primera: son la
 * misma cosa repetida, y adoptar una evita sumar otra. Sin ninguna, `null`: no llegó, y se puede volver a intentar.
 */
export function lineaRecienCreada(conocidas: ReadonlySet<ClaveLinea>, leidos: readonly ConteoDeLinea[], mandado: LineaMandadaACrear): ConteoDeLinea | null {
  const reparto = JSON.stringify(separadoParaBase(mandado.separado));
  const iguales = leidos.filter(
    (c) =>
      c.despachoItemId === null &&
      c.extraPosicion !== null &&
      !conocidas.has(claveDe(c)) &&
      c.contadas === mandado.contadas &&
      // Sin proveedor mandado, la base pone el suyo (el del envío sin aviso o el de la marca): no se compara.
      (mandado.proveedorId === null || c.proveedor?.id === mandado.proveedorId) &&
      (c.categoria?.id ?? null) === mandado.categoriaId &&
      (c.marca?.id ?? null) === mandado.marcaId &&
      JSON.stringify(separadoParaBase(c.separado)) === reparto,
  );
  return [...iguales].sort((a, b) => (a.extraPosicion ?? 0) - (b.extraPosicion ?? 0))[0] ?? null;
}
