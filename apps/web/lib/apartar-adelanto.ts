import type { MetodoPago } from "@cayla-retail/shared";
import { listaDicha } from "./lista-dicha";
import { money } from "./money";
import { esCelularPeru, formatoCelular, soloDigitos } from "./separaciones-reglas";

/**
 * El adelanto y «Si no viene a recoger» en Apartar (ADR-0720, la Mínima): cada paso hecho se dice en una línea, con lo que se logró y no con
 * la deuda («Deja S/66.00 en efectivo», no «Resta S/153.80 ✓»), y las condiciones se le leen al cliente con su número adentro. Lógica pura:
 * no cambia qué se valida ni qué se guarda.
 */

/** Cómo va un medio dentro de una frase. */
const EN_LA_FRASE: Record<MetodoPago, string> = {
  efectivo: "en efectivo",
  tarjeta: "con tarjeta",
  yape: "con Yape",
  plin: "con Plin",
  transferencia: "por transferencia",
};

/** El adelanto ya elegido, en una línea: cuánto deja y cómo; debajo, cuánto le falta y cuándo lo paga. */
export function adelantoDicho(pagos: readonly { metodo: MetodoPago; monto: number }[], total: number): { principal: string; detalle: string } {
  const deja = Math.round(pagos.reduce((a, p) => a + (p.monto > 0 ? p.monto : 0), 0) * 100) / 100;
  const medios = pagos.filter((p) => p.monto > 0).map((p) => EN_LA_FRASE[p.metodo]);
  const falta = Math.round((total - deja) * 100) / 100;
  return {
    principal: `Deja ${money(deja)}${medios.length ? ` ${listaDicha(medios)}` : ""}`,
    detalle: falta > 0 ? `Le falta ${money(falta)}: lo paga al recoger` : "Ya pagó todo",
  };
}

export type MedioDeDevolucion = "yape" | "plin" | "transferencia";

/** A dónde se le devuelve si no viene. El número vacío es su celular (la misma regla que valida el apartado). */
export function devolucionDicha(d: { medio: MedioDeDevolucion; numero: string; celular: string; cci: string }): {
  /** «por Yape» o «por transferencia a tu cuenta»: lo que se le lee al cliente. */
  medio: string;
  /** «987 222 333», o null si todavía no hay un número que sirva (entonces se pide). */
  numero: string | null;
  /** La línea del paso ya leído y su dato. */
  principal: string;
  detalle: string;
} {
  if (d.medio === "transferencia") {
    const cci = soloDigitos(d.cci);
    return {
      medio: "por transferencia a tu cuenta",
      numero: null,
      principal: "Si no viene, se le devuelve por transferencia",
      detalle: `${cci.length === 20 ? `CCI terminado en ${cci.slice(-4)}. ` : ""}Ya se lo leíste.`,
    };
  }
  const nombre = d.medio === "yape" ? "Yape" : "Plin";
  const n = soloDigitos(d.numero) || soloDigitos(d.celular);
  const numero = esCelularPeru(n) ? formatoCelular(n) : null;
  return {
    medio: `por ${nombre}`,
    numero,
    principal: `Si no viene, se le devuelve por ${nombre}`,
    detalle: `${numero ? `Al ${numero}. ` : ""}Ya se lo leíste.`,
  };
}
