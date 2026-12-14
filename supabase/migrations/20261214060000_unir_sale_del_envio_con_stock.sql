-- ============================================================================
-- 20261214060000 — Unir (o dar por llegada) una compra cuyo envío ya metió stock de OTRA compra (ADR-0743, sigue a ADR-0636)
--
-- EL PROBLEMA PRIMERO. Varias compras de Trujillo viajan juntas en un envío (ENV-000017, nueve compras de ocho proveedores). Ese envío recibió
-- las 12 prendas de UNA sola (OC-000031) y por eso `unir_recepcion_con_compra` y `dar_compras_por_llegadas` rechazaban las otras ocho con
-- `union_envio_ya_recibido`, aunque varias ya estaban en la tienda por «¿Llegó algo sin aviso?». Si la tienda las recibe por ENV-000017,
-- entran dos veces.
--
-- LA DECISIÓN. Lo que frena la unión es lo que entró de ESA compra, no de cualquiera:
--   · sus líneas con algo recibido, o prendas de más de su mismo proveedor en ese envío;
--   · un envío ya cerrado (lo no llegado quedó anotado como faltante o deuda: eso no se toca);
--   · anotaciones en sus líneas (una tanda llevada al stock y deshecha, una observación, un pendiente, una diferencia, una bolsa).
-- Y como un envío con stock no se puede anular, de él SALEN las líneas de la compra: se copian a `despacho_items_sacados` (con su conteo) y
-- después se borran. Las prendas de más de su proveedor que solo estaban contadas quedan en 0 (también copiadas). Lo recibido, los movimientos,
-- el stock, los costos y las líneas de las otras compras no se tocan. Sin stock en el envío, todo sigue como antes (se anula y nace otro).
--
-- QUÉ CAMBIA (dos funciones nuevas y reemplazos anclados, sin comentarios en las anclas: en producción `dar_compras_por_llegadas` está sin ellos)
--   `fn_union_envio_motivo`       → NUEVA: por qué no se puede sacar una compra de un envío ('cerrado', 'recibido', 'con_historia' o nada).
--   `fn_compra_sacar_de_envio`    → NUEVA: copia y saca las líneas de una compra de un envío con stock. La única que puede borrarlas.
--   `fn_despacho_items_al_entrar` y `fn_despacho_conteos_fija` → dejan borrar SOLO con la marca de la transacción y la copia ya hecha.
--   `unir_recepcion_con_compra`, `dar_compras_por_llegadas`, `fn_uniones_posibles` → usan la regla nueva.
--
-- PRODUCCIÓN. DOS PARTES, por separado y en orden (ADR-0195): PARTE 1 (la tabla nueva: sin políticas, solo la leen funciones
--   `security definer`) y PARTE 2 (funciones). Las dos se pueden pegar dos veces. Va DESPUÉS de 20261213182000 (ya en producción). Un reemplazo
--   cuyo texto no aparezca exactamente una vez aborta sin cambiar nada. Comprobado el 2026-12-14 contra producción: las siete anclas aparecen una vez.
-- VERIFICACIÓN (solo lectura): select to_regclass('retail.despacho_items_sacados') is not null,
--   position('fn_union_envio_motivo' in pg_get_functiondef('retail.unir_recepcion_con_compra(uuid,uuid,uuid)'::regprocedure)) > 0;
-- CÓMO SE DESHACE: mientras `despacho_items_sacados` tenga 0 filas, volver a la regla anterior es pegar los mismos reemplazos al revés y borrar
--   las dos funciones nuevas. Con filas, las líneas ya salieron: su copia está en la tabla.
-- ============================================================================

-- ===== PARTE 1 · la tabla de lo que se saca =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create table if not exists retail.despacho_items_sacados (
  id uuid primary key default gen_random_uuid(),
  despacho_id uuid not null references retail.despachos (id),
  -- La compra por la que se sacó: unida a su recepción «sin aviso» o dada por llegada.
  papel_id uuid not null references retail.compra_papeles (id),
  -- Una línea que salió (ya no existe en `despacho_items`, por eso sin FK) o una prenda de más que quedó contada en 0.
  despacho_item_id uuid,
  extra_posicion integer,
  linea jsonb,
  conteo jsonb,
  contadas integer not null default 0 check (contadas >= 0),
  sacada_por uuid not null references public.personas (id),
  sacada_en timestamptz not null default now(),
  constraint despacho_items_sacados_linea_o_extra check (
    (despacho_item_id is not null and linea is not null and extra_posicion is null)
    or (despacho_item_id is null and linea is null and extra_posicion is not null and conteo is not null))
);
create unique index if not exists despacho_items_sacados_linea on retail.despacho_items_sacados (despacho_item_id)
  where despacho_item_id is not null;
create index if not exists despacho_items_sacados_despacho on retail.despacho_items_sacados (despacho_id);
alter table retail.despacho_items_sacados enable row level security;
revoke all on retail.despacho_items_sacados from public, anon, authenticated;
comment on table retail.despacho_items_sacados is
  'ADR-0743: copia de las líneas (y prendas de más contadas) que salieron de un envío con stock de otra compra, al unir o dar por llegada la suya. No se cambia ni se borra. La escribe solo fn_compra_sacar_de_envio.';

create or replace function retail.fn_despacho_items_sacados_fija()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'Lo que se sacó de un envío no se cambia ni se borra.' using errcode = 'P0001', hint = 'sacado_inmutable';
end $$;
create or replace trigger despacho_items_sacados_fija before update or delete on retail.despacho_items_sacados
  for each row execute function retail.fn_despacho_items_sacados_fija();
revoke all on function retail.fn_despacho_items_sacados_fija() from public, anon, authenticated;

-- ===== PARTE 2 · funciones =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- ---------- 1. La regla: por qué una compra no puede salir de un envío ----------
create or replace function retail.fn_union_envio_motivo(p_despacho_id uuid, p_papel_id uuid)
returns text
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  with lineas as (
    select di.id
      from retail.despacho_items di
      join retail.orden_compra_items i on i.id = di.orden_compra_item_id
      join retail.ordenes_compra o on o.id = i.orden_compra_id
     where di.despacho_id = p_despacho_id and o.papel_id = p_papel_id
  )
  select case
           when d.estado = 'cerrado' then 'cerrado'
           -- Sin nada en el stock, el envío entero se anula (como hasta hoy): no hay nada que frenar.
           when not exists (select 1 from retail.despacho_recibidos r where r.despacho_id = d.id) then null
           when exists (select 1 from retail.despacho_recibidos r
                         where r.despacho_id = d.id and r.despacho_item_id in (select l.id from lineas l))
             or exists (select 1 from retail.despacho_recibidos r
                         where r.despacho_id = d.id and r.despacho_item_id is null
                           and r.proveedor_id in (select o.proveedor_id from retail.ordenes_compra o where o.papel_id = p_papel_id))
             then 'recibido'
           when exists (select 1 from retail.despacho_salidas x where x.despacho_item_id in (select l.id from lineas l))
             or exists (select 1 from retail.despacho_observaciones x where x.despacho_item_id in (select l.id from lineas l))
             or exists (select 1 from retail.despacho_pendientes x where x.despacho_item_id in (select l.id from lineas l))
             -- La tabla entera y no solo las vigentes (alias «dd» a propósito): una diferencia anulada al reabrir sigue apuntando a la línea.
             or exists (select 1 from retail.despacho_diferencias dd where dd.despacho_item_id in (select l.id from lineas l))
             or exists (select 1 from retail.despacho_separaciones x where x.despacho_item_id in (select l.id from lineas l))
             or exists (select 1 from retail.compra_bolsas b where b.despacho_id = d.id and b.papel_id = p_papel_id and b.estado = 'vigente')
             then 'con_historia'
         end
    from retail.despachos d
   where d.id = p_despacho_id
$$;
comment on function retail.fn_union_envio_motivo(uuid, uuid) is
  'ADR-0743: por qué una compra (papel) no puede salir de un envío: cerrado, recibido (algo de ESA compra) o con_historia. NULL si puede.';
revoke all on function retail.fn_union_envio_motivo(uuid, uuid) from public, anon, authenticated;

-- ---------- 2. Sacar las líneas de una compra de un envío con stock ----------
create or replace function retail.fn_compra_sacar_de_envio(p_despacho_id uuid, p_papel_id uuid, p_actor uuid, p_por text)
returns integer
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_lineas uuid[];
  v_proveedores uuid[];
  v_nombres text;
begin
  v_lineas := array(
    select di.id
      from retail.despacho_items di
      join retail.orden_compra_items i on i.id = di.orden_compra_item_id
      join retail.ordenes_compra o on o.id = i.orden_compra_id
     where di.despacho_id = p_despacho_id and o.papel_id = p_papel_id
     order by di.id);
  if cardinality(v_lineas) = 0 then
    return 0;
  end if;
  v_proveedores := array(select distinct o.proveedor_id from retail.ordenes_compra o
                          where o.papel_id = p_papel_id and o.proveedor_id is not null);

  -- Primero la copia: sin ella, las guardas no dejan borrar.
  insert into retail.despacho_items_sacados (despacho_id, papel_id, despacho_item_id, linea, conteo, contadas, sacada_por)
  select p_despacho_id, p_papel_id, di.id, to_jsonb(di), to_jsonb(k), coalesce(k.contadas, 0), p_actor
    from retail.despacho_items di
    left join retail.despacho_conteos k on k.despacho_id = di.despacho_id and k.despacho_item_id = di.id
   where di.id = any (v_lineas);
  -- Prendas de más de su proveedor contadas y sin recibir: pueden ser las mismas que ya entraron por otra vía. Quedan en 0.
  insert into retail.despacho_items_sacados (despacho_id, papel_id, extra_posicion, conteo, contadas, sacada_por)
  select p_despacho_id, p_papel_id, k.extra_posicion, to_jsonb(k), k.contadas, p_actor
    from retail.despacho_conteos k
   where k.despacho_id = p_despacho_id and k.extra_posicion is not null and k.contadas > 0 and k.proveedor_id = any (v_proveedores);
  update retail.despacho_conteos k
     set contadas = 0, separado = '{"prendas": [], "nuevas": []}'::jsonb, version = k.version + 1
   where k.despacho_id = p_despacho_id and k.extra_posicion is not null and k.contadas > 0 and k.proveedor_id = any (v_proveedores);

  perform set_config('retail.union_sacando', 'si', true);
  delete from retail.despacho_conteos k where k.despacho_id = p_despacho_id and k.despacho_item_id = any (v_lineas);
  delete from retail.despacho_items di where di.id = any (v_lineas);
  perform set_config('retail.union_sacando', '', true);

  -- Que la tienda vea por qué el envío trae menos (y que una pantalla abierta recargue: cambia la versión).
  v_nombres := (select string_agg(pr.nombre, ', ' order by pr.nombre) from retail.proveedores pr where pr.id = any (v_proveedores));
  update retail.despachos d
     set nota = left(concat_ws('. ', rtrim(d.nota, '. '), 'Sin la compra de ' || coalesce(v_nombres, 'un proveedor') || ', que ' || p_por), 500)
   where d.id = p_despacho_id;

  return coalesce((select sum(s.contadas) from retail.despacho_items_sacados s
                    where s.despacho_id = p_despacho_id and s.papel_id = p_papel_id), 0)::integer;
end $$;
comment on function retail.fn_compra_sacar_de_envio(uuid, uuid, uuid, text) is
  'ADR-0743: saca de un envío con stock las líneas de una compra (copiadas en despacho_items_sacados). Devuelve las prendas contadas que se descartaron. La llaman solo unir_recepcion_con_compra y dar_compras_por_llegadas, después de fn_union_envio_motivo.';
revoke all on function retail.fn_compra_sacar_de_envio(uuid, uuid, uuid, text) from public, anon, authenticated;

create or replace function pg_temp.reemplazar_743(p_firma text, p_viejo text, p_nuevo text)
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
    raise exception '% cambió desde el 2026-12-14 (el ancla aparece % veces): no se reemplaza. Regenera esta migración desde su definición real.', p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ---------- 3. Las guardas: borrar solo con la marca y la copia hecha ----------
select pg_temp.reemplazar_743('retail.fn_despacho_items_al_entrar()',
  $v$  if tg_op = 'DELETE' then
    raise exception 'Una línea de un envío no se borra: se anula el envío' using errcode = '42501', hint = 'envio_no_se_borra';
  end if;$v$,
  $n$  if tg_op = 'DELETE' and coalesce(current_setting('retail.union_sacando', true), '') = 'si'
     and exists (select 1 from retail.despacho_items_sacados s where s.despacho_item_id = old.id)
     and not exists (select 1 from retail.despacho_recibidos r where r.despacho_item_id = old.id) then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Una línea de un envío no se borra: se anula el envío' using errcode = '42501', hint = 'envio_no_se_borra';
  end if;$n$);

select pg_temp.reemplazar_743('retail.fn_despacho_conteos_fija()',
  $v$  if tg_op = 'DELETE' then
    raise exception 'Lo contado de un envío no se borra: se corrige, o se deja en 0' using errcode = '42501', hint = 'conteo_inmutable';
  end if;$v$,
  $n$  if tg_op = 'DELETE' and coalesce(current_setting('retail.union_sacando', true), '') = 'si'
     and exists (select 1 from retail.despacho_items_sacados s where s.despacho_item_id = old.despacho_item_id) then
    return old;
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Lo contado de un envío no se borra: se corrige, o se deja en 0' using errcode = '42501', hint = 'conteo_inmutable';
  end if;$n$);

-- ---------- 4. Unir ----------
select pg_temp.reemplazar_743('retail.unir_recepcion_con_compra(uuid,uuid,uuid)',
  $v$  v_descartadas integer := 0; -- conteos_descartados$v$,
  $n$  v_descartadas integer := 0; -- conteos_descartados
  v_motivo_envio text;
  v_ajustados uuid[] := '{}';$n$);
select pg_temp.reemplazar_743('retail.unir_recepcion_con_compra(uuid,uuid,uuid)',
  $v$    if v_propio.estado = 'cerrado' or exists (select 1 from retail.despacho_recibidos r where r.despacho_id = v_propio.id) then
      raise exception 'El envío de esa compra (%) ya se recibió: no se une; revísalo con Compras', retail.fn_envio_numero_texto(v_propio.numero)
        using errcode = 'P0001', hint = 'union_envio_ya_recibido';
    end if;$v$,
  $n$    -- ADR-0743: frena solo lo que entró de ESTA compra, un envío ya cerrado o anotaciones en sus líneas.
    v_motivo_envio := retail.fn_union_envio_motivo(v_propio.id, p_papel_id);
    if v_motivo_envio = 'con_historia' then
      raise exception 'Las prendas de esa compra en el envío % ya tienen anotaciones: no se une sola; revísalo con Compras', retail.fn_envio_numero_texto(v_propio.numero)
        using errcode = 'P0001', hint = 'union_envio_con_historia';
    elsif v_motivo_envio is not null then
      raise exception 'El envío de esa compra (%) ya recibió prendas de ella: no se une; revísalo con Compras', retail.fn_envio_numero_texto(v_propio.numero)
        using errcode = 'P0001', hint = 'union_envio_ya_recibido';
    end if;$n$);
select pg_temp.reemplazar_743('retail.unir_recepcion_con_compra(uuid,uuid,uuid)',
  $v$    v_descartadas := v_descartadas + coalesce((select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = v_propio.id), 0)::integer;
  end loop;$v$,
  $n$    if not exists (select 1 from retail.despacho_recibidos r where r.despacho_id = v_propio.id) then
      v_descartadas := v_descartadas + coalesce((select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = v_propio.id), 0)::integer;
    end if;
  end loop;$n$);
select pg_temp.reemplazar_743('retail.unir_recepcion_con_compra(uuid,uuid,uuid)',
  $v$  loop
    if v_propio.estado = 'abierto' then
      perform set_config('retail.cancelando', 'si', true);
    end if;$v$,
  $n$  loop
    if exists (select 1 from retail.despacho_recibidos r where r.despacho_id = v_propio.id) then
      v_descartadas := v_descartadas + retail.fn_compra_sacar_de_envio(v_propio.id, p_papel_id, v_actor, 'ya llegó por la recepción ' || v_envio);
      v_ajustados := v_ajustados || v_propio.id;
      continue;
    end if;
    if v_propio.estado = 'abierto' then
      perform set_config('retail.cancelando', 'si', true);
    end if;$n$);
select pg_temp.reemplazar_743('retail.unir_recepcion_con_compra(uuid,uuid,uuid)',
  $v$                         'conteos_descartados', v_descartadas),$v$,
  $n$                         'conteos_descartados', v_descartadas, 'envios_ajustados', to_jsonb(v_ajustados)),$n$);
select pg_temp.reemplazar_743('retail.unir_recepcion_con_compra(uuid,uuid,uuid)',
  $v$'paso_al_libro', v_paso, 'motivo', v_motivo, 'conteos_descartados', v_descartadas,$v$,
  $n$'paso_al_libro', v_paso, 'motivo', v_motivo, 'conteos_descartados', v_descartadas, 'envios_ajustados', to_jsonb(v_ajustados),$n$);

-- ---------- 5. Dar por llegadas ----------
select pg_temp.reemplazar_743('retail.dar_compras_por_llegadas(uuid[],text)',
  $v$  v_repetidos uuid[] := '{}';
begin$v$,
  $n$  v_repetidos uuid[] := '{}';
  v_motivo_envio text;
  v_ajustados uuid[] := '{}';
begin$n$);
select pg_temp.reemplazar_743('retail.dar_compras_por_llegadas(uuid[],text)',
  $v$    if exists (select 1 from retail.despachos d
                where (d.estado = 'cerrado' or exists (select 1 from retail.despacho_recibidos r where r.despacho_id = d.id))
                  and exists (select 1 from retail.despacho_items di join retail.orden_compra_items i on i.id = di.orden_compra_item_id
                                join retail.ordenes_compra o on o.id = i.orden_compra_id
                               where di.despacho_id = d.id and o.papel_id = v_id)) then
      raise exception 'Por el envío de esa compra ya entró mercadería: no se da por llegada; revísalo con Compras' using errcode = 'P0001', hint = 'union_envio_ya_recibido';
    end if;$v$,
  $n$    v_motivo_envio := (select x.m from (select d.numero, retail.fn_union_envio_motivo(d.id, v_id) as m from retail.despachos d
                                         where d.estado in ('en_camino', 'abierto', 'cerrado')
                                           and exists (select 1 from retail.despacho_items di join retail.orden_compra_items i on i.id = di.orden_compra_item_id
                                                         join retail.ordenes_compra o on o.id = i.orden_compra_id
                                                        where di.despacho_id = d.id and o.papel_id = v_id)) x
                        where x.m is not null order by x.numero limit 1);
    if v_motivo_envio = 'con_historia' then
      raise exception 'Las prendas de esa compra ya tienen anotaciones en su envío: no se da por llegada; revísalo con Compras' using errcode = 'P0001', hint = 'union_envio_con_historia';
    elsif v_motivo_envio is not null then
      raise exception 'Por el envío de esa compra ya entraron prendas de ella: no se da por llegada; revísalo con Compras' using errcode = 'P0001', hint = 'union_envio_ya_recibido';
    end if;$n$);
select pg_temp.reemplazar_743('retail.dar_compras_por_llegadas(uuid[],text)',
  $v$    v_descartadas := v_descartadas + coalesce((select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = v_propio.id), 0)::integer;
    if v_propio.estado = 'abierto' then$v$,
  $n$    if exists (select 1 from retail.despacho_recibidos r where r.despacho_id = v_propio.id) then
      foreach v_id in array v_hechos loop
        v_descartadas := v_descartadas + retail.fn_compra_sacar_de_envio(v_propio.id, v_id, v_actor, 'ya estaba en la tienda por otra entrada');
      end loop;
      v_ajustados := v_ajustados || v_propio.id;
      continue;
    end if;
    v_descartadas := v_descartadas + coalesce((select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = v_propio.id), 0)::integer;
    if v_propio.estado = 'abierto' then$n$);
select pg_temp.reemplazar_743('retail.dar_compras_por_llegadas(uuid[],text)',
  $v$'conteos_descartados', v_descartadas, 'motivo', v_motivo),$v$,
  $n$'conteos_descartados', v_descartadas, 'envios_ajustados', to_jsonb(v_ajustados), 'motivo', v_motivo),$n$);
select pg_temp.reemplazar_743('retail.dar_compras_por_llegadas(uuid[],text)',
  $v$'envios_nuevos', to_jsonb(v_nuevos), 'conteos_descartados', v_descartadas);$v$,
  $n$'envios_nuevos', to_jsonb(v_nuevos), 'envios_ajustados', to_jsonb(v_ajustados), 'conteos_descartados', v_descartadas);$n$);

-- ---------- 6. La lista de parejas ----------
select pg_temp.reemplazar_743('retail.fn_uniones_posibles(uuid)',
  $v$and (d.estado = 'cerrado' or exists (select 1 from retail.despacho_recibidos r where r.despacho_id = d.id))) as propio_recibido,$v$,
  $n$and retail.fn_union_envio_motivo(d.id, p.papel_id) is not null) as propio_recibido,$n$);

-- ---------- Comprobación ----------
do $comprueba$
begin
  if to_regclass('retail.despacho_items_sacados') is null
     or position('fn_union_envio_motivo' in pg_get_functiondef('retail.unir_recepcion_con_compra(uuid,uuid,uuid)'::regprocedure)) = 0
     or position('fn_compra_sacar_de_envio' in pg_get_functiondef('retail.unir_recepcion_con_compra(uuid,uuid,uuid)'::regprocedure)) = 0
     or position('fn_compra_sacar_de_envio' in pg_get_functiondef('retail.dar_compras_por_llegadas(uuid[],text)'::regprocedure)) = 0
     or position('fn_union_envio_motivo' in pg_get_functiondef('retail.fn_uniones_posibles(uuid)'::regprocedure)) = 0
     or position('union_sacando' in pg_get_functiondef('retail.fn_despacho_items_al_entrar()'::regprocedure)) = 0
     or position('union_sacando' in pg_get_functiondef('retail.fn_despacho_conteos_fija()'::regprocedure)) = 0 then
    raise exception 'La migración 20261214060000 no quedó aplicada entera: revisa antes de seguir.';
  end if;
end $comprueba$;

reset lock_timeout;
