import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { exigirOpcional, exigir, leerTodas } from "@/lib/resultado";
import { getUbicaciones } from "@/lib/ubicaciones";
import { conSusNombres, type ConNombres } from "@/lib/nombres-de-personas";
import { inicioDeDiaLima, diaLima, horaDelDiaLima } from "@/lib/panel-serie";
import { leerPagos, type PagoDelDia } from "@/lib/caja-comparativa-reglas";
import { limitesDelMes, type FilaResumen } from "@/lib/historial-cierres-reglas";
import { ventaDelTurno, type VentaDelTurno } from "@/lib/caja-tablero-reglas";
import type { Mes } from "@/lib/facturacion-reglas";

// Caja/POS V2 (2026-09-12) — ver supabase/migrations/0008_caja_y_pagos.sql.
// `getTableroCaja` alimenta las cifras del TABLERO de Caja (ventas por método, entradas, salidas) desde
// `fn_resumen_caja` (ADR-0191), que toma los montos del cajón de `fn_calcular_esperado_caja` — la misma función de
// `fn_esperado_caja` (la vista previa del cierre) y `cerrar_caja` (ADR-0186). Las ventas anuladas no cuentan
// (`estado <> 'anulada'`): su dinero volvió a la clienta, así que ni está en el cajón ni es venta del día.
export type CajaAbierta = {
  id: string;
  ubicacionId: string;
  montoApertura: number;
  abiertaEn: string;
  abiertaPorNombre: string | null;
};

/**
 * Montos sueltos del tablero de Caja. No trae el total esperado en el cajón: ese número tiene un solo dueño,
 * `fn_calcular_esperado_caja` en la base (ADR-0186), para que la pantalla y el cierre nunca den cifras distintas.
 */
export type ResumenCaja = {
  ventasEfectivo: number;
  ventasOtros: number;
  /** Lo que no se cobró por redondear el efectivo al múltiplo de S/ 0.10, hacia abajo (ADR-0311). No es una forma de pago:
   *  no está en `ventasOtros` ni en `porMetodo`. `ventasEfectivo + ventasOtros + redondeo` es lo vendido (la suma de ítems). */
  redondeo: number;
  ingresos: number;
  egresos: number;
  /** Devoluciones aprobadas con reembolso en efectivo de ESTA caja (`devoluciones.
   *  caja_id`, fijado por `aprobar_devolucion` — 20260915180000). Solo efectivo:
   *  un reembolso por Yape/Plin/transferencia/tarjeta no toca el cajón físico. */
  reembolsosEfectivo: number;
  /** Diferencia neta en efectivo de los cambios de ESTA caja (`cambios.caja_id`,
   *  fijado por `registrar_cambio` — 20260915200000). Con signo: positiva si las
   *  clientas pagaron de más en total, negativa si se les devolvió más de lo que
   *  pagaron — igual que `cambios.diferencia`, que ya lo trae así. */
  cambiosEfectivo: number;
  /** Desglose de `ventasEfectivo + ventasOtros` por método real (efectivo/tarjeta/
   *  yape/plin/transferencia) — para el gráfico de dona del rediseño de Caja. Sale
   *  de la misma lectura (`fn_resumen_caja`), sin consulta extra. */
  porMetodo: { metodo: string; monto: number }[];
};

export type MovimientoCaja = {
  id: string;
  tipo: "ingreso" | "egreso";
  monto: number;
  motivo: string;
  nota: string | null;
  esAjuste: boolean;
  creadoEn: string;
  usuarioId: string | null;
  registradoPorNombre: string | null;
};

/** Una barra del gráfico de ventas por hora / sparkline de un KPI. */
export type PuntoHora = {
  /** 0-23, hora de Lima (la base la calcula con `America/Lima`, no con el reloj del servidor). */
  hora: number;
  efectivo: number;
  otros: number;
};

/** Serie horaria + distribución por método, para la dona y los gráficos del
 *  tablero de Caja. Separado de `ResumenCaja` a propósito: ese tipo existe
 *  para el conteo ciego (ADR-0042, montos ya sumados), esto es para dibujar,
 *  no para contar — mezclarlos ensuciaría el contrato del conteo ciego. */
export type SeriesVentasCaja = {
  porMetodo: Partial<Record<string, number>>;
  porHora: PuntoHora[];
};

/** La caja abierta antes de saber el nombre de quien la abrió: ese nombre vive en Dynamic y es otra ida a la base. */
export type CajaAbiertaSinNombre = Omit<CajaAbierta, "abiertaPorNombre"> & { abiertaPorId: string | null };

/**
 * La fila de la caja abierta de una sede. Va aparte del nombre de quien la abrió (ADR-0764): Caja necesita el `id` para pedir todo
 * lo demás, y antes esperaba dos idas a la base en fila (la caja y después el nombre) para recién empezar. `cache()`: la comparten
 * `getCajaAbierta` y la carga de Caja dentro de la misma petición.
 */
export const getCajaAbiertaSinNombre = cache(async (ubicacionId: string): Promise<CajaAbiertaSinNombre | null> => {
  const supabase = await createClient();
  const res = await supabase
    .from("cajas")
    .select("id, ubicacion_id, monto_apertura, abierta_en, abierta_por")
    .eq("ubicacion_id", ubicacionId)
    .eq("estado", "abierta")
    .maybeSingle();
  const fila = exigirOpcional(res, "la caja abierta de esta ubicación");
  if (!fila) return null;
  return { id: fila.id, ubicacionId: fila.ubicacion_id, montoApertura: Number(fila.monto_apertura), abiertaEn: fila.abierta_en, abiertaPorId: fila.abierta_por };
});

// `abierta_por` referencia public.personas (Dynamic) — PostgREST no
// embebe entre schemas, así que se resuelve aparte (ver
// fn_nombres_personas en 0009_integracion_dynamic.sql). `cache()`: el marco
// (el recordatorio de cierre) y Caja preguntan por la misma persona en la misma petición.
const nombreDeQuienAbrio = cache(async (personaId: string): Promise<string | null> => {
  const supabase = await createClient();
  const nombres = exigir(await supabase.rpc("fn_nombres_personas", { p_ids: [personaId] }), "quién abrió esta caja");
  return nombres[0]?.nombre ?? null;
});

/** La caja abierta con el nombre de quien la abrió. Sin ese nombre la caja no se dibuja (`exigir`), como siempre. */
export async function conQuienLaAbrio(caja: CajaAbiertaSinNombre): Promise<CajaAbierta> {
  const { abiertaPorId, ...resto } = caja;
  return { ...resto, abiertaPorNombre: abiertaPorId ? await nombreDeQuienAbrio(abiertaPorId) : null };
}

// `cache()`: el layout (recordatorio de cierre), Inicio, Caja, Vender, Cambios e Historial la piden en la MISMA petición; sin él
// eran dos idas a la base (la caja y quién la abrió) repetidas por pantalla. Ninguna acción de servidor la usa, así que nunca
// devuelve una caja vieja tras abrirla o cerrarla: una acción que lo haga y la vuelva a leer en la misma petición no debe usarla.
export const getCajaAbierta = cache(async (ubicacionId: string): Promise<CajaAbierta | null> => {
  const caja = await getCajaAbiertaSinNombre(ubicacionId);
  return caja ? conQuienLaAbrio(caja) : null;
});

/** Lo que devuelve `fn_resumen_caja` (ADR-0191). Los montos llegan como número o texto según PostgREST. */
type ResumenCajaDeLaBase = {
  ventas_efectivo: number | string;
  ventas_otros: number | string;
  /** Falta en una base anterior a `20261003111000_redondeo_lectores.sql`: sin esa clave no hay redondeo. */
  redondeo?: number | string | null;
  ingresos: number | string;
  egresos: number | string;
  reembolsos_efectivo: number | string;
  cambios_efectivo: number | string;
  esperado: number | string | null;
  por_metodo: Record<string, number | string>;
  por_hora: { hora: number; efectivo: number | string; otros: number | string }[];
};

/**
 * Las cifras y las series del tablero de Caja en UNA lectura (`fn_resumen_caja`, ADR-0191). La base toma los montos
 * del cajón de `fn_calcular_esperado_caja` —la misma fórmula del cierre, así pantalla y cierre no pueden dar cifras
 * distintas— y suma aparte el reparto por forma de pago y la serie por hora de Lima, sin ventas anuladas. Antes esto
 * eran dos funciones que traían todas las ventas y sus pagos (`.in("venta_id", [...])` con cada id en la URL) y
 * rehacían las cuentas en JS.
 */
export async function getTableroCaja(cajaId: string): Promise<{ resumen: ResumenCaja; series: SeriesVentasCaja; esperado: number | null }> {
  const supabase = await createClient();
  const t = exigir(await supabase.rpc("fn_resumen_caja", { p_caja_id: cajaId }), "el resumen de esta caja") as unknown as ResumenCajaDeLaBase;
  const porMetodo: Partial<Record<string, number>> = Object.fromEntries(Object.entries(t.por_metodo).map(([m, monto]) => [m, Number(monto)]));
  return {
    resumen: {
      ventasEfectivo: Number(t.ventas_efectivo),
      ventasOtros: Number(t.ventas_otros),
      redondeo: Number(t.redondeo ?? 0),
      ingresos: Number(t.ingresos),
      egresos: Number(t.egresos),
      reembolsosEfectivo: Number(t.reembolsos_efectivo),
      cambiosEfectivo: Number(t.cambios_efectivo),
      porMetodo: Object.entries(porMetodo).map(([metodo, monto]) => ({ metodo, monto: monto ?? 0 })),
    },
    series: {
      porMetodo,
      porHora: t.por_hora.map((p) => ({ hora: p.hora, efectivo: Number(p.efectivo), otros: Number(p.otros) })),
    },
    // «Efectivo en el cajón ahora»: el mismo número que `fn_esperado_caja` y `cerrar_caja` (un solo dueño, ADR-0186).
    // La base lo manda solo a quien puede gestionar la caja (`fn_puede_gestionar_caja`); a los demás, `null`.
    esperado: t.esperado === null || t.esperado === undefined ? null : Number(t.esperado),
  };
}

/**
 * Total vendido (todos los métodos) de esta ubicación entre el inicio del día de
 * Lima de hace 7 días y la misma hora de ese día — el comparativo "vs. mismo día de
 * la semana pasada" de la barra de meta. Ventana acotada a una hora (la del
 * caller, vía `horaDelDiaLima`) para no comparar un día completo contra lo que
 * llevamos hoy. Independiente de `getTableroCaja`: mira TODAS las ventas de la sede
 * ese día, no solo las de una caja puntual (una sede puede abrir/cerrar caja varias
 * veces en el día).
 */
export async function getVentasMismaHoraSemanaAnterior(ubicacionId: string, ahora = new Date()): Promise<number> {
  const supabase = await createClient();
  const hoyMs = ahora.getTime();
  const inicioDia = inicioDeDiaLima(diaLima(hoyMs) - 7);
  const finVentana = new Date(inicioDia.getTime() + horaDelDiaLima(hoyMs));

  // Los pagos van embebidos en la misma lectura: antes eran dos, la segunda con cada id de venta en la URL.
  const ventas = exigir(
    await supabase
      .from("ventas")
      .select("venta_pagos ( monto )")
      .eq("ubicacion_id", ubicacionId)
      .eq("estado", "completada")
      .gte("created_at", inicioDia.toISOString())
      .lt("created_at", finVentana.toISOString()),
    "las ventas de la sede la semana pasada"
  );
  return ventas.reduce((a, v) => a + v.venta_pagos.reduce((b, p) => b + Number(p.monto), 0), 0);
}

export type CierreCaja = {
  id: string;
  ubicacionId: string;
  ubicacionNombre: string;
  montoApertura: number;
  abiertaEn: string;
  abiertaPorNombre: string | null;
  montoCierreSistema: number;
  montoCierreReal: number;
  diferencia: number;
  cerradaEn: string;
  cerradaPorNombre: string | null;
  nota: string | null;
  /** Dato ficticio de prueba (D-54, ADR-0159): solo llega con `incluirPrueba`. */
  esPrueba: boolean;
  /** Lo que quedó en el cajón al cerrar (ADR-0186). `null` en cierres anteriores a ADR-0186. */
  montoFondo: number | null;
  /** El fondo que regía ese día (ADR-0195 F1). Si `montoFondo` es menor, se dejó menos: el cierre no se bloqueó. */
  fondoRequerido: number | null;
  /** A dónde fue el resto del efectivo contado (ADR-0186). Vacío si todo quedó en el cajón. */
  traslados: TrasladoCaja[];
  /** Con qué monto debió abrir según el cierre anterior, y por qué abrió con otro (ADR-0186). */
  aperturaEsperada: number | null;
  motivoDiferenciaApertura: string | null;
};

export type TrasladoCaja = { destino: string; monto: number; referencia: string | null };

/** Columnas y tabla de ADR-0186: si la migración aún no está pegada, la pantalla sigue sin ellas. */
const TABLA_INEXISTENTE = "42P01";

type ExtrasDeCierre = { fondo: number | null; fondoRequerido: number | null; esperada: number | null; motivo: string | null; traslados: TrasladoCaja[] };

/**
 * Lo de ADR-0186 de cada caja (fondo, apertura esperada, motivo y traslados), pedido aparte y tolerante. Es el CAMINO DE ANTES:
 * desde ADR-0764 todo eso viaja en la misma consulta que el cierre (`COLUMNAS.todo`) y aquí solo se llega si la base todavía no
 * tiene esas columnas o esa tabla; entonces el historial y la pantalla de Caja siguen funcionando con lo de siempre.
 */
async function getExtrasAdr0182(ids: string[]) {
  const vacio = new Map<string, ExtrasDeCierre>();
  if (ids.length === 0) return vacio;
  const supabase = await createClient();
  const [cajasRes, trasladosRes, requeridoRes] = await Promise.all([
    supabase.from("cajas").select("id, monto_fondo, monto_apertura_esperado, motivo_diferencia_apertura").in("id", ids),
    supabase.from("caja_traslados").select("caja_id, destino, monto, referencia").in("caja_id", ids).order("creado_en"),
    // El fondo que regía al cerrar (ADR-0195 F1, 20260924210000). Aparte y tolerado: sin esa migración, el historial
    // sigue igual que antes y solo no dice si se dejó menos del fondo.
    (supabase.from("cajas") as unknown as { select: (c: string) => { in: (col: string, v: string[]) => PromiseLike<{ data: { id: string; fondo_requerido: number | string | null }[] | null; error: { code?: string } | null }> } })
      .select("id, fondo_requerido")
      .in("id", ids),
  ]);
  const requerido = new Map(
    requeridoRes.error ? [] : (requeridoRes.data ?? []).map((r) => [r.id, r.fondo_requerido === null ? null : Number(r.fondo_requerido)] as const),
  );
  const faltaMigracion = (code?: string) => code === COLUMNA_INEXISTENTE || code === TABLA_INEXISTENTE;
  if (faltaMigracion(cajasRes.error?.code) || faltaMigracion(trasladosRes.error?.code)) return vacio;
  const filas = exigir(cajasRes, "el fondo de cada cierre");
  const traslados = exigir(trasladosRes, "los traslados de cada cierre");
  for (const f of filas) {
    vacio.set(f.id, {
      fondo: f.monto_fondo === null ? null : Number(f.monto_fondo),
      fondoRequerido: requerido.get(f.id) ?? null,
      esperada: f.monto_apertura_esperado === null ? null : Number(f.monto_apertura_esperado),
      motivo: f.motivo_diferencia_apertura,
      traslados: traslados
        .filter((t) => t.caja_id === f.id)
        .map((t) => ({ destino: t.destino, monto: Number(t.monto), referencia: t.referencia })),
    });
  }
  return vacio;
}

// `42703` = undefined_column: la migración de `es_prueba` (D-54, ADR-0159) es aditiva y puede
// tardar en pegarse en producción — mismo reintento que `ventas-historial.ts` y
// `getStockPorUbicacion` (`inventario-v2.ts`), para que desplegar la web antes que la migración
// no tumbe todo el historial de cierres, solo el filtro nuevo.
const COLUMNA_INEXISTENTE = "42703";

/**
 * Historial de cajas ya cerradas, más recientes primero. Sin filtro de ubicación a
 * propósito — mismo criterio que las ventas del día (`fn_ventas_del_dia`): mientras "control
 * total temporal" (0012_control_total_temporal.sql) siga vigente, cualquiera puede
 * operar cualquier sede y `cajas_select` ya deja ver todas; filtrar acá sería una
 * frontera que la base no hace cumplir. Cada fila lleva el nombre de la sede para
 * que se lea igual de claro.
 *
 * `incluirPrueba` (D-54, ADR-0159): apagado por defecto, las cajas `es_prueba` no se piden.
 */
type FilaCaja = {
  id: string;
  ubicacion_id: string;
  monto_apertura: number;
  abierta_en: string;
  abierta_por: string | null;
  monto_cierre_sistema: number;
  monto_cierre_real: number;
  diferencia: number;
  cerrada_en: string | null;
  cerrada_por: string | null;
  nota: string | null;
  es_prueba?: boolean;
  // Solo con `COLUMNAS.todo` (ADR-0764): lo de ADR-0186 y el fondo que regía (ADR-0195 F1), en la misma fila.
  monto_fondo?: number | string | null;
  monto_apertura_esperado?: number | string | null;
  motivo_diferencia_apertura?: string | null;
  fondo_requerido?: number | string | null;
  caja_traslados?: { destino: string; monto: number | string; referencia: string | null }[] | null;
};

const CAMPOS_CIERRE = "id, ubicacion_id, monto_apertura, abierta_en, abierta_por, monto_cierre_sistema, monto_cierre_real, diferencia, cerrada_en, cerrada_por, nota";

/**
 * Qué se pide de cada cierre (ADR-0764). `todo` es el camino normal: el cierre con su fondo, su apertura esperada, el fondo que regía y
 * a dónde fue el resto del efectivo (`caja_traslados`, embebida por su llave a `cajas`, en el orden en que se registraron), en UNA
 * consulta. Antes eran cuatro: el cierre, y después tres más con cada id en la URL (dos de ellas a `cajas` otra vez). Las mismas filas
 * con las mismas políticas (`cajas_select`, `caja_traslados_select`): solo cambia que viajan juntas.
 * `conPrueba` y `minimo` son los caminos de una base que todavía no tiene todas esas migraciones (ver `leerCierres`).
 */
type Alcance = "todo" | "conPrueba" | "minimo";
const COLUMNAS: Record<Alcance, string> = {
  todo: `${CAMPOS_CIERRE}, es_prueba, monto_fondo, monto_apertura_esperado, motivo_diferencia_apertura, fondo_requerido, caja_traslados ( destino, monto, referencia, creado_en )`,
  conPrueba: `${CAMPOS_CIERRE}, es_prueba`,
  minimo: CAMPOS_CIERRE,
};
/** El orden de los traslados embebidos: el mismo `order("creado_en")` de la lectura de antes, ahora dentro de cada cierre. */
const ORDEN_TRASLADOS = { referencedTable: "caja_traslados" } as const;

/** Lo que dice PostgREST cuando el `select` nombra algo que esa base todavía no tiene: una columna, una tabla, o la relación embebida. */
const FALTA_EN_LA_BASE: ReadonlySet<string> = new Set([COLUMNA_INEXISTENTE, TABLA_INEXISTENTE, "PGRST200"]);

type RespuestaCierres = { data: unknown; error: { message: string; code?: string } | null };

/**
 * Pide los cierres con todo lo suyo. Si esa consulta falla, vuelve EXACTAMENTE al camino de antes: el cierre con `es_prueba`, sin
 * ella si tampoco está, y lo de ADR-0186 aparte y tolerado (`getExtrasAdr0182`). Lo esperable es que falle porque la base todavía no
 * tiene una columna o la tabla de traslados (la web publicada antes que una migración: principio 9), pero se vuelve con CUALQUIER
 * error: el camino de antes está probado en producción y la consulta junta no puede ser la razón de que Caja no abra. Si el error no
 * era de esos, se deja en el registro (si no, nadie se enteraría de que se volvió a leer en cuatro consultas). Y si la base de verdad
 * no responde, el camino de antes falla igual y quien llama lo exige, como siempre.
 */
async function leerCierres<R extends RespuestaCierres>(pedir: (alcance: Alcance) => PromiseLike<R>): Promise<{ res: R; enLaFila: boolean }> {
  const completa = await pedir("todo");
  if (!completa.error) return { res: completa, enLaFila: true };
  if (!FALTA_EN_LA_BASE.has(completa.error.code ?? "")) console.error("Los cierres de caja no se pudieron leer en una sola consulta; se leen como antes:", completa.error.message);
  let res = await pedir("conPrueba");
  if (res.error?.code === COLUMNA_INEXISTENTE) res = await pedir("minimo");
  return { res, enLaFila: false };
}

const numeroONada = (v: number | string | null | undefined): number | null => (v === null || v === undefined ? null : Number(v));

/** Lo de ADR-0186 de cada cierre, leído de su propia fila (`COLUMNAS.todo`): lo mismo que arma `getExtrasAdr0182`, sin otra consulta. */
function extrasDeLasFilas(filas: FilaCaja[]): Map<string, ExtrasDeCierre> {
  return new Map(
    filas.map((f) => [
      f.id,
      {
        fondo: numeroONada(f.monto_fondo),
        fondoRequerido: numeroONada(f.fondo_requerido),
        esperada: numeroONada(f.monto_apertura_esperado),
        motivo: f.motivo_diferencia_apertura ?? null,
        traslados: (f.caja_traslados ?? []).map((t) => ({ destino: t.destino, monto: Number(t.monto), referencia: t.referencia })),
      },
    ]),
  );
}

/**
 * Sedes y lo de ADR-0186: lo que una fila de `cajas` necesita para mostrarse, a falta de los nombres de quien abrió y cerró.
 * Sin esos nombres el historial no se dibuja (`exigir`), como siempre; solo que ahora los puede traer quien junta varias lecturas.
 */
async function cierresSinNombres(filas: FilaCaja[], enLaFila: boolean): Promise<ConNombres<CierreCaja[]>> {
  const ubicaciones = await getUbicaciones();
  const nombreUbicacion = new Map(ubicaciones.map((u) => [u.id, u.nombre]));
  const extras = enLaFila ? extrasDeLasFilas(filas) : await getExtrasAdr0182(filas.map((f) => f.id));

  // `abierta_por`/`cerrada_por` referencian public.personas (Dynamic) — mismo motivo
  // que en getCajaAbierta(): PostgREST no embebe entre schemas, se resuelve aparte.
  const idsPersonas = Array.from(
    new Set(filas.flatMap((f) => [f.abierta_por, f.cerrada_por]).filter((v): v is string => v !== null))
  );
  return {
    ids: idsPersonas,
    armar: (nombres) => {
      const nombresPersonas = idsPersonas.length === 0 ? [] : exigir(nombres, "quién abrió o cerró cada caja");
      const nombrePersona = new Map(nombresPersonas.map((n) => [n.id, n.nombre]));
      return filas.map((f) => ({
        id: f.id,
        ubicacionId: f.ubicacion_id,
        ubicacionNombre: nombreUbicacion.get(f.ubicacion_id) ?? "—",
        montoApertura: Number(f.monto_apertura),
        abiertaEn: f.abierta_en,
        abiertaPorNombre: f.abierta_por ? (nombrePersona.get(f.abierta_por) ?? null) : null,
        montoCierreSistema: Number(f.monto_cierre_sistema),
        montoCierreReal: Number(f.monto_cierre_real),
        diferencia: Number(f.diferencia),
        cerradaEn: f.cerrada_en ?? "",
        cerradaPorNombre: f.cerrada_por ? (nombrePersona.get(f.cerrada_por) ?? null) : null,
        nota: f.nota,
        esPrueba: f.es_prueba === true,
        montoFondo: extras.get(f.id)?.fondo ?? null,
        fondoRequerido: extras.get(f.id)?.fondoRequerido ?? null,
        traslados: extras.get(f.id)?.traslados ?? [],
        aperturaEsperada: extras.get(f.id)?.esperada ?? null,
        motivoDiferenciaApertura: extras.get(f.id)?.motivo ?? null,
      }));
    },
  };
}

/** Lo mismo con sus nombres ya puestos: para quien lee los cierres solos (el historial, el modal por mes, Vender). */
async function completarCierres(filas: FilaCaja[], enLaFila: boolean): Promise<CierreCaja[]> {
  return conSusNombres(await cierresSinNombres(filas, enLaFila));
}

/**
 * El historial, a falta de los nombres de quien abrió y cerró cada caja: para la pantalla de Caja, que pregunta todos sus nombres
 * de una vez (`conLosMismosNombres`). Quien solo quiere el historial usa `getHistorialCierres`.
 */
export async function leerHistorialCierres(limite = 60, incluirPrueba = false, ubicacionId?: string): Promise<ConNombres<CierreCaja[]>> {
  const supabase = await createClient();
  const pedir = (alcance: Alcance) => {
    let q = supabase.from("cajas").select(COLUMNAS[alcance]).eq("estado", "cerrada");
    if (ubicacionId) q = q.eq("ubicacion_id", ubicacionId);
    if (alcance !== "minimo" && !incluirPrueba) q = q.eq("es_prueba", false);
    q = q.order("cerrada_en", { ascending: false });
    if (alcance === "todo") q = q.order("creado_en", ORDEN_TRASLADOS);
    return q.limit(limite);
  };
  const { res, enLaFila } = await leerCierres(pedir);
  const filas = exigir(res, "el historial de cierres de caja") as unknown as FilaCaja[];
  return cierresSinNombres(filas, enLaFila);
}

export async function getHistorialCierres(limite = 60, incluirPrueba = false, ubicacionId?: string): Promise<CierreCaja[]> {
  return conSusNombres(await leerHistorialCierres(limite, incluirPrueba, ubicacionId));
}

/**
 * Los cierres de UNA sede en UN mes de Lima, los más recientes primero, sin los de prueba: lo que muestra el modal
 * «Historial de cierres» al elegir un mes (Felipe 2026-10-12). Son a lo sumo un par por día, así que entran en una
 * sola lectura; el tope de 200 solo protege de un dato raro.
 */
export async function getCierresDelMes(ubicacionId: string, mes: Mes): Promise<CierreCaja[]> {
  const supabase = await createClient();
  const { desde, hasta } = limitesDelMes(mes);
  const pedir = (alcance: Alcance) => {
    let q = supabase
      .from("cajas")
      .select(COLUMNAS[alcance])
      .eq("estado", "cerrada")
      .eq("ubicacion_id", ubicacionId)
      .gte("cerrada_en", desde)
      .lt("cerrada_en", hasta);
    if (alcance !== "minimo") q = q.eq("es_prueba", false);
    q = q.order("cerrada_en", { ascending: false });
    if (alcance === "todo") q = q.order("creado_en", ORDEN_TRASLADOS);
    return q.limit(200);
  };
  const { res, enLaFila } = await leerCierres(pedir);
  const filas = exigir(res, "los cierres del mes") as unknown as FilaCaja[];
  return completarCierres(filas, enLaFila);
}

export type FiltroCierres = { ubicacionId?: string; soloConDiferencia?: boolean; incluirPrueba?: boolean };

/** Menos de un céntimo es «cuadró» (`estadoCierre`): la base lo filtra con el mismo umbral. */
const CON_DIFERENCIA = "diferencia.gte.0.01,diferencia.lte.-0.01";

/**
 * Una página del historial (/caja/historial). Paginado por número con `count` exacto: son unas pocas cajas por sede
 * y día (3 tiendas ≈ 1.100 al año), así que contar es barato y deja ir a una página concreta. Las cifras de arriba no
 * salen de aquí sino de `getResumenCierres`, que mira todo el filtro y no solo la página.
 */
export async function getCierresPagina(filtro: FiltroCierres, pagina: number, porPagina: number): Promise<{ cierres: CierreCaja[]; total: number }> {
  const supabase = await createClient();
  const desde = (pagina - 1) * porPagina;
  const pedir = (alcance: Alcance) => {
    let q = supabase.from("cajas").select(COLUMNAS[alcance], { count: "exact" }).eq("estado", "cerrada");
    if (filtro.ubicacionId) q = q.eq("ubicacion_id", filtro.ubicacionId);
    if (filtro.soloConDiferencia) q = q.or(CON_DIFERENCIA);
    if (alcance !== "minimo" && !filtro.incluirPrueba) q = q.eq("es_prueba", false);
    q = q.order("cerrada_en", { ascending: false }).order("id");
    if (alcance === "todo") q = q.order("creado_en", ORDEN_TRASLADOS);
    return q.range(desde, desde + porPagina - 1);
  };
  const { res, enLaFila } = await leerCierres(pedir);
  const filas = exigir(res, "el historial de cierres de caja") as unknown as FilaCaja[];
  return { cierres: await completarCierres(filas, enLaFila), total: res.count ?? filas.length };
}

/**
 * Lo mínimo de TODOS los cierres (sede, diferencia, cuándo) para las cifras y los números de las píldoras. Tres
 * columnas por fila: aun con años de historia son unos KB. Sin el filtro «solo con diferencia» a propósito: las cifras
 * cuentan también los que cuadraron.
 */
export async function getResumenCierres(filtro: Omit<FiltroCierres, "soloConDiferencia">): Promise<FilaResumen[]> {
  const supabase = await createClient();
  // PostgREST corta cada respuesta en 1.000 filas: se lee por tramos para que la cifra no se quede corta en silencio.
  const TRAMO = 1000;
  const pedir = (conPrueba: boolean, desde: number) => {
    let q = supabase.from("cajas").select("id, ubicacion_id, diferencia, cerrada_en").eq("estado", "cerrada");
    if (filtro.ubicacionId) q = q.eq("ubicacion_id", filtro.ubicacionId);
    if (conPrueba && !filtro.incluirPrueba) q = q.eq("es_prueba", false);
    return q.order("cerrada_en", { ascending: false }).order("id").range(desde, desde + TRAMO - 1);
  };
  const salida: FilaResumen[] = [];
  let conPrueba = true;
  for (let desde = 0; ; desde += TRAMO) {
    let res = await pedir(conPrueba, desde);
    if (res.error?.code === COLUMNA_INEXISTENTE) {
      conPrueba = false;
      res = await pedir(false, desde);
    }
    const filas = exigir(res, "el resumen de cierres de caja") as unknown as { ubicacion_id: string; diferencia: number; cerrada_en: string | null }[];
    for (const f of filas) salida.push({ ubicacionId: f.ubicacion_id, diferencia: Number(f.diferencia), cerradaEn: f.cerrada_en ?? "" });
    if (filas.length < TRAMO) return salida;
  }
}

/** El último cierre real de la sede (sin datos de prueba), para mostrarlo con la caja cerrada y verificar la apertura. */
export async function getUltimoCierre(ubicacionId: string): Promise<CierreCaja | null> {
  return (await getHistorialCierres(1, false, ubicacionId))[0] ?? null;
}

export type AperturaPorRevisar = {
  cajaId: string;
  ubicacionNombre: string;
  abiertaEn: string;
  abiertaPorNombre: string | null;
  esperado: number;
  montoApertura: number;
  motivo: string;
};

/**
 * Aperturas que no coincidieron con el último cierre y que ningún líder marcó todavía como revisadas (ADR-0186).
 * `abrir_caja` solo guarda el motivo cuando hay diferencia, así que «tiene motivo» = «tuvo diferencia». Total: si no
 * se pudo leer (o la migración no está pegada) devuelve `null`, y quien la muestra dice que no pudo leerla.
 */
export async function getAperturasPorRevisar(): Promise<AperturaPorRevisar[] | null> {
  const supabase = await createClient();
  // Sin tope de 50: las aperturas con diferencia son plata sin revisar, y con un tope se escondían las más viejas (las que más llevan sin revisión)
  // sin decir «y N más». Por páginas, que PostgREST corta en 1.000; `id` desempata el orden.
  const res = await leerTodas((desde, hasta) =>
    supabase
      .from("cajas")
      .select("id, ubicacion_id, abierta_en, abierta_por, monto_apertura, monto_apertura_esperado, motivo_diferencia_apertura")
      .not("motivo_diferencia_apertura", "is", null)
      .is("apertura_revisada_en", null)
      .eq("es_prueba", false)
      .order("abierta_en", { ascending: false })
      .order("id")
      .range(desde, hasta),
  );
  if (res.error || !res.data) return null;
  const filas = res.data;
  if (filas.length === 0) return [];
  const [ubicaciones, nombres] = await Promise.all([
    getUbicaciones(),
    supabase.rpc("fn_nombres_personas", {
      p_ids: Array.from(new Set(filas.map((f) => f.abierta_por).filter((v): v is string => v !== null))),
    }),
  ]);
  const nombreUbicacion = new Map(ubicaciones.map((u) => [u.id, u.nombre]));
  const nombrePersona = new Map((nombres.data ?? []).map((n) => [n.id, n.nombre]));
  return filas.map((f) => ({
    cajaId: f.id,
    ubicacionNombre: nombreUbicacion.get(f.ubicacion_id) ?? "—",
    abiertaEn: f.abierta_en,
    abiertaPorNombre: f.abierta_por ? (nombrePersona.get(f.abierta_por) ?? null) : null,
    esperado: Number(f.monto_apertura_esperado),
    montoApertura: Number(f.monto_apertura),
    motivo: f.motivo_diferencia_apertura ?? "",
  }));
}

/**
 * Los movimientos manuales de una caja, a falta de los nombres de quienes los registraron: para la pantalla de Caja, que pregunta
 * todos sus nombres de una vez (`conLosMismosNombres`). Sin esos nombres la lista no se dibuja (`exigir`), como siempre.
 */
export async function leerMovimientosCaja(cajaId: string): Promise<ConNombres<MovimientoCaja[]>> {
  const supabase = await createClient();
  const filas = exigir(
    await supabase
      .from("caja_movimientos")
      .select("id, tipo, monto, motivo, nota, es_ajuste, created_at, usuario_id")
      .eq("caja_id", cajaId)
      .order("created_at", { ascending: false }),
    "los movimientos de caja"
  );

  // `usuario_id` referencia public.personas (Dynamic) — mismo motivo que en
  // getCajaAbierta(): PostgREST no embebe entre schemas, se resuelve aparte.
  const idsUsuarios = Array.from(new Set(filas.map((m) => m.usuario_id).filter((v): v is string => v !== null)));
  return {
    ids: idsUsuarios,
    armar: (nombres) => {
      const nombresUsuarios = idsUsuarios.length === 0 ? [] : exigir(nombres, "quién registró cada movimiento");
      const nombrePorId = new Map(nombresUsuarios.map((n) => [n.id, n.nombre]));
      return filas.map((m) => ({
        id: m.id,
        tipo: m.tipo as "ingreso" | "egreso",
        monto: Number(m.monto),
        motivo: m.motivo,
        nota: m.nota,
        esAjuste: m.es_ajuste,
        creadoEn: m.created_at,
        usuarioId: m.usuario_id,
        registradoPorNombre: m.usuario_id ? (nombrePorId.get(m.usuario_id) ?? null) : null,
      }));
    },
  };
}

export async function getMovimientosCaja(cajaId: string): Promise<MovimientoCaja[]> {
  return conSusNombres(await leerMovimientosCaja(cajaId));
}


/**
 * Las ventas completadas de ESTA caja, de la más nueva a la más vieja, con sus pagos y sus ítems en una sola consulta (embebidos:
 * sin `.in("venta_id", [...])` con cada id en la URL). Es el mismo conjunto que suma el cuadre (`fn_calcular_esperado_caja`, por
 * `caja_id`), así que una caja abierta antes de la medianoche lista también las ventas de ayer, que `fn_ventas_del_dia` no trae.
 * Lo lee quien opera la sede (`ventas_select`, `venta_pagos_select`, `venta_items_select`: líder, o la sede de la cuenta), lo mismo
 * que ve `fn_ventas_del_dia`. Usa `ventas_caja_idx`.
 *
 * `null` si la base no responde: la pantalla vuelve a las ventas de hoy y lo avisa (principio 9). Si solo fallan los nombres, la
 * venta sale igual, sin vendedor: el monto y el medio son lo que importa para cuadrar.
 *
 * Llega a falta de los nombres de quien vendió (ADR-0764): Caja los pregunta junto con los demás (`conLosMismosNombres`).
 */
export async function leerVentasDeCaja(cajaId: string): Promise<ConNombres<VentaDelTurno[] | null>> {
  const supabase = await createClient();
  const { data: filas, error } = await leerTodas(
    (desde, hasta) =>
      supabase
        .from("ventas")
        .select("id, created_at, asesora_id, usuario_id, venta_pagos ( metodo ), venta_items ( subtotal )")
        .eq("caja_id", cajaId)
        .eq("estado", "completada")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(desde, hasta),
    { enParalelo: 1 },
  );
  if (error || !filas) return { ids: [], armar: () => null };
  const ids = [...new Set(filas.map((v) => v.asesora_id ?? v.usuario_id).filter((v): v is string => v !== null))];
  return {
    ids,
    armar: (nombres) => {
      const nombrePorId = new Map((nombres.data ?? []).map((n) => [n.id, n.nombre]));
      return filas.map((f) => ventaDelTurno(f, (id) => nombrePorId.get(id) ?? null));
    },
  };
}

/**
 * Los pagos de las ventas de una sede en un día de Lima (`fn_comparativa_caja`, ADR-0319), para comparar hoy contra ayer.
 * `null` si la base todavía no tiene la función o falla: la pantalla de Caja vuelve entonces a su diseño anterior, nunca se cae.
 */
export async function getPagosDelDia(ubicacionId: string, dia: string): Promise<PagoDelDia[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("fn_comparativa_caja" as never, { p_ubicacion_id: ubicacionId, p_dia: dia } as never);
  if (error) return null;
  return leerPagos(data);
}

/** «2026-10-03» → «2026-10-02». Sobre el texto de la fecha de Lima: sin zonas horarias de por medio. */
export function diaAnterior(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
