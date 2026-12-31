"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Camera, ChevronDown, ImageUp, Images, QrCode, Repeat } from "lucide-react";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { IdentidadAltaProveedor } from "@/components/alta-producto/IdentidadAlta";
import { NombreDePrenda } from "@/components/alta-producto/NombreDePrenda";
import { PropuestaDePrecio } from "@/components/alta-producto/PropuestaDePrecio";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { guardarPrenda, subirFotosDeLaPrenda } from "@/components/recepcion-envio/guardar-prenda";
import { LoQueTieneLaPrenda } from "@/components/recepcion-envio/LoQueTieneLaPrenda";
import { useListasDeRasgos, useReglasDePrecio } from "@/components/ReglasDePrecio";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, CampoMonto, CampoTexto } from "@/components/ui/campos";
import { fondoDeColor } from "@/components/ui/MuestraColor";
import { MenuAcciones } from "@/components/ui/MenuAcciones";
import { useConDedo } from "@/components/ui/useEnCelular";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { useValidarAlSalir } from "@/components/ui/useValidarAlSalir";
import type { ColorAlta } from "@/lib/alta-producto";
import type { TipoVocabulario } from "@/lib/alta-producto-ejes";
import { fondoDeMezcla, tonosDeMezcla } from "@/lib/color-combinado";
import { soles } from "@/lib/compras-reglas";
import { repartirEtiquetas, unirEtiquetas } from "@/lib/etiquetas-alta-reglas";
import { leerPermisoDeFotos } from "@/lib/foto-catalogo-cliente";
import { listaDicha } from "@/lib/lista-dicha";
import { eleccionDeRasgos, rasgosEfectivos, sugerirPrecio } from "@/lib/margen-por-rasgos";
import { avisosDelNombre, floresLibres, otrosTipos, tiposDeCategoria } from "@/lib/nombre-de-prenda";
import { conOfrecido, SIN_ALTAS, conAltas, type OfrecidoEnCategoria } from "@/lib/recepcion-altas-reglas";
import { usoDeColores, type UsoReciente } from "@/lib/recepcion-campo-lista-reglas";
import { leerCostoCierre } from "@/lib/recepcion-conteo-reglas";
import { gruposDeCategorias, gruposDeMarcas, proveedorDeLaMarca, SIN_MARCA, type PrendaDelCatalogo } from "@/lib/recepcion-cual-es-reglas";
import { buscarEnElCatalogo } from "@/lib/recepcion-envio-acciones";
import { argsPrepararPrenda, costoComoTexto, pidePatron, pideTejido, TOPES_PRENDA, type BorradorPrenda, type CategoriaParaRecibir, type PrendaRecepcion, type VocabularioParaRecibir } from "@/lib/recepcion-envio-reglas";
import { ACEPTA_FOTO_TOMADA, estadoDeLaFoto, fotoParaCrear, TEXTO_DEL_ESTADO } from "@/lib/recepcion-foto-reglas";
import { fichaDeLaAnterior, loQueLlena, recordarPrenda, type PrendaAnterior } from "@/lib/recepcion-igual-que-anterior";
import { parecidasDelNombre } from "@/lib/recepcion-modelos-reglas";
import { camposDeLaNueva, conCategoria, conNombre, contextoDe, marcaDe, tallasEnOrden, tieneAlgo, type LaNueva } from "@/lib/recepcion-prenda-nueva-reglas";
import { sugerirDescripcion, sugerirNombre } from "@/lib/sugerencias-alta-producto";
import { ayudaDeTejido } from "@/lib/tejido-ayuda";
import { nombreTemporada, SIN_PROPIA } from "@/lib/temporada-reglas";
import type { ControlResponsable } from "@/lib/useResponsable";
import { MarcaNuevaRecepcion, type MarcaRegistrada } from "../MarcaNuevaRecepcion";
import type { ProveedorDeLaLista } from "../ProveedorNuevoRecepcion";
import type { FotosDelConteo } from "../useFotosDelConteo";
import { AyudaDelCosto } from "./AyudaDelCosto";
import { CampoDeLista, dibujoDe } from "./CampoDeLista";
import { AvisoAlElegir, type FalloAlElegir } from "./CualEs";
import { Fichas } from "./Fichas";
import { ListaDeColores } from "./ListaDeColores";
import { ListaDeInsignias } from "./ListaDeInsignias";
import { ListaDeTallas } from "./ListaDeTallas";
import { MuestraDeTela } from "./MuestraDeTela";
import { Tela } from "./Tela";
import { useOfrecer } from "./useOfrecer";

// «Prenda nueva» (ADR-0781): lo que salió de la caja y no está en el catálogo se crea en una sola página, sin pasos, y se cuenta enseguida. Guarda con la función de
// siempre (`preparar_prenda_al_recibir`); lo escrito vive en el envío (`onBorrador`), así que tocar otra fila y volver no lo pierde.
//
// El costo y el precio se escriben: lo que anotó la compra va al lado, con «Usar», nunca puesto solo (Felipe 2026-12-29).
//
// Medidas: app/estilos/vidrio/recibir-cual.css, con las de la maqueta que Felipe aprobó.

/** Lo que Compras anotó de la fila que se está creando. */
export type LoDeLaCompra = { despachoItemId: string; categoriaId: string; marcaId: string | null; costo: number | null; precio: number | null; rasgos: readonly string[]; afuera: number | null };

type Props = {
  despachoId: string;
  /** La llave de su foto entre las del conteo. */
  claveFoto: string;
  inicial: LaNueva;
  onBorrador: (n: LaNueva) => void;
  /** La fila ya dice su categoría y su marca (lo que anotó Compras): se cambian con «Corregir». */
  fija: { marca: string; onCorregir?: () => void } | null;
  compra: LoDeLaCompra | null;
  /** El proveedor de su fila, si ya está en la lista. `undefined`: lo dice la marca, o se pregunta. */
  proveedorDeLaFila: string | null | undefined;
  categorias: readonly CategoriaParaRecibir[];
  colores: readonly ColorAlta[];
  uso: UsoReciente;
  vocabulario: VocabularioParaRecibir | null;
  marcas: readonly { id: string; nombre: string }[];
  /** Las marcas del envío: van primero. */
  marcasDelEnvio: readonly string[];
  vinculos: readonly { marcaId: string; proveedorId: string }[];
  proveedores: readonly ProveedorDeLaLista[];
  directorio: readonly ProveedorDeLaLista[];
  sinAviso: boolean;
  /** Sin él, quien recibe no pone el costo de lo que llegó sin aviso. */
  veCosto: boolean;
  responsable: ControlResponsable;
  fotos: FotosDelConteo;
  onFotoCelular: (nombre: string) => void;
  /** «Igual que …»: la última creada en este envío. */
  anteriorDe: (categoriaId: string) => PrendaAnterior | null;
  ultima: PrendaAnterior | null;
  onRecordar: (p: PrendaAnterior) => void;
  onColorNuevo: (c: ColorAlta) => void;
  onOfrecido: (o: OfrecidoEnCategoria) => void;
  onMarcaNueva: (r: MarcaRegistrada) => void;
  onProveedorNuevo: (p: ProveedorDeLaLista) => void;
  /** «Ya existe»: era esa. */
  onElegir: (p: PrendaDelCatalogo) => Promise<FalloAlElegir>;
  /** Quedó creada: se pone en su fila. */
  onCreada: (p: PrendaRecepcion, de: { categoriaId: string; marcaId: string | null; proveedorId: string | null; costo: string | null }) => Promise<FalloAlElegir>;
  onVolver: () => void;
};

/** Todo lo que se crea a mitad de la página (una talla, un color, una marca) lo firma quien recibe. */
export function PrendaNueva(props: Props) {
  return (
    <IdentidadAltaProveedor control={props.responsable}>
      <Pagina {...props} />
    </IdentidadAltaProveedor>
  );
}

function Pagina({
  despachoId,
  claveFoto,
  inicial,
  onBorrador,
  fija,
  compra: compraDeLaFila,
  proveedorDeLaFila,
  categorias: categoriasDeAfuera,
  colores,
  uso,
  vocabulario,
  marcas,
  marcasDelEnvio,
  vinculos,
  proveedores,
  directorio,
  sinAviso,
  veCosto,
  responsable,
  fotos,
  onFotoCelular,
  anteriorDe,
  ultima,
  onRecordar,
  onColorNuevo,
  onOfrecido,
  onMarcaNueva,
  onProveedorNuevo,
  onElegir,
  onCreada,
  onVolver,
}: Props) {
  const conDedo = useConDedo();
  const [n, setN] = useState(inicial);
  const guardarBorrador = useRef(onBorrador);
  useEffect(() => {
    guardarBorrador.current = onBorrador;
  });
  useEffect(() => guardarBorrador.current(n), [n]);

  // Lo que la categoría empezó a ofrecer desde aquí se ve en el mismo toque, sin esperar a que la pantalla lo sume.
  const [altas, setAltas] = useState(SIN_ALTAS);
  const categorias = useMemo(() => conAltas({ marcas: [], vinculos: [], categorias: [...categoriasDeAfuera] }, altas)!.categorias, [categoriasDeAfuera, altas]);
  const ofrecido = (o: OfrecidoEnCategoria) => {
    setAltas((a) => conOfrecido(a, o));
    onOfrecido(o);
  };
  const categoria = categorias.find((c) => c.id === n.categoriaId) ?? null;
  const ctx = contextoDe(categoria);
  // Lo que anotó la compra vale para su categoría y su marca: si aquí se cambian, ya no es de esa línea.
  const compra = compraDeLaFila && compraDeLaFila.categoriaId === n.categoriaId && compraDeLaFila.marcaId === marcaDe(n) ? compraDeLaFila : null;
  const { ofrecer, crear } = useOfrecer(n.categoriaId || null, ofrecido);
  const poner = (cambio: Partial<LaNueva>) => setN((x) => ({ ...x, ...cambio }));
  const enPrenda = (cambio: Partial<BorradorPrenda>) => setN((x) => ({ ...x, prenda: { ...x.prenda, ...cambio } }));

  // ---- La foto: la misma que se toma al contar ----
  const [permiteFotos, setPermiteFotos] = useState(true);
  useEffect(() => {
    let vigente = true;
    void leerPermisoDeFotos().then((p) => vigente && setPermiteFotos(p.fotos));
    return () => {
      vigente = false;
    };
  }, []);
  const tomada = fotos.tomadas.get(claveFoto);
  const vista = fotos.vistasTomadas.get(claveFoto) ?? null;
  const estadoFoto = estadoDeLaFoto(fotos.cargandoFoto.has(claveFoto), tomada);
  const prefijo = categoria?.prefijo ?? null;
  const camara = useRef<HTMLInputElement>(null);
  const archivo = useRef<HTMLInputElement>(null);

  // ---- La marca y su proveedor ----
  const [creandoMarca, setCreandoMarca] = useState<string | null>(null);
  const marca = marcas.find((m) => m.id === n.marcaId) ?? null;
  const proveedorDicho = compra ? null : proveedorDeLaFila !== undefined ? proveedorDeLaFila : n.marcaId === "" ? null : proveedorDeLaMarca(marcaDe(n), proveedores, vinculos, sinAviso);
  const preguntaProveedor = proveedorDicho === "preguntar";
  const proveedorId = preguntaProveedor ? n.proveedorId || null : proveedorDicho;
  const delProveedor = useMemo(() => {
    const suyos = new Set(proveedores.map((p) => p.id));
    return [...new Set(vinculos.filter((v) => suyos.has(v.proveedorId)).map((v) => v.marcaId))];
  }, [proveedores, vinculos]);

  // ---- El nombre ----
  const contextoNombre = { familia: categoria?.familia, prefijo: categoria?.prefijo };
  const tipos = tiposDeCategoria(categoria ? contextoNombre : null);
  const nombresColores = useMemo(() => colores.map((c) => c.nombre), [colores]);
  const nombre = n.prenda.nombre.trim();
  // «Ya existe Blusa Lucía. ¿Es esta?»: se mira mientras se escribe, en su categoría. No frena: la base es la que no deja repetir.
  const claveParecida = categoria && nombre.length >= 3 && n.propio.trim() !== "" ? `${categoria.id}|${nombre}` : "";
  const [parecida, setParecida] = useState<{ clave: string; prenda: PrendaDelCatalogo | null } | null>(null);
  const claveMarcas = marcasDelEnvio.join(",");
  const categoriaAlDia = useRef(categoria);
  useEffect(() => {
    categoriaAlDia.current = categoria;
  });
  useEffect(() => {
    if (!claveParecida) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      void buscarEnElCatalogo({ categoria: categoriaAlDia.current, busqueda: nombre, marcas: claveMarcas ? claveMarcas.split(",") : [] }).then((r) => {
        if (vigente) setParecida({ clave: claveParecida, prenda: parecidasDelNombre(nombre, r.prendas).pregunta });
      });
    }, 350);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [claveParecida, nombre, claveMarcas]);
  const yaExiste = parecida?.clave === claveParecida ? parecida.prenda : null;

  // ---- El costo y el precio ----
  const lecturaCosto = leerCostoCierre(veCosto ? n.costo : "");
  const avisoCosto = useValidarAlSalir(lecturaCosto.problema);
  const costoBase = lecturaCosto.valor != null ? costoComoTexto(lecturaCosto.valor) : "";
  const reglasDePrecio = useReglasDePrecio();
  const listasDeRasgos = useListasDeRasgos();
  const rasgos = rasgosEfectivos(eleccionDeRasgos(compra?.rasgos ?? []), reglasDePrecio.casillas, {
    tejidoSeNota: n.prenda.tejidoId !== "" && listasDeRasgos.tejidosQueSeNotan.has(n.prenda.tejidoId),
    marcaConocida: listasDeRasgos.marcasConocidas.has(n.marcaId),
  });
  const costoLeido = lecturaCosto.valor ?? 0;
  const sugerido = costoLeido > 0 ? sugerirPrecio({ costo: costoLeido, reglas: reglasDePrecio, rasgos, afuera: compra?.afuera ?? null }) : null;
  const precioPuesto = Number(n.prenda.precio.trim().replace(",", "."));
  // La IA se pide una vez, al llegar al precio con el costo escrito: antes no tiene con qué.
  const [llegoAlPrecio, setLlegoAlPrecio] = useState(false);

  // ---- «Igual que …» ----
  const anterior = categoria ? anteriorDe(categoria.id) : ultima;
  const categoriaAnterior = anterior ? (categorias.find((c) => c.id === anterior.categoriaId) ?? null) : null;
  const ctxAnterior = contextoDe(categoriaAnterior);
  const ficha =
    anterior && categoriaAnterior
      ? fichaDeLaAnterior(anterior, { categoriaId: anterior.categoriaId, curva: categoriaAnterior.tallas, pideTejido: pideTejido(ctxAnterior), pidePatron: pidePatron(ctxAnterior), elegido: n.prenda })
      : null;
  function igualQueLaAnterior() {
    if (!anterior || !categoriaAnterior) return;
    setN((x) => {
      const con = conCategoria(x, categoriaAnterior);
      return {
        ...con,
        marcaId: con.marcaId || (marcas.find((m) => m.id === anterior.marcaId)?.id ?? ""),
        prenda: { ...con.prenda, ...(ficha ? loQueLlena(anterior, ficha, categoriaAnterior.tallas) : {}) },
      };
    });
  }

  // ---- Las listas ----
  const [abierta, setAbierta] = useState<"colores" | "carta" | "tallas" | "insignias" | null>(null);
  const botonColores = useRef<HTMLButtonElement>(null);
  const botonTallas = useRef<HTMLButtonElement>(null);
  const botonInsignias = useRef<HTMLButtonElement>(null);
  const insignias = useMemo(() => unirEtiquetas(vocabulario?.etiquetas ?? [], n.etiquetas), [vocabulario?.etiquetas, n.etiquetas]);
  const cubiertas = repartirEtiquetas(insignias, { categoriaId: n.categoriaId }).cubiertas;
  const insigniasPuestas = (n.prenda.etiquetaIds ?? []).flatMap((id) => insignias.find((e) => e.id === id && !cubiertas.some((c) => c.id === id)) ?? []);
  const temporadas = vocabulario?.temporadas?.lista ?? [];
  const temporada = nombreTemporada(temporadas, n.prenda.temporada || undefined);
  const tejido = ctx.tejidos.find((t) => t.id === n.prenda.tejidoId)?.texto ?? null;
  const patron = ctx.patrones.find((t) => t.id === n.prenda.patronId)?.texto ?? null;
  const porCodigo = useMemo(() => new Map(colores.map((c) => [c.codigo, c])), [colores]);
  const muestra = (c: ColorAlta): CSSProperties => {
    const t = tonosDeMezcla(c, porCodigo);
    return { background: t && t.length >= 2 ? fondoDeMezcla(t) : (fondoDeColor(c.hex, c.familiaColor, c.tipo) ?? undefined) };
  };
  const [errorDeTela, setErrorDeTela] = useState<string | null>(null);
  /** Un tejido o un patrón que la categoría no usaba se le suma en el momento; sin permiso, se dice y no se elige. */
  async function elegirTela(eje: "tejidos" | "patrones", valor: { id: string; texto: string }) {
    setErrorDeTela(null);
    const fallo = ctx[eje].some((x) => x.id === valor.id) ? null : await ofrecer({ [eje]: [valor] });
    if (fallo) return setErrorDeTela(fallo);
    enPrenda(eje === "tejidos" ? { tejidoId: valor.id } : { patronId: valor.id });
  }
  async function crearTela(eje: Extract<TipoVocabulario, "tejidos" | "patrones">, texto: string) {
    const r = await crear(eje, texto);
    if (!r.valor) return setErrorDeTela(r.error);
    await elegirTela(eje, r.valor);
  }
  const listaDeTelas = (eje: "tejidos" | "patrones") => {
    const suyos = new Set(ctx[eje].map((x) => x.id));
    const opcion = (x: { id: string; texto: string }) => ({ valor: x.id, texto: x.texto, ayuda: (eje === "tejidos" && ayudaDeTejido(x.texto)?.queEs) || undefined });
    return [
      { titulo: `Los de ${categoria?.nombre.toLocaleLowerCase("es") ?? "la categoría"}`, opciones: ctx[eje].map(opcion) },
      { titulo: "Otros", opciones: (vocabulario?.[eje] ?? []).filter((x) => !suyos.has(x.id)).map(opcion) },
    ].filter((g) => g.opciones.length > 0);
  };
  const nombreDeTela = (eje: "tejidos" | "patrones", id: string) => [...ctx[eje], ...(vocabulario?.[eje] ?? [])].find((x) => x.id === id)?.texto ?? "";
  const muestraDeTela = (eje: "tejidos" | "patrones", id: string) => <MuestraDeTela eje={eje} nombre={nombreDeTela(eje, id)} imagenUrl={vocabulario?.imagenes[eje]?.[id]} />;
  const campoTela = (eje: "tejidos" | "patrones", id: string, texto: string | null, etiqueta: string, marcador: string) => (
    <CampoDeLista
      etiqueta={etiqueta}
      titulo={etiqueta}
      valor={id}
      texto={texto ?? ""}
      marcador={categoria ? marcador : "Primero la categoría"}
      deshabilitado={!categoria}
      icono={texto ? muestraDeTela(eje, id) : undefined}
      iconoDe={(v) => muestraDeTela(eje, v)}
      conCarta
      grupos={listaDeTelas(eje)}
      onElegir={(v) => {
        const valor = [...ctx[eje], ...(vocabulario?.[eje] ?? [])].find((x) => x.id === v);
        if (valor) void elegirTela(eje, { id: valor.id, texto: valor.texto });
      }}
      onCrear={(t) => void crearTela(eje, t)}
    />
  );

  // ---- Qué falta ----
  const campos = camposDeLaNueva(n, ctx, { foto: !permiteFotos ? "no-se-pide" : estadoFoto === "cargando" ? "llegando" : tomada ? "hecha" : "falta", preguntaProveedor, costo: veCosto ? { problema: lecturaCosto.problema } : null });
  const guia = useGuiaCampos([
    ...campos,
    ...(responsable.listo ? [] : [{ id: "prenda-responsable", nombre: "Quién recibe", requerido: true, hecho: false, pendiente: responsable.motivo ?? "Elige quién recibe." }]),
  ], { enModal: false });

  // ---- Crear ----
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<FalloAlElegir>(null);
  const [repetida, setRepetida] = useState<{ casi: boolean; productoId: string; mensaje: string } | null>(null);
  /** Ya quedó en el catálogo y no se pudo poner en su fila: el botón solo reintenta eso. */
  const [creada, setCreada] = useState<PrendaRecepcion | null>(null);
  const enVuelo = useRef(false);
  const salida = useSalidaSinGuardar(tieneAlgo(n) && !creada, "Llenaste parte de esta prenda y todavía no se creó. Si sales ahora, se pierde lo que llenaste.");

  async function ponerla(prenda: PrendaRecepcion) {
    const fallo = await onCreada(prenda, { categoriaId: n.categoriaId, marcaId: marcaDe(n), proveedorId, costo: costoBase || null });
    if (fallo) {
      setCreada(prenda);
      setError(typeof fallo === "string" ? `${prenda.nombre} ya está en el catálogo, pero no se pudo poner en la lista. ${fallo}` : fallo);
    }
  }
  /** Lo que se decide desde un aviso: usar la que ya existe, contarla aparte. */
  async function hacer(que: () => Promise<FalloAlElegir>) {
    if (enVuelo.current) return;
    enVuelo.current = true;
    setGuardando(true);
    setError(null);
    try {
      setError(await que());
    } finally {
      enVuelo.current = false;
      setGuardando(false);
    }
  }

  async function crearYContar(confirmoDistinto: boolean) {
    if (enVuelo.current) return;
    if (!creada && !guia.puedeConfirmar) return void guia.revisar();
    enVuelo.current = true;
    setGuardando(true);
    setError(null);
    setRepetida(null);
    try {
      if (creada) return await ponerla(creada);
      const args = argsPrepararPrenda(n.prenda, ctx, {
        despachoId,
        despachoItemId: compra?.despachoItemId ?? null,
        categoriaId: n.categoriaId,
        marcaId: marcaDe(n),
        productoId: null,
        confirmoDistinto,
        token: n.token,
        proveedorId,
      });
      const r = await guardarPrenda(args, responsable, null, "crear la prenda");
      if (r.tipo === "parecida" && r.productoId) return setRepetida({ casi: r.causa === "nombre_casi_igual", productoId: r.productoId, mensaje: r.mensaje });
      if (r.tipo !== "ok") return setError(r.mensaje);
      const { prenda } = r;
      const [foto] = fotoParaCrear(tomada, tomada ? fotos.iaEnCamino(tomada.archivo) : null);
      if (foto && permiteFotos) {
        const png = foto.ia ? (foto.ia.usar ? foto.ia.png : null) : ((await foto.iaEnCamino) ?? null);
        const unico = n.prenda.colorCodigos.length === 1 ? n.prenda.colorCodigos[0] : null;
        await subirFotosDeLaPrenda({ despachoId, productoId: prenda.productoId, fotos: [{ archivo: foto.archivo, png, colorCodigo: unico }], nueva: true, responsable });
      }
      onRecordar({
        ...recordarPrenda({ categoriaId: n.categoriaId, marcaId: n.marcaId, nombre: prenda.nombre, tejidoId: n.prenda.tejidoId, patronId: n.prenda.patronId, tallaIds: n.prenda.tallaIds }, { tejidos: ctx.tejidos, patrones: ctx.patrones, tallas: ctx.tallas }),
        productoId: prenda.productoId,
      });
      avisar.exito(`${prenda.nombre} creada`, { detalle: prenda.estadoAlta === "pendiente" ? "Ya puedes contarla. Un líder la revisa después en Productos." : "Ya puedes contarla." });
      await ponerla(prenda);
    } finally {
      enVuelo.current = false;
      setGuardando(false);
    }
  }

  const usarLaRepetida = (productoId: string) =>
    hacer(async () => {
      const r = await buscarEnElCatalogo({ categoria, busqueda: nombre, marcas: marcasDelEnvio });
      const p = r.prendas.find((x) => x.productoId === productoId);
      return p ? onElegir(p) : r.error ? "No llegó la señal. Vuelve a intentarlo." : "No se encontró esa prenda. Búscala con «Buscar».";
    });
  const avisos = useRef<HTMLDivElement>(null);
  const conAviso = error !== null || repetida !== null;
  useEffect(() => {
    if (conAviso) avisos.current?.scrollIntoView({ block: "nearest" });
  }, [conAviso]);

  const alElegirFoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void fotos.tomarFoto(claveFoto, f, prefijo);
  };
  // Con el dedo (teléfono o tablet) la cámara está a mano. Con el mouse, sea cual sea el ancho de la ventana, la foto se toma con el celular y su QR.
  const [porCamara, deArchivo] = conDedo
    ? ([
        { clave: "tomar", etiqueta: "Tomar foto", Icono: Camera, onSelect: () => camara.current?.click() },
        { clave: "elegir", etiqueta: "Elegir de tus fotos", Icono: Images, onSelect: () => archivo.current?.click() },
      ] as const)
    : ([
        { clave: "celular", etiqueta: "Foto con el celular", Icono: QrCode, onSelect: () => onFotoCelular(nombre || "La prenda nueva") },
        { clave: "subir", etiqueta: "Subir una foto", Icono: ImageUp, onSelect: () => archivo.current?.click() },
      ] as const);
  const ejemplo = sugerirNombre(contextoNombre).texto;

  return (
    <div className="rm-prenda rq-prenda-nueva" data-guia="recepcion.crear-prenda">
      <header className="rm-tit">
        <div className="rm-quees">
          <h2>Prenda nueva</h2>
        </div>
        {anterior && categoriaAnterior && (ficha || !categoria) && (
          <div className="rm-acc">
            <Boton type="button" peso="discreto" title="Copia su categoría, su marca, su tela y sus tallas" onClick={igualQueLaAnterior}>
              <span className="inline-flex items-center gap-2">
                <Repeat aria-hidden className="h-4 w-4 shrink-0" />
                <span className="rq-igual">Igual que {anterior.nombre}</span>
              </span>
            </Boton>
          </div>
        )}
      </header>

      <div className="rm-cuerpo">
        <div className="rm-avisos" ref={avisos}>
          {repetida && (
            <Aviso
              tono="atencion"
              chico
              titulo={repetida.mensaje}
              accion={
                <span className="flex flex-wrap items-center gap-x-4">
                  <button type="button" className="btn-cayla btn-enlace" disabled={guardando} onClick={() => void usarLaRepetida(repetida.productoId)}>
                    Usar esa prenda
                  </button>
                  {repetida.casi && (
                    <button type="button" className="btn-cayla btn-enlace" disabled={guardando} onClick={() => void crearYContar(true)}>
                      Es otra: crearla igual
                    </button>
                  )}
                </span>
              }
            />
          )}
          <AvisoAlElegir fallo={error} ocupado={guardando} onHacer={(que) => void hacer(que)} />
        </div>
        <fieldset className="rq-nueva-cuerpo" data-sin-foto={permiteFotos ? undefined : ""} disabled={guardando || creada !== null}>
          <legend className="sr-only">Los datos de la prenda</legend>
          {permiteFotos && (
            <CampoGuiado id="prenda-foto" guia={guia} titulo="Foto" className="rq-foto">
              <input ref={camara} type="file" accept={ACEPTA_FOTO_TOMADA} capture="environment" hidden onChange={alElegirFoto} />
              <input ref={archivo} type="file" accept={ACEPTA_FOTO_TOMADA} hidden onChange={alElegirFoto} />
              {vista ? (
                <>
                  <FotoQueSeAgranda src={vista} nombre="Foto de la prenda" className="rq-foto-tomada">
                    <Tela foto={vista} categoria={categoria} ancho={428} />
                  </FotoQueSeAgranda>
                  <div className="rq-foto-acc">
                    {estadoFoto && (
                      <span role="status" className="text-detalle text-secundario">
                        {TEXTO_DEL_ESTADO[estadoFoto]}
                      </span>
                    )}
                    <MenuAcciones
                      etiqueta="Otra foto"
                      cara={{ clase: "btn-cayla btn-enlace", contenido: "Otra foto" }}
                      items={[
                        { clave: porCamara.clave, etiqueta: porCamara.etiqueta, icono: <porCamara.Icono aria-hidden className="h-4 w-4" />, onSelect: porCamara.onSelect },
                        { clave: deArchivo.clave, etiqueta: deArchivo.etiqueta, icono: <deArchivo.Icono aria-hidden className="h-4 w-4" />, onSelect: deArchivo.onSelect },
                      ]}
                    />
                    {fotos.puedeIA && (
                      <button type="button" className="btn-cayla btn-enlace" aria-pressed={tomada?.sinFondo ?? false} onClick={() => fotos.cambiarSinFondo(claveFoto, !(tomada?.sinFondo ?? false), prefijo)}>
                        {tomada?.sinFondo ? "Dejar el fondo" : "Quitar el fondo"}
                      </button>
                    )}
                    <button type="button" className="btn-cayla btn-enlace" onClick={() => fotos.quitarFotoTomada(claveFoto)}>
                      Quitar
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button type="button" className="rq-camara" onClick={porCamara.onSelect} disabled={estadoFoto === "cargando"}>
                    <porCamara.Icono aria-hidden className="h-5 w-5" />
                    {estadoFoto === "cargando" ? TEXTO_DEL_ESTADO.cargando : porCamara.etiqueta}
                  </button>
                  <div className="rq-foto-acc">
                    <button type="button" className="btn-cayla btn-enlace" onClick={deArchivo.onSelect}>
                      {deArchivo.etiqueta}
                    </button>
                    <button type="button" className="btn-cayla btn-enlace" aria-pressed={n.sinFoto} onClick={() => poner({ sinFoto: true })}>
                      Sin foto por ahora
                    </button>
                  </div>
                </>
              )}
            </CampoGuiado>
          )}

          <div className="rq-campos">
            <div className="rq-par">
              <CampoGuiado id="prenda-categoria" guia={guia} titulo="Categoría">
                {fija ? (
                  <button type="button" className="rq-elige" disabled={!fija.onCorregir} title={fija.onCorregir ? "Corregir la categoría y la marca" : undefined} aria-label={`Categoría: ${categoria?.nombre ?? "sin categoría"}`} onClick={fija.onCorregir}>
                    {dibujoDe(categoria)}
                    <span>{categoria?.nombre}</span>
                  </button>
                ) : (
                  <CampoDeLista
                    etiqueta="Categoría"
                    titulo="Categoría"
                    valor={n.categoriaId}
                    texto={categoria?.nombre ?? ""}
                    marcador="Elige la categoría"
                    grupos={gruposDeCategorias(categorias, uso.categorias)}
                    icono={categoria ? dibujoDe(categoria) : undefined}
                    iconoDe={(id) => dibujoDe(categorias.find((c) => c.id === id))}
                    onElegir={(id) => {
                      const c = categorias.find((x) => x.id === id);
                      if (c) setN((x) => conCategoria(x, c));
                    }}
                  />
                )}
              </CampoGuiado>
              <CampoGuiado id="prenda-marca" guia={guia} titulo="Marca">
                {fija ? (
                  <button type="button" className="rq-elige" disabled={!fija.onCorregir} title={fija.onCorregir ? "Corregir la categoría y la marca" : undefined} aria-label={`Marca: ${fija.marca}`} onClick={fija.onCorregir}>
                    <span>{fija.marca}</span>
                  </button>
                ) : (
                  <CampoDeLista
                    etiqueta="Marca"
                    titulo="Marca"
                    valor={n.marcaId}
                    texto={n.marcaId === SIN_MARCA ? "Sin marca" : (marca?.nombre ?? "")}
                    marcador="Elige la marca"
                    grupos={gruposDeMarcas(marcas, { enElEnvio: marcasDelEnvio, delProveedor, uso: uso.marcas })}
                    onElegir={(marcaId) => poner({ marcaId, proveedorId: "" })}
                    onCrear={(t) => setCreandoMarca(t)}
                    crearNueva="Marca nueva"
                  />
                )}
              </CampoGuiado>
            </div>

            {preguntaProveedor && (
              <CampoGuiado id="prenda-proveedor" guia={guia} titulo="De qué proveedor">
                <CampoDeLista
                  etiqueta="De qué proveedor"
                  titulo="De qué proveedor"
                  valor={n.proveedorId}
                  texto={proveedores.find((p) => p.id === n.proveedorId)?.nombre ?? ""}
                  marcador="Elige el proveedor"
                  grupos={[{ titulo: "Los de este envío", opciones: proveedores.map((p) => ({ valor: p.id, texto: p.nombre })) }]}
                  onElegir={(v) => poner({ proveedorId: v })}
                />
              </CampoGuiado>
            )}

            <CampoGuiado id="prenda-nombre" guia={guia} titulo="Nombre">
              <NombreDePrenda
                compacta
                id="prenda-nombre-caja"
                tipos={tipos}
                tipo={n.tipo}
                onTipo={(t) => setN((x) => conNombre(x, t, x.propio))}
                valor={n.propio}
                onValor={(v) => setN((x) => conNombre(x, x.tipo, v))}
                sugeridas={n.tipo ? floresLibres({ referencias: vocabulario?.nombresPorCategoria[n.categoriaId] ?? [], tipos, colores: nombresColores, cuantas: 3 }) : []}
                avisos={n.tipo ? avisosDelNombre(n.propio, { tipos, colores: nombresColores, otrosTipos: otrosTipos(categoria?.prefijo) }) : []}
                placeholderLibre={ejemplo}
                nombreFinal={n.prenda.nombre}
                pie={!categoria && n.propio.trim() === "" ? "Elige la categoría y salen nombres libres." : undefined}
              />
              {yaExiste && !repetida && (
                <button type="button" className="rq-existe" disabled={guardando} onClick={() => void hacer(() => onElegir(yaExiste))}>
                  <Tela foto={yaExiste.fotoUrl} categoria={categoria} ancho={38} />
                  <span>
                    Ya existe <b>{yaExiste.nombre}</b>
                    {yaExiste.marca ? `, de ${yaExiste.marca.nombre}` : ""}. ¿Es esta?
                  </span>
                  <ArrowRight aria-hidden className="h-4 w-4 shrink-0" />
                </button>
              )}
            </CampoGuiado>

            {(!categoria || pideTejido(ctx) || pidePatron(ctx)) && (
              <div className="rq-par rq-telas">
                {(!categoria || pideTejido(ctx)) && (
                  <CampoGuiado id="prenda-tejido" guia={guia} titulo="Tejido">
                    {campoTela("tejidos", n.prenda.tejidoId, tejido, "Tejido", "De qué tela es")}
                  </CampoGuiado>
                )}
                {(!categoria || pidePatron(ctx)) && (
                  <CampoGuiado id="prenda-patron" guia={guia} titulo="Patrón">
                    {campoTela("patrones", n.prenda.patronId, patron, "Patrón", "Liso, rayas, flores")}
                  </CampoGuiado>
                )}
              </div>
            )}
            {errorDeTela && (
              <Aviso tono="error" chico>
                {errorDeTela}
              </Aviso>
            )}

            <div className="rq-par">
              {veCosto && (
                <CampoGuiado
                  id="prenda-costo"
                  guia={guia}
                  titulo={
                    <span>
                      Costo
                      <AyudaDelCosto />
                    </span>
                  }
                >
                  <CampoMonto
                    etiqueta="Costo"
                    etiquetaOculta
                    inputMode="decimal"
                    placeholder="0.00"
                    value={n.costo}
                    onChange={(e) => poner({ costo: e.target.value })}
                    onBlur={avisoCosto.alSalir}
                    leer={(t) => leerCostoCierre(t).valor}
                    pie={avisoCosto.motivo ?? undefined}
                    tono={avisoCosto.motivo ? "error" : undefined}
                    sinPie={!avisoCosto.motivo}
                  />
                  {compra?.costo != null && compra.costo > 0 && (
                    <p className="rq-ult">
                      En la compra, {soles(compra.costo)}
                      {costoLeido !== compra.costo && (
                        <button type="button" className="btn-cayla btn-enlace" onClick={() => poner({ costo: costoComoTexto(compra.costo!) })}>
                          Usar
                        </button>
                      )}
                    </p>
                  )}
                </CampoGuiado>
              )}
              <CampoGuiado id="prenda-precio" guia={guia} titulo="Precio de venta">
                <CampoMonto
                  etiqueta="Precio de venta"
                  etiquetaOculta
                  inputMode="decimal"
                  placeholder={sugerido ? sugerido.precio.toFixed(2) : "0.00"}
                  value={n.prenda.precio}
                  onFocus={() => setLlegoAlPrecio(true)}
                  onChange={(e) => enPrenda({ precio: e.target.value })}
                  sinPie
                />
                {compra?.precio != null && compra.precio > 0 && (
                  <p className="rq-ult">
                    Compras sugirió {soles(compra.precio)}
                    {precioPuesto !== compra.precio && (
                      <button type="button" className="btn-cayla btn-enlace" onClick={() => enPrenda({ precio: compra.precio!.toFixed(2) })}>
                        Usar
                      </button>
                    )}
                  </p>
                )}
                <LoQueTieneLaPrenda rasgos={rasgos} />
                <div className="rq-precio">
                  {sugerido && precioPuesto !== sugerido.precio && (
                    <button type="button" className="btn-cayla btn-enlace" aria-label={`Usar el precio sugerido, ${soles(sugerido.precio)}`} title={`Es el sugerido: llega a tu objetivo de ${sugerido.margen} %`} onClick={() => enPrenda({ precio: sugerido.precio.toFixed(2) })}>
                      Usar {soles(sugerido.precio)}
                    </button>
                  )}
                </div>
              </CampoGuiado>
              {llegoAlPrecio && categoria && (
                // A lo ancho de los dos: en la columna del precio, a 1100 px, su respuesta partía las palabras.
                <div className="rq-ia">
                  <PropuestaDePrecio
                    origen="recepcion"
                    automatica={costoBase !== ""}
                    discreta
                    className="contents"
                    categoriaId={categoria.id}
                    tejidoId={n.prenda.tejidoId}
                    referencia={n.prenda.nombre}
                    descripcion={n.prenda.descripcion}
                    costoBase={costoBase}
                    rasgos={rasgos}
                    precioBase={n.prenda.precio}
                    disabled={guardando}
                    onUsar={(p) => enPrenda({ precio: p })}
                  />
                </div>
              )}
            </div>

            <CampoGuiado id="prenda-colores" guia={guia} titulo="Colores que llegaron" retiene="fila">
              <Fichas
                items={n.prenda.colorCodigos.flatMap((codigo) => {
                  const c = colores.find((x) => x.codigo === codigo);
                  return c ? [{ clave: codigo, texto: c.nombre, muestra: <i aria-hidden data-color-dato style={muestra(c)} /> }] : [];
                })}
                onQuitar={(codigo) => enPrenda({ colorCodigos: n.prenda.colorCodigos.filter((x) => x !== codigo) })}
                boton={botonColores}
                marcador="Elige los colores"
                otro="Color"
                abierta={abierta === "colores" || abierta === "carta"}
                onAbrir={() => setAbierta("colores")}
                onTodos={() => setAbierta("carta")}
              />
            </CampoGuiado>

            {(ctx.tallas.length > 0 || !categoria) && (
              <CampoGuiado id="prenda-tallas" guia={guia} titulo="Tallas" retiene="fila">
                <Fichas
                  items={tallasEnOrden(ctx.tallas, n.prenda.tallaIds).map((t) => ({ clave: t.id, texto: t.valor }))}
                  onQuitar={(id) => enPrenda({ tallaIds: n.prenda.tallaIds.filter((x) => x !== id) })}
                  boton={botonTallas}
                  marcador={categoria ? "Elige las tallas" : "Primero la categoría"}
                  otro="Talla"
                  abierta={abierta === "tallas"}
                  onAbrir={() => setAbierta("tallas")}
                  deshabilitado={!categoria}
                />
              </CampoGuiado>
            )}

            <button type="button" className="rq-plegar" aria-expanded={n.masDatos} onClick={() => poner({ masDatos: !n.masDatos })}>
              Más datos
              <small>{listaDicha([temporada, ...insigniasPuestas.map((e) => e.nombre)].filter((x): x is string => !!x)) || "Temporada, insignias y detalle"}</small>
              <ChevronDown aria-hidden className="h-4 w-4 shrink-0" />
            </button>
            {n.masDatos && (
              <>
                {temporadas.length > 0 && (
                  <CampoGuiado id="prenda-temporada" guia={guia} titulo="Temporada">
                    <CampoDeLista
                      etiqueta="Temporada"
                      titulo="Temporada"
                      valor={n.prenda.temporada ?? SIN_PROPIA}
                      texto={temporada ?? ""}
                      marcador="La de su categoría"
                      todas="La de su categoría"
                      grupos={[{ titulo: "", opciones: temporadas.map((t) => ({ valor: t.clave, texto: t.nombre })) }]}
                      onElegir={(clave) => enPrenda({ temporada: clave })}
                    />
                  </CampoGuiado>
                )}
                {insignias.length > 0 && (
                  <CampoGuiado id="prenda-insignias" guia={guia} titulo="Insignias">
                    <Fichas
                      items={insigniasPuestas.map((e) => ({ clave: e.id, texto: e.nombre }))}
                      onQuitar={(id) => enPrenda({ etiquetaIds: (n.prenda.etiquetaIds ?? []).filter((x) => x !== id) })}
                      boton={botonInsignias}
                      marcador="Agregar insignia"
                      otro="Otra"
                      abierta={abierta === "insignias"}
                      onAbrir={() => setAbierta("insignias")}
                    />
                  </CampoGuiado>
                )}
                <CampoGuiado id="prenda-descripcion" guia={guia} titulo="Detalle">
                  <CampoTexto etiqueta="Detalle" caja sinPie value={n.prenda.descripcion} placeholder={sugerirDescripcion(contextoNombre).texto} maxLength={TOPES_PRENDA.descripcion} onChange={(e) => enPrenda({ descripcion: e.target.value })} />
                </CampoGuiado>
              </>
            )}
          </div>
        </fieldset>
      </div>

      <footer className="rm-pie rq-pie">
        <Boton type="button" peso="discreto" disabled={guardando} onClick={onVolver}>
          <span className="inline-flex items-center gap-2">
            <ArrowLeft aria-hidden className="h-4 w-4 shrink-0" />
            Buscar
          </span>
        </Boton>
        <div className="rq-falta">
          <PieGuia guia={guia} listo={null} tope={2} />
        </div>
        <Boton type="button" peso="primario" className="rq-crear" confirma={creada ? undefined : guia} cargando={guardando} textoCargando="Creando…" onClick={() => void crearYContar(false)}>
          {creada ? "Ponerla en la lista" : "Crear y contar"}
        </Boton>
      </footer>

      {salida.aviso}
      {(abierta === "colores" || abierta === "carta") && (
        <ListaDeColores
          control={botonColores}
          colores={colores}
          uso={usoDeColores(uso, n.categoriaId || null)}
          suyos={n.prenda.colorCodigos}
          elegidos={n.prenda.colorCodigos}
          onListo={async (colorCodigos) => {
            enPrenda({ colorCodigos });
            return null;
          }}
          onColorNuevo={onColorNuevo}
          enCarta={abierta === "carta"}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {abierta === "tallas" && categoria && (
        <ListaDeTallas
          control={botonTallas}
          deLaCategoria={categoria.tallas}
          todas={vocabulario?.tallas.map((t) => ({ id: t.id, valor: t.texto })) ?? categoria.tallas}
          categoria={categoria.nombre}
          categoriaId={categoria.id}
          elegidas={n.prenda.tallaIds}
          onOfrecido={ofrecido}
          onListo={async (tallaIds) => {
            enPrenda({ tallaIds });
            return null;
          }}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {abierta === "insignias" && (
        <ListaDeInsignias
          control={botonInsignias}
          insignias={insignias}
          categoriaId={n.categoriaId}
          elegidas={n.prenda.etiquetaIds ?? []}
          onElegidas={(etiquetaIds) => enPrenda({ etiquetaIds })}
          onCreada={(e) => setN((x) => ({ ...x, etiquetas: [...x.etiquetas, e] }))}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {creandoMarca !== null && (
        <MarcaNuevaRecepcion
          tipeado={creandoMarca}
          marcas={marcas}
          vinculos={vinculos}
          proveedores={sinAviso ? directorio : proveedores}
          proveedorInicial={sinAviso ? "" : (proveedores[0]?.id ?? "")}
          puedeAgregarProveedor={sinAviso}
          responsable={responsable}
          onProveedorNuevo={onProveedorNuevo}
          onRegistrada={(r) => {
            onMarcaNueva(r);
            poner({ marcaId: r.marca.id, proveedorId: proveedores.some((p) => p.id === r.proveedor.id) ? r.proveedor.id : "" });
            setCreandoMarca(null);
          }}
          onCerrar={() => setCreandoMarca(null)}
        />
      )}
    </div>
  );
}
