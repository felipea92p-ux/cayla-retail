"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, ScanLine } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { useIntento, type RespuestaRpc } from "@/lib/useIntento";
import { envioAMandar, huellaDe } from "@/lib/intento-reglas";
import { AvisoIntentoIncierto } from "@/components/ui/AvisoIntentoIncierto";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { ChipEstado, MetaCompra, formatearHora } from "@/components/ComprasAgrupadas";
import { ImpactoVista, ComparacionPrendas, GotaDeDiferencia, type PrendaFicha } from "@/components/CambioResumen";
import { destinoDelMedio, MedioDeLaDiferencia } from "@/components/CambioMedio";
import { pagosAlDia, pagosParaBase, type PagoDiferencia } from "@/lib/cambio-pagos-reglas";
import {
  BotonPrincipal,
  BotonSecundario,
  Dato,
  EncabezadoFlujo,
  PanelValidaciones,
  PieDelPaso,
  useEscapeRetrocede,
  useFocoAlCambiarDePaso,
  useVistaDelPaso,
} from "@/components/FlujoGuiado";
import { CambioReemplazo } from "@/components/CambioReemplazo";
import { EscanerBusqueda } from "@/components/EscanerBusqueda";
import type { TonoLectura } from "@/lib/escaner-reglas";
import { usePistola } from "@/components/ui/usePistola";
import type { TonoAvisoLinea } from "@/components/ui/Aviso";
import { CambioTicketHoja, type TicketCambio } from "@/components/CambioTicket";
import type { SedeConId } from "@/lib/cambios-atajos-reglas";
import {
  agruparCatalogo,
  aplicarLectura,
  describirSalidas,
  extrasDe,
  lineaDesdeLectura,
  MAX_PRENDAS_EXTRA,
  opcionesDeOtraPrenda,
  opcionesDePrenda,
  pagadoPorUnidad,
  prendaExtraNueva,
  salidasParaBase,
  seleccionInicial,
  textoPagoConDescuento,
  type PrendaExtra,
  type Seleccion,
  type VarianteCatalogo,
} from "@/lib/cambio-reemplazo-reglas";
import type { LineaVentaReciente } from "@/lib/ventas-v2";
import { conApartadoAjustado, conStockAjustado } from "@/lib/vender-stock-local";
import { useStockEnVivo } from "@/lib/useStockEnVivo";
import {
  MAX_PRENDAS_TANDA,
  filaCompleta,
  filasDeLaTanda,
  idsAlSumarOtras,
  marcadasEnOrden,
  marcadasPorDefecto,
  otrasQueSePuedenTraer,
  paramsDeLaTanda,
  puedeVolverSinReemplazo,
  totalesDeLaTanda,
  turnoTrasQuitar,
  validacionesDeLaFila,
  validarTanda,
  type ContextoDeRevision,
  type FilaDeTanda,
} from "@/lib/cambio-tanda-reglas";
import { OfertaDeTanda, TurnosDeLaTanda } from "@/components/CambioTurnos";
import {
  estadoPrendaVendida,
  etiquetaDia,
  etiquetaMotivo,
  impactoCambio,
  primerBloqueo,
  varianteLegible,
  type Validacion,
} from "@/lib/cambios-reglas";
import { soles } from "@/lib/compras-reglas";
import { codigoDeEtiqueta, codigoPrenda } from "@/lib/prenda-reglas";
import { Volver } from "@/components/ui/Volver";
import { Casilla } from "@/components/ui/Casilla";
import { Aviso } from "@/components/ui/Aviso";
import { useTrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import { avisosDelCambio, type CambioArmado } from "@/lib/cambios-cambio-de-sede";
import { valorPagado } from "@/lib/devoluciones-reglas";
import { enviarCambioASunat } from "@/lib/envio-sunat";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { ComprobantesDelCambio, usePreviaDocumentos } from "@/components/cambios-documentos/ComprobantesDelCambio";
import {
  clienteCambiado,
  clienteInicial,
  clienteLegible,
  clienteParaBase,
  conCambioDelCliente,
  documentosDelCambio,
  problemaClienteDelCambio,
  textoDelImpacto,
  type ClienteDelComprobante,
  type DocumentosDelCambio,
} from "@/lib/cambios-documentos-reglas";

const PASOS = ["Venta", "Prenda", "Reemplazo", "Confirmación"] as const;
type Paso = 2 | 3 | 4 | "exito";

const TITULOS: Record<Paso, string> = {
  2: "¿Qué prendas cambia?",
  3: "¿Por cuál la cambia?",
  4: "Revisa y confirma",
  exito: "Cambio registrado",
};

function ficha(p: { referencia: string; talla: string | null; color: string | null; colorHex: string | null; fotoUrl: string | null }, precio: number, detalle: string | null = null): PrendaFicha {
  return { referencia: p.referencia, talla: p.talla, color: p.color, colorHex: p.colorHex, fotoUrl: p.fotoUrl, precio, detalle };
}

/**
 * El cambio guiado (2026-09-18): Venta → Prenda → Reemplazo → Confirmación → éxito, en
 * la misma página y sin modal (mismo criterio que ADR-0044 para el cobro: el panel es
 * la unidad que cambia de momento). La persona siempre ve dónde está ("Paso 3 de 4"),
 * qué está haciendo (el título del paso) y qué falta (las validaciones, en vivo).
 *
 * Teclado: Escape retrocede un paso; al cambiar de paso el foco va al título; si falta
 * algo al apretar "Continuar", el foco va al campo que falta y el motivo se dice al lado
 * del botón.
 */
export function CambiosFlujo({
  venta,
  lineaInicialId,
  ubicacionId,
  sede,
  cajaAbierta,
  esLider,
  sedes,
  catalogo: catalogoProp,
  aceptaQr,
  aceptaVariosMedios = false,
  emiteComprobantes = false,
  ahora,
  onCerrar,
  onNuevo,
}: {
  /** Las prendas de la compra elegida (el paso "Venta" ya quedó hecho al entrar). */
  venta: LineaVentaReciente[];
  lineaInicialId: string | null;
  ubicacionId: string;
  sede: string;
  /** Nombre de la sesión. Ya no se muestra: «Lo registra» es el responsable elegido (ADR-0161). */
  colaboradora: string;
  cajaAbierta: boolean;
  /** Un líder puede pedir la prenda a otra sede desde aquí (el traslado prellenado solo respeta su origen). */
  esLider: boolean;
  sedes: SedeConId[];
  catalogo: VarianteCatalogo[];
  /** `fn_acepta_qr_en_cambios`: ofrece el QR entre los medios de la diferencia. */
  aceptaQr: boolean;
  /** `fn_cambio_acepta_varios_medios` (ADR-0753): deja partir la diferencia entre dos o más medios. Sin ella, uno solo, como antes. */
  aceptaVariosMedios?: boolean;
  /** `fn_cambio_emite_comprobantes` (ADR-0671): la base emite la nota de crédito y el comprobante nuevo de un cambio con diferencia. Sin
   *  ella, el cambio se ve y se guarda como antes: no promete documentos ni manda el cliente del comprobante nuevo. */
  emiteComprobantes?: boolean;
  ahora: Date;
  onCerrar: () => void;
  onNuevo: () => void;
}) {
  const router = useRouter();
  const compra = venta[0]!;
  // El cambio a medio armar es de SU sede (Felipe, 2026-10-11): si se vuelve a una sede con un cambio guardado, se sigue en el mismo
  // paso (el panel ya retomó la venta).
  const { inicial: guardado, reportar: reportarCambio } = useTrabajoPorSede<CambioArmado>(ubicacionId);
  // Stock en vivo (2026-09-25, mismo hueco que Vender — ADR-0018, `lib/useStockEnVivo.ts`): `catalogoProp` es
  // la foto del servidor al entrar; `ajustesStock` la corrige con lo que releyó el sondeo mientras la pantalla
  // sigue abierta. Se reinicia si llega una foto nueva del servidor: esa ya es la verdad.
  // Lo apartado en el piso se corrige igual (`ajustesApartado`): con el stock al día pero lo apartado de la carga, una
  // prenda que otra caja aparta mientras esta pantalla sigue abierta diría «agotada» y no «apartada para un cliente».
  const [ajustesStock, setAjustesStock] = useState<Map<string, number>>(() => new Map());
  const [ajustesApartado, setAjustesApartado] = useState<Map<string, number>>(() => new Map());
  const [catalogoPropPrevio, setCatalogoPropPrevio] = useState(catalogoProp);
  if (catalogoProp !== catalogoPropPrevio) {
    setCatalogoPropPrevio(catalogoProp);
    setAjustesStock(new Map());
    setAjustesApartado(new Map());
  }
  const catalogo = useMemo(
    () => conApartadoAjustado(conStockAjustado(catalogoProp, ajustesStock), ajustesApartado),
    [catalogoProp, ajustesStock, ajustesApartado],
  );
  useStockEnVivo(
    ubicacionId,
    useMemo(() => catalogoProp.map((v) => v.varianteId), [catalogoProp]),
    cajaAbierta,
    // El almacén (2.º argumento) es de Vender: Cambios no ofrece lo del almacén, solo necesita lo apartado (3.º).
    (releido, _almacen, apartado) => {
      setAjustesStock((prev) => new Map([...prev, ...releido]));
      setAjustesApartado((prev) => new Map([...prev, ...apartado]));
    },
  );
  // Quién registra el cambio (ADR-0161): se elige al confirmar, entre quienes están de turno en la tienda.
  const responsable = useResponsable({ ubicacionId, etiqueta: sede }, { modo: "atencion" }); // atiende a la clienta: vacío al abrir
  const nombreResponsable = responsable.lista.elegibles.find((p) => p.personaId === responsable.elegidoId)?.nombre ?? null;
  // Las prendas que trae el cliente, POR TURNOS (ADR-0747, Felipe 2026-12-15): una sola es el cambio de siempre; dos o más, una tanda con una sola
  // cuenta, y cada una se arma en su turno («Prenda 1 de 2») con la misma pantalla de un cambio de una prenda. `turnoIds` es el orden de los turnos,
  // `selecciones` lo armado en cada una (su motivo, su estado, lo que se lleva por ella) y `turno` el que se está viendo.
  const [turnoIds, setTurnoIds] = useState<string[]>(() => guardado?.tanda?.ids ?? (guardado ? (guardado.lineaId ? [guardado.lineaId] : []) : lineaInicialId ? [lineaInicialId] : []));
  const [selecciones, setSelecciones] = useState<Record<string, Seleccion>>(() => {
    if (guardado?.tanda) return guardado.tanda.selecciones;
    if (guardado) return guardado.lineaId && guardado.seleccion ? { [guardado.lineaId]: guardado.seleccion } : {};
    const inicial = lineaInicialId ? venta.find((l) => l.ventaItemId === lineaInicialId) : null;
    return inicial ? { [inicial.ventaItemId]: seleccionInicial(inicial) } : {};
  });
  const [turno, setTurno] = useState(() => guardado?.tanda?.turno ?? 0);
  const [paso, setPaso] = useState<Paso>(guardado ? guardado.paso : lineaInicialId ? 3 : 2);
  // En «Prenda» se marcan las que trae. Con una compra de varias prendas arrancan marcadas TODAS las que se pueden cambiar: lo normal es cambiarlas
  // juntas, y quien trae una sola desmarca las demás (Felipe 2026-12-15: «debe salir por defecto que se hará el cambio de las dos»).
  const [marcadas, setMarcadas] = useState<string[]>(() => (turnoIds.length > 0 ? turnoIds : marcadasPorDefecto(venta, (l) => estadoPrendaVendida(l, ahora).cambiable)));
  const [ofertaDescartada, setOfertaDescartada] = useState(false);
  const lineaId = turnoIds[turno] ?? null;
  const linea = venta.find((l) => l.ventaItemId === lineaId) ?? null;
  const seleccion = lineaId ? (selecciones[lineaId] ?? null) : null;
  const esTanda = turnoIds.length >= 2;
  /** Guarda lo armado en la prenda de ESTE turno: cada turno conserva lo suyo al ir y volver. */
  function setSeleccion(cambio: Seleccion | ((actual: Seleccion | null) => Seleccion | null)) {
    if (!lineaId) return;
    setSelecciones((antes) => {
      const nueva = typeof cambio === "function" ? cambio(antes[lineaId] ?? null) : cambio;
      return nueva ? { ...antes, [lineaId]: nueva } : antes;
    });
  }
  const porProducto = useMemo(() => agruparCatalogo(catalogo), [catalogo]);
  const elegidoId = seleccion?.productoId;
  const opcionesPrenda = useMemo(() => (linea ? opcionesDePrenda(linea, porProducto, elegidoId) : []), [linea, porProducto, elegidoId]);
  // La cuenta de cada prenda que trae (la de siempre: `totalesDelCambio`, con lo que se lleva por ella, también varias) y la de toda la tanda, que es su suma.
  const filas = filasDeLaTanda(turnoIds, venta, selecciones, porProducto);
  const filaActual = filas.find((f) => f.linea.ventaItemId === lineaId) ?? null;
  const r = filaActual?.r ?? null;
  const extrasR = filaActual?.extrasR ?? [];
  const totales = filaActual?.totales ?? null;
  const cuenta = totalesDeLaTanda(filas);
  // Lo que es de TODA la cuenta, no de un turno, vive en la primera prenda: con qué se paga la diferencia y el cliente del comprobante nuevo.
  const base = turnoIds[0] ? (selecciones[turnoIds[0]] ?? null) : null;
  // El medio de pago hace falta si ALGUNA fila mueve plata, aunque el neto de la tanda sea cero (la base lo exige por fila).
  const algunaDiferencia = filas.some((f) => f.totales.diferencia !== 0);
  // La cuenta que se cobra o se devuelve es la de toda la tanda (con una sola prenda, la de siempre).
  const diferenciaTotal = esTanda ? cuenta.diferencia : (totales?.diferencia ?? 0);
  // Con qué se paga (ADR-0753), con los montos puestos para la diferencia de ahora: vacío hasta que se elige, y más de uno si se parte.
  const pagos = pagosAlDia(base?.pagos ?? [], diferenciaTotal);
  const partida = algunaDiferencia && pagos.length > 1;
  // La marca del envío sigue a lo que se manda (/chaos 2026-10-13): la prenda que vuelve, la que se lleva, la cantidad, el motivo y
  // el pago de la diferencia. Si la respuesta se pierde, el paso se congela (ni volver ni cambiar nada) hasta saber si el cambio
  // quedó; con otra prenda y la marca vieja, la base devolvía el cambio anterior. La marca viaja con lo guardado al cambiar de sede.
  // Una prenda por VARIAS (ADR-0470) tiene su propia operación: la base anota y revisa cada envío por (operación, token). Con el envío en duda
  // la pantalla está congelada, así que la operación no puede cambiar a mitad de un envío.
  const envio = useIntento(partida ? "registrar_cambio_con_pagos" : esTanda ? "registrar_cambio_tanda" : extrasDe(seleccion ?? {}).length > 0 ? "registrar_cambio_varias" : "registrar_cambio", guardado?.intento ?? null);
  const enviando = envio.enviando;
  // Lo último que se mandó, tal cual. Si quedó en duda, «Volver a intentar» reenvía ESO: la pantalla ya puede leer el stock que gastó.
  const [mandada, setMandada] = useState<{ huella: string; llamar: (token: string, senal: AbortSignal) => PromiseLike<RespuestaRpc<unknown>> } | null>(null);
  const reenvia = envio.incierto && mandada !== null;
  const [revisando, setRevisando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<TicketCambio | null>(null);
  const [avisoContinuar, setAvisoContinuar] = useState<string | null>(null);
  const [camara, setCamara] = useState(false);
  const [lectura, setLectura] = useState<{ tono: TonoAvisoLinea; texto: string } | null>(null);
  const campoPrenda = useRef<HTMLInputElement>(null);
  const frenoCantidad = useRef<() => boolean>(null);
  const refCantidad = useRef<HTMLInputElement>(null);

  // Lo armado, al día, para `TrabajoPorSede`: si la sede cambia, el cambio queda guardado en ESTA sede. Registrado, ya no hay nada que
  // guardar.
  // La marca del envío viaja con lo guardado (y si quedó en duda, sigue en duda al volver).
  const instantaneaDelEnvio = envio.instantanea;
  const faseDelEnvio = envio.fase;
  useEffect(() => {
    reportarCambio(
      paso !== "exito"
        ? {
            etiqueta: sede,
            unidades: seleccion?.cantidad ?? 1,
            trabajo: { venta, lineaInicialId, lineaId, paso, seleccion, ...(esTanda ? { tanda: { ids: turnoIds, selecciones, turno } } : {}), intento: instantaneaDelEnvio() },
            ...avisosDelCambio({ etiqueta: sede, clienta: compra.clienta, comprobante: compra.comprobante }),
          }
        : null,
    );
  }, [reportarCambio, paso, sede, seleccion, esTanda, turnoIds, selecciones, turno, venta, lineaInicialId, lineaId, compra.clienta, compra.comprobante, faseDelEnvio, instantaneaDelEnvio]);

  const raiz = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const refMotivo = useRef<HTMLFieldSetElement>(null);
  const refPrenda = useRef<HTMLDivElement>(null);
  const refMetodo = useRef<HTMLDivElement>(null);

  const contexto: ContextoDeRevision = { compra: { comprobante: compra.comprobante, creadoEn: compra.creadoEn, anulada: compra.anulada }, ahora, sede, cajaAbierta };
  // Lo que frena en ESTE turno: lo de siempre. En una tanda la diferencia y la caja son de la cuenta entera: se revisan al final (`validarTanda`).
  const validaciones: Validacion[] = filaActual ? validacionesDeLaFila(filaActual, { ...contexto, diferencia: esTanda ? 0 : filaActual.totales.diferencia, pagos }) : [];
  const bloqueo = primerBloqueo(validaciones);
  const validacionesTanda = esTanda ? validarTanda(filas, { ...contexto, diferencia: cuenta.diferencia, pagos }) : [];
  const bloqueoTanda = primerBloqueo(validacionesTanda);

  // Los comprobantes del cambio (ADR-0671): con diferencia, la nota de crédito sobre la compra y el comprobante nuevo por todo lo que se
  // lleva. Lo dice la regla de la pantalla al instante y, en el paso «Revisa y confirma», la base (`previsualizar_documentos_cambio`), que
  // tiene la última palabra. Las cifras son las de la diferencia: nuevo = lo pagado de lo devuelto + la diferencia.
  const original = linea?.documentoOriginal ?? compra.documentoOriginal ?? null;
  const pagadoDevuelto = esTanda ? cuenta.pagado : linea && seleccion ? valorPagado(linea, seleccion.cantidad) : 0;
  const conDocumentos = emiteComprobantes && filaActual !== null && diferenciaTotal !== 0;
  const totalNuevo = filaActual ? Math.round((pagadoDevuelto + diferenciaTotal) * 100) / 100 : 0;
  const documentosLocales: DocumentosDelCambio = conDocumentos ? documentosDelCambio({ diferencia: diferenciaTotal, totalNuevo, pagado: pagadoDevuelto, original }) : { emite: false };
  const tipoLocal = documentosLocales.emite ? documentosLocales.nuevo.tipo : "boleta";
  const clienteElegido: ClienteDelComprobante = base?.cliente ?? clienteInicial(original);
  // El cliente solo viaja si la persona lo cambió (una boleta o nota de venta): si no, la base usa el de la compra.
  const mandaCliente = conDocumentos && clienteCambiado(tipoLocal, base?.cliente, original);
  const primeraFila = filas[0] ?? null;
  const { previa, problemaBloque, problemaCliente: problemaClienteRemoto } = usePreviaDocumentos(
    paso === 4 && conDocumentos && primeraFila
      ? {
          ventaItemId: primeraFila.linea.ventaItemId,
          ubicacionId,
          cantidad: primeraFila.seleccion.cantidad,
          ...(esTanda ? { lineas: filas.map((f) => ({ venta_item_id: f.linea.ventaItemId, cantidad: f.seleccion.cantidad })) } : {}),
          totalNuevo,
          cliente: mandaCliente ? clienteParaBase(tipoLocal, clienteElegido) : null,
        }
      : null,
  );
  const documentos: DocumentosDelCambio = conDocumentos ? (previa?.documentos ?? documentosLocales) : { emite: false };
  const editableCliente = documentos.emite && documentos.nuevo.tipo !== "factura" && (previa?.cliente?.editable ?? true);
  const clienteFijo = previa?.cliente
    ? clienteLegible(previa.cliente.tipoDoc, previa.cliente.numDoc, previa.cliente.nombre)
    : original
      ? clienteLegible(original.clienteTipoDoc, original.clienteNumDoc, original.clienteNombre)
      : null;
  // Lo que impide emitir: lo del cliente se dice bajo el cliente (la pantalla lo sabe al instante; la base, un momento después, y solo
  // para el cliente escrito ahora); lo de la tienda (sus series, el techo de las notas), en el bloque, con lo último que dijo la base de
  // esta línea, que no cambia al escribir. El botón de confirmar no deja guardar con ninguno de los dos.
  const problemaCliente =
    (documentos.emite && editableCliente ? problemaClienteDelCambio(documentos.nuevo.tipo, clienteElegido, documentos.nuevo.total) : null) ??
    (editableCliente ? problemaClienteRemoto : null);
  // La guía de foco del bloque (ADR-0284): solo lo que falta lleva marca. El cliente viene lleno (el de la compra): sin problema es
  // opcional y no se marca; con uno, es lo que sigue. Lo de la tienda no lo arregla quien atiende (`noSeEscribe`): frena igual.
  const guiaDocumentos = useGuiaCampos(
    documentos.emite
      ? [
          { id: "comprobantes", nombre: "Comprobantes", requerido: problemaBloque !== null, hecho: false, pendiente: problemaBloque ?? "", noSeEscribe: true },
          ...(editableCliente
            ? [{ id: "cliente-comprobante", nombre: "Cliente del comprobante", requerido: problemaCliente !== null, hecho: false, pendiente: problemaCliente ?? "" }]
            : []),
        ]
      : [],
    { enModal: false },
  );
  // Solo lo que cambió, unido DENTRO del updater: el combo del documento manda el tipo y el número en el mismo evento, y copiar el cliente
  // de esta pantalla en cada uno hacía que el segundo pisara al primero (el tipo volvía a DNI).
  const tipoDelNuevo = documentos.emite ? documentos.nuevo.tipo : tipoLocal;
  function cambiarCliente(parche: Partial<ClienteDelComprobante>) {
    const idBase = turnoIds[0];
    if (!idBase) return;
    setSelecciones((antes) => {
      const actual = antes[idBase];
      return actual ? { ...antes, [idBase]: { ...actual, cliente: conCambioDelCliente(tipoDelNuevo, actual.cliente ?? clienteInicial(original), parche, original) } } : antes;
    });
  }
  /** Con qué se paga la diferencia es de toda la cuenta, no de un turno: vive en la primera prenda. */
  function cambiarPagos(nuevos: PagoDiferencia[]) {
    const idBase = turnoIds[0];
    if (!idBase) return;
    setAvisoContinuar(null);
    setSelecciones((antes) => (antes[idBase] ? { ...antes, [idBase]: { ...antes[idBase], pagos: nuevos } } : antes));
  }

  const nombreDe = (l: LineaVentaReciente) => `${l.referencia} · ${varianteLegible(l)}`;
  const cambiable = (l: LineaVentaReciente) => estadoPrendaVendida(l, ahora).cambiable;
  // Lo que pasa en el inventario y en la caja de las prendas que se le pasen: las de este turno (paso «Reemplazo») o todas las de la tanda (confirmación).
  // Una prenda que vuelve sin reemplazo (ADR-0747) solo suma al piso: no sale nada por ella.
  function impactoDe(delas: readonly FilaDeTanda[], diferencia: number, documento: ReturnType<typeof textoDelImpacto> | null, porTurno = false) {
    const primera = delas[0];
    const conPrenda = delas.find((f) => !f.sinReemplazo && f.r.varianteNueva);
    if (!primera || (!primera.sinReemplazo && !primera.r.varianteNueva)) return null;
    const varias = delas.length > 1;
    const salidas = delas.flatMap((f) => f.totales.salidas);
    const nueva = conPrenda?.r.varianteNueva;
    return impactoCambio({
      devuelta: nombreDe(primera.linea),
      entregada: nueva ? `${nueva.referencia} · ${varianteLegible(nueva)}` : "",
      cantidad: varias ? delas.reduce((n, f) => n + f.seleccion.cantidad, 0) : primera.seleccion.cantidad,
      devueltas: varias ? delas.map((f) => ({ prenda: nombreDe(f.linea), cantidad: f.seleccion.cantidad, condicion: f.r.condicion })) : undefined,
      entregadas: varias || primera.totales.esVarias || primera.sinReemplazo ? salidas.map((x) => ({ prenda: `${x.variante.referencia} · ${varianteLegible(x.variante)}`, cantidad: x.cantidad })) : undefined,
      condicion: primera.r.condicion,
      diferencia,
      pagos,
      sede,
      documento,
      porTurno,
    });
  }
  const impactoDelTurno = filaActual && totales ? impactoDe([filaActual], totales.diferencia, null, esTanda) : null;
  const impacto = filas.length > 0 ? impactoDe(filas, diferenciaTotal, documentos.emite ? textoDelImpacto(documentos) : null) : null;

  useVistaDelPaso(paso, raiz, titulo);
  // Cada turno de una tanda es una vista nueva (sin URL): arranca arriba, como un paso.
  useVistaDelPaso(turno, raiz, titulo);
  // Si la base rechazó el cambio, el foco va al aviso, al lado del botón.
  useFocoAlCambiarDePaso(errorRef, error);

  function retroceder() {
    // En duda no se vuelve: cambiar la prenda o el pago y reenviar podría registrar el cambio dos veces.
    if (envio.incierto) return;
    setAvisoContinuar(null);
    setError(null);
    setLectura(null);
    if (paso === 4) setPaso(3);
    // En «Reemplazo» se vuelve a la prenda anterior; desde la primera, a «Prenda».
    else if (paso === 3) {
      if (turno > 0) setTurno(turno - 1);
      else irAPrenda();
    } else onCerrar();
  }
  /** «Prenda» con las que ya van marcadas (las de los turnos). */
  function irAPrenda() {
    setMarcadas(turnoIds.length > 0 ? turnoIds : lineaId ? [lineaId] : []);
    setPaso(2);
  }
  useEscapeRetrocede(retroceder, !enviando && !envio.incierto && paso !== "exito" && !camara);

  // Escanear la prenda que se lleva (Felipe 2026-10-09: «que se escanee y se seleccione automáticamente»). La pistola
  // escucha todo el paso 3, dentro del combo de prenda o con el foco en cualquier botón (`fuera: "leer"`, sin robar
  // teclas a «¿Cuántas cambia?»); en el celular, la cámara. La primera lectura elige prenda, talla y color de una vez; las siguientes se
  // SUMAN a la lista como en el ticket de Vender (Felipe 2026-12-15), una unidad más si ya estaba.
  // Devuelve el tono para el bip de la cámara (`EscanerBusqueda`): agudo si la eligió, grave si no la encontró.
  function alLeerPrenda(codigo: string): { tono: TonoLectura } {
    setCamara(false);
    if (!seleccion) return { tono: "ambar" };
    // Escanear una prenda es llevársela: si esta prenda estaba marcada «sin reemplazo», la marca se apaga y la lectura es su primera prenda.
    const leida = aplicarLectura(codigo, catalogo, seleccion, seleccion.sinReemplazo !== true && !!r?.varianteNueva && !r.sinStockAqui, () => crypto.randomUUID());
    if (leida.tipo === "no-encontrada") {
      setLectura({ tono: "atencion", texto: `No encontramos «${leida.codigo}» en el catálogo. Revisa la etiqueta o búscala por su nombre.` });
      return { tono: "ambar" };
    }
    setAvisoContinuar(null);
    setSeleccion(seleccion.sinReemplazo === true ? { ...leida.seleccion, sinReemplazo: false } : leida.seleccion);
    const detalle = varianteLegible(leida.variante);
    const nombre = `${leida.variante.referencia}${detalle ? ` · ${detalle}` : ""}`;
    if (leida.donde === "tope") {
      setLectura({ tono: "atencion", texto: `Ya son ${MAX_PRENDAS_EXTRA + 1} prendas, el máximo de un cambio. No se sumó ${nombre}.` });
      return { tono: "ambar" };
    }
    const lugar = leida.donde === "otra" ? `Se suma como la ${extrasDe(leida.seleccion).length + 1}.ª prenda` : leida.donde === "mas" ? "Una más" : "Escaneada";
    setLectura({ tono: "exito", texto: `${lugar}: ${nombre}` });
    return { tono: "verde" };
  }

  // Escanear la prenda que TRAE el cliente en el paso «Prenda» (Felipe 2026-12-15): la lectura la MARCA, y se pueden marcar varias (una tanda,
  // ADR-0747); «Continuar» sigue con las marcadas. Si no es de esta compra, o ya no se puede cambiar, lo dice en el mismo lugar.
  function alLeerDevuelta(codigo: string) {
    const leida = lineaDesdeLectura(codigo, venta, catalogo);
    if (leida.tipo === "no-esta") {
      setLectura({ tono: "atencion", texto: `«${leida.codigo}» no es de esta compra.` });
      return;
    }
    const nombre = `${leida.linea.referencia}${varianteLegible(leida.linea) ? ` · ${varianteLegible(leida.linea)}` : ""}`;
    const estado = estadoPrendaVendida(leida.linea, ahora);
    if (!estado.cambiable) {
      setLectura({ tono: "atencion", texto: `${nombre} no se puede cambiar: ${estado.texto.toLowerCase()}.` });
      return;
    }
    setAvisoContinuar(null);
    if (marcadas.includes(leida.linea.ventaItemId)) {
      setLectura({ tono: "exito", texto: `Ya estaba marcada: ${nombre}` });
      return;
    }
    if (marcadas.length >= MAX_PRENDAS_TANDA) {
      setLectura({ tono: "atencion", texto: `Ya son ${MAX_PRENDAS_TANDA} prendas, el máximo de una tanda. No se marcó ${nombre}.` });
      return;
    }
    setMarcadas((antes) => [...antes, leida.linea.ventaItemId]);
    setLectura({ tono: "exito", texto: `Marcada: ${nombre}. Escanea otra que trae, o toca «Continuar».` });
  }
  usePistola(campoPrenda, {
    activa: (paso === 2 || paso === 3) && !camara,
    fuera: "leer",
    // El combo de cada «otra prenda» también lee: se escanea igual que el primero (Felipe 2026-12-15).
    tambien: (el) => paso === 3 && el instanceof Element && el.closest("[data-campo-prenda]") !== null,
    alLeer: ({ codigo, dentro }) => {
      if (paso === 2) return alLeerDevuelta(codigo);
      // Lo que la pistola escribió en un combo no es una búsqueda: se suelta el campo y vuelve a mostrar la prenda elegida.
      if (dentro) (document.activeElement as HTMLElement | null)?.blur();
      alLeerPrenda(codigo);
    },
  });
  // «Escanear» solo se dibuja donde no hay pistola (pantalla táctil): abre la cámara.
  function escanearPrenda() {
    setLectura(null);
    setCamara(true);
  }

  // Las otras prendas que se lleva (ADR-0470): agregar, cambiar una y quitarla. Lo que ya se eligió de las demás no se toca.
  function agregarExtra() {
    setAvisoContinuar(null);
    const id = crypto.randomUUID();
    setSeleccion((actual) => (actual ? { ...actual, extras: [...extrasDe(actual), prendaExtraNueva(id)] } : actual));
    // La tarjeta nueva deja el cursor en su combo: se escanea o se escribe sin tocar nada más.
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[id$="-extra-${id}"]`)?.focus());
  }
  function cambiarExtra(id: string, cambio: Partial<PrendaExtra>) {
    setAvisoContinuar(null);
    setSeleccion((actual) => (actual ? { ...actual, extras: extrasDe(actual).map((x) => (x.id === id ? { ...x, ...cambio } : x)) } : actual));
  }
  function quitarExtra(id: string) {
    setAvisoContinuar(null);
    setSeleccion((actual) => (actual ? { ...actual, extras: extrasDe(actual).filter((x) => x.id !== id) } : actual));
  }

  function alternarMarca(id: string) {
    setAvisoContinuar(null);
    setLectura(null);
    setMarcadas((antes) => (antes.includes(id) ? antes.filter((x) => x !== id) : antes.length >= MAX_PRENDAS_TANDA ? antes : [...antes, id]));
  }

  /** Se asegura de que cada prenda tenga su selección (una prenda nueva en la tanda parte como cualquier cambio: su prenda, sin motivo). */
  function conSeleccionesPara(ids: readonly string[]) {
    setSelecciones((antes) => {
      const sig = { ...antes };
      for (const id of ids) {
        const l = venta.find((x) => x.ventaItemId === id);
        if (l && !sig[id]) sig[id] = seleccionInicial(l);
      }
      return sig;
    });
  }

  /** Sigue con las prendas marcadas, en el orden de la boleta: cada una es un turno. Una sola es el cambio de siempre; dos o más, una tanda (ADR-0747).
   *  Lo que ya se armó de una prenda que sigue marcada se conserva, y se vuelve al turno en que se estaba si todavía existe. */
  function continuarDesdePrenda() {
    const ids = marcadasEnOrden(venta, marcadas).filter((id) => cambiable(venta.find((l) => l.ventaItemId === id)!));
    if (ids.length === 0) {
      setAvisoContinuar("Marca una prenda que se pueda cambiar.");
      return;
    }
    conSeleccionesPara(ids);
    const donde = lineaId ? ids.indexOf(lineaId) : -1;
    setTurnoIds(ids);
    setTurno(donde >= 0 ? donde : 0);
    setAvisoContinuar(null);
    setLectura(null);
    setPaso(3);
  }

  // Los turnos (paso «Reemplazo»): saltar a uno, sacar una prenda de la tanda, y la oferta de cambiar todas las de una compra.
  function irAlTurno(i: number) {
    setAvisoContinuar(null);
    setLectura(null);
    setTurno(i);
  }
  /** «No se lleva otra por esta» (ADR-0747): la prenda de este turno vuelve sin llevarse otra por ella y su valor se resta de la cuenta. */
  function cambiarSinReemplazo(activo: boolean) {
    setAvisoContinuar(null);
    setLectura(null);
    setSeleccion((actual) => (actual ? { ...actual, sinReemplazo: activo } : actual));
  }
  /** «Esta no se cambia»: la deja fuera de la tanda (sigue en la boleta; si el cliente quiere su plata, va a Devoluciones). */
  function quitarDeLaTanda() {
    if (!lineaId || turnoIds.length < 2) return;
    setAvisoContinuar(null);
    setLectura(null);
    setTurno(turnoTrasQuitar(turnoIds, turno, lineaId));
    setTurnoIds(turnoIds.filter((id) => id !== lineaId));
    setMarcadas((antes) => antes.filter((id) => id !== lineaId));
  }
  const otrasParaLaTanda = otrasQueSePuedenTraer(venta, turnoIds, cambiable);
  function cambiarTodas() {
    const ids = idsAlSumarOtras(venta, turnoIds, cambiable);
    conSeleccionesPara(ids);
    setTurnoIds(ids);
    setMarcadas(ids);
    setLectura(null);
  }

  function continuarAConfirmar() {
    // Lo escrito en «¿Cuántas cambia?» no valió: antes de seguir con lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (frenoCantidad.current?.()) {
      // El aviso está junto a la caja y este botón al fondo de la página: sin esto, el clic no haría nada a la vista.
      refCantidad.current?.focus();
      return;
    }
    if (!bloqueo && esTanda) {
      // «Siguiente prenda»: cada turno se revisa con lo de siempre y solo al último se revisa la cuenta entera.
      if (turno < turnoIds.length - 1) {
        setAvisoContinuar(null);
        setLectura(null);
        setTurno(turno + 1);
        return;
      }
      const sinTerminar = filas.findIndex((f) => !filaCompleta(f, contexto));
      if (sinTerminar >= 0) {
        setTurno(sinTerminar);
        setAvisoContinuar(`Falta terminar ${filas[sinTerminar]!.linea.referencia}.`);
        return;
      }
      // Con qué se paga y la caja cerrada con efectivo se dicen al confirmar, donde se elige el medio; lo demás (el mismo stock pedido dos veces) frena aquí.
      const frena = validacionesTanda.find((v) => v.clave !== "caja" && v.clave !== "medio" && (v.estado === "alerta" || v.estado === "pendiente"));
      if (frena) {
        setAvisoContinuar(frena.detalle ? `${frena.titulo}. ${frena.detalle}` : `${frena.titulo}.`);
        return;
      }
    }
    if (!bloqueo) {
      setAvisoContinuar(null);
      setPaso(4);
      return;
    }
    setAvisoContinuar(bloqueo.detalle ? `${bloqueo.titulo}. ${bloqueo.detalle}` : `${bloqueo.titulo}.`);
    // El foco va al campo que hay que corregir.
    const destino =
      bloqueo.clave === "motivo"
        ? refMotivo.current?.querySelector<HTMLElement>("button")
        : bloqueo.clave === "stock"
          ? (refPrenda.current?.querySelector<HTMLElement>("fieldset button") ?? refPrenda.current?.querySelector<HTMLElement>("input"))
          : bloqueo.clave === "caja" || bloqueo.clave === "medio"
            ? destinoDelMedio(refMetodo.current, bloqueo.clave)
            : null;
    destino?.focus();
  }

  /** Revisa lo armado y prepara el envío; si algo lo frena, dice qué (o vuelve a la prenda) y devuelve `null`. */
  function armarEnvio() {
    // Con una sola prenda, la de siempre; con varias, todas sus filas completas y la cuenta entera sin nada que la frene.
    const primera = filas[0];
    // La prenda que se lleva algo: con una sola prenda es la primera; en una tanda, la primera que no vuelve sin reemplazo (la que lleva los documentos).
    const conPrenda = filas.find((f) => !f.sinReemplazo && f.r.varianteNueva);
    const listo =
      primera !== undefined &&
      filas.length === turnoIds.length &&
      filas.every((f) => (f.sinReemplazo || f.r.varianteNueva) && f.seleccion.motivo) &&
      (esTanda ? !bloqueoTanda && filas.every((f) => filaCompleta(f, contexto)) : !bloqueo);
    if (!listo || !conPrenda || !primera?.seleccion.motivo) {
      setPaso(3);
      return null;
    }
    // ADR-0671: el cliente del comprobante nuevo, solo si la base lo acepta (la sonda) y la persona lo cambió. Va en `params`: entra a la
    // huella del envío, así un reintento con otro cliente no devuelve el cambio anterior.
    const cliente = mandaCliente && editableCliente ? { p_cliente: clienteParaBase(documentos.emite ? documentos.nuevo.tipo : tipoLocal, clienteElegido) } : {};
    const metodo = algunaDiferencia ? pagos[0]?.metodo : undefined;
    // Una tanda (ADR-0747): `registrar_cambio_tanda`, un cambio de los de siempre por cada prenda que trae (cada una con su motivo, su estado y lo que se
    // lleva por ella), todos juntos, y los comprobantes una vez. Con una sola prenda, el cambio de siempre (`registrar_cambio`, sin tocar). Con varias que
    // se lleva (ADR-0470), `registrar_cambio_varias`: todas las prendas, la diferencia total y el stock en un solo guardado. Y si la diferencia se parte
    // entre varios medios (ADR-0753), `registrar_cambio_con_pagos`: las mismas prendas, una o varias, más cuánto va con cada medio.
    const paramsPartida = partida ? { p_ubicacion_id: ubicacionId, p_cambios: paramsDeLaTanda(filas), p_pagos: pagosParaBase(pagos), p_motivo: primera.seleccion.motivo, ...cliente } : null;
    const paramsTanda = esTanda ? { p_ubicacion_id: ubicacionId, p_cambios: paramsDeLaTanda(filas), p_metodo_pago_diferencia: metodo, p_motivo: primera.seleccion.motivo, ...cliente } : null;
    const comun = {
      p_venta_item_id: primera.linea.ventaItemId,
      p_ubicacion_id: ubicacionId,
      p_cantidad: primera.seleccion.cantidad,
      p_metodo_pago_diferencia: metodo,
      p_motivo: primera.seleccion.motivo,
      p_condicion: primera.r.condicion,
      ...cliente,
    };
    const params = paramsPartida ?? paramsTanda ?? (primera.totales.esVarias ? { ...comun, p_salidas: salidasParaBase(primera.totales.salidas) } : { ...comun, p_variante_nueva_id: conPrenda.r.varianteNueva!.varianteId });
    const esVarias = primera.totales.esVarias;
    return {
      huella: huellaDe(params),
      llamar: (token: string, senal: AbortSignal) =>
        firmar(
          paramsPartida
            ? createClient().rpc("registrar_cambio_con_pagos", { ...paramsPartida, p_token: token })
            : paramsTanda
            ? createClient().rpc("registrar_cambio_tanda" as never, { ...paramsTanda, p_token: token } as never)
            : esVarias
              ? createClient().rpc("registrar_cambio_varias", { ...(params as typeof comun & { p_salidas: ReturnType<typeof salidasParaBase> }), p_token: token })
              : createClient().rpc("registrar_cambio", { ...(params as typeof comun & { p_variante_nueva_id: string }), p_token: token }),
          responsable.firma(),
        ).abortSignal(senal),
    };
  }

  async function confirmar() {
    if (!responsable.listo) {
      setError(responsable.motivo);
      return;
    }
    setError(null);
    const peticion = envioAMandar(envio.incierto, mandada, armarEnvio);
    if (!peticion) return;
    setMandada(peticion);
    const res = await envio.enviar(peticion.huella, peticion.llamar);
    if (res.tipo === "ocupado" || res.tipo === "congelado") return;
    responsable.despues(res.tipo === "error" || res.tipo === "incierto" ? res.error : null);
    // En duda: el paso lo dice sobre los botones y se congela hasta saber qué pasó.
    if (res.tipo === "incierto") return;
    if (res.tipo === "error") {
      // El documento del cliente que la base no acepta se dice bajo el cliente, no en un aviso suelto (ADR-0611, mejora 4).
      if (res.error.hint === "documento_invalido" && editableCliente) {
        guiaDocumentos.marcarError("cliente-comprobante", res.error.message);
        return;
      }
      setError(traducirError(res.error, "registrar el cambio"));
      return;
    }
    registrado(res.tipo === "ok" ? res.data : res.datos.id);
  }

  async function revisar() {
    setRevisando(true);
    const res = await envio.revisar();
    setRevisando(false);
    if (res.tipo === "hecho") return registrado(res.datos.id);
    if (res.tipo === "no_llego") {
      setError("El cambio no se registró: no se movió ninguna prenda ni plata. Revisa los datos y vuelve a confirmar.");
      return;
    }
    if (res.tipo === "sin_respuesta") setError("Todavía no hay respuesta. Revisa el internet y vuelve a tocar «Revisar si se guardó».");
  }

  function registrado(data: unknown) {
    const primera = filas[0];
    const conPrenda = filas.find((f) => !f.sinReemplazo && f.r.varianteNueva);
    if (!primera || !conPrenda?.r.varianteNueva) return;
    const cambioId = String(data ?? "");
    // ADR-0671: los documentos del cambio salen a SUNAT ya (una vez por cambio en esta pestaña, en segundo plano); si no, el barrido.
    if (documentos.emite && cambioId) enviarCambioASunat(cambioId);
    const salidas = cuenta.salidas;
    const varias = esTanda || primera.totales.esVarias;
    // El ticket del cambio (spike 2026-09-26): lo que la clienta se lleva. `nombreResponsable` se lee ANTES de que el
    // combo se vacíe tras guardar.
    setResultado({
      operacion: cambioId.slice(0, 8).toUpperCase(),
      cambioId,
      documentos: documentos.emite
        ? {
            esperado: documentos,
            pagos,
            prendas: Object.fromEntries(
              salidas.map((x) => [x.variante.varianteId, { referencia: x.variante.referencia, codigo: codigoDeEtiqueta(x.variante) || null, detalle: varianteLegible(x.variante) }]),
            ),
          }
        : undefined,
      comprobante: compra.comprobante,
      clienta: compra.clienta,
      // Una prenda por varias (ADR-0470): cada prenda lleva su cantidad en el texto, y la del ticket queda en 1 para que no se repita en las dos.
      // Una tanda (ADR-0747): todas las que trajo, cada una con sus unidades.
      devolvio: filas.map((f) => `${nombreDe(f.linea)}${varias && f.seleccion.cantidad > 1 ? ` (×${f.seleccion.cantidad})` : ""}`).join(" + "),
      sellevo: varias ? describirSalidas(salidas) : `${conPrenda.r.varianteNueva.referencia} · ${varianteLegible(conPrenda.r.varianteNueva)}`,
      cantidad: varias ? 1 : primera.seleccion.cantidad,
      diferencia: diferenciaTotal,
      vaACuarentena: filas.some((f) => f.r.condicion === "no_vendible"),
      sede,
      atendio: nombreResponsable,
      registradoEn: new Date().toISOString(),
    });
    setPaso("exito");
    // La actividad y las cifras de arriba se ponen al día por detrás.
    router.refresh();
  }

  // Lo que dice la confirmación de toda la cuenta: el motivo (uno, o «Uno por prenda») y lo que revisa el panel de la derecha.
  const motivosDeLaCuenta = [...new Set(filas.map((f) => f.seleccion.motivo))];
  const textoMotivo = motivosDeLaCuenta.length === 1 && motivosDeLaCuenta[0] ? etiquetaMotivo(motivosDeLaCuenta[0]) : motivosDeLaCuenta.length > 1 ? "Uno por prenda" : "—";
  const validacionesDeLaCuenta: Validacion[] = esTanda
    ? [
        ...(primeraFila ? validacionesDeLaFila(primeraFila, { ...contexto, diferencia: 0, pagos: [] }).filter((v) => v.clave === "compra" || v.clave === "plazo") : []),
        ...(validacionesTanda.length === 0 ? [{ clave: "prenda", estado: "ok" as const, titulo: `Las ${turnoIds.length} prendas están listas` }] : validacionesTanda),
      ]
    : validaciones;
  const condicionesDeLaCuenta = filas.map((f) => f.r.condicion);

  return (
    <div ref={raiz} className="scroll-mt-8 space-y-6">
      {paso !== "exito" && (
        <EncabezadoFlujo
          volverA="Volver a Cambios"
          onVolver={onCerrar}
          deshabilitado={enviando || envio.incierto}
          pasos={PASOS}
          actual={paso}
          onIrAPaso={(n) => {
            if (envio.incierto) return;
            if (n === 1) return onCerrar();
            setLectura(null);
            if (n === 2) return irAPrenda();
            setPaso(n as Paso);
          }}
          titulo={TITULOS[paso]}
          refTitulo={titulo}
        />
      )}

      {paso === 2 && (
        <div className="anim-revelar space-y-5">
          {/* Las tarjetas del flujo son la placa Serena (`posv-placa`, vidrio/posventa.css). */}
          <div data-guia="cambios.flujo-prendas" className="posv-placa p-5 sm:p-6">
            <MetaCompra compra={compra} dia={etiquetaDia(compra.creadoEn, ahora)} />
            {/* La pistola escucha en todo el paso (Felipe 2026-12-15): leer una prenda la marca, y se pueden marcar varias (una tanda con una sola
                cuenta, ADR-0747). */}
            <p className="mt-4 flex items-center gap-2 text-sm text-secundario">
              <ScanLine className="h-4 w-4 shrink-0" aria-hidden />
              Escanea o marca cada prenda que trae.
            </p>
            <fieldset className="mt-3">
              <legend className="sr-only">Prendas que el cliente quiere cambiar</legend>
              <div className="space-y-1.5">
                {venta.map((l) => {
                  const estado = estadoPrendaVendida(l, ahora);
                  const elegida = marcadas.includes(l.ventaItemId);
                  return (
                    <label
                      key={l.ventaItemId}
                      data-guia="cambios.prenda-elegir"
                      // En el celular el chip baja a su propia línea (con 375 px se salía de la tarjeta). La elegida es una gota (`posv-fila`).
                      data-tocable={estado.cambiable ? "" : undefined}
                      data-elegida={elegida ? "" : undefined}
                      className={`posv-fila flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg p-3 transition-colors duration-(--t-resp) ${
                        estado.cambiable ? "cursor-pointer" : "cursor-not-allowed"
                      }`}
                    >
                      <Casilla marcada={elegida} disabled={!estado.cambiable} onCambio={() => alternarMarca(l.ventaItemId)} etiqueta={`Trae ${l.referencia} ${varianteLegible(l)}`.trim()} />
                      <MiniaturaPrenda fotoUrl={l.fotoUrl} colorHex={l.colorHex} tamano="lg" />
                      <span className={`min-w-0 flex-1 ${estado.cambiable ? "" : "opacity-60"}`}>
                        <span className="block text-sm font-semibold text-tinta">{l.referencia}</span>
                        <span className="block text-sm text-tinta/75">{varianteLegible(l)}</span>
                        <span className="mt-0.5 block text-sm text-tinta/70">
                          <span className="font-mono">{codigoPrenda(l)}</span> · {soles(pagadoPorUnidad(l))}
                        </span>
                      </span>
                      <span className="max-sm:basis-full max-sm:pl-9">
                        <ChipEstado estado={estado} />
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
            {lectura && (
              <Aviso key={lectura.texto} tono={lectura.tono} chico className="mt-4">
                {lectura.texto}
              </Aviso>
            )}
          </div>
          <PieDelPaso aviso={avisoContinuar} guia="cambios.pie-prenda">
            <Volver onClick={onCerrar} a="Volver a elegir otra venta" />
            <BotonPrincipal guia="cambios.continuar" onClick={continuarDesdePrenda}>
              Continuar
              <ArrowRight className="h-4 w-4" aria-hidden />
            </BotonPrincipal>
          </PieDelPaso>
        </div>
      )}

      {paso === 3 && linea && seleccion && r && totales && (
        <div className="anim-revelar space-y-5">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
            <div data-guia="cambios.reemplazo" className="posv-placa p-5 sm:p-7">
              <CambioReemplazo
                // Cada turno es su propia pantalla: lo que se escribió en una (la cantidad, la búsqueda) no pasa a la siguiente.
                key={linea.ventaItemId}
                frenoCantidad={frenoCantidad}
                refCantidad={refCantidad}
                linea={linea}
                seleccion={seleccion}
                r={r}
                opcionesPrenda={opcionesPrenda}
                refMotivo={refMotivo}
                refPrenda={refPrenda}
                refMetodo={refMetodo}
                onCambio={(cambio) => {
                  setAvisoContinuar(null);
                  // Elegir a mano otra prenda deja viejo lo que dijo la última lectura.
                  if (cambio.productoId !== undefined) setLectura(null);
                  setSeleccion((actual) => (actual ? { ...actual, ...cambio } : actual));
                }}
                salidas={{ sedes, ubicacionId, sede, esLider, responsable }}
                campoPrenda={campoPrenda}
                onEscanear={escanearPrenda}
                lectura={lectura}
                aceptaQr={aceptaQr}
                aceptaVarios={aceptaVariosMedios}
                totales={totales}
                extrasR={extrasR}
                opcionesOtraPrenda={(elegidoId) => opcionesDeOtraPrenda(porProducto, elegidoId)}
                onExtra={cambiarExtra}
                onAgregarExtra={agregarExtra}
                onQuitarExtra={quitarExtra}
                ocultarMetodo={esTanda}
                sinReemplazo={
                  esTanda && lineaId
                    ? { activo: seleccion.sinReemplazo === true, puede: puedeVolverSinReemplazo(turnoIds, selecciones, lineaId), onCambiar: cambiarSinReemplazo }
                    : null
                }
                arriba={
                  esTanda ? (
                    <TurnosDeLaTanda
                      turnos={filas.map((f) => ({ id: f.linea.ventaItemId, linea: f.linea, completa: filaCompleta(f, contexto), sinReemplazo: f.sinReemplazo }))}
                      actual={turno}
                      onIr={irAlTurno}
                      onCambiarPrendas={irAPrenda}
                      onQuitar={quitarDeLaTanda}
                    />
                  ) : lineaInicialId && !ofertaDescartada && otrasParaLaTanda.length > 0 ? (
                    // Llegó directo a una prenda de una compra con más: se le propone cambiarlas todas, sin tener que buscar cómo.
                    <OfertaDeTanda total={turnoIds.length + otrasParaLaTanda.length} onCambiarTodas={cambiarTodas} onSoloEsta={() => setOfertaDescartada(true)} />
                  ) : undefined
                }
              />
              {camara && (
                <EscanerBusqueda
                  titulo="Escanear la prenda nueva"
                  pista="Centra la etiqueta de la prenda que se lleva en el cuadro"
                  onCodigo={alLeerPrenda}
                  onEscribir={() => {
                    setCamara(false);
                    requestAnimationFrame(() => campoPrenda.current?.focus());
                  }}
                  onClose={() => setCamara(false)}
                />
              )}
            </div>
            {/* Con la prenda nueva ya elegida, el panel muestra también qué pasará en el
                inventario y en la caja: se ve mientras se elige, no solo en la confirmación. */}
            <PanelValidaciones guia="cambios.validaciones" validaciones={validaciones} impacto={filaActual?.sinReemplazo || (r.varianteNueva && !r.sinStockAqui) ? impactoDelTurno : null} />
          </div>
          <PieDelPaso aviso={avisoContinuar} guia="cambios.pie-reemplazo">
            <Volver onClick={retroceder} a={turno > 0 ? "Volver a la prenda anterior" : "Volver al paso anterior"} />
            <BotonPrincipal onClick={continuarAConfirmar}>
              {esTanda && turno < turnoIds.length - 1 ? "Siguiente prenda" : "Revisar el cambio"}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </BotonPrincipal>
          </PieDelPaso>
        </div>
      )}

      {paso === 4 && filas.length > 0 && impacto && (
        <div className="anim-revelar space-y-5">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_17rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
            {/* Al confirmar, los datos y el impacto van cada uno en su placa y la balanza queda al aire entre ellos (A · Balanza). */}
            <div className="min-w-0 space-y-6">
              <dl className="posv-placa grid gap-x-8 gap-y-4 p-5 text-sm sm:grid-cols-2 sm:p-7">
                <Dato titulo="Venta">
                  {compra.comprobante ?? "Venta sin comprobante"} · {etiquetaDia(compra.creadoEn, ahora).toLowerCase()} {formatearHora(compra.creadoEn)}
                </Dato>
                <Dato titulo="Cliente">{compra.clienta ?? "No quedó registrado en la venta"}</Dato>
                <Dato titulo="Se registra en">{sede}</Dato>
                {/* Con el combo (ADR-0161) lo registra el responsable elegido, no la cuenta de la sesión. */}
                <Dato titulo="Lo registra">{nombreResponsable ?? "Elige abajo en «Responsable»"}</Dato>
                <Dato titulo="Motivo">{textoMotivo}</Dato>
                <Dato titulo={esTanda ? "Las prendas que trae" : "La prenda que trae"}>
                  {condicionesDeLaCuenta.every((c) => c === "vendible")
                    ? esTanda
                      ? "Impecables: vuelven al piso"
                      : "Impecable: vuelve al piso"
                    : condicionesDeLaCuenta.every((c) => c === "no_vendible")
                      ? esTanda
                        ? "Con defecto o uso: van a cuarentena"
                        : "Con defecto o uso: va a cuarentena"
                      : "Unas vuelven al piso y otras van a cuarentena"}
                </Dato>
              </dl>
              {/* Una balanza por prenda que trae, cada una con lo que se lleva por ella; con varias, su turno y, al final, el total de la cuenta. */}
              {filas.map((f, i) =>
                f.sinReemplazo || f.r.varianteNueva ? (
                  <section key={f.linea.ventaItemId} className="space-y-3" aria-label={esTanda ? `Prenda ${i + 1} de ${filas.length}` : undefined}>
                    {esTanda && <p className="font-display text-xl text-tinta">Prenda {i + 1} de {filas.length}</p>}
                    <ComparacionPrendas
                      // Con varias prendas cada balanza va compacta (la foto y los datos en fila): la cuenta entera cabe sin bajar tanto.
                      compacta={esTanda}
                      devuelta={ficha(f.linea, f.r.pagadoUnitario, textoPagoConDescuento(f.linea))}
                      // Una prenda que vuelve sin reemplazo no tiene prenda nueva: su valor se resta de la cuenta (ADR-0747).
                      nueva={f.sinReemplazo || !f.r.varianteNueva ? null : ficha(f.r.varianteNueva, f.r.precioNueva ?? f.r.varianteNueva.precio, f.r.detalleNueva)}
                      credito={f.sinReemplazo}
                      vacia={f.sinReemplazo ? "Nada: su valor resta de la cuenta." : undefined}
                      cantidad={f.seleccion.cantidad}
                      diferencia={f.totales.diferencia}
                      otras={f.totales.salidas.slice(1).map((x) => ({ ...ficha(x.variante, x.precio), cantidad: x.cantidad }))}
                    />
                  </section>
                ) : null,
              )}
              {esTanda && (
                <div className="posv-placa space-y-4 p-5 sm:p-7">
                  <GotaDeDiferencia diferencia={diferenciaTotal} total />
                  {/* El medio es de toda la cuenta: se elige una vez, aquí. */}
                  {algunaDiferencia && (
                    <MedioDeLaDiferencia
                      diferencia={diferenciaTotal}
                      pagos={pagos}
                      onPagos={cambiarPagos}
                      aceptaQr={aceptaQr}
                      aceptaVarios={aceptaVariosMedios}
                      refMedio={refMetodo}
                      deshabilitado={enviando || envio.incierto}
                    />
                  )}
                </div>
              )}
              <div className="posv-placa p-5 sm:p-7">
                {/* Con diferencia, los comprobantes van en su propio bloque (abajo): aquí no se repiten. */}
                <ImpactoVista impacto={documentos.emite ? { ...impacto, documento: undefined } : impacto} />
              </div>
              {documentos.emite && (
                <ComprobantesDelCambio
                  documentos={documentos}
                  original={original}
                  cliente={clienteElegido}
                  onCliente={cambiarCliente}
                  editable={editableCliente}
                  clienteFijo={clienteFijo}
                  problemaBloque={problemaBloque}
                  guia={guiaDocumentos}
                  deshabilitado={enviando || envio.incierto}
                />
              )}
            </div>
            <PanelValidaciones validaciones={validacionesDeLaCuenta} />
          </div>

          <ComboResponsable control={responsable} deshabilitado={enviando || envio.incierto} className="max-w-sm" />

          {/* Lo que falta para que salgan los comprobantes, sobre el botón. Siempre que salen comprobantes, para que nada salte al escribir. */}
          {documentos.emite && <PieGuia guia={guiaDocumentos} listo="Comprobantes listos." />}

          {envio.incierto && <AvisoIntentoIncierto onRevisar={revisar} revisando={revisando} />}

          {error && (
            // La base rechazó la operación: el aviso recibe el foco para que se lea y se oiga sin buscarlo. `traducirError` abre con
            // «No se pudo …» cuando no reconoce el error; con un mensaje de la base hay que decir además que no se guardó nada.
            <Aviso tono="error" ref={errorRef} enfocable titulo={error.startsWith("No se pudo") ? undefined : "No se registró el cambio."}>
              {error}
            </Aviso>
          )}

          <PieDelPaso aviso={avisoContinuar}>
            <Volver onClick={retroceder} deshabilitado={enviando || envio.incierto} a="Volver al paso anterior" />
            <div className="flex flex-wrap items-center gap-2">
              <BotonSecundario onClick={onCerrar} disabled={enviando || envio.incierto}>
                Cancelar
              </BotonSecundario>
              {/* Como «Cobrar» en Vender: qué se hace a la izquierda; cuánto, a la derecha. Solo si
                  hay diferencia que mover: sin ella, el botón no promete plata. */}
              {/* El botón no se apaga por lo que falta de los comprobantes (ADR-0611, mejora 4): al tocarlo, la guía dice qué y lleva hasta allá. */}
              <BotonPrincipal
                onClick={() => {
                  // En una tanda, con qué se paga se elige en este paso: si falta, se dice y el foco va hasta allá.
                  if (!reenvia && esTanda && bloqueoTanda) {
                    setAvisoContinuar(bloqueoTanda.detalle ? `${bloqueoTanda.titulo}. ${bloqueoTanda.detalle}` : `${bloqueoTanda.titulo}.`);
                    destinoDelMedio(refMetodo.current, bloqueoTanda.clave)?.focus();
                    return;
                  }
                  if (reenvia || guiaDocumentos.revisar()) void confirmar();
                }}
                cargando={enviando}
                textoCargando="Registrando…"
                disabled={revisando || !responsable.listo}
                monto={diferenciaTotal !== 0 ? soles(Math.abs(diferenciaTotal)) : undefined}
              >
                <Check className="h-4 w-4" aria-hidden />
                {envio.incierto ? "Volver a intentar" : "Confirmar cambio"}
              </BotonPrincipal>
            </div>
          </PieDelPaso>
        </div>
      )}

      {paso === "exito" && resultado && <CambioTicketHoja ticket={resultado} onNuevo={onNuevo} onCerrar={onCerrar} />}
    </div>
  );
}
