// Las pruebas que vuelven a pegar una migración VIEJA de `registrar_venta` (el redondeo, 20261003130000) o que comparan su huella
// exacta con la que esa migración prometió, corren sobre una base donde después se aplicaron parches a la función: el precio por
// sede (20261010100200, ADR-0370), que cambió una línea, y el origen de la línea sugerida (20261010220100, «Combina bien con»), que
// sumó una columna al insert de `venta_items`; entre los dos, las piezas de liquidación (20261010195000, ADR-0379) le hicieron dos
// reemplazos anclados; después, el candado del precio 0 (20261012190000, ADR-0384), otro reemplazo anclado; y al final, el token
// que sigue al contenido (20261013201000), una llamada insertada antes de buscar el token; y por último, el descuento sin céntimos
// (20261014173000, ADR-0403), dos reemplazos anclados en los topes del 35 y del 15 %; y el cumpleaños sin céntimos (20261015182000,
// ADR-0403 act. 2026-10-15), dos reemplazos anclados en la cuenta del club; y la máquina de cobro (20261016182000, ADR-0429), un
// reemplazo anclado en el insert de `venta_pagos` (le suma `cuenta_dinero_id`); y el programa de puntos del Club (20261019202000,
// 204000, 221000 y 224000, ADR-0459), diez reemplazos anclados: los puntos al final, el cupón, el rechazo del 10 % y del vale, y el
// cupón reservado; y las campañas por sede (20261023162000, ADR-0486), dos reemplazos anclados en las llamadas a la regla de las campañas.
// El candado de huella de la migración vieja los rechaza, y está bien que lo haga.
//
// Para probar la migración vieja sobre SU punto de partida, este texto devuelve la función a como estaba antes de esos parches
// (se deshacen del más nuevo al más viejo). SOLO va dentro de una transacción que se deshace, o seguido de `REHACER_POSTERIORES`
// (los archivos de esas migraciones, re-ejecutables, en orden), para que la base termine igual que empezó.
//
// Un parche nuevo a `registrar_venta` posterior al redondeo se suma AQUÍ (su inverso en DESHACER y su archivo en REHACER): si no,
// `pruebas:redondeo-efectivo` y `pruebas:club-registro-cartel` fallan con «cambió desde que se escribió esta migración».
import { readFileSync } from "node:fs";

const FIRMA = `(select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                    where n.nspname = 'retail' and p.proname = 'registrar_venta')`;

/** Inverso de 20261016182000 (la hoja de cobro anota la máquina, ADR-0429): el insert de `venta_pagos` vuelve a no llevar
 *  `cuenta_dinero_id`. El reemplazo (`$v$ viejo $v$, $n$ nuevo $n$`) se lee del archivo para no copiarlo. Si la base no lo tiene,
 *  `replace` no cambia nada. */
const MAQUINA = readFileSync("supabase/migrations/20261016182000_registrar_venta_anota_la_maquina.sql", "utf8");
const REEMPLAZO_MAQUINA = [...MAQUINA.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$n\$([\s\S]*?)\$n\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZO_MAQUINA.length !== 1) throw new Error("registrar-venta-antes-de-precio-sede: no encontré el reemplazo de la máquina de cobro");
export const DESHACER_MAQUINA = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${REEMPLAZO_MAQUINA[0][1]}$q$, $q$${REEMPLAZO_MAQUINA[0][0]}$q$);
end $deshacer$;
`;
/** Rehacerlo es volver a pegar la migración entera: es re-ejecutable (`pg_temp.reemplazar` no hace nada si el texto nuevo ya está). */
export const REHACER_MAQUINA = MAQUINA;

/** Inverso de 20261015182000 (el cumpleaños sin céntimos, ADR-0403 act. 2026-10-15): la parte del club vuelve a
 *  `round(… × pct / 100, 2)` y el chequeo pierde la transición. Los dos reemplazos se leen del archivo y se deshacen del último al
 *  primero. Si la base no los tiene, `replace` no cambia nada. */
const CUMPLE_SIN_CENTIMOS = readFileSync("supabase/migrations/20261015182000_cumpleanos_precio_sin_centimos.sql", "utf8");
const REEMPLAZOS_CUMPLE = [...CUMPLE_SIN_CENTIMOS.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_CUMPLE.length !== 2) throw new Error("registrar-venta-antes-de-precio-sede: no encontré los dos reemplazos del cumpleaños sin céntimos");
export const DESHACER_CUMPLE_SIN_CENTIMOS = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${[...REEMPLAZOS_CUMPLE]
  .reverse()
  .map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
  .join("\n")}
end $deshacer$;
`;
/** Rehacerlo es volver a pegar la migración entera: es re-ejecutable. */
export const REHACER_CUMPLE_SIN_CENTIMOS = CUMPLE_SIN_CENTIMOS;

/** Inverso de 20261014173000 (el descuento sin céntimos, ADR-0403): los topes del 35 y del 15 % vuelven a medirse contra
 *  `round(precio × T, 2) + 0.01`. Los dos reemplazos de `registrar_venta` se leen del archivo (los dos primeros; el tercero es de
 *  `crear_proforma`) para no copiarlos. Si la base no los tiene, `replace` no cambia nada. */
const DESCUENTO_SIN_CENTIMOS = readFileSync("supabase/migrations/20261014173000_descuento_precio_sin_centimos.sql", "utf8");
const REEMPLAZOS_DESCUENTO = [...DESCUENTO_SIN_CENTIMOS.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_DESCUENTO.length !== 3) throw new Error("registrar-venta-antes-de-precio-sede: no encontré los tres reemplazos del descuento sin céntimos");
export const DESHACER_DESCUENTO_SIN_CENTIMOS = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${REEMPLAZOS_DESCUENTO.slice(0, 2)
  .map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
  .join("\n")}
end $deshacer$;
`;
/** Rehacerlo es volver a pegar la migración entera: es re-ejecutable y, en `crear_proforma`, no cambia nada. */
export const REHACER_DESCUENTO_SIN_CENTIMOS = DESCUENTO_SIN_CENTIMOS;

/** Inverso de 20261013201000 (el token sigue al contenido): quita la llamada a `fn_intento_con_huella` de `registrar_venta`. El
 *  bloque se lee del archivo para no copiarlo. Si la base no lo tiene, `replace` no cambia nada. */
const TOKEN = readFileSync("supabase/migrations/20261013201000_token_sigue_al_contenido_parte2.sql", "utf8");
/** El bloque que la parte 2 inserta en `funcion` (el tercer texto entre `$v$` de su llamada). */
function bloqueDelToken(funcion) {
  const m = TOKEN.match(new RegExp(`'retail\\.${funcion}\\([^']*\\)',\\s*\\$v\\$[^$]*\\$v\\$, \\d+,\\s*\\$v\\$([\\s\\S]*?)\\$v\\$,`));
  if (!m) throw new Error(`registrar-venta-antes-de-precio-sede: no encontré el bloque del token de ${funcion}`);
  return m[1];
}
export const DESHACER_TOKEN = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${bloqueDelToken("registrar_venta")}$q$, '');
end $deshacer$;
`;
/** Lo mismo para `entregar_separacion`, que también trae un candado de huella exacta (20261003135000). */
export const DESHACER_TOKEN_ENTREGA = `do $deshacer$
begin
  execute replace(pg_get_functiondef('retail.entregar_separacion(uuid, jsonb, uuid)'::regprocedure), $q$${bloqueDelToken("entregar_separacion")}$q$, '');
end $deshacer$;
`;
/** La firma de `registrar_cambio` que ancla la parte 2. ADR-0671 (20261116213000) le sumó `p_cliente` y la borró: con ADR-0671 en la
 *  base, la parte 2 ya no se puede volver a pegar tal cual («function … does not exist»). */
const FIRMA_CAMBIO_DEL_TOKEN = "'retail.registrar_cambio(uuid, uuid, uuid, integer, text, uuid, text, text)'";
if (!TOKEN.includes(FIRMA_CAMBIO_DEL_TOKEN)) throw new Error("registrar-venta-antes-de-precio-sede: la parte 2 del token ya no ancla registrar_cambio con la firma de antes");
/** Rehacerlo es volver a pegar la parte 2 entera: es re-ejecutable y, en las otras nueve funciones, no cambia nada. `registrar_cambio`
 *  se ancla a la firma que haya en la base: la de ADR-0671 si existe (ya trae su llamada, así que tampoco cambia nada), si no la de antes. */
export const REHACER_TOKEN = TOKEN.replace(
  FIRMA_CAMBIO_DEL_TOKEN,
  `coalesce(to_regprocedure('retail.registrar_cambio(uuid,uuid,uuid,integer,text,uuid,text,text,jsonb)')::text, ${FIRMA_CAMBIO_DEL_TOKEN})`,
);

/** Inverso de 20261012190000 (ADR-0384): quita el candado `venta_sin_precio`. El reemplazo se lee del archivo (el de `registrar_venta`,
 *  el único de los cuatro que trae `venta_sin_precio`) para no copiarlo. Si la base no lo tiene, `replace` no cambia nada. */
const PRECIO_CERO = readFileSync("supabase/migrations/20261012190000_precio_cero_solo_empaque.sql", "utf8");
const REEMPLAZO_PRECIO_CERO = [...PRECIO_CERO.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$,\s*1\);/g)]
  .map((m) => [m[1], m[2]])
  .filter(([, nuevo]) => nuevo.includes("venta_sin_precio"));
if (REEMPLAZO_PRECIO_CERO.length !== 1) throw new Error("registrar-venta-antes-de-precio-sede: no encontré el reemplazo de registrar_venta del precio 0");
export const DESHACER_PRECIO_CERO = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${REEMPLAZO_PRECIO_CERO[0][1]}$q$, $q$${REEMPLAZO_PRECIO_CERO[0][0]}$q$);
end $deshacer$;
`;
/** Rehacerlo es volver a pegar la migración entera: es re-ejecutable y, en las otras tres funciones, no cambia nada. */
export const REHACER_PRECIO_CERO = PRECIO_CERO;

/** Inverso de 20261010220100 (parte 2 del origen de la línea sugerida): quita `origen_sugerencia` del insert de venta_items. */
export const DESHACER_ORIGEN_SUGERENCIA = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
  execute replace(replace(pg_get_functiondef(v_firma::regprocedure),
    $q$      descuento_club_unitario, origen_sugerencia
    )
      values ($q$,
    $q$      descuento_club_unitario
    )
      values ($q$),
    $q$        coalesce((v_item ->> 'descuento_club_unitario')::numeric, 0),
        nullif(btrim(coalesce(v_item ->> 'origen_sugerencia', '')), '')
      )
      returning id into v_item_id;$q$,
    $q$        coalesce((v_item ->> 'descuento_club_unitario')::numeric, 0)
      )
      returning id into v_item_id;$q$);
end $deshacer$;
`;

/** Los dos reemplazos de liquidación (9a y 9b de 20261010195000), leídos del archivo para no copiarlos: [viejo, nuevo] en el orden en
 *  que se aplican. Se deshacen del último al primero; si la base no los tiene, `replace` no cambia nada. */
const LIQUIDACION = readFileSync("supabase/migrations/20261010195000_piezas_de_liquidacion.sql", "utf8");
const REEMPLAZOS_LIQUIDACION = [...LIQUIDACION.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_LIQUIDACION.length !== 2) throw new Error("registrar-venta-antes-de-precio-sede: no encontré los dos reemplazos de liquidación");
export const DESHACER_LIQUIDACION = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${[...REEMPLAZOS_LIQUIDACION]
  .reverse()
  .map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
  .join("\n")}
end $deshacer$;
`;
/** Rehace SOLO los dos reemplazos (no la migración entera: volvería a crear la `crear_pieza_liquidacion` de tres parámetros junto a la
 *  de cinco). Es re-ejecutable: `pg_temp.reemplazar` no hace nada si el texto nuevo ya está. */
export const REHACER_LIQUIDACION = LIQUIDACION.slice(
  LIQUIDACION.indexOf("create or replace function pg_temp.reemplazar"),
  LIQUIDACION.indexOf("-- ---------- 10."),
);

/** Inverso de 20261010100200 (precio por sede): la venta vuelve a comparar contra `variantes.precio`. */
export const DESHACER_PRECIO_SEDE = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
  execute replace(pg_get_functiondef(v_firma::regprocedure),
    'retail.fn_precio_en_sede(v.id, p_ubicacion_id), p.referencia, coalesce(v.codigo, v.sku, ''sin código'')',
    'v.precio, p.referencia, coalesce(v.codigo, v.sku, ''sin código'')');
end $deshacer$;
`;

export const REHACER_PRECIO_SEDE = readFileSync("supabase/migrations/20261010100200_venta_cobra_precio_de_sede.sql", "utf8");
export const REHACER_ORIGEN_SUGERENCIA = readFileSync("supabase/migrations/20261010220100_venta_items_origen_sugerencia_parte2.sql", "utf8");

/** Los reemplazos anclados del programa de puntos del Club (ADR-0459) sobre `registrar_venta`, en el orden en que se aplican:
 *  20261019202000 (los puntos al final), 20261019204000 (el cupón: 4a–4g), 20261019221000 (rechaza el 10 % de cumpleaños y el
 *  vale con `beneficio_retirado`) y 20261019224000 (5d: un cupón reservado para un pedido web no se cobra en caja). Cada par
 *  [viejo, nuevo] se lee del archivo: solo las llamadas `pg_temp.reemplazar('retail.registrar_venta(…)', $v$…$v$, $v$…$v$, 1)`,
 *  nunca las de las otras funciones que esos archivos tocan. */
const CLUB_PUNTOS = [
  ["20261019202000_club_puntos_ganar.sql", 1],
  ["20261019204000_club_puntos_cobrar_con_cupon.sql", 7],
  ["20261019221000_club_puntos_retira_cumple_vale_y_ligado.sql", 1],
  ["20261019224000_club_puntos_pedido_web.sql", 1],
].flatMap(([archivo, cuantos]) => {
  const texto = readFileSync(`supabase/migrations/${archivo}`, "utf8");
  const pares = [...texto.matchAll(/pg_temp\.reemplazar\(\s*'retail\.registrar_venta\([^']*\)',\s*\$v\$([\s\S]*?)\$v\$,\s*\$v\$([\s\S]*?)\$v\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
  if (pares.length !== cuantos) throw new Error(`registrar-venta-antes-de-precio-sede: en ${archivo} esperaba ${cuantos} reemplazos de registrar_venta y hay ${pares.length}`);
  return pares;
});
/** Inverso del programa de puntos: del último reemplazo al primero, el texto nuevo vuelve a ser el viejo. Si la base no los tiene
 *  (la de main), `replace` no cambia nada. */
export const DESHACER_CLUB_PUNTOS = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${[...CLUB_PUNTOS]
  .reverse()
  .map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`)
  .join("\n")}
end $deshacer$;
`;
/** Y rehecho en su orden, SOLO sobre `registrar_venta` (volver a pegar los cuatro archivos enteros recrearía tablas, disparadores y
 *  una docena de funciones que aquí no se miden). Re-ejecutable: primero deshace lo que ya esté y después aplica los diez, cada uno
 *  sobre un texto viejo que tiene que aparecer exactamente una vez. No sirve el «si el texto nuevo ya está, no hago nada» de
 *  `pg_temp.reemplazar`: 224000 (5d) edita por dentro el texto nuevo de 204000 (4c), y con esa guarda una segunda pasada metería otra
 *  vez el bloque del cupón. Una base sin el programa de puntos (sin `club_cupones`, la de main antes de fusionar) no tiene nada que
 *  rehacer: ahí no hace nada, igual que el inverso. */
export const REHACER_CLUB_PUNTOS = `${DESHACER_CLUB_PUNTOS}
do $rehacer$
declare
  v_firma text := ${FIRMA};
  v_def text;
begin
  if to_regclass('retail.club_cupones') is null then
    return;
  end if;
${CLUB_PUNTOS.map(
  ([viejo, nuevo]) => `  v_def := pg_get_functiondef(v_firma::regprocedure);
  if (length(v_def) - length(replace(v_def, $q$${viejo}$q$, ''))) / length($q$${viejo}$q$) <> 1 then
    raise exception 'registrar_venta cambió: no puedo rehacer un reemplazo del programa de puntos';
  end if;
  execute replace(v_def, $q$${viejo}$q$, $q$${nuevo}$q$);`,
).join("\n")}
end $rehacer$;
`;

/** Los dos reemplazos anclados de las campañas por sede (20261023162000, ADR-0486) sobre `registrar_venta`: la regla de las campañas pasa a
 *  preguntar por la sede de la venta. Escritos aquí y no leídos del archivo porque la migración busca la función por su nombre
 *  (`(select p.oid::regprocedure::text …)`), no por una firma escrita, y no los reconoce el patrón de los demás. [viejo, nuevo]. */
const CAMPANAS_SEDE = [
  [
    "fn_campanas_por_variante(v_hoy, 0, array[(v_item ->> 'variante_id')::uuid])",
    "fn_campanas_en_sede(v_hoy, 0, array[(v_item ->> 'variante_id')::uuid], p_ubicacion_id)",
  ],
  [
    "fn_campanas_por_variante(v_hoy, c_tolerancia_campana, array[(v_item ->> 'variante_id')::uuid])",
    "fn_campanas_en_sede(v_hoy, c_tolerancia_campana, array[(v_item ->> 'variante_id')::uuid], p_ubicacion_id)",
  ],
];
/** Inverso de 20261023162000: la venta vuelve a preguntar por las campañas sin sede. Si la base no lo tiene, `replace` no cambia nada. */
export const DESHACER_CAMPANAS_SEDE = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${[...CAMPANAS_SEDE].reverse().map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`).join("\n")}
end $deshacer$;
`;
/** Rehecho SOLO sobre `registrar_venta` (volver a pegar la migración entera recrearía la tabla y una docena de funciones que aquí no se
 *  miden). Cada texto viejo tiene que aparecer exactamente una vez; si ya está el nuevo, no hace nada. */
export const REHACER_CAMPANAS_SEDE = `do $rehacer$
declare
  v_firma text := ${FIRMA};
  v_def text;
begin
${CAMPANAS_SEDE.map(
  ([viejo, nuevo]) => `  v_def := pg_get_functiondef(v_firma::regprocedure);
  if position($q$${nuevo}$q$ in v_def) = 0 then
    if (length(v_def) - length(replace(v_def, $q$${viejo}$q$, ''))) / length($q$${viejo}$q$) <> 1 then
      raise exception 'registrar_venta cambió: no puedo rehacer un reemplazo de las campañas por sede';
    end if;
    execute replace(v_def, $q$${viejo}$q$, $q$${nuevo}$q$);
  end if;`,
).join("\n")}
end $rehacer$;
`;

/** Inverso de 20261106233000 (el motivo de la venta sin registrar): el `insert into prendas_por_regularizar` vuelve a no llevar
 *  `motivo` ni `motivo_detalle` (las columnas quedan: deshacer solo devuelve la función). El reemplazo se lee del archivo. Si la base no
 *  lo tiene, `replace` no cambia nada. */
const MOTIVO_SIN_REGISTRAR = readFileSync("supabase/migrations/20261106233000_motivo_de_la_venta_sin_registrar.sql", "utf8");
const REEMPLAZO_MOTIVO = [...MOTIVO_SIN_REGISTRAR.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$n\$([\s\S]*?)\$n\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZO_MOTIVO.length !== 1) throw new Error("registrar-venta-antes-de-precio-sede: no encontré el reemplazo del motivo de la venta sin registrar");
export const DESHACER_MOTIVO_SIN_REGISTRAR = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${REEMPLAZO_MOTIVO[0][1]}$q$, $q$${REEMPLAZO_MOTIVO[0][0]}$q$);
end $deshacer$;
`;
/** Rehacerlo es volver a pegar la migración entera: es re-ejecutable (columnas y candados con `if not exists`; el reemplazo no hace
 *  nada si el texto nuevo ya está). */
export const REHACER_MOTIVO_SIN_REGISTRAR = MOTIVO_SIN_REGISTRAR;

/** Inverso de 20261114011000 (la caja cobra las ofertas de grupo, ADR-0655): seis reemplazos anclados —declarar `v_grupo`, llamar a la regla
 *  antes del bucle, restar la parte del grupo de lo que se mide como campaña o a mano, el total y las dos columnas del insert—, leídos del
 *  archivo y deshechos del último al primero. Si la base no lo tiene, `replace` no cambia nada. */
const GRUPO = readFileSync("supabase/migrations/20261114011000_caja_cobra_ofertas_de_grupo.sql", "utf8");
const REEMPLAZOS_GRUPO = [...GRUPO.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$n\$([\s\S]*?)\$n\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_GRUPO.length !== 6) throw new Error(`registrar-venta-antes-de-precio-sede: esperaba 6 reemplazos de las ofertas de grupo y hay ${REEMPLAZOS_GRUPO.length}`);
export const DESHACER_GRUPO = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${[...REEMPLAZOS_GRUPO].reverse().map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`).join("\n")}
end $deshacer$;
`;
/** Rehacerlo son los mismos seis reemplazos, en su orden, y solo donde la base tiene la migración (sus columnas): en una base local que todavía
 *  no la tiene, deshacer no cambió nada y rehacer tampoco (pegar la migración entera ahí se frena: le falta 20261114003000). Cada uno no hace
 *  nada si el texto nuevo ya está. */
export const REHACER_GRUPO = `do $rehacer_grupo$
declare
  v_firma text := ${FIRMA};
  v_def text;
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'retail' and table_name = 'venta_items' and column_name = 'descuento_grupo_unitario') then
${REEMPLAZOS_GRUPO.map(([viejo, nuevo]) => `    v_def := pg_get_functiondef(v_firma::regprocedure);
    if position($q$${nuevo}$q$ in v_def) = 0 then
      execute replace(v_def, $q$${viejo}$q$, $q$${nuevo}$q$);
    end if;`).join("\n")}
  end if;
end $rehacer_grupo$;
`;

/** Inverso de 20261114132000 (la venta sin conexión se mide con las ofertas de su hora, ADR-0655): cuatro reemplazos anclados —declarar
 *  `v_dia_venta` y usarlo en la regla de las ofertas de grupo y en las dos lecturas de campañas—, leídos del archivo y deshechos del último al
 *  primero. Va ANTES de deshacer las ofertas de grupo: cambia la línea que esa migración agregó. Si la base no lo tiene, `replace` no cambia nada. */
const DIA_VENTA = readFileSync("supabase/migrations/20261114132000_venta_sin_conexion_con_las_ofertas_de_su_hora.sql", "utf8");
const REEMPLAZOS_DIA_VENTA = [...DIA_VENTA.matchAll(/\$v\$([\s\S]*?)\$v\$,\s*\$n\$([\s\S]*?)\$n\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_DIA_VENTA.length !== 4) throw new Error(`registrar-venta-antes-de-precio-sede: esperaba 4 reemplazos del día de la venta y hay ${REEMPLAZOS_DIA_VENTA.length}`);
export const DESHACER_DIA_VENTA = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${[...REEMPLAZOS_DIA_VENTA].reverse().map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`).join("\n")}
end $deshacer$;
`;
/** Rehacerlo son los mismos cuatro reemplazos, en su orden, y solo donde la base tiene la migración (`fn_dia_de_la_venta`): en una base local
 *  que todavía no la tiene, deshacer no cambió nada y rehacer tampoco. Cada uno no hace nada si el texto nuevo ya está. */
export const REHACER_DIA_VENTA = `do $rehacer_dia_venta$
declare
  v_firma text := ${FIRMA};
  v_def text;
begin
  if to_regprocedure('retail.fn_dia_de_la_venta()') is not null then
${REEMPLAZOS_DIA_VENTA.map(([viejo, nuevo]) => `    v_def := pg_get_functiondef(v_firma::regprocedure);
    if position($q$${nuevo}$q$ in v_def) = 0 then
      execute replace(v_def, $q$${viejo}$q$, $q$${nuevo}$q$);
    end if;`).join("\n")}
  end if;
end $rehacer_dia_venta$;
`;

/** Decisión 2 de Felipe (20261114155000): una prenda que va con su oferta de grupo deja su rebaja (`venta_dos_ofertas`). Un solo reemplazo,
 *  leído del archivo (el de `$rv$`/`$rn$`: los demás de esa migración son de otras funciones). Va PRIMERO al deshacer: es el más nuevo. */
const DOS_OFERTAS = readFileSync("supabase/migrations/20261114155000_dos_ofertas_la_que_mas_ahorra.sql", "utf8");
const REEMPLAZOS_DOS_OFERTAS = [...DOS_OFERTAS.matchAll(/\$rv\$([\s\S]*?)\$rv\$,\s*\$rn\$([\s\S]*?)\$rn\$,\s*1\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_DOS_OFERTAS.length !== 1) throw new Error(`registrar-venta-antes-de-precio-sede: esperaba 1 reemplazo de las dos ofertas y hay ${REEMPLAZOS_DOS_OFERTAS.length}`);
export const DESHACER_DOS_OFERTAS = `do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${REEMPLAZOS_DOS_OFERTAS.map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`).join("\n")}
end $deshacer$;
`;
/** Rehacerlo, solo donde la base tiene la migración (`fn_cuenta_de_grupos`) y si el texto nuevo no está. */
export const REHACER_DOS_OFERTAS = `do $rehacer_dos_ofertas$
declare
  v_firma text := ${FIRMA};
  v_def text;
begin
  if to_regprocedure('retail.fn_cuenta_de_grupos(jsonb)') is not null then
${REEMPLAZOS_DOS_OFERTAS.map(([viejo, nuevo]) => `    v_def := pg_get_functiondef(v_firma::regprocedure);
    if position($q$${nuevo}$q$ in v_def) = 0 then
      execute replace(v_def, $q$${viejo}$q$, $q$${nuevo}$q$);
    end if;`).join("\n")}
  end if;
end $rehacer_dos_ofertas$;
`;

/** Inverso de 20261229224000 (la venta tardía queda en su turno, ADR-0780): un reemplazo anclado de `registrar_venta`, que usa la hora declarada
 *  que agregó 20261130161000. Por eso viaja pegado a él: se deshace antes y se rehace después (`DESHACER_HORA_REAL` / `REHACER_HORA_REAL` ya
 *  lo traen). Los demás reemplazos de ese archivo son de Finanzas y no se tocan. */
const TURNO = readFileSync("supabase/migrations/20261229224000_la_venta_tardia_queda_en_su_turno.sql", "utf8");
const REEMPLAZOS_TURNO = [...TURNO.matchAll(/'retail\.registrar_venta\([^']*',\s*\$tv\$([\s\S]*?)\$tv\$,\s*\$tn\$([\s\S]*?)\$tn\$,\s*\d+\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_TURNO.length !== 1) throw new Error(`registrar-venta-antes-de-precio-sede: esperaba 1 reemplazo del turno de la venta y hay ${REEMPLAZOS_TURNO.length}`);
const DESHACER_TURNO = `do $deshacer_turno$
declare
  v_firma text := ${FIRMA};
begin
${REEMPLAZOS_TURNO.map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`).join("\n")}
end $deshacer_turno$;
`;
const REHACER_TURNO = `do $rehacer_turno$
declare
  v_firma text := ${FIRMA};
  v_def text;
begin
  if to_regprocedure('retail.fn_turno_de_la_venta(uuid, timestamptz)') is not null then
${REEMPLAZOS_TURNO.map(([viejo, nuevo]) => `    v_def := pg_get_functiondef(v_firma::regprocedure);
    if position($q$${nuevo}$q$ in v_def) = 0 then
      execute replace(v_def, $q$${viejo}$q$, $q$${nuevo}$q$);
    end if;`).join("\n")}
  end if;
end $rehacer_turno$;
`;

/** Inverso de 20261130161000 (la venta sin conexión queda con su hora, ADR-0725): nueve reemplazos anclados de `registrar_venta` —declarar,
 *  calcular la hora después de los candados, y escribirla en la venta, la actividad (tres veces), la salida de stock y la prenda sin registrar—,
 *  leídos del archivo (los de `$hv$`/`$hn$`: los de `$lv$`/`$ln$` son de `recibir_lote`) y deshechos del último al primero. Va PRIMERO al
 *  deshacer: es el más nuevo, y dos de sus anclas son líneas que agregaron el Club y el motivo de la venta sin registrar. Si la base no lo
 *  tiene, `replace` no cambia nada. */
const HORA_REAL = readFileSync("supabase/migrations/20261130161000_venta_y_llegada_sin_conexion_con_su_hora.sql", "utf8");
const REEMPLAZOS_HORA_REAL = [...HORA_REAL.matchAll(/\$hv\$([\s\S]*?)\$hv\$,\s*\$hn\$([\s\S]*?)\$hn\$,\s*\d+\);/g)].map((m) => [m[1], m[2]]);
if (REEMPLAZOS_HORA_REAL.length !== 9) throw new Error(`registrar-venta-antes-de-precio-sede: esperaba 9 reemplazos de la hora de la venta y hay ${REEMPLAZOS_HORA_REAL.length}`);
export const DESHACER_HORA_REAL = `${DESHACER_TURNO}
do $deshacer$
declare
  v_firma text := ${FIRMA};
begin
${[...REEMPLAZOS_HORA_REAL].reverse().map(([viejo, nuevo]) => `  execute replace(pg_get_functiondef(v_firma::regprocedure), $q$${nuevo}$q$, $q$${viejo}$q$);`).join("\n")}
end $deshacer$;
`;
/** Rehacerlo, solo donde la base tiene la migración (`fn_hora_de_la_venta`) y si el texto nuevo no está. */
export const REHACER_HORA_REAL = `do $rehacer_hora_real$
declare
  v_firma text := ${FIRMA};
  v_def text;
begin
  if to_regprocedure('retail.fn_hora_de_la_venta(timestamptz, uuid)') is not null then
${REEMPLAZOS_HORA_REAL.map(([viejo, nuevo]) => `    v_def := pg_get_functiondef(v_firma::regprocedure);
    if position($q$${nuevo}$q$ in v_def) = 0 then
      execute replace(v_def, $q$${viejo}$q$, $q$${nuevo}$q$);
    end if;`).join("\n")}
  end if;
end $rehacer_hora_real$;
${REHACER_TURNO}`;

/** Todos los parches posteriores al redondeo, deshechos del más nuevo al más viejo. */
export const DESHACER_POSTERIORES = `${DESHACER_HORA_REAL}\n${DESHACER_DOS_OFERTAS}\n${DESHACER_DIA_VENTA}\n${DESHACER_GRUPO}\n${DESHACER_MOTIVO_SIN_REGISTRAR}\n${DESHACER_CAMPANAS_SEDE}\n${DESHACER_CLUB_PUNTOS}\n${DESHACER_MAQUINA}\n${DESHACER_CUMPLE_SIN_CENTIMOS}\n${DESHACER_DESCUENTO_SIN_CENTIMOS}\n${DESHACER_TOKEN}\n${DESHACER_PRECIO_CERO}\n${DESHACER_ORIGEN_SUGERENCIA}\n${DESHACER_LIQUIDACION}\n${DESHACER_PRECIO_SEDE}`;
/** Y rehechos en su orden. */
export const REHACER_POSTERIORES = `${REHACER_PRECIO_SEDE}\n${REHACER_LIQUIDACION}\n${REHACER_ORIGEN_SUGERENCIA}\n${REHACER_PRECIO_CERO}\n${REHACER_TOKEN}\n${REHACER_DESCUENTO_SIN_CENTIMOS}\n${REHACER_CUMPLE_SIN_CENTIMOS}\n${REHACER_MAQUINA}\n${REHACER_CLUB_PUNTOS}\n${REHACER_CAMPANAS_SEDE}\n${REHACER_MOTIVO_SIN_REGISTRAR}\n${REHACER_GRUPO}\n${REHACER_DIA_VENTA}\n${REHACER_DOS_OFERTAS}\n${REHACER_HORA_REAL}`;
