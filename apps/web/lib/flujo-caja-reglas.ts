// Reglas de Finanzas ▸ Reportes ▸ Flujo de caja y Escenarios (ADR-0195 F6; spike `vista-reportes.js`, `vistaFlujo` y
// `vistaEscenarios`). Lógica pura: la usan las pantallas y sus pruebas.
//
// La base decide los números (`fn_flujo_caja_real` y `fn_flujo_caja_proyeccion`, 20260925160000): lo que entró y salió de
// la plata de CAYLA, y lo que se espera cobrar y pagar en las próximas semanas, pieza por pieza. Aquí se leen, se rotulan y,
// para Escenarios, se rehace LA MISMA cuenta de la proyección con las palancas («¿y si vendo 10 % más?») sin guardar nada.
// Sin palancas, `proyectar` da exactamente las semanas de la base (lo prueba `flujo-caja-reglas.test.ts`).

import { fechaCorta, solesRedondo, textoMes } from "./gastos-reglas";
import { sumarDias } from "./fechas-lima";
import { centenaQueAlcanza, esLugar, puntoDeEquilibrio, type FilaER } from "./resultados-reglas";
import { ventaParaDecir } from "./igv-ventas-reglas";

type Fila = Record<string, unknown>;
const num = (v: unknown) => (v === null || v === undefined || v === "" ? 0 : Number(v));
const txt = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v));
const fecha = (v: unknown) => String(v ?? "").slice(0, 10);
const lista = (v: unknown): Fila[] => (Array.isArray(v) ? (v as Fila[]) : []);
/** `true`/`false` si la base lo dijo; `null` si no (una base más vieja que esta web). */
const booleano = (v: unknown): boolean | null => (v === true || v === false ? v : null);
/** Céntimos exactos: la suma de muchos montos con decimales no arrastra error de coma flotante. */
const r2 = (n: number) => Math.round(n * 100) / 100;

/** «S/ 5,472» o «−S/ 2,484» (spike: el signo va delante del símbolo). */
export function soles(n: number): string {
  const v = Math.round(n);
  return v < 0 ? `−${solesRedondo(-v)}` : solesRedondo(v);
}
/** «S/ 1,752.00» o «−S/ 25.34»: siempre con céntimos, para una cifra que se compara con otra pantalla o con un extracto (ADR-0609). */
export function solesCentimos(n: number): string {
  const v = r2(n);
  const cuerpo = Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${v < 0 ? "−" : ""}S/\u00a0${cuerpo}`;
}
/** «+S/ 38,200» / «−S/ 41,300»: una línea de la lista de lo que entró o salió. */
export function solesConSigno(n: number): string {
  return Math.round(n) < 0 ? soles(n) : `+${soles(n)}`;
}

// ---- Categorías ---------------------------------------------------------------------------------------------------------

export type Lado = "entra" | "sale" | "ajuste";


export const TEXTO_CATEGORIA: Record<string, string> = {
  efectivo: "Efectivo",
  yape: "Yape",
  plin: "Plin",
  tarjeta: "Tarjeta",
  transferencia: "Transferencia",
  qr: "QR",
  dueno_pone: "Plata del dueño (aporte o préstamo)",
  otros_ingresos: "Otros ingresos de caja",
  mercaderia: "Proveedores de mercadería",
  gastos: "Gastos",
  activos: "Muebles y equipos",
  dueno_saca: "Retiro del dueño",
  pago_tarjeta: "Pago de la tarjeta de crédito",
  planilla: "Pago de la planilla",
  impuestos: "Pago a SUNAT (IGV)",
  pago_claure: "Pago a CLAURE",
  comision_pos: "Comisión del POS",
  deposito_sin_cuenta: "Llevado al banco sin decir a cuál",
  por_clasificar: "Egresos de caja por clasificar",
  otras_salidas: "Otras salidas de caja",
  entre_cuentas: "Plata en camino entre cuentas",
  faltantes_caja: "Faltantes y sobrantes al cerrar la caja",
  aperturas_caja: "Diferencias al abrir la caja",
  // ADR-0742.
  faltante_por_explicar: "Plata que falta, por explicar",
  sobrante_por_explicar: "Plata que sobra, por explicar",
};
export const textoCategoria = (clave: string) => TEXTO_CATEGORIA[clave] ?? clave;

/** Lo que movió plata sin decir de qué cuenta (F3 todavía no lo sabe): se dice aparte. */
export const TEXTO_SIN_CUENTA: Record<string, string> = {
  cobros: "cobros de un medio que su tienda no dice a qué cuenta entra",
  pago: "pagos a proveedores (en efectivo o de la empresa)",
  gasto: "gastos sin tienda o de un medio sin cuenta",
  activo: "activos sin tienda o de un medio sin cuenta",
  produccion: "pagos de Producción",
  reembolso: "devoluciones de proveedores",
};

// ---- Lo que ya pasó -----------------------------------------------------------------------------------------------------

export type CategoriaFlujo = { clave: string; lado: Lado; monto: number };
export type SemanaReal = { desde: string; hasta: string; entro: number; salio: number; ajustes: number; saldo: number };
/** Una cuenta que arrancó con su saldo después del primer día del período, y lo que su libro registró antes (ADR-0609). */
export type ArranqueCuenta = {
  cuentaId: string;
  cuenta: string;
  /** El día desde el que la cuenta suma (`saldo_desde`). */
  desde: string;
  saldoInicial: number;
  /** Lo cobrado antes de arrancar: ya está dentro del saldo de arranque, por eso no suma en lo que entró. */
  cobros: number;
  /** Gastos y pagos antes de arrancar (positivo = salió plata). */
  salidas: number;
  /** Depósitos y abonos antes de arrancar, con su signo. */
  entreCuentas: number;
  /** Lo que las máquinas descontaron en ese tramo; ya está dentro de `entreCuentas`. */
  comision: number;
};
export type FlujoReal = {
  desde: string;
  hasta: string;
  hoy: string;
  saldoInicial: number;
  saldoFinal: number;
  entro: number;
  salio: number;
  ajustes: number;
  /** saldo final − (inicial + entró − salió + ajustes). La base lo exige en cero; si no, la pantalla lo dice. */
  descuadre: number;
  categorias: CategoriaFlujo[];
  semanas: SemanaReal[];
  sinCuenta: { origen: string; n: number; monto: number }[];
  /** ADR-0609. Vacío si todas las cuentas ya sumaban desde el primer día (o si la base aún no trae el dato). */
  arranques: ArranqueCuenta[];
  planillaVisible: boolean;
  planilla: { nombre: string; fechaFin: string; pagado: number }[];
  /** ADR-0621: de `saldoFinal`, lo que las compradoras todavía tienen para comprar. `null`: una base más vieja que esta web. */
  porVolverCompras?: number | null;
};

const lado = (v: unknown): Lado => (v === "entra" || v === "ajuste" ? v : "sale");

export function leerFlujoReal(data: unknown): FlujoReal {
  const d = (data ?? {}) as Fila;
  return {
    desde: fecha(d.desde),
    hasta: fecha(d.hasta),
    hoy: fecha(d.hoy),
    saldoInicial: num(d.saldo_inicial),
    saldoFinal: num(d.saldo_final),
    entro: num(d.entro),
    salio: num(d.salio),
    ajustes: num(d.ajustes),
    descuadre: num(d.descuadre),
    categorias: lista(d.categorias).map((c) => ({ clave: String(c.clave), lado: lado(c.lado), monto: num(c.monto) })),
    semanas: lista(d.semanas).map((s) => ({
      desde: fecha(s.desde),
      hasta: fecha(s.hasta),
      entro: num(s.entro),
      salio: num(s.salio),
      ajustes: num(s.ajustes),
      saldo: num(s.saldo),
    })),
    sinCuenta: lista(d.sin_cuenta).map((s) => ({ origen: String(s.origen), n: num(s.n), monto: num(s.monto) })),
    arranques: lista(d.arranques).map((a) => ({
      cuentaId: String(a.cuenta_id),
      cuenta: String(a.cuenta ?? ""),
      desde: fecha(a.desde),
      saldoInicial: num(a.saldo_inicial),
      cobros: num(a.cobros),
      salidas: num(a.salidas),
      entreCuentas: num(a.entre_cuentas),
      comision: num(a.comision),
    })),
    planillaVisible: d.planilla_visible === true,
    planilla: lista(d.planilla).map((p) => ({ nombre: String(p.nombre ?? ""), fechaFin: fecha(p.fecha_fin), pagado: num(p.pagado) })),
    porVolverCompras: d.por_volver_compras === null || d.por_volver_compras === undefined ? null : num(d.por_volver_compras),
  };
}

/** Un pedazo de texto; `{ b }` va en negrita. Así las frases se arman aquí y la pantalla solo las pinta. */
export type Parte = string | { b: string };

/** «S/ 29,596 en 22 pagos a proveedores · S/ 385 en cobros…»: lo que F3 todavía no sabe de qué cuenta es. */
export function textoSinCuenta(sin: FlujoReal["sinCuenta"]): string | null {
  const partes = sin
    .filter((s) => Math.round(s.monto) !== 0)
    .sort((a, b) => Math.abs(b.monto) - Math.abs(a.monto))
    .map((s) => `${soles(Math.abs(s.monto))} en ${s.n === 1 ? "1 movimiento" : `${s.n} movimientos`} de ${TEXTO_SIN_CUENTA[s.origen] ?? s.origen}`);
  return partes.length ? partes.join(" · ") : null;
}

// ---- Rótulos de semanas -------------------------------------------------------------------------------------------------

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const dia = (iso: string) => Number(iso.slice(8, 10));
const mes = (iso: string) => MESES_CORTOS[Number(iso.slice(5, 7)) - 1];

/** «28 sep – 4 oct», «5 – 11 oct», o un solo día. */
export function etiquetaSemana(desde: string, hasta: string): string {
  if (desde === hasta) return fechaCorta(desde);
  if (desde.slice(0, 7) === hasta.slice(0, 7)) return `${dia(desde)} – ${dia(hasta)} ${mes(hasta)}`;
  return `${fechaCorta(desde)} – ${fechaCorta(hasta)}`;
}

/** El rótulo corto del eje del gráfico (spike): «28 sep», «5», «12», «26 oct»… el mes solo al empezar o al cambiar. */
export function etiquetasEje(desdes: readonly string[]): string[] {
  return desdes.map((d, i) => (i === 0 || d.slice(0, 7) !== desdes[i - 1]!.slice(0, 7) ? fechaCorta(d) : String(dia(d))));
}

// ---- Lo que viene -------------------------------------------------------------------------------------------------------

export type CampanaDia = { nombre: string; desde: string | null; hasta: string | null; metaPct: number };
export type CobroEsperado = {
  fecha: string;
  ubicacionId: string;
  tienda: string;
  monto: number;
  /** `meta` = la meta del día de Configuración (con su campaña); `promedio` = la tienda no tiene meta y hay 4 o más días de ese día de la
   *  semana; `promedio_corto` = menos de 4: se acerca al promedio diario de la tienda (ADR-0433, actividad 4). */
  origen: "meta" | "promedio" | "promedio_corto";
  metaPct: number;
  campanas: CampanaDia[];
};
export type TipoSalida = "vencimiento" | "fijo" | "planilla" | "aportes" | "impuesto" | "nuevo";
export type SalidaProy = {
  tipo: TipoSalida;
  id: string;
  /** El día en que se cuenta (lo vencido, mañana). */
  fecha: string;
  vence: string | null;
  titulo: string;
  detalle: string;
  /** Naturaleza del comprobante (vencimiento), categoría (fijo) o `planilla`. */
  clase: string;
  ubicacionId: string | null;
  unidad: string | null;
  monto: number;
  /** Vencida o que faltaba registrar: se paga en el primer bloque. */
  atrasada: boolean;
};
export type SemanaProy = { desde: string; hasta: string; entra: number; sale: number; saldo: number; bajoMinimo: boolean };
export type Proyeccion = {
  hoy: string;
  desde: string;
  hasta: string;
  saldoHoy: number;
  /** Lo que se le debe a Claudia (CLAURE) y ya se restó de `saldoHoy` (ADR-0560, actividad 16). `undefined`/`null`: una base más vieja que esta web, o nada que restar. */
  deClaudia?: number | null;
  /** Lo que las compradoras todavía tienen del fondo de compras y ya se restó de `saldoHoy`: no paga cuentas (ADR-0621). `null`: base más vieja. */
  porVolverCompras?: number | null;
  minimoCaja: number;
  salidasDiarias: number;
  diasDeCaja: number | null;
  salidas30: { conCuenta: number; sinCuenta: number; planilla: number };
  planillaVisible: boolean;
  /** Con qué se proyecta (ADR-0433, actividad 4). `null` = una base más vieja que esta web: no dice nada y no se inventa. */
  historiaDias: number | null;
  saldoInicialDeclarado: boolean | null;
  hayFacturasDeProveedor: boolean | null;
  incluyeImpuestos: boolean | null;
  /** ADR-0433, actividad 4b: ¿el contador ya declaró el saldo a favor de IGV con que CAYLA arrancó? `null` si la base es más vieja que esta web. */
  saldoFavorIgvDeclarado: boolean | null;
  /** El veredicto de la base: 28 días de ventas y algún saldo de arranque declarado. */
  diasDeCajaConfiable: boolean | null;
  semanas: SemanaProy[];
  cobros: CobroEsperado[];
  salidas: SalidaProy[];
};

const TIPOS_SALIDA: readonly TipoSalida[] = ["vencimiento", "fijo", "planilla", "aportes", "impuesto", "nuevo"];

export function leerProyeccion(data: unknown): Proyeccion {
  const d = (data ?? {}) as Fila;
  const s30 = (d.salidas_30 ?? {}) as Fila;
  return {
    hoy: fecha(d.hoy),
    desde: fecha(d.desde),
    hasta: fecha(d.hasta),
    saldoHoy: num(d.saldo_hoy),
    deClaudia: d.de_claudia === null || d.de_claudia === undefined ? null : num(d.de_claudia),
    porVolverCompras: d.por_volver_compras === null || d.por_volver_compras === undefined ? null : num(d.por_volver_compras),
    minimoCaja: num(d.minimo_caja),
    salidasDiarias: num(d.salidas_diarias),
    diasDeCaja: d.dias_de_caja === null || d.dias_de_caja === undefined ? null : num(d.dias_de_caja),
    salidas30: { conCuenta: num(s30.con_cuenta), sinCuenta: num(s30.sin_cuenta), planilla: num(s30.planilla) },
    planillaVisible: d.planilla_visible === true,
    historiaDias: d.historia_dias === undefined || d.historia_dias === null ? null : num(d.historia_dias),
    saldoInicialDeclarado: booleano(d.saldo_inicial_declarado),
    hayFacturasDeProveedor: booleano(d.hay_facturas_de_proveedor),
    incluyeImpuestos: booleano(d.incluye_impuestos),
    saldoFavorIgvDeclarado: booleano(d.saldo_favor_igv_declarado),
    diasDeCajaConfiable: booleano(d.dias_de_caja_confiable),
    semanas: lista(d.semanas).map((s) => ({
      desde: fecha(s.desde),
      hasta: fecha(s.hasta),
      entra: num(s.entra),
      sale: num(s.sale),
      saldo: num(s.saldo),
      bajoMinimo: s.bajo_minimo === true,
    })),
    cobros: lista(d.cobros).map((c) => ({
      fecha: fecha(c.fecha),
      ubicacionId: String(c.ubicacion_id),
      tienda: String(c.tienda ?? ""),
      monto: num(c.monto),
      origen: c.origen === "meta" ? "meta" : c.origen === "promedio_corto" ? "promedio_corto" : "promedio",
      metaPct: num(c.meta_pct),
      campanas: lista(c.campanas).map((k) => ({ nombre: String(k.nombre ?? ""), desde: txt(k.desde), hasta: txt(k.hasta), metaPct: num(k.meta_pct) })),
    })),
    salidas: lista(d.salidas).map((s) => ({
      tipo: TIPOS_SALIDA.includes(s.tipo as TipoSalida) ? (s.tipo as TipoSalida) : "vencimiento",
      id: String(s.id),
      fecha: fecha(s.fecha),
      vence: txt(s.vence)?.slice(0, 10) ?? null,
      titulo: String(s.titulo ?? ""),
      detalle: String(s.detalle ?? ""),
      clase: String(s.clase ?? ""),
      ubicacionId: txt(s.ubicacion_id),
      unidad: txt(s.unidad),
      monto: num(s.monto),
      atrasada: s.atrasada === true,
    })),
  };
}

/** Las tiendas de la proyección y de dónde sale lo que se espera cobrar de cada una (la meta o el promedio). */
export function tiendasDeLaProyeccion(p: Pick<Proyeccion, "cobros">): { id: string; nombre: string; origen: "meta" | "promedio" | "mixto"; corto: boolean }[] {
  const m = new Map<string, { id: string; nombre: string; origenes: Set<string>; corto: boolean }>();
  for (const c of p.cobros) {
    const t = m.get(c.ubicacionId) ?? { id: c.ubicacionId, nombre: c.tienda, origenes: new Set<string>(), corto: false };
    // «promedio» y «promedio_corto» son lo mismo para la nota «no tiene meta»; el corto se anota aparte.
    t.origenes.add(c.origen === "meta" ? "meta" : "promedio");
    if (c.origen === "promedio_corto") t.corto = true;
    m.set(c.ubicacionId, t);
  }
  return [...m.values()]
    .map((t) => ({ id: t.id, nombre: t.nombre, origen: (t.origenes.size > 1 ? "mixto" : [...t.origenes][0]) as "meta" | "promedio" | "mixto", corto: t.corto }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/** Las campañas que rigen en un bloque, con «desde el 1» / «hasta el 14» si empiezan o terminan dentro (spike). */
export function campanasDeSemana(cobros: readonly CobroEsperado[], desde: string, hasta: string): string[] {
  const vistas = new Map<string, CampanaDia>();
  for (const c of cobros) {
    if (c.fecha < desde || c.fecha > hasta) continue;
    for (const k of c.campanas) if (k.nombre && !vistas.has(k.nombre)) vistas.set(k.nombre, k);
  }
  return [...vistas.values()].map((k) => {
    const empieza = k.desde && k.desde > desde ? ` desde el ${dia(k.desde)}` : "";
    const termina = k.hasta && k.hasta < hasta ? ` hasta el ${dia(k.hasta)}` : "";
    return `${k.nombre}${empieza}${termina}`;
  });
}

/** «Qué vence» de un bloque (spike): la planilla junta, y los tres pagos más grandes; el primero con su monto. */
export function queVence(salidas: readonly SalidaProy[], desde: string, hasta: string): string {
  const del = salidas.filter((s) => s.fecha >= desde && s.fecha <= hasta && s.monto > 0);
  if (!del.length) return "Nada vence";
  const grupos = new Map<string, number>();
  for (const s of del) {
    const nombre = s.tipo === "planilla" ? "Planilla" : s.tipo === "fijo" ? s.titulo : s.tipo === "nuevo" ? s.titulo : s.titulo || s.detalle;
    grupos.set(nombre, (grupos.get(nombre) ?? 0) + s.monto);
  }
  const orden = [...grupos.entries()].sort((a, b) => b[1] - a[1]);
  const [primero, ...resto] = orden;
  const textos = [`${primero![0]} ${soles(primero![1])}`, ...resto.slice(0, 2).map(([n]) => n)];
  return textos.join(" · ") + (resto.length > 2 ? ` · y ${resto.length - 2} más` : "");
}

// ---- Escenarios ---------------------------------------------------------------------------------------------------------

/** Las palancas del spike, generalizadas: ventas de todas las tiendas, una tienda (sus ventas, su alquiler, cerrarla),
 *  pasar un pago a otra semana y un gasto nuevo. Nada se guarda. */
export type Palancas = {
  /** −20…+30 %: lo que se espera cobrar de todas las tiendas (y lo que venden en el estado de resultados). */
  ventasTodas: number;
  /** La tienda de las palancas de abajo. */
  tienda: string | null;
  /** −20…+40 %: las ventas de esa tienda. */
  ventasTienda: number;
  /** El alquiler de esa tienda al mes (`null` = como está). */
  alquilerTienda: number | null;
  /** Sin sus ventas ni sus costos; lo que ya se debe, su alquiler y su planilla siguen en estas semanas. */
  cerrarTienda: boolean;
  /** Un pago de la lista, corrido `semanas` semanas (negativo = adelantarlo). */
  moverPago: { id: string; semanas: number } | null;
  /** Un gasto nuevo desde el bloque `semana` (0 = el primero): una vez o cada mes. */
  gastoNuevo: { monto: number; mensual: boolean; semana: number } | null;
};

export const PALANCAS_INICIALES: Palancas = {
  ventasTodas: 0,
  tienda: null,
  ventasTienda: 0,
  alquilerTienda: null,
  cerrarTienda: false,
  moverPago: null,
  gastoNuevo: null,
};

/** ¿Hay alguna palanca movida? («Volver a como está» se habilita.) */
export function hayCambios(p: Palancas, alquilerActual: number | null): boolean {
  return (
    p.ventasTodas !== 0 ||
    p.ventasTienda !== 0 ||
    (p.alquilerTienda !== null && alquilerActual !== null && Math.round(p.alquilerTienda) !== Math.round(alquilerActual)) ||
    p.cerrarTienda ||
    (p.moverPago !== null && p.moverPago.semanas !== 0) ||
    (p.gastoNuevo !== null && p.gastoNuevo.monto > 0)
  );
}

/** El factor de lo que se espera cobrar de una tienda con las palancas. */
function factorVentas(ubicacionId: string, p: Palancas): number {
  let f = 1 + p.ventasTodas / 100;
  if (p.tienda && ubicacionId === p.tienda) f = p.cerrarTienda ? 0 : f * (1 + p.ventasTienda / 100);
  return f;
}

/** El alquiler de una tienda al mes según sus gastos fijos (lo que se usa si no hay estado de resultados). */
export function alquilerDeFijos(salidas: readonly SalidaProy[], tienda: string | null): number | null {
  if (!tienda) return null;
  const porMes = new Map<string, number>();
  for (const s of salidas) {
    if (s.tipo !== "fijo" || s.clase !== "alquileres" || s.ubicacionId !== tienda) continue;
    const m = s.id.split(":")[1] ?? s.fecha.slice(0, 7);
    porMes.set(m, (porMes.get(m) ?? 0) + s.monto);
  }
  const montos = [...porMes.values()];
  return montos.length ? Math.max(...montos) : null;
}

/**
 * El alquiler del que parte el deslizador de una tienda: el de su estado de resultados del mes base (cuenta 635) y, si ese mes
 * no lo trae, el de sus gastos fijos. La tabla y la caja restan contra ESTE mismo monto, para que bajar el alquiler dé lo mismo
 * en las dos (tarea 11: Lima sin 635 en el mes base restaba contra 0 y bajarlo la hacía perder más). `sinEnResultado`: el mes
 * base no trae el alquiler que sí está en sus gastos fijos, así que su resultado de partida sale mejor de lo que es.
 */
export function alquilerDePartida(
  fila: Pick<FilaER, "detalleGastos"> | null | undefined,
  salidas: readonly SalidaProy[] | null | undefined,
  tienda: string | null,
): { monto: number | null; sinEnResultado: boolean } {
  const er = fila ? alquilerDe(fila) : 0;
  if (er > 0) return { monto: er, sinEnResultado: false };
  const fijos = salidas ? alquilerDeFijos(salidas, tienda) : null;
  return { monto: fijos, sinEnResultado: !!fila && fijos !== null && fijos > 0 };
}

/** Lo que la pantalla dice cuando una tienda parte sin su alquiler en el mes base. */
export function textoSinAlquiler(mesBase: string, nombreTienda: string, monto: number): string {
  const m = textoMes(mesBase).split(" ")[0]!;
  const mes = m.charAt(0).toUpperCase() + m.slice(1);
  return `${mes} no trae el alquiler de ${nombreTienda}: su resultado parte sin sus ${soles(monto)} al mes, así que sale mejor de lo que es y lo que necesita vender para no perder, más bajo. El cambio sí se cuenta desde ${soles(monto)}.`;
}

/** La compra planeada de campaña no entra a «¿Y si…?» (tarea 100): se dice, para que nadie lea esta caja como completa. */
export const SIN_COMPRA_DE_CAMPANA = "Esta caja no incluye la compra planeada de campaña.";

/** `iso` + `k` meses, con el día recortado al último del mes (31 ene + 1 = 28 feb). */
export function sumarMesesIso(iso: string, k: number): string {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number) as [number, number, number];
  const base = new Date(Date.UTC(a, m - 1 + k, 1));
  const ultimo = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), Math.min(d, ultimo))).toISOString().slice(0, 10);
}

/**
 * Las salidas con las palancas: el pago corrido de semana (si se va más allá de la última semana, sale del horizonte; si se
 * adelanta, no antes de mañana), el alquiler de la tienda escalado al nuevo monto, y el gasto nuevo.
 */
export function salidasConPalancas(p: Proyeccion, palancas: Palancas, alquilerActual: number | null): SalidaProy[] {
  // El alquiler cambia en SOLES contra el mismo monto del que parte el deslizador (`alquilerActual`), repartido entre los fijos
  // de alquiler de cada mes: si el estado de resultados dice 2,400 y los fijos 2,500, bajar a 2,000 resta 400 al mes en
  // la caja, igual que en la tabla (escalar por un factor restaba otra cifra).
  const delta =
    palancas.tienda && palancas.alquilerTienda !== null && alquilerActual !== null && alquilerActual > 0 ? palancas.alquilerTienda - alquilerActual : 0;
  const mesDe = (s: SalidaProy) => s.id.split(":")[1] ?? s.fecha.slice(0, 7);
  const esAlquiler = (s: SalidaProy) => s.tipo === "fijo" && s.clase === "alquileres" && s.ubicacionId === palancas.tienda;
  const totalMes = new Map<string, number>();
  if (delta !== 0) for (const s of p.salidas) if (esAlquiler(s)) totalMes.set(mesDe(s), (totalMes.get(mesDe(s)) ?? 0) + s.monto);
  const salidas: SalidaProy[] = p.salidas.map((s) => {
    let f = s.fecha;
    if (palancas.moverPago && s.id === palancas.moverPago.id && palancas.moverPago.semanas !== 0) {
      f = sumarDias(s.fecha, 7 * palancas.moverPago.semanas);
      if (f < p.desde) f = p.desde;
    }
    const total = delta !== 0 && esAlquiler(s) ? (totalMes.get(mesDe(s)) ?? 0) : 0;
    const monto = total > 0 ? r2((s.monto * Math.max(0, total + delta)) / total) : s.monto;
    return { ...s, fecha: f, monto };
  });
  const g = palancas.gastoNuevo;
  if (g && g.monto > 0 && p.semanas.length) {
    const inicio = p.semanas[Math.min(Math.max(g.semana, 0), p.semanas.length - 1)]!.desde;
    for (let k = 0; ; k++) {
      const f = sumarMesesIso(inicio, k);
      if (f > p.hasta || (!g.mensual && k > 0)) break;
      salidas.push({
        tipo: "nuevo",
        id: `nuevo:${k}`,
        fecha: f,
        vence: f,
        titulo: "Gasto nuevo",
        detalle: g.mensual ? "cada mes" : "una vez",
        clase: "nuevo",
        ubicacionId: null,
        unidad: null,
        monto: g.monto,
        atrasada: false,
      });
    }
  }
  return salidas.filter((s) => s.fecha <= p.hasta);
}

/**
 * LA cuenta de la proyección, semana por semana: saldo de hoy + lo que se espera cobrar − lo que sale. Es la misma que hace
 * `fn_flujo_caja_proyeccion`; sin palancas da sus mismas semanas. Con palancas, es Escenarios.
 */
export function proyectar(p: Proyeccion, palancas: Palancas = PALANCAS_INICIALES, alquilerActual: number | null = null): SemanaProy[] {
  const salidas = salidasConPalancas(p, palancas, alquilerActual);
  let saldo = p.saldoHoy;
  return p.semanas.map((w) => {
    const entra = r2(p.cobros.filter((c) => c.fecha >= w.desde && c.fecha <= w.hasta).reduce((a, c) => a + c.monto * factorVentas(c.ubicacionId, palancas), 0));
    const sale = r2(salidas.filter((s) => s.fecha >= w.desde && s.fecha <= w.hasta).reduce((a, s) => a + s.monto, 0));
    saldo = r2(saldo + entra - sale);
    return { desde: w.desde, hasta: w.hasta, entra, sale, saldo, bajoMinimo: saldo < p.minimoCaja };
  });
}

/** Lo más bajo que llega la caja en esos puntos (semanas o días): el primero si hay empate. */
export function puntoMasBajo<T extends { saldo: number }>(puntos: readonly T[]): T | null {
  return puntos.reduce<T | null>((a, w) => (a === null || w.saldo < a.saldo ? w : a), null);
}

// ---- La caja día por día ------------------------------------------------------------------------------------------------

const MESES_LARGOS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
/** «31 de octubre». */
export function fechaEnPalabras(iso: string): string {
  return `${Number(iso.slice(8, 10))} de ${MESES_LARGOS[Number(iso.slice(5, 7)) - 1]}`;
}

/** El saldo al terminar `fecha`; si la caja no se pudo armar por día, el cierre del bloque `semana`. */
export type SaldoDelDia = { fecha: string; saldo: number; semana?: { desde: string; hasta: string } };
export type CajaDiaria = { hoy: string; puntos: SaldoDelDia[]; porSemana: boolean };

function diaADia(p: Proyeccion, salidas: readonly SalidaProy[], palancas: Palancas): SaldoDelDia[] {
  const delDia = new Map<string, number>();
  const anotar = (f: string, monto: number) => {
    if (f >= p.desde && f <= p.hasta) delDia.set(f, (delDia.get(f) ?? 0) + monto);
  };
  for (const c of p.cobros) anotar(c.fecha, c.monto * factorVentas(c.ubicacionId, palancas));
  for (const s of salidas) anotar(s.fecha, -s.monto);
  const puntos: SaldoDelDia[] = [{ fecha: p.hoy, saldo: r2(p.saldoHoy) }];
  if (!p.hoy || !p.hasta) return puntos;
  let saldo = p.saldoHoy;
  for (let f = sumarDias(p.hoy, 1); f <= p.hasta; f = sumarDias(f, 1)) {
    saldo += delDia.get(f) ?? 0;
    puntos.push({ fecha: f, saldo: r2(saldo) });
  }
  return puntos;
}

/**
 * UNA SOLA CUENTA del saldo día por día: hoy y cada día hasta el final de la proyección, de CAYLA entera. La usan «Tu caja», «¿Me alcanza?» y «¿Qué pasa si…?»,
 * porque el cierre de una semana esconde lo que pasa dentro (la planilla un día, los cobros al siguiente) y deja fuera el día de hoy.
 * Sale de las mismas piezas de `proyectar`, así que al cierre de cada bloque da su mismo saldo. Si eso no cuadra con lo que dijo la base (±1 sol: una base más
 * vieja que esta web), no se inventa el detalle: `porSemana`, con hoy y los cierres de la base, más lo que muevan las palancas.
 */
export function cajaDiaria(p: Proyeccion, palancas: Palancas = PALANCAS_INICIALES, alquilerActual: number | null = null): CajaDiaria {
  const sinCambios = new Map(diaADia(p, p.salidas, PALANCAS_INICIALES).map((x) => [x.fecha, x.saldo]));
  const cuadra = p.semanas.every((s) => {
    const saldo = sinCambios.get(s.hasta);
    return saldo !== undefined && Math.abs(saldo - s.saldo) <= 1;
  });
  if (cuadra) return { hoy: p.hoy, puntos: diaADia(p, salidasConPalancas(p, palancas, alquilerActual), palancas), porSemana: false };
  const sin = proyectar(p);
  const con = proyectar(p, palancas, alquilerActual);
  return {
    hoy: p.hoy,
    porSemana: true,
    puntos: [
      { fecha: p.hoy, saldo: r2(p.saldoHoy) },
      ...p.semanas.map((s, i) => ({ fecha: s.hasta, saldo: r2(s.saldo + con[i]!.saldo - sin[i]!.saldo), semana: { desde: s.desde, hasta: s.hasta } })),
    ],
  };
}

/** La frase de una caja que baja del mínimo, la misma en «Tu caja» y en «¿Me alcanza?»: cuánto y cuándo, y si hoy ya pasó. */
export function fraseBajoMinimo(x: { hoy: string; masBajo: { fecha: string; saldo: number }; bajaDesde: string; sinPlata: boolean; minimo: number }): string {
  const falta = soles(x.minimo - x.masBajo.saldo);
  if (x.sinPlata) return `Te quedas sin plata el ${fechaEnPalabras(x.masBajo.fecha)}: llegas a ${soles(x.masBajo.saldo)}.`;
  if (x.bajaDesde === x.hoy) {
    return x.masBajo.fecha === x.hoy
      ? `Hoy estás bajo tu mínimo: tienes ${soles(x.masBajo.saldo)}, te faltan ${falta}.`
      : `Hoy ya estás bajo tu mínimo y el ${fechaEnPalabras(x.masBajo.fecha)} llegas a ${soles(x.masBajo.saldo)}: te faltan ${falta}.`;
  }
  return `Tu caja baja a ${soles(x.masBajo.saldo)} el ${fechaEnPalabras(x.masBajo.fecha)}: ${falta} bajo tu mínimo.`;
}

/** ADR-0417: un veredicto firme solo con datos firmes; con la proyección provisional, la frase lo dice. */
export const conLoRegistrado = (frase: string): string => `Con lo que hay registrado, ${frase.charAt(0).toLowerCase()}${frase.slice(1)}`;

/** «Si mañana no vendieras nada…»: el tono del spike (rojo bajo 10 días, ámbar bajo 20). */
export const DIAS_DE_HISTORIA_MINIMOS = 28;
export type FaltaProy = { clave: "saldos" | "historia" | "facturas" | "impuestos" | "saldo_igv"; texto: string; href: string | null };

/**
 * Lo que falta para que «Hoy tienes» y los días de caja dejen de ser provisionales (ADR-0433, actividad 4; decisión de Felipe 2026-10-16:
 * se muestran marcados «provisional» con la lista de lo que falta cargar, en vez de ocultarlos mientras el sistema se completa).
 * El veredicto lo da la base (`dias_de_caja_confiable`); aquí solo se dice qué falta. Una base más vieja que esta web no trae esos
 * campos: no se inventa nada.
 */
export function queFaltaEnLaProyeccion(
  p: Pick<Proyeccion, "historiaDias" | "saldoInicialDeclarado" | "hayFacturasDeProveedor" | "incluyeImpuestos" | "saldoFavorIgvDeclarado" | "diasDeCajaConfiable">,
): { provisional: boolean; faltan: FaltaProy[] } {
  if (p.diasDeCajaConfiable === null) return { provisional: false, faltan: [] };
  const faltan: FaltaProy[] = [];
  if (p.saldoInicialDeclarado === false) {
    faltan.push({
      clave: "saldos",
      texto: "Cargar con cuánto empezó cada banco y caja fuerte: hoy arrancaron en 0, así que «Hoy tienes» es lo que entró y salió desde entonces, no el saldo del banco.",
      href: "/finanzas/dinero",
    });
  }
  const dias = p.historiaDias ?? 0;
  if (dias < DIAS_DE_HISTORIA_MINIMOS) {
    const n = DIAS_DE_HISTORIA_MINIMOS - dias;
    faltan.push({
      clave: "historia",
      texto: `${n === 1 ? "Falta 1 día" : `Faltan ${n} días`} de ventas: con menos de 4 semanas el promedio de cada día se apoya en pocos datos.`,
      href: null,
    });
  }
  if (p.hayFacturasDeProveedor === false) {
    faltan.push({ clave: "facturas", texto: "Anotar las facturas de los proveedores: sin ellas no se ve lo que se paga.", href: "/finanzas/dinero/por-pagar" });
  }
  if (p.incluyeImpuestos === false) {
    faltan.push({ clave: "impuestos", texto: "Esta proyección no incluye el IGV ni el pago a cuenta de renta: tu cuenta no ve Impuestos.", href: null });
  }
  // Solo si el IGV entra a la proyección: con el saldo en 0 se muestra de más (CAYLA arrancó con crédito fiscal de antes del sistema; lo da el contador).
  if (p.incluyeImpuestos === true && p.saldoFavorIgvDeclarado === false) {
    faltan.push({
      clave: "saldo_igv",
      texto: "Cargar el saldo a favor de IGV con que CAYLA arrancó (te lo da el contador, de la última declaración): hoy se parte de cero y el IGV de la proyección puede estar de más.",
      href: "/configuracion?tab=impuestos",
    });
  }
  return { provisional: p.diasDeCajaConfiable === false, faltan };
}

export function tonoDiasDeCaja(dias: number | null): "rojo" | "ambar" | "verde" | "neutro" {
  if (dias === null) return "neutro";
  if (dias < 10) return "rojo";
  if (dias < 20) return "ambar";
  return "verde";
}

// ---- La utilidad (Estado de resultados, F5) -----------------------------------------------------------------------------

/** Lo que la unidad pagó de alquiler en el mes (cuenta 635, «Alquileres»). */
export function alquilerDe(f: Pick<FilaER, "detalleGastos">): number {
  return r2(f.detalleGastos.filter((g) => g.cuenta.startsWith("635")).reduce((a, g) => a + g.monto, 0));
}

export type UtilidadUnidad = {
  ubicacionId: string | null;
  unidad: FilaER["unidad"];
  nombre: string;
  antes: number;
  despues: number;
  ventasDespues: number;
  /**
   * Lo que necesita vender para no perder, dicho como la tarjeta de su sede en Ganancias y pérdidas (`ventaQueCubre`): gastos ÷ margen %
   * (`puntoDeEquilibrio`), en la base de su rótulo (con IGV si la fila trae la lectura) y a la centena de arriba. `null` si su margen no cubre nada.
   */
  necesita: { monto: number; rotulo: string } | null;
};

type Cifras = { ventas: number; costo: number; fletes: number; mermas: number; gastos: number };
const utilidad = (x: Cifras) => x.ventas - x.costo - x.fletes - x.mermas - x.gastos;

/** Por tienda, lo que el Taller le entregó en el mes de partida a su precio, menos lo devuelto (`fn_entregas_del_taller`, ADR-0739). */
export type EntregasDelTaller = Readonly<Record<string, number>>;

/** Las filas de `fn_entregas_del_taller` como «tienda → entregado». Una fila sin tienda o sin número no cuenta. */
export function leerEntregasDelTaller(data: unknown): EntregasDelTaller {
  const out: Record<string, number> = {};
  for (const x of Array.isArray(data) ? data : []) {
    const f = (x ?? {}) as { tienda_id?: unknown; entregado?: unknown };
    const n = Number(f.entregado);
    if (typeof f.tienda_id === "string" && Number.isFinite(n)) out[f.tienda_id] = n;
  }
  return out;
}

/**
 * Cuánto se mueve lo que vende el Taller con las palancas (ADR-0739, 8c). Si todas las tiendas venden más, les entrega más a todas. Si una sola
 * vende más (o cierra), le entrega más (o nada) a esa: se mueve la parte de esa tienda en lo que el Taller entregó en el mes de partida. Sin
 * esa lectura (`null`) se mueve solo con todas, como antes.
 */
export function factorDelTaller(p: Palancas, entregas: EntregasDelTaller | null): number {
  const todas = 1 + p.ventasTodas / 100;
  if (!p.tienda || !entregas) return todas;
  const total = Object.values(entregas).reduce((a, x) => a + Math.max(x, 0), 0);
  const parte = total > 0 ? Math.max(entregas[p.tienda] ?? 0, 0) / total : 0;
  return p.cerrarTienda ? todas * (1 - parte) : todas * (1 + (p.ventasTienda / 100) * parte);
}

function aplicar(f: FilaER, p: Palancas, alquilerBase: number | null, delTaller: number): Cifras {
  const esLa = !!p.tienda && f.ubicacionId === p.tienda;
  if (esLa && p.cerrarTienda) return { ventas: 0, costo: 0, fletes: 0, mermas: 0, gastos: f.depreciacion };
  let factor = f.unidad === "tienda" ? 1 + p.ventasTodas / 100 : 1;
  if (esLa) factor *= 1 + p.ventasTienda / 100;
  // El Taller les vende a las tiendas (ADR-0734): si venden más, él les entrega más, y su venta y su costo se mueven con ellas (sus mermas y
  // fletes no), con `factorDelTaller`. Sin esto, la palanca contaba lo que las tiendas le pagan al Taller y perdía su margen. «Venta interna» es
  // el espejo de lo que el Taller les entrega, y se mueve con él.
  const loQueVende = f.unidad === "taller" || f.unidad === "venta_interna" ? delTaller : factor;
  const alquiler = esLa && p.alquilerTienda !== null ? p.alquilerTienda - (alquilerBase ?? alquilerDe(f)) : 0;
  const nuevo = f.unidad === "empresa" && p.gastoNuevo?.mensual ? p.gastoNuevo.monto : 0;
  return { ventas: f.ventas * loQueVende, costo: f.costo * loQueVende, fletes: f.fletes * factor, mermas: f.mermas * factor, gastos: f.gastos + alquiler + nuevo };
}

/**
 * La utilidad de un mes con las palancas, unidad por unidad y CAYLA (la suma, no la fila consolidada de la base, para que
 * lo cambiado en una tienda se vea en el total). Ventas ±%: ventas, costo, fletes y mermas se mueven juntos. Cerrar una
 * tienda: sin ventas ni costos, pero su depreciación sigue. Un gasto nuevo cada mes cae en «De la empresa». Sin palancas,
 * CAYLA es la fila CAYLA de la base: los lugares y lo que resta «Venta interna».
 */
export function utilidadConCambios(
  filas: readonly FilaER[],
  p: Palancas,
  /** El alquiler del que parte el deslizador (`alquilerDePartida`); sin dato, el del estado de resultados de la tienda. */
  alquilerBase: number | null = null,
  /** Lo que el Taller le entregó a cada tienda en el mes de partida (ADR-0739); sin dato, una sola tienda no le llega al Taller. */
  entregas: EntregasDelTaller | null = null,
): { unidades: UtilidadUnidad[]; cayla: { antes: number; despues: number } } {
  const delTaller = factorDelTaller(p, entregas);
  // Las filas son los lugares: «Venta interna» (ADR-0734) no es una fila que mover, pero entra a CAYLA (abajo).
  const unidades = filas
    .filter(esLugar)
    .map((f) => {
      const d = aplicar(f, p, alquilerBase, delTaller);
      // Con su `detalleGastos`: sin él, las prendas que aparecieron en el mes de partida bajarían lo que hay que vender.
      const eq = f.unidad === "tienda" ? puntoDeEquilibrio({ ventas: d.ventas, margen: d.ventas - d.costo - d.fletes - d.mermas, gastos: d.gastos, detalleGastos: f.detalleGastos }) : null;
      // La tasa del IGV es la del mes: las palancas mueven las ventas y su IGV juntos. Se convierte antes de redondear, o la centena se correría.
      const venta = ventaParaDecir(f);
      return {
        ubicacionId: f.ubicacionId,
        unidad: f.unidad,
        nombre: f.nombre,
        antes: r2(utilidad(f)),
        despues: r2(utilidad(d)),
        ventasDespues: r2(d.ventas),
        necesita: eq ? { monto: centenaQueAlcanza(eq.ventas * venta.factor), rotulo: venta.rotulo } : null,
      };
    });
  // Lo que resta «Venta interna»: el margen que el Taller les cobró a las tiendas por prendas que todavía no venden (act. 4). Sin
  // esto, CAYLA contaba como ganado lo que solo se movió de un local de CAYLA a otro.
  const internas = filas.filter((f) => f.unidad === "venta_interna");
  const resta = { antes: internas.reduce((a, f) => a + utilidad(f), 0), despues: internas.reduce((a, f) => a + utilidad(aplicar(f, p, alquilerBase, delTaller)), 0) };
  const suma = (k: "antes" | "despues") => r2(unidades.reduce((a, u) => a + u[k], 0) + resta[k]);
  return { unidades, cayla: { antes: suma("antes"), despues: suma("despues") } };
}

/**
 * El enlace a «¿Y si…?»: la página del Flujo, abierta en el pliegue del simulador (`#y-si`; el servidor no ve el ancla, la lee el navegador).
 * Con una tienda, lleva su sede en `?sede=`, la clave con que Finanzas lleva la sede de una pantalla a otra, y el simulador arranca en ella
 * (`tiendaInicial`): el aviso de una tienda que perdió abre sus cifras, no las de la que más perdió (Felipe 2026-12-07).
 */
export function hrefEscenarios(tienda: string | null = null): string {
  return `/finanzas/reportes/flujo${tienda ? `?sede=${encodeURIComponent(tienda)}` : ""}#y-si`;
}

/**
 * La tienda que arranca elegida en Escenarios: la que pide la URL (`?sede=`, la del aviso de una tienda que perdió o la de la barra de
 * Finanzas), si es una de las suyas. Si no («todas», «Empresa», una sede sin tienda en el simulador), la que peor le fue en el mes: el
 * spike arranca en LIM, la que pierde.
 */
export function tiendaInicial(filas: readonly FilaER[], tiendas: readonly { id: string }[], pedida: string | null = null): string | null {
  if (pedida && tiendas.some((t) => t.id === pedida)) return pedida;
  const conResultado = filas.filter((f) => f.unidad === "tienda" && f.ubicacionId && tiendas.some((t) => t.id === f.ubicacionId));
  if (conResultado.length) return [...conResultado].sort((a, b) => utilidad(a) - utilidad(b))[0]!.ubicacionId;
  return tiendas[0]?.id ?? null;
}

/** La frase de la caja de «Qué pasaría»: por día y desde hoy, para no prometer holgura donde hoy ya falta. */
function lineaDeCaja(base: CajaDiaria, nueva: CajaDiaria, semanas: number, minimo: number): Parte[] | null {
  const hoy = nueva.puntos[0];
  const bajoN = puntoMasBajo(nueva.puntos);
  if (!hoy || !bajoN || semanas < 1) return null;
  const bajoB = puntoMasBajo(base.puntos);
  const cuando = (x: SaldoDelDia) => (x.semana ? `la semana del ${etiquetaSemana(x.semana.desde, x.semana.hasta)}` : x.fecha === nueva.hoy ? "hoy" : `el ${fechaEnPalabras(x.fecha)}`);
  if (hoy.saldo < minimo) {
    const inicio: Parte[] = ["Hoy ya estás bajo tu mínimo: tienes ", { b: soles(hoy.saldo) }, `, te faltan ${soles(minimo - hoy.saldo)}.`];
    const futuro = puntoMasBajo(nueva.puntos.slice(1));
    if (!futuro) return inicio;
    return futuro.saldo < minimo
      ? [...inicio, " Más adelante también quedarías bajo él: lo más bajo sería ", { b: soles(futuro.saldo) }, ` ${cuando(futuro)}.`]
      : [...inicio, ` En las próximas ${semanas} semanas no volverías a bajar de él (lo más bajo: `, { b: soles(futuro.saldo) }, `, ${cuando(futuro)}).`];
  }
  if (bajoN.saldo < minimo) {
    return [`La caja ${bajoB && bajoB.saldo < minimo ? "seguiría bajando" : "bajaría"} del mínimo: lo más bajo sería `, { b: soles(bajoN.saldo) }, ` ${cuando(bajoN)}.`];
  }
  return [
    `La caja no bajaría de tu mínimo en ${semanas} semanas (lo más bajo: `,
    { b: soles(bajoN.saldo) },
    `, ${cuando(bajoN)}${bajoB && bajoB.saldo < minimo ? `; hoy bajaría a ${soles(bajoB.saldo)}` : ""}).`,
  ];
}

/** «En octubre»: el título de la columna de la utilidad, que es la del último mes completo y no la de hoy. */
export function etiquetaMesBase(mes: string): string {
  return `En ${textoMes(mes).split(" ")[0]!.toLowerCase()}`;
}

/** Las frases de «Qué pasaría» (spike). La utilidad solo si hay estado de resultados; la caja, siempre. */
export function conclusiones(args: {
  utilidad: ReturnType<typeof utilidadConCambios> | null;
  palancas: Palancas;
  nombreTienda: string | null;
  /** La caja día por día, sin palancas y con ellas (`cajaDiaria`). */
  cajaBase: CajaDiaria;
  cajaNueva: CajaDiaria;
  /** Cuántas semanas mira la proyección. */
  semanas: number;
  minimo: number;
  pagoMovido: { titulo: string; monto: number; de: string; a: string | null } | null;
}): Parte[][] {
  const { utilidad: u, palancas: p, nombreTienda, cajaBase, cajaNueva, semanas, minimo, pagoMovido } = args;
  const salida: Parte[][] = [];
  if (u) {
    const dif = u.cayla.despues - u.cayla.antes;
    salida.push([
      "CAYLA pasaría de ",
      { b: soles(u.cayla.antes) },
      " a ",
      { b: soles(u.cayla.despues) },
      ` al mes (${dif >= 0 ? "+" : "−"}${soles(Math.abs(dif))}).`,
    ]);
    const t = u.unidades.find((x) => x.ubicacionId === p.tienda);
    if (t && nombreTienda) {
      if (p.cerrarTienda) {
        salida.push([
          `Cerrar ${nombreTienda} cambia su resultado de ${soles(t.antes)} a `,
          { b: soles(t.despues) },
          " al mes: sin sus ventas, pero lo que se invirtió en ella se sigue depreciando. También hay que ver a dónde va su mercadería y su equipo.",
        ]);
      } else {
        salida.push([
          `${nombreTienda} ${t.despues >= 0 ? "dejaría" : "perdería"} `,
          { b: soles(Math.abs(t.despues)) },
          t.necesita ? ` al mes; necesitaría vender ${soles(t.necesita.monto)} ${t.necesita.rotulo} para no perder.` : " al mes.",
        ]);
      }
    }
  }
  const caja = lineaDeCaja(cajaBase, cajaNueva, semanas, minimo);
  if (caja) salida.push(caja);
  if (pagoMovido) {
    salida.push([
      `Pasar ${soles(pagoMovido.monto)} de ${pagoMovido.titulo} del ${fechaCorta(pagoMovido.de)} `,
      pagoMovido.a ? `al ${fechaCorta(pagoMovido.a)}` : "a después de estas semanas",
      ": hay que hablarlo con el proveedor.",
    ]);
  }
  if (p.cerrarTienda && nombreTienda) {
    salida.push([`En estas semanas, sin las ventas de ${nombreTienda}; lo que ya se debe, su alquiler y su planilla siguen hasta que se negocien.`]);
  }
  return salida;
}

// ---- La URL y lo que se descarga ----------------------------------------------------------------------------------------

/** `?semanas=` → 4, 6 u 8 (PLAN-FINANZAS: «a 4–8 semanas»); por defecto 6, como el spike. */
export const SEMANAS_POSIBLES = [4, 6, 8] as const;
export function leerSemanas(x: string | undefined): number {
  const n = Number(x);
  return (SEMANAS_POSIBLES as readonly number[]).includes(n) ? n : 6;
}

/** Los días que mira «lo que ya pasó» para un mes: el mes entero, o hasta hoy si es el mes en curso. */
export function rangoDelMes(mes: string, hoy: string): { desde: string; hasta: string } {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const ultimo = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  return { desde: `${mes}-01`, hasta: ultimo < hoy ? ultimo : hoy };
}

const celda = (v: string | number) => {
  const s = typeof v === "number" ? v.toFixed(2) : v;
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** CSV separado por «;» (Excel en español), montos exactos con punto: el mismo formato de Reportes (F5). */
const csv = (filas: (string | number)[][]) => "﻿" + filas.map((f) => f.map(celda).join(";")).join("\r\n");

/** El escenario: la caja semana por semana (hoy y con el cambio) y la utilidad de cada unidad (la del mes base y con el cambio). */
export function csvEscenario(base: readonly SemanaProy[], nuevo: readonly SemanaProy[], u: ReturnType<typeof utilidadConCambios> | null, mesBase: string): string {
  const filas: (string | number)[][] = [["Tu caja", "Hoy", "Con el cambio", "Diferencia"]];
  base.forEach((w, i) => {
    const n = nuevo[i]?.saldo ?? w.saldo;
    filas.push([etiquetaSemana(w.desde, w.hasta), w.saldo, n, r2(n - w.saldo)]);
  });
  if (u) {
    filas.push([], ["Utilidad al mes", etiquetaMesBase(mesBase), "Con el cambio", "Diferencia"]);
    for (const x of u.unidades) filas.push([x.nombre, x.antes, x.despues, r2(x.despues - x.antes)]);
    filas.push(["CAYLA", u.cayla.antes, u.cayla.despues, r2(u.cayla.despues - u.cayla.antes)]);
  }
  return csv(filas);
}
/** «+S/ 38,200.00» / «−S/ 41,300.50»: como `solesConSigno`, con céntimos (Estados financieros, Felipe 2026-11-06). */
export function solesConSignoCentimos(n: number): string {
  return Math.round(n * 100) < 0 ? solesCentimos(n) : `+${solesCentimos(n)}`;
}
