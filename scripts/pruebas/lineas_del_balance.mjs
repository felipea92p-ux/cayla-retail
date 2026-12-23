#!/usr/bin/env node
/**
 * Prueba de ADR-0734, antes de la actividad 4 de ADR-0733 — Las líneas del Balance (`20261205151000_lineas_del_balance.sql`).
 *
 * EL PROBLEMA. La actividad 4 necesita saber, a una fecha, cuántas prendas de cada talla y color tenía CAYLA en las tiendas y viajando. Esa
 * cuenta vivía dentro del Balance (`fn_bal_stock`, `fn_bal_transito`), sumada por sede y en soles. El refactor la saca a dos funciones de líneas
 * y el Balance solo las valoriza: no puede cambiar ni una cifra.
 *
 * LA ESCENA. La prenda A (costo de partida S/ 25): Lima la compró hace ocho días (5 a S/ 40); hoy el Taller cose 20 a S/ 18, manda 10 a Lima
 * y Lima manda 3 a Trujillo, las dos cajas sin recibir. Así hay prendas que contar en las cuatro fechas: mañana y hoy (10 en el Taller, 2 en
 * Lima, 13 viajando) y ayer y hace una semana (las 5 de Lima, que a esas fechas valen lo que costaban: S/ 25, porque todo el historial de
 * costo de la escena es de hoy).
 *
 * QUÉ CUBRE
 *   1. el Balance da lo mismo antes y después del refactor, hoy, mañana, ayer y hace una semana, con todo lo demás que tenga la base; y la
 *      comparación no está ciega: ve cuando lo que viaja se cuenta en su destino, cuando a una fecha pasada no se deshace lo de hoy y cuando a
 *      una fecha pasada se valoriza al costo de hoy (tres mutantes, cada uno por separado);
 *   2. las líneas dicen lo que el Balance cuenta: por sede, sus unidades; hoy, 10 en el Taller y 2 en Lima; ayer y hace una semana, solo las 5
 *      de Lima, valorizadas a S/ 25; lo que viaja sale de su sede de origen (10 del Taller a S/ 18 y 3 de Lima a S/ 40: sube 300); y con una
 *      lista de prendas (lo que pedirá la actividad 4, para no preguntar el dueño de cada movimiento de todas), las mismas líneas que la cuenta
 *      entera, solo las de la lista, en las cuatro fechas (un mutante que quita el filtro final lo ve);
 *   3. la migración se pega dos veces; se deshace (las dos funciones vuelven a lo que dejó la 3a) y se rehace igual; rehacer los dos costos
 *      (que vuelve a pegar la 3a, que parcha las dos funciones) pasa por esta capa sin cambiar nada, y volver a pegar la de CLAURE deja el
 *      Balance igual;
 *   4. las líneas son de uso interno: ni authenticated ni anon las ejecutan.
 *
 * CÓMO. Como `venta_interna_taller.mjs`: cada bloque en su transacción con ROLLBACK; las cajas van con las funciones de Traslados como la API
 * (`set local role authenticated`), con la sesión de Felipe (líder).
 *
 * USO
 *   pnpm pruebas:lineas-del-balance
 *   pnpm pruebas:lineas-del-balance --base cayla_x   → contra otra base del mismo contenedor (una copia)
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { REHACER_DOS_COSTOS } from "./_deshacer_20261204202000.mjs";
import { DESHACER_LINEAS, PEGAR_DE_NUEVO_LINEAS, REHACER_LINEAS } from "./_deshacer_20261205151000.mjs";

const ARG_CONTENEDOR = process.argv.indexOf("--contenedor");
const CONTENEDOR_LOCAL = ARG_CONTENEDOR > 0 ? process.argv[ARG_CONTENEDOR + 1] : "supabase_db_cayla-retail";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder: opera y ve todas las sedes
const ARG_BASE = process.argv.indexOf("--base");
const BASE = ARG_BASE > 0 ? process.argv[ARG_BASE + 1] : "postgres";
const ARGS = ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const M_CLAURE = readFileSync(join(RAIZ, "supabase", "migrations", "20261028212000_balance_mercaderia_de_claure_en_consignacion.sql"), "utf8");

function correr(sql) {
  try {
    const salida = execFileSync("docker", ARGS, { input: `${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
    return { ok: true, salida: salida.trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const SESION = `set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
`;
const COMO_API = "set local role authenticated;\n";
const COMO_POSTGRES = "reset role;\n";

const ESCENA = `
set client_min_messages = warning;
begin;
-- Coser como cerrar_produccion: el costo ANTES de aplicar el movimiento.
create function pg_temp.coser(p_orden uuid, p_var uuid, p_cant int, p_costo numeric) returns uuid language plpgsql as $f$
declare v_mov uuid; v_taller uuid;
begin
  select o.ubicacion_id into v_taller from retail.producciones o where o.id = p_orden;
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, produccion_id)
    values (p_var, v_taller, retail.fn_sububicacion_por_defecto(v_taller, 'entrada'), 'entrada', p_cant, 'produccion', p_orden)
    returning id into v_mov;
  perform retail.fn_recalcular_costo_variante(p_var, p_cant, p_costo, 'produccion', v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return v_mov;
end $f$;
-- Una compra recibida en una sede, con su costo, en el momento que se diga (el historial de costo queda de hoy).
create function pg_temp.comprar(p_var uuid, p_ubic uuid, p_cant int, p_costo numeric, p_cuando timestamptz) returns uuid language plpgsql as $f$
declare v_mov uuid;
begin
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
    values (p_var, p_ubic, retail.fn_sububicacion_por_defecto(p_ubic, 'entrada'), 'entrada', p_cant, 'recepcion', p_cuando) returning id into v_mov;
  perform retail.fn_recalcular_costo_variante(p_var, p_cant, p_costo, 'compra', v_mov);
  perform retail.fn_aplicar_movimiento(v_mov);
  return v_mov;
end $f$;
select set_config('request.headers', '{}', true) as _h \\gset
${SESION}
select id as taller from retail.ubicaciones where tipo = 'taller' and activo order by created_at limit 1 \\gset
select id as lima from retail.ubicaciones where nombre = 'Tienda Lima' \\gset
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
-- Autocuración: este Postgres puede no tener piso y almacén en Lima.
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'piso_venta');
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'lima', 'Almacén de tienda', 'almacen_tienda' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'lima' and tipo = 'almacen_tienda');
select retail.fn_hoy_lima() as hoy \\gset
-- Lo que la base ya tenía: lo que viaja hoy y lo que valía Lima ayer.
select coalesce(retail.fn_bal_transito(:'hoy'), 0) as viaja0 \\gset
select coalesce((select s.valor from retail.fn_bal_stock(:'hoy'::date - 1) s where s.ubicacion_id = :'lima'), 0) as lima_ayer0 \\gset
insert into retail.productos (referencia, estado, marca_id, proveedor_id)
  select 'ZZ Lineas del Balance A', 'activo', mp.marca_id, mp.proveedor_id from retail.marca_proveedores mp order by mp.created_at limit 1
  returning id as prod_a \\gset
insert into retail.variantes (producto_id, sku, precio, costo, activo) values (:'prod_a', 'ZZ-LB-A', 150, 25, true) returning id as a \\gset
select pg_temp.comprar(:'a', :'lima', 5, 40, now() - interval '8 days') as _ca \\gset
insert into retail.producciones (ubicacion_id, producto_id, estado, cantidad_plan, cantidad_buenas, costo_tela, inventariado_at)
  values (:'taller', :'prod_a', 'terminada', 20, 20, 360, now() - interval '1 day') returning id as ord_a \\gset
select pg_temp.coser(:'ord_a', :'a', 20, 18) as _oa \\gset
-- Dos cajas sin recibir: 10 del Taller a Lima (con el precio del Taller) y 3 de Lima a Trujillo.
${COMO_API}select retail.fijar_precio_taller(:'ord_a', 30) as _p \\gset
select retail.iniciar_traslado(:'taller', :'lima', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 10)), now() + interval '1 day') as tr \\gset
select retail.iniciar_traslado(:'lima', :'tru', jsonb_build_array(jsonb_build_object('variante_id', :'a', 'cantidad', 3)), now() + interval '1 day') as tr2 \\gset
${COMO_POSTGRES}`;

/** Las fechas que se comparan: mañana y hoy (con los costos de hoy), ayer y hace una semana (a su fecha, deshaciendo lo de hoy). */
const CORTES = "unnest(array[:'hoy'::date + 1, :'hoy'::date, :'hoy'::date - 1, :'hoy'::date - 7])";
const FOTO = (nombre) => `create temp table ${nombre}_s on commit drop as select c, s.* from ${CORTES} c, lateral retail.fn_bal_stock(c) s;
create temp table ${nombre}_t on commit drop as select c, retail.fn_bal_transito(c) as v from ${CORTES} c;`;
/** Cuántas filas difieren entre dos fotos (stock y lo que viaja), en los dos sentidos. */
const DIFERENCIAS = (a, b) => `(select count(*) from (select * from ${a}_s except all select * from ${b}_s) x)
  + (select count(*) from (select * from ${b}_s except all select * from ${a}_s) x)
  + (select count(*) from (select * from ${a}_t except all select * from ${b}_t) x)
  + (select count(*) from (select * from ${b}_t except all select * from ${a}_t) x)`;
/** Con la lista de prendas [A], cuántas líneas difieren de la cuenta entera filtrada después, en las cuatro fechas. */
const CON_LISTA_DIFIERE = `(select coalesce(sum(
    (select count(*) from (select * from retail.fn_bal_stock_lineas(c, array[:'a']::uuid[])
                           except all select * from retail.fn_bal_stock_lineas(c) l where l.variante_id = :'a') x)
  + (select count(*) from (select * from retail.fn_bal_stock_lineas(c) l where l.variante_id = :'a'
                           except all select * from retail.fn_bal_stock_lineas(c, array[:'a']::uuid[])) y)), 0)
  from ${CORTES} c)`;
/** Un mutante: cambia `ancla` por `nuevo` en la función (y aborta si no la encuentra) y dice si la prueba lo ve: por defecto, saca su foto
 *  y la compara con la de antes; `mira`, otra consulta que diga «t» si lo ve. */
const MUTANTE = (nombre, firma, ancla, nuevo, mira = null) => `savepoint antes_del_mutante;
do $m$
declare
  d text := pg_get_functiondef('${firma}'::regprocedure);
begin
  if position($a$${ancla}$a$ in d) = 0 then
    raise exception 'el mutante «${nombre}» no encontró su ancla en ${firma}';
  end if;
  execute replace(d, $a$${ancla}$a$, $a$${nuevo}$a$);
end $m$;
${mira ?? `${FOTO(nombre)}\nselect ${DIFERENCIAS(nombre, "viejo")} > 0;`}
rollback to savepoint antes_del_mutante;`;
const HUELLA = `(select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text))
                   from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f')`;
/** Solo las cuatro funciones del Balance que toca esta migración. Volver a pegar la de CLAURE entera también reescribe funciones suyas que
 *  migraciones posteriores cambiaron (`fn_asientos_claure`, `fn_dueno_del_movimiento`): eso es de aquella migración, no de esta capa. */
const HUELLA_BALANCE = `(select md5(string_agg(pg_get_functiondef(p.oid), '' order by p.oid::regprocedure::text))
                   from pg_proc p where p.pronamespace = 'retail'::regnamespace
                    and p.proname in ('fn_bal_stock', 'fn_bal_transito', 'fn_bal_stock_lineas', 'fn_bal_transito_lineas'))`;
/** Las líneas de A a una fecha, por sede (T: el Taller; L: Lima): «T:10,L:2», o «-» si no tiene ninguna. */
const LINEAS_DE_A = (fecha) => `coalesce((select string_agg(case l.ubicacion_id when :'taller' then 'T' when :'lima' then 'L' else 'otra' end || ':' || l.cantidad, ','
                                                  order by l.ubicacion_id = :'taller' desc)
                                    from retail.fn_bal_stock_lineas(${fecha}) l where l.variante_id = :'a'), '-')`;

let fallos = 0;
let casos = 0;
function esperar(nombre, ok, resultado) {
  casos++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    if (resultado) console.log(`    ${JSON.stringify(resultado).slice(0, 2000)}`);
  }
}
const lineas = (r) => (r.ok ? r.salida.split("\n").filter((l) => l !== "") : []);

console.log("Las líneas del Balance (ADR-0734, antes de la actividad 4)\n");

// 1 y 2. El Balance da lo mismo antes y después, a cuatro fechas; las líneas dicen lo que el Balance cuenta.
{
  const r = correr(`${ESCENA}
${FOTO("nuevo")}
select ${LINEAS_DE_A(":'hoy'")};
select ${LINEAS_DE_A(":'hoy'::date - 1")} || '|' || ${LINEAS_DE_A(":'hoy'::date - 7")};
select round(coalesce((select s.valor from retail.fn_bal_stock(:'hoy'::date - 1) s where s.ubicacion_id = :'lima'), 0) - :'lima_ayer0'::numeric, 2);
select coalesce(string_agg(case l.ubicacion_origen_id when :'taller' then 'T' when :'lima' then 'L' else 'otra' end || ':' || l.cantidad, ','
                           order by l.ubicacion_origen_id = :'taller' desc), '-')
  from retail.fn_bal_transito_lineas(:'hoy') l where l.variante_id = :'a';
select round(retail.fn_bal_transito(:'hoy') - :'viaja0'::numeric, 2);
-- Por sede, las líneas suman las unidades del Balance, en las cuatro fechas.
select bool_and(s.unidades = coalesce((select sum(l.cantidad) from retail.fn_bal_stock_lineas(s.c) l where l.ubicacion_id = s.ubicacion_id), 0))
  from nuevo_s s;
-- Con una lista de prendas, las mismas líneas que la cuenta entera, solo las suyas (y hoy A tiene dos: no es una lista vacía).
select ${CON_LISTA_DIFIERE};
select count(*) from retail.fn_bal_stock_lineas(:'hoy', array[:'a']::uuid[]);
-- El Balance de antes del refactor (el que dejó la 3a), en la misma transacción.
${DESHACER_LINEAS}
${FOTO("viejo")}
select ${DIFERENCIAS("nuevo", "viejo")};
select count(distinct c) from nuevo_s;
${REHACER_LINEAS}
-- Que la comparación no está ciega: tres mutantes, cada uno solo.
${MUTANTE("destino", "retail.fn_bal_transito_lineas(date)", "t.ubicacion_origen_id", "t.ubicacion_destino_id")}
${MUTANTE("sin_despues", "retail.fn_bal_stock_lineas(date, uuid[])", "select * from actual union all select * from despues union all", "select * from actual union all")}
${MUTANTE("costo_de_hoy", "retail.fn_bal_stock(date)", "else coalesce(dt.costo, hc.costo, dc.costo, v.costo, 0) end", "else v.costo end")}
${MUTANTE("sin_lista", "retail.fn_bal_stock_lineas(date, uuid[])", "where p_variantes is null or a.variante_id = any (p_variantes)", "where true",
          `select ${CON_LISTA_DIFIERE} > 0;`)}`);
  const [hoyA, pasadoA, limaAyer, viajaA, viaja, suman, conLista, lineasDeA, diferencias, fechas, mDestino, mSinDespues, mCostoDeHoy, mSinLista] =
    lineas(r);
  esperar("1. el Balance da lo mismo antes y después del refactor: hoy, mañana, ayer y hace una semana, en cada sede y en lo que viaja", r.ok && diferencias === "0", r);
  esperar("   (la comparación mira de verdad: hay filas en las cuatro fechas)", r.ok && fechas === "4", r);
  esperar("   y no está ciega: ve lo que viaja contado en su destino…", r.ok && mDestino === "t", r);
  esperar("   …a una fecha pasada, lo de hoy sin deshacer…", r.ok && mSinDespues === "t", r);
  esperar("   …y a una fecha pasada, el costo de hoy en vez del de esa fecha", r.ok && mCostoDeHoy === "t", r);
  esperar("2. hoy, A tiene 10 en el Taller y 2 en Lima (20 − 10 y 5 − 3)", r.ok && hoyA === "T:10,L:2", r);
  esperar("   ayer y hace una semana, solo las 5 de Lima (el Taller la cosió hoy)", r.ok && pasadoA === "L:5|L:5", r);
  esperar("   y ayer valen lo que costaban ese día: 5 × 25 = 125 (no 5 × 40)", r.ok && limaAyer === "125.00", r);
  esperar("   lo que viaja sale de su sede de origen: 10 del Taller y 3 de Lima", r.ok && viajaA === "T:10,L:3", r);
  esperar("   y vale a su costo de origen: 10 × 18 + 3 × 40 = 300", r.ok && viaja === "300.00", r);
  esperar("   por sede, las líneas suman las unidades del Balance, en las cuatro fechas", r.ok && suman === "t", r);
  esperar("   con una lista de prendas, las mismas líneas que la cuenta entera, solo las suyas, en las cuatro fechas", r.ok && conLista === "0" && lineasDeA === "2", r);
  esperar("   (y la prueba lo ve: sin el filtro final, la lista devolvería todas las prendas)", r.ok && mSinLista === "t", r);
}

// 3 y 4. Pegar dos veces, deshacer y rehacer; las otras capas pasan por esta; nadie ejecuta las líneas por fuera.
{
  const r = correr(`set client_min_messages = warning;
begin;
select concat_ws(',',
  has_function_privilege('authenticated', 'retail.fn_bal_stock_lineas(date, uuid[])', 'execute'), has_function_privilege('anon', 'retail.fn_bal_stock_lineas(date, uuid[])', 'execute'),
  has_function_privilege('authenticated', 'retail.fn_bal_transito_lineas(date)', 'execute'), has_function_privilege('anon', 'retail.fn_bal_transito_lineas(date)', 'execute'));
select ${HUELLA} as huella0 \\gset
select ${HUELLA_BALANCE} as balance0 \\gset
\\o /dev/null
${REHACER_LINEAS}
${REHACER_LINEAS}
\\o
select ${HUELLA} = :'huella0';
${DESHACER_LINEAS}
select position('fn_bal_stock_lineas' in pg_get_functiondef('retail.fn_bal_stock(date)'::regprocedure)) = 0
   and position('anulado_web as (' in pg_get_functiondef('retail.fn_bal_stock(date)'::regprocedure)) > 0
   and position('fn_bal_transito_lineas' in pg_get_functiondef('retail.fn_bal_transito(date)'::regprocedure)) = 0
   and position('env as (' in pg_get_functiondef('retail.fn_bal_transito(date)'::regprocedure)) > 0;
\\o /dev/null
${REHACER_LINEAS}
\\o
select ${HUELLA} = :'huella0';
\\o /dev/null
${REHACER_DOS_COSTOS}
\\o
select ${HUELLA} = :'huella0';
\\o /dev/null
${PEGAR_DE_NUEVO_LINEAS(M_CLAURE)}
\\o
select ${HUELLA_BALANCE} = :'balance0';`);
  const [permisos, dosVeces, deshecha, rehecha, conLa3a, conClaure] = lineas(r);
  esperar("3. la migración se pega dos veces: las mismas funciones", r.ok && dosVeces === "t", r);
  esperar("   se deshace (las dos funciones vuelven a lo que dejó la 3a: cuentan y valorizan en el mismo cuerpo)…", r.ok && deshecha === "t", r);
  esperar("   …y se rehace igual", r.ok && rehecha === "t", r);
  esperar("   rehacer los dos costos (vuelve a pegar la 3a, que parcha las dos funciones) pasa por esta capa sin cambiar nada", r.ok && conLa3a === "t", r);
  esperar("   volver a pegar la de CLAURE (20261028212000), deshaciendo esta antes, deja el Balance igual", r.ok && conClaure === "t", r);
  esperar("4. nadie ejecuta las líneas por fuera: ni authenticated ni anon", r.ok && permisos === "f,f,f,f", r);
}

console.log(`\n${casos - fallos}/${casos} casos bien${fallos ? ` — ${fallos} en rojo` : ""}`);
process.exit(fallos ? 1 : 0);
