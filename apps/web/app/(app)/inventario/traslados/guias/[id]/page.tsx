import { notFound } from "next/navigation";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { createClient } from "@/lib/supabase/server";
import { getTrasladoDetalle } from "@/lib/traslados";
import { esUuid } from "@/lib/club-registro-reglas";
import { RUTA_GUIAS_DE_REMISION } from "@/lib/traslados-guia-reglas";
import { leerDatosParaHoja, leerGuia } from "@/lib/guias-remision-lecturas";
import { numeroDeGuia } from "@/lib/guias-remision-reglas";
import { fechaDeLima } from "@/lib/lucode";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { GuiaDelTraslado } from "@/components/guia-remision/GuiaDelTraslado";

// Una guía de remisión por su id (ADR-0748): la de un traslado o una sin traslado. La base solo la deja leer a la sede que envía y a los
// líderes; si no existe o no se puede ver, 404.
export default async function UnaGuiaDeRemisionPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, persona] = await Promise.all([params, requirePersonaActualV2()]);
  if (!esUuid(id)) notFound();
  const supabase = await createClient();
  const [{ guia, error }, paraHoja] = await Promise.all([leerGuia(supabase, id), leerDatosParaHoja(supabase)]);
  if (!guia && !error) notFound();
  const traslado = guia?.transferencia_id ? await getTrasladoDetalle(guia.transferencia_id) : null;
  const puedeEmitir = Boolean(guia) && (persona.rol === "lider" || persona.ubicacionId === guia?.ubicacion_origen_id);

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo="Guía de remisión"
        detalle={guia ? (traslado ? `Traslado ${traslado.numero}` : `Guía ${numeroDeGuia(guia)}`) : undefined}
        detalleEnCelular
        subtitulo="El papel de SUNAT que viaja con la caja."
        volver={<Volver href={RUTA_GUIAS_DE_REMISION} a="las guías" />}
      />
      {error ? (
        <Aviso tono="error" titulo="No se pudo leer la guía">
          {error} Recarga la página; si sigue igual, avísale a un líder.
        </Aviso>
      ) : (
        <GuiaDelTraslado
          traslado={
            traslado
              ? {
                  id: traslado.id,
                  numero: traslado.numero,
                  origen: traslado.ubicacionOrigenNombre,
                  destino: traslado.ubicacionDestinoNombre,
                  origenId: traslado.ubicacionOrigenId,
                  destinoId: traslado.ubicacionDestinoId,
                  prendas: traslado.lineas.reduce((acc, l) => acc + (l.cantidadEnviada ?? 0), 0),
                }
              : null
          }
          guia={guia}
          paraHoja={paraHoja}
          hoy={fechaDeLima()}
          puedeEmitir={puedeEmitir}
          errorDeLectura={null}
        />
      )}
    </div>
  );
}
