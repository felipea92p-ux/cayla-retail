// Estados financieros ▸ Ganancias y pérdidas (ADR-0611, actividad 4; maqueta `docs/maquetas/finanzas-eeff-vidrio-2026-11/`): una cifra, una frase, cómo viene mes a
// mes y a dónde se fue lo que se vendió.
//
// PROMETE: de las filas de `fn_estado_resultados` salen las palabras y las partes de la pantalla. Las partes siempre suman: lo vendido menos los gastos, más las
// prendas que aparecieron, da la ganancia, porque salen de `cascadaGanamos`, que ya pone en su propio tramo lo que no se nombra.
// ASUME: toda cifra viene de la base. Aquí no se calcula plata: se agrupa, se compara y se escribe. Sin dato se dice, nunca un cero que no es.

import { solesCentimos, soles as solesEntero } from "./flujo-caja-reglas";
import {
  cascadaGanamos,
  filaVentaInterna,
  NOMBRE_CLAURE_VENTAS,
  NOMBRE_IGV_VENTAS,
  NOMBRE_SOBRANTES,
  NOMBRE_VENDISTE_CON_IGV,
  NOTA_CLAURE_VENTAS,
  NOTA_IGV_VENTAS,
  NOTA_VENDISTE_CON_IGV,
  NOTA_VENTAS,
  porSede,
  queHizoVentaInterna,
  QUE_SOBRANTES,
  type DejaSede,
} from "./ganamos-reglas";
import { nombreCortoSede, SEDE_EMPRESA } from "./finanzas-telar-reglas";
import { ventaParaDecir } from "./igv-ventas-reglas";
import { resultadoConSaldo, type SaldoQueCubre } from "./saldo-favor-ganancias-reglas";
import { chipContraAnterior, type ColumnaDeParte, type FilaDeParte, type ParteEstado } from "./estados-partes";
import { nombreDelAnterior, type Periodo } from "./estados-periodo";
import { pesoContra, type FilaInforme, type Informe } from "./estados-informe";
import type { FilaPpto } from "./presupuesto-reglas";
import type { TramoCascada } from "./pulso-reglas";
import { centenaQueAlcanza, type FilaER } from "./resultados-reglas";

const conSigno = (t: TramoCascada) => (t.tipo === "entra" ? -t.monto : t.monto);

/** Lo que no es mercadería, sueldos ni local va junto en «Otros gastos». Es lo que una tienda reconoce de una mirada; el detalle lo abre. */
const EN_OTROS = new Set(["publicidad", "administracion", "caja", "otros", "desgaste", "ajustes"]);

/**
 * `igv` y `claure` (lo vendido de CLAURE sin IGV): solo para presentar lo cobrado (ADR-0624); `null` si no se leyó. No entran a ninguna suma: `ventas` ya va sin IGV y sin lo de CLAURE.
 * `sobrantes`: las prendas que aparecieron, con el signo de un gasto, como la 6959: en negativo, porque suman.
 */
export type MontosDeGanancias = { ventas: number; igv: number | null; claure: number | null; mercaderia: number; sobrantes: number; sueldos: number; local: number; otros: number; resultado: number };

/** Los montos de la pantalla. Lo vendido menos la mercadería, los sobrantes (en negativo) y los tres gastos da la ganancia. */
export function montosDeGanancias(f: FilaER, tramos: readonly TramoCascada[] = cascadaGanamos(f, [])): MontosDeGanancias {
  const de = (clave: string) => {
    const t = tramos.find((x) => x.clave === clave);
    return t ? conSigno(t) : 0;
  };
  const otros = tramos.filter((t) => EN_OTROS.has(t.clave)).reduce((a, t) => a + conSigno(t), 0);
  return {
    ventas: f.ventas,
    igv: f.igvCobrado ?? null,
    claure: f.igvCobrado === undefined ? null : (f.claureSinIgv ?? 0),
    mercaderia: de("costo"),
    sobrantes: de("sobrantes"),
    sueldos: de("planilla"),
    local: de("local"),
    otros,
    resultado: f.resultado,
  };
}

// La misma cuenta que la columna «De lo vendido» del informe (`pesoContra`): la tarjeta y la fila no pueden decir dos pesos distintos.
const porciento = (v: number, ventas: number) => {
  const peso = pesoContra(v, ventas);
  return peso ? `${peso} de lo vendido` : undefined;
};

export type ComparadaGanancias = { etiqueta: string; fila: FilaER | null };

function columnasDe(clave: Exclude<keyof MontosDeGanancias, "igv" | "claure">, actual: MontosDeGanancias, comparadas: readonly ComparadaGanancias[], etiquetaActual: string): ColumnaDeParte[] {
  const pasadas = comparadas.filter((c) => c.fila).map((c) => ({ etiqueta: c.etiqueta, valor: montosDeGanancias(c.fila!)[clave], actual: false }));
  return [...pasadas, { etiqueta: etiquetaActual, valor: actual[clave], actual: true }];
}

const nombreDeUnidad = (s: Pick<DejaSede, "clave" | "nombre">) => (s.clave === SEDE_EMPRESA ? "Empresa" : nombreCortoSede(s.nombre));

function sueldosPorSede(datos: readonly FilaER[]): FilaDeParte[] {
  return datos
    .filter((f) => f.unidad !== "consolidado" && f.planilla > 0)
    .map((f) => ({ nombre: f.unidad === "empresa" ? "Empresa" : nombreCortoSede(f.nombre), valor: f.planilla }))
    .sort((a, b) => b.valor - a.valor);
}

function avisoDePlan(tramos: readonly TramoCascada[]): string | null {
  const conPlan = tramos.filter((t) => t.plan !== undefined);
  if (!conPlan.length) return null;
  const plan = conPlan.reduce((a, t) => a + t.plan!, 0);
  const sobre = conPlan.find((t) => t.desvio !== undefined && t.desvio >= 0.1);
  return `Lo planeado: ${solesCentimos(plan)}${sobre ? `. ${sobre.nombre} va ${Math.round(sobre.desvio! * 100)} % sobre lo planeado` : ""}.`;
}

/**
 * Las cinco partes: mercadería, sueldos, local y servicios, otros gastos, y lo que quedó o lo que faltó. Cuando faltó, esa parte tiene tarjeta pero no entra a la
 * barra: la barra es lo que se gastó, y sumarle lo que faltó contaría lo mismo dos veces. Si aparecieron prendas, su tarjeta va junto a la mercadería y tampoco entra
 * a la barra: suma, no se gastó.
 */
export function partesDeGanancias({
  fila,
  ppto,
  datos,
  veCadaSede,
  comparadas,
  etiquetaActual,
  periodo,
  notaOtros = null,
}: {
  fila: FilaER;
  ppto: readonly FilaPpto[];
  /** Todas las columnas del Estado de resultados: de ahí sale lo de cada sede. */
  datos: readonly FilaER[];
  /** Se mira CAYLA entera y la cuenta ve cada sede. */
  veCadaSede: boolean;
  /** Los períodos anteriores, del más viejo al más nuevo. */
  comparadas: readonly ComparadaGanancias[];
  etiquetaActual: string;
  periodo: Periodo;
  /** Lo que el mes en curso todavía no resta (`notaDeLoQueFaltaDelMes`): va en «Otros gastos». */
  notaOtros?: string | null;
}): ParteEstado[] {
  const tramos = cascadaGanamos(fila, ppto);
  const m = montosDeGanancias(fila, tramos);
  const anterior = nombreDelAnterior(periodo);
  const columnas = (clave: Exclude<keyof MontosDeGanancias, "igv" | "claure">) => columnasDe(clave, m, comparadas, etiquetaActual);
  const chip = (clave: Exclude<keyof MontosDeGanancias, "igv" | "claure">, buenoSubir: boolean | null) => chipContraAnterior(columnas(clave), anterior, buenoSubir, solesCentimos);
  const lineas = (clave: string): FilaDeParte[] => (tramos.find((t) => t.clave === clave)?.lineas ?? []).filter((l) => l.real !== 0).map((l) => ({ nombre: l.nombre, valor: l.real }));
  const deOtros = tramos.filter((t) => EN_OTROS.has(t.clave));
  const sedes = veCadaSede ? porSede(datos) : [];
  // Lo que «Venta interna» resta (ADR-0734, act. 4) va después de las sedes: sin esa fila, no sumaban lo que quedó.
  const interna = veCadaSede ? filaVentaInterna(datos) : null;
  const gano = m.resultado >= 0;
  const gasto = (clave: "mercaderia" | "sobrantes" | "sueldos" | "local" | "otros", resto: Pick<ParteEstado, "clave" | "nombre" | "color" | "que" | "filas"> & { aviso?: string | null }): ParteEstado => ({
    ...resto,
    enBarra: Math.max(m[clave], 0),
    // Un gasto que quedó a favor suma: se escribe y se pinta como lo que es.
    texto: m[clave] < 0 ? `+${solesCentimos(-m[clave])}` : solesCentimos(m[clave]),
    ...(m[clave] < 0 ? { tono: "bien" as const } : {}),
    sub: porciento(m[clave], m.ventas),
    cifra: m[clave] < 0 ? -m[clave] : m[clave],
    columnas: columnas(clave),
    chip: chip(clave, null),
  });
  const partes: ParteEstado[] = [
    gasto("mercaderia", {
      clave: "mercaderia",
      nombre: "Mercadería",
      color: "var(--estados-parte-1)",
      que: "Lo que costó cada prenda vendida: su compra o lo que gastó el Taller en hacerla.",
      filas: lineas("costo"),
      aviso: fila.sinCosto > 0 ? `Hay ${fila.sinCosto} ${fila.sinCosto === 1 ? "prenda vendida" : "prendas vendidas"} sin costo: esta cifra se queda corta.` : null,
    }),
    // Como un gasto a favor: «+S/», en verde y fuera de la barra. Sin sobrantes, la tarjeta no se dibuja.
    gasto("sobrantes", { clave: "sobrantes", nombre: NOMBRE_SOBRANTES, color: "var(--color-verde)", que: QUE_SOBRANTES, filas: [] }),
    gasto("sueldos", {
      clave: "sueldos",
      nombre: "Sueldos",
      color: "var(--estados-parte-2)",
      que: "Los sueldos del período, según las boletas.",
      filas: veCadaSede
        ? sueldosPorSede(datos)
        : fila.planillaEstimada > 0
          ? [
              { nombre: "Ya pagado", valor: fila.planilla - fila.planillaEstimada },
              { nombre: "Por pagar, estimado", valor: fila.planillaEstimada },
            ].filter((x) => x.valor > 0)
          : [],
      aviso: fila.planillaNota ?? avisoDePlan(tramos.filter((t) => t.clave === "planilla")),
    }),
    gasto("local", {
      clave: "local",
      nombre: "Local y servicios",
      color: "var(--estados-parte-3)",
      que: "Alquileres, luz, agua e internet.",
      filas: lineas("local"),
      aviso: avisoDePlan(tramos.filter((t) => t.clave === "local")),
    }),
    gasto("otros", {
      clave: "otros",
      // Si lo devuelto y los ajustes a favor pasan a los gastos, esta parte suma en vez de restar, y se dice.
      nombre: m.otros < 0 ? "Otros a favor" : "Otros gastos",
      color: "var(--estados-parte-4)",
      que: m.otros < 0 ? "Lo devuelto y los ajustes a favor del período pasaron a los gastos de esta parte." : "Lo demás del período. El desgaste es lo que pierden de valor los equipos: no sale plata.",
      filas: deOtros.map((t) => ({ nombre: t.nombre, valor: conSigno(t) })),
      aviso: [avisoDePlan(deOtros), notaOtros].filter(Boolean).join(" ") || null,
    }),
    {
      clave: "resultado",
      nombre: gano ? "Te quedó" : m.ventas > 0 ? "Perdiste" : "Costó",
      color: gano ? "var(--color-verde)" : "var(--color-rojo)",
      enBarra: gano ? m.resultado : 0,
      texto: solesCentimos(Math.abs(m.resultado)),
      sub: porciento(m.resultado, m.ventas),
      tono: gano ? "bien" : m.ventas > 0 ? "mal" : undefined,
      que: m.ventas <= 0 && !gano ? "Lo que costó en estas fechas. Sin ventas: lo cubren las tiendas." : sedes.length > 1 ? `Lo que quedó del período, y cuánto dejó cada sede. El Taller les vende a las tiendas y la Empresa solo gasta.${interna ? ` ${queHizoVentaInterna(interna.valor).frase}` : ""}` : gano ? "Lo que quedó después de pagar todo lo del período." : "Lo que faltó para cubrir el período.",
      cifra: m.resultado,
      filas: sedes.length > 1 ? [...sedes.map((s) => ({ nombre: nombreDeUnidad(s), valor: s.resultado })), ...(interna ? [interna] : [])] : [],
      conSignos: true,
      columnas: columnas("resultado"),
      chip: chip("resultado", true),
    },
  ];
  // Lo que no pasó no se dibuja: una tarjeta en S/ 0 solo estorba. Lo que quedó siempre va: es la respuesta.
  return partes.filter((p) => p.clave === "resultado" || Math.round(p.cifra) !== 0);
}

/** «+ Lo paga tu saldo a favor» y «En la caja», con «—» en las columnas de antes. */
function filasDelSaldo(resultado: number, saldo: SaldoQueCubre, antes: number, verImpuestos?: string): FilaInforme[] {
  const caja = resultadoConSaldo(resultado, saldo);
  const vacias = Array.from({ length: antes }, () => null);
  return [
    {
      clave: "saldo_favor",
      nombre: "Lo paga tu saldo a favor",
      contable: "IGV compensado con crédito fiscal",
      tipo: "linea",
      valores: [...vacias, saldo.usado],
      peso: null,
      que: `El IGV de tus ventas que SUNAT descuenta de tu saldo a favor: no sale de tu caja. Te quedan ${solesCentimos(saldo.queda)} a favor; cuando se acabe, este IGV se paga en efectivo.`,
      ...(verImpuestos ? { ver: { href: verImpuestos, texto: "Ver tu saldo a favor en Impuestos" } } : {}),
    },
    { clave: "caja", nombre: caja >= 0 ? "En la caja, te quedó" : "En la caja, faltó", contable: "Resultado más IGV compensado", tipo: "total", valores: [...vacias, caja], peso: null, tono: caja >= 0 ? "bien" : "mal" },
  ];
}

export type LecturaDeGanancias = {
  valor: number;
  /** La cifra va en rojo. */
  mal: boolean;
  frase: string;
  chip: { texto: string; tono: "bien" | "mal" | null } | null;
  nota: string | null;
};

const QUE_NO_VENDE: Partial<Record<FilaER["unidad"], string>> = {
  // El Taller les vende a las tiendas sus cajas con precio (ADR-0734); esto sale solo en un período en que no les vendió nada.
  taller: "Sin ventas a las tiendas en estas fechas: esto es lo que costó tenerlo abierto.",
  empresa: "La empresa no vende: estos gastos los cubren las tiendas.",
};

/** La nota al pie: la razón de la cifra, en una línea. */
function notaDeGanancias(actual: MontosDeGanancias, antes: MontosDeGanancias | null, anterior: string, ventaDelMes?: number | null): string | null {
  const { ventas: v, mercaderia, sueldos, local, otros, resultado } = actual;
  if (v <= 0) return null;
  // «Cuánto hay que vender» y lo vendido van juntos y con IGV (tarea 19): es lo de CAYLA, así que en Lima no es la fila «Vendiste con IGV», y la frase dice por qué. Lo que compara contra el
  // costo o reparte lo vendido sigue sin IGV: con IGV, la venta parecería mayor que el costo.
  const venta = ventaParaDecir({ ventas: v, igvCobrado: actual.igv ?? undefined, claureSinIgv: actual.claure ?? undefined });
  const dicho = `${solesCentimos(venta.vendido)}, ${venta.rotulo}`;
  if (resultado < 0) {
    const margen = (v - mercaderia) / v;
    if (margen <= 0) return `Lo que costó la mercadería ya pasa lo que vendiste: ${solesCentimos(mercaderia)} contra ${solesCentimos(v)}, sin IGV.`;
    // Mes en curso: los gastos de los días que van no dicen cuánto cuesta el mes (ADR-0621).
    if (ventaDelMes !== undefined) return ventaDelMes === null ? `Llevas ${dicho}, en lo que va del mes.` : `Para cubrir el mes entero hacen falta unos ${solesEntero(ventaDelMes)} y llevas ${dicho}.`;
    // Es `puntoDeEquilibrio`, la regla del Resumen y de «¿Qué pasa si…?», con los montos de la cascada: sin las prendas que aparecieron, que no se
    // repiten cada mes. Una prueba vigila que digan lo mismo. Va a la centena de arriba, como la tarjeta de cada sede (`centenaQueAlcanza`), y sin
    // céntimos, porque es «unos» (Felipe 2026-12-07).
    const cubre = centenaQueAlcanza(((sueldos + local + otros) / margen) * venta.factor);
    return `Para no perder hacía falta vender unos ${solesEntero(cubre)} y vendiste ${dicho}.`;
  }
  if (resultado > v) return null;
  if (!antes || antes.ventas <= 0) return `Te quedaron ${solesCentimos(resultado)} de ${solesCentimos(v)} vendidos sin IGV.`;
  const dv = Math.round((v / antes.ventas - 1) * 100);
  const frente = anterior.startsWith("el ") ? `frente al ${anterior.slice(3)}` : `frente a ${anterior}`;
  if (dv < 0) return `Las ventas bajaron ${-dv} % ${frente}.`;
  if (dv === 0) return `Las ventas se mantuvieron ${frente}.`;
  if (antes.mercaderia <= 0) return `Las ventas subieron ${dv} % ${frente}.`;
  const dm = Math.round((mercaderia / antes.mercaderia - 1) * 100);
  if (dm < 0) return `Las ventas subieron ${dv} % y la mercadería bajó ${-dm} %.`;
  if (dm === dv) return `Las ventas y la mercadería subieron lo mismo: ${dv} %.`;
  return dm > dv ? `Las ventas subieron ${dv} % y la mercadería ${dm} %: cada sol vendido te costó un poco más.` : `Las ventas subieron ${dv} % y la mercadería ${dm} %: cada sol vendido te dejó un poco más.`;
}

/**
 * Lo que dice la pantalla arriba: la cifra, la frase que la interpreta, contra qué se compara y la razón.
 *
 * Con `saldo` (CAYLA entera, con saldo a favor de IGV), la cifra grande es la de la CAJA: el resultado más el IGV que pagó el saldo (Felipe 2026-11-30, ADR-0729 act.). La del contador
 * va en la nota. El chip compara caja contra caja: `saldoAntes` es lo que pagó el saldo en el período de antes (`null` = no pagó nada; entonces su caja es su libro). En el mes en
 * curso el período de antes es «a esta fecha» y lo de Impuestos es del mes entero: no se comparan, y el chip no sale.
 */
export function lecturaDeGanancias(
  fila: FilaER | null,
  antes: FilaER | null,
  p: Periodo,
  ventaDelMes?: number | null,
  saldo: SaldoQueCubre | null = null,
  saldoAntes: SaldoQueCubre | null = null,
): LecturaDeGanancias {
  if (!fila) return { valor: 0, mal: false, frase: `Todavía no hay ventas ni gastos ${p.en}.`, chip: null, nota: null };
  const m = montosDeGanancias(fila);
  const libro = Math.round(fila.resultado * 100) / 100;
  const r = saldo ? resultadoConSaldo(libro, saldo) : libro;
  const vende = fila.ventas > 0;
  if (!vende && r === 0) return { valor: 0, mal: false, frase: `No hubo ventas ni gastos ${p.en}.`, chip: null, nota: null };
  const pc = vende ? Math.round((Math.abs(r) / fila.ventas) * 100) : 0;
  // Lo que redondea a cero sin serlo se dice «menos de 1», como el peso del informe (`pesoContra`): «faltaron S/ 0» negaba la pérdida que la cifra
  // muestra en rojo (Felipe 2026-12-07).
  const casiNada = pc === 0 && r !== 0;
  const falto = casiNada ? `menos de ${solesEntero(1)}` : solesEntero(pc);
  // La proporción se mide sin IGV (ADR-0624). Si la pantalla habla con IGV, se dice, o quien saque la cuenta contra «Vendiste con IGV» no llega a esa cifra.
  const dichoSinIgv = fila.igvCobrado !== undefined;
  const enCaja = saldo ? "En la caja, " : "";
  const verbo = (v: string) => (saldo ? v.toLowerCase() : v);
  const frase = !vende
    ? (QUE_NO_VENDE[fila.unidad] ?? `No hubo ventas ${p.en}: se gastaron ${solesCentimos(Math.abs(r))}.`)
    : r >= 0
      ? pc > 100
        ? `${enCaja}${verbo("Ganaste")} ${p.en}: te quedó más de lo que vendiste, por ajustes a favor que no son ventas.`
        : `${enCaja}${verbo("Ganaste")} ${p.en}: te quedó ${casiNada ? "menos del 1 %" : `el ${pc} %`} de lo que vendiste${dichoSinIgv ? ", sin IGV" : ""}.`
      : p.enCurso && p.unMes
        ? // Un mes a medias: las ventas van por día y los sueldos se cuentan desde el 29 del mes pasado. Se dice, para no asustar con la foto del día 6 (Felipe 2026-11-06).
          `${enCaja}${verbo("Vas")} perdiendo ${p.en}: por cada ${solesEntero(100)}${dichoSinIgv ? " sin IGV" : ""} que vendiste, faltan ${falto}. Las ventas llevan ${p.dias} ${p.dias === 1 ? "día" : "días"} y los sueldos corren desde el 29: el mes recién empieza.`
        : `${enCaja}${verbo("Perdiste")} ${p.en}: por cada ${solesEntero(100)}${dichoSinIgv ? " sin IGV" : ""} que vendiste, faltaron ${falto}.`;
  const anterior = nombreDelAnterior(p);
  const mAntes = antes ? montosDeGanancias(antes) : null;
  const rAntes = !mAntes ? null : !saldo ? mAntes.resultado : p.enCurso ? null : resultadoConSaldo(mAntes.resultado, saldoAntes ?? { usado: 0, queda: 0 });
  const d = rAntes === null ? 0 : Math.round((r - rAntes) * 100) / 100;
  const chip = rAntes === null ? null : d === 0 ? { texto: `Igual que ${anterior}`, tono: null } : { texto: `${solesCentimos(Math.abs(d))} ${d > 0 ? "más" : "menos"} que ${anterior}`, tono: d > 0 ? ("bien" as const) : ("mal" as const) };
  const nota = notaDeGanancias(m, mAntes, anterior, p.enCurso && p.unMes ? (ventaDelMes ?? null) : undefined);
  return { valor: r, mal: r < 0 && vende, frase, chip, nota: saldo ? [notaDelContador(libro, saldo), nota].filter(Boolean).join(" ") : nota };
}

/** «Para el contador perdiste S/ 29,601.31: tu saldo a favor paga S/ 17,017.21 de IGV.» */
export function notaDelContador(libro: number, saldo: SaldoQueCubre): string {
  const dicho = libro >= 0 ? `ganaste ${solesCentimos(libro)}` : `perdiste ${solesCentimos(-libro)}`;
  return `Para el contador ${dicho}: tu saldo a favor paga ${solesCentimos(saldo.usado)} de IGV.`;
}


/**
 * Ganancias y pérdidas como informe (camino A, 2026-11-06): lo vendido, cada gasto que resta, lo que queda de las prendas y el resultado, con las columnas de
 * antes al lado y lo que pesa cada fila contra lo vendido. Las frases y el detalle de cada fila salen de las mismas partes de siempre (`partesDeGanancias`).
 */
export function informeDeGanancias({
  fila,
  partes,
  comparadas,
  etiquetaActual,
  verImpuestos,
  saldo = null,
}: {
  fila: FilaER;
  partes: readonly ParteEstado[];
  /** Lo que pagó el saldo a favor de IGV en el período (`saldoQueCubre`): solo de CAYLA entera y solo la columna de ahora. Sin esto, no se dibujan sus dos filas. */
  saldo?: SaldoQueCubre | null;
  /** A dónde lleva el detalle del IGV: Impuestos con la misma sede y el mismo mes. Sin esto, el detalle no lleva enlace. */
  verImpuestos?: string;
  /** Los períodos anteriores, del más viejo al más nuevo. Uno que no se pudo leer va con `fila: null`. */
  comparadas: readonly ComparadaGanancias[];
  etiquetaActual: string;
}): Informe {
  const m = montosDeGanancias(fila);
  const antes = comparadas.map((c) => (c.fila ? montosDeGanancias(c.fila) : null));
  const valores = (de: (x: MontosDeGanancias) => number | null) => [...antes.map((a) => (a ? de(a) : null)), de(m)];
  const parte = (clave: string) => partes.find((p) => p.clave === clave);
  const deParte = (clave: string) => {
    const p = parte(clave);
    return p ? { que: p.que, detalle: p.filas, aviso: p.aviso ?? null } : {};
  };
  const gasto = (clave: "mercaderia" | "sueldos" | "local" | "otros", nombre: string, contable: string): FilaInforme => ({
    clave,
    nombre: m[clave] < 0 ? `${nombre} a favor` : nombre,
    contable,
    tipo: "linea",
    resta: true,
    valores: valores((x) => x[clave]),
    peso: pesoContra(m[clave], m.ventas),
    ...deParte(clave),
  });
  const gano = m.resultado >= 0;
  // Lo cobrado y su IGV van arriba como presentación (ADR-0624): «Vendiste con IGV − IGV de tus ventas = Lo que vendiste». No cambian ninguna cifra ni los pesos, que siguen contra lo
  // vendido sin IGV. Sin el IGV leído no se dibujan, y la pantalla queda como siempre.
  const igv = m.igv;
  const claure = m.claure ?? 0;
  const conIgv = igv !== null && Math.abs(igv) >= 0.005;
  const cobrado: FilaInforme[] = conIgv
    ? [
        { clave: "con_igv", nombre: NOMBRE_VENDISTE_CON_IGV, contable: "Ventas con IGV", tipo: "linea", valores: valores((x) => (x.igv === null ? null : x.ventas + x.igv + (x.claure ?? 0))), peso: null, que: NOTA_VENDISTE_CON_IGV },
        { clave: "igv", nombre: NOMBRE_IGV_VENTAS, contable: "IGV de las ventas", tipo: "linea", resta: igv > 0, valores: valores((x) => (x.igv === null ? null : igv > 0 ? x.igv : -x.igv)), peso: null, que: NOTA_IGV_VENTAS, ...(verImpuestos ? { ver: { href: verImpuestos, texto: "Ver tu saldo a favor en Impuestos" } } : {}) },
        { clave: "claure", nombre: NOMBRE_CLAURE_VENTAS, contable: "Ventas de terceros", tipo: "linea", resta: claure >= 0, valores: valores((x) => (x.igv === null ? null : claure >= 0 ? (x.claure ?? 0) : -(x.claure ?? 0))), peso: null, que: NOTA_CLAURE_VENTAS },
      ]
    : [];
  const filas: FilaInforme[] = [
    ...cobrado,
    { clave: "ventas", nombre: "Lo que vendiste", contable: "Ventas netas", tipo: conIgv ? "subtotal" : "linea", valores: valores((x) => x.ventas), peso: m.ventas > 0 ? "100 %" : null, que: NOTA_VENTAS },
    gasto("mercaderia", "Mercadería", "Costo de ventas"),
    { clave: "bruta", nombre: "Te queda de las prendas", contable: "Utilidad bruta", tipo: "subtotal", valores: valores((x) => x.ventas - x.mercaderia), peso: pesoContra(m.ventas - m.mercaderia, m.ventas) },
    // Junto al margen, no dentro (Felipe 2026-12-07): «Te queda de las prendas» sigue siendo el margen de la base, el del cuadro y el Resumen. Suma; si alguna vez
    // restara, lo dice con su «−». `0 - x` y no `-x`: un mes sin sobrantes va en 0, no en −0.
    {
      clave: "sobrantes",
      nombre: NOMBRE_SOBRANTES,
      contable: "Sobrantes de inventario",
      tipo: "linea",
      resta: m.sobrantes > 0,
      valores: valores((x) => (m.sobrantes > 0 ? x.sobrantes : 0 - x.sobrantes)),
      peso: pesoContra(m.sobrantes, m.ventas),
      ...deParte("sobrantes"),
    },
    gasto("sueldos", "Sueldos", "Gastos de personal"),
    gasto("local", "Local y servicios", "Local y servicios"),
    gasto("otros", "Otros gastos", "Otros gastos"),
    {
      clave: "resultado",
      nombre: gano ? "Te quedó" : m.ventas > 0 ? "Perdiste" : "Costó",
      contable: "Resultado del período",
      tipo: "total",
      valores: valores((x) => x.resultado),
      peso: pesoContra(m.resultado, m.ventas, { conSigno: true }),
      tono: gano ? "bien" : m.ventas > 0 ? "mal" : null,
      ...deParte("resultado"),
    },
    // Debajo del resultado del contador, lo que ve la caja (Felipe 2026-11-30, ADR-0729): el IGV que pagó el saldo a favor no salió de la plata. Solo en la columna de ahora: la
    // de antes no se leyó de Impuestos, y un «—» dice eso mejor que una cifra en otra base.
    ...(saldo ? filasDelSaldo(m.resultado, saldo, comparadas.length, verImpuestos) : []),
  ];
  return {
    titulo: "Ganancias y pérdidas",
    columnas: [...comparadas.map((c) => ({ etiqueta: c.etiqueta, actual: false })), { etiqueta: etiquetaActual, actual: true }],
    pesoDe: m.ventas > 0 ? "De lo vendido" : null,
    referencia: "ventas",
    // Un gasto que no pasó en ninguna columna no se dibuja: una fila en S/ 0 solo estorba.
    filas: filas.filter((f) => f.tipo !== "linea" || f.clave === "ventas" || f.clave === "cobraste" || f.clave === "igv" || f.valores.some((v) => v !== null && Math.abs(v) >= 0.005)),
  };
}
