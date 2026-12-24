#!/usr/bin/env node
/**
 * Prueba de la diferencia de dinero «por explicar» — ADR-0742 (`20261213183000_diferencia_de_dinero_por_explicar.sql`).
 *
 * QUÉ CUBRE
 *   · ANOTAR: el faltante baja el saldo y el sobrante lo sube; el Diario los lleva a la 1689 y a la 4698 (nunca a resultados ni al
 *     capital); el Balance muestra las dos líneas sin restarlas, con el mismo total que antes en el patrimonio, y su comprobación por dos
 *     caminos cuadra; el flujo de caja les da su categoría; el cierre del mes avisa sin frenar.
 *   · LOS NO: sin motivo, en un cajón, en una tarjeta, antes del saldo de la cuenta, por quien no es líder, y por fuera de la función.
 *   · RESOLVER: anular (con motivo) devuelve el saldo y la saca de la lista y de las dos cuentas.
 *   · PEGAR DOS VECES no cambia ninguna función.
 *
 * CÓMO. Cada escena corre dentro de UNA transacción con ROLLBACK; todas las fechas salen de hoy (nada caduca); sesión simulada con
 * `request.jwt.claim.sub`. Las cifras se comparan contra lo que había antes, así no importa cuánto traiga la base.
 *
 * USO
 *   pnpm pruebas:dinero-por-explicar
 *   node scripts/pruebas/dinero_por_explicar.mjs --contenedor <otro>
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PEGAR_DE_NUEVO_SIN_LIBRO } from "./_deshacer_20261223214000.mjs";

const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora — Tienda Trujillo
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// Parcha `fn_flujo_lineas`, cuyo cuerpo 20261223214000 (ADR-0769) mudó a su `_de`: va entre su deshacer y su rehacer.
const MIGRACION = PEGAR_DE_NUEVO_SIN_LIBRO(readFileSync(join(RAIZ, "supabase", "migrations", "20261213183000_diferencia_de_dinero_por_explicar.sql"), "utf8"));

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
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
function verificar(titulo, r, esperados) {
  if (!r.ok) {
    esperar(`${titulo}: la escena corre`, false, r);
    return;
  }
  const lineas = Object.fromEntries(r.salida.split("\n").filter((l) => l.includes("|")).map((l) => [l.slice(0, l.indexOf("|")), l.slice(l.indexOf("|") + 1)]));
  for (const [caso, valor] of Object.entries(esperados)) {
    esperar(`${titulo}: ${caso}`, lineas[caso] === valor, { esperado: valor, salio: lineas[caso], todo: lineas });
  }
}
/** Un bloque que tiene que fallar con el código y la pista dados (pista vacía: cualquiera); si no, la escena entera cae. */
const debeFallarCon = (nombre, sql, codigo, pista = "") => `
do $$
declare v_pista text; v_msg text;
begin
  ${sql};
  raise exception '${nombre}: tendría que haber fallado';
exception when others then
  get stacked diagnostics v_pista = pg_exception_hint, v_msg = message_text;
  if sqlstate <> '${codigo}' then raise; end if;
  if '${pista}' <> '' and coalesce(v_pista, '') <> '${pista}' then raise exception '${nombre}: pista «%» (%)', coalesce(v_pista, ''), v_msg; end if;
end $$;
select '${nombre}|ok';`;

// Un banco y una tarjeta propios que cuentan desde hace 40 días; la caja fuerte y el cajón, los de Trujillo que ya trae la base.
const SEMILLA = `
select (retail.fn_hoy_lima() - 10)::text as hace10 \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.cuentas_dinero (nombre, tipo, cuenta_contable, saldo_inicial, saldo_desde)
  values ('Banco de la diferencia', 'banco', '104', 1000, retail.fn_hoy_lima() - 40) returning id as banco \\gset
insert into retail.cuentas_dinero (nombre, tipo, cuenta_contable, saldo_desde)
  values ('Tarjeta de la diferencia', 'tarjeta_credito', '451', retail.fn_hoy_lima() - 40) returning id as visa \\gset
select id as fuerte from retail.cuentas_dinero where ubicacion_id = :'tru' and tipo = 'caja_fuerte' \\gset
select id as cajon from retail.cuentas_dinero where ubicacion_id = :'tru' and tipo = 'cajon' \\gset
-- Sin saldos de arranque no hay Balance: uno mínimo de hace 30 días (el banco y su capital).
select retail.registrar_saldo_inicial(retail.fn_hoy_lima() - 30, '[{"cuenta":"104","monto":1000},{"cuenta":"50","monto":1000}]'::jsonb) as _arranque \\gset
`;
const BANCO = `(select id from retail.cuentas_dinero where nombre = 'Banco de la diferencia')`;
const VISA = `(select id from retail.cuentas_dinero where nombre = 'Tarjeta de la diferencia')`;
const CAJON = `(select id from retail.cuentas_dinero where tipo = 'cajon' and ubicacion_id = (select id from retail.ubicaciones where nombre = 'Tienda Trujillo'))`;

/** Las fotos que se comparan antes y después: saldos, Balance, flujo y la comprobación por dos caminos. */
const FOTO = (s) => `
create temp table bal_${s} as select * from retail.fn_balance_general(retail.fn_hoy_lima(), null);
create temp table sal_${s} as select * from retail.fn_cuentas_dinero_saldos();
`;

// ---------- Escena 1: anotar, y cómo se ve en todas partes ----------
{
  const r = correr(`
begin;
${cambiaA(FELIPE)}
${SEMILLA}
${FOTO("antes")}
select retail.registrar_movimiento_dinero('faltante_por_explicar', 123.45, :'banco', null, :'hace10', '  No sé qué fue este cargo ') as falta \\gset
select retail.registrar_movimiento_dinero('sobrante_por_explicar', 20, null, :'fuerte', :'hace10', 'Contamos 20 de más') as sobra \\gset
${FOTO("despues")}
select 'fila_faltante|' || concat_ws(',', tipo, monto, referencia, estado, ubicacion_id is null) from retail.movimientos_dinero where id = :'falta';
select 'fila_sobrante|' || (ubicacion_id = :'tru') from retail.movimientos_dinero where id = :'sobra';
select 'saldo_banco|' || (d.saldo - a.saldo) from sal_antes a join sal_despues d using (id) where a.id = :'banco';
select 'saldo_fuerte|' || (d.saldo - a.saldo) from sal_antes a join sal_despues d using (id) where a.id = :'fuerte';
select 'balance_1689|' || coalesce((select seccion || ',' || monto from bal_despues where cuenta = '1689'), 'nada');
select 'balance_4698|' || coalesce((select seccion || ',' || monto from bal_despues where cuenta = '4698'), 'nada');
-- Ni ganancia ni capital: el patrimonio no se mueve ni un céntimo.
select 'patrimonio_igual|' || ((select coalesce(sum(monto), 0) from bal_despues where seccion = 'patrimonio')
                              = (select coalesce(sum(monto), 0) from bal_antes where seccion = 'patrimonio'));
select 'balance_cuadra|' || ((select coalesce(sum(monto), 0) from bal_despues where seccion = 'activo')
                             - (select coalesce(sum(monto), 0) from bal_despues where seccion <> 'activo')
                           = (select coalesce(sum(monto), 0) from bal_antes where seccion = 'activo')
                             - (select coalesce(sum(monto), 0) from bal_antes where seccion <> 'activo'));
select 'diario|' || string_agg(x.cuenta || ':' || x.debe || '/' || x.haber, ' ' order by x.cuenta)
  from retail.fn_asientos(:'hace10', :'hace10', null) x where x.cuenta in ('1689', '4698');
select 'dos_caminos|' || string_agg(clave || ':' || diario || '=' || otro || ',' || estado, ' ' order by clave)
  from retail.fn_conciliacion_contable(retail.fn_hoy_lima()) where clave in ('1689', '4698');
select 'flujo|' || string_agg(x.categoria || ':' || x.monto, ' ' order by x.categoria)
  from retail.fn_flujo_lineas(:'hace10', :'hace10') x where x.categoria like '%por_explicar';
select 'lado|' || retail.fn_flujo_lado('faltante_por_explicar') || ',' || retail.fn_flujo_lado('sobrante_por_explicar');
select 'texto|' || retail.fn_texto_movimiento_dinero('faltante_por_explicar') || ' / ' || retail.fn_texto_movimiento_dinero('sobrante_por_explicar');
-- De aquí salen los avisos de la web: la lista de movimientos, con el motivo y quién la anotó.
select 'lista|' || string_agg(concat_ws(',', tipo, monto, coalesce(origen_nombre, destino_nombre) = 'Banco de la diferencia', referencia, registrado_por_nombre is not null), ';' order by tipo)
  from retail.fn_movimientos_dinero(null, 100000) where id in (:'falta', :'sobra');
-- El cierre del mes de esa fecha: avisa (no frena), y en la unidad de cada una.
select 'cierre|' || string_agg(concat_ws(',', alcance, c->>'ok', c->>'bloquea', c->'datos'->>'n'), ' ' order by alcance)
  from retail.fn_cierre_mes_estado(date_trunc('month', :'hace10'::date)::date) e, jsonb_array_elements(e.chequeos) c
 where c->>'clave' = 'dinero_por_explicar';
`);
  verificar("anotar", r, {
    fila_faltante: "faltante_por_explicar,123.45,No sé qué fue este cargo,vigente,t",
    fila_sobrante: "true",
    saldo_banco: "-123.45",
    saldo_fuerte: "20.00",
    balance_1689: "activo,123.45",
    balance_4698: "pasivo,20.00",
    patrimonio_igual: "true",
    balance_cuadra: "true",
    diario: "1689:123.45/0 4698:0/20.00",
    dos_caminos: "1689:123.45=123.45,ok 4698:20.00=20.00,ok",
    flujo: "faltante_por_explicar:-123.45 sobrante_por_explicar:20.00",
    lado: "ajuste,ajuste",
    texto: "Falta plata por explicar / Sobra plata por explicar",
    lista: "faltante_por_explicar,123.45,t,No sé qué fue este cargo,t;sobrante_por_explicar,20.00,f,Contamos 20 de más,t",
    cierre: "empresa,false,false,1 ubicacion,false,false,1",
  });
}

// ---------- Escena 2: lo que no se deja ----------
{
  const reg = (tipo, origen, destino, fecha, motivo) =>
    `perform retail.registrar_movimiento_dinero('${tipo}', 10, ${origen}, ${destino}, ${fecha}, ${motivo})`;
  const HOY = "retail.fn_hoy_lima()";
  const r = correr(`
begin;
${cambiaA(FELIPE)}
${SEMILLA}
${debeFallarCon("sin_motivo", reg("faltante_por_explicar", BANCO, "null", HOY, "'   '"), "P0001", "motivo_por_explicar")}
${debeFallarCon("en_un_cajon", reg("faltante_por_explicar", CAJON, "null", HOY, "'x'"), "P0001")}
${debeFallarCon("en_una_tarjeta", reg("faltante_por_explicar", VISA, "null", HOY, "'x'"), "P0001")}
${debeFallarCon("con_dos_cuentas", reg("faltante_por_explicar", BANCO, VISA, HOY, "'x'"), "23514")}
${debeFallarCon("antes_del_saldo", reg("sobrante_por_explicar", "null", BANCO, "retail.fn_hoy_lima() - 41", "'x'"), "P0001", "diferencia_antes_del_saldo")}
${debeFallarCon("antes_del_arranque", reg("sobrante_por_explicar", "null", BANCO, "retail.fn_hoy_lima() - 35", "'x'"), "P0001", "diferencia_antes_del_saldo")}
${debeFallarCon("directo_sin_motivo", `insert into retail.movimientos_dinero (tipo, monto, cuenta_origen_id, fecha, registrado_por) values ('faltante_por_explicar', 1, ${BANCO}, ${HOY}, retail.fn_actor_persona_id(true))`, "23514")}
select 'nada_quedo|' || count(*) from retail.movimientos_dinero where tipo like '%por_explicar';
insert into retail.rol_modulos (rol_id, modulo) values (retail.fn_rol_por_clave('integrante'), 'cuentas_dinero') on conflict do nothing;
${cambiaA(MICAELA)}
${debeFallarCon("no_lider", reg("faltante_por_explicar", BANCO, "null", HOY, "'x'"), "42501")}
`);
  verificar("no se deja", r, {
    sin_motivo: "ok",
    en_un_cajon: "ok",
    en_una_tarjeta: "ok",
    con_dos_cuentas: "ok",
    antes_del_saldo: "ok",
    antes_del_arranque: "ok",
    directo_sin_motivo: "ok",
    nada_quedo: "0",
    no_lider: "ok",
  });
}

// ---------- Escena 3: resolver, y quién la ve ----------
{
  const r = correr(`
begin;
${cambiaA(FELIPE)}
${SEMILLA}
select saldo as antes from retail.fn_cuentas_dinero_saldos() where id = :'banco' \\gset
select retail.registrar_movimiento_dinero('faltante_por_explicar', 50, :'banco', null, :'hace10', 'No cuadra con el banco') as falta \\gset
select retail.registrar_movimiento_dinero('faltante_por_explicar', 7, :'fuerte', null, :'hace10', 'Faltan 7 en la caja fuerte') as en_tienda \\gset
insert into retail.rol_modulos (rol_id, modulo) values (retail.fn_rol_por_clave('integrante'), 'cuentas_dinero') on conflict do nothing;
${cambiaA(MICAELA)}
select 'colaboradora_ve|' || coalesce(string_agg(monto::text || ':' || puede_anular, ',' order by monto), 'nada') from retail.fn_movimientos_dinero(null, 100000) where id in (:'falta', :'en_tienda');
${debeFallarCon("colaboradora_no_anula", "perform retail.anular_movimiento_dinero((select id from retail.movimientos_dinero where referencia = 'Faltan 7 en la caja fuerte'), 'x')", "42501")}
${cambiaA(FELIPE)}
select retail.anular_movimiento_dinero(:'falta', 'Era una comisión') is null as _a \\gset
select 'saldo_vuelve|' || (saldo = :'antes'::numeric) from retail.fn_cuentas_dinero_saldos() where id = :'banco';
select 'sale_de_lo_pendiente|' || estado || ',' || motivo_anulacion from retail.fn_movimientos_dinero(null, 100000) where id = :'falta';
select 'sale_del_diario|' || coalesce(sum(debe - haber), 0) from retail.fn_asientos(:'hace10', :'hace10', null) where cuenta = '1689';
`);
  verificar("resolver", r, {
    colaboradora_ve: "7.00:false",
    colaboradora_no_anula: "ok",
    saldo_vuelve: "true",
    sale_de_lo_pendiente: "anulado,Era una comisión",
    sale_del_diario: "7.00",
  });
}

// ---------- Escena 4: el cuadre con el banco ----------
// El saldo anotado hoy se congela (ADR-0652), pero dejar la diferencia «por explicar» no es algo que pasó después: cuadra ese mismo cuadre.
{
  const HOY = "retail.fn_hoy_lima()";
  const CUADRE = `select concat_ws(',', (j->'conciliacion'->>'diferencia')::numeric = 0, round((j->'conciliacion'->>'diferencia')::numeric, 2), round(coalesce((j->'conciliacion'->>'despues')::numeric, 0), 2), round((j->'por_explicar'->>'falta')::numeric, 2), round((j->'por_explicar'->>'sobra')::numeric, 2)) from (select retail.fn_conciliacion(:'banco') as j) x`;
  const r = correr(`
begin;
${cambiaA(FELIPE)}
${SEMILLA}
-- Una dejada ANTES de anotar el saldo no se cuenta dos veces.
select retail.registrar_movimiento_dinero('sobrante_por_explicar', 15, null, :'banco', ${HOY}, 'Sobran 15') as _s \\gset
select retail.registrar_conciliacion(:'banco', ${HOY}, 975) as _c \\gset
select 'al_anotar|' || (${CUADRE});
select retail.registrar_movimiento_dinero('faltante_por_explicar', 40, :'banco', null, ${HOY}, 'El banco dice menos') as falta \\gset
select 'al_dejarla|' || (${CUADRE});
select 'en_la_lista|' || round(ultima_diferencia, 2) from retail.fn_conciliacion_cuentas() where id = :'banco';
-- Lo que de verdad pasa después sigue fuera del cuadre, como antes.
select retail.registrar_movimiento_dinero('aporte', 30, null, :'banco', ${HOY}, 'Aporte de la tarde') as _r \\gset
select 'otro_despues|' || (${CUADRE});
select retail.anular_movimiento_dinero(:'falta', 'Era otra cosa') is null as _a \\gset
select 'al_anular|' || (${CUADRE});
`);
  verificar("cuadre", r, {
    al_anotar: "f,-40.00,0.00,0.00,15.00",
    al_dejarla: "t,0.00,0.00,40.00,15.00",
    en_la_lista: "0.00",
    otro_despues: "t,0.00,30.00,40.00,15.00",
    al_anular: "f,-40.00,30.00,0.00,15.00",
  });
}

// ---------- Escena 5: pegar dos veces ----------
{
  const FUNCIONES = [
    "retail.fn_movimientos_dinero_validar()",
    "retail.registrar_movimiento_dinero(text, numeric, uuid, uuid, date, text, numeric, uuid, uuid, uuid)",
    "retail.fn_texto_movimiento_dinero(text)",
    "retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])",
    "retail.fn_bal_otro_camino(date)",
    "retail.fn_conciliacion_contable(date)",
    "retail.fn_flujo_lineas_de(date, date, retail.dinero_libro_armado)",
    "retail.fn_flujo_lado(text)",
    "retail.fn_cierre_mes_estado(date)",
    "retail.registrar_conciliacion(uuid, date, numeric, text)",
    "retail.fn_conciliacion(uuid, date)",
    "retail.fn_conciliacion_cuentas()",
    "retail.fn_por_explicar_del_dia(uuid, date)",
  ];
  const huella = `select md5(string_agg(pg_get_functiondef(f::regprocedure), '' order by f)) from unnest(array[${FUNCIONES.map((f) => `'${f}'`).join(",")}]) f`;
  const r = correr(`
begin;
${MIGRACION}
select (${huella}) as h1 \\gset
${MIGRACION}
select 'misma_huella|' || ((${huella}) = :'h1');
select 'una_vez|' || (length(d) - length(replace(d, 'dinero_por_explicar', ''))) / length('dinero_por_explicar')
  from pg_get_functiondef('retail.fn_cierre_mes_estado(date)'::regprocedure) d;
`);
  verificar("pegar dos veces", r, { misma_huella: "true", una_vez: "1" });
}

console.log(`\n${casos - fallos} de ${casos} · contenedor: ${CONTENEDOR}`);
process.exit(fallos ? 1 : 0);
