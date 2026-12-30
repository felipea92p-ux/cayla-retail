-- ============================================================================
-- 20261229232000_sin_costo_ni_precio_no_entra_al_stock.sql — CAYLA V2 · ADR-0699 (act. 2026-12-29 c)
-- Recibir: sin costo y sin precio de venta, la prenda no entra al stock. Ahora también lo dice la base.
--
-- EL PROBLEMA PRIMERO. Felipe, 2026-12-29: «el costo debe ser ingresado manualmente siempre y el precio de venta también»; y si nadie sabe el
-- costo, «no entra al stock». Lo exigen las hojas de Recibir, pero la base seguía dejando entrar una prenda sin costo: una pestaña abierta desde
-- antes, el formulario viejo o una pantalla nueva que se olvide la meten igual. Así quedaron modelos vendidos en S/ 0, con su ganancia inflada.
--
-- LA REGLA. Todo lo de un envío entra al stock por UNA puerta (`fn_recepcion_entrar`): llevar una tanda, cerrar el envío y terminar lo que quedó
-- para después. En esa puerta, cada prenda que entra lleva:
--   · su costo, mayor que S/ 0: el de la talla, el de la prenda o el de su línea, como siempre se resolvió;
--   · su precio de venta en ESA tienda, mayor que S/ 0 (`fn_precios_en_sedes`, la regla única).
-- Dos excepciones, las dos con su regla de antes:
--   · lo que llegó de regalo fuera de la guía entra a S/ 0 (Felipe 2026-10-28), también cuando sus tallas se detallan después del cierre;
--   · una bolsa o un empaque se vende a S/ 0 (`fn_categoria_admite_precio_cero`, ADR-0384).
--
-- QUÉ CAMBIA
--   1. `fn_recepcion_lo_que_falta`: de lo que va a entrar, qué prendas no tienen costo o precio. Solo la usa la puerta.
--   2. `fn_recepcion_entrar` la pregunta antes de escribir nada, y se detiene con el nombre de la prenda.
-- Un envío se sigue cerrando sin separar o con prendas sin identificar: eso no entra al stock todavía, y su costo se pide cuando entre.
--
-- NO CAMBIA
--   · Nuevo producto con mercadería (`crear_producto_con_llegada`): su costo queda en la prenda al crearla.
--   · Lo que sale del Taller y los insumos (`recibir_lote`): su costo sale de otra parte.
--   · Lo que ya entró sin costo: no se toca ninguna fila.
--
-- DESCARTÉ
--   · Un candado en la tabla `despacho_recibidos`: hay entradas de antes sin costo, y el regalo es una excepción que la fila sola no sabe decir.
--   · Repetir la pregunta en las tres funciones que llaman a la puerta: la cuarta que se escriba se la olvidaría.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, sin tablas, políticas ni `drop trigger` (ADR-0195), idempotente. No cambia firmas.
-- Va DESPUÉS de publicar la web que pide el costo y el precio (PR #2209): con la web de antes, la base rechazaría lo que la pantalla deja vacío.
-- ============================================================================

set lock_timeout = '3s';

-- Reemplazo anclado sobre la definición viva: falla en vez de pisar una función que cambió desde que se escribió esto.
create or replace function pg_temp.reemplazar_puerta_del_stock(p_firma text, p_viejo text, p_nuevo text)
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

-- ---------- 1. De lo que va a entrar, ¿a qué prendas les falta el costo o el precio? ----------
create or replace function retail.fn_recepcion_lo_que_falta(p_despacho_id uuid, p_ubicacion_id uuid, p_unidades jsonb)
returns table (falta text, prenda text, prendas integer)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  with entra as (
    select pr.id, coalesce(nullif(btrim(pr.referencia), ''), pr.codigo, 'una prenda') as nombre, pr.categoria_id, vr.id as variante_id,
           coalesce((v ->> 'costo')::numeric, (u ->> 'costo')::numeric) as costo,
           -- Lo que llegó de regalo fuera de la guía: lo dice el cierre o, si sus tallas se detallan después, la diferencia que dejó anotada.
           u ->> 'tipo' = 'extra'
             and (coalesce(u ->> 'sobrante_causa', '') = 'regalo'
                  or exists (select 1
                               from retail.despacho_diferencias_vigentes x
                              where x.despacho_id = p_despacho_id
                                and x.despacho_item_id is null
                                and x.extra_posicion = (u ->> 'extra')::integer
                                and x.tipo = 'sobrante'
                                and x.causa = 'regalo')) as regalo
      from jsonb_array_elements(p_unidades) u
     cross join lateral jsonb_array_elements(u -> 'variantes') v
      join retail.variantes vr on vr.id = (v ->> 'variante_id')::uuid
      join retail.productos pr on pr.id = vr.producto_id
     where (v ->> 'cantidad')::integer > 0
  ),
  faltan as (
    select 'costo' as falta, e.id, e.nombre
      from entra e
     where not e.regalo and coalesce(e.costo, 0) <= 0
    union
    select 'precio', e.id, e.nombre
      from entra e
      left join retail.fn_precios_en_sedes(array(select distinct x.variante_id from entra x), array[p_ubicacion_id]) p on p.variante_id = e.variante_id
     where coalesce(p.precio, 0) <= 0 and not retail.fn_categoria_admite_precio_cero(e.categoria_id)
  )
  -- Primero el costo, como en la pantalla.
  select f.falta, min(f.nombre), count(*)::integer
    from faltan f
   group by f.falta
   order by f.falta;
$$;
revoke all on function retail.fn_recepcion_lo_que_falta(uuid, uuid, jsonb) from public, anon, authenticated;
comment on function retail.fn_recepcion_lo_que_falta(uuid, uuid, jsonb) is
  'ADR-0699 (act. 2026-12-29 c): de lo que va a entrar al stock por un envío, a cuántas prendas les falta el costo o el precio de venta. Solo la usa fn_recepcion_entrar.';

-- ---------- 2. La puerta única al stock la pregunta antes de escribir nada ----------
select pg_temp.reemplazar_puerta_del_stock('retail.fn_recepcion_entrar(uuid,uuid,text,text,uuid,jsonb,uuid[],text)',
$v$  -- ---- Costo atípico (decisión 18: quien recibe ve y corrige el costo).$v$,
$n$  -- ---- ADR-0699 (act. 2026-12-29 c): sin costo y sin precio de venta, la prenda no entra al stock. ----
  for v_malo in
    select f.falta, f.prenda, f.prendas from retail.fn_recepcion_lo_que_falta(p_despacho_id, p_ubicacion_id, p_unidades) f limit 1
  loop
    if v_malo.falta = 'costo' then
      raise exception 'Falta el costo de %. Sin costo no entra al stock.',
        v_malo.prenda || case when v_malo.prendas = 2 then ' y de 1 prenda más' when v_malo.prendas > 2 then ' y de ' || (v_malo.prendas - 1) || ' prendas más' else '' end
        using hint = 'recepcion_falta_costo';
    end if;
    raise exception 'Falta el precio de venta de %. Sin precio no entra al stock.',
      v_malo.prenda || case when v_malo.prendas = 2 then ' y de 1 prenda más' when v_malo.prendas > 2 then ' y de ' || (v_malo.prendas - 1) || ' prendas más' else '' end
      using hint = 'recepcion_falta_precio';
  end loop;

  -- ---- Costo atípico (decisión 18: quien recibe ve y corrige el costo).$n$);

-- ---------- Comprobación: si algo no quedó, el pegado falla y no se aplica nada ----------
do $$
begin
  if position('fn_recepcion_lo_que_falta' in pg_get_functiondef('retail.fn_recepcion_entrar(uuid,uuid,text,text,uuid,jsonb,uuid[],text)'::regprocedure)) = 0 then
    raise exception 'La puerta del stock no quedó preguntando por el costo y el precio';
  end if;
  if has_function_privilege('authenticated', 'retail.fn_recepcion_lo_que_falta(uuid,uuid,jsonb)', 'execute') then
    raise exception 'fn_recepcion_lo_que_falta no debería poder llamarse desde la web';
  end if;
end;
$$;

reset lock_timeout;
