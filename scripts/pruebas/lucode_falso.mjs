#!/usr/bin/env node
/**
 * Un Lucode FALSO en esta máquina, para probar de punta a punta lo que pasa cuando Lucode ya tiene un número (ADR-0378):
 * el ERP local en el navegador, la base local y este servidor en lugar de app.apisunat.pe. Nunca toca SUNAT ni Lucode.
 *
 * QUÉ IMITA (las formas vistas en producción el 2026-10-12, y `docs.apisunat.pe/consultar-estado`):
 *   · POST /api/v3/documents  → si el número ya existe: 400 «ERROR: La boleta B001-4 fue emitido anteriormente.»;
 *                               si no, lo guarda y responde ACEPTADO con sus direcciones (xml, cdr, pdf).
 *   · POST /api/v3/status     → el estado y la dirección del XML; 400 «no está registrado» si no lo tiene.
 *   · POST /api/v3/dispatches → una guía de remisión (ADR-0745): valida lo mínimo que Lucode exige (motivo, modalidad, partida y llegada con su
 *                               código de establecimiento, transportista o fecha de inicio, prendas) y responde «generado» SIN estado, como la
 *                               documentación; la primera consulta a /status la da por ACEPTADA (SUNAT contestó), o por RECHAZADA si la guía
 *                               privada no cumple lo de SUNAT con el auto o la moto (ADR-0748). «ya emitido» igual que un comprobante, también
 *                               para un número rechazado.
 *   · GET  /xml/<doc>/<S-N>   → el XML UBL 2.1 con la forma del que firma Lucode (firma, emisor, cliente, totales, líneas).
 *   · GET  /cdr/<doc>/<S-N>   → una constancia de recepción mínima (la de una guía aceptada, con el texto de su QR como el de SUNAT),
 *                               y GET /pdf/<doc>/<S-N> → un PDF de una página que dice que es de prueba
 *                               (sin ellos, «Ver el PDF» y «Constancia de SUNAT» daban 404 en una prueba de uso: lo notó la prueba ciega de /formidable).
 * Y dos puertas de la prueba:
 *   · POST /__sembrar  [{ documento, serie, numero, fecha_de_emision, total, cliente_tipo_de_documento,
 *                         cliente_numero_de_documento, lineas, estado }]  → documentos que «ya tenía» (el primer envío
 *                         que el ERP dio por perdido). `estado`: ACEPTADO | PENDIENTE | RECHAZADO.
 *   · GET  /__registro → cada llamada recibida, para contar envíos (un «ya emitido» no debe reenviarse).
 *
 * CÓMO SE USA (ver ADR-0378, «Cómo se verificó»):
 *   node scripts/pruebas/lucode_falso.mjs --puerto 4790
 *   y en `apps/web/.env.local` (solo mientras dura la prueba): LUCODE_TOKEN=falso y LUCODE_URL_LOCAL=http://127.0.0.1:4790.
 *   `lib/lucode.ts` solo acepta esa dirección con `next dev` y hacia localhost: un build de producción la ignora.
 */

import { createServer } from "node:http";

const puerto = Number(process.argv[process.argv.indexOf("--puerto") + 1]) || 4790;
// `--sunat-tarda <segundos>`: cuánto demora SUNAT en contestar una GUÍA desde que Lucode la recibe. El de verdad tarda minutos (T002-2,
// 2026-12-17: más de 45 s y hasta 5 min 22 s); sin el argumento contesta a la primera pregunta, para las pruebas que no miran la espera.
const sunatTardaMs = process.argv.includes("--sunat-tarda") ? Number(process.argv[process.argv.indexOf("--sunat-tarda") + 1]) * 1000 || 0 : 0;
const base = `http://127.0.0.1:${puerto}`;

/** clave `boleta:B001-4` → { datos como los manda el ERP, estado } */
const documentos = new Map();
const registro = [];
const clave = (documento, serie, numero) => `${documento}:${String(serie).toUpperCase()}-${Number(numero)}`;

function direcciones(documento, serie, numero) {
  const id = `${String(serie).toUpperCase()}-${Number(numero)}`;
  return { xml: `${base}/xml/${documento}/${id}`, cdr: `${base}/cdr/${documento}/${id}`, pdf: { a4: `${base}/pdf/${documento}/${id}` } };
}

/** Un PDF válido de una página con una línea de texto: lo justo para que un navegador lo abra. */
function pdfMinimo(texto) {
  const limpio = String(texto).replace(/[()\\]/g, " ");
  const flujo = `BT /F1 12 Tf 56 760 Td (${limpio}) Tj ET`;
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let salida = "%PDF-1.4\n";
  const desfases = [];
  objetos.forEach((o, i) => {
    desfases.push(salida.length);
    salida += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const inicioXref = salida.length;
  salida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${desfases.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  salida += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`;
  return Buffer.from(salida, "latin1");
}

function xmlDe(d) {
  const raiz = d.documento === "nota_credito" ? "CreditNote" : d.documento === "nota_debito" ? "DebitNote" : "Invoice";
  const linea = raiz === "Invoice" ? "InvoiceLine" : `${raiz}Line`;
  const moneda = d.moneda ?? "PEN";
  const total = Number(d.total).toFixed(2);
  const lineas = Array.from(
    { length: d.lineas ?? 1 },
    (_, i) => `<cac:${linea}><cbc:ID>${i + 1}</cbc:ID><cac:Item><cbc:Description><![CDATA[PRENDA ${i + 1}]]></cbc:Description></cac:Item></cac:${linea}>`,
  ).join("");
  return `<?xml version="1.0" encoding="utf-8"?>
<${raiz} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${raiz}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"><ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent><ds:Signature Id="GreenterSign"><ds:SignatureValue>FALSA</ds:SignatureValue></ds:Signature></ext:ExtensionContent></ext:UBLExtension></ext:UBLExtensions><cbc:UBLVersionID>2.1</cbc:UBLVersionID><cbc:ID>${String(d.serie).toUpperCase()}-${Number(d.numero)}</cbc:ID><cbc:IssueDate>${d.fecha_de_emision}</cbc:IssueDate>${d.hora_de_emision ? `<cbc:IssueTime>${d.hora_de_emision}</cbc:IssueTime>` : ""}${
    raiz === "Invoice" ? `<cbc:InvoiceTypeCode listID="0101">${d.documento === "factura" ? "01" : "03"}</cbc:InvoiceTypeCode>` : ""
  }<cbc:DocumentCurrencyCode>${moneda}</cbc:DocumentCurrencyCode><cac:Signature><cbc:ID>SIGN20000000001</cbc:ID></cac:Signature><cac:AccountingSupplierParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="6">20000000001</cbc:ID></cac:PartyIdentification></cac:Party></cac:AccountingSupplierParty><cac:AccountingCustomerParty><cac:Party><cac:PartyIdentification><cbc:ID schemeID="${d.cliente_tipo_de_documento}">${d.cliente_numero_de_documento}</cbc:ID></cac:PartyIdentification></cac:Party></cac:AccountingCustomerParty><cac:LegalMonetaryTotal><cbc:PayableAmount currencyID="${moneda}">${total}</cbc:PayableAmount></cac:LegalMonetaryTotal>${lineas}</${raiz}>`;
}

const responder = (res, status, cuerpo, tipo = "application/json") => {
  res.writeHead(status, { "content-type": tipo });
  res.end(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo));
};

const servidor = createServer(async (req, res) => {
  let texto = "";
  for await (const trozo of req) texto += trozo;
  const cuerpo = texto ? JSON.parse(texto) : null;
  const ruta = new URL(req.url, base).pathname;
  registro.push({ en: new Date().toISOString(), metodo: req.method, ruta, cuerpo: cuerpo && { documento: cuerpo.documento, serie: cuerpo.serie, numero: cuerpo.numero } });
  console.log(`${req.method} ${ruta}${cuerpo?.serie ? ` ${cuerpo.serie}-${cuerpo.numero}` : ""}`);

  if (ruta === "/__sembrar" && req.method === "POST") {
    for (const d of cuerpo) documentos.set(clave(d.documento, d.serie, d.numero), { datos: d, estado: d.estado ?? "ACEPTADO" });
    return responder(res, 200, { sembrados: cuerpo.length });
  }
  if (ruta === "/__registro") return responder(res, 200, registro);

  if (ruta.startsWith("/api/") && !/^Bearer .+/.test(req.headers.authorization ?? "")) return responder(res, 401, { success: false, message: "Token inválido" });

  if (ruta === "/api/v3/documents" && req.method === "POST") {
    const k = clave(cuerpo.documento, cuerpo.serie, cuerpo.numero);
    if (documentos.has(k)) {
      return responder(res, 400, { success: false, message: `ERROR: La ${cuerpo.documento} ${String(cuerpo.serie).toUpperCase()}-${cuerpo.numero} fue emitido anteriormente.` });
    }
    const datos = { ...cuerpo, lineas: Array.isArray(cuerpo.items) ? cuerpo.items.length : 1 };
    documentos.set(k, { datos, estado: "ACEPTADO" });
    return responder(res, 200, {
      success: true,
      message: "El documento fue enviado correctamente y aceptado por SUNAT.",
      payload: { estado: "ACEPTADO", hash: "HASHFALSO", ...direcciones(cuerpo.documento, cuerpo.serie, cuerpo.numero) },
    });
  }
  if (ruta === "/api/v3/dispatches" && req.method === "POST") {
    const k = clave(cuerpo.documento, cuerpo.serie, cuerpo.numero);
    if (documentos.has(k)) {
      return responder(res, 400, { success: false, message: `ERROR: Documento ${String(cuerpo.serie).toUpperCase()}-${cuerpo.numero} fue emitido anteriormente` });
    }
    const falta = [];
    const privado = cuerpo.modalidad_de_transporte === "02";
    if (cuerpo.documento !== "guia_remision_remitente") falta.push("documento");
    const fecha = privado ? "fecha_inicio_de_traslado" : "fecha_entrega_a_transportista";
    for (const campo of ["motivo_de_traslado", "modalidad_de_transporte", fecha, "destinatario_numero_de_documento"]) {
      if (!cuerpo[campo]) falta.push(campo);
    }
    for (const punto of ["punto_de_partida", "punto_de_llegada"]) {
      if (!/^\d{6}$/.test(cuerpo[punto]?.ubigeo ?? "")) falta.push(`${punto}.ubigeo`);
      if (!/^\d{4}$/.test(cuerpo[punto]?.codigo_establecimiento ?? "")) falta.push(`${punto}.codigo_establecimiento`);
    }
    if (!privado && !/^\d{11}$/.test(cuerpo.transportista?.ruc ?? "")) falta.push("transportista.ruc");
    if (!Array.isArray(cuerpo.items) || cuerpo.items.length === 0) falta.push("items");
    if (falta.length > 0) {
      return responder(res, 400, { success: false, message: "JSON no estructurado correctamente (Validación capa 01)", payload: Object.fromEntries(falta.map((c) => [c, [`El campo ${c} es requerido.`]])) });
    }
    // Lo que SUNAT rechaza DESPUÉS de que Lucode la recibió (la respuesta llega en la consulta): en un auto o una moto (marca M1 o L) no van el
    // vehículo principal (error 3354) ni el conductor principal (3455), y en un vehículo de carga van los dos (2566 y 3357). El sandbox de
    // Lucode no lo revisa; la primera guía privada de producción, T003-1 (2026-12-17), cayó por lo primero.
    const autoOMoto = cuerpo.indicador_vehiculo_m1_l === true;
    const conVehiculo = Array.isArray(cuerpo.vehiculos) && cuerpo.vehiculos.length > 0;
    const conConductor = Array.isArray(cuerpo.conductores) && cuerpo.conductores.length > 0;
    const rechazoSunat = !privado
      ? null
      : autoOMoto && conVehiculo
        ? "3354 - No debe ingresar informacion de vehiculo principal"
        : autoOMoto && conConductor
          ? "3455 - No debe ingresar informacion del conductor principal"
          : !autoOMoto && !conVehiculo
            ? "2566 - El XML no contiene el tag o no existe informacion del Numero de placa del vehículo"
            : !autoOMoto && !conConductor
              ? "3357 - Debe consignar informacion del conductor principal"
              : null;
    documentos.set(k, { datos: { ...cuerpo, lineas: cuerpo.items.length }, estado: "PENDIENTE", guia: true, rechazoSunat, recibida: Date.now() });
    return responder(res, 200, {
      success: true,
      message: `Guía de Remision ${String(cuerpo.serie).toUpperCase()}-${cuerpo.numero} generado correctamente`,
      payload: { hash: "HASHFALSO", xml: `${base}/xml/${cuerpo.documento}/${String(cuerpo.serie).toUpperCase()}-${Number(cuerpo.numero)}`, cdr: `${base}/cdr/${cuerpo.documento}/${String(cuerpo.serie).toUpperCase()}-${Number(cuerpo.numero)}` },
    });
  }
  if (ruta === "/api/v3/status" && req.method === "POST") {
    const d = documentos.get(clave(cuerpo.documento, cuerpo.serie, cuerpo.numero));
    // Una guía que Lucode recibió queda en trámite hasta que alguien pregunta: ahí SUNAT «contesta» y la acepta (o la rechaza, si no cumple).
    if (d?.guia && d.estado === "PENDIENTE" && Date.now() - d.recibida >= sunatTardaMs) d.estado = d.rechazoSunat ? "RECHAZADO" : "ACEPTADO";
    if (!d) return responder(res, 400, { success: false, message: `La ${cuerpo.documento} ${cuerpo.serie}-${cuerpo.numero} no está registrada` });
    // Como el Lucode de verdad: un rechazo de SUNAT llega con `success: false` y un mensaje genérico, sin el código (visto con T003-1).
    return responder(res, 200, {
      success: d.estado !== "RECHAZADO",
      message:
        d.estado === "ACEPTADO"
          ? "El documento fue enviado correctamente y aceptado por SUNAT."
          : d.estado === "RECHAZADO"
            ? "El documento fue rechazado por SUNAT, compruebe sus datos o comuniquese con soporte para más información."
            : "Aún no ha sido aceptado por SUNAT.",
      payload: { estado: d.estado, hash: "HASHFALSO", ...direcciones(cuerpo.documento, cuerpo.serie, cuerpo.numero) },
    });
  }
  const xml = /^\/xml\/([a-z_]+)\/([A-Z0-9]{4})-(\d+)$/i.exec(ruta);
  if (xml && req.method === "GET") {
    const d = documentos.get(clave(xml[1], xml[2], xml[3]));
    return d ? responder(res, 200, xmlDe(d.datos), "application/xml; charset=utf-8") : responder(res, 404, "Not found", "text/plain");
  }
  const cdr = /^\/cdr\/([a-z_]+)\/([A-Z0-9]{4})-(\d+)$/i.exec(ruta);
  if (cdr && req.method === "GET") {
    const d = documentos.get(clave(cdr[1], cdr[2], cdr[3]));
    if (!d) return responder(res, 404, "Not found", "text/plain");
    const id = `${cdr[2].toUpperCase()}-${Number(cdr[3])}`;
    // La de una guía ACEPTADA trae, como la de SUNAT, el texto del QR en DocumentReference/DocumentDescription (una dirección de
    // sunat.gob.pe, de prueba: no abre nada). Así la guía impresa del ERP se prueba con su QR de SUNAT (ADR-0748, act. 2026-12-17).
    const qr = d.guia && d.estado === "ACEPTADO" ? `<cac:DocumentReference><cbc:ID>${id}</cbc:ID><cbc:DocumentDescription>https://e-factura.sunat.gob.pe/v1/contribuyente/gre/comprobantes/descargaqr?hashqr=PRUEBA-${id}</cbc:DocumentDescription></cac:DocumentReference>` : "";
    return responder(
      res,
      200,
      `<?xml version="1.0" encoding="UTF-8"?><ar:ApplicationResponse xmlns:ar="urn:oasis:names:specification:ubl:schema:xsd:ApplicationResponse-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"><cbc:Note>Constancia de recepción de prueba (Lucode falso)</cbc:Note><cac:DocumentResponse><cac:Response><cbc:ReferenceID>${id}</cbc:ReferenceID><cbc:ResponseCode>0</cbc:ResponseCode></cac:Response>${qr}</cac:DocumentResponse></ar:ApplicationResponse>`,
      "application/xml; charset=utf-8",
    );
  }
  const pdf = /^\/pdf\/([a-z_]+)\/([A-Z0-9]{4})-(\d+)$/i.exec(ruta);
  if (pdf && req.method === "GET") {
    const d = documentos.get(clave(pdf[1], pdf[2], pdf[3]));
    if (!d) return responder(res, 404, "Not found", "text/plain");
    res.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": "inline" });
    return res.end(pdfMinimo(`${pdf[2].toUpperCase()}-${Number(pdf[3])}: documento de prueba (Lucode falso), sin valor legal`));
  }
  return responder(res, 404, { success: false, message: "Ruta desconocida en el Lucode falso" });
});

servidor.listen(puerto, "127.0.0.1", () => console.log(`Lucode falso escuchando en ${base}`));
