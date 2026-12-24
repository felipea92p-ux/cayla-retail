#!/usr/bin/env node
/**
 * La foto del diario escribe solo lo que cambió, y queda IDÉNTICA a la del algoritmo de antes (ADR-0757; migración 20261223011000).
 *
 * EL PROBLEMA. `tomar_foto_diario(mes)` borraba todas las líneas del mes y las volvía a insertar, cambiara algo o no: 4,9 millones de
 * inserciones y de borrados en 40 días para una tabla de 22 mil líneas. Ahora arma el diario una vez, lo compara con lo guardado y
 * escribe la diferencia. Finanzas lee esa tabla: la foto no puede quedar distinta por un solo carácter.
 *
 * QUÉ PRUEBA
 *   A. IDÉNTICA, mutación por mutación. Después de cada cosa que cambia un mes que ya terminó (una venta nueva, una venta anulada, un
 *      gasto, una devolución, el cambio de mes, un mes sin movimientos) se rehacen las fotos con la función nueva y, encima, con la de
 *      antes (el cuerpo de main, guardado aquí con otro nombre: borra y vuelve a insertar TODOS los meses). El md5 de la tabla ordenada y
 *      el de `diario_fotos` (líneas, huella y huella de la planilla) tienen que ser los mismos. Y cada mutación de verdad cambia la foto
 *      (si no, la comparación no probaría nada).
 *   B. SOLO LO QUE CAMBIÓ. Una vuelta sin nada que cambiar no escribe NADA (ni una línea, ni la fila de la foto, ni una marca), tampoco
 *      la de la madrugada, que arma todos los meses. Con un cambio, escribe unas pocas líneas, no el mes entero.
 *   C. LA MISMA LÍNEA SE CAMBIA EN SU LUGAR; una línea repetida se guarda repetida; lo que sobra se quita.
 *   D. LA RED: si lo guardado no queda igual al diario armado (aquí, un disparador que se traga las inserciones), la función aborta y
 *      no guarda nada.
 *   E. DOS A LA VEZ: con otra vuelta en curso, la segunda responde `ocupado`; y dos tomas del mismo mes no corren a la vez (la segunda
 *      espera el candado del mes).
 *   F. COMO LA LLAMA EL CRON: por PostgREST, cuyas sesiones cargan `safeupdate` (rechaza un UPDATE o DELETE sin WHERE). Una vuelta que
 *      agrega, cambia y quita líneas sale bien.
 *   CONTROL. Una versión que no quita lo que sobra deja OTRA tabla que la de antes: la comparación de A la marca.
 *
 * CÓMO. Todo en transacciones con ROLLBACK; la sesión del líder y la del trabajo programado se simulan con `request.jwt.claim.*`. El
 * cambio de mes se prueba adelantando el reloj de la base DENTRO de la transacción (`fn_hoy_lima`). Sin fechas fijas: todo es relativo
 * a hoy. E abre una segunda conexión que solo toma un candado y se deshace.
 *
 * USO
 *   node scripts/pruebas/foto_diario_diferencia.mjs                 → contra la base `postgres` del stack local
 *   node scripts/pruebas/foto_diario_diferencia.mjs --base cayla_x  → contra otra base del mismo contenedor
 */
import { execFileSync, spawn } from "node:child_process";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder y Admin (seed)

// Cada sesión de la prueba lleva su tope: una consulta que se queda no sigue viva cuando el comando se corta. En una copia con un año
// de datos (armar 12 meses de diario tarda) se sube con PRUEBA_TOPE=900s.
const TOPE_DE_LA_SESION = process.env.PRUEBA_TOPE ?? "120s";
const argsDe = (usuario) => ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", usuario, "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
const argsPsql = argsDe("postgres");

function correr(sql, usuario = "postgres") {
  let salida;
  try {
    salida = execFileSync("docker", argsDe(usuario), {
      input: `set statement_timeout = '${TOPE_DE_LA_SESION}';\n${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (e) {
    return { ok: false, error: `${e.stderr ?? ""}`.split("\n").find((l) => l.includes("ERROR")) ?? e.message, lineas: {} };
  }
  const lineas = {};
  for (const l of salida.split("\n")) {
    if (/^[a-z][a-z0-9_]*\|/.test(l)) lineas[l.slice(0, l.indexOf("|"))] = l.slice(l.indexOf("|") + 1);
  }
  return { ok: true, lineas };
}

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, detalle) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    console.log(`   ${JSON.stringify(detalle ?? null).slice(0, 1200)}`);
  }
}

const comoLider = `set local request.jwt.claim.sub = '${FELIPE}'; set local request.jwt.claim.role = 'authenticated';`;
const comoServicio = `set local request.jwt.claim.sub = ''; set local request.jwt.claim.role = 'service_role';`;

// Una venta de Trujillo por el camino real, llevada después al día `dia` del mes `mes` (como la venta que se registra tarde).
const venta = (nombre, dia, pagos, mes = "mes") => {
  const total = pagos.reduce((x, [, m]) => x + m, 0);
  return `
update retail.variantes set precio = ${total} where id = :'v';
select retail.registrar_venta(:'tru',
  jsonb_build_array(jsonb_build_object('variante_id', :'v', 'cantidad', 1, 'precio_unitario', ${total}, 'descuento_unitario', 0)),
  jsonb_build_array(${pagos.map(([m, monto]) => `jsonb_build_object('metodo', '${m}', 'monto', ${monto})`).join(", ")}),
  null, gen_random_uuid(), p_descuento_pct => 0) as ${nombre} \\gset
update retail.ventas set created_at = ((:'${mes}'::date + ${dia - 1}) + time '12:00') at time zone 'America/Lima' where id = :'${nombre}';
`;
};

// El algoritmo de ANTES, con otro nombre: el cuerpo de `tomar_foto_diario` en main antes de 20261223011000 (20261109180000), y una
// vuelta que lo aplica a todos los meses. Es el oráculo: borra y vuelve a insertar todo, desde el diario armado en vivo.
const ANTES = `
create function pg_temp.tomar_foto_de_antes(p_mes date) returns jsonb language plpgsql volatile security definer
set search_path = retail, public, extensions as $f$
declare
  v_mes date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_n integer;
  v_huella text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'La foto del diario la toma solo el trabajo programado.' using errcode = '42501';
  end if;
  if p_mes is null or v_mes >= date_trunc('month', retail.fn_hoy_lima())::date then
    raise exception 'El mes % todavía no termina: no se le toma foto.', coalesce(to_char(v_mes, 'YYYY-MM'), '(vacío)') using errcode = 'P0001';
  end if;
  -- Es una copia derivada (no un dato del negocio): se reemplaza entera.
  delete from retail.diario_foto_lineas where mes = v_mes;
  insert into retail.diario_foto_lineas (mes, fecha, ubicacion_id, asiento, regla, cuenta, debe, haber, origen_tabla, origen_id, glosa)
  select v_mes, a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber, a.origen_tabla, a.origen_id, a.glosa
    from retail.fn_asientos(v_mes, v_fin, null) a;
  get diagnostics v_n = row_count;
  v_huella := (select encode(sha256(convert_to(coalesce(string_agg(t, E'\\n' order by t), ''), 'UTF8')), 'hex')
                 from (select retail.fn_diario_linea_texto(l.fecha, l.ubicacion_id, l.asiento, l.regla, l.cuenta, l.debe, l.haber,
                                                          l.origen_tabla, l.origen_id, l.glosa) t
                         from retail.diario_foto_lineas l where l.mes = v_mes) x);
  insert into retail.diario_fotos (mes, tomada_en, lineas, huella, huella_planilla)
  values (v_mes, now(), v_n, v_huella, retail.fn_huella_planilla_mes(v_mes))
  on conflict (mes) do update set tomada_en = excluded.tomada_en, lineas = excluded.lineas, huella = excluded.huella,
                                  huella_planilla = excluded.huella_planilla;
  return jsonb_build_object('mes', to_char(v_mes, 'YYYY-MM'), 'lineas', v_n, 'huella', v_huella);
end;
$f$;
create function pg_temp.rehacer_como_antes() returns void language plpgsql as $f$
declare v_mes date;
begin
  for v_mes in select g::date from generate_series(
      date_trunc('month', coalesce(retail.fn_finanzas_desde(), retail.fn_hoy_lima()))::date,
      (date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date, interval '1 month') g loop
    perform pg_temp.tomar_foto_de_antes(v_mes);
  end loop;
end $f$;
-- El md5 de las dos tablas, ordenadas: las líneas (todas sus columnas) y las fotos (sin \`tomada_en\`, que es la hora de la escritura).
create function pg_temp.md5_de_la_foto() returns text language sql as $f$
  select (select md5(coalesce(string_agg(l::text, E'\\n' order by l::text), '')) from retail.diario_foto_lineas l)
         || ':' || (select md5(coalesce(string_agg(concat_ws('|', f.mes, f.lineas, f.huella, f.huella_planilla), E'\\n' order by f.mes), '')) from retail.diario_fotos f);
$f$;
-- Lo escrito en esta transacción en las tres tablas de la foto (inserciones + cambios + borrados).
create function pg_temp.escrito() returns bigint language sql as $f$
  select coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::bigint from pg_stat_xact_user_tables
   where schemaname = 'retail' and relname in ('diario_fotos', 'diario_foto_lineas', 'diario_vencido_marcas');
$f$;
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_msg text; v_hint text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics v_msg = message_text, v_hint = pg_exception_hint;
  return coalesce(nullif(v_hint, ''), '-') || ': ' || v_msg;
end $f$;
`;

// La escena: Trujillo con caja abierta y ventas en el mes pasado, en el anterior y en el mes en curso (la de `pruebas:foto-diario`).
const ESCENA = `
begin;
${comoLider}
${ANTES}
select (date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date as mes \\gset
select (date_trunc('month', retail.fn_hoy_lima()) - interval '2 month')::date as mes2 \\gset
select (date_trunc('month', retail.fn_hoy_lima()) - interval '5 month')::date as mes5 \\gset
select date_trunc('month', retail.fn_hoy_lima())::date as hoymes \\gset
update retail.parametros_finanzas set inicio_finanzas = :'mes2'::date;
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones s where s.ubicacion_id = :'tru' and s.tipo = 'piso_venta');
update retail.series_comprobantes set serie = case tipo when 'boleta' then 'BT97' when 'factura' then 'FT97' else serie end, siguiente_numero = 1 where ubicacion_id = :'tru' and tipo in ('boleta', 'factura');
select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'tru' and estado = 'abierta') x) as _previa \\gset
select retail.abrir_caja(:'tru', 1000.00, 'prueba automatizada') as caja \\gset
select id as v from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo)
  values (:'v', :'tru', retail.fn_sububicacion_por_defecto(:'tru', 'venta'), 'entrada', 50, 'colchón de prueba');
select count(*) as _st from (select retail.fn_aplicar_movimiento(m.id) from retail.movimientos m where m.variante_id = :'v' and m.motivo = 'colchón de prueba' and m.created_at = now()) x \\gset
${venta("v1", 5, [["efectivo", 120]])}
${venta("v2", 12, [["tarjeta", 89.9]])}
${venta("v3", 20, [["efectivo", 50], ["yape", 30]])}
${venta("v4", 8, [["efectivo", 75]], "mes2")}
${venta("v5", 1, [["tarjeta", 64]], "hoymes")}
`;

// Rehace con la función NUEVA (como el cron de cada 5 minutos), anota su md5 y lo que escribió, y después rehace TODO con la de antes.
// Imprime «etiqueta|cambió la foto|quedó igual a la de antes|líneas que escribió la nueva|respuesta».
const COMPARAR = (etiqueta, todas = "false") => `
${comoServicio}
create temp table h_${etiqueta} as select pg_temp.md5_de_la_foto() as antes_de_rehacer;
create temp table r_${etiqueta} as select retail.rehacer_fotos_diario(${todas}) as r;
alter table h_${etiqueta} add column nueva text, add column de_antes text;
update h_${etiqueta} set nueva = pg_temp.md5_de_la_foto();
select count(*) as _o from (select pg_temp.rehacer_como_antes()) x \\gset
update h_${etiqueta} set de_antes = pg_temp.md5_de_la_foto();
select '${etiqueta}|' || (h.antes_de_rehacer <> h.nueva) || '|' || (h.nueva = h.de_antes) || '|' || (r.r ->> 'lineas_escritas') || '|' || (r.r ->> 'cambiaron') || '|' || (r.r ->> 'rehechas')
  from h_${etiqueta} h, r_${etiqueta} r;
${comoLider}
`;

// ───────────────────────────────── A y B. Idéntica, mutación por mutación; y solo lo que cambió ─────────────────────────────────
{
  const r = correr(`${ESCENA}
-- La primera foto de cada mes (no había ninguna): todo se agrega.
delete from retail.diario_fotos;
delete from retail.diario_foto_lineas;
delete from retail.diario_vencido_marcas;
${COMPARAR("primera")}
select 'lineas|' || (select count(*) from retail.diario_foto_lineas) || '|' || (select count(*) from retail.diario_fotos);

-- B. Sin nada que cambiar: ni el cron de cada 5 minutos ni la vuelta de la madrugada (que arma todos los meses) escriben nada.
${comoServicio}
create temp table e0 as select pg_temp.escrito() as n;
create temp table q1 as select retail.rehacer_fotos_diario(false) as r;
create temp table q2 as select retail.rehacer_fotos_diario(true) as r;
select 'nada|' || (select r ->> 'rehechas' from q1) || '|' || (select r ->> 'rehechas' from q2) || '|' || (select r ->> 'cambiaron' from q2) || '|' ||
       (select r ->> 'lineas_escritas' from q2) || '|' || (pg_temp.escrito() - (select n from e0));
select 'respuesta|' || (select string_agg(k, ',' order by k) from jsonb_object_keys((select r from q2)) k);
${comoLider}

-- 1. Una venta NUEVA que cae en el mes pasado.
${venta("v6", 15, [["efectivo", 45]])}
${COMPARAR("venta_nueva")}

-- 2. Una venta ANULADA. Una venta solo se anula el mismo día (la de un día anterior va por Cambio o Devolución): se registra y se
--    anula hoy por el camino real, y después se lleva al mes pasado, como las demás ventas de la escena.
update retail.variantes set precio = 55 where id = :'v';
select retail.registrar_venta(:'tru',
  jsonb_build_array(jsonb_build_object('variante_id', :'v', 'cantidad', 1, 'precio_unitario', 55, 'descuento_unitario', 0)),
  jsonb_build_array(jsonb_build_object('metodo', 'efectivo', 'monto', 55)),
  null, gen_random_uuid(), p_descuento_pct => 0) as v8 \\gset
select id as v8_item from retail.venta_items where venta_id = :'v8' \\gset
select retail.anular_venta(:'v8', 'prueba automatizada', jsonb_build_array(jsonb_build_object('venta_item_id', :'v8_item', 'condicion', 'vendible'))) as _anul \\gset
update retail.ventas set created_at = ((:'mes'::date + 15) + time '12:00') at time zone 'America/Lima' where id = :'v8';
${COMPARAR("venta_anulada")}

-- 3. Un GASTO con fecha del mes pasado.
select retail.registrar_gasto(:'tru', 'publicidad', 'Anuncio que llegó tarde', (:'mes'::date + 9), 150, null, 'yape') as _g \\gset
${COMPARAR("gasto")}

-- 4. Una DEVOLUCIÓN de una venta del mes pasado, aprobada y llevada a ese mes.
select id as v3_item from retail.venta_items where venta_id = :'v3' \\gset
select retail.crear_devolucion(:'v3', :'tru', jsonb_build_array(jsonb_build_object('venta_item_id', :'v3_item', 'cantidad', 1, 'condicion', 'vendible')), 'prueba automatizada', 'otro') as dev \\gset
select retail.aprobar_devolucion(:'dev', 80.00, 'efectivo') as _ap \\gset
update retail.devoluciones set created_at = ((:'mes'::date + 24) + time '12:00') at time zone 'America/Lima',
                               aprobado_en = ((:'mes'::date + 24) + time '13:00') at time zone 'America/Lima' where id = :'dev';
${COMPARAR("devolucion")}

-- 5. Un MES SIN MOVIMIENTOS: Finanzas empieza a contar tres meses antes, donde no hay nada.
update retail.parametros_finanzas set inicio_finanzas = :'mes5'::date;
${COMPARAR("mes_vacio")}
select 'vacios|' || (select count(*) from retail.diario_fotos where lineas = 0) || '|' || (select count(*) from retail.diario_fotos);

-- 6. El CAMBIO DE MES: el reloj de la base pasa al mes que viene, y el mes en curso (con su venta) ya terminó.
create or replace function retail.fn_hoy_lima() returns date language sql stable as $f$
  select ((date_trunc('month', (now() at time zone 'America/Lima')) + interval '1 month')::date + 2)
$f$;
${COMPARAR("cambio_de_mes")}
select 'mes_nuevo|' || (select count(*) from retail.diario_fotos where mes = :'hoymes'::date) || '|' ||
       ((select lineas from retail.diario_fotos where mes = :'hoymes'::date) > 0);

`);
  const L = r.lineas;
  const partes = (e) => (L[e] ?? "||||").split("|");
  esperar("A · la primera foto de cada mes queda idéntica a la de antes", r.ok && partes("primera")[1] === "true" && Number(partes("primera")[2]) > 0, r.ok ? L.primera : r.error);
  const [lineas, fotos] = (L.lineas ?? "0|0").split("|").map(Number);
  esperar("A · …y la escena tiene con qué comparar: dos meses de fotos con sus líneas", lineas > 10 && fotos === 2, L.lineas);
  esperar("B · sin nada que cambiar, la vuelta de cada 5 minutos no rehace nada y la de la madrugada arma los dos meses y NO escribe nada",
    L.nada === "0|2|0|0|0", L.nada);
  esperar("B · la respuesta conserva las claves de antes (`rehechas`, `desde`, `hasta`, `todas`, `ms`) y suma cuánto escribió",
    L.respuesta === "cambiaron,desde,hasta,lineas_escritas,ms,rehechas,todas", L.respuesta);
  for (const [etiqueta, nombre] of [
    ["venta_nueva", "una venta nueva en el mes pasado"],
    ["venta_anulada", "una venta anulada (el mismo día, como exige la regla) que cae en el mes pasado"],
    ["gasto", "un gasto con fecha del mes pasado"],
    ["devolucion", "una devolución llevada al mes pasado"],
    ["mes_vacio", "un mes sin movimientos (Finanzas empieza antes)"],
    ["cambio_de_mes", "el cambio de mes (el mes en curso ya terminó)"],
  ]) {
    const [cambio, igual, escritas, cambiaron] = partes(etiqueta);
    esperar(`A · ${nombre}: la foto cambia, y queda IDÉNTICA a la que deja el algoritmo de antes`, cambio === "true" && igual === "true" && Number(cambiaron) >= 1, L[etiqueta]);
    if (etiqueta !== "mes_vacio" && etiqueta !== "cambio_de_mes") {
      esperar(`B · …escribiendo solo lo que cambió (${escritas} líneas, no las ${lineas} del diario)`, Number(escritas) > 0 && Number(escritas) < lineas, L[etiqueta]);
    }
  }
  const [vacios, todas] = (L.vacios ?? "0|0").split("|").map(Number);
  esperar("A · …y hay fotos de meses sin ninguna línea, tomadas una sola vez", vacios >= 1 && todas >= 3, L.vacios);
  esperar("A · al cambiar el mes, el que acaba de terminar tiene su primera foto, con su venta", L.mes_nuevo === "1|true", L.mes_nuevo);
}

// ───────────────────────────────── CONTROL. La comparación de A muerde ─────────────────────────────────
{
  const r = correr(`${ESCENA}
delete from retail.diario_vencido_marcas;
${comoServicio}
select count(*) as _r from (select retail.rehacer_fotos_diario(true)) x \\gset
${comoLider}
-- CONTROL. Una versión que agrega lo que falta pero NO quita lo que sobra: tiene que dejar otra tabla que la de antes.
create or replace function retail.tomar_foto_diario(p_mes date) returns jsonb language plpgsql volatile security definer
set search_path = retail, public, extensions as $f$
declare
  v_mes date := date_trunc('month', p_mes)::date;
  v_fin date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
begin
  insert into retail.diario_foto_lineas (mes, fecha, ubicacion_id, asiento, regla, cuenta, debe, haber, origen_tabla, origen_id, glosa)
  select v_mes, a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber, a.origen_tabla, a.origen_id, a.glosa
    from retail.fn_asientos(v_mes, v_fin, null) a
   where not exists (select 1 from retail.diario_foto_lineas l where l.mes = v_mes
                        and row(l.fecha, l.ubicacion_id, l.asiento, l.regla, l.cuenta, l.debe, l.haber, l.origen_tabla, l.origen_id, l.glosa)::text
                          = row(a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber, a.origen_tabla, a.origen_id, a.glosa)::text);
  return jsonb_build_object('agregadas', 0, 'cambiadas', 0, 'quitadas', 0, 'escribio', false);
end $f$;
${venta("v7", 18, [["efectivo", 38]])}
update retail.ventas set es_prueba = true where id = :'v1';
${COMPARAR("control")}
`);
  const [cambio, igual] = (r.lineas.control ?? "|").split("|");
  esperar("CONTROL · una versión que no quita lo que sobra deja OTRA tabla que la de antes: la comparación de A la marca en rojo",
    r.ok && cambio === "true" && igual === "false", r.ok ? r.lineas.control : r.error);
}

// ───────────────────────────────── C. La misma línea se cambia en su lugar ─────────────────────────────────
{
  const r = correr(`${ESCENA}
delete from retail.diario_vencido_marcas;
${comoServicio}
select count(*) as _r from (select retail.rehacer_fotos_diario(true)) x \\gset
-- Tres líneas de la foto del mes pasado: a una se le cambia el monto y la glosa (la misma línea, otro contenido), otra se guarda
-- repetida (sobra una copia) y de una tercera se borra la única copia (falta).
create temp table tres as select ctid as fila, row_number() over (order by asiento, cuenta, debe, haber) as n
  from retail.diario_foto_lineas where mes = :'mes'::date and debe > 0 order by asiento, cuenta, debe, haber limit 3;
update retail.diario_foto_lineas l set debe = l.debe + 7, glosa = 'glosa cambiada a mano' from tres t where t.n = 1 and l.ctid = t.fila;
insert into retail.diario_foto_lineas select l.* from retail.diario_foto_lineas l join tres t on t.n = 2 and l.ctid = t.fila;
delete from retail.diario_foto_lineas l using tres t where t.n = 3 and l.ctid = t.fila;
create temp table antes as select pg_temp.md5_de_la_foto() as h;
create temp table f as select retail.tomar_foto_diario(:'mes'::date) as r;
select 'en_su_lugar|' || (r ->> 'cambiadas') || '|' || (r ->> 'quitadas') || '|' || (r ->> 'agregadas') || '|' || (r ->> 'escribio') from f;
create temp table despues as select pg_temp.md5_de_la_foto() as h;
select count(*) as _o from (select pg_temp.rehacer_como_antes()) x \\gset
select 'igual|' || ((select h from antes) <> (select h from despues)) || '|' || ((select h from despues) = pg_temp.md5_de_la_foto());
-- Una línea que el diario trae DOS veces se guarda dos veces: a mano, se duplica una línea en la foto Y en lo que devuelve fn_asientos
-- no se puede; se comprueba al revés: tras quitar el duplicado de arriba, la foto no tiene ni una copia de más ni una de menos.
select 'copias|' || (select count(*) from (select l::text from retail.diario_foto_lineas l where l.mes = :'mes'::date group by 1 having count(*) > 1) x) || '|' ||
       ((select count(*) from retail.diario_foto_lineas where mes = :'mes'::date) = (select lineas from retail.diario_fotos where mes = :'mes'::date));
-- Tomarla otra vez: nada que hacer.
select 'otra_vez|' || (r ->> 'cambiadas') || (r ->> 'quitadas') || (r ->> 'agregadas') || '|' || (r ->> 'escribio') from (select retail.tomar_foto_diario(:'mes'::date) as r) x;
`);
  const L = r.lineas;
  esperar("C · la línea con otro monto y otra glosa se CAMBIA en su lugar, la copia de más se quita y la que falta se agrega (una de cada una)",
    r.ok && L.en_su_lugar === "1|1|1|true", r.ok ? L.en_su_lugar : r.error);
  esperar("C · …y la foto vuelve a ser idéntica a la que deja el algoritmo de antes", L.igual === "true|true", L.igual);
  esperar("C · …sin copias de más ni de menos", (L.copias ?? "").endsWith("|true"), L.copias);
  esperar("C · tomarla otra vez no encuentra nada que hacer", L.otra_vez === "000|false", L.otra_vez);
}

// ───────────────────────────────── D. La red: si lo guardado no queda igual al diario, no se guarda nada ─────────────────────────────────
{
  const r = correr(`${ESCENA}
delete from retail.diario_vencido_marcas;
${comoServicio}
select count(*) as _r from (select retail.rehacer_fotos_diario(true)) x \\gset
${comoLider}
${venta("v6", 15, [["efectivo", 45]])}
${comoServicio}
-- Un disparador que se traga las inserciones: la comparación «agrega» las líneas de la venta nueva, pero no quedan guardadas.
create function pg_temp.se_las_traga() returns trigger language plpgsql as $f$ begin return null; end $f$;
create trigger se_las_traga before insert on retail.diario_foto_lineas for each row execute function pg_temp.se_las_traga();
create temp table antes as select pg_temp.md5_de_la_foto() as h, (select count(*) from retail.diario_vencido_marcas) as marcas;
select 'aborta|' || pg_temp.intento('select retail.rehacer_fotos_diario(false)');
select 'intacta|' || ((select h from antes) = pg_temp.md5_de_la_foto()) || '|' || ((select marcas from antes) = (select count(*) from retail.diario_vencido_marcas)) || '|' ||
       retail.fn_foto_diario_vale(:'mes'::date);
`);
  const L = r.lineas;
  esperar("D · si lo guardado no queda igual al diario armado, la función aborta diciendo qué mes", r.ok && (L.aborta ?? "").startsWith("foto_distinta: La foto del diario de "), r.ok ? L.aborta : r.error);
  esperar("D · …y no guarda nada: la foto queda como estaba, su marca sigue ahí y el mes se sigue armando en vivo", L.intacta === "true|true|false", L.intacta);
}

// ───────────────────────────────── E. Dos a la vez ─────────────────────────────────
{
  // Otra conexión toma el candado de la vuelta (y se deshace): la vuelta de aquí responde `ocupado`, como siempre.
  const tenedor = spawn("docker", argsPsql, { stdio: ["pipe", "pipe", "pipe"] });
  tenedor.stdin.end(`begin;\nselect pg_advisory_xact_lock(hashtext('retail.rehacer_fotos_diario'));\nselect pg_sleep(6);\nrollback;\n`);
  await new Promise((listo) => setTimeout(listo, 2500));
  const r = correr(`begin;\n${comoServicio}\nselect 'ocupado|' || (retail.rehacer_fotos_diario(true) ->> 'ocupado');`);
  await new Promise((listo) => tenedor.on("close", listo));
  esperar("E · con otra vuelta en curso (el cron y alguien que la fuerza), la segunda responde `ocupado` y no hace nada", r.ok && r.lineas.ocupado === "true", r.ok ? r.lineas : r.error);

  // Otra conexión está tomando la foto del mes pasado (tiene su candado): la toma de aquí ESPERA, no corre encima.
  const clave = `(extract(year from m)::integer * 12 + extract(month from m)::integer)`;
  const tenedor2 = spawn("docker", argsPsql, { stdio: ["pipe", "pipe", "pipe"] });
  tenedor2.stdin.end(`begin;\nselect pg_advisory_xact_lock(hashtext('retail.tomar_foto_diario'), ${clave})
  from (select (date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date as m) x;\nselect pg_sleep(6);\nrollback;\n`);
  await new Promise((listo) => setTimeout(listo, 2500));
  const r2 = correr(`begin;\n${ANTES}\n${comoServicio}
set local lock_timeout = '400ms';
select 'espera|' || pg_temp.intento($q$select retail.tomar_foto_diario((date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date)$q$);
select 'otro_mes|' || pg_temp.intento($q$select retail.tomar_foto_diario((date_trunc('month', retail.fn_hoy_lima()) - interval '2 month')::date)$q$);`);
  await new Promise((listo) => tenedor2.on("close", listo));
  esperar("E · dos tomas del MISMO mes no corren a la vez: la segunda espera el candado de ese mes (aquí, hasta su tope de espera)",
    r2.ok && (r2.lineas.espera ?? "").includes("lock timeout"), r2.ok ? r2.lineas : r2.error);
  esperar("E · …y la de otro mes no espera a nadie", r2.lineas.otro_mes === "ok", r2.lineas);
}

// ───────────────────────────────── F. Como la llama el cron (con safeupdate) ─────────────────────────────────
{
  // Solo `supabase_admin` puede cargar la librería. Se rehace una foto a la que se le cambió una línea, se le duplicó otra y se le
  // borró otra: la vuelta pasa por el `update`, el `delete` y el `insert` de la comparación, y por el borrado de las marcas.
  const r = correr(`${ESCENA}
load 'safeupdate';
delete from retail.diario_vencido_marcas where true;
${comoServicio}
select count(*) as _r from (select retail.rehacer_fotos_diario(true)) x \\gset
create temp table tres as select ctid as fila, row_number() over (order by asiento, cuenta, debe, haber) as n
  from retail.diario_foto_lineas where mes = :'mes'::date and debe > 0 order by asiento, cuenta, debe, haber limit 3;
update retail.diario_foto_lineas l set debe = l.debe + 7, glosa = 'glosa cambiada a mano' from tres t where t.n = 1 and l.ctid = t.fila;
insert into retail.diario_foto_lineas select l.* from retail.diario_foto_lineas l join tres t on t.n = 2 and l.ctid = t.fila;
delete from retail.diario_foto_lineas l using tres t where t.n = 3 and l.ctid = t.fila;
insert into retail.diario_vencido_marcas (fecha) values (:'mes'::date + 1);
create temp table vuelta as select retail.rehacer_fotos_diario(false) as r;
select 'f_vuelta|' || (r ->> 'rehechas') || '|' || (r ->> 'cambiaron') || '|' || (r ->> 'lineas_escritas') || '|' || (select count(*) from retail.diario_vencido_marcas) from vuelta;
select 'f_control|' || pg_temp.intento('delete from retail.diario_vencido_marcas');
`, "supabase_admin");
  esperar("F · con `safeupdate` cargado (como el cron por PostgREST), una vuelta que cambia, quita y agrega líneas sale bien y borra su marca",
    r.ok && r.lineas.f_vuelta === "1|1|3|0", r.ok ? r.lineas : r.error);
  esperar("F · CONTROL: en esa misma sesión, un DELETE sin WHERE sí se rechaza (la librería está cargada de verdad)",
    /DELETE requires a WHERE clause/.test(r.lineas.f_control ?? ""), r.lineas.f_control);
}

console.log(fallos ? `\n${fallos} de ${casos} caso(s) fallaron` : `\nTodo en verde (${casos} casos)`);
process.exit(fallos ? 1 : 0);
