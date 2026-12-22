import { Store, Tags } from "lucide-react";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getConsignantes, getPrendasConsignadas } from "@/lib/consignacion";
import { armarListasPrendaLibre, leerListasPrendaLibre } from "@/lib/prenda-sin-registrar-listas";
import { hoyLima } from "@/lib/fechas-lima";
import { fechaEtiqueta } from "@/lib/etiqueta-precio-reglas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Vacio } from "@/components/ui/Vacio";
import { PantallaConsignacion } from "@/components/consignacion/PantallaConsignacion";

// Prendas en consignación (ADR-0751, paso 1): las prendas que un dueño (hoy BHKM) deja para vender, etiquetadas sin pasar por el catálogo.
// Vive dentro de Recibir mercadería y hereda su puerta (`recibir/layout.tsx`, `exigirModulo("recibir")`): no es un módulo del menú
// (ADR-0306), es lo que llega a la tienda de otra forma. Lo que cuida los datos es la base: sin Recibir o sin operar la sede, sus funciones
// devuelven una lista vacía y no dejan guardar.
//
// Se etiqueta en una tienda (donde se vende); el Taller no. Hoy hay un solo dueño: la pantalla toma el primero (por sigla). Con un segundo,
// la pantalla preguntará de quién es (paso que todavía no existe).
export default async function ConsignacionPage() {
  const persona = await requirePersonaActualV2();
  const volver = <Volver href="/recibir" a="Recibir mercadería" />;

  if (persona.ubicacionTipo !== "tienda") {
    return (
      <div className="space-y-8">
        <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo="Prendas en consignación" volver={volver} />
        <Vacio icono={<Store aria-hidden />} titulo="Esto se hace en una tienda">
          Elige una tienda arriba: las prendas en consignación se etiquetan donde se venden.
        </Vacio>
      </div>
    );
  }

  const hoy = hoyLima();
  const [consignantes, listasLeidas, enTienda] = await Promise.all([getConsignantes(), leerListasPrendaLibre(), getPrendasConsignadas(persona.ubicacionId)]);
  const consignante = consignantes?.[0] ?? null;

  if (!consignante || enTienda === null) {
    return (
      <div className="space-y-8">
        <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo="Prendas en consignación" volver={volver} />
        <Vacio icono={<Tags aria-hidden />} titulo="Todavía no está lista">
          {consignantes === null || enTienda === null
            ? "La base todavía no tiene las prendas en consignación. Avísale a Felipe."
            : "No hay un dueño que deje prendas en consignación."}
        </Vacio>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo={`Prendas de ${consignante.sigla}`}
        volver={volver}
        subtitulo={`Prendas que ${consignante.nombre} deja para vender. Cada una lleva su código ${consignante.sigla}: no entran al catálogo ni al stock de CAYLA.`}
      />
      <PantallaConsignacion
        ubicacionId={persona.ubicacionId}
        sede={persona.ubicacionEtiqueta}
        consignante={consignante}
        listas={armarListasPrendaLibre(listasLeidas, [])}
        enTienda={enTienda}
        hoy={hoy}
        impreso={fechaEtiqueta(hoy)}
        esLider={persona.rol === "lider"}
      />
    </div>
  );
}
