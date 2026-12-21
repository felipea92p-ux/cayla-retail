"use client";

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { CircleCheck, FunnelX, ListFilter, Receipt, ShoppingBag, TriangleAlert, Wallet } from "lucide-react";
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
import { claveLocal, leer } from "@/lib/almacen-local";
import type { VentaEncolada } from "@/lib/ventas-offline";
import { duracionAbierta, formatoDuracion, metodosDe, ritmoDelDia, textoMetodosDeVenta, turnoLargo, type MetodoRitmo } from "@/lib/caja-panel-reglas";
import { filaDeMovimiento } from "@/lib/caja-movimiento-reglas";
import { claseDeManual, elegirMetodo, elegirVista, esFiltroMovimientos, FILTRO_MOV_INICIAL, metodosDelTurno, horaEnElTurno, opcionesDeVista, pasaFiltroMov, piezasDelCajon, tituloPosventa, type FiltroMov, type ModoCierres, type VentaDelTurno } from "@/lib/caja-tablero-reglas";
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
import { EnlaceVer } from "@/components/ui/EnlaceVer";
import { RepartoEmpresas } from "@/components/RepartoEmpresas";
import type { RepartoEmpresas as RepartoDeEmpresas } from "@/lib/vendido-por-empresa-reglas";

function money(n: number) {
  return "S/" + n.toFixed(2);
}

const ETIQUETA_METODO: Record<string, { texto: string; color: string }> = {
  efectivo: { texto: "Efectivo", color: "var(--color-metodo-efectivo)" },
  tarjeta: { texto: "Tarjeta", color: "var(--color-metodo-tarjeta)" },
  yape: { texto: "Yape / Plin", color: "var(--color-metodo-yape)" },
  plin: { texto: "Yape / Plin", color: "var(--color-metodo-yape)" },
  transferencia: { texto: "Transferencia", color: "var(--color-metodo-transferencia)" },
  qr: { texto: "QR", color: "var(--color-metodo-qr)" },
};

function colorDeMetodo(texto: string | null): string {
  const t = (texto ?? "").toLowerCase();
  if (t.includes("efectivo")) return "var(--color-metodo-efectivo)";
  if (t.includes("tarjeta")) return "var(--color-metodo-tarjeta)";
  if (t.includes("yape") || t.includes("plin")) return "var(--color-metodo-yape)";
  if (t.includes("transferencia")) return "var(--color-metodo-transferencia)";
  if (/\bqr\b/.test(t)) return "var(--color-metodo-qr)";
  return "var(--color-taupe)";
}

// Funciones de módulo (no flechas dentro del componente): `useIdsNuevos` exige un `idDe` estable.
const idVenta = (v: VentaDelTurno) => v.ventaId;
const idMovimiento = (m: MovimientoCaja) => m.id;

/** Cuántos movimientos muestra la tarjeta del tablero; el resto se ve en «Ver todo». */
const LIMITE_TARJETA = 8;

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
  /** Las ventas completadas de ESTA caja (`getVentasDeCaja`), también las de antes de la medianoche: las que suma el cuadre. */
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
  // Cola de ventas offline de ESTA sede (ADR-0092): ver nota original en este
  // archivo — no existe `localStorage` en el servidor, se lee tras montar.
  const [cola, setCola] = useState<VentaEncolada[]>([]);
  useEffect(() => {
    const id = window.setTimeout(() => {
      setCola(leer<VentaEncolada[]>(claveLocal(caja.ubicacionId, "cola"), []));
    }, 0);
    return () => window.clearTimeout(id);
  }, [caja.ubicacionId]);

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
      detalle: n.length === 1 ? `${money(total)} · ${nombresDeMetodos(n[0]!.metodosPago)} · ${n[0]!.hora}` : `${money(total)} en total`,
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
      titulo: `Venta${v.metodosPago ? ` · ${textoMetodosDeVenta(v.metodosPago)}` : ""}`,
      meta: v.vendedor ?? "—",
      monto: v.total,
      color: colorDeMetodo(v.metodosPago),
    })),
    ...movimientos.map((m) => {
      // Un gasto se llama por lo que se pagó, nunca «Otro» (el motivo que le pone la base, que tiene vocabulario
      // cerrado): su categoría va junto a quién lo registró, en la línea de abajo.
      const fila = filaDeMovimiento(m);
      return {
        id: m.id,
        instante: Date.parse(m.creadoEn),
        // Hora de Lima, no la del navegador, con el día si no fue hoy.
        horaTexto: horaEnElTurno(m.creadoEn, hoy),
        clase: claseDeManual(m.tipo, fila.esGasto),
        // Todo lo de `caja_movimientos` es plata del cajón.
        efectivo: true,
        titulo: fila.titulo,
        meta: [fila.detalle, m.registradoPorNombre].filter(Boolean).join(" · ") || "—",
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
      efectivo: x.metodo === "efectivo" && x.monto !== 0,
      titulo: tituloPosventa(x),
      meta: x.quien ?? "—",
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
  const eventos = filtrados.slice(0, LIMITE_TARJETA);
  // Si el movimiento abierto se fue de la lista (otra sesión lo movió, cambió el turno), la hoja se cierra sola.
  const movimientoAbierto = movimientos.find((m) => m.id === movimientoAbiertoId) ?? null;
  const cierresUbicacion = cierresRecientes.filter((c) => c.ubicacionId === caja.ubicacionId);
  const cierresAncho = modoCierres === "tabla" || modoCierres === "grafico";
  const abrirGasto = gasto ? () => setModal("gasto") : null;

  // En celular estas acciones viven en la barra fija de abajo. En escritorio van a la derecha del título (diseño nuevo) o bajo la frase.
  const accionesCabecera = (
    <div className="hidden flex-wrap items-center justify-end gap-3 sm:flex">
      {/* Con el diseño de «hoy contra ayer» ya no hay fila «Hacer» (ADR-0319): sus dos botones que mueven plata viven aquí. */}
      {comparativa && abrirGasto && (
        <Boton type="button" data-guia="caja.gasto" onClick={abrirGasto}>
          Registrar gasto
        </Boton>
      )}
      {/* «Depósito o retiro» se fue de aquí (Felipe 2026-10-10): sacar plata que no es gasto se abre desde las hojas de gasto e ingreso. */}
      {comparativa && (
        <Boton type="button" data-guia="caja.ingreso" onClick={() => setModal("ingreso")}>
          Registrar ingreso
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
      {puedeCerrar ? (
        <BotonCerrarCaja onCerrar={() => setModal("cerrar")} />
      ) : (
        <p className="text-sm text-tinta/60">La caja la cierra un líder de equipo.</p>
      )}
    </div>
  );

  // De quién es lo vendido (ADR-0532): solo en Lima, donde CAYLA y CLAURE comparten la caja. Va bajo el titular de «hoy contra ayer».
  const tarjetaReparto = repartoEmpresas ? (
    <RepartoEmpresas
      reparto={repartoEmpresas}
      guia="caja.reparto-empresas"
      indice={1}
      frase="Desde que abriste la caja, sin anuladas."
    />
  ) : null;

  // «Movimientos del turno»: va junto a «Dónde ganas y dónde pierdes» en el diseño nuevo y en su lugar de siempre en el anterior.
  const tarjetaMovimientos = (
          <div data-guia="caja.movimientos" className="card-cayla anim-sube flex flex-col p-5" style={{ "--i": 7 } as CSSProperties}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <TituloSeccion nivel={3}>Movimientos del turno</TituloSeccion>
                {ventasDelTurno.length > 0 && (
                  <button type="button" data-guia="caja.cobros-por-medio" className="btn-cayla btn-enlace mt-1" onClick={() => setModal("cobros")}>
                    Comparar con el POS
                  </button>
                )}
              </div>
              {/* Dos combos y no dos filas de píldoras (Felipe 2026-12-12): con cinco medios los chips ocupaban tres renglones. */}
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
            </div>
            {hayMixtas && <p className="texto-detalle mt-1.5">Una venta con dos medios sale en cada uno.</p>}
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
              todosLosEventos.length === 0 ? (
                <Vacio tamano="chico" icono={<Receipt />}>
                  Todavía no hay movimientos.
                </Vacio>
              ) : (
                <Vacio tamano="chico" icono={<FunnelX />} accion={{ texto: "Limpiar filtros", onClick: () => setFiltroMov(FILTRO_MOV_INICIAL) }}>
                  Nada con este filtro.
                </Vacio>
              )
            ) : (
              <div className={`mt-1.5 divide-y divide-sand ${cierresAncho ? "@[900px]:columns-2 @[900px]:gap-x-10" : ""}`}>
                {eventos.map((e) => (
                  <FilaMovimientoCaja key={e.id} e={e} nuevo={idsNuevos.has(e.id)} onAbrir={abrirFila} />
                ))}
              </div>
            )}
            {filtrados.length > LIMITE_TARJETA && (
              <EnlaceVer onClick={() => setModal("todos")} className="mt-2 self-start">
                Ver los {filtrados.length}
              </EnlaceVer>
            )}
          </div>
  );

  return (
    // En celular la barra fija de abajo tapa el final: se reserva su alto (como el Inicio).
    <div className="pb-28 sm:pb-8">
      {/* La disposición decide por el ancho del PROPIO tablero (`@container`), no por el de la ventana: la barra
          lateral y los márgenes se comen ~350 px. Los modales van FUERA de este contenedor: `container-type` aplica
          contención de layout y ataría su `fixed` al tablero en vez de a la pantalla. Orden (spike
          docs/maquetas/caja-tablero-spike-2026-09/, 2026-09-26): lo que hay en el cajón → lo que se hace → lo que se
          elige ver → el turno y los cierres. */}
      <div className="@container space-y-4">
        {/* ---------- Encabezado ---------- */}
        <div className="pb-1">
          <EncabezadoPagina
            sede={ubicacionNombre}
            titulo="Caja"
            subtitulo={`Turno de ${personaNombre} · ${personaRol === "lider" ? "Líder de equipo" : "Integrante"}`}
            sinHora
            acciones={comparativa ? undefined : accionesCabecera}
          >
            {/* `sm:ml-auto`: con los botones en versalitas (ADR-0358, accion.nuevo) la columna no siempre cabe junto al título y
                baja de fila; ahí sigue pegada a la derecha, donde la busca quien cierra la caja. */}
            <div className="flex w-full flex-col sm:ml-auto sm:w-auto sm:items-end">
            <div data-guia="caja.turno" className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 sm:w-auto sm:flex-col sm:items-end">
              <EstadoSync pendientes={cola.length} />
              <TurnoCompacto abiertaEn={caja.abiertaEn} />
            </div>
            {/* Con «hoy contra ayer» las acciones suben a la derecha, bajo el estado del turno: el título queda limpio y no hay
                un hueco entre la frase y los botones (ADR-0319). */}
            {comparativa && <div className="mt-3 hidden sm:block">{accionesCabecera}</div>}
            </div>
          </EncabezadoPagina>
        </div>

        {/* ---------- Turno largo: una caja que pasó la noche sin cerrarse (auditoría de /caja, #3) ---------- */}
        <AvisoTurnoLargo abiertaEn={caja.abiertaEn} esLider={personaRol === "lider"} />

        {/* ---------- Hoy contra ayer (ADR-0319): titular, gráfico, medios de pago y horas. Sin metas diarias: la meta es ayer. ---------- */}
        {comparativa && ahoraMin !== null ? (
          <>
            <ComparativaCaja
              hoy={comparativa.hoy}
              ayer={comparativa.ayer}
              ahoraMin={ahoraMin}
              horaCierreMin={minutosLima(horaCierre)}
              cajon={<TarjetaCajon esperado={esperadoCajon} piezas={piezasDelCajon(caja.montoApertura, resumen)} indice={3} />}
              movimientos={tarjetaMovimientos}
              reparto={tarjetaReparto}
            />
          </>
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

      {/* Escritorio: la barra de cierre se queda a la vista (en el celular, el «Cerrar» de la barra de abajo). */}
      <BarraCierreCaja estado={estadoCierre} onCerrar={puedeCerrar ? () => setModal("cerrar") : null} />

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

// Hora de Lima, la de las tiendas: la misma que dice `FechaHoraLima` en las demás cabeceras.
const FORMATO_HORA_CORTA = new Intl.DateTimeFormat("es-PE", { timeZone: "America/Lima", hour: "2-digit", minute: "2-digit" });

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

/** Franja que avisa de una caja abierta de más de ~18 h: casi seguro se quedó sin cerrar y el arqueo de cada día
 *  se está perdiendo. A quien no cierra le dice a quién avisar. */
function AvisoTurnoLargo({ abiertaEn, esLider }: { abiertaEn: string; esLider: boolean }) {
  const ahora = useAhora(60_000);
  if (!ahora) return null;
  const minutos = Math.floor((ahora.getTime() - new Date(abiertaEn).getTime()) / 60_000);
  if (!turnoLargo(minutos)) return null;
  return (
    <div role="status" className="card-cayla border-l-2 border-l-rojo px-5 py-3 text-sm text-tinta">
      Caja abierta hace <b className="font-medium">{formatoDuracion(minutos)}</b>:{" "}
      {esLider ? "ciérrala para cuadrar día por día." : "avisa a un líder de equipo para que la cierre."}
    </div>
  );
}

/** El turno en una línea («Abrió 09:06 a. m. · lleva 2 h 47 min»). Reemplaza al reloj grande (2026-09-26): la hora
 *  ya la dice el teléfono y la computadora; lo que sirve de la caja es desde cuándo está abierta. */
function TurnoCompacto({ abiertaEn }: { abiertaEn: string }) {
  const ahora = useAhora(30_000);
  return (
    <p className="text-sm text-tinta/65">
      Abrió <b className="font-medium text-tinta/85">{FORMATO_HORA_CORTA.format(new Date(abiertaEn))}</b>
      {ahora && (
        <>
          {" · lleva "}
          <b key={duracionAbierta(abiertaEn, ahora.getTime())} className="font-display anim-asentar inline-block text-lg font-medium text-tinta">
            {duracionAbierta(abiertaEn, ahora.getTime())}
          </b>
        </>
      )}
    </p>
  );
}

/** Estado de la cola offline, con un poco de vida: una onda suave detrás del ícono (respira, no
 *  parpadea), el visto que se traza al aparecer, y el chip que se re-asienta al cambiar de
 *  estado. La región `role="status"` es estable y solo el chip de adentro se remonta: así el
 *  cambio se anuncia y además se anima. El ícono distinto (visto/alerta) mantiene el estado
 *  legible sin depender del color. */
function EstadoSync({ pendientes }: { pendientes: number }) {
  const ok = pendientes === 0;
  const Icono = ok ? CircleCheck : TriangleAlert;
  return (
    <span role="status" className="shrink-0">
      <span
        key={ok ? "ok" : "pendiente"}
        className={`anim-asentar label-cayla inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs ${
          ok ? "bg-verde/15 text-verde-profundo" : "bg-ambar/15 text-ambar-profundo"
        }`}
      >
        <span aria-hidden className="relative flex h-3.5 w-3.5 items-center justify-center">
          <span className={`anim-caja-ping absolute inset-0 rounded-full ${ok ? "bg-verde" : "bg-ambar"}`} />
          <Icono size={14} className={`relative ${ok ? "anim-caja-check" : ""}`} />
        </span>
        <span className="relative">{ok ? "Todo sincronizado" : `${pendientes} venta${pendientes === 1 ? "" : "s"} sin sincronizar`}</span>
      </span>
    </span>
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

/** Los métodos de una venta con los nombres de la dona: "Yape / Plin", "Efectivo + Yape / Plin". */
function nombresDeMetodos(texto: string | null): string {
  const claves = metodosDe(texto);
  return claves.length === 0 ? "sin método" : claves.map((m) => METODO_RITMO[m].texto).join(" + ");
}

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
            {r.cantidad} venta{r.cantidad === 1 ? "" : "s"} hoy · ticket promedio {money(r.ticketPromedio)} · última venta hace {desdeUltima}
          </p>
          <div aria-hidden className="@container grid grid-cols-3">
            <Metrica etiqueta="Ventas" valor={String(Math.round(nVentas))} />
            <Metrica etiqueta="Ticket promedio" valor={money(ticket)} />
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
                    // `transition-[left,bottom]`: el eje crece con el reloj y los puntos se deslizan a su nuevo sitio
                    // en vez de saltar. Una venta nueva entra sin la cola de espera de las demás (`--i` 0) y con una onda.
                    className={`group absolute rounded-full transition-[left,bottom] duration-700 hover:z-20 ${enVista ? "anim-ritmo-punto" : "opacity-0"}`}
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
                    <span className="pointer-events-none absolute bottom-full left-1/2 mb-1.5 -translate-x-1/2 whitespace-nowrap rounded-sm bg-tinta px-1.5 py-0.5 text-xs text-crema opacity-0 transition-opacity group-hover:opacity-100">
                      {money(p.total)} · {p.hora}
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
