import type { RecepcionReciente } from "./compras-reglas";
import { diaLima } from "./fechas-lima";
import { listaDicha } from "./lista-dicha";
import { prendasPorTerminar, type EnvioPorTerminar } from "./por-terminar-reglas";
import type { EnvioEnPortada, PrendaDeEnvio } from "./portada-de-recibir-reglas";
import { esEnvioSinAviso } from "./recepcion-conteo-reglas";
import { normalizarBusqueda } from "./recepcion-envio-busqueda";
import type { EnvioPorAbrir, OrdenDirecta } from "./recepcion-envio-reglas";
import { DIAS_PARA_RESALTAR } from "./recepcion-salida-reglas";
import { agruparPorEnvio, marcasDelEnvio, nombreSinEnvio, soloTerminados, type EnvioRecibido } from "./recibido-por-envio-reglas";
import { diasEntre } from "./tabla-viva-reglas";

// «Envíos» de Recibir mercadería en UNA sola lista (Felipe 2026-11-17, propuesta «C · Índice» de docs/maquetas/recibir-envios-2026-11): hasta
// ese día la pantalla tenía tres (los envíos por recibir, lo que quedó por terminar y lo terminado) y un envío a medias salía en dos de ellas y
// en un aviso. Aquí cada envío es UNA fila con UN estado, y lo que ya entró al stock es su avance, no otra fila. Lógica pura: la pantalla
// (`components/recepcion-envio/EnviosDeLaSede.tsx`) solo la dibuja con la tabla con superpoderes.
//
// ADR-0781 (Felipe 2026-12-29, «en tres toques»): la portada dice qué toca hacer. Cuatro pestañas por lo que hay que hacer —terminar, cerrar,
// esperar, mirar—, arriba el envío que se sigue y los que solo falta cerrar, y cada fila con las fotos de lo que trae.

/** En qué va un envío, de lo que falta más a lo que no falta nada. */
export type EstadoDeEnvio = "sin_guia" | "en_camino" | "contando" | "por_terminar" | "terminado";
const ESTADOS_DE_ENVIO: readonly EstadoDeEnvio[] = ["sin_guia", "en_camino", "contando", "por_terminar", "terminado"];
export const TEXTO_ESTADO: Record<EstadoDeEnvio, string> = {
  sin_guia: "Sin guía",
  en_camino: "En camino",
  contando: "Contando",
  por_terminar: "Por terminar",
  terminado: "Terminado",
};

export type FilaDeEnvio = {
  /** La clave de la fila: el envío (`despachos.id`), la orden sin guía o, en una llegada sin envío, su lote. */
  clave: string;
  estado: EstadoDeEnvio;
  /** «ENV-000061», «OC-000465»; `null` en una llegada sin envío. */
  numero: string | null;
  /** Lo que se dice donde no hay número: «Sin envío», «Llegó con el alta». */
  sinNumero: string | null;
  marcas: string[];
  proveedores: string[];
  /** El instante (ISO) por el que se ordena: cuándo salió (en camino, contando), cuándo se terminó de contar (por terminar) o cuándo llegó
   *  (terminado). `null`: una orden sin guía todavía no salió. */
  instante: string | null;
  /** Las prendas del envío; `null` si todavía no se sabe (uno que llegó sin aviso y nadie contó, o uno por terminar). */
  unidades: number | null;
  contadas: number;
  /** Lo que ya entró, dañadas incluidas (entran aparte): con esto se mide si el envío calza. */
  enStock: number;
  /** De lo que entró, las dañadas: no están a la venta y no se dicen «en el stock». */
  danadas: number;
  /** Prendas del envío que todavía no están en el stock (contadas o de la guía). */
  faltan: number;
  /** Se cierra sin decidir nada (`EnvioEnPortada.calza`). */
  calza: boolean;
  /** Con qué versión se cierra o se anula desde aquí; `null` si la base todavía no la manda (entonces se entra al envío). */
  version: number | null;
  /** Marcas a las que hay que elegirles proveedor antes de cerrar. */
  sinProveedor: string[];
  /** Hasta 8 prendas de lo que trae, primero lo que falta; `[]` si la base todavía no las manda. */
  prendas: PrendaDeEnvio[];
  /** Cuántas prendas distintas trae. */
  modelos: number;
  /** Los nombres de todas sus prendas: se busca un envío por lo que trae. */
  nombres: string[];
  /** Solo en «por terminar»: qué falta, dicho («79 por separar», «43 por poner tallas»). */
  queFalta: string[];
  /** Quien mira hizo la orden: no la recibe (decisión 17). */
  creadoPorMi: boolean;
  sinAviso: boolean;
  /** ADR-0721: cuántas bolsas trae el fardo (0 si no es un fardo de bolsas). */
  bolsas: number;
  /** A dónde lleva la fila: el envío que se sigue recibiendo o que falta terminar. `null`: se abre en su lugar (una hoja). */
  href: string | null;
  /** Los originales, para lo que la fila abre. */
  envio?: EnvioPorAbrir;
  orden?: OrdenDirecta;
  recibido?: EnvioRecibido;
};

const queFaltaDe = (e: EnvioPorTerminar): string[] => {
  const partes = [e.porSeparar ? `${e.porSeparar} por separar` : null, e.porDetallar ? `${e.porDetallar} por poner tallas` : null, e.porCrear ? `${e.porCrear} por crear` : null].filter((x): x is string => x !== null);
  return partes.length ? partes : [`${prendasPorTerminar(e)} por terminar`];
};

const prendasDe = (p: EnvioEnPortada | undefined): Pick<FilaDeEnvio, "version" | "prendas" | "modelos" | "nombres"> => ({ version: p?.version ?? null, prendas: p?.prendas ?? [], modelos: p?.modelos ?? 0, nombres: p?.nombres ?? [] });

const marcasDe = (e: EnvioRecibido): string[] => marcasDelEnvio(e).flatMap((m) => (m.marca ? [m.marca] : []));

/**
 * Las filas de la sede: una por envío. Un envío que se sigue recibiendo o que quedó por terminar NO sale además como terminado (lo que ya entró
 * al stock es su avance); uno por terminar toma de sus llegadas las marcas, los proveedores y lo que ya entró, si están entre las recientes.
 */
export function filasDeLaSede(o: {
  envios: readonly EnvioPorAbrir[];
  ordenes: readonly OrdenDirecta[];
  /** Lo que ya se contó y lo que ya entró al stock de cada envío abierto (`fn_envios_a_medias`), por id. */
  aMedias?: Readonly<Record<string, { enStock: number; contadas: number }>>;
  /** De quién es cada envío sin aviso abierto, por id: los nombres de sus proveedores. */
  proveedoresSinAviso?: Readonly<Record<string, readonly string[]>>;
  /** Lo que la portada sabe de cada envío (`fn_portada_de_recibir`), por id; `null` con una base que todavía no la tiene. */
  portada?: Readonly<Record<string, EnvioEnPortada>> | null;
  porTerminar: readonly EnvioPorTerminar[];
  recibidos: readonly RecepcionReciente[];
}): FilaDeEnvio[] {
  const abiertos = new Set(o.envios.map((e) => e.id));
  const pendientes = o.porTerminar.filter((e) => !abiertos.has(e.despachoId));
  const sinTerminar = new Set([...abiertos, ...pendientes.map((e) => e.despachoId)]);
  const grupos = agruparPorEnvio(o.recibidos);
  const grupoDe = new Map(grupos.filter((g) => g.numero !== null).map((g) => [g.clave, g]));

  const deEnvios = o.envios.map((e): FilaDeEnvio => {
    const sinAviso = esEnvioSinAviso(e);
    const medias = o.aMedias?.[e.id];
    const p = o.portada?.[e.id];
    const contadas = p?.contadas ?? medias?.contadas ?? 0;
    const enStock = p?.enStock ?? medias?.enStock ?? 0;
    // Lo que falta lo dice la base línea por línea; sin ella (o en un fardo de bolsas, que no trae líneas), lo que decía el envío menos lo que entró.
    const delTotal = Math.max(0, Math.max(sinAviso ? 0 : e.unidades, contadas) - enStock);
    const faltan = p ? (!sinAviso && (e.bolsas ?? 0) > 0 ? Math.max(p.faltan, delTotal) : p.faltan) : delTotal;
    return {
      clave: e.id,
      estado: e.estado === "abierto" ? "contando" : "en_camino",
      numero: e.numero,
      sinNumero: null,
      marcas: sinAviso && p ? p.marcas : e.marcas,
      proveedores: !sinAviso ? e.proveedores : p ? [...p.proveedores, ...(p.proveedorPorConfirmar ? ["Proveedor por confirmar"] : [])] : [...(o.proveedoresSinAviso?.[e.id] ?? [])],
      instante: e.despachadoEn,
      // Uno que llegó sin aviso no trae líneas: lo que se sabe de él es lo que ya se contó.
      unidades: sinAviso ? (contadas > 0 ? contadas : null) : e.unidades,
      contadas,
      enStock,
      danadas: Math.min(enStock, p?.danadas ?? 0),
      faltan,
      calza: p ? p.calza : contadas > 0 && faltan === 0 && (sinAviso || contadas === e.unidades),
      sinProveedor: p?.sinProveedor ?? [],
      ...prendasDe(p),
      queFalta: [],
      creadoPorMi: e.creadoPorMi,
      sinAviso,
      bolsas: e.bolsas ?? 0,
      href: e.estado === "abierto" && !e.creadoPorMi ? `/recibir/envio/${e.id}` : null,
      envio: e,
    };
  });
  const deOrdenes = o.ordenes.map((orden): FilaDeEnvio => ({
    clave: orden.ordenId,
    estado: "sin_guia",
    numero: orden.numero,
    sinNumero: null,
    marcas: orden.marcas,
    proveedores: orden.proveedor ? [orden.proveedor] : [],
    instante: null,
    unidades: orden.unidadesPorEnviar,
    contadas: 0,
    enStock: 0,
    danadas: 0,
    faltan: orden.unidadesPorEnviar,
    calza: false,
    sinProveedor: [],
    ...prendasDe(undefined),
    queFalta: [],
    creadoPorMi: orden.creadaPorMi,
    sinAviso: false,
    bolsas: 0,
    href: null,
    orden,
  }));
  const dePendientes = pendientes.map((e): FilaDeEnvio => {
    const grupo = grupoDe.get(e.despachoId);
    return {
      clave: e.despachoId,
      estado: "por_terminar",
      numero: e.numero,
      sinNumero: e.numero ? null : "Envío",
      marcas: grupo ? marcasDe(grupo) : [],
      proveedores: grupo?.proveedores ?? [],
      instante: e.cerradoEn,
      unidades: null,
      contadas: 0,
      enStock: grupo?.unidades ?? 0,
      danadas: 0,
      faltan: prendasPorTerminar(e),
      calza: false,
      sinProveedor: [],
      ...prendasDe(o.portada?.[e.despachoId]),
      queFalta: queFaltaDe(e),
      creadoPorMi: false,
      sinAviso: false,
      bolsas: 0,
      href: `/recibir/envio/${e.despachoId}`,
    };
  });
  const deTerminados = soloTerminados(grupos, sinTerminar).map((e): FilaDeEnvio => ({
    clave: e.clave,
    estado: "terminado",
    numero: e.numero,
    sinNumero: e.numero ? null : nombreSinEnvio(e),
    marcas: marcasDe(e),
    proveedores: e.proveedores,
    instante: e.llegoEn ?? e.fecha,
    unidades: e.unidades,
    contadas: e.unidades,
    enStock: e.unidades,
    danadas: 0,
    faltan: 0,
    calza: false,
    sinProveedor: [],
    ...prendasDe(o.portada?.[e.clave]),
    queFalta: [],
    creadoPorMi: false,
    sinAviso: false,
    bolsas: 0,
    href: null,
    recibido: e,
  }));
  return ordenarPorInstante([...deEnvios, ...deOrdenes, ...dePendientes, ...deTerminados], "desc");
}

/** Del más nuevo al más antiguo (o al revés); lo que no tiene fecha va SIEMPRE al final, y a igual instante queda el orden que traía. */
export function ordenarPorInstante(filas: readonly FilaDeEnvio[], dir: "asc" | "desc"): FilaDeEnvio[] {
  const signo = dir === "asc" ? 1 : -1;
  const t = (f: FilaDeEnvio) => {
    const ms = f.instante ? Date.parse(f.instante) : NaN;
    return Number.isNaN(ms) ? null : ms;
  };
  return filas
    .map((f, i) => ({ f, i, t: t(f) }))
    .sort((a, b) => (a.t === b.t ? 0 : a.t === null ? 1 : b.t === null ? -1 : (a.t - b.t) * signo) || a.i - b.i)
    .map((x) => x.f);
}

/** Todo lo contado entró al stock y no queda nada de la guía sin contar: solo falta cerrarlo. */
export const soloFaltaCerrar = (f: FilaDeEnvio): boolean => f.estado === "contando" && f.contadas > 0 && f.faltan === 0;

/** Se abrió y nadie contó nada. */
export const sinNadaContado = (f: FilaDeEnvio): boolean => f.estado === "contando" && f.contadas === 0;

/**
 * Un envío sin aviso que nadie contó y lleva días abierto: casi siempre se abrió por error. Lo que toca es anularlo, no seguirlo (abrir la fila
 * igual entra al envío). Uno de hace un rato se sigue: puede que lo estén por contar. Uno de Compras no se anula aquí.
 */
export const paraAnular = (f: FilaDeEnvio, hoy: string): boolean =>
  f.sinAviso && sinNadaContado(f) && !f.creadoPorMi && f.version !== null && (diasDeLaFila(f, hoy) ?? 0) >= DIAS_PARA_RESALTAR;

/** Las cuatro vistas de la tarjeta, por lo que hay que hacer: terminar de contar, cerrar, esperar o solo mirar (ADR-0781). */
export type VistaDeEnvios = "terminar" | "cerrar" | "camino" | "cerrados";
export const VISTAS_DE_ENVIOS: readonly { clave: VistaDeEnvios; texto: string }[] = [
  { clave: "terminar", texto: "Por terminar" },
  { clave: "cerrar", texto: "Por cerrar" },
  { clave: "camino", texto: "En camino" },
  { clave: "cerrados", texto: "Cerrados" },
];

/** En qué vista va una fila: en una sola. */
export function vistaDe(f: FilaDeEnvio): VistaDeEnvios {
  if (f.estado === "terminado") return "cerrados";
  if (f.estado === "en_camino" || f.estado === "sin_guia") return "camino";
  return soloFaltaCerrar(f) ? "cerrar" : "terminar";
}

export function cuentaPorVista(filas: readonly FilaDeEnvio[]): Record<VistaDeEnvios, number> {
  const cuenta: Record<VistaDeEnvios, number> = { terminar: 0, cerrar: 0, camino: 0, cerrados: 0 };
  for (const f of filas) cuenta[vistaDe(f)] += 1;
  return cuenta;
}

/**
 * La tarjeta abre en «Por cerrar» (Felipe 2026-12-30: casi todo se recibe sin aviso, y lo que queda es cerrarlo); si ahí no hay nada, en la
 * primera vista que tiene algo, en el orden de lo que toca hacer.
 */
export function vistaInicial(filas: readonly FilaDeEnvio[]): VistaDeEnvios {
  const cuenta = cuentaPorVista(filas);
  if (cuenta.cerrar > 0) return "cerrar";
  return VISTAS_DE_ENVIOS.find((v) => cuenta[v.clave] > 0)?.clave ?? "cerrar";
}

/**
 * El envío que se sigue («Sigue aquí»): el más nuevo que alguien ya empezó a contar y todavía le falta; si no hay, uno contado que falta
 * terminar; si no, uno abierto que nadie contó. Quien hizo la orden no la recibe (decisión 17): el suyo no se le ofrece. `null`: nada a medias.
 */
export function envioQueSigue(filas: readonly FilaDeEnvio[]): FilaDeEnvio | null {
  const mias = ordenarPorInstante(filas.filter((f) => vistaDe(f) === "terminar" && !f.creadoPorMi && f.href), "desc");
  return mias.find((f) => f.estado === "contando" && f.contadas > 0) ?? mias.find((f) => f.estado === "por_terminar") ?? mias[0] ?? null;
}

/** Los que solo falta cerrar y quien mira puede cerrar. */
export const enviosPorCerrar = (filas: readonly FilaDeEnvio[]): FilaDeEnvio[] => filas.filter((f) => soloFaltaCerrar(f) && !f.creadoPorMi);

/** Cuántos días de calendario (Lima) lleva así; `null` sin fecha. */
function diasDeLaFila(f: FilaDeEnvio, hoy: string): number | null {
  const dia = diaLima(f.instante);
  return dia ? Math.max(0, -diasEntre(dia, hoy)) : null;
}

/** Hace cuánto, en la segunda línea de la fecha: en días hasta dos semanas, después en semanas y después en meses («Hace 7 semanas» se piensa; «hace
 *  49 días» hay que calcularlo). «Sin fecha» si no la tiene. */
export function haceCuanto(f: FilaDeEnvio, hoy: string): string {
  const dias = diasDeLaFila(f, hoy);
  if (dias === null) return "Sin fecha";
  if (dias <= 1) return dias === 0 ? "Hoy" : "Ayer";
  if (dias < 14) return `Hace ${dias} días`;
  return dias < 60 ? `Hace ${Math.floor(dias / 7)} semanas` : `Hace ${Math.floor(dias / 30)} meses`;
}

/** Lo que se puede poner en «Filtros»: cuándo llegó, de qué marca y en qué orden. Cada uno es una palabra con su prefijo (`c:`, `m:`, `o:`). */
const CUANDO: readonly { valor: string; texto: string; pasa: (dias: number) => boolean }[] = [
  { valor: "c:semana", texto: "Última semana", pasa: (d) => d <= 7 },
  { valor: "c:mes", texto: "Último mes", pasa: (d) => d <= 30 },
  { valor: "c:antes", texto: "Hace más de un mes", pasa: (d) => d > 30 },
];
const ORDEN: readonly { valor: string; texto: string }[] = [
  { valor: "o:antiguo", texto: "Más antiguo primero" },
  { valor: "o:menos", texto: "Menos avanzado primero" },
];

export type OpcionDeFiltro = { valor: string; texto: string; apartado: string; cantidad?: number };

/** Las opciones de «Filtros» para las filas de esta pestaña: una marca sale con cuántos envíos la traen. */
export function opcionesDeFiltro(filas: readonly FilaDeEnvio[]): OpcionDeFiltro[] {
  const marcas = new Map<string, number>();
  for (const f of filas) for (const m of new Set(f.marcas)) marcas.set(m, (marcas.get(m) ?? 0) + 1);
  return [
    ...CUANDO.map(({ valor, texto }) => ({ valor, texto, apartado: "Cuándo llegó" })),
    ...ORDEN.map((o) => ({ ...o, apartado: "Orden" })),
    ...[...marcas].sort(([a], [b]) => a.localeCompare(b, "es")).map(([m, cantidad]) => ({ valor: `m:${m}`, texto: m, apartado: "Marca", cantidad })),
  ];
}

/** Marcar o desmarcar uno. De los órdenes solo cabe uno: elegir otro lo reemplaza. */
export function alternarFiltro(puestos: readonly string[], valor: string): string[] {
  if (puestos.includes(valor)) return puestos.filter((x) => x !== valor);
  return [...(valor.startsWith("o:") ? puestos.filter((x) => !x.startsWith("o:")) : puestos), valor];
}

/** Cómo se dice un filtro puesto. */
export const textoDeFiltro = (valor: string): string => [...CUANDO, ...ORDEN].find((o) => o.valor === valor)?.texto ?? valor.slice(2);

/** Las filas que quedan con esos filtros, en su orden: del más nuevo al más antiguo si nadie pidió otro. Dos fechas o dos marcas suman; fecha y
 *  marca se cruzan. */
export function filtrarEnvios(filas: readonly FilaDeEnvio[], puestos: readonly string[], hoy: string): FilaDeEnvio[] {
  const cuando = CUANDO.filter((c) => puestos.includes(c.valor));
  const marcas = puestos.filter((x) => x.startsWith("m:")).map((x) => x.slice(2));
  const quedan = filas.filter((f) => {
    const dias = diasDeLaFila(f, hoy);
    return (cuando.length === 0 || (dias !== null && cuando.some((c) => c.pasa(dias)))) && (marcas.length === 0 || f.marcas.some((m) => marcas.includes(m)));
  });
  const enOrden = ordenarPorInstante(quedan, puestos.includes("o:antiguo") ? "asc" : "desc");
  if (!puestos.includes("o:menos")) return enOrden;
  return enOrden.map((f, i) => ({ f, i, p: parteEnStock(f) ?? 0 })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.f);
}

/** Qué parte ya está en el stock (0 a 1), para la barra y para ordenar; `null` si no hay avance que medir (en camino, sin contar). */
export function parteEnStock(f: FilaDeEnvio): number | null {
  if (f.estado === "terminado") return 1;
  if (f.estado !== "contando" || f.contadas === 0) return null;
  const total = f.enStock + f.faltan;
  return total > 0 ? f.enStock / total : null;
}

const n = (x: number) => x.toLocaleString("es-PE");
const prendas = (x: number) => `${n(x)} ${x === 1 ? "prenda" : "prendas"}`;

/** Las que quedaron a la venta: lo que entró menos las dañadas, que entran aparte. */
export const aLaVenta = (f: Pick<FilaDeEnvio, "enStock" | "danadas">): number => Math.max(0, f.enStock - f.danadas);
const dichasAparte = (x: number): string | null => (x > 0 ? `${n(x)} ${x === 1 ? "dañada" : "dañadas"} aparte` : null);

/** «36 prendas en el stock y 3 dañadas aparte»: lo que entró de uno o varios envíos, sin llamar «en el stock» a lo dañado. */
export function textoEnElStock(filas: readonly Pick<FilaDeEnvio, "enStock" | "danadas">[]): string {
  const buenas = filas.reduce((a, f) => a + aLaVenta(f), 0);
  return listaDicha([`${prendas(buenas)} en el stock`, dichasAparte(filas.reduce((a, f) => a + Math.min(f.enStock, f.danadas), 0))]);
}

/** «36 de 51 en el stock y 3 dañadas aparte»: cómo va uno que se está contando. */
export function textoVaEnElStock(f: Pick<FilaDeEnvio, "enStock" | "danadas" | "faltan">): string {
  return listaDicha([`${n(aLaVenta(f))} de ${n(f.enStock + f.faltan)} en el stock`, dichasAparte(Math.min(f.enStock, f.danadas))]);
}

/** Lo que dice la fila de cómo va, en una línea corta. */
export function textoAvance(f: FilaDeEnvio): string {
  if (f.estado === "por_terminar") return listaDicha([f.enStock > 0 ? `${n(f.enStock)} en el stock` : null, ...f.queFalta]) || "Falta terminarlo";
  if (f.estado === "terminado") return `${prendas(f.enStock)} en el stock`;
  if (f.estado !== "contando") return f.unidades ? `Compras anotó ${prendas(f.unidades)}` : "Sin cantidad anotada";
  if (sinNadaContado(f)) return "Nadie contó nada";
  if (f.faltan > 0) return `${f.faltan === 1 ? "Falta" : "Faltan"} ${n(f.faltan)} de ${n(f.enStock + f.faltan)}`;
  return textoEnElStock([f]);
}

/** El titular de «Sigue aquí»: qué falta, en pocas palabras. */
export function titularDeLoQueSigue(f: FilaDeEnvio): string {
  if (sinNadaContado(f)) return "Nadie contó nada";
  return f.faltan === 1 ? "Falta 1 prenda" : `Faltan ${n(f.faltan)} prendas`;
}

/** Las marcas de una fila, dichas: hasta tres, todas; con más, las dos primeras y cuántas más. `null` sin ninguna. */
export function marcasDichas(marcas: readonly string[]): string | null {
  if (marcas.length === 0) return null;
  return marcas.length <= 3 ? listaDicha(marcas) : `${marcas[0]}, ${marcas[1]} y ${marcas.length - 2} más`;
}

/** Todo lo que se puede escribir para encontrar un envío, junto y normalizado. */
export function textoBuscableDeFila(f: FilaDeEnvio): string {
  const partes = [f.numero, f.sinNumero, f.envio?.numeroGuia, ...(f.envio?.ordenes ?? []), ...f.marcas, ...f.proveedores, ...f.nombres, TEXTO_ESTADO[f.estado], f.sinAviso ? "sin aviso" : null];
  return normalizarBusqueda(partes.filter(Boolean).join(" "));
}
