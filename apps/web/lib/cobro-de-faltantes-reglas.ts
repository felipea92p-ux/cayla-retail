// El cobro de lo que faltó y de las segundas en una Vuelta, y lo que vuelve a la maquila para arreglo (ADR-0732, decisión 2; Felipe 2026-12-03; migración
// 20261203213000_faltantes_cobrables_en_la_vuelta.sql).
//
// Cuando de un servicio de afuera vuelven menos prendas de las que salieron, o vuelven segundas que ya no tienen arreglo, quien anota la Vuelta decide en ese
// momento si a la maquila se le cobra la tela y los avíos de ellas: no es un descuento que el líder recuerde después. Son DOS decisiones aparte, porque una
// segunda por una falla de la tela no es culpa de la maquila y una prenda que falta casi siempre sí. La base no guarda la vuelta sin la decisión que le toca
// (`registrar_vuelta_con_cobro`, hints `decidir_faltantes` y `decidir_segundas`) y congela el valor por prenda al decidir; cada «sí» baja lo que se le debe al
// servicio por esa fase.
//
// Lo que tiene arreglo no es una segunda: «Vuelven a arreglo» separa esas prendas de lo que se anota. No entran a la vuelta (siguen afuera, con la maquila),
// se le pagan una sola vez, cuando vuelvan buenas, y la vuelta lleva una nota corta («3 vuelven para arreglo»). Sin tarifa ni columna nueva.
//
// Aquí vive solo lo que la hoja necesita: las preguntas, el monto, cuánto de él se descuenta de verdad, los campos de la guía de foco, lo de arreglo y cómo
// leer la respuesta.

import type { CampoDeGuia } from "./guia-campos";
import type { ErrorEscritura } from "./error-escritura";
import { cantidadesAfuera, fraseDelEnvioConToken, problemasDeVuelta, type CantidadesDeVuelta, type FasePagina, type ProblemaDeVuelta } from "./orden-pagina-reglas";
import { soles } from "./orden-ficha-reglas";

/** La Vuelta con las decisiones: la misma de `registrar_vuelta` más `p_cobrar_faltantes`, `p_cobrar_segundas` y `p_token` (un reintento no anota dos vueltas). */
export const RPC_REGISTRAR_VUELTA_CON_COBRO = "registrar_vuelta_con_cobro";
/** Lo que vale la tela y los avíos de UNA prenda de la orden (solo lectura; `null` para quien no ve los costos del Taller). */
export const RPC_VALOR_MATERIAL_POR_PRENDA = "fn_valor_material_por_prenda";

export type DecisionDeCobro = "si" | "no";

/** Las dos respuestas, en el orden en que se leen. Sin ninguna elegida de fábrica: la base no deja guardar sin decidir y la hoja tampoco lo decide por nadie. */
export const OPCIONES_DE_COBRO: readonly { clave: DecisionDeCobro; etiqueta: string }[] = [
  { clave: "si", etiqueta: "Sí, se le cobra" },
  { clave: "no", etiqueta: "No" },
];

/**
 * Lo que la base recibe de UNA decisión (la de los faltantes o la de las segundas): `null` cuando no hay prendas de ese tipo (no se pregunta), y sí o no
 * cuando las hay. Sin decidir, también `null`: la base lo rechaza.
 */
export function cobroParaLaBase(prendas: number, decision: DecisionDeCobro | null): boolean | null {
  if (prendas <= 0 || decision === null) return null;
  return decision === "si";
}

/**
 * Lo que se le cobra, dicho según lo que lleva la orden: «la tela y los avíos», «la tela» o «los avíos». Una orden sin tela no pregunta por su tela
 * (/formidable 2026-12-04: la prueba ciega dudó de qué tela le hablaban). Sin ninguno anotado, «el material»: la base cobra lo que vale (`fn_valor_material_por_prenda`).
 */
export function materialQueSeCobra(insumos: readonly { tipo: string }[]): string {
  const tela = insumos.some((i) => i.tipo === "tela");
  const avios = insumos.some((i) => i.tipo === "avio");
  if (tela && avios) return "la tela y los avíos";
  if (tela) return "la tela";
  if (avios) return "los avíos";
  return "el material";
}

/** La pregunta de lo que no volvió, con el nombre del servicio y cuántas son. Dice «no volvió», como el segmento de la hoja (/formidable 2026-12-04: «Faltaron» se leía ambiguo). */
export function preguntaDeCobro(servicio: string, faltantes: number, material = "la tela y los avíos"): string {
  const cuales = faltantes === 1 ? "la prenda que no volvió" : `las ${faltantes} prendas que no volvieron`;
  return `¿Le cobras a ${servicio} ${material} de ${cuales}?`;
}

/** La pregunta de las segundas: las que ya no tienen arreglo (lo que tiene arreglo va a «Vuelven a arreglo», no aquí). */
export function preguntaDeCobroSegundas(servicio: string, segundas: number, material = "la tela y los avíos"): string {
  const cuales = segundas === 1 ? "la segunda" : `las ${segundas} segundas`;
  return `¿Le cobras a ${servicio} ${material} de ${cuales}?`;
}

/** Cuántas prendas se cobran: las que faltan si a ellas se dijo sí, más las segundas si a ellas se dijo sí. Es lo que la base multiplica por el valor. */
export function prendasCobradas(e: { faltantes: number; decision: DecisionDeCobro | null; segundas: number; decisionSegundas: DecisionDeCobro | null }): number {
  return (e.decision === "si" ? Math.max(e.faltantes, 0) : 0) + (e.decisionSegundas === "si" ? Math.max(e.segundas, 0) : 0);
}

/** Valor por prenda × las prendas que se cobran, a dos decimales (lo mismo que congela la base). `null` sin valor o sin prendas que cobrar. */
export function montoDelCobro(valorPorPrenda: number | null, prendas: number): number | null {
  if (valorPorPrenda === null || !Number.isFinite(valorPorPrenda) || valorPorPrenda < 0 || prendas <= 0) return null;
  return Math.round(valorPorPrenda * prendas * 100) / 100;
}

/**
 * Lo que se le debe al servicio por la fase justo antes de descontar este cobro: lo que ya se le debía, más las buenas de esta vuelta por su tarifa, más el fijo
 * por orden si es la primera vuelta (la base lo suma desde que vuelve algo). Es el tope de lo que se descuenta de verdad: lo que se le debe nunca baja de cero
 * (la orden no cierra con un costo de servicios negativo). `null` si la hoja no ve lo que se le debe.
 */
export function debidoAntesDelCobro(fase: Pick<FasePagina, "devengado" | "tarifaPrenda" | "fijoOrden" | "salieron" | "afuera">, buenasDeEstaVuelta: number): number | null {
  if (fase.devengado === null) return null;
  const esLaPrimera = fase.salieron - fase.afuera <= 0;
  const debido = fase.devengado + Math.max(buenasDeEstaVuelta, 0) * (fase.tarifaPrenda ?? 0) + (esLaPrimera ? fase.fijoOrden : 0);
  return Math.round(debido * 100) / 100;
}

/**
 * La línea bajo las preguntas, solo para quien ve los costos: cuánto se descuenta de lo que se le paga (faltantes y segundas juntos). Si lo que valen la tela
 * y los avíos pasa de lo que se le debe, se descuenta lo que se le debe y se dice cuánto valían. `null` si no hay monto que decir.
 */
export function lineaDelDescuento(monto: number | null, debido: number | null, material = "la tela y los avíos"): string | null {
  if (monto === null) return null;
  if (debido === null || monto <= debido) return `Se descuenta ${soles(monto)} de lo que le pagas.`;
  const sujeto = material.charAt(0).toLocaleUpperCase("es") + material.slice(1);
  return `Se descuenta ${soles(Math.max(debido, 0))}, todo lo que se le debe por ahora. ${sujeto} ${material.includes(" y ") || material.startsWith("los ") ? "valen" : "vale"} ${soles(monto)}.`;
}

/**
 * La guía de foco de la Vuelta con las decisiones: si hay segundas, «Si se le cobran las segundas»; si algo no volvió, «Si se le cobra lo que no volvió»; las dos
 * entran antes de «Quién lo anota» y en el orden de la hoja (segundas y después faltantes, como el segmento). Sin ninguna, la guía queda como estaba.
 */
export function conCampoDeCobro(
  campos: CampoDeGuia[],
  e: { faltantes: number; decision: DecisionDeCobro | null; segundas: number; decisionSegundas: DecisionDeCobro | null; servicio: string }
): CampoDeGuia[] {
  const nuevos: CampoDeGuia[] = [];
  if (e.segundas > 0)
    nuevos.push({ id: "cobro_segundas", nombre: "Si se le cobran las segundas", requerido: true, hecho: e.decisionSegundas !== null, pendiente: `Decide si le cobras a ${e.servicio} las segundas.` });
  if (e.faltantes > 0) nuevos.push({ id: "cobro", nombre: "Si se le cobra lo que no volvió", requerido: true, hecho: e.decision !== null, pendiente: `Decide si le cobras a ${e.servicio} lo que no volvió.` });
  if (nuevos.length === 0) return campos;
  const i = campos.findIndex((c) => c.id === "quien");
  return i < 0 ? [...campos, ...nuevos] : [...campos.slice(0, i), ...nuevos, ...campos.slice(i)];
}

/** La respuesta de `registrar_vuelta_con_cobro`: si era un reintento de algo ya guardado, y las fases (las mismas que devolvía `registrar_vuelta`). */
export function leerVueltaConCobro(json: unknown): { repetido: boolean; fases: unknown } {
  if (!json || typeof json !== "object" || Array.isArray(json)) return { repetido: false, fases: null };
  const r = json as Record<string, unknown>;
  return { repetido: r.repetido === true, fases: r.fases ?? null };
}

/** Los rechazos del cobro, con su mensaje ya en castellano (`cobro_sin_costos` llega con 42501, que `traducirError` mandaría al genérico con «Código:»). */
const HINTS_DEL_COBRO = new Set(["decidir_faltantes", "decidir_segundas", "cobro_sin_costos"]);

/** El aviso de un error al anotar la Vuelta: los del cobro dicen lo suyo; una respuesta que no llegó pide volver a apretar (el token no la anota dos veces). */
export function fraseDelErrorDeVuelta(error: ErrorEscritura, contexto: string): string {
  if (error?.hint && HINTS_DEL_COBRO.has(error.hint) && error.message) return error.message;
  return fraseDelEnvioConToken(error, contexto, "Anotar vuelta");
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------
// «Vuelven a arreglo»: prendas que la maquila trajo con una falla que se arregla y se lleva de vuelta. No se anotan en la vuelta: siguen afuera.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------

/** Lo que la hoja escribe: lo de `registrar_vuelta` más las que vuelven a arreglo (que NO viajan a la base: solo restan y dejan su nota). */
export type CantidadesConArreglo = CantidadesDeVuelta & { arreglo: Readonly<Record<string, string>> };

/** La misma lectura de una celda que el resto de la Vuelta: entero, de cero en adelante; lo vacío o ilegible es cero. */
const celdaEntera = (texto: string | undefined): number => Math.max(Math.floor(Number(texto) || 0), 0);

/** Cuántas vuelven a arreglo en total (solo las tallas y colores de la fase). */
export function arregloTotal(f: Pick<FasePagina, "porVariante">, arreglo: Readonly<Record<string, string>>): number {
  return f.porVariante.reduce((s, v) => s + celdaEntera(arreglo[v.varianteId]), 0);
}

/**
 * Las buenas de una celda al anotar en ella segundas, faltantes o las que vuelven a arreglo. «Volvieron buenas» nace con TODO lo que está afuera: al decir
 * que 2 vuelven a arreglo, esas 2 dejan de ser buenas. Solo se ajusta una celda «cuadrada» (buenas + segundas + faltantes + arreglo = lo que hay afuera); si
 * la persona ya había dejado prendas sin volver, su número no se toca.
 */
export function buenasAlAnotarAparte(
  o: { afuera: number; buenas: string; segundas: string; faltantes: string; arreglo: string },
  nuevo: { segundas?: string; faltantes?: string; arreglo?: string }
): string {
  const cuadrada = celdaEntera(o.buenas) + celdaEntera(o.segundas) + celdaEntera(o.faltantes) + celdaEntera(o.arreglo) === o.afuera;
  if (!cuadrada) return o.buenas;
  const aparte = celdaEntera(nuevo.segundas ?? o.segundas) + celdaEntera(nuevo.faltantes ?? o.faltantes) + celdaEntera(nuevo.arreglo ?? o.arreglo);
  return String(Math.max(o.afuera - aparte, 0));
}

/**
 * Lo que la base rechazaría de la Vuelta (`problemasDeVuelta`), contando también las que vuelven a arreglo en el tope de cada talla y color: buenas, segundas,
 * faltantes y arreglo juntas no pasan de lo que hay afuera. Si todo vuelve a arreglo, no hay nada que anotar todavía, y se dice así.
 */
export function problemasDeVueltaConArreglo(f: FasePagina, c: CantidadesConArreglo, motivo: string, nombreDe: (varianteId: string) => string, servicio: string): ProblemaDeVuelta[] {
  const base = problemasDeVuelta(f, c, motivo, nombreDe);
  const enArreglo = arregloTotal(f, c.arreglo);
  if (enArreglo > 0 && base.some((p) => p.hint === "vuelta_sin_lineas")) {
    return [{ hint: "vuelta_sin_lineas", texto: `Si todo vuelve a arreglo, no hay nada que anotar: sigue afuera con ${servicio}.` }];
  }
  const afuera = cantidadesAfuera(f);
  const excesos: ProblemaDeVuelta[] = [];
  for (const v of f.porVariante) {
    const id = v.varianteId;
    const suma = celdaEntera(c.buenas[id]) + celdaEntera(c.segundas[id]) + celdaEntera(c.faltantes[id]) + celdaEntera(c.arreglo[id]);
    const hay = afuera[id] ?? 0;
    if (suma > hay) excesos.push({ hint: "vuelta_excede", texto: hay > 0 ? `De ${nombreDe(id)} hay ${hay} afuera: anotaste ${suma}.` : `De ${nombreDe(id)} no hay nada afuera.` });
  }
  return [...excesos, ...base.filter((p) => p.hint !== "vuelta_excede")];
}

/** La nota que viaja con la vuelta: «3 vuelven para arreglo» delante de lo que la persona escribió. `null` si no hay ni arreglo ni nota. */
export function notaConArreglo(arreglo: number, nota: string): string | null {
  const escrita = nota.trim();
  if (arreglo <= 0) return escrita === "" ? null : escrita;
  const dicho = arreglo === 1 ? "1 vuelve para arreglo" : `${arreglo} vuelven para arreglo`;
  return escrita === "" ? dicho : `${dicho}. ${escrita}`;
}
