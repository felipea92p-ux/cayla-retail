import { Undo2 } from "lucide-react";
import { PorDevolverAlTaller } from "@/components/devolucion-taller/PorDevolverAlTaller";
import { Aviso } from "@/components/ui/Aviso";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Vacio } from "@/components/ui/Vacio";
import { Volver } from "@/components/ui/Volver";
import { getPorDevolverAlTaller } from "@/lib/devolucion-taller";
import { modelosPorDevolver } from "@/lib/devolucion-taller-reglas";
import { requirePersonaActualV2 } from "@/lib/persona-actual";

// «Devolver al Taller» (ADR-0738, corte 7c; Felipe 2026-12-08): lo que esta tienda le puede devolver al Taller, hasta 90 días desde que le llegó.
// Un bloque por modelo; «Devolver» abre la hoja con sus tallas y colores. Sale una caja de siempre, que el Taller recibe por Traslados. Vive dentro
// de Traslados (su módulo y su layout) y fuera de la billetera de pases, como «Lo que ofrece el Taller». Se llega desde la cabecera de Traslados.

export default async function DevolverAlTallerPage() {
  const persona = await requirePersonaActualV2();
  const lista = await getPorDevolverAlTaller(persona.ubicacionId);
  const modelos = lista ? modelosPorDevolver(lista) : null;
  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo="Devolver al Taller"
        subtitulo="Lo que te llegó del Taller hace 90 días o menos y no se vende. Vuelve en una caja, como un traslado."
        volver={<Volver href="/inventario/traslados" a="Traslados" />}
      />
      {modelos === null ? (
        <Aviso tono="error">No pude leer lo que puedes devolver. Recarga la página para volver a intentarlo.</Aviso>
      ) : modelos.length === 0 ? (
        <Vacio icono={<Undo2 />} titulo="No tienes nada que devolver al Taller" guia="devolver-taller.vacio">
          Aquí aparece lo que te llegó del Taller en los últimos 90 días y está en tu almacén.
        </Vacio>
      ) : (
        <PorDevolverAlTaller modelos={modelos} sedeId={persona.ubicacionId} sedeNombre={persona.ubicacionEtiqueta} />
      )}
    </div>
  );
}
