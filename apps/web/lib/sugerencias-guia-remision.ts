import { pesoSugeridoKg } from "./guias-remision-reglas";

// Lo que la hoja «Emitir guía de remisión» propone antes de que la persona toque nada (CLAUDE.md «Sugerencias coherentes», ADR-0290):
// todo se puede cambiar. Lógica pura, con su prueba.
//
//   · Transportista: el que un líder dejó por defecto (Marvisur casi siempre); sin él, el único que haya; con varios y ninguno por defecto, ninguno
//     —no se adivina una empresa—.
//   · Fecha: hoy, que es cuando la caja sale de la sede casi siempre.
//   · Peso: las prendas por su peso estimado. Bultos: uno.

export type SugerenciasDeGuia = { transportistaRuc: string; fechaEntrega: string; pesoKg: number; bultos: number };

export function sugerenciasDeGuia(e: {
  prendas: number;
  hoy: string;
  transportistas: readonly { ruc: string; predeterminado: boolean }[];
}): SugerenciasDeGuia {
  const porDefecto = e.transportistas.find((t) => t.predeterminado);
  const unico = e.transportistas.length === 1 ? e.transportistas[0] : undefined;
  return {
    transportistaRuc: (porDefecto ?? unico)?.ruc ?? "",
    fechaEntrega: e.hoy,
    pesoKg: pesoSugeridoKg(e.prendas),
    bultos: 1,
  };
}
