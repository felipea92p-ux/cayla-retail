-- ============================================================================
-- 20261203210000 — Lo que producción tenía y ninguna migración de main creaba, al repo
--
-- EL PROBLEMA PRIMERO. La «Deriva diaria» (`scripts/migraciones/deriva.mjs`) comparó producción con una base armada solo con las
-- migraciones de main y encontró piezas que viven en producción sin ningún archivo que las cree. Una base nueva (la del CI, una
-- local, la de otra marca el día que CAYLA venda el sistema) nacía sin ellas, y una migración que las tocara se probaba contra
-- otra cosa. Este archivo las copia TAL CUAL están en producción el 2026-12-03 (`pg_get_functiondef` y `pg_get_constraintdef`):
--
--   1. Pagos de pedidos web: `verificado_por` y `verificado_en` en `pedido_web_pagos`, su candado `verificacion_coherente`, y el
--      candado `tienda_coherente` de producción, que deja a un pago digital anotado en la tienda quedar `pendiente` (por verificar)
--      o `rechazado`. Main solo admitía `aprobado` o `anulado`. Felipe (2026-12-03): «Traerlo al repo tal cual». Ninguna función ni
--      pantalla escribe todavía estas columnas: es el esquema de la verificación, sin su flujo.
--   2. `fn_analisis_pedido_en_camino(uuid)` (Análisis, ADR-0357): se creó a mano en producción. 20261111165000 la parchaba solo si
--      existía; aquí nace con ese parche (ADR-0636) ya puesto.
--   3. `fn_ingresos_por_modelo(uuid, date, date)` (Movimientos ▸ Ingresos): producción suma el valor de lo que entró
--      (`costo_total`, `prendas_sin_costo`, solo para quien ve el dinero de compras); main se había quedado con la versión sin él.
--   4. `cerrar_produccion_con_motivo(...)` (ADR-0700): la misma función, con `v := (select …)` en vez de `select … into`, como la
--      pegó Felipe por la trampa del SQL Editor («El SQL Editor agrega líneas»). Hace lo mismo; así la huella coincide.
--
-- QUÉ NO HACE. No toca datos. No retira la tabla de tickets de ADR-0511 (eso es 20261203211000, ADR-0731). No cambia qué ve ni
-- qué puede hacer nadie: los permisos son los de producción.
--
-- CÓMO SE PEGA. En producción ya está todo: pegarla no cambia nada (cada paso se salta o reescribe lo mismo). Una sola parte, sin
-- políticas ni disparadores; los `alter table` llevan candado corto.
-- CÓMO VERIFICAR. `node scripts/migraciones/deriva.mjs main.tsv produccion.tsv` sin estas piezas en «producción y NO en main»;
--   pnpm pruebas:ingresos-por-modelo y pnpm pruebas:produccion-costo-atipico-motivo.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------- 1. Pagos de pedidos web: quién y cuándo verificó un pago digital de la tienda ----------
alter table retail.pedido_web_pagos add column if not exists verificado_por uuid;
alter table retail.pedido_web_pagos add column if not exists verificado_en timestamptz;

do $pagos$
begin
  if not exists (select 1 from pg_constraint where conname = 'pedido_web_pagos_verificado_por_fkey'
                   and conrelid = 'retail.pedido_web_pagos'::regclass) then
    alter table retail.pedido_web_pagos add constraint pedido_web_pagos_verificado_por_fkey
      foreign key (verificado_por) references public.personas (id);
  end if;

  -- Quién y cuándo van juntos; un pago por verificar todavía no tiene quién; uno rechazado dice quién y por qué.
  if not exists (select 1 from pg_constraint where conname = 'pedido_web_pagos_verificacion_coherente'
                   and conrelid = 'retail.pedido_web_pagos'::regclass) then
    alter table retail.pedido_web_pagos add constraint pedido_web_pagos_verificacion_coherente check (
      (verificado_por is null) = (verificado_en is null)
      and (origen <> 'tienda' or estado <> 'pendiente' or verificado_por is null)
      and (origen <> 'tienda' or estado <> 'rechazado' or (
        verificado_por is not null
        and coalesce(observacion in ('no_aparece_en_el_banco', 'monto_no_coincide', 'operacion_equivocada'), false))));
  end if;

  -- La versión de producción: un pago digital de la tienda puede quedar por verificar o rechazado; el efectivo, nunca.
  if not exists (select 1 from pg_constraint where conname = 'pedido_web_pagos_tienda_coherente'
                   and conrelid = 'retail.pedido_web_pagos'::regclass
                   and pg_get_constraintdef(oid) like '%rechazado%') then
    alter table retail.pedido_web_pagos drop constraint if exists pedido_web_pagos_tienda_coherente;
    alter table retail.pedido_web_pagos add constraint pedido_web_pagos_tienda_coherente check (origen <> 'tienda' or (
      medio in ('efectivo', 'yape', 'plin', 'transferencia') and proveedor is null and referencia_externa is null
      and registrado_por is not null
      and (estado in ('aprobado', 'anulado') or (estado in ('pendiente', 'rechazado') and medio <> 'efectivo'))));
  end if;
end
$pagos$;

comment on column retail.pedido_web_pagos.verificado_por is
  'Quién (líder) aprobó o rechazó un pago digital de la tienda que quedó por verificar. Vacío en un pago que nació aprobado.';
comment on column retail.pedido_web_pagos.verificado_en is
  'Cuándo se aprobó o rechazó un pago digital de la tienda que quedó por verificar.';

-- ---------- 2. Análisis: lo ya pedido que todavía no llegó ----------
CREATE OR REPLACE FUNCTION retail.fn_analisis_pedido_en_camino(p_ubicacion_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
declare
  c_producto_centinela constant uuid := '11111111-1111-4111-8111-111111111111';
begin
  if p_ubicacion_id is null then
    raise exception 'fn_analisis_pedido_en_camino: falta la tienda' using errcode = '22004';
  end if;
  if not retail.fn_tiene_acceso_retail() or not retail.fn_puede_analizar() then
    return null;
  end if;

  return (
    with lineas as (
      select i.id as linea_id,
             o.numero,
             o.ubicacion_destino_id as destino,
             (o.ubicacion_destino_id is null or u.tipo is distinct from 'tienda') as de_la_red,
             o.fecha_entrega_estimada as fecha,
             i.categoria_id,
             i.marca_id,
             i.cantidad,
             (select coalesce(sum(di.cantidad), 0)::integer
                from retail.despacho_items di
                join retail.despachos d on d.id = di.despacho_id
               where di.orden_compra_item_id = i.id
                 and d.estado in ('en_camino', 'abierto', 'cerrado')) as enviado
        from retail.orden_compra_items i
        join retail.ordenes_compra o on o.id = i.orden_compra_id
        left join retail.ubicaciones u on u.id = o.ubicacion_destino_id
       where o.estado = 'generada' and not exists (select 1 from retail.compra_papel_llegadas cpl where cpl.papel_id = o.papel_id) /* ADR-0636: ya llegó por una recepción unida */
         and retail.fn_categoria_entra_a_motores(i.categoria_id)
    ),
    partes as (
      select case when l.de_la_red then 'por_repartir' else 'orden' end as de,
             l.categoria_id, l.marca_id, l.fecha, l.numero,
             greatest(l.cantidad - l.enviado, 0) as cantidad
        from lineas l
       where l.de_la_red or l.destino = p_ubicacion_id
      union all
      select 'envio', l.categoria_id, l.marca_id, l.fecha, l.numero, di.cantidad
        from lineas l
        join retail.despacho_items di on di.orden_compra_item_id = l.linea_id
        join retail.despachos d on d.id = di.despacho_id
       where d.ubicacion_destino_id = p_ubicacion_id
         and d.estado in ('en_camino', 'abierto')
      union all
      select 'reposicion', l.categoria_id, l.marca_id, null::date, l.numero,
             greatest(x.cantidad - coalesce((select sum(r.cantidad) from retail.proveedor_deuda_resoluciones r where r.diferencia_id = x.id), 0), 0)
        from lineas l
        join retail.despacho_items di on di.orden_compra_item_id = l.linea_id
        join retail.despachos d on d.id = di.despacho_id
        join retail.despacho_diferencias_vigentes x on x.despacho_item_id = di.id
       where d.ubicacion_destino_id = p_ubicacion_id
         and d.estado = 'cerrado'
         and x.tipo = 'faltante'
         and x.causa in ('no_vino', 'devuelta')
      union all
      select 'taller', pr.categoria_id, null::uuid, p.fecha_entrega, p.numero, p.cantidad_plan
        from retail.producciones p
        join retail.productos pr on pr.id = p.producto_id
       where p.estado = 'en_proceso'
         and not p.es_muestra
         and not pr.es_prueba
         and pr.id <> c_producto_centinela
         and retail.fn_categoria_entra_a_motores(pr.categoria_id)
    ),
    agrupado as (
      select x.de, x.categoria_id, x.marca_id, x.fecha,
             sum(x.cantidad)::integer as cantidad,
             array_agg(distinct x.numero order by x.numero) as numeros
        from partes x
       where x.cantidad > 0
       group by x.de, x.categoria_id, x.marca_id, x.fecha
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'de', g.de,
             'categoria', c.nombre,
             'prefijo', c.prefijo,
             'marca', m.nombre,
             'cantidad', g.cantidad,
             'fecha', g.fecha,
             'numeros', to_jsonb(g.numeros))
           order by g.de, c.nombre, m.nombre nulls last, g.fecha nulls last), '[]'::jsonb)
      from agrupado g
      join retail.categorias c on c.id = g.categoria_id
      left join retail.marcas m on m.id = g.marca_id
  );
end;
$function$;

revoke all on function retail.fn_analisis_pedido_en_camino(uuid) from public, anon;
grant execute on function retail.fn_analisis_pedido_en_camino(uuid) to authenticated, service_role;
comment on function retail.fn_analisis_pedido_en_camino(uuid) is
  'ADR-0357 (Análisis, A4): lo YA PEDIDO y que todavía no llegó, por tipo y marca (orden, envio, reposicion, por_repartir, taller). Sin dinero. Puertas: fn_tiene_acceso_retail() y fn_puede_analizar(). Sin ellas, NULL. Solo lectura.';

-- ---------- 3. Movimientos ▸ Ingresos: con el valor de lo que entró ----------
CREATE OR REPLACE FUNCTION retail.fn_ingresos_por_modelo(p_ubicacion_id uuid, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
declare
  v_ini timestamptz;
  v_fin timestamptz;
  -- El costo por prenda es dinero: lo ve quien ve el dinero de compras, y la columna está cerrada para el resto (ADR-0183).
  v_ve_costo boolean := coalesce(retail.fn_puede_ver_dinero_de_compras(), false);
  v_resultado jsonb;
begin
  if p_ubicacion_id is null then
    raise exception 'Falta indicar la sede cuyos ingresos quieres ver' using errcode = 'P0001';
  end if;
  if not coalesce(retail.fn_ve_modulo('movimientos'), false) then
    raise exception 'Ver los ingresos necesita el módulo Movimientos en tu rol' using errcode = '42501';
  end if;
  if not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No tienes permiso para ver los ingresos de esa sede' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'El rango de fechas no es válido' using errcode = 'P0001';
  end if;
  if p_hasta - p_desde > 400 then
    raise exception 'Elige un período de hasta un año' using errcode = 'P0001';
  end if;
  -- La frontera es la medianoche DE LIMA, como el diario y Pérdidas.
  v_ini := (p_desde::timestamp at time zone 'America/Lima');
  v_fin := ((p_hasta + 1)::timestamp at time zone 'America/Lima');

  with e as (
    select va.producto_id, m.variante_id, m.motivo, m.cantidad, (m.created_at at time zone 'America/Lima')::date as dia
      from retail.movimientos m
      join retail.variantes va on va.id = m.variante_id
     where m.ubicacion_id = p_ubicacion_id
       and m.tipo = 'entrada'
       and m.motivo in ('carga_inicial', 'recepcion')
       and m.created_at >= v_ini
       and m.created_at < v_fin
  ),
  por_modelo as (
    select e.producto_id,
           sum(e.cantidad)::integer as unidades,
           coalesce(sum(e.cantidad) filter (where e.motivo = 'carga_inicial'), 0)::integer as de_stock_inicial,
           coalesce(sum(e.cantidad) filter (where e.motivo = 'recepcion'), 0)::integer as de_recepcion,
           min(e.dia) as primer_dia,
           max(e.dia) as ultimo_dia
      from e
     group by e.producto_id
  ),
  -- Lo que entró de cada color y talla: el detalle que se abre debajo de cada modelo.
  por_variante as (
    select e.producto_id, e.variante_id, sum(e.cantidad)::integer as unidades
      from e
     group by e.producto_id, e.variante_id
  ),
  -- El valor de lo que entró: unidades × costo de cada variante. Un costo en 0 es «sin costo cargado»: no suma, se cuenta aparte.
  valor as (
    select pv.producto_id,
           case when v_ve_costo then sum(pv.unidades * va.costo) filter (where va.costo > 0) end as costo_total,
           case when v_ve_costo then coalesce(sum(pv.unidades) filter (where coalesce(va.costo, 0) <= 0), 0)::integer end as prendas_sin_costo
      from por_variante pv
      join retail.variantes va on va.id = pv.variante_id
     group by pv.producto_id
  ),
  -- Precio y costo de las variantes que entraron (no de todas las del modelo): lo que se está recibiendo.
  vars as (
    select distinct e.producto_id, e.variante_id from e
  ),
  valores as (
    select v.producto_id,
           min(retail.fn_precio_en_sede(v.variante_id, p_ubicacion_id)) as precio_min,
           max(retail.fn_precio_en_sede(v.variante_id, p_ubicacion_id)) as precio_max,
           case when v_ve_costo then min(va.costo) filter (where va.costo > 0) end as costo_min,
           case when v_ve_costo then max(va.costo) filter (where va.costo > 0) end as costo_max
      from vars v
      join retail.variantes va on va.id = v.variante_id
     group by v.producto_id
  ),
  lista as (
    select pm.*, pr.referencia, pr.codigo, ca.nombre as categoria,
           va.precio_min, va.precio_max, va.costo_min, va.costo_max,
           vl.costo_total, vl.prendas_sin_costo,
           -- «Nuevo»: ningún ingreso antes del rango, en ninguna sede. Un traslado anulado o un ajuste no son un ingreso.
           not exists (
             select 1
               from retail.movimientos m2
               join retail.variantes v2 on v2.id = m2.variante_id
              where v2.producto_id = pm.producto_id
                and m2.tipo = 'entrada'
                and m2.motivo in ('carga_inicial', 'recepcion')
                and m2.created_at < v_ini
           ) as es_nuevo
      from por_modelo pm
      join retail.productos pr on pr.id = pm.producto_id
      left join retail.categorias ca on ca.id = pr.categoria_id
      left join valores va on va.producto_id = pm.producto_id
      left join valor vl on vl.producto_id = pm.producto_id
  )
  select jsonb_build_object(
           'desde', p_desde,
           'hasta', p_hasta,
           've_costo', v_ve_costo,
           'modelos', coalesce((
             select jsonb_agg(
                      jsonb_build_object(
                        'producto_id', l.producto_id,
                        'referencia', l.referencia,
                        'codigo', l.codigo,
                        'categoria', l.categoria,
                        'unidades', l.unidades,
                        'de_stock_inicial', l.de_stock_inicial,
                        'de_recepcion', l.de_recepcion,
                        'primer_dia', l.primer_dia,
                        'ultimo_dia', l.ultimo_dia,
                        'variantes', coalesce((
                          select jsonb_agg(
                                   jsonb_build_object(
                                     'variante_id', pv.variante_id,
                                     'color', co.nombre,
                                     'color_hex', co.hex,
                                     'talla', ta.valor,
                                     'unidades', pv.unidades
                                   )
                                   order by co.nombre, ta.valor, pv.variante_id
                                 )
                            from por_variante pv
                            join retail.variantes vv on vv.id = pv.variante_id
                            left join retail.colores co on co.codigo = vv.color_codigo
                            left join retail.tallas ta on ta.id = vv.talla_id
                           where pv.producto_id = l.producto_id
                        ), '[]'::jsonb),
                        'es_nuevo', l.es_nuevo,
                        'precio_min', l.precio_min,
                        'precio_max', l.precio_max,
                        'costo_min', l.costo_min,
                        'costo_max', l.costo_max,
                        'costo_total', l.costo_total,
                        'prendas_sin_costo', l.prendas_sin_costo
                      )
                      order by l.unidades desc, l.referencia, l.producto_id
                    )
               from lista l
           ), '[]'::jsonb),
           'totales', jsonb_build_object(
             'modelos', (select count(*) from lista),
             'unidades', coalesce((select sum(unidades) from lista), 0),
             'de_stock_inicial', coalesce((select sum(de_stock_inicial) from lista), 0),
             'de_recepcion', coalesce((select sum(de_recepcion) from lista), 0),
             'nuevos', (select count(*) from lista where es_nuevo),
             -- Dinero: null sin permiso, y null si ninguna prenda del período tiene costo.
             'costo_total', case when v_ve_costo then (select sum(costo_total) from lista) end,
             'prendas_sin_costo', case when v_ve_costo then coalesce((select sum(prendas_sin_costo) from lista), 0) end
           )
         )
    into v_resultado;

  return v_resultado;
end;
$function$;

revoke all on function retail.fn_ingresos_por_modelo(uuid, date, date) from public, anon;
grant execute on function retail.fn_ingresos_por_modelo(uuid, date, date) to authenticated;
comment on function retail.fn_ingresos_por_modelo(uuid, date, date) is
  'Qué prendas entraron a una sede entre dos fechas (hora de Lima), una línea por modelo: stock inicial y mercadería recibida, sumados. Solo lectura; no resta ajustes posteriores. Pestaña «Ingresos» de Movimientos.';

-- ---------- 4. Cerrar una orden con el motivo del costo atípico: la versión pegada ----------
CREATE OR REPLACE FUNCTION retail.cerrar_produccion_con_motivo(p_produccion_id uuid, p_buenas jsonb, p_costo_tela numeric, p_costo_avios numeric, p_costo_maquila numeric, p_confirma_costo_atipico boolean DEFAULT false, p_motivo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'retail', 'public', 'extensions'
AS $function$
declare
  v_antes text;
  v_despues text;
  v_numero integer;
  v_sede uuid;
begin
  v_antes := (select pr.nota from retail.producciones pr where pr.id = p_produccion_id);
  -- El motivo vive solo en esta transacción (`true`): no se queda pegado a la conexión.
  perform set_config('retail.motivo_costo_atipico', coalesce(btrim(p_motivo), ''), true);
  perform retail.cerrar_produccion(p_produccion_id, p_buenas, p_costo_tela, p_costo_avios, p_costo_maquila, coalesce(p_confirma_costo_atipico, false));
  perform set_config('retail.motivo_costo_atipico', '', true);

  -- Si esta llamada dejó una constancia nueva en la nota, queda también en Actividad. Anotar nunca frena el cierre.
  v_despues := (select pr.nota from retail.producciones pr where pr.id = p_produccion_id);
  if v_despues is distinct from v_antes and v_despues like '%Costo atípico confirmado por%' then
    begin
      v_numero := (select pr.numero from retail.producciones pr where pr.id = p_produccion_id);
      v_sede := (select pr.ubicacion_id from retail.producciones pr where pr.id = p_produccion_id);
      perform retail.fn_actividad_anotar(
        'produccion', 'costo_atipico_confirmado',
        retail.fn_produccion_numero_texto(v_numero) || ': costo atípico confirmado — «' || btrim(p_motivo) || '»',
        retail.fn_actor_persona_id(true), retail.fn_actividad_terminal_ahora(), v_sede, null,
        'producciones', p_produccion_id::text, now(),
        jsonb_build_object('produccion_id', p_produccion_id, 'orden', retail.fn_produccion_numero_texto(v_numero), 'motivo', btrim(p_motivo)), 'vivo');
    exception when others then
      raise warning 'actividad: no se anotó el costo atípico confirmado de la orden % (%)', p_produccion_id, sqlerrm;
    end;
  end if;
end;
$function$;

revoke all on function retail.cerrar_produccion_con_motivo(uuid, jsonb, numeric, numeric, numeric, boolean, text) from public, anon;
grant execute on function retail.cerrar_produccion_con_motivo(uuid, jsonb, numeric, numeric, numeric, boolean, text) to authenticated;

notify pgrst, 'reload schema';
