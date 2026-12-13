import { fechaCorta, textoMes } from "./gastos-reglas";
import { diaLima } from "./fechas-lima";

// Finanzas ▸ Cierre de mes (ADR-0195 F9, ADR-0198): lógica PURA de la pantalla. La base decide qué está cerrado, qué
// chequeos aplican a cada unidad y si pasan (`fn_cierre_panel`, 20260925180000); aquí solo se leen y se ponen en palabras,
// y se arma el enlace a donde se arregla cada cosa. Sin React ni Supabase: se prueba en cierre-reglas.test.ts.

export type Alcance = "ubicacion" | "empresa" | "consolidado";
export type EstadoPeriodo = "abierto" | "cerrado" | "reabierto";
export type ClaveChequeo =
  | "cajas"
  | "egresos"
  | "regularizar"
  | "fijos"
  | "conciliacion"
  | "planilla"
  | "sin_costo"
  | "cerrada_sin_prenda"
  // ADR-0742: diferencias de dinero anotadas en el mes y sin resolver. Solo avisa; la base lo manda solo cuando hay.
  | "dinero_por_explicar"
  // Los cuatro pendientes por sede: avisan hasta el corte de Finanzas (`parametros_finanzas`) y frenan el cierre desde él.
  | "envios_con_diferencia"
  | "conteos_abiertos"
  | "sobrantes_traslado"
  | "facturas_sin_recibir"
  // Tarea 7 de «Las 36» (Felipe 2026-11-05): los dos primeros frenan como los pendientes por sede; los otros tres solo avisan, en «De la empresa».
  | "envios_abiertos"
  | "comprobantes_sin_aceptar"
  | "papeles_por_completar"
  | "gastos_por_revisar"
  | "arranque"
  | "diario"
  | "huella"
  // La propuesta del SIRE contra el ERP (ADR-0601): la arma la web con el cruce de «Comparar con SUNAT», no la base. Solo avisa.
  | "sire";

/** Un chequeo tal como lo mide la base: si pasa, si bloquea el cierre y los datos para decir qué falta. */
export type Chequeo = { clave: ClaveChequeo | string; ok: boolean; bloquea: boolean; datos: Record<string, unknown> };

export type Cierre = {
  id: string;
  version: number;
  cerradoEn: string;
  cerradoPor: string;
  huella: string;
  lineas: number;
  reabiertoEn: string | null;
  reabiertoPor: string | null;
  motivoReapertura: string | null;
  avisos: Chequeo[];
};

export type Unidad = {
  /** El id de la ubicación, «empresa» o «consolidado»: sirve de llave y de `?u=`. */
  clave: string;
  alcance: Alcance;
  ubicacionId: string | null;
  nombre: string;
  tipo: string;
  estado: EstadoPeriodo;
  /** El cierre vigente o, si se reabrió, el último (con su reapertura). */
  cierre: Cierre | null;
  chequeos: Chequeo[];
  /** Chequeos que no pasan y bloquean el cierre (en el consolidado: unidades sin cerrar). */
  bloqueantes: number;
  /** Chequeos que no pasan pero solo avisan. */
  avisos: number;
};

export type EventoCierre = {
  alcance: Alcance;
  ubicacionId: string | null;
  version: number;
  cerradoEn: string;
  cerradoPor: string;
  huella: string;
  lineas: number;
  reabiertoEn: string | null;
  reabiertoPor: string | null;
  motivoReapertura: string | null;
  /** Con qué avisos se cerró esta versión (`periodo_cierres.avisos`). */
  avisos: Chequeo[];
};

export type MesCierre = { mes: string; cerradas: number; consolidado: boolean };

export type PanelCierre = {
  mes: string;
  mesActual: string;
  unidades: Unidad[];
  consolidado: Unidad;
  historia: EventoCierre[];
  meses: MesCierre[];
};

// ---- Lo que devuelve la base → tipos de la pantalla ---------------------------------------------------------------------

type Fila = Record<string, unknown>;
const texto = (v: unknown): string => (v == null ? "" : String(v));
const textoONulo = (v: unknown): string | null => (v == null || v === "" ? null : String(v));
const numero = (v: unknown): number => (v == null || v === "" ? 0 : Number(v));

function leerChequeo(c: Fila): Chequeo {
  return { clave: texto(c.clave), ok: c.ok === true, bloquea: c.bloquea === true, datos: (c.datos as Record<string, unknown>) ?? {} };
}

function leerCierre(c: unknown): Cierre | null {
  if (!c || typeof c !== "object") return null;
  const f = c as Fila;
  return {
    id: texto(f.id),
    version: numero(f.version),
    cerradoEn: texto(f.cerrado_en),
    cerradoPor: texto(f.cerrado_por),
    huella: texto(f.huella),
    lineas: numero(f.lineas),
    reabiertoEn: textoONulo(f.reabierto_en),
    reabiertoPor: textoONulo(f.reabierto_por),
    motivoReapertura: textoONulo(f.motivo_reapertura),
    avisos: Array.isArray(f.avisos) ? (f.avisos as Fila[]).map(leerChequeo) : [],
  };
}

export const claveUnidad = (alcance: Alcance, ubicacionId: string | null): string => ubicacionId ?? alcance;

function leerUnidad(u: Fila): Unidad {
  const alcance = texto(u.alcance) as Alcance;
  const ubicacionId = textoONulo(u.ubicacion_id);
  const estado = texto(u.estado);
  return {
    clave: claveUnidad(alcance, ubicacionId),
    alcance,
    ubicacionId,
    nombre: texto(u.nombre),
    tipo: texto(u.tipo),
    estado: estado === "cerrado" || estado === "reabierto" ? estado : "abierto",
    cierre: leerCierre(u.cierre),
    chequeos: Array.isArray(u.chequeos) ? (u.chequeos as Fila[]).map(leerChequeo) : [],
    bloqueantes: numero(u.bloqueantes),
    avisos: numero(u.avisos),
  };
}

/** `fn_cierre_panel` → la pantalla. `null` si la respuesta no tiene la forma esperada. */
export function leerPanelCierre(data: unknown): PanelCierre | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Fila;
  const todas = Array.isArray(d.unidades) ? (d.unidades as Fila[]).map(leerUnidad) : [];
  const consolidado = todas.find((u) => u.alcance === "consolidado");
  if (!consolidado || typeof d.mes !== "string") return null;
  return {
    mes: d.mes,
    mesActual: texto(d.mes_actual),
    unidades: todas.filter((u) => u.alcance !== "consolidado"),
    consolidado,
    historia: Array.isArray(d.historia)
      ? (d.historia as Fila[]).map((h) => ({
          alcance: texto(h.alcance) as Alcance,
          ubicacionId: textoONulo(h.ubicacion_id),
          version: numero(h.version),
          cerradoEn: texto(h.cerrado_en),
          cerradoPor: texto(h.cerrado_por),
          huella: texto(h.huella),
          lineas: numero(h.lineas),
          reabiertoEn: textoONulo(h.reabierto_en),
          reabiertoPor: textoONulo(h.reabierto_por),
          motivoReapertura: textoONulo(h.motivo_reapertura),
          avisos: Array.isArray(h.avisos) ? (h.avisos as Fila[]).map(leerChequeo) : [],
        }))
      : [],
    meses: Array.isArray(d.meses) ? (d.meses as Fila[]).map((m) => ({ mes: texto(m.mes), cerradas: numero(m.cerradas), consolidado: m.consolidado === true })) : [],
  };
}

// ---- Palabras ----------------------------------------------------------------------------------------------------------

/** «agosto» de «2026-08». */
export const nombreMes = (mes: string): string => textoMes(mes).split(" ")[0] ?? mes;
/** «19ce…40ab»: la huella corta, como el spike. */
export const huellaCorta = (h: string | null | undefined): string => (h && h.length > 8 ? `${h.slice(0, 4)}…${h.slice(-4)}` : h ?? "");
/** «Felipe» de «Felipe Alvarez». */
export const primerNombre = (nombre: string): string => nombre.trim().split(/\s+/)[0] ?? nombre;

/** Cómo se nombra la unidad al final de una frase: «de LIM», «del Taller», «de la empresa». */
export function deUnidad(u: Pick<Unidad, "alcance" | "nombre" | "tipo">): string {
  if (u.alcance === "empresa") return "de la empresa";
  if (u.alcance === "consolidado") return "de CAYLA entera";
  if (u.tipo === "taller") return `del ${u.nombre}`;
  return `de ${u.nombre.replace(/^Tienda\s+/i, "")}`;
}

/** Cómo se nombra la unidad dentro de una frase, con su preposición delante: « en LIM», « en el Taller». Sin unidad, nada. */
function enUnidad(u?: Pick<Unidad, "alcance" | "nombre" | "tipo"> | null): string {
  if (!u) return "";
  if (u.alcance === "empresa") return " en la empresa";
  if (u.alcance === "consolidado") return " en CAYLA entera";
  if (u.tipo === "taller") return ` en el ${u.nombre}`;
  return ` en ${u.nombre.replace(/^Tienda\s+/i, "")}`;
}

/** En el título de una hoja, la unidad con su nombre entero: «de Tienda TRU», «del Taller», «de la empresa». */
export function deUnidadLarga(u: Pick<Unidad, "alcance" | "nombre" | "tipo">): string {
  if (u.alcance === "ubicacion" && u.tipo !== "taller") return `de ${u.nombre}`;
  return deUnidad(u);
}

/** «Cerrar agosto de LIM» (el botón). */
export const textoBotonCerrar = (mes: string, u: Pick<Unidad, "alcance" | "nombre" | "tipo">): string => `Cerrar ${nombreMes(mes)} ${deUnidad(u)}`;

/** «Tienda LIM · agosto 2026» (el título del bloque de chequeos). */
export const tituloUnidad = (mes: string, u: Pick<Unidad, "nombre">): string => `${u.nombre} · ${textoMes(mes)}`;

/** Lo que dice el bloque bajo su título: quién cerró, o quién reabrió y por qué, o qué se revisa. */
export function bajadaUnidad(u: Unidad): string {
  if (u.estado === "cerrado" && u.cierre) return `Cerrado el ${fechaCorta(diaLima(u.cierre.cerradoEn))} por ${u.cierre.cerradoPor}.`;
  if (u.estado === "reabierto" && u.cierre?.reabiertoEn)
    return `Reabierto el ${fechaCorta(diaLima(u.cierre.reabiertoEn))} por ${u.cierre.reabiertoPor ?? "—"}: «${u.cierre.motivoReapertura ?? ""}». Lo que el sistema revisa antes de dejarte cerrar.`;
  return "Lo que el sistema revisa antes de dejarte cerrar.";
}

const soles = (n: number): string => `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
/** «a, b y c». */
export function enumerar(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

const TITULOS: Record<ClaveChequeo, string> = {
  cajas: "Cajas del mes cerradas",
  egresos: "Egresos de caja clasificados",
  regularizar: "Prendas vendidas regularizadas",
  fijos: "Gastos fijos del mes registrados",
  conciliacion: "Bancos conciliados al fin de mes",
  planilla: "Planilla del mes leída de Dynamic",
  sin_costo: "Prendas vendidas con su costo",
  cerrada_sin_prenda: "Ventas cerradas sin prenda",
  dinero_por_explicar: "Sin plata por explicar",
  envios_con_diferencia: "Envíos recibidos sin faltantes por resolver",
  conteos_abiertos: "Conteos de inventario cerrados",
  sobrantes_traslado: "Prendas de más de traslados revisadas",
  facturas_sin_recibir: "Mercadería facturada ya recibida",
  envios_abiertos: "Envíos del mes cerrados",
  comprobantes_sin_aceptar: "Comprobantes del mes aceptados por SUNAT",
  papeles_por_completar: "Compras con su papel completo",
  gastos_por_revisar: "Gastos de compra revisados",
  arranque: "Saldos de arranque cargados",
  diario: "El diario de la unidad cuadra",
  huella: "Lo congelado sigue igual al diario de hoy",
  sire: "La propuesta de SUNAT cuadra con el ERP",
};

/**
 * Cómo se nombra un chequeo cuando lo que falta ES la noticia («Cierras con 2 avisos: …»). `TITULOS` dice el estado BUENO («Mercadería
 * facturada ya recibida»), que en una lista de avisos se lee al revés; aquí va el estado malo, corto y sin cifras (el modal ya está
 * dentro de la unidad, y la cifra puede ser plata que esta cuenta no ve). `Record<ClaveChequeo, …>` obliga a escribir uno por cada clave nueva.
 */
const NOMBRE_DE_AVISO: Record<ClaveChequeo, string> = {
  cajas: "cajas del mes sin cerrar",
  egresos: "egresos de caja sin clasificar",
  regularizar: "prendas vendidas sin regularizar",
  fijos: "gastos fijos del mes sin registrar",
  conciliacion: "bancos sin conciliar al fin de mes",
  planilla: "planilla del mes sin leer de Dynamic",
  sin_costo: "prendas vendidas sin costo",
  cerrada_sin_prenda: "ventas cerradas sin prenda",
  dinero_por_explicar: "plata sin explicar",
  envios_con_diferencia: "envíos recibidos con faltantes por resolver",
  conteos_abiertos: "conteos de inventario sin cerrar",
  sobrantes_traslado: "prendas de más de traslados sin revisar",
  facturas_sin_recibir: "mercadería facturada sin recibir",
  envios_abiertos: "envíos sin cerrar",
  comprobantes_sin_aceptar: "comprobantes sin aceptar por SUNAT",
  papeles_por_completar: "compras por completar",
  gastos_por_revisar: "gastos de compra por revisar",
  arranque: "sin saldos de arranque",
  diario: "diario que no cuadra",
  huella: "diario que ya no coincide con lo congelado",
  sire: "diferencias con la propuesta de SUNAT",
};

/** El chequeo, dicho por lo que le falta: «envíos recibidos con faltantes por resolver». */
const nombreDeAviso = (c: Pick<Chequeo, "clave">): string => NOMBRE_DE_AVISO[c.clave as ClaveChequeo] ?? c.clave;

/** El aviso del modal «Cerrar el mes»: «Cierras con un aviso» / «Cierras con 3 avisos» y la lista de lo que falta, en negativo. */
export function resumenAvisos(avisos: readonly Pick<Chequeo, "clave">[]): { cuenta: string; lista: string } {
  return { cuenta: avisos.length === 1 ? "un aviso" : `${avisos.length} avisos`, lista: avisos.map(nombreDeAviso).join(" · ") };
}

/** La unidad tal como la necesita una frase: dónde está y, si se pasa, en qué estado (de un mes ya cerrado no se dice «puedes cerrar»). */
type UnidadDeFrase = Pick<Unidad, "alcance" | "nombre" | "tipo"> & { estado?: EstadoPeriodo };

/** Una cifra de plata que la base calla (`null`) a quien no ve la plata de proveedores: se omite de la frase; `numero(null)` daría «S/ 0». */
const hayCifra = (v: unknown): boolean => v != null && v !== "";

/**
 * El chequeo en palabras: título y lo que pasa (qué falta, o por qué está bien). `u`, si se pasa, es la unidad del bloque: los
 * chequeos de pendientes por sede (envíos, conteos, sobrantes, facturas) la nombran en la frase («… en LIM») y, si ya está cerrada,
 * lo dicen («… junio ya está cerrado»); los demás no la usan.
 */
export function textoChequeo(c: Chequeo, mes: string, u?: UnidadDeFrase | null): { titulo: string; detalle: string } {
  const d = c.datos;
  const titulo = TITULOS[c.clave as ClaveChequeo] ?? c.clave;
  const m = nombreMes(mes);
  const sede = enUnidad(u);
  // Cómo termina la frase de un pendiente: si la unidad ya se cerró, que no frena nada; si el chequeo frena el cierre, qué hacer para
  // poder cerrar; si todavía solo avisa, que se puede cerrar igual y que el aviso queda guardado en el cierre.
  const cola = (accion: string): string =>
    u?.estado === "cerrado"
      ? `. ${m.charAt(0).toUpperCase()}${m.slice(1)} ya está cerrado: esto no frena nada`
      : c.bloquea
        ? `. ${accion} para poder cerrar ${m}`
        : `. Puedes cerrar ${m} igual: el aviso queda guardado en el cierre`;
  switch (c.clave) {
    case "cajas": {
      const abiertas = numero(d.abiertas);
      const cerradas = numero(d.cerradas);
      if (c.ok) return { titulo, detalle: cerradas > 0 ? `${plural(cerradas, "cierre de caja", "cierres de caja")} en ${m}, ninguna abierta` : `Ninguna caja de ${m} quedó abierta` };
      const desde = fechaCorta(textoONulo(d.desde));
      return { titulo, detalle: abiertas === 1 ? `Falta cerrar la caja abierta el ${desde}` : `Faltan cerrar ${abiertas} cajas (la primera, abierta el ${desde})` };
    }
    case "egresos": {
      if (c.ok) return { titulo, detalle: "Todos dicen si son gasto, depósito o retiro" };
      const n = numero(d.n);
      const ultimo = `«${texto(d.motivo)}» del ${fechaCorta(textoONulo(d.fecha))}`;
      return { titulo, detalle: n === 1 ? `Falta 1: ${ultimo} por ${soles(numero(d.monto1))}` : `Faltan ${n}, por ${soles(numero(d.monto))} (el último, ${ultimo})` };
    }
    case "regularizar": {
      const n = numero(d.n);
      return { titulo, detalle: c.ok ? "Ninguna prenda por regularizar" : `${plural(n, "prenda vendida sin código", "prendas vendidas sin código")}: después de cerrar ya no se podrían regularizar` };
    }
    case "fijos": {
      const total = numero(d.total);
      const cuales = Array.isArray(d.cuales) ? (d.cuales as unknown[]).map(texto) : [];
      if (c.ok) return { titulo, detalle: total === 1 ? "El gasto fijo del mes está registrado" : `Los ${total} gastos fijos del mes están registrados` };
      return { titulo, detalle: `${cuales.length === 1 ? "Falta" : `Faltan ${cuales.length}:`} ${enumerar(cuales)}. Si ese mes no correspondía, puedes cerrar igual` };
    }
    case "conciliacion": {
      const bancos = numero(d.bancos);
      const faltan = Array.isArray(d.faltan) ? (d.faltan as Fila[]) : [];
      if (c.ok)
        return { titulo, detalle: bancos === 0 ? "Todavía no hay bancos en Cuentas y dinero" : bancos === 1 ? "El banco está conciliado al fin de mes o después" : `Los ${bancos} bancos están conciliados al fin de mes o después` };
      return {
        titulo,
        detalle: faltan
          .map((f) => `${texto(f.nombre)}: ${f.ultima ? `la última conciliación es del ${fechaCorta(texto(f.ultima))}` : "nunca se concilió"}`)
          .join(" · "),
      };
    }
    case "planilla": {
      if (d.visible === false) return { titulo, detalle: "Tu cuenta no ve la planilla en Dynamic: ciérralo con una cuenta que la vea, o el mes quedaría sin sueldos" };
      if (c.ok) return { titulo, detalle: `Del ${fechaCorta(textoONulo(d.ini))} al ${fechaCorta(textoONulo(d.fin))}${d.personas != null ? ` · ${plural(numero(d.personas), "persona", "personas")}` : ""}` };
      return { titulo, detalle: `Dynamic todavía no tiene pagada la planilla que termina en ${m}: hasta que la pague no se puede cerrar (un Admin puede saltarlo con un motivo)` };
    }
    case "sin_costo": {
      const n = numero(d.n);
      return { titulo, detalle: c.ok ? "Todas las prendas vendidas tienen costo" : `${plural(n, "prenda vendida", "prendas vendidas")} sin costo cargado: el margen del mes sale inflado` };
    }
    case "cerrada_sin_prenda": {
      // ADR-0337: un líder dio por hechas estas ventas sin identificar la prenda (ADR-0334). Su línea sigue en «Cargo especial» con
      // costo 0: el ingreso cuenta y el costo no existe. No se puede arreglar cargando un costo, por eso avisa y no bloquea.
      const n = numero(d.n);
      if (c.ok) return { titulo, detalle: "Ninguna venta se cerró sin prenda" };
      return {
        titulo,
        detalle: `${plural(n, "venta sin registrar", "ventas sin registrar")} (${soles(numero(d.monto))}) ${n === 1 ? "se cerró" : "se cerraron"} sin prenda: su costo es desconocido y el margen de ${m} sale más alto de lo real. Puedes cerrar igual`,
      };
    }
    case "envios_con_diferencia": {
      // Faltantes que el proveedor nos debe y nadie resolvió (los de «Nos debe»), por la sede que recibió el envío.
      if (c.ok) return { titulo, detalle: "Ningún envío recibido tiene faltantes sin resolver" };
      const n = numero(d.n);
      // `monto` nulo: esta cuenta no ve lo que el proveedor nos debe. Se dice cuántas prendas y se calla el costo.
      const costo = hayCifra(d.monto) ? ` (${soles(numero(d.monto))} al costo)` : "";
      return {
        titulo,
        detalle: `${plural(n, "envío recibido", "envíos recibidos")}${sede} ${n === 1 ? "tiene" : "tienen"} faltantes sin resolver con el proveedor: ${plural(numero(d.unidades), "prenda", "prendas")}${costo}${cola("Resuélvelo en «Nos debe», en la ficha del proveedor")}`,
      };
    }
    case "conteos_abiertos": {
      if (c.ok) return { titulo, detalle: "Ningún conteo de inventario quedó abierto" };
      const n = numero(d.n);
      const desde = textoONulo(d.desde);
      const cual = n === 1 && d.numero != null ? `El conteo n.º ${numero(d.numero)} de inventario${sede} sigue abierto` : `${plural(n, "conteo de inventario sigue abierto", "conteos de inventario siguen abiertos")}${sede}`;
      return { titulo, detalle: `${cual}${desde ? ` desde el ${fechaCorta(desde)}` : ""}${cola("Termínalo o anúlalo en Conteo")}` };
    }
    case "envios_abiertos": {
      if (c.ok) return { titulo, detalle: "Ningún envío quedó abierto" };
      const n = numero(d.n);
      return { titulo, detalle: `${plural(n, "envío", "envíos")}${sede} ${n === 1 ? "sigue" : "siguen"} sin cerrar: si se cierra el mes, su comprobante rebota${cola("Termínalos en Recibir")}` };
    }
    case "comprobantes_sin_aceptar": {
      if (c.ok) return { titulo, detalle: "SUNAT aceptó todos los comprobantes del mes" };
      const n = numero(d.n);
      return { titulo, detalle: `${plural(n, "comprobante", "comprobantes")}${sede} ${n === 1 ? "espera" : "esperan"} que SUNAT los acepte${cola("Reintenta o corrígelos en Comprobantes")}` };
    }
    case "papeles_por_completar": {
      if (c.ok) return { titulo, detalle: "Ninguna compra espera su papel" };
      const n = numero(d.n);
      // `monto` nulo: esta cuenta no ve la plata de proveedores. ADR-0636: el papel de un mes cerrado no puede entrar al libro, y se dice.
      const cuanto = hayCifra(d.monto) ? ` por ${soles(numero(d.monto))}` : "";
      return {
        titulo,
        detalle: `${plural(n, "compra pagada", "compras pagadas")}${cuanto} todavía no ${n === 1 ? "entra" : "entran"} al libro. Puedes cerrar igual, pero no ${n === 1 ? "entrará" : "entrarán"} hasta reabrir ${m}`,
      };
    }
    case "gastos_por_revisar": {
      if (c.ok) return { titulo, detalle: "Ningún gasto de compra espera revisión" };
      const n = numero(d.n);
      return { titulo, detalle: `${plural(n, "gasto de compra espera", "gastos de compra esperan")} revisión. Puedes cerrar igual` };
    }
    case "arranque": {
      if (c.ok) return { titulo, detalle: "CAYLA ya tiene sus saldos de arranque" };
      return { titulo, detalle: "Sin saldos de arranque no hay Balance. Puedes cerrar igual, pero el mes queda sin esa comprobación" };
    }
    case "dinero_por_explicar": {
      const n = numero(d.n);
      return { titulo, detalle: c.ok ? "Nada quedó por explicar" : `${plural(n, "diferencia", "diferencias")} por ${soles(numero(d.monto))} sin explicar${sede}. Para resolverlas con ${m} cerrado habrá que reabrirlo` };
    }
    case "sobrantes_traslado": {
      if (c.ok) return { titulo, detalle: "Ninguna prenda de más de un traslado espera revisión" };
      const n = numero(d.n);
      const prendas = numero(d.unidades);
      return {
        titulo,
        detalle: `${plural(prendas, "prenda de más", "prendas de más")} de ${plural(n, "traslado", "traslados")}${sede} ${prendas === 1 ? "espera" : "esperan"} que un líder decida de dónde salieron${cola("Un líder las revisa en Traslados")}`,
      };
    }
    case "facturas_sin_recibir": {
      if (c.ok) return { titulo, detalle: "Toda la mercadería facturada llegó" };
      const n = numero(d.n);
      // `monto` nulo: esta cuenta no ve el total de las facturas. Se dice cuántas prendas faltan y se calla la cifra.
      const total = hayCifra(d.monto) ? ` (${n === 1 ? "factura" : "facturas"} por ${soles(numero(d.monto))})` : "";
      return {
        titulo,
        detalle: `${plural(n, "factura de mercadería", "facturas de mercadería")}${sede} ${n === 1 ? "tiene" : "tienen"} prendas sin recibir: ${plural(numero(d.unidades), "prenda", "prendas")} por llegar${total}${cola("Recíbelas en Recibir mercadería")}`,
      };
    }
    case "sire": {
      // No lleva la `cola` de siempre: este aviso lo arma la web y no queda guardado en el cierre.
      const resueltas = numero(d.resueltas);
      const porMirar = numero(d.por_mirar);
      // `ventas_subida` es null si no se pudo leer: entonces se habla solo de compras, como antes.
      const faltaVentas = d.ventas_subida === false;
      if (c.ok) {
        if (resueltas > 0) return { titulo, detalle: `Cuadra, con ${plural(resueltas, "diferencia resuelta", "diferencias resueltas")}` };
        return { titulo, detalle: d.ventas_subida === true ? `Las propuestas de compras y ventas de ${m} cuadran con lo registrado` : `La propuesta de compras de ${m} cuadra con lo registrado` };
      }
      if (d.subida !== true) return { titulo, detalle: faltaVentas ? `Todavía no se compararon las propuestas de compras y ventas de ${m}. Puedes cerrar igual` : `Todavía no se comparó la propuesta de compras de ${m}. Puedes cerrar igual` };
      if (porMirar === 0) return { titulo, detalle: `Todavía no se comparó la propuesta de ventas de ${m}. Puedes cerrar igual` };
      return { titulo, detalle: `${plural(porMirar, "diferencia", "diferencias")} sin resolver${faltaVentas ? ", y falta comparar la propuesta de ventas" : ""}. Puedes cerrar igual, pero el contador aceptaría la propuesta con ellas` };
    }
    case "diario": {
      const asientos = numero(d.asientos);
      const lineas = plural(numero(d.lineas), "línea", "líneas");
      if (c.ok)
        return {
          titulo,
          detalle: asientos > 1 ? `Debe = haber en los ${asientos} asientos (${lineas})` : asientos === 1 ? `Debe = haber en su único asiento (${lineas})` : `Sin movimientos en ${m}`,
        };
      const n = numero(d.descuadrados);
      return { titulo, detalle: `${plural(n, "asiento descuadrado", "asientos descuadrados")}: una fuente no suma lo que debe (míralo en Estados financieros)` };
    }
    case "huella":
      return c.ok
        ? { titulo, detalle: "El diario de hoy da la misma huella que el congelado" }
        : { titulo, detalle: "El diario de hoy ya no da la misma huella: algo con fecha de ese mes cambió después del cierre (una planilla corregida en Dynamic, una caja de prueba archivada, una tasa de IGV…). Lo congelado no cambió y es lo que leen los reportes; si hay que corregirlo, reábrelo" };
    default:
      return { titulo, detalle: "" };
  }
}

/** «Ventas sin registrar» en Existencias, en la sede de la unidad (el líder la ve filtrada; quien no es líder ve la suya). */
const enlaceVentasSinRegistrar = (u: Pick<Unidad, "alcance" | "ubicacionId">): string =>
  `/inventario/por-regularizar${u.alcance === "ubicacion" && u.ubicacionId ? `?ubicacion=${u.ubicacionId}` : ""}`;

/** Lo que dice el botón de un chequeo: «Resolver», salvo el que no se puede resolver, solo mirar (las cerradas sin prenda ya no tienen cura). */
export const etiquetaEnlace = (c: Chequeo): string => (c.clave === "cerrada_sin_prenda" ? "Ver ventas" : "Resolver");

/** Adónde ir a resolver un chequeo que no pasa. `null` si no hay pantalla para eso (la planilla vive en Dynamic). */
export function enlaceChequeo(c: Chequeo, u: Pick<Unidad, "alcance" | "ubicacionId">, mes: string): string | null {
  if (c.ok) return null;
  const ver = u.alcance === "empresa" ? "empresa" : (u.ubicacionId ?? "todas");
  switch (c.clave) {
    case "cajas":
      return "/caja";
    case "egresos":
      return `/finanzas/gastos?tab=egresos&ver=${ver}`;
    case "regularizar":
    case "cerrada_sin_prenda":
      // La lista vive en Existencias desde ADR-0330 (`/recibir` ya no la muestra). El líder la ve por sede.
      return enlaceVentasSinRegistrar(u);
    case "fijos":
      return `/finanzas/gastos?tab=fijos&mes=${mes}&ver=${ver}`;
    case "conciliacion":
      return "/finanzas/dinero/conciliacion";
    case "dinero_por_explicar":
      return "/finanzas/dinero";
    case "sire": {
      // Compras ya se comparó y no hay nada que resolver: lo único que falta es la pestaña de ventas.
      const soloFaltaVentas = c.datos.subida === true && c.datos.ventas_subida === false && numero(c.datos.por_mirar) === 0;
      return `/finanzas/impuestos/sire?mes=${mes}${soloFaltaVentas ? "&registro=ventas" : ""}`;
    }
    // Los cuatro pendientes por sede: cada uno, a la pantalla donde se resuelve («Nos debe» vive en la ficha de cada proveedor).
    case "envios_con_diferencia":
      return "/compras/proveedores";
    case "conteos_abiertos":
      return "/inventario/conteo";
    case "sobrantes_traslado":
      return "/inventario/traslados";
    case "facturas_sin_recibir":
      return "/compras?porrecibir=1";
    case "envios_abiertos":
      return "/recibir";
    case "comprobantes_sin_aceptar":
      return "/vender/comprobantes/por-reintentar";
    case "papeles_por_completar":
    case "gastos_por_revisar":
      return "/compras/fondos";
    case "arranque":
      return `/finanzas/reportes/balance?mes=${mes}`;
    case "sin_costo":
    case "diario":
      return `/finanzas/reportes?mes=${mes}${u.alcance === "ubicacion" && u.ubicacionId ? `&ver=${u.ubicacionId}` : ""}`;
    default:
      return null;
  }
}

// ---- Estados -----------------------------------------------------------------------------------------------------------

export type TonoEstado = "verde" | "ambar" | "pizarra" | "neutro";

/** Lo que dice la insignia de cada tarjeta de la matriz. */
export function estadoTarjeta(u: Unidad): { texto: string; tono: TonoEstado } {
  if (u.estado === "cerrado") return { texto: "cerrado", tono: "verde" };
  if (u.bloqueantes > 0) return { texto: `${u.bloqueantes} pendiente${u.bloqueantes === 1 ? "" : "s"}`, tono: "ambar" };
  return { texto: "lista para cerrar", tono: "pizarra" };
}

/** Se puede cerrar: abierta (o reabierta) y ningún chequeo que bloquee. */
export const puedeCerrar = (u: Unidad): boolean => u.estado !== "cerrado" && u.bloqueantes === 0;

/**
 * Lo único que frena el cierre es la planilla de Dynamic sin pagar (que la cuenta sí ve): el caso en que un Admin puede cerrar igual, con motivo
 * (tarea 18 de «Las 36 de Finanzas»; `cerrar_periodo_saltando_planilla`). Si frena otra cosa, no hay atajo.
 */
export function soloFaltaPlanilla(u: Unidad): boolean {
  if (u.estado === "cerrado" || u.bloqueantes === 0) return false;
  const frenan = u.chequeos.filter((c) => c.bloquea && !c.ok);
  return frenan.length > 0 && frenan.every((c) => c.clave === "planilla" && c.datos.visible !== false);
}

/** Lo que el modal dice de los avisos. La comparación con SUNAT la arma la web y no queda guardada en el cierre, así que no se promete. */
export function promesaDeAvisos(avisos: readonly Pick<Chequeo, "clave">[]): string {
  const guardados = avisos.filter((a) => a.clave !== "sire");
  if (guardados.length === avisos.length) return "Quedan guardados en la historia del cierre.";
  return guardados.length ? "Quedan guardados en la historia del cierre, menos el de SUNAT." : "Este aviso no queda guardado en la historia del cierre.";
}

/** Los avisos que quedarían guardados al cerrar (chequeos que no pasan pero no bloquean; la huella no aplica a una abierta). */
export const avisosPendientes = (u: Unidad): Chequeo[] => u.chequeos.filter((c) => !c.ok && !c.bloquea && c.clave !== "huella");

/** El consolidado: cerrado, listo (todas las unidades cerradas) o cuántas faltan. */
export function estadoConsolidado(p: Pick<PanelCierre, "consolidado" | "unidades">): { estado: "cerrado" | "listo" | "faltan"; faltan: number } {
  if (p.consolidado.estado === "cerrado") return { estado: "cerrado", faltan: 0 };
  const faltan = p.unidades.filter((u) => u.estado !== "cerrado").length;
  return faltan === 0 ? { estado: "listo", faltan: 0 } : { estado: "faltan", faltan };
}

/** La unidad que se abre al entrar: la pedida en `?u=`; si no, la primera sin cerrar; si todas cerraron, la primera. */
export function unidadInicial(unidades: readonly Unidad[], pedida?: string | null): string | null {
  if (pedida && unidades.some((u) => u.clave === pedida)) return pedida;
  return (unidades.find((u) => u.estado !== "cerrado") ?? unidades[0])?.clave ?? null;
}

/** El motivo de una reapertura: obligatorio, al menos 5 letras (la base pide lo mismo). */
export function validarMotivo(motivo: string): string | null {
  return motivo.trim().length >= 5 ? null : "Escribe el motivo (al menos 5 letras): queda en la historia.";
}

/** La historia de una unidad (o del consolidado) en el mes, en líneas: «3 sep · Felipe cerró (19ce…40ab)», «5 sep · Felipe
 *  reabrió: «llegó una factura tarde»». Del más viejo al más nuevo. */
export function historiaDe(p: Pick<PanelCierre, "historia">, u: Pick<Unidad, "alcance" | "ubicacionId">): string[] {
  const lineas: { cuando: string; texto: string }[] = [];
  for (const e of p.historia) {
    if (e.alcance !== u.alcance || e.ubicacionId !== u.ubicacionId) continue;
    lineas.push({ cuando: e.cerradoEn, texto: `${fechaCorta(diaLima(e.cerradoEn))} · ${primerNombre(e.cerradoPor)} cerró${e.version > 1 ? ` (versión ${e.version})` : ""} · ${huellaCorta(e.huella)}${e.avisos.length ? ` · con ${resumenAvisos(e.avisos).cuenta}: ${resumenAvisos(e.avisos).lista}` : ""}` });
    if (e.reabiertoEn)
      lineas.push({ cuando: e.reabiertoEn, texto: `${fechaCorta(diaLima(e.reabiertoEn))} · ${primerNombre(e.reabiertoPor ?? "—")} reabrió: «${e.motivoReapertura ?? ""}»` });
  }
  return lineas.sort((a, b) => a.cuando.localeCompare(b.cuando)).map((l) => l.texto);
}

/** Suma el aviso de la comparación con SUNAT (ADR-0601) a la unidad «empresa», que es la del RUC entero. Si no hay aviso, el panel sigue igual. */
export function conChequeoSire(p: PanelCierre, chequeo: Chequeo | null): PanelCierre {
  if (!chequeo) return p;
  return {
    ...p,
    unidades: p.unidades.map((u) =>
      u.alcance !== "empresa" ? u : { ...u, chequeos: [...u.chequeos, chequeo], avisos: u.avisos + (chequeo.ok || u.estado === "cerrado" ? 0 : 1) },
    ),
  };
}
