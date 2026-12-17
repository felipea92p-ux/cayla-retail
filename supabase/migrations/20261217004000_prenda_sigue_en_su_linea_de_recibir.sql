-- ============================================================================
-- 20261217004000_prenda_sigue_en_su_linea_de_recibir.sql — CAYLA V2 · ADR-0749 (2026-12-16)
-- Recibir: una prenda que ya está en una línea se queda en ella, aunque después le cambien la marca o la categoría.
--
-- EL PROBLEMA PRIMERO. En ENV-000049 entraron 13 Vestido Diva desde la línea «Vestidos sin marca». Un minuto después se le puso marca
-- a la prenda en Productos. Para Recibir dejó de ser de esa línea: su buscador ya no la mostraba y la base rechazaba guardarla, llevarla
-- al stock y cerrar el envío («es de otra categoría o marca»). La salida fue sacar las 13 con «Ajustar stock» y volver a recibirlas en
-- una línea nueva, y el envío quedó contándolas dos veces (31 vestidos en vez de 18).
--
-- LA REGLA. La línea del envío dice lo que LLEGÓ; la marca y la categoría de la ficha se pueden corregir después sin romper ese conteo.
-- «Es de esta línea» pasa a ser: coincide la categoría y la marca, O la prenda ya está en la línea (separada, llevada al stock,
-- recibida o pendiente). Para AGREGAR una prenda nueva a una línea la regla sigue igual de estricta.
--
-- QUÉ CAMBIA
--   1. `fn_prenda_ya_en_linea`: la única pregunta, con las cuatro fuentes.
--   2. `guardar_conteo_envio`, `fn_recepcion_entrar`, `cerrar_conteo_envio` y `resolver_pendiente_envio` la preguntan antes de rechazar.
--   3. `fn_prendas_para_recibir` sigue mostrando, en su línea, las prendas de un envío abierto aunque su ficha ya diga otra cosa. Así
--      la pantalla vuelve a leer sus tallas, colores y foto sin cambiar nada en la web.
--   4. `recibir_despacho` (formulario de un solo paso) sigue igual de estricto: ahí el conteo lo escribe el mismo pedido.
--
-- DESCARTÉ
--   · Mover la línea a la marca nueva al editar la ficha: una línea lleva varias prendas y su proveedor, y la nueva podía ya existir.
--   · No dejar cambiar la marca de una prenda que está en un envío abierto: justamente al recibirla es cuando se nota que falta.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, sin tablas, políticas ni `drop trigger` (ADR-0195), idempotente. No
-- cambia firmas: la web de hoy funciona antes y después.
-- ============================================================================

set lock_timeout = '3s';

-- Reemplazo anclado sobre la definición viva: falla en vez de pisar una función que cambió desde que se escribió esto.
create or replace function pg_temp.reemplazar_linea_de_recibir(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  if position(p_nuevo in v_def) > 0 then
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: se esperaba 1 aparición de «%» y hay %. Regenera el reemplazo desde su definición viva.',
      p_firma, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ---------- 1. ¿Esa prenda ya está en esta línea del envío? ----------
create or replace function retail.fn_prenda_ya_en_linea(p_despacho_id uuid, p_despacho_item_id uuid, p_extra_posicion integer, p_producto_id uuid)
returns boolean
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select (
           -- El formulario de un solo paso (`recibir_despacho`) escribe el conteo en la misma transacción, antes de comprobar: ahí
           -- lo separado es lo que el propio pedido trae y no prueba nada (cualquier prenda «ya estaría»).
           coalesce(current_setting('retail.conteo_recien_escrito', true), '') <> 'si'
           and exists (
             select 1
               from retail.despacho_conteos k
              cross join lateral jsonb_array_elements(coalesce(k.separado -> 'prendas', '[]'::jsonb)) x
              where k.despacho_id = p_despacho_id
                and k.despacho_item_id is not distinct from p_despacho_item_id
                and k.extra_posicion is not distinct from p_extra_posicion
                and x ->> 'producto_id' = p_producto_id::text))
      or exists (
           select 1
             from retail.despacho_salidas s
            where s.despacho_id = p_despacho_id
              and s.despacho_item_id is not distinct from p_despacho_item_id
              and s.extra_posicion is not distinct from p_extra_posicion
              and s.producto_id = p_producto_id
              -- Una tanda corregida ya no está: sus unidades vuelven a lo separado, y si de ahí se quitan, la prenda salió de la línea.
              and s.corregida_en is null)
      or exists (
           select 1
             from retail.despacho_recibidos r
             join retail.variantes v on v.id = r.variante_id
            where r.despacho_id = p_despacho_id
              and r.despacho_item_id is not distinct from p_despacho_item_id
              and r.extra_posicion is not distinct from p_extra_posicion
              and v.producto_id = p_producto_id)
      or exists (
           select 1
             from retail.despacho_pendientes d
            where d.despacho_id = p_despacho_id
              and d.despacho_item_id is not distinct from p_despacho_item_id
              and d.extra_posicion is not distinct from p_extra_posicion
              and d.producto_id = p_producto_id);
$$;
revoke all on function retail.fn_prenda_ya_en_linea(uuid, uuid, integer, uuid) from public, anon, authenticated;
comment on function retail.fn_prenda_ya_en_linea(uuid, uuid, integer, uuid) is
  'ADR-0749: esa prenda ya está en esta línea del envío (separada, llevada al stock, recibida o pendiente). Lo que ya está, se queda.';

-- ---------- 2. Las prendas de las líneas abiertas de una categoría y marca ----------
create or replace function retail.fn_prendas_de_lineas_abiertas(p_categoria_id uuid, p_marca_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  with lineas as (
    select k.despacho_id, k.despacho_item_id, k.extra_posicion, k.separado
      from retail.despachos d
      join retail.despacho_conteos k on k.despacho_id = d.id
      left join retail.despacho_items di on di.id = k.despacho_item_id
     where d.estado = 'abierto'
       and coalesce(di.categoria_id, k.categoria_id) = p_categoria_id
       and coalesce(di.marca_id, k.marca_id) is not distinct from p_marca_id
  )
  select (x ->> 'producto_id')::uuid
    from lineas l
   cross join lateral jsonb_array_elements(coalesce(l.separado -> 'prendas', '[]'::jsonb)) x
  union
  select s.producto_id
    from lineas l
    join retail.despacho_salidas s on s.despacho_id = l.despacho_id
     and s.despacho_item_id is not distinct from l.despacho_item_id
     and s.extra_posicion is not distinct from l.extra_posicion
   where s.corregida_en is null;
$$;
revoke all on function retail.fn_prendas_de_lineas_abiertas(uuid, uuid) from public, anon, authenticated;
comment on function retail.fn_prendas_de_lineas_abiertas(uuid, uuid) is
  'ADR-0749: las prendas que ya están en una línea de un envío abierto de esa categoría y marca, diga hoy lo que diga su ficha.';

-- ---------- 3. Guardar lo contado ----------
select pg_temp.reemplazar_linea_de_recibir('retail.guardar_conteo_envio(uuid,uuid,integer,jsonb,integer,integer,uuid,uuid,uuid)',
  '(pr.categoria_id = v_cat and pr.marca_id is not distinct from v_marca) as de_la_linea',
  '(pr.categoria_id = v_cat and pr.marca_id is not distinct from v_marca) or retail.fn_prenda_ya_en_linea(p_despacho_id, p_despacho_item_id, p_extra_posicion, pr.id) as de_la_linea');
select pg_temp.reemplazar_linea_de_recibir('retail.guardar_conteo_envio(uuid,uuid,integer,jsonb,integer,integer,uuid,uuid,uuid)',
  'where pr.id is null or pr.categoria_id <> v_cat or pr.marca_id is distinct from v_marca',
  'where pr.id is null or ((pr.categoria_id <> v_cat or pr.marca_id is distinct from v_marca) and not retail.fn_prenda_ya_en_linea(p_despacho_id, p_despacho_item_id, p_extra_posicion, pr.id))');

-- ---------- 4. Entrar al stock (llevar una tanda, cerrar, resolver un pendiente) ----------
select pg_temp.reemplazar_linea_de_recibir('retail.fn_recepcion_entrar(uuid,uuid,text,text,uuid,jsonb,uuid[],text)',
  'and pr.marca_id is not distinct from (u ->> ''marca_id'')::uuid) as de_la_linea',
  'and pr.marca_id is not distinct from (u ->> ''marca_id'')::uuid) or retail.fn_prenda_ya_en_linea(p_despacho_id, (u ->> ''despacho_item_id'')::uuid, (u ->> ''extra'')::integer, pr.id) as de_la_linea');
select pg_temp.reemplazar_linea_de_recibir('retail.fn_recepcion_entrar(uuid,uuid,text,text,uuid,jsonb,uuid[],text)',
  'or pr.categoria_id is distinct from (u ->> ''categoria_id'')::uuid',
  'or (pr.categoria_id is distinct from (u ->> ''categoria_id'')::uuid and not retail.fn_prenda_ya_en_linea(p_despacho_id, (u ->> ''despacho_item_id'')::uuid, (u ->> ''extra'')::integer, pr.id))');
select pg_temp.reemplazar_linea_de_recibir('retail.fn_recepcion_entrar(uuid,uuid,text,text,uuid,jsonb,uuid[],text)',
  'or pr.marca_id is distinct from (u ->> ''marca_id'')::uuid',
  'or (pr.marca_id is distinct from (u ->> ''marca_id'')::uuid and not retail.fn_prenda_ya_en_linea(p_despacho_id, (u ->> ''despacho_item_id'')::uuid, (u ->> ''extra'')::integer, pr.id))');

-- ---------- 5. Cerrar y resolver pendientes (las prendas sin tallas) ----------
select pg_temp.reemplazar_linea_de_recibir('retail.cerrar_conteo_envio(uuid,integer,jsonb,text,uuid)',
  '(pr.categoria_id is not distinct from v_k.categoria_id and pr.marca_id is not distinct from v_k.marca_id) as de_la_linea',
  '(pr.categoria_id is not distinct from v_k.categoria_id and pr.marca_id is not distinct from v_k.marca_id) or retail.fn_prenda_ya_en_linea(p_despacho_id, v_k.despacho_item_id, v_k.extra_posicion, pr.id) as de_la_linea');
select pg_temp.reemplazar_linea_de_recibir('retail.resolver_pendiente_envio(uuid,uuid,integer,uuid,jsonb,boolean,uuid)',
  '(pr.categoria_id is not distinct from v_k.categoria_id and pr.marca_id is not distinct from v_k.marca_id) as de_la_linea',
  '(pr.categoria_id is not distinct from v_k.categoria_id and pr.marca_id is not distinct from v_k.marca_id) or retail.fn_prenda_ya_en_linea(p_despacho_id, v_k.despacho_item_id, v_k.extra_posicion, pr.id) as de_la_linea');

-- ---------- 6. El formulario de un solo paso no usa como prueba lo que él mismo acaba de escribir ----------
select pg_temp.reemplazar_linea_de_recibir('retail.recibir_despacho(uuid,integer,jsonb,jsonb,text,uuid)',
  'perform retail.fn_recepcion_conteos_detallados(',
  'perform set_config(''retail.conteo_recien_escrito'', ''si'', true);
  perform retail.fn_recepcion_conteos_detallados(');

-- ---------- 7. El buscador de la línea sigue mostrando lo suyo ----------
select pg_temp.reemplazar_linea_de_recibir('retail.fn_prendas_para_recibir(uuid,uuid,text)',
  'where pr.categoria_id = p_categoria_id
           and pr.marca_id is not distinct from p_marca_id',
  'where ((pr.categoria_id = p_categoria_id
           and pr.marca_id is not distinct from p_marca_id) or pr.id in (select retail.fn_prendas_de_lineas_abiertas(p_categoria_id, p_marca_id)))');

reset lock_timeout;
