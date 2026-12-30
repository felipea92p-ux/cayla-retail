"use client";

import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, CampoMonto, CampoTexto } from "@/components/ui/campos";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { TituloGrupo, TituloSeccion } from "@/components/ui/TituloSeccion";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { useValidarAlSalir } from "@/components/ui/useValidarAlSalir";
import { Volver } from "@/components/ui/Volver";
import { leerCostoCierre } from "@/lib/recepcion-conteo-reglas";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import { ElegirColores } from "@/components/alta-producto/ElegirColores";
import { ElegirMuestra } from "@/components/alta-producto/ElegirMuestra";
import { ElegirEtiquetas } from "@/components/alta-producto/ElegirEtiquetas";
import { ElegirTemporada } from "@/components/alta-producto/ElegirTemporada";
import { PlegableAlta } from "@/components/alta-producto/piezas";
import type { EtiquetaAlta } from "@/lib/alta-producto-datos";
import { unirEtiquetas } from "@/lib/etiquetas-alta-reglas";
import { nombreTemporada, SIN_PROPIA } from "@/lib/temporada-reglas";
import { useEnLinea } from "@/lib/useEnLinea";
import { ElegirTallas } from "@/components/alta-producto/ElegirTallas";
import { ID_QUIEN_REGISTRA, IdentidadAltaProveedor } from "@/components/alta-producto/IdentidadAlta";
import { NombreDePrenda } from "@/components/alta-producto/NombreDePrenda";
import { PuntosAvance } from "@/components/alta-producto/PuntosAvance";
import { PropuestaDePrecio, adelantarPropuestaDePrecio } from "@/components/alta-producto/PropuestaDePrecio";
import { useListasDeRasgos, useReglasDePrecio } from "@/components/ReglasDePrecio";
import { LoQueTieneLaPrenda } from "@/components/recepcion-envio/LoQueTieneLaPrenda";
import { eleccionDeRasgos, rasgosEfectivos, sugerirPrecio } from "@/lib/margen-por-rasgos";
import { esFuncionAusente, soles } from "@/lib/compras-reglas";
import { ComboResponsable } from "@/components/ComboResponsable";
import { InterruptorCatalogoIA } from "@/components/alta-producto/FotosDeColores";
import { FotosYColores, useFotosEnCurso } from "@/components/alta-producto/FotosYColores";
import { lugarDeLasFotosNuevas } from "@/lib/fotos-y-colores-reglas";
import { esFotoIA } from "@/lib/foto-catalogo-reglas";
import type { FotoPendiente } from "@/components/alta-producto/FotosAlta";
import { useCatalogoIAAlta } from "@/components/alta-producto/useCatalogoIAAlta";
import { createClient } from "@/lib/supabase/client";
import { subirFotoProducto, subirParDeCatalogo } from "@/lib/producto-fotos";
import { leerPermisoDeFotos, type PermisoDeFotos } from "@/lib/foto-catalogo-cliente";
import type { FotoInicial } from "@/lib/recepcion-foto-reglas";
import { FotoContada, useFotoContada } from "@/components/recepcion-envio/FotoContada";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { claveCelda, leerErrorAlta, ordenarFotosAlta, textoFotosSinColor, type ColorAlta } from "@/lib/alta-producto";
import type { ValorVocabulario } from "@/lib/catalogo-v2";
import { agruparPorFamilia } from "@/lib/colores-familias";
import { familiaEnCarta } from "@/lib/color-estampado-reglas";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { avisosDelNombre, floresLibres, otrosTipos, tiposDeCategoria } from "@/lib/nombre-de-prenda";
import { sugerirDescripcion, sugerirNombre } from "@/lib/sugerencias-alta-producto";
import type { ControlResponsable } from "@/lib/useResponsable";
import { anotarFotosAlRecibir, leerFotosPorColor, prepararPrendaAlRecibir } from "@/lib/recepcion-envio-acciones";
import { fichaDeLaAnterior, loQueLlena, recordarPrenda, type DatoDeLaAnterior, type PrendaAnterior } from "@/lib/recepcion-igual-que-anterior";
import { FichaDeLaAnterior } from "@/components/recepcion-envio/FichaDeLaAnterior";
import {
  AVISO_DE_CORTE_PRENDA,
  argsPrepararPrenda,
  borradorDePrenda,
  camposDelPaso,
  camposDePrenda,
  combinacionesDeLaHoja,
  costoComoTexto,
  mensajeDeLaRecepcion,
  detalleDeFotosQueFallaron,
  pedidosDeFotos,
  type FotoParaAnotar,
  nombreDeLaHoja,
  nombreInicialDeLaHoja,
  PASOS_PRENDA,
  pasoAbrible,
  pasoConFalta,
  pidePatron,
  pideTejido,
  primerPasoConFalta,
  textoDeLoQueSeCrea,
  TOPES_PRENDA,
  type BorradorPrenda,
  type CategoriaParaRecibir,
  type ContextoPrenda,
  type PrendaRecepcion,
  type VocabularioParaRecibir,
} from "@/lib/recepcion-envio-reglas";

// La hoja de la prenda al recibir (ADR-0362, fase 4; decisiones 21 y 49): quien recibe CREA la prenda que llegó, ahí mismo, con las tallas y
// los colores que vinieron y el precio de venta que sugirió quien compró ya puesto («Es nueva»); o le suma a una que ya existe las tallas o
// colores que le faltan («+ talla o color»). Escribe con `preparar_prenda_al_recibir`, que llama al alta de siempre
// (`crear_producto_con_variantes`): sus candados mandan (nombre único en la marca, talla de la categoría, color activo, precio mayor que 0)
// y sus mensajes llegan tal cual. La categoría y la marca son las de la línea: no se eligen aquí.
//
// Crear la prenda va como Nuevo producto (Felipe 2026-11-03: las colaboradoras ya saben usarlo): los mismos pasos y las mismas piezas, sin lo
// que aquí sobra. La categoría ya viene de la línea; temporada e insignias se ponen después en Productos. Solo el precio y lo que hace falta
// para contarla son obligatorios: tejido y patrón no (20261104003000). Lo creado aquí no sale solo en la tienda web.
//
// FOTOS (Felipe 2026-11-13: «que crear producto desde recibir mercadería también pida fotos y allí también esté lo de la IA»): en «Tallas y
// colores», los colores salen de las fotos (ADR-0663): «Fotos y colores», la misma pieza de Nuevo producto (`FotosYColores`), con «Catálogo
// con IA» al lado. Se ofrece a quien puede guardarlas al recibir (`fn_puede_guardar_fotos_al_recibir`: quien edita el catálogo o ve Recibir,
// ADR-0737; se pregunta a `GET /api/fotos/catalogo`). Se suben al crear, después de la prenda y esperando a la IA, como en Nuevo producto, y
// las anota `anotar_fotos_al_recibir` (Felipe 2026-12-07: «en la prenda, y nadie revisa ni aprueba»); una que falle no deshace la prenda. Al
// sumar un color a una prenda que ya existe también se sube su foto (Felipe 2026-11-14).
//
// Los ejemplos de la caja siguen a la categoría (ADR-0290). La guía de foco enciende lo que sigue dentro del paso (ADR-0284). Un token por hoja:
// un doble clic o un reintento no crea dos prendas.

export type DestinoHoja = {
  modo: "nueva" | "agregar";
  despachoId: string;
  /** La línea del envío; `null` = algo que no estaba en la guía (entonces van la categoría y la marca elegidas). */
  despachoItemId: string | null;
  categoriaId: string;
  /** Vacío = sin marca (ADR-0393, 2026-10-14): la prenda nace sin marca y se completa en Editar producto. */
  marcaId: string | null;
  marcaNombre: string;
  /** Lo que dice la orden de esta prenda («Chompa cuello alto»): se ofrece como nombre. */
  descripcionOrden: string | null;
  /** El nombre que la persona ya escribió al contar: llena la caja. Un nombre provisional («Blusa 1») no viene aquí. */
  nombreEscrito?: string | null;
  /** Lo que escribió al contar para no confundirlo con otro: llena el detalle. */
  nota?: string | null;
  precioSugerido: number | null;
  /** ADR-0700: lo que marcó quien compró en la línea (vacío fuera de la guía). Sube el margen objetivo; aquí se ve, no se corrige. */
  rasgosDeCompra?: readonly string[];
  /** ADR-0700: el precio al que quien compró la vio en otra tienda, el techo del sugerido. */
  precioVistoAfuera?: number | null;
  costoUnitario: number | null;
  /** En «agregar»: la prenda que ya existe. */
  prenda: PrendaRecepcion | null;
  /** Algo fuera de la guía en un envío de dos o más proveedores: de cuál es (`null` en una línea o con un solo proveedor). */
  proveedorId: string | null;
  /** En «agregar»: la talla o el color que la persona pidió sumar desde la tabla, ya marcados. */
  pedidas?: { tallaId?: string; colorCodigo?: string };
  /**
   * En «agregar», abierta desde la tabla de tallas del conteo (ADR-0645): las tallas y los colores que la tabla muestra. La hoja arranca con eso marcado y devuelve lo que quedó
   * marcado, para que la tabla muestre justo eso. Felipe 2026-11-11: agregar una talla o un color abre esta hoja completa, no un combo con buscador.
   */
  enTabla?: { tallaIds: readonly string[]; colorCodigos: readonly string[] };
};

const SIN_OFRECIDOS: Record<"tallas" | "tejidos" | "patrones", ValorVocabulario[]> = { tallas: [], tejidos: [], patrones: [] };

export function HojaPrenda({
  destino,
  categoria,
  colores: coloresIniciales,
  vocabulario,
  responsable,
  onListo,
  onCostoEscrito,
  veCosto = true,
  onUsarExistente,
  onCerrar,
  anterior,
  onRecordar,
  fotosIniciales,
  onFotoContada,
  dentroDeOtraHoja = false,
  onGuardia,
}: {
  destino: DestinoHoja;
  /** La categoría con sus tallas, tejidos y patrones; `null` si no se pudo leer el catálogo. */
  categoria: CategoriaParaRecibir | null;
  colores: ColorAlta[];
  /** Todo el vocabulario, para «Otra talla» y «Ver todos»; `null` si no se pudo leer: se elige entre lo de la categoría. */
  vocabulario: VocabularioParaRecibir | null;
  responsable: ControlResponsable;
  /** `marcas`: solo con `destino.enTabla`, las tallas y los colores que quedaron marcados. */
  onListo: (prenda: PrendaRecepcion, marcas?: { tallaIds: readonly string[]; colorCodigos: readonly string[] }) => void;
  /** ADR-0641 act. 2026-11-11: el costo que se escribió en el paso del precio, distinto del de la línea, ya leído («25.50»). Quien abre la hoja
   *  lo guarda en el envío (ADR-0737), y así llega puesto a «Llevar al stock» y al cierre. */
  onCostoEscrito?: (productoId: string, costoTexto: string) => void;
  /** ¿Se pone el costo aquí? No en algo que llegó sin aviso, si quien recibe no ve el dinero de Compras (la base se lo rechazaría): la caja
   *  no se dibuja y la prenda queda con el costo de su línea. */
  veCosto?: boolean;
  /** «Ya existe esa prenda»: la pantalla la busca y la pone en la línea. */
  onUsarExistente: (productoId: string, nombre: string) => Promise<boolean>;
  onCerrar: () => void;
  /** «Igual que la anterior» (tarea 7 de Recibir): la prenda recién creada en este envío, para ofrecer su tejido, patrón y tallas de un toque. */
  anterior?: PrendaAnterior | null;
  /** Al crear una prenda nueva: lo que se recuerda de ella para ofrecerlo en la siguiente. */
  onRecordar?: (p: PrendaAnterior) => void;
  /** La foto que se tomó al contar (ADR-0699): se ve en grande en «Cómo es», donde se cambia o se le quita el fondo, y entra a «Fotos y colores»
   *  al llegar ahí, donde sale su color. Solo al crear. */
  fotosIniciales?: readonly FotoInicial[];
  /** La foto contada quedó distinta en «Cómo es» (otra foto, o su versión sin fondo): vuelve a Contar, para que cancelar no la pierda. */
  onFotoContada?: (foto: FotoInicial, en: File) => void;
  /** «Agregar talla o color» desde la tabla de tallas (Felipe 2026-12-07, cara A de `docs/maquetas/recibir-sin-aviso-2026-12/`): se abre debajo de la
   *  tabla, en la misma hoja, sin abrir otra encima. «Cancelar» y «Listo» vuelven a la tabla (`onCerrar`, `onListo`). */
  dentroDeOtraHoja?: boolean;
  /** Dentro de otra hoja: le pasa a esa hoja cómo preguntar antes de cerrarse (las fotos que todavía no se guardaron), y `null` al irse. */
  onGuardia?: (pedir: ((hacer: () => void) => void) | null) => void;
}) {
  const nueva = destino.modo === "nueva";
  const [coloresCreados, setColoresCreados] = useState<ColorAlta[]>([]);
  const colores = useMemo(() => [...coloresIniciales, ...coloresCreados.filter((c) => !coloresIniciales.some((x) => x.codigo === c.codigo))], [coloresIniciales, coloresCreados]);
  const grupos = useMemo(() => agruparPorFamilia(colores, familiaEnCarta), [colores]);
  // Lo que se ofreció en la categoría desde esta hoja («Otra talla», «Ver todos»): la lista de la categoría ya lo trae desde ahora.
  const [ofrecidos, setOfrecidos] = useState(SIN_OFRECIDOS);

  const ctx: ContextoPrenda = useMemo(
    () => ({
      modo: destino.modo,
      tallas: [...(categoria?.tallas ?? []), ...ofrecidos.tallas.map((t) => ({ id: t.id, valor: t.texto }))],
      exigeTejidoPatron: categoria?.exigeTejidoPatron ?? false,
      tejidos: [...(categoria?.tejidos ?? []), ...ofrecidos.tejidos],
      patrones: [...(categoria?.patrones ?? []), ...ofrecidos.patrones],
      existentes: destino.prenda ? new Set(destino.prenda.variantes.map((v) => claveCelda(v.tallaId, v.colorCodigo))) : undefined,
      enTabla: destino.enTabla,
    }),
    [destino.modo, destino.prenda, destino.enTabla, categoria, ofrecidos],
  );
  const contextoNombre = { familia: categoria?.familia, prefijo: categoria?.prefijo };
  const tipos = tiposDeCategoria(contextoNombre);
  const [{ tipo, propio }, setNombreCaja] = useState(() => nombreInicialDeLaHoja(destino.nombreEscrito, tipos));
  const [borrador, setBorrador] = useState<BorradorPrenda>(() => {
    const b = borradorDePrenda(ctx, { precioSugerido: destino.precioSugerido, prenda: destino.prenda });
    const { tallaId, colorCodigo } = destino.pedidas ?? {};
    return {
      ...b,
      nombre: nueva ? nombreDeLaHoja(tipo, propio) : b.nombre,
      descripcion: nueva ? (destino.nota?.trim().slice(0, TOPES_PRENDA.descripcion) ?? "") : b.descripcion,
      tallaIds: tallaId && !b.tallaIds.includes(tallaId) ? [...b.tallaIds, tallaId] : b.tallaIds,
      colorCodigos: colorCodigo && !b.colorCodigos.includes(colorCodigo) ? [...b.colorCodigos, colorCodigo] : b.colorCodigos,
    };
  });
  // El costo, junto al precio (Felipe 2026-11-07 y 2026-11-11: «el costo y el precio siempre deben salir juntos»): viene el de la línea y se
  // corrige aquí. Se lee como en todo Recibir (`leerCostoCierre`): «S/ 25», «25,50» y «1,299.50» se entienden, y «-5» o «abc» dicen su error
  // bajo la caja al salir de ella y frenan «Crear» (`/chaos` 2026-12-07: antes se perdía sin aviso). Lo que se escribe, distinto del de la
  // línea, se guarda en el envío al crear la prenda (ADR-0737): llega puesto a «Llevar al stock» y al cierre, que es donde se fija.
  const costoDeLinea = destino.costoUnitario != null ? costoComoTexto(destino.costoUnitario) : "";
  const [costo, setCosto] = useState(costoDeLinea);
  const lecturaCosto = leerCostoCierre(veCosto ? costo : costoDeLinea);
  const avisoCosto = useValidarAlSalir(lecturaCosto.problema);
  /** El costo ya leído («25.50»), o vacío si no hay uno que sirva: el que usan el sugerido y la propuesta de la IA. */
  const costoBase = lecturaCosto.valor != null ? costoComoTexto(lecturaCosto.valor) : "";
  // ADR-0700: lo que tiene la prenda nueva sube su margen objetivo. Es lo mismo que la base le deja al crearla: lo que marcó quien compró y, si no
  // marcó la tela, la que sigue al tejido elegido aquí; la marca, por la lista del Admin. El margen, la IA y el sugerido miden con esto.
  const reglasDePrecio = useReglasDePrecio();
  const listasDeRasgos = useListasDeRasgos();
  const rasgos = rasgosEfectivos(eleccionDeRasgos(destino.rasgosDeCompra ?? []), reglasDePrecio.casillas, {
    tejidoSeNota: !!borrador.tejidoId && listasDeRasgos.tejidosQueSeNotan.has(borrador.tejidoId),
    marcaConocida: !!destino.marcaId && listasDeRasgos.marcasConocidas.has(destino.marcaId),
  });
  const costoLeido = lecturaCosto.valor ?? 0;
  const sugerido = nueva && costoLeido > 0 ? sugerirPrecio({ costo: costoLeido, reglas: reglasDePrecio, rasgos, afuera: destino.precioVistoAfuera }) : null;
  // Las fotos de la prenda: viven aquí hasta crearla o hasta sumarle lo que llegó. Al sumar un color a una prenda que ya existe también se
  // sube su foto (Felipe 2026-11-14): antes ese color se elegía de la lista y la foto quedaba para Productos.
  const [permisoFotos, setPermisoFotos] = useState<PermisoDeFotos>({ fotos: false, ia: false });
  // Mientras se pregunta, la foto contada ya se ve (así no empuja el formulario al llegar la respuesta); si la cuenta no puede guardarla, se va.
  const [permisoLeido, setPermisoLeido] = useState(false);
  useEffect(() => {
    let vigente = true;
    void leerPermisoDeFotos().then((p) => {
      if (!vigente) return;
      setPermisoFotos(p);
      setPermisoLeido(true);
    });
    return () => {
      vigente = false;
    };
  }, []);
  const [fotos, setFotos] = useState<FotoPendiente[]>([]);
  const fotosRef = useRef(fotos);
  useEffect(() => {
    fotosRef.current = fotos;
  }, [fotos]);
  // Fotos de «Fotos y colores» que todavía no tienen color: frenan crear la prenda, o se perderían (ADR-0663, como en Nuevo producto).
  // Las fotos que «Fotos y colores» todavía lee o pregunta: las guarda la pantalla, no el paso, para que no se pierdan al cambiar de paso
  // mientras la IA las prepara (Felipe 2026-11-14). Mientras haya alguna, no se crea: se perdería.
  const fotosEnCurso = useFotosEnCurso();
  const fotosSinColor = fotosEnCurso.pendientes.length;
  // La hoja va por pasos: un clic en el velo no puede llevarse lo que se llenó en los anteriores. Una foto que la IA todavía prepara (o que espera su
  // color) también cuenta: todavía no está en `fotos`, y al sumar un color a una prenda que ya existe cerrar la hoja se la llevaba sin preguntar, ya
  // pagada (auditoría 2026-11-15).
  const [borradorInicial] = useState(() => JSON.stringify(borrador));
  const avisoSalida = useSalidaSinGuardar(
    (nueva && JSON.stringify(borrador) !== borradorInicial) || fotos.length > 0 || fotosSinColor > 0,
    nueva ? "Llenaste parte de esta prenda y todavía no se creó. Si cierras ahora, se pierde lo que llenaste." : "Subiste fotos que todavía no se guardaron. Si cierras ahora, se pierden.",
  );
  const cambiar = (cambios: Partial<BorradorPrenda>) => setBorrador((b) => ({ ...b, ...cambios }));
  // Dentro de otra hoja, su × y su Escape también preguntan antes de llevarse las fotos sin guardar.
  const pedirSalida = avisoSalida.pedirAccion;
  useEffect(() => {
    if (!onGuardia) return;
    onGuardia(pedirSalida);
    return () => onGuardia(null);
  }, [onGuardia, pedirSalida]);
  // Al abrirse debajo de la tabla, se trae a la vista: se pidió con un toque, y quedaría bajo el pliegue.
  const seccionEnLinea = useRef<HTMLElement>(null);
  useEffect(() => {
    if (dentroDeOtraHoja) seccionEnLinea.current?.scrollIntoView({ block: "start", behavior: prefiereQuieto() ? "auto" : "smooth" });
  }, [dentroDeOtraHoja]);
  // ADR-0699 (Felipe 2026-11-24, «todo de creación de producto»): temporada y etiquetas al crear, plegadas como en Nuevo producto.
  const [masAbierto, setMasAbierto] = useState(false);
  const [etiquetasNuevas, setEtiquetasNuevas] = useState<EtiquetaAlta[]>([]);
  const vocabEtiquetas = useMemo(() => unirEtiquetas(vocabulario?.etiquetas ?? [], etiquetasNuevas), [vocabulario?.etiquetas, etiquetasNuevas]);
  const enLinea = useEnLinea();
  const listaTemporadas = vocabulario?.temporadas?.lista ?? [];
  const temporadaElegida = nombreTemporada(listaTemporadas, borrador.temporada || undefined);
  const nEtiquetas = (borrador.etiquetaIds ?? []).length;
  const resumenMas = [temporadaElegida, nEtiquetas ? `${nEtiquetas} ${nEtiquetas === 1 ? "etiqueta" : "etiquetas"}` : null].filter(Boolean).join(" · ") || null;
  const cambiarNombre = (nuevoTipo: string, nuevoPropio: string) => {
    setNombreCaja({ tipo: nuevoTipo, propio: nuevoPropio });
    cambiar({ nombre: nombreDeLaHoja(nuevoTipo, nuevoPropio) });
  };
  // Lo que vino puesto (las tallas de siempre, el precio sugerido) se revisa: hasta que se toca es «sugerido» (ADR-0284 act. h).
  const [tocados, setTocados] = useState<{ tallas?: boolean; precio?: boolean }>({});

  const [paso, setPaso] = useState<number>(PASOS_PRENDA[0].numero);
  const [visitados, setVisitados] = useState<ReadonlySet<number>>(() => new Set([PASOS_PRENDA[0].numero]));
  const ultimoPaso = PASOS_PRENDA[PASOS_PRENDA.length - 1].numero;
  const enUltimoPaso = !nueva || paso === ultimoPaso;
  const arriba = useRef<HTMLDivElement>(null);

  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** El nombre ya existe (o se escribe casi igual) en la marca: se ofrece usar esa prenda, o crear la nueva igual (si es casi igual). */
  const [parecida, setParecida] = useState<{ tipo: "nombre_duplicado" | "nombre_casi_igual"; productoId: string | null; mensaje: string } | null>(null);
  const [token] = useState(() => crypto.randomUUID());
  const enVuelo = useRef(false);
  const avisoError = useRef<HTMLDivElement>(null);

  const camposPrenda = camposDePrenda(borrador, ctx, tocados, veCosto ? { escrito: costo.trim() !== "", problema: lecturaCosto.problema } : undefined).map((c) =>
    c.id === "prenda-colores" && fotosSinColor ? { ...c, requerido: true, hecho: false, pendiente: textoFotosSinColor(fotosSinColor) } : c,
  );
  const nuevas = combinacionesDeLaHoja(borrador, ctx).length;
  // Desde la tabla de tallas, sin nada que crear, solo cambia lo que la tabla muestra: no se escribe en la base y no hace falta decir quién.
  const soloMostrar = !!destino.enTabla && !!destino.prenda && nuevas === 0;
  const campoResponsable = responsable.listo || soloMostrar ? [] : [{ id: "prenda-responsable", nombre: "Quién la crea", requerido: true, hecho: false, pendiente: responsable.motivo ?? "Elige quién recibe." }];
  // La guía enciende lo que sigue dentro del paso abierto. Quién la crea se pide a la vista desde el principio, pero solo frena al crear, como en Nuevo producto.
  const campos = nueva ? [...camposDelPaso(camposPrenda, paso), ...(enUltimoPaso ? campoResponsable : [])] : [...camposPrenda, ...campoResponsable];
  const guia = useGuiaCampos(campos);
  const queSeCrea = textoDeLoQueSeCrea(borrador, ctx, (codigo) => colores.find((c) => c.codigo === codigo)?.nombre ?? codigo);
  // Al sumar a una prenda que ya existe, cada color que ya tiene se ve con su foto junto al que se agrega (Felipe 2026-12-07).
  const [fotosQueYaTiene, setFotosQueYaTiene] = useState<ReadonlyMap<string, string>>(() => new Map());
  const productoQueYaExiste = nueva ? null : (destino.prenda?.productoId ?? null);
  useEffect(() => {
    if (!productoQueYaExiste) return;
    let vigente = true;
    void leerFotosPorColor(productoQueYaExiste).then((m) => {
      if (vigente) setFotosQueYaTiene(m);
    });
    return () => {
      vigente = false;
    };
  }, [productoQueYaExiste]);
  // Al sumar a una prenda que ya existe, su foto de catálogo (la principal, si es de IA) es el molde del color nuevo: sale con su misma forma.
  const moldeDeLaPrenda = useRef<Promise<Blob | null> | null>(null);
  function leerMoldeDeLaPrenda(): Promise<Blob | null> {
    const productoId = destino.prenda?.productoId;
    if (nueva || !productoId) return Promise.resolve(null);
    moldeDeLaPrenda.current ??= (async () => {
      try {
        const { data } = await createClient().from("producto_fotos").select("url, es_principal, orden").eq("producto_id", productoId);
        const deIA = (data ?? []).filter((f) => esFotoIA(f.url)).sort((a, b) => Number(b.es_principal) - Number(a.es_principal) || a.orden - b.orden)[0];
        if (!deIA) return null;
        const r = await fetch(deIA.url);
        return r.ok ? await r.blob() : null;
      } catch {
        // relleno-a-proposito: Sin molde, la IA igual responde: el primer color de esta hoja hace de molde, como al crear.
        return null;
      }
    })();
    return moldeDeLaPrenda.current;
  }
  const catalogo = useCatalogoIAAlta({
    // Al encender la IA, también se preparan las fotos que esperan su color, no solo las ya puestas (Felipe 2026-11-16).
    fotosEnCurso,
    // Mientras se crea no se pide ninguna IA (tampoco desde el «Volver a intentar» de un aviso).
    bloqueado: guardando,
    disponible: permisoFotos.ia,
    moldeDeLaPrenda: nueva ? undefined : leerMoldeDeLaPrenda,
    fotos,
    setFotos,
    colores: borrador.colorCodigos,
    nombreColor: (codigo) => (codigo === null ? "la prenda" : (colores.find((c) => c.codigo === codigo)?.nombre ?? codigo)),
    // Categoría, tipo, tejido y patrón de «Cómo es» se eligen antes que las fotos: la IA recibe qué es la prenda y no lo adivina de cómo cuelga.
    // Al SUMAR un color a una prenda que ya existe, la hoja no trae su tejido ni su patrón: viajan solo la categoría y el tipo (y el molde).
    prenda: {
      prefijo: categoria?.prefijo,
      tipo: tipo || null,
      tejido: ctx.tejidos.find((t) => t.id === borrador.tejidoId)?.texto,
      patron: ctx.patrones.find((t) => t.id === borrador.patronId)?.texto,
    },
  });
  // La foto que se tomó al contar: en grande en «Cómo es» hasta que entra a «Fotos y colores» (Felipe 2026-12-07).
  const fotoContada = useFotoContada({ inicial: nueva ? fotosIniciales?.[0] : undefined, catalogo, bloqueado: guardando, onCambio: onFotoContada });

  /** Sube las fotos de la prenda recién creada, o las que se SUMAN a una que ya existe (las de los colores que quedaron elegidos), esperando a
   *  las que la IA prepara, y las anota en la prenda: van detrás de las que ya tiene y la primera es la principal solo si no tenía una. Lo que
   *  falle se avisa. */
  async function subirFotos(productoId: string) {
    const elegidos = borrador.colorCodigos;
    // La foto contada que no llegó a «Fotos y colores» (se saltó ese paso con los puntos de arriba) va primero, como la de todos los colores.
    const contada = await fotoContada.paraSubir();
    const lista = (await catalogo.esperar(fotosRef.current)).filter((f) => f.colorCodigo === null || elegidos.includes(f.colorCodigo));
    const aSubir = [
      ...(contada ? [{ archivo: contada.archivo, png: contada.png, colorCodigo: null }] : []),
      ...ordenarFotosAlta(lista, elegidos).map((f) => ({ archivo: f.archivo, png: f.ia?.usar ? f.ia.png : null, colorCodigo: f.colorCodigo })),
    ];
    if (aSubir.length === 0) return;
    const supabase = createClient();
    const subidas: FotoParaAnotar[] = [];
    const fallidas: string[] = [];
    for (const f of aSubir) {
      const r = f.png ? await subirParDeCatalogo(supabase, f.archivo, f.png) : await subirFotoProducto(supabase, f.archivo);
      if ("error" in r) fallidas.push(`${f.archivo.name}: ${r.error}`);
      else subidas.push({ url: r.url, color_codigo: f.colorCodigo });
    }
    if (subidas.length > 0) {
      // Las anota la base, firmadas por quien recibe, aunque no edite el catálogo (ADR-0737). Sin esa función en la base (la migración sin
      // pegar), como antes: directo a `producto_fotos`, que solo deja a quien edita el catálogo (a los demás la hoja ni se las pidió).
      const { error: errFotos } = await anotarFotosAlRecibir(pedidosDeFotos(destino.despachoId, productoId, subidas), responsable.firma());
      if (esFuncionAusente(errFotos)) {
        const { data: yaTenia } = nueva ? { data: [] } : await supabase.from("producto_fotos").select("orden, es_principal").eq("producto_id", productoId);
        const lugar = lugarDeLasFotosNuevas(yaTenia ?? []);
        const filas = subidas.map((s, i) => ({ producto_id: productoId, ...s, orden: lugar.desde + i, es_principal: lugar.primeraEsPrincipal && i === 0 }));
        const { error: errDirecto } = await supabase.from("producto_fotos").insert(filas);
        if (errDirecto) fallidas.push(traducirError(errDirecto, "guardar las fotos"));
      } else if (errFotos) fallidas.push(mensajeDeLaRecepcion(errFotos) ?? traducirError(errFotos, "guardar las fotos"));
    }
    fotosRef.current.forEach((f) => URL.revokeObjectURL(f.vista));
    if (fallidas.length > 0)
      avisar.aviso(nueva ? "La prenda se creó, pero no todas sus fotos subieron." : "Se sumó lo que llegó, pero no todas las fotos subieron.", {
        detalle: detalleDeFotosQueFallaron(fallidas),
      });
  }

  useEffect(() => {
    if (error) avisoError.current?.focus();
  }, [error]);

  function irAPaso(numero: number) {
    setPaso(numero);
    setVisitados((v) => new Set([...v, numero]));
  }

  // La propuesta de precio se pide apenas se abre la hoja (Felipe 2026-11-13: «lo pudo haber hecho desde que empecé a crear el producto»):
  // la categoría y el costo vienen de la línea, y el nombre casi siempre de lo contado. La IA tarda 4 a 7 s (medido en producción), así que
  // al llegar al precio ya está. Si se elige otro tejido, se vuelve a pedir con él (es lo único de «Cómo es» que cambia la respuesta); la
  // espera corta junta varios clics seguidos en una sola consulta. Lo de igual clave no se repite: ni lo respondido ni lo que va en camino.
  useEffect(() => {
    if (!nueva || paso > 2) return;
    const espera = window.setTimeout(
      () =>
        adelantarPropuestaDePrecio({
          origen: "recepcion",
          categoriaId: destino.categoriaId,
          tejidoId: borrador.tejidoId,
          referencia: borrador.nombre,
          descripcion: borrador.descripcion,
          costoBase,
          rasgos,
        }),
      400,
    );
    return () => window.clearTimeout(espera);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al abrir y al cambiar el tejido; no con cada letra del nombre o del detalle
  }, [paso, borrador.tejidoId]);

  // Cada paso abre desde arriba. Es otra vista y no un bloque que se acortó: sin soltar la reserva de la página, un paso más corto aparece corrido y con aire debajo (ADR-0185).
  // Arriba de la HOJA, con su título: llevar a la vista los puntos de los pasos dejaba «Crear la prenda que llegó» cortado arriba (F3, 2026-12-07).
  const pasoPintado = useRef(paso);
  useLayoutEffect(() => {
    if (pasoPintado.current === paso) return;
    pasoPintado.current = paso;
    soltarPaginaEstable();
    const hoja = arriba.current?.closest<HTMLElement>('[role="dialog"]');
    if (hoja && hoja.scrollHeight > hoja.clientHeight) hoja.scrollTo({ top: 0 });
    else arriba.current?.scrollIntoView({ block: "start" });
  }, [paso]);

  // Al abrir, el foco va al primer control de «Cómo es» (la foto, o el primer tejido), no a los puntos de los pasos: caía en «Tallas y colores» (/chaos
  // 2026-12-07). La hoja se abre sin enfocar nada (`focoEnLaHoja`) y aquí se elige; corre después del de Radix porque esta hoja lo contiene.
  const pasoDeLaHoja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!nueva || dentroDeOtraHoja) return;
    // La foto (si la hay) o el primer campo: «Igual que la anterior» es una oferta, no un campo.
    const control = 'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), textarea:not([disabled])';
    const id = requestAnimationFrame(() =>
      pasoDeLaHoja.current?.querySelector<HTMLElement>(`[data-foto-contada] :is(${control}), [data-campo] :is(${control})`)?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(id);
    // Solo al abrir la hoja.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function irALoQueFalta(): boolean {
    if (guia.puedeConfirmar) return false;
    // Lo que falta dice su error bajo su campo y el cursor va al primero (ADR-0611, mejora 4). Antes solo se iba a él, sin decir nada:
    // «Seguir» sin tallas parecía no hacer caso (Felipe 2026-12-07).
    guia.revisar();
    return true;
  }

  function seguir() {
    if (irALoQueFalta()) return;
    irAPaso(paso + 1);
  }

  async function crear(confirmoDistinto: boolean) {
    if (guardando || enVuelo.current) return;
    if (irALoQueFalta()) return;
    // Con los puntos de arriba se puede volver a un paso, borrar algo y saltar al último: se vuelve ahí en vez de mandar a la base algo que falta.
    const conFalta = nueva ? primerPasoConFalta(camposPrenda) : null;
    if (conFalta !== null) {
      irAPaso(conFalta);
      return;
    }
    const marcas = destino.enTabla ? { tallaIds: borrador.tallaIds, colorCodigos: borrador.colorCodigos } : undefined;
    if (soloMostrar && destino.prenda) {
      // Nada que crear, pero puede haber fotos nuevas de un color que ya tenía: se suben antes de cerrar (si no, se perdían).
      if (permisoFotos.fotos && fotosRef.current.length > 0) {
        setGuardando(true);
        await subirFotos(destino.prenda.productoId);
        setGuardando(false);
      }
      onListo(destino.prenda, marcas);
      return;
    }
    enVuelo.current = true;
    try {
      setGuardando(true);
      setError(null);
      setParecida(null);
      const args = argsPrepararPrenda(borrador, ctx, {
        despachoId: destino.despachoId,
        despachoItemId: destino.despachoItemId,
        categoriaId: destino.categoriaId,
        marcaId: destino.marcaId,
        productoId: destino.prenda?.productoId ?? null,
        confirmoDistinto,
        token,
        proveedorId: destino.proveedorId,
      });
      const { prenda, error: falla } = await prepararPrendaAlRecibir(args, responsable.firma(), destino.prenda);
      // Como el alta al vuelo de un conteo: crear la prenda es un paso de la recepción, así que el éxito no vacía el combo (se recibe
      // enseguida con la misma persona); un rechazo por el responsable sí.
      if (falla) responsable.despues(falla);
      setGuardando(false);
      if (falla) {
        const alta = leerErrorAlta(falla);
        if (alta.tipo === "nombre_duplicado" || alta.tipo === "nombre_casi_igual") {
          setParecida({ tipo: alta.tipo, productoId: alta.existenteId, mensaje: alta.mensaje });
          return;
        }
        setError(esFalloDeRed(falla) ? AVISO_DE_CORTE_PRENDA : (mensajeDeLaRecepcion(falla) ?? traducirError(falla, nueva ? "crear la prenda" : "sumar las tallas o colores")));
        return;
      }
      if (!prenda || prenda.variantes.length === 0) {
        setError("La base respondió, pero no pudimos leer la prenda. Cierra esta hoja y búscala en «Ya la tengo».");
        return;
      }
      // Las fotos, recién ahora que la prenda existe (como Nuevo producto). El botón sigue en «Creando…» mientras suben.
      // (Una foto que la IA prepara ya está en la lista con su real: `useCatalogoIAAlta` la agrega al elegirla.)
      if (permisoFotos.fotos && (fotosRef.current.length > 0 || fotoContada.sinEntrar())) {
        setGuardando(true);
        await subirFotos(prenda.productoId);
        setGuardando(false);
      }
      avisar.exito(nueva ? `${prenda.nombre} creada` : `${prenda.nombre}: tallas o colores sumados`, {
        // Creada por quien no edita el catálogo, nace pendiente (ADR-0371): se recibe igual y un líder la revisa después.
        detalle: prenda.estadoAlta === "pendiente" ? "Ya puedes contarla. Un líder la revisa después en Productos." : "Ya puedes contarla.",
      });
      // El costo ya leído, si no es el de la línea (cero incluido: «S/ 0» también es un costo que alguien decidió).
      if (nueva && veCosto && costoBase !== "" && costoBase !== costoDeLinea) onCostoEscrito?.(prenda.productoId, costoBase);
      if (nueva)
        onRecordar?.({
          ...recordarPrenda(
            { categoriaId: destino.categoriaId, nombre: prenda.nombre, tejidoId: borrador.tejidoId, patronId: borrador.patronId, tallaIds: borrador.tallaIds },
            { tejidos: [...ctx.tejidos, ...(vocabulario?.tejidos ?? [])], patrones: [...ctx.patrones, ...(vocabulario?.patrones ?? [])], tallas: ctx.tallas },
          ),
          productoId: prenda.productoId,
        });
      onListo(prenda, marcas);
    } finally {
      enVuelo.current = false;
    }
  }

  async function usarExistente() {
    if (!parecida?.productoId) return;
    const nombre = parecida.mensaje.match(/«([^»]+)»|"([^"]+)"/)?.slice(1).find(Boolean) ?? borrador.nombre;
    const ok = await onUsarExistente(parecida.productoId, nombre);
    if (!ok) setError(`No la encontramos entre las prendas de ${[categoria?.nombre ?? "esta categoría", destino.marcaNombre].filter(Boolean).join(" · ")}. Ciérrala y búscala en «Ya la tengo».`);
  }

  // «Igual que la anterior»: una oferta que se toca, nunca un valor puesto (tallas y marca arrancan vacías, tejido y patrón son opcionales).
  const [quitadosDeLaAnterior, setQuitadosDeLaAnterior] = useState<ReadonlySet<DatoDeLaAnterior>>(new Set());
  const fichaAnterior = nueva
    ? fichaDeLaAnterior(
        anterior,
        { categoriaId: destino.categoriaId, curva: ctx.tallas, pideTejido: pideTejido(ctx), pidePatron: pidePatron(ctx), elegido: borrador },
        quitadosDeLaAnterior,
      )
    : null;
  function usarLaAnterior() {
    if (!anterior || !fichaAnterior) return;
    const llena = loQueLlena(anterior, fichaAnterior, ctx.tallas);
    // Un tejido o un patrón que la hoja anterior ofreció con «Ver todos» todavía no está en la lista de esta categoría: se ofrece igual.
    if (llena.tejidoId && anterior.tejido && !ctx.tejidos.some((t) => t.id === anterior.tejido?.id)) ofrecer("tejidos")(anterior.tejido);
    if (llena.patronId && anterior.patron && !ctx.patrones.some((t) => t.id === anterior.patron?.id)) ofrecer("patrones")(anterior.patron);
    if (llena.tallaIds) setTocados((x) => ({ ...x, tallas: true }));
    cambiar(llena);
  }

  const nombreCategoria = categoria?.nombre ?? "esta categoría";
  const tallasCategoria = ctx.tallas.map((t) => ({ id: t.id, texto: t.valor }));
  const habituales = ctx.tallas.filter((t) => t.habitual).map((t) => t.id);
  const ejesActuales = { tallaIds: ctx.tallas.map((t) => t.id), tejidoIds: ctx.tejidos.map((t) => t.id), patronIds: ctx.patrones.map((t) => t.id) };
  const ofrecer = (eje: keyof typeof SIN_OFRECIDOS) => (v: ValorVocabulario) => setOfrecidos((o) => (o[eje].some((x) => x.id === v.id) ? o : { ...o, [eje]: [...o[eje], v] }));
  const nombresColores = colores.map((c) => c.nombre);
  const sugerenciaNombre = sugerirNombre(contextoNombre);
  const sugerenciaDescripcion = sugerirDescripcion(contextoNombre);
  const nombreDeLaOrden = destino.descripcionOrden?.trim() ?? "";
  const titulo = nueva ? "Crear la prenda que llegó" : destino.enTabla ? `Tallas y colores de ${destino.prenda?.nombre ?? "la prenda"}` : `Sumar tallas o colores a ${destino.prenda?.nombre ?? "la prenda"}`;
  // Sin bajada (Felipe 2026-12-07: «texto mínimo»): el título ya dice qué es, y la categoría y la marca están en la tarjeta del modelo.
  const pasoAbierto = PASOS_PRENDA.find((p) => p.numero === paso) ?? PASOS_PRENDA[0];
  const resumenDe: Record<number, string> = {
    1: borrador.nombre,
    2: queSeCrea ?? "",
    3: borrador.precio ? `S/ ${borrador.precio}` : "",
  };
  const pasosConNombre = PASOS_PRENDA.map((p) => ({
    numero: p.numero,
    nombre: p.nombre,
    nombreCorto: p.nombreCorto,
    detalle: resumenDe[p.numero] ?? "",
    // Un paso solo lleva ✓ si la persona pasó por él (ADR-0284).
    estado: p.numero === paso ? ("abierto" as const) : visitados.has(p.numero) && !pasoConFalta(camposPrenda, p.numero) ? ("hecho" as const) : ("pendiente" as const),
    abrible: pasoAbrible(camposPrenda, p.numero),
  }));

  const elegirTallas = categoria && categoria.tallas.length + ofrecidos.tallas.length > 0 ? (
    <CampoGuiado id="prenda-tallas" guia={guia} retiene="fila" titulo="Tallas" ayuda={nueva ? "Las que llegaron" : undefined}>
      <ElegirTallas
        deLaCategoria={tallasCategoria}
        universo={vocabulario?.tallas ?? tallasCategoria}
        elegidas={borrador.tallaIds}
        onElegidas={(tallaIds) => {
          setTocados((x) => ({ ...x, tallas: true }));
          cambiar({ tallaIds });
        }}
        habituales={habituales}
        categoriaId={categoria.id}
        categoriaNombre={categoria.nombre}
        familia={categoria.familia}
        ejesActuales={ejesActuales}
        onOfrecido={ofrecer("tallas")}
        // Al sumar a una prenda que ya existe, lo que tiene no se desmarca: «Solo las de siempre» no aplica.
        sinAtajos={!nueva}
      />
    </CampoGuiado>
  ) : (
    categoria && <p className="text-sm text-taupe">{categoria.nombre} no tiene tallas: la prenda va en talla única.</p>
  );

  const elegirColores = (
    <CampoGuiado id="prenda-colores" guia={guia} retiene="fila" titulo="Colores" ayuda={borrador.colorCodigos.length > 0 ? `${borrador.colorCodigos.length} elegido${borrador.colorCodigos.length === 1 ? "" : "s"}` : "Si no tiene color, déjalo vacío"}>
      <ElegirColores
        colores={colores}
        grupos={grupos}
        elegidos={borrador.colorCodigos}
        onAlternar={(codigo) => cambiar({ colorCodigos: borrador.colorCodigos.includes(codigo) ? borrador.colorCodigos.filter((c) => c !== codigo) : [...borrador.colorCodigos, codigo] })}
        onCreado={(color) => {
          setColoresCreados((cs) => (cs.some((c) => c.codigo === color.codigo) ? cs : [...cs, color]));
          setBorrador((b) => (b.colorCodigos.includes(color.codigo) ? b : { ...b, colorCodigos: [...b.colorCodigos, color.codigo] }));
        }}
        // Desde la tabla de tallas la carta va abierta: se elige mirando los colores, no buscando su nombre.
        cartaAbierta={nueva || !!destino.enTabla}
        conMezclas
      />
    </CampoGuiado>
  );

  /** Quitar un color se lleva sus fotos: una foto de un color que la prenda no tiene no se sube. */
  function quitarColor(codigo: string) {
    fotos.filter((f) => f.colorCodigo === codigo).forEach((f) => URL.revokeObjectURL(f.vista));
    setFotos((fs) => fs.filter((f) => f.colorCodigo !== codigo));
    setBorrador((b) => ({ ...b, colorCodigos: b.colorCodigos.filter((c) => c !== codigo) }));
  }

  const coloresQueYaTiene = useMemo(
    () => new Set((destino.prenda?.variantes ?? []).map((v) => v.colorCodigo).filter((c): c is string => !!c)),
    [destino.prenda],
  );
  // «Fotos y colores» (ADR-0663): el color sale de cada foto; la carta queda para «Cambiar» y «Elegir sin foto». Solo con permiso de fotos.
  const fotosYColores = (
    <CampoGuiado id="prenda-colores" guia={guia} retiene="fila" titulo="Fotos y colores" ayuda={borrador.colorCodigos.length > 0 ? `${borrador.colorCodigos.length} ${borrador.colorCodigos.length === 1 ? "color" : "colores"}` : undefined}>
      {catalogo.disponible && (
        <div className="mb-2 flex justify-end">
          <InterruptorCatalogoIA catalogo={catalogo} disabled={guardando} />
        </div>
      )}
      <FotosYColores
        carta={colores}
        grupos={grupos}
        elegidos={borrador.colorCodigos}
        fotos={fotos}
        onFotos={setFotos}
        onColorNuevo={(color) => setColoresCreados((cs) => (cs.some((c) => c.codigo === color.codigo) ? cs : [...cs, color]))}
        onAgregarColor={(codigo) => setBorrador((b) => (b.colorCodigos.includes(codigo) ? b : { ...b, colorCodigos: [...b.colorCodigos, codigo] }))}
        onQuitarColor={quitarColor}
        // «Cambiar» en una tarjeta: el color cambia en su lugar y sus fotos lo siguen; si el otro ya estaba, las dos tarjetas se juntan.
        onCambiarColor={(de, a) => {
          setBorrador((b) => ({ ...b, colorCodigos: b.colorCodigos.includes(a) ? b.colorCodigos.filter((x) => x !== de) : b.colorCodigos.map((x) => (x === de ? a : x)) }));
          setFotos((fs) => fs.map((f) => (f.colorCodigo === de ? { ...f, colorCodigo: a } : f)));
        }}
        disabled={guardando}
        guia="recepcion.fotos-colores"
        catalogo={catalogo}
        enCurso={fotosEnCurso}
        yaTiene={coloresQueYaTiene}
        fotosQueYaTiene={fotosQueYaTiene}
        categoria={{ prefijo: categoria?.prefijo, familia: categoria?.familia, categoria: categoria?.nombre }}
        archivosIniciales={fotoContada.porEntrar}
        onArchivosIniciales={fotoContada.alEntrar}
      />
    </CampoGuiado>
  );

  // La foto, en grande arriba de «Cómo es» (Felipe 2026-12-07): la contada, mientras no entra a «Fotos y colores»; después, la principal de la
  // prenda, con el camino a cambiarla allá. Se ve mientras se pregunta el permiso; si la cuenta no puede guardar fotos, no se ofrece.
  const principal = useMemo(() => {
    const f = ordenarFotosAlta(fotos, borrador.colorCodigos)[0];
    if (f) return { vista: f.vista, estado: null };
    const p = fotosEnCurso.pendientes[0];
    if (!p) return null;
    return { vista: p.ia?.usar ? p.ia.vistaIA : p.vista || null, estado: p.estado === "abriendo" ? ("cargando" as const) : p.estado === "ia" ? ("quitando-fondo" as const) : null };
  }, [fotos, borrador.colorCodigos, fotosEnCurso.pendientes]);
  const categoriaDeLaFoto = { prefijo: categoria?.prefijo, familia: categoria?.familia, categoria: categoria?.nombre };
  const laFotoArriba = !nueva || (permisoLeido && !permisoFotos.fotos) ? null : fotoContada.foto ? (
    <FotoContada
      vista={fotoContada.vista}
      estado={fotoContada.estado}
      categoria={categoriaDeLaFoto}
      disabled={guardando}
      onCambiar={fotoContada.cambiarArchivo}
      sinFondo={catalogo.disponible ? { activo: fotoContada.foto.sinFondo, onCambiar: fotoContada.cambiarSinFondo } : null}
    />
  ) : fotoContada.entro && principal ? (
    <FotoContada vista={principal.vista} estado={principal.estado} categoria={categoriaDeLaFoto} disabled={guardando} onIrAFotos={() => irAPaso(2)} />
  ) : null;

  const quienRecibe = !responsable.listo && (
    <div id={ID_QUIEN_REGISTRA}>
      <CampoGuiado id="prenda-responsable" guia={guia} titulo="Quién recibe">
        <ComboResponsable control={responsable} deshabilitado={guardando} />
      </CampoGuiado>
    </div>
  );

  const avisos = (
    <>
      {parecida && (
        <Aviso
          tono="atencion"
          titulo={parecida.tipo === "nombre_duplicado" ? "Esa prenda ya existe en esta marca" : "Hay una prenda que se escribe casi igual"}
          accion={
            <span className="flex flex-wrap gap-2">
              {parecida.productoId && (
                <Boton type="button" onClick={() => void usarExistente()}>
                  Usar esa prenda
                </Boton>
              )}
              {parecida.tipo === "nombre_casi_igual" && (
                <Boton type="button" peso="discreto" onClick={() => void crear(true)}>
                  Es otra: crearla igual
                </Boton>
              )}
            </span>
          }
        >
          {parecida.mensaje}
        </Aviso>
      )}
      {error && (
        <Aviso ref={avisoError} enfocable tono="error" titulo={nueva ? "No se pudo crear la prenda" : "No se pudieron sumar las tallas o colores"}>
          {error}
        </Aviso>
      )}
    </>
  );

  const contenido = (cerrar: () => void) => (
        <IdentidadAltaProveedor control={responsable}>
          <form
            data-guia="recepcion.hoja-prenda"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (enUltimoPaso) void crear(false);
              else seguir();
            }}
            onKeyDown={enterNoGuarda}
            className="hoja-con-pasos space-y-4"
          >
            {!categoria && (
              <Aviso tono="atencion" titulo="No se pudieron leer las tallas y los colores">
                Cierra esta hoja y vuelve a intentarlo en un momento. Mientras tanto, puedes buscar la prenda en «Ya la tengo».
              </Aviso>
            )}

            {nueva ? (
              <>
                <div ref={arriba} className="scroll-mt-4">
                  <PuntosAvance pasos={pasosConNombre} onAbrir={irAPaso} />
                </div>
                {quienRecibe}
                {/* La entrada sin `fill-mode: both`, como el paso de Nuevo producto: no le deja un `transform` puesto al contenedor, que correría las listas de sus combos. */}
                <div key={paso} ref={pasoDeLaHoja} className="space-y-4 [animation:cayla-revelar_var(--t-cambio)_var(--ease-cayla)]">
                  <TituloSeccion>{pasoAbierto.titulo}</TituloSeccion>

                  {paso === 1 && (
                    <>
                      {laFotoArriba}
                      {fichaAnterior && (
                        <FichaDeLaAnterior
                          ficha={fichaAnterior}
                          onUsar={usarLaAnterior}
                          onQuitar={(clave) => setQuitadosDeLaAnterior((q) => new Set([...q, clave]))}
                        />
                      )}
                      {pideTejido(ctx) && categoria && (
                        <CampoGuiado id="prenda-tejido" guia={guia} titulo="Tejido" ayuda="Opcional · De qué tela es">
                          <ElegirMuestra
                            tipo="tejidos"
                            deLaCategoria={[...ctx.tejidos]}
                            universo={vocabulario?.tejidos ?? [...ctx.tejidos]}
                            imagenes={vocabulario?.imagenes.tejidos ?? {}}
                            elegidoId={borrador.tejidoId}
                            onElegir={(tejidoId) => cambiar({ tejidoId })}
                            categoriaId={categoria.id}
                            categoriaNombre={nombreCategoria}
                            familia={categoria.familia}
                            ejesActuales={ejesActuales}
                            onOfrecido={ofrecer("tejidos")}
                          />
                        </CampoGuiado>
                      )}
                      {pidePatron(ctx) && categoria && (
                        <CampoGuiado id="prenda-patron" guia={guia} titulo="Patrón" ayuda="Opcional · El dibujo de la tela. Si no tiene, elige Liso">
                          <ElegirMuestra
                            tipo="patrones"
                            deLaCategoria={[...ctx.patrones]}
                            universo={vocabulario?.patrones ?? [...ctx.patrones]}
                            imagenes={vocabulario?.imagenes.patrones ?? {}}
                            elegidoId={borrador.patronId}
                            onElegir={(patronId) => cambiar({ patronId })}
                            categoriaId={categoria.id}
                            categoriaNombre={nombreCategoria}
                            familia={categoria.familia}
                            ejesActuales={ejesActuales}
                            onOfrecido={ofrecer("patrones")}
                          />
                        </CampoGuiado>
                      )}
                      {nueva && categoria && (vocabulario?.temporadas || vocabEtiquetas.length > 0) && (
                        <PlegableAlta titulo="Temporada y etiquetas" resumen={resumenMas} abierto={masAbierto} onAlternar={() => setMasAbierto((v) => !v)}>
                          {vocabulario?.temporadas && (
                            <div className="space-y-2">
                              <p className="campo-etiqueta">Temporada</p>
                              <ElegirTemporada temporadas={listaTemporadas} clave={borrador.temporada ?? SIN_PROPIA} onElegir={(temporada) => cambiar({ temporada })} />
                            </div>
                          )}
                          <div className="space-y-2">
                            <p className="campo-etiqueta">Insignias y campañas</p>
                            <ElegirEtiquetas
                              etiquetas={vocabEtiquetas}
                              categoriaId={categoria.id}
                              elegidas={borrador.etiquetaIds ?? []}
                              onElegidas={(f) => setBorrador((b) => ({ ...b, etiquetaIds: typeof f === "function" ? f(b.etiquetaIds ?? []) : f }))}
                              enLinea={enLinea}
                              onCreada={(e) => setEtiquetasNuevas((prev) => [...prev, e])}
                            />
                          </div>
                        </PlegableAlta>
                      )}
                      <CampoGuiado id="prenda-descripcion" guia={guia} titulo="Detalle" ayuda="Opcional · Corte, largo o un detalle: lo que no dice el nombre">
                        <CampoTexto
                          etiqueta="Detalle"
                          caja
                          value={borrador.descripcion}
                          onChange={(e) => cambiar({ descripcion: e.target.value })}
                          placeholder={sugerenciaDescripcion.texto}
                          maxLength={TOPES_PRENDA.descripcion}
                        />
                      </CampoGuiado>
                      <CampoGuiado id="prenda-nombre" guia={guia} titulo="Nombre" ayuda={tipo ? "El tipo lo pone la categoría; tú escribes el resto" : "Como se lo dirías a un cliente"}>
                        <NombreDePrenda
                          id="prenda-nombre-caja"
                          tipos={tipos}
                          tipo={tipo}
                          onTipo={(t) => cambiarNombre(t, propio)}
                          valor={propio}
                          onValor={(v) => cambiarNombre(tipo, v)}
                          sugeridas={tipo ? floresLibres({ referencias: vocabulario?.nombresPorCategoria[destino.categoriaId] ?? [], tipos, colores: nombresColores }) : []}
                          avisos={tipo ? avisosDelNombre(propio, { tipos, colores: nombresColores, otrosTipos: otrosTipos(categoria?.prefijo) }) : []}
                          placeholderLibre={sugerenciaNombre.texto}
                          nombreFinal={borrador.nombre}
                        />
                        {nombreDeLaOrden && !propio.trim() && (
                          <p className="mt-2 text-sm text-taupe">
                            En la orden dice «{nombreDeLaOrden}».{" "}
                            <button
                              type="button"
                              onClick={() => {
                                const n = nombreInicialDeLaHoja(nombreDeLaOrden.slice(0, TOPES_PRENDA.nombre), tipos);
                                cambiarNombre(n.tipo, n.propio);
                              }}
                              className="btn-cayla btn-enlace text-xs"
                            >
                              Usar ese nombre
                            </button>
                          </p>
                        )}
                      </CampoGuiado>
                    </>
                  )}

                  {paso === 2 && (
                    <>
                      {elegirTallas}
                      {permisoFotos.fotos ? fotosYColores : elegirColores}
                      {/* Reserva su línea: lo que se crea aparece con la primera talla y no empuja el pie. Vacía no dice nada: la guía ya dice qué sigue. */}
                      <p className={`min-h-11 ${queSeCrea ? "nota-cayla sin-i" : ""}`}>{queSeCrea}</p>
                    </>
                  )}

                  {paso === 3 && (
                    // El precio, compacto (Felipe 2026-12-07, cara A de `docs/maquetas/recibir-sin-aviso-2026-12/`): el costo y el precio lado a lado;
                    // bajo el precio, el sugerido y la propuesta de la IA. Sin la línea del margen ni las notas: «optimiza el espacio».
                    <div className="grid gap-4 sm:grid-cols-2">
                      {veCosto && (
                        <CampoGuiado id="prenda-costo" guia={guia}>
                          <CampoMonto
                            etiqueta={guia.etiqueta("prenda-costo", "Costo")}
                            inputMode="decimal"
                            placeholder="0.00"
                            value={costo}
                            onChange={(e) => setCosto(e.target.value)}
                            onBlur={avisoCosto.alSalir}
                            leer={(t) => leerCostoCierre(t).valor}
                            pie={avisoCosto.motivo ?? undefined}
                            tono={avisoCosto.motivo ? "error" : undefined}
                            sinPie={!avisoCosto.motivo}
                          />
                        </CampoGuiado>
                      )}
                      <div className="space-y-2">
                        <CampoGuiado id="prenda-precio" guia={guia}>
                          <CampoMonto
                            etiqueta={guia.etiqueta("prenda-precio", "Precio de venta")}
                            inputMode="decimal"
                            placeholder="0.00"
                            value={borrador.precio}
                            onChange={(e) => {
                              setTocados((x) => ({ ...x, precio: true }));
                              cambiar({ precio: e.target.value });
                            }}
                            sinPie
                          />
                        </CampoGuiado>
                        {/* ADR-0700: lo que tiene la prenda (de la compra) sube su objetivo; se ve, no se corrige. */}
                        <LoQueTieneLaPrenda rasgos={rasgos} />
                        <div className="flex flex-wrap items-center gap-2">
                          {sugerido && (
                            <button
                              type="button"
                              aria-pressed={Number(borrador.precio.trim().replace(",", ".")) === sugerido.precio}
                              onClick={() => {
                                setTocados((x) => ({ ...x, precio: true }));
                                cambiar({ precio: sugerido.precio.toFixed(2) });
                              }}
                              title={`Llega a tu objetivo de ${sugerido.margen} %`}
                              className="btn-cayla btn-sutil btn-chico"
                            >
                              Sugerido {soles(sugerido.precio)}
                            </button>
                          )}
                          {/* ADR-0641 act. 2026-11-11 (Felipe: «sola, al llegar al paso»): la IA propone con el costo de arriba y las parecidas. */}
                          <PropuestaDePrecio
                            origen="recepcion"
                            automatica
                            discreta
                            className="contents"
                            categoriaId={destino.categoriaId}
                            tejidoId={borrador.tejidoId}
                            referencia={borrador.nombre}
                            descripcion={borrador.descripcion}
                            costoBase={costoBase}
                            rasgos={rasgos}
                            precioBase={borrador.precio}
                            disabled={guardando}
                            onUsar={(p) => {
                              setTocados((x) => ({ ...x, precio: true }));
                              cambiar({ precio: p });
                            }}
                            onDejar={() => setTocados((x) => ({ ...x, precio: true }))}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                {elegirTallas}
                {permisoFotos.fotos ? fotosYColores : elegirColores}
                <CampoGuiado id="prenda-nuevas" guia={guia}>
                  <p className="text-sm text-tinta">{queSeCrea ?? "Elige una talla o color"}</p>
                </CampoGuiado>
                {quienRecibe}
              </>
            )}

            {avisos}

            {/* Con todo listo no dice nada: el botón de al lado ya lo dice (Felipe 2026-12-07). */}
            <PieGuia guia={guia} listo={null} />
            <div className="pie-acciones pie-hoja-fijo pt-1">
              {nueva && paso > PASOS_PRENDA[0].numero && <Volver onClick={() => irAPaso(paso - 1)} deshabilitado={guardando} a="Volver al paso anterior" className="mr-auto" />}
              <Boton type="button" peso="fantasma" onClick={() => avisoSalida.pedirAccion(cerrar)} disabled={guardando}>
                Cancelar
              </Boton>
              {/* Una `key` por botón: sin ella, React reusaba el MISMO <button> y, al tocar «Seguir» en el paso 2, lo volvía `submit` antes de
                  que el navegador terminara el clic, que enviaba el formulario y creaba la prenda sin mostrar el paso del precio (Felipe
                  2026-11-12, corrida de /flujo-de-negocio). Lo vigila `lib/botones-que-cambian-de-tipo.test.ts`. */}
              {enUltimoPaso ? (
                <Boton key="crear" type="submit" peso="primario" cargando={guardando} textoCargando={nueva ? "Creando…" : "Sumando…"} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                  {nueva ? "Crear y contar" : nuevas > 0 ? `Sumar ${nuevas} y contar` : destino.enTabla ? "Listo" : "Sumar y contar"}
                </Boton>
              ) : (
                <Boton key="seguir" type="button" peso="primario" onClick={seguir} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                  <span className="flex items-center gap-2">
                    Seguir
                    <ArrowRight aria-hidden className="-my-1 h-4 w-4 shrink-0" />
                  </span>
                </Boton>
              )}
            </div>
            {avisoSalida.aviso}
          </form>
          {/* La hoja de ángulos de la IA, fuera del formulario: sus teclas no le llegan (ADR-0128). */}
          {catalogo.hoja}
        </IdentidadAltaProveedor>
  );

  if (dentroDeOtraHoja) {
    return (
      <section ref={seccionEnLinea} aria-label="Agregar talla o color" className="anim-revelar mt-5 scroll-mt-4 space-y-3 border-t border-sand pt-5">
        <TituloGrupo>Agregar talla o color</TituloGrupo>
        {contenido(onCerrar)}
      </section>
    );
  }
  return (
    <Modal titulo={titulo} tamano={nueva || destino.enTabla ? "ancha" : "mediana"} bloqueado={guardando} onClose={onCerrar} antesDeCerrar={avisoSalida.pedirAccion} focoEnLaHoja={nueva}>
      {(cerrar) => contenido(cerrar)}
    </Modal>
  );
}
