import { redirect } from "next/navigation";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { puedeVerProduccion } from "@/lib/produccion-menu";
import { ProduccionSoloEnTaller } from "@/components/ProduccionSoloEnTaller";
import { ProduccionSoloLider } from "@/components/ProduccionSoloLider";
import { getTaller } from "@/lib/produccion";
import { getEficienciaDelTaller } from "@/lib/eficiencia";
import { EficienciaTallerPanel } from "@/components/EficienciaTallerPanel";

// Eficiencia del Taller (ADR-0133, F7; D-31 y D-33). Solo líder (dinero, planilla) y, como el resto de Producción, solo parado en el Taller. Mide lo que cuesta
// cada prenda terminada: materiales (órdenes cerradas) + conversión (planilla de Dynamic + gastos generales, entre las prendas buenas). Se lee y se calcula en `getEficienciaDelTaller` (`lib/eficiencia.ts`), con reglas puras.
export default async function EficienciaPage() {
  const persona = await requirePersonaActualV2();
  if (!puedeVerProduccion(persona)) {
    return <ProduccionSoloEnTaller ubicacionActual={persona.ubicacionEtiqueta} puedeCambiarUbicacion={persona.puedeCambiarUbicacion} />;
  }
  if (persona.rol !== "lider") return <ProduccionSoloLider titulo="Eficiencia" />;

  const taller = await getTaller();
  if (!taller) redirect("/produccion/ordenes");

  // La misma lectura y la misma cuenta que la tasa de «Costo con el Taller» (`lib/costo-con-taller.ts`).
  const { periodos, estadoPlanilla, hayGastos } = await getEficienciaDelTaller(taller.id);

  return (
    <div className="space-y-6">
      <EficienciaTallerPanel sede={persona.ubicacionEtiqueta} periodos={periodos} estadoPlanilla={estadoPlanilla} hayGastos={hayGastos} />
    </div>
  );
}
