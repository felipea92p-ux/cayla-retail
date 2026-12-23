-- scripts/rendimiento/tienda-dia-simulado.sql — ¿cuántas veces al día cambia cada huella de la tienda? (ADR-0760)
--
-- EL PROBLEMA PRIMERO. La tienda rearma su catálogo cuando cambia una huella. La de antes (`tienda_catalogo_version`) cuenta los movimientos
-- de inventario: cambia con todo. Las dos nuevas separan lo que no es stock (`tienda_huella_estable`) de los niveles que se muestran
-- (`tienda_huella_stock`). Para elegir entre «una huella con los niveles adentro» y «dos huellas» hacía falta saber cuántas veces cambia
-- cada una en un día de tienda, y eso depende del stock: con mil unidades por talla (el volumen de ADR-0194) ninguna venta cambia un nivel.
--
-- QUÉ HACE. Sobre la tienda de prueba (`tienda-web-sobre-volumen.sql`: stock de boutique, 0 a 3 por talla y tienda) corre un día de 105
-- transacciones como las del ERP: 63 ventas de prendas publicadas, 5 de una talla con 9 unidades, 6 de prendas sin publicar, 8
-- devoluciones, 4 apartados, 3 movimientos del piso al almacén, 2 traslados entre tiendas (salida y llegada), 1 recepción de proveedor,
-- 4 entradas de producción al Taller, 6 ediciones del catálogo y 1 prenda que sale de la Vitrina. Después de cada una anota las tres
-- huellas, y al final cuenta cuántas veces cambió cada una. Cada transacción se supone en su propio tramo de medio minuto (63 ventas en
-- 11 horas de tienda son una cada 10 minutos).
--
-- NO ESCRIBE NADA: todo va en una transacción que termina en ROLLBACK. Escribe directo en `stock` y `movimientos` con los disparadores
-- apagados, como el volumen: es una simulación de qué mueve la huella, no una prueba de las funciones de vender.
--
-- DÓNDE CORRE. Solo en una copia propia con el volumen, la tienda de prueba y las migraciones 20261223021000 y 20261223022000. Se niega en
-- cualquier otra base.
--
-- USO: docker exec -i supabase_db_cayla-retail psql -U postgres -d <mi copia> -v ON_ERROR_STOP=1 -q -At -F ' | ' -f - < scripts/rendimiento/tienda-dia-simulado.sql
--      Columnas del resultado: qué pasó, detalle, veces, cambios de la huella de antes, de la estable, de la del stock y de alguna de las dos.

\set ON_ERROR_STOP on

do $$
begin
  if current_database() !~ '^cayla_' or current_database() in ('cayla_perf_base', 'cayla_perf_vol') then
    raise exception 'El día simulado solo corre en una copia propia del volumen (estás en %).', current_database();
  end if;
  if to_regprocedure('retail.tienda_huella_estable()') is null or to_regprocedure('retail.tienda_huella_stock()') is null then
    raise exception 'Faltan las huellas de la tienda: pega antes 20261223021000 y 20261223022000.';
  end if;
  if cardinality(retail.fn_tienda_sedes_web()) < 2 or (select count(*) from retail.vitrina_productos where publicado) < 100 then
    raise exception 'Falta la tienda de prueba: corre antes scripts/rendimiento/tienda-web-sobre-volumen.sql.';
  end if;
end
$$;

begin;
set local statement_timeout = '120s';
set local session_replication_role = replica;
set local search_path = retail, public, extensions;
select setseed(0.4217);

create temp table t_eventos (n serial primary key, tipo text, detalle text, vieja text, estable text, stock text) on commit drop;
create temp table t_web on commit drop as
select u.id, (select sb.id from sububicaciones sb where sb.ubicacion_id = u.id and sb.tipo = 'piso_venta' limit 1) as piso,
       (select sb.id from sububicaciones sb where sb.ubicacion_id = u.id and sb.tipo = 'almacen_tienda' limit 1) as almacen
  from unnest(fn_tienda_sedes_web()) as s (id) join ubicaciones u on u.id = s.id;
-- Las tallas publicadas y activas con su fila del piso en cada tienda de la web: de aquí se sortea qué se vende.
create temp table t_piso on commit drop as
select s.variante_id, s.ubicacion_id, s.sububicacion_id
  from stock s join t_web w on w.id = s.ubicacion_id and w.piso = s.sububicacion_id
  join variantes v on v.id = s.variante_id and v.activo
  join vitrina_productos vp on vp.producto_id = v.producto_id and vp.publicado;
create index on t_piso (variante_id, ubicacion_id);

create function pg_temp.anotar(p_tipo text, p_detalle text) returns void language sql as $f$
  insert into t_eventos (tipo, detalle, vieja, estable, stock)
  values (p_tipo, p_detalle, retail.tienda_catalogo_version(), retail.tienda_huella_estable(), retail.tienda_huella_stock())
$f$;
-- Una talla al azar del piso con algo libre (y menos de 9: las «hondas» van aparte).
create function pg_temp.una_con_libre() returns t_piso language sql volatile as $f$
  select p.* from t_piso p join retail.stock s on s.variante_id = p.variante_id and s.ubicacion_id = p.ubicacion_id and s.sububicacion_id = p.sububicacion_id
   where s.cantidad - s.cantidad_apartada > 0 and s.cantidad < 9 order by random() limit 1
$f$;

select pg_temp.anotar('inicio', '');

-- Cinco tallas «hondas» (9 unidades) para ver ventas que no cambian ningún nivel.
create temp table t_hondas on commit drop as
select p.* from t_piso p join stock s on s.variante_id = p.variante_id and s.ubicacion_id = p.ubicacion_id and s.sububicacion_id = p.sububicacion_id
 where s.cantidad = 3 order by random() limit 5;
update stock s set cantidad = 9 from t_hondas h where s.variante_id = h.variante_id and s.ubicacion_id = h.ubicacion_id and s.sububicacion_id = h.sububicacion_id;
select pg_temp.anotar('preparación', '5 tallas hondas (no cuenta)');

-- 63 ventas de 1 o 2 prendas publicadas con algo libre, en una tienda de la web (en tres tandas, por el tope de 120 s por sentencia).
create procedure pg_temp.ventas(p_cuantas integer) language plpgsql as $f$
declare r t_piso; v_i integer; v_k integer;
begin
  for v_i in 1..p_cuantas loop
    for v_k in 1..(1 + (random() < 0.6)::int) loop
      r := pg_temp.una_con_libre();
      update retail.stock set cantidad = cantidad - 1 where variante_id = r.variante_id and ubicacion_id = r.ubicacion_id and sububicacion_id = r.sububicacion_id;
      insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (r.variante_id, r.ubicacion_id, r.sububicacion_id, 'salida', 1, 'venta');
    end loop;
    perform pg_temp.anotar('venta', 'prenda publicada, en una tienda de la web');
  end loop;
end $f$;
call pg_temp.ventas(21);
call pg_temp.ventas(21);
call pg_temp.ventas(21);

-- 5 ventas de una talla honda (de 9 a 8): no cambian ningún nivel.
do $$
declare r record;
begin
  for r in select * from t_hondas loop
    update retail.stock set cantidad = cantidad - 1 where variante_id = r.variante_id and ubicacion_id = r.ubicacion_id and sububicacion_id = r.sububicacion_id;
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (r.variante_id, r.ubicacion_id, r.sububicacion_id, 'salida', 1, 'venta');
    perform pg_temp.anotar('venta', 'talla con 9 unidades: no cambia el nivel');
  end loop;
end $$;

-- 6 ventas de prendas SIN publicar, en una tienda de la web.
do $$
declare v_var uuid; v_sede uuid; v_piso uuid; v_i integer;
begin
  for v_i in 1..6 loop
    select s.variante_id, s.ubicacion_id, s.sububicacion_id into v_var, v_sede, v_piso
      from retail.variantes v
      join retail.stock s on s.variante_id = v.id
      join t_web w on w.id = s.ubicacion_id and w.piso = s.sububicacion_id
     where v.id = (select v2.id from retail.variantes v2
                    where not exists (select 1 from retail.vitrina_productos vp where vp.producto_id = v2.producto_id and vp.publicado)
                    offset floor(random() * 15000)::int limit 1)
       and s.cantidad > 10
     limit 1;
    update retail.stock set cantidad = cantidad - 1 where variante_id = v_var and ubicacion_id = v_sede and sububicacion_id = v_piso;
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (v_var, v_sede, v_piso, 'salida', 1, 'venta');
    perform pg_temp.anotar('venta', 'prenda sin publicar');
  end loop;
end $$;

-- 8 devoluciones: vuelve una prenda publicada al piso de una tienda de la web.
do $$
declare r t_piso; v_i integer;
begin
  for v_i in 1..8 loop
    select p.* into r from t_piso p join retail.stock s on s.variante_id = p.variante_id and s.ubicacion_id = p.ubicacion_id and s.sububicacion_id = p.sububicacion_id
     where s.cantidad < 9 order by random() limit 1;
    update retail.stock set cantidad = cantidad + 1 where variante_id = r.variante_id and ubicacion_id = r.ubicacion_id and sububicacion_id = r.sububicacion_id;
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (r.variante_id, r.ubicacion_id, r.sububicacion_id, 'entrada', 1, 'devolucion');
    perform pg_temp.anotar('devolución', 'prenda publicada');
  end loop;
end $$;

-- 4 apartados (se aparta una unidad: baja lo libre) y 3 movimientos internos del piso al almacén (lo libre no cambia).
do $$
declare r t_piso; v_i integer;
begin
  for v_i in 1..4 loop
    r := pg_temp.una_con_libre();
    update retail.stock set cantidad_apartada = cantidad_apartada + 1 where variante_id = r.variante_id and ubicacion_id = r.ubicacion_id and sububicacion_id = r.sububicacion_id;
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) values (r.variante_id, r.ubicacion_id, r.sububicacion_id, 'apartado', 1, 'apartado');
    perform pg_temp.anotar('apartado', 'prenda publicada');
  end loop;
  for v_i in 1..3 loop
    r := pg_temp.una_con_libre();
    update retail.stock set cantidad = cantidad - 1 where variante_id = r.variante_id and ubicacion_id = r.ubicacion_id and sububicacion_id = r.sububicacion_id;
    insert into retail.stock (variante_id, ubicacion_id, sububicacion_id, cantidad) values (r.variante_id, r.ubicacion_id, (select almacen from t_web where id = r.ubicacion_id), 1)
    on conflict on constraint stock_variante_ubicacion_sububicacion_key do update set cantidad = retail.stock.cantidad + 1;
    insert into retail.movimientos (variante_id, ubicacion_id, ubicacion_destino_id, sububicacion_id, sububicacion_destino_id, tipo, cantidad, motivo)
    values (r.variante_id, r.ubicacion_id, r.ubicacion_id, r.sububicacion_id, (select almacen from t_web where id = r.ubicacion_id), 'traslado', 1, 'movimiento_interno');
    perform pg_temp.anotar('interno', 'del piso al almacén de la misma tienda');
  end loop;
end $$;

-- 2 traslados entre tiendas de la web, de 15 tallas: la salida y, después, la recepción.
do $$
declare v_i integer; v_recep uuid;
begin
  for v_i in 1..2 loop
    create temp table t_tras on commit drop as
    select p.variante_id, p.ubicacion_id as origen, p.sububicacion_id as piso_origen,
           (select w2.id from t_web w2 where w2.id <> p.ubicacion_id order by w2.id limit 1) as destino
      from t_piso p join retail.stock s on s.variante_id = p.variante_id and s.ubicacion_id = p.ubicacion_id and s.sububicacion_id = p.sububicacion_id
     where s.cantidad - s.cantidad_apartada > 0 and s.cantidad < 9 order by random() limit 15;
    update retail.stock s set cantidad = cantidad - 1 from t_tras t where s.variante_id = t.variante_id and s.ubicacion_id = t.origen and s.sububicacion_id = t.piso_origen;
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo) select variante_id, origen, piso_origen, 'salida', 1, 'traslado_salida' from t_tras;
    perform pg_temp.anotar('traslado', 'sale de una tienda (15 tallas)');
    v_recep := gen_random_uuid();
    insert into retail.stock (variante_id, ubicacion_id, sububicacion_id, cantidad)
    select t.variante_id, t.destino, (select piso from t_web where id = t.destino), 1 from t_tras t
    on conflict on constraint stock_variante_ubicacion_sububicacion_key do update set cantidad = retail.stock.cantidad + 1;
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, transferencia_recepcion_id)
    select t.variante_id, t.destino, (select piso from t_web where id = t.destino), 'entrada', 1, 'traslado_entrada', v_recep from t_tras t;
    perform pg_temp.anotar('traslado', 'llega a la otra tienda (15 tallas)');
    drop table t_tras;
  end loop;
end $$;

-- 1 recepción de proveedor en una tienda de la web: 30 tallas publicadas, 2 de cada una.
create temp table t_rec on commit drop as
select p.* from t_piso p join stock s on s.variante_id = p.variante_id and s.ubicacion_id = p.ubicacion_id and s.sububicacion_id = p.sububicacion_id
 where p.ubicacion_id = (select id from t_web order by id limit 1) and s.cantidad < 9 order by random() limit 30;
update stock s set cantidad = cantidad + 2 from t_rec t where s.variante_id = t.variante_id and s.ubicacion_id = t.ubicacion_id and s.sububicacion_id = t.sububicacion_id;
insert into movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, lote_id)
select variante_id, ubicacion_id, sububicacion_id, 'entrada', 2, 'recepcion', gen_random_uuid() from t_rec;
select pg_temp.anotar('recepción', 'de proveedor en una tienda (30 tallas)');

-- 4 movimientos en el Taller (entra producción de prendas que ya están en tienda): la tienda no muestra el Taller.
do $$
declare v_taller uuid := (select id from retail.ubicaciones where tipo = 'taller' order by nombre limit 1); v_var uuid; v_i integer;
begin
  for v_i in 1..4 loop
    select v.id into v_var from retail.variantes v join retail.producciones o on o.producto_id = v.producto_id and o.estado <> 'anulada'
      join retail.productos p on p.id = v.producto_id and p.codigo like 'CG%' order by random() limit 1;
    insert into retail.stock (variante_id, ubicacion_id, sububicacion_id, cantidad) values (v_var, v_taller, null, 5)
    on conflict on constraint stock_variante_ubicacion_sububicacion_key do update set cantidad = retail.stock.cantidad + 5;
    insert into retail.movimientos (variante_id, ubicacion_id, tipo, cantidad, motivo) values (v_var, v_taller, 'entrada', 5, 'produccion');
    perform pg_temp.anotar('taller', 'entra producción de una prenda que ya está en tienda');
  end loop;
end $$;

-- 6 ediciones del catálogo (un precio, una foto, una prenda nueva): sube el contador del catálogo.
do $$
declare v_i integer;
begin
  for v_i in 1..6 loop
    update retail.catalogo_version set version = version + 1, cambiado_en = now() where id = 1;
    perform pg_temp.anotar('catálogo', 'una edición (precio, foto, prenda)');
  end loop;
end $$;

-- 1 prenda que sale de la Vitrina.
update vitrina_productos set publicado = false where producto_id = (select producto_id from vitrina_productos where publicado order by producto_id limit 1);
select pg_temp.anotar('vitrina', 'una prenda sale de la web');

with pares as (
  select e.*, lag(vieja) over w as vieja_antes, lag(estable) over w as estable_antes, lag(stock) over w as stock_antes
    from t_eventos e window w as (order by n)
),
cambios as (
  select tipo, detalle,
         (vieja is distinct from vieja_antes)::int as c_vieja,
         (estable is distinct from estable_antes)::int as c_estable,
         (stock is distinct from stock_antes)::int as c_stock,
         (estable is distinct from estable_antes or stock is distinct from stock_antes)::int as c_alguna
    from pares where n > 2   -- sin el inicio ni la preparación
)
select coalesce(tipo, 'TOTAL') as tipo, coalesce(detalle, '') as detalle, count(*) as eventos, sum(c_vieja) as "huella de hoy", sum(c_estable) as estable, sum(c_stock) as stock,
       sum(c_alguna) as "estable o stock"
  from cambios group by rollup ((tipo, detalle)) order by (tipo is null), min(tipo), detalle;
rollback;
