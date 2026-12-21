#!/usr/bin/env node
/**
 * Prueba de `20261215000000_mis_compras_fecha_del_papel.sql`: elegir el día en que se compró al anotar en «Mis compras».
 *
 * LO QUE VIGILA. Que sin fecha todo quede como siempre (hoy); que con fecha el papel, las órdenes que salen de él y, al completarlo, la compra
 * y su pago en los libros lleven ESE día; que no se acepte una fecha futura ni de hace más de un año, ni de un mes cerrado, ni anterior al saldo
 * inicial de su plata cuando la compra sale de ella; que un reintento con otra fecha diga «ya se guardó» y el mismo devuelva lo que quedó; y que
 * no quede más de una firma de cada función.
 *
 * CÓMO. Cada caso corre en su transacción con ROLLBACK (nada queda escrito). Carga la migración dos veces (es re-pegable). Las fechas son
 * relativas a hoy en Lima: ninguna caduca. Compra Sandra, la líder de la semilla, con su ronda abierta.
 *
 * USO
 *   pnpm pruebas:mis-compras-fecha-del-papel                                     → contra el Postgres local (supabase_db_cayla-retail)
 *   node scripts/pruebas/mis_compras_fecha_del_papel.mjs --contenedor <otro>     → otro stack
 *   node scripts/pruebas/mis_compras_fecha_del_papel.mjs --ver                   → imprime lo obtenido de cada caso
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PRENDAS_DE_COMPRA } from "./_prendas_de_compra.mjs";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", process.env.RETAIL_CONTENEDOR_PG || "supabase_db_cayla-retail");
const VER_TODO = process.argv.includes("--ver");
const MIGRACION = readFileSync(join(RAIZ, "supabase/migrations/20261215000000_mis_compras_fecha_del_papel.sql"), "utf8").replace(
  /^set lock_timeout.*$/gm,
  "",
);

const SANDRA = "22222222-2222-4222-8222-000000000005"; // líder: compra en Gamarra
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: completa el papel (nadie completa el suyo)

function psql(sql) {
  return execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"], {
    input: sql,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}
const como = (auth, clave = null) =>
  `reset role;\nset local request.jwt.claim.sub = '${auth}';\nset local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';\n` +
  `select set_config('request.headers', '${JSON.stringify(clave ? { "x-responsable-omitido": clave } : {})}', true) \\g /dev/null\nset local role authenticated;\n`;

// Las dos puertas, «OK» o el error con su pista, como los ve la pantalla. `dias` es cuántos días antes de hoy (null = sin fecha).
const ATRAPA = `
create function pg_temp.dia(p_dias integer) returns date language sql stable as $f$ select case when p_dias is null then null else retail.fn_hoy_lima() - p_dias end $f$;
create function pg_temp.apunta(p_id uuid, p_dias integer, p_pagado numeric default 360, p_sticker integer default 900412)
returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.apuntar_bolsas(p_id, current_setting('t.prov')::uuid, null, 'boleta', 360, null, p_pagado, case when p_pagado > 0 then 'yape' end,
    jsonb_build_array(jsonb_build_object('destino_id', current_setting('t.tru')::uuid, 'prendas', 24, 'monto', 360, 'sticker', p_sticker)), pg_temp.dia(p_dias));
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
create function pg_temp.registra(p_id uuid, p_dias integer, p_pagado numeric default 200)
returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.registrar_compra_rapida(p_id, current_setting('t.prov')::uuid, 'boleta', 200, null,
    jsonb_build_array(jsonb_build_object('destino_id', current_setting('t.tru')::uuid, 'producto_id', current_setting('t.prenda')::uuid, 'cantidad', 10, 'costo', 20, 'precio_venta', 45)),
    p_pagado, case when p_pagado > 0 then 'yape' end, 'B001', '123', pg_temp.dia(p_dias));
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end $f$;
grant execute on function pg_temp.dia(integer), pg_temp.apunta(uuid, integer, numeric, integer), pg_temp.registra(uuid, integer, numeric) to authenticated;`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
${MIGRACION}
${MIGRACION}
set local search_path = retail, public, extensions;
${ATRAPA}
insert into retail.compra_rondas (persona_id, abierta_por)
select distinct c.persona_id, c.persona_id from retail.colaboradores c
 where not exists (select 1 from retail.compra_rondas r where r.persona_id = c.persona_id and r.cerrada_en is null);
${PRENDAS_DE_COMPRA}
select id as prenda from retail.productos where referencia = 'Zz Compra A' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as sandra from public.personas where auth_user_id = '${SANDRA}' \\gset
select set_config('t.prov', :'prov', true), set_config('t.tru', :'tru', true), set_config('t.prenda', :'prenda', true), set_config('t.sandra', :'sandra', true) \\g /dev/null
`;

const ID1 = "bbbbbbbb-0000-4000-8000-000000000001";
const ID2 = "bbbbbbbb-0000-4000-8000-000000000002";

const papel = (id) => `reset role;\nselect 'fecha=' || (retail.fn_hoy_lima() - c.fecha) || '|monto=' || c.monto from retail.compra_papeles c where c.id = '${id}';`;

const CASOS = [
  {
    nombre: "F1 · sin fecha (una pantalla de antes): el papel es de hoy, por las dos puertas",
    sql: `${como(SANDRA, "compra_rapida")}
select pg_temp.apunta('${ID1}', null) ->> 'hint';
select pg_temp.registra('${ID2}', null) ->> 'hint';
${papel(ID1)}
${papel(ID2)}
select 'ordenes_hoy=' || count(*) from retail.ordenes_compra o where o.papel_id = '${ID2}' and o.fecha_emision = retail.fn_hoy_lima();`,
    espera: (s) => s.includes("fecha=0|monto=360.00") && s.includes("fecha=0|monto=200.00") && s.includes("ordenes_hoy=1"),
  },
  {
    nombre: "F2 · con fecha de hace 16 días: papel y orden llevan ese día, y la ronda es la abierta",
    sql: `${como(SANDRA, "compra_rapida")}
select pg_temp.apunta('${ID1}', 16) ->> 'hint';
select pg_temp.registra('${ID2}', 16) ->> 'hint';
${papel(ID1)}
${papel(ID2)}
select 'ordenes=' || count(*) from retail.ordenes_compra o where o.papel_id = '${ID2}' and o.fecha_emision = retail.fn_hoy_lima() - 16;
select 'en_ronda=' || count(*) from retail.compra_papeles c join retail.compra_rondas r on r.id = c.ronda_id and r.cerrada_en is null where c.id in ('${ID1}', '${ID2}');`,
    espera: (s) => s.includes("fecha=16|monto=360.00") && s.includes("fecha=16|monto=200.00") && s.includes("ordenes=1") && s.includes("en_ronda=2"),
  },
  {
    nombre: "F3 · de mañana: rechazado en las dos puertas, y no queda nada",
    sql: `${como(SANDRA, "compra_rapida")}
select pg_temp.apunta('${ID1}', -1) ->> 'hint';
select pg_temp.registra('${ID2}', -1) ->> 'hint';
reset role;
select 'papeles=' || count(*) from retail.compra_papeles where id in ('${ID1}', '${ID2}');`,
    espera: (s) => s.split("papel_fecha_futura").length === 3 && s.includes("papeles=0"),
  },
  {
    nombre: "F4 · de hace más de un año: casi seguro el año mal escrito",
    sql: `${como(SANDRA, "compra_rapida")}
select pg_temp.apunta('${ID1}', 400) ->> 'hint';`,
    espera: (s) => s.includes("papel_fecha_vieja"),
  },
  {
    nombre: "F5 · un mes cerrado (la empresa o la tienda): no se anota ahí; con hoy, sí",
    sql: `reset role;
insert into retail.periodos (mes, alcance, ubicacion_id, estado, cierre_id)
values ((date_trunc('month', retail.fn_hoy_lima()) - interval '1 month')::date, 'ubicacion', current_setting('t.tru')::uuid, 'cerrado', gen_random_uuid());
${como(SANDRA, "compra_rapida")}
select pg_temp.apunta('${ID1}', (retail.fn_hoy_lima() - (date_trunc('month', retail.fn_hoy_lima()) - interval '1 day')::date)) ->> 'hint';
select pg_temp.registra('${ID2}', (retail.fn_hoy_lima() - (date_trunc('month', retail.fn_hoy_lima()) - interval '1 day')::date)) ->> 'hint';
select pg_temp.apunta('${ID1}', (retail.fn_hoy_lima() - (date_trunc('month', retail.fn_hoy_lima()) - interval '1 day')::date)) ->> 'msg';
select 'hoy=' || (pg_temp.apunta('${ID1}', 0) ->> 'papel_id');`,
    // El aviso no puede mandar a anotarla con la fecha de este mes.
    espera: (s) => s.split("periodo_cerrado").length === 3 && s.includes("para anotar esta compra") && !s.includes("registra con fecha de") && s.includes(`hoy=${ID1}`),
  },
  {
    nombre: "F6 · antes del saldo inicial de su plata: pagando de ella, no; pagando Compras, sí",
    sql: `reset role;
insert into retail.cuentas_dinero (nombre, tipo, cuenta_contable, persona_id, saldo_inicial, saldo_desde)
values ('Fondo de prueba', 'fondo', '1413', current_setting('t.sandra')::uuid, 500, retail.fn_hoy_lima() - 5);
${como(SANDRA, "compra_rapida")}
select pg_temp.apunta('${ID1}', 16) ->> 'hint';
select 'compras_paga=' || coalesce(pg_temp.apunta('${ID1}', 16, 0) ->> 'papel_id', 'no');
select 'desde=' || coalesce(pg_temp.apunta('${ID2}', 5, 360, 900413) ->> 'hint', 'anotada');`,
    espera: (s) => s.includes("papel_antes_del_saldo") && s.includes(`compras_paga=${ID1}`) && !s.includes("compras_paga=no") && s.includes("desde=anotada"),
  },
  {
    nombre: "F7 · reintento: la misma fecha (o sin ella) devuelve lo que quedó; otra fecha dice que ya se guardó, por las dos puertas",
    sql: `${como(SANDRA, "compra_rapida")}
select pg_temp.apunta('${ID1}', 16) \\g /dev/null
select pg_temp.registra('${ID2}', 16) \\g /dev/null
select 'igual=' || (pg_temp.apunta('${ID1}', 16) ->> 'papel_id');
select 'igual_reg=' || (pg_temp.registra('${ID2}', 16) ->> 'papel_id');
select 'sin=' || (pg_temp.apunta('${ID1}', null) ->> 'papel_id');
select 'otra=' || (pg_temp.apunta('${ID1}', 10) ->> 'hint');
select 'otra_reg=' || (pg_temp.registra('${ID2}', 10) ->> 'hint');
reset role;
select 'papeles=' || count(*) || '|ordenes=' || (select count(*) from retail.ordenes_compra where papel_id = '${ID2}') from retail.compra_papeles where id in ('${ID1}', '${ID2}');`,
    espera: (s) =>
      s.includes(`igual=${ID1}`) && s.includes(`igual_reg=${ID2}`) && s.includes(`sin=${ID1}`) && s.includes("otra=compra_rapida_otros_datos") &&
      s.includes("otra_reg=compra_rapida_otros_datos") && s.includes("papeles=2|ordenes=1"),
  },
  {
    nombre: "F8 · al llegar la mercadería el papel pasa solo, y la compra y su pago en los libros llevan la fecha del papel",
    sql: `${como(SANDRA, "compra_rapida")}
select pg_temp.registra('${ID2}', 16) \\g /dev/null
${como(SANDRA, "compra_mandar")}
select retail.mandar_compras_a_tienda(current_setting('t.tru')::uuid, 1, gen_random_uuid()) ->> 'despacho_id' as envio \\gset
reset role;
select version as v_envio from retail.despachos where id = :'envio' \\gset
select id as di from retail.despacho_items where despacho_id = :'envio' \\gset
select id as variante from retail.variantes where producto_id = current_setting('t.prenda')::uuid order by sku limit 1 \\gset
${como(FELIPE)}
select (retail.abrir_despacho(:'envio', :v_envio) ->> 'version')::int as v_envio \\gset
select retail.recibir_despacho(:'envio', :v_envio, jsonb_build_array(jsonb_build_object('despacho_item_id', :'di', 'costo_unitario', null::numeric,
  'confirma_costo', true, 'faltante_causa', null::text, 'sobrante_causa', null::text,
  'variantes', jsonb_build_array(jsonb_build_object('variante_id', :'variante', 'cantidad', 10, 'danadas', 0, 'danada_solucion', null::text)))),
  '[]'::jsonb, null, gen_random_uuid()) \\g /dev/null
reset role;
select 'papel=' || estado || '|' || coalesce(pasa_sola_error, '') from retail.compra_papeles where id = '${ID2}';
select 'compra=' || (retail.fn_hoy_lima() - c.fecha_emision) from retail.compras c where c.token_cliente::text = '${ID2}';
select 'pago=' || (retail.fn_hoy_lima() - p.fecha) || '|' || p.monto from retail.compra_pagos p join retail.compras c on c.id = p.compra_id where c.token_cliente::text = '${ID2}';`,
    espera: (s) => s.includes("papel=completado|") && s.includes("compra=16") && s.includes("pago=16|200.00"),
  },
  {
    nombre: "F9 · una sola firma de cada función, y anon no las ejecuta",
    sql: `reset role;
select 'firmas=' || count(*) from pg_proc where pronamespace = 'retail'::regnamespace and proname in ('apuntar_bolsas', 'registrar_compra_rapida');
select 'anon=' || bool_or(has_function_privilege('anon', p.oid, 'execute'))::text || '|auth=' || bool_and(has_function_privilege('authenticated', p.oid, 'execute'))::text
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in ('apuntar_bolsas', 'registrar_compra_rapida');
select 'internas=' || bool_or(has_function_privilege('authenticated', p.oid, 'execute'))::text
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_exigir_fecha_del_papel', 'fn_cerrar_fecha_del_papel', 'fn_compra_papel_fecha_elegida', 'fn_orden_fecha_del_papel');`,
    espera: (s) => s.includes("firmas=2") && s.includes("anon=false|auth=true") && s.includes("internas=false"),
  },
];

let fallas = 0;
for (const caso of CASOS) {
  let salida;
  try {
    salida = psql(`${PRELUDIO}\n${caso.sql}\nrollback;`);
  } catch (e) {
    salida = `${e.stdout ?? ""}${e.stderr ?? ""}`;
  }
  const ok = caso.espera(salida);
  if (!ok) fallas++;
  console.log(`${ok ? "✓" : "✗"} ${caso.nombre}`);
  if (!ok || VER_TODO) console.log(salida.trim().split("\n").map((l) => `    ${l}`).join("\n"));
}
console.log(fallas ? `\n${fallas} de ${CASOS.length} casos fallaron.` : `\nLos ${CASOS.length} casos pasan.`);
process.exit(fallas ? 1 : 0);
