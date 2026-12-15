import { describe, expect, it } from "vitest";
import {
  datosDeGuiaParaLucode,
  errorDeEmisionDeGuia,
  horaDeLima,
  leerBultosEscritos,
  leerPesoEscrito,
  problemaDeBultosEscritos,
  problemaDePesoEscrito,
  numeroDeGuia,
  pesoSugeridoKg,
  prendasDeLaGuia,
  puedeConsultarGuia,
  puedeReintentarGuia,
  textoEstadoGuia,
  type GuiaRemision,
} from "./guias-remision-reglas";

const GUIA: GuiaRemision = {
  id: "g1",
  transferencia_id: "t1",
  ubicacion_origen_id: "u1",
  serie: "T001",
  numero: 12,
  fecha_emision: "2026-12-15",
  fecha_entrega_transportista: "2026-12-16",
  transportista_ruc: "20512528458",
  transportista: { ruc: "20512528458", denominacion: "MARVISUR S.A.C.", numero_registro_mtc: null, numero_autorizacion: null, codigo_entidad_autorizadora: null },
  destinatario: { tipo_de_documento: "6", numero_de_documento: "20123456789", denominacion: "CAYLA SAC", direccion: "Jr. Pizarro 100, Trujillo" },
  punto_partida: { sede: "Taller", ubigeo: "150132", direccion: "Av. Lurigancho 626", codigo_establecimiento: "0001" },
  punto_llegada: { sede: "Tienda Trujillo", ubigeo: "130101", direccion: "Jr. Pizarro 100, Trujillo", codigo_establecimiento: "0002" },
  items: [
    { codigo_interno: "BLU-0042-AZM-M", descripcion: "Blusa Aurora Azul talla M", unidad_de_medida: "NIU", cantidad: 3 },
    { codigo_interno: "BLU-0042-AZM-S", descripcion: "Blusa Aurora Azul talla S", unidad_de_medida: "NIU", cantidad: 2 },
  ],
  peso_bruto_total: 2,
  numero_bultos: 1,
  observaciones: null,
  estado: "pendiente",
  entorno_transmision: null,
  hash: null,
  xml_url: null,
  cdr_url: null,
  pdf_url: null,
  motivo_rechazo: null,
  intentos_transmision: 0,
  ultimo_intento_en: null,
  ultimo_error: null,
  created_at: "2026-12-16T03:22:00.000Z", // 22:22 del 15-dic en Lima
};

describe("numeroDeGuia y estados", () => {
  it("se lee como serie-número", () => expect(numeroDeGuia(GUIA)).toBe("T001-12"));
  it("el estado se dice en palabras de tienda", () => {
    expect(textoEstadoGuia("pendiente")).toBe("Falta enviarla a SUNAT");
    expect(textoEstadoGuia("enviado")).toBe("Enviada, SUNAT aún no contesta");
    expect(textoEstadoGuia("aceptado")).toBe("Aceptada por SUNAT");
    expect(textoEstadoGuia("rechazado")).toBe("Rechazada");
  });
  it("una guía aceptada no se reintenta; las demás sí", () => {
    expect(puedeReintentarGuia("aceptado")).toBe(false);
    expect(["pendiente", "enviado", "rechazado"].every((e) => puedeReintentarGuia(e as never))).toBe(true);
  });
  it("se consulta lo que Lucode ya recibió o lo que rechazó, no lo que nunca salió ni lo ya aceptado", () => {
    expect(puedeConsultarGuia("enviado")).toBe(true);
    expect(puedeConsultarGuia("rechazado")).toBe(true);
    expect(puedeConsultarGuia("pendiente")).toBe(false);
    expect(puedeConsultarGuia("aceptado")).toBe(false);
  });
});

describe("errorDeEmisionDeGuia: dice lo mismo que la base", () => {
  const ok = { fechaEntrega: "2026-12-16", hoy: "2026-12-15", pesoKg: 4.5, bultos: 1, rucTransportista: "20512528458" };
  it("lo completo y de hoy en adelante pasa", () => {
    expect(errorDeEmisionDeGuia(ok)).toBeNull();
    expect(errorDeEmisionDeGuia({ ...ok, fechaEntrega: "2026-12-15" })).toBeNull();
  });
  it("una fecha anterior a hoy se frena", () => {
    expect(errorDeEmisionDeGuia({ ...ok, fechaEntrega: "2026-12-14" })).toBe(
      "La fecha en que se entrega la caja al transportista no puede ser anterior a hoy",
    );
  });
  it("sin fecha, sin peso, sin bultos o sin transportista, dice qué falta", () => {
    expect(errorDeEmisionDeGuia({ ...ok, fechaEntrega: "" })).toBe("Indica cuándo se entrega la caja al transportista");
    expect(errorDeEmisionDeGuia({ ...ok, pesoKg: 0 })).toBe("Falta el peso de la caja en kilos");
    expect(errorDeEmisionDeGuia({ ...ok, pesoKg: Number.NaN })).toBe("Falta el peso de la caja en kilos");
    expect(errorDeEmisionDeGuia({ ...ok, bultos: 0 })).toBe("Falta cuántos bultos van");
    expect(errorDeEmisionDeGuia({ ...ok, bultos: 1.5 })).toBe("Falta cuántos bultos van");
    expect(errorDeEmisionDeGuia({ ...ok, rucTransportista: "123" })).toBe("Elige la empresa que transporta la caja");
  });
  it("un peso o unos bultos desmedidos no pasan (la base los rechaza igual)", () => {
    expect(errorDeEmisionDeGuia({ ...ok, pesoKg: 100000 })).not.toBeNull();
    expect(errorDeEmisionDeGuia({ ...ok, bultos: 10000 })).not.toBeNull();
  });
});

describe("el peso que se propone", () => {
  it("una prenda por 0.3 kg, a décimas, nunca menos de 0.1", () => {
    expect(pesoSugeridoKg(5)).toBe(1.5);
    expect(pesoSugeridoKg(12)).toBe(3.6);
    expect(pesoSugeridoKg(64)).toBe(19.2); // la guía EG07-12 pesó 18 kg con 64 prendas
    expect(pesoSugeridoKg(1)).toBe(0.3);
    expect(pesoSugeridoKg(0)).toBe(0.1);
    expect(pesoSugeridoKg(Number.NaN)).toBe(0.1);
  });
  it("las prendas de la guía son la suma de sus líneas", () => expect(prendasDeLaGuia(GUIA.items)).toBe(5));
});

describe("horaDeLima", () => {
  it("las 03:22 UTC son las 22:22 del día anterior en Lima", () => expect(horaDeLima("2026-12-16T03:22:00.000Z")).toBe("22:22"));
  it("a medianoche en Lima marca 00:xx, no 24:xx", () => expect(horaDeLima("2026-12-16T05:05:00.000Z")).toBe("00:05"));
});

describe("datosDeGuiaParaLucode: solo traduce, no recalcula", () => {
  const d = datosDeGuiaParaLucode(GUIA);
  it("lleva serie, número y las dos fechas tal como se guardaron", () => {
    expect([d.serie, d.numero, d.fechaEmision, d.fechaEntregaATransportista]).toEqual(["T001", 12, "2026-12-15", "2026-12-16"]);
  });
  it("la hora sale de cuando se reservó, en Lima", () => expect(d.horaEmision).toBe("22:22"));
  it("partida y llegada llevan su código de establecimiento", () => {
    expect(d.puntoDePartida).toEqual({ ubigeo: "150132", direccion: "Av. Lurigancho 626", codigoEstablecimiento: "0001" });
    expect(d.puntoDeLlegada.codigoEstablecimiento).toBe("0002");
  });
  it("el destinatario es la misma empresa, con RUC", () => {
    expect(d.destinatario).toEqual({ tipoDeDocumento: "6", numeroDeDocumento: "20123456789", denominacion: "CAYLA SAC", direccion: "Jr. Pizarro 100, Trujillo" });
  });
  it("las prendas mantienen su código, descripción y cantidad", () => {
    expect(d.items).toHaveLength(2);
    expect(d.items[0]).toEqual({ codigoInterno: "BLU-0042-AZM-M", descripcion: "Blusa Aurora Azul talla M", unidadDeMedida: "NIU", cantidad: 3 });
  });
  it("el peso llega como número aunque la base lo devuelva como texto", () => {
    expect(datosDeGuiaParaLucode({ ...GUIA, peso_bruto_total: "4.500" as unknown as number }).pesoBrutoTotal).toBe(4.5);
  });
});

describe("lo escrito en las cajas de peso y bultos: se lee tal cual, nunca se corrige en silencio", () => {
  it("el peso acepta coma o punto y hasta tres decimales", () => {
    expect(leerPesoEscrito("4,5")).toBe(4.5);
    expect(leerPesoEscrito("12.25")).toBe(12.25);
    expect(leerPesoEscrito(" 3 ")).toBe(3);
    expect(leerPesoEscrito("0,125")).toBe(0.125);
  });
  it("lo que no es un peso no se convierte en otro número: «-5» no es 5, «1,5,2» no es 152", () => {
    for (const malo of ["", "-5", "1,5,2", "abc", "4.5kg", "1e3", "0", "0,0", "100000", "1.2345"]) expect(leerPesoEscrito(malo), malo).toBeNull();
  });
  it("un peso mal escrito se avisa; vacío no se regaña", () => {
    expect(problemaDePesoEscrito("-5")).toBe("Escribe el peso con números, por ejemplo 4.5");
    expect(problemaDePesoEscrito("")).toBeNull();
    expect(problemaDePesoEscrito("4,5")).toBeNull();
  });
  it("los bultos son un entero de 1 a 9999", () => {
    expect(leerBultosEscritos("2")).toBe(2);
    expect(leerBultosEscritos(" 12 ")).toBe(12);
    for (const malo of ["", "0", "-1", "1,5", "1.5", "10000", "dos"]) expect(leerBultosEscritos(malo), malo).toBeNull();
    expect(problemaDeBultosEscritos("1.5")).toBe("Escribe los bultos con un número entero, por ejemplo 2");
    expect(problemaDeBultosEscritos("")).toBeNull();
  });
});
