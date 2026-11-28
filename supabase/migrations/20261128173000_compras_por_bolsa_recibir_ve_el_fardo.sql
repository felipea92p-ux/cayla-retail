-- ADR-0721 · Compras por bolsa, actividad 4: la tienda ve lo que viene.
--
-- La lista de Recibir (`fn_envios_por_recibir`) dice de cada fardo cuántas bolsas trae, sus números, sus prendas, sus proveedores y sus marcas:
-- un fardo de bolsas sale como una fila más, igual a las de hoy («Kero · ENV-000070 · 2 bolsas»), con sus prendas, y no como «llegó sin aviso».
-- Un reemplazo anclado, re-pegable; sin políticas.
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

select pg_temp.reemplazar('retail.fn_envios_por_recibir(uuid)',
$v$             'unidades', t.unidades,$v$,
$v$             'unidades', t.unidades + bo.prendas,
             -- ADR-0721: cuántas bolsas trae el fardo y sus números.
             'bolsas', bo.bolsas,
             'stickers', to_jsonb(bo.stickers),$v$, 1);
select pg_temp.reemplazar('retail.fn_envios_por_recibir(uuid)',
$v$             'proveedores', to_jsonb(t.proveedores),$v$,
$v$             'proveedores', to_jsonb(array(select distinct x from unnest(coalesce(t.proveedores, '{}'::text[]) || coalesce(bo.proveedores, '{}'::text[])) x where x is not null)),$v$, 1);
select pg_temp.reemplazar('retail.fn_envios_por_recibir(uuid)',
$v$             'marcas', to_jsonb(coalesce(t.marcas, '{}'::text[])),$v$,
$v$             'marcas', to_jsonb(array(select distinct x from unnest(coalesce(t.marcas, '{}'::text[]) || coalesce(bo.marcas, '{}'::text[])) x where x is not null)),$v$, 1);
select pg_temp.reemplazar('retail.fn_envios_por_recibir(uuid)',
$v$     ) t
     where d.ubicacion_destino_id = p_ubicacion_id$v$,
$v$     ) t
     -- ADR-0721: las bolsas del fardo (de compras apuntadas por bolsa): sus prendas, proveedores y marcas.
     cross join lateral (
       select count(*)::integer as bolsas,
              coalesce(sum(b.prendas), 0)::integer as prendas,
              array_agg(lpad(b.sticker::text, greatest(4, length(b.sticker::text)), '0') order by b.sticker) as stickers,
              array_agg(distinct pr.nombre) as proveedores,
              array_agg(distinct m.nombre) filter (where m.nombre is not null) as marcas
         from retail.compra_bolsas b
         join retail.compra_papeles p on p.id = b.papel_id
         join retail.proveedores pr on pr.id = p.proveedor_id
         left join retail.marcas m on m.id = b.marca_id
        where b.despacho_id = d.id and b.estado = 'vigente'
     ) bo
     where d.ubicacion_destino_id = p_ubicacion_id$v$, 1);
