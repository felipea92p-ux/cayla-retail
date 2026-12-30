// Reglas puras del tablero de Caja como pantalla de trabajo (spike docs/maquetas/caja-tablero-spike-2026-09/,
// aprobado por Felipe el 2026-09-26). Sin React ni Supabase: se prueban en `caja-tablero-reglas.test.ts`.
//
// Qué decide este archivo:
//  - «Cobrado en el turno» sin el `anticipo`: el adelanto de una separación se cobró el día que se separó
//    (20260923090000_separaciones.sql lo registra como un pago `anticipo` de la venta final); sumarlo hoy infla lo
//    cobrado y la dona lo mostraba como si fuera una forma de pago.
//  - El desglose de «Efectivo en el cajón ahora»: las mismas piezas que suma `fn_calcular_esperado_caja` (la base es la
//    dueña del total, ADR-0186); aquí solo se ordenan para mostrarlas.
//  - Si un cierre cuadró, faltó o sobró, y en qué tono (el semáforo del historial).
//  - Qué vista del historial y qué tarjetas trae cada quien por defecto.

import type { CierreCaja, ResumenCaja } from "@/lib/caja";
import { ORDEN_METODOS, type MetodoRitmo } from "./caja-panel-reglas";
import { diaLima, diaYHoraLima, sumarDias } from "./fechas-lima";
import { mediosDelTexto } from "./cambio-pagos-reglas";
import { listaDicha } from "./lista-dicha";
import { medioEnFrase } from "./recibo-reglas";
import { hora12 } from "./recordatorio-cierre-reglas";

/* ------------------------------------------------------------------
   Cobrado en el turno
   ------------------------------------------------------------------ */

export type MetodoCobrado = { clave: "efectivo" | "tarjeta" | "yape" | "transferencia" | "qr" | "otro"; texto: string; monto: number };

const TEXTO_METODO: Record<MetodoCobrado["clave"], string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  yape: "Yape / Plin",
  transferencia: "Transferencia",
  qr: "QR",
  otro: "Otro",
};
const ORDEN_METODO: MetodoCobrado["clave"][] = ["efectivo", "tarjeta", "yape", "transferencia", "qr", "otro"];

/** A qué forma de pago de «Cobrado» pertenece un método de `venta_pagos`: Yape y Plin juntos, el QR aparte (es un medio real del mostrador), lo desconocido en «Otro». */
export function claveDeMetodo(metodo: string): MetodoCobrado["clave"] {
  return metodo === "plin" || metodo === "yape" ? "yape" : metodo === "efectivo" || metodo === "tarjeta" || metodo === "transferencia" || metodo === "qr" ? metodo : "otro";
}

/**
 * Lo cobrado HOY por forma de pago, sin el adelanto de separaciones (`anticipo`), que va aparte. Yape y Plin se juntan
 * (en la tienda son lo mismo: una billetera). Los métodos en cero no salen.
 */
export function cobradoDelTurno(porMetodo: Partial<Record<string, number>>): { total: number; anticipo: number; metodos: MetodoCobrado[] } {
  const suma = new Map<MetodoCobrado["clave"], number>();
  let anticipo = 0;
  for (const [metodo, valor] of Object.entries(porMetodo)) {
    const monto = Number(valor ?? 0);
    if (!monto) continue;
    if (metodo === "anticipo") {
      anticipo += monto;
      continue;
    }
    // El redondeo del efectivo no es una forma de pago ni dinero que entró (ADR-0311): la base ya no lo manda en `por_metodo`,
    // pero si llegara, no suma a lo cobrado ni cae en «Otro».
    if (metodo === "redondeo") continue;
    const clave = claveDeMetodo(metodo);
    suma.set(clave, (suma.get(clave) ?? 0) + monto);
  }
  const metodos = ORDEN_METODO.filter((c) => (suma.get(c) ?? 0) > 0).map((c) => ({ clave: c, texto: TEXTO_METODO[c], monto: redondear(suma.get(c)!) }));
  return { total: redondear(metodos.reduce((a, m) => a + m.monto, 0)), anticipo: redondear(anticipo), metodos };
}

/** La nota del redondeo del efectivo bajo «Cobrado en el turno» (ADR-0311): solo si hubo, con la cifra en la moneda de la pantalla
 *  (`soles`). El redondeo no es una forma de pago: no suma a lo cobrado, y la nota lo dice para que nadie busque esos céntimos. */
export function notaDeRedondeo(redondeo: number, soles: (n: number) => string): string | null {
  if (!(redondeo > 0)) return null;
  return `− ${soles(redondeo)} de redondeo en efectivo: se cobra al múltiplo de S/\u00a00.10, hacia abajo, y no suma a lo cobrado.`;
}

/* ------------------------------------------------------------------
   Efectivo en el cajón: las piezas
   ------------------------------------------------------------------ */

export type PiezaCajon = { etiqueta: string; monto: number; signo: "+" | "−" };

/**
 * Las piezas del efectivo esperado en el cajón, en el orden en que se leen. Apertura, ventas en efectivo, entradas y
 * salidas van siempre (son lo que la colaboradora reconoce); reembolsos y cambios solo si hubo, para no llenar la
 * tarjeta de ceros. El TOTAL no se calcula aquí: lo dice `fn_calcular_esperado_caja` (ADR-0186).
 */
export function piezasDelCajon(apertura: number, r: Pick<ResumenCaja, "ventasEfectivo" | "ingresos" | "egresos" | "reembolsosEfectivo" | "cambiosEfectivo">): PiezaCajon[] {
  const piezas: PiezaCajon[] = [
    { etiqueta: "Apertura", monto: apertura, signo: "+" },
    { etiqueta: "Ventas en efectivo", monto: r.ventasEfectivo, signo: "+" },
    { etiqueta: "Entradas", monto: r.ingresos, signo: "+" },
    { etiqueta: "Salidas", monto: r.egresos, signo: "−" },
  ];
  if (r.reembolsosEfectivo > 0) piezas.push({ etiqueta: "Devoluciones", monto: r.reembolsosEfectivo, signo: "−" });
  if (r.cambiosEfectivo !== 0) piezas.push({ etiqueta: "Cambios", monto: Math.abs(r.cambiosEfectivo), signo: r.cambiosEfectivo > 0 ? "+" : "−" });
  return piezas;
}

/* ------------------------------------------------------------------
   Movimientos del turno: filtro
   ------------------------------------------------------------------ */

/**
 * Qué fue cada hecho del turno. EL PROBLEMA (Felipe, 2026-12-21): el combo «Ver» solo traía Todo / Ventas / Mueve el cajón, así que no
 * había forma de quedarse con los gastos, ni con las entradas, ni con las devoluciones: para saber qué salió del cajón había que leer
 * la lista entera. Cada clase es una opción del combo, con cuántos hubo, y las clases suman «Todo» sin repetir ninguno.
 *  - `gasto`: una salida que registró `registrar_gasto` (su nota, `caja-movimiento-reglas.ts`).
 *  - `entrada` / `salida`: lo demás que se metió o se sacó a mano (sencillo, retiro, depósito bancario).
 *  - `devolucion` / `cambio`: lo que pasó por la caja desde posventa (`caja_id`, que la base fija al mover la plata).
 */
export type ClaseMovimiento = "venta" | "gasto" | "entrada" | "salida" | "devolucion" | "cambio";

/** Las clases en el orden en que se leen en el combo, con su nombre en plural. */
export const CLASES_MOVIMIENTO: readonly { clase: ClaseMovimiento; texto: string }[] = [
  { clase: "venta", texto: "Ventas" },
  { clase: "gasto", texto: "Gastos" },
  { clase: "entrada", texto: "Entradas" },
  { clase: "salida", texto: "Salidas" },
  { clase: "devolucion", texto: "Devoluciones" },
  { clase: "cambio", texto: "Cambios" },
];

/** «Todo», una clase, o «Mueve el cajón»: lo que entró o salió del efectivo, de cualquier clase (para cuadrar con lo contado). */
export type FiltroMovimientos = "todo" | ClaseMovimiento | "cajon";

/** Lo mínimo de un hecho para filtrarlo. `efectivo`: si movió plata del cajón (lo decide quien arma la fila: ver `claseDeManual`). */
type EventoFiltrable = { clase: ClaseMovimiento; efectivo: boolean; metodos?: readonly MetodoRitmo[] };

/** La clase de una entrada o salida manual. Todo lo de `caja_movimientos` es efectivo: un gasto pagado con Yape no pasa por aquí. */
export function claseDeManual(tipo: "ingreso" | "egreso", esGasto: boolean): ClaseMovimiento {
  if (tipo === "ingreso") return "entrada";
  return esGasto ? "gasto" : "salida";
}

/** ¿El hecho pasa la vista? «Mueve el cajón» = todo lo que tocó el efectivo, sea venta, gasto, devolución o cambio. */
export function pasaFiltroMovimiento(e: EventoFiltrable, filtro: FiltroMovimientos): boolean {
  if (filtro === "todo") return true;
  if (filtro === "cajon") return e.efectivo;
  return e.clase === filtro;
}

export type OpcionVista = { valor: FiltroMovimientos; texto: string; cantidad: number; apartado?: string };

/**
 * Las opciones del combo «Ver», con cuántos hechos trae cada una: «Todo» siempre; «Mueve el cajón» justo después, bajo «Para cuadrar»,
 * porque cruza las clases y es la que se busca al contar el efectivo (al final quedaba bajo el pliegue de la lista, que mide 288 px:
 * auditoría al milímetro del 2026-12-21); y cada clase bajo «Por tipo», solo si hubo alguna en el turno (o si es la elegida, para que
 * la píldora nunca quede sin nombre).
 */
export function opcionesDeVista(eventos: readonly EventoFiltrable[], elegida: FiltroMovimientos = "todo"): OpcionVista[] {
  const cuenta = new Map<ClaseMovimiento, number>();
  for (const e of eventos) cuenta.set(e.clase, (cuenta.get(e.clase) ?? 0) + 1);
  const clases = CLASES_MOVIMIENTO.filter(({ clase }) => cuenta.has(clase) || clase === elegida).map(({ clase, texto }) => ({ valor: clase, texto, cantidad: cuenta.get(clase) ?? 0, apartado: "Por tipo" }));
  const enEfectivo = eventos.filter((e) => e.efectivo).length;
  const cajon: OpcionVista[] = enEfectivo > 0 || elegida === "cajon" ? [{ valor: "cajon", texto: "Mueve el cajón", cantidad: enEfectivo, apartado: "Para cuadrar" }] : [];
  return [{ valor: "todo", texto: "Todo", cantidad: eventos.length }, ...cajon, ...clases];
}

export function esFiltroMovimientos(x: unknown): x is FiltroMovimientos {
  return x === "todo" || x === "cajon" || CLASES_MOVIMIENTO.some((c) => c.clase === x);
}

/* ------------------------------------------------------------------
   Las ventas del turno
   ------------------------------------------------------------------ */

/**
 * Una venta de ESTA caja, como la pintan la lista del turno, el ritmo y el aviso de venta nueva. EL PROBLEMA (Felipe, 2026-12-21):
 * la lista salía de `fn_ventas_del_dia`, que trae las ventas de HOY de toda la sede; una caja abierta antes de la medianoche
 * perdía de la lista las ventas de ayer, aunque «Efectivo en el cajón» (`fn_calcular_esperado_caja`, por `caja_id`) sí las
 * suma. Ahora se leen por `caja_id`, como el cuadre.
 */
export type VentaDelTurno = {
  ventaId: string;
  /** El instante de la venta (timestamptz): ordena la lista y dice de qué día fue. */
  instante: string;
  /** «16:04», hora de Lima. */
  hora: string;
  vendedor: string | null;
  /** «efectivo + yape», como lo escribía `fn_ventas_del_dia` (los medios sin repetir, en orden alfabético). */
  metodosPago: string | null;
  /** Lo vendido: la suma de sus ítems, como en `fn_ventas_del_dia` (con el redondeo del efectivo dentro, ADR-0311). */
  total: number;
};

/** Lo que trae la lectura de una venta de la caja (`leerVentasDeCaja`): la venta con sus pagos y sus ítems embebidos. */
export type FilaVentaDeCaja = {
  id: string;
  created_at: string;
  asesora_id: string | null;
  usuario_id: string | null;
  venta_pagos: readonly { metodo: string }[] | null;
  venta_items: readonly { subtotal: number | string | null }[] | null;
};

/** Una fila de la base, leída como la lista la pinta. El vendedor es quien atendió (ADR-0161) o, si no se eligió, quien cobró. */
export function ventaDelTurno(f: FilaVentaDeCaja, nombreDe: (id: string) => string | null): VentaDelTurno {
  const medios = [...new Set((f.venta_pagos ?? []).map((p) => p.metodo))].sort();
  const centimos = (f.venta_items ?? []).reduce((a, i) => a + Math.round(Number(i.subtotal ?? 0) * 100), 0);
  const quien = f.asesora_id ?? f.usuario_id;
  return {
    ventaId: f.id,
    instante: f.created_at,
    hora: diaYHoraLima(f.created_at).hora,
    vendedor: quien ? nombreDe(quien) : null,
    metodosPago: medios.length ? medios.join(" + ") : null,
    total: centimos / 100,
  };
}

/** De qué día de Lima fue un instante, mirado desde hoy: «hoy», «ayer» o el día («19/10»), con su hora como se dice en el mostrador. */
function cuandoFue(instante: string, hoy: string): { que: "hoy" | "ayer" | "antes"; dia: string; hora: string } {
  const { dia, hora } = diaYHoraLima(instante);
  const delDia = diaLima(instante);
  return { que: delDia === hoy ? "hoy" : delDia === sumarDias(hoy, -1) ? "ayer" : "antes", dia, hora: hora12(hora) };
}

/**
 * Cuándo pasó algo del turno, como se lee en su fila: la hora sola si fue hoy («4:14 p. m.»); «Ayer 8:14 p. m.» o «19/10 8:14 p. m.» si
 * la caja viene de antes (sin el día, dos horas iguales de días distintos se leerían como una sola). La hora va siempre en 12 horas,
 * como en toda la pantalla de Caja (ADR-0785: antes convivían «16:04», «9h» y «09:48 a. m.»).
 */
export function horaEnElTurno(instante: string, hoy: string): string {
  const c = cuandoFue(instante, hoy);
  return c.que === "hoy" ? c.hora : `${c.que === "ayer" ? "Ayer" : c.dia} ${c.hora}`;
}

/** Desde cuándo está abierta la caja, para «Abrió …»: «9:48 a. m.», «ayer 9:48 a. m.» o «el 19/10 a las 9:48 a. m.». */
export function aperturaDicha(abiertaEn: string, hoy: string): string {
  const c = cuandoFue(abiertaEn, hoy);
  return c.que === "hoy" ? c.hora : c.que === "ayer" ? `ayer ${c.hora}` : `el ${c.dia} a las ${c.hora}`;
}

/** El título del aviso de una caja que pasó la noche sin cerrarse: dice de qué día viene, no cuántas horas suma. */
export function tituloTurnoLargo(abiertaEn: string, hoy: string): string {
  const c = cuandoFue(abiertaEn, hoy);
  return c.que === "hoy" ? "Esta caja lleva demasiadas horas abierta" : `Esta caja quedó abierta desde ${c.que === "ayer" ? "ayer" : `el ${c.dia}`}`;
}

/**
 * El título de una venta en la lista del turno: qué fue y con qué se pagó, en una frase («Venta con tarjeta», «Venta en efectivo»,
 * «Venta con efectivo y Yape»), sin «·» (ADR-0716). El redondeo no es un medio (ADR-0311) y el adelanto de una separación se llama así.
 */
export function tituloDeVenta(metodosPago: string | null): string {
  const medios = mediosDelTexto(metodosPago)
    .map((m) => m.trim().toLowerCase())
    .filter((m) => m && m !== "redondeo");
  if (medios.length === 0) return "Venta";
  if (medios.length === 1 && medios[0] === "efectivo") return "Venta en efectivo";
  return `Venta con ${listaDicha(medios.map((m) => (m === "anticipo" ? "adelanto" : medioEnFrase(m))))}`;
}

/**
 * El título de un cambio o una devolución en la lista del turno: qué fue y por dónde pasó la plata, en una frase («Devolución en
 * efectivo», «Cambio sin diferencia»). El monto, con su signo, ya dice si entró o salió.
 */
export function tituloPosventa(x: { tipo: "cambio" | "devolucion"; monto: number; metodo: string | null }): string {
  const medio = x.metodo ? listaDicha(mediosDelTexto(x.metodo).map(medioEnFrase)) : null; // un cambio partido: «efectivo y Yape» (ADR-0753)
  if (x.tipo === "devolucion") return x.monto === 0 ? "Devolución sin reembolso" : medio ? `Devolución en ${medio}` : "Devolución";
  return x.monto === 0 ? "Cambio sin diferencia" : medio ? `Cambio con diferencia en ${medio}` : "Cambio con diferencia";
}

/**
 * El filtro de «Movimientos del turno» es UNA sola elección: la vista (Todo, una clase o Mueve el cajón) y, solo dentro de
 * «Ventas», el medio de pago. Un gasto o una entrada del cajón no se pagó con tarjeta ni con Yape: «Gastos + Tarjeta»
 * sería siempre una lista vacía. Por eso el estado imposible no se puede armar: elegir un medio lleva a «Ventas»
 * y elegir otra vista suelta el medio (Norman: si la persona se equivoca, es del diseño).
 */
export type FiltroMov = { vista: FiltroMovimientos; metodo: MetodoRitmo | null };
export const FILTRO_MOV_INICIAL: FiltroMov = { vista: "todo", metodo: null };

export function elegirVista(vista: FiltroMovimientos): FiltroMov {
  return { vista, metodo: null };
}

/** El combo «Pago»: un medio lleva a «Ventas»; `null` («Todos») lo suelta y deja la vista como estaba. */
export function elegirMetodo(actual: FiltroMov, metodo: MetodoRitmo | null): FiltroMov {
  return { vista: metodo === null ? actual.vista : "venta", metodo };
}

/** ¿El evento pasa la vista y el medio? Una venta de pago mixto («efectivo + yape») pasa por cualquiera de sus medios. */
export function pasaFiltroMov(e: EventoFiltrable, f: FiltroMov): boolean {
  if (!pasaFiltroMovimiento(e, f.vista)) return false;
  return f.metodo === null || (e.clase === "venta" && (e.metodos ?? []).includes(f.metodo));
}

/** Los medios que sí se usaron en el turno, en el orden de siempre, con cuántas ventas pasaron por cada uno. Sin ventas, nada. */
export function metodosDelTurno(eventos: readonly EventoFiltrable[]): { clave: MetodoRitmo; ventas: number }[] {
  const cuenta = new Map<MetodoRitmo, number>();
  for (const e of eventos) {
    if (e.clase !== "venta") continue;
    for (const m of e.metodos ?? []) cuenta.set(m, (cuenta.get(m) ?? 0) + 1);
  }
  return ORDEN_METODOS.filter((m) => cuenta.has(m)).map((m) => ({ clave: m, ventas: cuenta.get(m)! }));
}

/* ------------------------------------------------------------------
   Cierres anteriores
   ------------------------------------------------------------------ */

/** Hasta cuánto de diferencia un cierre es «poco» (ámbar) y no «mal» (rojo). Decisión del spike, 2026-09-26. */
export const TOLERANCIA_CUADRE = 5;

export type ClaveCuadre = "ok" | "poco" | "mal";
export type Cuadre = { clave: ClaveCuadre; texto: string; diferencia: number };

/** Un cierre cuadró si la diferencia es menos de un céntimo; si no, faltó (negativa) o sobró (positiva). */
export function cuadreDe(diferencia: number): Cuadre {
  const d = redondear(diferencia);
  if (Math.abs(d) < 0.01) return { clave: "ok", texto: "Cuadró", diferencia: 0 };
  const texto = `${d > 0 ? "Sobró" : "Faltó"} S/\u00a0${Math.abs(d).toFixed(2)}`;
  return { clave: Math.abs(d) <= TOLERANCIA_CUADRE ? "poco" : "mal", texto, diferencia: d };
}

/** Cuántos de los cierres cuadraron y cuál fue el descuadre más grande (para la línea de resumen). */
export function resumenCuadres(cierres: readonly Pick<CierreCaja, "diferencia" | "cerradaEn" | "cerradaPorNombre">[]): {
  cuadraron: number;
  total: number;
  peor: { diferencia: number; cerradaEn: string; quien: string | null } | null;
} {
  let peor: { diferencia: number; cerradaEn: string; quien: string | null } | null = null;
  let cuadraron = 0;
  for (const c of cierres) {
    const q = cuadreDe(c.diferencia);
    if (q.clave === "ok") cuadraron++;
    else if (!peor || Math.abs(q.diferencia) > Math.abs(peor.diferencia)) peor = { diferencia: q.diferencia, cerradaEn: c.cerradaEn, quien: c.cerradaPorNombre };
  }
  return { cuadraron, total: cierres.length, peor };
}

export type ModoCierres = "ultimo" | "semaforo" | "tabla" | "grafico";
export const MODOS_CIERRES: readonly { clave: ModoCierres; etiqueta: string; corta: string; bajada: string }[] = [
  { clave: "ultimo", etiqueta: "Último cierre", corta: "Último", bajada: "Cómo quedó la caja que abriste hoy" },
  { clave: "semaforo", etiqueta: "Semáforo", corta: "Semáforo", bajada: "Un cuadro por turno · si cuadró o no" },
  { clave: "tabla", etiqueta: "Tabla de turnos", corta: "Tabla", bajada: "Los últimos turnos, la diferencia primero" },
  { clave: "grafico", etiqueta: "Gráfico", corta: "Gráfico", bajada: "Lo esperado al cerrar, un día por barra" },
];

/**
 * La vista que trae cada quien si no eligió otra: la colaboradora necesita saber cómo recibió la caja (el último
 * cierre); el líder busca si los descuadres se repiten (el semáforo). Decisión del 2026-09-26.
 */
export function modoCierresPredeterminado(esLider: boolean): ModoCierres {
  return esLider ? "semaforo" : "ultimo";
}

export function esModoCierres(x: unknown): x is ModoCierres {
  return typeof x === "string" && MODOS_CIERRES.some((m) => m.clave === x);
}

export type DiaCierres = { dia: string; esperado: number; peor: Cuadre };

/**
 * Un día por barra para el gráfico: si una sede cerró dos veces el mismo día (el historial viejo mostraba tres
 * «mar 22» seguidos), se suman los esperados y manda el peor cuadre del día. `dia` es YYYY-MM-DD de Lima.
 */
export function cierresPorDia(cierres: readonly { dia: string; montoCierreSistema: number; diferencia: number }[]): DiaCierres[] {
  const orden = { ok: 0, poco: 1, mal: 2 } as const;
  const porDia = new Map<string, DiaCierres>();
  for (const c of cierres) {
    const q = cuadreDe(c.diferencia);
    const previo = porDia.get(c.dia);
    if (!previo) porDia.set(c.dia, { dia: c.dia, esperado: c.montoCierreSistema, peor: q });
    else {
      previo.esperado = redondear(previo.esperado + c.montoCierreSistema);
      if (orden[q.clave] > orden[previo.peor.clave] || (q.clave === previo.peor.clave && Math.abs(q.diferencia) > Math.abs(previo.peor.diferencia))) previo.peor = q;
    }
  }
  return [...porDia.values()].sort((a, b) => a.dia.localeCompare(b.dia));
}

/* ------------------------------------------------------------------
   Tarjetas que se muestran («Tu caja muestra»)
   ------------------------------------------------------------------ */

export type TarjetaCaja = "pendientes" | "apartados" | "gastos" | "posventa";
export const TARJETAS_CAJA: readonly TarjetaCaja[] = ["pendientes", "apartados", "gastos", "posventa"];
/** Prendidas de entrada: las dos que piden hacer algo. */
export const TARJETAS_PREDETERMINADAS: readonly TarjetaCaja[] = ["pendientes", "apartados"];

/** Lo guardado en el aparato, limpio: solo claves conocidas y disponibles para esta cuenta. Sin nada guardado, lo predeterminado. */
export function tarjetasElegidas(guardado: unknown, disponibles: readonly TarjetaCaja[]): TarjetaCaja[] {
  const base = Array.isArray(guardado) ? (guardado as unknown[]) : TARJETAS_PREDETERMINADAS;
  return TARJETAS_CAJA.filter((t) => base.includes(t) && disponibles.includes(t));
}

export function sonLasPredeterminadas(elegidas: readonly TarjetaCaja[], disponibles: readonly TarjetaCaja[]): boolean {
  const pred = TARJETAS_PREDETERMINADAS.filter((t) => disponibles.includes(t));
  return pred.length === elegidas.length && pred.every((t) => elegidas.includes(t));
}

function redondear(n: number): number {
  return Math.round(n * 100) / 100;
}
