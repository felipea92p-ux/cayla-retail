/**
 * El pulso de la pestaña (ADR-0758) — la parte pura: a quién le toca latir, cuándo, y cómo se lee lo que responde la base.
 *
 * EL PROBLEMA. Cada pieza que necesita saber «¿cambió algo?» tenía su propio reloj contra la base: el marco miraba precios y campañas
 * cada 10 s, Vender además sus cuatro listas, los tickets del piso cada 5 s, las estaciones de impresión cada 5 y 10 s, el turno cada
 * 20 s y la caja cada 5 s. Una pestaña de Vender hacía unas 50 peticiones por minuto, casi todas para oír «nada». Ahora la pestaña
 * tiene UN reloj: en cada latido junta lo que le toca a cada pieza en una sola petición a `retail.fn_pulso`, y cada pieza relee lo
 * suyo solo si su señal cambió.
 *
 * LA REGLA QUE NO SE NEGOCIA: nadie se entera más tarde que antes. Cada pieza declara su periodo de siempre y el pulso la atiende a
 * más tardar cuando se cumple; si otra pieza late un poco antes, la atiende con ella (así dos piezas con el mismo ritmo comparten el
 * viaje aunque se hayan montado en momentos distintos). Y la que después del latido tiene que ir a buscar algo late un poco antes, lo que
 * tarda ese viaje (`adelanto`).
 */

/** Las señales que `retail.fn_pulso` sabe responder. Una que la base no conozca simplemente no viene. */
export type Senal = "catalogo" | "campanas" | "tickets" | "impresiones" | "etiquetas" | "turno" | "caja";

/** Lo que respondió la base: una clave por señal pedida. `null` en una señal = «no te lo puedo decir: pregunta como siempre». */
export type Latido = Partial<Record<Senal, unknown>>;

/** Lo que pide una pieza al suscribirse. */
export type Pedido = {
  ubicacionId: string;
  senales: readonly Senal[];
  /** Cada cuánto preguntaba su sondeo de siempre: el pulso la atiende a más tardar con ese ritmo. */
  cadaMs: number;
  /** ¿Sigue latiendo con la pestaña oculta? Solo las estaciones de impresión, que imprimen sin que nadie mire. */
  oculta?: boolean;
  /** ¿Después del latido tiene que ir a la base por lo suyo? (la lista de turno, la boleta, las campañas). Ver `adelanto`. */
  segundoViaje?: boolean;
  /** La caja cuyo sello pide la señal `caja`. */
  cajaId?: string | null;
};

/** Una pieza suscrita y cuándo le toca (reloj del navegador, en ms). */
export type Turno = { id: number; pedido: Pedido; toca: number };

const puedeLatir = (pedido: Pedido, visible: boolean) => visible || pedido.oculta === true;

/** El compás de la pestaña: el periodo de la pieza que más seguido pregunta, entre las que pueden latir ahora. `null` si ninguna. */
export function compas(turnos: readonly Turno[], visible: boolean): number | null {
  const periodos = turnos.filter((t) => puedeLatir(t.pedido, visible)).map((t) => t.pedido.cadaMs);
  return periodos.length > 0 ? Math.min(...periodos) : null;
}

/** Cuánto falta para el próximo latido (0 = ya). `null` si ninguna pieza puede latir ahora (la pestaña oculta y sin estaciones). */
export function faltaParaLatir(turnos: readonly Turno[], visible: boolean, ahora: number): number | null {
  const tocan = turnos.filter((t) => puedeLatir(t.pedido, visible)).map((t) => t.toca);
  return tocan.length > 0 ? Math.max(0, Math.min(...tocan) - ahora) : null;
}

/**
 * A quiénes se atiende en un latido que ocurre `ahora`: a las piezas que ya les tocaba y a las que les tocaría antes de medio compás.
 * Adelantar a esas últimas es lo que junta los viajes: una pieza de 10 s montada 2 s después de otra de 5 s queda al paso de ella desde
 * el primer latido, en vez de pedir aparte para siempre. Medio compás y no uno entero: con uno entero, el retraso de milisegundos de
 * un temporizador haría que la pieza de 10 s se atendiera en cada latido de 5 s.
 */
export function aQuienesLesToca(turnos: readonly Turno[], visible: boolean, ahora: number): number[] {
  const c = compas(turnos, visible);
  if (c === null) return [];
  return turnos.filter((t) => puedeLatir(t.pedido, visible) && t.toca <= ahora + c / 2).map((t) => t.id);
}

/**
 * Cuándo le vuelve a tocar a una pieza que se acaba de atender. Si se la atendió a su hora (o unos milisegundos tarde, porque el
 * temporizador del navegador nunca llega antes), la próxima es un periodo después de cuando LE TOCABA: el retraso no se acumula y en
 * una hora late las mismas veces que su reloj de antes. Si se la atendió antes de tiempo (iba al paso de otra pieza, o pidió latir
 * ya) o se le pasó un periodo entero (la pestaña estuvo oculta), la próxima es un periodo después de ahora.
 */
export function proximaVez(tocaba: number, cadaMs: number, ahora: number): number {
  return tocaba <= ahora && tocaba + cadaMs > ahora ? tocaba + cadaMs : ahora + cadaMs;
}

/**
 * Cuánto se le adelanta el próximo latido a una pieza que, además de este viaje, tiene que hacer otro para traer lo suyo. Antes preguntaba
 * directo (un viaje); con el pulso son dos, y el segundo no puede sumarse a lo que tardaba en enterarse. Se le adelanta lo que tardó este
 * viaje: dos décimas en un día normal, segundos si la base está lenta, y nunca más de medio periodo. La que recibe lo suyo en el mismo
 * latido (el marco, los tickets, el sello) no se adelanta.
 */
export function adelanto(pedido: Pedido, viajeMs: number): number {
  return pedido.segundoViaje ? Math.min(Math.max(0, viajeMs), pedido.cadaMs / 2) : 0;
}

/** Una petición a la base: una sede, las señales que se juntan y, si alguien pide el sello, su caja. */
export type Peticion = { ubicacionId: string; cajaId: string | null; senales: Senal[]; ids: number[] };

/** Junta lo que piden varias piezas en las peticiones mínimas: una por sede (y por caja, si dos piezas pidieran cajas distintas). */
export function agrupar(turnos: readonly Turno[]): Peticion[] {
  const peticiones: Peticion[] = [];
  for (const { id, pedido } of turnos) {
    const caja = pedido.senales.includes("caja") ? (pedido.cajaId ?? null) : null;
    let p = peticiones.find((x) => x.ubicacionId === pedido.ubicacionId && (caja === null || x.cajaId === null || x.cajaId === caja));
    if (!p) {
      p = { ubicacionId: pedido.ubicacionId, cajaId: null, senales: [], ids: [] };
      peticiones.push(p);
    }
    if (caja !== null) p.cajaId = caja;
    for (const s of pedido.senales) if (!p.senales.includes(s)) p.senales.push(s);
    p.ids.push(id);
  }
  return peticiones;
}

// ---- Cómo se lee cada señal. Todas devuelven `null` cuando el pulso no la trajo o vino con otra forma: la pieza pregunta como siempre.

/** La versión del catálogo (lo de `fn_catalogo_version`). */
export function versionDelPulso(latido: Latido | null): number | null {
  const v = latido?.catalogo;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

/** Un texto del pulso: la llave de campañas, la huella de turno o el sello de la caja. */
export function textoDelPulso(latido: Latido | null, senal: "campanas" | "turno" | "caja"): string | null {
  const v = latido?.[senal];
  return typeof v === "string" && v !== "" ? v : null;
}

/** Lo que dice el pulso de una cola de impresión: si hay un trabajo que tomar ahora y cuántos faltan por salir. */
export type ColaDelPulso = { hay: boolean; pendientes: number };

export function colaDelPulso(latido: Latido | null, senal: "impresiones" | "etiquetas"): ColaDelPulso | null {
  const v = latido?.[senal];
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const { hay, pendientes } = v as { hay?: unknown; pendientes?: unknown };
  return typeof hay === "boolean" && typeof pendientes === "number" && Number.isInteger(pendientes) && pendientes >= 0 ? { hay, pendientes } : null;
}

/** La lista de tickets del piso tal como la trae el pulso (la misma de `fn_tickets_compartidos`), o `null` si no vino. */
export function ticketsDelPulso(latido: Latido | null): unknown[] | null {
  const v = latido?.tickets;
  return Array.isArray(v) ? v : null;
}

/**
 * Cada cuántos latidos «no hay nada» seguidos una estación le pregunta igual a su cola (`tomar_impresion`, `tomar_etiquetas`). El pulso
 * dice si hay algo que tomar con una copia de la condición de esas funciones; si algún día la copia y la función no dijeran lo mismo,
 * una boleta se quedaría sin salir para siempre. Con esta mirada de respaldo, lo peor que pasa es que tarde un minuto.
 */
export const MS_ENTRE_MIRADAS_DE_RESPALDO = 60_000;

/** ¿Toca la mirada de respaldo? Pasó un minuto desde la última vez que la estación le preguntó de verdad a su cola. */
export function tocaMiradaDeRespaldo(ultimaPreguntaMs: number | null, ahoraMs: number): boolean {
  return ultimaPreguntaMs === null || ahoraMs - ultimaPreguntaMs >= MS_ENTRE_MIRADAS_DE_RESPALDO;
}
