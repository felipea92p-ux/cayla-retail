/**
 * La escena de la comprobación del Balance (ADR-0777): un período de compras, recepciones, costos, traslados, conteos, ventas, cajas y bancos con
 * descuadres a propósito en cada cuenta que la comprobación mira. La usa `comprobacion_de_balance_a_tiempo.mjs`.
 *
 * Va aparte porque sirve a dos tamaños con el mismo texto: `CHICA` es la de la prueba (se arma dentro de la transacción y se deshace) y `COMO_PRODUCCION`
 * imita las cantidades de una base de tres tiendas y un taller con tres meses de uso, para medir tiempos en una base local propia.
 *
 * Todo lleva fechas relativas a hoy y una semilla fija. Se inserta sin disparadores ni llaves foráneas (`session_replication_role = replica`): se prueba
 * cómo se lee, no cómo se guarda. Las reglas de cada fila (los `check`) sí se cumplen.
 */

export const CHICA = {
  productos: 45, tallas: 4, cargas: 120, recepciones: 260, compras: 46, conteos: 220, otros: 200, internos: 60, traslados: 14, ventas: 240, cambios: 26,
  cajasPorSede: 7, movimientosDeCaja: 130, separaciones: 30, pedidosWeb: 24, movimientosDeDinero: 70, gastos: 60, activos: 16, stock: 0.3,
};

export const COMO_PRODUCCION = {
  productos: 950, tallas: 6, cargas: 2340, recepciones: 3560, compras: 84, conteos: 2050, otros: 90, internos: 9100, traslados: 6, ventas: 5660, cambios: 45,
  cajasPorSede: 70, movimientosDeCaja: 710, separaciones: 12, pedidosWeb: 6, movimientosDeDinero: 490, gastos: 700, activos: 25, stock: 0.45,
};

/** Las funciones de la escena y las de la prueba: viven en la sesión y se van con ella. */
export const ayudantes = ({ lider, integrante, terminal, nadie }) => `
create function pg_temp.bal_uno(p text[]) returns text language sql volatile as $f$ select p[1 + floor(random() * cardinality(p))::int] $f$;
create function pg_temp.bal_azar(p_de numeric, p_a numeric) returns numeric language sql volatile as $f$ select round((p_de + random()::numeric * (p_a - p_de)), 2) $f$;
create function pg_temp.bal_id(p text) returns uuid language sql immutable as $f$ select md5('prueba balance ' || p)::uuid $f$;
-- Una hora de ese día en Lima; una de cada diez, en el filo de la medianoche. Nunca después de ahora.
create function pg_temp.bal_hora(p_dia date) returns timestamptz language sql volatile as $f$
  select least((p_dia + case floor(random() * 20)::int when 0 then time '00:00' when 1 then time '23:59:59' else time '08:00' + random() * interval '14 hours' end)
                 at time zone 'America/Lima', now())
$f$;
create temp table huellas (fase text, caso text, quien text, huella text, filas bigint, ms numeric);
create function pg_temp.bal_soy(p_quien text) returns void language plpgsql as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', case p_quien
      when 'lider' then '${lider}' when 'integrante' then '${integrante}' when 'terminal' then '${terminal}' else '${nadie}' end,
    'role', 'authenticated')::text, true);
end $f$;
-- La huella de una lectura para una cuenta: md5 de sus filas, en el orden en que llegan o, si la función no promete uno, ordenadas. Un error (sin
-- permiso) también es una respuesta.
create function pg_temp.bal_tomar(p_fase text, p_caso text, p_quien text, p_en_orden boolean, p_sql text) returns void language plpgsql as $f$
declare v_h text; v_n bigint; v_desde timestamptz;
begin
  perform pg_temp.bal_soy(p_quien);
  v_desde := clock_timestamp();
  begin
    execute format('select md5(coalesce(string_agg(t.f, E''\\n'' order by %s), '''')), count(*) from (select row_number() over () as n, x::text as f from (%s) x) t',
                   case when p_en_orden then 't.n' else 't.f' end, p_sql) into v_h, v_n;
  exception when others then
    v_h := 'ERROR ' || sqlstate || ' ' || sqlerrm; v_n := -1;
  end;
  insert into huellas values (p_fase, p_caso, p_quien, v_h, v_n, extract(epoch from clock_timestamp() - v_desde) * 1000);
end $f$;
`;

const uno = (...xs) => `pg_temp.bal_uno(array[${xs.map((x) => `'${x}'`).join(", ")}])`;
const azar = (a, b) => `pg_temp.bal_azar(${a}, ${b})`;
const hora = (d) => `pg_temp.bal_hora(${d})`;
const id = (texto) => `pg_temp.bal_id(${texto})`;
const SIN_REGISTRAR = "22222222-2222-4222-8222-222222222222"; // la centinela de «Prenda sin registrar»

/**
 * `sedes`: { t1, t2, taller, aliada }, con t2 la tienda donde opera la aliada. `terminal`: la cuenta de una terminal de t2. `n`: el tamaño.
 * El punto de partida es el 1 del mes anterior. Para buscar lo que un solo día o una sola semilla no muestran: `dia` hace como si hoy fuera ese día del
 * mes (el punto de partida se corre) y `semilla` cambia el azar.
 */
export const escena = ({ t1, t2, taller, aliada }, terminal, n, { semilla = 0.777, dia = null } = {}) => `
create temp table e as
select h.hoy, h.mes, h.mes - 1 as fin_ant, (h.mes - interval '1 month')::date as arr, h.hoy - (h.mes - interval '1 month')::date as dias,
       '${t1}'::uuid as t1, '${t2}'::uuid as t2, '${taller}'::uuid as taller, '${aliada}'::uuid as aliada, retail.fn_empresa_casa_id() as casa
  from (select retail.fn_hoy_lima() as hoy, retail.fn_hoy_lima() - ${dia === null ? "(extract(day from retail.fn_hoy_lima())::int - 1)" : Number(dia) - 1} as mes) h;
insert into retail.rol_modulos (rol_id, modulo)
select r, 'reportes_financieros' from unnest(array[retail.fn_rol_por_clave('integrante'), retail.fn_rol_por_clave('terminal_administrativa')]) r on conflict do nothing;
insert into auth.users (id, aud, role, email) values ('${terminal}', 'authenticated', 'authenticated', 'terminal@prueba-comprobacion-balance.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id, activo)
select e.t2, 'Terminal (prueba balance)', retail.fn_rol_por_clave('terminal_administrativa'), '${terminal}', true from e;
insert into retail.empresa_sedes (empresa_id, ubicacion_id) select e.casa, u.id from e, retail.ubicaciones u on conflict do nothing;
insert into retail.empresa_sedes (empresa_id, ubicacion_id) select e.aliada, e.t2 from e on conflict do nothing;

select setseed(${Number(semilla)});
set local session_replication_role = replica;
-- Finanzas empieza un mes antes del punto de partida; los faltantes y los sobrantes se asientan desde unos días después de él (los de antes son una nota).
update retail.empresas set cuenta_corriente_desde = e.arr - 9 from e where id = e.aliada;
update retail.parametros_finanzas set inicio_finanzas = date_trunc('month', e.arr - interval '1 month')::date, mermas_asientan_desde = e.arr + 6, sobrantes_asientan_desde = e.arr + 9, usar_foto_diario = false from e where id;

-- ===== El catálogo: una de cada doce prendas es de la aliada; una de cada veinte no tiene costo.
create temp table tc as
select row_number() over (order by c.codigo, t.id) as k, t.id as talla_id, c.codigo as color
  from (select id from retail.tallas order by id limit ${n.tallas}) t cross join (select codigo from retail.colores order by codigo limit 1) c;
insert into retail.productos (id, categoria_id, referencia, codigo, empresa_id, estado, estado_alta)
select ${id("'producto ' || g")}, (select p.categoria_id from retail.productos p where p.categoria_id is not null order by p.id limit 1), 'Prueba balance ' || g, 'PBAL-' || g,
       case when g % 12 = 0 then e.aliada else e.casa end, 'activo', 'aprobado' from e, generate_series(1, ${n.productos}) g;
insert into retail.variantes (id, producto_id, codigo, precio, costo, talla_id, color_codigo)
select ${id("'variante ' || g || '-' || tc.k")}, ${id("'producto ' || g")}, 'PBAL-' || g || '-' || tc.k, ${azar(40, 260)}, case when random() < 0.05 then 0 else ${azar(8, 95)} end, tc.talla_id, tc.color
  from generate_series(1, ${n.productos}) g cross join tc;
create temp table prendas as
select v.id, v.producto_id, p.categoria_id, v.talla_id, v.color_codigo, p.empresa_id, v.costo, row_number() over (order by v.codigo, v.id) as n
  from retail.variantes v join retail.productos p on p.id = v.producto_id where v.codigo like 'PBAL-%';
create unique index on prendas (n);
create temp table cuantas as select count(*)::int as p from prendas;
insert into retail.stock (variante_id, ubicacion_id, sububicacion_id, cantidad)
select p.id, s.ubicacion_id, s.id, floor(random() * 9)::int from prendas p cross join retail.sububicaciones s where random() < ${n.stock} on conflict do nothing;
-- Lo que en la tienda de dos empresas es de la otra.
insert into retail.stock_dueno (variante_id, ubicacion_id, sububicacion_id, empresa_id, cantidad)
select s.variante_id, s.ubicacion_id, s.sububicacion_id, e.aliada, greatest(s.cantidad - floor(random() * 2)::int, 0)
  from e join retail.stock s on s.ubicacion_id = e.t2 join prendas p on p.id = s.variante_id where p.empresa_id = e.aliada or random() < 0.01;

-- ===== Las facturas de proveedor: de mercadería, de gasto y de activo; vigentes y anuladas; con su fecha contable aparte; de antes del punto de partida,
-- del período y con fecha que todavía no llega.
create temp table facturas as
select ${id("'factura ' || g")} as id, g as n, x.* from e, generate_series(1, ${n.compras}) g
 cross join lateral (select g as _g, ${uno("mercaderia", "mercaderia", "mercaderia", "mercaderia", "gasto", "activo")} as naturaleza, ${uno("factura", "factura", "factura", "boleta", "nota_venta")} as tipo,
                            e.arr - 20 + floor(random() * (e.dias + 28))::int as fecha, random() < 0.14 as anulada, random() < 0.2 as contable) x;
create temp table lineas as
select ${id("'linea ' || f.n || '-' || k")} as id, f.id as compra_id, f.n as fn, k, p.id as var, p.producto_id, 6 + floor(random() * 50)::int as cant, ${azar(9, 90)} as costo
  from (select f.*, g as k, 1 + floor(random() * (select p from cuantas))::int as pn from facturas f cross join lateral generate_series(1, 1 + f.n % 5) g where f.naturaleza = 'mercaderia' offset 0) f
  join prendas p on p.n = f.pn;
create unique index on lineas (id);
insert into retail.compras (id, proveedor_id, tipo, serie, numero, fecha_emision, fecha_contable, condicion, fecha_vencimiento, subtotal, igv, total, estado, motivo_anulacion, pagado,
                            facturado_cantidad, ubicacion_gestion_id, naturaleza)
select f.id, (select p.id from retail.proveedores p order by p.nombre limit 1), f.tipo, 'PBAL', f.n::text, f.fecha, case when f.contable then f.fecha + 9 end, 'credito', f.fecha + 45, m.st, m.ig, m.st + m.ig,
       case when f.anulada then 'anulada' else 'vigente' end, case when f.anulada then 'prueba' end, 0, coalesce(l.q, 0), case when f.n % 3 = 0 then e.t1 else e.t2 end, f.naturaleza
  from e cross join facturas f
  left join (select l.compra_id, sum(l.cant) as q, sum(l.cant * l.costo) as s from lineas l group by 1) l on l.compra_id = f.id
  -- Una de cada nueve de mercadería dice un subtotal que no es la suma de sus prendas.
  cross join lateral (select coalesce(l.s + case when f.n % 9 = 0 then 7.35 else 0 end, 180 + f.n * 3) as st) b
  cross join lateral (select b.st, case when f.tipo = 'factura' then round(b.st * 0.18, 2) else 0 end as ig) m;
insert into retail.compra_items (id, compra_id, producto_id, variante_id, cantidad, costo_unitario) select l.id, l.compra_id, l.producto_id, l.var, l.cant, l.costo from lineas l;
insert into retail.compra_item_cierres (compra_item_id, cantidad, motivo, ubicacion_id, created_at)
select l.id, 1 + floor(random() * 3)::int, 'no_llego', e.t1, ${hora("e.arr - 5 + floor(random() * (e.dias + 5))::int")} from e, lineas l where random() < 0.1;
insert into retail.compra_notas_credito (compra_id, serie_numero, fecha, subtotal, igv, monto, motivo, aplicado, interna)
select f.id, case when f.n % 2 = 0 then 'DI-' else 'NC-' end || f.n, least(f.fecha + 3, e.hoy), 40, 7.2, 47.2, 'descuento', case when f.n % 4 = 0 then 47.2 else 20 end, f.n % 2 = 0
  from e, facturas f where f.naturaleza = 'mercaderia' and random() < 0.22;

-- ===== Lo que entró: la carga inicial, y las recepciones con su papel por las dos vías (la línea en el movimiento; o el comprobante que llegó después).
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
select p.id, case when random() < 0.6 then e.t1 when random() < 0.85 then e.t2 else e.taller end, 'entrada', 1 + floor(random() * 6)::int, 'carga_inicial', ${hora("e.arr - 40 + x.dia")}
  from e, (select floor(random() * 46)::int as dia, 1 + floor(random() * (select p from cuantas))::int as pn from generate_series(1, ${n.cargas}) offset 0) x join prendas p on p.n = x.pn;
create temp table recep as
select x.n, ${id("'recepción ' || x.n")} as mov, ${id("'dañada ' || x.n")} as mov_danada, ${id("'recibido ' || x.n")} as recibido, p.id as var, p.categoria_id, x.ub, x.cant,
       case when x.r < 0.05 then x.cant when x.r < 0.12 then least(1, x.cant - 1) else 0 end as danadas, ${azar(9, 90)} as costo, x.cuando, x.papel, x.dueno
  from (select g as n, 1 + floor(random() * (select p from cuantas))::int as pn, case when random() < 0.42 then e.t1 when random() < 0.8 then e.t2 else e.taller end as ub, 1 + floor(random() * 8)::int as cant,
               random() as r, ${hora("e.arr - 12 + floor(random() * (e.dias + 13))::int")} as cuando, random() as papel, case when random() < 0.12 then e.aliada when random() < 0.3 then e.casa end as dueno
          from e, generate_series(1, ${n.recepciones}) g offset 0) x join prendas p on p.n = x.pn;
insert into retail.movimientos (id, variante_id, ubicacion_id, tipo, cantidad, motivo, created_at, empresa_id, compra_item_id)
select x.id, r.var, r.ub, 'entrada', x.q, 'recepcion', r.cuando, r.dueno, case when r.papel > 0.9 then l.id end
  from recep r cross join lateral (values (r.mov, r.cant - r.danadas), (r.mov_danada, r.danadas)) x(id, q)
  left join lateral (select l.id from lineas l order by md5(r.n || l.id::text) limit 1) l on r.papel > 0.9
 where x.q > 0;
insert into retail.despacho_recibidos (id, despacho_id, despacho_item_id, proveedor_id, categoria_id, variante_id, cantidad, danadas, danada_solucion, costo_unitario, movimiento_id, movimiento_danada_id, creado_por, creado_en)
select r.recibido, ${id("'despacho ' || (r.n / 20)")}, ${id("'línea de despacho ' || r.n")}, (select p.id from retail.proveedores p order by p.nombre limit 1), r.categoria_id, r.var, r.cant, r.danadas,
       case when r.danadas > 0 then 'pendiente' end, r.costo, case when r.cant > r.danadas then r.mov end, case when r.danadas > 0 then r.mov_danada end, ${id("'persona'")}, r.cuando
  from recep r where r.papel < 0.72 or r.papel > 0.97;
-- El comprobante que se completó después: una de cada seis recepciones. Las que cubren dos líneas son de la misma factura y, como en \`fn_bal_causas_mercaderia\` cuenta una
-- cualquiera, aquí las dos cuestan lo mismo (con costos distintos la respuesta de hoy depende del plan que elija Postgres).
insert into retail.compra_item_recibido_antes (compra_item_id, despacho_recibido_id, cantidad, creado_por, creado_en)
select l.id, r.recibido, r.cant, ${id("'persona'")}, r.cuando + interval '2 days'
  from (select r.*, 1 + floor(random() * (select count(*) from lineas))::int as ln from recep r where r.papel < 0.16 or r.papel > 0.97 offset 0) r
  join (select l.id, row_number() over (order by l.id) as ln from lineas l) l on l.ln = r.ln;
create temp table gemelas as
select a.despacho_recibido_id, a.cantidad, l.id, o.id as otra, l.costo from retail.compra_item_recibido_antes a join lineas l on l.id = a.compra_item_id join lineas o on o.compra_id = l.compra_id and o.id <> l.id where random() < 0.12;
delete from gemelas g using gemelas h where h.despacho_recibido_id = g.despacho_recibido_id and h.otra > g.otra;
update retail.compra_items ci set costo_unitario = g.costo from (select distinct on (g.otra) g.otra, g.costo from gemelas g order by g.otra, g.id) g where ci.id = g.otra;
insert into retail.compra_item_recibido_antes (compra_item_id, despacho_recibido_id, cantidad, creado_por, creado_en)
select g.otra, g.despacho_recibido_id, 1, ${id("'persona'")}, now() from gemelas g
 where (select ci.costo_unitario from retail.compra_items ci where ci.id = g.otra) = (select ci.costo_unitario from retail.compra_items ci where ci.id = g.id) on conflict do nothing;
-- A mano, lo que el azar podría no traer: en las dos líneas a las que más les falta llegar (a, b), una recepción por cada camino. El mismo movimiento anotado
-- como bueno y como dañado (la base lo permite: cuenta una vez); una que llegó toda dañada; una que ya dice su línea y se completó con otra; y dos que
-- llegaron después de mitad de mes.
create temp table faltan as
select x.id, x.var, x.lugar from (
  select l.id, l.var, row_number() over (order by l.cant - coalesce(m.q, 0) - coalesce(a.q, 0) desc, l.id) as lugar
    from e cross join lineas l join retail.compras c on c.id = l.compra_id
    left join (select m.compra_item_id, sum(m.cantidad) as q from retail.movimientos m group by 1) m on m.compra_item_id = l.id
    left join (select a.compra_item_id, sum(a.cantidad) as q from retail.compra_item_recibido_antes a group by 1) a on a.compra_item_id = l.id
   where c.estado = 'vigente' and coalesce(c.fecha_contable, c.fecha_emision) <= e.arr + 3) x where x.lugar <= 2;
create temp table a_mano as
select x.nombre, ${id("'a mano ' || x.nombre")} as mov, ${id("'recibido a mano ' || x.nombre")} as recibido, a.var, e.t1 as ub, ${hora("e.arr + x.dia")} as cuando, x.cant, x.danadas, x.buena, x.danada,
       case when x.con_linea then a.id end as linea, case x.completa when 'a' then a.id when 'b' then b.id end as completa
  from e join faltan a on a.lugar = 1 join faltan b on b.lugar = 2
 cross join (values ('doble', 3, 2, 1, true, true, false, 'a'), ('dañada', 3, 3, 3, false, true, false, 'a'), ('con su línea', 3, 2, 0, true, false, true, 'b'),
                    ('después', 20, 2, 0, true, false, true, null), ('después, completada', 20, 2, 0, true, false, false, 'a')) x(nombre, dia, cant, danadas, buena, danada, con_linea, completa);
insert into retail.movimientos (id, variante_id, ubicacion_id, tipo, cantidad, motivo, created_at, compra_item_id) select x.mov, x.var, x.ub, 'entrada', x.cant, 'recepcion', x.cuando, x.linea from a_mano x;
insert into retail.despacho_recibidos (id, despacho_id, despacho_item_id, proveedor_id, categoria_id, variante_id, cantidad, danadas, danada_solucion, costo_unitario, movimiento_id, movimiento_danada_id, creado_por, creado_en)
select x.recibido, ${id("'despacho a mano'")}, ${id("'línea de despacho a mano ' || x.nombre")}, (select p.id from retail.proveedores p order by p.nombre limit 1), p.categoria_id, x.var, x.cant, x.danadas,
       case when x.danadas > 0 then 'pendiente' end, 20, case when x.buena then x.mov end, case when x.danada then x.mov end, ${id("'persona'")}, x.cuando
  from a_mano x join prendas p on p.id = x.var where x.completa is not null;
insert into retail.compra_item_recibido_antes (compra_item_id, despacho_recibido_id, cantidad, creado_por, creado_en) select x.completa, x.recibido, x.cant, ${id("'persona'")}, x.cuando from a_mano x where x.completa is not null;

-- ===== El costo de cada prenda en el tiempo. Seis de cada diez recepciones lo mueven; en una prenda de cada cuatro el orden de su historia es el
-- contrario al de sus fechas, y a una de cada quince la deshizo una corrección. El Taller lleva el suyo, con su apertura.
create temp table costos as
select r.var, r.ub, coalesce(case when r.cant > r.danadas then r.mov end, r.mov_danada) as mov, r.cant, r.costo, r.cuando, floor(random() * 25)::int as previo, ${azar(9, 90)} as antes, r.n,
       (row_number() over (order by r.cuando, r.n) * case when p.n % 4 = 0 then -10 else 10 end)::bigint as orden, random() as r
  from recep r join prendas p on p.id = r.var where random() < 0.62;
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at, orden) overriding system value
select c.var, c.previo, c.antes, c.cant, c.costo, round((c.previo * c.antes + c.cant * c.costo) / (c.previo + c.cant), 2), case when c.r < 0.9 then 'compra' else 'produccion' end, c.mov, c.cuando, c.orden from costos c;
insert into retail.movimientos (id, variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
select ${id("'corrección ' || c.n")}, c.var, c.ub, 'salida', 1, 'correccion_recepcion', least(c.cuando + interval '30 hours', now()) from costos c where c.r < 0.07;
insert into retail.costo_historial (variante_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, revierte_movimiento_id, created_at, orden) overriding system value
select c.var, c.previo + c.cant, c.antes + 1, 1, c.costo, round(c.antes + 0.37, 2), 'reversion', ${id("'corrección ' || c.n")}, c.mov, least(c.cuando + interval '30 hours', now()), c.orden + 5 from costos c where c.r < 0.07;
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, created_at, orden) overriding system value
select c.var, e.taller, 3, c.antes, 0, c.antes, c.antes, 'apertura', ((e.arr + 4)::timestamp at time zone 'America/Lima'), min(c.orden) - 7
  from e join (select distinct on (c.var) c.* from costos c, e where c.ub = e.taller order by c.var, c.orden) c on c.n % 3 > 0 group by c.var, e.taller, c.antes, e.arr;
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, movimiento_id, created_at, orden) overriding system value
select c.var, e.taller, c.previo, c.antes, c.cant, c.costo, round((c.previo * c.antes + c.cant * c.costo) / (c.previo + c.cant), 2) + 0.11, 'compra', c.mov, c.cuando, c.orden + 1 from e join costos c on c.ub = e.taller where c.n % 3 > 0;

-- A mano: una prenda que en el Taller cuesta otra cosa y que de ahí salió por una corrección.
insert into retail.costo_taller_historial (variante_id, ubicacion_id, stock_previo, costo_anterior, cantidad_nueva, costo_unitario_nuevo, costo_resultante, origen, created_at, orden) overriding system value
select p.id, e.taller, 3, 123.45, 0, 123.45, 123.45, 'apertura', ((e.arr + 4)::timestamp at time zone 'America/Lima'), 1000000 from e join prendas p on p.n = 1;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at, empresa_id) select p.id, e.taller, 'salida', 2, 'correccion_recepcion', ${hora("e.arr + 6")}, e.casa from e join prendas p on p.n = 1;

-- ===== Lo que se mueve sin comprarse ni venderse: conteos y ajustes de cada motivo, salidas y entradas de cada motivo (también sin motivo), y lo interno.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at, empresa_id)
select p.id, case when random() < 0.45 then e.t1 when random() < 0.8 then e.t2 else e.taller end, 'ajuste', case when random() < 0.5 then -1 else 1 end * (1 + floor(random() * 3)::int),
       ${uno("conteo", "conteo_fisico", "conteo_fisico", "conteo_fisico", "hallazgo_conteo", "reposicion", "reposicion", "reposicion", "conteo_arranque", "carga_inicial", "merma", "robo", "otro")}, ${hora("e.arr - 30 + x.dia")},
       case when random() < 0.12 then e.aliada when random() < 0.2 then e.casa end
  from e, (select floor(random() * (e.dias + 31))::int as dia, 1 + floor(random() * (select p from cuantas))::int as pn from e, generate_series(1, ${n.conteos}) offset 0) x join prendas p on p.n = x.pn;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at, empresa_id)
select p.id, case when random() < 0.4 then e.t1 when random() < 0.75 then e.t2 else e.taller end, m.t, 1 + floor(random() * 3)::int, nullif(m.m, '-'), ${hora("e.arr - 15 + x.dia")},
       case when random() < 0.15 then e.aliada when random() < 0.2 then e.casa end
  from e, (select floor(random() * (e.dias + 16))::int as dia, 1 + floor(random() * (select p from cuantas))::int as pn, floor(random() * 20)::int as k from e, generate_series(1, ${n.otros}) offset 0) x join prendas p on p.n = x.pn
  join lateral (values (0, 'salida', 'cuarentena_se_boto'), (1, 'salida', 'cuarentena_donada'), (2, 'salida', 'cuarentena_liquidada'), (3, 'salida', 'cuarentena_devuelta_proveedor'), (4, 'salida', 'correccion_recepcion'),
                       (5, 'salida', 'fusion_producto'), (6, 'salida', 'transferencia'), (7, 'salida', '-'), (8, 'salida', 'otro'), (9, 'salida', 'reversion_produccion'), (10, 'entrada', 'produccion'),
                       (11, 'entrada', 'fusion_producto'), (12, 'entrada', '-'), (13, 'entrada', 'ajuste_a_mano'), (14, 'entrada', 'traslado_anulado'), (15, 'entrada', 'recepcion'), (16, 'entrada', 'carga_inicial'),
                       (17, 'apartado', 'apartado'), (18, 'liberacion_apartado', 'liberacion_apartado'), (19, 'salida', 'venta')) m(k, t, m) on m.k = x.k;
insert into retail.movimientos (variante_id, ubicacion_id, ubicacion_destino_id, sububicacion_id, sububicacion_destino_id, tipo, cantidad, motivo, created_at)
select p.id, s.ubicacion_id, case when random() < 0.05 then e.taller else s.ubicacion_id end, s.a, s.b, 'traslado', 1 + floor(random() * 3)::int, 'movimiento_interno', ${hora("e.arr - 15 + x.dia")}
  from e, (select floor(random() * (e.dias + 16))::int as dia, 1 + floor(random() * (select p from cuantas))::int as pn, random() < 0.6 as uno from e, generate_series(1, ${n.internos}) offset 0) x join prendas p on p.n = x.pn
  join lateral (select s.ubicacion_id, min(s.id::text)::uuid as a, max(s.id::text)::uuid as b from retail.sububicaciones s where s.ubicacion_id = case when x.uno then e.t1 else e.t2 end group by 1) s on true;
-- La centinela no cuenta como mercadería aunque alguien le anote un movimiento.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at) select '${SIN_REGISTRAR}', e.t1, 'ajuste', 4, 'reposicion', ${hora("e.arr + 12")} from e;

-- ===== Los traslados entre sedes: en camino, recibidos, recibidos con diferencia, cerrados y anulados.
create temp table viajes as
select ${id("'viaje ' || g")} as id, g as n, case g % 3 when 0 then e.t1 when 1 then e.t2 else e.taller end as de, case g % 3 when 0 then e.t2 when 1 then e.t1 else e.t1 end as a,
       ${hora("e.arr - 4 + floor(random() * (e.dias + 5))::int")} as salio, (array['completada', 'en_transito', 'recibido_con_diferencia', 'cerrada', 'anulada', 'en_transito'])[1 + g % 6] as estado from e, generate_series(1, ${n.traslados}) g;
insert into retail.transferencias (id, ubicacion_origen_id, ubicacion_destino_id, estado, created_at, cerrado_en, anulado_en, motivo_anulacion)
select v.id, v.de, v.a, v.estado, v.salio, case when v.estado = 'cerrada' then least(v.salio + interval '6 days', now()) end, case when v.estado = 'anulada' then least(v.salio + interval '3 days', now()) end,
       case when v.estado = 'anulada' then 'prueba' end from viajes v;
create temp table bultos as
select distinct on (v.id, p.id) v.id as viaje, v.n, p.id as var, v.de, v.a, v.salio, v.estado, 1 + floor(random() * 5)::int as q, random() as r
  from (select v.*, 1 + floor(random() * (select p from cuantas))::int as pn from viajes v, generate_series(1, 7) offset 0) v join prendas p on p.n = v.pn;
insert into retail.transferencia_items (id, transferencia_id, variante_id, cantidad) select ${id("'bulto ' || b.n || b.var")}, b.viaje, b.var, b.q from bultos b;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, transferencia_item_id, created_at) select b.var, b.de, 'salida', b.q, 'traslado_salida', ${id("'bulto ' || b.n || b.var")}, b.salio from bultos b;
insert into retail.transferencia_recepciones (id, transferencia_id, variante_id, cantidad_recibida, created_at)
select ${id("'llegada ' || b.n || b.var")}, b.viaje, b.var, case when b.r < 0.3 then b.q - 1 else b.q end, least(b.salio + interval '2 days', now()) from bultos b where b.estado in ('completada', 'recibido_con_diferencia', 'cerrada');
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, transferencia_recepcion_id, created_at)
select b.var, b.a, 'entrada', r.cantidad_recibida, 'traslado_entrada', r.id, r.created_at from bultos b join retail.transferencia_recepciones r on r.transferencia_id = b.viaje and r.variante_id = b.var where r.cantidad_recibida > 0;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at) select b.var, b.de, 'entrada', b.q, 'traslado_anulado', least(b.salio + interval '3 days', now()) from bultos b where b.estado = 'anulada';

-- ===== Las ventas: con anuladas (cada condición), de prueba, sin prenda, devoluciones y cambios, y su salida con el dueño sellado o no.
create temp table vtas as
select ${id("'venta ' || g")} as id, g as n, x.u, x.cuando, x.anulada, x.prueba, x.suelta, case when x.anulada then least(x.cuando + random() * interval '20 days', now()) end as anulada_en
  from (select g, case when random() < 0.45 then e.t1 else e.t2 end as u, ${hora("e.arr - 20 + floor(random() * (e.dias + 21))::int")} as cuando, random() < 0.08 as anulada, random() < 0.02 as prueba, random() < 0.06 as suelta
          from e, generate_series(1, ${n.ventas}) g offset 0) x;
insert into retail.ventas (id, ubicacion_id, estado, created_at, anulado_en, motivo_anulacion, es_prueba)
select v.id, v.u, case when v.anulada then 'anulada' else 'completada' end, v.cuando, v.anulada_en, case when v.anulada then 'prueba' end, v.prueba from vtas v;
create temp table vlineas as
select ${id("'línea de venta ' || x.n || '-' || x.i")} as id, x.venta_id, x.n, x.u, x.cuando, x.anulada, x.anulada_en, case when x.suelta and x.i = 1 then '${SIN_REGISTRAR}'::uuid else p.id end as var, x.suelta and x.i = 1 as suelta, p.empresa_id,
       p.categoria_id, p.talla_id, p.color_codigo, 1 + (random() < 0.15)::int as cant, ${azar(30, 240)} as precio, case when random() < 0.05 then 0 else ${azar(8, 90)} end as costo, random() as r
  from (select v.id as venta_id, v.n, v.u, v.cuando, v.anulada, v.anulada_en, v.suelta, i, 1 + floor(random() * (select p from cuantas))::int as pn from vtas v, generate_series(1, 2) i where i = 1 or random() < 0.58 offset 0) x
  join prendas p on p.n = x.pn;
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, costo_unitario) select l.id, l.venta_id, l.var, l.cant, l.precio, l.costo from vlineas l;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, venta_item_id, created_at, empresa_id)
select l.var, l.u, 'salida', l.cant, 'venta', l.id, l.cuando, case when random() < 0.1 then case when random() < 0.1 then e.aliada else l.empresa_id end end from e, vlineas l where not l.suelta;
create temp table vuelven as select l.*, ${uno("vendible", "vendible", "danada_reparacion", "danada_donar")} as condicion from vlineas l where l.anulada and l.r < 0.8;
insert into retail.venta_anulacion_items (venta_id, venta_item_id, condicion, movimiento_id)
select v.venta_id, v.id, v.condicion, case when v.condicion = 'vendible' and not v.suelta then ${id("'anulada ' || v.id")} when v.r < 0.3 and not v.suelta then ${id("'anulada ' || v.id")} end from vuelven v;
insert into retail.movimientos (id, variante_id, ubicacion_id, tipo, cantidad, motivo, venta_item_id, created_at)
select a.movimiento_id, v.var, v.u, 'entrada', v.cant, 'anulacion_venta', v.id, v.anulada_en from vuelven v join retail.venta_anulacion_items a on a.venta_item_id = v.id where a.movimiento_id is not null;
create temp table devueltas as
select ${id("'devolución ' || l.id")} as id, l.id as linea, l.venta_id, l.u, l.var, l.suelta, l.precio, l.cuando, l.r, least(l.cuando + l.r * interval '200 days', now()) as cuando_vuelve from vlineas l where not l.anulada and l.r < 0.04;
insert into retail.devoluciones (id, venta_id, ubicacion_id, estado, motivo, reembolso_monto, reembolso_metodo, aprobado_en, created_at)
select d.id, d.venta_id, d.u, case when d.r < 0.004 then 'rechazada' else 'aprobada' end, 'prueba', case when d.r < 0.012 then d.precio - 5 else d.precio end, ${uno("efectivo", "yape", "tarjeta")}, d.cuando_vuelve, d.cuando from devueltas d;
insert into retail.devolucion_items (id, devolucion_id, venta_item_id, cantidad, condicion) select ${id("'línea devuelta ' || d.id")}, d.id, d.linea, 1, 'vendible' from devueltas d;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, devolucion_item_id, created_at)
select d.var, d.u, 'entrada', 1, 'devolucion', ${id("'línea devuelta ' || d.id")}, d.cuando_vuelve from devueltas d where not d.suelta and d.r >= 0.004;
create temp table trueques as
select ${id("'cambio ' || g")} as id, g as n, l.id as linea, l.u, l.var, l.suelta, l.cuando, p.id as nueva, least(l.cuando + interval '2 days' * random(), now()) as cuando_cambia, ${azar(-30, 60)} as dif
  from (select g, 1 + floor(random() * (select count(*) from vlineas where not anulada))::int as ln, 1 + floor(random() * (select p from cuantas))::int as pn from generate_series(1, ${n.cambios}) g offset 0) x
  join (select l.*, row_number() over (order by l.suelta desc, l.id) as ln from vlineas l where not l.anulada) l on l.ln = case when x.g % 6 = 0 then 1 + x.g / 6 else x.ln end join prendas p on p.n = x.pn;
insert into retail.cambios (id, venta_item_id, ubicacion_id, variante_nueva_id, cantidad, diferencia, metodo_pago_diferencia, created_at, condicion)
select t.id, t.linea, t.u, t.nueva, 1, t.dif, ${uno("efectivo", "yape", "tarjeta")}, t.cuando_cambia, 'vendible' from trueques t;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, cambio_id, created_at)
select x.var, t.u, x.tipo, 1, 'cambio', t.id, t.cuando_cambia from trueques t cross join lateral (values ('entrada', t.var), ('salida', t.nueva)) x(tipo, var) where not (x.tipo = 'entrada' and t.suelta);
-- Lo vendido sin su prenda queda por regularizar; un conteo de después lo explica.
insert into retail.prendas_por_regularizar (venta_item_id, ubicacion_id, descripcion, categoria_id, talla_id, color_codigo, precio_cobrado, vendido_en, estado, cierre_id)
select l.id, l.u, 'prueba balance', l.categoria_id, l.talla_id, l.color_codigo, l.precio, l.cuando, 'cerrada_sin_prenda', ${id("'cierre ' || l.id")} from vlineas l where l.suelta and not l.anulada;
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, created_at)
select p.id, l.u, 'ajuste', -1, 'conteo_fisico', least(greatest(l.cuando, ((e.arr + 6)::timestamp at time zone 'America/Lima')) + interval '1 day', now())
  from e, vlineas l join lateral (select p.id from prendas p where p.categoria_id = l.categoria_id and p.talla_id = l.talla_id and p.color_codigo = l.color_codigo order by md5(l.id::text || p.id) limit 1) p on true where l.suelta and not l.anulada and l.r < 0.7;

-- ===== El dinero: una tarjeta de crédito, un fondo por rendir, un banco con saldo de antes, uno que empieza después del punto de partida.
insert into retail.cuentas_dinero (id, nombre, tipo, cuenta_contable, saldo_inicial, saldo_desde, orden, persona_id)
select ${id("x.n")}, x.n || ' (prueba balance)', x.t, x.c, x.s, x.d, x.o, x.p from e cross join lateral (values
  ('Tarjeta', 'tarjeta_credito', '451', -350.00, e.arr - 10, 900, null::uuid), ('Banco viejo', 'banco', '104', 3000.00, e.arr - 12, 901, null), ('Banco nuevo', 'banco', '104', 1250.00, e.arr + 11, 902, null),
  ('Fondo', 'fondo', '1413', 0.00, null, 903, (select c.persona_id from retail.colaboradores c where c.ubicacion_asignada_id is not null order by c.persona_id limit 1))) x(n, t, c, s, d, o, p);
insert into retail.medios_de_cobro (ubicacion_id, medio, cuenta_id, vigente_desde)
select u, m, case when m = 'tarjeta' then (select c.id from retail.cuentas_dinero c where c.tipo = 'por_abonar' order by c.orden limit 1) when m = 'plin' then ${id("'Banco nuevo'")} else ${id("'Banco viejo'")} end, e.arr - 60
  from e, unnest(array[e.t1, e.t2]) u, unnest(array['yape', 'plin', 'transferencia', 'tarjeta']) m where not (u = e.t2 and m = 'transferencia') on conflict do nothing;
-- En una tienda, la tarjeta no dijo a qué máquina iba hasta la mitad del período: lo de antes queda «sin cuenta».
delete from retail.medios_de_cobro m using e where m.ubicacion_id = e.t2 and m.medio = 'tarjeta';
insert into retail.medios_de_cobro (ubicacion_id, medio, cuenta_id, vigente_desde) select e.t2, 'tarjeta', (select c.id from retail.cuentas_dinero c where c.tipo = 'por_abonar' order by c.orden limit 1), e.arr + 15 from e;
insert into retail.venta_pagos (venta_id, metodo, monto)
select v.id, ${uno("efectivo", "efectivo", "yape", "yape", "plin", "tarjeta", "transferencia", "qr")}, (select sum(l.precio * l.cant) from vlineas l where l.venta_id = v.id) + case when v.n % 97 = 0 then 3.4 else 0 end from vtas v;

-- Las cajas: cada tienda y el Taller, día por medio; la primera del período no dice cuánto se esperaba (menos en una tienda); una de prueba, y una que sigue abierta.
create temp table turnos as
select ${id("'caja ' || s.u || g")} as id, s.u, g as n, ${hora("e.arr - 6 + (g * (e.dias + 5) / " + n.cajasPorSede + ")")} as abre, ${azar(100, 400)} as fondo, ${azar(100, 900)} as real
  from e, unnest(array[e.t1, e.t2, e.taller]) s(u), generate_series(1, ${n.cajasPorSede}) g;
insert into retail.cajas (id, ubicacion_id, estado, monto_apertura, monto_apertura_esperado, motivo_diferencia_apertura, abierta_en, cerrada_en, monto_cierre_sistema, monto_cierre_real, diferencia, monto_fondo, es_prueba)
select t.id, t.u, 'cerrada', t.fondo, case when t.id in (select distinct on (x.u) x.id from turnos x, e where x.u <> e.t2 and x.n <> 5 and x.abre >= ((e.arr + 1)::timestamp at time zone 'America/Lima') order by x.u, x.n) then null else t.fondo end, 'prueba', t.abre, least(t.abre + interval '11 hours', now()), t.real, t.real, 0, case when t.n % 4 = 0 then null else t.fondo end, t.n = 5 from turnos t;
insert into retail.cajas (id, ubicacion_id, estado, monto_apertura, monto_apertura_esperado, abierta_en)
select ${id("'caja abierta'")}, e.t1, 'abierta', 222, 222, now() from e where not exists (select 1 from retail.cajas c where c.ubicacion_id = e.t1 and c.estado = 'abierta');
insert into retail.caja_traslados (caja_id, destino, monto, referencia, creado_en)
select t.id, d.d, 30 + t.n, 'prueba', least(t.abre + interval '11 hours', now()) from turnos t cross join lateral (select (array['caja_fuerte', 'banco', 'lider'])[1 + t.n % 3] as d) d;
-- Lo que entra y sale de un cajón: con cada uso que el diario conoce, y sin ninguno.
create temp table cajon as
select ${id("'cajón ' || x.g")} as id, x.g as n, t.id as caja, t.u, least(t.abre + random() * interval '9 hours', now()) as cuando, ${azar(8, 160)} as monto, case when x.g % 2 = 0 then 'egreso' else 'ingreso' end as tipo, (x.g / 2) % 9 as uso
  from (select g, 1 + floor(random() * (select count(*) from turnos))::int as tn from generate_series(1, ${n.movimientosDeCaja}) g offset 0) x join (select t.*, row_number() over (order by t.id) as tn from turnos t) t on t.tn = x.tn;
insert into retail.caja_movimientos (id, caja_id, tipo, monto, motivo, created_at, separacion_id)
select c.id, c.caja, c.tipo, c.monto, 'prueba balance', c.cuando, case when c.tipo = 'ingreso' and c.uso = 1 then ${id("'separación 1'")} end from cajon c;
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, medio_pago, caja_movimiento_id)
select c.u, 'suministros', 'prueba balance', (c.cuando at time zone 'America/Lima')::date, c.monto, 'efectivo', c.id from cajon c where c.tipo = 'egreso' and c.uso = 1;
insert into retail.activos_fijos (ubicacion_id, nombre, costo, vida_util_meses, tasa_anual, fecha_adquisicion, tipo, medio_pago, caja_movimiento_id)
select c.u, 'Prueba balance', c.monto, 24, 0.5, (c.cuando at time zone 'America/Lima')::date, 'muebles', 'efectivo', c.id from cajon c where c.tipo = 'egreso' and c.uso = 2;
insert into retail.egresos_no_gasto (caja_movimiento_id, tipo, motivo, revisado_en, revertido_en)
select c.id, 'otro', 'prueba', c.cuando, case when c.uso = 4 then now() + interval '1 second' end from cajon c where c.tipo = 'egreso' and c.uso in (3, 4);
insert into retail.compra_pagos (compra_id, fecha, monto, metodo, ubicacion_id, caja_movimiento_id, cuenta_dinero_id)
select f.id, (c.cuando at time zone 'America/Lima')::date, c.monto, 'efectivo', c.u, c.id, (select d.id from retail.cuentas_dinero d where d.tipo = 'cajon' and d.ubicacion_id = c.u)
  from cajon c join lateral (select f.id from facturas f where not f.anulada order by md5(c.id::text || f.id) limit 1) f on true where c.tipo = 'egreso' and c.uso = 6;

-- Los apartados con adelanto (el diario todavía no los tiene), las separaciones y los pedidos de la web.
insert into retail.apartados (variante_id, ubicacion_id, cantidad, clienta_nombre, clienta_contacto, movimiento_id, adelanto_monto, adelanto_medio, adelanto_caja_movimiento_id, created_at)
select p.id, c.u, 1, 'Prueba', '900000000', ${id("'apartado ' || c.n")}, c.monto, 'efectivo', c.id, c.cuando from cajon c join prendas p on p.n = 1 + c.n % (select p from cuantas) where c.tipo = 'ingreso' and c.uso = 3;
create temp table separadas as
select ${id("'separación ' || g")} as id, g as n, case when g % 3 = 0 then e.t2 else e.t1 end as u, ${hora("e.arr - 5 + floor(random() * (e.dias + 6))::int")} as cuando, ${azar(20, 90)} as adelanto, (array['abierta', 'entregada', 'liberada', 'devuelta', 'devuelta'])[1 + g % 5] as estado
  from e, generate_series(1, ${n.separaciones}) g;
create temp table salidas_de_caja as select c.id, c.cuando, row_number() over (order by c.n) as k from cajon c where c.tipo = 'egreso' and c.uso = 7;
insert into retail.separaciones (id, codigo, ubicacion_id, caja_id, clienta_nombres, clienta_apellidos, clienta_celular, comprobante_tipo, creado_por, total, adelanto, vence_el, devolucion_medio, devolucion_numero, estado,
                                 venta_id, entregada_en, liberada_en, liberada_motivo, devuelta_en, devolucion_medio_real, devolucion_caja_movimiento_id, created_at)
select s.id, 'PBAL-' || s.n, s.u, (select t.id from turnos t where t.u = s.u order by t.n limit 1), 'Prueba', 'Balance', '900000000', 'boleta', ${id("'persona'")}, s.adelanto * 3, s.adelanto, (s.cuando::date + 15), 'yape', '900000000', s.estado,
       case when s.estado = 'entregada' then (select v.id from vtas v where not v.anulada order by v.cuando < s.cuando, abs(extract(epoch from v.cuando - s.cuando)), v.n limit 1) end, case when s.estado = 'entregada' then now() end,
       case when s.estado in ('liberada', 'devuelta') then least(s.cuando + interval '4 days', now()) end, case when s.estado in ('liberada', 'devuelta') then 'vencio' end,
       case when s.estado = 'devuelta' then coalesce(k.cuando, least(s.cuando + interval '5 days', now())) end, case when s.estado = 'devuelta' then case when k.id is null then 'yape' else 'efectivo' end end, k.id, s.cuando
  from separadas s left join salidas_de_caja k on s.estado = 'devuelta' and k.k = s.n / 5 + 1 and s.n % 5 = 3;
insert into retail.separacion_pagos (separacion_id, metodo, monto, created_at)
select s.id, ${uno("yape", "plin", "tarjeta", "transferencia")}, round(s.adelanto * x.p, 2), least(s.cuando + x.d, now()) from separadas s cross join (values (0.6, interval '0'), (0.4, interval '50 hours')) x(p, d);
insert into retail.separacion_pagos (separacion_id, metodo, monto, caja_movimiento_id, created_at)
select ${id("'separación ' || (1 + c.n % " + n.separaciones + ")")}, 'efectivo', c.monto, c.id, c.cuando from cajon c where c.tipo = 'ingreso' and c.uso in (1, 2);

create temp table webs as
select ${id("'pedido ' || g")} as id, g as n, case when g % 2 = 0 then e.t2 else e.t1 end as u, ${hora("e.arr - 3 + floor(random() * (e.dias + 2))::int")} as cuando, ${azar(60, 200)} as total,
       (array['pagado', 'pagado', 'entregado', 'anulado', 'confirmado', 'pagado'])[1 + g % 6] as estado, g % 12 = 3 as antes from e, generate_series(1, ${n.pedidosWeb}) g;
insert into retail.ventas (id, ubicacion_id, estado, created_at, anulado_en, motivo_anulacion, canal)
select ${id("'venta web ' || w.n")}, w.u, case when w.estado = 'anulado' then 'anulada' else 'completada' end, w.cuando + interval '1 hour', case when w.estado = 'anulado' then least(w.cuando + interval '9 days', now()) end,
       case when w.estado = 'anulado' then 'prueba' end, 'web' from webs w where w.estado <> 'confirmado' and w.cuando + interval '1 hour' < now();
insert into retail.venta_items (id, venta_id, variante_id, cantidad, precio_unitario, costo_unitario)
select ${id("'línea web ' || w.n || '-' || k")}, ${id("'venta web ' || w.n")}, p.id, 1, w.total / 2, 25 + k from webs w cross join generate_series(1, 2) k join prendas p on p.n = 1 + (w.n * 37 + k * 11) % (select p from cuantas)
 where exists (select 1 from retail.ventas v where v.id = ${id("'venta web ' || w.n")});
insert into retail.venta_pagos (venta_id, metodo, monto) select ${id("'venta web ' || w.n")}, 'anticipo', w.total from webs w where exists (select 1 from retail.ventas v where v.id = ${id("'venta web ' || w.n")});
insert into retail.pedidos_web (id, clienta_id, ubicacion_id, estado, total, pagado, codigo_recojo, creado_en, confirmado_en, confirmado_por, pagado_en, entregado_en, entregado_por, cerrado_en, cerrado_por, cierre_motivo, venta_id)
select w.id, (select c.id from retail.clientas c order by c.id limit 1), w.u, x.estado, w.total, case when x.estado in ('pagado', 'entregado') then w.total else round(w.total / 3, 2) end, '1234', w.cuando - interval '2 days', w.cuando - interval '1 day', ${id("'persona'")},
       case when x.estado <> 'confirmado' then w.cuando end, case when x.estado = 'entregado' then least(w.cuando + interval '4 days', now()) end, case when x.estado = 'entregado' then ${id("'persona'")} end,
       case when x.estado = 'anulado' then least(w.cuando + interval '9 days', now()) end, case when x.estado = 'anulado' then ${id("'persona'")} end, case when x.estado = 'anulado' then 'cliente_desistio' end, v.id
  from webs w left join retail.ventas v on v.id = ${id("'venta web ' || w.n")} cross join lateral (select case when v.id is null then 'confirmado' else w.estado end as estado) x;
insert into retail.pedido_web_lineas (pedido_id, posicion, variante_id, precio_lista, estado, ubicacion_id, apartado_id, reservada_en, resuelta_en, resuelta_por, venta_item_id)
select w.id, k, vi.variante_id, vi.precio_unitario, 'entregada', w.u, ${id("'apartado web ' || w.n || '-' || k")}, w.cuando, w.cuando, ${id("'persona'")}, vi.id
  from webs w cross join generate_series(1, 2) k join retail.venta_items vi on vi.id = ${id("'línea web ' || w.n || '-' || k")};
-- Lo entregado sale del estante ese día; lo de la aliada, con su dueño sellado o por su modelo.
insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo, venta_item_id, created_at, empresa_id)
select vi.variante_id, w.u, 'salida', 1, 'venta', vi.id, least(w.cuando + interval '4 days', now()), case when w.n % 4 = 0 then e.aliada end from e, webs w join retail.venta_items vi on vi.venta_id = ${id("'venta web ' || w.n")} where w.estado = 'entregado';
insert into retail.pedido_web_pagos (pedido_id, origen, medio, monto, estado, numero_operacion, registrado_por, registrado_en, anulado_en, anulado_por, anulado_motivo)
select w.id, 'tienda', 'yape', round(w.total / 3, 2), case when a.a then 'anulado' else 'aprobado' end, lpad((700000 + w.n)::text, 8, '0'), ${id("'persona'")}, w.cuando - interval '6 hours', case when a.a then least(w.cuando + interval '5 days', now()) end,
       case when a.a then ${id("'persona'")} end, case when a.a then case when w.n % 2 = 0 then 'devuelto_al_cliente' else 'error_al_anotar' end end from webs w cross join lateral (select w.n % 5 = 1 as a) a;
create temp table salidas_web as select c.id, c.cuando, row_number() over (order by c.n) as k from cajon c where c.tipo = 'egreso' and c.uso = 8;
insert into retail.pedido_web_pagos (pedido_id, origen, medio, monto, estado, caja_movimiento_id, registrado_por, registrado_en, anulado_en, anulado_por, anulado_motivo, anulado_caja_movimiento_id)
select ${id("'pedido ' || (1 + c.k % " + n.pedidosWeb + ")")}, 'tienda', 'efectivo', c.monto, case when s.id is null then 'aprobado' else 'anulado' end, c.id, ${id("'persona'")}, c.cuando, greatest(s.cuando, c.cuando), case when s.id is not null then ${id("'persona'")} end,
       case when s.id is not null then 'devuelto_al_cliente' end, s.id from (select c.*, row_number() over (order by c.n) as k from cajon c where c.tipo = 'ingreso' and c.uso = 4) c left join salidas_web s on s.k = c.k;

-- Lo que se movió entre cuentas: con el cajón de por medio o no; anulados; las diferencias por explicar; el fondo por rendir y su deuda; SUNAT.
insert into retail.proveedor_creditos (proveedor_id, tipo, monto, fecha, metodo, caja_movimiento_id)
select (select p.id from retail.proveedores p order by p.nombre limit 1), 'reembolso', c.monto, (c.cuando at time zone 'America/Lima')::date, 'efectivo', c.id from cajon c where c.tipo = 'ingreso' and c.uso = 5;
insert into retail.proveedor_creditos (proveedor_id, tipo, monto, fecha, metodo, cuenta_dinero_id)
select (select p.id from retail.proveedores p order by p.nombre limit 1), 'reembolso', 33.3 * k, e.arr - 4 + k * 5, 'transferencia', case when k % 2 = 0 then ${id("'Banco viejo'")} end from e, generate_series(1, 4) k;
insert into retail.movimientos_dinero (tipo, fecha, cuenta_origen_id, cuenta_destino_id, monto, caja_movimiento_id, caja_ingreso_id, referencia, estado, motivo_anulacion, anulado_en)
select case when c.tipo = 'egreso' then 'deposito' else 'entre_cuentas' end, (c.cuando at time zone 'America/Lima')::date, case when c.tipo = 'egreso' then d.id else ${id("'Banco viejo'")} end, case when c.tipo = 'egreso' then ${id("'Banco viejo'")} else d.id end,
       c.monto, case when c.tipo = 'egreso' then c.id end, case when c.tipo = 'ingreso' then c.id end, 'prueba balance', case when a.a then 'anulado' else 'vigente' end, case when a.a then 'prueba' end, case when a.a then now() end
  from cajon c join retail.cuentas_dinero d on d.tipo = 'cajon' and d.ubicacion_id = c.u cross join lateral (select c.n % 7 = 0 as a) a where (c.tipo = 'egreso' and c.uso = 5) or (c.tipo = 'ingreso' and c.uso = 6);
insert into retail.rendiciones_fondo (id, cuenta_id, persona_id, estado, arrastre, entregado, devuelto, pagado, gastos, otros, saldo, efectivo, faltante, items, rendida_por, rendida_en, decision, aprobada_por, aprobada_en)
select ${id("'rendición ' || k")}, ${id("'Fondo'")}, ${id("'persona'")}, 'aprobada', 0, 500, 0, 0, 300, 0, 200, 200 - 20 * k, 20 * k, 1, ${id("'persona'")}, ((e.arr - 6 + k * 6)::timestamp at time zone 'America/Lima'),
       case when k % 3 = 0 then 'asume_cayla' else 'deuda_persona' end, ${id("'persona'")}, ((e.arr - 6 + k * 6)::timestamp at time zone 'America/Lima') + interval '20 hours' from e, generate_series(1, 5) k;
insert into retail.movimientos_dinero (tipo, fecha, cuenta_origen_id, cuenta_destino_id, monto, rendicion_id, referencia, estado, motivo_anulacion, anulado_en)
select x.t, x.f, x.o, x.d, x.m, x.r, 'prueba balance', case when a.a then 'anulado' else 'vigente' end, case when a.a then 'prueba' end, case when a.a then now() end
  from (select g, (array['aporte', 'retiro', 'entre_cuentas', 'pago_tarjeta', 'entrega_fondo', 'devolucion_fondo', 'faltante_por_explicar', 'sobrante_por_explicar', 'pago_sunat', 'abono_tarjeta', 'pago_deuda_fondo', 'faltante_fondo_deuda', 'prestamo', 'pago_planilla'])[1 + g % 14] as t,
               e.arr - 6 + floor(random() * (e.dias + 7))::int as f, ${azar(10, 240)} as m, floor(random() * 5)::int as k from e, generate_series(1, ${n.movimientosDeDinero}) g offset 0) y
  cross join lateral (select y.t, y.f, y.m, case when y.t in ('pago_deuda_fondo', 'faltante_fondo_deuda') then ${id("'rendición ' || (1 + y.k)")} end as r,
     case when y.t in ('aporte', 'prestamo', 'pago_deuda_fondo', 'sobrante_por_explicar') then null when y.t in ('devolucion_fondo', 'faltante_fondo_deuda') then ${id("'Fondo'")}
          when y.t = 'abono_tarjeta' then (select c.id from retail.cuentas_dinero c where c.tipo = 'por_abonar' order by c.orden limit 1) else ${id("'Banco viejo'")} end as o,
     case when y.t in ('retiro', 'faltante_fondo_deuda', 'pago_planilla', 'pago_sunat', 'faltante_por_explicar') then null when y.t = 'entrega_fondo' then ${id("'Fondo'")} when y.t = 'pago_tarjeta' then ${id("'Tarjeta'")}
          when y.t in ('devolucion_fondo', 'abono_tarjeta') then ${id("'Banco viejo'")} else ${id("'Banco nuevo'")} end as d) x
  cross join lateral (select y.g % 11 = 0 as a) a;
insert into retail.impuestos_pagos (movimiento_id, mes, concepto, monto)
select d.id, date_trunc('month', d.fecha)::date, case when k = 1 then 'renta' else 'igv' end, round(d.monto / 2, 2) from retail.movimientos_dinero d cross join generate_series(1, 2) k where d.tipo = 'pago_sunat' and d.referencia = 'prueba balance';
-- Pagos a proveedores y gastos sin cajón; algunos no dicen a qué cuenta fueron.
insert into retail.compra_pagos (compra_id, fecha, monto, metodo, ubicacion_id, cuenta_dinero_id)
select f.id, least(f.fecha + 2 + k * 6, e.hoy), 25 + f.n + k, (array['transferencia', 'yape', 'tarjeta', 'saldo_a_favor', 'otro', 'deposito'])[1 + (f.n + k) % 6], case when f.n % 4 = 0 then null else e.t1 end, case when f.n % 5 = 0 then ${id("'Banco viejo'")} end
  from e, facturas f cross join generate_series(1, 2) k where not f.anulada and f.n % 3 <> 1 and f.fecha <= e.hoy;
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, medio_pago, cuenta_dinero_id, estado, motivo_anulacion, anulado_en)
select case floor(random() * 4)::int when 0 then e.t1 when 1 then e.t2 when 2 then e.taller end, ${uno("alquileres", "luz", "publicidad", "telas_insumos", "maquila")}, 'prueba balance', e.arr - 10 + floor(random() * (e.dias + 11))::int, ${azar(20, 700)},
       ${uno("transferencia", "yape", "tarjeta", "plin")}, case when g % 6 = 0 then ${id("'Fondo'")} when g % 7 = 0 then ${id("'Banco nuevo'")} end, case when g % 13 = 0 then 'anulado' else 'vigente' end, case when g % 13 = 0 then 'prueba' end, case when g % 13 = 0 then now() end
  from e, generate_series(1, ${n.gastos}) g;
insert into retail.gastos (ubicacion_id, categoria, descripcion, fecha, monto_total, igv, compra_id)
select case when f.n % 2 = 0 then e.t1 end, 'alquileres', 'prueba balance', f.fecha, c.total, c.igv, f.id from e, facturas f join retail.compras c on c.id = f.id where f.naturaleza = 'gasto' and not f.anulada;

-- ===== Los activos fijos: comprados con factura, pagados del banco, los que ya estaban, dados de baja y anulados.
insert into retail.activos_fijos (ubicacion_id, nombre, costo, valor_residual, vida_util_meses, tasa_anual, fecha_adquisicion, estado, tipo, compra_id, medio_pago, carga_inicial, fecha_baja, motivo_baja, motivo_anulacion, anulado_en)
select case when f.n % 2 = 0 then e.t1 end, 'Prueba balance ' || f.n, c.subtotal, 0, 36, 0.33, f.fecha, 'activo', 'maquinaria', f.id, null, false, null, null, null, null from e, facturas f join retail.compras c on c.id = f.id where f.naturaleza = 'activo' and not f.anulada and f.n % 2 = 0;
insert into retail.activos_fijos (ubicacion_id, nombre, costo, valor_residual, vida_util_meses, tasa_anual, fecha_adquisicion, estado, tipo, medio_pago, carga_inicial, fecha_baja, motivo_baja, motivo_anulacion, anulado_en)
select case g % 3 when 0 then e.t1 when 1 then e.t2 else e.taller end, 'Prueba balance ' || g, 300 + g * 41, case when g % 4 = 0 then 50 else 0 end, 12 + g, 0.25, e.arr - 90 + g * (e.dias + 90) / ${n.activos}, x.s, ${uno("muebles", "equipos_computo", "vehiculos", "mejoras_local", "equipos")},
       case when g % 5 = 0 then null else 'transferencia' end, g % 5 = 0, case when x.s = 'baja' then e.arr + 5 end, case when x.s = 'baja' then 'prueba' end, case when x.s = 'anulado' then 'prueba' end, case when x.s = 'anulado' then now() end
  from e, generate_series(1, ${n.activos}) g cross join lateral (select case when g % 8 = 3 then 'baja' when g % 8 = 6 then 'anulado' else 'activo' end as s) x;

-- ===== Las facturas del Taller (su IGV lo descuenta Impuestos): de antes, del período, anulada y con fecha que todavía no llega; y sus pagos, que no dicen de qué cuenta salieron.
insert into retail.proveedores_produccion (id, nombre, rubro) select ${id("'taller'")}, 'Prueba balance', 'tela';
insert into retail.comprobantes_produccion (id, proveedor_id, tipo, serie, numero, fecha_emision, condicion, fecha_vencimiento, subtotal, igv, total, estado, motivo_anulacion)
select ${id("'factura del taller ' || g")}, ${id("'taller'")}, case when g % 4 = 0 then 'nota_venta' else 'factura' end, 'PBAL', g::text, x.f, 'credito', x.f + 30, 100 + g * 17, x.i, 100 + g * 17 + x.i, case when g = 5 then 'anulada' else 'vigente' end, case when g = 5 then 'prueba' end
  from e, generate_series(1, 11) g cross join lateral (select e.arr - 8 + g * (e.dias + 16) / 11 as f, case when g % 4 = 0 then 0 else round((100 + g * 17) * 0.18, 2) end as i) x;
insert into retail.comprobantes_produccion_pagos (comprobante_id, fecha, monto, metodo)
select c.id, least(c.fecha_emision + 1, e.hoy), 60 + c.numero::int, case when c.numero::int % 2 = 0 then 'efectivo' else 'transferencia' end from e, retail.comprobantes_produccion c where c.serie = 'PBAL' and c.estado = 'vigente' and c.fecha_emision <= e.hoy;

-- ===== Los comprobantes: una venta de cada veinte no emitió el suyo.
insert into retail.comprobantes (venta_id, ubicacion_id, tipo, serie, numero, subtotal, igv, total, estado, created_at, entorno_transmision, motivo_anulacion)
select v.id, v.u, 'boleta', 'PBAL', v.n, m.t - m.i, m.i, m.t, case when v.anulada and v.n % 2 = 0 then 'anulado' else 'aceptado' end, v.cuando, 'produccion', case when v.anulada and v.n % 2 = 0 then 'prueba' end
  from vtas v cross join lateral (select sum(l.precio * l.cant) as t from vlineas l where l.venta_id = v.id) s cross join lateral (select s.t, round(s.t - s.t / 1.18, 2) as i) m where v.n % 20 > 0;

-- ===== Los saldos con que se empezó: todas las cuentas de la comprobación, con uno corregido.
delete from retail.saldos_iniciales;
insert into retail.saldos_iniciales (id, fecha, cuenta, debe, haber, origen, nota)
select ${id("'saldo ' || x.c")}, e.arr, x.c, x.d, x.h, 'manual', 'prueba balance' from e, (values ('101', 900.0, 0.0), ('104', 4100, 0), ('105', 260, 0), ('451', 0, 340), ('1413', 80, 0), ('1419', 15, 0), ('1689', 12, 0), ('4698', 0, 9), ('201', 21000, 0),
  ('335', 1500, 0), ('336', 700, 0), ('391', 0, 120), ('421', 0, 2600), ('122', 0, 95), ('4011', 0, 410), ('241', 300, 0), ('231', 200, 0), ('50', 0, 25493)) x(c, d, h);
insert into retail.saldos_iniciales (fecha, cuenta, debe, haber, origen, reemplaza_id, motivo) select e.arr, '104', 4111.5, 0, 'manual', ${id("'saldo 104'")}, 'prueba balance' from e;
set local session_replication_role = origin;

-- Sin estadísticas de lo recién insertado, Postgres elige planes malos y la prueba tarda el doble.
analyze retail.activos_fijos, retail.apartados, retail.caja_movimientos, retail.caja_traslados, retail.cajas, retail.cambios, retail.compra_item_cierres, retail.compra_item_recibido_antes, retail.compra_items, retail.compra_notas_credito, retail.compra_pagos,
        retail.compras, retail.comprobantes, retail.comprobantes_produccion, retail.comprobantes_produccion_pagos, retail.costo_historial, retail.costo_taller_historial, retail.cuentas_dinero, retail.despacho_recibidos, retail.devolucion_items, retail.devoluciones, retail.empresa_sedes, retail.gastos, retail.movimientos,
        retail.movimientos_dinero, retail.pedido_web_lineas, retail.pedido_web_pagos, retail.pedidos_web, retail.prendas_por_regularizar, retail.productos, retail.separacion_pagos, retail.separaciones, retail.stock, retail.stock_dueno,
        retail.transferencia_items, retail.transferencia_recepciones, retail.transferencias, retail.variantes, retail.venta_anulacion_items, retail.venta_items, retail.venta_pagos, retail.ventas;
`;
