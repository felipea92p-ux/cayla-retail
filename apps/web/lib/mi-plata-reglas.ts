import { diaLima, diaMes, horaLima, sumarDias } from "./fechas-lima";
import { listaDicha } from "./lista-dicha";
import { primerNombreDe } from "./por-otra-persona-reglas";
import { soles } from "./compras-reglas";
import { MONTO_MAXIMO_GASTO, MONTO_MAXIMO_PLATA, campoResponsable, problemaDeMonto, type CuentaOpcion } from "./fondos-reglas";
import type { CampoDeGuia } from "./guia-campos";
import { TIPOS_PAPEL, nombreCortoTienda, nombreSinSociedad, type TipoPapel } from "./compra-rapida-reglas";
import { marcasDichas, type MarcasDeCompras } from "./marcas-de-compras-reglas";
import { leerBolsas, textoSticker, type BolsaDelPapel } from "./compra-bolsas-reglas";

// Compras simple (ADR-0480, actividad 2): la plata que anota la compradora y la que confirma Compras. Las reglas puras: leer lo que manda
// la base (que puede venir vieja o rota: nunca se cae, descarta lo ilegible), las cifras de «Tu plata para compras», qué falta en cada
// hoja (lo MISMO que rechazan `anotar_plata_compras` y `confirmar_plata_compras`, 20261022235000: la guía no agrega reglas, ADR-0284) y
// la cuenta que se sugiere al confirmar (Felipe 2026-10-22: el BCP). Sin Supabase: lo importan el servidor y las hojas.

// Cada llamada nombra su constante (`.rpc(RPC_X as never, …)`): así la lee la prueba de cobertura de roles.
export const RPC_MI_PLATA = "fn_mi_plata_compras";
export const RPC_PLATA_POR_CONFIRMAR = "fn_plata_por_confirmar";
export const RPC_ANOTAR_PLATA = "anotar_plata_compras";
export const RPC_CONFIRMAR_PLATA = "confirmar_plata_compras";
// Actividad 5 (20261023114000): el resto del día de compras.
export const RPC_GASTO_RAPIDO = "registrar_gasto_rapido";
export const RPC_MANDAR_A_TIENDA = "mandar_compras_a_tienda";
// Cerrar la ronda (20261023183000): la función conserva su nombre de «Terminé por hoy», al que reemplaza.
export const RPC_TERMINAR_DIA = "terminar_dia_compras";
export const RPC_ABRIR_RONDA = "abrir_ronda_compras";
// Reabrir la última ronda cerrada (20261029150000, ADR-0569): para anotar lo que se olvidó o cambiar cómo se cerró.
export const RPC_REABRIR_RONDA = "reabrir_ronda_compras";
// «¿De qué banco salió?» (20261026170000): los bancos de la empresa, para quien anota plata por transferencia.
export const RPC_BANCOS_PLATA = "fn_bancos_para_plata_compras";
// «¿A qué cuenta de CAYLA devolviste?» al cerrar la ronda (20261029170000): los bancos y cajas fuertes a los que Compras puede recibir lo devuelto.
export const RPC_CUENTAS_DEVOLVER = "fn_cuentas_para_devolver_compras";

/** La carpeta de los vouchers dentro del depósito de las fotos de los gastos del viaje (la base exige que la ruta empiece así). */
export const CARPETA_VOUCHERS = "plata/";
/** La carpeta de las fotos de los gastos que no son ropa (la base exige que la ruta empiece así). */
export const CARPETA_GASTOS = "gastos/";

export type MedioPlata = "transferencia" | "yape_plin" | "efectivo" | "ya_tenia";

/** Cómo le llegó la plata, en palabras de la tienda, con su ejemplo (lo que se lee en la tarjeta de cada opción). */
export const MEDIOS_PLATA: Record<MedioPlata, { nombre: string; ejemplo: string }> = {
  transferencia: { nombre: "Transferencia", ejemplo: "Te depositaron a tu cuenta" },
  yape_plin: { nombre: "Yape o Plin", ejemplo: "Te yapearon al celular" },
  efectivo: { nombre: "Efectivo", ejemplo: "Te dieron billetes en la mano" },
  ya_tenia: { nombre: "Ya tenía plata", ejemplo: "La que te quedó de antes de usar el sistema" },
};

const esMedio = (v: unknown): v is MedioPlata => typeof v === "string" && v in MEDIOS_PLATA;
const numero = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

export type PlataAnotada = {
  id: string;
  medio: MedioPlata;
  monto: number;
  montoConfirmado: number | null;
  confirmada: boolean;
  fecha: string;
  creadoEn: string;
  /** La ronda en la que se anotó (20261023183000): «RC-000003». Sin ronda, la de antes de las rondas o fuera de una. */
  rondaId: string | null;
  ronda: string | null;
  conFoto: boolean;
};

/** Una compra que anotó (ADR-0480, actividad 3): el papel con su proveedor, cuántas prendas y a qué tiendas van. */
export type CompraAnotada = {
  id: string;
  proveedor: string;
  tipo: string;
  monto: number;
  /** Lo que pagó de su plata (20261023181000): todo, una parte o nada si se lo dejó a Compras. Sin el dato, todo. */
  pagado: number;
  medioPago: string | null;
  porCompletar: boolean;
  /** Si tiene la foto de su papel. `null`: la base todavía no lo manda. */
  conFoto?: boolean | null;
  fecha: string;
  creadoEn: string;
  rondaId: string | null;
  ronda: string | null;
  prendas: number;
  tiendas: string[];
  /** Las tiendas a las que todavía no sale algo de esta compra (actividad 5). */
  porMandar: string[];
  /** Compras por bolsa (ADR-0721): las bolsas del papel, con su sticker. Vacío en una compra anotada prenda por prenda. */
  bolsas: BolsaDelPapel[];
};

/** En qué gastó, cuando no es ropa (actividad 5). Caben en los conceptos de un gasto del viaje: Compras lo pasa sin preguntar. */
export type ConceptoGasto = "taxi" | "cargador" | "comida" | "envio" | "bolsas" | "otro";

export const CONCEPTOS_GASTO: Record<ConceptoGasto, { nombre: string; ejemplo: string }> = {
  taxi: { nombre: "Taxi", ejemplo: "O mototaxi, o colectivo" },
  cargador: { nombre: "Cargador", ejemplo: "Quien cargó los fardos" },
  comida: { nombre: "Comida", ejemplo: "Tu almuerzo o un refresco" },
  envio: { nombre: "Envío", ejemplo: "Agencia o encomienda" },
  bolsas: { nombre: "Bolsas", ejemplo: "Bolsas, cinta o rafia" },
  otro: { nombre: "Otro", ejemplo: "Escribe en qué gastaste" },
};
const esConcepto = (v: unknown): v is ConceptoGasto => typeof v === "string" && v in CONCEPTOS_GASTO;

export type GastoAnotado = {
  id: string;
  concepto: ConceptoGasto;
  nota: string | null;
  monto: number;
  porCompletar: boolean;
  fecha: string;
  creadoEn: string;
  rondaId: string | null;
  ronda: string | null;
  conFoto: boolean;
};

/** Lo que falta mandar a una tienda: cuántas prendas y de qué compras (actividad 5). */
export type PorMandar = {
  tiendaId: string;
  tienda: string;
  unidades: number;
  /** `sticker` («0411»): la bolsa que falta mandar (ADR-0721); sin él, una prenda anotada con su nombre. */
  prendas: { papelId: string; proveedor: string; nombre: string; cantidad: number; sticker?: string }[];
};

export type DecisionCierre = "se_queda" | "devuelve" | "le_deben";

/**
 * El día de hoy en Lima, como lo dice la base («2026-10-23»): separa lo de hoy de lo de antes en la lista y dice desde cuándo va la ronda. Antes
 * traía también lo dado, comprado y gastado de hoy y el cierre del día (de «Terminé de comprar hoy»); desde que todo va por ronda esas cifras
 * viven en `ronda.abierta` y nadie las leía de aquí (auditoría 2026-10-27).
 */
export type Hoy = {
  fecha: string;
};

/**
 * La ronda de compras (20261023183000, Felipe 2026-10-23): la compradora la abre, anota sus compras y gastos y la cierra. Se dice por su
 * serie y número («RC-000003»), nunca «Ronda 3». Lo que lleva lo cuenta la base.
 */
export type RondaAbierta = {
  id: string;
  texto: string;
  abiertaEn: string;
  compras: number;
  prendas: number;
  dieron: number;
  compraste: number;
  gastaste: number;
};
export type RondaCerrada = { texto: string; cerradaEn: string; decision: DecisionCierre; monto: number; resuelto: boolean };
/** Una ronda ya cerrada, para el historial de Mis compras (20261023225000): cuándo fue y cómo cerró. */
export type RondaDeLista = RondaCerrada & { id: string; abiertaEn: string };
/** `cerradas`: las últimas rondas cerradas, la más nueva primero. Sin la migración 20261023225000, vacía. */
export type Rondas = { abierta: RondaAbierta | null; ultimaCerrada: RondaCerrada | null; cerradas?: RondaDeLista[] };

export type MiPlata = {
  /** Sin cuenta de persona (una terminal), no hay «tu plata». */
  persona: boolean;
  /** Lo que tiene su fondo (lo confirmado menos lo que pagó). En negativo, CAYLA le debe. */
  saldo: number;
  /** Lo que anotó y Compras todavía no confirma: ya está en su plata y lo puede usar. */
  porConfirmar: number;
  /** Lo que compró con un papel que Compras todavía no completa: ya bajó de su plata (los libros lo mueven al completarlo). */
  comprasPorCompletar: number;
  /** Lo que gastó en otras cosas y Compras todavía no revisa: también ya bajó. */
  gastosPorCompletar: number;
  /** Lo que ya decidió devolver al cerrar su ronda y Compras todavía no recibió en caja: ya no es suyo (ADR-0574). */
  devolucionPorEntregar: number;
  /** Lo que tiene para comprar: su fondo más lo por confirmar, menos lo comprado, lo gastado por completar y lo que ya decidió devolver. */
  tiene: number;
  puedeYaTenia: boolean;
  /** La base ya sabe corregir una compra anotada por bolsa (20261230022000, ADR-0782). Sin eso no se ofrece. */
  corrigeBolsas: boolean;
  anotada: PlataAnotada[];
  compras: CompraAnotada[];
  gastos: GastoAnotado[];
  porMandar: PorMandar[];
  hoy: Hoy;
  ronda: Rondas;
};

function leerAnotada(x: unknown): PlataAnotada | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const id = texto(o.id);
  const monto = numero(o.monto);
  if (!id || !esMedio(o.medio) || monto == null) return null;
  return {
    id,
    medio: o.medio,
    monto,
    montoConfirmado: numero(o.monto_confirmado),
    confirmada: o.estado === "confirmada",
    fecha: texto(o.fecha) ?? "",
    creadoEn: texto(o.creado_en) ?? "",
    rondaId: texto(o.ronda_id),
    ronda: texto(o.ronda),
    conFoto: o.con_foto === true,
  };
}

function leerCompra(x: unknown): CompraAnotada | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const id = texto(o.id);
  const monto = numero(o.monto);
  if (!id || monto == null) return null;
  return {
    id,
    proveedor: texto(o.proveedor) ?? "un proveedor",
    tipo: texto(o.tipo) ?? "",
    monto,
    rondaId: texto(o.ronda_id),
    ronda: texto(o.ronda),
    pagado: numero(o.pagado) ?? monto,
    medioPago: texto(o.medio_pago),
    porCompletar: o.estado === "por_completar",
    conFoto: typeof o.con_foto === "boolean" ? o.con_foto : null,
    fecha: texto(o.fecha) ?? "",
    creadoEn: texto(o.creado_en) ?? "",
    ...conSusBolsas(Math.max(0, Math.trunc(numero(o.prendas) ?? 0)), textos(o.tiendas), textos(o.por_mandar), leerBolsas(o.bolsas)),
  };
}

/**
 * ADR-0721: una compra por bolsas no tiene líneas por prenda; sus prendas, tiendas y lo que falta mandar salen de sus bolsas (una bolsa sin
 * fardo todavía falta mandar). Una compra de antes, con líneas, no tiene bolsas y queda como estaba.
 */
function conSusBolsas(prendas: number, tiendas: string[], porMandar: string[], bolsas: BolsaDelPapel[]) {
  const sin = (lista: string[], nuevas: string[]) => [...lista, ...nuevas.filter((t, i) => !lista.includes(t) && nuevas.indexOf(t) === i)];
  return {
    prendas: prendas + bolsas.reduce((a, b) => a + b.prendas, 0),
    tiendas: sin(tiendas, bolsas.map((b) => b.tienda)),
    porMandar: sin(porMandar, bolsas.filter((b) => b.envio === null).map((b) => b.tienda)),
    bolsas,
  };
}

const textos = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : []);

function leerGasto(x: unknown): GastoAnotado | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const id = texto(o.id);
  const monto = numero(o.monto);
  if (!id || !esConcepto(o.concepto) || monto == null) return null;
  return {
    id,
    concepto: o.concepto,
    nota: texto(o.nota),
    monto,
    porCompletar: o.estado === "por_completar",
    fecha: texto(o.fecha) ?? "",
    creadoEn: texto(o.creado_en) ?? "",
    rondaId: texto(o.ronda_id),
    ronda: texto(o.ronda),
    conFoto: o.con_foto === true,
  };
}

function leerPorMandar(x: unknown): PorMandar | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const tiendaId = texto(o.tienda_id);
  if (!tiendaId) return null;
  const prendas = (Array.isArray(o.compras) ? o.compras : [])
    .map((c): PorMandar["prendas"][number] | null => {
      if (!c || typeof c !== "object") return null;
      const k = c as Record<string, unknown>;
      const papelId = texto(k.papel_id);
      const cantidad = numero(k.cantidad);
      if (!papelId || cantidad == null || cantidad <= 0) return null;
      const sticker = texto(k.bolsa);
      return { papelId, proveedor: texto(k.proveedor) ?? "un proveedor", nombre: texto(k.nombre) ?? "Prenda", cantidad: Math.trunc(cantidad), ...(sticker ? { sticker } : {}) };
    })
    .filter((c): c is PorMandar["prendas"][number] => c !== null);
  if (prendas.length === 0) return null;
  return { tiendaId, tienda: texto(o.tienda) ?? "la tienda", unidades: prendas.reduce((s, p) => s + p.cantidad, 0), prendas };
}

const DECISIONES: readonly DecisionCierre[] = ["se_queda", "devuelve", "le_deben"];

function leerHoy(x: unknown): Hoy {
  const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  return { fecha: texto(o.fecha)?.slice(0, 10) ?? "" };
}

const redondear = (n: number) => Math.round(n * 100) / 100;

/** Lo que manda `fn_ronda_compras_de`. Sin el dato (una base de antes de las rondas), ninguna. */
function leerRondas(x: unknown): Rondas {
  const o = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  const a = o.abierta && typeof o.abierta === "object" ? (o.abierta as Record<string, unknown>) : null;
  const c = o.ultima_cerrada && typeof o.ultima_cerrada === "object" ? (o.ultima_cerrada as Record<string, unknown>) : null;
  const id = texto(a?.id);
  const decision = c && DECISIONES.includes(c.decision as DecisionCierre) ? (c.decision as DecisionCierre) : null;
  return {
    abierta:
      a && id
        ? {
            id,
            texto: texto(a.texto) ?? "Tu ronda",
            abiertaEn: texto(a.abierta_en) ?? "",
            compras: Math.max(0, Math.trunc(numero(a.compras) ?? 0)),
            prendas: Math.max(0, Math.trunc(numero(a.prendas) ?? 0)),
            dieron: numero(a.dieron) ?? 0,
            compraste: numero(a.compraste) ?? 0,
            gastaste: numero(a.gastaste) ?? 0,
          }
        : null,
    ultimaCerrada:
      c && decision
        ? { texto: texto(c.texto) ?? "Tu ronda", cerradaEn: texto(c.cerrada_en) ?? "", decision, monto: numero(c.monto) ?? 0, resuelto: c.resuelto === true }
        : null,
    cerradas: (Array.isArray(o.cerradas) ? o.cerradas : []).map(leerRondaDeLista).filter((r): r is RondaDeLista => r !== null),
  };
}

function leerRondaDeLista(x: unknown): RondaDeLista | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const id = texto(o.id);
  const cerradaEn = texto(o.cerrada_en);
  const decision = DECISIONES.includes(o.decision as DecisionCierre) ? (o.decision as DecisionCierre) : null;
  if (!id || !cerradaEn || !decision) return null;
  return { id, texto: texto(o.texto) ?? "Tu ronda", abiertaEn: texto(o.abierta_en) ?? cerradaEn, cerradaEn, decision, monto: numero(o.monto) ?? 0, resuelto: o.resuelto === true };
}

/** Lo que manda `fn_mi_plata_compras`. Ilegible: sin persona (la pantalla dice que no se pudo leer, no inventa cifras). */
export function leerMiPlata(data: unknown): MiPlata | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  if (o.persona !== true) {
    return {
      persona: false,
      saldo: 0,
      porConfirmar: 0,
      comprasPorCompletar: 0,
      gastosPorCompletar: 0,
      devolucionPorEntregar: 0,
      tiene: 0,
      puedeYaTenia: false,
      corrigeBolsas: false,
      anotada: [],
      compras: [],
      gastos: [],
      porMandar: [],
      hoy: leerHoy(null),
      ronda: leerRondas(null),
    };
  }
  // Principio 9: «tienes» se arma con cuatro cifras, y una que no llega NO es cero: mostrar «tienes S/ 330» cuando faltaba restar lo comprado
  // y gastado engaña a quien está en la calle con la plata. `saldo` y `por_confirmar` salen de la primera versión de la función (20261022235000):
  // sin ellas la respuesta está dañada. `compras_por_completar` (20261023005000) y `gastos_por_completar` (20261023114000) vinieron después,
  // pero antes de la ronda (20261023183000): una base que ya manda la `ronda` tiene que mandarlas; si no, es una lectura rota, no un cero.
  const saldo = numero(o.saldo);
  const porConfirmar = numero(o.por_confirmar);
  if (saldo === null || porConfirmar === null) return null;
  const compras = numero(o.compras_por_completar);
  const gastos = numero(o.gastos_por_completar);
  if (o.ronda !== undefined && (compras === null || gastos === null)) return null;
  const comprasPorCompletar = compras ?? 0;
  const gastosPorCompletar = gastos ?? 0;
  // Lo que ya decidió devolver (20261029191000, ADR-0574). Una base que todavía no lo manda deja la cuenta como era: no es una lectura rota.
  const devolucionPorEntregar = numero(o.devolucion_por_entregar) ?? 0;
  return {
    persona: true,
    saldo,
    porConfirmar,
    comprasPorCompletar,
    gastosPorCompletar,
    devolucionPorEntregar,
    // La misma cuenta que `fn_mi_plata_tiene` en la base (la que guarda el cierre del día).
    tiene: redondear(saldo + porConfirmar - comprasPorCompletar - gastosPorCompletar - devolucionPorEntregar),
    puedeYaTenia: o.puede_ya_tenia === true,
    corrigeBolsas: o.corrige_bolsas === true,
    anotada: (Array.isArray(o.anotada) ? o.anotada : []).map(leerAnotada).filter((a): a is PlataAnotada => a !== null),
    compras: (Array.isArray(o.compras) ? o.compras : []).map(leerCompra).filter((c): c is CompraAnotada => c !== null),
    gastos: (Array.isArray(o.gastos) ? o.gastos : []).map(leerGasto).filter((g): g is GastoAnotado => g !== null),
    porMandar: (Array.isArray(o.por_mandar) ? o.por_mandar : []).map(leerPorMandar).filter((t): t is PorMandar => t !== null),
    hoy: leerHoy(o.hoy),
    ronda: leerRondas(o.ronda),
  };
}

export type PlataPorConfirmar = {
  id: string;
  personaId: string;
  persona: string;
  medio: MedioPlata;
  monto: number;
  fecha: string;
  creadoEn: string;
  fotoRuta: string | null;
  /** Es la plata de quien mira: no la puede confirmar (la base tampoco lo deja). */
  esMia: boolean;
  /** La ronda en la que la anotó (20261023210000): «RC-000012». Sin ronda abierta al anotarla, ninguna. */
  ronda: string | null;
  /** El banco de la empresa del que la compradora dijo que salió (20261026170000, solo transferencias). La cuenta de verdad la elige Compras. */
  cuentaIndicadaId: string | null;
  cuentaIndicada: string | null;
};

/** Lo que manda `fn_plata_por_confirmar`, la más vieja primero. */
export function leerPlataPorConfirmar(data: unknown): PlataPorConfirmar[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((x): PlataPorConfirmar | null => {
      if (!x || typeof x !== "object") return null;
      const o = x as Record<string, unknown>;
      const id = texto(o.id);
      const personaId = texto(o.persona_id);
      const monto = numero(o.monto);
      if (!id || !personaId || !esMedio(o.medio) || monto == null) return null;
      const ruta = texto(o.foto_ruta);
      return {
        id,
        personaId,
        persona: texto(o.persona) ?? "Sin nombre",
        medio: o.medio,
        monto,
        fecha: texto(o.fecha) ?? "",
        creadoEn: texto(o.creado_en) ?? "",
        fotoRuta: ruta && ruta.startsWith(CARPETA_VOUCHERS) ? ruta : null,
        esMia: o.es_mia === true,
        ronda: texto(o.ronda),
        cuentaIndicadaId: texto(o.cuenta_indicada_id),
        cuentaIndicada: texto(o.cuenta_indicada),
      };
    })
    .filter((x): x is PlataPorConfirmar => x !== null);
}

/** Los bancos de la empresa que manda `fn_bancos_para_plata_compras`, como las cuentas que ya se eligen de un toque. Lo ilegible se descarta. */
export function leerBancosDePlata(data: unknown): CuentaOpcion[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((x): CuentaOpcion | null => {
      if (!x || typeof x !== "object") return null;
      const o = x as Record<string, unknown>;
      const id = texto(o.id);
      const nombre = texto(o.nombre);
      return id && nombre ? { id, nombre, tipo: "banco", sede: null } : null;
    })
    .filter((x): x is CuentaOpcion => x !== null);
}

/** Las opciones de «¿Cómo te llegó?»: «Ya tenía plata» solo si todavía puede (la primera vez). */
export function mediosParaAnotar(puedeYaTenia: boolean): MedioPlata[] {
  return puedeYaTenia ? ["transferencia", "yape_plin", "efectivo", "ya_tenia"] : ["transferencia", "yape_plin", "efectivo"];
}

type Responsable = { esPersona: boolean; listo: boolean; motivo: string | null };

/** Los campos de «Me dieron plata», en el orden de la hoja. La foto del voucher es opcional: no cuenta como «falta». */
export function camposAnotar(
  // `pideOrigen`/`origen`: anotando por otra persona (ADR-0741) la plata queda confirmada al momento, así que se dice de dónde salió.
  // `diaMal`: el día elegido no sirve (vacío, todavía no llega o es de hace más de 120 días). Llega «hoy»: mientras sirva, no es un paso.
  v: { medio: MedioPlata | null; monto: string; conFoto?: boolean; banco?: string | null; hayBancos?: boolean; pideOrigen?: boolean; origen?: string | null; diaMal?: boolean },
  puedeYaTenia: boolean,
  r: Responsable,
): CampoDeGuia[] {
  const medioOk = v.medio !== null && mediosParaAnotar(puedeYaTenia).includes(v.medio);
  const monto = problemaDeMonto(v.monto, undefined, MONTO_MAXIMO_PLATA);
  // En el orden de la hoja (ADR-0782): cómo, cuánto, de dónde y qué día.
  return [
    { id: "medio", nombre: "Cómo te la dieron", requerido: true, hecho: medioOk, pendiente: "Elige cómo te dieron la plata." },
    { id: "monto", nombre: "Cuánto", requerido: true, hecho: monto === null, pendiente: monto ?? "" },
    // Solo una transferencia sale de un banco; sin bancos configurados no hay nada que elegir y no bloquea.
    ...(v.medio === "transferencia" && v.hayBancos
      ? [{ id: "banco", nombre: "De qué banco salió", requerido: true, hecho: Boolean(v.banco), pendiente: "Elige de qué banco salió la plata." }]
      : []),
    ...(v.pideOrigen ? [{ id: "origen", nombre: "De dónde salió", requerido: true, hecho: Boolean(v.origen), pendiente: "Elige de dónde salió la plata." }] : []),
    ...(v.diaMal ? [{ id: "dia", nombre: "Qué día llegó", requerido: true, hecho: false, pendiente: "Elige un día de los últimos 120, hasta hoy." }] : []),
    { id: "foto", nombre: "Foto del voucher", requerido: false, hecho: Boolean(v.conFoto), pendiente: "Si tienes el voucher, súmale su foto." },
    ...campoResponsable({ ...r, quien: "Quién anota" }),
  ];
}

/** Los campos de «Confirmar la plata». «Ya tenía» no sale de ninguna cuenta: solo pide el monto. */
export function camposConfirmar(v: { monto: string; cuentaId: string }, medio: MedioPlata, cuentas: readonly CuentaOpcion[], r: Responsable): CampoDeGuia[] {
  const monto = problemaDeMonto(v.monto, undefined, MONTO_MAXIMO_PLATA);
  const cuentaOk = medio === "ya_tenia" || cuentas.some((c) => c.id === v.cuentaId);
  return [
    { id: "monto", nombre: "Cuánto llegó", requerido: true, hecho: monto === null, pendiente: monto ?? "" },
    ...(medio === "ya_tenia" ? [] : [{ id: "cuenta", nombre: "De dónde salió", requerido: true, hecho: cuentaOk, pendiente: "Elige de qué cuenta salió la plata." }]),
    ...campoResponsable({ ...r, quien: "Quién confirma" }),
  ];
}

const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * La cuenta que llega elegida al confirmar (Felipe 2026-10-22: «sugerida la de BCP»): el banco que se llama BCP; si no hay, el primer
 * banco; si no hay bancos, ninguna (la persona elige). Se busca por el nombre porque la cuenta la crea cada empresa en Configuración.
 */
export function cuentaSugerida(cuentas: readonly CuentaOpcion[]): string | null {
  return bancoSugerido(cuentas.filter((c) => c.tipo === "banco"));
}

/** El banco que llega elegido en «¿De qué banco salió?»: el BCP (Felipe 2026-10-22 y 26); si no hay uno con ese nombre, el primero; sin bancos, ninguno. */
export function bancoSugerido(bancos: readonly { id: string; nombre: string }[]): string | null {
  return (bancos.find((c) => /\bbcp\b/.test(normalizar(c.nombre))) ?? bancos[0])?.id ?? null;
}

/** Las cuentas de CAYLA a las que se puede devolver lo que sobró (`fn_cuentas_para_devolver_compras`): bancos y cajas fuertes. Lo ilegible se descarta. */
export function leerCuentasParaDevolver(data: unknown): CuentaOpcion[] {
  if (!Array.isArray(data)) return [];
  return data
    .map((x): CuentaOpcion | null => {
      if (!x || typeof x !== "object") return null;
      const o = x as Record<string, unknown>;
      const id = texto(o.id);
      const nombre = texto(o.nombre);
      if (!id || !nombre || (o.tipo !== "banco" && o.tipo !== "caja_fuerte")) return null;
      return { id, nombre, tipo: o.tipo, sede: texto(o.sede) };
    })
    .filter((x): x is CuentaOpcion => x !== null);
}

/**
 * ¿Falta decir a qué cuenta de CAYLA devolvió? Solo con «Lo devuelvo» y solo si hay cuentas que elegir: sin ninguna configurada no hay nada que
 * indicar y no bloquea (la elige Compras al recibir, como siempre). La base acepta el cierre sin cuenta; esto es la regla de la pantalla.
 */
export function faltaCuentaDeLaDevolucion(decision: DecisionCierre | null, cuentas: readonly CuentaOpcion[], cuentaId: string | null): boolean {
  return decision === "devuelve" && cuentas.length > 0 && !cuentas.some((c) => c.id === cuentaId);
}

/** «Marisol dijo que lo devolvió a BCP.»: lo que ve Compras al recibir un cierre cuando la compradora indicó la cuenta. */
export function textoCuentaDevuelta(persona: string, cuenta: string | null): string | null {
  return cuenta ? `${persona} dijo que lo devolvió a ${cuenta}.` : null;
}

/**
 * La cuenta con la que llega «Revisar compras» al confirmar: la que indicó la compradora si sigue entre las cuentas que se pueden elegir
 * (puede haberse archivado); si no, la de siempre (el BCP). Compras la puede cambiar: la indicación no mueve plata.
 */
export function cuentaAlConfirmar(fila: Pick<PlataPorConfirmar, "cuentaIndicadaId">, cuentas: readonly CuentaOpcion[]): string {
  const indicada = fila.cuentaIndicadaId;
  return (indicada && cuentas.some((c) => c.id === indicada) ? indicada : cuentaSugerida(cuentas)) ?? "";
}

/** Hasta cuántos días atrás pudo llegar la plata que se anota (lo mismo que acepta `anotar_plata_compras`, 20261110025000). */
export const DIAS_MAX_ATRAS_LLEGADA = 120;

/** El rango de días en que pudo llegar la plata: desde hace 120 días hasta hoy. Es lo que valida la base; aquí lo usa el calendario para no dejar elegir uno imposible. */
export function limitesDeLlegada(hoy: string): { min: string; max: string } {
  return { min: sumarDias(hoy, -DIAS_MAX_ATRAS_LLEGADA), max: hoy };
}

/**
 * El día que viaja a la base al anotar: solo si es otro que hoy (el día en que de verdad salió o llegó la plata, 20261110025000). Sin
 * cambio, vacío o fuera de rango no se manda nada y la base usa hoy; así una base de antes, que no conoce el dato, sigue igual.
 */
export function diaDeLlegadaAMandar(elegido: string, hoy: string): string | undefined {
  if (!elegido || elegido === hoy) return undefined;
  const { min, max } = limitesDeLlegada(hoy);
  return elegido >= min && elegido <= max ? elegido : undefined;
}

/** «Marisol dijo que salió del BCP»: lo que ve Compras junto a la cuenta cuando la compradora indicó un banco. */
export function textoBancoIndicado(persona: string, banco: string | null): string | null {
  return banco ? `${persona} dijo que salió de ${banco}.` : null;
}

/** El botón de la hoja dice lo que va a pasar: «Anotar S/ 300.00». */
export function fraseAnotar(monto: number | null): string {
  return monto != null && monto > 0 ? `Anotar ${soles(monto)}` : "Anotar la plata";
}

/**
 * El detalle del aviso al anotar la plata. ADR-0574 (20261029192000): una transferencia con su banco y «Ya tenía plata» entran confirmadas
 * en el mismo instante; Yape o Plin, efectivo o una transferencia sin banco siguen por confirmar para Compras. Antes decía siempre «Compras la
 * revisa» (auditoría 2026-11-12). `conBanco`: la transferencia lleva el banco del que salió.
 */
export function detalleAlAnotarPlata(medio: MedioPlata | null, conBanco: boolean): string {
  const entraSola = medio === "ya_tenia" || (medio === "transferencia" && conBanco);
  return entraSola ? "Ya está en tu plata y la puedes usar. Entró confirmada." : "Ya está en tu plata y la puedes usar. Compras la confirma.";
}

/** Lo que dice una fila de «Lo que anotaste»: el monto y, si Compras confirmó otro, los dos. */
export function textoMontoAnotado(a: Pick<PlataAnotada, "monto" | "montoConfirmado" | "confirmada">): string {
  if (a.confirmada && a.montoConfirmado != null && Math.abs(a.montoConfirmado - a.monto) >= 0.005) {
    return `${soles(a.montoConfirmado)} (anotaste ${soles(a.monto)})`;
  }
  return soles(a.monto);
}

// ---------- Actividad 5: el resto del día de compras ----------

/** Los campos de «Gasté en otra cosa», en el orden de la hoja: qué fue (con «Otro», escrito), cuánto y la foto (opcional). */
export function camposGasto(v: { concepto: ConceptoGasto | null; nota: string; monto: string; conFoto?: boolean }): CampoDeGuia[] {
  const monto = problemaDeMonto(v.monto, undefined, MONTO_MAXIMO_GASTO);
  const nota = v.nota.trim();
  return [
    { id: "concepto", nombre: "En qué gastaste", requerido: true, hecho: v.concepto !== null, pendiente: "Elige en qué gastaste." },
    ...(v.concepto === "otro"
      ? [{ id: "nota", nombre: "Qué fue", requerido: true, hecho: nota.length > 0 && nota.length <= 120, pendiente: nota.length > 120 ? "Escríbelo más corto: hasta 120 letras." : "Escribe en qué gastaste." }]
      : []),
    { id: "monto", nombre: "Cuánto", requerido: true, hecho: monto === null, pendiente: monto ?? "" },
    { id: "foto", nombre: "Foto del papel", requerido: false, hecho: Boolean(v.conFoto), pendiente: "Si te dieron un papel, súmale su foto." },
  ];
}

/** Cómo se lee un gasto en la lista: «Taxi», o lo que escribió con «Otro». */
export function nombreGasto(g: Pick<GastoAnotado, "concepto" | "nota">): string {
  return g.concepto === "otro" ? (g.nota ?? CONCEPTOS_GASTO.otro.nombre) : CONCEPTOS_GASTO[g.concepto].nombre;
}

/** El botón de la hoja dice lo que va a pasar: «Anotar S/ 18.00». */
export function fraseGasto(monto: number | null): string {
  return monto != null && monto > 0 ? `Anotar ${soles(monto)}` : "Anotar el gasto";
}

/**
 * ¿Se puede cerrar la ronda? No mientras falte mandar prendas a una tienda (Felipe 2026-10-26, mirando la maqueta mis-compras-rediseno-2026-10:
 * «bloquear el cierre si falta mandar»; hasta entonces se podía cerrar y mandar al día siguiente). Es la regla de la pantalla: la RPC
 * `terminar_dia_compras` no la exige, así que no cambia nada en la base.
 */
export function puedeCerrarLaRonda(porMandar: readonly PorMandar[]): boolean {
  return !porMandar.some((t) => t.unidades > 0);
}

/**
 * ¿Se puede reabrir la última ronda cerrada? Sí mientras Compras no haya recibido su cierre (lo que devolvió o le pagaron ya movió plata de
 * verdad) y no haya otra abierta. La base es la que lo exige (`reabrir_ronda_compras`); la pantalla solo decide si ofrece el botón.
 */
export function puedeReabrirLaRonda(rondas: Pick<Rondas, "abierta" | "ultimaCerrada">): boolean {
  return rondas.abierta === null && rondas.ultimaCerrada !== null && !rondas.ultimaCerrada.resuelto;
}

/** El aviso con el que «Cerrar mi ronda» le pide a «Mandar a la tienda» que se abra (están en celdas distintas de la pantalla). */
export const EVENTO_MANDAR = "cayla:mandar-a-tienda";

/**
 * «Cerrar mi ronda» como un cuaderno: lo que tenía al abrirla + lo que le dieron en ella − lo que compró − lo que gastó = lo que le queda.
 * Lo de antes no viene de la base: se despeja de lo que tiene ahora, así las cuentas siempre cierran. Sin ronda abierta, todo es «de antes».
 */
export function resumenRonda(plata: Pick<MiPlata, "tiene" | "ronda">) {
  const { dieron = 0, compraste = 0, gastaste = 0, compras = 0 } = plata.ronda.abierta ?? {};
  return { antes: redondear(plata.tiene - dieron + compraste + gastaste), dieron, compraste, gastaste, compras, queda: plata.tiene };
}

/** La hora de Lima a la que anotó algo (24 h, «09:15»), para la fila de la lista. Sin el instante, nada: no se inventa. */
export function horaDeMovimiento(m: Pick<MovimientoCompradora, "creadoEn">): string | null {
  return horaLima(m.creadoEn);
}

/**
 * Lo que dice la hoja de una fila de la lista al tocarla (maqueta mis-compras-rediseno-2026-10): qué hará Compras con lo que anotó, o
 * que ya lo hizo. Es el mismo estado que el chip de la fila, dicho completo; no agrega reglas.
 */
export function queHaraCompras(m: Pick<MovimientoCompradora, "tipo" | "estado">): string {
  if (!m.estado.pendiente) return m.estado.detalle;
  // ADR-0574 (20261029194000): el papel pasa solo a los libros cuando la tienda termina de contar; Compras solo lo corrige si algo falla.
  if (m.tipo === "compra") return "Pasa sola a los libros cuando la tienda termine de contar lo que llegó. Si algo no cuadra, Compras te avisa. Lo que pagaste ya bajó de tu plata.";
  if (m.tipo === "plata") return "Compras mira tu voucher y la confirma con su banco o su caja. Mientras tanto ya la puedes usar.";
  // ADR-0574 (20261029195000): el gasto pasa solo a los gastos del viaje al cerrar la ronda; Compras solo lo corrige si algo falla.
  return "Pasa solo a los gastos del viaje cuando cierres tu ronda. Hasta entonces lo puedes corregir. Ya bajó de tu plata.";
}

/**
 * ¿El cierre de la ronda ya se había guardado? Tras un corte de red la hoja dice «vuelve a tocar el botón: si ya se guardó, no se repite»; si
 * el primer intento sí llegó, el segundo responde «No tienes una ronda de compras abierta» (`compra_ronda_sin_abrir`) y la pantalla lo mostraba
 * como «No se guardó» (auditoría 2026-11-12). Solo cuenta como hecho si antes hubo un corte en ESTA hoja: sin corte, ese mismo error es real.
 */
export function rondaYaSeCerro(huboCorte: boolean, error: { hint?: string | null } | null | undefined): boolean {
  return huboCorte && error?.hint === "compra_ronda_sin_abrir";
}

/** Qué se puede elegir al terminar: con plata, quedársela o devolverla; sin plata, nada; en negativo, CAYLA le debe (sin elegir). */
export function decisionesCierre(tiene: number): DecisionCierre[] {
  if (tiene < 0) return ["le_deben"];
  if (tiene === 0) return ["se_queda"];
  return ["se_queda", "devuelve"];
}

/** Lo que dice el sello después de terminar el día. */
export function textoCierre(cierre: { decision: DecisionCierre; monto: number; resuelto?: boolean }): string {
  // Ya recibido por Compras (actividad 7): lo dice en pasado.
  if (cierre.decision === "devuelve") {
    return cierre.resuelto ? `Entregaste ${soles(cierre.monto)}: Compras ya lo recibió.` : `Entrega ${soles(cierre.monto)} en caja: Compras lo recibe.`;
  }
  if (cierre.decision === "le_deben") {
    return cierre.resuelto ? `CAYLA ya te devolvió los ${soles(cierre.monto)} que pusiste.` : `Pusiste ${soles(cierre.monto)} de tu bolsillo: CAYLA te lo devuelve.`;
  }
  // «ronda», como lo dice el historial («Te quedaste … para tu próxima ronda»): la misma decisión, las mismas palabras.
  return cierre.monto > 0 ? `Te quedas ${soles(cierre.monto)} para tu próxima ronda.` : "No te quedó plata.";
}

/**
 * El estado de lo que anotó la compradora, dicho por quién lo hace (/formidable 2026-10-23, OK de Felipe): «Por completar», «Revisado» o
 * «Por confirmar» no decían quién ni qué faltaba. Pendiente, lo hace Compras; hecho, ya está en los libros.
 */
export function estadoParaLaCompradora(que: "compra" | "gasto" | "plata", pendiente: boolean): { texto: string; detalle: string } {
  if (que === "plata") {
    return pendiente
      ? { texto: "Compras la confirma", detalle: "Ya la puedes usar; Compras mira el voucher y la confirma" }
      : { texto: "Confirmada", detalle: "Compras ya la confirmó: está en tu fondo" };
  }
  const la = que === "compra" ? "la" : "lo";
  return pendiente
    ? // «En revisión» (prueba ciega 2026-11-30): «Compras la revisa» se leía como si «Compras» fuera ella; quién la revisa va en el detalle.
      { texto: "En revisión", detalle: `Ya bajó de tu plata; Compras ${la} pasa a los libros` }
    : { texto: "En los libros", detalle: `Compras ya ${la} pasó a los libros` };
}

// ---------- Rediseño de Mi plata (maqueta docs/maquetas/compras-formidable-2026-10/, Felipe 2026-10-23) ----------

/**
 * Las tres columnas bajo la cifra de la billetera: lo que le dieron en la ronda, lo que compró y lo que gastó (maqueta mis-compras-rediseno-
 * 2026-10). Sin ronda abierta no hay nada que contar y no se dibujan. `antes`: lo que ya tenía al abrirla (puede ser negativo); si no es
 * cero, la cifra grande no es la suma de las tres columnas y la billetera lo dice, en vez de dejar una cuenta que no cuadra.
 */
export function cuentaDeLaBilletera(plata: Pick<MiPlata, "tiene" | "ronda">): { dieron: number; compraste: number; gastaste: number; antes: number } | null {
  if (!plata.ronda.abierta) return null;
  const { dieron, compraste, gastaste, antes } = resumenRonda(plata);
  return { dieron, compraste, gastaste, antes };
}

/**
 * En cuál de los cuatro pasos va: 0 sin ronda abierta; 2 («Manda») mientras haya prendas por mandar; 3 («Ciérrala») con compras anotadas y
 * nada por mandar; 1 («Anota») en todo lo demás. Los anteriores se pintan hechos. No agrega reglas: sale de lo que la pantalla ya sabe.
 */
export function pasoDeLaRonda(plata: Pick<MiPlata, "ronda" | "porMandar">): 0 | 1 | 2 | 3 {
  const abierta = plata.ronda.abierta;
  if (!abierta) return 0;
  if (plata.porMandar.some((t) => t.unidades > 0)) return 2;
  return abierta.compras > 0 ? 3 : 1;
}

/** Una fila de «Hoy»: una compra, un gasto o una plata que le dieron, con su ícono, su monto con signo y su estado. */
export type DatoDelMovimiento = { rotulo: string; valor: string };

export type MovimientoCompradora = {
  clave: string;
  tipo: "compra" | "gasto" | "plata";
  /** Qué ícono lleva: la bolsa de una compra, el de cada concepto de gasto, las monedas de la plata. */
  icono: "compra" | "plata" | ConceptoGasto;
  titulo: string;
  /** Lo que dice su hoja, cada dato con su rótulo: «Papel: Boleta», «Voucher: Con foto» (ADR-0716: nunca una tira con «·»). */
  datos: DatoDelMovimiento[];
  /** Lo que dice su fila, en piezas sueltas y sin lo que paga Compras, que va bajo el monto (`pagaCompras`). */
  partes: string[];
  /** Solo una compra: lo que no pagó ella y paga Compras desde Por pagar («S/ 986.96»); va bajo el monto (maqueta mis-compras-compacto-2026-11). */
  pagaCompras: string | null;
  /** Solo una compra: si falta mandar a una tienda (ámbar) o ya salió con su código (verde). Es lo que la compradora tiene que hacer o ya hizo. */
  /** `corto`: lo que dice el chip de la lista compacta («Enviada», «Falta mandar a TRU»); el código del envío vive en su hoja. */
  envio: { texto: string; corto: string; tono: "ambar" | "verde" } | null;
  /** La plata que entra suma (+, en verde); la que sale resta (−). */
  entra: boolean;
  monto: string;
  /** El mismo monto, en número (sin signo): lo que suma una ronda en el historial. */
  valor: number;
  estado: { texto: string; detalle: string; pendiente: boolean };
  fecha: string;
  creadoEn: string;
  rondaId: string | null;
  ronda: string | null;
  /** Solo en una compra: el papel (`compra_papeles.id`), para corregirla (ADR-0561). */
  compraId?: string;
  /** Solo en una compra anotada otro día: el día en que compró, «dd/mm» (20261215000000). */
  delDia?: string;
  /** Solo en un gasto de «otra cosa»: su identificador (`compra_gastos.id`), para corregirlo (ADR-0572). */
  gastoId?: string;
};

const TITULO_PLATA: Record<MedioPlata, string> = {
  transferencia: "Te transfirieron",
  yape_plin: "Te yapearon",
  efectivo: "Te dieron efectivo",
  ya_tenia: "Plata que ya tenías",
};

const conMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Sin tildes, sin mayúsculas y con el espacio que no se parte como uno normal: para comparar y buscar. */
const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\u00a0/g, " ").toLowerCase();

function detalleCompra(
  c: CompraAnotada,
  codigos: ReadonlyMap<string, readonly string[]>,
): { datos: DatoDelMovimiento[]; partes: string[]; pagaCompras: string | null; envio: MovimientoCompradora["envio"] } {
  const papel = TIPOS_PAPEL[c.tipo as TipoPapel]?.nombre ?? "Papel";
  const prendas = c.prendas === 1 ? "1 prenda" : `${c.prendas} prendas`;
  // ADR-0721: el número de cada bolsa va primero, es como la compradora la reconoce en el fardo.
  const stickers = c.bolsas.length ? `${c.bolsas.length === 1 ? "Bolsa" : "Bolsas"} ${c.bolsas.map((b) => textoSticker(b.sticker)).join(", ")}` : null;
  // Ya enviada, lo que se busca es el código para avisar a la tienda («Enviada con ENV-000118»); sin código (no se pudo leer «Mis envíos»), las tiendas.
  const enviada = codigos.get(c.id);
  const faltaMandar = c.porMandar.length > 0 ? `falta mandar a ${c.porMandar.join(", ")}` : null;
  const yaSalio = !faltaMandar && enviada?.length ? `enviada con ${listaDicha([...enviada])}` : null;
  // Lo que no pagó ella lo paga Compras desde Por pagar: se dice, para que no crea que le falta plata.
  const falta = Math.round((c.monto - c.pagado) * 100) / 100;
  const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  return {
    datos: [
      ...(c.bolsas.length ? [{ rotulo: c.bolsas.length === 1 ? "Bolsa" : "Bolsas", valor: listaDicha(c.bolsas.map((b) => textoSticker(b.sticker))) }] : []),
      ...(c.prendas > 0 ? [{ rotulo: "Prendas", valor: String(c.prendas) }] : []),
      { rotulo: "Papel", valor: papel },
      ...(falta >= 0.005 ? [{ rotulo: "Paga Compras", valor: soles(falta) }] : []),
      ...(faltaMandar
        ? [{ rotulo: "Falta mandar a", valor: listaDicha(c.porMandar.map(nombreCortoTienda)) }]
        : c.tiendas.length
          ? [{ rotulo: "Para", valor: listaDicha(c.tiendas.map(nombreCortoTienda)) }]
          : []),
      ...(enviada?.length ? [{ rotulo: "Código", valor: listaDicha([...enviada]) }] : []),
    ],
    // La lista compacta (Felipe 2026-11-30: palabras precisas) deja el tipo de papel para su hoja: a la vista, lo que la compradora busca.
    partes: [stickers, prendas, faltaMandar || yaSalio || !c.tiendas.length ? null : `Para ${listaDicha(c.tiendas.map((t) => siglaTienda(t)))}`].filter(
      (x): x is string => Boolean(x),
    ),
    pagaCompras: falta >= 0.005 ? soles(falta) : null,
    envio: faltaMandar
      ? { texto: mayuscula(faltaMandar), corto: `Falta mandar a ${listaDicha(c.porMandar.map((t) => siglaTienda(t)))}`, tono: "ambar" }
      : yaSalio
        ? { texto: mayuscula(yaSalio), corto: "Enviada", tono: "verde" }
        : null,
  };
}

/**
 * Lo que compró, gastó y anotó, en UNA lista (antes eran tres: había que juntarlas en la cabeza). Lo más nuevo primero. Arriba, lo de la
 * ronda abierta (`actuales`); lo demás, bajo «Ver rondas anteriores». Lo anotado sin ronda (la plata que le dieron antes de abrirla) va
 * arriba si es de después de la última ronda cerrada. Sin ninguna cerrada todavía, lo sin ronda es de antes de las rondas: arriba solo
 * mientras no haya una abierta, y si es de hoy (como antes de las rondas).
 */
export function movimientosDeLaCompradora(
  plata: Pick<MiPlata, "compras" | "gastos" | "anotada" | "hoy" | "ronda">,
  /** Los códigos de envío de cada compra (`codigosPorCompra`, de «Mis envíos»): la fila de una compra ya mandada dice cuál. */
  codigos: ReadonlyMap<string, readonly string[]> = new Map(),
  /** Las marcas de cada compra (ADR-0644, `fn_marcas_de_compras`): son su título y el proveedor baja al detalle. Sin ellas, «Compra a …». */
  marcas: MarcasDeCompras = new Map(),
  /** Filas que anotó otra persona en lugar de su dueña (ADR-0741, `fn_anotaciones_por_otra_persona`): la fila lo dice. */
  anotadas: ReadonlyMap<string, string> = new Map(),
): {
  actuales: MovimientoCompradora[];
  antes: MovimientoCompradora[];
} {
  const todos: MovimientoCompradora[] = [
    ...plata.compras.map((c): MovimientoCompradora => {
      const e = estadoParaLaCompradora("compra", c.porCompletar);
      const d = detalleCompra(c, codigos);
      const porMarca = marcasDichas(marcas.get(c.id)) ?? marcasDichas([...new Set(c.bolsas.flatMap((b) => (b.marca ? [b.marca] : [])))]);
      const otroNombre = porMarca !== null && plano(nombreSinSociedad(c.proveedor)) !== plano(porMarca);
      // El día de la compra, solo si no es el día en que se anotó (20261215000000): la lista la agrupa por cuándo se anotó, y sin esto una
      // compra de noviembre quedaba bajo «Hoy» sin rastro de su fecha.
      const dia = c.fecha.slice(0, 10);
      const anotadaEl = diaLima(c.creadoEn);
      const deOtroDia = dia && anotadaEl && dia !== anotadaEl ? diaMes(dia) : null;
      return {
        clave: `compra-${c.id}`,
        compraId: c.id,
        tipo: "compra",
        icono: "compra",
        titulo: porMarca ?? `Compra a ${c.proveedor}`,
        datos: [...(otroNombre ? [{ rotulo: "Proveedor", valor: nombreSinSociedad(c.proveedor) }] : []), ...(deOtroDia ? [{ rotulo: "Compra del", valor: deOtroDia }] : []), ...d.datos],
        ...(deOtroDia ? { delDia: deOtroDia } : {}),
        // El proveedor no se repite si es la misma palabra que la marca («Temu» y «temu»).
        partes: [
          ...(otroNombre ? [nombreSinSociedad(c.proveedor)] : []),
          ...d.partes,
          ...(deOtroDia ? [`Del ${deOtroDia}`] : []),
        ],
        pagaCompras: d.pagaCompras,
        envio: d.envio,
        entra: false,
        // Baja de su plata solo lo que pagó: «− S/ 0.00» si se la dejó toda a Compras.
        monto: soles(c.pagado),
        valor: c.pagado,
        estado: { ...e, pendiente: c.porCompletar },
        fecha: c.fecha,
        creadoEn: c.creadoEn,
        rondaId: c.rondaId,
        ronda: c.ronda,
      };
    }),
    ...plata.gastos.map((g): MovimientoCompradora => {
      const e = estadoParaLaCompradora("gasto", g.porCompletar);
      return {
        clave: `gasto-${g.id}`,
        gastoId: g.id,
        tipo: "gasto",
        icono: g.concepto,
        titulo: nombreGasto(g),
        datos: [{ rotulo: "Papel", valor: g.conFoto ? "Con foto" : "Sin papel" }],
        // Solo lo que falta: «Con foto» es lo normal y no se escribe.
        partes: g.conFoto ? [] : ["Sin papel"],
        pagaCompras: null,
        envio: null,
        entra: false,
        monto: soles(g.monto),
        valor: g.monto,
        estado: { ...e, pendiente: g.porCompletar },
        fecha: g.fecha,
        creadoEn: g.creadoEn,
        rondaId: g.rondaId,
        ronda: g.ronda,
      };
    }),
    ...plata.anotada.map((a): MovimientoCompradora => {
      const e = estadoParaLaCompradora("plata", !a.confirmada);
      return {
        clave: `plata-${a.id}`,
        tipo: "plata",
        icono: "plata",
        titulo: TITULO_PLATA[a.medio],
        datos: [
          { rotulo: "Cómo", valor: a.medio === "ya_tenia" ? "De antes de tu primera ronda" : MEDIOS_PLATA[a.medio].nombre },
          // La plata en la mano y la que ya tenía no traen voucher: solo se dice si hay foto.
          ...(a.conFoto || a.medio === "transferencia" || a.medio === "yape_plin" ? [{ rotulo: "Voucher", valor: a.conFoto ? "Con foto" : "Sin foto" }] : []),
        ],
        // El título ya dice el medio («Te transfirieron»): no se repite.
        partes: [],
        pagaCompras: null,
        envio: null,
        entra: true,
        monto: textoMontoAnotado(a),
        valor: a.confirmada && a.montoConfirmado != null ? a.montoConfirmado : a.monto,
        estado: { ...e, pendiente: !a.confirmada },
        fecha: a.fecha,
        creadoEn: a.creadoEn,
        rondaId: a.rondaId,
        ronda: a.ronda,
      };
    }),
  ];
  for (const [i, m] of todos.entries()) {
    const quien = anotadas.get(m.compraId ?? m.gastoId ?? m.clave.replace(/^plata-/, ""));
    if (!quien) continue;
    todos[i] = { ...m, datos: [...m.datos, { rotulo: "Lo anotó", valor: primerNombreDe(quien) }], partes: [...m.partes, `Lo anotó ${primerNombreDe(quien)}`] };
  }
  const orden = (m: MovimientoCompradora) => m.creadoEn || m.fecha;
  todos.sort((a, b) => (orden(a) < orden(b) ? 1 : orden(a) > orden(b) ? -1 : 0));
  const abierta = plata.ronda.abierta?.id ?? null;
  const desde = plata.ronda.ultimaCerrada?.cerradaEn ?? "";
  const dia = plata.hoy.fecha;
  const despues = (m: MovimientoCompradora) => new Date(m.creadoEn || m.fecha).getTime() > new Date(desde).getTime();
  // Con una ronda abierta y sin ninguna cerrada antes, lo que no tiene ronda es de antes de las rondas: va abajo.
  const esActual = (m: MovimientoCompradora) =>
    m.rondaId ? m.rondaId === abierta : desde ? despues(m) : !abierta && (!dia || m.fecha.slice(0, 10) === dia);
  return { actuales: todos.filter(esActual), antes: todos.filter((m) => !esActual(m)) };
}

const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** El nombre de un día de la lista, contado desde hoy en Lima: «Hoy», «Ayer» o «Sábado 28 de noviembre». */
export function nombreDelDia(fecha: string, hoy: string): string {
  if (fecha === hoy) return "Hoy";
  if (fecha === sumarDias(hoy, -1)) return "Ayer";
  const d = new Date(`${fecha}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return fecha;
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

/** La sigla de una tienda en su cuadro: «Tienda Lima» → «LIM», «Tienda AQP» → «AQP». La última palabra, en tres letras. */
export function siglaTienda(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  return (palabras.at(-1) ?? "?").slice(0, 3).toUpperCase();
}

// ---------- El historial por ronda (Felipe 2026-10-23, revisando Mis compras en el celular) ----------

/**
 * Una fila de «Ver rondas anteriores». Arriba solo va lo que movió su plata fuera de una compra —la plata que le dieron, lo que devolvió
 * al cerrar (o lo que CAYLA le devuelve)— y una fila por ronda; las compras y lo de «Gasté en otra cosa» van DENTRO de su ronda.
 */
export type EntradaHistorial =
  | { tipo: "plata"; clave: string; mov: MovimientoCompradora }
  | {
      tipo: "cierre";
      clave: string;
      decision: Exclude<DecisionCierre, "se_queda">;
      titulo: string;
      detalle: string;
      /** true: entra (+, verde); false: sale (−); null: todavía no se movió (lo que CAYLA te devuelve y aún no te devolvió). */
      entra: boolean | null;
      monto: string;
      estado: { texto: string; detalle: string; pendiente: boolean };
    }
  | {
      tipo: "ronda";
      clave: string;
      titulo: string;
      detalle: string;
      /** Lo que salió de su plata en la ronda: lo pagado en compras más lo gastado. */
      monto: string;
      /** Algo de la ronda que Compras todavía no pasa a los libros. */
      pendiente: boolean;
      movimientos: MovimientoCompradora[];
      /** Cómo cerró, dicho al pie del detalle («Te quedaste S/ 405.50 para tu próxima ronda»). Sin el cierre, null. */
      cierre: string | null;
    };

/**
 * «Tu última ronda» (Felipe 2026-10-27: sin ronda abierta, la columna de la derecha era un «0» y un «Ver 2» plegado): la ronda cerrada más
 * nueva, destacada, con cómo cerró y en qué va. `cierre` es lo que devolvió (o lo que CAYLA le devuelve), que el historial trae como fila
 * aparte; aquí se pega a su ronda y `resto` queda sin ambas, para no decir lo mismo dos veces. Sin ninguna ronda cerrada, `null`.
 */
export type UltimaRondaVista = {
  ronda: Extract<EntradaHistorial, { tipo: "ronda" }>;
  cierre: Extract<EntradaHistorial, { tipo: "cierre" }> | null;
  /** Qué falta de su lado: la plata por entregar o recibir manda; si no, que Compras todavía pase algo a los libros; si no, al día. */
  estado: { texto: string; detalle: string; pendiente: boolean };
  /** «Por devolver en caja S/ 80.00» (ya «Devolviste…» cuando Compras lo recibió), «Te quedaste S/ 200.00 para tu próxima ronda.», o lo que corresponda cuando no hubo plata que mover. */
  comoCerro: string;
  resto: EntradaHistorial[];
};

export function ultimaRondaDelHistorial(historial: readonly EntradaHistorial[]): UltimaRondaVista | null {
  const ronda = historial.find((e): e is Extract<EntradaHistorial, { tipo: "ronda" }> => e.tipo === "ronda" && e.clave !== `ronda-${SIN_RONDA}`);
  if (!ronda) return null;
  const id = ronda.clave.slice("ronda-".length);
  const cierre = historial.find((e): e is Extract<EntradaHistorial, { tipo: "cierre" }> => e.tipo === "cierre" && e.clave === `cierre-${id}`) ?? null;
  const estado = cierre
    ? cierre.estado
    : ronda.pendiente
      ? { texto: "En revisión", detalle: "Compras todavía pasa algo de esta ronda a los libros", pendiente: true }
      : { texto: "Todo al día", detalle: "Compras ya pasó todo de esta ronda a los libros", pendiente: false };
  const comoCerro = cierre ? `${cierre.titulo} ${cierre.monto}` : (ronda.cierre ?? "No hubo plata que mover.");
  return { ronda, cierre, estado, comoCerro, resto: historial.filter((e) => e !== ronda && e !== cierre) };
}

/** «23/10» o «21/10 al 23/10»: los días de Lima en que estuvo abierta. */
function diasDeRonda(abiertaEn: string, cerradaEn: string): string {
  const a = diaLima(abiertaEn);
  const c = diaLima(cerradaEn);
  if (!c) return "";
  return a && a !== c ? `${diaMes(a)} al ${diaMes(c)}` : diaMes(c);
}

const SIN_RONDA = "sin-ronda";

/** El historial de la compradora (lo de `antes` de `movimientosDeLaCompradora`), agrupado por ronda y del más nuevo al más viejo. */
export function historialDeLaCompradora(antes: readonly MovimientoCompradora[], cerradas: readonly RondaDeLista[]): EntradaHistorial[] {
  type ConMomento = { e: EntradaHistorial; momento: number; orden: number };
  const ms = (t: string) => Date.parse(t) || 0;
  const filas: ConMomento[] = [];
  const grupos = new Map<string, MovimientoCompradora[]>();
  for (const m of antes) {
    if (m.tipo === "plata") {
      filas.push({ e: { tipo: "plata", clave: m.clave, mov: m }, momento: ms(m.creadoEn || m.fecha), orden: 2 });
      continue;
    }
    const k = m.rondaId ?? SIN_RONDA;
    grupos.set(k, [...(grupos.get(k) ?? []), m]);
  }
  const deLista = new Map(cerradas.map((r) => [r.id, r]));
  const claves = new Set([...cerradas.map((r) => r.id), ...grupos.keys()]);
  for (const k of claves) {
    const movimientos = grupos.get(k) ?? [];
    const r = deLista.get(k) ?? null;
    const compras = movimientos.filter((m) => m.tipo === "compra").length;
    const gastos = movimientos.length - compras;
    const cuantas = [compras === 0 ? null : compras === 1 ? "1 compra" : `${compras} compras`, gastos === 0 ? null : gastos === 1 ? "1 gasto" : `${gastos} gastos`];
    const ultimo = movimientos.reduce((max, m) => Math.max(max, ms(m.creadoEn || m.fecha)), 0);
    const dias = r ? diasDeRonda(r.abiertaEn, r.cerradaEn) : "";
    filas.push({
      e: {
        tipo: "ronda",
        clave: `ronda-${k}`,
        titulo: k === SIN_RONDA ? "Antes de las rondas" : `Ronda ${r?.texto ?? movimientos[0]?.ronda ?? ""}`.trim(),
        detalle: conMayuscula(movimientos.length === 0 ? [dias, "sin compras ni gastos"].filter(Boolean).join(", ") : [dias, ...cuantas].filter(Boolean).join(", ")),
        monto: soles(redondear(movimientos.reduce((s, m) => s + m.valor, 0))),
        pendiente: movimientos.some((m) => m.estado.pendiente),
        movimientos,
        cierre: r?.decision === "se_queda" ? (r.monto > 0 ? `Te quedaste ${soles(r.monto)} para tu próxima ronda.` : "No te quedó plata.") : null,
      },
      momento: r ? ms(r.cerradaEn) : ultimo,
      orden: 1,
    });
    // Lo que devolvió al cerrarla (o lo que CAYLA le devuelve) va arriba, aparte: es plata que se movió, no una compra.
    if (r && r.decision !== "se_queda" && r.monto > 0) {
      const devuelve = r.decision === "devuelve";
      filas.push({
        e: {
          tipo: "cierre",
          clave: `cierre-${r.id}`,
          decision: r.decision,
          // Mientras Compras no lo recibe no «devolviste» todavía (ADR-0574): la plata ya no cuenta como suya, pero falta entregarla en caja.
          titulo: devuelve ? (r.resuelto ? "Devolviste en caja" : "Por devolver en caja") : "Pusiste de tu bolsillo",
          detalle: [r.texto, diaLima(r.cerradaEn) ? diaMes(diaLima(r.cerradaEn)!) : null].filter(Boolean).join(", "),
          // «Pusiste de tu bolsillo» no entra a tu plata hasta que CAYLA te lo devuelve: mientras tanto, el monto sin signo ni verde.
          entra: devuelve ? false : r.resuelto ? true : null,
          monto: soles(r.monto),
          estado: devuelve
            ? r.resuelto
              ? { texto: "Compras lo recibió", detalle: "Ya entregaste la plata en caja", pendiente: false }
              : { texto: "Entrégalo en caja", detalle: "Compras lo recibe cuando lo entregues", pendiente: true }
            : r.resuelto
              ? { texto: "Te lo devolvieron", detalle: "CAYLA ya te devolvió lo que pusiste", pendiente: false }
              : { texto: "Compras te lo devuelve", detalle: "Compras lo ve y te lo devuelve", pendiente: true },
        },
        momento: ms(r.cerradaEn),
        orden: 0,
      });
    }
  }
  // Lo más nuevo primero; a la misma hora, lo que devolvió va sobre su ronda.
  filas.sort((a, b) => b.momento - a.momento || a.orden - b.orden);
  return filas.map((f) => f.e);
}
