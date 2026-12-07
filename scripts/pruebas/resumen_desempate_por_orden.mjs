#!/usr/bin/env node
/**
 * Prueba de `20261205153000_resumen_desempata_por_orden.sql`: el estado del costo que calculan `retail.fn_resumen_variantes` y
 * `retail.fn_resumen_comparacion` («oficial», «alterado») lee el libro del costo en el orden en que LLEGARON las filas
 * (`costo_historial.orden`, ADR-0614), no por la hora en que empezó cada transacción.
 *
 * EL PROBLEMA QUE CUIDA. Las dos funciones toman la última fila del libro (`ultimo`) y revisan que cada fila empiece donde terminó la
 * anterior (`cadena_rota`). Ordenaban por `created_at` y desempataban por `id`. Pero `created_at` es la hora en que EMPEZÓ la transacción
 * (`now()`) y el `id` es un uuid al azar: una compra que trae dos líneas de la misma talla (15 → 20 y 20 → 25) escribe dos filas con la
 * misma hora, y la mitad de las veces el uuid las ponía al revés. Entonces la cadena parecía rota y la talla salía «alterado» con un costo
 * oficial. Lo mismo con dos compras que se cruzan: la que empezó antes espera el candado de la talla y escribe después, con una hora anterior.
 *
 * QUÉ CUBRE
 *   · talla A: una compra con dos líneas de la misma talla, en UNA transacción (misma hora). Los uuid se eligen al revés del orden de llegada
 *     (el caso malo del azar), así que la función vieja falla siempre, no la mitad de las veces. Tiene que salir «oficial»;
 *   · talla B: dos compras que se cruzan (la que llegó segunda tiene la hora anterior). Tiene que salir «oficial»;
 *   · controles que no cambian: talla C, una cadena rota de verdad (alguien cambió el costo por fuera del libro entre dos compras), y talla D,
 *     un costo que no es el de la última fila. Las dos siguen «alterado»: el arreglo no le quita la alarma a lo que sí está mal;
 *   · las dos funciones dicen lo mismo, leídas por un líder (Resumen solo le muestra el estado al líder);
 *   · pegar la migración dos veces deja las dos funciones igual y las mismas respuestas.
 *
 * CÓMO. Una transacción con ROLLBACK y una prenda propia con cuatro tallas en Trujillo (no depende de lo que dejen otras pruebas). Las filas
 * del libro se escriben a mano, en el orden en que llegan, porque así se eligen sus uuid y sus horas; cada una con su movimiento de entrada
 * aplicado, para que la talla tenga stock y aparezca en el Resumen de la tienda. Que el escritor real (`fn_recalcular_costo_variante`) deja
 * dos filas con la misma hora en una misma compra ya lo prueba `costo_variante_al_desempate.mjs`.
 *
 * USO
 *   node scripts/pruebas/resumen_desempate_por_orden.mjs    → con la migración ya aplicada en el local
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = "supabase_db_cayla-retail";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RUTA_MIGRACION = join(RAIZ, "supabase", "migrations", "20261205153000_resumen_desempata_por_orden.sql");
const MIGRACION = existsSync(RUTA_MIGRACION) ? readFileSync(RUTA_MIGRACION, "utf8") : null;
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const VARIANTES = "retail.fn_resumen_variantes(uuid,integer,date,date,date,date)";
const COMPARACION = "retail.fn_resumen_comparacion(uuid,date,date,date,date)";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] },
  );
}

// El estado de las cuatro tallas en las dos funciones, leídas por el líder: «a|b|c|d» en cada línea.
const LEER = (prefijo) => `
set local role authenticated;
with r as (select variante_id, estado_costo from retail.fn_resumen_variantes(:'tru'))
select '${prefijo}resumen|' || concat_ws('|',
  coalesce((select estado_costo from r where variante_id = :'va'), '(no aparece)'),
  coalesce((select estado_costo from r where variante_id = :'vb'), '(no aparece)'),
  coalesce((select estado_costo from r where variante_id = :'vc'), '(no aparece)'),
  coalesce((select estado_costo from r where variante_id = :'vd'), '(no aparece)'));
with r as (select variante_id, estado_costo from retail.fn_resumen_comparacion(:'tru', :'hoy'::date - 29, :'hoy'::date - 15, :'hoy'::date - 14, :'hoy'::date))
select '${prefijo}comparacion|' || concat_ws('|',
  coalesce((select estado_costo from r where variante_id = :'va'), '(no aparece)'),
  coalesce((select estado_costo from r where variante_id = :'vb'), '(no aparece)'),
  coalesce((select estado_costo from r where variante_id = :'vc'), '(no aparece)'),
  coalesce((select estado_costo from r where variante_id = :'vd'), '(no aparece)'));
reset role;
`;

const ESCENARIO = `
begin;
select id as tru from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
select (now() at time zone 'America/Lima')::date as hoy \\gset
-- Las entradas, una hora antes: Comparar períodos cierra el último período en now() y deja afuera lo que entra en ese mismo instante.
select now() - interval '1 hour' as hace_una_hora \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'tru', 'Almacén de tienda', 'almacen_tienda' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'almacen_tienda');
select id as alm from retail.sububicaciones where ubicacion_id = :'tru' and tipo = 'almacen_tienda' \\gset
-- Una prenda propia con cuatro tallas a 15.00 y sin stock (recién creadas: no tienen movimientos ni libro).
insert into retail.productos (categoria_id, referencia, descripcion, estado)
select id, 'Prueba resumen desempate ' || substr(gen_random_uuid()::text, 1, 8), 'prenda propia de la prueba', 'activo' from retail.categorias order by nombre limit 1
returning id as p1 \\gset
insert into retail.variantes (producto_id, color_codigo, talla_id, sku, precio, costo, activo)
select :'p1', (select codigo from retail.colores where activo order by codigo limit 1), t.id, 'PRUEBA-RESUMEN-' || substr(gen_random_uuid()::text, 1, 8), 59.90, 15, true
  from (select id from retail.tallas where activo and estado = 'aprobado' order by valor limit 4) t;
select id as va from retail.variantes where producto_id = :'p1' order by sku limit 1 \\gset
select id as vb from retail.variantes where producto_id = :'p1' order by sku offset 1 limit 1 \\gset
select id as vc from retail.variantes where producto_id = :'p1' order by sku offset 2 limit 1 \\gset
select id as vd from retail.variantes where producto_id = :'p1' order by sku offset 3 limit 1 \\gset

-- ① Talla A: una compra con dos líneas de la misma talla (dos facturas): 10 a 20.00 y 10 a 30.00. Las dos filas llevan la hora en que
--    empezó la transacción; la que llegó primero recibe un uuid que empieza en «ffffffff» y la segunda uno en «00000000», el orden del
--    azar que confundía a la función vieja.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
  values (:'va', :'tru', :'alm', 'entrada', 10, 'prueba', :'hace_una_hora') returning id as ma1 \\gset
insert into retail.costo_historial (id, variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (('ffffffff' || substr(gen_random_uuid()::text, 9))::uuid, :'va', 0, 15, 10, 20, 20, 'compra', :'ma1', now());
select retail.fn_aplicar_movimiento(:'ma1') as _a1 \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
  values (:'va', :'tru', :'alm', 'entrada', 10, 'prueba', :'hace_una_hora') returning id as ma2 \\gset
insert into retail.costo_historial (id, variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (('00000000' || substr(gen_random_uuid()::text, 9))::uuid, :'va', 10, 20, 10, 30, 25, 'compra', :'ma2', now());
select retail.fn_aplicar_movimiento(:'ma2') as _a2 \\gset
update retail.variantes set costo = 25 where id = :'va';
select 'a_premisa|' || (h1.created_at = h2.created_at) || '|' || (h2.orden > h1.orden) || '|' || (h2.id < h1.id)
  from retail.costo_historial h1, retail.costo_historial h2 where h1.movimiento_id = :'ma1' and h2.movimiento_id = :'ma2';

-- ② Talla B: dos compras que se cruzan. La que empezó 5 segundos antes esperó el candado de la talla y escribió DESPUÉS, sobre lo que
--    dejó la otra: su fila llegó segunda con una hora anterior.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
  values (:'vb', :'tru', :'alm', 'entrada', 10, 'prueba', :'hace_una_hora') returning id as mb1 \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (:'vb', 0, 15, 10, 20, 20, 'compra', :'mb1', now());
select retail.fn_aplicar_movimiento(:'mb1') as _b1 \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
  values (:'vb', :'tru', :'alm', 'entrada', 10, 'prueba', :'hace_una_hora') returning id as mb2 \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (:'vb', 10, 20, 10, 24, 22, 'compra', :'mb2', now() - interval '5 seconds');
select retail.fn_aplicar_movimiento(:'mb2') as _b2 \\gset
update retail.variantes set costo = 22 where id = :'vb';
select 'b_premisa|' || (h2.created_at < h1.created_at) || '|' || (h2.orden > h1.orden)
  from retail.costo_historial h1, retail.costo_historial h2 where h1.movimiento_id = :'mb1' and h2.movimiento_id = :'mb2';

-- ③ Control, talla C: la cadena rota de verdad. Entre dos compras alguien llevó el costo de 20 a 18 por fuera del libro.
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
  values (:'vc', :'tru', :'alm', 'entrada', 10, 'prueba', :'hace_una_hora') returning id as mc1 \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (:'vc', 0, 15, 10, 20, 20, 'compra', :'mc1', now() - interval '1 day');
select retail.fn_aplicar_movimiento(:'mc1') as _c1 \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
  values (:'vc', :'tru', :'alm', 'entrada', 10, 'prueba', :'hace_una_hora') returning id as mc2 \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (:'vc', 10, 18, 10, 32, 25, 'compra', :'mc2', now());
select retail.fn_aplicar_movimiento(:'mc2') as _c2 \\gset
update retail.variantes set costo = 25 where id = :'vc';

-- ④ Control, talla D: el costo de la talla (21) no es el de la última fila del libro (20).
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, created_at)
  values (:'vd', :'tru', :'alm', 'entrada', 10, 'prueba', :'hace_una_hora') returning id as md1 \\gset
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at)
  values (:'vd', 0, 15, 10, 20, 20, 'compra', :'md1', now());
select retail.fn_aplicar_movimiento(:'md1') as _d1 \\gset
update retail.variantes set costo = 21 where id = :'vd';

-- La sesión de Felipe (líder), como la arma PostgREST.
set local request.jwt.claim.sub = '${FELIPE}';
set local request.jwt.claims = '{"sub":"${FELIPE}","role":"authenticated"}';
select set_config('request.headers', '{}', true) as _h \\gset
${LEER("")}
-- ⑤ Pegar la migración dos veces deja las dos funciones igual y las mismas respuestas.
select md5(prosrc) as md5_variantes from pg_proc where oid = '${VARIANTES}'::regprocedure \\gset
select md5(prosrc) as md5_comparacion from pg_proc where oid = '${COMPARACION}'::regprocedure \\gset
${MIGRACION ?? "select 'sin_migracion|';"}
select 'pegar_dos_veces|' || (select md5(prosrc) = :'md5_variantes' from pg_proc where oid = '${VARIANTES}'::regprocedure)
       || '|' || (select md5(prosrc) = :'md5_comparacion' from pg_proc where oid = '${COMPARACION}'::regprocedure);
${LEER("otra_vez_")}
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
const ESPERADO = "oficial|oficial|alterado|alterado";

esperar("la migración existe", MIGRACION !== null, RUTA_MIGRACION);

// Las premisas: que el escenario arma de verdad el empate y el cruce que se prueban.
esperar("talla A: las dos filas tienen la MISMA hora, la segunda llegó después y su uuid es MENOR (el orden del azar que confundía)",
  linea("a_premisa") === "true|true|true", linea("a_premisa"));
esperar("talla B: la fila que llegó segunda tiene la hora ANTERIOR (el cruce de dos compras)", linea("b_premisa") === "true|true", linea("b_premisa"));

// El arreglo, en las dos funciones: A y B «oficial»; los controles C y D siguen «alterado».
esperar("Resumen (fn_resumen_variantes): A y B «oficial», C y D «alterado»", linea("resumen") === ESPERADO, linea("resumen"));
esperar("Comparar períodos (fn_resumen_comparacion): lo mismo", linea("comparacion") === ESPERADO, linea("comparacion"));

// Pegar dos veces.
esperar("pegar la migración dos veces deja las dos funciones igual",
  MIGRACION !== null && linea("pegar_dos_veces") === "true|true", linea("pegar_dos_veces"));
esperar("…y las mismas respuestas", linea("otra_vez_resumen") === ESPERADO && linea("otra_vez_comparacion") === ESPERADO,
  [linea("otra_vez_resumen"), linea("otra_vez_comparacion")]);

console.log(fallos ? `\n${fallos} falló` : "\nTodo bien");
process.exit(fallos ? 1 : 0);
