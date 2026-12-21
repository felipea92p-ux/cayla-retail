import { describe, expect, it } from "vitest";
import { sugerenciasDeGuia } from "./sugerencias-guia-remision";

describe("sugerenciasDeGuia", () => {
  const base = { prendas: 10, hoy: "2026-12-15" };
  it("propone el transportista que un líder dejó por defecto", () => {
    const s = sugerenciasDeGuia({ ...base, transportistas: [{ ruc: "20100000001", predeterminado: false }, { ruc: "20512528458", predeterminado: true }] });
    expect(s.transportistaRuc).toBe("20512528458");
  });
  it("con una sola empresa registrada, esa", () => {
    expect(sugerenciasDeGuia({ ...base, transportistas: [{ ruc: "20100000001", predeterminado: false }] }).transportistaRuc).toBe("20100000001");
  });
  it("con varias y ninguna por defecto, no adivina", () => {
    const s = sugerenciasDeGuia({ ...base, transportistas: [{ ruc: "20100000001", predeterminado: false }, { ruc: "20100000002", predeterminado: false }] });
    expect(s.transportistaRuc).toBe("");
  });
  it("sin empresas, vacío", () => expect(sugerenciasDeGuia({ ...base, transportistas: [] }).transportistaRuc).toBe(""));
  it("la fecha es hoy, el peso sale de las prendas y es un bulto", () => {
    expect(sugerenciasDeGuia({ ...base, transportistas: [] })).toMatchObject({ fechaEntrega: "2026-12-15", pesoKg: 3, bultos: 1 });
  });
});

describe("cómo viaja la caja (ADR-0748): sigue a las sedes elegidas", () => {
  const base = { prendas: 10, hoy: "2026-12-16", transportistas: [{ ruc: "20498189637", predeterminado: true }] };
  const auto = [{ placa: "ABC123" }];
  it("misma provincia y un vehículo guardado: vehículo propio", () => {
    expect(sugerenciasDeGuia({ ...base, vehiculos: auto, ubigeoOrigen: "150115", ubigeoDestino: "150122" }).modalidad).toBe("02");
  });
  it("otra provincia: empresa de transporte", () => {
    expect(sugerenciasDeGuia({ ...base, vehiculos: auto, ubigeoOrigen: "150115", ubigeoDestino: "130101" }).modalidad).toBe("01");
  });
  it("sin vehículo guardado: empresa de transporte, aunque sea la misma ciudad", () => {
    expect(sugerenciasDeGuia({ ...base, ubigeoOrigen: "150115", ubigeoDestino: "150122" }).modalidad).toBe("01");
  });
  it("sin sedes elegidas: empresa de transporte; y sigue A → B → A", () => {
    expect(sugerenciasDeGuia({ ...base, vehiculos: auto }).modalidad).toBe("01");
    const a = sugerenciasDeGuia({ ...base, vehiculos: auto, ubigeoOrigen: "150115", ubigeoDestino: "150122" }).modalidad;
    const b = sugerenciasDeGuia({ ...base, vehiculos: auto, ubigeoOrigen: "150115", ubigeoDestino: "040101" }).modalidad;
    expect([a, b, sugerenciasDeGuia({ ...base, vehiculos: auto, ubigeoOrigen: "150115", ubigeoDestino: "150122" }).modalidad]).toEqual(["02", "01", "02"]);
  });
  it("el propio es auto o moto si alguno guardado lo es; si no, la camioneta (20261217224000)", () => {
    const lima = { ...base, ubigeoOrigen: "150115", ubigeoDestino: "150122" };
    expect(sugerenciasDeGuia({ ...lima, vehiculos: [{ placa: "P1C358", categoria_m1_l: true }] }).transporte).toBe("auto");
    expect(sugerenciasDeGuia({ ...lima, vehiculos: [{ placa: "ABC123", categoria_m1_l: false }] }).transporte).toBe("carga");
    expect(sugerenciasDeGuia({ ...base, vehiculos: [{ placa: "P1C358", categoria_m1_l: true }] }).transporte).toBe("publico");
  });
  it("la placa que se propone es la de la única camioneta: un auto o una moto no llevan placa", () => {
    const s = sugerenciasDeGuia({ ...base, vehiculos: [{ placa: "P1C358", categoria_m1_l: true }, { placa: "ABC123", categoria_m1_l: false }] });
    expect(s.placa).toBe("ABC123");
  });
  it("con un solo vehículo y un solo conductor, esos; con varios, no adivina", () => {
    const uno = sugerenciasDeGuia({ ...base, vehiculos: auto, conductores: [{ numero_documento: "47101979" }] });
    expect([uno.placa, uno.conductorDocumento]).toEqual(["ABC123", "47101979"]);
    const varios = sugerenciasDeGuia({ ...base, vehiculos: [...auto, { placa: "XYZ789" }], conductores: [{ numero_documento: "1" }, { numero_documento: "2" }] });
    expect([varios.placa, varios.conductorDocumento]).toEqual(["", ""]);
  });
});
