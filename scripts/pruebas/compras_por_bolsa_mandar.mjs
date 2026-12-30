#!/usr/bin/env node
/**
 * Prueba de `20261128172000_compras_por_bolsa_mandar.sql` (ADR-0721, actividad 3): mandar los fardos con sus bolsas.
 *
 * LO QUE VIGILA. Que «Mandar a la tienda» lleve las bolsas que todavía no salen: un fardo de solo bolsas nace «sin aviso» (Recibir lo cuenta
 * como hoy) con el proveedor puesto si es uno solo; un reintento devuelve el mismo envío; sin nada que mandar lo dice; con líneas de una compra de
 * antes sale como envío con aviso y la bolsa va en él; y Mis compras y Mis envíos cuentan las bolsas.
 *
 * CÓMO. Cada caso corre en su transacción con ROLLBACK (nada queda escrito). Carga la migración dos veces (es re-pegable). Compra Sandra, la
 * líder de la semilla, con su ronda abierta, como en `compra_sin_marca_pasa_al_libro.mjs`.
 *
 * USO
 *   pnpm pruebas:compras-por-bolsa-mandar                                       → contra el Postgres local (supabase_db_cayla-retail)
 *   node scripts/pruebas/compras_por_bolsa_mandar.mjs --contenedor <otro>       → otro stack
 *   node scripts/pruebas/compras_por_bolsa_mandar.mjs --ver                     → imprime lo obtenido de cada caso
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
const leer = (f) => readFileSync(join(RAIZ, "supabase/migrations", f), "utf8").replace(/^set lock_timeout.*$/gm, "");
const MIGRACION = leer("20261128171000_compras_por_bolsa_apuntar.sql") + "\n" + leer("20261128172000_compras_por_bolsa_mandar.sql");
// Antes de pegar la versión de nueve datos hay que quitar la de diez (la fecha del papel, 20261215000000), o quedarían dos firmas.
const REBOBINAR_BOLSAS = readFileSync(join(RAIZ, "scripts/pruebas/rebobinar_apuntar_bolsas.sql"), "utf8");
// Y «Mis envíos» sin las bolsas de los envíos anulados (20261230022000), o el reemplazo de esta migración no encuentra lo suyo.
const REBOBINAR_ENVIOS = readFileSync(join(RAIZ, "scripts/pruebas/rebobinar_envios_anulados.sql"), "utf8");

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
grant execute on function pg_temp.apunta(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb) to authenticated;
create function pg_temp.manda(p_destino uuid, p_bultos integer, p_token uuid)
returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return retail.mandar_compras_a_tienda(p_destino, p_bultos, p_token);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end;
$f$;
grant execute on function pg_temp.manda(uuid, integer, uuid) to authenticated;`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
${REBOBINAR_BOLSAS}
${REBOBINAR_ENVIOS}
${MIGRACION}
${MIGRACION}
set local search_path = retail, public, extensions;
${ATRAPA}
insert into retail.compra_rondas (persona_id, abierta_por)
select distinct c.persona_id, c.persona_id from retail.colaboradores c
 where not exists (select 1 from retail.compra_rondas r where r.persona_id = c.persona_id and r.cerrada_en is null);
insert into retail.proveedores (nombre) values ('Textiles Bolsa Prueba') returning id as prov \\gset
insert into retail.proveedores (nombre) values ('Confecciones Bolsa Prueba') returning id as prov2 \\gset
insert into retail.marcas (nombre) values ('Kero Bolsa Prueba') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Polos Bolsa Prueba', 'accesorios') returning id as cat \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select set_config('t.prov2', :'prov2', true), set_config('t.cat', :'cat', true),
       set_config('t.prov', :'prov', true), set_config('t.marca', :'marca', true), set_config('t.tru', :'tru', true), set_config('t.lim', :'lim', true) \\g /dev/null
`;

const BOLSA = (destino, prendas, monto, sticker) =>
  `jsonb_build_object('destino_id', current_setting('${destino}')::uuid, 'prendas', ${prendas}, 'monto', ${monto}, 'sticker', ${sticker})`;
const APUNTA = (id, { monto = 360, pagado = 360, medio = "'yape'", bolsas = [BOLSA("t.tru", 24, 360, 900412)] } = {}) =>
  `pg_temp.apunta('${id}', current_setting('t.prov')::uuid, current_setting('t.marca')::uuid, 'boleta', ${monto}, null, ${pagado}, ${medio}, jsonb_build_array(${bolsas.join(", ")}))`;


const ID1 = "bbbbbbbb-0000-4000-8000-000000000001";
const ID2 = "bbbbbbbb-0000-4000-8000-000000000002";
const T1 = "cccccccc-0000-4000-8000-000000000001";
const MANDA = (token) => `pg_temp.manda(current_setting('t.tru')::uuid, 2, '${token}')`;
const CON_PROV = (id, prov, sticker) =>
  `pg_temp.apunta('${id}', current_setting('${prov}')::uuid, null, 'boleta', 100, null, 0, null, jsonb_build_array(${BOLSA("t.tru", 10, 100, sticker)}))`;

const CASOS = [
  {
    nombre: "M1 · solo bolsas: el fardo nace «sin aviso», con su proveedor, y la bolsa queda en él",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)};
${como(SANDRA, "compra_mandar")}
select 'unidades=' || (${MANDA(T1)} ->> 'unidades');
reset role;
select 'estado=' || d.estado || '|sin_aviso=' || (s.despacho_id is not null) || '|prov=' || (s.proveedor_id = current_setting('t.prov')::uuid) || '|bultos=' || d.bultos
  from retail.despachos d left join retail.despachos_sin_aviso s on s.despacho_id = d.id where d.token_cliente = '${T1}';
select 'ligada=' || (b.despacho_id = (select id from retail.despachos where token_cliente = '${T1}')) from retail.compra_bolsas b where b.papel_id = '${ID1}';`,
    espera: (s) => s.includes("unidades=24") && s.includes("estado=en_camino|sin_aviso=true|prov=true|bultos=2") && s.includes("ligada=true"),
  },
  {
    nombre: "M2 · el mismo toque otra vez devuelve el mismo fardo; sin nada más que mandar, lo dice",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)};
${como(SANDRA, "compra_mandar")}
select ${MANDA(T1)} \\g /dev/null
select 'repite=' || (${MANDA(T1)} ->> 'numero' is not null);
select 'otro=' || coalesce(${MANDA("cccccccc-0000-4000-8000-000000000009")} ->> 'hint', 'salio');
reset role;
select 'fardos=' || count(*) from retail.despachos where token_cliente = '${T1}';`,
    espera: (s) => s.includes("repite=true") && s.includes("otro=compra_mandar_nada") && s.includes("fardos=1"),
  },
  {
    nombre: "M3 · bolsas de dos proveedores: el fardo «sin aviso» va sin proveedor (se elige por marca al cerrar)",
    sql: `${como(SANDRA, "compra_rapida")}
select ${CON_PROV(ID1, "t.prov", 900801)} \\g /dev/null
select ${CON_PROV(ID2, "t.prov2", 900802)} \\g /dev/null
${como(SANDRA, "compra_mandar")}
select ${MANDA(T1)} ->> 'unidades';
reset role;
select 'prov_nulo=' || (s.proveedor_id is null) from retail.despachos d join retail.despachos_sin_aviso s on s.despacho_id = d.id where d.token_cliente = '${T1}';
select 'ligadas=' || count(*) from retail.compra_bolsas b join retail.despachos d on d.id = b.despacho_id where d.token_cliente = '${T1}';`,
    espera: (s) => s.includes("\n20") && s.includes("prov_nulo=true") && s.includes("ligadas=2"),
  },
  {
    nombre: "M4 · una compra de antes (prenda por prenda) y una bolsa: sale con aviso, con sus líneas, y la bolsa va en él",
    sql: `${como(SANDRA, "compra_rapida")}
select retail.registrar_compra_rapida('${ID2}', current_setting('t.prov2')::uuid, 'nota_venta', 50, null, jsonb_build_array(
  jsonb_build_object('descripcion', 'Polo de antes', 'categoria_id', current_setting('t.cat')::uuid, 'marca_id', null::uuid, 'cantidad', 5, 'costo', 10,
                     'destino_id', current_setting('t.tru')::uuid))) \\g /dev/null
select ${APUNTA(ID1)};
${como(SANDRA, "compra_mandar")}
select 'unidades=' || (${MANDA(T1)} ->> 'unidades');
reset role;
select 'sin_aviso=' || exists (select 1 from retail.despachos_sin_aviso s join retail.despachos d on d.id = s.despacho_id where d.token_cliente = '${T1}')
    || '|lineas=' || (select count(*) from retail.despacho_items di join retail.despachos d on d.id = di.despacho_id where d.token_cliente = '${T1}')
    || '|bolsa=' || (select count(*) from retail.compra_bolsas b join retail.despachos d on d.id = b.despacho_id where d.token_cliente = '${T1}');`,
    espera: (s) => s.includes("unidades=29") && s.includes("sin_aviso=false|lineas=1|bolsa=1"),
  },
  {
    nombre: "M5 · Mis compras ve la bolsa por mandar y, ya mandada, Mis envíos la muestra en su fardo",
    sql: `${como(SANDRA, "compra_rapida")}
select ${APUNTA(ID1)};
select 'antes=' || (select string_agg(c ->> 'nombre' || ':' || (c ->> 'cantidad'), ',') from jsonb_array_elements(retail.fn_mi_plata_compras() -> 'por_mandar') t,
                    jsonb_array_elements(t -> 'compras') c);
${como(SANDRA, "compra_mandar")}
select ${MANDA(T1)} \\g /dev/null
${como(SANDRA, "compra_rapida")}
select 'despues=' || jsonb_array_length(retail.fn_mi_plata_compras() -> 'por_mandar');
select 'envio=' || (e ->> 'unidades') || '|' || (e -> 'lineas' -> 0 ->> 'nombre') || '|bolsa_en_compra=' || coalesce(
         (select c -> 'bolsas' -> 0 ->> 'envio' from jsonb_array_elements(retail.fn_mi_plata_compras() -> 'compras') c where c ->> 'id' = '${ID1}'), 'nada')
  from jsonb_array_elements(retail.fn_mis_envios()) e limit 1;`,
    espera: (s) => s.includes("antes=Bolsa 900412:24") && s.includes("despues=0") && /envio=24\|Bolsa 900412\|bolsa_en_compra=ENV-/.test(s),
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
