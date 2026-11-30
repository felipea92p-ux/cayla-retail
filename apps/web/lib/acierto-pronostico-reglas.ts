// Cuánto acierta un pronóstico de demanda (ADR-0695): lo pronosticado contra lo vendido, con signo y sin dejar que lo chico explote. Lógica
// pura, sin React ni red. Hoy la usa el Plan de campaña ▸ Resultados (`aciertoDelPlan`, lib/plan-compra-resultados.ts).
//
// EL PROBLEMA. CAYLA vende 1 o 2 por prenda. El error de pronóstico de los libros (MAPE: el promedio de |error| ÷ lo vendido, fila por
// fila) explota ahí: una prenda que vendió 1 y se esperaban 10 da 900 %, y una sola fila así manda sobre todo lo demás. Y aun bien
// hecho, por prenda el azar solo ya falla: si una prenda vende en promedio 1, la venta real cae en 0, 1, 2 o 3 y un pronóstico PERFECTO
// se aleja 0,74 en promedio (74 %). Una cifra así no dice nada del pronóstico.
//
// LA CUENTA (por grupo con muestra —la categoría—, nunca por prenda):
//   · Sesgo = (Σ pronosticado − Σ vendido) ÷ Σ vendido. Con signo: positivo, se pasó; negativo, se quedó corto.
//   · Error (WMAPE) = Σ |pronosticado − vendido| ÷ Σ vendido. Lo que vendió poco pesa poco.
//   · Lo que pone el azar = Σ E|Y − p| ÷ Σ p, con Y ~ Poisson(p): el error que tendría un pronóstico que adivinó el promedio exacto. Va
//     al lado del error: 18 % es malo si el azar explica 5 % y es casi lo mejor posible si explica 15 %.
//   · «Se pasó» o «se quedó corto» solo si la diferencia total pasa de 2·√(Σ p) (dos desvíos de Poisson); si no, cabe en el azar.
//   · Lo agotado va APARTE: ahí la venta real es solo un piso (faltó stock, no clientes). No es al azar —se agota justo lo que se pidió
//     corto—, así que no se bota sin más: si vendió más de lo pronosticado, el pronóstico se quedó corto SEGURO, y se dice.
//
// CONTRATO
//   PROMETE: la misma cifra para el mismo dato; null en vez de un número cuando no hay con qué; nunca habla con menos de
//            `MINIMO_UNIDADES` vendidas sin agotarse.
//   NO HACE: no decide qué es «un par» (categoría, grupo, tienda): eso lo arma quien la llama, con la muestra que tenga.

/** Desde cuántas unidades vendidas (sin agotarse) la cifra dice algo. Con 30, un sesgo tiene que pasar de ~37 % para salir del azar. */
export const MINIMO_UNIDADES = 30;

export type ParAcierto = {
  clave: string;
  pronostico: number;
  real: number;
  /** Se agotó: la venta real quedó corta por falta de stock y no entra a la cuenta. */
  censurada: boolean;
};

export type Veredicto = "se-paso" | "se-quedo-corto" | "dentro-del-azar";

export type Acierto = {
  /** Hay muestra para decir algo (`MINIMO_UNIDADES` vendidas sin agotarse). */
  habla: boolean;
  /** Lo vendido y lo pronosticado de lo que cuenta (sin agotadas). */
  unidades: number;
  pronosticado: number;
  /** Cuántos pares cuentan. */
  medidas: number;
  /** (Σ pronosticado − Σ vendido) ÷ Σ vendido; null si no se vendió nada. */
  sesgo: number | null;
  /** Σ |pronosticado − vendido| ÷ Σ vendido (WMAPE); null si no se vendió nada. */
  error: number | null;
  /** El error de un pronóstico perfecto con estas mismas cantidades; null si no se pronosticó nada. */
  pisoDelAzar: number | null;
  /** null si no habla. */
  veredicto: Veredicto | null;
  /** Las agotadas, en el orden recibido. `cortoSeguro`: vendió más de lo pronosticado aun sin stock. */
  censuradas: { clave: string; pronostico: number; real: number; cortoSeguro: boolean }[];
};

const cantidad = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0);

/** ln(k!) exacto hasta 30 y con Stirling desde ahí (error < 1e-10). */
function lnFactorial(k: number): number {
  if (k < 30) {
    let s = 0;
    for (let i = 2; i <= k; i++) s += Math.log(i);
    return s;
  }
  return k * Math.log(k) - k + 0.5 * Math.log(2 * Math.PI * k) + 1 / (12 * k) - 1 / (360 * k ** 3);
}

/** E|Y − λ| con Y ~ Poisson(λ): 2·e^(−λ)·λ^(⌊λ⌋+1) ÷ ⌊λ⌋! (la fórmula exacta, en logaritmos para que no se desborde). */
export function desvioDelAzar(lambda: number): number {
  const l = cantidad(lambda);
  if (l === 0) return 0;
  const k = Math.floor(l);
  return Math.exp(Math.log(2) - l + (k + 1) * Math.log(l) - lnFactorial(k));
}

export function medirAcierto(pares: readonly ParAcierto[]): Acierto {
  let unidades = 0;
  let pronosticado = 0;
  let absoluto = 0;
  let azar = 0;
  let medidas = 0;
  const censuradas: Acierto["censuradas"] = [];
  for (const p of pares) {
    const pronostico = cantidad(p.pronostico);
    const real = cantidad(p.real);
    if (p.censurada) {
      censuradas.push({ clave: p.clave, pronostico, real, cortoSeguro: real > pronostico });
      continue;
    }
    medidas++;
    unidades += real;
    pronosticado += pronostico;
    absoluto += Math.abs(pronostico - real);
    azar += desvioDelAzar(pronostico);
  }
  const habla = unidades >= MINIMO_UNIDADES;
  const diferencia = pronosticado - unidades;
  const veredicto: Veredicto | null = !habla
    ? null
    : Math.abs(diferencia) <= 2 * Math.sqrt(pronosticado)
      ? "dentro-del-azar"
      : diferencia > 0
        ? "se-paso"
        : "se-quedo-corto";
  return {
    habla,
    unidades,
    pronosticado,
    medidas,
    sesgo: unidades > 0 ? diferencia / unidades : null,
    error: unidades > 0 ? absoluto / unidades : null,
    pisoDelAzar: pronosticado > 0 ? azar / pronosticado : null,
    veredicto,
    censuradas,
  };
}
