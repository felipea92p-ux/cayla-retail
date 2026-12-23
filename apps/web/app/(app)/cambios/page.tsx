import { Banknote, CalendarDays, RefreshCw } from "lucide-react";
import { requirePersonaActualV2 } from "@/lib/persona-actual";
import { getVentasRecientes } from "@/lib/ventas-v2";
import { getCatalogoParaOfrecer } from "@/lib/catalogo-v2";
import { getPreciosDeLasTiendas, getPreciosPorSede } from "@/lib/precios-sede-datos";
import { getDisponibleEnSede, leerStockDeLasSedes } from "@/lib/inventario-v2";
import { apartadoEnPiso } from "@/lib/vender-stock-local";
import { getUbicaciones } from "@/lib/ubicaciones";
import { getCajaAbierta } from "@/lib/caja";
import { agruparStockPorSede } from "@/lib/stock-por-sede";
import { getEstadisticasCambios, getTallasQueNoCalzan } from "@/lib/cambios-estadisticas";
import { exigir } from "@/lib/resultado";
import { createClient } from "@/lib/supabase/server";
import { CambiosPanel } from "@/components/CambiosPanel";
import { TrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import { claveDeCambios } from "@/lib/cambios-cambio-de-sede";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { ResumenSede } from "@/components/ui/ResumenSede";

// Cambio de talla/color (Prioridad 1, 2026-09-12; rediseño completo 2026-09-18). El
// modelo vive en supabase/migrations/0007_cambios.sql y
// 20260919000100_cambios_motivo_y_estado_de_prenda.sql; la pantalla, en CambiosPanel.
export default async function CambiosPage({ searchParams }: { searchParams: Promise<{ q?: string; todas?: string; item?: string }> }) {
  const persona = await requirePersonaActualV2();
  // `item`: llegar desde Devoluciones con «Cambiar por otra prenda» (R-37) abre el flujo
  // sobre esa prenda exacta.
  const { q, todas, item } = await searchParams;
  const esLider = persona.rol === "lider";
  // Solo un líder ve otras sedes (RLS de ventas): a una integrante, "todas" no le
  // traería nada y la pantalla mentiría diciendo "no encontramos".
  const todasLasSedes = esLider && todas === "1";
  // Mismas lecturas de stock que Vender (vender/page.tsx): el piso de ESTA ubicación
  // decide qué se puede entregar (`registrar_cambio` rechaza lo que no está), y
  // `fn_stock_por_sede` dice dónde más hay cuando aquí no queda la talla.
  const supabase = await createClient();
  const [lineas, catalogo, stock, resStockSedes, ubicaciones, estadisticas, tallasQueNoCalzan, caja, preciosSede, resAceptaQr, resEmiteComprobantes, resVariosMedios] = await Promise.all([
    getVentasRecientes(persona.ubicacionId, { busqueda: q, todasLasSedes, ventaItemId: item }),
    // Lo que se ofrece AQUÍ (ADR-0505): sin las prendas de CLAURE fuera de Lima.
    getCatalogoParaOfrecer(persona.ubicacionId),
    getDisponibleEnSede(persona.ubicacionId),
    leerStockDeLasSedes(),
    getUbicaciones(),
    getEstadisticasCambios(persona.ubicacionId),
    esLider ? getTallasQueNoCalzan() : Promise.resolve([]),
    getCajaAbierta(persona.ubicacionId),
    // Precios propios de las tiendas (Felipe 2026-10-09; 2026-10-10): otra prenda se cobra al de ESTA tienda; otra talla o color de
    // la misma, al de la tienda donde se compró (`fn_precio_para_cambio`).
    getPreciosDeLasTiendas(),
    // ¿La base ya acepta el QR como medio de la diferencia? (20261021184000). Si la función no existe todavía, el error deja el combo con
    // los cinco medios de siempre: nunca ofrece algo que la base rechazaría.
    supabase.rpc("fn_acepta_qr_en_cambios"),
    // ¿La base ya emite los comprobantes de un cambio con diferencia? (ADR-0671, 20261116213000). Sin la función, la pantalla sigue como
    // antes: no manda el cliente del comprobante nuevo (la base vieja rechazaría el cambio entero) ni promete ningún documento.
    supabase.rpc("fn_cambio_emite_comprobantes"),
    // ¿La base ya guarda la diferencia partida entre varios medios? (ADR-0753, 20261222232000). Sin la función, se elige uno solo, como antes.
    supabase.rpc("fn_cambio_acepta_varios_medios"),
  ]);
  const aceptaQr = resAceptaQr.data === true;
  const emiteComprobantes = resEmiteComprobantes.data === true;
  const aceptaVariosMedios = resVariosMedios.data === true;
  // Una venta de una tienda que ya cerró puede conservar su precio propio y la base lo usa (`fn_precio_para_cambio`): se leen también
  // los de las tiendas de las ventas listadas que no están entre las abiertas.
  const sinLeer = [...new Set(lineas.map((l) => l.ubicacionVentaId).filter((id): id is string => !!id && !(id in preciosSede.porSede)))];
  const porSede = sinLeer.length > 0 ? { ...preciosSede.porSede, ...(await getPreciosPorSede(sinLeer)) } : preciosSede.porSede;
  const preciosAqui = porSede[persona.ubicacionId] ?? {};
  const preciosPorTiendaDe = (varianteId: string) => {
    const out: Record<string, number> = {};
    for (const [sede, precios] of Object.entries(porSede)) if (precios[varianteId] !== undefined) out[sede] = precios[varianteId];
    return out;
  };
  // Lo que se entrega a cambio sale del piso y solo puede ser lo DISPONIBLE: lo apartado para otra
  // clienta no se ofrece (ADR-0141).
  const stockAquiPorVariante = new Map([...stock].map(([id, c]) => [id, c.pisoDisponible ?? c.disponible]));
  // Lo apartado en ese mismo piso: con él, una talla sin nada libre dice «apartada para un cliente» y no «no queda».
  const apartadoAquiPorVariante = new Map([...stock].map(([id, c]) => [id, apartadoEnPiso(c)]));
  const stockPorSede = agruparStockPorSede(exigir(resStockSedes, "el stock de las sedes"), ubicaciones, persona.ubicacionId);

  return (
    <div className="space-y-7">
      {/* El cambio a medio armar es de su sede (Felipe, 2026-10-11): el selector de la cabecera cambia de sede con `router.refresh()`,
          sin cambiar la ruta. El panel lleva la sede en su key y `TrabajoPorSede`, que no cambia con la sede, guarda el cambio de la que
          se deja para retomarlo al volver. */}
      <TrabajoPorSede key="cambios" ubicacionId={persona.ubicacionId}>
        <CambiosPanel
          key={claveDeCambios(persona.ubicacionId)}
          cabecera={
            <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo="Cambios" subtitulo="Gestiona cambios de prendas de manera rápida y segura.">
              {/* Tres cifras chicas, no un tablero: acompañan al título sin competir con él. Son de
                  ESTA sede —lo dice la línea de arriba del título—, cada cifra centrada sobre su
                  etiqueta. */}
              <ResumenSede
                sede={persona.ubicacionEtiqueta}
                cifras={[
                  { valor: estadisticas.cambiosHoy, etiqueta: "Cambios hoy", icono: RefreshCw },
                  { valor: estadisticas.cambiosMes, etiqueta: "Este mes", icono: CalendarDays },
                  { valor: estadisticas.valorMes, formato: "soles", etiqueta: "Valor cambiado", icono: Banknote },
                ]}
              />
            </EncabezadoPagina>
          }
          lineas={lineas}
          busqueda={q?.trim() ?? ""}
          todasLasSedes={todasLasSedes}
          puedeVerTodas={esLider}
          sede={persona.ubicacionEtiqueta}
          ubicacionId={persona.ubicacionId}
          colaboradora={persona.nombre}
          cajaAbierta={caja !== null}
          aceptaQr={aceptaQr}
          aceptaVariosMedios={aceptaVariosMedios}
          emiteComprobantes={emiteComprobantes}
          tallasQueNoCalzan={tallasQueNoCalzan}
          abrirItemId={item}
          sedes={ubicaciones.map((u) => ({ id: u.id, nombre: u.nombre }))}
          catalogo={catalogo
            .filter((v) => v.activo)
            .map((v) => ({
              varianteId: v.varianteId,
              productoId: v.productoId,
              sku: v.sku,
              codigo: v.codigo,
              referencia: v.referencia,
              talla: v.talla,
              color: v.color,
              colorHex: v.colorHex,
              fotoUrl: v.fotoUrl,
              precio: preciosAqui[v.varianteId] ?? v.precio,
              precioPrenda: v.precio,
              preciosPorTienda: preciosPorTiendaDe(v.varianteId),
              stockAqui: stockAquiPorVariante.get(v.varianteId) ?? 0,
              apartadoAqui: apartadoAquiPorVariante.get(v.varianteId) ?? 0,
              stockOtrasSedes: stockPorSede.get(v.varianteId)?.otrasSedes ?? [],
              codigosBarras: v.codigosBarras,
            }))}
        />
      </TrabajoPorSede>
    </div>
  );
}
