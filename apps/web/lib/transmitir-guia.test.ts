import { afterEach, describe, expect, it, vi } from "vitest";
import { consultarGuia, consultarGuiasEnTramite, emitirGuia, estadoDeGuiaSegunLucode, transmitirGuiaDelTraslado, type Cliente } from "./transmitir-guia";
import { fechaDeLima } from "./lucode";
import { sumarDiasAFecha, type GuiaRemision } from "./guias-remision-reglas";

// La guía de un traslado, de punta a punta con una base y un Lucode de mentira: qué se reserva, qué se transmite, qué se guarda y qué
// NO se vuelve a mandar. Lo que cuida: que una guía ya aceptada no salga otra vez a SUNAT, que una ya enviada se consulte y no se
// reenvíe, y que un fallo de red deje la guía pendiente con su motivo.

// Las fechas van relativas a hoy: una guía de otro día se trata distinto, y una fecha fija haría que las pruebas cambien con el calendario.
const HOY = fechaDeLima();
const AYER = sumarDiasAFecha(HOY, -1);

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
  numero: 5,
  fecha_emision: HOY,
  fecha_entrega_transportista: HOY,
  transportista_ruc: "20512528458",
  transportista: { ruc: "20512528458", denominacion: "MARVISUR S.A.C.", numero_registro_mtc: null, numero_autorizacion: null, codigo_entidad_autorizadora: null },
  destinatario: { tipo_de_documento: "6", numero_de_documento: "20123456789", denominacion: "CAYLA SAC", direccion: "Jr. Pizarro 100" },
  punto_partida: { sede: "Taller", ubigeo: "150132", direccion: "Av. Lurigancho 626", codigo_establecimiento: "0001" },
  punto_llegada: { sede: "Tienda Trujillo", ubigeo: "130101", direccion: "Jr. Pizarro 100", codigo_establecimiento: "0002" },
  items: [{ codigo_interno: "A", descripcion: "Blusa", unidad_de_medida: "NIU", cantidad: 3 }],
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
  created_at: new Date().toISOString(),
};

type Llamada = { fn: string; args: Record<string, unknown> };

/** Una base de mentira: guarda cada rpc que le llegan y responde lo que le digas. */
function baseDe(respuestas: Record<string, { data?: unknown; error?: { code?: string; hint?: string; message: string } | null }>) {
  const llamadas: Llamada[] = [];
  const cliente = {
    rpc: (fn: string, args: Record<string, unknown>) => {
      llamadas.push({ fn, args });
      // Leer por id o por traslado da lo mismo en estas pruebas: la guía es una sola.
      const r = respuestas[fn] ?? (fn === "fn_guia_remision" ? respuestas.fn_guia_del_traslado : undefined) ?? { data: null, error: null };
      return Promise.resolve({ data: r.data ?? null, error: r.error ?? null });
    },
  } as unknown as Cliente;
  return { cliente, llamadas };
}

const lucode = (cuerpo: unknown, status = 200) =>
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("estadoDeGuiaSegunLucode", () => {
  it("lo que Lucode recibió y SUNAT aún no contesta es «enviado»", () => {
    expect(estadoDeGuiaSegunLucode("PENDIENTE")).toBe("enviado");
    expect(estadoDeGuiaSegunLucode("ACEPTADO")).toBe("aceptado");
    expect(estadoDeGuiaSegunLucode("RECHAZADO")).toBe("rechazado");
  });
});

describe("transmitirGuiaDelTraslado", () => {
  it("una guía pendiente se transmite y se guarda con el ambiente de la llamada", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = lucode({ success: true, payload: { estado: "ACEPTADO", hash: "H", xml: "https://x/xml", cdr: "https://x/cdr" } });
    const sesion = baseDe({ fn_guia_del_traslado: { data: [GUIA] } });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: "aceptado", entorno: "sandbox", numero: "T001-5", xmlUrl: "https://x/xml" });
    expect(String(f.mock.calls[0][0]).endsWith("/api/v3/dispatches")).toBe(true);
    const guardado = servidor.llamadas.find((l) => l.fn === "actualizar_transmision_guia");
    expect(guardado?.args).toMatchObject({ p_guia_id: "g1", p_estado: "aceptado", p_entorno: "sandbox", p_hash: "H" });
  });

  it("una guía aceptada NO sale otra vez a SUNAT", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    const sesion = baseDe({ fn_guia_del_traslado: { data: [{ ...GUIA, estado: "aceptado", entorno_transmision: "produccion", pdf_url: "https://x/g.pdf" }] } });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(f).not.toHaveBeenCalled();
    expect(servidor.llamadas).toHaveLength(0);
    expect(r).toEqual({ status: 200, body: expect.objectContaining({ estado: "aceptado", yaAceptada: true, pdfUrl: "https://x/g.pdf" }) });
  });

  it("una guía ya enviada se CONSULTA en Lucode, no se reenvía", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = lucode({ success: true, payload: { estado: "ACEPTADO" } });
    const sesion = baseDe({ fn_guia_del_traslado: { data: [{ ...GUIA, estado: "enviado" }] } });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(String(f.mock.calls[0][0]).endsWith("/api/v3/status")).toBe(true);
    expect(JSON.parse(String((f.mock.calls[0][1] as RequestInit).body))).toEqual({ documento: "guia_remision_remitente", serie: "T001", numero: 5 });
    expect(r.body.estado).toBe("aceptado");
  });

  it("«fue emitido anteriormente» no es un rechazo: se pregunta qué tiene Lucode y se guarda eso", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, message: "ERROR: Documento T001-5 fue emitido anteriormente" }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, payload: { estado: "PENDIENTE" } }), { status: 200 }));
    const sesion = baseDe({ fn_guia_del_traslado: { data: [GUIA] } });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(f).toHaveBeenCalledTimes(2);
    expect(r.body.estado).toBe("enviado");
    expect(servidor.llamadas.some((l) => l.fn === "registrar_fallo_transmision_guia")).toBe(false);
  });

  it("si Lucode no responde, la guía sigue pendiente con su motivo anotado (no se pierde ni cambia de número)", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("timeout"));
    const sesion = baseDe({ fn_guia_del_traslado: { data: [GUIA] } });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(r.status).toBe(502);
    expect(r.body).toMatchObject({ motivo: "sin_respuesta" });
    expect(servidor.llamadas.map((l) => l.fn)).toEqual(["registrar_fallo_transmision_guia"]);
    expect(servidor.llamadas[0].args.p_error).toBe("Lucode no respondió a tiempo");
  });

  it("un rechazo de validación de Lucode no marca la guía como rechazada por SUNAT: queda pendiente con su motivo", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: false, message: "JSON no estructurado correctamente (Validación capa 01)" }, 400);
    const sesion = baseDe({ fn_guia_del_traslado: { data: [GUIA] } });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(r.status).toBe(502);
    expect(servidor.llamadas.map((l) => l.fn)).toEqual(["registrar_fallo_transmision_guia"]);
    expect(servidor.llamadas.some((l) => l.fn === "actualizar_transmision_guia")).toBe(false);
  });

  it("si SUNAT la rechaza, se guarda su motivo", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, message: "El ubigeo de llegada no existe", payload: { estado: "RECHAZADO" } });
    const sesion = baseDe({ fn_guia_del_traslado: { data: [GUIA] } });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(r.body).toMatchObject({ estado: "rechazado", motivoRechazo: "El ubigeo de llegada no existe" });
    expect(servidor.llamadas[0].args).toMatchObject({ p_estado: "rechazado", p_motivo_rechazo: "El ubigeo de llegada no existe" });
  });

  it("si Lucode la recibió y la base no pudo guardar, lo dice y no la da por perdida", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, payload: { estado: "ACEPTADO" } });
    const sesion = baseDe({ fn_guia_del_traslado: { data: [GUIA] } });
    const servidor = baseDe({ actualizar_transmision_guia: { error: { message: "base caída" } } });
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(r.status).toBe(500);
    expect(String(r.body.error)).toContain("Lucode la recibió");
  });

  it("sin guía, o sin permiso para verla, responde 404 y no llama a nadie", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    const r = await transmitirGuiaDelTraslado(baseDe({ fn_guia_del_traslado: { data: [] } }).cliente, baseDe({}).cliente, "t1");
    expect(r.status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("emitirGuia: la guía de un traslado", () => {
  // La fecha va relativa a hoy: la guía solo admite hoy o mañana.
  const PEDIDO = { transferenciaId: "t1", transportistaRuc: "20512528458", fechaEntrega: HOY, pesoKg: 4.5, bultos: 1 };
  const reservado = (sesion: { llamadas: Llamada[] }) => sesion.llamadas.find((l) => l.fn === "reservar_guia_remision");

  it("antes de gastar un número, frena lo que la base frenaría", async () => {
    const sesion = baseDe({});
    const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PEDIDO, pesoKg: 0 });
    expect(r).toEqual({ status: 400, body: { error: "Falta el peso de la caja en kilos" } });
    expect(sesion.llamadas).toHaveLength(0);
  });

  it("lo que la base dice de la sede se muestra tal cual, con su pista", async () => {
    const sesion = baseDe({
      reservar_guia_remision: { error: { code: "P0001", hint: "sede_sin_datos_de_guia", message: "A la sede Taller le faltan la dirección, el ubigeo o el código de establecimiento para la guía" } },
    });
    const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, PEDIDO);
    expect(r.status).toBe(400);
    expect(r.body).toEqual({ error: "A la sede Taller le faltan la dirección, el ubigeo o el código de establecimiento para la guía", pista: "sede_sin_datos_de_guia" });
  });

  it("la sede que recibe no puede: 403", async () => {
    const sesion = baseDe({ reservar_guia_remision: { error: { code: "42501", message: "Solo la sede que envía, o un líder, puede emitir la guía de este traslado" } } });
    const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, PEDIDO);
    expect(r.status).toBe(403);
  });

  it("reserva con lo que pidió la hoja y luego transmite", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, payload: { estado: "PENDIENTE" } });
    const sesion = baseDe({ reservar_guia_remision: { data: "g1" }, fn_guia_del_traslado: { data: [GUIA] } });
    const servidor = baseDe({});
    const r = await emitirGuia(sesion.cliente, servidor.cliente, { ...PEDIDO, observaciones: "Caja 1" });
    expect(reservado(sesion)).toEqual({
      fn: "reservar_guia_remision",
      args: {
        p_transferencia_id: "t1",
        p_guia_id: null,
        p_ubicacion_origen_id: null,
        p_ubicacion_destino_id: null,
        p_lineas: null,
        p_modalidad: "01",
        p_transportista_ruc: "20512528458",
        p_placa: null,
        p_conductor_documento: null,
        p_fecha: PEDIDO.fechaEntrega,
        p_peso_bruto: 4.5,
        p_bultos: 1,
        p_observaciones: "Caja 1",
        p_clave: null,
      },
    });
    expect(r.body.estado).toBe("enviado");
  });

  it("la fecha del año 2999 no sale a SUNAT ni gasta un número (chaos ENT-06)", async () => {
    const sesion = baseDe({});
    const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PEDIDO, fechaEntrega: "2999-12-31" });
    expect(r.status).toBe(400);
    expect(String(r.body.error)).toMatch(/hoy o mañana/);
    expect(sesion.llamadas).toHaveLength(0);
  });

  it("una nota con carácter nulo o invisibles se limpia ANTES de la base (chaos ENT-05, ENT-11)", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, payload: { estado: "PENDIENTE" } });
    const sesion = baseDe({ reservar_guia_remision: { data: "g1" }, fn_guia_del_traslado: { data: [GUIA] } });
    await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PEDIDO, observaciones: "hola\u0000 \u202Emundo\u202C\n  fin" });
    expect(reservado(sesion)?.args.p_observaciones).toBe("hola mundo fin");
  });

  it("una nota de 251 letras se dice con una frase, no con el texto de Postgres (chaos ENT-03)", async () => {
    const sesion = baseDe({});
    const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PEDIDO, observaciones: "x".repeat(251) });
    expect(r).toEqual({ status: 400, body: { error: "La nota no puede pasar de 250 letras" } });
    expect(sesion.llamadas).toHaveLength(0);
  });

  it("una nota solo de invisibles no es una nota: se guarda sin nota", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, payload: { estado: "PENDIENTE" } });
    const sesion = baseDe({ reservar_guia_remision: { data: "g1" }, fn_guia_del_traslado: { data: [GUIA] } });
    await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PEDIDO, observaciones: "\u200B\u202E  " });
    expect(reservado(sesion)?.args.p_observaciones).toBeNull();
  });

  describe("la guía ya había salido (chaos NAV-05: dos pestañas, dos pesos)", () => {
    const SALIDA = { ...GUIA, estado: "aceptado" as const, entorno_transmision: "sandbox" as const, fecha_entrega_transportista: PEDIDO.fechaEntrega, peso_bruto_total: 0.3, numero_bultos: 1, transportista_ruc: PEDIDO.transportistaRuc };

    it("con otros datos: responde la guía tal como salió y DICE con qué salió", async () => {
      const f = vi.spyOn(globalThis, "fetch");
      const sesion = baseDe({ reservar_guia_remision: { data: "g1" }, fn_guia_del_traslado: { data: [SALIDA] } });
      const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PEDIDO, pesoKg: 9, bultos: 3 });
      expect(f).not.toHaveBeenCalled();
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ estado: "aceptado", yaAceptada: true, salioCon: { pesoKg: 0.3, bultos: 1 } });
    });

    it("con los mismos datos (doble clic, reintento): sin aviso de diferencia", async () => {
      const sesion = baseDe({ reservar_guia_remision: { data: "g1" }, fn_guia_del_traslado: { data: [SALIDA] } });
      const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PEDIDO, pesoKg: 0.3, bultos: 1 });
      expect(r.status).toBe(200);
      expect(r.body).not.toHaveProperty("salioCon");
    });
  });
});

// Lucode solo acepta la fecha de emisión de HOY («El campo fecha de emisión debe ser la fecha de hoy», comprobado en su sandbox): una guía que
// quedó de otro día se fecha de hoy antes de reenviarla, y si un envío que se creyó perdido sí llegó, no se escribe encima.
describe("una guía de otro día que no llegó a SUNAT", () => {
  const VIEJA: GuiaRemision = { ...GUIA, fecha_emision: AYER, created_at: `${AYER}T15:00:00.000Z` };
  const NO_EXISTE = { success: false, message: "La guia_remision_remitente T001-5 no existe en nuestros registros" };
  const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });

  /** La primera lectura devuelve la guía vieja; las siguientes, ya fechada de hoy (lo que hace la base al reservarla otra vez). */
  function sesionQueRefecha(vieja: GuiaRemision) {
    const llamadas: Llamada[] = [];
    let lecturas = 0;
    const cliente = {
      rpc: (fn: string, args: Record<string, unknown>) => {
        llamadas.push({ fn, args });
        if (fn !== "fn_guia_del_traslado" && fn !== "fn_guia_remision") return Promise.resolve({ data: "g1", error: null });
        lecturas += 1;
        return Promise.resolve({ data: [lecturas === 1 ? vieja : { ...vieja, fecha_emision: HOY }], error: null });
      },
    } as unknown as Cliente;
    return { cliente, llamadas };
  }

  it("se fecha de hoy con los datos que ya tenía y recién ahí sale", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = lucode({ success: true, payload: { estado: "ACEPTADO" } });
    const sesion = sesionQueRefecha(VIEJA);
    const r = await transmitirGuiaDelTraslado(sesion.cliente, baseDe({}).cliente, "t1");
    expect(r.body.estado).toBe("aceptado");
    expect(sesion.llamadas.map((l) => l.fn)).toEqual(["fn_guia_del_traslado", "reservar_guia_remision", "fn_guia_remision"]);
    expect(sesion.llamadas[1].args).toEqual({
      p_guia_id: "g1",
      p_modalidad: "01",
      p_transportista_ruc: "20512528458",
      p_placa: null,
      p_conductor_documento: null,
      p_fecha: HOY,
      p_peso_bruto: 2,
      p_bultos: 1,
      p_observaciones: null,
    });
    expect(JSON.parse(String((f.mock.calls[0][1] as RequestInit).body)).fecha_de_emision).toBe(HOY);
  });

  it("rechazada: no se reenvía tal cual ni se fecha sola; se corrige y sale con el número siguiente (20261217201000)", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = lucode({ success: true, payload: { estado: "ACEPTADO" } });
    const sesion = sesionQueRefecha({ ...VIEJA, estado: "rechazado", intentos_transmision: 1 });
    const r = await transmitirGuiaDelTraslado(sesion.cliente, baseDe({}).cliente, "t1");
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("SUNAT rechazó la guía T001-5. Corrígela: sale con el número siguiente.");
    expect(f).not.toHaveBeenCalled();
    expect(sesion.llamadas.map((l) => l.fn)).toEqual(["fn_guia_del_traslado"]);
  });

  it("si el envío que se creyó perdido sí llegó, se guarda lo que diga SUNAT y no se vuelve a fechar ni a enviar", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = lucode({ success: true, payload: { estado: "ACEPTADO" } });
    const sesion = sesionQueRefecha({ ...VIEJA, intentos_transmision: 2 });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(r.body.estado).toBe("aceptado");
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0][0]).endsWith("/api/v3/status")).toBe(true);
    expect(sesion.llamadas.map((l) => l.fn)).toEqual(["fn_guia_del_traslado"]);
    expect(servidor.llamadas.map((l) => l.fn)).toEqual(["actualizar_transmision_guia"]);
  });

  it("si Lucode dice que no la tiene, se fecha de hoy y sale", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(respuesta(NO_EXISTE, 400))
      .mockResolvedValueOnce(respuesta({ success: true, payload: { estado: "PENDIENTE" } }));
    const sesion = sesionQueRefecha({ ...VIEJA, intentos_transmision: 1 });
    const r = await transmitirGuiaDelTraslado(sesion.cliente, baseDe({}).cliente, "t1");
    expect(r.body.estado).toBe("enviado");
    expect(String(f.mock.calls[1][0]).endsWith("/api/v3/dispatches")).toBe(true);
  });

  it("si no se puede saber si la tiene, no se toca: queda pendiente con su motivo", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("timeout"));
    const sesion = sesionQueRefecha({ ...VIEJA, intentos_transmision: 1 });
    const servidor = baseDe({});
    const r = await transmitirGuiaDelTraslado(sesion.cliente, servidor.cliente, "t1");
    expect(r.status).toBe(502);
    expect(sesion.llamadas.map((l) => l.fn)).toEqual(["fn_guia_del_traslado"]);
    expect(servidor.llamadas.map((l) => l.fn)).toEqual(["registrar_fallo_transmision_guia"]);
  });

  it("si la fecha de entrega ya pasó, no sale: pide corregirla", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    const sesion = sesionQueRefecha({ ...VIEJA, fecha_entrega_transportista: AYER });
    const r = await transmitirGuiaDelTraslado(sesion.cliente, baseDe({}).cliente, "t1");
    expect(r.status).toBe(409);
    expect(String(r.body.error)).toMatch(/ya pasó\. Toca «Corregir y reenviar»/);
    expect(f).not.toHaveBeenCalled();
    expect(sesion.llamadas.map((l) => l.fn)).toEqual(["fn_guia_del_traslado"]);
  });

  it("al corregirla, primero se guarda lo que Lucode ya tenga y se dice con qué salió", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, payload: { estado: "ACEPTADO" } });
    const llamadas: Llamada[] = [];
    let guardada = false;
    const cliente = {
      rpc: (fn: string, args: Record<string, unknown>) => {
        llamadas.push({ fn, args });
        if (fn === "actualizar_transmision_guia") guardada = true;
        if (fn !== "fn_guia_del_traslado" && fn !== "fn_guia_remision") return Promise.resolve({ data: "g1", error: null });
        const guia = { ...VIEJA, intentos_transmision: 1, ...(guardada ? { estado: "aceptado", entorno_transmision: "sandbox" } : {}) };
        return Promise.resolve({ data: [guia], error: null });
      },
    } as unknown as Cliente;
    const r = await emitirGuia(cliente, cliente, { transferenciaId: "t1", transportistaRuc: "20512528458", fechaEntrega: HOY, pesoKg: 9, bultos: 3 });
    expect(llamadas.map((l) => l.fn).indexOf("actualizar_transmision_guia")).toBeLessThan(llamadas.map((l) => l.fn).indexOf("reservar_guia_remision"));
    expect(r.body).toMatchObject({ estado: "aceptado", salioCon: { pesoKg: 2, bultos: 1 } });
  });
});

describe("la guía en vehículo propio y la guía sin traslado (ADR-0748)", () => {
  const PRIVADA = { transferenciaId: "t1", modalidad: "02" as const, placa: "abc-123", conductorDocumento: "47101979", fechaEntrega: HOY, pesoKg: 1, bultos: 1 };

  it("privado: sin vehículo o sin conductor no llama a la base", async () => {
    const sesion = baseDe({});
    expect((await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PRIVADA, placa: "" })).body).toEqual({ error: "Elige el vehículo en que va la caja" });
    expect((await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PRIVADA, conductorDocumento: " " })).body).toEqual({ error: "Elige quién maneja" });
    expect(sesion.llamadas).toHaveLength(0);
  });

  it("privado: reserva con la placa y el conductor, sin transportista", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, payload: { estado: "PENDIENTE" } });
    const sesion = baseDe({ reservar_guia_remision: { data: "g1" }, fn_guia_del_traslado: { data: [GUIA] } });
    await emitirGuia(sesion.cliente, baseDe({}).cliente, { ...PRIVADA, transportistaRuc: "20512528458" });
    expect(sesion.llamadas.find((l) => l.fn === "reservar_guia_remision")?.args).toMatchObject({
      p_modalidad: "02",
      p_transportista_ruc: null,
      p_placa: "abc-123",
      p_conductor_documento: "47101979",
    });
  });

  it("sin traslado: reserva entre dos sedes con sus categorías y responde el id de la guía", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    lucode({ success: true, payload: { estado: "ACEPTADO" } });
    const sesion = baseDe({ reservar_guia_remision: { data: "g9" }, fn_guia_remision: { data: [{ ...GUIA, id: "g9", transferencia_id: null }] } });
    const r = await emitirGuia(sesion.cliente, baseDe({}).cliente, {
      origenId: "u1",
      destinoId: "u2",
      lineas: [{ categoriaId: "c1", cantidad: 12 }],
      transportistaRuc: "20512528458",
      fechaEntrega: HOY,
      pesoKg: 3.6,
      bultos: 1,
    });
    expect(sesion.llamadas.find((l) => l.fn === "reservar_guia_remision")?.args).toMatchObject({
      p_transferencia_id: null,
      p_ubicacion_origen_id: "u1",
      p_ubicacion_destino_id: "u2",
      p_lineas: [{ categoria_id: "c1", cantidad: 12 }],
    });
    expect(r.body).toMatchObject({ guiaId: "g9", estado: "aceptado" });
  });
});

// Saber qué contestó SUNAT sin enviar nada (ADR-0748, act. 2026-12-17): T003-1 quedó «Enviada» en el ERP estando rechazada en Lucode.
describe("consultarGuia: la pantalla pregunta cómo va", () => {
  it("una enviada se pregunta a Lucode y se guarda lo que contestó SUNAT, con su motivo", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = lucode({ success: false, message: "El documento fue rechazado por SUNAT, compruebe sus datos.", payload: { estado: "RECHAZADO" } });
    const sesion = baseDe({ fn_guia_remision: { data: [{ ...GUIA, estado: "enviado" }] } });
    const servidor = baseDe({});
    const r = await consultarGuia(sesion.cliente, servidor.cliente, "g1");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ estado: "rechazado", motivoRechazo: "El documento fue rechazado por SUNAT, compruebe sus datos." });
    expect(f).toHaveBeenCalledTimes(1);
    expect(String(f.mock.calls[0][0]).endsWith("/api/v3/status")).toBe(true);
    expect(servidor.llamadas.map((l) => l.fn)).toEqual(["actualizar_transmision_guia"]);
  });

  it("una que no está enviada no se pregunta ni se envía: vuelve tal cual", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    for (const estado of ["pendiente", "aceptado", "rechazado"] as const) {
      const servidor = baseDe({});
      const r = await consultarGuia(baseDe({ fn_guia_remision: { data: [{ ...GUIA, estado }] } }).cliente, servidor.cliente, "g1");
      expect(r).toMatchObject({ status: 200, body: { estado } });
      expect(servidor.llamadas).toHaveLength(0);
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("si Lucode no contesta, la guía no cambia (no es un intento de envío)", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("timeout"));
    const servidor = baseDe({});
    const r = await consultarGuia(baseDe({ fn_guia_remision: { data: [{ ...GUIA, estado: "enviado" }] } }).cliente, servidor.cliente, "g1");
    expect(r.status).toBe(502);
    expect(servidor.llamadas).toHaveLength(0);
  });

  it("sin guía, o sin permiso para verla, 404 y no llama a nadie", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    const r = await consultarGuia(baseDe({}).cliente, baseDe({}).cliente, "g1");
    expect(r.status).toBe(404);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("consultarGuiasEnTramite: el barrido de cada 5 minutos", () => {
  /** La llave de servicio de mentira: lee de la tabla lo que le digas y guarda cada rpc. */
  function servidorCon(guias: { id: string; serie: string; numero: number }[] | null, error: { message: string } | null = null) {
    const base = baseDe({});
    const filtros: unknown[][] = [];
    const cadena = {
      select: (...a: unknown[]) => (filtros.push(["select", ...a]), cadena),
      eq: (...a: unknown[]) => (filtros.push(["eq", ...a]), cadena),
      gte: (...a: unknown[]) => (filtros.push(["gte", ...a]), cadena),
      order: (...a: unknown[]) => (filtros.push(["order", ...a]), cadena),
      limit: (...a: unknown[]) => (filtros.push(["limit", ...a]), Promise.resolve({ data: guias, error })),
    };
    const cliente = Object.assign(base.cliente as object, { from: (t: string) => (filtros.push(["from", t]), cadena) }) as unknown as Cliente;
    return { cliente, llamadas: base.llamadas, filtros };
  }

  it("pregunta solo por las enviadas de los dos últimos días, las más olvidadas primero, y guarda lo que contestó SUNAT", async () => {
    vi.stubEnv("LUCODE_TOKEN", "t");
    const f = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, payload: { estado: "RECHAZADO" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ success: true, payload: { estado: "PENDIENTE" } }), { status: 200 }));
    const s = servidorCon([
      { id: "g1", serie: "T003", numero: 1 },
      { id: "g2", serie: "T003", numero: 2 },
    ]);
    const r = await consultarGuiasEnTramite(s.cliente);
    expect(r).toEqual({ consultadas: 2, actualizadas: 1 });
    expect(f).toHaveBeenCalledTimes(2);
    expect(f.mock.calls.every((c) => String(c[0]).endsWith("/api/v3/status"))).toBe(true);
    expect(s.llamadas.map((l) => [l.fn, l.args.p_estado])).toEqual([
      ["actualizar_transmision_guia", "rechazado"],
      ["actualizar_transmision_guia", "enviado"],
    ]);
    expect(s.filtros).toContainEqual(["eq", "estado", "enviado"]);
    expect(s.filtros).toContainEqual(["order", "ultimo_intento_en", { ascending: true, nullsFirst: true }]);
    expect(s.filtros).toContainEqual(["limit", 3]);
    const desde = Date.parse(String(s.filtros.find((x) => x[0] === "gte")?.[2]));
    expect(Math.round((Date.now() - desde) / 86_400_000)).toBe(2);
  });

  it("pasado su tiempo no empieza otra, y si no puede leer la tabla no llama a Lucode", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    expect(await consultarGuiasEnTramite(servidorCon([{ id: "g1", serie: "T003", numero: 1 }]).cliente, { hasta: Date.now() - 1 })).toEqual({ consultadas: 0, actualizadas: 0 });
    const r = await consultarGuiasEnTramite(servidorCon(null, { message: "caída" }).cliente);
    expect(r).toMatchObject({ consultadas: 0, actualizadas: 0, error: "caída" });
    expect(f).not.toHaveBeenCalled();
  });
});
