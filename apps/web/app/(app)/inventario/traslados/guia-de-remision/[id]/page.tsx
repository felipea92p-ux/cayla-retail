import { notFound } from "next/navigation";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { createClient } from "@/lib/supabase/server";
import { getTrasladoDetalle } from "@/lib/traslados";
import { esUuid } from "@/lib/club-registro-reglas";
import { rutaDelPaseDeTraslado } from "@/lib/traslados-guia-reglas";
import { leerDatosParaHoja, leerGuiaDelTraslado } from "@/lib/guias-remision-lecturas";
import { fechaDeLima } from "@/lib/lucode";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { GuiaDelTraslado } from "@/components/guia-remision/GuiaDelTraslado";

// La guía de remisión electrónica de un traslado (ADR-0745): la que sale por Lucode a SUNAT, no la hoja que se pega en la caja para contar
// (esa es `guia/[id]`, ADR-0242). Vive dentro de Traslados: la puerta del módulo es el `layout.tsx` de arriba, y la base solo deja leer la
// guía a la sede que envía y a los líderes (la sede que recibe cuenta a ciegas, ADR-0239).
export default async function GuiaDeRemisionPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, persona] = await Promise.all([params, requirePersonaActualV2()]);
  if (!esUuid(id)) notFound();
  const traslado = await getTrasladoDetalle(id);
  if (!traslado) notFound();

  const supabase = await createClient();
  const [{ guia, error }, paraHoja] = await Promise.all([leerGuiaDelTraslado(supabase, id), leerDatosParaHoja(supabase)]);

  const prendas = traslado.lineas.reduce((acc, l) => acc + (l.cantidadEnviada ?? 0), 0);
  // Quien envía (o un líder) la pide; la base lo vuelve a decidir al reservar. Un traslado anulado no lleva guía.
  const anulado = traslado.estado === "anulada";
  const puedeEmitir = !anulado && (persona.rol === "lider" || persona.ubicacionId === traslado.ubicacionOrigenId);

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo="Guía de remisión"
        detalle={`Traslado ${traslado.numero}`}
        detalleEnCelular
        subtitulo={`De ${traslado.ubicacionOrigenNombre} hacia ${traslado.ubicacionDestinoNombre}: el papel de SUNAT que viaja con la caja.`}
        volver={<Volver href={rutaDelPaseDeTraslado(traslado.id)} a="la caja" />}
      />
      {anulado ? (
        <Aviso tono="info" titulo="Este traslado está anulado">
          Un traslado anulado no lleva guía de remisión.
        </Aviso>
      ) : (
        <GuiaDelTraslado
          traslado={{
            id: traslado.id,
            numero: traslado.numero,
            origen: traslado.ubicacionOrigenNombre,
            destino: traslado.ubicacionDestinoNombre,
            origenId: traslado.ubicacionOrigenId,
            destinoId: traslado.ubicacionDestinoId,
            prendas,
            lineas: traslado.lineas
              .filter((l) => (l.cantidadEnviada ?? 0) > 0)
              .map((l) => ({
                codigo: l.codigo,
                descripcion: [l.referencia, l.color, l.talla ? `talla ${l.talla}` : null].filter(Boolean).join(" "),
                cantidad: l.cantidadEnviada ?? 0,
              })),
          }}
          guia={guia}
          paraHoja={paraHoja}
          hoy={fechaDeLima()}
          puedeEmitir={puedeEmitir}
          errorDeLectura={error}
        />
      )}
    </div>
  );
}
