import { Volver } from "@/components/ui/Volver";
import { exigirModulo } from "@/lib/persona-actual";
import { encontrarPorTipo, getSububicaciones } from "@/lib/sububicaciones";
import { getStockPorUbicacion } from "@/lib/inventario-v2";
import { aPrendasBajables, lineasIniciales } from "@/lib/bajada-reglas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { BajarAlPisoForm } from "@/components/BajarAlPisoForm";
import { parsearLineasPrellenadas } from "@/lib/produccion-reglas";
import { idsDeParam } from "@/lib/etiqueta-precio-reglas";

// «Bajar prendas al piso» (ADR-0208, paso 1): Frescura del piso solo mide algo si la bajada se registra al colgar la
// prenda, no al cobrarla. La tienda es siempre la sede activa (quien baja está parada ahí); la lista se arma en el
// navegador y la base se toca una sola vez, al confirmar (`bajar_al_piso`, todo o nada).
// Se llega por el botón «Bajar al piso» de Existencias (Felipe, 2026-09-25): el lateral no tiene entrada propia.
// `?lineas=<variante>:<cantidad>,…` (ADR-0237): lo marcado en Existencias llega ya en la lista, con el mismo formato que
// «Mover mercadería». Solo entra lo que esta tienda puede bajar, y llega «por escanear» (en 0): se baja lo que se lea al
// colgarlo, no lo que se marcó (ADR-0237, actualización 2026-09-26).
// `?camara=1` («Colgar en tandas» del Inicio de Almacén, 2026-10-09): en un celular la cámara se abre al llegar.
// `?tanda=1` («Listo» de la cámara de Existencias, 2026-12-23): sigue la tanda que se acaba de escanear, que viaja en el borrador del aparato;
// `?en_mano=<variante>` abre además la tarjeta de la prenda que esa cámara encontró con el almacén en 0.
// `?envio=<id>` («Bajar al piso» tras llevar una tanda al stock en Recibir, Felipe 2026-11-12): la flecha vuelve a ese envío, no a Existencias.
export default async function BajarAlPisoPage({ searchParams }: { searchParams: Promise<{ lineas?: string; camara?: string; envio?: string; tanda?: string; en_mano?: string }> }) {
  // Se repite la puerta del layout: un layout no vuelve a correr al navegar entre sus hijas.
  const persona = await exigirModulo("existencias");
  const sede = persona.ubicacionEtiqueta;
  // En paralelo: casi siempre es una tienda que separa piso y almacén, y así no se espera dos viajes a la base.
  const [sububicaciones, filas, params] = await Promise.all([getSububicaciones(persona.ubicacionId), getStockPorUbicacion(persona.ubicacionId), searchParams]);
  const prendas = aPrendasBajables(filas);
  const [envio] = idsDeParam(params.envio);
  const separaPisoYAlmacen = encontrarPorTipo(sububicaciones, "piso_venta") !== null && encontrarPorTipo(sububicaciones, "almacen_tienda") !== null;

  return (
    <div className="space-y-6">
      <EncabezadoPagina
        sede={sede}
        titulo="Bajar prendas al piso"
        subtitulo="Escanea cada prenda que vas a colgar. Al final confirmas y queda registrado de una vez."
        // La vuelta común (`Volver`), la flecha junto a la sede, como en Traslados y Conteo (ADR-0220, act. 2026-10-06). Siempre: el layout de
        // esta ruta ya exige el módulo «existencias», así que quien llega aquí puede volver a Existencias (Felipe 2026-10-07).
        volver={envio ? <Volver href={`/recibir/envio/${envio}`} a="Envío" /> : <Volver href="/inventario" a="Existencias" />}
      />

      {separaPisoYAlmacen ? (
        // `key`: si el líder cambia de sede, la lista de la otra tienda no se arrastra a esta.
        <BajarAlPisoForm
          key={persona.ubicacionId}
          ubicacionId={persona.ubicacionId}
          sede={sede}
          prendas={prendas}
          iniciales={lineasIniciales(parsearLineasPrellenadas(params.lineas), prendas)}
          abrirCamara={params.camara === "1"}
          seguirTanda={params.tanda === "1"}
          enManoAlLlegar={idsDeParam(params.en_mano)[0]}
        />
      ) : (
        <p className="nota-cayla">{sede} todavía no separa piso y almacén, así que aquí no hay nada que bajar.</p>
      )}
    </div>
  );
}
