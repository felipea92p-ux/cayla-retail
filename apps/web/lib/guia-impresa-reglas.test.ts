import { describe, expect, it } from "vitest";
import { entradaDelPapel, esUrlHttpsDeSunat, horaDelXml, numeroImpreso, qrDeLaConstancia, qrDeLaGuia, tituloDeImpresionDeGuia } from "./guia-impresa-reglas";
import { armarBorrador } from "./guias-remision-borrador";
import type { GuiaRemision } from "./guias-remision-reglas";

// La constancia (CDR) de una guía aceptada, con la forma de SUNAT: el texto del QR va en DocumentReference/DocumentDescription.
const QR = "https://e-factura.sunat.gob.pe/v1/contribuyente/gre/comprobantes/descargaqr?hashqr=AbC123";
const CDR = `<?xml version="1.0" encoding="UTF-8"?>
<ar:ApplicationResponse xmlns:ar="urn:oasis:names:specification:ubl:schema:xsd:ApplicationResponse-2"
  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
  <cbc:ID>1734567890</cbc:ID>
  <cac:DocumentResponse>
    <cac:Response>
      <cbc:ReferenceID>T003-2</cbc:ReferenceID>
      <cbc:ResponseCode>0</cbc:ResponseCode>
      <cbc:Description>La Guia numero T003-2, ha sido aceptada</cbc:Description>
    </cac:Response>
    <cac:DocumentReference>
      <cbc:ID>T003-2</cbc:ID>
      <cbc:DocumentDescription>${QR}&amp;v=2</cbc:DocumentDescription>
    </cac:DocumentReference>
  </cac:DocumentResponse>
</ar:ApplicationResponse>`;

describe("qrDeLaConstancia", () => {
  it("lee el texto del QR que SUNAT entrega en la constancia, tal cual (con sus & de vuelta)", () => {
    expect(qrDeLaConstancia(CDR)).toBe(`${QR}&v=2`);
  });
  it("sin prefijos de espacio de nombres y en CDATA, también", () => {
    const sin = `<ApplicationResponse><DocumentResponse><DocumentReference><ID>T1</ID><DocumentDescription><![CDATA[${QR}]]></DocumentDescription></DocumentReference></DocumentResponse></ApplicationResponse>`;
    expect(qrDeLaConstancia(sin)).toBe(QR);
  });
  it("lo que no es una dirección https de SUNAT no es el QR", () => {
    const otro = (t: string) => CDR.replace(`${QR}&amp;v=2`, t);
    expect(qrDeLaConstancia(otro("http://e-factura.sunat.gob.pe/x"))).toBeNull();
    expect(qrDeLaConstancia(otro("https://sunat.gob.pe.otro.com/x"))).toBeNull();
    expect(qrDeLaConstancia(otro("La guia fue aceptada"))).toBeNull();
    expect(qrDeLaConstancia(otro("https://app.apisunat.pe/dispatch/pdf/a4/1/x"))).toBeNull();
  });
  it("una constancia sin QR (la de un comprobante, la de prueba de Lucode) o vacía: null", () => {
    expect(qrDeLaConstancia("<ApplicationResponse><Note>prueba</Note></ApplicationResponse>")).toBeNull();
    expect(qrDeLaConstancia(null)).toBeNull();
    expect(qrDeLaConstancia("")).toBeNull();
  });
});

describe("esUrlHttpsDeSunat", () => {
  it("solo https de sunat.gob.pe o un subdominio", () => {
    expect(esUrlHttpsDeSunat(QR)).toBe(true);
    expect(esUrlHttpsDeSunat("https://sunat.gob.pe/x")).toBe(true);
    expect(esUrlHttpsDeSunat("https://falsosunat.gob.pe/x")).toBe(false);
    expect(esUrlHttpsDeSunat("https://u:c@e-factura.sunat.gob.pe/x")).toBe(false);
    expect(esUrlHttpsDeSunat(null)).toBe(false);
  });
});

describe("qrDeLaGuia", () => {
  it("el de SUNAT manda; sin él, el enlace de Lucode como respaldo; sin ninguno, nada", () => {
    expect(qrDeLaGuia(QR, "https://app.apisunat.pe/dispatch/pdf/a4/1/x")).toEqual({ texto: QR, deSunat: true });
    expect(qrDeLaGuia(null, "https://app.apisunat.pe/dispatch/pdf/a4/1/x")).toEqual({ texto: "https://app.apisunat.pe/dispatch/pdf/a4/1/x", deSunat: false });
    expect(qrDeLaGuia("https://otro.com/x", null)).toBeNull();
    expect(qrDeLaGuia(null, null)).toBeNull();
  });
});

describe("horaDelXml y el número impreso", () => {
  it("la hora del XML firmado, sin segundos", () => {
    expect(horaDelXml("<DespatchAdvice><cbc:IssueTime>14:35:00</cbc:IssueTime></DespatchAdvice>")).toBe("14:35");
    expect(horaDelXml("<DespatchAdvice></DespatchAdvice>")).toBeNull();
    expect(horaDelXml(null)).toBeNull();
  });
  it("el correlativo con 8 cifras, y el PDF con el número", () => {
    expect(numeroImpreso({ serie: "T003", numero: 2 })).toBe("T003-00000002");
    expect(tituloDeImpresionDeGuia({ serie: "T003", numero: 2 })).toBe("Guia-de-remision-T003-2");
  });
});

describe("entradaDelPapel", () => {
  const GUIA = {
    id: "g",
    transferencia_id: null,
    ubicacion_origen_id: "u1",
    ubicacion_destino_id: "u2",
    serie: "T003",
    numero: 2,
    fecha_emision: "2026-12-17",
    modalidad_transporte: "02",
    fecha_entrega_transportista: null,
    fecha_inicio_traslado: "2026-12-17",
    transportista_ruc: null,
    transportista: null,
    vehiculo: { placa: "P1C358" },
    conductor: { tipo_documento: "1", numero_documento: "71232045", nombres: "Daniel Josue", apellidos: "Ruiz Fernandez", licencia: "D71232045" },
    vehiculo_m1_l: true,
    destinatario: { tipo_de_documento: "6", numero_de_documento: "20605964550", denominacion: "CAYLA S.A.C.", direccion: "x" },
    punto_partida: { sede: "Tienda AQP", ubigeo: "040101", direccion: "URB. CERCADO", codigo_establecimiento: "0002" },
    punto_llegada: { sede: "Tienda TRU", ubigeo: "130101", direccion: "URB. CHICAGO", codigo_establecimiento: "0001" },
    items: [{ codigo_interno: "ABR", descripcion: "Abrigos", unidad_de_medida: "NIU", cantidad: 1 }],
    peso_bruto_total: 0.3,
    numero_bultos: 1,
    observaciones: null,
    estado: "aceptado",
    entorno_transmision: "produccion",
    hash: "H",
    xml_url: null,
    cdr_url: null,
    pdf_url: null,
    motivo_rechazo: null,
    intentos_transmision: 1,
    ultimo_intento_en: null,
    ultimo_error: null,
    created_at: "2026-12-17T19:35:00Z",
  } satisfies GuiaRemision;

  it("el papel dice lo que la guía guardó al emitirse, con su hora, y en auto o moto sin placa ni conductor", () => {
    const b = armarBorrador(entradaDelPapel(GUIA, "14:35"));
    expect(b.numero).toBe("T003-00000002");
    expect(b.traslado.find((f) => f.rotulo === "Fecha de emisión")?.valor).toBe("17/12/2026 14:35");
    expect(b.emisor.find((f) => f.rotulo === "Remitente y destinatario")?.valor).toBe("CAYLA S.A.C., RUC 20605964550");
    expect(b.partida.find((f) => f.rotulo === "Sede")?.valor).toBe("Tienda AQP (anexo 0002)");
    expect(b.transporte.find((f) => f.rotulo === "Vehículo")?.valor).toBe("Auto o moto (categoría M1 o L)");
    expect(JSON.stringify(b)).not.toContain("P1C358");
    expect(b.bienes).toEqual([{ n: 1, codigo: "ABR", descripcion: "Abrigos", unidad: "Unidad", cantidad: 1 }]);
  });
});
