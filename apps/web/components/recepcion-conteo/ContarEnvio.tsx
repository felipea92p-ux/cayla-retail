"use client";

import { usePrendasCreadas } from "@/components/recepcion-envio/usePrendasCreadas";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type Dispatch, type SetStateAction } from "react";
import { PackageOpen } from "lucide-react";
import { ComboResponsable } from "@/components/ComboResponsable";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Ayuda } from "@/components/Ayuda";
import { Boton } from "@/components/ui/campos";
import { Vacio } from "@/components/ui/Vacio";
import { useGuiaCampos, type GuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import type { DestinoHoja } from "@/components/recepcion-envio/HojaPrenda";
import { usePrecargarEnReposo } from "@/components/HojaBajoDemanda";
import { CerrarEnvioBajoDemanda, HojaPrendaBajoDemanda } from "./hojas-bajo-demanda";
import { CorregirSalida, LlevarAlStock, SalidaHecha } from "./LlevarAlStock";
import { leerSalidasDelEnvio } from "@/lib/recepcion-conteo-acciones";
import { loQueSale, ultimaSalidaDe, urlEtiquetasDeLaTanda, type LineaDeSalida, type ResultadoDeSalida, type SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import { avisoDeLaTanda, destinoDeLaCorreccion, escritoAlVolver, fraseDeLaTabla, paradaQueRecibio, seGuardaAlVolver, sinVolverAlStock, soloSeMueve, tablaQueVuelve, type FotoDeParada, type QueQuedoMal } from "@/lib/recepcion-correccion-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { buscarPrendasParaRecibir } from "@/lib/recepcion-envio-acciones";
import { leerFotosPrincipales } from "@/lib/fotos-principales";
import { leerObservacionesDelEnvio } from "@/lib/recepcion-conteo-acciones";
import { deLasLineas, type ObservacionDeEnvio } from "@/lib/observaciones-envio-reglas";
import { sumasDe, type CatalogoParaRecibir, type DetalleEnvio, type PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import {
  cambiarNuevasSinDescribir,
  describirNuevas,
  detallarPrenda,
  lineasALaVista,
  nuevasSinDescribir,
  ponerTallas,
  prendaCreadaDeNueva,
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
  camposDelConteoPorModelo,
  cantidadDeModelo,
  categoriasDelEnvio,
  categoriasDelFiltro,
  categoriasEnOrden,
  cifrasDelResumen,
  nombreDeParada,
  tipoDeParada,
  claveDeCategoria,
  claveDeNombre,
  sePuedeQuitarCategoria,
  claveDeParada,
  conMiles,
  esToqueRepetido,
  focoTrasElFiltro,
  grupoDeLaClave,
  hayFiltro,
  idCampoParada,
  faltaAparteDeContar,
  primeroPorContar,
  lineasDeLaParada,
  costoDeLaParada,
  destinoDelEnter,
  opcionesDelFiltro,
  paradaContada,
  paradaEnFoco,
  paradasDelGrupo,
  siguientePendiente,
  siguienteFaltanTallas,
  faltanTallas,
  repartirModeloCon,
  repartirOtroCambio,
  SIN_FILTRO,
  type CategoriaDelEnvio,
  type FiltroDelConteo,
  type OrdenDelConteo,
  type ParadaDelConteo,
  modelosDelGrupo,
  categoriasConLoQueYaEntro,
  yaEnStockDelEnvio,
  lineasParaCorregir,
  claveTrasCorregir,
} from "@/lib/recepcion-modelos-reglas";
import { abreAlElegir } from "@/lib/recepcion-dial-reglas";
import { borradorDeTallas, botonPrincipal, estadoDeLaTarjeta, marcasDeLaTabla, mismasVariantes, modoDeTallas, modosAlCambiar, tablaConLoMarcado, tablaParaElNumero, tallasListas, tocaRepartir, type BorradorTallas, type MarcasDeLaTabla, type ModoDeTallas } from "@/lib/recepcion-tallas-reglas";
import { EditarModelo, type CambioDelModelo } from "./EditarModelo";
import { CorregirCategoriaModelo } from "./CorregirCategoriaModelo";
import { QuitarModelo } from "./QuitarModelo";
import { YaExisteLaPrenda } from "./YaExisteLaPrenda";
import { NuevoModelo, type ModeloPedido } from "./NuevoModelo";
import type { ProveedorDeLaLista } from "./ProveedorNuevoRecepcion";
import type { MarcaRegistrada } from "./MarcaNuevaRecepcion";
import { ElegirQuienCuenta } from "./ElegirQuienCuenta";
import { ListaDelEnvio } from "./CategoriasAcordeon";
import { AnotarObservacion, ObservacionesAnotadas } from "./ObservacionesDeLinea";
import { PapelesDeLaCompra } from "./PapelesDeLaCompra";
import { HojaTallas } from "./HojaTallas";
import { PlacaDelModelo } from "./PlacaDelModelo";
import { FotoPorQr } from "./FotoPorQr";
import { estadoDeLaFoto, fotoParaCrear, vistaDeLaFoto } from "@/lib/recepcion-foto-reglas";
import type { FotosDelConteo } from "./useFotosDelConteo";
import { navegacionDelPaso, pasosDelModelo, type ClavePaso } from "@/lib/recepcion-pasos-reglas";
import { PrendasDeLaPlaca } from "./PrendasDeLaPlaca";
import type { Borrador, EstadoGuardado } from "./RecibirContando";
import { AvanceDelEnvio } from "./AvanceDelEnvio";
import { BotonCerrarConteo } from "./BotonCerrarConteo";
import { HojaRepartir } from "./HojaRepartir";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { HojaDeLaLista, IslaDelEnvio } from "./ListaEnElCelular";
import { PieDeLaLista, sinTurno } from "./PieDeLaLista";
import { TallasDeLaPlaca } from "./TallasDeLaPlaca";
import { TarjetaDeTallas } from "./TarjetaDeTallas";

// Contar (ADR-0393; modelo por modelo desde el 2026-11-02, ADR-0604; en dos mitades desde el 2026-11-11, ADR-0645). A la izquierda, lo del envío: cómo va todo, el buscador con sus filtros
// en un botón, las categorías, cada una una sola vez y con sus modelos adentro, y abajo quién cuenta y el único «Revisar y cerrar». A la derecha, UNO a la vez: cuántas llegaron de ese modelo
// y, si se quiere, sus tallas y colores. Se fueron la columna «Resumen del envío» y las tarjetas Re stock / Producto nuevo: nadie las leía y lo que hacían vive en la lista. Cada cambio se
// guarda solo. La guía de foco enciende el próximo modelo sin contar.
//
// Por dentro la base sigue guardando una fila por línea de la compra: `lib/recepcion-modelos-reglas.ts` dice en qué línea cae cada modelo y `lib/recepcion-grupos-reglas.ts` reparte. Lo que no
// tiene modelo (un envío sin aviso, una compra que no anotó qué prendas eran) se cuenta como un total y después se identifica.

const ID_CAMPO_QUIEN = "rc-quien-cuenta";

/** Con mouse y teclado, un modelo sin contar llega con su número listo para escribir. Con el dedo no: abriría el teclado encima del contador antes de verlo. */
const conMouse = (): boolean => typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches;

type Hoja =
  // «Cambiar de prenda»: la hoja de tallas, donde se elige otra. Sin `prenda` abre en «¿Qué prenda es?» (al corregir una que era otra).
  | { tipo: "tallas"; grupo: string; original: PrendaSeparada; prenda: PrendaRecepcion | null; parada: string; vieneDeCorregir?: boolean }
  // `tabla`: la abrió la tabla de la placa para crear lo que la prenda no tiene, y vuelve a ella.
  // `enTabla`: lo que la tabla mostraba al abrirla; la hoja arranca con eso marcado y la tabla muestra después lo que quedó marcado.
  | { tipo: "prenda"; grupo: string; original: PrendaSeparada; modo: "nueva" | "agregar"; prenda: PrendaRecepcion | null; parada: string; tabla: boolean; pedidas?: DestinoHoja["pedidas"]; enTabla?: MarcasDeLaTabla }
  // «Crear ahora» de una nueva ya descrita: la hoja de la prenda, sin una prenda de partida (la descripción es el nombre que se ofrece).
  // `imprimir`: se llegó con «Llevar e imprimir»: la hoja manda las etiquetas apenas estén listas.
  | { tipo: "salida-hecha"; resultado: ResultadoDeSalida; nombre: string; imprimir?: boolean }
  // `antes`: cómo estaban las paradas de la prenda al abrir, para saber cuál recibe lo que vuelve y qué tenía repartido.
  | { tipo: "corregir-salida"; salida: SalidaDelEnvio; antes: FotoDeParada[] }
  // Vuelve de «Corregir» por el precio o el costo: directo a la confirmación, sin pasar por la tabla. `costosAntes`: lo que cada línea proponía antes de deshacer.
  | { tipo: "llevar-corregido"; parada: string; costosAntes: ReadonlyMap<ClaveLinea, number | null> }
  | { tipo: "crear"; grupo: string; nueva: { cantidad: number; descripcion: string; porDefecto: boolean; nota: string | null }; parada: string }
  // Antes de crear: lo contado como nuevo puede ser una prenda que ya existe.
  | { tipo: "existe"; grupo: string; nueva: { cantidad: number; descripcion: string; porDefecto: boolean; nota: string | null }; parada: string }
  // «Tallas y colores»: la tabla de un modelo, en su hoja (ADR-0645). `danadas`: se abrió desde «Llegó dañada». `correccion`: vuelve de «Corregir».
  | { tipo: "repartir"; parada: string; danadas?: boolean; correccion?: { que: QueQuedoMal; lineas: LineaDeSalida[] } }
  // «¿Qué llegó?» o, con su categoría, el «+»: otro modelo para contar aparte.
  | { tipo: "modelo"; categoria: string | null }
  | { tipo: "editar"; parada: string }
  // La categoría y la marca de un modelo «por crear» de la compra, mal anotadas (Felipe 2026-11-12).
  | { tipo: "corregir"; parada: string }
  | { tipo: "quitar"; parada: string }
  | { tipo: "quitar-categoria"; categoria: string }
  | null;

/** La mesa llena la ventana: dónde empieza depende de lo que tenga encima (la cabecera, un aviso). Lo mide, y lo vuelve a medir si cambia algo de eso. */
function useAltoDeLaMesa() {
  const mesa = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = mesa.current;
    if (!el) return;
    const medir = () => el.style.setProperty("--rc-mesa-arriba", `${el.getBoundingClientRect().top + window.scrollY}px`);
    medir();
    const obs = new ResizeObserver(medir);
    if (el.parentElement) obs.observe(el.parentElement);
    window.addEventListener("resize", medir);
    void document.fonts?.ready.then(medir);
    return () => {
      obs.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, []);
  return mesa;
}

export function ContarEnvio({
  detalle,
  lineas,
  conteos,
  sinAviso,
  proveedorPorConfirmar = false,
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
  onPrendaVista,
  proveedoresDirectorio = [],
  onProveedorNuevo,
  onMarcaNueva,
  onCostoDePrenda,
  costoAnotado,
  fotosDelConteo,
  onEscribir,
  sinGuardar = 0,
  onReintentar,
  onCancelarRecepcion,
  modos,
  onModos: setModos,
  tablas,
  onTablas: setTablas,
  onAgregar,
  onMover,
  onCerrar,
  lineaInicial = null,
  focoPrevio = null,
  onFoco,
}: {
  detalle: DetalleEnvio;
  lineas: readonly LineaParaContar[];
  conteos: ConteosDelEnvio | null;
  sinAviso: boolean;
  /** Llegó sin aviso y sin saber de quién (Felipe 2026-10-14): se cuenta igual; el proveedor se elige al cerrar. */
  proveedorPorConfirmar?: boolean;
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
  /** Recuerda una prenda ya leída (con sus tallas y colores), para no volver a buscarla. */
  onPrendaVista: (p: PrendaRecepcion) => void;
  /** Sin aviso: todo el directorio, para decir quién trae una marca nueva (ADR-0635). */
  proveedoresDirectorio?: readonly ProveedorDeLaLista[];
  /** Se creó un proveedor o una marca en esta visita: la pantalla los suma a sus listas. */
  onProveedorNuevo?: (p: ProveedorDeLaLista) => void;
  onMarcaNueva?: (r: MarcaRegistrada) => void;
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
  /** Sin aviso y sin nada en el stock: el envío se puede cancelar. */
  onCancelarRecepcion?: () => void;
  /** De cada modelo: «solo la cantidad» o «tallas y colores ahora», y lo escrito en su tabla (viven en la pantalla: ir a Cerrar y volver no los borra). */
  modos: Readonly<Record<string, ModoDeTallas>>;
  onModos: Dispatch<SetStateAction<Readonly<Record<string, ModoDeTallas>>>>;
  tablas: Readonly<Record<string, BorradorTallas>>;
  onTablas: Dispatch<SetStateAction<Readonly<Record<string, BorradorTallas>>>>;
  onAgregar: (nuevo: { proveedorId: string | null; categoriaId: string; marcaId: string | null; separado?: Separado }) => Promise<ClaveLinea | null>;
  /** «Editar» con otra categoría o marca: la base pasa el modelo de línea en una transacción. Devuelve el error, o la línea adonde llegó. */
  onMover: (m: { linea: LineaParaContar; nombre: string; nombreNuevo: string; nota: string | null; categoriaId: string; marcaId: string | null }) => Promise<{ error: string | null; destino: ClaveLinea | null }>;
  onCerrar: () => void;
  /** Se llega desde Cerrar a contar una línea que faltó. */
  lineaInicial?: ClaveLinea | null;
  /** Lo que se estaba contando antes de ir a Cerrar: al volver, ahí sigue (la prueba ciega volvía al primer modelo). */
  focoPrevio?: string | null;
  onFoco?: (clave: string | null) => void;
}) {
  // Lo agregado en esta visita se ve aunque todavía esté en 0 (lo de fuera de la guía en 0 es «lo quitado»).
  const [agregados, setAgregados] = useState<ReadonlySet<string>>(new Set());
  // Se cuenta UNA cosa a la vez: `foco` es la llave de su parada (un modelo, o el total de un grupo sin modelos). Arranca en la primera sin contar.
  const [foco, setFoco] = useState<string | null>(() => {
    const inicio = categoriasDelEnvio(agruparLineas(lineasALaVista(lineas, new Set(), null))).flatMap((c) => c.paradas);
    const deLaLinea = lineaInicial ? inicio.filter((p) => lineasDeLaParada(p).some((l) => l.clave === lineaInicial)) : [];
    return (deLaLinea.find((p) => !paradaContada(p)) ?? deLaLinea[0] ?? paradaEnFoco(inicio, focoPrevio))?.clave ?? null;
  });
  const [filtro, setFiltro] = useState<FiltroDelConteo>(SIN_FILTRO);
  const [orden, setOrden] = useState<OrdenDelConteo>(null);
  // Las categorías que la persona abrió o plegó a mano, que no cambian lo que se cuenta. Al pasar a contar otra cosa, la de antes y la de ahora vuelven a lo suyo; al filtrar, todas.
  const [alternadas, setAlternadas] = useState<ReadonlySet<string>>(new Set());
  // Lo que llega con su número listo para escribir: viene de apretar Enter en lo anterior, de elegir en la lista algo sin contar o de agregarlo desde su hoja. Cada pedido lleva su
  // propio número (`vez`): pedir otra vez el mismo modelo es un pedido nuevo, y el Dial lo vuelve a abrir aunque se haya cerrado (`esPedidoNuevo`).
  const [escribirEn, setEscribirEn] = useState<{ clave: string; vez: number } | null>(null);
  const pedidosDeAbrir = useRef(0);
  const pedirAbrir = (clave: string) => ({ clave, vez: ++pedidosDeAbrir.current });
  // El paso que la persona mira en cada modelo (ADR-0699 act. 2026-12-07): `null` (o sin fila) abre lo que toca.
  const [pasosElegidos, setPasosElegidos] = useState<Readonly<Record<string, ClavePaso>>>({});
  const elegirPaso = (p: ParadaDelConteo, paso: ClavePaso | null) =>
    setPasosElegidos((e) => {
      if ((e[p.clave] ?? null) === paso) return e;
      const { [p.clave]: _sale, ...resto } = e;
      return paso ? { ...resto, [p.clave]: paso } : resto;
    });
  const [fotos, setFotos] = useState<ReadonlyMap<string, string | null>>(() => new Map());
  // La foto que se toma al contar vive en la pantalla del envío (`useFotosDelConteo`), no aquí: este contador se desmonta al pasar a «Revisar y
  // cerrar», y la foto se perdía al volver para crear la prenda (Felipe 2026-12-07).
  const { tomadas, vistasTomadas, cargandoFoto, puedeIA, tomarFoto, recibirDelCelular, cambiarSinFondo, quitarFotoTomada, moverFoto, ponerFoto, iaEnCamino, yaEsDeLaPrenda } = fotosDelConteo;
  // «Con el celular» (ADR-0699, 2c): el modelo cuyo QR está a la vista.
  const [fotoQr, setFotoQr] = useState<{ clave: string; nombre: string; prefijo: string | null } | null>(null);
  const filaSeguir = useRef<HTMLDivElement>(null);
  const ultimoPaso = useRef(Number.NEGATIVE_INFINITY);
  const mesa = useAltoDeLaMesa();

  const visibles = lineasALaVista(lineas, agregados, foco?.startsWith("extra:") ? (grupoDeLaClave(foco) as ClaveLinea) : null);
  const grupos = agruparLineas(visibles);
  // Lo último de cada grupo, para un «Deshacer» que llega cuando ya cambió algo más.
  const gruposVivos = useRef(grupos);
  // Todas las líneas, también las que no se ven: lo quitado que se queda en 0 sale de los grupos, y «Deshacer» tiene que poder volver a escribirlo.
  const lineasVivas = useRef(lineas);
  useLayoutEffect(() => {
    gruposVivos.current = grupos;
    lineasVivas.current = lineas;
  });
  // La guía, «Pasar a cerrar» y el resumen miran todo el envío; el filtro solo decide qué se ve a la izquierda.
  const todas = categoriasEnOrden(categoriasDelEnvio(grupos), orden);
  const paradasDelEnvio = todas.flatMap((c) => c.paradas);
  // Lo que se cuenta es lo que se eligió, esté o no en la lista: si el filtro lo sacara mientras se le suma, el contador se iría bajo el dedo.
  const parada = paradaEnFoco(paradasDelEnvio, foco);
  const categoriaEnFoco = parada ? claveDeCategoria(parada.grupo) : null;
  const claveEnFoco = parada?.clave ?? null;
  useEffect(() => onFoco?.(claveEnFoco), [claveEnFoco, onFoco]);
  const [focoVisto, setFocoVisto] = useState({ parada: parada?.clave ?? null, categoria: categoriaEnFoco });
  if (focoVisto.parada !== (parada?.clave ?? null)) {
    setFocoVisto({ parada: parada?.clave ?? null, categoria: categoriaEnFoco });
    setAlternadas((a) => new Set([...a].filter((k) => k !== focoVisto.categoria && k !== categoriaEnFoco)));
  }
  // El modo de cada modelo viene contestado por lo que es (ADR-0645): lo del catálogo se reparte ahora; lo nuevo sin crear, después. Lo que la persona eligió manda.
  const modoDe = (p: ParadaDelConteo): ModoDeTallas => modoDeTallas(modos[p.clave], !!p.modelo?.conTallas, !!p.modelo?.productoId);
  const enAhora = new Set(paradasDelEnvio.filter((p) => p.modelo && modoDe(p) === "ahora").map((p) => p.clave));
  const categoriasDelConteo = categoriasEnOrden(categoriasDelFiltro(grupos, filtro, parada?.clave ?? null, enAhora), orden);
  const paradas = categoriasDelConteo.flatMap((c) => c.paradas);
  // El pie del contador dice siempre cuál es el próximo sin contar del envío (sin «Siguiente», es lo único que lleva a otro modelo desde ahí).
  const faltaContar = parada ? siguientePendiente(paradasDelEnvio, parada.clave) : null;
  const opciones = opcionesDelFiltro(grupos, filtro);
  const cifras = cifrasDelResumen(todas, enAhora);
  // En una terminal hay que elegir quién cuenta antes de guardar: es lo primero que falta, y se elige ahí mismo.
  const faltaQuien = responsable.estado === "falta";
  const guiaBase = useGuiaCampos(
    [...(faltaQuien ? [{ id: ID_CAMPO_QUIEN, nombre: "Quién cuenta", requerido: true, hecho: false, pendiente: "Elige quién está contando." }] : []), ...camposDelConteoPorModelo(todas)],
    { enModal: false },
  );
  const [hoja, setHoja] = useState<Hoja>(null);
  // Cómo pregunta «Agregar talla o color» antes de perder sus fotos sin guardar, cuando vive dentro de la hoja de repartir (la × es de esa hoja).
  const guardiaDeAgregar = useRef<((hacer: () => void) => void) | null>(null);
  // La última tanda que entró al stock en esta visita: queda arriba del contador, con «Corregir» e «Imprimir etiquetas».
  // La última tanda que entró al stock: el aviso de esquina que sale al cerrar su hoja la usa para «Corregir». No se dibuja.
  const [tandaReciente, setTandaReciente] = useState<{ resultado: ResultadoDeSalida; nombre: string; productoId: string; variantes: readonly VarianteSeparada[] } | null>(null);
  // Se corrigió una tanda: cuando la relectura traiga lo que volvió, la pantalla queda donde estaba.
  const [porRestaurar, setPorRestaurar] = useState<{ que: QueQuedoMal; salida: SalidaDelEnvio; antes: FotoDeParada[]; costosAntes: ReadonlyMap<ClaveLinea, number | null> } | null>(null);
  // Corregir saca del stock: hasta que vuelva, esa prenda lo sigue diciendo, y si solo era la talla o el color su tabla no ofrece cambiar lo contado, aunque se cierre y se reabra.
  const [salioDelStock, setSalioDelStock] = useState<{ productoId: string; soloMover: boolean } | null>(null);
  const moverSinCambiar = (productoId: string | undefined) => !!salioDelStock?.soloMover && salioDelStock.productoId === productoId;
  // Se corrigió y la relectura falló: la lista queda vieja (la prenda desaparece de ella) y hay que decirlo, o se vuelve a contar.
  const [sinLeer, setSinLeer] = useState(false);
  // La hoja de la prenda y el paso «Cerrar» bajan cuando la pantalla queda libre (ADR-0674): contar no los espera, y abren al instante.
  usePrecargarEnReposo(HojaPrendaBajoDemanda);
  usePrecargarEnReposo(CerrarEnvioBajoDemanda);
  // «Igual que la anterior» (tarea 7 de Recibir): lo último que se agregó y se creó en este envío, para ofrecerlo de un toque en el siguiente.
  // La marca vive mientras la pantalla está abierta. Las prendas creadas salen de la base (innovar `recibir-crear-prenda#1`): las del conteo
  // creadas desde que se abrió el envío, así la ficha sobrevive a recargar; lo que se crea aquí se suma sin esperar a releer.
  const [marcaAnterior, setMarcaAnterior] = useState<{ id: string; nombre: string } | null>(null);
  const creadas = usePrendasCreadas([...new Set(grupos.flatMap((g) => g.separado.prendas.map((p) => p.productoId)))].sort(), detalle.abiertoEn);
  // En el celular la lista vive en una hoja que se abre desde la isla de abajo. Al abrirse otra hoja (agregar un modelo, quitar), esta se cierra.
  const [listaEnHoja, setListaEnHoja] = useState(false);
  const [hojaVista, setHojaVista] = useState<Hoja>(null);
  if (hojaVista !== hoja) {
    setHojaVista(hoja);
    if (hoja) setListaEnHoja(false);
  }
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
  const [errorHoja, setErrorHoja] = useState<string | null>(null);
  const grupo = parada?.grupo ?? null;
  const lineasDeEsto = parada ? lineasDeLaParada(parada) : [];
  const plegada = !!categoriaEnFoco && alternadas.has(categoriaEnFoco);

  // «Falta: Vestido Antonella» desde otra categoría (o escondido por el filtro, o con la categoría plegada): primero se abre esa categoría y recién después se lleva hasta él.
  const guia: GuiaCampos = {
    ...guiaBase,
    ir: (id) => {
      const destino = paradasDelEnvio.find((p) => idCampoParada(p) === id) ?? paradasDelEnvio.find((p) => idCampoIdentificar(p.grupo.clave) === id);
      const despuesDeAbrir = () => requestAnimationFrame(() => requestAnimationFrame(() => guiaBase.ir(id)));
      setAlternadas(new Set());
      if (destino && !paradas.some((p) => p.clave === destino.clave)) setFiltro(SIN_FILTRO);
      if (!destino || destino.grupo.clave === grupo?.clave) {
        if (destino && destino.modelo && idCampoParada(destino) === id) setFoco(destino.clave);
        if (plegada || (destino && !paradas.some((p) => p.clave === destino.clave))) return void despuesDeAbrir();
        return guiaBase.ir(id);
      }
      setFoco(destino.clave);
      despuesDeAbrir();
    },
  };
  const faltanIdentificar = gruposSinIdentificar(grupos);
  const proveedores = conteos?.proveedores ?? [];
  // Sin aviso, sin nada contado no hay recepción (la base tampoco la cierra): se cuenta o se cancela.
  const nadaContado = sinAviso && visibles.length > 0 && visibles.every((l) => contadasDe(l) === 0);
  const puedeCerrar = visibles.length > 0 && faltanIdentificar.length === 0 && !nadaContado;
  // Lo que frena el cierre, todo a la vez: el botón apagado lo dice (`BotonCerrarConteo`).
  const motivosNoCierra = [
    ...(visibles.length === 0 ? ["Agrega lo que llegó"] : []),
    ...(faltanIdentificar.length > 0 ? [`Identifica las prendas de ${faltanIdentificar.map((g) => g.principal.categoria?.nombre ?? "una categoría").join(", ")}`] : []),
    ...(nadaContado ? ["Cuenta lo que llegó, o cancela la recepción"] : []),
  ];

  function elegir(p: ParadaDelConteo, escribir = false) {
    const suya = claveDeCategoria(p.grupo);
    setAlternadas((a) => new Set([...a].filter((k) => k !== suya)));
    setErrorHoja(null);
    setEscribirEn(escribir ? pedirAbrir(p.clave) : null);
    setFoco(p.clave);
    // Se fue a contar otra cosa: lo que se corrigió ya no se abre solo.
    setPorRestaurar(null);
  }

  /** Elegir en la lista de la pantalla. Apiladas (una pantalla angosta), el contador queda bajo la lista: la vista baja hasta él, o el toque parecería no hacer nada. */
  function elegirEnLaLista(p: ParadaDelConteo, escribir = false) {
    // Lo que todavía no se contó llega con su número listo para escribir (tarea 4 de las 30 de Recibir, 2026-11-14): sin aviso todo se escribe a mano, y era un clic más por modelo.
    // Lo ya contado no: se eligió para mirarlo o repartirlo. Vale también para el que ya está en el contador: su número se vuelve a abrir.
    elegir(p, abreAlElegir({ pidio: escribir, contada: paradaContada(p), conMouse: conMouse() }));
    requestAnimationFrame(() => {
      const placa = mesa.current?.querySelector<HTMLElement>(".rc-placa");
      if (placa && placa.getBoundingClientRect().top > window.innerHeight / 2) placa.scrollIntoView({ block: "start", behavior: prefiereQuieto() ? "auto" : "smooth" });
    });
  }

  /** Los enlaces del pie del contador: «Falta contar: …» y «Faltan tallas: …». */
  function pasarA(p: ParadaDelConteo | null, ahora: number) {
    if (!p || esToqueRepetido(ultimoPaso.current, ahora)) return;
    ultimoPaso.current = ahora;
    elegir(p);
  }

  /** Cambió el filtro: si lo que se cuenta ya no se ve, se pasa a lo primero sin contar de lo que se ve. Escribir en el buscador no cuenta: el contador cambiaba solo mientras se tecleaba (prueba ciega, 2026-11-02). */
  function cambiarFiltro(f: FiltroDelConteo) {
    setFiltro(f);
    setAlternadas(new Set());
    if (f.texto !== filtro.texto) return;
    const nuevo = focoTrasElFiltro(categoriasEnOrden(categoriasDelFiltro(grupos, f, null, enAhora), orden), parada?.clave ?? null);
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

  // El aviso ámbar de la fila y del contador usa la misma regla que el filtro «Faltan tallas» y el pie. Una fila lleva UN solo aviso (`EstadoModelo`): si le toca otro, el modelo está igual en el filtro y en el pie.
  const conFaltanTallas = (p: ParadaDelConteo): boolean => faltanTallas(p, enAhora);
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

  /** Lo escrito en la tabla de un modelo: se guarda recién cuando reparte justo lo contado. Si lo guardado ya no es lo que se ve, se suelta: la pantalla nunca contradice a la base. */
  function cambiarTabla(clave: string, prenda: PrendaRecepcion, tabla: BorradorTallas) {
    const g = gruposVivos.current.find((x) => x.clave === grupoDeLaClave(clave));
    const sep = g?.separado.prendas.find((x) => x.productoId === prenda.productoId);
    const cuadra = !!sep && tallasListas(tabla.conteo, prenda, sep.cantidad);
    setTablas((t) => ({ ...t, [clave]: { ...tabla, porRevisar: false, sinGuardar: !cuadra && sumasDe(tabla.conteo, prenda).contado > 0 } }));
    if (!g || !sep) return;
    if (cuadra) {
      const vs = variantesDeConteo(tabla.conteo, prenda);
      if (!mismasVariantes(vs, sep.variantes)) escribirSeparado(g, ponerTallas(g.separado, prenda.productoId, prenda, vs));
    } else if (sep.variantes) {
      escribirSeparado(g, detallarPrenda(g.separado, prenda.productoId, []));
    }
  }

  /** «Para después» o «repartir ahora» (se abre la hoja de tallas). Una nueva primero se crea. Dejar para después lo que ya tenía tallas las suelta, y el aviso ofrece deshacerlo. */
  function elegirModo(p: ParadaDelConteo, modo: ModoDeTallas) {
    const m = p.modelo;
    if (!m) return;
    // Hacer el paso suelta lo elegido: al cerrar la hoja se abre lo que toca (Crear y Tallas avanzan solas al hacerse, Felipe 2026-12-07).
    elegirPaso(p, null);
    if (modo === "ahora" && !m.productoId) {
      setHoja({ tipo: "existe", grupo: p.grupo.clave, nueva: { cantidad: m.contadas, descripcion: m.nombre, porDefecto: m.porDefecto, nota: m.nota }, parada: p.clave });
      return;
    }
    const sep = prendaSeparada(p);
    setModos((ms) => ({ ...ms, [p.clave]: modo }));
    // Una prenda nueva dejada para después (ADR-0699): entra al almacén contada y queda en «Por terminar»; se dice, y se deshace de un toque.
    if (modo === "despues" && !m.productoId) {
      avisar.exito("Queda para después", {
        detalle: `${m.nombre} entra al almacén contada. Se vende cuando la crees.`,
        accion: { texto: "Deshacer", onClick: () => setModos((ms) => ({ ...ms, [p.clave]: "ahora" })) },
      });
      return;
    }
    if (modo === "ahora") setHoja({ tipo: "repartir", parada: p.clave });
    if (modo === "despues" && sep?.variantes) {
      const antes = sep.variantes;
      const productoId = sep.productoId;
      escribirSeparado(p.grupo, detallarPrenda(p.grupo.separado, productoId, []));
      setTablas((t) => {
        const copia = { ...t };
        delete copia[p.clave];
        return copia;
      });
      avisar.exito("Tallas y colores para después", {
        detalle: `${m.nombre} entra al almacén, sin sus tallas.`,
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
    const conModelo = (s: Separado): Separado =>
      m.prenda ? agregarPrendaEnCero(s, { productoId: m.prenda.productoId, nombre: m.prenda.nombre, codigo: m.prenda.codigo }) : agregarModeloEnCero(s, { nombre: m.nombre, nota: m.nota, porDefecto: m.porDefecto });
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
    const marca = m.marcaId ? catalogo?.marcas.find((x) => x.id === m.marcaId) : null;
    if (marca) setMarcaAnterior({ id: marca.id, nombre: marca.nombre });
    return null;
  }

  /**
   * «Editar» un modelo agregado al contar (Felipe 2026-12-21): su nombre y su descripción y, si cambiaron, su categoría y su marca. Con la misma
   * categoría y marca solo se renombra. Si no, la base lo pasa con lo contado a la línea de esa categoría y esa marca en UNA transacción
   * (`mover_modelo_al_contar`): con dos guardados sueltos, /chaos lo perdió con un corte de red y lo contó dos veces al reintentar.
   */
  async function guardarEdicion(p: ParadaDelConteo, cambio: CambioDelModelo): Promise<string | null> {
    const { grupo: g, modelo: m } = p;
    if (!m) return null;
    const llave = claveDeNombre(cambio.nombre);
    const mismaLinea = cambio.categoriaId === (g.principal.categoria?.id ?? "") && cambio.marcaId === (g.principal.marca?.id ?? null);
    if (mismaLinea) {
      escribirSeparado(g, renombrarModelo(g.separado, m.nombre, { nombre: cambio.nombre, nota: cambio.nota }));
      // La llave de la parada sale del nombre: la foto tomada se va con el modelo a su llave nueva.
      moverFoto(p.clave, claveDeParada(g, llave));
      setFoco(claveDeParada(g, llave));
      return null;
    }
    // La línea donde está anotado (un grupo puede juntar varias).
    const linea = g.lineas.find((l) => l.conteo?.separado.nuevas.some((n) => claveDeNombre(n.descripcion ?? "") === claveDeNombre(m.nombre)));
    if (!linea) return "No se encontró la línea de este modelo: recarga la pantalla.";
    const proveedorId = g.principal.proveedor?.id ?? null;
    // Adónde llega se mira antes de mover: después, la lista ya lo tiene en su lugar nuevo.
    const destinoEnLaLista = alAgregarALaLista(grupos, { proveedorId, categoriaId: cambio.categoriaId, marcaId: cambio.marcaId });
    const { error, destino } = await onMover({ linea, nombre: m.nombre, nombreNuevo: cambio.nombre, nota: cambio.nota, categoriaId: cambio.categoriaId, marcaId: cambio.marcaId });
    if (error || !destino) return error ?? "No se pudo pasar el modelo. Revisa la conexión y vuelve a intentar.";
    const claveNueva = destinoEnLaLista.tipo === "dentro" ? claveDeParada(destinoEnLaLista.grupo, llave) : `${destino}::${llave}`;
    // Lo agregado a mano se ve aunque quede en 0; la línea que se quedó sin nada deja de verse, como al quitar su último modelo.
    setAgregados((a) => {
      const sin = g.separado.prendas.length + g.separado.nuevas.length === 1 ? [...a].filter((k) => !g.lineas.some((l) => l.clave === k)) : [...a];
      return new Set([...sin, destino]);
    });
    moverFoto(p.clave, claveNueva);
    setFoco(claveNueva);
    return null;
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

  /** «Cambiar de prenda»: se abre la hoja de tallas, donde se elige otra. */
  async function cambiarDePrenda(p: ParadaDelConteo, s: PrendaSeparada) {
    setErrorHoja(null);
    const completa = await leerPrenda(p.grupo, s.productoId, s.nombre);
    if (!completa) {
      setErrorHoja(`No se pudieron leer las tallas y colores de ${s.nombre ?? "esa prenda"}. Recarga la pantalla y vuelve a intentar.`);
      return;
    }
    setHoja({ tipo: "tallas", grupo: p.grupo.clave, original: s, prenda: completa, parada: p.clave });
  }

  /**
   * La prenda de «Crear ahora» ya existe (recién creada, o «Usar esa prenda»): esas nuevas dejan de estar «por crear» y pasan a ser la prenda, sin tallas todavía, y se sigue con su tabla, en la
   * misma pantalla. Se guarda ya: si la tabla se deja para después, la fila queda como cualquier otra sin tallas.
   */
  function prendaDeLaNueva(g: GrupoDeLineas, claveParada: string, descripcion: string, prenda: PrendaRecepcion) {
    onPrendaVista(prenda);
    escribirSeparado(g, prendaCreadaDeNueva(g.separado, descripcion, prenda));
    // Si la anotó Compras, la fila sigue siendo la misma aunque se cree con otro nombre (toma el de la prenda, Felipe 2026-11-11). Si la agregó
    // quien cuenta, ahora es la fila de la prenda (su llave pasa del nombre a la prenda, aunque se llame igual): el contador la sigue, y la foto
    // tomada se va con ella (antes quedaba en la llave del nombre y la fila volvía a su ícono; 2026-12-07).
    const misma = !!parada?.modelo?.anotada;
    const nuevaClave = misma ? claveParada : claveDeParada(g, prenda.productoId);
    // Su foto ya se subió con la prenda: deja de guardarse en el aparato (antes de moverla, para que no se guarde con la llave nueva).
    yaEsDeLaPrenda(claveParada);
    yaEsDeLaPrenda(nuevaClave);
    if (nuevaClave !== claveParada) {
      setFoco(nuevaClave);
      moverFoto(claveParada, nuevaClave);
    }
    setModos((ms) => ({ ...ms, [nuevaClave]: "ahora" }));
    // Recién creada, se sigue con sus tallas: se abre su hoja.
    setHoja({ tipo: "repartir", parada: nuevaClave });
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
      cambiarTabla(claveParada, prenda, r.tabla);
      if (r.perdidas > 0) {
        avisar.exito("Quitaste tallas o colores de la tabla", {
          detalle: `${conMiles(r.perdidas)} ${r.perdidas === 1 ? "prenda" : "prendas"} por repartir otra vez.`,
          accion: { texto: "Deshacer", onClick: () => cambiarTabla(claveParada, prenda, tabla) },
        });
      }
    } else {
      const ejes = (vs: PrendaRecepcion["variantes"], de: "tallaId" | "colorCodigo") => new Set(vs.map((v) => v[de] ?? ""));
      const nuevas = (de: "tallaId" | "colorCodigo") => [...ejes(prenda.variantes, de)].filter((x) => !ejes(antes?.variantes ?? [], de).has(x));
      setTablas((t) => ({ ...t, [claveParada]: { ...tabla, tallas: [...new Set([...tabla.tallas, ...nuevas("tallaId")])], colores: [...new Set([...tabla.colores, ...nuevas("colorCodigo")])] } }));
    }
    setHoja({ tipo: "repartir", parada: claveParada });
  }

  const categoriaDelModelo = hoja?.tipo === "modelo" && hoja.categoria ? (todas.find((c) => c.clave === hoja.categoria) ?? null) : null;
  const paradaAEditar = hoja?.tipo === "editar" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const paradaACorregir = hoja?.tipo === "corregir" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const lineasACorregir = paradaACorregir ? lineasParaCorregir(paradaACorregir) : null;
  const paradaAQuitar = hoja?.tipo === "quitar" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const categoriaAQuitar = hoja?.tipo === "quitar-categoria" ? (todas.find((c) => c.clave === hoja.categoria) ?? null) : null;
  const grupoDeHoja = hoja && "grupo" in hoja ? (grupos.find((g) => g.clave === hoja.grupo) ?? null) : null;
  // «¿Esta prenda ya existe?»: lo que la galería necesita para poner arriba lo más parecido (Felipe 2026-11-14). El costo y el precio del modelo, si
  // la compra los dijo; las prendas que ya están en la lista de su categoría.
  const paradaExiste = hoja?.tipo === "existe" ? (paradasDelEnvio.find((p) => p.clave === hoja.parada) ?? null) : null;
  const costoExiste = paradaExiste ? costoDeLaParada(paradaExiste) : null;
  const precioExiste = paradaExiste ? (lineasDeLaParada(paradaExiste).find((l) => l.linea?.precioVentaSugerido != null)?.linea?.precioVentaSugerido ?? null) : null;
  const enLaListaExiste = new Set(
    (todas.find((c) => c.categoria?.id === grupoDeHoja?.principal.categoria?.id)?.paradas ?? []).flatMap((p) => (p.modelo?.productoId ? [p.modelo.productoId] : [])),
  );
  // Vino en la guía sin decir qué modelos: lo que sigue es agregarlos.
  const sinModelos = todas.find((c) => c.paradas.length === 0 && !c.hayConteo) ?? null;
  // La prenda de la hoja se guarda en la línea de la compra que la anotó (de ahí salen su precio sugerido y su costo).
  const lineaDeHoja =
    grupoDeHoja && hoja && "grupo" in hoja
      ? lineaDeLaPrenda(grupoDeHoja, hoja.tipo === "crear" || hoja.tipo === "existe" ? { descripcion: hoja.nueva.descripcion } : { productoId: hoja.original.productoId })
      : null;
  // «Agregar talla o color» desde la tabla: se dibuja dentro de la hoja de repartir, no como otra hoja.
  const agregandoEnTabla = hoja?.tipo === "prenda" && hoja.tabla ? hoja : null;
  const paradaDeRepartir = hoja?.tipo === "repartir" ? hoja.parada : (agregandoEnTabla?.parada ?? null);
  // Vuelve de «Corregir»: la bajada de la hoja dice qué mover. Mientras se agrega una talla o un color debajo, la hoja es la de la prenda y no lo dice.
  const correccionDeRepartir = hoja?.tipo === "repartir" ? hoja.correccion : undefined;
  // Al terminar de agregar, la hoja vuelve a ser la tabla: es otra vista, no un bloque que se acortó (ADR-0185). Sin soltar la reserva, quedaba aire bajo la tabla.
  const seAgregaba = useRef(false);
  useLayoutEffect(() => {
    if (seAgregaba.current && !agregandoEnTabla) soltarPaginaEstable();
    seAgregaba.current = !!agregandoEnTabla;
  }, [agregandoEnTabla]);
  const categoriaDeHoja = grupoDeHoja?.principal.categoria ? (catalogo?.categorias.find((c) => c.id === grupoDeHoja.principal.categoria?.id) ?? null) : null;

  // «Revisar y cerrar» pasa a ser el botón principal recién cuando ya no queda nada por contar: hasta ahí lo principal es «Listo, siguiente».
  const todoContado = cifras.estados["por-contar"] === 0 && puedeCerrar;
  // La segunda pasada (tarea 10 de las 30 de Recibir, 2026-11-14): con todo contado, el pie del contador lleva al siguiente modelo del filtro «Faltan tallas». Con un filtro o una
  // búsqueda puestos, solo entre lo que la lista muestra. Es una sugerencia: no frena el cierre.
  const faltanTallasEn = todoContado && parada ? siguienteFaltanTallas(paradasDelEnvio, parada.clave, enAhora, hayFiltro(filtro) ? paradas : null) : null;
  const faltaFotoDeFactura = papeles.some((p) => !p.fotoRuta);
  const sepDeLaParada = parada ? prendaSeparada(parada) : undefined;
  const prendaDeLaParada = parada?.modelo?.productoId ? (prendas.get(parada.modelo.productoId) ?? null) : null;
  // La foto del modelo: la del catálogo o, si todavía no la tiene, la que se tomó al contar. La placa y «Llevar al stock» muestran la misma.
  // Un modelo nuevo que todavía no es prenda: su foto se toma, se cambia y se le quita el fondo aquí. Ya creado, la foto es de la prenda.
  const porCrear = !!parada?.modelo && !parada.modelo.productoId && parada.modelo.enStock === 0;
  const fotoDeLaParada = parada ? ((parada.modelo?.productoId ? (fotos.get(parada.modelo.productoId) ?? prendaDeLaParada?.fotoUrl ?? null) : null) ?? vistaDeLaFoto(tomadas.get(parada.clave))) : null;
  // La tabla del modelo que se cuenta: lo escrito en esta visita o, si no, lo guardado. Sin la prenda leída todavía, lo guardado dice cuánto va.
  const tablaDeLaParada = parada && grupo && prendaDeLaParada && sepDeLaParada ? (tablas[parada.clave] ?? borradorDeTallas(prendaDeLaParada, coloresOrden, tallasDeLaCategoria(grupo), sepDeLaParada.variantes)) : null;
  const repartidas = tablaDeLaParada && prendaDeLaParada ? sumasDe(tablaDeLaParada.conteo, prendaDeLaParada).contado : (sepDeLaParada?.variantes ?? []).reduce((a, v) => a + v.cantidad, 0);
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
  /** «Llevar al stock ahora», donde haga falta: en la tarjeta (sin frase), al pie de la hoja de tallas y, al corregir el precio o el costo, solo su confirmación (`corregido`). Con todo repartido es el botón principal; con una parte, acompaña. */
  const botonLlevar = (donde: "tarjeta" | "hoja" | "corregido") => {
    if (!paraLlevar || !parada?.modelo || !sepDeLaParada) return null;
    const clave = parada.clave;
    const nombre = parada.modelo.nombre;
    const { productoId } = sepDeLaParada;
    const todo = paraLlevar.unidades === sepDeLaParada.cantidad;
    return (
      <LlevarAlStock
        key={`${donde}:${clave}`}
        despachoId={detalle.id}
        unidades={paraLlevar.unidades}
        nombre={nombre}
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
        peso={todo ? "primario" : "fantasma"}
        parcial={!todo}
        conFrase={donde === "hoja"}
        costoAnotado={() => costoAnotado?.(paraLlevar.linea.clave, sepDeLaParada.productoId) ?? null}
        foto={fotoDeLaParada}
        sinBoton={donde === "corregido"}
        abrirAlMontar={donde === "corregido"}
        vienDeCorregir={donde === "corregido"}
        costoAntes={donde === "corregido" && hoja?.tipo === "llevar-corregido" ? hoja.costosAntes.get(paraLlevar.linea.clave) : undefined}
        onCerrar={donde === "corregido" ? () => setHoja(null) : undefined}
        onConteoCambiado={onSalida}
        onHecho={(r, imprimir) => {
          setTablas((t) => {
            const { [clave]: _sale, ...resto } = t;
            return resto;
          });
          setTandaReciente({ resultado: r, nombre, productoId, variantes: paraLlevar.variantes });
          setSalioDelStock((s) => (s?.productoId === productoId ? null : s));
          setHoja({ tipo: "salida-hecha", resultado: r, nombre, imprimir });
          void leerSalidasDelEnvio(detalle.id).then(setSalidas);
          onSalida();
        }}
      />
    );
  };
  const tarjeta = parada?.modelo ? estadoDeLaTarjeta({ contadas: parada.modelo.contadas, enStock: parada.modelo.enStock, enCatalogo: !!parada.modelo.productoId, modo: modoDe(parada), repartidas, porRevisar: !!tablaDeLaParada?.porRevisar }) : null;
  // Un solo botón negro a la vez (cambio 2 de /formidable): el de la tarjeta si al modelo le toca algo, «Revisar y cerrar» con todo contado, o «Listo, siguiente».
  const nuevaParaDespues = !!parada && modos[parada.clave] === "despues";
  // Los pasos que le quedan a este modelo para salir a la venta, arriba de la placa (ADR-0699). `pasosElegidos`: el paso que la persona mira en cada
  // modelo (act. 2026-12-07). Contar lo deja en «Cuántas» hasta «Siguiente» (Felipe: «hago clic una vez y me hace ir al siguiente paso, no debe ser
  // así»); la flecha de volver lleva al de antes. Vive en la pantalla: elegir otro modelo y volver lo encuentra donde quedó; al recargar, se abre lo que toca.
  const pasoElegido = parada ? (pasosElegidos[parada.clave] ?? null) : null;
  const pasosDeLaParada =
    parada?.modelo && tarjeta
      ? pasosDelModelo(
          {
            hayConteo: parada.modelo.contado,
            contadas: parada.modelo.contadas,
            enStock: parada.modelo.enStock,
            esNuevo: tipoDeParada(parada) === "nuevo",
            enCatalogo: !!parada.modelo.productoId,
            tarjeta,
            repartidas,
          },
          pasoElegido,
        )
      : null;
  const pasoAbierto = pasosDeLaParada?.find((x) => x.estado === "abierto")?.clave ?? null;
  const navegacion = pasosDeLaParada ? navegacionDelPaso(pasosDeLaParada) : null;
  // De vuelta en Tallas ya repartidas: la tarjeta no ofrece llevar (eso es el paso de después); su «Siguiente» vuelve a él.
  const tallasDeVuelta = pasoAbierto === "tallas" && !!navegacion?.siguiente;
  // Un solo botón negro a la vez (cambio 2 de /formidable). Con «Cuántas» abierto y algo contado, el negro es su «Siguiente»: «Revisar y cerrar» espera.
  const principal = pasoAbierto === "cuantas" && parada?.modelo?.contado ? "siguiente" : botonPrincipal({ tarjeta, hayParaLlevar: !!paraLlevar, hayConteo: parada?.modelo ? parada.modelo.contado : true, todoContado, nuevaParaDespues });
  // La foto tomada pasa a «Crear la prenda» con su versión sin fondo, o con el pedido a la IA si todavía viene en camino (no se paga otro).
  const fotosDeLaParada = (clave: string) => {
    const f = tomadas.get(clave);
    return fotoParaCrear(f, f ? iaEnCamino(f.archivo) : null);
  };
  // «Cambiar» en la fila de un paso hecho: lo contado vuelve a abrir su número; las tallas, su hoja.
  const cambiarPaso = (p: ParadaDelConteo, clave: ClavePaso) => {
    if (clave === "cuantas" && p.modelo) {
      elegirPaso(p, "cuantas");
      setEscribirEn(pedirAbrir(p.clave));
    } else if (clave === "tallas") elegirModo(p, "ahora");
  };
  /**
   * «Siguiente»: sin nada contado, abre el número para escribirlo (lo que falta); con algo, suelta lo elegido y se abre lo que toca. `respondio`: lo llama
   * una respuesta de un toque («Llegaron las N», «No llegó nada») en el mismo clic que guarda el número, cuando este dibujo todavía no lo ve contado.
   */
  const siguientePaso = (p: ParadaDelConteo, respondio = false) => {
    if (!respondio && pasoAbierto === "cuantas" && !p.modelo?.contado) {
      setEscribirEn(pedirAbrir(p.clave));
      return;
    }
    elegirPaso(p, null);
  };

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
        const sep = prendaSeparada(p);
        setPorRestaurar(null);
        if (sep && !hoja) setHoja({ tipo: "tallas", grupo: p.grupo.clave, original: sep, prenda: null, parada: p.clave, vieneDeCorregir: true });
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
      if (seGuardaAlVolver(que)) cambiarTabla(p.clave, prenda, tabla);
      else setTablas((t) => ({ ...t, [p.clave]: { ...tabla, porRevisar: true } }));
      // Con otra hoja abierta (se fue a hacer otra cosa) no se le abre nada encima.
      if (hoja) return;
      setHoja(destino === "precio" ? { tipo: "llevar-corregido", parada: p.clave, costosAntes } : { tipo: "repartir", parada: p.clave, correccion: { que, lineas: salida.lineas } });
    };
  });
  const claveVuelta = vuelta ? `${vuelta.p.clave}|${vuelta.prenda ? "con" : "sin"}` : null;
  useEffect(() => {
    if (!claveVuelta) return;
    const t = window.setTimeout(() => restaurar.current(), 0);
    return () => window.clearTimeout(t);
  }, [claveVuelta]);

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
  const avisarTanda = (salidaId: string) => {
    const t = tandaReciente;
    if (!t || t.resultado.salidaId !== salidaId) return;
    // Sus nombres de talla y color: los de la base o, mientras llegan, los de lo repartido.
    const lineasDe = (): LineaDeSalida[] =>
      salidasAlDia.current.find((x) => x.id === salidaId)?.lineas ??
      t.variantes.flatMap((v) => (v.cantidad > 0 ? [{ varianteId: v.varianteId, cantidad: v.cantidad, talla: v.talla, color: v.color }] : []));
    const { texto, detalle } = avisoDeLaTanda(t.nombre, t.resultado.unidades, lineasDe());
    avisar.exito(texto, {
      detalle,
      accion: {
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
  };

  // Lo que ya entró al stock va en su categoría (Felipe 2026-11-07): buscando, una categoría escondida vuelve si lo suyo coincide.
  const yaEnStock = yaEnStockDelEnvio(detalle.recibidos, todas.flatMap((c) => c.grupos.flatMap(modelosDelGrupo)));
  // Cada fila de «Ya en stock» lleva la foto principal de su prenda (Felipe 2026-12-07: «Sí, en todas»). Se pide una vez por prenda; la que no tiene foto,
  // o si la lectura falla, queda sin foto y dibuja su categoría sobre su color (ADR-0333).
  const prendasYaEnStock = [...new Set(yaEnStock.flatMap((y) => (y.productoId ? [y.productoId] : [])))].sort().join(",");
  const fotosPedidas = useRef(new Set<string>());
  useEffect(() => {
    const faltan = prendasYaEnStock.split(",").filter((id) => id && !fotosPedidas.current.has(id));
    if (faltan.length === 0) return;
    for (const id of faltan) fotosPedidas.current.add(id);
    void leerFotosPrincipales(faltan).then((leidas) => setFotos((f) => new Map([...f, ...faltan.map((id) => [id, leidas.get(id) ?? f.get(id) ?? null] as const)])));
  }, [prendasYaEnStock]);
  const yaEntro = categoriasConLoQueYaEntro(
    categoriasDelConteo,
    todas,
    yaEnStock.map((y) => ({
      ...y,
      salida: ultimaSalidaDe(salidas, y.prenda),
      etiquetas: y.lineas.length > 0 ? urlEtiquetasDeLaTanda(y.lineas, detalle.id) : null,
    })),
    filtro,
  );

  // El ÚNICO «Revisar y cerrar» de la pantalla (ADR-0645): negro solo cuando es lo que toca (`botonPrincipal`). En escritorio vive en el pie del contador,
  // a la derecha (Felipe 2026-11-12: «considerar si el de revisar y cerrar se pase a la mano derecha»); en la hoja de la lista del celular, ahí.
  const botonCerrar = (
    <BotonCerrarConteo
      peso={principal === "cerrar" ? "primario" : "fantasma"}
      puedeCerrar={puedeCerrar}
      motivos={motivosNoCierra}
      onCerrar={onCerrar}
      onIrALoQueFalta={() => guia.faltan[0] && guia.ir(guia.faltan[0].id)}
      guia="recepcion.pasar-a-cerrar"
    />
  );
  // La lista del envío. Se dibuja en la mesa y, en el celular, dentro de su hoja (`enHoja`): ahí elegir un modelo cierra la hoja y deja el contador a la vista.
  const listaDelEnvio = (enHoja: boolean) => (
    <ListaDelEnvio
      enHoja={enHoja}
      yaEnStock={yaEntro.porCategoria}
      sueltos={yaEntro.sueltos}
      colores={catalogo?.colores ?? []}
      onCorregirSalida={abrirCorregir}
      categorias={yaEntro.categorias}
      enFoco={parada}
      alternadas={alternadas}
      sinAviso={sinAviso}
      totalCategorias={todas.length}
      filtro={filtro}
      proveedores={opciones.proveedores}
      marcas={opciones.marcas}
      filtrarProveedor={opciones.hayQueFiltrarProveedor}
      filtrarMarca={opciones.hayQueFiltrarMarca}
      modelosTotales={paradasDelEnvio.filter((p) => p.modelo).length}
      orden={orden}
      fotos={fotos}
      tomadas={vistasTomadas}
      faltanTallas={conFaltanTallas}
      onFiltro={cambiarFiltro}
      onOrden={setOrden}
      onAlternar={(clave) =>
        setAlternadas((a) => {
          const n = new Set(a);
          if (!n.delete(clave)) n.add(clave);
          return n;
        })
      }
      onElegir={enHoja ? (p) => (elegir(p), setListaEnHoja(false)) : elegirEnLaLista}
      onElegirPrimero={() => {
        if (paradas[0]) elegirEnLaLista(paradas[0], true);
      }}
      onAgregar={() => setHoja({ tipo: "modelo", categoria: null })}
      onAgregarModelo={(categoria) => setHoja({ tipo: "modelo", categoria })}
      onNoLlego={(c) => c.grupos.forEach((g) => aplicar(repartirTotal(g, 0)))}
      onQuitar={(p) => (p.modelo && p.modelo.contadas > 0 ? setHoja({ tipo: "quitar", parada: p.clave }) : quitarModeloDe(p))}
      onLlegaron={ponerDeUnToque}
      onQuitarCategoria={(c) => (c.contadas > 0 ? setHoja({ tipo: "quitar-categoria", categoria: c.clave }) : quitarCategoria(c))}
      onFotos={(nuevas) => setFotos((f) => new Map([...f, ...nuevas]))}
      cifras={cifras}
      avance={
        <AvanceDelEnvio
          cifras={cifras}
          sinAviso={sinAviso}
          onIrAlQueFalta={() => {
            const destino = primeroPorContar(paradasDelEnvio, parada?.clave ?? null);
            if (!destino) return;
            // En el celular la lista está en su hoja: se elige y se cierra, y el contador queda a la vista. En la pantalla, se lleva hasta su fila.
            if (enHoja) {
              elegir(destino);
              setListaEnHoja(false);
            } else guia.ir(idCampoParada(destino));
          }}
        />
      }
      aviso={
        sinGuardar > 0 ? (
          <Aviso
            tono="error"
            chico
            accion={
              <button type="button" className="btn-cayla btn-enlace" onClick={onReintentar}>
                Reintentar
              </button>
            }
          >
            {sinGuardar === 1 ? "Una línea no se pudo guardar." : `${conMiles(sinGuardar)} líneas no se pudieron guardar.`}
          </Aviso>
        ) : undefined
      }
      pie={
        <PieDeLaLista
          enHoja={enHoja}
          guia={guia}
          faltaAparte={faltaAparteDeContar(guia.faltan, paradasDelEnvio)}
          responsable={responsable}
          papeles={papeles.length > 0 ? <PapelesDeLaCompra papeles={papeles} alSubirFoto={alSubirFoto} /> : undefined}
          explicacion={
            <>
              Lo que cuentas se guarda solo. Cada categoría guarda quién la contó: varias personas pueden contar a la vez, y firma quien cierra.{" "}
              {notaAlCerrar(cifras.estados["por-contar"] - cifras.agregadosEnCero, cifras.agregadosEnCero)} Al cerrar: {textoResumenDelCierre(resumenDelCierre(visibles))}
              {faltaFotoDeFactura && " La foto de las facturas no frena el cierre."}
              {/* ADR-0699 (Felipe 2026-11-24): mientras se cuenta, el aviso de Admin ya no ocupa una franja: vive aquí, detrás del «?» de su chapa. */}
              {detalle.comproQuienMira && " Compraste esto tú: lo puedes recibir porque eres Admin, y quien revise las compras verá que lo recibió quien compró."}
            </>
          }
          // En escritorio «Revisar y cerrar» va en el pie del contador (Felipe 2026-11-12); aquí solo en la hoja del celular o si no hay contador a la vista.
          cierre={enHoja || !parada ? botonCerrar : null}
          onCancelarRecepcion={nadaContado ? onCancelarRecepcion : undefined}
        />
      }
    />
  );

  return (
    <div className="rc-conteo">
      {reabierto && (
        <Aviso tono="info" titulo="Reabriste el envío">
          Cuenta solo lo nuevo y vuelve a cerrarlo. Lo que ya entró al stock sale en su categoría, marcado «En stock», y desde ahí se corrige.
        </Aviso>
      )}
      {/* Una línea y lo que explica detrás de su «?» (Formidable 2026-12-07, cambio 2: 24 palabras que nadie leía). */}
      {proveedorPorConfirmar && (
        <p className="nota-cayla text-sm">
          <b className="text-tinta">Algo no dice de quién es: cuenta igual.</b>
          <Ayuda titulo="De quién es">Al cerrar eliges el proveedor de esa marca: pregúntale a Compras. Lo demás lo dice su marca.</Ayuda>
        </p>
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

      <div ref={mesa} className="rc-mesa">
        {listaDelEnvio(false)}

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
          {!!salioDelStock && parada?.modelo?.productoId === salioDelStock.productoId && !!sepDeLaParada?.cantidad && (
            <Aviso tono="atencion" chico titulo={sinVolverAlStock(sepDeLaParada.cantidad)} className="mx-4 mt-4 flex-none" />
          )}
          {!grupo || !parada ? (
            <div className="rc-scroll">
              <Vacio
                icono={<PackageOpen />}
                titulo={sinModelos ? `Faltan los modelos de ${sinModelos.categoria?.nombre ?? "esta categoría"}` : "¿Qué llegó?"}
                acciones={
                  <Boton type="button" peso="primario" onClick={() => setHoja({ tipo: "modelo", categoria: sinModelos?.clave ?? null })}>
                    {sinModelos ? "Agregar un modelo" : sinAviso ? "Agregar lo que llegó" : "Agregar categoría"}
                  </Boton>
                }
              >
                {sinModelos ? "Agrega cada modelo que llegó y cuéntalo aparte." : "Agrega lo primero que llegó y cuéntalo. Uno a la vez; después agregas lo demás."}
              </Vacio>
            </div>
          ) : (
            <PlacaDelModelo
              key={parada.clave}
              parada={parada}
              sinAviso={sinAviso}
              creadaAqui={!!parada.modelo?.productoId && creadas.creadaAqui(parada.modelo.productoId)}
              foto={fotoDeLaParada}
              onFoto={
                porCrear
                  ? (archivo) => void tomarFoto(parada.clave, archivo, parada.grupo.principal.categoria?.prefijo ?? null)
                  : undefined
              }
              // Ya creada, la foto es de la prenda (se subió al crearla): se ve, pero ya no se cambia ni se le quita el fondo desde aquí.
              fotoTomada={porCrear && tomadas.has(parada.clave)}
              estadoFoto={estadoDeLaFoto(cargandoFoto.has(parada.clave), tomadas.get(parada.clave))}
              sinFondo={
                porCrear && puedeIA && tomadas.has(parada.clave)
                  ? {
                      activo: tomadas.get(parada.clave)?.sinFondo ?? false,
                      onCambiar: (si) => cambiarSinFondo(parada.clave, si, parada.grupo.principal.categoria?.prefijo ?? null),
                    }
                  : undefined
              }
              onQuitarFoto={porCrear && tomadas.has(parada.clave) ? () => quitarFotoTomada(parada.clave) : undefined}
              onFotoCelular={
                porCrear
                  ? () => setFotoQr({ clave: parada.clave, nombre: nombreDeParada(parada), prefijo: parada.grupo.principal.categoria?.prefijo ?? null })
                  : undefined
              }
              faltanTallas={conFaltanTallas(parada)}
              guardado={estadoDelGrupo(lineasDeEsto, guardados)}
              error={grupo.lineas.map((l) => errores[l.clave]).find(Boolean) ?? errorHoja}
              onReintentar={() => {
                setErrorHoja(null);
                onReintentar();
              }}
              onQuitarFiltro={() => cambiarFiltro(SIN_FILTRO)}
              onDeUnToque={(n) => {
                ponerDeUnToque(parada, n);
                elegirPaso(parada, "cuantas");
              }}
              pasoTallas={!tarjeta || tarjeta === "espera" ? "falta" : tarjeta === "lista" || tarjeta === "en-stock" ? "hecha" : tocaRepartir(tarjeta) || (tarjeta === "nueva" && !nuevaParaDespues) ? "toca" : "falta"}
              abrirNumero={escribirEn?.clave === parada.clave ? escribirEn.vez : 0}
              pasos={pasosDeLaParada}
              pasoAbierto={pasoAbierto}
              navegacionDelPaso={navegacion}
              siguienteNegro={principal === "siguiente" || (navegacion?.siguiente === true && pasoAbierto !== "cuantas")}
              onCambiarPaso={(clave) => cambiarPaso(parada, clave)}
              onAnterior={(clave) => {
                elegirPaso(parada, clave);
                // Volver es para mirar: el número no se abre solo (un pedido viejo de abrirlo lo abriría al volver a dibujarse, y en el celular sale el teclado).
                setEscribirEn((e) => (e?.clave === parada.clave ? null : e));
              }}
              onSiguiente={(respondio) => siguientePaso(parada, respondio)}
              pendiente={faltaContar}
              sinTallasEn={faltanTallasEn}
              onSinTallas={(e) => pasarA(faltanTallasEn, e.timeStamp)}
              hayFiltroPuesto={hayFiltro(filtro)}
              todoContado={todoContado}
              filaSeguir={filaSeguir}
              onPoner={(n) => {
                escribirEnParada(parada, n);
                elegirPaso(parada, "cuantas");
              }}
              onPendiente={(e) => pasarA(faltaContar, e.timeStamp)}
              cierre={botonCerrar}
              onEnter={() => {
                // Enter es «Siguiente» (Felipe 2026-12-07): lo contado queda dicho. Pasa al siguiente modelo EN CERO de lo que la lista muestra, con su número listo
                // para escribir: nunca abre uno que ya tiene cantidad (Felipe 2026-11-14; quien dictaba hacia abajo sin mirar pisaba un conteo hecho). Sin destino, el
                // número se cierra y se abre el paso que le toca a este modelo, con el cursor en su botón; si no le queda ninguno, el cursor va al pie: su enlace
                // («Falta contar», «Faltan tallas», «Ver todos») o, si no hay, «Revisar y cerrar». Nunca al número, o el próximo Enter lo volvería a abrir.
                elegirPaso(parada, null);
                const destino = destinoDelEnter(paradas, parada.clave);
                if (destino) return elegir(destino, true);
                requestAnimationFrame(() =>
                  (
                    mesa.current?.querySelector<HTMLElement>('.rc-paso-v[data-estado="abierto"] .btn-primario') ??
                    filaSeguir.current?.querySelector<HTMLElement>(".rc-pie-sigue button, .rc-pie-sigue a") ??
                    mesa.current?.querySelector<HTMLElement>('[data-guia="recepcion.pasar-a-cerrar"]')
                  )?.focus(),
                );
              }}
              observacion={
                <AnotarObservacion
                  despachoId={detalle.id}
                  lineaId={lineasDeEsto[0]?.linea?.id ?? null}
                  nombre={parada.modelo ? parada.modelo.nombre : grupo.principal.categoria ? grupo.principal.categoria.nombre.toLowerCase() : "prendas"}
                  responsable={responsable}
                  onAnotada={(o) => setObservaciones((ya) => [...ya, o])}
                />
              }
              observaciones={<ObservacionesAnotadas observaciones={deLasLineas(observaciones, lineasDeEsto.map((l) => l.linea?.id ?? null))} />}
              onEditarNombre={() => setHoja({ tipo: "editar", parada: parada.clave })}
              onCorregirLinea={catalogo && lineasParaCorregir(parada) ? () => setHoja({ tipo: "corregir", parada: parada.clave }) : undefined}
              // Las dañadas se anotan por talla y color, dentro de la hoja de tallas: solo donde esa hoja se puede abrir.
              onDanada={
                tarjeta && tarjeta !== "espera" && tarjeta !== "nueva" && tarjeta !== "en-stock"
                  ? () => {
                      setModos((ms) => ({ ...ms, [parada.clave]: "ahora" }));
                      setHoja({ tipo: "repartir", parada: parada.clave, danadas: true });
                    }
                  : undefined
              }
              onOtraPrenda={
                sepDeLaParada
                  ? () => void cambiarDePrenda(parada, sepDeLaParada)
                  : parada.modelo && !parada.modelo.productoId && parada.modelo.contadas > 0
                    ? () => setHoja({ tipo: "existe", grupo: grupo.clave, nueva: { cantidad: parada.modelo?.contadas ?? 0, descripcion: parada.modelo?.nombre ?? "", porDefecto: !!parada.modelo?.porDefecto, nota: parada.modelo?.nota ?? null }, parada: parada.clave })
                    : undefined
              }
              notaDeAlgo={
                !parada.modelo
                  ? null
                  : tarjeta === "espera"
                    ? null // La tarjeta de tallas, justo arriba, ya dice «Primero cuenta cuántas llegaron»: no se repite (cambio 3 de /formidable).
                    : tarjeta === "nueva"
                      ? "Las dañadas se anotan por talla y color: primero crea la prenda."
                      : tarjeta === "en-stock"
                        ? "Ya entró al stock: lo dañado se anota desde Existencias."
                        : null
              }
              identificar={<PrendasDeLaPlaca parada={parada} onSeparado={(s) => escribirSeparado(grupo, s)} onQuitarSueltas={() => aplicar(repartirTotal(grupo, minimoDelGrupo(grupo)))} />}
              crearEsElBoton={tarjeta === "nueva" && !nuevaParaDespues}
              // Con pasos, «Dejar para después» va en el pie del paso, junto a la flecha de volver (Felipe 2026-12-21).
              onDejarParaDespues={pasosDeLaParada && tarjeta === "nueva" && !nuevaParaDespues ? () => elegirModo(parada, "despues") : undefined}
              tallas={
                parada.modelo && tarjeta ? (
                  <TarjetaDeTallas
                    estado={tarjeta}
                    contadas={parada.modelo.contadas - parada.modelo.enStock}
                    repartidas={repartidas}
                    variantes={tarjeta === "por-revisar" && tablaDeLaParada && prendaDeLaParada ? variantesDeConteo(tablaDeLaParada.conteo, prendaDeLaParada) : (sepDeLaParada?.variantes ?? null)}
                    colores={catalogo?.colores ?? []}
                    esperaTabla={!!tablas[parada.clave]?.sinGuardar}
                    onAbrir={() => elegirModo(parada, "ahora")}
                    onModo={(m) => elegirModo(parada, m)}
                    // Lo que volvió de corregir y nadie tocó se lleva desde la tabla, mirándolo; nunca de un toque desde la tarjeta.
                    despues={tallasDeVuelta ? undefined : tablaDeLaParada?.porRevisar ? null : botonLlevar("tarjeta")}
                    nuevaParaDespues={nuevaParaDespues}
                    dejarEnElPie={!!pasosDeLaParada}
                    soloMover={moverSinCambiar(sepDeLaParada?.productoId)}
                  />
                ) : null
              }
            />
          )}
        </section>
      </div>

      <IslaDelEnvio
        cifras={cifras}
        sinAviso={sinAviso}
        todoContado={todoContado}
        listaAbierta={listaEnHoja}
        onLista={() => setListaEnHoja(true)}
        cierre={<BotonCerrarConteo peso={principal === "cerrar" ? "primario" : "fantasma"} puedeCerrar={puedeCerrar} motivos={motivosNoCierra} onCerrar={onCerrar} onIrALoQueFalta={() => guia.faltan[0] && guia.ir(guia.faltan[0].id)} />}
      />
      {listaEnHoja && (
        <HojaDeLaLista
          titulo={sinAviso ? "Lo que llegó" : "Categorías del envío"}
          cuantos={`${conMiles(paradasDelEnvio.filter((p) => p.modelo).length)} ${paradasDelEnvio.filter((p) => p.modelo).length === 1 ? "modelo" : "modelos"}`}
          onCerrar={() => setListaEnHoja(false)}
        >
          {listaDelEnvio(true)}
        </HojaDeLaLista>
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

      {hoja?.tipo === "modelo" && (
        <NuevoModelo
          categoriaFija={categoriaDelModelo?.categoria ?? null}
          categorias={todas}
          grupos={grupos}
          sinAviso={sinAviso}
          catalogo={catalogo}
          proveedores={proveedores}
          proveedoresDirectorio={proveedoresDirectorio}
          responsable={responsable}
          onProveedorNuevo={onProveedorNuevo}
          onMarcaNueva={onMarcaNueva}
          errorDelGuardado={errores["extra:0"] ?? null}
          onCrear={crearModelo}
          marcaAnterior={marcaAnterior}
          onIrA={(p) => {
            elegir(p);
            if (!paradaContada(p) && conMouse()) setEscribirAlCerrar(p.clave);
          }}
          onCerrar={() => setHoja(null)}
        />
      )}

      {hoja?.tipo === "tallas" && grupoDeHoja?.principal.categoria && (
        <HojaTallas
          key={hoja.prenda?.productoId ?? "elegir"}
          prenda={hoja.prenda}
          vieneDeCorregir={hoja.vieneDeCorregir}
          categoria={grupoDeHoja.principal.categoria}
          marca={marcaDeLinea(grupoDeHoja.principal)}
          colores={catalogo?.colores ?? []}
          variantes={hoja.original.productoId === hoja.prenda?.productoId ? hoja.original.variantes : null}
          sugeridas={hoja.original.cantidad}
          textoListo="Listo"
          onListo={(prenda, variantes) => {
            escribirSeparado(grupoDeHoja, ponerTallas(grupoDeHoja.separado, hoja.original.productoId, prenda, variantes));
            // Lo de la tabla ya no vale: manda lo que se guardó.
            setTablas((t) => {
              const copia = { ...t };
              delete copia[hoja.parada];
              return copia;
            });
            setHoja(null);
          }}
          onAbrirHoja={(modo, prenda) => setHoja({ tipo: "prenda", grupo: hoja.grupo, original: hoja.original, modo, prenda, parada: hoja.parada, tabla: false })}
          onCerrar={() => setHoja(null)}
        />
      )}

      {paradaDeRepartir && parada?.modelo && grupo && sepDeLaParada && paradaDeRepartir === parada.clave && (
        <HojaRepartir
          nombre={parada.modelo.nombre}
          onCerrar={() => setHoja(null)}
          // Mientras se agrega debajo, la × pregunta por las fotos sin guardar, y el pie es el de agregar: «Llevar al stock» vuelve al terminar.
          antesDeCerrar={agregandoEnTabla ? (cerrar) => (guardiaDeAgregar.current ? guardiaDeAgregar.current(cerrar) : cerrar()) : undefined}
          pie={agregandoEnTabla ? undefined : botonLlevar("hoja")}
          vuelve={correccionDeRepartir ? fraseDeLaTabla(correccionDeRepartir.que, correccionDeRepartir.lineas) : undefined}
        >
          <TallasDeLaPlaca
            prenda={prendaDeLaParada}
            cargar={async () => !!(await leerPrenda(grupo, sepDeLaParada.productoId, sepDeLaParada.nombre))}
            coloresCatalogo={catalogo?.colores ?? []}
            contadas={sepDeLaParada.cantidad}
            traerALaVista
            conDanadas={hoja?.tipo === "repartir" && !!hoja.danadas}
            borrador={tablaDeLaParada}
            onCambiar={(t) => prendaDeLaParada && cambiarTabla(parada.clave, prendaDeLaParada, t)}
            soloMover={moverSinCambiar(sepDeLaParada.productoId)}
            onDejarSuma={(n) => escribirEnParada(parada, n + (parada.modelo?.enStock ?? 0))}
            onCrear={(pedidas) => setHoja({ tipo: "prenda", grupo: grupo.clave, original: sepDeLaParada, modo: "agregar", prenda: prendaDeLaParada, parada: parada.clave, tabla: true, pedidas, enTabla: tablaDeLaParada ? marcasDeLaTabla(tablaDeLaParada) : undefined })}
            agregando={!!agregandoEnTabla}
          />
          {/* «Agregar talla o color» (Felipe 2026-12-07, cara A de la maqueta): se abre debajo de la tabla, en esta misma hoja. */}
          {agregandoEnTabla && grupoDeHoja?.principal.categoria && lineaDeHoja && (
            <HojaPrendaBajoDemanda
              key={`${agregandoEnTabla.pedidas?.tallaId ?? ""}|${agregandoEnTabla.pedidas?.colorCodigo ?? ""}`}
              dentroDeOtraHoja
              onGuardia={(pedir) => {
                guardiaDeAgregar.current = pedir;
              }}
              destino={{ ...destinoDe(detalle, lineaDeHoja, "agregar", agregandoEnTabla.prenda, proveedores.length, sinAviso), pedidas: agregandoEnTabla.pedidas, enTabla: agregandoEnTabla.enTabla }}
              categoria={categoriaDeHoja}
              colores={catalogo?.colores ?? []}
              vocabulario={catalogo?.vocabulario ?? null}
              responsable={responsable}
              onCostoEscrito={(productoId, costoTexto) => onCostoDePrenda?.(lineaDeHoja.clave, productoId, costoTexto)}
              veCosto={!(sinAviso && !lineaDeHoja.linea && !veDinero)}
              onListo={(prenda, marcas) => volverATabla(agregandoEnTabla.parada, grupoDeHoja, agregandoEnTabla.prenda, prenda, agregandoEnTabla.enTabla, marcas)}
              onUsarExistente={async () => false}
              onCerrar={() => setHoja({ tipo: "repartir", parada: agregandoEnTabla.parada })}
            />
          )}
        </HojaRepartir>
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
      {hoja?.tipo === "llevar-corregido" && parada?.modelo && hoja.parada === parada.clave && botonLlevar("corregido")}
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

      {hoja?.tipo === "existe" && grupoDeHoja?.principal.categoria && (
        <YaExisteLaPrenda
          foto={vistaDeLaFoto(tomadas.get(hoja.parada))}
          categoria={grupoDeHoja.principal.categoria}
          marca={marcaDeLinea(grupoDeHoja.principal)}
          nombre={hoja.nueva.porDefecto ? null : hoja.nueva.descripcion}
          cantidad={hoja.nueva.cantidad}
          costo={null}
          // El costo no se muestra en la cabecera (queda `null`), pero ordena la galería: solo si es uno solo.
          precio={precioExiste}
          proveedorIds={grupoDeHoja.principal.proveedor ? [grupoDeHoja.principal.proveedor.id] : []}
          enLaLista={enLaListaExiste}
          costoParaOrdenar={costoExiste && costoExiste.desde === costoExiste.hasta ? costoExiste.desde : null}
          comoCorregirMarca="Si la marca anotada está mal, quita este modelo y agrégalo de nuevo con su marca."
          onUsar={(prenda) => prendaDeLaNueva(grupoDeHoja, hoja.parada, hoja.nueva.descripcion, prenda)}
          onCrear={() => setHoja({ ...hoja, tipo: "crear" })}
          onCerrar={() => setHoja(null)}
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

      {hoja?.tipo === "crear" && grupoDeHoja?.principal.categoria && lineaDeHoja && (
        <HojaPrendaBajoDemanda
          // Lo escrito al contar ya llena la hoja, igual que con «Crear ahora» de «Para después». Un nombre provisional («Blusa 1») no: aquí se le pone el de verdad.
          destino={{ ...destinoDe(detalle, lineaDeHoja, "nueva", null, proveedores.length, sinAviso), nombreEscrito: hoja.nueva.porDefecto ? null : hoja.nueva.descripcion, nota: hoja.nueva.nota, descripcionOrden: sinAviso ? null : (lineaDeHoja.linea?.descripcion ?? null) }}
          categoria={categoriaDeHoja}
          colores={catalogo?.colores ?? []}
          vocabulario={catalogo?.vocabulario ?? null}
          responsable={responsable}
          onListo={(prenda) => prendaDeLaNueva(grupoDeHoja, hoja.parada, hoja.nueva.descripcion, prenda)}
          fotosIniciales={fotosDeLaParada(hoja.parada)}
          onFotoContada={(foto, en) => ponerFoto(hoja.parada, foto, en)}
          anterior={creadas.anteriorDe(grupoDeHoja.principal.categoria.id)}
          onRecordar={creadas.recordar}
          onCostoEscrito={(productoId, costoTexto) => onCostoDePrenda?.(lineaDeHoja.clave, productoId, costoTexto)}
          veCosto={!(sinAviso && !lineaDeHoja.linea && !veDinero)}
          onUsarExistente={async (productoId, nombre) => {
            if (!grupoDeHoja.principal.categoria) return false;
            const { prendas: halladas } = await buscarPrendasParaRecibir(grupoDeHoja.principal.categoria.id, marcaDeLinea(grupoDeHoja.principal).id, nombre);
            const hallada = halladas.find((x) => x.productoId === productoId);
            if (!hallada) return false;
            prendaDeLaNueva(grupoDeHoja, hoja.parada, hoja.nueva.descripcion, hallada);
            return true;
          }}
          onCerrar={() => setHoja(null)}
        />
      )}

      {hoja?.tipo === "prenda" && !hoja.tabla && grupoDeHoja?.principal.categoria && lineaDeHoja && (
        <HojaPrendaBajoDemanda
          destino={{ ...destinoDe(detalle, lineaDeHoja, hoja.modo, hoja.prenda, proveedores.length, sinAviso), pedidas: hoja.pedidas, enTabla: hoja.enTabla }}
          fotosIniciales={hoja.modo === "nueva" ? fotosDeLaParada(hoja.parada) : undefined}
          onFotoContada={(foto, en) => ponerFoto(hoja.parada, foto, en)}
          categoria={categoriaDeHoja}
          colores={catalogo?.colores ?? []}
          vocabulario={catalogo?.vocabulario ?? null}
          responsable={responsable}
          onCostoEscrito={(productoId, costoTexto) => onCostoDePrenda?.(lineaDeHoja.clave, productoId, costoTexto)}
          veCosto={!(sinAviso && !lineaDeHoja.linea && !veDinero)}
          onListo={(prenda, marcas) => {
            if (hoja.tabla) return volverATabla(hoja.parada, grupoDeHoja, hoja.prenda, prenda, hoja.enTabla, marcas);
            onPrendaVista(prenda);
            setHoja({ tipo: "tallas", grupo: hoja.grupo, original: hoja.original, prenda, parada: hoja.parada });
          }}
          onUsarExistente={async (productoId, nombre) => {
            if (!grupoDeHoja.principal.categoria) return false;
            const { prendas: halladas } = await buscarPrendasParaRecibir(grupoDeHoja.principal.categoria.id, marcaDeLinea(grupoDeHoja.principal).id, nombre);
            const hallada = halladas.find((x) => x.productoId === productoId);
            if (!hallada) return false;
            onPrendaVista(hallada);
            setHoja({ tipo: "tallas", grupo: hoja.grupo, original: hoja.original, prenda: hallada, parada: hoja.parada });
            return true;
          }}
          onCerrar={() => setHoja(hoja.tabla ? { tipo: "repartir", parada: hoja.parada } : null)}
        />
      )}
    </div>
  );
}

/** Lo que falta contar de lo que anotó Compras se pide al cerrar; lo agregado en 0 no: se descarta. */
function notaAlCerrar(faltanDeCompras: number, agregadosEnCero: number): string {
  if (faltanDeCompras > 0) return "Lo que falte por contar, al cerrar te lo va a pedir.";
  if (agregadosEnCero > 0) return "Lo que dejes en 0 no se guarda.";
  return "";
}

/** Cómo va el guardado de lo que se cuenta: guardando si alguna de sus líneas guarda, con error si alguna falló, guardado si todas lo están. */
function estadoDelGrupo(lineas: readonly LineaParaContar[], guardados: Readonly<Record<string, EstadoGuardado>>): EstadoGuardado | null {
  const e = lineas.map((l) => guardados[l.clave]);
  if (e.includes("guardando")) return "guardando";
  if (e.includes("error")) return "error";
  return e.includes("guardado") ? "guardado" : null;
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
