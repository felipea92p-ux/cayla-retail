import { LineaDeMeses } from "@/components/finanzas/estados/LineaDeMeses";
import { getResultadoPorMes } from "@/lib/estados-serie";
import { franjaDelPeriodo } from "@/lib/estados-linea";
import { mesesDelHilo, type Periodo } from "@/lib/estados-periodo";
import { solesCentimos } from "@/lib/flujo-caja-reglas";
import { getIgvDeLosMeses } from "@/lib/impuestos";
import { resultadoConSaldo, saldoDelMes } from "@/lib/saldo-favor-ganancias-reglas";
import type { ClaveSede } from "@/lib/finanzas-telar-reglas";

/**
 * La línea de lo ganado mes a mes. Se lee aparte de la pantalla, dentro de su `Suspense`: son trece lecturas de la base y la cifra de arriba no tiene por qué esperarlas. Un
 * mes que no se pudo leer no se dibuja: no es un cero.
 */
export async function LineaDeGanancias({
  hoy,
  minimo,
  sede,
  periodo,
  resultado,
  enCaja = false,
  mes,
}: {
  hoy: string;
  minimo: string | null;
  sede: ClaveSede;
  periodo: Periodo;
  /** Lo de las fechas que se miran: lo dice la franja. */
  resultado: number;
  /** La cifra de arriba es la de la caja (ADR-0729 act.): cada mes suma lo que pagó su saldo a favor, para que la línea diga lo mismo que la cifra. */
  enCaja?: boolean;
  mes?: string;
}) {
  const meses = mesesDelHilo(hoy, minimo);
  // La misma lectura que la cifra de arriba (`cache`): no pregunta dos veces.
  const [resultados, igv] = await Promise.all([getResultadoPorMes(meses, sede), enCaja && mes ? getIgvDeLosMeses(mes) : Promise.resolve(null)]);
  const serie = meses.flatMap((m) => {
    const libro = resultados.find((x) => x.mes === m.mes)?.resultado;
    if (libro === null || libro === undefined) return [];
    const s = igv ? saldoDelMes(igv.foco ? [igv.foco, ...igv.historial] : igv.historial, m.mes) : null;
    const r = s ? resultadoConSaldo(libro, s) : libro;
    return [{ mes: m.mes, etiqueta: m.etiqueta, nombre: m.nombre, valor: r }];
  });
  const lista = serie.map((m) => m.mes);
  const i = lista.indexOf(periodo.mes);
  const franja = periodo.unMes ? null : franjaDelPeriodo(lista, periodo.desde, periodo.hasta);
  return (
    <LineaDeMeses
      serie={serie}
      activo={i < 0 ? null : i}
      franja={franja ? { ...franja, valor: solesCentimos(resultado), titulo: periodo.titulo } : null}
      etiqueta={igv ? "Lo ganado o perdido en la caja, mes a mes" : "Lo ganado o perdido mes a mes"}
    />
  );
}

/** Mientras llegan los meses: el lugar de la línea ya guardado, para que nada salte. */
export function LineaEsperando() {
  return <div className="estados-linea-espera" aria-hidden />;
}
