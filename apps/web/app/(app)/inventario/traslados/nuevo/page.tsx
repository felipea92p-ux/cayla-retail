import { requirePersonaActualV2, veModulo } from "@/lib/persona-actual";
import { getUbicaciones } from "@/lib/ubicaciones";
import { getWhatsappDeSedes } from "@/lib/traslados";
import { getStockPorUbicacion } from "@/lib/inventario-v2";
import { MoverMercaderiaFormV2 } from "@/components/MoverMercaderiaFormV2";
import { parsearLineasPrellenadas } from "@/lib/produccion-reglas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { volverDeNuevoTraslado } from "@/lib/traslados-reglas";
import { Store } from "lucide-react";
import { Vacio } from "@/components/ui/Vacio";
import { getPreciosParaEnviar } from "@/lib/precio-taller";
import { destinosDeUnaCaja } from "@/lib/devolucion-taller-reglas";
import { createClient } from "@/lib/supabase/server";
import { leerDatosParaHoja } from "@/lib/guias-remision-lecturas";
import { fechaDeLima } from "@/lib/lucode";

// «Nuevo traslado» (Fase UI 1.1, 2026-09-12). Vive dentro de Traslados desde el 2026-10-03 (ADR-0242 D-4): antes colgaba
// de `/inventario/mover`, el menú marcaba Existencias y la persona creía haber salido de Traslados. `/inventario/mover`
// sigue existiendo solo para redirigir aquí, con todos sus parámetros. La puerta del módulo «traslados» es el
// `layout.tsx` de la carpeta de arriba. Ver `MoverMercaderiaFormV2.tsx` para el porqué el origen no es un campo del
// formulario y el destino sale siempre de `retail.ubicaciones`.
//
// Prellenado desde Resumen (2026-09-17, ADR-0101): `?origen=&destino=&variante=&cantidad=`.
// Resumen solo SUGIERE — el traslado se crea por este mismo formulario, con
// la misma RPC y la misma decisión humana. El origen por URL solo lo respeta
// un líder (puede operar cualquier sede); un integrante siempre despacha
// desde la suya. Todo lo que no calce (destino inexistente, variante sin
// stock movible en el origen) se ignora en silencio y el formulario arranca
// como siempre.
//
// Desde el Taller (ADR-0733, actividad 2): cada modelo que cosió sale con su precio del Taller. La página le dice al formulario qué modelos
// del almacén lo tienen y desde qué orden ponerlo; la línea que no lo tiene lo avisa con «Poner precio», y la base frena igual la caja.
//
// Prellenado desde Producción (2026-09-22, ADR-0133 F8): `?origen=<Taller>&lineas=<variante>:<cantidad>,…` — «Siguiente paso: llevarlas a las tiendas» de una orden
// cerrada. Varias líneas en vez de una; mismas reglas (solo se respeta lo que tiene stock movible en el origen, cada cantidad se topa al stock, y el destino
// lo elige quien traslada). `variante`/`cantidad` (una sola línea) siguen funcionando como antes.
export default async function MoverMercaderiaPage({
  searchParams,
}: {
  searchParams: Promise<{ origen?: string; destino?: string; variante?: string; cantidad?: string; lineas?: string; desde?: string }>;
}) {
  const [persona, params, ubicaciones, whatsapps] = await Promise.all([requirePersonaActualV2(), searchParams, getUbicaciones(), getWhatsappDeSedes()]);

  const origen =
    persona.rol === "lider" && params.origen && ubicaciones.some((u) => u.id === params.origen)
      ? ubicaciones.find((u) => u.id === params.origen)!
      : { id: persona.ubicacionId, nombre: persona.ubicacionEtiqueta };

  const esTaller = ubicaciones.find((u) => u.id === origen.id)?.tipo === "taller";
  // Lo que la hoja de la guía de remisión necesita para abrirse al enviar (ADR-0748). Si no se puede leer, el traslado sale igual y la guía
  // queda a un botón: la guía es un apoyo, nunca una puerta.
  const [stockOrigen, preciosTaller, paraGuia] = await Promise.all([
    getStockPorUbicacion(origen.id),
    esTaller ? getPreciosParaEnviar(origen.id) : Promise.resolve(null),
    createClient()
      .then(leerDatosParaHoja)
      .catch(() => null), // relleno-a-proposito: sin los datos de la guía, el traslado sale igual y la guía queda en su botón
  ]);
  // Cada destino trae su WhatsApp (o null) para avisarle, tras enviar, que salió una caja (`TrasladoEnviado`).
  // Una tienda no le manda una caja común al Taller: le devuelve con «Devolver al Taller» (ADR-0738, 7c). La base la frena igual.
  const destinos = destinosDeUnaCaja(ubicaciones, { id: origen.id, tipo: esTaller ? "taller" : "tienda" }).map((u) => ({ ...u, whatsapp: whatsapps.get(u.id) ?? null }));

  // `transferir()` sale del almacén de tienda, nunca del piso (mandar
  // mercadería a otra sede no debe tocar lo que la clienta ve hoy) —
  // 20260914210000_inventario_piso_almacen.sql. El tope que ve el
  // formulario tiene que ser ese mismo número, o dejaría pasar cantidades
  // que el RPC va a rechazar. En una ubicación sin piso/almacén (Taller,
  // `f.almacen === null`), el tope sigue siendo el total, como siempre. En ambos casos solo cuenta
  // lo DISPONIBLE: lo apartado para una clienta tampoco se puede mover (ADR-0141).
  const variantesMovibles = stockOrigen
    .map((f) => ({
      varianteId: f.varianteId,
      sku: f.sku,
      referencia: f.referencia,
      talla: f.talla,
      color: f.color,
      cantidad: f.almacenDisponible ?? f.disponible,
    }))
    .filter((v) => v.cantidad > 0);

  // Si la sugerencia venía con un origen que esta persona no puede usar (un
  // integrante siempre despacha desde su sede), no se prellena NADA: sin esto
  // el destino "su propia sede" caería en silencio al primero de la lista y la
  // sugerencia quedaría invertida.
  const prellenar = !params.origen || params.origen === origen.id;
  const destinoInicialId = prellenar && params.destino && destinos.some((d) => d.id === params.destino) ? params.destino : undefined;
  const cantidadPedida = Number(params.cantidad);
  const lineaInicial =
    prellenar && params.variante && variantesMovibles.some((v) => v.varianteId === params.variante)
      ? { varianteId: params.variante, cantidad: Number.isInteger(cantidadPedida) && cantidadPedida > 0 ? cantidadPedida : 1 }
      : undefined;
  const lineasIniciales = prellenar
    ? parsearLineasPrellenadas(params.lineas)
        .filter((l) => variantesMovibles.some((v) => v.varianteId === l.varianteId))
        .map((l) => ({ varianteId: l.varianteId, cantidad: Math.min(l.cantidad, variantesMovibles.find((v) => v.varianteId === l.varianteId)?.cantidad ?? l.cantidad) }))
    : [];

  return (
    <div className="space-y-6">
      {/* «Nuevo traslado», como el botón que trae hasta acá y como «Traslado 12» en el detalle (hallazgo 16): antes
          decía «Mover mercadería» y una frase de programador. La vuelta a Traslados es la flecha junto a la sede (ADR-0220, act. 2026-10-06). */}
      <EncabezadoPagina
        sede={origen.nombre}
        titulo="Nuevo traslado"
        subtitulo="Las prendas salen de tu almacén al enviar y entran a la otra sede cuando las cuentan al recibirlas."
        // La vuelta dice adónde va: a Existencias si vino de ahí (`?desde=existencias`), a Traslados si no.
        volver={<Volver {...volverDeNuevoTraslado(params.desde, veModulo(persona, "existencias"))} />}
      />

      {destinos.length === 0 ? (
        <div className="card-cayla">
          <Vacio icono={<Store />} titulo="No hay otra sede todavía">
            Un traslado necesita al menos dos sedes registradas.
          </Vacio>
        </div>
      ) : (
        <MoverMercaderiaFormV2
          origenId={origen.id}
          origenEtiqueta={origen.nombre}
          destinos={destinos}
          variantes={variantesMovibles}
          destinoInicialId={destinoInicialId}
          lineaInicial={lineaInicial}
          lineasIniciales={lineasIniciales}
          preciosTaller={preciosTaller}
          paraGuia={paraGuia ? { ...paraGuia, hoy: fechaDeLima() } : null}
        />
      )}
    </div>
  );
}
