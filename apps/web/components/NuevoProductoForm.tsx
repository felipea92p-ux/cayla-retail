"use client";

import { LineaMargen } from "@/components/ui/LineaMargen";
import { useListasDeRasgos, useMargenObjetivo, useReglasDePrecio } from "@/components/ReglasDePrecio";
import { QueTieneLaPrenda } from "@/components/QueTieneLaPrenda";
import { margenALaVista, montoEscrito } from "@/lib/margen-a-la-vista";
import { eleccionParaGuardar, rasgosEfectivos, sugerirPrecio, type EleccionDeRasgos } from "@/lib/margen-por-rasgos";
import { soles } from "@/lib/compras-reglas";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { traducirError } from "@/lib/error-escritura";
import { avisar } from "@/components/ui/Avisos";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { Boton, CampoMonto, CampoTexto } from "@/components/ui/campos";
import { ArbolCategoria } from "@/components/alta-producto/ArbolCategoria";
import { ElegirEmpresa, TarjetaEmpresa } from "@/components/alta-producto/ElegirEmpresa";
import { conDueno } from "@/lib/dueno-reglas";
import { ElegirEtiquetas } from "@/components/alta-producto/ElegirEtiquetas";
import { ElegirMuestra } from "@/components/alta-producto/ElegirMuestra";
import { ElegirTemporada } from "@/components/alta-producto/ElegirTemporada";
import { AtajosTallas, ElegirTallas } from "@/components/alta-producto/ElegirTallas";
import { ElegirMarcaProveedor } from "@/components/alta-producto/ElegirMarcaProveedor";
import { ConfigurarCategoria } from "@/components/alta-producto/ConfigurarCategoria";
import { ProductoCreado, type ResumenCreado } from "@/components/alta-producto/ProductoCreado";
import { ChipOpcion, FilaAlta, PasoAlta, PlegableAlta } from "@/components/alta-producto/piezas";
import { PropuestaDePrecio } from "@/components/alta-producto/PropuestaDePrecio";
import { FotosYColores, useFotosEnCurso } from "@/components/alta-producto/FotosYColores";
import { InterruptorCatalogoIA } from "@/components/alta-producto/FotosDeColores";
import type { FotoPendiente } from "@/components/alta-producto/FotosAlta";
import { MatrizVariantes } from "@/components/alta-producto/MatrizVariantes";
import { MatrizCantidades } from "@/components/alta-producto/MatrizCantidades";
import { FaltanDelPaso } from "@/components/alta-producto/guia";
import { ParecidasBajoNombre, PieConParecidas, RevisaParecidasDelPaso } from "@/components/alta-producto/ParecidasDelAlta";
import { RetencionLuzContexto } from "@/components/guia-de-foco/useRetenerLuz";
import { estaEscribiendo, irAlIdCampo, useGuiaAlta } from "@/components/alta-producto/useGuiaAlta";
import { FichaPrevia } from "@/components/alta-producto/FichaPrevia";
import { YaExiste } from "@/components/alta-producto/YaExiste";
import { NombreDePrenda, TIPO_LIBRE } from "@/components/alta-producto/NombreDePrenda";
import { armarReferencia, avisosDelNombre, floresLibres, lineaDescriptiva, nombreDelProveedorComoNombre, otrosTipos, tiposDeCategoria } from "@/lib/nombre-de-prenda";
import { PuntosAvance, type PasoConNombre } from "@/components/alta-producto/PuntosAvance";
import { IdentidadAltaProveedor, QuienRegistra, irAQuienRegistra } from "@/components/alta-producto/IdentidadAlta";
import { FAMILIAS_COLOR } from "@/lib/colores-familias";
import { useParecidasAlta } from "@/lib/useParecidasAlta";
import {
  camposDelAlta,
  campoAhora,
  estadosDeCampos,
  faltanDelPaso,
  faltanHastaElPaso,
  pasoConfirmado,
  resumenFaltan,
  siguienteDelHilo,
  type CampoAlta,
  type CampoGuia,
} from "@/lib/alta-producto-guia";
import { nombreTemporada, SIN_PROPIA } from "@/lib/temporada-reglas";
import { temporadaParaAlta } from "@/lib/temporada-ficha-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { descuentoDeCampana } from "@/lib/vender-reglas";
import { campanaDelAlta, repartirEtiquetas, unirEtiquetas } from "@/lib/etiquetas-alta-reglas";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { compararTallas } from "@/lib/tallas";
import { textoLoQueFalta } from "@/lib/marca-proveedor-reglas";
import { subirFotoProducto, subirParDeCatalogo } from "@/lib/producto-fotos";
import { useCatalogoIAAlta } from "@/components/alta-producto/useCatalogoIAAlta";
import { debeEncolarse } from "@/lib/error-escritura";
import { nombreEnCola, nuevaOperacion } from "@/lib/cola-offline";
import { useColaProductos } from "@/lib/useColaProductos";
import { useEnLinea } from "@/lib/useEnLinea";
import { guardarFotos } from "@/lib/fotos-pendientes";
import { ColaOfflineAviso } from "@/components/ColaOfflineAviso";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { fotoFormulario } from "@/lib/salida-sin-guardar";
import {
  PASOS_ALTA,
  codigoBasePrevisto,
  construirCeldas,
  estadoSubidaSinConexion,
  faltaDelPaso as faltaDelPasoProblema,
  leerCantidad,
  leerErrorAlta,
  ordenarColores,
  ordenarFotosAlta,
  pasoAbrible,
  piePaso,
  problemasAlta,
  resumenStock,
  siguienteDelAlta,
  textoDestinoStock,
  textoTallas,
  tituloReferencia,
  type ColorAlta,
  type DestinoStock,
  type LugarCarga,
  type ResponsableAlta,
  type EstadoAlta,
  type PasoAlta as NumeroPaso,
} from "@/lib/alta-producto";
import type { ContextoAlta, EtiquetaAlta } from "@/lib/alta-producto-datos";
import type { EjesPorCategoria, ValorVocabulario } from "@/lib/catalogo-v2";
import { sugerirDescripcion, sugerirNombre } from "@/lib/sugerencias-alta-producto";
import { celdaSinPrecio, limpiarPrecio, montoDeCelda, nombreCelda } from "@/lib/tabla-alta-reglas";
import { precioValido } from "@/lib/variantes-ficha-reglas";
import { avisoCargaInicial, cargaAbierta, esRechazoPorCargaCerrada, type CargaInicialSede } from "@/lib/carga-inicial-reglas";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { MAX_DESCRIPCION_PRODUCTO } from "@/lib/catalogo-topes";
import { ArrowRight } from "lucide-react";
import { prefiereQuieto } from "@/lib/movimiento-cliente";

// "Nuevo producto" en 4 PREGUNTAS (spike v2 2026-09-28, docs/maquetas/producto-nuevo-v2-2026-09; antes 5 pasos, spike
// 2026-09-24, y antes 7 bloques, ADR-0109):
//   1 ¿A qué categoría pertenece? (familia → categoría) · 2 ¿Cómo es? (nombre, descripción, marca y proveedor, tejido,
//   patrón; temporada y etiquetas plegadas) · 3 ¿En qué tallas y colores? (tallas, «Fotos y colores» —los colores salen
//   de la foto, ADR-0663— y la tabla talla × color) · 4 ¿Cuánto cuesta y cuántas hay? (precio, costo, la MISMA tabla con cantidades
//   —ADR-0212: la carga inicial de lo que ya está en tienda, en la misma transacción que el producto— y quién lo registra).
// Por qué así (README del spike v2): el paso «Cómo se hace» había crecido a 7 campos; cada color aparecía 4 veces (chips,
// casillas de fotos, tabla de variantes, tabla de stock); había tres marcadores de avance a la vez (barra de 5 segmentos,
// números del acordeón y la caja «Siguiente paso»); y tejido y patrón, que DESCRIBEN la prenda, vivían con sus variantes.
// Ahora tejido y patrón van con el nombre; la tabla se arma una vez (paso 3) y en el 4 se llena; y el único marcador de
// avance son los 4 puntos de arriba (`PuntosAvance`, ADR-0260 act. 2026-10-06): reemplazaron a los números del acordeón y a
// la lista «Avance» de la ficha.
// TEMPORADA y ETIQUETAS van en «Temporada y etiquetas · opcional», plegado al abrir el paso (Felipe 2026-10-28; plegado, la
// línea dice lo elegido): son opcionales y casi nunca cambian entre prendas de una misma colección. Las etiquetas
// conservan su selector con dibujo por concepto (`ElegirEtiquetas`, ADR-0109 «Actualización b»); tejido y patrón, su foto
// o dibujo real (`contexto.imagenes`).
// Se dibuja solo el paso abierto (desde el 2026-10-06; antes el terminado se plegaba en una línea con «Cambiar» y el que
// venía era una línea punteada): a un paso hecho se vuelve tocando su punto, o con «← Atrás» al pie del paso. A la derecha,
// la prenda tal como va a quedar. En celular esa ficha baja a una barra pegada abajo con «Crear».
//
// Diseñado para que equivocarse sea difícil, no para avisar después:
//   * la categoría se elige con tarjetas (arrastra prefijo, tallas, tejidos) y al elegirla se pasa sola al paso 2;
//   * el nombre se comprueba contra el catálogo MIENTRAS se escribe;
//   * lo que la familia exige (Indumentaria: tejido y patrón) no se puede saltar;
//   * lo que viene marcado de antemano es la curva habitual de la categoría;
//   * «Seguir» no se apaga en silencio: al lado dice qué falta. Casi todo es obligatorio, así que se marca lo OPCIONAL
//     («Opcional · …») y el rojo queda para los errores.
//
// El alta es UNA transacción (`crear_producto_con_stock_inicial`, que envuelve a `crear_producto_con_variantes`): producto,
// variantes, etiquetas y el stock de hoy entran juntos o no entra nada. Las FOTOS se suben en «Fotos y colores» del paso 3
// (una por color) pero se guardan en el navegador y se suben DESPUÉS de que la base creó el producto (ver `FotosAlta`):
// cancelar no deja archivos huérfanos, y si una foto no sube, el producto ya existe y la pantalla de éxito dice cuál
// falta. Las filas de `producto_fotos` se escriben directo: su política `producto_fotos_write_lider`
// (fn_puede_editar_catalogo) es la misma que exige esta pantalla.
//
// Al guardar NO se vuelve a la lista: aparece una pantalla de éxito con tres salidas — fotos, crear otro parecido,
// ir a productos. «Otro parecido» conserva categoría, marca, proveedor, tallas, tejido, patrón, temporada, precio, costo
// y etiquetas y limpia nombre, descripción, colores y fotos: una colección son 10 prendas casi iguales (y de la misma
// temporada, ADR-0246).
//
// El token de idempotencia nace con el formulario (useRef): si la red falla a
// mitad y se reintenta, la base devuelve el mismo producto y no crea un segundo.

/** El nombre de cada paso bajo su punto de avance: [escritorio, celular] (en 375 px los cuatro tienen que caber). */
const NOMBRES_PUNTO: Record<NumeroPaso, [string, string]> = {
  1: ["Categoría", "Categoría"],
  2: ["Cómo es", "Cómo es"],
  3: ["Tallas y colores", "Tallas"],
  4: ["Precio y cantidad", "Precio"],
};

const TITULOS: Record<NumeroPaso, string> = {
  1: "¿A qué categoría pertenece?",
  2: "¿Cómo es?",
  3: "¿En qué tallas y colores?",
  4: "¿Cuánto cuesta y cuántas hay?",
};

export function NuevoProductoForm({
  contexto,
  destino,
  cargaInicial = null,
  proponePrecio = false,
  catalogoIADisponible = false,
}: {
  /** El servidor tiene la llave de OpenAI: se ofrece «Catálogo con IA» en las fotos (`fotoCatalogoDisponible`). */
  catalogoIADisponible?: boolean;
  contexto: ContextoAlta;
  destino: DestinoStock;
  /** La carga inicial de la sede del stock (ADR-0328): su fecha de cierre y el «hoy» de la base. `null` = no se sabe (no se avisa). */
  cargaInicial?: CargaInicialSede | null;
  /** «Proponer precio» (ADR-0641): la IA mira costos de las parecidas, así que solo para quien ve el dinero de Compras. */
  proponePrecio?: boolean;
}) {
  const router = useRouter();
  const token = useRef<string>(crypto.randomUUID());

  // Copias locales: configurar una categoría o proponer un valor las modifica sin recargar la página.
  const [ejes, setEjes] = useState<EjesPorCategoria>(contexto.ejes);
  const [universo, setUniverso] = useState(contexto.universo);
  // Marcas, proveedores y vínculos: el selector se desmonta al plegar el paso 2 (y al ver la pantalla de éxito);
  // lo creado aquí adentro (una marca nueva, un proveedor nuevo) tiene que sobrevivir a eso.
  const [listasMarca, setListasMarca] = useState({ marcas: contexto.marcas, proveedores: contexto.proveedores, vinculos: contexto.vinculos });
  // Los colores creados AQUÍ («+ Nuevo color» del paso 3) se suman a los que trajo la página, igual que las etiquetas: si la
  // página se relee (`router.refresh()` al «crear otro parecido») y ya los trae, no se duplican.
  const [coloresNuevos, setColoresNuevos] = useState<ColorAlta[]>([]);
  const colores = useMemo(
    () => [...contexto.colores, ...coloresNuevos.filter((n) => !contexto.colores.some((c) => c.codigo === n.codigo))],
    [contexto.colores, coloresNuevos]
  );

  const [paso, setPaso] = useState<NumeroPaso>(1);
  // Los pasos que la persona ya abrió (ADR-0284): un paso lleva el ✓ solo si lo visitó. Antes bastaba con que no tuviera
  // problemas, y el 3 salía «Listo» sin abrirlo, con las tallas marcadas de antemano y cero colores.
  const [vistos, setVistos] = useState<Set<NumeroPaso>>(() => new Set([1]));
  const guia = useGuiaAlta();
  // El campo donde la persona está escribiendo ahora: conserva «Sigue aquí» hasta que sale de él (una letra del nombre ya lo da por
  // «hecho», pero la luz no puede saltar a media palabra). Lo informa cada `FilaAlta` por el foco; ver `useRetenerLuz`.
  const [escribiendoEn, setEscribiendoEn] = useState<CampoAlta | null>(null);
  const retencionLuz = useMemo(
    () => ({
      enfocar: (id: string) => setEscribiendoEn(id as CampoAlta),
      soltar: (id: string) => setEscribiendoEn((actual) => (actual === id ? null : actual)),
    }),
    []
  );
  const [categoriaId, setCategoriaId] = useState("");
  const [marcaId, setMarcaId] = useState("");
  // ADR-0463 y ADR-0542: de quién es lo que se crea — solo desde una sede donde operan dos (Lima). `contexto.empresas` nulo = Trujillo,
  // Arequipa o una base sin tiendas: el producto nace en CAYLA. Lo indica la persona (Felipe, 2026-10-27): ni la marca ni el proveedor
  // deciden (ADR-0532 queda reemplazada). Ninguna opción viene marcada. La respuesta es la ficha Y el dueño de su stock inicial (`x-dueno`).
  const [empresaElegida, setEmpresaId] = useState("");
  const empresas = contexto.empresas;
  const exigeEmpresa = Boolean(empresas && empresas.length > 0);
  const empresaId = empresaElegida;
  const preguntaEmpresa = exigeEmpresa;
  const empresa = empresas?.find((t) => t.id === empresaId) ?? null;
  const faltaEmpresa = preguntaEmpresa && !empresaId;
  const [proveedorId, setProveedorId] = useState("");
  const [marcaNombre, setMarcaNombre] = useState("");
  const [proveedorNombre, setProveedorNombre] = useState("");
  // Lo que la persona escribe en «Nombre». Con el estándar de ADR-0556 es solo la flor («Dalia»): el tipo («Blusa») lo pone la categoría y el
  // nombre completo es `referenciaCompleta`. Con «Otro nombre» (o una categoría sin tipo: belleza, papelería) es el nombre entero, como antes.
  const [referencia, setReferencia] = useState("");
  // El tipo elegido en los chips; `null` = el de fábrica de la categoría. Se olvida al cambiar de categoría.
  const [tipoElegido, setTipoElegido] = useState<string | null>(null);
  // La respuesta a «¿Ya existe?» (ADR-0556): `true` = «Ninguna, es un diseño nuevo»; `false` = «Cambiar» (la volvió a abrir); `null` = no dijo nada
  // aquí, y entonces cuenta lo que respondió en la hoja «Ver y comparar». Guía, no candado.
  const [existeRespuesta, setExisteRespuesta] = useState<boolean | null>(null);
  // Cómo llama el proveedor a la prenda (ADR-0556, Felipe 2026-10-28): se guarda aparte para compras y, si sirve como nombre, se sugiere primero.
  const [nombreProveedor, setNombreProveedor] = useState("");
  // Lo que la prenda tiene (ADR-0700): solo lo que la persona marcó; la tela por su tejido y la marca por su lista se suman solas.
  const [eleccionRasgos, setEleccionRasgos] = useState<EleccionDeRasgos>({});
  const [descripcion, setDescripcion] = useState("");
  const [tallasElegidas, setTallasElegidas] = useState<string[]>([]);
  const [tejidoId, setTejidoId] = useState("");
  const [patronId, setPatronId] = useState("");
  // ADR-0246: opcional. Vacío (SIN_PROPIA) = sigue a su categoría; solo una elegida viaja como `p_temporada`.
  const [temporada, setTemporada] = useState(SIN_PROPIA);
  const [coloresElegidos, setColoresElegidos] = useState<string[]>([]);
  const [fotos, setFotos] = useState<FotoPendiente[]>([]);
  // Fotos de «Fotos y colores» que todavía no tienen color (se leen o esperan una respuesta): bloquean crear, o se perderían (ADR-0663).
  // Las fotos que «Fotos y colores» todavía lee o pregunta: las guarda la pantalla, no el paso, para que no se pierdan al cambiar de paso
  // mientras la IA las prepara (Felipe 2026-11-14). Mientras haya alguna, no se crea: se perdería.
  const fotosEnCurso = useFotosEnCurso();
  const fotosSinColor = fotosEnCurso.pendientes.length;
  const [precioBase, setPrecioBase] = useState("");
  const [costoBase, setCostoBase] = useState("");
  const [costoTocado, setCostoTocado] = useState(false);
  const [excluidas, setExcluidas] = useState<Set<string>>(new Set());
  const [overridePrecio, setOverridePrecio] = useState<Record<string, string>>({});
  // El costo propio de una celda (pestaña «Costos» de la tabla, 2026-10-10); vacía = el costo de arriba.
  const [overrideCosto, setOverrideCosto] = useState<Record<string, string>>({});
  const [etiquetasElegidas, setEtiquetasElegidas] = useState<string[]>([]);
  // Las etiquetas creadas AQUÍ (campo «Etiquetas» del paso 2) se suman a las que trajo la página; si la página se relee
  // (`router.refresh()` al «crear otro parecido») y ya las trae, `unirEtiquetas` no las duplica.
  const [etiquetasNuevas, setEtiquetasNuevas] = useState<EtiquetaAlta[]>([]);
  const vocabEtiquetas = useMemo(() => unirEtiquetas(contexto.etiquetas, etiquetasNuevas), [contexto.etiquetas, etiquetasNuevas]);
  // «Temporada y etiquetas · opcional» (paso 2) arranca PLEGADO (Felipe 2026-10-28, que reemplaza el «abierto» del 2026-09-29): con el
  // nombre al final del paso, abierto empujaba el nombre hacia arriba y llenaba el paso de opciones que casi nunca cambian. Plegado, su
  // línea dice lo elegido y se abre con un toque.
  const [masAbierto, setMasAbierto] = useState(false);
  // Paso 4 (ADR-0212): lo que ya hay en tienda. `cantidades` por clave de celda («talla|color»), como lo tipeó la persona.
  const [cantidades, setCantidades] = useState<Record<string, string>>({});
  const [sinStock, setSinStock] = useState(false);
  // Colgadas en el piso o guardadas en el almacén (la pregunta solo sale si la tienda los separa). NO pide Existencias: quien
  // ve Productos hace todo lo que hay en Productos, y la base deja pasar la bajada de la carga inicial (migración
  // 20261004000000, ADR-0306 act. 2026-10-03).
  // Sin respuesta de fábrica (Felipe 2026-10-04, ADR-0328, decisión técnica 3): ni piso ni almacén vienen marcados. El
  // 2026-09-28 arrancaba en almacén para que colgar fuera «la decisión que se toma a propósito»; pero así TRU se cargó casi
  // entera como guardada estando colgada. Que ninguna venga marcada cumple ese mismo motivo en los dos sentidos.
  const [lugarCarga, setLugarCarga] = useState<LugarCarga | null>(null);
  const [cargando, setCargando] = useState(false);
  // Crear una prenda es Catálogo, operación de tienda (ADR-0161): firma quien está de turno. Quien abre el alta se identifica
  // UNA vez, arriba de los pasos (`QuienRegistra`), y esa identidad firma la prenda Y lo que se crea a mitad del formulario
  // (marca, talla, tejido, color… ver `useFirmaDeMitad`): ninguno pinta su propio combo (Felipe, 2026-09-29). Vive en el estado de
  // esta pantalla: al salir del alta se acaba, y «Crear otro parecido» la conserva (sigue siendo la misma persona).
  // La tienda es la misma donde entra el stock de hoy: la base exige que el responsable esté presente AHÍ.
  // El paso 4 («Quién lo registra») solo repite el nombre, con «Cambiar»; la ficha repite qué falta.
  const responsable = useResponsable({ ubicacionId: destino.ubicacionId, etiqueta: destino.etiqueta });
  const responsableAlta: ResponsableAlta = { listo: responsable.listo, faltaElegir: responsable.estado === "falta", motivo: responsable.motivo };
  const quienRegistra = responsable.lista.elegibles.find((p) => p.personaId === responsable.elegidoId)?.nombre ?? null;
  const colaOffline = useColaProductos();
  const enLinea = useEnLinea();
  const [creado, setCreado] = useState<ResumenCreado | null>(null);
  /** Nombre del producto del que se copió al elegir «crear otro parecido»: se muestra hasta el próximo guardado. */
  const [copiadoDe, setCopiadoDe] = useState<string | null>(null);

  // «¿Salir sin guardar?» (2026-09-28). Nuevo producto no guarda borrador: salir a medias pierde TODO lo llenado. La foto
  // junta lo que la persona eligió (no el paso abierto ni lo que se creó a mitad del alta —una marca, una talla—, que ya
  // está en la base). Con el producto creado no hay nada que perder; tras «crear otro parecido» vuelve a preguntar, porque
  // lo copiado también se perdería. La foto de apertura es la del formulario vacío.
  const fotoActual = fotoFormulario({
    empresaId, categoriaId, marcaId, proveedorId, referencia: `${tipoElegido ?? ""}|${referencia}|${nombreProveedor}`, descripcion, tallasElegidas, tejidoId, patronId, temporada,
    coloresElegidos, fotos: fotos.map((f) => f.clave), precioBase, costoBase, excluidas: [...excluidas].sort(),
    overridePrecio, overrideCosto, etiquetasElegidas, cantidades, sinStock, lugarCarga,
  });
  const [fotoAlAbrir] = useState(fotoActual);
  const salida = useSalidaSinGuardar(
    !creado && fotoActual !== fotoAlAbrir,
    "Llenaste parte de este producto nuevo y todavía no se creó. Si sales ahora, se pierde lo que llenaste."
  );

  const categoria = contexto.categorias.find((c) => c.id === categoriaId) ?? null;
  const familia = categoria ? (contexto.familias.find((f) => f.codigo === categoria.familia) ?? null) : null;
  const exige = Boolean(familia?.exigeTejidoPatron);
  // Lo que decide los ejemplos de esta pantalla (skill `/sugerir`): la categoría elegida en el paso 1 y su familia.
  const contextoSugerencia = { familia: categoria?.familia ?? null, prefijo: categoria?.prefijo ?? null };
  // El estándar de nombres (ADR-0556): el tipo sale de la categoría; sin tipo (belleza, papelería, una categoría nueva) el nombre es libre.
  const tipos = tiposDeCategoria(contextoSugerencia);
  const tipo = tipos.length === 0 ? TIPO_LIBRE : tipoElegido === TIPO_LIBRE || (tipoElegido && tipos.includes(tipoElegido)) ? tipoElegido : tipos[0];
  const referenciaCompleta = tipo === TIPO_LIBRE ? referencia : armarReferencia(tipo, referencia);

  const tallasCategoria = useMemo(
    () => [...(ejes.tallas[categoriaId] ?? [])].sort((a, b) => compararTallas(a.texto, b.texto)),
    [ejes.tallas, categoriaId]
  );
  const tejidosCategoria = ejes.tejidos[categoriaId] ?? [];
  const patronesCategoria = ejes.patrones[categoriaId] ?? [];
  const habituales = ejes.habituales[categoriaId] ?? [];
  // La temporada de la categoría ELEGIDA: es lo que hereda la prenda si no se elige otra (ADR-0246).
  const listaTemporadas = contexto.temporadas?.lista ?? [];
  const temporadaCategoria = nombreTemporada(listaTemporadas, contexto.temporadas?.porCategoria[categoriaId]);
  // Las elegidas en el orden de la curva (S, M, L), no en el orden en que se tocaron.
  const tallasOrdenadas = tallasCategoria.filter((t) => tallasElegidas.includes(t.id));

  const nombreFinal = tituloReferencia(referenciaCompleta);
  // Lo elegido en tejido y patrón, en palabras: lo usa la comparación con las prendas que ya existen, la ficha y la línea del paso plegado.
  const tejidoTexto = [...tejidosCategoria, ...universo.tejidos].find((t) => t.id === tejidoId)?.texto ?? null;
  const patronTexto = [...patronesCategoria, ...universo.patrones].find((t) => t.id === patronId)?.texto ?? null;
  // La línea que va bajo el nombre (ADR-0556): el detalle, el tejido y el patrón, armados solos.
  const lineaBajoNombre = lineaDescriptiva({ detalle: descripcion, tejido: tejidoTexto, patron: patronTexto });

  // ---------- ¿ya existe algo así? (la base frena; «Prendas parecidas» avisa y ordena) ----------
  // Devuelve lo mismo que devolvía `useParecidos` (con su espera de 350 ms al tipear) y suma la alerta del resumen, la hoja «Ver y comparar» y el
  // pie del paso 2. El candado (`hayIdentico`, `hayUnaLetra`, `confirmo`) sigue saliendo de lo que dice la base: ver `lib/parecidas-alta-estado.ts`.
  const parecidos = useParecidasAlta({
    nombre: nombreFinal,
    descripcion,
    tejido: tejidoTexto,
    patron: patronTexto,
    categoriaId,
    categoriaNombre: categoria?.nombre ?? null,
    marcaId,
    marcaNombre,
    enLinea,
  });
  const comprobandoNombre = Boolean(categoriaId) && parecidos.comprobando;
  // «¿Ya existe?» solo pregunta si hay algo que mirar: sin red, sin lectura o en una categoría vacía no hay pregunta (ADR-0556).
  const existeAplica = parecidos.existentes.disponible && parecidos.existentes.lista.length > 0;
  // Si en la hoja «Ver y comparar» respondió que ninguna es su prenda, la pregunta queda contestada (y «Cambiar» la vuelve a abrir).
  const existeRespondido = existeRespuesta ?? parecidos.existentes.todasRevisadas;
  // Las flores libres de la categoría y los avisos del nombre: lógica pura (`lib/nombre-de-prenda.ts`), sin red.
  const nombresColores = useMemo(() => colores.flatMap((c) => [c.nombre, ...(c.sinonimos ?? [])]), [colores]);
  const floresSugeridas = tipo === TIPO_LIBRE ? [] : floresLibres({ referencias: contexto.nombresPorCategoria[categoriaId] ?? [], tipos, colores: nombresColores });
  const avisosNombre = tipo === TIPO_LIBRE ? [] : avisosDelNombre(referencia, { tipos, colores: nombresColores, otrosTipos: otrosTipos(categoria?.prefijo) });
  // «Proveedor primero, si sirve» (Felipe 2026-10-28): si lo que trae el proveedor es un nombre de verdad, va antes que las flores.
  const delProveedor =
    tipo === TIPO_LIBRE ? null : nombreDelProveedorComoNombre(nombreProveedor, { tipos, otrosTipos: otrosTipos(categoria?.prefijo), colores: nombresColores, marca: marcaNombre });
  const confirmo = parecidos.confirmo;

  function irAPaso(n: NumeroPaso) {
    setPaso(n);
    setVistos((prev) => (prev.has(n) ? prev : new Set(prev).add(n)));
  }

  // El paso que se abre queda a la vista: el anterior se acaba de plegar y la página se acortó.
  //
  // Cambiar de paso es un cambio de VISTA, no un bloque que se encogió, así que primero se suelta <PaginaEstable>
  // (ADR-0185) —antes de pintar, igual que el ticket del Punto de Venta—. Sin esto, el 2026-09-26 «Seguir al precio»
  // dejaba la pantalla en blanco: el paso 3 (con sus fotos) se plegaba, PaginaEstable veía la página acortarse
  // mientras la persona estaba abajo, reservaba ese alto como aire y devolvía la vista al fondo de golpe, cortando el
  // desplazamiento hacia el paso 4. El formulario seguía ahí arriba, pero en pantalla solo se veía el aire.
  const pasoPrevio = useRef(paso);
  useLayoutEffect(() => {
    if (pasoPrevio.current === paso) return;
    pasoPrevio.current = paso;
    soltarPaginaEstable();
    const reducido = prefiereQuieto();
    // Al título del paso (la página descuenta la cabecera y la sección lleva su `scroll-mt`, así que queda bajo ella). Con «nearest», elegir la categoría dejaba
    // el paso 2 con su título cortado arriba y el campo «Nombre» pegado al borde (prueba con una trabajadora, 2026-09-29).
    requestAnimationFrame(() =>
      document.getElementById(`paso-${paso}`)?.closest("section")?.scrollIntoView({ block: "start", behavior: reducido ? "auto" : "smooth" }),
    );
  }, [paso]);

  // ---------- elegir / cambiar categoría ----------
  function elegirCategoria(id: string) {
    setCategoriaId(id);
    setTipoElegido(null);
    setExisteRespuesta(null);
    setTallasElegidas(ejes.habituales[id] ?? []); // la curva habitual viene marcada
    setTejidoId("");
    setPatronId("");
    setExcluidas(new Set());
    setOverridePrecio({});
    setOverrideCosto({});
    setCantidades({});
    // Mientras la persona no haya escrito un costo, el que hay es el sugerido de la categoría ANTERIOR: al cambiar, se
    // reemplaza por el de la nueva o se vacía. Dejarlo sería guardar el costo de una blusa como el de un bolso.
    if (!costoTocado) {
      const sugerido = contexto.costoSugerido[id];
      setCostoBase(sugerido ? sugerido.costo.toFixed(2) : "");
    }
    // Elegir la categoría es UNA decisión: se pasa solo al paso 2 (los demás pasos tienen su «Seguir»).
    irAPaso(2);
  }

  function cambiarCategoria() {
    setCopiadoDe(null);
    setCategoriaId("");
    setTipoElegido(null);
    setExisteRespuesta(null);
    setTallasElegidas([]);
    setTejidoId("");
    setPatronId("");
    setExcluidas(new Set());
    setOverridePrecio({});
    setOverrideCosto({});
  }

  function alternarColor(codigo: string) {
    if (coloresElegidos.includes(codigo)) {
      // Quitar un color se lleva sus fotos: una foto de un color que el producto no tiene no se ve en ninguna parte.
      const suyas = fotos.filter((f) => f.colorCodigo === codigo);
      suyas.forEach((f) => URL.revokeObjectURL(f.vista));
      if (suyas.length) setFotos((prev) => prev.filter((f) => f.colorCodigo !== codigo));
      setColoresElegidos((prev) => prev.filter((x) => x !== codigo));
    } else {
      setColoresElegidos((prev) => [...prev, codigo]);
    }
  }

  // «Cambiar» en una tarjeta de «Fotos y colores» (ADR-0663): el color cambia en su lugar y sus fotos lo siguen. Si el nuevo ya estaba
  // elegido, las dos tarjetas se juntan (es la misma prenda vista dos veces).
  function cambiarColor(de: string, a: string) {
    setColoresElegidos((prev) => (prev.includes(a) ? prev.filter((x) => x !== de) : prev.map((x) => (x === de ? a : x))));
    setFotos((prev) => prev.map((f) => (f.colorCodigo === de ? { ...f, colorCodigo: a } : f)));
  }


  // ---------- al configurar una categoría o proponer un valor sin salir del alta ----------
  // Es el `onOfrecido` de ElegirTallas y ElegirMuestra: el valor ya quedó ofrecido en la categoría (desde su hoja «Ver
  // todos» o propuesto nuevo) y aquí SOLO se suma a la fila y al universo. Elegirlo no es cosa de este paso: ElegirMuestra
  // llama después a `onElegir(id)` y ElegirTallas a `onElegidas(lista completa)`. Idempotente: un reintento tras un fallo
  // no lo duplica.
  function ofrecerValor(tipo: "tallas" | "tejidos" | "patrones", valor: ValorVocabulario) {
    setEjes((prev) => {
      const actuales = prev[tipo][categoriaId] ?? [];
      return actuales.some((v) => v.id === valor.id) ? prev : { ...prev, [tipo]: { ...prev[tipo], [categoriaId]: [...actuales, valor] } };
    });
    setUniverso((prev) => (prev[tipo].some((v) => v.id === valor.id) ? prev : { ...prev, [tipo]: [...prev[tipo], valor] }));
  }

  function categoriaConfigurada(tipo: "tallas" | "tejidos" | "patrones", elegidos: ValorVocabulario[]) {
    setEjes((prev) => ({
      ...prev,
      [tipo]: { ...prev[tipo], [categoriaId]: elegidos },
      ...(tipo === "tallas" ? { habituales: { ...prev.habituales, [categoriaId]: elegidos.map((v) => v.id) } } : {}),
    }));
    if (tipo === "tallas") setTallasElegidas(elegidos.map((v) => v.id));
  }

  // ---------- tabla de variantes (barato de calcular: a lo sumo ~20 celdas) ----------
  const celdas = construirCeldas(
    tallasOrdenadas.map((t) => t.id),
    coloresElegidos
  );
  const celdasIncluidas = celdas.filter((c) => !excluidas.has(c.clave));
  // ADR-0328 (actividad 4): la carga inicial de esta sede; abierta con fecha, se avisa cuánto falta. Cerrada, lo que se escribe en la
  // tabla ya no es «lo que tienes hoy» sino lo que LLEGÓ del proveedor (act. 2026-10-28, Felipe: «se debe poder ingresar unidades por
  // ahí»): el alta va por `crear_producto_con_llegada`, que crea la prenda y la recibe como «Llegó mercadería», en un solo paso.
  const cargaCerrada = !cargaAbierta(cargaInicial);
  const avisoCarga = avisoCargaInicial(cargaInicial);
  const stock = resumenStock(
    cantidades,
    celdasIncluidas.map((c) => c.clave)
  );
  // Una llegada entra al almacén de entrada, como todo lo que llega de un proveedor (`recibir_lote`): no se pregunta piso o almacén.
  const destinoTexto = cargaCerrada ? `${destino.separaPiso ? "almacén de " : ""}${destino.etiqueta}` : textoDestinoStock(destino.etiqueta, lugarCarga, destino.separaPiso);
  // ADR-0384: una celda de «Precios» con 0 crearía esa variante a S/ 0. Se nombra como en la tabla, para que se encuentre.
  const celdaEnCero = celdaSinPrecio(celdasIncluidas, overridePrecio);
  const nombreCeldaEnCero = celdaEnCero
    ? nombreCelda(colores.find((c) => c.codigo === celdaEnCero.color)?.nombre, tallasOrdenadas.find((t) => t.id === celdaEnCero.tallaId)?.texto)
    : null;

  // ---------- qué falta ----------
  const estado: EstadoAlta = {
    // La guía y la validación piden la tienda solo si se pregunta (sin la marca de CAYLA en la base): si la decide la marca, siempre está.
    exigeEmpresa: preguntaEmpresa,
    empresaId,
    categoriaId,
    referencia: referenciaCompleta,
    comprobandoNombre,
    nombreBloqueado: parecidos.hayIdentico,
    nombreSinConfirmar: parecidos.hayUnaLetra && !confirmo,
    categoriaSinTallas: Boolean(categoriaId) && tallasCategoria.length === 0,
    tallasElegidas: tallasElegidas.length,
    exigeTejidoPatron: exige,
    hayTejidosEnCategoria: tejidosCategoria.length > 0,
    hayPatronesEnCategoria: patronesCategoria.length > 0,
    tejidoId,
    patronId,
    celdasIncluidas: celdasIncluidas.length,
    precioBase,
    costoBase,
    celdaSinPrecio: nombreCeldaEnCero,
    fotosSinColor,
    stockTotal: stock.total,
    stockInvalidas: stock.invalidas,
    sinStock,
    separaPiso: destino.separaPiso,
    lugarCarga,
    llegada: cargaCerrada,
    proveedorElegido: Boolean(proveedorId),
  };
  const problemas = problemasAlta(estado);
  const puedeGuardar = problemas.length === 0 && !cargando;

  // «El hilo» (ADR-0284): cada campo, hecho / sigue aquí / falta / opcional. Sale de los mismos datos que `problemasAlta`.
  const campos = camposDelAlta(estado, {
    coloresElegidos: coloresElegidos.length,
    descripcionEscrita: descripcion.trim() !== "",
    marcaElegida: Boolean(marcaId && proveedorId),
    responsableListo: responsable.listo,
    existeAplica: existeAplica,
    existeRespondido,
  });
  const est = estadosDeCampos(campos, paso, escribiendoEn);
  const ahoraCampo = campoAhora(campos, paso, escribiendoEn);
  const hilo = siguienteDelHilo(campos);

  // Lleva a la persona a un campo, sea de este paso o de otro (abre el paso y, cuando lo pinta, la lleva).
  function irACampo(c: CampoGuia) {
    // «Quién registra» se elige UNA vez, arriba de los pasos (`QuienRegistra`); la fila del paso 4 solo lo muestra. El botón lleva a
    // donde se elige, desde cualquier paso y sin abrir ninguno.
    if (c.id === "responsable") return irAQuienRegistra();
    if (c.paso !== paso) {
      guia.irCuandoAbra(c.id);
      irAPaso(c.paso);
      return;
    }
    guia.ir(c.id);
  }

  // Al abrir un paso: si lo primero que pide es una caja de texto vacía (el nombre, el precio), el cursor queda ahí. Y al
  // completar un campo, si el que sigue quedó fuera de la vista, se le trae con suavidad. Un paso que se abre para revisarlo
  // (todo hecho) no mueve el foco.
  const guiaPrevia = useRef({ paso, ahora: ahoraCampo });
  useEffect(() => {
    const previa = guiaPrevia.current;
    guiaPrevia.current = { paso, ahora: ahoraCampo };
    if (previa.paso !== paso) {
      if (ahoraCampo === "nombre" || ahoraCampo === "precio") guia.irCuandoAbra(ahoraCampo, { destello: false, sinPisar: true });
      guia.alAbrirPaso();
      return;
    }
    // Que la luz cambie de campo nunca mueve la pantalla (Felipe 2026-11-05). La única excepción la pidió él: marca y proveedor recién elegidos y el
    // nombre todavía vacío llevan AL nombre, con el cursor listo (2026-10-09: en el celular la luz pasaba al nombre pero el cursor seguía en
    // «Proveedor»). Es la única pausa que la persona cierra eligiendo, no escribiendo, así que nadie está tecleando en otro lado.
    if (ahoraCampo && previa.ahora !== ahoraCampo && ahoraCampo !== escribiendoEn && !estaEscribiendo()) {
      if (previa.ahora === "marca" && ahoraCampo === "nombre" && referencia.trim() === "") irAlIdCampo("nombre", { destello: false, cursor: true });
    }
    // `referencia` se lee solo cuando cambia el campo de turno: no debe disparar el efecto en cada letra.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paso, ahoraCampo, guia]);

  function estadoPaso(n: NumeroPaso): "abierto" | "hecho" | "pendiente" {
    if (n === paso) return "abierto";
    // ✓ solo si la persona ya abrió el paso y no le falta nada (ADR-0284); ver `pasoConfirmado`.
    return pasoConfirmado({ paso: n, abierto: paso, vistos, problemas }) ? "hecho" : "pendiente";
  }

  const precioNum = Number(precioBase);
  const costoNum = Number(costoBase);
  // La cuenta única (ADR-0668, Felipe 2026-11-15): la cifra grande, su línea en soles y la ficha dicen lo mismo que Recibir. Todas las
  // prendas igual, con o sin factura: a la venta se le quita la parte de SUNAT; ámbar si el precio queda bajo el objetivo (ADR-0700).
  const listasDeRasgos = useListasDeRasgos();
  const reglasDePrecio = useReglasDePrecio();
  const rasgos = rasgosEfectivos(eleccionRasgos, reglasDePrecio.casillas, {
    tejidoSeNota: !!tejidoId && listasDeRasgos.tejidosQueSeNotan.has(tejidoId),
    marcaConocida: !!marcaId && listasDeRasgos.marcasConocidas.has(marcaId),
  });
  const margenObjetivo = useMargenObjetivo(rasgos);
  const margenVivo = costoBase.trim() === "" ? null : margenALaVista(costoBase, precioBase, margenObjetivo);
  // El sugerido de la regla (base + lo que la prenda tiene), para escribirlo de un toque. Sin costo no hay de dónde sacarlo.
  const costoLeido = montoEscrito(costoBase);
  const precioSugerido = costoLeido !== null && costoLeido > 0 ? sugerirPrecio({ costo: costoLeido, reglas: reglasDePrecio, rasgos }) : null;
  const margen = margenVivo?.pct ?? null;
  const nivel = margenVivo ? (margenVivo.tono === "pierdes" ? "negativo" : margenVivo.tono) : null;
  const sugerido = categoriaId ? contexto.costoSugerido[categoriaId] : undefined;

  // Sin fila de «más usados» (Felipe, 2026-09-28): los colores se eligen buscándolos o en la carta por familia.
  const { grupos } = useMemo(() => ordenarColores(colores, contexto.usoColores[categoriaId] ?? {}, FAMILIAS_COLOR), [colores, contexto.usoColores, categoriaId]);
  const colorPorCodigo = (cod: string) => colores.find((c) => c.codigo === cod);
  const coloresDatos = coloresElegidos.map((cod) => colorPorCodigo(cod)).filter((c): c is NonNullable<typeof c> => Boolean(c));

  // ---------- código previsto ----------
  const base = codigoBasePrevisto(categoria?.prefijo ?? null, categoria?.prefijo ? (contexto.correlativos[categoria.prefijo] ?? 0) : null);

  // Las etiquetas de campaña que ya rigen sobre esta categoría se aplican solas: elegirlas a mano sería redundante y las
  // dejaría duplicadas en cada variante. Si la persona eligió una y DESPUÉS cambió a una categoría que la cubre, no se manda.
  const { cubiertas: campanasQueAplican } = repartirEtiquetas(vocabEtiquetas, { categoriaId });
  const etiquetasAManda = etiquetasElegidas.filter((id) => {
    const et = vocabEtiquetas.find((x) => x.id === id);
    return et ? !campanasQueAplican.some((c) => c.id === et.id) : false;
  });

  // Lo que la caja cobrará hoy (y la etiqueta impresa dirá): las elegidas a mano más las que la categoría aplica sola.
  const campanaHoy = campanaDelAlta(
    [...etiquetasAManda.map((id) => vocabEtiquetas.find((x) => x.id === id)).filter((x): x is NonNullable<typeof x> => Boolean(x)), ...campanasQueAplican],
    precioNum > 0 ? precioNum : null,
    hoyLima(),
    descuentoDeCampana,
  );

  const nombresEtiquetas = etiquetasAManda.map((id) => vocabEtiquetas.find((e) => e.id === id)?.nombre).filter((n): n is string => Boolean(n));

  const fotosOrdenadas = ordenarFotosAlta(fotos, coloresElegidos);
  // «Catálogo con IA» (2026-11-13): la foto de catálogo de cada color se prepara en su fila mientras se sigue; al crear, se espera.
  const catalogo = useCatalogoIAAlta({
    // Al encender la IA, también se preparan las fotos que esperan su color, no solo las ya puestas (Felipe 2026-11-16).
    fotosEnCurso,
    // Mientras se crea no se pide ninguna IA (tampoco desde el «Volver a intentar» de un aviso).
    bloqueado: cargando,
    disponible: catalogoIADisponible,
    fotos,
    setFotos,
    colores: coloresElegidos,
    nombreColor: (c) => (c === null ? "todos los colores" : (colorPorCodigo(c)?.nombre ?? c)),
    // Categoría, tipo, tejido y patrón se eligen ANTES que las fotos (pasos 1 y 2): la IA recibe qué es la prenda y no lo adivina de cómo cuelga.
    prenda: { prefijo: categoria?.prefijo, tipo: tipo === TIPO_LIBRE ? null : tipo, tejido: tejidoTexto, patron: patronTexto },
  });
  // Al crear se lee la lista de DESPUÉS de esperar a la IA, no la de cuando se tocó «Crear».
  const fotosRef = useRef(fotos);
  useEffect(() => {
    fotosRef.current = fotos;
  }, [fotos]);

  // ---------- guardar ----------
  // Un segundo clic (o Enter) mientras el alta viaja no la manda otra vez: con el mismo token la base devuelve el mismo producto y no
  // duplica el stock, pero las fotos se suben DESPUÉS de cada respuesta y quedarían dos veces (/chaos de Catálogo 2026-10-14, DC-01).
  const enviando = useRef(false);
  const frenoCantidades = useRef<() => boolean>(null);
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (enviando.current) return;
    // Lo escrito en la tabla no valió: antes de seguir con lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (frenoCantidades.current?.()) return;
    enviando.current = true;
    try {
      await crear();
    } finally {
      enviando.current = false;
    }
  }

  async function crear() {
    if (!puedeGuardar) {
      // No debería pasar (el botón está apagado y Enter en un campo no envía), pero un envío programático llegaría hasta acá.
      avisar.error(problemas[0]?.texto ?? "Falta completar el formulario.");
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    const costoDeTodas = costoBase.trim() === "" ? 0 : costoNum;
    const variantes = celdasIncluidas.map((c) => {
      // Cada celda lleva su precio y su costo propios (pestañas «Precios» y «Costos» de la tabla); vacía = el de todas.
      const precio = montoDeCelda(overridePrecio[c.clave], precioNum);
      const costo = montoDeCelda(overrideCosto[c.clave], costoDeTodas);
      // Solo viaja la cantidad de la celda que tiene stock: sin la clave, la base no carga nada (y no inventa un cero).
      const cantidad = leerCantidad(cantidades[c.clave] ?? "") ?? 0;
      return { talla_id: c.tallaId, color_codigo: c.color, precio, costo, ...(cantidad > 0 ? { cantidad } : {}) };
    });
    // La misma regla que Editar producto (`precioValido`): mayor que 0. `problemasAlta` ya lo frena; esto es por si llega un envío
    // programático (ADR-0384).
    if (variantes.some((v) => !precioValido(v.precio))) {
      avisar.error("Una de las celdas tiene un precio en 0 o inválido.");
      return;
    }
    if (variantes.some((v) => !Number.isFinite(v.costo) || v.costo < 0)) {
      avisar.error("Una de las celdas tiene un costo inválido.");
      return;
    }
    const conStock = stock.total > 0;

    // Dos altas sin red con el mismo nombre: la segunda la rechazaría la base al subir. Mejor decirlo ahora.
    if (nombreEnCola(colaOffline.cola, nombreFinal)) {
      avisar.error(`«${nombreFinal}» ya está guardado sin conexión en este equipo, esperando subir.`, { enfocar: "nombre-producto" });
      return;
    }

    setCargando(true);
    const supabase = createClient();
    const params = {
      p_referencia: nombreFinal,
      p_categoria_id: categoriaId,
      p_variantes: variantes,
      p_descripcion: descripcion.trim() || undefined,
      p_token: token.current,
      p_tejido_id: tejidoId || undefined,
      p_patron_id: patronId || undefined,
      p_confirmo_distinto: confirmo,
      // Solo si se eligió una: sin la clave, la base (aun la que todavía no tiene el SQL de temporadas) crea igual.
      p_temporada: temporadaParaAlta(temporada),
      p_etiqueta_ids: etiquetasAManda.length > 0 ? etiquetasAManda : undefined,
      // Pueden faltar (ADR-0283): sin la clave, el producto nace sin marca o sin proveedor y se completa al editarlo.
      p_marca_id: marcaId || undefined,
      p_proveedor_id: proveedorId || undefined,
      // Paso 4 (ADR-0212): la tienda y el destino solo viajan si hay stock que cargar.
      p_ubicacion_id: conStock ? destino.ubicacionId : undefined,
      p_al_piso: conStock && destino.separaPiso && lugarCarga === "piso",
    };
    const firma = responsable.firma();
    // ADR-0463: desde una sede con dos tiendas (Lima), el alta va por `crear_producto_con_empresa` (la de siempre + la tienda, en la misma
    // transacción); sin ellas, por la de siempre y el producto nace en CAYLA. Con la carga cerrada y unidades, por `crear_producto_con_llegada`
    // (ADR-0328 act. 2026-10-28), que lleva la tienda adentro. La cola sin conexión guarda cuál usó.
    const conLlegada = cargaCerrada && conStock;
    const paramsLlegada = {
      p_referencia: params.p_referencia,
      p_categoria_id: params.p_categoria_id,
      p_variantes: params.p_variantes,
      p_ubicacion_id: destino.ubicacionId,
      p_proveedor_id: proveedorId,
      p_descripcion: params.p_descripcion,
      p_token: params.p_token,
      p_tejido_id: params.p_tejido_id,
      p_patron_id: params.p_patron_id,
      p_confirmo_distinto: params.p_confirmo_distinto,
      p_etiqueta_ids: params.p_etiqueta_ids,
      p_marca_id: params.p_marca_id,
      p_temporada: params.p_temporada,
      p_empresa_id: exigeEmpresa ? empresaId : undefined,
    };
    const rpcAlta = conLlegada ? "crear_producto_con_llegada" : exigeEmpresa ? "crear_producto_con_empresa" : "crear_producto_con_stock_inicial";
    const paramsAlta = conLlegada ? paramsLlegada : exigeEmpresa ? { ...params, p_empresa_id: empresaId, p_sede_id: destino.ubicacionId } : params;
    const { data: productoId, error, status } = await firmar(
      conDueno(
        conLlegada
          ? supabase.rpc("crear_producto_con_llegada", paramsLlegada)
          : exigeEmpresa
            ? supabase.rpc("crear_producto_con_empresa", { ...params, p_empresa_id: empresaId, p_sede_id: destino.ubicacionId })
            : supabase.rpc("crear_producto_con_stock_inicial", params),
        exigeEmpresa ? empresaId : null,
      ),
      firma,
    );

    // Sin red (ADR-0210, paso 2): el alta entra a la cola con su token y la hora de ahora. El código y el de barras los
    // pone la base al subir (nunca el navegador); las fotos esperan en IndexedDB y suben después del producto.
    if (error && debeEncolarse(error, status)) {
      // Con stock, la carga firma con el responsable (`fn_actor_persona_id`): al subir, la base tiene que mirar si estaba de
      // turno a la HORA DEL ALTA (`x-momento`, como la venta sin conexión), no a la hora en que volvió la red. Sin esto, un
      // alta hecha a las 7 p. m. que sube al día siguiente se rechazaría porque la persona ya marcó su salida.
      const firmaCola = conStock ? responsable.firma(new Date().toISOString()) : firma;
      const op = nuevaOperacion({
        token: token.current,
        rpc: rpcAlta,
        params: paramsAlta,
        firma: firmaCola,
        dueno: exigeEmpresa ? empresaId : null,
        resumen: `${nombreFinal} · ${variantes.length} variante${variantes.length === 1 ? "" : "s"}${conStock ? ` · ${stock.total} u.` : ""} · ${categoria?.nombre ?? ""}`,
      });
      if (!colaOffline.encolar(op)) {
        setCargando(false);
        avisar.error("Se cortó el internet y este navegador no pudo guardar el producto.", { detalle: "El formulario sigue lleno: vuelve a crear cuando regrese la conexión." });
        return;
      }
      const fotosGuardadas = await guardarFotos(
        token.current,
        nombreFinal,
        fotosOrdenadas.map((f) => ({ archivo: f.archivo, colorCodigo: f.colorCodigo })),
      );
      fotos.forEach((f) => URL.revokeObjectURL(f.vista));
      setFotos([]);
      setCargando(false);
      setCopiadoDe(null);
      avisar.aviso("Producto guardado sin conexión", {
        detalle: nombreProveedor.trim()
          ? "Recibe su código cuando vuelva el internet. Cómo lo llama el proveedor no viaja sin conexión: agrégalo después en Editar producto."
          : "Recibe su código cuando vuelva el internet.",
      });
      setCreado({
        id: null,
        nombre: nombreFinal,
        categoria: `${familia?.nombre ?? ""} › ${categoria?.nombre ?? ""}`,
        variantes: variantes.length,
        colores: coloresDatos.filter((c) => celdasIncluidas.some((x) => x.color === c.codigo)),
        fotos: { subidas: 0, fallidas: fotosGuardadas ? [] : fotosOrdenadas.map((f) => `${f.archivo.name}: este navegador no pudo guardarla`), coloresConFoto: [] },
        stock: conStock ? { unidades: stock.total, donde: destinoTexto, llegadaDe: conLlegada ? proveedorNombre || "su proveedor" : null } : null,
        sinMarcaProveedor: textoLoQueFalta(marcaId, proveedorId),
        fotosEnEspera: fotosGuardadas ? fotosOrdenadas.length : 0,
        token: op.token,
      });
      return;
    }
    // Solo si la base rechazó por el responsable (ya no está presente…) se suelta y se relee la lista. Si salió bien NO: la
    // identidad se conserva para «Crear otro parecido» (Felipe, 2026-09-29) y se acaba al salir de la pantalla.
    if (error) responsable.despues(error);

    if (error || !productoId) {
      setCargando(false);
      const lectura = leerErrorAlta(error);
      if (lectura.tipo !== "otro") {
        // Otra persona creó el mismo nombre mientras esta llenaba el formulario: se muestra en el paso 2, no solo en un aviso.
        parecidos.reintentar();
        irAPaso(2);
        avisar.error(lectura.mensaje, { enfocar: "nombre-producto" });
        return;
      }
      avisar.error(traducirError(error, "crear el producto"));
      // La carga de la sede se cerró con el formulario abierto (pasada la medianoche del último día): la página vuelve a leer el
      // cierre y el paso 4 apaga «Cuántas tienes hoy»; lo escrito no se pierde y el producto se puede crear sin unidades (ADR-0328).
      if (esRechazoPorCargaCerrada(error)) router.refresh();
      return;
    }

    // El producto YA existe. Cómo lo llama el proveedor va aparte (ADR-0556): si falla (o la base todavía no tiene la función), la prenda queda
    // creada igual y se dice dónde completarlo.
    if (nombreProveedor.trim()) {
      const { error: errorProveedor } = await firmar(supabase.rpc("fijar_nombre_proveedor", { p_producto_id: productoId, p_nombre: nombreProveedor.trim() }), firma);
      if (errorProveedor) avisar.aviso("La prenda se creó, pero no se guardó cómo la llama el proveedor.", { detalle: "Agrégalo en Editar producto." });
    }
    // Lo que la prenda tiene (ADR-0700), igual: aparte y después. Si falla, la prenda se mide con la base hasta que se marque en Editar producto.
    const rasgosParaGuardar = eleccionParaGuardar(eleccionRasgos, reglasDePrecio.casillas);
    if (rasgosParaGuardar) {
      const { error: errorRasgos } = await firmar(supabase.rpc("guardar_rasgos_de_producto" as never, { p_producto_id: productoId, ...rasgosParaGuardar } as never), firma);
      if (errorRasgos) avisar.aviso("La prenda se creó, pero no se guardó lo que tiene.", { detalle: "Márcalo en Editar producto." });
    }

    // Recién ahora suben las fotos: una que falle no deshace nada, se dice en la pantalla de éxito. Antes se espera a la IA: si una foto de
    // catálogo venía en camino, se sube ella (con su real al lado) y no la real sola.
    const paraSubir = ordenarFotosAlta(await catalogo.esperar(fotosRef.current), coloresElegidos);
    const fallidas: string[] = [];
    const conFoto = new Set<string>();
    let subidas = 0;
    if (paraSubir.length > 0) {
      const filas: { producto_id: string; url: string; orden: number; es_principal: boolean; color_codigo: string | null }[] = [];
      for (const f of paraSubir) {
        const r = f.ia?.usar ? await subirParDeCatalogo(supabase, f.archivo, f.ia.png) : await subirFotoProducto(supabase, f.archivo);
        if ("error" in r) {
          fallidas.push(`${f.archivo.name}: ${r.error}`);
          continue;
        }
        // La principal es la primera que SÍ subió (si la del primer color falló, la toma la siguiente).
        filas.push({ producto_id: productoId, url: r.url, orden: filas.length, es_principal: filas.length === 0, color_codigo: f.colorCodigo });
      }
      if (filas.length > 0) {
        const { error: errFotos } = await supabase.from("producto_fotos").insert(filas);
        if (errFotos) fallidas.push(traducirError(errFotos, "guardar las fotos"));
        else {
          subidas = filas.length;
          filas.forEach((f) => f.color_codigo && conFoto.add(f.color_codigo));
        }
      }
      fotos.forEach((f) => URL.revokeObjectURL(f.vista));
      setFotos([]);
    }
    setCargando(false);

    setCopiadoDe(null);
    setCreado({
      id: productoId,
      nombre: nombreFinal,
      categoria: `${familia?.nombre ?? ""} › ${categoria?.nombre ?? ""}`,
      variantes: variantes.length,
      // Solo los colores que quedaron en alguna variante: uno desmarcado en la tabla no necesita foto.
      colores: coloresDatos.filter((c) => celdasIncluidas.some((x) => x.color === c.codigo)),
      fotos: { subidas, fallidas, coloresConFoto: [...conFoto] },
      stock: conStock ? { unidades: stock.total, donde: destinoTexto, llegadaDe: conLlegada ? proveedorNombre || "su proveedor" : null } : null,
      sinMarcaProveedor: textoLoQueFalta(marcaId, proveedorId),
    });
  }

  // «Crear otro parecido»: conserva lo que casi seguro se repite y limpia lo que casi seguro cambia.
  function otroParecido() {
    if (!creado) return;
    setCopiadoDe(creado.nombre);
    setCreado(null);
    setReferencia("");
    setExisteRespuesta(null);
    setNombreProveedor("");
    setEleccionRasgos({});
    setDescripcion("");
    parecidos.reiniciar();
    setColoresElegidos([]);
    setExcluidas(new Set());
    setOverridePrecio({});
    setOverrideCosto({});
    // Las cantidades son de ESA prenda: la parecida se cuenta de nuevo. Dónde están (piso o almacén) sí se conserva.
    setCantidades({});
    setSinStock(false);
    setCostoTocado(true); // el costo ya es el de la prenda anterior: no volver a sugerir encima
    token.current = crypto.randomUUID(); // un producto nuevo es una operación nueva, no un reintento
    // El correlativo del código previsto ya cambió (y un color creado aquí ya viene en la lista). Sin red NO se relee: la relectura
    // fallaría y Next caería a una navegación completa, que sin internet deja la pestaña en blanco.
    if (creado.id) router.refresh();
    // Los colores y las cantidades son de la prenda nueva: los pasos 3 y 4 vuelven a estar por visitar.
    setVistos(new Set([1, 2]));
    setPaso(2);
    setTimeout(() => document.getElementById("nombre-producto")?.focus(), 50);
  }

  const etiquetaNivel = { negativo: "Pierdes dinero en cada venta", bajo: "Bajo tu objetivo", normal: "Buen precio" } as const;

  if (creado) {
    // Un alta guardada sin conexión se sigue en la cola: la pantalla cambia sola cuando sube (o si la base la rechaza).
    const enCola = creado.token ? colaOffline.cola.find((o) => o.token === creado.token) : undefined;
    const subida = estadoSubidaSinConexion({ token: creado.token, descartado: creado.descartado, enCola });
    // Descartar también la saca de la cola: se anota aparte para que la pantalla no la lea como «subió».
    const descartar = (tokenOp: string) => {
      colaOffline.descartar(tokenOp);
      if (tokenOp === creado.token) setCreado((c) => (c ? { ...c, descartado: true } : c));
    };
    return (
      <div className="space-y-4">
        {subida === "rechazada" && <ColaOfflineAviso cola={colaOffline.cola} onDescartar={descartar} uno="prenda nueva" varias="prendas nuevas" />}
        <ProductoCreado creado={creado} onOtroParecido={otroParecido} subida={subida} />
      </div>
    );
  }

  // ---------- lo contestado en cada paso: sale al dejar el mouse sobre su punto de avance ----------
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  // Lo que dice «Temporada y etiquetas · opcional» plegado: solo lo que se eligió a propósito.
  const resumenMas =
    [temporada !== SIN_PROPIA ? nombreTemporada(listaTemporadas, temporada) : null, nombresEtiquetas.length ? plural(nombresEtiquetas.length, "etiqueta", "etiquetas") : null]
      .filter(Boolean)
      .join(", ") || null;
  const resumen: Record<NumeroPaso, string> = {
    1: categoria ? `${empresa ? `${empresa.nombre} · ` : ""}${familia?.nombre ?? ""} › ${categoria.nombre}` : "",
    2: [nombreFinal, marcaNombre, tejidoTexto, patronTexto].filter(Boolean).join(" · "),
    // «26–42 (9) · 8 colores · 68 variantes · 7 fotos»: con muchas tallas se leen primera–última y cuántas.
    3: tallasOrdenadas.length
      ? [
          textoTallas(tallasOrdenadas.map((t) => t.texto)),
          coloresElegidos.length ? plural(coloresElegidos.length, "color", "colores") : "sin color",
          plural(celdasIncluidas.length, "variante", "variantes"),
          fotos.length ? plural(fotos.length, "foto", "fotos") : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : "",
    4: [
      precioNum > 0 ? `S/\u00a0${precioNum.toFixed(2)}` : null,
      stock.total > 0 ? `${plural(stock.total, "unidad", "unidades")} · ${destinoTexto}` : sinStock ? "Sin stock todavía" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  };

  const ejesActuales = (sin?: "tallas" | "tejidos" | "patrones") => ({
    tallaIds: sin === "tallas" ? [] : tallasCategoria.map((t) => t.id),
    tejidoIds: sin === "tejidos" ? [] : tejidosCategoria.map((t) => t.id),
    patronIds: sin === "patrones" ? [] : patronesCategoria.map((t) => t.id),
  });

  // ---------- el pie de cada paso: qué falta, o la acción que lo cierra ----------
  const textoCrear = cargando ? (fotos.length > 0 ? "Creando y subiendo fotos…" : "Creando…") : "Crear producto";
  function pie(n: NumeroPaso) {
    if (n === 1) return undefined; // elegir la categoría ya pasa al paso 2
    const { texto: textoBase, listo: listoBase } = piePaso(problemas, n, responsableAlta);
    // Con algo por hacer (aunque solo sea una sugerencia, los colores) el pie no dice «Listo»: lo dice «Falta: …», tocable.
    const faltan = faltanHastaElPaso(campos, n);
    // «Revisa: 2 parecidas · Ver» (solo el paso 2): lo que conviene mirar antes de seguir. No es una falta ni apaga «Seguir» (ese `disabled` sigue siendo
    // solo `faltaDelPasoProblema`); solo le quita el pulso de «ya puedes seguir» y el «Listo».
    const revisa = n === 2 ? parecidos.pieRevisa : null;
    const listo = listoBase && faltan.length === 0 && !revisa;
    // Lo que lee el lector de pantalla cuando «Falta: …» está a la vista: por qué «Crear» espera, o qué hay por revisar.
    const texto = n === 2 ? (parecidos.motivoBloqueo ?? revisa ?? textoBase) : textoBase;
    // «← Atrás» (Felipe, 2026-10-06): vuelve al paso anterior sin borrar nada de lo llenado. Va antes de la acción que cierra el paso.
    const atras = (
      <Volver onClick={() => irAPaso((n - 1) as NumeroPaso)} deshabilitado={cargando} a="Volver al paso anterior" />
    );
    const cierre =
      // Una `key` por botón: sin ella, React reusa el MISMO <button> y «Seguir» del paso 3 se volvía `submit` antes de que el navegador
      // terminara el clic, y creaba la prenda sin pasar por el paso 4 (lib/botones-que-cambian-de-tipo.test.ts).
      n < 4 ? (
        <button
          key="seguir"
          type="button"
          onClick={() => irAPaso((n + 1) as NumeroPaso)}
          disabled={Boolean(faltaDelPasoProblema(problemas, n))}
          className={`btn-cayla btn-primario ${listo ? "hilo-seguir" : ""}`}
        >
          <span className="flex items-center gap-2">
            Seguir
            <ArrowRight aria-hidden className="-my-1 h-4 w-4 shrink-0" />
          </span>
        </button>
      ) : (
        // El paso 4 cierra el alta: aquí termina la persona, así que aquí está «Crear» (la ficha conserva el suyo).
        <button
          key="crear"
          type="submit"
          disabled={cargando || !puedeGuardar || !responsable.listo}
          title={responsable.motivo ?? undefined}
          className={`btn-cayla btn-primario ${listo && !cargando ? "hilo-seguir" : ""}`}
        >
          {textoCrear}
        </button>
      );
    const accion = (
      <>
        {atras}
        {cierre}
      </>
    );
    const faltanTocables = faltan.length > 0 ? <FaltanDelPaso faltan={faltan} ahora={ahoraCampo} onIr={irACampo} /> : undefined;
    return {
      texto,
      listo,
      accion,
      faltan: revisa ? <PieConParecidas faltan={faltanTocables} revisa={<RevisaParecidasDelPaso texto={revisa} onVer={() => parecidos.abrirHoja()} />} /> : faltanTocables,
    };
  }

  function cuerpo(n: NumeroPaso) {
    if (n === 1) {
      return (
        <div className="space-y-3">
          <p className="text-sm text-taupe">
            La categoría trae el código, las tallas y los tejidos.
          </p>
          {/* Sin tienda no se elige categoría (ADR-0463): se ve el camino, atenuado, y se enciende al elegir la tienda. La pregunta vive en su propia tarjeta, sobre este paso. */}
          <div inert={faltaEmpresa} className={faltaEmpresa ? "opacity-50 transition-opacity" : "transition-opacity"}>
            <ArbolCategoria familias={contexto.familias} categorias={contexto.categorias} categoriaId={categoriaId} onElegir={elegirCategoria} onCambiar={cambiarCategoria} pausado={faltaEmpresa} />
          </div>
        </div>
      );
    }
    if (n === 2) {
      const ayudaOpcional = (texto: string) => (exige ? texto : `Opcional · ${texto}`);
      return (
        <div>
          {/* Marca y proveedor va PRIMERO (Felipe, 2026-09-30): con la marca elegida la lectura de lo que ya existe de esa marca empieza antes de mirar
              «¿Ya existe?» y de escribir una letra. Sigue siendo OPCIONAL. El orden de abajo es el de ADR-0556: ¿ya existe? → tejido → patrón → detalle →
              nombre: se bautiza cuando ya se sabe qué es la prenda. */}
          <FilaAlta etiqueta="Marca y proveedor" ayuda="Quién la hace y quién te la trae · opcional" campo="marca" estado={est.marca}>
            <ElegirMarcaProveedor
              opcional
              sugerencias={false}
              marcas={listasMarca.marcas}
              proveedores={listasMarca.proveedores}
              vinculos={listasMarca.vinculos}
              onListas={setListasMarca}
              usosCategoria={contexto.parejasPorCategoria[categoriaId] ?? []}
              categoriaNombre={categoria?.nombre}
              nombresIniciales={marcaId || proveedorId ? { marca: marcaNombre, proveedor: proveedorNombre } : undefined}
              marcaId={marcaId}
              proveedorId={proveedorId}
              onElegir={(m, p, nombres) => {
                setMarcaId(m);
                setProveedorId(p);
                setMarcaNombre(nombres.marca);
                setProveedorNombre(nombres.proveedor);
              }}
              puedeCrear
            />
          </FilaAlta>
          <FilaAlta etiqueta="Cómo lo llama el proveedor" ayuda="Opcional · el nombre o código de su etiqueta o su guía: así el comprador sabe qué pedir">
            <CampoTexto
              etiqueta="Cómo lo llama el proveedor"
              caja
              maxLength={80}
              // sugerir-fijo: muestra las dos formas en que llega (un nombre o un código), no depende de la categoría ni de la marca
              placeholder="Ej. Evaluna o SS25 311"
              value={nombreProveedor}
              onChange={(e) => setNombreProveedor(e.target.value)}
            />
          </FilaAlta>
          {/* ADR-0556: antes de bautizarla, mirar lo que ya existe en la categoría. La misma prenda en otro color no se crea: se abre y se le agrega el color. */}
          {categoria && (
            <FilaAlta
              etiqueta="¿Ya existe?"
              ayuda="Si es una de estas en otro color, no la crees: ábrela y agrégale el color"
              campo={existeAplica ? "existe" : undefined}
              estado={existeAplica ? est.existe : undefined}
            >
              <YaExiste
                lista={parecidos.existentes.lista}
                cargando={parecidos.existentes.cargando}
                disponible={parecidos.existentes.disponible}
                fallo={parecidos.existentes.fallo}
                categoria={{ nombre: categoria.nombre, prefijo: categoria.prefijo, familia: categoria.familia, categoria: categoria.nombre }}
                respondido={existeRespondido}
                onResponder={setExisteRespuesta}
                onVer={(id) => parecidos.abrirHoja(id)}
              />
            </FilaAlta>
          )}

          {/* Tejido y patrón describen la prenda: van aquí, con el nombre y la marca (spike v2), no con sus variantes. */}
          {(exige || tejidosCategoria.length > 0) && (
            <FilaAlta etiqueta="Tejido" ayuda={ayudaOpcional("De qué tela es")} campo="tejido" estado={est.tejido}>
              {tejidosCategoria.length === 0 && categoria ? (
                <ConfigurarCategoria
                  tipo="tejidos"
                  categoriaId={categoriaId}
                  categoriaNombre={categoria.nombre}
                  universo={universo.tejidos}
                  ejesActuales={ejesActuales("tejidos")}
                  motivoExtra={`${familia?.nombre} exige tejido.`}
                  onGuardado={(el) => categoriaConfigurada("tejidos", el)}
                />
              ) : (
                <ElegirMuestra
                  key={categoriaId}
                  tipo="tejidos"
                  deLaCategoria={tejidosCategoria}
                  universo={universo.tejidos}
                  imagenes={contexto.imagenes.tejidos}
                  elegidoId={tejidoId}
                  onElegir={setTejidoId}
                  categoriaId={categoriaId}
                  categoriaNombre={categoria?.nombre ?? "esta categoría"}
                  familia={categoria?.familia}
                  ejesActuales={ejesActuales()}
                  onOfrecido={(v) => ofrecerValor("tejidos", v)}
                />
              )}
            </FilaAlta>
          )}

          {(exige || patronesCategoria.length > 0) && (
            <FilaAlta etiqueta="Patrón" ayuda={ayudaOpcional("El dibujo de la tela. Si no tiene, elige Liso")} campo="patron" estado={est.patron}>
              {patronesCategoria.length === 0 && categoria ? (
                <ConfigurarCategoria
                  tipo="patrones"
                  categoriaId={categoriaId}
                  categoriaNombre={categoria.nombre}
                  universo={universo.patrones}
                  ejesActuales={ejesActuales("patrones")}
                  motivoExtra={`${familia?.nombre} exige patrón.`}
                  onGuardado={(el) => categoriaConfigurada("patrones", el)}
                />
              ) : (
                <ElegirMuestra
                  key={categoriaId}
                  tipo="patrones"
                  deLaCategoria={patronesCategoria}
                  universo={universo.patrones}
                  imagenes={contexto.imagenes.patrones}
                  elegidoId={patronId}
                  onElegir={setPatronId}
                  categoriaId={categoriaId}
                  categoriaNombre={categoria?.nombre ?? "esta categoría"}
                  familia={categoria?.familia}
                  ejesActuales={ejesActuales()}
                  onOfrecido={(v) => ofrecerValor("patrones", v)}
                />
              )}
            </FilaAlta>
          )}

          <FilaAlta etiqueta="Detalle" ayuda="Opcional · corte, largo o un detalle: lo que no dice el nombre" campo="descripcion" estado={est.descripcion}>
            <CampoTexto
              etiqueta="Detalle"
              caja
              maxLength={MAX_DESCRIPCION_PRODUCTO}
              placeholder={sugerirDescripcion(contextoSugerencia).texto}
              value={descripcion}
              onChange={(e) => setDescripcion(e.target.value)}
              pie={lineaBajoNombre ? <span>Se leerá bajo el nombre: <strong className="text-tinta">{lineaBajoNombre}</strong></span> : undefined}
            />
          </FilaAlta>
          <FilaAlta etiqueta="Nombre" ayuda={tipo === TIPO_LIBRE ? "Como se lo dirías a un cliente" : "El tipo lo pone la categoría; tú escribes el resto"} campo="nombre" estado={est.nombre}>
            <div className="space-y-2">
              <NombreDePrenda
                id="nombre-producto"
                tipos={tipos}
                tipo={tipo}
                onTipo={setTipoElegido}
                valor={referencia}
                onValor={setReferencia}
                sugeridas={floresSugeridas}
                delProveedor={delProveedor}
                avisos={avisosNombre}
                placeholderLibre={sugerirNombre(contextoSugerencia).texto}
                nombreFinal={nombreFinal}
                // Con el nombre libre la caja ya es el nombre entero: solo se avisa si la base lo va a escribir distinto (mayúsculas).
                pie={
                  tipo === TIPO_LIBRE && nombreFinal && nombreFinal !== referencia.trim() ? (
                    <span>
                      Se guardará como <strong className="text-tinta">{nombreFinal}</strong>
                    </span>
                  ) : undefined
                }
              />
              <ParecidasBajoNombre p={parecidos.bajoNombre} />
            </div>
          </FilaAlta>

          <PlegableAlta titulo="Temporada y etiquetas" resumen={resumenMas} abierto={masAbierto} onAlternar={() => setMasAbierto((v) => !v)}>
            <FilaAlta
              etiqueta="Temporada"
              ayuda={`Sin año: el sistema lo sabe por la fecha en que llega. Si eliges «Ninguna», usa la de su categoría${temporadaCategoria ? ` (${temporadaCategoria})` : ""}.`}
            >
              {contexto.temporadas ? (
                <ElegirTemporada temporadas={listaTemporadas} clave={temporada} onElegir={setTemporada} />
              ) : (
                <p className="text-sm text-taupe">
                  La lista de temporadas no está disponible ahora (todavía no se activa, o no se pudo leer). Podrás ponerla después, desde la ficha del
                  producto.
                </p>
              )}
            </FilaAlta>
            <FilaAlta
              etiqueta="Insignias y campañas"
              ayuda={`Para buscar y agrupar${nombresEtiquetas.length ? ` · ${plural(nombresEtiquetas.length, "elegida", "elegidas")}` : ""}`}
            >
              <ElegirEtiquetas
                etiquetas={vocabEtiquetas}
                categoriaId={categoriaId}
                elegidas={etiquetasElegidas}
                onElegidas={setEtiquetasElegidas}
                enLinea={enLinea}
                onCreada={(e) => setEtiquetasNuevas((prev) => [...prev, e])}
              />
            </FilaAlta>
          </PlegableAlta>
        </div>
      );
    }
    if (n === 3) {
      return (
        <div>
          <FilaAlta
            etiqueta="Tallas"
            campo="tallas"
            estado={est.tallas}
            retiene="fila"
            ayuda={categoria && tallasCategoria.length > 0 ? `${categoria.nombre} ofrece ${plural(tallasCategoria.length, "talla", "tallas")}` : undefined}
            accion={
              tallasCategoria.length > 0 ? (
                <AtajosTallas deLaCategoria={tallasCategoria} universo={universo.tallas} elegidas={tallasElegidas} onElegidas={setTallasElegidas} habituales={habituales} />
              ) : undefined
            }
          >
            {tallasCategoria.length === 0 && categoria ? (
              <ConfigurarCategoria
                tipo="tallas"
                categoriaId={categoriaId}
                categoriaNombre={categoria.nombre}
                universo={universo.tallas}
                ejesActuales={ejesActuales("tallas")}
                onGuardado={(el) => categoriaConfigurada("tallas", el)}
              />
            ) : (
              <ElegirTallas
                key={categoriaId}
                deLaCategoria={tallasCategoria}
                universo={universo.tallas}
                elegidas={tallasElegidas}
                onElegidas={setTallasElegidas}
                habituales={habituales}
                categoriaId={categoriaId}
                categoriaNombre={categoria?.nombre ?? "esta categoría"}
                familia={categoria?.familia}
                ejesActuales={ejesActuales()}
                onOfrecido={(v) => ofrecerValor("tallas", v)}
                sinAtajos
              />
            )}
          </FilaAlta>

          <FilaAlta
            etiqueta="Fotos y colores"
            campo="colores"
            estado={est.colores}
            retiene="fila"
            ayuda={coloresElegidos.length ? plural(coloresElegidos.length, "color", "colores") : "Una foto por color"}
          >
            {/* Los colores salen de las fotos (ADR-0663): la carta queda para «Cambiar» y «Elegir sin foto». Es el único lugar de las fotos. */}
            {catalogo.disponible && (
              <div className="mb-2 flex justify-end" data-guia="nuevo.catalogo-ia">
                <InterruptorCatalogoIA catalogo={catalogo} disabled={cargando} />
              </div>
            )}
            <FotosYColores
              carta={colores}
              grupos={grupos}
              elegidos={coloresElegidos}
              fotos={fotos}
              onFotos={setFotos}
              onColorNuevo={(color) => setColoresNuevos((prev) => (prev.some((c) => c.codigo === color.codigo) ? prev : [...prev, color]))}
              onAgregarColor={(codigo) => setColoresElegidos((prev) => (prev.includes(codigo) ? prev : [...prev, codigo]))}
              onQuitarColor={(codigo) => {
                if (coloresElegidos.includes(codigo)) alternarColor(codigo);
              }}
              onCambiarColor={cambiarColor}
              disabled={cargando}
              guia="nuevo.fotos-colores"
              catalogo={catalogo}
              enCurso={fotosEnCurso}
              categoria={{ prefijo: categoria?.prefijo, familia: categoria?.familia, categoria: categoria?.nombre }}
            />
          </FilaAlta>

          {/* La prenda: una fila por color y una columna por talla. En el paso 4 es la MISMA tabla, con números. */}
          <div className="border-t border-sand pt-3.5">
            {tallasCategoria.length > 0 && tallasElegidas.length === 0 ? (
              <Aviso tono="info">Elige al menos una talla y aquí aparece la prenda: una fila por color, una columna por talla.</Aviso>
            ) : (
              <MatrizVariantes
                celdas={celdas}
                tallas={tallasOrdenadas.map((t) => ({ id: t.id, texto: t.texto }))}
                colores={coloresDatos}
                excluidas={excluidas}
                onExcluidas={setExcluidas}
                disabled={cargando}
              />
            )}
            {catalogo.hoja}
          </div>
        </div>
      );
    }
    // Paso 4: tres filas guiadas (ADR-0284) —costo y precio (en ese orden y con el margen al final, tarea 8 de Recibir), las unidades de hoy, quién lo registra—. Antes eran tres bloques
    // sueltos y nada decía que «cuántas hay hoy» (o «todavía no tengo») era una decisión obligatoria.
    return (
      <div>
        <FilaAlta etiqueta="Costo y precio" ayuda="El costo es opcional" campo="precio" estado={est.precio}>
          {/* Tres columnas solo si el bloque da 384 px (cada monto con su «S/» necesita ~120); si no, uno debajo del otro. */}
          <div className="@container">
            <div className="grid gap-4 @sm:grid-cols-3">
              <CampoMonto
                etiqueta="Costo"
                pie={sugerido && !costoTocado ? `Sugerido: el último en ${categoria?.nombre} (${sugerido.referencia})` : "Opcional"}
                inputMode="decimal"
                placeholder="0.00"
                value={costoBase}
                onChange={(e) => {
                  setCostoTocado(true);
                  // La misma limpieza que las celdas de la tabla: «S/ 59» pegado o «59,90» se leen bien (/chaos 2026-10-28).
                  setCostoBase(limpiarPrecio(e.target.value));
                }}
              />
              <CampoMonto etiqueta="Precio de venta" pie="Para todas las tallas y colores" inputMode="decimal" placeholder="0.00" value={precioBase} onChange={(e) => setPrecioBase(limpiarPrecio(e.target.value))} />
              {/* La tercera columna responde lo que falta saber. Con el costo y sin precio, el precio sugerido —el de tu regla: la base y lo
                  que la prenda tiene—, grande y con «Usar» (Felipe 2026-11-28: «debería ser más vistoso, no se nota»). Con el precio escrito, el
                  margen; si queda bajo el objetivo, su línea ya dice «Sube a S/ …», y con uno alto nunca se invita a bajarlo. */}
              {precioSugerido && montoEscrito(precioBase) === null ? (
                <div data-guia="alta.precio-sugerido">
                  <p className="label-cayla text-xs text-tinta/65">Precio sugerido</p>
                  <p className="font-display mt-1.5 pb-1 text-[1.75rem] leading-none tabular-nums text-tinta">{soles(precioSugerido.precio)}</p>
                  <p className="mt-1 text-sm text-secundario">Llega a tu objetivo de {precioSugerido.margen} %</p>
                  <Boton type="button" peso="fantasma" className="mt-2" disabled={cargando} onClick={() => setPrecioBase(precioSugerido.precio.toFixed(2))}>
                    Usar {soles(precioSugerido.precio)}
                  </Boton>
                </div>
              ) : (
                <div>
                  <p className="label-cayla text-xs text-tinta/65">Margen</p>
                  <p
                    className={`font-display mt-1.5 pb-1 text-[1.75rem] leading-none tabular-nums ${
                      margen === null ? "text-tinta/25" : nivel === "negativo" ? "text-rojo-profundo" : nivel === "bajo" ? "text-ambar" : "text-verde"
                    }`}
                  >
                    {margen === null ? "—" : `${margen.toFixed(0)} %`}
                  </p>
                  {/* Tarea 8 de Recibir: el margen también en soles, con la misma cuenta y los mismos colores que la línea de Recibir. */}
                  {margen !== null && <LineaMargen costo={costoBase} precio={precioBase} rasgos={rasgos} soloSoles className="mt-1" />}
                  <p className="mt-1 text-sm text-taupe">
                    {margen === null
                      ? montoEscrito(costoBase) === null
                        ? "Con el costo, se calcula"
                        : "Con el precio, se calcula"
                      : nivel === "bajo"
                        ? `Bajo tu objetivo de ${margenObjetivo} %`
                        : nivel
                          ? etiquetaNivel[nivel]
                          : ""}
                  </p>
                </div>
              )}
            </div>
          </div>
          {/* ADR-0700: lo que la prenda tiene sube su margen objetivo. Opcional: nunca frena el alta. */}
          <div className="mt-4 max-w-xl">
            <p className="label-cayla text-xs text-tinta/65">¿Qué tiene esta prenda? <span className="normal-case tracking-normal text-tenue">· opcional</span></p>
            <div className="mt-2">
              <QueTieneLaPrenda
                rasgos={rasgos}
                alCambiar={(r, v) => setEleccionRasgos((e) => ({ ...e, [r]: v }))}
                guia="alta.que-tiene"
                disabled={cargando}
                costo={costoLeido}
                tejido={tejidoTexto}
                sinVeredicto
              />
            </div>
          </div>
          {nivel === "negativo" && (
            <div className="mt-3">
              <Aviso tono="error">
                Con este precio pierdes dinero en cada venta.
              </Aviso>
            </div>
          )}
          {/* ADR-0641: la IA propone el precio mirando el costo y las parecidas; la persona decide si lo usa. Mira costos: solo quien
              ve el dinero de Compras. Aquí es una segunda opinión, chica y a pedido (Felipe 2026-11-28): el precio que manda es el sugerido. */}
          {proponePrecio && (
            <PropuestaDePrecio
              categoriaId={categoriaId}
              tejidoId={tejidoId}
              rasgos={rasgos}
              referencia={referencia}
              descripcion={descripcion}
              costoBase={costoBase}
              precioBase={precioBase}
              disabled={cargando}
              onUsar={setPrecioBase}
              discreta
            />
          )}
        </FilaAlta>

        {/* La tabla del paso 3, ahora con números: cuántas hay hoy (ADR-0212) —o, con la carga cerrada, cuántas llegaron (ADR-0328
            act. 2026-10-28)— o, en su segmento, el precio distinto. */}
        <FilaAlta
          etiqueta={cargaCerrada ? "Unidades que llegaron" : "Unidades de hoy"}
          ayuda={cargaCerrada ? `Lo que llegó del proveedor a ${destino.etiqueta}. Entra con fecha de hoy y queda como una llegada de mercadería. Si no tienes, márcalo abajo` : `Lo que ya tienes en ${destino.etiqueta}. Se escribe una sola vez: al crear, queda sellado y después se ajusta en Existencias. Si no tienes, márcalo abajo`}
          campo="stock"
          estado={est.stock}
        >
          <div className="space-y-5">
            <MatrizCantidades
              celdas={celdas}
              tallas={tallasOrdenadas.map((t) => ({ id: t.id, texto: t.texto }))}
              colores={coloresDatos}
              excluidas={excluidas}
              cantidades={cantidades}
              onCantidad={(clave, valor) => {
                setCantidades((prev) => ({ ...prev, [clave]: valor }));
                if (valor !== "" && valor !== "0") setSinStock(false); // escribir una cantidad responde la pregunta
              }}
              precioBase={precioBase}
              precios={overridePrecio}
              onPrecio={(clave, valor) => setOverridePrecio((prev) => ({ ...prev, [clave]: valor }))}
              costoBase={costoBase}
              costos={overrideCosto}
              onCosto={(clave, valor) => setOverrideCosto((prev) => ({ ...prev, [clave]: valor }))}
              destinoEtiqueta={destino.etiqueta}
              llegada={cargaCerrada}
              freno={frenoCantidades}
              teclado
            />

            {cargaCerrada && stock.total > 0 ? (
              // Una llegada entra a nombre de su proveedor (`lotes.proveedor_id`): sin él, se dice aquí mismo y se lleva a elegirlo.
              proveedorId ? (
                <p className="text-sm leading-snug text-taupe">
                  Entran {destino.separaPiso ? `al almacén de ${destino.etiqueta}` : `a ${destino.etiqueta}`} como una llegada de{" "}
                  {proveedorNombre || "su proveedor"}, con fecha de hoy.{destino.separaPiso ? " Para venderlas, primero hay que bajarlas al piso." : ""}
                </p>
              ) : (
                <Aviso
                  tono="atencion"
                  chico
                  accion={
                    <button type="button" className="btn-cayla btn-enlace" onClick={() => {
                        const marca = campos.find((c) => c.id === "marca");
                        if (marca) irACampo(marca);
                      }}
                    >
                      Elegir proveedor
                    </button>
                  }
                >
                  Lo que llegó entra a nombre de su proveedor: elígelo en «¿Cómo es?». Lo del Taller llega por Traslados.
                </Aviso>
              )
            ) : !cargaCerrada && stock.total > 0 ? (
              destino.separaPiso && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-tinta">¿Dónde están hoy?</p>
                  <div className="flex flex-wrap gap-1.5">
                    <ChipOpcion elegido={lugarCarga === "piso"} onClick={() => setLugarCarga("piso")}>
                      Colgadas en el piso de venta
                    </ChipOpcion>
                    <ChipOpcion elegido={lugarCarga === "almacen"} onClick={() => setLugarCarga("almacen")}>
                      Guardadas en el almacén
                    </ChipOpcion>
                  </div>
                  {/* Lo que cambia cada respuesta, en palabras de tienda: es lo que la persona necesita para no elegir a ciegas. */}
                  <p className="text-sm leading-snug text-taupe">
                    {lugarCarga === "piso"
                      ? "La caja las puede cobrar desde ya."
                      : lugarCarga === "almacen"
                        ? "Para venderlas, primero hay que bajarlas al piso."
                        : "Colgadas: la caja las cobra desde ya. Guardadas: primero hay que bajarlas al piso."}
                  </p>
                </div>
              )
            ) : (
              <ChipOpcion elegido={sinStock} onClick={() => setSinStock((v) => !v)}>
                Todavía no tengo unidades de este producto
              </ChipOpcion>
            )}

            {cargaCerrada ? (
              <p className="nota-cayla text-sm">
                La carga inicial de {destino.etiqueta} ya se cerró: lo que escribas aquí entra como una <strong>llegada de mercadería</strong>{" "}
                del proveedor y queda en Movimientos como «Recepción», igual que en «Llegó mercadería».
              </p>
            ) : (
              <p className="nota-cayla text-sm">
                Es la <strong>carga inicial</strong>: entra al inventario de {destino.etiqueta} sin comprobante y queda en Movimientos como «Carga
                inicial». Lo que llegue después se registra al recibirlo.
                {avisoCarga && <span className="mt-1 block font-medium text-tinta">{avisoCarga}</span>}
              </p>
            )}
          </div>
        </FilaAlta>

        {/* Quién firma el alta (ADR-0161): se elige UNA vez, arriba de los pasos (`QuienRegistra`); aquí, donde la persona
            termina, solo se ve a nombre de quién va a quedar, con la salida para cambiarlo. */}
        <FilaAlta etiqueta="Quién lo registra" ayuda="Queda a su nombre en el historial" campo="responsable" estado={est.responsable}>
          <p className="flex flex-wrap items-center gap-x-2 text-detalle">
            {quienRegistra ? <b className="font-semibold text-tinta">{quienRegistra}</b> : <span className="text-taupe">Todavía nadie</span>}
            <button type="button" onClick={irAQuienRegistra} disabled={cargando} className="btn-cayla btn-enlace text-xs leading-tight">
              {quienRegistra ? "Cambiar" : "Elegir"}
            </button>
          </p>
        </FilaAlta>
      </div>
    );
  }

  // Los puntos de avance (ADR-0260 act. 2026-10-06): cada pregunta con su estado y, al dejar el mouse encima, su resumen (contestada),
  // lo que le falta (abierta) o «—» (todavía no se llega). Un punto hecho se toca para volver a ese paso; el que no se alcanza no responde.
  const avance: PasoConNombre[] = PASOS_ALTA.map((n) => {
    const e = estadoPaso(n);
    const abrible = e !== "pendiente" || pasoAbrible(problemas, n);
    const pieN = n === 1 ? null : piePaso(problemas, n, responsableAlta);
    // Lo que falta, con los nombres de los campos («Faltan: marca y proveedor, tejido»); un paso que aún no se abrió y ya viene
    // armado dice «Por revisar» en vez de un ✓ que nadie se ganó.
    // Con UNA cosa por hacer, la frase de siempre («Elige el tejido.», «Comprobando que el nombre no exista todavía…»): dice qué hacer.
    // Con varias, la lista de lo que falta. Una sugerencia sola (colores) se dice como «Por revisar».
    const faltasN = faltanDelPaso(campos, n);
    const faltanN = faltasN.length > 1 || (faltasN.length === 1 && !faltasN[0].requerido) ? resumenFaltan(faltasN) : null;
    // En el paso 2, lo que hay por mirar de «Prendas parecidas» (candado > parecidas) va antes que «Faltan: …»: lo que falta ya se repite en el pie y en
    // cada campo, y lo parecido solo se dice aquí y en la alerta. Un paso ya ✓ sigue diciendo su resumen: mirar parecidas no le quita el ✓.
    const texto =
      e === "hecho"
        ? resumen[n] || "Listo"
        : n === 2 && abrible && parecidos.resumenAvance
          ? parecidos.resumenAvance
          : e === "abierto"
            ? (faltanN ?? (pieN && !pieN.listo ? pieN.texto : (faltaDelPasoProblema(problemas, n) ?? "Listo")))
            : abrible
              ? (faltanN ?? (faltaDelPasoProblema(problemas, n) ?? "Por revisar"))
              : "—";
    return { numero: n, nombre: NOMBRES_PUNTO[n][0], nombreCorto: NOMBRES_PUNTO[n][1], estado: e, detalle: texto === "—" ? "" : texto, abrible };
  });

  return (
    <IdentidadAltaProveedor control={responsable}>
      <RetencionLuzContexto.Provider value={retencionLuz}>
        <form
          onSubmit={onSubmit}
          // Crear un producto es un acto explícito: Enter dentro de un campo (corregir el nombre con todo ya lleno, cerrar un
          // precio) NO lo envía. Sin esto, con el resto completo, un Enter de costumbre habría creado una prenda que no se borra.
          onKeyDown={enterNoGuarda}
          className="space-y-4"
        >
          {/* El resumen a la derecha recién desde 1280 px de ventana (`xl:`): con el lateral fijo de 272 px, a 1024 la columna del formulario
              quedaba en 328 px, menos que un celular. El corte es el mismo en FichaPrevia (aside y barra), PasoAlta (pie pegado),
              ElegirColores (su barra) y alta-parecidas.css (la hoja a pantalla completa): se mueven juntos. */}
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
            <div className="min-w-0 space-y-2.5">
              {/* Los 4 puntos, pegados arriba mientras se baja por el paso (ADR-0260 act. 2026-10-06). */}
              <PuntosAvance pasos={avance} onAbrir={(n) => irAPaso(n as NumeroPaso)} />
              <div data-guia="nuevo.quien">
                <QuienRegistra control={responsable} deshabilitado={cargando} />
              </div>
              <ColaOfflineAviso cola={colaOffline.cola} onDescartar={colaOffline.descartar} uno="prenda nueva" varias="prendas nuevas" />
              {/* Sin red se puede crear el producto (sube solo), pero no lo que se crea A MITAD del alta: cada uno es su propia
                  operación y el producto necesitaría su id. Decirlo antes evita llenar un paso para chocar al final. */}
              {!enLinea && (
                <Aviso tono="atencion">
                  <strong>Sin conexión.</strong> Puedes crear el producto: queda en este equipo y recibe su código al subir. Lo que necesita internet: crear una
                  marca, un proveedor, una talla, un tejido, un patrón, un color o una etiqueta nuevos, y comprobar si el nombre ya existe (la base lo vuelve a
                  revisar al subir).
                </Aviso>
              )}
              {copiadoDe && (
                <Aviso tono="info">
                  Empiezas desde <strong>{copiadoDe}</strong>: mantuve la categoría, la marca y el proveedor, las tallas, el tejido, el patrón, la
                  temporada, el precio, el costo y las etiquetas. Cambia lo que sea distinto.
                </Aviso>
              )}
              {/* Solo el paso abierto: los demás están en los puntos de arriba. `key` lo vuelve a montar al cambiar de paso (entra con su revelado). */}
              {paso === 1 && empresas && preguntaEmpresa && (
                <TarjetaEmpresa>
                  <FilaAlta etiqueta="Tienda" campo="empresa" estado={est.empresa}>
                    <ElegirEmpresa empresas={empresas} empresaId={empresaId} onElegir={setEmpresaId} />
                  </FilaAlta>
                </TarjetaEmpresa>
              )}
              <PasoAlta key={paso} numero={paso} titulo={TITULOS[paso]} pie={pie(paso)}>
                {cuerpo(paso)}
              </PasoAlta>
            </div>

            <FichaPrevia
              datos={{
                nombre: nombreFinal,
                codigo: categoria ? base : null,
                empresa: empresa?.nombre ?? null,
                categoria: categoria ? `${familia?.nombre ?? ""} › ${categoria.nombre}` : null,
                marca: marcaId ? marcaNombre || null : null,
                tejido: tejidoTexto,
                variantes: categoria && tallasElegidas.length > 0 ? celdasIncluidas.length : null,
                hoy: stock.total > 0 ? stock.total : sinStock ? 0 : null,
                precio: precioNum > 0 ? precioNum : null,
                margen,
                campana: campanaHoy,
                colores: coloresDatos.map((c) => ({ codigo: c.codigo, hex: c.hex })),
                foto: fotosOrdenadas[0]?.vista ?? null,
                fotos: fotos.length,
                siguiente: siguienteDelAlta(problemas, responsableAlta),
                guia: hilo ? { texto: hilo.campo.pendiente, nombre: hilo.campo.nombre, bloquea: hilo.bloquea, onIr: () => irACampo(hilo.campo) } : null,
              }}
              cargando={cargando}
              onCancelar={() => salida.pedirSalir("/productos")}
              parecidas={parecidos.ficha}
            />
          </div>
          {salida.aviso}
        </form>
      </RetencionLuzContexto.Provider>
    </IdentidadAltaProveedor>
  );
}
