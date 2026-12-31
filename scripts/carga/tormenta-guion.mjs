/**
 * El guion de la tormenta (`tormenta.mjs`, ADR-0786): qué lecturas lanza cada pantalla de Finanzas al abrirse, con qué fechas, qué va
 * a la vez y qué espera a qué. Es lógica pura: no toca la base.
 *
 * SALE DE LEER LA WEB (`apps/web/app/(app)/finanzas/**`, `apps/web/app/api/finanzas/te-toca/route.ts` y sus `apps/web/lib/`), con el
 * líder, el mes en curso y todas las sedes. Si una pantalla cambia lo que pide, este archivo se cambia con ella: la tormenta mide lo
 * que dice aquí, no lo que la web hace.
 */

// ---------------------------------------------------------------------------------------------------------------------------------
// Lógica pura: las fechas, como las calcula la web (`apps/web/lib/estados-periodo.ts`, `planilla-provision-reglas.ts`)
// ---------------------------------------------------------------------------------------------------------------------------------

const mesDe = (dia) => dia.slice(0, 7);
const primero = (mes) => `${mes}-01`;
const dosCifras = (n) => String(n).padStart(2, "0");
const elMenor = (a, b) => (a < b ? a : b);
function finDelMes(mes) {
  const [a, m] = mes.split("-").map(Number);
  return `${mes}-${dosCifras(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
}
function sumarMeses(mes, n) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${dosCifras(d.getUTCMonth() + 1)}`;
}
const sumarDias = (dia, n) => new Date(Date.parse(`${dia}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** `periodoAnterior` de un mes en curso que se mira del 1 a `hasta`: los mismos días del mes de antes. Nada antes de que Finanzas contara. */
function mismosDiasDelMesAnterior({ desde, hasta }, inicio) {
  if (inicio && desde <= inicio) return null;
  const mes = sumarMeses(mesDe(desde), -1);
  return { desde: primero(mes), hasta: elMenor(`${mes}-${hasta.slice(8, 10)}`, finDelMes(mes)) };
}

/** Los meses («2026-10») que toca un rango. */
export function mesesDelRango(desde, hasta) {
  const meses = [];
  for (let mes = mesDe(desde); mes <= mesDe(hasta); mes = sumarMeses(mes, 1)) meses.push(mes);
  return meses;
}

/** Los sueldos del mes en curso se piden hasta su último día (`hastaDeLaProvision`); cualquier otro tramo, tal cual. */
export function hastaDeLaProvision(desde, hasta, hoy) {
  return hasta !== hoy || desde !== primero(mesDe(hasta)) ? hasta : finDelMes(mesDe(hasta));
}

/** ¿Un mes entero (o el mes en curso, del 1 a hoy)? Es lo que decide qué función lee «lo tuyo» en Patrimonio. */
const esUnMes = (desde, hasta, hoy) => mesDe(desde) === mesDe(hasta) && desde === primero(mesDe(desde)) && (hasta === finDelMes(mesDe(hasta)) || hasta === hoy);

/**
 * Las fechas con que cada pantalla de Finanzas pide sus lecturas cuando se abre HOY sin tocar nada: el mes en curso y todas las sedes.
 * `inicio` es desde cuándo cuenta Finanzas (`parametros_finanzas.inicio_finanzas`): nada se compara con lo anterior.
 */
export function fechasDeLaWeb(hoy, inicio = null) {
  const mes = mesDe(hoy);
  const periodo = { desde: primero(mes), hasta: hoy };
  // Los dos períodos de antes (`periodosAnteriores`): los mismos días de los dos meses pasados, del más viejo al más nuevo.
  const uno = mismosDiasDelMesAnterior(periodo, inicio);
  const dos = uno ? mismosDiasDelMesAnterior(uno, inicio) : null;
  const mesPasado = sumarMeses(mes, -1);
  return {
    hoy,
    mes,
    ...periodo,
    anterior: uno,
    anteriores: [dos, uno].filter(Boolean),
    /** El último mes completo: el medidor del Balance y «¿Y si…?» del Flujo. */
    mesPasado: { desde: primero(mesPasado), hasta: finDelMes(mesPasado) },
    /** Los cierres de los dos meses de antes (`cortesAnteriores`). */
    cortes: [2, 1].map((k) => finDelMes(sumarMeses(mes, -k))).filter((corte) => !inicio || corte >= inicio),
    /** La línea de los meses (`mesesDelHilo`): los últimos 13, sin los que terminan antes de que Finanzas contara. */
    hilo: Array.from({ length: 13 }, (_, i) => sumarMeses(mes, i - 12))
      .filter((m) => !inicio || finDelMes(m) >= inicio)
      .map((m) => ({ desde: primero(m), hasta: elMenor(finDelMes(m), hoy) })),
    /** Los días de «Movimientos» del Resumen (`diasDelFeed`): los últimos 6, del más nuevo al más viejo, sin salir del mes. */
    feed: Array.from({ length: 6 }, (_, i) => sumarDias(hoy, -i)).filter((d) => d >= periodo.desde),
  };
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Lógica pura: el guion (qué lecturas lanza cada pantalla, con qué argumentos y en qué orden)
// ---------------------------------------------------------------------------------------------------------------------------------

/**
 * Las funciones que cuentan como lectura PESADA: las que arman el diario contable (`fn_asientos`) o el libro del dinero
 * (`fn_dinero_libro_armar`), y las que solas pasan de 100 ms con el volumen de la tormenta. Es lo medido el 2026-12-30; `--calibrar`
 * lo vuelve a medir y dice si esta lista ya no coincide. Todo lo demás es liviano. El veredicto es rojo si se corta cualquiera, pesada
 * o liviana; la lista separa las dos cuentas en el informe.
 */
export const PESADAS = new Set([
  // Arman el diario del mes en curso.
  "fn_estado_resultados",
  "fn_ajuste_costo_estimado_por_sede",
  "fn_igv_de_las_ventas",
  "fn_cuadre_ventas_finanzas",
  "fn_presupuesto_vs_real",
  "fn_resumen_finanzas_partes",
  "fn_balance_general",
  "fn_balance_por_tienda",
  "fn_conciliacion_contable",
  "fn_patrimonio_cambios",
  // Arman el libro del dinero.
  "fn_flujo_caja_proyeccion",
  "fn_flujo_caja_real",
  "fn_flujo_caja_real_dias",
  // No arman ninguno de los dos, pero solas pasan de 100 ms (las dos primeras, de 1 s): el cupo de la etapa 1 no las pone en fila.
  "fn_costo_estimado_resumen",
  "fn_finanzas_confianza",
  "fn_claure_ventas_en",
  "fn_impuestos_panel",
]);

/** Un valor escrito como lo recibe una función: fechas, ids y textos entre comillas; una lista, como `'{a,b}'`. */
function literal(v) {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return `'{${v.join(",")}}'`;
  return `'${String(v).replaceAll("'", "''")}'`;
}

/** Lo que responde la API se arma en la base (`json_agg`), como en PostgREST; al conductor solo le llega su tamaño. */
export const comoLaApi = (origen) => `select length(coalesce(json_agg(t), '[]')::text) as n from ${origen} t`;

const argumentosEscritos = (argumentos) =>
  Object.entries(argumentos)
    .map(([k, v]) => `${k} => ${literal(v)}`)
    .join(", ");

/** Una llamada a una función de `retail`, con argumentos por nombre (así los pasa PostgREST). */
export function sqlDeFuncion(nombre, argumentos = {}) {
  return comoLaApi(`retail.${nombre}(${argumentosEscritos(argumentos)})`);
}

/**
 * Una petición al servidor de la web (una página, o la ruta de «Te toca»): sus lecturas en el orden en que se piden. Cada paso dice
 * `tras` (espera a que terminen esos, hayan salido bien o no), `siBien` (solo se pide si esos salieron bien) y `turno` (los pasos con
 * la misma clave comparten uno de los 3 turnos del turnero del Resumen). La misma lectura dos veces en una petición sale una sola vez,
 * como con el `cache()` de React.
 */
export class Peticion {
  constructor(pantalla) {
    this.pantalla = pantalla;
    this.pasos = [];
    this.porSql = new Map();
  }

  leer(nombre, sql, { tras = [], siBien = [], turno = null } = {}, detalle = "") {
    const ya = this.porSql.get(sql);
    if (ya !== undefined) return ya;
    const id = this.pasos.length;
    this.pasos.push({ id, nombre, detalle, sql, pesada: PESADAS.has(nombre), tras: [...new Set([...tras, ...siBien])], siBien: [...new Set(siBien)], turno });
    this.porSql.set(sql, id);
    return id;
  }

  funcion(nombre, argumentos = {}, opciones) {
    return this.leer(nombre, sqlDeFuncion(nombre, argumentos), opciones, argumentosEscritos(argumentos));
  }

  /** Una función que la web lee por páginas (`leerRpcPorPaginas`): aquí, su primera página de 1.000 filas. */
  funcionPorPaginas(nombre, argumentos, orden, opciones) {
    const escritos = argumentosEscritos(argumentos);
    return this.leer(nombre, comoLaApi(`(select * from retail.${nombre}(${escritos}) order by ${orden} limit 1000)`), opciones, escritos);
  }

  tabla(nombre, consulta, opciones) {
    return this.leer(`tabla ${nombre}`, comoLaApi(`(${consulta})`), opciones, consulta);
  }

  /** Todos los pasos pedidos hasta ahora: lo que una página espera antes de dibujar lo que va en su `Suspense`. */
  get todos() {
    return this.pasos.map((p) => p.id);
  }
}

/** Entrar a una pantalla: la identidad (`exigirModulo`) y, donde la página los espera antes de todo, los parámetros de Finanzas. */
function entrar(pantalla) {
  const p = new Peticion(pantalla);
  const sesion = p.funcion("fn_mi_sesion");
  const parametros = p.funcion("fn_parametros_finanzas", {}, { siBien: [sesion] });
  return { p, sesion, parametros };
}

/** `getProvisionPlanilla`: los sueldos estimados, un mes entero por lectura (hasta 3 meses; más, el rango de una vez). */
function provision(p, c, desde, hasta, opciones) {
  const meses = mesesDelRango(desde, hasta);
  if (meses.length === 0 || meses.length > 3) return [p.funcion("fn_planilla_provision", { p_desde: desde, p_hasta: hasta, p_ubicacion_id: null }, opciones)];
  return meses.map((mes) => p.funcion("fn_planilla_provision", { p_desde: primero(mes), p_hasta: finDelMes(mes), p_ubicacion_id: null }, opciones));
}

/** `getEstadoResultados`: tres lecturas a la vez. Devuelve la del estado de resultados y todas. */
function estadoDeResultados(p, c, { desde, hasta }, opciones) {
  const er = p.funcion("fn_estado_resultados", { p_desde: desde, p_hasta: hasta }, opciones);
  const sueldos = provision(p, c, desde, hastaDeLaProvision(desde, hasta, c.fechas.hoy), opciones);
  const ajuste = p.funcion("fn_ajuste_costo_estimado_por_sede", { p_desde: desde, p_hasta: hasta }, opciones);
  return { er, todas: [er, ...sueldos, ajuste] };
}

/** `getEstadoResultadosAEstaFecha`: antes del día 28, además el mes entero (para repartir sus sueldos). */
function estadoDeResultadosAEstaFecha(p, c, { desde, hasta }, opciones) {
  const parcial = estadoDeResultados(p, c, { desde, hasta }, opciones);
  const mes = mesDe(hasta);
  if (mesDe(desde) !== mes || hasta >= `${mes}-28`) return parcial;
  const entero = estadoDeResultados(p, c, { desde: primero(mes), hasta: finDelMes(mes) }, opciones);
  return { er: parcial.er, todas: [...parcial.todas, ...entero.todas] };
}

/** `conIgvDeLasVentasDe`: cuando el estado de resultados llegó (y solo si llegó), el IGV de esas ventas y su cuadre. */
function conIgvDeLasVentas(p, { desde, hasta }, lectura) {
  const opciones = { tras: lectura.todas, siBien: [lectura.er] };
  return [p.funcion("fn_igv_de_las_ventas", { p_desde: desde, p_hasta: hasta }, opciones), p.funcion("fn_cuadre_ventas_finanzas", { p_desde: desde, p_hasta: hasta }, opciones)];
}

const PRENDAS_POR_REGISTRAR = ({ desde, hasta }) =>
  `select id from retail.prendas_por_regularizar where estado = 'pendiente' and vendido_en >= '${desde}T00:00:00-05:00' and vendido_en < '${sumarDias(hasta, 1)}T00:00:00-05:00'`;

const GRUPOS_DEL_RESUMEN = {
  rapido: ["cuentas", "por_pagar", "flujo", "igv", "campanas", "egresos", "fijos", "raros", "cierre", "sin_cuenta"],
  mes: ["resultados_mes", "presupuesto", "balance"],
  avisos: ["resultados_anterior"],
};

/**
 * Lo que lanza cada pantalla al abrirse hoy con el líder, el mes en curso y todas las sedes. Sale de leer `apps/web/app/(app)/finanzas/**`
 * y `apps/web/lib/` (cada función dice su archivo). `c`: `{ fechas, tiendas, sedes, algunaTiendaPerdio }`.
 */
export const PANTALLAS = {
  /** `finanzas/resumen/page.tsx`: la rápida y el mes al entrar; lo demás tras la rápida, lo pesado por un turnero de 3. */
  Resumen(c) {
    const f = c.fechas;
    const { p, sesion, parametros } = entrar("Resumen");
    const alEntrar = { siBien: [sesion] };
    const partes = (grupo) => ({ p_ubicacion_id: null, p_solo_empresa: false, p_partes: GRUPOS_DEL_RESUMEN[grupo] });
    const rapida = p.funcion("fn_resumen_finanzas_partes", partes("rapido"), alEntrar);
    const delMes = p.funcion("fn_resumen_finanzas_partes", partes("mes"), { ...alEntrar, turno: "mes" });
    p.funcion("fn_planilla_salidas_por_registrar", {}, alEntrar);
    p.funcion("fn_lo_que_falta_del_mes", { p_mes: f.desde }, alEntrar);
    const sedes = p.tabla("ubicaciones", "select id, nombre, tipo from retail.ubicaciones where activo", alEntrar);
    // La puerta (ADR-0661): lo demás arranca cuando la lectura rápida termina.
    const puerta = { tras: [rapida] };
    const sueldos = provision(p, c, primero(sumarMeses(f.mes, -1)), finDelMes(f.mes), puerta);
    const avisos = p.funcion("fn_resumen_finanzas_partes", partes("avisos"), { ...puerta, turno: "avisos" });
    // Con el IGV del mes anterior, solo si alguna tienda perdió (`conIgvDelMesAnterior`).
    if (c.algunaTiendaPerdio) conIgvDeLasVentas(p, f.mesPasado, { er: avisos, todas: [avisos, ...sueldos] });
    // El estado de resultados del mes ya viene en el grupo del mes: solo falta su IGV. Si el grupo se cayó, no se pide nada más (ADR-0774).
    conIgvDeLasVentas(p, f, { er: delMes, todas: [delMes, ...sueldos] });
    // Contra qué se compara: el mes pasado a la misma fecha, por el turnero.
    if (f.anterior) estadoDeResultados(p, c, f.anterior, { tras: [parametros, rapida], turno: "antes" });
    p.funcion("fn_planes_compra", {}, { ...puerta, turno: "inversion" });
    // La línea de ventas: una lectura por tienda, todas en un mismo turno.
    const activas = p.tabla("ubicaciones", "select id from retail.ubicaciones where activo and tipo = 'tienda' order by nombre", puerta);
    for (const tienda of c.tiendas) p.funcion("fn_rendimiento_serie", { p_ubicacion_id: tienda, p_desde: f.desde, p_hasta: f.hasta }, { tras: [activas], turno: "ventas" });
    // Lo que no pasa por el turnero.
    const confianza = p.funcion("fn_finanzas_confianza", { p_mes: f.desde, p_ubicacion_id: null }, puerta);
    p.tabla("prendas_por_regularizar", PRENDAS_POR_REGISTRAR(f), { siBien: [confianza] });
    p.funcion("fn_valor_inventario_existencias", {}, puerta);
    for (const sede of [...c.tiendas, null]) p.funcion("fn_costo_estimado_resumen", { p_desde: f.desde, p_hasta: f.hasta, p_ubicacion_id: sede }, { tras: [sedes, rapida] });
    // «Movimientos», en su `Suspense`: cuando la página ya esperó la rápida, las sedes y los parámetros.
    p.funcion("fn_flujo_caja_real_dias", { p_dias: f.feed }, { tras: [rapida, sedes, parametros] });
    return p;
  },

  /** `finanzas/reportes/page.tsx`: los parámetros y después un solo `Promise.all`, sin ningún límite. */
  "Ganancias y pérdidas"(c) {
    const f = c.fechas;
    const { p, parametros } = entrar("Ganancias y pérdidas");
    const aLaVez = { tras: [parametros] };
    const actual = estadoDeResultados(p, c, f, aLaVez);
    p.funcion("fn_cuadre_ventas_finanzas", { p_desde: f.desde, p_hasta: f.hasta }, aLaVez); // «Cuadre con Ventas»: la página lo pide a la vez
    conIgvDeLasVentas(p, f, actual);
    for (const antes of f.anteriores) conIgvDeLasVentas(p, antes, estadoDeResultadosAEstaFecha(p, c, antes, aLaVez));
    p.funcion("fn_claure_ventas_en", { p_desde: f.desde, p_hasta: f.hasta }, aLaVez);
    p.funcion("fn_aliadas_con_cuenta", {}, aLaVez);
    p.funcion("fn_presupuesto_vs_real", { p_mes: f.desde }, aLaVez);
    p.funcion("fn_campanas_reporte", {}, aLaVez);
    p.funcion("fn_costo_estimado_resumen", { p_desde: f.desde, p_hasta: f.hasta, p_ubicacion_id: null }, aLaVez);
    p.funcion("fn_lo_que_falta_del_mes", { p_mes: f.desde }, aLaVez);
    p.tabla("prendas_por_regularizar", PRENDAS_POR_REGISTRAR(f), aLaVez);
    p.funcion("fn_impuestos_panel", { p_mes: f.desde }, aLaVez);
    // La línea de los meses, en su `Suspense`: un estado de resultados por mes, de a 4 (`estados-serie.ts`).
    let previos = p.todos;
    for (let i = 0; i < f.hilo.length; i += 4) {
      const tanda = f.hilo.slice(i, i + 4).flatMap((mes) => estadoDeResultados(p, c, mes, { tras: previos }).todas);
      previos = [...previos, ...tanda];
    }
    return p;
  },

  /** `finanzas/reportes/balance/page.tsx`: lo de hoy a la vez y, cuando llegó, los dos cierres de antes (ADR-0777). */
  Balance(c) {
    const f = c.fechas;
    const { p, parametros } = entrar("Balance");
    const aLaVez = { tras: [parametros] };
    const comprobacion = p.funcion("fn_conciliacion_contable", { p_corte: f.hasta }, aLaVez);
    const general = p.funcion("fn_balance_general", { p_corte: f.hasta }, aLaVez);
    p.funcion("fn_balance_por_tienda", { p_corte: f.hasta }, aLaVez);
    provision(p, c, f.desde, hastaDeLaProvision(f.desde, f.hasta, f.hoy), aLaVez);
    p.funcion("fn_saldos_iniciales", {}, aLaVez);
    estadoDeResultados(p, c, f.mesPasado, aLaVez);
    // Solo si hay Balance que dibujar: aquí, si la comprobación y el Balance de hoy llegaron.
    const despues = { tras: p.todos, siBien: [comprobacion, general] };
    for (const corte of f.cortes) {
      p.funcion("fn_conciliacion_contable", { p_corte: corte }, despues);
      p.funcion("fn_balance_general", { p_corte: corte }, despues);
    }
    return p;
  },

  /** `finanzas/reportes/flujo/page.tsx`. */
  Flujo(c) {
    const f = c.fechas;
    const { p, parametros } = entrar("Flujo");
    const aLaVez = { tras: [parametros] };
    for (const tramo of [f, ...f.anteriores]) p.funcion("fn_flujo_caja_real", { p_desde: tramo.desde, p_hasta: tramo.hasta }, aLaVez);
    p.funcion("fn_flujo_caja_proyeccion", { p_semanas: 6 }, aLaVez);
    estadoDeResultados(p, c, f, aLaVez);
    conIgvDeLasVentas(p, f.mesPasado, estadoDeResultados(p, c, f.mesPasado, aLaVez)); // «¿Y si…?», aunque esté plegado
    p.funcion("fn_entregas_del_taller", { p_desde: f.mesPasado.desde, p_hasta: f.mesPasado.hasta }, aLaVez);
    return p;
  },

  /** `finanzas/reportes/patrimonio/page.tsx`. */
  Patrimonio(c) {
    const f = c.fechas;
    const { p, parametros } = entrar("Patrimonio");
    const aLaVez = { tras: [parametros] };
    for (const { desde, hasta } of [f, ...f.anteriores]) {
      if (esUnMes(desde, hasta, f.hoy)) p.funcion("fn_patrimonio_cambios", { p_mes: primero(mesDe(hasta)), p_meses: 6 }, aLaVez);
      else p.funcion("fn_patrimonio_en_fechas", { p_desde: desde, p_hasta: hasta }, aLaVez);
    }
    estadoDeResultados(p, c, f, aLaVez);
    p.funcion("fn_conciliacion_contable", { p_corte: f.hasta }, aLaVez);
    // La línea de los meses, en su `Suspense`.
    p.funcion("fn_patrimonio_cambios", { p_mes: f.desde, p_meses: 13 }, { tras: p.todos });
    return p;
  },
};

/**
 * `GET /api/finanzas/te-toca` (`app/api/finanzas/te-toca/route.ts`): la pide el navegador cada vez que se abre una pantalla de
 * Finanzas. Gastos, luego Cuentas y dinero, luego Impuestos y el cierre: un bloque tras otro; dentro de cada uno, a la vez.
 */
export function teToca(c) {
  const f = c.fechas;
  const p = new Peticion("Te toca");
  const sesion = p.funcion("fn_mi_sesion");
  const enLista = c.sedes.map((id) => `'${id}'`).join(", ");
  const delMes = { p_desde: f.desde, p_hasta: finDelMes(f.mes), p_ubicacion_id: null, p_solo_empresa: false };
  // Gastos
  const dondeGasta = p.funcion("fn_gastos_ubicaciones", {}, { siBien: [sesion] });
  const cajas = p.tabla("cajas", `select id, ubicacion_id from retail.cajas where estado = 'abierta' and ubicacion_id in (${enLista})`, { tras: [dondeGasta] });
  const deGastos = { tras: [cajas] };
  const gastos = [
    p.funcion("fn_gastos_panel", delMes, deGastos),
    p.funcionPorPaginas("fn_gastos_lista", { ...delMes, p_limite: 50_000 }, "fecha desc, creado_en desc, id", deGastos),
    p.funcion("fn_gastos_igv_perdido", delMes, deGastos),
    p.funcion("fn_gastos_no_emiten", delMes, deGastos),
    p.funcion("fn_gastos_papeles_tardios", delMes, deGastos),
    p.funcion("fn_gastos_fijos_mes", { p_mes: f.desde, p_ubicacion_id: null, p_solo_empresa: false }, deGastos),
  ];
  // Cuentas y dinero
  const unidades = p.tabla("ubicaciones", "select id, nombre, tipo from retail.ubicaciones where activo", { tras: gastos });
  const deContexto = { tras: [unidades] };
  const dondeHayDinero = p.funcion("fn_cuentas_dinero_ubicaciones", {}, deContexto);
  const contexto = [
    p.tabla("ubicaciones", `select id, nombre, tipo from retail.ubicaciones where id in (${enLista}) and tipo in ('tienda', 'taller')`, { tras: [dondeHayDinero] }),
    p.funcion("fn_cuentas_dinero_saldos", { p_corte: null, p_ubicacion_id: null }, deContexto),
    p.funcion("fn_plata_del_dueno", {}, deContexto),
    p.funcion("fn_conciliacion_cuentas", {}, deContexto),
  ];
  const deDinero = { tras: contexto };
  const dinero = [
    p.funcionPorPaginas("fn_por_pagar_consolidado", { p_ubicacion_id: null, p_hasta: null, p_solo_empresa: false }, "vence, proveedor, documento, id", deDinero),
    p.funcionPorPaginas("fn_movimientos_dinero", { p_ubicacion_id: null, p_limite: 1_000_000 }, "fecha desc, creado_en desc, id", deDinero),
    p.funcion("fn_depositos_estimados", {}, deDinero),
    p.funcion("fn_planilla_salidas_por_registrar", {}, deDinero),
    p.funcion("fn_liquidaciones_por_registrar", {}, deDinero),
  ];
  // Impuestos y el cierre del mes anterior
  const impuestos = [p.funcion("fn_impuestos_panel", { p_mes: null }, { tras: dinero }), p.funcion("fn_impuestos_pagos", {}, { tras: dinero })];
  p.funcion("fn_periodos_mes", { p_mes: f.mesPasado.desde }, { tras: impuestos });
  return p;
}

/** Todas las peticiones del guion para un contexto: las cinco pantallas y «Te toca». */
export const peticionesDelGuion = (c) => [...Object.values(PANTALLAS).map((pantalla) => pantalla(c)), teToca(c)];

/** Las funciones de `retail` que el guion llama (para comprobar que la base las tiene y cuáles son volátiles). */
export function funcionesDelGuion() {
  const sede = "00000000-0000-4000-8000-000000000000";
  const c = { fechas: fechasDeLaWeb("2026-01-15"), tiendas: [sede], sedes: [sede], algunaTiendaPerdio: true };
  return [...new Set(peticionesDelGuion(c).flatMap((p) => p.pasos.map((paso) => paso.nombre)))].filter((nombre) => !nombre.startsWith("tabla ")).sort();
}

/** Cada cuánto abre la pantalla siguiente el guion «tres-computadoras». */
export const SEGUNDOS_ENTRE_PANTALLAS = 15;

/**
 * Los guiones: una lista de aperturas `{ segundo, pantalla, computadora }`. La computadora elige la cuenta (cada una, un líder de la
 * semilla, por turnos) y lleva su propia pregunta de «Te toca».
 */
export const GUIONES = {
  /** Las aperturas de la tarde de la caída, en segundos desde la primera. Una sola persona. */
  "30-dic": [
    [0, "Resumen"],
    [21, "Resumen"],
    [22, "Resumen"],
    [27, "Ganancias y pérdidas"],
    [36, "Balance"],
    [39, "Balance"],
    [69, "Patrimonio"],
    [76, "Balance"],
    [77, "Balance"],
    [85, "Balance"],
    [88, "Flujo"],
    [93, "Ganancias y pérdidas"],
    [144, "Flujo"],
    [148, "Balance"],
  ].map(([segundo, pantalla]) => ({ segundo, pantalla, computadora: 0 })),
  /** Tres computadoras abren a la vez la misma pantalla, una pantalla tras otra. */
  "tres-computadoras": Object.keys(PANTALLAS).flatMap((pantalla, i) => [0, 1, 2].map((computadora) => ({ segundo: i * SEGUNDOS_ENTRE_PANTALLAS, pantalla, computadora }))),
};

/** Cuánto se espera entre una vuelta del guion y la siguiente (`--vueltas`). */
export const SEGUNDOS_ENTRE_VUELTAS = 15;

/**
 * El guion repetido: cada vuelta empieza cuando salió la última apertura de la anterior, más una pausa. El pool es el mismo de
 * principio a fin: así se mide con las conexiones ya usadas (el día de la caída llevaban un rato atendiendo Finanzas), no recién abiertas.
 */
export function repetirGuion(guion, vueltas) {
  const largo = Math.max(...guion.map((a) => a.segundo)) + SEGUNDOS_ENTRE_VUELTAS;
  return Array.from({ length: vueltas }, (_, vuelta) => guion.map((a) => ({ ...a, segundo: a.segundo + vuelta * largo }))).flat();
}
