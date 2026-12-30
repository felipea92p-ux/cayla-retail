"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { esRespuestaIncierta, traducirError } from "@/lib/error-escritura";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { Chip } from "@/components/ui/Chip";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { ChipEstado, MetaCompra, formatearHora } from "@/components/ComprasAgrupadas";
import { ImpactoVista } from "@/components/CambioResumen";
import {
  BotonPrincipal,
  BotonSecundario,
  Dato,
  EncabezadoFlujo,
  OPCION_ACTIVA,
  OPCION_INACTIVA,
  PanelValidaciones,
  PieDelPaso,
  useEscapeRetrocede,
  useFocoAlCambiarDePaso,
  useVistaDelPaso,
} from "@/components/FlujoGuiado";
import type { LineaVentaReciente } from "@/lib/ventas-v2";
import { etiquetaDia, primerBloqueo, unidadesDisponibles, varianteLegible, type Validacion } from "@/lib/cambios-reglas";
import {
  DESTINOS_DANADA,
  MOTIVOS_DEVOLUCION,
  condicionDeItem,
  esDevolucionTotal,
  estadoPrendaDevolucion,
  etiquetaCondicion,
  impactoDevolucion,
  textoEsperaSunat,
  textoMotivo,
  textoNotaReservada,
  validarDevolucion,
  valorPagado,
  type DestinoDanada,
  type ItemElegido,
  type MotivoDevolucion,
} from "@/lib/devoluciones-reglas";
import { soles } from "@/lib/compras-reglas";
import { codigoPrenda } from "@/lib/prenda-reglas";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { CLASE_MONTO_ILEGIBLE } from "@/components/ui/CampoMonto";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { useTrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import { avisosDeLaDevolucion, type DevolucionArmada } from "@/lib/devoluciones-cambio-de-sede";
import { Casilla } from "@/components/ui/Casilla";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import { CamposReembolso, useDatosParaAprobar, useReembolso } from "@/components/devoluciones/Reembolso";

const CANTIDAD_A_DEVOLVER = reglaDeEntero();
const PASOS = ["Venta", "Prendas", "Detalle", "Confirmación"] as const;
type Paso = 2 | 3 | 4 | "exito";

const TITULOS: Record<Paso, string> = {
  2: "¿Qué prendas devuelve?",
  3: "¿Por qué la devuelve y en qué estado?",
  4: "Revisa y registra la devolución",
  exito: "Devolución registrada",
};

type Resultado = {
  operacion: string;
  prendas: { referencia: string; talla: string | null; color: string | null; cantidad: number }[];
  valorPagado: number;
  /** Cómo quedó la aprobación (ADR-0718). `incierta`: se cortó la respuesta y NO se sabe si se aprobó: nunca se dice que no. */
  aprobacion: { estado: "pendiente" } | { estado: "aprobada"; nota: string | null } | { estado: "fallo"; mensaje: string } | { estado: "incierta" };
};

const ESTADO_APROBACION: Record<Resultado["aprobacion"]["estado"], string> = {
  aprobada: "Aprobada",
  pendiente: "Pendiente de aprobación",
  fallo: "Pendiente de aprobación",
  incierta: "Sin confirmar",
};

const TEXTO_APROBACION: Record<Resultado["aprobacion"]["estado"], string> = {
  aprobada: "Las prendas ya entraron al stock de la tienda.",
  pendiente: "Queda pendiente de aprobación: el stock y la caja no cambian hasta que la revises y la apruebes.",
  fallo: "Queda pendiente de aprobación: el stock y la caja no cambiaron.",
  incierta: "La devolución quedó registrada, pero la respuesta de la aprobación no llegó.",
};

/** Por defecto, una unidad y vuelve impecable (lo normal). El motivo y el estado de las
 *  dañadas sí los elige la colaboradora — nada se preselecciona a ciegas (ADR-0044). */
function itemInicial(): ItemElegido {
  return { cantidad: 1, grupo: "vendible", destino: null };
}

/**
 * La devolución guiada (2026-09-18), con el mismo modelo que el cambio guiado (ADR-0125):
 * Venta → Prendas → Detalle → Confirmación → registrada, en la misma página, sin modal.
 *
 * Lo propio de una devolución:
 * - Se elige UNA O VARIAS prendas de la boleta y todas viajan en una sola devolución
 *   (`crear_devolucion` recibe la lista): la pantalla de antes creaba una por prenda, y cada
 *   una aprobada emitía su propia nota de crédito parcial.
 * - Registrar NO mueve nada; aprobar mueve stock, nota de crédito y reembolso. Desde ADR-0718 el último paso hace las dos
 *   cosas de una («Registrar y aprobar», con el reembolso ahí y una sola firma); «Dejar pendiente» la deja para «Por aprobar».
 *   Con la boleta sin aceptar por SUNAT solo se puede dejar pendiente. Aprueba quien ve Devoluciones en la tienda (ADR-0534).
 * - R-37: primero un cambio. En el paso de las prendas hay un salto a Cambios sobre esa
 *   misma prenda.
 */
export function DevolucionesFlujo({
  venta,
  lineaInicialId,
  ubicacionId,
  sede,
  ahora,
  cajaAbierta,
  onCerrar,
  onNuevo,
  onIrAAprobar,
}: {
  /** Las prendas de la compra elegida (el paso "Venta" ya quedó hecho al entrar). */
  venta: LineaVentaReciente[];
  lineaInicialId: string | null;
  ubicacionId: string;
  sede: string;
  /** Nombre de la sesión. Ya no se muestra: «Lo registra» es el responsable elegido (ADR-0161). */
  colaboradora: string;
  ahora: Date;
  /** Hay caja abierta en la tienda: sin ella no se reembolsa en efectivo. */
  cajaAbierta: boolean;
  onCerrar: () => void;
  onNuevo: () => void;
  onIrAAprobar: () => void;
}) {
  const router = useRouter();
  const compra = venta[0]!;
  // La devolución a medio armar es de SU sede (Felipe, 2026-10-11): si se vuelve a una sede con una guardada, se sigue en el mismo paso
  // (el panel ya retomó la venta).
  const { inicial: guardado, reportar: reportarDevolucion } = useTrabajoPorSede<DevolucionArmada>(ubicacionId);
  // Quién solicita la devolución (ADR-0161). La aprueba quien ve Devoluciones en esta tienda (ADR-0534), con el mismo combo.
  const responsable = useResponsable({ ubicacionId, etiqueta: sede }, { modo: "atencion" }); // atiende a la clienta: vacío al abrir
  const nombreResponsable = responsable.lista.elegibles.find((p) => p.personaId === responsable.elegidoId)?.nombre ?? null;
  const [paso, setPaso] = useState<Paso>(guardado?.paso ?? 2);
  const [elegidas, setElegidas] = useState<Record<string, ItemElegido>>(() =>
    guardado ? guardado.elegidas : lineaInicialId ? { [lineaInicialId]: itemInicial() } : {},
  );
  const [motivo, setMotivo] = useState<MotivoDevolucion | null>(guardado?.motivo ?? null);
  const [detalle, setDetalle] = useState(guardado?.detalle ?? "");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // El último error fue un corte (la respuesta no llegó): no se sabe si la devolución se guardó, y el título no puede decir que no.
  const [errorIncierto, setErrorIncierto] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [avisoContinuar, setAvisoContinuar] = useState<string | null>(null);
  const escrita = useCantidadEscrita(CANTIDAD_A_DEVOLVER);
  // Doble clic: el estado `enviando` tarda un render en apagar el botón; el ref es inmediato.
  const enviandoAhora = useRef(false);
  // La marca de ESTA devolución (20261015162000): el navegador puede reenviar el envío por su cuenta si la conexión se corta, y la
  // persona puede reintentar tras un corte. Con la misma marca, la base devuelve la devolución que ya guardó en vez de crear otra;
  // con otra devolución, la rechaza (`token_reusado`). Una por cada devolución que se arma: «Registrar otra» monta el flujo de nuevo.
  const token = useRef<string>(guardado?.token ?? crypto.randomUUID());

  // Lo armado, al día, para `TrabajoPorSede`: si la sede cambia, la devolución queda guardada en ESTA sede. Registrada, ya no hay nada
  // que guardar.
  useEffect(() => {
    reportarDevolucion(
      paso !== "exito"
        ? {
            etiqueta: sede,
            unidades: Object.values(elegidas).reduce((a, i) => a + i.cantidad, 0),
            trabajo: { venta, lineaInicialId, paso, elegidas, motivo, detalle, token: token.current },
            ...avisosDeLaDevolucion({ etiqueta: sede, clienta: compra.clienta, comprobante: compra.comprobante }),
          }
        : null,
    );
  }, [reportarDevolucion, paso, sede, elegidas, motivo, detalle, venta, lineaInicialId, compra.clienta, compra.comprobante]);

  const raiz = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const refMotivo = useRef<HTMLFieldSetElement>(null);
  const refDetalle = useRef<HTMLInputElement>(null);
  const refEstados = useRef<HTMLDivElement>(null);

  const lineasElegidas = venta.filter((l) => elegidas[l.ventaItemId]);
  const validaciones: Validacion[] = validarDevolucion({
    venta: { comprobante: compra.comprobante, creadoEn: compra.creadoEn, anulada: compra.anulada },
    ahora,
    elegidas: lineasElegidas.map((l) => ({ referencia: l.referencia, disponible: unidadesDisponibles(l), item: elegidas[l.ventaItemId]! })),
    motivo,
    detalle,
  });
  const bloqueo = primerBloqueo(validaciones);

  const valorTotal = Math.round(lineasElegidas.reduce((suma, l) => suma + valorPagado(l, elegidas[l.ventaItemId]!.cantidad), 0) * 100) / 100;
  const cantidades = Object.fromEntries(lineasElegidas.map((l) => [l.ventaItemId, elegidas[l.ventaItemId]!.cantidad]));
  const impacto = impactoDevolucion({
    prendas: lineasElegidas.flatMap((l) => {
      const condicion = condicionDeItem(elegidas[l.ventaItemId]!);
      return condicion ? [{ prenda: `${l.referencia} · ${varianteLegible(l)}`, cantidad: elegidas[l.ventaItemId]!.cantidad, condicion }] : [];
    }),
    sede,
    valorPagado: valorTotal,
    comprobanteAceptado: compra.comprobanteAceptado,
    esTotal: esDevolucionTotal(venta, cantidades),
  });

  // Para «Registrar y aprobar»: la boleta en SUNAT y cómo se pagó, leídas al llegar al último paso.
  const paraAprobar = useDatosParaAprobar(compra.ventaId, paso === 4);
  const reembolso = useReembolso({
    ubicacionId,
    valorPagado: valorTotal,
    pagos: paraAprobar.datos?.pagos ?? [],
    cajaAbierta,
    sinAceptar: paraAprobar.datos?.sinAceptar ?? null,
    activo: paso === 4,
  });
  const seAprueba = paraAprobar.datos !== null && paraAprobar.datos.sinAceptar === null;
  // La base rechaza reembolsar más de lo pagado: aquí se frena ANTES, o quedaría registrada y sin aprobar.
  const reembolsoDeMas = reembolso.montoNumero !== null && reembolso.montoNumero > valorTotal;
  const aprobacionFrenada = !!reembolso.revision.bloqueo || reembolsoDeMas;

  useVistaDelPaso(paso, raiz, titulo);
  // Si la base rechazó la devolución, el foco va al aviso, al lado del botón.
  useFocoAlCambiarDePaso(errorRef, error);

  function retroceder() {
    setAvisoContinuar(null);
    setError(null);
    if (paso === 4) setPaso(3);
    else if (paso === 3) setPaso(2);
    else onCerrar();
  }
  useEscapeRetrocede(retroceder, !enviando && paso !== "exito");

  function alternarPrenda(l: LineaVentaReciente) {
    setAvisoContinuar(null);
    setElegidas((actual) => {
      if (!actual[l.ventaItemId]) return { ...actual, [l.ventaItemId]: itemInicial() };
      return Object.fromEntries(Object.entries(actual).filter(([id]) => id !== l.ventaItemId));
    });
  }

  function cambiarItem(id: string, cambio: Partial<ItemElegido>) {
    setAvisoContinuar(null);
    setElegidas((actual) => (actual[id] ? { ...actual, [id]: { ...actual[id]!, ...cambio } } : actual));
  }

  function continuarDesdePrendas() {
    // Lo escrito en «¿Cuántas devuelve?» no valió: antes de seguir con lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (escrita.frenar()) return;
    if (lineasElegidas.length === 0) {
      setAvisoContinuar("Elige al menos una prenda.");
      return;
    }
    setAvisoContinuar(null);
    setPaso(3);
  }

  function continuarAConfirmar() {
    if (!bloqueo) {
      setAvisoContinuar(null);
      setPaso(4);
      return;
    }
    setAvisoContinuar(bloqueo.detalle ? `${bloqueo.titulo}. ${bloqueo.detalle}` : `${bloqueo.titulo}.`);
    // Lo de la compra o la cantidad de las prendas se corrige en el paso anterior; el resto,
    // en este mismo paso, con el foco en el campo que falta.
    if (bloqueo.clave === "compra" || bloqueo.clave === "prendas") {
      setPaso(2);
      return;
    }
    const destino =
      bloqueo.clave === "motivo"
        ? motivo === "otro"
          ? refDetalle.current
          : refMotivo.current?.querySelector<HTMLElement>("button")
        : bloqueo.clave === "estado"
          ? refEstados.current?.querySelector<HTMLElement>("[data-falta-destino] button")
          : null;
    destino?.focus();
  }

  async function registrar(aprobar: boolean) {
    if (enviandoAhora.current) return;
    if (bloqueo || !motivo) {
      setPaso(3);
      return;
    }
    if (!responsable.listo) {
      setErrorIncierto(false);
      setError(responsable.motivo);
      return;
    }
    if (aprobar && (!seAprueba || aprobacionFrenada)) return;
    // Una sola firma para registrar y aprobar: se toma antes, porque `despues` vuelve a dejar el combo como vino.
    const firma = responsable.firma();
    const items = lineasElegidas.map((l) => ({
      venta_item_id: l.ventaItemId,
      cantidad: elegidas[l.ventaItemId]!.cantidad,
      condicion: condicionDeItem(elegidas[l.ventaItemId]!),
    }));
    enviandoAhora.current = true;
    setEnviando(true);
    setError(null);
    const { data, error: fallo } = await firmar(
      createClient().rpc("crear_devolucion", {
        p_venta_id: compra.ventaId,
        p_ubicacion_id: ubicacionId,
        p_items: items,
        p_motivo: textoMotivo(motivo, detalle),
        // D-79: el código cerrado va aparte del texto libre de arriba — ver
        // devoluciones-reglas.ts. `bloqueo || !motivo` ya frenó más arriba si faltara.
        p_motivo_codigo: motivo,
        p_token: token.current,
      }),
      firma,
    );
    if (fallo) {
      enviandoAhora.current = false;
      setEnviando(false);
      responsable.despues(fallo);
      setErrorIncierto(esRespuestaIncierta(fallo));
      setError(traducirError(fallo, "registrar la devolución"));
      return;
    }
    // Ya está registrada. Si ahora la aprobación no sale, queda pendiente (como antes de ADR-0718) y se dice por qué.
    let aprobacion: Resultado["aprobacion"] = { estado: "pendiente" };
    let falloDeBase: Parameters<typeof responsable.despues>[0] = null;
    if (aprobar) {
      const r = await firmar(createClient().rpc("aprobar_devolucion", { p_devolucion_id: String(data), ...reembolso.params } as never), firma);
      if (!r.error) {
        const nota = (r.data as { nota_credito_id: string | null; nota_credito_serie: string; nota_credito_numero: number }[] | null)?.[0];
        aprobacion = { estado: "aprobada", nota: nota?.nota_credito_id ? textoNotaReservada(nota.nota_credito_serie, nota.nota_credito_numero) : null };
      } else if (/ya está aprobada/i.test(r.error.message ?? "")) {
        // El navegador puede reenviar el envío por su cuenta: la segunda respuesta dice que ya estaba aprobada.
        aprobacion = { estado: "aprobada", nota: null };
      } else if (esRespuestaIncierta(r.error)) {
        aprobacion = { estado: "incierta" };
      } else {
        falloDeBase = r.error;
        aprobacion = { estado: "fallo", mensaje: traducirError(r.error, "aprobar la devolución") };
      }
    }
    enviandoAhora.current = false;
    setEnviando(false);
    responsable.despues(falloDeBase);
    setResultado({
      operacion: String(data ?? "").slice(0, 8).toUpperCase(),
      prendas: lineasElegidas.map((l) => ({ referencia: l.referencia, talla: l.talla, color: l.color, cantidad: elegidas[l.ventaItemId]!.cantidad })),
      valorPagado: valorTotal,
      aprobacion,
    });
    setPaso("exito");
    // «Por aprobar» y las cifras de arriba se ponen al día por detrás.
    router.refresh();
  }

  // Un salto a Cambios sobre la prenda elegida; con varias (o ninguna), a la compra.
  const idParaCambio = lineasElegidas.length === 1 ? lineasElegidas[0]!.ventaItemId : null;
  const enlaceCambios = idParaCambio
    ? `/cambios?item=${idParaCambio}`
    : compra.comprobante
      ? `/cambios?q=${encodeURIComponent(compra.comprobante.split(" ").pop() ?? "")}`
      : "/cambios";

  return (
    <div ref={raiz} className="scroll-mt-8 space-y-6">
      {paso !== "exito" && (
        <EncabezadoFlujo
          volverA="Volver a Devoluciones"
          onVolver={onCerrar}
          deshabilitado={enviando}
          pasos={PASOS}
          actual={paso}
          onIrAPaso={(n) => (n === 1 ? onCerrar() : setPaso(n as Paso))}
          titulo={TITULOS[paso]}
          refTitulo={titulo}
        />
      )}

      {paso === 2 && (
        <div className="anim-revelar space-y-5">
          {/* Las tarjetas del flujo son la placa Serena (`posv-placa`, vidrio/posventa.css). */}
          <div className="posv-placa p-5 sm:p-6">
            <MetaCompra compra={compra} dia={etiquetaDia(compra.creadoEn, ahora)} />
            {/* `min-w-0`: el fieldset no crece al ancho mínimo de su fila (a 375 px la fila se salía 12 px de la tarjeta). */}
            <fieldset data-guia="devolucion.prendas" className="mt-4 min-w-0">
              <legend className="sr-only">Prendas que el cliente quiere devolver</legend>
              <div className="space-y-1.5">
                {venta.map((l) => {
                  const estado = estadoPrendaDevolucion(l, ahora);
                  const item = elegidas[l.ventaItemId];
                  const disponibles = unidadesDisponibles(l);
                  return (
                    <div key={l.ventaItemId} data-elegida={item ? "" : undefined} className="posv-fila rounded-lg transition-colors duration-(--t-resp)">
                      <label
                        data-tocable={estado.devolvible ? "" : undefined}
                        className={`posv-fila flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg p-3 transition-colors duration-(--t-resp) ${
                          estado.devolvible ? "cursor-pointer" : "cursor-not-allowed"
                        }`}
                      >
                        <Casilla
                          marcada={!!item}
                          disabled={!estado.devolvible}
                          onCambio={() => alternarPrenda(l)}
                          etiqueta={`Devolver ${l.referencia} ${varianteLegible(l)}`}
                          className="shrink-0"
                        />
                        <MiniaturaPrenda fotoUrl={l.fotoUrl} colorHex={l.colorHex} tamano="lg" />
                        <span className={`min-w-0 flex-1 ${estado.devolvible ? "" : "opacity-60"}`}>
                          <span className="block text-sm font-semibold text-tinta">{l.referencia}</span>
                          <span className="block text-sm text-tinta/75">{varianteLegible(l)}</span>
                          <span className="mt-0.5 block text-sm text-tinta/70">
                            <span className="font-mono">{codigoPrenda(l)}</span> · {soles(l.precioUnitario)}
                          </span>
                        </span>
                        {/* En el celular el chip baja a su propia línea, alineado con el texto (como en Cambios). */}
                        <span className="max-sm:basis-full max-sm:pl-9">
                          <ChipEstado estado={estado} />
                        </span>
                      </label>
                      {item && disponibles > 1 && (
                        <div className="flex items-center gap-3 px-3 pb-3 pl-[3.25rem]">
                          <label htmlFor={`cantidad-${l.ventaItemId}`} className="text-sm text-tinta/75">
                            ¿Cuántas devuelve? <span className="text-tinta/65">(quedan {disponibles})</span>
                          </label>
                          <input
                            id={`cantidad-${l.ventaItemId}`}
                            {...escrita.campo(l.ventaItemId, String(item.cantidad), (v) => cambiarItem(l.ventaItemId, { cantidad: Math.max(1, Math.min(disponibles, Number(v) || 1)) }), disponibles)}
                            className={`caja-campo-input w-20 text-sm ${CLASE_MONTO_ILEGIBLE}`}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* R-37: primero se intenta un cambio; la devolución es para cuando no hay talla ni
              nada de su agrado. */}
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 posv-placa-plana rounded-tarjeta px-5 py-4 text-sm">
            <p className="max-w-xl text-tinta/80">
              <span className="font-semibold text-tinta">¿Le sirve otra talla o color?</span> Primero prueba un cambio; si no hay lo que busca, sigue con la devolución.
            </p>
            <Link
              href={enlaceCambios}
              className="btn-enlace inline-flex items-center gap-1.5 font-semibold"
            >
              Cambiar por otra prenda
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>

          <PieDelPaso aviso={escrita.problema ?? avisoContinuar} guia="devolucion.pie-prendas">
            <Volver onClick={onCerrar} a="Volver a elegir otra venta" />
            <BotonPrincipal onClick={continuarDesdePrendas}>
              Continuar
              <ArrowRight className="h-4 w-4" aria-hidden />
            </BotonPrincipal>
          </PieDelPaso>
        </div>
      )}

      {paso === 3 && (
        <div className="anim-revelar space-y-5">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="posv-placa space-y-9 p-5 sm:p-7">
              <fieldset ref={refMotivo} data-guia="devolucion.motivo">
                <legend className="text-sm font-semibold text-tinta">¿Por qué la devuelve?</legend>
                <div className="mt-3 flex flex-wrap gap-2">
                  {MOTIVOS_DEVOLUCION.map((m) => (
                    <button
                      key={m.valor}
                      type="button"
                      aria-pressed={motivo === m.valor}
                      className={motivo === m.valor ? OPCION_ACTIVA : OPCION_INACTIVA}
                      onClick={() => {
                        setAvisoContinuar(null);
                        setMotivo(m.valor);
                      }}
                    >
                      {m.etiqueta}
                    </button>
                  ))}
                </div>
                <div className="campo mt-4 max-w-md">
                  <label htmlFor="devolucion-detalle" className="campo-etiqueta">
                    {motivo === "otro" ? "¿Cuál es el motivo?" : "Algo más que anotar (opcional)"}
                  </label>
                  <input
                    ref={refDetalle}
                    id="devolucion-detalle"
                    type="text"
                    value={detalle}
                    onChange={(e) => {
                      setAvisoContinuar(null);
                      setDetalle(e.target.value);
                    }}
                    placeholder={motivo === "defecto" ? "Ej. costura abierta en la manga" : "Lo que el cliente cuente"}
                    className="caja-campo-input mt-1.5 w-full text-sm"
                  />
                </div>
              </fieldset>

              <div ref={refEstados} className="space-y-6">
                <TituloGrupo>¿En qué estado vuelve cada prenda?</TituloGrupo>
                {lineasElegidas.map((l) => (
                  <EstadoDeLaPrenda key={l.ventaItemId} linea={l} item={elegidas[l.ventaItemId]!} onCambio={(c) => cambiarItem(l.ventaItemId, c)} />
                ))}
              </div>
            </div>
            {/* El impacto aparece en cuanto hay al menos una prenda con su estado elegido. */}
            <PanelValidaciones validaciones={validaciones} impacto={impacto.inventario.length > 0 ? impacto : null} />
          </div>
          <PieDelPaso aviso={avisoContinuar} guia="devolucion.pie-motivo">
            <Volver onClick={retroceder} a="Volver al paso anterior" />
            <BotonPrincipal onClick={continuarAConfirmar}>
              Revisar la devolución
              <ArrowRight className="h-4 w-4" aria-hidden />
            </BotonPrincipal>
          </PieDelPaso>
        </div>
      )}

      {paso === 4 && (
        <div className="anim-revelar space-y-5">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
            <div className="posv-placa space-y-8 p-5 sm:p-7">
              <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
                <Dato titulo="Venta">
                  {compra.comprobante ?? "Venta sin comprobante"} · {etiquetaDia(compra.creadoEn, ahora).toLowerCase()} {formatearHora(compra.creadoEn)}
                </Dato>
                <Dato titulo="Cliente">{compra.clienta ?? "No quedó registrado en la venta"}</Dato>
                <Dato titulo="Se registra en">{sede}</Dato>
                {/* Con el combo (ADR-0161) la registra el responsable elegido, no la cuenta de la sesión. */}
                <Dato titulo="Lo registra">{nombreResponsable ?? "Elige abajo en «Responsable»"}</Dato>
                <Dato titulo="Motivo">{textoMotivo(motivo, detalle) || "—"}</Dato>
                <Dato titulo="Lo que pagó por esto">{soles(valorTotal)}</Dato>
              </dl>

              <div>
                <TituloGrupo>{lineasElegidas.length === 1 ? "Prenda que devuelve" : "Prendas que devuelve"}</TituloGrupo>
                <ul className="mt-3 space-y-2.5">
                  {lineasElegidas.map((l) => {
                    const item = elegidas[l.ventaItemId]!;
                    const condicion = condicionDeItem(item);
                    return (
                      <li key={l.ventaItemId} className="posv-placa-plana flex flex-wrap items-center gap-3 rounded-xl p-3">
                        <MiniaturaPrenda fotoUrl={l.fotoUrl} colorHex={l.colorHex} tamano="lg" />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-tinta">
                            {l.referencia} <span className="font-normal text-tinta/70">× {item.cantidad}</span>
                          </p>
                          <p className="text-sm text-tinta/75">{varianteLegible(l)}</p>
                          <p className="mt-0.5 text-sm text-tinta/70">
                            <span className="font-mono">{codigoPrenda(l)}</span> · {soles(valorPagado(l, item.cantidad))}
                          </p>
                        </div>
                        <Chip tono={condicion === "vendible" ? "neutro" : "ambar"} versalitas={false}>
                          {condicion ? etiquetaCondicion(condicion) : "—"}
                        </Chip>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="border-t border-tinta/[0.08] pt-7">
                <ImpactoVista impacto={impacto} />
              </div>
            </div>
            <PanelValidaciones validaciones={validaciones} />
          </div>

          {paraAprobar.datos?.sinAceptar ? (
            <Aviso tono="atencion" titulo="Quedará pendiente de aprobación.">
              {textoEsperaSunat(paraAprobar.datos.sinAceptar)}
            </Aviso>
          ) : seAprueba ? (
            <div data-guia="devolucion.reembolso" className="posv-placa p-5 sm:p-7">
              <CamposReembolso r={reembolso} id="nueva-devolucion" />
              <p className="mt-4 text-sm text-secundario">Al aprobarla, las prendas vuelven al piso o entran a cuarentena.</p>
            </div>
          ) : (
            !paraAprobar.cargando && (
              <Aviso tono="atencion" titulo="Quedará pendiente de aprobación.">
                No se pudo revisar la boleta de esta venta. Regístrala y apruébala después en «Por aprobar».
              </Aviso>
            )
          )}

          <div data-guia="devolucion.responsable">
            <ComboResponsable control={responsable} deshabilitado={enviando} className="max-w-sm" />
          </div>

          {error && (
            // La base rechazó la operación: el aviso recibe el foco para que se lea y se oiga sin buscarlo. `traducirError` abre con
            // «No se pudo …» cuando no reconoce el error; con un mensaje de la base hay que decir además que no se guardó nada.
            <Aviso tono="error" ref={errorRef} enfocable titulo={errorIncierto ? "No sabemos si se registró." : error.startsWith("No se pudo") ? undefined : "No se registró la devolución."}>
              {error}
            </Aviso>
          )}

          <PieDelPaso aviso={null} guia="devolucion.confirmar">
            <Volver onClick={retroceder} deshabilitado={enviando} a="Volver al paso anterior" />
            <div className="flex flex-wrap items-center gap-2">
              <BotonSecundario onClick={onCerrar} disabled={enviando}>
                Cancelar
              </BotonSecundario>
              {seAprueba || paraAprobar.cargando ? (
                <>
                  <BotonSecundario onClick={() => void registrar(false)} disabled={enviando || !responsable.listo}>
                    Dejar pendiente
                  </BotonSecundario>
                  <BotonPrincipal
                    onClick={() => void registrar(true)}
                    cargando={enviando}
                    textoCargando="Registrando…"
                    disabled={!responsable.listo || !seAprueba || aprobacionFrenada}
                    // Lo que SALE de plata al aprobar, nunca el valor de las prendas: sin monto, se dice que no hay reembolso.
                    monto={reembolso.hayReembolso ? soles(reembolso.montoNumero ?? 0) : "Sin reembolso"}
                  >
                    <Check className="h-4 w-4" aria-hidden />
                    Registrar y aprobar
                  </BotonPrincipal>
                </>
              ) : (
                <BotonPrincipal onClick={() => void registrar(false)} cargando={enviando} textoCargando="Registrando…" disabled={!responsable.listo} monto={soles(valorTotal)}>
                  <Check className="h-4 w-4" aria-hidden />
                  Registrar y dejar pendiente
                </BotonPrincipal>
              )}
            </div>
          </PieDelPaso>
        </div>
      )}

      {paso === "exito" && resultado && (
        <div className="posv-placa anim-revelar mx-auto max-w-2xl p-6 text-center sm:p-10">
          <CheckCircle2 className="anim-asentar mx-auto h-11 w-11 text-verde-profundo" aria-hidden />
          <h2 ref={titulo} tabIndex={-1} className="font-display mt-4 text-3xl text-tinta outline-none">
            {resultado.aprobacion.estado === "aprobada" ? "Devolución aprobada" : TITULOS.exito}
          </h2>
          <p className="mt-2 text-sm text-secundario">{TEXTO_APROBACION[resultado.aprobacion.estado]}</p>
          {resultado.aprobacion.estado === "aprobada" && resultado.aprobacion.nota && <p className="mt-2 text-sm text-secundario">{resultado.aprobacion.nota}</p>}
          {resultado.aprobacion.estado === "fallo" && (
            <div className="mt-4 text-left">
              <Aviso tono="error" titulo="Quedó registrada, pero no se aprobó.">
                {resultado.aprobacion.mensaje}
              </Aviso>
            </div>
          )}
          {resultado.aprobacion.estado === "incierta" && (
            <div className="mt-4 text-left">
              <Aviso tono="atencion" titulo="No sabemos si se aprobó.">
                Antes de entregar plata o repetirla, mírala en «Resueltas» y en «Por aprobar».
              </Aviso>
            </div>
          )}
          <dl className="mt-8 grid gap-4 text-left text-sm sm:grid-cols-2">
            <Dato titulo="Devuelve">
              {resultado.prendas.map((p) => `${p.referencia} · ${varianteLegible(p)}${p.cantidad > 1 ? ` (×${p.cantidad})` : ""}`).join(", ")}
            </Dato>
            <Dato titulo="Lo que pagó por esto">{soles(resultado.valorPagado)}</Dato>
            <Dato titulo="Estado">{ESTADO_APROBACION[resultado.aprobacion.estado]}</Dato>
            <Dato titulo="N.º de operación">
              <span className="font-mono">{resultado.operacion}</span>
            </Dato>
          </dl>
          <div className="mt-9 flex flex-wrap justify-center gap-2">
            {resultado.aprobacion.estado === "aprobada" ? (
              <BotonPrincipal onClick={onNuevo}>Nueva devolución</BotonPrincipal>
            ) : (
              <>
                <BotonPrincipal onClick={onIrAAprobar}>{resultado.aprobacion.estado === "incierta" ? "Revisar en Devoluciones" : "Revisar y aprobar"}</BotonPrincipal>
                <BotonSecundario onClick={onNuevo}>Nueva devolución</BotonSecundario>
              </>
            )}
            <Volver onClick={onCerrar} a="Volver a la actividad" className="self-center" />
          </div>
        </div>
      )}
    </div>
  );
}

/** «¿En qué estado vuelve?» de UNA prenda: impecable (al piso) o con defecto o uso (a
 *  cuarentena) y, si es lo segundo, qué se piensa hacer con ella. Las tres opciones de
 *  destino entran igual a cuarentena; el destino real se decide después, al resolverla en Inventario. */
function EstadoDeLaPrenda({ linea, item, onCambio }: { linea: LineaVentaReciente; item: ItemElegido; onCambio: (c: Partial<ItemElegido>) => void }) {
  const sinDestino = item.grupo === "danada" && item.destino === null;
  return (
    <div className="space-y-3">
      <p className="text-sm text-tinta">
        <span className="font-semibold">{linea.referencia}</span> <span className="text-tinta/70">{varianteLegible(linea)}</span>
        {item.cantidad > 1 && <span className="text-tinta/70"> · {item.cantidad} unidades</span>}
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(
          [
            { grupo: "vendible", titulo: "Impecable", detalle: "Vuelve al piso de venta." },
            { grupo: "danada", titulo: "Con defecto o uso", detalle: "Va a cuarentena hasta que se decida qué hacer con ella." },
          ] as const
        ).map((o) => {
          const activa = item.grupo === o.grupo;
          return (
            <button
              key={o.grupo}
              type="button"
              aria-pressed={activa}
              onClick={() => onCambio({ grupo: o.grupo, destino: o.grupo === "vendible" ? null : item.destino })}
              // La tarjeta de opción es una gota; la elegida lleva el filo de tinta (`posv-tarjeta-opcion`, vidrio/posventa.css).
              className="posv-tarjeta-opcion rounded-lg border px-4 py-3 text-left text-tinta transition-colors duration-(--t-resp)"
            >
              <span className="block text-sm font-semibold">{o.titulo}</span>
              <span className="mt-0.5 block text-sm text-tinta/70">{o.detalle}</span>
            </button>
          );
        })}
      </div>
      {item.grupo === "danada" && (
        <fieldset data-falta-destino={sinDestino ? "" : undefined} className="anim-revelar">
          <legend className="text-sm font-semibold text-tinta/70">¿Qué se piensa hacer con ella?</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {DESTINOS_DANADA.map((d) => (
              <button
                key={d.valor}
                type="button"
                aria-pressed={item.destino === d.valor}
                className={item.destino === d.valor ? OPCION_ACTIVA : OPCION_INACTIVA}
                onClick={() => onCambio({ destino: d.valor as DestinoDanada })}
              >
                {d.etiqueta}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}
