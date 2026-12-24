"use client";

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { Globito } from "@/components/ui/Globito";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { METODOS_PAGO, METODOS_PAGO_VENTA, type MetodoPagoVenta } from "@cayla-retail/shared";
import { clasificarFalloDeSubida, esFalloDeRed, traducirError, type ErrorEscritura } from "@/lib/error-escritura";
import { barrerColaSunat, enviarVentaASunat } from "@/lib/envio-sunat";
import { useIntento } from "@/lib/useIntento";
import { avisoDeResolucion, cobrosGuardados, conCobro, huellaDe, sinCobro } from "@/lib/intento-reglas";
import { useEnviosEnCurso } from "@/lib/useEnviosEnCurso";
import { CobroEnDuda } from "@/components/punto-de-venta/CobroEnDuda";
import { avisar } from "@/components/ui/Avisos";
import { resolverCodigoV2, type PrendaBuscableV2 } from "@/lib/buscar-prenda-v2";
import { agruparPorPrenda, filtrarConStock } from "@/lib/catalogo-grupos";
import { ETIQUETA_TIPO, tipoDocumentoDeCliente, type EstadoComprobante, type TipoComprobante } from "@/lib/comprobantes-reglas";
import {
  aplicarDescuento,
  aplicarDescuentoMonto,
  atendioDelTicket,
  conCodigoDelCatalogo,
  descuentoResultante,
  descuentosPedidos,
  entraAlDescuento,
  esperaAlCargar,
  metodoDeAtajo,
  cobroEnEfectivo,
  motivoBloqueoCobro,
  pagoNuevo,
  pagosCobrados,
  pagosParaRpc,
  pagosTrasEditarMonto,
  quitarPagoTraspasando,
  RAZON_CAMPANA,
  restanteDePagos,
  SIN_DETALLE_DESCUENTO,
  sinPrecioParaVender,
  totalDeLineas,
  vueltoDe,
  conDescuentoDeCampana,
  type CampanaLinea,
  type DescuentoTrasCampana,
  type DetalleDescuento,
  type MaquinaDeCobro,
  type ModoDescuento,
  type MomentoTicket,
  type PagoAplicado,
} from "@/lib/vender-reglas";
import { borrar, claveLocal, guardar, leer } from "@/lib/almacen-local";
import { carritoPasaElUmbral, conStockComprometidoDescontado, firmaDeVentaEncolada, llevaCanje, stockComprometido, ventasSubidasEntre, ventaTrasFallo, type ParamsRegistrarVenta, type VentaEncolada } from "@/lib/ventas-offline";
import { conCandadoDeSubida } from "@/lib/candado-subida";
import { esErrorDeResponsable, firmar } from "@/lib/responsable-reglas";
import { useFlipDelTicket } from "@/components/punto-de-venta/useFlipDelTicket";
import { money } from "@/lib/money";
import { hojaBajoDemanda, usePrecargarEnReposo } from "@/components/HojaBajoDemanda";
import { CerrarCajaBajoDemanda } from "@/components/caja/CerrarCajaBajoDemanda";
import { Modal } from "@/components/ui/Modal";
import { AbrirCajaFormV2 } from "@/components/AbrirCajaFormV2";
import { ComboResponsable } from "@/components/ComboResponsable";
import { HojaDelTicketEnCelular } from "@/components/punto-de-venta/HojaDelTicketEnCelular";
import { MostradorCelular } from "@/components/punto-de-venta/MostradorCelular";
import { boletasEsperandoALaCaja, suscribirALaCola } from "@/components/impresion/colaDeLaCaja";
import { useEnCelular } from "@/components/ui/useEnCelular";
import { PuntoDeVentaCatalogo } from "@/components/PuntoDeVentaCatalogo";
import { OpcionesDePrendaModal } from "@/components/punto-de-venta/OpcionesDePrendaModal";
import { PuntoDeVentaTicket } from "@/components/PuntoDeVentaTicket";
import { HojaDeCobro } from "@/components/punto-de-venta/HojaDeCobro";
import { HojaDeDescuento } from "@/components/punto-de-venta/HojaDeDescuento";
import { DocumentoDelComprobante } from "@/components/punto-de-venta/DocumentoDelComprobante";
import { PuntoDeVentaColaOffline } from "@/components/PuntoDeVentaColaOffline";
import { ID_CARGO_ESPECIAL } from "@/lib/cargo-especial";
import { codigoPrenda } from "@/lib/prenda-reglas";
import { armarRecibo, textoNumeroRecibo, type ReciboVenta } from "@/lib/recibo-reglas";
import { VentaRegistradaModal, queHacerEnEsteEquipo } from "@/components/VentaRegistradaModal";
import { ImpresionAlCobrar } from "@/components/punto-de-venta/ImpresionAlCobrar";
import type { FinBoleta } from "@/components/impresion/imprimirBoleta";
import { AvisoAlCobrar } from "@/components/punto-de-venta/AvisoAlCobrar";
import { ImpresionDelEquipo } from "@/components/punto-de-venta/ImpresionDelEquipo";
import { useResponsable } from "@/lib/useResponsable";
import type { DatosPrendaSinRegistrar, ListasPrendaLibre } from "@/lib/prenda-sin-registrar-reglas";
import { motivoParaRegistrar } from "@/lib/prenda-sin-registrar-motivo";
import { prendasPosibles } from "@/lib/prenda-sin-registrar-posibles";
import { rangoDePreciosDeCategoria } from "@/lib/prenda-sin-registrar-precio";
import { AgregarBolsaModal, BotonDeBolsas } from "@/components/punto-de-venta/BolsaDelTicket";
import { bolsasDeLaCaja } from "@/lib/bolsas-reglas";
import { EscanerCamara, precargarLectorQR } from "@/components/EscanerCamara";
import { MQ_TELEFONO, type LineaEscaneada, type ResultadoEscaneo } from "@/lib/escaner-reglas";
import { consultarExistencias } from "@/lib/escaner-existencias";
import { useConsultaMedia } from "@/lib/useConsultaMedia";
import { useVentasDeHoy, type VentaDeHoy } from "@/lib/useVentasDeHoy";
import { useSinRegistrarDeHoy } from "@/lib/useSinRegistrarDeHoy";
import { SinRegistrarDeHoy } from "@/components/punto-de-venta/SinRegistrarDeHoy";
import { categoriaDe } from "@/lib/categoria-de-prenda";
import {
  ACCION_BAJAR_Y_AGREGAR,
  accionBajarYAgregar,
  avisoAgregada,
  avisoBajadaRegistrada,
  avisoCortas,
  avisoQuedaronEnAlmacen,
  avisoSinPiso,
  avisoTope,
  conAlmacenAjustado,
  conApartadoAjustado,
  conPisoAlDia,
  conStockAjustado,
  descontarVendido,
  motivoNoCobrable,
  quedoEnAlmacen,
} from "@/lib/vender-stock-local";
import {
  argumentosDeBajadaDesdeVender,
  leerRespuestaBajadaDesdeVender,
  RPC_BAJADA_DESDE_VENDER,
  textoErrorBajadaDesdeCaja,
  TOPE_ESPERA_BAJADA_MS,
} from "@/lib/bajada-desde-vender";
import { leerStockDeSede, useStockEnVivo, type StockReleido } from "@/lib/useStockEnVivo";
import { usePreciosEnVivo, type PreciosReleidos } from "@/lib/usePreciosEnVivo";
import { conPreciosAlDia, firmaDeOfertas, ticketConPreciosAlDia } from "@/lib/precios-en-vivo-reglas";
import { avisoFaltanDeProforma } from "@/lib/proforma-al-carrito";
import { avisoFaltanDeRepeticion, type RepeticionDeVenta } from "@/lib/repetir-venta";
import { accionDelEnter, buscarVendiblePrimero, prendasDeLaBusqueda } from "@/lib/vender-buscador-reglas";
import { usePistola } from "@/components/ui/usePistola";
import type { AccesoVenta } from "@/lib/vender-accesos";
import { nombresCortos } from "@/lib/nombre-integrante";
import { hrefApartarDesdeTicket, descuentosDelTicket, dejarDescuentosParaApartar } from "@/lib/apartar-desde-ticket";
import type { ClientaDelTicket as Clienta } from "@/lib/clienta-ticket-reglas";
import { documentoParaComprobante, type TipoDocumentoClienta } from "@/lib/documento-clienta-reglas";
import { cobroDeTicketGuardado, type CobroDelTicket } from "@/lib/ticket-cobro-reglas";
import { CampoCelular } from "@/components/clientas/club-piezas";
import { ajustarCelular } from "@/lib/club-reglas";
import { problemaCelularOpcional } from "@/lib/club-caja-reglas";
import {
  celularParaLaFicha,
  notaDelCelularDeLaBoleta,
  resultadoDeGuardarCelular,
  type CelularEnFicha,
} from "@/lib/celular-ficha-reglas";
import { problemaDocumentoComprobante } from "@/lib/documento-comprobante-reglas";
import { clientaDeTicketGuardado, dniDelComprobante, nombreDeFichaParaComprobante, seSueltaLaFicha } from "@/lib/clienta-ticket-reglas";
import { BotonApartados, BotonSepararDanada, MasDelMostrador, MasDeLaTienda } from "@/components/punto-de-venta/AccesosVenta";
import { ResumenDeHoy } from "@/components/punto-de-venta/ResumenDeHoy";
import { ClientaDelTicket } from "@/components/punto-de-venta/ClientaDelTicket";
import { useClubDeLaClienta } from "@/components/punto-de-venta/useClubDeLaClienta";
import { useFichaPorDni } from "@/components/punto-de-venta/useFichaPorDni";
import { useCuponDelClub } from "@/components/punto-de-venta/useCuponDelClub";
import { CodigoDeCuponModal, UsarPuntosModal } from "@/components/punto-de-venta/PuntosYCuponModales";
import { useReportarTicket } from "@/components/punto-de-venta/TicketPorSede";
import { CLUB_APAGADO, type ClubDeLaCaja } from "@/lib/club-caja-reglas";
import { descuentosParaRegistrar, ticketConVale } from "@/lib/club-cupon-reparto-reglas";
import { carritoConGrupos, ofertasDeMontoDeFilas, type FilaOfertaDeMonto, type OfertaDeGrupoDeVariante } from "@/lib/ofertas-de-grupo";
import {
  avisoCuponApagado,
  ayudaPieCupon,
  cuponSinConexion,
  detalleDelCupon,
  opcionesDeCanje,
  puntosQueGana,
  rechazoDelCupon,
  solesDelCupon,
} from "@/lib/club-puntos-reglas";
import { DescartarTicketModal, TicketsSinCobrarModal } from "@/components/punto-de-venta/Esperas";
import {
  abrirNuevoTicket,
  cabeOtroTicket,
  nombreDelTicketActivo,
  pasarAlTicket,
  pestanasDeTickets,
  quitarDeLaEspera,
  siguienteNombreDeCliente,
  ticketsQueDisputanLaPrenda,
  TOPE_TICKETS_ABIERTOS,
} from "@/lib/tickets-abiertos-reglas";
import { ticketParaEspera } from "@/lib/vender-hoy-reglas";
import { descartarTicketCompartido, enviarTicketACaja, marcarTicketCompartidoCobrado, tomarTicketCompartido } from "@/lib/tickets-compartidos";
import { abrirSeRepite, mensajeDeTicketCompartido, nombreDelTicketDelPiso, ticketDelPisoParaLaEspera, type TicketCompartido } from "@/lib/tickets-compartidos-reglas";
import { useTicketsDelPiso } from "@/lib/useTicketsDelPiso";
import { DesdeElPisoModal } from "@/components/punto-de-venta/DesdeElPiso";
import { queHacerConLaFoto, recuperarEnLaEspera } from "@/lib/ticket-en-curso";
import { AnotarNoHabia } from "@/components/punto-de-venta/AnotarNoHabia";
import { PedirEnOtraTienda } from "@/components/punto-de-venta/PedirEnOtraTienda";
import { PedidosParaClientes } from "@/components/punto-de-venta/PedidosParaClientes";
import { PedirYApartarModal } from "@/components/PedirYApartarModal";
import { candidatosParaPedir, type CandidatoPedir, type TiendaParaPedir } from "@/lib/pedidos-con-cliente-reglas";
import type { PedidoEntreSedes } from "@/lib/pedidos-entre-sedes-reglas";
import { descripcionDePrenda } from "@/lib/se-probo-reglas";
import { CajaCerrada } from "@/components/punto-de-venta/CajaCerrada";
import { RegistrarBajadaModal, type PrendaDeLaBajada } from "@/components/punto-de-venta/RegistrarBajadaModal";
import { declararPila, decidirLectura, soltarPila } from "@/lib/lectura-repetida";
import { avisarLectura } from "@/lib/sonido-conteo";
import type { CierreAnterior } from "@/lib/caja-cerrada-reglas";
import { ChevronUp, ShoppingBag } from "lucide-react";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { conDuenoPorLineas, duenoDeLasLineas, duenosParaElegir, variantesSinDueno, type UnidadesDeDueno } from "@/lib/dueno-reglas";
import { aliadaDeLaLinea, conCuentasPagos, cuentaDelPago, numeroQueDar, numerosPara, pedidoDeCuentas, repartoPorDueno, type NumeroDeAliada } from "@/lib/cobro-por-dueno-reglas";
import { Casilla } from "@/components/ui/Casilla";
import { numeroDeMonto } from "@/lib/monto-plata-reglas";

/**
 * Variante centinela de la «Prenda sin registrar» (ADR-0179; antes «Monto manual»): una
 * prenda que llegó a piso sin pasar por almacén. `registrar_venta` exige un variante_id por
 * línea; para esta no mueve stock y deja la prenda en la cola «Por regularizar» con lo que
 * anotó caja. Nunca aparece en catálogo ni en búsqueda: se filtra por este id en
 * `variantesVisibles`, más abajo. El id vive en `lib/cargo-especial.ts` porque Inventario,
 * Inicio y Movimientos también lo excluyen; acá se re-exporta para PuntoDeVentaTicket.
 */
export { ID_CARGO_ESPECIAL };

// Hojas cuyo código baja recién al abrirlas (ADR-0674, actividad 7): Vender despierta antes en un teléfono lento. Solo lo que NO hace
// falta para cobrar sin conexión: la hoja de cobro, «Venta registrada» y el cobro en duda se quedan fijos. «Cerrar caja» (la de
// `components/caja/CerrarCajaBajoDemanda.tsx`) pide internet de todos modos. «Prenda sin registrar» sí sirve sin red: por eso se precarga
// apenas la pantalla queda libre (`usePrecargarEnReposo`).
const PrendaSinRegistrarBajoDemanda = hojaBajoDemanda(
  () => import("@/components/PrendaSinRegistrarModal").then((m) => m.PrendaSinRegistrarModal),
  "«Prenda sin registrar»",
);

/** Sin fichas de color: una sola referencia vacía, para que el `useMemo` de la ficha no se rearme en cada render. */
const SIN_MAQUINAS: readonly MaquinaDeCobro[] = [];
const SIN_COLOR_PEDIDO: Readonly<Record<string, string>> = {};
const SIN_NUMEROS: readonly NumeroDeAliada[] = [];
const SIN_OFERTAS_DE_GRUPO: Readonly<Record<string, OfertaDeGrupoDeVariante>> = {};
const SIN_MONTOS: readonly FilaOfertaDeMonto[] = [];

export type VarianteBusqueda = PrendaBuscableV2 & {
  /** De qué modelo es (`productos.id`): «Combina bien con» no sugiere la misma prenda ni una que ya está en el ticket. Ausente = se
   *  compara por referencia. */
  productoId?: string;
  /** Código de etiqueta (`variantes.codigo`) — lo que se le MUESTRA a la colaboradora con
   *  `codigoPrenda`. El escáner no lo necesita aparte: el disparador que lo acuña también
   *  lo registra en `codigos_barras`. */
  codigo: string | null;
  categoria: string | null;
  /** Prefijo y familia de la categoría: dibujan su ícono en la tarjeta sin foto. Ausentes = el ícono de reserva. */
  categoriaPrefijo?: string | null;
  categoriaFamilia?: string | null;
  /** Su familia está apagada para los motores (`familias.entra_a_motores = false`): bolsas, cajas, empaque. Es lo que ofrece «Agregar bolsa»
   *  en el ticket (`lib/bolsas-reglas.ts`). Ausente = una prenda normal. */
  fueraDeMotores?: boolean;
  /** La insignia de su empresa donde conviven dos (ADR-0505): «CLAURE» en Lima, para no confundirla con la misma blusa de CAYLA.
   *  `null` o ausente = sin insignia (CAYLA, o una tienda con una sola empresa). */
  empresa?: string | null;
  /** `#rrggbb` del color de la variante (`colores.hex`): el fondo del ícono en la grilla y en el buscador. Ausente = el tono de su familia. */
  colorHex?: string | null;
  /** Si el color es una mezcla («Hueso con azul», ADR-0643): sus tonos, la base primero. El punto de la tarjeta y del buscador se parte;
   *  el ícono de la prenda sin foto se sigue tiñendo con `colorHex` (el de la base). Ausente = un color de un tono. */
  colorTonos?: readonly string[] | null;
  /** El color es un estampado (ADR-0634): se reconoce por su foto, no por un punto. Ausente = se dibuja como cualquier color. */
  colorEstampado?: boolean;
  /** `variantes.color_codigo`: cruza con la ficha del color (ADR-0316) en «Todo de la prenda». Ausente = sin ficha. */
  colorCodigo?: string | null;
  /** `variantes.talla_id` y `productos.categoria_id`: con el color, la llave con que «Prenda sin registrar» ofrece la prenda del
   *  catálogo que coincide («¿Es alguna de estas?», `prendasPosibles`). Ausentes = no se ofrece nada. */
  tallaId?: string | null;
  categoriaId?: string | null;
  precio: number;
  /** El precio de arriba es el de ESTA tienda (precio propio, Felipe 2026-10-09): la tarjeta se lo dice a la colaboradora con
   *  «Precio de Trujillo». El cliente no lo ve: para él es el precio. Ausente = el general. */
  precioDeSede?: boolean;
  /** La campaña de mayor % que rige HOY para esta prenda (`campanas_vigentes()`), o null.
   *  La base la elige y la vuelve a verificar al cobrar; acá solo se muestra y se aplica. */
  campana?: CampanaLinea | null;
  /** Foto de esta variante por su color (20260917190000) — null si ese color no
   *  tiene foto todavía; la tarjeta cae al dibujo de su categoría. */
  fotoUrl: string | null;
  stockAqui: number;
  /** Lo que hay en el ALMACÉN de esta misma sede, sin lo apartado (`almacenDeLaSede`). No se cobra desde la caja
   *  —la venta descuenta el piso—, pero con el piso en 0 la caja dice «está en el almacén» en vez de «agotada» (D-40).
   *  `null` sin almacén (Taller); ausente para quien arme variantes sin este dato: se comporta como antes. */
  almacenAqui?: number | null;
  /** Lo APARTADO para clientas en el piso de esta sede (`apartadoEnPiso`): con el piso y el almacén en 0, es lo que
   *  distingue «apartada para un cliente» de «agotada» (`motivoNoCobrable`). Ausente = 0: se comporta como antes. */
  apartadoAqui?: number | null;
  /** Dónde más hay, de más a menos (`lib/stock-por-sede.ts`). Solo sedes con stock > 0 y
   *  sin la actual; una colaboradora con sede fija lo recibe vacío porque RLS no le deja
   *  ver otras sedes. Opcional para no romper a quien arme variantes sin esta consulta. */
  stockOtrasSedes?: { sede: string; cantidad: number }[];
};

export type ItemCarrito = {
  /** Identifica la FILA del carrito. Igual al varianteId salvo para una «Prenda sin
   *  registrar»: ahí cada agregado es una prenda distinta (con su precio), y agrupar por
   *  varianteId como hace `agregar()` para una prenda normal fusionaría dos en una sola,
   *  perdiendo la segunda en silencio. */
  claveLinea: string;
  varianteId: string;
  referencia: string;
  sku: string;
  /** Código de etiqueta al momento de escanear; se muestra con `codigoPrenda`. Un ticket
   *  en espera guardado antes del 2026-09-16 no lo trae — `retomar()` lo completa. */
  codigo: string | null;
  cantidad: number;
  precioUnitario: number;
  descuentoUnitario: number;
  stockAqui: number;
  /** Por qué se descontó esta línea (R-45): uno de `RAZONES_DESCUENTO`, o "" sin
   *  descuento. `registrar_venta` lo exige apenas `descuentoUnitario > 0`. */
  razonDescuento: string;
  /** El texto de "Otro" — solo cuando `razonDescuento === "otro"`. */
  razonDescuentoOtro: string;
  /** El argumento escrito que pide la banda 20-35 % de un Líder (R-45); "" fuera de
   *  esa banda o en el camino de una Colaboradora (su tope es el código, no esto). */
  argumentoDescuento: string;
  /** La campaña que rige hoy para esta prenda, o null/ausente. Un ticket en espera
   *  guardado antes de las campañas no lo trae — `retomar()` lo completa. */
  campana?: CampanaLinea | null;
  /** El descuento a mano que quedó detrás de la campaña porque daba menos (ADR-0655, casuística 2026-11-16): vuelve si la prenda se va con
   *  su oferta de grupo o si la campaña termina. */
  manualTrasCampana?: DescuentoTrasCampana | null;
  /** Solo en una «Prenda sin registrar» (ADR-0179): lo que anotó caja para que almacén la reconozca. */
  prendaLibre?: Omit<DatosPrendaSinRegistrar, "precio">;
};

/** Lo que la colaboradora está decidiendo en el apartado «Descuento»: el modo (% de cada prenda o S/ del total de lo elegido,
 *  repartido entre las prendas; el S/ volvió el 2026-10-14 y es del total desde el 2026-10-24, Felipe), el valor tal cual lo escribe en cada uno, a qué líneas alcanza (`null` es todo el ticket;
 *  `[]` es que todavía no eligió ninguna), el motivo (R-45) y el argumento que pide todo
 *  descuento pasado el 15 %. */
export type DescuentoForm = {
  modo: ModoDescuento;
  pct: string;
  monto: string;
  elegidas: string[] | null;
  razon: string;
  razonOtro: string;
  argumento: string;
};

/** Un ticket dejado en espera (la clienta fue a probarse otra talla): lo que hace falta
 *  para retomarlo tal cual — líneas (con su descuento adentro), nota y código. El
 *  formulario de % no: es un borrador, no parte del ticket. Vive en localStorage por
 *  sede (`lib/almacen-local.ts`), sin reservar stock. */
export type TicketEnEspera = {
  id: string;
  creadoEn: string;
  carrito: ItemCarrito[];
  nota: string;
  /** Código de descuento: ya no se pide (Felipe, 2026-10-01). Queda opcional solo porque tickets viejos en localStorage
   *  pueden traerlo; no se lee. */
  codigoDescuento?: string;
  /** Quién atendía (fila «Atendió», ADR-0163). Ya no se guarda ni se restaura: el responsable se elige en cada
   *  cobro (ADR-0161, A6). Queda en el tipo solo porque tickets viejos en localStorage pueden traerlo. */
  vendedoraId?: string | null;
  /** Cómo se reconoce al volver («Probador 2»; spike 2026-09-26). Tickets viejos no lo traen: se muestran como «Ticket N». */
  nombre?: string;
  /** La clienta que ya se había puesto en el ticket, para que vuelva con él. Uno guardado antes de la tanda 1a del club
   *  (ADR-0288) la trae con la forma vieja `{ id, nombre, dni, celular }`: se lee con `clientaDeTicketGuardado`. */
  clienta?: Clienta | null;
  /** Lo del cobro que viaja con el ticket (2026-10-25): quién atendió, comprobante, documento, pagos y cupón. Un ticket guardado
   *  antes no lo trae y vuelve con el cobro vacío; se lee con `cobroDeTicketGuardado`, nunca directo. */
  cobro?: CobroDelTicket;
  /** El ticket compartido de donde vino (ADR-0701): viaja con él para que, al cobrarlo, la base anote la venta (la medida del cobro). */
  delPiso?: string;
};

/** Un medio con el que pagó la clienta (ver `lib/vender-reglas.ts`); compartido con el
 *  ticket desde acá, como los otros tipos (ADR-0043). */
export type { PagoAplicado } from "@/lib/vender-reglas";

export type VentaOk = {
  total: number;
  prendas: number;
  /** El comprobante armado para mostrarlo e imprimirlo (`lib/recibo-reglas.ts`). `null` si la
   *  venta se guardó sin red (no hay serie ni número hasta que suba) o si no se pudo leer. */
  recibo: ReciboVenta | null;
  estado: EstadoComprobante | null;
  /** Se cobró sin red y quedó guardada en este equipo — todavía no es una venta real en
   *  el servidor (ver `lib/ventas-offline.ts`). Sin comprobante posible hasta que suba. */
  offline: boolean;
  /** El cupón del Club que usó esta venta (programa de puntos): «Cupón del Club usado (−S/10.00)…». Nunca en una venta sin
   *  conexión (no se encola con cupón). */
  cupon?: { monto: number } | null;
  /** La venta guardada en el servidor: con ella «Venta registrada» busca el PDF de Lucode para mandarlo por WhatsApp. */
  ventaId?: string | null;
  /** El celular del cliente de la venta (el de su ficha, el más fresco), para ofrecer «Enviar por WhatsApp». Sin cliente, null. */
  celular?: string | null;
  /** Qué pasó al guardar ese celular en la ficha (`agregar_celular_clienta`, ADR-0288 act. o): `null` = no se intentó o ya tenía uno. */
  celularEnFicha?: CelularEnFicha | null;
};


/** El apartado «Descuento» arranca así siempre: sin valor, sin líneas elegidas (salvo
 *  que `abrirDescuento` traiga unas), sin motivo. */
const DESCUENTO_VACIO: DescuentoForm = { modo: "porcentaje", pct: "", monto: "", elegidas: null, razon: "", razonOtro: "", argumento: "" };



type Props = {
  ubicacionId: string;
  ubicacionEtiqueta: string;
  /** ¿Puede cerrar la caja? Un líder o la terminal de ventas (ADR-0160). */
  puedeCerrarCaja: boolean;
  /** Null si no hay caja abierta — el POS queda tras la persiana de «Caja cerrada» y desactivado
   *  (ver `bloqueado` más abajo). */
  cajaId: string | null;
  /** Lo que dejó en el cajón el último cierre de la sede (ADR-0186), para verificar la apertura. `null` si no se sabe. */
  fondoUltimoCierre?: number | null;
  /** Cuándo y quién cerró la caja la última vez, para el cartel «Cerrado» (ADR-0301). `null` si la caja está abierta o la sede nunca cerró. */
  cierreAnterior?: CierreAnterior | null;
  /** Incluye la variante centinela de la «Prenda sin registrar», que este componente filtra
   *  antes de mostrar nada. */
  variantes: VarianteBusqueda[];
  /** ADR-0542: de quién son las unidades de cada prenda en esta sede, solo las que tienen de alguien que no es la casa (Lima). La cajera elige de cuál sale cuando hay de las dos. */
  duenosPorVariante?: Record<string, UnidadesDeDueno[]> | null;
  listasPrendaLibre: ListasPrendaLibre;
  /** Las campañas de hoy no se pudieron leer: se vende igual, pero una prenda en campaña
   *  se rechazaría al cobrar — hay que avisarlo antes, no descubrirlo con la clienta. */
  campanasNoCargaron?: boolean;
  /** «Llevar varias y pagar menos» (ADR-0655): la oferta de grupo que rige hoy para cada prenda de esta tienda (`ofertas_de_grupo_vigentes`).
   *  Sin la lectura (una base vieja), ninguna: el ticket se arma como siempre. */
  ofertasGrupo?: Readonly<Record<string, OfertaDeGrupoDeVariante>>;
  /** «Gastar un monto y ahorrar» (ADR-0655, actividad 8): los montos de hoy en esta tienda (`ofertas_de_monto_vigentes`), tal como llegan.
   *  Sin la lectura, ninguno. */
  filasMonto?: readonly FilaOfertaDeMonto[];
  /** Las ventas de hoy de esta sede, leídas por el servidor: la píldora «Hoy» y su lista (spike 2026-09-26). */
  ventasHoy: { inicial: VentaDeHoy[]; fallo: string | null };
  /** `ubicaciones.meta_venta_diaria` de esta sede, o null sin meta. */
  metaVentaDiaria: number | null;
  /** Las pantallas vecinas que el rol de la cuenta abre (`accesosVisibles`, ADR-0161). */
  accesos: readonly AccesoVenta[];
  /** «Apartar» desde el ticket: su rol ve Apartados y la sede es una tienda. */
  puedeApartar: boolean;
  /** La fila «Clienta» del ticket: su rol ve Clientas (la base rechaza la búsqueda sin el módulo, ADR-0249 2026-09-28). */
  puedeBuscarClienta: boolean;
  /** La cuenta ve Existencias, donde vive la mesa de Ventas sin registrar (ADR-0306): el pie del ticket enlaza a ella (A5). */
  verMesaRegularizar?: boolean;
  /** El club (ADR-0288, tanda 1b): los textos vigentes y el WhatsApp de esta tienda, leídos por el servidor. Sin ellos
   *  (`CLUB_APAGADO`) no se invita ni sale QR, y la venta sigue igual (principio 9). */
  club?: ClubDeLaCaja;
  /** «Cobrar» desde Proformas (`/vender?proforma=<id>`, ADR-0167): el carrito arranca con sus prendas. */
  proforma?: ProformaEnCobro | null;
  /** Por qué la proforma pedida no se cargó («ya se cobró», «es de otra tienda»…), para avisarlo. */
  avisoProforma?: string | null;
  /** «Volver a vender» desde Ventas ▸ Historial (`/vender?repetir=<id>`, ADR-0230): el ticket arranca con esas prendas. */
  repeticion?: RepeticionDeVenta | null;
  /** La base ya acepta el QR como medio de una venta (`fn_acepta_pago_qr`, 20261002130000). Hasta que la migración esté en
   *  producción, la hoja de cobro muestra los cinco medios de siempre: un cobro con QR ahí se rechazaría entero. */
  qrDisponible?: boolean;
  /** Las máquinas de cobro de esta tienda (`fn_pos_maquinas_de_sede`, ADR-0429): con tarjeta o QR el pago nace con la máquina por
   *  defecto y, donde hay dos para un mismo medio (Vendemás e Izipay en TRU y AQP), la hoja de cobro deja cambiarla con un toque.
   *  Vacío (la base todavía no las conoce, o la tienda no tiene) = la hoja no pregunta y la base sella sola, como antes. */
  maquinasCobro?: readonly MaquinaDeCobro[];
  /** Los Yape, Plin y cuentas de las empresas aliadas de esta tienda (`fn_cuentas_de_aliadas_en_sede`, ADR-0683). Con ellos, un pago de un
   *  ticket con prendas de una aliada pregunta a qué número pagó la clienta. Vacío = no pregunta y la base sella en CAYLA. */
  numerosAliadas?: readonly NumeroDeAliada[];
  /** Los comprobantes que esta sede puede emitir (los que tienen serie activa, `tiposDeComprobanteDeLaSede`). Sin el dato, los tres. */
  tiposComprobante?: readonly ("boleta" | "factura" | "nota_venta")[];
  /** La base ya recibe el redondeo del efectivo (`fn_acepta_redondeo_efectivo`, 20261003140000, ADR-0311): el efectivo se cobra al
   *  múltiplo de S/ 0.10, hacia abajo (la ley) y viaja la fila de redondeo. Hasta que la migración esté en producción, la caja cobra
   *  exacto como siempre: una venta con redondeo ahí se rechazaría entera. */
  redondeoEfectivoDisponible?: boolean;
  /** Los tickets compartidos ya están en la base (ADR-0701): el ticket armado en el piso se manda a la caja de la sede. */
  ticketsCompartidos?: boolean;
  /** «Pedir y apartar para este cliente» desde «Dónde más hay» (ADR-0328 act. 17): las otras tiendas a las que se les puede
   *  pedir. `null`: la opción no aparece (no es una tienda, o la sede apagó «Pedir a otra sede» en sus opciones de Apartados). */
  pedirAOtraSede?: { tiendas: TiendaParaPedir[] } | null;
  /** Lo que esta tienda pidió a otra para un cliente (`fn_pedidos_con_cliente`): los que llegaron, o no van a llegar, sin aviso al
   *  cliente salen en una franja (`PedidosParaClientes`). */
  pedidosConCliente?: PedidoEntreSedes[];
  /** El «ahora» del servidor para lo que se cuenta en días en esa franja («¿sigue en pie?» a los 7 días): el HTML del servidor
   *  y el del navegador dicen lo mismo. Sin él, la franja no pregunta (solo avisa lo que llegó o no llegó). */
  ahoraIso?: string;
};

/** La proforma que se está cobrando: lo que la franja muestra y lo que `marcar_proforma_cobrada` necesita. */
export type ProformaEnCobro = {
  id: string;
  numero: string;
  cliente: string | null;
  clienteDoc: string | null;
  lineas: ItemCarrito[];
  /** Lo que no entró al carrito (no hay en esta tienda o no alcanza), con nombre. */
  faltan: string[];
  /** Algo de lo que falta está en el almacén de esta tienda: el aviso dice que lo bajen (D-40). */
  faltanEnAlmacen?: boolean;
  /** Cada prenda de la proforma con el cobro prometido, haya entrado o no (`lineasDelCarritoDesdeProforma`): la que se
   *  suma después —la bajaron del almacén, o se quitó y se volvió a escanear— entra a ese precio, no al de etiqueta. */
  prometidas?: ItemCarrito[];
  /** Si venció: el texto de la confirmación consciente (`confirmacionDeConversion`); null si sigue valiendo. */
  confirmacion: { titulo: string; detalle: string; casilla: string } | null;
};

/** Nada que escuchar: solo separa el primer pintado (el del servidor) del navegador despierto. */
const sinSuscripcion = () => () => {};

export function PuntoDeVenta({ ubicacionId, ubicacionEtiqueta, puedeCerrarCaja, cajaId, fondoUltimoCierre = null, cierreAnterior = null, variantes, duenosPorVariante = null, listasPrendaLibre, campanasNoCargaron = false, ofertasGrupo = SIN_OFERTAS_DE_GRUPO, filasMonto = SIN_MONTOS, ventasHoy, metaVentaDiaria, accesos, puedeApartar, puedeBuscarClienta, verMesaRegularizar = false, club = CLUB_APAGADO, proforma = null, avisoProforma = null, repeticion = null, qrDisponible = false, maquinasCobro = SIN_MAQUINAS, numerosAliadas = SIN_NUMEROS, tiposComprobante, redondeoEfectivoDisponible = false, ticketsCompartidos = false, pedirAOtraSede = null, pedidosConCliente = [], ahoraIso = "" }: Props) {
  const bloqueado = cajaId === null;
  const router = useRouter();
  // De quién sale cada prenda del ticket cuando hay unidades de las dos empresas (ADR-0542), por prenda. Sin respuesta de fábrica.
  const [duenoDeLinea, setDuenoDeLinea] = useState<Record<string, string>>({});
  const buscador = useRef<HTMLInputElement>(null);
  const frenoCantidades = useRef<() => boolean>(null);
  // La hoja del ticket en el celular no arma la venta: con el freno y la lista del mostrador, al cerrarse se los dejaba en `null`.
  const frenoDeLaHoja = useRef<() => boolean>(null);
  const listaDeLaHoja = useRef<HTMLDivElement>(null);
  const campoDelCatalogo = useRef<HTMLInputElement>(null);
  // El botón grande de la persiana «Caja cerrada» (ADR-0301): el modal «Abrir caja» le devuelve el foco si se cierra sin abrir.
  const botonAbrirCaja = useRef<HTMLButtonElement>(null);
  // A dónde vuelve el foco al cerrarse «Abrir caja». Se decide AL CERRARSE, no al dibujar el modal: cuando la caja abre, el
  // modal se desmonta con las props de su último render (todavía con la caja cerrada) y Radix devuelve el foco un instante
  // después. Con un destino fijo, el foco iba al botón de la persiana —que se va con ella— y quedaba en el `body`, con el
  // escáner sin foco. Así: caja ya abierta → el buscador; se cerró sin abrir → el botón, y Enter vuelve a abrirlo.
  const cajaCerradaAhora = useRef(cajaId === null);
  useEffect(() => {
    cajaCerradaAhora.current = cajaId === null;
  }, [cajaId]);
  const [focoTrasAbrirCaja] = useState<RefObject<HTMLElement | null>>(() => ({
    get current() {
      return cajaCerradaAhora.current ? botonAbrirCaja.current : buscador.current;
    },
  }));
  // La marca del cobro sigue al ticket (/chaos 2026-10-13): reenviar EL MISMO ticket no cobra dos veces; si la respuesta se pierde,
  // la caja se congela («No sabemos si se cobró», `CobroEnDuda`) hasta saber si la venta quedó. Sacar una prenda y cobrar con la
  // marca vieja devolvía la venta anterior, y la pantalla anunciaba la nueva.
  const envio = useIntento("registrar_venta");
  const [revisandoCobro, setRevisandoCobro] = useState(false);
  /** Si el cobro en duda fue un corte de red: por qué no se guardó para subir solo (el canje del club…). */
  const [sinColaMotivo, setSinColaMotivo] = useState<string | null>(null);
  /** Mutex de la subida de la cola offline: mientras haya una pasada en curso, un
   *  segundo disparo (mount/online/latido solapados, o React Strict Mode invocando el
   *  efecto dos veces en desarrollo) espera esa MISMA pasada en vez de lanzar otra — dos
   *  llamadas paralelas a `registrar_venta` con el mismo token chocan en la numeración
   *  del comprobante (429/409) en vez de deduplicarse limpio, medido en este mismo
   *  módulo el 2026-09-16. */
  const subidaEnCursoRef = useRef<Promise<void> | null>(null);

  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState("Todo");
  // Mientras se busca se mira TODO el catálogo (ADR-0744): la categoría que estaba puesta no se toca y vuelve al borrar.
  // Un chip tocado durante la búsqueda la angosta.
  const [categoriaBuscando, setCategoriaBuscando] = useState("Todo");
  /** Filtro «Solo con stock» de la grilla. Prendido cada vez que se entra a Vender (Felipe,
   *  2026-09-18): quien vende busca lo que puede cobrar, y una tarjeta atenuada que no se
   *  puede vender confundía. Apagarlo las muestra atenuadas — así se sabe que existen y que
   *  no hay en la tienda; la fila del filtro dice cuántas esconde. Solo afecta a `catalogo`;
   *  el escáner sigue reconociéndolas. No se recuerda entre visitas a propósito. */
  const [soloConStock, setSoloConStock] = useState(true);
  // La prenda abierta en «Todo de la prenda» (ADR-0323) y el color que se estaba viendo en su tarjeta. Se guarda la
  // clave y no la prenda: se vuelve a buscar en `prendas` en cada render, así nunca muestra un stock viejo.
  const [tarjetaElegida, setTarjetaElegida] = useState<{ clave: string; color?: string; desdeBusqueda: boolean } | null>(null);
  // «Pedir y apartar para este cliente» (ADR-0328 act. 17): la prenda, su color y las tallas que se pueden pedir.
  const [pedirApartar, setPedirApartar] = useState<{ referencia: string; color: string | null; candidatos: CandidatoPedir[] } | null>(null);
  const [carrito, setCarrito] = useState<ItemCarrito[]>(() => proforma?.lineas ?? repeticion?.lineas ?? []);
  // La proforma en cobro (ADR-0167): se suelta al cobrar o con «Soltar». Una vencida pide confirmar el precio.
  const [proformaActiva, setProformaActiva] = useState<ProformaEnCobro | null>(proforma);
  const [confirmoVencida, setConfirmoVencida] = useState(false);
  // El ticket tiene dos momentos: «armar» (solo líneas y total) y «cobrar» (pago y
  // comprobante). Vive acá y no en el ticket porque `cobrar()` lo devuelve a «armar».
  const [momento, setMomento] = useState<MomentoTicket>("armar");
  // Apilado (celular y tablet, bajo `lg`) el ticket ya no va debajo de todo el catálogo: vive en una hoja que sube
  // desde la barra fija de cobro (spike 2026-09-26, variante A; así lo hacen Shopify POS, Square y Odoo en pantalla
  // chica). Antes, para ver el total o cobrar había que bajar todas las tarjetas. En escritorio sigue en su columna.
  const apilado = useConsultaMedia("(max-width: 1023.98px)");
  const [hojaTicket, setHojaTicket] = useState(false);
  // El mostrador del celular (ADR-0773): bajo 640 px el ticket es la pantalla y el catálogo vive en una hoja. El servidor no sabe el ancho:
  // manda las dos caras y el CSS muestra la que toca; al despertar la pantalla queda una sola.
  const enCelular = useEnCelular();
  const despierta = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  const [hojaCelular, setHojaCelular] = useState<"buscar" | "catalogo" | "atiende" | "mandar" | null>(null);
  const [hojaClienteCelular, setHojaClienteCelular] = useState(false);
  const boletasEnCola = useSyncExternalStore(suscribirALaCola, boletasEsperandoALaCaja, () => 0);
  // La clienta del ticket (spike 2026-09-26): elegida, llena el documento y el nombre del comprobante.
  const [clienta, setClienta] = useState<Clienta | null>(null);
  // El WhatsApp al que se le manda la boleta de ESTA venta (solo dígitos). Se llena solo con el celular de su ficha y se puede
  // escribir o corregir en el paso Comprobante: es del comprobante, no de la ficha (no toca el celular del club).
  const [celularBoleta, setCelularBoleta] = useState("");
  // El DNI cuya ficha se quitó de ESTE ticket (ADR-0718): viaja con él a la espera y a la foto en curso.
  const [dniSinFicha, setDniSinFicha] = useState<string | null>(null);
  // Su hoja (buscar o registrar) está abierta: cuenta como modal para el escáner y los atajos F1–F5 (ver `hayModal`).
  const [hojaClientaAbierta, setHojaClientaAbierta] = useState(false);
  // Si es socia del club (ADR-0288, tanda 1b) y el «Ahora no» de esta venta. Vive aquí y no en la fila: la fila se desmonta
  // al pasar a cobrar, y el ticket impreso necesita saberlo para su QR.
  const clubDeLaClienta = useClubDeLaClienta(clienta?.id ?? null, puedeBuscarClienta);
  // Los puntos de la clienta y el cupón puesto en esta compra (programa de puntos): vive aquí por lo mismo que el club de arriba.
  const cuponClub = useCuponDelClub(clienta?.id ?? null, puedeBuscarClienta);
  const [hojaPuntos, setHojaPuntos] = useState(false);
  const [hojaCodigo, setHojaCodigo] = useState(false);
  // Dónde se dibuja el ticket de la caja entre las pestañas (`lib/tickets-abiertos-reglas.ts`); `null` = al final, donde nace uno nuevo.
  const [posActivo, setPosActivo] = useState<number | null>(null);
  // El ticket que espera y se va a descartar, con lo que dice la hoja de confirmación (se guarda aparte: al descartarlo sale de
  // la espera y la hoja no puede leerlo de ahí mientras se cierra).
  const [porDescartar, setPorDescartar] = useState<{ id: string; nombre: string; prendas: number; total: number } | null>(null);
  // «Mandar a la caja» (ADR-0701). El id se elige una vez por ticket: si la red corta la respuesta y se vuelve a tocar, la base reconoce el
  // mismo ticket y no lo duplica. Cambiar el ticket después de un intento fallido pide un id nuevo (es otro ticket).
  const [mandandoACaja, setMandandoACaja] = useState(false);
  const idParaCaja = useRef<string | null>(null);
  useEffect(() => {
    idParaCaja.current = null;
  }, [carrito]);
  // Lo que el piso mandó a la caja (ADR-0701): la lista se pregunta cada 5 s con la caja abierta. «Abrir» lo pasa a este equipo.
  const piso = useTicketsDelPiso(ubicacionId, ticketsCompartidos && !bloqueado);
  const [abriendoDelPiso, setAbriendoDelPiso] = useState<string | null>(null);
  // El candado de «Abrir» (/chaos g4): el estado de arriba llega un render tarde, y un doble o triple toque alcanzaba a mandar tres
  // pedidos; el segundo volvía con «ya lo abrió» a la misma persona. La ref se lee al instante.
  const abriendoAhora = useRef<string | null>(null);
  // La apertura de cada ticket que se está abriendo (/chaos g2): se repite la misma hasta que la base responda algo definitivo.
  const aperturas = useRef(new Map<string, string>());
  // Los que se tocaron «Abrir» y la red no confirmó: la base pudo haberlos abierto (ya no «esperan»), así que la lista no los trae. Se
  // siguen mostrando aquí hasta que un nuevo «Abrir» con la misma apertura los traiga, o la base diga algo definitivo.
  const [porConfirmar, setPorConfirmar] = useState<TicketCompartido[]>([]);
  const ticketsDelPiso = useMemo(
    () => [...porConfirmar, ...piso.tickets.filter((t) => !porConfirmar.some((p) => p.id === t.id))],
    [porConfirmar, piso.tickets],
  );
  const olvidarApertura = (id: string) => {
    aperturas.current.delete(id);
    setPorConfirmar((ps) => (ps.some((p) => p.id === id) ? ps.filter((p) => p.id !== id) : ps));
  };
  const [hojaDelPiso, setHojaDelPiso] = useState(false);
  const [descartarDelPiso, setDescartarDelPiso] = useState<TicketCompartido | null>(null);
  // De qué ticket del piso viene el ticket de la caja (o `null`): al cobrarlo se anota la venta en la base (actividad 5).
  const [delPisoId, setDelPisoId] = useState<string | null>(null);
  // Se quiere cerrar la caja con tickets que tienen prendas: antes de abrir el cierre se dice cuáles se pierden.
  const [cierreConTickets, setCierreConTickets] = useState(false);
  // Pago mixto (decidido con Felipe el 2026-09-14): una fila por medio, sin preselección
  // — un «efectivo» que nadie eligió es un dato fantasma en el cuadre de caja. `cobrar()`
  // no sale hasta que las filas cubran el total al centavo: lo frena `motivoBloqueo`.
  const [pagos, setPagos] = useState<PagoAplicado[]>([]);
  const [descuento, setDescuento] = useState<DescuentoForm>(DESCUENTO_VACIO);
  // Nota del ticket («lo recoge el sábado»): parte del ticket, no del cobro — el ticket
  // en espera (paso siguiente) la guarda y la recupera con las líneas. No va al comprobante.
  const [nota, setNota] = useState("");
  // Cómo se llama el ticket que está en la caja («Probador 2», «María»): se llena al RETOMAR uno con nombre y vuelve
  // con él si se lo deja en espera otra vez. Sin esto, el ticket retomado perdía su nombre y la tira lo mostraba como
  // «Ticket N» (bug 2026-10-12): la cajera ya no sabía de qué clienta era cada uno.
  const [nombreTicket, setNombreTicket] = useState("");
  // El RESPONSABLE de la venta (ADR-0161; reemplaza la fila «Atendió» del ADR-0163): solo quienes están presentes
  // ahora en la tienda, vacío en cada venta, y sin nadie presente no se cobra. Viaja como `p_asesora_id` y como
  // encabezado `x-responsable` (`firmar`), y es el nombre que sale en el papel del ticket. En el Punto de venta NO se
  // propone a quien inició sesión (Felipe, 2026-09-22): quien atiende a la clienta se elige siempre a mano.
  const responsable = useResponsable({ ubicacionId, etiqueta: ubicacionEtiqueta }, { modo: "atencion" });
  // Tickets en espera de ESTA sede. Arranca vacío a propósito y se carga después de
  // montar (efecto más abajo): el servidor no tiene localStorage, y leerlo durante el
  // render dejaría el HTML del servidor distinto del primero del navegador (hidratación).
  const [enEspera, setEnEspera] = useState<TicketEnEspera[]>([]);
  const claveEspera = claveLocal(ubicacionId, "en-espera");
  // Cómo se llama el ticket de la caja en las pestañas: el que le puso la cajera o el siguiente «Cliente N» libre.
  const nombreActivo = nombreDelTicketActivo(nombreTicket, enEspera);
  const pestanas = pestanasDeTickets(enEspera, posActivo, { nombre: nombreTicket, carrito });
  // Cola de ventas offline (BACKLOG "resiliencia sin internet", ADR-0036 adaptado): a
  // diferencia de `enEspera`, sobrevive el cierre de caja a propósito — una venta ya
  // cobrada en el mostrador no puede perderse solo porque alguien cerró caja antes de
  // que subiera (ADR-0036, addendum "por sede").
  const [cola, setCola] = useState<VentaEncolada[]>([]);
  const claveCola = claveLocal(ubicacionId, "cola");
  // El cobro en curso (/chaos 2026-10-13, NAV-03): se anota antes de mandarlo y se borra al saber qué pasó. Si la página se recarga o
  // se cierra mientras se cobra, al volver Vender le pregunta a la base por ese envío y dice si la venta quedó.
  const claveCobro = claveLocal(ubicacionId, "cobro-en-curso");
  // La foto del ticket que se está armando, en ESTA pestaña (ADR-0674, `lib/ticket-en-curso.ts`): si Android descarta la pestaña, al
  // volver entra a «En espera». Bloqueada desde que sale un cobro hasta que se resuelve: un ticket ya cobrado no puede volver.
  const claveFoto = claveLocal(ubicacionId, "en-curso");
  const [fotoBloqueada, setFotoBloqueada] = useState(false);
  const fotoLeida = useRef(false);
  // Un cobro que quedó en el aire en una visita anterior: al montar (y al volver la conexión) se le pregunta a la base y se dice si
  // la venta quedó (`useEnviosEnCurso`). El cobro en duda de ESTA pestaña lo resuelve su propia hoja (`CobroEnDuda`).
  useEnviosEnCurso({
    clave: claveCobro,
    operacion: "registrar_venta",
    guardados: cobrosGuardados,
    tokenPropio: () => envio.instantanea()?.marca.token,
    avisoDe: avisoDeResolucion,
    alHecho: () => router.refresh(),
  });
  // El ticket de esta sede, al día, para `TicketPorSede`: si la sede cambia con Vender abierta, este componente se monta de
  // nuevo (su key lleva la sede) y lo que estaba armado queda en la espera de ESTA sede (Felipe, 2026-10-11).
  const reportarTicket = useReportarTicket();
  useEffect(() => {
    reportarTicket?.(ubicacionId, {
      etiqueta: ubicacionEtiqueta,
      ticket: { carrito, nota, clienta, conProforma: proformaActiva !== null },
    });
  }, [reportarTicket, ubicacionId, ubicacionEtiqueta, carrito, nota, clienta, proformaActiva]);
  // Una proforma a nombre de una empresa (RUC) se cobra con factura; lo demás, boleta.
  // Ningún comprobante marcado al empezar (hoja de cobro, Felipe 2026-10-02): se elige siempre, y sin elegir no se cobra
  // (`motivoBloqueoCobro`). Una proforma con RUC ya trae la respuesta: la factura de esa empresa.
  const [tipoComprobante, setTipoComprobante] = useState<Extract<TipoComprobante, "boleta" | "factura" | "nota_venta"> | null>(
    proforma?.clienteDoc?.length === 11 ? "factura" : null,
  );
  // Los medios de la hoja de cobro, en el orden de los atajos F1–F6: con QR solo si la base ya lo acepta.
  const mediosCobro: readonly MetodoPagoVenta[] = qrDisponible ? METODOS_PAGO_VENTA : METODOS_PAGO;
  const [clienteNumDoc, setClienteNumDoc] = useState(proforma?.clienteDoc ?? "");
  // DNI, carné de extranjería o pasaporte, en una boleta o nota de venta (ADR-0288 D-3). La factura siempre es RUC.
  const [clienteDocIdentidad, setClienteDocIdentidad] = useState<TipoDocumentoClienta>("dni");
  const [clienteNombre, setClienteNombre] = useState(proforma?.cliente ?? "");
  const [aviso, setAviso] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Mientras se cobra o el cobro está en duda, cerrar o recargar la pestaña pregunta antes (el cobro anotado igual se resuelve
  // al volver, pero la vendedora no se entera en el mostrador). Y si vuelve la conexión con un cobro en duda, se pregunta solo.
  useEffect(() => {
    if (!loading && !envio.incierto) return;
    const antesDeSalir = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = "";
    };
    window.addEventListener("beforeunload", antesDeSalir);
    return () => window.removeEventListener("beforeunload", antesDeSalir);
  }, [loading, envio.incierto]);
  useEffect(() => {
    if (!envio.incierto) return;
    const alVolver = () => void revisarCobro();
    window.addEventListener("online", alVolver);
    return () => window.removeEventListener("online", alVolver);
  });
  const [ok, setOk] = useState<VentaOk | null>(null);
  // La boleta que sale sola al cobrar, sin hoja (`lib/imprimir-al-cobrar.ts`): la venta, y cuál impresión es (una nueva al reimprimir).
  const [impresion, setImpresion] = useState<{ venta: VentaOk & { recibo: ReciboVenta }; vez: number } | null>(null);
  // El aviso al cobrar, que reemplaza a «Venta registrada» (maqueta impresion-vender-2026-11, Felipe 2026-11-25): impresa aquí o en la caja.
  const [avisoCobro, setAvisoCobro] = useState<{
    venta: VentaOk & { recibo: ReciboVenta };
    donde: "aqui" | "caja";
    fase: "imprimiendo" | "impresa" | "fallo";
  } | null>(null);
  // Lo que se ve AHORA del aviso al cobrar, para la impresión que termina tarde: saber si la cajera ya lo cerró con «Nueva venta».
  const avisoCobroAhora = useRef(avisoCobro);
  avisoCobroAhora.current = avisoCobro;
  const [manualAbierto, setManualAbierto] = useState(false);
  // «Agregar bolsa»: la hoja de las bolsas de la tienda (Bolsas de despacho, 2026-10-10).
  const [bolsasAbiertas, setBolsasAbiertas] = useState(false);
  // Teléfono (2026-09-25): no hay lector, así que el campo de escaneo se vuelve un botón que abre la cámara
  // (`EscanerCamara`). La lupa de al lado cambia a buscar por nombre, y la cámara vuelve a estar a un toque.
  const esTelefono = useConsultaMedia(MQ_TELEFONO);
  // En el teléfono, el lector QR se baja ya (con red) para que Vender abierta sin internet también pueda escanear (ADR-0210).
  useEffect(() => {
    if (esTelefono) precargarLectorQR();
  }, [esTelefono]);
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  // ADR-0321: las prendas cuya bajada al piso se va a registrar desde la caja y esperan que se elija quién atiende (la
  // bajada va firmada). Con el responsable ya elegido no se usa: la bajada sale directo.
  const [bajadaPorConfirmar, setBajadaPorConfirmar] = useState<string[] | null>(null);
  const [buscarPorTexto, setBuscarPorTexto] = useState(false);
  const [modalCaja, setModalCaja] = useState<"abrir" | "cerrar" | null>(null);

  // El overlay de la cola offline: lo que ya se vendió sin conexión pero no subió
  // todavía se descuenta EN PANTALLA de `stockAqui`, o una segunda venta sin red vería
  // unidades que ya no existen (ADR-0036). Se aplica ACÁ, antes de derivar catálogo,
  // búsqueda y grilla, así toda la pantalla ve el mismo stock — no solo `cobrar()`.
  //
  // Debajo del overlay, el stock que esta pantalla corrigió tras vender (ADR-0192): antes cada venta recargaba la
  // pantalla entera (`router.refresh()`, ~10 lecturas y ~1 MB); ahora se descuenta lo vendido y se releen SOLO esas
  // prendas (`trasVender`). Si el servidor manda un catálogo nuevo (abrir/cerrar caja, cambiar de sede), manda él.
  const [ajustesStock, setAjustesStock] = useState<Map<string, number>>(() => new Map());
  // El almacén de esta sede, releído de la base con las MISMAS lecturas (sondeo y relectura tras vender). Aparte de
  // `ajustesStock` a propósito: una venta descuenta el piso y nunca el almacén, así que `descontarVendido` no lo toca.
  // Sin releerlo, la caja diría «está en el almacén» de algo que ya se trasladó, o «agotada» de lo que acaba de llegar.
  const [ajustesAlmacen, setAjustesAlmacen] = useState<Map<string, number | null>>(() => new Map());
  // Lo apartado en el piso, releído con las MISMAS lecturas: aparte del stock porque una venta nunca lo toca. Sin
  // releerlo, una prenda que otra caja aparta después de cargar esta pantalla diría «agotada» y no «apartada para un cliente».
  const [ajustesApartado, setAjustesApartado] = useState<Map<string, number>>(() => new Map());
  // El precio de etiqueta y la campaña de hoy, releídos de la base mientras la caja está abierta (`usePreciosEnVivo`,
  // Felipe 2026-10-08). `null` = todavía nada releído: manda lo que trajo el servidor.
  const [preciosAlDia, setPreciosAlDia] = useState<PreciosReleidos | null>(null);
  const [variantesPrevias, setVariantesPrevias] = useState(variantes);
  if (variantes !== variantesPrevias) {
    setVariantesPrevias(variantes);
    setAjustesStock(new Map());
    setAjustesAlmacen(new Map());
    setAjustesApartado(new Map());
    setPreciosAlDia(null);
  }
  // Sube tras cada venta: «Ventas de hoy» se relee sola (`useVentasDeHoy`).
  const [versionVentas, setVersionVentas] = useState(0);
  const ventasDeHoy = useVentasDeHoy(ubicacionId, ventasHoy.inicial, ventasHoy.fallo, versionVentas);
  // A5 (auditoría 2026-10-14): cuántas sin registrar vendió esta tienda hoy y cuántas siguen por regularizar; se relee tras cada venta.
  const sinRegistrarDeHoy = useSinRegistrarDeHoy(ubicacionId, versionVentas);
  const variantesAjustadas = useMemo(
    () =>
      conStockAjustado(
        conApartadoAjustado(conAlmacenAjustado(conPreciosAlDia(variantes, preciosAlDia), ajustesAlmacen), ajustesApartado),
        ajustesStock,
      ),
    [variantes, preciosAlDia, ajustesAlmacen, ajustesApartado, ajustesStock],
  );
  const variantesConOverlay = useMemo(() => conStockComprometidoDescontado(variantesAjustadas, cola), [variantesAjustadas, cola]);
  const variantesVisibles = useMemo(() => variantesConOverlay.filter((v) => v.varianteId !== ID_CARGO_ESPECIAL), [variantesConOverlay]);
  // Las bolsas de esta tienda (una familia fuera de los motores), de la más barata a la más cara. Sin ninguna, la fila no se dibuja.
  const bolsas = useMemo(() => bolsasDeLaCaja(variantesVisibles), [variantesVisibles]);
  // El ticket topa con el piso de AHORA (`conPisoAlDia`): cada línea guarda el piso de cuando se agregó, y sin esto
  // seguía topada ahí aunque ya hubieran bajado más del almacén — el + apagado y el aviso pidiendo bajar lo que ya se
  // bajó. Lo usan el ticket (el +, el máximo) y `cambiarCantidad`; el mismo piso con el que `agregar()` decide el tope.
  const carritoConPiso = useMemo(() => conPisoAlDia(carrito, variantesVisibles), [carrito, variantesVisibles]);
  // Lo que muestra la hoja de la bajada (`RegistrarBajadaModal`): cada prenda con su foto y lo que hay en el piso y en el almacén
  // AHORA (el stock en vivo), así la hoja dice por qué no entró sola. Una prenda que ya no está en el catálogo de la caja no se lista.
  const prendasDeLaBajada = useMemo<PrendaDeLaBajada[]>(
    () =>
      (bajadaPorConfirmar ?? []).flatMap((id) => {
        const v = variantesConOverlay.find((x) => x.varianteId === id);
        if (!v) return [];
        return [
          {
            varianteId: id,
            referencia: v.referencia,
            detalle: [v.color, v.talla].filter(Boolean).join(" · "),
            fotoUrl: v.fotoUrl,
            colorHex: v.colorHex ?? null,
            categoria: { prefijo: v.categoriaPrefijo, familia: v.categoriaFamilia, categoria: v.categoria },
            piso: v.stockAqui,
            almacen: v.almacenAqui ?? 0,
            enTicket: carrito.find((it) => it.claveLinea === id)?.cantidad ?? 0,
          },
        ];
      }),
    [bajadaPorConfirmar, variantesConOverlay, carrito],
  );
  const insigniaPorVariante = useMemo(() => new Map(variantes.map((v) => [v.varianteId, v.empresa])), [variantes]);
  // Color y talla de cada variante, solo para DIBUJAR la fila de cada prenda del ticket (`LineaDelTicket`): la línea del
  // carrito no los guarda. Sale de `variantes` (lo que llegó del servidor), no del stock en vivo: no cambia con él.
  const detallesDelTicket = useMemo(
    () =>
      new Map(
        variantes.map((v) => [
          v.varianteId,
          { color: v.color, talla: v.talla, miniatura: { fotoUrl: v.fotoUrl, colorHex: v.colorHex ?? null, categoria: categoriaDe(v) } },
        ]),
      ),
    [variantes],
  );
  // Las prendas de este ticket que también están en otro abierto cuando no alcanza para todos (Felipe, 2026-10-25): solo avisa, no reserva.
  const prendasEnOtrosTickets = useMemo(
    () =>
      new Map(
        carritoConPiso.flatMap((it) => {
          const nombres = ticketsQueDisputanLaPrenda(it.varianteId, it.cantidad, it.stockAqui, enEspera);
          return nombres.length > 0 ? [[it.claveLinea, nombres] as const] : [];
        }),
      ),
    [carritoConPiso, enEspera],
  );

  const categorias = useMemo(() => {
    const vistas = new Set<string>();
    for (const v of variantesVisibles) if (v.categoria) vistas.add(v.categoria);
    return ["Todo", ...Array.from(vistas).sort((a, b) => a.localeCompare(b, "es"))];
  }, [variantesVisibles]);

  // La grilla es el plan B (cuando la etiqueta no lee): filtra por categoría y agrupa
  // una tarjeta por PRENDA, ordenadas por nombre, con sus colores y tallas adentro (ADR-0323,
  // `lib/catalogo-grupos.ts`). «Solo con stock» esconde los colores sin piso y la prenda que se
  // queda sin ninguno — una talla agotada de un color con stock sigue a la vista, tachada.
  const catalogo = useMemo(
    () => (categoria === "Todo" ? variantesVisibles : variantesVisibles.filter((v) => v.categoria === categoria)),
    [variantesVisibles, categoria]
  );
  const { grillaNormal, ocultasSinStock, ocultasEnAlmacen } = useMemo(() => {
    // De los colores escondidos, los que tienen prendas en el almacén de esta sede no están agotados (D-40): el contador lo dice.
    const { prendas: visibles, ocultos, ocultosEnAlmacen } = filtrarConStock(agruparPorPrenda(catalogo), soloConStock);
    return { grillaNormal: visibles, ocultasSinStock: ocultos, ocultasEnAlmacen: ocultosEnAlmacen };
  }, [catalogo, soloConStock]);
  // Escribir en el buscador filtra estas mismas tarjetas (ADR-0744). La búsqueda NO respeta «Solo con stock»: una prenda
  // sin stock debe salir diciendo que no hay (y dónde sí), no «no encontramos». `useDeferredValue`: la grilla se repinta
  // detrás de lo tipeado, así el campo nunca se atrasa (la pistola escribe un código entero en un parpadeo).
  const term = q.trim();
  const termGrilla = useDeferredValue(term);
  const buscando = termGrilla !== "";
  if (!term && categoriaBuscando !== "Todo") setCategoriaBuscando("Todo");
  const busqueda = useMemo(
    () => (termGrilla ? prendasDeLaBusqueda(buscarVendiblePrimero(termGrilla, variantesVisibles), variantesVisibles) : null),
    [variantesVisibles, termGrilla]
  );
  // `prendasGrilla` y no `prendas`: ese nombre ya es la cantidad de unidades del ticket.
  const prendasGrilla = useMemo(() => {
    if (!busqueda) return grillaNormal;
    return categoriaBuscando === "Todo" ? busqueda.prendas : busqueda.prendas.filter((p) => p.categoria === categoriaBuscando);
  }, [busqueda, grillaNormal, categoriaBuscando]);
  // Lo abierto desde una búsqueda sigue abierto con TODOS sus colores aunque al agregar se borre lo escrito (si no, la
  // hoja se cerraría sola cuando «Solo con stock» o la categoría puesta no la muestran).
  const prendaElegida = tarjetaElegida
    ? tarjetaElegida.desdeBusqueda
      ? agruparPorPrenda(variantesVisibles.filter((v) => v.referencia === tarjetaElegida.clave))[0]
      : prendasGrilla.find((p) => p.clave === tarjetaElegida.clave)
    : undefined;
  // Tarjeta que se tiñe de rojo un momento cuando se pide más de lo que hay. `pulso` sube en
  // cada intento para que el resaltado vuelva a sonar aunque sea la misma tarjeta. Si la
  // prenda no está en la grilla (otra categoría), el aviso de arriba igual sale.
  const [topeTarjeta, setTopeTarjeta] = useState<{ clave: string; pulso: number } | null>(null);
  function resaltarTope(varianteId: string) {
    const p = prendasGrilla.find((x) => x.colores.some((c) => c.tallas.some((t) => t.variante.varianteId === varianteId)));
    if (p) setTopeTarjeta((t) => ({ clave: p.clave, pulso: (t?.pulso ?? 0) + 1 }));
  }

  // Los modales de caja se montan con la misma condición que los pinta el JSX de abajo —
  // no basta `modalCaja !== null`: «Abrir caja» se desmonta porque `bloqueado` pasa a
  // false (la caja ya abrió), no por su onClose, y `modalCaja` se queda en "abrir".
  const modalAbrirVisible = modalCaja === "abrir" && bloqueado;
  const modalCerrarVisible = modalCaja === "cerrar" && cajaId !== null;
  // Los dos efectos de foco de abajo se apagan con un modal abierto: el modal es dueño
  // del foco mientras vive, y al cerrarse lo devuelve él mismo (`alCerrarEnfocar`). La hoja de la clienta también: con
  // su combo «Tipo de documento» enfocado, una tecla suelta se iba al escáner de atrás, y F1–F5 pasaban el ticket a cobrar.
  const hayOtroModal =
    manualAbierto || bolsasAbiertas || camaraAbierta || modalAbrirVisible || modalCerrarVisible || ok !== null || hojaTicket || hojaDelPiso || descartarDelPiso !== null || porDescartar !== null || cierreConTickets || hojaClientaAbierta || hojaPuntos || hojaCodigo || bajadaPorConfirmar !== null || envio.incierto;
  const hayModal = hayOtroModal || hojaCelular !== null;

  // El escáner es la ruta principal de la caja, así que el foco vuelve a él solo.
  // `autoFocus` del campo solo actúa al montar — y si la pantalla cargó con la caja
  // cerrada, el campo se montó `disabled`. Al abrir caja, `router.refresh()` trae el
  // `cajaId`, el campo se habilita y esto lo enfoca. Sin mover la lista (`preventScroll`): corre al terminar de cargar, y si
  // subía el catálogo mientras alguien tocaba una talla de más abajo, ese primer toque caía en otra prenda y se perdía.
  useEffect(() => {
    if (!bloqueado && !hayModal) buscador.current?.focus({ preventScroll: true });
  }, [bloqueado, hayModal]);

  // Las campañas de hoy no cargaron: se avisa AL ABRIR, no al rechazar un cobro con la
  // clienta delante (Werner: la dependencia ya está caída, dilo antes).
  useEffect(() => {
    if (campanasNoCargaron) {
      avisar.aviso("No se pudieron cargar las campañas de hoy. Recarga Vender antes de cobrar: una prenda en campaña se rechazaría.");
    }
  }, [campanasNoCargaron]);

  // La pistola (`usePistola`, la misma pieza en Apartados, Cambios, Devoluciones y Existencias):
  //  · Bloque E: si el foco quedó en un botón (un chip, «Quitar», «Cobrar»), el código se perdería y el Enter final activaría
  //    ese botón. La primera tecla suelta lleva el foco al escáner — nunca con un modal abierto ni con la caja cerrada.
  //  · Lo que entró a ritmo de pistola es un CÓDIGO: exacto o nada. Sin esto, un código que no es de ninguna prenda pero se
  //    parece a otra se resolvía con la fila resaltada y entraba la prenda equivocada; y lo escrito antes se pegaba delante.
  //  · Una pistola que no remata con Enter también lee (2026-09-29, «al escanear tengo que dar Enter»).
  // Cada lectura cierra el campo, la haya encontrado o no: una que fallaba se quedaba escrita y la pistola escribía la
  // siguiente ENCIMA. Entra al ticket solo si hay en el piso: `agregar` lo decide (`motivoNoCobrable`) y, si no, avisa por qué.
  usePistola(buscador, {
    // Las hojas «Buscar» y «Catálogo» del celular tienen el mismo campo: ahí la pistola también lee.
    activa: !bloqueado && !hayOtroModal && hojaCelular !== "atiende" && hojaCelular !== "mandar",
    // En el mostrador del celular no hay campo a la vista: la lectura se toma directo (una pistola bluetooth sigue sirviendo).
    fuera: enCelular && hojaCelular !== "buscar" ? "leer" : "atraer",
    alLeer: ({ codigo }) => {
      setQ("");
      const v = resolverCodigoV2(codigo, variantesVisibles);
      if (!v) {
        setAviso(`No encontramos «${codigo}» en ${ubicacionEtiqueta}.`);
        return;
      }
      agregar(v, { confirmar: true });
    },
  });

  useEffect(() => {
    // Hidratar desde localStorage al montar es el patrón correcto en Next (no existe en
    // el servidor y leerlo durante el render desincroniza la hidratación); la regla lo
    // marca igual. Misma decisión que el BACKLOG registró el 2026-09-10 para la cola.
    // Mira la caja: si se cerró desde /caja y hoy se abre Vender con la caja aún cerrada,
    // el efecto de abajo borra la llave pero este ya había cargado los tickets de ayer.
    // La clienta de cada uno se lee con tolerancia: los guardados antes de ADR-0288 la traen con `dni`.
    const guardados = esperaAlCargar(bloqueado, leer<TicketEnEspera[]>(claveEspera, []));
    // El ticket que se estaba armando cuando la pestaña se cerró (ADR-0674) entra a «En espera»: se retoma con un toque y pasa por
    // `retomar()`, que pone los precios al día. Se lee y se borra aquí, antes de que el efecto de abajo guarde el ticket vacío.
    // UNA vez por montaje: este efecto vuelve a correr si la caja se abre o se cierra, y para entonces la foto ya es la del ticket que
    // se está armando ahora (recuperarla lo duplicaría en la espera).
    let espera = guardados;
    if (!fotoLeida.current) {
      fotoLeida.current = true;
      const r = recuperarEnLaEspera(guardados, leer(claveFoto, null, "pestana"), bloqueado, crypto.randomUUID());
      borrar(claveFoto, "pestana");
      if (r.recuperado) {
        espera = r.espera;
        guardar(claveEspera, espera);
        avisar.aviso("Recuperamos el ticket que estabas armando", { detalle: `Está en espera como «${r.recuperado.nombre}»: tócalo para seguir.` });
      }
    }
    setEnEspera(espera.map((t) => ({ ...t, clienta: clientaDeTicketGuardado(t.clienta) })));
  }, [bloqueado, claveEspera, claveFoto]);

  // La foto del ticket que se está armando (ADR-0674): con cada cambio, en esta pestaña. Sin prendas o con un cobro en el aire, se borra.
  useEffect(() => {
    if (queHacerConLaFoto(carrito.length, fotoBloqueada) === "borrar") {
      borrar(claveFoto, "pestana");
      // Ticket vacío: el cobro que bloqueaba ya terminó (vendido, encolado o soltado); el siguiente ticket vuelve a guardarse.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (carrito.length === 0 && fotoBloqueada) setFotoBloqueada(false);
      return;
    }
    const cobro: CobroDelTicket = {
      responsableId: responsable.elegidoId,
      comprobante: tipoComprobante,
      docTipo: clienteDocIdentidad,
      docNumero: clienteNumDoc,
      clienteNombre,
      celularBoleta,
      pagos,
      cupon: cuponClub.cupon,
      ...(dniSinFicha ? { dniSinFicha } : {}),
    };
    guardar(claveFoto, ticketParaEspera({ carrito, nota, nombre: nombreActivo, clienta, cobro }, "en-curso", new Date().toISOString()), "pestana");
  }, [carrito, fotoBloqueada, claveFoto, nota, nombreActivo, clienta, responsable.elegidoId, tipoComprobante, clienteDocIdentidad, clienteNumDoc, clienteNombre, celularBoleta, pagos, cuponClub.cupon, dniSinFicha]);

  useEffect(() => {
    // Misma razón que arriba: no existe `localStorage` en el servidor. A diferencia de
    // `enEspera`, la cola NO se filtra por `bloqueado` — sobrevive el cierre de caja
    // a propósito (ver el estado `cola`, arriba).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCola(leer<VentaEncolada[]>(claveCola, []));
  }, [claveCola]);

  // La subida de la cola corre en un efecto que no se vuelve a crear en cada render: lee la versión al día por ref.
  const trasVenderRef = useRef(trasVender);
  useEffect(() => {
    trasVenderRef.current = trasVender;
  });

  // Trío de sincronización de la cola offline (ADR-0036 + addendum "por sede"): corre
  // siempre que la pantalla esté montada, tenga o no la sede una caja abierta ahora
  // mismo — al montar, al volver la red (evento `online`) y con un latido de 30 s por si
  // el navegador nunca dispara ese evento. No depende del estado `cola` que pinta la
  // pantalla: lee y escribe `localStorage` directo en cada intento, y reconcilia por
  // `token` contra una lectura FRESCA al final — así una venta que `cobrar()` encola a
  // mitad de una subida no se pierde si el intento anterior termina y sobreescribe con
  // una foto vieja. Una venta ya rechazada (`rechazo !== null`) no se reintenta sola
  // (addendum "Descartar": repetiría el mismo rechazo cada 30 s sin decir nada útil).
  useEffect(() => {
    let cancelado = false;
    const supabase = createClient();

    async function pasada() {
      const inicio = leer<VentaEncolada[]>(claveCola, []);
      const aReintentar = inicio.filter((v) => v.rechazo === null);
      if (aReintentar.length === 0) return;

      const resueltos = new Map<string, VentaEncolada | null>();
      const subidas: { varianteId: string; cantidad: number }[] = [];
      for (const venta of aReintentar) {
        // Sube con el responsable que se eligió al cobrar y la HORA DE LA VENTA (`x-momento`), no la de ahora (ADR-0162),
        // y después la manda sola a SUNAT (D-60), igual que un cobro en línea.
        const { data: ventaSubida, error, status } = await conDuenoPorLineas(firmar(supabase.rpc("registrar_venta", venta.params), firmaDeVentaEncolada(venta)), duenoDeLasLineas(venta.params.p_items));
        if (!error) {
          resueltos.set(venta.token, null);
          subidas.push(...venta.items);
          if (ventaSubida) enviarVentaASunat(ventaSubida);
          continue;
        }
        // Solo es rechazo si la base RESPONDIÓ con un veredicto (código de Postgres) que no es «intenta de nuevo». Un corte
        // de red, un 502/504 del camino, un deadlock o un 5xx dejan la venta en la cola tal cual: pudo haberse guardado, y
        // marcarla «rechazada» invita a cobrarla otra vez a mano (dos ventas, dos comprobantes, el stock baja dos veces).
        const siguiente = ventaTrasFallo(venta, clasificarFalloDeSubida(error, status), traducirError(error, "subir la venta guardada sin conexión"));
        if (siguiente) resueltos.set(venta.token, siguiente);
      }
      if (cancelado || resueltos.size === 0) return;

      const actual = leer<VentaEncolada[]>(claveCola, []);
      const final = actual.flatMap((v) => {
        if (!resueltos.has(v.token)) return [v];
        const actualizada = resueltos.get(v.token) ?? null;
        return actualizada ? [actualizada] : [];
      });
      guardar(claveCola, final);
      if (!cancelado) {
        // La venta sale de la cola (el overlay deja de descontarla) y entra al stock de la pantalla: mismo
        // camino que un cobro en línea, sin recargar la caja entera (ADR-0192).
        setCola(final);
        if (subidas.length > 0) trasVenderRef.current(subidas);
      }
    }

    // Mutex: si ya hay una pasada en curso, este disparo espera esa MISMA promesa en vez
    // de lanzar una paralela (ver el comentario de `subidaEnCursoRef`, arriba).
    function intentarSubir(): Promise<void> {
      if (!subidaEnCursoRef.current) {
        // Entre pestañas del mismo navegador sube UNA (`navigator.locks`): la otra se entera por el evento `storage`.
        subidaEnCursoRef.current = conCandadoDeSubida(claveCola, pasada).then(() => undefined).finally(() => {
          subidaEnCursoRef.current = null;
        });
      }
      return subidaEnCursoRef.current;
    }

    intentarSubir();
    window.addEventListener("online", intentarSubir);
    const latido = setInterval(intentarSubir, 30_000);
    return () => {
      cancelado = true;
      window.removeEventListener("online", intentarSubir);
      clearInterval(latido);
    };
  }, [claveCola]);

  // Otra pestaña del mismo navegador cambió la cola (encoló una venta, o subió las que esperaban): esta pantalla la relee.
  // Sin esto, con el candado de subida (`conCandadoDeSubida`) la pestaña que no sube se quedaría mostrando como «en cola»
  // —y descontando del stock— ventas que la otra ya registró. Lo que subió se descuenta igual que en una subida propia.
  const colaRef = useRef(cola);
  useEffect(() => {
    colaRef.current = cola;
  });
  useEffect(() => {
    const alCambiarOtraPestana = (e: StorageEvent) => {
      if (e.key !== claveCola) return;
      const nueva = leer<VentaEncolada[]>(claveCola, []);
      const subidas = ventasSubidasEntre(colaRef.current, nueva).flatMap((v) => v.items);
      setCola(nueva);
      if (subidas.length > 0) trasVenderRef.current(subidas);
    };
    window.addEventListener("storage", alCambiarOtraPestana);
    return () => window.removeEventListener("storage", alCambiarOtraPestana);
  }, [claveCola]);

  /** Relee de la base lo cobrable AQUÍ de unas prendas (lectura directa de `stock`, la misma de
   *  `getDisponibleEnSede` pero solo de esas filas; un GET no enciende el loader) y lo deja en pantalla.
   *  Sin `ids`, relee TODA la sede — la usa el sondeo de stock en vivo, de abajo. Devuelve lo releído (piso Y
   *  almacén: quien arma un aviso en el mismo instante no puede esperar a que el estado se pinte), o null si no se
   *  pudo: la pantalla se queda con lo que ya mostraba. */
  async function releerStock(ids?: string[]): Promise<StockReleido | null> {
    olvidarDelSondeo();
    const conocidos = variantes.filter((v) => v.varianteId !== ID_CARGO_ESPECIAL).map((v) => v.varianteId);
    const releido = await leerStockDeSede(ubicacionId, conocidos, ids);
    if (!releido) return null;
    setAjustesStock((prev) => new Map([...prev, ...releido.cobrable]));
    setAjustesAlmacen((prev) => new Map([...prev, ...releido.almacen]));
    setAjustesApartado((prev) => new Map([...prev, ...releido.apartado]));
    return releido;
  }

  /**
   * Stock en vivo (2026-09-25, reporte de Felipe): escaneando con la cámara del teléfono leyó una prenda
   * «agotada»; la repusieron en otra máquina con la cámara todavía abierta y no se sumó hasta reiniciar el
   * navegador — nada releía `stock` mientras la pantalla seguía montada. Afecta igual al lector físico: no es
   * un problema de la cámara, es que esta pantalla nunca se actualizaba sola. Mismo hook que Apartados y
   * Cambios (`lib/useStockEnVivo.ts`) — no sondea con la caja cerrada (bloqueado: no hay nada que cobrar igual).
   */
  const olvidarDelSondeo = useStockEnVivo(
    ubicacionId,
    useMemo(() => variantes.filter((v) => v.varianteId !== ID_CARGO_ESPECIAL).map((v) => v.varianteId), [variantes]),
    !bloqueado,
    (releido, almacen, apartado) => {
      setAjustesStock((prev) => new Map([...prev, ...releido]));
      setAjustesAlmacen((prev) => new Map([...prev, ...almacen]));
      setAjustesApartado((prev) => new Map([...prev, ...apartado]));
    },
  );
  // `olvidarDelSondeo`: lo que esta pantalla cambia por su cuenta (vender, bajar al piso) el sondeo no lo sabe; se le avisa para
  // que la próxima vuelta relea de verdad y no se calle porque «la base sigue igual que la última vez que avisé».

  /**
   * Precio y descuento en vivo (Felipe, 2026-10-08): cambió el precio de una prenda y le quitó una etiqueta de
   * descuento desde otra pestaña, y Vender siguió mostrando lo de antes hasta recargar. Ahora la grilla, el buscador y
   * el ticket ya armado toman el precio y la campaña de AHORA, y se le dice a la cajera qué cambió en su ticket — antes
   * se enteraba cuando la base rechazaba el cobro (`venta_precio_cambiado`, `venta_campana_no_vigente`).
   */
  usePreciosEnVivo(
    useMemo(() => variantes.filter((v) => v.varianteId !== ID_CARGO_ESPECIAL).map((v) => v.varianteId), [variantes]),
    !bloqueado,
    (releido) => {
      // Un 3x2 o un monto que se activó, cambió o se retiró mientras la caja estaba abierta: el ticket lo toma solo (ADR-0655).
      const firmaAntes = preciosAlDia?.ofertas?.firma ?? firmaDeOfertas(ofertasGrupo, filasMonto);
      if (releido.ofertas && releido.ofertas.firma !== firmaAntes && carrito.length > 0) {
        avisar.aviso("Cambiaron las ofertas de hoy", { detalle: "El ticket ya las tiene. Revisa el total antes de cobrar." });
      }
      setPreciosAlDia(releido);
      const { cambiaron, porRevisar } = ticketConPreciosAlDia(carrito, releido);
      setCarrito((actual) => ticketConPreciosAlDia(actual, releido).carrito);
      if (cambiaron.length > 0) {
        avisar.aviso(`Cambió el precio de ${cambiaron.join(", ")}`, { detalle: "El ticket ya tiene el precio y el descuento de ahora. Revisa el total antes de cobrar." });
      }
      if (porRevisar.length > 0) {
        avisar.aviso(`Cambió el precio de ${porRevisar.join(", ")}`, {
          detalle: "Tiene un descuento puesto a mano sobre el precio de antes: quítala del ticket y vuelve a agregarla.",
        });
      }
    },
    ubicacionId,
  );

  /** Tras una venta que la base aceptó (en línea o al subir la cola): descuenta lo vendido al instante, relee esas
   *  prendas y la lista de ventas de hoy. Reemplaza al `router.refresh()` de antes (ADR-0192). */
  function trasVender(vendidas: { varianteId: string; cantidad: number }[]) {
    const stockServidor = new Map(variantes.map((v) => [v.varianteId, v.stockAqui]));
    olvidarDelSondeo();
    setAjustesStock((prev) => descontarVendido(prev, stockServidor, vendidas));
    setVersionVentas((n) => n + 1);
    void releerStock(vendidas.map((v) => v.varianteId));
  }

  function descartarRechazada(token: string) {
    const restante = cola.filter((v) => v.token !== token);
    setCola(restante);
    if (!guardar(claveCola, restante)) avisar.aviso("No se pudo actualizar la lista guardada en este navegador.");
  }

  // Al cerrar caja se vacía la espera de la sede (decisión de Felipe): un ticket de ayer
  // no sobrevive a la caja de hoy. `CerrarCajaModalV2` refresca y `cajaId` llega null. El
  // estado se ajusta durante el render (patrón «previo + comparación» que documenta React)
  // y el efecto solo toca el sistema externo: borra la llave.
  const [bloqueadoPrevio, setBloqueadoPrevio] = useState(bloqueado);
  if (bloqueado !== bloqueadoPrevio) {
    setBloqueadoPrevio(bloqueado);
    if (bloqueado) setEnEspera([]);
  }
  useEffect(() => {
    if (bloqueado) borrar(claveEspera);
  }, [bloqueado, claveEspera]);

  // «Prenda sin registrar» sirve también sin conexión: su código baja apenas la pantalla queda libre, no al primer toque (ADR-0674).
  usePrecargarEnReposo(PrendaSinRegistrarBajoDemanda);

  // Reflujo suave de las líneas del ticket al agregar o quitar una prenda (`useFlipDelTicket`): GSAP baja solo con las animaciones
  // encendidas (ADR-0674). El ref vive acá y el ticket solo lo recibe: sigue sin hooks (ADR-0043).
  const { lista: listaTicket, capturar: capturarFlip } = useFlipDelTicket(carrito.length);

  const clienteTipoDoc = tipoDocumentoDeCliente(tipoComprobante ?? "boleta", clienteNumDoc, clienteDocIdentidad);
  const facturaSinRuc = tipoComprobante === "factura" && !clienteNumDoc;

  /** Suma una unidad al ticket y dice qué pasó (la cámara lo muestra en su hoja; el lector no lo necesita). */
  /** `silencioso`: la cámara (`EscanerCamara`) ya dice qué pasó en su tarjeta y su bandeja; el aviso de arriba a la derecha
   *  repetiría lo mismo tapándole la ✕.
   *  `confirmar`: lo que entra por el campo de escaneo (lector o teclado) dice «Agregada al ticket», como la cámara del
   *  teléfono; una tarjeta o una fila tocadas no lo piden: ahí la prenda se ve entrar donde se tocó. */
  /** Tras agregar una prenda, la persona vuelve al campo de búsqueda. En celular y tablet la grilla de una búsqueda alargaba
   *  la página y, al vaciarse el campo, <PaginaEstable> reservaba ese alto como aire: la vista quedaba sobre un vacío («en el
   *  aire», 2026-11-02). Es un cambio de vista, no un bloque que se encogió: se suelta la reserva y se sube al inicio ANTES de
   *  pintar (`useLayoutEffect`, igual que el ticket al pasar a «Cobro»). En escritorio la pantalla es fija y no hay nada que
   *  subir. */
  const [vueltaAlCampo, setVueltaAlCampo] = useState(0);
  useLayoutEffect(() => {
    if (vueltaAlCampo === 0 || !window.matchMedia("(max-width: 1023.98px)").matches) return;
    soltarPaginaEstable();
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [vueltaAlCampo]);
  function volverAlCampo() {
    buscador.current?.focus({ preventScroll: true });
    setVueltaAlCampo((n) => n + 1);
  }

  function agregar(
    v: VarianteBusqueda,
    { silencioso = false, confirmar = false }: { silencioso?: boolean; confirmar?: boolean } = {}
  ): "agregada" | "agotada" | "en_almacen" | "apartada" | "tope" | "sin_precio" | null {
    if (bloqueado) return null;
    // ADR-0384: una prenda de mercadería en S/ 0 no entra al ticket (la base no la cobraría; sin conexión, recién lo diría al subir,
    // con la prenda ya entregada). La bolsa de obsequio sí: es de una familia fuera de los motores.
    if (sinPrecioParaVender(v)) {
      if (!silencioso) {
        avisar.error(`${[v.referencia, v.talla].filter(Boolean).join(" · ")} no tiene precio`, {
          detalle: "No entra al ticket. Pide que le pongan precio en su ficha (Catálogo ▸ Productos) antes de venderla.",
        });
      }
      setAviso(null);
      setQ("");
      volverAlCampo();
      return "sin_precio";
    }
    // Los avisos de stock salen como notificación (`avisar`, arriba a la derecha): la línea
    // inline de debajo del escáner pasaba desapercibida. No toman el foco ni bloquean nada.
    const nombreVariante = [v.referencia, v.talla].filter(Boolean).join(" · ");
    const datosAviso = { nombre: nombreVariante, sede: ubicacionEtiqueta, stockAqui: v.stockAqui, almacenAqui: v.almacenAqui, apartadoAqui: v.apartadoAqui };
    // Con el piso en 0 no entra al ticket (la venta descuenta el piso), pero no es lo mismo «agotada» que «está en el
    // almacén de esta tienda» ni que «apartada para un cliente»: el aviso dice cuál y qué hacer (D-40,
    // `lib/vender-stock-local.ts`).
    const motivo = motivoNoCobrable(v);
    if (motivo !== "cobrable") {
      // En el celular y la tablet, la del almacén se ofrece en una hoja abajo, junto al dedo que tocó la talla (`bajadaEnHoja`). No
      // se vuelve al buscador: la hoja toma el foco y, al cerrarse, lo devuelve a la talla tocada.
      if (!silencioso && bajadaEnHoja(motivo, v)) {
        setBajadaPorConfirmar([v.varianteId]);
        setAviso(null);
        setQ("");
        return motivo;
      }
      if (!silencioso) {
        const { titulo, detalle } = avisoSinPiso(datosAviso);
        // ADR-0321: si el sistema la tiene en el almacén de esta tienda, lo que falta es el registro de la bajada (la
        // colgaron sin registrar): el botón la agrega y la registra ahí mismo, sin mandar a Existencias.
        avisar.aviso(titulo, { detalle, ...accionDeBajada(motivo, v) });
      }
      setAviso(null);
      setQ("");
      volverAlCampo();
      return motivo;
    }
    const existente = carrito.find((it) => it.claveLinea === v.varianteId);
    const tope = existente !== undefined && existente.cantidad >= v.stockAqui;
    if (!tope) {
      // Solo si va a entrar una fila nueva — subir la cantidad de una que ya estaba no
      // reordena nada.
      if (!existente) capturarFlip();
      setCarrito((actual) => {
        const ya = actual.find((it) => it.claveLinea === v.varianteId);
        // Una prenda de la proforma en cobro entra al precio prometido aunque no haya entrado al cargarla (estaba en el
        // almacén y la bajaron): a precio de etiqueta, la venta cobraba de más lo cotizado.
        const prometida = ya ? undefined : proformaActiva?.prometidas?.find((p) => p.varianteId === v.varianteId);
        if (prometida) return [...actual, { ...prometida, cantidad: 1, stockAqui: v.stockAqui }];
        if (!ya) {
          // Una prenda con campaña vigente entra con su descuento ya aplicado.
          return [
            ...actual,
            conDescuentoDeCampana({
              claveLinea: v.varianteId,
              varianteId: v.varianteId,
              referencia: v.referencia,
              sku: v.sku,
              codigo: v.codigo,
              cantidad: 1,
              precioUnitario: v.precio,
              descuentoUnitario: 0,
              stockAqui: v.stockAqui,
              razonDescuento: "",
              razonDescuentoOtro: "",
              argumentoDescuento: "",
              campana: v.campana ?? null,
            }),
          ];
        }
        if (ya.cantidad >= v.stockAqui) return actual;
        return actual.map((it) => (it.claveLinea === v.varianteId ? { ...it, cantidad: it.cantidad + 1 } : it));
      });
    }
    if (!tope && confirmar) {
      const { titulo, detalle } = avisoAgregada({ nombre: [v.referencia, v.color, v.talla].filter(Boolean).join(" · "), cantidad: (existente?.cantidad ?? 0) + 1 });
      avisar.exito(titulo, { detalle });
    }
    // Todas las del piso ya están en el ticket y hay más en el almacén: en el celular, la misma hoja de la bajada.
    const hojaDelTope = tope && !silencioso && bajadaEnHoja("tope", v);
    if (tope) {
      resaltarTope(v.varianteId);
      if (hojaDelTope) setBajadaPorConfirmar([v.varianteId]);
      else if (!silencioso) {
        const { titulo, detalle } = avisoTope(datosAviso);
        avisar.aviso(titulo, { detalle, ...accionDeBajada("tope", v) });
      }
    }
    setAviso(null);
    setQ("");
    if (!hojaDelTope) volverAlCampo();
    return tope ? "tope" : "agregada";
  }

  // --- La bajada que se olvidó, desde la caja (ADR-0321) ---------------------------------------------------------------
  // Colgaron la prenda sin registrar la bajada y en el sistema el piso está en 0: el aviso ofrece agregarla registrando la
  // bajada (`bajar_al_piso_desde_vender`, que pide Vender y firma quien atiende). La venta no se corta por un error de
  // registro (D-40). Si todavía no se eligió quién atiende, primero se pregunta (`RegistrarBajadaModal`).

  /** ¿La bajada se ofrece en la hoja y no en el aviso? En el celular y la tablet (`apilado`: el ticket ya vive en su hoja), sí: el
   *  aviso salía arriba, lejos del pulgar, con el botón partido en dos líneas y se iba solo (`textosHojaBajada`). En el escritorio
   *  sigue el aviso: no le quita el foco al lector de códigos. Solo si lo que la frena es el almacén de ESTA tienda. */
  function bajadaEnHoja(estado: string, v: VarianteBusqueda): boolean {
    return apilado && quedoEnAlmacen(estado, v.almacenAqui);
  }

  /** El aviso de una prenda frenada lleva botón solo si lo que la frena es el almacén de ESTA tienda (`quedoEnAlmacen`).
   *  El botón dura más (15 s): hay que leer y decidir con la clienta delante. */
  function accionDeBajada(estado: string, v: VarianteBusqueda): { accion?: { texto: string; onClick: () => void }; duracion?: number } {
    if (!quedoEnAlmacen(estado, v.almacenAqui)) return accionDePedir(estado, v);
    return { accion: { texto: ACCION_BAJAR_Y_AGREGAR, onClick: () => alDia.current.pedirBajada([v.varianteId]) }, duracion: 15_000 };
  }

  /** ADR-0328 act. 17: aquí no hay (o lo que queda es de otro cliente) y otra TIENDA la tiene libre: el aviso ofrece pedirla y
   *  que la aparten para el cliente. Lo que está en el almacén de esta sede no llega aquí: eso es bajarla (arriba). */
  function accionDePedir(estado: string, v: VarianteBusqueda): { accion?: { texto: string; onClick: () => void }; duracion?: number } {
    if (!pedirAOtraSede || (estado !== "agotada" && estado !== "apartada")) return {};
    const candidatos = candidatosParaPedir(
      [{ varianteId: v.varianteId, talla: v.talla, motivo: estado, stockOtrasSedes: v.stockOtrasSedes ?? [] }],
      pedirAOtraSede.tiendas,
    );
    if (candidatos.length === 0) return {};
    return {
      accion: { texto: "Pedir y apartar para el cliente", onClick: () => setPedirApartar({ referencia: v.referencia, color: v.color ?? null, candidatos }) },
      duracion: 15_000,
    };
  }

  /** Lo más reciente de esta pantalla para el botón de un aviso (que se dibujó hace unos segundos: el responsable pudo
   *  elegirse después) y para lo que sigue a la respuesta de la base (el ticket pudo cambiar mientras tanto). */
  const alDia = useRef({ pedirBajada, agregar });
  useEffect(() => {
    alDia.current = { pedirBajada, agregar };
  });

  function pedirBajada(ids: string[]) {
    if (bloqueado || ids.length === 0) return;
    if (!responsable.listo) {
      setBajadaPorConfirmar(ids);
      return;
    }
    void registrarBajadas(ids);
  }

  /** Una por una, en orden: cada prenda que entra lo dice; si la base rechaza por el responsable o se cae la red, se
   *  detiene (las siguientes fallarían igual). Una que no alcanza en el almacén no detiene a las demás. */
  async function registrarBajadas(ids: string[]) {
    const supabase = createClient();
    for (const id of ids) {
      const seguir = await registrarBajada(supabase, id);
      if (!seguir) break;
    }
  }

  async function registrarBajada(supabase: ReturnType<typeof createClient>, varianteId: string): Promise<boolean> {
    const v = variantesConOverlay.find((x) => x.varianteId === varianteId);
    if (!v) return true;
    const nombre = [v.referencia, v.talla].filter(Boolean).join(" · ");
    // Lo vendido sin conexión que aún no subió: la pantalla ya lo descontó del piso y la base todavía lo cuenta.
    const comprometidoEnCola = Math.max(0, (variantesAjustadas.find((x) => x.varianteId === varianteId)?.stockAqui ?? v.stockAqui) - v.stockAqui);
    const enTicket = carrito.find((it) => it.claveLinea === varianteId)?.cantidad ?? 0;
    // Una conexión colgada no deja el loader encima de la caja: a los 20 s se corta y se dice que no se sabe (volver a
    // escanear es seguro: la base baja solo lo que falta).
    const control = new AbortController();
    const tope = window.setTimeout(() => control.abort(), TOPE_ESPERA_BAJADA_MS);
    let data: unknown = null;
    let error: ErrorEscritura = null;
    try {
      const respuesta = await firmar(
        supabase
          .rpc(RPC_BAJADA_DESDE_VENDER as never, argumentosDeBajadaDesdeVender(ubicacionId, varianteId, { enTicket, comprometidoEnCola }, crypto.randomUUID()) as never)
          .abortSignal(control.signal),
        responsable.firma(),
      );
      data = respuesta.data;
      error = respuesta.error;
    } catch (excepcion) {
      error = { message: excepcion instanceof Error ? excepcion.message : String(excepcion) };
    } finally {
      window.clearTimeout(tope);
    }
    const r = error ? null : leerRespuestaBajadaDesdeVender(data);
    if (!error && !r) error = { message: "La respuesta de la base no trae lo que la caja espera." };
    if (error || !r) {
      // Rechazo por el responsable (salió de turno): el combo se vacía y relee la lista, como al cobrar.
      if (error) responsable.despues(error);
      avisar.error(textoErrorBajadaDesdeCaja(error, nombre));
      // Otra persona la bajó, vendió o apartó mientras tanto: la pantalla se pone al día con la base.
      if (error?.hint === "bajada_vender_sin_almacen") void releerStock([varianteId]);
      return !error || !(esErrorDeResponsable(error) || esFalloDeRed(error));
    }
    // Lo libre DESPUÉS, según la base: queda en el stock de la pantalla sin releer (la base es la que manda).
    olvidarDelSondeo();
    setAjustesStock((prev) => new Map(prev).set(varianteId, r.piso));
    setAjustesAlmacen((prev) => new Map(prev).set(varianteId, r.almacen));
    // `agregar` del render más reciente: el ticket pudo cambiar mientras la base respondía.
    const estado = alDia.current.agregar({ ...v, stockAqui: Math.max(0, r.piso - comprometidoEnCola), almacenAqui: r.almacen });
    if (estado === "agregada") {
      bajadasQueEntraron.current.set(varianteId, enTicket + 1);
      // Con la cámara abierta lo dice su propia fila (pasa a «entró»): el aviso de arriba le taparía la ✕.
      if (!camaraAbierta) {
        const { titulo, detalle } = avisoBajadaRegistrada({ nombre, sede: ubicacionEtiqueta, bajadas: r.bajadas });
        avisar.exito(titulo, { detalle });
      }
    }
    return true;
  }

  /** Las bajadas de la última hoja que terminaron en el ticket, con cuántas van de esa prenda: lo que la cámara necesita saber al
   *  cerrarse la hoja que abrió su «Agregar» (`bajarDesdeCamara`). */
  const bajadasQueEntraron = useRef<Map<string, number>>(new Map());
  /** La hoja de la bajada abierta desde una fila de la cámara: a quién avisarle cuando se cierre (con cuántas van, o `null`). */
  const bajadaDeLaCamara = useRef<{ varianteId: string; responder: (lleva: number | null) => void } | null>(null);

  /** «Agregar» de una fila de la cámara que frenó el almacén: abre la hoja de la bajada encima de la cámara (que deja de leer) y
   *  responde cuando se cierra. Si entró, ya no queda «en el almacén» para la hoja de al cerrar la cámara. */
  function bajarDesdeCamara(codigo: string): Promise<number | null> {
    const v = resolverCodigoV2(codigo, variantesVisibles);
    if (!v || bloqueado || bajadaDeLaCamara.current) return Promise.resolve(null);
    return new Promise((responder) => {
      bajadasQueEntraron.current.clear();
      bajadaDeLaCamara.current = { varianteId: v.varianteId, responder };
      setBajadaPorConfirmar([v.varianteId]);
    });
  }

  function alCerrarHojaDeBajada() {
    setBajadaPorConfirmar(null);
    const pendiente = bajadaDeLaCamara.current;
    if (!pendiente) return;
    bajadaDeLaCamara.current = null;
    const lleva = bajadasQueEntraron.current.get(pendiente.varianteId) ?? null;
    if (lleva !== null) quedaronEnAlmacen.current.delete(pendiente.varianteId);
    pendiente.responder(lleva);
  }

  /** Lo que la cámara no pudo meter al ticket porque, según el sistema, está en el almacén (por prenda, sin repetir).
   *  La cámara no pinta el aviso largo —le taparía la ✕—: al cerrarla sale UNO solo con qué quedó fuera y qué hacer
   *  (`cerrarCamara`). Una lectura posterior de la misma prenda que sí entra (la bajaron mientras tanto) la saca. */
  const quedaronEnAlmacen = useRef<Map<string, string>>(new Map());

  /** Las prendas que con «Cambiar cantidad» se declararon varias iguales: la cámara ya no pregunta por ellas mientras sigan en el
   *  ticket (ADR-0562, «pilas»; viven en la pantalla, no en la base). */
  const pilasDeLaCamara = useRef<string[]>([]);

  /** Una lectura de la cámara: el mismo camino que el Enter del lector (`alTeclado`), sin la lista de resultados —
   *  un QR es un código exacto o no es nada—. La prenda que YA está en el ticket no se suma sola: vuelve `repetida` y la cámara
   *  pregunta «¿Sumar otra?» (ADR-0562, act. 2026-11-25; la regla es `decidirLectura`, la misma de Bajar al piso). La cámara deja
   *  de leer mientras pregunta, así que aquí nunca hay una pregunta abierta. `sinPreguntar`: la respuesta «Sumar». */
  function alEscanear(codigo: string, { sinPreguntar = false }: { sinPreguntar?: boolean } = {}): ResultadoEscaneo {
    const v = resolverCodigoV2(codigo, variantesVisibles);
    if (!v) {
      return { estado: "no-encontrada", codigo };
    }
    const nombre = [v.referencia, v.talla].filter(Boolean).join(" · ");
    const prenda = { referencia: v.referencia, detalle: [v.color, v.talla].filter(Boolean).join(" · "), precio: v.precio, fotoUrl: v.fotoUrl };
    // Cuántas llevaba el ticket antes: si entra, la bandeja dice «van 2» desde la segunda (ya estaba en el ticket).
    const antes = carrito.find((it) => it.claveLinea === v.varianteId)?.cantidad ?? 0;
    // Una prenda que salió del ticket vuelve a preguntar («Preguntar de nuevo» de Bajar al piso es quitarla).
    if (antes === 0) pilasDeLaCamara.current = soltarPila(pilasDeLaCamara.current, v.varianteId);
    // ¿La sumaría por su cuenta? Solo si se cobra y el piso alcanza para una más: lo que no, se lee como siempre (su fila dice por qué).
    const sumaria = !sinPrecioParaVender(v) && motivoNoCobrable(v) === "cobrable" && antes < v.stockAqui;
    if (!sinPreguntar && decidirLectura(v.varianteId, antes, sumaria, { pregunta: null, pilas: pilasDeLaCamara.current }).tipo === "pregunta") {
      // «Ya la escaneaste» suena distinto de «no entró» (ADR-0690): el doble toque de Bajar al piso. La cámara no suena otra vez.
      avisarLectura("repetida");
      return { estado: "repetida", codigo, nombre, prenda, almacen: v.almacenAqui, lleva: antes, tope: v.stockAqui, clave: v.varianteId };
    }
    const estado = agregar(v, { silencioso: true }) ?? "agotada";
    // Solo queda «en el almacén» lo que en ESTA lectura sigue estando ahí. Cualquier otro resultado (entró, o ahora está
    // apartada o agotada) la saca: si no, al cerrar la cámara diría «está en el almacén, que la bajen» de una prenda que
    // ya no está en el almacén (la apartó otra caja entre dos lecturas).
    if (quedoEnAlmacen(estado, v.almacenAqui)) quedaronEnAlmacen.current.set(v.varianteId, nombre);
    else quedaronEnAlmacen.current.delete(v.varianteId);
    return { estado, codigo, nombre, prenda, almacen: v.almacenAqui, clave: v.varianteId, ...(estado === "agregada" ? { lleva: antes + 1 } : {}) };
  }

  /** «Cambiar cantidad» de la pregunta de la cámara: deja esa prenda con ese total en el ticket y la declara «varias iguales». */
  function cantidadDesdeCamara(codigo: string, total: number): ResultadoEscaneo {
    const v = resolverCodigoV2(codigo, variantesVisibles);
    if (!v) return { estado: "no-encontrada", codigo };
    pilasDeLaCamara.current = declararPila(pilasDeLaCamara.current, v.varianteId);
    const lleva = Math.max(1, Math.min(total, v.stockAqui));
    cambiarCantidad(v.varianteId, lleva);
    const prenda = { referencia: v.referencia, detalle: [v.color, v.talla].filter(Boolean).join(" · "), precio: v.precio, fotoUrl: v.fotoUrl };
    return { estado: "agregada", codigo, nombre: [v.referencia, v.talla].filter(Boolean).join(" · "), prenda, almacen: v.almacenAqui, lleva, clave: v.varianteId };
  }

  /** El tacho de una fila de la bandeja de la cámara: quita UNA de esa prenda (la línea entera si era la única). Sin confirmación:
   *  sumar al ticket es estado local, no dinero ni stock (como «Quitar del ticket» de la hoja de la prenda). */
  function quitarUnaDesdeCamara(claveLinea: string) {
    const item = carrito.find((it) => it.claveLinea === claveLinea);
    if (!item) return;
    if (item.cantidad > 1) cambiarCantidad(claveLinea, item.cantidad - 1);
    else quitar(claveLinea);
  }

  /** Cierra la cámara y, si algo quedó fuera por estar en el almacén, lo dice una sola vez (ya sin la hoja encima). */
  function cerrarCamara() {
    setCamaraAbierta(false);
    const fuera = [...quedaronEnAlmacen.current.keys()];
    const aviso = avisoQuedaronEnAlmacen([...quedaronEnAlmacen.current.values()], ubicacionEtiqueta);
    quedaronEnAlmacen.current.clear();
    // En el celular, lo que quedó fuera se ofrece en la hoja de la bajada, todas juntas (ya sin la cámara encima).
    if (aviso && apilado && !bloqueado) {
      setBajadaPorConfirmar(fuera);
      return;
    }
    // ADR-0321: el mismo botón que en el lector, para todas las que quedaron fuera de una vez.
    if (aviso) {
      avisar.aviso(aviso.titulo, {
        detalle: aviso.detalle,
        accion: { texto: accionBajarYAgregar(fuera.length), onClick: () => alDia.current.pedirBajada(fuera) },
        duracion: 15_000,
      });
    }
  }

  function agregarPrendaSinRegistrar(d: DatosPrendaSinRegistrar) {
    if (bloqueado) return;
    capturarFlip();
    setCarrito((actual) => [
      ...actual,
      {
        claveLinea: `manual-${Date.now()}`,
        varianteId: ID_CARGO_ESPECIAL,
        // La descripción de caja es el nombre de la línea en el ticket y en el comprobante.
        referencia: d.descripcion,
        sku: "SIN-REGISTRAR",
        prendaLibre: { descripcion: d.descripcion, categoriaId: d.categoriaId, tallaId: d.tallaId, colorCodigo: d.colorCodigo, motivo: d.motivo, motivoDetalle: d.motivoDetalle },
        codigo: null,
        cantidad: 1,
        precioUnitario: d.precio,
        descuentoUnitario: 0,
        // Una por línea: cada prenda sin registrar se regulariza por separado (la base exige cantidad 1).
        stockAqui: 1,
        razonDescuento: "",
        razonDescuentoOtro: "",
        argumentoDescuento: "",
        campana: null,
      },
    ]);
    setManualAbierto(false);
  }

  function quitar(claveLinea: string) {
    capturarFlip();
    setCarrito((actual) => actual.filter((it) => it.claveLinea !== claveLinea));
    setAviso(null);
  }
  /** El «−» en 1 del mostrador del celular quita la prenda (ADR-0773): un dedo se equivoca, así que se puede deshacer. */
  function quitarConDeshacer(claveLinea: string) {
    const lugar = carrito.findIndex((it) => it.claveLinea === claveLinea);
    const linea = carrito[lugar];
    if (!linea) return;
    quitar(claveLinea);
    avisar.exito(`${linea.referencia} salió de la venta`, {
      accion: {
        texto: "Deshacer",
        onClick: () => setCarrito((actual) => (actual.some((it) => it.claveLinea === claveLinea) ? actual : [...actual.slice(0, lugar), linea, ...actual.slice(lugar)])),
      },
    });
  }

  // El precio lo fija el catálogo: en la caja solo se decide la cantidad (y aparte, un
  // descuento). El «Monto manual» sigue trayendo su propio precio al crear la línea.
  function cambiarCantidad(claveLinea: string, valor: number) {
    const item = carritoConPiso.find((it) => it.claveLinea === claveLinea);
    if (!item) return;
    const cantidad = Math.max(1, Math.min(valor || 1, item.stockAqui));
    if (valor > item.stockAqui) {
      resaltarTope(item.varianteId);
      // El tope es el piso de ahora (`carritoConPiso`); si en el almacén hay más, el aviso lo dice (la línea del ticket
      // no guarda el almacén: se mira en el catálogo de la caja, que está al día).
      const almacenAqui = variantesConOverlay.find((x) => x.varianteId === item.varianteId)?.almacenAqui;
      const { titulo, detalle } = avisoTope({ nombre: item.referencia, sede: ubicacionEtiqueta, stockAqui: item.stockAqui, almacenAqui, quedoEn: true });
      avisar.aviso(titulo, { detalle });
    }
    setAviso(null);
    setCarrito((actual) => actual.map((it) => (it.claveLinea === claveLinea ? { ...it, cantidad } : it)));
  }

  // Apartado «Descuento» (decidido con Felipe el 2026-09-14): un solo formulario con dos
  // entradas — la fila sobre el total (todo el ticket) y el % de cada línea. Se
  // aplica como `descuentoUnitario` por línea, que es lo que `venta_items` guarda, junto
  // con el motivo (R-45, 2026-09-15) — `registrar_venta` exige los dos juntos.
  function abrirDescuento(claves: string[] | null) {
    setDescuento({ ...DESCUENTO_VACIO, elegidas: claves });
    setMomento("descuento");
    // En el celular el descuento, el cobro y la espera se abren en la hoja del ticket.
    if (enCelular) setHojaTicket(true);
  }
  function irACobrar() {
    // Lo escrito en una cantidad no valió: antes de cobrar lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (frenoCantidades.current?.()) return;
    setMomento("cobrar");
    if (enCelular) setHojaTicket(true);
  }
  function verLaEspera() {
    setMomento("espera");
    if (enCelular) setHojaTicket(true);
  }
  function aplicarDescuentoAlTicket() {
    const claves = descuento.elegidas ?? [];
    const detalle: DetalleDescuento = { razon: descuento.razon, razonOtro: descuento.razonOtro, argumento: descuento.argumento };
    // Un solo descuento por prenda, el mayor: si en alguna línea la campaña da igual o
    // más que lo pedido, se queda la campaña — y se dice, para que no parezca que el
    // descuento «no entró».
    const pedidos = descuentosPedidos(
      descuento.modo,
      numeroDeMonto(descuento.modo === "monto" ? descuento.monto : descuento.pct),
      carrito.filter((it) => entraAlDescuento(it, claves)),
    );
    const cedieron = carrito.filter((it) => {
      if (!it.campana || !entraAlDescuento(it, claves)) return false;
      const monto = pedidos.get(it.claveLinea) ?? 0;
      return monto > 0 && descuentoResultante(it, monto).prevaleceCampana;
    });
    if (cedieron.length > 0) {
      avisar.aviso(
        `${cedieron.map((it) => `${it.referencia} (${it.campana?.nombre})`).join(", ")} ya tiene${cedieron.length > 1 ? "n" : ""} una campaña con igual o más descuento: se mantiene la campaña.`,
      );
    }
    setCarrito((actual) =>
      descuento.modo === "monto"
        ? aplicarDescuentoMonto(actual, numeroDeMonto(descuento.monto), claves, detalle)
        : aplicarDescuento(actual, numeroDeMonto(descuento.pct), claves, detalle),
    );
    setMomento("armar");
  }
  function quitarDescuentoDelTicket() {
    setCarrito((actual) => aplicarDescuento(actual, 0, descuento.elegidas ?? [], SIN_DETALLE_DESCUENTO));
    setMomento("armar");
  }

  // Ticket en espera (Park/Resume): guarda el actual y deja la caja libre. Sin reserva
  // de stock — la RPC valida al cobrar, como siempre; acá solo se avisa por nombre.
  function persistirEspera(lista: TicketEnEspera[]) {
    setEnEspera(lista);
    if (!guardar(claveEspera, lista)) avisar.aviso("No se pudo guardar la espera en este navegador: el ticket sigue acá, pero no sobrevivirá a una recarga.");
  }
  function limpiarTicket() {
    setDelPisoId(null);
    setCarrito([]);
        setDuenoDeLinea({});
    quitarClienta();
    setNota("");
    setNombreTicket("");
    setPagos([]);
    setDescuento(DESCUENTO_VACIO);
    responsable.limpiar();
    // Lo del cobro viaja con el ticket que se deja en espera (`cobroParaEspera`): el ticket nuevo no hereda la boleta o factura,
    // el documento escrito a mano ni el cupón del anterior (2026-10-25: antes se quedaban puestos al dejar en espera).
    limpiarComprobante();
    cuponClub.quitar();
    setMomento("armar");
  }
  /** Lo del cobro que viaja con el ticket al dejarlo en espera, para que al retomarlo no haya que rehacerlo
   *  (`lib/ticket-cobro-reglas.ts`). Las DOS puertas a la espera lo piden: «Dejar en espera» y el intercambio de `retomar()`. */
  function cobroParaEspera(): CobroDelTicket {
    return {
      responsableId: responsable.elegidoId,
      comprobante: tipoComprobante,
      docTipo: clienteDocIdentidad,
      docNumero: clienteNumDoc,
      clienteNombre,
      celularBoleta,
      pagos,
      cupon: cuponClub.cupon,
      ...(dniSinFicha ? { dniSinFicha } : {}),
    };
  }
  /** «Dejar en espera» de un clic, sin preguntar nombre (Felipe 2026-10-26: escribirlo era tedio; la hoja del nombre, del spike
   *  2026-09-26, se fue). El ticket lleva el que ya tenía o el «Cliente N» libre, y en el celular la hoja se cierra para seguir. */
  function pedirDejarEnEspera() {
    if (carrito.length === 0) return;
    if (!cabeOtroTicket(enEspera.length)) {
      avisarTopeDeTickets();
      return;
    }
    setHojaTicket(false);
    dejarEnEspera(nombreTicket);
  }
  /** Más de 9 tickets abiertos no es atender a varias clientas, es un mostrador desbordado (Felipe, 2026-10-25): avisa en vez de dejar crecer la fila. */
  function avisarTopeDeTickets() {
    avisar.error(`Ya hay ${TOPE_TICKETS_ABIERTOS} tickets abiertos en ${ubicacionEtiqueta}. Cobra o descarta uno antes de abrir otro.`);
  }
  function dejarEnEspera(nombre: string) {
    if (carrito.length === 0) return;
    if (!cabeOtroTicket(enEspera.length)) {
      avisarTopeDeTickets();
      return;
    }
    capturarFlip();
    // Sin nombre se guarda con el automático («Cliente 2»): una pestaña sin nombre no se distingue de las otras.
    const dejado = { ...ticketParaEspera({ carrito, nota, nombre: nombre || nombreActivo, clienta, cobro: cobroParaEspera() }, crypto.randomUUID(), new Date().toISOString()), delPiso: delPisoId ?? undefined };
    // El ticket se queda en su lugar de la fila y la caja abre uno vacío al final.
    const nueva = abrirNuevoTicket(enEspera, posActivo, dejado);
    persistirEspera(nueva.espera);
    setPosActivo(nueva.posActivo);
    limpiarTicket();
    // El ticket nuevo nace CON su nombre («Cliente 3»), no se deja derivado: uno derivado cambia solo si otro se descarta (el «Cliente 2»
    // pasaba a llamarse «Cliente 1»), y la cajera reconoce a cada cliente por ese nombre.
    setNombreTicket(siguienteNombreDeCliente(nueva.espera.map((t) => t.nombre)));
    buscador.current?.focus();
  }
  /** «Mandar a la caja» (ADR-0701, las tres estaciones del cobro): la asesora arma el ticket en el piso y lo manda a la caja de su sede, que
   *  lo abre y lo cobra. Si no llega (sin red, la base lo rechaza), el ticket se queda aquí tal cual: nunca se pierde por mandarlo. */
  async function mandarACaja() {
    if (carrito.length === 0 || mandandoACaja) return;
    const id = (idParaCaja.current ??= crypto.randomUUID());
    const nombre = nombreActivo;
    const contenido = ticketParaEspera({ carrito, nota, nombre, clienta, cobro: cobroParaEspera() }, id, new Date().toISOString());
    setMandandoACaja(true);
    const r = await enviarTicketACaja(createClient(), responsable.firma(), { id, ubicacionId, nombre, contenido });
    setMandandoACaja(false);
    if (r.error) {
      const m = mensajeDeTicketCompartido(r.error, "mandar");
      avisar.error(m.titulo, m.detalle ? { detalle: m.detalle } : undefined);
      return;
    }
    idParaCaja.current = null;
    setHojaTicket(false);
    limpiarTicket();
    avisar.exito(`${r.dato.nombre} está en la caja`, { detalle: "La caja lo abre y lo cobra. Acompaña a tu cliente." });
    // Si este mismo equipo es la caja, la lista «Del piso» lo muestra ya, sin esperar la próxima pregunta.
    void piso.refrescar();
    buscador.current?.focus();
  }
  /** Cerrar la caja: con tickets que tienen prendas (los que esperan y el de la caja) primero se dice cuáles se pierden; sin ellos, directo. */
  function abrirCierreDeCaja() {
    if (pestanas.some((p) => p.prendas > 0) || ticketsDelPiso.length > 0) setCierreConTickets(true);
    else setModalCaja("cerrar");
  }
  /** El basurero de «En espera»: pide confirmación, porque se pierden sus prendas. */
  function pedirDescartar(id: string) {
    const p = pestanas.find((x) => x.id === id);
    if (p) setPorDescartar({ id, nombre: p.nombre, prendas: p.prendas, total: p.total });
  }
  function descartarDeLaEspera(id: string) {
    const sin = quitarDeLaEspera(enEspera, posActivo, id);
    persistirEspera(sin.espera);
    setPosActivo(sin.posActivo);
    // Si era el último, ya no queda nada que ver en «En espera»: vuelve al ticket.
    if (sin.espera.length === 0) setMomento("armar");
  }
  function retomar(id: string) {
    retomarDe(enEspera, id);
  }
  function retomarDe(lista: TicketEnEspera[], id: string) {
    const ticket = lista.find((t) => t.id === id);
    if (!ticket) return;
    // Si el ticket actual tiene líneas, se intercambian de lugar: el actual se queda donde estaba la pestaña retomada y nadie más se mueve.
    const actual: TicketEnEspera | null =
      carrito.length > 0
        ? { ...ticketParaEspera({ carrito, nota, nombre: nombreActivo, clienta, cobro: cobroParaEspera() }, crypto.randomUUID(), new Date().toISOString()), delPiso: delPisoId ?? undefined }
        : null;
    const paso = pasarAlTicket(lista, posActivo, actual, id);
    if (!paso) return;
    persistirEspera(paso.espera);
    setPosActivo(paso.posActivo);
    // Un ticket guardado antes de que el carrito llevara `codigo` vuelve sin él: se
    // completa acá, la única puerta por la que algo del navegador vuelve al carrito.
    // Con el precio y la campaña de AHORA: un ticket en espera pudo nacer antes de que alguien cambiara un precio o
    // pusiera/quitara una campaña. Una línea con descuento a mano y precio cambiado no se toca: se avisa.
    const { carrito: lineas, porRevisar } = ticketConPreciosAlDia(conCodigoDelCatalogo(ticket.carrito, variantesVisibles), {
      precios: new Map(variantesVisibles.map((v) => [v.varianteId, v.precio])),
      campanas: new Map(variantesVisibles.flatMap((v) => (v.campana ? [[v.varianteId, v.campana] as const] : []))),
    });
    if (porRevisar.length > 0) {
      avisar.aviso(`Cambió el precio de ${porRevisar.join(", ")}`, {
        detalle: "Tiene un descuento puesto a mano sobre el precio de antes: quítala del ticket y vuelve a agregarla.",
      });
    }
    capturarFlip();
    setCarrito(lineas);
    setNota(ticket.nota);
    setDelPisoId(ticket.delPiso ?? null);
    // El nombre viaja con el ticket: si se lo vuelve a dejar en espera, la hoja lo propone y la tira lo sigue
    // llamando igual.
    setNombreTicket(ticket.nombre ?? "");
    // Lo del cobro vuelve con el ticket (2026-10-25, «varias ventas a la vez»): quién atendió, comprobante, documento, pagos y
    // cupón. Primero se vacía lo del ticket que estaba en la caja, para que uno viejo (guardado sin esto) no herede nada.
    limpiarComprobante();
    cuponClub.quitar();
    const cobro = cobroDeTicketGuardado(ticket.cobro);
    // La clienta vuelve con su ticket (si la tenía); si no, el ticket retomado va sin clienta. Su documento llena el
    // comprobante; lo que se había escrito a mano encima (abajo) manda sobre él.
    if (ticket.clienta) elegirClienta(ticket.clienta);
    else quitarClienta();
    if (ticket.cobro) {
      setTipoComprobante(cobro.comprobante);
      setClienteDocIdentidad(cobro.docTipo);
      setClienteNumDoc(cobro.docNumero);
      setClienteNombre(cobro.clienteNombre);
      setCelularBoleta(cobro.celularBoleta);
      setDniSinFicha(cobro.dniSinFicha ?? null);
    }
    // Quién atendió vuelve SOLO si se eligió a propósito para este ticket, y el combo lo muestra solo si esa persona sigue
    // presente en la tienda (`responsableVigente`): nunca se hereda de la sesión ni del ticket anterior (ADR-0161, A6).
    if (cobro.responsableId) responsable.elegir(cobro.responsableId);
    else responsable.limpiar();
    // El cupón es al portador y no se reservó mientras el ticket esperaba: si otra caja lo gastó, la base lo rechaza al
    // cobrar y la pantalla lo quita y avisa (`rechazoDelCupon`), igual que hoy.
    if (cobro.cupon) cuponClub.poner(cobro.cupon);
    setPagos(cobro.pagos);
    setMomento("armar");
    // Lo que la pantalla sabe del stock (refrescado tras cada venta): si algo ya no alcanza,
    // se avisa por nombre y se deja seguir — la base tiene la última palabra al cobrar. Si lo que
    // falta está en el almacén de esta sede, el aviso lo dice en vez de «ya no hay» (D-40).
    const cortas = lineas.flatMap((it) => {
      const v = variantesConOverlay.find((x) => x.varianteId === it.varianteId);
      return it.varianteId !== ID_CARGO_ESPECIAL && v !== undefined && it.cantidad > v.stockAqui
        ? [{ nombre: `${it.referencia} (${codigoPrenda(it)})`, piso: v.stockAqui, almacen: v.almacenAqui }]
        : [];
    });
    if (cortas.length > 0) {
      const { titulo, detalle } = avisoCortas(cortas, ubicacionEtiqueta);
      avisar.aviso(titulo, { detalle });
    }
  }

  /** Descartar un ticket del piso que nadie va a cobrar (ADR-0701): queda escrito en la base, nunca se borra. */
  async function tirarDelPiso(t: TicketCompartido) {
    const r = await descartarTicketCompartido(createClient(), responsable.firma(), t.id);
    if (r.error) {
      if (r.error.hint?.startsWith("ticket_")) olvidarApertura(t.id);
      const m = mensajeDeTicketCompartido(r.error, "descartar");
      avisar.error(m.titulo, m.detalle ? { detalle: m.detalle } : undefined);
      void piso.refrescar();
      return;
    }
    olvidarApertura(t.id);
    piso.quitar(t.id);
  }
  /** «Abrir» un ticket del piso (ADR-0701): pasa a este equipo y entra a la caja como cualquier ticket que esperaba, por la misma puerta
   *  (`retomar`, que pone los precios al día). Si otra caja lo abrió primero, se dice quién y la lista se pone al día. */
  async function abrirDelPiso(t: TicketCompartido) {
    if (abriendoAhora.current) return;
    if (!cabeOtroTicket(enEspera.length)) {
      avisarTopeDeTickets();
      return;
    }
    abriendoAhora.current = t.id;
    setAbriendoDelPiso(t.id);
    const apertura = aperturas.current.get(t.id) ?? crypto.randomUUID();
    aperturas.current.set(t.id, apertura);
    const r = await tomarTicketCompartido(createClient(), responsable.firma(), t.id, apertura);
    abriendoAhora.current = null;
    setAbriendoDelPiso(null);
    if (r.error) {
      if (abrirSeRepite(r.error)) setPorConfirmar((ps) => (ps.some((p) => p.id === t.id) ? ps : [t, ...ps]));
      else olvidarApertura(t.id);
      const m = mensajeDeTicketCompartido(r.error, "abrir");
      avisar.error(m.titulo, m.detalle ? { detalle: m.detalle } : undefined);
      void piso.refrescar();
      return;
    }
    olvidarApertura(t.id);
    piso.quitar(t.id);
    const leido = ticketDelPisoParaLaEspera(r.dato);
    if (!leido) {
      avisar.error("El ticket llegó sin prendas", { detalle: "Pídele a la asesora que lo vuelva a armar." });
      return;
    }
    const ticket: TicketEnEspera = { ...leido, carrito: leido.carrito as ItemCarrito[], clienta: clientaDeTicketGuardado(leido.clienta), cobro: leido.cobro as CobroDelTicket | undefined, delPiso: t.id };
    setHojaDelPiso(false);
    setHojaTicket(false);
    retomarDe([...enEspera, ticket], ticket.id);
  }
  function alTeclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      // Este Enter es de alguien que tecleó: el de una lectura de la pistola ya lo resolvió `usePistola` y no llega aquí.
      // Lo tecleado a mano: el código exacto, o lo único que queda (`accionDelEnter`). Con lo de AHORA, no con la grilla
      // diferida, y con la categoría que se haya tocado durante la búsqueda.
      const halladas = buscarVendiblePrimero(q, variantesVisibles).filter((v) => categoriaBuscando === "Todo" || v.categoria === categoriaBuscando);
      const accion = accionDelEnter(q, variantesVisibles, halladas);
      if (!accion) return;
      // Varias coinciden: no se adivina. El campo se queda como está para tocar la talla en la tarjeta (la pistola no se
      // confunde: de lo que entra a su ritmo, `usePistola` toma solo la ráfaga).
      if (accion.tipo === "elegir") {
        setAviso(accion.conStock ? "Toca la talla que vas a vender." : "Ninguna tiene stock en el piso. Toca la prenda para ver dónde hay.");
        return;
      }
      // Lo demás cierra el campo, la haya encontrado o no: una lectura que fallaba se quedaba escrita y la pistola escribía
      // la siguiente ENCIMA (ninguna volvía a coincidir). Lo que no se encontró se dice en el aviso, con el código.
      setQ("");
      if (accion.tipo === "no-encontrada") {
        setAviso(`No encontramos «${accion.texto}» en ${ubicacionEtiqueta}.`);
        return;
      }
      // Entra al ticket solo si hay en el piso: `agregar` lo decide (`motivoNoCobrable`) y, si no, avisa por qué.
      return agregar(accion.variante, { confirmar: true });
    }
    if (e.key === "Escape" && q !== "") {
      e.preventDefault();
      setQ("");
      setAviso(null);
    }
  }

  // El cupón del Club (programa de puntos): UN descuento fijo en soles de toda la compra, repartido por prenda con la misma regla que
  // repite la base (`ticketConVale` / `fn_club_repartir_vale`, proporcional a lo que cobra cada una, en céntimos exactos), y su código viaja
  // en `p_codigo_descuento`. El carrito no cambia: cada línea sigue con su descuento SIN el club, y la parte del cupón se suma solo al
  // cobrar y en el total. Un cupón que no descuenta nada no se manda (la base lo rechazaría: `cupon_sin_monto`).
  const cuponPuesto = cuponClub.cupon;
  // «Llevar varias y pagar menos» (ADR-0655): el carrito como se cobra, con cada prenda de un grupo en su línea y su parte sumada al descuento
  // (`carritoConGrupos`, la misma cuenta que `fn_ofertas_de_grupo`). El cupón, el total y lo que viaja salen de aquí; el ticket sigue
  // mostrando el carrito, con lo que dice cada grupo (`grupos.porLinea`).
  // Y el monto (actividad 8): las prendas sin otra oferta suman para él; su ahorro también va repartido en cada una.
  // Las de HOY releídas cada 10 s (`usePreciosEnVivo`); hasta la primera vuelta, o tras volver a cargar la pantalla, las del servidor.
  const ofertasGrupoAlDia = preciosAlDia?.ofertas?.grupo ?? ofertasGrupo;
  const filasMontoAlDia = preciosAlDia?.ofertas?.monto ?? filasMonto;
  const montos = useMemo(() => ofertasDeMontoDeFilas(filasMontoAlDia), [filasMontoAlDia]);
  const grupos = useMemo(() => carritoConGrupos(carrito, ofertasGrupoAlDia, montos), [carrito, ofertasGrupoAlDia, montos]);
  // La misma cuenta para lo que no es el ticket de ahora: «Quedaría en» del Descuento y el total de cada ticket en espera.
  const conOfertas = useCallback((lineas: ItemCarrito[]) => carritoConGrupos(lineas, ofertasGrupoAlDia, montos).lineas, [ofertasGrupoAlDia, montos]);
  const conVale = useMemo(() => ticketConVale(grupos.lineas, cuponPuesto ? cuponPuesto.valor : null), [grupos, cuponPuesto]);
  const valeDelTicket =
    cuponPuesto && conVale.totalVale > 0
      ? {
          vale: cuponPuesto.valor,
          monto: conVale.totalVale,
          totalSinVale: conVale.totalSinVale,
          cupon: { codigo: cuponPuesto.codigo, detalle: detalleDelCupon(cuponPuesto), ayuda: ayudaPieCupon(cuponPuesto, conVale.totalVale) },
        }
      : null;
  // Las líneas con la parte del cupón (sin cupón, en 0): las que viajan y se imprimen.
  const lineasConClub = conVale.lineas;
  const conVentajaDelClub = valeDelTicket !== null;
  const total = valeDelTicket ? conVale.total : totalDeLineas(grupos.lineas);
  const prendas = carrito.reduce((acc, it) => acc + it.cantidad, 0);
  // La bandeja de la cámara: cada línea del ticket con su foto, color y talla (del catálogo de la caja; un monto manual va sin ellos).
  const lineasDeLaCamara: LineaEscaneada[] = camaraAbierta
    ? carrito.map((it) => {
        const v = variantesVisibles.find((x) => x.varianteId === it.varianteId);
        return {
          clave: it.claveLinea,
          referencia: it.referencia,
          detalle: v ? [v.color, v.talla].filter(Boolean).join(" · ") : "",
          fotoUrl: v?.fotoUrl ?? null,
          cantidad: it.cantidad,
          importe: totalDeLineas([it]),
        };
      })
    : [];
  // Lo que gana la miembro con esta compra (programa de puntos): lo que PAGA (ya con el cupón) por los puntos por sol de hoy, más el
  // regalo de cumpleaños si le toca. Solo se dice; quien suma es la base al cobrar (`fn_club_puntos_por_venta`).
  const puntosDelTicket = cuponClub.puntos;
  const ganaPuntos =
    clienta && puntosDelTicket?.miembro && carrito.length > 0
      ? {
          nombre: (clienta.nombre ?? "").trim().split(/\s+/)[0] || "El cliente",
          puntos: puntosQueGana(total, puntosDelTicket.config),
          regalo: puntosDelTicket.regaloDisponible ? puntosDelTicket.config.regaloCumple : 0,
        }
      : null;
  // Un cupón pide una compra mínima: si el ticket bajó de ahí (se quitó una prenda), no se cobra con él (la base lo rechazaría).
  const cuponNoAlcanza =
    cuponPuesto && conVale.totalSinVale < cuponPuesto.compraMinima - 1e-9
      ? `El cupón del Club pide una compra de ${solesDelCupon(cuponPuesto.compraMinima)} o más. Agrega prendas o quita el cupón.`
      : null;

  // Se quitó SOLO (sin conexión): el total subió sin que nadie tocara «Quitar», y quien cobra tiene que saberlo antes de decirle el
  // monto al cliente.
  const cuponSeApago = cuponClub.seApago;
  useEffect(() => {
    if (!cuponSeApago) return;
    const { titulo, detalle } = avisoCuponApagado(cuponSeApago.valor);
    avisar.aviso(titulo, { detalle });
  }, [cuponSeApago]);


  // Un solo motivo para las tres cosas: el `disabled` del botón del ticket, la línea
  // que lo explica debajo, y el freno de `cobrar()`. Derivado acá y no en el ticket
  // porque `cobrar()` también lo necesita — ver `motivoBloqueoCobro`.
  const restante = restanteDePagos(total, pagos);
  // Los pagos de pantalla son EXACTOS (cubren el total); el redondeo del efectivo (ADR-0311) se aplica en el borde: lo que se cobra
  // en monedas, el vuelto y lo que viaja a la base salen de `pagosCobrados`.
  const vuelto = pagos.reduce((acc, p) => acc + vueltoDe(p, redondeoEfectivoDisponible), 0);
  const cobroEfectivo = cobroEnEfectivo(pagos, redondeoEfectivoDisponible);
  // Sin responsable vigente no se cobra (ni se pasa a «cobrar»): su frase explica el botón apagado.
  // Lo que está mal del comprobante: su documento (carné o pasaporte mal escrito) o el celular de la boleta a medias. Los dos bloquean
  // el cobro y la hoja de cobro lo dice: la base rechazaría el documento, y un celular a medias no podría recibir la boleta.
  // La nota de venta no tiene PDF que mandar: su celular no se pide ni se mira.
  const problemaDelComprobante = tipoComprobante
    ? (problemaDocumentoComprobante(tipoComprobante, clienteDocIdentidad, clienteNumDoc) ??
      (tipoComprobante === "nota_venta" ? null : problemaCelularOpcional(celularBoleta)))
    : null;
  // Lo que se le avisa a quien cobra bajo el campo del celular: si también se guarda en la ficha, o que es solo de esta boleta.
  const notaCelularBoleta = notaDelCelularDeLaBoleta({ clienta, celularBoleta, tipoComprobante, puedeGuardarEnFicha: puedeBuscarClienta });
  // Lo elegido vale para ESTA venta: lo de una prenda que ya no está en el ticket no cuenta (y se limpia al cobrar).
  const enTicket = new Set(carrito.map((it) => it.varianteId));
  const duenoVigente = Object.fromEntries(Object.entries(duenoDeLinea).filter(([v]) => enTicket.has(v)));
  const faltaDuenoEn = variantesSinDueno([...enTicket], duenosPorVariante, duenoVigente);
  // Donde conviven varias empresas, a qué número paga quien usa Yape o Plin. Mientras falte decir de quién sale una prenda, no se dice nada.
  const repartoDueno =
    duenosPorVariante && faltaDuenoEn.length === 0
      ? repartoPorDueno(lineasConClub, (l) => aliadaDeLaLinea(l.varianteId, insigniaPorVariante.get(l.varianteId), duenosPorVariante, duenoVigente))
      : null;
  const numeroADar = numeroQueDar(repartoDueno, pagos.map((p) => p.metodo));
  // «¿A qué número pagó?» (ADR-0683, Felipe 2026-11-21: «tener las dos opciones»): solo si el ticket lleva algo de una aliada con número aquí.
  const conAliadas = repartoDueno?.aliadas.some((a) => a.monto > 0 && a.empresaId) ?? false;
  const preguntasNumero = conAliadas
    ? pagos.flatMap((p, indice) => {
        const opciones = numerosPara(numerosAliadas, p.metodo);
        return opciones.length === 0
          ? []
          : [{ indice, metodo: p.metodo, opciones: [{ valor: "", nombre: "CAYLA" }, ...opciones.map((o) => ({ valor: o.cuentaId, nombre: o.nombre }))], valor: cuentaDelPago(p, repartoDueno, numerosAliadas) }];
      })
    : [];
  const motivoDueno = faltaDuenoEn.length > 0 ? `Marca de quién sale ${faltaDuenoEn.length === 1 ? "la prenda que tiene" : "las prendas que tienen"} unidades de más de una empresa.` : null;
  const datosDelCobro = {
    cajaAbierta: !bloqueado,
    prendas,
    momento,
    total,
    pagos,
    facturaSinRuc,
    problemaDocumento: problemaDelComprobante,
    sinComprobante: tipoComprobante === null,
    redondeoEfectivo: redondeoEfectivoDisponible,
    motivoResponsable: responsable.motivo,
    proformaVencidaSinConfirmar: proformaActiva?.confirmacion != null && !confirmoVencida,
  };
  const motivoBloqueo = motivoDueno ?? cuponNoAlcanza ?? motivoBloqueoCobro(datosDelCobro);
  // «Cobrar» del mostrador del celular ABRE el cobro, donde se elige quién atiende: ahí no frena todavía. Confirmar lo sigue exigiendo.
  const motivoParaAbrirCobro = motivoDueno ?? cuponNoAlcanza ?? motivoBloqueoCobro({ ...datosDelCobro, momento: "armar", motivoResponsable: null });

  // Al llegar desde «Cobrar»: se dice qué no entró al carrito y por qué no se cargó una proforma. Una sola vez
  // (el ref evita el doble aviso del modo estricto de React en desarrollo).
  const avisadoProforma = useRef(false);
  useEffect(() => {
    if (avisadoProforma.current) return;
    avisadoProforma.current = true;
    if (avisoProforma) avisar.aviso(avisoProforma);
    // Al ticket entra solo lo del piso (la venta descuenta el piso). Cada prenda que falta lleva su razón, y lo del
    // almacén dice qué hacer y que entra al precio de la proforma (D-40, `avisoFaltanDeProforma`).
    const faltantes = proforma ? avisoFaltanDeProforma(proforma) : repeticion ? avisoFaltanDeRepeticion(repeticion) : null;
    if (faltantes) avisar.aviso(faltantes.titulo, { detalle: faltantes.detalle });
    else if (repeticion && repeticion.lineas.length > 0) avisar.exito(`Prendas de ${repeticion.origen} en el ticket`, { detalle: "Al precio de hoy. Cambia la talla o el color si hace falta." });
  }, [avisoProforma, proforma, repeticion]);

  function soltarProforma() {
    setProformaActiva(null);
    setConfirmoVencida(false);
    setCarrito([]);
        setDuenoDeLinea({});
    limpiarComprobante();
    router.replace("/vender");
  }

  // Tocar un medio agrega su fila con lo que falta cubrir; combinar es bajar un monto y
  // tocar otro medio. Una fila por medio: tocar uno que ya está no duplica.
  function agregarPago(metodo: MetodoPagoVenta) {
    if (pagos.some((p) => p.metodo === metodo)) return;
    // Con tarjeta o QR el pago nace con la máquina por defecto de la tienda (ADR-0429); la cajera la cambia en la hoja si fue la otra.
    setPagos((actual) => [...actual, pagoNuevo(metodo, Math.max(0, restante), maquinasCobro)]);
  }
  // Con qué máquina se cobró la tarjeta o el QR (ADR-0429): cambia solo la cuenta de ESE pago; el monto y el resto quedan.
  function cambiarNumero(indice: number, valor: string) {
    setPagos((actual) => actual.map((p, i) => (i === indice ? { ...p, numeroAliada: valor } : p)));
  }
  function cambiarMaquina(indice: number, cuentaId: string) {
    setPagos((actual) => actual.map((p, i) => (i === indice ? { ...p, cuentaId } : p)));
  }
  // Con dos medios, al editar uno el otro toma lo que falta (`pagosTrasEditarMonto`).
  function cambiarMontoPago(indice: number, monto: number) {
    setPagos((actual) => pagosTrasEditarMonto(actual, indice, monto, total));
  }
  // Quitar un medio (tocarlo otra vez) pasa su monto al siguiente: si no, quitar el que llevaba
  // el total dejaba al resto en 0 y la cajera lo reescribía.
  function quitarPago(indice: number) {
    setPagos((actual) => quitarPagoTraspasando(actual, indice));
  }
  // Un cuadrado de la hoja de cobro (o su F1–F6): si el medio no está, lo agrega con lo que falta; si está, lo quita.
  function tocarMedio(metodo: MetodoPagoVenta) {
    const i = pagos.findIndex((p) => p.metodo === metodo);
    if (i !== -1) return quitarPago(i);
    agregarPago(metodo);
    // El segundo medio (o más) se lleva el cursor a su monto: escribirlo es lo único que falta, y el primero se queda con
    // el resto. Sin esto, los dígitos caían en el escáner (`teclaSueltaVaAlEscaner`) y buscaban una prenda.
    if (pagos.length >= 1) {
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-monto-medio="${metodo}"]`)?.focus());
    }
  }
  // Atajos F1–F5 (ver `metodoDeAtajo`): la cajera no suelta el lector para pagar.
  //  · En «cobrar» la tecla hace lo mismo que tocar el medio: lo agrega con lo que falta, y si ya
  //    estaba lo quita (su monto pasa al siguiente).
  //  · En «armar», con prendas en el ticket, paga TODO con ese medio y salta al cobro — la tecla
  //    es una elección explícita de la cajera, no un default (ADR-0044). Sin prendas no se toca
  //    la tecla: F5 sigue recargando la página.
  // Solo con la caja abierta y ningún modal a la vista (el de talla también), como el escáner.
  // Sin arreglo de dependencias a propósito: se vuelve a enganchar en cada render para leer los
  // pagos y el total de ESTE cuadro, sin cerrar sobre valores viejos; enganchar un `keydown` es barato.
  useEffect(() => {
    if (bloqueado || hayModal || prendaElegida) return;
    function alAtajo(e: KeyboardEvent) {
      // Esc cierra la hoja de cobro o la del descuento y vuelve al ticket (un combo de adentro que use el Escape lo detiene antes).
      if (e.key === "Escape" && (momento === "cobrar" || (momento === "descuento" && !apilado)) && !e.defaultPrevented) {
        setMomento("armar");
        return;
      }
      const metodo = metodoDeAtajo(e, mediosCobro);
      if (!metodo) return;
      if (momento === "cobrar") {
        e.preventDefault(); // F1 abriría la ayuda de Chrome; F5 recargaría y perdería el ticket
        tocarMedio(metodo);
      } else if (momento === "armar" && prendas > 0) {
        e.preventDefault();
        if (frenoCantidades.current?.()) return;
        setPagos([pagoNuevo(metodo, Math.max(0, total), maquinasCobro)]);
        setMomento("cobrar");
      }
    }
    window.addEventListener("keydown", alAtajo);
    return () => window.removeEventListener("keydown", alAtajo);
  });

  // Lo que la clienta entregó en efectivo. Viaja a la RPC en su propia clave (`recibido`,
  // aparte de `monto`, que es lo que cubre) solo si alcanza — ver `pagosParaRpc` — para poder
  // reimprimir el ticket con su vuelto.
  function cambiarRecibido(monto: number | null) {
    setPagos((actual) => actual.map((p) => (p.metodo === "efectivo" ? { ...p, recibido: monto ?? undefined } : p)));
  }

  function limpiarComprobante() {
    setTipoComprobante(null);
    setClienteNumDoc("");
    setClienteDocIdentidad("dni");
    setClienteNombre("");
    setCelularBoleta("");
    setClienta(null);
    setDniSinFicha(null);
  }

  // La clienta del ticket llena el comprobante; quitarla lo vacía solo si nadie lo cambió a mano después. Su documento
  // pasa con su tipo (`documentoParaComprobante`: DNI, carné o pasaporte desde la tanda 1e, ADR-0288 D-3). La venta igual
  // queda en su ficha: `p_cliente_id`.
  function documentoDeClienta(c: Clienta) {
    return documentoParaComprobante(c.documentoTipo, c.documentoNumero) ?? { tipo: "dni" as const, numero: "" };
  }
  function elegirClienta(c: Clienta) {
    const doc = documentoDeClienta(c);
    setClienta(c);
    setClienteDocIdentidad(doc.tipo);
    setClienteNumDoc(doc.numero);
    setClienteNombre(c.nombre ?? "");
    setCelularBoleta(ajustarCelular(c.celular ?? ""));
  }
  // El DNI escrito en el comprobante une la ficha sola (ADR-0718). No toca el documento: lo escribió quien cobra. El nombre
  // lo pone la propia caja del DNI («De la ficha del cliente») y el celular solo si estaba vacío.
  const documentoDelTicket = { tipoComprobante, identidad: clienteDocIdentidad, numero: clienteNumDoc };
  const dniEnComprobante = dniDelComprobante(documentoDelTicket);
  useFichaPorDni({
    dni: dniEnComprobante,
    quitado: dniSinFicha,
    hayClienta: clienta !== null,
    activo: puedeBuscarClienta && !loading && !envio.incierto,
    onEncontrada: (c) => {
      setClienta({ ...c, porDocumento: true });
      setCelularBoleta((v) => v || ajustarCelular(c.celular ?? ""));
    },
  });
  // Un dígito corregido, factura u otro documento: la ficha unida sola se suelta, con lo que ella había llenado.
  const sueltaFicha = !loading && !envio.incierto && seSueltaLaFicha(clienta, documentoDelTicket);
  // El cupón canjeado con SUS puntos se va con la ficha (si no, quedaría en la compra de otra persona). Uno escrito por código es
  // al portador y se queda.
  function soltarCuponDeSusPuntos() {
    if (cuponClub.cupon?.origen !== "puntos") return;
    cuponClub.quitar();
    setCuponSoltado((n) => n + 1);
  }
  const [cuponSoltado, setCuponSoltado] = useState(0);
  useEffect(() => {
    if (cuponSoltado > 0) avisar.aviso("Se quitó el cupón de sus puntos", { detalle: "La venta ya no está en su ficha." });
  }, [cuponSoltado]);
  // Se ajusta al dibujar (no en un efecto): así ningún cuadro llega a mostrar la ficha de otro DNI.
  if (sueltaFicha && clienta) {
    setClienteNombre((v) => (v === (clienta.nombre ?? "") ? "" : v));
    setCelularBoleta((v) => (v === ajustarCelular(clienta.celular ?? "") ? "" : v));
    soltarCuponDeSusPuntos();
    setClienta(null);
  }
  /** «Quitar» bajo el DNI: la boleta sigue con ese DNI, la venta no entra en la ficha. */
  function quitarFichaDelDni() {
    if (!clienta?.documentoNumero) return;
    setDniSinFicha(clienta.documentoNumero);
    setCelularBoleta((v) => (v === ajustarCelular(clienta.celular ?? "") ? "" : v));
    soltarCuponDeSusPuntos();
    setClienta(null);
  }

  function quitarClienta() {
    if (clienta) {
      if (celularBoleta === ajustarCelular(clienta.celular ?? "")) setCelularBoleta("");
      const doc = documentoDeClienta(clienta);
      if (clienteNumDoc === doc.numero && clienteDocIdentidad === doc.tipo) {
        setClienteNumDoc("");
        setClienteDocIdentidad("dni");
      }
      if (clienteNombre === (clienta.nombre ?? "")) setClienteNombre("");
    }
    setClienta(null);
  }

  // Lo que viaja a Apartados: las prendas del catálogo. Una «Prenda sin registrar» no se aparta (no tiene variante
  // propia): se dice, en vez de perderla en silencio.
  function lineasParaLlevar(accion: string) {
    const sinRegistrar = carrito.filter((it) => it.varianteId === ID_CARGO_ESPECIAL).length;
    if (sinRegistrar > 0) avisar.aviso(`La prenda sin registrar no se puede ${accion}: sigue en el ticket.`);
    return carrito.filter((it) => it.varianteId !== ID_CARGO_ESPECIAL).map((it) => ({ varianteId: it.varianteId, cantidad: it.cantidad }));
  }
  function apartarDesdeTicket() {
    const lineas = lineasParaLlevar("apartar");
    if (lineas.length === 0) return;
    // ADR-0584: el descuento puesto a mano viaja con las prendas (Apartados lo vuelve a exigir con las reglas de la venta).
    const { descuentos, sinLlevar } = descuentosDelTicket(carrito.filter((it) => it.varianteId !== ID_CARGO_ESPECIAL));
    dejarDescuentosParaApartar(lineas, descuentos);
    if (sinLlevar > 0) {
      avisar.aviso(
        sinLlevar === 1
          ? "Una prenda tenía dos descuentos distintos en el ticket: llega a Apartar sin descuento. Vuelve a ponérselo allá."
          : `${sinLlevar} prendas tenían descuentos distintos en el ticket: llegan a Apartar sin descuento. Vuelve a ponérselos allá.`,
      );
    }
    setHojaTicket(false);
    router.push(hrefApartarDesdeTicket(lineas));
  }


  function anotarCobro(token: string) {
    guardar(claveCobro, conCobro(cobrosGuardados(leer(claveCobro, [])), { token, total, prendas, enviadoEn: new Date().toISOString() }));
    // Desde aquí el ticket puede quedar cobrado: su foto se borra YA (no en el próximo render) y no se vuelve a guardar hasta que el
    // cobro se resuelva (ADR-0674). Si la pestaña muere ahora, al volver manda el «cobro en duda», nunca un ticket recuperado.
    borrar(claveFoto, "pestana");
    setFotoBloqueada(true);
  }
  function olvidarCobro(token: string) {
    guardar(claveCobro, sinCobro(cobrosGuardados(leer(claveCobro, [])), token));
  }

  async function cobrar(e?: React.FormEvent) {
    e?.preventDefault();
    // El mismo motivo que apaga el botón frena acá.
    if (momento !== "cobrar" || motivoBloqueo !== null || tipoComprobante === null) {
      if (motivoBloqueo) avisar.error(motivoBloqueo);
      return;
    }
    setLoading(true);

    const params: ParamsRegistrarVenta = {
      p_ubicacion_id: ubicacionId,
      p_items: lineasConClub.map((it) => ({
        variante_id: it.varianteId,
        // Solo cuando había de quién elegir: la base toma al único dueño en el resto (ADR-0542).
        empresa_id: duenosParaElegir(duenosPorVariante?.[it.varianteId]) ? duenoVigente[it.varianteId] : undefined,
        cantidad: it.cantidad,
        precio_unitario: it.precioUnitario,
        // Con el cupón, `descuento_unitario` es el TOTAL (el de siempre + la parte del club, sumados al
        // céntimo) y `descuento_club_unitario` la parte del club, que la base recalcula. Sin ventaja del club, el ítem va
        // como siempre.
        ...(conVentajaDelClub ? descuentosParaRegistrar(it.descuentoUnitario, it.descuentoClubUnitario) : { descuento_unitario: it.descuentoUnitario }),
        // Sin descuento viajan como `undefined` (la clave ni aparece en el jsonb) — la
        // RPC los lee con `coalesce(..., '')` y no le importa la diferencia. El motivo describe el descuento SIN el club:
        // una prenda cuyo único descuento es el cupón no lleva motivo (ADR-0288, «Contrato de la tanda 1c»).
        motivo_descuento: it.razonDescuento || undefined,
        motivo_descuento_detalle: it.razonDescuentoOtro || undefined,
        argumento_descuento: it.argumentoDescuento || undefined,
        // Solo el descuento de campaña dice de qué etiqueta vino; la base lo verifica.
        descuento_etiqueta_id: it.razonDescuento === RAZON_CAMPANA ? it.campana?.etiquetaId : undefined,
        // La parte de una oferta de grupo (ADR-0655): ya está dentro de `descuento_unitario`; la base la vuelve a calcular.
        descuento_grupo_unitario: it.descuentoGrupoUnitario > 0 ? it.descuentoGrupoUnitario : undefined,
        oferta_grupo_id: it.descuentoGrupoUnitario > 0 ? (it.ofertaGrupoId ?? undefined) : undefined,
        // «Prenda sin registrar» (ADR-0179): la base exige estos cuatro para dejarla por regularizar.
        descripcion_libre: it.prendaLibre?.descripcion,
        categoria_id: it.prendaLibre?.categoriaId,
        talla_id: it.prendaLibre?.tallaId,
        color_codigo: it.prendaLibre?.colorCodigo,
        // Por qué se anotó a mano (20261106233000): sin motivo las claves ni aparecen y la base la deja «sin motivo».
        ...motivoParaRegistrar(it.prendaLibre?.motivo, it.prendaLibre?.motivoDetalle),
        // `origen_sugerencia` ya no viaja: «Combina bien con» salió del ERP (Felipe 2026-11-13); la columna guarda lo de antes.
      })),
      // Solo montos > 0 (`venta_pagos` lo exige; una fila bajada a cero mientras se combinaba no
      // viaja). El `recibido` del efectivo va aparte de `monto`, y solo si lo cubre.
      p_pagos: pagosParaRpc(pagos, redondeoEfectivoDisponible),
      // La marca la pone `envio` al mandar (sigue a todo lo demás de `params`).
      p_token: "",
      p_tipo_comprobante: tipoComprobante,
      p_cliente_tipo_doc: clienteTipoDoc,
      p_cliente_num_doc: clienteNumDoc || undefined,
      p_cliente_nombre: clienteNombre || undefined,
      // La clienta del ticket (ADR-0288 D-1): la venta queda en su ficha. Va dentro de `params`, así que también viaja
      // en la cola sin conexión.
      p_cliente_id: clienta?.id ?? undefined,
      p_nota: nota.trim() || undefined,
      // El responsable elegido en el combo (ADR-0161): la venta queda a su nombre (ADR-0163, `asesora_id`).
      p_asesora_id: responsable.elegidoId ?? undefined,
      // El cupón del Club (programa de puntos): el código viaja aquí y la base lo valida, reparte y gasta (una sola vez). Sin cupón no viaja.
      p_codigo_descuento: valeDelTicket ? valeDelTicket.cupon.codigo : undefined,
    };

    const supabase = createClient();
    // ADR-0683: a qué número de una dueña pagó cada Yape, Plin o transferencia. Viaja aparte (`x-cuentas-pagos`); sin nada que pedir, no viaja.
    const pedidoCuentas = conAliadas ? pedidoDeCuentas(pagos, (p) => cuentaDelPago(p, repartoDueno, numerosAliadas)) : [];
    const r = await envio.enviar(huellaDe({ ...params, p_token: undefined }), (token, senal) => {
      // Antes de mandarlo, el cobro queda anotado: si la página se cae ahora, al volver se pregunta por él.
      anotarCobro(token);
      return conCuentasPagos(conDuenoPorLineas(firmar(supabase.rpc("registrar_venta", { ...params, p_token: token }), responsable.firma()).abortSignal(senal), duenoDeLasLineas(params.p_items)), pedidoCuentas);
    });
    // Una ráfaga de clics o de Enter: el primero ya está cobrando.
    if (r.tipo === "ocupado" || r.tipo === "congelado") return;

    if (r.tipo === "incierto") {
      // Sin red: no es un rechazo del servidor, es que el envío no llegó (o llegó y se perdió la respuesta). Se intenta
      // encolar (BACKLOG "resiliencia sin internet", ADR-0036 adaptado) con la MISMA marca: si la venta alcanzó a guardarse,
      // la cola recibe ESA venta en vez de duplicarla. Lo que no se puede encolar queda en duda (`CobroEnDuda`).
      const sinCola = esFalloDeRed(r.error) ? motivoParaNoEncolar(params) : "La respuesta del servidor no llegó completa.";
      if (sinCola === null) {
        const items = carrito.map((it) => ({ varianteId: it.varianteId, cantidad: it.cantidad }));
        const nuevaVenta: VentaEncolada = { token: r.token, ubicacionId, creadoEn: new Date().toISOString(), items, params: { ...params, p_token: r.token }, rechazo: null };
        const nuevaCola = [...cola, nuevaVenta];
        if (!guardar(claveCola, nuevaCola)) {
          setLoading(false);
          setSinColaMotivo("No se pudo guardar la venta sin conexión en este navegador (¿modo privado, almacenamiento lleno?).");
          return;
        }
        // La cola se quedó con la marca: ella la sube (o devuelve la venta que ya estaba) cuando vuelva el internet.
        envio.soltar();
        olvidarCobro(r.token);
        setCola(nuevaCola);
        setLoading(false);
        avisar.exito(`Venta de ${money(total)} guardada sin conexión`, {
          detalle: proformaActiva
            ? `Subirá sola cuando vuelva el internet. ${proformaActiva.numero} sigue «vigente»: márcala luego en Proformas.`
            : "Subirá sola cuando vuelva el internet.",
        });
        setProformaActiva(null);
        // El responsable ya viaja dentro de la venta encolada (`p_asesora_id`); el combo vuelve a vacío.
        responsable.despues(null);
        setHojaTicket(false);
        setOk({ total, prendas, recibo: null, estado: null, offline: true });
        setCarrito([]);
        setDuenoDeLinea({});
        limpiarComprobante();
        return;
      }
      setLoading(false);
      setSinColaMotivo(sinCola);
      responsable.despues(r.error);
      return;
    }

    if (r.tipo === "error") {
      const error = r.error;
      // La base dijo que no: no se guardó nada. El cobro anotado ya no está en el aire, y el ticket vuelve a tener su foto.
      olvidarCobro(r.token);
      setFotoBloqueada(false);
      setLoading(false);
      // La base rechazó el cupón del Club (programa de puntos: otra caja lo usó, venció, la compra bajó del mínimo…): se quita, se vuelve a
      // leer lo que la base sabe y se dice. La venta NO se vuelve a mandar sola sin el cupón: el total subió y el cliente tiene que saberlo.
      const rechazoCupon = valeDelTicket ? rechazoDelCupon(error.hint) : null;
      if (rechazoCupon) {
        cuponClub.apagarTrasRechazo();
        avisar.error(traducirError(error, "registrar la venta"), { detalle: rechazoCupon.detalle });
        responsable.despues(error);
        return;
      }
      // El error de stock de la base no trae el nombre de la prenda; la pantalla sí lo
      // puede deducir comparando el ticket con lo que sabe del stock (un ticket retomado
      // pudo quedarse sin unidades mientras esperaba). Si no lo encuentra, va el genérico.
      const porStock = /stock insuficiente|stock_cantidad_no_negativa/i.test(`${error.message} ${error.details ?? ""}`);
      // Otra caja pudo vender la misma prenda (la pantalla ya no se recarga entera tras cada venta, ADR-0192): antes
      // de decir cuántas quedan se releen las prendas del ticket, y la grilla queda al día de paso. Si la relectura
      // falla, se usa lo que la pantalla ya sabía.
      const releido = porStock ? await releerStock(carrito.map((it) => it.varianteId)) : null;
      const quedan = (id: string) => {
        const base = releido?.cobrable.get(id) ?? variantesConOverlay.find((x) => x.varianteId === id)?.stockAqui;
        if (base === undefined) return undefined;
        // Lo releído viene de la base, sin la cola sin conexión: se le descuenta igual que el overlay.
        return releido?.cobrable.has(id) ? Math.max(0, base - (stockComprometido(cola).get(id) ?? 0)) : base;
      };
      // Con el almacén RELEÍDO (el estado todavía no se pinta en este mismo instante): si otra caja vendió lo del piso
      // y en el almacén hay, el aviso lo dice en vez de «ya no tiene stock» — la clienta ya está pagando (D-40).
      const almacenDe = (id: string) =>
        releido?.almacen.has(id) ? releido.almacen.get(id) : variantesConOverlay.find((x) => x.varianteId === id)?.almacenAqui;
      const cortas = porStock
        ? carrito.flatMap((it) => {
            const q = quedan(it.varianteId);
            return it.varianteId !== ID_CARGO_ESPECIAL && q !== undefined && it.cantidad > q
              ? [{ nombre: `${it.referencia} (${codigoPrenda(it)})`, piso: q, almacen: almacenDe(it.varianteId) }]
              : [];
          })
        : [];
      if (cortas.length > 0) {
        const { titulo, detalle } = avisoCortas(cortas, ubicacionEtiqueta);
        avisar.error(titulo, { detalle });
      } else {
        avisar.error(traducirError(error, "registrar la venta"));
      }
      // Si la base rechazó por el responsable (marcó salida entre que se eligió y se cobró), vacía y relee.
      responsable.despues(error);
      return;
    }

    // Se guardó (o, tras una duda, la base dijo que ya estaba): el cobro anotado ya no está en el aire.
    olvidarCobro(r.token);
    setSinColaMotivo(null);
    await ventaRegistrada(r.tipo === "ok" ? (r.data as string | null) : typeof r.datos.venta_id === "string" ? r.datos.venta_id : null);
  }

  /**
   * Por qué un cobro sin conexión NO se puede guardar para subir solo; `null` si se puede. Con el canje del club (D-5) otra tienda
   * podría canjearlo a la vez; y una venta que deja una
   * prenda en 0 necesita que el servidor lo confirme (ADR-0013). Ese cobro queda en duda (`CobroEnDuda`) hasta saber qué pasó.
   */
  function motivoParaNoEncolar(params: ParamsRegistrarVenta): string | null {
    if (conVentajaDelClub && llevaCanje(params)) {
      const { titulo, detalle } = cuponSinConexion();
      return `${titulo}. ${detalle ?? ""}`.trim();
    }
    const stockOverlay = new Map(variantesConOverlay.map((v) => [v.varianteId, v.stockAqui]));
    const items = carrito.map((it) => ({ varianteId: it.varianteId, cantidad: it.cantidad }));
    if (!carritoPasaElUmbral(items, stockOverlay)) {
      return "Sin conexión, esta venta dejaría alguna prenda en 0 sin que el servidor lo confirme (ADR-0013).";
    }
    return null;
  }

  /** ¿Quedó el cobro que está en duda? Con «sí», sigue como cualquier venta registrada; con «no», el ticket se suelta tal cual. */
  async function revisarCobro() {
    if (revisandoCobro) return;
    setRevisandoCobro(true);
    const token = envio.instantanea()?.marca.token ?? null;
    const res = await envio.revisar();
    setRevisandoCobro(false);
    if (res.tipo === "sin_respuesta") {
      avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
      return;
    }
    if (token) olvidarCobro(token);
    setSinColaMotivo(null);
    if (res.tipo === "hecho") {
      setLoading(true);
      await ventaRegistrada(typeof res.datos.venta_id === "string" ? res.datos.venta_id : null);
      return;
    }
    // No quedó ninguna venta: el ticket vuelve a tener su foto (ADR-0674).
    setFotoBloqueada(false);
    avisar.aviso(`El cobro de ${money(total)} no se registró`, {
      detalle: "No quedó ninguna venta guardada. El ticket sigue igual: revísalo y cobra de nuevo.",
    });
  }

  /** Lo que sigue a una venta que quedó en la base: la proforma, SUNAT, el comprobante, el celular y la hoja «Venta registrada». */
  async function ventaRegistrada(ventaId: string | null) {
    const supabase = createClient();
    // El comprobante ya se emitió en la MISMA transacción que la venta
    // (0011_venta_con_comprobante.sql) — esta consulta es solo para mostrar su
    // serie-número; nunca puede "fallar en emitir" por separado.
    let recibo: ReciboVenta | null = null;
    let estado: EstadoComprobante | null = null;
    if (ventaId && proformaActiva) {
      // Paso 2 del cobro de una proforma: la venta ya movió stock, caja y comprobante; esto solo la enlaza.
      // Si falla, la venta está bien y no se cobró dos veces: se avisa y se marca desde Proformas.
      const { error: errorMarcar } = await supabase.rpc("marcar_proforma_cobrada", { p_proforma_id: proformaActiva.id, p_venta_id: ventaId });
      if (errorMarcar) avisar.aviso(`La venta quedó bien, pero ${proformaActiva.numero} sigue «vigente»`, { detalle: traducirError(errorMarcar, "marcar la proforma como cobrada") });
    }
    if (ventaId && delPisoId) {
      // La medida del cobro (ADR-0701, actividad 5): la venta queda unida al ticket que se armó en el piso. Si falla, la venta está bien
      // y solo se pierde esa medida: no se avisa a la caja por algo que no la afecta.
      void marcarTicketCompartidoCobrado(supabase, delPisoId, ventaId);
    }
    if (ventaId) {
      // D-60: se declara sola a SUNAT, y de paso se reintenta lo que quedó en la cola de esta sede.
      enviarVentaASunat(ventaId);
      void barrerColaSunat(ubicacionId);
      const { data: comp } = await supabase.from("comprobantes").select("tipo, serie, numero, estado, created_at").eq("venta_id", ventaId).maybeSingle();
      if (comp && (comp.tipo === "boleta" || comp.tipo === "factura" || comp.tipo === "nota_venta")) {
        estado = comp.estado as EstadoComprobante;
        // Sale de lo que se acaba de cobrar (mismos ítems, descuentos y pagos que vio la
        // cajera, con el vuelto) más lo que la base asignó: serie, número y fecha.
        recibo = armarRecibo({
          comprobante: { tipo: comp.tipo, serie: comp.serie, numero: comp.numero, created_at: comp.created_at },
          sede: ubicacionEtiqueta,
          cliente: { tipoDoc: clienteTipoDoc, numDoc: clienteNumDoc || null, nombre: clienteNombre.trim() || null },
          // Con el cupón, cada prenda con su descuento TOTAL (el de `venta_items`): el papel dice lo que se cobró.
          lineas: lineasConClub.map((it) => ({
            cantidad: it.cantidad,
            referencia: it.referencia,
            codigo: codigoPrenda(it),
            precioUnitario: it.precioUnitario,
            descuentoUnitario: conVentajaDelClub
              ? descuentosParaRegistrar(it.descuentoUnitario, it.descuentoClubUnitario).descuento_unitario
              : it.descuentoUnitario,
          })),
          // Lo que se registró: el efectivo ya cobrado en monedas y, aparte, el redondeo (ADR-0311). El total y el IGV siguen exactos.
          pagos: pagosCobrados(pagos, redondeoEfectivoDisponible).pagos,
          redondeo: pagosCobrados(pagos, redondeoEfectivoDisponible).redondeo,
          tasaIgv: 0.18,
          atendio: atendioDelTicket(responsable.lista.elegibles, responsable.elegidoId),
          // El papel muestra el descuento de cada prenda: dice cuánto de eso es del cupón del Club.
          cupon: valeDelTicket ? { monto: valeDelTicket.monto } : null,
        });
      }
    }

    // El celular de la boleta, si el cliente no tenía uno, se guarda TAMBIÉN en su ficha (ADR-0288 act. o, actividad 2): una llamada
    // aparte, DESPUÉS de que la venta ya quedó guardada. Si falla (red, módulo, función aún sin pegar en producción), la venta
    // sigue bien y solo se avisa que la ficha quedó sin celular; la base nunca cambia el celular de una ficha que ya lo tiene.
    let celularEnFicha: CelularEnFicha | null = null;
    const celularParaFicha = ventaId && clienta ? celularParaLaFicha({ clienta, celularBoleta, tipoComprobante, puedeGuardarEnFicha: puedeBuscarClienta }) : null;
    if (celularParaFicha && clienta) {
      try {
        celularEnFicha = resultadoDeGuardarCelular(
          await firmar(supabase.rpc("agregar_celular_clienta", { p_id: clienta.id, p_celular: celularParaFicha }), responsable.firma()),
        );
      } catch {
        celularEnFicha = "no_se_pudo";
      }
    }

    setLoading(false);
    responsable.despues(null);
    setHojaTicket(false);
    const venta: VentaOk = {
      total,
      prendas,
      recibo,
      estado,
      offline: false,
      cupon: valeDelTicket ? { monto: valeDelTicket.monto } : null,
      ventaId: ventaId ?? null,
      // El WhatsApp de esta boleta: el que quedó en el paso Comprobante (de su ficha, o escrito ahí). Sin él, no se ofrece el botón.
      celular: tipoComprobante === "nota_venta" ? null : celularBoleta || null,
      celularEnFicha,
    };
    // «Imprimir solo al cobrar» (de fábrica en un computador, `lib/imprimir-al-cobrar.ts`): la boleta sale sola y Vender vuelve a una
    // venta nueva sin la hoja; el aviso al cobrar dice cómo va (`AvisoAlCobrar`). En el celular la boleta va a la caja, también sin hoja
    // (2026-11-25). La hoja sigue para lo que tiene algo que ver o hacer: el WhatsApp, sin conexión o sin comprobante.
    const queHacer = queHacerEnEsteEquipo(venta);
    if (venta.recibo && (queHacer === "imprimir-sin-hoja" || queHacer === "mandar-sin-hoja")) {
      const conRecibo = { ...venta, recibo: venta.recibo };
      // Aquí imprime `ImpresionAlCobrar`; en el celular, la pide a la caja el aviso (`colaDeLaCaja.ts`) y la tuerca cuenta las que esperan.
      if (queHacer === "imprimir-sin-hoja") setImpresion({ venta: conRecibo, vez: 1 });
      setAvisoCobro({ venta: conRecibo, donde: queHacer === "imprimir-sin-hoja" ? "aqui" : "caja", fase: "imprimiendo" });
      volverAArmar();
    } else {
      avisar.exito(`Venta de ${money(total)} registrada`, { detalle: recibo ? `${ETIQUETA_TIPO[recibo.tipo]} ${textoNumeroRecibo(recibo)}` : `${prendas} ${prendas === 1 ? "prenda" : "prendas"} · ${ubicacionEtiqueta}` });
      setOk(venta);
    }
    // El cupón se gastó con esta venta (o no se usó): la próxima empieza sin él, y los puntos de la clienta se leen de nuevo.
    cuponClub.quitar();
    cuponClub.recargar();
    const vendidas = carrito.map((it) => ({ varianteId: it.varianteId, cantidad: it.cantidad }));
    setCarrito([]);
        setDuenoDeLinea({});
    limpiarComprobante();
    // Cobrada la proforma, se quita `?proforma=` de la dirección (si no, recargar la volvería a pedir).
    if (proformaActiva) {
      setProformaActiva(null);
      setConfirmoVencida(false);
      router.replace("/vender");
    } else trasVender(vendidas);
  }

  // Al cerrar «Venta registrada» (o al cobrar sin ella) el ticket vuelve a «armar»: la venta
  // siguiente arranca por las prendas, no por el cobro.
  function volverAArmar() {
    // Cada venta vuelve a preguntar cómo pagó la clienta: heredar los medios de la
    // anterior sería el mismo dato fantasma que la preselección que se quitó.
    setPagos([]);
    setNota("");
    responsable.limpiar();
    setMomento("armar");
  }

  function cerrarVentaRegistrada() {
    setOk(null);
    volverAArmar();
  }

  /** La boleta que salió sola al cobrar ya se mandó (o no): el aviso al cobrar lo dice. Si la cajera ya lo cerró con «Nueva venta» y la
   *  boleta no salió, un aviso de esquina lo dice con «Reintentar»: no se le abre una hoja encima de la venta que está armando. */
  function terminoLaImpresion(actual: { venta: VentaOk & { recibo: ReciboVenta }; vez: number }, fin: FinBoleta) {
    // Solo si sigue siendo la de ahora: una impresión que termina tarde no se lleva la de la venta siguiente.
    setImpresion((enCurso) => (enCurso === actual ? null : enCurso));
    const salio = fin !== "frenada" && fin !== "fallo";
    if (avisoCobroAhora.current?.venta === actual.venta) {
      setAvisoCobro((a) => (a && a.venta === actual.venta ? { ...a, fase: salio ? "impresa" : "fallo" } : a));
    } else if (!salio) {
      avisar.error(`La boleta ${textoNumeroRecibo(actual.venta.recibo)} no salió`, {
        accion: { texto: "Reintentar", onClick: () => setImpresion({ venta: actual.venta, vez: actual.vez + 1 }) },
      });
    }
  }

  /** «Imprimir otra copia» (o «Reintentar», si no salió) desde el aviso al cobrar: otra impresión de la misma boleta. */
  function reimprimirDelAviso() {
    if (!avisoCobro) return;
    const venta = avisoCobro.venta;
    setImpresion((enCurso) => ({ venta, vez: (enCurso?.vez ?? 1) + 1 }));
    setAvisoCobro({ ...avisoCobro, fase: "imprimiendo" });
  }

  // La hoja de cobro (Felipe, 2026-10-02): en escritorio entra sobre el catálogo y confirma el formulario del ticket desde
  // afuera; en el celular va dentro de la hoja del ticket (`compacta`), donde ese formulario ya la contiene.
  const hojaDeCobro = (compacta: boolean) => (
    <HojaDeCobro
      total={total}
      prendas={prendas}
      medios={mediosCobro}
      pagos={pagos}
      restante={restante}
      vuelto={vuelto}
      cobroEfectivo={cobroEfectivo}
      onTocarMedio={tocarMedio}
      maquinas={maquinasCobro}
      onMaquina={cambiarMaquina}
      numeroADar={numeroADar}
      preguntasNumero={preguntasNumero}
      onNumero={cambiarNumero}
      onMontoPago={cambiarMontoPago}
      onRecibido={cambiarRecibido}
      tipoComprobante={tipoComprobante}
      onTipoComprobante={setTipoComprobante}
      documento={
        tipoComprobante && (
          <fieldset disabled={bloqueado}>
            <DocumentoDelComprobante
              tipoComprobante={tipoComprobante}
              identidad={clienteDocIdentidad}
              onIdentidad={setClienteDocIdentidad}
              numero={clienteNumDoc}
              onNumero={setClienteNumDoc}
              nombre={clienteNombre}
              onNombre={setClienteNombre}
              sinNumero={tipoComprobante === "factura" ? undefined : "Sin documento sale a «Cliente varios»."}
              nombreDeFicha={nombreDeFichaParaComprobante(clienta, clienteDocIdentidad, clienteNumDoc)}
            />
            {clienta?.porDocumento && (
              <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-secundario">
                <span>La venta queda en su ficha.</span>
                <button type="button" className="btn-cayla btn-enlace min-h-6" onClick={quitarFichaDelDni}>
                  Quitar
                </button>
              </p>
            )}
            {/* Un solo hijo a propósito: `.hoja-cobro-doc > fieldset > div:has(> :nth-child(2))` (globals.css) acomoda en dos columnas
                todo `div` con dos hijos, y esta caja va en su propia fila. */}
            {tipoComprobante !== "nota_venta" && (
              <div className="mt-3">
                <CampoCelular
                  id="comprobante-celular"
                  etiqueta={
                    <>
                      Celular para enviarle la {tipoComprobante === "factura" ? "factura" : "boleta"} por WhatsApp{" "}
                      <span className="normal-case tracking-normal">(opcional)</span>
                    </>
                  }
                  valor={celularBoleta}
                  onValor={setCelularBoleta}
                />
              </div>
            )}
            {/* La nota va FUERA de la caja del campo a propósito: ese `div` debe seguir con un solo hijo (ver arriba). */}
            {notaCelularBoleta && <p className="mt-1 text-sm text-tinta/60">{notaCelularBoleta}</p>}
          </fieldset>
        )
      }
      faltaDocumento={
        facturaSinRuc ? "Falta el RUC" : problemaDelComprobante
      }
      motivoBloqueo={motivoBloqueo}
      loading={loading}
      bloqueado={bloqueado}
      formId="ticket-pos"
      onVolver={() => setMomento("armar")}
      compacta={compacta}
      tipos={tiposComprobante}
    />
  );

  // El cliente del ticket: arriba de la lista. En el celular su hoja la abre el chip «Cliente» del mostrador (`mando`).
  const veEnTienda = (modulo: AccesoVenta["modulo"]) => accesos.some((a) => a.modulo === modulo);
  const deTurno = [...responsable.lista.elegibles, ...responsable.lista.enPausa];
  const atendiendo = deTurno.find((p) => p.personaId === responsable.elegidoId);
  const quienAtiende = atendiendo ? (nombresCortos(deTurno.map((p) => p.nombre)).get(atendiendo.nombre) ?? atendiendo.nombre) : null;
  const clienteNodo = (mando?: { abierta: boolean; onAbierta: (abierta: boolean) => void }) => (
    <ClientaDelTicket
      clienta={clienta}
      onElegir={elegirClienta}
      // Unida sola por el DNI: quitarla no borra el documento que tecleó quien cobra.
      onQuitar={clienta?.porDocumento ? quitarFichaDelDni : quitarClienta}
      bloqueado={bloqueado}
      puedeBuscar={puedeBuscarClienta}
      responsable={responsable}
      onHojaAbierta={setHojaClientaAbierta}
      clubDeLaClienta={clubDeLaClienta}
      puntosDelClub={cuponClub}
      totalDelTicket={conVale.totalSinVale}
      hayArticulos={carrito.length > 0}
      onUsarPuntos={() => setHojaPuntos(true)}
      mando={mando}
    />
  );

  // Lo que se tiene que ver antes de vender, igual en la computadora y en el celular.
  const avisosDeArriba = (
    <>
      {/* Arriba de la bifurcación "caja abierta / caja cerrada" a propósito (ADR-0036,
          addendum "por sede"): una venta guardada sin conexión, o rechazada de verdad al
          subir, se tiene que ver tanto si la caja sigue abierta como si ya cerró. */}
      <PuntoDeVentaColaOffline cola={cola} onDescartar={descartarRechazada} />

      {/* ADR-0328 act. 17: lo que se pidió a otra tienda para un cliente y llegó (o no va a llegar), hasta que alguien le avisa. */}
      <PedidosParaClientes pedidos={pedidosConCliente} sede={{ ubicacionId, etiqueta: ubicacionEtiqueta }} responsable={responsable} ahoraIso={ahoraIso} />

      {/* Cobrando una proforma (ADR-0167): de quién es, y la confirmación si venció. */}
      {proformaActiva && (
        <div role="status" className="anim-revelar flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-sand bg-ambar/[0.07] px-4 py-2.5 text-sm sm:px-6">
          <p className="mr-auto">
            Cobrando la proforma <b className="font-semibold">{proformaActiva.numero}</b>
            {proformaActiva.cliente && <> de {proformaActiva.cliente}</>}. Puedes quitar o cambiar prendas antes de cobrar.
          </p>
          {proformaActiva.confirmacion && (
            <label className="flex cursor-pointer items-start gap-2 text-ambar-profundo">
              <Casilla
                marcada={confirmoVencida}
                onCambio={() => setConfirmoVencida(!confirmoVencida)}
                etiqueta={`${proformaActiva.confirmacion.titulo} ${proformaActiva.confirmacion.casilla}`}
                className="shrink-0"
              />
              <span>
                <b className="font-semibold">{proformaActiva.confirmacion.titulo}</b> {proformaActiva.confirmacion.casilla}
              </span>
            </label>
          )}
          <button
            type="button"
            onClick={soltarProforma}
            className="label-cayla area-dedo rounded-md px-2 py-1 text-xs text-tinta/65 transition-colors vd-pasa-gota hover:text-tinta"
          >
            Soltar
          </button>
        </div>
      )}
    </>
  );

  // El catálogo: en su columna o, en el celular, dentro de la hoja «Buscar» o «Catálogo» (`enHoja`).
  const catalogoNodo = (enHoja?: { foco: boolean }) => (
    <PuntoDeVentaCatalogo
      ubicacionEtiqueta={ubicacionEtiqueta}
      bloqueado={bloqueado}
      // En «Catálogo» (celular) el campo no es el escáner: si lo fuera, cada «Agregar» le devolvería el foco y subiría el teclado.
      buscadorRef={enHoja && !enHoja.foco ? campoDelCatalogo : buscador}
      q={q}
      term={term}
      buscando={buscando}
      colorPedido={busqueda?.colorPedido ?? SIN_COLOR_PEDIDO}
      aviso={aviso}
      onEscribir={(valor) => {
        setQ(valor);
        setAviso(null);
      }}
      onLimpiarBusqueda={() => setQ("")}
      onTeclado={alTeclado}
      onAgregar={agregar}
      onPrendaSinRegistrar={() => setManualAbierto(true)}
      conCamara={esTelefono}
      modoCamara={esTelefono && !buscarPorTexto && !enHoja}
      onAbrirCamara={() => {
        setBuscarPorTexto(false);
        setCamaraAbierta(true);
      }}
      onBuscarPorTexto={() => setBuscarPorTexto(true)}
      categorias={categorias}
      categoria={term ? categoriaBuscando : categoria}
      // Un chip es un desvío de un toque: elegida la categoría, el foco vuelve al escáner.
      onCategoria={(c) => {
        if (term) setCategoriaBuscando(c);
        else setCategoria(c);
        if (!enHoja) buscador.current?.focus();
      }}
      soloConStock={soloConStock}
      onSoloConStock={(valor) => {
        setSoloConStock(valor);
        if (!enHoja) buscador.current?.focus();
      }}
      ocultasSinStock={ocultasSinStock}
      ocultasEnAlmacen={ocultasEnAlmacen}
      topeTarjeta={topeTarjeta}
      // Tocar la prenda abre «Todo de la prenda» en el color que se estaba viendo (ADR-0323). Ya no agrega directo
      // con una sola talla: la tarjeta trae sus propias tallas y «Agregar», y tocar la prenda es mirar todo.
      onAbrirPrenda={(clave, color) => setTarjetaElegida({ clave, color, desdeBusqueda: buscando })}
      prendas={prendasGrilla}
      carrito={carrito}
      enHoja={enHoja}
    />
  );

  // El ticket, una sola vez: en su columna (escritorio) o dentro de la hoja del celular. Mismas props en los dos lados.
  const ticketNodo = (enHoja: boolean, momentoVisto: MomentoTicket = momento) => (
      <PuntoDeVentaTicket
        grupos={grupos.porLinea}
        conOfertas={conOfertas}
            id="ticket-pos"
            bloqueado={bloqueado}
            carrito={carritoConPiso}
            detalles={detallesDelTicket}
            tambienEn={prendasEnOtrosTickets}
            duenosPorVariante={duenosPorVariante}
            duenoElegido={duenoVigente}
            onDueno={(varianteId, empresaId) => setDuenoDeLinea((d) => ({ ...d, [varianteId]: empresaId }))}
            // En el celular la lista de la venta es la del mostrador: la hoja solo cobra, descuenta o muestra la espera.
            listaRef={enHoja && enCelular ? listaDeLaHoja : listaTicket}
            onQuitar={quitar}
            onCantidad={cambiarCantidad}
            descuento={descuento}
            onDescuento={(cambio) => setDescuento((d) => ({ ...d, ...cambio }))}
            onAbrirDescuento={abrirDescuento}
            onAplicarDescuento={aplicarDescuentoAlTicket}
            onQuitarDescuento={quitarDescuentoDelTicket}
            descuentoAparte={!enHoja}
            nota={nota}
            onNota={setNota}
            enEspera={enEspera}
            onDejarEnEspera={pedirDejarEnEspera}
            onMandarACaja={ticketsCompartidos ? mandarACaja : undefined}
            mandandoACaja={mandandoACaja}
            delPiso={{ tickets: ticketsDelPiso, ahora: piso.leidoEn, abriendo: abriendoDelPiso, onVerTodos: () => setHojaDelPiso(true) }}
            onAbrirDelPiso={abrirDelPiso}
            onDescartarDelPiso={setDescartarDelPiso}
            onRetomar={retomar}
            onIrAEspera={verLaEspera}
            onDescartarEspera={pedirDescartar}
            total={total}
            prendas={prendas}
            vale={valeDelTicket}
            onQuitarCupon={cuponClub.quitar}
            onAbrirCodigo={() => setHojaCodigo(true)}
            gana={ganaPuntos}
            pagos={pagos}
            redondeoEfectivo={redondeoEfectivoDisponible}
            tipoComprobante={tipoComprobante}
            cuerpoCobro={enHoja ? hojaDeCobro(true) : undefined}
            loading={loading}
            onCobrar={cobrar}
            momento={momentoVisto}
            onIrACobrar={irACobrar}
            frenoCantidades={enHoja && enCelular ? frenoDeLaHoja : frenoCantidades}
            onVolverATicket={() => setMomento("armar")}
            motivoBloqueo={motivoBloqueo}
            responsable={responsable}
          enHoja={enHoja}
          onCerrarHoja={() => setHojaTicket(false)}
          // En la hoja del celular no va (Felipe 2026-11-25): le quitaba dos líneas a las prendas y en el piso no se usa; la mesa
          // de «Por regularizar» sigue en Existencias y el pie de escritorio la sigue diciendo.
          abajo={enHoja ? undefined : <SinRegistrarDeHoy conteo={sinRegistrarDeHoy} verMesa={verMesaRegularizar} />}
          arriba={
            <>
              {/* Cliente y bolsa en UNA fila (Felipe 2026-10-22): apiladas, las dos franjas le quitaban a la lista de prendas casi
                  70 px. Con un cliente elegido su caja crece y la bolsa queda en un ícono a su derecha. */}
              <div className="flex items-start gap-2 px-5 pt-3 empty:hidden">
                {clienteNodo()}
                <BotonDeBolsas
                  bolsas={bolsas}
                  carrito={carrito}
                  bloqueado={bloqueado}
                  soloIcono={clienta !== null}
                  onAbrir={() => setBolsasAbiertas(true)}
                />
              </div>
            </>
          }
        />
  );

  return (
    // En escritorio (lg) el POS es una pantalla fija: la página no hace scroll, el
    // catálogo y el ticket scrollean cada uno por dentro. La altura es lo que queda
    // bajo la cabecera fija de AppShell: `100dvh` menos el `pt-24 + pb-12` de su
    // `<main>` (9rem). En celular/tablet (apilado) se mantiene el scroll de página:
    // dos scrolls internos uno debajo del otro serían peores que uno solo.
    // «A · Catálogo al aire, ticket en placa» (vender-vidrio-2026-11, Felipe 2026-11-02): sin la tarjeta grande de crema; el catálogo
    // vive sobre la Aurora y el ticket es la placa Serena de su columna (vidrio/vender.css). Sin tarjeta tampoco hay `overflow-hidden`:
    // la lista de resultados del buscador ya no se corta a media prenda en el celular (el arreglo de main del 2026-11-02 queda cubierto).
    <div className="pv-mesa flex flex-col text-tinta max-lg:pb-24 lg:h-[calc(100dvh-9rem)]">
      {/* Sin la franja de arriba (spike «el ticket a lo alto», Felipe 2026-09-26): le quitaba alto al ticket. La columna
          izquierda arranca con la sede, «Apartados» (que se lleva el ticket), «Más» (todo lo demás, con «Hoy» arriba y
          «Cerrar caja» al pie) y la cifra de hoy en chico; el ticket ocupa la columna derecha de arriba abajo.
          Con la caja cerrada, todo esto queda tras la persiana de `CajaCerrada` (ADR-0301) y `inert`: ni el mouse ni el
          teclado llegan, y el único camino es su botón «Abrir caja». La cabecera (sede) y el menú quedan nítidos.
          `grid-rows-[minmax(0,1fr)]`: con la fila implícita (`auto`) los dos paneles nunca encogen por debajo de su
          contenido y el scroll interno de cada uno no se activa. `max-sm:hidden`: en el celular se ve el mostrador (ADR-0773). */}
      {!enCelular && (
      <div
        // `max-lg:[&>aside]:hidden`: bajo `lg` el ticket vive en su hoja; en el primer pintado (servidor, sin saber el
        // ancho) `apilado` todavía es false y el ticket se dibujaba un instante debajo del catálogo en el celular.
        // El ticket mide 420 px cuando hay sitio y cede hasta 320 (el 40 % del ancho): fijo en 420, una laptop de 1024 con
        // el lateral abierto dejaba al catálogo en 190 px — el buscador hecho una pastilla y tarjetas de 90 px (2026-10-02).
        className="grid max-sm:hidden lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_clamp(320px,40%,420px)] lg:grid-rows-[minmax(0,1fr)] lg:gap-5 max-lg:[&>aside]:hidden"
        inert={bloqueado}
      >
        <div className="relative flex min-w-0 flex-col lg:min-h-0">
          <div className="pv-cat-aire anim-revelar flex flex-wrap items-center gap-2 px-4 pt-3 sm:px-6 sm:pt-4">
            <p className="label-cayla mr-2 w-full text-xs text-taupe-profundo sm:w-auto">Venta en tienda · {ubicacionEtiqueta}</p>
            {puedeApartar && <BotonApartados prendas={prendas} onApartar={apartarDesdeTicket} deshabilitado={bloqueado} />}
            {accesos.filter((a) => a.modulo === "existencias").map((a) => <BotonSepararDanada key={a.href} href={a.href} />)}
            <MasDeLaTienda
              accesos={accesos}
              arriba={
                <ResumenDeHoy
                  forma="bloque"
                  ventas={ventasDeHoy.ventas}
                  fallo={ventasDeHoy.fallo}
                  meta={metaVentaDiaria}
                  ubicacionEtiqueta={ubicacionEtiqueta}
                  verCaja={accesos.some((a) => a.modulo === "caja")}
                  verHistorial={accesos.some((a) => a.modulo === "historial")}
                />
              }
              pie={
                // D-13: CERRAR la caja solo el líder (candado real en `cerrar_caja`) o la terminal de ventas (ADR-0160).
                !bloqueado && puedeCerrarCaja
                  ? (cerrar) => (
                      <button
                        type="button"
                        onClick={() => {
                          cerrar();
                          abrirCierreDeCaja();
                        }}
                        className="btn-cayla btn-secundario mt-4 flex h-11 w-full items-center justify-center"
                      >
                        Cerrar caja
                      </button>
                    )
                  : undefined
              }
            />
            <ImpresionDelEquipo />
            <span className="ml-auto" data-guia="vender.hoy">
              <ResumenDeHoy
                forma="texto"
                ventas={ventasDeHoy.ventas}
                fallo={ventasDeHoy.fallo}
                meta={metaVentaDiaria}
                ubicacionEtiqueta={ubicacionEtiqueta}
                verCaja={accesos.some((a) => a.modulo === "caja")}
                verHistorial={accesos.some((a) => a.modulo === "historial")}
              />
            </span>
          </div>

          {avisosDeArriba}

          {/* Con la caja cerrada, el catálogo queda tras la persiana y fuera de alcance (`inert` arriba). `disabled` real
              en cada control de adentro igual: es lo que dice «no se puede» si algo llegara sin pasar por la persiana. */}
          <div aria-disabled={bloqueado} className="flex min-h-0 flex-1 flex-col">
            {catalogoNodo()}
          </div>

          {/* La hoja de cobro sobre el catálogo (escritorio). El velo deja ver el catálogo atenuado; tocarlo vuelve al
              ticket, igual que «Volver» o Esc. */}
          {!apilado && momento === "cobrar" && !bloqueado && (
            <>
              <div aria-hidden onClick={() => setMomento("armar")} className="hoja-cobro-velo absolute inset-0 z-30" />
              <section
                aria-label="Cobro"
                // La hoja no scrollea: la cabecera y «Confirmar cobro» van fijos y solo el cuerpo de los pasos lo hace, si de verdad
                // no caben (`HojaDeCobro`). Es un contenedor de tamaño (`container: cobro`) para que se compacte según SU alto.
                className="hoja-cobro hoja-serena absolute inset-y-3 right-3 z-30 flex w-[min(46rem,calc(100%-1.5rem))] flex-col overflow-hidden"
              >
                {hojaDeCobro(false)}
              </section>
            </>
          )}

          {/* La hoja del descuento (Felipe, 2026-11-02, «A · Hoja lateral»): como el cobro, sobre el catálogo y con el ticket quieto a la
              vista. El velo tocado, «Volver» o Esc cierran sin aplicar. En el celular el descuento sigue dentro de la hoja del ticket. */}
          {!apilado && momento === "descuento" && !bloqueado && (
            <>
              <div aria-hidden onClick={() => setMomento("armar")} className="hoja-descuento-velo absolute inset-0 z-30" />
              <section aria-label="Descuento" className="hoja-descuento hoja-serena absolute inset-y-3 right-3 z-30 flex w-[min(46rem,calc(100%-1.5rem))] flex-col overflow-hidden">
                <HojaDeDescuento
                  descuento={descuento}
                  onDescuento={(cambio) => setDescuento((actual) => ({ ...actual, ...cambio }))}
                  carrito={carritoConPiso}
                  vale={valeDelTicket}
                  conOfertas={conOfertas}
                  bloqueado={bloqueado}
                  onAplicar={aplicarDescuentoAlTicket}
                  onQuitar={quitarDescuentoDelTicket}
                  onVolver={() => setMomento("armar")}
                />
              </section>
            </>
          )}
        </div>

        {!apilado && ticketNodo(false)}
      </div>
      )}

      {/* El mostrador del celular (ADR-0773). Al despertar es el MISMO, sin volver a montarse: si se rehacía, el primer toque de quien no
          espera se perdía. La lista y el freno de las cantidades los toma recién en el celular; antes son de la otra cara. */}
      {(enCelular || !despierta) && (
        <div className="sm:hidden">
          <MostradorCelular
            bloqueado={bloqueado}
            carrito={carritoConPiso}
            grupos={grupos.porLinea}
            detalles={detallesDelTicket}
            tambienEn={prendasEnOtrosTickets}
            duenosPorVariante={duenosPorVariante}
            duenoElegido={duenoVigente}
            listaRef={enCelular ? listaTicket : listaDeLaHoja}
            frenoCantidades={enCelular ? frenoCantidades : frenoDeLaHoja}
            total={total}
            prendas={prendas}
            vale={valeDelTicket}
            gana={ganaPuntos}
            nota={nota}
            onNota={setNota}
            aviso={aviso}
            motivo={motivoParaAbrirCobro}
            hayCliente={clienta !== null}
            esperando={enEspera.length}
            delPiso={ticketsDelPiso.length}
            mandando={mandandoACaja}
            catalogoAbierto={hojaCelular === "catalogo"}
            quienAtiende={quienAtiende}
            hoy={
              <ResumenDeHoy
                forma="fila"
                ventas={ventasDeHoy.ventas}
                fallo={ventasDeHoy.fallo}
                meta={metaVentaDiaria}
                ubicacionEtiqueta={ubicacionEtiqueta}
                verCaja={veEnTienda("caja")}
                verHistorial={veEnTienda("historial")}
              />
            }
            avisos={despierta ? avisosDeArriba : null}
            cliente={despierta ? clienteNodo({ abierta: hojaClienteCelular, onAbierta: setHojaClienteCelular }) : null}
            mas={(deLaVenta) => (
              <MasDelMostrador
                accesos={accesos}
                deLaVenta={deLaVenta}
                pendientes={boletasEnCola}
                impresion={<ImpresionDelEquipo loseta />}
                pie={
                  !bloqueado && puedeCerrarCaja
                    ? (cerrar) => (
                        <button
                          type="button"
                          onClick={() => {
                            cerrar();
                            abrirCierreDeCaja();
                          }}
                          className="mv-grande mt-2.5"
                          data-peso="borde"
                        >
                          Cerrar caja
                        </button>
                      )
                    : undefined
                }
              />
            )}
            hacer={{
              quitar: quitarConDeshacer,
              cantidad: cambiarCantidad,
              dueno: (varianteId, empresaId) => setDuenoDeLinea((d) => ({ ...d, [varianteId]: empresaId })),
              descuento: abrirDescuento,
              escanear: () => setCamaraAbierta(true),
              buscar: () => setHojaCelular("buscar"),
              catalogo: () => setHojaCelular("catalogo"),
              sinRegistrar: () => setManualAbierto(true),
              cobrar: irACobrar,
              cliente: () => setHojaClienteCelular(true),
              cupon: () => setHojaCodigo(true),
              quitarCupon: cuponClub.quitar,
              enEspera: pedirDejarEnEspera,
              verEspera: verLaEspera,
              verDelPiso: () => setHojaDelPiso(true),
              bolsa: bolsas.length > 0 ? () => setBolsasAbiertas(true) : undefined,
              // Mandar un ticket va firmado: si falta quién atiende, se pregunta antes y se manda desde ahí.
              mandarACaja: ticketsCompartidos ? () => (responsable.listo ? void mandarACaja() : setHojaCelular("mandar")) : undefined,
              apartar: puedeApartar ? apartarDesdeTicket : undefined,
              atiende: responsable.estado === "admin" || responsable.estado === "respaldo" ? undefined : () => setHojaCelular("atiende"),
            }}
          />
        </div>
      )}

      {/* Apilado (bajo `lg`): la barra fija de cobro (spike 2026-09-26, variante A). Dice cuánto va y abre el ticket en
          una hoja; ya no hay que bajar todo el catálogo para cobrar. También aparece con el ticket vacío si hay tickets
          en espera: sin ella, en el celular no habría cómo retomarlos. Pegada al fondo — desde 2026-09-25 el celular no
          tiene barra de pestañas abajo (el menú es un cajón lateral). */}
      {apilado && !enCelular && !bloqueado && !hojaTicket && (carrito.length > 0 || enEspera.length > 0) && (
        <button
          type="button"
          onClick={() => setHojaTicket(true)}
          data-guia="vender.barra-ticket"
          aria-haspopup="dialog"
          // La isla oscura de lo que llevas elegido (ADR-0479, actividad 12, `barra-abajo`).
          data-tono="tinta"
          className="barra-abajo z-20 flex-nowrap gap-3 py-2.5 pl-3 pr-2.5 text-left max-sm:hidden sm:left-[calc(var(--spacing-lateral)+0.75rem)] lg:hidden"
        >
          <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-crema/10">
            <ShoppingBag className="h-5 w-5" aria-hidden />
            <Globito n={prendas} esquina sobreOscuro late className="absolute -right-1.5 -top-1.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-crema/70">
              {carrito.length > 0
                ? `${prendas} ${prendas === 1 ? "prenda" : "prendas"} · ${carrito.map((it) => it.referencia).join(", ")}`
                : `${enEspera.length} en espera`}
            </span>
            <span key={total} className="anim-asentar block font-display text-xl leading-tight tabular-nums">{money(total)}</span>
          </span>
          <span className="pv-isla-ver label-cayla flex h-10 shrink-0 items-center gap-1 rounded-lg bg-crema px-3 text-xs text-tinta">
            Ver ticket
            <ChevronUp className="h-3.5 w-3.5" aria-hidden />
          </span>
        </button>
      )}

      {enCelular && hojaTicket && (
        <Modal
          titulo={momento === "cobrar" ? "Cobro" : momento === "descuento" ? "Descuento" : "En espera"}
          variante="ticket"
          tamano="mediana"
          onClose={() => {
            setHojaTicket(false);
            setMomento("armar");
          }}
          bloqueado={envio.enviando}
        >
          {(cerrar) => (
            <HojaDelTicketEnCelular momento={momento} cerrar={cerrar}>
              {(visto) => ticketNodo(true, visto)}
            </HojaDelTicketEnCelular>
          )}
        </Modal>
      )}

      {/* «Buscar» y «Catálogo» son la misma hoja: cambia si abre con el teclado listo. */}
      {enCelular && (hojaCelular === "buscar" || hojaCelular === "catalogo") && (
        <Modal
          conCerrar
          titulo={hojaCelular === "buscar" ? "Buscar prenda" : "Catálogo"}
          variante="hoja"
          onClose={() => {
            setHojaCelular(null);
            setQ("");
            setAviso(null);
          }}
        >
          {(cerrar) => (
            <>
              <div className="mv-hoja mv-hoja-catalogo pv-mesa">{catalogoNodo({ foco: hojaCelular === "buscar" })}</div>
              <div className="pie-hoja-fijo pt-2">
                <button type="button" onClick={cerrar} className="mv-grande">
                  {prendas > 0 ? `Listo, ${prendas} ${prendas === 1 ? "prenda" : "prendas"} en la venta` : "Volver a la venta"}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}

      {enCelular && (hojaCelular === "atiende" || hojaCelular === "mandar") && (
        <Modal conCerrar titulo="¿Quién atiende?" variante="hoja" onClose={() => setHojaCelular(null)}>
          {(cerrar) => (
            <div className="mv-hoja">
              <ComboResponsable control={responsable} deshabilitado={mandandoACaja} />
              <button
                type="button"
                disabled={!responsable.listo || mandandoACaja}
                onClick={() => {
                  cerrar();
                  if (hojaCelular === "mandar") void mandarACaja();
                }}
                className="mv-grande mt-5"
              >
                {hojaCelular === "mandar" ? "Mandar a la caja" : "Listo"}
              </button>
            </div>
          )}
        </Modal>
      )}

      {apilado && !enCelular && hojaTicket && (
        // Mientras la venta se envía, la hoja no se cierra (ni con el dedo, ni con el velo, ni con Escape): ADR-0479.
        <Modal titulo="Ticket actual" variante="ticket" tamano="mediana" onClose={() => setHojaTicket(false)} alCerrarEnfocar={buscador} bloqueado={envio.enviando}>
          {ticketNodo(true)}
        </Modal>
      )}


      {hojaDelPiso && (
        <DesdeElPisoModal
          tickets={ticketsDelPiso}
          ahora={piso.leidoEn}
          abriendo={abriendoDelPiso}
          onAbrir={abrirDelPiso}
          onDescartar={setDescartarDelPiso}
          onClose={() => setHojaDelPiso(false)}
        />
      )}

      {descartarDelPiso && (
        <DescartarTicketModal
          nombre={nombreDelTicketDelPiso(descartarDelPiso)}
          prendas={descartarDelPiso.prendas}
          total={descartarDelPiso.total}
          onDescartar={() => void tirarDelPiso(descartarDelPiso)}
          onClose={() => setDescartarDelPiso(null)}
        />
      )}

      {porDescartar && (
        <DescartarTicketModal
          nombre={porDescartar.nombre}
          prendas={porDescartar.prendas}
          total={porDescartar.total}
          onDescartar={() => descartarDeLaEspera(porDescartar.id)}
          onClose={() => setPorDescartar(null)}
        />
      )}

      {cierreConTickets && (
        <TicketsSinCobrarModal
          tickets={pestanas.filter((p) => p.prendas > 0)}
          delPiso={ticketsDelPiso.map((t) => ({ id: t.id, nombre: nombreDelTicketDelPiso(t), prendas: t.prendas, total: t.total }))}
          onSeguir={() => setModalCaja("cerrar")}
          onClose={() => setCierreConTickets(false)}
        />
      )}

      {prendaElegida && (
        <OpcionesDePrendaModal
          prenda={prendaElegida}
          colorClave={tarjetaElegida?.color}
          ubicacionEtiqueta={ubicacionEtiqueta}
          carrito={carrito}
          onAgregar={agregar}
          onQuitar={quitar}
          onClose={() => setTarjetaElegida(null)}
          alCerrarEnfocar={buscador}
          bajadaEnHoja={apilado}
          pie={(color) => {
            // ADR-0328 act. 17: la talla que aquí no hay y otra tienda tiene se puede pedir y apartar para el cliente.
            const candidatos = pedirAOtraSede
              ? candidatosParaPedir(
                  color.tallas.map((t) => ({ varianteId: t.variante.varianteId, talla: t.talla, motivo: motivoNoCobrable(t.variante), stockOtrasSedes: t.variante.stockOtrasSedes ?? [] })),
                  pedirAOtraSede.tiendas,
                )
              : [];
            return (
              <>
                {candidatos.length > 0 && (
                  <PedirEnOtraTienda
                    key={`pedir-${color.clave}`}
                    candidatos={candidatos}
                    onPedir={() => {
                      setTarjetaElegida(null);
                      setPedirApartar({ referencia: prendaElegida.referencia, color: color.color ?? null, candidatos });
                    }}
                  />
                )}
                {/* La talla que no se puede cobrar aquí (spike 2026-09-26, hallazgo 3): la ventana ya dice dónde hay; si al
                    cliente no le sirve esperar, se anota para Compras. Del color que se está mirando. */}
                {color.tallas.some((t) => motivoNoCobrable(t.variante) !== "cobrable") && (
                  <AnotarNoHabia
                    key={color.clave}
                    ubicacionId={ubicacionId}
                    descripcion={descripcionDePrenda(prendaElegida.referencia, color.color)}
                    tallas={color.tallas
                      .filter((t) => motivoNoCobrable(t.variante) !== "cobrable")
                      .map((t) => ({ talla: t.talla ?? "Única", varianteId: t.variante.varianteId }))}
                    clientaId={clienta?.id ?? null}
                    responsable={responsable}
                  />
                )}
              </>
            );
          }}
        />
      )}

      {pedirApartar && (
        <PedirYApartarModal
          ubicacion={{ ubicacionId, etiqueta: ubicacionEtiqueta }}
          referencia={pedirApartar.referencia}
          color={pedirApartar.color}
          candidatos={pedirApartar.candidatos}
          cliente={clienta ? { nombre: clienta.nombre, celular: clienta.celular } : null}
          responsable={responsable}
          alCerrarEnfocar={buscador}
          onClose={() => setPedirApartar(null)}
        />
      )}

      {camaraAbierta && (
        <EscanerCamara
          onCodigo={alEscanear}
          // «Ya está en el ticket · ¿Sumar otra?»: Sumar la agrega sin volver a preguntar; Cambiar cantidad pone el total.
          onSumarOtra={(codigo) => alEscanear(codigo, { sinPreguntar: true })}
          onCantidad={cantidadDesdeCamara}
          // Lo del almacén de esta tienda se agrega desde su fila: la hoja de la bajada sale encima y la cámara no lee mientras tanto.
          onBajar={bajarDesdeCamara}
          pausada={bajadaPorConfirmar !== null}
          // El interruptor «Al ticket / Existencias» (Felipe 2026-10-28): en «Existencias» la cámara lee la etiqueta y dice cuántas hay de
          // cada color y talla de esa prenda en el piso y el almacén, sin tocar el ticket. Sobre las variantes con el stock en vivo.
          consulta={{ leer: (codigo) => consultarExistencias(codigo, variantesVisibles), sede: ubicacionEtiqueta }}
          ticket={{ prendas, total }}
          // La bandeja «Escaneadas» es el ticket: una fila por prenda con su cantidad, y su tacho quita de a una.
          lineas={lineasDeLaCamara}
          onQuitar={quitarUnaDesdeCamara}
          onBuscarPorNombre={() => {
            cerrarCamara();
            if (enCelular) setHojaCelular("buscar");
            else setBuscarPorTexto(true);
          }}
          // En escritorio el ticket ya está al lado: basta cerrar. En el celular vive en su hoja, y se abre.
          // En el mostrador del celular la venta ya está detrás: ese botón pasa directo al cobro (ADR-0773).
          mostrador={enCelular}
          onVerTicket={() => {
            if (carrito.length === 0) return;
            if (enCelular) irACobrar();
            else if (apilado) setHojaTicket(true);
          }}
          onClose={cerrarCamara}
        />
      )}

      {prendasDeLaBajada.length > 0 && bajadaPorConfirmar && (
        <RegistrarBajadaModal
          prendas={prendasDeLaBajada}
          responsable={responsable}
          onConfirmar={() => registrarBajadas(bajadaPorConfirmar)}
          onClose={alCerrarHojaDeBajada}
        />
      )}

      {bolsasAbiertas && (
        <AgregarBolsaModal
          bolsas={bolsas}
          carrito={carrito}
          ubicacionEtiqueta={ubicacionEtiqueta}
          onAgregar={(v) => void agregar(v)}
          onClose={() => setBolsasAbiertas(false)}
          alCerrarEnfocar={buscador}
        />
      )}

      {hojaPuntos && clienta && puntosDelTicket?.miembro && (() => {
        // El rango de lo que se puede canjear en ESTA compra lo decide `opcionesDeCanje` (la misma cuenta que la base).
        const o = opcionesDeCanje(puntosDelTicket.saldo, conVale.totalSinVale, puntosDelTicket.config);
        return o.tipo === "posible" ? (
          <UsarPuntosModal
            clientaId={clienta.id}
            nombre={(clienta.nombre ?? "").trim().split(/\s+/)[0] || "el cliente"}
            saldo={puntosDelTicket.saldo}
            config={puntosDelTicket.config}
            min={o.min}
            max={o.max}
            paso={o.paso}
            totalDelTicket={conVale.totalSinVale}
            responsable={responsable}
            onAplicado={(c) => {
              cuponClub.poner(c);
              cuponClub.recargar();
            }}
            onClose={() => setHojaPuntos(false)}
            alCerrarEnfocar={buscador}
          />
        ) : null;
      })()}

      {hojaCodigo && (
        <CodigoDeCuponModal
          totalDelTicket={conVale.totalSinVale}
          cuponesDeLaClienta={puntosDelTicket?.miembro ? puntosDelTicket.cupones : []}
          nombreClienta={clienta?.nombre ? clienta.nombre.trim().split(/\s+/)[0] : null}
          onAplicar={cuponClub.poner}
          onClose={() => setHojaCodigo(false)}
          alCerrarEnfocar={buscador}
        />
      )}

      {manualAbierto && (
        <PrendaSinRegistrarBajoDemanda
          alFallar={() => setManualAbierto(false)}
          listas={listasPrendaLibre}
          onAgregar={agregarPrendaSinRegistrar}
          // «¿Es alguna de estas?» (A2, auditoría 2026-10-14): las prendas del catálogo que coinciden y se pueden cobrar AHORA en
          // esta sede, sobre el mismo stock en vivo con que la caja deja entrar una prenda al ticket. «Es esta» la agrega como
          // cualquier otra línea: descuenta el piso, lleva su costo, y la cola de regularizar no la recibe.
          posibles={(elegido) => prendasPosibles(variantesVisibles, elegido, (v) => motivoNoCobrable(v) === "cobrable")}
          onEsEsta={(varianteId) => {
            const v = variantesVisibles.find((x) => x.varianteId === varianteId);
            setManualAbierto(false);
            if (v) void agregar(v);
          }}
          // El precio con referencia (A3): cuánto cuestan en el catálogo las prendas de esa categoría, con el precio de esta tienda.
          rangoDePrecio={(categoriaId) => rangoDePreciosDeCategoria(variantesVisibles, categoriaId)}
          onClose={() => setManualAbierto(false)}
          alCerrarEnfocar={buscador}
        />
      )}

      {/* Caja cerrada (ADR-0301): persiana y cartel sobre todo el área de trabajo. Abrir la caja lo puede cualquiera
          (D-13) y es lo primero que se hace, por eso es el único botón. Al abrir, el cartel gira y la persiana sube sola. */}
      <CajaCerrada
        cerrada={bloqueado}
        ubicacionEtiqueta={ubicacionEtiqueta}
        cierreAnterior={cierreAnterior}
        onAbrir={() => setModalCaja("abrir")}
        botonRef={botonAbrirCaja}
        alAbrirEnfocar={buscador}
        aviso={<PuntoDeVentaColaOffline cola={cola} onDescartar={descartarRechazada} />}
      />

      {modalAbrirVisible && (
        // Ancha (`max-w-xl`): angosta, con el aviso «Nadie de turno» pasaba los 800 px de alto (Felipe 2026-10-01).
        <Modal titulo="Abrir caja" tamano="mediana" onClose={() => setModalCaja(null)} alCerrarEnfocar={focoTrasAbrirCaja}>
          {(cerrar) => <AbrirCajaFormV2 ubicacionId={ubicacionId} ubicacionEtiqueta={ubicacionEtiqueta} esperado={fondoUltimoCierre} enHoja onCancelar={cerrar} />}
        </Modal>
      )}
      {modalCerrarVisible && cajaId && (
        <CerrarCajaBajoDemanda cajaId={cajaId} cola={cola} ubicacionId={ubicacionId} onClose={() => setModalCaja(null)} alFallar={() => setModalCaja(null)} />
      )}

      {ok && <VentaRegistradaModal ok={ok} ubicacionEtiqueta={ubicacionEtiqueta} onClose={cerrarVentaRegistrada} alCerrarEnfocar={buscador} />}
      {avisoCobro && (
        <AvisoAlCobrar
          key={avisoCobro.venta.ventaId ?? textoNumeroRecibo(avisoCobro.venta.recibo)}
          venta={avisoCobro.venta}
          donde={avisoCobro.donde}
          faseAqui={avisoCobro.fase}
          onReimprimir={reimprimirDelAviso}
          onClose={() => setAvisoCobro(null)}
          alCerrarEnfocar={buscador}
        />
      )}
      {impresion && (
        <ImpresionAlCobrar
          key={`${impresion.venta.ventaId ?? textoNumeroRecibo(impresion.venta.recibo)}-${impresion.vez}`}
          recibo={impresion.venta.recibo}
          // Con el aviso al cobrar abierto, él dice cómo salió; sin él (una reimpresión desde la esquina), el aviso de siempre.
          conAviso={impresion.vez > 1 && !avisoCobro}
          alTerminar={(fin) => terminoLaImpresion(impresion, fin)}
        />
      )}

      {envio.incierto && (
        <CobroEnDuda
          total={total}
          prendas={prendas}
          sinCola={sinColaMotivo}
          revisando={revisandoCobro}
          reintentando={loading}
          onRevisar={() => void revisarCobro()}
          onReintentar={() => void cobrar()}
        />
      )}
    </div>
  );
}
