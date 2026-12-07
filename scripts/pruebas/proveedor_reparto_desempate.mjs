#!/usr/bin/env node
/**
 * Prueba de `20261205150000_reparto_costo_inicial_desempata_por_orden.sql`: el reparto por proveedor (`retail.fn_proveedor_reparto_de`, ADR-0521
 * act. c y ADR-0622) toma como «costo de antes de la primera compra» de cada talla el de la primera fila del libro que LLEGÓ
 * (`costo_historial.orden`), no el de una cualquiera de las que empatan en la hora.
 *
 * EL PROBLEMA QUE CUIDA. `costo_inicial` (dentro de la función) es el `costo_anterior` de la primera fila del libro de cada talla, y con él se valúa
 * la carga inicial (la fila «carga»). Elegía esa fila por `created_at` y desempataba por `id`, un uuid al azar. Pero `created_at` es la hora en que
 * EMPEZÓ la transacción: si la primera compra trae dos líneas de la talla, las dos filas empatan y, cuando ganaba la segunda, la carga se valuaba
 * con el costo del medio de la compra (20 en vez de 15).
 *
 * QUÉ CUBRE (una prenda propia con cuatro tallas a 15.00, de un proveedor propio; las entradas son de prueba, no recepciones, así que todo su stock
 * cuenta como «carga» y se valúa al costo de antes de la primera compra)
 *   · A: la primera compra trae dos líneas y las escribe el escritor real (`fn_recalcular_costo_variante` y después `fn_aplicar_movimiento`) en UNA
 *     transacción: las dos filas empatan en la hora y la carga se valúa a 15 (con la función de antes salía 15 o 20, según el uuid);
 *   · B: el mismo empate con los uuid puestos para que la regla de antes eligiera la SEGUNDA fila: la carga se valúa a 15 (antes, 20);
 *   · C: dos compras que se cruzan (ADR-0734, decisión 8): la que empezó antes escribió después, con una hora anterior; la carga se valúa con el
 *     costo de antes de la que LLEGÓ primero (15; ordenando por hora, 20);
 *   · D, lo que no cambia: una talla sin libro se valúa a su costo;
 *   · lo mismo con el reparto de todos los proveedores (`fn_proveedor_reparto_de(null, null)`, el de `fn_proveedor_reparto()`);
 *   · la función sigue siendo security definer y nadie de afuera la ejecuta; pegar la migración dos veces no cambia nada, y el reemplazo se niega
 *     si el ancla no está.
 *
 * CÓMO. Una transacción con ROLLBACK: no depende de lo que dejen otras pruebas ni deja nada.
 *
 * USO
 *   node scripts/pruebas/proveedor_reparto_desempate.mjs    → con la migración ya aplicada en el local
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRACION = readFileSync(join(RAIZ, "supabase", "migrations", "20261205150000_reparto_costo_inicial_desempata_por_orden.sql"), "utf8");
const FIRMA = "retail.fn_proveedor_reparto_de(uuid,timestamptz)";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}

// Las filas «carga» de nuestras cuatro tallas, como «talla:unidades:plata», ordenadas por talla.
const CARGA = (llamada) => `(select string_agg(x.k || ':' || x.uds || ':' || x.plata, ',' order by x.k)
   from (select case r.variante_id when :'va' then 'a' when :'vb' then 'b' when :'vc' then 'c' when :'vd' then 'd' end as k, r.uds, r.plata
           from ${llamada} r
          where r.clase = 'carga' and r.variante_id in (:'va', :'vb', :'vc', :'vd')) x)`;

const ESCENARIO = `
begin;
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
-- Un proveedor propio y una prenda suya con cuatro tallas a 15.00, sin stock ni libro.
insert into retail.proveedores (nombre) values ('Proveedor de la prueba de desempate ' || substr(gen_random_uuid()::text, 1, 8)) returning id as prov \\gset
insert into retail.productos (categoria_id, referencia, descripcion, proveedor_id)
select id, 'Prueba reparto ' || substr(gen_random_uuid()::text, 1, 8), 'prenda propia de la prueba', :'prov' from retail.categorias order by nombre limit 1
returning id as p1 \\gset
insert into retail.variantes (producto_id, color_codigo, talla_id, sku, precio, costo)
select :'p1', (select codigo from retail.colores where activo order by codigo limit 1), t.id, 'PRUEBA-REPARTO-' || substr(gen_random_uuid()::text, 1, 8), 59.90, 15
  from (select id from retail.tallas where activo and estado = 'aprobado' order by valor limit 4) t;
select id as va from retail.variantes where producto_id = :'p1' order by sku limit 1 \\gset
select id as vb from retail.variantes where producto_id = :'p1' order by sku offset 1 limit 1 \\gset
select id as vc from retail.variantes where producto_id = :'p1' order by sku offset 2 limit 1 \\gset
select id as vd from retail.variantes where producto_id = :'p1' order by sku offset 3 limit 1 \\gset

-- A. La primera compra trae dos líneas de la talla A (10 a 20.00 y 10 a 30.00) y las escribe el escritor real, en UNA transacción: cada línea con
--    su movimiento, primero el costo y después el stock. Las dos filas del libro quedan con la misma hora.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (:'va', :'tru', 'entrada', 10, 'prueba') returning id as ma1 \\gset
select retail.fn_recalcular_costo_variante(:'va', 10, 20, 'compra', :'ma1') \\g /dev/null
select retail.fn_aplicar_movimiento(:'ma1') \\g /dev/null
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (:'va', :'tru', 'entrada', 10, 'prueba') returning id as ma2 \\gset
select retail.fn_recalcular_costo_variante(:'va', 10, 30, 'compra', :'ma2') \\g /dev/null
select retail.fn_aplicar_movimiento(:'ma2') \\g /dev/null
select 'a_empate|' || count(*) || '|' || count(distinct created_at) || '|' || string_agg(costo_anterior || '>' || costo_resultante, ',' order by orden)
  from retail.costo_historial where variante_id = :'va';

-- B. El mismo empate, con los uuid puestos para que la regla de antes (hora y después id) eligiera la SEGUNDA fila: la primera que llegó lleva un
--    uuid que empieza con «f», la segunda uno que empieza con «0».
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
values (:'vb', :'tru', 'entrada', 10, 'prueba', '2030-03-10 10:00:00-05') returning id as mb1 \\gset
select retail.fn_aplicar_movimiento(:'mb1') \\g /dev/null
insert into retail.costo_historial (id, variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
values (('f' || substr(gen_random_uuid()::text, 2))::uuid, :'vb', 0, 15, 10, 20, 20, 'compra', :'mb1', '2030-03-10 10:00:00-05');
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
values (:'vb', :'tru', 'entrada', 10, 'prueba', '2030-03-10 10:00:00-05') returning id as mb2 \\gset
select retail.fn_aplicar_movimiento(:'mb2') \\g /dev/null
insert into retail.costo_historial (id, variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
values (('0' || substr(gen_random_uuid()::text, 2))::uuid, :'vb', 10, 20, 10, 30, 25, 'compra', :'mb2', '2030-03-10 10:00:00-05');
select 'b_empate|' || count(*) || '|' || count(distinct created_at) || '|'
       || ((select id from retail.costo_historial where movimiento_id = :'mb2') < (select id from retail.costo_historial where movimiento_id = :'mb1'))
  from retail.costo_historial where variante_id = :'vb';

-- C. Dos compras que se cruzan en la talla C (ADR-0734, decisión 8): la de las 10:00:05 escribió primero; la de las 10:00:00 esperó el candado de la
--    talla y escribió DESPUÉS, sobre lo que dejó la otra. Se escriben a mano, con sus horas, en el orden en que llegaron.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
values (:'vc', :'tru', 'entrada', 10, 'prueba', '2030-03-10 10:00:05-05') returning id as mc1 \\gset
select retail.fn_aplicar_movimiento(:'mc1') \\g /dev/null
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
values (:'vc', 0, 15, 10, 20, 20, 'compra', :'mc1', '2030-03-10 10:00:05-05');
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
values (:'vc', :'tru', 'entrada', 10, 'prueba', '2030-03-10 10:00:00-05') returning id as mc2 \\gset
select retail.fn_aplicar_movimiento(:'mc2') \\g /dev/null
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
values (:'vc', 10, 20, 10, 30, 25, 'compra', :'mc2', '2030-03-10 10:00:00-05');

-- D. Sin libro: cinco prendas que entraron sin compra.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (:'vd', :'tru', 'entrada', 5, 'prueba') returning id as md1 \\gset
select retail.fn_aplicar_movimiento(:'md1') \\g /dev/null

-- El reparto: del proveedor pedido y de todos.
select 'carga_del_proveedor|' || ${CARGA("retail.fn_proveedor_reparto_de(:'prov', null)")};
select 'carga_de_todos|' || ${CARGA("retail.fn_proveedor_reparto_de(null, null)")};

-- Lo que no cambia de la función: security definer, y nadie de afuera la ejecuta.
select 'seguridad|' || p.prosecdef || '|' || has_function_privilege('authenticated', p.oid, 'execute') || '|' || has_function_privilege('anon', p.oid, 'execute')
  from pg_proc p where p.oid = '${FIRMA}'::regprocedure;
-- La consulta de verificación del encabezado de la migración.
select 'verificacion|' || (position('order by ch.variante_id, ch.orden' in prosrc) > 0 and position('ch.created_at, ch.id' in prosrc) = 0)
  from pg_proc where oid = '${FIRMA}'::regprocedure;

-- Pegar la migración dos veces deja la misma función y las mismas cifras.
select md5(prosrc) as md5_antes from pg_proc where oid = '${FIRMA}'::regprocedure \\gset
${MIGRACION}
select 'pegar_dos_veces|' || (md5(prosrc) = :'md5_antes') from pg_proc where oid = '${FIRMA}'::regprocedure;
select 'pegar_dos_veces_cifras|' || ${CARGA("retail.fn_proveedor_reparto_de(:'prov', null)")};

-- El reemplazo se niega si el ancla no está (otra versión viva de la función): no aplica nada.
create temp table _ancla (r text);
do $ancla$
begin
  perform pg_temp.reemplazar_anclado('${FIRMA}', 'un texto que la función no tiene', 'otro texto');
  insert into _ancla values ('no_se_nego');
exception when others then
  insert into _ancla values (case when sqlerrm like '%el ancla aparece 0 veces%' then 'se_nego' else sqlerrm end);
end
$ancla$;
select 'ancla_ausente|' || r from _ancla;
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

// «a:20:300.00,b:20:300.00,…» → { a: [20, 300], … }: se comparan cifras, no cómo las escribe Postgres.
function cargas(clave) {
  const r = {};
  for (const parte of linea(clave).split(",").filter(Boolean)) {
    const [k, uds, plata] = parte.split(":");
    r[k] = [Number(uds), Number(plata)];
  }
  return r;
}
const ESPERADAS = { a: [20, 300], b: [20, 300], c: [20, 300], d: [5, 75] };
const iguales = (r) => JSON.stringify(r) === JSON.stringify(ESPERADAS);

esperar("A: las dos líneas de la primera compra dejaron dos filas con la MISMA hora (el empate que se prueba): 15 → 20 y 20 → 25",
  linea("a_empate") === "2|1|15.00>20.00,20.00>25.00", linea("a_empate"));
esperar("B: el mismo empate, con la segunda fila en el uuid menor (la regla de antes la elegía a ella)",
  linea("b_empate") === "2|1|true", linea("b_empate"));
const delProveedor = cargas("carga_del_proveedor");
esperar("A: la carga de 20 prendas se valúa al costo de antes de la compra: 20 × 15 = 300", String(delProveedor.a) === "20,300", delProveedor.a);
esperar("B: también 300; con la regla de antes, 20 × 20 = 400", String(delProveedor.b) === "20,300", delProveedor.b);
esperar("C: con dos compras que se cruzan, el costo de antes de la que LLEGÓ primero: 300; ordenando por hora, 400",
  String(delProveedor.c) === "20,300", delProveedor.c);
esperar("D: una talla sin libro se valúa a su costo: 5 × 15 = 75", String(delProveedor.d) === "5,75", delProveedor.d);
esperar("el reparto de todos los proveedores da lo mismo para estas tallas", iguales(cargas("carga_de_todos")), linea("carga_de_todos"));
esperar("la función sigue siendo security definer y ni authenticated ni anon la ejecutan", linea("seguridad") === "true|false|false", linea("seguridad"));
esperar("la consulta de verificación del encabezado da t", linea("verificacion") === "true", linea("verificacion"));
esperar("pegar la migración dos veces deja la misma función", linea("pegar_dos_veces") === "true", linea("pegar_dos_veces"));
esperar("…y las mismas cifras", iguales(cargas("pegar_dos_veces_cifras")), linea("pegar_dos_veces_cifras"));
esperar("el reemplazo se niega si el ancla no está", linea("ancla_ausente") === "se_nego", linea("ancla_ausente"));

console.log(fallos ? `\n${fallos} falló` : "\nTodo bien");
process.exit(fallos ? 1 : 0);
