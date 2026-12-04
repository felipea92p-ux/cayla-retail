"use client";

import { useTiendasDeDestino } from "@/components/orden-pagina/CambiarPlanYDatosModal";
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { avisar } from "@/components/ui/Avisos";
import { CampoTexto, Boton, Interruptor, CampoSelect } from "@/components/ui/campos";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { Aviso } from "@/components/ui/Aviso";
import { campoEtiqueta } from "@/components/ui/Modal";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { fotoFormulario } from "@/lib/salida-sin-guardar";
import { leerOrdenCreada, type OrdenCreada } from "@/lib/ordenes-lista-reglas";
import { crearTokenDeOrden } from "@/lib/token-de-orden";
import {
  almacenDelNavegador,
  borrarBorrador,
  guardarBorrador,
  haceCuanto,
  leerBorradorGuardado,
  modeloDelBorrador,
  prendasDelBorrador,
  tieneTrabajo,
  type BorradorDeOrden,
  type FotoDelBorrador,
  type PartidaDeOrden,
} from "@/lib/borrador-orden";
import type { ModeloProducible, OpcionesNuevaOrden } from "@/lib/produccion";
import type { InsumoVista } from "@/lib/insumos";
import type { DecisionProduccion } from "@/lib/decision-produccion";
import type { Tolerado } from "@/lib/resultado";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { DIAS_OBJETIVO_PRODUCCION, cantidadesDeLaCurva, cantidadesInicialesDeNuevaOrden, sugerirCurva } from "@/lib/produccion-decision-reglas";
import { costoUnitario, precioParaMargen, problemaDeEntrega, semaforoMargen, TEXTO_SEMAFORO, type Semaforo } from "@/lib/produccion-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { ModeloNuevoCampos } from "@/components/ModeloNuevoCampos";
import { ElegirModelo, TarjetaModelo } from "@/components/orden-produccion/ElegirModelo";
import { AgregarColor, QuitarColor } from "@/components/orden-produccion/AgregarColor";
import { AgregarTallaModal } from "@/components/orden-produccion/AgregarTallaModal";
import { AgregarColorAlModeloModal } from "@/components/orden-produccion/AgregarColorAlModeloModal";
import { puedeAgregarColor, puedeAgregarTalla } from "@/lib/agregar-variantes-orden-reglas";
import { FichaOrden, type FilaGanancia } from "@/components/orden-produccion/FichaOrden";
import { ConsejoDeLaRed } from "@/components/orden-produccion/ConsejoDeLaRed";
import { FasesDeLaOrden } from "@/components/orden-produccion/FasesDeLaOrden";
import { useAltaDeProveedorServicio } from "@/components/orden-produccion/useAltaDeProveedorServicio";
import { FichaDeConsumoHoja } from "@/components/orden-produccion/FichaDeConsumoHoja";
import { TelaDeLaOrden, type ColorDeLaTela } from "@/components/orden-produccion/TelaDeLaOrden";
import { NivelDos } from "@/components/orden-produccion/NivelDos";
import { PasoDeLaOrden } from "@/components/orden-produccion/PasoDeLaOrden";
import { esDeNivelDos, nivelDosPideAbrirse, paresNivelDos } from "@/lib/orden-nivel-dos-reglas";
import { PASOS_DE_LA_ORDEN, ayudaDeCantidades, camposDelPaso, estadoDelPaso, type ClaveDePaso } from "@/lib/orden-pasos-reglas";
import { FASES, conProcesosDelModelo, costoServiciosEstimado, fasesIniciales, fasesParaRpc, listaDeTarifas, problemasFases, procesosParaRecordar, proveedoresQueSirven, serviciosConCosto, serviciosPorDefecto, type FaseBorrador, type FaseClave, type TarifaDeLista } from "@/lib/orden-fases-reglas";
import {
  aviosSugeridos,
  coloresDeLaOrden,
  consumoPorTallaSugerido,
  consumoSugerido,
  insumosParaRpc,
  ofertaDeAviosDelModelo,
  ofertaDeConsumoDelModelo,
  planDeFila,
  prendasDeLaFila,
  problemasTela,
  tallasDeLaFila,
  telasDeLaHoja,
  telasSugeridas,
  type InsumoDelTaller,
  type TelaBorrador,
} from "@/lib/orden-tela-reglas";
import { MatrizCantidades } from "@/components/alta-producto/MatrizCantidades";
import { frasesDelMolde, moldeDelModelo, tipoAlElegir, tipoElegidoAMano, urgentesDeLaRed, type OrdenParaMolde } from "@/lib/orden-modelo-reglas";
import { fechaDeEntregaPropuesta, pieDeLaEntrega, type DiasDelTaller } from "@/lib/orden-entrega-reglas";
import { cantidadesAlCambiarColores, lineasDeModeloExistente, tablaDeModeloExistente, tablaDeModeloNuevo } from "@/lib/orden-tabla-reglas";
import { sugerirNotaDeOrden } from "@/lib/sugerencias-orden-produccion";
import { categoriaDe } from "@/lib/categoria-de-prenda";
import { contarQueSeFabrica, detalleDeOrdenAbierta, faseDeAfuera, fechaCorta, fraseDelBorradorGuardado, gananciaPorPrenda, nombreDeLaFicha, partesDelCostoPorPrenda, soles, textoDeGanancia, textoSeVendeA } from "@/lib/orden-ficha-reglas";
import { filaConElTaller, type TasaDelTaller } from "@/lib/costo-con-taller-reglas";
import type { ColorAlta } from "@/lib/alta-producto";
import {
  TEXTO_FUNCION_AUSENTE,
  camposDeGuiaOrden,
  MAX_NOTA_ORDEN_BASE,
  celdasDelBorrador,
  leerErrorModeloNuevo,
  ordenarTallas,
  nombreDelModelo,
  paramsRpcModeloNuevo,
  precioDelBorrador,
  problemasDelModelo,
  cantidadDeCelda,
  resumenCantidades,
  tallasHabituales,
  type BorradorModelo,
  type ErrorModeloNuevo,
  type VocabularioModeloNuevo,
} from "@/lib/modelo-nuevo-reglas";

// Abrir una orden (`abrir_orden_produccion`, ADR-0400). Lo que se decide acá: qué modelo, cuántas por talla y color, qué fases lleva y quién hace
// cada una (el Taller o un servicio de afuera, con su tarifa congelada), y su tela (por color, con el consumo por prenda y los metros a pedir).
// Los tres montos tecleados de antes ya no existen: el costo estimado sale de la tela y de las tarifas, y el real se mide al cerrar.
//
// F5 (ADR-0133): para el líder, «Nueva orden» aconseja ANTES de abrir: la curva sugerida por talla y color (ritmo de venta y stock de TODA la red, con las
// mismas reglas de Inventario), si alcanza la tela y los avíos (con el consumo real medido de las órdenes cerradas del modelo, D-D) y cuánto costará cada
// prenda. Son consejos, no órdenes: las cantidades siguen siendo del líder. Sin datos, el formulario es el de siempre.
// Formidable H5 (2026-10-16): el consejo de la red ya no ocupa ~290 px antes de «Fases»: es UNA línea («La red sugiere 40 prendas · Usarla · ¿Por qué?») y lo difícil vive bajo ese «¿Por qué?»
// (`orden-produccion/ConsejoDeLaRed.tsx`, frases en `lib/nueva-orden-consejo-reglas.ts`). La cuenta, «Usarla» y el selector de días son los mismos de siempre; la hoja no se reordena.
//
// ADR-0361: el Taller crea modelos nuevos como parte normal de su trabajo (una Muestra desarrolla un modelo que todavía no existe), así que «Modelo nuevo» se
// arma ACÁ: nombre, categoría, tallas y colores del vocabulario y precio, y `abrir_produccion_con_modelo_nuevo` crea el modelo y abre la orden en UNA
// transacción y con UN token. El modelo nuevo se trata como cualquier otro: se arma un modelo VIRTUAL con las celdas del borrador y la matriz, el costo por
// prenda y el margen no saben la diferencia. Quien prefiera cargarlo completo (con fotos) lo crea en Productos y vuelve (`hrefAltaDesdeProduccion`).
// El margen y el semáforo los ve el líder aunque la lectura de la red falle, y un modelo sin precio lo dice.
// La guía de foco (ADR-0284) sale de `camposDeGuiaOrden`, que coincide con lo que la base rechaza (lo prueba `modelo-nuevo-reglas.test.ts`).
//
// ADR-0396 (A1, «el modelo primero»): la primera pregunta es QUÉ se fabrica y se contesta buscando (`ElegirModelo`: arriba los que se están acabando, para el líder; abajo
// «Crear un modelo nuevo»). Ya no hay dos selectores de pestañas (Tipo y Modelo): un modelo que existe es un lote, y se corrige con un interruptor que dice qué
// cambia. Un modelo nuevo NO trae tipo: la persona elige lote o muestra, y es lo primero que la guía pide (`tipoAlElegir`; ADR-0396, act. 2026-10-30: arrancaba
// como muestra y las 4 órdenes que se abrieron así eran lotes, ADR-0581). Lo que se manda a la base no cambia.
//
// ADR-0396 (A2, «la tabla única»): «cuántas por talla y color» se contesta con LA MISMA tabla de Nuevo producto (`MatrizCantidades`, en su modo `soloCantidades`), no con una matriz hecha a
// mano: una sola pieza para una sola pregunta. Enter y ↓ bajan por la talla, «Llenar todas con» repite un número, el gris de cada celda es lo que sugiere la red, y en un modelo nuevo
// cada color elegido es una fila con su «×» y «+ Agregar color» suma otra. Lo que se manda a la base NO cambia: `lib/orden-tabla-reglas.ts` arma la tabla desde las mismas celdas y las mismas
// líneas de siempre, y `lib/orden-carga-util.test.ts` lo fija con los números de antes.
//
// ADR-0396 (A3, «la hoja ancha con ficha viva»): el formulario es una rejilla de dos paneles dentro del propio `<form>` (era una hoja de ~1080 px; desde ADR-0509 vive en la página y los dos paneles salen cuando su marco mide 880 px o más): el pedido a la izquierda y, a la derecha y siempre a la vista,
// la ficha de la orden (`FichaOrden`: la prenda, cuántas son, a cuánto se vende, para cuándo, y debajo lo que la cierra). La ficha es presentacional; el formulario sigue dueño de los números, de
// los controles de cierre (lo que falta, el responsable, el aviso de nombre repetido, Cancelar y «Abrir orden») y del envío. Ya no hay pie pegado: lo que tapaba al responsable.
//
// El token de idempotencia (`lib/token-de-orden.ts`) vive con el formulario: si el Taller pierde la red a mitad del clic y reintenta, la base devuelve la misma orden en vez de abrir dos.
// Mismo mecanismo que `registrar_venta` (p_token). Se renueva cuando la base confirma una orden: el formulario ya no se desmonta al guardar por fuerza (ADR-0509).
//
// Producción más clara (Felipe 2026-11-26, maqueta `docs/maquetas/produccion-resumen-2026-11/`): lo mismo de siempre va en TRES PASOS numerados a la vista (`PasoDeLaOrden`):
// 1 «Qué se fabrica» (el modelo y el tipo de orden), 2 «Cuántas, por talla y color» (lo que piden las ventas en una línea y la tabla) y 3 «Fases, tela y entrega» (`NivelDos`, plegado).
// Cada título dice cómo va su paso con lo que la guía de foco ya sabe (`lib/orden-pasos-reglas.ts`); no hay reglas nuevas. El tipo se llama «Para vender» (antes «Lote de producción»)
// y «Muestra»; lo que explicaba cada cosa a la vista pasó al «?» de su paso; ningún dato va separado por un punto medio; y la ficha dice la ganancia de cada prenda en soles.
// No cambia qué se guarda, qué se valida ni los borradores.
//
// El MARCO (ADR-0509): el formulario no sabe dónde vive. Hasta ADR-0509 era una hoja de 1080 px que tapaba la lista; hoy vive en la página de Órdenes (`ordenes-lista/MarcoDePagina`).
// El marco recibe el cuerpo y la salida sin guardar (`antesDeCerrar`: la pregunta «¿Salir sin guardar?» que corre antes de descartar lo escrito).

type Tipo = "produccion" | "muestra";
const OPCIONES_TIPO = [
  { clave: "produccion", etiqueta: "Para vender" },
  { clave: "muestra", etiqueta: "Muestra" },
];

/** «existe» sin `productoId` = todavía no se eligió (se muestra el buscador); «nuevo» = se está creando uno. */
type ModoModelo = "existe" | "nuevo";

// La RPC es nueva (migración 20261014154000) y los tipos generados no la conocen: se llama por su nombre, como las de Órdenes de insumos.
const RPC_ABRIR_ORDEN = "abrir_orden_produccion";
/** ADR-0551: lo que se elige de ojales y botones al abrir la orden se recuerda en el modelo (migración 20261028053000). */
/** Lo que el modelo lleva de cada proceso (ADR-0570, actividad 5; reemplaza a `guardar_ojales_botones_modelo`). */
const RPC_GUARDAR_PROCESO_MODELO = "guardar_proceso_modelo";
// Los costos ya no se teclean (ADR-0400): a la función de hoy le viajan en cero y la base los deriva.
const SIN_COSTOS = { tela: "", avios: "", maquila: "" };

/** El color de «Ganancia por prenda» es el del semáforo de siempre, y su palabra («Gana», «Al filo», «Margen bajo») queda para quien no ve el color. */
const TONO_SEMAFORO: Record<Semaforo["tono"], Pick<FilaGanancia, "tono" | "dice">> = {
  gana: { tono: "verde", dice: TEXTO_SEMAFORO.gana },
  filo: { tono: "ambar", dice: TEXTO_SEMAFORO.filo },
  pierde: { tono: "rojo", dice: TEXTO_SEMAFORO.pierde },
};

/** El bloque de fases como nace (ADR-0551, ADR-0570): con lo que el modelo dijo de cada proceso, y con Ploteo y Corte afuera solo si ya hay a quién mandarlos (un proveedor activo con precio vigente). */
function fasesDeArranqueDe(opciones: OpcionesNuevaOrden | null, hoy: string, delModelo: Readonly<Record<FaseClave, boolean>> | null): FaseBorrador[] {
  if (!opciones) return fasesIniciales({ delModelo: delModelo ?? undefined });
  return fasesIniciales({ delModelo: delModelo ?? undefined, servicios: serviciosPorDefecto(opciones.proveedores, listaDeTarifas(opciones.proveedores), hoy) }, opciones.procesos);
}

/** Dónde vive el formulario: recibe el cuerpo (el `<form>` y el aviso de salida) y cómo preguntar «¿Salir sin guardar?» antes de descartarlo. */
export type MarcoDeLaOrden = ComponentType<{ onClose: () => void; antesDeCerrar: (cerrar: () => void) => void; children: ReactNode }>;

export function NuevaOrdenProduccionForm({
  tallerId,
  modelos,
  decision,
  productoInicialId = null,
  sugeridaInicial = false,
  tipoInicial = "produccion",
  puedeEditarCatalogo = false,
  vocabulario = null,
  abiertas,
  recientes = [],
  historialDeMoldes = null,
  tasaDelTaller = null,
  diasDelTaller = null,
  opciones = null,
  insumos = [],
  hoy,
  partida = null,
  onCreada,
  onOtra,
  onRetomar,
  marco,
  onClose: cerrarMarco,
}: {
  tallerId: string;
  modelos: ModeloProducible[];
  /** Solo el líder recibe la decisión; `null` = el formulario de siempre. */
  decision: Tolerado<DecisionProduccion> | null;
  /** Modelo que llega elegido desde el Resumen; si no existe, se usa el primero. */
  productoInicialId?: string | null;
  /** Llegó desde «Abrir orden sugerida» del Resumen: la matriz abre ya con la cantidad sugerida por la red (la misma que dijo la tarjeta). Solo para el modelo pedido y una orden de producción. */
  sugeridaInicial?: boolean;
  /** Con qué tipo se abre (al volver de crear un modelo nuevo se conserva el que la persona había elegido). */
  tipoInicial?: Tipo;
  /** Puede crear el modelo que falta y agregarle tallas o colores (`fn_puede_editar_catalogo`); si no, ve a quién pedírselo. */
  puedeEditarCatalogo?: boolean;
  /** Tallas, colores y categorías que ofrece «Modelo nuevo» (dato secundario: si no se pudo leer, «Modelo nuevo» lo dice y el resto sigue igual). */
  vocabulario?: Tolerado<VocabularioModeloNuevo> | null;
  /** Cuántas órdenes en proceso tiene cada modelo («1 orden abierta» en la lista). */
  abiertas?: ReadonlyMap<string, number>;
  /** Los modelos de las últimas órdenes, la más reciente primero. */
  recientes?: readonly string[];
  /** El historial de órdenes del Taller: de él se deduce si el modelo ya tiene molde. `null` si no se pudo leer (la hoja pregunta). */
  historialDeMoldes?: readonly OrdenParaMolde[] | null;
  /** La tasa del Taller por prenda (ADR-0732): la ficha suma «Con el Taller» debajo de «Cuesta hacerla». `null` si la cuenta no la ve (no es líder). */
  tasaDelTaller?: TasaDelTaller | null;
  /** Lo que tarda de verdad el Taller, de la apertura al guardado (ADR-0730, paso 2): con eso se propone la fecha de entrega. `null`: sin propuesta. */
  diasDelTaller?: DiasDelTaller | null;
  /** Lo que la hoja ofrece elegir (ADR-0400): servicios con su lista de precios, consumo por modelo, tela comprometida. Secundario: sin esto, fases en el Taller y sin tela. */
  opciones?: Tolerado<OpcionesNuevaOrden> | null;
  /** Telas y avíos del Taller con su saldo (la misma lectura de Insumos). */
  insumos?: InsumoVista[];
  /** `aaaa-mm-dd` de Lima: la tarifa vigente y las fechas prometidas se juzgan contra hoy. */
  hoy: string;
  /** De dónde arranca cuando no es en blanco (ADR-0509): un borrador que se retoma o lo que deja «crear otra orden» (tipo, fases y modelo). La lista cambia su `key` para que el formulario nazca de nuevo con esto. */
  partida?: PartidaDeOrden | null;
  /** Se abrió la orden (ADR-0509): la lista salta a la pestaña donde quedó y la marca. Solo si la base devolvió su número. `seguiraAbierta`: la persona pidió «crear otra», así que la lista no se la lleva de la vista. */
  onCreada?: (orden: OrdenCreada & { esMuestra: boolean; seguiraAbierta: boolean }) => void;
  /** «Crear otra orden después de esta»: la lista vuelve a armar el formulario con esta partida. */
  onOtra: (partida: PartidaDeOrden) => void;
  /** «Retomarla»: la persona eligió un modelo que ya tenía un borrador y quiere seguir con él. */
  onRetomar: (borrador: BorradorDeOrden) => void;
  /** Dónde vive el formulario (ADR-0509): hoy, la página de Órdenes (`MarcoDePagina`). */
  marco: MarcoDeLaOrden;
  onClose: () => void;
}) {
  const router = useRouter();
  const [token] = useState(() => crearTokenDeOrden());
  // Lo que trae una partida (un borrador retomado, o lo que deja «crear otra»); el resto nace como siempre. El formulario nace de nuevo con cada partida (la lista cambia su `key`), así que se lee una sola vez.
  const inicio = partida?.foto ?? null;
  // El tipo con que arranca: lote si el modelo existe; ninguno si es nuevo. Lo que la persona ya eligió —un `?tipo=muestra` de la URL al volver de Nuevo producto, o lo que
  // trae la partida— no se pisa (`aMano`).
  const tipoAMano = useRef(tipoElegidoAMano({ partida: inicio, otraDespues: partida?.otraDespues === true, tipoInicial: tipoInicial ?? null }));
  const [tipo, setTipo] = useState<Tipo | null>(() =>
    tipoAlElegir({
      eleccion: (inicio?.modoModelo ?? (modelos.length === 0 ? "nuevo" : "existe")) === "nuevo" ? "nuevo" : "existente",
      tipoActual: inicio ? (inicio.tipo ?? null) : (tipoInicial ?? null),
      aMano: tipoAMano.current,
    })
  );
  // Sin modelo elegido (`""`) se ve el buscador: ya no se preselecciona «el primero» (ADR-0396).
  const [productoId, setProductoId] = useState(inicio?.productoId ?? modelos.find((m) => m.productoId === productoInicialId)?.productoId ?? "");
  // Con `sugeridaInicial` la matriz nace llena, en el estado inicial y no en un efecto: lo que trae la sugerencia es el PUNTO DE PARTIDA (`fotoAlAbrir`), así que cerrar sin tocar nada no pregunta
  // «¿salir sin guardar?». Solo si el modelo pedido existe (nunca se llena el primero de la lista por error), si es una orden de producción (la muestra se hace aparte) y si la red respondió.
  const [cantidades, setCantidades] = useState<Record<string, string>>(
    () => inicio?.cantidades ?? cantidadesInicialesDeNuevaOrden({ sugerida: sugeridaInicial, tipo: tipoInicial, productoInicialId, modelos, datos: decision?.datos ?? null })
  );
  // Modelo nuevo (ADR-0361): sin modelos en el catálogo, el primero nace acá.
  const [modoModelo, setModoModelo] = useState<ModoModelo>(inicio?.modoModelo ?? (modelos.length === 0 ? "nuevo" : "existe"));
  const [nombreNuevo, setNombreNuevo] = useState(inicio?.nombreNuevo ?? "");
  const [categoriaNuevaId, setCategoriaNuevaId] = useState(inicio?.categoriaNuevaId ?? "");
  const [tallasNuevas, setTallasNuevas] = useState<string[]>(inicio?.tallasNuevas ?? []);
  const [coloresNuevos, setColoresNuevos] = useState<string[]>(inicio?.coloresNuevos ?? []);
  const coloresAhora = useRef<string[]>(inicio?.coloresNuevos ?? []);
  const [coloresCreados, setColoresCreados] = useState<ColorAlta[]>([]);
  const [precioNuevo, setPrecioNuevo] = useState(inicio?.precioNuevo ?? "");
  // La base dijo «ya existe un modelo así» (o «casi igual»): se muestra con lo que se puede hacer, no como un error cualquiera.
  const [choque, setChoque] = useState<Extract<ErrorModeloNuevo, { tipo: "nombre_duplicado" | "nombre_casi_igual" }> | null>(null);
  // ADR-0400: las fases (quién hace cada una) y la tela de la orden reemplazan a los tres montos tecleados. Nacen válidas: la espina en el Taller, sin tela.
  // ADR-0551: Ojales y botones nace prendido si el modelo ya dijo que los lleva; Ploteo y Corte nacen afuera si hay a quién mandarlos. Un borrador retomado conserva lo que tenía.
  const [fases, setFases] = useState<FaseBorrador[]>(() => inicio?.fases ?? fasesDeArranqueDe(opciones?.datos ?? null, hoy, productoInicialId ? (opciones?.datos?.procesosDelModelo[productoInicialId] ?? null) : null));
  // Lo que la persona eligió de tela (null = no tocó nada: manda la sugerencia). Las filas que se ven se DERIVAN de la sugerencia más esto, sin efectos.
  const [telasManual, setTelasManual] = useState<TelaBorrador[] | null>(inicio?.telasManual ?? null);
  // «Dejar este consumo como el del modelo»: apagado de fábrica; solo vale si el modelo ya dice otra cosa y quien abre edita el catálogo (`ofertaConsumo`).
  const [fijarConsumo, setFijarConsumo] = useState(false);
  const [fijarAvios, setFijarAvios] = useState(false);
  const [fichaAbierta, setFichaAbierta] = useState(false);
  const [fechaEntrega, setFechaEntrega] = useState(inicio?.fechaEntrega ?? "");
  // La fecha de entrega propuesta (ADR-0730, decisión 5): hoy más lo que tarda el Taller, solo en una orden para vender (una muestra es otra cosa).
  // `fechaEntrega` vacío = la persona no la tocó: manda la propuesta, que se recalcula si el borrador se retoma otro día. Se puede cambiar, no quitar.
  const propuestaDeEntrega = tipo === "produccion" && diasDelTaller ? fechaDeEntregaPropuesta(hoy, diasDelTaller) : "";
  const entregaEfectiva = fechaEntrega || propuestaDeEntrega;
  const [nota, setNota] = useState(inicio?.nota ?? "");
  // Lo que la orden dice de sí misma (ADR-0614, P-28, P-34 y P-35). Todo opcional: nada de esto frena abrirla.
  const [motivoOrden, setMotivoOrden] = useState("");
  const [tiendaDestinoId, setTiendaDestinoId] = useState("");
  const [urgente, setUrgente] = useState(false);
  const [muestraAprobadaPor, setMuestraAprobadaPor] = useState("");
  const tiendas = useTiendasDeDestino();
  const [cargando, setCargando] = useState(false);
  // Dos clics en el mismo ciclo del navegador leen el MISMO `cargando` (falso) y enviaban dos llamadas (/chaos DC-01, 2026-10-10): la base las resolvía con el
  // token (1 modelo, 1 orden), pero la pantalla no debe depender de eso. Una marca síncrona corta la segunda.
  const enVuelo = useRef(false);
  const frenoCantidades = useRef<() => boolean>(null);
  // Responsable (ADR-0161/0162): la orden la abre quien se elige en el combo (lista del Taller, la sede activa).
  const responsable = useResponsable();
  const [diasObjetivo, setDiasObjetivo] = useState<number>(DIAS_OBJETIVO_PRODUCCION);

  const modeloExistente = useMemo(() => modelos.find((m) => m.productoId === productoId) ?? null, [modelos, productoId]);

  // Elegido el modelo, el cursor pasa a la primera celda de la tabla: el campo donde se buscaba desaparece (la lista se vuelve una tarjeta) y, sin esto, el cursor quedaba en
  // el aire y la guía de foco seguía diciendo «Sigue aquí» en Modelo (retiene la luz mientras la persona «está» en un campo). Sin desplazar la hoja.
  // Con un modelo que ya llega elegido (desde el Resumen) la hoja todavía se está pintando cuando corre este efecto: se reintenta unos cuadros hasta que la tabla exista.
  useEffect(() => {
    if (!productoId) return;
    let cuadros = 0;
    let id = 0;
    const poner = () => {
      const celda = document.querySelector<HTMLInputElement>('[data-guia="prod-orden-nueva.matriz"] input:not([data-sin-cursor])');
      if (celda) celda.focus({ preventScroll: true });
      else if (cuadros++ < 20) id = window.requestAnimationFrame(poner);
    };
    poner();
    return () => window.cancelAnimationFrame(id);
  }, [productoId]);

  // ----- Modelo nuevo: el borrador, sus celdas y un modelo VIRTUAL para que la matriz, el costo por prenda y el margen lo traten como a cualquier otro -----
  const esNuevo = modoModelo === "nuevo";
  // «¿Ya tienen el molde?»: con historial se deduce; sin él (no se pudo leer) se pregunta, como con un modelo sin historia.
  const frase = useMemo(
    () => frasesDelMolde({ tipo, esNuevo, molde: historialDeMoldes ? moldeDelModelo(historialDeMoldes, productoId) : { estado: "sin_lectura" } }),
    [tipo, esNuevo, historialDeMoldes, productoId],
  );
  const vocab = vocabulario?.datos ?? null;
  const categoriaNueva = useMemo(() => vocab?.categorias.find((cat) => cat.id === categoriaNuevaId) ?? null, [vocab, categoriaNuevaId]);
  // «+ Talla» de un modelo que ya existe (2026-10-31): las tallas que le faltan son las de SU categoría, y la base decide de verdad (`agregar_variantes_a_modelo`).
  const [tallaAbierta, setTallaAbierta] = useState(false);
  const [colorAbierto, setColorAbierto] = useState(false);
  // Al cerrar una de las dos hojas el foco vuelve al botón que la abrió (sin `Dialog.Trigger`, Radix no sabe cuál era: /chaos 2026-10-31).
  const botonTallaRef = useRef<HTMLButtonElement>(null);
  const botonColorRef = useRef<HTMLButtonElement>(null);
  const categoriaDelModelo = useMemo(() => vocab?.categorias.find((cat) => cat.id === modeloExistente?.categoriaId) ?? null, [vocab, modeloExistente]);
  const puedeTalla = useMemo(
    () => (modeloExistente ? puedeAgregarTalla({ puedeEditarCatalogo, categoria: categoriaDelModelo, variantes: modeloExistente.variantes, desactivadas: modeloExistente.desactivadas }) : null),
    [modeloExistente, puedeEditarCatalogo, categoriaDelModelo]
  );
  const puedeColor = useMemo(
    () => (modeloExistente ? puedeAgregarColor({ puedeEditarCatalogo, hayColores: (vocab?.colores.length ?? 0) > 0, variantes: modeloExistente.variantes }) : null),
    [modeloExistente, puedeEditarCatalogo, vocab]
  );
  const coloresDisponibles = useMemo<ColorAlta[]>(() => {
    const vistos = new Set<string>();
    return [...(vocab?.colores ?? []), ...coloresCreados].filter((col) => !vistos.has(col.codigo) && vistos.add(col.codigo));
  }, [vocab, coloresCreados]);
  const borrador = useMemo<BorradorModelo>(
    () => ({ nombre: nombreNuevo, categoria: categoriaNueva, tallaIds: tallasNuevas, colorCodigos: coloresNuevos, precio: precioNuevo, esMuestra: tipo === null ? null : tipo === "muestra", cantidades }),
    [nombreNuevo, categoriaNueva, tallasNuevas, coloresNuevos, precioNuevo, tipo, cantidades]
  );
  const celdasNuevas = useMemo(() => celdasDelBorrador(borrador, coloresDisponibles), [borrador, coloresDisponibles]);
  const resumenNuevo = useMemo(() => resumenCantidades(borrador, celdasNuevas), [borrador, celdasNuevas]);
  const modeloVirtual = useMemo<ModeloProducible | null>(() => {
    if (!esNuevo) return null;
    const precioBorrador = precioDelBorrador(borrador);
    return {
      productoId: "__nuevo",
      referencia: nombreDelModelo(borrador) || "Modelo nuevo",
      categoria: categoriaNueva?.nombre ?? null,
      categoriaId: categoriaNueva?.id ?? null,
      variantes: celdasNuevas.map((celda) => {
        const color = coloresDisponibles.find((col) => col.codigo === celda.color);
        return {
          varianteId: celda.clave,
          sku: "",
          talla: categoriaNueva?.tallas.find((t) => t.id === celda.tallaId)?.valor ?? null,
          color: color?.nombre ?? null,
          colorHex: color?.hex ?? null,
          colorCodigo: color?.codigo ?? null,
          precio: Number.isFinite(precioBorrador) ? precioBorrador : 0,
        };
      }),
    };
  }, [esNuevo, borrador, categoriaNueva, celdasNuevas, coloresDisponibles]);
  const modelo = esNuevo ? modeloVirtual : modeloExistente;
  // Sin categoría y sin tallas no hay matriz que dibujar (la celda única «Sin color» de un borrador vacío confundiría): se explica qué falta.
  const mostrarMatriz = !esNuevo || (categoriaNueva !== null && ordenarTallas(categoriaNueva, tallasNuevas).length > 0);

  // La tabla color × talla (una fila por color, una columna por talla, y en cada celda cuántas van). Solo existen las celdas que el catálogo ya tiene como variante — Producción
  // no inventa tallas ni colores (decisión con Felipe, 2026-09-15: las variantes nacen en Productos, con su código y su precio, nunca al vuelo desde una orden; en V1 sí pasaba y
  // dejaba colores duplicados y prendas sin precio): una combinación que el modelo no tiene sale rayada. En un modelo nuevo las celdas son las del borrador (ADR-0361).
  const tabla = useMemo(
    () =>
      esNuevo
        ? tablaDeModeloNuevo({ celdas: celdasNuevas, categoria: categoriaNueva, tallaIds: tallasNuevas, colorCodigos: coloresNuevos, colores: coloresDisponibles })
        : tablaDeModeloExistente(modeloExistente?.variantes ?? []),
    [esNuevo, celdasNuevas, categoriaNueva, tallasNuevas, coloresNuevos, coloresDisponibles, modeloExistente]
  );
  const variantePorId = useMemo(() => new Map((modeloExistente?.variantes ?? []).map((v) => [v.varianteId, v] as const)), [modeloExistente]);

  const lineas = esNuevo ? [] : lineasDeModeloExistente(modelo?.variantes ?? [], cantidades);
  // Un modelo nuevo lee las cantidades como las lee la base (enteros de 0 a 9999); uno existente, como siempre.
  const total = esNuevo ? resumenNuevo.total : lineas.reduce((s, l) => s + l.cantidad, 0);
  // ----- Fases y tela de la orden (ADR-0400) -----
  const opcionesDatos = opciones?.datos ?? null;
  const proveedoresDelDirectorio = useMemo(() => proveedoresQueSirven(opcionesDatos?.proveedores ?? []), [opcionesDatos]);
  // Quien hace el corte o la costura y todavía no está en el directorio se registra aquí mismo (sin tarifas: la suya se escribe en la fase).
  const altaProveedor = useAltaDeProveedorServicio(proveedoresDelDirectorio, (n) => ({ ...n, tarifas: [] }));
  const proveedoresServicio = altaProveedor.proveedores;
  const listaDePrecios = useMemo<TarifaDeLista[]>(() => listaDeTarifas(opcionesDatos?.proveedores ?? []), [opcionesDatos]);
  // Lo que el modelo elegido dijo de ojales y botones: `undefined` sin modelo que exista, `null` si nadie lo ha preguntado (ADR-0551).
  const ojalesDelModelo: boolean | null | undefined = esNuevo || !productoId ? undefined : (opcionesDatos?.ojalesBotones[productoId] ?? null);
  // El punto de partida del bloque de fases con ESTE modelo: lo que la persona no tocó no cuenta como trabajo ni como cambio (elegir el modelo no es llenar la orden).
  // Lo que el modelo elegido dijo de cada proceso (ADR-0570): `null` sin modelo que exista o si nunca contestó nada.
  const procesosDelModelo = esNuevo || !productoId ? null : (opcionesDatos?.procesosDelModelo[productoId] ?? null);
  const catalogo = opcionesDatos?.procesos ?? FASES;
  // «Recordar en la ficha»: lo elegido de cada proceso se guarda en el modelo al abrir la orden (prendida de fábrica, como se recordaban los ojales).
  const [recordarEnLaFicha, setRecordarEnLaFicha] = useState(true);
  const fasesDeArranque = useMemo(() => fasesDeArranqueDe(opcionesDatos, hoy, procesosDelModelo), [opcionesDatos, hoy, procesosDelModelo]);
  const insumosDelTaller = useMemo<InsumoDelTaller[]>(
    () => insumos.map((i) => ({ id: i.id, nombre: i.nombre, tipo: i.tipo, unidad: i.unidad, tejidoId: i.tejidoId, colorCodigo: i.colorCodigo, saldo: i.saldo, mermaPct: i.merma, archivado: false })),
    [insumos]
  );
  // Los colores que la orden fabrica, con cuántas prendas: de las variantes (modelo que existe) o de las celdas del borrador (modelo nuevo).
  const lineasDeColor = useMemo(
    () =>
      esNuevo
        ? celdasNuevas.map((c) => ({ colorCodigo: c.color ?? null, cantidad: cantidadDeCelda(borrador, c.clave) ?? 0, talla: categoriaNueva?.tallas.find((t) => t.id === c.tallaId)?.valor ?? null }))
        : lineas.map((l) => ({ colorCodigo: variantePorId.get(l.variante_id)?.colorCodigo ?? null, cantidad: l.cantidad, talla: variantePorId.get(l.variante_id)?.talla ?? null })),
    // `lineas` se rearma en cada render; lo que de verdad lo mueve es `cantidades`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [esNuevo, celdasNuevas, borrador, cantidades, variantePorId, categoriaNueva]
  );
  const coloresOrden = useMemo(() => coloresDeLaOrden(lineasDeColor), [lineasDeColor]);
  const coloresDeLaTela = useMemo<ColorDeLaTela[]>(
    () =>
      coloresOrden.map((c) => {
        const deVariante = modeloExistente?.variantes.find((v) => v.colorCodigo === c.colorCodigo);
        const deVocab = coloresDisponibles.find((col) => col.codigo === c.colorCodigo);
        return {
          codigo: c.colorCodigo,
          nombre: c.colorCodigo === null ? "Sin color" : (deVariante?.color ?? deVocab?.nombre ?? c.colorCodigo),
          hex: deVariante?.colorHex ?? deVocab?.hex ?? null,
          prendas: c.cantidad,
          tallas: c.tallas,
        };
      }),
    [coloresOrden, modeloExistente, coloresDisponibles]
  );
  const consumoDeclarado = !esNuevo && modeloExistente ? (opcionesDatos?.consumos[modeloExistente.productoId] ?? null) : null;
  const tejidoId = !esNuevo ? (modeloExistente?.tejidoId ?? null) : null;
  // La tela sugerida sigue al modelo y a los colores; si la persona ya tocó la tela, cada color conserva lo elegido y los colores nuevos entran sugeridos.
  const consumoDeclaradoTexto = consumoSugerido(consumoDeclarado);
  const telasSugeridasAhora = useMemo(
    () => telasSugeridas({ tejidoId, colores: coloresOrden, insumos: insumosDelTaller, consumo: consumoDeclaradoTexto, porTalla: consumoPorTallaSugerido(consumoDeclarado) }),
    [tejidoId, coloresOrden, insumosDelTaller, consumoDeclaradoTexto, consumoDeclarado]
  );
  const telasTocadas = telasManual !== null;
  // Los avíos que el modelo ya tiene (ADR-0513): se proponen solos mientras la persona no toque la tela, y quedan como suyos en cuanto toca.
  const aviosDelModelo = useMemo(() => (!esNuevo && modeloExistente ? (opcionesDatos?.aviosModelo[modeloExistente.productoId] ?? []) : []), [esNuevo, modeloExistente, opcionesDatos]);
  const aviosSugeridosAhora = useMemo(() => aviosSugeridos({ avios: aviosDelModelo, colores: coloresOrden, insumos: insumosDelTaller }), [aviosDelModelo, coloresOrden, insumosDelTaller]);
  const telas = useMemo<TelaBorrador[]>(
    () => telasDeLaHoja({ sugeridas: telasSugeridasAhora, manual: telasManual, insumos: insumosDelTaller, avios: aviosSugeridosAhora }),
    [telasManual, telasSugeridasAhora, insumosDelTaller, aviosSugeridosAhora]
  );
  // Lo elegido del estante, para el resumen del paso 3: las telas por su nombre y los avíos contados aparte.
  const materialesElegidos = useMemo(() => {
    const nombres: string[] = [];
    let avios = 0;
    for (const t of telas) {
      if (t.insumoId === null) continue;
      const insumo = insumosDelTaller.find((i) => i.id === t.insumoId);
      if (insumo?.tipo === "avio") avios += 1;
      else nombres.push(insumo?.nombre ?? "Elegida");
    }
    return { telas: nombres, avios };
  }, [telas, insumosDelTaller]);
  const problemasDeFases = useMemo(() => problemasFases(fases, { hoy, proveedores: proveedoresServicio, lista: listaDePrecios, catalogo, totalPrendas: total }), [fases, hoy, proveedoresServicio, listaDePrecios, catalogo, total]);
  const problemasDeTela = useMemo(() => problemasTela(telas, { insumos: insumosDelTaller, colores: coloresOrden }), [telas, insumosDelTaller, coloresOrden]);
  const ofertaConsumo = useMemo(() => ofertaDeConsumoDelModelo(telas, insumosDelTaller, consumoDeclarado, coloresOrden), [telas, insumosDelTaller, consumoDeclarado, coloresOrden]);
  const fijarElConsumo = fijarConsumo && !esNuevo && ofertaConsumo.tipo === "corregir" && puedeEditarCatalogo;
  const ofertaAvios = useMemo(() => ofertaDeAviosDelModelo(telas, insumosDelTaller, aviosDelModelo), [telas, insumosDelTaller, aviosDelModelo]);
  const fijarLosAvios = fijarAvios && !esNuevo && ofertaAvios.tipo === "corregir" && puedeEditarCatalogo;
  // Los costos ya no se teclean: la tela sale de los metros a pedir × el costo del lote que se usaría (solo quien ve costos), y los servicios de la tarifa congelada.
  const conCostos = decision !== null;
  const costoPorMetro = useMemo(
    () =>
      new Map(
        insumos.flatMap((i) => {
          const lote = i.lotes.find((l) => l.saldo > 0 && l.costoUnitario !== null);
          return lote ? [[i.id, lote.costoUnitario as number] as const] : [];
        })
      ),
    [insumos]
  );
  const comprometido = useMemo(() => new Map(Object.entries(opcionesDatos?.comprometido ?? {})), [opcionesDatos]);
  const enCamino = useMemo(() => new Map(Object.entries(opcionesDatos?.enCamino ?? {})), [opcionesDatos]);
  const costoTelaEstimado = conCostos
    ? telas.reduce((suma, t) => {
        if (!t.insumoId) return suma;
        const i = insumosDelTaller.find((x) => x.id === t.insumoId);
        const prendas = prendasDeLaFila(t.colorCodigo, coloresDeLaTela);
        const plan = i ? planDeFila(t, tallasDeLaFila(t.colorCodigo, coloresOrden), prendas, i.mermaPct) : null;
        return suma + (plan ?? 0) * (costoPorMetro.get(t.insumoId) ?? 0);
      }, 0)
    : 0;
  const costoServicios = costoServiciosEstimado(fases, total, listaDePrecios, hoy) ?? 0;
  const costoTotal = costoTelaEstimado + costoServicios;
  // Como lo calcula la base (`producciones.costo_unitario`): costos ÷ prendas, a 2 decimales. Una sola fórmula en `produccion-reglas.ts`.
  const unitario = costoUnitario(costoTelaEstimado, 0, costoServicios, total);
  // El mismo costo por prenda, partido en lo que lo forma (la tela y cada servicio de afuera): suma EXACTAMENTE `unitario`. La ficha lo lista cuando hay dos partes o más;
  // con una sola, lo que sale afuera sigue diciéndose en su línea «Afuera» (quién la hace).
  const serviciosDeLaOrden = serviciosConCosto(fases, total, listaDePrecios, hoy, proveedoresServicio, catalogo);
  const partesDelCosto = partesDelCostoPorPrenda({
    totalPrendas: total,
    porPrenda: unitario,
    partes: [{ clave: "tela", nombre: "Tela", detalle: null, costo: costoTelaEstimado }, ...serviciosDeLaOrden.map((s) => ({ clave: s.clave, nombre: s.nombre, detalle: s.proveedor, costo: s.costo }))],
  });
  const serviciosSinListar = partesDelCosto.length > 1 ? serviciosDeLaOrden.filter((s) => s.costo <= 0) : serviciosDeLaOrden;
  const precio = Math.max(0, ...(modelo?.variantes ?? []).map((v) => v.precio));

  // ----- La decisión (solo líder) -----
  const datos = decision?.datos ?? null;
  // «Se están acabando»: los MISMOS modelos que el Resumen sugiere abrir (`filasPorModelo`); quien no ve la red no trae datos y la lista sale sin ese grupo.
  const urgentes = useMemo(() => (datos ? urgentesDeLaRed({ modelos, demanda: datos.demanda, enProduccion: datos.enProduccion }) : new Map<string, { dias: number }>()), [datos, modelos]);
  const demandaPorVariante = useMemo(() => new Map((datos?.demanda ?? []).map((d) => [d.varianteId, d])), [datos]);
  const enProduccion = useMemo(() => new Map(Object.entries(datos?.enProduccion ?? {})), [datos]);
  const curva = useMemo(() => sugerirCurva(modelo?.variantes ?? [], demandaPorVariante, enProduccion, diasObjetivo), [modelo, demandaPorVariante, enProduccion, diasObjetivo]);
  // El motor de demanda (ADR-0347) se compara con la curva de arriba sobre el MISMO disponible: solo cambia el ritmo.
  const disponibleDeVariante = useMemo(
    () => (id: string) => curva.porVariante.get(id)?.disponible ?? (enProduccion.get(id) ?? 0),
    [curva, enProduccion]
  );
  // El margen es del líder (`decision` solo le llega a él), con o sin lectura de la red: si la red falla, el margen no se esconde.
  const verMargen = decision !== null;
  // El margen se mide con el precio propio MÁS BAJO de una tienda, si lo hay (ADR-0370); `precio` (el de la grilla) es el que se dice en «se vende a».
  const precioMasBajo = modelo?.precioMasBajo ?? null;
  const semaforo = semaforoMargen(precioParaMargen({ precioVenta: precio, precioMasBajo }), unitario);
  // Lo que deja cada prenda, en soles, con el MISMO precio que pinta el semáforo: el número y su color nunca se contradicen.
  const ganancia = gananciaPorPrenda(precioParaMargen({ precioVenta: precio, precioMasBajo }), unitario);
  // «Con el Taller» (ADR-0732, decisión 1): el costo de hacerla más la tasa del Taller, al lado; el costo y la ganancia de arriba no cambian.
  const conTaller = filaConElTaller({ estimado: total > 0 && unitario > 0 ? unitario : null, real: null }, tasaDelTaller);

  // ----- La ficha viva (A3): solo se arman los textos; los números son los de arriba -----
  const hayModelo = modeloExistente !== null || esNuevo;
  const prendaDeLaFicha = esNuevo ? { prefijo: categoriaNueva?.prefijo, familia: categoriaNueva?.familia, categoria: categoriaNueva?.nombre } : categoriaDe(modeloExistente);
  const colorDeLaFicha = esNuevo ? (coloresDisponibles.find((c) => c.codigo === coloresNuevos[0])?.hex ?? null) : (modeloExistente?.variantes.find((v) => v.colorHex)?.colorHex ?? null);
  const nombreDeLaFichaVista = nombreDeLaFicha({ esNuevo, hayModelo: modeloExistente !== null, nombre: esNuevo ? nombreDelModelo(borrador) : (modeloExistente?.referencia ?? "") });

  // La guía de foco (ADR-0284): qué está hecho, qué sigue y qué falta. Sale de la misma validación que apaga el botón.
  const guia = useGuiaCampos(
    camposDeGuiaOrden({
      esNuevo,
      hayModelo: modeloExistente !== null,
      borrador,
      celdas: celdasNuevas,
      totalExistente: total,
      fases: { falta: problemasDeFases[0]?.texto ?? null },
      tela: { falta: problemasDeTela[0]?.texto ?? null, elegida: telas.some((t) => t.insumoId !== null) },
    }),
    // Ya no vive en una hoja que se desplaza sola: la guía lleva el campo a la vista de la ventana, sin taparlo (la cabecera y la barra de abajo cuentan).
    { enModal: false }
  );

  // «¿Salir sin guardar?» (2026-09-28; /chaos NAV-04, 2026-10-10). Escape, el clic fuera y «Cancelar» cerraban la hoja y TODO lo escrito (nombre, tallas, colores, la matriz
  // de cantidades) se perdía sin avisar. Mismo hook que «Registrar gasto». Escape, el clic fuera y la ✕ preguntan por `antesDeCerrar` y NO por `onClose` (que corre después de animar la salida: con «Seguir editando» la hoja quedaba invisible y la pantalla sin responder; /pantalla 2026-10-13, `lib/hojas-salida-sin-guardar.test.ts`). La foto cuenta el TRABAJO (lo escrito y lo elegido para el modelo nuevo), no el tipo, el modo ni el modelo de la
  // lista: abrir la hoja y mirar «Modelo nuevo» no es nada que perder. Guardar bien cierra directo.
  // La tela sugerida por el sistema no cuenta como trabajo (entra sola al elegir el modelo): solo lo que la persona tocó.
  // Las fases tal como nacen con ESTE modelo (Ojales y botones prendido si el modelo los lleva, Ploteo y Corte afuera si hay a quién) no son trabajo: se leen como las de fábrica.
  const fasesSinTocar = JSON.stringify(fases) === JSON.stringify(fasesDeArranque);
  const fasesDeLaFoto = fasesSinTocar ? fasesIniciales() : fases;
  const fotoActual = fotoFormulario({ nombreNuevo, categoriaNuevaId, tallasNuevas, coloresNuevos, precioNuevo, cantidades, fases: fasesDeLaFoto, telas: telasTocadas ? telas : null, fechaEntrega, nota });
  // Un borrador que se retoma cuenta como trabajo desde el primer instante (`""` nunca es igual a una foto): cerrarlo pregunta y, si la persona confirma, lo descarta.
  const [fotoAlAbrir] = useState(() => (partida?.deBorrador ? "" : fotoActual));
  const hayCambios = fotoActual !== fotoAlAbrir;

  // ----- El borrador (ADR-0509): lo escrito sobrevive a salir de la pantalla -----
  // Cada cambio con trabajo se guarda en el navegador, por Taller y por modelo (`lib/borrador-orden.ts`: nunca lanza). Mientras SE GUARDÓ, salir por el menú o por «atrás» ya no pregunta: no se pierde nada, y la lista
  // lo ofrece al volver. Solo «Cancelar» pregunta, porque cancelar sí descarta. Si no se pudo guardar (ventana privada, disco lleno) o todavía no hay modelo al que atarlo, la guardia es la de siempre.
  const fotoDelBorrador = useMemo<FotoDelBorrador>(
    () => ({ tipo, modoModelo, productoId, nombreNuevo, categoriaNuevaId, tallasNuevas, coloresNuevos, precioNuevo, cantidades, fases, telasManual, fechaEntrega, nota }),
    [tipo, modoModelo, productoId, nombreNuevo, categoriaNuevaId, tallasNuevas, coloresNuevos, precioNuevo, cantidades, fases, telasManual, fechaEntrega, nota]
  );
  const claveDeModelo = modeloDelBorrador(fotoDelBorrador);
  const [almacenSirve, setAlmacenSirve] = useState(true);
  // El borrador viejo del modelo que se acaba de elegir, a la espera de que la persona decida (retomarlo o descartarlo): mientras tanto NO se pisa.
  const [oferta, setOferta] = useState<BorradorDeOrden | null>(null);
  // Los borradores que ESTE formulario guardó: son los únicos que descarta al cancelar o al abrir la orden.
  const guardadoPara = useRef(new Set<string>());
  useEffect(() => {
    if (oferta || !claveDeModelo) return;
    const almacen = almacenDelNavegador();
    if (hayCambios && tieneTrabajo(fotoDelBorrador, fasesDeArranque)) {
      const quedo = guardarBorrador(almacen, tallerId, fotoDelBorrador, new Date(), fasesDeArranque);
      if (quedo) guardadoPara.current.add(claveDeModelo);
      if (quedo === almacenSirve) return;
      // Solo cuando el almacén cambia de estado (casi nunca): la pantalla se entera en el siguiente ciclo, no dentro del efecto.
      const aviso = window.setTimeout(() => setAlmacenSirve(quedo), 0);
      return () => window.clearTimeout(aviso);
    }
    // Lo escrito se borró todo: el borrador que este formulario había guardado ya no tiene qué conservar.
    if (!tieneTrabajo(fotoDelBorrador, fasesDeArranque) && guardadoPara.current.has(claveDeModelo)) {
      borrarBorrador(almacen, tallerId, claveDeModelo);
      guardadoPara.current.delete(claveDeModelo);
    }
  }, [oferta, claveDeModelo, hayCambios, fotoDelBorrador, fasesDeArranque, tallerId, almacenSirve]);
  const guardado = claveDeModelo !== null && almacenSirve && oferta === null;
  const avisoSalida = useSalidaSinGuardar(hayCambios, "Llenaste parte de esta orden y todavía no se abrió. Si cierras ahora, se pierde lo que llenaste.", { soloAlCerrar: guardado });
  const [otraDespues, setOtraDespues] = useState(partida?.otraDespues ?? false);
  // El nivel 2 (ADR-0509): fases, tela, entrega y nota, plegados bajo una línea. Se abre a mano, o solo si algo adentro está mal (lo que está mal no se esconde) o si la guía de foco quiere
  // llevar al cursor a un campo de adentro. Una vez que algo lo abrió, se queda abierto mientras esté mal: cerrarlo con el problema a la vista no lo esconde.
  const [nivelDosAMano, setNivelDosAMano] = useState(false);
  const [nivelDosPidio, setNivelDosPidio] = useState(false);
  const nivelDosPide = nivelDosPideAbrirse({ problemasFases: problemasDeFases.length, problemasTela: problemasDeTela.length, entregaMala: problemaDeEntrega(entregaEfectiva, hoyLima()) });
  if (nivelDosPide && !nivelDosPidio) setNivelDosPidio(true);
  const nivelDosAbierto = nivelDosAMano || nivelDosPidio;
  // El paso 3 viene armado de fábrica: su título solo lleva el visto si la persona lo abrió alguna vez (regla 4 de la guía de foco).
  const [nivelDosVisto, setNivelDosVisto] = useState(false);
  if (nivelDosAbierto && !nivelDosVisto) setNivelDosVisto(true);
  /** Cómo va cada paso, con lo que la guía de foco ya sabe de sus campos: no agrega reglas. */
  const estadoDe = (paso: ClaveDePaso, visto = true) => estadoDelPaso(camposDelPaso(paso, esNuevo).map((id) => guia.estado(id)), visto);
  function cambiarNivelDos(abrir: boolean) {
    setNivelDosAMano(abrir);
    if (!abrir) setNivelDosPidio(false);
  }
  // «Falta: Fases…» lleva al campo: si está plegado, se abre primero (plegado, ni se ve ni se alcanza).
  const guiaDelPie = {
    ...guia,
    ir: (id: string) => {
      if (esDeNivelDos(id) && !nivelDosAbierto) {
        setNivelDosAMano(true);
        window.setTimeout(() => guia.ir(id), 120);
      } else guia.ir(id);
    },
  };
  /** Tras guardar: se retira la guardia ANTES de cerrar y de refrescar (juntos, Next podía volver a montar la pantalla de atrás: ver `useSalidaSinGuardar`). */
  function cerrarTrasGuardar() {
    // La base confirmó la orden: la siguiente es otra orden y lleva otro token (nunca se renueva tras un error o una respuesta perdida: ahí el reintento necesita el mismo).
    token.renovar();
    // La orden ya existe: el borrador que este formulario guardó sobra.
    descartarBorrador();
    const guardiaFuera = avisoSalida.retirarYa();
    // «Crear otra»: la lista arma el formulario de nuevo con el mismo tipo, las mismas fases y el mismo modelo (si ya existía), con las cantidades vacías.
    if (otraDespues) onOtra({ foto: { tipo, fases, ...(esNuevo ? {} : { productoId }) }, otraDespues: true });
    else onClose();
    void guardiaFuera.then(() => router.refresh());
  }
  /** Lo que este formulario guardó como borrador. Se llama al cancelar (con la pregunta ya hecha) y al abrir la orden; salir por el menú lo deja guardado. */
  function descartarBorrador() {
    const almacen = almacenDelNavegador();
    for (const clave of guardadoPara.current) borrarBorrador(almacen, tallerId, clave);
    guardadoPara.current.clear();
  }
  function onClose() {
    descartarBorrador();
    cerrarMarco();
  }
  /** Elegido un modelo (o «Crear un modelo nuevo»): si ya tenía un borrador, se ofrece retomarlo en vez de pisarlo en silencio. */
  function ofrecerBorrador(clave: string | null) {
    setOferta(clave ? leerBorradorGuardado(almacenDelNavegador(), tallerId, clave) : null);
  }
  function descartarOferta() {
    if (!oferta) return;
    const clave = modeloDelBorrador(oferta.foto);
    if (clave) {
      borrarBorrador(almacenDelNavegador(), tallerId, clave);
      guardadoPara.current.delete(clave);
    }
    setOferta(null);
  }
  /** Tras abrir la orden, el aviso dice cuál es y lleva a su página; la lista salta a donde quedó. Si la base no devolvió el número, el aviso es el de siempre: nunca se inventa uno. */
  function avisarCreada(texto: string, detalle: string, data: unknown) {
    const creada = leerOrdenCreada(data);
    avisar.exito(texto, { detalle, ...(creada ? { accion: { texto: `Ver ${creada.numeroTexto}`, onClick: () => router.push(creada.href) } } : {}) });
    if (creada) onCreada?.({ ...creada, esMuestra: tipo === "muestra", seguiraAbierta: otraDespues });
  }

  function usarCurva() {
    setCantidades(cantidadesDeLaCurva(curva));
  }

  // Las cantidades de un modelo nuevo van por celda del borrador y las de uno existente por variante: al cambiar de modelo o de modo no se arrastran.
  /** Elegir un modelo que ya existe (o `""` para volver al buscador). El tipo vuelve a «lote», salvo que la persona ya hubiera tocado el interruptor. */
  function elegirModelo(id: string) {
    setModoModelo("existe");
    setProductoId(id);
    setCantidades({});
    // Cada proceso opcional sigue a lo que dijo el modelo elegido (prendido si lo lleva; apagado si no, o si nadie lo ha dicho). Lo demás que se escribió en las fases se queda.
    setFases((f) => conProcesosDelModelo(f, id ? (opcionesDatos?.procesosDelModelo[id] ?? null) : null, catalogo));
    setChoque(null);
    setTipo((actual) => tipoAlElegir({ eleccion: "existente", tipoActual: actual, aMano: tipoAMano.current }));
    ofrecerBorrador(id || null);
  }
  /** «Crear un modelo nuevo»: lo escrito en el buscador pasa a ser su nombre, y la orden queda sin tipo hasta que la persona elija lote o muestra (salvo que ya lo hubiera elegido). */
  function crearModelo(nombre: string) {
    setModoModelo("nuevo");
    setProductoId("");
    setCantidades({});
    setFases((f) => conProcesosDelModelo(f, null, catalogo));
    setChoque(null);
    if (nombre) setNombreNuevo(nombre);
    setTipo((actual) => tipoAlElegir({ eleccion: "nuevo", tipoActual: actual, aMano: tipoAMano.current }));
    ofrecerBorrador("nuevo");
  }
  function cambiarTipo(clave: string) {
    tipoAMano.current = true;
    setTipo(clave === "muestra" ? "muestra" : "produccion");
  }
  function cambiarCategoria(id: string) {
    setCategoriaNuevaId(id);
    setTallasNuevas(tallasHabituales(vocab?.categorias.find((cat) => cat.id === id) ?? null));
    setCantidades({});
  }
  /** Cambia los colores del modelo nuevo y mueve lo escrito si pasa de «sin color» a un color (o al revés): sin eso, el primer color dejaba lo ya escrito en una celda que ya no existe.
   *  «Antes» se lee de un ref y no del render: dos clics en el mismo ciclo (doble clic en un círculo) no pueden partir del mismo punto. */
  function ponerColores(despues: string[]) {
    const antes = coloresAhora.current;
    coloresAhora.current = despues;
    setColoresNuevos(despues);
    const tallasQueSeVen = ordenarTallas(categoriaNueva, tallasNuevas);
    setCantidades((c) => cantidadesAlCambiarColores(c, tallasQueSeVen, antes, despues));
  }
  function alternarColor(codigo: string) {
    const antes = coloresAhora.current;
    ponerColores(antes.includes(codigo) ? antes.filter((x) => x !== codigo) : [...antes, codigo]);
  }
  /** El «×» de una fila. Con el teclado la fila donde estaba el foco desaparece: el cursor pasa a la primera celda (si no, Tab volvía al principio de la hoja). */
  function quitarColor(codigo: string, conTeclado: boolean) {
    alternarColor(codigo);
    if (conTeclado) window.requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-guia="prod-orden-nueva.matriz"] input:not([data-sin-cursor])')?.focus({ preventScroll: true }));
  }
  function colorCreado(color: ColorAlta) {
    setColoresCreados((prev) => (prev.some((x) => x.codigo === color.codigo) ? prev : [...prev, color]));
    if (!coloresAhora.current.includes(color.codigo)) ponerColores([...coloresAhora.current, color.codigo]);
  }
  /** «Ya existe un modelo con ese nombre»: se pasa a ese modelo (las cantidades se escriben otra vez: sus celdas son otras). */
  function usarExistente(id: string) {
    elegirModelo(id);
  }

  /** Modelo nuevo + orden en UNA llamada. `confirmoDistinto`: la persona dijo que un nombre casi igual es otro modelo de verdad. */
  async function abrirConModeloNuevo(confirmoDistinto: boolean) {
    const faltas = problemasDelModelo(borrador, celdasNuevas);
    if (faltas.length > 0) {
      avisar.error(faltas[0].texto);
      return;
    }
    // Una fase o una tela que la base rechazaría se dice antes de mandar (es lo mismo que apaga el botón y lo que dice la guía de foco).
    if (problemasDeFases.length > 0 || problemasDeTela.length > 0) {
      avisar.error(problemasDeFases[0]?.texto ?? problemasDeTela[0]?.texto ?? "");
      return;
    }
    // ADR-0415: la entrega es una promesa; no puede ser antes de hoy (la base dice lo mismo, `entrega_pasada`).
    const entregaMala = problemaDeEntrega(entregaEfectiva, hoyLima());
    if (entregaMala) {
      avisar.error(entregaMala);
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    setChoque(null);
    if (enVuelo.current) return;
    enVuelo.current = true;
    setCargando(true);
    let resultado;
    try {
      // La MISMA carga útil de siempre para `abrir_produccion_con_modelo_nuevo` (`paramsRpcModeloNuevo`, con los costos en cero), envuelta por la
      // RPC nueva que además escribe las fases y la tela en la misma transacción (ADR-0400).
      const p = paramsRpcModeloNuevo({ ubicacionId: tallerId, borrador, celdas: celdasNuevas, costos: SIN_COSTOS, fechaEntrega: entregaEfectiva, nota, confirmoDistinto, token: token.actual() });
      resultado = await firmar(
        createClient().rpc(RPC_ABRIR_ORDEN as never, {
          p_apertura: {
            modelo_nuevo: true,
            ubicacion_id: p.p_ubicacion_id,
            referencia: p.p_referencia,
            categoria_id: p.p_categoria_id,
            variantes: p.p_variantes,
            precio: p.p_precio,
            es_muestra: p.p_es_muestra,
            motivo_orden: motivoOrden || null,
            tienda_destino_id: tiendaDestinoId || null,
            urgente,
            muestra_aprobada_por: muestraAprobadaPor.trim() || null,
            fecha_entrega: p.p_fecha_entrega ?? null,
            nota: p.p_nota ?? null,
            confirmo_distinto: p.p_confirmo_distinto,
            token: p.p_token,
          },
          p_fases: fasesParaRpc(fases, listaDePrecios, hoy),
          p_insumos: insumosParaRpc(telas, coloresOrden),
        } as never),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      const lectura = leerErrorModeloNuevo(error);
      if (lectura.tipo === "nombre_duplicado" || lectura.tipo === "nombre_casi_igual") {
        setChoque(lectura);
        return;
      }
      // La base pudo guardar y la respuesta perderse: «No se guardó nada» sería mentira (/chaos RS-03). Se dice que no se sabe y se pide revisar antes de repetir.
      avisar.error(lectura.tipo === "funcion_ausente" ? TEXTO_FUNCION_AUSENTE : traducirError(error, "abrir la orden", { confirmarAntesDeRepetir: true }));
      return;
    }
    avisarCreada(`Orden de ${nombreDelModelo(borrador)} abierta`, detalleDeOrdenAbierta({ total: resumenNuevo.total, esMuestra: tipo === "muestra", esNuevo: true }), data);
    cerrarTrasGuardar();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Lo escrito en la tabla no valió: antes de seguir con lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (frenoCantidades.current?.()) return;
    if (esNuevo) {
      await abrirConModeloNuevo(false);
      return;
    }
    if (!modelo) {
      avisar.error("Elige el modelo que se va a producir.");
      return;
    }
    if (lineas.length === 0) {
      avisar.error("Indica cuántas prendas de al menos una talla o color.");
      return;
    }
    // Una fase o una tela que la base rechazaría se dice antes de mandar (es lo mismo que apaga el botón y lo que dice la guía de foco).
    if (problemasDeFases.length > 0 || problemasDeTela.length > 0) {
      avisar.error(problemasDeFases[0]?.texto ?? problemasDeTela[0]?.texto ?? "");
      return;
    }
    // ADR-0415: la entrega es una promesa; no puede ser antes de hoy (la base dice lo mismo, `entrega_pasada`).
    const entregaMala = problemaDeEntrega(entregaEfectiva, hoyLima());
    if (entregaMala) {
      avisar.error(entregaMala);
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    if (enVuelo.current) return;
    enVuelo.current = true;
    setCargando(true);
    let resultado;
    try {
      // Las MISMAS líneas de siempre (`lineasDeModeloExistente`) viajan dentro de `p_apertura` a `abrir_produccion`; la RPC nueva suma las fases y la tela.
      resultado = await firmar(
        createClient().rpc(RPC_ABRIR_ORDEN as never, {
          p_apertura: {
            ubicacion_id: tallerId,
            producto_id: modelo.productoId,
            lineas,
            es_muestra: tipo === "muestra",
            motivo_orden: motivoOrden || null,
            tienda_destino_id: tiendaDestinoId || null,
            urgente,
            muestra_aprobada_por: muestraAprobadaPor.trim() || null,
            fecha_entrega: entregaEfectiva || null,
            nota: nota.trim() || null,
            token: token.actual(),
            // Solo cuando se marcó a propósito: la base lo vuelve a comprobar (corregir lo que el modelo ya dice es de quien edita el catálogo).
            ...(fijarElConsumo ? { fijar_consumo_modelo: true } : {}),
            ...(fijarLosAvios ? { fijar_avios_modelo: true } : {}),
          },
          p_fases: fasesParaRpc(fases, listaDePrecios, hoy),
          p_insumos: insumosParaRpc(telas, coloresOrden),
        } as never),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      avisar.error(traducirError(error, "abrir la orden", { confirmarAntesDeRepetir: true }));
      return;
    }
    // ADR-0551 y ADR-0570: lo que se eligió de cada proceso se recuerda en el MODELO si la casilla está marcada. Es un hecho del modelo y no de la orden: la orden ya está abierta (el error de arriba ya salió), así que si esto falla no se pierde nada (la hoja volverá a preguntar).
    if (recordarEnLaFicha) void recordarProcesos(modelo.productoId);
    avisarCreada(`Orden de ${modelo.referencia} abierta`, detalleDeOrdenAbierta({ total, esMuestra: tipo === "muestra", esNuevo: false }), data);
    cerrarTrasGuardar();
  }

  async function recordarProcesos(idDelModelo: string) {
    const firma = responsable.firma();
    for (const { clave, lleva } of procesosParaRecordar(fases, opcionesDatos?.procesosDelModelo[idDelModelo] ?? null, catalogo)) {
      try {
        await firmar(createClient().rpc(RPC_GUARDAR_PROCESO_MODELO as never, { p_ubicacion_id: tallerId, p_producto_id: idDelModelo, p_clave: clave, p_lleva: lleva } as never), firma);
      } catch {
        // Sin respuesta (corte de red): el modelo queda como estaba y la próxima orden vuelve a sugerir lo de antes.
      }
    }
  }

  // Con un modelo nuevo el tipo es lo primero que pide la guía (no trae uno de fábrica) y lleva su título con su marca; con uno que existe nace «Para vender» y no es una falta: va
  // el interruptor solo, junto al modelo. A la vista queda, como mucho, una línea corta (`frase.corta`); la explicación completa (`frase.texto`) vive en el «?» del paso 1.
  const bloqueTipo = (
    <div data-guia="prod-orden-nueva.tipo" className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {esNuevo && <span className={campoEtiqueta}>{guia.etiqueta("tipo", "Tipo de orden")}</span>}
      <SegmentoDeslizante etiqueta="Tipo de orden" valor={tipo ?? ""} onCambio={cambiarTipo} opciones={OPCIONES_TIPO} />
      {frase.corta && <p className="text-detalle leading-snug text-secundario">{frase.corta}</p>}
    </div>
  );

  // «+ Talla» y «+ Color» van PEGADOS a la tabla (2026-10-31, Felipe): un «+» a la derecha de la última talla y otro debajo del último color, donde la persona los busca. Apagados
  // dicen por qué debajo de la tabla (en el celular no hay «title»).
  const botonDeLaTabla = (que: "Talla" | "Color", puede: boolean, abrir: () => void, anclaGuia?: boolean) => (
    <button
      ref={que === "Talla" ? botonTallaRef : botonColorRef}
      type="button"
      className="btn-cayla btn-secundario btn-chico"
      disabled={!puede || cargando}
      onClick={abrir}
      aria-label={que === "Talla" ? "Agregar una talla" : "Agregar un color"}
      data-guia={anclaGuia ? "prod-orden-nueva.talla-nueva-boton" : undefined}
    >
      <Plus className="h-3.5 w-3.5" aria-hidden />
      {que}
    </button>
  );
  const botonTalla = !esNuevo && modeloExistente && puedeTalla ? botonDeLaTabla("Talla", puedeTalla.puede, () => setTallaAbierta(true)) : undefined;
  const botonColor = !esNuevo && modeloExistente && puedeColor ? botonDeLaTabla("Color", puedeColor.puede, () => setColorAbierto(true), true) : undefined;
  const motivosSinAgregar = !esNuevo && puedeTalla && puedeColor ? [...new Set([puedeTalla, puedeColor].flatMap((p) => (p.puede ? [] : [p.motivo])))] : [];

  const Marco = marco;
  return (
    <Marco onClose={onClose} antesDeCerrar={avisoSalida.pedirAccion}>
      <form onSubmit={onSubmit} className="mt-3.5 grid gap-y-5 @min-[880px]:grid-cols-[minmax(0,1fr)_332px] @min-[880px]:items-start @min-[880px]:gap-x-8">
        <div className="min-w-0 space-y-3.5">
        {/* Paso 1 · El modelo primero (ADR-0396, A1): el buscador, o el modelo elegido con su tipo y «Cambiar modelo», o los campos del modelo nuevo. Con un modelo nuevo cada campo lleva su propio «Sigue». */}
        <PasoDeLaOrden numero={PASOS_DE_LA_ORDEN.modelo.numero} titulo={PASOS_DE_LA_ORDEN.modelo.titulo} estado={estadoDe("modelo")} conPalabra={!esNuevo} ayuda={hayModelo ? frase.texto : undefined}>
        <div data-guia="prod-orden-nueva.modelo" className="space-y-4">
          {!esNuevo && (
            <div className={modeloExistente ? "flex flex-wrap items-center gap-x-5 gap-y-3" : undefined}>
              <CampoGuiado id="modelo" guia={guia} className="min-w-0">
                {modeloExistente ? (
                  <TarjetaModelo modelo={modeloExistente} precio={Math.max(0, ...modeloExistente.variantes.map((v) => v.precio))} />
                ) : (
                  <ElegirModelo modelos={modelos} urgentes={urgentes} abiertas={abiertas ?? new Map()} recientes={recientes} onElegir={elegirModelo} onCrear={crearModelo} />
                )}
              </CampoGuiado>
              {modeloExistente && bloqueTipo}
              {modeloExistente && (
                <button type="button" onClick={() => elegirModelo("")} className="btn-cayla btn-secundario @max-[559px]:w-full @min-[560px]:ml-auto" data-guia="prod-orden-nueva.cambiar-modelo">
                  Cambiar modelo
                </button>
              )}
            </div>
          )}

          {oferta && (
            <Aviso
              tono="info"
              guia="prod-orden-nueva.oferta"
              titulo="Hay una orden a medias de este modelo"
              accion={
                <span className="flex flex-wrap gap-2">
                  <Boton type="button" peso="fantasma" onClick={() => onRetomar(oferta)}>
                    Retomarla
                  </Boton>
                  <Boton type="button" peso="peligro" onClick={descartarOferta}>
                    Descartarla
                  </Boton>
                </span>
              }
            >
              {fraseDelBorradorGuardado(haceCuanto(oferta.guardadoEn), prendasDelBorrador(oferta.foto))}
            </Aviso>
          )}

          {esNuevo && (
            <CampoGuiado id="tipo" guia={guia}>
              {bloqueTipo}
            </CampoGuiado>
          )}

          {esNuevo && (
            <ModeloNuevoCampos
              guia={guia}
              vocabulario={vocab}
              fallo={vocabulario?.fallo ?? null}
              nombre={nombreNuevo}
              onNombre={(v) => {
                setNombreNuevo(v);
                setChoque(null);
              }}
              categoria={categoriaNueva}
              onCategoria={cambiarCategoria}
              tallaIds={tallasNuevas}
              onTallas={setTallasNuevas}
              precio={precioNuevo}
              onPrecio={setPrecioNuevo}
              esMuestra={tipo === "muestra"}
              puedeEditarCatalogo={puedeEditarCatalogo}
              tipo={tipo}
              onElegirExistente={modelos.length > 0 ? () => elegirModelo("") : undefined}
            />
          )}
        </div>
        </PasoDeLaOrden>

        {/* Paso 2 · Cuántas: lo que piden las ventas en una línea (solo quien ve la red) y la tabla. Sin modelo todavía no hay tabla que llenar: el paso se ve, y dice qué espera. */}
        <PasoDeLaOrden
          numero={PASOS_DE_LA_ORDEN.cantidades.numero}
          titulo={PASOS_DE_LA_ORDEN.cantidades.titulo}
          estado={estadoDe("cantidades")}
          ayuda={modelo ? ayudaDeCantidades({ hayRayas: !esNuevo && tabla.excluidas.size > 0, conSugerencia: !esNuevo && datos !== null }) : undefined}
        >
        {modelo ? (
          <div className="space-y-4">
          {!esNuevo && decision?.fallo && (
            <Aviso tono="info" chico>
              {decision.fallo}
            </Aviso>
          )}

          {datos && modelo && !esNuevo && (
            <ConsejoDeLaRed
              curva={curva}
              modelo={modelo}
              demandaPorVariante={demandaPorVariante}
              enProduccion={enProduccion}
              diasObjetivo={diasObjetivo}
              onDias={setDiasObjetivo}
              onUsar={usarCurva}
              motor={datos.motor}
              disponible={disponibleDeVariante}
              onUsarMotor={setCantidades}
            />
          )}

          <div data-guia="prod-orden-nueva.matriz">
          <CampoGuiado id="cantidades" guia={guia} className="space-y-2">
            {mostrarMatriz ? (
              <>
                {esNuevo && vocab && <AgregarColor colores={coloresDisponibles} elegidos={coloresNuevos} onAlternar={alternarColor} onCreado={colorCreado} />}
                {/* La misma tabla de Nuevo producto (ADR-0396, A2). `key`: «Llenar todas con» arranca vacío al cambiar de modelo o de categoría (las cantidades también se vacían). */}
                <MatrizCantidades
                  key={esNuevo ? `nuevo-${categoriaNuevaId}` : productoId}
                  freno={frenoCantidades}
                  soloCantidades
                  teclado
                  celdas={tabla.celdas}
                  tallas={tabla.tallas}
                  colores={tabla.colores}
                  excluidas={tabla.excluidas}
                  cantidades={cantidades}
                  // Funcional a propósito: «Llenar todas con» llama a esto una vez por celda en el mismo ciclo, y cada llamada tiene que partir de lo que dejó la anterior.
                  onCantidad={(clave, valor) => setCantidades((c) => ({ ...c, [clave]: valor }))}
                  preguntaCelda="Cuántas prendas de"
                  fantasma={(clave) => String(curva.porVariante.get(clave)?.sugerido || 0)}
                  tituloDe={(clave) => [variantePorId.get(clave)?.sku, curva.porVariante.get(clave)?.motivo].filter(Boolean).join(": ") || undefined}
                  alFinalDeTallas={botonTalla}
                  alFinalDeColores={botonColor}
                  accionFila={esNuevo ? (color) => <QuitarColor doble nombre={color.nombre} onQuitar={(conTeclado) => quitarColor(color.codigo, conTeclado)} /> : undefined}
                />
              </>
            ) : (
              <Aviso tono="info" chico>
                Elige primero la categoría y las tallas.
              </Aviso>
            )}
            {/* Por qué «+ Talla» o «+ Color» están apagados: se dice a la vista porque en el celular no hay «title». La raya (—) de una combinación que el modelo no tiene se explica en el «?» del paso. */}
            {motivosSinAgregar.length > 0 && <p className="text-detalle text-secundario">{motivosSinAgregar.join(" ")}</p>}
          </CampoGuiado>
          </div>
          </div>
        ) : (
          <p className="text-detalle text-secundario">Elige primero el modelo.</p>
        )}
        </PasoDeLaOrden>
        {colorAbierto && modeloExistente && (
          <AgregarColorAlModeloModal
            tallerId={tallerId}
            productoId={modeloExistente.productoId}
            referencia={modeloExistente.referencia}
            colores={coloresDisponibles}
            variantes={modeloExistente.variantes}
            desactivadas={modeloExistente.desactivadas}
            alCerrarEnfocar={botonColorRef}
            onClose={() => setColorAbierto(false)}
          />
        )}
        {tallaAbierta && modeloExistente && (
          <AgregarTallaModal
            tallerId={tallerId}
            productoId={modeloExistente.productoId}
            referencia={modeloExistente.referencia}
            categoria={categoriaDelModelo}
            variantes={modeloExistente.variantes}
            desactivadas={modeloExistente.desactivadas}
            alCerrarEnfocar={botonTallaRef}
            onClose={() => setTallaAbierta(false)}
          />
        )}

        <NivelDos
          abierto={nivelDosAbierto}
          onCambio={cambiarNivelDos}
          estado={estadoDe("resto", nivelDosVisto)}
          resumen={paresNivelDos({ hayModelo: Boolean(modelo), fases, fasesDeSiempre: fasesSinTocar, telas: materialesElegidos.telas, avios: materialesElegidos.avios, entrega: fechaCorta(entregaEfectiva), nota })}
        >
        {modelo && (
          <>
            <FasesDeLaOrden fases={fases} onFases={setFases} proveedores={proveedoresServicio} tarifas={listaDePrecios} totalPrendas={total} hoy={hoy} guia={guia} problemas={problemasDeFases} ojalesDelModelo={ojalesDelModelo} onAgregarProveedor={altaProveedor.abrir} catalogo={catalogo} recordar={esNuevo || !productoId ? undefined : { marcada: recordarEnLaFicha, onCambio: () => setRecordarEnLaFicha((v) => !v) }} />
            <TelaDeLaOrden
              telas={telas}
              onTelas={setTelasManual}
              insumos={insumosDelTaller}
              tejidoId={tejidoId}
              tejidoNombre={!esNuevo ? (modeloExistente?.tejidoNombre ?? null) : null}
              colores={coloresDeLaTela}
              comprometido={comprometido}
              enCamino={enCamino}
              consumoDeclarado={consumoDeclarado}
              conCostos={conCostos}
              costoPorMetro={costoPorMetro}
              guia={guia}
              problemas={problemasDeTela}
              ofertaConsumo={ofertaConsumo}
              puedeCorregirConsumo={puedeEditarCatalogo}
              fijarConsumo={fijarElConsumo}
              ofertaAvios={ofertaAvios}
              puedeCorregirAvios={puedeEditarCatalogo}
              fijarAvios={fijarLosAvios}
              onFijarAvios={setFijarAvios}
              aviosDelModelo={aviosDelModelo.length}
              onAbrirFicha={!esNuevo && modeloExistente && opcionesDatos ? () => setFichaAbierta(true) : undefined}
              onFijarConsumo={setFijarConsumo}
            />
            {opciones?.fallo && (
              <Aviso tono="info" chico>
                {opciones.fallo}
              </Aviso>
            )}
          </>
        )}

        <div data-guia="prod-orden-nueva.datos" className="grid gap-4 sm:grid-cols-2">
          <CampoSelect etiqueta="¿Reposición o novedad?" pie="Opcional" valor={motivoOrden} onValor={setMotivoOrden} marcador="Sin decir" opciones={[{ valor: "reposicion", texto: "Reposición" }, { valor: "novedad", texto: "Novedad" }]} />
          <CampoSelect etiqueta="¿A qué tienda va?" pie="Opcional" valor={tiendaDestinoId} onValor={setTiendaDestinoId} marcador="Sin decir" opciones={tiendas} />
          <CampoTexto etiqueta="¿Quién aprobó la muestra?" pie="Opcional" value={muestraAprobadaPor} onChange={(e) => setMuestraAprobadaPor(e.target.value)} maxLength={120} />
          <Interruptor etiqueta="Es urgente" activo={urgente} onActivo={setUrgente} />
        </div>
        <div data-guia="prod-orden-nueva.entrega" className="grid gap-4 sm:grid-cols-2">
          <CampoTexto
            etiqueta="Fecha de entrega"
            pie={propuestaDeEntrega && diasDelTaller ? pieDeLaEntrega(diasDelTaller, fechaEntrega !== "" && fechaEntrega !== propuestaDeEntrega) : "Opcional"}
            type="date"
            min={hoyLima()}
            value={entregaEfectiva}
            onChange={(e) => setFechaEntrega(e.target.value)}
          />
          <CampoTexto etiqueta="Nota" pie="Opcional" value={nota} onChange={(e) => setNota(e.target.value)} placeholder={sugerirNotaDeOrden(tipo)} maxLength={MAX_NOTA_ORDEN_BASE} />
        </div>
        </NivelDos>

        </div>

        <FichaOrden
          prenda={prendaDeLaFicha}
          colorHex={colorDeLaFicha}
          nombre={nombreDeLaFichaVista.texto}
          nombreVacio={nombreDeLaFichaVista.vacio}
          esMuestra={tipo === null ? null : tipo === "muestra"}
          esNuevo={esNuevo}
          hayModelo={hayModelo}
          total={total}
          seFabrica={contarQueSeFabrica(tabla.celdas, tabla.excluidas, cantidades)}
          seVendeA={textoSeVendeA({ precio, esNuevo, esMuestra: tipo === "muestra" })}
          precioMasBajo={verMargen && precioMasBajo ? `${soles(precioMasBajo.precio)} en ${precioMasBajo.sede}` : null}
          costo={
            costoTotal > 0
              ? {
                  total: soles(costoTotal),
                  porPrenda: total > 0 ? soles(unitario) : null,
                  partes: partesDelCosto.map((p) => ({ clave: p.clave, nombre: p.nombre, detalle: p.detalle, valor: soles(p.porPrenda) })),
                  conTaller:
                    conTaller === null
                      ? null
                      : conTaller.forma === "falta"
                        ? { valor: conTaller.texto, ayuda: conTaller.ayuda }
                        : conTaller.estimado === null
                          ? null
                          : { valor: soles(conTaller.estimado), ayuda: conTaller.ayuda },
                }
              : null
          }
          afuera={serviciosSinListar.map((s) => faseDeAfuera(s))}
          ganancia={verMargen && semaforo && ganancia !== null ? { valor: textoDeGanancia(ganancia), ...TONO_SEMAFORO[semaforo.tono] } : null}
          entrega={fechaCorta(entregaEfectiva)}
          notaSinPrecio={
            modelo && !esNuevo && verMargen && precio <= 0 ? (
              <p className="text-detalle text-secundario">
                Sin precio no se puede calcular la ganancia.{" "}
                <Link href={`/productos/${modelo.productoId}/editar`} className="btn-enlace">
                  Ponle precio en Editar producto
                </Link>
                .
              </p>
            ) : null
          }
        >
          <div data-guia="prod-orden-nueva.cierre" className="space-y-3">
            <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
            <PieGuia guia={guiaDelPie} listo={responsable.listo ? "Todo listo para abrir la orden." : "Solo falta elegir quién abre la orden."} conFrase />

            {choque && (
              <Aviso
                tono="atencion"
                titulo={choque.tipo === "nombre_duplicado" ? "Ese modelo ya existe" : "Hay uno casi igual"}
                accion={
                  choque.tipo === "nombre_duplicado" ? (
                    choque.existenteId && modelos.some((m) => m.productoId === choque.existenteId) ? (
                      <Boton type="button" peso="fantasma" onClick={() => usarExistente(choque.existenteId as string)}>
                        Usar ese modelo
                      </Boton>
                    ) : null
                  ) : (
                    <Boton type="button" peso="fantasma" onClick={() => void abrirConModeloNuevo(true)} disabled={cargando}>
                      Es otro modelo, crearlo igual
                    </Boton>
                  )
                }
              >
                {choque.mensaje}
              </Aviso>
            )}

            <div data-guia="prod-orden-nueva.otra">
              <Interruptor
                activo={otraDespues}
                onActivo={setOtraDespues}
                etiqueta="Crear otra orden después de esta"
                pie={otraDespues ? (esNuevo ? "Con el mismo tipo y las mismas fases." : "Con el mismo modelo, tipo y fases.") : undefined}
                disabled={cargando}
              />
            </div>

            <div className="pie-acciones">
              <button type="button" onClick={() => avisoSalida.pedirAccion(onClose)} className="btn-cayla btn-secundario" data-guia="prod-orden-nueva.cancelar">
                Cancelar
              </button>
              <Boton
                peso="primario"
                cargando={cargando}
                textoCargando="Abriendo…"
                type="submit"
                disabled={cargando || !responsable.listo} confirma={guia}
                title={guia.frase ?? responsable.motivo ?? undefined}
                className={`flex-1 ${guia.claseConfirmar}`}
              >
                {/* Siempre «Abrir orden»: con un modelo nuevo decía «Crear orden» y la prueba ciega de Formidable dudó si así también quedaba abierta (2026-10-30). */}
                Abrir orden
              </Boton>
            </div>
          </div>
        </FichaOrden>
      </form>
      {altaProveedor.modal}
      {fichaAbierta && modeloExistente && (
        <FichaDeConsumoHoja tallerId={tallerId} productoId={modeloExistente.productoId} referencia={modeloExistente.referencia} insumos={insumosDelTaller} onClose={() => setFichaAbierta(false)} />
      )}
      {avisoSalida.aviso}
    </Marco>
  );
}
