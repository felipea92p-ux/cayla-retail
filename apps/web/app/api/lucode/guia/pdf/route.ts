import { createClient } from "@/lib/supabase/server";
import { leerGuia } from "@/lib/guias-remision-lecturas";
import { nombreDelPdfDeGuia, numeroDeGuia, pdfDeLucodePermitido } from "@/lib/guias-remision-reglas";
import { capturarError } from "@/lib/errores";

// GET /api/lucode/guia/pdf?id=<guía>
//
// Descarga el PDF de una guía ACEPTADA por SUNAT como un archivo con su número («Guia-de-remision-T003-2.pdf»), para guardarlo o mandarlo por
// WhatsApp al que maneja. Lo arma Lucode; el servidor lo baja y lo entrega, porque un enlace a otro dominio no se descarga: se abre. Solo la
// sede que envía y los líderes la leen (la base decide con la sesión), y solo se baja de Lucode (`pdfDeLucodePermitido`): la dirección
// la guardó la base, pero el servidor no sale a buscar nada a otro lado. Una guía que SUNAT no aceptó no tiene papel válido: no se ofrece.
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Falta la guía" }, { status: 400 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "No autorizado" }, { status: 401 });

  const { guia, error } = await leerGuia(supabase, id);
  if (error) return Response.json({ error: "No se pudo leer la guía. Reintenta." }, { status: 503 });
  if (!guia) return Response.json({ error: "No encontramos esa guía, o no tienes permiso para verla" }, { status: 404 });
  if (guia.estado !== "aceptado") {
    return Response.json({ error: `La guía ${numeroDeGuia(guia)} todavía no está aceptada por SUNAT: no tiene papel válido.` }, { status: 409 });
  }
  const lucodeLocal = process.env.NODE_ENV === "development" ? (process.env.LUCODE_URL_LOCAL ?? null) : null;
  if (!pdfDeLucodePermitido(guia.pdf_url, lucodeLocal)) {
    return Response.json({ error: `Lucode no dejó el PDF de la guía ${numeroDeGuia(guia)}. Ábrela desde «Imprimir la guía».` }, { status: 404 });
  }

  let respuesta: Response;
  try {
    respuesta = await fetch(guia.pdf_url as string, { signal: AbortSignal.timeout(15000), cache: "no-store", redirect: "error" });
  } catch (e) {
    capturarError("lucode/guia/pdf: sin respuesta", e, { guia: numeroDeGuia(guia) });
    return Response.json({ error: "Lucode no respondió a tiempo. Intenta de nuevo en un momento." }, { status: 502 });
  }
  const tipo = respuesta.headers.get("content-type") ?? "";
  if (!respuesta.ok || !tipo.startsWith("application/pdf")) {
    capturarError("lucode/guia/pdf: no devolvió un PDF", new Error(`status ${respuesta.status}, ${tipo}`), { guia: numeroDeGuia(guia) });
    return Response.json({ error: "Lucode no devolvió el PDF ahora. Intenta de nuevo en un momento." }, { status: 502 });
  }

  return new Response(respuesta.body, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nombreDelPdfDeGuia(guia)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
