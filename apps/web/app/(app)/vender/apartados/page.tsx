import { Suspense } from "react";
import { puede, requirePersonaActualV2, veModulo } from "@/lib/persona-actual";
import { getCatalogoParaOfrecer } from "@/lib/catalogo-v2";
import { getPreciosPorSede } from "@/lib/precios-sede-datos";
import { getCajaAbierta } from "@/lib/caja";
import { getDisponibleEnSede, leerStockDeLasSedes } from "@/lib/inventario-v2";
import { getUbicaciones } from "@/lib/ubicaciones";
import { agruparStockPorSede, nombreCortoSede } from "@/lib/stock-por-sede";
import { getApartadosDeTienda } from "@/lib/separaciones";
import { getCanalesDeLaCuenta } from "@/lib/canales-venta";
import { hoyLima } from "@/lib/fechas-lima";
import { PERIODO_DE_FABRICA, rangoDelPeriodo } from "@/lib/historial-apartados-reglas";
import { createClient } from "@/lib/supabase/server";
import { leerCampanasVigentes, leerOfertasDeGrupoVigentes, leerOfertasDeMontoVigentes } from "@/lib/campanas-vigentes";
import { ApartadosPanel } from "@/components/apartados/ApartadosPanel";
import { TrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import type { PrendaApartable } from "@/components/apartados/ApartarVista";
import { leerPrendasDeUrl } from "@/lib/apartar-desde-ticket";
import { ofertasDeGrupoDeFilas } from "@/lib/ofertas-de-grupo";

/**
 * Apartados (ADR-0166): la clienta aparta prendas con un adelanto, las recoge pagando el saldo, o vencen y se le
 * devuelve el adelanto. Vive en Ventas junto al Punto de venta y usa su misma forma (hoja, panel de cobro, modales).
 * Solo tiendas: el adelanto entra a una caja y la prenda se guarda en el piso de una tienda.
 */
export default async function ApartadosPage({ searchParams }: { searchParams: Promise<{ prendas?: string; abrir?: string }> }) {
  // «Apartar» desde el ticket del Punto de venta: las prendas ya elegidas llegan en la dirección (`lib/apartar-desde-ticket.ts`).
  // `abrir=<id>`: un apartado concreto, desde su movimiento en Movimientos (ADR-0241).
  const { prendas, abrir } = await searchParams;
  return (
    <Suspense fallback={null}>
      <Apartados desdeTicket={prendas ?? null} abrir={abrir ?? null} />
    </Suspense>
  );
}

async function Apartados({ desdeTicket, abrir }: { desdeTicket: string | null; abrir: string | null }) {
  const persona = await requirePersonaActualV2();
  if (persona.ubicacionTipo !== "tienda") {
    return (
      <p className="card-cayla mx-auto mt-10 max-w-md px-6 py-8 text-center text-sm text-tinta/70">
        Los apartados se hacen en una tienda. Cambia a una tienda desde el selector de arriba.
      </p>
    );
  }

  const supabase = await createClient();
  // «Llevar varias y pagar menos» (ADR-0655, parte 4): la oferta de grupo de hoy por prenda, como en la caja. Secundaria como las campañas:
  // si no carga (o la función todavía no está), se aparta sin grupos y `separar_prendas` exige lo que corresponda.
  const cargaOfertasGrupo = leerOfertasDeGrupoVigentes(supabase, persona.ubicacionId);
  // «Gastar un monto y ahorrar» (actividad 8): los montos de hoy, con sus escalones. Igual de secundarios.
  const cargaOfertasMonto = leerOfertasDeMontoVigentes(supabase, persona.ubicacionId);
  const [datos, variantes, caja, stockAqui, resCampanas, resStockSedes, ubicaciones, resRedondeo, preciosSede, canales, resOfertasGrupo, resOfertasMonto, resPartida] = await Promise.all([
    // El Historial abre en los últimos 30 días de lo cerrado (Felipe 2026-10-10); lo abierto sale siempre.
    getApartadosDeTienda(persona.ubicacionId, { desde: rangoDelPeriodo(PERIODO_DE_FABRICA, hoyLima()).desde ?? undefined, abrir }),
    // Lo que se ofrece AQUÍ (ADR-0505): sin las prendas de CLAURE fuera de Lima.
    getCatalogoParaOfrecer(persona.ubicacionId),
    getCajaAbierta(persona.ubicacionId),
    getDisponibleEnSede(persona.ubicacionId),
    leerCampanasVigentes(supabase, persona.ubicacionId),
    // «¿Dónde más hay?» para lo que aquí no tiene disponible (misma lectura que el Punto de venta). Es secundario:
    // si falla, el buscador sigue funcionando sin esa línea.
    leerStockDeLasSedes(),
    getUbicaciones(),
    // ¿La base ya recibe el redondeo del efectivo a S/ 0.10, hacia abajo, al entregar el saldo? (20261003135000 y 20261003140000, ADR-0311).
    // Si la función no existe todavía, o dice false, la entrega cobra exacto como siempre: nunca se ofrece algo que la base rechazaría.
    supabase.rpc("fn_acepta_redondeo_efectivo"),
    // Precio propio de esta tienda (Felipe 2026-10-09): el apartado se separa a ese precio (`separar_prendas`).
    getPreciosPorSede([persona.ubicacionId]),
    // ADR-0607: los canales que opera esta cuenta; con solo la tienda, Apartar queda como siempre.
    getCanalesDeLaCuenta(),
    cargaOfertasGrupo,
    cargaOfertasMonto,
    // El aviso de sede (ADR-0720, act. 2026-11-28): la tienda donde TRABAJA quien aparta, para preguntarle «¿Estás en …?» si eligió otra.
    // No es `persona.sedePropiaId`: a un líder sin sede el marco le da la primera tienda de relleno. Si la función todavía no está en esa
    // base (o no responde), su error se lee como «no se sabe» y Apartar no pregunta: nada más depende de ella.
    supabase.rpc("fn_mi_sede_de_partida"),
  ]);
  const preciosAqui = preciosSede[persona.ubicacionId] ?? {};
  const tiendaPropia = !resPartida.error && resPartida.data ? ubicaciones.find((u) => u.id === resPartida.data) : undefined;
  const ofertasGrupo = resOfertasGrupo.error ? {} : ofertasDeGrupoDeFilas(resOfertasGrupo.data);
  const filasMonto = resOfertasMonto.error ? [] : (resOfertasMonto.data ?? []);

  if (!datos.instalado) {
    return (
      <div className="card-cayla mx-auto mt-10 max-w-lg px-6 py-8 text-center">
        <p className="font-display text-2xl text-tinta">Apartados todavía no está activado</p>
        <p className="mt-2 text-sm text-tinta/70">
          Falta aplicar su migración en esta base de datos (ADR-0166). Mientras tanto no se puede apartar desde aquí.
        </p>
      </div>
    );
  }

  // Lo que se puede apartar es lo DISPONIBLE en el piso (ADR-0141): lo ya apartado para otra clienta no se ofrece.
  const piso = new Map([...stockAqui].map(([id, c]) => [id, c.pisoDisponible ?? c.disponible]));
  const almacen = new Map([...stockAqui].map(([id, c]) => [id, c.almacenDisponible ?? 0]));
  const otrasSedes = resStockSedes.error ? new Map() : agruparStockPorSede(resStockSedes.data ?? [], ubicaciones, persona.ubicacionId);
  const campana = new Map((resCampanas.data ?? []).map((c) => [c.variante_id, { etiquetaId: c.etiqueta_id, nombre: c.etiqueta_nombre, pct: Number(c.descuento_pct) }]));
  const prendas: PrendaApartable[] = variantes
    .filter((v) => v.activo)
    .map((v) => ({
      varianteId: v.varianteId,
      sku: v.sku,
      codigo: v.codigo,
      referencia: v.referencia,
      talla: v.talla,
      color: v.color,
      // El color de la prenda: es el fondo de su miniatura cuando no tiene foto (`FotoPrenda`, ADR-0333). Vender ya lo traía.
      colorHex: v.colorHex ?? null,
      categoria: v.categoria,
      categoriaPrefijo: v.categoriaPrefijo ?? null,
      categoriaFamilia: v.categoriaFamilia ?? null,
      marca: v.marca,
      precio: preciosAqui[v.varianteId] ?? v.precio,
      campana: campana.get(v.varianteId) ?? null,
      ofertaGrupo: ofertasGrupo[v.varianteId] ?? null,
      fotoUrl: v.fotoUrl,
      codigosBarras: v.codigosBarras,
      stockAqui: piso.get(v.varianteId) ?? 0,
      almacenAqui: almacen.get(v.varianteId) ?? 0,
      stockOtrasSedes: otrasSedes.get(v.varianteId)?.otrasSedes ?? [],
    }));

  return (
    // El apartado a medio armar es de su sede (Felipe, 2026-10-11): el selector de la cabecera cambia de sede con `router.refresh()`,
    // sin cambiar la ruta. Apartar lleva la sede en su key (`claveDelApartado`) y `TrabajoPorSede`, que no cambia con la sede, guarda
    // lo armado en la que se deja para retomarlo al volver.
    <TrabajoPorSede key="apartados" ubicacionId={persona.ubicacionId}>
      <ApartadosPanel
        ubicacionId={persona.ubicacionId}
        ubicacionEtiqueta={persona.ubicacionEtiqueta}
        abrir={abrir}
        hoy={hoyLima()}
        cajaAbierta={caja !== null}
        puedeGestionar={puede(persona, "gestionarCaja")}
        prendas={prendas}
        filasMonto={filasMonto}
        apartados={datos.apartados}
        hayMas={datos.hayMas}
        avisos={datos.avisos}
        apagadas={datos.apagadas}
        // Buscar la ficha de la clienta es del módulo «Clientas» (ADR-0249, 2026-09-28): la base se lo rechaza a quien no lo tiene.
        veClientas={veModulo(persona, "clientas")}
        pedidos={datos.pedidos}
        // Las otras TIENDAS, con el nombre corto que usa «¿dónde más hay?» (AQP, LIM…): así se pide a la que la tiene.
        tiendas={ubicaciones.filter((u) => u.tipo === "tienda" && u.id !== persona.ubicacionId).map((u) => ({ id: u.id, nombre: nombreCortoSede(u.nombre) }))}
        esLider={persona.rol === "lider"}
        lineasDesdeTicket={leerPrendasDeUrl(desdeTicket)}
        redondeoEfectivo={resRedondeo.data === true}
        canales={canales}
        sedePropia={tiendaPropia ? { id: tiendaPropia.id, nombre: tiendaPropia.nombre } : null}
        personaId={persona.personaId}
      />
    </TrabajoPorSede>
  );
}
