#!/usr/bin/env node
/**
 * Caja lee menos veces la base y muestra lo mismo (ADR-0764). Sin migración: es la auditoría de lo que la web ahora da por cierto.
 *
 * QUÉ PRUEBA. Al abrir Caja, la web dejó de pedir tres cosas por separado y las saca de una lectura que ya hacía. Cada una vale solo
 * mientras la base se porte como hoy; si alguien cambia la función o la política, esto sale en rojo antes de que Caja muestre otra cosa:
 *   · GASTOS. La tarjeta «Gastos del turno» pedía `fn_gastos_de_caja(sede, hoy)`. Ahora toma los de hoy de la lista de 90 días que ya
 *     se lee para el mosaico del gasto rápido (`fn_gastos_de_caja(sede, hoy - 90)`, quedándose con `fecha >= hoy`). Tienen que ser las
 *     MISMAS filas en el MISMO orden, para quien ve todos los gastos y para quien solo ve los del cajón y del Yape o el Plin.
 *   · NOMBRES. Cada lista preguntaba sus nombres a `fn_nombres_personas`. Ahora se pregunta una vez por todas las personas juntas:
 *     la respuesta de la unión tiene que ser la unión de las respuestas.
 *   · CIERRES. Cada cierre se leía en cuatro consultas (el cierre, su fondo, sus traslados y el fondo que regía). Ahora viaja en una,
 *     con los traslados embebidos. Aquí se escriben las dos formas en SQL y se comparan con las políticas de cada cuenta
 *     (`cajas_select`, `caja_traslados_select`). No pasa por PostgREST: compara lo que la base le deja ver a cada cuenta.
 *
 * LAS CUENTAS. El líder (ve todo), una terminal de ventas y un integrante de Lima (manejan la caja abierta de Lima, sin el módulo
 * Gastos), la integrante de Trujillo (no ve la caja de Lima), y sin sesión. En tres días (ayer, hoy y mañana, por si el reloj del
 * servidor web y el de la base no dicen el mismo día) y en dos sedes.
 *
 * EL CONTROL. Dentro de la misma transacción se rompe la base a propósito y la comparación tiene que notarlo:
 *   · una `fn_gastos_de_caja` que recorta por el día en que se REGISTRÓ el gasto y no por su fecha;
 *   · una `fn_nombres_personas` que no responde si le piden más de dos personas;
 *   · los traslados de un cierre en el orden contrario.
 * Con `--romper gastos` o `--romper nombres` la base rota se usa en la comparación de verdad: la prueba tiene que salir en rojo.
 *
 * CÓMO. Mismo patrón que `mi_sesion.mjs`: todo en UNA transacción con ROLLBACK (las cuentas, las cajas y los gastos se crean dentro
 * y desaparecen); la sesión se simula con `set local request.jwt.claims` y `set local role authenticated`. Las fechas son relativas
 * a hoy (`fn_hoy_lima()`): no caduca.
 *
 * USO
 *   node scripts/pruebas/caja_lecturas_compartidas.mjs                 → contra la base `postgres` del stack local
 *   node scripts/pruebas/caja_lecturas_compartidas.mjs --base cayla_x  → contra otra base del mismo contenedor
 *   … --romper gastos | --romper nombres                               → con la base rota a propósito (tiene que fallar)
 */

import { execFileSync } from "node:child_process";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const arg = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const BASE = arg("--base") ?? "postgres";
const ROMPER = arg("--romper");
if (ROMPER && !["gastos", "nombres"].includes(ROMPER)) {
  console.log("--romper acepta «gastos» o «nombres».");
  process.exit(2);
}

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] }
  );
}

// Seed local: Felipe (Admin y líder) y Micaela (integrante de Trujillo). Las demás cuentas se crean dentro.
const FELIPE = "22222222-2222-4222-8222-000000000001";
const MICAELA = "22222222-2222-4222-8222-000000000003";
const id = (n) => `66666666-6666-4666-8666-0000000000${n}`;
const TERMINAL_LIMA = id("01");
const INTEGRANTE_LIMA = id("02");
const SIN_FILA = id("03");
const caja = (n) => `55555555-5555-4555-8555-00000000000${n}`;

const PRELUDIO = `
begin;
set local search_path = retail, public, extensions;
create temp table ids as
  select (select id from retail.ubicaciones where nombre = 'Tienda Trujillo') as tru,
         (select id from retail.ubicaciones where nombre = 'Tienda Lima') as lim,
         (select id from public.personas where auth_user_id = '${FELIPE}') as felipe,
         (select id from public.personas where auth_user_id = '${MICAELA}') as micaela,
         retail.fn_hoy_lima() as hoy,
         (select codigo from retail.categorias_gasto where activo order by orden limit 1) as categoria,
         retail.fn_rol_por_clave('integrante') as r_integ,
         retail.fn_rol_por_clave('terminal_ventas') as r_tv;
grant select on ids to authenticated;

-- Las cuentas: una terminal de ventas y un integrante en Lima, y una cuenta que entra pero no es de nadie.
insert into auth.users (id, aud, role, email) values
  ('${TERMINAL_LIMA}', 'authenticated', 'authenticated', 'terminal-lima@prueba-caja-lecturas.local'),
  ('${INTEGRANTE_LIMA}', 'authenticated', 'authenticated', 'integrante-lima@prueba-caja-lecturas.local'),
  ('${SIN_FILA}', 'authenticated', 'authenticated', 'sin-fila@prueba-caja-lecturas.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
  select lim, 'Terminal Ventas LIM (prueba caja_lecturas)', r_tv, '${TERMINAL_LIMA}', true from ids;
insert into public.personas (id, auth_user_id, nombres, apellidos, rol, estado, sede_base_id)
  values ('${INTEGRANTE_LIMA}', '${INTEGRANTE_LIMA}', 'Lía', 'Prueba', 'integrante', 'activo',
          (select u.sede_dynamic_id from retail.ubicaciones u where u.id = (select lim from ids)));
insert into retail.colaboradores (persona_id, rol, estado, ubicacion_asignada_id, rol_id)
  values ('${INTEGRANTE_LIMA}', 'colaborador', 'activo', (select lim from ids), (select r_integ from ids));

-- Lima con su caja abierta (el seed la trae; si no, se abre): sin ella, quien no tiene el módulo Gastos no ve ninguno.
insert into retail.cajas (ubicacion_id, estado, monto_apertura, abierta_por, abierta_en)
  select lim, 'abierta', 100, felipe, now() from ids
   where not exists (select 1 from retail.cajas c where c.ubicacion_id = (select lim from ids) and c.estado = 'abierta');

-- Cinco cierres: con fondo y sin él, con el fondo que regía y sin él, con dos traslados, con uno y con ninguno.
insert into retail.cajas (id, ubicacion_id, estado, monto_apertura, abierta_por, abierta_en, monto_cierre_sistema, monto_cierre_real, diferencia,
                          cerrada_por, cerrada_en, nota, monto_fondo, monto_apertura_esperado, motivo_diferencia_apertura, fondo_requerido)
select v.id::uuid, case v.sede when 'lim' then i.lim else i.tru end, 'cerrada', v.apertura, i.felipe, now() - make_interval(hours => v.horas + 8),
       v.sistema, v.contado, v.contado - v.sistema, case v.sede when 'lim' then i.felipe else i.micaela end, now() - make_interval(hours => v.horas),
       v.nota, v.fondo, v.esperado, v.motivo, v.requerido
  from ids i, (values
    ('${caja(1)}', 'lim', 100.00, 900.00, 898.50,  3, 'faltó 1.50', 100.00, 100.00, null, 150.00),
    ('${caja(2)}', 'lim', 120.00, 500.00, 500.00, 27, null, 120.00, 100.00, 'se dejó más sencillo', null),
    ('${caja(3)}', 'lim', 100.00, 300.00, 300.00, 51, null, null, null, null, null),
    ('${caja(4)}', 'tru',  80.00, 700.00, 700.00,  5, null, 80.00, 80.00, null, 80.00),
    ('${caja(5)}', 'tru',  80.00, 400.00, 401.00, 29, 'sobró 1', 80.00, 80.00, null, 100.00)
  ) as v(id, sede, apertura, sistema, contado, horas, nota, fondo, esperado, motivo, requerido);
insert into retail.caja_traslados (caja_id, destino, monto, referencia, registrado_por, creado_en)
select v.caja::uuid, v.destino, v.monto, v.referencia, i.felipe, now() - make_interval(mins => v.hace)
  from ids i, (values
    ('${caja(1)}', 'banco', 500.00, 'op 123', 190),
    ('${caja(1)}', 'caja_fuerte', 298.50, null, 185),
    ('${caja(2)}', 'lider', 380.00, 'Sandra lo llevó', 1600),
    ('${caja(4)}', 'banco', 620.00, null, 290)
  ) as v(caja, destino, monto, referencia, hace);

-- Gastos de Lima: de hoy (del cajón, por Yape, por Plin y por transferencia), de ayer, de hace un mes, del borde de los 90 días y de
-- más allá. El de ayer se REGISTRÓ hoy: es el que delata a una función que recorte por el día de registro. Y uno de Trujillo.
with egreso as (
  insert into retail.caja_movimientos (caja_id, tipo, monto, motivo, usuario_id)
  select c.id, 'egreso', 12.00, 'Prueba caja_lecturas: taxi', i.felipe from ids i join retail.cajas c on c.ubicacion_id = i.lim and c.estado = 'abierta'
  returning id)
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, medio_pago, caja_movimiento_id, registrado_por)
select i.lim, i.categoria, 'Prueba caja_lecturas: del cajón', i.hoy, 12.00, 'efectivo', egreso.id, i.felipe from ids i, egreso;
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, medio_pago, registrado_por, created_at)
select case v.sede when 'lim' then i.lim else i.tru end, i.categoria, 'Prueba caja_lecturas: ' || v.descripcion, i.hoy - v.dias, v.monto, v.medio, i.felipe,
       -- Todos se REGISTRAN hoy al mediodía de Lima (no «hace un rato»: pasada la medianoche caerían en ayer y el control no mordería).
       (i.hoy::timestamp + make_interval(hours => 12, mins => v.hace)) at time zone 'America/Lima'
  from ids i, (values
    ('lim', 'yape de hoy', 0, 8.00, 'yape', 50),
    ('lim', 'plin de hoy', 0, 9.00, 'plin', 40),
    ('lim', 'transferencia de hoy', 0, 30.00, 'transferencia', 30),
    ('lim', 'yape de ayer, registrado hoy', 1, 7.00, 'yape', 20),
    ('lim', 'yape de hace un mes', 30, 6.00, 'yape', 10),
    ('lim', 'yape de hace 90 días', 90, 5.00, 'yape', 9),
    ('lim', 'yape de hace 91 días', 91, 4.00, 'yape', 8),
    ('tru', 'yape de hoy en Trujillo', 0, 3.00, 'yape', 7)
  ) as v(sede, descripcion, dias, monto, medio, hace);

-- LO DE ANTES: la tarjeta pedía la función con el día. «cuántos:md5» de las filas en su orden, o el error que da.
create function pg_temp.gastos_directo(u uuid, d date) returns text language plpgsql as $f$
begin
  return (select count(*) || ':' || coalesce(md5(string_agg((t.id, t.descripcion, t.categoria, t.categoria_nombre, t.fecha, t.monto_total, t.medio_pago, t.caja_movimiento_id, t.comprobante_tipo, t.creado_en)::text, '|' order by t.n)), 'vacio')
            from retail.fn_gastos_de_caja(u, d) with ordinality as t(id, descripcion, categoria, categoria_nombre, fecha, monto_total, medio_pago, caja_movimiento_id, comprobante_tipo, creado_en, n));
exception when others then return 'ERROR:' || sqlstate;
end $f$;
-- LO DE AHORA: la lista de 90 días (la del mosaico) y, de ella, las de ese día en adelante. Es lo que hace la web (leerVecinasDelTablero).
create function pg_temp.gastos_de_la_lista(u uuid, d date) returns text language plpgsql as $f$
begin
  return (select count(*) || ':' || coalesce(md5(string_agg((t.id, t.descripcion, t.categoria, t.categoria_nombre, t.fecha, t.monto_total, t.medio_pago, t.caja_movimiento_id, t.comprobante_tipo, t.creado_en)::text, '|' order by t.n)), 'vacio')
            from retail.fn_gastos_de_caja(u, d - 90) with ordinality as t(id, descripcion, categoria, categoria_nombre, fecha, monto_total, medio_pago, caja_movimiento_id, comprobante_tipo, creado_en, n)
           where t.fecha >= d);
exception when others then return 'ERROR:' || sqlstate;
end $f$;

-- Los nombres: de una vez para todos, o por partes (como preguntaba cada lista) y juntando lo que respondió cada una.
create function pg_temp.nombres_juntos(a uuid[], b uuid[], c uuid[]) returns text language sql as $f$
  select count(*) || ':' || coalesce(md5(string_agg(n.id || '=' || n.nombre, ',' order by n.id)), 'vacio') from retail.fn_nombres_personas(a || b || c) n
$f$;
create function pg_temp.nombres_por_partes(a uuid[], b uuid[], c uuid[]) returns text language sql as $f$
  select count(*) || ':' || coalesce(md5(string_agg(n.id || '=' || n.nombre, ',' order by n.id)), 'vacio')
    from (select * from retail.fn_nombres_personas(a) union select * from retail.fn_nombres_personas(b) union select * from retail.fn_nombres_personas(c)) n
$f$;

-- Los cierres en cuatro consultas, como antes: el cierre; y con sus ids, lo de ADR-0186, los traslados y el fondo que regía.
create function pg_temp.cierres_en_cuatro(u uuid, limite int) returns text language sql as $f$
  with base as (
    select c.id, c.ubicacion_id, c.monto_apertura, c.abierta_en, c.abierta_por, c.monto_cierre_sistema, c.monto_cierre_real, c.diferencia, c.cerrada_en, c.cerrada_por, c.nota, c.es_prueba
      from retail.cajas c
     where c.estado = 'cerrada' and c.es_prueba = false and (u is null or c.ubicacion_id = u)
     order by c.cerrada_en desc limit limite),
  extras as (select c.id, c.monto_fondo, c.monto_apertura_esperado, c.motivo_diferencia_apertura from retail.cajas c where c.id in (select id from base)),
  traslados as (select t.caja_id, t.destino, t.monto, t.referencia, t.creado_en from retail.caja_traslados t where t.caja_id in (select id from base)),
  requerido as (select c.id, c.fondo_requerido from retail.cajas c where c.id in (select id from base))
  select count(*) || ':' || coalesce(md5(string_agg(x.linea, E'\\n' order by x.cerrada_en desc, x.id)), 'vacio')
    from (select b.cerrada_en, b.id,
                 concat_ws('|', b.id, b.ubicacion_id, b.monto_apertura, b.abierta_en, coalesce(b.abierta_por::text, '-'), b.monto_cierre_sistema, b.monto_cierre_real, b.diferencia,
                           coalesce(b.cerrada_por::text, '-'), coalesce(b.nota, '-'), b.es_prueba,
                           coalesce(e.monto_fondo::text, '-'), coalesce(r.fondo_requerido::text, '-'), coalesce(e.monto_apertura_esperado::text, '-'), coalesce(e.motivo_diferencia_apertura, '-'),
                           coalesce((select string_agg(concat_ws('~', t.destino, t.monto, coalesce(t.referencia, '-')), ';' order by t.creado_en) from traslados t where t.caja_id = b.id), 'sin traslados')) as linea
            from base b left join extras e on e.id = b.id left join requerido r on r.id = b.id) x
$f$;
-- Los cierres en una: cada fila con lo suyo y sus traslados adentro, en el orden en que se registraron (al_reves es el control).
create function pg_temp.cierres_en_una(u uuid, limite int, al_reves boolean default false) returns text language sql as $f$
  select count(*) || ':' || coalesce(md5(string_agg(x.linea, E'\\n' order by x.cerrada_en desc, x.id)), 'vacio')
    from (select c.cerrada_en, c.id,
                 concat_ws('|', c.id, c.ubicacion_id, c.monto_apertura, c.abierta_en, coalesce(c.abierta_por::text, '-'), c.monto_cierre_sistema, c.monto_cierre_real, c.diferencia,
                           coalesce(c.cerrada_por::text, '-'), coalesce(c.nota, '-'), c.es_prueba,
                           coalesce(c.monto_fondo::text, '-'), coalesce(c.fondo_requerido::text, '-'), coalesce(c.monto_apertura_esperado::text, '-'), coalesce(c.motivo_diferencia_apertura, '-'),
                           coalesce((select string_agg(concat_ws('~', t.destino, t.monto, coalesce(t.referencia, '-')), ';'
                                                       order by case when al_reves then t.creado_en end desc, case when not al_reves then t.creado_en end)
                                       from retail.caja_traslados t where t.caja_id = c.id), 'sin traslados')) as linea
            from retail.cajas c
           where c.estado = 'cerrada' and c.es_prueba = false and (u is null or c.ubicacion_id = u)
           order by c.cerrada_en desc limit limite) x
$f$;
`;

// LA BASE ROTA A PROPÓSITO. Una `fn_gastos_de_caja` que recorta por el día en que se registró el gasto (lo demás, como la de verdad):
// el gasto de ayer registrado hoy entra a «hoy» si se le pide el día, y no entra si se filtra la lista por su fecha.
const ROMPER_GASTOS = `
create or replace function retail.fn_gastos_de_caja(p_ubicacion_id uuid, p_desde date)
returns table (id uuid, descripcion text, categoria text, categoria_nombre text, fecha date, monto_total numeric, medio_pago text, caja_movimiento_id uuid, comprobante_tipo text, creado_en timestamptz)
language plpgsql stable security definer set search_path = retail, public, extensions as $rota$
#variable_conflict use_column
declare
  v_todo boolean := p_ubicacion_id is not null and retail.fn_gastos_puede(p_ubicacion_id);
  v_hoy date := retail.fn_hoy_lima();
begin
  if not v_todo and not retail.fn_gastos_desde_caja_puede(p_ubicacion_id) then
    raise exception 'Ver los gastos de esta tienda necesita su caja abierta o el módulo Gastos.' using errcode = '42501';
  end if;
  return query
  select g.id, g.descripcion, g.categoria, k.nombre, g.fecha, g.monto_total, m.medio, g.caja_movimiento_id, coalesce(c.tipo, gv.papel), g.created_at
    from retail.gastos g
    join retail.categorias_gasto k on k.codigo = g.categoria
    left join retail.compras c on c.id = g.compra_id
    left join retail.gastos_viaje gv on gv.gasto_id = g.id
    cross join lateral (
      select coalesce(g.medio_pago, (select x.metodo from retail.compra_pagos x where x.compra_id = g.compra_id order by x.fecha, x.created_at limit 1)) as medio
    ) m
   where g.ubicacion_id = p_ubicacion_id
     and g.estado = 'vigente'
     and (g.created_at at time zone 'America/Lima')::date between greatest(p_desde, v_hoy - 90) and v_hoy
     and (v_todo or g.caja_movimiento_id is not null or m.medio in ('yape', 'plin'))
   order by g.fecha desc, g.created_at desc, g.id;
end $rota$;
`;
// Una `fn_nombres_personas` con tope: si le piden más de dos personas, no responde.
const ROMPER_NOMBRES = `
create or replace function retail.fn_nombres_personas(p_ids uuid[])
returns table (id uuid, nombre text) language sql stable security definer set search_path = retail, public, extensions as $rota$
  select id, nombres || ' ' || apellidos from public.personas
   where id = any(p_ids) and cardinality(p_ids) <= 2
     and (auth.uid() is null or retail.fn_tiene_acceso_retail());
$rota$;
`;

const CUENTAS = [
  ["líder (Felipe)", FELIPE],
  ["terminal de ventas de Lima", TERMINAL_LIMA],
  ["integrante de Lima", INTEGRANTE_LIMA],
  ["integrante de Trujillo (Micaela)", MICAELA],
  ["cuenta sin fila", SIN_FILA],
  ["sin sesión", null],
];
const sesionDe = (uid) =>
  uid
    ? `set local request.jwt.claim.sub = '${uid}';\nset local request.jwt.claims = '{"sub":"${uid}","role":"authenticated"}';\n`
    : `set local request.jwt.claim.sub = '';\nset local request.jwt.claims = '';\n`;

// Cada comparación es una línea «antes ahora». El orden de esta lista es el orden de las líneas que devuelve cada cuenta.
const DIAS = [
  ["ayer", "hoy - 1"],
  ["hoy", "hoy"],
  ["mañana", "hoy + 1"],
];
const SEDES = [
  ["Lima", "lim"],
  ["Trujillo", "tru"],
];
const GASTOS = SEDES.flatMap(([sede, col]) => DIAS.map(([dia, expr]) => ({ nombre: `gastos de ${sede} desde ${dia}`, sql: `select pg_temp.gastos_directo(${col}, ${expr}) || ' ' || pg_temp.gastos_de_la_lista(${col}, ${expr}) from ids;` })));
// Tres listas de personas que se pisan entre sí, con una que no existe: como los movimientos, los cierres y las ventas de una caja.
const LISTAS = `array[felipe, micaela], array[micaela, '${INTEGRANTE_LIMA}'::uuid], array['${INTEGRANTE_LIMA}'::uuid, '00000000-0000-4000-8000-000000000000'::uuid, felipe]`;
const NOMBRES = [{ nombre: "los nombres de todas las personas de una vez", sql: `select pg_temp.nombres_por_partes(${LISTAS}) || ' ' || pg_temp.nombres_juntos(${LISTAS}) from ids;` }];
const CIERRES = [
  ["los últimos 60 cierres de todas las sedes", "null::uuid, 60"],
  ["los últimos 7 cierres de Lima", "lim, 7"],
  ["los últimos 7 cierres de Trujillo", "tru, 7"],
  ["los últimos 2 cierres de Lima", "lim, 2"],
].map(([nombre, args]) => ({ nombre, sql: `select pg_temp.cierres_en_cuatro(${args}) || ' ' || pg_temp.cierres_en_una(${args}) from ids;` }));
const COMPARACIONES = [...GASTOS, ...NOMBRES, ...CIERRES];

const porCuenta = CUENTAS.map(([, uid]) => `${sesionDe(uid)}set local role authenticated;\n${COMPARACIONES.map((c) => c.sql).join("\n")}\nreset role;`).join("\n");
// El control: como el líder, con la base rota. Tres líneas «antes ahora» que tienen que salir DISTINTAS.
const CONTROL = `
${sesionDe(FELIPE)}
${ROMPER_GASTOS}
set local role authenticated;
select pg_temp.gastos_directo(lim, hoy) || ' ' || pg_temp.gastos_de_la_lista(lim, hoy) from ids;
reset role;
${ROMPER_NOMBRES}
set local role authenticated;
select pg_temp.nombres_por_partes(${LISTAS}) || ' ' || pg_temp.nombres_juntos(${LISTAS}) from ids;
select pg_temp.cierres_en_cuatro(lim, 7) || ' ' || pg_temp.cierres_en_una(lim, 7, true) from ids;
reset role;`;

let fallas = 0;
let casos = 0;
const bien = (nombre) => {
  casos++;
  console.log(`✓ ${nombre}`);
};
const mal = (nombre, detalle) => {
  casos++;
  fallas++;
  console.log(`✗ ${nombre}\n    ${detalle}`);
};

let salida;
try {
  const rota = ROMPER === "gastos" ? ROMPER_GASTOS : ROMPER === "nombres" ? ROMPER_NOMBRES : "";
  salida = psql(`${PRELUDIO}\n${rota}\n${porCuenta}\n${CONTROL}\nrollback;`).trim().split("\n");
} catch (e) {
  console.log(`✗ no se pudo correr la prueba\n    ${(e.stderr ?? e.message).split("\n").find((l) => l.includes("ERROR")) ?? e.message}`);
  process.exit(1);
}

const N = COMPARACIONES.length;
const lineaDe = (cuenta, comparacion) => (salida[CUENTAS.findIndex(([n]) => n === cuenta) * N + COMPARACIONES.findIndex((c) => c.nombre === comparacion)] ?? "").split(" ");

CUENTAS.forEach(([cuenta], k) => {
  const distintas = [];
  salida.slice(k * N, k * N + N).forEach((linea, j) => {
    const [antes, ahora] = linea.split(" ");
    if (!antes || antes !== ahora) distintas.push(`${COMPARACIONES[j].nombre}: antes ${antes ?? "—"}, ahora ${ahora ?? "—"}`);
  });
  if (distintas.length === 0) bien(`${cuenta}: las ${N} lecturas dan lo mismo que antes (gastos en 2 sedes y 3 días, nombres, cierres)`);
  else mal(`${cuenta}: las lecturas dan lo mismo que antes`, distintas.join("\n    "));
});

// Que la prueba muerda: cada cuenta tiene que haber visto lo que le toca (si el preludio no creara los datos, todo saldría «igual» por vacío).
const esperado = [
  ["líder (Felipe)", "gastos de Lima desde hoy", /^4:/, "los 4 de hoy (cajón, Yape, Plin y transferencia)"],
  ["líder (Felipe)", "gastos de Lima desde ayer", /^[56]:/, "los de hoy y los de ayer"],
  ["líder (Felipe)", "gastos de Lima desde mañana", /^0:vacio$/, "ninguno"],
  ["líder (Felipe)", "gastos de Trujillo desde hoy", /^1:/, "el de Trujillo"],
  ["terminal de ventas de Lima", "gastos de Lima desde hoy", /^3:/, "los 3 del cajón y de las apps (sin la transferencia)"],
  ["integrante de Lima", "gastos de Lima desde hoy", /^3:/, "los 3 del cajón y de las apps (sin la transferencia)"],
  ["terminal de ventas de Lima", "gastos de Trujillo desde hoy", /^ERROR:42501$/, "que no puede ver los de otra tienda"],
  ["integrante de Trujillo (Micaela)", "gastos de Lima desde hoy", /^ERROR:42501$/, "que no puede ver los de otra tienda"],
  ["sin sesión", "gastos de Lima desde hoy", /^ERROR:42501$/, "que no puede"],
  ["líder (Felipe)", "los nombres de todas las personas de una vez", /^3:/, "las 3 personas que existen, sin la que no existe"],
  ["cuenta sin fila", "los nombres de todas las personas de una vez", /^0:vacio$/, "ninguna"],
  ["líder (Felipe)", "los últimos 7 cierres de Lima", /^[3-7]:/, "los 3 cierres de Lima de la prueba, al menos"],
  ["líder (Felipe)", "los últimos 2 cierres de Lima", /^2:/, "2"],
  ["integrante de Trujillo (Micaela)", "los últimos 7 cierres de Lima", /^0:vacio$/, "ninguno: no es su sede"],
  ["integrante de Trujillo (Micaela)", "los últimos 7 cierres de Trujillo", /^[2-7]:/, "los 2 de Trujillo de la prueba, al menos"],
];
for (const [cuenta, comparacion, patron, que] of esperado) {
  const [antes] = lineaDe(cuenta, comparacion);
  if (patron.test(antes ?? "")) bien(`${cuenta}, ${comparacion}: ve ${que}`);
  else mal(`${cuenta}, ${comparacion}: ve ${que}`, `obtenido: ${antes}`);
}

// El control: con la base rota, las dos formas tienen que dar distinto.
const control = salida.slice(CUENTAS.length * N).map((l) => l.split(" "));
[
  "CONTROL: una fn_gastos_de_caja que recorta por el día de registro se nota (el gasto de ayer registrado hoy)",
  "CONTROL: una fn_nombres_personas con tope se nota (la unión responde menos que las partes)",
  "CONTROL: los traslados de un cierre en otro orden se notan",
].forEach((nombre, k) => {
  const [antes, ahora] = control[k] ?? [];
  if (antes && ahora && antes !== ahora) bien(nombre);
  else mal(nombre, `las dos formas dieron lo mismo (${antes} y ${ahora}): la comparación no muerde`);
});

console.log(`\n${casos - fallas}/${casos} casos en verde${fallas ? ` — ${fallas} en rojo` : ""} (base: ${BASE}${ROMPER ? `, con ${ROMPER} rotos a propósito` : ""})`);
process.exit(fallas ? 1 : 0);
