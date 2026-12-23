#!/usr/bin/env node
/**
 * El libro diario en UNA lectura (ADR-0761; `20261223025000_diario_en_una_lectura.sql`): `fn_diario_entero` devuelve exactamente las filas
 * de `fn_diario`, en el orden con que la web las paginaba, para cada cuenta que pregunta.
 *
 * POR QUÉ. La web leía `fn_diario` por páginas de 1.000 (PostgREST corta ahí) y cada página volvía a calcular el diario entero. La puerta
 * nueva lo calcula una vez y lo devuelve en un solo valor `json`. Es el libro del contador y el «De dónde sale» de cada cifra: una línea de
 * menos, repetida o en otro orden no se nota a simple vista, así que se compara todo.
 *
 * QUÉ PRUEBA
 *   · Las mismas filas, con las mismas columnas y en el mismo orden (`ORDEN_DIARIO` de la web): md5 del diario leído y ordenado contra el
 *     arreglo de la puerta, elemento por elemento. Como líder, como integrante con «Reportes financieros», como terminal de una sola sede y
 *     sin cuenta; CAYLA entera y por sede; el mes en curso, el anterior, un día, un rango vacío y uno al revés.
 *   · Lo que la web hacía a mano: las páginas de 1.000, una detrás de otra, son el arreglo cortado en los mismos tramos.
 *   · Un rango sin líneas es `[]`, no `null`; un error de `fn_diario` (sin permiso, rango inválido) sale igual por la puerta.
 *   · LA FOTO DEL DIARIO SIGUE SIENDO EL DIARIO (ADR-0633 y ADR-0757): el mes anterior leído de su foto, armado en vivo y tal como está
 *     guardado en `diario_foto_lineas` son las mismas líneas, una por una; y el vigía de las fotos no encuentra diferencia.
 *   · Permisos como `fn_diario`: la llama quien tiene sesión, `anon` no; `stable` y `security definer`.
 *   · CONTROL (la prueba puede fallar): contra un diario con una línea de menos, o en otro orden, la comparación SÍ sale distinta; y con un sol
 *     de más en una línea de la foto, el diario en vivo, lo guardado y el vigía dejan de coincidir.
 *
 * CÓMO. Una transacción con ROLLBACK; la sesión se simula con `request.jwt.claims`. La escena agrega gastos de hoy en dos sedes y en la
 * empresa, un cambio pagado con efectivo y Yape (ADR-0753; `_escena_cambio_partido.mjs`), y una venta y un gasto del mes anterior: así los dos
 * meses tienen líneas propias también en una base recién sembrada.
 *
 * USO
 *   node scripts/pruebas/diario_en_una_lectura.mjs                  → contra la base `postgres` del stack local
 *   node scripts/pruebas/diario_en_una_lectura.mjs --base cayla_x   → contra otra base del mismo contenedor (una copia)
 */
import { execFileSync } from "node:child_process";
import { escenaCambioPartido, REVISAR_CAMBIO_PARTIDO } from "./_escena_cambio_partido.mjs";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const i = process.argv.indexOf("--base");
const BASE = i > 0 ? process.argv[i + 1] : "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de una tienda (seed)
const TERMINAL = "44444444-4444-4444-8444-0000000007b1"; // se crea dentro: ve solo su sede
const NADIE = "99999999-9999-4999-8999-999999999999";
// El orden con que la web paginaba `fn_diario` (`ORDEN_DIARIO`, en `apps/web/lib/resultados-reglas.ts`). Si cambia allá, cambia aquí y en la puerta.
const ORDEN = ["fecha", "asiento", "cuenta", "debe", "haber", "origen_id", "regla", "ubicacion_id", "glosa"];
const orden = (alias) => ORDEN.map((c) => `${alias}.${c}`).join(", ");

function psql(sql) {
  return execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"], {
    input: sql,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

let casos = 0;
let fallas = 0;
function esperar(nombre, ok, detalle) {
  casos++;
  if (!ok) fallas++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}${!ok && detalle ? `\n    ${String(detalle).slice(0, 900)}` : ""}`);
}

// Los casos: cada lectura es UNA sentencia (con tope de tiempo). Cada cuenta lee «lo suyo»; el líder y la terminal, además, cada sede.
const e = (columna) => `(select ${columna} from e)`;
const RANGOS = [
  ["mes en curso", "mes", "hoy"],
  ["mes anterior", "mes_ant", "fin_ant"],
  ["un día", "hoy", "hoy"],
  ["vacío", "hoy - 11000", "hoy - 10970"],
  ["al revés", "hoy", "mes_ant"],
];
const SEDES = [
  ["una tienda", "t1"],
  ["la otra tienda", "t2"],
  ["el Taller", "taller"],
];
const CASOS = RANGOS.flatMap(([nombre, desde, hasta]) => [
  ...["lider", "integrante", "terminal", "nadie"].map((q) => `select pg_temp.comparar('${nombre} · lo suyo', '${q}', ${e(desde)}, ${e(hasta)}, null);`),
  ...SEDES.flatMap(([cual, columna]) => ["lider", "terminal"].map((q) => `select pg_temp.comparar('${nombre} · ${cual}', '${q}', ${e(desde)}, ${e(hasta)}, ${e(columna)});`)),
]).join("\n");

const GUION = `
set statement_timeout = '120s';
set lock_timeout = '10s';
begin;
set local search_path = retail, public, extensions;
create temp table e as
select h.hoy, date_trunc('month', h.hoy)::date as mes, (date_trunc('month', h.hoy) - interval '1 month')::date as mes_ant,
       (date_trunc('month', h.hoy) - interval '1 day')::date as fin_ant,
       (select c.ubicacion_asignada_id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${MICAELA}') as t1,
       (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1) as taller,
       null::uuid as t2
  from (select retail.fn_hoy_lima() as hoy) h;
-- La otra tienda: donde opera una empresa aliada, si la hay (ahí el diario pregunta de quién es cada línea); si no, cualquier otra.
update e set t2 = (select u.id from retail.ubicaciones u where u.tipo = 'tienda' and u.activo and u.id <> e.t1
                    order by exists (select 1 from retail.empresa_sedes es where es.ubicacion_id = u.id and es.empresa_id <> retail.fn_empresa_casa_id()) desc, u.nombre limit 1);
insert into retail.rol_modulos (rol_id, modulo)
select r, 'reportes_financieros' from unnest(array[retail.fn_rol_por_clave('integrante'), retail.fn_rol_por_clave('terminal_administrativa')]) r
on conflict do nothing;
insert into auth.users (id, aud, role, email) values ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal@prueba-diario-en-una-lectura.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
select e.t2, 'Terminal (prueba diario en una lectura)', retail.fn_rol_por_clave('terminal_administrativa'), '${TERMINAL}', true from e;
-- Gastos de hoy en dos tiendas, en el Taller y en la empresa: el mes en curso tiene líneas aunque la base esté recién sembrada.
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
select x.u, x.c, x.d, e.hoy, x.v, 0, 'transferencia', 'vigente'
  from e cross join lateral (values (e.t1, 'alquileres', 'Alquiler (prueba diario)', 2360), (e.t2, 'luz', 'Luz (prueba diario)', 236),
                                    (e.taller, 'telas_insumos', 'Tela (prueba diario)', 1180), (null::uuid, 'internet', 'Internet (prueba diario)', 354)) x(u, c, d, v);
-- Una venta y dos gastos del mes anterior, para que su foto tenga líneas.
create temp table v as select gen_random_uuid() as venta, gen_random_uuid() as item, (select id from retail.variantes where sku = 'BLU-EMMA-NEG-M') as prenda;
insert into retail.ventas (id, ubicacion_id, estado, created_at) select v.venta, e.t1, 'completada', (e.mes_ant + 9 + time '12:00') at time zone 'America/Lima' from v, e;
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario) select v.item, v.venta, v.prenda, 1, 59.90, 0, 21.50 from v;
insert into retail.venta_pagos (venta_id, metodo, monto) select v.venta, 'yape', 59.90 from v;
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
select x.u, 'alquileres', 'Alquiler del mes pasado (prueba diario)', e.mes_ant + 4, 1180, 0, 'transferencia', 'vigente'
  from e cross join lateral (values (e.t2), (null::uuid)) x(u);

create temp table r (caso text, quien text, igual boolean, filas bigint, detalle text);
create function pg_temp.soy(p_quien text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', case p_quien
      when 'lider' then '${FELIPE}' when 'integrante' then '${MICAELA}' when 'terminal' then '${TERMINAL}' else '${NADIE}' end,
    'role', 'authenticated')::text, true);
end $f$;
${escenaCambioPartido("(select t2 from e)")}
${REVISAR_CAMBIO_PARTIDO}
-- La foto del mes anterior, encendida y tomada con la escena ya puesta: los casos de ese mes la leen.
update retail.parametros_finanzas set usar_foto_diario = true where id;
delete from retail.diario_vencido_marcas;
select set_config('request.jwt.claims', '{"role":"service_role"}', true) as _servicio \\gset
select retail.tomar_foto_diario(e.mes_ant) ->> 'lineas' as _foto_lineas from e \\gset
select 'FOTO|tomada|' || (:'_foto_lineas'::int > 0 and retail.fn_foto_diario_vale(e.mes_ant)) from e;
-- Un caso: el diario leído y ordenado como lo pedía la web, contra el arreglo de la puerta en su propio orden. Un error también se compara.
create function pg_temp.comparar(p_caso text, p_quien text, p_desde date, p_hasta date, p_sede uuid) returns void language plpgsql as $f$
declare v_a text; v_b text; v_n bigint; v_m bigint; v_ea text; v_eb text; v_tipo text; v_j json;
begin
  perform pg_temp.soy(p_quien);
  begin
    select md5(coalesce(string_agg(row_to_json(d)::text, ',' order by ${orden("d")}), '')), count(*) into v_a, v_n
      from retail.fn_diario(p_desde, p_hasta, p_sede) d;
  exception when others then v_ea := sqlstate || ' ' || sqlerrm;
  end;
  begin
    -- La puerta se llama UNA vez (a una variable): dentro de una consulta, Postgres la repetiría por cada lugar donde se nombra.
    v_j := retail.fn_diario_entero(p_desde, p_hasta, p_sede);
    v_tipo := json_typeof(v_j);
    select md5(coalesce(string_agg(x.linea::text, ',' order by x.n), '')), count(x.n) into v_b, v_m
      from json_array_elements(v_j) with ordinality x(linea, n);
  exception when others then v_eb := sqlstate || ' ' || sqlerrm;
  end;
  insert into r values (p_caso, p_quien,
    case when v_ea is not null or v_eb is not null then v_ea is not distinct from v_eb else v_a = v_b and v_n = v_m and v_tipo = 'array' end,
    case when v_ea is not null then -1 else v_n end, coalesce(v_ea, '') || ' / ' || coalesce(v_eb, '') || ' / ' || coalesce(v_tipo, ''));
end $f$;
${CASOS}
select 'CASO|' || r.caso || '|' || r.quien || '|' || r.igual || '|' || r.filas || '|' || left(r.detalle, 160) from r order by r.caso, r.quien;

-- Lo que hacía la web: páginas de 1.000 con el orden completo. Cada página es el tramo del arreglo, en el mismo orden.
select pg_temp.soy('lider');
create temp table entero as select retail.fn_diario_entero(e.mes_ant, e.hoy, null) as j from e;
select 'PAGINAS|' || coalesce(bool_and(p.igual), true) || '|' || count(*) || '|' || (select json_array_length(j) from entero)
  from (select g.k,
               (select md5(coalesce(string_agg(row_to_json(d)::text, ',' order by ${orden("d")}), ''))
                  from (select d.* from e, retail.fn_diario(e.mes_ant, e.hoy, null) d order by ${orden("d")} limit 1000 offset g.k * 1000) d)
               = (select md5(coalesce(string_agg(x.linea::text, ',' order by x.n), ''))
                    from entero, json_array_elements(entero.j) with ordinality x(linea, n) where x.n > g.k * 1000 and x.n <= (g.k + 1) * 1000) as igual
          from entero, generate_series(0, least(greatest((json_array_length(entero.j) - 1) / 1000, 0), 4)) g(k)) p;
select 'VACIO|' || (retail.fn_diario_entero(e.hoy - 11000, e.hoy - 10970, null)::text = '[]') from e;
select 'COLUMNAS|' || coalesce((select string_agg(k, ',' order by k) from json_object_keys((select j -> 0 from entero)) k), '');

-- CONTROL: la comparación ve una línea de menos y ve otro orden.
select 'CONTROL|una línea de menos|' || (
  (select md5(coalesce(string_agg(row_to_json(d)::text, ',' order by ${orden("d")}), '')) from (select d.* from e, retail.fn_diario(e.mes_ant, e.hoy, null) d order by ${orden("d")} offset 1) d)
  <> (select md5(coalesce(string_agg(x.linea::text, ',' order by x.n), '')) from entero, json_array_elements(entero.j) with ordinality x(linea, n)))
  || '|' || (select json_array_length(j) from entero);
select 'CONTROL|otro orden|' || (
  (select md5(coalesce(string_agg(row_to_json(d)::text, ',' order by d.haber desc, d.asiento desc, d.cuenta), '')) from e, retail.fn_diario(e.mes_ant, e.hoy, null) d)
  <> (select md5(coalesce(string_agg(x.linea::text, ',' order by x.n), '')) from entero, json_array_elements(entero.j) with ordinality x(linea, n)))
  || '|' || (select json_array_length(j) from entero);

-- La foto del mes anterior contra el diario en vivo de ese mes (el mismo interruptor que tiene producción) y contra lo que está guardado.
create function pg_temp.foto_contra_vivo() returns text language plpgsql as $f$
declare v e%rowtype; v_foto text; v_vivo text; v_distintas bigint; v_vigia bigint; v_lineas bigint;
begin
  select * into v from e;
  perform pg_temp.soy('lider');
  update retail.parametros_finanzas set usar_foto_diario = true where id;
  delete from retail.diario_vencido_marcas;
  v_foto := retail.fn_diario_entero(v.mes_ant, v.fin_ant, null)::text;
  -- Lo guardado, línea por línea (con la planilla, como se tomó): lo que está en la foto y no en el diario en vivo, o al revés.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select count(*) into v_distintas from (
    (select f.fecha, f.ubicacion_id, f.asiento, f.regla, f.cuenta, f.debe, f.haber, f.origen_tabla, f.origen_id, f.glosa from retail.diario_foto_lineas f where f.mes = v.mes_ant
     except all select a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber, a.origen_tabla, a.origen_id, a.glosa from retail.fn_asientos(v.mes_ant, v.fin_ant, null) a)
    union all
    (select a.fecha, a.ubicacion_id, a.asiento, a.regla, a.cuenta, a.debe, a.haber, a.origen_tabla, a.origen_id, a.glosa from retail.fn_asientos(v.mes_ant, v.fin_ant, null) a
     except all select f.fecha, f.ubicacion_id, f.asiento, f.regla, f.cuenta, f.debe, f.haber, f.origen_tabla, f.origen_id, f.glosa from retail.diario_foto_lineas f where f.mes = v.mes_ant)) x;
  select count(*) into v_vigia from retail.fn_foto_del_diario_distinta(v.mes_ant);
  perform pg_temp.soy('lider');
  update retail.parametros_finanzas set usar_foto_diario = false where id;
  v_vivo := retail.fn_diario_entero(v.mes_ant, v.fin_ant, null)::text;
  update retail.parametros_finanzas set usar_foto_diario = true where id;
  delete from retail.diario_vencido_marcas;
  select count(*) into v_lineas from retail.diario_foto_lineas f where f.mes = v.mes_ant;
  return concat_ws('|', (md5(v_foto) = md5(v_vivo))::text, v_distintas, v_vigia, v_lineas, json_array_length(v_foto::json));
end $f$;
select 'FOTO|igual|' || pg_temp.foto_contra_vivo();
savepoint tocada;
update retail.diario_foto_lineas f set haber = f.haber + 1 where f.ctid = (select min(x.ctid) from retail.diario_foto_lineas x, e where x.mes = e.mes_ant);
select 'FOTO|tocada|' || pg_temp.foto_contra_vivo();
rollback to savepoint tocada;

-- Permisos y forma de la función, como su vecina.
select 'PERMISOS|' || (has_function_privilege('authenticated', 'retail.fn_diario_entero(date, date, uuid)', 'execute')
   and not has_function_privilege('anon', 'retail.fn_diario_entero(date, date, uuid)', 'execute')
   and has_function_privilege('authenticated', 'retail.fn_diario(date, date, uuid)', 'execute')
   and not has_function_privilege('anon', 'retail.fn_diario(date, date, uuid)', 'execute'))
   || '|' || (select p.provolatile = 's' and p.prosecdef and pg_get_function_result(p.oid) = 'json' from pg_proc p where p.oid = 'retail.fn_diario_entero(date, date, uuid)'::regprocedure);
-- Con el rol de verdad: quien tiene sesión la llama (la sesión simulada sigue siendo la del líder); anon, no.
set local role authenticated;
select 'ROL|authenticated|' || (json_typeof(retail.fn_diario_entero(current_date, current_date, null)) = 'array');
reset role;
create function pg_temp.como_anon() returns text language plpgsql as $f$
begin
  set local role anon;
  perform retail.fn_diario_entero(current_date, current_date, null);
  reset role;
  return 'SIN_ERROR';
exception when insufficient_privilege then
  reset role;
  return 'sin permiso';
end $f$;
select 'ROL|anon|' || pg_temp.como_anon();
rollback;
`;

let salida;
try {
  salida = psql(GUION);
} catch (e) {
  console.error(`✗ La escena no corrió en «${BASE}»:\n${String(e.stderr ?? e.message).slice(0, 3000)}`);
  process.exit(1);
}
const lineas = salida.split("\n").filter((l) => /^(ESCENA|FOTO|CASO|PAGINAS|VACIO|COLUMNAS|CONTROL|PERMISOS|ROL)\|/.test(l)).map((l) => l.split("|"));
const de = (tipo) => lineas.filter((l) => l[0] === tipo);

const escena = new Map(de("ESCENA").map((l) => [l[1], l[2]]));
esperar("la escena tiene un cambio pagado con efectivo y Yape: el diario de hoy lo reparte entre Caja y Bancos, y cuadra (ADR-0753)", escena.get("cambio partido") === "true", JSON.stringify([...escena]));
const comparaciones = de("CASO").map(([, caso, quien, igual, filas, detalle]) => ({ caso, quien, igual: igual === "true", filas: Number(filas), detalle }));
const malas = comparaciones.filter((c) => !c.igual);
esperar(
  `las mismas filas, con las mismas columnas y en el mismo orden: ${comparaciones.length} lecturas del diario contra la puerta`,
  comparaciones.length > 0 && malas.length === 0,
  malas.slice(0, 6).map((c) => `${c.caso} [${c.quien}] ${c.detalle}`).join("\n    "),
);
esperar("algún caso trae líneas (la comparación no es de vacíos)", comparaciones.some((c) => c.filas > 0), `${comparaciones.length} casos`);
esperar(
  "los errores salen igual por la puerta: sin cuenta (42501), un rango al revés (P0001) y una terminal que pide una tienda ajena (42501)",
  comparaciones.some((c) => c.quien === "nadie" && c.filas === -1 && c.detalle.startsWith("42501")) &&
    comparaciones.some((c) => c.caso.startsWith("al revés") && c.quien === "lider" && c.filas === -1 && c.detalle.startsWith("P0001")) &&
    comparaciones.some((c) => c.caso.endsWith("una tienda") && c.quien === "terminal" && c.filas === -1 && c.detalle.startsWith("42501")),
  JSON.stringify(comparaciones.filter((c) => c.filas === -1).slice(0, 4)),
);
esperar(
  "una terminal recibe solo lo de su sede y la integrante con el módulo, todo: los dos caminos se compararon",
  (() => {
    const t = comparaciones.find((c) => c.caso === "mes en curso · lo suyo" && c.quien === "terminal");
    const g = comparaciones.find((c) => c.caso === "mes en curso · lo suyo" && c.quien === "integrante");
    return !!t && !!g && t.filas > 0 && g.filas > t.filas;
  })(),
);
const [, paginasIguales, paginas, total] = de("PAGINAS")[0] ?? [];
esperar(`las páginas de 1.000 que pedía la web son los mismos tramos del arreglo (${paginas} página(s) de ${total} líneas)`, paginasIguales === "true", de("PAGINAS").join(" "));
esperar("un rango sin líneas es un arreglo vacío, no un nulo", de("VACIO")[0]?.[1] === "true");
esperar(
  "cada línea trae las columnas de fn_diario por su nombre",
  de("COLUMNAS")[0]?.[1] === "asiento,congelado,cuenta,debe,fecha,glosa,haber,origen_id,origen_tabla,regla,ubicacion_id",
  de("COLUMNAS").join(" "),
);
// FOTO|igual| y FOTO|tocada|: ¿la foto leída por la puerta es el diario en vivo? | líneas guardadas que no son del diario | las que ve el vigía | cuántas hay
const foto = (cual) => de("FOTO").find((l) => l[1] === cual) ?? [];
const [, , fotoIgual, fotoDistintas, fotoVigia, fotoLineas, fotoLeidas] = foto("igual");
esperar(
  `la foto del mes anterior sigue siendo el diario, línea por línea: leída por la puerta, armada en vivo y tal como está guardada (${fotoLineas} líneas)`,
  foto("tomada")[2] === "true" && fotoIgual === "true" && fotoDistintas === "0" && fotoVigia === "0" && Number(fotoLineas) > 0 && Number(fotoLeidas) > 0,
  de("FOTO").join(" "),
);
esperar("CONTROL · con un sol de más en una línea de la foto, las tres comparaciones SÍ lo ven", foto("tocada")[2] === "false" && foto("tocada")[3] === "2" && foto("tocada")[4] === "1", de("FOTO").join(" "));
const control = (nombre) => de("CONTROL").find((l) => l[1] === nombre);
esperar("CONTROL · contra un diario con una línea de menos, la comparación SÍ sale distinta", control("una línea de menos")?.[2] === "true", de("CONTROL").join(" "));
esperar(
  "CONTROL · contra el mismo diario en otro orden, también",
  control("otro orden")?.[2] === "true" || Number(control("otro orden")?.[3] ?? 0) < 2,
  de("CONTROL").join(" "),
);
esperar("permisos como fn_diario: la llama quien tiene sesión y anon no; es stable, security definer y devuelve json", de("PERMISOS")[0]?.[1] === "true" && de("PERMISOS")[0]?.[2] === "true", de("PERMISOS").join(" "));
esperar("con el rol authenticated responde; con el rol anon, sin permiso", de("ROL").find((l) => l[1] === "authenticated")?.[2] === "true" && de("ROL").find((l) => l[1] === "anon")?.[2] === "sin permiso", de("ROL").join(" "));

console.log(`\n${casos - fallas} de ${casos} · ${comparaciones.length} lecturas comparadas · base: ${BASE}`);
process.exit(fallas ? 1 : 0);
