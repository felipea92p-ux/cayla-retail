#!/usr/bin/env node
/**
 * Prueba de `20261128171000_compras_por_bolsa_apuntar.sql` (ADR-0721, actividad 1): apuntar una compra por bolsas.
 *
 * LO QUE VIGILA. Que «Apuntar una bolsa» guarde el papel de siempre (con cuánto se pagó y cómo) y sus bolsas, una por tienda, con su sticker;
 * que un doble toque no la duplique; que un sticker no se repita entre bolsas vigentes; que las bolsas sumen el total del ticket; que lo
 * pagado vaya de 0 al total y pida cómo se pagó; que una tienda vaya una sola vez; que «Mis compras» vea las bolsas de cada papel; y que nadie
 * lea ni escriba la tabla de bolsas por fuera de sus funciones.
 *
 * CÓMO. Cada caso corre en su transacción con ROLLBACK (nada queda escrito). Carga la migración dos veces (es re-pegable). Compra Sandra, la
 * líder de la semilla, con su ronda abierta, como en `compra_sin_marca_pasa_al_libro.mjs`.
 *
 * USO
 *   pnpm pruebas:compras-por-bolsa-apuntar                                       → contra el Postgres local (supabase_db_cayla-retail)
 *   node scripts/pruebas/compras_por_bolsa_apuntar.mjs --contenedor <otro>       → otro stack
 *   node scripts/pruebas/compras_por_bolsa_apuntar.mjs --ver                     → imprime lo obtenido de cada caso
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", process.env.RETAIL_CONTENEDOR_PG || "supabase_db_cayla-retail");
const VER_TODO = process.argv.includes("--ver");
const MIGRACION = readFileSync(join(RAIZ, "supabase/migrations/20261128171000_compras_por_bolsa_apuntar.sql"), "utf8").replace(/^set lock_timeout.*$/gm, "");
// Antes de pegar la versión de nueve datos hay que quitar la de diez (la fecha del papel, 20261215000000), o quedarían dos firmas.
const REBOBINAR_BOLSAS = readFileSync(join(RAIZ, "scripts/pruebas/rebobinar_apuntar_bolsas.sql"), "utf8");

const SANDRA = "22222222-2222-4222-8222-000000000005"; // líder: compra en Gamarra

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

// «OK» o el error con su pista, como lo ve la pantalla.
const ATRAPA = `
create function pg_temp.apunta(p_id uuid, p_prov uuid, p_marca uuid, p_tipo text, p_monto numeric, p_foto text, p_pagado numeric, p_medio text, p_bolsas jsonb)
returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.apuntar_bolsas(p_id, p_prov, p_marca, p_tipo, p_monto, p_foto, p_pagado, p_medio, p_bolsas);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end;
$f$;
grant execute on function pg_temp.apunta(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb) to authenticated;`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
${REBOBINAR_BOLSAS}
${MIGRACION}
${MIGRACION}
set local search_path = retail, public, extensions;
${ATRAPA}
insert into retail.compra_rondas (persona_id, abierta_por)
select distinct c.persona_id, c.persona_id from retail.colaboradores c
 where not exists (select 1 from retail.compra_rondas r where r.persona_id = c.persona_id and r.cerrada_en is null);
insert into retail.proveedores (nombre) values ('Textiles Bolsa Prueba') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Kero Bolsa Prueba') returning id as marca \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select set_config('t.prov', :'prov', true), set_config('t.marca', :'marca', true), set_config('t.tru', :'tru', true), set_config('t.lim', :'lim', true) \\g /dev/null
`;

const BOLSA = (destino, prendas, monto, sticker) =>
  `jsonb_build_object('destino_id', current_setting('${destino}')::uuid, 'prendas', ${prendas}, 'monto', ${monto}, 'sticker', ${sticker})`;
const APUNTA = (id, { monto = 360, pagado = 360, medio = "'yape'", bolsas = [BOLSA("t.tru", 24, 360, 900412)] } = {}) =>
  `pg_temp.apunta('${id}', current_setting('t.prov')::uuid, current_setting('t.marca')::uuid, 'boleta', ${monto}, null, ${pagado}, ${medio}, jsonb_build_array(${bolsas.join(", ")}))`;

const ID1 = "aaaaaaaa-0000-4000-8000-000000000001";
const ID2 = "aaaaaaaa-0000-4000-8000-000000000002";

const CASOS = [
  {
    nombre: "B1 · una bolsa a Trujillo, pagada toda con Yape: el papel y su bolsa",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)} ->> 'papel_id';
reset role;
select c.monto || '|' || c.pagado || '|' || c.medio_pago || '|' || (c.ronda_id is not null) from retail.compra_papeles c where c.id = '${ID1}';
select b.sticker || '|' || b.prendas || '|' || b.monto || '|' || (b.despacho_id is null) from retail.compra_bolsas b where b.papel_id = '${ID1}';`,
    espera: (s) => s.includes(ID1) && s.includes("360.00|360.00|yape|t") && s.includes("900412|24|360.00|t"),
  },
  {
    nombre: "B2 · el mismo papel otra vez (doble toque): no se duplica",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)} \\g /dev/null
select ${APUNTA(ID1)} -> 'bolsas' -> 0 ->> 'sticker';
reset role;
select 'papeles=' || count(*) from retail.compra_papeles where id = '${ID1}';
select 'bolsas=' || count(*) from retail.compra_bolsas where papel_id = '${ID1}';`,
    espera: (s) => s.includes("900412") && s.includes("papeles=1") && s.includes("bolsas=1"),
  },
  {
    nombre: "B3 · el mismo papel con otros datos: lo dice",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)} \\g /dev/null
select ${APUNTA(ID1, { monto: 300, pagado: 300, bolsas: [BOLSA("t.tru", 24, 300, 900412)] })} ->> 'hint';`,
    espera: (s) => s.includes("compra_rapida_otros_datos"),
  },
  {
    nombre: "B4 · un sticker que ya está en otra bolsa vigente: lo rechaza y dice de quién es",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)} \\g /dev/null
select ${APUNTA(ID2)} ->> 'hint', ${APUNTA(ID2)} ->> 'msg';`,
    espera: (s) => s.includes("bolsa_sticker_repetido") && s.includes("900412") && s.includes("Kero Bolsa Prueba"),
  },
  {
    nombre: "B5 · las bolsas no suman el ticket: lo rechaza",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1, { bolsas: [BOLSA("t.tru", 12, 120, 900501), BOLSA("t.lim", 12, 200, 900502)] })} ->> 'hint';`,
    espera: (s) => s.includes("bolsa_suma_monto"),
  },
  {
    nombre: "B5b · una bolsa con prendas a S/ 0 (la otra lleva todo el ticket): lo rechaza (caos semilla 721)",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1, { bolsas: [BOLSA("t.tru", 12, 360, 900501), BOLSA("t.lim", 12, 0, 900502)] })} ->> 'hint';`,
    espera: (s) => s.includes("bolsa_monto"),
  },
  {
    nombre: "B6 · la misma tienda dos veces: lo rechaza",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1, { bolsas: [BOLSA("t.tru", 12, 180, 900501), BOLSA("t.tru", 12, 180, 900502)] })} ->> 'hint';`,
    espera: (s) => s.includes("bolsa_tienda_repetida"),
  },
  {
    nombre: "B7 · pagó una parte sin decir cómo: lo pide; diciendo cómo, queda lo pendiente para Compras",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1, { pagado: 200, medio: "null" })} ->> 'hint';
select ${APUNTA(ID2, { pagado: 200, medio: "'efectivo'", bolsas: [BOLSA("t.tru", 24, 360, 900777)] })} \\g /dev/null
reset role;
select 'pagado=' || c.pagado || '|' || c.medio_pago from retail.compra_papeles c where c.id = '${ID2}';`,
    espera: (s) => s.includes("compra_rapida_medio") && s.includes("pagado=200.00|efectivo"),
  },
  {
    nombre: "B8 · dos tiendas, 12 y 12, S/ 120 y S/ 240: dos bolsas con su sticker",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1, { bolsas: [BOLSA("t.tru", 12, 120, 900501), BOLSA("t.lim", 12, 240, 900502)] })} \\g /dev/null
reset role;
select string_agg(b.sticker || ':' || b.prendas || ':' || b.monto, ',' order by b.sticker) from retail.compra_bolsas b where b.papel_id = '${ID1}';`,
    espera: (s) => s.includes("900501:12:120.00,900502:12:240.00"),
  },
  {
    nombre: "B9 · «Mis compras» ve las bolsas del papel, con su tienda y sin envío todavía",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)} \\g /dev/null
select (select c -> 'bolsas' -> 0 ->> 'tienda') || '|' || (select c -> 'bolsas' -> 0 ->> 'sticker') || '|' || coalesce(c -> 'bolsas' -> 0 ->> 'envio', 'sin envio')
  from jsonb_array_elements(retail.fn_mi_plata_compras() -> 'compras') c where c ->> 'id' = '${ID1}';`,
    espera: (s) => s.includes("Tienda Trujillo|900412|sin envio"),
  },
  {
    nombre: "B10 · nadie lee ni escribe las bolsas por fuera de sus funciones",
    sql: `reset role;
select 'leer=' || has_table_privilege('authenticated', 'retail.compra_bolsas', 'select') || '|escribir=' || has_table_privilege('authenticated', 'retail.compra_bolsas', 'insert')
  || '|anon=' || has_table_privilege('anon', 'retail.compra_bolsas', 'select') || '|rls=' || (select relrowsecurity from pg_class where oid = 'retail.compra_bolsas'::regclass);`,
    espera: (s) => s.includes("leer=false|escribir=false|anon=false|rls=true"),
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
