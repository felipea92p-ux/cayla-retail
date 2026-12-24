#!/usr/bin/env node
/**
 * Prueba de ADR-0328, actividad 14 — UNA sola definición de pérdida (`20261004220000_perdidas_una_sola_definicion.sql`).
 *
 * QUÉ CUBRE
 *   · C — la clasificación de cada tipo y motivo (`fn_perdida_razon`, `fn_perdida_lado`, `fn_es_perdida`), y que
 *         `fn_es_merma` (el nombre que usa Finanzas) diga EXACTAMENTE lo mismo;
 *   · T — totalidad: todo motivo de salida o de ajuste que una función de la base escribe hoy tiene su clase decidida aquí
 *         (si mañana una función escribe un motivo nuevo, esta prueba falla hasta que alguien decida si es pérdida);
 *   · TW — lo mismo para los motivos que la WEB manda a Ajustar (`MOTIVOS_AJUSTE`): una razón de tienda nueva (actividad 13:
 *         «Error al cobrar», «Uso interno», «Se dañó») hace fallar la prueba hasta que se decida su clase;
 *   · PU — la puerta suelta: `registrar_movimiento` rechaza todo motivo que la definición deja fuera (una salida «venta» o un
 *         ajuste «conteo_arranque» escritos a mano ya no esconden una pérdida) y deja pasar los que sí ve;
 *   · R — la pestaña: totales, razones, categoría, talla, «más faltan», lo que apareció aparte, bordes del mes en hora de
 *         Lima, exclusiones (stock inicial, conteo de arranque, movimiento interno, venta, liquidada), traslados (lo que faltó
 *         en la sede que envió; lo que llegó de más en la que recibió), venta anulada con prenda no vendible (costo sellado),
 *         «quedaron» para la resta a mano, filtros por prenda y por zona;
 *   · F — UNA respuesta: el total en soles de la pestaña es el 6951 del diario (antes la 659; migración 20261023012000), sede por sede; el diario asienta el faltante de
 *         traslado y el Balance ya no lo lista como causa; una resta «otro» ya no es «otra salida»;
 *   · K — con «Finanzas cuenta desde una fecha» (ADR-0332, `parametros_finanzas.inicio_finanzas`): la rama nueva del diario
 *         (el faltante de traslado) respeta el corte igual que el resto; la pestaña, que es inventario, no se corta; y desde
 *         la fecha vuelve a ser UNA respuesta;
 *   · P — permisos: el líder ve el costo por prenda, la integrante solo totales; sin el módulo Movimientos o en otra sede,
 *         nada; `anon` no ejecuta y las piezas internas no son de nadie;
 *   · G — la guarda: con un mes CERRADO que cambiaría, la migración aborta (se re-aplica su bloque sobre una copia) y nombra
 *         SOLO los meses que cambian; G3 cubre su otra mitad: un mes cerrado donde solo un traslado tuvo faltante.
 *   · M — las mermas pasan de la cuenta 659 a la 6951 (`20261023012000_mermas_a_la_cuenta_6951.sql`, sin pegar hasta el OK
 *         del contador): MISMAS líneas del diario salvo el código de esas mermas, los MISMOS totales del Estado de resultados
 *         (y su detalle de mermas suma el total), las diferencias de caja (6599) y el redondeo (6598) donde estaban, el
 *         «deshacer» del encabezado funciona y deja la función como estaba, repetir la migración no daña nada, y con un mes
 *         CERRADO aborta nombrándolo sin dejar nada hecho (con uno solo reabierto, o ya aplicada, no); y un mes cerrado ANTES
 *         con la 659 en su foto se sigue leyendo (el detalle de mermas sigue a la sección, no a un código).
 *   · MC — el candado de un mes EN CURSO: con DOS sesiones reales, una que simula un cierre a medias (escribió su diario
 *         congelado y todavía no toca `periodos`, como hace `cerrar_periodo`), la guarda de la migración y el «deshacer»
 *         ESPERAN a que ese cierre termine; con el candado solo sobre `periodos` pasaban de largo sin esperar.
 *
 * LOS NÚMEROS ESPERADOS ESTÁN CALCULADOS A MANO (comentario de la escena), no salen de las funciones.
 *
 * CÓMO. Igual que `estado_resultados.mjs`: cada escena en su transacción con ROLLBACK, sesión simulada con
 * `request.jwt.claim.sub`, en MARZO de dentro de cinco años (en 2026, el de 2031; `_escena_futura.mjs`), un mes sin datos de
 * nadie, y en tres sedes creadas por la escena.
 *
 * USO
 *   pnpm pruebas:perdidas    → con las migraciones ya aplicadas en el local
 */

import { execFile, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { anioEscena, fecha, hora } from "./_escena_futura.mjs";
import { DESHACER_DIARIO_UNA_VEZ, PEGAR_DE_NUEVO_SIN_DIARIO, REHACER_DIARIO_UNA_VEZ } from "./_deshacer_20261224171000.mjs";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante — Tienda Trujillo

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );
}
function correr(sql) {
  try {
    return { ok: true, salida: psql(`${sql}\nrollback;\n`).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}
/** Lo mismo que `correr`, pero sin bloquear: dos sesiones a la vez (la prueba MC). El SQL ya trae su propio final. */
function correrAparte(sql) {
  return new Promise((resolve) => {
    const hijo = execFile(
      "docker",
      ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
      (error, salida, stderr) => resolve(error ? { ok: false, mensaje: `${stderr ?? ""}${error.message ?? ""}` } : { ok: true, salida: salida.trim() })
    );
    hijo.stdin.end(sql);
  });
}
const cambiaA = (id) => `set local request.jwt.claim.sub = '${id}';\n`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 1500)}`);
  }
}
/** Cada verificación de la escena sale como una línea `caso|t`. Se exige que estén TODAS y en verdadero. */
function verificar(titulo, r, esperados) {
  if (!r.ok) {
    esperar(`${titulo}: la escena corre`, false, r);
    return;
  }
  const lineas = new Map(
    r.salida
      .split("\n")
      .filter((l) => l.includes("|"))
      .map((l) => {
        const i = l.lastIndexOf("|");
        return [l.slice(0, i), l.slice(i + 1)];
      })
  );
  for (const caso of esperados) esperar(caso, lineas.get(caso) === "t", lineas.has(caso) ? { valor: lineas.get(caso) } : { falta: caso, salida: r.salida.slice(-900) });
}
/** Los nombres de caso de un bloque SQL: cada `select 'NOMBRE',` de verificación. */
const casosDe = (sql) => [...sql.matchAll(/^select '([^']+)',/gm)].map((m) => m[1]);

// ============================================================================================================================
// C · Clasificación: (tipo, motivo, cantidad) → lado y razón. La tabla es la decisión de Felipe (ADR-0328 «Qué es perder»).
// ============================================================================================================================
const TABLA = [
  // tipo, motivo, cantidad, lado esperado, razón esperada, por qué
  ["ajuste", "merma", -2, "perdida", "a_mano", "merma a mano"],
  ["ajuste", "otro", -1, "perdida", "a_mano", "«otro» que resta (antes no era merma)"],
  ["ajuste", "reposicion", -1, "perdida", "a_mano", "una «reposición» que RESTA"],
  ["ajuste", "motivo_que_no_existe", -1, "perdida", "a_mano", "un motivo nuevo cae del lado que pide mirar"],
  ["ajuste", null, -1, "perdida", "a_mano", "un ajuste sin motivo"],
  ["ajuste", "conteo", -1, "perdida", "conteo", "faltante de un conteo"],
  ["ajuste", "conteo_fisico", -1, "perdida", "conteo", "faltante del «Conteo físico» de Ajustar"],
  ["ajuste", "conteo", 3, "aparecio", "conteo", "sobrante de un conteo: aparte, nunca restado"],
  ["ajuste", "hallazgo_conteo", 1, "aparecio", "conteo", "la que faltó en un conteo y apareció"],
  ["ajuste", "reposicion", 2, "aparecio", "a_mano", "«Encontré prendas»"],
  ["ajuste", "carga_inicial", -5, null, null, "el stock inicial no es pérdida"],
  ["ajuste", "conteo_arranque", -4, null, null, "el primer conteo de una sede no es pérdida (act. 15)"],
  ["ajuste", "conteo_arranque", 4, null, null, "ni aparición"],
  ["salida", "cuarentena_se_boto", 1, "perdida", "danada", "dañada que se botó"],
  ["salida", "cuarentena_donada", 1, "perdida", "danada", "dañada que se donó"],
  ["salida", "cuarentena_liquidada", 1, null, null, "lo liquidado es venta"],
  ["salida", "cuarentena_devuelta_proveedor", 1, null, null, "devolver al proveedor es un reclamo"],
  ["salida", "venta", 1, null, null, "venta"],
  ["salida", "cambio", 1, null, null, "la prenda que se llevó en un cambio"],
  ["salida", "traslado_salida", 1, null, null, "se fue a otra sede (su diferencia se mide en el traslado)"],
  ["salida", "reversion_produccion", 1, null, null, "producción revertida"],
  ["salida", "correccion_recepcion", 1, null, null, "se deshizo una tanda que salió antes de cerrar: nunca debió entrar"],
  ["salida", "fusion_producto", 1, null, null, "dos fichas de la misma prenda se fusionaron: la prenda sigue en la tienda (ADR-0650)"],
  ["salida", "regalo", 1, "perdida", "a_mano", "una salida suelta que no es venta"],
  ["entrada", "carga_inicial", 5, null, null, "entrada"],
  ["entrada", "recepcion", 5, null, null, "entrada"],
  ["traslado", "movimiento_interno", 3, null, null, "dentro de la sede (por estructura, no por motivo)"],
  ["traslado", null, 3, null, null, "un traslado sin motivo tampoco"],
  ["apartado", "apartado", 1, null, null, "apartar no saca la prenda"],
];
const lit = (v) => (v === null ? "null" : typeof v === "number" ? String(v) : `'${v}'`);
const CLASIFICACION = `
begin;
${TABLA.map(
  ([tipo, motivo, cant, lado, razon, porque]) =>
    `select 'C ${tipo} · ${motivo ?? "sin motivo"} · ${cant} → ${lado ?? "no cuenta"}${razon ? ` (${razon})` : ""}: ${porque}', ` +
    `(select retail.fn_perdida_lado(${lit(tipo)}, ${lit(motivo)}, ${cant}) is not distinct from ${lit(lado)} ` +
    `and retail.fn_perdida_razon(${lit(tipo)}, ${lit(motivo)}, ${cant}) is not distinct from ${lit(razon)} ` +
    `and retail.fn_es_perdida(${lit(tipo)}, ${lit(motivo)}, ${cant}) = ${lado === "perdida"} ` +
    `and retail.fn_es_merma(${lit(tipo)}, ${lit(motivo)}, ${cant}) = ${lado === "perdida"});`
).join("\n")}
`;

// ============================================================================================================================
// T · Totalidad: los motivos que las funciones de la base escriben HOY en una salida o un ajuste. La lista de abajo es la
// decisión tomada para cada uno; un motivo que aparezca y no esté aquí hace fallar la prueba («decide si es pérdida»).
// La salida de cuarentena se arma con `'cuarentena_' || estado`: se arma con los estados que acepta `prendas_danadas`,
// salvo los que la base resuelve SIN salida: 'en_cuarentena' (todavía no se resolvió) y 'se_arreglo' (ADR-0328 act. 10,
// 20261005140000: la prenda vuelve al almacén con `mover_interno`, un traslado dentro de la sede; nunca escribe
// 'cuarentena_se_arreglo'). Que siga siendo así lo vigila la verificación «T "Se arregló" no es una salida». Lo mismo
// 'no_estaba_danada' (ADR-0640, 20261110173000: `devolver_danada_sin_dano` la devuelve con `mover_interno`). Y 'devuelta_taller'
// (ADR-0734, 3c, 20261205003000): `devolver_danada_al_taller` la manda al Taller en una caja, con la 'traslado_salida' de todo
// traslado; nunca escribe 'cuarentena_devuelta_taller'. Lo vigila «T "Devuelta al Taller" sale en una caja».
// ============================================================================================================================
const DECIDIDOS = {
  salida: ["venta", "cambio", "traslado_salida", "reversion_produccion", "correccion_recepcion", "fusion_producto", "cuarentena_liquidada", "cuarentena_se_boto", "cuarentena_donada", "cuarentena_devuelta_proveedor"],
  ajuste: ["conteo", "hallazgo_conteo", "conteo_arranque", "carga_inicial"],
};
// Ajustes que escribe una función con un motivo de Ajustar, cuya clase ya decide `CLASE_WEB` (lo prueba TW): «reposicion» la
// escribe `resolver_sobrante_traslado` (ADR-0404) cuando una prenda de más se da por «encontrada», y es el mismo «Encontré
// prendas» de Ajustar (a mano, aparece). No va en DECIDIDOS.ajuste: esa lista también arma la puerta suelta (PU), y
// «reposicion» tiene allí su propia regla (pide nota y solo suma).
const AJUSTES_DE_AJUSTAR_ESCRITOS_POR_LA_BASE = ["reposicion"];
const TOTALIDAD = `
begin;
create temp table escritos as
select distinct x.tipo, x.motivo
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
       lateral (select (regexp_matches(p.prosrc, '''(salida|ajuste)''\\s*,\\s*[^,]+,\\s*''([a-z_]+)''', 'g')) as m) r,
       lateral (select r.m[1] as tipo, r.m[2] as motivo) x
 where n.nspname = 'retail' and p.prosrc ~* 'insert\\s+into\\s+(retail\\.)?movimientos'
   and x.motivo <> 'cuarentena_';
insert into escritos
select distinct 'salida', 'cuarentena_' || m[1]
  from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([a-z_]+)''', 'g') m
 where c.conrelid = 'retail.prendas_danadas'::regclass and pg_get_constraintdef(c.oid) like '%en_cuarentena%liquidada%'
   and m[1] not in ('en_cuarentena', 'se_arreglo', 'no_estaba_danada', 'devuelta_taller');
select 'T «Devuelta al Taller» sale en una caja: resolver_prenda_danada no la acepta y devolver_danada_al_taller escribe la traslado_salida de todo traslado, ninguna salida de cuarentena',
  (select count(*) >= 1 and bool_and(p.prosrc !~ 'devuelta_taller') from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'resolver_prenda_danada')
  and (select count(*) = 1 and bool_and(p.prosrc ~ '''salida''\\s*,\\s*[^,]+,\\s*''traslado_salida''' and p.prosrc !~ 'cuarentena_')
         from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'devolver_danada_al_taller');
select 'T «Se arregló» no es una salida: resolver_prenda_danada no la acepta y arreglar_prenda_danada mueve con mover_interno sin escribir en movimientos',
  (select count(*) >= 1 and bool_and(p.prosrc !~ 'se_arreglo') from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'resolver_prenda_danada')
  and (select count(*) = 1 and bool_and(p.prosrc ~ 'mover_interno\\s*\\(' and p.prosrc !~* 'insert\\s+into\\s+(retail\\.)?movimientos')
         from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'arreglar_prenda_danada');
select 'T los estados de una dañada salen de la base (se botó, donada, liquidada, devuelta al proveedor)', (select count(distinct motivo) = 4 from escritos where motivo in ('cuarentena_se_boto', 'cuarentena_donada', 'cuarentena_liquidada', 'cuarentena_devuelta_proveedor'));
select 'T hay motivos escritos por la base que revisar (la búsqueda funciona)', (select count(*) >= 6 from escritos);
select 'T toda salida que escribe una función tiene su clase decidida', (select coalesce(bool_and(motivo = any (array[${DECIDIDOS.salida.map(lit).join(", ")}])), true) from escritos where tipo = 'salida');
select 'T todo ajuste con motivo fijo que escribe una función tiene su clase decidida', (select coalesce(bool_and(motivo = any (array[${[...DECIDIDOS.ajuste, ...AJUSTES_DE_AJUSTAR_ESCRITOS_POR_LA_BASE].map(lit).join(", ")}])), true) from escritos where tipo = 'ajuste');
select 'T de las salidas que escribe la base, solo botada y donada son pérdida', (select bool_and(retail.fn_es_perdida('salida', motivo, 1) = (motivo in ('cuarentena_se_boto', 'cuarentena_donada'))) from escritos where tipo = 'salida');
`;

// ============================================================================================================================
// TW · Totalidad de lo que manda la WEB: los motivos de Ajustar (`MOTIVOS_AJUSTE` de `apps/web/lib/ajuste-reglas.ts`) llegan
// a la base como texto por parámetro, así que T no los ve. Cada uno tiene aquí su clase decidida, y la base tiene que decir la
// misma. La actividad 13 sumará razones de tienda («Error al cobrar», «Uso interno», «Se dañó»): hasta que alguien decida si
// cada una es pérdida (y cuál), esta prueba falla — sin ella caerían solas en «a mano» y en la merma de Finanzas.
// ============================================================================================================================
const AJUSTE_REGLAS = readFileSync(new URL("../../apps/web/lib/ajuste-reglas.ts", import.meta.url), "utf8");
const LISTA_AJUSTAR = AJUSTE_REGLAS.match(/MOTIVOS_AJUSTE\s*=\s*\[([\s\S]*?)\]\s*as const/);
const MOTIVOS_WEB = LISTA_AJUSTAR ? [...LISTA_AJUSTAR[1].matchAll(/valor:\s*"([a-z_]+)"/g)].map((m) => m[1]) : [];
/** La clase de cada motivo de Ajustar al RESTAR (la decisión; la base tiene que coincidir). */
const CLASE_WEB = { merma: "a_mano", otro: "a_mano", reposicion: "a_mano", conteo_fisico: "conteo" };
const MOTIVOS_WEB_SIN_CLASE = MOTIVOS_WEB.filter((m) => !Object.hasOwn(CLASE_WEB, m));
const TOTALIDAD_WEB = `
begin;
${Object.entries(CLASE_WEB)
  .map(([m, clase]) => `select 'TW «${m}» de Ajustar es «${clase}» en la base', (select retail.fn_perdida_razon('ajuste', ${lit(m)}, -1) is not distinct from ${lit(clase)});`)
  .join("\n")}
`;

// ============================================================================================================================
// PU · La puerta suelta. `registrar_movimiento` (RPC de Ajustar) recibe el motivo como texto: sin candado, una salida «venta»
// escrita a mano desaparecía de Pérdidas y de Finanzas. Se prueba con TODOS los motivos que la definición deja fuera (los de
// DECIDIDOS más los nombres viejos del traslado) y con los que sí ve. Como líder, en el almacén de Trujillo, con 10 prendas.
//   Fuera (13): venta, cambio, traslado_salida, reversion_produccion, correccion_recepcion, fusion_producto, cuarentena_liquidada, cuarentena_devuelta_proveedor,
//     transferencia, traslado (salidas) · conteo_arranque −1 y +1, carga_inicial −1 (ajustes).
//   Dentro (9, todas restan 1 → 9 prendas perdidas hoy): cuarentena_se_boto, cuarentena_donada, otro, regalo (salidas) ·
//     conteo, hallazgo_conteo, merma, conteo_fisico, otro (ajustes). Sin «reposición»: su propia regla pide nota.
// ============================================================================================================================
const PUERTA = [
  ...DECIDIDOS.salida.map((m) => ["salida", m, 1]),
  ...DECIDIDOS.ajuste.map((m) => ["ajuste", m, -1]),
  ["salida", "transferencia", 1],
  ["salida", "traslado", 1],
  ["ajuste", "conteo_arranque", 1],
  ["salida", "otro", 1],
  ["salida", "regalo", 1],
  ["ajuste", "merma", -1],
  ["ajuste", "conteo_fisico", -1],
  ["ajuste", "otro", -1],
];
// Una función (no una constante): usa AYUDANTES, que se declara más abajo.
const casosPuerta = () => `
begin;
${AYUDANTES}
${cambiaA(FELIPE)}
select (select id from retail.ubicaciones where nombre = 'Tienda Trujillo') as tru \\gset
select (select id from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'almacen_tienda' order by id limit 1) as alm \\gset
select (select v.id from retail.variantes v where v.id <> '22222222-2222-4222-8222-222222222222' and v.activo order by v.id limit 1) as v \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
values (:'v', :'tru', :'alm', 'entrada', 10, 'recepcion', now() - interval '2 days') returning id as e \\gset
select retail.fn_aplicar_movimiento(:'e');
select now() as desde \\gset
create temp table antes as select (retail.fn_perdidas_resumen(:'tru', retail.fn_hoy_lima(), retail.fn_hoy_lima(), :'v') #>> '{perdido,unidades}')::int as u;
create temp table pu as
select x.tipo, x.motivo, x.cant, retail.fn_perdida_razon(x.tipo, x.motivo, x.cant) as razon,
       pg_temp.intento(format('select retail.registrar_movimiento(%L, %L, %L, %s, %L, null, %L)', :'v', :'tru', x.tipo, x.cant, x.motivo, :'alm')) as msg
  from (values ${PUERTA.map(([t, m, c]) => `(${lit(t)}, ${lit(m)}, ${c})`).join(", ")}) x (tipo, motivo, cant);
select 'PU1 los 13 motivos que la definición deja fuera se rechazan en la puerta suelta (venta, cambio, traslado, liquidada, devuelta, producción, corrección de una recepción, fusión de productos, stock inicial, conteo de arranque)',
  (select count(*) = 13 and bool_and(msg <> 'SIN_ERROR') from pu where razon is null);
select 'PU1 y dicen adónde ir (el stock inicial puede frenarlo antes su propia puerta, 20261004210100)',
  (select bool_and(msg like '%tiene su propia pantalla%') from pu where razon is null and motivo <> 'carga_inicial');
select 'PU2 los 9 que la definición ve sí entran (salidas otro, regalo, botada, donada; ajustes merma, conteo, conteo físico, hallazgo, otro)',
  (select count(*) = 9 and bool_and(msg = 'SIN_ERROR') from pu where razon is not null);
select 'PU3 nada de lo rechazado quedó escrito, y todo lo que entró está en Pérdidas: 9 prendas',
  (select count(*) = 9 and bool_and(retail.fn_perdida_razon(tipo, motivo, cantidad) is not null)
     from retail.movimientos where variante_id = :'v' and ubicacion_id = :'tru' and created_at >= :'desde')
  and (select (retail.fn_perdidas_resumen(:'tru', retail.fn_hoy_lima(), retail.fn_hoy_lima(), :'v') #>> '{perdido,unidades}')::int - antes.u = 9 from antes);
`;

// ============================================================================================================================
// R/F/P · LA ESCENA DE MARZO del año de la escena (hoy + 5: en 2026, 2031; hora de Lima). Sedes nuevas: T (con piso y
// almacén), O (otra tienda) y Z (solo para fijar costos). Prendas: v1 cuesta 40, v2 cuesta 25 (vendida con costo sellado
// 30), v3 sin costo (0).
//
//   En T, PÉRDIDAS de marzo:
//     M1  v1 −1 conteo (3-mar, piso)                         1 × 40 =  40   conteo
//     M2  v1 −2 merma con nota (10-mar, piso)                2 × 40 =  80   a_mano · quedaron 2 (10 − 1 − 4 − 1 − 2)
//     M3  v2 −3 otro SIN nota (12-mar, almacén)              3 × 25 =  75   a_mano · quedaron 0 (la dejó en 0)
//     M6  v3 se botó (16-mar, cuarentena)                    1 ×  0 =   0   danada · sin costo
//     TT  traslado T→O cerrado el 20-mar: v2 enviada 2, llegó 1   1 × 25 =  25   traslado (en T, la que envió)
//     AN  venta de v2 anulada el 22-mar, condición «danada_donar»  1 × 30 =  30   danada (costo SELLADO 30, no el de hoy)
//     → 9 prendas, S/ 250, 1 sin costo, 6 hechos
//   En T, APARECIÓ (aparte, nunca restado):
//     M4  v1 +1 reposición (14-mar, almacén)  40 · M5  v1 +2 hallazgo_conteo (15-mar, almacén)  80
//     TO  traslado O→T cerrado el 20-mar: llegó v3 que no venía  0
//     → 4 prendas, S/ 120, 3 hechos
//   NO cuentan: M7 liquidada · M8 v1 −4 conteo_arranque · M9 v1 −1 carga_inicial (ajuste) · M10 v1 3 piso→almacén ·
//     M11 venta · M12 1-abr 00:10 Lima · M13 las 23:50 del último de febrero · venta anulada «vendible» · venta de prueba anulada.
//   En O: TO envió 3 v1 y llegaron 1 → faltaron 2 × 40 = 80 (traslado, en O). Lo que llegó de más de TT: nada.
// ============================================================================================================================
const AYUDANTES = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_msg text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_msg = message_text;
  return v_msg;
end;
$f$;
create temp table k (n text primary key, id uuid not null default gen_random_uuid());
create function pg_temp.k(p text) returns uuid language sql as $f$
  insert into k (n) values (p) on conflict (n) do update set n = excluded.n returning id
$f$;
`;

const ESCENA = `
begin;
-- La escena vive cinco años adelante, contados desde hoy dentro de la transacción (en 2026, 2031). Con 2031 fijo, en marzo de
-- 2031 lo que el seed siembra «hoy» caía en su mes y cambiaba las cifras (F3).
${anioEscena(5)}
${AYUDANTES}
${cambiaA(FELIPE)}
insert into retail.ubicaciones (nombre, tipo) values ('Tienda Pérdidas T', 'tienda') returning id as t \\gset
insert into retail.ubicaciones (nombre, tipo) values ('Tienda Pérdidas O', 'tienda') returning id as o \\gset
insert into retail.ubicaciones (nombre, tipo) values ('Tienda Pérdidas Z', 'tienda') returning id as z \\gset
select (select id from retail.ubicaciones where nombre = 'Tienda Trujillo') as tru \\gset
select (select id from retail.sububicaciones where ubicacion_id = :'tru' order by (tipo = 'piso_venta') desc, id limit 1) as tru_sub \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
select :'t', x.nombre, x.tipo from (values ('Piso P', 'piso_venta'), ('Almacén P', 'almacen_tienda'), ('Cuarentena P', 'cuarentena')) x (nombre, tipo)
 where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = :'t' and s.tipo = x.tipo);
select (select id from retail.sububicaciones where ubicacion_id = :'t' and tipo = 'piso_venta') as piso \\gset
select (select id from retail.sububicaciones where ubicacion_id = :'t' and tipo = 'almacen_tienda') as alm \\gset
select (select id from retail.sububicaciones where ubicacion_id = :'t' and tipo = 'cuarentena') as cua \\gset
-- Tres prendas reales con talla, color y categoría, de combinaciones distintas.
select (array_agg(x.id order by x.id))[1] as v1, (array_agg(x.id order by x.id))[2] as v2, (array_agg(x.id order by x.id))[3] as v3
  from (select distinct on (p.categoria_id, v.talla_id, v.color_codigo) v.id
          from retail.variantes v join retail.productos p on p.id = v.producto_id
         where v.id <> '22222222-2222-4222-8222-222222222222' and v.talla_id is not null and v.color_codigo is not null and p.categoria_id is not null
         order by p.categoria_id, v.talla_id, v.color_codigo, v.id
         limit 3) x \\gset
-- Costos: un cambio de costo el 1-ene del año de la escena (su entrada vive en Z, para no tocar el libro de T).
create function pg_temp.costo(p_var uuid, p_costo numeric, p_z uuid, p_cuando timestamptz) returns void language sql as $f$
  with m as (
    insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
    values (p_var, p_z, 'entrada', 1, 'recepcion', p_cuando) returning id
  )
  insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  select p_var, 0, 0, 1, p_costo, p_costo, 'compra', m.id, p_cuando from m
$f$;
select pg_temp.costo(:'v1', 40, :'z', ${hora("01-01 12:00")}), pg_temp.costo(:'v2', 25, :'z', ${hora("01-01 12:00")}), pg_temp.costo(:'v3', 0, :'z', ${hora("01-01 12:00")});

-- El libro de T.
insert into retail.movimientos (id, variante_id, ubicacion_id, sububicacion_id, ubicacion_destino_id, sububicacion_destino_id, tipo, cantidad, motivo, nota, created_at) values
  (pg_temp.k('M0'),  :'v1', :'t', :'piso', null, null, 'entrada', 10, 'carga_inicial', null, ${hora("02-01 10:00")}),
  (pg_temp.k('M0b'), :'v2', :'t', :'alm',  null, null, 'entrada',  3, 'carga_inicial', null, ${hora("02-01 10:00")}),
  (pg_temp.k('M13'), :'v1', :'t', :'piso', null, null, 'ajuste',  -1, 'merma', null,            ${hora("03-01 00:00")} - interval '10 minutes'),
  (pg_temp.k('M8'),  :'v1', :'t', :'piso', null, null, 'ajuste',  -4, 'conteo_arranque', null,  ${hora("03-01 09:00")}),
  (pg_temp.k('M1'),  :'v1', :'t', :'piso', null, null, 'ajuste',  -1, 'conteo', null,           ${hora("03-03 12:00")}),
  (pg_temp.k('M2'),  :'v1', :'t', :'piso', null, null, 'ajuste',  -2, 'merma', 'se manchó',     ${hora("03-10 12:00")}),
  (pg_temp.k('M3'),  :'v2', :'t', :'alm',  null, null, 'ajuste',  -3, 'otro', '   ',            ${hora("03-12 12:00")}),
  (pg_temp.k('M4'),  :'v1', :'t', :'alm',  null, null, 'ajuste',   1, 'reposicion', null,       ${hora("03-14 12:00")}),
  (pg_temp.k('M5'),  :'v1', :'t', :'alm',  null, null, 'ajuste',   2, 'hallazgo_conteo', null,  ${hora("03-15 12:00")}),
  (pg_temp.k('M6'),  :'v3', :'t', :'cua',  null, null, 'salida',   1, 'cuarentena_se_boto', null, ${hora("03-16 12:00")}),
  (pg_temp.k('M7'),  :'v1', :'t', :'cua',  null, null, 'salida',   1, 'cuarentena_liquidada', null, ${hora("03-17 12:00")}),
  (pg_temp.k('M9'),  :'v1', :'t', :'piso', null, null, 'ajuste',  -1, 'carga_inicial', null,    ${hora("03-17 13:00")}),
  (pg_temp.k('M10'), :'v1', :'t', :'piso', :'t', :'alm',  'traslado', 3, 'movimiento_interno', null, ${hora("03-18 12:00")}),
  (pg_temp.k('M11'), :'v1', :'t', :'piso', null, null, 'salida',   1, 'venta', null,            ${hora("03-19 12:00")}),
  (pg_temp.k('M12'), :'v1', :'t', :'piso', null, null, 'ajuste',  -1, 'merma', null,            ${hora("04-01 00:10")});

-- En Trujillo (la sede de la integrante): una merma de v1 en marzo, para que ella tenga algo que ver.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
values (:'v1', :'tru', :'tru_sub', 'ajuste', -1, 'merma', ${hora("03-05 12:00")});

-- Traslado TT: T → O, enviadas 2 v2, llegó 1. Traslado TO: O → T, enviadas 3 v1, llegó 1 v1 y 1 v3 que no venía.
insert into retail.transferencias (id, ubicacion_origen_id, ubicacion_destino_id, estado, cerrado_en, nota_cierre, created_at) values
  (pg_temp.k('TT'), :'t', :'o', 'cerrada', ${hora("03-20 18:00")}, 'faltó una en la caja', ${hora("03-19 09:00")}),
  (pg_temp.k('TO'), :'o', :'t', 'cerrada', ${hora("03-20 19:00")}, null,                   ${hora("03-19 09:00")});
insert into retail.transferencia_items (id, transferencia_id, variante_id, cantidad) values
  (pg_temp.k('TTi'), pg_temp.k('TT'), :'v2', 2), (pg_temp.k('TOi'), pg_temp.k('TO'), :'v1', 3);
insert into retail.transferencia_recepciones (id, transferencia_id, variante_id, cantidad_recibida) values
  (pg_temp.k('TTr'), pg_temp.k('TT'), :'v2', 1), (pg_temp.k('TOr1'), pg_temp.k('TO'), :'v1', 1), (pg_temp.k('TOr3'), pg_temp.k('TO'), :'v3', 1);
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, transferencia_item_id, transferencia_recepcion_id, created_at) values
  (:'v2', :'t', 'salida',  2, 'traslado_salida',  pg_temp.k('TTi'), null,              ${hora("03-19 09:00")}),
  (:'v2', :'o', 'entrada', 1, 'traslado_entrada', null,              pg_temp.k('TTr'),  ${hora("03-20 18:00")}),
  (:'v1', :'o', 'salida',  3, 'traslado_salida',  pg_temp.k('TOi'), null,              ${hora("03-19 09:00")}),
  (:'v1', :'t', 'entrada', 1, 'traslado_entrada', null,              pg_temp.k('TOr1'), ${hora("03-20 19:00")}),
  (:'v3', :'t', 'entrada', 1, 'traslado_entrada', null,              pg_temp.k('TOr3'), ${hora("03-20 19:00")});

-- Ventas anuladas: AN (prenda no vendible: pérdida al costo SELLADO 30), AV (vendible: vuelve al stock), AP (de prueba).
insert into retail.ventas (id, ubicacion_id, estado, anulado_en, motivo_anulacion, es_prueba, created_at) values
  (pg_temp.k('AN'), :'t', 'anulada', ${hora("03-22 12:00")}, 'venía rota', false, ${hora("03-21 12:00")}),
  (pg_temp.k('AV'), :'t', 'anulada', ${hora("03-22 13:00")}, 'se arrepintió', false, ${hora("03-21 13:00")}),
  (pg_temp.k('AP'), :'t', 'anulada', ${hora("03-22 14:00")}, 'prueba', true, ${hora("03-21 14:00")});
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, costo_unitario) values
  (pg_temp.k('ANi'), pg_temp.k('AN'), :'v2', 1, 100, 30),
  (pg_temp.k('AVi'), pg_temp.k('AV'), :'v2', 1, 100, 30),
  (pg_temp.k('APi'), pg_temp.k('AP'), :'v2', 1, 100, 30);
-- Cobradas en efectivo (sin el cobro, el asiento de la venta no cuadraría).
insert into retail.venta_pagos (venta_id, metodo, monto) values (pg_temp.k('AN'), 'efectivo', 100), (pg_temp.k('AV'), 'efectivo', 100), (pg_temp.k('AP'), 'efectivo', 100);
insert into retail.venta_anulacion_items (venta_id, venta_item_id, condicion) values
  (pg_temp.k('AN'), pg_temp.k('ANi'), 'danada_donar'),
  (pg_temp.k('AV'), pg_temp.k('AVi'), 'vendible'),
  (pg_temp.k('AP'), pg_temp.k('APi'), 'danada_donar');

create temp table r as select retail.fn_perdidas_resumen(:'t', ${fecha("03-01")}, ${fecha("03-31")}) as j;
create temp table ro as select retail.fn_perdidas_resumen(:'o', ${fecha("03-01")}, ${fecha("03-31")}) as j;
create temp table h as select x.x from r, jsonb_array_elements(r.j -> 'hechos') x (x);
`;

const CASOS_RESUMEN = `
select 'R1 T perdió 9 prendas, S/ 250 al costo de cada día, 1 sin costo cargado, en 6 hechos',
  (select (j #>> '{perdido,unidades}')::int = 9 and (j #>> '{perdido,soles}')::numeric = 250 and (j #>> '{perdido,sin_costo}')::int = 1 and (j #>> '{perdido,hechos}')::int = 6 from r);
select 'R1 lo que apareció va aparte y no se resta: 4 prendas, S/ 120, 3 hechos',
  (select (j #>> '{aparecio,unidades}')::int = 4 and (j #>> '{aparecio,soles}')::numeric = 120 and (j #>> '{aparecio,hechos}')::int = 3 from r);
select 'R2 por razón: faltó al contar 1 · a mano 5 · dañada 2 · traslado 1',
  (select count(*) = 4
          and bool_and(case x ->> 'razon' when 'conteo' then (x ->> 'unidades')::int = 1 and (x ->> 'soles')::numeric = 40
                                          when 'a_mano' then (x ->> 'unidades')::int = 5 and (x ->> 'soles')::numeric = 155
                                          when 'danada' then (x ->> 'unidades')::int = 2 and (x ->> 'soles')::numeric = 30
                                          when 'traslado' then (x ->> 'unidades')::int = 1 and (x ->> 'soles')::numeric = 25 end)
     from r, jsonb_array_elements(j -> 'por_razon') x where x ->> 'lado' = 'perdida');
select 'R2 y lo que apareció por su razón: a mano 1 · al contar 2 · traslado 1',
  (select count(*) = 3 and sum((x ->> 'unidades')::int) filter (where x ->> 'razon' = 'conteo') = 2
          and sum((x ->> 'unidades')::int) filter (where x ->> 'razon' = 'a_mano') = 1 and sum((x ->> 'unidades')::int) filter (where x ->> 'razon' = 'traslado') = 1
     from r, jsonb_array_elements(j -> 'por_razon') x where x ->> 'lado' = 'aparecio');
select 'R3 por categoría y por talla suman lo perdido (9 prendas, S/ 250)',
  (select sum((x ->> 'unidades')::int) = 9 and sum((x ->> 'soles')::numeric) = 250 from r, jsonb_array_elements(j -> 'por_categoria') x)
  and (select sum((x ->> 'unidades')::int) = 9 and sum((x ->> 'soles')::numeric) = 250 from r, jsonb_array_elements(j -> 'por_talla') x);
select 'R3 «más faltan»: primero la categoría · talla · color de v2 (5 prendas en 3 días), después la de v1 (3)',
  (select (j -> 'mas_faltan' -> 0 ->> 'unidades')::int = 5 and (j -> 'mas_faltan' -> 0 ->> 'veces')::int = 3
          and (j -> 'mas_faltan' -> 1 ->> 'unidades')::int = 3
          and (j -> 'mas_faltan' -> 0 ->> 'talla') = (select t.valor from retail.variantes v join retail.tallas t on t.id = v.talla_id where v.id = :'v2')
     from r);
select 'R4 el borde del mes es la medianoche de Lima: ni las 23:50 del último de febrero ni el 1-abr 00:10',
  (select count(*) = 0 from h where (x ->> 'id')::uuid in (pg_temp.k('M12'), pg_temp.k('M13'))) and (select count(*) = 9 from h);
select 'R4 no cuentan: liquidada, conteo de arranque, stock inicial, movimiento interno, venta, anulada vendible, venta de prueba',
  (select count(*) = 0 from h where (x ->> 'id')::uuid in (pg_temp.k('M7'), pg_temp.k('M8'), pg_temp.k('M9'), pg_temp.k('M10'), pg_temp.k('M11'), pg_temp.k('AVi'), pg_temp.k('APi')));
select 'R5 lo que faltó en el traslado T→O es pérdida de T (la que envió), con su nota y su número',
  (select count(*) = 1 and bool_and(x ->> 'razon' = 'traslado' and x ->> 'lado' = 'perdida' and (x ->> 'unidades')::int = 1 and x ->> 'nota' = 'faltó una en la caja'
                                    and x ->> 'documento_tipo' = 'traslado' and (x ->> 'documento_numero') is not null and (x ->> 'con_documento')::boolean)
     from h where x ->> 'fuente' = 'traslado' and x ->> 'lado' = 'perdida');
select 'R5 lo que llegó de más (v3, que no venía) aparece en T, la que recibió',
  (select count(*) = 1 and bool_and((x ->> 'variante_id')::uuid = :'v3') from h where x ->> 'fuente' = 'traslado' and x ->> 'lado' = 'aparecio');
select 'R5 O perdió las 2 v1 que no llegaron a T: S/ 80',
  (select (j #>> '{perdido,unidades}')::int = 2 and (j #>> '{perdido,soles}')::numeric = 80 and (j #>> '{aparecio,unidades}')::int = 0 from ro);
select 'R6 la venta anulada con prenda no vendible es pérdida «dañada» al costo SELLADO (30, no 25)',
  (select count(*) = 1 and bool_and(x ->> 'razon' = 'danada' and (x ->> 'costo_unitario')::numeric = 30 and x ->> 'documento_tipo' = 'venta')
     from h where (x ->> 'id')::uuid = pg_temp.k('ANi'));
select 'R7 «quedaron»: la resta «otro» dejó la talla en 0 y la merma dejó 2 (el libro hasta ese instante, febrero incluido)',
  (select (x ->> 'quedaron')::int = 0 from h where (x ->> 'id')::uuid = pg_temp.k('M3'))
  and (select (x ->> 'quedaron')::int = 2 from h where (x ->> 'id')::uuid = pg_temp.k('M2'));
select 'R7 una nota en blanco es «sin nota»; la escrita se conserva',
  (select x -> 'nota' = 'null'::jsonb from h where (x ->> 'id')::uuid = pg_temp.k('M3'))
  and (select x ->> 'nota' = 'se manchó' from h where (x ->> 'id')::uuid = pg_temp.k('M2'));
select 'R7 «quedaron» solo en las restas a mano sin documento',
  (select bool_and(x -> 'quedaron' = 'null'::jsonb) from h where x ->> 'fuente' <> 'movimiento' or x ->> 'lado' <> 'perdida');
select 'R8 filtro por prenda: solo v1 (2 perdidas, 2 aparecidas)',
  (select (j #>> '{perdido,hechos}')::int = 2 and (j #>> '{aparecio,hechos}')::int = 2
     from (select retail.fn_perdidas_resumen(:'t', ${fecha("03-01")}, ${fecha("03-31")}, :'v1') as j) q);
select 'R8 filtro por zona: solo el almacén (la resta «otro» y las dos que aparecieron)',
  (select (j #>> '{perdido,hechos}')::int = 1 and (j #>> '{aparecio,hechos}')::int = 2
     from (select retail.fn_perdidas_resumen(:'t', ${fecha("03-01")}, ${fecha("03-31")}, null, :'alm') as j) q);
select 'R9 la lista viene de la más reciente a la más vieja, con prenda, talla y color',
  (select bool_and(x ->> 'producto' is not null and x ->> 'talla' is not null) from h)
  and (select (j -> 'hechos' -> 0 ->> 'instante')::timestamptz >= (j -> 'hechos' -> 1 ->> 'instante')::timestamptz from r);
select 'R9 un rango al revés o de más de un año se rechaza',
  (select pg_temp.intento(format('select retail.fn_perdidas_resumen(%L, %L, %L)', :'t', ${fecha("03-31")}, ${fecha("03-01")})) like '%rango%')
  and (select pg_temp.intento(format('select retail.fn_perdidas_resumen(%L, %L, %L)', :'t', make_date(:anio_escena - 2, 1, 1), ${fecha("03-01")})) like '%un año%');
`;

const CASOS_FINANZAS = `
create temp table dia as select * from retail.fn_asientos(${fecha("03-01")}, ${fecha("03-31")});
select 'F1 UNA respuesta: el 6951 del diario de T es el total de la pestaña (S/ 250)',
  (select coalesce(sum(debe), 0) from dia where ubicacion_id = :'t' and cuenta = '6951') = (select (j #>> '{perdido,soles}')::numeric from r);
select 'F1 y en O también (S/ 80, el faltante del traslado que envió)',
  (select coalesce(sum(debe), 0) from dia where ubicacion_id = :'o' and cuenta = '6951') = (select (j #>> '{perdido,soles}')::numeric from ro)
  and (select (j #>> '{perdido,soles}')::numeric = 80 from ro);
select 'F2 el diario asienta lo que faltó en el traslado: 6951 contra 201, en la sede que lo envió',
  (select sum(debe) filter (where cuenta = '6951') = 25 and sum(haber) filter (where cuenta = '201') = 25 and bool_and(ubicacion_id = :'t')
     from dia where regla = 'merma_traslado' and origen_id = pg_temp.k('TTi'));
select 'F2 la resta «otro» es merma a mano (merma_merma), ya no «conteo»',
  (select bool_and(regla = 'merma_merma') and sum(debe) = 75 from dia where origen_id = pg_temp.k('M3') and cuenta = '6951');
select 'F2 cada asiento cuadra', (select count(*) = 0 from retail.fn_asientos_descuadrados(${fecha("03-01")}, ${fecha("03-31")}));
select 'F3 el Balance ya no lista el faltante de traslado como causa (lo explica el diario)',
  (select count(*) = 0 from retail.fn_bal_causas_mercaderia(${fecha("03-01")}, ${fecha("03-31")}) where clave = 'faltante_traslado');
-- «Otras salidas» de marzo: la liquidada (40), el stock inicial corregido (40) y el conteo de arranque (4 × 40 = 160) —no son
-- pérdida y siguen siendo una causa del Balance—. La resta «otro» (75) ya no está: es merma. Antes eran 315.
select 'F3 ni la resta «otro» como «otra salida» (quedan la liquidada, el stock inicial y el conteo de arranque: 240)',
  (select monto = 240 from retail.fn_bal_causas_mercaderia(${fecha("03-01")}, ${fecha("03-31")}) where clave = 'otras_salidas');
select 'F4 el Estado de resultados de T dice mermas S/ 250, con su detalle «faltó en traslado»',
  (select mermas = 250 and exists (select 1 from jsonb_array_elements(detalle_mermas) x where x ->> 'regla' = 'merma_traslado' and (x ->> 'monto')::numeric = 25)
     from retail.fn_estado_resultados(${fecha("03-01")}, ${fecha("03-31")}, :'t'));
`;

// K · ADR-0332 (Finanzas cuenta desde `inicio_finanzas`, ya en producción). La merma de traslado (7c) lee `v_ini`/`v_fin`,
// que en `fn_asientos` ya salen del corte: un traslado anterior a la fecha no entra, como ninguna otra merma. La pestaña es
// inventario (Movimientos), no Finanzas: el corte no la toca y sigue diciendo lo que se perdió. «UNA respuesta» vale desde
// la fecha de arranque. M12 (v1 −1 merma, 1-abr 00:10 Lima, S/ 40) es lo único de T en abril.
const CASOS_CORTE = `
update retail.parametros_finanzas set inicio_finanzas = ${fecha("04-01")} where id;
create temp table dia_corte as select * from retail.fn_asientos(${fecha("03-01")}, ${fecha("04-30")});
select 'K1 con Finanzas desde abril, el diario de marzo a abril no asienta el faltante del traslado de marzo (ni en T ni en O)',
  (select count(*) = 0 from dia_corte where regla = 'merma_traslado' and ubicacion_id in (:'t', :'o'));
select 'K1 y de T solo queda la merma del 1-abr 00:10 Lima (S/ 40): lo de marzo no entra',
  (select coalesce(sum(debe), 0) = 40 from dia_corte where ubicacion_id = :'t' and cuenta = '6951');
select 'K2 un rango que termina antes del corte no devuelve nada, y el Estado de resultados de marzo de T dice mermas 0',
  (select count(*) = 0 from retail.fn_asientos(${fecha("03-01")}, ${fecha("03-31")}) where ubicacion_id in (:'t', :'o'))
  and (select coalesce(sum(mermas), 0) = 0 from retail.fn_estado_resultados(${fecha("03-01")}, ${fecha("03-31")}, :'t'));
select 'K3 la pestaña Pérdidas es inventario, no Finanzas: marzo de T sigue en S/ 250 (el corte no la toca)',
  (select (j #>> '{perdido,soles}')::numeric = 250 from (select retail.fn_perdidas_resumen(:'t', ${fecha("03-01")}, ${fecha("03-31")}) as j) q);
update retail.parametros_finanzas set inicio_finanzas = ${fecha("03-01")} where id;
select 'K4 con Finanzas desde marzo, UNA respuesta otra vez: el 6951 de marzo de T es la pestaña (S/ 250), traslado incluido (S/ 25)',
  (select coalesce(sum(debe), 0) = 250 from retail.fn_asientos(${fecha("03-01")}, ${fecha("03-31")}) where ubicacion_id = :'t' and cuenta = '6951')
  and (select coalesce(sum(debe), 0) = 25 from retail.fn_asientos(${fecha("03-01")}, ${fecha("03-31")}) where ubicacion_id = :'t' and cuenta = '6951' and regla = 'merma_traslado');
`;

const CASOS_PERMISOS = `
select 'P1 el líder ve el costo por prenda', (select bool_and((r.j ->> 've_costo')::boolean and x -> 'costo_unitario' <> 'null'::jsonb) from r, jsonb_array_elements(r.j -> 'hechos') x);
select 'P1 y filtrada a una prenda sigue viendo sus soles (v1 en T: 3 prendas, S/ 120)',
  (select (j #>> '{perdido,unidades}')::int = 3 and (j #>> '{perdido,soles}')::numeric = 120
     from (select retail.fn_perdidas_resumen(:'t', ${fecha("03-01")}, ${fecha("03-31")}, :'v1') as j) q);
${cambiaA(MICAELA)}
select 'P2 una integrante no ve las pérdidas de otra sede',
  (select pg_temp.intento(format('select retail.fn_perdidas_resumen(%L, %L, %L)', :'t', ${fecha("03-01")}, ${fecha("03-31")})) like '%permiso%');
create temp table rm as select retail.fn_perdidas_resumen(:'tru', ${fecha("03-01")}, ${fecha("03-31")}) as j;
select 'P3 en su sede ve unidades y totales en soles (1 prenda, S/ 40), nunca el costo por prenda',
  (select not (j ->> 've_costo')::boolean and (j #>> '{perdido,unidades}')::int = 1 and (j #>> '{perdido,soles}')::numeric = 40 from rm)
  and (select count(*) = 1 and bool_and(x -> 'costo_unitario' = 'null'::jsonb) from rm, jsonb_array_elements(rm.j -> 'hechos') x);
-- Filtrada a UNA prenda, «S/ total ÷ prendas» sería su costo: la base no le manda ningún soles (revisión adversarial).
create temp table rmp as select retail.fn_perdidas_resumen(:'tru', ${fecha("03-01")}, ${fecha("03-31")}, :'v1') as j;
select 'P3 filtrada a una prenda, la integrante ve solo unidades: ningún soles (su total sería el costo de la prenda)',
  (select (j #>> '{perdido,unidades}')::int = 1 and j #> '{perdido,soles}' = 'null'::jsonb and j #> '{aparecio,soles}' = 'null'::jsonb from rmp)
  and (select count(*) >= 3 and bool_and(x -> 'soles' = 'null'::jsonb)
         from rmp, jsonb_array_elements((rmp.j -> 'por_razon') || (rmp.j -> 'por_categoria') || (rmp.j -> 'por_talla')) x);
select 'P3 y filtrada a una zona vuelve a ver los totales en soles (una zona junta prendas distintas)',
  (select (j #>> '{perdido,soles}')::numeric = 40
     from (select retail.fn_perdidas_resumen(:'tru', ${fecha("03-01")}, ${fecha("03-31")}, null, :'tru_sub') as j) q);
delete from retail.rol_modulos where modulo = 'movimientos' and rol_id = (select id from retail.roles where clave = 'integrante');
select 'P4 sin el módulo Movimientos, nada',
  (select pg_temp.intento(format('select retail.fn_perdidas_resumen(%L, %L, %L)', :'tru', ${fecha("03-01")}, ${fecha("03-31")})) like '%Movimientos%');
reset role;
select 'P5 anon no ejecuta la lectura; las piezas internas no son de nadie',
  not has_function_privilege('anon', 'retail.fn_perdidas_resumen(uuid, date, date, uuid, uuid)', 'execute')
  and has_function_privilege('authenticated', 'retail.fn_perdidas_resumen(uuid, date, date, uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'retail.fn_perdidas_hechos(uuid, timestamptz, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'retail.fn_perdidas_de_traslados(uuid, timestamptz, timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'retail.fn_perdida_razon(text, text, integer)', 'execute');
`;

// ============================================================================================================================
// I · El resumen de Inventario (`fn_resumen_variantes.mermas_ventana`) usa la misma definición. Su ventana termina HOY, así
// que se prueba con fechas relativas a ahora: una resta «otro» (antes no contaba) sí; un conteo de arranque, no.
// ============================================================================================================================
const RESUMEN_INVENTARIO = `
begin;
${cambiaA(FELIPE)}
insert into retail.ubicaciones (nombre, tipo) values ('Tienda Pérdidas I', 'tienda') returning id as ti \\gset
select (select v.id from retail.variantes v where v.id <> '22222222-2222-4222-8222-222222222222' order by v.id limit 1) as vi \\gset
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at) values
  (:'vi', :'ti', 'entrada', 5, 'carga_inicial', now() - interval '5 days'),
  (:'vi', :'ti', 'ajuste', -2, 'otro', now() - interval '1 day'),
  (:'vi', :'ti', 'ajuste', -1, 'conteo_arranque', now() - interval '1 day'),
  (:'vi', :'ti', 'salida', 1, 'cuarentena_donada', now() - interval '1 day');
select 'I1 el resumen de Inventario cuenta la resta «otro» y la donada (3), no el conteo de arranque',
  (select mermas_ventana = 3 from retail.fn_resumen_variantes(:'ti', 30) where variante_id = :'vi');
`;

// ============================================================================================================================
// G · La guarda de la migración. Sobre una copia de la escena: se devuelve `fn_es_merma` a su versión vieja (para que la
// guarda mida), se CIERRA marzo de T y se corre el bloque `do $guarda$` de la migración: tiene que abortar y decir el mes.
// ============================================================================================================================
const MIGRACION = readFileSync(new URL("../../supabase/migrations/20261004220000_perdidas_una_sola_definicion.sql", import.meta.url), "utf8");
const GUARDA = MIGRACION.slice(MIGRACION.indexOf("do $guarda$"), MIGRACION.indexOf("$guarda$;") + "$guarda$".length);
const CASOS_GUARDA = `
create or replace function retail.fn_es_merma(p_tipo text, p_motivo text, p_cantidad integer) returns boolean language sql immutable as $f$
  select (p_tipo = 'ajuste' and p_cantidad < 0 and p_motivo in ('merma', 'conteo', 'conteo_fisico'))
      or (p_tipo = 'salida' and p_motivo in ('cuarentena_se_boto', 'cuarentena_donada'));
$f$;
create temp table guarda_libre as select pg_temp.intento(${dolar(GUARDA)}) as msg;
select 'G1 con marzo abierto, la guarda deja pegar', (select msg = 'SIN_ERROR' from guarda_libre);
insert into retail.periodos (id, mes, alcance, ubicacion_id, estado, cierre_id) values (pg_temp.k('PER'), ${fecha("03-01")}, 'ubicacion', :'t', 'cerrado', pg_temp.k('PC'));
insert into retail.periodo_cierres (id, periodo_id, mes, alcance, ubicacion_id, version, cerrado_por, huella, lineas, total_debe, total_haber)
select pg_temp.k('PC'), pg_temp.k('PER'), ${fecha("03-01")}, 'ubicacion', :'t', 1, (select id from public.personas where auth_user_id = '${FELIPE}'), repeat('0', 64), 0, 0, 0;
-- Febrero de T también cerrado, pero nada de febrero cambia (su merma ya era merma): no se pide reabrirlo.
insert into retail.periodos (id, mes, alcance, ubicacion_id, estado, cierre_id) values (pg_temp.k('PERF'), ${fecha("02-01")}, 'ubicacion', :'t', 'cerrado', pg_temp.k('PCF'));
insert into retail.periodo_cierres (id, periodo_id, mes, alcance, ubicacion_id, version, cerrado_por, huella, lineas, total_debe, total_haber)
select pg_temp.k('PCF'), pg_temp.k('PERF'), ${fecha("02-01")}, 'ubicacion', :'t', 1, (select id from public.personas where auth_user_id = '${FELIPE}'), repeat('0', 64), 0, 0, 0;
create temp table guarda_cerrada as select pg_temp.intento(${dolar(GUARDA)}) as msg;
select 'G2 con marzo de T CERRADO y movimientos que cambian de clase, la migración aborta y nombra el mes',
  (select msg like '%meses ya CERRADOS%' and msg like '%' || :'anio_escena' || '-03 Tienda Pérdidas T%' from guarda_cerrada);
select 'G2 y nombra SOLO los meses que cambian: febrero de T, cerrado y sin cambios, no se pide reabrir',
  (select msg not like '%' || :'anio_escena' || '-02%' from guarda_cerrada);
`;

// G3 · La otra mitad de la guarda: un mes cerrado donde NINGÚN movimiento cambia de clase, pero un traslado cerrado ahí tuvo
// faltante. Marzo de O: TO (O → T) envió 3 v1 y llegaron 1. Los movimientos de O en marzo (la salida y la entrada de los
// traslados) no cambian de clase; la línea de TO, sí (antes era causa del Balance, ahora merma del diario).
const CASOS_GUARDA_TRASLADO = `
create or replace function retail.fn_es_merma(p_tipo text, p_motivo text, p_cantidad integer) returns boolean language sql immutable as $f$
  select (p_tipo = 'ajuste' and p_cantidad < 0 and p_motivo in ('merma', 'conteo', 'conteo_fisico'))
      or (p_tipo = 'salida' and p_motivo in ('cuarentena_se_boto', 'cuarentena_donada'));
$f$;
insert into retail.periodos (id, mes, alcance, ubicacion_id, estado, cierre_id) values (pg_temp.k('PERO'), ${fecha("03-01")}, 'ubicacion', :'o', 'cerrado', pg_temp.k('PCO'));
insert into retail.periodo_cierres (id, periodo_id, mes, alcance, ubicacion_id, version, cerrado_por, huella, lineas, total_debe, total_haber)
select pg_temp.k('PCO'), pg_temp.k('PERO'), ${fecha("03-01")}, 'ubicacion', :'o', 1, (select id from public.personas where auth_user_id = '${FELIPE}'), repeat('0', 64), 0, 0, 0;
create temp table guarda_traslado as select pg_temp.intento(${dolar(GUARDA)}) as msg;
select 'G3 con marzo de O cerrado y SOLO un traslado con faltante (ningún movimiento cambia), la migración aborta y nombra ese mes',
  (select msg like 'Hay 0 movimientos y 1 líneas de traslado%' and msg like '%' || :'anio_escena' || '-03 Tienda Pérdidas O%' and msg not like '%Tienda Pérdidas T%' from guarda_traslado);
`;
function dolar(sql) {
  return `$GUARDA$${sql}$GUARDA$`;
}

// ============================================================================================================================
// M · Las mermas pasan de la 659 a la 6951 (`20261023012000_mermas_a_la_cuenta_6951.sql`).
//   La prueba lee el ARCHIVO de la migración, no una copia: lo que se pega es lo que se prueba. En el CI la migración ya está
//   aplicada, así que el «antes» se arma ejecutando su propio bloque «DESHACER (DOWN)» (que así queda probado y no se pudre)
//   y el «después» volviéndola a pegar. Todo vive en la transacción de la escena, con ROLLBACK.
//   20261224171000 (ADR-0774) cambió después las mismas funciones: se deshace antes, y se vuelve a pegar donde la prueba mira las de hoy.
//   Datos: las pérdidas de la escena de marzo (conteo, resta a mano, dañada botada, traslado con faltante y venta
//   anulada no vendible: las cinco reglas) más una diferencia de caja de S/ 5 (6599) y un redondeo de S/ 0.08 (6598), que
//   empiezan igual que la 659 y NO son mermas.
// ============================================================================================================================
const MIGRACION_6951 = readFileSync(new URL("../../supabase/migrations/20261023012000_mermas_a_la_cuenta_6951.sql", import.meta.url), "utf8");
const DESHACER_6951 = (() => {
  const l = MIGRACION_6951.split("\n");
  const i = l.findIndex((x) => x.startsWith("-- ----- DESHACER (DOWN) -----"));
  const f = l.findIndex((x) => x.startsWith("-- ----- FIN DE DESHACER -----"));
  return i >= 0 && f > i ? l.slice(i + 1, f).map((x) => x.replace(/^-- ?/, "")).join("\n") : "";
})();
/** Un bloque `do $etiqueta$ … $etiqueta$` de un texto, sin el «;» final (para pasarlo a `pg_temp.intento`). */
const bloqueDo = (texto, etiqueta) => {
  const a = texto.indexOf(`do $${etiqueta}$`);
  const b = texto.indexOf(`$${etiqueta}$;`);
  return a >= 0 && b > a ? texto.slice(a, b + etiqueta.length + 2) : "";
};
const entre = (sql, etiqueta) => `$${etiqueta}$${sql}$${etiqueta}$`;
const ASIENTOS_6951 = `pg_get_functiondef('retail.fn_asientos(date, date, uuid)'::regprocedure)`;
// El cuerpo del Estado de resultados vive en su «_de» desde 20261224171000 (ADR-0774); con esa deshecha, en la de siempre. El tipo se escribe con o sin
// `retail.` según el `search_path` de la sesión: se quita para comparar solo la función.
const ER_6951 = `(select replace(pg_get_functiondef(p.oid), ' retail.diario_armado', ' diario_armado') from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_estado_resultados_de', 'fn_estado_resultados') order by p.proname desc limit 1)`;
/** Una foto del diario y del Estado de resultados de marzo, y de cómo están escritas las dos funciones. */
const FOTO_6951 = (n) => `
create temp table dia_${n} as select * from retail.fn_asientos(${fecha("03-01")}, ${fecha("03-31")});
create temp table er_${n} as select to_jsonb(e) as j from retail.fn_estado_resultados(${fecha("03-01")}, ${fecha("03-31")}) e;
-- detalle_mermas va por monto, sin desempate: dos reglas con el mismo monto salen en cualquier orden. Se comparan cifras, no ese orden.
update er_${n} set j = jsonb_set(j, '{detalle_mermas}', (select coalesce(jsonb_agg(e order by e ->> 'regla'), '[]'::jsonb) from jsonb_array_elements(j -> 'detalle_mermas') e));
insert into huellas select '${n}', md5(${ASIENTOS_6951}), md5(${ER_6951});
`;
// Lo que la migración cambia en la sesión (`search_path`, `lock_timeout`): se devuelve para que lo que sigue corra como siempre.
const GUARDA_SESION_6951 = `select current_setting('search_path') as sp, current_setting('lock_timeout') as lt \\gset\n`;
const DEVUELVE_SESION_6951 = `select set_config('search_path', :'sp', true), set_config('lock_timeout', :'lt', true);\n`;
const OTRAS_659 = `
-- Una dañada botada con costo (merma_cuarentena: la de la escena no tiene costo y no asienta), para que estén las cinco reglas.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
values (:'v1', :'t', :'cua', 'salida', 1, 'cuarentena_se_boto', ${hora("03-27 12:00")});
-- Cuentas que empiezan igual que la 659 y no son mermas: una caja que faltó S/ 5 al cerrar (6599) y una venta con S/ 0.08 de redondeo (6598).
insert into retail.cajas (id, ubicacion_id, estado, monto_apertura, monto_apertura_esperado, abierta_en, cerrada_en, monto_cierre_sistema, monto_cierre_real, diferencia, monto_fondo)
values (pg_temp.k('CJ'), :'t', 'cerrada', 100, 100, ${hora("03-25 09:00")}, ${hora("03-25 20:00")}, 500, 495, -5, 100);
insert into retail.ventas (id, ubicacion_id, estado, created_at) values (pg_temp.k('RV'), :'t', 'completada', ${hora("03-26 12:00")});
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, costo_unitario) values (pg_temp.k('RVi'), pg_temp.k('RV'), :'v1', 1, 100, 40);
insert into retail.venta_pagos (venta_id, metodo, monto) values (pg_temp.k('RV'), 'efectivo', 99.92), (pg_temp.k('RV'), 'redondeo', 0.08);
`;
// Las líneas de una foto sin el código de las mermas: «MERMA» en vez de 659 o 6951. Lo demás, tal cual.
const SIN_CODIGO_MERMA = (n) =>
  `select fecha, ubicacion_id, asiento, regla, case when cuenta in ('659', '6951') then 'MERMA' else cuenta end as cuenta, debe, haber, origen_tabla, origen_id, glosa from dia_${n}`;

// En T, con lo que suma esta escena: conteo 40 + a mano 155 (80 + 75) + dañada botada 40 + traslado 25 + anulada no vendible 30 = 290.
const CASOS_6951 = `
select 'M1 hoy (migración aplicada) el diario no tiene ni una línea en la 659 y las pérdidas de inventario están en la 6951',
  (select count(*) = 0 from dia_hoy where cuenta = '659') and (select count(*) > 0 from dia_hoy where cuenta = '6951');
select 'M1 y son las CINCO reglas de pérdida: conteo, resta a mano, dañada botada, faltante de traslado y venta anulada no vendible',
  (select array_agg(distinct regla order by regla) = array['anulacion', 'merma_conteo', 'merma_cuarentena', 'merma_merma', 'merma_traslado'] from dia_hoy where cuenta = '6951');
select 'M2 al DESHACER (el bloque del encabezado), todo vuelve a la 659 y ninguna línea queda en la 6951',
  (select count(*) = 0 from dia_antes where cuenta = '6951')
  and (select count(*) = (select count(*) from dia_hoy where cuenta = '6951') and sum(debe) = (select sum(debe) from dia_hoy where cuenta = '6951') from dia_antes where cuenta = '659');
select 'M3 MISMO diario antes y después: las mismas líneas (fecha, sede, asiento, regla, monto, glosa); solo cambia el código de las mermas',
  (select count(*) = 0 from (${SIN_CODIGO_MERMA("antes")} except ${SIN_CODIGO_MERMA("hoy")}) x)
  and (select count(*) = 0 from (${SIN_CODIGO_MERMA("hoy")} except ${SIN_CODIGO_MERMA("antes")}) x)
  and (select count(*) from dia_antes) = (select count(*) from dia_hoy) and (select count(*) > 20 from dia_hoy);
select 'M3 y pegar la migración otra vez deja el diario LÍNEA POR LÍNEA como estaba hoy (sin una sola cuenta distinta)',
  (select count(*) = 0 from (select * from dia_hoy except select * from dia_despues) x)
  and (select count(*) = 0 from (select * from dia_despues except select * from dia_hoy) x)
  and (select count(*) from dia_despues) = (select count(*) from dia_hoy);
select 'M4 las diferencias de caja (6599: S/ 5) y el redondeo (6598: S/ 0.08) no se mueven: están donde estaban, con los mismos montos',
  (select sum(debe) = 5 from dia_hoy where cuenta = '6599') and (select sum(debe) = 5 from dia_antes where cuenta = '6599') and (select sum(debe) = 5 from dia_despues where cuenta = '6599')
  and (select sum(debe) = 0.08 from dia_hoy where cuenta = '6598') and (select sum(debe) = 0.08 from dia_antes where cuenta = '6598') and (select sum(debe) = 0.08 from dia_despues where cuenta = '6598')
  and (select count(*) = 0 from dia_hoy where cuenta in ('6598', '6599') and regla in ('merma_merma', 'merma_conteo', 'merma_cuarentena', 'merma_traslado', 'anulacion'));
select 'M5 el Estado de resultados da EXACTAMENTE los mismos números antes y después (todas las columnas, el detalle de gastos y el de mermas)',
  (select count(*) = 0 from (select j from er_antes except select j from er_hoy) x)
  and (select count(*) = 0 from (select j from er_hoy except select j from er_antes) x)
  and (select count(*) = (select count(*) from er_hoy) and count(*) >= 5 from er_antes)
  and (select count(*) = 0 from (select j from er_hoy except select j from er_despues) x);
select 'M5 y en T las mermas valen S/ 290 con sus cinco orígenes (conteo 40, a mano 155, dañada 40, traslado 25, anulada 30), y el margen las resta',
  (select (j ->> 'mermas')::numeric = 290
          and (j ->> 'margen_bruto')::numeric = (j ->> 'ventas_netas')::numeric - (j ->> 'costo_ventas')::numeric - (j ->> 'fletes')::numeric - 290
     from er_hoy where j ->> 'ubicacion_id' = :'t')
  and (select count(*) = 5 and bool_and(case x ->> 'regla' when 'merma_conteo' then (x ->> 'monto')::numeric = 40 when 'merma_merma' then (x ->> 'monto')::numeric = 155
                                                         when 'merma_cuarentena' then (x ->> 'monto')::numeric = 40 when 'merma_traslado' then (x ->> 'monto')::numeric = 25
                                                         when 'anulacion' then (x ->> 'monto')::numeric = 30 end)
         from er_hoy, jsonb_array_elements(j -> 'detalle_mermas') x where j ->> 'ubicacion_id' = :'t');
select 'M6 el detalle de mermas SIEMPRE suma el total de mermas, en cada fila (T, O, Taller, empresa y CAYLA)',
  (select count(*) > 0 and bool_and((select coalesce(sum((x ->> 'monto')::numeric), 0) from jsonb_array_elements(j -> 'detalle_mermas') x) = (j ->> 'mermas')::numeric) from er_hoy)
  and (select bool_and((select coalesce(sum((x ->> 'monto')::numeric), 0) from jsonb_array_elements(j -> 'detalle_mermas') x) = (j ->> 'mermas')::numeric) from er_antes);
select 'M7 la cuenta 6951 está en el plan como gasto de la sección «mermas», y la 659 sigue como estaba (no se renombra ni se desactiva)',
  (select tipo = 'gasto' and seccion_resultados = 'mermas' and activo from retail.cuentas where codigo = '6951')
  and (select tipo = 'gasto' and seccion_resultados = 'mermas' and activo and nombre = 'Desmedros y otros (mermas)' from retail.cuentas where codigo = '659');
select 'M8 el DESHACER dejó las dos funciones TAL COMO ESTABAN antes: distintas de las de hoy, y las de hoy vuelven idénticas al pegar otra vez',
  (select h.asientos <> o.asientos and h.er <> o.er from huellas h, huellas o where h.paso = 'antes' and o.paso = 'hoy');
select 'M8 y pegar de nuevo la migración deja las funciones IDÉNTICAS a las de hoy (ida y vuelta), también la segunda vez (idempotente)',
  (select count(distinct asientos) = 1 and count(distinct er) = 1 and count(*) = 3 from huellas where paso in ('hoy', 'despues', 'otra_vez'));
select 'M9 la migración trae su bloque DESHACER, su guarda y el aviso en mayúsculas para el contador',
  ${JSON.stringify(DESHACER_6951.includes("mermas_reemplazar") && bloqueDo(MIGRACION_6951, "guarda_6951") !== "" && bloqueDo(DESHACER_6951, "deshacer_6951") !== "" && MIGRACION_6951.startsWith("-- ====") && MIGRACION_6951.includes("NO PEGAR HASTA EL OK DEL CONTADOR"))}::boolean;
`;

const ESCENA_6951 = (cuerpo) => `${ESCENA}
${GUARDA_SESION_6951}
${OTRAS_659}
create temp table huellas (paso text, asientos text, er text);
${cuerpo}`;
const CORRIDA_6951 = `
${FOTO_6951("hoy")}
${DESHACER_DIARIO_UNA_VEZ}${DESHACER_6951}
${FOTO_6951("antes")}
${MIGRACION_6951}
${REHACER_DIARIO_UNA_VEZ}${FOTO_6951("despues")}
${PEGAR_DE_NUEVO_SIN_DIARIO(MIGRACION_6951)}
insert into huellas select 'otra_vez', md5(${ASIENTOS_6951}), md5(${ER_6951});
${DEVUELVE_SESION_6951}`;

// MG · el candado de mes cerrado. Un mes cerrado nunca cambia: con uno cerrado, la migración aborta sin tocar nada.
// `mes` va escrito en SQL: `fecha("03-01")`.
const cierreDe = (clave, mes, alcance, ubic) => `
insert into retail.periodos (id, mes, alcance, ubicacion_id, estado, cierre_id) values (pg_temp.k('PER${clave}'), ${mes}, '${alcance}', ${ubic}, 'cerrado', pg_temp.k('PC${clave}'));
insert into retail.periodo_cierres (id, periodo_id, mes, alcance, ubicacion_id, version, cerrado_por, huella, lineas, total_debe, total_haber)
select pg_temp.k('PC${clave}'), pg_temp.k('PER${clave}'), ${mes}, '${alcance}', ${ubic}, 1, (select id from public.personas where auth_user_id = '${FELIPE}'), repeat('0', 64), 0, 0, 0;
`;
const CASOS_6951_GUARDA_A = `
-- [A] Así llega al CI: la migración YA aplicada. Después se cierra marzo de T (con la 6951 en su foto).
${DESHACER_DIARIO_UNA_VEZ}${cierreDe("6A", fecha("03-01"), "ubicacion", ":'t'")}
create temp table g_repegar as select pg_temp.intento(${entre(MIGRACION_6951, "MIGRA")}) as msg;
create temp table g_deshacer as select pg_temp.intento(${entre(DESHACER_6951, "ABAJO")}) as msg;
${DEVUELVE_SESION_6951}
select 'MG1 con la migración ya aplicada y un mes cerrado, pegarla otra vez NO aborta ni cambia nada (el mes cerrado no se vuelve a preguntar)',
  (select msg = 'SIN_ERROR' from g_repegar)
  and position($q$'6951'$q$ in ${ASIENTOS_6951}) > 0 and position($q$'659'$q$ in ${ASIENTOS_6951}) = 0;
select 'MG2 y DESHACERLA con un mes cerrado se niega (su foto guarda la 6951) y dice por qué',
  (select msg like 'Hay meses ya CERRADOS%' and msg like '%6951%' from g_deshacer)
  and position($q$'6951'$q$ in ${ASIENTOS_6951}) > 0;
`;
const CASOS_6951_GUARDA_B = `
-- [B] Como está HOY en producción: sin la migración (se deshace y se borra la cuenta). Un mes de T y de la empresa, cerrados.
${DESHACER_DIARIO_UNA_VEZ}${DESHACER_6951}
delete from retail.cuentas where codigo = '6951';
${cierreDe("6B", fecha("03-01"), "ubicacion", ":'t'")}
${cierreDe("6C", fecha("02-01"), "empresa", "null")}
create temp table g_aborta as select pg_temp.intento(${entre(MIGRACION_6951, "MIGRA")}) as msg;
${DEVUELVE_SESION_6951}
select 'MG3 con meses CERRADOS la migración ABORTA y nombra cada uno (la sede y la empresa)',
  (select msg like 'Hay meses ya CERRADOS (%' and msg like '%' || :'anio_escena' || '-03 Tienda Pérdidas T%' and msg like '%' || :'anio_escena' || '-02 de la empresa%' from g_aborta);
select 'MG4 y no deja NADA hecho: la 6951 no entró al plan y fn_asientos y el Estado de resultados siguen en la 659',
  not exists (select 1 from retail.cuentas where codigo = '6951')
  and position($q$'659'$q$ in ${ASIENTOS_6951}) > 0 and position($q$'6951'$q$ in ${ASIENTOS_6951}) = 0
  and position($q$a.cuenta = '659'$q$ in ${ER_6951}) > 0;
`;
const CASOS_6951_GUARDA_C = `
-- [C] Sin la migración y con un mes que se REABRIÓ (ya no está cerrado): no hay nada congelado que proteger; pega.
${DESHACER_DIARIO_UNA_VEZ}${DESHACER_6951}
delete from retail.cuentas where codigo = '6951';
insert into retail.periodos (id, mes, alcance, ubicacion_id, estado, cierre_id) values (pg_temp.k('PER6D'), ${fecha("03-01")}, 'ubicacion', :'t', 'reabierto', null);
create temp table g_reabierto as select pg_temp.intento(${entre(MIGRACION_6951, "MIGRA")}) as msg;
${DEVUELVE_SESION_6951}
select 'MG5 con un mes REABIERTO (no cerrado) la migración pega sin problema y deja la 6951 en el plan',
  (select msg = 'SIN_ERROR' from g_reabierto)
  and exists (select 1 from retail.cuentas where codigo = '6951' and tipo = 'gasto' and seccion_resultados = 'mermas')
  and position($q$'6951'$q$ in ${ASIENTOS_6951}) > 0 and position($q$'659'$q$ in ${ASIENTOS_6951}) = 0;
select 'MG6 si el texto de fn_asientos cambió y ya no trae lo esperado, el reemplazo se detiene SIN tocar nada (el ancla no existe)',
  (select pg_temp.intento($x$ select pg_temp.mermas_reemplazar('retail.fn_asientos(date, date, uuid)', $v$'659', texto_que_no_existe$v$, $n$'6951', x$n$, 1) $x$) like '%cambió desde que se escribió esta migración%')
  and position($q$'6951'$q$ in ${ASIENTOS_6951}) > 0;
`;
// [D] La lectura de un mes cerrado ANTES con la 659 en su foto (hoy no existe ninguno, pero el día que alguien reabra y pegue
// al revés, o la foto de un cierre viejo se mire): el Estado de resultados la cuenta como merma y el detalle suma el total,
// porque manda la SECCIÓN «mermas» y no un código escrito a mano.
const CASOS_6951_LECTURA = `
${cierreDe("6E", fecha("02-01"), "ubicacion", ":'t'")}
insert into retail.diario_cerrado (cierre_id, n, fecha, ubicacion_id, asiento, regla, cuenta, debe, haber, origen_tabla, origen_id, glosa) values
  (pg_temp.k('PC6E'), 1, ${fecha("02-10")}, :'t', 'merma:viejo', 'merma_merma', '659', 12, 0, 'movimientos', gen_random_uuid(), 'Merma al costo de ese día'),
  (pg_temp.k('PC6E'), 2, ${fecha("02-10")}, :'t', 'merma:viejo', 'merma_merma', '201', 0, 12, 'movimientos', gen_random_uuid(), 'Sale la mercadería');
create temp table er_feb as select * from retail.fn_estado_resultados(${fecha("02-01")}, ${fecha("03-01")} - 1, :'t');
select 'MG7 un mes cerrado con la 659 congelada se sigue leyendo: sus mermas cuentan (S/ 12) y el detalle por regla las suma',
  (select mermas = 12 and (select coalesce(sum((x ->> 'monto')::numeric), 0) from jsonb_array_elements(detalle_mermas) x) = 12 from er_feb)
  and (select (detalle_mermas -> 0 ->> 'regla') = 'merma_merma' from er_feb);
`;

// MC · el candado de un mes EN CURSO. `cerrar_periodo` escribe en `diario_cerrado` (el diario congelado) ANTES que en `periodos`
// y en `periodo_cierres`; si la guarda solo candara `periodos`, una guarda que corre en medio de un cierre pasaba de largo, sin
// esperar, y el mes se cerraba con la 659 en su foto mientras el diario de hoy ya decía 6951. Aquí son DOS sesiones de verdad:
//   · la 1 hace lo primero que hace un cierre (escribe una línea en `diario_cerrado`) y la sostiene mientras alguien espere por
//     ella (a lo más 8 s: si nadie espera, la prueba MC falla por su cuenta); después un segundo más y la deshace;
//   · la 2 espera a que la 1 haya escrito, mide, y corre la guarda (MC1) o el «deshacer» (MC2). Con el candado sobre las tres
//     tablas, la 2 queda en cola hasta que la 1 termina (≥ 1 s); con el de antes (solo `periodos`) terminaba en milisegundos.
const CIERRE_A_MEDIAS = `
begin;
${anioEscena(5)}
insert into retail.diario_cerrado (cierre_id, n, fecha, asiento, regla, cuenta, debe, haber)
values (gen_random_uuid(), 1, ${fecha("03-05")}, 'cierre:a_medias', 'venta', (select codigo from retail.cuentas order by codigo limit 1), 1, 0);
do $sostiene$
declare
  i integer := 0;
begin
  while i < 160 and not exists (
    select 1 from pg_locks l join pg_class c on c.oid = l.relation
     where not l.granted and l.pid <> pg_backend_pid() and c.relnamespace = 'retail'::regnamespace
       and c.relname in ('diario_cerrado', 'periodos', 'periodo_cierres')
  ) loop
    perform pg_sleep(0.05);
    i := i + 1;
  end loop;
  perform pg_sleep(1);
end
$sostiene$;
rollback;
`;
const MC_ESPERA = `
do $espera$
declare
  i integer := 0;
begin
  while not exists (
    select 1 from pg_locks l join pg_class c on c.oid = l.relation
     where l.granted and l.mode = 'RowExclusiveLock' and l.pid <> pg_backend_pid()
       and c.relnamespace = 'retail'::regnamespace and c.relname = 'diario_cerrado'
  ) loop
    i := i + 1;
    if i > 200 then
      raise exception 'MC: la sesión del cierre a medias no llegó a escribir en diario_cerrado';
    end if;
    perform pg_sleep(0.05);
  end loop;
end
$espera$;
create temp table mc_ini as select clock_timestamp() as t;
`;
// El «deshacer» tal cual, menos su candado: deja la base como está HOY en producción sin tomar ningún candado, para que la
// prueba de la guarda mida SOLO el candado de la guarda.
const DESHACER_SIN_CANDADO = DESHACER_6951.replace(/^[ \t]*lock table .*$/gm, "-- (sin candado)");
const CANDADO_TRES_TABLAS = /lock table retail\.diario_cerrado, retail\.periodos, retail\.periodo_cierres in share row exclusive mode;/;
const CASOS_MC1 = `
select 'MC1 con un cierre a medias (ya escribió su diario congelado, aún no toca periodos) la guarda ESPERA a que termine y recién entonces pega',
  (select clock_timestamp() - t from mc_ini) >= interval '800 milliseconds'
  and position($q$'6951'$q$ in ${ASIENTOS_6951}) > 0 and position($q$'659'$q$ in ${ASIENTOS_6951}) = 0;
`;
const CASOS_MC2 = `
select 'MC2 con un cierre a medias el DESHACER también ESPERA a que termine, y recién entonces vuelve a la 659',
  (select clock_timestamp() - t from mc_ini) >= interval '800 milliseconds'
  and position($q$'659'$q$ in ${ASIENTOS_6951}) > 0;
`;
/** Corre una sesión 2 (la que mide) a la vez que la sesión 1 del cierre a medias. Devuelve la de la 2 y si la 1 terminó bien. */
async function conCierreAMedias(sesion2) {
  const [cierre, medida] = await Promise.all([correrAparte(CIERRE_A_MEDIAS), correrAparte(sesion2)]);
  return { cierre, medida };
}

// ---------------------------------------------------------------------------------------------------------------------------
verificar("Clasificación", correr(CLASIFICACION), casosDe(CLASIFICACION));
verificar("Totalidad", correr(TOTALIDAD), casosDe(TOTALIDAD));
esperar("TW se encontraron los motivos de Ajustar en la web (MOTIVOS_AJUSTE de apps/web/lib/ajuste-reglas.ts)", MOTIVOS_WEB.length >= 4, { MOTIVOS_WEB });
esperar(
  "TW cada motivo que Ajustar puede mandar tiene su clase decidida (una razón de tienda nueva la pide: súmala a CLASE_WEB y a fn_perdida_razon)",
  MOTIVOS_WEB_SIN_CLASE.length === 0,
  { sin_clase: MOTIVOS_WEB_SIN_CLASE }
);
verificar("Totalidad de la web", correr(TOTALIDAD_WEB), casosDe(TOTALIDAD_WEB));
const CASOS_PUERTA = casosPuerta();
verificar("Puerta suelta", correr(CASOS_PUERTA), casosDe(CASOS_PUERTA));
verificar("Pestaña Pérdidas", correr(`${ESCENA}${CASOS_RESUMEN}`), casosDe(CASOS_RESUMEN));
verificar("Finanzas", correr(`${ESCENA}${CASOS_FINANZAS}`), casosDe(CASOS_FINANZAS));
verificar("Finanzas desde una fecha (ADR-0332)", correr(`${ESCENA}${CASOS_CORTE}`), casosDe(CASOS_CORTE));
verificar("Permisos", correr(`${ESCENA}${CASOS_PERMISOS}`), casosDe(CASOS_PERMISOS));
verificar("Resumen de Inventario", correr(RESUMEN_INVENTARIO), casosDe(RESUMEN_INVENTARIO));
verificar("Guarda", correr(`${ESCENA}${CASOS_GUARDA}`), casosDe(CASOS_GUARDA));
verificar("Guarda (solo un traslado)", correr(`${ESCENA}${CASOS_GUARDA_TRASLADO}`), casosDe(CASOS_GUARDA_TRASLADO));

// M · las mermas pasan a la 6951: la corrida «hoy → deshacer → pegar → pegar» y el candado de mes cerrado.
esperar("M0 el archivo de la migración se encontró y trae su bloque DESHACER y su guarda (la prueba los ejecuta)", DESHACER_6951.length > 200 && bloqueDo(MIGRACION_6951, "guarda_6951").length > 100, { deshacer: DESHACER_6951.length });
verificar("Mermas a la 6951", correr(ESCENA_6951(`${CORRIDA_6951}${CASOS_6951}`)), casosDe(CASOS_6951));
verificar("Mermas a la 6951 · candado A (ya aplicada)", correr(ESCENA_6951(CASOS_6951_GUARDA_A)), casosDe(CASOS_6951_GUARDA_A));
verificar("Mermas a la 6951 · candado B (mes cerrado)", correr(ESCENA_6951(CASOS_6951_GUARDA_B)), casosDe(CASOS_6951_GUARDA_B));
verificar("Mermas a la 6951 · candado C (mes reabierto)", correr(ESCENA_6951(CASOS_6951_GUARDA_C)), casosDe(CASOS_6951_GUARDA_C));
verificar("Mermas a la 6951 · un mes cerrado con la 659 se sigue leyendo", correr(ESCENA_6951(CASOS_6951_LECTURA)), casosDe(CASOS_6951_LECTURA));

// M10/M11 · lo que el encabezado promete y que el texto debe seguir trayendo.
esperar(
  "M10 el encabezado trae las huellas md5 de las definiciones vivas de producción (fn_asientos y fn_estado_resultados) y la consulta para compararlas antes de pegar",
  MIGRACION_6951.includes("CÓMO VERIFICAR ANTES DE PEGAR") &&
    MIGRACION_6951.includes("49f364de2b5c43a02a0f386cbac28d50") &&
    MIGRACION_6951.includes("aac084b0a829d2e8f4dcf7bf365f091c") &&
    MIGRACION_6951.includes("md5(pg_get_functiondef('retail.fn_asientos(date, date, uuid)'::regprocedure))") &&
    MIGRACION_6951.includes("md5(pg_get_functiondef('retail.fn_estado_resultados(date, date, uuid)'::regprocedure))")
);
esperar(
  "M11 la guarda y el DESHACER candan las TRES tablas donde escribe un cierre (diario_cerrado, periodos y periodo_cierres), no solo periodos",
  CANDADO_TRES_TABLAS.test(bloqueDo(MIGRACION_6951, "guarda_6951")) && CANDADO_TRES_TABLAS.test(bloqueDo(DESHACER_6951, "deshacer_6951")),
  { guarda: bloqueDo(MIGRACION_6951, "guarda_6951").match(/lock table.*/)?.[0], deshacer: bloqueDo(DESHACER_6951, "deshacer_6951").match(/lock table.*/)?.[0] }
);

// MC · con un cierre a medias en otra sesión, la guarda y el «deshacer» esperan (dos sesiones reales; ver arriba).
esperar("MC0 el «deshacer» sin candado se armó quitando exactamente la línea del candado (la prueba de la guarda mide solo el de la guarda)", DESHACER_SIN_CANDADO !== DESHACER_6951 && !CANDADO_TRES_TABLAS.test(DESHACER_SIN_CANDADO) && DESHACER_SIN_CANDADO.includes("mermas_reemplazar"));
{
  const guarda = await conCierreAMedias(`begin;\n${DESHACER_DIARIO_UNA_VEZ}${DESHACER_SIN_CANDADO}\n${MC_ESPERA}\n${MIGRACION_6951}\n${CASOS_MC1}\nrollback;\n`);
  esperar("MC0 la sesión del cierre a medias (de la guarda) corrió sin error", guarda.cierre.ok, guarda.cierre);
  verificar("Mermas a la 6951 · candado de un mes en curso (la guarda espera)", guarda.medida, casosDe(CASOS_MC1));
  const deshacer = await conCierreAMedias(`begin;\n${DESHACER_DIARIO_UNA_VEZ}${MC_ESPERA}\n${DESHACER_6951}\n${CASOS_MC2}\nrollback;\n`);
  esperar("MC0 la sesión del cierre a medias (del deshacer) corrió sin error", deshacer.cierre.ok, deshacer.cierre);
  verificar("Mermas a la 6951 · candado de un mes en curso (el deshacer espera)", deshacer.medida, casosDe(CASOS_MC2));
}

console.log(fallos ? `\n${fallos} de ${casos} verificaciones fallaron` : `\nLas ${casos} verificaciones pasaron`);
process.exit(fallos ? 1 : 0);
