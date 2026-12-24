import { fechaCorta, montoDentroDelTope, parsearMonto, textoMes, type Resultado } from "./gastos-reglas";
import { sumarMeses } from "./impuestos-reglas";
import { diaLima, diasEntreFechas } from "./fechas-lima";

// Finanzas ▸ Cuentas y dinero (ADR-0195 F3, 20260925110000): lógica pura, sin servidor ni navegador. La leen las páginas
// (servidor) y los paneles (cliente). Los saldos NO se calculan aquí: los suma la base (`fn_cuentas_dinero_saldos`); aquí
// solo se ordenan, se agrupan y se explican.

// ---- Vocabulario ------------------------------------------------------------------------------------------------------

// `fondo`: el fondo de compras de una persona (1413). Nace con `entregar_fondo` y no se agrega a mano.
export type TipoCuenta = "cajon" | "caja_fuerte" | "por_rendir" | "banco" | "por_abonar" | "tarjeta_credito" | "fondo";
export const TEXTO_TIPO_CUENTA: Record<TipoCuenta, string> = {
  cajon: "Cajón o fondo fijo",
  caja_fuerte: "Caja fuerte",
  por_rendir: "Por rendir",
  banco: "Banco o billetera",
  por_abonar: "Por depositar (máquina de cobro)",
  tarjeta_credito: "Tarjeta de crédito (deuda)",
  fondo: "Fondo de compras",
};
/** Las que nacen con el sistema (con cada sede, o una sola): se ven, no se archivan. */
export const TIPOS_AUTOMATICOS: readonly TipoCuenta[] = ["cajon", "caja_fuerte", "por_rendir"];
/** Las que el líder agrega en Configuración. */
export const TIPOS_QUE_SE_AGREGAN: readonly { tipo: TipoCuenta; texto: string }[] = [
  { tipo: "banco", texto: "Banco o billetera (104)" },
  { tipo: "por_abonar", texto: "Por depositar: lo que una máquina de tarjeta o QR aún no depositó (105)" },
  { tipo: "tarjeta_credito", texto: "Tarjeta de crédito de CAYLA (451)" },
];

export type TipoMovimiento = "aporte" | "prestamo" | "retiro" | "devolucion_prestamo" | "deposito" | "abono_tarjeta" | "pago_tarjeta" | "entre_cuentas" | "pago_planilla" | "pago_sunat" | "pago_claure" | TipoPorExplicar;

// ADR-0742: una diferencia de plata que nadie sabe explicar. No es venta, gasto ni aporte: queda pendiente hasta saber qué fue.
export type TipoPorExplicar = "faltante_por_explicar" | "sobrante_por_explicar";
export function esPorExplicar(tipo: string): tipo is TipoPorExplicar {
  return tipo === "faltante_por_explicar" || tipo === "sobrante_por_explicar";
}
export const TEXTO_MOVIMIENTO: Record<TipoMovimiento, string> = {
  aporte: "Aporte del dueño",
  prestamo: "Préstamo del dueño",
  retiro: "Retiro de utilidades",
  devolucion_prestamo: "Devolución de préstamo al dueño",
  deposito: "Depósito al banco",
  abono_tarjeta: "Depósito de la máquina",
  pago_tarjeta: "Pago de la tarjeta de crédito",
  entre_cuentas: "Entre cuentas",
  // ADR-0417, situaciones 15 y 16: salen de un banco y bajan una deuda (sueldos por pagar · IGV), no van a otra cuenta.
  pago_planilla: "Pago de la planilla",
  pago_sunat: "Pago a SUNAT",
  // ADR-0560: sale de un banco y baja lo que se le debe a CLAURE (la empresa de Claudia).
  pago_claure: "Pago a CLAURE",
  faltante_por_explicar: "Falta plata por explicar",
  sobrante_por_explicar: "Sobra plata por explicar",
};

/** En el orden de la tabla de Configuración y de `fn_medios_de_cobro` (ADR-0429: el QR tiene su fila, como la tarjeta). */
export type MedioCobro = "yape" | "plin" | "tarjeta" | "qr" | "transferencia";
export const MEDIOS_COBRO: readonly MedioCobro[] = ["yape", "plin", "tarjeta", "qr", "transferencia"];
export const TEXTO_MEDIO_COBRO: Record<MedioCobro, string> = { yape: "Yape", plin: "Plin", tarjeta: "Tarjeta", qr: "QR", transferencia: "Transferencia" };
/** Los que cobra una máquina (Izipay, Vendemás) y esperan en su cuenta «por depositar» hasta que la máquina los deposita. */
export const MEDIOS_DE_MAQUINA: readonly MedioCobro[] = ["tarjeta", "qr"];
/** A qué tipo de cuenta puede entrar cada medio (la base lo vuelve a exigir). */
export function tiposParaMedio(medio: MedioCobro): TipoCuenta[] {
  return MEDIOS_DE_MAQUINA.includes(medio) ? ["por_abonar", "banco"] : ["banco"];
}

// ---- Las máquinas de cobro (ADR-0429) -----------------------------------------------------------------------------------

/** La tarifa vigente de una máquina para un medio (ADR-0429, act. 4): SOLO estima y avisa; la comisión real sale del depósito. */
export type TarifaPos = { tasaPct: number; igvSobreTasa: boolean; cargoFijo: number; diasAbono: number; desde: string | null };
export function leerTarifa(f: Fila): TarifaPos | null {
  if (f.tasa_pct === null || f.tasa_pct === undefined) return null;
  return { tasaPct: num(f.tasa_pct), igvSobreTasa: f.igv_sobre_tasa !== false, cargoFijo: num(f.cargo_fijo), diasAbono: num(f.dias_abono), desde: texto(f.tarifa_desde) };
}
/** El nombre de la máquina de una cuenta puente: «Por depositar Vendemás» → «Vendemás»; sin nombre, nulo. */
export function nombreDeMaquinaDeLaPuente(nombreCuentaPuente: string | null | undefined): string | null {
  const maquina = (nombreCuentaPuente ?? "").replace(/^por depositar\s+/i, "").trim();
  return maquina || null;
}
/** El ejemplo del voucher de un depósito de máquina sigue a la máquina elegida (ADR-0290): «Por depositar Vendemás» → «Depósito Vendemás 15-oct».
 *  Sin máquina elegida, un texto neutro que no nombra a ninguna. */
export function ejemploReferenciaDeposito(nombreCuentaPuente: string | null | undefined): string {
  return `Depósito ${nombreDeMaquinaDeLaPuente(nombreCuentaPuente) ?? "de la máquina"} 15-oct`;
}
/** El título del depósito cuando se abre desde el aviso de una máquina («Depósito de Vendemás»); sin máquina, el de siempre. */
export function tituloDelMovimiento(nombreCuentaPuenteDelAviso: string | null | undefined): string {
  const maquina = nombreDeMaquinaDeLaPuente(nombreCuentaPuenteDelAviso);
  return maquina ? `Depósito de ${maquina}` : "Registrar movimiento";
}
/** El ejemplo de «Monto que llegó al banco»: lo cobrado de los días marcados menos la comisión que se espera, si todos tienen tarifa
 *  (es lo que debería decir el banco); si no, un texto que no inventa ningún número (ADR-0290). */
export function ejemploMontoDeposito(bruto: number, esperado: number | null, dias: number): string {
  if (dias <= 0 || esperado === null || !(bruto > esperado)) return "Lo que dice tu banco";
  return (Math.round((bruto - esperado) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** «Por depositar» es plata de una máquina que se cruza contra un depósito centavo a centavo: su saldo se ve con céntimos (S/ 149.90),
 *  no redondeado como el resto de las cuentas (S/ 150). */
export const saldoConCentimos = (tipo: TipoCuenta): boolean => tipo === "por_abonar";
/** «3,5 % + IGV + S/ 0.20 por pago · deposita en 2 días hábiles»; sin tarifa, lo dice (y cuántos días se esperan antes de avisar). */
export function textoTarifa(t: TarifaPos | null): string {
  if (!t) return "Sin tarifa: solo avisa pasados 3 días hábiles";
  // Con punto decimal, como todo monto y porcentaje del ERP («3.5 %», «2.95 %»).
  const tasa = `${Number(t.tasaPct.toFixed(2))} %${t.igvSobreTasa && t.tasaPct > 0 ? " + IGV" : ""}`;
  const fijo = t.cargoFijo > 0 ? ` + ${soles2(t.cargoFijo)} por pago` : "";
  const dias = t.diasAbono === 0 ? "deposita el mismo día" : t.diasAbono === 1 ? "deposita al día hábil siguiente" : `deposita en ${t.diasAbono} días hábiles`;
  return `${t.tasaPct === 0 && t.cargoFijo === 0 ? "Sin comisión" : tasa + fijo} · ${dias}`;
}

export type SedeDeMaquina = { ubicacionId: string; ubicacionNombre: string; medio: MedioCobro; porDefecto: boolean; tarifa: TarifaPos | null };
export type MaquinaPos = {
  id: string;
  nombre: string;
  cuentaId: string;
  cuentaNombre: string;
  archivada: boolean;
  /** A qué banco deposita: lo que la hoja del depósito trae puesto (`fn_pos_bancos_de_maquinas`). */
  bancoId: string | null;
  /** En qué tiendas cobra y con qué medio; `porDefecto` si hoy es a donde entra ese medio en esa tienda (`medios_de_cobro`). */
  sedes: SedeDeMaquina[];
};

/** `fn_pos_maquinas` devuelve una fila por máquina, tienda y medio (y una con la tienda en nulo si no opera en ninguna):
 *  aquí se juntan por máquina, en el orden en que llegan. */
export function agruparMaquinas(filas: readonly Record<string, unknown>[]): MaquinaPos[] {
  const porId = new Map<string, MaquinaPos>();
  for (const f of filas) {
    const id = String(f.maquina_id);
    let m = porId.get(id);
    if (!m) {
      m = { id, nombre: String(f.nombre), cuentaId: String(f.cuenta_id), cuentaNombre: String(f.cuenta_nombre ?? ""), archivada: Boolean(f.archivada), bancoId: null, sedes: [] };
      porId.set(id, m);
    }
    if (f.ubicacion_id !== null && f.ubicacion_id !== undefined) {
      m.sedes.push({ ubicacionId: String(f.ubicacion_id), ubicacionNombre: String(f.ubicacion_nombre ?? ""), medio: String(f.medio) as MedioCobro, porDefecto: Boolean(f.por_defecto), tarifa: leerTarifa(f) });
    }
  }
  return [...porId.values()];
}

/** Los medios con que cobra una máquina (sin repetir tiendas), con la tarifa vigente de cada uno: lo que se edita en Configuración. */
export function mediosDeMaquina(m: Pick<MaquinaPos, "sedes">): { medio: MedioCobro; tarifa: TarifaPos | null }[] {
  const vistos = new Map<MedioCobro, TarifaPos | null>();
  for (const s of m.sedes) if (!vistos.has(s.medio)) vistos.set(s.medio, s.tarifa);
  return MEDIOS_DE_MAQUINA.filter((medio) => vistos.has(medio)).map((medio) => ({ medio, tarifa: vistos.get(medio) ?? null }));
}

export type BorradorTarifa = { medio: MedioCobro; tasa: string; igvSobreTasa: boolean; cargoFijo: string; diasAbono: string };
export type PayloadTarifa = { p_maquina_id: string; p_medio: MedioCobro; p_tasa_pct: number; p_igv_sobre_tasa: boolean; p_cargo_fijo: number; p_dias_abono: number };

/** Lo que exige la base (`guardar_pos_tarifa`), dicho antes de mandar: tasa de 0 a 100, cargo de S/ 0 a 50 y días de 0 a 15. */
/** Un número que puede ser cero (una tasa o un cargo que la máquina no cobra): vacío o «0» valen 0; lo demás, la regla de plata. */
function numeroOCero(texto: string): Resultado<number> {
  const t = texto.trim();
  if (t === "" || /^0+([.,]0*)?$/.test(t)) return { ok: true, valor: 0 };
  return parsearMonto(t);
}

/** Lo que le falta a los días de abono, o `null`: un entero de 0 a 15, como exige la base. */
export function problemaDeDiasAbono(texto: string): string | null {
  const t = texto.trim();
  return /^\d{1,2}$/.test(t) && Number(t) <= 15 ? null : "Los días de abono van de 0 a 15.";
}

export function validarTarifa(b: BorradorTarifa, maquinaId: string): Resultado<PayloadTarifa> {
  const tasa = numeroOCero(b.tasa);
  if (!tasa.ok) return { ok: false, error: `Tasa: ${tasa.error.charAt(0).toLowerCase()}${tasa.error.slice(1)}` };
  if (tasa.valor > 100) return { ok: false, error: "La tasa va de 0 a 100 %." };
  const fijo = numeroOCero(b.cargoFijo);
  if (!fijo.ok) return { ok: false, error: `Cargo fijo: ${fijo.error.charAt(0).toLowerCase()}${fijo.error.slice(1)}` };
  if (fijo.valor > 50) return { ok: false, error: `El cargo fijo por pago va de ${soles2(0)} a ${soles2(50)}.` };
  const dias = problemaDeDiasAbono(b.diasAbono);
  if (dias) return { ok: false, error: dias };
  return {
    ok: true,
    valor: { p_maquina_id: maquinaId, p_medio: b.medio, p_tasa_pct: Math.round(tasa.valor * 100) / 100, p_igv_sobre_tasa: b.igvSobreTasa, p_cargo_fijo: Math.round(fijo.valor * 100) / 100, p_dias_abono: Number(b.diasAbono) },
  };
}

/** Por máquina, lo que espera depósito y lo que ya está atrasado (`fn_pos_alertas`). */
export type AlertaPos = { maquinaId: string; nombre: string; cuentaId: string; pendientes: number; montoPendiente: number; esperado: number | null; atrasados: number; montoAtrasado: number; diasHabilesMasViejo: number; diasAbono: number; sinTarifa: boolean };
export function leerAlertaPos(f: Fila): AlertaPos {
  return {
    maquinaId: String(f.maquina_id),
    nombre: String(f.nombre),
    cuentaId: String(f.cuenta_id),
    pendientes: num(f.pendientes),
    montoPendiente: num(f.monto_pendiente),
    esperado: numONull(f.esperado),
    atrasados: num(f.atrasados),
    montoAtrasado: num(f.monto_atrasado),
    diasHabilesMasViejo: num(f.dias_habiles_mas_viejo),
    diasAbono: num(f.dias_abono),
    sinTarifa: Boolean(f.sin_tarifa),
  };
}
/** Solo las máquinas con algo atrasado, con su frase: «Vendemás no depositó 2 días (S/ 1,200): el más viejo lleva 5 días hábiles, y deposita en 2». */
export function avisosDeMaquinas(alertas: readonly AlertaPos[]): { maquina: AlertaPos; titulo: string; detalle: string }[] {
  return alertas
    .filter((a) => a.atrasados > 0)
    .map((a) => ({
      maquina: a,
      titulo: `${a.nombre} no depositó ${a.atrasados === 1 ? "1 día" : `${a.atrasados} días`} (${soles2(a.montoAtrasado)})`,
      detalle: `El más viejo lleva ${a.diasHabilesMasViejo} días hábiles esperando${a.sinTarifa ? " (sin tarifa cargada: se avisa a los 3)" : ` y ${a.nombre} deposita en ${a.diasAbono}`}. Si ya llegó al banco, regístralo; si no, reclámalo a ${a.nombre}.`,
    }));
}

// ---- Lo que devuelve la base → tipos de la pantalla ---------------------------------------------------------------------

type Fila = Record<string, unknown>;
const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
const numONull = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));
const texto = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export type CuentaDinero = {
  id: string;
  nombre: string;
  tipo: TipoCuenta;
  cuentaContable: string;
  ubicacionId: string | null;
  ubicacionNombre: string | null;
  numero: string | null;
  /** Nulo = no le toca verlo (un banco para quien solo deposita; el cajón abierto para quien no cierra la caja). */
  saldo: number | null;
  archivada: boolean;
  soloDestino: boolean;
  cajaId: string | null;
  cajaAbierta: boolean;
  saldoDesde: string | null;
  ultimaConciliacion: string | null;
  ultimoAbono: string | null;
  orden: number;
};
export function leerCuenta(c: Fila): CuentaDinero {
  return {
    id: String(c.id),
    nombre: String(c.nombre),
    tipo: String(c.tipo) as TipoCuenta,
    cuentaContable: String(c.cuenta_contable),
    ubicacionId: texto(c.ubicacion_id),
    ubicacionNombre: texto(c.ubicacion_nombre),
    numero: texto(c.numero),
    saldo: numONull(c.saldo),
    archivada: Boolean(c.archivada),
    soloDestino: Boolean(c.solo_destino),
    cajaId: texto(c.caja_id),
    cajaAbierta: Boolean(c.caja_abierta),
    saldoDesde: texto(c.saldo_desde),
    ultimaConciliacion: texto(c.ultima_conciliacion),
    ultimoAbono: texto(c.ultimo_abono),
    orden: num(c.orden),
  };
}

export type MovimientoDinero = {
  id: string;
  tipo: TipoMovimiento;
  fecha: string;
  origenId: string | null;
  origenNombre: string | null;
  origenTipo: TipoCuenta | null;
  destinoId: string | null;
  destinoNombre: string | null;
  destinoTipo: TipoCuenta | null;
  monto: number;
  comision: number;
  referencia: string | null;
  ubicacionId: string | null;
  estado: "vigente" | "anulado";
  motivoAnulacion: string | null;
  registradoPor: string | null;
  anuladoPor: string | null;
  cajaMovimientoId: string | null;
  /** Un depósito que «Cuadrar depósitos» registró y nadie comparó todavía con el banco (tarea 14). */
  estimado?: boolean;
  puedeAnular: boolean;
};
export function leerMovimiento(m: Fila): MovimientoDinero {
  return {
    id: String(m.id),
    tipo: String(m.tipo) as TipoMovimiento,
    fecha: String(m.fecha),
    origenId: texto(m.cuenta_origen_id),
    origenNombre: texto(m.origen_nombre),
    origenTipo: texto(m.origen_tipo) as TipoCuenta | null,
    destinoId: texto(m.cuenta_destino_id),
    destinoNombre: texto(m.destino_nombre),
    destinoTipo: texto(m.destino_tipo) as TipoCuenta | null,
    monto: num(m.monto),
    comision: num(m.comision),
    referencia: texto(m.referencia),
    ubicacionId: texto(m.ubicacion_id),
    estado: m.estado === "anulado" ? "anulado" : "vigente",
    motivoAnulacion: texto(m.motivo_anulacion),
    registradoPor: texto(m.registrado_por_nombre) || null,
    anuladoPor: texto(m.anulado_por_nombre) || null,
    cajaMovimientoId: texto(m.caja_movimiento_id),
    puedeAnular: Boolean(m.puede_anular),
  };
}

/**
 * Si la fecha es anterior al inicio de alguna cuenta del movimiento, cuál no se moverá y desde cuándo cuenta (fn_dinero_libro y `fn_cuentas_dinero_saldos` solo suman desde
 * `saldo_desde`). Mira cada cuenta por separado: en una entrega a fondo con fecha vieja, el fondo sube y el banco no baja. Es solo un aviso: no impide guardar, porque puede ser
 * lo correcto si el saldo de partida ya lo traía.
 */
export function avisoFechaAntesDelInicio(
  fecha: string,
  cuentas: readonly (Pick<CuentaDinero, "id" | "nombre" | "saldoDesde"> | null | undefined)[],
  /** ADR-0742: una diferencia por explicar con esa fecha no se guarda, y el aviso lo dice así. */
  noSeGuarda = false,
): string | null {
  if (!fecha) return null;
  const vistas = new Set<string>();
  const frases: string[] = [];
  for (const c of cuentas) {
    if (!c || vistas.has(c.id)) continue;
    vistas.add(c.id);
    const desde = c.saldoDesde?.slice(0, 10);
    if (desde && fecha < desde) frases.push(`${c.nombre} empieza el ${fechaCorta(desde)}: ${noSeGuarda ? "anótala desde ese día" : "este movimiento no cambiará su saldo"}.`);
  }
  return frases.length ? frases.join(" ") : null;
}

export type FilaMedio = { ubicacionId: string; ubicacionNombre: string; medio: MedioCobro; cuentaId: string | null; cuentaNombre: string | null; vigenteDesde: string | null };
export function leerMedio(m: Fila): FilaMedio {
  return {
    ubicacionId: String(m.ubicacion_id),
    ubicacionNombre: String(m.ubicacion_nombre),
    medio: String(m.medio) as MedioCobro,
    cuentaId: texto(m.cuenta_id),
    cuentaNombre: texto(m.cuenta_nombre),
    vigenteDesde: texto(m.vigente_desde),
  };
}

export type MovimientoDueno = { id: string; tipo: TipoMovimiento; fecha: string; monto: number; referencia: string | null; cuentaNombre: string | null };
export function leerMovimientoDueno(m: Fila): MovimientoDueno {
  return { id: String(m.id), tipo: String(m.tipo) as TipoMovimiento, fecha: String(m.fecha), monto: num(m.monto), referencia: texto(m.referencia), cuentaNombre: texto(m.cuenta_nombre) };
}

export type SinCuenta = { origen: string; n: number; monto: number };
export function leerSinCuenta(s: Fila): SinCuenta {
  return { origen: String(s.origen), n: num(s.n), monto: num(s.monto) };
}

export type EfectivoFila = {
  ubicacionId: string;
  ubicacionNombre: string;
  cajaId: string | null;
  abierta: boolean;
  abiertaEn: string | null;
  abiertaPor: string | null;
  apertura: number;
  ventasEfectivo: number;
  ingresos: number;
  egresos: number;
  depositos: number;
  reembolsos: number;
  cambios: number;
  /** Lo que debería haber (el esperado del cierre). Nulo para quien no puede cerrar la caja. */
  esperado: number | null;
  cerradaEn: string | null;
  fondo: number | null;
};
export function leerEfectivo(f: Fila): EfectivoFila {
  return {
    ubicacionId: String(f.ubicacion_id),
    ubicacionNombre: String(f.ubicacion_nombre),
    cajaId: texto(f.caja_id),
    abierta: Boolean(f.abierta),
    abiertaEn: texto(f.abierta_en),
    abiertaPor: texto(f.abierta_por) || null,
    apertura: num(f.apertura),
    ventasEfectivo: num(f.ventas_efectivo),
    ingresos: num(f.ingresos),
    egresos: num(f.egresos),
    depositos: num(f.depositos),
    reembolsos: num(f.reembolsos),
    cambios: num(f.cambios),
    esperado: numONull(f.esperado),
    cerradaEn: texto(f.cerrada_en),
    fondo: numONull(f.fondo),
  };
}

export type CierreConDiferencia = { cajaId: string; ubicacionNombre: string; cerradaEn: string; diferencia: number; cerradaPor: string | null };
export function leerCierre(c: Fila): CierreConDiferencia {
  return { cajaId: String(c.caja_id), ubicacionNombre: String(c.ubicacion_nombre), cerradaEn: String(c.cerrada_en), diferencia: num(c.diferencia), cerradaPor: texto(c.cerrada_por) || null };
}

/** Una salida de caja que un depósito o un retiro puede tomar. `creadoEn` es un instante (timestamptz, en UTC): su día se
 *  lee con `textoSalida`, nunca cortándole los 10 primeros caracteres. */
export type EgresoParaMovimiento = { id: string; cajaId: string; monto: number; motivo: string; nota: string | null; creadoEn: string; marca: string | null };
export function leerEgresoParaMovimiento(e: Fila): EgresoParaMovimiento {
  return { id: String(e.id), cajaId: String(e.caja_id), monto: num(e.monto), motivo: String(e.motivo), nota: texto(e.nota), creadoEn: String(e.creado_en), marca: texto(e.marca) };
}

/** Cómo se lee una salida en «¿Cuál salida?» (Registrar movimiento): «13 oct · S/ 300.00 · Depósito bancario — Voucher 7788».
 *  El día es el de Lima: la base manda el instante en UTC («2026-10-14T01:00:00+00:00»), y cortarle los 10 primeros
 *  caracteres daba el día de UTC: lo registrado de 7 pm a medianoche de Lima salía con fecha de mañana. Sin instante, o con
 *  uno que no se puede leer, empieza por el monto: no se inventa cuándo. */
/** Lo que se leyó de `fn_egresos_para_movimiento`, con el cajón del que se leyó. */
export type LecturaSalidas = { ubicacionId: string; egresos: EgresoParaMovimiento[]; falla: boolean };

/**
 * Las salidas del cajón que se está mirando. «Todavía no llegó», «no se pudo leer» y «no hay ninguna» son tres respuestas distintas: decir «no hay» sin saberlo lleva a registrar
 * la salida otra vez. Lo leído de otro cajón no vale mientras llega lo del nuevo.
 */
export function salidasDelCajon(leido: LecturaSalidas | null, ubicacionId: string | null): { estado: "leyendo" | "falla" | "lista"; egresos: EgresoParaMovimiento[] } {
  if (!ubicacionId || !leido || leido.ubicacionId !== ubicacionId) return { estado: "leyendo", egresos: [] };
  return leido.falla ? { estado: "falla", egresos: [] } : { estado: "lista", egresos: leido.egresos };
}

export function textoSalida(e: EgresoParaMovimiento): string {
  const dia = diaLima(e.creadoEn);
  const cuerpo = `${soles2(e.monto)} · ${e.motivo}${e.nota ? ` — ${e.nota}` : ""}${e.marca ? " (marcado «no es gasto»)" : ""}`;
  return dia ? `${fechaCorta(dia)} · ${cuerpo}` : cuerpo;
}

export type ConciliacionCuenta = {
  id: string;
  nombre: string;
  tipo: TipoCuenta;
  saldoHoy: number;
  ultimaFecha: string | null;
  ultimoSaldoBanco: number | null;
  ultimaDiferencia: number | null;
  pendientes: number;
};
export function leerConciliacionCuenta(c: Fila): ConciliacionCuenta {
  return {
    id: String(c.id),
    nombre: String(c.nombre),
    tipo: String(c.tipo) as TipoCuenta,
    saldoHoy: num(c.saldo_hoy),
    ultimaFecha: texto(c.ultima_fecha),
    ultimoSaldoBanco: numONull(c.ultimo_saldo_banco),
    ultimaDiferencia: numONull(c.ultima_diferencia),
    pendientes: num(c.pendientes),
  };
}

export type LineaConciliacion = { clave: string; fecha: string; detalle: string; monto: number; revisado: boolean; montoRevisado: number | null; revisadoPor: string | null };
export type HistorialConciliacion = { id: string; fecha: string; saldoBanco: number; saldoSistema: number; diferencia: number; nota: string | null };
export type Conciliacion = {
  cuenta: { id: string; nombre: string; tipo: TipoCuenta; saldoDesde: string | null };
  desde: string;
  hasta: string;
  saldoSistema: number;
  /** `despues` (ADR-0652): lo que se registró con fecha de ese día DESPUÉS de anotar el saldo; nulo si se anotó un día que ya había pasado. */
  conciliacion: { id: string; saldoBanco: number; saldoSistema: number; diferencia: number; nota: string | null; registradoPor: string | null; despues: number | null } | null;
  /** ADR-0742: lo que esta cuenta tiene sin explicar hasta `hasta`. */
  porExplicar: { falta: number; sobra: number };
  lineas: LineaConciliacion[];
  historial: HistorialConciliacion[];
};
export function leerConciliacion(data: unknown): Conciliacion | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Fila;
  const c = (d.cuenta ?? {}) as Fila;
  const k = d.conciliacion as Fila | null | undefined;
  const pe = (d.por_explicar ?? {}) as Fila;
  return {
    cuenta: { id: String(c.id), nombre: String(c.nombre), tipo: String(c.tipo) as TipoCuenta, saldoDesde: texto(c.saldo_desde) },
    desde: String(d.desde),
    hasta: String(d.hasta),
    saldoSistema: num(d.saldo_sistema),
    conciliacion: k
      ? { id: String(k.id), saldoBanco: num(k.saldo_banco), saldoSistema: num(k.saldo_sistema), diferencia: num(k.diferencia), nota: texto(k.nota), registradoPor: texto(k.registrado_por) || null, despues: numONull(k.despues) }
      : null,
    porExplicar: { falta: num(pe.falta), sobra: num(pe.sobra) },
    lineas: ((d.lineas ?? []) as Fila[]).map((l) => ({
      clave: String(l.clave),
      fecha: String(l.fecha),
      detalle: String(l.detalle),
      monto: num(l.monto),
      revisado: Boolean(l.revisado),
      montoRevisado: numONull(l.monto_revisado),
      revisadoPor: texto(l.revisado_por) || null,
    })),
    historial: ((d.historial ?? []) as Fila[]).map((h) => ({
      id: String(h.id),
      fecha: String(h.fecha),
      saldoBanco: num(h.saldo_banco),
      saldoSistema: num(h.saldo_sistema),
      diferencia: num(h.diferencia),
      nota: texto(h.nota),
    })),
  };
}

// ---- Cuentas: qué se ve y cómo se explica ----------------------------------------------------------------------------

const corto = (nombre: string) => nombre.replace(/^Tienda\s+/i, "");

/** «BCP · Cta. corriente» → «BCP» en las tablas angostas (como el spike): el tipo de cuenta ya lo dice la columna. */
export function nombreCorto(nombre: string): string {
  return nombre.replace(/\s+·\s+(cta\.?|cuenta)\s.*$/i, "");
}

/** Qué cuentas se dibujan como tarjeta. Las de CAYLA entera (bancos, POS, tarjeta, lo que tiene el líder) se ven igual en
 *  cualquier «Ver»; el cajón y la caja fuerte, solo los de la sede que se mira. Las archivadas y las «solo destino» no. */
export function cuentasVisibles(cuentas: readonly CuentaDinero[], ubicacionId: string | null): CuentaDinero[] {
  return cuentas.filter((c) => !c.archivada && !c.soloDestino && (c.ubicacionId === null || ubicacionId === null || c.ubicacionId === ubicacionId));
}

/** Las sedes que solo guardan la cuenta de sus TRANSFERENCIAS: el Taller no cobra a clientes, pero paga a sus proveedores
 *  por transferencia y «Sale de» propone la cuenta que se eligió aquí. Se reconocen por lo que la base les devuelve
 *  (`fn_medios_de_cobro` lista al Taller solo con ese medio), sin que la web conozca el tipo de ubicación: si la base aún
 *  no lo lista (migración sin pegar), la función devuelve un conjunto vacío y todo se ve como siempre. */
export function idsSoloTransferencia(medios: readonly Pick<FilaMedio, "ubicacionId" | "medio">[]): Set<string> {
  const conOtroMedio = new Set(medios.filter((m) => m.medio !== "transferencia").map((m) => m.ubicacionId));
  return new Set(medios.filter((m) => !conOtroMedio.has(m.ubicacionId)).map((m) => m.ubicacionId));
}

/** «Yape de TRU y AQP · transferencias»: qué cobros entran hoy a una cuenta, dicho en palabras (sale de `medios_de_cobro`). */
export function textoRecibe(cuenta: Pick<CuentaDinero, "id">, medios: readonly FilaMedio[]): string | null {
  const soloTransferencia = idsSoloTransferencia(medios);
  // «Las N tiendas» cuenta las sedes que cobran con todos los medios: el Taller (solo transferencia) no es una tienda.
  const tiendas = [...new Set(medios.map((m) => m.ubicacionId).filter((id) => !soloTransferencia.has(id)))];
  // Como en el spike: lo que llega de todas las tiendas va primero («Plin de las 3 tiendas · Yape de LIM») y las
  // transferencias al final («Yape de TRU y AQP · transferencias»).
  const partes: { texto: string; orden: number }[] = [];
  for (const medio of MEDIOS_COBRO) {
    const aqui = medios.filter((m) => m.medio === medio && m.cuentaId === cuenta.id);
    if (!aqui.length) continue;
    const de = listaY(aqui.map((m) => corto(m.ubicacionNombre)));
    const nombre = medio === "tarjeta" ? "tarjeta" : TEXTO_MEDIO_COBRO[medio];
    if (medio === "transferencia") {
      // Lo que ENTRA por transferencia es de las tiendas; el Taller no cobra: de esa cuenta SALEN sus pagos a proveedores, y se dice así.
      const deTiendas = aqui.filter((m) => !soloTransferencia.has(m.ubicacionId));
      const deTaller = aqui.filter((m) => soloTransferencia.has(m.ubicacionId));
      if (deTiendas.length) {
        const todas = deTiendas.length === tiendas.length && tiendas.length > 1;
        const lista = listaY(deTiendas.map((m) => corto(m.ubicacionNombre)));
        partes.push({ texto: todas || tiendas.length === 1 ? "transferencias" : `transferencias de ${lista}`, orden: 2 });
      }
      if (deTaller.length) partes.push({ texto: `pagos de ${listaY(deTaller.map((m) => corto(m.ubicacionNombre)))}`, orden: 3 });
    } else {
      const todas = aqui.length === tiendas.length && tiendas.length > 1;
      partes.push({ texto: todas ? `${nombre} de las ${tiendas.length} tiendas` : `${nombre} de ${de}`, orden: todas ? 0 : 1 });
    }
  }
  if (!partes.length) return null;
  const t = [...partes].sort((a, b) => a.orden - b.orden).map((p) => p.texto).join(" · ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function listaY(xs: string[]): string {
  if (xs.length <= 1) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`;
}

/** «Tarjeta y QR en TRU, AQP y LIM», «Tarjeta en TRU y AQP»; si cobra distinto en cada tienda, una parte por tienda
 *  («TRU: tarjeta y QR · LIM: QR»). Sin tiendas: «En ninguna tienda todavía». */
export function textoDondeCobra(maquina: Pick<MaquinaPos, "sedes">): string {
  if (!maquina.sedes.length) return "En ninguna tienda todavía";
  const nombreMedio = (m: MedioCobro) => (m === "tarjeta" ? "tarjeta" : TEXTO_MEDIO_COBRO[m]);
  const porTienda = new Map<string, { tienda: string; medios: MedioCobro[] }>();
  for (const s of maquina.sedes) {
    const t = porTienda.get(s.ubicacionId) ?? { tienda: corto(s.ubicacionNombre), medios: [] };
    if (!t.medios.includes(s.medio)) t.medios.push(s.medio);
    porTienda.set(s.ubicacionId, t);
  }
  const tiendas = [...porTienda.values()];
  const mediosDe = (t: { medios: MedioCobro[] }) => listaY(MEDIOS_COBRO.filter((m) => t.medios.includes(m)).map(nombreMedio));
  const mismos = tiendas.every((t) => mediosDe(t) === mediosDe(tiendas[0]!));
  const texto = mismos
    ? `${mediosDe(tiendas[0]!)} en ${listaY(tiendas.map((t) => t.tienda))}`
    : tiendas.map((t) => `${t.tienda}: ${mediosDe(t)}`).join(" · ");
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** La línea de abajo de cada tarjeta: de dónde le llega la plata, o qué es. */
export function explicacionCuenta(c: CuentaDinero, medios: readonly FilaMedio[], esTaller: boolean): string {
  const recibe = textoRecibe(c, medios);
  switch (c.tipo) {
    case "banco":
      return recibe ?? "Sin cobros asignados todavía";
    case "por_abonar":
      return recibe ? `${recibe}, hasta que la máquina los deposita` : "Cobros con tarjeta y QR hasta que la máquina los deposita";
    case "cajon":
      if (esTaller) return "Para gastos chicos del Taller";
      return c.cajaAbierta ? "Caja abierta hoy" : "Caja cerrada: lo que quedó para el próximo turno";
    case "caja_fuerte":
      return "Lo que los cierres guardan en la tienda";
    case "por_rendir":
      return "Lo que un cierre entrega al líder, hasta que lo deposita";
    case "tarjeta_credito":
      return "Lo que debes a la tarjeta";
    case "fondo":
      // ADR-0621: el saldo ya viene sin lo gastado, aunque Compras todavía no complete el papel.
      return (c.saldo ?? 0) < 0 ? "Gastó más de lo que tenía: CAYLA le debe la diferencia" : "Lo que la compradora todavía tiene para comprar";
  }
}

export type Insignia = { texto: string; tono: "verde" | "ambar" | "pizarra" };

/** La insignia de la tarjeta: «conciliada 19 sep» (ámbar si pasó más de una semana), «5 días sin abonar». */
export function insigniaCuenta(c: Pick<CuentaDinero, "tipo" | "ultimaConciliacion" | "ultimoAbono" | "saldo">, hoy: string): Insignia | null {
  if (c.tipo === "banco") {
    if (!c.ultimaConciliacion) return { texto: "sin conciliar", tono: "ambar" };
    return { texto: `conciliada ${fechaCorta(c.ultimaConciliacion)}`, tono: diasEntreFechas(c.ultimaConciliacion, hoy) > 7 ? "ambar" : "verde" };
  }
  if (c.tipo === "por_abonar") {
    if (!c.ultimoAbono) return (c.saldo ?? 0) > 0 ? { texto: "sin abonos todavía", tono: "pizarra" } : null;
    const d = diasEntreFechas(c.ultimoAbono, hoy);
    return { texto: d === 0 ? "abonada hoy" : `${d} ${d === 1 ? "día" : "días"} sin abonar`, tono: "pizarra" };
  }
  return null;
}

/** «Cierre de caja» y compañía: el origen de lo que no dice su cuenta, en palabras. */
export const TEXTO_SIN_CUENTA: Record<string, string> = {
  cobros: "cobros de tiendas sin cuenta asignada",
  pago: "pagos a proveedores que no dicen de qué cuenta salieron",
  gasto: "gastos de la empresa o de una tienda sin banco",
  activo: "activos pagados sin cajón",
  traslado: "cierres que mandaron al banco sin decir cuál",
  reembolso: "reembolsos de proveedores sin decir a qué cuenta entraron",
};

// ---- La plata del dueño ---------------------------------------------------------------------------------------------

/** Cuánto le debe CAYLA al dueño y cuánto se devolvió de cada préstamo (lo devuelto paga primero el más antiguo). */
export function deudaConDueno(movs: readonly MovimientoDueno[]): { deuda: number; prestamos: { id: string; fecha: string; monto: number; referencia: string | null; devuelto: number }[] } {
  const prestamos = movs.filter((m) => m.tipo === "prestamo").map((m) => ({ id: m.id, fecha: m.fecha, monto: m.monto, referencia: m.referencia, devuelto: 0 }));
  let devuelto = movs.filter((m) => m.tipo === "devolucion_prestamo").reduce((a, m) => a + m.monto, 0);
  for (const p of prestamos) {
    const d = Math.min(devuelto, p.monto);
    p.devuelto = Math.round(d * 100) / 100;
    devuelto -= d;
  }
  const deuda = Math.round(prestamos.reduce((a, p) => a + p.monto - p.devuelto, 0) * 100) / 100;
  return { deuda, prestamos };
}

// ---- El modal «Registrar movimiento» ----------------------------------------------------------------------------------

/** «Qué pasó» en palabras del negocio. Poner y sacar plata del dueño se abren en dos (aporte o préstamo; devolución o retiro). */
export type QuePaso = "deposito" | "lider_se_lleva" | "abono_tarjeta" | "pago_tarjeta" | "entre_cuentas" | "pago_planilla" | "pago_sunat" | "pago_claure" | "dueno_pone" | "dueno_saca" | TipoPorExplicar;
export const OPCIONES_QUE_PASO: readonly { valor: QuePaso; texto: string; soloLider: boolean; origen: readonly TipoCuenta[] | null; destino: readonly TipoCuenta[] | null }[] = [
  { valor: "deposito", texto: "Depósito al banco", soloLider: false, origen: ["cajon", "caja_fuerte", "por_rendir"], destino: ["banco"] },
  // ADR-0710: el líder se lleva efectivo de la caja fuerte sin depositarlo todavía. En la base es un «entre cuentas» de la caja fuerte a lo que tiene el líder.
  { valor: "lider_se_lleva", texto: "El líder se lleva efectivo", soloLider: true, origen: ["caja_fuerte"], destino: ["por_rendir"] },
  { valor: "abono_tarjeta", texto: "Depósito de la máquina (tarjeta y QR)", soloLider: true, origen: ["por_abonar"], destino: ["banco"] },
  { valor: "pago_tarjeta", texto: "Pagar la tarjeta de crédito", soloLider: true, origen: ["banco"], destino: ["tarjeta_credito"] },
  { valor: "entre_cuentas", texto: "Entre cuentas", soloLider: true, origen: ["banco"], destino: ["banco"] },
  { valor: "pago_planilla", texto: "Pagar la planilla", soloLider: true, origen: ["banco"], destino: null },
  { valor: "pago_sunat", texto: "Pagar a SUNAT", soloLider: true, origen: ["banco"], destino: null },
  { valor: "pago_claure", texto: "Pagar a CLAURE", soloLider: true, origen: ["banco"], destino: null },
  { valor: "dueno_pone", texto: "Poner plata del dueño", soloLider: true, origen: null, destino: ["banco", "caja_fuerte", "por_rendir"] },
  { valor: "dueno_saca", texto: "Sacar plata del dueño", soloLider: true, origen: ["banco", "cajon", "caja_fuerte", "por_rendir"], destino: null },
  // ADR-0742: lo último de la lista, para que nadie lo elija antes de buscar qué fue. El cajón no entra: su diferencia se anota al cerrar la caja.
  { valor: "faltante_por_explicar", texto: "Falta plata y no sé por qué", soloLider: true, origen: ["banco", "caja_fuerte", "por_rendir"], destino: null },
  { valor: "sobrante_por_explicar", texto: "Sobra plata y no sé por qué", soloLider: true, origen: null, destino: ["banco", "caja_fuerte", "por_rendir"] },
];
export function opcionQuePaso(v: QuePaso) {
  return OPCIONES_QUE_PASO.find((o) => o.valor === v)!;
}

export type BorradorMovimiento = {
  que: QuePaso;
  /** Poner: aporte | prestamo. Sacar: devolucion_prestamo | retiro. */
  clase: "aporte" | "prestamo" | "devolucion_prestamo" | "retiro";
  origen: string;
  destino: string;
  monto: string;
  referencia: string;
  comision: string;
  fecha: string;
  /** Si sale de un cajón: de la caja abierta ahora, o un egreso que la tienda ya registró. */
  fuente: "caja" | "egreso";
  egresoId: string;
  /** ADR-0713: en un retiro o una devolución, la persona (id) que se lleva la plata; "" mientras no se elige. */
  seLaLleva: string;
};

// ---- Quién se lleva la plata del dueño (ADR-0713) -------------------------------------------------------------------------

/** Lo que sale de CAYLA hacia una persona: la base no lo guarda sin decir quién se la llevó. */
export const TIPOS_CON_QUIEN: readonly TipoMovimiento[] = ["retiro", "devolucion_prestamo"];
export function pideQuienSeLaLleva(tipo: TipoMovimiento): boolean {
  return TIPOS_CON_QUIEN.includes(tipo);
}
/** Quién se lleva la plata viaja en un encabezado, como la aliada de un pago (`x-aliada`, ADR-0683): la firma de la función no cambia. */
export const ENCABEZADO_SE_LA_LLEVA = "x-se-la-lleva";
export function conQuienSeLaLleva<C extends { setHeader(nombre: string, valor: string): C }>(consulta: C, personaId: string | null | undefined): C {
  return personaId ? consulta.setHeader(ENCABEZADO_SE_LA_LLEVA, personaId) : consulta;
}
/**
 * Lo cobrado que la persona vio al registrar un depósito por días. La base suma al guardar: si ya es otra cosa, no guarda (hint
 * `cobrado_cambio`), en vez de subir la comisión sin que nadie la vea.
 */
export const ENCABEZADO_COBRADO_VISTO = "x-cobrado-visto";
export function conCobradoVisto<C extends { setHeader(nombre: string, valor: string): C }>(consulta: C, visto: number): C {
  return consulta.setHeader(ENCABEZADO_COBRADO_VISTO, visto.toFixed(2));
}

/**
 * La base no guardó porque esto ya no es lo que la persona vio o mandó. `mensaje` nulo: vale el de la base. `releer`: hay que volver a
 * leer los cobros de la máquina. Sin nada de esto (`null`), es un error como cualquier otro.
 */
export function trasNoGuardar(hint: string | null | undefined): { mensaje: string | null; releer: boolean } | null {
  if (hint === "cobrado_cambio") return { mensaje: null, releer: true };
  if (hint === "deposito_deshecho") return { mensaje: null, releer: false };
  // «Cambiar por lo real»: el estimado ya se cambió por otra cosa (otra hoja u otra persona). La base dice por cuánto.
  if (hint === "ya_reemplazado") return { mensaje: null, releer: false };
  // La hoja manda el mismo envío hasta que se cierra: si la base lo conoce con otro contenido, el primero sí se guardó.
  if (hint === "token_reusado") {
    return { mensaje: "Tu envío anterior sí se guardó y esto es distinto. Cierra la hoja y revísalo en los movimientos antes de registrar otro.", releer: false };
  }
  return null;
}

/** Quienes pueden llevarse la plata, con los líderes primero y por nombre (lo que devuelve `fn_colaboradores`). */
export function opcionesSeLaLleva(filas: readonly { persona_id?: unknown; nombre?: unknown; rol?: unknown }[]): { valor: string; texto: string }[] {
  const vistas = new Set<string>();
  return filas
    .map((f) => ({ valor: String(f.persona_id ?? ""), texto: String(f.nombre ?? "").trim(), lider: f.rol === "lider" }))
    .filter((f) => f.valor && f.texto && !vistas.has(f.valor) && vistas.add(f.valor))
    .sort((a, b) => Number(b.lider) - Number(a.lider) || a.texto.localeCompare(b.texto, "es"))
    .map(({ valor, texto }) => ({ valor, texto }));
}

export type PayloadMovimiento = {
  p_tipo: TipoMovimiento;
  p_monto: number;
  p_cuenta_origen_id: string | null;
  p_cuenta_destino_id: string | null;
  p_fecha: string | null;
  p_referencia: string | null;
  p_comision: number;
  p_caja_id: string | null;
  p_caja_movimiento_id: string | null;
};

export function tipoDeMovimiento(b: Pick<BorradorMovimiento, "que" | "clase">): TipoMovimiento {
  if (b.que === "dueno_pone") return b.clase === "prestamo" ? "prestamo" : "aporte";
  if (b.que === "dueno_saca") return b.clase === "devolucion_prestamo" ? "devolucion_prestamo" : "retiro";
  if (b.que === "lider_se_lleva") return "entre_cuentas";
  return b.que;
}

/**
 * Cómo se llama y qué ejemplo trae la nota de un movimiento, según lo que la persona eligió en «Qué pasó» (ADR-0290). Lo que el líder se lleva no
 * tiene voucher. Al sacar plata del dueño manda `clase` (ADR-0713): en un retiro la nota es «Para qué» y la base la exige.
 */
export function notaDelMovimiento(que: QuePaso, esDepositoMaquina: boolean, clase?: BorradorMovimiento["clase"]): { etiqueta: string; ejemplo: string | null } {
  if (esDepositoMaquina) return { etiqueta: "Número de operación o nota", ejemplo: null };
  if (que === "faltante_por_explicar") return { etiqueta: "Qué viste", ejemplo: "Falta y no encuentro a dónde fue" };
  if (que === "sobrante_por_explicar") return { etiqueta: "Qué viste", ejemplo: "Sobra y no encuentro de dónde vino" };
  if (que === "lider_se_lleva") return { etiqueta: "Nota", ejemplo: "Para depositar el lunes" };
  if (que === "dueno_saca" && clase === "retiro") return { etiqueta: "Para qué", ejemplo: "Gastos personales del mes" };
  if (que === "dueno_saca" && clase === "devolucion_prestamo") return { etiqueta: "Voucher o nota", ejemplo: "Devolución del préstamo" };
  return { etiqueta: "Voucher o nota", ejemplo: "Voucher 120441" };
}

/** El título de la hoja: lo que el líder se lleva se llama por su nombre mientras esté elegido; si no, el título con que abrió (que no puede decir «depósito» de algo que no lo es). */
export function tituloDeLaHoja(que: QuePaso, inicial: QuePaso, deArranque: string): string {
  if (que === "lider_se_lleva") return "Se lo llevó el líder";
  if (esPorExplicar(que)) return "Dejar por explicar";
  return inicial === "lider_se_lleva" || esPorExplicar(inicial) ? tituloDelMovimiento(null) : deArranque;
}

/** La línea bajo el título de la hoja: qué es este movimiento para los reportes. */
export function subtituloDeLaHoja(que: QuePaso, esLider: boolean): string {
  if (esPorExplicar(que)) return "No es venta, gasto ni aporte: queda pendiente hasta saber qué fue.";
  return `La plata cambia de lugar: no es venta ni gasto.${esLider ? "" : " Tu rol registra los depósitos de tu tienda al banco."}`;
}

/** Lo que dice el aviso al guardar un movimiento que no se explica con el nombre de su tipo; `null`: el aviso de siempre. */
export function avisoDeLoRegistrado(que: QuePaso): { titulo: string; detalle: string } | null {
  if (esPorExplicar(que)) return { titulo: "Quedó por explicar", detalle: "Cuando sepas qué fue, resuélvela y anota lo que pasó." };
  return que === "lider_se_lleva" ? { titulo: "Anotado: lo tiene el líder", detalle: "Cuando lo deposite, registra el depósito al banco." } : null;
}

/**
 * ADR-0710: lo que el líder se lleva no puede pasar el saldo de la caja fuerte, y en el combo «De» ese saldo se corta. Se dice entero bajo
 * el campo; `null` en cualquier otro «Qué pasó» o si no se sabe el saldo (no se inventa un número).
 */
export function ayudaDelOrigen(que: QuePaso, origen: Pick<CuentaDinero, "saldo"> | null): string | null {
  if (que !== "lider_se_lleva" || !origen || origen.saldo === null) return null;
  return origen.saldo > 0 ? `Hay ${soles2(origen.saldo)}` : "Está vacía";
}

/** El formato de un monto en el ejemplo de la caja (como lo escribe la persona, sin «S/»). */
const EJEMPLO_MONTO = "1,500.00";
const comoMonto = (n: number) => n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * El ejemplo del campo Monto, según lo elegido (ADR-0290). Lo que el líder se lleva sale de la caja fuerte de «De»: el ejemplo es una cifra
 * redonda que queda POR DEBAJO de su saldo (de 1,200 propone 1,000.00; de 350, 300.00; de 0.50, 0.40), nunca el saldo exacto (ese lo dice la
 * ayuda de «De», y un dato real invita a copiarlo) ni más de lo que hay. Se cuenta en céntimos enteros, hacia abajo: 0.1 + 0.2 o 0.995 no
 * suben el ejemplo. Única excepción: con S/ 0.01 no cabe nada por debajo, y ese céntimo es el único monto posible. En lo demás, el formato de siempre.
 */
export function ejemploMontoMovimiento(que: QuePaso, origen: Pick<CuentaDinero, "saldo"> | null): string {
  if (que !== "lider_se_lleva" || !origen || origen.saldo === null || !Number.isFinite(origen.saldo)) return EJEMPLO_MONTO;
  // `+ 1e-6`: 0.1 + 0.2 vale 0.30000000000000004 y 0.3 * 100 vale 29.999999999999996; sin el margen, el piso perdería un céntimo que sí está.
  const centimos = Math.floor(origen.saldo * 100 + 1e-6);
  if (centimos <= 0) return comoMonto(0);
  // Los pasos, de mayor a menor, en céntimos: 500 · 100 · 10 · 1 soles y 0.10 · 0.01. Gana el más grande que deja una cifra por debajo del saldo.
  for (const paso of [50000, 10000, 1000, 100, 10, 1]) {
    if (paso > centimos) continue;
    let redondo = Math.floor(centimos / paso) * paso;
    if (redondo >= centimos) redondo -= paso;
    if (redondo > 0) return comoMonto(redondo / 100);
  }
  return comoMonto(centimos / 100);
}

/** ¿El saldo de la caja fuerte alcanza para lo que el líder dice que se llevó? La base lo vuelve a preguntar; aquí se dice antes de guardar. */
export function alcanzaEnLaCajaFuerte(monto: number, saldo: number | null): boolean {
  return saldo === null || Math.round(monto * 100) <= Math.round(saldo * 100);
}

// ---- El depósito de la máquina (ADR-0429): se cruza contra los días pendientes y la comisión sale sola ------------------

/** Un día (tienda y medio) cobrado con una máquina que ningún depósito cubre todavía, como lo devuelve `fn_pos_pendientes`. */
export type LotePendiente = {
  clave: string;
  fecha: string;
  ubicacionId: string;
  ubicacionNombre: string;
  medio: MedioCobro;
  bruto: number;
  dias: number;
  /** Cuántos pagos fueron ese día (para el cargo fijo por pago). */
  nPagos: number;
  /** La comisión esperada con la tarifa que regía ese día; nula sin tarifa (nunca se inventa un número). */
  esperado: number | null;
  diasHabiles: number;
  /** Lleva más días hábiles que los que la máquina tarda en depositar (sin tarifa, 3). */
  atrasado: boolean;
  /** Lo que ya cubrieron depósitos de ese mismo día (ADR-0629): si es mayor que 0, `bruto` es lo cobrado DESPUÉS del depósito. */
  yaDepositado: number;
};
export function leerLotePendiente(f: Fila): LotePendiente {
  return {
    clave: String(f.clave),
    fecha: String(f.fecha),
    ubicacionId: String(f.ubicacion_id),
    ubicacionNombre: String(f.ubicacion_nombre ?? ""),
    medio: String(f.medio) as MedioCobro,
    bruto: num(f.bruto),
    dias: num(f.dias),
    nPagos: num(f.n_pagos),
    esperado: numONull(f.esperado),
    diasHabiles: num(f.dias_habiles),
    atrasado: f.atrasado === true,
    yaDepositado: num(f.ya_depositado),
  };
}

/** ADR-0629: si este día ya tuvo un depósito y lo que queda es lo cobrado después, en palabras; `null` si no. */
export function textoDespuesDelDeposito(l: Pick<LotePendiente, "yaDepositado">): string | null {
  return l.yaDepositado > 0 ? `Ese día ya se depositaron ${soles2(l.yaDepositado)}; esto se cobró después.` : null;
}

/**
 * Lo que la hoja marca de entrada: los días pendientes hasta la fecha del depósito (la máquina deposita lo de antes). Lo anterior al arranque de la
 * cuenta (`desde`) se puede marcar (ADR-0552), pero no viene marcado: su saldo de arranque ya lo contiene y casi nunca es de este depósito.
 * Lo cobrado con tarjeta EL MISMO DÍA del depósito tampoco viene marcado: el lote de tarjeta se cierra al final del día y llega después (Vendemás
 * deposita el día D lo cobrado hasta D-1, como lee `emparejarVendemas`). Marcarlo inflaba lo cobrado y la comisión salía absurda: el 10-nov-2026 el
 * depósito de S/ 774.30 de Vendemás chocaba con S/ 1,026.60 marcados (~24 %) y la hoja no dejaba guardar. El QR sí llega el mismo día (un abono por
 * pago), así que se marca. Lo que no viene marcado se puede marcar a mano.
 */
export function lotesPorDefecto(lotes: readonly LotePendiente[], fechaDeposito: string, desde: string | null = null): string[] {
  return lotes
    .filter((l) => (l.fecha < fechaDeposito || (l.fecha === fechaDeposito && l.medio === "qr")) && !(desde && l.fecha < desde))
    .map((l) => l.clave);
}

/** Cuántos puntos porcentuales de diferencia con la tarifa aguanta un depósito sin pedir confirmación (Felipe 2026-11-05). */
export const DESVIO_COMISION_PUNTOS = 1;
/** Sin tarifa no hay contra qué medir: solo se pregunta lo que casi seguro es un error, una comisión de casi nada. */
const COMISION_CASI_CERO_PCT = 0.5;
const pct1 = (n: number) => `${n.toFixed(1).replace(/\.0$/, "")} %`;

/**
 * Si la comisión de este depósito se aleja de lo normal, qué decirle a la persona (tarea 3 de «Las 36»). `null`: no hay nada que confirmar. Avisa y
 * pide confirmar, nunca prohíbe: el extracto del banco manda. Dos abonos del 31 de octubre llevaron S/ 0 y S/ 5 de comisión sobre S/ 17,277 sin que nada dijera.
 */
export function revisarComision(r: { bruto: number; comision: number | null; esperado: number | null }): string | null {
  if (r.comision === null || r.comision < 0 || r.bruto <= 0) return null;
  const real = (r.comision / r.bruto) * 100;
  if (r.esperado === null) return real < COMISION_CASI_CERO_PCT ? `La comisión sale ${pct1(real)} y esta máquina no tiene tarifa con que compararla.` : null;
  const esperada = (r.esperado / r.bruto) * 100;
  return Math.abs(real - esperada) > DESVIO_COMISION_PUNTOS ? `La comisión sale ${pct1(real)} y la tarifa espera ${pct1(esperada)}.` : null;
}

/** Lo que debería llegar según la tarifa, para proponerlo; `null` sin días marcados o sin tarifa. */
export function netoEsperado(r: { dias: number; bruto: number; esperado: number | null }): number | null {
  return r.dias > 0 && r.esperado !== null ? Math.round((r.bruto - r.esperado) * 100) / 100 : null;
}

/** «mié 15 oct · Trujillo · tarjeta»: cómo se lee un día pendiente en la lista. */
export function textoLote(l: LotePendiente): string {
  return `${fechaCorta(l.fecha)} · ${corto(l.ubicacionNombre)} · ${l.medio === "qr" ? "QR" : "tarjeta"}`;
}

/** La cuenta que la persona ve mientras marca: cuánto cobraron esos días, cuánto llegó y la comisión (la diferencia). */
export function resumenAbono(
  lotes: readonly LotePendiente[],
  marcados: readonly string[],
  neto: string,
): { dias: number; bruto: number; neto: number | null; comision: number | null; esperado: number | null } {
  const elegidos = lotes.filter((l) => marcados.includes(l.clave));
  const bruto = Math.round(elegidos.reduce((a, l) => a + l.bruto, 0) * 100) / 100;
  const m = neto.trim() === "" ? null : parsearMonto(neto);
  const n = m && m.ok ? m.valor : null;
  // La comisión esperada de los días marcados: solo si TODOS tienen tarifa (con uno sin tarifa, no se inventa una suma a medias).
  const esperado = elegidos.length > 0 && elegidos.every((l) => l.esperado !== null) ? Math.round(elegidos.reduce((a, l) => a + (l.esperado ?? 0), 0) * 100) / 100 : null;
  return { dias: elegidos.length, bruto, neto: n, comision: n === null ? null : Math.round((bruto - n) * 100) / 100, esperado };
}

export type PayloadAbonoPos = { p_cuenta_id: string; p_banco_id: string; p_fecha: string; p_neto: number; p_claves: string[]; p_referencia: string | null };

/** Lo que exige la base (`registrar_abono_pos`), dicho antes de mandar: la máquina y el banco, al menos un día marcado, lo que
 *  llegó, y que el depósito no sea mayor que lo cobrado ni anterior al último día que cubre. */
export function validarAbonoPos(
  b: Pick<BorradorMovimiento, "origen" | "destino" | "monto" | "referencia" | "fecha">,
  lotes: readonly LotePendiente[],
  marcados: readonly string[],
  ctx: { cuentas: readonly CuentaDinero[]; hoy: string; comisionConfirmada?: boolean },
): Resultado<PayloadAbonoPos> {
  const maquina = ctx.cuentas.find((c) => c.id === b.origen);
  const banco = ctx.cuentas.find((c) => c.id === b.destino);
  if (!maquina || maquina.tipo !== "por_abonar") return { ok: false, error: "Elige la máquina que depositó." };
  if (!banco || banco.tipo !== "banco") return { ok: false, error: "Elige a qué banco llegó." };
  const elegidos = lotes.filter((l) => marcados.includes(l.clave));
  if (elegidos.length === 0) return { ok: false, error: "Marca qué días cubre este depósito." };
  const m = montoDentroDelTope(parsearMonto(b.monto));
  if (!m.ok) return m;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return { ok: false, error: "Elige la fecha." };
  if (b.fecha > ctx.hoy) return { ok: false, error: "La fecha no puede ser futura." };
  const ultimo = elegidos.map((l) => l.fecha).sort().at(-1)!;
  if (b.fecha < ultimo) return { ok: false, error: `El depósito no puede ser anterior al último día que cubre (${fechaCorta(ultimo)}).` };
  const { bruto, comision, esperado } = resumenAbono(lotes, marcados, b.monto);
  const rara = revisarComision({ bruto, comision, esperado });
  if (rara && !ctx.comisionConfirmada) return { ok: false, error: `${rara} Revísala contra el extracto y confirma.` };
  if (comision !== null && comision < 0) {
    return { ok: false, error: `Llegó ${soles2(m.valor)} y esos días suman ${soles2(bruto)}: el depósito no puede ser mayor que lo cobrado. Marca los días que faltan (¿tarjeta y QR juntos?) o revisa el monto.` };
  }
  return {
    ok: true,
    valor: { p_cuenta_id: maquina.id, p_banco_id: banco.id, p_fecha: b.fecha, p_neto: m.valor, p_claves: elegidos.map((l) => l.clave), p_referencia: b.referencia.trim() || null },
  };
}

// ---- Cuadrar depósitos (tarea 14, ADR-0552) -----------------------------------------------------------------------------------

export type FilaCuadre = {
  cuentaId: string;
  maquina: string;
  banco: string | null;
  dias: number;
  bruto: number;
  comision: number;
  neto: number;
  claves: string[];
  desde: string;
  hasta: string;
  /** Lo que impide cuadrar esa máquina. */
  falta: "banco" | "tarifa" | null;
  /** Cuánto de `bruto` se cobró después de un depósito ya registrado de ese mismo día (ADR-0629). */
  residuo: number;
};
export const TEXTO_FALTA_CUADRE: Record<"banco" | "tarifa", string> = { banco: "Falta su banco", tarifa: "Falta su tarifa" };

export function leerFilaCuadre(f: Fila): FilaCuadre {
  return {
    cuentaId: String(f.cuenta_id),
    maquina: String(f.maquina),
    banco: f.banco ? String(f.banco) : null,
    dias: num(f.dias),
    bruto: num(f.bruto),
    comision: num(f.comision),
    neto: num(f.neto),
    claves: Array.isArray(f.claves) ? f.claves.map(String) : [],
    desde: String(f.desde),
    hasta: String(f.hasta),
    falta: f.falta === "banco" || f.falta === "tarifa" ? f.falta : null,
    residuo: num(f.residuo),
  };
}

/** ADR-0629: la línea que avisa que parte de lo propuesto se cobró después de un depósito ya registrado; `null` si no hay. */
export function textoResiduoCuadre(f: Pick<FilaCuadre, "residuo">): string | null {
  return f.residuo > 0 ? `Incluye ${soles2(f.residuo)} cobrados el mismo día después de un depósito que ya registraste.` : null;
}
/** Con su banco, su tarifa y algo que depositar. */
export const sePuedeCuadrar = (f: FilaCuadre) => f.falta === null && f.neto > 0;

// ---- Pagar a SUNAT (tarea 10): de qué mes es y cuánto de IGV y de renta -----------------------------------------------------

export type BorradorPagoSunat = { mes: string; igv: string; renta: string };

export type PayloadPagoSunat = {
  p_cuenta_id: string;
  p_fecha: string;
  p_lineas: { mes: string; concepto: "igv" | "renta"; monto: number }[];
  p_referencia: string;
};

/** Los doce meses que se pueden pagar, del anterior al de hoy hacia atrás: lo normal es pagar el mes que acaba de cerrar. */
export function mesesParaPagarSunat(hoy: string): { valor: string; texto: string }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const valor = sumarMeses(hoy.slice(0, 7), -(i + 1));
    return { valor, texto: textoMes(valor) };
  });
}

/** El total que sale del banco: lo que se lee de IGV y renta; lo que aún no se puede leer no suma. */
export function totalPagoSunat(s: Pick<BorradorPagoSunat, "igv" | "renta">): number {
  const de = (t: string) => {
    const m = t.trim() === "" ? null : parsearMonto(t);
    return m?.ok ? m.valor : 0;
  };
  return Math.round((de(s.igv) + de(s.renta)) * 100) / 100;
}

/** Revisa la hoja de Pagar a SUNAT antes de mandarla (la base vuelve a revisar todo). */
export function validarPagoSunat(
  b: Pick<BorradorMovimiento, "origen" | "referencia" | "fecha">,
  s: BorradorPagoSunat,
  ctx: { cuentas: readonly CuentaDinero[]; hoy: string },
): Resultado<PayloadPagoSunat> {
  const banco = ctx.cuentas.find((c) => c.id === b.origen);
  if (!banco || banco.tipo !== "banco") return { ok: false, error: "Elige de qué banco salió el pago." };
  if (!/^\d{4}-\d{2}$/.test(s.mes)) return { ok: false, error: "Elige de qué mes es el pago." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return { ok: false, error: "Elige la fecha." };
  if (b.fecha > ctx.hoy) return { ok: false, error: "La fecha no puede ser futura." };
  if (s.mes > b.fecha.slice(0, 7)) return { ok: false, error: `El ${fechaCorta(b.fecha)} todavía no empezaba ${textoMes(s.mes)}: revisa el mes o la fecha.` };
  const lineas: PayloadPagoSunat["p_lineas"] = [];
  for (const [concepto, valor] of [["igv", s.igv], ["renta", s.renta]] as const) {
    if (valor.trim() === "") continue;
    const m = montoDentroDelTope(parsearMonto(valor));
    if (!m.ok) return m;
    lineas.push({ mes: `${s.mes}-01`, concepto, monto: m.valor });
  }
  if (lineas.length === 0) return { ok: false, error: "Escribe cuánto pagaste de IGV o de renta." };
  const dicho = lineas.map((l) => (l.concepto === "igv" ? "IGV" : "Renta")).join(" y ");
  return { ok: true, valor: { p_cuenta_id: banco.id, p_fecha: b.fecha, p_lineas: lineas, p_referencia: b.referencia.trim() || `${dicho} de ${textoMes(s.mes)}` } };
}

// ---- Pagar la planilla (tarea 12): sueldos, o una parte que no pasa por «Registrar la salida» -----------------------------------

export type ConceptoPlanilla = "sueldos" | "aportes" | "gratificacion" | "cts" | "liquidacion";
export const OPCIONES_CONCEPTO_PLANILLA: readonly { valor: ConceptoPlanilla; texto: string }[] = [
  { valor: "sueldos", texto: "Sueldos (lo que recibe cada persona)" },
  { valor: "aportes", texto: "AFP, EsSalud y retenciones" },
  { valor: "gratificacion", texto: "Gratificación" },
  { valor: "cts", texto: "CTS" },
  { valor: "liquidacion", texto: "Liquidación" },
];

export type PayloadPagoPlanilla = {
  p_cuenta_id: string;
  p_fecha: string;
  p_monto: number;
  p_concepto: Exclude<ConceptoPlanilla, "sueldos">;
  p_mes: string;
  p_referencia: string;
};

/** Los meses que puede cubrir ese pago: el de hoy (una CTS de noviembre se paga en noviembre) y los once de antes. */
export function mesesDePlanilla(hoy: string): { valor: string; texto: string }[] {
  return Array.from({ length: 12 }, (_, i) => {
    const valor = sumarMeses(hoy.slice(0, 7), -i);
    return { valor, texto: textoMes(valor) };
  });
}

/** Revisa un pago de la planilla que no es de sueldos (los sueldos siguen por `validarMovimiento`). */
export function validarPagoPlanilla(
  b: Pick<BorradorMovimiento, "origen" | "referencia" | "fecha" | "monto">,
  c: { concepto: Exclude<ConceptoPlanilla, "sueldos">; mes: string },
  ctx: { cuentas: readonly CuentaDinero[]; hoy: string },
): Resultado<PayloadPagoPlanilla> {
  const banco = ctx.cuentas.find((x) => x.id === b.origen);
  if (!banco || banco.tipo !== "banco") return { ok: false, error: "Elige de qué banco salió el pago." };
  if (!/^\d{4}-\d{2}$/.test(c.mes)) return { ok: false, error: "Elige de qué mes es el pago." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return { ok: false, error: "Elige la fecha." };
  if (b.fecha > ctx.hoy) return { ok: false, error: "La fecha no puede ser futura." };
  if (c.mes > b.fecha.slice(0, 7)) return { ok: false, error: `El ${fechaCorta(b.fecha)} todavía no empezaba ${textoMes(c.mes)}: revisa el mes o la fecha.` };
  const m = montoDentroDelTope(parsearMonto(b.monto));
  if (!m.ok) return m;
  const dicho = OPCIONES_CONCEPTO_PLANILLA.find((o) => o.valor === c.concepto)!.texto;
  return { ok: true, valor: { p_cuenta_id: banco.id, p_fecha: b.fecha, p_monto: m.valor, p_concepto: c.concepto, p_mes: `${c.mes}-01`, p_referencia: b.referencia.trim() || `${dicho} de ${textoMes(c.mes)}` } };
}

/** Revisa el formulario antes de mandarlo (la base vuelve a revisar todo). `deuda` = lo que CAYLA le debe al dueño. */
export function validarMovimiento(
  b: BorradorMovimiento,
  ctx: { cuentas: readonly CuentaDinero[]; egresos: readonly EgresoParaMovimiento[]; deuda: number; hoy: string },
): Resultado<PayloadMovimiento> {
  const op = opcionQuePaso(b.que);
  const tipo = tipoDeMovimiento(b);
  const origen = op.origen ? ctx.cuentas.find((c) => c.id === b.origen) ?? null : null;
  const destino = op.destino ? ctx.cuentas.find((c) => c.id === b.destino) ?? null : null;
  if (op.origen && !origen) return { ok: false, error: "Elige de qué cuenta sale." };
  if (op.destino && !destino) return { ok: false, error: "Elige a qué cuenta llega." };
  if (origen && destino && origen.id === destino.id) return { ok: false, error: "La plata no cambia de lugar si sale y llega a la misma cuenta." };
  if (origen && !op.origen!.includes(origen.tipo)) return { ok: false, error: "Esa cuenta no sirve de origen para este movimiento." };
  if (destino && !op.destino!.includes(destino.tipo)) return { ok: false, error: "Esa cuenta no sirve de destino para este movimiento." };

  const esCajon = origen?.tipo === "cajon";
  let monto: number;
  let egresoId: string | null = null;
  let cajaId: string | null = null;
  if (esCajon && b.fuente === "egreso") {
    const e = ctx.egresos.find((x) => x.id === b.egresoId);
    if (!e) return { ok: false, error: "Elige el egreso que ya registró la tienda." };
    egresoId = e.id;
    monto = e.monto;
  } else {
    const m = montoDentroDelTope(parsearMonto(b.monto));
    if (!m.ok) return m;
    monto = m.valor;
    if (esCajon) {
      if (!origen!.cajaId) return { ok: false, error: "La caja de esa tienda está cerrada: elige un egreso ya registrado." };
      cajaId = origen!.cajaId;
    }
  }

  if (b.que === "lider_se_lleva" && origen && !alcanzaEnLaCajaFuerte(monto, origen.saldo)) {
    return { ok: false, error: `En «${origen.nombre}» hay ${soles2(origen.saldo ?? 0)}: no se puede llevar más.` };
  }

  let comision = 0;
  if (tipo === "abono_tarjeta" && b.comision.trim() !== "") {
    const c = parsearMonto(b.comision);
    if (!c.ok) return { ok: false, error: `Comisión: ${c.error.charAt(0).toLowerCase()}${c.error.slice(1)}` };
    comision = c.valor;
  }
  if (tipo === "devolucion_prestamo" && monto > ctx.deuda + 0.001) {
    return { ok: false, error: `CAYLA te debe ${soles2(ctx.deuda)}: una devolución no puede ser mayor.` };
  }
  let fecha: string | null = null;
  if (!esCajon) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.fecha)) return { ok: false, error: "Elige la fecha." };
    if (b.fecha > ctx.hoy) return { ok: false, error: "La fecha no puede ser futura." };
    fecha = b.fecha;
  }
  // ADR-0713: lo que sale hacia una persona dice quién se la llevó, y un retiro dice para qué (la base vuelve a exigirlo).
  if (pideQuienSeLaLleva(tipo) && !b.seLaLleva) return { ok: false, error: "Elige quién se lleva la plata." };
  if (tipo === "retiro" && !b.referencia.trim()) return { ok: false, error: "Di para qué es el retiro." };
  // ADR-0742: sin lo que se vio, nadie puede explicarla después; y lo anterior al saldo de partida ya está dentro de él.
  if (esPorExplicar(tipo) && !b.referencia.trim()) return { ok: false, error: "Escribe qué viste." };
  const antesDelSaldo = esPorExplicar(tipo) && fecha ? avisoFechaAntesDelInicio(fecha, [origen ?? destino], true) : null;
  if (antesDelSaldo) return { ok: false, error: antesDelSaldo };
  return {
    ok: true,
    valor: {
      p_tipo: tipo,
      p_monto: monto,
      p_cuenta_origen_id: origen?.id ?? null,
      p_cuenta_destino_id: destino?.id ?? null,
      p_fecha: fecha,
      p_referencia: b.referencia.trim() || null,
      p_comision: comision,
      p_caja_id: cajaId,
      p_caja_movimiento_id: egresoId,
    },
  };
}

function soles2(n: number): string {
  return `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Las cuentas que se ofrecen en «De» o «A» para una opción (activas; con saldo para quien las ve). */
export function cuentasPara(cuentas: readonly CuentaDinero[], tipos: readonly TipoCuenta[] | null, punta: "origen" | "destino"): CuentaDinero[] {
  if (!tipos) return [];
  return cuentas.filter((c) => !c.archivada && tipos.includes(c.tipo) && (punta === "destino" || !c.soloDestino));
}

// ---- Lo que sigue por explicar (ADR-0742) ------------------------------------------------------------------------------

/** De dónde a dónde fue la plata, como se lee en una lista. En una diferencia por explicar, la punta que nadie sabe dice «Por explicar». */
export function puntasDelMovimiento(m: Pick<MovimientoDinero, "tipo" | "origenNombre" | "destinoNombre">): { de: string; a: string } {
  return {
    de: m.origenNombre ?? (m.tipo === "sobrante_por_explicar" ? "Por explicar" : "El dueño"),
    a: m.destinoNombre ?? (m.tipo === "faltante_por_explicar" ? "Por explicar" : "Sale del negocio"),
  };
}

export type DiferenciaPorExplicar = { id: string; tipo: TipoPorExplicar; cuentaId: string; cuentaNombre: string; monto: number; fecha: string; motivo: string };

/** Las diferencias vigentes de una lista de movimientos, la más antigua primero (la que más urge explicar). */
export function porExplicarDe(movimientos: readonly MovimientoDinero[]): DiferenciaPorExplicar[] {
  const lista: DiferenciaPorExplicar[] = [];
  for (const m of movimientos) {
    if (m.estado !== "vigente" || !esPorExplicar(m.tipo)) continue;
    const falta = m.tipo === "faltante_por_explicar";
    const cuentaId = falta ? m.origenId : m.destinoId;
    if (!cuentaId) continue;
    lista.push({ id: m.id, tipo: m.tipo, cuentaId, cuentaNombre: (falta ? m.origenNombre : m.destinoNombre) ?? "Una cuenta", monto: m.monto, fecha: m.fecha, motivo: m.referencia ?? "" });
  }
  return lista.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** El ejemplo de «Resolver la diferencia»: lo que suele explicar que falte no es lo que explica que sobre. */
export function ejemploDeResolucion(tipo: TipoPorExplicar): string {
  return tipo === "faltante_por_explicar" ? "Ej. era una comisión del banco" : "Ej. era un depósito sin registrar";
}

/** «Falta S/ 40.00 en Interbank» / «Sobra S/ 20.00 en Caja fuerte». */
export function textoDiferencia(d: Pick<DiferenciaPorExplicar, "tipo" | "monto" | "cuentaNombre">): string {
  return `${d.tipo === "faltante_por_explicar" ? "Falta" : "Sobra"} ${soles2(d.monto)} en ${d.cuentaNombre}`;
}

// ---- Conciliación -----------------------------------------------------------------------------------------------------

/**
 * La diferencia con el banco que todavía no está anotada (ADR-0742): lo que el banco dijo menos el sistema, sin lo que ya se registró con
 * fecha de ese día después de anotar el saldo (`despues`). Devuelve qué dejar por explicar, o nulo si no queda nada o la cuenta no lo admite.
 */
export function diferenciaPorDejar(
  k: { diferencia: number; despues: number | null } | null,
  tipoCuenta: TipoCuenta,
): { que: TipoPorExplicar; monto: number } | null {
  if (!k || !(tipoCuenta === "banco" || tipoCuenta === "caja_fuerte" || tipoCuenta === "por_rendir")) return null;
  const centimos = Math.round((k.diferencia - (k.despues ?? 0)) * 100);
  if (centimos === 0) return null;
  return { que: centimos < 0 ? "faltante_por_explicar" : "sobrante_por_explicar", monto: Math.abs(centimos) / 100 };
}

export function resumenConciliacion(lineas: readonly LineaConciliacion[]): { total: number; revisadas: number; porRevisar: LineaConciliacion[] } {
  const porRevisar = lineas.filter((l) => !l.revisado);
  return { total: lineas.length, revisadas: lineas.length - porRevisar.length, porRevisar };
}

/** ¿Cuadra con el banco? Al céntimo. */
export function cuadra(diferencia: number | null): boolean {
  return diferencia !== null && Math.abs(diferencia) < 0.005;
}

/** La cuenta que conviene conciliar primero: la que lleva más tiempo sin conciliarse (o nunca). */
export function cuentaParaConciliar(cuentas: readonly ConciliacionCuenta[], pedida: string | undefined): ConciliacionCuenta | null {
  const elegida = cuentas.find((c) => c.id === pedida);
  if (elegida) return elegida;
  const bancos = cuentas.filter((c) => c.tipo === "banco");
  const lista = bancos.length ? bancos : [...cuentas];
  return [...lista].sort((a, b) => (a.ultimaFecha ?? "0000").localeCompare(b.ultimaFecha ?? "0000"))[0] ?? null;
}

/** «martes 22»: el día de un cierre, en hora de Lima (cinco horas detrás de UTC todo el año, como `diaYHoraLima`). */
export function diaYNumero(iso: string): string {
  const dias = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const lima = new Date(Date.parse(iso) - 5 * 3_600_000);
  return `${dias[lima.getUTCDay()]} ${lima.getUTCDate()}`;
}
