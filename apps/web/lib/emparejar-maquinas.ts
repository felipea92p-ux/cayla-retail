// Emparejar lo que llegó al banco con lo que cobraron las máquinas (ADR-0629, Fase B). Lógica pura: recibe las líneas del extracto
// (`lib/extracto-interbank.ts`) y lo pendiente de cada máquina (`fn_pos_pendientes`), y propone qué depósito registrar. No guarda:
// la persona confirma cada propuesta y el guardado es el de siempre (`registrar_abono_pos`).
//
// Vendemás deposita UN lote por día hábil, solo neto, con las dos tiendas juntas (ADR-0552): el lote del día D cubre lo cobrado desde
// el día del lote anterior hasta D−1. El sábado y el domingo caen juntos en el lote del lunes. Un feriado sin lote alarga el siguiente:
// por eso, si el extracto trae el lote anterior, la ventana empieza en su día.

import { DESVIO_COMISION_PUNTOS, revisarComision, type LotePendiente } from "./cuentas-dinero-reglas";
import { fechaCorta } from "./gastos-reglas";
import { solesDeCentimos, type LineaExtracto } from "./extracto-interbank";

export type EstadoPropuesta = "cuadra" | "revisar" | "sin_ventas" | "ya_registrado";

/** Un depósito de máquina que ya está en el ERP, como lo leyó la pantalla: el día y lo que llegó al banco. */
export type DepositoRegistrado = { fecha: string; centimos: number };

export type PropuestaLote = {
  linea: LineaExtracto;
  /** Los días (tienda y medio) que cubre, del más viejo al más nuevo. */
  dias: LotePendiente[];
  /** Lo cobrado esos días y la comisión que quedaría (cobrado − lo que llegó), en céntimos. */
  brutoCentimos: number;
  comisionCentimos: number;
  estado: EstadoPropuesta;
  /** Si se ofrece registrarlo de un toque. No lo es si la «comisión» sería dinero que falta. */
  registrable: boolean;
  /** Qué mirar antes de registrarlo; nulo si cuadra. */
  motivo: string | null;
};

const aCentimos = (soles: number) => Math.round(soles * 100);

/** El día anterior (`AAAA-MM-DD`), sin pasar por la zona horaria del aparato. */
function diaAntes(fecha: string, dias = 1): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

/** El día del lote anterior cuando el extracto no lo trae: el sábado para un lote del lunes; el día anterior para los demás. */
export function loteAnteriorDe(fecha: string): string {
  return diaAntes(fecha, new Date(`${fecha}T12:00:00Z`).getUTCDay() === 1 ? 2 : 1);
}

/** Sin tarifa no hay con qué medir la comisión: por encima de este porcentaje, la diferencia no se da por comisión. */
export const TOPE_COMISION_SIN_TARIFA_PCT = 5;

/**
 * Por cada lote de Vendemás del extracto, del más viejo al más nuevo, los días pendientes que cubre y si la comisión que resulta es la
 * normal. Un día se asigna a un solo lote. La regla de «comisión normal» es la del formulario del depósito (`revisarComision`): la misma
 * en los dos lugares. Aquí, además, si lo que falta para llegar a lo cobrado es más que la comisión normal, no se ofrece registrarlo:
 * sería anotar como comisión un cobro que no llegó.
 */
export function emparejarVendemas(lineas: readonly LineaExtracto[], pendientes: readonly LotePendiente[], registrados: readonly DepositoRegistrado[] = []): PropuestaLote[] {
  const lotes = lineas.filter((l) => l.tipo === "lote_vendemas" && l.centimos > 0).sort((a, b) => a.orden - b.orden);
  const yaEstan = lineasYaRegistradas(lotes, registrados);
  const usados = new Set<string>();
  return lotes.map((linea, i) => {
    // Antes que nada: si esta línea ya tiene su depósito en el ERP (mismo día y mismo monto), no se propone otra vez.
    if (yaEstan.has(linea.orden)) return { linea, dias: [], brutoCentimos: 0, comisionCentimos: 0, estado: "ya_registrado" as const, registrable: false, motivo: null };
    const desde = i > 0 ? lotes[i - 1].fecha : loteAnteriorDe(linea.fecha);
    const hasta = diaAntes(linea.fecha);
    const dias = pendientes
      .filter((p) => p.bruto > 0 && p.fecha >= desde && p.fecha <= hasta && !usados.has(p.clave))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.ubicacionNombre.localeCompare(b.ubicacionNombre, "es"));
    dias.forEach((d) => usados.add(d.clave));
    const brutoCentimos = dias.reduce((s, d) => s + aCentimos(d.bruto), 0);
    const comisionCentimos = brutoCentimos - linea.centimos;
    if (dias.length === 0) {
      return {
        linea,
        dias,
        brutoCentimos,
        comisionCentimos,
        estado: "sin_ventas",
        registrable: false,
        motivo: `No hay ventas de Vendemás por depositar del ${fechaCorta(desde)} al ${fechaCorta(hasta)}: o este depósito ya está registrado, o esas ventas se anotaron con otra máquina.`,
      };
    }
    if (comisionCentimos < 0) {
      return { linea, dias, brutoCentimos, comisionCentimos, estado: "revisar", registrable: false, motivo: "Llegó más de lo que se cobró esos días: falta anotar una venta, o una venta con tarjeta quedó en otra máquina." };
    }
    const esperado = dias.every((d) => d.esperado !== null) ? dias.reduce((s, d) => s + aCentimos(d.esperado ?? 0), 0) / 100 : null;
    const aviso = revisarComision({ bruto: brutoCentimos / 100, comision: comisionCentimos / 100, esperado });
    const real = (comisionCentimos / brutoCentimos) * 100;
    const normal = esperado === null ? TOPE_COMISION_SIN_TARIFA_PCT : (aCentimos(esperado) / brutoCentimos) * 100 + DESVIO_COMISION_PUNTOS;
    if (real > normal) {
      const sale = aviso ?? `La comisión sale ${real.toFixed(1)} % y esta máquina no tiene tarifa con que compararla.`;
      const motivo = `${sale} No lo registres como comisión: puede que un cobro no haya llegado o sea de otra máquina.`;
      return { linea, dias, brutoCentimos, comisionCentimos, estado: "revisar", registrable: false, motivo };
    }
    return { linea, dias, brutoCentimos, comisionCentimos, estado: aviso ? "revisar" : "cuadra", registrable: true, motivo: aviso };
  });
}

/**
 * Qué líneas del banco ya tienen su depósito registrado: se emparejan por día y monto exactos, cada depósito con UNA línea (dos lotes
 * iguales el mismo día y un solo depósito: la segunda línea sigue por registrar). Es el segundo candado contra registrar dos veces; el
 * primero es que un día ya cubierto no vuelve a «pendiente» (`fn_pos_pendientes`).
 */
export function lineasYaRegistradas(lineas: readonly LineaExtracto[], registrados: readonly DepositoRegistrado[]): Set<number> {
  const quedan = new Map<string, number>();
  for (const r of registrados) quedan.set(`${r.fecha}|${r.centimos}`, (quedan.get(`${r.fecha}|${r.centimos}`) ?? 0) + 1);
  const ya = new Set<number>();
  for (const l of [...lineas].sort((a, b) => a.orden - b.orden)) {
    const k = `${l.fecha}|${l.centimos}`;
    const n = quedan.get(k) ?? 0;
    if (n > 0) {
      ya.add(l.orden);
      quedan.set(k, n - 1);
    }
  }
  return ya;
}

// ---- Izipay, pago por pago (ADR-0629, Fase B, actividad 4) -------------------------------------------------------------------
// El QR de Izipay llega suelto a Interbank, un «Abono QR IBK» por pago, con las tiendas mezcladas y en el orden en que se cobró. Lo que se
// paga con tarjeta (en la máquina o escaneando el QR con la app del banco) llega en lotes «PAGO IZIPAY <código de comercio>», y el del
// lunes junta viernes, sábado y domingo (Izipay no abona el fin de semana). Un código NO es siempre una tienda (ADR-0629, act. 2026-12-23):
// el abono grande del día junta la tarjeta de TODAS las tiendas bajo un solo código; los chicos pueden ser de una sola.

/** Un pago de una máquina como lo devuelve `fn_pos_pagos_por_depositar`, con sus montos en céntimos. */
export type PagoMaquina = {
  origen: "venta_pago" | "separacion_pago" | "cambio";
  origenId: string;
  clave: string;
  fecha: string;
  /** La hora del cobro (ISO): decide el orden cuando dos pagos son del mismo monto. */
  hora: string;
  ubicacionId: string;
  ubicacionNombre: string;
  medio: "qr" | "tarjeta";
  montoCentimos: number;
  /** Lo que llega suelto con la tarifa de su medio (gratis los primeros días del mes); nulo sin tarifa. */
  netoCentimos: number | null;
  /** Lo que llega dentro de un lote de tarjeta (un QR pagado con tarjeta cobra como tarjeta). */
  netoTarjetaCentimos: number | null;
  depositado: boolean;
  /** Su día ya tiene un depósito que no dice qué pagos cubrió: se cuadra con «Cuadrar depósitos». */
  diaSinDetalle: boolean;
};

const centimosONull = (v: unknown) => (v === null || v === undefined ? null : Math.round(Number(v) * 100));
export function leerPagoMaquina(f: Record<string, unknown>): PagoMaquina {
  return {
    origen: String(f.origen) as PagoMaquina["origen"],
    origenId: String(f.origen_id),
    clave: String(f.clave),
    fecha: String(f.fecha),
    hora: String(f.hora),
    ubicacionId: String(f.ubicacion_id),
    ubicacionNombre: String(f.ubicacion_nombre ?? ""),
    medio: String(f.medio) as PagoMaquina["medio"],
    montoCentimos: Math.round(Number(f.monto) * 100),
    netoCentimos: centimosONull(f.neto_esperado),
    netoTarjetaCentimos: centimosONull(f.neto_tarjeta),
    depositado: f.depositado === true,
    diaSinDetalle: f.dia_sin_detalle === true,
  };
}

/** Un depósito que se propone: lo que llegó (líneas del banco) y los pagos que lo explican. */
export type PropuestaIzipay = {
  clave: string;
  /** El día del banco: es la fecha del depósito. */
  fecha: string;
  tipo: "qr" | "lote";
  lineas: LineaExtracto[];
  pagos: PagoMaquina[];
  netoCentimos: number;
  brutoCentimos: number;
  estado: EstadoPropuesta;
  motivo: string | null;
};

export type CuadreIzipay = {
  propuestas: PropuestaIzipay[];
  /** Llegaron al banco y ninguna venta del ERP las explica: una venta anotada con otro medio («Yape»), o que nadie registró. */
  sinVenta: LineaExtracto[];
  /** QR cobrados en los días del extracto que no llegaron ni sueltos ni en un lote. */
  sinLlegar: PagoMaquina[];
  /** Líneas de días que ya tienen su depósito registrado: no se proponen otra vez. */
  yaRegistradas: LineaExtracto[];
  /** Depósitos anotados que no calzan línea por línea: lo de su día y los tres anteriores no se propone. */
  enDuda: DepositoEnDuda[];
};

export type DepositoEnDuda = { fecha: string; centimos: number; lineas: number };

/** El día del lote anterior de Izipay cuando el extracto no lo trae: el viernes para un lote del lunes; el día anterior para los demás. */
export function loteAnteriorIzipay(fecha: string): string {
  return diaAntes(fecha, new Date(`${fecha}T12:00:00Z`).getUTCDay() === 1 ? 3 : 1);
}

const suma = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const porHora = (a: PagoMaquina, b: PagoMaquina) => a.hora.localeCompare(b.hora) || a.origenId.localeCompare(b.origenId);
const idDe = (p: PagoMaquina) => `${p.origen}:${p.origenId}`;
const esDeIzipay = (l: LineaExtracto) => (l.tipo === "qr_izipay" || l.tipo === "lote_izipay") && l.centimos > 0;
/** Un depósito puede juntar lo de varios días: el lunes trae viernes, sábado y domingo. */
const DIAS_QUE_JUNTA_UN_DEPOSITO = 3;

/** Un grupo de `xs` que sume exactamente `meta`, o nulo. Entre varios, el que tiene más de los preferidos. Todos los valores son positivos. */
function queSumen<T>(xs: readonly T[], valor: (x: T) => number, preferido: (x: T) => boolean, meta: number): T[] | null {
  const alcanza = new Map<number, { puntos: number; usa: T[] }>([[0, { puntos: 0, usa: [] }]]);
  for (const x of xs) {
    const punto = preferido(x) ? 1 : 0;
    for (const [s, sol] of [...alcanza]) {
      const t = s + valor(x);
      if (t > meta) continue;
      const antes = alcanza.get(t);
      if (!antes || sol.puntos + punto > antes.puntos) alcanza.set(t, { puntos: sol.puntos + punto, usa: [...sol.usa, x] });
    }
  }
  return alcanza.get(meta)?.usa ?? null;
}

/**
 * Qué líneas de Izipay ya están dentro de un depósito anotado. El depósito no guarda sus líneas, así que se deducen del dinero:
 * primero, por su día, una línea del mismo monto o un grupo que sume exacto; si no, las de los QR que ya figuran depositados. Lo que
 * aun así no se explica deja en duda su día y los anteriores: esas líneas no se proponen (se anotaría dos veces el mismo dinero).
 */
function lineasYaDepositadas(lineas: readonly LineaExtracto[], pagos: readonly PagoMaquina[], registrados: readonly DepositoRegistrado[]) {
  const izi = lineas.filter(esDeIzipay).sort((a, b) => a.orden - b.orden);
  const usadas = new Set<number>();
  const enDuda = new Set<number>();
  const dudas: DepositoEnDuda[] = [];
  // Cada QR ya depositado explica UNA línea: primero los que dicen qué depósito los cubrió, después los de días sin detalle.
  const depositados = pagos.filter((p) => p.medio === "qr" && (p.depositado || p.diaSinDetalle)).sort((a, b) => Number(b.depositado) - Number(a.depositado) || porHora(a, b));
  const explicados = new Set<string>();
  const explica = (l: LineaExtracto) =>
    depositados.find((p) => !explicados.has(idDe(p)) && p.netoCentimos === l.centimos && p.fecha === l.fecha) ??
    depositados.find((p) => !explicados.has(idDe(p)) && p.netoCentimos === l.centimos && p.fecha === diaAntes(l.fecha));
  const usar = (l: LineaExtracto) => {
    usadas.add(l.orden);
    const p = l.tipo === "qr_izipay" ? explica(l) : undefined;
    if (p) explicados.add(idDe(p));
  };
  const libresDe = (fecha: string) => izi.filter((l) => l.fecha === fecha && !usadas.has(l.orden));

  if (izi.length === 0) return { usadas, enDuda, dudas, explicados };
  const primero = diaAntes(izi.reduce((m, l) => (l.fecha < m ? l.fecha : m), izi[0].fecha), DIAS_QUE_JUNTA_UN_DEPOSITO);
  const propios = registrados.filter((r) => r.fecha >= primero).sort((a, b) => a.fecha.localeCompare(b.fecha) || b.centimos - a.centimos);
  const deVarias = propios.filter((r) => {
    const una = libresDe(r.fecha).find((l) => l.centimos === r.centimos);
    if (una) usar(una);
    return !una;
  });
  const sinLineas = deVarias.filter((r) => {
    const varias = queSumen(libresDe(r.fecha), (l) => l.centimos, (l) => l.tipo === "qr_izipay" && explica(l) !== undefined, r.centimos);
    varias?.forEach(usar);
    return !varias;
  });
  for (const r of sinLineas) {
    let falta = r.centimos;
    for (const p of depositados) {
      if (explicados.has(idDe(p))) continue;
      const l = izi.find((x) => x.tipo === "qr_izipay" && !usadas.has(x.orden) && x.centimos === p.netoCentimos && x.centimos <= falta && x.fecha <= r.fecha && (x.fecha === p.fecha || diaAntes(x.fecha) === p.fecha));
      if (!l) continue;
      usadas.add(l.orden);
      explicados.add(idDe(p));
      falta -= l.centimos;
    }
    if (falta === 0) continue;
    const desde = diaAntes(r.fecha, DIAS_QUE_JUNTA_UN_DEPOSITO);
    const tocadas = izi.filter((l) => !usadas.has(l.orden) && !enDuda.has(l.orden) && l.fecha >= desde && l.fecha <= r.fecha);
    tocadas.forEach((l) => enDuda.add(l.orden));
    if (tocadas.length > 0) dudas.push({ fecha: r.fecha, centimos: r.centimos, lineas: tocadas.length });
  }
  return { usadas, enDuda, dudas, explicados };
}

/** La marca de un envío (`p_token`): la misma si se reintenta lo mismo, distinta si cambia lo que se manda. */
export function llaveDeEnvio(p: PropuestaIzipay | PropuestaLote): string {
  const [fecha, centimos, partes] = "pagos" in p ? [p.fecha, p.netoCentimos, p.pagos.map(idDe)] : [p.linea.fecha, p.linea.centimos, p.dias.map((d) => d.clave)];
  return [fecha, centimos, ...partes.sort()].join("|");
}

type AbonoDeTarjeta = { lineas: LineaExtracto[]; fecha: string; desde: string; hasta: string; centimos: number };

/** Si lo que llegó es lo que esos pagos dejan con la comisión normal (la de la tarifa, ± `DESVIO_COMISION_PUNTOS`), si sobra o si falta. */
function comisionNormal(pagos: readonly PagoMaquina[], llego: number): "normal" | "sobra" | "falta" {
  const bruto = suma(pagos.map((p) => p.montoCentimos));
  const desvio = ((suma(pagos.map((p) => p.netoTarjetaCentimos ?? 0)) - llego) / bruto) * 100;
  if (llego > bruto || desvio < -DESVIO_COMISION_PUNTOS) return "sobra";
  return desvio > DESVIO_COMISION_PUNTOS ? "falta" : "normal";
}

function loteQueCuadra(lineas: LineaExtracto[], pagos: PagoMaquina[]): PropuestaIzipay {
  return {
    clave: `lote:${lineas[0].orden}`,
    fecha: lineas[0].fecha,
    tipo: "lote",
    lineas,
    pagos,
    netoCentimos: suma(lineas.map((l) => l.centimos)),
    brutoCentimos: suma(pagos.map((p) => p.montoCentimos)),
    estado: "cuadra",
    motivo: null,
  };
}

/**
 * Empareja el extracto con los pagos de Izipay. Los QR sueltos primero, por día y monto exactos, en el orden en que se cobraron (dos del
 * mismo monto se emparejan en orden de hora; uno cobrado a medianoche puede llegar al día siguiente). Después, los lotes de tarjeta: el
 * que es de UNA tienda al céntimo y, con lo que queda, el grande de cada día contra la tarjeta de todas, si la comisión que resulta es
 * la normal. Un lote que no calza no se propone: dice cuánto sobra o falta.
 */
export function emparejarIzipay(lineas: readonly LineaExtracto[], pagos: readonly PagoMaquina[], registrados: readonly DepositoRegistrado[] = []): CuadreIzipay {
  const libres = pagos.filter((p) => !p.depositado && !p.diaSinDetalle).sort(porHora);
  const usados = new Set<string>();
  const anotado = lineasYaDepositadas(lineas, pagos, registrados);
  const propuestas: PropuestaIzipay[] = [];
  const sinVenta: LineaExtracto[] = [];
  const yaRegistradas: LineaExtracto[] = [];

  // 1. Los QR sueltos, por día del banco.
  const qr = lineas.filter((l) => l.tipo === "qr_izipay" && l.centimos > 0).sort((a, b) => a.orden - b.orden);
  const porDia = new Map<string, LineaExtracto[]>();
  for (const l of qr) porDia.set(l.fecha, [...(porDia.get(l.fecha) ?? []), l]);
  for (const [fecha, delDia] of porDia) {
    const llegaron: LineaExtracto[] = [];
    const explican: PagoMaquina[] = [];
    for (const l of delDia) {
      if (anotado.usadas.has(l.orden)) {
        yaRegistradas.push(l);
        continue;
      }
      if (anotado.enDuda.has(l.orden)) continue;
      const buscar = (dia: string) => libres.find((p) => p.medio === "qr" && p.fecha === dia && !usados.has(idDe(p)) && p.netoCentimos === l.centimos);
      const p = buscar(fecha) ?? buscar(diaAntes(fecha));
      if (p) {
        usados.add(idDe(p));
        llegaron.push(l);
        explican.push(p);
        continue;
      }
      // Sin venta libre que la explique: o su día ya está depositado (no se vuelve a ofrecer), o llegó sin venta.
      const cubierta = pagos.find((x) => x.medio === "qr" && (x.depositado || x.diaSinDetalle) && !anotado.explicados.has(idDe(x)) && (x.fecha === fecha || x.fecha === diaAntes(fecha)) && x.netoCentimos === l.centimos);
      if (cubierta) anotado.explicados.add(idDe(cubierta));
      (cubierta ? yaRegistradas : sinVenta).push(l);
    }
    if (explican.length > 0) {
      const neto = suma(llegaron.map((l) => l.centimos));
      const bruto = suma(explican.map((p) => p.montoCentimos));
      propuestas.push({ clave: `qr:${fecha}`, fecha, tipo: "qr", lineas: llegaron, pagos: explican, netoCentimos: neto, brutoCentimos: bruto, estado: "cuadra", motivo: null });
    }
  }

  // 2. Los lotes de tarjeta. Primero los que son de UNA tienda al céntimo; con lo que sobra, el abono grande de cada día, que junta la
  // tarjeta de todas. Los días que cubre salen del abono anterior del mismo código (o del día hábil anterior).
  const lotes = lineas.filter((l) => l.tipo === "lote_izipay" && l.centimos > 0).sort((a, b) => a.orden - b.orden);
  const tiendaDe = new Map<string, string>();
  const ultimo = new Map<string, { fecha: string; desde: string }>();
  const resto = new Map<string, AbonoDeTarjeta>();
  const tarjetaLibre = (a: { desde: string; hasta: string }) => libres.filter((p) => !usados.has(idDe(p)) && p.fecha >= a.desde && p.fecha <= a.hasta && p.netoTarjetaCentimos !== null);
  const yaDepositadoEn = (a: { desde: string; hasta: string }) => pagos.some((p) => (p.depositado || p.diaSinDetalle) && p.fecha >= a.desde && p.fecha <= a.hasta);
  for (const l of lotes) {
    const codigo = l.codigoComercio ?? "";
    const antes = ultimo.get(codigo);
    const desde = antes?.fecha === l.fecha ? antes.desde : (antes?.fecha ?? loteAnteriorIzipay(l.fecha));
    ultimo.set(codigo, { fecha: l.fecha, desde });
    const hasta = diaAntes(l.fecha);
    if (anotado.usadas.has(l.orden)) {
      propuestas.push({ clave: `lote:${l.orden}`, fecha: l.fecha, tipo: "lote", lineas: [l], pagos: [], netoCentimos: l.centimos, brutoCentimos: 0, estado: "ya_registrado", motivo: null });
      continue;
    }
    if (anotado.enDuda.has(l.orden)) continue;
    const enVentana = tarjetaLibre({ desde, hasta });
    const tiendas = [...new Set(enVentana.map((p) => p.ubicacionId))].sort((a, b) => Number(b === tiendaDe.get(codigo)) - Number(a === tiendaDe.get(codigo)));
    let calzo: PagoMaquina[] | null = null;
    for (const t of tiendas) {
      const deLaTienda = enVentana.filter((p) => p.ubicacionId === t);
      const soloTarjeta = deLaTienda.filter((p) => p.medio === "tarjeta");
      const soloQr = deLaTienda.filter((p) => p.medio === "qr");
      calzo = [soloTarjeta, soloQr, deLaTienda].find((g) => g.length > 0 && suma(g.map((p) => p.netoTarjetaCentimos ?? 0)) === l.centimos) ?? null;
      if (calzo) break;
    }
    if (calzo) {
      calzo.forEach((p) => usados.add(idDe(p)));
      tiendaDe.set(codigo, calzo[0].ubicacionId);
      propuestas.push(loteQueCuadra([l], calzo));
      continue;
    }
    const k = `${l.fecha}|${codigo}`;
    const abono = resto.get(k) ?? { lineas: [], fecha: l.fecha, desde, hasta, centimos: 0 };
    abono.lineas.push(l);
    abono.centimos += l.centimos;
    resto.set(k, abono);
  }

  // Lo que no es de una sola tienda: por día, el abono más grande se compara con la tarjeta de todas las tiendas (con la comisión normal,
  // que no siempre es la de la tarifa al céntimo). Los demás no se proponen.
  const comparados = new Set<string>();
  for (const abono of [...resto.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || b.centimos - a.centimos)) {
    const enVentana = tarjetaLibre(abono);
    const tarjeta = enVentana.filter((p) => p.medio === "tarjeta");
    const dias = abono.desde === abono.hasta ? `El ${fechaCorta(abono.hasta)}` : `Del ${fechaCorta(abono.desde)} al ${fechaCorta(abono.hasta)}`;
    const otraFecha = yaDepositadoEn(abono) ? " También puede que ya esté en un depósito anotado con otra fecha." : "";
    const sinProponer = (estado: EstadoPropuesta, motivo: string) =>
      propuestas.push({ clave: `lote:${abono.lineas[0].orden}`, fecha: abono.fecha, tipo: "lote", lineas: abono.lineas, pagos: [], netoCentimos: abono.centimos, brutoCentimos: 0, estado, motivo: motivo + otraFecha });
    if (comparados.has(abono.fecha) || tarjeta.length === 0) {
      sinProponer("sin_ventas", `${dias} ninguna tienda suma ${solesDeCentimos(abono.centimos)} con lo cobrado con tarjeta: falta anotar una venta, o una tarjeta quedó en otra máquina.`);
      continue;
    }
    comparados.add(abono.fecha);
    // La tarjeta sola; si no alcanza, con los QR que no llegaron sueltos (un QR pagado con tarjeta).
    const grupo = [tarjeta, enVentana].find((g) => comisionNormal(g, abono.centimos) === "normal");
    if (grupo) {
      grupo.forEach((p) => usados.add(idDe(p)));
      propuestas.push(loteQueCuadra(abono.lineas, grupo));
      continue;
    }
    const bruto = suma(tarjeta.map((p) => p.montoCentimos));
    const base = `${dias} hay ${solesDeCentimos(bruto)} anotados con tarjeta en todas las tiendas y llegaron ${solesDeCentimos(abono.centimos)}`;
    if (comisionNormal(tarjeta, abono.centimos) === "sobra") {
      sinProponer("revisar", `${base}: falta anotar una venta con tarjeta, o se anotó con otro medio.`);
    } else {
      const faltan = suma(tarjeta.map((p) => p.netoTarjetaCentimos ?? 0)) - abono.centimos;
      sinProponer("revisar", `${base}: faltan ${solesDeCentimos(faltan)}. No lo registres como comisión: puede que un cobro no haya llegado o sea de otra máquina.`);
    }
  }

  // 3. Lo que se cobró con QR en los días del extracto y no llegó por ningún lado.
  const desde = lineas.length ? lineas.reduce((m, l) => (l.fecha < m ? l.fecha : m), lineas[0].fecha) : "";
  const hasta = lineas.length ? lineas.reduce((m, l) => (l.fecha > m ? l.fecha : m), lineas[0].fecha) : "";
  // Un QR cuya línea está en duda no se dice «no llegó»: puede ser justo esa.
  const dudosas = lineas.filter((l) => anotado.enDuda.has(l.orden));
  const enDudaSuLinea = (p: PagoMaquina) => dudosas.some((l) => l.centimos === p.netoCentimos && (l.fecha === p.fecha || diaAntes(l.fecha) === p.fecha));
  const sinLlegar = libres.filter((p) => p.medio === "qr" && !usados.has(idDe(p)) && p.fecha >= desde && p.fecha <= hasta && !enDudaSuLinea(p));

  propuestas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.tipo.localeCompare(b.tipo));
  const porOrden = (a: LineaExtracto, b: LineaExtracto) => a.orden - b.orden;
  return { propuestas, sinVenta: sinVenta.sort(porOrden), sinLlegar, yaRegistradas: yaRegistradas.sort(porOrden), enDuda: anotado.dudas };
}
