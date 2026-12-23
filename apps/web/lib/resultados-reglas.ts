// Reglas de Finanzas ▸ Reportes: Estado de resultados y Campañas (ADR-0195 F5; retoma ADR-0198/0120 del PR #170).
// Lógica pura: la usan las pantallas y sus pruebas. Qué NO hace este archivo: calcular plata. Toda cifra viene de la base
// (`fn_estado_resultados` sobre el diario `fn_asientos`, y `fn_campanas_reporte`); aquí solo se decide qué columnas y filas
// se muestran, cómo se escriben, qué avisos se levantan y de dónde sale cada número. Si un número está mal, se corrige en
// la base (20260925130000), no aquí. La excepción es la cuenta de «cuánto más hay que vender» de una campaña que viene:
// es un despeje sobre dos datos de la base (su margen normal y su descuento), y vive aquí con sus pruebas.

/**
 * «venta_interna» (ADR-0734): la columna que resta lo que el Taller les vendió a las tiendas, porque CAYLA no se vende a sí misma. No es un lugar:
 * no tiene ubicación ni gastos, solo ventas y costo en negativo, y con ella CAYLA sigue siendo la suma de las columnas. Su costo resta esa misma
 * venta MÁS lo que cambió el margen del Taller en las prendas que las tiendas todavía no venden (actividad 4): por eso su margen y su utilidad
 * no son cero cuando ese margen se mueve (`margenSinVenderDe`).
 */
export type UnidadER = "tienda" | "taller" | "empresa" | "venta_interna" | "consolidado";
export type DetalleGastoER = { cuenta: string; nombre: string; monto: number };
export type DetalleMermaER = { regla: string; monto: number };

/**
 * Las prendas que aparecieron en un conteo o un ajuste de stock (6959, «Sobrantes de inventario»). Entran al diario con haber, al costo de
 * ese día, y la base las resta de los gastos (`gastos_operacion`): en el detalle vienen en negativo.
 */
export const CUENTA_SOBRANTES = "6959";

/**
 * Lo que apareció en el período, en positivo: lo contrario de lo que trae el detalle de la 6959. Sin 6959, 0 (nunca −0). Pide el detalle:
 * sin él no se sabe qué apareció, y un `[]` por defecto dejaría olvidarlo sin que nada avise (Felipe 2026-12-07).
 */
export function prendasQueAparecieron(detalle: readonly DetalleGastoER[]): number {
  const r = Math.round(-detalle.filter((d) => d.cuenta === CUENTA_SOBRANTES).reduce((a, d) => a + d.monto, 0) * 100) / 100;
  return r === 0 ? 0 : r;
}

export type FilaER = {
  /** `null` en «De la empresa» y en el consolidado (los distingue `unidad`). */
  ubicacionId: string | null;
  unidad: UnidadER;
  nombre: string;
  orden: number;
  ventas: number;
  costo: number;
  fletes: number;
  mermas: number;
  margen: number;
  planilla: number;
  depreciacion: number;
  gastos: number;
  resultado: number;
  igvVentas: number;
  detalleGastos: DetalleGastoER[];
  detalleMermas: DetalleMermaER[];
  sinCosto: number;
  mermasSinCosto: number;
  descuadres: number;
  planillaVisible: boolean;
  planillaNota: string | null;
  /**
   * Lo que de `planilla` (y de `gastos`) es ESTIMADO (ADR-0453): lo que corresponde pagar hasta hoy según las boletas de Dynamic, de
   * un período que Dynamic todavía no pagó. Fuera del libro: la base no lo trae, lo suma la web (`aplicarProvision`). 0 = todo lo de
   * `planilla` está asentado en el diario.
   */
  planillaEstimada: number;
  /** Lo que costaría el período entero de esa estimación (nunca menos que `planillaEstimada`). 0 si no hay estimación. */
  planillaAlCierre: number;
  /** Personas en las boletas de esa estimación (suma de las sedes de la columna). */
  planillaPersonas: number;
  /**
   * De esa estimación, lo que aporta cada sede de Dynamic a la columna. Solo se llena en «De la empresa», que junta la central (CCO) y la
   * Oficina Trujillo (OTRU): sin esto, quien no ve a OTRU en ninguna columna supone que está dentro de la tienda de Trujillo. Vacío si no hay estimación.
   */
  planillaPorSede: PlanillaDeSede[];
  /**
   * ADR-0734 (5a-2): cuánto de `costo` es el ajuste del costo estimado de las órdenes del Taller (cuenta 6919), de `fn_ajuste_costo_estimado_por_sede`. Ya está
   * dentro de `costo`: solo sirve para decirlo en su propia línea dentro de «Mercadería». Sin la lectura, 0.
   */
  ajusteCostoEstimado?: number;
  /**
   * El IGV que traen las ventas de esta columna según `fn_igv_de_las_ventas` (ADR-0624, «regla pareja»): es de SUNAT y el resultado no lo cuenta. Solo sirve para PRESENTAR
   * lo cobrado arriba de «Lo que vendiste» (`ventas + igvCobrado`); no cambia ninguna cifra. No es `igvVentas`, que suma también los adelantos. Sin esto (no se pidió o no se
   * pudo leer), la pantalla no dibuja esas filas.
   */
  igvCobrado?: number;
  /**
   * Lo vendido de CLAURE en esta columna, sin IGV (Felipe 2026-11-09). Se cobró en la tienda y su IGV va en `igvCobrado`, pero no es ingreso de CAYLA: `ventas` no lo trae. Solo sirve para
   * PRESENTAR lo cobrado (`ventas + igvCobrado + claureSinIgv`). Llega junto con `igvCobrado`.
   */
  claureSinIgv?: number;
};

/** Lo que una sede de Dynamic aporta a la planilla provisionada de una columna. Nunca una persona: solo cuántas y cuánto. */
export type PlanillaDeSede = { sedeCodigo: string; nombre: string; personas: number; devengado: number };

type Fila = Record<string, unknown>;
const n = (v: unknown): number => (v == null ? 0 : Number(v));
const texto = (v: unknown): string | null => (v == null ? null : String(v));
const UNIDADES: readonly UnidadER[] = ["tienda", "taller", "empresa", "venta_interna", "consolidado"];

/**
 * ADR-0734 (5a-2): a cada columna le pone cuánto de su costo es el ajuste del costo estimado (cuenta 6919), de `fn_ajuste_costo_estimado_por_sede`.
 * Una sede, el suyo; CAYLA, la suma de todos. Lo demás (la empresa, la venta interna) no tiene órdenes. No cambia ninguna cifra: solo dice cuánto de
 * `costo` es ajuste, para su línea propia dentro de «Mercadería».
 */
export function conAjusteCostoEstimado(filas: readonly FilaER[], ajustes: readonly { ubicacion_id: string | null; monto: number | string }[]): FilaER[] {
  const porSede = new Map<string, number>();
  for (const a of ajustes) if (a.ubicacion_id) porSede.set(a.ubicacion_id, (porSede.get(a.ubicacion_id) ?? 0) + Number(a.monto));
  const total = Math.round([...porSede.values()].reduce((s, m) => s + m, 0) * 100) / 100;
  return filas.map((f) => {
    const ajuste = f.unidad === "consolidado" ? total : f.ubicacionId ? (porSede.get(f.ubicacionId) ?? 0) : 0;
    return ajuste === 0 ? f : { ...f, ajusteCostoEstimado: ajuste };
  });
}

/** Una fila de `fn_estado_resultados` (los `numeric` viajan como texto) → tipos de la pantalla. */
export function leerFilaER(r: Fila): FilaER {
  const unidad = UNIDADES.includes(r.unidad as UnidadER) ? (r.unidad as UnidadER) : "tienda";
  return {
    ubicacionId: texto(r.ubicacion_id),
    unidad,
    nombre: String(r.nombre ?? ""),
    orden: n(r.orden),
    ventas: n(r.ventas_netas),
    costo: n(r.costo_ventas),
    fletes: n(r.fletes),
    mermas: n(r.mermas),
    margen: n(r.margen_bruto),
    planilla: n(r.planilla),
    depreciacion: n(r.depreciacion),
    gastos: n(r.gastos_operacion),
    resultado: n(r.resultado),
    igvVentas: n(r.igv_ventas),
    detalleGastos: ((r.detalle_gastos as Fila[] | null) ?? []).map((d) => ({
      cuenta: String(d.cuenta),
      nombre: String(d.nombre ?? ""),
      monto: n(d.monto),
    })),
    detalleMermas: ((r.detalle_mermas as Fila[] | null) ?? []).map((d) => ({
      regla: String(d.regla),
      monto: n(d.monto),
    })),
    sinCosto: n(r.unidades_sin_costo),
    mermasSinCosto: n(r.mermas_sin_costo),
    descuadres: n(r.asientos_descuadrados),
    planillaVisible: !!r.planilla_visible,
    planillaNota: texto(r.planilla_nota),
    planillaEstimada: 0,
    planillaAlCierre: 0,
    planillaPersonas: 0,
    planillaPorSede: [],
  };
}

/**
 * ¿Es un lugar? Una tienda, el Taller o «De la empresa»; CAYLA no (es la suma) ni «Venta interna» (solo resta). Lo que lista o reparte por sede
 * pregunta esto: «Venta interna» no tiene caja, ni gente, ni a dónde ir.
 */
export const esLugar = (f: Pick<FilaER, "unidad">): boolean => f.unidad !== "consolidado" && f.unidad !== "venta_interna";

/** La cuenta de lo que el Taller les vende a las tiendas (ADR-0734): venta del Taller, que CAYLA no cuenta. */
export const CUENTA_VENTA_INTERNA = "7019";
/** El grupo de las líneas que «Venta interna» resta (ADR-0734). No es una regla del diario: la arma `origenDeCifra`. */
export const REGLA_VENTA_INTERNA_RESTADA = "venta_interna_restada";
/** El grupo del margen del Taller en prendas sin vender (ADR-0734, act. 4). No es una línea del diario: lo calcula la base (`fn_margen_sin_vender_al`). */
export const REGLA_MARGEN_SIN_VENDER = "margen_sin_vender";

/**
 * Lo que cambió en el rango el margen del Taller en las prendas que las tiendas todavía no venden (ADR-0734, act. 4). La base lo suma al costo
 * de «Venta interna», que además resta su venta: costo menos ventas de esa fila es ese cambio. Sin la fila (no hubo venta interna, o quien mira
 * no ve todo), cero.
 */
export function margenSinVenderDe(filas: readonly Pick<FilaER, "unidad" | "ventas" | "costo">[]): number {
  const vi = filas.find((f) => f.unidad === "venta_interna");
  return vi ? Math.round((vi.costo - vi.ventas) * 100) / 100 : 0;
}

/** La llave de una columna: la ubicación, o «empresa» / «venta_interna» / «consolidado». */
export const claveUnidad = (f: Pick<FilaER, "ubicacionId" | "unidad">): string => f.ubicacionId ?? f.unidad;

/** «Tienda Trujillo» → «Trujillo»; el consolidado se llama CAYLA (como en el spike). */
export function nombreCorto(f: Pick<FilaER, "nombre" | "unidad">): string {
  if (f.unidad === "consolidado") return "CAYLA";
  return f.nombre.replace(/^Tienda\s+/i, "");
}

// ---- «Ver»: qué se mira (la cabecera dice dónde se trabaja) --------------------------------------------------------------

/**
 * `?ver=` → qué columnas. Quien ve todo (`veFinanzasDeTodo`: el líder, o un rol con Configuración, Cierre de mes o CAYLA Global): una
 * ubicación (por defecto, la sede donde trabaja), «todas» o «empresa»; siempre con CAYLA al lado. Quien tiene solo «Reportes
 * financieros» ve solo su tienda: la base ya no le manda otra cosa.
 */
export function leerVerER(param: string | undefined, filas: readonly FilaER[], veTodo: boolean, sedeActual: string | null): string {
  if (!veTodo) return filas.find((f) => f.ubicacionId)?.ubicacionId ?? "todas";
  if (param === "todas" || param === "empresa") return param;
  const candidata = param ?? sedeActual;
  if (candidata && filas.some((f) => f.ubicacionId === candidata)) return candidata;
  return "todas";
}

/** Las columnas del cuadro, en orden: lo que se mira y, si existe, CAYLA al final. */
export function columnasER(filas: readonly FilaER[], ver: string): FilaER[] {
  const cons = filas.find((f) => f.unidad === "consolidado");
  const unidades = filas.filter((f) => f.unidad !== "consolidado");
  const vistas =
    ver === "todas"
      ? unidades
      : ver === "empresa"
        ? unidades.filter((f) => f.unidad === "empresa")
        : unidades.filter((f) => f.ubicacionId === ver);
  return cons ? [...(vistas.length ? vistas : unidades), cons] : vistas.length ? vistas : unidades;
}

// ---- Las filas del cuadro ------------------------------------------------------------------------------------------------

export type ConceptoER = {
  clave: string;
  nombre: string;
  /** La cuenta que se muestra en la columna «Cuenta» (vacía en subtotales). */
  cuenta: string;
  tipo: "linea" | "sub" | "total";
  /** Las cuentas del diario de las que sale (para «de dónde sale»). */
  cuentas: string[];
  /** El valor con el signo con que se muestra: lo que resta, en negativo. */
  valor: (f: FilaER) => number;
};

/** Nombre de cada cuenta de gasto como lo lee quien decide (el orden del spike). */
const NOMBRE_GASTO: Record<string, string> = {
  "62": "Planilla (Dynamic)",
  "635": "Alquileres",
  "636": "Servicios básicos",
  "632": "Honorarios y asesoría",
  "637": "Publicidad",
  "631": "Transporte",
  "656": "Suministros",
  "634": "Mantenimiento",
  "639": "Comisiones bancarias",
  // ADR-0552, tarea 14: la comisión de la máquina, estimada el día de la venta, que se ajusta al depositar. El nombre corto lo eligió
  // Felipe (2026-12-07); el del plan de cuentas sigue largo, para el contador, y lo de «se ajustan» va en «de dónde sale».
  "6392": "Comisiones de máquinas (estimadas)",
  "6393": "Gastos del CEO",
  "64": "Tributos y licencias",
  "651": "Seguros",
  "681": "Depreciación",
  "655": "Bajas de activos fijos",
  // F7: lo que sobra o falta al cerrar o abrir una caja (un sobrante resta).
  "6599": "Faltantes y sobrantes de caja",
  // ADR-0311: lo que CAYLA cede al cobrar el efectivo al múltiplo de S/ 0.10, hacia abajo (la ley). Cuenta provisional hasta el contador.
  "6598": "Redondeo de efectivo",
};
/** Siempre se muestran (aunque estén en cero, con «—»): lo que un mes normal tiene. Las demás, solo si hay algo. */
const GASTOS_SIEMPRE = ["62", "635", "636", "632", "637", "631", "656", "634"];
const GASTOS_AL_FINAL = ["681", "655"];

const montoCuenta = (f: FilaER, cuenta: string) => f.detalleGastos.filter((d) => d.cuenta === cuenta).reduce((a, d) => a + d.monto, 0);

export function conceptosER(columnas: readonly FilaER[]): ConceptoER[] {
  const presentes = new Set(columnas.flatMap((f) => f.detalleGastos.filter((d) => d.monto !== 0).map((d) => d.cuenta)));
  const otras = [...presentes].filter((c) => !GASTOS_SIEMPRE.includes(c) && !GASTOS_AL_FINAL.includes(c)).sort();
  const alFinal = GASTOS_AL_FINAL.filter((c) => c === "681" || presentes.has(c));
  const nombreDe = (c: string) =>
    NOMBRE_GASTO[c] ?? columnas.flatMap((f) => f.detalleGastos).find((d) => d.cuenta === c)?.nombre ?? `Cuenta ${c}`;
  const gasto = (c: string): ConceptoER => ({
    clave: `g${c}`,
    nombre: nombreDe(c),
    cuenta: c,
    tipo: "linea",
    cuentas: [c],
    valor: (f) => -montoCuenta(f, c),
  });
  return [
    {
      clave: "ventas",
      nombre: "Ventas",
      cuenta: "7011",
      tipo: "linea",
      // 7019: lo que el Taller les vende a las tiendas (ADR-0734). Es la venta de su columna; «Venta interna» la resta en CAYLA.
      cuentas: ["7011", "7012", CUENTA_VENTA_INTERNA],
      valor: (f) => f.ventas,
    },
    {
      clave: "costo",
      nombre: "Costo de lo vendido",
      cuenta: "691",
      tipo: "linea",
      cuentas: ["691"],
      valor: (f) => -f.costo,
    },
    {
      clave: "fletes",
      nombre: "Fletes de compra",
      cuenta: "609",
      tipo: "linea",
      cuentas: ["609"],
      valor: (f) => -f.fletes,
    },
    {
      clave: "mermas",
      nombre: "Mermas",
      // Las pérdidas de inventario van a la 6951 «Desvalorización de inventarios — mercaderías» (migración 20261023012000,
      // provisional hasta el OK del contador). Antes iban a la 659: se sigue leyendo para que «De dónde sale» no quede vacío
      // si la web y la base se publican en distinto orden, y mientras la 659 siga en el plan.
      cuenta: "6951",
      tipo: "linea",
      cuentas: ["6951", "659"],
      valor: (f) => -f.mermas,
    },
    {
      clave: "margen",
      nombre: "Margen bruto",
      cuenta: "",
      tipo: "sub",
      cuentas: [],
      valor: (f) => f.margen,
    },
    ...[...GASTOS_SIEMPRE, ...otras, ...alFinal].map(gasto),
    {
      clave: "utilidad",
      nombre: "Utilidad operativa",
      cuenta: "",
      tipo: "total",
      cuentas: [],
      valor: (f) => f.resultado,
    },
  ];
}

// ---- Cómo se escribe ------------------------------------------------------------------------------------------------------

/** «S/ 44,100» y «−S/ 19,850» (el signo menos de verdad, no el guion), sin céntimos: como el spike. */
export function solesER(v: number): string {
  const r = Math.round(v);
  return `${r < 0 ? "−" : ""}S/\u00a0${Math.abs(r).toLocaleString("es-PE")}`;
}

/** «53,7 %» (coma decimal, como el spike), o null si no hay base (dividir entre cero no es un porcentaje). */
export function porcentaje(parte: number, base: number): string | null {
  if (!base) return null;
  const p = (parte / base) * 100;
  return `${p < 0 ? "−" : ""}${Math.abs(p).toFixed(1).replace(".", ",")} %`;
}

const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** «2026-08» → «ago.» */
export const mesCorto = (mes: string) => `${MESES_CORTOS[Number(mes.slice(5, 7)) - 1]}.`;
/** «2026-08» → «Agosto 2026» */
export const mesTitulo = (mes: string) => {
  const m = MESES[Number(mes.slice(5, 7)) - 1] ?? "";
  return `${m.charAt(0).toUpperCase()}${m.slice(1)} ${mes.slice(0, 4)}`;
};
/** «2026-08» → «agosto» */
export const mesNombre = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? "";

/** El mes anterior a «2026-01» es «2025-12». */
export function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** «+S/ 1,200 vs ago.» / «−S/ 300 vs ago.»; null si no hay con qué comparar. */
export function deltaTexto(actual: number, anterior: number | null | undefined, mesPrevio: string): string | null {
  if (anterior == null) return null;
  const d = Math.round(actual - anterior);
  return `${d >= 0 ? "+" : "−"}${Math.abs(d).toLocaleString("es-PE")} vs ${mesCorto(mesPrevio)}`;
}

// ---- Avisos: lo que vuelve honestas las cifras ----------------------------------------------------------------------------

export type AvisoER = { tono: "rojo" | "ambar" | "pizarra"; texto: string };

/**
 * Un margen inflado en silencio es peor que un aviso, y un número calculado sobre datos que no cuadran es peor que
 * ninguno. `enCurso`: el mes todavía no termina (la planilla de Dynamic se suma cuando se paga).
 */
export function avisosER(columnas: readonly FilaER[], enCurso: boolean): AvisoER[] {
  const out: AvisoER[] = [];
  const unidades = columnas.filter((f) => f.unidad !== "consolidado");
  const donde = (fs: FilaER[]) => fs.map((f) => nombreCorto(f)).join(", ");
  const descuadradas = unidades.filter((f) => f.descuadres > 0);
  if (descuadradas.length) {
    const total = descuadradas.reduce((a, f) => a + f.descuadres, 0);
    out.push({
      tono: "rojo",
      texto: `${total === 1 ? "Hay 1 operación" : `Hay ${total} operaciones`} cuyo cobro no suma lo que se vendió (${donde(descuadradas)}). Estas cifras no son confiables hasta revisarlo.`,
    });
  }
  const sinCosto = unidades.filter((f) => f.sinCosto > 0);
  if (sinCosto.length) {
    const total = sinCosto.reduce((a, f) => a + f.sinCosto, 0);
    out.push({
      tono: "ambar",
      texto: `${total === 1 ? "1 prenda vendida" : `${total} prendas vendidas`} sin costo cargado (${donde(sinCosto)}): su costo no se resta y el margen sale más alto de lo real.`,
    });
  }
  const mermasSinCosto = unidades.filter((f) => f.mermasSinCosto > 0);
  if (mermasSinCosto.length) {
    const total = mermasSinCosto.reduce((a, f) => a + f.mermasSinCosto, 0);
    out.push({
      tono: "ambar",
      texto: `${total === 1 ? "1 prenda perdida" : `${total} prendas perdidas`} sin costo cargado (${donde(mermasSinCosto)}): las mermas están subestimadas.`,
    });
  }
  const visible = columnas.some((f) => f.planillaVisible);
  if (!visible && columnas.length) {
    out.push({
      tono: "pizarra",
      texto: "La planilla la muestra Dynamic solo a quien la administra: estos números no la restan.",
    });
  } else if (columnas.some((f) => f.planillaEstimada > 0)) {
    out.push({
      tono: "pizarra",
      texto: "Los sueldos marcados «provisionado» son lo que corresponde pagar hasta hoy según las boletas de Dynamic; las horas de hoy se calculan con lo que lleva cada persona y se corrigen al cerrar su jornada. Cuando Dynamic pague el período entra lo pagado de verdad y la provisión desaparece.",
    });
  } else if (enCurso && columnas.every((f) => f.planilla === 0)) {
    out.push({
      tono: "pizarra",
      texto: "La planilla de este mes se suma cuando Dynamic la pague (su período va del 29 al 28).",
    });
  }
  return out;
}

/** ¿Esta cuenta ve la planilla en Dynamic? `null` si no se sabe (la lectura falló o no hay filas): no se afirma ni una cosa ni la otra. */
export function veLaPlanilla(lectura: { datos: readonly Pick<FilaER, "planillaVisible">[]; falla: string | null }): boolean | null {
  if (lectura.falla || !lectura.datos.length) return null;
  return lectura.datos.some((f) => f.planillaVisible);
}

/** Lo mismo en la pantalla y en la primera línea de cada archivo (tarea 23; ocultar la planilla es a propósito, ADR-0133; callarlo, no). */
export const AVISO_SIN_SUELDOS = "Sin sueldos: esta cuenta no ve la planilla en Dynamic, así que estas cifras no la restan.";
/** La lectura de los sueldos se cayó (tarea 43): no es culpa de la cuenta, y las cifras se siguen viendo. */
export const AVISO_SUELDOS_SIN_LEER = "No se pudieron leer los sueldos: estas cifras no los restan.";

/** Lo que un archivo del contador dice en su primera línea sobre los sueldos. */
export function primerasLineasDeSueldos(lectura: { datos: readonly Pick<FilaER, "planillaVisible">[]; falla: string | null; sueldosSinLeer?: boolean }): string[] {
  if (lectura.sueldosSinLeer) return [AVISO_SUELDOS_SIN_LEER];
  const ve = veLaPlanilla(lectura);
  return ve === false ? [AVISO_SIN_SUELDOS] : ve === null ? ["No se pudo comprobar si estas cifras llevan sueldos."] : [];
}

// ---- De dónde sale cada cifra ---------------------------------------------------------------------------------------------

export type LineaDiario = {
  fecha: string;
  ubicacionId: string | null;
  asiento: string;
  regla: string;
  cuenta: string;
  debe: number;
  haber: number;
  origenTabla: string;
  origenId: string;
  glosa: string;
};

/** El orden de las líneas del libro diario: el de `fn_diario_entero` (ADR-0761), que lo trae entero en una lectura, y el de sus páginas mientras la base
 *  no tenga esa puerta (`diario-entero.ts`). Entran todas las columnas que distinguen una línea de otra: sin un orden único, dos páginas pueden repetir
 *  una línea o saltarse otra y la suma sale distinta. Si cambia aquí, cambia en la función. */
export const ORDEN_DIARIO = ["fecha", "asiento", "cuenta", "debe", "haber", "origen_id", "regla", "ubicacion_id", "glosa"] as const;

export function leerLineaDiario(r: Fila): LineaDiario {
  return {
    fecha: String(r.fecha ?? ""),
    ubicacionId: texto(r.ubicacion_id),
    asiento: String(r.asiento ?? ""),
    regla: String(r.regla ?? ""),
    cuenta: String(r.cuenta ?? ""),
    debe: n(r.debe),
    haber: n(r.haber),
    origenTabla: String(r.origen_tabla ?? ""),
    origenId: String(r.origen_id ?? ""),
    glosa: String(r.glosa ?? ""),
  };
}

/** Un período de un mes (`fn_periodos_mes`): qué unidad es y en qué estado está. */
export type PeriodoMes = { alcance: string; ubicacionId: string | null; estado: string };

export function leerPeriodoMes(r: Fila): PeriodoMes {
  return { alcance: String(r.alcance ?? ""), ubicacionId: texto(r.ubicacion_id), estado: String(r.estado ?? "") };
}

/**
 * Las unidades de un mes que ya están CERRADAS, con la misma llave que `claveUnidad` (la tienda por su id; «empresa» y «consolidado» por su
 * nombre). Sus columnas muestran lo que se congeló al cerrar (auditoría de Finanzas 2026-10-16, G09): no cambian aunque después se corrija algo.
 */
export function clavesCerradas(periodos: readonly PeriodoMes[]): string[] {
  return periodos
    .filter((p) => p.estado === "cerrado")
    .map((p) => (p.alcance === "ubicacion" ? p.ubicacionId : p.alcance))
    .filter((k): k is string => !!k);
}

/** La nota que acompaña a un cuadro con columnas cerradas. */
export const NOTA_MES_CERRADO =
  "Las columnas «cerrado» muestran lo que se congeló al cerrar el mes: no cambian aunque después se corrija algo. Si hay que corregirlo, se reabre en Cierre de mes.";

/** Qué operación generó cada línea, en palabras de la tienda. */
export const TEXTO_REGLA: Record<string, string> = {
  venta: "Ventas",
  anulacion: "Ventas anuladas",
  devolucion: "Devoluciones",
  cambio: "Cambios",
  // Las cuatro razones de pérdida de `fn_perdida_razon` (ADR-0328 act. 14); la regla del diario conserva su nombre.
  merma_merma: "Quitadas a mano, sin contar",
  merma_cuarentena: "Prendas dañadas botadas o donadas",
  merma_conteo: "Faltantes de conteo",
  merma_traslado: "Faltó en un traslado (en la sede que lo envió)",
  // ADR-0734: la caja con precio que una tienda recibe del Taller (su venta y lo que le costó; en la tienda, lo que entra a ese precio).
  venta_interna: "Cajas del Taller que recibió una tienda",
  // ADR-0734 (3c) y ADR-0738 (7c): lo que una tienda le devolvió al Taller (una falla o lo que no se vendió), el día en que el Taller lo recibe:
  // deshace lo pagado y libera lo que estaba a prueba, por lo recibido.
  vuelta_al_taller: "Lo que las tiendas le devolvieron al Taller",
  [REGLA_VENTA_INTERNA_RESTADA]: "Venta interna restada: CAYLA no se vende a sí misma",
  // ADR-0734 (act. 4): lo que cambió el margen del Taller en lo que las tiendas no vendieron (si creció, suma al costo; si bajó, resta).
  [REGLA_MARGEN_SIN_VENDER]: "Margen del Taller en prendas sin vender",
  // ADR-0560: lo cobrado de prendas de CLAURE no es ingreso de CAYLA: se reclasifica a lo que se le debe a Claudia (cuenta 479). Manda sobre el ADR-0558.
  claure_venta: "Ventas de CLAURE (se le debe a Claudia lo cobrado, con IGV; el IGV lo pone CAYLA)",
  claure_anulacion: "Ventas anuladas de CLAURE",
  claure_devolucion: "Devoluciones de CLAURE",
  claure_cambio: "Cambios con prendas de CLAURE (la plata sigue a la prenda que se lleva el cliente)",
  claure_gasto: "Gastos de CLAURE que pagó CAYLA (su parte)",
  pago_claure: "Pagos a CLAURE",
  traslado_claudia: "Efectivo del cajón que se quedó con Claudia",
  // Un mes cerrado antes del ADR-0560 conserva lo que congeló con el ADR-0558 (mercadería de CLAURE a su costo, cuenta 4699).
  claure_merma: "Pérdidas de mercadería de CLAURE (las responde CAYLA)",
  anticipo: "Adelantos de separaciones",
  anticipo_devuelto: "Adelantos devueltos",
  // ADR-0408 act. 10: lo que un cliente paga por su pedido web antes de que sea una venta (y lo que se anula).
  pedido_web_pago: "Pagos de pedidos web",
  pedido_web_pago_anulado: "Pagos de pedidos web anulados",
  gasto: "Gastos",
  compra: "Facturas de mercadería",
  activo: "Activos fijos",
  depreciacion: "Depreciación de activos",
  baja_activo: "Activos dados de baja",
  planilla: "Planilla de Dynamic",
  nota_credito_prov: "Notas de crédito de proveedores",
  pago_proveedor: "Pagos a proveedores",
  reembolso_prov: "Reembolsos de proveedores",
  // F7: la plata que cambia de lugar o entra y sale del dueño, y las diferencias de caja.
  diferencia_caja: "Diferencias al cerrar o abrir la caja",
  traslado_banco: "Cierres de caja depositados al banco",
  aporte: "Aportes del dueño",
  prestamo: "Préstamos del dueño",
  retiro: "Retiros de utilidades",
  devolucion_prestamo: "Devoluciones de préstamo al dueño",
  deposito: "Depósitos al banco",
  abono_tarjeta: "Abonos del POS",
  // ADR-0552, tarea 14: lo estimado el día de la venta y lo que sale al depositar llevan la misma regla.
  comision_estimada: "Comisión estimada de lo cobrado con la máquina, que sale al depositar",
  pago_tarjeta: "Pagos de la tarjeta de crédito",
  entre_cuentas: "Pasos entre cuentas",
  faltante_por_explicar: "Plata que falta, por explicar",
  sobrante_por_explicar: "Plata que sobra, por explicar",
};

/** Las tablas de las que sale cada concepto (lo que el spike llama «De dónde sale»). La columna cambia la respuesta en el Taller y en «Venta interna». */
export function fuentesDe(clave: string, unidad?: UnidadER): string[] {
  if (unidad === "venta_interna" && clave === "ventas")
    return [
      "lo que el Taller les vendió a las tiendas: sus cajas con precio, el día en que una tienda las recibió, menos las fallas que le volvieron",
      "CAYLA no se vende a sí misma: esa venta se resta",
    ];
  if (unidad === "venta_interna" && clave === "costo")
    return [
      // Va tras «Sale de»: empezar con «el» dejaba «Sale de el».
      "esa misma venta, restada: lo que una tienda le paga al Taller no es un costo para CAYLA",
      "más lo que creció en estas fechas el margen del Taller en las prendas que las tiendas todavía no venden (si bajó, resta): esa ganancia es de CAYLA cuando las venden",
      "lo que le costaron esas prendas al Taller está en su columna",
    ];
  if (unidad === "taller" && clave === "ventas")
    return [
      "las cajas con precio que mandó el Taller, a ese precio, el día en que una tienda las recibió",
      "menos las fallas que una tienda le devolvió, el día en que el Taller las recibió",
      "una caja sin precio no es venta: llega a lo que le costó al Taller",
    ];
  if (unidad === "taller" && clave === "costo") return ["lo que le costaron al Taller las prendas de esas cajas (sus órdenes)", "el costo con que salió cada caja, no el de hoy"];
  if (clave === "ventas")
    return ["venta_items, sin el IGV", "menos las anulaciones, devoluciones y cambios de este mes, aunque la venta sea de otro"];
  if (clave === "costo") return ["venta_items.costo_unitario", "el costo sellado el día de cada venta, no el de hoy"];
  if (clave === "fletes")
    return ["gastos «Traer la mercadería» (609): flete, agencia, cargador y embalaje, anotados desde Órdenes de compra (gastos del viaje)", "nunca en el costo de la prenda (decisión 20 del ADR-0362)"];
  if (clave === "mermas")
    return [
      "todo lo que salió sin venderse (fn_perdida_razon, la misma cuenta que la pestaña Pérdidas): faltantes de conteo, restas a mano, dañadas botadas o donadas, lo que faltó en un traslado y la venta anulada cuya prenda no volvió",
      "al costo que tenía la prenda ese día (la venta anulada, al costo sellado en la venta)",
    ];
  if (clave === "g62")
    return [
      "planilla_por_sede (Dynamic): el costo real de la sede (lo pagado con la AFP y la renta de 4ª que se retienen, el EsSalud del empleador y las provisiones), del período que termina en el mes",
      "mientras Dynamic no pague el período, una provisión del costo real con las boletas de cada persona hasta hoy (no entra al diario)",
    ];
  if (clave === "g681") return ["activos_fijos", "costo ÷ vida útil, mes a mes, desde el mes siguiente a la compra"];
  if (clave === "g655") return ["activos_fijos dados de baja", "lo que faltaba depreciar el día de la baja"];
  if (clave === "g6599") return ["cajas: lo contado − lo que decía el sistema al cerrar, y lo contado al abrir − el fondo que quedó", "un sobrante resta"];
  if (clave === "g6392")
    return [
      "venta_pagos cobrados con la máquina: la comisión de cada operación con la tarifa de ese día (pos_tarifas), más su IGV y el cargo fijo, el mismo día de la venta",
      "se ajusta al depositar: ese día sale lo estimado, y lo que la máquina cobró de verdad entra en Comisiones bancarias (639)",
    ];
  if (clave === "g6598")
    return ["venta_pagos: lo que no se cobró por redondear el efectivo al múltiplo de S/\u00a00.10, hacia abajo (Ley 29571)", "una venta anulada lo devuelve: queda en cero"];
  return ["gastos vigentes con fecha del mes, sin el IGV de su factura", "menos las notas de crédito de su proveedor"];
}

/** El monto de una línea con el signo natural de su cuenta: una venta suma por el haber; un costo o gasto, por el debe. */
export const montoNatural = (l: LineaDiario, cuentasIngreso = ["7011", "7012", CUENTA_VENTA_INTERNA]) =>
  cuentasIngreso.includes(l.cuenta) ? l.haber - l.debe : l.debe - l.haber;

/**
 * Las líneas del diario detrás de una cifra: las de esas cuentas y esa columna, agrupadas por la operación que las generó,
 * con las más grandes a la vista. `unidad`: la llave de la columna (una ubicación, «empresa», «venta_interna» o «consolidado»).
 * «Venta interna» no tiene líneas propias (ADR-0734): resta la venta del Taller a las tiendas (sus líneas de la 7019) de las ventas y del costo,
 * así que esas líneas entran con el signo cambiado en su columna y en la de CAYLA, que es la suma. `monto` dice cuánto suma cada una. Su costo
 * suma además `margenSinVender` (act. 4, `margenSinVenderDe`): no es una línea del diario, así que es un grupo sin líneas (`n` 0) y no entra a
 * «las más grandes».
 */
export function origenDeCifra(
  lineas: readonly LineaDiario[],
  cuentas: readonly string[],
  unidad: string,
  { mayores = 6, margenSinVender = 0 }: { mayores?: number; margenSinVender?: number } = {},
) {
  const propias: (LineaDiario & { monto: number })[] = lineas
    .filter(
      (l) =>
        unidad !== "venta_interna" &&
        cuentas.includes(l.cuenta) &&
        (unidad === "consolidado" || (unidad === "empresa" ? l.ubicacionId === null : l.ubicacionId === unidad)),
    )
    .map((l) => ({ ...l, monto: montoNatural(l) }));
  // Las dos cifras que «Venta interna» toca: la venta (cuentas con la 7019) y el costo (691).
  const resta = (unidad === "venta_interna" || unidad === "consolidado") && (cuentas.includes(CUENTA_VENTA_INTERNA) || cuentas.includes("691"));
  if (resta)
    for (const l of lineas.filter((x) => x.cuenta === CUENTA_VENTA_INTERNA))
      propias.push({ ...l, regla: REGLA_VENTA_INTERNA_RESTADA, glosa: `Se resta en CAYLA: ${l.glosa}`, monto: -montoNatural(l) });
  const grupos = new Map<string, { regla: string; texto: string; monto: number; n: number }>();
  for (const l of propias) {
    const g = grupos.get(l.regla) ?? {
      regla: l.regla,
      texto: TEXTO_REGLA[l.regla] ?? l.regla,
      monto: 0,
      n: 0,
    };
    g.monto += l.monto;
    g.n += 1;
    grupos.set(l.regla, g);
  }
  // El costo de «Venta interna» y el de CAYLA suman lo que cambió el margen del Taller sin vender (act. 4): sin esto, el desglose no da la cifra.
  const margen = (unidad === "venta_interna" || unidad === "consolidado") && cuentas.includes("691") && Math.abs(margenSinVender) >= 0.005 ? margenSinVender : 0;
  if (margen !== 0)
    grupos.set(REGLA_MARGEN_SIN_VENDER, { regla: REGLA_MARGEN_SIN_VENDER, texto: TEXTO_REGLA[REGLA_MARGEN_SIN_VENDER] ?? REGLA_MARGEN_SIN_VENDER, monto: margen, n: 0 });
  return {
    total: propias.reduce((a, l) => a + l.monto, 0) + margen,
    porRegla: [...grupos.values()].sort((a, b) => Math.abs(b.monto) - Math.abs(a.monto)),
    mayores: [...propias].sort((a, b) => Math.abs(b.monto) - Math.abs(a.monto)).slice(0, mayores),
  };
}

// ---- Punto de equilibrio (lo usará el Resumen, F10) ------------------------------------------------------------------------

/**
 * Cuánto hay que vender en el mes para cubrir los gastos con el margen que se tiene: gastos ÷ margen %. `null` si no hubo
 * ventas o el margen no es positivo (con margen cero o negativo, vender más no cubre nada).
 *
 * Los gastos van SIN las prendas que aparecieron (6959): la base las resta de los gastos, pero no se repiten cada mes y, contadas, la
 * cifra saldría más baja que la de un mes normal (Felipe 2026-12-07, ADR-0585). Es la regla del Resumen, de «¿Qué pasa si…?» y de la
 * nota de Ganancias y pérdidas. Por eso pide el `detalleGastos`, también a una fila armada a mano: un mes sin prendas que aparecieron
 * lo dice con `[]`. Si alguien lo fuerza sin él, falla en vez de dar una cifra más baja (Felipe 2026-12-07: «Sí, hazlo aquí»).
 */
export function puntoDeEquilibrio(f: Pick<FilaER, "ventas" | "margen" | "gastos" | "detalleGastos">): { ventas: number; cubre: number } | null {
  if (f.ventas <= 0 || f.margen <= 0) return null;
  const pe = (f.gastos + prendasQueAparecieron(f.detalleGastos)) / (f.margen / f.ventas);
  return {
    ventas: Math.round(pe * 100) / 100,
    cubre: pe > 0 ? f.ventas / pe : 1,
  };
}

/**
 * La cifra de «cuánto hay que vender» como se dice, a la centena de ARRIBA: si dijera menos, vender esa cifra no alcanzaría, y un mes que
 * pierde por poco diría que hacía falta vender menos de lo que vendió (Felipe 2026-12-07). Es una sola regla para las pantallas que la
 * dicen: la nota de Ganancias y pérdidas, la tarjeta de cada sede (`ventaQueCubre`), el mes entero (`ventaParaElMesEntero`), el aviso
 * del Resumen de una tienda que perdió y la frase de «¿Qué pasa si…?» (`utilidadConCambios`). Si la pantalla habla con IGV, se convierte
 * antes de redondear, o la centena se correría.
 */
export function centenaQueAlcanza(n: number): number {
  // En céntimos enteros: un monto justo en la centena que las cuentas con decimales dejan en 30,000.000000000004 no sube a 30,100.
  return Math.ceil(Math.round(n * 100) / 10_000) * 100;
}

// ---- Descargar (Excel abre el CSV) -----------------------------------------------------------------------------------------

const celdaCsv = (v: string | number) => {
  const s = typeof v === "number" ? v.toFixed(2) : v;
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Separado por «;» (Excel en español), con los montos exactos (dos decimales, punto). */
export function csvDe(filas: (string | number)[][]): string {
  return `﻿${filas.map((f) => f.map(celdaCsv).join(";")).join("\r\n")}\r\n`;
}

export function csvEstado(conceptos: readonly ConceptoER[], columnas: readonly FilaER[], mes: string): string {
  return csvDe([
    [`Estado de resultados · ${mesTitulo(mes)}`],
    ["Concepto", "Cuenta", ...columnas.map((c) => nombreCorto(c))],
    ...conceptos.map((k) => [k.nombre, k.cuenta, ...columnas.map((c) => Math.round(k.valor(c) * 100) / 100)]),
  ]);
}

// ---- Campañas -------------------------------------------------------------------------------------------------------------

export type MomentoCampana = "pasada" | "en_curso" | "viene" | "sin_fechas";
export type CampanaFila = {
  id: string;
  nombre: string;
  desde: string | null;
  hasta: string | null;
  descuentoPct: number | null;
  momento: MomentoCampana;
  dias: number | null;
  tiendas: number;
  ventas: number | null;
  normal: number | null;
  descuento: number;
  prendas: number | null;
  margenPct: number | null;
  margenNormalPct: number | null;
  margenExtra: number | null;
  metaPct: number | null;
  metaCampana: number | null;
  metaNormal: number | null;
  conEfecto: boolean;
};

const nulo = (v: unknown): number | null => (v == null ? null : Number(v));
export function leerCampana(r: Fila): CampanaFila {
  const momento = (["pasada", "en_curso", "viene", "sin_fechas"] as const).find((m) => m === r.momento) ?? "sin_fechas";
  return {
    id: String(r.etiqueta_id),
    nombre: String(r.nombre ?? ""),
    desde: texto(r.desde),
    hasta: texto(r.hasta),
    descuentoPct: nulo(r.descuento_pct),
    momento,
    dias: nulo(r.dias),
    tiendas: n(r.tiendas),
    ventas: nulo(r.ventas),
    normal: nulo(r.normal),
    descuento: n(r.descuento),
    prendas: nulo(r.prendas),
    margenPct: nulo(r.margen_pct),
    margenNormalPct: nulo(r.margen_normal_pct),
    margenExtra: nulo(r.margen_extra),
    metaPct: nulo(r.meta_pct),
    metaCampana: nulo(r.meta_campana),
    metaNormal: nulo(r.meta_normal),
    conEfecto: !!r.con_efecto,
  };
}

/**
 * Con un descuento `d` (%), cada prenda deja (m − d) en vez de m (margen sobre el precio sin descuento). Para ganar lo mismo
 * que un día normal hay que vender m ÷ (m − d) veces lo normal: esto devuelve el «más» (0.4 = 40 % más). Con 52 % de margen,
 * 15 % pide +40 % y 30 %, +136 % (los ejemplos del plan). `Infinity` si el descuento se come todo el margen; `null` sin margen.
 */
export function extraNecesario(margenPct: number | null, descuentoPct: number | null): number | null {
  if (!descuentoPct) return 0;
  if (margenPct == null || margenPct <= 0) return null;
  const m = margenPct - descuentoPct / 100;
  return m > 0 ? margenPct / m - 1 : Number.POSITIVE_INFINITY;
}

/** Cuánto margen se pierde por prenda con ese descuento (el pie de la tabla: «con 15 % cada prenda deja 28,8 % menos»). */
export function margenQueSePierde(margenPct: number, descuentoPct: number): number {
  return margenPct > 0 ? Math.min(1, descuentoPct / 100 / margenPct) : 1;
}

export type VeredictoCampana = {
  tono: "verde" | "ambar" | "rojo" | "neutro";
  texto: string;
};

/** «Qué dice el sistema» de una campaña que viene (ADR-0195 K2). */
export function veredictoCampana(c: Pick<CampanaFila, "descuentoPct" | "conEfecto" | "metaPct" | "margenNormalPct">): VeredictoCampana {
  if (!c.descuentoPct) {
    return c.conEfecto ? { tono: "verde", texto: "sin descuento: todo lo extra es ganancia" } : { tono: "neutro", texto: "solo etiqueta" };
  }
  const extra = extraNecesario(c.margenNormalPct, c.descuentoPct);
  if (extra === null) return { tono: "neutro", texto: "sin ventas normales para comparar" };
  if (!Number.isFinite(extra)) return { tono: "rojo", texto: "con este descuento se vende bajo el costo" };
  if (!c.conEfecto || c.metaPct == null) return { tono: "ambar", texto: "la meta no sube: gana menos" };
  return extra <= c.metaPct / 100 + 1e-9
    ? { tono: "verde", texto: "si llega a la meta, gana más" }
    : { tono: "ambar", texto: "aunque llegue a la meta, gana menos" };
}

/** Las que pasaron (con ventas, en orden de fechas, como el spike), las que vienen (incluida la que está en curso) y las
 *  que no tienen fechas (no pueden tener efecto: se avisa). */
export function separarCampanas(lista: readonly CampanaFila[]) {
  return {
    pasadas: lista
      .filter((c) => c.momento === "pasada" && (c.ventas ?? 0) > 0)
      .sort((a, b) => (a.desde ?? "").localeCompare(b.desde ?? "")),
    vienen: lista
      .filter((c) => c.momento === "viene" || c.momento === "en_curso")
      .sort((a, b) => (a.desde ?? "").localeCompare(b.desde ?? "")),
    sinFechas: lista.filter((c) => c.momento === "sin_fechas"),
  };
}

/** «Día Internacional del Gato» → «Día del Gato» (el eje del gráfico es angosto, como en el spike). */
export const nombreEje = (nombre: string) => nombre.replace(/^Día Internacional del /, "Día del ");

/** La frase bajo el gráfico: las que dejaron menos que no hacerlas. Null si todas dejaron más. */
export function fraseCampanasMalas(pasadas: readonly CampanaFila[]): string | null {
  const malas = pasadas.filter((c) => (c.margenExtra ?? 0) < 0);
  if (!malas.length) return null;
  const lift = (c: CampanaFila) => (c.normal ? (c.ventas ?? 0) / c.normal - 1 : null);
  const pct = (x: number | null) =>
    x == null
      ? "—"
      : `${x >= 0 ? "+" : "−"}${Math.abs(x * 100)
          .toFixed(1)
          .replace(".", ",")} %`;
  const enLista = (xs: string[]) => (xs.length === 1 ? xs[0] : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
  const lista = enLista(malas.map((c) => nombreEje(c.nombre)));
  const descuento = malas.reduce((a, c) => a + c.descuento, 0);
  const perdido = -malas.reduce((a, c) => a + (c.margenExtra ?? 0), 0);
  return `${lista} ${malas.length === 1 ? "vendió" : "vendieron"} ${enLista(malas.map((c) => pct(lift(c))))} contra un día normal${
    descuento ? ` y se descontaron ${solesER(descuento)}` : ""
  }: ${malas.length === 1 ? "dejó" : "dejaron"} ${solesER(perdido)} menos que no hacerlas.`;
}

export function csvCampanas(pasadas: readonly CampanaFila[], vienen: readonly CampanaFila[]): string {
  return csvDe([
    ["Campañas que pasaron"],
    ["Campaña", "Desde", "Hasta", "Vendió (sin IGV)", "Normal", "Descuento", "Margen extra"],
    ...pasadas.map((c) => [c.nombre, c.desde ?? "", c.hasta ?? "", c.ventas ?? 0, c.normal ?? 0, c.descuento, c.margenExtra ?? 0]),
    [],
    ["Campañas que vienen"],
    ["Campaña", "Desde", "Hasta", "Descuento %", "Vender más para ganar lo mismo %", "La meta sube %", "Meta (sin IGV)", "Meta normal"],
    ...vienen.map((c) => {
      const e = extraNecesario(c.margenNormalPct, c.descuentoPct);
      return [
        c.nombre,
        c.desde ?? "",
        c.hasta ?? "",
        c.descuentoPct ?? 0,
        e == null || !Number.isFinite(e) ? "" : Math.round(e * 1000) / 10,
        c.metaPct ?? 0,
        c.metaCampana ?? 0,
        c.metaNormal ?? 0,
      ];
    }),
  ]);
}
