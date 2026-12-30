-- RECUPERACIÓN 3: adelantar las series antes de abrir la caja (docs/datos/16-RECUPERACION.md, paso 7). ESCRIBE en el proyecto RESTAURADO.
-- La base restaurada no sabe de las boletas que salieron después del respaldo. Si no se adelanta, la próxima venta pide un número que SUNAT ya
-- tiene: queda sin boleta, o con la boleta de OTRA venta si el monto es igual (ensayado el 2026-12-29).
-- Escribe en `values` una línea por serie con el ÚLTIMO número que muestra Lucode. Solo adelanta: un número menor o igual no cambia nada.
-- Las dos líneas de ejemplo no existen: reemplázalas.
begin;
with lucode(serie, ultimo) as (
  values ('SERIE-1', 0),
         ('SERIE-2', 0)
), comprobantes as (
  update retail.series_comprobantes s set siguiente_numero = l.ultimo + 1 from lucode l
   where s.serie = l.serie and s.archivada_at is null and s.tipo <> 'nota_venta' and s.siguiente_numero <= l.ultimo
  returning s.serie, s.siguiente_numero
), guias as (
  update retail.series_guias s set siguiente_numero = l.ultimo + 1 from lucode l
   where s.serie = l.serie and s.siguiente_numero <= l.ultimo
  returning s.serie, s.siguiente_numero
)
select l.serie, l.ultimo as ultimo_en_lucode,
       case when a.serie is not null then 'adelantada: la próxima es la ' || a.siguiente_numero
            when exists (select 1 from retail.series_comprobantes s where s.serie = l.serie and s.archivada_at is null and s.tipo <> 'nota_venta')
              or exists (select 1 from retail.series_guias s where s.serie = l.serie) then 'ya estaba al día'
            else 'ESA SERIE NO EXISTE en la base: revisa cómo la escribiste' end as resultado
  from lucode l
  left join (select * from comprobantes union all select * from guias) a on a.serie = l.serie
 order by l.serie;
commit;
