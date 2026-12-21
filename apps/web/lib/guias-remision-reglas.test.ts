import { describe, expect, it } from "vitest";
import {
  corrigeConOtroNumero,
  datosDeGuiaParaLucode,
  modalidadDeTransporte,
  MOTIVOS_DE_BAJA,
  nombreCortoDeEmpresa,
  puedeDarseDeBaja,
  transporteDeGuia,
  nombreDelPdfDeGuia,
  numerosRechazados,
  urlDeLucodePermitida,
  esPlacaValida,
  nombreDelConductor,
  normalizarPlaca,
  problemaDeDni,
  problemaDeLicencia,
  problemaDePlaca,
  errorDeReenvioDeGuia,
  guiaEsDeOtroDia,
  datosQueNoSalieron,
  diaDicho,
  errorDeNotaDeGuia,
  fechaMaximaDeEntrega,
  fraseDeLoQueSalio,
  limpiarNotaDeGuia,
  sumarDiasAFecha,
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
  ubicacion_destino_id: "u2",
  modalidad_transporte: "01",
  fecha_inicio_traslado: null,
  vehiculo: null,
  conductor: null,
  vehiculo_m1_l: false,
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

describe("diaDicho", () => {
  it("«15 dic» y no la fecha ISO", () => {
    expect(diaDicho("2026-12-15")).toBe("15 dic");
    expect(diaDicho("2027-01-02")).toBe("2 ene");
    expect(diaDicho("2026-09-30")).toBe("30 set");
  });
  it("lo que no es una fecha no se inventa", () => {
    expect(diaDicho(null)).toBe("—");
    expect(diaDicho("")).toBe("—");
    expect(diaDicho("mañana")).toBe("—");
  });
});

describe("el tope de la fecha de entrega (chaos ENT-06/ENT-14: 2999 e infinity pasaban)", () => {
  const base = { hoy: "2026-12-15", pesoKg: 1, bultos: 1, rucTransportista: "20498189637" };
  it("suma días de calendario sin zonas", () => {
    expect(sumarDiasAFecha("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDiasAFecha("2026-02-27", 2)).toBe("2026-03-01");
    expect(fechaMaximaDeEntrega("2026-12-15")).toBe("2026-12-16");
  });
  it("hoy y mañana pasan; pasado mañana, no", () => {
    expect(errorDeEmisionDeGuia({ ...base, fechaEntrega: "2026-12-15" })).toBeNull();
    expect(errorDeEmisionDeGuia({ ...base, fechaEntrega: "2026-12-16" })).toBeNull();
    expect(errorDeEmisionDeGuia({ ...base, fechaEntrega: "2026-12-17" })).toMatch(/hoy o mañana/);
  });
  it("el año 2062 por 2026, 2999 y 9999 no salen a SUNAT", () => {
    for (const f of ["2062-12-15", "2999-12-31", "9999-12-31"]) expect(errorDeEmisionDeGuia({ ...base, fechaEntrega: f })).toMatch(/hoy o mañana/);
  });
});

describe("la guía de otro día (Lucode solo acepta la emisión de hoy)", () => {
  const HOY = "2026-12-17";
  it("solo cuenta para la que todavía no está en SUNAT", () => {
    expect(guiaEsDeOtroDia({ estado: "pendiente", fecha_emision: "2026-12-16" }, HOY)).toBe(true);
    expect(guiaEsDeOtroDia({ estado: "rechazado", fecha_emision: "2026-12-16" }, HOY)).toBe(true);
    expect(guiaEsDeOtroDia({ estado: "pendiente", fecha_emision: HOY }, HOY)).toBe(false);
    expect(guiaEsDeOtroDia({ estado: "enviado", fecha_emision: "2026-12-16" }, HOY)).toBe(false);
    expect(guiaEsDeOtroDia({ estado: "aceptado", fecha_emision: "2026-12-16" }, HOY)).toBe(false);
  });
  it("se puede reenviar tal cual si la entrega sigue siendo hoy o mañana", () => {
    expect(errorDeReenvioDeGuia({ fecha_entrega_transportista: HOY }, HOY)).toBeNull();
    expect(errorDeReenvioDeGuia({ fecha_entrega_transportista: "2026-12-18" }, HOY)).toBeNull();
    expect(errorDeReenvioDeGuia({ fecha_entrega_transportista: "2026-12-16" }, HOY)).toBe("La fecha de entrega (16 dic) ya pasó. Toca «Corregir y reenviar» y elige otra.");
    expect(errorDeReenvioDeGuia({ fecha_entrega_transportista: "2026-12-30" }, HOY)).toBe("La caja se entrega hoy o mañana. Toca «Corregir y reenviar» y elige otra.");
  });
  it("fechada de nuevo, la hora es la del envío y no la de cuando se reservó", () => {
    expect(datosDeGuiaParaLucode({ ...GUIA, fecha_emision: "2026-12-17" }, new Date("2026-12-17T14:05:00.000Z")).horaEmision).toBe("09:05");
  });
});

describe("la nota de la guía (chaos ENT-03, ENT-05, ENT-11)", () => {
  it("quita el nulo, los de control y los invisibles que invierten o esconden el texto", () => {
    expect(limpiarNotaDeGuia("hola\u0000mundo")).toBe("holamundo");
    expect(limpiarNotaDeGuia("abc\u0001\u0008def")).toBe("abcdef");
    expect(limpiarNotaDeGuia("\u202Eabc\u202C")).toBe("abc");
    expect(limpiarNotaDeGuia("a\u200Bb\uFEFFc")).toBe("abc");
  });
  it("junta saltos de línea y espacios repetidos, y recorta", () => {
    expect(limpiarNotaDeGuia("  una\n\n nota\t larga  ")).toBe("una nota larga");
  });
  it("vacía o solo invisible no es una nota", () => {
    expect(limpiarNotaDeGuia("   ")).toBeNull();
    expect(limpiarNotaDeGuia("\u200B\u202E")).toBeNull();
    expect(limpiarNotaDeGuia(null)).toBeNull();
    expect(limpiarNotaDeGuia(undefined)).toBeNull();
  });
  it("lo normal pasa intacto: tildes, ñ, comillas, símbolos y emojis", () => {
    const n = "Caja n.º 2: ñandú, café, \"O'Brien\" 50% 🙂";
    expect(limpiarNotaDeGuia(n)).toBe(n);
  });
  it("250 letras caben; 251, no (un emoji cuenta como una, como en la base)", () => {
    expect(errorDeNotaDeGuia("x".repeat(250))).toBeNull();
    expect(errorDeNotaDeGuia("x".repeat(251))).toBe("La nota no puede pasar de 250 letras");
    expect(errorDeNotaDeGuia("🙂".repeat(250))).toBeNull();
    expect(errorDeNotaDeGuia(null)).toBeNull();
  });
});

describe("datosQueNoSalieron (chaos NAV-05: la segunda pestaña creía haber declarado 9 kg)", () => {
  const guia = (estado: "pendiente" | "enviado" | "aceptado" | "rechazado") => ({ estado, transportista_ruc: "20498189637", fecha_entrega_transportista: "2026-12-15", peso_bruto_total: 0.3, numero_bultos: 1 });
  const pedido = { transportistaRuc: "20498189637", fechaEntrega: "2026-12-15", pesoKg: 0.3, bultos: 1 };
  it("lo mismo que salió: nada que avisar (el doble clic y el reintento)", () => {
    expect(datosQueNoSalieron(guia("aceptado"), pedido)).toBeNull();
    expect(datosQueNoSalieron(guia("enviado"), pedido)).toBeNull();
  });
  it("otro peso, otros bultos, otra fecha u otra empresa: dice con qué salió", () => {
    expect(datosQueNoSalieron(guia("aceptado"), { ...pedido, pesoKg: 9 })).toEqual({ pesoKg: 0.3, bultos: 1 });
    expect(datosQueNoSalieron(guia("enviado"), { ...pedido, bultos: 4 })).toEqual({ pesoKg: 0.3, bultos: 1 });
    expect(datosQueNoSalieron(guia("aceptado"), { ...pedido, fechaEntrega: "2026-12-16" })).not.toBeNull();
    expect(datosQueNoSalieron(guia("aceptado"), { ...pedido, transportistaRuc: "20512528458" })).not.toBeNull();
  });
  it("una guía que no salió se corrige con lo nuevo: no hay diferencia que avisar", () => {
    expect(datosQueNoSalieron(guia("pendiente"), { ...pedido, pesoKg: 9 })).toBeNull();
    expect(datosQueNoSalieron(guia("rechazado"), { ...pedido, pesoKg: 9 })).toBeNull();
  });
  it("el peso que llega de la base como texto («0.300») se compara como número", () => {
    expect(datosQueNoSalieron({ ...guia("aceptado"), peso_bruto_total: "0.300" as unknown as number }, pedido)).toBeNull();
  });
  it("lo dice en palabras de tienda", () => {
    expect(fraseDeLoQueSalio({ pesoKg: 0.3, bultos: 1 })).toBe("0.3 kg y 1 bulto");
    expect(fraseDeLoQueSalio({ pesoKg: 12.5, bultos: 3 })).toBe("12.5 kg y 3 bultos");
    expect(fraseDeLoQueSalio({ pesoKg: 4, bultos: 2 })).toBe("4 kg y 2 bultos");
  });
});

describe("transporte privado (ADR-0748)", () => {
  const base = { modalidad: "02" as const, fechaEntrega: "2026-12-16", hoy: "2026-12-16", pesoKg: 1, bultos: 1, placa: "abc-123", conductorDocumento: "47101979" };
  it("pide el vehículo y quien maneja, no el transportista", () => {
    expect(errorDeEmisionDeGuia(base)).toBeNull();
    expect(errorDeEmisionDeGuia({ ...base, placa: "" })).toBe("Elige el vehículo en que va la caja");
    expect(errorDeEmisionDeGuia({ ...base, conductorDocumento: " " })).toBe("Elige quién maneja");
  });
  it("dice «sale» en vez de «se entrega»", () => {
    expect(errorDeEmisionDeGuia({ ...base, fechaEntrega: "2026-12-15" })).toBe("La fecha en que sale la caja no puede ser anterior a hoy");
    expect(errorDeEmisionDeGuia({ ...base, fechaEntrega: "2026-12-18" })).toBe("La caja sale hoy o mañana: la guía no vale para después");
  });
  it("la placa se guarda en mayúsculas y sin guiones, y se valida como la base", () => {
    expect(normalizarPlaca(" abc-123 ")).toBe("ABC123");
    expect(esPlacaValida("1234-ab")).toBe(true);
    expect(problemaDePlaca("AB1")).toBe("La placa son 6 letras o números, como ABC123");
    expect(problemaDePlaca("")).toBeNull();
  });
  it("el DNI y la licencia se dicen con las frases de la base", () => {
    expect(problemaDeDni("1234")).toBe("El DNI son 8 números");
    expect(problemaDeLicencia("#")).toBe("La licencia de conducir son letras y números, como Q43101919");
    expect(problemaDeLicencia("q4310-1919")).toBeNull();
  });
  it("lleva a Lucode la placa, el conductor y si es auto o moto, sin transportista", () => {
    const d = datosDeGuiaParaLucode({
      ...GUIA,
      modalidad_transporte: "02",
      fecha_entrega_transportista: null,
      fecha_inicio_traslado: "2026-12-16",
      transportista_ruc: null,
      transportista: null,
      vehiculo: { placa: "ABC123" },
      conductor: { tipo_documento: "1", numero_documento: "47101979", nombres: "Juan", apellidos: "Gonzales", licencia: "Q43101919" },
      vehiculo_m1_l: true,
    });
    expect([d.modalidad, d.fechaInicioTraslado, d.transportista, d.vehiculo?.placa, d.conductor?.licencia, d.vehiculoM1L]).toEqual(["02", "2026-12-16", null, "ABC123", "Q43101919", true]);
  });
  it("«Juan Gonzales»: primer nombre y primer apellido", () => {
    expect(nombreDelConductor({ nombres: "Juan Vinicio", apellidos: "Gonzales Macedo" })).toBe("Juan Gonzales");
  });
});

describe("una guía rechazada y su PDF (20261217201000)", () => {
  it("la rechazada y la dada de baja salen con otro número", () => {
    expect(corrigeConOtroNumero("rechazado")).toBe(true);
    expect(corrigeConOtroNumero("anulado")).toBe(true);
    for (const e of ["pendiente", "enviado", "aceptado"] as const) expect(corrigeConOtroNumero(e)).toBe(false);
  });
  it("los números de antes se dicen en orden, con lo que les pasó", () => {
    const r = (serie: string, numero: number, entorno: string, tipo?: "rechazo" | "baja") => ({ tipo, serie, numero, entorno, fecha_emision: null, motivo: null, rechazada_en: null });
    expect(numerosRechazados({ rechazos: [r("T003", 1, "produccion"), r("T003", 3, "produccion", "baja")] })).toEqual(["T003-1 (rechazada)", "T003-3 (dada de baja)"]);
    expect(numerosRechazados({ rechazos: null })).toEqual([]);
    expect(numerosRechazados({})).toEqual([]);
  });
  it("el PDF solo se baja de Lucode", () => {
    expect(urlDeLucodePermitida("https://app.apisunat.pe/dispatch/pdf/a4/3848/x/20605964550-09-T003-1")).toBe(true);
    expect(urlDeLucodePermitida("https://sandbox.apisunat.pe/pdf/a4/x")).toBe(true);
    expect(urlDeLucodePermitida("http://app.apisunat.pe/x")).toBe(false);
    expect(urlDeLucodePermitida("https://app.apisunat.pe.otro.com/x")).toBe(false);
    expect(urlDeLucodePermitida("https://usuario:clave@app.apisunat.pe/x")).toBe(false);
    expect(urlDeLucodePermitida("http://169.254.169.254/latest")).toBe(false);
    expect(urlDeLucodePermitida(null)).toBe(false);
    expect(urlDeLucodePermitida("no es una dirección")).toBe(false);
  });
  it("el Lucode falso solo vale si se lo nombra", () => {
    expect(urlDeLucodePermitida("http://127.0.0.1:4790/pdf/guia_remision_remitente/T001-1")).toBe(false);
    expect(urlDeLucodePermitida("http://127.0.0.1:4790/pdf/guia_remision_remitente/T001-1", "http://127.0.0.1:4790")).toBe(true);
  });
  it("el archivo se llama con el número de la guía", () => {
    expect(nombreDelPdfDeGuia({ serie: "T003", numero: 2 })).toBe("Guia-de-remision-T003-2.pdf");
  });
});

describe("dar de baja una guía (RS 255-2015, art. 8; 20261217224000)", () => {
  it("solo se da de baja una aceptada", () => {
    expect(puedeDarseDeBaja("aceptado")).toBe(true);
    for (const e of ["pendiente", "enviado", "rechazado", "anulado"] as const) expect(puedeDarseDeBaja(e)).toBe(false);
  });
  it("una dada de baja no se reenvía y se dice como tal", () => {
    expect(puedeReintentarGuia("anulado")).toBe(false);
    expect(textoEstadoGuia("anulado")).toBe("Dada de baja");
  });
  it("los dos motivos son los de SUNAT, con la clave que guarda la base", () => {
    expect(MOTIVOS_DE_BAJA.map((m) => m.clave)).toEqual(["no_se_inicio", "cambio_destinatario"]);
  });
});

describe("cómo viaja la caja: empresa, auto o moto, camioneta (20261217224000)", () => {
  const base = { fechaEntrega: "2026-12-17", hoy: "2026-12-17", pesoKg: 1, bultos: 1 };
  it("en auto o moto no se pide vehículo ni conductor", () => {
    expect(errorDeEmisionDeGuia({ ...base, modalidad: "02", autoOMoto: true })).toBeNull();
    expect(errorDeEmisionDeGuia({ ...base, modalidad: "02" })).toBe("Elige el vehículo en que va la caja");
    expect(errorDeEmisionDeGuia({ ...base, modalidad: "02", placa: "ABC123" })).toBe("Elige quién maneja");
  });
  it("con empresa de transporte, la marca del auto no la salva de elegir la empresa", () => {
    expect(errorDeEmisionDeGuia({ ...base, modalidad: "01", autoOMoto: true })).toBe("Elige la empresa que transporta la caja");
  });
  it("el transporte va y vuelve de la modalidad", () => {
    expect(["publico", "auto", "carga"].map((t) => modalidadDeTransporte(t as "publico"))).toEqual(["01", "02", "02"]);
    expect(transporteDeGuia({ modalidad: "02", autoOMoto: true })).toBe("auto");
    expect(transporteDeGuia({ modalidad: "02", autoOMoto: false })).toBe("carga");
    expect(transporteDeGuia({ modalidad: "01", autoOMoto: true })).toBe("publico");
  });
  it("la tarjeta de una empresa lleva el nombre más corto que trae el padrón", () => {
    expect(nombreCortoDeEmpresa("EMPRESA DE TRANSPORTES MARAVILLAS DEL NORTE S.A.C. - MARAVILLAS DEL NORTE S.A.C.")).toBe("MARAVILLAS DEL NORTE S.A.C.");
    expect(nombreCortoDeEmpresa("AREQUIPA EXPRESO MARVISUR EIRL")).toBe("AREQUIPA EXPRESO MARVISUR EIRL");
    expect(nombreCortoDeEmpresa("  ")).toBe("");
  });
});
