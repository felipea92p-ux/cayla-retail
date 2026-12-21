import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { createClient } from "@/lib/supabase/server";
import { leerDatosParaHoja, leerGuias } from "@/lib/guias-remision-lecturas";
import { fechaDeLima } from "@/lib/lucode";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { ListaDeGuias } from "@/components/guia-remision/ListaDeGuias";
import { EmitirGuiaSinTraslado } from "@/components/guia-remision/EmitirGuiaSinTraslado";

// Las guías de remisión (ADR-0748): las de los traslados y las que se emiten sin traslado (lo que el Taller manda sin registrar; no mueven
// stock). Vive dentro de Traslados: la puerta del módulo es el `layout.tsx` de arriba, y la base solo muestra las guías de las sedes que
// envía quien mira, o todas si es líder.
export default async function GuiasDeRemisionPage() {
  const persona = await requirePersonaActualV2();
  const supabase = await createClient();
  const [{ guias, error }, paraHoja] = await Promise.all([leerGuias(supabase), leerDatosParaHoja(supabase)]);
  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo="Guías de remisión"
        subtitulo="El papel de SUNAT que viaja con cada caja: las de los traslados y las que se emiten sin traslado."
        volver={<Volver href="/inventario/traslados" a="Traslados" />}
        acciones={<EmitirGuiaSinTraslado paraHoja={paraHoja} hoy={fechaDeLima()} />}
      />
      <ListaDeGuias guias={guias} error={error} />
    </div>
  );
}
