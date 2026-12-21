import { describe, expect, it, vi } from "vitest";
import { consultarGuiaLucode, emitirDocumentoLucode, emitirGuiaLucode, fechaDeLima, interpretarEstadoAnulacion, payloadGuiaDe, type DatosComprobante, type DatosGuia } from "./lucode";

// El vocabulario de anulación de Lucode NO es el de emisión. Estos casos
// existen porque `traducirEstado` (el de emisión) manda a PENDIENTE todo lo
// que no reconoce: si se reusara acá, un "ANULADO" real se leería como
// "sigue en trámite" para siempre y el comprobante nunca cerraría.
describe("interpretarEstadoAnulacion", () => {
  it("ANULADO es la única confirmación", () => {
    expect(interpretarEstadoAnulacion("ANULADO")).toBe("confirmada");
  });

  it("ANULANDO es trámite en curso — visto en producción el 2026-09-09", () => {
    expect(interpretarEstadoAnulacion("ANULANDO")).toBe("en_tramite");
  });

  it("no confunde el ACEPTADO de la emisión con una baja", () => {
    expect(interpretarEstadoAnulacion("ACEPTADO")).toBe("no_anulado");
    expect(interpretarEstadoAnulacion("PENDIENTE")).toBe("no_anulado");
    expect(interpretarEstadoAnulacion("RECHAZADO")).toBe("no_anulado");
  });

  // Ante lo desconocido se responde "todavía no": una consulta de más cuesta
  // un clic, dar por anulado lo que no lo está deja un documento vivo ante
  // SUNAT marcado como dado de baja.
  it("cualquier cosa desconocida, vacía o nula NO cuenta como anulada", () => {
    expect(interpretarEstadoAnulacion("VOIDED")).toBe("no_anulado");
    expect(interpretarEstadoAnulacion("")).toBe("no_anulado");
    expect(interpretarEstadoAnulacion(null)).toBe("no_anulado");
    expect(interpretarEstadoAnulacion(undefined)).toBe("no_anulado");
  });

  it("tolera espacios y minúsculas, que es como llega la vida real", () => {
    expect(interpretarEstadoAnulacion("  anulado  ")).toBe("confirmada");
    expect(interpretarEstadoAnulacion("Anulando")).toBe("en_tramite");
  });
});

// Cada nota manda SUS campos (PL-117, sandbox real 2026-09-23): con los de crédito, una nota de débito vuelve
// `Undefined array key "nota_debito_codigo_tipo"`. Se mira el cuerpo que sale, sin red.
describe("emitirDocumentoLucode: campos de cada nota", () => {
  async function cuerpoDe(tipo: "nota_credito" | "nota_debito", motivoCodigo: string) {
    let cuerpo: Record<string, unknown> = {};
    vi.stubEnv("LUCODE_TOKEN", "t");
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      cuerpo = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ payload: { estado: "ACEPTADO" } }), { status: 200 });
    });
    await emitirDocumentoLucode({
      tipo, serie: "BX01", numero: 1, moneda: "PEN", clienteTipoDoc: "sin_documento", clienteNumDoc: null, clienteNombre: null,
      total: 11.8, items: [{ descripcion: "x", cantidad: 1, precio_unitario: 10 }],
      original: { tipo: "boleta", serie: "B001", numero: 1 }, motivoCodigo,
    });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    return cuerpo;
  }

  it("la nota de crédito manda nota_credito_* (lo probado el 2026-09-21)", async () => {
    const c = await cuerpoDe("nota_credito", "06");
    expect(c).toMatchObject({ documento: "nota_credito", nota_credito_codigo_tipo: "06", nota_credito_motivo: "Devolución total" });
    expect(c).not.toHaveProperty("nota_debito_codigo_tipo");
  });
  it("la nota de débito manda nota_debito_* (aceptada por SUNAT en el sandbox: BD01-1)", async () => {
    const c = await cuerpoDe("nota_debito", "02");
    expect(c).toMatchObject({ documento: "nota_debito", nota_debito_codigo_tipo: "02", nota_debito_motivo: "Aumento en el valor" });
    expect(c).not.toHaveProperty("nota_credito_codigo_tipo");
  });
});

// El documento de quien compra (ADR-0288 D-3, tanda 1e): catálogo 06 de SUNAT en `cliente_tipo_de_documento`. Se mira el
// cuerpo que sale, con `fetch` reemplazado: NINGUNA llamada real a Lucode ni a SUNAT. Que Lucode acepte «4» y «7» lo confirma
// la boleta de prueba real del ADR, no esta prueba.
describe("emitirDocumentoLucode: tipo de documento de quien compra (catálogo 06)", () => {
  async function boletaA(clienteTipoDoc: DatosComprobante["clienteTipoDoc"], clienteNumDoc: string | null) {
    let cuerpo: Record<string, unknown> = {};
    let llamadas = 0;
    vi.stubEnv("LUCODE_TOKEN", "t");
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      llamadas++;
      cuerpo = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ payload: { estado: "ACEPTADO" } }), { status: 200 });
    });
    await emitirDocumentoLucode({
      tipo: "boleta", serie: "B001", numero: 7, moneda: "PEN", clienteTipoDoc, clienteNumDoc, clienteNombre: "Clienta Prueba",
      total: 11.8, items: [{ descripcion: "x", cantidad: 1, precio_unitario: 10 }],
    });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    expect(llamadas).toBe(1);
    return { tipo: cuerpo.cliente_tipo_de_documento, numero: cuerpo.cliente_numero_de_documento };
  }

  it("carné de extranjería → «4», con su número", async () => {
    expect(await boletaA("carne_extranjeria", "001234567")).toEqual({ tipo: "4", numero: "001234567" });
  });
  it("pasaporte → «7», con su número", async () => {
    expect(await boletaA("pasaporte", "AB123456")).toEqual({ tipo: "7", numero: "AB123456" });
  });
  it("DNI y RUC siguen como antes: «1» y «6»", async () => {
    expect(await boletaA("dni", "71234482")).toEqual({ tipo: "1", numero: "71234482" });
    expect(await boletaA("ruc", "20100070970")).toEqual({ tipo: "6", numero: "20100070970" });
  });
  it("sin documento, o un tipo sin número, sigue saliendo «1» con el comodín 99999999", async () => {
    expect(await boletaA("sin_documento", null)).toEqual({ tipo: "1", numero: "99999999" });
    expect(await boletaA("pasaporte", null)).toEqual({ tipo: "1", numero: "99999999" });
  });
});

// La fecha de emisión (2026-10-02): salía de `new Date().toISOString()`, que es UTC. Una boleta cobrada desde las 19:00 de
// Lima iba con la fecha de mañana y Lucode la rechazaba; la que se reenviaba al día siguiente salía con la fecha del reenvío.
describe("fechaDeLima y fecha_de_emision", () => {
  it("a las 21:30 de Lima del 1-oct (02:30 UTC del 2-oct) sigue siendo 1-oct", () => {
    expect(fechaDeLima(new Date("2026-10-02T02:30:00Z"))).toBe("2026-10-01");
  });
  it("a las 00:10 de Lima ya es el día nuevo", () => {
    expect(fechaDeLima(new Date("2026-10-02T05:10:00Z"))).toBe("2026-10-02");
  });

  async function fechaQueSale(fechaEmision?: string) {
    let cuerpo: Record<string, unknown> = {};
    vi.stubEnv("LUCODE_TOKEN", "t");
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      cuerpo = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ payload: { estado: "ACEPTADO" } }), { status: 200 });
    });
    await emitirDocumentoLucode({
      tipo: "boleta", serie: "B004", numero: 4, moneda: "PEN", clienteTipoDoc: "sin_documento", clienteNumDoc: null, clienteNombre: null,
      total: 11.8, items: [{ descripcion: "x", cantidad: 1, precio_unitario: 10 }], fechaEmision,
    });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    return cuerpo.fecha_de_emision;
  }
  it("un reenvío lleva el día de la venta, no el de hoy", async () => {
    expect(await fechaQueSale("2026-09-30")).toBe("2026-09-30");
  });
  it("sin día explícito sale el de hoy en Lima", async () => {
    expect(await fechaQueSale()).toBe(fechaDeLima());
  });
});

// La guía de remisión remitente (ADR-0745). Todo esto sale de la documentación pública de Lucode, que ya se equivocó antes: lo que de
// verdad acepta lo dice la primera guía de prueba en el sandbox. Aquí se fija lo que CAYLA manda, para que un cambio no pase callado.
describe("guía de remisión: lo que se manda a /api/v3/dispatches", () => {
  const GUIA: DatosGuia = {
    serie: "T001",
    numero: 7,
    fechaEmision: "2026-12-15",
    horaEmision: "17:22",
    fechaEntregaATransportista: "2026-12-16",
    destinatario: { tipoDeDocumento: "6", numeroDeDocumento: "20123456789", denominacion: "CAYLA SAC", direccion: "Jr. Pizarro 100, Trujillo" },
    puntoDePartida: { ubigeo: "150132", direccion: "Av. Lurigancho 626", codigoEstablecimiento: "0001" },
    puntoDeLlegada: { ubigeo: "130101", direccion: "Jr. Pizarro 100, Trujillo", codigoEstablecimiento: "0002" },
    pesoBrutoTotal: 4.5,
    numeroDeBultos: 2,
    transportista: { ruc: "20512528458", denominacion: "MARVISUR S.A.C." },
    items: [{ codigoInterno: "BLU-0042-AZM-M", descripcion: "Blusa Aurora Azul talla M", unidadDeMedida: "NIU", cantidad: 3 }],
  };

  it("es una guía remitente, motivo 04 (misma empresa) y transporte público (01)", () => {
    const p = payloadGuiaDe(GUIA);
    expect(p.documento).toBe("guia_remision_remitente");
    expect(p.motivo_de_traslado).toBe("04");
    expect(p.modalidad_de_transporte).toBe("01");
    expect(p.fecha_entrega_a_transportista).toBe("2026-12-16");
    expect(p.serie).toBe("T001");
    expect(p.numero).toBe(7);
  });
  it("partida y llegada llevan ubigeo, dirección y código de establecimiento", () => {
    const p = payloadGuiaDe(GUIA) as { punto_de_partida: unknown; punto_de_llegada: unknown };
    expect(p.punto_de_partida).toEqual({ ubigeo: "150132", direccion: "Av. Lurigancho 626", codigo_establecimiento: "0001" });
    expect(p.punto_de_llegada).toEqual({ ubigeo: "130101", direccion: "Jr. Pizarro 100, Trujillo", codigo_establecimiento: "0002" });
  });
  it("el peso va en kilos con tres decimales, la hora con segundos y las prendas con su unidad", () => {
    const p = payloadGuiaDe(GUIA) as { peso_bruto_total: string; peso_bruto_unidad_de_medida: string; hora_de_emision: string; items: unknown[] };
    expect(p.peso_bruto_total).toBe("4.500");
    expect(p.peso_bruto_unidad_de_medida).toBe("KGM");
    expect(p.hora_de_emision).toBe("17:22:00");
    expect(p.items).toEqual([{ codigo_interno: "BLU-0042-AZM-M", descripcion: "Blusa Aurora Azul talla M", unidad_de_medida: "NIU", cantidad: 3 }]);
  });
  it("el transportista solo manda los datos de registro que se tienen", () => {
    const sin = payloadGuiaDe(GUIA) as { transportista: Record<string, unknown> };
    expect(sin.transportista).toEqual({ ruc: "20512528458", denominacion: "MARVISUR S.A.C." });
    const con = payloadGuiaDe({ ...GUIA, transportista: { ...GUIA.transportista!, numeroRegistroMtc: "MTC-1", numeroAutorizacion: "A-2", codigoEntidadAutorizadora: "E-3" } }) as {
      transportista: Record<string, unknown>;
    };
    expect(con.transportista).toEqual({ ruc: "20512528458", denominacion: "MARVISUR S.A.C.", numero_registro_MTC: "MTC-1", numero_autorizacion: "A-2", codigo_entidad_autorizadora: "E-3" });
  });
  it("las observaciones viajan solo si hay", () => {
    expect("observaciones" in payloadGuiaDe(GUIA)).toBe(false);
    expect(payloadGuiaDe({ ...GUIA, observaciones: "  Caja 1  " }).observaciones).toBe("Caja 1");
  });
});

describe("guía de remisión: cómo se lee lo que responde Lucode", () => {
  const SIN_TOKEN = () => {
    vi.stubEnv("LUCODE_TOKEN", "token-de-prueba");
  };
  const responder = (cuerpo: unknown, status = 200) =>
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } }));
  const GUIA_MINIMA = {
    serie: "T001",
    numero: 1,
    fechaEmision: "2026-12-15",
    horaEmision: "10:00",
    fechaEntregaATransportista: "2026-12-15",
    destinatario: { tipoDeDocumento: "6", numeroDeDocumento: "20123456789", denominacion: "CAYLA SAC", direccion: "x" },
    puntoDePartida: { ubigeo: "150132", direccion: "x", codigoEstablecimiento: "0001" },
    puntoDeLlegada: { ubigeo: "130101", direccion: "y", codigoEstablecimiento: "0002" },
    pesoBrutoTotal: 1,
    numeroDeBultos: 1,
    transportista: { ruc: "20512528458", denominacion: "MARVISUR S.A.C." },
    items: [{ codigoInterno: "A", descripcion: "A", unidadDeMedida: "NIU", cantidad: 1 }],
  } satisfies DatosGuia;

  it("«generado correctamente» sin estado queda PENDIENTE: no se da por aceptada una guía que no lo dice", async () => {
    SIN_TOKEN();
    responder({ success: true, message: "Guía de Remision T001-1 generado correctamente", payload: { hash: "H", xml: "https://x/xml", cdr: "https://x/cdr" } });
    const r = await emitirGuiaLucode(GUIA_MINIMA);
    expect(r).toMatchObject({ ok: true, estado: "PENDIENTE", hash: "H", xmlUrl: "https://x/xml", cdrUrl: "https://x/cdr", pdfUrl: null });
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  it("si Lucode dice ACEPTADO, se guarda aceptado; el PDF puede venir como un solo enlace", async () => {
    SIN_TOKEN();
    responder({ success: true, payload: { estado: "ACEPTADO", pdf: "https://x/guia.pdf" } });
    const r = await consultarGuiaLucode("T001", 1);
    expect(r).toMatchObject({ ok: true, estado: "ACEPTADO", pdfUrl: "https://x/guia.pdf" });
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  it("el PDF como objeto (a4/ticket) se lee igual que en un comprobante", async () => {
    SIN_TOKEN();
    responder({ success: true, payload: { estado: "ACEPTADO", pdf: { a4: "https://x/a4.pdf", ticket: "https://x/t.pdf" } } });
    const r = await consultarGuiaLucode("T001", 1);
    expect(r).toMatchObject({ ok: true, pdfUrl: "https://x/a4.pdf" });
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  it("un rechazo de Lucode trae su mensaje y no se lanza", async () => {
    SIN_TOKEN();
    responder({ success: false, message: "JSON no estructurado correctamente (Validación capa 01)" }, 400);
    const r = await emitirGuiaLucode(GUIA_MINIMA);
    expect(r).toEqual({ ok: false, motivo: "rechazado_por_lucode", detalle: "JSON no estructurado correctamente (Validación capa 01)" });
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  it("sin token no se llama a nadie", async () => {
    vi.stubEnv("LUCODE_TOKEN", "");
    const llamada = vi.spyOn(globalThis, "fetch");
    const r = await emitirGuiaLucode(GUIA_MINIMA);
    expect(r).toMatchObject({ ok: false, motivo: "sin_credenciales" });
    expect(llamada).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
  it("va a /api/v3/dispatches con el token de Bearer", async () => {
    SIN_TOKEN();
    const llamada = responder({ success: true, payload: {} });
    await emitirGuiaLucode(GUIA_MINIMA);
    const [url, init] = llamada.mock.calls[0] as [string, RequestInit];
    expect(url.endsWith("/api/v3/dispatches")).toBe(true);
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer token-de-prueba");
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });
});

describe("payloadGuiaDe en vehículo propio (ADR-0748)", () => {
  const PRIVADA: DatosGuia = {
    serie: "T001",
    numero: 9,
    fechaEmision: "2026-12-16",
    horaEmision: "10:00",
    modalidad: "02",
    fechaInicioTraslado: "2026-12-16",
    destinatario: { tipoDeDocumento: "6", numeroDeDocumento: "20123456789", denominacion: "CAYLA SAC", direccion: "Av. X" },
    puntoDePartida: { ubigeo: "150115", direccion: "Jr. A", codigoEstablecimiento: "0003" },
    puntoDeLlegada: { ubigeo: "150122", direccion: "Av. B", codigoEstablecimiento: "0004" },
    pesoBrutoTotal: 2,
    numeroDeBultos: 1,
    vehiculo: { placa: "ABC123" },
    conductor: { tipoDeDocumento: "1", numeroDeDocumento: "47101979", nombres: "JUAN", apellidos: "GONZALES", licencia: "Q43101919" },
    vehiculoM1L: false,
    items: [{ codigoInterno: "CMS", descripcion: "Camisas y Blusas", unidadDeMedida: "NIU", cantidad: 12 }],
  };

  it("en un vehículo de carga: modalidad 02 con fecha de inicio, placa y conductor, sin transportista", () => {
    const p = payloadGuiaDe(PRIVADA);
    expect(p.modalidad_de_transporte).toBe("02");
    expect(p.fecha_inicio_de_traslado).toBe("2026-12-16");
    expect(p.indicador_vehiculo_m1_l).toBe(false);
    expect(p).not.toHaveProperty("transportista");
    expect(p).not.toHaveProperty("fecha_entrega_a_transportista");
    expect(p.vehiculos).toEqual([{ vehiculo: "principal", numero_de_placa: "ABC123" }]);
    expect(p.conductores).toEqual([
      { conductor: "principal", tipo_de_documento: "1", numero_de_documento: "47101979", nombres: "JUAN", apellidos: "GONZALES", numero_licencia_conducir: "Q43101919" },
    ]);
  });

  // T003-1, la primera guía privada de producción (2026-12-17): marca de auto o moto MÁS placa y conductor, y SUNAT la rechazó. Con la
  // marca, SUNAT no admite el vehículo principal (error 3354) ni el conductor principal (3455); el sandbox de Lucode lo aceptaba.
  it("en un auto o una moto (M1 o L): la marca, sin placa ni conductor aunque el ERP los tenga", () => {
    const p = payloadGuiaDe({ ...PRIVADA, vehiculoM1L: true });
    expect(p.indicador_vehiculo_m1_l).toBe(true);
    expect(p.fecha_inicio_de_traslado).toBe("2026-12-16");
    expect(p).not.toHaveProperty("vehiculos");
    expect(p).not.toHaveProperty("conductores");
  });
});
