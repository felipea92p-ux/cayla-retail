-- ADR-0721 · Compras por bolsa, actividad 3: mandar los fardos.
--
-- «Mandar a la tienda» (la hoja que la compradora ya conoce: un envío por tienda, con su código para avisar) lleva ahora también las bolsas
-- que todavía no salen. El fardo es el envío de siempre; cada bolsa queda ligada a él (`compra_bolsas.despacho_id`).
--
-- Mientras no llegue la franja de bolsas al contador de Recibir (ADR-0721, paso 2), un fardo que solo lleva bolsas nace marcado «sin aviso»
-- (`despachos_sin_aviso`): la tienda lo abre y lo cuenta exactamente como hoy cuenta un envío sin aviso, y ya no tiene que esperar a que llegue
-- para verlo. Un fardo que además lleva líneas de compras anotadas prenda por prenda (las de antes del cambio) sale como un envío con aviso de
-- siempre y sus bolsas se cuentan como lo que no venía en la guía.
--
-- También: «lo que falta mandar» de Mis compras cuenta las bolsas (una fila por bolsa, con su número), el resumen del envío que sale suma sus
-- prendas, y «Mis envíos» reconoce un fardo de bolsas como de la compradora.
--
-- Partes: la 1 reemplaza la función de mandar (entera, con su firma de siempre); la 2 parcha las lecturas con reemplazos anclados. Sin políticas.

-- ===== PARTE 1 · Mandar a la tienda lleva las bolsas =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function retail.mandar_compras_a_tienda(p_destino_id uuid, p_bultos integer, p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_lineas jsonb;
  v_resultado jsonb;
  v_existente uuid;
  v_despacho uuid;
  v_bolsas uuid[];
  v_proveedores uuid[];
begin
  if retail.fn_ve_modulo('ordenes_compra') is not true then
    raise exception 'Mandar a la tienda necesita el módulo «Mi plata para compras» en tu rol' using errcode = '42501', hint = 'ordenes_compra_sin_modulo';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién manda el fardo' using errcode = '42501', hint = 'responsable_requerido';
  end if;
  if p_token is null then
    raise exception 'Falta la marca del envío: vuelve a abrir la pantalla' using errcode = 'P0001', hint = 'compra_mandar_sin_token';
  end if;
  if p_bultos is null or p_bultos < 1 or p_bultos > 99 then
    raise exception 'Di cuántos fardos mandas: de 1 a 99' using errcode = 'P0001', hint = 'compra_mandar_bultos';
  end if;

  -- Un envío a la vez por compradora (dos toques en dos tiendas se ponen en fila), y el mismo envío repetido devuelve lo que ya salió:
  -- las líneas de hoy ya no serían las mismas (ya salieron), así que se reconoce por su marca antes de volver a armarlas.
  perform pg_advisory_xact_lock(hashtextextended('compra_mandar:' || v_actor::text, 0));
  v_existente := (select d.id from retail.despachos d where d.token_cliente = p_token);
  if v_existente is not null then
    if (select d.despachado_por from retail.despachos d where d.id = v_existente) <> v_actor then
      raise exception 'Ese envío ya se guardó con otros datos: recarga la pantalla' using errcode = 'P0001', hint = 'envio_otro_envio';
    end if;
    return retail.fn_envio_resultado(v_existente) || jsonb_build_object('bultos', (select d.bultos from retail.despachos d where d.id = v_existente));
  end if;

  -- Todo lo que compró para esa tienda y todavía no salió: las líneas de las compras anotadas prenda por prenda...
  v_lineas := (
    select jsonb_agg(jsonb_build_object('orden_compra_item_id', x.id, 'cantidad', x.queda) order by x.numero, x.posicion)
      from (select i.id, o.numero, i.posicion, retail.fn_compra_item_por_mandar(i.id) as queda
              from retail.compra_papeles p
              join retail.ordenes_compra o on o.papel_id = p.id
              join retail.orden_compra_items i on i.orden_compra_id = o.id
             where p.persona_id = v_actor and p.estado <> 'anulado' and o.estado = 'generada' and o.ubicacion_destino_id = p_destino_id) x
     where x.queda > 0);
  -- ...y las bolsas que todavía no salen (ADR-0721). Se toman con candado: dos envíos no se llevan la misma bolsa.
  v_bolsas := array(
    select b.id
      from retail.compra_bolsas b
      join retail.compra_papeles p on p.id = b.papel_id
     where p.persona_id = v_actor and p.estado <> 'anulado' and b.estado = 'vigente' and b.despacho_id is null
       and b.ubicacion_destino_id = p_destino_id
     order by b.sticker
       for update of b);
  if v_lineas is null and cardinality(v_bolsas) = 0 then
    raise exception 'Ya mandaste todo lo que compraste para esa tienda' using errcode = 'P0001', hint = 'compra_mandar_nada';
  end if;

  if v_lineas is not null then
    v_resultado := retail.crear_envio(p_destino_id, v_lineas, null, null, p_token);
    v_despacho := (v_resultado ->> 'despacho_id')::uuid;
  else
    -- Solo bolsas: el envío nace marcado «sin aviso», así Recibir lo cuenta como hoy cuenta uno sin aviso (el proveedor se elige por marca al
    -- cerrar) mientras no llega la franja de bolsas al contador (ADR-0721, paso 2). Si todas las bolsas son de un proveedor, ya va puesto.
    if not exists (select 1 from retail.ubicaciones u where u.id = p_destino_id and u.tipo in ('tienda', 'almacen') and u.activo) then
      raise exception 'Elige una sede activa a la que enviar' using errcode = 'P0001', hint = 'envio_sede';
    end if;
    v_proveedores := array(select distinct p.proveedor_id from retail.compra_bolsas b join retail.compra_papeles p on p.id = b.papel_id where b.id = any (v_bolsas));
    insert into retail.despachos (ubicacion_destino_id, despachado_por, token_cliente)
    values (p_destino_id, v_actor, p_token)
    returning id into v_despacho;
    insert into retail.despachos_sin_aviso (despacho_id, proveedor_id, creado_por)
    values (v_despacho, case when cardinality(v_proveedores) = 1 then v_proveedores[1] end, v_actor);
  end if;

  update retail.compra_bolsas b set despacho_id = v_despacho where b.id = any (v_bolsas);
  update retail.despachos set bultos = p_bultos where id = v_despacho;
  return retail.fn_envio_resultado(v_despacho) || jsonb_build_object('bultos', p_bultos);
end $$;
comment on function retail.mandar_compras_a_tienda(uuid, integer, uuid) is
  'ADR-0480 y ADR-0721: arma el envío (el fardo) de la compradora a una tienda con todo lo que falta mandar: las líneas de las compras de antes y las bolsas por salir. Si solo lleva bolsas, nace «sin aviso» para que Recibir lo cuente como hoy.';

-- ===== PARTE 2 · Las lecturas cuentan las bolsas =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function pg_temp.reemplazar(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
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
  if v_n <> p_veces then
    raise exception '% cambió desde que se escribió esta migración: se esperaban % apariciones de «%» y hay %. Regenera el reemplazo desde su definición real.',
      p_firma, p_veces, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- «Lo que falta mandar» de Mis compras: también las bolsas por salir.
select pg_temp.reemplazar('retail.fn_mi_plata_compras()',
$v$          select o.ubicacion_destino_id as tienda_id, u.nombre as tienda, sum(x.queda)::integer as unidades,
                 jsonb_agg(jsonb_build_object('papel_id', p.id, 'proveedor', pr.nombre, 'nombre', coalesce(nullif(btrim(i.descripcion), ''), cat.nombre),
                                              'cantidad', x.queda) order by p.created_at, i.posicion) as compras
            from retail.compra_papeles p
            join retail.proveedores pr on pr.id = p.proveedor_id
            join retail.ordenes_compra o on o.papel_id = p.id
            join retail.ubicaciones u on u.id = o.ubicacion_destino_id
            join retail.orden_compra_items i on i.orden_compra_id = o.id
            left join retail.categorias cat on cat.id = i.categoria_id /* ADR-0660 */
            cross join lateral (select retail.fn_compra_item_por_mandar(i.id) as queda) x
           where p.persona_id = v_persona and p.estado <> 'anulado' and o.estado = 'generada' and x.queda > 0
           group by o.ubicacion_destino_id, u.nombre) t), '[]'::jsonb),$v$,
$v$          -- ADR-0721: lo que falta mandar son también las bolsas que todavía no salen (una fila por bolsa, con su número).
          select z.tienda_id, z.tienda, sum(z.cantidad)::integer as unidades, jsonb_agg(z.item order by z.o1, z.o2) as compras
            from (
              select o.ubicacion_destino_id as tienda_id, u.nombre as tienda, x.queda as cantidad, p.created_at as o1, i.posicion as o2,
                     jsonb_build_object('papel_id', p.id, 'proveedor', pr.nombre, 'nombre', coalesce(nullif(btrim(i.descripcion), ''), cat.nombre),
                                        'cantidad', x.queda) as item
                from retail.compra_papeles p
                join retail.proveedores pr on pr.id = p.proveedor_id
                join retail.ordenes_compra o on o.papel_id = p.id
                join retail.ubicaciones u on u.id = o.ubicacion_destino_id
                join retail.orden_compra_items i on i.orden_compra_id = o.id
                left join retail.categorias cat on cat.id = i.categoria_id /* ADR-0660 */
                cross join lateral (select retail.fn_compra_item_por_mandar(i.id) as queda) x
               where p.persona_id = v_persona and p.estado <> 'anulado' and o.estado = 'generada' and x.queda > 0
              union all
              select b.ubicacion_destino_id, u.nombre, b.prendas, p.created_at, b.sticker,
                     jsonb_build_object('papel_id', p.id, 'proveedor', pr.nombre, 'nombre', 'Bolsa ' || lpad(b.sticker::text, greatest(4, length(b.sticker::text)), '0'),
                                        'cantidad', b.prendas, 'bolsa', lpad(b.sticker::text, greatest(4, length(b.sticker::text)), '0'))
                from retail.compra_bolsas b
                join retail.compra_papeles p on p.id = b.papel_id
                join retail.proveedores pr on pr.id = p.proveedor_id
                join retail.ubicaciones u on u.id = b.ubicacion_destino_id
               where p.persona_id = v_persona and p.estado <> 'anulado' and b.estado = 'vigente' and b.despacho_id is null
            ) z
           group by z.tienda_id, z.tienda) t), '[]'::jsonb),$v$, 1);

-- El resumen del envío que sale: sus prendas suman las de sus bolsas.
select pg_temp.reemplazar('retail.fn_envio_resultado(uuid)',
$v$           'unidades', (select coalesce(sum(di.cantidad), 0)::integer from retail.despacho_items di where di.despacho_id = d.id),$v$,
$v$           'unidades', (select coalesce(sum(di.cantidad), 0)::integer from retail.despacho_items di where di.despacho_id = d.id)
                       + (select coalesce(sum(b.prendas), 0)::integer from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente'),$v$, 1);

-- «Mis envíos»: las prendas y las bolsas del fardo, y el fardo de bolsas es de la compradora.
select pg_temp.reemplazar('retail.fn_mis_envios()',
$v$                 'unidades', (select coalesce(sum(di.cantidad), 0)::integer from retail.despacho_items di where di.despacho_id = d.id),$v$,
$v$                 'unidades', (select coalesce(sum(di.cantidad), 0)::integer from retail.despacho_items di where di.despacho_id = d.id)
                             + (select coalesce(sum(b.prendas), 0)::integer from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente'),$v$, 1);
select pg_temp.reemplazar('retail.fn_mis_envios()',
$v$                 'lineas', coalesce((
                   select jsonb_agg(jsonb_build_object('nombre', coalesce(di.descripcion, c.nombre), 'cantidad', di.cantidad) order by i.posicion)
                     from retail.despacho_items di
                     join retail.orden_compra_items i on i.id = di.orden_compra_item_id
                     left join retail.categorias c on c.id = di.categoria_id /* ADR-0660 */
                    where di.despacho_id = d.id), '[]'::jsonb)$v$,
$v$                 'lineas', coalesce((
                   select jsonb_agg(jsonb_build_object('nombre', coalesce(di.descripcion, c.nombre), 'cantidad', di.cantidad) order by i.posicion)
                     from retail.despacho_items di
                     join retail.orden_compra_items i on i.id = di.orden_compra_item_id
                     left join retail.categorias c on c.id = di.categoria_id /* ADR-0660 */
                    where di.despacho_id = d.id), '[]'::jsonb)
                   -- ADR-0721: cada bolsa del fardo, con su número.
                   || coalesce((select jsonb_agg(jsonb_build_object('nombre', 'Bolsa ' || lpad(b.sticker::text, greatest(4, length(b.sticker::text)), '0'), 'cantidad', b.prendas) order by b.sticker)
                                  from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente'), '[]'::jsonb)$v$, 1);
select pg_temp.reemplazar('retail.fn_mis_envios()',
$v$              from retail.despacho_items di
              join retail.orden_compra_items i on i.id = di.orden_compra_item_id
              join retail.ordenes_compra o on o.id = i.orden_compra_id
              join retail.compra_papeles p on p.id = o.papel_id
              left join retail.compra_rondas r on r.id = p.ronda_id
             where di.despacho_id = d.id
            having count(*) > 0) ro on true$v$,
$v$              -- ADR-0721: el envío es de la compradora por sus líneas o por sus bolsas.
              from (select o.papel_id
                      from retail.despacho_items di
                      join retail.orden_compra_items i on i.id = di.orden_compra_item_id
                      join retail.ordenes_compra o on o.id = i.orden_compra_id
                     where di.despacho_id = d.id
                    union all
                    select b.papel_id from retail.compra_bolsas b where b.despacho_id = d.id and b.estado = 'vigente') dp
              join retail.compra_papeles p on p.id = dp.papel_id
              left join retail.compra_rondas r on r.id = p.ronda_id
            having count(*) > 0) ro on true$v$, 1);
