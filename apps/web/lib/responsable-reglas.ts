/**
 * El combo «Responsable» (ADR-0161, ADR-0162) — la parte pura, sin React ni red, para probarla sola.
 *
 * EL PROBLEMA. Una cuenta compartida (la terminal de TRU, o la sesión de un líder abierta en el mostrador) dice
 * QUÉ TIENDA hizo algo, no QUÉ PERSONA. Si falta plata en la caja o alguien ajusta stock a mano, «Terminal Ventas
 * TRU» no ayuda a reconstruir nada. Por eso toda acción que GUARDA en la operación de tienda pide elegir quién la
 * hace, y la base valida que esa persona esté presente ahora en la tienda (`fn_actor_persona_id`).
 *
 * LAS REGLAS (Felipe, 2026-09-22 — no se cambian aquí):
 *  · Solo se elige entre quienes están `presente` en la sede activa según `fn_asesoras_de_turno`. En pausa se
 *    muestra deshabilitada; `salio` y `programada` no aparecen.
 *  · Solo el nombre, sin PIN.
 *  · Dos modos (`ModoResponsable`, Felipe 2026-09-23 — corrige la segunda vuelta del 2026-09-22):
 *      – «atencion»: donde se atiende a la clienta — Punto de venta (venta y sus apartados), Cambios y Devoluciones.
 *        Pregunta «¿Quién está atendiendo?» y viene VACÍO siempre, también para una persona: quien atiende a la
 *        clienta puede no ser quien abrió la sesión en el mostrador.
 *      – «operacion»: todo lo demás (Caja, Existencias, Catálogo, Compras…). Pregunta «¿Quién hace esta operación?» y,
 *        con la sesión de una PERSONA, ya viene elegida ella misma si está presente en la sede (si no marcó entrada,
 *        vacío). Con una TERMINAL, vacío siempre — el aparato no es nadie.
 *  · Si no hay nadie presente, la operación se bloquea — sin «Otra persona» —, también para un líder.
 *  · Salvo el ADMIN (ADR-0178; 2026-09-24, `20260924171300`): firma a su nombre sin marcar asistencia y, en vez del
 *    combo, ve un aviso. El candado es para las cuentas compartidas de cada tienda (caja y almacén) y para quien firma
 *    por otra persona; la cuenta del Admin es suya.
 *  · Después de guardar vuelve a como vino al abrir (elegida la persona de la sesión, o vacío).
 *  · TEMPORAL (ADR-0454, Felipe 2026-10-19, hasta integrar Lima con Dynamic): una terminal con FIRMA DE RESPALDO
 *    (`terminales.firma_respaldo_id`, hoy Caja Lima y Almacén Lima) no pide responsable en ningún módulo: la base firma
 *    siempre a nombre de esa persona (`fn_actor_persona_id`). Es el estado `respaldo`; la pantalla no manda encabezados.
 *
 * CÓMO VIAJA. En encabezados de la petición (`x-responsable`, `x-ubicacion` y, en la venta sin conexión,
 * `x-momento`), no como un parámetro nuevo en ~40 funciones (ADR-0161 §2: cambiar firmas deja sobrecargas vivas,
 * ADR-0026). La base los lee con `current_setting('request.headers')`.
 */

import { ACCIONES_SIN_RESPONSABLE, ENCABEZADO_OMITIDO, type ClaveSinResponsable, type FirmaOmitida } from "./responsable-omitido";
import { ENCABEZADO_POR_CUENTA } from "./por-otra-persona-reglas";

/** Una fila de `fn_asesoras_de_turno`: la asistencia de hoy según Dynamic. */
export type FilaDeTurno = {
  persona_id: string;
  nombre_corto: string;
  estado_ahora: string; // 'presente' | 'en_pausa' | 'salio' | 'programada'
  es_de_esta_sede: boolean;
};

/** La última lista de turno que este navegador leyó de una sede (ADR-0210): para abrir una pantalla sin red. */
export type TurnoGuardado = { filas: FilaDeTurno[]; leidoEn: string };

/** Máximo que vale una lista de turno guardada: un turno largo de tienda. Más vieja, ya no dice quién está hoy. */
export const MS_TURNO_GUARDADO = 12 * 60 * 60 * 1000;

export function claveTurnoGuardado(ubicacionId: string): string {
  return `cayla:turno:${ubicacionId}`;
}

/** ¿Sirve todavía esta lista guardada? Menos de 12 h y bien formada. Una hora «del futuro» (reloj movido) no sirve. */
export function turnoGuardadoVigente(t: TurnoGuardado | null | undefined, ahora: Date): boolean {
  if (!t || !Array.isArray(t.filas) || typeof t.leidoEn !== "string") return false;
  const edad = ahora.getTime() - new Date(t.leidoEn).getTime();
  return Number.isFinite(edad) && edad >= 0 && edad < MS_TURNO_GUARDADO;
}

/** Alguien que se muestra en el combo. `personaId` y `nombre` calzan con `Vendedora` (el papel del ticket). */
export type PersonaDeTurno = { personaId: string; nombre: string; enPausa: boolean; deOtraSede: boolean };

export type ListaResponsable = {
  /** Las que se pueden elegir: presentes ahora. */
  elegibles: PersonaDeTurno[];
  /** Marcaron salida a almuerzo o trámite: se ven, deshabilitadas (spike, pantalla 2). */
  enPausa: PersonaDeTurno[];
  /** Cuántas ya marcaron su salida del día: no aparecen, solo se cuentan. */
  salieron: number;
};

/** @internal Comodidad de la prueba: la lista sin nadie (la pantalla la arma desde la base). */
export const LISTA_VACIA: ListaResponsable = { elegibles: [], enPausa: [], salieron: 0 };

function aPersona(f: FilaDeTurno): PersonaDeTurno {
  return { personaId: f.persona_id, nombre: f.nombre_corto, enPausa: f.estado_ahora === "en_pausa", deOtraSede: !f.es_de_esta_sede };
}

/**
 * Quién sale en el combo. A diferencia de la fila «Atendió» del ADR-0163, aquí NO hay respaldo de «si nadie marcó,
 * salen todas las de la sede»: la regla del ADR-0161 (A4) es bloquear. Tampoco se ofrece a quien está en pausa
 * (decidido 2026-09-22: en pausa no firma) ni a quien solo está `programada` (todavía no marcó entrada).
 */
export function listaResponsable(filas: readonly FilaDeTurno[]): ListaResponsable {
  return {
    elegibles: filas.filter((f) => f.estado_ahora === "presente").map(aPersona),
    enPausa: filas.filter((f) => f.estado_ahora === "en_pausa").map(aPersona),
    salieron: filas.filter((f) => f.estado_ahora === "salio").length,
  };
}

/**
 * El elegido, solo si sigue siendo elegible. La lista se relee cada minuto: si la persona elegida marcó pausa o
 * salida con el formulario abierto, deja de contar y hay que volver a elegir (nunca se firma con alguien ausente).
 */
export function responsableVigente(lista: ListaResponsable, elegidoId: string | null): string | null {
  if (!elegidoId) return null;
  return lista.elegibles.some((p) => p.personaId === elegidoId) ? elegidoId : null;
}

/** Dónde está el combo: atendiendo a una clienta o en cualquier otra operación (ver «Dos modos» arriba). */
export type ModoResponsable = "atencion" | "operacion";

/** Lo que dice el combo vacío. El aviso de «falta» (`motivoSinResponsable`) dice lo mismo, para que siempre calcen. */
export function preguntaResponsable(modo: ModoResponsable): string {
  return modo === "atencion" ? "¿Quién está atendiendo?" : "¿Quién hace esta operación?";
}

/** ¿Se propone a quien inició sesión? Solo fuera de la atención a la clienta (y solo si es una persona: eso lo decide
 *  quien pasa el propuesto, que en una terminal es `null`). */
export function proponeSesion(modo: ModoResponsable): boolean {
  return modo === "operacion";
}

/**
 * A quién se toma como elegido: lo que la persona tocó en el combo o, si todavía no tocó nada (`undefined`), el
 * propuesto — quien inició sesión, o `null` en una terminal y al atender a la clienta (`proponeSesion`). Luego `responsableVigente` lo
 * descarta si no está presente: nunca se propone a alguien que no marcó entrada.
 */
export function responsableInicial(tocado: string | null | undefined, propuesto: string | null): string | null {
  return tocado === undefined ? propuesto : tocado;
}

/**
 * En qué punto está el combo:
 *  · `cargando`   — todavía no llegó la primera lectura.
 *  · `sin_lectura`— la lectura falló y no hay una lista buena anterior: no se puede elegir a nadie.
 *  · `nadie`      — se leyó y no hay nadie presente: la operación se bloquea (A4, A5, A9).
 *  · `falta`      — hay a quién elegir y todavía no se eligió.
 *  · `listo`      — hay un responsable vigente.
 *  · `admin`      — la sesión es de un Admin: firma él, sin lista ni asistencia (se puede guardar).
 *  · `respaldo`   — la sesión es de una terminal con firma de respaldo (ADR-0454): la base firma a nombre del respaldo, sin lista
 *                   ni asistencia ni encabezados (se puede guardar).
 */
export type EstadoCombo = "cargando" | "sin_lectura" | "nadie" | "falta" | "listo" | "admin" | "respaldo";

export function estadoCombo(v: {
  cargo: boolean;
  fallo: boolean;
  lista: ListaResponsable;
  elegidoId: string | null;
  admin?: boolean;
  respaldo?: boolean;
}): EstadoCombo {
  if (v.admin) return "admin";
  if (v.respaldo) return "respaldo";
  if (!v.cargo) return v.fallo ? "sin_lectura" : "cargando";
  if (v.lista.elegibles.length === 0) return "nadie";
  return responsableVigente(v.lista, v.elegidoId) ? "listo" : "falta";
}

/**
 * La frase corta que explica por qué el botón de guardar está apagado (debajo del botón, o en su `title`).
 * `null` cuando el responsable ya no bloquea nada.
 */
export function motivoSinResponsable(estado: EstadoCombo, sede: string, modo: ModoResponsable = "operacion"): string | null {
  switch (estado) {
    case "listo":
    case "admin":
    case "respaldo":
      return null;
    case "falta":
      return modo === "atencion" ? "Elige quién está atendiendo." : "Elige quién hace esta operación.";
    case "nadie":
      return `Nadie marcó entrada hoy en ${sede}: márcala en la Terminal de marcaje para poder guardar.`;
    case "sin_lectura":
      return "No se pudo leer quién está de turno. Toca «Actualizar lista».";
    case "cargando":
      return "Leyendo quién está de turno…";
  }
}

// ---- Encabezados ------------------------------------------------------------------------------------------------

export const ENCABEZADO_RESPONSABLE = "x-responsable";
export const ENCABEZADO_UBICACION = "x-ubicacion";
export const ENCABEZADO_MOMENTO = "x-momento";

/** Quién firma, en qué tienda y (solo la venta sin conexión) a qué hora pasó. */
export type Firma = { responsableId: string; ubicacionId: string; momento?: string | null; porCuentaDe?: string };

/** Los encabezados que lee `fn_actor_persona_id`. `x-momento` solo si hay momento (ISO 8601). */
export function encabezadosResponsable(f: Firma | FirmaOmitida): Record<string, string> {
  // ADR-0741: un Propietario anotando por otra persona (solo en Mis compras). La base rechaza el encabezado fuera de ahí.
  const por: Record<string, string> = f.porCuentaDe ? { [ENCABEZADO_POR_CUENTA]: f.porCuentaDe } : {};
  // Acción soltada del combo (`responsable-omitido.ts`): solo su clave, sin persona ni tienda.
  if ("omitida" in f) return { [ENCABEZADO_OMITIDO]: f.omitida, ...por };
  const enc: Record<string, string> = {
    [ENCABEZADO_RESPONSABLE]: f.responsableId,
    [ENCABEZADO_UBICACION]: f.ubicacionId,
    ...por,
  };
  if (f.momento) enc[ENCABEZADO_MOMENTO] = f.momento;
  return enc;
}

/**
 * Pone la firma en una consulta de supabase-js (`.rpc(...)`, `.from(...).insert(...)`): el único lugar que sabe
 * cómo se mandan los encabezados. Sin firma, la consulta sale igual que antes — la base decide si la acepta (hoy,
 * `fn_exige_responsable()` es falso para personas y verdadero siempre para terminales).
 */
export function firmar<C extends { setHeader(nombre: string, valor: string): C }>(consulta: C, firma: Firma | FirmaOmitida | null): C {
  if (!firma) return consulta;
  let c = consulta;
  for (const [nombre, valor] of Object.entries(encabezadosResponsable(firma))) c = c.setHeader(nombre, valor);
  return c;
}

/**
 * Del lado del servidor (una ruta `/api/*` que recibe el `fetch` del navegador): la firma que mandó la pantalla,
 * para reenviarla a la base. `null` si no vino — la ruta sigue funcionando como antes.
 */
export function firmaDeEncabezados(encabezados: { get(nombre: string): string | null }): Firma | FirmaOmitida | null {
  const responsableId = encabezados.get(ENCABEZADO_RESPONSABLE)?.trim();
  const ubicacionId = encabezados.get(ENCABEZADO_UBICACION)?.trim();
  if (!responsableId || !ubicacionId) {
    // Una acción soltada del combo llega sin responsable, con su clave: se reenvía a la base tal cual (la base solo
    // respeta las claves de su lista; una clave que no conocemos se descarta aquí y sigue el candado de siempre).
    const clave = encabezados.get(ENCABEZADO_OMITIDO)?.trim();
    return !responsableId && clave && clave in ACCIONES_SIN_RESPONSABLE ? { omitida: clave as ClaveSinResponsable } : null;
  }
  const momento = encabezados.get(ENCABEZADO_MOMENTO)?.trim() || null;
  return { responsableId, ubicacionId, momento };
}

// ---- Errores de la base ------------------------------------------------------------------------------------------

/** La forma del error de supabase-js, sin acoplarnos a su tipo (misma que `ErrorEscritura`). */
type ErrorBase = { message?: string | null; code?: string | null; hint?: string | null } | null | undefined;

/** Los `hint` con que `fn_actor_persona_id` (20260923010000) explica un 42501. Son el contrato estable. */
export const HINTS_RESPONSABLE = ["responsable_requerido", "responsable_no_presente", "responsable_sin_acceso", "ubicacion_requerida"] as const;
export type HintResponsable = (typeof HINTS_RESPONSABLE)[number];

function hintDe(error: ErrorBase): HintResponsable | null {
  if (!error || error.code !== "42501" || !error.hint) return null;
  return (HINTS_RESPONSABLE as readonly string[]).includes(error.hint) ? (error.hint as HintResponsable) : null;
}

/** ¿La base rechazó la operación por el responsable (o por la hora de la venta sin conexión)? */
export function esErrorDeResponsable(error: ErrorBase): boolean {
  return mensajeErrorResponsable(error) !== null;
}

function mensajeBaseResponsable(error: ErrorBase): string | null {
  switch (hintDe(error)) {
    case "responsable_requerido":
      // Viene de la base, que no sabe en qué pantalla se está: dicho sin la pregunta de ningún modo.
      return "Falta elegir al responsable. Elígelo en «Responsable» y vuelve a intentar.";
    case "responsable_no_presente":
      return "Esa persona ya no figura de turno en esta tienda (marcó su salida o salió a una pausa). Actualiza la lista y elige a quien está presente.";
    case "responsable_sin_acceso":
      return "Esa persona no tiene acceso a retail. Elige a otra, o pídele a un líder que la agregue en Colaboradores.";
    case "ubicacion_requerida":
      return "No se pudo confirmar la tienda de esta operación. Recarga la pantalla y vuelve a intentar.";
    case null:
      break;
  }
  if (!error) return null;
  // `x-momento` fuera de la ventana de 7 días (o con formato roto): solo lo manda la venta sin conexión.
  if (error.code === "22007" && /hora de la operaci[oó]n/i.test(error.message ?? "")) {
    return "Esta venta sin conexión tiene una hora que la base no acepta (más de 7 días atrás, o en el futuro). Anótala a mano y avisa a un líder.";
  }
  if (error.code === "22P02" && /responsable enviado/i.test(error.message ?? "")) {
    return "El responsable elegido no es válido. Vuelve a elegirlo y guarda otra vez.";
  }
  return null;
}

/**
 * El rechazo de la base, dicho para quien está en el mostrador: qué pasó y qué hacer. `null` si el error no es del
 * responsable (entonces lo traduce el resto de `traducirError`).
 *
 * `contexto` (2026-09-27, análisis /pantalla de Roles y accesos): el aviso es un toast global que puede quedar
 * flotando sobre una pantalla o un modal donde se abrió una acción DISTINTA a la que lo produjo — nombrar la acción
 * evita que alguien confunda un error viejo con la que tiene abierta ahora. `traducirError` ya recibe ese texto
 * («asignar el rol», «cerrar la caja») de cada pantalla; aquí solo se antepone.
 */
export function mensajeErrorResponsable(error: ErrorBase, contexto?: string): string | null {
  const mensaje = mensajeBaseResponsable(error);
  if (!mensaje || !contexto) return mensaje;
  return `No se pudo ${contexto}: ${mensaje.charAt(0).toLowerCase()}${mensaje.slice(1)}`;
}
