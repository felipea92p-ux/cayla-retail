import "server-only";
import { createClient } from "@/lib/supabase/server";
import { aPrendasBajables } from "@/lib/bajada-reglas";
import { getCatalogo, type VarianteCatalogo } from "@/lib/catalogo-v2";
import { leerTrasladosSinGuia } from "@/lib/guias-remision-lecturas";
import { getStockPorUbicacion } from "@/lib/inventario-v2";
import { prendasConOtroPrecio } from "@/lib/precio-sede-reglas";
import { getPreciosDelTraslado } from "@/lib/precio-taller";
import { getPreciosPorSede } from "@/lib/precios-sede-datos";
import { getSububicaciones, type Sububicacion } from "@/lib/sububicaciones";
import { getFirmaRecepcion, getSedesDelTraslado, getTrasladoDetalle, getWhatsappDeSedes, type AparienciaDeLineas } from "@/lib/traslados";
import { getBilleteraDeLaSede, getCodigosDeSede } from "@/lib/traslados-billetera";
import { loSiguienteDeLaRecepcion, type DestinoRecepcion } from "@/lib/traslados-recepcion-reglas";
import { getUbicaciones } from "@/lib/ubicaciones";

// Lo que Traslados le pide a la base al abrirse (ADR-0764): la billetera (el marco de `(billetera)/layout.tsx`) y el pase grande de un
// traslado (`EscenarioPase`). Vive aquí para poder CONTARLO: la prueba (`traslados-carga.test.ts`) corre estas funciones contra una base
// de mentira y falla si la pantalla vuelve a pedir de más o a poner en fila lo que no depende.
//
// LO QUE CAMBIÓ. Medido con esa prueba, para un líder en una tienda con una caja en camino: de 23 consultas en 6 rondas a 22 en 4.
// Traslados casi no repetía lecturas; lo que tenía eran esperas en fila.
//  · El color y la foto de cada prenda del pase salen del catálogo, que el pase ya lee para escanear: una consulta y una ronda menos.
//  · Los lugares de la sede destino y los precios propios de las dos sedes se piden apenas se sabe de qué sedes es el traslado, a la
//    par de sus prendas: antes esperaban a que terminara el detalle entero (tres rondas).
//  · Quién revisó cada sobrante se pregunta a la par del color y la foto (antes, después).
//  · Lo contado de más por revisar (`fn_sobrantes_por_revisar`) se comparte con el contador del menú: en una carga completa de la
//    página eran dos idas a la base por lo mismo.
//
// LO QUE NO CAMBIA: qué lectura tumba el pase y cuál no. El traslado, sus prendas, sus nombres y el catálogo se siguen exigiendo; los
// lugares, los precios, la firma, el WhatsApp, lo que vale al precio del Taller y el color y la foto siguen siendo de apoyo.

/** La billetera y lo demás de la cabecera de Traslados (el layout). Las tres lecturas no dependen entre sí: van a la vez. */
export async function cargarBilleteraDeTraslados(ubicacionId: string, puedeCerrarDiferencia: boolean) {
  const supabase = await createClient();
  const [billetera, ubicaciones, sinGuia] = await Promise.all([
    getBilleteraDeLaSede(ubicacionId, puedeCerrarDiferencia),
    getUbicaciones(),
    // Los traslados que salieron sin su guía de remisión (ADR-0745). Si la lectura falla (la función todavía no está en la base), no hay aviso
    // y Traslados sigue como siempre: la guía es un apoyo, nunca una puerta.
    leerTrasladosSinGuia(supabase).catch(() => ({ traslados: [], error: null })), // relleno-a-proposito: sin la lectura de guías pendientes no se dibuja el aviso y Traslados sigue igual
  ]);
  return { billetera, ubicaciones, sinGuia };
}

/** Los lugares de la sede destino. Solo sirven para preguntar «¿piso de venta o almacén?» y decir dónde quedó lo recibido: si la
 *  lectura falla, no se pregunta (la base deja lo recibido en su lugar de siempre) y el pase sigue en pie. */
async function sububicacionesDe(ubicacionId: string): Promise<Sububicacion[]> {
  try {
    return await getSububicaciones(ubicacionId);
  } catch (e) {
    console.error("Traslado: lugares de la sede destino:", e);
    return [];
  }
}

/** Las prendas que HOY siguen en el almacén de la sede y se pueden bajar. Si la lectura falla, `undefined`: «Lo siguiente» se
 *  ofrece como si todo siguiera ahí y la pantalla de bajar descarta lo que no se pueda. */
async function prendasEnElAlmacen(ubicacionId: string): Promise<ReadonlySet<string> | undefined> {
  try {
    const prendas = aPrendasBajables(await getStockPorUbicacion(ubicacionId));
    return new Set(prendas.filter((p) => p.almacenDisponible > 0).map((p) => p.varianteId));
  } catch (e) {
    console.error("Traslado: lo que sigue en el almacén:", e);
    return undefined;
  }
}

/** El color y la foto de unas prendas, tomados del catálogo ya leído: lo mismo que `getAparienciaVariantes` (`colores.hex` y la foto
 *  principal del producto), sin otra consulta. Una prenda que no está en el catálogo no entra, y su celda cae al nombre del color. */
function aparienciaDelCatalogo(catalogo: readonly VarianteCatalogo[], varianteIds: readonly string[]): AparienciaDeLineas {
  const pedidas = new Set(varianteIds);
  return new Map(catalogo.filter((v) => pedidas.has(v.varianteId)).map((v) => [v.varianteId, { colorHex: v.colorHex, fotoUrl: v.fotoPrincipal ?? null }] as const));
}

/**
 * El pase grande de un traslado (ADR-0355): el traslado, el catálogo para escanear, la firma de quien recibe, dónde se puede dejar lo
 * recibido, los precios de las dos sedes y «Lo siguiente». `null` si el traslado no existe o esa cuenta no lo ve.
 */
export async function cargarPaseDeTraslado(id: string, q: { ubicacionId: string; terminal: boolean; veExistencias: boolean }) {
  // Todo sale en la MISMA ronda salvo lo que se dice en su línea. Las promesas se crean juntas y se esperan juntas: ningún `await` en medio.
  const catalogoP = getCatalogo();
  // De qué sedes es el traslado (su fila). Con eso ya se piden los lugares de la sede destino y los precios propios de las dos, sin
  // esperar las prendas: solo dependen de la fila. Sin traslado no se pide nada (la página responde «no existe»).
  const deLasSedesP = getSedesDelTraslado(id).then((sedes) =>
    sedes
      ? Promise.all([
          sububicacionesDe(sedes.destinoId),
          // Precio propio de cada tienda (Felipe 2026-10-09): una prenda que vale distinto en destino llega con la etiqueta de origen.
          getPreciosPorSede([sedes.origenId, sedes.destinoId]),
        ])
      : null,
  );
  const [traslado, catalogo, firmaVigente, codigo, whatsapps, preciosTaller, deLasSedes] = await Promise.all([
    getTrasladoDetalle(id, { apariencia: async (varianteIds) => aparienciaDelCatalogo(await catalogoP, varianteIds) }),
    catalogoP,
    q.terminal ? getFirmaRecepcion(id) : Promise.resolve(null),
    getCodigosDeSede(),
    getWhatsappDeSedes(),
    // Lo que vale la caja al precio del Taller (ADR-0733, act. 2): la base decide si sale del Taller y si quien mira lo ve.
    getPreciosDelTraslado(id),
    deLasSedesP,
  ]);
  if (!traslado || !deLasSedes) return null;
  const [sububicaciones, preciosSede] = deLasSedes;
  const ahoraIso = new Date().toISOString();
  const esDestino = q.ubicacionId === traslado.ubicacionDestinoId;

  const tipoRecibido = sububicaciones.find((s) => s.id === traslado.sububicacionDestinoId)?.tipo;
  const lugarRecibido: DestinoRecepcion = tipoRecibido === "piso_venta" || tipoRecibido === "almacen_tienda" ? tipoRecibido : null;
  const generales = new Map(catalogo.map((v) => [v.varianteId, v.precio]));
  const conOtroPrecio = new Set(
    prendasConOtroPrecio(
      traslado.lineas.map((l) => l.varianteId),
      generales,
      preciosSede[traslado.ubicacionOrigenId],
      preciosSede[traslado.ubicacionDestinoId],
    ),
  );
  const entradaDeLoSiguiente = {
    esDestino,
    lugarRecibido,
    lineas: traslado.lineas,
    trasladoId: traslado.id,
    ultimoIngresoIso: traslado.cerradoEn ?? traslado.confirmadoEn,
    ahoraIso,
    veExistencias: q.veExistencias,
    sede: traslado.ubicacionDestinoNombre,
    conOtroPrecio: traslado.lineas.filter((l) => l.ingresado && (l.cantidadRecibida ?? 0) > 0 && conOtroPrecio.has(l.varianteId)).length,
  };
  let loSiguiente = loSiguienteDeLaRecepcion(entradaDeLoSiguiente);
  // Solo si «Lo siguiente» ofrece bajar al piso: qué sigue en el almacén. Depende de todo lo anterior.
  if (loSiguiente?.acciones.some((a) => a.clave === "bajar")) {
    loSiguiente = loSiguienteDeLaRecepcion({ ...entradaDeLoSiguiente, bajables: await prendasEnElAlmacen(q.ubicacionId) });
  }
  return { traslado, catalogo, firmaVigente, codigo, whatsapps, preciosTaller, sububicaciones, lugarRecibido, conOtroPrecio, loSiguiente, ahoraIso, esDestino };
}
