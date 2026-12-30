-- RECUPERACIÓN 2: las fotos apuntan al proyecto viejo (docs/datos/16-RECUPERACION.md, paso 6). ESCRIBE en el proyecto RESTAURADO.
-- Cada foto guarda su dirección completa, con el proyecto adentro. En un proyecto nuevo hay que cambiarla o el ERP pide las fotos al viejo.
-- Cambia solo las dos direcciones de `set_config` y pega todo. Repetirla no hace nada. Va con todo o nada.
begin;
select set_config('cayla.viejo', 'https://PROYECTO-VIEJO.supabase.co', true), set_config('cayla.nuevo', 'https://PROYECTO-NUEVO.supabase.co', true);

update retail.producto_fotos set url = replace(url, current_setting('cayla.viejo'), current_setting('cayla.nuevo')) where url like current_setting('cayla.viejo') || '/%';
update retail.colores  set imagen_muestra_url = replace(imagen_muestra_url, current_setting('cayla.viejo'), current_setting('cayla.nuevo')) where imagen_muestra_url like current_setting('cayla.viejo') || '/%';
update retail.patrones set imagen_muestra_url = replace(imagen_muestra_url, current_setting('cayla.viejo'), current_setting('cayla.nuevo')) where imagen_muestra_url like current_setting('cayla.viejo') || '/%';
update retail.tejidos  set imagen_muestra_url = replace(imagen_muestra_url, current_setting('cayla.viejo'), current_setting('cayla.nuevo')) where imagen_muestra_url like current_setting('cayla.viejo') || '/%';

-- Lo que TODAVÍA nombra al proyecto viejo, en cualquier columna de texto de retail. Tiene que salir vacío; si nombra una tabla, falta cambiarla.
-- `historial_producto_cambios` no cuenta: es la historia de cada cambio y no se reescribe (ahí una foto vieja puede verse en blanco).
select tabla, columna, n as cuantas
  from (select c.table_name as tabla, c.column_name as columna,
               (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from retail.%I where %I::text like %L', c.table_name, c.column_name, '%' || current_setting('cayla.viejo') || '%'), false, true, '')))[1]::text::bigint as n
          from information_schema.columns c
          join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
         where c.table_schema = 'retail' and c.table_name <> 'historial_producto_cambios' and c.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY')) x
 where n > 0
 order by 1, 2;
commit;
