"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { FunnelX, ListFilter, Receipt, ShoppingBag, Wallet } from "lucide-react";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { avisar } from "@/components/ui/Avisos";
import { MovimientoCajaModal } from "@/components/MovimientoCajaModal";
import { FilaMovimientoCaja, type EventoCaja } from "@/components/FilaMovimientoCaja";
import { MovimientosCajaModal } from "@/components/MovimientosCajaModal";
import { CerrarCajaBajoDemanda } from "@/components/caja/CerrarCajaBajoDemanda";
import { CobrosCajaBajoDemanda, DetalleVentaBajoDemanda, HistorialCierresBajoDemanda, RegistrarGastoBajoDemanda } from "@/components/caja/hojas-bajo-demanda";
import { usePrecargarEnReposo } from "@/components/HojaBajoDemanda";
import { DetalleMovimientoCajaModal } from "@/components/DetalleMovimientoCajaModal";
import { EVENTO_CERRAR_CAJA } from "@/lib/recordatorio-cierre-reglas";
import { BarraCierreCaja, BotonCerrarCaja } from "@/components/BarraCierreCaja";
import { estadoBotonCierre } from "@/lib/caja-cierre-boton-reglas";
import { ComparativaCaja } from "@/components/CajaComparativa";
import type { PagoDelDia } from "@/lib/caja-comparativa-reglas";
import { GastoRapidoModal } from "@/components/GastoRapidoModal";
import { IngresoRapidoModal } from "@/components/IngresoRapidoModal";
import {
  AccesosCajaEscritorio,
  AccesosCajaMovil,
  BarraCajaMovil,
  CierresAnteriores,
  TarjetaCajon,
  TarjetaCobrado,
  TarjetasElegibles,
  type AccesosCaja,
} from "@/components/CajaTablero";
import { useCountUp } from "@/lib/useCountUp";
import { useEnVista } from "@/lib/useEnVista";
import { useCajaEnVivo } from "@/lib/useCajaEnVivo";
import { useIdsNuevos } from "@/lib/useNovedades";
import type { CajaAbierta, MovimientoCaja, ResumenCaja, SeriesVentasCaja, CierreCaja } from "@/lib/caja";
import { useColaVentas } from "@/lib/useColaVentas";
import { avisoDeVentasSinSubir, duracionAbierta, formatoDuracion, metodosDe, ritmoDelDia, turnoLargo, type MetodoRitmo } from "@/lib/caja-panel-reglas";
import { filaDelTurno } from "@/lib/caja-movimiento-reglas";
import {
  aperturaDicha,
  claseDeManual,
  elegirMetodo,
  elegirVista,
  esFiltroMovimientos,
  FILTRO_MOV_INICIAL,
  horaEnElTurno,
  metodosDelTurno,
  opcionesDeVista,
  pasaFiltroMov,
  piezasDelCajon,
  tituloDeVenta,
  tituloPosventa,
  tituloTurnoLargo,
  type FiltroMov,
  type ModoCierres,
  type VentaDelTurno,
} from "@/lib/caja-tablero-reglas";
import { hora12 } from "@/lib/recordatorio-cierre-reglas";
import { solesCentimos } from "@/lib/flujo-caja-reglas";
import type { ContextoTableroCaja, PosventaDeCaja } from "@/lib/caja-tablero";
import type { CategoriaGasto, UbicacionGastos } from "@/lib/gastos-reglas";
import type { ConceptoOrdenado } from "@/lib/gasto-rapido-reglas";
import { diaLima, diaYHoraLima } from "@/lib/fechas-lima";
import { DIAS_SEMANA, explicarMeta, minutosDeHora as minutosLima, proyeccionAlCierre, type ParametrosCaja } from "@/lib/configuracion-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { Boton } from "@/components/ui/campos";
import { DesplegablePildora } from "@/components/ui/FiltrosPildora";
import { Vacio } from "@/components/ui/Vacio";
import { Aviso } from "@/components/ui/Aviso";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { useAnchoDe } from "@/components/ui/useAnchoDe";
import { RepartoEmpresas } from "@/components/RepartoEmpresas";
import type { RepartoEmpresas as RepartoDeEmpresas } from "@/lib/vendido-por-empresa-reglas";

const ETIQUETA_METODO: Record<string, { texto: string; color: string }> = {
  efectivo: { texto: "Efectivo", color: "var(--color-metodo-efectivo)" },
  tarjeta: { texto: "Tarjeta", color: "var(--color-metodo-tarjeta)" },
  yape: { texto: "Yape / Plin", color: "var(--color-metodo-yape)" },
  plin: { texto: "Yape / Plin", color: "var(--color-metodo-plin)" },
  transferencia: { texto: "Transferencia", color: "var(--color-metodo-transferencia)" },
  qr: { texto: "QR", color: "var(--color-metodo-qr)" },
};

function colorDeMetodo(texto: string | null): string {
  const t = (texto ?? "").toLowerCase();
  if (t.includes("efectivo")) return "var(--color-metodo-efectivo)";
  if (t.includes("tarjeta")) return "var(--color-metodo-tarjeta)";
  if (t.includes("yape")) return "var(--color-metodo-yape)";
  if (t.includes("plin")) return "var(--color-metodo-plin)";
  if (t.includes("transferencia")) return "var(--color-metodo-transferencia)";
  if (/\bqr\b/.test(t)) return "var(--color-metodo-qr)";
  return "var(--color-taupe)";
}

// Funciones de módulo (no flechas dentro del componente): `useIdsNuevos` exige un `idDe` estable.
const idVenta = (v: VentaDelTurno) => v.ventaId;
const idMovimiento = (m: MovimientoCaja) => m.id;

/** Cuántos movimientos muestra la tarjeta; el resto se ve en «Ver los N». Los que llenan el alto de su vecina (el cajón y las ventas; en
 *  Lima, además, de quién es lo vendido), para que ninguna de las dos columnas termine en un vacío. En una sola columna van menos: los
 *  movimientos quedan entre el cajón y las ventas (ADR-0785). */
const LIMITE_TARJETA = { conReparto: 9, sinReparto: 6, unaColumna: 5, sinComparativa: 8 } as const;
/** Desde qué ancho del tablero hay dos columnas: el mismo corte de `caja-comparativa.css`. */
const ANCHO_DOS_COLUMNAS = 860;

export function CajaAbiertaPanel({
  ubicacionNombre,
  personaNombre,
  personaRol,
  puedeCerrar,
  caja,
  resumen,
  movimientos,
  posventa = [],
  series,
  ventasDelTurno,
  ventasSoloDeHoy = false,
  metaVentaDiaria,
  parametros = null,
  esperadoCajon = null,
  horaCierre = null,
  cierresRecientes,
  contexto,
  accesos,
  gasto = null,
  sedesIngreso = [],
  abrirCierre = false,
  comparativa = null,
  repartoEmpresas = null,
}: {
  ubicacionNombre: string;
  personaNombre: string;
  personaRol: "lider" | "integrante";
  /** ¿Puede cerrar la caja? Un líder o la terminal de ventas (ADR-0160); el candado real está en `cerrar_caja`. */
  puedeCerrar: boolean;
  caja: CajaAbierta;
  resumen: ResumenCaja;
  movimientos: MovimientoCaja[];
  /** Los cambios y devoluciones que pasaron por esta caja (`leerPosventaDeCaja`); `null` si la base no los pudo leer. */
  posventa?: PosventaDeCaja[] | null;
  series: SeriesVentasCaja;
  /** Las ventas completadas de ESTA caja (`leerVentasDeCaja`), también las de antes de la medianoche: las que suma el cuadre. */
  ventasDelTurno: VentaDelTurno[];
  /** La lectura por caja no respondió y `ventasDelTurno` son las de hoy de la sede (`fn_ventas_del_dia`): la lista lo avisa. */
  ventasSoloDeHoy?: boolean;
  metaVentaDiaria: number | null;
  /** Lo que rige hoy (ADR-0195 F1): meta con campañas y fondo de caja. `null` = base sin fn_parametros_caja. */
  parametros?: ParametrosCaja | null;
  /** Cuánto debería haber en el cajón (`fn_esperado_caja`); `null` si quien mira no puede cerrar. */
  esperadoCajon?: number | null;
  /** A qué hora cierra la tienda («21:00»): con ella, «al ritmo de hoy cierras en…». Null = se muestra el avance en %. */
  horaCierre?: string | null;
  cierresRecientes: CierreCaja[];
  /** Lo de las pantallas vecinas (Apartados, Gastos, Posventa, Pendientes), ya filtrado por los módulos de la cuenta. */
  contexto: ContextoTableroCaja;
  /** Qué accesos a otras pantallas se muestran: solo los módulos que la cuenta ve (ADR-0161). */
  accesos: AccesosCaja;
  /** Lo que necesita «Registrar gasto» para abrirse aquí; `null` si la cuenta no registra gastos (ni Caja ni Gastos, ADR-0491). */
  gasto?: {
    categorias: CategoriaGasto[];
    /** Lo que pide el formulario completo de Finanzas ▸ Gastos; `null` sin el módulo Gastos (solo la hoja rápida). */
    completo: { ubicaciones: UbicacionGastos[]; cajasAbiertas: { id: string; ubicacionId: string }[] } | null;
    proveedores: { id: string; nombre: string; ruc: string | null }[];
    esLider: boolean;
    hoy: string;
    /** Los conceptos del gasto rápido, ordenados por lo que más se gasta en esta sede (`ordenarPorFrecuencia`). */
    frecuencia: { conceptos: ConceptoOrdenado[]; vecesOtro: number };
  } | null;
  /** Las otras sedes activas (tiendas y taller), para «Préstamo de otra sede» en «Registrar ingreso». */
  sedesIngreso?: { id: string; nombre: string }[];
  /** Los pagos de hoy y de ayer (ADR-0319). `null` = la base aún no tiene `fn_comparativa_caja`: Caja se ve como antes. */
  comparativa?: { hoy: PagoDelDia[]; ayer: PagoDelDia[] } | null;
  /** De quién es lo vendido del turno (ADR-0532): CAYLA y CLAURE en Lima. `null` donde hay una sola empresa o si la base no respondió. */
  repartoEmpresas?: RepartoDeEmpresas | null;
  /** Se llegó desde «Cerrar caja» del recordatorio de cierre (`/caja?cerrar=1`, ADR-0305): el cierre ya sale abierto. */
  abrirCierre?: boolean;
}) {
  const [modal, setModal] = useState<"movimiento" | "ingreso" | "cerrar" | "todos" | "gasto" | "gastoCompleto" | "cierres" | "cobros" | null>(abrirCierre && puedeCerrar ? "cerrar" : null);
  // El recordatorio de cierre (ADR-0305) abre el cierre: por URL si viene de otra pantalla, por este evento si ya se está aquí.
  // El `?cerrar=1` se borra de la barra al llegar: recargar la página no debe volver a abrir el cierre.
  useEffect(() => {
    if (abrirCierre) window.history.replaceState(null, "", window.location.pathname);
    if (!puedeCerrar) return;
    const abrir = () => setModal("cerrar");
    window.addEventListener(EVENTO_CERRAR_CAJA, abrir);
    return () => window.removeEventListener(EVENTO_CERRAR_CAJA, abrir);
  }, [abrirCierre, puedeCerrar]);
  const [filtroMov, setFiltroMov] = useState<FiltroMov>(FILTRO_MOV_INICIAL);
  // La vista de «Cierres anteriores» decide el ancho de su tarjeta: tabla y gráfico piden todo el ancho.
  const [modoCierres, setModoCierres] = useState<ModoCierres | null>(null);
  const alCambiarModo = useCallback((m: ModoCierres) => setModoCierres(m), []);
  // La fila cuyo detalle está abierto (una venta o un movimiento del cajón). Aparte de `modal`: se apila sobre «Ver todo».
  const [ventaAbiertaId, setVentaAbiertaId] = useState<string | null>(null);
  // «Cerrar caja» es LA acción de esta pantalla: su código baja apenas la pantalla queda libre, no al tocar el botón (ADR-0674).
  usePrecargarEnReposo(CerrarCajaBajoDemanda);
  const [movimientoAbiertoId, setMovimientoAbiertoId] = useState<string | null>(null);
  // Una sola puerta para toda la lista: la venta abre su detalle, la entrada o la salida del cajón abre el suyo, y un cambio o una
  // devolución abren la venta de la que salió la prenda (no tienen hoja propia).
  const abrirFila = useCallback((e: EventoCaja) => {
    if (e.clase === "venta") setVentaAbiertaId(e.id);
    else if (e.clase === "cambio" || e.clase === "devolucion") {
      if (e.ventaId) setVentaAbiertaId(e.ventaId);
    } else setMovimientoAbiertoId(e.id);
  }, [setVentaAbiertaId, setMovimientoAbiertoId]);
  // Cola de ventas sin conexión de ESTA sede (ADR-0092), siempre al día (ADR-0780): antes se leía una sola vez al abrir Caja, y una venta
  // que ya había subido seguía bloqueando el cierre hasta recargar.
  const { cola } = useColaVentas(caja.ubicacionId);
  const sinSubir = avisoDeVentasSinSubir(cola);

  // En vivo: sondea la caja cada pocos segundos y, si entró algo, Next vuelve a leer la pantalla y llegan props
  // nuevas. Lo que sigue solo detecta QUÉ es nuevo para que cada pieza lo muestre; nada de esto pide datos.
  useCajaEnVivo(caja.id, caja.ubicacionId);
  // El botón «Cerrar caja» cambia de nivel con la hora de cierre de la tienda (ADR-0318); se mira cada minuto.
  const ahoraCierre = useAhora(60_000);
  const estadoCierre = ahoraCierre ? estadoBotonCierre({ ahora: ahoraCierre, abiertaEn: caja.abiertaEn, horaCierre, puedeCerrar }) : null;
  const ventasNuevas = useIdsNuevos(ventasDelTurno, idVenta);
  const movimientosNuevos = useIdsNuevos(movimientos, idMovimiento);
  const idsNuevos = new Set([...ventasNuevas.ids, ...movimientosNuevos.ids]);
  useEffect(() => {
    const n = ventasNuevas.nuevos;
    if (n.length === 0) return;
    // `ventasDelTurno` viene de la más nueva a la más vieja: n[0] es la última en entrar.
    const total = n.reduce((a, v) => a + v.total, 0);
    avisar.exito(n.length === 1 ? "Nueva venta" : `${n.length} ventas nuevas`, {
      detalle: n.length === 1 ? `${tituloDeVenta(n[0]!.metodosPago)} por ${solesCentimos(total)}, a las ${hora12(n[0]!.hora)}` : `${solesCentimos(total)} en total`,
    });
  }, [ventasNuevas.nuevos]);

  // Lo vendido (la suma de ítems): lo cobrado en efectivo y en otros medios más lo que no se cobró por redondear (ADR-0311). En
  // céntimos: una suma suelta en coma flotante deja 79.88000000000001.
  const totalVentas = (Math.round(resumen.ventasEfectivo * 100) + Math.round(resumen.ventasOtros * 100) + Math.round(resumen.redondeo * 100)) / 100;
  const metaPct = metaVentaDiaria ? Math.min(100, Math.round((totalVentas / metaVentaDiaria) * 100)) : null;
  const faltaMeta = metaVentaDiaria ? Math.max(0, metaVentaDiaria - totalVentas) : 0;
  // 0 = lunes, igual que la base (isodow − 1).
  const diaHoy = DIAS_SEMANA[(new Date(`${hoyLima()}T12:00:00`).getDay() + 6) % 7]!;
  const explicacionMeta = parametros ? explicarMeta(parametros, diaHoy, soles0, ubicacionNombre) : "";
  // «Al ritmo de hoy»: la hora de ahora se lee DESPUÉS de montar (en el servidor sería otra y React avisaría de la
  // diferencia) y se renueva cada minuto. Todo en hora de Lima.
  const [ahora, setAhora] = useState<string | null>(null);
  useEffect(() => {
    const leer = () => setAhora(diaYHoraLima(new Date().toISOString()).hora);
    leer();
    const id = window.setInterval(leer, 60_000);
    return () => window.clearInterval(id);
  }, []);
  const ahoraMin = ahora ? minutosLima(ahora) : null;
  const alCierre =
    ahora && metaVentaDiaria !== null
      ? proyeccionAlCierre({ vendido: totalVentas, abrioMin: minutosLima(diaYHoraLima(caja.abiertaEn).hora) ?? 0, ahoraMin: minutosLima(ahora) ?? 0, cierreMin: minutosLima(horaCierre) })
      : null;
  // El fondo que pide el cierre y por qué: la campaña que lo sube, o lo normal de la tienda.
  const fondoCierre =
    parametros && parametros.fondo !== null
      ? {
          monto: parametros.fondo,
          motivo:
            parametros.fondoBase !== null && parametros.fondo > parametros.fondoBase
              ? `Por ${parametros.campanas.filter((c) => c.fondo === parametros.fondo).map((c) => c.nombre).join(" y ")}`
              : `Lo normal de ${ubicacionNombre}`,
        }
      : null;

  // El día de Lima de hoy: una fila de otro día (la caja quedó abierta de ayer) dice su día junto a la hora.
  const hoy = hoyLima();
  // «Ritmo del turno» decide su eje con la hora del día (si la caja viene de ayer, arranca a medianoche): sigue con las de hoy.
  const ventasDeHoy = ventasDelTurno.filter((v) => diaLima(v.instante) === hoy);
  const todosLosEventos: EventoCaja[] = [
    ...ventasDelTurno.map((v) => ({
      id: v.ventaId,
      instante: Date.parse(v.instante),
      horaTexto: horaEnElTurno(v.instante, hoy),
      clase: "venta" as const,
      metodos: metodosDe(v.metodosPago),
      efectivo: metodosDe(v.metodosPago).includes("efectivo"),
      titulo: tituloDeVenta(v.metodosPago),
      detalle: null,
      quien: v.vendedor,
      monto: v.total,
      color: colorDeMetodo(v.metodosPago),
    })),
    ...movimientos.map((m) => {
      // Un gasto se llama por lo que se pagó, nunca «Otro» (el motivo que le pone la base, que tiene vocabulario cerrado).
      const fila = filaDelTurno(m);
      return {
        id: m.id,
        instante: Date.parse(m.creadoEn),
        // Hora de Lima, no la del navegador, con el día si no fue hoy.
        horaTexto: horaEnElTurno(m.creadoEn, hoy),
        clase: claseDeManual(m.tipo, fila.esGasto),
        // Todo lo de `caja_movimientos` es plata del cajón.
        efectivo: true,
        titulo: fila.titulo,
        detalle: fila.detalle,
        quien: m.registradoPorNombre,
        monto: m.tipo === "egreso" ? -m.monto : m.monto,
        color: m.tipo === "egreso" ? "var(--color-rojo)" : "var(--color-verde)",
      };
    }),
    // Cambios y devoluciones: mueven el cajón cuando la diferencia o el reembolso fue en efectivo (`fn_calcular_esperado_caja`).
    ...(posventa ?? []).map((x) => ({
      id: x.id,
      instante: Date.parse(x.en),
      horaTexto: horaEnElTurno(x.en, hoy),
      clase: x.tipo,
      efectivo: x.efectivo !== 0,
      titulo: tituloPosventa(x),
      detalle: null,
      quien: x.quien,
      monto: x.monto,
      color: x.monto < 0 ? "var(--color-rojo)" : x.monto > 0 ? "var(--color-verde)" : "var(--color-pizarra)",
      ventaId: x.ventaId,
    })),
    // Por el instante, no por la hora del día: con una caja abierta de ayer, las 20:14 de ayer van debajo de las 10:00 de hoy.
  ].sort((a, b) => b.instante - a.instante);
  // La tarjeta muestra las más recientes del filtro elegido; «Ver todo» abre el resto sin alargar el tablero.
  const filtrados = todosLosEventos.filter((e) => pasaFiltroMov(e, filtroMov));
  const metodosUsados = metodosDelTurno(todosLosEventos);
  // Una venta de pago mixto sale en cada uno de sus medios: si la lista filtrada trae alguna, se avisa para que no parezca un doble conteo.
  const hayMixtas = filtroMov.metodo !== null && filtrados.some((e) => (e.metodos?.length ?? 0) > 1);
  const tablero = useRef<HTMLDivElement>(null);
  const anchoTablero = useAnchoDe(tablero);
  const limite = !comparativa
    ? LIMITE_TARJETA.sinComparativa
    : anchoTablero <= ANCHO_DOS_COLUMNAS
      ? LIMITE_TARJETA.unaColumna
      : repartoEmpresas && repartoEmpresas.total > 0
        ? LIMITE_TARJETA.conReparto
        : LIMITE_TARJETA.sinReparto;
  const eventos = filtrados.slice(0, limite);
  // Si el movimiento abierto se fue de la lista (otra sesión lo movió, cambió el turno), la hoja se cierra sola.
  const movimientoAbierto = movimientos.find((m) => m.id === movimientoAbiertoId) ?? null;
  const cierresUbicacion = cierresRecientes.filter((c) => c.ubicacionId === caja.ubicacionId);
  const cierresAncho = modoCierres === "tabla" || modoCierres === "grafico";
  const abrirGasto = gasto ? () => setModal("gasto") : null;

  // «Cerrar caja» de la cabecera: la barra de abajo lo mira y aparece cuando él deja de verse (ADR-0785).
  const cerrarArriba = useRef<HTMLButtonElement>(null);

  // En celular estas acciones viven en la barra fija de abajo. En escritorio van a la derecha del título.
  const accionesCabecera = (
    <div className="hidden flex-wrap items-center gap-2.5 sm:flex">
      {/* Con el diseño de «hoy contra ayer» ya no hay fila «Hacer» (ADR-0319): sus dos botones que mueven plata viven aquí. En un tablero
          angosto dicen solo «Gasto» e «Ingreso», como en la barra del celular, para que los cuatro quepan en una fila. */}
      {comparativa && abrirGasto && (
        <Boton type="button" data-guia="caja.gasto" onClick={abrirGasto} aria-label="Registrar gasto">
          <span>
            <span className="@max-[1060px]:hidden">Registrar </span>gasto
          </span>
        </Boton>
      )}
      {/* «Depósito o retiro» se fue de aquí (Felipe 2026-10-10): sacar plata que no es gasto se abre desde las hojas de gasto e ingreso. */}
      {comparativa && (
        <Boton type="button" data-guia="caja.ingreso" onClick={() => setModal("ingreso")} aria-label="Registrar ingreso">
          <span>
            <span className="@max-[1060px]:hidden">Registrar </span>ingreso
          </span>
        </Boton>
      )}
      <Boton
        type="button"
        data-guia="caja.historial"
        onClick={() => setModal("cierres")}
        onPointerEnter={HistorialCierresBajoDemanda.precargar}
        onFocus={HistorialCierresBajoDemanda.precargar}
      >
        Historial de cierres
      </Boton>
      {/* D-13: solo quien puede gestionar la caja la cierra. El candado real está en `cerrar_caja`. */}
      {puedeCerrar && <BotonCerrarCaja ref={cerrarArriba} onCerrar={() => setModal("cerrar")} />}
    </div>
  );

  // De quién es lo vendido (ADR-0532): solo en Lima, donde CAYLA y CLAURE comparten la caja. Va bajo «Ventas hechas», sin repetir el total.
  const tarjetaReparto = repartoEmpresas ? (
    <RepartoEmpresas
      reparto={repartoEmpresas}
      guia="caja.reparto-empresas"
      indice={3}
      compacta={!!comparativa}
      frase="Desde que abriste la caja, sin anuladas."
    />
  ) : null;

  // «Movimientos del turno»: junto al cajón en «hoy contra ayer» (con ellos se cuadra) y en su lugar de siempre en la vista de respaldo.
  const tarjetaMovimientos = (
    <section data-guia="caja.movimientos" className="cmp-movimientos card-cayla anim-sube flex flex-col p-5 max-sm:p-4" style={{ "--i": 4 } as CSSProperties}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
        <TituloSeccion>Movimientos del turno</TituloSeccion>
        {/* Dos combos y no dos filas de píldoras (Felipe 2026-12-12): con cinco medios los chips ocupaban tres renglones. */}
        {todosLosEventos.length > 0 && (
          <div role="group" aria-label="Filtrar movimientos" data-guia="caja.movimientos-filtro" className="flex flex-wrap items-center gap-2">
            {/* Una opción por cada clase que hubo en el turno, con cuántos trae (Felipe 2026-12-21: no había cómo quedarse con los gastos). */}
            <DesplegablePildora
              icono={ListFilter}
              etiqueta="Ver"
              valor={filtroMov.vista}
              valorPorDefecto="todo"
              onValor={(v) => setFiltroMov(elegirVista(esFiltroMovimientos(v) ? v : "todo"))}
              opciones={opcionesDeVista(todosLosEventos, filtroMov.vista)}
              queCuenta={{ uno: "movimiento", varios: "movimientos" }}
            />
            {metodosUsados.length > 0 && (
              <DesplegablePildora
                icono={Wallet}
                etiqueta="Pago"
                valor={filtroMov.metodo ?? ""}
                valorPorDefecto=""
                onValor={(v) => setFiltroMov(elegirMetodo(filtroMov, metodosUsados.find((m) => m.clave === v)?.clave ?? null))}
                opciones={[
                  { valor: "", texto: "Todos", cantidad: todosLosEventos.filter((e) => e.clase === "venta").length },
                  ...metodosUsados.map(({ clave, ventas }) => ({ valor: clave, texto: METODO_RITMO[clave].texto, cantidad: ventas })),
                ]}
                queCuenta={{ uno: "venta", varios: "ventas" }}
              />
            )}
          </div>
        )}
      </div>
      {hayMixtas && <p className="texto-detalle mt-2">Una venta con dos medios sale en cada uno.</p>}
      {/* Sin esta lectura la lista quedaría corta sin decirlo: el cajón sí cuenta esos cambios y devoluciones. */}
      {ventasSoloDeHoy && (
        <Aviso tono="atencion" chico className="mt-2">
          No se pudieron leer las ventas de esta caja: se ven las de hoy de la tienda.
        </Aviso>
      )}
      {posventa === null && (
        <Aviso tono="atencion" chico className="mt-2">
          No se pudieron leer los cambios y devoluciones de esta caja.
        </Aviso>
      )}
      {eventos.length === 0 ? (
        <div className="grid min-h-[180px] flex-1 place-content-center">
          {todosLosEventos.length === 0 ? (
            <Vacio tamano="chico" icono={<Receipt />}>
              Todavía no hay movimientos.
            </Vacio>
          ) : (
            <Vacio tamano="chico" icono={<FunnelX />} accion={{ texto: "Limpiar filtros", onClick: () => setFiltroMov(FILTRO_MOV_INICIAL) }}>
              Nada con este filtro.
            </Vacio>
          )}
        </div>
      ) : (
        // Con la lista llena, sus filas se reparten el alto de la tarjeta: termina a la par de su vecina, sin un hueco sobre el pie.
        <div className={`mt-2 ${comparativa ? `cmp-lista ${eventos.length >= limite ? "cmp-lista-llena" : ""}` : cierresAncho ? "@[900px]:columns-2 @[900px]:gap-x-10" : ""}`}>
          {eventos.map((e) => (
            <FilaMovimientoCaja key={e.id} e={e} nuevo={idsNuevos.has(e.id)} onAbrir={abrirFila} />
          ))}
        </div>
      )}
      {(filtrados.length > limite || ventasDelTurno.length > 0) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-sand pt-3.5">
          {filtrados.length > limite && (
            <Boton type="button" className="btn-chico" onClick={() => setModal("todos")}>
              Ver los {filtrados.length}
              {/* En el celular no cabe junto a «Comparar con el POS»; el título de la tarjeta ya lo dice. */}
              <span className="max-sm:sr-only">&nbsp;movimientos</span>
            </Boton>
          )}
          {ventasDelTurno.length > 0 && (
            <button type="button" data-guia="caja.cobros-por-medio" className="btn-cayla btn-enlace ml-auto text-sm" onClick={() => setModal("cobros")}>
              Comparar con el POS
            </button>
          )}
        </div>
      )}
    </section>
  );

  return (
    // En celular la barra fija de abajo tapa el final: se reserva su alto (como el Inicio).
    <div className="pb-28 sm:pb-8">
      {/* La disposición decide por el ancho del PROPIO tablero (`@container`), no por el de la ventana: la barra
          lateral y los márgenes se comen ~350 px. Los modales van FUERA de este contenedor: `container-type` aplica
          contención de layout y ataría su `fixed` al tablero en vez de a la pantalla. Orden (ADR-0785, maqueta
          docs/maquetas/caja-clara-2026-12/): cómo vas → el cajón y sus movimientos → los gráficos. `pantalla-en-vidrio`: sus tarjetas,
          al vidrio claro (estilos/vidrio/pantalla-en-vidrio.css). */}
      <div ref={tablero} className="cmp-tablero pantalla-en-vidrio @container space-y-4 max-sm:space-y-3">
        {/* ---------- Encabezado: título, turno y acciones en una sola fila ---------- */}
        <div className="pb-1">
          <EncabezadoPagina
            sede={ubicacionNombre}
            titulo="Caja"
            subtitulo="Lo que hay en el cajón, lo que vendiste hoy y cómo vas contra ayer."
            ayuda={`Turno de ${personaNombre}, ${personaRol === "lider" ? "líder de equipo" : "integrante"}.`}
            sinHora
            acciones={accionesCabecera}
            accionesEnFila
            pie={<TurnoCompacto abiertaEn={caja.abiertaEn} hoy={hoy} puedeCerrar={puedeCerrar} />}
          />
        </div>

        {/* ---------- Solo lo que falta: una venta sin subir y una caja que pasó la noche abierta. Si todo está bien, nada (ADR-0785). ---------- */}
        {sinSubir && (
          <Aviso tono="atencion" chico titulo={sinSubir.titulo}>
            {sinSubir.frase}
          </Aviso>
        )}
        <AvisoTurnoLargo abiertaEn={caja.abiertaEn} hoy={hoy} puedeCerrar={puedeCerrar} />

        {/* ---------- Hoy contra ayer (ADR-0319): titular, gráfico, medios de pago y horas. Sin metas diarias: la meta es ayer. ---------- */}
        {comparativa && ahoraMin !== null ? (
          <ComparativaCaja
            hoy={comparativa.hoy}
            ayer={comparativa.ayer}
            ahoraMin={ahoraMin}
            horaCierreMin={minutosLima(horaCierre)}
            cajon={<TarjetaCajon esperado={esperadoCajon} piezas={piezasDelCajon(caja.montoApertura, resumen)} indice={1} />}
            movimientos={tarjetaMovimientos}
            reparto={tarjetaReparto}
          />
        ) : (
          <>
        {/* ---------- Lo que hay: efectivo en el cajón, cobrado y ritmo ---------- */}
        <div className="grid grid-cols-1 gap-3 @[900px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] @[1200px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <TarjetaCajon esperado={esperadoCajon} piezas={piezasDelCajon(caja.montoApertura, resumen)} indice={1} />
          <TarjetaCobrado porMetodo={series.porMetodo} redondeo={resumen.redondeo} indice={2} />
          <div className="card-cayla anim-sube hidden flex-col p-5 sm:flex @[900px]:col-span-2 @[1200px]:col-span-1" style={{ "--i": 3 } as CSSProperties}>
            <TituloSeccion nivel={3}>Ritmo del turno</TituloSeccion>
            <p className="texto-bajada mb-3.5">Cada punto, una venta del turno</p>
            <RitmoDelDia ventas={ventasDeHoy} abiertaEn={caja.abiertaEn} idsNuevos={idsNuevos} />
          </div>
        </div>

        {tarjetaReparto}

        {/* ---------- Meta de hoy y lo que pedirá el cierre (ADR-0195 F1) ---------- */}
        {metaVentaDiaria !== null && metaPct !== null && (
          <div className={`grid grid-cols-1 gap-3 ${puedeCerrar && fondoCierre ? "@[900px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" : ""}`}>
            <div data-guia="caja.meta" className="card-cayla anim-sube flex flex-col p-5" style={{ "--i": 4 } as CSSProperties}>
              <TituloSeccion dato={<b>{soles0(metaVentaDiaria)}</b>}>Meta de hoy</TituloSeccion>
              <p className="mt-1 text-sm text-taupe">{explicacionMeta}</p>
              <BarraAvance pct={metaPct} alto="gruesa" etiqueta="Meta de hoy" className="mb-1 mt-4" />
              {/* Tres columnas solo si el tablero (`@container`) da ~104 px a cada una: a 375 «S/ 12,345» en 26 px mide 102 y no
                  cabía en 90; ahí van dos y la tercera ocupa la fila de abajo entera, con su detalle a lo ancho. */}
              <dl className="mt-auto grid grid-cols-2 gap-4 pt-4 @min-[24rem]:grid-cols-3">
                <DatoMeta etiqueta="Llevas" valor={soles0(totalVentas)} />
                <DatoMeta etiqueta="Te faltan" valor={faltaMeta > 0 ? soles0(faltaMeta) : "—"} detalle={faltaMeta > 0 ? undefined : <b className="font-semibold text-verde-profundo">Meta cumplida.</b>} />
                {alCierre !== null ? (
                  <DatoMeta
                    className="col-span-2 @min-[24rem]:col-span-1"
                    etiqueta="Al ritmo de hoy cierras en"
                    valor={soles0(alCierre)}
                    detalle={
                      alCierre >= metaVentaDiaria
                        ? "Llegas a la meta."
                        : `Te quedarían ${soles0(metaVentaDiaria - alCierre)} por vender. Son las ${ahora}; cierras a las ${horaCierre}.`
                    }
                  />
                ) : (
                  <DatoMeta className="col-span-2 @min-[24rem]:col-span-1" etiqueta="Avance" valor={`${metaPct} %`} detalle="de la meta de hoy" />
                )}
              </dl>
            </div>
            {puedeCerrar && fondoCierre && (
              <div className="card-cayla anim-sube p-5" style={{ "--i": 5 } as CSSProperties}>
                <TituloSeccion>Al cerrar</TituloSeccion>
                <p className="mt-1 text-sm text-taupe">Lo que el cierre te va a pedir.</p>
                <dl className="mt-3 text-sm text-tinta">
                  <div className="flex items-baseline justify-between gap-3 border-t border-sand py-2.5">
                    <dt>Debería haber en el cajón</dt>
                    <dd className="whitespace-nowrap font-semibold tabular-nums">{esperadoCajon === null ? "—" : soles0(esperadoCajon)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-t border-sand py-2.5">
                    <dt>Deja para el próximo turno</dt>
                    <dd className="whitespace-nowrap font-semibold tabular-nums">{soles0(fondoCierre.monto)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3 border-t border-sand py-2.5">
                    <dt>Lo demás se traslada</dt>
                    <dd className="text-right text-sm text-taupe">a la caja fuerte, al banco o al líder</dd>
                  </div>
                </dl>
                <p className="mt-1 text-sm text-taupe">
                  {fondoCierre.motivo}. El fondo normal lo pone el líder en Configuración ▸ Empresa y tiendas; cada campaña puede subirlo.
                </p>
              </div>
            )}
          </div>
        )}


        {/* ---------- Hacer (botones) y ver (tarjetas que cada quien elige) ---------- */}
        <div data-guia="caja.accesos" className="anim-sube space-y-4" style={{ "--i": 6 } as CSSProperties}>
          <AccesosCajaEscritorio accesos={accesos} onGasto={abrirGasto} onIngreso={() => setModal("ingreso")} apartadosPorCobrar={contexto.apartados?.activos ?? 0} />
          <AccesosCajaMovil accesos={accesos} apartadosPorCobrar={contexto.apartados?.activos ?? 0} />
          <TarjetasElegibles contexto={contexto} ubicacionId={caja.ubicacionId} />
        </div>

        {/* ---------- El turno y los cierres ---------- */}
        <div className={`grid gap-3 ${cierresAncho ? "" : "@[1100px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]"}`}>
          {tarjetaMovimientos}
          <CierresAnteriores cierres={cierresUbicacion} esLider={personaRol === "lider"} indice={8} onModo={alCambiarModo} />
        </div>
          </>
        )}
      </div>

      {/* Escritorio: la barra de cierre sale cuando «Cerrar caja» de arriba no se ve o cuando ya es hora (en el celular, el «Cerrar» de la
          barra de abajo). */}
      <BarraCierreCaja estado={estadoCierre} botonArriba={cerrarArriba} onCerrar={puedeCerrar ? () => setModal("cerrar") : null} />

      <BarraCajaMovil vender={accesos.vender} onGasto={abrirGasto} onIngreso={() => setModal("ingreso")} onCerrar={puedeCerrar ? () => setModal("cerrar") : null} />

      {modal === "movimiento" && <MovimientoCajaModal cajaId={caja.id} soloSalida onClose={() => setModal(null)} />}
      {modal === "ingreso" && (
        <IngresoRapidoModal
          caja={{ id: caja.id, ubicacionId: caja.ubicacionId }}
          ubicacionNombre={ubicacionNombre}
          sedes={sedesIngreso}
          accesos={{ vender: accesos.vender, apartados: accesos.apartados }}
          onCerrar={() => setModal(null)}
          onRetiro={() => setModal("movimiento")}
        />
      )}
      {modal === "cerrar" && (
        <CerrarCajaBajoDemanda cajaId={caja.id} cola={cola} fondo={fondoCierre} ubicacionId={caja.ubicacionId} onClose={() => setModal(null)} alFallar={() => setModal(null)} />
      )}
      {modal === "gasto" && gasto && (
        <GastoRapidoModal
          caja={{ id: caja.id, ubicacionId: caja.ubicacionId }}
          ubicacionNombre={ubicacionNombre}
          conceptos={gasto.frecuencia.conceptos}
          categorias={gasto.categorias}
          proveedores={gasto.proveedores}
          hoy={gasto.hoy}
          onCerrar={() => setModal(null)}
          onFormularioCompleto={gasto.completo ? () => setModal("gastoCompleto") : undefined}
          onRetiro={() => setModal("movimiento")}
        />
      )}
      {modal === "gastoCompleto" && gasto?.completo && (
        <RegistrarGastoBajoDemanda
          alFallar={() => setModal(null)}
          categorias={gasto.categorias}
          ubicaciones={gasto.completo.ubicaciones}
          proveedores={gasto.proveedores}
          cajasAbiertas={gasto.completo.cajasAbiertas}
          esLider={gasto.esLider}
          ubicacionInicial={caja.ubicacionId}
          hoy={gasto.hoy}
          onCerrar={() => setModal(null)}
        />
      )}
      {modal === "cobros" && <CobrosCajaBajoDemanda cajaId={caja.id} onClose={() => setModal(null)} alFallar={() => setModal(null)} />}
      {modal === "cierres" && (
        <HistorialCierresBajoDemanda
          cierres={cierresUbicacion}
          ubicacionId={caja.ubicacionId}
          ubicacionNombre={ubicacionNombre}
          onClose={() => setModal(null)}
          alFallar={() => setModal(null)}
        />
      )}
      {modal === "todos" && (
        <MovimientosCajaModal
          eventos={filtrados}
          idsNuevos={idsNuevos}
          ubicacionNombre={ubicacionNombre}
          onAbrir={abrirFila}
          onClose={() => setModal(null)}
        />
      )}
      {ventaAbiertaId && (
        <DetalleVentaBajoDemanda
          alFallar={() => setVentaAbiertaId(null)}
          ventaId={ventaAbiertaId}
          vendedor={ventasDelTurno.find((v) => v.ventaId === ventaAbiertaId)?.vendedor ?? null}
          ubicacionNombre={ubicacionNombre}
          onClose={() => setVentaAbiertaId(null)}
        />
      )}
      {movimientoAbierto && (
        <DetalleMovimientoCajaModal movimiento={movimientoAbierto} ubicacionNombre={ubicacionNombre} onClose={() => setMovimientoAbiertoId(null)} />
      )}
    </div>
  );
}

/** La hora actual, refrescada cada `cadaMs`. Nace en `null` (servidor y primer render del cliente):
 *  la hora del cliente puede diferir de la del servidor, y mostrarla recién montado evita un
 *  mismatch de hidratación. */
function useAhora(cadaMs: number): Date | null {
  const [ahora, setAhora] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setAhora(new Date());
    tick();
    const id = setInterval(tick, cadaMs);
    return () => clearInterval(id);
  }, [cadaMs]);
  return ahora;
}

/** Una caja abierta de más de ~18 h: casi seguro se quedó sin cerrar y el arqueo de cada día se está perdiendo. A quien no cierra le dice a
 *  quién avisar. */
function AvisoTurnoLargo({ abiertaEn, hoy, puedeCerrar }: { abiertaEn: string; hoy: string; puedeCerrar: boolean }) {
  const ahora = useAhora(60_000);
  if (!ahora) return null;
  const minutos = Math.floor((ahora.getTime() - new Date(abiertaEn).getTime()) / 60_000);
  if (!turnoLargo(minutos)) return null;
  return (
    <Aviso tono="atencion" chico titulo={tituloTurnoLargo(abiertaEn, hoy)}>
      {puedeCerrar ? "Ciérrala para cuadrar día por día." : "Avisa a un líder de equipo para que la cierre."}
    </Aviso>
  );
}

/** El turno en una línea, bajo el título: «Abrió 9:48 a. m., lleva 6 h 36 min». La hora de ahora ya la dice el equipo; lo que sirve de la
 *  caja es desde cuándo está abierta. */
function TurnoCompacto({ abiertaEn, hoy, puedeCerrar }: { abiertaEn: string; hoy: string; puedeCerrar: boolean }) {
  const ahora = useAhora(30_000);
  const lleva = ahora ? duracionAbierta(abiertaEn, ahora.getTime()) : null;
  return (
    // Desde 640 px la cabecera separa su pie 20 px del título; esta línea acompaña al título y va a 6, igual que en el celular.
    <p data-guia="caja.turno" className="mt-1.5 whitespace-nowrap text-detalle text-secundario sm:-mt-3.5">
      Abrió {aperturaDicha(abiertaEn, hoy)}
      {lleva && (
        <>
          , lleva{" "}
          <b key={lleva} className="anim-asentar inline-block font-semibold text-tinta">
            {lleva}
          </b>
        </>
      )}
      {!puedeCerrar && <span className="block">La caja la cierra un líder de equipo.</span>}
    </p>
  );
}

// Cada método con su etiqueta y su color: los mismos de la dona (`ETIQUETA_METODO`), una sola fuente.
// "otro" no tiene color de dato propio y cae al taupe neutro, como ya hace `colorDeMetodo`.
const METODO_RITMO: Record<MetodoRitmo, { texto: string; color: string }> = {
  efectivo: ETIQUETA_METODO.efectivo!,
  tarjeta: ETIQUETA_METODO.tarjeta!,
  yape: ETIQUETA_METODO.yape!,
  transferencia: ETIQUETA_METODO.transferencia!,
  qr: ETIQUETA_METODO.qr!,
  otro: { texto: "Otro", color: "var(--color-taupe)" },
};

/** Punto de un solo método: su color. De pago mixto: el círculo partido en partes iguales. */
function fondoDePunto(metodos: MetodoRitmo[]): string {
  const colores = metodos.map((m) => METODO_RITMO[m].color);
  if (colores.length === 0) return "var(--color-taupe)";
  if (colores.length === 1) return colores[0]!;
  const parte = 100 / colores.length;
  return `conic-gradient(${colores.map((c, i) => `${c} ${i * parte}% ${(i + 1) * parte}%`).join(", ")})`;
}

// Alto de cada fila de puntos apilados (el punto mayor mide 16 + 3 de aire) y aire sobre el eje.
const PASO_PUNTO = 19;
const BASE_PUNTO = 8;

// El tamaño de la cifra sigue al ancho REAL de la fila de métricas (`cqi`, contenedor de la fila) en vez de
// saltar por puntos de corte: 26 px cuando sobra sitio y hasta 16 px en una tarjeta angosta. Antes, a 340 px
// "S/171.39" se salía de su columna y desbordaba la página.
function Metrica({ etiqueta, valor, asentar = false }: { etiqueta: string; valor: string; asentar?: boolean }) {
  return (
    <div className="min-w-0 border-l border-sand px-1 text-center first:border-l-0">
      {/* `asentar`: para una cifra que cambia de golpe (el conteo de "desde la última venta" se reinicia con
          cada venta nueva) y no para las que ya cuentan cuadro a cuadro, donde remontar sería un parpadeo. */}
      <p
        key={asentar ? valor : undefined}
        className={`font-display whitespace-nowrap text-[length:clamp(16px,6.4cqi,26px)] leading-none text-tinta ${asentar ? "anim-asentar" : ""}`}
      >
        {valor}
      </p>
      <p className="label-cayla mt-2 text-xs leading-snug text-tinta/55">{etiqueta}</p>
    </div>
  );
}

/**
 * "Ritmo del día": cuántas ventas, ticket promedio y cuánto hace de la última, y debajo una línea
 * de tiempo de la apertura a ahora con una venta por punto (tamaño = monto, color = método). Sustituye
 * al gráfico de barras por hora, que con pocas ventas al día era una barra sin cifra ni comparación
 * (decisión del 2026-09-18, ADR-0116). Sale de las ventas de hoy de esta caja, sin consultas nuevas.
 */
function RitmoDelDia({ ventas, abiertaEn, idsNuevos }: { ventas: VentaDelTurno[]; abiertaEn: string; idsNuevos: ReadonlySet<string> }) {
  const ahora = useAhora(15_000);
  const { ref, enVista } = useEnVista<HTMLDivElement>();
  const r = ahora ? ritmoDelDia(ventas, abiertaEn, ahora.getTime()) : null;
  const nVentas = useCountUp(enVista && r ? r.cantidad : 0);
  const ticket = useCountUp(enVista && r ? r.ticketPromedio : 0);

  const hora = (d: Date) => d.toLocaleTimeString("es-PE", { hour: "numeric", minute: "2-digit" });
  const desdeUltima = r?.minutosDesdeUltima === 0 ? "< 1 min" : formatoDuracion(r?.minutosDesdeUltima ?? 0);

  return (
    // La raíz es siempre la misma (de ella cuelga el observador de "a la vista"); lo de adentro cambia.
    <div ref={ref} className="flex flex-1 flex-col">
      {!r || !ahora ? (
        <div className="min-h-[190px]" />
      ) : r.cantidad === 0 ? (
        <Vacio tamano="chico" icono={<ShoppingBag />} className="m-auto">
          Sin ventas registradas todavía hoy.
        </Vacio>
      ) : (
        <>
          <p className="sr-only">
            {r.cantidad} venta{r.cantidad === 1 ? "" : "s"} hoy, {solesCentimos(r.ticketPromedio)} en promedio cada una. La última, hace {desdeUltima}.
          </p>
          <div aria-hidden className="@container grid grid-cols-3">
            <Metrica etiqueta="Ventas" valor={String(Math.round(nVentas))} />
            <Metrica etiqueta="Ticket promedio" valor={solesCentimos(ticket)} />
            <Metrica etiqueta="Desde la última venta" valor={desdeUltima} asentar />
          </div>

          <div aria-hidden className="mt-auto pt-7">
            <div className="relative" style={{ height: BASE_PUNTO + Math.max(1, r.filas) * PASO_PUNTO }}>
              <span className={`absolute inset-x-0 bottom-0 h-px origin-left bg-tinta/25 ${enVista ? "anim-ritmo-linea" : "scale-x-0"}`} />
              <span className="absolute -bottom-[3px] left-0 h-[7px] w-px bg-tinta/40" />
              {/* "Ahora": el extremo vivo del eje, con la misma onda que el estado de sincronización */}
              <span className="absolute -bottom-[4px] right-0 h-[9px] w-[9px]">
                <span className="anim-caja-ping absolute inset-0 rounded-full bg-tinta" />
                <span className="absolute inset-0 rounded-full border border-tinta bg-papel" />
              </span>
              {r.puntos.map((p, i) => {
                const d = 8 + 8 * p.peso;
                const nueva = idsNuevos.has(p.id);
                return (
                  <span
                    key={p.id}
                    // `transition-[left,bottom] duration-(--t-cambio)`: el eje crece con el reloj y los puntos se deslizan a su nuevo sitio
                    // en vez de saltar. Una venta nueva entra sin la cola de espera de las demás (`--i` 0) y con una onda.
                    className={`group absolute rounded-full transition-[left,bottom] duration-(--t-momento) hover:z-20 ${enVista ? "anim-ritmo-punto" : "opacity-0"}`}
                    style={
                      {
                        left: `calc(${p.pos * 100}% - ${d / 2}px)`,
                        bottom: BASE_PUNTO + p.fila * PASO_PUNTO,
                        width: d,
                        height: d,
                        background: fondoDePunto(p.metodos),
                        "--i": nueva ? 0 : i,
                      } as CSSProperties
                    }
                  >
                    {nueva && (
                      <span
                        aria-hidden
                        className="anim-vivo-onda pointer-events-none absolute inset-0 rounded-full"
                        style={{ background: fondoDePunto(p.metodos) }}
                      />
                    )}
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-sm bg-tinta px-1.5 py-0.5 text-xs text-crema opacity-0 transition-opacity duration-(--t-cambio) group-hover:opacity-100">
                      {solesCentimos(p.total)} a las {hora12(p.hora)}
                    </span>
                  </span>
                );
              })}
            </div>
            <div className="mt-2.5 flex justify-between text-xs text-tinta/55">
              <span>{r.abrioHoy ? `Abre ${hora(new Date(abiertaEn))}` : "Desde medianoche"}</span>
              <span>Ahora {hora(ahora)}</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-tinta/55">
              {r.metodos.map((m) => (
                <span key={m} className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: METODO_RITMO[m].color }} />
                  {METODO_RITMO[m].texto}
                </span>
              ))}
              <span className="ml-auto">El tamaño del punto es el monto</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** «S/ 1,700»: las cifras de la tarjeta de meta van redondas (spike de Finanzas). */
function soles0(n: number): string {
  return `S/\u00a0${Math.round(n).toLocaleString("es-PE")}`;
}

function DatoMeta({ etiqueta, valor, detalle, className = "" }: { etiqueta: string; valor: string; detalle?: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className="label-cayla text-xs text-taupe">{etiqueta}</dt>
      <dd className="font-display mt-1 text-[26px] leading-none tabular-nums text-tinta">{valor}</dd>
      {detalle && <dd className="mt-1.5 text-sm text-taupe">{detalle}</dd>}
    </div>
  );
}
