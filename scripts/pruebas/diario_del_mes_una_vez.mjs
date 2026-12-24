#!/usr/bin/env node
/**
 * El diario del mes se arma una vez por lectura (ADR-0774; `20261224171000_el_diario_del_mes_una_vez.sql`): Balance, el estado de resultados, el
 * Resumen y el diario mismo responden EXACTAMENTE lo mismo que antes. Es plata: se compara todo, no una muestra.
 *
 * QUÉ PRUEBA
 *   · Las lecturas que ve la web (`fn_estado_resultados`, `fn_balance_por_tienda`, `fn_balance_general`, `fn_resumen_finanzas_partes`, el IGV de las
 *     ventas, el cuadre, los saldos por cuenta) y las piezas que cambiaron por dentro (`fn_asientos`, `fn_diario`, `fn_conteo_explicado`,
 *     `fn_aliada_ventas`, `fn_asientos_dinero_y_caja`) dan la misma respuesta con la versión nueva y con la de antes: md5 de sus filas, caso por caso.
 *     Lo que tiene un orden se compara en su orden.
 *   · Los casos: el líder, la integrante con «Reportes financieros» (ve todo sin ser líder), una terminal de una sola sede (no comparte el diario) y sin
 *     cuenta. Con sede y sin sede. A hoy, ayer, el día 1, el fin de cada mes anterior, a mitad de uno, hace 200 días y en unos días.
 *   · Cinco maneras de partir el rango, que es donde compartir el diario podría salir mal: el punto de partida meses atrás, a mitad del mes en curso, a
 *     mitad de un mes que ya tiene su foto, mañana, y Finanzas empezando este mes.
 *   · Se arma UNA vez: contando las veces que se llama a `fn_asientos`, Balance y el Resumen con balance pasan de dos a una.
 *   · CONTROL (la prueba puede fallar): con una pieza rota a propósito, la comparación SÍ sale distinta. Si saliera igual, la escena no la ejercita.
 *   · `fn_perdida_razon` dice 'conteo' solo para los tres motivos que `fn_conteo_explicado` lleva escritos: un cuarto lo dejaría ciego.
 *   · La migración está aplicada, sus índices están y sus permisos son los de siempre.
 *
 * LA ESCENA se arma dentro de la transacción, con semilla fija y fechas relativas a hoy: 300 ventas de 75 días en dos tiendas (con anuladas, de prueba, en
 * el filo de la medianoche, con líneas de la empresa aliada y su dueño sellado o no), devoluciones, cobros con tarjeta y QR en las dos máquinas, sus abonos
 * con comisión, conteos de los tres motivos que se cruzan o se explican con una venta sin registrar, gastos de las tiendas y del Taller, y un cambio de la
 * tasa del IGV a mitad de camino (si la tasa se tomara una sola vez para todo, se notaría).
 *
 * CÓMO. Todo en UNA transacción con ROLLBACK. La versión de antes se arma deshaciendo los reemplazos de la propia migración
 * (`_deshacer_20261224171000.mjs`).
 *
 * USO
 *   node scripts/pruebas/diario_del_mes_una_vez.mjs                  → contra la base `postgres` del stack local
 *   node scripts/pruebas/diario_del_mes_una_vez.mjs --base cayla_x   → contra otra base del mismo contenedor (una copia)
 *   … --tope 300                                                     → segundos que puede tardar una sentencia (120 si no se dice)
 */
import { execFileSync } from "node:child_process";
import { DESHACER_DIARIO_UNA_VEZ, REHACER_DIARIO_UNA_VEZ, md5DeAntes } from "./_deshacer_20261224171000.mjs";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const argumento = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const BASE = argumento("--base") ?? "postgres";
const TOPE = Number(argumento("--tope") ?? 120);
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder (seed)
const MICAELA = "22222222-2222-4222-8222-000000000003"; // integrante de una tienda (seed)
const TERMINAL = "44444444-4444-4444-8444-0000000007b4"; // se crea dentro: una terminal con «Reportes financieros» ve solo su sede
const NADIE = "99999999-9999-4999-8999-999999999999"; // una cuenta que no existe
const LLEGO_TARDE = "44444444-4444-4444-8444-0000000007b5"; // el gasto que vence la foto: siempre el mismo, porque el diario dice de qué fila sale cada línea
const SIN_REGISTRAR = "22222222-2222-4222-8222-222222222222"; // la centinela de «Prenda sin registrar»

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
  console.log(`${ok ? "✓" : "✗"} ${nombre}${!ok && detalle ? `\n    ${String(detalle).slice(0, 1200)}` : ""}`);
}

if (!DESHACER_DIARIO_UNA_VEZ) {
  console.error("✗ No encuentro supabase/migrations/20261224171000_el_diario_del_mes_una_vez.sql: sin ella no hay versión de antes que comparar.");
  process.exit(1);
}

// ---- Las sedes de la base (se leen antes: cada caso es una sentencia con su sede escrita) -------------------------------------------------
let T1, T2, TALLER, ALIADA;
try {
  [T1, T2, TALLER, ALIADA] = psql(`
with t1 as (select c.ubicacion_asignada_id as id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${MICAELA}'),
-- La otra tienda y la aliada: donde ya opera, si la base lo dice; si no (una base recién sembrada), la escena la registra ahí.
al as (select u.id as ubicacion_id, m.id as empresa_id from retail.ubicaciones u cross join retail.empresas m
         left join retail.empresa_sedes es on es.ubicacion_id = u.id and es.empresa_id = m.id
        where m.id <> retail.fn_empresa_casa_id() and u.tipo = 'tienda' and u.activo and u.id <> (select id from t1)
        order by (es.empresa_id is null), u.nombre, m.nombre limit 1)
select (select id from t1), (select ubicacion_id from al), (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1), (select empresa_id from al);`)
    .trim()
    .split("|");
} catch (err) {
  console.error(`✗ No se pudieron leer las sedes de «${BASE}»:\n${String(err.stderr ?? err.message).slice(0, 2000)}`);
  process.exit(1);
}
if (!T1 || !T2 || !TALLER || !ALIADA) {
  console.error(`✗ La base «${BASE}» no tiene lo que la escena necesita: la tienda de la integrante del seed, otra tienda, una empresa aliada y un Taller.`);
  process.exit(1);
}

// ---- Ayudantes de la transacción ------------------------------------------------------------------------------------------------------
const AYUDANTES = `
create function pg_temp.diario_uno(p text[]) returns text language sql volatile as $f$ select p[1 + floor(random() * cardinality(p))::int] $f$;
create function pg_temp.diario_azar(p_de numeric, p_a numeric) returns numeric language sql volatile as $f$ select round((p_de + random()::numeric * (p_a - p_de)), 2) $f$;
-- Una hora de ese día en Lima; una de cada diez, en el filo de la medianoche. Nunca después de ahora.
create function pg_temp.diario_hora(p_dia date) returns timestamptz language sql volatile as $f$
  select least((p_dia + case floor(random() * 20)::int when 0 then time '00:00' when 1 then time '23:59:59' else time '08:00' + random() * interval '14 hours' end)
                 at time zone 'America/Lima', now())
$f$;
create temp table huellas (fase text, caso text, quien text, huella text, filas bigint);
create function pg_temp.diario_soy(p_quien text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', case p_quien
      when 'lider' then '${FELIPE}' when 'integrante' then '${MICAELA}' when 'terminal' then '${TERMINAL}' else '${NADIE}' end,
    'role', 'authenticated')::text, true);
end $f$;
-- La huella de una lectura para una cuenta: md5 de sus filas, en el orden en que llegan o, si la función no promete uno, ordenadas. Un error (sin
-- permiso, un rango inválido) también es una respuesta.
create function pg_temp.diario_tomar(p_fase text, p_caso text, p_quien text, p_en_orden boolean, p_sql text) returns void language plpgsql as $f$
declare v_h text; v_n bigint;
begin
  perform pg_temp.diario_soy(p_quien);
  begin
    execute format('select md5(coalesce(string_agg(t.f, E''\\n'' order by %s), '''')), count(*) from (select row_number() over () as n, x::text as f from (%s) x) t',
                   case when p_en_orden then 't.n' else 't.f' end, p_sql) into v_h, v_n;
  exception when others then
    v_h := 'ERROR ' || sqlstate || ' ' || sqlerrm; v_n := -1;
  end;
  insert into huellas values (p_fase, p_caso, p_quien, v_h, v_n);
end $f$;
`;

// ---- La escena --------------------------------------------------------------------------------------------------------------------------
const uno = (...xs) => `pg_temp.diario_uno(array[${xs.map((x) => `'${x}'`).join(", ")}])`;
const azar = (a, b) => `pg_temp.diario_azar(${a}, ${b})`;
const hora = (d) => `pg_temp.diario_hora(${d})`;
const ESCENA = `
create temp table e as
select h.hoy, date_trunc('month', h.hoy)::date as mes, (date_trunc('month', h.hoy) - interval '1 month')::date as mes_ant,
       (date_trunc('month', h.hoy) - interval '1 day')::date as fin_ant, (date_trunc('month', h.hoy) - interval '2 months')::date as mes_foto,
       (date_trunc('month', h.hoy) - interval '1 month' - interval '1 day')::date as fin_foto,
       '${T1}'::uuid as t1, '${T2}'::uuid as t2, '${TALLER}'::uuid as taller, '${ALIADA}'::uuid as aliada, retail.fn_empresa_casa_id() as casa
  from (select retail.fn_hoy_lima() as hoy) h;
insert into retail.rol_modulos (rol_id, modulo)
select r, 'reportes_financieros' from unnest(array[retail.fn_rol_por_clave('integrante'), retail.fn_rol_por_clave('terminal_administrativa')]) r on conflict do nothing;
insert into auth.users (id, aud, role, email) values ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal@prueba-diario-una-vez.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
select e.t2, 'Terminal (prueba diario)', retail.fn_rol_por_clave('terminal_administrativa'), '${TERMINAL}', true from e;

insert into retail.empresa_sedes (empresa_id, ubicacion_id) select e.casa, u.id from e, retail.ubicaciones u on conflict do nothing;
insert into retail.empresa_sedes (empresa_id, ubicacion_id) select e.aliada, e.t2 from e on conflict do nothing;

select setseed(0.774);
-- Sin disparadores ni llaves foráneas: lo que se prueba es cómo se lee, no cómo se guarda.
set local session_replication_role = replica;
-- La empresa aliada lleva su cuenta desde hace 60 días: una venta suya de antes no entra a la cuenta. Finanzas, los faltantes y los sobrantes, desde antes de todo.
update retail.empresas set cuenta_corriente_desde = e.hoy - 60 from e where id = e.aliada;
update retail.parametros_finanzas set inicio_finanzas = (e.mes_foto - interval '2 months')::date, mermas_asientan_desde = e.hoy - 65, sobrantes_asientan_desde = e.hoy - 50 from e where id;
-- La tasa del IGV cambia hace 33 días y otra vez hace 5: cada venta lleva la de su día.
insert into retail.parametros_tributarios (nombre, valor, vigente_desde) select 'igv', x.v, x.d from e cross join lateral (values (0.105, e.hoy - 33), (0.16, e.hoy - 5)) x(v, d);
-- Seis modelos, dos de ellos de la aliada, con todas sus tallas y colores.
create temp table modelos as select p.id, row_number() over (order by p.id) as n from retail.productos p
 where (select count(*) from retail.variantes v where v.producto_id = p.id and v.talla_id is not null and v.color_codigo is not null) >= 4 order by p.id limit 6;
update retail.productos p set empresa_id = case when m.n <= 2 then e.aliada else e.casa end from modelos m, e where p.id = m.id;
create temp table prendas as select v.id, v.producto_id, p.categoria_id, v.talla_id, v.color_codigo, p.empresa_id, row_number() over (order by v.id) as n
  from retail.variantes v join retail.productos p on p.id = v.producto_id join modelos m on m.id = p.id where v.talla_id is not null and v.color_codigo is not null;
create function pg_temp.diario_prenda() returns uuid language plpgsql volatile as $f$ begin return (select x.id from prendas x order by random() limit 1); end $f$;
select 'ESCENA|modelos|' || (count(*) = 6) from modelos;

-- Las ventas: 300 en 75 días, dos de cada tres donde opera la aliada; una de cada diez, anulada otro día; algunas de prueba.
create temp table ventas_prueba as
select gen_random_uuid() as id, x.*, case when x.anulada then least(x.cuando + random() * interval '20 days', now()) end as anulada_en
  from (select case when random() < 0.34 then e.t1 else e.t2 end as u, ${hora("e.hoy - floor(random() * 75)::int")} as cuando, random() < 0.1 as anulada, random() < 0.03 as prueba
          from e, generate_series(1, 300) offset 0) x;
insert into retail.ventas (id, ubicacion_id, estado, created_at, anulado_en, motivo_anulacion, es_prueba)
select id, u, case when anulada then 'anulada' else 'completada' end, cuando, anulada_en, case when anulada then 'prueba' end, prueba from ventas_prueba;
create temp table lineas_prueba as
select gen_random_uuid() as id, x.* from (select v.id as venta_id, v.u, v.cuando, v.anulada, pg_temp.diario_prenda() as var, 1 + (random() < 0.2)::int as cant, ${azar(20, 260)} as precio,
         case when random() < 0.3 then ${azar(1, 15)} else 0 end as descuento, case when random() < 0.06 then 0 else ${azar(8, 90)} end as costo
    from ventas_prueba v, generate_series(1, 2) i where i = 1 or random() < 0.5 offset 0) x;
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario, motivo_descuento, motivo_descuento_detalle)
select id, venta_id, var, cant, precio, descuento, costo, case when descuento > 0 then 'otro' end, case when descuento > 0 then 'prueba' end from lineas_prueba;
-- Su salida del stock: seis de cada diez llevan sellado el dueño, y algunas uno que no es el del modelo (manda el sello).
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, venta_item_id, created_at, empresa_id)
select l.var, l.u, 'salida', l.cant, 'venta', l.id, l.cuando, case when random() < 0.6 then case when random() < 0.12 then e.aliada else p.empresa_id end end
  from e, lineas_prueba l join prendas p on p.id = l.var;
-- Lo que volvió de una anulada: vendible, dañada sin movimiento o dañada que sí volvió a la mercadería; o sin anotar.
insert into retail.venta_anulacion_items (venta_id, venta_item_id, condicion, movimiento_id)
select l.venta_id, l.id, ${uno("vendible", "danada_reparacion", "danada_donar")}, case when random() < 0.4 then gen_random_uuid() end from lineas_prueba l where l.anulada and random() < 0.75;
-- Una de cada doce líneas, devuelta y aprobada otro día.
create temp table devueltas as select gen_random_uuid() as id, l.id as linea, l.venta_id, l.u, l.cuando, l.precio, l.descuento from lineas_prueba l where not l.anulada and random() < 0.085;
insert into retail.devoluciones (id, venta_id, ubicacion_id, estado, motivo, reembolso_monto, reembolso_metodo, aprobado_en, created_at)
select d.id, d.venta_id, d.u, 'aprobada', 'prueba', (d.precio - d.descuento), ${uno("efectivo", "yape")}, least(d.cuando + random() * interval '12 days', now()), d.cuando from devueltas d;
insert into retail.devolucion_items (devolucion_id, venta_item_id, cantidad, condicion) select d.id, d.linea, 1, ${uno("vendible", "danada_reparacion")} from devueltas d;
-- Los cobros: la mitad con tarjeta o QR en una de las máquinas; cada una con sus tarifas (con y sin IGV sobre la tasa, y con días gratis al mes).
create temp table maquinas as select m.id, m.cuenta_id, row_number() over (order by m.nombre) as n from retail.pos_maquinas m;
insert into retail.pos_tarifas (maquina_id, medio, tasa_pct, igv_sobre_tasa, cargo_fijo, vigente_desde, gratis_hasta_dia)
select m.id, x.medio, x.tasa, x.igv, x.fijo, e.hoy - x.hace, x.gratis
  from e, maquinas m cross join lateral (values ('tarjeta', 3.19, true, 0.30, 40, 0), ('tarjeta', 2.75, false, 0, 12, 3), ('qr', 1.80, true, 0, 25, 0)) x(medio, tasa, igv, fijo, hace, gratis);
create temp table cobros as
select v.id as venta_id, v.u, v.cuando, ${uno("efectivo", "yape", "tarjeta", "tarjeta", "tarjeta", "qr")} as medio, (1 + floor(random() * (select count(*) from maquinas)))::int as maq,
       (select sum((l.precio - l.descuento) * l.cant) from lineas_prueba l where l.venta_id = v.id) as monto from ventas_prueba v;
insert into retail.venta_pagos (venta_id, metodo, monto, cuenta_dinero_id)
select c.venta_id, c.medio, c.monto, case when c.medio in ('tarjeta', 'qr') then m.cuenta_id end from cobros c left join maquinas m on m.n = c.maq;
-- Los abonos de la máquina: ocho de cada diez lotes, hasta seis días después; su comisión de verdad es un gasto que dice qué abono la descontó.
create temp table lotes as
select gen_random_uuid() as mov, gen_random_uuid() as gasto, x.*, least(x.f + floor(random() * 6)::int, e.hoy) as abonado, ${azar(1, 25)} as comision
  from e, (select m.cuenta_id, (c.cuando at time zone 'America/Lima')::date as f, c.u, c.medio, sum(c.monto) as bruto from cobros c join maquinas m on m.n = c.maq
            where c.medio in ('tarjeta', 'qr') group by 1, 2, 3, 4) x where random() < 0.8;
insert into retail.gastos (id, categoria, descripcion, fecha, monto_total, igv, medio_pago, cuenta_dinero_id)
select l.gasto, 'comision_bancaria', 'Comisión (prueba diario)', l.abonado, l.comision, 0, 'transferencia', l.cuenta_id from lotes l;
insert into retail.movimientos_dinero (id, tipo, fecha, cuenta_origen_id, cuenta_destino_id, monto, comision, gasto_comision_id, referencia, estado, motivo_anulacion, anulado_en)
select l.mov, 'abono_tarjeta', l.abonado, l.cuenta_id, (select c.id from retail.cuentas_dinero c where c.tipo = 'banco' order by c.orden, c.id limit 1), l.bruto - l.comision, l.comision, l.gasto,
       'prueba diario', case when x.a then 'anulado' else 'vigente' end, case when x.a then 'prueba' end, case when x.a then now() end
  from (select l.*, random() < 0.06 as a from lotes l) l cross join lateral (select l.a) x;
insert into retail.pos_abonos_lotes (movimiento_dinero_id, cuenta_id, clave, fecha, ubicacion_id, medio, bruto)
select l.mov, l.cuenta_id, 'cobros:' || l.cuenta_id || ':' || l.f || ':' || l.u || ':' || l.medio, l.f, l.u, l.medio, l.bruto from lotes l;

-- Los conteos: de los tres motivos, faltantes y sobrantes del mismo modelo el mismo día (se cruzan), y ajustes con otro motivo, que no cuentan.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at, empresa_id)
select p.id, case when random() < 0.5 then e.t1 else e.t2 end, 'ajuste', case when random() < 0.55 then -1 else 1 end * (1 + floor(random() * 3)::int),
       ${uno("conteo", "conteo_fisico", "hallazgo_conteo", "hallazgo_conteo", "conteo_arranque", "robo", "error_de_registro")}, ${hora("e.hoy - x.dia")}, case when random() < 0.1 then e.aliada end
  from e, (select 3 * floor(random() * 24)::int as dia, pg_temp.diario_prenda() as var from generate_series(1, 320) offset 0) x join prendas p on p.id = x.var;
-- Y ventas cerradas sin su prenda: la que faltó en un conteo de después se vendió sin registrar.
create temp table sueltas as
select gen_random_uuid() as venta, gen_random_uuid() as linea, x.u, x.cuando, p.categoria_id, p.talla_id, p.color_codigo, ${azar(40, 150)} as precio, ${azar(15, 45)} as costo
  from (select case when random() < 0.5 then e.t1 else e.t2 end as u, ${hora("e.hoy - 20 - floor(random() * 50)::int")} as cuando, pg_temp.diario_prenda() as var from e, generate_series(1, 60) offset 0) x
  join prendas p on p.id = x.var;
insert into retail.ventas (id, ubicacion_id, estado, created_at) select venta, u, 'completada', cuando from sueltas;
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, descuento_unitario, costo_unitario) select linea, venta, '${SIN_REGISTRAR}', 1, precio, 0, costo from sueltas;
insert into retail.venta_pagos (venta_id, metodo, monto) select venta, 'yape', precio from sueltas;
insert into retail.prendas_por_regularizar (venta_item_id, ubicacion_id, descripcion, categoria_id, talla_id, color_codigo, precio_cobrado, vendido_en, estado, cierre_id)
select linea, u, 'prueba diario', categoria_id, talla_id, color_codigo, precio, cuando, 'cerrada_sin_prenda', gen_random_uuid() from sueltas;

-- Gastos de las tiendas, de la empresa y de las cuentas del Taller (tela y maquila: 241 y 231), todos los meses y también el día en que puede caer el punto de partida.
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
select case x.c when 'telas_insumos' then e.taller when 'maquila' then e.taller else (case floor(random() * 3)::int when 0 then e.t1 when 1 then e.t2 end) end, x.c, 'prueba diario', x.f, x.m,
       case when x.c = 'viaje_compra' then round(x.m * 0.18 / 1.18, 2) else 0 end, 'transferencia', 'vigente'
  from e, (select ${uno("telas_insumos", "maquila", "alquileres", "luz", "viaje_compra")} as c, e.hoy - floor(random() * 75)::int as f, ${azar(30, 900)} as m from e, generate_series(1, 90) offset 0) x;
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
select e.taller, x.c, 'prueba diario', x.f, x.m, 0, 'transferencia', 'vigente'
  from e cross join lateral (values ('telas_insumos', least(e.mes + 2, e.hoy), 111.11), ('maquila', least(e.mes + 2, e.hoy) - 1, 222.22), ('telas_insumos', e.mes, 33.33), ('maquila', e.fin_ant, 44.44),
                                    ('telas_insumos', e.mes_foto + 9, 55.55), ('maquila', e.mes_foto + 8, 66.66)) x(c, f, m);
-- Sin estadísticas de lo recién insertado, Postgres elige planes malos y la prueba tarda el doble.
analyze retail.devolucion_items, retail.devoluciones, retail.empresa_sedes, retail.gastos, retail.movimientos, retail.movimientos_dinero, retail.parametros_tributarios, retail.pos_abonos_lotes, retail.pos_tarifas, retail.prendas_por_regularizar, retail.terminales, retail.venta_anulacion_items, retail.venta_items, retail.venta_pagos, retail.ventas;
set local session_replication_role = origin;

-- La configuración de cada fase: el punto de partida del Balance, desde cuándo cuenta Finanzas, y las fotos de los dos meses anteriores tomadas de nuevo
-- (la de uno se vence después con un gasto que llega tarde).
create function pg_temp.diario_fase(p_arranque date, p_finanzas date, p_foto boolean) returns void language plpgsql as $f$
declare v e%rowtype;
begin
  select * into strict v from e;
  execute 'set local session_replication_role = replica';
  delete from retail.saldos_iniciales;
  delete from retail.gastos where descripcion = 'llegó tarde (prueba diario)';
  insert into retail.saldos_iniciales (fecha, cuenta, debe, haber, origen, nota)
  select p_arranque, x.c, x.d, x.h, 'manual', 'prueba diario' from (values ('101', 1000, 0), ('241', 300, 0), ('231', 200, 0), ('50', 0, 1500)) x(c, d, h);
  update retail.parametros_finanzas set inicio_finanzas = p_finanzas, usar_foto_diario = p_foto where id;
  execute 'set local session_replication_role = origin';
  delete from retail.diario_vencido_marcas;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform retail.tomar_foto_diario(v.mes_foto), retail.tomar_foto_diario(v.mes_ant);
  perform pg_temp.diario_soy('lider');
  insert into retail.gastos (id, ubicacion_id, categoria, descripcion, fecha, monto_total, igv, medio_pago, estado)
  values ('${LLEGO_TARDE}', v.t1, 'luz', 'llegó tarde (prueba diario)', v.mes_ant + 11, 177, 0, 'transferencia', 'vigente');
end $f$;
`;

// ---- Los casos --------------------------------------------------------------------------------------------------------------------------
const e = (columna) => `(select ${columna} from e)`;
const uuid = (id) => `'${id}'::uuid`;
const FASES = [
  ["de siempre", `${e("mes_foto - 20")}, ${e("(mes_foto - interval '2 months')::date")}, true`],
  ["el punto de partida a mitad del mes", `${e("least(mes + 2, hoy)")}, ${e("(mes_foto - interval '2 months')::date")}, true`],
  ["el punto de partida a mitad de un mes con foto", `${e("mes_foto + 9")}, ${e("(mes_foto - interval '2 months')::date")}, true`],
  ["el punto de partida, mañana", `${e("hoy + 1")}, ${e("(mes_foto - interval '2 months')::date")}, true`],
  ["Finanzas empieza este mes, sin foto", `${e("mes_foto + 9")}, ${e("mes")}, false`],
];
const TODOS = ["lider", "integrante", "terminal", "nadie"];
const total = { n: 0 };
const caso = (nombre, quien, enOrden, plantilla, ...args) => {
  total.n++;
  return `select pg_temp.diario_tomar(:'fase', :'config' || ' · ${nombre}', '${quien}', ${enOrden}, format($s$${plantilla}$s$${args.map((a) => `, ${a}`).join("")}));`;
};
// Lo que lee el diario entero. En las fases que mueven el rango, solo lo que ese cambio alcanza: el Balance en sus fechas, y el mes y el Resumen con balance.
function casosDeCadaFase(completa) {
  const l = [];
  for (const [n, desde, hasta] of [
    ["el mes", e("mes"), e("hoy")],
    ["el mes anterior", e("mes_ant"), e("fin_ant")],
    ["el mes con foto", e("mes_foto"), e("fin_foto")],
    ["a caballo", e("mes_ant + 5"), e("hoy")],
    ["un día", e("hoy"), e("hoy")],
    ["al revés", e("hoy"), e("mes_ant")],
  ].slice(0, completa ? 6 : 1)) {
    for (const q of TODOS) l.push(caso(`ER ${n}`, q, true, "select * from retail.fn_estado_resultados(%L, %L, null)", desde, hasta));
    for (const s of [T1, T2, TALLER]) l.push(caso(`ER ${n} de ${s.slice(0, 4)}`, "lider", true, "select * from retail.fn_estado_resultados(%L, %L, %L)", desde, hasta, uuid(s)));
    l.push(caso(`ER ${n}, tienda ajena`, "terminal", true, "select * from retail.fn_estado_resultados(%L, %L, %L)", desde, hasta, uuid(T1)));
  }
  for (const [n, corte] of [
    ["hoy", "null::date"],
    ["ayer", e("hoy - 1")],
    ["el día 1", e("mes")],
    ["el tercer día", e("least(mes + 2, hoy)")],
    ["fin del mes anterior", e("fin_ant")],
    ["a mitad del mes anterior", e("mes_ant + 11")],
    ["fin del mes con foto", e("fin_foto")],
    ["a mitad del mes con foto", e("mes_foto + 9")],
    ["hace 200 días", e("hoy - 200")],
    ["en cinco días", e("hoy + 5")],
  ])
    for (const q of completa ? TODOS : ["lider", "terminal"]) l.push(caso(`BAL por tienda, ${n}`, q, true, "select * from retail.fn_balance_por_tienda(%L)", corte));
  for (const [n, corte] of [["hoy", "null::date"], ["fin del mes anterior", e("fin_ant")]].slice(0, completa ? 2 : 1)) {
    for (const q of ["lider", "integrante", "terminal"]) l.push(caso(`BAL general, ${n}`, q, true, "select * from retail.fn_balance_general(%L, null)", corte));
    for (const s of [T2, TALLER]) l.push(caso(`BAL general de ${s.slice(0, 4)}, ${n}`, "lider", true, "select * from retail.fn_balance_general(%L, %L)", corte, uuid(s)));
  }
  for (const [n, partes] of [
    ["el mes con balance", "array['resultados_mes','presupuesto','balance']"],
    ["el mes sin balance", "array['resultados_mes','presupuesto']"],
    ["solo el balance", "array['balance']"],
    ["los avisos", "array['resultados_anterior']"],
    ["entero", "null"],
  ].slice(0, completa ? 5 : 1)) {
    // «ms» es su cronómetro.
    const leer = (sede, empresa) => `select (retail.fn_resumen_finanzas_partes(${sede}, ${empresa}, ${partes}) - 'ms')::text`;
    for (const q of TODOS) l.push(caso(`RES ${n}`, q, true, leer("null", "false")));
    l.push(caso(`RES ${n}, la empresa`, "lider", true, leer("null", "true")));
    for (const s of [T1, T2, TALLER]) l.push(caso(`RES ${n} de ${s.slice(0, 4)}`, "lider", true, leer(`'${s}'`, "false")));
  }
  return l.join("\n");
}
// Lo que se compara una vez: las piezas que cambiaron y las demás lecturas que arman el diario.
function casosDeUnaVez() {
  const l = [];
  const todas = `array(select id from retail.ubicaciones)`;
  for (const [n, desde, hasta] of [
    ["todo", e("mes_foto - 20"), e("hoy")],
    ["el mes", e("mes"), e("hoy")],
    ["el mes anterior", e("mes_ant"), e("fin_ant")],
    ["un día", e("hoy - 5"), e("hoy - 5")],
  ]) {
    for (const q of ["lider", "integrante", "terminal"]) {
      l.push(caso(`PIEZA fn_diario, ${n}`, q, false, "select * from retail.fn_diario(%L, %L, null)", desde, hasta));
      l.push(caso(`PIEZA fn_asientos, ${n}`, q, false, "select * from retail.fn_asientos(%L, %L, null)", desde, hasta));
    }
    l.push(caso(`PIEZA fn_asientos de una sede, ${n}`, "lider", false, "select * from retail.fn_asientos(%L, %L, %L)", desde, hasta, uuid(T2)));
    l.push(caso(`PIEZA dinero y caja, ${n}`, "lider", false, `select * from retail.fn_asientos_dinero_y_caja(%L, %L, true, ${todas})`, desde, hasta));
    l.push(caso(`PIEZA dinero y caja de una sede, ${n}`, "lider", false, `select * from retail.fn_asientos_dinero_y_caja(%L, %L, false, array['${T2}'::uuid])`, desde, hasta));
    l.push(caso(`PIEZA ventas de la aliada, ${n}`, "lider", false, `select * from retail.fn_aliada_ventas('${ALIADA}', %L, %L, true, ${todas})`, desde, hasta));
    l.push(caso(`PIEZA ventas de la aliada en su sede, ${n}`, "lider", false, `select * from retail.fn_aliada_ventas('${ALIADA}', %L, %L, false, array['${T2}'::uuid])`, desde, hasta));
    l.push(caso(`PIEZA ventas de la aliada en otra sede, ${n}`, "lider", false, `select * from retail.fn_aliada_ventas('${ALIADA}', %L, %L, false, array['${TALLER}'::uuid])`, desde, hasta));
    l.push(caso(`OTRA el IGV de las ventas, ${n}`, "lider", false, "select * from retail.fn_igv_de_las_ventas(%L, %L)", desde, hasta));
    for (const q of ["lider", "integrante", "terminal"]) {
      l.push(caso(`DEL RESUMEN el cuadre de ventas, ${n}`, q, true, "select * from retail.fn_cuadre_ventas_finanzas(%L, %L)", desde, hasta));
      l.push(caso(`DEL RESUMEN el costo estimado, ${n}`, q, true, "select * from retail.fn_costo_estimado_resumen(%L, %L, null)", desde, hasta));
    }
    for (const s of [T1, T2]) l.push(caso(`DEL RESUMEN el costo estimado de ${s.slice(0, 4)}, ${n}`, "lider", true, "select * from retail.fn_costo_estimado_resumen(%L, %L, %L)", desde, hasta, uuid(s)));
  }
  for (const [n, mes] of [["este mes", e("mes")], ["el mes con foto", e("mes_foto")]]) l.push(caso(`DEL RESUMEN el medidor de confianza, ${n}`, "lider", true, "select * from retail.fn_finanzas_confianza(%L, null)", mes));
  l.push(caso("PIEZA ventas de CAYLA pedidas como aliada", "lider", false, `select * from retail.fn_aliada_ventas(retail.fn_empresa_casa_id(), %L, %L, true, ${todas})`, e("mes"), e("hoy")));
  l.push(caso("PIEZA conteo explicado", "lider", false, "select * from retail.fn_conteo_explicado()"));
  l.push(caso("OTRA los saldos por cuenta", "lider", false, "select * from retail.fn_saldos_por_cuenta(%L)", e("hoy")));
  l.push(caso("OTRA la comprobación contable", "lider", false, "select * from retail.fn_conciliacion_contable(%L)", e("hoy")));
  return l.join("\n");
}
const CASOS = FASES.map(
  ([nombre, args], i) => `\\set config '${nombre}'\nselect pg_temp.diario_fase(${args});\n${casosDeCadaFase(i === 0)}${i === 0 ? `\n${casosDeUnaVez()}` : ""}`,
).join("\n");
const COMPARACIONES = total.n;

// ---- Cuántas veces se arma el diario -------------------------------------------------------------------------------------------------------
// \`fn_asientos\` se cambia, dentro de la transacción, por una que cuenta y llama a la de verdad. Con las dos fotos al día, solo el mes en curso se arma.
const CONTAR = (version) => `
savepoint contar;
select pg_temp.diario_fase(${e("mes_foto")}, ${e("mes_foto")}, true);
delete from retail.diario_vencido_marcas;
select set_config('request.jwt.claims', '{"role":"service_role"}', true) as _servicio \\gset
select retail.tomar_foto_diario(e.mes_ant) as _foto from e \\gset
create temp sequence diario_armadas;
grant usage on sequence diario_armadas to public;
alter function retail.fn_asientos(date, date, uuid) rename to fn_asientos_contada;
create function retail.fn_asientos(p_desde date, p_hasta date, p_ubicacion_id uuid default null)
returns table (fecha date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, origen_tabla text, origen_id uuid, glosa text)
language plpgsql as $f$ begin perform nextval('pg_temp.diario_armadas'); return query select * from retail.fn_asientos_contada(p_desde, p_hasta, p_ubicacion_id); end $f$;
select pg_temp.diario_soy('lider');
${[
  ["Balance", "retail.fn_balance_por_tienda((select e.hoy from e))"],
  ["Resumen con balance", "retail.fn_resumen_finanzas_partes(null, false, array['resultados_mes','balance'])"],
  ["Estado de resultados", "retail.fn_estado_resultados((select e.mes from e), (select e.hoy from e), null)"],
]
  .map(([n, lectura]) => `alter sequence diario_armadas restart;
select md5(string_agg(x::text, ',')) as _leido from ${lectura} x \\gset
select 'ARMADAS|${version}|${n}|' || (nextval('pg_temp.diario_armadas') - 1);`)
  .join("\n")}
rollback to savepoint contar;
`;

// ---- Los controles: cada pieza rota a propósito, y la lectura que tiene que notarlo ---------------------------------------------------------
const CONTROLES = [
  ["sin preguntar de quién es la línea vendida, la cuenta de la aliada SÍ sale distinta", "retail.fn_aliada_ventas(uuid,date,date,boolean,uuid[])",
    "where retail.fn_dueno_de_la_linea(v.linea) = v_claure", "where retail.fn_dueno_de_la_linea(v.linea) is not null", 0,
    `select * from retail.fn_aliada_ventas('${ALIADA}', (select mes_foto from e), (select hoy from e), true, null)`],
  ["ni la de una venta anulada", "retail.fn_aliada_ventas(uuid,date,date,boolean,uuid[])",
    "where retail.fn_dueno_de_la_linea(x.linea) = v_claure", "where retail.fn_dueno_de_la_linea(x.linea) is not null", 0,
    `select * from retail.fn_aliada_ventas('${ALIADA}', (select mes_foto from e), (select hoy from e), true, null)`],
  ["sin uno de los tres motivos de conteo, lo explicado SÍ sale distinto", "retail.fn_conteo_explicado()",
    "('conteo', 'conteo_fisico', 'hallazgo_conteo')", "('conteo', 'conteo_fisico')", 0, "select * from retail.fn_conteo_explicado()"],
  ["con las fechas de los faltantes y los sobrantes cambiadas entre sí, también", "retail.fn_conteo_explicado()",
    "then (select fd.mermas from fd) else (select fd.sobrantes from fd) end", "then (select fd.sobrantes from fd) else (select fd.mermas from fd) end", 0, "select * from retail.fn_conteo_explicado()"],
  ["con la tasa del IGV de hoy para todas las ventas, el diario SÍ sale distinto", "retail.fn_asientos(date,date,uuid)",
    "retail.fn_tasa_igv(x.f) as tasa from (select distinct vt.f from vt) x", "retail.fn_tasa_igv(retail.fn_hoy_lima()) as tasa from (select distinct vt.f from vt) x", 0,
    "select * from retail.fn_asientos((select mes_foto from e), (select hoy from e), null)"],
  ["y con la de hoy para las comisiones del período, también", "retail.fn_asientos_dinero_y_caja(date,date,boolean,uuid[])",
    "retail.fn_tasa_igv(x.f) as tasa from (select distinct p.f from pagos_est p) x", "retail.fn_tasa_igv(retail.fn_hoy_lima()) as tasa from (select distinct p.f from pagos_est p) x", 0,
    "select * from retail.fn_asientos_dinero_y_caja((select mes_foto from e), (select hoy from e), true, null)"],
  ["y para las de los lotes abonados, también", "retail.fn_asientos_dinero_y_caja(date,date,boolean,uuid[])",
    "retail.fn_tasa_igv(x.f) as tasa from (select distinct p.f from pagos_abonados p) x", "retail.fn_tasa_igv(retail.fn_hoy_lima()) as tasa from (select distinct p.f from pagos_abonados p) x", 0,
    "select * from retail.fn_asientos_dinero_y_caja((select mes_foto from e), (select hoy from e), true, null)"],
  ["contando también el IGV de las ventas anuladas, el cuadre SÍ sale distinto", "retail.fn_cuadre_ventas_finanzas(date,date)",
    "and a.estado = 'completada'", "", 0, "select * from retail.fn_cuadre_ventas_finanzas((select mes_foto from e), (select hoy from e))"],
  ["y si la línea pierde el estado de su venta, también", "retail.fn_cuadre_ventas_finanzas(date,date)",
    "on d.regla = 'venta' and v.id = d.origen_id", "on false", 0, "select * from retail.fn_cuadre_ventas_finanzas((select mes_foto from e), (select hoy from e))"],
  ["sin la sede de la aliada en la lista, sus líneas entran al costo estimado y SÍ sale distinto", "retail.fn_costo_estimado_resumen(date,date,uuid)",
    "e.id <> retail.fn_empresa_casa_id() and e.cuenta_corriente_desde is not null", "false", 0,
    "select * from retail.fn_costo_estimado_resumen((select mes_foto from e), (select hoy from e), null)"],
  ["con una línea menos en el diario compartido, el Balance SÍ sale distinto", "retail.fn_diario_armar(date,date,retail.diario_armado)",
    "from retail.fn_diario(v_desde, p_hasta, null) d)", "from retail.fn_diario(v_desde, p_hasta, null) d where d.cuenta <> '241')", 0, "select * from retail.fn_balance_por_tienda(null)"],
  ["y el estado de resultados que va con él en el Resumen, también", "retail.fn_diario_armar(date,date,retail.diario_armado)",
    "from retail.fn_diario(v_desde, p_hasta, null) d)", "from retail.fn_diario(v_desde, p_hasta, null) d where d.regla <> 'gasto')", 0,
    "select (retail.fn_resumen_finanzas_partes(null, false, array['resultados_mes','balance']) -> 'resultados_mes')::text"],
  ["sin lo de antes del mes, el Balance SÍ sale distinto", "BALANCE", "and (not v_junto or v_arr < (v_diario).desde)", "and not v_junto", 0, "select * from retail.fn_balance_por_tienda(null)"],
  ["contando lo de antes del punto de partida que cae a mitad del mes, también", "BALANCE", "and x.fecha >= v_arr and x.fecha <= v_corte", "and x.fecha <= v_corte", 1,
    "select * from retail.fn_balance_por_tienda(null)"],
  ["y sin contar su primer día, también", "BALANCE", "and x.fecha >= v_arr and x.fecha <= v_corte", "and x.fecha > v_arr and x.fecha <= v_corte", 1, "select * from retail.fn_balance_por_tienda(null)"],
].map((c) => (c[1] === "BALANCE" ? [c[0], "retail.fn_balance_por_tienda_de(date,retail.fila_estado_resultados[],date,date,uuid,retail.diario_armado)", ...c.slice(2)] : c));
const romper = (firma, de, a) => `do $romper$
declare v_def text := pg_get_functiondef('${firma}'::regprocedure);
begin
  if position($q$${de}$q$ in v_def) = 0 then
    raise exception 'El control no encuentra el texto que rompe en ${firma}: actualiza diario_del_mes_una_vez.mjs.';
  end if;
  insert into sanas (def) values (v_def);
  execute replace(v_def, $q$${de}$q$, $q$${a}$q$);
end $romper$;`;
// Vuelve la función al texto que tenía justo antes de romperla.
const ARREGLAR = "do $arreglar$ begin execute (select s.def from sanas s order by s.n desc limit 1); end $arreglar$;";
const LOS_CONTROLES = CONTROLES.map(([, firma, de, a, fase, consulta], i) => {
  const leer = (f) => `select pg_temp.diario_tomar('${f}', 'control ${i}', 'lider', false, $s$${consulta}$s$);`;
  return `select pg_temp.diario_fase(${FASES[fase][1]});\n${leer("sana")}\n${romper(firma, de, a)}\n${leer("rota")}\n${ARREGLAR}`;
}).join("\n");

// ---- La corrida -------------------------------------------------------------------------------------------------------------------------
const NUEVAS = ["fn_diario_armar", "fn_estado_resultados_de", "fn_balance_por_tienda_de"];
const HUELLA = `(select md5(string_agg(p.oid::regprocedure::text || md5(p.prosrc) || p.prosecdef, ',' order by p.oid::regprocedure::text)) from pg_proc p
  where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_aliada_ventas', 'fn_conteo_explicado', 'fn_asientos', 'fn_asientos_dinero_y_caja', 'fn_estado_resultados',
        'fn_estado_resultados_de', 'fn_balance_por_tienda', 'fn_balance_por_tienda_de', 'fn_resumen_finanzas_partes', 'fn_diario_armar', 'fn_cuadre_ventas_finanzas', 'fn_costo_estimado_resumen'))`;
const GUION = `
set statement_timeout = '${TOPE}s';
set lock_timeout = '10s';
set jit = off; -- compilar cada lectura tarda más que leerla, y no cambia ninguna cifra
begin;
set local search_path = retail, public, extensions;
select 'ESTRUCTURA|aplicada|' || (to_regtype('retail.diario_armado') is not null and to_regclass('retail.movimientos_de_conteo_idx') is not null
   and to_regclass('retail.movimientos_dinero_gasto_comision_idx') is not null);
select 'ESTRUCTURA|internas cerradas|' || (count(*) = ${NUEVAS.length} and not bool_or(has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')))
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in (${NUEVAS.map((n) => `'${n}'`).join(", ")});
select 'ESTRUCTURA|las de siempre|' || (count(*) = 3 and bool_and(p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')))
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in ('fn_estado_resultados', 'fn_balance_por_tienda', 'fn_resumen_finanzas_partes');
-- Cada palabra escrita en fn_perdida_razon, y las que ya hay en movimientos, con cada tipo y cada signo.
select 'ESTRUCTURA|los tres motivos|' || (count(*) filter (where retail.fn_perdida_razon(t, m, c) = 'conteo' and not (t = 'ajuste' and m in ('conteo', 'conteo_fisico', 'hallazgo_conteo'))) = 0
                                        and count(distinct m) filter (where retail.fn_perdida_razon(t, m, c) = 'conteo') = 3)
  from (select (regexp_matches(p.prosrc, '''([a-z_]+)''', 'g'))[1] from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'fn_perdida_razon'
        union select distinct motivo from retail.movimientos union select null) x(m)
  cross join (values ('ajuste'), ('salida'), ('entrada'), ('traslado'), ('apartado'), ('liberacion_apartado')) y(t) cross join (values (-2), (0), (1)) z(c);
create temp table huella_nueva as select ${HUELLA} as h;
create temp table sanas (n serial, def text);
${AYUDANTES}
${ESCENA}
\\set fase nueva
${CASOS}
${CONTAR("nueva")}
${LOS_CONTROLES}
select 'ESTRUCTURA|tras los controles|' || ((select h from huella_nueva) = ${HUELLA});
-- Que la escena ejercita cada pieza.
select pg_temp.diario_fase(${FASES[0][1]});
select 'ESCENA|aliada|' || (count(distinct x.origen) = 3 and count(*) > 60) from e, retail.fn_aliada_ventas(e.aliada, e.mes_foto, e.hoy, true, null) x;
select 'ESCENA|conteos|' || (count(*) filter (where x.explicacion = 'cruce') > 20 and count(*) filter (where x.explicacion = 'vendida') > 2) from retail.fn_conteo_explicado() x;
select 'ESCENA|comisiones|' || (count(distinct x.asiento) filter (where x.asiento like 'comision_est:%') > 20 and count(distinct x.asiento) filter (where x.asiento like 'comision_rev:%') > 20)
  from e, retail.fn_asientos_dinero_y_caja(e.mes_foto, e.hoy, true, null) x;
select 'ESCENA|fotos|' || (retail.fn_foto_diario_vale(e.mes_foto) and not retail.fn_foto_diario_vale(e.mes_ant)) from e;
select 'ESCENA|taller|' || (count(distinct d.cuenta) = 2 and count(distinct date_trunc('month', d.fecha)) = 3) from e, retail.fn_diario(e.mes_foto, e.hoy, null) d where d.cuenta in ('241', '231');
${DESHACER_DIARIO_UNA_VEZ}
select 'ESTRUCTURA|deshecha|' || (to_regtype('retail.diario_armado') is null);
\\set fase vieja
${CASOS}
${CONTAR("vieja")}
${REHACER_DIARIO_UNA_VEZ}
select 'ESTRUCTURA|rehecha|' || ((select h from huella_nueva) = ${HUELLA});
select 'CASO|' || n.caso || '|' || n.quien || '|' || (n.huella = v.huella) || '|' || n.filas || '|' || left(n.huella, 70) || '|' || left(v.huella, 70)
  from huellas n join huellas v on v.fase = 'vieja' and v.caso = n.caso and v.quien = n.quien where n.fase = 'nueva' order by n.caso, n.quien;
select 'CONTROL|' || r.caso || '|' || (r.huella <> s.huella) || '|' || r.filas || '|' || left(r.huella, 70)
  from huellas r join huellas s on s.fase = 'sana' and s.caso = r.caso where r.fase = 'rota';
rollback;
`;

let salida;
try {
  salida = psql(GUION);
} catch (err) {
  console.error(`✗ La corrida se cortó en «${BASE}»:\n${String(err.stderr ?? err.message).split("\n").filter((l) => !/NOTICE/.test(l)).join("\n").slice(0, 3000)}`);
  process.exit(1);
}
const lineas = salida.split("\n").filter((l) => /^(ESCENA|ESTRUCTURA|CASO|ARMADAS|CONTROL)\|/.test(l)).map((l) => l.split("|"));
const de = (tipo) => lineas.filter((l) => l[0] === tipo);
const dice = (tipo, clave) => de(tipo).find((l) => l[1] === clave)?.[2] === "true";

console.log(`El diario del mes, una vez (20261224171000) · base: ${BASE}\n`);
esperar("la migración está aplicada, con sus dos índices", dice("ESTRUCTURA", "aplicada"), "Aplícala antes: sin ella se compararía cada función consigo misma.");
esperar("las tres de uso interno están cerradas para la API", dice("ESTRUCTURA", "internas cerradas"));
esperar("las tres que llama la web siguen abiertas solo a quien tiene sesión", dice("ESTRUCTURA", "las de siempre"));
esperar("fn_perdida_razon dice «conteo» solo para los tres motivos que lleva escritos fn_conteo_explicado", dice("ESTRUCTURA", "los tres motivos"), "Suma el motivo nuevo a fn_conteo_explicado y al índice movimientos_de_conteo_idx.");
for (const [clave, nombre] of [
  ["modelos", "la escena tiene seis modelos con sus tallas y colores"],
  ["aliada", "ventas, anulaciones y devoluciones de la empresa aliada"],
  ["conteos", "conteos cruzados y prendas vendidas sin registrar"],
  ["comisiones", "comisiones estimadas y las que ya se reconocieron al abonar"],
  ["fotos", "un mes con la foto al día y otro vencida"],
  ["taller", "y tela y maquila del Taller en los tres meses"],
])
  esperar(nombre, dice("ESCENA", clave), JSON.stringify(de("ESCENA")));

const comparaciones = de("CASO").map(([, c, quien, igual, filas, nueva, vieja]) => ({ caso: c, quien, igual: igual === "true", filas: Number(filas), nueva, vieja }));
for (const [clave, nombre] of [
  ["ER ", "el estado de resultados"],
  ["BAL por tienda", "el Balance de cada sede"],
  ["BAL general", "el Balance general"],
  ["RES ", "el Resumen por partes"],
  ["PIEZA ", "el diario y las piezas que cambiaron"],
  ["DEL RESUMEN ", "el cuadre con Ventas, el costo estimado y el medidor de confianza"],
  ["OTRA ", "las demás lecturas que arman el diario"],
]) {
  const suyos = comparaciones.filter((c) => c.caso.includes(` · ${clave}`));
  const malos = suyos.filter((c) => !c.igual);
  const conFilas = suyos.filter((c) => c.filas > 0).length;
  esperar(
    `${nombre}: ${suyos.length} comparaciones, igual que antes (${conFilas} con filas, ${suyos.filter((c) => c.filas < 0).length} con el mismo error)`,
    conFilas > 0 && malos.length === 0,
    malos.slice(0, 8).map((c) => `${c.caso} [${c.quien}]: ${c.nueva} ≠ ${c.vieja}`).join("\n    "),
  );
}
esperar("ningún caso quedó sin su pareja", comparaciones.length === COMPARACIONES, `${comparaciones.length} de ${COMPARACIONES}`);
const interno = comparaciones.filter((c) => c.filas < 0 && !/^ERROR (42501|P0001)/.test(c.nueva));
esperar("los únicos errores son los de siempre: sin permiso o un rango al revés", interno.length === 0, interno.slice(0, 5).map((c) => `${c.caso} [${c.quien}]: ${c.nueva}`).join("\n    "));

const armadas = (version, n) => Number(de("ARMADAS").find((l) => l[1] === version && l[2] === n)?.[3]);
for (const n of ["Balance", "Resumen con balance"]) esperar(`${n}: el diario se arma una vez (antes, dos)`, armadas("nueva", n) === 1 && armadas("vieja", n) === 2, JSON.stringify(de("ARMADAS")));
esperar("el estado de resultados solo: una vez, como antes", armadas("nueva", "Estado de resultados") === 1 && armadas("vieja", "Estado de resultados") === 1, JSON.stringify(de("ARMADAS")));

const controles = new Map(de("CONTROL").map(([, c, distinta, filas, huella]) => [c, { distinta: distinta === "true", filas: Number(filas), huella }]));
CONTROLES.forEach(([nombre], i) => {
  const c = controles.get(`control ${i}`);
  esperar(`CONTROL · ${nombre}`, c?.distinta === true && c.filas > 0, JSON.stringify(c));
});
esperar("la versión de antes se pudo armar, y al rehacerla queda al byte como la dejó la migración", dice("ESTRUCTURA", "deshecha") && dice("ESTRUCTURA", "rehecha") && dice("ESTRUCTURA", "tras los controles"));
esperar("el candado de la migración cuida las diez funciones", Object.keys(md5DeAntes()).length === 10);

console.log(`\n${casos - fallas} de ${casos} · ${comparaciones.length} comparaciones · base: ${BASE}`);
process.exit(fallas ? 1 : 0);
