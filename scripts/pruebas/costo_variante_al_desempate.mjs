#!/usr/bin/env node
/**
 * Prueba de `20261205143000_costo_al_instante_desempata_por_orden.sql`: el costo de una talla en un instante (`retail.fn_costo_variante_al`,
 * ADR-0067) toma la última fila del libro que LLEGÓ (`costo_historial.orden`), no una cualquiera de las que empatan en la hora.
 *
 * EL PROBLEMA QUE CUIDA. `costo_historial.created_at` es la hora en que EMPEZÓ la transacción (`now()`). Una compra que trae dos líneas de la
 * misma talla escribe dos filas con la misma hora; la función ordenaba solo por hora y Postgres devolvía cualquiera de las dos. Con eso, el
 * Balance de ese día valuaba la talla a un costo que ya no era el suyo.
 *
 * QUÉ CUBRE
 *   · dos filas de la misma talla escritas en UNA transacción por el escritor real (`fn_recalcular_costo_variante` y después
 *     `fn_aplicar_movimiento`, como Recibir): a esa hora la función devuelve la SEGUNDA, lo mismo que `variantes.costo`; un instante antes, el
 *     costo de antes de la PRIMERA;
 *   · dos transacciones que se cruzan (ADR-0734, decisión 8): la que empezó antes esperó el candado de la talla y escribió después, con una
 *     hora anterior; pasadas las dos horas, la función devuelve la que llegó última (lo mismo que `variantes.costo`) y, antes de las dos, el
 *     costo de antes de la primera que llegó;
 *   · lo que no cambia: sin libro, el costo de la talla; una talla que no existe, 0;
 *   · la tienda no la llama (solo el dueño) y pegar la migración dos veces deja la misma función.
 *
 * CÓMO. Una transacción con ROLLBACK y una prenda propia con tres tallas (no depende de lo que dejen otras pruebas). Todo corre en UNA
 * transacción: `now()` es la misma hora para cada fila que escribe el escritor real, que es justo el empate que se prueba.
 *
 * USO
 *   node scripts/pruebas/costo_variante_al_desempate.mjs    → con la migración ya aplicada en el local
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261205143000_costo_al_instante_desempata_por_orden.sql"), "utf8");

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}

const ESCENARIO = `
begin;
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
-- Una prenda propia con tres tallas a 15.00 y sin stock (recién creadas: no tienen movimientos).
insert into retail.productos (categoria_id, referencia, descripcion)
select id, 'Prueba desempate ' || substr(gen_random_uuid()::text, 1, 8), 'prenda propia de la prueba' from retail.categorias order by nombre limit 1
returning id as p1 \\gset
insert into retail.variantes (producto_id, color_codigo, talla_id, sku, precio, costo)
select :'p1', (select codigo from retail.colores where activo order by codigo limit 1), t.id, 'PRUEBA-DESEMPATE-' || substr(gen_random_uuid()::text, 1, 8), 59.90, 15
  from (select id from retail.tallas where activo and estado = 'aprobado' order by valor limit 3) t;
select id as va from retail.variantes where producto_id = :'p1' order by sku limit 1 \\gset
select id as vb from retail.variantes where producto_id = :'p1' order by sku offset 1 limit 1 \\gset
select id as vc from retail.variantes where producto_id = :'p1' order by sku offset 2 limit 1 \\gset

-- ① Una compra trae dos líneas de la talla A (dos facturas): 10 a 20.00 y 10 a 30.00. Se escriben como Recibir, en UNA transacción: cada
--    línea con su movimiento, primero el costo y después el stock. Las dos filas del libro quedan con la misma hora.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (:'va', :'tru', 'entrada', 10, 'prueba') returning id as ma1 \\gset
select 'a_costo_1|' || retail.fn_recalcular_costo_variante(:'va', 10, 20, 'compra', :'ma1');
select 'a_stock_1|' || coalesce(retail.fn_aplicar_movimiento(:'ma1')::text, 'ok');
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (:'va', :'tru', 'entrada', 10, 'prueba') returning id as ma2 \\gset
select 'a_costo_2|' || retail.fn_recalcular_costo_variante(:'va', 10, 30, 'compra', :'ma2');
select 'a_stock_2|' || coalesce(retail.fn_aplicar_movimiento(:'ma2')::text, 'ok');
select 'a_empate|' || count(*) || '|' || count(distinct created_at) || '|'
       || (max(orden) filter (where movimiento_id = :'ma2') > max(orden) filter (where movimiento_id = :'ma1'))
  from retail.costo_historial where variante_id = :'va';
select 'a_libro|' || string_agg(costo_anterior || '>' || costo_resultante, ',' order by orden) from retail.costo_historial where variante_id = :'va';
select 'a_a_esa_hora|' || retail.fn_costo_variante_al(:'va', now());
select 'a_mas_tarde|' || retail.fn_costo_variante_al(:'va', now() + interval '1 day');
select 'a_cache|' || costo from retail.variantes where id = :'va';
select 'a_un_instante_antes|' || retail.fn_costo_variante_al(:'va', now() - interval '1 millisecond');

-- ② Dos transacciones que se cruzan en la talla B (ADR-0734, decisión 8): la de las 10:00:05 escribió primero; la de las 10:00:00 esperó el
--    candado de la talla y escribió DESPUÉS, sobre lo que dejó la otra. Se escriben a mano, con sus horas, en el orden en que llegaron.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
values (:'vb', :'tru', 'entrada', 10, 'prueba', '2030-03-10 10:00:05-05') returning id as mb1 \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
values (:'vb', 0, 15, 10, 20, 20, 'compra', :'mb1', '2030-03-10 10:00:05-05');
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
values (:'vb', :'tru', 'entrada', 10, 'prueba', '2030-03-10 10:00:00-05') returning id as mb2 \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
values (:'vb', 10, 20, 10, 24, 22, 'compra', :'mb2', '2030-03-10 10:00:00-05');
update retail.variantes set costo = 22 where id = :'vb';
select 'b_despues_de_las_dos|' || retail.fn_costo_variante_al(:'vb', '2030-03-10 10:01:00-05');
select 'b_cache|' || costo from retail.variantes where id = :'vb';
select 'b_antes_de_las_dos|' || retail.fn_costo_variante_al(:'vb', '2030-03-10 09:59:00-05');

-- ③ Lo que no cambia: sin libro, el costo de la talla; una talla que no existe, 0.
select 'c_sin_libro|' || retail.fn_costo_variante_al(:'vc', now());
select 'c_no_existe|' || retail.fn_costo_variante_al(gen_random_uuid(), now());

-- ④ La tienda no la llama: corre dentro de funciones del sistema, con el permiso de su dueño.
select 'tienda_no_la_llama|' || has_function_privilege('authenticated', 'retail.fn_costo_variante_al(uuid,timestamptz)', 'execute')
       || '|' || has_function_privilege('anon', 'retail.fn_costo_variante_al(uuid,timestamptz)', 'execute');

-- ⑤ Pegar la migración dos veces deja la misma función y las mismas respuestas.
select md5(prosrc) as md5_antes from pg_proc where oid = 'retail.fn_costo_variante_al(uuid,timestamptz)'::regprocedure \\gset
${MIGRACION}
select 'pegar_dos_veces|' || (md5(prosrc) = :'md5_antes') from pg_proc where oid = 'retail.fn_costo_variante_al(uuid,timestamptz)'::regprocedure;
select 'pegar_dos_veces_responde|' || retail.fn_costo_variante_al(:'va', now()) || '|' || retail.fn_costo_variante_al(:'vb', '2030-03-10 10:01:00-05');
rollback;
`;

let fallos = 0;
function esperar(nombre, ok, detalle) {
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) {
    fallos++;
    console.log(`    ${JSON.stringify(detalle).slice(0, 1500)}`);
  }
}

let salida = "";
try {
  salida = psql(ESCENARIO);
} catch (e) {
  console.log(`✗ el escenario no corrió\n    ${e.stderr ?? e.message}`);
  process.exit(1);
}
const linea = (clave) => salida.split("\n").find((l) => l.startsWith(`${clave}|`))?.slice(clave.length + 1) ?? "";
const cifra = (clave) => Number(linea(clave));

// ① El empate de una misma transacción.
esperar("las dos líneas de la talla A dejaron dos filas con la MISMA hora, la segunda después en el libro (el empate que se prueba)",
  linea("a_empate") === "2|1|true", linea("a_empate"));
esperar("el libro encadena: 15 → 20 (10 a 20 sin stock) y 20 → 25 (10 a 20 + 10 a 30)",
  linea("a_libro") === "15.00>20.00,20.00>25.00" && cifra("a_costo_1") === 20 && cifra("a_costo_2") === 25,
  [linea("a_libro"), linea("a_costo_1"), linea("a_costo_2")]);
esperar("a esa hora la función devuelve la SEGUNDA fila (25), lo mismo que variantes.costo",
  cifra("a_a_esa_hora") === 25 && cifra("a_cache") === 25, [linea("a_a_esa_hora"), linea("a_cache")]);
esperar("más tarde también 25", cifra("a_mas_tarde") === 25, linea("a_mas_tarde"));
esperar("un instante antes, el costo de antes de la PRIMERA fila (15), no el que dejó la primera (20)",
  cifra("a_un_instante_antes") === 15, linea("a_un_instante_antes"));

// ② El cruce de dos transacciones.
esperar("pasadas las dos horas, la que LLEGÓ última (22), lo mismo que variantes.costo; ordenando por hora saldría 20",
  cifra("b_despues_de_las_dos") === 22 && cifra("b_cache") === 22, [linea("b_despues_de_las_dos"), linea("b_cache")]);
esperar("antes de las dos, el costo de antes de la primera que llegó (15); ordenando por hora saldría 20",
  cifra("b_antes_de_las_dos") === 15, linea("b_antes_de_las_dos"));

// ③ Lo que no cambia.
esperar("sin libro, el costo de la talla (15)", cifra("c_sin_libro") === 15, linea("c_sin_libro"));
esperar("una talla que no existe vale 0", linea("c_no_existe") === "0", linea("c_no_existe"));

// ④ y ⑤
esperar("la tienda (authenticated, anon) no la puede llamar", linea("tienda_no_la_llama") === "false|false", linea("tienda_no_la_llama"));
esperar("pegar la migración dos veces deja la misma función", linea("pegar_dos_veces") === "true", linea("pegar_dos_veces"));
esperar("…y las mismas respuestas", linea("pegar_dos_veces_responde") === "25.00|22.00", linea("pegar_dos_veces_responde"));

console.log(fallos ? `\n${fallos} falló` : "\nTodo bien");
process.exit(fallos ? 1 : 0);
