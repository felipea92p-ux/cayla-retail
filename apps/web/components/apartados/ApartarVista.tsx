"use client";

import { conDuenoPorLineas, duenoDeLasLineas, duenosParaElegir, variantesSinDueno } from "@/lib/dueno-reglas";
import { useStockPorDueno } from "@/lib/useStockPorDueno";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Volver } from "@/components/ui/Volver";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowRight, ArrowUp, Bookmark, Percent, Camera, Check, ScanBarcode, Search, SearchX } from "lucide-react";
import { Boton } from "@/components/ui/campos";
import { cambiarUbicacionActiva } from "@/app/actions/ubicacion";
import { claveDelSi, preguntaDeSede, type SedeConNombre } from "@/lib/apartar-sede";
import { useSiDeSede } from "@/components/apartados/useSiDeSede";
import { METODOS_PAGO, type MetodoPago } from "@cayla-retail/shared";
import { money } from "@/lib/money";
import type { ItemCarrito, VarianteBusqueda } from "@/components/PuntoDeVenta";
import { LineaDelTicket } from "@/components/punto-de-venta/LineaDelTicket";
import { PieDeGrupo } from "@/components/punto-de-venta/PieDeGrupo";
import { apartadoConGrupos, montoDeVariante, ofertasDeMontoDeFilas, type FilaOfertaDeMonto, type OfertaDeGrupoDeVariante } from "@/lib/ofertas-de-grupo";
import { ICONO_METODO, iconoMetodo } from "@/components/punto-de-venta/iconoMetodo";
import { CabezaPaso } from "@/components/punto-de-venta/CabezaPaso";
import { Ayuda } from "@/components/Ayuda";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CanalDelApartado } from "@/components/apartados/CanalDelApartado";
import { EscanerCamara, precargarLectorQR } from "@/components/EscanerCamara";
import { EntradaMonto } from "@/components/ui/CampoMonto";
import { avisar } from "@/components/ui/Avisos";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { firmaDeApartar } from "@/lib/apartar-ofertas-al-dia";
import { useOfertasAlDia } from "@/lib/useOfertasAlDia";
import { resolverCodigoV2 } from "@/lib/buscar-prenda-v2";
import { codigoPrenda } from "@/lib/prenda-reglas";
import { textoOtrasSedes } from "@/lib/stock-por-sede";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { useIntento } from "@/lib/useIntento";
import { argumentosDeCanal, canalInicialDe, esCanalOnline, ofreceCanal, type CanalVenta, type ModoEntrega } from "@/lib/canales-venta-reglas";
import { huellaDe, type InstantaneaIntento } from "@/lib/intento-reglas";
import { AvisoIntentoIncierto } from "@/components/ui/AvisoIntentoIncierto";
import { descuentoDeCampana, RAZON_CAMPANA, totalDeLineas } from "@/lib/vender-reglas";
import { conStockAjustado } from "@/lib/vender-stock-local";
import { useStockEnVivo } from "@/lib/useStockEnVivo";
import { buscarClienta } from "@/lib/clientas-acciones";
import { nombreDePersona } from "@cayla-retail/shared";
import type { RespuestaPadron } from "@/lib/padron";
import { useConsultaMedia } from "@/lib/useConsultaMedia";
import { MQ_TELEFONO, type EstadoEscaneo, type ResultadoEscaneo } from "@/lib/escaner-reglas";
import { lineasApartables, tomarDescuentosParaApartar, type LineaApartar } from "@/lib/apartar-desde-ticket";
import {
  PLAZO_DIAS,
  adelantoDe,
  apartadoDeFila,
  erroresDelApartado,
  ADELANTO_MINIMO_PCT,
  esConstancia,
  moverActivo,
  encendida,
  resultadosDelBuscador,
  pagosParaRpcApartado,
  pasoDelApartado,
  soloDigitos,
  sumarDiasIso,
  vueltoDelAdelanto,
  type Apartado,
  type FormularioApartado,
  type MedioDevolucion,
  type PagoAdelanto,
  type PedidoApartado,
} from "@/lib/separaciones-reglas";
import { BarraMovil, FotoPrenda, ImporteDePrenda, fechaCorta } from "@/components/apartados/piezas";
import { useTopeDelCobro } from "@/components/apartados/useTopeDelCobro";
import { detalleDelCliente, esperaDeBusqueda, formaDelCliente, sigueEnElPie } from "@/lib/apartar-cliente";
import { adelantoDicho, devolucionDicha } from "@/lib/apartar-adelanto";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { listaDicha, prendaDicha } from "@/lib/lista-dicha";
import { PedirYApartarModal } from "@/components/PedirYApartarModal";
import { ApartadoRegistradoModal } from "@/components/apartados/ModalesApartado";
import { Aviso } from "@/components/ui/Aviso";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { Buscador } from "@/components/ui/Buscador";
import { usePistola } from "@/components/ui/usePistola";
import { Vacio } from "@/components/ui/Vacio";
import { useTrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import { apartadoArmado, avisosDelApartado } from "@/lib/apartados-cambio-de-sede";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Casilla } from "@/components/ui/Casilla";
import { DescuentoApartado, HojaDescuentoApartado } from "@/components/apartados/DescuentoApartado";
import {
  descuentoParaGuardar,
  descuentosVigentes,
  lineaDescontada,
  quitarDelApartado,
  totalDescontado,
  type DescuentosDelApartado,
} from "@/lib/apartar-descuento-reglas";

type Linea = { varianteId: string; cantidad: number };

/** Los pasos del apartado. En computador «clienta» y «adelanto» son el mismo formulario a la derecha; en el celular
 *  (Felipe, 2026-09-26: «Pasos + pestañas abajo») cada uno ocupa la pantalla y la barra de abajo lleva al siguiente. */
type Paso = "ticket" | "clienta" | "adelanto";
/** Adónde lleva lo que falta (el «Sigue: …» del pie y la barra del celular): cada uno es un `#apartar-<lugar>`. */
type LugarDeApartar = "tienda" | "cliente" | "adelanto" | "condiciones" | "responsable";

/** Bajo `lg` las dos columnas se apilan: es el celular (y la tablet en vertical) de la regla de pasos. */
const MQ_APILADO = "(max-width: 1023.98px)";

/** Los campos con un formato que se puede equivocar al tipearlo: su aviso sale al dejar el campo, no recién al confirmar
 *  (en la captura de Felipe un DNI de 9 dígitos pasó sin aviso hasta el final). Los vacíos siguen esperando al intento. */
const CAMPOS_CON_FORMATO = new Set(["celular", "dni", "ruc", "devolucion", "direccionEnvio"]);

/** «Terracota · M»: la variante en una línea, para que dos tallas del mismo modelo no se lean iguales en el ticket. */
// «Hueso, talla S» y «Blusa Emma, hueso, talla S» (ADR-0716): cada dato dice qué es.
const variante = (p: { color: string | null; talla: string | null }) => prendaDicha({ color: p.color, talla: p.talla });
const prendaEntera = (p: { referencia: string; color: string | null; talla: string | null }) => prendaDicha({ nombre: p.referencia, color: p.color, talla: p.talla });

/** Una prenda del buscador de Apartados: la del Punto de venta más lo que esta tienda tiene en su ALMACÉN. Solo se
 *  aparta lo del piso (ADR-0141), pero si la prenda está atrás la colaboradora tiene que saberlo para traerla. */
export type PrendaApartable = VarianteBusqueda & {
  almacenAqui?: number;
  /** «Llevar varias y pagar menos» (ADR-0655, parte 4): la oferta de grupo que hoy rige para la prenda en esta tienda. */
  ofertaGrupo?: OfertaDeGrupoDeVariante | null;
};

const CANTIDAD_DE_LINEA = reglaDeEntero();
/** El nombre de cada medio en la hoja del apartado; el corto cabe en una ficha acostada de 5 por fila. */
const NOMBRE_MEDIO: Record<MetodoPago, string> = { efectivo: "Efectivo", tarjeta: "Tarjeta", yape: "Yape", plin: "Plin", transferencia: "Transferencia" };
const NOMBRE_MEDIO_CORTO: Record<MetodoPago, string> = { ...NOMBRE_MEDIO, transferencia: "Transf." };
/** Los billetes del adelanto: el mínimo (30 %), la mitad y todo. */
// «Mínimo» (la Mínima, ADR-0720): una ciega no supo si «30 %» era una regla o una sugerencia; es el mínimo que exige la base (ADR-0166).
const ATAJOS_ADELANTO = [[ADELANTO_MINIMO_PCT / 100, "Mínimo"], [0.5, "Mitad"], [1, "Todo"]] as const;
const corto = (n: number) => (Number.isInteger(n) ? `S/${n}` : money(n));
const SIN_MONTOS: readonly FilaOfertaDeMonto[] = [];

/** Un paso del cobro ya hecho, en una línea (la Mínima, ADR-0720; Felipe 2026-11-27: «hay que ser compactos»): el visto bueno, lo que
 *  quedó y su «Editar»; debajo, un solo dato en gris. */
function PasoHecho({ titulo, principal, detalle, onEditar }: { titulo: string; principal: string; detalle?: string | null; onEditar: () => void }) {
  return (
    <div className="flex items-start gap-3">
      <span className="hoja-cobro-numero grid shrink-0 place-items-center rounded-full border-[1.5px] border-verde bg-verde font-bold text-crema">
        <Check /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-tinta">
          <span className="sr-only">{titulo}: </span>
          {principal}
        </p>
        {detalle && <p className="text-detalle text-tenue">{detalle}</p>}
      </div>
      <button type="button" onClick={onEditar} className="btn-enlace shrink-0 text-sm" aria-label={`Editar: ${titulo.toLowerCase()}`}>
        Editar
      </button>
    </div>
  );
}

/** El puente de Apartar (ADR-0720; Felipe lo dejó el 2026-11-28, «Sí, se quedan»): quien viene por un apartado que ya existe —a recogerlo,
 *  a pagar una parte o por su adelanto— encuentra adónde ir, con las palabras de antes. No cambia ningún botón ni paso. */
function PuenteAPendientes({ onIr }: { onIr: () => void }) {
  return (
    <>
      ¿Viene a recoger, a pagar o por su adelanto?{" "}
      <button type="button" onClick={onIr} className="btn-enlace">
        Está en Pendientes
      </button>
    </>
  );
}
const OPCION = "rounded-lg transition-colors";
const OPCION_ACTIVA = "bg-papel text-tinta shadow-sm";
const OPCION_INACTIVA = "text-tinta/60 hover:bg-papel/60";
const BOTON_PRINCIPAL =
  "mov-boton flex h-14 w-full items-center justify-between rounded-md bg-tinta px-5 text-crema hover:bg-rojo-profundo disabled:opacity-50 disabled:hover:bg-tinta";

/** El descuento de la campaña que rige HOY, por prenda (la base lo vuelve a exigir al apartar). */
// Misma cuenta que la caja y que `separar_prendas`: el % exacto sobre el precio, al céntimo (ADR-0302).
const descuentoCampana = (p: VarianteBusqueda) => (p.campana ? descuentoDeCampana(p.precio, p.campana.pct) : 0);
const precioFinal = (p: VarianteBusqueda) => totalDeLineas([{ cantidad: 1, precioUnitario: p.precio, descuentoUnitario: descuentoCampana(p) }]);

/** Lo que queda guardado al cambiar de sede y vuelve al regresar (Felipe, 2026-10-11): lo escaneado, los datos del cliente, el
 *  adelanto, la nota y el paso. La marca del envío viaja con él (y si quedó en duda, sigue en duda): es el mismo apartado, y
 *  reintentarlo no lo duplica. */
type ApartadoArmado = {
  lineas: Linea[];
  f: typeof FORMULARIO_VACIO;
  nota: string;
  paso: Paso;
  clientaQ: string;
  clientaId: string | null;
  sinFicha: null | "padron" | "nada";
  intento: InstantaneaIntento | null;
  /** El descuento a mano de cada prenda (ADR-0584). */
  descuentos?: DescuentosDelApartado;
};

const FORMULARIO_VACIO = {
  nombres: "",
  apellidos: "",
  celular: "",
  dni: "",
  comprobante: "boleta" as "boleta" | "factura",
  ruc: "",
  razonSocial: "",
  pagos: [] as PagoAdelanto[],
  devolucionMedio: "yape" as MedioDevolucion,
  devolucionNumero: "",
  devolucionCci: "",
  acepta: false,
  // ADR-0607: por dónde se vende y cómo se entrega. En la tienda no se pregunta: `canal` queda en «tienda» y la entrega, en recojo.
  canal: "tienda",
  modoEntrega: "recojo" as ModoEntrega,
  direccionEnvio: "",
};

export function ApartarVista({
  ubicacionId,
  ubicacionEtiqueta,
  hoy,
  cajaAbierta,
  prendas: prendasProp,
  lineasIniciales,
  apagadas = [],
  veClientas,
  cabecera,
  tiendas = [],
  pedido = null,
  onPedidoHecho,
  canales = [],
  filasMonto = SIN_MONTOS,
  onIrAPendientes,
  sedePropia = null,
  personaId = null,
}: {
  ubicacionId: string;
  ubicacionEtiqueta: string;
  hoy: string;
  cajaAbierta: boolean;
  prendas: PrendaApartable[];
  /** Las prendas que llegan del ticket del Punto de venta («Apartar»): arrancan en la lista, topadas por lo disponible. */
  lineasIniciales?: LineaApartar[];
  /** Lo que la tienda apagó en «Opciones» (paso 5). */
  apagadas?: string[];
  /** El rol de la cuenta ve «Clientas»: sin el módulo, la base rechaza buscar la ficha (ADR-0249, 2026-09-28) y el
   *  buscador por DNI o celular no se ofrece; los datos de la clienta se escriben a mano, como sin ficha. Es de la CUENTA,
   *  no de la tienda: por eso no va en `apagadas`, que es lo que el líder apaga para toda la sede. */
  veClientas: boolean;
  /** Sede, pestañas, «Opciones» y avisos de la hoja: van al tope de la columna izquierda. */
  cabecera?: React.ReactNode;
  /** Las otras tiendas (nombre corto), para pedirles una prenda que aquí no queda (20260927140000). */
  tiendas?: { id: string; nombre: string }[];
  /** Un pedido que ya llegó: su prenda y su clienta arrancan cargadas y se aparta con `separar_pedido_para_apartar`. */
  pedido?: PedidoApartado | null;
  onPedidoHecho?: () => void;
  /** ADR-0607: los canales de venta que opera la cuenta. Solo la tienda (o vacío) = el formulario de siempre. */
  canales?: readonly CanalVenta[];
  /** «Gastar un monto y ahorrar» (ADR-0655, actividad 8): los montos de hoy en esta tienda, tal como llegan de la base. */
  filasMonto?: readonly FilaOfertaDeMonto[];
  /** El puente de Apartar (ADR-0720, Felipe 2026-11-28): quien viene por un apartado que ya existe va a «Pendientes». */
  onIrAPendientes?: () => void;
  /** La tienda donde trabaja quien aparta (`fn_mi_sede_de_partida`), o `null`: el aviso de sede (ADR-0720, act. 2026-11-28). */
  sedePropia?: SedeConNombre | null;
  /** La persona de la sesión: su «Sí, estoy en …» se recuerda el día en este aparato. */
  personaId?: string | null;
}) {
  const router = useRouter();
  // El aviso de sede (ADR-0720, act. 2026-11-28; APT-TRU-0007 se apartó con otra tienda elegida): si quien aparta trabaja en otra tienda que
  // la elegida, Apartar le pregunta «¿Estás en …?» antes de cobrar. «Sí» se recuerda el día; «Cambiar a …» la lleva a la suya, como el
  // selector de arriba, y lo armado aquí queda guardado para esta tienda (`TrabajoPorSede`).
  const preguntaSede = preguntaDeSede({ id: ubicacionId, nombre: ubicacionEtiqueta }, sedePropia);
  const siDeSede = useSiDeSede(claveDelSi(personaId, ubicacionId), hoy);
  const sedePendiente = preguntaSede !== null && siDeSede.leido && !siDeSede.dicho;
  const [cambiandoSede, empezarCambioDeSede] = useTransition();
  // El apartado a medio armar es de SU sede (Felipe, 2026-10-11): el panel monta Apartar con la sede en la key, y lo armado en otra
  // sede quedó guardado en `TrabajoPorSede`. Si se vuelve a una sede con algo armado, se arranca desde ahí. Uno de un pedido, no.
  const { inicial: guardadoDeLaSede, reportar: reportarApartado } = useTrabajoPorSede<ApartadoArmado>(ubicacionId);
  const guardado = pedido ? undefined : guardadoDeLaSede;
  // Stock en vivo (2026-09-25, mismo hueco que Vender — ADR-0018, `lib/useStockEnVivo.ts`): `prendasProp` es la
  // foto del servidor al entrar o tras un `router.refresh()`; `ajustesStock` la corrige con lo que releyó el
  // sondeo mientras la pantalla sigue abierta. Se reinicia si llega una foto nueva del servidor: esa ya es la
  // verdad y no hay que pisarla con una corrección vieja.
  const [ajustesStock, setAjustesStock] = useState<Map<string, number>>(() => new Map());
  const [prendasPropPrevia, setPrendasPropPrevia] = useState(prendasProp);
  if (prendasProp !== prendasPropPrevia) {
    setPrendasPropPrevia(prendasProp);
    setAjustesStock(new Map());
  }
  const prendas = useMemo(() => conStockAjustado(prendasProp, ajustesStock), [prendasProp, ajustesStock]);
  useStockEnVivo(
    ubicacionId,
    useMemo(() => prendasProp.map((p) => p.varianteId), [prendasProp]),
    cajaAbierta,
    (releido) => setAjustesStock((prev) => new Map([...prev, ...releido])),
  );
  const porId = useMemo(() => new Map(prendas.map((p) => [p.varianteId, p])), [prendas]);
  const montos = useMemo(() => ofertasDeMontoDeFilas(filasMonto), [filasMonto]);
  const [texto, setTexto] = useState("");
  // Desde el ticket del Punto de venta llegan ya elegidas; se topan por lo disponible AHORA en el piso y se dice qué
  // no entró (otra caja pudo venderla entre el ticket y esta pantalla), en vez de perderla en silencio.
  const [desdeTicket] = useState(() =>
    lineasApartables(
      lineasIniciales ?? [],
      new Map(prendasProp.map((p) => [p.varianteId, { stockAqui: p.stockAqui, nombre: prendaEntera(p) }])),
    ),
  );
  const [mensaje, setMensaje] = useState<{ tono: "ok" | "error" | "info"; texto: string } | null>(() =>
    guardado
      ? null
      : pedido
      ? { tono: "info", texto: `Llegó de ${pedido.otraSede} para ${pedido.nombres} y está guardada. Cobra su adelanto: al confirmar pasa al piso y queda apartada.` }
      : desdeTicket.noEntraron.length > 0
      ? { tono: "error", texto: `No quedó disponible para apartar: ${desdeTicket.noEntraron.join(", ")}.` }
      : desdeTicket.lineas.length > 0
        ? { tono: "info", texto: "Las prendas del ticket ya están en la lista. Revisa y sigue con los datos del cliente." }
        : null,
  );
  const [activo, setActivo] = useState(0);
  const [ultima, setUltima] = useState<string | null>(null);
  // La prenda de un pedido que llegó está reservada en el almacén: entra sin el tope de «disponible en el piso».
  const escrita = useCantidadEscrita(CANTIDAD_DE_LINEA);
  const [lineas, setLineas] = useState<Linea[]>(() => (pedido ? [{ varianteId: pedido.varianteId, cantidad: pedido.cantidad }] : (guardado?.lineas ?? desdeTicket.lineas)));
  // Las campañas y ofertas de hoy, releídas cada 10 s como en la caja (ADR-0655, casuística 2026-11-16): si para estas prendas cambió un 3x2,
  // un monto o una campaña, la pantalla se rehace con las de ahora en vez de esperar a que `separar_prendas` rechace el apartado.
  useOfertasAlDia(
    ubicacionId,
    cajaAbierta,
    useMemo(() => prendasProp.map((p) => p.varianteId), [prendasProp]),
    useMemo(() => firmaDeApartar(prendasProp, filasMonto), [prendasProp, filasMonto]),
    () => {
      router.refresh();
      if (lineas.length > 0) avisar.aviso("Cambiaron las ofertas de hoy", { detalle: "El apartado ya las tiene. Revisa el total antes de confirmar." });
    },
  );
  // ADR-0542: de quién es lo que se aparta cuando hay unidades de las dos empresas (Lima). Sin respuesta de fábrica.
  const duenosPorVariante = useStockPorDueno(ubicacionId);
  const [duenoDeLinea, setDuenoDeLinea] = useState<Record<string, string>>({});
  // El descuento a mano de cada prenda (ADR-0584), con las reglas de la venta. Se guarda por variante: Apartar junta las unidades.
  const [descuentos, setDescuentos] = useState<DescuentosDelApartado>(() => (pedido ? {} : (guardado?.descuentos ?? {})));
  // La hoja «Descuento» abierta, con las prendas que arrancan marcadas.
  const [hojaDescuento, setHojaDescuento] = useState<string[] | null>(null);
  const faltaDuenoEn = variantesSinDueno(lineas.map((l) => l.varianteId), duenosPorVariante, duenoDeLinea);
  // Leídas una vez, se quitan de la dirección: recargar después de apartar no las debe volver a cargar.
  useEffect(() => {
    if (lineasIniciales?.length) router.replace("/vender/apartados", { scroll: false });
  }, [lineasIniciales, router]);
  // ADR-0584: el descuento puesto a mano en el ticket llega con las prendas. Vive en el almacenamiento de la pestaña (lleva texto
  // escrito: no va en la dirección), así que se lee ya montada la pantalla; se toma una sola vez y solo si es de estas prendas.
  const descuentoDelTicketLeido = useRef(false);
  useEffect(() => {
    if (descuentoDelTicketLeido.current || pedido || guardado || !lineasIniciales?.length) return;
    descuentoDelTicketLeido.current = true;
    const delTicket = tomarDescuentosParaApartar(lineasIniciales);
    if (Object.keys(delTicket).length === 0) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lo dejó el ticket en la pestaña: leerlo al iniciar el estado rompería la hidratación (misma decisión que BajarAlPisoForm)
    setDescuentos(delTicket);
    // Si alguna prenda no entró (aviso de error), ese aviso manda; si no, se dice que el descuento llegó.
    setMensaje((m) => (m?.tono === "info" ? { tono: "info", texto: "Las prendas del ticket ya están aquí, con su descuento." } : m));
  }, [lineasIniciales, pedido, guardado]);
  const [nota, setNota] = useState(guardado?.nota ?? "");
  // La nota es rara: un enlace hasta que se pide (la Mínima, ADR-0720); con algo escrito, el campo queda a la vista.
  const [notaAbierta, setNotaAbierta] = useState(false);
  const [paso, setPaso] = useState<Paso>(guardado?.paso ?? "ticket");
  const [f, setF] = useState(() =>
    pedido
      ? { ...FORMULARIO_VACIO, nombres: pedido.nombres, apellidos: pedido.apellidos, celular: pedido.celular }
      : { ...FORMULARIO_VACIO, canal: canalInicialDe(canales), ...guardado?.f },
  );
  // Lo guardado de otra sesión puede traer un canal que esta cuenta ya no opera: se vuelve al de arranque.
  const canalElegido = canales.some((c) => c.clave === f.canal) ? f.canal : canalInicialDe(canales);
  const conCanal = !pedido && ofreceCanal(canales);
  const esOnline = conCanal && esCanalOnline(canales, canalElegido);
  const modoDeEntrega: ModoEntrega = esOnline ? f.modoEntrega : "recojo";
  const conOtraSede = encendida(apagadas, "otra_sede");
  const [pedir, setPedir] = useState<{ prenda: PrendaApartable; tienda: { id: string; nombre: string; cantidad: number } } | null>(null);
  const [intento, setIntento] = useState(false);
  const [tocados, setTocados] = useState<ReadonlySet<string>>(() => new Set());
  const apilado = useConsultaMedia(MQ_APILADO);
  // Esc cierra la hoja lateral del descuento, como en Vender (un control de adentro que use el Escape lo detiene antes). La del celular es un
  // hoja que sube: ya se cierra sola.
  useEffect(() => {
    if (!hojaDescuento || apilado) return;
    const alEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) setHojaDescuento(null);
    };
    window.addEventListener("keydown", alEscape);
    return () => window.removeEventListener("keydown", alEscape);
  }, [hojaDescuento, apilado]);
  // Teléfono: sin pistola, la etiqueta se lee con la cámara (el mismo escáner de Vender). El lector se baja ya, con red,
  // para que también funcione si después se corta la conexión (ADR-0210).
  const esTelefono = useConsultaMedia(MQ_TELEFONO) && encendida(apagadas, "qr");
  const conClienta = veClientas && encendida(apagadas, "clienta");
  // Clienta por DNI o celular (Apartados v2): si ya tiene ficha, sus datos se llenan solos y el apartado queda ligado a ella.
  const [clientaQ, setClientaQ] = useState(guardado?.clientaQ ?? "");
  const [clientaId, setClientaId] = useState<string | null>(guardado?.clientaId ?? null);
  const [buscandoClienta, setBuscandoClienta] = useState(false);
  // Qué pasó al buscar y no haber ficha: «padron» = el nombre vino de SUNAT; «nada» = hay que escribirlo (ADR-0367).
  const [sinFicha, setSinFicha] = useState<null | "padron" | "nada">(guardado?.sinFicha ?? null);
  // «Buscar primero» (ADR-0720): los campos se abren al tocar «Escribe sus datos», al no encontrarlo o al editar la ficha.
  const [escribirDatos, setEscribirDatos] = useState(false);
  const [editandoCliente, setEditandoCliente] = useState(false);
  // La factura es rara: «Con boleta. ¿Necesita factura?» hasta que se pide.
  const [elegirComprobante, setElegirComprobante] = useState(false);
  const buscadorCliente = useRef<HTMLInputElement>(null);
  const ultimaBuscada = useRef("");
  // Cada búsqueda lleva su número: si mientras tanto se buscó otra cosa o se pasó a escribir, la respuesta vieja se descarta.
  const busqueda = useRef(0);
  const [camaraAbierta, setCamaraAbierta] = useState(false);
  useEffect(() => {
    if (esTelefono) precargarLectorQR();
  }, [esTelefono]);
  // La marca del envío sigue a lo que se manda (/chaos 2026-10-13): si la respuesta se pierde, la vista se congela hasta saber si
  // el apartado quedó; cambiar algo y reenviar con la marca vieja devolvía el apartado anterior.
  const envio = useIntento(pedido ? "separar_pedido_para_apartar" : "separar_prendas", guardado?.intento ?? null);
  const [leyendo, setLeyendo] = useState(false);
  const [revisando, setRevisando] = useState(false);
  const enviando = envio.enviando || leyendo;
  const [registrado, setRegistrado] = useState<{ apartado: Apartado; vuelto: number } | null>(null);
  const escaner = useRef<HTMLInputElement>(null);
  // Apartar guarda en la tienda (cobra un adelanto y deja las prendas no disponibles): pide Responsable (ADR-0161).
  // Viene vacío en cada apartado —como todo el módulo Punto de venta, no propone a quien inició sesión—; el elegido
  // queda como asesora del apartado (`p_asesora_id`), igual que en la venta.
  const responsable = useResponsable({ ubicacionId, etiqueta: ubicacionEtiqueta }, { modo: "atencion" });

  // Lo armado, al día, para `TrabajoPorSede`: si la sede cambia, queda guardado en ESTA sede (Felipe, 2026-10-11).
  const armado = apartadoArmado({
    lineas,
    nombres: f.nombres,
    apellidos: f.apellidos,
    celular: f.celular,
    dni: f.dni,
    ruc: f.ruc,
    razonSocial: f.razonSocial,
    pagos: f.pagos,
    nota,
    buscado: clientaQ,
  });
  // La marca del envío viaja con lo guardado (y si quedó en duda, sigue en duda al volver).
  const instantaneaDelEnvio = envio.instantanea;
  const faseDelEnvio = envio.fase;
  useEffect(() => {
    const prendas = lineas.reduce((a, l) => a + l.cantidad, 0);
    reportarApartado(
      !pedido && armado
        ? {
            etiqueta: ubicacionEtiqueta,
            unidades: prendas,
            trabajo: { lineas, f, nota, paso, clientaQ, clientaId, sinFicha, intento: instantaneaDelEnvio(), descuentos },
            ...avisosDelApartado({ etiqueta: ubicacionEtiqueta, nombres: f.nombres, apellidos: f.apellidos, prendas }),
          }
        : null,
    );
  }, [reportarApartado, pedido, armado, ubicacionEtiqueta, lineas, f, nota, paso, clientaQ, clientaId, sinFicha, faseDelEnvio, instantaneaDelEnvio, descuentos]);

  // Cada prenda con el descuento que de verdad lleva: el puesto a mano si supera a su campaña; si no, la campaña (ADR-0584).
  const conDescuento = descuentosVigentes(descuentos, lineas.map((l) => l.varianteId));
  const lineasConDescuento = lineas.map((l) => lineaDescontada(porId.get(l.varianteId)!, l.cantidad, conDescuento[l.varianteId]));
  const descuentoDe = new Map(lineasConDescuento.map((l) => [l.varianteId, l]));
  // ADR-0655 (parte 4): las ofertas de grupo de lo que se aparta, con la cuenta y el orden de `separar_prendas`; la parte de cada prenda va en
  // `descuento_grupo` y la base la vuelve a exigir. Lo apartado queda con el trato de hoy.
  // El monto (actividad 8): la prenda sin oferta de grupo ni «% menos» suma para él, con la misma cuenta que `separar_prendas`.
  const grupos = apartadoConGrupos(
    // Decisión 2 (Felipe 2026-11-14): con la rebaja de su campaña, la cuenta elige la que más ahorra (nunca las dos).
    lineas.map((l) => {
      const p = porId.get(l.varianteId)!;
      return { varianteId: l.varianteId, cantidad: l.cantidad, precio: p.precio, rebaja: descuentoCampana(p), rebajaPct: p.campana?.pct ?? 0 };
    }),
    Object.fromEntries(lineas.flatMap((l) => {
      const p = porId.get(l.varianteId);
      const o = p?.ofertaGrupo ?? (p?.campana ? null : montoDeVariante(montos, l.varianteId));
      return o ? [[l.varianteId, o] as const] : [];
    })),
  );
  // La prenda que va con su grupo deja su rebaja: vuelve al total (`separar_prendas` hace lo mismo). Un descuento a mano no vuelve: se suma.
  const dejaRebajaC = [...grupos.porVariante].reduce(
    (a, [v, g]) => a + (descuentoDe.get(v)?.razonDescuento === RAZON_CAMPANA ? Math.round(g.dejaRebaja * 100) : 0),
    0,
  );
  const total = (Math.round(totalDeLineas(lineasConDescuento) * 100) - Math.round(grupos.ahorro * 100) + dejaRebajaC) / 100;
  const descontado = (Math.round(totalDescontado(lineasConDescuento) * 100) + Math.round(grupos.ahorro * 100) - dejaRebajaC) / 100;
  /** Quita una prenda del apartado y, con ella, su descuento a mano (si vuelve, vuelve sin él). */
  const quitarPrenda = (varianteId: string) => {
    setLineas((ls) => ls.filter((x) => x.varianteId !== varianteId));
    setDescuentos((d) => quitarDelApartado(d, [varianteId]));
  };
  const prendasEnTicket = lineas.reduce((a, l) => a + l.cantidad, 0);
  const vence = sumarDiasIso(hoy, PLAZO_DIAS);
  // Quién atiende ya no se valida como campo del formulario: lo exige el combo «Responsable», que apaga el botón.
  const formulario: FormularioApartado = { ...f, modoEntrega: modoDeEntrega, asesoraId: responsable.elegidoId, faltaAsesora: false };
  const errores = erroresDelApartado(formulario, total);
  const pasoForm = pasoDelApartado(errores);
  /** Lo que se puso hoy, sin topar: es lo que se dice en el paso, en el botón y en la barra (si pasa del total, el aviso dice por qué). */
  const dejaHoy = Math.round(adelantoDe(f.pagos) * 100) / 100;
  const vuelto = vueltoDelAdelanto(f.pagos);
  // Los tres pasos de la hoja, como los de Cobrar: cada uno está listo cuando la validación real no le pone reparos.
  const clienteOk = pasoForm > 0;
  const pagoOk = !errores.pago;
  const devolucionOk = !errores.devolucion && !errores.acepta;
  const pasoQueSigue = !clienteOk ? 0 : !pagoOk ? 1 : !devolucionOk ? 2 : null;
  const forma = formaDelCliente({ clientaId, clienteOk, editando: editandoCliente, escribirDatos, sinFicha, nombres: f.nombres, apellidos: f.apellidos });
  // El paso 1 se pliega a una línea cuando, ya listo, la persona usa el adelanto o la devolución: nunca mientras escribe en él. Con el
  // CLIC y no al apretar el mouse: lo de abajo sube al plegarse y, si subiera antes de soltar, el clic caería en otra ficha. En el
  // celular cada paso es su propia pantalla, y con un dato del cliente mal se vuelve a abrir solo (deja de estar listo).
  const [plegarCliente, setPlegarCliente] = useState(false);
  const clientePlegado = plegarCliente && clienteOk && !apilado;
  // Se pliega DESPUÉS del clic, nunca en su captura: React repinta al cerrar la captura, y la casilla «Se lo leí» (controlada) perdía su
  // marca antes de que llegara su onChange (prueba a ciegas 2026-11-28: el primer toque no marcaba, 3 de 3).
  const plegarSiListo = () => {
    if (clienteOk && !plegarCliente) window.setTimeout(() => setPlegarCliente(true), 0);
  };
  const [plegarPago, setPlegarPago] = useState(false);
  const pagoPlegado = plegarPago && pagoOk;
  const plegarPagoSiListo = () => {
    plegarSiListo();
    if (pagoOk && !plegarPago) window.setTimeout(() => setPlegarPago(true), 0);
  };
  const [plegarDevolucion, setPlegarDevolucion] = useState(false);
  const devolucionPlegada = plegarDevolucion && devolucionOk && !apilado;
  const plegarTodoSiListo = () => {
    plegarPagoSiListo();
    if (devolucionOk && !plegarDevolucion && !apilado) window.setTimeout(() => setPlegarDevolucion(true), 0);
  };
  // A dónde se le devuelve: con su celular ya se sabe y se le lee; el medio y el número se abren con «Cambiar» (o si no hay número que sirva).
  // Una vez abiertos, no se cierran mientras se escribe en ellos.
  const [elegirDevolucion, setElegirDevolucion] = useState(false);
  const dev = devolucionDicha({ medio: f.devolucionMedio, numero: f.devolucionNumero, celular: f.celular, cci: f.devolucionCci });
  const devolucionAbierta = elegirDevolucion || f.devolucionMedio === "transferencia" || dev.numero === null;
  const destinoLeido = `${f.devolucionMedio}|${dev.numero ?? ""}|${soloDigitos(f.devolucionCci)}`;
  const destinoAnterior = useRef(destinoLeido);
  useEffect(() => {
    if (destinoAnterior.current === destinoLeido) return;
    destinoAnterior.current = destinoLeido;
    setF((x) => (x.acepta ? { ...x, acepta: false } : x));
  }, [destinoLeido]);
  const pagoEfectivo = f.pagos.find((p) => p.metodo === "efectivo");
  const montoEscrito = f.pagos.length === 1 && !ATAJOS_ADELANTO.some(([k]) => f.pagos[0].monto === (k === 1 ? total : Math.ceil(total * k)));
  // El pie solo habla si tiene algo que decir: la caja cerrada, el primer reparo tras intentar o por qué el responsable no firma.
  // Lo que falta, con el nombre de su paso («Si no viene a recoger», como dice su título) y el lugar adonde lleva al tocarlo.
  const pendientes: { texto: string; lugar: LugarDeApartar }[] = [];
  if (sedePendiente) pendientes.push({ texto: "la tienda", lugar: "tienda" });
  if (!clienteOk) pendientes.push({ texto: "el cliente", lugar: "cliente" });
  if (!pagoOk) pendientes.push({ texto: "el adelanto", lugar: "adelanto" });
  if (!devolucionOk) pendientes.push({ texto: "«Si no viene a recoger»", lugar: "condiciones" });
  if (!responsable.listo) pendientes.push({ texto: "quién atiende", lugar: "responsable" });
  const mensajeDelPie = !cajaAbierta ? "Abre la caja para poder apartar." : intento && Object.keys(errores).length ? Object.values(errores)[0] : (sigueEnElPie(pendientes.map((x) => x.texto)) ?? responsable.motivo);
  const ver = (k: keyof typeof errores) => (intento || (tocados.has(k) && CAMPOS_CON_FORMATO.has(k)) ? errores[k] : undefined);
  const tocar = (k: string) => () => setTocados((t) => (t.has(k) ? t : new Set([...t, k])));

  /** Cambia de paso y, en el celular, empieza el paso nuevo desde arriba. */
  function irAPaso(siguiente: Paso) {
    setPaso(siguiente);
    if (apilado) document.getElementById("hoja-apartados")?.scrollIntoView({ block: "start" });
  }
  /** Del ticket a los datos del cliente. */
  function seguirDelTicket() {
    // Lo escrito en una cantidad no valió, y el paso siguiente deja atrás la caja donde se lee por qué (`useCantidadEscrita`).
    if (escrita.frenar()) return;
    irAPaso("clienta");
  }
  const cambiar =<K extends keyof typeof FORMULARIO_VACIO>(k: K, v: (typeof FORMULARIO_VACIO)[K]) => setF((x) => ({ ...x, [k]: v }));

  /** Suma una prenda al apartado. `silencioso`: la cámara ya dice en su tarjeta qué pasó, y enfocar el campo le
   *  abriría el teclado encima. */
  function agregar(varianteId: string, { silencioso = false } = {}): EstadoEscaneo {
    const p = porId.get(varianteId);
    if (!p) return "no-encontrada";
    setUltima(varianteId);
    setTexto("");
    setActivo(0);
    if (!silencioso) escaner.current?.focus();
    const enTicket = lineas.find((l) => l.varianteId === varianteId)?.cantidad ?? 0;
    if (p.stockAqui - enTicket <= 0) {
      if (!silencioso) setMensaje({ tono: "error", texto: `${prendaEntera(p)}: no queda disponible en ${ubicacionEtiqueta} (lo que hay ya está vendido o apartado para otro cliente).` });
      return enTicket > 0 ? "tope" : (p.almacenAqui ?? 0) > 0 ? "en_almacen" : "agotada";
    }
    setLineas((ls) => (enTicket ? ls.map((l) => (l.varianteId === varianteId ? { ...l, cantidad: l.cantidad + 1 } : l)) : [...ls, { varianteId, cantidad: 1 }]));
    setPaso("ticket");
    if (!silencioso) setMensaje({ tono: "ok", texto: `Agregada: ${prendaEntera(p)}` });
    return "agregada";
  }

  /** Lo que leyó la cámara: el mismo camino que el lector (`resolverCodigoV2` + `agregar`). */
  function alEscanear(codigo: string): ResultadoEscaneo {
    const v = resolverCodigoV2(codigo, prendas);
    if (!v) return { estado: "no-encontrada", codigo };
    const antes = lineas.find((l) => l.varianteId === v.varianteId)?.cantidad ?? 0;
    const estado = agregar(v.varianteId, { silencioso: true });
    return {
      estado,
      codigo,
      clave: v.varianteId,
      ...(estado === "agregada" ? { lleva: antes + 1 } : {}),
      nombre: prendaDicha({ nombre: v.referencia, talla: v.talla }),
      prenda: { referencia: v.referencia, detalle: variante(v), precio: precioFinal(v), fotoUrl: v.fotoUrl },
      almacen: v.almacenAqui,
    };
  }

  // La pistola, igual que en Vender (`usePistola`): lo que entra a ritmo de pistola es un código exacto o nada (nunca la fila
  // resaltada), lee aunque la pistola no mande Enter y el campo queda vacío para la siguiente lectura, la haya encontrado o no.
  // Con el foco en un botón del ticket, la primera tecla suelta vuelve al campo; en los pasos de la clienta y el adelanto no
  // (ahí un combo enfocado es dueño de sus teclas), y nunca con una ventana encima.
  const sinVentana = !pedir && !camaraAbierta && !registrado;
  usePistola(escaner, {
    activa: sinVentana,
    fuera: paso === "ticket" ? "atraer" : "nada",
    alLeer: ({ codigo }) => {
      setTexto("");
      setActivo(0);
      const v = resolverCodigoV2(codigo, prendas);
      if (!v) {
        setMensaje({ tono: "error", texto: `No encontramos «${codigo}» en ${ubicacionEtiqueta}. Revisa el código de la etiqueta.` });
        return;
      }
      agregar(v.varianteId);
    },
  });

  // La lista se arma mientras se escribe, como en el Punto de venta: lo que se puede apartar arriba, lo agotado al
  // final y sin poder elegirse (ADR-0168). El lector de código no la usa: escribe el código y manda Enter.
  const { disponibles, agotadas } = useMemo(() => resultadosDelBuscador(texto, prendas), [texto, prendas]);
  const abierta = texto.trim() !== "";

  function escribir(valor: string) {
    setTexto(valor);
    setActivo(0);
    setMensaje(null);
  }

  function teclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActivo((a) => moverActivo(a, e.key === "ArrowDown" ? 1 : -1, disponibles.length));
    } else if (e.key === "Escape") {
      setTexto("");
    } else if (e.key === "Enter") {
      e.preventDefault();
      const t = texto.trim();
      if (!t) return;
      const exacta = resolverCodigoV2(t, prendas);
      if (exacta) return agregar(exacta.varianteId);
      const elegida = disponibles[activo];
      if (elegida) return agregar(elegida.varianteId);
      setMensaje({
        tono: "error",
        texto: agotadas.some((a) => (a.almacenAqui ?? 0) > 0)
          ? `«${t}» está en el almacén de ${ubicacionEtiqueta}, no en el piso: tráela al piso para apartarla.`
          : agotadas.length
          ? `«${t}» no tiene nada disponible en ${ubicacionEtiqueta}: lo que hay ya está vendido o apartado.`
          : `Ninguna prenda de ${ubicacionEtiqueta} coincide con «${t}». Revisa el código de la etiqueta.`,
      });
    }
  }

  const filaResultado = (v: PrendaApartable, i: number | null) => {
    const puede = i !== null;
    const otras = textoOtrasSedes(v.stockOtrasSedes ?? []);
    const atras = !puede && (v.almacenAqui ?? 0) > 0 ? v.almacenAqui : 0;
    return (
      // `@container`: la fila decide por SU ancho. En un celular la lista mide ~180 px y la columna del precio dejaba al
      // nombre en «B…» y partía el código en pedazos; ahí el precio y el stock bajan bajo el nombre.
      <li key={v.varianteId} id={puede ? `apt-op-${i}` : undefined} role="option" aria-selected={puede && i === activo} aria-disabled={!puede} className="@container">
        <button
          type="button"
          disabled={!puede}
          onMouseEnter={() => puede && setActivo(i)}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => agregar(v.varianteId)}
          className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition-colors duration-(--t-resp) @[19rem]:px-4 ${puede && i === activo ? "vd-marca" : ""} ${puede ? "" : "cursor-not-allowed opacity-55"}`}
        >
          <FotoPrenda fotoUrl={v.fotoUrl} referencia={v.referencia} colorHex={v.colorHex} categoria={v.categoria} categoriaPrefijo={v.categoriaPrefijo} categoriaFamilia={v.categoriaFamilia} ancho={44} className="w-11" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-tinta">{v.referencia}</span>
            <span className="block truncate text-sm text-tinta/60">
              {variante(v)} ({codigoPrenda(v)})
            </span>
            <span className="mt-0.5 block text-sm @[19rem]:hidden">
              <span className="font-semibold tabular-nums text-tinta">{money(precioFinal(v))}</span>
              <span className={puede ? "text-tinta/60" : atras ? "text-ambar-profundo" : "text-rojo-profundo"}>
                {", "}
                {puede ? `${v.stockAqui} disp.` : atras ? `${atras} en el almacén` : "sin disponible aquí"}
              </span>
            </span>
          </span>
          <span className="hidden shrink-0 text-right @[19rem]:block">
            <span className="block text-sm font-semibold tabular-nums text-tinta">
              {v.campana && <span className="mr-1.5 text-sm font-normal text-tinta/45 line-through">{money(v.precio)}</span>}
              {money(precioFinal(v))}
            </span>
            <span className={`block text-sm ${puede ? "text-tinta/60" : atras ? "text-ambar-profundo" : "text-rojo-profundo"}`}>
              {puede ? `${v.stockAqui} disp.` : atras ? `${atras} en el almacén: tráela al piso` : "sin disponible aquí"}
            </span>
            {otras && <span className="block text-sm text-tinta/55">{otras}</span>}
          </span>
        </button>
      </li>
    );
  };

  function tocarMedio(m: MetodoPago) {
    setF((x) => {
      const i = x.pagos.findIndex((p) => p.metodo === m);
      if (i >= 0) return { ...x, pagos: x.pagos.filter((_, j) => j !== i) };
      const puesto = adelantoDe(x.pagos);
      const monto = x.pagos.length ? Math.max(0, Math.round((total - puesto) * 100) / 100) : Math.ceil(total / 2);
      return { ...x, pagos: [...x.pagos, { metodo: m, monto }] };
    });
  }

  function atajo(fraccion: number) {
    const monto = fraccion === 1 ? total : Math.ceil(total * fraccion);
    setF((x) => ({ ...x, pagos: x.pagos.length ? [{ ...x.pagos[0], monto, recibido: undefined }] : [{ metodo: "yape", monto }] }));
  }

  /** Los largos que acepta el buscador: con el módulo Clientas, DNI (8) o celular (9); sin él, solo DNI, que va al padrón. */
  const largosBuscables = conClienta ? [8, 9] : [8];

  /** El nombre de un DNI según el padrón, en las dos cajas. null si no responde o no lo conoce. */
  async function nombreDelPadron(dni: string): Promise<{ nombres: string; apellidos: string } | null> {
    try {
      const r = await fetch(`/api/padron?tipo=dni&numero=${dni}`);
      if (!r.ok) return null;
      const datos = (await r.json()) as RespuestaPadron;
      // Del padrón, ya partido y con los nombres primero (`packages/shared/src/nombre-del-padron.ts`); de una boleta anterior, junto:
      // se parte con la misma regla (los apellidos primero, como lo escribe el padrón).
      if (datos.nombres) return { nombres: datos.nombres, apellidos: datos.apellidos ?? "" };
      return nombreDePersona({ junto: datos.nombre });
    } catch {
      return null;
    }
  }

  async function buscarFicha() {
    const t = soloDigitos(clientaQ);
    if (!largosBuscables.includes(t.length)) return;
    const mia = ++busqueda.current;
    const vigente = () => mia === busqueda.current;
    setBuscandoClienta(true);
    // 1) La ficha de clientes, si la cuenta la ve: trae nombre, celular y liga el apartado a su historial.
    if (conClienta) {
      const { clientas, error } = await buscarClienta(t);
      if (!vigente()) return;
      if (error) {
        setBuscandoClienta(false);
        return avisar.error(traducirError(error, "buscar al cliente", { lectura: true }));
      }
      // Con 8 dígitos se busca un DNI y con 9 un celular. Un carné o un pasaporte con esos mismos dígitos es otra persona
      // (ADR-0288 D-2): manda la coincidencia exacta con lo que se buscó.
      const exacta = clientas.find((x) =>
        t.length === 8 ? x.documentoTipo === "dni" && x.documentoNumero === t : soloDigitos(x.telefonoWhatsapp ?? "") === t,
      );
      const c = exacta ?? clientas[0];
      if (c) {
        // La ficha guarda el nombre en un solo campo: la primera palabra va a Nombres y el resto a Apellidos (se puede corregir).
        const [nombres, ...resto] = (c.nombre ?? "").trim().split(/\s+/);
        setClientaId(c.id);
        setSinFicha(null);
        setBuscandoClienta(false);
        setF((x) => ({
          ...x,
          nombres: nombres || x.nombres,
          apellidos: resto.join(" ") || x.apellidos,
          celular: soloDigitos(c.telefonoWhatsapp ?? "") || x.celular,
          // El apartado guarda solo DNI (`separaciones.clienta_dni`): un carné o un pasaporte no se copia ahí.
          dni: c.documentoTipo === "dni" && c.documentoNumero ? c.documentoNumero : x.dni,
        }));
        return;
      }
    }
    setClientaId(null);
    setF((x) => ({ ...x, dni: t.length === 8 ? t : x.dni, celular: t.length === 9 ? t : x.celular }));
    // 2) Sin ficha y con DNI: el padrón (SUNAT público primero, el de pago si no responde; `app/api/padron`, ADR-0008).
    //    Si no contesta o no lo conoce, se escribe a mano: un tercero caído nunca frena el apartado (principio 9).
    const nombre = t.length === 8 ? await nombreDelPadron(t) : null;
    if (!vigente()) return;
    setBuscandoClienta(false);
    if (nombre) {
      // Lo que ya se escribió a mano no lo pisa el padrón.
      setF((x) => (x.nombres.trim() || x.apellidos.trim() ? x : { ...x, nombres: nombre.nombres, apellidos: nombre.apellidos }));
    }
    setSinFicha(nombre ? "padron" : "nada");
  }

  useEffect(() => {
    const espera = esperaDeBusqueda(clientaQ, conClienta);
    const t = soloDigitos(clientaQ);
    if (espera === null || clientaId || t === ultimaBuscada.current) return;
    const id = window.setTimeout(() => {
      if (ultimaBuscada.current === t) return;
      ultimaBuscada.current = t;
      void buscarFicha();
    }, espera);
    return () => window.clearTimeout(id);
    // Solo lo escrito decide cuándo buscar: `buscarFicha` lee el estado de ese momento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientaQ, conClienta, clientaId]);

  // Al llegar a los datos del cliente, el cursor ya está en el buscador (la prueba a ciegas escribió el DNI y se perdió). En el celular
  // no: abriría el teclado encima; ahí lo pone «Busca al cliente», de la barra.
  useEffect(() => {
    if (paso === "clienta" && !apilado && forma === "buscar") buscadorCliente.current?.focus({ preventScroll: true });
    // Solo al llegar al paso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso]);

  /** Otro cliente (o buscar en vez de escribir): todo lo del cliente vuelve a vacío y se vuelve a buscar. */
  function volverABuscar() {
    busqueda.current++;
    setBuscandoClienta(false);
    setClientaId(null);
    setClientaQ("");
    setSinFicha(null);
    setEscribirDatos(false);
    setEditandoCliente(false);
    ultimaBuscada.current = "";
    setF((x) => ({ ...x, nombres: "", apellidos: "", celular: "", dni: "" }));
  }

  async function confirmar() {
    // Lo escrito en una cantidad no valió: antes de apartar lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (escrita.frenar()) return;
    // El aviso de sede: no se cobra sin contestar en qué tienda se está; el botón lleva a la pregunta (ADR-0720, act. 2026-11-28).
    if (sedePendiente) return llevarA("tienda");
    setIntento(true);
    if (Object.keys(errores).length > 0 || !cajaAbierta || !responsable.listo || faltaDuenoEn.length > 0) return;
    const supabase = createClient();
    const args = {
      p_ubicacion_id: ubicacionId,
      p_items: lineas.map((l) => {
        const p = porId.get(l.varianteId)!;
        return {
          variante_id: l.varianteId,
          // ADR-0542: solo cuando había de quién elegir; viaja en `x-dueno-lineas`, la función lo ignora.
          empresa_id: duenosParaElegir(duenosPorVariante?.[l.varianteId]) ? duenoDeLinea[l.varianteId] : undefined,
          cantidad: l.cantidad,
          precio_unitario: p.precio,
          // ADR-0584: la campaña sin motivo; el descuento a mano con su motivo y su argumento (la base los vuelve a exigir).
          ...descuentoParaGuardar(lineaDescontada(p, l.cantidad, conDescuento[l.varianteId])),
          // ADR-0655: lo que ahorra toda la línea con su oferta de grupo (la base lo vuelve a calcular y lo exige).
          descuento_grupo: grupos.porVariante.get(l.varianteId)?.ahorro ?? 0,
        };
      }),
      p_pagos: pagosParaRpcApartado(f.pagos),
      p_clienta_nombres: f.nombres.trim(),
      p_clienta_apellidos: f.apellidos.trim(),
      p_clienta_celular: soloDigitos(f.celular),
      p_clienta_dni: soloDigitos(f.dni) || undefined,
      p_comprobante_tipo: f.comprobante,
      p_cliente_ruc: f.comprobante === "factura" ? soloDigitos(f.ruc) : undefined,
      p_cliente_razon_social: f.comprobante === "factura" ? f.razonSocial.trim() : undefined,
      p_devolucion_medio: f.devolucionMedio,
      p_devolucion_numero: f.devolucionMedio === "transferencia" ? undefined : soloDigitos(f.devolucionNumero) || undefined,
      p_devolucion_cci: f.devolucionMedio === "transferencia" ? soloDigitos(f.devolucionCci) : undefined,
      p_asesora_id: responsable.elegidoId ?? undefined,
      p_clienta_id: clientaId ?? undefined,
      p_nota: nota.trim() || undefined,
    };
    // ADR-0607: la tienda sigue por `separar_prendas`; un canal online, por `separar_prendas_online`, que además guarda el canal y la entrega.
    const porCanal = conCanal ? argumentosDeCanal(canales, { canal: canalElegido, modoEntrega: modoDeEntrega, direccionEnvio: f.direccionEnvio }) : ({ rpc: "separar_prendas" } as const);
    const r = await envio.enviar(huellaDe(pedido ? [pedido.id, args] : [args, porCanal]), (token, senal) =>
      firmar(
        conDuenoPorLineas(
          pedido
            ? supabase.rpc("separar_pedido_para_apartar", { p_pedido_id: pedido.id, p_datos: { ...args, p_token: token } })
            : porCanal.rpc === "separar_prendas_online"
              ? supabase.rpc("separar_prendas_online", { ...args, p_canal: porCanal.p_canal, p_modo_entrega: porCanal.p_modo_entrega, p_direccion_envio: porCanal.p_direccion_envio, p_token: token })
              : supabase.rpc("separar_prendas", { ...args, p_token: token }),
          duenoDeLasLineas(args.p_items),
        ),
        responsable.firma(),
      ).abortSignal(senal),
    );
    if (r.tipo === "ocupado" || r.tipo === "congelado") return;
    // Éxito → el combo vuelve a vacío; rechazo por el responsable (marcó salida) → vacía y relee la lista.
    responsable.despues(r.tipo === "error" || r.tipo === "incierto" ? r.error : null);
    // En duda: la vista lo dice arriba y se congela hasta saber qué pasó.
    if (r.tipo === "incierto") return;
    if (r.tipo === "error") {
      avisar.error(traducirError(r.error, "registrar el apartado"));
      // La oferta o la campaña cambió mientras se apartaba: se traen las de ahora, sin perder lo armado (ADR-0655, casuística 2026-11-16).
      if (/separacion_grupo_no_coincide|campana/.test(`${r.error?.message ?? ""} ${(r.error as { hint?: string } | null)?.hint ?? ""}`)) router.refresh();
      return;
    }
    const id = r.tipo === "ok" ? r.data : typeof r.datos.id === "string" ? r.datos.id : null;
    if (!id) {
      avisar.error("No se pudo leer el apartado recién guardado. Búscalo en la lista de apartados antes de volver a apartar.");
      return;
    }
    await registradoCon(id);
  }

  async function revisar() {
    setRevisando(true);
    const res = await envio.revisar();
    setRevisando(false);
    if (res.tipo === "hecho" && typeof res.datos.id === "string") return registradoCon(res.datos.id);
    if (res.tipo === "no_llego") {
      avisar.aviso("El apartado no se registró", { detalle: "No quedó nada guardado ni se cobró el adelanto. Revisa los datos y vuelve a confirmar." });
      return;
    }
    if (res.tipo === "sin_respuesta") avisar.error("Todavía no hay respuesta", { detalle: "Revisa el internet y vuelve a tocar «Revisar si se guardó»." });
  }

  async function registradoCon(id: string) {
    const supabase = createClient();
    // Lo que se muestra en el modal es lo que quedó en la base (código, fecha), no lo que se mandó.
    setLeyendo(true);
    const leido = await supabase.rpc("buscar_separaciones", { p_ubicacion_id: ubicacionId, p_texto: id });
    setLeyendo(false);
    const fila = leido.data?.[0];
    if (fila) {
      const a = apartadoDeFila(fila as unknown as Record<string, unknown>);
      setRegistrado({ apartado: a, vuelto });
      avisar.exito(`Apartado de ${money(a.adelanto)} registrado`, { detalle: `${esConstancia(a) ? `Constancia ${a.codigo}` : `Boleta ${a.comprobanteAnticipo}`}. Ya está en Pendientes.` });
    } else {
      avisar.exito("Apartado registrado");
    }
    setLineas([]);
    setDescuentos({});
    setNota("");
    // Se sigue en el mismo canal (quien vende por TikTok registra varias seguidas); la dirección de ese envío no se arrastra.
    setF({ ...FORMULARIO_VACIO, canal: canalElegido, modoEntrega: f.modoEntrega });
    setIntento(false);
    setTocados(new Set());
    setClientaId(null);
    setClientaQ("");
    setSinFicha(null);
    setEscribirDatos(false);
    setEditandoCliente(false);
    setElegirComprobante(false);
    ultimaBuscada.current = "";
    setPlegarCliente(false);
    setPlegarPago(false);
    setPlegarDevolucion(false);
    setElegirDevolucion(false);
    irAPaso("ticket");
    setUltima(null);
    setMensaje(null);
    router.refresh();
    if (pedido) onPedidoHecho?.();
  }

  // En el celular, mientras falta algo, el botón de la barra dice qué sigue y lleva hasta ahí (como Cobrar y entregar); con todo listo, aparta.
  const quePide: Exclude<LugarDeApartar, "cliente"> | null =
    !cajaAbierta || enviando ? null : sedePendiente ? "tienda" : !pagoOk ? "adelanto" : !devolucionOk ? "condiciones" : !responsable.listo ? "responsable" : null;
  /** Lleva al paso que falta (la barra del celular y el «Sigue: …» del pie): lo deja a la vista y le pone el cursor. */
  function llevarA(que: LugarDeApartar) {
    const destino = document.getElementById(`apartar-${que}`);
    destino?.scrollIntoView({ block: "center", behavior: prefiereQuieto() ? "auto" : "smooth" });
    const campo = que === "condiciones" ? (errores.devolucion ? "input[inputmode=numeric]" : "input[type=checkbox]") : que === "cliente" ? "input" : "button";
    destino?.querySelector<HTMLElement>(campo)?.focus({ preventScroll: true });
  }

  /** «Sí, estoy en …»: la pregunta se va y, si se está armando, el cursor vuelve a donde se escanea. */
  function decirSiASede() {
    siDeSede.decirSi();
    if (paso === "ticket") escaner.current?.focus({ preventScroll: true });
  }
  /** «Cambiar a …»: lo mismo que el selector de tienda de arriba (lo armado aquí queda guardado para esta tienda). */
  function irASedePropia() {
    if (!sedePropia) return;
    empezarCambioDeSede(async () => {
      // relleno-a-proposito: sin red se dice «No se pudo cambiar», igual que cuando la base no deja (y la pregunta sigue ahí)
      const cambio = await cambiarUbicacionActiva(sedePropia.id).catch(() => false);
      if (cambio) router.refresh();
      else avisar.error(`No se pudo cambiar a ${sedePropia.nombre}`, { detalle: "Elígela en la tienda de arriba." });
    });
  }

  const panelCobro = useTopeDelCobro<HTMLElement>(paso);

  const p = ultima ? porId.get(ultima) : null;
  // «Pedir a otra sede»: solo las TIENDAS que tienen la prenda, por el nombre corto de «¿dónde más hay?».
  const tiendasConPrenda = p && conOtraSede && p.stockAqui <= 0
    ? (p.stockOtrasSedes ?? []).flatMap((o) => {
        const t = tiendas.find((x) => x.nombre === o.sede);
        return t ? [{ ...t, cantidad: o.cantidad }] : [];
      })
    : [];
  const hermanas = p ? prendas.filter((x) => x.referencia === p.referencia && x.color === p.color) : [];
  const cobrando = paso !== "ticket" && lineas.length > 0;

  return (
    // En el celular las filas empiezan arriba: sin el ticket vacío (se esconde), la fila de la cabecera se estiraba hasta llenar el alto.
    <div className="ap-dos grid min-h-0 flex-1 max-lg:content-start lg:grid-cols-[minmax(0,1fr)_clamp(340px,40%,380px)] xl:grid-cols-[minmax(0,1fr)_420px]">
      {envio.incierto && (
        <div className="ap-dos-aviso px-5 pt-5 sm:px-6 lg:col-span-2">
          <AvisoIntentoIncierto onRevisar={revisar} revisando={revisando} onReintentar={confirmar} reintentando={enviando} />
        </div>
      )}
      {/* En duda, nada se toca: cambiar una prenda o el adelanto y reenviar podría apartar dos veces. */}
      <fieldset disabled={envio.incierto} className="contents">
      {/* Arriba, la cabecera de la hoja: sobre esta columna si cabe y, si no, a todo el ancho (`.ap-dos-cab`, vidrio/vender.css). */}
      <div className="ap-dos-cab min-w-0">{cabecera}</div>
      {/* Izquierda: solo lo escaneado, nunca el catálogo entero. En el celular, en los pasos de la clienta y el adelanto se esconde lo
          escaneado, no la cabecera. */}
      <div className="ap-dos-trabajo relative flex min-w-0 flex-col">
      {/* La hoja del descuento en el escritorio, la misma de Vender (Felipe 2026-11-28): sobre lo escaneado, con «Por apartar» quieto a la
          vista. El velo tocado, la × o Esc la cierran sin aplicar. */}
      {hojaDescuento && !apilado && (
        <>
          <div aria-hidden onClick={() => setHojaDescuento(null)} className="hoja-descuento-velo absolute inset-0 z-30" />
          <section aria-label="Descuento" className="hoja-descuento hoja-serena absolute inset-y-3 right-3 z-30 flex w-[min(46rem,calc(100%-1.5rem))] flex-col overflow-hidden">
            <HojaDescuentoApartado
              lineas={lineasConDescuento}
              nombreDe={(id) => {
                const p = porId.get(id);
                return p ? prendaEntera(p) : "Prenda";
              }}
              elegidasAlAbrir={hojaDescuento}
              onAplicar={setDescuentos}
              onQuitar={(ids) => setDescuentos((d) => quitarDelApartado(d, ids))}
              onClose={() => setHojaDescuento(null)}
            />
          </section>
        </>
      )}
      {/* El aviso de sede (ADR-0720, act. 2026-11-28): arriba de lo que se escanea y a la vista en cada paso (en el celular, también en el
          cobro, cuando lo de abajo se esconde). Hasta contestarla, «Confirmar y cobrar» lleva aquí. */}
      {sedePendiente && preguntaSede && (
        <div id="apartar-tienda" className="ap-sede pt-5">
          <Aviso tono="atencion" titulo={preguntaSede.titulo}>
            <span className="block">{preguntaSede.detalle}</span>
            <span className="mt-2 flex flex-wrap gap-2">
              <Boton type="button" peso="fantasma" onClick={decirSiASede} disabled={cambiandoSede}>
                {preguntaSede.si}
              </Boton>
              <Boton type="button" peso="primario" onClick={irASedePropia} cargando={cambiandoSede} textoCargando="Cambiando…">
                {preguntaSede.cambiar}
              </Boton>
            </span>
          </Aviso>
        </div>
      )}
      <div className={`ap-cuerpo flex min-w-0 flex-col gap-4 p-5 sm:p-6 ${paso === "ticket" ? "" : "max-lg:hidden"}`}>
        <div className="flex gap-2.5">
          <div className="relative z-20 min-w-0 flex-1">
            {/* El buscador del mostrador (ADR-0358, ronda 5): el código de barras que se enciende, filtra mientras se escribe. */}
            <Buscador guia="apartados.buscador"
              tamano="mostrador"
              icono="barras"
              ref={escaner}
              autoFocus
              valor={texto}
              onCambio={(v) => escribir(v)}
              onKeyDown={teclado}
              placeholder={esTelefono ? "Busca la prenda por nombre" : "Escanea la etiqueta o busca la prenda por nombre"}
              etiqueta="Escanea la etiqueta o busca la prenda por nombre"
              role="combobox" // unificar-fijo: la búsqueda del mostrador (pistola y fotos), que la pieza no hace
              aria-expanded={abierta}
              aria-controls="apt-resultados"
              aria-activedescendant={abierta && disponibles.length ? `apt-op-${activo}` : undefined}
              aria-autocomplete="list"
            />
            {abierta && (
              <ul id="apt-resultados" role="listbox" /* unificar-fijo: la lista con fotos y stock del mostrador */ aria-label="Prendas encontradas" className="card-cayla anim-globo scroll-cayla absolute top-16 right-0 left-0 max-h-[430px] divide-y divide-sand overflow-y-auto !p-0 shadow-lg max-lg:max-h-[max(12rem,min(430px,calc(100dvh-25rem)))]">
                {disponibles.length + agotadas.length === 0 ? (
                  <li>
                    <Vacio tamano="chico" alinear="izquierda" icono={<SearchX />}>
                      No encontramos <b>«{texto.trim()}»</b> en {ubicacionEtiqueta}.
                    </Vacio>
                  </li>
                ) : (
                  <>
                    {disponibles.map((v, i) => filaResultado(v, i))}
                    {agotadas.length > 0 && (
                      <li role="presentation" className="label-cayla vd-hundido px-4 py-2 text-xs text-tinta/50">
                        Sin disponible en {ubicacionEtiqueta}
                      </li>
                    )}
                    {agotadas.map((v) => filaResultado(v, null))}
                  </>
                )}
              </ul>
            )}
          </div>
          {esTelefono && (
            <button
              type="button"
              onClick={() => setCamaraAbierta(true)}
              aria-label="Escanear la etiqueta con la cámara"
              className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-tinta text-crema"
            >
              <Camera className="h-6 w-6" aria-hidden />
            </button>
          )}
        </div>
        {mensaje && (
          // «Agregada: …» no se ve (la prenda ya está en el ticket de la derecha), pero el lector de pantalla lo sigue oyendo.
          <p role="status" className={`text-sm ${mensaje.tono === "error" ? "text-rojo-profundo" : mensaje.tono === "ok" ? "sr-only" : "text-tinta/70"}`}>
            {mensaje.texto}
          </p>
        )}

        {p && (!cobrando || tiendasConPrenda.length > 0) ? (
          // `@container`: foto y datos lado a lado solo si la TARJETA tiene ancho (≥ 32rem), no la ventana. Con el lateral
          // abierto o en un celular, se apilan: la foto más chica y centrada, y el encabezado y las tallas centrados con ella.
          <div className="@container">
          <article className="ap-placa anim-revelar grid grid-cols-[76px_minmax(0,1fr)] items-start gap-4 rounded-2xl border border-sand bg-papel p-4 @lg:grid-cols-[200px_minmax(0,1fr)] @lg:gap-5">
            <FotoPrenda fotoUrl={p.fotoUrl} referencia={p.referencia} colorHex={p.colorHex} categoria={p.categoria} categoriaPrefijo={p.categoriaPrefijo} categoriaFamilia={p.categoriaFamilia} ancho={200} className="w-full max-w-[76px] @lg:max-w-[200px]" />
            <div className="flex min-w-0 flex-col">
              <div>
                <p className="label-cayla text-xs text-tinta/60">Recién escaneada</p>
                <h3 className="font-display mt-1 text-xl text-tinta @lg:text-2xl">{/* unificar-fijo: el nombre de la prenda es un dato, no un título */}{p.referencia}</h3>
                <p className="text-sm text-tinta/60">{p.color ?? "Sin color"}</p>
              </div>
              <div className="mt-3 flex flex-wrap justify-start gap-1.5" role="group" aria-label="Tallas">
                {hermanas.map((h) => (
                  <button key={h.varianteId} type="button" title={codigoPrenda(h)} onClick={() => agregar(h.varianteId)} className={`area-dedo h-9 min-w-9 rounded-lg border px-2 text-sm font-semibold ${h.varianteId === p.varianteId ? "border-tinta bg-tinta text-papel" : h.stockAqui <= 0 ? "border-sand text-tinta/35 line-through" : "border-sand text-tinta hover:border-tinta/40"}`}>
                    {h.talla ?? "—"}
                  </button>
                ))}
              </div>
              <dl className="mt-3 divide-y divide-sand border-t border-sand text-sm">
                <div className="flex justify-between py-2">
                  <dt className="text-tinta/60">Precio</dt>
                  <dd className="tabular-nums font-semibold">
                    {p.campana && <span className="mr-2 text-tinta/45 line-through">{money(p.precio)}</span>}
                    {money(precioFinal(p))}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 py-2"><dt className="min-w-0 text-tinta/60">Hay en {ubicacionEtiqueta}</dt><dd className="shrink-0 tabular-nums">{p.stockAqui} disponibles</dd></div>
              </dl>
              {tiendasConPrenda.length > 0 && (
                <div className="mt-3 space-y-2 rounded-xl bg-ambar/10 p-3 text-sm text-ambar-profundo">
                  <p><b>No queda en {ubicacionEtiqueta}.</b> {listaDicha(tiendasConPrenda.map((t) => `${t.nombre} tiene ${t.cantidad}`))}.</p>
                  <div className="flex flex-wrap gap-1.5">
                    {tiendasConPrenda.map((t) => (
                      <button key={t.id} type="button" onClick={() => setPedir({ prenda: p!, tienda: t })} className="btn-cayla btn-secundario h-8 px-2.5 text-xs leading-tight">
                        Pedir a {t.nombre} para apartar
                      </button>
                    ))}
                  </div>
                  <p className="text-sm text-tinta/60">{tiendasConPrenda[0].nombre} la aparta al instante y la envía en el próximo traslado; al llegar queda guardada para el cliente y aquí se cobra su adelanto.</p>
                </div>
              )}
            </div>
          </article>
          </div>
        ) : cobrando ? null : (
          <div className="flex min-h-[260px] flex-1 items-center justify-center">
            <Vacio icono={<ScanBarcode />} titulo="Escanea la prenda que el cliente quiere apartar">
              {esTelefono ? "Con la cámara, o escribe su nombre o color." : "Con la pistola, o escribe su nombre o color."}
              {onIrAPendientes && (
                <span className="mt-4 block lg:hidden" data-puente="apartar">
                  <PuenteAPendientes onIr={onIrAPendientes} />
                </span>
              )}
            </Vacio>
          </div>
        )}
        {cobrando && (
          <section aria-labelledby="ap-lo-que-aparta" className="ap-placa rounded-tarjeta">
            <div className="border-b border-sand px-5 py-3">
              <TituloSeccion id="ap-lo-que-aparta" nivel={3} cuenta={prendasEnTicket}>
                Lo que aparta
              </TituloSeccion>
            </div>
            <ul className="divide-y divide-sand px-5">
              {lineas.map((l) => {
                const pr = porId.get(l.varianteId)!;
                const d = descuentoDe.get(l.varianteId)!;
                return (
                  <li key={l.varianteId} className="flex items-center gap-x-3 py-3">
                    <FotoPrenda fotoUrl={pr.fotoUrl} referencia={pr.referencia} colorHex={pr.colorHex} categoria={pr.categoria} categoriaPrefijo={pr.categoriaPrefijo} categoriaFamilia={pr.categoriaFamilia} ancho={44} className="w-11" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-tinta">{pr.referencia}</p>
                      <p className="text-sm text-secundario">
                        {prendaDicha({ color: pr.color, talla: pr.talla }) || pr.sku}
                        {l.cantidad > 1 && `, ${l.cantidad} unidades`}
                      </p>
                    </div>
                    <ImporteDePrenda prenda={{ precioUnitario: d.precioUnitario, descuentoUnitario: d.descuentoUnitario, cantidad: l.cantidad }} className="font-semibold" />
                  </li>
                );
              })}
            </ul>
          </section>
        )}

      </div>
      </div>

      {/* Derecha: el ticket y, al tocar «Apartar», el formulario — como el cobro del Punto de venta. Va de arriba abajo
          de la hoja; su cabecera mide lo mismo que la fila de pestañas (64 px más su raya: 65) y queda en la misma raya. */}
      {/* En el cobro (cliente, adelanto, condiciones) el panel queda quieto en el escritorio: «Confirmar y cobrar» siempre a la vista. */}
      <aside
        ref={panelCobro}
        data-guia="apartados.ticket"
        data-cobro={paso === "ticket" ? undefined : ""}
        className={`ap-ticket flex min-h-0 flex-col ${paso === "ticket" && lineas.length === 0 ? "max-lg:hidden" : ""}`}
      >
        {paso === "ticket" ? (
          <>
            <div className="ap-ticket-hilo flex min-h-[65px] items-center justify-between gap-3 border-b border-sand px-5 py-2.5">
              <TituloSeccion>
                <span className="inline-flex items-center gap-2.5">
                  <Bookmark className="h-5 w-5 text-tinta/70" aria-hidden /> Por apartar
                </span>
              </TituloSeccion>
              {prendasEnTicket > 0 && <span className="text-sm text-tinta/60">{prendasEnTicket} {prendasEnTicket === 1 ? "prenda" : "prendas"}</span>}
            </div>
            <div className="scroll-cayla min-h-40 flex-1 overflow-y-auto">
              {lineas.length === 0 ? (
                <Vacio icono={<Bookmark />} titulo="Nada por apartar todavía">
                  Escanea la etiqueta de la prenda.
                  {onIrAPendientes && (
                    <span className="mt-3 block" data-guia="apartados.puente-apartar">
                      <PuenteAPendientes onIr={onIrAPendientes} />
                    </span>
                  )}
                </Vacio>
              ) : (
                <>
                  {/* La fila de cada prenda es la del ticket de Vender (`LineaDelTicket`): nombre · color y talla · stock | − 1 + | importe | quitar.
                      Lo propio de Apartar —cuántas quedan tras apartar, de qué sede llegó una prenda pedida— va en su `pie`. */}
                  <div className="divide-y divide-sand border-b border-sand">
                    {lineas.map((l) => {
                      const pr = porId.get(l.varianteId)!;
                      const d = descuentoDe.get(l.varianteId)!;
                      const duenos = duenosParaElegir(duenosPorVariante?.[l.varianteId]);
                      const linea: ItemCarrito = {
                        claveLinea: l.varianteId,
                        varianteId: l.varianteId,
                        referencia: pr.referencia,
                        sku: pr.sku,
                        codigo: pr.codigo,
                        cantidad: l.cantidad,
                        precioUnitario: d.precioUnitario,
                        descuentoUnitario: d.descuentoUnitario,
                        stockAqui: pr.stockAqui,
                        razonDescuento: d.razonDescuento,
                        razonDescuentoOtro: d.razonDescuentoOtro,
                        argumentoDescuento: d.argumentoDescuento,
                        campana: d.campana,
                      };
                      return (
                        <div key={l.varianteId} className="anim-revelar">
                          <LineaDelTicket
                            linea={linea}
                            detalle={{ color: pr.color, talla: pr.talla }}
                            bloqueado={enviando}
                            onQuitar={quitarPrenda}
                            onCantidad={(clave, valor) => {
                              if (!Number.isFinite(valor) || valor < 1) return;
                              // Subir de a una pasa por `agregar` (valida lo que queda y avisa); un número escrito se topa con el stock.
                              if (valor === l.cantidad + 1) agregar(clave);
                              else setLineas((ls) => ls.map((x) => (x.varianteId === clave ? { ...x, cantidad: Math.min(Math.floor(valor), pr.stockAqui) } : x)));
                            }}
                            escrita={escrita}
                            onDescuento={(clave) => setHojaDescuento([clave])}
                            duenos={duenos}
                            duenoElegido={duenoDeLinea[l.varianteId]}
                            onDueno={(varianteId, empresaId) => setDuenoDeLinea((x) => ({ ...x, [varianteId]: empresaId }))}
                            guiaDueno="apartar.dueno"
                            sinStock
                            detalleDicho
                            pie={
                              <>
                                {grupos.porVariante.get(l.varianteId) && <PieDeGrupo g={grupos.porVariante.get(l.varianteId)!} />}
                                {pedido && l.varianteId === pedido.varianteId
                                  ? `Llegó de ${pedido.otraSede}: guardada en el almacén para ${pedido.nombres}`
                                  : pr.stockAqui - l.cantidad <= 0 && <span className="text-ambar-profundo">Es la última en {ubicacionEtiqueta}</span>}
                              </>
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                  {escrita.problema && (
                    <div className="border-b border-sand px-5 py-3">
                      <Aviso tono="error" chico>
                        {escrita.problema}
                      </Aviso>
                    </div>
                  )}
                  {/* El descuento a mano (ADR-0584): el mismo de la venta, para todas las prendas o las que se marquen. */}
                  <div className="flex items-center justify-between gap-3 border-b border-sand px-5 py-3">
                    {/* La fila «Descuento» del ticket de Vender (Felipe 2026-11-28, una función, una pieza): sin descuento, «% Aplicar descuento»;
                        con él, cuánto se descuenta y «Cambiar». */}
                    {descontado > 0 ? (
                      <>
                        <span className="text-sm text-tinta/60">Descuento</span>
                        <span className="flex items-center gap-2 text-sm">
                          <span key={descontado} className="anim-asentar font-semibold tabular-nums text-rojo-profundo">−{money(descontado)}</span>
                          <button
                            type="button"
                            data-guia="apartados.descuento"
                            onClick={() => setHojaDescuento(lineas.map((l) => l.varianteId))}
                            className="area-dedo label-cayla h-7 rounded-md px-2 text-xs text-tinta/70 transition-colors vd-pasa-gota hover:text-tinta"
                          >
                            Cambiar
                          </button>
                        </span>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-guia="apartados.descuento"
                        onClick={() => setHojaDescuento(lineas.map((l) => l.varianteId))}
                        className="area-dedo label-cayla -ml-2 h-7 rounded-md px-2 text-xs text-tinta/70 transition-colors vd-pasa-gota hover:text-tinta"
                      >
                        <span className="flex items-center gap-1.5">
                          <Percent className="h-3.5 w-3.5" aria-hidden />
                          <span>Aplicar descuento</span>
                        </span>
                      </button>
                    )}
                  </div>
                  {notaAbierta || nota ? (
                    <label className="block px-5 py-4">
                      <span className="mb-2 block text-sm text-tinta/60">Nota del apartado (opcional)</span>
                      {/* sugerir-fijo: un ejemplo de nota sobre la visita; no depende de la prenda ni del cliente elegidos */}
                      <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} autoFocus={notaAbierta && !nota} placeholder="Viene el sábado, quiere probársela otra vez…" className="caja-campo-input h-11 w-full text-sm" />
                    </label>
                  ) : (
                    <div className="px-5 py-3">
                      <button type="button" onClick={() => setNotaAbierta(true)} className="btn-enlace text-sm">
                        Agregar una nota
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
            {lineas.length > 0 && (
            <div className="ap-ticket-hilo space-y-3 border-t border-sand px-5 py-5 max-lg:hidden">
              <div className="flex items-end justify-between gap-3">
                <p className="text-sm text-tinta/60">
                  Recoge hasta el
                  <br />
                  <b className="font-semibold text-tinta">{fechaCorta(vence)}</b>
                </p>
                <div className="text-right">
                  <p className="label-cayla text-xs text-tinta/60">Total</p>
                  <p className="font-display text-[44px] leading-none text-tinta tabular-nums">{money(total)}</p>
                </div>
              </div>
              {/* El botón no aparta: lleva a los datos del cliente. Sin monto: el total no se cobra entero ahora, solo el adelanto. */}
              <button type="button" disabled={faltaDuenoEn.length > 0} title={faltaDuenoEn.length > 0 ? "Marca de quién es lo que apartas." : undefined} onClick={seguirDelTicket} className={`${BOTON_PRINCIPAL} !justify-center`}>
                <span className="label-cayla flex items-center gap-2.5 text-xs"><Bookmark className="h-4 w-4" aria-hidden /> Seguir: datos del cliente</span>
              </button>
            </div>
            )}
          </>
        ) : (
          <>
            {/* La hoja del apartado se arma como la de Cobrar (Felipe 2026-11-16, «A · Pasos como Cobrar»; maqueta
                docs/maquetas/apartar-compacto-2026-11/): el total arriba, tres pasos numerados con `CabezaPaso` (su «Sigue» y su estado a la
                derecha) y el botón con el monto al pie. Cada dato se dice una sola vez; lo que explica va detrás del «?». */}
            <div className="ap-ticket-hilo flex min-h-[65px] items-center gap-3 border-b border-sand px-5 py-2.5">
              <Volver
                onClick={() => irAPaso(apilado && paso === "adelanto" ? "clienta" : "ticket")}
                a={apilado && paso === "adelanto" ? "Volver a los datos del cliente" : "Volver al ticket"}
                className="-ml-2 shrink-0"
              />
              <div className="anim-revelar min-w-0 flex-1 text-right">
                <p className="flex items-baseline justify-end gap-2.5">
                  <span className="label-cayla text-xs text-tinta/60">Apartado</span>
                  <span key={total} className="anim-asentar font-display text-[34px] leading-none text-tinta tabular-nums">{money(total)}</span>
                </p>
                <p className="mt-1 text-sm text-tinta/60">
                  Recoge hasta el <b className="font-semibold text-tinta">{fechaCorta(vence)}</b>
                </p>
              </div>
            </div>
            {/* En el celular cada paso es su pantalla: el cliente encontrado ocupa una línea y el panel no deja un hueco debajo. */}
            <div className="scroll-cayla min-h-40 flex-1 overflow-y-auto max-lg:min-h-0">
              <div className="anim-revelar space-y-2 px-5 py-3">
                {conCanal && (
                  <div className={`pb-1 ${paso === "adelanto" ? "max-lg:hidden" : ""}`}>
                    <CanalDelApartado
                      compacta
                      canales={canales}
                      canal={canalElegido}
                      modoEntrega={modoDeEntrega}
                      direccionEnvio={f.direccionEnvio}
                      errorDireccion={ver("direccionEnvio")}
                      onCanal={(k) => cambiar("canal", k)}
                      onModo={(m) => cambiar("modoEntrega", m)}
                      onDireccion={(t) => cambiar("direccionEnvio", t)}
                      onTocarDireccion={tocar("direccionEnvio")}
                      deshabilitado={enviando}
                    />
                  </div>
                )}

                {/* 1 · Cliente. Listo, se pliega a una línea en cuanto la persona pasa al adelanto (nunca mientras escribe). */}
                <section id="apartar-cliente" aria-label="Cliente" className={`hoja-cobro-paso ${pasoQueSigue === 0 ? "sigue-aqui" : ""} ${paso === "adelanto" ? "max-lg:hidden" : ""}`}>
                  {forma === "ficha" || clientePlegado ? (
                    <PasoHecho
                      titulo="Cliente"
                      principal={`${f.nombres} ${f.apellidos}`.trim()}
                      detalle={detalleDelCliente(f)}
                      onEditar={() => {
                        setEditandoCliente(true);
                        setPlegarCliente(false);
                      }}
                    />
                  ) : (
                    <>
                      <CabezaPaso numero={1} titulo="Cliente" hecho={clienteOk} pista={pasoQueSigue === 0 ? "Sigue" : null} estado={null} />
                      <fieldset className="min-w-0 space-y-3">
                        <legend className="sr-only">Datos del cliente</legend>
                        {forma === "buscar" ? (
                          // Primero solo el buscador (la Mínima): trae la ficha exacta por DNI o celular, y si no la hay, el nombre del padrón.
                          <div className="space-y-1.5">
                            <span className="campo-etiqueta block">{conClienta ? "Busca al cliente por su DNI o su celular" : "Busca al cliente por su DNI"}</span>
                            <Buscador
                              ref={buscadorCliente}
                              valor={clientaQ}
                              onCambio={(v) => {
                                setClientaQ(v);
                                setSinFicha(null);
                                busqueda.current++;
                                setBuscandoClienta(false);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  ultimaBuscada.current = soloDigitos(clientaQ);
                                  void buscarFicha();
                                }
                              }}
                              buscando={buscandoClienta}
                              inputMode="numeric"
                              placeholder={conClienta ? "DNI (8) o celular (9) del cliente" : "DNI del cliente (8 dígitos)"} // sugerir-fijo: dice el formato de lo que se busca; no depende de nada elegido antes
                              etiqueta={conClienta ? "Buscar al cliente por DNI o celular" : "Buscar al cliente por DNI"}
                              guia="apartados.cliente-buscar"
                              className="w-full"
                            />
                            <p className="text-sm text-secundario">
                              {conClienta ? "¿No tiene DNI ni celular?" : "¿No tiene DNI?"}{" "}
                              <button
                                type="button"
                                onClick={() => {
                                  busqueda.current++;
                                  setBuscandoClienta(false);
                                  setEscribirDatos(true);
                                }}
                                className="btn-enlace"
                              >
                                Escribe sus datos
                              </button>
                            </p>
                          </div>
                        ) : (
                          <>
                            {clientaId ? (
                              <Aviso tono="exito" chico accion={<button type="button" onClick={volverABuscar}>Cambiar</button>}>
                                Ficha encontrada: queda en su historial.
                              </Aviso>
                            ) : (
                              <p className="text-sm text-secundario">
                                {sinFicha === "padron"
                                  ? `${conClienta ? "No tiene ficha: su nombre vino de SUNAT." : "Su nombre vino de SUNAT."} Revísalo.`
                                  : sinFicha === "nada"
                                    ? soloDigitos(clientaQ).length === 8
                                      ? `${conClienta ? "No tiene ficha y " : ""}SUNAT no devolvió su nombre: escríbelo.`
                                      : "No tiene ficha todavía: completa sus datos."
                                    : "Escribe sus datos."}{" "}
                                <button type="button" onClick={volverABuscar} className="btn-enlace">
                                  Mejor busco por DNI{conClienta ? " o celular" : ""}
                                </button>
                              </p>
                            )}
                            <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                              <Campo etiqueta="Nombres" error={ver("nombres")} onBlur={tocar("nombres")}><input value={f.nombres} onChange={(e) => cambiar("nombres", e.target.value)} maxLength={80} autoComplete="off" className="caja-campo-input mt-1.5" /></Campo>
                              <Campo etiqueta="Apellidos" error={ver("apellidos")} onBlur={tocar("apellidos")}><input value={f.apellidos} onChange={(e) => cambiar("apellidos", e.target.value)} maxLength={80} autoComplete="off" className="caja-campo-input mt-1.5" /></Campo>
                              {/* sugerir-fijo: dice el formato del celular (9 dígitos), no un ejemplo */}
                              <Campo etiqueta="Celular (opcional)" error={ver("celular")} onBlur={tocar("celular")}><input value={f.celular} onChange={(e) => cambiar("celular", e.target.value)} inputMode="numeric" placeholder="9 dígitos" className="caja-campo-input mt-1.5 font-mono" /></Campo>
                              {/* sugerir-fijo: dice el formato del DNI (8 dígitos), no un ejemplo */}
                              <Campo etiqueta={total > 700 ? "DNI" : "DNI (recomendado)"} error={ver("dni")} onBlur={tocar("dni")}><input value={f.dni} onChange={(e) => cambiar("dni", e.target.value)} inputMode="numeric" placeholder="8 dígitos" className="caja-campo-input mt-1.5 font-mono" /></Campo>
                            </div>
                            {/* El comprobante se emite al entregar, por el total: casi siempre boleta. La factura, que es rara, se pide aquí. */}
                            {elegirComprobante || f.comprobante === "factura" ? (
                              <>
                                <div className="flex items-center gap-3">
                                  <span className="campo-etiqueta flex items-center gap-1">
                                    Comprobante
                                    <Ayuda titulo="el comprobante del apartado">Se emite al entregar, por el total. Hoy el cliente se lleva una constancia, no un comprobante.</Ayuda>
                                  </span>
                                  <div role="group" aria-label="Comprobante al entregar" className="ml-auto grid w-44 shrink-0 grid-cols-2 gap-1 rounded-xl vd-hundido p-1">
                                    {(["boleta", "factura"] as const).map((k) => (
                                      <button key={k} type="button" aria-pressed={f.comprobante === k} onClick={() => cambiar("comprobante", k)} className={`${OPCION} label-cayla h-8 text-xs ${f.comprobante === k ? OPCION_ACTIVA : OPCION_INACTIVA}`}>
                                        {k}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                                {f.comprobante === "factura" && (
                                  <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2">
                                    <Campo etiqueta="RUC" error={ver("ruc")} onBlur={tocar("ruc")}><input value={f.ruc} onChange={(e) => cambiar("ruc", e.target.value)} inputMode="numeric" className="caja-campo-input mt-1.5 font-mono" /></Campo>
                                    <Campo etiqueta="Razón social" error={ver("razonSocial")} onBlur={tocar("razonSocial")}><input value={f.razonSocial} onChange={(e) => cambiar("razonSocial", e.target.value)} className="caja-campo-input mt-1.5" /></Campo>
                                  </div>
                                )}
                              </>
                            ) : (
                              <p className="text-sm text-secundario">
                                Con boleta.{" "}
                                <button type="button" onClick={() => setElegirComprobante(true)} className="btn-enlace">
                                  ¿Necesita factura?
                                </button>
                              </p>
                            )}
                          </>
                        )}
                      </fieldset>
                    </>
                  )}
                </section>

                {/* 2 · Adelanto: las fichas de medio de Cobrar, acostadas (las de Caja), y los montos en billetes del color del medio. */}
                <section
                  id="apartar-adelanto"
                  aria-label="Adelanto"
                  onClickCapture={plegarSiListo}
                  onKeyDownCapture={plegarSiListo}
                  className={`hoja-cobro-paso ${pasoQueSigue === 1 ? "sigue-aqui" : ""} ${paso === "clienta" ? "max-lg:hidden" : ""}`}
                >
                  {pagoPlegado ? (
                    <PasoHecho titulo="Adelanto" {...adelantoDicho(f.pagos, total)} onEditar={() => setPlegarPago(false)} />
                  ) : !apilado && pasoQueSigue === 0 ? (
                    <div className="opacity-70">
                      <CabezaPaso numero={2} titulo="Adelanto" hecho={false} pista={null} estado={null} />
                    </div>
                  ) : (
                  <>
                  <CabezaPaso
                    numero={2}
                    titulo="Adelanto"
                    hecho={pagoOk}
                    pista={pasoQueSigue === 1 ? "Sigue" : null}
                    estado={f.pagos.length ? { ok: pagoOk, texto: `Deja ${money(dejaHoy)}` } : null}
                  />
                  <div role="group" aria-label="Cómo pagó el adelanto" className="ap-medios grid grid-cols-3 gap-1.5 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-5">
                    {METODOS_PAGO.map((m) => {
                      const puesto = f.pagos.some((x) => x.metodo === m);
                      return (
                        <button key={m} type="button" aria-pressed={puesto} title={NOMBRE_MEDIO[m]} onClick={() => tocarMedio(m)} className={`metodo-${m} hoja-cobro-medio es-acostada ${puesto ? "es-elegido" : ""}`}>
                          {puesto && (
                            <span className="hoja-cobro-marca">
                              <Check /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ className="h-3 w-3" strokeWidth={3} aria-hidden />
                            </span>
                          )}
                          <span className="hoja-cobro-acostada">
                            <span className="hoja-cobro-icono">{iconoMetodo(m, "h-full w-full")}</span>
                            <span className="hoja-cobro-nombre label-cayla font-bold leading-none">{NOMBRE_MEDIO_CORTO[m]}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {f.pagos.length <= 1 ? (
                    <div className={`metodo-${f.pagos[0]?.metodo ?? "yape"} mt-2 grid grid-cols-4 gap-1.5`}>
                      {ATAJOS_ADELANTO.map(([k, n]) => {
                        const v = k === 1 ? total : Math.ceil(total * k);
                        const elegido = f.pagos.length === 1 && f.pagos[0].monto === v;
                        return (
                          <button key={n} type="button" aria-pressed={elegido} onClick={() => atajo(k)} className={`hoja-cobro-billete es-de-medio ${elegido ? "es-elegido" : ""}`}>
                            <span className="hoja-cobro-billete-nombre">{n}</span>
                            {corto(v)}
                          </button>
                        );
                      })}
                      <label className={`hoja-cobro-billete es-de-medio es-otro ${montoEscrito ? "es-escrito" : ""}`}>
                        <span className="hoja-cobro-billete-nombre">Otro</span>
                        <span className="flex items-baseline gap-0.5">
                          <span className="text-sm text-tinta/50">S/</span>
                          <EntradaMonto
                            aria-label="Otro monto de adelanto"
                            valor={montoEscrito ? f.pagos[0].monto : 0}
                            onCambio={(v) => setF((x) => ({ ...x, pagos: x.pagos.length ? [{ ...x.pagos[0], monto: v }] : [{ metodo: "yape", monto: v }] }))}
                            className="w-full min-w-0 bg-transparent text-right tabular-nums outline-none"
                          />
                        </span>
                      </label>
                    </div>
                  ) : (
                    <div className="anim-revelar mt-2 divide-y divide-sand rounded-lg border border-sand bg-crema">
                      {f.pagos.map((pg, i) => (
                        <div key={pg.metodo} className="flex items-center gap-2.5 px-3 py-1.5">
                          <span className={`metodo-${pg.metodo} flex min-w-0 flex-1 items-center gap-2 text-sm`} style={{ color: "var(--cd)" }}>
                            {ICONO_METODO[pg.metodo]} <span className="truncate">{NOMBRE_MEDIO[pg.metodo]}</span>
                          </span>
                          <span className="flex items-center gap-1 border-b border-tinta/20 text-sm">
                            <span className="text-tinta/50">S/</span>
                            <EntradaMonto aria-label={`Monto en ${NOMBRE_MEDIO[pg.metodo]}`} valor={pg.monto} onCambio={(v) => setF((x) => ({ ...x, pagos: x.pagos.map((y, j) => (j === i ? { ...y, monto: v } : y)) }))} className="w-20 bg-transparent py-1 text-right tabular-nums outline-none" />
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {/* El efectivo pide con cuánto pagó: solo para el vuelto. */}
                  {pagoEfectivo && (
                    <div className="anim-revelar mt-2 flex items-center gap-2 text-sm">
                      <span className="text-tinta/60">Recibe</span>
                      <span className="flex items-center gap-1 border-b border-tinta/20">
                        <span className="text-tinta/50">S/</span>
                        <EntradaMonto
                          aria-label="Efectivo recibido"
                          valor={pagoEfectivo.recibido ?? 0}
                          onCambio={(v) => setF((x) => ({ ...x, pagos: x.pagos.map((y) => (y.metodo === "efectivo" ? { ...y, recibido: v || undefined } : y)) }))}
                          className="w-20 bg-transparent py-1 text-right tabular-nums outline-none"
                        />
                      </span>
                      {vuelto > 0 && (
                        <span className="ml-auto flex items-baseline gap-2">
                          <span className="label-cayla text-xs text-tinta/70">Vuelto</span>
                          <span className="font-display text-2xl leading-none tabular-nums">{money(vuelto)}</span>
                        </span>
                      )}
                    </div>
                  )}
                  {ver("pago") && <Aviso tono="error" chico className="mt-2">{ver("pago")}</Aviso>}
                  </>
                  )}
                </section>

                {/* 3 · Si no viene a recoger: lo que se le lee al cliente, con su número adentro (vacío = su celular), y «Se lo leí». */}
                <section
                  id="apartar-condiciones"
                  aria-label="Si no viene a recoger"
                  onClickCapture={plegarPagoSiListo}
                  onKeyDownCapture={plegarPagoSiListo}
                  className={`hoja-cobro-paso ${pasoQueSigue === 2 ? "sigue-aqui" : ""} ${paso === "clienta" ? "max-lg:hidden" : ""}`}
                >
                  {devolucionPlegada ? (
                    <PasoHecho titulo="Si no viene a recoger" principal={dev.principal} detalle={dev.detalle} onEditar={() => setPlegarDevolucion(false)} />
                  ) : !apilado && (pasoQueSigue === 0 || pasoQueSigue === 1) ? (
                    <div className="opacity-70">
                      <CabezaPaso numero={3} titulo="Si no viene a recoger" hecho={false} pista={null} estado={null} />
                    </div>
                  ) : (
                  <>
                  <CabezaPaso numero={3} titulo="Si no viene a recoger" hecho={devolucionOk} pista={pasoQueSigue === 2 ? "Sigue" : null} estado={null} />
                  {devolucionAbierta && (
                    <div className="mb-3 flex flex-wrap items-start gap-2">
                      <div role="group" aria-label="Le devolvemos por" className="grid shrink-0 grid-cols-3 gap-1 rounded-xl vd-hundido p-1">
                        {(["yape", "plin", "transferencia"] as const).map((k) => (
                          <button
                            key={k}
                            type="button"
                            aria-pressed={f.devolucionMedio === k}
                            onClick={() => {
                              setElegirDevolucion(true);
                              cambiar("devolucionMedio", k);
                            }}
                            className={`${OPCION} label-cayla h-8 px-2 text-xs ${f.devolucionMedio === k ? OPCION_ACTIVA : OPCION_INACTIVA}`}
                          >
                            {NOMBRE_MEDIO_CORTO[k]}
                          </button>
                        ))}
                      </div>
                      <label className="block min-w-32 flex-1" onBlur={tocar("devolucion")}>
                        {f.devolucionMedio === "transferencia" ? (
                          <input
                            aria-label="CCI del cliente"
                            value={f.devolucionCci}
                            onChange={(e) => {
                              setElegirDevolucion(true);
                              cambiar("devolucionCci", e.target.value);
                            }}
                            inputMode="numeric"
                            placeholder="20 dígitos" // sugerir-fijo: dice el formato del CCI, no un ejemplo
                            className="caja-campo-input font-mono"
                          />
                        ) : (
                          <input
                            aria-label={`Número de ${NOMBRE_MEDIO[f.devolucionMedio]}`}
                            value={f.devolucionNumero}
                            onChange={(e) => {
                              setElegirDevolucion(true);
                              cambiar("devolucionNumero", e.target.value);
                            }}
                            inputMode="numeric"
                            placeholder={f.celular || "9 dígitos"}
                            className="caja-campo-input font-mono"
                          />
                        )}
                        {ver("devolucion") && <span className="mt-0.5 block text-sm text-rojo-profundo">{ver("devolucion")}</span>}
                      </label>
                    </div>
                  )}
                  <p className="rounded-campo border border-sand px-3 py-2.5 text-detalle text-tinta">
                    <b className="font-semibold">Léele esto al cliente:</b> «Te lo guardamos hasta el <b className="font-semibold">{fechaCorta(vence)}</b>. Si no
                    vienes, te devolvemos tu adelanto {dev.medio}
                    {dev.numero && (
                      <>
                        {" "}al <b className="whitespace-nowrap font-semibold">{dev.numero}</b>
                      </>
                    )}
                    .»
                    {!devolucionAbierta && (
                      <>
                        {" "}
                        <button type="button" onClick={() => setElegirDevolucion(true)} className="btn-enlace">
                          Cambiar
                        </button>
                      </>
                    )}
                  </p>
                  <label className="mt-3 flex w-fit cursor-pointer items-center gap-2.5 text-sm text-tinta [@media(pointer:coarse)]:min-h-11">
                    <Casilla marcada={f.acepta} onCambio={() => cambiar("acepta", !f.acepta)} etiqueta="Se lo leí" className="shrink-0" />
                    <span>Se lo leí</span>
                  </label>
                  {ver("acepta") && <span className="mt-1 block text-sm text-rojo-profundo">{ver("acepta")}</span>}
                  </>
                  )}
                </section>
              </div>
            </div>
            <div
              onClickCapture={plegarTodoSiListo}
              onKeyDownCapture={plegarTodoSiListo}
              className={`ap-ticket-hilo space-y-3 border-t border-sand px-5 py-4 ${paso === "clienta" ? "max-lg:hidden" : ""}`}
            >
              {pagoPlegado && vuelto > 0 && (
                <div className="flex items-end justify-between gap-3">
                  <span className="min-w-0">
                    <span className="label-cayla block text-xs text-secundario">Vuelto</span>
                    {pagoEfectivo?.recibido ? <span className="block text-detalle text-tenue">Paga con {money(pagoEfectivo.recibido)}</span> : null}
                  </span>
                  <span className="font-display text-2xl leading-none tabular-nums text-tinta">{money(vuelto)}</span>
                </div>
              )}
              {/* El combo «Responsable» (ADR-0161), justo encima del botón que guarda, como en Cobrar. La lista se abre
                  hacia arriba: debajo solo está el botón. Sin caja abierta no se muestra: no hay nada que firmar. */}
              {cajaAbierta && (
                <div id="apartar-responsable">
                  <ComboResponsable control={responsable} deshabilitado={enviando} />
                </div>
              )}
              <button type="button" disabled={enviando || !cajaAbierta || !responsable.listo} title={cajaAbierta ? (responsable.motivo ?? undefined) : undefined} onClick={confirmar} className={`${BOTON_PRINCIPAL} max-lg:hidden`}>
                <span className="label-cayla flex items-center gap-2.5 whitespace-nowrap text-xs"><Check className="h-4 w-4 max-xl:hidden" aria-hidden /> {enviando ? "Guardando…" : "Confirmar y cobrar" /* unificar-fijo: el botón grande del mostrador con el monto (spike de Vender), como «Cobrar» */}</span>
                <span className="font-display text-xl tabular-nums">{money(dejaHoy)}</span>
              </button>
              {mensajeDelPie && (
                <p role="status" className={`text-center text-sm ${intento && Object.keys(errores).length ? "text-rojo-profundo" : "text-tinta/55"}`}>
                  {/* «Sigue: …» se toca y lleva al paso (la guía de foco: lo que falta lleva a su lugar). */}
                  {cajaAbierta && !(intento && Object.keys(errores).length) && pendientes.length > 0 ? (
                    <button type="button" onClick={() => llevarA(pendientes[0].lugar)} className="btn-enlace">
                      {mensajeDelPie}
                    </button>
                  ) : (
                    mensajeDelPie
                  )}
                </p>
              )}
            </div>
          </>
        )}
      </aside>

      {paso === "ticket" && lineas.length > 0 && (
        <BarraMovil
          etiqueta={`${prendasEnTicket} ${prendasEnTicket === 1 ? "prenda" : "prendas"}`}
          monto={total}
          accion="Seguir"
          icono={<ArrowRight className="h-4 w-4" aria-hidden />}
          onClick={seguirDelTicket}
        />
      )}
      {paso === "clienta" && (
        <BarraMovil
          etiqueta={`${prendasEnTicket} ${prendasEnTicket === 1 ? "prenda" : "prendas"}`}
          monto={total}
          accion={!clienteOk && forma === "buscar" ? "Busca al cliente" : "Seguir"}
          icono={!clienteOk && forma === "buscar" ? <Search className="h-4 w-4" aria-hidden /> : <ArrowRight className="h-4 w-4" aria-hidden />}
          // Con un dato de la clienta mal, se muestran sus avisos en vez de avanzar: el paso siguiente no los tiene.
          // Al avanzar, el intento se olvida: el paso nuevo no empieza con avisos de campos que aún no se tocaron.
          onClick={() => {
            if (!clienteOk) {
              if (forma === "buscar") return buscadorCliente.current?.focus();
              return setIntento(true);
            }
            setIntento(false);
            irAPaso("adelanto");
          }}
        />
      )}
      {paso === "adelanto" && (
        <BarraMovil
          etiqueta="Deja hoy"
          monto={dejaHoy}
          accion={enviando ? "Guardando…" : quePide === "tienda" ? "Confirma la tienda" : quePide === "adelanto" ? "Elige el adelanto" : quePide === "condiciones" ? "Lee las condiciones" : quePide === "responsable" ? "Elige quién atiende" : "Confirmar y cobrar" /* unificar-fijo: el botón grande del mostrador con el monto (spike de Vender), como «Cobrar» */}
          // La pregunta de la tienda está arriba de todo; lo demás que falta, abajo.
          icono={quePide === "tienda" ? <ArrowUp className="h-4 w-4" aria-hidden /> : quePide ? <ArrowDown className="h-4 w-4" aria-hidden /> : undefined}
          deshabilitado={quePide ? false : enviando || !cajaAbierta || !responsable.listo}
          onClick={quePide ? () => llevarA(quePide) : confirmar}
        />
      )}

      {/* En el celular, la hoja que sube; en el escritorio, la lateral (arriba, sobre lo escaneado). */}
      {hojaDescuento && apilado && (
        <DescuentoApartado
          lineas={lineasConDescuento}
          nombreDe={(id) => {
            const p = porId.get(id);
            return p ? prendaEntera(p) : "Prenda";
          }}
          elegidasAlAbrir={hojaDescuento}
          onAplicar={setDescuentos}
          onQuitar={(ids) => setDescuentos((d) => quitarDelApartado(d, ids))}
          onClose={() => setHojaDescuento(null)}
        />
      )}

      {/* ADR-0328 act. 17: la misma ventana que Vender («Pedir y apartar»): allá la apartan al pedir. */}
      {pedir && (
        <PedirYApartarModal
          ubicacion={{ ubicacionId, etiqueta: ubicacionEtiqueta }}
          referencia={pedir.prenda.referencia}
          color={pedir.prenda.color ?? null}
          candidatos={[
            {
              varianteId: pedir.prenda.varianteId,
              talla: pedir.prenda.talla ?? "Única",
              tiendas: [{ id: pedir.tienda.id, nombre: pedir.tienda.nombre, corto: pedir.tienda.nombre, cantidad: pedir.tienda.cantidad }],
            },
          ]}
          cliente={f.nombres.trim() || f.celular.trim() ? { nombre: null, nombres: f.nombres, apellidos: f.apellidos, celular: f.celular } : null}
          responsable={responsable}
          onClose={() => setPedir(null)}
        />
      )}

      {camaraAbierta && (
        <EscanerCamara
          onCodigo={alEscanear}
          ticket={{ prendas: prendasEnTicket, total }}
          // La bandeja «Escaneadas» es lo que se aparta: una fila por prenda con su cantidad, y su tacho quita de a una.
          lineas={lineas.flatMap((l) => {
            const p = porId.get(l.varianteId);
            const d = descuentoDe.get(l.varianteId);
            return p ? [{ clave: l.varianteId, referencia: p.referencia, detalle: variante(p), fotoUrl: p.fotoUrl, cantidad: l.cantidad, importe: d ? totalDeLineas([d]) : l.cantidad * p.precio }] : [];
          })}
          onQuitar={(clave) => {
            const enTicket = lineas.find((l) => l.varianteId === clave)?.cantidad ?? 0;
            if (enTicket > 1) setLineas((ls) => ls.map((x) => (x.varianteId === clave ? { ...x, cantidad: x.cantidad - 1 } : x)));
            else quitarPrenda(clave);
          }}
          onBuscarPorNombre={() => {
            setCamaraAbierta(false);
            escaner.current?.focus();
          }}
          onClose={() => setCamaraAbierta(false)}
        />
      )}

      {registrado && (
        <ApartadoRegistradoModal
          apartado={registrado.apartado}
          vuelto={registrado.vuelto}
          sede={ubicacionEtiqueta}
          onClose={() => {
            setRegistrado(null);
            escaner.current?.focus();
          }}
        />
      )}
      </fieldset>
    </div>
  );
}

function Campo({ etiqueta, error, onBlur, children }: { etiqueta: string; error?: string; onBlur?: () => void; children: React.ReactNode }) {
  return (
    <label className="campo block" onBlur={onBlur}>
      <span className="campo-etiqueta">{etiqueta}</span>
      {children}
      {error && <span className="mt-0.5 block text-sm text-rojo-profundo">{error}</span>}
    </label>
  );
}
