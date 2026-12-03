// La fecha de entrega que el sistema propone al abrir una orden (ADR-0730, decisiones 5 y 6; paso 2). Puro: sin Supabase ni React.
//
// «Entrega» es la orden terminada y guardada en el almacén del Taller, no la llegada a una tienda: mide solo al Taller (decisión 6).
// Lo que tarda de verdad sale de las órdenes ya guardadas: de la apertura al guardado, la mediana de las últimas. Se usa la mediana y no
// el promedio porque con pocas órdenes una sola que quedó olvidada (como la OP-6, 15 días sin guardar) arrastraría el promedio.
// Al 2026-12-03 en producción: OP-2, OP-3 y OP-4, 9 días cada una.

import { diaLima, diasEntreFechas, sumarDias } from "./fechas-lima";

/** Cuántas órdenes guardadas se miran, de la más reciente hacia atrás: lo que tarda el Taller hoy, no lo que tardaba hace un año. */
export const ORDENES_PARA_MEDIR = 10;
/** Sin ninguna orden guardada para medir, la propuesta es un estimado: lo que tardaron las primeras en producción, redondeado hacia arriba. */
export const DIAS_SIN_HISTORIA = 10;

export type OrdenParaMedirEntrega = {
  estado: string;
  esMuestra: boolean;
  /** `ya_estaba`: se cerró sin meter stock (la orden «de antes», ADR-0551). No mide al Taller. */
  ingresoAlStock: "movimiento" | "ya_estaba";
  creadoEn: string;
  inventariadoEn: string | null;
};

/** Lo que tarda el Taller y de cuántas órdenes sale (0 = estimado, sin historia). */
export type DiasDelTaller = { dias: number; ordenes: number };

/** La mediana, con el par del medio redondeado hacia arriba: entre 8 y 9 días se promete 9, nunca 8,5. */
function mediana(valores: readonly number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const medio = Math.floor(v.length / 2);
  return v.length % 2 === 1 ? v[medio] : Math.ceil((v[medio - 1] + v[medio]) / 2);
}

/** De la apertura al guardado en el almacén del Taller, en las órdenes para vender que se guardaron con su stock. */
export function diasQueTardaElTaller(ordenes: readonly OrdenParaMedirEntrega[]): DiasDelTaller {
  const medidas = ordenes.flatMap((o) => {
    if (o.estado !== "terminada" || o.esMuestra || o.ingresoAlStock !== "movimiento") return [];
    const abierta = diaLima(o.creadoEn);
    const guardada = diaLima(o.inventariadoEn);
    if (!abierta || !guardada) return [];
    const dias = diasEntreFechas(abierta, guardada);
    // Abierta y guardada el mismo día: es un registro de algo ya fabricado, no lo que tardó el Taller.
    return dias >= 1 ? [{ guardada, dias }] : [];
  });
  if (medidas.length === 0) return { dias: DIAS_SIN_HISTORIA, ordenes: 0 };
  const ultimas = medidas.sort((a, b) => b.guardada.localeCompare(a.guardada)).slice(0, ORDENES_PARA_MEDIR);
  return { dias: mediana(ultimas.map((m) => m.dias)), ordenes: ultimas.length };
}

/** La fecha propuesta: hoy más lo que tarda el Taller. */
export function fechaDeEntregaPropuesta(hoy: string, taller: DiasDelTaller): string {
  return sumarDias(hoy, taller.dias);
}

/** La línea bajo «Fecha de entrega»: de dónde sale la propuesta, o lo que suele tardar si la persona puso otra. */
export function pieDeLaEntrega(taller: DiasDelTaller, cambiada: boolean): string {
  const dias = `${taller.dias} ${taller.dias === 1 ? "día" : "días"}`;
  if (cambiada) return `El Taller suele tardar ${dias}`;
  return taller.ordenes === 0 ? `Estimado: ${dias}, sin órdenes guardadas aún` : `Lo que tarda el Taller: ${dias}`;
}
