-- RECUPERACIÓN 1: ¿volvió todo? (docs/datos/16-RECUPERACION.md, paso 4). SOLO LECTURA.
-- Se pega entera en el SQL Editor del proyecto RESTAURADO. En un ensayo, también en el de producción, y se comparan las dos columnas.
-- No muestra nombres, documentos ni montos: solo conteos, fechas y números de serie.
with filas(orden, que, valor) as (
  select 10, 'Última venta', to_char(max(created_at) at time zone 'America/Lima', 'YYYY-MM-DD HH24:MI') from retail.ventas
  union all select 11, 'Último movimiento de stock', to_char(max(created_at) at time zone 'America/Lima', 'YYYY-MM-DD HH24:MI') from retail.movimientos
  union all select 20, 'Productos', count(*)::text from retail.productos
  union all select 21, 'Variantes', count(*)::text from retail.variantes
  union all select 22, 'Ventas', count(*)::text from retail.ventas
  union all select 23, 'Movimientos', count(*)::text from retail.movimientos
  union all select 24, 'Clientes', count(*)::text from retail.clientas
  union all select 25, 'Personas (de Dynamic)', count(*)::text from public.personas
  union all select 26, 'Cuentas para entrar', count(*)::text from auth.users
  union all select 27, 'Cajas que quedaron abiertas', count(*)::text from retail.cajas where cerrada_en is null
  union all select 30, 'Comprobantes sin respuesta de SUNAT', count(*)::text from retail.comprobantes where estado in ('pendiente', 'enviado', 'pendiente_reintento')
  union all select 40, 'Candados de movimientos (tienen que ser 2)', count(*)::text from pg_trigger where tgrelid = 'retail.movimientos'::regclass and tgenabled = 'A'
  union all select 41, 'Reglas de acceso de retail', count(*)::text from pg_policies where schemaname = 'retail'
  union all select 42, 'Reglas de acceso a los archivos', count(*)::text from pg_policies where schemaname = 'storage'
  union all select 43, 'Usuarios de la tienda en línea', coalesce(string_agg(rolname, ', ' order by rolname), 'NINGUNO') from pg_roles where rolname like 'tienda_web%'
  union all select 44, 'Trabajos programados en la base', case when to_regclass('cron.job') is null then 'no hay pg_cron'
      else (xpath('/row/n/text()', query_to_xml('select count(*) as n from cron.job where active', false, true, '')))[1]::text end
  union all select 45, 'Última migración anotada', case when to_regclass('supabase_migrations.schema_migrations') is null then 'NO HAY HISTORIAL'
      else (xpath('/row/n/text()', query_to_xml('select max(version) as n from supabase_migrations.schema_migrations', false, true, '')))[1]::text end
  union all select 50, 'Fotos de prendas', count(*)::text from retail.producto_fotos
  union all select 51, 'Fotos de prendas por proyecto (la dirección va escrita en cada una)', string_agg(proyecto || ': ' || n, ', ' order by proyecto)
      from (select substring(url from '^https?://([^/]+)') as proyecto, count(*) as n from retail.producto_fotos group by 1) p
  union all select 60 + row_number() over (order by tipo, serie), 'Serie ' || serie || ' (' || replace(tipo, '_', ' ') || '), último número que conoce la base', (siguiente_numero - 1)::text
      from (select tipo, serie, siguiente_numero from retail.series_comprobantes where archivada_at is null and tipo <> 'nota_venta'
            union all select 'guía de remisión', serie, siguiente_numero from retail.series_guias) s
)
select que, valor from filas order by orden;
