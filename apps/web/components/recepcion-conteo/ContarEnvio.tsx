"use client";

import { useRouter } from "next/navigation";
import { ArrowDownToLine, CircleHelp, FileText, History, MessageSquarePlus, Tag } from "lucide-react";
import { usePrendasCreadas } from "@/components/recepcion-envio/usePrendasCreadas";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { ComboResponsable } from "@/components/ComboResponsable";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import type { DestinoHoja } from "@/components/recepcion-envio/HojaPrenda";
import { usePrecargarEnReposo } from "@/components/HojaBajoDemanda";
import { CerrarElEnvioBajoDemanda, HojaPrendaBajoDemanda } from "./hojas-bajo-demanda";
import { CorregirSalida, LlevarAlStock, SalidaHecha } from "./LlevarAlStock";
import { leerSalidasDelEnvio } from "@/lib/recepcion-conteo-acciones";
import { loQueSale, ultimaSalidaDe, urlEtiquetasDeLaTanda, type LineaDeSalida, type ResultadoDeSalida, type SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import { antesDeRehacerLaPantalla } from "@/lib/salida-sin-guardar";
import { avisoDeLaTanda, destinoDeLaCorreccion, escritoAlVolver, fraseDeLaTabla, paradaQueRecibio, seGuardaAlVolver, sinVolverAlStock, soloSeMueve, tablaQueVuelve, type FotoDeParada, type QueQuedoMal } from "@/lib/recepcion-correccion-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { buscarPrendasParaRecibir, prepararPrendaAlRecibir } from "@/lib/recepcion-envio-acciones";
import { combinacionesNuevas, SIN_USO, type CombinacionNueva } from "@/lib/recepcion-campo-lista-reglas";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import type { ColorAlta } from "@/lib/alta-producto";
import { leerObservacionesDelEnvio } from "@/lib/recepcion-conteo-acciones";
import { deLasLineas, type ObservacionDeEnvio } from "@/lib/observaciones-envio-reglas";
import { buenasDeRecibidos, despuesDeRecibirEnvio, mensajeDeLaRecepcion, sumasDe, type CatalogoParaRecibir, type DetalleEnvio, type PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import {
  conteoDeVariantes,
  detallarPrenda,
  lineasALaVista,
  pasarAOtraPrenda,
  ponerTallas,
  repartoEnOtraPrenda,
  resumenDelCierre,
  sumarPrenda,
  textoResumenDelCierre,
  variantesDeConteo,
  proveedorDeLaHoja,
  type ClaveLinea,
  type ConteosDelEnvio,
  type LineaParaContar,
  type PrendaSeparada,
  type Separado,
  type VarianteSeparada,
  SEPARADO_VACIO,
  agregarModeloEnCero,
  devolverModelo,
  totalSeparado,
  quitarModelo,
  renombrarModelo,
  agregarPrendaEnCero,
  cambiarCantidadNuevaDescrita,
  marcaDeLinea,
  contadasDe,
  costoDePrendaEnLinea,
} from "@/lib/recepcion-conteo-reglas";
import {
  agruparLineas,
  alAgregarALaLista,
  gruposSinIdentificar,
  idCampoIdentificar,
  lineaDeLaPrenda,
  minimoDelGrupo,
  repartirSeparado,
  sinIdentificarDelGrupo,
  repartirTotal,
  type GrupoDeLineas,
  type Reparto,
} from "@/lib/recepcion-grupos-reglas";
import {
  cantidadDeModelo,
  categoriasDelEnvio,
  categoriasDelFiltro,
  cifrasDelResumen,
  nombreDeParada,
  tipoDeParada,
  claveDeNombre,
  sePuedeQuitarCategoria,
  claveDeParada,
  conMiles,
  focoTrasElFiltro,
  grupoDeLaClave,
  idCampoParada,
  lineasDeLaParada,
  costoDeLaParada,
  opcionesDelFiltro,
  paradaContada,
  paradaEnFoco,
  porLlevarAlStock,
  paradasDelGrupo,
  siguientePendiente,
  repartirElegida,
  repartirOtraPrenda,
  repartirModeloCon,
  repartirOtroCambio,
  nombrePorDefecto,
  marcaSugeridaDelModelo,
  SIN_FILTRO,
  type CategoriaDelEnvio,
  type FiltroDelConteo,
  type ParadaDelConteo,
  yaEnStockDelEnvio,
  lineasParaCorregir,
  claveTrasCorregir,
} from "@/lib/recepcion-modelos-reglas";
import { abreAlElegir } from "@/lib/recepcion-numero-reglas";
import { filasDistintas, puedeSerDistinto, type Distinto, type ModoDistinto } from "@/lib/recepcion-distinto-reglas";
import type { IntentoDeLlevar } from "./useLlevarAlStock";
import { borradorDeTallas, marcasDeLaTabla, modoDeTallas, modosAlCambiar, sinLoQueEntro, tablaConLoMarcado, tablaParaElNumero, tallasListas, type BorradorTallas, type MarcasDeLaTabla, type ModoDeTallas } from "@/lib/recepcion-tallas-reglas";
import { EditarModelo, type CambioDelModelo } from "./EditarModelo";
import { CorregirCategoriaModelo } from "./CorregirCategoriaModelo";
import { QuitarModelo } from "./QuitarModelo";
import type { ProveedorDeLaLista } from "./ProveedorNuevoRecepcion";
import type { MarcaRegistrada } from "./MarcaNuevaRecepcion";
import { ElegirQuienCuenta } from "./ElegirQuienCuenta";
import { ObservacionesAnotadas, HojaObservacion } from "./ObservacionesDeLinea";
import { PapelesDeLaCompra } from "./PapelesDeLaCompra";
import { ComoSeCuenta } from "./ComoSeCuenta";
import { FotoPorQr } from "./FotoPorQr";
import { vistaDeLaFoto } from "@/lib/recepcion-foto-reglas";
import type { FotosDelConteo } from "./useFotosDelConteo";
import type { Borrador, EstadoGuardado } from "./RecibirContando";
import type { AntesDeLaHoja } from "./CerrarElEnvio";
import { TodoEnElStock } from "./mesa/TodoEnElStock";
import { historialDelEnvio, prendasParaEtiquetar } from "@/lib/recepcion-cerrado-reglas";
import { claveEnElStock, conQueSeAbre, enElStockQueSeVe, opcionesDeLaLista, ordenDeFabrica, quienLaCuenta, repartirLaLista, type OrdenDeLaLista } from "@/lib/recepcion-lista-reglas";
import { sinTurno, tituloDicho } from "@/lib/recepcion-mesa-reglas";
import { antesDeCerrar, cifrasDeLaCaja } from "@/lib/recepcion-cierre-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { diaLargo } from "@/lib/ingresos-reglas";
import { Boton } from "@/components/ui/campos";
import type { OfrecidoEnCategoria } from "@/lib/recepcion-altas-reglas";
import { QuienRecibe } from "./mesa/QuienRecibe";
import { useAltoDeLaMesa } from "./mesa/useAltoDeLaMesa";
import { usePedirFotos } from "./usePedirFotos";
import { CabeceraDeLaMesa, type CaraDeLaMesa } from "./mesa/CabeceraDeLaMesa";
import { ElegirEtiquetas } from "./mesa/ElegirEtiquetas";
import { HistorialDelEnvio } from "./mesa/HistorialDelEnvio";
import { EnElStock } from "./mesa/EnElStock";
import { ListaDeLaMesa, type EnElStockDeLaMesa } from "./mesa/ListaDeLaMesa";
import { MenuDeLaPrenda } from "./mesa/MenuDeLaPrenda";
import { PrendaEnLaMano } from "./mesa/PrendaEnLaMano";
import { PrendaNueva } from "./mesa/PrendaNueva";
import { CualEs, type FalloAlElegir } from "./mesa/CualEs";
import { MenuPorDecir } from "./mesa/MenuPorDecir";
import { SinDecirCual } from "./mesa/SinDecirCual";
import { preguntaDeCualEs, proveedorDeLaMarca, SIN_MARCA as SIN_MARCA_ELEGIDA } from "@/lib/recepcion-cual-es-reglas";
import { empezarNueva, retomarNueva, type LaNueva } from "@/lib/recepcion-prenda-nueva-reglas";
import { prendaDeLaCategoria } from "@/lib/sugerencias-alta-producto";
import { usePreciosDeVenta } from "./usePreciosDeVenta";
import { contadasAlRepartir } from "@/lib/recepcion-mesa-reglas";
import { AVISO_ETIQUETAS, FRASE_ES_OTRA } from "@/lib/recepcion-correccion-reglas";
import { modeloSeQuita } from "@/lib/recepcion-modelos-reglas";
import { primerNombre } from "@/lib/recepcion-conteo-reglas";
import { LoQueAnotoCompras } from "./LoQueAnotoCompras";
import { MenuAcciones, type ItemMenu } from "@/components/ui/MenuAcciones";

// Contar (ADR-0393; modelo por modelo desde el 2026-11-02, ADR-0604; en dos mitades desde el 2026-11-11, ADR-0645). A la izquierda, lo del envío: cómo va todo, el buscador con sus filtros
// en un botón, las categorías, cada una una sola vez y con sus modelos adentro, y abajo quién cuenta y el único «Revisar y cerrar». A la derecha, UNO a la vez: cuántas llegaron de ese modelo
// y, si se quiere, sus tallas y colores. Se fueron la columna «Resumen del envío» y las tarjetas Re stock / Producto nuevo: nadie las leía y lo que hacían vive en la lista. Cada cambio se
// guarda solo. La guía de foco enciende el próximo modelo sin contar.
//
// Por dentro la base sigue guardando una fila por línea de la compra: `lib/recepcion-modelos-reglas.ts` dice en qué línea cae cada modelo y `lib/recepcion-grupos-reglas.ts` reparte. Lo que no
// tiene modelo (un envío sin aviso, una compra que no anotó qué prendas eran) se cuenta como un total y después se identifica.


/** Con mouse y teclado, un modelo sin contar llega con su número listo para escribir. Con el dedo no: abriría el teclado encima del contador antes de verlo. */
const conMouse = (): boolean => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

type Hoja =
  // Las tallas, los colores y las fotos de la prenda. `enTabla`: lo que el tablero mostraba al abrirla; arranca con eso marcado y el tablero muestra después lo que quedó marcado.
  | { tipo: "prenda"; grupo: string; prenda: PrendaRecepcion; parada: string; enTabla: MarcasDeLaTabla }
  // «Crear ahora» de una nueva ya descrita: la hoja de la prenda, sin una prenda de partida (la descripción es el nombre que se ofrece).
  // `imprimir`: se llegó con «Llevar e imprimir»: la hoja manda las etiquetas apenas estén listas.
  | { tipo: "salida-hecha"; resultado: ResultadoDeSalida; nombre: string; imprimir?: boolean }
  // `antes`: cómo estaban las paradas de la prenda al abrir, para saber cuál recibe lo que vuelve y qué tenía repartido.
  | { tipo: "corregir-salida"; salida: SalidaDelEnvio; antes: FotoDeParada[] }
  // Vuelve de «Corregir» por el precio o el costo: directo a la confirmación, sin pasar por la tabla. `costosAntes`: lo que cada línea proponía antes de deshacer.
  | { tipo: "llevar-corregido"; parada: string; costosAntes: ReadonlyMap<ClaveLinea, number | null> }
  // «Contar sin decir cuál»: qué son y cuántas; en una fila que ya existe, solo cuántas.
  | { tipo: "sin-cual"; parada: string | null; categoriaId: string }
  // «Elegir etiquetas» de una que ya entró.
  | { tipo: "etiquetas"; prenda: string }
  | { tipo: "editar"; parada: string }
  // La categoría y la marca de un modelo «por crear» de la compra, mal anotadas (Felipe 2026-11-12).
  | { tipo: "corregir"; parada: string }
  | { tipo: "quitar"; parada: string }
  | { tipo: "quitar-categoria"; categoria: string }
  | null;

/** «¿Cuál es?» y «Prenda nueva» (ADR-0781), en el lugar de la prenda: de una fila de la lista (`parada`; si ya decía qué prenda es, para cambiarla) o de algo más que salió de la caja (`null`). */
type PorDecir = { cara: "buscar" | "nueva"; parada: string | null; categoriaId: string };
/** Lo que se le crea a la caja sin fila todavía: su borrador y su foto viven bajo esta llave. */
const SIN_FILA = "::nueva";
/** Lo que se suma a la lista: la prenda del catálogo o, si no se sabe cuál es, su nombre. */
type ModeloPedido = { categoriaId: string; proveedorId: string | null; marcaId: string | null; nombre: string; nota: string | null; prenda: PrendaRecepcion | null; porDefecto: boolean; cantidad?: number };

type LoQueSabeLaMesa = { cual: string; antes: AntesDeLaHoja | null; onIr: () => void; fotoDe: (productoId: string) => string | null; onClose: () => void };
const LaHojaQueCierra = ({ dibujar, ...p }: LoQueSabeLaMesa & { dibujar: (p: LoQueSabeLaMesa) => ReactNode }) => dibujar(p);

export function ContarEnvio({
  detalle,
  lineas,
  conteos,
  sinAviso,
  reabierto,
  catalogo,
  responsable,
  guardados,
  errores,
  prendas,
  papeles = [],
  alSubirFoto,
  veDinero,
  soloSede = false,
  veExistencias,
  esperandoGuardar,
  onSalida,
  onLlevado,
  cabecera,
  onPrendaVista,
  proveedoresDirectorio = [],
  onProveedorNuevo,
  onMarcaNueva,
  onColorNuevo,
  onOfrecido,
  onCostoDePrenda,
  costoAnotado,
  fotosDelConteo,
  onEscribir,
  sinGuardar = 0,
  onReintentar,
  modos,
  onModos: setModos,
  tablas,
  onTablas: setTablas,
  onAgregar,
  onMover,
  cierre,
}: {
  detalle: DetalleEnvio;
  lineas: readonly LineaParaContar[];
  conteos: ConteosDelEnvio | null;
  sinAviso: boolean;
  reabierto: boolean;
  catalogo: CatalogoParaRecibir | null;
  responsable: ControlResponsable;
  guardados: Readonly<Record<string, EstadoGuardado>>;
  errores: Readonly<Record<string, string>>;
  prendas: ReadonlyMap<string, PrendaRecepcion>;
  /** Los papeles de la compra: su botón va en el resumen. */
  papeles?: ComponentProps<typeof PapelesDeLaCompra>["papeles"];
  alSubirFoto?: ComponentProps<typeof PapelesDeLaCompra>["alSubirFoto"];
  veDinero: boolean;
  /** Una terminal (ADR-0531): el precio de venta que se pone al llevar al stock vale solo en su sede. */
  soloSede?: boolean;
  veExistencias: boolean;
  /** Lo último que se escribió todavía viaja a la base. */
  esperandoGuardar: boolean;
  /** Algo salió al stock o se corrigió: se vuelve a leer lo contado y la página. */
  /** Algo entró o salió del stock: se vuelve a leer. Responde `false` si no se pudo. */
  onSalida: () => Promise<boolean>;
  /** Una prenda de una línea entró al stock: la pantalla de arriba lo anota en el acto, sin esperar la relectura. */
  onLlevado: (claveLinea: string, productoId: string, unidades: number, tandas: number) => void;
  /** Qué envío es: el día que llegó, su número y de quién, y lo que se le puede hacer («⋯»). */
  cabecera: { fecha: string | null; datos: readonly string[]; acciones: ItemMenu[] };
  /** Recuerda una prenda ya leída (con sus tallas y colores), para no volver a buscarla. */
  onPrendaVista: (p: PrendaRecepcion) => void;
  /** Sin aviso: todo el directorio, para decir quién trae una marca nueva (ADR-0635). */
  proveedoresDirectorio?: readonly ProveedorDeLaLista[];
  /** Se creó un proveedor o una marca en esta visita: la pantalla los suma a sus listas. */
  onProveedorNuevo?: (p: ProveedorDeLaLista) => void;
  onMarcaNueva?: (r: MarcaRegistrada) => void;
  /** Un color o una mezcla creados al contar: entran al catálogo de la visita. */
  onColorNuevo: (c: ColorAlta) => void;
  /** Una categoría empezó a ofrecer una talla, un tejido o un patrón que no usaba. */
  onOfrecido: (o: OfrecidoEnCategoria) => void;
  /** ADR-0641 act. 2026-11-11: el costo escrito al crear una prenda (en su hoja), para que el cierre lo traiga puesto. */
  onCostoDePrenda?: (claveLinea: string, productoId: string, costoTexto: string) => void;
  /** Lo anotado con `onCostoDePrenda`, para que «Llevar al stock ahora» también lo traiga puesto (Felipe 2026-12-07). */
  costoAnotado?: (claveLinea: string, productoId: string) => string | null;
  /** La foto tomada de cada modelo nuevo: vive en la pantalla del envío para no perderse al pasar a «Revisar y cerrar» (`useFotosDelConteo`). */
  fotosDelConteo: FotosDelConteo;
  onEscribir: (linea: LineaParaContar, cambio: Partial<Borrador>) => void;
  /** Cuántas líneas no se pudieron guardar, en todo el envío. */
  sinGuardar?: number;
  /** Vuelve a mandar lo que no se pudo guardar. */
  onReintentar: () => void;
  /** De cada modelo: «solo la cantidad» o «tallas y colores ahora», y lo escrito en su tabla (viven en la pantalla: ir a Cerrar y volver no los borra). */
  modos: Readonly<Record<string, ModoDeTallas>>;
  onModos: Dispatch<SetStateAction<Readonly<Record<string, ModoDeTallas>>>>;
  tablas: Readonly<Record<string, BorradorTallas>>;
  onTablas: Dispatch<SetStateAction<Readonly<Record<string, BorradorTallas>>>>;
  onAgregar: (nuevo: { proveedorId: string | null; categoriaId: string; marcaId: string | null; separado?: Separado }) => Promise<ClaveLinea | null>;
  /** «Editar» con otra categoría o marca: la base pasa el modelo de línea en una transacción. Devuelve el error, o la línea adonde llegó. */
  onMover: (m: { linea: LineaParaContar; nombre: string; nombreNuevo: string; nota: string | null; categoriaId: string; marcaId: string | null }) => Promise<{ error: string | null; destino: ClaveLinea | null }>;
  /** «¿La caja quedó vacía?», la hoja que cierra el envío: la dibuja quien sabe cerrarlo, con lo que solo sabe la mesa. */
  cierre: (p: LoQueSabeLaMesa) => ReactNode;
}) {
  const router = useRouter();
  // Lo agregado en esta visita se ve aunque todavía esté en 0 (lo de fuera de la guía en 0 es «lo quitado»).
  const [agregados, setAgregados] = useState<ReadonlySet<string>>(new Set());
  // Se cuenta UNA cosa a la vez: `foco` es la llave de su parada (un modelo, o el total de un grupo sin modelos). Arranca donde diga `conQueSeAbre`.
  const [foco, setFoco] = useState<string | null>(() => conQueSeAbre(categoriasDelEnvio(agruparLineas(lineasALaVista(lineas, new Set(), null))))?.clave ?? null);
  /** La última que se llevó al stock, si no quedaba otra por contar ni por llevar: con la lista vacía, el panel dice «Todo está en el stock». */
  const [ultimaLlevada, setUltimaLlevada] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroDelConteo>(SIN_FILTRO);
  /** El orden de la lista que la persona eligió; sin elegir, el de fábrica (`ordenDeFabrica`). */
  const [ordenElegido, setOrden] = useState<OrdenDeLaLista | null>(null);
  /** En el celular el envío tiene dos caras: la prenda que se cuenta y lo registrado (ADR-0781). En la computadora se ven las dos. */
  const [cara, setCara] = useState<CaraDeLaMesa>("contar");
  /** La prenda de «En el stock» que se está mirando (`claveEnElStock`), en el lugar de la que se cuenta. */
  const [viendo, setViendo] = useState<string | null>(null);
  /** «¿Cuál es?» de algo más, o «Prenda nueva». Sin esto se ve lo elegido en la lista. */
  const [otra, setOtra] = useState<PorDecir | null>(null);
  /** Lo escrito de cada prenda nueva: tocar otra fila y volver lo encuentra igual. */
  const [borradores] = useState(() => new Map<string, LaNueva>());
  /** Pasó a la línea de su marca: cuando la lista la traiga ahí, esa fila es esta prenda. */
  const [porElegir, setPorElegir] = useState<{ clave: string; prenda: PrendaRecepcion } | null>(null);
  /** La categoría que acaba de recibir una prenda: su fila se ilumina una vez. */
  const [recien, setRecien] = useState<string | null>(null);
  // Lo que llega con su número listo para escribir: viene de apretar Enter en lo anterior, de elegir en la lista algo sin contar o de agregarlo desde su hoja. Cada pedido lleva su
  // propio número (`vez`): pedir otra vez el mismo modelo es un pedido nuevo, y el Dial lo vuelve a abrir aunque se haya cerrado (`esPedidoNuevo`).
  const [escribirEn, setEscribirEn] = useState<{ clave: string; vez: number } | null>(null);
  const pedidosDeAbrir = useRef(0);
  const pedirAbrir = (clave: string) => ({ clave, vez: ++pedidosDeAbrir.current });
  const [fotos, setFotos] = useState<ReadonlyMap<string, string | null>>(() => new Map());
  // La foto que se toma al contar vive en la pantalla del envío (`useFotosDelConteo`), no aquí: este contador se desmonta al pasar a «Revisar y
  // cerrar», y la foto se perdía al volver para crear la prenda (Felipe 2026-12-07).
  const { tomadas, vistasTomadas, puedeIA, tomarFoto, recibirDelCelular, cambiarSinFondo, quitarFotoTomada, moverFoto, yaEsDeLaPrenda } = fotosDelConteo;
  // «Con el celular» (ADR-0699, 2c): el modelo cuyo QR está a la vista.
  const [fotoQr, setFotoQr] = useState<{ clave: string; nombre: string; prefijo: string | null } | null>(null);
  const mesa = useAltoDeLaMesa();

  const visibles = lineasALaVista(lineas, agregados, foco?.startsWith("extra:") ? (grupoDeLaClave(foco) as ClaveLinea) : null);
  const grupos = agruparLineas(visibles);
  // Lo último de cada grupo, para un «Deshacer» que llega cuando ya cambió algo más.
  const gruposVivos = useRef(grupos);
  const tablasVivas = useRef(tablas);
  // Todas las líneas, también las que no se ven: lo quitado que se queda en 0 sale de los grupos, y «Deshacer» tiene que poder volver a escribirlo.
  const lineasVivas = useRef(lineas);
  useLayoutEffect(() => {
    gruposVivos.current = grupos;
    tablasVivas.current = tablas;
    lineasVivas.current = lineas;
  });
  // La guía, «Pasar a cerrar» y el resumen miran todo el envío; el filtro solo decide qué se ve a la izquierda.
  const todas = categoriasDelEnvio(grupos);
  const paradasDelEnvio = todas.flatMap((c) => c.paradas);
  // Lo que se cuenta es lo que se eligió, esté o no en la lista: si el filtro lo sacara mientras se le suma, el contador se iría bajo el dedo.
  const parada = paradaEnFoco(paradasDelEnvio, foco);
  const claveEnFoco = parada?.clave ?? null;
  // El modo de cada modelo viene contestado por lo que es (ADR-0645): lo del catálogo se reparte ahora; lo nuevo sin crear, después. Lo que la persona eligió manda.
  const modoDe = (p: ParadaDelConteo): ModoDeTallas => modoDeTallas(modos[p.clave], !!p.modelo?.conTallas, !!p.modelo?.productoId);
  const enAhora = new Set(paradasDelEnvio.filter((p) => p.modelo && modoDe(p) === "ahora").map((p) => p.clave));
  const categoriasDelConteo = categoriasDelFiltro(grupos, filtro, parada?.clave ?? null, enAhora);
  const paradas = categoriasDelConteo.flatMap((c) => c.paradas);
  // Lo próximo sin contar del envío: adonde se pasa al terminar con lo de ahora.
  const faltaContar = parada ? siguientePendiente(paradasDelEnvio, parada.clave) : null;
  const opciones = opcionesDelFiltro(grupos, filtro);
  const cifras = cifrasDelResumen(todas, enAhora);
  // En una terminal hay que elegir quién cuenta antes de guardar: es lo primero que falta, y se elige ahí mismo.
  const faltaQuien = responsable.estado === "falta";
  const [hoja, setHoja] = useState<Hoja>(null);
  // Mientras una prenda entra al stock la mesa no recibe toques (auditoría 2026-12-30): lo que se tocaba en ese rato se armaba sobre la
  // línea de antes y, al guardarse, devolvía a «por llevar» lo que ya había entrado. `releyendo`: un reintento que la base ya tenía no
  // dice cómo quedó la línea, así que se espera la relectura.
  // Las marcas de los intentos de llevar, por prenda. Viven aquí y no en la prenda que está en la mano: si su respuesta se perdió y la
  // persona miró otra prenda y volvió, el reintento salía con otra marca y lo que ya había entrado podía entrar otra vez.
  const [intentosDeLlevar] = useState(() => new Map<string, IntentoDeLlevar>());
  const [llevando, setLlevando] = useState(false);
  const [releyendo, setReleyendo] = useState(false);
  // La última tanda que entró al stock: el aviso de esquina que sale al cerrar su hoja la usa para «Corregir». No se dibuja.
  const [tandaReciente, setTandaReciente] = useState<{ resultado: ResultadoDeSalida; nombre: string; productoId: string; variantes: readonly VarianteSeparada[] } | null>(null);
  // Se corrigió una tanda: cuando la relectura traiga lo que volvió, la pantalla queda donde estaba.
  const [porRestaurar, setPorRestaurar] = useState<{ que: QueQuedoMal; salida: SalidaDelEnvio; antes: FotoDeParada[]; costosAntes: ReadonlyMap<ClaveLinea, number | null> } | null>(null);
  // Corregir saca del stock: hasta que vuelva, esa prenda lo sigue diciendo, y si solo era la talla o el color su tabla no ofrece cambiar lo contado, aunque se cierre y se reabra.
  const [salioDelStock, setSalioDelStock] = useState<{ productoId: string; soloMover: boolean } | null>(null);
  const moverSinCambiar = (productoId: string | undefined) => !!salioDelStock?.soloMover && salioDelStock.productoId === productoId;
  // Se corrigió y la relectura falló: la lista queda vieja (la prenda desaparece de ella) y hay que decirlo, o se vuelve a contar.
  const [sinLeer, setSinLeer] = useState(false);
  // La hoja de la prenda y la que cierra bajan cuando la pantalla queda libre (ADR-0674): contar no los espera, y abren al instante.
  usePrecargarEnReposo(HojaPrendaBajoDemanda);
  usePrecargarEnReposo(CerrarElEnvioBajoDemanda);
  // «Igual que la anterior» (tarea 7 de Recibir): lo último que se agregó y se creó en este envío, para ofrecerlo de un toque en el siguiente.
  // Las prendas creadas salen de la base (innovar `recibir-crear-prenda#1`): las del conteo
  // creadas desde que se abrió el envío, así la ficha sobrevive a recargar; lo que se crea aquí se suma sin esperar a releer.
  const creadas = usePrendasCreadas([...new Set(grupos.flatMap((g) => g.separado.prendas.map((p) => p.productoId)))].sort(), detalle.abiertoEn);
  // Agregar un modelo (o ir a uno desde esa hoja) también deja su número listo para escribir (tarea 4 de las 30 de Recibir, 2026-11-14). Con la hoja abierta el cursor es suyo, y al
  // cerrarse la hoja lo devuelve a donde estaba en un `setTimeout(0)`: el número se abre en otro, puesto después de ese. Abierto antes, perdería el cursor al instante y se cerraría solo.
  const [escribirAlCerrar, setEscribirAlCerrar] = useState<string | null>(null);
  useEffect(() => {
    if (hoja || !escribirAlCerrar) return;
    const t = window.setTimeout(() => {
      setEscribirEn(pedirAbrir(escribirAlCerrar));
      setEscribirAlCerrar(null);
    }, 0);
    return () => window.clearTimeout(t);
  }, [hoja, escribirAlCerrar]);
  // Las observaciones de todo el envío (ADR-0507), leídas una vez; cada modelo muestra las suyas.
  const [observaciones, setObservaciones] = useState<readonly ObservacionDeEnvio[]>([]);
  useEffect(() => {
    let vivo = true;
    void leerObservacionesDelEnvio(detalle.id).then(({ observaciones: leidas }) => vivo && setObservaciones(leidas));
    return () => {
      vivo = false;
    };
  }, [detalle.id]);
  // La mesa (ADR-0781). El precio y el costo escritos viven aquí: pasar a otra prenda y volver los encuentra como quedaron.
  const preciosDeVenta = usePreciosDeVenta();
  const [costosEscritos, setCostosEscritos] = useState<Record<string, string>>({});
  /** «Distinto por color o talla» de cada prenda, hasta que sale entera; y de cuál está abierta la hoja. */
  const [distintos, setDistintos] = useState<Record<string, Distinto>>({});
  const [hojaDistinto, setHojaDistinto] = useState<string | null>(null);
  /** La tanda que se quedó sin respuesta, por parada: si entró, su parte sale del tablero (`sinLoQueEntro`). */
  const [enDuda, setEnDuda] = useState<Record<string, readonly { varianteId: string; cantidad: number }[]>>({});
  /** «Etiquetas»: se queda como la persona lo dejó mientras recibe este envío. */
  const [etiquetasAlLlevar, setEtiquetasAlLlevar] = useState(true);
  const [llenarTodas, setLlenarTodas] = useState(0);
  /** Lo que se abre desde el «⋯» del envío. */
  const [abierto, setAbierto] = useState<"papeles" | "como" | "nota" | "etiquetas" | "historial" | null>(null);
  /** «¿La caja quedó vacía?», abierta. */
  const [cerrando, setCerrando] = useState(false);
  const [notaDe, setNotaDe] = useState<string | null>(null);
  const [verCompra, setVerCompra] = useState<string | null>(null);
  /** Volvió de «Corregir» y hay que mover sus tallas: la frase que dice qué. */
  const [corregido, setCorregido] = useState<{ parada: string; frase: string } | null>(null);
  const [errorHoja, setErrorHoja] = useState<string | null>(null);
  const grupo = parada?.grupo ?? null;
  const lineasDeEsto = parada ? lineasDeLaParada(parada) : [];

  const faltanIdentificar = gruposSinIdentificar(grupos);
  const proveedores = conteos?.proveedores ?? [];
  const marcasDelEnvio = [...new Set(grupos.flatMap((g) => (g.principal.marca ? [g.principal.marca.id] : [])))];
  // Sin aviso, sin nada contado no hay recepción (la base tampoco la cierra): se cuenta o se cancela.
  const nadaContado = sinAviso && visibles.length > 0 && visibles.every((l) => contadasDe(l) === 0);
  const puedeCerrar = visibles.length > 0 && faltanIdentificar.length === 0 && !nadaContado;

  function elegir(p: ParadaDelConteo, escribir = false) {
    setViendo(null);
    setOtra(null);
    setCara("contar");
    setErrorHoja(null);
    setUltimaLlevada(null);
    setEscribirEn(escribir ? pedirAbrir(p.clave) : null);
    setFoco(p.clave);
    // Se fue a contar otra cosa: lo que se corrigió ya no se abre solo.
    setPorRestaurar(null);
  }

  /** Elegir en la lista. En el celular pasa a «Contar» con lo elegido arriba, aunque la lista se haya bajado. */
  function elegirEnLaLista(p: ParadaDelConteo, escribir = false) {
    // Lo que todavía no se contó llega con su número listo para escribir (tarea 4 de las 30 de Recibir, 2026-11-14): sin aviso todo se escribe a mano, y era un clic más por modelo.
    // Lo ya contado no: se eligió para mirarlo o repartirlo. Vale también para el que ya está en el contador: su número se vuelve a abrir.
    elegir(p, abreAlElegir({ pidio: escribir, contada: paradaContada(p), conMouse: conMouse() }));
    alInicioDeLaCara();
  }

  /** En el celular se baja con la página: al cambiar de cara, lo nuevo se ve desde su comienzo. */
  function alInicioDeLaCara() {
    requestAnimationFrame(() => {
      if (mesa.current && mesa.current.getBoundingClientRect().top < 0) window.scrollTo({ top: 0 });
    });
  }

  /** «¿Qué más hay en la caja?»: algo que no está en la lista. Con su categoría, si se pidió desde ella. */
  function buscarOtra(categoria: string | null) {
    setOtra({ cara: "buscar", parada: null, categoriaId: todas.find((c) => c.clave === categoria)?.categoria?.id ?? "" });
    setViendo(null);
    // Con todo en el stock no queda nada en la mano: volver sin elegir nada muestra «Todo está en el stock» y no la última prenda.
    if (ultimaLlevada) {
      setUltimaLlevada(null);
      setFoco(null);
    }
    setErrorHoja(null);
    setCara("contar");
    setPorRestaurar(null);
    alInicioDeLaCara();
  }

  function verLoQueEntro(clave: string) {
    setViendo(clave);
    setOtra(null);
    setCara("contar");
    alInicioDeLaCara();
  }

  /** Cambió el filtro: si lo que se cuenta ya no se ve, se pasa a lo primero sin contar de lo que se ve. Escribir en el buscador no cuenta: el contador cambiaba solo mientras se tecleaba (prueba ciega, 2026-11-02). */
  function cambiarFiltro(f: FiltroDelConteo) {
    setFiltro(f);
    if (f.texto !== filtro.texto || (f.estado === filtro.estado && f.tipo === filtro.tipo && f.marcaId === filtro.marcaId && f.proveedorId === filtro.proveedorId)) return;
    const nuevo = focoTrasElFiltro(categoriasDelFiltro(grupos, f, null, enAhora), parada?.clave ?? null);
    if (nuevo !== (parada?.clave ?? null)) {
      setFoco(nuevo);
      setEscribirEn(null);
    }
  }

  /** Guarda lo que cambió en cada línea de la categoría (cada una se guarda sola, con su propio aviso). */
  function aplicar(r: Reparto) {
    // El modelo que se está mirando sigue en su modo aunque este cambio le suelte las tallas: su tabla no se cierra mientras se escribe.
    if (parada) setModos((ms) => modosAlCambiar(ms, parada.clave, !!prendaSeparada(parada)?.variantes));
    for (const c of r.cambios) onEscribir(c.linea, { contadas: c.contadas, separado: c.separado });
  }

  /** Esa fila, como está ahora: lo que se decide tras una espera no se escribe sobre lo que había al empezar. */
  const filaDeAhora = (clave: string): ParadaDelConteo | undefined => {
    const g = gruposVivos.current.find((x) => x.clave === grupoDeLaClave(clave));
    return g && paradasDelGrupo(g).find((x) => x.clave === clave);
  };

  /** El costo escrito al crear una prenda, por producto, hasta que la lista la traiga. */
  const costosPorAnotar = useRef(new Map<string, string>());
  // El pedido de «Color», «Tallas» o una casilla «—» que está en camino.
  const pedidoDeCrear = useRef<{ clave: string; token: string } | null>(null);
  /** Las marcas de las prendas nuevas que ya quedaron en el catálogo sin llegar a su fila: no se vuelven a usar para otra prenda. */
  const creadasSinPoner = useRef(new Set<string>());

  const coloresOrden = (catalogo?.colores ?? []).map((c) => c.codigo);
  const tallasDeLaCategoria = (g: GrupoDeLineas) => catalogo?.categorias.find((c) => c.id === g.principal.categoria?.id)?.tallas ?? [];
  const prendaSeparada = (p: ParadaDelConteo): PrendaSeparada | undefined => (p.modelo?.productoId ? p.grupo.separado.prendas.find((x) => x.productoId === p.modelo?.productoId) : undefined);

  /** La persona dejó este número en el contador: el del modelo, o el total de un grupo sin modelos (se reparte entre sus líneas cambiando lo mínimo). */
  function escribirEnParada(p: ParadaDelConteo, n: number) {
    // Sin modelo: lo contado de antes, sobre lo que ya se dijo qué es.
    if (!p.modelo) return aplicar(repartirTotal(p.grupo, minimoDelGrupo(p.grupo) + n));
    // Si lo repartido en su tabla ahora suma justo lo contado, se guarda con sus tallas.
    const prenda = p.modelo.productoId ? prendas.get(p.modelo.productoId) : undefined;
    const tabla = tablaParaElNumero(tablas[p.clave], prenda, prendaSeparada(p)?.variantes ?? null, coloresOrden, tallasDeLaCategoria(p.grupo), n - p.modelo.enStock);
    const conNumero = cantidadDeModelo(p.grupo.separado, p.modelo, n);
    // La tabla reparte lo que queda por entrar al stock: lo que ya entró no se vuelve a repartir.
    // La que volvió de corregir no se confirma cambiando el número: solo tocándola o llevándola.
    const cuadra = !!tabla && !!prenda && !tabla.porRevisar && tallasListas(tabla.conteo, prenda, n - p.modelo.enStock);
    const nuevo = cuadra ? ponerTallas(conNumero, prenda.productoId, prenda, variantesDeConteo(tabla.conteo, prenda)) : conNumero;
    aplicar(repartirModeloCon(p.grupo, p.modelo, nuevo));
    if (tabla && prenda) setTablas((t) => ({ ...t, [p.clave]: { ...tabla, sinGuardar: !cuadra && !tabla.porRevisar && sumasDe(tabla.conteo, prenda).contado > 0 } }));
  }

  /**
   * «Llegaron las N» y «Poner en cero» pisan lo que ya se había contado de un toque: si había algo, el aviso ofrece deshacerlo, tallas incluidas (ley 7 de Formidable: se confirma solo lo
   * irreversible). Desde cero no hay nada que perder y no se avisa.
   */
  function ponerDeUnToque(p: ParadaDelConteo, n: number) {
    const antes = p.modelo ? p.modelo.contadas : sinIdentificarDelGrupo(p.grupo);
    const sep = prendaSeparada(p);
    escribirEnParada(p, n);
    if (antes <= 0 || antes === n) return;
    avisar.exito(n === 0 ? "Lo pusiste en cero" : `Lo dejaste en ${conMiles(n)}`, {
      detalle: `Tenía ${conMiles(antes)}.`,
      accion: {
        texto: "Deshacer",
        onClick: () => {
          const g = gruposVivos.current.find((x) => x.clave === p.grupo.clave);
          const actual = g ? paradasDelGrupo(g).find((x) => x.clave === p.clave) : undefined;
          if (!g || !actual) return;
          if (actual.modelo && sep?.variantes) {
            aplicar(repartirModeloCon(g, actual.modelo, ponerTallas(cantidadDeModelo(g.separado, actual.modelo, antes), sep.productoId, sep, sep.variantes)));
            // Volvió lo guardado: la tabla se arma de ahí, sin nada que esperar.
            setTablas((t) => {
              const copia = { ...t };
              delete copia[p.clave];
              return copia;
            });
          } else escribirEnParada(actual, antes);
        },
      },
    });
  }

  /** Lo separado de un grupo cambió por otra cosa que el contador (llegó otra prenda, sus tallas, las sin nombre): lo contado lo sigue. */
  function escribirSeparado(g: GrupoDeLineas, s: Separado) {
    aplicar(repartirOtroCambio(g, s));
  }

  /**
   * Lo que quedó en el tablero de una prenda (ADR-0781). Contar ES repartir: lo contado pasa a ser lo que suman las tallas (`contadasAlRepartir`) y se guarda con
   * ellas en una sola escritura. Se mira el grupo y la tabla DE AHORA, no los de este dibujo: un «Deshacer» del aviso llega segundos después.
   */
  function contarEnTablero(claveParada: string, prenda: PrendaRecepcion, tabla: BorradorTallas) {
    const actual = filaDeAhora(claveParada);
    if (!actual?.modelo) return;
    const g = actual.grupo;
    const sep = prendaSeparada(actual);
    const suma = sumasDe(tabla.conteo, prenda).contado;
    const previa = tablasVivas.current[claveParada];
    const sumaAntes = previa ? sumasDe(previa.conteo, prenda).contado : (sep?.variantes ?? []).reduce((a, v) => a + v.cantidad, 0);
    const cantidad = contadasAlRepartir({ contadas: sep?.cantidad ?? 0, sumaAntes, suma, soloMover: moverSinCambiar(prenda.productoId) });
    const lista = cantidad > 0 && tallasListas(tabla.conteo, prenda, cantidad);
    const conNumero = cantidadDeModelo(g.separado, actual.modelo, actual.modelo.enStock + cantidad);
    const separado = lista
      ? ponerTallas(conNumero, prenda.productoId, prenda, variantesDeConteo(tabla.conteo, prenda))
      : sep?.variantes
        ? detallarPrenda(conNumero, prenda.productoId, [])
        : conNumero;
    aplicar(repartirModeloCon(g, actual.modelo, separado));
    setTablas((t) => ({ ...t, [claveParada]: { ...tabla, porRevisar: false, sinGuardar: !lista && suma > 0 } }));
  }

  /** «Dejar para después». Sin decir cuál es, entra al almacén contada y queda en «Por terminar». Lo que ya tenía tallas las suelta. El aviso ofrece deshacerlo. */
  function dejarParaDespues(p: ParadaDelConteo) {
    const m = p.modelo;
    const alSiguiente = () => {
      const siguiente = siguientePendiente(paradasDelEnvio, p.clave);
      if (siguiente) elegirEnLaLista(siguiente);
      else buscarOtra(null);
    };
    // Lo contado sin nombre ya está en «Por terminar»: solo se pasa a lo que sigue.
    if (!m) return alSiguiente();
    const sep = prendaSeparada(p);
    setModos((ms) => ({ ...ms, [p.clave]: "despues" }));
    if (!m.productoId) {
      avisar.exito("Queda para después", {
        detalle: `${m.nombre} no entra al stock hasta que la crees.`,
        accion: { texto: "Deshacer", onClick: () => setModos((ms) => ({ ...ms, [p.clave]: "ahora" })) },
      });
      return alSiguiente();
    }
    if (sep?.variantes) {
      const antes = sep.variantes;
      const productoId = sep.productoId;
      escribirSeparado(p.grupo, detallarPrenda(p.grupo.separado, productoId, []));
      setTablas((t) => {
        const copia = { ...t };
        delete copia[p.clave];
        return copia;
      });
      avisar.exito("Tallas y colores para después", {
        detalle: `${m.nombre} no entra al stock hasta tener sus tallas.`,
        accion: {
          texto: "Deshacer",
          onClick: () => {
            const g = gruposVivos.current.find((x) => x.clave === p.grupo.clave);
            if (!g) return;
            setModos((ms) => ({ ...ms, [p.clave]: "ahora" }));
            escribirSeparado(g, detallarPrenda(g.separado, productoId, antes));
          },
        },
      });
    }
  }

  /** El tacho. El aviso ofrece volverlo atrás: quitar uno por error no debería costar el conteo. */
  function quitarModeloDe(p: ParadaDelConteo) {
    const m = p.modelo;
    if (!m) return;
    const antes = p.grupo.separado;
    const siguiente = paradasDelEnvio.find((x) => x.clave !== p.clave && !paradaContada(x)) ?? paradasDelEnvio.find((x) => x.clave !== p.clave) ?? null;
    escribirSeparado(p.grupo, quitarModelo(antes, m));
    if (parada?.clave === p.clave) setFoco(siguiente?.clave ?? null);
    if (p.grupo.separado.prendas.length + p.grupo.separado.nuevas.length === 1) setAgregados((a) => new Set([...a].filter((k) => !p.grupo.lineas.some((l) => l.clave === k))));
    avisar.exito(`Quitaste ${m.nombre}`, {
      accion: {
        texto: "Deshacer",
        onClick: () => {
          // Si era lo único de su línea, ya no está a la vista: se vuelve a mostrar y se escribe sobre la línea de ahora. Comparado con el grupo de antes parecería que no cambió nada.
          setAgregados((a) => new Set([...a, ...p.grupo.lineas.map((l) => l.clave)]));
          const g = gruposVivos.current.find((x) => x.clave === p.grupo.clave);
          if (g) {
            escribirSeparado(g, devolverModelo(g.separado, antes, m));
          } else {
            const l = lineasVivas.current.find((x) => x.clave === p.grupo.principal.clave) ?? p.grupo.principal;
            const separado = devolverModelo(l.conteo?.separado ?? SEPARADO_VACIO, antes, m);
            onEscribir(l, { contadas: (l.conteo?.enStock ?? 0) + totalSeparado(separado), separado });
          }
          setFoco(p.clave);
        },
      },
    });
  }

  /** El tacho de una categoría que se agregó entera (ADR-0605). El aviso la devuelve con lo que tenía. */
  function quitarCategoria(c: CategoriaDelEnvio) {
    if (!sePuedeQuitarCategoria(c)) return;
    const antes = c.grupos.flatMap((g) => g.lineas);
    const claves = antes.map((l) => l.clave);
    const siguiente = paradasDelEnvio.find((x) => !c.paradas.some((p) => p.clave === x.clave) && !paradaContada(x)) ?? paradasDelEnvio.find((x) => !c.paradas.some((p) => p.clave === x.clave)) ?? null;
    const focoAntes = parada?.clave ?? null;
    for (const g of c.grupos) aplicar(repartirSeparado(g, SEPARADO_VACIO, 0));
    setAgregados((a) => new Set([...a].filter((k) => !claves.includes(k as ClaveLinea))));
    if (parada && c.paradas.some((p) => p.clave === parada.clave)) setFoco(siguiente?.clave ?? null);
    avisar.exito(`Quitaste ${c.categoria?.nombre ?? "la categoría"}`, {
      accion: {
        texto: "Deshacer",
        onClick: () => {
          setAgregados((a) => new Set([...a, ...claves]));
          // Cada línea, sobre su versión de ahora: quitarlas ya la cambió.
          for (const l of antes) onEscribir(lineasVivas.current.find((x) => x.clave === l.clave) ?? l, { contadas: l.conteo?.contadas ?? 0, separado: l.conteo?.separado ?? SEPARADO_VACIO });
          setFoco(focoAntes);
        },
      },
    });
  }

  /** El «+» de la categoría: el modelo cae en la línea de esa categoría y marca (o abre una) y queda en 0 en el contador. */
  async function crearModelo(m: ModeloPedido): Promise<string | null> {
    const { categoriaId } = m;
    const llave = m.prenda ? m.prenda.productoId : claveDeNombre(m.nombre);
    const conModelo = (s: Separado): Separado => {
      if (m.prenda) {
        const con = agregarPrendaEnCero(s, { productoId: m.prenda.productoId, nombre: m.prenda.nombre, codigo: m.prenda.codigo });
        return m.cantidad ? sumarPrenda(con, m.prenda, m.cantidad) : con;
      }
      const con = agregarModeloEnCero(s, { nombre: m.nombre, nota: m.nota, porDefecto: m.porDefecto });
      return m.cantidad ? cambiarCantidadNuevaDescrita(con, m.nombre, m.cantidad) : con;
    };
    if (m.prenda) onPrendaVista(m.prenda);
    const destino = alAgregarALaLista(grupos, { proveedorId: m.proveedorId, categoriaId, marcaId: m.marcaId });
    if (destino.tipo === "dentro") {
      escribirSeparado(destino.grupo, conModelo(destino.grupo.separado));
      setFoco(claveDeParada(destino.grupo, llave));
      if (conMouse()) setEscribirAlCerrar(claveDeParada(destino.grupo, llave));
    } else {
      const clave = await onAgregar({ proveedorId: m.proveedorId, categoriaId, marcaId: m.marcaId, separado: conModelo(SEPARADO_VACIO) });
      if (!clave) return "No se pudo agregar. Revisa la conexión y vuelve a intentar.";
      setAgregados((a) => new Set([...a, clave]));
      setFoco(`${clave}::${llave}`);
      if (conMouse()) setEscribirAlCerrar(`${clave}::${llave}`);
    }
    setFiltro(SIN_FILTRO);
    setErrorHoja(null);
    setOtra(null);
    return null;
  }

  /**
   * «Editar» un modelo agregado al contar (Felipe 2026-12-21): su nombre y su descripción y, si cambiaron, su categoría y su marca. Con la misma
   * categoría y marca solo se renombra. Si no, la base lo pasa con lo contado a la línea de esa categoría y esa marca en UNA transacción
   * (`mover_modelo_al_contar`): con dos guardados sueltos, /chaos lo perdió con un corte de red y lo contó dos veces al reintentar.
   */
  const guardarEdicion = async (p: ParadaDelConteo, cambio: CambioDelModelo): Promise<string | null> => (await moverModelo(p, cambio)).error;

  async function moverModelo(p: ParadaDelConteo, cambio: CambioDelModelo): Promise<{ error: string | null; clave: string }> {
    const { grupo: g, modelo: m } = p;
    if (!m) return { error: null, clave: p.clave };
    const llave = claveDeNombre(cambio.nombre);
    const mismaLinea = cambio.categoriaId === (g.principal.categoria?.id ?? "") && cambio.marcaId === (g.principal.marca?.id ?? null);
    if (mismaLinea) {
      escribirSeparado(g, renombrarModelo(g.separado, m.nombre, { nombre: cambio.nombre, nota: cambio.nota }));
      // La llave de la parada sale del nombre: la foto tomada se va con el modelo a su llave nueva.
      moverFoto(p.clave, claveDeParada(g, llave));
      setFoco(claveDeParada(g, llave));
      return { error: null, clave: claveDeParada(g, llave) };
    }
    // La línea donde está anotado (un grupo puede juntar varias).
    const linea = g.lineas.find((l) => l.conteo?.separado.nuevas.some((n) => claveDeNombre(n.descripcion ?? "") === claveDeNombre(m.nombre)));
    if (!linea) return { error: "No se encontró la línea de este modelo: recarga la pantalla.", clave: p.clave };
    const proveedorId = g.principal.proveedor?.id ?? null;
    // Adónde llega se mira antes de mover: después, la lista ya lo tiene en su lugar nuevo.
    const destinoEnLaLista = alAgregarALaLista(grupos, { proveedorId, categoriaId: cambio.categoriaId, marcaId: cambio.marcaId });
    const { error, destino } = await onMover({ linea, nombre: m.nombre, nombreNuevo: cambio.nombre, nota: cambio.nota, categoriaId: cambio.categoriaId, marcaId: cambio.marcaId });
    if (error || !destino) return { error: error ?? "No se pudo pasar el modelo. Revisa la conexión y vuelve a intentar.", clave: p.clave };
    const claveNueva = destinoEnLaLista.tipo === "dentro" ? claveDeParada(destinoEnLaLista.grupo, llave) : `${destino}::${llave}`;
    // Lo agregado a mano se ve aunque quede en 0; la línea que se quedó sin nada deja de verse, como al quitar su último modelo.
    setAgregados((a) => {
      const sin = g.separado.prendas.length + g.separado.nuevas.length === 1 ? [...a].filter((k) => !g.lineas.some((l) => l.clave === k)) : [...a];
      return new Set([...sin, destino]);
    });
    moverFoto(p.clave, claveNueva);
    setFoco(claveNueva);
    return { error: null, clave: claveNueva };
  }

  async function leerPrenda(g: GrupoDeLineas, productoId: string, nombre: string | null): Promise<PrendaRecepcion | null> {
    const ya = prendas.get(productoId);
    if (ya) return ya;
    const l = g.principal;
    if (!l.categoria) return null;
    const { prendas: halladas } = await buscarPrendasParaRecibir(l.categoria.id, marcaDeLinea(l).id, nombre ?? "");
    const hallada = halladas.find((x) => x.productoId === productoId) ?? null;
    if (hallada) onPrendaVista(hallada);
    return hallada;
  }

  /** «Es otra prenda»: «¿Cuál es?» en su lugar. Nada cambia hasta elegir la que sí es. */
  function cambiarDePrenda(p: ParadaDelConteo) {
    setOtra({ cara: "buscar", parada: p.clave, categoriaId: p.grupo.principal.categoria?.id ?? "" });
    setErrorHoja(null);
    alInicioDeLaCara();
  }

  /** Esa fila es esta prenda: lo contado pasa a ella y se sigue con su tablero, en la misma pantalla. Se guarda ya. */
  function prendaDeLaFila(p: ParadaDelConteo, prenda: PrendaRecepcion) {
    const era = p.modelo?.productoId ? { productoId: p.modelo.productoId, nombre: p.modelo.nombre, codigo: p.modelo.codigo, variantes: prendas.get(p.modelo.productoId)?.variantes ?? [] } : null;
    onPrendaVista(prenda);
    aplicar(era ? repartirOtraPrenda(p.grupo, era, prenda) : repartirElegida(p.grupo, p.modelo, prenda));
    // Si la anotó Compras, la fila sigue siendo la misma aunque la prenda se llame distinto (Felipe 2026-11-11). Si la agregó quien cuenta, su llave pasa del nombre a la prenda:
    // la mesa la sigue, y la foto tomada se va con ella (2026-12-07).
    const nuevaClave = p.modelo?.anotada && !era ? p.clave : claveDeParada(p.grupo, prenda.productoId);
    // Su foto ya es de la prenda: deja de guardarse en el aparato (antes de moverla, para que no se guarde con la llave nueva).
    yaEsDeLaPrenda(p.clave);
    yaEsDeLaPrenda(nuevaClave);
    moverFoto(p.clave, nuevaClave);
    borradores.delete(p.clave);
    if (era) {
      // El tablero de la que no era ya no vale, y el de la que sí es se arma con lo que se le sumó.
      const reparto = repartoEnOtraPrenda(p.grupo.separado, era, prenda);
      const guardado = pasarAOtraPrenda(p.grupo.separado, era, prenda).prendas.find((x) => x.productoId === prenda.productoId)?.variantes;
      setTablas((t) => ({
        ...Object.fromEntries(Object.entries(t).filter(([k]) => k !== p.clave && k !== nuevaClave)),
        ...(reparto.length > 0 && !guardado ? { [nuevaClave]: { ...tablaQueVuelve(prenda, coloresOrden, tallasDeLaCategoria(p.grupo), reparto), sinGuardar: true } } : {}),
      }));
      setCorregido((c) => (c?.parada === p.clave ? null : c));
    }
    setFoco(nuevaClave);
    setOtra(null);
    setErrorHoja(null);
    setModos((ms) => ({ ...ms, [nuevaClave]: "ahora" }));
    if (conMouse()) setEscribirAlCerrar(nuevaClave);
  }

  /**
   * «Es esta», elegida del catálogo o recién creada. Va a su fila, o a la lista si es algo más de la caja. Una línea es de UNA categoría y UNA marca: lo que agregó quien cuenta
   * pasa a la de la prenda; lo que anotó Compras no se cambia solo.
   */
  async function esEsta(clave: string | null, prenda: PrendaRecepcion, de: { categoriaId: string; marcaId: string | null; proveedorId?: string | null; juntar?: boolean }): Promise<FalloAlElegir> {
    const p = clave === null ? null : (filaDeAhora(clave) ?? null);
    if (p && p.modelo?.productoId === prenda.productoId) {
      setOtra(null);
      return null;
    }
    // Ya está en la lista con lo suyo contado: juntarlas no se puede separar después, así que se pregunta.
    const yaContadas = p ? paradasDelEnvio.filter((x) => x.modelo?.productoId === prenda.productoId).reduce((n, x) => n + (prendaSeparada(x)?.cantidad ?? 0), 0) : 0;
    const estas = p?.modelo ? p.modelo.contadas - p.modelo.enStock : p ? sinIdentificarDelGrupo(p.grupo) : 0;
    if (yaContadas > 0 && estas > 0 && !de.juntar) {
      return {
        texto: `Ya hay ${conMiles(yaContadas)} de ${prenda.nombre} en la lista. ¿Le sumas ${estas === 1 ? "esta" : `estas ${conMiles(estas)}`}?`,
        opciones: [{ texto: `Sí, ${yaContadas + estas === 1 ? "es 1" : `son ${conMiles(yaContadas + estas)}`}`, hacer: () => esEsta(clave, prenda, { ...de, juntar: true }) }],
      };
    }
    const enElGrupo = !!p && (p.grupo.principal.categoria?.id ?? "") === de.categoriaId && (p.grupo.principal.marca?.id ?? null) === de.marcaId;
    if (p && enElGrupo) {
      prendaDeLaFila(p, prenda);
      return null;
    }
    const aparte = async (): Promise<FalloAlElegir> => {
      const ya = paradasDelEnvio.find((x) => x.modelo?.productoId === prenda.productoId);
      if (ya) {
        elegirEnLaLista(ya, true);
        return null;
      }
      const proveedorId = de.proveedorId !== undefined ? de.proveedorId : proveedorDeLaMarca(de.marcaId, proveedores, catalogo?.vinculos ?? [], sinAviso);
      if (proveedorId === "preguntar") {
        return { texto: `¿De qué proveedor es ${prenda.nombre}?`, opciones: proveedores.map((x) => ({ texto: x.nombre, hacer: () => esEsta(null, prenda, { ...de, proveedorId: x.id }) })) };
      }
      return crearModelo({ categoriaId: de.categoriaId, marcaId: de.marcaId, proveedorId, nombre: prenda.nombre, nota: null, prenda, porDefecto: false });
    };
    if (!p) return aparte();
    if (p.modelo?.productoId) {
      // Era de otra categoría o de otra marca: primero llega a la suya con lo contado y recién sale de esta. Si algo falla, no se pierde nada. La que avisó Compras queda en 0.
      const deLaMarca = proveedorDeLaMarca(de.marcaId, proveedores, catalogo?.vinculos ?? [], sinAviso);
      const m = p.modelo;
      const suGrupo = p.grupo.clave;
      const fallo = await crearModelo({ categoriaId: de.categoriaId, marcaId: de.marcaId, proveedorId: deLaMarca === "preguntar" ? (p.grupo.principal.proveedor?.id ?? null) : deLaMarca, nombre: prenda.nombre, nota: null, prenda, porDefecto: false, cantidad: prendaSeparada(p)?.cantidad ?? 0 });
      if (fallo) return fallo;
      const g = gruposVivos.current.find((x) => x.clave === suGrupo);
      if (g) escribirSeparado(g, quitarModelo(g.separado, m));
      setCorregido((c) => (c?.parada === p.clave ? null : c));
      return null;
    }
    if (p.modelo && !p.modelo.anotada && p.modelo.enStock === 0) {
      const { error, clave: llego } = await moverModelo(p, { nombre: prenda.nombre, nota: p.modelo.nota, categoriaId: de.categoriaId, marcaId: de.marcaId });
      if (error) return error;
      setPorElegir({ clave: llego, prenda });
      return null;
    }
    const suCategoria = p.grupo.principal.categoria;
    const otraCategoria = suCategoria?.id !== de.categoriaId;
    const dice = (c: string | null | undefined, m: string | null) => (otraCategoria ? (c ?? "otra categoría") : (m ?? "ninguna marca"));
    const marcaDeLaPrenda = de.marcaId ? (catalogo?.marcas.find((x) => x.id === de.marcaId)?.nombre ?? prenda.marca?.nombre ?? null) : null;
    const suya = dice(catalogo?.categorias.find((c) => c.id === de.categoriaId)?.nombre, marcaDeLaPrenda);
    const anotada = dice(suCategoria?.nombre, p.grupo.principal.marca?.nombre ?? null);
    return {
      texto: `${prenda.nombre} es de ${suya}. Esta fila está anotada como ${anotada}.`,
      opciones: [
        ...(catalogo && lineasParaCorregir(p) ? [{ texto: "Corregir la fila", hacer: async () => (setHoja({ tipo: "corregir", parada: p.clave }), null) }] : []),
        { texto: "Contarla aparte", hacer: () => esEsta(null, prenda, de) },
      ],
    };
  }

  /** «Es nueva»: su página, con lo que ya se sabe de ella, o con lo que se dejó a medio llenar. */
  function abrirNueva(p: ParadaDelConteo | null, desde: { categoriaId: string; nombre: string }) {
    const clave = p?.clave ?? SIN_FILA;
    // Si se está cambiando de prenda, tampoco tiene que ser de la categoría de la fila.
    const categoriaId = p && !p.modelo?.productoId ? (p.grupo.principal.categoria?.id ?? "") : desde.categoriaId;
    const categoria = catalogo?.categorias.find((c) => c.id === categoriaId) ?? null;
    let previa = borradores.get(clave);
    // Esa nueva ya quedó en el catálogo (no se pudo poner en la lista) y su marca está usada. Si se retomara para describir OTRA prenda, la
    // base la tomaría por la misma y le sumaría a aquella las tallas, la foto y el costo de esta (auditoría 2026-12-30): empieza limpia.
    // La que quedó creada se encuentra con «Buscar».
    if (previa && creadasSinPoner.current.has(previa.token)) {
      borradores.delete(clave);
      if (clave === SIN_FILA) quitarFotoTomada(SIN_FILA);
      previa = undefined;
    }
    const enLista = todas.find((c) => c.categoria?.id === categoriaId);
    const marcaId = p ? (p.grupo.principal.marca?.id ?? SIN_MARCA_ELEGIDA) : (enLista ? marcaSugeridaDelModelo(enLista) : "") || (marcasDelEnvio.length === 1 ? marcasDelEnvio[0] : "");
    // Si se está cambiando de prenda, el nombre que tenía es justo el que no era.
    const escrito = desde.nombre.trim() || (p?.modelo && !p.modelo.porDefecto && !p.modelo.productoId ? p.modelo.nombre : null);
    borradores.set(clave, previa ? retomarNueva(previa, { categoria, escrito: desde.nombre }) : empezarNueva({ token: crypto.randomUUID(), categoria, marcaId, escrito, nota: p?.modelo?.nota ?? null }));
    setOtra({ cara: "nueva", parada: p?.clave ?? null, categoriaId });
    setErrorHoja(null);
    alInicioDeLaCara();
  }

  /** Quedó creada: va a su fila y, si se escribió su costo, el envío lo recuerda para llevarla. */
  async function creadaEn(clave: string | null, prenda: PrendaRecepcion, de: { categoriaId: string; marcaId: string | null; proveedorId: string | null; costo: string | null }): Promise<FalloAlElegir> {
    const { costo } = de;
    if (costo) costosPorAnotar.current.set(prenda.productoId, costo);
    const fallo = await esEsta(clave, prenda, de);
    if (fallo) {
      const usada = borradores.get(clave ?? SIN_FILA)?.token;
      if (usada) creadasSinPoner.current.add(usada);
      return fallo;
    }
    if (clave === null) {
      yaEsDeLaPrenda(SIN_FILA);
      quitarFotoTomada(SIN_FILA);
      borradores.delete(SIN_FILA);
    }
    return null;
  }

  /** «Contar sin decir cuál»: la fila queda contada con el nombre de su categoría, por terminar. */
  async function contarSinDecir(clave: string | null, x: { categoriaId: string; proveedorId: string | null; cantidad: number }): Promise<string | null> {
    if (clave !== null) {
      const p = filaDeAhora(clave);
      if (!p) return "Esa fila ya no está en la lista.";
      escribirEnParada(p, x.cantidad);
      return null;
    }
    const categoria = catalogo?.categorias.find((c) => c.id === x.categoriaId);
    if (!categoria) return "Elige qué son.";
    const nombre = nombrePorDefecto(prendaDeLaCategoria(categoria), todas.find((c) => c.categoria?.id === categoria.id) ?? null);
    const error = await crearModelo({ categoriaId: categoria.id, marcaId: null, proveedorId: x.proveedorId, nombre, nota: null, prenda: null, porDefecto: true, cantidad: x.cantidad });
    if (error) return error;
    setEscribirAlCerrar(null);
    buscarOtra(null);
    avisar.exito(`${conMiles(x.cantidad)} de ${categoria.nombre} por terminar`, {
      accion: {
        texto: "Deshacer",
        onClick: () => {
          const p = gruposVivos.current.flatMap(paradasDelGrupo).find((y) => y.modelo && !y.modelo.productoId && y.modelo.nombre === nombre && y.grupo.principal.categoria?.id === categoria.id);
          if (p?.modelo) escribirSeparado(p.grupo, quitarModelo(p.grupo.separado, p.modelo));
        },
      },
    });
    return null;
  }

  /** Lo contado sin decir de qué modelo, fuera. El aviso lo devuelve. */
  function quitarSueltas(p: ParadaDelConteo) {
    const antes = p.grupo.lineas;
    const n = sinIdentificarDelGrupo(p.grupo);
    aplicar(repartirTotal(p.grupo, minimoDelGrupo(p.grupo)));
    avisar.exito(`Quitaste ${conMiles(n)} sin identificar`, {
      accion: {
        texto: "Deshacer",
        onClick: () => {
          for (const l of antes) onEscribir(lineasVivas.current.find((x) => x.clave === l.clave) ?? l, { contadas: l.conteo?.contadas ?? 0, separado: l.conteo?.separado ?? SEPARADO_VACIO });
          setFoco(p.clave);
        },
      },
    });
  }

  /**
   * Volvió de la hoja de tallas y colores de la prenda. Abierta desde la tabla (`eran` y `marcas`), la tabla muestra justo lo que quedó marcado: lo nuevo y lo que la prenda ya tenía
   * y estaba escondido se suman; lo desmarcado sale con sus cantidades, y el aviso ofrece deshacerlo. Si no, se suma lo recién creado, sin perder lo escrito.
   */
  function volverATabla(claveParada: string, g: GrupoDeLineas, antes: PrendaRecepcion | null, prenda: PrendaRecepcion, eran?: MarcasDeLaTabla, marcas?: MarcasDeLaTabla) {
    onPrendaVista(prenda);
    const guardadas = g.separado.prendas.find((x) => x.productoId === prenda.productoId)?.variantes ?? null;
    const tabla = tablas[claveParada] ?? borradorDeTallas(antes ?? prenda, coloresOrden, tallasDeLaCategoria(g), guardadas);
    if (eran && marcas) {
      const r = tablaConLoMarcado(tabla, prenda, eran, marcas);
      contarEnTablero(claveParada, prenda, r.tabla);
      if (r.perdidas > 0) {
        avisar.exito("Quitaste tallas o colores de la tabla", {
          detalle: `Tenían ${conMiles(r.perdidas)}.`,
          accion: { texto: "Deshacer", onClick: () => contarEnTablero(claveParada, prenda, tabla) },
        });
      }
    } else {
      const ejes = (vs: PrendaRecepcion["variantes"], de: "tallaId" | "colorCodigo") => new Set(vs.map((v) => v[de] ?? ""));
      const nuevas = (de: "tallaId" | "colorCodigo") => [...ejes(prenda.variantes, de)].filter((x) => !ejes(antes?.variantes ?? [], de).has(x));
      setTablas((t) => ({ ...t, [claveParada]: { ...tabla, tallas: [...new Set([...tabla.tallas, ...nuevas("tallaId")])], colores: [...new Set([...tabla.colores, ...nuevas("colorCodigo")])] } }));
    }
    setHoja(null);
  }

  /** Le suma a la prenda las combinaciones que llegaron y no tenía. El mismo pedido lleva el mismo token: un reintento no la duplica. */
  async function sumarCombinaciones(p: ParadaDelConteo, prenda: PrendaRecepcion, variantes: CombinacionNueva[]): Promise<{ prenda: PrendaRecepcion; error: string | null }> {
    if (variantes.length === 0) return { prenda, error: null };
    const linea = lineaDeLaPrenda(p.grupo, { productoId: prenda.productoId }) ?? p.grupo.principal;
    const destino = destinoDe(detalle, linea, "agregar", prenda, proveedores.length, sinAviso);
    const clave = JSON.stringify([prenda.productoId, variantes]);
    if (pedidoDeCrear.current?.clave !== clave) pedidoDeCrear.current = { clave, token: crypto.randomUUID() };
    const { prenda: con, error } = await prepararPrendaAlRecibir(
      {
        p_despacho_id: destino.despachoId,
        p_despacho_item_id: destino.despachoItemId,
        p_categoria_id: destino.despachoItemId ? null : destino.categoriaId,
        p_marca_id: destino.despachoItemId ? null : destino.marcaId,
        p_producto_id: prenda.productoId,
        p_referencia: null,
        p_variantes: variantes,
        p_precio: null,
        p_descripcion: null,
        p_tejido_id: null,
        p_patron_id: null,
        p_confirmo_distinto: false,
        p_token: pedidoDeCrear.current.token,
        p_proveedor_id: destino.despachoItemId ? null : destino.proveedorId,
      },
      responsable.firma(),
      prenda,
    );
    if (error) {
      responsable.despues(error);
      return { prenda, error: esFalloDeRed(error) ? "No llegó la señal. Vuelve a intentarlo: no se duplica." : (mensajeDeLaRecepcion(error) ?? traducirError(error, "sumar las tallas o colores")) };
    }
    pedidoDeCrear.current = null;
    return con ? { prenda: con, error: null } : { prenda, error: "Se guardó, pero la pantalla no pudo leerlo. Vuelve a entrar al envío." };
  }

  /** Lo que quedó marcado en «Color» o en «Tallas»: se crea lo que la prenda no tenía y la tabla muestra justo eso. */
  async function aplicarMarcas(p: ParadaDelConteo, marcas: Partial<MarcasDeLaTabla>): Promise<string | null> {
    if (!prendaDeLaParada || !tablaDeLaParada) return null;
    const eran = marcasDeLaTabla(tablaDeLaParada);
    const son = { ...eran, ...marcas };
    // La talla única y el «sin color» no se marcan: siguen como estaban.
    const conSinEje = (visibles: readonly string[], marcadas: readonly string[]) => [...visibles.filter((k) => k === ""), ...marcadas];
    const faltan = combinacionesNuevas(prendaDeLaParada, { tallas: conSinEje(tablaDeLaParada.tallas, son.tallaIds), colores: conSinEje(tablaDeLaParada.colores, son.colorCodigos) });
    const r = await sumarCombinaciones(p, prendaDeLaParada, faltan);
    if (r.error === null) volverATabla(p.clave, p.grupo, prendaDeLaParada, r.prenda, eran, son);
    return r.error;
  }

  const paradaAEditar = hoja?.tipo === "editar" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const paradaACorregir = hoja?.tipo === "corregir" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const lineasACorregir = paradaACorregir ? lineasParaCorregir(paradaACorregir) : null;
  const paradaSinCual = hoja?.tipo === "sin-cual" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const paradaAQuitar = hoja?.tipo === "quitar" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const categoriaAQuitar = hoja?.tipo === "quitar-categoria" ? (todas.find((c) => c.clave === hoja.categoria) ?? null) : null;
  const grupoDeHoja = hoja && "grupo" in hoja ? (grupos.find((g) => g.clave === hoja.grupo) ?? null) : null;
  // Vino en la guía sin decir qué modelos: lo que sigue es agregarlos.
  const sinModelos = todas.find((c) => c.paradas.length === 0 && !c.hayConteo) ?? null;
  // La prenda de la hoja se guarda en la línea de la compra que la anotó (de ahí salen su precio sugerido y su costo).
  const lineaDeHoja = grupoDeHoja && hoja?.tipo === "prenda" ? lineaDeLaPrenda(grupoDeHoja, { productoId: hoja.prenda.productoId }) : null;
  const categoriaDeHoja = grupoDeHoja?.principal.categoria ? (catalogo?.categorias.find((c) => c.id === grupoDeHoja.principal.categoria?.id) ?? null) : null;

  const todoContado = cifras.estados["por-contar"] === 0 && puedeCerrar;
  const faltaFotoDeFactura = papeles.some((p) => !p.fotoRuta);
  const sepDeLaParada = parada ? prendaSeparada(parada) : undefined;
  const prendaDeLaParada = parada?.modelo?.productoId ? (prendas.get(parada.modelo.productoId) ?? null) : null;
  // La foto del modelo: la del catálogo o, si todavía no la tiene, la que se tomó al contar. La placa y «Llevar al stock» muestran la misma.
  // Un modelo nuevo que todavía no es prenda: su foto se toma, se cambia y se le quita el fondo aquí. Ya creado, la foto es de la prenda.
  const porCrear = !!parada?.modelo && !parada.modelo.productoId && parada.modelo.enStock === 0;
  const fotoDeLaParada = parada ? ((parada.modelo?.productoId ? (fotos.get(parada.modelo.productoId) ?? prendaDeLaParada?.fotoUrl ?? null) : null) ?? vistaDeLaFoto(tomadas.get(parada.clave))) : null;
  // La tabla del modelo que se cuenta: lo escrito en esta visita o, si no, lo guardado. Sin la prenda leída todavía, lo guardado dice cuánto va.
  const tablaDeLaParada = (() => {
    if (!parada || !grupo || !prendaDeLaParada) return null;
    const tabla = tablas[parada.clave] ?? borradorDeTallas(prendaDeLaParada, coloresOrden, tallasDeLaCategoria(grupo), sepDeLaParada?.variantes ?? null);
    const tanda = enDuda[parada.clave];
    return tanda ? sinLoQueEntro(tabla, variantesDeConteo(tabla.conteo, prendaDeLaParada), tanda, sepDeLaParada?.cantidad ?? 0) : tabla;
  })();
  // Lo que se puede llevar al stock ya, sin cerrar el envío: lo repartido en la tabla (aunque sea una parte) o, si la tabla no se abrió en esta visita, lo guardado.
  const paraLlevar = (() => {
    if (!parada?.modelo || !grupo || !sepDeLaParada) return null;
    const linea = lineaDeLaPrenda(grupo, { productoId: sepDeLaParada.productoId });
    if (!linea?.conteo) return null;
    if (tablaDeLaParada && prendaDeLaParada) {
      const sumas = sumasDe(tablaDeLaParada.conteo, prendaDeLaParada);
      const unidades = loQueSale(sumas, sepDeLaParada.cantidad, tablaDeLaParada.conteo.conDanadas && sumas.danadas > 0 && !tablaDeLaParada.conteo.arreglo);
      return unidades > 0 ? { linea, unidades, variantes: variantesDeConteo(tablaDeLaParada.conteo, prendaDeLaParada) } : null;
    }
    const guardadas = sepDeLaParada.variantes ?? [];
    const unidades = guardadas.reduce((a, v) => a + v.cantidad, 0);
    return unidades > 0 ? { linea, unidades, variantes: guardadas } : null;
  })();
  // «Distinto por color o talla»: solo si llegó en más de un color o de una talla, o si ya se puso.
  const distintoDeLaParada = (() => {
    const productoId = parada?.modelo?.productoId;
    if (!parada || !productoId || !prendaDeLaParada || !tablaDeLaParada) return null;
    const filasPor = (modo: ModoDistinto) =>
      filasDistintas(modo, prendaDeLaParada.variantes, paraLlevar?.variantes ?? [], tablaDeLaParada, (codigo) => catalogo?.colores.find((c) => c.codigo === codigo)?.hex ?? null);
    const filas = { color: filasPor("color"), talla: filasPor("talla") };
    const valor = distintos[productoId] ?? null;
    if (!valor && !puedeSerDistinto(filas.color, filas.talla)) return null;
    return {
      valor,
      filas,
      abierta: hojaDistinto === parada.clave,
      onAbierta: (si: boolean) => setHojaDistinto(si ? parada.clave : null),
      onPoner: (d: Distinto | null) =>
        setDistintos((ds) => {
          const copia = { ...ds };
          if (d) copia[productoId] = d;
          else delete copia[productoId];
          return copia;
        }),
    };
  })();
  /** La prenda que se cuenta aquí, con lo recibido que había: si entra al stock sin pasar por `llevada`, la llevó otra persona. */
  const enLaMano = useRef<{ clave: string; nombre: string; productoId: string; recibidos: number } | null>(null);
  /** Ya entró al stock: la prenda suelta su tablero, se ofrece «Corregir» y, con «Etiquetas» prendido, se imprimen. */
  const llevada = (clave: string, nombre: string, productoId: string, variantes: readonly VarianteSeparada[], r: ResultadoDeSalida, imprimir: boolean) => {
    enLaMano.current = null;
    setTablas((t) => {
      const copia = { ...t };
      delete copia[clave];
      return copia;
    });
    const tanda = { resultado: r, nombre, productoId, variantes };
    setTandaReciente(tanda);
    setSalioDelStock((s) => (s?.productoId === productoId ? null : s));
    setCorregido((c) => (c?.parada === clave ? null : c));
    setEnDuda((d) => ({ ...d, [clave]: [] }));
    if (imprimir && r.lineas.length > 0) setHoja({ tipo: "salida-hecha", resultado: r, nombre, imprimir: true });
    else {
      setHoja(null);
      avisarTanda(r.salidaId, tanda);
    }
    void leerSalidasDelEnvio(detalle.id).then(setSalidas);
    // Su categoría se ilumina cuando la relectura ya la trae a «En el stock».
    setRecien(paradasDelEnvio.find((p) => p.clave === clave)?.grupo.principal.categoria?.nombre ?? null);
    if (r.repetido) setReleyendo(true);
    void onSalida().finally(() => {
      setReleyendo(false);
      window.setTimeout(() => setRecien(null), 1600);
    });
  };
  // Lo que está en la mano: una prenda para contar, o algo que todavía no se dice qué es (una fila de la lista, o algo más de la caja).
  const algoMas = otra?.parada === null || !parada;
  const enMano = algoMas ? null : parada;
  // «Es otra prenda»: la fila ya decía cuál es y se está eligiendo la que sí es.
  const cambiando = !!enMano?.modelo?.productoId && otra?.parada === enMano.clave;
  const enLaMesa = !!enMano?.modelo?.productoId && !cambiando;
  const creando = otra?.cara === "nueva" && !enLaMesa && (otra.parada === null || otra.parada === parada?.clave);
  // «Cerrar envío» se pone negro recién cuando ya no queda nada por contar, por decir ni por llevar.
  const quedaEnMano = enMano?.modelo ? (enLaMesa ? enMano.modelo.contadas !== enMano.modelo.enStock : modos[enMano.clave] !== "despues") : creando;
  // Lo que salió de este envío, para ofrecer «Corregir». Se relee cuando cambia lo recibido.
  const nRecibidos = detalle.recibidos?.length ?? 0;
  const [salidas, setSalidas] = useState<SalidaDelEnvio[]>([]);
  useEffect(() => {
    let vivo = true;
    void leerSalidasDelEnvio(detalle.id).then((s) => vivo && setSalidas(s));
    return () => {
      vivo = false;
    };
  }, [detalle.id, nRecibidos]);

  // «Corregir» (docs/milimetro/corregir-lo-que-salio.md): al abrir se anota cómo estaba la prenda, para saber a cuál parada vuelven las unidades y escribirle otra vez lo repartido.
  const paradasDe = (productoId: string) => paradasDelEnvio.filter((p) => p.modelo?.productoId === productoId);
  const abrirCorregir = (salida: SalidaDelEnvio) => {
    const prenda = prendas.get(salida.productoId);
    const antes = paradasDe(salida.productoId).map((p): FotoDeParada => {
      const sep = prendaSeparada(p);
      const tabla = tablas[p.clave];
      return { clave: p.clave, cantidad: sep?.cantidad ?? 0, variantes: tabla && prenda ? variantesDeConteo(tabla.conteo, prenda) : (sep?.variantes ?? []) };
    });
    setHoja({ tipo: "corregir-salida", salida, antes });
  };
  const releerTrasCorregir = () => {
    void leerSalidasDelEnvio(detalle.id).then(setSalidas);
    void onSalida().then((leido) => setSinLeer(!leido));
  };
  /** Esa tanda ya no está en el stock: se suelta. El costo escrito lo guarda el envío y la próxima confirmación lo trae, salvo al deshacer por «Precio o costo»: ahí la base lo suelta. */
  const soltarTanda = (salida: SalidaDelEnvio) => {
    setTandaReciente((t) => (t?.resultado.salidaId === salida.id ? null : t));
    releerTrasCorregir();
  };
  // Sin aviso de esquina: la relectura lo retiraba a medio leer. Lo que se abre (la tabla, la confirmación o «¿Qué prenda es?») dice qué pasó.
  const corregida = (salida: SalidaDelEnvio, antes: FotoDeParada[], que: QueQuedoMal) => {
    setHoja(null);
    setViendo(null);
    setOtra(null);
    setCara("contar");
    // Antes de releer: lo que cada línea proponía de costo, para decir después cuál soltó la base.
    const costosAntes = new Map(lineas.map((l) => [l.clave, costoDePrendaEnLinea(l, salida.productoId)]));
    soltarTanda(salida);
    setPorRestaurar({ que, salida, antes, costosAntes });
    setSalioDelStock({ productoId: salida.productoId, soloMover: soloSeMueve(que) });
  };
  // La relectura ya trae lo que volvió: el modelo queda en el contador y su tabla, como estaba.
  const vuelta = (() => {
    if (!porRestaurar) return null;
    const suyas = paradasDe(porRestaurar.salida.productoId);
    const foto = paradaQueRecibio(porRestaurar.antes, suyas.map((p) => ({ clave: p.clave, cantidad: prendaSeparada(p)?.cantidad ?? 0 })), porRestaurar.salida.unidades);
    const p = foto && suyas.find((x) => x.clave === foto.clave);
    return foto && p ? { ...porRestaurar, foto, p, prenda: prendas.get(porRestaurar.salida.productoId) ?? null } : null;
  })();
  const restaurar = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    restaurar.current = () => {
      if (!vuelta) return;
      const { p, foto, prenda, salida, que, costosAntes } = vuelta;
      setSinLeer(false);
      setFoco(p.clave);
      setEscribirEn(null);
      setModos((ms) => ({ ...ms, [p.clave]: "ahora" }));
      const destino = destinoDeLaCorreccion(que, foto.cantidad > 0);
      if (destino === "prenda") {
        setPorRestaurar(null);
        if (hoja) return;
        cambiarDePrenda(p);
        setCorregido({ parada: p.clave, frase: FRASE_ES_OTRA });
        return;
      }
      // Sin sus tallas leídas no hay tabla que escribir: se leen y esto corre otra vez.
      if (!prenda) {
        void leerPrenda(p.grupo, salida.productoId, salida.prenda).then((leida) => {
          if (leida) return;
          setPorRestaurar(null);
          setErrorHoja(`No se pudieron leer las tallas y colores de ${salida.prenda}. Repártelas otra vez.`);
        });
        return;
      }
      setPorRestaurar(null);
      const tabla = tablaQueVuelve(prenda, coloresOrden, tallasDeLaCategoria(p.grupo), escritoAlVolver(que, foto.variantes, salida.lineas));
      if (seGuardaAlVolver(que)) contarEnTablero(p.clave, prenda, tabla);
      else setTablas((t) => ({ ...t, [p.clave]: { ...tabla, porRevisar: true } }));
      // Con otra hoja abierta (se fue a hacer otra cosa) no se le abre nada encima.
      if (hoja) return;
      if (destino === "precio") setHoja({ tipo: "llevar-corregido", parada: p.clave, costosAntes });
      else setCorregido({ parada: p.clave, frase: fraseDeLaTabla(que, salida.lineas) });
    };
  });
  const claveVuelta = vuelta ? `${vuelta.p.clave}|${vuelta.prenda ? "con" : "sin"}` : null;
  useEffect(() => {
    if (!claveVuelta) return;
    const t = window.setTimeout(() => restaurar.current(), 0);
    return () => window.clearTimeout(t);
  }, [claveVuelta]);

  // Pasó a la línea de su marca: cuando la lista la trae ahí, la fila ya es esa prenda.
  const llegoASuLinea = porElegir ? paradasDelEnvio.some((p) => p.clave === porElegir.clave) : false;
  const alLlegar = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    alLlegar.current = () => {
      if (!porElegir) return;
      const p = filaDeAhora(porElegir.clave);
      setPorElegir(null);
      if (p) prendaDeLaFila(p, porElegir.prenda);
    };
  });
  useEffect(() => {
    if (!llegoASuLinea) return;
    const t = window.setTimeout(() => alLlegar.current(), 0);
    return () => window.clearTimeout(t);
  }, [llegoASuLinea]);
  // El costo escrito al crear una prenda se anota en su línea apenas la lista la trae.
  useEffect(() => {
    for (const [productoId, costo] of costosPorAnotar.current) {
      const p = paradasDelEnvio.find((x) => x.modelo?.productoId === productoId);
      if (!p) continue;
      costosPorAnotar.current.delete(productoId);
      onCostoDePrenda?.(lineaDeLaPrenda(p.grupo, { productoId }).clave, productoId, costo);
    }
  });

  // «Acaba de entrar al stock»: un aviso de esquina al cerrar la hoja de la tanda, que se va solo (Felipe 2026-12-08: «muy invasivo» como franja fija).
  // El «Corregir» del aviso corre segundos después: lee lo último de la pantalla por refs, no lo de cuando se armó el aviso.
  const salidasAlDia = useRef(salidas);
  const corregirAlDia = useRef(abrirCorregir);
  const tandaAlDia = useRef(tandaReciente);
  useLayoutEffect(() => {
    salidasAlDia.current = salidas;
    corregirAlDia.current = abrirCorregir;
    tandaAlDia.current = tandaReciente;
  });
  function avisarTanda(salidaId: string, t = tandaReciente) {
    if (!t || t.resultado.salidaId !== salidaId) return;
    // Sus nombres de talla y color: los de la base o, mientras llegan, los de lo repartido.
    const enVarias = (t.resultado.tandas ?? 1) > 1;
    const lineasDe = (): LineaDeSalida[] =>
      (enVarias ? undefined : salidasAlDia.current.find((x) => x.id === salidaId)?.lineas) ??
      t.variantes.flatMap((v) => (v.cantidad > 0 ? [{ varianteId: v.varianteId, cantidad: v.cantidad, talla: v.talla, color: v.color }] : []));
    const { texto, detalle } = avisoDeLaTanda(t.nombre, t.resultado.unidades, lineasDe(), t.resultado.danadas ?? 0);
    avisar.exito(texto, {
      detalle,
      // Entró en varias tandas, una por costo: «Corregir» abriría solo la última. Se corrigen de a una desde la lista.
      accion: enVarias ? undefined : {
        texto: "Corregir",
        onClick: () => {
          // Ya se corrigió o entró otra: el aviso viejo no abre nada.
          if (tandaAlDia.current?.resultado.salidaId !== salidaId) return;
          corregirAlDia.current(
            salidasAlDia.current.find((x) => x.id === salidaId) ?? { id: salidaId, productoId: t.productoId, prenda: t.nombre, unidades: t.resultado.unidades, quien: null, creadoEn: "", lineas: lineasDe() },
          );
        },
      },
    });
  }

  // Lo que ya entró, por prenda, con la tanda en que entró (para corregirla) y sus etiquetas. Una a medias sale aquí con lo que entró y arriba con lo que falta.
  const yaEntro: EnElStockDeLaMesa[] = yaEnStockDelEnvio(detalle.recibidos).map((y) => {
    const salida = ultimaSalidaDe(salidas, y.prenda);
    // Su parada sigue en el envío aunque ya haya entrado entera: a ella se le anota.
    const parada = paradasDelEnvio.find((p) => !!y.productoId && p.modelo?.productoId === y.productoId) ?? null;
    return { ...y, parada, salida, entro: salida?.creadoEn || null, etiquetas: y.lineas.length > 0 ? urlEtiquetasDeLaTanda(y.lineas, detalle.id) : null };
  });
  // Las que llegaron con falla están aparte: la cabecera cuenta «en el stock» sin ellas, como la hoja de cierre.
  const danadasAparte = yaEntro.reduce((a, y) => a + y.danadas, 0);
  const orden = ordenElegido ?? ordenDeFabrica(yaEntro.length);
  const mirada = viendo ? (yaEntro.find((y) => claveEnElStock(y) === viendo) ?? null) : null;
  // Otra persona llevó al stock la prenda que se estaba contando aquí (llega sola, en vivo). La mesa pasaba a la siguiente sin decir nada y el próximo toque
  // le sumaba a otra prenda: se queda en esta, ya en el stock, y lo dice. Lo que se lleva desde aquí la suelta antes (`llevada`).
  useEffect(() => {
    const antes = enLaMano.current;
    if (antes && foco === antes.clave && parada?.clave !== antes.clave) {
      const entro = nRecibidos > antes.recibidos ? yaEntro.find((y) => y.productoId === antes.productoId) : null;
      if (entro) {
        enLaMano.current = null;
        setViendo(claveEnElStock(entro));
        avisar.aviso(`Otra persona llevó ${antes.nombre} al stock`);
      }
      return;
    }
    const productoId = parada?.modelo?.productoId;
    enLaMano.current = parada && productoId && parada.clave === foco ? { clave: foco, nombre: nombreDeParada(parada), productoId, recibidos: nRecibidos } : null;
    // `yaEntro` se arma en cada dibujo: solo importa cuando cambia lo recibido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foco, parada?.clave, nRecibidos]);
  // Cada fila lleva la foto principal de su prenda (Felipe 2026-12-07: «Sí, en todas»). Se pide una vez por prenda; la que no tiene foto, o si la lectura
  // falla, dibuja su categoría sobre su color (ADR-0333).
  const prendasConFoto = [...new Set([...yaEntro.map((y) => y.productoId), ...paradasDelEnvio.map((p) => p.modelo?.productoId)].flatMap((id) => (id ? [id] : [])))].sort().join(",");
  usePedirFotos(prendasConFoto, setFotos);

  /** Las líneas de la compra que cuenta esta prenda: de ahí sale «Lo que anotó Compras». */
  const lineasDeCompra = (p: ParadaDelConteo) => lineasDeLaParada(p).flatMap((l) => (l.linea ? [l.linea] : []));
  /** Lo que dice la caja del costo: lo escrito aquí, lo escrito al crearla (si el envío no lo tiene todavía) o nada, y vale lo que ya sabe el envío. */
  const costoEscritoDe = (p: ParadaDelConteo): string | undefined => {
    const productoId = p.modelo?.productoId;
    if (!productoId) return undefined;
    if (costosEscritos[productoId] !== undefined) return costosEscritos[productoId];
    const linea = lineaDeLaPrenda(p.grupo, { productoId });
    if (!linea || linea.conteo?.costosPrendas[productoId] != null) return undefined;
    return costoAnotado?.(linea.clave, productoId) ?? undefined;
  };
  const notasDe = (p: ParadaDelConteo) => deLasLineas(observaciones, lineasDeLaParada(p).flatMap((l) => (l.linea ? [l.linea.id] : [])));
  const paradaDeLaNota = notaDe ? (paradasDelEnvio.find((p) => p.clave === notaDe) ?? null) : null;
  const enTotal = repartirLaLista(todas);
  const primera = enTotal.porTerminar[0] ?? null;
  // No queda nada por contar, por decir ni por llevar, y nadie pidió ver una prenda en particular.
  const todoEntro = yaEntro.length > 0 && !primera && !otra && !mirada && (foco === null || foco === ultimaLlevada);
  // Lo que hay que hacer antes de cerrar, de a una cosa: tocar «Cerrar envío» lleva a ella. `null`: ya se puede preguntar por la caja.
  const antesDeLaHoja = ((): (AntesDeLaHoja & { parada: ParadaDelConteo | null; categoria?: string }) | null => {
    const llevar = (parada: ParadaDelConteo) => ({ texto: `Falta llevar al stock ${nombreDeParada(parada)}`, accion: "Ir a ella", parada });
    const sinCuadrar = paradasDelEnvio.find((p) => tablas[p.clave]?.sinGuardar && modos[p.clave] !== "despues");
    if (sinCuadrar) return llevar(sinCuadrar);
    const a = antesDeCerrar(todas, nombreDeParada);
    if (a?.que === "llevar" && a.parada) return llevar(a.parada);
    const sinDecir = faltanIdentificar[0];
    if (sinDecir) {
      const n = sinIdentificarDelGrupo(sinDecir);
      const de = sinDecir.principal.categoria?.nombre ?? "sin categoría";
      const suya = paradasDelEnvio.filter((x) => x.grupo.clave === sinDecir.clave);
      return { texto: n === 1 ? `Falta decir cuál es 1 de ${de}` : `Falta decir cuáles son ${conMiles(n)} de ${de}`, accion: "Decirlo", parada: suya.find((x) => !x.modelo) ?? suya[0] ?? null };
    }
    if (a) return { texto: `Falta decir qué es ${a.nombre}`, accion: "Decirlo", parada: a.parada, categoria: a.categoria.clave };
    if (visibles.length === 0) return { texto: "Todavía no agregaste nada de la caja", accion: "Agregar", parada: null };
    if (nadaContado) return { texto: "Cuenta lo que llegó, o anula el envío", accion: "Contar", parada: paradasDelEnvio[0] ?? null };
    return null;
  })();
  const irALoDeAntes = () => {
    const suya = antesDeLaHoja?.parada;
    if (!suya) return buscarOtra(antesDeLaHoja?.categoria ?? null);
    // Si el filtro la escondía, se quita: se va a ella y tiene que verse en la lista.
    if (!paradas.some((p) => p.clave === suya.clave)) setFiltro(SIN_FILTRO);
    elegirEnLaLista(suya);
  };
  const cerrarLaCaja = () => {
    if (!antesDeLaHoja) return setCerrando(true);
    avisar.aviso(antesDeLaHoja.texto);
    irALoDeAntes();
  };
  // «Cerrar envío»: en la cabecera y, en el celular, al pie de lo registrado. Negro solo cuando es lo que toca y nada más en la pantalla lo pide.
  const cerrarEsLoQueToca = todoContado && !quedaEnMano && !todoEntro;
  const botonCerrar = (
    <Boton type="button" peso={cerrarEsLoQueToca ? "primario" : "fantasma"} onClick={cerrarLaCaja} data-guia="recepcion.pasar-a-cerrar">
      Cerrar envío
    </Boton>
  );
  const enElEnvio = new Set(paradasDelEnvio.flatMap((p) => (p.modelo?.productoId ? [p.modelo.productoId] : [])));
  // «¿Cuál es?»: de una fila de la lista (`dicha`), o de algo más que salió de la caja.
  const dicha = enLaMesa ? null : enMano;
  const mDicha = dicha?.modelo ?? null;
  const categoriaDicha = dicha?.grupo.principal.categoria ?? null;
  const costoDicho = dicha ? costoDeLaParada(dicha) : null;
  const precioDicho = dicha ? (lineasDeLaParada(dicha).find((l) => l.linea?.precioVentaSugerido != null)?.linea?.precioVentaSugerido ?? null) : null;
  const categoriaInicial = dicha ? (categoriaDicha?.id ?? "") : otra?.categoriaId || (sinModelos?.categoria?.id ?? "");
  const corregirDicha = dicha && catalogo && lineasParaCorregir(dicha) ? () => setHoja({ tipo: "corregir", parada: dicha.clave }) : undefined;
  const editarDicha = dicha && mDicha && !cambiando && !mDicha.anotada && categoriaDicha ? () => setHoja({ tipo: "editar", parada: dicha.clave }) : undefined;
  // «Prenda nueva», de esa fila o de algo más.
  const claveNueva = dicha?.clave ?? SIN_FILA;
  const borrador = creando ? borradores.get(claveNueva) : undefined;
  const lineaNueva = dicha && !cambiando ? lineaDeLaPrenda(dicha.grupo, { descripcion: mDicha?.nombre ?? null }) : null;
  const destinoNueva = lineaNueva && destinoDe(detalle, lineaNueva, "nueva", null, proveedores.length, sinAviso);
  const cual = tituloDicho(cabecera.fecha, hoyLima(), diaLargo);
  const paraEtiquetar = prendasParaEtiquetar(detalle.recibidos, yaEntro, (nombre) => catalogo?.categorias.find((c) => c.nombre === nombre) ?? null);
  const buenas = buenasDeRecibidos(detalle.recibidos);
  const bajar = despuesDeRecibirEnvio({ lotes: [], buenas, unidades: 0, unidadesBuenas: buenas.reduce((a, b) => a + b.cantidad, 0), veExistencias }).find((a) => a.clave === "bajar");
  const icono = (Icono: typeof Tag) => <Icono aria-hidden className="h-4 w-4" />;
  const accionesDelEnvio: ItemMenu[] = [
    ...(papeles.length > 0 ? [{ clave: "papeles", etiqueta: "Papeles de la compra", guia: "recepcion.papeles", icono: icono(FileText), onSelect: () => setAbierto("papeles") }] : []),
    ...cabecera.acciones.filter((a) => !a.peligro),
    { clave: "nota", etiqueta: "Anotar algo del envío", icono: icono(MessageSquarePlus), onSelect: () => setAbierto("nota") },
    ...(paraEtiquetar.length > 0 ? [{ clave: "etiquetas", etiqueta: "Elegir etiquetas", icono: icono(Tag), onSelect: () => setAbierto("etiquetas") }] : []),
    ...(bajar ? [{ clave: "bajar", etiqueta: "Bajar al piso", icono: icono(ArrowDownToLine), onSelect: () => antesDeRehacerLaPantalla(() => router.push(bajar.href)) }] : []),
    { clave: "historial", etiqueta: "Historial", icono: icono(History), onSelect: () => setAbierto("historial") },
    { clave: "como", etiqueta: "Cómo se cuenta", icono: icono(CircleHelp), onSelect: () => setAbierto("como") },
    ...cabecera.acciones.filter((a) => a.peligro),
  ];
  return (
    <div className="rc-conteo">
      <CabeceraDeLaMesa
        fecha={cabecera.fecha}
        datos={cabecera.datos}
        enStock={cifras.enStock - danadasAparte}
        total={cifras.enStock - danadasAparte + enTotal.faltan}
        falta={enTotal.faltan}
        sinGuardar={sinGuardar}
        onReintentar={onReintentar}
        onFalta={primera ? () => (primera.parada ? elegirEnLaLista(primera.parada) : buscarOtra(primera.categoria.clave)) : undefined}
        cara={cara}
        onCara={(c) => {
          setCara(c);
          alInicioDeLaCara();
        }}
        quien={<QuienRecibe control={responsable} />}
        acciones={<MenuAcciones etiqueta="Más acciones de este envío" guia="recepcion.cancelar" redondo items={accionesDelEnvio} />}
        cierre={botonCerrar}
      />
      {reabierto && (
        <Aviso tono="info" titulo="Reabriste el envío">
          Cuenta solo lo nuevo y vuelve a cerrarlo. Lo que ya entró está en «En el stock», y desde ahí se corrige.
        </Aviso>
      )}
      {/* Lo primero al entrar: sin un responsable la base rechaza todo guardado (ElegirQuienCuenta). */}
      {faltaQuien && <ElegirQuienCuenta responsable={responsable} sede={detalle.sede?.nombre ?? "esta sede"} />}
      {/* Nadie marcó entrada hoy (o no se pudo leer el turno): nada se guarda hasta resolverlo. El combo lo explica con sus pasos y va aquí, a lo ancho:
          en el pie de la lista ocupaba media columna y dejaba una sola fila de modelos a la vista. Ahí queda dicho en una insignia. */}
      {sinTurno(responsable.estado) && (
        <div data-guia="recepcion.sin-turno">
          <ComboResponsable control={responsable} />
        </div>
      )}

      <div ref={mesa} className="rc-mesa rm-mesa" data-cara={cara} inert={llevando || releyendo}>
        <ListaDeLaMesa
          categorias={todas}
          lista={repartirLaLista(categoriasDelConteo)}
          enStock={enElStockQueSeVe(yaEntro, filtro, orden, todas)}
          modelos={paradasDelEnvio.filter((p) => p.modelo).length}
          enFoco={mirada || algoMas ? null : claveEnFoco}
          viendo={mirada ? viendo : null}
          recien={recien}
          fotos={fotos}
          tomadas={vistasTomadas}
          marcaDe={(p) => p.grupo.principal.marca?.nombre ?? null}
          laCuenta={(p) => quienLaCuenta(lineasDeLaParada(p), responsable.elegidoId)}
          tieneNota={(p) => notasDe(p).length > 0}
          porCorregir={(p) => !!tablas[p.clave]?.porRevisar}
          filtro={filtro}
          orden={orden}
          opciones={opcionesDeLaLista(cifras, filtro, {
            sinAviso,
            proveedores: opciones.hayQueFiltrarProveedor ? opciones.proveedores : [],
            marcas: opciones.hayQueFiltrarMarca ? opciones.marcas : [],
          })}
          onVerSolo={(f, o) => {
            setOrden(o);
            cambiarFiltro(f);
          }}
          onElegir={(p) => elegirEnLaLista(p)}
          onElegirPrimero={() => {
            if (paradas[0]) elegirEnLaLista(paradas[0], true);
          }}
          onPoner={ponerDeUnToque}
          onNota={(p) => setNotaDe(p.clave)}
          veExistencias={veExistencias}
          onQuitar={(p) => (!p.modelo ? quitarSueltas(p) : p.modelo.contadas > 0 ? setHoja({ tipo: "quitar", parada: p.clave }) : quitarModeloDe(p))}
          onQuitarCategoria={(c) => (c.contadas > 0 ? setHoja({ tipo: "quitar-categoria", categoria: c.clave }) : quitarCategoria(c))}
          onOtra={buscarOtra}
          buscando={!mirada && algoMas}
          onNoLlego={(c) => c.grupos.forEach((g) => aplicar(repartirTotal(g, 0)))}
          onVer={verLoQueEntro}
          onCorregir={abrirCorregir}
          onEtiquetas={(y) => setHoja({ tipo: "etiquetas", prenda: y.prenda })}
          cierre={botonCerrar}
          cerrarEsLoQueToca={cerrarEsLoQueToca}
        />

        <section className="rc-panel rc-placa" aria-label="Cuántas llegaron">
          {sinLeer && (
            <Aviso
              tono="error"
              chico
              titulo="Se corrigió, pero la pantalla no se actualizó"
              accion={
                <button type="button" className="btn-cayla btn-enlace" onClick={releerTrasCorregir}>
                  Actualizar
                </button>
              }
              className="mx-4 mt-4 flex-none"
            />
          )}
          {!!salioDelStock && corregido?.parada !== parada?.clave && parada?.modelo?.productoId === salioDelStock.productoId && !!sepDeLaParada?.cantidad && (
            <Aviso tono="atencion" chico titulo={sinVolverAlStock(sepDeLaParada.cantidad)} className="mx-4 mt-4 flex-none" />
          )}
          {mirada ? (
            <EnElStock
              key={claveEnElStock(mirada)}
              y={mirada}
              foto={mirada.productoId ? (fotos.get(mirada.productoId) ?? null) : null}
              categoria={catalogo?.categorias.find((c) => c.nombre === mirada.categoria) ?? null}
              coloresCatalogo={catalogo?.colores ?? []}
              notas={mirada.parada ? <ObservacionesAnotadas observaciones={notasDe(mirada.parada)} /> : null}
              onNota={mirada.parada ? () => setNotaDe(mirada.parada!.clave) : undefined}
              veExistencias={veExistencias}
              onCorregir={abrirCorregir}
              onEtiquetas={mirada.etiquetas ? () => setHoja({ tipo: "etiquetas", prenda: mirada.prenda }) : undefined}
            />
          ) : borrador ? (
            <PrendaNueva
              key={claveNueva}
              despachoId={detalle.id}
              claveFoto={claveNueva}
              inicial={borrador}
              onBorrador={(n) => void borradores.set(claveNueva, n)}
              fija={dicha && !cambiando && (!dicha.modelo || dicha.modelo.anotada) ? { marca: marcaDeLinea(dicha.grupo.principal).nombre, onCorregir: catalogo && lineasParaCorregir(dicha) ? () => setHoja({ tipo: "corregir", parada: dicha.clave }) : undefined } : null}
              compra={
                destinoNueva?.despachoItemId
                  ? {
                      despachoItemId: destinoNueva.despachoItemId,
                      categoriaId: destinoNueva.categoriaId,
                      marcaId: destinoNueva.marcaId,
                      costo: destinoNueva.costoUnitario,
                      precio: destinoNueva.precioSugerido,
                      rasgos: destinoNueva.rasgosDeCompra ?? [],
                      afuera: destinoNueva.precioVistoAfuera ?? null,
                    }
                  : null
              }
              proveedorDeLaFila={destinoNueva ? destinoNueva.proveedorId : undefined}
              categorias={catalogo?.categorias ?? []}
              colores={catalogo?.colores ?? []}
              uso={catalogo?.uso ?? SIN_USO}
              vocabulario={catalogo?.vocabulario ?? null}
              marcas={catalogo?.marcas ?? []}
              marcasDelEnvio={marcasDelEnvio}
              vinculos={catalogo?.vinculos ?? []}
              proveedores={proveedores}
              directorio={proveedoresDirectorio}
              sinAviso={sinAviso}
              veCosto={!(sinAviso && !lineaNueva?.linea && !veDinero)}
              responsable={responsable}
              fotos={fotosDelConteo}
              onFotoCelular={(nombre) => setFotoQr({ clave: claveNueva, nombre, prefijo: catalogo?.categorias.find((c) => c.id === borradores.get(claveNueva)?.categoriaId)?.prefijo ?? null })}
              anteriorDe={creadas.anteriorDe}
              ultima={creadas.ultima()}
              onRecordar={creadas.recordar}
              onColorNuevo={onColorNuevo}
              onOfrecido={onOfrecido}
              onMarcaNueva={(r) => onMarcaNueva?.(r)}
              onProveedorNuevo={(x) => onProveedorNuevo?.(x)}
              onElegir={async (x) => {
                const fallo = await esEsta(dicha?.clave ?? null, x, { categoriaId: x.categoria?.id ?? borrador.categoriaId, marcaId: x.marca?.id ?? null });
                // Ya existía: lo que se llevaba escrito de la nueva sobra.
                if (!fallo) borradores.delete(claveNueva);
                return fallo;
              }}
              onCreada={(x, de) => creadaEn(dicha?.clave ?? null, x, de)}
              onVolver={() => {
                setOtra(dicha ? (cambiando ? { cara: "buscar", parada: dicha.clave, categoriaId: categoriaDicha?.id ?? "" } : null) : { cara: "buscar", parada: null, categoriaId: borradores.get(claveNueva)?.categoriaId ?? "" });
                alInicioDeLaCara();
              }}
            />
          ) : todoEntro ? (
            <TodoEnElStock cifras={cifrasDeLaCaja(yaEntro)} onOtra={() => buscarOtra(null)} onVacia={cerrarLaCaja} />
          ) : enLaMesa && grupo && parada?.modelo?.productoId ? (
            <PrendaEnLaMano
              key={parada.clave}
              productoId={parada.modelo.productoId}
              nombre={parada.modelo.nombre}
              marca={parada.grupo.principal.marca?.nombre ?? null}
              nueva={tipoDeParada(parada) === "nuevo" || creadas.creadaAqui(parada.modelo.productoId)}
              foto={fotoDeLaParada}
              categoria={parada.grupo.principal.categoria ?? null}
              coloresCatalogo={catalogo?.colores ?? []}
              prenda={prendaDeLaParada}
              onLeer={async () => !!(await leerPrenda(parada.grupo, parada.modelo!.productoId!, parada.modelo!.nombre))}
              borrador={tablaDeLaParada}
              contadas={parada.modelo.contadas - parada.modelo.enStock}
              dijeron={parada.modelo.esperadas == null ? null : Math.max(0, parada.modelo.esperadas - parada.modelo.enStock)}
              enStock={parada.modelo.enStock}
              soloMover={moverSinCambiar(parada.modelo.productoId)}
              aviso={
                corregido?.parada === parada.clave ? (
                  <Aviso tono="atencion" chico titulo={AVISO_ETIQUETAS}>
                    {corregido.frase}
                  </Aviso>
                ) : tablaDeLaParada?.porRevisar ? (
                  <Aviso tono="atencion" chico titulo="Revisa las tallas antes de llevarlas" />
                ) : undefined
              }
              abrirTallas={escribirEn?.clave === parada.clave ? escribirEn.vez : 0}
              llenar={llenarTodas}
              estado={dichoDeGuardar(estadoDelGrupo(lineasDeEsto, guardados), lineasDeLaParada(parada))}
              error={grupo.lineas.map((l) => errores[l.clave]).find(Boolean) ?? errorHoja}
              onReintentar={() => {
                setErrorHoja(null);
                onReintentar();
              }}
              onNota={() => setNotaDe(parada.clave)}
              notas={<ObservacionesAnotadas observaciones={deLasLineas(observaciones, lineasDeEsto.map((l) => l.linea?.id ?? null))} />}
              menu={
                <MenuDeLaPrenda
                  modelo={parada.modelo}
                  onNota={() => setNotaDe(parada.clave)}
                  onPoner={(n) => ponerDeUnToque(parada, n)}
                  onLlenar={() => setLlenarTodas((n) => n + 1)}
                  onDistinto={distintoDeLaParada ? () => distintoDeLaParada.onAbierta(true) : undefined}
                  onDespues={() => dejarParaDespues(parada)}
                  onFotos={
                    prendaDeLaParada && tablaDeLaParada
                      ? () => setHoja({ tipo: "prenda", grupo: grupo.clave, prenda: prendaDeLaParada, parada: parada.clave, enTabla: marcasDeLaTabla(tablaDeLaParada) })
                      : undefined
                  }
                  onCorregir={catalogo && lineasParaCorregir(parada) ? () => setHoja({ tipo: "corregir", parada: parada.clave }) : undefined}
                />
              }
              onQuitar={modeloSeQuita(parada.modelo) ? () => (parada.modelo!.contadas > 0 ? setHoja({ tipo: "quitar", parada: parada.clave }) : quitarModeloDe(parada)) : undefined}
              onOtraPrenda={() => cambiarDePrenda(parada)}
              onLoQueAnoto={lineasDeCompra(parada).length > 0 ? () => setVerCompra(parada.clave) : undefined}
              onCambiar={(t) => prendaDeLaParada && contarEnTablero(parada.clave, prendaDeLaParada, t)}
              onDejarSuma={(n) => escribirEnParada(parada, n + parada.modelo!.enStock)}
              listas={{
                categoriaId: parada.grupo.principal.categoria?.id ?? null,
                uso: catalogo?.uso,
                tallasDeLaCategoria: tallasDeLaCategoria(parada.grupo),
                tallas: catalogo?.vocabulario?.tallas.map((t) => ({ id: t.id, valor: t.texto })) ?? tallasDeLaCategoria(parada.grupo),
                onMarcas: (m) => aplicarMarcas(parada, m),
                onCasilla: async (c) => {
                  if (!prendaDeLaParada) return null;
                  const r = await sumarCombinaciones(parada, prendaDeLaParada, [c]);
                  if (r.error === null) onPrendaVista(r.prenda);
                  return r.error;
                },
                onColorNuevo,
                onOfrecido,
              }}
              salen={{ unidades: paraLlevar?.unidades ?? 0, danadas: (paraLlevar?.variantes ?? []).reduce((a, v) => a + v.danadas, 0), variantes: paraLlevar?.variantes ?? [] }}
              despachoId={detalle.id}
              linea={paraLlevar?.linea ?? lineaDeLaPrenda(grupo, { productoId: parada.modelo.productoId }) ?? grupo.principal}
              sede={detalle.sede?.nombre ?? "esta sede"}
              sedeId={detalle.sede?.id ?? null}
              soloSede={soloSede}
              creadaAqui={creadas.creadaAqui(parada.modelo.productoId)}
              responsable={responsable}
              esperandoGuardar={esperandoGuardar}
              noSeGuardo={sinGuardar > 0}
              precios={preciosDeVenta}
              costoEscrito={costoEscritoDe(parada)}
              onCosto={(texto) => setCostosEscritos((c) => ({ ...c, [parada.modelo!.productoId!]: texto }))}
              etiquetas={etiquetasAlLlevar}
              onEtiquetas={setEtiquetasAlLlevar}
              distinto={distintoDeLaParada}
              onConteoCambiado={() => void onSalida()}
              onSinRespuesta={(tanda) => setEnDuda((d) => ({ ...d, [parada.clave]: tanda }))}
              onLlevando={setLlevando}
              intentos={{ mapa: intentosDeLlevar, de: parada.clave }}
              onYaHabiaEntrado={() => {
                // Lo escrito en el tablero lleva adentro lo que ya entró: se suelta, y la mesa espera a leer lo que de verdad falta.
                setTablas((t) => {
                  const copia = { ...t };
                  delete copia[parada.clave];
                  return copia;
                });
                setEnDuda((d) => ({ ...d, [parada.clave]: [] }));
                void leerSalidasDelEnvio(detalle.id).then(setSalidas);
                setReleyendo(true);
                void onSalida().finally(() => setReleyendo(false));
              }}
              onParcial={(entraron, quedan) => {
                if (paraLlevar && parada.modelo?.productoId && !entraron.repetido) onLlevado(paraLlevar.linea.clave, parada.modelo.productoId, entraron.unidades, entraron.tandas ?? 1);
                // Lo que entró ya vive en el stock; lo demás sigue en el tablero con lo escrito, porque la base suelta el reparto de lo que queda.
                if (tablaDeLaParada) setTablas((t) => ({ ...t, [parada.clave]: { ...tablaDeLaParada, conteo: conteoDeVariantes(paraLlevar?.variantes.filter((v) => quedan.some((q) => q.varianteId === v.varianteId)) ?? []), sinGuardar: true } }));
                setEnDuda((d) => ({ ...d, [parada.clave]: [] }));
                void leerSalidasDelEnvio(detalle.id).then(setSalidas);
                void onSalida();
              }}
              onHecho={(res) => {
                const { modelo } = parada;
                const productoId = modelo?.productoId;
                if (!productoId || !paraLlevar) return;
                // Antes que nada: la línea deja de mostrar como «por llevar» lo que acaba de entrar.
                if (!res.repetido) onLlevado(paraLlevar.linea.clave, productoId, res.unidades, res.tandas ?? 1);
                // Salió: lo escrito ya vive en el stock. Si llega otra tanda, el costo que propone es el que guardó el envío.
                setCostosEscritos((c) => {
                  const copia = { ...c };
                  delete copia[productoId];
                  return copia;
                });
                const faltaParte = paraLlevar.unidades !== modelo.contadas - modelo.enStock;
                // «Distinto por color o talla» se suelta recién cuando la prenda entró entera. Con una parte adentro, lo que falta conserva el costo y
                // el precio de cada color: soltándolo, la caja salía con el costo de la ÚLTIMA tanda ya puesto y el Blanco de S/ 20 entraba a los
                // S/ 25 del Negro sin que nadie lo escribiera (reproducido en local el 2026-12-30). Un color nuevo pide el suyo.
                if (!faltaParte) distintoDeLaParada?.onPoner(null);
                llevada(parada.clave, modelo.nombre, productoId, paraLlevar.variantes, res, etiquetasAlLlevar);
                if (faltaParte) return;
                // Lo que falta contar, lo que ya se puede llevar o, si no, lo primero de «Por terminar» (sin tallas, sin nombre): nunca la que acaba de salir.
                const sigue = faltaContar ?? paradasDelEnvio.find((p) => p.clave !== parada.clave && porLlevarAlStock(p)) ?? enTotal.porTerminar.find((f) => f.parada && f.parada.clave !== parada.clave)?.parada;
                if (sigue) setFoco(sigue.clave);
                else setUltimaLlevada(parada.clave);
              }}
            />
          ) : (
            <CualEs
              key={dicha ? `${dicha.clave}${cambiando ? "-otra" : ""}` : `${SIN_FILA}${otra?.categoriaId ?? ""}`}
              titulo={preguntaDeCualEs({
                cuantas: !dicha ? 0 : cambiando && mDicha ? mDicha.contadas - mDicha.enStock : mDicha ? mDicha.contadas || (mDicha.esperadas ?? 0) : sinIdentificarDelGrupo(dicha.grupo),
                categoria: dicha ? categoriaDicha : (todas.find((c) => c.categoria?.id === categoriaInicial)?.categoria ?? null),
                hayAlgo: paradasDelEnvio.length > 0,
              })}
              fila={
                dicha && {
                  campo: mDicha ? idCampoParada(dicha) : idCampoIdentificar(dicha.grupo.clave),
                  categoria: categoriaDicha,
                  // Si no era esa prenda, tampoco tiene que ser de esa categoría.
                  libre: cambiando,
                  aviso: cambiando && corregido?.parada === dicha.clave && (
                    <Aviso tono="atencion" chico titulo={AVISO_ETIQUETAS}>
                      {corregido.frase}
                    </Aviso>
                  ),
                  datos: [
                    ...(mDicha && !mDicha.porDefecto ? [mDicha.nombre] : []),
                    ...(dicha.grupo.principal.marca ? [dicha.grupo.principal.marca.nombre] : []),
                    ...(mDicha?.esperadas != null && !cambiando ? [mDicha.contadas > 0 && mDicha.contadas !== mDicha.esperadas ? `Avisaron ${conMiles(mDicha.esperadas)}, llegaron ${conMiles(mDicha.contadas)}` : `Avisaron ${conMiles(mDicha.esperadas)}`] : []),
                  ],
                  foto: cambiando ? null : (vistaDeLaFoto(tomadas.get(dicha.clave)) ?? null),
                  notas: <ObservacionesAnotadas observaciones={notasDe(dicha)} />,
                  estado: dichoDeGuardar(estadoDelGrupo(lineasDeLaParada(dicha), guardados), lineasDeLaParada(dicha)),
                  onNota: () => setNotaDe(dicha.clave),
                  onQuitar: cambiando ? undefined : mDicha ? (modeloSeQuita(mDicha) ? () => (mDicha.contadas > 0 ? setHoja({ tipo: "quitar", parada: dicha.clave }) : quitarModeloDe(dicha)) : undefined) : () => quitarSueltas(dicha),
                  menu: mDicha && !cambiando && (
                    <MenuPorDecir
                      nombre={mDicha.nombre}
                      contadas={mDicha.contadas}
                      esperadas={mDicha.esperadas}
                      enStock={mDicha.enStock}
                      onNota={() => setNotaDe(dicha.clave)}
                      onPoner={(n) => ponerDeUnToque(dicha, n)}
                      onCantidad={() => setHoja({ tipo: "sin-cual", parada: dicha.clave, categoriaId: categoriaDicha?.id ?? "" })}
                      onEditar={editarDicha}
                      onCorregir={corregirDicha}
                      foto={
                        porCrear
                          ? {
                              puesta: tomadas.has(dicha.clave),
                              onTomar: (archivo) => void tomarFoto(dicha.clave, archivo, categoriaDicha?.prefijo ?? null),
                              onCelular: () => setFotoQr({ clave: dicha.clave, nombre: mDicha.nombre, prefijo: categoriaDicha?.prefijo ?? null }),
                              onQuitar: () => quitarFotoTomada(dicha.clave),
                              sinFondo: puedeIA && tomadas.has(dicha.clave) ? { activo: tomadas.get(dicha.clave)?.sinFondo ?? false, onCambiar: (si) => cambiarSinFondo(dicha.clave, si, categoriaDicha?.prefijo ?? null) } : undefined,
                            }
                          : null
                      }
                    />
                  ),
                  onCambiarCategoria: editarDicha ?? corregirDicha,
                }
              }
              categoriaInicial={categoriaInicial}
              categorias={catalogo?.categorias ?? []}
              uso={catalogo?.uso?.categorias ?? {}}
              marcas={dicha ? (dicha.grupo.principal.marca ? [dicha.grupo.principal.marca.id] : []) : marcasDelEnvio}
              proveedorIds={dicha ? (dicha.grupo.principal.proveedor ? [dicha.grupo.principal.proveedor.id] : []) : proveedores.map((x) => x.id)}
              referencia={costoDicho || precioDicho ? { costo: costoDicho && costoDicho.desde === costoDicho.hasta ? costoDicho.desde : null, precio: precioDicho } : null}
              enLaLista={enElEnvio}
              error={dicha ? (dicha.grupo.lineas.map((l) => errores[l.clave]).find(Boolean) ?? errorHoja) : (errores["extra:0"] ?? null)}
              onReintentar={
                dicha
                  ? () => {
                      setErrorHoja(null);
                      onReintentar();
                    }
                  : undefined
              }
              onElegir={(x) => esEsta(dicha?.clave ?? null, x, { categoriaId: x.categoria?.id ?? categoriaInicial, marcaId: x.marca?.id ?? null })}
              onNueva={(desde) => abrirNueva(dicha, desde)}
              salida={
                cambiando && dicha
                  ? { texto: "Dejarla como está", onClick: () => setOtra(null) }
                  : !dicha
                  ? { texto: "Contar sin decir cuál", onClick: () => setHoja({ tipo: "sin-cual", parada: null, categoriaId: categoriaInicial }) }
                  : (mDicha ? mDicha.contadas : sinIdentificarDelGrupo(dicha.grupo)) > 0
                    ? { texto: "Dejar para después", onClick: () => dejarParaDespues(dicha) }
                    : { texto: "Contar sin decir cuál", onClick: () => setHoja({ tipo: "sin-cual", parada: dicha.clave, categoriaId: categoriaDicha?.id ?? "" }) }
              }
            />
          )}
        </section>
      </div>

      {cerrando && <LaHojaQueCierra dibujar={cierre} cual={cual} antes={antesDeLaHoja} onIr={irALoDeAntes} fotoDe={(id) => fotos.get(id) ?? null} onClose={() => setCerrando(false)} />}
      {abierto === "nota" && (
        <HojaObservacion
          despachoId={detalle.id}
          lineaId={null}
          de={cual}
          anotadas={deLasLineas(observaciones, [null])}
          responsable={responsable}
          onAnotada={(o) => setObservaciones((ya) => [...ya, o])}
          onCerrar={() => setAbierto(null)}
        />
      )}
      {abierto === "etiquetas" && <ElegirEtiquetas envioId={detalle.id} de={cual} prendas={paraEtiquetar} fotos={fotos} onCerrar={() => setAbierto(null)} />}
      {abierto === "historial" && <HistorialDelEnvio de={cual} hechos={historialDelEnvio({ detalle, salidas, cierres: conteos?.cierres ?? [], observaciones })} onCerrar={() => setAbierto(null)} />}
      {abierto === "papeles" && <PapelesDeLaCompra papeles={papeles} alSubirFoto={alSubirFoto} onCerrar={() => setAbierto(null)} />}
      {abierto === "como" && (
        <ComoSeCuenta alCerrar={textoResumenDelCierre(resumenDelCierre(visibles))} faltaFotoDeFactura={faltaFotoDeFactura} comproQuienMira={!!detalle.comproQuienMira} onCerrar={() => setAbierto(null)} />
      )}

      {paradaAQuitar?.modelo && <QuitarModelo nombre={paradaAQuitar.modelo.nombre} contadas={paradaAQuitar.modelo.contadas} onQuitar={() => quitarModeloDe(paradaAQuitar)} onCerrar={() => setHoja(null)} />}
      {categoriaAQuitar && <QuitarModelo nombre={categoriaAQuitar.categoria?.nombre ?? "la categoría"} contadas={categoriaAQuitar.contadas} onQuitar={() => quitarCategoria(categoriaAQuitar)} onCerrar={() => setHoja(null)} />}

      {paradaAEditar?.modelo && paradaAEditar.grupo.principal.categoria && (
        <EditarModelo
          modelo={paradaAEditar.modelo}
          categoria={paradaAEditar.grupo.principal.categoria}
          marca={marcaDeLinea(paradaAEditar.grupo.principal)}
          enLista={todas.find((c) => c.paradas.some((p) => p.clave === paradaAEditar.clave)) ?? todas[0]}
          todas={todas}
          // Pasar a otra categoría o marca: solo lo que todavía no entró al stock (lo que entró ya tiene su línea en el almacén).
          catalogo={paradaAEditar.modelo.enStock === 0 ? catalogo : null}
          proveedorId={paradaAEditar.grupo.principal.proveedor?.id ?? null}
          proveedores={sinAviso ? proveedoresDirectorio : proveedores}
          puedeAgregarProveedor={sinAviso}
          responsable={responsable}
          onProveedorNuevo={onProveedorNuevo}
          onMarcaNueva={onMarcaNueva}
          onGuardar={(cambio) => guardarEdicion(paradaAEditar, cambio)}
          onCerrar={() => setHoja(null)}
        />
      )}

      {paradaACorregir?.modelo && lineasACorregir && paradaACorregir.grupo.principal.categoria && (
        <CorregirCategoriaModelo
          despachoId={detalle.id}
          lineaIds={lineasACorregir}
          nombre={paradaACorregir.modelo.nombre}
          categoria={paradaACorregir.grupo.principal.categoria}
          marca={marcaDeLinea(paradaACorregir.grupo.principal)}
          proveedorId={paradaACorregir.grupo.principal.proveedor?.id ?? null}
          proveedores={proveedores}
          catalogo={catalogo}
          responsable={responsable}
          esperandoGuardar={esperandoGuardar}
          onMarcaNueva={onMarcaNueva}
          onCorregido={({ categoriaId, marcaId }) => {
            // El modelo pasa a otro grupo («proveedor|categoría|marca»): se le sigue el rastro para no perderlo de la vista al releer.
            setFoco(claveTrasCorregir(paradaACorregir, categoriaId, marcaId));
            setHoja(null);
            onSalida();
          }}
          onCerrar={() => setHoja(null)}
        />
      )}

      {hoja?.tipo === "sin-cual" && (!hoja.parada || paradaSinCual) && (
        <SinDecirCual
          fija={paradaSinCual?.grupo.principal.categoria ?? null}
          inicial={hoja.categoriaId}
          minimo={paradaSinCual?.modelo?.enStock ?? 0}
          cuantas={paradaSinCual?.modelo ? paradaSinCual.modelo.contadas || (paradaSinCual.modelo.esperadas ?? 0) : 0}
          categorias={catalogo?.categorias ?? []}
          uso={catalogo?.uso?.categorias ?? {}}
          proveedores={sinAviso ? [] : proveedores}
          onGuardar={(x) => contarSinDecir(hoja.parada, x)}
          onCerrar={() => setHoja(null)}
        />
      )}

      {paradaDeLaNota && (
        <HojaObservacion
          despachoId={detalle.id}
          lineaId={lineasDeLaParada(paradaDeLaNota)[0]?.linea?.id ?? null}
          de={nombreDeParada(paradaDeLaNota)}
          anotadas={notasDe(paradaDeLaNota)}
          responsable={responsable}
          onAnotada={(o) => setObservaciones((ya) => [...ya, o])}
          onCerrar={() => setNotaDe(null)}
        />
      )}
      {verCompra && parada?.clave === verCompra && (
        <LoQueAnotoCompras nombre={nombreDeParada(parada)} foto={fotoDeLaParada} categoria={parada.grupo.principal.categoria ?? null} lineas={lineasDeCompra(parada)} onCerrar={() => setVerCompra(null)} />
      )}
      {hoja?.tipo === "salida-hecha" && (
        <SalidaHecha
          resultado={hoja.resultado}
          nombre={hoja.nombre}
          envioId={detalle.id}
          veExistencias={veExistencias}
          imprimirAlAbrir={hoja.imprimir === true}
          onCerrar={(yaAviso) => {
            setHoja(null);
            // La hoja ya avisó lo de las etiquetas («Imprimir de nuevo»): un segundo aviso encima sobra.
            if (!yaAviso) avisarTanda(hoja.resultado.salidaId);
          }}
          onReabrir={() => setHoja({ tipo: "salida-hecha", resultado: hoja.resultado, nombre: hoja.nombre })}
        />
      )}
      {hoja?.tipo === "llevar-corregido" && parada?.modelo && hoja.parada === parada.clave && paraLlevar && sepDeLaParada && (
        <LlevarAlStock
          key={parada.clave}
          despachoId={detalle.id}
          unidades={paraLlevar.unidades}
          nombre={parada.modelo.nombre}
          sede={detalle.sede?.nombre ?? "esta sede"}
          sedeId={detalle.sede?.id ?? null}
          linea={paraLlevar.linea}
          productoId={sepDeLaParada.productoId}
          variantes={paraLlevar.variantes}
          colores={catalogo?.colores ?? []}
          creadaAqui={creadas.creadaAqui(sepDeLaParada.productoId)}
          soloSede={soloSede}
          responsable={responsable}
          esperandoGuardar={esperandoGuardar}
          noSeGuardo={sinGuardar > 0}
          foto={fotoDeLaParada}
          costoAntes={hoja.costosAntes.get(paraLlevar.linea.clave)}
          onCerrar={() => setHoja(null)}
          onConteoCambiado={onSalida}
          onHecho={(r, imprimir) => {
            if (!r.repetido) onLlevado(paraLlevar.linea.clave, sepDeLaParada.productoId, r.unidades, r.tandas ?? 1);
            llevada(parada.clave, parada.modelo!.nombre, sepDeLaParada.productoId, paraLlevar.variantes, r, imprimir);
          }}
        />
      )}
      {hoja?.tipo === "etiquetas" && (
        <ElegirEtiquetas
          envioId={detalle.id}
          de={hoja.prenda}
          prendas={paraEtiquetar.filter((p) => p.nombre === hoja.prenda)}
          fotos={fotos}
          onCerrar={() => setHoja(null)}
        />
      )}
      {hoja?.tipo === "corregir-salida" && (
        <CorregirSalida
          salida={hoja.salida}
          colores={catalogo?.colores ?? []}
          responsable={responsable}
          onCerrar={() => setHoja(null)}
          onHecho={(que) => corregida(hoja.salida, hoja.antes, que)}
          onYaCorregida={() => soltarTanda(hoja.salida)}
        />
      )}

      {fotoQr && (
        <FotoPorQr
          despachoId={detalle.id}
          paradaClave={fotoQr.clave}
          nombre={fotoQr.nombre}
          firma={() => responsable.firma()}
          onLlego={(archivoId) => void recibirDelCelular(fotoQr.clave, archivoId, fotoQr.prefijo)}
          onCerrar={() => setFotoQr(null)}
        />
      )}

      {hoja?.tipo === "prenda" && grupoDeHoja?.principal.categoria && lineaDeHoja && (
        <HojaPrendaBajoDemanda
          destino={{ ...destinoDe(detalle, lineaDeHoja, "agregar", hoja.prenda, proveedores.length, sinAviso), enTabla: hoja.enTabla }}
          categoria={categoriaDeHoja}
          colores={catalogo?.colores ?? []}
          vocabulario={catalogo?.vocabulario ?? null}
          responsable={responsable}
          onCostoEscrito={(productoId, costoTexto) => onCostoDePrenda?.(lineaDeHoja.clave, productoId, costoTexto)}
          veCosto={!(sinAviso && !lineaDeHoja.linea && !veDinero)}
          onListo={(prenda, marcas) => volverATabla(hoja.parada, grupoDeHoja, hoja.prenda, prenda, hoja.enTabla, marcas)}
          // Aquí la prenda ya se sabe: la hoja no pregunta si existe otra.
          onUsarExistente={async () => false}
          onCerrar={() => setHoja(null)}
        />
      )}
    </div>
  );
}

/** Cómo va el guardado de lo que se cuenta: guardando si alguna de sus líneas guarda, con error si alguna falló, guardado si todas lo están. */
function estadoDelGrupo(lineas: readonly LineaParaContar[], guardados: Readonly<Record<string, EstadoGuardado>>): EstadoGuardado | null {
  const e = lineas.map((l) => guardados[l.clave]);
  if (e.includes("guardando")) return "guardando";
  if (e.includes("error")) return "error";
  return e.includes("guardado") ? "guardado" : null;
}

/** «Guardando…», «Guardado» o «Contó Lucía»: con el primer nombre, que es como se llaman en la tienda. */
function dichoDeGuardar(guardado: EstadoGuardado | null, lineas: readonly LineaParaContar[]): string | null {
  if (guardado === "guardando") return "Guardando…"; // unificar-fijo: el estado de lo que se guarda solo, no un botón (como la planilla de Contar)
  if (guardado === "guardado") return "Guardado";
  const conto = lineas
    .flatMap((l) => (l.conteo?.contadoPor?.nombre ? [l.conteo] : []))
    .sort((a, b) => (b.contadoEn ?? "").localeCompare(a.contadoEn ?? ""))[0]?.contadoPor?.nombre;
  return conto ? `Contó ${primerNombre(conto)}` : null;
}

/** A dónde va la hoja de la prenda («Es nueva» / «+ talla o color») desde una línea del conteo. */
function destinoDe(detalle: DetalleEnvio, l: LineaParaContar, modo: "nueva" | "agregar", prenda: PrendaRecepcion | null, nProveedores: number, sinAviso = false): DestinoHoja {
  return {
    modo,
    despachoId: detalle.id,
    despachoItemId: l.linea?.id ?? null,
    categoriaId: l.categoria?.id ?? "",
    marcaId: l.marca?.id ?? null,
    marcaNombre: marcaDeLinea(l).nombre,
    descripcionOrden: l.linea?.descripcion ?? null,
    precioSugerido: l.linea?.precioVentaSugerido ?? null,
    rasgosDeCompra: l.linea?.rasgos ?? [],
    precioVistoAfuera: l.linea?.precioVistoAfuera ?? null,
    costoUnitario: l.conteo?.costoUnitario ?? l.linea?.costoUnitario ?? null,
    prenda,
    // Lo de fuera de la guía lleva el proveedor de su línea: con dos o más en el envío, o sin aviso, donde cada línea es de su proveedor (Felipe 2026-11-07).
    proveedorId: proveedorDeLaHoja(l, nProveedores, sinAviso),
  };
}
