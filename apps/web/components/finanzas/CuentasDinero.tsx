"use client";

import { createContext, useContext, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traducirError, type ErrorEscritura } from "@/lib/error-escritura";
import { avisar } from "@/components/ui/Avisos";
import { Modal } from "@/components/ui/Modal";
import { Chip } from "@/components/ui/Chip";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CuadrarDepositosHoja, ReemplazarEstimado } from "@/components/finanzas/CuadrarDepositos";
import { CabeceraDinero, type PestanaDinero } from "@/components/finanzas/CabeceraDinero";
import type { SedeTelar } from "@/lib/finanzas-telar-reglas";
import { PagosSinCuentaModal } from "@/components/finanzas/PagosSinCuenta";
import { CabeceraBloque, CampoFin, Herramientas, InputFin, ListaDatos, OpcionesFin, PieTabla, RadiosFin, SalidaFin, SelectFin, Superficie } from "@/components/finanzas/kit";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { conAliada } from "@/lib/empresas-aliadas-reglas";
import { soles } from "@/lib/compras-reglas";
import { fechaCorta, solesDos, type Ver } from "@/lib/gastos-reglas";
import { leerMontoPlata, MONTO_ILEGIBLE } from "@/lib/monto-plata-reglas";
import {
  OPCIONES_QUE_PASO,
  TEXTO_MOVIMIENTO,
  TEXTO_SIN_CUENTA,
  avisoFechaAntesDelInicio,
  cuadra,
  cuentasPara,
  ejemploMontoDeposito,
  conCobradoVisto,
  conQuienSeLaLleva,
  ejemploReferenciaDeposito,
  opcionesSeLaLleva,
  pideQuienSeLaLleva,
  leerEgresoParaMovimiento,
  leerLotePendiente,
  nombreDeMaquinaDeLaPuente,
  saldoConCentimos,
  tituloDelMovimiento,
  opcionQuePaso,
  notaDelMovimiento,
  ayudaDelOrigen,
  ejemploMontoMovimiento,
  tituloDeLaHoja,
  avisoDeLoRegistrado,
  netoEsperado,
  revisarComision,
  resumenConciliacion,
  salidasDelCajon,
  textoDespuesDelDeposito,
  textoLote,
  textoSalida,
  tipoDeMovimiento,
  validarMovimiento,
  validarPagoSunat,
  validarPagoPlanilla,
  mesesDePlanilla,
  OPCIONES_CONCEPTO_PLANILLA,
  type ConceptoPlanilla,
  mesesParaPagarSunat,
  totalPagoSunat,
  type BorradorPagoSunat,
  type BorradorMovimiento,
  type Conciliacion,
  type ConciliacionCuenta,
  type CuentaDinero,
  type LecturaSalidas,
  type LotePendiente,
  type MovimientoDinero,
  type QuePaso,
  type SinCuenta,
  diferenciaPorDejar,
  ejemploDeResolucion,
  esPorExplicar,
  puntasDelMovimiento,
  subtituloDeLaHoja,
  trasNoGuardar,
} from "@/lib/cuentas-dinero-reglas";
import { Boton } from "@/components/ui/campos";
import { UltimosMovimientos } from "@/components/finanzas/dinero/HistorialDinero";
import { Casilla } from "@/components/ui/Casilla";
import { Aviso, AvisoNoSeDeshace } from "@/components/ui/Aviso";
import { fallaLegible } from "@/lib/gastos-telar-reglas";
import { Vacio } from "@/components/ui/Vacio";
import { ArrowLeftRight, Landmark } from "lucide-react";
import { BotonVerMas, FilasDeMas } from "@/components/ui/VerMas";
import { leerPagoMaquina, type PagoMaquina } from "@/lib/emparejar-maquinas";
import { leerPagosPorDepositar } from "@/lib/pagos-de-maquina";
import { solesDeCentimos } from "@/lib/extracto-interbank";
import {
  alternarDia,
  alternarPago,
  armarDias,
  desdeDePagos,
  eleccionPorDefecto,
  estadoDia,
  enQueVa,
  lecturaDelDeposito,
  llavePago,
  pagosQueCalzan,
  resumenDeposito,
  soloEstosPagos,
  textoCuantosPagos,
  textoLlega,
  textoPago,
  textoPagoSuelto,
  validarDeposito,
  type EleccionDeposito,
  type Lectura,
} from "@/lib/deposito-pago-por-pago";
import { Volver } from "@/components/ui/Volver";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { avanceDeLineas, bancosParaCuadrar, cabeceraDeBancos, camposDeAnotarSaldo, estadoDeBanco, estadoPar, filtrarLineas, inicialesDeBanco, respuestaCuadre, textoBancoContraSistema, textoDespuesDeAnotar, textoLadoBanco, textoMarcarRevisadas, textoPeriodo, textoQueSaldoAnotar, textoSinExplicar, textoUltimaVez, type FiltroLineas } from "@/lib/cuadrar-reglas";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { MAX_REFERENCIA_MOVIMIENTO } from "@/lib/finanzas-topes";

// Finanzas ▸ Cuentas y dinero (ADR-0195 F3), dibujada como el spike aprobado (docs/maquetas/finanzas-2026-09/,
// `vista-dinero.js`): cabecera con «Ver» y «+ Registrar movimiento» → pestañas (una ruta cada una) → el cuerpo de la
// pestaña. La cabecera = dónde trabajas; «Ver» = qué miras. Los saldos llegan SUMADOS por la base; la pantalla no los
// recalcula. Escribe por RPC firmando con el responsable (ADR-0161).

/** Una consulta a la base SIN ejecutar: `firmar` le agrega el responsable antes de mandarla. */
type Consulta = PromiseLike<{ error: unknown }>;

// ---- La pantalla: cabecera, «Ver» y el modal de registrar, compartidos por las tres pestañas ------------------------------

/** `origenId`: la cuenta de la que sale la plata, si quien abre ya lo sabe (el aviso de una máquina atrasada abre SU depósito). */
type AbrirMovimiento = (que?: QuePaso, origenId?: string, monto?: string, fecha?: string) => void;
const ContextoMovimiento = createContext<AbrirMovimiento>(() => {});

/** Abre «Registrar movimiento» desde una pieza de adentro de la pantalla (`monto`: lo que ya viene escrito, p. ej. el saldo con CLAURE). */
export function useAbrirMovimiento(): AbrirMovimiento {
  return useContext(ContextoMovimiento);
}

export function PantallaDinero({
  pestana,
  esLider,
  conteos,
  sede,
  respuesta,
  orillo,
  sedes,
  ver,
  cuentas,
  deuda,
  hoy,
  fallas,
  campana,
  acciones,
  panorama = false,
  subtitulo,
  aliadas,
  aliada,
  children,
}: {
  pestana: PestanaDinero;
  /** ADR-0683: las empresas aliadas con cuenta (una pestaña por cada una). Sin la lista, la pestaña de siempre (CLAURE). */
  aliadas?: ComponentProps<typeof CabeceraDinero>["aliadas"];
  /** ADR-0683: la aliada de esta cara (su pestaña). Solo con ella la hoja ofrece «Pagar a …», y el pago viaja con su `x-aliada`. */
  aliada?: { id: string; clave: string; nombre: string };
  esLider: boolean;
  conteos?: Partial<Record<PestanaDinero, number>>;
  /** La sede que se mira, como la dice la cabecera («Todas las sedes», «Trujillo»). */
  sede: string;
  /** La respuesta grande de esta cara (El telar). */
  respuesta: ComponentProps<typeof CabeceraDinero>["respuesta"];
  /** Cuánto pone cada sede en esta cara; `null` si la cara es de CAYLA entera. */
  orillo: ComponentProps<typeof CabeceraDinero>["orillo"];
  sedes: SedeTelar[];
  ver: Ver;
  /** Las cuentas que el modal ofrece (con su saldo si la cuenta lo ve). */
  cuentas: CuentaDinero[];
  /** Lo que CAYLA le debe al dueño (tope de una devolución). */
  deuda: number;
  hoy: string;
  fallas: string[];
  /** La campana «Estado de las cuentas», a la izquierda de «+ Registrar movimiento» (solo «Dónde está»). */
  campana?: ReactNode;
  /** La acción de la cabecera si no es «+ Registrar movimiento» (CLAURE: «Pagar a CLAURE»); `null` = ninguna (el dock sigue con «Registrar movimiento»). */
  acciones?: ReactNode;
  /** La cara dibuja su propio resumen (la tarjeta de total de «Dónde está»): la cabecera no repite la respuesta grande ni el orillo. */
  panorama?: boolean;
  /** La frase bajo el título, si la cara dice la suya. */
  subtitulo?: string;
  children: ReactNode;
}) {
  const params = useSearchParams();
  const ruta = usePathname();
  const [modal, setModal] = useState<{ que: QuePaso; origenId?: string; monto?: string; fecha?: string; mesSunat?: string; concepto?: ConceptoPlanilla } | null>(null);
  // El dock de las otras caras lleva aquí con `?registrar=1`: la hoja abre sola, como si se hubiera tocado el botón, y el parámetro
  // sale de la dirección (recargar no la vuelve a abrir).
  // Desde Impuestos llega con `?registrar=pago_sunat&mes=`: la hoja abre en Pagar a SUNAT, en ese mes. El cajón «Te toca», con `?registrar=liquidacion&mes=&monto=`.
  const registrar = params.get("registrar");
  const [cuadrando, setCuadrando] = useState(false);
  const pideRegistrar = registrar === "1" || registrar === "pago_sunat" || registrar === "liquidacion";
  const mesPedido = params.get("mes") ?? undefined;
  const montoPedido = params.get("monto") ?? undefined;
  useEffect(() => {
    if (!pideRegistrar) return;
    const p = new URLSearchParams(window.location.search);
    p.delete("registrar");
    p.delete("monto");
    window.history.replaceState(null, "", p.size ? `${ruta}?${p}` : ruta);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la hoja abierta desde el primer pintado no dejaba hidratar la página (medido 2026-10-23): se abre al montar, como el #fotos de ProductoForm
    if (registrar === "pago_sunat") setModal({ que: "pago_sunat", mesSunat: mesPedido });
    else if (registrar === "liquidacion") setModal({ que: "pago_planilla", concepto: "liquidacion", mesSunat: mesPedido, monto: montoPedido });
    else setModal({ que: "deposito" });
  }, [pideRegistrar, registrar, mesPedido, montoPedido, ruta]);

  return (
    <ContextoMovimiento.Provider value={(que, origenId, monto, fecha) => setModal({ que: que ?? "deposito", origenId, monto, fecha })}>
      <div className="space-y-6">
        <CabeceraDinero
          pestana={pestana}
          esLider={esLider}
          conteos={conteos}
          sede={sede}
          respuesta={respuesta}
          orillo={orillo}
          sedes={sedes}
          hoy={hoy}
          onRegistrar={() => setModal({ que: "deposito" })}
          aliadas={aliadas}
          aliadaActiva={aliada?.clave}
          panorama={panorama}
          subtitulo={subtitulo}
          acciones={
            acciones !== undefined ? (
              acciones
            ) : (
              <>
                {campana}
                {esLider && (
                  <Boton type="button" peso="fantasma" onClick={() => setCuadrando(true)} aria-haspopup="dialog" data-guia="fin-dinero.cuadrar">
                    Cuadrar depósitos
                  </Boton>
                )}
                <Boton type="button" peso="primario" onClick={() => setModal({ que: "deposito" })} aria-haspopup="dialog" data-guia="fin-dinero.registrar">
                  + Registrar movimiento
                </Boton>
              </>
            )
          }
        />
        {fallas.length > 0 && (
          <Aviso tono="atencion" titulo="Una parte de Cuentas y dinero no respondió">
            {fallas.map(fallaLegible).join(" ")} Vuelve a entrar en un rato.
          </Aviso>
        )}
        {children}
      </div>
      {cuadrando && <CuadrarDepositosHoja onCerrar={() => setCuadrando(false)} />}
      {modal && (
        <RegistrarMovimientoModal
          inicial={modal.que}
          origenInicial={modal.origenId}
          montoInicial={modal.monto}
          fechaInicial={modal.fecha}
          mesSunatInicial={modal.mesSunat}
          conceptoInicial={modal.concepto}
          cuentas={cuentas}
          esLider={esLider}
          ubicacionId={ver.ubicacionId}
          deuda={deuda}
          hoy={hoy}
          aliada={aliada}
          onCerrar={() => setModal(null)}
        />
      )}
    </ContextoMovimiento.Provider>
  );
}

// ---- Pestaña «Cuentas» ------------------------------------------------------------------------------------------------

/** «Últimos movimientos» con su detalle (donde se anula con motivo): vive en la columna derecha de «Dónde está» (`PanoramaDinero`). */
export function MovimientosEnPantalla({ movimientos, hoy }: { movimientos: MovimientoDinero[]; hoy: string }) {
  const [detalle, setDetalle] = useState<MovimientoDinero | null>(null);
  return (
    <>
      <UltimosMovimientos movimientos={movimientos} hoy={hoy} onElegir={setDetalle} />
      {detalle && <MovimientoDetalleModal movimiento={detalle} onCerrar={() => setDetalle(null)} />}
    </>
  );
}

export function CuentasPanel({
  sinCuenta,
  ver,
  esLider,
}: {
  sinCuenta: SinCuenta[];
  ver: Ver;
  esLider: boolean;
}) {
  // F3b: lo pasado que no dice su cuenta se completa una vez, desde el aviso.
  const [decirCuenta, setDecirCuenta] = useState(false);
  // Sin una sede elegida (todas o la empresa) se ve lo que es de CAYLA: lo que no dice su cuenta. La plata del dueño y a qué cuenta entra cada
  // cobro tienen sus propias tarjetas (PlataDelDueno, CobrosDinero).
  const verTodas = !ver.ubicacionId;
  const totalSinCuenta = sinCuenta.reduce((a, s) => a + s.monto, 0);

  return (
    <>
      {esLider && verTodas && totalSinCuenta !== 0 && (
        <p className="nota-cayla anim-sube" data-guia="fin-dinero.sin-cuenta">
          Este mes, <b>{soles(Math.abs(totalSinCuenta))}</b> movieron plata sin decir de qué cuenta:{" "}
          {sinCuenta.map((s) => `${s.n} ${TEXTO_SIN_CUENTA[s.origen] ?? s.origen} (${soles(Math.abs(s.monto))})`).join(", ")}. No suman en ningún saldo hasta que digan su cuenta.
          {sinCuenta.some((s) => s.origen !== "cobros") && (
            <>
              {" "}
              <button type="button" className="btn-enlace" onClick={() => setDecirCuenta(true)} aria-haspopup="dialog" data-guia="fin-dinero.decir-cuenta">
                Decir de qué cuenta fue
              </button>
            </>
          )}
        </p>
      )}
      {decirCuenta && <PagosSinCuentaModal onClose={() => setDecirCuenta(false)} />}
    </>
  );
}

// ---- Pestaña «Conciliación» (solo el líder) ----------------------------------------------------------------------------

export function ConciliacionPanel({
  cuentas,
  actual,
  hoy,
  deUnaFecha = false,
  maquinas = null,
  extracto = null,
  bancoDice = null,
}: {
  cuentas: ConciliacionCuenta[];
  actual: Conciliacion | null;
  hoy: string;
  /** Se mira una conciliación pasada (`?hasta=`): la flecha vuelve a la de hoy. */
  deUnaFecha?: boolean;
  /** «Lo que te deben las máquinas» (ADR-0629, Fase B): va bajo la lista de bancos, que ya no lleva las puentes. */
  maquinas?: ReactNode;
  /** «Subir extracto», solo en el banco donde depositan las máquinas (ADR-0629, Fase B). Si va `bancoDice`, el botón vive en ese bloque y aquí no llega. */
  extracto?: ReactNode;
  /** «El banco dice» (ADR-0637): lo que dicen las líneas guardadas del extracto de este banco, sobre el saldo del sistema. */
  bancoDice?: ReactNode;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const responsable = useResponsable();
  const abrirMovimiento = useAbrirMovimiento();
  const [saldo, setSaldo] = useState("");
  const [fecha, setFecha] = useState(actual?.hasta ?? hoy);
  const [guardando, setGuardando] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const [filtro, setFiltro] = useState<FiltroLineas>("pendientes");
  // La guía de foco de «¿Qué saldo dice el banco?» (ADR-0284): enciende lo que sigue; «falta» es lo mismo que bloquea `anotar()`.
  const guia = useGuiaCampos(camposDeAnotarSaldo({ responsableListo: responsable.listo, saldo, fecha, hoy }), { enModal: false });

  if (!actual) {
    return (
      <div className="din-cuad-col">
        <Superficie>
          <Vacio guia="fin-conciliacion.vacia" icono={<Landmark />} titulo="No hay bancos que conciliar">
            Agrega los bancos y la tarjeta en Configuración ▸ Dinero.
          </Vacio>
        </Superficie>
        {maquinas}
      </div>
    );
  }
  const r = resumenConciliacion(actual.lineas);
  const k = actual.conciliacion;
  const respuesta = respuestaCuadre(actual);
  const ir = (cuenta: string, hasta?: string) => router.push(`${ruta}?cuenta=${cuenta}${hasta ? `&hasta=${hasta}` : ""}`, { scroll: false });

  async function ejecutar(hacer: () => Consulta, que: string, listo: string) {
    if (!responsable.listo) {
      avisar.error(responsable.motivo ?? "Elige quién lo hace (Responsable).");
      return false;
    }
    setGuardando(true);
    const { error } = await firmar(hacer() as never, responsable.firma());
    setGuardando(false);
    responsable.despues(error);
    if (error) {
      avisar.error(traducirError(error, que));
      return false;
    }
    avisar.exito(listo);
    router.refresh();
    return true;
  }

  const marcar = (lineas: { clave: string; monto: number }[], revisado: boolean) =>
    ejecutar(
      () => createClient().rpc("marcar_revisados_dinero" as never, { p_cuenta_id: actual.cuenta.id, p_lineas: lineas, p_revisado: revisado } as never),
      "marcar las líneas",
      revisado ? `${lineas.length === 1 ? "Línea revisada" : `${lineas.length} líneas revisadas`}.` : "Línea desmarcada.",
    );

  async function anotar() {
    if (saldo.trim() === "") return avisar.error("Escribe el saldo que dice el banco, por ejemplo 38420.50.");
    const n = leerMontoPlata(saldo);
    if (n === null) return avisar.error(MONTO_ILEGIBLE);
    if (fecha > hoy) return avisar.error("La fecha no puede ser futura.");
    const ok = await ejecutar(
      () => createClient().rpc("registrar_conciliacion" as never, { p_cuenta_id: actual!.cuenta.id, p_fecha: fecha, p_saldo_banco: n, p_nota: null } as never),
      "anotar el saldo del banco",
      "Saldo del banco anotado.",
    );
    if (ok) {
      setSaldo("");
      ir(actual!.cuenta.id, fecha);
    }
  }

  const periodo = textoPeriodo(actual.desde, actual.hasta, hoy);
  const despuesDeAnotar = textoDespuesDeAnotar(actual.conciliacion?.despues ?? null);
  // ADR-0742: la diferencia que sigue sin anotar; solo aquí, que es pantalla del líder.
  const porDejar = k ? diferenciaPorDejar(k, actual.cuenta.tipo) : null;
  const sinExplicar = textoSinExplicar(actual.porExplicar);
  const av = avanceDeLineas(actual.lineas);
  const visibles = filtrarLineas(actual.lineas, filtro);
  const totalPendientes = cuentas.reduce((a, c) => a + c.pendientes, 0);

  return (
    <div className="din-cuad">
      {/* «B · Lista y detalle» (Felipe 2026-10-31): a la izquierda, los bancos con su estado de un vistazo; a la derecha, el del elegido. */}
      <div className="din-cuad-col">
      <aside className="card-cayla din-cuad-lista anim-sube" data-guia="fin-conciliacion.otras" aria-label="Tus bancos">
        <header className="din-cuad-lista-cab">
          <TituloSeccion cuenta={totalPendientes}>Tus bancos</TituloSeccion>
          <p className="din-cuad-tenue">{cabeceraDeBancos(cuentas)}</p>
        </header>
        <div role="group" aria-label="Qué cuenta cuadrar">
          {bancosParaCuadrar(cuentas).map((c) => {
            const e = estadoDeBanco(c);
            return (
              <button key={c.id} type="button" className="din-cuad-it" aria-pressed={c.id === actual.cuenta.id} onClick={() => ir(c.id)}>
                <span className="din-cuad-ini" aria-hidden="true">
                  {inicialesDeBanco(c.nombre)}
                </span>
                <span className="min-w-0">
                  <b className="block truncate text-sm font-semibold text-tinta">{c.nombre}</b>
                  <small className="din-cuad-tenue block">{textoUltimaVez(c.ultimaFecha)}</small>
                </span>
                <span className="din-cuad-it-der">
                  <b className="din-cuad-num">{soles(c.saldoHoy)}</b>
                  <Chip tono={e.tono} versalitas={false}>
                    {e.texto}
                  </Chip>
                </span>
              </button>
            );
          })}
        </div>
      </aside>
      {maquinas}
      </div>

      <div className="din-cuad-det">
        <div className="w-full max-w-xs" data-guia="fin-conciliacion.responsable">
          <CampoGuiado id="responsable" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={guardando} />
          </CampoGuiado>
        </div>

        {bancoDice}

        <section className="card-cayla din-cuad-hero anim-sube" aria-label={`Saldo de ${actual.cuenta.nombre}`}>
          <div className="din-cuad-hero-lado">
            <span className="label-cayla">{actual.cuenta.nombre} · el sistema dice</span>
            <b className="din-cuad-cifra">{soles(actual.saldoSistema)}</b>
            <span className="[&>*]:!whitespace-normal">
              <Chip tono={respuesta.tono}>{respuesta.texto}</Chip>
            </span>
            {sinExplicar && (
              <span className="[&>*]:!whitespace-normal">
                <Chip tono="ambar">{sinExplicar}</Chip>
              </span>
            )}
          </div>
          {k ? (
            <div className="din-cuad-hero-lado">
              <span className="label-cayla">El banco dijo</span>
              <b className="din-cuad-cifra din-cuad-cifra-chica">{soles(k.saldoBanco)}</b>
              <p className="din-cuad-tenue">
                {textoBancoContraSistema(k.diferencia, k.despues)} Anotado al {fechaCorta(actual.hasta)}
                {k.registradoPor ? ` por ${k.registradoPor}` : ""}.
                {despuesDeAnotar ? ` ${despuesDeAnotar}` : ""}
              </p>
              <span className="flex flex-wrap items-center gap-2">
                {porDejar && (
                  <button type="button" className="btn-cayla btn-secundario btn-chico" aria-haspopup="dialog" data-guia="fin-conciliacion.por-explicar" onClick={() => abrirMovimiento(porDejar.que, actual.cuenta.id, porDejar.monto.toFixed(2), actual.hasta)}>
                    Dejar {soles(porDejar.monto)} por explicar
                  </button>
                )}
                <button type="button" className="btn-cayla btn-sutil btn-chico" onClick={() => setAnulando(true)}>
                  Anular este saldo…
                </button>
              </span>
            </div>
          ) : (
            <div className="din-cuad-hero-lado" data-guia="fin-conciliacion.anotar">
              <span className="label-cayla">¿Qué saldo dice el banco?</span>
              <p className="din-cuad-tenue">{textoQueSaldoAnotar(fecha, hoy)}</p>
              <div className="grid gap-3">
                <CampoGuiado id="saldo" guia={guia}>
                  <CampoFin etiqueta="Saldo del banco" htmlFor="conc-saldo" className="!mb-0">
                    <InputFin id="conc-saldo" inputMode="decimal" value={saldo} onChange={(e) => setSaldo(e.target.value)} placeholder="38,420.00" />
                  </CampoFin>
                </CampoGuiado>
                <div className="grid grid-cols-[1fr_auto] items-end gap-3">
                  <CampoGuiado id="fecha" guia={guia}>
                    <CampoFin etiqueta="Al" htmlFor="conc-fecha" className="!mb-0">
                      <InputFin
                        id="conc-fecha"
                        type="date"
                        value={fecha}
                        min={actual.cuenta.saldoDesde?.slice(0, 10) ?? undefined}
                        max={hoy}
                        onChange={(e) => {
                          setFecha(e.target.value);
                          if (e.target.value) ir(actual.cuenta.id, e.target.value);
                        }}
                      />
                    </CampoFin>
                  </CampoGuiado>
                  <Boton peso="primario" cargando={guardando} type="button" disabled={guardando || !responsable.listo} onClick={anotar} className={guia.claseConfirmar} title={guia.frase ?? undefined}>
                    Anotar
                  </Boton>
                </div>
              </div>
              <PieGuia guia={guia} listo="Todo listo para anotar el saldo." />
            </div>
          )}
        </section>

        <Superficie className="anim-sube" guia="fin-conciliacion.lineas">
          <Herramientas className="justify-between">
            <div className="fin-herramientas-titulo min-w-0">
              <b className="flex items-center gap-2">
                {deUnaFecha && <Volver onClick={() => ir(actual.cuenta.id)} a="Volver a hoy" />}
                {actual.cuenta.nombre} · movimientos {periodo}
              </b>
              <p>A la izquierda, lo que anotó CAYLA; a la derecha, quién la revisó. Revisarla no compara con el banco: eso lo dice el saldo que anotes.</p>
            </div>
            {extracto}
            <SegmentoDeslizante
              etiqueta="Qué líneas ver"
              forma="modo"
              valor={filtro}
              onCambio={(v) => setFiltro(v as FiltroLineas)}
              opciones={[
                { clave: "pendientes", etiqueta: `Por revisar ${av.faltan}` },
                { clave: "revisadas", etiqueta: `Revisadas ${av.revisadas}` },
                { clave: "todas", etiqueta: "Todas" },
              ]}
            />
          </Herramientas>
          {av.total > 0 && (
            <div className="din-cuad-avance">
              <div className="din-cuad-avance-barra">
                <BarraAvance pct={av.pct} alto="normal" decorativa />
              </div>
              <span className="din-cuad-tenue">
                {av.revisadas} de {av.total} revisadas
              </span>
              {r.porRevisar.length > 0 && (
                <button type="button" className="btn-cayla btn-primario btn-chico" disabled={guardando} onClick={() => marcar(r.porRevisar.map((l) => ({ clave: l.clave, monto: l.monto })), true)}>
                  {textoMarcarRevisadas(r.porRevisar.length)}
                </button>
              )}
            </div>
          )}
          {actual.lineas.length === 0 ? (
            <Vacio tamano="chico" icono={<ArrowLeftRight />}>
              Nada entró ni salió de esta cuenta {periodo}.
            </Vacio>
          ) : visibles.length === 0 ? (
            <Vacio tamano="chico" icono={<ArrowLeftRight />}>
              {filtro === "pendientes" ? "No queda nada por revisar." : "Todavía no hay líneas revisadas."}
            </Vacio>
          ) : (
            <ul className="din-pares" aria-label={`Líneas de ${actual.cuenta.nombre}`}>
              {visibles.map((l, i) => {
                const estado = estadoPar(l);
                return (
                  <li key={l.clave} className="din-par anim-entra" data-estado={estado} style={{ ["--i" as string]: Math.min(i, 12) } as CSSProperties}>
                    <div className="din-par-lado">
                      <b className={`din-par-monto ${l.monto < 0 ? "fin-sale" : ""}`}>
                        {l.monto < 0 ? "−" : "+"}
                        {soles(Math.abs(l.monto))}
                      </b>
                      <span>
                        {fechaCorta(l.fecha)} · {l.detalle}
                      </span>
                    </div>
                    <svg className="din-par-hilo" viewBox="0 0 90 24" preserveAspectRatio="none" aria-hidden="true">
                      <path d="M0 12 C30 2, 60 22, 90 12" pathLength={1} />
                    </svg>
                    <div className="din-par-lado">
                      <span className="din-par-banco">{textoLadoBanco(l)}</span>
                    </div>
                    <div className="din-par-accion">
                      {estado === "revisada" ? (
                        <button type="button" className="btn-enlace text-sm" disabled={guardando} onClick={() => marcar([{ clave: l.clave, monto: l.monto }], false)} aria-label={`Desmarcar ${l.detalle}`}>
                          <Chip tono="verde">revisada</Chip>
                        </button>
                      ) : (
                        <button type="button" className="btn-cayla btn-secundario btn-chico" disabled={guardando} onClick={() => marcar([{ clave: l.clave, monto: l.monto }], true)}>
                          Marcar revisada
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <PieTabla>
            {k ? (
              cuadra(k.diferencia) ? (
                <span>
                  <b className="text-verde">{actual.cuenta.nombre} coincide con el banco</b> al {fechaCorta(actual.hasta)}: {soles(k.saldoBanco)}.
                </span>
              ) : (
                <span>
                  El banco dijo <b className="text-tinta">{soles(k.saldoBanco)}</b> y el sistema <b className="text-tinta">{soles(k.saldoSistema)}</b>: la diferencia es{" "}
                  <b className="text-rojo-profundo">{soles(k.diferencia)}</b>. Busca en las líneas sin revisar lo que falta registrar.
                </span>
              )
            ) : (
              <span>Cuando todas estén revisadas y anotes el saldo del banco, el sistema dice si coinciden.</span>
            )}
          </PieTabla>
        </Superficie>

        {actual.historial.length > 0 && (
          <Superficie className="anim-sube" guia="fin-conciliacion.historial">
            <Herramientas>
              <b className="text-sm font-semibold text-tinta">Conciliaciones de {actual.cuenta.nombre}</b>
            </Herramientas>
            <ul className="fin-lista-mov px-[14px] pb-1.5">
              {actual.historial.map((h) => (
                <li key={h.id}>
                  <button type="button" className="btn-enlace text-left text-sm" onClick={() => ir(actual.cuenta.id, h.fecha)}>
                    {fechaCorta(h.fecha, true)} · banco {soles(h.saldoBanco)} · sistema {soles(h.saldoSistema)}
                  </button>
                  <span>{cuadra(h.diferencia) ? "coincide" : `diferencia ${soles(h.diferencia)}`}</span>
                </li>
              ))}
            </ul>
          </Superficie>
        )}

        <p className="nota-cayla anim-sube">
          Escribe el saldo que muestra la banca por internet y el sistema dice si coincide. Lo ideal: <b>cada viernes</b>.
        </p>
      </div>

      {anulando && k && (
        <AnularModal
          titulo="Anular el saldo anotado"
          subtitulo="No se borra: queda en la historia como anulado, con el motivo. Después puedes anotar el correcto."
          accion="Anular saldo"
          onCerrar={() => setAnulando(false)}
          alConfirmar={(motivo) => createClient().rpc("anular_conciliacion" as never, { p_id: k.id, p_motivo: motivo } as never)}
          exito="Saldo del banco anulado."
          que="anular la conciliación"
        />
      )}
    </div>
  );
}

// ---- Modales ------------------------------------------------------------------------------------------------------------

function RegistrarMovimientoModal({
  inicial,
  origenInicial,
  montoInicial,
  fechaInicial,
  mesSunatInicial,
  conceptoInicial,
  cuentas,
  esLider,
  ubicacionId,
  deuda,
  hoy,
  aliada,
  onCerrar,
}: {
  inicial: QuePaso;
  /** ADR-0683: la aliada de la cara desde donde se abre; sin ella no se ofrece pagarle a ninguna (no se sabría a cuál). */
  aliada?: { id: string; nombre: string };
  /** El mes con que arranca Pagar a SUNAT, si se llega desde Impuestos. */
  mesSunatInicial?: string;
  /** La parte de la planilla con que arranca, si se llega desde un aviso. */
  conceptoInicial?: ConceptoPlanilla;
  /** La cuenta de origen con que arranca, si una pantalla ya la sabe (solo vale si es una de las que este movimiento ofrece). */
  origenInicial?: string;
  /** El monto con que arranca, si una pantalla ya lo sabe (el saldo con CLAURE); la persona lo puede cambiar. */
  montoInicial?: string;
  /** La fecha con que arranca, si no es hoy (la del cuadre con el banco); la persona la puede cambiar. */
  fechaInicial?: string;
  cuentas: CuentaDinero[];
  esLider: boolean;
  ubicacionId: string | null;
  deuda: number;
  hoy: string;
  onCerrar: () => void;
}) {
  const router = useRouter();
  const responsable = useResponsable();
  const opciones = OPCIONES_QUE_PASO.filter((o) => (esLider || !o.soloLider) && (o.valor !== "pago_claure" || aliada)).map((o) =>
    o.valor === "pago_claure" && aliada ? { ...o, texto: `Pagar a ${aliada.nombre}` } : o,
  );
  const [token] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [salidasLeidas, setSalidasLeidas] = useState<LecturaSalidas | null>(null);
  const [intentoSalidas, setIntentoSalidas] = useState(0);
  const mesesSunat = mesesParaPagarSunat(hoy);
  const [sunat, setSunat] = useState<BorradorPagoSunat>(() => ({
    mes: mesesSunat.find((m) => m.valor === mesSunatInicial)?.valor ?? mesesSunat[0]!.valor,
    igv: "",
    renta: "",
  }));
  const mesesPlanilla = mesesDePlanilla(hoy);
  const [concepto, setConcepto] = useState<ConceptoPlanilla>(conceptoInicial ?? "sueldos");
  const [mesPlanilla, setMesPlanilla] = useState(() => mesesPlanilla.find((m) => m.valor === mesSunatInicial)?.valor ?? mesesPlanilla[1]!.valor);
  const [b, setB] = useState<BorradorMovimiento>(() => {
    const base = { ...inicialDe(inicial, cuentas, ubicacionId, deuda, hoy), ...(montoInicial ? { monto: montoInicial } : {}) };
    const origenDelAviso = origenDeArranque(inicial, origenInicial, cuentas);
    if (origenDelAviso) return { ...base, ...(fechaInicial ? { fecha: fechaInicial } : {}), origen: origenDelAviso.id, fuente: fuenteInicial(origenDelAviso) };
    // ADR-0742: un sobrante no tiene origen; la cuenta que llega desde Conciliación es la que recibe.
    const recibe = inicial === "sobrante_por_explicar" ? cuentas.find((c) => c.id === origenInicial) : undefined;
    return { ...base, ...(fechaInicial ? { fecha: fechaInicial } : {}), ...(recibe ? { destino: recibe.id } : {}) };
  });
  // Abierto desde el aviso de una máquina atrasada, el título dice de cuál es el depósito; si no, el de siempre.
  const [titulo] = useState(() => tituloDelMovimiento(origenDeArranque(inicial, origenInicial, cuentas)?.nombre));
  const op = opcionQuePaso(b.que);
  const origenes = cuentasPara(cuentas, op.origen, "origen");
  const destinos = cuentasPara(cuentas, op.destino, "destino");
  const origen = cuentas.find((c) => c.id === b.origen) ?? null;
  const esCajon = origen?.tipo === "cajon";
  const tipo = tipoDeMovimiento(b);
  // La nota sigue lo elegido en «Qué pasó»: lo que el líder se lleva no tiene voucher (ADR-0290).
  const nota = notaDelMovimiento(b.que, tipo === "abono_tarjeta", b.clase);
  const cambiar = (c: Partial<BorradorMovimiento>) => setB((x) => ({ ...x, ...c }));
  // ADR-0713: quién se lleva la plata (retiro o devolución). La lista se lee recién al sacar plata del dueño, y solo una vez.
  const pideQuien = pideQuienSeLaLleva(tipo);
  const [personas, setPersonas] = useState<{ lista: { valor: string; texto: string }[]; falla: boolean } | null>(null);
  const [intentoPersonas, setIntentoPersonas] = useState(0);
  useEffect(() => {
    // Ya leída sin falla: no se vuelve a pedir. Con falla, «Volver a intentar» sube `intentoPersonas` y se lee de nuevo.
    if (!pideQuien || personas?.falla === false) return;
    let vivo = true;
    createClient()
      .rpc("fn_colaboradores" as never)
      .then(({ data, error }) => {
        if (vivo) setPersonas({ lista: error ? [] : opcionesSeLaLleva((data ?? []) as Record<string, unknown>[]), falla: !!error });
      });
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se lee al entrar a «sacar» y al reintentar; no al llegar la lista
  }, [pideQuien, intentoPersonas]);
  // El banco de un depósito de máquina es el que la persona eligió para ella en esta hoja y, si no eligió, el guardado; sin ninguno, se
  // elige. Uno elegido en otro movimiento o para otra máquina no se arrastra, y la respuesta que llega tarde no pisa lo elegido.
  const bancos = useRef<{ elegidos: Record<string, string>; guardados: Record<string, string> }>({ elegidos: {}, guardados: {} });
  const bancoDe = (maquina: string) => bancos.current.elegidos[maquina] ?? bancos.current.guardados[maquina] ?? "";

  // Del cajón, los egresos que la tienda ya registró y que nada usa todavía (o marcados «no es gasto: depósito»).
  const ubicacionCajon = esCajon ? origen?.ubicacionId ?? null : null;
  useEffect(() => {
    if (!ubicacionCajon) return;
    let vivo = true;
    createClient()
      .rpc("fn_egresos_para_movimiento" as never, { p_ubicacion_id: ubicacionCajon } as never)
      .then(({ data, error }) => {
        if (vivo) setSalidasLeidas({ ubicacionId: ubicacionCajon, egresos: error ? [] : ((data ?? []) as Record<string, unknown>[]).map(leerEgresoParaMovimiento), falla: !!error });
      });
    return () => {
      vivo = false;
    };
  }, [ubicacionCajon, intentoSalidas]);
  // Lo leído va con su cajón: si la persona cambia de cajón, la lista anterior deja de valer mientras llega la nueva.
  const salidas = salidasDelCajon(salidasLeidas, ubicacionCajon);
  const egresos = salidas.egresos;
  const egresosDelTipo = egresos.filter((e) => (tipo === "deposito" ? e.marca !== "retiro" : e.marca !== "deposito"));

  // El depósito de una máquina (ADR-0429) se cruza contra los días que todavía no depositó: la lista llega de la base
  // (`fn_pos_pendientes`), se marcan de entrada los días anteriores al depósito (la tarjeta del mismo día llega después) y la comisión sale sola.
  const esDepositoMaquina = tipo === "abono_tarjeta";
  const maquinaId = esDepositoMaquina ? b.origen || null : null;
  // Días y pagos se leen en la misma pasada (máquina, día e intento): lo de una pasada anterior no habilita «Registrar».
  const [leido, setLeido] = useState<{ maquinaId: string; lectura: string; lotes: LotePendiente[]; eleccion: EleccionDeposito; falla: boolean } | null>(null);
  // Los pagos uno por uno (ADR-0629, Fase B): el QR de Izipay llega suelto, un abono por pago. Nulo = no se pudieron leer.
  const [pagosLeidos, setPagosLeidos] = useState<{ lectura: string; pagos: PagoMaquina[] | null } | null>(null);
  const [diasAbiertos, setDiasAbiertos] = useState<string[]>([]);
  const [intento, setIntento] = useState(0);
  const lectura = `${maquinaId}|${hoy}|${intento}`;
  // Cada vez que se elige otra máquina se lee de nuevo: lo de una visita anterior no habilita «Registrar».
  const [maquinaPrevia, setMaquinaPrevia] = useState(maquinaId);
  if (maquinaId !== maquinaPrevia) {
    setMaquinaPrevia(maquinaId);
    setLeido(null);
    setPagosLeidos(null);
  }
  const desdeDeLaMaquina = cuentas.find((c) => c.id === maquinaId)?.saldoDesde ?? null;
  // La confirmación vale para una comisión: si cambia el monto o los días, se vuelve a preguntar.
  const [comisionConfirmada, setComisionConfirmada] = useState<number | null>(null);
  useEffect(() => {
    if (!maquinaId) return;
    let vivo = true;
    createClient()
      .rpc("fn_pos_pendientes" as never, { p_cuenta_id: maquinaId } as never)
      .then(({ data, error }) => {
        if (!vivo) return;
        const lista = error ? null : ((data ?? []) as Record<string, unknown>[]).map(leerLotePendiente);
        setLeido((l) => {
          // Al volver a leer la misma máquina, lo marcado se conserva; la primera vez se marca lo de siempre.
          const antes = l?.maquinaId === maquinaId && l.lotes.length > 0 ? l : null;
          const lotes = lista ?? antes?.lotes ?? [];
          return { maquinaId, lectura, lotes, falla: lista === null, eleccion: antes?.eleccion ?? eleccionPorDefecto(armarDias(lotes, null), b.fecha, desdeDeLaMaquina) };
        });
      });
    // Hasta dos meses atrás (lo que la base acepta en una lectura y en el registro por pagos); lo más viejo se deposita por día.
    void leerPagosPorDepositar(createClient(), maquinaId, desdeDePagos(hoy), hoy, { soloPorDepositar: true }).then(({ data, error }) => {
      if (vivo) setPagosLeidos({ lectura, pagos: error ? null : (data ?? []).map(leerPagoMaquina) });
    });
    // El banco al que deposita esta máquina viene puesto; sin banco guardado, se elige (ya no se propone el primero de la lista).
    void createClient()
      .rpc("fn_pos_bancos_de_maquinas" as never)
      .then(({ data }) => {
        if (!vivo) return;
        // La respuesta trae el banco de todas las máquinas: al cambiar de máquina, el suyo ya está.
        for (const f of (data ?? []) as { cuenta_id: string; banco_id: string | null }[]) bancos.current.guardados[f.cuenta_id] = f.banco_id ?? "";
        setB((x) => ({ ...x, destino: bancoDe(maquinaId) }));
      });
    return () => {
      vivo = false;
    };
    // La fecha no vuelve a cargar la lista: solo decide qué se marca de entrada al llegar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maquinaId, lectura]);
  const deLaMaquina = leido?.maquinaId === maquinaId ? leido : null;
  const lecturaDias = enQueVa(deLaMaquina, lectura);
  const lecturaPagos = enQueVa(pagosLeidos && { lectura: pagosLeidos.lectura, falla: pagosLeidos.pagos === null }, lectura);
  // Mientras se vuelve a leer, los días de antes siguen a la vista con lo marcado. De una lectura fallida no se muestra ni se suma nada.
  const lotes = !deLaMaquina ? null : !deLaMaquina.falla ? deLaMaquina.lotes : lecturaDias === "falla" ? [] : null;
  const lotesFalla = lecturaDias === "falla";
  const eleccion: EleccionDeposito = deLaMaquina ? deLaMaquina.eleccion : { dias: [], pagos: [] };
  const pagosDeLaMaquina = lecturaPagos === "lista" ? (pagosLeidos?.pagos ?? null) : null;
  // Sin máquina elegida no hay nada que esperar: la validación de siempre pide elegirla.
  const cobros: Lectura = maquinaId ? lecturaDelDeposito(lecturaDias, lecturaPagos) : "lista";
  const reintentar = () => setIntento((n) => n + 1);
  const diasDeposito = armarDias(lotes ?? [], pagosDeLaMaquina);
  const elegir = (cambio: (e: EleccionDeposito) => EleccionDeposito) => setLeido((l) => (l && l.maquinaId === maquinaId ? { ...l, eleccion: cambio(l.eleccion) } : l));
  const abrirDia = (clave: string) => setDiasAbiertos((a) => (a.includes(clave) ? a.filter((c) => c !== clave) : [...a, clave]));
  const cuentaAbono = esDepositoMaquina ? resumenDeposito(diasDeposito, eleccion, b.monto) : null;
  const calzan = esDepositoMaquina ? pagosQueCalzan(diasDeposito, eleccion, b.monto, b.fecha) : [];
  const diaDelPago = (p: PagoMaquina) => diasDeposito.find((d) => d.lote.clave === p.clave);
  const comisionRara = cuentaAbono ? revisarComision(cuentaAbono) : null;
  const confirmada = !!cuentaAbono && cuentaAbono.comision !== null && comisionConfirmada === cuentaAbono.comision;
  const netoPropuesto = cuentaAbono && b.monto.trim() === "" ? netoEsperado(cuentaAbono) : null;
  // Solo las cuentas que este movimiento de verdad usa: un pago a SUNAT no tiene destino, y un aporte del dueño no tiene origen.
  const avisoFecha = avisoFechaAntesDelInicio(b.fecha, [op.origen ? origen : null, op.destino ? cuentas.find((c) => c.id === b.destino) : null], esPorExplicar(b.que));

  function elegirQue(que: QuePaso) {
    const nuevo = inicialDe(que, cuentas, ubicacionId, deuda, hoy, b);
    setB(que === "abono_tarjeta" ? { ...nuevo, destino: bancoDe(nuevo.origen) } : nuevo);
  }

  // Lo que la hoja hace cuando la base dice que no. Si es porque esto ya no es lo que se vio o se mandó, además se pone al día lo de atrás.
  function noSeGuardo(error: NonNullable<ErrorEscritura>, contexto: string) {
    const tras = trasNoGuardar(error.hint);
    avisar.error(tras?.mensaje ?? traducirError(error, contexto));
    if (!tras) return;
    if (tras.releer) reintentar();
    router.refresh();
  }

  async function guardar() {
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    if (esDepositoMaquina) {
      if (cobros !== "lista") return;
      const v = validarDeposito(b, diasDeposito, eleccion, { cuentas, hoy, comisionConfirmada: confirmada });
      if (!v.ok) return avisar.error(v.error);
      setGuardando(true);
      // Con los pagos a la vista, por pagos (la base guarda qué pagos cubrió); si no, por días como siempre.
      const deposito = createClient().rpc(v.valor.rpc as never, { ...v.valor.valor, p_token: token } as never);
      const { error } = await firmar(v.valor.rpc === "registrar_abono_pos" ? conCobradoVisto(deposito, v.valor.visto) : deposito, responsable.firma());
      setGuardando(false);
      responsable.despues(error);
      if (error) return noSeGuardo(error, "registrar el depósito de la máquina");
      const r = resumenDeposito(diasDeposito, eleccion, b.monto);
      avisar.exito("Depósito de la máquina registrado", {
        detalle: r.comision && r.comision > 0 ? `La comisión real, ${soles(r.comision)}, quedó como gasto bancario de la empresa.` : "Llegó completo: sin comisión.",
      });
      onCerrar();
      router.refresh();
      return;
    }
    if (b.que === "pago_sunat") {
      const p = validarPagoSunat(b, sunat, { cuentas, hoy });
      if (!p.ok) return avisar.error(p.error);
      setGuardando(true);
      const { error } = await firmar(createClient().rpc("registrar_pago_sunat" as never, { ...p.valor, p_token: token } as never), responsable.firma());
      setGuardando(false);
      responsable.despues(error);
      if (error) return noSeGuardo(error, "registrar el pago a SUNAT");
      avisar.exito("Pago a SUNAT registrado", { detalle: p.valor.p_referencia });
      onCerrar();
      router.refresh();
      return;
    }
    if (b.que === "pago_planilla" && concepto !== "sueldos") {
      const p = validarPagoPlanilla(b, { concepto, mes: mesPlanilla }, { cuentas, hoy });
      if (!p.ok) return avisar.error(p.error);
      setGuardando(true);
      const { error } = await firmar(createClient().rpc("registrar_pago_de_planilla" as never, { ...p.valor, p_token: token } as never), responsable.firma());
      setGuardando(false);
      responsable.despues(error);
      if (error) return noSeGuardo(error, "registrar el pago");
      avisar.exito("Pago registrado", { detalle: p.valor.p_referencia });
      onCerrar();
      router.refresh();
      return;
    }
    const v = validarMovimiento(b, { cuentas, egresos, deuda, hoy });
    if (!v.ok) return avisar.error(v.error);
    setGuardando(true);
    // ADR-0683: un pago a una aliada lleva a cuál (`x-aliada`); la base lo pone en el pago y no deja uno sin ella.
    // ADR-0713: un retiro o una devolución lleva quién se lleva la plata (`x-se-la-lleva`); la base no lo guarda sin eso.
    const consulta = conQuienSeLaLleva(createClient().rpc("registrar_movimiento_dinero" as never, { ...v.valor, p_token: token } as never), pideQuienSeLaLleva(v.valor.p_tipo) ? b.seLaLleva : null);
    const { error } = await firmar(v.valor.p_tipo === "pago_claure" ? conAliada(consulta, aliada?.id) : consulta, responsable.firma());
    setGuardando(false);
    responsable.despues(error);
    if (error) return noSeGuardo(error, "registrar el movimiento");
    const propio = avisoDeLoRegistrado(b.que);
    avisar.exito(propio?.titulo ?? `${TEXTO_MOVIMIENTO[v.valor.p_tipo]} registrado`, {
      detalle: propio ? propio.detalle : v.valor.p_caja_id ? "Su salida quedó en la caja, con el mismo monto." : v.valor.p_comision > 0 ? "La comisión quedó como gasto bancario de la empresa." : undefined,
    });
    onCerrar();
    router.refresh();
  }

  // En el combo, una máquina se nombra sin «Por depositar» (el campo ya lo dice y con los céntimos no cabría): «Vendemás · S/ 149.90».
  const nombreEnCombo = (c: CuentaDinero) => (saldoConCentimos(c.tipo) ? nombreDeMaquinaDeLaPuente(c.nombre) ?? c.nombre : c.nombre);
  const conSaldo = (c: CuentaDinero) => (c.saldo === null ? nombreEnCombo(c) : `${nombreEnCombo(c)} · ${soles(c.saldo)}`);

  return (
    <Modal variante="hoja" titulo={tituloDeLaHoja(b.que, inicial, titulo)} subtitulo={subtituloDeLaHoja(b.que, esLider)} onClose={onCerrar} tamano="mediana">
      <CampoFin etiqueta="Qué pasó" htmlFor="mov-que" guia="fin-dinero.mov-que">
        <SelectFin<QuePaso> id="mov-que" valor={b.que} onValor={elegirQue} opciones={opciones} />
      </CampoFin>

      {b.que === "dueno_pone" && (
        <div data-sin-cascada>
          <span className="fin-etiqueta mb-1.5 block text-sm text-taupe">¿Cómo entra esta plata?</span>
          <OpcionesFin
            guia="fin-dinero.mov-dueno"
            nombre="mov-dueno"
            etiqueta="Cómo entra esta plata"
            valor={b.clase}
            onValor={(v) => cambiar({ clase: v })}
            opciones={[
              { valor: "aporte", titulo: "Aporte", detalle: "Se queda en CAYLA para siempre. Sube lo que es tuyo en el Balance." },
              { valor: "prestamo", titulo: "Préstamo", detalle: "CAYLA te lo devuelve después. Aparece como deuda de CAYLA contigo." },
            ]}
          />
        </div>
      )}
      {b.que === "dueno_saca" && (
        <div data-sin-cascada>
          <span className="fin-etiqueta mb-1.5 block text-sm text-taupe">¿Qué es esta salida?</span>
          <OpcionesFin
            nombre="mov-saca"
            etiqueta="Qué es esta salida"
            valor={b.clase}
            onValor={(v) => cambiar({ clase: v })}
            opciones={[
              ...(deuda > 0 ? [{ valor: "devolucion_prestamo" as const, titulo: "Devolución de préstamo", detalle: `CAYLA te debe ${solesDos(deuda)}. Baja esa deuda.` }] : []),
              { valor: "retiro", titulo: "Retiro de utilidades", detalle: "Te llevas ganancia del negocio. No es un gasto: no baja la utilidad." },
            ]}
          />
        </div>
      )}
      {pideQuien && (
        <CampoFin
          etiqueta="¿Quién se lleva la plata?"
          htmlFor="mov-quien"
          guia="fin-dinero.mov-quien"
          ayuda={
            personas?.falla ? (
              <>
                No se pudo leer la lista.{" "}
                <button type="button" className="btn-enlace" onClick={() => setIntentoPersonas((n) => n + 1)}>
                  Volver a intentar
                </button>
              </>
            ) : undefined
          }
          tono={personas?.falla ? "aviso" : undefined}
        >
          <SelectFin
            id="mov-quien"
            valor={b.seLaLleva}
            onValor={(seLaLleva) => cambiar({ seLaLleva })}
            opciones={personas?.lista ?? []}
            marcador={!personas ? "Leyendo…" : personas.lista.length === 0 ? "Sin colaboradores" : "Elige a la persona"}
            deshabilitado={!personas || personas.lista.length === 0}
          />
        </CampoFin>
      )}

      <div className="fin-dos-campos" data-sin-cascada data-guia="fin-dinero.mov-cuentas">
        {op.origen && (
          <CampoFin etiqueta={esPorExplicar(b.que) ? "En qué cuenta" : "De"} htmlFor="mov-de" className={op.destino ? undefined : "col-span-2"} ayuda={ayudaDelOrigen(b.que, origen) ?? undefined}>
            <SelectFin
              id="mov-de"
              valor={b.origen}
              onValor={(origen) => cambiar({ origen, egresoId: "", fuente: fuenteInicial(cuentas.find((c) => c.id === origen)), ...(esDepositoMaquina ? { destino: bancoDe(origen) } : {}) })}
              opciones={origenes.map((c) => ({ valor: c.id, texto: conSaldo(c) }))}
              marcador={origenes.length === 0 ? "No hay cuentas de ese tipo" : undefined}
              deshabilitado={origenes.length === 0}
            />
          </CampoFin>
        )}
        {op.destino && (
          <CampoFin etiqueta={esPorExplicar(b.que) ? "En qué cuenta" : "A"} htmlFor="mov-a" className={op.origen ? undefined : "col-span-2"}>
            <SelectFin
              id="mov-a"
              valor={b.destino}
              onValor={(destino) => {
                if (maquinaId) bancos.current.elegidos[maquinaId] = destino;
                cambiar({ destino });
              }}
              opciones={destinos.map((c) => ({ valor: c.id, texto: c.nombre }))}
              marcador={destinos.length === 0 ? "No hay cuentas de ese tipo" : undefined}
              deshabilitado={destinos.length === 0}
            />
          </CampoFin>
        )}
      </div>

      {esCajon && (
        <div data-sin-cascada data-guia="fin-dinero.mov-cajon">
          <CampoFin etiqueta="La plata del cajón">
            <RadiosFin
              nombre="mov-fuente"
              etiqueta="De dónde sale la plata del cajón"
              valor={b.fuente}
              onValor={(v) => cambiar({ fuente: v })}
              opciones={[
                { valor: "caja", texto: origen?.cajaAbierta ? "Sale ahora de la caja abierta" : "La caja está cerrada", deshabilitada: !origen?.cajaAbierta },
                { valor: "egreso", texto: "La tienda ya registró la salida" },
              ]}
            />
          </CampoFin>
          {b.fuente === "egreso" && (
            <CampoFin
              etiqueta="¿Cuál salida?"
              htmlFor="mov-egreso"
              ayuda={
                salidas.estado === "leyendo" ? (
                  "Leyendo las salidas de este cajón…"
                ) : salidas.estado === "falla" ? (
                  <>
                    No se pudieron leer las salidas de este cajón.{" "}
                    <button
                      type="button"
                      className="btn-enlace"
                      onClick={() => {
                        setSalidasLeidas(null);
                        setIntentoSalidas((n) => n + 1);
                      }}
                    >
                      Volver a intentar
                    </button>
                  </>
                ) : egresosDelTipo.length === 0 ? (
                  "No hay salidas de este cajón en los últimos 60 días que no digan ya qué fueron."
                ) : (
                  "El monto es el de la salida."
                )
              }
              tono={salidas.estado !== "leyendo" && egresosDelTipo.length === 0 ? "aviso" : undefined}
            >
              <SelectFin
                id="mov-egreso"
                valor={b.egresoId}
                onValor={(egresoId) => cambiar({ egresoId })}
                marcador="Elige…"
                opciones={egresosDelTipo.map((e) => ({ valor: e.id, texto: textoSalida(e) }))}
                deshabilitado={salidas.estado !== "lista"}
              />
            </CampoFin>
          )}
        </div>
      )}

      {esDepositoMaquina && (
        <div data-sin-cascada data-guia="fin-dinero.mov-lotes">
          <CampoFin
            etiqueta="Qué días cubre este depósito"
            ayuda={
              lotes === null
                ? "Leyendo lo que la máquina todavía no depositó…"
                : lotesFalla
                  ? (
                    <>
                      No se pudo leer lo que esta máquina tiene por depositar.{" "}
                      <button type="button" className="btn-enlace" onClick={reintentar}>
                        Volver a intentar
                      </button>
                    </>
                  )
                : lotes.length === 0
                  ? "Esta máquina no tiene nada por depositar."
                  : "Lo cobrado con la máquina que ningún depósito cubre todavía. Vienen marcados los días anteriores al depósito (lo cobrado con tarjeta ese mismo día llega mañana); si llegó un solo pago (el QR de Izipay llega uno por uno), abre su día y marca solo ese."
            }
            tono={lotes !== null && lotes.length === 0 ? "aviso" : undefined}
          >
            {lotes && lotes.length > 0 && (
              <ul className="fin-lotes">
                {diasDeposito.map((d) => {
                  const l = d.lote;
                  const estado = estadoDia(d, eleccion);
                  const abierto = d.conDetalle && diasAbiertos.includes(l.clave);
                  return (
                    <li key={l.clave} className="fin-lote-grupo">
                      <div className="fin-lote">
                        <Casilla marcada={estado === "todo"} aMedias={estado === "parte"} onCambio={() => elegir((e) => alternarDia(d, e))} etiqueta={`${textoLote(l)} · ${soles(l.bruto)}`} />
                        <span className="fin-lote-texto">
                          {textoLote(l)}
                          {l.atrasado && (
                            <>
                              {" "}
                              <Chip tono="ambar">atrasado</Chip>
                            </>
                          )}
                          {textoDespuesDelDeposito(l) && (
                            <>
                              {" "}
                              <Chip tono="pizarra" title={textoDespuesDelDeposito(l) ?? undefined}>
                                después del depósito
                              </Chip>
                            </>
                          )}
                          {desdeDeLaMaquina && l.fecha < desdeDeLaMaquina && (
                            <>
                              {" "}
                              <Chip tono="pizarra" title="Es anterior al saldo de arranque de esta máquina: márcalo solo si este depósito lo cubre de verdad">antes del arranque</Chip>
                            </>
                          )}
                        </span>
                        <span className="fin-lote-dias">
                          {d.conDetalle ? (
                            <BotonVerMas forma="enlace" abierto={abierto} onCambiar={() => abrirDia(l.clave)} texto={textoCuantosPagos(d, eleccion)} controla={`pagos-${l.clave}`} />
                          ) : (
                            <>
                              {l.dias === 0 ? "hoy" : l.dias === 1 ? "ayer" : `hace ${l.dias} días`}
                              {l.esperado !== null && ` · comisión ≈ ${soles(l.esperado)}`}
                            </>
                          )}
                        </span>
                        <span className="fin-lote-monto">{soles(l.bruto)}</span>
                      </div>
                      {d.conDetalle && (
                        <FilasDeMas abierto={abierto} id={`pagos-${l.clave}`}>
                          <ul className="fin-lote-pagos" aria-label={`Pagos del ${textoLote(l)}`}>
                            {d.pagos.map((p) => {
                              const marcado = estado === "todo" || eleccion.pagos.includes(llavePago(p));
                              return (
                                <li key={llavePago(p)} className="fin-lote-pago">
                                  <Casilla marcada={marcado} onCambio={() => elegir((e) => alternarPago(d, p, e))} etiqueta={`${textoPago(p)} · ${solesDeCentimos(p.montoCentimos)}`} />
                                  <span className="fin-lote-texto">{textoPago(p)}</span>
                                  <span className="fin-lote-dias">{textoLlega(p)}</span>
                                  <span className="fin-lote-monto">{solesDeCentimos(p.montoCentimos)}</span>
                                </li>
                              );
                            })}
                          </ul>
                        </FilasDeMas>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {calzan.length > 0 && diaDelPago(calzan[0]!) && (
              <p className="nota-cayla sin-i mt-2">
                {calzan.length === 1
                  ? `${soles(cuentaAbono?.neto ?? 0)} es justo lo que deja un pago: ${textoPagoSuelto(calzan[0]!, textoLote(diaDelPago(calzan[0]!)!.lote))}.`
                  : `${calzan.length} pagos dejan justo ${soles(cuentaAbono?.neto ?? 0)}; Izipay los manda en orden, así que este suele ser el más antiguo: ${textoPagoSuelto(calzan[0]!, textoLote(diaDelPago(calzan[0]!)!.lote))}.`}{" "}
                <button type="button" className="btn-enlace" onClick={() => elegir(() => soloEstosPagos(diasDeposito, [calzan[0]!]))}>
                  Marcar solo ese pago
                </button>
              </p>
            )}
          </CampoFin>
        </div>
      )}

      {b.que === "pago_planilla" && (
        <div className="fin-dos-campos" data-sin-cascada data-guia="fin-dinero.mov-planilla">
          <CampoFin etiqueta="Qué parte pagas" htmlFor="mov-planilla-parte">
            <SelectFin<ConceptoPlanilla> id="mov-planilla-parte" valor={concepto} onValor={setConcepto} opciones={OPCIONES_CONCEPTO_PLANILLA} />
          </CampoFin>
          {concepto !== "sueldos" && (
            <CampoFin etiqueta="De qué mes es" htmlFor="mov-planilla-mes">
              <SelectFin<string> id="mov-planilla-mes" valor={mesPlanilla} onValor={setMesPlanilla} opciones={mesesPlanilla} />
            </CampoFin>
          )}
        </div>
      )}

      {b.que === "pago_sunat" && (
        <div className="space-y-3" data-sin-cascada data-guia="fin-dinero.mov-sunat">
          <CampoFin etiqueta="De qué mes es" htmlFor="mov-sunat-mes">
            <SelectFin<string> id="mov-sunat-mes" valor={sunat.mes} onValor={(mes) => setSunat((s) => ({ ...s, mes }))} opciones={mesesSunat} />
          </CampoFin>
          <div className="fin-dos-campos">
            <CampoFin etiqueta="IGV" htmlFor="mov-sunat-igv">
              <InputFin id="mov-sunat-igv" inputMode="decimal" value={sunat.igv} onChange={(e) => setSunat((s) => ({ ...s, igv: e.target.value }))} />
            </CampoFin>
            <CampoFin etiqueta="Impuesto a la renta" htmlFor="mov-sunat-renta">
              <InputFin id="mov-sunat-renta" inputMode="decimal" value={sunat.renta} onChange={(e) => setSunat((s) => ({ ...s, renta: e.target.value }))} />
            </CampoFin>
          </div>
        </div>
      )}

      <div className="fin-dos-campos" data-guia="fin-dinero.mov-monto">
        <CampoFin etiqueta={tipo === "abono_tarjeta" ? "Monto que llegó al banco" : b.que === "pago_sunat" ? "Total que salió del banco" : "Monto"} htmlFor="mov-monto">
          {b.que === "pago_sunat" ? (
            <InputFin id="mov-monto" readOnly value={soles(totalPagoSunat(sunat))} />
          ) : esCajon && b.fuente === "egreso" ? (
            <InputFin id="mov-monto" readOnly value={egresos.find((e) => e.id === b.egresoId) ? soles(egresos.find((e) => e.id === b.egresoId)!.monto) : "—"} />
          ) : (
            <InputFin id="mov-monto" inputMode="decimal" value={b.monto} onChange={(e) => cambiar({ monto: e.target.value })} placeholder={esDepositoMaquina ? ejemploMontoDeposito(cuentaAbono?.bruto ?? 0, cuentaAbono?.esperado ?? null, cuentaAbono?.dias ?? 0) : ejemploMontoMovimiento(b.que, origen)} />
          )}
        </CampoFin>
        <CampoFin etiqueta={nota.etiqueta} htmlFor="mov-ref">
          <InputFin id="mov-ref" value={b.referencia} onChange={(e) => cambiar({ referencia: e.target.value })} placeholder={nota.ejemplo ?? ejemploReferenciaDeposito(origen?.nombre)} maxLength={MAX_REFERENCIA_MOVIMIENTO} />
        </CampoFin>
      </div>

      {!esCajon && (
        <div className="fin-dos-campos" data-sin-cascada data-guia="fin-dinero.mov-fecha">
          <CampoFin etiqueta="Fecha" htmlFor="mov-fecha" ayuda={avisoFecha ?? undefined} tono={avisoFecha ? "aviso" : undefined}>
            <InputFin id="mov-fecha" type="date" max={hoy} value={b.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} />
          </CampoFin>
          {esDepositoMaquina && cuentaAbono && (
            <CampoFin etiqueta="Comisión real" ayuda="Lo cobrado esos días menos lo que llegó. Queda anotada como gasto de la empresa.">
              <SalidaFin>
                {cuentaAbono.dias === 0
                  ? "Marca los días"
                  : cuentaAbono.comision === null
                    ? `${soles(cuentaAbono.bruto)} cobrados en ${cuentaAbono.dias === 1 ? "1 día" : `${cuentaAbono.dias} días`} · escribe lo que llegó y verás la comisión`
                    : `${soles(cuentaAbono.comision)} · ${soles(cuentaAbono.bruto)} cobrados − ${soles(cuentaAbono.neto ?? 0)} llegaron${cuentaAbono.esperado !== null ? ` · esperada ≈ ${soles(cuentaAbono.esperado)}` : ""}`}
              </SalidaFin>
            </CampoFin>
          )}
        </div>
      )}
      {esDepositoMaquina && netoPropuesto !== null && (
        <p className="nota-cayla sin-i">
          Según la tarifa deberían llegar {soles(netoPropuesto)}.{" "}
          <button type="button" className="btn-enlace" onClick={() => cambiar({ monto: netoPropuesto.toFixed(2) })}>
            Usar ese monto
          </button>
        </p>
      )}
      {esDepositoMaquina && comisionRara && cuentaAbono?.comision !== null && cuentaAbono?.comision !== undefined && (
        <Aviso tono="atencion" titulo="Esta comisión se ve rara" chico>
          <p>{comisionRara} Revísala contra el extracto del banco.</p>
          <span className="mt-2 flex items-center gap-2 text-sm">
            <Casilla marcada={confirmada} onCambio={() => setComisionConfirmada(confirmada ? null : cuentaAbono.comision)} etiqueta="Sí, revisé el extracto: la comisión es esa" />
            Sí, revisé el extracto: la comisión es esa
          </span>
        </Aviso>
      )}
      {esDepositoMaquina && cuentaAbono?.comision !== null && cuentaAbono?.comision !== undefined && cuentaAbono.comision < 0 && (
        <Aviso tono="atencion" titulo="Llegó más de lo cobrado en los días marcados" chico>
          Marca los días que faltan (¿la máquina depositó la tarjeta y el QR juntos?) o revisa el monto.
        </Aviso>
      )}

      {esDepositoMaquina && lecturaPagos === "falla" && lecturaDias !== "falla" && maquinaId && (
        <Aviso
          chico
          tono="error"
          titulo="No se leyeron los cobros"
          className="my-3"
          accion={
            <button type="button" className="btn-enlace" onClick={reintentar}>
              Volver a intentar
            </button>
          }
        />
      )}
      <ComboResponsable control={responsable} deshabilitado={guardando} />
      {/* `pie-hoja-fijo`: en el celular «Registrar» no queda bajo el pliegue (auditoría /milimetro 2026-11-27, ADR-0710). */}
      <div className="fin-botones pie-hoja-fijo mt-4" data-guia="fin-dinero.mov-botones">
        <button type="button" className="btn-cayla btn-secundario" onClick={onCerrar} disabled={guardando}>
          Cancelar
        </button>
        <Boton
          peso="primario"
          cargando={guardando || cobros === "leyendo"}
          textoCargando={guardando ? "Registrando…" : "Leyendo cobros…"}
          type="button"
          onClick={guardar}
          disabled={guardando || cobros !== "lista" || !responsable.listo}
        >
          Registrar
        </Boton>
      </div>
    </Modal>
  );
}

function fuenteInicial(c: CuentaDinero | undefined): "caja" | "egreso" {
  return c?.tipo === "cajon" && !c.cajaAbierta ? "egreso" : "caja";
}

/** El borrador de cada «Qué pasó»: propone el cajón de la sede que se mira (o el primero abierto) y el primer banco. */
/** La cuenta de origen que una pantalla ya sabía al abrir el movimiento (el aviso de una máquina), si de verdad es una de las que ese movimiento ofrece. */
function origenDeArranque(que: QuePaso, origenId: string | undefined, cuentas: CuentaDinero[]): CuentaDinero | null {
  if (!origenId) return null;
  return cuentasPara(cuentas, opcionQuePaso(que).origen, "origen").find((c) => c.id === origenId) ?? null;
}

function inicialDe(que: QuePaso, cuentas: CuentaDinero[], ubicacionId: string | null, deuda: number, hoy: string, antes?: BorradorMovimiento): BorradorMovimiento {
  const op = opcionQuePaso(que);
  const origenes = cuentasPara(cuentas, op.origen, "origen");
  const destinos = cuentasPara(cuentas, op.destino, "destino");
  const preferido =
    origenes.find((c) => c.tipo === "cajon" && c.ubicacionId === ubicacionId && c.cajaAbierta) ??
    origenes.find((c) => c.ubicacionId === ubicacionId) ??
    origenes.find((c) => c.tipo === "cajon" && c.cajaAbierta) ??
    origenes[0];
  const destino = destinos.find((c) => c.id !== preferido?.id) ?? destinos[0];
  return {
    que,
    clase: que === "dueno_pone" ? "aporte" : deuda > 0 ? "devolucion_prestamo" : "retiro",
    origen: preferido?.id ?? "",
    // El depósito de una máquina no propone el primer banco: llega el suyo o se elige.
    destino: que === "abono_tarjeta" ? "" : (destino?.id ?? ""),
    monto: antes?.monto ?? "",
    referencia: antes?.referencia ?? "",
    comision: "",
    fecha: hoy,
    fuente: fuenteInicial(preferido),
    egresoId: "",
    // Quién se lleva la plata no viene elegido: quien anota no siempre es quien se la lleva (ADR-0713).
    seLaLleva: antes?.seLaLleva ?? "",
  };
}

export function MovimientoDetalleModal({ movimiento: m, onCerrar }: { movimiento: MovimientoDinero; onCerrar: () => void }) {
  const [anulando, setAnulando] = useState(false);
  if (anulando && esPorExplicar(m.tipo)) {
    // ADR-0742: resolverla es anularla diciendo qué fue; lo que de verdad pasó se anota después, como cualquier movimiento.
    return (
      <AnularModal
        titulo="Resolver la diferencia"
        subtitulo="Se anula y queda a la vista. Después anota lo que de verdad pasó."
        accion="Resolver"
        ejemplo={ejemploDeResolucion(m.tipo)}
        onCerrar={onCerrar}
        alConfirmar={(motivo) => createClient().rpc("anular_movimiento_dinero" as never, { p_id: m.id, p_motivo: motivo } as never)}
        exito="Resuelta: anota ahora lo que pasó"
        que="resolver la diferencia"
      />
    );
  }
  if (anulando) {
    return (
      <AnularModal
        titulo={`Anular ${TEXTO_MOVIMIENTO[m.tipo].toLowerCase()}`}
        subtitulo={`No se borra: queda a la vista como anulado, con el motivo y quién lo hizo.${m.cajaMovimientoId ? " La salida del cajón no vuelve sola: la plata sí salió; queda por clasificar." : ""}${m.comision > 0 ? " Su comisión se anula con él." : ""}`}
        accion="Anular movimiento"
        onCerrar={onCerrar}
        alConfirmar={(motivo) => createClient().rpc("anular_movimiento_dinero" as never, { p_id: m.id, p_motivo: motivo } as never)}
        exito="Movimiento anulado"
        que="anular el movimiento"
      />
    );
  }
  return (
    <Modal conCerrar
      variante="hoja"
      titulo={TEXTO_MOVIMIENTO[m.tipo]}
      subtitulo={[fechaCorta(m.fecha, true), m.referencia].filter(Boolean).join(" · ")}
      onClose={onCerrar}
      tamano="mediana"
    >
      <ListaDatos
        guia="fin-dinero.movimiento-detalle"
        filas={[
          { dato: "De", valor: puntasDelMovimiento(m).de },
          { dato: "A", valor: puntasDelMovimiento(m).a },
          { dato: m.tipo === "abono_tarjeta" ? "Llegó al banco" : "Monto", valor: soles(m.monto) },
          ...(m.comision > 0 ? [{ dato: "Comisión de la máquina (queda como gasto)", valor: soles(m.comision) }] : []),
          { dato: "Estado", valor: m.estimado ? <Chip tono="ambar">Estimado</Chip> : <Chip tono={m.estado === "anulado" ? "apagado" : "verde"}>{m.estado === "anulado" ? "Anulado" : "Vigente"}</Chip> },
          ...(m.registradoPor ? [{ dato: "Lo registró", valor: m.registradoPor, tenue: true }] : []),
          ...(m.motivoAnulacion ? [{ dato: "Anulado", valor: `${m.motivoAnulacion}${m.anuladoPor ? ` · ${m.anuladoPor}` : ""}`, tenue: true }] : []),
        ]}
      />
      {m.estimado && <ReemplazarEstimado movimientoId={m.id} onHecho={onCerrar} />}
      <div className="fin-botones">
        {m.puedeAnular && (
          <button type="button" className="btn-cayla btn-sutil" onClick={() => setAnulando(true)}>
            {esPorExplicar(m.tipo) ? "Resolver…" : "Anular…"}
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Anular con motivo, firmado con el responsable (movimiento o saldo del banco). */
function AnularModal({
  titulo,
  subtitulo,
  accion,
  onCerrar,
  alConfirmar,
  exito,
  que,
  ejemplo = "Ej. se registró dos veces",
}: {
  titulo: string;
  subtitulo: string;
  accion: string;
  ejemplo?: string;
  onCerrar: () => void;
  /** La consulta SIN ejecutar (se le agrega la firma del responsable antes de mandarla). */
  alConfirmar: (motivo: string) => Consulta;
  exito: string;
  que: string;
}) {
  const router = useRouter();
  const responsable = useResponsable();
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function anular() {
    if (!motivo.trim()) return avisar.error("Di por qué se anula.");
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    setGuardando(true);
    const { error } = await firmar(alConfirmar(motivo.trim()) as never, responsable.firma());
    setGuardando(false);
    responsable.despues(error);
    if (error) return avisar.error(traducirError(error, que));
    avisar.exito(exito);
    onCerrar();
    router.refresh();
  }

  return (
    <Modal variante="hoja" titulo={titulo} subtitulo={subtitulo} onClose={onCerrar} tamano="mediana">
      <CampoFin etiqueta="Motivo" htmlFor="anular-motivo">
        <InputFin id="anular-motivo" value={motivo} onChange={(ev) => setMotivo(ev.target.value)} placeholder={ejemplo} />
      </CampoFin>
      <ComboResponsable control={responsable} deshabilitado={guardando} />
      <AvisoNoSeDeshace className="mt-4" />
      <div className="fin-botones mt-4">
        <button type="button" className="btn-cayla btn-secundario" onClick={onCerrar} disabled={guardando}>
          Volver
        </button>
        <Boton peso="primario" cargando={guardando} textoCargando="Anulando…" type="button" onClick={anular} disabled={guardando || !responsable.listo}>
          {accion}
        </Boton>
      </div>
    </Modal>
  );
}
