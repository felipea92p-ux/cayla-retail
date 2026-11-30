-- La salud de la cola de Ventas sin registrar, por sede y por semana (solo lectura).
--
-- PARA QUÉ: la línea base del rediseño «Una a la vez» de /inventario/por-regularizar (innovación ventas-sin-registrar#3, Felipe
-- 2026-11-30). Se corre ANTES de publicarlo y otra vez a las 2 y 4 semanas: si el rediseño sirve, la cola entra y sale al mismo ritmo,
-- se regulariza más joven y cada venta toma menos tiempo.
--
-- CÓMO SE CORRE: en producción, en el SQL Editor (todo lo pegado es UNA transacción, y la primera línea la deja de solo lectura); en
-- local, `docker exec -i supabase_db_cayla-retail psql -1 -U postgres < scripts/regularizar/salud-cola.sql` (`-1`: una transacción). No escribe nada.
--
-- QUÉ DICE CADA COLUMNA (semanas de lunes a domingo, hora de Lima):
--   entradas        ventas sin registrar que nacieron esa semana (sin contar las anuladas: esa venta ya no existe)
--   regularizadas   las que alguien identificó esa semana (por la fecha en que se regularizaron, no en que se vendieron)
--   cerradas        las que un líder cerró en bloque sin prenda esa semana (ADR-0334)
--   pendientes_fin  las que seguían esperando el domingo a medianoche
--   edad_p50_h / edad_p90_h   cuántas horas pasaron entre la venta y su regularización (mediana y el 90 %), de las regularizadas esa semana
--   seg_por_venta_p50          segundos entre dos regularizaciones seguidas de la misma persona, si están a menos de 10 minutos (una racha
--                              de trabajo en la mesa): es lo más cerca de «cuánto tarda una venta» que se puede medir sin una columna nueva
--   en_racha                   cuántas regularizaciones entraron en ese cálculo (con menos de 5, la mediana no dice mucho)
set transaction read only;

with semanas as (
  select generate_series(
           date_trunc('week', (now() at time zone 'America/Lima') - interval '9 weeks'),
           date_trunc('week', now() at time zone 'America/Lima'),
           interval '1 week') as desde
),
filas as (
  select p.ubicacion_id, p.estado, p.vendido_en at time zone 'America/Lima' as vendido,
         p.regularizado_en at time zone 'America/Lima' as regularizado, p.regularizado_por,
         c.cerrado_en at time zone 'America/Lima' as cerrado
  from retail.prendas_por_regularizar p
  left join retail.cierres_cola_arranque c on c.id = p.cierre_id
  where p.estado <> 'anulada'
),
rachas as (
  -- El hueco con la regularización anterior de la misma persona.
  select ubicacion_id, regularizado,
         extract(epoch from regularizado - lag(regularizado) over (partition by regularizado_por order by regularizado)) as seg
  from filas
  where estado = 'regularizada' and regularizado_por is not null
)
select u.nombre as sede,
       to_char(s.desde, 'YYYY-MM-DD') as semana,
       (select count(*) from filas f where f.ubicacion_id = u.id and f.vendido >= s.desde and f.vendido < s.desde + interval '1 week') as entradas,
       (select count(*) from filas f where f.ubicacion_id = u.id and f.regularizado >= s.desde and f.regularizado < s.desde + interval '1 week') as regularizadas,
       (select count(*) from filas f where f.ubicacion_id = u.id and f.cerrado >= s.desde and f.cerrado < s.desde + interval '1 week') as cerradas,
       (select count(*) from filas f
         where f.ubicacion_id = u.id and f.vendido < s.desde + interval '1 week'
           and (f.regularizado is null or f.regularizado >= s.desde + interval '1 week')
           and (f.cerrado is null or f.cerrado >= s.desde + interval '1 week')) as pendientes_fin,
       (select round((percentile_cont(0.5) within group (order by extract(epoch from f.regularizado - f.vendido)) / 3600)::numeric, 1)
          from filas f where f.ubicacion_id = u.id and f.regularizado >= s.desde and f.regularizado < s.desde + interval '1 week') as edad_p50_h,
       (select round((percentile_cont(0.9) within group (order by extract(epoch from f.regularizado - f.vendido)) / 3600)::numeric, 1)
          from filas f where f.ubicacion_id = u.id and f.regularizado >= s.desde and f.regularizado < s.desde + interval '1 week') as edad_p90_h,
       (select round(percentile_cont(0.5) within group (order by r.seg)::numeric)
          from rachas r where r.ubicacion_id = u.id and r.seg < 600 and r.regularizado >= s.desde and r.regularizado < s.desde + interval '1 week') as seg_por_venta_p50,
       (select count(*)
          from rachas r where r.ubicacion_id = u.id and r.seg < 600 and r.regularizado >= s.desde and r.regularizado < s.desde + interval '1 week') as en_racha
from retail.ubicaciones u
cross join semanas s
where u.tipo = 'tienda' and u.activo
order by u.nombre, s.desde;
