#!/usr/bin/env node
/**
 * El costo de una tanda deshecha no vuelve a entrar solo (migración 20261207204000, ADR-0735 act. 2026-12-07).
 *
 * LA REGLA (decidida el 2026-12-07). «Llevar al stock» guarda el costo escrito en `despacho_conteos.costos_prendas` y la tanda siguiente lo
 * reusa. Al deshacer una tanda **por «Precio o costo»**, el costo con el que entró deja de estar guardado y vuelve el que había antes (o
 * ninguno). Al deshacerla por otro motivo (talla, color, cantidad…) se conserva: nadie dijo que estuviera mal.
 * Y **lo que se escribe al llevar manda** sobre el costo que una talla o color tuviera guardado de un cierre (envío reabierto).
 *
 * QUÉ PRUEBA (cada caso en su transacción con ROLLBACK, en un envío sin guía, que es donde se han deshecho tandas).
 *   T  una talla o color con costo propio guardado: lo escrito le gana, sin tocar las que no salen ahora; sin escribir, sigue el suyo.
 *   C  lo que no cambia: sin deshacer, deshecha por otro motivo, o con un costo escrito después, el costo guardado se respeta.
 *   F  deshecha por «Precio o costo»: ese costo no vuelve por ningún camino y queda el de antes.
 *   G  deshacer una tanda que entró sin costo no rompe nada.
 *   P  quien solo recibe (no ve el dinero de Compras) deshace por «Precio o costo» y puede volver a escribir el costo: lo suelto tiene quien lo reponga.
 * El motivo es el texto exacto del botón de la pantalla: sale de `motivoParaLaBase`, en `recepcion-correccion-reglas.ts`. (La ruta no se
 * escribe entera: el CI contaría esta prueba entre las que leen la web, y no la lee.)
 *
 * USO
 *   pnpm pruebas:costo-descartado-al-deshacer [--contenedor supabase_db_x] [--base otra]
 */

import { execFileSync } from "node:child_process";

const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", "supabase_db_cayla-retail");
const BASE = arg("--base", "postgres");

const LIDER = "22222222-2222-4222-8222-000000000001"; // la cuenta líder del seed: ve el dinero de Compras
const RECIBE = "22222222-2222-4222-8222-000000000003"; // en el caso P, con un rol que solo ve «Recibir»

const ARGS_PSQL = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
function correr(sql) {
  try {
    return { ok: true, salida: execFileSync("docker", ARGS_PSQL, { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

// La cuenta y quién firma (el combo «Responsable» llega por encabezado).
const soy = (auth, persona) => `set local request.jwt.claim.sub = '${auth}';
set local request.jwt.claims = '{"sub":"${auth}","role":"authenticated"}';
set local role authenticated;
select set_config('request.headers', json_build_object('x-responsable', :'${persona}', 'x-ubicacion', :'tru')::text, true) \\g /dev/null
`;
const SOY_LIDER = soy(LIDER, "lider_p");
const SOY_RECIBE = soy(RECIBE, "recibe_p");

// Cada llamada devuelve su respuesta (jsonb) o {error, hint}.
const atrapa = (nombre, firma, llamada) => `
create function pg_temp.${nombre}(${firma}) returns jsonb language plpgsql as $f$
declare v_estado text; v_hint text;
begin
  return (${llamada})::jsonb;
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_hint = pg_exception_hint;
  return jsonb_build_object('error', v_estado, 'hint', nullif(v_hint, ''));
end;
$f$;
grant execute on function pg_temp.${nombre}(${firma.replace(/p_\w+ /g, "")}) to authenticated;`;

const PRELUDIO = `
set client_min_messages = warning;
begin;
set local search_path = retail, public, extensions;
create function pg_temp.h(p jsonb) returns text language sql as $f$
  select case when p ? 'error' then coalesce(p ->> 'hint', p ->> 'error') else 'OK' end;
$f$;
grant execute on function pg_temp.h(jsonb) to authenticated;
${atrapa("sinaviso", "p_u uuid, p_prov uuid, p_token uuid", "retail.abrir_envio_sin_aviso(p_u, p_prov, 'G-88', null, p_token)")}
${atrapa("guarda", "p_d uuid, p_sep jsonb, p_cat uuid, p_marca uuid", "retail.guardar_conteo_envio(p_d, null, 30, p_sep, null, null, null, p_cat, p_marca)")}
${atrapa(
  "lleva",
  "p_d uuid, p_extra integer, p_ver integer, p_prod uuid, p_vars jsonb, p_costo numeric, p_conf boolean",
  "retail.llevar_al_stock_ahora(p_d, null, p_extra, p_ver, p_prod, p_vars, p_costo, p_conf, gen_random_uuid())",
)}
${atrapa("corrige", "p_id uuid, p_motivo text", "retail.corregir_salida(p_id, p_motivo, gen_random_uuid())")}

-- Datos propios: una prenda de dos tallas (S y M), con S/ 25 de costo en su ficha, y 30 contadas en un envío sin guía.
select set_config('request.jwt.claim.sub', '${LIDER}', true) \\g /dev/null
select set_config('request.jwt.claims', '{"sub":"${LIDER}","role":"authenticated"}', true) \\g /dev/null
insert into retail.proveedores (nombre) values ('Proveedor Costo Descartado') returning id as prov \\gset
insert into retail.marcas (nombre) values ('Marca Costo Descartado') returning id as marca \\gset
insert into retail.categorias (nombre, familia) values ('Chompas Costo Descartado', 'accesorios') returning id as cat \\gset
select id as talla from retail.tallas where valor = 'S' \\gset
select id as talla_m from retail.tallas where valor = 'M' \\gset
insert into retail.categoria_tallas (categoria_id, talla_id) values (:'cat', :'talla'), (:'cat', :'talla_m');
select codigo as color from retail.colores where activo order by orden, codigo limit 1 \\gset
select p.id as lider_p from public.personas p where p.auth_user_id = '${LIDER}' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.marca_proveedores (marca_id, proveedor_id) values (:'marca', :'prov');
insert into retail.productos (categoria_id, referencia, marca_id, proveedor_id) values (:'cat', 'Chompa Costo Descartado', :'marca', :'prov')
  returning id as prod \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod', :'talla', :'color', 79.90, 25)
  returning id as v \\gset
insert into retail.variantes (producto_id, talla_id, color_codigo, precio, costo) values (:'prod', :'talla_m', :'color', 79.90, 25)
  returning id as v2 \\gset
select set_config('request.jwt.claim.sub', '', true) \\g /dev/null
select set_config('request.jwt.claims', '', true) \\g /dev/null
${SOY_LIDER}
select pg_temp.sinaviso(:'tru', :'prov', gen_random_uuid()) ->> 'despacho_id' as d \\gset
select pg_temp.h(pg_temp.guarda(:'d', jsonb_build_object('prendas', jsonb_build_array(jsonb_build_object('producto_id', :'prod', 'cantidad', 30)),
  'nuevas', jsonb_build_array()), :'cat', :'marca')) as contado \\gset
reset role;
select k.extra_posicion as extra from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
`;

// Una tanda de antes de 20261229232000, cuando la prenda todavía podía entrar sin costo: en producción hay, y deshacerlas tiene que seguir
// funcionando. Apaga el candado solo dentro de la transacción del caso.
const COMO_ANTES = `
reset role;
create or replace function retail.fn_recepcion_lo_que_falta(p_despacho_id uuid, p_ubicacion_id uuid, p_unidades jsonb)
returns table (falta text, prenda text, prendas integer) language sql as $f$ select null::text, null::text, 0 where false $f$;
`;
// Una tanda de 4 (de la talla S salvo que se diga otra): con costo escrito (y confirmado por su monto, ADR-0668) o sin escribir nada.
const TANDA = (nombre, costo, talla = "v", quien = SOY_LIDER) => `
reset role;
select k.version as ver from retail.despacho_conteos k where k.despacho_id = :'d' \\gset
${quien}
select pg_temp.lleva(:'d', :extra, :ver, :'prod', jsonb_build_array(jsonb_build_object('variante_id', :'${talla}', 'cantidad', 4, 'danadas', 0,
  'danada_solucion', null::text)), ${costo ?? "null::numeric"}, ${costo !== null}) as ${nombre} \\gset
reset role;
`;
const DESHACE = (como, nombre, motivo = "Precio o costo", quien = SOY_LIDER) => `
${quien}
select pg_temp.corrige((:'${nombre}'::jsonb ->> 'salida_id')::uuid, '${motivo}') as ${como} \\gset
reset role;
`;
// Un costo que dejó otra pantalla («Hacer ahora» o el cierre de un envío que se reabrió): por prenda o por talla y color.
const YA_GUARDADO = (clave, costo) => `
reset role;
update retail.despacho_conteos k set costos_prendas = jsonb_build_object(lower(:'${clave}'), ${costo}) where k.despacho_id = :'d';
`;

// Lo que deja un cierre con un costo distinto por talla, en un envío que se reabrió: el de la S y el de la M.
const YA_GUARDADO_S_Y_M = (s, m) => `
reset role;
update retail.despacho_conteos k set costos_prendas = jsonb_build_object(lower(:'v'), ${s}, lower(:'v2'), ${m}) where k.despacho_id = :'d';
`;

// Se compara como número: «20» y «20.00» son el mismo costo.
const GUARDADO_DE = (clave) => `coalesce((select trim_scale((k.costos_prendas ->> lower(:'${clave}'))::numeric)::text from retail.despacho_conteos k where k.despacho_id = :'d'), '-')`;
const GUARDADO = GUARDADO_DE("prod");
const ENTRADAS_A = (costo) => `(select coalesce(sum(r.cantidad), 0) from retail.despacho_recibidos r where r.despacho_id = :'d' and r.costo_unitario = ${costo})`;
const FICHA = `(select costo from retail.variantes where id = :'v')`;

let fallas = 0;
let casos = 0;
function caso(nombre, sql, esperado) {
  casos++;
  const r = correr(`${PRELUDIO}${sql}\nrollback;`);
  const obtenido = r.ok ? r.salida.split("\n").at(-1) : `ERROR_DE_SCRIPT ${r.mensaje.split("\n").find((l) => l.includes("ERROR")) ?? r.mensaje}`;
  if (obtenido === esperado) console.log(`✓ ${nombre}`);
  else {
    fallas++;
    console.log(`✗ ${nombre}\n    esperado: ${esperado}\n    obtenido: ${obtenido}`);
  }
}

caso(
  "C1 sin deshacer nada, la tanda siguiente entra con el costo que se escribió",
  `${TANDA("t1", 33)}
   ${TANDA("t2", null)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'t2'::jsonb), ${GUARDADO}, ${ENTRADAS_A(33)}, ${FICHA});`,
  "OK / OK / 33 / 8 / 33.00",
);

caso(
  "F1 deshecha por «Precio o costo», ese costo deja de estar guardado y no vuelve a entrar sin que alguien lo escriba",
  `${TANDA("t1", 33)}
   ${DESHACE("c", "t1")}
   select ${GUARDADO} as guardado \\gset
   ${TANDA("t2", null)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'c'::jsonb), :'guardado', ${ENTRADAS_A(33)}, ${FICHA});`,
  "OK / OK / - / 0 / 25.00",
);

caso(
  "F2 si antes de esa tanda ya había un costo guardado (S/ 20), vuelve ese y la siguiente entra con él",
  `${TANDA("t1", 20)}
   ${TANDA("t2", 33)}
   ${DESHACE("c", "t2")}
   select ${GUARDADO} as guardado \\gset
   ${TANDA("t3", null)}
   select concat_ws(' / ', pg_temp.h(:'t2'::jsonb), pg_temp.h(:'c'::jsonb), :'guardado', ${ENTRADAS_A(33)}, ${ENTRADAS_A(20)}, ${FICHA});`,
  "OK / OK / 20 / 0 / 8 / 20.00",
);

caso(
  "C2 deshecha por «Talla», el costo escrito se conserva y la tanda siguiente entra con él",
  `${TANDA("t1", 33)}
   ${DESHACE("c", "t1", "Talla")}
   select ${GUARDADO} as guardado \\gset
   ${TANDA("t2", null)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'c'::jsonb), :'guardado', ${ENTRADAS_A(33)}, ${FICHA});`,
  "OK / OK / 33 / 4 / 33.00",
);

caso(
  "C3 un costo escrito después manda: deshecha la tanda vieja por «Precio o costo», el nuevo sigue guardado",
  `${TANDA("t1", 20)}
   ${TANDA("t2", 33, "v2")}
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', pg_temp.h(:'t2'::jsonb), pg_temp.h(:'c'::jsonb), ${GUARDADO});`,
  "OK / OK / 33",
);

caso(
  "F3 deshechas las dos por «Precio o costo», la vieja primero, no vuelve ninguno de los dos",
  `${TANDA("t1", 20)}
   ${TANDA("t2", 33, "v2")}
   ${DESHACE("c1", "t1")}
   ${DESHACE("c2", "t2")}
   select concat_ws(' / ', pg_temp.h(:'c1'::jsonb), pg_temp.h(:'c2'::jsonb), ${GUARDADO});`,
  "OK / OK / -",
);

caso(
  "F4 corregida primero la talla y reusado el costo, al deshacer por «Precio o costo» ese costo se va igual",
  `${TANDA("t1", 33)}
   ${DESHACE("c1", "t1", "Talla")}
   ${TANDA("t2", null)}
   ${DESHACE("c2", "t2")}
   select concat_ws(' / ', pg_temp.h(:'t2'::jsonb), pg_temp.h(:'c2'::jsonb), ${GUARDADO});`,
  "OK / OK / -",
);

caso(
  "F5 el costo que dejó otra pantalla vuelve si se deshace la tanda que lo reemplazó",
  `${YA_GUARDADO("prod", 30)}
   ${TANDA("t1", 33)}
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'c'::jsonb), ${GUARDADO});`,
  "OK / OK / 30",
);

caso(
  "F6 un costo guardado por talla y color, usado en la tanda, también deja de estarlo",
  `${YA_GUARDADO("v", 33)}
   ${TANDA("t1", null)}
   select ${ENTRADAS_A(33)} as entraron \\gset
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), :'entraron', pg_temp.h(:'c'::jsonb),
     (select (k.costos_prendas ? lower(:'v'))::text from retail.despacho_conteos k where k.despacho_id = :'d'));`,
  "OK / 4 / OK / false",
);

caso(
  "F7 vuelto a escribir un costo anterior (20, 33, 20), deshacer por «Precio o costo» devuelve el 33 y después ninguno",
  `${TANDA("t1", 20)}
   ${TANDA("t2", 33, "v2")}
   ${TANDA("t3", 20)}
   ${DESHACE("c1", "t3")}
   select ${GUARDADO} as primero \\gset
   ${DESHACE("c2", "t2")}
   select concat_ws(' / ', pg_temp.h(:'c1'::jsonb), pg_temp.h(:'c2'::jsonb), :'primero', ${GUARDADO});`,
  "OK / OK / 33 / -",
);

caso(
  "G1 deshacer por «Precio o costo» una tanda que entró sin costo no rompe nada",
  `${COMO_ANTES}
   ${TANDA("t1", null)}
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'c'::jsonb), ${GUARDADO}, ${FICHA});`,
  "OK / OK / - / 25.00",
);

caso(
  "T1 la S tenía S/ 40 propios y al llevar se escribe 25: entra a 25 y ese pasa a ser el suyo",
  `${YA_GUARDADO("v", 40)}
   ${TANDA("t1", 25)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), ${ENTRADAS_A(25)}, ${ENTRADAS_A(40)}, ${GUARDADO}, ${GUARDADO_DE("v")}, ${FICHA});`,
  "OK / 4 / 0 / 25 / 25 / 25.00",
);

caso(
  "T2 sin escribir nada, la S sigue entrando con su costo propio",
  `${YA_GUARDADO("v", 40)}
   ${TANDA("t1", null)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), ${ENTRADAS_A(40)}, ${GUARDADO_DE("v")});`,
  "OK / 4 / 40",
);

caso(
  "T3 lo escrito se queda: la tanda siguiente de la S, sin escribir, ya no vuelve al costo viejo",
  `${YA_GUARDADO("v", 40)}
   ${TANDA("t1", 25)}
   ${TANDA("t2", null)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'t2'::jsonb), ${ENTRADAS_A(25)}, ${ENTRADAS_A(40)});`,
  "OK / OK / 8 / 0",
);

caso(
  "T4 la M, que no salía en esa tanda, conserva su costo propio",
  `${YA_GUARDADO_S_Y_M(40, 45)}
   ${TANDA("t1", 25)}
   ${TANDA("t2", null, "v2")}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), pg_temp.h(:'t2'::jsonb), ${GUARDADO_DE("v")}, ${GUARDADO_DE("v2")}, ${ENTRADAS_A(25)}, ${ENTRADAS_A(45)});`,
  "OK / OK / 25 / 45 / 4 / 4",
);

caso(
  "T5 deshecha por «Precio o costo», la S recupera su costo propio y el escrito no queda en ninguna parte",
  `${YA_GUARDADO_S_Y_M(40, 45)}
   ${TANDA("t1", 25)}
   ${DESHACE("c", "t1")}
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), ${GUARDADO}, ${GUARDADO_DE("v")}, ${GUARDADO_DE("v2")});`,
  "OK / - / 40 / 45",
);

caso(
  "T6 deshecha por «Talla», el costo escrito sigue siendo el de la S",
  `${YA_GUARDADO("v", 40)}
   ${TANDA("t1", 25)}
   ${DESHACE("c", "t1", "Talla")}
   ${TANDA("t2", null)}
   select concat_ws(' / ', pg_temp.h(:'c'::jsonb), pg_temp.h(:'t2'::jsonb), ${GUARDADO_DE("v")}, ${ENTRADAS_A(25)});`,
  "OK / OK / 25 / 4",
);

caso(
  "T7 dos costos escritos seguidos (25, 30), deshechos del último al primero, devuelven 25 y después 40",
  `${YA_GUARDADO("v", 40)}
   ${TANDA("t1", 25)}
   ${TANDA("t2", 30)}
   ${DESHACE("c2", "t2")}
   select ${GUARDADO_DE("v")} as primero \\gset
   ${DESHACE("c1", "t1")}
   select concat_ws(' / ', pg_temp.h(:'c2'::jsonb), pg_temp.h(:'c1'::jsonb), :'primero', ${GUARDADO_DE("v")});`,
  "OK / OK / 25 / 40",
);

// De la misma talla solo se deshace de la última a la primera (`revertir_costo_mezclado`); de tallas distintas, en cualquier orden.
caso(
  "T8 una tanda de S (25) y otra de M (30), deshecha primero la vieja: cada talla recupera la suya y no queda ningún costo escrito",
  `${YA_GUARDADO_S_Y_M(40, 45)}
   ${TANDA("t1", 25)}
   ${TANDA("t2", 30, "v2")}
   ${DESHACE("c1", "t1")}
   select concat_ws(' / ', ${GUARDADO_DE("v")}, ${GUARDADO}) as medio \\gset
   ${DESHACE("c2", "t2")}
   select concat_ws(' / ', pg_temp.h(:'c1'::jsonb), pg_temp.h(:'c2'::jsonb), :'medio', ${GUARDADO_DE("v")}, ${GUARDADO_DE("v2")}, ${GUARDADO});`,
  "OK / OK / 40 / 30 / 40 / 45 / -",
);

caso(
  "T9 escribir un costo no inventa costos por talla donde no había",
  `${TANDA("t1", 33)}
   select concat_ws(' / ', pg_temp.h(:'t1'::jsonb), ${GUARDADO}, ${GUARDADO_DE("v")});`,
  "OK / 33 / -",
);

// El rol de prueba y la entrada del día (sin ella no puede firmar) nacen y mueren con la transacción del caso.
const SOLO_RECIBE = `
reset role;
select p.id as recibe_p from public.personas p where p.auth_user_id = '${RECIBE}' \\gset
insert into retail.roles (nombre) values ('ZZ Prueba costo ' || substr(md5(random()::text), 1, 8)) returning id as rol \\gset
insert into retail.rol_modulos (rol_id, modulo) values (:'rol', 'recibir');
update retail.colaboradores set rol_id = :'rol' where persona_id = :'recibe_p';
create table if not exists public.marcajes (persona_id uuid, sede_id uuid, tipo text, timestamp_marca timestamptz,
  fecha_jornada date, anulada_at timestamptz);
create table if not exists public.jornadas (persona_id uuid, sede_id uuid, fecha date, estado text);
insert into public.marcajes (persona_id, sede_id, tipo, timestamp_marca, fecha_jornada)
  select :'recibe_p', u.sede_dynamic_id, 'entrada', now() - interval '1 second', (now() at time zone 'America/Lima')::date
  from retail.ubicaciones u where u.id = :'tru';
`;

caso(
  "P1 quien solo recibe no ve el dinero de Compras, deshace por «Precio o costo» y escribe el costo correcto en la tanda siguiente",
  `${SOLO_RECIBE}
   ${TANDA("t1", 33)}
   ${SOY_RECIBE}
   select retail.fn_puede_ver_dinero_de_compras()::text as ve_dinero \\gset
   ${DESHACE("c", "t1", "Precio o costo", SOY_RECIBE)}
   select ${GUARDADO} as guardado \\gset
   ${TANDA("t2", 30, "v", SOY_RECIBE)}
   select concat_ws(' / ', :'ve_dinero', pg_temp.h(:'c'::jsonb), :'guardado', pg_temp.h(:'t2'::jsonb), ${GUARDADO}, ${ENTRADAS_A(30)}, ${FICHA});`,
  "false / OK / - / OK / 30 / 4 / 30.00",
);

console.log(`\n${casos - fallas}/${casos} casos bien${fallas ? ` — ${fallas} en rojo` : ""} (contenedor: ${CONTENEDOR}, base: ${BASE})`);
process.exit(fallas ? 1 : 0);
