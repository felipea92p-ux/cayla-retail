#!/usr/bin/env node
/**
 * Candado de las pruebas de Postgres: una suite no mezcla una fecha fija con el reloj sin que alguien la mire.
 *
 * EL PROBLEMA QUE RESUELVE. El 2026-12-07 el CI de `main` y de todos los PR abiertos se puso rojo sin que nadie tocara su
 * código. `pruebas:plan-compra` y `pruebas:motores-familias-apagadas` ponían una venta el 5-dic (fecha FIJA) junto a otras
 * de «hace 10 días» (relativas a `now()`), y `fn_plan_compra` cuenta la campaña por sus fechas y los 30 y 90 días desde
 * `now()`. Pasado el 5-dic al mediodía, la venta «de la campaña» caía también en los 30 días: el mismo commit, verde el
 * 5-dic, salió rojo el 7-dic (#2112). Una suite que mezcla las dos cosas pasa hoy y se cae sola el día que el calendario
 * cruza la fecha fija, y como `main` exige el CI en verde, bloquea los PR de todo el equipo.
 *
 * QUÉ PROMETE. Sale con código 1 y nombra el archivo y las líneas si una suite de `scripts/pruebas/` usa el reloj
 * (`now()`, `current_date`, `fn_hoy_lima()`, `new Date()`…) y también una fecha fija de 2025 en adelante (`'2026-12-05'`,
 * `make_date(2027, …)`) y no está en LEGADO, o si una del LEGADO suma una fecha fija más de las que tenía. Si una del
 * LEGADO ya tiene menos, o ya no mezcla, pide bajar su número o sacarla: la lista no miente. No mira el calendario (un
 * candado que dependiera del día se pondría rojo solo, que es justo lo que viene a evitar), no toca base de datos ni
 * necesita node_modules.
 *
 * QUÉ NO PUEDE DECIR. Lee el texto, no lo que corre. No ve el reloj que una FUNCIÓN usa por dentro (la prueba del 7-dic no
 * escribía el `now()` de `fn_plan_compra`), ni un año fijo escrito como número (`crear_plan_compra_propio(…, 2027)`), ni
 * una fecha fija del seed o de una migración. Tampoco sabe si la fecha y el reloj se cruzan: una fecha imposible (el 31 de
 * febrero) junto a `now()` no caduca nunca. La prueba de verdad es correr la suite con el reloj de la base adelantado.
 * Este candado solo obliga a mirarla antes de que entre.
 *
 * QUÉ HACER SI SALE ROJO. Deja la fecha relativa a hoy dentro de la transacción del caso: `now() - interval '135 days'`,
 * `retail.fn_hoy_lima() + 3`, o `make_date(extract(year from retail.fn_hoy_lima())::int + 1, 12, 31)` para un cambio de año
 * (como `impuestos.mjs` 14b, `plan_compra.mjs` o `plan_compra_descuento.mjs`). Si lo esperado sale de una regla con calendario
 * (la estación de una prenda), compáralo con lo que esa regla da para hoy (como T4j de `frescura_lectura.mjs`), no con «en el
 * futuro». Una escena armada en un mes lejano para que nada más caiga adentro también caduca (el día que el calendario llega a
 * su mes): su año se cuenta desde hoy con `scripts/pruebas/_escena_futura.mjs` (`anioEscena`, `fecha`, `hora`), como en
 * `estado_resultados.mjs`, `cuadre_ventas_finanzas.mjs` y `perdidas.mjs`. Si la fecha de verdad no se cruza con el reloj (una
 * fecha imposible, o una tarifa que rige desde un día que ya pasó), súbele el número en LEGADO y di en el PR por qué no caduca.
 * Si quitaste una, baja el número.
 *
 * USO
 *   node scripts/ci/fechas-fijas.mjs             → revisa scripts/pruebas
 *   node scripts/ci/fechas-fijas.mjs <carpeta>   → otra carpeta (para probarlo)
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/**
 * Una fecha escrita a mano, de 2025 a 2089: tras una comilla (`'2026-12-05'`, `"2027-01-10"`, `''2026-12-01''` dentro de un
 * `format`) o como año de `make_date`. Desde 2025: es lo que el reloj de hoy todavía alcanza con las ventanas del ERP (hasta
 * 18 meses atrás); lo de antes ya quedó atrás para siempre. Hasta 2089: `'2099-12-31'` es «sin fin», y no caduca.
 */
const FECHA_FIJA = /["'`]20(?:2[5-9]|[3-8]\d)-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])|\bmake_date\s*\(\s*20(?:2[5-9]|[3-8]\d)\b/gi;

/** El reloj: lo que cambia de valor cada día que corre la suite, en SQL o en JS. */
const RELOJ = /\bnow\(\)|\bcurrent_date\b|\bcurrent_timestamp\b|\blocaltimestamp\b|\bfn_hoy_lima\(\)|\bclock_timestamp\(\)|\bstatement_timestamp\(\)|\btransaction_timestamp\(\)|\bnew Date\(\)|\bDate\.now\(\)/i;

/** Una suite (o un ayudante `_*.mjs`) de `scripts/pruebas/`. */
const SUITE = /\.(?:mjs|sql)$/;

/**
 * Las suites que el 2026-12-07 ya mezclaban una fecha fija con el reloj, con cuántas fechas fijas tenían. Las que corre el CI
 * (todas menos `panel_comercial_aislado.sql`, que se corre a mano) se corrieron ese día con el reloj de la base adelantado, una
 * base nueva por fecha nacida ese día como la del CI, del 7-dic-2026 al 1-ene-2027 y en las fechas del backlog
 * `docs/backlog/2026-12-07-wonderful-sinoussi-9fd49f.md`; las que caducaban se arreglaron en el mismo PR. Estar aquí no dice
 * que la suite sea segura para siempre: dice que no se le suma una fecha fija sin volver a mirarla.
 */
export const LEGADO = new Map([
  ["activos_y_gastos_fijos.mjs", 56],
  ["anular_pago_nota_papel.mjs", 9],
  ["banco_lineas.mjs", 101],
  ["barrido_piso.mjs", 4],
  ["candados_pago_y_firma.mjs", 2],
  ["capacidad_piso.mjs", 21],
  ["cierre_carga_inicial.mjs", 10],
  ["cierre_diferencias.mjs", 105],
  ["cierre_mes.mjs", 117],
  ["claure_cierre.mjs", 1],
  ["claure_cuenta.mjs", 4],
  ["claure_efectivo_claudia.mjs", 1],
  ["claure_fuera_de_las_cifras.mjs", 1],
  ["claure_igv.mjs", 1],
  ["claure_igv_lo_pone_cayla.mjs", 1],
  ["claure_proyeccion.mjs", 1],
  ["club_avisos.mjs", 2],
  ["club_permisos.mjs", 3],
  ["comision_lotes.mjs", 10],
  ["compras_indicadores.mjs", 19],
  ["configuracion_caja_campanas.mjs", 8],
  ["costo_de_las_tallas.mjs", 9],
  ["costo_variante_al_desempate.mjs", 7],
  ["editar_cuentas.mjs", 3],
  ["factura_mes_cerrado.mjs", 42],
  ["finanzas_alcance_coherente.mjs", 89],
  ["finanzas_apartados_por_pago.mjs", 40],
  ["finanzas_lecturas_que_escalan.mjs", 40],
  ["finanzas_mes_cerrado.mjs", 28],
  ["flujo_caja.mjs", 3],
  ["fondos_entradas.mjs", 4],
  ["frescura_lectura.mjs", 86],
  ["fuera_de_cayla.mjs", 3],
  ["fusionar_productos.mjs", 1],
  ["gastos.mjs", 56],
  ["gastos_comprobante_tardio.mjs", 20],
  ["impuestos.mjs", 51],
  ["libro_reclamaciones.mjs", 9],
  ["motor_demanda_preparacion.mjs", 7],
  ["no_deducible.mjs", 7],
  ["panel_comercial_aislado.sql", 31],
  ["piso_plan_lectura.mjs", 6],
  ["plan_compra.mjs", 43],
  ["plan_compra_calendario.mjs", 16],
  ["plan_compra_pagos.mjs", 43],
  ["plan_compra_plazo.mjs", 2],
  ["plan_piso_foto_espacio.mjs", 8],
  ["planilla_conceptos.mjs", 6],
  ["pos_maquinas.mjs", 14],
  ["pos_pagos.mjs", 26],
  ["presupuesto.mjs", 101],
  ["produccion_cinco_pasos.mjs", 1],
  ["puente_residuo.mjs", 13],
  ["resumen_finanzas.mjs", 38],
  ["sire_propuestas.mjs", 3],
  ["temporadas.mjs", 10],
  ["tienda_trafico_resumen.mjs", 79],
  ["tienda_web_conf.mjs", 3],
]);

/** Las líneas (desde 1) donde hay una fecha fija, y cuántas hay en total. */
export function fechasFijas(texto) {
  const lineas = [];
  let total = 0;
  texto.split("\n").forEach((linea, i) => {
    const n = (linea.match(FECHA_FIJA) ?? []).length;
    if (n > 0) {
      lineas.push(i + 1);
      total += n;
    }
  });
  return { total, lineas };
}

/** ¿La suite usa el reloj en algún lado? */
export const usaReloj = (texto) => RELOJ.test(texto);

/** Las suites que mezclan, con cuántas fechas fijas tienen y en qué líneas: [[archivo, { total, lineas }], …], en orden. */
export function suitesQueMezclan(archivos) {
  const mezclan = [];
  for (const [archivo, texto] of archivos) {
    if (!usaReloj(texto)) continue;
    const fijas = fechasFijas(texto);
    if (fijas.total > 0) mezclan.push([archivo, fijas]);
  }
  return mezclan.sort(([a], [b]) => a.localeCompare(b));
}

/** Lo que el candado reclama, comparando lo que mezcla hoy con el LEGADO. Vacío = en orden. */
export function problemas(archivos, legado = LEGADO) {
  const hoy = new Map(suitesQueMezclan(archivos));
  const existen = new Set(archivos.map(([a]) => a));
  const salida = [];
  const reclamo = (archivo, tipo, mensaje) => salida.push({ archivo, tipo, mensaje });
  for (const [archivo, { total, lineas }] of hoy) {
    const permitido = legado.get(archivo);
    const donde = `líneas ${lineas.slice(0, 8).join(", ")}${lineas.length > 8 ? "…" : ""}`;
    if (permitido === undefined) reclamo(archivo, "nueva", `mezcla ${total} fecha(s) fija(s) con el reloj (${donde})`);
    else if (total > permitido) reclamo(archivo, "subio", `tiene ${total} fechas fijas y el LEGADO permite ${permitido} (${donde})`);
    else if (total < permitido) reclamo(archivo, "bajo", `tiene ${total} fechas fijas y el LEGADO dice ${permitido}: baja su número`);
  }
  for (const archivo of legado.keys()) {
    if (!existen.has(archivo)) reclamo(archivo, "no_existe", "está en el LEGADO pero ya no existe: sácala de la lista");
    else if (!hoy.has(archivo)) reclamo(archivo, "ya_no_mezcla", "está en el LEGADO pero ya no mezcla una fecha fija con el reloj: sácala de la lista");
  }
  return salida;
}

/** Lee las suites de una carpeta: [[nombre, texto], …]. */
export function leerSuites(carpeta) {
  return readdirSync(carpeta)
    .filter((n) => SUITE.test(n))
    .sort()
    .map((n) => [n, readFileSync(join(carpeta, n), "utf8")]);
}

function main() {
  const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const pruebas = join(raiz, "scripts", "pruebas");
  const carpeta = resolve(process.argv[2] ?? pruebas);
  // El LEGADO es de scripts/pruebas: otra carpeta (la de su prueba) se mira sin él, o todas sus suites «ya no existirían».
  const legado = carpeta === resolve(pruebas) ? LEGADO : new Map();
  const archivos = leerSuites(carpeta);
  const malos = problemas(archivos, legado);
  if (malos.length === 0) {
    console.log(`✓ ${archivos.length} suites en ${carpeta}: ninguna mezcla nueva de una fecha fija con el reloj (${legado.size} del legado, sin cambios).`);
    return;
  }
  console.error("✗ Suites que mezclan una fecha fija con el reloj: pasan hoy y se caen solas el día que el calendario cruza la fecha (2026-12-07, #2112).");
  for (const { archivo, mensaje } of malos) console.error(`  - ${archivo}: ${mensaje}`);
  console.error(
    "\nDeja la fecha relativa a hoy dentro de la transacción del caso (`now() - interval '135 days'`, `retail.fn_hoy_lima() + 3`, " +
      "`make_date(extract(year from retail.fn_hoy_lima())::int + 1, 12, 31)`); una escena «en el futuro», con scripts/pruebas/_escena_futura.mjs. " +
      "Si de verdad no se cruza con el reloj, súbele el número en " +
      "LEGADO y di en el PR por qué no caduca. Detalle: encabezado de scripts/ci/fechas-fijas.mjs.",
  );
  process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
