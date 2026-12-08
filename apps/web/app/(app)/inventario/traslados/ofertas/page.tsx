import { Shirt } from "lucide-react";
import { OfertasDelTaller } from "@/components/ofertas-taller/OfertasDelTaller";
import { Aviso } from "@/components/ui/Aviso";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Vacio } from "@/components/ui/Vacio";
import { Volver } from "@/components/ui/Volver";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getOfertasDelTaller } from "@/lib/reparto-taller";

// Lo que el Taller le ofrece a esta tienda (ADR-0738, corte 7a; Felipe 2026-12-08: «Sistema propone, sede confirma»). Cada oferta trae lo que el
// sistema propone para esta tienda; aquí se pide entera, menos o nada. Lo pedido es un pedido de siempre («Pedir a otra sede»): el Taller lo ve
// en «Te piden» y lo manda con su traslado. Vive dentro de Traslados (su módulo y su layout) y fuera de la billetera de pases, que es de diseño
// propio. Se llega desde el aviso del Inicio.

export default async function OfertasDelTallerPage() {
  const persona = await requirePersonaActualV2();
  const ofertas = await getOfertasDelTaller(persona.ubicacionId);
  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo="Lo que ofrece el Taller"
        subtitulo="Pide lo que quieres en tu tienda: entero, menos o nada. Solo lo que pides te llega."
        volver={<Volver href="/inventario/traslados" a="Traslados" />}
      />
      {ofertas === null ? (
        <Aviso tono="error">No pude leer lo que ofrece el Taller. Recarga la página para volver a intentarlo.</Aviso>
      ) : ofertas.length === 0 ? (
        <Vacio icono={<Shirt />} titulo="El Taller no te ofrece nada por ahora" guia="ofertas-taller.vacio">
          Cuando el Taller tenga prendas para tu tienda, aparecen aquí y en tu Inicio.
        </Vacio>
      ) : (
        <OfertasDelTaller ofertas={ofertas} sedeId={persona.ubicacionId} sedeNombre={persona.ubicacionEtiqueta} />
      )}
    </div>
  );
}
