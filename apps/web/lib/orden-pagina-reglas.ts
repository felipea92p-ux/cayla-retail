import { textoCantidadRechazada } from "./alta-producto";
import { compararTallas } from "./tallas";
import { diasEntreFechas } from "./fechas-lima";
import { soles } from "./orden-ficha-reglas";
import { FASES, faseDe, leerProcesos, secuenciaDe, type FaseClave, type FaseDelCatalogo, type Posicion, type Quien } from "./orden-fases-reglas";
import { cantidadAPedir, veredictoTela } from "./orden-tela-reglas";
import { esRespuestaIncierta, traducirError, type ErrorEscritura } from "./error-escritura";
import { entradaDeCambioDeTipo } from "./orden-tipo-reglas";
import { listaDicha } from "./lista-dicha";
import type { AnotacionDestino, DestinoSegunda } from "./destino-segundas-reglas";
import { filaConElTaller, type TasaDelTaller } from "./costo-con-taller-reglas";
import { despuesDeEnLaRuta } from "./procesos-reglas";

// La página de UNA orden de producción (ADR-0400, actividad 3; «D · Página propia», elegida por Felipe el 2026-10-14): las reglas puras. Sin React ni Supabase, para que
// las importen la página (servidor) y sus piezas (cliente), y para probar cada frase que la persona lee sin abrir el navegador.
//
// LA BASE MANDA: `fn_orden_produccion` (migración 20261014155000) devuelve la orden, sus líneas, sus fases con el detalle por talla y color, la tela, los costos, la línea de
// tiempo y los permisos EN UNA lectura. Aquí solo se LEE esa respuesta (`leerOrdenPagina`, tolerante: lo que no entiende lo descarta, y una respuesta sin orden es `null`) y se
// ESCRIBE en palabras de tienda. Nada de aquí agrega una regla de negocio: cuánto falta, qué fase sigue y qué avisos salen se calculan solo con lo que la base ya dijo.
//
// CONTRATO
//   PROMETE: que `cantidadesQueFaltan` y `faltaTerminar` dicen lo mismo que el candado de `registrar_avance` (en Corte, el plan de cada talla y color menos lo ya terminado; en
//            las demás fases, lo que entró de la anterior menos lo ya terminado), así que «Terminé todas» nunca se pasa de lo que la base acepta; que una fase `hecha`, una orden
//            cerrada o una cuenta sin permiso de operar no ofrecen ninguna acción; y que `rojoDeLaOrden` solo marca lo que se puede decir con un dato (fecha pasada, tela que
//            no alcanza, días sin que nadie anote nada), cada causa con su porqué en una frase.
//   ASUME:   las fechas llegan como `aaaa-mm-dd` y los instantes como timestamp con zona (la base); «hoy» es el de Lima (`hoyLima()`), como `fn_hoy_lima()`.
//   NO HACE: no escribe en la base, no decide quién puede operar (eso viene en `permisos`) y no calcula dinero: los montos son los de la base, aquí solo se acomodan.

export const RPC_ORDEN_PRODUCCION = "fn_orden_produccion";
export const RPC_TELA_PENDIENTE = "fn_tela_pendiente_de_la_orden";
export const RPC_CAMBIAR_QUIEN_FASE = "cambiar_quien_fase";
/** «Pendiente de registrar» (ADR-0551 pendiente de registrar): dejar una fase que no empezó como un servicio sin proveedor, y registrar quién fue después (aunque la fase ya haya empezado). */
export const RPC_DEJAR_FASE_PENDIENTE = "dejar_fase_pendiente_de_registrar";
export const RPC_REGISTRAR_PROVEEDOR_DE_FASE = "registrar_proveedor_de_fase";
export const RPC_QUITAR_PASO = "quitar_paso_orden";
/** Suma UN paso a una orden en proceso (ADR-0566, migración 20261029051000). */
export const RPC_AGREGAR_PASO = "agregar_paso_orden";
/** ADR-0586: un líder suma un paso que se olvidó, cuando uno de después ya avanzó; entra ya hecho con todas las prendas que le llegaron. */
export const RPC_AGREGAR_PASO_TARDE = "agregar_paso_tarde";
export const RPC_MARCAR_FASE = "marcar_fase_hecha";
/** La Salida a un servicio y la tela que sale con ella, en una transacción y con token (ADR-0587). */
export const RPC_REGISTRAR_SALIDA_CON_TELA = "registrar_salida_con_tela";
export const RPC_ANULAR_SALIDA = "anular_salida";
export const RPC_ANULAR_VUELTA = "anular_vuelta";
export const RPC_CERRAR_PRODUCCION = "cerrar_produccion";
/** Lo mismo, más el motivo con el que un líder confirma un costo atípico (P19, 2-nov-2026; migración 20261102211000). Sin confirmar un costo atípico se sigue llamando a `cerrar_produccion`. */
export const RPC_CERRAR_PRODUCCION_CON_MOTIVO = "cerrar_produccion_con_motivo";
/** Un líder declara que las prendas ya estaban registradas en una sede: al cerrar la orden no suman al stock (ADR-0551 C). */
export const RPC_MARCAR_YA_EN_STOCK = "marcar_orden_ya_en_stock";
export const RPC_ANULAR_PRODUCCION = "anular_produccion";
export const RPC_REVERTIR_PRODUCCION = "revertir_produccion";
export const RPC_GUARDAR_INSUMOS_ORDEN = "guardar_insumos_orden";

/** Días sin que nadie anote nada para que la orden pida atención (ADR-0400, «Pantallas» punto 1; 4 → 7 por Felipe, ADR-0730 decisión 1). */
export const DIAS_SIN_MOVERSE = 7;

/**
 * El nombre del botón que cierra la orden y guarda las prendas buenas en el almacén del Taller (antes «Pasar al stock»; ADR-0730, decisión 2: Felipe lo
 * leía como «mandar a una sede» y por eso la OP-6 quedó sin cerrar). Guardar no es repartir: la prenda queda en el Taller hasta que un traslado la lleva.
 */
export const TEXTO_GUARDAR_EN_EL_ALMACEN = "Guardar en el almacén del Taller";

// ---------- Lo que la página lee ----------

export type EstadoOrden = "en_proceso" | "terminada" | "anulada";

/** Cómo entra al stock lo que salió bueno (ADR-0551 C): `movimiento` = una entrada al Taller por talla y color al cerrar; `ya_estaba` = ya estaba registrado en una sede, el cierre no toca el stock. */
export type IngresoAlStock = "movimiento" | "ya_estaba";
export type EstadoFase = "pendiente" | "en_curso" | "hecha";
export type TipoEvento = "apertura" | "avance" | "deshacer" | "salida" | "vuelta" | "anulacion" | "marca" | "desmarca" | "falla" | "falla_deshecha";
/** Lo que se cambió de la orden (ADR-0570, actividades 3 y 4; ADR-0581; ADR-0586): cada corrección, eliminación, restauración y nota, el permiso de un líder de pasar al stock sin tela, el cambio de tipo (muestra ↔ lote) y un paso
 *  agregado tarde, con quién, cuándo y el motivo. */
export type AccionCambio = "corregir" | "eliminar" | "restaurar" | "nota" | "sin_tela" | "tipo" | "paso_tarde" | "plan" | "datos";
/** Una entrada de la historia: lo que pasó en la orden o un cambio que se le hizo. */
/** `destino`: el destino de unas segundas (ADR-0732), que no es un evento de la orden sino de su hoja: la Historia lo suma con `entradaDeDestino`. */
export type TipoEntrada = TipoEvento | AccionCambio | "destino";

/** Un «Terminé» tal como quedó guardado en un cambio: sus buenas y sus fallas por talla y color, cuándo pasó y su nota. */
export type TermineGuardado = {
  buenas: { varianteId: string; cantidad: number }[];
  fallas: { varianteId: string; destino: "arreglo" | "segunda" | "perdida"; cantidad: number; motivo: string }[];
  hecho: string | null;
  nota: string | null;
};

/** Lo que guardó un paso agregado tarde: cuántas prendas se dieron por hechas y quién las hizo. */
export type PasoTardeGuardado = { prendas: number; quien: Quien; proveedorNombre: string | null; hecho: string | null };

export type CambioOrden = {
  id: string;
  accion: AccionCambio;
  /** «termine»: lo anotado con «Terminé»; «marca»: la marca de Ploteo; `null` en una nota. */
  objeto: "termine" | "marca" | null;
  faseClave: FaseClave | null;
  faseNombre: string | null;
  /** Lo que el cambio quitó (las filas originales) y lo que puso (las nuevas). */
  quitaIds: string[];
  poneIds: string[];
  /** Los Deshacer que escribió: la historia los oculta y cuenta el cambio en su lugar. */
  deshaceIds: string[];
  antes: TermineGuardado | null;
  despues: TermineGuardado | null;
  /** El motivo de un cambio o el texto de una nota. */
  texto: string;
  /** Solo en un cambio de tipo (ADR-0581): `true` si pasó a muestra, `false` si pasó a lote; `null` en lo demás. Sale del dato guardado, no del texto. */
  pasoAMuestra: boolean | null;
  /** Un paso agregado tarde (ADR-0586): con cuántas prendas entró ya hecho y quién lo hizo. */
  tarde?: PasoTardeGuardado | null;
  restaurado: boolean;
  quienNombre: string | null;
  cuando: string;
};

export type ProductoPagina = {
  id: string;
  referencia: string;
  codigo: string | null;
  categoria: { nombre: string | null; prefijo: string | null; familia: string | null } | null;
  tejidoNombre: string | null;
  precio: number | null;
};

export type LineaPagina = {
  varianteId: string;
  codigo: string | null;
  talla: string | null;
  colorCodigo: string | null;
  colorNombre: string | null;
  colorHex: string | null;
  cantidadPlan: number;
  cantidadBuenas: number | null;
};

export type FaseVariante = {
  varianteId: string;
  plan: number | null;
  entrada: number;
  hechas: number;
  salieron: number;
  volvieronBuenas: number;
  segundas: number;
  faltantes: number;
  afuera: number;
  /** En el Taller (ADR-0570): las segundas y las perdidas que se anotaron en «Terminé». Cierran la fase y no pasan a la siguiente. */
  fallasSegundas: number;
  fallasPerdidas: number;
};

export type FasePagina = {
  id: string;
  clave: FaseClave;
  nombre: string;
  secuencia: number;
  posicion: Posicion | null;
  quien: Quien;
  proveedorId: string | null;
  proveedorNombre: string | null;
  tarifaPrenda: number | null;
  fijoOrden: number;
  cantidadMinima: number | null;
  fechaPrometida: string | null;
  nota: string | null;
  entrada: number;
  hechas: number;
  afuera: number;
  salieron: number;
  segundas: number;
  faltantes: number;
  estado: EstadoFase;
  actual: boolean;
  empezada: boolean;
  desde: string | null;
  diasEnFase: number | null;
  devengado: number | null;
  /** Solo en una fase de servicio: lo que se le cobró por la tela y los avíos de lo que faltó y de las segundas, en sus vueltas vivas (ADR-0732). Ya está restado de `devengado`, que nunca baja de cero: si pasa lo que se le debía, la diferencia solo se ve aquí. */
  cobrado: number | null;
  /** Una fase que se MARCA «hecha» con un toque en vez de contar prendas (Ploteo): sus cantidades vienen en 0 y no entra a la cadena de la que depende cada fase (`fn_fase_es_hito`). */
  hito: boolean;
  /** Solo en una fase hito: tiene una marca viva (la fase está `hecha`). */
  marcada: boolean;
  porVariante: FaseVariante[];
};

/** El consumo por talla que devuelve `fn_orden_produccion` ({"S": 1.15, "M": 1.2}) como mapa de números; null si no hay, no es un objeto o ninguna cifra se lee. */
function porTallaLeida(crudo: unknown): Record<string, number> | null {
  if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) return null;
  const pares = Object.entries(crudo as Record<string, unknown>).flatMap(([talla, v]) => (v !== null && v !== "" && Number.isFinite(Number(v)) && Number(v) > 0 ? [[talla, Number(v)] as const] : []));
  return pares.length > 0 ? Object.fromEntries(pares) : null;
}

export type InsumoPagina = {
  id: string;
  insumoId: string;
  nombre: string;
  tipo: "tela" | "avio";
  unidad: string;
  colorCodigo: string | null;
  colorNombre: string | null;
  consumoPorPrenda: number;
  /** Una cifra por talla (talla → metros o unidades), si la orden la declaró así; ausente o nulo = una sola cifra para todas las tallas (ADR-0513). */
  consumoPorTalla?: Record<string, number> | null;
  /** Un complemento de la prenda (forro, otra tela) y no la tela principal de su color (ADR-0563): no cuenta como «la tela del modelo» y se muestra aparte. Un avío siempre es falso: lo es por su tipo. */
  esComplemento: boolean;
  cantidadPlan: number;
  usado: number;
  saldo: number;
  /** Lo que las OTRAS órdenes abiertas del Taller ya reservan de este insumo (su plan menos lo descontado): no está libre para esta orden (`fn_tela_pendiente_de_la_orden`). */
  comprometidoOtras: number;
  /** Lo que viene en camino a este insumo: lo que FALTA RECIBIR de las órdenes de insumos generadas con destino el Taller, sin los pedidos atrasados (`fn_tela_en_camino`, regla de Felipe del 2026-10-16). Cuenta para «alcanza». */
  enCamino: number;
  /** Lo que falta recibir de pedidos cuya fecha de entrega ya pasó: NO cuenta (nadie sabe si llegará) y se muestra aparte. */
  atrasado: number;
  /** Los pedidos de este insumo con lo que falta recibir de cada uno, los que cuentan primero y los atrasados al fondo. */
  pedidos: PedidoDeInsumo[];
};

/** `cantidad` es lo que FALTA RECIBIR de ese pedido (no lo pedido en total); `atrasado`: su fecha estimada de entrega ya pasó. */
export type PedidoDeInsumo = { numeroTexto: string; proveedor: string; cantidad: number; unidad: string; fechaEntrega: string | null; atrasado: boolean };

/** Las órdenes de insumos de una tela como las manda la base (`fn_tela_pendiente_de_la_orden`, `fn_tela_del_taller`). Lo que no se entiende se descarta. */
export function leerPedidosDeInsumo(crudo: unknown): PedidoDeInsumo[] {
  if (!Array.isArray(crudo)) return [];
  return crudo.flatMap((x): PedidoDeInsumo[] => {
    if (!esObjeto(x)) return [];
    const numeroTexto = texto(x.numero_texto);
    const cantidad = numero(x.cantidad);
    if (!numeroTexto || cantidad === null) return [];
    return [{ numeroTexto, proveedor: texto(x.proveedor) ?? "un proveedor", cantidad, unidad: texto(x.unidad) ?? "unidad", fechaEntrega: texto(x.fecha_entrega), atrasado: x.atrasado === true }];
  });
}

/**
 * «OI-000003 · 50 m a Textiles Andinos · llega el vie 23 oct»: un pedido en una línea, con la cantidad que FALTA RECIBIR. Uno atrasado lo dice y avisa que no se cuenta:
 * «OI-000002 · 35 m a Textiles Andinos · debía llegar el sáb 10 oct (atrasado, no lo cuento)».
 */
export function textoDePedido(p: PedidoDeInsumo): string {
  const base = `${p.numeroTexto} · ${cantidadConUnidad(p.cantidad, p.unidad)} a ${p.proveedor}`;
  if (p.atrasado) return `${base}${p.fechaEntrega ? ` · debía llegar el ${diaCorto(p.fechaEntrega)}` : ""} (atrasado, no lo cuento)`;
  return `${base}${p.fechaEntrega ? ` · llega el ${diaCorto(p.fechaEntrega)}` : ""}`;
}

export type CostosPagina = {
  telaEstimado: number;
  aviosEstimado: number;
  telaReal: number;
  aviosReal: number;
  serviciosEstimado: number;
  serviciosDevengado: number;
  totalEstimado: number;
  totalRealHastaHoy: number;
};

export type EventoTiempo = {
  id: string;
  cuando: string;
  quienNombre: string | null;
  tipo: TipoEvento;
  faseClave: FaseClave | null;
  faseNombre: string | null;
  cantidad: number;
  detalle: string | null;
  /** Solo en un avance que todavía se puede deshacer (la misma regla que `deshacer_avance`). */
  avanceId: string | null;
  varianteId: string | null;
  nota: string | null;
  /** Solo en una salida o una vuelta (ADR-0400, actividad 4b): ya la anuló otra anotación. */
  anulada: boolean;
  /** Solo en una salida o una vuelta: se puede anular ahora (la misma regla que `anular_salida` / `anular_vuelta`). */
  anulable: boolean;
  /** Solo en una anulación: qué anuló, y por qué. */
  anula: "salida" | "vuelta" | null;
  motivo: string | null;
  /** Solo en una prenda con falla (ADR-0570): qué pasa con ella. */
  destino: DestinoFalla | null;
  /** Solo en una prenda con falla que todavía se puede deshacer. */
  fallaId: string | null;
  /** Cuándo se anotó, si no fue el mismo día en que pasó (`cuando` es el día real que eligió quien anotó). */
  registradoEn: string | null;
  /** Solo en una vuelta: lo que volvió, para decirlo con su singular («1 segunda», no «1 segundas»). */
  volvieron: { buenas: number; segundas: number; faltantes: number } | null;
};

export type OrdenPagina = {
  orden: {
    id: string;
    numero: number;
    numeroTexto: string;
    estado: EstadoOrden;
    esMuestra: boolean;
    fechaEntrega: string | null;
    nota: string | null;
    creadoEn: string;
    creadoPorNombre: string | null;
    inventariadoEn: string | null;
    /** `ya_estaba`: las prendas ya estaban registradas en una sede; cerrar la orden no las suma al stock ni toca el costo de la prenda. */
    ingresoAlStock: IngresoAlStock;
    /** Lo que la orden dice de sí misma al abrir (ADR-0614): solo datos, ninguno decide nada. */
    motivoOrden: MotivoOrden | null;
    tiendaDestinoId: string | null;
    tiendaDestino: string | null;
    urgente: boolean;
    muestraAprobadaPor: string | null;
    cantidadPlan: number;
    cantidadBuenas: number | null;
    ubicacionId: string;
    ubicacionNombre: string;
    producto: ProductoPagina;
  };
  lineas: LineaPagina[];
  fases: FasePagina[];
  insumos: InsumoPagina[];
  /** `null`: quien mira no ve los costos del Taller (o la base no los mandó). */
  costos: CostosPagina | null;
  lineaDeTiempo: EventoTiempo[];
  /** Las correcciones, eliminaciones, restauraciones y notas de la orden (ADR-0570, actividad 3), de la más reciente a la más vieja. */
  cambios: CambioOrden[];
  /** Los ids de lo anotado que ya tiene su Deshacer (por un cambio o por «Deshacer»): ya no se corrige. */
  deshechos: string[];
  permisos: { puedeOperar: boolean; veCostos: boolean };
  /** El catálogo de procesos (`fn_procesos_produccion`, ADR-0570 actividad 5); si no se pudo leer, el de respaldo. */
  procesos: ReadonlyArray<FaseDelCatalogo>;
};

const esObjeto = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const texto = (x: unknown): string | null => (typeof x === "string" && x.trim() !== "" ? x : null);
function numero(x: unknown): number | null {
  const n = typeof x === "string" && x.trim() !== "" ? Number(x) : x;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}
const entero = (x: unknown, defecto = 0): number => Math.round(numero(x) ?? defecto);
// Una clave de proceso del catálogo (`procesos_produccion`): la base garantiza que existe (llave foránea); acá solo se descarta lo que no tiene forma de clave.
const esClaveDeProceso = (c: string) => /^[a-z][a-z0-9_]{1,39}$/.test(c);
const TIPOS_EVENTO: ReadonlySet<string> = new Set(["apertura", "avance", "deshacer", "salida", "vuelta", "anulacion", "marca", "desmarca", "falla", "falla_deshecha"]);

function leerFase(crudo: unknown): FasePagina | null {
  if (!esObjeto(crudo)) return null;
  const id = texto(crudo.id);
  const clave = texto(crudo.clave);
  if (!id || !clave || !esClaveDeProceso(clave)) return null;
  const estado = crudo.estado === "hecha" || crudo.estado === "en_curso" ? crudo.estado : "pendiente";
  const porVariante = Array.isArray(crudo.por_variante)
    ? crudo.por_variante.flatMap((v): FaseVariante[] => {
        if (!esObjeto(v)) return [];
        const varianteId = texto(v.variante_id);
        if (!varianteId) return [];
        return [
          {
            varianteId,
            plan: numero(v.plan),
            entrada: entero(v.entrada),
            hechas: entero(v.hechas),
            salieron: entero(v.salieron),
            volvieronBuenas: entero(v.volvieron_buenas),
            segundas: entero(v.segundas),
            faltantes: entero(v.faltantes),
            afuera: entero(v.afuera),
            fallasSegundas: entero(v.fallas_segundas),
            fallasPerdidas: entero(v.fallas_perdidas),
          },
        ];
      })
    : [];
  return {
    id,
    clave: clave as FaseClave,
    nombre: texto(crudo.nombre) ?? faseDe(clave).nombre,
    secuencia: entero(crudo.secuencia),
    posicion: crudo.posicion === "pieza" || crudo.posicion === "prenda" ? crudo.posicion : null,
    quien: crudo.quien === "servicio" ? "servicio" : "taller",
    proveedorId: texto(crudo.proveedor_id),
    proveedorNombre: texto(crudo.proveedor_nombre),
    tarifaPrenda: numero(crudo.tarifa_prenda),
    fijoOrden: numero(crudo.fijo_orden) ?? 0,
    cantidadMinima: numero(crudo.cantidad_minima),
    fechaPrometida: texto(crudo.fecha_prometida),
    nota: texto(crudo.nota),
    entrada: entero(crudo.entrada),
    hechas: entero(crudo.hechas),
    afuera: entero(crudo.afuera),
    salieron: entero(crudo.salieron),
    segundas: entero(crudo.segundas),
    faltantes: entero(crudo.faltantes),
    estado,
    actual: crudo.actual === true,
    empezada: crudo.empezada === true,
    desde: texto(crudo.desde),
    diasEnFase: numero(crudo.dias_en_fase),
    devengado: numero(crudo.devengado),
    cobrado: numero(crudo.cobrado),
    hito: crudo.hito === true,
    marcada: crudo.marcada === true,
    porVariante,
  };
}

function leerEvento(crudo: unknown): EventoTiempo | null {
  if (!esObjeto(crudo)) return null;
  const tipo = texto(crudo.tipo);
  const cuando = texto(crudo.cuando);
  if (!tipo || !TIPOS_EVENTO.has(tipo) || !cuando) return null;
  const faseClave = texto(crudo.fase_clave);
  return {
    id: texto(crudo.id) ?? `${tipo}-${cuando}`,
    cuando,
    quienNombre: texto(crudo.quien_nombre),
    tipo: tipo as TipoEvento,
    faseClave: faseClave && esClaveDeProceso(faseClave) ? (faseClave as FaseClave) : null,
    faseNombre: texto(crudo.fase_nombre),
    cantidad: entero(crudo.cantidad),
    detalle: texto(crudo.detalle),
    avanceId: texto(crudo.avance_id),
    varianteId: texto(crudo.variante_id),
    nota: texto(crudo.nota),
    anulada: crudo.anulada === true,
    anulable: crudo.anulable === true,
    anula: crudo.anula === "salida" || crudo.anula === "vuelta" ? crudo.anula : null,
    motivo: texto(crudo.motivo),
    destino: crudo.destino === "segunda" || crudo.destino === "perdida" || crudo.destino === "arreglo" ? crudo.destino : null,
    fallaId: texto(crudo.falla_id),
    registradoEn: texto(crudo.registrado_en),
    volvieron: tipo === "vuelta" ? { buenas: entero(crudo.buenas), segundas: entero(crudo.segundas), faltantes: entero(crudo.faltantes) } : null,
  };
}

const idsDe = (x: unknown): string[] => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : []);

function leerTermineGuardado(crudo: unknown): TermineGuardado | null {
  if (!esObjeto(crudo)) return null;
  const filas = (x: unknown) => (Array.isArray(x) ? x.filter(esObjeto) : []);
  return {
    buenas: filas(crudo.buenas).flatMap((b) => {
      const varianteId = texto(b.variante_id);
      return varianteId ? [{ varianteId, cantidad: entero(b.cantidad) }] : [];
    }),
    fallas: filas(crudo.fallas).flatMap((f) => {
      const varianteId = texto(f.variante_id);
      const destino = f.destino === "segunda" || f.destino === "perdida" || f.destino === "arreglo" ? f.destino : null;
      return varianteId && destino ? [{ varianteId, destino, cantidad: entero(f.cantidad), motivo: texto(f.motivo) ?? "" }] : [];
    }),
    hecho: texto(crudo.hecho),
    nota: texto(crudo.nota),
  };
}

function leerCambio(crudo: unknown): CambioOrden | null {
  if (!esObjeto(crudo)) return null;
  const id = texto(crudo.id);
  const cuando = texto(crudo.cuando);
  const accion = crudo.accion;
  if (!id || !cuando || (accion !== "corregir" && accion !== "eliminar" && accion !== "restaurar" && accion !== "nota" && accion !== "plan" && accion !== "datos" && accion !== "sin_tela" && accion !== "tipo" && accion !== "paso_tarde")) return null;
  const faseClave = texto(crudo.fase_clave);
  // Un cambio de tipo no guarda un «Terminé»: su antes y su después son `{ es_muestra }` y se leen aparte, no como buenas y fallas.
  const esTipo = accion === "tipo" || accion === "plan" || accion === "datos";
  // Un paso agregado tarde guarda otra cosa en `despues` (quién lo hizo y cuántas prendas), no un «Terminé».
  const tarde = accion === "paso_tarde";
  return {
    id,
    accion,
    objeto: crudo.objeto === "termine" || crudo.objeto === "marca" ? crudo.objeto : null,
    faseClave: faseClave && esClaveDeProceso(faseClave) ? (faseClave as FaseClave) : null,
    faseNombre: texto(crudo.fase_nombre),
    quitaIds: idsDe(crudo.quita_ids),
    poneIds: idsDe(crudo.pone_ids),
    deshaceIds: idsDe(crudo.deshace_ids),
    antes: esTipo || tarde ? null : leerTermineGuardado(crudo.antes),
    despues: esTipo || tarde ? null : leerTermineGuardado(crudo.despues),
    texto: texto(crudo.texto) ?? "",
    tarde: tarde && esObjeto(crudo.despues)
      ? {
          prendas: entero(crudo.despues.prendas),
          quien: crudo.despues.quien === "servicio" ? "servicio" : "taller",
          proveedorNombre: texto(crudo.despues.proveedor_nombre),
          hecho: texto(crudo.despues.hecho),
        }
      : null,
    pasoAMuestra: esTipo && esObjeto(crudo.despues) && typeof crudo.despues.es_muestra === "boolean" ? crudo.despues.es_muestra : null,
    restaurado: crudo.restaurado === true,
    quienNombre: texto(crudo.quien_nombre),
    cuando,
  };
}

/**
 * La respuesta de `fn_orden_produccion` leída. `null` si no hay orden (la base responde NULL cuando no existe o no se puede leer) o si lo recibido no se parece a una
 * orden: la página dice «no encontramos esa orden» o «no se pudo leer», nunca dibuja a medias. Lo suelto (una fase con una clave desconocida, un evento roto) se descarta.
 */
export function leerOrdenPagina(crudo: unknown): OrdenPagina | null {
  if (!esObjeto(crudo) || !esObjeto(crudo.orden)) return null;
  const o = crudo.orden;
  const id = texto(o.id);
  const numeroOrden = numero(o.numero);
  const p = esObjeto(o.producto) ? o.producto : null;
  const productoId = p ? texto(p.id) : null;
  if (!id || numeroOrden === null || !p || !productoId) return null;
  const estado: EstadoOrden = o.estado === "terminada" || o.estado === "anulada" ? o.estado : "en_proceso";
  const cat = esObjeto(p.categoria) ? p.categoria : null;
  const permisos = esObjeto(crudo.permisos) ? crudo.permisos : {};
  const costos = esObjeto(crudo.costos) ? crudo.costos : null;
  const lista = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
  // Lo que otras órdenes reservan de cada tela y lo pedido (`tela_pendiente`, ADR-0400 actividad 7): opcional. Sin ello, «alcanza» se mide contra todo el estante, como antes.
  const pendientes = new Map<string, { comprometidoOtras: number; enCamino: number; atrasado: number; pedidos: PedidoDeInsumo[] }>();
  for (const t of lista(crudo.tela_pendiente)) {
    if (!esObjeto(t)) continue;
    const insumoId = texto(t.insumo_id);
    if (!insumoId) continue;
    pendientes.set(insumoId, {
      comprometidoOtras: Math.max(numero(t.comprometido_otras) ?? 0, 0),
      enCamino: Math.max(numero(t.en_camino) ?? 0, 0),
      atrasado: Math.max(numero(t.atrasado) ?? 0, 0),
      pedidos: leerPedidosDeInsumo(t.pedidos),
    });
  }
  return {
    orden: {
      id,
      numero: Math.round(numeroOrden),
      numeroTexto: texto(o.numero_texto) ?? `OP-${String(Math.round(numeroOrden)).padStart(6, "0")}`,
      estado,
      esMuestra: o.es_muestra === true,
      motivoOrden: o.motivo_orden === "reposicion" || o.motivo_orden === "novedad" ? o.motivo_orden : null,
      tiendaDestinoId: texto(o.tienda_destino_id),
      tiendaDestino: texto(o.tienda_destino),
      urgente: o.urgente === true,
      muestraAprobadaPor: texto(o.muestra_aprobada_por),
      fechaEntrega: texto(o.fecha_entrega),
      nota: texto(o.nota),
      creadoEn: texto(o.created_at) ?? "",
      creadoPorNombre: texto(o.creado_por_nombre),
      inventariadoEn: texto(o.inventariado_at),
      ingresoAlStock: o.ingreso_al_stock === "ya_estaba" ? "ya_estaba" : "movimiento",
      cantidadPlan: entero(o.cantidad_plan),
      cantidadBuenas: numero(o.cantidad_buenas),
      ubicacionId: texto(o.ubicacion_id) ?? "",
      ubicacionNombre: texto(o.ubicacion_nombre) ?? "Taller",
      producto: {
        id: productoId,
        referencia: texto(p.referencia) ?? "Sin nombre",
        codigo: texto(p.codigo),
        categoria: cat ? { nombre: texto(cat.nombre), prefijo: texto(cat.prefijo), familia: texto(cat.familia) } : null,
        tejidoNombre: texto(p.tejido_nombre),
        precio: numero(p.precio),
      },
    },
    lineas: lista(crudo.lineas).flatMap((l): LineaPagina[] => {
      if (!esObjeto(l)) return [];
      const varianteId = texto(l.variante_id);
      if (!varianteId) return [];
      return [{ varianteId, codigo: texto(l.codigo) ?? texto(l.sku), talla: texto(l.talla), colorCodigo: texto(l.color_codigo), colorNombre: texto(l.color_nombre), colorHex: texto(l.color_hex), cantidadPlan: entero(l.cantidad_plan), cantidadBuenas: numero(l.cantidad_buenas) }];
    }),
    fases: lista(crudo.fases)
      .map(leerFase)
      .filter((f): f is FasePagina => f !== null)
      .sort((a, b) => a.secuencia - b.secuencia),
    insumos: lista(crudo.insumos).flatMap((i): InsumoPagina[] => {
      if (!esObjeto(i)) return [];
      const idInsumo = texto(i.id);
      const insumoId = texto(i.insumo_id);
      if (!idInsumo || !insumoId) return [];
      const pendiente = pendientes.get(insumoId);
      return [{ id: idInsumo, insumoId, nombre: texto(i.nombre) ?? "Insumo", tipo: i.tipo === "avio" ? "avio" : "tela", unidad: texto(i.unidad) ?? "unidad", colorCodigo: texto(i.color_codigo), colorNombre: texto(i.color_nombre), consumoPorPrenda: numero(i.consumo_por_prenda) ?? 0, consumoPorTalla: porTallaLeida(i.consumo_por_talla), esComplemento: i.tipo !== "avio" && i.es_complemento === true, cantidadPlan: numero(i.cantidad_plan) ?? 0, usado: numero(i.usado) ?? 0, saldo: numero(i.saldo) ?? 0, comprometidoOtras: pendiente?.comprometidoOtras ?? 0, enCamino: pendiente?.enCamino ?? 0, atrasado: pendiente?.atrasado ?? 0, pedidos: pendiente?.pedidos ?? [] }];
    }),
    costos: costos
      ? {
          telaEstimado: numero(costos.tela_estimado) ?? 0,
          aviosEstimado: numero(costos.avios_estimado) ?? 0,
          telaReal: numero(costos.tela_real) ?? 0,
          aviosReal: numero(costos.avios_real) ?? 0,
          serviciosEstimado: numero(costos.servicios_estimado) ?? 0,
          serviciosDevengado: numero(costos.servicios_devengado) ?? 0,
          totalEstimado: numero(costos.total_estimado) ?? 0,
          totalRealHastaHoy: numero(costos.total_real_hasta_hoy) ?? 0,
        }
      : null,
    lineaDeTiempo: lista(crudo.linea_de_tiempo)
      .map(leerEvento)
      .filter((e): e is EventoTiempo => e !== null),
    cambios: lista(crudo.cambios)
      .map(leerCambio)
      .filter((c): c is CambioOrden => c !== null),
    deshechos: lista(crudo.deshechos).flatMap((x) => (typeof x === "string" ? [x] : [])),
    permisos: { puedeOperar: permisos.puede_operar === true, veCostos: permisos.ve_costos === true && costos !== null },
    procesos: leerProcesos(crudo.procesos) ?? FASES,
  };
}

/** El número de la URL: «OP-000067», «op-67» o «67» → 67. Cualquier otra cosa → `null` (la página dice que no la encontró, sin consultar nada). */
export function numeroDeOrdenEnUrl(segmento: string): number | null {
  let limpio: string;
  try {
    limpio = decodeURIComponent(segmento).trim();
  } catch {
    return null; // un `%` suelto en la URL: no es una orden
  }
  const m = /^(?:OP-?)?0*(\d{1,9})$/i.exec(limpio);
  if (!m) return null;
  const n = Number(m[1]);
  return n > 0 ? n : null;
}

// ---------- Fechas y cantidades, en palabras de tienda ----------

const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function partesDeFecha(iso: string): { dia: number; mes: number; semana: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  const f = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return { dia: f.getUTCDate(), mes: f.getUTCMonth(), semana: f.getUTCDay() };
}

/** «vie 23 oct» de una fecha `aaaa-mm-dd`. */
export function diaCorto(iso: string): string {
  const p = partesDeFecha(iso);
  return p ? `${DIAS_CORTOS[p.semana]} ${p.dia} ${MESES_CORTOS[p.mes]}` : iso;
}

/** El día de calendario de Lima (`aaaa-mm-dd`) de un instante; Lima va cinco horas detrás de UTC todo el año. */
export function fechaLimaDe(instante: string): string {
  const t = Date.parse(instante);
  return Number.isNaN(t) ? instante.slice(0, 10) : new Date(t - 5 * 3600 * 1000).toISOString().slice(0, 10);
}

/** «10:12» de un instante, en hora de Lima. */
export function horaLima(instante: string): string {
  const t = Date.parse(instante);
  if (Number.isNaN(t)) return "";
  const d = new Date(t - 5 * 3600 * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

const cuantas = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const dias = (n: number) => cuantas(n, "día", "días");

/** «negro y caqui», «28, 30 y 32». */
function conY(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/** Cantidad con su unidad corta: «72 m», «96 und». */
export function cantidadConUnidad(n: number, unidad: string): string {
  const corta: Record<string, string> = { metro: "m", unidad: "und", kilo: "kg", cono: "conos", par: "pares", docena: "doc" };
  const redondeado = Math.round(n * 100) / 100;
  return `${redondeado.toLocaleString("es-PE", { maximumFractionDigits: 2 })} ${corta[unidad] ?? unidad}`;
}

const monto = (n: number) => n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------- La ficha ----------

/** «Pantalón Lía · 48 prendas · entrega vie 23 oct»: la frase de la cabecera. */
export function fraseDeLaOrden(o: OrdenPagina["orden"]): string {
  const cuantasPrendas = cuantas(o.estado === "terminada" && o.cantidadBuenas !== null ? o.cantidadBuenas : o.cantidadPlan, "prenda", "prendas");
  const entrega = o.fechaEntrega ? `entrega ${diaCorto(o.fechaEntrega)}` : "sin fecha de entrega";
  return `${o.esMuestra ? "Muestra de " : ""}${o.producto.referencia} · ${cuantasPrendas} · ${entrega}`;
}

/** «negro y caqui · tallas 28, 30 y 32», o `null` si la orden no tiene líneas. */
export function textoColoresYTallas(lineas: readonly LineaPagina[]): string | null {
  const colores = [...new Set(lineas.flatMap((l) => (l.colorNombre ? [l.colorNombre.toLocaleLowerCase("es")] : [])))];
  const tallas = [...new Set(lineas.flatMap((l) => (l.talla ? [l.talla] : [])))].sort(compararTallas);
  const partes = [colores.length > 0 ? conY(colores) : null, tallas.length > 0 ? `${tallas.length === 1 ? "talla" : "tallas"} ${conY(tallas)}` : null].filter((p): p is string => p !== null);
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** «Abierta el martes 13 por Felipe». */
export function textoApertura(o: OrdenPagina["orden"]): string {
  const dia = fechaLimaDe(o.creadoEn);
  const p = partesDeFecha(dia);
  const cuando = p ? `el ${DIAS_LARGOS[p.semana]} ${p.dia}` : "";
  return `Abierta ${cuando}${o.creadoPorNombre ? ` por ${o.creadoPorNombre}` : ""}`.replace(/\s+/g, " ").trim();
}

/** El precio de venta de la ficha: «se vende a S/ 129.00», o `null` si el modelo todavía no tiene precio. */
export function textoSeVende(precio: number | null): string | null {
  return precio !== null && precio > 0 ? `se vende a ${soles(precio)}` : null;
}

export type EstadoDeLaOrden = { texto: string; tono: "pizarra" | "verde" | "neutro" | "ambar" };

/** Dónde está la orden, en un chip: «En costura · afuera», «Lista para guardar», «Guardada en el Taller», «Anulada» (ADR-0730: «stock» se leía como «mandar a una sede»). */
export function estadoDeLaOrden(o: OrdenPagina["orden"], fases: readonly FasePagina[]): EstadoDeLaOrden {
  if (o.estado === "anulada") return { texto: "Anulada", tono: "neutro" };
  if (o.estado === "terminada") return { texto: "Guardada en el Taller", tono: "verde" };
  if (todasLasQueCuentanHechas(fases)) return { texto: "Lista para guardar", tono: "verde" };
  const actual = fases.find((f) => f.actual) ?? null;
  if (!actual) return { texto: "En proceso", tono: "pizarra" };
  return { texto: `En ${actual.nombre.toLocaleLowerCase("es")}${actual.quien === "servicio" ? " · afuera" : ""}`, tono: "pizarra" };
}

// ---------- Las cifras de la cabecera ----------

export type CifrasDeLaOrden = {
  prendas: { valor: number; etiqueta: string; aparte: string | null };
  entrega: { valor: number | null; etiqueta: string; nota: string | null; atrasada: boolean };
  costo: { valor: number; nota: string; etiqueta: string } | null;
};

/** Prendas · Entrega · Costo hasta hoy (solo si ve los costos). `hoy` es `aaaa-mm-dd` de Lima. */
export function cifrasDeLaOrden(p: OrdenPagina, hoy: string): CifrasDeLaOrden {
  const o = p.orden;
  const colores = new Map<string, number>();
  for (const l of p.lineas) if (l.colorNombre) colores.set(l.colorNombre.toLocaleLowerCase("es"), (colores.get(l.colorNombre.toLocaleLowerCase("es")) ?? 0) + l.cantidadPlan);
  const aparte = colores.size > 1 ? [...colores].map(([c, n]) => `${n} ${c}`).join(" · ") : null;
  let entrega: CifrasDeLaOrden["entrega"];
  if (!o.fechaEntrega) entrega = { valor: null, etiqueta: "Entrega · sin fecha", nota: null, atrasada: false };
  else {
    const faltan = diasEntreFechas(hoy, o.fechaEntrega);
    const abierta = o.estado === "en_proceso";
    if (!abierta) entrega = { valor: null, etiqueta: `Entrega · ${diaCorto(o.fechaEntrega)}`, nota: null, atrasada: false };
    else if (faltan < 0) entrega = { valor: -faltan, etiqueta: `Atrasada · era el ${diaCorto(o.fechaEntrega)}`, nota: faltan === -1 ? "día" : "días", atrasada: true };
    else if (faltan === 0) entrega = { valor: 0, etiqueta: `Entrega hoy · ${diaCorto(o.fechaEntrega)}`, nota: "hoy", atrasada: false };
    else entrega = { valor: faltan, etiqueta: `Para el ${diaCorto(o.fechaEntrega)}`, nota: faltan === 1 ? "día" : "días", atrasada: false };
  }
  return {
    prendas: { valor: o.estado === "terminada" && o.cantidadBuenas !== null ? o.cantidadBuenas : o.cantidadPlan, etiqueta: o.estado === "terminada" ? "Prendas buenas" : "Prendas", aparte },
    entrega,
    // El costo real sale del libro de insumos (lo descontado del estante): mientras nadie anote lo que se usó, la tela cuenta 0 y la cifra queda corta frente al estimado.
    // La etiqueta lo dice para que no parezca un error de cálculo.
    costo:
      p.permisos.veCostos && p.costos
        ? {
            valor: p.costos.totalRealHastaHoy,
            nota: `de ${soles(p.costos.totalEstimado)}`,
            etiqueta: p.costos.telaEstimado > 0 && p.costos.telaReal <= 0 ? "Costo hasta hoy · sin la tela" : "Costo hasta hoy",
          }
        : null,
  };
}

// ---------- Las fases ----------

/**
 * ¿Terminaron todas las fases que cuentan prendas? Una fase que se MARCA (Ploteo) no bloquea el paso al stock aunque nadie la marcó: la base solo mira lo terminado en la
 * ÚLTIMA fase (`cerrar_produccion`), y un modelo que se repite no vuelve a plotear. Es la misma regla de «Lista para guardar» en la página y en la lista.
 */
export function todasLasQueCuentanHechas(fases: readonly FasePagina[]): boolean {
  const cuentan = fases.filter((f) => !f.hito);
  return cuentan.length > 0 && cuentan.every((f) => f.estado === "hecha");
}

/** La fase de antes que SÍ cuenta prendas (la que le da lo que entra), saltando las que se marcan: `null` en la primera. Es `fn_produccion_fase_anterior`. */
export function previaQueCuenta(fases: readonly FasePagina[], indice: number): FasePagina | null {
  for (let i = indice - 1; i >= 0; i--) if (!fases[i].hito) return fases[i];
  return null;
}

/** Sale afuera pero todavía no se sabe con quién (ADR-0551 pendiente de registrar): un servicio sin proveedor. Puede llevar su costo, que se devenga igual; sin costo, no suma nada hasta que se registre. */
export function esPendienteDeRegistrar(f: Pick<FasePagina, "quien" | "proveedorId">): boolean {
  return f.quien === "servicio" && f.proveedorId === null;
}

/** Quién la hace, en una palabra: «Taller», el nombre del servicio o «Pendiente de registrar». */
export function quienDeFase(f: FasePagina): string {
  if (f.quien !== "servicio") return "Taller";
  return f.proveedorNombre ?? (esPendienteDeRegistrar(f) ? "Pendiente de registrar" : "Un servicio");
}

/** Las fases que salieron afuera sin registrar quién, en el orden de la ruta (con o sin costo escrito). */
export function fasesSinRegistrar(fases: readonly FasePagina[]): FasePagina[] {
  return fases.filter(esPendienteDeRegistrar);
}

/** ¿Una fase pendiente lleva costo escrito (tarifa por prenda o fijo por orden)? Con costo se devenga como cualquier servicio (ADR-0551); sin él no suma nada hasta que se escriba o se registre. */
export function pendienteConCosto(f: Pick<FasePagina, "tarifaPrenda" | "fijoOrden">): boolean {
  return (f.tarifaPrenda ?? 0) > 0 || f.fijoOrden > 0;
}

/** La primera fase que CUENTA prendas (Corte; una fase que se marca, como Ploteo, no cuenta): su tope es el plan más 3 prendas por talla y color (ADR-0614), y para «lo que falta» se cuenta contra el plan. */
export function esPrimeraFase(f: FasePagina, fases: readonly FasePagina[]): boolean {
  if (f.hito) return false;
  return fases.every((otra) => otra.hito || otra.secuencia >= f.secuencia);
}

/**
 * Lo que falta terminar en una fase del Taller, por talla y color (solo las que faltan algo): en la primera fase, el plan menos lo ya cortado; en las demás, lo que entró de la
 * fase anterior menos lo ya terminado. Las segundas y las perdidas de «Terminé» ya no faltan (ADR-0570); un arreglo sí sigue faltando. Es el valor de fábrica de «Terminé»: un clic
 * y están todas. Nunca pasa de lo que `anotar_termine` acepta.
 */
export function cantidadesQueFaltan(f: FasePagina, fases: readonly FasePagina[]): Record<string, number> {
  const primera = esPrimeraFase(f, fases);
  const salida: Record<string, number> = {};
  for (const v of f.porVariante) {
    const tope = primera ? (v.plan ?? v.entrada) : v.entrada;
    const falta = Math.max(tope - v.hechas - v.fallasSegundas - v.fallasPerdidas, 0);
    if (falta > 0) salida[v.varianteId] = falta;
  }
  return salida;
}

/** Cuánto es lo que falta terminar en una fase del Taller (la suma de `cantidadesQueFaltan`). */
export function faltaTerminar(f: FasePagina, fases: readonly FasePagina[]): number {
  return Object.values(cantidadesQueFaltan(f, fases)).reduce((a, b) => a + b, 0);
}

/** Lo que todavía se puede mandar a un servicio: lo que entró a esa fase menos lo que ya salió. */
export function porMandar(f: FasePagina): number {
  return Math.max(f.entrada - f.salieron, 0);
}

export type AccionFase = "terminar" | "salida" | "vuelta" | "marcar" | "desmarcar";

/**
 * Las acciones que ofrece una fase: «Terminé N» en el Taller; «Salida» si queda algo por mandar y «Vuelta» si hay prendas afuera, en un servicio; en una fase que se marca
 * (Ploteo), «marcar» como hecha o, ya marcada, «desmarcar» (quitar la marca, con motivo): esa SOLO a un líder (ADR-0586 act. 2; la base repite: `marca_solo_lider`). Ninguna si no
 * se puede operar.
 */
export function accionesDeFase(f: FasePagina, p: Pick<OrdenPagina, "orden" | "permisos" | "fases">, { esLider = false }: { esLider?: boolean } = {}): AccionFase[] {
  if (!p.permisos.puedeOperar || p.orden.estado !== "en_proceso") return [];
  if (f.hito) return f.marcada ? (esLider ? ["desmarcar"] : []) : ["marcar"];
  if (f.estado === "hecha") return [];
  if (f.quien === "taller") return faltaTerminar(f, p.fases) > 0 ? ["terminar"] : [];
  const acciones: AccionFase[] = [];
  if (porMandar(f) > 0) acciones.push("salida");
  if (f.afuera > 0) acciones.push("vuelta");
  return acciones;
}

/** ADR-0586 act. 2: la marca viva de una fase que se marca (Ploteo), para quitarla desde el paso: la más reciente que nadie deshizo (la misma que la historia deja con su lápiz). */
export function marcaVivaDeFase(f: FasePagina, p: Pick<OrdenPagina, "lineaDeTiempo" | "deshechos">): string | null {
  if (!f.hito || !f.marcada) return null;
  const deshechos = new Set(p.deshechos);
  const vivas = p.lineaDeTiempo.filter((e) => e.tipo === "marca" && e.faseClave === f.clave && !deshechos.has(e.id));
  return vivas.sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando))[0]?.id ?? null;
}

/** ADR-0586 act. 2: a quien opera pero no es líder, el paso marcado le dice cómo se arregla una marca equivocada (no busca un botón que no está). `null`: no hace falta decirlo. */
export function avisoMarcaSoloLider(f: FasePagina, p: Pick<OrdenPagina, "orden" | "permisos">, { esLider = false }: { esLider?: boolean } = {}): string | null {
  if (esLider || !f.hito || !f.marcada || !p.permisos.puedeOperar || p.orden.estado !== "en_proceso") return null;
  return "Si se marcó por error, un líder puede quitar la marca.";
}

export type Siguiente = { fase: FasePagina | null; accion: AccionFase | "pasar_al_stock" | "nada" };

/** Qué sigue en la orden: la fase actual y lo que le toca (terminar, mandar, recibir), o pasar al stock cuando las tres terminaron. */
export function queSigue(fases: readonly FasePagina[], estado: EstadoOrden): Siguiente {
  if (estado !== "en_proceso" || fases.length === 0) return { fase: null, accion: "nada" };
  if (todasLasQueCuentanHechas(fases)) return { fase: fases[fases.length - 1], accion: "pasar_al_stock" };
  const actual = fases.find((f) => f.actual) ?? null;
  if (!actual) return { fase: null, accion: "nada" };
  if (actual.hito) return { fase: actual, accion: "marcar" };
  if (actual.quien === "taller") return { fase: actual, accion: faltaTerminar(actual, fases) > 0 ? "terminar" : "nada" };
  if (actual.afuera > 0) return { fase: actual, accion: "vuelta" };
  return { fase: actual, accion: porMandar(actual) > 0 ? "salida" : "nada" };
}

/**
 * ¿El paso abierto de la ruta ofrece «Guardar en el almacén del Taller»? Sí en el ÚLTIMO paso, apenas todas las fases que cuentan terminaron y para quien puede operar la orden
 * (ADR-0730, decisión 2: «se ofrece en el momento en que alguien del Taller marca el último paso»). Es el mismo momento en que la cabecera muestra el botón (`queSigue`).
 */
export function ofreceGuardarEnElPaso(fase: Pick<FasePagina, "id">, p: Pick<OrdenPagina, "fases" | "orden" | "permisos">): boolean {
  if (!p.permisos.puedeOperar) return false;
  const sigue = queSigue(p.fases, p.orden.estado);
  return sigue.accion === "pasar_al_stock" && sigue.fase?.id === fase.id;
}

/** Lo que sigue, dicho como una frase: «Sigue: terminar el corte (faltan 30)». `null` si no hay nada que decir. */
export function textoQueSigue(s: Siguiente, fases: readonly FasePagina[]): string | null {
  if (s.accion === "pasar_al_stock") return "Sigue: guardar las prendas en el almacén del Taller.";
  if (!s.fase) return null;
  const fase = s.fase.nombre.toLocaleLowerCase("es");
  switch (s.accion) {
    case "marcar":
      return `Sigue: marcar ${fase} como hecho.`;
    case "terminar":
      return `Sigue: terminar ${fase} (faltan ${faltaTerminar(s.fase, fases)}).`;
    case "salida":
      return `Sigue: mandar ${fase} a ${quienDeFase(s.fase)} (${cuantas(porMandar(s.fase), "prenda lista", "prendas listas")}).`;
    case "vuelta":
      return `Sigue: recibir ${fase} de ${quienDeFase(s.fase)} (${s.fase.afuera} afuera).`;
    default:
      return null;
  }
}

/** ¿Se puede cambiar quién hace esta fase? Solo mientras no empezó y la orden sigue en proceso (la base lo exige: `fase_empezada`, `orden_cerrada`). */
export function puedeCambiarQuien(f: FasePagina, p: Pick<OrdenPagina, "orden" | "permisos">): boolean {
  return p.permisos.puedeOperar && p.orden.estado === "en_proceso" && !f.empezada && f.estado !== "hecha";
}

/** ¿Se puede registrar quién hizo esta fase? Una fase pendiente, en cualquier momento (aunque ya empezó, y aunque la orden ya pasó al stock: ADR-0614), salvo en una orden anulada (la base: `fase_no_pendiente`, `orden_cerrada`). */
export function puedeRegistrarQuien(f: FasePagina, p: Pick<OrdenPagina, "orden" | "permisos">): boolean {
  return p.permisos.puedeOperar && p.orden.estado !== "anulada" && esPendienteDeRegistrar(f);
}

/**
 * ¿Se ofrece «Quitar este paso»? Solo un paso OPCIONAL (no de la espina de su ruta), mientras no empezó y la orden sigue en proceso y quien mira puede operar. La base repite las tres
 * cosas (`quitar_paso_orden`: `fase_empezada`, `orden_cerrada`, `paso_fijo`) y manda: esto solo evita ofrecer un botón que ya se sabe que va a rechazar.
 */
export function puedeQuitarPaso(f: FasePagina, p: Pick<OrdenPagina, "orden" | "permisos" | "procesos">): boolean {
  return puedeCambiarQuien(f, p) && !faseDe(f.clave, p.procesos).siempre;
}

/** `tarde`: el paso va antes de uno que ya avanzó (ADR-0586). Solo un líder lo agrega, y entra con las prendas que ya pasaron por él (`prendas`: las que el paso siguiente ya usó). */
export type PasoAgregable = { clave: FaseClave; nombre: string; ayuda: string; lugar: number; quienSugerido: Quien; tarde: { antesDe: string; prendas: number } | null };
/** `yaEmpezo` es el paso de DESPUÉS que lo frena («Planchado»): la lista del combo lo dice corto, `porQue` lo dice completo. */
export type PasoNoAgregable = { clave: FaseClave; nombre: string; porQue: string; yaEmpezo: string };

/**
 * Las prendas que YA PASARON por un paso que entra en `lugar`: las que el paso siguiente que cuenta prendas ya usó (sus buenas y sus fallas que no se arreglan, o lo que salió a su
 * servicio). Es lo que `agregar_paso_tarde` da por hecho (ADR-0586): lo que todavía no llegó al paso siguiente no se sabe si pasó, y se anota cuando se haga.
 */
export function prendasQueYaPasaron(fases: ReadonlyArray<Pick<FasePagina, "secuencia" | "hito" | "hechas" | "segundas" | "faltantes" | "salieron">>, lugar: number): number {
  const siguiente = fases.filter((f) => f.secuencia > lugar && !f.hito).sort((a, b) => a.secuencia - b.secuencia)[0];
  return siguiente ? Math.max(siguiente.hechas + siguiente.segundas + siguiente.faltantes, siguiente.salieron, 0) : 0;
}

/** Lo que la hoja «Agregar un paso» dice de un paso que entra tarde: con cuántas prendas entra hecho y qué pasa con las demás (ADR-0586). */
export function avisoDePasoTarde(nombre: string, tarde: { antesDe: string; prendas: number }): string {
  if (tarde.prendas === 0) return `${tarde.antesDe} tiene algo anotado, pero ninguna prenda llegó ahí: ${nombre} entra vacío y se anota cuando se haga. Queda en la historia con tu motivo.`;
  const cuantas_ = tarde.prendas === 1 ? "la prenda que ya está" : `las ${tarde.prendas} prendas que ya están`;
  return `${nombre} entra hecho con ${cuantas_} en ${tarde.antesDe}. Lo que falte se anota cuando se haga. Queda en la historia con tu motivo.`;
}

/** El paso agregado tarde de esta fase, si lo fue (ADR-0586): de ahí salen su marca «Agregado tarde» y su motivo. */
export function pasoAgregadoTarde(fase: Pick<FasePagina, "clave">, cambios: readonly CambioOrden[]): CambioOrden | undefined {
  return cambios.find((c) => c.accion === "paso_tarde" && c.faseClave === fase.clave);
}

/**
 * El primer paso de la ruta que va DESPUÉS de `lugar` y ya tiene algo anotado: lo que frena a la base con `paso_despues_empezado`. Como la base, cuenta también lo anotado y deshecho
 * (un evento suyo en la línea de tiempo): un paso deshecho entero ya no «empezó», pero la base igual lo frena (ADR-0566, regla 3), y sin esto la pantalla mandaba a un camino cerrado.
 */
export function pasoPosteriorEmpezado(
  fases: ReadonlyArray<Pick<FasePagina, "secuencia" | "empezada" | "estado" | "nombre" | "clave">>,
  lugar: number,
  linea: ReadonlyArray<Pick<EventoTiempo, "faseClave">> = []
): { nombre: string } | undefined {
  const empezo = yaEmpezo(linea);
  return [...fases].sort((a, b) => a.secuencia - b.secuencia).find((f) => f.secuencia > lugar && empezo(f));
}

/** Si un paso ya «empezó» para la base: tiene algo anotado, está hecho o tuvo algo anotado y deshecho (un evento suyo en la línea de tiempo). */
function yaEmpezo(linea: ReadonlyArray<Pick<EventoTiempo, "faseClave">>) {
  const conHistoria = new Set(linea.map((e) => e.faseClave).filter((c): c is FaseClave => c !== null));
  return (f: Pick<FasePagina, "empezada" | "estado" | "clave">) => f.empezada || f.estado === "hecha" || conHistoria.has(f.clave);
}

/**
 * «Va después de», de fábrica, en «Otro proceso…» (caos #5, 2026-12-03): Costura, como en el catálogo (`despuesDeEnLaRuta`), salvo que un paso de después ya empezó; entonces, el último paso
 * que empezó, que es el primer lugar que la base acepta (`paso_despues_empezado`). Antes venía en Costura también en la OP-379 (Acabado hecho), y la hoja nacía frenada.
 */
export function despuesDeParaOtro(
  fases: ReadonlyArray<Pick<FasePagina, "secuencia" | "empezada" | "estado" | "nombre" | "clave">>,
  linea: ReadonlyArray<Pick<EventoTiempo, "faseClave">> = []
): FaseClave {
  const deFabrica = despuesDeEnLaRuta(fases);
  const lugar = (fases.find((f) => f.clave === deFabrica)?.secuencia ?? 0) + 0.5;
  if (!pasoPosteriorEmpezado(fases, lugar, linea)) return deFabrica;
  const empezo = yaEmpezo(linea);
  return [...fases].sort((a, b) => a.secuencia - b.secuencia).filter(empezo).at(-1)?.clave ?? deFabrica;
}

/**
 * Lo que la hoja «Agregar un paso» dice de los pasos que NO se pueden agregar, en una frase («Ojales y botones y Pegar cierre ya no entran: Planchado ya empezó y irían antes»), o `null` si no hay.
 * Existe porque un líder siempre ve «+ Agregar un paso» (puede dar de alta «Otro proceso…»): sin esto, un paso bloqueado desaparecía del combo sin decir por qué.
 */
export function textoDePasosBloqueados(bloqueados: ReadonlyArray<Pick<PasoNoAgregable, "nombre" | "yaEmpezo">>): string | null {
  if (bloqueados.length === 0) return null;
  const empezaron = [...new Set(bloqueados.map((b) => b.yaEmpezo))];
  return `${listaDicha(bloqueados.map((b) => b.nombre))} ya no ${bloqueados.length === 1 ? "entra" : "entran"}: ${listaDicha(empezaron)} ya ${empezaron.length === 1 ? "empezó" : "empezaron"} y ${bloqueados.length === 1 ? "iría" : "irían"} antes.`;
}

/**
 * Por qué un proceso del catálogo no entra a «Qué paso» de «Agregar un paso», o `null` si entra (mientras tenga lugar en la ruta). Es la regla de `pasosAgregables` y la del botón de
 * «Existe también» (`salidaDelExistente`): una sola, para que el botón no diga algo que la lista no hace. En este orden: ya está en la ruta; no se agrega a esta orden (va siempre, la hoja no
 * lo ofrece —Bordado, Estampado— o es de la otra ruta: una orden de la ruta anterior no mezcla con las fases nuevas); y apagado (un líder lo vuelve a ofrecer en Procesos).
 */
type PorQueNoSeOfrece = "en-la-orden" | "no-se-agrega" | "apagado";
function porQueNoSeOfrece(c: FaseDelCatalogo, p: Pick<OrdenPagina, "fases" | "procesos">): PorQueNoSeOfrece | null {
  if (p.fases.some((f) => f.clave === c.clave)) return "en-la-orden";
  const rutaAnterior = p.fases.some((f) => faseDe(f.clave, p.procesos).ruta === "anterior");
  if (c.siempre || !c.enLaHoja || (rutaAnterior && c.ruta === "nueva")) return "no-se-agrega";
  if (!c.activo) return "apagado";
  return null;
}

/**
 * Qué hace el botón de un proceso que ya existe en «Otro proceso…» (caos #1, 2026-12-03): si la lista lo ofrece, «Usar X» lo elige ahí mismo; si ya está en la ruta, lo dice y cierra la hoja;
 * si está apagado, lleva a Procesos, donde un líder lo vuelve a ofrecer; si no, dice que no se agrega a esta orden. Antes, todo lo que no se ofrecía decía «X ya está en la orden», y la persona se
 * iba creyendo que la orden lo llevaba (en la OP-379, de la ruta anterior, con Ojales y botones y con Bordado).
 */
export function salidaDelExistente(
  existente: { id: string; nombre: string },
  p: Pick<OrdenPagina, "fases" | "procesos">,
  ofrecidos: ReadonlyArray<Pick<PasoAgregable, "clave">>
): { accion: "usar" | "cerrar" | "procesos"; texto: string } {
  if (ofrecidos.some((o) => o.clave === existente.id)) return { accion: "usar", texto: `Usar ${existente.nombre}` };
  const c = p.procesos.find((x) => x.clave === existente.id);
  const motivo = c ? porQueNoSeOfrece(c, p) : null;
  if (motivo === "en-la-orden") return { accion: "cerrar", texto: `${existente.nombre} ya está en la orden` };
  if (motivo === "apagado") return { accion: "procesos", texto: `Ver ${existente.nombre} en Procesos` };
  return { accion: "cerrar", texto: `${existente.nombre} no se agrega a esta orden` };
}

/**
 * Los pasos opcionales que una orden en proceso todavía puede sumar (ADR-0566): los que la hoja «Nueva orden» ofrece (`enLaHoja`, hoy solo Ojales y botones), que no están ya en la ruta y que
 * no se mezclan con la ruta anterior. Uno al que ya empezó un paso POSTERIOR iría antes de esas prendas: a un líder se le ofrece igual, marcado `tarde` (entra ya hecho, ADR-0586); a los demás
 * sale en `bloqueados` con su porqué, para decirlo en vez de esconderlo.
 * La base repite todo (`agregar_paso_orden`: `fase_repetida`, `fases_mezcla`, `paso_despues_empezado`, `orden_cerrada`) y manda; esto solo evita ofrecer un botón que ya se sabe que va a rechazar
 * (no mira lo que se anotó y se deshizo: eso solo lo ve la base).
 */
export function pasosAgregables(
  p: Pick<OrdenPagina, "orden" | "permisos" | "fases" | "procesos"> & { lineaDeTiempo?: OrdenPagina["lineaDeTiempo"] },
  quien: { esLider?: boolean } = {}
): { ofrecidos: PasoAgregable[]; bloqueados: PasoNoAgregable[] } {
  const ofrecidos: PasoAgregable[] = [];
  const bloqueados: PasoNoAgregable[] = [];
  if (!p.permisos.puedeOperar || p.orden.estado !== "en_proceso" || p.fases.length === 0) return { ofrecidos, bloqueados };
  for (const c of p.procesos) {
    if (porQueNoSeOfrece(c, p) !== null) continue;
    const lugar = secuenciaDe(c.clave, null, p.procesos);
    if (lugar === null) continue;
    const tarde = pasoPosteriorEmpezado(p.fases, lugar, p.lineaDeTiempo);
    // ADR-0586: el líder lo agrega igual, con lo que ya pasó por él (si el paso siguiente no usó nada, entra vacío).
    if (!tarde) ofrecidos.push({ clave: c.clave, nombre: c.nombre, ayuda: c.ayuda, lugar, quienSugerido: c.quienSugerido, tarde: null });
    else if (quien.esLider) ofrecidos.push({ clave: c.clave, nombre: c.nombre, ayuda: c.ayuda, lugar, quienSugerido: c.quienSugerido, tarde: { antesDe: tarde.nombre, prendas: prendasQueYaPasaron(p.fases, lugar) } });
    else bloqueados.push({ clave: c.clave, nombre: c.nombre, porQue: `${tarde.nombre} ya empezó, y ${c.nombre} iría antes`, yaEmpezo: tarde.nombre });
  }
  ofrecidos.sort((a, b) => a.lugar - b.lugar);
  return { ofrecidos, bloqueados };
}

/** El aviso de la cantidad mínima del servicio: «Confecciones del Norte cobra desde 150 prendas; esta orden lleva 48». No bloquea (ADR-0400, decisión 5). */
export function avisoMinimoDeFase(f: FasePagina, totalPrendas: number): string | null {
  if (f.quien !== "servicio" || f.estado === "hecha" || f.cantidadMinima === null || f.cantidadMinima <= 0 || totalPrendas >= f.cantidadMinima) return null;
  return `${quienDeFase(f)} cobra desde ${f.cantidadMinima} prendas; esta orden lleva ${totalPrendas}.`;
}

export type TextoDeFase = { cifra: string; de: string; detalle: string };

/**
 * Lo que dice una pieza de la ruta: la cifra («120»), su «de 200 terminadas» y el renglón de abajo («48 afuera · prometido mié 21», «Empieza cuando
 * termine Corte», «Hecha el jue 15»). El servicio no se nombra aquí: la tarjeta ya lo dice arriba («Afuera · Confecciones del Norte»), y repetirlo
 * eran dos líneas más en el celular (Felipe 2026-12-04: «solo mostrar información necesaria»). `previa` es la fase de antes (para decir de quién espera) y `terminoEl` el instante en que se anotó lo último de esta fase.
 */
export function textoDeFase(f: FasePagina, ctx: { previa: FasePagina | null; terminoEl: string | null; totalPlan: number; quedoAtras?: boolean }): TextoDeFase {
  const total = Math.max(ctx.totalPlan, f.entrada, f.hechas);
  const previa = ctx.previa ? ctx.previa.nombre : "la fase anterior";
  // En el Taller lo que no salió bien «se perdió» (ADR-0570); en un servicio, «no volvió», como en la hoja de la vuelta (/formidable 2026-12-04).
  const extras = [
    f.segundas > 0 ? cuantas(f.segundas, "segunda", "segundas") : null,
    f.faltantes > 0 ? (f.quien === "taller" ? cuantas(f.faltantes, "perdida", "perdidas") : cuantas(f.faltantes, "no volvió", "no volvieron")) : null,
  ].filter((x): x is string => x !== null);
  const conExtras = (base: string) => [base, ...extras].join(" · ");
  const servicio = f.quien === "servicio";
  if (f.hito) return textoDeHito(f, ctx.terminoEl, ctx.quedoAtras);
  const de = servicio ? `de ${total} de vuelta` : f.estado === "pendiente" && f.hechas === 0 ? `de ${total}` : `de ${total} terminadas`;

  if (f.estado === "hecha") {
    const cuando = f.estado === "hecha" && ctx.terminoEl ? `Hecha el ${diaCorto(fechaLimaDe(ctx.terminoEl))}` : "Hecha";
    return { cifra: String(f.hechas), de: `de ${total}`, detalle: conExtras(cuando) };
  }
  if (!servicio) {
    // La primera fase no espera a nadie: desde el primer día lo que falta es todo el plan.
    if (f.estado === "en_curso" || !ctx.previa) {
      const faltan = Math.max(f.entrada - f.hechas, 0);
      const tiempo = f.diasEnFase !== null && f.diasEnFase >= 1 ? ` · ${dias(f.diasEnFase)} en esta fase` : "";
      return { cifra: String(f.hechas), de, detalle: `${faltan > 0 ? `Faltan ${faltan}` : `Esperando lo que falta de ${previa}`}${tiempo}` };
    }
    return { cifra: String(f.hechas), de, detalle: f.entrada > 0 ? `Ya pueden entrar ${f.entrada} de ${previa}` : `Empieza cuando termine ${previa}` };
  }
  // Un servicio: lo que salió, lo que sigue afuera y lo que prometió.
  const prometido = f.fechaPrometida ? ` · prometido ${diaCorto(f.fechaPrometida)}` : "";
  if (f.afuera > 0) {
    const faltanMandar = porMandar(f);
    return { cifra: String(f.hechas), de, detalle: conExtras(`${f.afuera} afuera${prometido}${faltanMandar > 0 ? ` · ${faltanMandar} por mandar` : ""}`) };
  }
  if (f.salieron > 0) return { cifra: String(f.hechas), de, detalle: conExtras(porMandar(f) > 0 ? `Faltan ${porMandar(f)} por mandar` : "Todo volvió") };
  return { cifra: String(f.hechas), de, detalle: f.entrada > 0 ? `${cuantas(f.entrada, "prenda lista", "prendas listas")} para mandar` : `Empieza cuando termine ${previa}` };
}

/** Lo que dice la pieza de una fase que se marca (Ploteo): «Hecho · Marcado el jue 15», o «Por hacer» y de quién espera la marcada. No cuenta prendas. */
function textoDeHito(f: FasePagina, terminoEl: string | null, quedoAtras = false): TextoDeFase {
  const quien = quienDeFase(f);
  const cobra = f.quien === "servicio" && f.fijoOrden > 0 ? ` · S/\u00a0${f.fijoOrden.toFixed(2)} por orden` : "";
  if (f.marcada) return { cifra: "Hecho", de: "", detalle: `${terminoEl ? `Marcado el ${diaCorto(fechaLimaDe(terminoEl))}` : "Marcado"}${f.quien === "servicio" ? ` · con ${quien}` : ""}${cobra}` };
  // ADR-0730, decisión 4: la orden siguió sin el Ploteo. No se pide como trabajo pendiente; se puede marcar si se hizo.
  if (quedoAtras) return { cifra: "Sin marcar", de: "", detalle: "No frena la orden. Márcalo si se hizo" };
  const prometido = f.quien === "servicio" && f.fechaPrometida ? ` · prometido ${diaCorto(f.fechaPrometida)}` : "";
  return { cifra: "Por hacer", de: "", detalle: f.quien === "servicio" ? `Con ${quien}${prometido}${cobra}` : "Se marca con un toque cuando la marcada esté lista" };
}

// ---------- La ruta viva (ADR-0570, actividad 1) ----------
//
// La ruta de la orden como una fila de pasos con un color cada uno —la regla de color de Producción: verde solo lo hecho, ámbar lo que toca ahora, gris lo que falta— y, debajo,
// UN paso abierto con sus botones. Antes eran siete tarjetas iguales en una grilla: el paso hecho y el que tocaba se veían casi igual.

/** Cómo se pinta un paso en la ruta. «toca» es la fase actual o una que ya empezó (en paralelo con la actual): las dos piden que alguien anote. */
export type EstadoEnRuta = "hecha" | "toca" | "pendiente";

export function estadoEnRuta(f: Pick<FasePagina, "estado" | "actual">): EstadoEnRuta {
  if (f.estado === "hecha") return "hecha";
  return f.actual || f.estado === "en_curso" ? "toca" : "pendiente";
}

/** El paso que la ruta muestra abierto al entrar: el actual; si ninguno lo es, el primero sin terminar que cuenta prendas; si todos terminaron, el último. `null` sin pasos.
 *  Un paso que se marca (Ploteo) sin marcar no se abre solo: si la base no lo da por actual es que la orden siguió sin él (ADR-0730, decisión 4), y abrirlo escondería
 *  «Guardar en el almacén del Taller» del último paso (la OP-6 tenía todo hecho menos el Ploteo). */
export function faseAbiertaDeLaRuta<T extends Pick<FasePagina, "estado" | "actual" | "hito">>(fases: readonly T[]): T | null {
  return fases.find((f) => f.actual) ?? fases.find((f) => f.estado !== "hecha" && !f.hito) ?? fases[fases.length - 1] ?? null;
}

/**
 * ¿Un paso que se marca (Ploteo) quedó atrás? Sin marcar y con un paso posterior ya empezado: la orden siguió sin él, y la base deja de darlo por actual
 * (`fn_fases_de_orden`, 20261019192000). No frena nada (ADR-0730, decisión 4): la ruta dice «Sin marcar», no «Por hacer», y se puede marcar si se hizo.
 */
export function hitoQuedoAtras(f: Pick<FasePagina, "hito" | "estado" | "secuencia">, fases: readonly Pick<FasePagina, "secuencia" | "empezada" | "estado">[]): boolean {
  return f.hito && f.estado !== "hecha" && fases.some((g) => g.secuencia > f.secuencia && (g.empezada || g.estado !== "pendiente"));
}

/** El renglón chico bajo el nombre de cada paso en la ruta: «57 · mié 28 oct» si está hecho, «Te toca» o «12 de 57» si toca, y quién lo hará si falta. */
export function subtituloEnRuta(f: FasePagina, terminoEl: string | null, totalPlan: number, quedoAtras = false): string {
  if (quedoAtras) return "Sin marcar";
  const estado = estadoEnRuta(f);
  const dia = terminoEl ? diaCorto(fechaLimaDe(terminoEl)) : null;
  if (estado === "hecha") return f.hito ? (dia ? `Hecho · ${dia}` : "Hecho") : dia ? `${f.hechas} · ${dia}` : `${f.hechas} hechas`;
  if (estado === "toca") return f.actual ? "Te toca" : `${f.hechas} de ${Math.max(totalPlan, f.entrada, f.hechas)}`;
  return f.quien === "servicio" ? `Afuera · ${quienDeFase(f)}` : "Taller";
}

/** El color del punto de cada entrada de la historia: lo hecho en verde, lo que salió a un servicio en pizarra (en camino), lo que se deshizo o anuló en ámbar, una prenda con falla en
 *  rojo (lo único rojo: un problema) y la apertura en tinta. */
export type TonoDeEntrada = "hecho" | "camino" | "cambio" | "problema" | "inicio" | "neutro";

export function tonoDeEntrada(tipo: TipoEntrada): TonoDeEntrada {
  switch (tipo) {
    case "avance":
    case "vuelta":
    case "marca":
    case "destino":
      return "hecho";
    case "salida":
      return "camino";
    case "falla":
      return "problema";
    case "deshacer":
    case "anulacion":
    case "desmarca":
    case "falla_deshecha":
    case "corregir":
    case "eliminar":
    case "restaurar":
    case "sin_tela":
    case "tipo":
    case "paso_tarde":
    case "plan":
    case "datos":
      return "cambio";
    // Una nota del equipo no es un hecho de la orden: punto neutro.
    case "nota":
      return "neutro";
    default:
      return "inicio";
  }
}

/** El instante en que se anotó lo último de una fase (avance, Salida o Vuelta), para decir «Hecha el jue 15». `null` si nunca se anotó nada. */
export function cuandoTerminoLaFase(clave: FaseClave, linea: readonly EventoTiempo[]): string | null {
  let ultimo: string | null = null;
  for (const e of linea) {
    if (e.faseClave !== clave || (e.tipo !== "avance" && e.tipo !== "vuelta" && e.tipo !== "marca" && e.tipo !== "falla")) continue;
    if (ultimo === null || Date.parse(e.cuando) > Date.parse(ultimo)) ultimo = e.cuando;
  }
  return ultimo;
}

// ---------- La tela ----------

export type FilaDeTela = {
  id: string;
  /** Una tela o un avío (botones, cierres, hilo): la sección los muestra juntos, la tela primero, y dice cuál es cuál. */
  tipo: "tela" | "avio";
  /** Una tela que es complemento de la prenda (forro, otra tela) en todos sus colores (ADR-0563): va después de la tela principal y lo dice. Un avío nunca. */
  complemento: boolean;
  nombre: string;
  detalle: string;
  /** El detalle reparte el plan entre los colores de la tela («negro 12 m · caqui 10 m»): eso sí se muestra en la orden; el consumo por prenda de un solo color
   *  vive en la ficha del modelo (Felipe 2026-12-04, «solo mostrar información necesaria»). */
  porColor: boolean;
  plan: string;
  usado: string;
  saldo: string;
  alcanza: boolean;
  faltan: string | null;
  /** «Otras órdenes ya reservan 20 m», o `null` si ninguna reserva nada. */
  reservadoPorOtras: string | null;
  /** «35 m»: lo que viene en camino y cuenta para «alcanza» (lo que falta recibir de los pedidos, sin los atrasados), o `null` si nada viene. */
  enCamino: string | null;
  /** «35 m»: lo que falta recibir de pedidos ATRASADOS (no cuenta), o `null`. */
  atrasado: string | null;
  /** Alcanza, pero solo gracias a lo que viene en camino (el estante solo no alcanza). */
  conLoQueViene: boolean;
  /** Es una tela y el corte ya terminó: lo que sobra de su plan ya no se va a usar, no falta nada por usar. */
  yaCortada: boolean;
  /** Ya se cortó y la orden todavía no tiene nada descontado de esta tela: falta anotar lo que se usó (ADR-0570). Sin eso el costo de la prenda sale sin tela. */
  porAnotar: boolean;
  /** Los pedidos de esta tela con lo que falta recibir de cada uno: «OI-000003 · 50 m a Textiles Andinos · llega el vie 23 oct». */
  pedidos: string[];
};

/** El corte ya terminó (la fase que gasta la tela): desde ahí lo que sobra de la tela prevista no se va a usar. Los avíos (botones, hilo) se siguen usando en las fases de después. */
export function corteTerminado(p: Pick<OrdenPagina, "fases">): boolean {
  return p.fases.some((f) => f.clave === "corte" && f.estado === "hecha");
}

/**
 * La tela y los avíos de la orden, UNA fila por insumo: lo que pide el plan (la suma de sus colores), lo ya usado y si lo que queda en el estante alcanza para lo que falta usar. Es el
 * mismo veredicto de la hoja de Nueva orden (`veredictoTela`), contado sobre lo que aún falta usar: lo ya descontado del estante no se cuenta dos veces. Una misma tela en dos colores
 * sale de UN estante: se suman los dos planes contra un solo saldo, y como el libro de insumos no sabe de colores, lo usado es el mismo número en las dos filas de la base (no se suma).
 */
export function filasDeTela(insumos: readonly InsumoPagina[], corteHecho = false): FilaDeTela[] {
  const porInsumo = new Map<string, InsumoPagina[]>();
  for (const i of insumos) porInsumo.set(i.insumoId, [...(porInsumo.get(i.insumoId) ?? []), i]);
  return [...porInsumo.values()].map((filas) => {
    const base = filas[0];
    const plan = filas.reduce((s, f) => s + f.cantidadPlan, 0);
    const usado = Math.max(...filas.map((f) => f.usado));
    const comprometida = Math.max(...filas.map((f) => f.comprometidoOtras));
    const enCamino = Math.max(...filas.map((f) => f.enCamino));
    const atrasado = Math.max(...filas.map((f) => f.atrasado));
    // Con el corte terminado, la tela que sobra de su plan ya no se va a usar: no falta nada por usar (los avíos sí siguen).
    const yaCortada = corteHecho && base.tipo === "tela";
    const v = veredictoTela(yaCortada ? 0 : Math.max(plan - usado, 0), base.saldo, comprometida, enCamino);
    const color = (f: InsumoPagina) => f.colorNombre?.toLocaleLowerCase("es") ?? null;
    const unColor = filas.length === 1 && color(base) !== null;
    const detalle =
      filas.length > 1
        ? filas.map((f) => `${color(f) ?? "toda la orden"} ${cantidadConUnidad(f.cantidadPlan, f.unidad)}`).join(" · ")
        : base.consumoPorTalla && Object.keys(base.consumoPorTalla).length > 0
          ? `${Object.entries(base.consumoPorTalla).sort(([a], [b]) => compararTallas(a, b)).map(([talla, v]) => `${talla} ${cantidadConUnidad(v, base.unidad)}`).join(" · ")} por prenda`
          : base.consumoPorPrenda > 0
            ? `${cantidadConUnidad(base.consumoPorPrenda, base.unidad)} por prenda`
            : "";
    return {
      id: base.insumoId,
      tipo: base.tipo,
      complemento: filas.every((f) => f.esComplemento),
      nombre: unColor && !base.nombre.toLocaleLowerCase("es").includes(color(base) as string) ? `${base.nombre} · ${color(base)}` : base.nombre,
      detalle,
      porColor: filas.length > 1,
      plan: cantidadConUnidad(plan, base.unidad),
      usado: cantidadConUnidad(usado, base.unidad),
      saldo: cantidadConUnidad(base.saldo, base.unidad),
      alcanza: v.alcanza,
      faltan: v.alcanza ? null : cantidadConUnidad(cantidadAPedir(v.faltan, base.unidad), base.unidad),
      reservadoPorOtras: comprometida > 0 ? `Otras órdenes ya reservan ${cantidadConUnidad(comprometida, base.unidad)}` : null,
      enCamino: enCamino > 0 ? cantidadConUnidad(enCamino, base.unidad) : null,
      atrasado: atrasado > 0 ? cantidadConUnidad(atrasado, base.unidad) : null,
      conLoQueViene: v.conLoQueViene,
      yaCortada,
      porAnotar: yaCortada && usado === 0,
      pedidos: base.pedidos.map(textoDePedido),
    };
  }).sort((a, b) => lugarEnLaTabla(a) - lugarEnLaTabla(b));
}

/** La tela principal primero, luego los complementos (forro, otra tela) y los avíos al final (el orden de la base queda dentro de cada grupo: el `sort` conserva el orden). */
const lugarEnLaTabla = (f: Pick<FilaDeTela, "tipo" | "complemento">): number => (f.tipo === "avio" ? 2 : f.complemento ? 1 : 0);

// ---------- El costo ----------

export type FilaDeCosto = { clave: string; concepto: string; detalle: string | null; estimado: string; real: string; realPendiente: boolean };
/** `sinCosto`: no hay tela, avíos ni servicios con costo (la orden no declaró nada): el total y el costo por prenda no son cero, son «—» (se desconocen). */
/** «Con el Taller» (ADR-0732): el costo por prenda con la tasa del Taller sumada, o lo que falta para saberla. Solo para quien ve la tasa. */
export type ConElTallerEnTabla = { estimado: string; real: string; realPendiente: boolean; ayuda: string } | { falta: string; ayuda: string };

/**
 * Lo que se le cobró al servicio, dicho junto a cómo se le paga, para que el real («44.25» contra «65.00») se explique solo (ADR-0732; /formidable 2026-12-04).
 * Lo devengado nunca baja de cero: si lo cobrado pasa lo que se le debía por lo bueno, la diferencia no está en ninguna otra cifra y se dice aquí.
 */
export function textoDelCobro(f: Pick<FasePagina, "cobrado" | "tarifaPrenda" | "fijoOrden" | "salieron" | "afuera" | "segundas" | "faltantes">): string {
  const cobrado = f.cobrado ?? 0;
  if (cobrado <= 0) return "";
  const buenas = Math.max(f.salieron - f.afuera - f.segundas - f.faltantes, 0);
  const debido = Math.round((buenas * (f.tarifaPrenda ?? 0) + f.fijoOrden) * 100) / 100;
  const deMas = Math.round((cobrado - debido) * 100) / 100;
  if (deMas > 0) return `, menos ${soles(cobrado)} que se le cobró (${soles(deMas)} más de lo que se le debía)`;
  return `, menos ${soles(cobrado)} que se le cobró`;
}

export type TablaDeCosto = {
  filas: FilaDeCosto[];
  sinCosto: boolean;
  total: { estimado: string; real: string };
  porPrenda: { estimado: string; real: string; realPendiente: boolean };
  conElTaller?: ConElTallerEnTabla | null;
};

/**
 * Estimado contra real por concepto (tela, avíos y cada servicio de afuera), el total y el costo por prenda. Donde todavía no hay real lo dice con su momento («al volver», «al
 * cerrar»), no con un cero. `null` si quien mira no ve los costos. Los montos son los de la base: aquí solo se acomodan.
 */
export function textoCosto(p: OrdenPagina, tasa: TasaDelTaller | null = null): TablaDeCosto | null {
  if (!p.permisos.veCostos || !p.costos) return null;
  const c = p.costos;
  const filas: FilaDeCosto[] = [];
  const plan = Math.max(p.orden.cantidadPlan, 0);
  const telas = p.insumos.filter((i) => i.tipo === "tela");
  const avios = p.insumos.filter((i) => i.tipo === "avio");

  const pedido = (lista: readonly InsumoPagina[]) => {
    const porUnidad = new Map<string, number>();
    for (const i of lista) porUnidad.set(i.unidad, (porUnidad.get(i.unidad) ?? 0) + i.cantidadPlan);
    return [...porUnidad].map(([u, n]) => cantidadConUnidad(n, u)).join(" + ");
  };
  const nombres = (lista: readonly InsumoPagina[]) => [...new Map(lista.map((i) => [i.nombre.toLocaleLowerCase("es"), i.nombre] as const)).values()].join(", ");
  const usadoDe = (lista: readonly InsumoPagina[]) => lista.some((i) => i.usado !== 0);
  const estimadoDe = (lista: readonly InsumoPagina[], valor: number) => (lista.length > 0 && valor === 0 ? "sin lote recibido" : monto(valor));

  if (telas.length > 0 || c.telaEstimado > 0 || c.telaReal > 0) {
    filas.push({ clave: "tela", concepto: "Tela", detalle: telas.length > 0 ? `${pedido(telas)} de ${nombres(telas)}` : null, estimado: estimadoDe(telas, c.telaEstimado), real: usadoDe(telas) || c.telaReal !== 0 ? monto(c.telaReal) : "aún no", realPendiente: !usadoDe(telas) && c.telaReal === 0 });
  }
  if (avios.length > 0 || c.aviosEstimado > 0 || c.aviosReal > 0) {
    filas.push({ clave: "avios", concepto: "Avíos", detalle: avios.length > 0 ? nombres(avios) : null, estimado: estimadoDe(avios, c.aviosEstimado), real: usadoDe(avios) || c.aviosReal !== 0 ? monto(c.aviosReal) : "aún no", realPendiente: !usadoDe(avios) && c.aviosReal === 0 });
  }
  for (const f of p.fases) {
    if (f.quien !== "servicio") continue;
    const tarifa = f.tarifaPrenda ?? 0;
    // «Al volver» solo mientras no volvió nada. Lo devengado no sirve para saberlo: lo cobrado lo baja y puede dejarlo en 0 con el servicio ya de vuelta
    // (/formidable 2026-12-04, el hallazgo grave). Volvió lo que salió y ya no está afuera; una fase que se marca (el ploteo) volvió al marcarse.
    const volvio = f.hito ? f.marcada : f.salieron - f.afuera > 0;
    const hayVuelta = volvio || (f.devengado ?? 0) > 0;
    // Un servicio que se cobra UNA vez por toda la orden (el ploteo) no se lee «57 × S/ 0.00 + S/ 15.00 fijo»: se dice como es, y cuánto toca por prenda.
    const comoSePaga =
      tarifa === 0 && f.fijoOrden > 0 && plan > 0
        ? `Pago único por las ${plan} prendas · ${quienDeFase(f)} · ${soles(f.fijoOrden / plan)} por prenda`
        : `${plan} × ${soles(tarifa)} · ${quienDeFase(f)}${f.fijoOrden > 0 ? ` + ${soles(f.fijoOrden)} fijo` : ""}`;
    filas.push({
      clave: `servicio-${f.id}`,
      concepto: `${f.nombre} afuera`,
      detalle: `${comoSePaga}${textoDelCobro(f)}`,
      estimado: monto(tarifa * plan + f.fijoOrden),
      real: hayVuelta ? monto(f.devengado ?? 0) : "al volver",
      realPendiente: !hayVuelta,
    });
  }
  const cerrada = p.orden.estado === "terminada" && (p.orden.cantidadBuenas ?? 0) > 0;
  // Sin una sola fila con costo, un «0.00» diría que la orden sale gratis; el Resumen ya dice «—» con su motivo, y acá también (P13 del análisis del Taller, 2-nov-2026).
  const sinCosto = filas.length === 0 && c.totalEstimado === 0 && c.totalRealHastaHoy === 0;
  const estimadoPorPrenda = plan > 0 && !sinCosto ? c.totalEstimado / plan : null;
  const realPorPrenda = cerrada ? c.totalRealHastaHoy / (p.orden.cantidadBuenas ?? 1) : null;
  // El costo de la prenda no cambia (ADR-0732, decisión 1): «Con el Taller» es otra fila, debajo de «Por prenda», solo para quien ve la tasa.
  const conTaller = filaConElTaller({ estimado: estimadoPorPrenda, real: realPorPrenda }, tasa);
  const conElTaller: ConElTallerEnTabla | null =
    conTaller === null
      ? null
      : conTaller.forma === "falta"
        ? { falta: conTaller.texto, ayuda: conTaller.ayuda }
        : { estimado: conTaller.estimado === null ? "—" : monto(conTaller.estimado), real: conTaller.real === null ? "al cerrar" : monto(conTaller.real), realPendiente: conTaller.real === null, ayuda: conTaller.ayuda };
  return {
    filas,
    sinCosto,
    conElTaller,
    total: sinCosto ? { estimado: "—", real: "—" } : { estimado: monto(c.totalEstimado), real: monto(c.totalRealHastaHoy) },
    porPrenda: {
      estimado: plan > 0 && !sinCosto ? monto(c.totalEstimado / plan) : "—",
      real: cerrada ? monto(c.totalRealHastaHoy / (p.orden.cantidadBuenas ?? 1)) : "al cerrar",
      realPendiente: !cerrada,
    },
  };
}

// ---------- Cuando la orden pide atención ----------

export type CausaRoja = { clave: "entrega_pasada" | "tela_no_llega" | "sin_moverse"; titulo: string; porque: string };

/** El último día (de Lima) en que alguien anotó algo en la orden: abrirla, terminar, deshacer, mandar o recibir. */
function ultimoMovimiento(linea: readonly EventoTiempo[]): string | null {
  let ultimo: string | null = null;
  // Cuándo se ANOTÓ (ADR-0570): anotar hoy algo que pasó hace tres días es anotar hoy.
  for (const e of linea) {
    const anotado = e.registradoEn ?? e.cuando;
    if (ultimo === null || Date.parse(anotado) > Date.parse(ultimo)) ultimo = anotado;
  }
  return ultimo ? fechaLimaDe(ultimo) : null;
}

/**
 * Las tres causas por las que una orden en proceso pide atención (ADR-0400, «Pantallas» punto 1), cada una con su porqué en una frase para el «¿Por qué?»:
 *  · la entrega ya pasó, · la tela o los avíos que quedan en el estante no alcanzan para lo que falta usar, · hace {DIAS_SIN_MOVERSE} días o más que nadie anota nada
 *  (un servicio con prendas afuera y una fecha prometida que aún no llega no cuenta: está tardando lo que prometió). Vacío = la orden va bien. Una orden cerrada o anulada no pide nada.
 */
export function rojoDeLaOrden(p: OrdenPagina, hoy: string): CausaRoja[] {
  if (p.orden.estado !== "en_proceso") return [];
  const causas: CausaRoja[] = [];
  const entrega = p.orden.fechaEntrega;
  if (entrega && entrega < hoy) {
    const atraso = diasEntreFechas(entrega, hoy);
    causas.push({ clave: "entrega_pasada", titulo: "Entrega pasada", porque: `Era para el ${diaCorto(entrega)} y ya pasó ${atraso === 1 ? "1 día" : `hace ${dias(atraso)}`}.` });
  }
  const faltan = filasDeTela(p.insumos, corteTerminado(p)).filter((f) => !f.alcanza);
  if (faltan.length > 0) {
    const lista = faltan.map((f) => `${f.nombre.toLocaleLowerCase("es")} (faltan ${f.faltan})`);
    const atrasada = faltan.some((f) => f.atrasado !== null);
    causas.push({
      clave: "tela_no_llega",
      titulo: "La tela no alcanza",
      porque: `Lo que queda en el estante, y lo que viene en camino, no cubre lo que falta usar: ${lista.join(", ")}.${atrasada ? " Hay un pedido atrasado que no se cuenta." : ""}`,
    });
  }
  const ultimo = ultimoMovimiento(p.lineaDeTiempo);
  if (ultimo) {
    const parado = diasEntreFechas(ultimo, hoy);
    const esperaServicio = p.fases.some((f) => f.actual && f.quien === "servicio" && f.afuera > 0 && f.fechaPrometida !== null && f.fechaPrometida >= hoy);
    if (parado >= DIAS_SIN_MOVERSE && !esperaServicio) {
      causas.push({ clave: "sin_moverse", titulo: `${parado} días sin moverse`, porque: `Hace ${dias(parado)} que nadie anota nada en esta orden: lo último fue el ${diaCorto(ultimo)}.` });
    }
  }
  return causas;
}

// ---------- La línea de tiempo ----------

export type EntradaDeTiempo = {
  /** Los ids de los eventos que la forman (un «Terminé» de varias tallas son varios avances). */
  ids: string[];
  cuando: string;
  hora: string;
  quien: string | null;
  tipo: TipoEntrada;
  /** El paso donde pasó (`null` en un cambio y en lo que no es de un paso): así el paso abierto encuentra lo suyo (ADR-0586 act. 3). */
  faseClave: FaseClave | null;
  titulo: string;
  detalle: string | null;
  cuanto: string | null;
  /** La salida o la vuelta que «Anular» anula (su id y cuál es): solo si la base dice que todavía se puede. `null`: no hay Anular. */
  anulable: { id: string; que: "salida" | "vuelta" } | null;
  /** Una salida o una vuelta que ya se anuló: se ve apagada, con su chip. */
  anulada: boolean;
  /** «anotó el jue 29 a las 09:12» cuando se anotó otro día que el que pasó; `null` si fue el mismo día (y entonces vale `hora`). */
  anotado: string | null;
  /** Un «Terminé» (sus buenas o sus fallas) que todavía está vivo: se corrige o se elimina (ADR-0570, actividad 3). `null`: no se corrige. */
  corregible: AnotacionCorregible | null;
  /** La marca de una fase que no cuenta prendas (Ploteo), viva: se quita. */
  marcaViva: { id: string; faseClave: FaseClave | null; faseNombre: string } | null;
  /** Una eliminación que todavía no se restauró: su «Restaurar». `marca`: lo quitado era la marca de Ploteo, y restaurarla es de un líder (ADR-0586 act. 2). */
  restaurable: { cambioId: string; marca: boolean } | null;
  /** Una eliminación ya restaurada. */
  restaurado: boolean;
  /** Lo anotado que salió de una corrección. */
  corregida: boolean;
};

export type DiaDeTiempo = { dia: string; etiqueta: string; hoy: boolean; entradas: EntradaDeTiempo[] };

/** Dos avances de una misma anotación se escriben con microsegundos de diferencia: hasta este margen son «lo que se anotó de una vez». */
const MARGEN_MS = 1500;

function etiquetaDelDia(dia: string, hoy: string): string {
  const p = partesDeFecha(dia);
  const largo = p ? `${DIAS_LARGOS[p.semana]} ${p.dia} de ${MESES_LARGOS[p.mes]}` : dia;
  const atras = diasEntreFechas(dia, hoy);
  if (atras === 0) return `Hoy · ${largo}`;
  if (atras === 1) return `Ayer · ${largo}`;
  return largo.charAt(0).toLocaleUpperCase("es") + largo.slice(1);
}

/** «Negro 30 · Caqui 20» (por color) o, con un solo color, «S 12 · M 8» (por talla): lo que se anotó de una vez, compacto. */
function resumenPorColor(eventos: readonly EventoTiempo[], lineas: readonly LineaPagina[]): string | null {
  const porId = new Map(lineas.map((l) => [l.varianteId, l] as const));
  const porColor = new Map<string, number>();
  const porTalla = new Map<string, number>();
  for (const e of eventos) {
    const l = e.varianteId ? porId.get(e.varianteId) : undefined;
    if (!l) return null;
    porColor.set(l.colorNombre ?? "Sin color", (porColor.get(l.colorNombre ?? "Sin color") ?? 0) + e.cantidad);
    porTalla.set(l.talla ?? "Única", (porTalla.get(l.talla ?? "Única") ?? 0) + e.cantidad);
  }
  const mapa = porColor.size > 1 ? porColor : porTalla.size > 1 ? porTalla : null;
  if (!mapa) return null;
  // En el orden en que la orden los lista (por color, y por talla de menor a mayor), no en el de las anotaciones.
  const orden = porColor.size > 1 ? lineas.map((l) => l.colorNombre ?? "Sin color") : [...new Set(lineas.map((l) => l.talla ?? "Única"))].sort(compararTallas);
  return [...mapa]
    .sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0]))
    .map(([k, n]) => `${k} ${n}`)
    .join(" · ");
}

/**
 * El detalle de una vuelta en la Historia, con su singular y en las palabras de la hoja: «46 buenas, 1 segunda y 1 no volvió: se perdió · guía 0012».
 * La base lo escribe «46 buenas · 1 segundas · 1 faltantes» (`fn_orden_produccion`); aquí se cambia solo ese comienzo, lo de después (el porqué, la guía y la nota)
 * queda como vino. Si el texto no empieza como la base lo arma, se deja tal cual (/formidable 2026-12-04).
 */
export function detalleDeVueltaEnHistoria(detalle: string | null, v: EventoTiempo["volvieron"]): string | null {
  if (!detalle || !v) return detalle;
  const comoLaBase = `${v.buenas} buenas${v.segundas > 0 ? ` · ${v.segundas} segundas` : ""}${v.faltantes > 0 ? ` · ${v.faltantes} faltantes` : ""}`;
  if (!detalle.startsWith(comoLaBase)) return detalle;
  const dicho = listaDicha([
    v.buenas > 0 || (v.segundas === 0 && v.faltantes === 0) ? cuantas(v.buenas, "buena", "buenas") : null,
    v.segundas > 0 ? cuantas(v.segundas, "segunda", "segundas") : null,
    v.faltantes > 0 ? cuantas(v.faltantes, "no volvió", "no volvieron") : null,
  ]);
  return `${dicho}${detalle.slice(comoLaBase.length)}`;
}

const DESTINO_EN_HISTORIA: Record<DestinoSegunda, string> = { remate: "a remate", kilo: "por kilo", donacion: "a donación", destruccion: "a destrucción" };

/** El destino que se anotó para unas segundas (ADR-0732), como una entrada más de la Historia: «2 segundas a remate» y su nota. Solo lo vivo: un destino deshecho no vuelve de la base. */
export function entradaDeDestino(a: AnotacionDestino): EntradaDeTiempo {
  return {
    ids: [`destino-${a.id}`],
    cuando: a.cuando,
    hora: horaLima(a.cuando),
    quien: a.quien,
    tipo: "destino",
    faseClave: null,
    titulo: "Destino de las segundas",
    detalle: `${cuantas(a.cantidad, "segunda", "segundas")} ${DESTINO_EN_HISTORIA[a.destino]}${a.nota ? `: ${a.nota}` : ""}`,
    cuanto: null,
    anulable: null,
    anulada: false,
    anotado: null,
    corregible: null,
    marcaViva: null,
    restaurable: null,
    restaurado: false,
    corregida: false,
  };
}

/**
 * La línea de tiempo agrupada por día (del más reciente al más viejo) y con lo que se anotó de una vez junto: un «Terminé» de varias tallas es UNA entrada, con su resumen por color.
 * Salida, Vuelta y apertura van como los dice la base. Lo que un cambio quitó (y los Deshacer que escribió) sale de la vista y en su lugar va el cambio, con su motivo (ADR-0570,
 * actividad 3): «Corrigió lo terminado en Costura · 25 → 23 · Por qué: …». Lo anotado que sigue vivo trae lo que hace falta para corregirlo.
 */
export function lineaDeTiempoAgrupada(p: OrdenPagina, hoy: string, destinos: readonly AnotacionDestino[] = []): DiaDeTiempo[] {
  const ocultos = new Set(p.cambios.flatMap((c) => [...c.quitaIds, ...c.deshaceIds]));
  const deshechos = new Set(p.deshechos);
  const corregidos = new Set(p.cambios.filter((c) => c.accion === "corregir").flatMap((c) => c.poneIds));
  const rehechos = new Set(p.cambios.filter((c) => c.accion === "corregir" || c.accion === "restaurar").flatMap((c) => c.poneIds));
  const ordenados = p.lineaDeTiempo.filter((e) => !ocultos.has(e.id)).sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
  const grupos: EventoTiempo[][] = [];
  for (const e of ordenados) {
    const previo = grupos[grupos.length - 1];
    const ref = previo?.[0];
    // Lo anotado de una vez: se compara cuándo se ANOTÓ (con el día real elegido, dos tallas de la misma anotación tienen el mismo «cuando» de mediodía).
    const anotadoEn = (x: EventoTiempo) => Date.parse(x.registradoEn ?? x.cuando);
    const mismo =
      ref &&
      (e.tipo === "avance" || e.tipo === "deshacer" || e.tipo === "falla" || e.tipo === "falla_deshecha") &&
      ref.tipo === e.tipo &&
      ref.faseClave === e.faseClave &&
      ref.quienNombre === e.quienNombre &&
      Math.abs(anotadoEn(ref) - anotadoEn(e)) <= MARGEN_MS;
    if (mismo) previo.push(e);
    else grupos.push([e]);
  }
  const entradas: EntradaDeTiempo[] = [];
  for (const g of grupos) {
    const e = g[0];
    const total = g.reduce((s, x) => s + x.cantidad, 0);
    const nombreFase = e.faseNombre ?? "";
    let titulo: string;
    let detalle: string | null = e.detalle;
    let cuanto: string | null = null;
    if (e.tipo === "apertura") titulo = "Abrió la orden";
    else if (e.tipo === "avance" || e.tipo === "deshacer") {
      titulo = `${e.tipo === "avance" ? "Terminó" : "Deshizo"} ${nombreFase}`;
      cuanto = cuantas(total, "prenda", "prendas");
      const resumen = g.length > 1 ? resumenPorColor(g, p.lineas) : null;
      const nota = g.map((x) => x.nota).find((n): n is string => n !== null) ?? null;
      detalle = g.length > 1 ? [resumen, nota].filter(Boolean).join(" · ") || null : (e.detalle ?? null);
    } else if (e.tipo === "falla" || e.tipo === "falla_deshecha") {
      // ADR-0570: «2 segundas · 1 perdida» y el porqué; un Deshacer dice qué deshizo.
      titulo = e.tipo === "falla" ? `Con falla en ${nombreFase}` : `Deshizo lo anotado con falla en ${nombreFase}`;
      cuanto = cuantas(total, "prenda", "prendas");
      const porDestino = { arreglo: 0, segunda: 0, perdida: 0 } as Record<DestinoFalla, number>;
      for (const x of g) if (x.destino) porDestino[x.destino] += x.cantidad;
      const motivos = [...new Set(g.map((x) => x.motivo).filter((m): m is string => m !== null))];
      detalle = `${textoFallas(porDestino)}${motivos.length > 0 ? `: ${motivos.join("; ")}` : ""}`;
    } else if (e.tipo === "marca") {
      titulo = `Marcó ${nombreFase} como hecho`;
      detalle = e.nota;
    } else if (e.tipo === "desmarca") titulo = `Deshizo la marca de ${nombreFase}`;
    else if (e.tipo === "salida") titulo = `Salida de ${nombreFase}`;
    else if (e.tipo === "anulacion") {
      titulo = `Anuló la ${e.anula ?? "anotación"} de ${nombreFase}`;
      cuanto = e.anula === "vuelta" ? cuantas(e.cantidad, "prenda buena", "prendas buenas") : cuantas(e.cantidad, "prenda", "prendas");
      detalle = e.motivo ? `Por qué: ${e.motivo}` : null;
    } else {
      titulo = `Vuelta de ${nombreFase}`;
      detalle = detalleDeVueltaEnHistoria(e.detalle, e.volvieron);
    }
    const vivos = g.every((x) => !deshechos.has(x.id));
    const corregida = g.some((x) => corregidos.has(x.id));
    const rehecha = g.some((x) => rehechos.has(x.id));
    // Anotado otro día que el que pasó (ADR-0570): la hora de «cuando» sería el mediodía puesto por la base; se dice cuándo se anotó. Lo que salió de una corrección o una
    // restauración lo dice con su verbo: «corrigió el jue 29…», nunca «anotó», que no sería cierto.
    const anotado =
      e.registradoEn && fechaLimaDe(e.registradoEn) !== fechaLimaDe(e.cuando)
        ? `${corregida ? "corrigió" : rehecha ? "restauró" : "anotó"} el ${diaCorto(fechaLimaDe(e.registradoEn))} a las ${horaLima(e.registradoEn)}`
        : null;
    entradas.push({
      ids: g.map((x) => x.id),
      cuando: e.cuando,
      // Lo rehecho por un cambio conserva el momento de antes: su hora es la de entonces, no la del cambio.
      hora: horaLima(rehecha ? e.cuando : (e.registradoEn ?? e.cuando)),
      quien: e.quienNombre,
      tipo: e.tipo,
      faseClave: e.faseClave,
      titulo,
      detalle,
      cuanto,
      anulable: (e.tipo === "salida" || e.tipo === "vuelta") && e.anulable && !e.anulada ? { id: e.id, que: e.tipo } : null,
      anulada: (e.tipo === "salida" || e.tipo === "vuelta") && e.anulada,
      anotado,
      corregible: (e.tipo === "avance" || e.tipo === "falla") && vivos && e.faseClave ? anotacionCorregible(g, e.faseClave, nombreFase) : null,
      marcaViva: e.tipo === "marca" && vivos ? { id: e.id, faseClave: e.faseClave, faseNombre: nombreFase } : null,
      restaurable: null,
      restaurado: false,
      corregida,
    });
  }
  for (const c of p.cambios) entradas.push(entradaDeCambio(c, p.lineas));
  for (const a of destinos) entradas.push(entradaDeDestino(a));
  // Lo que pasó y lo que se cambió, juntos y del más reciente al más viejo (un cambio va en el momento en que se hizo).
  entradas.sort((a, b) => Date.parse(b.cuando) - Date.parse(a.cuando));
  const dias_: DiaDeTiempo[] = [];
  for (const entrada of entradas) {
    const dia = fechaLimaDe(entrada.cuando);
    const ultimo = dias_[dias_.length - 1];
    if (ultimo && ultimo.dia === dia) ultimo.entradas.push(entrada);
    else dias_.push({ dia, etiqueta: etiquetaDelDia(dia, hoy), hoy: dia === hoy, entradas: [entrada] });
  }
  return dias_;
}

/** El texto del aviso de éxito: «Terminaste 120 prendas de Corte». */
export function textoTermine(total: number, faseNombre: string): string {
  return `Terminaste ${cuantas(total, "prenda", "prendas")} de ${faseNombre}`;
}

// ---------- «Terminé» con falla y con fecha (ADR-0570, actividad 2) ----------
// Lo que no salió bien en una fase del Taller: «se arregla» (vuelve a quien la arregla y sigue pendiente aquí), «segunda» (no entra al stock) o «se perdió». Segunda y perdida cierran la
// fase y no pasan a la siguiente; el arreglo solo se cuenta en la historia. Y el día real de lo anotado. Nada de esto decide algo nuevo: los rechazos son los de `anotar_termine`
// (20261029164000), con sus mismos hints.

// ---------- «Terminé» y la Salida con su tela, todo o nada (ADR-0587) ----------
// La tela que quedó viaja con el «Terminé» (o con la Salida a un corte de afuera) en UNA transacción, con un token por hoja abierta: si se corta
// la red y la persona vuelve a apretar, la base devuelve «repetido» y no anota dos veces. «Deshacer» deshace las prendas, las fallas y devuelve
// la tela a su lote, también en una sola llamada, con los ids que devolvió el envío.
export const RPC_ANOTAR_TERMINE_CON_TELA = "anotar_termine_con_tela";
export const RPC_DESHACER_TERMINE = "deshacer_termine";

/** Lo que «Deshacer» necesita: los ids que escribió el envío. */
export type DeshacerTermine = { avanceIds: string[]; fallaIds: string[]; consumoIds: string[] };

/**
 * La respuesta de `anotar_termine_con_tela` o `registrar_salida_con_tela`. `repetido`: la base ya tenía ese envío (un reintento tras un corte) y no
 * anotó nada; entonces no hay ids y no se ofrece «Deshacer». `deshacer` es null si no hay nada que deshacer (o si la respuesta no trae la forma esperada).
 */
export function leerEnvioConTela(json: unknown): { repetido: boolean; deshacer: DeshacerTermine | null } {
  if (!json || typeof json !== "object") return { repetido: false, deshacer: null };
  const r = json as Record<string, unknown>;
  const repetido = r.repetido === true;
  const deshacer = { avanceIds: idsDe(r.avance_ids), fallaIds: idsDe(r.falla_ids), consumoIds: idsDe(r.consumo_ids) };
  const hay = deshacer.avanceIds.length + deshacer.fallaIds.length + deshacer.consumoIds.length > 0;
  return { repetido, deshacer: repetido || !hay ? null : deshacer };
}

/** Los argumentos de `deshacer_termine`. */
export function argsDeshacerTermine(d: DeshacerTermine): { p_avance_ids: string[]; p_falla_ids: string[]; p_consumo_ids: string[] } {
  return { p_avance_ids: d.avanceIds, p_falla_ids: d.fallaIds, p_consumo_ids: d.consumoIds };
}

/**
 * La frase de un envío con token que falló. Con el token, repetir es seguro: si no llegó el veredicto de la base (un corte de red, un 504), se dice que
 * vuelva a apretar y que no se anota dos veces (la frase de siempre pedía revisar la historia antes de repetir, porque sin token repetir duplicaba). Un «no»
 * de la base, la frase de siempre.
 */
export function fraseDelEnvioConToken(error: ErrorEscritura, contexto: string, boton: string): string {
  if (esRespuestaIncierta(error)) return `Se cortó la conexión mientras se intentaba ${contexto}. Vuelve a apretar «${boton}»: si ya se había guardado, no se anota dos veces.`;
  return traducirError(error, contexto);
}


export type DestinoFalla = "arreglo" | "segunda" | "perdida";

/** Las tres salidas de una prenda con falla, en el orden en que se ofrecen (la que no se pierde, primero). */
export const DESTINOS_FALLA: readonly { valor: DestinoFalla; texto: string; ayuda: string }[] = [
  { valor: "arreglo", texto: "Se arregla", ayuda: "Vuelve a quien la arregla y sigue pendiente aquí." },
  { valor: "segunda", texto: "Segunda", ayuda: "No entra al stock; su costo lo cargan las buenas." },
  { valor: "perdida", texto: "Se perdió", ayuda: "No se vende ni se arregla." },
];

/** Lo que pasa casi siempre, a un toque; lo demás se escribe. */
export const MOTIVOS_FALLA = ["Mancha", "Quemadura de plancha", "Costura abierta", "Medida equivocada", "Tela fallada"] as const;
export const MAX_MOTIVO_FALLA = 200;

/** Una fila de prendas con falla en la hoja «Terminé», tal como la escribe la persona. */
export type FallaBorrador = { varianteId: string; cantidad: string; destino: DestinoFalla };

const enteroDe = (s: string): number => (/^\d+$/.test(s.trim()) ? Number(s.trim()) : 0);

/** ¿Se escribió algo que no es un entero? Vacía no cuenta: todavía no dijo cuántas. */
export const cantidadDeFallaMalEscrita = (s: string): boolean => s.trim() !== "" && !/^\d+$/.test(s.trim());

/** Cuántas con falla en total (una celda vacía o que no es un entero cuenta 0). */
export function totalFallas(fallas: readonly FallaBorrador[]): number {
  return fallas.reduce((s, f) => s + (f.varianteId ? enteroDe(f.cantidad) : 0), 0);
}

/** Las que cierran la fase (segunda y perdida): un arreglo sigue pendiente. */
export function fallasQueCierran(fallas: readonly FallaBorrador[]): number {
  return fallas.reduce((s, f) => s + (f.varianteId && f.destino !== "arreglo" ? enteroDe(f.cantidad) : 0), 0);
}

function fallasPorVariante(fallas: readonly FallaBorrador[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const f of fallas) if (f.varianteId) m.set(f.varianteId, (m.get(f.varianteId) ?? 0) + enteroDe(f.cantidad));
  return m;
}

/**
 * Las buenas con las fallas descontadas: la hoja nace con todo lo que falta como bueno, así que al anotar 2 con falla en una talla y color, sus buenas bajan solas para que buenas +
 * fallas no pasen de lo que falta. Nunca suben: lo que la persona bajó a mano se respeta (como «Segundas» en la Vuelta).
 */
export function buenasConFallas(faltan: Readonly<Record<string, number>>, cantidades: Readonly<Record<string, string>>, fallas: readonly FallaBorrador[]): Record<string, string> {
  const salida: Record<string, string> = { ...cantidades };
  for (const [id, conFalla] of fallasPorVariante(fallas)) {
    const tope = Math.max((faltan[id] ?? 0) - conFalla, 0);
    if (enteroDe(salida[id] ?? "0") > tope) salida[id] = String(tope);
  }
  return salida;
}

/** Lo que impide anotar las prendas con falla, en el orden en que la persona lo arregla. Vacío = la base lo aceptaría. */
export function problemasDeFallas(
  faltan: Readonly<Record<string, number>>,
  cantidades: Readonly<Record<string, string>>,
  fallas: readonly FallaBorrador[],
  motivo: string,
  nombreDe: (varianteId: string) => string
): string[] {
  const problemas: string[] = [];
  if (fallas.some((f) => !f.varianteId)) problemas.push("Elige la talla y el color de cada prenda con falla.");
  for (const f of fallas) {
    if (!f.varianteId) continue;
    // Las cuentas leen como 0 lo que no entienden: este problema frena «Anotar», y es lo que evita que esa falla se vaya sin avisar.
    if (cantidadDeFallaMalEscrita(f.cantidad)) problemas.push(textoCantidadRechazada(f.cantidad.trim(), false, ""));
    else if (enteroDe(f.cantidad) <= 0) problemas.push(`Escribe cuántas con falla hay en ${nombreDe(f.varianteId)}.`);
  }
  for (const [id, conFalla] of fallasPorVariante(fallas)) {
    const buenas = enteroDe(cantidades[id] ?? "0");
    const falta = faltan[id] ?? 0;
    if (buenas + conFalla > falta) problemas.push(`En ${nombreDe(id)} faltan ${falta}: entre buenas y con falla anotaste ${buenas + conFalla}.`);
  }
  if (fallas.length > 0 && motivo.trim() === "") problemas.push("Cuenta qué pasó con las prendas con falla.");
  if (motivo.trim().length > MAX_MOTIVO_FALLA) problemas.push(`Lo que cuentas de la falla es muy largo: hasta ${MAX_MOTIVO_FALLA} letras.`);
  return problemas;
}

/** Lo que viaja a `anotar_termine` (`p_fallas`): una línea por talla, color y destino (dos filas iguales se suman), con el mismo motivo. */
export function lineasDeFallas(fallas: readonly FallaBorrador[], motivo: string): { variante_id: string; cantidad: number; destino: DestinoFalla; motivo: string }[] {
  const juntas = new Map<string, { variante_id: string; cantidad: number; destino: DestinoFalla; motivo: string }>();
  for (const f of fallas) {
    const n = enteroDe(f.cantidad);
    if (!f.varianteId || n <= 0) continue;
    const clave = `${f.varianteId}:${f.destino}`;
    const previa = juntas.get(clave);
    if (previa) previa.cantidad += n;
    else juntas.set(clave, { variante_id: f.varianteId, cantidad: n, destino: f.destino, motivo: motivo.trim() });
  }
  return [...juntas.values()];
}

/** «2 segundas · 1 perdida · 1 se arregla», en el orden de los destinos y sin los que están en cero. */
export function textoFallas(porDestino: Readonly<Record<DestinoFalla, number>>): string {
  const partes = [
    porDestino.segunda > 0 ? cuantas(porDestino.segunda, "segunda", "segundas") : null,
    porDestino.perdida > 0 ? cuantas(porDestino.perdida, "perdida", "perdidas") : null,
    porDestino.arreglo > 0 ? `${porDestino.arreglo} ${porDestino.arreglo === 1 ? "se arregla" : "se arreglan"}` : null,
  ].filter((p): p is string => p !== null);
  return partes.join(" · ");
}

/** El día de lo anotado: hoy de fábrica; nunca futuro ni antes de abrir la orden (la base repite: `avance_fecha_futura`, `avance_fecha_antes_de_abrir`). `null` = se puede. */
export function problemaDeDia(dia: string, hoy: string, apertura: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return "Elige el día en que lo terminaste.";
  if (dia > hoy) return "Ese día todavía no llega: elige hoy o un día anterior.";
  if (dia < apertura) return `La orden se abrió el ${diaCorto(apertura)}: no puede ser antes.`;
  return null;
}

/** El día que viaja a la base: `null` si es hoy (vale la hora en que se anota). */
export function diaParaLaBase(dia: string, hoy: string): string | null {
  return dia === hoy ? null : dia;
}

// ---------- Corregir, eliminar y restaurar, con su historia (ADR-0570, actividad 3) ----------
// Felipe (2026-10-29): «editar con facilidad, eliminar con historial de cambio y comentario para entender qué pasó». Cualquier «Terminé» —de cualquier día, no solo el último— se
// corrige (cantidades, fallas y día) o se elimina, siempre con su motivo, y lo eliminado se restaura. Nada se borra: la base deshace lo viejo y anota lo nuevo en un solo paso, y cada
// cambio queda en `produccion_cambios`. Nada de esto decide algo nuevo: los rechazos son los de 20261029173000, con sus mismos hints.

export const RPC_CORREGIR_ANOTACION = "corregir_anotacion_orden";
export const RPC_ELIMINAR_ANOTACION = "eliminar_anotacion_orden";
export const RPC_RESTAURAR_ANOTACION = "restaurar_anotacion_orden";
export const RPC_COMENTAR_ORDEN = "comentar_orden";
/** ADR-0570, actividad 4: un líder deja pasar al stock una orden con tela declarada y sin anotar (queda en la historia como un cambio «sin_tela»). */
export const RPC_PERMITIR_SIN_TELA = "permitir_pasar_sin_tela";
export const MAX_MOTIVO_CAMBIO = 300;
export const MAX_NOTA_ORDEN = 500;
/** Lo que pasa casi siempre, a un toque; lo demás se escribe. */
export const MOTIVOS_CORREGIR = ["Cantidad equivocada", "Fecha equivocada", "Era de otra talla o color", "Se anotó dos veces"] as const;
export const MOTIVOS_QUITAR_MARCA = ["Todavía no se hizo", "Se marcó por error"] as const;
export const MOTIVOS_RESTAURAR = ["Se eliminó por error", "Sí se hizo"] as const;
/** Los atajos de «por qué se agrega tarde» (ADR-0586): lo que de verdad pasa en el Taller cuando un paso hecho no quedó anotado. */
export const MOTIVOS_PASO_TARDE = ["Se olvidó anotarlo", "Lo hizo un servicio y no se registró"] as const;

export type FallaGuardada = TermineGuardado["fallas"][number];

/** Un «Terminé» vivo de la historia, listo para corregirlo: sus filas, su fase, cómo quedó y su día. */
export type AnotacionCorregible = {
  ids: string[];
  faseClave: FaseClave;
  faseNombre: string;
  buenas: Record<string, number>;
  fallas: FallaGuardada[];
  dia: string;
};

function anotacionCorregible(g: readonly EventoTiempo[], faseClave: FaseClave, faseNombre: string): AnotacionCorregible {
  const buenas: Record<string, number> = {};
  const fallas: FallaGuardada[] = [];
  for (const x of g) {
    if (!x.varianteId) continue;
    if (x.tipo === "avance") buenas[x.varianteId] = (buenas[x.varianteId] ?? 0) + x.cantidad;
    else if (x.destino) fallas.push({ varianteId: x.varianteId, destino: x.destino, cantidad: x.cantidad, motivo: x.motivo ?? "" });
  }
  return { ids: g.map((x) => x.id), faseClave, faseNombre, buenas, fallas, dia: fechaLimaDe(g[0].cuando) };
}

const totalBuenas = (t: TermineGuardado | null): number => (t ? t.buenas.reduce((s, b) => s + b.cantidad, 0) : 0);
const totalAnotado = (t: TermineGuardado | null): number => totalBuenas(t) + (t ? t.fallas.reduce((s, f) => s + f.cantidad, 0) : 0);

function textoFallasGuardadas(fallas: readonly FallaGuardada[]): string {
  const porDestino = { arreglo: 0, segunda: 0, perdida: 0 } as Record<DestinoFalla, number>;
  for (const f of fallas) porDestino[f.destino] += f.cantidad;
  return textoFallas(porDestino);
}

/** Qué cambió de un «Terminé» a otro, en palabras: «Negro M: 25 → 23 · con falla: 2 segundas · del mié 28 oct al jue 29 oct». `null` si no se ve diferencia. */
export function queCambio(antes: TermineGuardado, despues: TermineGuardado, lineas: readonly LineaPagina[]): string | null {
  const partes: string[] = [];
  const orden = lineas.map((l) => l.varianteId);
  const ids = [...new Set([...antes.buenas, ...despues.buenas].map((b) => b.varianteId))].sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
  const de = (t: TermineGuardado, id: string) => t.buenas.find((b) => b.varianteId === id)?.cantidad ?? 0;
  for (const id of ids) {
    const a = de(antes, id);
    const d = de(despues, id);
    if (a === d) continue;
    const l = lineas.find((x) => x.varianteId === id);
    partes.push(`${l ? `${l.colorNombre ?? "Sin color"} ${l.talla ?? "Única"}` : "Otra talla"}: ${a} → ${d}`);
  }
  const fa = textoFallasGuardadas(antes.fallas);
  const fd = textoFallasGuardadas(despues.fallas);
  if (fa !== fd) partes.push(fd ? `con falla: ${fd}` : "sin fallas");
  const da = antes.hecho ? fechaLimaDe(antes.hecho) : null;
  const dd = despues.hecho ? fechaLimaDe(despues.hecho) : null;
  if (da && dd && da !== dd) partes.push(`del ${diaCorto(da)} al ${diaCorto(dd)}`);
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** Un cambio como entrada de la historia, en el momento en que se hizo: qué se cambió, de cuánto a cuánto y por qué. Una eliminación trae su «Restaurar». */
function entradaDeCambio(c: CambioOrden, lineas: readonly LineaPagina[]): EntradaDeTiempo {
  const fase = c.faseNombre ?? "";
  const porque = c.texto ? `Por qué: ${c.texto}` : null;
  let titulo: string;
  let cuanto: string | null = null;
  let detalle: string | null = porque;
  if (c.accion === "nota") {
    titulo = "Nota";
    detalle = c.texto;
  } else if (c.accion === "sin_tela") {
    titulo = "Dejó guardar sin tela";
  } else if (c.accion === "tipo") {
    ({ titulo, detalle } = entradaDeCambioDeTipo(c.pasoAMuestra, c.texto));
  } else if (c.accion === "plan") {
    titulo = "Cambió las cantidades";
    detalle = c.texto;
  } else if (c.accion === "datos") {
    titulo = "Cambió los datos de la orden";
    detalle = null;
  } else if (c.accion === "paso_tarde") {
    titulo = `Agregó ${fase} tarde`;
    cuanto = c.tarde && c.tarde.prendas > 0 ? `${cuantas(c.tarde.prendas, "prenda", "prendas")} ya ${c.tarde.prendas === 1 ? "hecha" : "hechas"}` : null;
    const quienLoHizo = c.tarde ? (c.tarde.quien === "servicio" ? `Afuera${c.tarde.proveedorNombre ? ` con ${c.tarde.proveedorNombre}` : ", pendiente de registrar"}` : "En el Taller") : null;
    // El día real que eligió el líder (la Salida y la Vuelta de un servicio se ven el día en que se anotaron).
    const diaReal = c.tarde?.hecho && c.tarde.prendas > 0 && fechaLimaDe(c.tarde.hecho) !== fechaLimaDe(c.cuando) ? `${c.tarde.quien === "servicio" ? "volvió" : "hecho"} el ${diaCorto(fechaLimaDe(c.tarde.hecho))}` : null;
    detalle = [quienLoHizo, diaReal, porque].filter(Boolean).join(" · ") || null;
  } else if (c.objeto === "marca") {
    titulo = c.accion === "restaurar" ? `Volvió a marcar ${fase} como hecho` : `Quitó la marca de ${fase}`;
  } else if (c.accion === "corregir") {
    titulo = `Corrigió lo terminado en ${fase}`;
    const a = totalBuenas(c.antes);
    const d = totalBuenas(c.despues);
    cuanto = a !== d ? `${a} → ${d}` : null;
    detalle = [c.antes && c.despues ? queCambio(c.antes, c.despues, lineas) : null, porque].filter(Boolean).join(" · ") || null;
  } else if (c.accion === "eliminar") {
    titulo = `Eliminó lo terminado en ${fase}`;
    cuanto = cuantas(totalAnotado(c.antes), "prenda", "prendas");
    detalle = [c.antes?.hecho ? `del ${diaCorto(fechaLimaDe(c.antes.hecho))}` : null, porque].filter(Boolean).join(" · ") || null;
  } else {
    titulo = `Restauró lo terminado en ${fase}`;
    cuanto = cuantas(totalAnotado(c.despues), "prenda", "prendas");
  }
  return {
    ids: [c.id],
    cuando: c.cuando,
    hora: horaLima(c.cuando),
    quien: c.quienNombre,
    tipo: c.accion,
    faseClave: null,
    titulo,
    detalle,
    cuanto,
    anulable: null,
    anulada: false,
    anotado: null,
    corregible: null,
    marcaViva: null,
    restaurable: c.accion === "eliminar" && !c.restaurado ? { cambioId: c.id, marca: c.objeto === "marca" } : null,
    restaurado: c.accion === "eliminar" && c.restaurado,
    corregida: false,
  };
}

/** Lo que cabe en la corrección, por talla y color: lo que falta en la fase más lo que ocupaba esta anotación (sus buenas, segundas y perdidas; un arreglo no ocupaba lugar). */
export function disponiblesParaCorregir(faltan: Readonly<Record<string, number>>, a: AnotacionCorregible): Record<string, number> {
  const salida: Record<string, number> = { ...faltan };
  for (const [id, n] of Object.entries(a.buenas)) salida[id] = (salida[id] ?? 0) + n;
  for (const f of a.fallas) if (f.destino !== "arreglo") salida[f.varianteId] = (salida[f.varianteId] ?? 0) + f.cantidad;
  return salida;
}

/** Las filas de falla de una anotación, como las escribe la hoja (y el motivo que comparten). */
export function fallasDeLaAnotacion(a: AnotacionCorregible): { fallas: FallaBorrador[]; motivo: string } {
  return { fallas: a.fallas.map((f) => ({ varianteId: f.varianteId, cantidad: String(f.cantidad), destino: f.destino })), motivo: a.fallas[0]?.motivo ?? "" };
}

/** Lo que impide guardar las cantidades corregidas: nada anotado (eso es «Eliminar») o más buenas de las que caben en una talla y color sin fallas (con fallas lo dice `problemasDeFallas`). */
export function problemaDeCantidadesCorregidas(
  disponibles: Readonly<Record<string, number>>,
  cantidades: Readonly<Record<string, string>>,
  fallas: readonly FallaBorrador[],
  nombreDe: (varianteId: string) => string
): string | null {
  const conFalla = fallasPorVariante(fallas);
  for (const [id, s] of Object.entries(cantidades)) {
    const n = enteroDe(s ?? "0");
    const tope = disponibles[id] ?? 0;
    if (!conFalla.has(id) && n > tope) return `En ${nombreDe(id)} caben ${tope}: anotaste ${n}.`;
  }
  const total = Object.values(cantidades).reduce((s, x) => s + enteroDe(x ?? "0"), 0) + totalFallas(fallas);
  return total === 0 ? "Si no quedó nada de esta anotación, usa «Eliminar»." : null;
}

/** ¿La corrección es igual a como estaba? Entonces no hay nada que guardar (la base repite: `corregir_sin_cambios`). */
export function correccionSinCambios(a: AnotacionCorregible, cantidades: Readonly<Record<string, string>>, fallas: readonly FallaBorrador[], motivoFalla: string, dia: string): boolean {
  if (dia !== a.dia) return false;
  const ids = new Set([...Object.keys(a.buenas), ...Object.keys(cantidades)]);
  for (const id of ids) if ((a.buenas[id] ?? 0) !== enteroDe(cantidades[id] ?? "0")) return false;
  const clave = (f: { variante_id: string; destino: string; cantidad: number; motivo: string }) => `${f.variante_id}:${f.destino}:${f.cantidad}:${f.motivo}`;
  const antes = a.fallas.map((f) => clave({ variante_id: f.varianteId, destino: f.destino, cantidad: f.cantidad, motivo: f.motivo })).sort();
  const ahora = lineasDeFallas(fallas, motivoFalla).map(clave).sort();
  return antes.length === ahora.length && antes.every((x, i) => x === ahora[i]);
}

/** El motivo de un cambio: obligatorio y de hasta 300 letras (la base repite: `cambio_sin_motivo`, `cambio_motivo_largo`). `null` = se puede. */
export function problemaDeMotivoCambio(motivo: string): string | null {
  if (motivo.trim() === "") return "Cuenta por qué: queda en la historia de la orden.";
  if (motivo.trim().length > MAX_MOTIVO_CAMBIO) return `El motivo es muy largo: hasta ${MAX_MOTIVO_CAMBIO} letras.`;
  return null;
}

/** Una nota del equipo: no vacía y de hasta 500 letras (la base repite: `nota_vacia`, `nota_larga`). */
export function problemaDeNota(texto: string): string | null {
  if (texto.trim() === "") return "Escribe la nota.";
  if (texto.trim().length > MAX_NOTA_ORDEN) return `La nota es muy larga: hasta ${MAX_NOTA_ORDEN} letras.`;
  return null;
}

// ---------- «Lo anotado aquí»: corregir desde el paso (ADR-0586, actividad 3; Felipe 2026-10-31) ----------
// Lo mismo que el lápiz de la historia, a un toque desde el paso abierto: sus «Terminé» y sus prendas con falla, que se corrigen, y sus Salidas y Vueltas, que se anulan. No hay regla
// nueva: el lápiz aparece solo si la historia ya se lo pone (`corregible` o `anulable`, que vienen de la base). Lo hace quien opera el Taller, no solo el líder (Felipe lo eligió al verlo):
// la colaboradora que se equivocó arregla su propio dato, siempre con motivo y con «Restaurar». Un hito (Ploteo) no entra: su marca tiene su propio botón (ADR-0586 act. 2).
// Una Salida o una Vuelta viva que ya no se anula SIGUE en la lista, sin lápiz y con su porqué (revisión del 2026-11-01): si desapareciera, la colaboradora creería que se borró. La base
// tiene un solo motivo para cada una cuando sigue viva (`fn_produccion_salida_anulable` → `anular_ya_volvio`; `fn_produccion_vuelta_anulable` → `anular_ya_avanzo`); la prueba lo lee.

/** Lo anotado en un paso que sigue vivo, de lo más reciente a lo más viejo: lo que se corrige o se anula, y las Salidas y Vueltas que ya no. */
export function anotadoDelPaso(fase: FasePagina, p: OrdenPagina, hoy: string): EntradaDeTiempo[] {
  if (fase.hito) return [];
  return lineaDeTiempoAgrupada(p, hoy)
    .flatMap((d) => d.entradas)
    .filter((e) => e.faseClave === fase.clave && (e.corregible !== null || e.anulable !== null || ((e.tipo === "salida" || e.tipo === "vuelta") && !e.anulada)));
}

/** Una fila de «Lo anotado aquí»: qué fue y cuándo pasó (el paso ya se nombra arriba, y quién lo anotó está en la historia: Felipe 2026-12-04, «solo mostrar información
 *  necesaria»), y debajo lo de la historia que las distingue («2 de Beige · S»): dos «Terminó» del mismo día se verían iguales sin eso. `fija`: por qué ya no se cambia
 *  (sin lápiz), en una línea corta. */
export function filaDelPaso(e: EntradaDeTiempo): { que: string; cuando: string; cuanto: string | null; detalle: string | null; fija: string | null } {
  const que = e.tipo === "salida" ? "Salida" : e.tipo === "vuelta" ? "Vuelta" : e.tipo === "falla" ? "Prendas con falla" : "Terminó";
  const fija =
    e.corregible || e.anulable
      ? null
      : e.tipo === "salida"
        ? "Ya no se anula: primero anula su vuelta."
        : e.tipo === "vuelta"
          ? "Ya no se anula: el paso siguiente ya las usó."
          : null;
  return { que, cuando: `${diaCorto(fechaLimaDe(e.cuando))}, ${e.hora}`, cuanto: e.cuanto, detalle: e.detalle, fija };
}

/** La fase de una anotación de la historia, para abrir su hoja. */
export function faseDeLaAnotacion(fases: readonly FasePagina[], faseClave: FaseClave | null): FasePagina | null {
  return fases.find((f) => f.clave === faseClave) ?? null;
}

// ---------- Salida y Vuelta de un servicio (ADR-0400, decisión 4; actividad 4) ----------
// Lo que sale a un servicio se anota como «Salida» y lo que vuelve como «Vuelta», por talla y color. Nada de esto decide algo nuevo: los topes y los motivos son los de
// `registrar_salida` y `registrar_vuelta` (20261014155000), con sus mismos hints; `lib/orden-pagina-reglas.test.ts` lee la migración y exige que coincidan.

/** Lo que todavía se puede mandar a un servicio, por talla y color (solo las que tienen algo): lo que entró a la fase menos lo que ya salió. Es el valor de fábrica de «Salida». */
export function cantidadesQuePuedenSalir(f: FasePagina): Record<string, number> {
  const salida: Record<string, number> = {};
  for (const v of f.porVariante) {
    const n = Math.max(v.entrada - v.salieron, 0);
    if (n > 0) salida[v.varianteId] = n;
  }
  return salida;
}

/**
 * Lo que «Salida» trae escrito de fábrica. Es lo que puede salir, salvo en la primera fase (Corte): ahí lo que la base deja mandar es el plan más 3 prendas en cada talla
 * y color (el margen por si se corta de más), y precargarlo entero hacía que las prendas pedidas salieran de más. De fábrica parte del plan (menos lo que ya salió), que es lo que se pidió;
 * el margen sigue como tope en `cantidadesQuePuedenSalir` y quien cortó de más lo escribe a mano. Es el mismo criterio de `cantidadesQueFaltan` para «Terminé».
 */
export function cantidadesDeFabricaDeSalida(f: FasePagina, fases: readonly FasePagina[]): Record<string, number> {
  const tope = cantidadesQuePuedenSalir(f);
  if (!esPrimeraFase(f, fases)) return tope;
  const salida: Record<string, number> = {};
  for (const v of f.porVariante) {
    const n = Math.min(tope[v.varianteId] ?? 0, Math.max((v.plan ?? v.entrada) - v.salieron, 0));
    if (n > 0) salida[v.varianteId] = n;
  }
  return salida;
}

/** Lo que está afuera con el servicio, por talla y color (solo las que tienen algo): lo que salió menos lo que ya volvió, buenas, segundas o faltantes. Es el valor de fábrica de «Vuelta». */
export function cantidadesAfuera(f: FasePagina): Record<string, number> {
  const afuera: Record<string, number> = {};
  for (const v of f.porVariante) if (v.afuera > 0) afuera[v.varianteId] = v.afuera;
  return afuera;
}

/** La misma lectura de una celda que `lineasDeModeloExistente`: entero, de cero en adelante; lo vacío o ilegible es cero. */
const celdaEntera = (texto: string | undefined): number => Math.max(Math.floor(Number(texto) || 0), 0);

export type ProblemaDeSalida = { hint: "salida_sin_lineas" | "salida_excede"; texto: string };

/** Lo que la base rechazaría de una Salida: ninguna talla y color con algo, o más de lo que puede salir. Una frase por talla y color que se pasa. */
export function problemasDeSalida(f: FasePagina, cantidades: Readonly<Record<string, string>>, nombreDe: (varianteId: string) => string): ProblemaDeSalida[] {
  const tope = cantidadesQuePuedenSalir(f);
  const escritas = f.porVariante.map((v) => ({ id: v.varianteId, n: celdaEntera(cantidades[v.varianteId]) })).filter((l) => l.n > 0);
  if (escritas.length === 0) return [{ hint: "salida_sin_lineas", texto: "Escribe cuántas mandas en al menos una talla y color." }];
  const problemas: ProblemaDeSalida[] = [];
  for (const l of escritas) {
    const puede = tope[l.id] ?? 0;
    if (l.n > puede) problemas.push({ hint: "salida_excede", texto: puede > 0 ? `De ${nombreDe(l.id)} solo puedes mandar ${puede}: escribiste ${l.n}.` : `De ${nombreDe(l.id)} no hay nada listo para mandar.` });
  }
  return problemas;
}

/** Las líneas de `registrar_salida`: las tallas y colores con algo mayor que cero, en el orden de la fase. */
export function lineasDeSalida(f: FasePagina, cantidades: Readonly<Record<string, string>>): { variante_id: string; cantidad: number }[] {
  return f.porVariante.map((v) => ({ variante_id: v.varianteId, cantidad: celdaEntera(cantidades[v.varianteId]) })).filter((l) => l.cantidad > 0);
}

/** Lo que se anota de una Vuelta, por talla y color: las que volvieron buenas, las segundas y las que faltaron (cada tabla, sus celdas como texto). */
export type CantidadesDeVuelta = { buenas: Readonly<Record<string, string>>; segundas: Readonly<Record<string, string>>; faltantes: Readonly<Record<string, string>> };

export type LineaDeVuelta = { variante_id: string; buenas: number; segundas: number; faltantes: number; motivo: string | null };

/** Las líneas de `registrar_vuelta`: solo las tallas y colores con algo; el «qué pasó» viaja en las que traen segundas o faltantes (la base lo pide por línea). */
export function lineasDeVuelta(f: FasePagina, c: CantidadesDeVuelta, motivo: string): LineaDeVuelta[] {
  const que = motivo.trim();
  return f.porVariante
    .map((v) => ({ variante_id: v.varianteId, buenas: celdaEntera(c.buenas[v.varianteId]), segundas: celdaEntera(c.segundas[v.varianteId]), faltantes: celdaEntera(c.faltantes[v.varianteId]) }))
    .filter((l) => l.buenas + l.segundas + l.faltantes > 0)
    .map((l) => ({ ...l, motivo: l.segundas + l.faltantes > 0 && que !== "" ? que : null }));
}

export type ProblemaDeVuelta = { hint: "vuelta_sin_lineas" | "vuelta_excede" | "vuelta_sin_motivo"; texto: string };

/** Lo que la base rechazaría de una Vuelta: nada escrito, más de lo que está afuera (por talla y color) o segundas y faltantes sin decir qué pasó. */
export function problemasDeVuelta(f: FasePagina, c: CantidadesDeVuelta, motivo: string, nombreDe: (varianteId: string) => string): ProblemaDeVuelta[] {
  const afuera = cantidadesAfuera(f);
  const lineas = lineasDeVuelta(f, c, motivo);
  if (lineas.length === 0) return [{ hint: "vuelta_sin_lineas", texto: "Escribe cuántas volvieron en al menos una talla y color." }];
  const problemas: ProblemaDeVuelta[] = [];
  for (const l of lineas) {
    const hay = afuera[l.variante_id] ?? 0;
    const suma = l.buenas + l.segundas + l.faltantes;
    if (suma > hay) problemas.push({ hint: "vuelta_excede", texto: hay > 0 ? `De ${nombreDe(l.variante_id)} hay ${hay} afuera: anotaste ${suma}.` : `De ${nombreDe(l.variante_id)} no hay nada afuera.` });
  }
  if (lineas.some((l) => l.segundas + l.faltantes > 0) && motivo.trim() === "") problemas.push({ hint: "vuelta_sin_motivo", texto: "Cuéntanos qué pasó con lo que no volvió bueno." });
  return problemas;
}

/** Cuántas quedan afuera después de lo que se está anotando (nunca negativo). */
export function quedanAfuera(f: FasePagina, c: CantidadesDeVuelta): number {
  const anotadas = f.porVariante.reduce((s, v) => s + celdaEntera(c.buenas[v.varianteId]) + celdaEntera(c.segundas[v.varianteId]) + celdaEntera(c.faltantes[v.varianteId]), 0);
  return Math.max(Object.values(cantidadesAfuera(f)).reduce((a, b) => a + b, 0) - anotadas, 0);
}

/** El texto del aviso de una Salida: «Mandaste 48 prendas a Confecciones del Norte». */
export function textoMandaste(total: number, servicio: string): string {
  return `Mandaste ${cuantas(total, "prenda", "prendas")} a ${servicio}`;
}

/** El texto del aviso de una Vuelta: «Volvieron 40 prendas buenas de Confecciones del Norte». Sin buenas, dice lo que sí se anotó. */
export function textoVolvieron(o: { buenas: number; segundas: number; faltantes: number }, servicio: string): string {
  if (o.buenas > 0) return `Volvieron ${cuantas(o.buenas, "prenda buena", "prendas buenas")} de ${servicio}`;
  return `Anotaste lo que pasó con las prendas de ${servicio}`;
}

/** El renglón de abajo del aviso de una Vuelta: lo que no volvió bueno y, solo a quien ve costos, lo que se le debe al servicio por esa fase hasta ahora. */
export function detalleDeVuelta(o: { segundas: number; faltantes: number; devengado: number | null; numeroTexto: string }): string {
  const partes = [o.numeroTexto];
  if (o.segundas > 0) partes.push(cuantas(o.segundas, "segunda", "segundas"));
  if (o.faltantes > 0) partes.push(`${cuantas(o.faltantes, "no volvió", "no volvieron")}: queda anotado por qué`);
  if (o.devengado !== null && o.devengado > 0) partes.push(`se le deben ${soles(o.devengado)} hasta ahora`);
  return partes.join(" · ");
}

/** Lo que se le debe al servicio por la fase tras anotar, leído de la respuesta de `registrar_vuelta` (las fases con su estado). `null` si no viene o no es un número. */
export function devengadoDeLaRespuesta(respuesta: unknown, faseId: string): number | null {
  if (!Array.isArray(respuesta)) return null;
  const fase = respuesta.find((f): f is { id: string; devengado?: unknown } => typeof f === "object" && f !== null && (f as { id?: unknown }).id === faseId);
  const n = Number(fase?.devengado);
  return fase && fase.devengado !== null && fase.devengado !== undefined && Number.isFinite(n) ? n : null;
}

// ---------- Anular una salida o una vuelta (ADR-0400, actividad 4b; Felipe, 2026-10-15) ----------

/** El tope del «por qué» de una anulación (la base no lo limita; la hoja lo corta como el «qué pasó» de la Vuelta). */
export const MAX_MOTIVO_ANULACION = 200;

/** Lo que `anular_salida` / `anular_vuelta` rechazarían del motivo (hint `anular_sin_motivo`); `null` si lo aceptarían. */
export function problemaDeAnulacion(motivo: string): string | null {
  return motivo.trim() === "" ? "Cuéntanos por qué se anula." : null;
}

/** El nombre de la RPC que anula, según lo que se anula. */
export function rpcDeAnulacion(que: "salida" | "vuelta"): string {
  return que === "salida" ? RPC_ANULAR_SALIDA : RPC_ANULAR_VUELTA;
}

/** La frase de la hoja: lo que pasa con las prendas al anular, sin jerga. */
export function textoQuePasaAlAnular(que: "salida" | "vuelta"): string {
  return que === "salida"
    ? "Las prendas dejan de contarse como enviadas y esa salida se puede anotar de nuevo. Lo anotado no se borra: queda en la línea de tiempo."
    : "Las prendas buenas dejan de contarse como hechas y vuelven a estar afuera con el servicio. Lo anotado no se borra: queda en la línea de tiempo.";
}

/** El texto del aviso de éxito: «Anulaste la salida». */
export function textoAnulaste(que: "salida" | "vuelta"): string {
  return `Anulaste la ${que}`;
}

// ---------- Pasar la orden al stock, anularla y revertirla (ADR-0400, actividad 6; OK de Felipe, 2026-10-15) ----------
// Nada de esto decide algo nuevo: los candados y las frases son los de `cerrar_produccion` y `anular_produccion` (20261014160000), con sus mismos hints; `lib/orden-pagina-reglas.test.ts`
// lee la migración y exige que coincidan. Solo las BUENAS entran al stock: las segundas y las faltantes quedan anotadas en la Vuelta y su costo lo reparten las buenas.

export type PrendasAfuera = { fase: FasePagina; servicio: string; n: number };

/** La primera fase de la ruta con prendas todavía en un servicio, o `null` si no hay ninguna afuera. Con prendas afuera no se pasa al stock ni se anula (`cierre_con_prendas_afuera`, `anular_con_prendas_afuera`). */
export function prendasAfuera(fases: readonly FasePagina[]): PrendasAfuera | null {
  const f = [...fases].sort((a, b) => a.secuencia - b.secuencia).find((x) => x.afuera > 0);
  return f ? { fase: f, servicio: f.proveedorNombre ?? "un servicio", n: f.afuera } : null;
}

/** La frase de la base cuando hay prendas afuera: «Hay 20 prendas de Costura afuera con X: anota primero su vuelta (o los faltantes, con su motivo)». */
export function textoPrendasAfuera(a: PrendasAfuera): string {
  return `Hay ${cuantas(a.n, "prenda", "prendas")} de ${a.fase.nombre} afuera con ${a.servicio}: anota primero su vuelta (o los faltantes, con su motivo).`;
}

/** Lo terminado en la última fase, por talla y color (solo las que tienen algo): es lo máximo que puede entrar al stock y el valor de fábrica de «Guardar en el almacén del Taller». */
export function cantidadesTerminadas(fases: readonly FasePagina[]): Record<string, number> {
  const ultima = [...fases].sort((a, b) => a.secuencia - b.secuencia).at(-1);
  const salida: Record<string, number> = {};
  for (const v of ultima?.porVariante ?? []) if (v.hechas > 0) salida[v.varianteId] = v.hechas;
  return salida;
}

export function totalDeCierre(cantidades: Readonly<Record<string, string>>): number {
  return Object.values(cantidades).reduce((s, t) => s + celdaEntera(t), 0);
}

export type ProblemaDeCierre = { hint: "cierre_con_prendas_afuera" | "cierre_buenas_exceden" | "cierre_sin_buenas"; texto: string };

/**
 * Lo que la base rechazaría al pasar la orden al stock: prendas todavía afuera, más buenas de una talla y color que las terminadas en la última fase, o ninguna buena. Una frase por cada
 * talla y color que se pasa. `fases` vacío (una orden de antes de las fases) no tiene candado: no se usa esta hoja para esas órdenes.
 */
export function problemasDeCierre(fases: readonly FasePagina[], lineas: readonly LineaPagina[], cantidades: Readonly<Record<string, string>>, nombreDe: (varianteId: string) => string): ProblemaDeCierre[] {
  const afuera = prendasAfuera(fases);
  if (afuera) return [{ hint: "cierre_con_prendas_afuera", texto: textoPrendasAfuera(afuera) }];
  const tope = cantidadesTerminadas(fases);
  const ultima = [...fases].sort((a, b) => a.secuencia - b.secuencia).at(-1);
  const problemas: ProblemaDeCierre[] = [];
  for (const l of lineas) {
    const n = celdaEntera(cantidades[l.varianteId]);
    const puede = tope[l.varianteId] ?? 0;
    if (n > puede) problemas.push({ hint: "cierre_buenas_exceden", texto: `No puedes guardar ${n} de ${nombreDe(l.varianteId)}: en ${ultima?.nombre ?? "la última fase"} se terminaron ${puede}.` });
  }
  if (problemas.length === 0 && totalDeCierre(cantidades) === 0) return [{ hint: "cierre_sin_buenas", texto: "No salió ninguna prenda buena: si el lote se perdió, anula la orden en vez de guardarla." }];
  return problemas;
}

/** Las líneas de `cerrar_produccion`: una por talla y color de la orden, las que no se escribieron en cero (así toda línea queda contestada). */
export function lineasDeCierre(lineas: readonly LineaPagina[], cantidades: Readonly<Record<string, string>>): { variante_id: string; cantidad: number }[] {
  return lineas.map((l) => ({ variante_id: l.varianteId, cantidad: celdaEntera(cantidades[l.varianteId]) }));
}

export type ResumenDeCierre = { buenas: number; segundas: number; faltantes: number; costoTotal: number | null; costoPorPrenda: number | null };

/**
 * Lo que se lee en la hoja antes de confirmar: cuántas buenas entran, cuántas segundas y faltantes quedan anotadas sin entrar, y —solo para quien ve los costos del Taller— el costo real
 * hasta hoy repartido entre las buenas (la base lo calcula igual: tela y avíos del libro de insumos y lo devengado por los servicios, entre las buenas).
 */
export function resumenDeCierre(p: Pick<OrdenPagina, "fases" | "costos" | "permisos">, buenas: number): ResumenDeCierre {
  const segundas = p.fases.reduce((s, f) => s + f.segundas, 0);
  const faltantes = p.fases.reduce((s, f) => s + f.faltantes, 0);
  const costoTotal = p.permisos.veCostos && p.costos ? p.costos.totalRealHastaHoy : null;
  return { buenas, segundas, faltantes, costoTotal, costoPorPrenda: costoTotal !== null && buenas > 0 ? Math.round((costoTotal / buenas) * 100) / 100 : null };
}

/** Lo que dice la hoja «Guardar en el almacén del Taller» sobre qué pasa con el stock al confirmar (la misma frase de siempre salvo que las prendas ya estuvieran registradas). */
export function textoQuePasaConElStock(total: number, esMuestra: boolean, yaEstaba: boolean): string {
  if (esMuestra) return "La muestra se da por terminada";
  if (yaEstaba) return `${total === 1 ? "La prenda ya estaba registrada" : `Las ${total} prendas ya estaban registradas`}: no entra stock, la orden solo se cierra con su costo`;
  return `${total === 1 ? "Se guarda 1 prenda" : `Se guardan ${total} prendas`} en el almacén del Taller, sin ir todavía a ninguna sede, y cada talla queda en Movimientos`;
}

/** La casilla de la hoja «Guardar en el almacén del Taller» (solo un líder la cambia): para el caso de una orden que se abre después de que las prendas ya se cargaron en una sede. */
export const TEXTO_YA_ESTABA = {
  etiqueta: "Estas prendas ya estaban registradas en una sede",
  ayuda: "Márcala si ya las cargaste en una tienda (por ejemplo, como «Encontré prendas»). La orden se cierra con su costo, pero no suma al stock: así no se duplican. Solo un líder.",
  avisoParaOtros: "Un líder marcó que estas prendas ya estaban registradas en una sede: al guardar la orden no se suma stock.",
} as const;

/** El aviso de éxito: «48 prendas de Pantalón Lía quedaron guardadas en el almacén del Taller» (una muestra solo se da por terminada). */
export function textoPasasteAlStock(total: number, referencia: string, esMuestra: boolean, yaEstaba = false): string {
  if (!esMuestra && yaEstaba) return `Orden de ${referencia} cerrada: ${cuantas(total, "prenda", "prendas")} ya estaba${total === 1 ? "" : "n"} registrada${total === 1 ? "" : "s"}, no se sumó stock`;
  return esMuestra ? `Muestra ${referencia} terminada` : `${cuantas(total, "prenda", "prendas")} de ${referencia} ${total === 1 ? "quedó guardada" : "quedaron guardadas"} en el almacén del Taller`;
}

/** La tela y los avíos que vuelven al estante si se anula la orden: lo que ya se usó, una vez por insumo (el libro no sabe de colores: el usado es el mismo en cada fila de un insumo). */
export function insumosPorDevolver(insumos: readonly InsumoPagina[]): { nombre: string; texto: string }[] {
  const porInsumo = new Map<string, InsumoPagina>();
  for (const i of insumos) if (i.usado > (porInsumo.get(i.insumoId)?.usado ?? 0)) porInsumo.set(i.insumoId, i);
  return [...porInsumo.values()].filter((i) => i.usado > 0).map((i) => ({ nombre: i.nombre, texto: cantidadConUnidad(i.usado, i.unidad) }));
}

export type MotivoOrden = "reposicion" | "novedad";
export const RPC_CAMBIAR_DATOS_ORDEN = "cambiar_datos_de_orden";
export const RPC_CAMBIAR_PLAN_ORDEN = "cambiar_plan_de_orden";

/** Los datos de la orden, en una línea: «Reposición · va a Tienda TRU · muestra aprobada por Claudia». `null` si no dice nada. */
export function textoDatosDeLaOrden(o: Pick<OrdenPagina["orden"], "motivoOrden" | "tiendaDestino" | "muestraAprobadaPor">): string | null {
  const partes = [o.motivoOrden === "reposicion" ? "Reposición" : o.motivoOrden === "novedad" ? "Novedad" : null, o.tiendaDestino ? `va a ${o.tiendaDestino}` : null, o.muestraAprobadaPor ? `muestra aprobada por ${o.muestraAprobadaPor}` : null].filter(Boolean);
  return partes.length > 0 ? partes.join(" · ") : null;
}

/** Lo que el plan no puede ser: menos de lo cortado, o dejar la orden sin prendas. Vacío si se puede guardar. `cortado` es lo ya anotado en la primera fase. */
export function problemasDelPlan(filas: readonly { nombre: string; cantidad: number | null; cortado: number }[], motivo: string): string[] {
  const p: string[] = [];
  if (filas.some((f) => f.cantidad === null)) p.push("Cada cantidad es un número entero, cero o más.");
  for (const f of filas) if (f.cantidad !== null && f.cantidad < f.cortado) p.push(`De ${f.nombre} ya se cortaron ${f.cortado}: el plan no puede ser menos.`);
  if (filas.length > 0 && filas.every((f) => f.cantidad === 0)) p.push("La orden se quedaría sin prendas: mejor anúlala.");
  if (motivo.trim() === "") p.push("Escribe por qué cambia el plan.");
  return p;
}

/** Los avíos declarados que todavía no se descontaron: salen solos del estante al pasar al stock (ADR-0614, actividad 13). */
export function aviosQueSaldranSolos(insumos: readonly Pick<InsumoPagina, "tipo" | "nombre" | "usado" | "cantidadPlan">[]): string[] {
  return insumos.filter((i) => i.tipo === "avio" && i.usado < i.cantidadPlan).map((i) => i.nombre);
}

/** ¿Hay tela ya cortada? Tela usada y prendas en algún paso: anular tiene que preguntar qué se hace con ella (ADR-0614, P-05 de Felipe). Es la misma cuenta de `fn_orden_tiene_tela_cortada`. */
export function tieneTelaCortada(o: Pick<OrdenPagina, "fases" | "insumos">): boolean {
  return o.insumos.some((i) => i.tipo === "tela" && i.usado > 0) && o.fases.some((f) => f.hechas > 0 || f.salieron > 0);
}

export const RPC_ANULAR_CON_TELA_CORTADA = "anular_orden_con_tela_cortada";

export type DestinoDeLoCortado = "otra_orden" | "liquidar" | "botar";

/** Qué falta para anular una orden con tela cortada. `null` si se puede. */
export function problemaDelDestino(e: { destino: DestinoDeLoCortado | null; motivo: string; ordenDestino: string }): string | null {
  if (e.destino === null) return "Di qué se hace con lo cortado.";
  if (e.destino === "otra_orden" && e.ordenDestino === "") return "Elige a qué orden pasa la tela.";
  if (e.motivo.trim() === "") return "Escribe por qué se anula.";
  return null;
}

/** El aviso de éxito de anular: «Orden de Pantalón Lía anulada». */
export function textoAnulasteLaOrden(referencia: string): string {
  return `Orden de ${referencia} anulada`;
}

/** Lo que dice la hoja de revertir: qué pasa con el stock según lo que se cerró (una muestra no tocó el stock). */
export function textoQuePasaAlRevertir(o: { inventariadoEn: string | null; cantidadBuenas: number | null; ingresoAlStock?: IngresoAlStock }): string {
  if (o.ingresoAlStock === "ya_estaba") return "La orden vuelve a estar en proceso. Esas prendas ya estaban registradas en una sede: no entraron al stock al cerrar, así que no hay stock que devolver. La marca «ya estaban registradas» se quita y hay que decidirla otra vez al volver a cerrar.";
  return o.inventariadoEn
    ? `Las ${o.cantidadBuenas ?? 0} prendas salen del stock del Taller (queda un movimiento de reversión: la entrada original no se borra) y la orden vuelve a estar en proceso, para corregir las buenas o los costos. El costo de la prenda vuelve al que tenía antes de este cierre.`
    : "La muestra vuelve a estar en proceso. No había stock que devolver.";
}
