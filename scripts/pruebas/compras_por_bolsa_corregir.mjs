#!/usr/bin/env node
/**
 * Prueba de `20261230022000_corregir_compra_por_bolsas.sql` (ADR-0782, parte 5): corregir una compra anotada por bolsa.
 *
 * LO QUE VIGILA. Que la compradora pueda dejar su compra como de verdad fue (total, prendas, pago, papel, día, foto y bolsas) y que cada cambio deje su
 * rastro; que un doble toque no corrija dos veces; que no se pise lo que otra pantalla cambió; que lo que ya salió o la tienda ya abrió no se toque; que
 * las bolsas de un envío anulado vuelvan a «lo que falta mandar»; que «Mis compras» traiga la ronda abierta entera; y que nadie más lo pueda hacer.
 *
 * CÓMO. Cada caso corre en su transacción con ROLLBACK (nada queda escrito). Carga la migración dos veces (es re-pegable). Compra Sandra, la líder de la
 * semilla, con su ronda abierta, como en `compras_por_bolsa_mandar.mjs`.
 *
 * USO
 *   pnpm pruebas:compras-por-bolsa-corregir                                       → contra el Postgres local (supabase_db_cayla-retail)
 *   node scripts/pruebas/compras_por_bolsa_corregir.mjs --contenedor <otro>       → otro stack
 *   node scripts/pruebas/compras_por_bolsa_corregir.mjs --ver                     → imprime lo obtenido de cada caso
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
const MIGRACION = readFileSync(join(RAIZ, "supabase/migrations/20261230022000_corregir_compra_por_bolsas.sql"), "utf8").replace(/^set lock_timeout.*$/gm, "");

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

// Lo que devuelve, o el error con su pista, como lo ve la pantalla. `p_cambia` son los datos distintos; lo demás va como está guardado, que es lo que
// manda el formulario. Las bolsas: `p_bolsas` entero, o null para dejarlas como están.
const ATRAPA = `
create function pg_temp.corrige(p_id uuid, p_lote uuid, p_cambia jsonb, p_bolsas jsonb default null)
returns jsonb language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text; v jsonb; p jsonb;
begin
  v := retail.fn_compra_para_corregir(p_id);
  p := (v -> 'papel') || p_cambia;
  return retail.corregir_compra_por_bolsas(p_id, p_lote, coalesce(p_cambia ->> 'huella', v ->> 'huella'), (p ->> 'proveedor_id')::uuid, (p ->> 'marca_id')::uuid, p ->> 'tipo',
    (p ->> 'monto')::numeric, p ->> 'foto', (p ->> 'pagado')::numeric, p ->> 'medio_pago',
    coalesce(p_bolsas, (select jsonb_agg(jsonb_build_object('id', b ->> 'id', 'destino_id', b ->> 'tienda_id', 'prendas', b -> 'prendas', 'monto', b -> 'monto', 'sticker', b -> 'sticker'))
                          from jsonb_array_elements(v -> 'bolsas') b)),
    (p ->> 'fecha')::date);
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''), 'msg', v_msg);
end;
$f$;
grant execute on function pg_temp.corrige(uuid, uuid, jsonb, jsonb) to authenticated;
-- La bolsa de una tienda, con lo que cambia.
create function pg_temp.bolsa(p_id uuid, p_tienda text, p_cambia jsonb default '{}')
returns jsonb language sql as $f$
  select jsonb_build_object('id', b ->> 'id', 'destino_id', b ->> 'tienda_id', 'prendas', b -> 'prendas', 'monto', b -> 'monto', 'sticker', b -> 'sticker') || p_cambia
    from jsonb_array_elements(retail.fn_compra_para_corregir(p_id) -> 'bolsas') b where b ->> 'tienda' = p_tienda
$f$;
grant execute on function pg_temp.bolsa(uuid, text, jsonb) to authenticated;
-- El rastro, en una línea por dato y sin depender del orden en que se guardó.
create function pg_temp.rastro(p_id uuid)
returns text language sql as $f$
  select string_agg(coalesce(c ->> 'bolsa' || ' ', '') || (c ->> 'campo') || ':' || coalesce(c ->> 'antes', '-') || '>' || coalesce(c ->> 'despues', '-'), ' ; '
                    order by coalesce(c ->> 'bolsa', ''), c ->> 'campo')
    from jsonb_array_elements(retail.fn_compra_correcciones(p_id)) l, jsonb_array_elements(l -> 'cambios') c
$f$;
grant execute on function pg_temp.rastro(uuid) to authenticated;
-- Cómo quedaron las bolsas.
create function pg_temp.quedo(p_id uuid)
returns text language sql as $f$
  select string_agg((b ->> 'tienda') || ':' || (b ->> 'sticker') || ':' || (b ->> 'prendas') || ':' || (b ->> 'monto'), ' ; ' order by b ->> 'tienda')
    from jsonb_array_elements(retail.fn_compra_para_corregir(p_id) -> 'bolsas') b
$f$;
grant execute on function pg_temp.quedo(uuid) to authenticated;`;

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
insert into retail.proveedores (nombre) values ('Textiles Corrige Prueba') returning id as prov \\gset
insert into retail.proveedores (nombre) values ('Confecciones Corrige Prueba') returning id as prov2 \\gset
insert into retail.marcas (nombre) values ('Kero Corrige Prueba') returning id as marca \\gset
insert into retail.marcas (nombre) values ('Bruna Corrige Prueba') returning id as marca2 \\gset
insert into retail.categorias (nombre, familia) values ('Polos Corrige Prueba', 'accesorios') returning id as cat \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select id as lim from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select set_config('t.prov', :'prov', true), set_config('t.prov2', :'prov2', true), set_config('t.marca', :'marca', true), set_config('t.marca2', :'marca2', true),
       set_config('t.cat', :'cat', true), set_config('t.tru', :'tru', true), set_config('t.lim', :'lim', true) \\g /dev/null
`;

const ID1 = "dddddddd-0000-4000-8000-000000000001";
const ID2 = "dddddddd-0000-4000-8000-000000000002";
const L1 = "eeeeeeee-0000-4000-8000-000000000001";
const L2 = "eeeeeeee-0000-4000-8000-000000000002";
const T1 = "ffffffff-0000-4000-8000-000000000001";

const NUEVA = (destino, prendas, monto, sticker) =>
  `jsonb_build_object('destino_id', current_setting('${destino}')::uuid, 'prendas', ${prendas}, 'monto', ${monto}, 'sticker', ${sticker})`;
const ANOTA = (id, { monto = 360, pagado = 360, medio = "'yape'", bolsas = [NUEVA("t.tru", 24, 360, 900412)] } = {}) =>
  `${como(SANDRA, "compra_rapida")}
select retail.apuntar_bolsas('${id}', current_setting('t.prov')::uuid, current_setting('t.marca')::uuid, 'boleta', ${monto}, null, ${pagado}, ${medio}, jsonb_build_array(${bolsas.join(", ")})) \\g /dev/null
${como(SANDRA, "compra_corregir")}`;
const DOS = { monto: 600, pagado: 600, bolsas: [NUEVA("t.tru", 20, 400, 900501), NUEVA("t.lim", 10, 200, 900502)] };
const CORRIGE = (id, cambia, bolsas = null, lote = L1) => `pg_temp.corrige('${id}', '${lote}', ${cambia}::jsonb${bolsas ? `, jsonb_build_array(${bolsas.join(", ")})` : ""})`;
const J = (o) => `'${JSON.stringify(o)}'`;
const MANDA = (destino = "t.tru") => `${como(SANDRA, "compra_mandar")}
select retail.mandar_compras_a_tienda(current_setting('${destino}')::uuid, 1, '${T1}') \\g /dev/null
${como(SANDRA, "compra_corregir")}`;
const SU_TIENDA = (tienda, cambia = {}) => `pg_temp.bolsa('${ID1}', '${tienda}', ${J(cambia)}::jsonb)`;
const PAPEL = `select 'papel=' || c.monto || '|' || c.pagado || '|' || coalesce(c.medio_pago, '-') || '|' || c.tipo from retail.compra_papeles c where c.id = '${ID1}';`;

const CASOS = [
  {
    nombre: "C1 · 12 prendas por S/ 380, no 24 por S/ 360: cambian el papel y su bolsa, lo que tiene baja y queda el rastro",
    sql: `${ANOTA(ID1)}
select 'tenia=' || (retail.fn_mi_plata_compras() ->> 'compras_por_completar');
select 'dijo=' || (r ->> 'cambios') || '|' || (r ->> 'monto') || '|' || (r ->> 'ya_estaba') from (select ${CORRIGE(ID1, J({ monto: 380, pagado: 380 }), [SU_TIENDA("Tienda Trujillo", { prendas: 12, monto: 380 })])} as r) x;
select 'quedo=' || pg_temp.quedo('${ID1}');
select 'rastro=' || pg_temp.rastro('${ID1}');
select 'gasto=' || (retail.fn_mi_plata_compras() ->> 'compras_por_completar');
reset role;
${PAPEL}`,
    // Con una sola bolsa, su monto es el del papel: el rastro lo dice una vez.
    espera: (s) =>
      s.includes("tenia=360.00") && s.includes("dijo=3|380.00|false") && s.includes("quedo=Tienda Trujillo:900412:12:380.00") &&
      s.includes("rastro=monto:360.00>380.00 ; pagado:360.00>380.00 ; Tienda Trujillo prendas:24>12") && s.includes("gasto=380.00") && s.includes("papel=380.00|380.00|yape|boleta"),
  },
  {
    nombre: "C1b · anotar con foto: la base acepta la ruta que sube la web («papeles/…») y rechaza cualquier otra",
    sql: `${como(SANDRA, "compra_rapida")}
select 'con foto=' || (retail.apuntar_bolsas('${ID1}', current_setting('t.prov')::uuid, null, 'boleta', 100, 'papeles/0ac0e5d6-1683-4b58-b42a-7e0062a8b09f.webp', 100, 'yape', jsonb_build_array(${NUEVA("t.tru", 3, 100, 900412)})) ->> 'papel_id');
reset role;
create function pg_temp.otra() returns text language plpgsql as $f$ declare v text; begin
  perform retail.apuntar_bolsas('${ID2}', current_setting('t.prov')::uuid, null, 'boleta', 100, 'plata/otra.webp', 100, 'yape', jsonb_build_array(${NUEVA("t.tru", 3, 100, 900413)})); return 'pasó';
exception when others then get stacked diagnostics v = pg_exception_hint; return v; end $f$;
grant execute on function pg_temp.otra() to authenticated;
${como(SANDRA, "compra_rapida")}
select 'otra carpeta=' || pg_temp.otra();`,
    espera: (s) => s.includes(`con foto=${ID1}`) && s.includes("otra carpeta=compra_rapida_foto"),
  },
  {
    nombre: "C2 · el mismo guardado otra vez (doble toque, corte): no corrige dos veces; con el lote de otra compra, lo dice",
    sql: `${ANOTA(ID1)}${ANOTA(ID2, { bolsas: [NUEVA("t.tru", 24, 360, 900413)] })}
select ${CORRIGE(ID1, J({ tipo: "factura" }))} \\g /dev/null
select 'otra vez=' || (${CORRIGE(ID1, J({ tipo: "nota_venta" }))} ->> 'ya_estaba');
select 'otra compra=' || (${CORRIGE(ID2, J({ tipo: "factura" }))} ->> 'hint');
select 'rastro=' || pg_temp.rastro('${ID1}');`,
    espera: (s) => s.includes("otra vez=true") && s.includes("otra compra=compra_corregir_otro_lote") && s.trim().endsWith("rastro=tipo:boleta>factura"),
  },
  {
    nombre: "C3 · sin cambiar nada, lo dice; y si alguien la cambió mientras tanto, no se pisa",
    sql: `${ANOTA(ID1)}
select 'igual=' || (${CORRIGE(ID1, J({}))} ->> 'hint');
select set_config('t.huella', retail.fn_compra_para_corregir('${ID1}') ->> 'huella', true) \\g /dev/null
select ${CORRIGE(ID1, J({ tipo: "factura" }))} \\g /dev/null
select 'vieja=' || (r ->> 'error') || '|' || (r ->> 'hint') from (select pg_temp.corrige('${ID1}', '${L2}', jsonb_build_object('tipo', 'nota_venta', 'huella', current_setting('t.huella'))) as r) x;`,
    espera: (s) => s.includes("igual=compra_corregir_sin_cambios") && s.includes("vieja=PT409|compra_corregir_cambio_antes"),
  },
  {
    nombre: "C4 · era para Lima y con otro sticker: la bolsa cambia de tienda; y se suma una para Trujillo",
    sql: `${ANOTA(ID1)}
select 'dijo=' || (${CORRIGE(ID1, J({}), [SU_TIENDA("Tienda Trujillo", { sticker: 900499, prendas: 14, monto: 210 }).replace("::jsonb)", "::jsonb || jsonb_build_object('destino_id', current_setting('t.lim')))"), NUEVA("t.tru", 10, 150, 900412)])} ->> 'cambios');
select 'quedo=' || pg_temp.quedo('${ID1}');
select 'rastro=' || pg_temp.rastro('${ID1}');`,
    espera: (s) =>
      s.includes("dijo=5") && s.includes("quedo=Tienda Lima:900499:14:210.00 ; Tienda Trujillo:900412:10:150.00") &&
      s.includes("rastro=Tienda Lima monto:360.00>210.00 ; Tienda Lima prendas:24>14 ; Tienda Lima sticker:900412>900499 ; Tienda Lima tienda:Tienda Trujillo>Tienda Lima ; Tienda Trujillo bolsa_agregada:->10"),
  },
  {
    nombre: "C5 · dos bolsas con los stickers cambiados entre sí, y después una se quita: nada se borra",
    sql: `${ANOTA(ID1, DOS)}
select 'cruza=' || (${CORRIGE(ID1, J({}), [SU_TIENDA("Tienda Trujillo", { sticker: 900502 }), SU_TIENDA("Tienda Lima", { sticker: 900501 })])} ->> 'cambios');
select 'quedo=' || pg_temp.quedo('${ID1}');
select 'quita=' || (${CORRIGE(ID1, J({ monto: 400, pagado: 400 }), [SU_TIENDA("Tienda Trujillo")], L2)} ->> 'cambios');
select 'final=' || pg_temp.quedo('${ID1}');
select 'por mandar=' || (select string_agg(t ->> 'tienda', ',') from jsonb_array_elements(retail.fn_mi_plata_compras() -> 'por_mandar') t);
reset role;
select 'filas=' || string_agg(b.estado, ',' order by b.estado) from retail.compra_bolsas b where b.papel_id = '${ID1}';`,
    espera: (s) =>
      s.includes("cruza=2") && s.includes("quedo=Tienda Lima:900501:10:200.00 ; Tienda Trujillo:900502:20:400.00") && s.includes("quita=3") &&
      s.includes("final=Tienda Trujillo:900502:20:400.00") && s.includes("por mandar=Tienda Trujillo\n") && s.includes("filas=anulada,vigente"),
  },
  {
    nombre: "C6 · una bolsa que ya salió no cambia de tienda, no se quita y su compra no cambia de marca; sus prendas y su sticker sí",
    sql: `${ANOTA(ID1, DOS)}${MANDA()}
select 'tienda=' || (${CORRIGE(ID1, J({ monto: 400, pagado: 400 }), [SU_TIENDA("Tienda Trujillo").replace("::jsonb)", "::jsonb || jsonb_build_object('destino_id', current_setting('t.lim')))")])} ->> 'hint');
select 'quitar=' || (r ->> 'hint') || '|' || (r ->> 'msg') from (select ${CORRIGE(ID1, J({ monto: 200, pagado: 200 }), [SU_TIENDA("Tienda Lima")])} as r) x;
select 'marca=' || (pg_temp.corrige('${ID1}', '${L1}', jsonb_build_object('marca_id', current_setting('t.marca2'))) ->> 'hint');
select 'prendas=' || (${CORRIGE(ID1, J({}), [SU_TIENDA("Tienda Trujillo", { prendas: 19, sticker: 900599 }), SU_TIENDA("Tienda Lima", { prendas: 11 })])} ->> 'cambios');
select 'quedo=' || pg_temp.quedo('${ID1}');
select 'salio=' || (retail.fn_mis_envios() -> 0 ->> 'unidades') || '|' || (retail.fn_mis_envios() -> 0 -> 'lineas' -> 0 ->> 'nombre');`,
    espera: (s) =>
      s.includes("tienda=compra_corregir_bolsa_salio") && s.includes("quitar=compra_corregir_bolsa_salio|La bolsa de Tienda Trujillo ya salió: no se quita") &&
      s.includes("marca=compra_corregir_marca_salio") && s.includes("prendas=3") && s.includes("quedo=Tienda Lima:900502:11:200.00 ; Tienda Trujillo:900599:19:400.00") && s.includes("salio=19|Bolsa 900599"),
  },
  {
    nombre: "C7 · la tienda ya abrió la bolsa: sus prendas y su sticker ya no cambian, lo que dice el papel sí",
    sql: `${ANOTA(ID1)}${MANDA()}
reset role;
update retail.despachos set estado = 'abierto', abierto_por = despachado_por, abierto_en = now() where token_cliente = '${T1}';
${como(SANDRA, "compra_corregir")}
select 'prendas=' || (r ->> 'hint') || '|' || (r ->> 'msg') from (select ${CORRIGE(ID1, J({}), [SU_TIENDA("Tienda Trujillo", { prendas: 23 })])} as r) x;
select 'sticker=' || (${CORRIGE(ID1, J({}), [SU_TIENDA("Tienda Trujillo", { sticker: 900777 })])} ->> 'hint');
select 'monto=' || (${CORRIGE(ID1, J({ monto: 390, pagado: 390 }), [SU_TIENDA("Tienda Trujillo", { monto: 390 })])} ->> 'monto');`,
    espera: (s) => s.includes("prendas=compra_corregir_bolsa_abierta|Tienda Trujillo ya abrió su bolsa") && s.includes("sticker=compra_corregir_bolsa_abierta") && s.includes("monto=390.00"),
  },
  {
    nombre: "C8 · marca, quién la vendió, papel, pago y día: todo se corrige, con sus nombres en el rastro",
    sql: `${ANOTA(ID1)}
select 'dijo=' || (pg_temp.corrige('${ID1}', '${L1}', jsonb_build_object('proveedor_id', current_setting('t.prov2'), 'marca_id', current_setting('t.marca2'), 'tipo', 'factura',
         'pagado', 0, 'medio_pago', null, 'fecha', retail.fn_hoy_lima() - 1)) ->> 'cambios');
select 'rastro=' || pg_temp.rastro('${ID1}');
select 'futuro=' || (pg_temp.corrige('${ID1}', '${L2}', jsonb_build_object('fecha', retail.fn_hoy_lima() + 1)) ->> 'hint');
reset role;
${PAPEL}
select 'ayer=' || (c.fecha = retail.fn_hoy_lima() - 1) || '|marca=' || (b.marca_id = current_setting('t.marca2')::uuid) from retail.compra_papeles c join retail.compra_bolsas b on b.papel_id = c.id where c.id = '${ID1}';`,
    espera: (s) =>
      s.includes("dijo=6") && /rastro=fecha:\S+ ; marca:Kero Corrige Prueba>Bruna Corrige Prueba ; medio_pago:yape>- ; pagado:360\.00>0\.00 ; proveedor:Textiles Corrige Prueba>Confecciones Corrige Prueba ; tipo:boleta>factura/.test(s) &&
      s.includes("futuro=papel_fecha_futura") && s.includes("papel=360.00|0.00|-|factura") && s.includes("ayer=true|marca=true"),
  },
  {
    nombre: "C9 · lo que no cuadra se rechaza con la misma pista que al anotar: suma, sticker de otra compra, tienda repetida, más pagado que el total",
    sql: `${ANOTA(ID1, DOS)}${ANOTA(ID2, { bolsas: [NUEVA("t.tru", 24, 360, 900413)] })}
select 'suma=' || (${CORRIGE(ID1, J({ monto: 610, pagado: 610 }))} ->> 'hint');
select 'sticker=' || (r ->> 'hint') || '|' || (r ->> 'msg') from (select ${CORRIGE(ID1, J({}), [SU_TIENDA("Tienda Trujillo", { sticker: 900413 }), SU_TIENDA("Tienda Lima")])} as r) x;
select 'tienda=' || (${CORRIGE(ID1, J({}), [SU_TIENDA("Tienda Trujillo"), NUEVA("t.tru", 10, 200, 900503)])} ->> 'hint');
select 'pagado=' || (${CORRIGE(ID1, J({ pagado: 601 }))} ->> 'hint');
select 'ajena=' || (${CORRIGE(ID1, J({}), [`pg_temp.bolsa('${ID2}', 'Tienda Trujillo')`, SU_TIENDA("Tienda Lima")])} ->> 'hint');
select 'quedo=' || pg_temp.quedo('${ID1}') || '|' || coalesce(pg_temp.rastro('${ID1}'), 'sin rastro');`,
    espera: (s) =>
      s.includes("suma=bolsa_suma_monto") && s.includes("sticker=bolsa_sticker_repetido|El sticker 900413 ya está en otra bolsa (Kero Corrige Prueba)") && s.includes("tienda=bolsa_tienda_repetida") &&
      s.includes("pagado=compra_rapida_pagado") && s.includes("ajena=compra_corregir_bolsa_ajena") && s.includes("quedo=Tienda Lima:900502:10:200.00 ; Tienda Trujillo:900501:20:400.00|sin rastro"),
  },
  {
    nombre: "C10 · la foto: se agrega o se cambia corrigiendo (la anterior queda en el rastro) y por fuera nadie la cambia",
    sql: `${ANOTA(ID1)}
select 'agrega=' || (${CORRIGE(ID1, J({ foto: "papeles/una.jpg" }))} ->> 'cambios');
select 'cambia=' || (${CORRIGE(ID1, J({ foto: "papeles/dos.jpg" }), null, L2)} ->> 'cambios');
select 'rastro=' || pg_temp.rastro('${ID1}');
select 'con foto=' || (c ->> 'con_foto') from jsonb_array_elements(retail.fn_mi_plata_compras() -> 'compras') c where c ->> 'id' = '${ID1}';
reset role;
select 'guardada=' || c.antes from retail.compra_correcciones c where c.lote = '${L2}';
create function pg_temp.a_mano() returns text language plpgsql as $f$ begin update retail.compra_papeles set foto_ruta = 'x' where id = '${ID1}'; return 'cambió'; exception when others then return 'frenado'; end $f$;
select 'a mano=' || pg_temp.a_mano();`,
    espera: (s) =>
      s.includes("agrega=1") && s.includes("cambia=1") && s.includes("rastro=foto:-") && s.includes("foto:si>si") && !/rastro=[^\n]*\.jpg/.test(s) && s.includes("con foto=true") &&
      s.includes("guardada=papeles/una.jpg") && s.includes("a mano=frenado"),
  },
  {
    nombre: "C11 · ya no se corrige: la completó Compras, su ronda cerró, es de otra persona o se anotó prenda por prenda",
    sql: `${ANOTA(ID1)}
reset role;
${como(SANDRA, "compra_rapida")}
select retail.registrar_compra_rapida('${ID2}', current_setting('t.prov2')::uuid, 'nota_venta', 50, null, jsonb_build_array(
  jsonb_build_object('descripcion', 'Polo de antes', 'categoria_id', current_setting('t.cat')::uuid, 'marca_id', null::uuid, 'cantidad', 5, 'costo', 10,
                     'destino_id', current_setting('t.tru')::uuid))) \\g /dev/null
${como(SANDRA, "compra_corregir")}
select 'prendas=' || (pg_temp.corrige('${ID2}', '${L1}', '{}'::jsonb, '[]'::jsonb) ->> 'hint');
reset role;
savepoint s;
set local session_replication_role = replica;
alter table retail.compra_rondas drop constraint compra_rondas_cerrada_con_cierre;
update retail.compra_rondas set cerrada_en = now() where id = (select ronda_id from retail.compra_papeles where id = '${ID1}');
${como(SANDRA, "compra_corregir")}
select 'cerrada=' || (${CORRIGE(ID1, J({ tipo: "factura" }))} ->> 'hint') || '|' || (retail.fn_compra_para_corregir('${ID1}') ->> 'se_puede');
reset role;
rollback to s;
set local session_replication_role = replica;
update retail.compra_papeles set persona_id = (select c.persona_id from retail.colaboradores c where c.persona_id <> compra_papeles.persona_id limit 1) where id = '${ID1}';
set local session_replication_role = origin;
create function pg_temp.directa() returns text language plpgsql as $f$ declare v text; begin
  perform retail.corregir_compra_por_bolsas('${ID1}', '${L1}', 'x', current_setting('t.prov')::uuid, null, 'boleta', 1, null, 0, null, '[]'); return 'pasó';
exception when others then get stacked diagnostics v = pg_exception_hint; return v; end $f$;
grant execute on function pg_temp.directa() to authenticated;
${como(SANDRA, "compra_corregir")}
select 'ajena=' || pg_temp.directa();`,
    espera: (s) => s.includes("prendas=compra_corregir_no_es_por_bolsa") && s.includes("cerrada=compra_corregir_ronda_cerrada|false") && s.includes("ajena=compra_corregir_ajena"),
  },
  {
    nombre: "C12 · anular un envío devuelve sus bolsas a «lo que falta mandar», el anulado sigue diciendo qué llevaba, y se pueden mandar otra vez",
    sql: `${ANOTA(ID1)}${MANDA()}
select 'antes=' || jsonb_array_length(retail.fn_mi_plata_compras() -> 'por_mandar');
reset role;
select set_config('t.envio', d.id::text, true), set_config('t.version', d.version::text, true) from retail.despachos d where d.token_cliente = '${T1}' \\g /dev/null
${como(SANDRA, "compra_mandar")}
select retail.anular_envio(current_setting('t.envio')::uuid, current_setting('t.version')::integer, 'Me equivoqué de fardo') \\g /dev/null
select 'despues=' || (retail.fn_mi_plata_compras() -> 'por_mandar' -> 0 ->> 'unidades');
select 'anulado=' || (e ->> 'estado') || '|' || (e ->> 'unidades') || '|' || (e -> 'lineas' -> 0 ->> 'nombre') from jsonb_array_elements(retail.fn_mis_envios()) e limit 1;
${como(SANDRA, "compra_mandar")}
select 'otra vez=' || (retail.mandar_compras_a_tienda(current_setting('t.tru')::uuid, 1, 'ffffffff-0000-4000-8000-000000000002') ->> 'unidades');
select 'envios=' || string_agg(e ->> 'estado' || ':' || (e ->> 'unidades'), ',' order by e ->> 'numero') from jsonb_array_elements(retail.fn_mis_envios()) e where e ->> 'papel_ids' like '%${ID1}%';`,
    espera: (s) => s.includes("antes=0") && s.includes("despues=24") && s.includes("anulado=anulado|24|Bolsa 900412") && s.includes("otra vez=24") && s.includes("envios=anulado:24,en_camino:24"),
  },
  {
    nombre: "C13 · «Mis compras» trae la ronda abierta entera, no solo 30, y avisa que las compras por bolsa se corrigen",
    sql: `${como(SANDRA, "compra_rapida")}
select retail.apuntar_bolsas(('dddddddd-1111-4000-8000-' || lpad(n::text, 12, '0'))::uuid, current_setting('t.prov')::uuid, null, 'boleta', 10, null, 10, 'yape',
         jsonb_build_array(${NUEVA("t.tru", 1, 10, "910000 + n")})) from generate_series(1, 35) n \\g /dev/null
select 'compras=' || (select count(*) from jsonb_array_elements(p -> 'compras') c where c ->> 'proveedor' = 'Textiles Corrige Prueba') || '|corrige=' || (p ->> 'corrige_bolsas') from (select retail.fn_mi_plata_compras() as p) x;`,
    espera: (s) => s.includes("compras=35|corrige=true"),
  },
  {
    nombre: "C14 · la puerta: sin sesión no se llama, y las piezas internas no las llama nadie de afuera",
    sql: `reset role;
select 'anon=' || has_function_privilege('anon', 'retail.corregir_compra_por_bolsas(uuid,uuid,text,uuid,uuid,text,numeric,text,numeric,text,jsonb,date)', 'execute')
    || '|equipo=' || has_function_privilege('authenticated', 'retail.corregir_compra_por_bolsas(uuid,uuid,text,uuid,uuid,text,numeric,text,numeric,text,jsonb,date)', 'execute')
    || '|huella=' || has_function_privilege('authenticated', 'retail.fn_compra_bolsas_huella(uuid)', 'execute')
    || '|disparador=' || has_function_privilege('authenticated', 'retail.fn_despacho_anulado_suelta_bolsas()', 'execute');
select 'por otra=' || count(*) from retail.funciones_por_otra_persona where funcion = 'corregir_compra_por_bolsas';`,
    espera: (s) => s.includes("anon=false|equipo=true|huella=false|disparador=false") && s.includes("por otra=1"),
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
