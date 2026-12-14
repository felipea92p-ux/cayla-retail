import { empezoAContar, mesAntesDelCorte } from "./finanzas-arranque-reglas";
import { soles } from "./flujo-caja-reglas";
import { centenaQueAlcanza, mesNombre, puntoDeEquilibrio, type FilaER } from "./resultados-reglas";
import { filaDeVer, motivoSinEquilibrio, type ResumenFinanzas } from "./resumen-finanzas-reglas";
import { metaConIgv, ventaParaDecir } from "./igv-ventas-reglas";
import { lineaVentasMeta, metaVentasPresupuesto, type DiaVenta } from "./resumen-telar-reglas";

// Finanzas ▸ Resumen, «¿Ya pagaste el mes?» (Felipe 2026-10-24, spike 4). Lógica pura: cuánto hay que vender en el mes para cubrir TODOS sus
// gastos (el punto de equilibrio de F5: gastos ÷ margen %), cuánto va vendido, desde qué día se cubrió y qué pasa con lo que falta.
// Reemplaza a «ventas contra la meta»: la meta es del área comercial (Rendimiento) y se queda como una marca en el camino; lo que Finanzas
// tiene que decir es desde qué día lo vendido ya paga el mes.
//
// UNIDADES. El Estado de resultados cuenta SIN IGV; la venta por día, CON IGV. Para no comparar peras con manzanas, la venta por día se convierte
// con la proporción del propio período (ventas del Estado de resultados ÷ ventas del día a día); sin día a día, se usa la tasa del 18 %. La meta del
// presupuesto (`fn_presupuesto_vs_real`) YA viene sin IGV y no se convierte: descontarla otra vez la dejaba 15 % más baja. Todo se CALCULA sin IGV; lo que se MUESTRA va con IGV (Felipe 2026-11-09,
// tarea 19, `ventaParaDecir`): lo vendido, el equilibrio, el ritmo y el cierre llevan el mismo factor (la meta, la tasa fija de 18 %, `metaConIgv`), y por eso la barra y el estado no cambian. Es lo de CAYLA, sin CLAURE, y sin leer el IGV queda sin IGV y lo dice.
//
// MIENTE SI FALTAN GASTOS. Un equilibrio calculado sin los gastos registrados sale bajísimo y la tienda parece sana. `motivoSinEquilibrio`
// lo corta de raíz cuando no hay NINGÚN gasto; con gastos a medias no se puede saber, y por eso la pieza lleva «Provisional» cuando la
// confianza del número es baja.

const TASA_IGV = 1.18;
const r2 = (n: number) => Math.round(n * 100) / 100;

export type EstadoEquilibrio = "cubierto" | "en_camino" | "no_llega" | "sin_confirmar";

/** Lo que el mes todavía va a gastar y el diario aún no tiene, por ubicación (`fn_lo_que_falta_del_mes`). */
export type FaltaDelMes = { ubicacionId: string | null; fijos: number; depreciacion: number };

/**
 * Los gastos del mes ENTERO (tarea 24 de «Las 36»). El día 5 los registrados son casi nada, y dividirlos entre el margen decía «Pagado» o subía
 * cada día. En el mes en curso se suman la planilla que falta devengar, los fijos que faltan y la depreciación, que se asienta el último día
 * (por eso no se suma si ya está). Un mes que ya pasó tiene todo registrado. `null`: no se pudo leer lo que falta; se suma lo que sí se sabe.
 */
function gastosDelMesEntero(f: FilaER, ver: Pick<ResumenFinanzas["ver"], "todas" | "soloEmpresa" | "ubicacionId">, falta: readonly FaltaDelMes[] | null): number {
  const planilla = Math.max(0, f.planillaAlCierre - f.planillaEstimada);
  const mias = (falta ?? []).filter((x) => ver.todas || (ver.soloEmpresa ? x.ubicacionId === null : x.ubicacionId === ver.ubicacionId));
  const fijos = mias.reduce((s, x) => s + x.fijos, 0);
  const depreciacion = f.depreciacion > 0 ? 0 : mias.reduce((s, x) => s + x.depreciacion, 0);
  return r2(f.gastos + planilla + fijos + depreciacion);
}

/**
 * La nota de «Otros gastos» en el mes en curso (tarea 150): lo que Ganancias todavía no resta. El desgaste se asienta el último día y los fijos, cuando se registran. No cambia ninguna
 * cifra. `falta` solo llega con el mes completo en curso; `null` (otro período o lectura caída) no dice nada. Si el desgaste ya está restado, tampoco: el último día del mes ya no es cierto.
 */
export function notaDeLoQueFaltaDelMes(f: Pick<FilaER, "unidad" | "ubicacionId" | "depreciacion">, falta: readonly FaltaDelMes[] | null): string | null {
  if (falta === null || f.depreciacion > 0) return null;
  const mias = falta.filter((x) => f.unidad === "consolidado" || (f.unidad === "empresa" ? x.ubicacionId === null : x.ubicacionId === f.ubicacionId));
  const desgaste = mias.reduce((s, x) => s + x.depreciacion, 0);
  const fijos = mias.reduce((s, x) => s + x.fijos, 0);
  const partes = [
    ...(desgaste > 0 ? [`${soles(desgaste)} de desgaste de los equipos (se resta el último día)`] : []),
    ...(fijos > 0 ? [`${soles(fijos)} de gastos fijos sin registrar`] : []),
  ];
  return partes.length ? `Este mes todavía no incluye ${partes.join(" ni ")}.` : null;
}

/**
 * Lo que el mes en curso todavía va a gastar y el diario no tiene (la planilla por devengar, los fijos que faltan, la depreciación del último día): la
 * misma cuenta de `gastosDelMesEntero`, sin lo ya registrado. La usa «te deja (estimado)» del camino A para no quedarse con los gastos de los días que van.
 */
export function gastosQueFaltanDelMes(f: FilaER, ver: Pick<ResumenFinanzas["ver"], "todas" | "soloEmpresa" | "ubicacionId">, falta: readonly FaltaDelMes[]): number {
  return r2(gastosDelMesEntero(f, ver, falta) - f.gastos);
}

/**
 * Cuánto hay que vender en el mes ENTERO para cubrirlo, con el margen de hoy, de una fila del Estado de resultados. Es la cuenta de «¿Ya pagaste el mes?»: Ganancias no se queda
 * con los gastos de los días que van. `null` sin margen o si no se pudo leer lo que falta: en un mes a medias, una cifra sin esos gastos saldría muy por debajo (ADR-0621).
 * Con IGV si la fila lo trae: se convierte antes de redondear, o la centena se correría.
 */
export function ventaParaElMesEntero(f: FilaER, falta: readonly FaltaDelMes[] | null): number | null {
  if (falta === null) return null;
  const ver = { todas: f.unidad === "consolidado", soloEmpresa: f.unidad === "empresa", ubicacionId: f.ubicacionId };
  const eq = puntoDeEquilibrio({ ...f, gastos: gastosDelMesEntero(f, ver, falta) });
  return eq ? centenaQueAlcanza(eq.ventas * ventaParaDecir(f).factor) : null;
}

export type EquilibrioMes =
  | { tipo: "no_vende"; motivo: string }
  | { tipo: "sin_calculo"; motivo: string }
  | {
      tipo: "ok";
      estado: EstadoEquilibrio;
      /** Lo vendido en el mes a la fecha y lo que hay que vender para pagarlo todo, en la base de `rotulo`, igual que `meta`, `ritmoPorDia`, `cierre` y `tope`. */
      vendido: number;
      pe: number;
      /** En qué base se dicen las cifras: «con IGV», «con IGV y sin lo de CLAURE» o «sin IGV». */
      rotulo: string;
      /** La meta de ventas del MES del presupuesto, en las mismas unidades; `null` si no hay. La meta por día de cada sede no
       *  entra: solo cubre hasta hoy (`fn_rendimiento_serie` termina en hoy), no es la del mes, y esa es de Rendimiento. */
      meta: number | null;
      /** El día del mes en que lo vendido llegó a `pe` (con la venta día a día real); `null` si no se sabe o todavía no. */
      diaCubierto: number | null;
      /** Si sigue al ritmo de lo que va del mes: el día en que lo cubriría, o `null` si no llega este mes. */
      diaLlegada: number | null;
      ritmoPorDia: number;
      /** Cuánto cerraría vendiendo así todo el mes. */
      cierre: number;
      /** Cuántos soles de cada 100 vendidos SIN IGV quedan después de la ropa y las comisiones (el margen). */
      margenPor100: number;
      /** El largo del camino: lo mayor entre lo vendido, el equilibrio y la meta, con un poco de aire. */
      tope: number;
      titular: string;
      detalle: string;
    };

/** Cuántos días del mes hay y cuántos van (el mes en curso hasta hoy; un mes cerrado, todos). */
function diasDelMes(mes: string, hoy: string): { total: number; van: number } {
  const [a, m] = mes.split("-").map(Number) as [number, number];
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return { total, van: hoy.slice(0, 7) === mes ? Number(hoy.slice(8, 10)) : total };
}

export function equilibrioMes(o: {
  r: ResumenFinanzas;
  /** Las filas del Estado de resultados del mes que se mira. */
  filas: readonly FilaER[];
  ventasPorDia: { series: readonly (readonly DiaVenta[])[]; incompleta: boolean } | null;
  hoy: string;
  mes: string;
  enCurso: boolean;
  /** Lo que falta del mes en curso; `null` si no se pudo leer. En un mes que ya pasó no se usa. */
  faltaDelMes: readonly FaltaDelMes[] | null;
  /** Desde cuándo cuenta Finanzas (ADR-0332): un mes anterior no se mide, y no es que no haya tenido movimientos. */
  inicioFinanzas?: string | null;
}): EquilibrioMes {
  const { r, filas, ventasPorDia, hoy, mes, enCurso, faltaDelMes, inicioFinanzas = null } = o;
  // El Taller les vende a las tiendas (ADR-0734) y paga su mes con eso: tiene su equilibrio, dicho con «a las tiendas» (ADR-0739, 8b).
  const esTaller = r.ver.tipo === "taller";
  if (!(r.ver.todas || r.ver.tipo === "tienda" || esTaller))
    return { tipo: "no_vende", motivo: "La empresa no vende: no hay equilibrio que calcular. Se paga con lo que dejan las tiendas." };
  const aLasTiendas = esTaller ? " a las tiendas" : "";

  const f = filaDeVer(filas, r.ver);
  if (!f) return { tipo: "sin_calculo", motivo: inicioFinanzas && mesAntesDelCorte(mes, inicioFinanzas) ? `${empezoAContar(inicioFinanzas)}: este mes no se mide.` : "No hay movimientos de este mes para lo que miras." };
  const motivo = motivoSinEquilibrio(f);
  if (motivo === "sin_ventas")
    return { tipo: "sin_calculo", motivo: esTaller ? "Todavía no les vende nada a las tiendas este mes, así que no hay con qué calcularlo." : "Todavía no hay ventas este mes, así que no hay con qué calcularlo." };
  if (motivo === "sin_margen")
    return {
      tipo: "sin_calculo",
      motivo: esTaller
        ? "Este mes lo que les vende a las tiendas no deja margen: venderles más no paga sus gastos. Revisa el precio del Taller."
        : "Este mes lo que se vende no deja margen: vender más no paga los gastos. Revisa el costo de las prendas.",
    };
  if (motivo === "sin_gastos")
    return { tipo: "sin_calculo", motivo: "Todavía no hay gastos registrados (sueldos, alquileres…): sin ellos no se sabe cuánto hay que vender para pagar el mes. Cárgalos en Gastos." };
  const eq = puntoDeEquilibrio(enCurso ? { ...f, gastos: gastosDelMesEntero(f, r.ver, faltaDelMes) } : f);
  if (!eq) return { tipo: "sin_calculo", motivo: "No se pudo calcular cuánto hay que vender para pagar el mes." };

  const { total: diasMes, van } = diasDelMes(mes, hoy);
  const dia = lineaVentasMeta(ventasPorDia?.series ?? [], mes, hoy, null);
  // La venta por día, de «con IGV» (Caja) a «sin IGV» (Estado de resultados), con la proporción del propio período.
  const k = dia.vendido > 0 && !ventasPorDia?.incompleta ? f.ventas / dia.vendido : 1 / TASA_IGV;
  const pe = eq.ventas;
  const vendido = r2(f.ventas);
  // La marca sale del presupuesto del mes y de nada más: las metas por día de cada sede (`lineaVentasMeta`) no la tapan, y mirando una sede también se ve.
  const metaDelMes = enCurso ? metaVentasPresupuesto(r) : null;
  const meta = metaDelMes !== null && metaDelMes > 0 ? r2(metaDelMes) : null;

  const diaCubierto = vendido >= pe && !ventasPorDia?.incompleta ? (dia.serie.find((p) => p.y * k >= pe)?.x ?? null) : null;
  const ritmoPorDia = r2(vendido / Math.max(van, 1));
  const cierre = r2(ritmoPorDia * diasMes);
  const diaLlegada = vendido >= pe ? null : ritmoPorDia > 0 && cierre >= pe ? Math.min(diasMes, Math.ceil(pe / ritmoPorDia - 1e-9)) : null;
  // «Pagado» solo se afirma con la cuenta completa: sin saber lo que falta del mes, lo vendido cubre lo registrado y nada más.
  const sinConfirmar = enCurso && faltaDelMes === null;
  const estado: EstadoEquilibrio = vendido >= pe ? (sinConfirmar ? "sin_confirmar" : "cubierto") : diaLlegada !== null ? "en_camino" : "no_llega";
  const margenPor100 = Math.round((f.margen / f.ventas) * 100);
  const nombreMes = mesNombre(mes);
  // Hasta aquí, la cuenta sin IGV. De aquí en adelante, lo que se dice.
  const venta = ventaParaDecir(f);
  const aMostrar = (n: number) => r2(n * venta.factor);
  const [vendidoDicho, peDicho, ritmoDicho, cierreDicho] = [venta.vendido, aMostrar(pe), aMostrar(ritmoPorDia), aMostrar(cierre)];
  // La meta es una sola y se escribió con IGV: vuelve con la tasa fija (`metaConIgv`), para decir lo mismo que Ganancias y Configuración ▸ Metas. Sin la lectura del IGV, todo sigue sin IGV y lo dice.
  const metaDicha = meta === null ? null : f.igvCobrado === undefined ? meta : metaConIgv(meta);

  let titular: string;
  let detalle: string;
  if (estado === "sin_confirmar") {
    titular = `Llevas ${soles(vendidoDicho)}${esTaller ? " vendidos a las tiendas" : ""}: cubre lo registrado hasta hoy.`;
    detalle = `No se pudo leer lo que falta de ${nombreMes}, así que todavía no se puede decir que está pagado. Vuelve a cargar en un rato.`;
  } else if (estado === "cubierto") {
    titular = diaCubierto
      ? `${enCurso ? "El día" : "Desde el día"} ${diaCubierto} ya ${enCurso ? "habías" : "se había"} pagado todo lo de ${nombreMes}.`
      : `Ya pagaste todo lo de ${nombreMes}: llevas ${soles(vendidoDicho)}${esTaller ? " vendidos a las tiendas" : ""} y hacían falta ${soles(peDicho)}.`;
    detalle = esTaller ? `Desde ahí, cada S/\u00a0100 que les vendes a las tiendas te dejan S/\u00a0${margenPor100}.` : `Desde ahí, cada S/\u00a0100 sin IGV que vendes te dejan S/\u00a0${margenPor100}.`;
  } else if (estado === "en_camino") {
    titular = `Te faltan ${soles(peDicho - vendidoDicho)} vendidos${aLasTiendas} para pagar todo lo de ${nombreMes}.`;
    detalle = `Con lo que ${esTaller ? "les vendes" : "vendes"} al día (${soles(ritmoDicho)}), lo pagas el día ${diaLlegada}.`;
  } else {
    titular = enCurso ? `A este ritmo no alcanzas a pagar todo lo de ${nombreMes}.` : `${mayuscula(nombreMes)} no alcanzó a pagar todo lo suyo.`;
    detalle = enCurso
      ? `Cerrarías con ${soles(cierreDicho)}${esTaller ? " vendidos a las tiendas" : ""} y hacen falta ${soles(peDicho)}: te faltarían ${soles(peDicho - cierreDicho)}.`
      : `Se vendió ${soles(vendidoDicho)}${aLasTiendas} y hacían falta ${soles(peDicho)}: faltaron ${soles(peDicho - vendidoDicho)}.`;
  }
  const tope = Math.max(vendidoDicho, peDicho, metaDicha ?? 0) * 1.08;
  return { tipo: "ok", estado, vendido: vendidoDicho, pe: peDicho, meta: metaDicha, rotulo: venta.rotulo, diaCubierto, diaLlegada, ritmoPorDia: ritmoDicho, cierre: cierreDicho, margenPor100, tope, titular, detalle };
}

const mayuscula = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
