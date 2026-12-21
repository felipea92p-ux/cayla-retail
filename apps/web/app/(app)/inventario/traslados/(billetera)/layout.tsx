import Link from "next/link";
import { FileText, Plus, Undo2 } from "lucide-react";
import { puede, requirePersonaActualV2 } from "@/lib/persona-actual";
import { getBilleteraDeLaSede } from "@/lib/traslados-billetera";
import { RUTA_NUEVO_TRASLADO } from "@/lib/traslados-reglas";
import { RUTA_DEVOLVER_AL_TALLER } from "@/lib/devolucion-taller-reglas";
import { sedesParaPedir } from "@/lib/pedidos-entre-sedes-reglas";
import { getUbicaciones } from "@/lib/ubicaciones";
import { createClient } from "@/lib/supabase/server";
import { leerTrasladosSinGuia } from "@/lib/guias-remision-lecturas";
import { RUTA_GUIAS_DE_REMISION, rutaDeLaGuiaDeRemision } from "@/lib/traslados-guia-reglas";
import { Aviso } from "@/components/ui/Aviso";
import { BotonPedirAOtraSede } from "@/components/BotonPedirAOtraSede";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Billetera } from "@/components/traslados-pases/Billetera";
import { BotonEnlace } from "@/components/ui/campos";

// Traslados como billetera de pases (ADR-0355, la opción D que eligió Felipe el 2026-10-06). La billetera vive en el layout:
// elegir un pase navega a `/inventario/traslados/<id>` (la página) y la billetera se queda. Esta capa solo TRAE datos con un
// solo «ahora»; qué le toca a quién, el orden, las pestañas y el anillo viven en `lib/traslados-pases-reglas.ts` y, para los
// pedidos entre sedes y «Para enviar» (que también son pases desde la actividad 4), en `lib/traslados-pedidos-pases-reglas.ts`.
// Ninguna regla de stock, recepción ni cierre cambia: eso sigue en las RPC.
export default async function TrasladosBilleteraLayout({ children }: { children: React.ReactNode }) {
  const persona = await requirePersonaActualV2();
  const puedeAjustar = puede(persona, "ajustarInventario");
  const [billetera, ubicaciones, sinGuia] = await Promise.all([
    getBilleteraDeLaSede(persona.ubicacionId, puedeAjustar),
    getUbicaciones(),
    // Los traslados que salieron sin su guía de remisión (ADR-0745). Si la lectura falla (la función todavía no está en la base), no hay aviso
    // y Traslados sigue como siempre: la guía es un apoyo, nunca una puerta.
    leerTrasladosSinGuia(await createClient()).catch(() => ({ traslados: [], error: null })), // relleno-a-proposito: sin la lectura de guías pendientes no se dibuja el aviso y Traslados sigue igual
  ]);
  const faltan = sinGuia.traslados;
  // A quién se le puede pedir desde aquí (otras tiendas; si quien mira es el Taller, a nadie y el botón no se dibuja).
  const pedir = { ubicacionId: persona.ubicacionId, sedes: sedesParaPedir(ubicaciones, persona.ubicacionId) };
  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo="Traslados"
        subtitulo="Cada caja: de dónde viene, cuándo llega y qué te toca."
        acciones={
          <div className="flex flex-wrap items-center gap-3">
            <BotonPedirAOtraSede {...pedir} />
            {/* Una tienda le devuelve al Taller por aquí, nunca con una caja común (ADR-0738, 7c). En el celular, solo el ícono, como «Nuevo traslado». */}
            {persona.ubicacionTipo !== "taller" && (
              <BotonEnlace href={RUTA_DEVOLVER_AL_TALLER} title="Devolver al Taller" className="max-sm:min-w-11 max-sm:!px-3" data-guia="traslados.devolver">
                <Undo2 aria-hidden className="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" />
                <span className="max-sm:sr-only">Devolver al Taller</span>
              </BotonEnlace>
            )}
            {/* Las guías de remisión: primero la lista, y adentro «Nueva guía de remisión» (ADR-0748, Felipe 2026-12-16). En el celular, solo el ícono. */}
            <BotonEnlace href={RUTA_GUIAS_DE_REMISION} title="Guías de remisión" className="max-sm:min-w-11 max-sm:!px-3" data-guia="traslados.guia-remision">
              <FileText aria-hidden className="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" />
              <span className="max-sm:sr-only">Guías de remisión</span>
            </BotonEnlace>
            {/* Secundario: en esta pantalla el botón negro es el del pase, lo que te toca (Formidable, 2026-10-06). */}
            {/* En el celular, solo el «+» (44 px, como «Nuevo producto» y «Ajustar stock»; Felipe 2026-11-17): los dos botones dejan de
                apilarse y caben en una fila. La palabra queda para el lector de pantalla y al pasar el mouse, y vuelve desde 640 px. */}
            <BotonEnlace href={RUTA_NUEVO_TRASLADO} title="Nuevo traslado" className="max-sm:min-w-11 max-sm:!px-3" data-guia="traslados.nuevo">
              <Plus aria-hidden className="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" />
              <span className="max-sm:sr-only">Nuevo traslado</span>
            </BotonEnlace>
          </div>
        }
      />
      {/* Una línea, no un bloque (Felipe 2026-12-16: «se ve abultadísimo y quita info a lo importante»): cuántas cajas y un toque para emitir. */}
      {faltan.length > 0 && (
        <Aviso
          tono="atencion"
          chico
          guia="traslados.sin-guia"
          titulo={faltan.length === 1 ? `La caja ${faltan[0].numero} salió sin guía` : `${faltan.length} cajas salieron sin guía`}
          accion={
            <Link href={rutaDeLaGuiaDeRemision(faltan[0].transferencia_id)} className="btn-cayla btn-enlace">
              Emitir
            </Link>
          }
        />
      )}
      {/* `key` por sede: al cambiar de sede, la pestaña y la búsqueda de la sede anterior no se arrastran. */}
      <Billetera key={persona.ubicacionId} billetera={billetera} puedeVerVacios={puedeAjustar}>
        {children}
      </Billetera>
    </div>
  );
}
