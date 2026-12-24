import { puede, requirePersonaActualV2, veModulo, type PersonaActualV2 } from "@/lib/persona-actual";
import { getCajaAbiertaSinNombre, type CajaAbiertaSinNombre } from "@/lib/caja";
import { cargarCajaAbierta, cargarCajaCerrada } from "@/lib/caja-carga";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { BotonHistorialCierres } from "@/components/caja/BotonHistorialCierres";
import { AbrirCajaPantalla } from "@/components/caja/AbrirCajaPantalla";
import { CajaAbiertaPanel } from "@/components/CajaAbiertaPanel";

// Prioridad 1 (2026-09-12): Caja/POS. Sin caja abierta, la única acción
// posible es abrirla — `registrar_venta` la exige (0008_caja_y_pagos.sql),
// así que ofrecer otra cosa acá sería un enlace que la RPC igual rechazaría.
//
// Lo que esta pantalla le pide a la base vive en `lib/caja-carga.ts` (ADR-0764): aquí solo se decide qué se dibuja.
export default async function CajaPage({ searchParams }: { searchParams: Promise<{ cerrar?: string }> }) {
  const persona = await requirePersonaActualV2();
  // `?cerrar=1`: se llegó desde «Cerrar caja» del recordatorio de cierre (ADR-0305) y el cierre sale ya abierto.
  const abrirCierre = (await searchParams).cerrar === "1";
  // Solo la fila de la caja: con su `id` ya se puede pedir todo lo demás, sin esperar el nombre de quien la abrió.
  const abierta = await getCajaAbiertaSinNombre(persona.ubicacionId);
  // Sin caja: el último cierre, lo vendido ayer, la meta de hoy y la hora de cierre (`cargarCajaCerrada`).
  const cerrada = abierta ? null : await cargarCajaCerrada(persona.ubicacionId);

  return (
    // `/caja` va a todo el ancho (AppShell), con la caja abierta y también cerrada: «Abrir caja» llena la pantalla (2026-11-03).
    <div className="space-y-6">
      {/* Sin caja: la misma cabecera de Cambios (`EncabezadoPagina`), con «Historial de cierres» como su acción (un botón a la
          vista desde el 2026-10-08: el enlace gris no se notaba). Abre el MISMO modal por mes que con la caja abierta (Felipe
          2026-11-08); los últimos 7 cierres de la sede lo dibujan al instante mientras llega el mes. Con caja, la cabecera la trae
          el propio tablero (necesita el estado de sus modales). */}
      {cerrada && (
        <EncabezadoPagina
          sede={persona.ubicacionEtiqueta}
          titulo="Caja"
          subtitulo="Cuenta el cajón y abre la caja para vender."
          acciones={
            <BotonHistorialCierres cierres={cerrada.cierresRecientes} ubicacionId={persona.ubicacionId} ubicacionNombre={persona.ubicacionEtiqueta} />
          }
        />
      )}

      {/* Abrir/cerrar caja cambia de componente entero (formulario ↔ panel), así que
          React ya lo remonta solo — `anim-sube` no necesita `key` para retriggerse,
          entra de nuevo cada vez que este `router.refresh()` cambia de rama. */}
      {abierta ? (
        <CajaConDatos abierta={abierta} persona={persona} abrirCierre={abrirCierre} />
      ) : (
        cerrada && (
          <AbrirCajaPantalla
            ubicacionId={persona.ubicacionId}
            ubicacionEtiqueta={persona.ubicacionEtiqueta}
            ultimo={cerrada.ultimoCierre}
            recientes={cerrada.cierresRecientes}
            ayer={cerrada.ayer}
            meta={cerrada.meta}
            horaCierre={cerrada.horaCierre}
            puedeVender={veModulo(persona, "vender")}
          />
        )
      )}
    </div>
  );
}

async function CajaConDatos({ abierta, persona, abrirCierre }: { abierta: CajaAbiertaSinNombre; persona: PersonaActualV2; abrirCierre: boolean }) {
  const puedeCerrar = puede(persona, "gestionarCaja");
  const d = await cargarCajaAbierta(abierta, {
    cerrarCaja: puedeCerrar,
    registrarGastos: puede(persona, "registrarGastos"),
    apartados: veModulo(persona, "apartados"),
    cambios: veModulo(persona, "cambios"),
    devoluciones: veModulo(persona, "devoluciones"),
    traslados: veModulo(persona, "traslados"),
    facturar: puede(persona, "facturar"),
    ajustarInventario: puede(persona, "ajustarInventario"),
  });

  return (
    <CajaAbiertaPanel
      abrirCierre={abrirCierre}
      ubicacionNombre={persona.ubicacionEtiqueta}
      personaNombre={persona.nombre}
      personaRol={persona.rol}
      puedeCerrar={puedeCerrar}
      caja={d.caja}
      resumen={d.resumen}
      movimientos={d.movimientos}
      posventa={d.posventa}
      series={d.series}
      ventasDelTurno={d.ventasDelTurno}
      ventasSoloDeHoy={d.ventasSoloDeHoy}
      metaVentaDiaria={d.metaVentaDiaria}
      parametros={d.parametros}
      esperadoCajon={d.esperado}
      horaCierre={d.horaCierre}
      cierresRecientes={d.historial}
      contexto={d.contexto}
      comparativa={d.comparativa}
      repartoEmpresas={d.repartoEmpresas}
      accesos={{
        vender: veModulo(persona, "vender"),
        cambios: veModulo(persona, "cambios"),
        devoluciones: veModulo(persona, "devoluciones"),
        apartados: veModulo(persona, "apartados"),
      }}
      gasto={d.datosGasto ? { ...d.datosGasto, esLider: persona.rol === "lider", hoy: d.hoy } : null}
      sedesIngreso={d.sedesIngreso}
    />
  );
}
