import { Factory } from "lucide-react";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getTaller } from "@/lib/produccion";
import { puedeVerProduccion } from "@/lib/produccion-menu";
import { hoyLima } from "@/lib/fechas-lima";
import { mesDeParametro } from "@/lib/facturacion-reglas";
import { getVentasDelTaller } from "@/lib/ventas-del-taller";
import { ProduccionSoloEnTaller } from "@/components/ProduccionSoloEnTaller";
import { VentasDelTallerVista } from "@/components/produccion/VentasDelTallerVista";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Vacio } from "@/components/ui/Vacio";

// Producción ▸ Ventas (ADR-0739, actividad 9): lo que el Taller les vendió a las tiendas en el mes de `?m=` (por defecto, el de hoy), para la gente
// del Taller, desde el teléfono. Como el resto de Producción, solo parado en el Taller; el candado real es el de `fn_ventas_del_taller`.
export default async function VentasDelTallerPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const sp = await searchParams;
  const persona = await requirePersonaActualV2();
  if (!puedeVerProduccion(persona)) {
    return <ProduccionSoloEnTaller ubicacionActual={persona.ubicacionEtiqueta} puedeCambiarUbicacion={persona.puedeCambiarUbicacion} />;
  }
  const taller = await getTaller();
  if (!taller) {
    return (
      <div className="space-y-6">
        <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo="Ventas" />
        <div className="card-cayla">
          <Vacio icono={<Factory />} titulo="No hay un Taller activo">
            Falta el Taller. Pídele al líder que lo active.
          </Vacio>
        </div>
      </div>
    );
  }
  const hoy = hoyLima();
  const actual = { anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) };
  const mes = mesDeParametro(sp.m, actual);
  const { datos, falla } = await getVentasDelTaller(taller.id, `${mes.anio}-${String(mes.mes).padStart(2, "0")}-01`);
  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={taller.nombre}
        titulo="Ventas"
        subtitulo="Lo que les vendiste a las tiendas: lo que ya cobraste, lo que sigue a prueba y lo que te devolvieron."
      />
      <VentasDelTallerVista ventas={datos} falla={falla} mes={mes} actual={actual} />
    </div>
  );
}
