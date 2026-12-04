// «Costo con el Taller» (ADR-0732, decisión de Felipe 2026-12-03): lo que de verdad cuesta una prenda hecha en el Taller, sumándole a lo que
// cuesta hacerla (tela, avíos y servicios de afuera) su parte de la planilla y de los gastos generales del Taller. SE MUESTRA AL LADO: el costo
// de la prenda NO cambia —ni el que se guarda, ni el que mide el margen, ni el de Recibir—; es una segunda cifra para decidir mirando.
//
// CONTRATO
//   PROMETE: la tasa es la MISMA cuenta que Eficiencia (`conversionPorPrenda`: planilla + gastos, entre las prendas buenas), juntando los últimos
//            N períodos YA CERRADOS y ponderando por las prendas buenas de cada uno; dice cuántos períodos usó; y, si falta la planilla de
//            cualquiera de ellos, NO hay tasa (`porPrenda: null` con su motivo), nunca un 0 que haría creer que el Taller no cuesta nada.
//   ASUME:   los períodos llegan de `eficienciaDePeriodo` (la planilla de Dynamic va de 29 a 28; sin planilla visible son meses con
//            `planilla: null`); `hoy` es «AAAA-MM-DD» de Lima.
//   NO HACE: no lee la base ni mira quién pregunta (eso es `costo-con-taller.ts`, el cargador); no cambia el costo de nadie.

import type { EficienciaPeriodo } from "./eficiencia-reglas";
import { redondear2 } from "./comprobantes-produccion-reglas";
import { cts } from "./cuenta-de-precio";
import { puedeVerProduccion } from "./menu";
import type { TipoUbicacion } from "./menu";
import { soles } from "./orden-ficha-reglas";

/** Cuántos períodos cerrados se juntan por defecto: uno solo salta con un mes flojo o con una gratificación; tres lo asientan sin quedar viejo. */
export const PERIODOS_PARA_LA_TASA = 3;

export type MotivoSinTasa =
  /** Uno de los períodos no trae planilla: Dynamic no se la muestra a esta cuenta o todavía no está pagada. */
  | "falta_planilla"
  /** Todavía no cerró ningún período (el Taller recién empieza, o solo hay el período en curso). */
  | "sin_periodos_cerrados"
  /** Cerraron períodos, pero ninguno con prendas buenas: no hay entre qué repartir. */
  | "sin_prendas_buenas";

export type TasaDelTaller = {
  /** Planilla + gastos del Taller por prenda buena, en soles a dos decimales. `null` si no se puede saber (ver `motivo`). */
  porPrenda: number | null;
  /** Cuántos períodos entraron a la cuenta (los que tienen prendas buenas, de los últimos N cerrados). */
  periodosUsados: number;
  /** Las prendas buenas de esos períodos: el peso de la cuenta. */
  prendasBuenas: number;
  /** Lo que costó el Taller en esos períodos (planilla + gastos), en soles. */
  costoDelTaller: number;
  /** Las etiquetas de los períodos usados, del más reciente al más viejo («29 sep – 28 oct»). */
  periodos: readonly string[];
  motivo: MotivoSinTasa | null;
};

const sinTasa = (motivo: MotivoSinTasa): TasaDelTaller => ({ porPrenda: null, periodosUsados: 0, prendasBuenas: 0, costoDelTaller: 0, periodos: [], motivo });

/**
 * La tasa del Taller por prenda: (Σ planilla + Σ gastos) ÷ Σ prendas buenas de los últimos `cuantos` períodos cerrados (`fin` antes de hoy). Es el promedio
 * de la conversión de Eficiencia ponderado por las prendas buenas: un período con muchas prendas pesa más que uno flojo, y uno sin prendas buenas pesa 0
 * (Eficiencia tampoco le saca conversión). El período en curso no entra: su planilla y sus gastos están a medias.
 */
export function tasaDelTaller(periodos: readonly EficienciaPeriodo[], hoy: string, cuantos: number = PERIODOS_PARA_LA_TASA): TasaDelTaller {
  const n = Number.isFinite(cuantos) && cuantos >= 1 ? Math.floor(cuantos) : PERIODOS_PARA_LA_TASA;
  const cerrados = periodos
    .filter((p) => p.ventana.fin < hoy)
    .sort((a, b) => b.ventana.ini.localeCompare(a.ventana.ini))
    .slice(0, n);
  if (cerrados.length === 0) return sinTasa("sin_periodos_cerrados");
  // Sin la planilla de uno solo, la cuenta saldría baja y parecería buena noticia: se dice que falta.
  if (cerrados.some((p) => p.planilla === null)) return sinTasa("falta_planilla");
  const conPrendas = cerrados.filter((p) => p.prendasBuenas > 0);
  if (conPrendas.length === 0) return sinTasa("sin_prendas_buenas");
  const centimos = conPrendas.reduce((s, p) => s + cts(p.planilla ?? 0) + cts(p.gastos), 0);
  const buenas = conPrendas.reduce((s, p) => s + p.prendasBuenas, 0);
  return {
    porPrenda: redondear2(centimos / 100 / buenas),
    periodosUsados: conPrendas.length,
    prendasBuenas: buenas,
    costoDelTaller: centimos / 100,
    periodos: conPrendas.map((p) => p.ventana.etiqueta),
    motivo: null,
  };
}

export type CostoConElTaller = {
  /** Costo de hacerla + la tasa del Taller, en soles. */
  costo: number;
  /** La tasa que se sumó. */
  delTaller: number;
  /** Lo que se lee al lado del costo: «S/ 52.80 con el Taller». */
  texto: string;
  /** Lo que explica la cifra, para el «?» (no va a la vista). */
  ayuda: string;
};

/** El costo con el Taller de una prenda. `null` si no hay costo de hacerla o no hay tasa: no se escribe una cifra a medias. */
export function costoConElTaller(costoDeLaPrenda: number, tasa: TasaDelTaller | null): CostoConElTaller | null {
  if (!tasa || tasa.porPrenda === null || !Number.isFinite(costoDeLaPrenda) || !(costoDeLaPrenda > 0)) return null;
  const costo = (cts(costoDeLaPrenda) + cts(tasa.porPrenda)) / 100;
  const cuantos = tasa.periodosUsados === 1 ? "el último período cerrado" : `los últimos ${tasa.periodosUsados} períodos cerrados`;
  return {
    costo,
    delTaller: tasa.porPrenda,
    texto: `${soles(costo)} con el Taller`,
    ayuda: `Suma ${soles(tasa.porPrenda)} por prenda: la planilla y los gastos del Taller de ${cuantos}, repartidos entre sus ${tasa.prendasBuenas} prendas buenas. El costo de la prenda no cambia.`,
  };
}

/**
 * La fila «Con el Taller» de una orden (su tarjeta de costo o la ficha de «Nueva orden»): el costo por prenda estimado y el real, cada uno con la tasa
 * sumada. `null` si la cuenta no ve la tasa (`tasa` null) o si no hay ningún costo por prenda al que sumarle. Sin tasa (falta la planilla, no cerró un
 * período…) dice qué falta: nunca un 0, que haría creer que el Taller no cuesta.
 */
export type FilaConElTaller = { forma: "cifras"; estimado: number | null; real: number | null; ayuda: string } | { forma: "falta"; texto: string; ayuda: string };

export function filaConElTaller(porPrenda: { estimado: number | null; real: number | null }, tasa: TasaDelTaller | null): FilaConElTaller | null {
  if (!tasa) return null;
  if (tasa.porPrenda === null) return tasa.motivo ? { forma: "falta", texto: textoSinTasa(tasa.motivo), ayuda: ayudaSinTasa(tasa.motivo) } : null;
  const estimado = porPrenda.estimado === null ? null : costoConElTaller(porPrenda.estimado, tasa);
  const real = porPrenda.real === null ? null : costoConElTaller(porPrenda.real, tasa);
  const ayuda = (estimado ?? real)?.ayuda;
  if (!ayuda) return null;
  return { forma: "cifras", estimado: estimado?.costo ?? null, real: real?.costo ?? null, ayuda };
}

/** Lo que se dice en lugar de la cifra cuando no hay tasa: qué falta, nunca un «S/ 0.00». */
/** Lo que explica el «?» de la fila cuando todavía no hay tasa: qué falta y de dónde sale (/formidable 2026-12-04: «Falta la planilla» no decía dónde). */
export function ayudaSinTasa(motivo: MotivoSinTasa): string {
  const queEs = "Con el Taller suma a cada prenda su parte de la planilla y los gastos del Taller, repartidos entre sus prendas buenas.";
  switch (motivo) {
    case "falta_planilla":
      return `${queEs} A un período ya cerrado le falta la planilla: todavía no se pagó, o tu cuenta no la ve en Dynamic. Cuando esté, aquí sale la cifra.`;
    case "sin_periodos_cerrados":
      return `${queEs} Se calcula con períodos ya cerrados (la planilla va del 29 al 28): cuando cierre el primero, aquí sale la cifra.`;
    case "sin_prendas_buenas":
      return `${queEs} Los períodos cerrados no tienen prendas buenas terminadas: no hay entre cuántas repartirlo.`;
  }
}

export function textoSinTasa(motivo: MotivoSinTasa): string {
  switch (motivo) {
    case "falta_planilla":
      return "Falta la planilla del Taller";
    case "sin_periodos_cerrados":
      return "Aún no cierra un período";
    case "sin_prendas_buenas":
      return "Sin prendas terminadas";
  }
}

/**
 * ¿Esta cuenta puede ver la tasa? EL MISMO permiso que la pantalla de Eficiencia, de donde sale la cifra: el módulo Producción (la puerta de
 * `produccion/layout.tsx`), parada en el Taller (`puedeVerProduccion`) y líder (la planilla es dinero de personas). Además, la planilla la filtra el
 * RLS de Dynamic (`planilla_por_sede`, security_invoker): aunque esto diga que sí, sin filas la tasa sale `falta_planilla`.
 */
export function veLaTasaDelTaller(p: { rol: string; ubicacionTipo: TipoUbicacion; modulos: readonly { clave: string }[] }): boolean {
  return p.rol === "lider" && puedeVerProduccion(p) && p.modulos.some((m) => m.clave === "produccion");
}
