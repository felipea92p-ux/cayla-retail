"use client";

import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BotonDeshacer } from "@/components/ui/BotonDeshacer";
import { Anillo } from "@/components/ui/Anillo";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Check, ChevronRight, Info, Truck, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { debeEncolarse, traducirError } from "@/lib/error-escritura";
import { leerCostosAtipicos, type CostoAtipico } from "@/lib/costo-atipico-reglas";
import { AvisoCostoAtipico } from "@/components/AvisoCostoAtipico";
import { nuevaOperacion, porSubir, subidasEntre, type OperacionEncolada } from "@/lib/cola-offline";
import { useColaRecibir } from "@/lib/useColaRecibir";
import { ColaOfflineAviso } from "@/components/ColaOfflineAviso";
import { avisar } from "@/components/ui/Avisos";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { avisoConteoGuardado, avisoConteoRetomado, envioContado, mensajeDeSalida, unidadesDelEnvio } from "@/lib/recibir-cambio-de-sede";
import { useTrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import { clave } from "@/lib/buscar-prenda-v2";
import { usePistola } from "@/components/ui/usePistola";
import { Boton, CampoSelect, CampoTexto, Desplegable, Interruptor } from "@/components/ui/campos";
import { BarraFija } from "@/components/ui/BarraFija";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { Chip, type TonoChip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { EnvioRecibido, type ResultadoEnvio as Resultado } from "@/components/EnvioRecibido";
import { ResumenPrevioEnvio } from "@/components/ResumenPrevioEnvio";
import { conDueno, faltaElegirDueno, hayQueElegirDueno } from "@/lib/dueno-reglas";
import { useEmpresasDeSede } from "@/lib/useEmpresasDeSede";
import { ElegirDueno } from "@/components/existencias/ElegirDueno";
import { useResponsable } from "@/lib/useResponsable";
import { firmar } from "@/lib/responsable-reglas";
import { CifraQueCuenta } from "@/components/ui/CifraQueCuenta";
import { Resaltado } from "@/components/ui/Resaltado";
import { Pestanas } from "@/components/ui/Pestanas";
import { useFlip } from "@/lib/useFlip";
import { DecidirTodas, EditorDecision, etiquetaDecision, ResumenDecision, type Decision } from "@/components/DecisionFaltanteFila";
import { compararTallas } from "@/lib/tallas";
import { textoDeLaParte } from "@/lib/reparto-reglas";
import { diaMes } from "@/lib/fechas-lima";
import {
  chipLlegada,
  cierresElegidos,
  diasDeAtraso,
  estadoLinea,
  etiquetaConfirmar,
  faltanteDeLinea,
  notasPorReclamar,
  ordenarPorUrgencia,
  sinDecidir,
  textoEsperada,
  valorPorLlegar,
  type EstadoLinea,
} from "@/lib/recepciones-reglas";
import { ETIQUETA_TIPO_DOCUMENTO, soles, type CompraResumen, type LineaCompra } from "@/lib/compras-reglas";
import {
  armarPedidoEnvio,
  bloquesDelEnvio,
  comprobantesQueTraen,
  confirmarExtras,
  EVENTO_MARCAR,
  extraCompleto,
  guiaConFormato,
  inicialesProveedor,
  llegoLinea,
  movimientosDelEnvio,
  pendienteEnCola,
  proveedoresDelEnvio,
  resolverEscaneo,
  restarUnidad,
  resumenPorComprobante,
  sumarUnidad,
  totalesEnvio,
  type ExtraEnvio,
  type MovimientoDelEnvio,
  type PedidoEnvio,
  type Reparto,
} from "@/lib/envio-reglas";
import { Aviso } from "@/components/ui/Aviso";
import { Buscador } from "@/components/ui/Buscador";
import { ListaSugerencias, ariaDelBuscador } from "@/components/ui/ListaSugerencias";
import { MiniaturaPrenda, categoriaDe } from "@/components/ui/PrendaCelda";
import type { FilaConCategoria } from "@/lib/categoria-de-prenda";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { CLASE_MONTO_ILEGIBLE, atributosMontoTexto } from "@/components/ui/CampoMonto";
import { useCantidadEscrita, type CantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { MONTO_ILEGIBLE, montoIlegible } from "@/lib/monto-plata-reglas";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { prefiereQuieto } from "@/lib/movimiento-cliente";

// Recibir mercadería POR ENVÍO (ADR-0113). Lo que llega a la puerta es un envío —una agencia, una guía,
// varios bultos— y puede traer comprobantes de VARIOS proveedores y prendas que ningún comprobante lista. Todo se
// cuenta acá y se registra JUNTO, en una sola llamada atómica (`recibir_envio`): si algo falla no queda nada y el
// conteo sigue en pantalla para corregirlo. Lo que viene de otra sede de CAYLA NO se recibe acá (ADR-0299): se
// cuenta y se confirma en Traslados, donde además se elige si va al piso de venta o al almacén.
//
// Sale de `RecepcionCompraFormV2` (lista + panel de Felipe, 2026-09-14), con estas diferencias:
// · La lista se MARCA (casillas) y admite comprobantes de cualquier proveedor; antes, elegir uno de otro
//   proveedor descartaba la guía. Cada comprobante marcado es un bloque plegable.
// · Una sola guía para todo el envío (los proveedores no traen la suya: la recepción es por envío).
// · Los cuatro indicadores viven DEBAJO de «¿Qué llegó?» y desaparecen al marcar un comprobante.
// · Escaneo: cada lectura suma 1 al comprobante que trae esa prenda, sea del proveedor que sea.
// · Fuera de comprobante lleva ORIGEN: de qué proveedor viene y si es regalo.
// · Cuenta CUALQUIER colaborador de la sede. Quien no ve el dinero de Compras no ve montos (llegan en cero desde el
//   servidor). Qué pasa con lo que faltó lo decide quien recibe (ADR-0387; antes, solo un líder).
//
// La NOTA DE CRÉDITO ya no se registra acá (2026-09-19, módulo `/compras/notas-credito`): contar prendas y
// mover dinero eran dos cosas en la misma pantalla, y una de ellas no es de dinero. Lo que queda es contar y
// decidir qué pasó con lo que faltó; cuando un cierre deja al proveedor debiendo el documento, un aviso
// discreto lo dice y apunta al módulo («Se reclama en Notas de crédito ↗», a quien tiene ese módulo). El faltante se cierra
// igual acá: eso es operación, no dinero. La RPC `recibir_envio` sigue aceptando `p_notas_credito` —la base
// no se tocó—, pero esta pantalla lo manda siempre vacío.
//
// Se conserva de la versión anterior: D1 (una línea vacía es «sin contar»; un 0 es «no llegó nada»),
// D2 (lo que faltó se decide en la misma fila y se registra junto al confirmar), la curva de tallas para
// lo facturado sin talla ni color, y − / + grandes en celular (recibir es de pie, con una mano).
type Variante = {
  varianteId: string;
  sku: string;
  talla: string | null;
  color: string | null;
  productoId: string;
  referencia: string;
  codigosBarras: string[];
  /** El color como color (`retail.colores.hex`): la miniatura de la fila. `null` = sin hex. */
  colorHex?: string | null;
  /** La foto de la prenda en ESE color (`producto_fotos`); `null` = sin foto. */
  fotoUrl?: string | null;
} & FilaConCategoria;
type Ubicacion = { id: string; nombre: string };
type Proveedor = { id: string; nombre: string };


type Pestana = "prendas" | "fuera" | "notas";
type FiltroLista = "todas" | "atrasadas" | "proximas";

/** Lo que queda guardado al cambiar de sede y vuelve al regresar (Felipe, 2026-10-11): el conteo y lo que se escribió, no la
 *  pantalla de «recibido» ni el resumen abierto. El token viaja con él: es el mismo envío, y reintentarlo no lo duplica. */
type ConteoDelEnvio = {
  seleccionadas: string[];
  abiertos: Record<string, boolean>;
  reparto: Reparto;
  extras: ExtraEnvio[];
  decisiones: Record<string, Decision | undefined>;
  numeroGuia: string;
  nota: string;
  pestana: Pestana;
  token: string;
};

// Prenda · SKU · Pendiente · Llegó · Dif. · Estado
// El diseño de la tabla lo decide el ANCHO DEL PANEL (`@container` en la columna derecha), no el de la ventana: con el menú
// lateral abierto una ventana de 1440 px deja al panel en ~700 px, y ahí la tabla de 6 columnas aprieta el nombre (ADR-0128).
// Panel angosto: cada línea es una tarjeta con su − / +; ancho: la tabla de siempre.
const PLANTILLA_LINEA = "@[46rem]:grid-cols-[1fr_4rem_6.5rem_3rem_9rem] @[60rem]:grid-cols-[1fr_8.5rem_4rem_7rem_3rem_10rem]";

/** La marca de los campos «Llegó»: Enter salta al siguiente campo marcado (y, tras el último, al escáner). */
const MARCA_CONTEO = { "data-conteo": true };
const CANTIDAD_QUE_LLEGO = reglaDeEntero();

const CHIP_ESTADO: Record<EstadoLinea, TonoChip> = { sin_contar: "neutro", completa: "verde", faltan: "ambar", excede: "rojo" };
const ETIQUETA_ESTADO: Record<EstadoLinea, (faltan: number) => string> = {
  sin_contar: () => "Sin contar",
  completa: () => "Completa",
  faltan: (n) => `Faltan ${n}`,
  excede: () => "Excede",
};

const FRASES_NOTA = ["Caja abierta al llegar", "Faltan bultos", "Etiquetas dañadas", "Llegó mojado", "Guía sin sello"];

export function RecepcionEnvio({
  compras,
  lineas,
  variantes,
  proveedores,
  ubicaciones,
  ubicacionInicialId,
  compraInicialId,
  puedeReclamar,
  verMontos = false,
  comprasConNotaFaltante,
  veTraslados,
  resumen,
}: {
  compras: CompraResumen[];
  lineas: LineaCompra[];
  variantes: Variante[];
  proveedores: Proveedor[];
  ubicaciones: Ubicacion[];
  ubicacionInicialId: string;
  compraInicialId: string | null;
  /** ¿Ve el aviso de lo que el proveedor queda debiendo? Lleva montos y apunta a Notas de crédito: quien tiene ese módulo
   *  (ADR-0387, Felipe 2026-10-12: el módulo es la llave; antes, solo el líder). */
  puedeReclamar: boolean;
  /** Los montos de cada comprobante (ADR-0161 P2): quien ve el dinero de Compras, no solo el líder. Las DECISIONES sobre lo que
   *  faltó son de quien recibe (ADR-0387; antes, solo del líder): la base ya solo pedía poder operar la sede. */
  verMontos?: boolean;
  /** Comprobantes que ya tienen su nota por faltante (es una sola por comprobante): esos no se avisan. */
  comprasConNotaFaltante: string[];
  /** ¿Quien recibe ve el módulo Traslados? Si sí, el aviso de «lo de otra sede se recibe allá» lleva el enlace. */
  veTraslados: boolean;
  /** Los indicadores: se dibujan bajo «¿Qué llegó?» mientras no haya nada marcado. */
  resumen: ReactNode;
}) {
  const router = useRouter();
  const panel = useRef<HTMLDivElement>(null);
  const escaneoRef = useRef<HTMLInputElement>(null);
  const ahora = useMemo(() => new Date(), []);
  // Envíos guardados sin conexión que todavía no suben (ADR-0210): lo que ya contaron sale de «pendientes» mientras
  // espera, para que nadie vuelva a contar el mismo comprobante y al volver la red suban dos recepciones.
  const colaOffline = useColaRecibir();
  // Lo que ya subió sigue oculto hasta que llega la lista nueva del servidor (`router.refresh`): en ese rato la lista
  // vieja lo mostraría otra vez como pendiente. Estado ajustado en el render (patrón «previo + comparación» de React).
  const [colaPrevia, setColaPrevia] = useState(colaOffline.cola);
  const [subidasSinReleer, setSubidasSinReleer] = useState<OperacionEncolada[]>([]);
  if (colaOffline.cola !== colaPrevia) {
    setColaPrevia(colaOffline.cola);
    const subidas = subidasEntre(colaPrevia, colaOffline.cola);
    if (subidas.length > 0) setSubidasSinReleer((s) => [...s, ...subidas]);
  }
  const [lineasPrevias, setLineasPrevias] = useState(lineas);
  if (lineas !== lineasPrevias) {
    setLineasPrevias(lineas);
    setSubidasSinReleer([]);
  }
  const enCola = useMemo(
    () =>
      pendienteEnCola(
        [...porSubir(colaOffline.cola), ...subidasSinReleer].filter((op) => op.rpc === "recibir_envio").map((op) => op.params as PedidoEnvio),
      ),
    [colaOffline.cola, subidasSinReleer],
  );
  const comprasOrdenadas = useMemo(
    () => ordenarPorUrgencia(compras.filter((c) => !lineas.some((l) => l.compraId === c.id && enCola.lineas.has(l.id))), ahora),
    [compras, lineas, enCola, ahora],
  );

  // El conteo es de SU sede (Felipe, 2026-10-11): la página monta esta pantalla con la sede en la key, y lo que se contó en otra
  // sede quedó guardado en `TrabajoPorSede`. Si se vuelve a una sede con algo contado, se arranca desde ahí.
  const { inicial: guardado, reportar: reportarConteo, otras: guardadosEnOtras } = useTrabajoPorSede<ConteoDelEnvio>(ubicacionInicialId);
  const inicial = guardado
    ? guardado.seleccionadas.filter((id) => compras.some((c) => c.id === id))
    : compraInicialId && compras.some((c) => c.id === compraInicialId)
      ? [compraInicialId]
      : [];
  const [seleccionadas, setSeleccionadas] = useState<string[]>(inicial);
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>(() => guardado?.abiertos ?? Object.fromEntries(inicial.map((id) => [id, true])));
  // Las cantidades arrancan VACÍAS (D1): sin valor = sin contar.
  const [reparto, setReparto] = useState<Reparto>(guardado?.reparto ?? {});
  const [extras, setExtras] = useState<ExtraEnvio[]>(guardado?.extras ?? []);
  const [pestana, setPestana] = useState<Pestana>(guardado?.pestana ?? "prendas");
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<FiltroLista>("todas");
  const [numeroGuia, setNumeroGuia] = useState(guardado?.numeroGuia ?? "");
  const [nota, setNota] = useState(guardado?.nota ?? "");
  const [ubicacionId, setUbicacionId] = useState(ubicacionInicialId || ubicaciones[0]?.id || "");
  const [escaneo, setEscaneo] = useState("");
  const [ultimaLectura, setUltimaLectura] = useState<{
    bueno: boolean;
    texto: string;
    /** Solo en una lectura que sumó: el «Deshacer» resta esa unidad. */
    deshacer?: { lineaId: string; varianteId: string };
    /** Solo cuando la prenda viene en un comprobante que no está marcado: ofrece agregarlo y volver a leer. */
    agregar?: { compraId: string; codigo: string; documento: string };
  } | null>(null);
  // La fila que acaba de leer la pistola (se tiñe de verde y se apaga) y el comprobante que acaba de marcarse (destello rojo suave).
  // `n` sube en cada evento: es la `key` que hace repetir el destello aunque sea la misma fila.
  const [destello, setDestello] = useState<{ id: string; n: number } | null>(null);
  const [recienMarcada, setRecienMarcada] = useState<{ id: string; n: number } | null>(null);
  // Menú «Agregar comprobante» y las sugerencias del escáner (visibles solo con el campo enfocado).
  const [menuAgregar, setMenuAgregar] = useState(false);
  // En celular la lista de pendientes se pliega al marcar (queda «Cambiar») para dejarle la pantalla al conteo; en escritorio no aplica.
  const [listaPlegada, setListaPlegada] = useState(false);
  // Lo que se está yendo (chip de comprobante, fila fuera de comprobante): sale con una animación de 200 ms y recién ahí se quita.
  const [saliendoChip, setSaliendoChip] = useState<string | null>(null);
  const [saliendoExtra, setSaliendoExtra] = useState<number | null>(null);
  const [verSugerencias, setVerSugerencias] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const escrita = useCantidadEscrita(CANTIDAD_QUE_LLEGO);
  // El resumen previo a recibir: el pedido ya armado y validado, a la espera del «Confirmar».
  const [pedidoListo, setPedidoListo] = useState<{ pedido: PedidoEnvio; movimientos: MovimientoDelEnvio[] } | null>(null);
  // Costo atípico (20260930124000): los extras (fuera de comprobante) cuyo costo la base marcó y que hay que confirmar (quien ve los
  // costos al recibir, ADR-0387; antes, solo el líder); el
  // resumen previo sigue abierto mientras tanto. Se borra al volver, al armar otro pedido y al registrar.
  const [atipicos, setAtipicos] = useState<CostoAtipico[] | null>(null);
  // Un token por envío: reintentar (un doble toque, una red lenta) no duplica el stock. Se renueva al terminar.
  const [token, setToken] = useState(() => guardado?.token ?? crypto.randomUUID());
  const [loading, setLoading] = useState(false);
  const [ok, setOk] = useState<Resultado | null>(null);
  const [quitarPendiente, setQuitarPendiente] = useState<CompraResumen | null>(null);
  // Qué se hace con lo que faltó, por línea: ausente = todavía sin decidir (bloquea el confirmar).
  const [decisiones, setDecisiones] = useState<Record<string, Decision | undefined>>(guardado?.decisiones ?? {});

  // «¿Salir sin guardar?» (2026-09-28). El conteo de un envío (caja por caja, a veces de un cargamento grande) vive solo
  // en esta pantalla: tocar el menú o «atrás» a mitad lo perdía entero. Cuenta lo que la persona contó o escribió; qué
  // comprobantes marcó no (se vuelven a marcar en un toque). Con el envío ya recibido («Envío recibido») no hay nada que
  // perder, y «Recibir otro» deja la pantalla como al abrir: la guardia se retira sola. Se compara contra la recepción VACÍA:
  // una recuperada al volver a su sede también se protege. Y lo que quedó guardado en otra sede (2026-10-11) solo vive mientras
  // se siga en Recibir: salir también lo pierde, así que también pregunta.
  const contado = envioContado({ reparto, extras, decisiones, numeroGuia, nota });
  const avisoSalida = useSalidaSinGuardar(
    !ok && (contado || guardadosEnOtras.length > 0),
    mensajeDeSalida(contado ? "Hay un conteo a medias en este envío y todavía no se recibió. Si sales ahora, se pierde lo contado." : null, guardadosEnOtras)
  );
  // Lo contado, al día, para `TrabajoPorSede`: si la sede cambia, esto queda guardado en ESTA sede.
  const etiquetaSede = ubicaciones.find((u) => u.id === ubicacionInicialId)?.nombre ?? "esta sede";
  useEffect(() => {
    reportarConteo(
      !ok && contado
        ? {
            etiqueta: etiquetaSede,
            unidades: unidadesDelEnvio({ reparto, extras }),
            trabajo: { seleccionadas, abiertos, reparto, extras, decisiones, numeroGuia, nota, pestana, token },
            avisoAlGuardar: avisoConteoGuardado({ etiqueta: etiquetaSede, unidades: unidadesDelEnvio({ reparto, extras }) }),
            avisoAlVolver: avisoConteoRetomado({ etiqueta: etiquetaSede, unidades: 0 }),
          }
        : null,
    );
  }, [reportarConteo, ok, contado, etiquetaSede, seleccionadas, abiertos, reparto, extras, decisiones, numeroGuia, nota, pestana, token]);
  // La fila cuya decisión se está corrigiendo, y la fila cuyo campo tiene el foco (el editor no se abre mientras se teclea).
  const [editando, setEditando] = useState<string | null>(null);
  const [enfocada, setEnfocada] = useState<string | null>(null);

  const variantesPorProducto = useMemo(() => {
    const m = new Map<string, Variante[]>();
    for (const v of variantes) m.set(v.productoId, [...(m.get(v.productoId) ?? []), v]);
    return m;
  }, [variantes]);
  const variantePorId = useMemo(() => new Map(variantes.map((v) => [v.varianteId, v])), [variantes]);

  // Catálogo completo, agrupado por producto: cualquier prenda del catálogo puede llegar fuera de comprobante.
  const opcionesProducto = useMemo(
    () =>
      [...variantesPorProducto.entries()].map(([productoId, vs]) => ({
        valor: productoId,
        texto: vs[0].referencia,
        detalle: `${vs.length} ${vs.length === 1 ? "variante" : "variantes"}`,
      })),
    [variantesPorProducto],
  );

  const bloques = useMemo(() => bloquesDelEnvio(comprasOrdenadas, seleccionadas, lineas), [comprasOrdenadas, seleccionadas, lineas]);
  const lineasActivas = useMemo(() => bloques.flatMap((b) => b.lineas), [bloques]);
  const proveedoresEnvio = useMemo(() => proveedoresDelEnvio(bloques), [bloques]);
  const hayEnvio = seleccionadas.length > 0;

  const totales = totalesEnvio(bloques, reparto, extras);
  const unidadesRecibiendo = totales.contadas + totales.fueraDeComprobante;
  const ubicacionNombre = ubicaciones.find((u) => u.id === ubicacionId)?.nombre ?? "";
  // Quién recibe (ADR-0161/0162): `recibir_envio` firma con esa persona, elegida entre quienes están de turno en la
  // ubicación a la que ENTRA la mercadería (la que se elige arriba), no en la sede de la cabecera.
  const responsable = useResponsable(ubicacionId ? { ubicacionId, etiqueta: ubicacionNombre || "esta ubicación" } : undefined);
  // ADR-0542: en una sede donde operan dos empresas (Lima), quien recibe dice de quién es lo que entra. Sin respuesta de fábrica.
  const empresasDeLaSede = useEmpresasDeSede(ubicacionId);
  const preguntaDueno = hayQueElegirDueno(empresasDeLaSede);
  const [duenoId, setDuenoId] = useState("");
  const faltaDueno = faltaElegirDueno(empresasDeLaSede, duenoId);
  const proveedorPorDefecto = proveedoresEnvio[0]?.id ?? proveedores[0]?.id ?? "";

  // ---- la lista de la izquierda -------------------------------------------------------------------
  const k = clave(busqueda);
  const nAtrasadas = comprasOrdenadas.filter((c) => diasDeAtraso(c, ahora) > 0).length;
  const visibles = comprasOrdenadas.filter(
    (c) =>
      (!k || clave(`${c.documento} ${c.proveedorNombre} ${c.proveedorRuc ?? ""}`).includes(k)) &&
      (filtro === "todas" || (filtro === "atrasadas") === diasDeAtraso(c, ahora) > 0),
  );
  // Al filtrar o buscar, las filas que quedan se deslizan a su lugar en vez de saltar (ADR-0128).
  const refFila = useFlip(visibles.map((c) => c.id).join("|"));

  const cantidadLinea = (l: LineaCompra): number => llegoLinea(l, reparto) ?? 0;

  // Sugerencias del escáner mientras se teclea: las prendas del envío que coinciden (por SKU, nombre, talla o color).
  const kEsc = clave(escaneo);
  // Salen del catálogo, no de las líneas: una línea agrupada («Vestido Sofía surtido») trae todas las variantes de su producto.
  const traeLinea = (l: LineaCompra, v: Variante) => l.varianteId === v.varianteId || (l.varianteId === null && l.productoId === v.productoId);
  const sugerencias =
    kEsc.length >= 2 ? variantes.filter((v) => clave(`${v.sku} ${v.referencia} ${v.talla ?? ""} ${v.color ?? ""}`).includes(kEsc) && lineasActivas.some((l) => traeLinea(l, v))).slice(0, 5) : [];
  const documentoDe = (v: Variante) => bloques.find((b) => b.lineas.some((l) => traeLinea(l, v)))?.compra.documento ?? "";

  // «/» lleva al escáner (si ya hay envío) o al buscador de la lista: el teclado antes que el mouse.
  useEffect(() => {
    if (ok) return;
    const alTeclear = (e: KeyboardEvent) => {
      const el = document.activeElement;
      const enCampo = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement;
      if (e.key !== "/" || enCampo || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      (hayEnvio ? escaneoRef.current : document.getElementById("recibir-buscar"))?.focus();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [hayEnvio, ok]);
  // Si la ventana pasa a escritorio, la lista nunca queda plegada (allí siempre se ve).
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const alCambiar = () => mq.matches && setListaPlegada(false);
    mq.addEventListener("change", alCambiar);
    return () => mq.removeEventListener("change", alCambiar);
  }, []);
  // El menú de comprobantes se cierra al tocar fuera.
  useEffect(() => {
    if (!menuAgregar) return;
    const fuera = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenuAgregar(false);
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, [menuAgregar]);
  const tieneCantidades = (compraId: string) => lineas.some((l) => l.compraId === compraId && (reparto[l.id] || decisiones[l.id]));

  // La pistola, la misma pieza de Vender (`usePistola`): si el foco quedó en un botón, la primera tecla vuelve al escáner (lo
  // escaneado no se pierde ni el Enter activa el botón); lo leído es un código exacto —nunca la primera sugerencia—, no se
  // pega a lo que había escrito y se lee aunque la pistola no mande Enter.
  usePistola(escaneoRef, {
    activa: hayEnvio && !ok && !quitarPendiente,
    fuera: "atraer",
    alLeer: ({ codigo }) => {
      setEscaneo("");
      escanear(codigo);
    },
  });

  function irAlPanel() {
    // En celular la lista y el panel se apilan: al marcar, bajar al panel para que se vea que pasó algo.
    if (typeof window !== "undefined" && window.innerWidth < 1024) panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // Marcar / desmarcar un comprobante. Quitar uno con cantidades anotadas pregunta primero: un toque en falso
  // no debe perder la cuenta de decenas de líneas.
  function alternar(c: CompraResumen) {
    if (seleccionadas.includes(c.id)) {
      if (tieneCantidades(c.id)) return void setQuitarPendiente(c);
      return quitar(c.id);
    }
    setSeleccionadas((s) => [...s, c.id]);
    setAbiertos((a) => ({ ...a, [c.id]: true }));
    setRecienMarcada((r) => ({ id: c.id, n: (r?.n ?? 0) + 1 }));
    if (window.innerWidth < 1024) setListaPlegada(true);
    irAlPanel();
  }

  // «Marcar las N atrasadas»: lo que casi siempre se recibe junto, de un solo clic.
  function marcarAtrasadas() {
    const nuevas = comprasOrdenadas.filter((c) => diasDeAtraso(c, ahora) > 0 && !seleccionadas.includes(c.id));
    if (nuevas.length === 0) return;
    setSeleccionadas((s) => [...s, ...nuevas.map((c) => c.id)]);
    setAbiertos((a) => ({ ...a, ...Object.fromEntries(nuevas.map((c) => [c.id, true])) }));
    setRecienMarcada((r) => ({ id: nuevas[0].id, n: (r?.n ?? 0) + 1 }));
    if (window.innerWidth < 1024) setListaPlegada(true);
    irAlPanel();
  }

  // Los indicadores (`KpisRecibir`) viven en el servidor y no conocen este estado: «La más atrasada» les avisa por evento.
  const alAvisarMarcar = useEffectEvent((id: string) => {
    // De `comprasOrdenadas`, no de `compras`: un comprobante que espera en la cola sin conexión no se vuelve a marcar.
    const c = comprasOrdenadas.find((x) => x.id === id);
    if (c && !seleccionadas.includes(c.id)) alternar(c);
  });
  useEffect(() => {
    const alMarcar = (e: Event) => alAvisarMarcar((e as CustomEvent<string>).detail);
    window.addEventListener(EVENTO_MARCAR, alMarcar);
    return () => window.removeEventListener(EVENTO_MARCAR, alMarcar);
  }, []);

  function quitar(compraId: string) {
    const ids = lineas.filter((l) => l.compraId === compraId).map((l) => l.id);
    const resto = seleccionadas.filter((id) => id !== compraId);
    setSeleccionadas(resto);
    setReparto((r) => {
      const copia = { ...r };
      ids.forEach((id) => delete copia[id]);
      return copia;
    });
    setDecisiones((m) => {
      const copia = { ...m };
      ids.forEach((id) => delete copia[id]);
      return copia;
    });
    // Sin ningún comprobante no hay envío: lo fuera de comprobante tampoco tiene dónde vivir.
    if (resto.length === 0) {
      setExtras([]);
      setPestana("prendas");
    }
    setQuitarPendiente(null);
  }

  // Quitar un comprobante del envío: el chip se va con una salida corta. Si tiene cantidades, primero se pregunta (sin animación).
  function quitarConSalida(c: CompraResumen) {
    if (tieneCantidades(c.id)) return alternar(c);
    setSaliendoChip(c.id);
    const reducido = prefiereQuieto();
    setTimeout(() => {
      setSaliendoChip(null);
      alternar(c);
    }, reducido ? 0 : 200);
  }

  function agregarDesdeSelect(compraId: string) {
    const c = compras.find((x) => x.id === compraId);
    if (c && !seleccionadas.includes(c.id)) alternar(c);
  }

  // `valor` null = borrar lo anotado (vuelve a «sin contar»). Una línea que queda sin ninguna anotación se
  // quita del reparto, para que «sin contar» sea siempre la ausencia y no un objeto vacío.
  function fijar(lineaId: string, varianteId: string, valor: number | null) {
    setReparto((r) => {
      const propias = { ...(r[lineaId] ?? {}) };
      if (valor === null) delete propias[varianteId];
      else propias[varianteId] = Math.max(0, Math.floor(valor) || 0);
      const copia = { ...r };
      if (Object.keys(propias).length === 0) delete copia[lineaId];
      else copia[lineaId] = propias;
      return copia;
    });
  }

  // «Todo llegó» / «Nada llegó» / «Vaciar» sobre un comprobante. Las líneas agrupadas no se pueden adivinar
  // (hay que repartirlas mirando la caja), salvo «Nada llegó», que es lo mismo para todas.
  function marcarTodas(compraId: string, que: "todo" | "nada" | "vaciar") {
    // «Todo llegó» se llena fila por fila (50 ms entre una y otra): se ve DÓNDE se anotó. Con movimiento reducido, de golpe.
    if (que === "todo" && !prefiereQuieto()) {
      lineas
        .filter((x) => x.compraId === compraId && x.pendiente > 0 && x.varianteId)
        .forEach((l, i) => setTimeout(() => setReparto((r) => ({ ...r, [l.id]: { [l.varianteId!]: l.pendiente } })), i * 50));
      return;
    }
    setReparto((r) => {
      const copia = { ...r };
      for (const l of lineas.filter((x) => x.compraId === compraId && x.pendiente > 0)) {
        if (que === "vaciar") delete copia[l.id];
        else if (l.varianteId) copia[l.id] = { [l.varianteId]: que === "todo" ? l.pendiente : 0 };
        else if (que === "nada") copia[l.id] = {};
      }
      return copia;
    });
  }

  const nadaLlegoDe = (lineaId: string) => setReparto((r) => ({ ...r, [lineaId]: {} }));

  // ---- escaneo ------------------------------------------------------------------------------------
  // `marcados`: los comprobantes contra los que se lee. Casi siempre son los del envío; «Agregar y volver a leer» lo llama
  // con el comprobante recién agregado, que el estado todavía no refleja en este render.
  function escanear(texto: string, marcados: string[] = seleccionadas) {
    const codigo = texto.trim();
    if (!codigo) return;
    const bloquesDeLectura = marcados === seleccionadas ? bloques : bloquesDelEnvio(comprasOrdenadas, marcados, lineas);
    const r = resolverEscaneo(codigo, variantes, bloquesDeLectura, reparto);
    if (r.tipo === "sumado") {
      const linea = bloquesDeLectura.flatMap((b) => b.lineas).find((l) => l.id === r.lineaId);
      if (linea) setReparto((rep) => sumarUnidad(rep, linea, r.varianteId));
      setAbiertos((a) => ({ ...a, [r.compraId]: true }));
      setPestana("prendas");
      setDestello((d) => ({ id: r.lineaId, n: (d?.n ?? 0) + 1 }));
      setUltimaLectura({ bueno: true, texto: `${r.referencia} ${r.detalle} → ${r.proveedorNombre} · ${r.documento} (+1)`, deshacer: { lineaId: r.lineaId, varianteId: r.varianteId } });
      // La fila puede estar en un bloque que recién se abrió: se espera a que pinte para llevarla a la vista.
      setTimeout(() => document.getElementById(`recibir-linea-${r.lineaId}`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
    } else if (r.tipo === "completo") {
      setUltimaLectura({ bueno: false, texto: `${r.referencia} ${r.detalle}: ya está completo en todos los comprobantes del envío.` });
    } else if (r.tipo === "fuera") {
      // Ningún comprobante MARCADO la trae. Si otro comprobante pendiente sí, lo primero es ofrecerlo: quien recibe casi
      // siempre olvidó marcarlo, y anotar la prenda como «fuera de comprobante» la deja sin descontar de lo que se le debe.
      const otro = comprobantesQueTraen(r.varianteId, r.productoId, compras, lineas, marcados)[0];
      if (otro) {
        setUltimaLectura({ bueno: false, texto: `${r.referencia} ${r.detalle} viene en ${otro.documento} (${otro.proveedorNombre}), que no marcaste.`, agregar: { compraId: otro.id, codigo, documento: otro.documento } });
        setEscaneo("");
        return;
      }
      // Ningún comprobante la trae: pasa a «fuera de comprobante», con el proveedor del envío por defecto.
      setExtras((actual) => {
        const i = actual.findIndex((e) => e.varianteId === r.varianteId && !e.esRegalo);
        if (i >= 0) return actual.map((e, n) => (n === i ? { ...e, cantidad: e.cantidad + 1 } : e));
        return [...actual, { productoId: r.productoId, varianteId: r.varianteId, cantidad: 1, costoUnitario: "", proveedorId: proveedorPorDefecto, esRegalo: false }];
      });
      setPestana("fuera");
      setUltimaLectura({ bueno: false, texto: `${r.referencia} ${r.detalle} no viene en ningún comprobante marcado: quedó en «Fuera de comprobante». Revisa de qué proveedor es.` });
    } else {
      setUltimaLectura({ bueno: false, texto: `No encontré «${codigo}» en el catálogo.` });
    }
    setEscaneo("");
  }

  // «Deshacer» la última lectura: resta esa unidad (una lectura repetida por error es lo más común con la pistola).
  function deshacerLectura() {
    const u = ultimaLectura?.deshacer;
    const linea = u && lineasActivas.find((l) => l.id === u.lineaId);
    if (!u || !linea) return;
    setReparto((rep) => restarUnidad(rep, linea, u.varianteId));
    setUltimaLectura(null);
  }
  // Agrega el comprobante que traía la prenda y vuelve a leer el código, ya con el comprobante marcado.
  function agregarYReleer() {
    const a = ultimaLectura?.agregar;
    const c = a && compras.find((x) => x.id === a.compraId);
    if (!a || !c) return;
    alternar(c);
    escanear(a.codigo, [...seleccionadas, c.id]);
  }


  // ---- fuera de comprobante (ADR-0076) y con origen (ADR-0113) ------------------------------------
  const agregarExtra = () => setExtras((a) => [...a, { productoId: "", varianteId: "", cantidad: 1, costoUnitario: "", proveedorId: proveedorPorDefecto, esRegalo: false }]);
  const quitarExtra = (i: number) => {
    setSaliendoExtra(i);
    const reducido = prefiereQuieto();
    setTimeout(() => {
      setSaliendoExtra(null);
      setExtras((a) => a.filter((_, n) => n !== i));
    }, reducido ? 0 : 200);
  };
  const actualizarExtra = (i: number, cambio: Partial<ExtraEnvio>) => setExtras((a) => a.map((e, n) => (n === i ? { ...e, ...cambio } : e)));
  // Cambiar de producto olvida la variante elegida — la talla/color de la prenda anterior casi nunca aplica a la nueva.
  const elegirProductoExtra = (i: number, productoId: string) => actualizarExtra(i, { productoId, varianteId: "" });

  function cambiarUbicacion(id: string) {
    setUbicacionId(id);
  }

  // ---- lo que faltó (D2; desde ADR-0387, lo decide quien recibe) -----------------------------------
  function guardarDecision(lineaId: string, d: Decision) {
    setDecisiones((m) => ({ ...m, [lineaId]: d }));
    setEditando(null);
  }
  // «Decidir todas»: la misma decisión para todas las filas cortas de UN comprobante.
  function decidirTodas(compraId: string, d: Decision) {
    setDecisiones((m) => ({ ...m, ...Object.fromEntries(faltantes.filter((f) => f.compraId === compraId).map((f) => [f.lineaId, d])) }));
    setEditando(null);
  }
  // «Los espero todas»: la misma respuesta —lo que falta sigue pendiente— para todas las filas cortas que aún no tienen decisión.
  function esperarTodas() {
    setDecisiones((m) => ({ ...m, ...Object.fromEntries(porDecidir.map((f) => [f.lineaId, "espero" as Decision])) }));
  }
  const mostrarEditor = (lineaId: string) => editando === lineaId || (!decisiones[lineaId] && enfocada !== lineaId);
  // El foco «dentro de la línea»: pasar de una celda a otra de la misma línea no cuenta como salir.
  const alEnfocar = (lineaId: string) => () => setEnfocada(lineaId);
  const alDesenfocar = (lineaId: string) => (e: React.FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEnfocada((actual) => (actual === lineaId ? null : actual));
  };
  // Lo que llegó corto: solo las líneas CONTADAS con menos de lo pendiente. Quien recibe decide qué pasa con lo que faltó
  // (ADR-0387: el módulo es la llave; antes, solo un líder): `cerrar_linea_compra` solo pide poder operar la sede.
  const lineasCortas = lineasActivas.filter((l) => estadoLinea(llegoLinea(l, reparto), l.pendiente) === "faltan");
  const faltantes = lineasCortas.map((l) => ({ lineaId: l.id, compraId: l.compraId, faltan: faltanteDeLinea(llegoLinea(l, reparto), l.pendiente), costoUnitario: l.costoUnitario }));
  const cierres = cierresElegidos(faltantes, decisiones);
  const porDecidir = sinDecidir(faltantes, decisiones);

  // Qué le va a quedar debiendo el proveedor: lo cerrado en esta guía más lo que ya estaba cerrado, por
  // comprobante. No se registra nada acá — es un aviso que apunta a `/compras/notas-credito` (quien tiene Notas de crédito,
  // porque lleva monto y va a una pantalla de dinero que a quien no la tiene le daría un error de permiso).
  const reclamos = puedeReclamar
    ? notasPorReclamar(
        bloques.map(({ compra }) => ({
          compra,
          cierresAhora: cierres.filter((c) => c.compraId === compra.id).map((c) => ({ faltan: c.faltan, costoUnitario: c.costoUnitario })),
          cerradoAntes: lineas.filter((l) => l.compraId === compra.id && l.cerrado > 0).map((l) => ({ faltan: l.cerrado, costoUnitario: l.costoUnitario })),
          yaTieneNotaFaltante: comprasConNotaFaltante.includes(compra.id),
        })),
      )
    : [];

  const sinComprobanteContado = totales.contadas === 0 && totales.fueraDeComprobante > 0;
  const puedeConfirmar = (unidadesRecibiendo > 0 || cierres.length > 0) && totales.excedidas === 0 && porDecidir.length === 0 && !sinComprobanteContado;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    // Lo escrito en una cantidad no valió: antes de recibir lo que quedó, se lee por qué (`useCantidadEscrita`).
    if (escrita.frenar()) return;
    if (seleccionadas.length === 0) return void avisar.error("Marca al menos un comprobante.", { enfocar: "recibir-buscar" });
    if (porDecidir.length > 0) {
      const primera = lineas.find((l) => l.id === porDecidir[0].lineaId);
      return void avisar.error(
        `Falta decidir qué pasó con lo que faltó en ${porDecidir.length === 1 ? "1 fila" : `${porDecidir.length} filas`}: elige si lo esperas o por qué no llegó y da «Guardar».`,
        { enfocar: primera ? `recibir-linea-${primera.id}` : undefined },
      );
    }
    if (unidadesRecibiendo === 0 && cierres.length === 0)
      return void avisar.error(
        "Cuenta lo que llegó: al menos una línea con cantidad. Si llegó sin factura, recíbela desde «Llegó mercadería».",
        { enfocar: panel.current },
      );
    if (sinComprobanteContado)
      return void avisar.error("Lo que llegó fuera de comprobante necesita al menos una línea de comprobante contada en este envío.", { enfocar: panel.current });
    const excedida = lineasActivas.find((l) => cantidadLinea(l) > l.pendiente);
    if (excedida) return void avisar.error(`${excedida.referencia}: se intenta recibir ${cantidadLinea(excedida)} pero solo faltan ${excedida.pendiente}.`, { enfocar: `recibir-linea-${excedida.id}` });
    if (!ubicacionId) return void avisar.error("Elige a qué ubicación entra la mercadería.", { enfocar: "recibir-ubicacion" });
    if (faltaDueno) return void avisar.error("Elige de quién es la mercadería: CAYLA o CLAURE.", { enfocar: "recibir-dueno" });
    // Un costo que no se entiende no viaja adivinado (ADR-0419): se dice y se lleva al campo.
    const extraIlegible = extras.findIndex((x) => !x.esRegalo && montoIlegible(x.costoUnitario));
    if (extraIlegible >= 0) {
      setPestana("fuera");
      avisar.error(MONTO_ILEGIBLE);
      return void window.setTimeout(() => document.querySelector<HTMLInputElement>(`[data-campo="envio-extra-costo-${extraIlegible}"]`)?.focus(), 60);
    }

    const pedido = armarPedidoEnvio({
      ubicacionId,
      bloques,
      reparto,
      extras,
      cierres: cierres.map((c) => ({ lineaId: c.lineaId, faltan: c.faltan, motivo: c.motivo })),
      numeroGuia,
      nota,
      token,
    });

    // Antes de escribir nada, un último vistazo: lo que entra queda como movimientos que no se editan (`ResumenPrevioEnvio`).
    const movimientos = movimientosDelEnvio({
      bloques,
      reparto,
      extras,
      dePrenda: (id) => {
        const v = variantePorId.get(id);
        return v ? { referencia: v.referencia, detalle: [v.talla, v.color].filter(Boolean).join(" / ") || v.sku } : null;
      },
    });
    setAtipicos(null);
    setPedidoListo({ pedido, movimientos });
  }

  // Corregir: se cierra el resumen, se abre «fuera de comprobante» y el foco va al costo del primer extra que la base marcó.
  function corregirCostos() {
    const primera = atipicos?.find((a) => a.linea !== null)?.linea ?? 1;
    const completos = extras.filter(extraCompleto);
    const i = Math.max(0, extras.indexOf(completos[primera - 1]));
    setAtipicos(null);
    setPedidoListo(null);
    setPestana("fuera");
    window.setTimeout(() => document.querySelector<HTMLInputElement>(`[data-campo="envio-extra-costo-${i}"]`)?.focus(), 60);
  }

  // «Confirmar y recibir» del resumen: UNA llamada, UNA transacción, con el mismo token (reintentar no duplica).
  // `confirmadas`: los extras (posición en `p_extras`, desde 1) que se confirmaron por costo atípico; `null` en el primer intento.
  async function registrar(confirmadas: number[] | null = null) {
    if (!pedidoListo || loading) return;
    const { movimientos } = pedidoListo;
    // El primer intento no manda la marca (así la pantalla nueva funciona igual contra una base que todavía no la conoce).
    const pedido = confirmadas ? confirmarExtras(pedidoListo.pedido, confirmadas) : pedidoListo.pedido;
    if (!responsable.listo) return void (responsable.motivo && avisar.error(responsable.motivo));
    setLoading(true);
    const cerrarProceso = avisar.proceso(unidadesRecibiendo > 0 ? "Recibiendo el envío…" : "Cerrando faltantes…");
    const supabase = createClient();
    // UNA sola llamada, UNA transacción: todos los proveedores, lo fuera de comprobante y los cierres se registran
    // juntos o no se registra nada. Con el mismo token, reintentar no duplica.
    const firma = responsable.firma();
    const { data, error, status } = await firmar(conDueno(supabase.rpc("recibir_envio", pedido), preguntaDueno ? duenoId : null), firma);
    cerrarProceso();
    setLoading(false);
    // Sin red (ADR-0210): el conteo no se pierde. El pedido entero —mismo token, hora de ahora— queda en este
    // navegador y sube solo; mientras tanto sus comprobantes salen de «pendientes».
    if (error && debeEncolarse(error, status)) {
      const documentos = bloques.map((b) => b.compra.documento).join(", ");
      const que = unidadesRecibiendo > 0 ? `${unidadesRecibiendo} ${unidadesRecibiendo === 1 ? "unidad" : "unidades"}` : `${cierres.length} ${cierres.length === 1 ? "faltante cerrado" : "faltantes cerrados"}`;
      const op = nuevaOperacion({
        token,
        rpc: "recibir_envio",
        params: pedido,
        firma,
        dueno: preguntaDueno ? duenoId : null,
        resumen: [`Envío de ${que}`, documentos, ubicacionNombre].filter(Boolean).join(" · "),
      });
      setPedidoListo(null);
      if (!colaOffline.encolar(op)) {
        avisar.error("Se cortó el internet y este navegador no pudo guardar el envío.", { detalle: "Tu conteo sigue aquí: vuelve a confirmar cuando regrese la conexión." });
        return;
      }
      avisar.aviso("Envío guardado sin conexión", { detalle: "Sube solo cuando vuelva el internet." });
      setOk({
        unidades: unidadesRecibiendo,
        proveedores: proveedoresEnvio.length,
        lotes: [],
        extras: pedido.p_extras.length,
        cierres: cierres.length,
        porReclamar: 0,
        yaRegistrado: false,
        sinConexion: true,
        movimientos,
      });
      return;
    }
    responsable.despues(error);
    if (error) {
      // Costo atípico: el resumen SIGUE abierto con el aviso y sus dos salidas; no se registró nada.
      const marcadas = leerCostosAtipicos(error);
      if (marcadas) {
        setAtipicos(marcadas);
        return;
      }
      setPedidoListo(null);
      // A quien no ve los costos al recibir la base le dice, sin cifras, que no puede confirmarlo: su salida es quitar ese costo
      // (es opcional) o pedírselo a quien los vea (ADR-0387; antes, solo un líder confirmaba).
      if (error.message === "costo_atipico_sin_lider") {
        setPestana("fuera");
        avisar.error("El costo de una prenda fuera de comprobante está fuera de lo normal y tu rol no ve los costos para confirmarlo.", {
          detalle: "Borra ese costo (es opcional) y recibe la prenda sin costo, o pídele a quien los vea que lo confirme. No se registró nada.",
        });
        return;
      }
      avisar.error(traducirError(error, "registrar el envío"), { detalle: "No se registró nada: tu conteo sigue aquí para corregirlo." });
      return;
    }
    setAtipicos(null);

    const r = (data ?? {}) as { ya_registrado?: boolean; lotes?: { lote_id: string }[]; extras?: number; cierres?: number };
    const resultado: Resultado = {
      unidades: unidadesRecibiendo,
      proveedores: r.lotes?.length ?? proveedoresEnvio.length,
      lotes: (r.lotes ?? []).map((l) => l.lote_id),
      extras: r.extras ?? 0,
      cierres: r.cierres ?? 0,
      // Lo que el proveedor queda debiendo en documentos: se reclama en el módulo, no acá (0 = nada, o no tiene Notas de crédito).
      porReclamar: reclamos.reduce((a, x) => a + x.monto, 0),
      yaRegistrado: r.ya_registrado === true,
      movimientos,
    };
    avisar.exito(
      resultado.yaRegistrado ? "Este envío ya estaba registrado" : unidadesRecibiendo > 0 ? `${unidadesRecibiendo} unidades recibidas en ${ubicacionNombre || "la ubicación"}` : `${resultado.cierres} faltantes cerrados`,
      { detalle: resultado.yaRegistrado ? "No se sumó nada de nuevo." : undefined },
    );
    setPedidoListo(null);
    setOk(resultado);
    // El refresco va DESPUÉS de retirar la guardia de «¿Salir sin guardar?» (`retirarYa`): juntos, Next podía volver a montar
    // la página o recargarla entera y se perdía «Envío recibido» (2026-10-08).
    void avisoSalida.retirarYa().then(() => router.refresh());
  }

  function nuevoEnvio() {
    setOk(null);
    setSeleccionadas([]);
    setAbiertos({});
    setReparto({});
    setExtras([]);
    setDecisiones({});
    setNumeroGuia("");
    setNota("");
    setEscaneo("");
    setUltimaLectura(null);
    setPestana("prendas");
    setToken(crypto.randomUUID());
  }

  if (ok) return <EnvioRecibido resultado={ok} ubicacionNombre={ubicacionNombre} onOtroEnvio={nuevoEnvio} />;

  // ---- una línea de un comprobante: fila de tabla en escritorio, tarjeta con − y + en celular ---------
  function renderLinea(l: LineaCompra) {
    const llego = llegoLinea(l, reparto);
    const recibiendoLinea = llego ?? 0;
    const estado = estadoLinea(llego, l.pendiente);
    const completa = estado === "completa";
    const excede = estado === "excede";
    const dif = llego === null ? null : llego - l.pendiente;
    const nombre = `${l.referencia}${l.varianteId && (l.talla || l.color) ? ` · ${[l.talla, l.color].filter(Boolean).join(" / ")}` : ""}`;
    const decision = estado === "faltan" && !mostrarEditor(l.id) ? decisiones[l.id] : undefined;

    if (l.varianteId) {
      return (
        <div key={l.id} id={`recibir-linea-${l.id}`} onFocus={alEnfocar(l.id)} onBlur={alDesenfocar(l.id)} className={`group relative px-5 py-3 before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:origin-center before:scale-y-0 before:rounded-sm before:bg-rojo before:transition-transform before:duration-(--t-cambio) before:ease-cayla focus-within:before:scale-y-100 sm:py-2.5 ${completa ? "bg-verde/[0.045]" : estado === "faltan" ? "bg-ambar/[0.05]" : ""}`}>
          {/* la pistola acaba de leer esta fila: se tiñe de verde y se apaga sola */}
          {destello?.id === l.id && <span key={destello.n} aria-hidden className="anim-destello-lectura pointer-events-none absolute inset-0" />}
          {/* UNA sola pieza, dos formas según el ancho del panel (igual que el spike): en tarjeta —nombre arriba, paso − / + y estado
              abajo— y en tabla —prenda · [SKU] · pendiente · llegó · dif. · estado—. El − / + se ve siempre en tarjeta; en tabla aparece
              al pasar el mouse o enfocar. Enter salta a la siguiente prenda. */}
          <div className={`grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2.5 @[46rem]:gap-x-3 ${PLANTILLA_LINEA}`}>
            <span className="col-span-2 flex min-w-0 items-center gap-3 @[46rem]:col-span-1">
              <Miniatura variante={variantePorId.get(l.varianteId)} />
              <span className="min-w-0 text-sm text-tinta">
                <span className="block truncate font-medium @[46rem]:font-normal">{l.referencia}</span>
                <span className="block truncate text-sm text-tinta/55">
                  {[l.talla, l.color].filter(Boolean).join(" · ") || l.descripcion}
                  <span className="@[46rem]:hidden"> · pendiente {l.pendiente}</span>
                </span>
                {/* ADR-0139: una línea repartida entre tiendas dice cuánto le toca a ESTA (y, al líder, dónde más falta). */}
                {textoDeLaParte(l) && <span className="block text-sm leading-snug text-ambar-profundo">{textoDeLaParte(l)}</span>}
              </span>
            </span>
            <span className="hidden truncate text-sm tabular-nums text-tinta/65 @[60rem]:block">{l.sku ?? "—"}</span>
            <span className="hidden text-center text-sm tabular-nums text-tinta/65 @[46rem]:block">{l.pendiente}</span>
            <span className="text-left @[46rem]:text-center">
              <PasoCantidad
                key={destello?.id === l.id ? destello.n : 0}
                className={destello?.id === l.id ? "anim-pop" : ""}
                // El borde y el número dicen lo que llegó: se pasó, está completo, falta.
                tono={excede || escrita.invalida(`${l.id}:${l.varianteId}`) ? "error" : completa ? "exito" : estado === "faltan" ? "atencion" : undefined}
                sinTab
                // En tabla (panel ancho) el − / + se esconde hasta pasar el mouse por la fila o enfocarla; en tarjeta se ve siempre.
                claseBotones="overflow-hidden transition-[width,background-color,color,transform] duration-(--t-cambio) ease-cayla @[46rem]:w-0 @[46rem]:group-focus-within:w-6 @[46rem]:group-hover:w-6"
                menos={{
                  onClick: () => {
                    escrita.olvidar();
                    fijar(l.id, l.varianteId!, Math.max(0, (llego ?? 0) - 1));
                  },
                  etiqueta: "Una unidad menos",
                }}
                mas={{
                  onClick: () => {
                    escrita.olvidar();
                    fijar(l.id, l.varianteId!, (llego ?? 0) + 1);
                  },
                  etiqueta: "Una unidad más",
                }}
                campo={{
                  ...MARCA_CONTEO,
                  "aria-label": `Llegó de ${l.referencia} ${[l.talla, l.color].filter(Boolean).join(" ")}`,
                  placeholder: "—",
                  ...escrita.campo(`${l.id}:${l.varianteId}`, String(reparto[l.id]?.[l.varianteId] ?? ""), (v) => fijar(l.id, l.varianteId!, v === "" ? null : Number(v))),
                  onKeyDown: (e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    const todos = [...document.querySelectorAll<HTMLInputElement>("input[data-conteo]")].filter((i) => i.offsetParent);
                    const siguiente = todos[todos.indexOf(e.currentTarget) + 1];
                    if (siguiente) siguiente.focus();
                    else escaneoRef.current?.focus();
                  },
                }}
              />
            </span>
            <span className={`hidden text-center text-sm tabular-nums @[46rem]:block ${dif === null || dif === 0 ? "text-tinta/45" : dif < 0 ? "font-semibold text-ambar-profundo" : "font-semibold text-rojo"}`}>
              {dif === null ? "—" : dif === 0 ? "0" : dif < 0 ? `−${-dif}` : `+${dif}`}
            </span>
            <span className="justify-self-end text-right @[46rem]:justify-self-start @[46rem]:text-left">
              <EstadoDeLinea key={estado} estado={estado} faltan={l.pendiente - recibiendoLinea} decision={decision} onEditar={() => setEditando(l.id)} />
            </span>
          </div>
          {estado === "faltan" && (
            <div className={`grid transition-[grid-template-rows] duration-(--t-cambio) ease-cayla ${mostrarEditor(l.id) ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} inert={!mostrarEditor(l.id)}>
              <div className="min-h-0 overflow-hidden">
                <EditorDecision
              key={`${l.id}-${editando === l.id ? "edita" : "nueva"}`}
              nombre={nombre}
              faltan={l.pendiente - recibiendoLinea}
              inicial={decisiones[l.id]}
              onGuardar={(d) => guardarDecision(l.id, d)}
              onCancelar={decisiones[l.id] ? () => setEditando(null) : undefined}
                />
              </div>
            </div>
          )}
        </div>
      );
    }

    // Línea agrupada: el comprobante dice «Blusa Lino x 24» sin talla ni color, y se reparte acá mirando lo que llegó.
    const opciones = variantesPorProducto.get(l.productoId) ?? [];
    return (
      <div key={l.id} id={`recibir-linea-${l.id}`} onFocus={alEnfocar(l.id)} onBlur={alDesenfocar(l.id)} className={`relative space-y-3 px-5 py-3 ${completa ? "bg-verde/[0.045]" : ""}`}>
        {destello?.id === l.id && <span key={destello.n} aria-hidden className="anim-destello-lectura pointer-events-none absolute inset-0" />}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className="min-w-0 text-sm text-tinta">
            {l.referencia} <span className="text-sm text-tinta/55">· {textoDeLaParte(l) ? `a esta tienda le tocan ${l.pendiente}` : `el comprobante dice ${l.pendiente}`} sin talla ni color — anota lo que llegó de cada una</span>
            {l.descripcion && <span className="block text-sm text-tinta/55">{l.descripcion}</span>}
          </span>
          <span className="flex flex-col items-end gap-1">
            <Chip tono={CHIP_ESTADO[estado]}>{estado === "sin_contar" ? "Sin contar" : `${recibiendoLinea} de ${l.pendiente}`}</Chip>
            {estado === "sin_contar" && (
              <button type="button" onClick={() => nadaLlegoDe(l.id)} className="label-cayla text-xs text-tinta/65 hover:text-rojo">
                Nada llegó
              </button>
            )}
            {decision && <ResumenDecision decision={decision} onEditar={() => setEditando(l.id)} />}
          </span>
        </div>
        {opciones.length === 0 ? (
          <Aviso tono="error" chico>
            Este producto no tiene variantes activas en el catálogo — no se puede recibir hasta crearlas.
          </Aviso>
        ) : (
          <CurvaVariantes lineaId={l.id} escrita={escrita} referencia={l.referencia} variantes={opciones} valores={reparto[l.id] ?? {}} excede={excede} onFijar={(varianteId, n) => fijar(l.id, varianteId, n)} />
        )}
        {estado === "faltan" && (
          <div className={`grid transition-[grid-template-rows] duration-(--t-cambio) ease-cayla ${mostrarEditor(l.id) ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} inert={!mostrarEditor(l.id)}>
            <div className="min-h-0 overflow-hidden">
              <EditorDecision
            key={`${l.id}-${editando === l.id ? "edita" : "nueva"}`}
            nombre={nombre}
            faltan={l.pendiente - recibiendoLinea}
            inicial={decisiones[l.id]}
            onGuardar={(d) => guardarDecision(l.id, d)}
            onCancelar={decisiones[l.id] ? () => setEditando(null) : undefined}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  const pctContado = totales.esperadas > 0 ? Math.min(100, Math.round((totales.contadas / totales.esperadas) * 100)) : 0;
  const estadoDelEnvio = totales.lineasContadas === 0 ? "Por contar" : totales.sinContar === 0 && totales.excedidas === 0 ? "Listo para recibir" : "En proceso";
  const nSeleccionadasTexto = `${bloques.length} ${bloques.length === 1 ? "comprobante" : "comprobantes"}`;
  const tituloEnvio = proveedoresEnvio.length === 1 ? `Envío de ${proveedoresEnvio[0].nombre}` : `Envío de ${proveedoresEnvio.length} proveedores`;
  const comprasSinMarcar = comprasOrdenadas.filter((c) => !seleccionadas.includes(c.id));

  return (
    <>
      <ColaOfflineAviso cola={colaOffline.cola} onDescartar={colaOffline.descartar} uno="recepción" varias="recepciones" className="mb-6" />
      <form onSubmit={onSubmit} onKeyDown={enterNoGuarda} className={`grid gap-6 lg:grid-cols-[minmax(19rem,23rem)_1fr] lg:items-start ${hayEnvio ? "pb-32 sm:pb-28" : ""}`}>
        {/* ================= izquierda: lo que falta llegar ================= */}
        <aside className="card-cayla anim-entra overflow-hidden lg:sticky lg:top-24" style={{ "--i": 3 } as CSSProperties}>
          <TituloSeccion
            className="px-4 pt-4"
            accion={
              hayEnvio ? (
                <button type="button" onClick={() => setListaPlegada((v) => !v)} aria-expanded={!listaPlegada} className="label-cayla text-xs text-tinta/65 hover:text-rojo lg:hidden">
                  {listaPlegada ? "Cambiar" : "Ocultar"}
                </button>
              ) : undefined
            }
          >
            Pendientes de llegar
          </TituloSeccion>
          {/* el cuerpo de la lista: en celular, con un envío armado, se pliega por altura (grid 0fr → 1fr) */}
          <div className={`grid transition-[grid-template-rows] duration-(--t-hoja) ease-cayla lg:grid-rows-[1fr] ${hayEnvio && listaPlegada ? "grid-rows-[0fr]" : "grid-rows-[1fr]"}`} inert={hayEnvio && listaPlegada}>
          <div className="min-h-0 overflow-hidden">
          <div className="px-4 pb-3">
            {/* El «/» lo escucha la pantalla (lleva aquí o, con un envío armado, al escáner): el buscador solo muestra la tecla. */}
            <Buscador
              id="recibir-buscar"
              valor={busqueda}
              onCambio={setBusqueda}
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              atajo="visible"
              placeholder="Documento o proveedor"
              etiqueta="Buscar entre los comprobantes pendientes"
              className="mt-3"
            />
          </div>
          {/* Dejan menos comprobantes en la misma lista: la píldora de filtro del sistema (ADR-0358), no la pestaña subrayada.
              Lo atrasado conserva su cuenta en ámbar mientras no está elegido: pide algo. */}
          <div role="group" aria-label="Filtrar pendientes" className="flex flex-wrap items-center gap-1.5 border-b border-tinta/10 px-3 pb-2.5 pt-1">
            {(
              [
                { clave: "todas", etiqueta: "Todas", n: comprasOrdenadas.length, pide: false },
                { clave: "atrasadas", etiqueta: "Atrasadas", n: nAtrasadas, pide: nAtrasadas > 0 },
                { clave: "proximas", etiqueta: "Próximas", n: comprasOrdenadas.length - nAtrasadas, pide: false },
              ] as const
            ).map((f) => (
              <button key={f.clave} type="button" aria-pressed={filtro === f.clave} onClick={() => setFiltro(f.clave as FiltroLista)} className="pildora-cayla">
                {f.etiqueta}{" "}
                <span className={`pildora-cayla__n ${f.pide && filtro !== f.clave ? "text-ambar-profundo" : ""}`}>
                  <CifraQueCuenta valor={f.n} />
                </span>
              </button>
            ))}
          </div>
          <p className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-4 py-2 text-sm text-tinta/55">
            <span>Por urgencia: lo atrasado primero</span>
            {hayEnvio ? (
              <span>
                <b className="font-semibold text-tinta">{seleccionadas.length}</b> en el envío
              </span>
            ) : (
              nAtrasadas > 0 && (
                <button type="button" onClick={marcarAtrasadas} className="btn-cayla btn-sutil btn-chico whitespace-nowrap">
                  Marcar las {nAtrasadas} atrasadas
                </button>
              )
            )}
          </p>
          {visibles.length === 0 && <p className="border-t border-tinta/10 px-4 py-5 text-sm text-tinta/65">{k ? `Nada coincide con «${busqueda.trim()}».` : "Nada en esta lista."}</p>}
          {visibles.map((c) => {
            const marcada = seleccionadas.includes(c.id);
            const llegada = chipLlegada(c, ahora);
            // ADR-0139: si el comprobante trae más para otras tiendas, el monto es el de la PARTE de esta (no el total entero).
            const esParte = c.facturadoTotal != null && c.facturadoTotal > c.facturadoCantidad;
            const enMedio = c.recibidoCantidad > 0 || esParte;
            return (
              <button
                key={c.id}
                ref={refFila(c.id)}
                type="button"
                role="checkbox"
                aria-checked={marcada}
                onClick={() => alternar(c)}
                className={`relative flex w-full items-center gap-3 border-t border-t-tinta/10 px-4 py-3 text-left transition-colors before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:origin-center before:scale-y-0 before:bg-rojo before:transition-transform before:duration-(--t-resp) before:ease-cayla ${marcada ? "bg-rojo/[0.05] before:scale-y-100" : "hover:bg-tinta/[0.04]"}`}
              >
                {recienMarcada?.id === c.id && <span key={recienMarcada.n} aria-hidden className="anim-destello-fila pointer-events-none absolute inset-0" />}
                <span aria-hidden className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-sm border-[1.5px] ${marcada ? "border-tinta bg-tinta text-crema" : "border-tinta/45 bg-papel"}`}>
                  {marcada && <Check /* unificar-fijo: la marca sobre un punto lleno lleva trazo 3, como la casilla (ronda 15) */ className="check-trazo h-3 w-3" strokeWidth={3} style={{ "--d": "0ms" } as CSSProperties} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-detalle font-semibold text-tinta">
                    <Resaltado texto={c.proveedorNombre} busqueda={busqueda} />
                  </span>
                  <span className="block text-sm tabular-nums text-tinta/75">
                    <Resaltado texto={c.documento} busqueda={busqueda} />
                  </span>
                  <span className="block text-sm text-tinta/65">
                    {textoEsperada(c, ahora)} · {c.recibidoCantidad} de {c.facturadoCantidad} u.{c.facturadoTotal != null && c.facturadoTotal > c.facturadoCantidad ? " · tu parte" : ""}
                  </span>
                  <BarraAvance pct={c.facturadoCantidad ? (c.recibidoCantidad / c.facturadoCantidad) * 100 : 0} alto="fina" decorativa className="mt-1.5" />
                </span>
                <span className="shrink-0 text-right">
                  <Chip tono={llegada.tono}>{llegada.texto}</Chip>
                  {verMontos && (
                    <span className="mt-1 block text-sm tabular-nums text-tinta">
                      {enMedio ? soles(valorPorLlegar(c)) : soles(c.total)}
                      {enMedio && <small className="block text-sm text-tinta/55">por llegar</small>}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          <p className="border-t border-tinta/10 px-4 py-3 text-sm text-tinta/55">
            Un envío puede traer comprobantes de varios proveedores: marca los que vienen en él. Si quitas uno con cantidades ya anotadas, te pregunta antes de descartarlas.
          </p>
          </div>
          </div>
        </aside>

        {/* ================= derecha: el envío ================= */}
        <div ref={panel} className="@container min-w-0 space-y-4 scroll-mt-8">
          {!hayEnvio ? (
            <>
              <div className="card-cayla flex min-h-[10rem] flex-col items-center justify-center gap-2 p-8 text-center">
                {/* el camión rueda sobre un camino punteado y da la vuelta en cada extremo: adorno, se detiene con movimiento reducido */}
                <div aria-hidden className="relative mb-2 h-12 w-full max-w-[22rem] overflow-hidden">
                  <Truck /* unificar-fijo: un ícono grande (24 px o más) es un dibujo: trazo 1,5, como el de un vacío (ronda 15) */ strokeWidth={1.5} className="recibir-camion absolute bottom-[-4px] left-1/2 -ml-[15px] h-[30px] w-[30px] text-tinta/65" />
                  <span className="recibir-camino absolute inset-x-0 bottom-0 block h-[2px]" />
                </div>
                <p className="font-display text-xl text-tinta">¿Qué llegó?</p>
                <p className="max-w-md text-sm text-tinta/65">
                  Marca a la izquierda los comprobantes que vienen en el envío. Si trae mercadería de varios proveedores, márcalos todos.
                </p>
                {nAtrasadas > 0 && (
                  <button type="button" onClick={marcarAtrasadas} className="btn-cayla btn-secundario mt-1">
                    Marcar lo atrasado ({nAtrasadas})
                  </button>
                )}
              </div>
              {resumen}
            </>
          ) : (
            <>
              {/* el envío: quién, con qué guía, a dónde entra y cuánto llevas */}
              <section className="card-cayla anim-entra grid overflow-hidden @xl:grid-cols-2 @[44rem]:grid-cols-[1.25fr_1fr_1fr]" style={{ "--i": 0 } as CSSProperties}>
                <div className="flex items-center gap-4 p-5">
                  <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-sand vd-lente text-tinta/65">
                    <Truck className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-xl leading-tight text-tinta">{tituloEnvio}</p>
                    <p className="mt-2 flex flex-wrap items-center text-sm text-tinta/65">
                      {proveedoresEnvio.map((p) => (
                        <Ini key={p.id} nombre={p.nombre} chico apilada />
                      ))}
                      <span className="ml-2">
                        {nSeleccionadasTexto} · {totales.esperadas.toLocaleString("es-PE")} u. por llegar
                      </span>
                    </p>
                  </div>
                </div>
                <div className="space-y-3 border-t border-tinta/10 p-5 @xl:border-l @xl:border-t-0">
                  <CampoTexto
                    etiqueta="Guía del envío"
                    mono
                    value={numeroGuia}
                    onChange={(e) => setNumeroGuia(e.target.value.toUpperCase())}
                    placeholder="T001-000123"
                    autoComplete="off"
                    valido={guiaConFormato(numeroGuia)}
                    tono={guiaConFormato(numeroGuia) ? "ok" : "neutro"}
                    pie={numeroGuia.trim() && !guiaConFormato(numeroGuia) ? "Formato de guía: T001-000123" : guiaConFormato(numeroGuia) ? "Guía con formato válido." : "Una sola guía por envío. Puedes anotarla después."}
                  />
                  {ubicaciones.length > 1 ? (
                    <CampoSelect
                      etiqueta="Entra al almacén de"
                      valor={ubicacionId}
                      onValor={(v) => cambiarUbicacion(v)}
                      opciones={ubicaciones.map((u) => ({ valor: u.id, texto: u.nombre }))}
                    />
                  ) : (
                    <CampoTexto etiqueta="Entra al almacén de" value={ubicacionNombre} readOnly />
                  )}
                  {preguntaDueno && empresasDeLaSede && (
                    <div id="recibir-dueno" className="space-y-1.5">
                      <p className="campo-etiqueta">¿De quién es la mercadería?</p>
                      <ElegirDueno empresas={empresasDeLaSede} duenoId={duenoId} onElegir={setDuenoId} deshabilitado={loading} guia="recibir.envio-dueno" />
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-4 border-t border-tinta/10 p-5 @xl:col-span-2 @[44rem]:col-span-1 @[44rem]:border-l @[44rem]:border-t-0">
                  {/* Cuánto llevas contado del envío (el anillo del sistema, ronda 13): en tinta mientras falta, verde al 100 %. */}
                  <Anillo pct={pctContado} tamano="mediano" etiqueta={`${pctContado} % contado`}>
                    <span className="font-display text-lg font-normal">{pctContado}%</span>
                  </Anillo>
                  <div>
                    <p className="label-cayla text-xs text-tinta/55">Estado de recepción</p>
                    <p key={estadoDelEnvio} className="anim-asentar font-display text-2xl leading-tight text-tinta">{estadoDelEnvio}</p>
                    <p className="text-sm text-tinta/65">
                      {totales.contadas.toLocaleString("es-PE")} de {totales.esperadas.toLocaleString("es-PE")} unidades contadas
                    </p>
                  </div>
                </div>
              </section>

              {/* los comprobantes del envío, de cualquier proveedor */}
              <section className="card-cayla anim-entra relative p-5" style={{ "--i": 1 } as CSSProperties}>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="label-cayla text-xs text-tinta/55">Comprobantes de este envío</p>
                  {comprasSinMarcar.length > 0 && (
                    <div ref={menuRef} className="relative">
                      <Boton type="button" peso="discreto" aria-expanded={menuAgregar} aria-haspopup="menu" onClick={() => setMenuAgregar((v) => !v)} className="btn-chico">
                        + Agregar comprobante
                      </Boton>
                      {menuAgregar && (
                        <div role="menu" className="anim-revelar absolute right-0 top-[calc(100%+6px)] z-10 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-sand bg-papel">
                          {comprasSinMarcar.map((c) => {
                            const ll = chipLlegada(c, ahora);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  agregarDesdeSelect(c.id);
                                  setMenuAgregar(false);
                                }}
                                className="flex w-full items-center justify-between gap-3 border-t border-tinta/10 px-3.5 py-2.5 text-left transition-colors first:border-t-0 hover:bg-tinta/[0.04]"
                              >
                                <span className="min-w-0 text-sm">
                                  <b className="block truncate font-semibold text-tinta">{c.proveedorNombre}</b>
                                  <span className="block text-sm text-tinta/55">
                                    {c.documento} · {textoEsperada(c, ahora)}
                                  </span>
                                </span>
                                <Chip tono={ll.tono}>{ll.texto}</Chip>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2.5">
                  {bloques.map(({ compra: c }) => (
                    <span key={c.id} className={`${saliendoChip === c.id ? "anim-sale" : "anim-asentar"} inline-flex items-center gap-2.5 rounded-md border border-sand bg-crema px-3 py-1.5 text-sm`}>
                      <Ini nombre={c.proveedorNombre} chico />
                      <span className="text-tinta/65">{c.proveedorNombre}</span>
                      <b className="font-semibold tabular-nums text-tinta">{c.documento}</b>
                      {seleccionadas.length > 1 && (
                        <button type="button" onClick={() => quitarConSalida(c)} aria-label={`Quitar ${c.documento} del envío`} className="text-tinta/45 hover:text-rojo">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </section>

              {/* lo que llegó: prendas del envío, fuera de comprobante y notas */}
              <section className="card-cayla anim-entra overflow-hidden" style={{ "--i": 2 } as CSSProperties}>
                <div className="flex flex-wrap items-stretch gap-x-1 border-b border-tinta/10 px-5">
                  {/* Tres partes del conteo con otras columnas: la pestaña de vista del sistema (ADR-0358). La línea de abajo
                      la pone la tarjeta. */}
                  <Pestanas
                    etiquetaAccesible="Qué se cuenta"
                    idIndicador="recepcion-que-se-cuenta"
                    activa={pestana}
                    onCambio={(v) => setPestana(v as Pestana)}
                    className="self-stretch border-b-0"
                    items={[
                      { clave: "prendas", etiqueta: "Prendas del envío", conteo: <CifraQueCuenta valor={totales.esperadas} /> },
                      { clave: "fuera", etiqueta: "Fuera de comprobante", conteo: <CifraQueCuenta valor={totales.fueraDeComprobante} /> },
                      { clave: "notas", etiqueta: "Notas", conteo: nota.trim() ? 1 : 0 },
                    ]}
                  />
                    <div className="ml-auto flex w-full items-center gap-2 py-2.5 sm:w-96">
                      <div className="relative flex-1">
                        {/* la cinta verde cruza el campo cada vez que la pistola lee: «entró» */}
                        {destello && <span key={destello.n} aria-hidden className="anim-cinta pointer-events-none absolute inset-y-0 left-0 w-1/4 rounded-lg bg-verde/15" />}
                        <Buscador
                          ref={escaneoRef}
                          valor={escaneo}
                          onCambio={setEscaneo}
                          icono="barras"
                          {...ariaDelBuscador("recepcion-sugerencias", verSugerencias && sugerencias.length > 0, 0)}
                          onFocus={() => setVerSugerencias(true)}
                          onBlur={() => setVerSugerencias(false)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setVerSugerencias(false);
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            // Un código exacto se lee como siempre; un texto suelto («blusa negra») toma la primera sugerencia.
                            const exacto = variantes.some((v) => clave(v.sku) === kEsc || v.codigosBarras.some((c) => clave(c) === kEsc));
                            escanear(!exacto && sugerencias[0]?.sku ? sugerencias[0].sku : escaneo);
                          }}
                          placeholder="Escanea la etiqueta o busca por código…" // unificar-fijo: ya es el Buscador, con el ícono de barras
                          etiqueta="Escanear una prenda: suma 1 al comprobante que la trae"
                        />
                        {verSugerencias && sugerencias.length > 0 && (
                          // La lista de sugerencias del sistema (ADR-0358, ronda 9): la miniatura de la prenda, su código y la factura que
                          // la trae. El Enter toma la primera (si lo escrito no es un código exacto), así que la activa es siempre la primera.
                          <ListaSugerencias
                            id="recepcion-sugerencias"
                            etiqueta="Prendas que coinciden"
                            // Más ancha que el escáner (que vive a la derecha), para que se lean el código y la factura enteros.
                            className="absolute right-0 top-[calc(100%+6px)] z-10 w-[min(30rem,calc(100vw-2rem))]"
                            sugerencias={sugerencias.map((l) => ({
                              clave: l.varianteId,
                              miniatura: <MiniaturaPrenda fotoUrl={l.fotoUrl ?? null} colorHex={l.colorHex ?? null} {...categoriaDe(l)} />,
                              titulo: l.referencia,
                              detalle: [l.talla, l.color, l.sku].filter(Boolean).join(" · "),
                              derecha: documentoDe(l),
                            }))}
                            onElegir={(i) => escanear(sugerencias[i].sku)}
                          />
                        )}
                      </div>
                    </div>
                </div>

                {ultimaLectura && (
                  <p role="status" className={`flex items-center gap-2 border-b border-tinta/10 px-5 py-2 text-sm ${ultimaLectura.bueno ? "text-verde-profundo" : "text-ambar-profundo"}`}>
                    {ultimaLectura.bueno ? <Check aria-hidden className="check-trazo h-3.5 w-3.5 shrink-0" style={{ "--d": "0ms" } as CSSProperties} /> : <Info aria-hidden className="h-3.5 w-3.5 shrink-0" />}
                    <span>
                      {ultimaLectura.bueno ? "Última lectura: " : ""}
                      {ultimaLectura.texto}
                    </span>
                    {ultimaLectura.deshacer && (
                      <BotonDeshacer onClick={deshacerLectura} className="text-sm" />
                    )}
                    {ultimaLectura.agregar && (
                      <button type="button" onClick={agregarYReleer} className="btn-cayla btn-sutil btn-chico">
                        Agregar {ultimaLectura.agregar.documento} al envío
                      </button>
                    )}
                  </p>
                )}

                {/* ---------------- prendas del envío: un bloque por comprobante ---------------- */}
                {pestana === "prendas" && (
                  <div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-tinta/10 px-5 py-2.5">
                      <span className="whitespace-nowrap text-sm text-tinta/65">
                        {totales.lineasContadas} de {totales.lineasTotal} {totales.lineasTotal === 1 ? "línea contada" : "líneas contadas"}
                      </span>
                      <BarraAvance pct={totales.lineasTotal ? (totales.lineasContadas / totales.lineasTotal) * 100 : 0} etiqueta="Líneas contadas" texto={`${totales.lineasContadas} de ${totales.lineasTotal}`} className="min-w-24 flex-1" />
                      {totales.lineasTotal - totales.lineasContadas > 0 && <span className="text-sm text-tinta/55">{totales.lineasTotal - totales.lineasContadas} sin contar: siguen pendientes</span>}
                    </div>

                    <div className={`hidden gap-x-3 border-b border-tinta/10 px-5 py-2 @[46rem]:grid ${PLANTILLA_LINEA}`}>
                      {["Prenda", "Código", "Pendiente", "Llegó", "Dif.", "Estado"].map((t, i) => (
                        <span key={t} className={`label-cayla text-xs text-tinta/55 ${i === 1 ? "hidden @[60rem]:block" : ""} ${i === 2 || i === 3 || i === 4 ? "text-center" : ""}`}>
                          {t}
                        </span>
                      ))}
                    </div>

                    {bloques.map(({ compra: c, lineas: propias }) => {
                      const abierto = abiertos[c.id] ?? false;
                      const llegada = chipLlegada(c, ahora);
                      const pendienteTotal = propias.reduce((a, l) => a + l.pendiente, 0);
                      const contadasC = propias.filter((l) => llegoLinea(l, reparto) !== null).length;
                      const unidadesC = propias.reduce((a, l) => a + cantidadLinea(l), 0);
                      const cortasC = propias.filter((l) => estadoLinea(llegoLinea(l, reparto), l.pendiente) === "faltan");
                      // Primero las líneas con variante (tabla), después las agrupadas (curva de tallas).
                      const ordenadas = [...propias.filter((l) => l.varianteId), ...propias.filter((l) => !l.varianteId)];
                      return (
                        <div key={c.id} className="border-t border-tinta/10 first:border-t-0">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 vd-hundido px-5 py-3">
                            <button type="button" onClick={() => setAbiertos((a) => ({ ...a, [c.id]: !abierto }))} aria-expanded={abierto} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                              <ChevronRight aria-hidden className={`h-4 w-4 shrink-0 text-tinta/55 transition-transform duration-(--t-cambio) ease-cayla ${abierto ? "rotate-90" : ""}`} />
                              <Ini nombre={c.proveedorNombre} />
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-tinta">
                                  {c.proveedorNombre}
                                  <Chip tono={llegada.tono}>{llegada.texto}</Chip>
                                </span>
                                <span className="block text-sm text-tinta/65">
                                  {ETIQUETA_TIPO_DOCUMENTO[c.tipo]} {c.documento} · emitida {diaMes(c.fechaEmision)} · {textoEsperada(c, ahora).toLowerCase()}
                                </span>
                              </span>
                            </button>
                            <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 pl-[3.25rem] @xl:w-auto @xl:pl-0">
                              <span className="w-40">
                                <span className="flex justify-between text-sm tabular-nums text-tinta/65">
                                  <span>
                                    {unidadesC} de {pendienteTotal} u.
                                  </span>
                                  <span>
                                    {contadasC} de {propias.length} {propias.length === 1 ? "línea" : "líneas"}
                                  </span>
                                </span>
                                <BarraAvance pct={pendienteTotal ? (unidadesC / pendienteTotal) * 100 : 0} alto="fina" decorativa className="mt-1" />
                              </span>
                              {abierto ? (
                                <>
                                  <button type="button" onClick={() => marcarTodas(c.id, "todo")} className="label-cayla text-xs text-tinta hover:text-rojo">
                                    Todo llegó
                                  </button>
                                  <button type="button" onClick={() => marcarTodas(c.id, "nada")} className="label-cayla text-xs text-tinta hover:text-rojo">
                                    Nada llegó
                                  </button>
                                  {contadasC > 0 && (
                                    <button type="button" onClick={() => marcarTodas(c.id, "vaciar")} className="label-cayla text-xs text-tinta/65 hover:text-rojo">
                                      Vaciar
                                    </button>
                                  )}
                                </>
                              ) : (
                                <button type="button" onClick={() => setAbiertos((a) => ({ ...a, [c.id]: true }))} className="btn-cayla btn-secundario">
                                  Contar
                                </button>
                              )}
                            </div>
                          </div>
                          {/* el bloque se pliega y se despliega por altura (grid 0fr → 1fr), sin medir; cerrado no se enfoca */}
                          <div className={`grid transition-[grid-template-rows] duration-(--t-hoja) ease-cayla ${abierto ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} inert={!abierto}>
                            <div className="min-h-0 overflow-hidden">
                            <div className="divide-y divide-tinta/10">
                              {cortasC.length >= 2 && (
                                <div className="px-5 py-2.5">
                                  <DecidirTodas cuantas={cortasC.length} onDecidir={(d) => decidirTodas(c.id, d)} />
                                </div>
                              )}
                              {ordenadas.map((l) => renderLinea(l))}
                              {ordenadas.length === 0 && <p className="px-5 py-4 text-sm text-tinta/65">Este comprobante ya no tiene nada pendiente.</p>}
                            </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {/* al final, lo que el proveedor va a quedar debiendo — un aviso, no un formulario (quien tiene Notas de crédito) */}
                    {reclamos.length > 0 && (
                      <div className="space-y-2.5 p-5">
                        {reclamos.map((r) => (
                          <div key={r.compraId} className="anim-entra flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-sand px-4 py-3">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-tinta">
                                Nota de crédito por reclamar · <span className="tabular-nums">{soles(r.monto)}</span>
                              </p>
                              <p className="text-sm leading-relaxed text-tinta/65">
                                {r.documento} · {r.proveedorNombre} ·{" "}
                                {r.cerrandoAhora > 0
                                  ? `al confirmar, ${r.cerrandoAhora === 1 ? "la unidad que cierras queda anotada" : `las ${r.cerrandoAhora} unidades que cierras quedan anotadas`} como nota pendiente. El documento del proveedor no se registra acá.`
                                  : "ya tiene un faltante cerrado esperando el documento del proveedor."}
                              </p>
                            </div>
                            <Link href="/compras/proveedores" className="shrink-0 rounded-full transition-opacity duration-(--t-cambio) hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rojo">
                              <Chip tono="ambar">Se reclama en «Nos debe» ↗</Chip>
                            </Link>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ---------------- fuera de comprobante: con su origen ---------------- */}
                {pestana === "fuera" && (
                  <div className="space-y-6 p-5">
                    <div className="space-y-3">
                      <div>
                        <p className="font-display text-lg text-tinta">¿Llegó algo de un proveedor que no está en ningún comprobante?</p>
                        <p className="mt-1 text-sm text-tinta/65">
                          Una prenda de más, o un comprobante que llega incompleto. Se recibe igual, en este mismo envío, y queda anotado de qué proveedor viene. No cuenta contra ninguna deuda. Un regalo entra al stock sin costo y sin tocar el costo promedio.
                        </p>
                      </div>
                      {extras.map((ex, i) => {
                        const variantesDelProducto = ex.productoId ? (variantesPorProducto.get(ex.productoId) ?? []) : [];
                        return (
                          <div key={i} className={`${saliendoExtra === i ? "anim-sale" : "anim-entra"} flex flex-wrap items-end gap-2 border-b border-tinta/10 pb-3 last:border-0`}>
                            <ComboBuscable
                              etiquetaAccesible="Producto fuera de comprobante"
                              id={`recibir-extra-${i}-producto`}
                              valor={ex.productoId}
                              onValor={(id) => elegirProductoExtra(i, id)}
                              opciones={opcionesProducto}
                              marcador="Busca la prenda…"
                              className="min-w-[12rem] flex-1"
                            />
                            <div className="w-32 shrink-0">
                              <Desplegable
                                etiquetaAccesible="Talla y color"
                                valor={ex.varianteId}
                                onValor={(v) => actualizarExtra(i, { varianteId: v })}
                                opciones={variantesDelProducto.map((v) => ({
                                  valor: v.varianteId,
                                  texto: [v.talla, v.color].filter(Boolean).join(" / ") || v.sku,
                                }))}
                                marcador={ex.productoId ? "Elige…" : "—"}
                                deshabilitado={!ex.productoId}
                              />
                            </div>
                            <input
                              aria-label="Cantidad"
                              {...escrita.campo(`extra:${i}`, String(ex.cantidad), (v) => actualizarExtra(i, { cantidad: Math.max(1, Number(v) || 1) }))}
                              className={`caja-campo-input w-16 shrink-0 text-center tabular-nums ${CLASE_MONTO_ILEGIBLE}`}
                            />
                            <div className="w-48 shrink-0">
                              <Desplegable
                                etiquetaAccesible="Proveedor que la mandó"
                                valor={ex.proveedorId}
                                onValor={(v) => actualizarExtra(i, { proveedorId: v })}
                                opciones={proveedores.map((p) => ({ valor: p.id, texto: p.nombre }))}
                                marcador="Proveedor…"
                              />
                            </div>
                            {/* El interruptor del sistema (ADR-0358, ronda 6): se prende en tinta y la perilla se estira al presionar. */}
                            <div className="shrink-0 pb-2">
                              <Interruptor
                                activo={ex.esRegalo}
                                onActivo={(v) => actualizarExtra(i, { esRegalo: v, costoUnitario: v ? "" : ex.costoUnitario })}
                                etiqueta="Es un regalo"
                              />
                            </div>
                            <input
                              {...atributosMontoTexto(ex.esRegalo ? "" : ex.costoUnitario)}
                              placeholder={ex.esRegalo ? "Sin costo" : "Costo (opc.)"}
                              aria-label="Costo unitario"
                              data-campo={`envio-extra-costo-${i}`}
                              disabled={ex.esRegalo}
                              value={ex.esRegalo ? "" : ex.costoUnitario}
                              onChange={(e) => {
                                const v = e.target.value;
                                // Se guarda como se escribe (coma incluida) y se lee al enviar; un negativo queda en 0 (ADR-0419).
                                actualizarExtra(i, { costoUnitario: v.trim() === "" ? "" : v.trim().startsWith("-") ? "0" : v });
                              }}
                              className={`caja-campo-input w-24 shrink-0 text-right tabular-nums ${CLASE_MONTO_ILEGIBLE}`}
                            />
                            <button type="button" onClick={() => quitarExtra(i)} className="label-cayla shrink-0 pb-2 text-xs text-tinta/55 hover:text-rojo">
                              Quitar
                            </button>
                            {ex.varianteId && !extraCompleto(ex) && <p className="w-full text-sm text-ambar-profundo">Elige de qué proveedor viene esta prenda.</p>}
                          </div>
                        );
                      })}
                      <Boton type="button" peso="discreto" onClick={agregarExtra} className="btn-chico self-start">
                        + Agregar prenda fuera de comprobante
                      </Boton>
                    </div>

                    {/* ADR-0299: lo que manda otra sede de CAYLA no se recibe en este envío. Se cuenta y se confirma en Traslados
                        (ahí se elige piso o almacén). El aviso de arriba de la pantalla dice cuáles vienen en camino. */}
                    <div className="space-y-1 border-t border-tinta/10 pt-5">
                      <p className="font-display text-lg text-tinta">¿Vino algo de otra sede de CAYLA?</p>
                      <p className="text-sm text-tinta/65">
                        Eso no se recibe en este envío: se cuenta y se confirma en{" "}
                        {veTraslados ? (
                          <Link href="/inventario/traslados" className="btn-enlace">
                            Traslados
                          </Link>
                        ) : (
                          "Traslados"
                        )}
                        , donde también eliges si va al piso de venta o al almacén.
                      </p>
                    </div>
                  </div>
                )}

                {/* ---------------- notas del envío ---------------- */}
                {pestana === "notas" && (
                  <div className="campo anim-asentar space-y-2 p-5">
                    <label htmlFor="recibir-nota" className="campo-etiqueta">
                      Nota del envío (opcional)
                    </label>
                    <textarea
                      id="recibir-nota"
                      value={nota}
                      onChange={(e) => setNota(e.target.value)}
                      rows={3}
                      placeholder="Llegó una caja abierta, el transportista dejó dos bultos menos…"
                      className="caja-campo-input"
                    />
                    {/* frases de todos los días: un toque las agrega a la nota (se puede editar después) */}
                    <div className="flex flex-wrap gap-1.5">
                      {FRASES_NOTA.map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setNota((n) => (n.trim() ? `${n.trim()}. ${f}` : f))}
                          className="rounded-full border border-tinta/15 px-3 py-1 text-sm text-tinta/75 transition-colors hover:border-rojo hover:text-rojo"
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <p className="flex justify-between gap-3 pt-1 text-sm text-tinta/55">
                      <span>Queda en cada lote del envío, para quien lo revise después.</span>
                      <span className="tabular-nums">
                        {nota.length} {nota.length === 1 ? "carácter" : "caracteres"}
                      </span>
                    </p>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* ================= barra fija: los totales del envío + confirmar ================= */}
        {hayEnvio && (
          <BarraFija
            className="anim-barra"
            medidor={
              // contado (verde) · faltante (ámbar) · lo que falta contar (arena): cuánto falta, de un vistazo
              <div aria-hidden /* unificar-fijo: franja de 3 px pegada al borde de la barra fija, un medidor sin extremos; otro diseño a propósito (docs/unificar/grafico.barra.md) */ className="flex h-[3px] bg-sand" /* beige-fijo: pista del medidor */>
                <span className="bg-verde transition-[flex-basis] duration-(--t-momento) ease-cayla" style={{ flexBasis: `${Math.min(100, (totales.contadas / Math.max(1, totales.esperadas)) * 100)}%` }} />
                <span className="bg-ambar transition-[flex-basis] duration-(--t-momento) ease-cayla" style={{ flexBasis: `${Math.min(100 - Math.min(100, (totales.contadas / Math.max(1, totales.esperadas)) * 100), (totales.faltantes / Math.max(1, totales.esperadas)) * 100)}%` }} />
              </div>
            }
            aviso={(
              <>
                {/* un solo aviso a la vez, el más urgente; entra suave cuando cambia */}
                {escrita.problema ? (
                  <span key="esc" className="anim-revelar flex items-center gap-2 text-sm text-rojo">
                    <Info aria-hidden className="h-3.5 w-3.5 shrink-0" />
                    {escrita.problema}
                  </span>
                ) : totales.excedidas > 0 ? (
                  <span key="exc" className="anim-revelar flex items-center gap-2 text-sm text-rojo">
                    <Info aria-hidden className="h-3.5 w-3.5 shrink-0" />
                    {totales.excedidas === 1 ? "1 línea supera" : `${totales.excedidas} líneas superan`} lo pendiente: revisa el conteo.
                  </span>
                ) : porDecidir.length > 0 ? (
                  <span key="dec" className="anim-revelar flex flex-wrap items-center gap-x-2 text-sm text-ambar-profundo">
                    <Info aria-hidden className="h-3.5 w-3.5 shrink-0" />
                    {porDecidir.length === 1 ? "1 fila llegó con faltante y falta decidir qué pasó" : `${porDecidir.length} filas llegaron con faltante y falta decidir qué pasó`}.
                    <button type="button" onClick={esperarTodas} className="btn-cayla btn-sutil btn-chico">
                      Los espero todas
                    </button>
                  </span>
                ) : sinComprobanteContado ? (
                  <span key="sin" className="anim-revelar flex items-center gap-2 text-sm text-ambar-profundo">
                    <Info aria-hidden className="h-3.5 w-3.5 shrink-0" />
                    Lo de fuera de comprobante necesita al menos una línea de comprobante contada.
                  </span>
                ) : extras.some((e) => (e.productoId || e.varianteId) && !extraCompleto(e)) ? (
                  <span key="ext" className="anim-revelar flex flex-wrap items-center gap-x-2 text-sm text-ambar-profundo">
                    <Info aria-hidden className="h-3.5 w-3.5 shrink-0" />
                    Elige de qué proveedor viene cada prenda fuera de comprobante.
                    <button type="button" onClick={() => setPestana("fuera")} className="btn-cayla btn-enlace text-xs">
                      Revisar
                    </button>
                  </span>
                ) : cierres.length > 0 ? (
                  <span key="cie" className="anim-revelar block text-sm text-tinta/55">
                    Se {cierres.length === 1 ? "cierra 1 faltante" : `cierran ${cierres.length} faltantes`} al confirmar ({cierres.reduce((a, c) => a + c.faltan, 0)} u.). Lo demás sigue pendiente.
                  </span>
                ) : null}
              </>
            )}
            resumen={
              <div className="space-y-1">
                <div className="grid auto-cols-fr grid-flow-col items-end gap-x-1 sm:flex sm:flex-wrap sm:gap-x-6 sm:gap-y-1">
                  <span className="hidden text-sm text-tinta/65 min-[1460px]:block">
                    <span className="font-display text-base text-tinta">Totales del envío</span>
                    <span className="block">
                      entran al almacén de <b className="font-semibold text-tinta">{ubicacionNombre}</b>
                    </span>
                  </span>
                  {[
                    { n: totales.esperadas, etiqueta: "Esperadas", tono: "text-tinta" },
                    { n: totales.contadas, etiqueta: "Contadas", tono: "text-verde-profundo" },
                    { n: totales.sinContar, etiqueta: "Sin contar", tono: "text-tinta/45" },
                    { n: totales.faltantes, etiqueta: "Faltantes", tono: totales.faltantes > 0 ? "text-ambar-profundo" : "text-tinta/45" },
                    { n: totales.fueraDeComprobante, etiqueta: "Fuera de comprobante", tono: totales.fueraDeComprobante > 0 ? "text-tinta" : "text-tinta/45" },
                  ].map((m) => (
                    <span key={m.etiqueta} className="block">
                      <span className={`font-display text-xl leading-none tabular-nums transition-colors duration-(--t-resp) sm:text-2xl ${m.tono}`}>
                        <CifraQueCuenta valor={m.n} />
                      </span>
                      <span className="label-cayla mt-0.5 block text-xs leading-tight text-tinta/55">{m.etiqueta}</span>
                    </span>
                  ))}
                </div>
              </div>
            }
            acciones={
              <Boton type="submit" peso="primario" className="w-full sm:w-auto" cargando={loading} disabled={!puedeConfirmar}>
                {etiquetaConfirmar({ unidades: unidadesRecibiendo, cierres: cierres.length, ubicacion: ubicacionNombre })}
              </Boton>
            }
          />
        )}
      </form>

      {pedidoListo && (
        <ResumenPrevioEnvio
          filas={resumenPorComprobante(bloques, reparto).map((f) => ({
            ...f,
            decisiones: [...new Set(f.lineasCortas.map((id) => (decisiones[id] ? etiquetaDecision(decisiones[id]!).replace("Lo espero: sigue pendiente", "los espero").replace("Se cierra: ", "se cierra: ") : "sin decidir")))],
          }))}
          fuera={totales.fueraDeComprobante}
          fueraDetalle={extras
            .filter(extraCompleto)
            .map((e) => `${variantePorId.get(e.varianteId)?.referencia ?? "Prenda"} ×${e.cantidad}${e.esRegalo ? " (regalo)" : ""}`)
            .join(" · ")}
          cierresMonto={verMontos && cierres.length > 0 ? faltantes.filter((f) => cierres.some((c) => c.lineaId === f.lineaId)).reduce((a, f) => a + f.faltan * f.costoUnitario, 0) : null}
          ubicacionNombre={ubicacionNombre}
          numeroGuia={numeroGuia}
          unidades={unidadesRecibiendo}
          cargando={loading}
          responsable={responsable}
          onConfirmar={() => registrar()}
          onVolver={() => {
            setAtipicos(null);
            setPedidoListo(null);
          }}
          avisoCosto={
            atipicos ? (
              <AvisoCostoAtipico
                costos={atipicos}
                pie="Los costos se comparan contra el costo que ya tiene cada prenda. Si son correctos, confírmalos: entran al costo de esas prendas en todas las sedes."
                textoCorregir="Corregir los costos"
                textoConfirmar="Sí, son correctos — recibir"
                textoCargando="Recibiendo…"
                cargando={loading}
                listo={responsable.listo}
                motivoNoListo={responsable.motivo}
                onCorregir={corregirCostos}
                onConfirmar={() => registrar(atipicos.flatMap((a) => (a.linea === null ? [] : [a.linea])))}
              />
            ) : undefined
          }
        />
      )}

      {quitarPendiente && (
        <Modal titulo="¿Quitar este comprobante del envío?" subtitulo={`${quitarPendiente.proveedorNombre} · ${quitarPendiente.documento}`} onClose={() => setQuitarPendiente(null)}>
          {(cerrar) => (
            <div className="space-y-4">
              <p className="text-sm text-tinta/75">
                Tienes cantidades anotadas en <b className="font-semibold">{quitarPendiente.documento}</b>. Si lo quitas se descartan. No se registró nada todavía.
              </p>
              <div className="flex gap-3">
                <button type="button" onClick={cerrar} className="btn-cayla btn-secundario flex-1">
                  Seguir aquí
                </button>
                <button type="button" onClick={() => quitar(quitarPendiente.id)} className="btn-cayla btn-primario flex-1">
                  Quitar y descartar
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
      {avisoSalida.aviso}
    </>
  );
}

// La prenda: su foto o, sin foto, el ícono de su categoría sobre su color real (`MiniaturaPrenda`, ADR-0333; antes, una camisa genérica):
// distingue una blusa negra de una beige sin leer. Crece un poco al pasar el mouse por la fila, como antes.
function Miniatura({ variante }: { variante: Variante | undefined }) {
  return (
    <span className="shrink-0 transition-transform duration-(--t-cambio) ease-cayla group-hover:scale-105">
      <MiniaturaPrenda fotoUrl={variante?.fotoUrl ?? null} colorHex={variante?.colorHex ?? null} tamano="md" {...categoriaDe(variante)} />
    </span>
  );
}

// El proveedor como dos letras («Textiles Andina SAC» → TA): con varios proveedores en un envío, se reconocen
// de un vistazo sin leer el nombre entero.
function Ini({ nombre, chico = false, apilada = false }: { nombre: string; chico?: boolean; apilada?: boolean }) {
  // `apilada`: los círculos se montan un poco unos sobre otros, con un borde del color de la tarjeta (varios proveedores en un envío).
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-full vd-gota-chica font-bold tracking-wide text-tinta/75 ${chico ? "h-[22px] w-[22px] text-xs" : "h-[30px] w-[30px] text-xs"} ${apilada ? "anim-asentar -ml-1.5 border-2 border-papel first:ml-0" : ""}`}>
      {inicialesProveedor(nombre)}
    </span>
  );
}

// El estado de la fila y, si llegó corta y ya se decidió qué pasó, esa decisión a la vista.
function EstadoDeLinea({ estado, faltan, decision, onEditar }: { estado: EstadoLinea; faltan: number; decision?: Decision; onEditar: () => void }) {
  return (
    <span className="anim-asentar flex flex-col items-start gap-1">
      <Chip tono={CHIP_ESTADO[estado]}>
        {estado === "completa" && <Check aria-hidden className="check-trazo -ml-0.5 mr-1 inline h-3 w-3" style={{ "--d": "0ms" } as CSSProperties} />}
        {ETIQUETA_ESTADO[estado](faltan)}
      </Chip>
      {decision && <ResumenDecision decision={decision} onEditar={onEditar} />}
    </span>
  );
}

/* --------------------------------------------------------------------
   CurvaVariantes · repartir una línea agrupada por talla y color

   El comprobante dice "Blusa Emma x 24" y la caja trae 4 S, 8 M, 12 L en dos
   colores. La curva de tallas es cómo el taller y las tiendas ya piensan la
   mercadería: una fila por color, una columna por talla, el total de la fila
   al costado. Si las variantes no tienen ni talla ni color (producto único),
   cae a la lista simple.
   -------------------------------------------------------------------- */
const SIN = "—";
const CELDA =
  "h-9 rounded-md border bg-transparent px-1 text-center text-sm tabular-nums outline-none transition-colors focus:border-rojo focus:ring-1 focus:ring-rojo/40 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

function CurvaVariantes({
  lineaId,
  escrita,
  referencia,
  variantes,
  valores,
  excede,
  onFijar,
}: {
  lineaId: string;
  /** El borrador de lo que se teclea: vive en la pantalla, que dice por qué no valió y frena «Recibir». */
  escrita: CantidadEscrita;
  referencia: string;
  variantes: Variante[];
  valores: Record<string, number>;
  excede: boolean;
  onFijar: (varianteId: string, n: number | null) => void;
}) {
  const tallas = [...new Set(variantes.map((v) => v.talla ?? SIN))].sort(compararTallas);
  const colores = [...new Set(variantes.map((v) => v.color ?? SIN))].sort((a, b) => a.localeCompare(b, "es"));
  const conEjes = variantes.some((v) => v.talla || v.color);
  const porCelda = new Map(variantes.map((v) => [`${v.color ?? SIN}|${v.talla ?? SIN}`, v]));

  const celda = (v: Variante, etiqueta: string, ancho = "w-14 sm:w-16") => {
    const n = valores[v.varianteId];
    return (
      <input /* unificar-fijo: la celda de una matriz de tallas y colores, no un campo de formulario */
        aria-label={`${referencia} ${etiqueta}`}
        placeholder="—"
        {...escrita.campo(`${lineaId}:${v.varianteId}`, String(n ?? ""), (t) => onFijar(v.varianteId, t === "" ? null : Number(t)))}
        className={`${CELDA} ${ancho} ${CLASE_MONTO_ILEGIBLE} ${
          n === undefined ? "border-tinta/15 text-tinta/45" : n > 0 ? (excede ? "border-rojo bg-rojo/[0.06] text-rojo" : "border-tinta/60 bg-tinta/[0.05] text-tinta") : "border-ambar/60 bg-ambar/[0.06] text-ambar-profundo"
        }`}
      />
    );
  };

  if (!conEjes) {
    return (
      <div className="flex flex-wrap gap-2">
        {variantes.map((v) => (
          <label key={v.varianteId} className="flex items-center gap-2 rounded-md border border-tinta/15 px-2.5 py-1.5">
            <span className="text-sm text-tinta/75">{v.sku}</span>
            {celda(v, v.sku, "w-14")}
          </label>
        ))}
      </div>
    );
  }

  // Solo un eje (todo "Única", o sin color): una fila basta, sin rótulo de color que no aporta.
  const unaFila = colores.length === 1 && colores[0] === SIN;

  return (
    <div className="overflow-x-auto">
      <table className="border-separate border-spacing-x-1.5 border-spacing-y-1 sm:border-spacing-x-2">
        <thead>
          <tr>
            {!unaFila && <th className="w-12 text-left sm:w-24" />}
            {tallas.map((t) => (
              <th key={t} className="label-cayla pb-0.5 text-center text-xs text-tinta/55">
                {t === SIN ? "Talla única" : t}
              </th>
            ))}
            {!unaFila && <th className="label-cayla pb-0.5 pl-2 text-right text-xs text-tinta/55">Total</th>}
          </tr>
        </thead>
        <tbody>
          {colores.map((color) => {
            const fila = tallas.map((t) => porCelda.get(`${color}|${t}`));
            const total = fila.reduce((a, v) => a + (v ? (valores[v.varianteId] ?? 0) : 0), 0);
            return (
              <tr key={color}>
                {!unaFila && <th className="max-w-[4.5rem] whitespace-normal break-words pr-1 text-left text-sm font-normal leading-tight text-tinta/75 sm:max-w-none sm:pr-2">{color === SIN ? "Sin color" : color}</th>}
                {fila.map((v, i) => (
                  <td key={tallas[i]} className="text-center">
                    {v ? celda(v, [tallas[i], color].filter((x) => x !== SIN).join(" ")) : <span className="block w-14 text-center text-sm text-tinta/30 sm:w-16">·</span>}
                  </td>
                ))}
                {!unaFila && <td className={`pl-2 text-right text-sm tabular-nums ${total > 0 ? "text-tinta" : "text-tinta/45"}`}>{total}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
