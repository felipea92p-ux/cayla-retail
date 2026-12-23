#!/usr/bin/env node
/**
 * Prueba de `retail.fn_ingresos_por_envio` (`20261222200000_ingresos_por_envio.sql`, ADR-0752): lo que entró a una sede entre dos fechas,
 * repartido por el envío en el que llegó.
 *
 * QUÉ CUBRE
 *   · G — los grupos: un envío recibido en dos días por dos proveedores es UNO; lo recibido sin envío se junta por día y proveedor; la carga
 *         inicial, por día; el proveedor «Por confirmar» se dice aparte; un envío cortado por el rango dice cuántas prendas son en total;
 *   · C — el cuadre: la suma de los grupos es la de `fn_ingresos_por_modelo`, variante por variante; no cuenta otra sede, ajustes ni lo de fuera;
 *   · V — un rango al revés, sin fechas o de más de un año se rechaza;
 *   · P — permisos: una integrante ve su sede y no otra; sin el módulo Movimientos, nada; `anon` no ejecuta; no trae dinero.
 *
 * CÓMO. Cada bloque en su transacción con ROLLBACK, en marzo de dentro de cinco años (`_escena_futura.mjs`), en dos sedes de la escena.
 *
 * USO: pnpm pruebas:ingresos-por-envio [--base <base local>]
 */

import { execFileSync } from "node:child_process";
import { anioEscena, fecha, hora } from "./_escena_futura.mjs";

const CONTENEDOR = "supabase_db_cayla-retail";
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de Tienda Trujillo
const cambiaA = (id) => `set local request.jwt.claim.sub = '${id}';\n`;

function correr(sql) {
  try {
    const salida = execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"], {
      input: `${sql}\nrollback;\n`,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
    return { ok: true, salida };
  } catch (e) {
    return { ok: false, salida: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

let fallos = 0;
/** Cada caso es `select 'NOMBRE', (…)`: se exige que salgan TODOS y en verdadero. */
function verificar(casos) {
  const r = correr(`${ESCENA}${casos}`);
  const lineas = new Map(r.salida.split("\n").filter((l) => l.includes("|")).map((l) => [l.slice(0, l.lastIndexOf("|")), l.slice(l.lastIndexOf("|") + 1)]));
  for (const [, caso] of casos.matchAll(/^select '([^']+)',/gm)) {
    const bien = r.ok && lineas.get(caso) === "t";
    console.log(`${bien ? "✓" : "✗"} ${caso}`);
    if (!bien) {
      fallos++;
      console.log(`    ${r.ok ? `valor: ${lineas.get(caso) ?? "no salió"}` : r.salida.slice(0, 1200)}`);
    }
  }
}

// La escena, del 10 al 12 de marzo. En T: el envío E (proveedores A y «Por confirmar») con 7 el día 10 y 3 el 11, y 4 más el 13, fuera del rango;
// sin envío, dos lotes de A el 11 (2 + 1) y uno de B el 11 (5); carga inicial de 6 el 12. En total, 24. Lo demás no cuenta.
const ESCENA = `
begin;
${anioEscena(5)}
${cambiaA(FELIPE)}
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
insert into retail.ubicaciones (nombre, tipo) values ('Tienda Envíos T', 'tienda') returning id as t \\gset
insert into retail.ubicaciones (nombre, tipo) values ('Tienda Envíos O', 'tienda') returning id as o \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.proveedores (nombre) values ('Prueba Envíos A') returning id as pa \\gset
insert into retail.proveedores (nombre) values ('Prueba Envíos B') returning id as pb \\gset
select id as pc from retail.proveedores where por_confirmar \\gset
select categoria_id as cat from retail.productos where categoria_id is not null order by id limit 1 \\gset
select (array_agg(id order by id))[1] as ta1, (array_agg(id order by id))[2] as ta2 from retail.tallas where activo \\gset
select codigo as col from retail.colores where activo order by codigo limit 1 \\gset
insert into retail.productos (referencia, categoria_id) values ('Prueba Envíos P1', :'cat') returning id as p1 \\gset
insert into retail.variantes (producto_id, color_codigo, talla_id, precio, costo) values (:'p1', :'col', :'ta1', 50, 20) returning id as v1 \\gset
insert into retail.variantes (producto_id, color_codigo, talla_id, precio, costo) values (:'p1', :'col', :'ta2', 50, 20) returning id as v2 \\gset
select persona_id as quien from retail.colaboradores limit 1 \\gset
insert into retail.despachos (ubicacion_destino_id, despachado_por, estado, abierto_por, abierto_en, numero_guia)
  values (:'t', :'quien', 'abierto', :'quien', ${hora("03-10 08:00")}, 'T009-77') returning id as d, numero as num \\gset
insert into retail.lotes (ubicacion_id, proveedor_id, despacho_id) values (:'t', :'pa', :'d') returning id as la \\gset
insert into retail.lotes (ubicacion_id, proveedor_id, despacho_id) values (:'t', :'pc', :'d') returning id as lc \\gset
insert into retail.lotes (ubicacion_id, proveedor_id, numero_guia) values (:'t', :'pa', 'G-1') returning id as s1 \\gset
insert into retail.lotes (ubicacion_id, proveedor_id) values (:'t', :'pa') returning id as s2 \\gset
insert into retail.lotes (ubicacion_id, proveedor_id) values (:'t', :'pb') returning id as s3 \\gset
insert into retail.lotes (ubicacion_id, proveedor_id) values (:'o', :'pb') returning id as so \\gset
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, lote_id, created_at) values
  (:'v1', :'t', 'entrada', 7, 'recepcion', :'la', ${hora("03-10 09:00")}),
  (:'v2', :'t', 'entrada', 3, 'recepcion', :'lc', ${hora("03-11 09:00")}),
  (:'v1', :'t', 'entrada', 4, 'recepcion', :'la', ${hora("03-13 00:10")}),
  (:'v1', :'t', 'entrada', 2, 'recepcion', :'s1', ${hora("03-11 10:00")}),
  (:'v1', :'t', 'entrada', 1, 'recepcion', :'s2', ${hora("03-11 18:00")}),
  (:'v2', :'t', 'entrada', 5, 'recepcion', :'s3', ${hora("03-11 11:00")}),
  (:'v1', :'t', 'entrada', 6, 'carga_inicial', null, ${hora("03-12 23:30")}),
  (:'v1', :'t', 'ajuste', 3, 'reposicion', null, ${hora("03-11 14:00")}),
  (:'v1', :'o', 'entrada', 100, 'recepcion', :'so', ${hora("03-11 10:00")});
create temp table r as select retail.fn_ingresos_por_envio(:'t', ${fecha("03-10")}, ${fecha("03-12")}) as j;
create temp table g as select x, n from r, jsonb_array_elements(r.j -> 'grupos') with ordinality a(x, n);
`;

verificar(`
select 'G1 son cuatro grupos, el más nuevo arriba: la carga del 12, los dos sin envío del 11 y el envío del 10',
  (select string_agg(x ->> 'tipo', ',' order by n) = 'carga_inicial,sin_envio,sin_envio,envio' from g);
select 'G2 un envío recibido en dos días y de dos proveedores es UN grupo, con su número, su guía y sus días',
  (select (x ->> 'unidades')::int = 10 and x ->> 'numero' = retail.fn_envio_numero_texto(:num) and x -> 'guias' = '["T009-77"]' and x ->> 'estado' = 'abierto'
      and (x ->> 'primer_dia')::date = ${fecha("03-10")} and (x ->> 'ultimo_dia')::date = ${fecha("03-11")} from g where x ->> 'tipo' = 'envio');
select 'G3 «Por confirmar» no es un proveedor: se dice aparte',
  (select x -> 'proveedores' = '["Prueba Envíos A"]' and (x ->> 'por_confirmar')::boolean from g where x ->> 'tipo' = 'envio');
select 'G4 si el rango corta el envío, dice cuántas prendas son en total (14)',
  (select (x ->> 'unidades_del_envio')::int = 14 from g where x ->> 'tipo' = 'envio');
select 'G5 dos lotes del mismo proveedor en el mismo día, sin envío, van juntos; otro proveedor, aparte',
  (select jsonb_object_agg(x -> 'proveedores' ->> 0, x -> 'unidades') = '{"Prueba Envíos A": 3, "Prueba Envíos B": 5}' from g where x ->> 'tipo' = 'sin_envio');
select 'G6 la carga inicial va por día, sin proveedor',
  (select (x ->> 'unidades')::int = 6 and x -> 'proveedores' = '[]' and not (x ->> 'por_confirmar')::boolean and x ->> 'despacho_id' is null from g where x ->> 'tipo' = 'carga_inicial');
select 'C1 la suma de cada grupo es la de sus colores y tallas',
  (select bool_and((x ->> 'unidades')::int = (select sum((v ->> 'unidades')::int) from jsonb_array_elements(x -> 'variantes') v)) from g);
select 'C2 la suma de todos es la de la lectura por modelo (24), variante por variante',
  (select sum((x ->> 'unidades')::int) = 24 from g)
  and not exists (
    select 1 from (select v ->> 'variante_id' as id, sum((v ->> 'unidades')::int) as n from g, jsonb_array_elements(g.x -> 'variantes') v group by 1) a
      full join (select v ->> 'variante_id' as id, (v ->> 'unidades')::int as n
                   from jsonb_array_elements(retail.fn_ingresos_por_modelo(:'t', ${fecha("03-10")}, ${fecha("03-12")}) -> 'modelos') m, jsonb_array_elements(m -> 'variantes') v) b using (id)
     where a.n is distinct from b.n);
select 'C3 sin ingresos devuelve la lista vacía, no un error',
  (select retail.fn_ingresos_por_envio(:'t', ${fecha("04-01")}, ${fecha("04-05")}) -> 'grupos' = '[]');
select 'V1 un rango al revés, sin fechas o de más de un año se rechaza',
  (select pg_temp.intento(format('select retail.fn_ingresos_por_envio(%L, %L, %L)', :'t', ${fecha("03-12")}, ${fecha("03-10")})) like '%rango%'
      and pg_temp.intento(format('select retail.fn_ingresos_por_envio(%L, null, null)', :'t')) like '%rango%'
      and pg_temp.intento(format('select retail.fn_ingresos_por_envio(%L, %L, %L)', :'t', ${fecha("03-12")} - 401, ${fecha("03-12")})) like '%un año%');
select 'P1 no trae dinero: ni costo ni precio',
  (select j::text not like '%costo%' and j::text not like '%precio%' from r);
`);
verificar(`
${cambiaA(MICAELA)}
select 'P2 una integrante lee su sede y no otra',
  (select pg_temp.intento(format('select retail.fn_ingresos_por_envio(%L, %L, %L)', :'tru', ${fecha("03-10")}, ${fecha("03-12")})) = 'SIN_ERROR'
      and pg_temp.intento(format('select retail.fn_ingresos_por_envio(%L, %L, %L)', :'t', ${fecha("03-10")}, ${fecha("03-12")})) like '%permiso%');
delete from retail.rol_modulos where modulo = 'movimientos' and rol_id = (select id from retail.roles where clave = 'integrante');
select 'P3 sin el módulo Movimientos, nada',
  (select pg_temp.intento(format('select retail.fn_ingresos_por_envio(%L, %L, %L)', :'tru', ${fecha("03-10")}, ${fecha("03-12")})) like '%Movimientos%');
select 'P4 anon no ejecuta; authenticated sí',
  not has_function_privilege('anon', 'retail.fn_ingresos_por_envio(uuid, date, date)', 'execute')
  and has_function_privilege('authenticated', 'retail.fn_ingresos_por_envio(uuid, date, date)', 'execute');
`);

console.log(fallos === 0 ? "\nTodo bien." : `\n${fallos} caso(s) fallaron.`);
process.exit(fallos === 0 ? 0 : 1);
