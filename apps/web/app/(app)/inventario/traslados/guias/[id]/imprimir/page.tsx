import { notFound } from "next/navigation";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { createClient } from "@/lib/supabase/server";
import { esUuid } from "@/lib/club-registro-reglas";
import { rutaDeUnaGuia } from "@/lib/traslados-guia-reglas";
import { leerGuia } from "@/lib/guias-remision-lecturas";
import { numeroDeGuia } from "@/lib/guias-remision-reglas";
import { armarBorrador } from "@/lib/guias-remision-borrador";
import { entradaDelPapel, tituloDeImpresionDeGuia } from "@/lib/guia-impresa-reglas";
import { leerQrYHoraDeGuia } from "@/lib/guia-impresa";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { ImprimirGuiaRemision } from "@/components/guia-remision/ImprimirGuiaRemision";

// La guía de remisión impresa por el ERP (ADR-0748, act. 2026-12-17 c): la hoja A4 de CAYLA con el QR de SUNAT, para imprimirla o guardarla
// en PDF. Vive dentro de Traslados (la puerta del módulo es el `layout.tsx` de arriba) y la base solo deja leer la guía a la sede que envía y a
// los líderes. Solo se imprime una guía ACEPTADA: antes no tiene papel válido (y su constancia, con el QR, todavía no existe).
export default async function ImprimirGuiaDeRemisionPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, persona] = await Promise.all([params, requirePersonaActualV2()]);
  if (!esUuid(id)) notFound();
  const supabase = await createClient();
  const { guia, error } = await leerGuia(supabase, id);
  if (!guia && !error) notFound();
  const volver = <Volver href={rutaDeUnaGuia(id)} a="la guía" />;

  if (error || !guia) {
    return (
      <div className="space-y-6">
        <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo="Imprimir la guía" volver={volver} />
        <Aviso tono="error" titulo="No se pudo leer la guía">
          {error} Recarga la página; si sigue igual, avísale a un líder.
        </Aviso>
      </div>
    );
  }
  if (guia.estado !== "aceptado") {
    return (
      <div className="space-y-6">
        <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo={`Guía ${numeroDeGuia(guia)}`} volver={volver} />
        <Aviso tono="atencion" titulo="Todavía no se puede imprimir">
          Se imprime cuando SUNAT la acepta: antes no tiene papel válido.
        </Aviso>
      </div>
    );
  }

  const { qr, hora } = await leerQrYHoraDeGuia(guia);
  return (
    <ImprimirGuiaRemision
      borrador={armarBorrador(entradaDelPapel(guia, hora))}
      ruc={guia.destinatario.numero_de_documento}
      qr={qr}
      hash={guia.hash}
      dePrueba={guia.entorno_transmision !== "produccion"}
      titulo={tituloDeImpresionDeGuia(guia)}
      sede={persona.ubicacionEtiqueta}
      volver={volver}
      enlaces={{ xml: guia.xml_url, constancia: guia.cdr_url, pdfLucode: guia.pdf_url ? `/api/lucode/guia/pdf?id=${guia.id}` : null }}
    />
  );
}
