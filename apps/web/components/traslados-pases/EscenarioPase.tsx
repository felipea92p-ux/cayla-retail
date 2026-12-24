import { idDeCarga } from "@/lib/copia-de-pagina";
import { notFound } from "next/navigation";
import { puede, requirePersonaActualV2, veModulo } from "@/lib/persona-actual";
import { firmaDelPaso } from "@/lib/firma-heredada";
import { encontrarPorTipo } from "@/lib/sububicaciones";
import { cargarPaseDeTraslado } from "@/lib/traslados-carga";
import { vistaConCodigos } from "@/lib/traslados-billetera-reglas";
import { datosDeDetalle } from "@/lib/traslados-pases-reglas";
import { PaseTraslado } from "@/components/traslados-pases/PaseTraslado";
import { avisoEtiquetasDeTraslado } from "@/lib/precio-sede-reglas";
import { ReversoPase } from "@/components/traslados-pases/ReversoPase";

// El pase grande de un traslado (ADR-0355): lo mismo que leía la página de detalle de antes (el traslado, el catálogo para
// escanear, la firma de quien recibe, dónde se puede dejar lo recibido y «Lo siguiente», que va en el frente del pase), dibujado como pase.
// Lo que le pide a la base vive en `lib/traslados-carga.ts` (ADR-0764): aquí solo se decide qué se dibuja.
export async function EscenarioPase({ id, volverA }: { id: string; volverA?: { href: string; a: string } | null }) {
  const persona = await requirePersonaActualV2();
  const pase = await cargarPaseDeTraslado(id, { ubicacionId: persona.ubicacionId, terminal: persona.terminal, veExistencias: veModulo(persona, "existencias") });
  if (!pase) notFound();
  const { traslado, catalogo, firmaVigente, codigo, whatsapps, preciosTaller, sububicaciones, lugarRecibido, conOtroPrecio, loSiguiente, ahoraIso, esDestino } = pase;
  const esOrigen = persona.ubicacionId === traslado.ubicacionOrigenId;
  const puedeCerrarDiferencia = puede(persona, "ajustarInventario");
  const firmaRecepcion = firmaDelPaso({ terminal: persona.terminal, firma: firmaVigente });

  const datos = datosDeDetalle(traslado);
  const vista = vistaConCodigos(datos, { miUbicacionId: persona.ubicacionId, puedeCerrarDiferencia, ahoraIso }, codigo);

  // D-131: se pregunta «¿piso de venta o almacén?» solo si la sede destino tiene piso de venta (el Taller no).
  const tienePiso = encontrarPorTipo(sububicaciones, "piso_venta") !== null;
  const opcionesDestino = tienePiso ? (["piso_venta", "almacen_tienda"] as const).filter((tipo) => encontrarPorTipo(sububicaciones, tipo) !== null) : [];

  return (
    <PaseTraslado
      key={traslado.id}
      vista={vista}
      volverA={volverA}
      reverso={
        <ReversoPase
          vista={vista}
          miUbicacionId={persona.ubicacionId}
          traslado={traslado}
          carga={idDeCarga()}
          esDestino={esDestino}
          esOrigen={esOrigen}
          esLider={persona.rol === "lider"}
          puedeCerrarDiferencia={puedeCerrarDiferencia}
          opcionesDestino={[...opcionesDestino]}
          lugarRecibido={lugarRecibido}
          firma={firmaRecepcion}
          whatsappDestino={whatsapps.get(traslado.ubicacionDestinoId) ?? null}
          preciosTaller={preciosTaller}
          catalogo={catalogo
            .filter((v) => v.activo)
            .map((v) => ({ varianteId: v.varianteId, sku: v.sku, referencia: v.referencia, talla: v.talla, color: v.color, codigosBarras: v.codigosBarras }))}
        />
      }
      siguiente={loSiguiente}
      // Antes de recibir (y para quien envía): qué prendas llegan con una etiqueta que allá no vale. Después de recibir lo dice «Lo siguiente».
      avisoPrecio={
        loSiguiente
          ? null
          : avisoEtiquetasDeTraslado(conOtroPrecio.size, traslado.ubicacionOrigenNombre, traslado.ubicacionDestinoNombre, esDestino ? "destino" : esOrigen ? "origen" : "otro")
      }
    />
  );
}
