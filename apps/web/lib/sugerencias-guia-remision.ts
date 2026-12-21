import { modalidadDeTransporte, pesoSugeridoKg, type Modalidad, type Transporte } from "./guias-remision-reglas";

// Lo que la hoja «Emitir guía de remisión» propone antes de que la persona escriba (ADR-0290): sale de lo que ya se sabe del traslado y
// de lo guardado, nunca de un ejemplo fijo.
//   · Transportista: el que sale por defecto; si hay uno solo, ese.
//   · Cómo viaja (ADR-0748): si las dos sedes están en la misma provincia y hay un vehículo propio guardado, en vehículo propio; si no, con
//     una empresa de transporte (Taller a Trujillo o Arequipa va por Marvisur). El propio es un auto o una moto si alguno de los guardados lo
//     es, y si no, la camioneta (20261217224000). Lo que la persona elige manda después.
//   · Vehículo y conductor: si hay uno solo guardado (de carga: el auto o la moto no llevan placa), ese.
//   · Fecha: hoy. Peso: según las prendas. Bultos: 1.

export type SugerenciasDeGuia = {
  transporte: Transporte;
  modalidad: Modalidad;
  transportistaRuc: string;
  placa: string;
  conductorDocumento: string;
  fechaEntrega: string;
  pesoKg: number;
  bultos: number;
};

/** Las dos sedes en la misma provincia: los cuatro primeros dígitos del ubigeo (departamento y provincia) son los mismos. */
export function mismaProvincia(a: string | null | undefined, b: string | null | undefined): boolean {
  return /^\d{6}$/.test(a ?? "") && /^\d{6}$/.test(b ?? "") && (a ?? "").slice(0, 4) === (b ?? "").slice(0, 4);
}

export function sugerenciasDeGuia(e: {
  prendas: number;
  hoy: string;
  transportistas: readonly { ruc: string; predeterminado: boolean }[];
  vehiculos?: readonly { placa: string; categoria_m1_l?: boolean }[];
  conductores?: readonly { numero_documento: string }[];
  ubigeoOrigen?: string | null;
  ubigeoDestino?: string | null;
}): SugerenciasDeGuia {
  const porDefecto = e.transportistas.find((t) => t.predeterminado);
  const unico = e.transportistas.length === 1 ? e.transportistas[0] : undefined;
  const vehiculos = e.vehiculos ?? [];
  const deCarga = vehiculos.filter((v) => !v.categoria_m1_l);
  const conductores = e.conductores ?? [];
  const propio = vehiculos.length > 0 && mismaProvincia(e.ubigeoOrigen, e.ubigeoDestino);
  const transporte: Transporte = !propio ? "publico" : deCarga.length < vehiculos.length ? "auto" : "carga";
  return {
    transporte,
    modalidad: modalidadDeTransporte(transporte),
    transportistaRuc: (porDefecto ?? unico)?.ruc ?? "",
    placa: deCarga.length === 1 ? deCarga[0].placa : "",
    conductorDocumento: conductores.length === 1 ? conductores[0].numero_documento : "",
    fechaEntrega: e.hoy,
    pesoKg: pesoSugeridoKg(e.prendas),
    bultos: 1,
  };
}
