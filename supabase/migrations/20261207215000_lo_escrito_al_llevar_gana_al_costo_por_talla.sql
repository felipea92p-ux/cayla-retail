-- ============================================================================
-- Lo que se escribe al llevar al stock le gana al costo que una talla o color tenía guardado (ADR-0735, act. 2026-12-07 b).
--
-- EL PROBLEMA. Al cerrar un envío se puede poner un costo distinto por talla y color (`costos_prendas = {variante_id: costo}`, 20261028234000).
-- Si el envío se reabre, ese costo sigue guardado y `fn_recepcion_costos_a_variantes` lo prefiere al de la prenda. «Llevar al stock» solo
-- escribe el de la prenda: quien escribía S/ 25 veía entrar la S a S/ 40, sin aviso, y su ficha quedaba con ese costo.
--
-- LA REGLA (decidida el 2026-12-07). **Lo que se escribe al llevar manda**: las tallas y colores que salen en esa tanda entran a ese costo y
-- ese pasa a ser el suyo. Las que no salen conservan el suyo. Si no se escribe nada (la caja se deja como está), cada una sigue con el suyo.
-- Deshecha la tanda por «Precio o costo», vuelve el que cada talla tenía.
--
-- CÓMO (dos parches anclados a `llevar_al_stock_ahora` y la función que suelta, rehecha).
--   · `llevar_al_stock_ahora`: con un costo escrito, también reescribe el de las tallas de la tanda que tenían uno propio (nunca inventa uno
--     donde no había) y anota en `costos_reemplazados` lo que reemplazó, como ya hace con el de la prenda.
--   · `fn_envio_soltar_costo_de_tanda`: trata igual el costo de la talla y el de la prenda: cada uno vuelve a lo que reemplazó, o se va.
--
-- CÓMO SE PEGA: DESPUÉS de 20261207204000, todo junto, una vez. Sin tablas, políticas ni disparadores; espera como mucho 3 s. Se puede
-- repetir: cada parche se salta si ya está. Si un ancla no está en la función viva, aborta con el motivo y no se aplica nada.
-- MIENTRAS TANTO: la web no cambia (la hoja ya manda el costo solo cuando alguien lo escribe).
-- CUIDADO: repegar 20261207204000 después de esta devuelve, sin ningún error, la función que suelta a la versión anterior (deja de recuperar
-- el costo de la talla). Se arregla repegando esta.
--
-- ANTES DE PEGAR (solo lectura):
--   select to_regprocedure('retail.fn_envio_soltar_costo_de_tanda(uuid)') is not null as con_204000,
--          position('Lo que se escribe manda' in pg_get_functiondef('retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)'::regprocedure)) = 0 as sin_aplicar;   → t | t
-- DESPUÉS DE PEGAR (solo lectura):
--   select position('Lo que se escribe manda' in pg_get_functiondef('retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)'::regprocedure)) > 0 as escrito_manda,
--          position('v_clave' in pg_get_functiondef('retail.fn_envio_soltar_costo_de_tanda(uuid)'::regprocedure)) > 0 as suelta_por_talla,
--          has_function_privilege('authenticated', 'retail.fn_envio_soltar_costo_de_tanda(uuid)', 'execute') as la_llama_la_cuenta;   → t | t | f
--
-- CÓMO SE DESHACE: el bloque comentado al final quita los dos parches; después se repega 20261207204000, que rehace la función que suelta.
-- ============================================================================

set lock_timeout = '3s';

do $guardia$
begin
  if to_regprocedure('retail.fn_envio_soltar_costo_de_tanda(uuid)') is null then
    raise exception 'Falta 20261207204000: esta migración va encima. Pégala primero.';
  end if;
end;
$guardia$;

create or replace function retail.fn_envio_soltar_costo_de_tanda(p_salida_id uuid)
returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_salida retail.despacho_salidas%rowtype;
  v_conteo retail.despacho_conteos%rowtype;
  v_prenda text;
  v_clave text;
  v_prendas jsonb;
  v_antes jsonb;
  v_malo record;
  v_vuelve numeric;
begin
  select s.* into v_salida from retail.despacho_salidas s where s.id = p_salida_id;
  select k.* into v_conteo
    from retail.despacho_conteos k
   where k.despacho_id = v_salida.despacho_id
     and k.despacho_item_id is not distinct from v_salida.despacho_item_id
     and k.extra_posicion is not distinct from v_salida.extra_posicion;
  if not found then
    return;
  end if;
  v_prenda := lower(v_salida.producto_id::text);
  v_prendas := v_conteo.costos_prendas;
  v_antes := v_conteo.costos_reemplazados;

  -- Los costos con los que de verdad entró la tanda (sus recibidos, ya archivados), cada uno con su talla y color.
  for v_malo in
    select distinct lower(r ->> 'variante_id') as variante, (r ->> 'costo_unitario')::numeric as costo
      from jsonb_array_elements(coalesce(v_salida.recibidos_archivados, '[]'::jsonb)) r
     where r ->> 'costo_unitario' is not null
  loop
    -- Ese costo pudo salir del guardado de la talla o del de la prenda. Cada uno vuelve a lo que reemplazó, o se va si no había nada antes.
    -- Si lo guardado ya es otro, se escribió después y se queda.
    foreach v_clave in array array[v_malo.variante, v_prenda] loop
      v_vuelve := (v_antes ->> (v_clave || '|' || trim_scale(v_malo.costo)))::numeric;
      if (v_prendas ->> v_clave)::numeric = v_malo.costo then
        v_prendas := case when v_vuelve is null then v_prendas - v_clave
                          else v_prendas || jsonb_build_object(v_clave, v_vuelve) end;
      end if;
      -- Un costo descartado no vuelve más: quien lo había reemplazado pasa a apuntar a lo que había antes de él.
      v_antes := v_antes - (v_clave || '|' || trim_scale(v_malo.costo));
      v_antes := jsonb_strip_nulls(coalesce(
        (select jsonb_object_agg(e.key, case when split_part(e.key, '|', 1) = v_clave and (e.value #>> '{}')::numeric = v_malo.costo
                                             then to_jsonb(v_vuelve) else e.value end)
           from jsonb_each(v_antes) e), '{}'::jsonb));
      -- Si alguien volvió a escribir un costo anterior, el paso de arriba lo deja apuntándose a sí mismo: eso no es un «antes».
      if (v_antes ->> (v_clave || '|' || trim_scale(v_vuelve)))::numeric = v_vuelve then
        v_antes := v_antes - (v_clave || '|' || trim_scale(v_vuelve));
      end if;
    end loop;
  end loop;

  update retail.despacho_conteos k
     set costos_prendas = v_prendas, costos_reemplazados = v_antes
   where k.id = v_conteo.id;
end;
$$;

revoke all on function retail.fn_envio_soltar_costo_de_tanda(uuid) from public, anon, authenticated;

comment on column retail.despacho_conteos.costos_reemplazados is
  'Qué costo reemplazó cada costo escrito en «Llevar al stock»: {"<producto_id o variante_id>|<costo nuevo>": <costo anterior>}. Con esto, deshacer una tanda por «Precio o costo» devuelve el anterior a costos_prendas.';

-- Ayudante de esta migración (vive solo en esta sesión): reemplaza un texto de una función VIVA sin pisar otros parches. Si la función ya trae
-- la marca, no hace nada.
create or replace function pg_temp.parchar_20261207215000(p_firma text, p_marca text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  if position(p_marca in v_def) > 0 then
    return;
  end if;
  v_n := (length(v_def) - length(replace(v_def, p_viejo, ''))) / length(p_viejo);
  if v_n <> 1 then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- Llevar al stock, 1 de 2: el costo escrito pasa a ser el de las tallas de la tanda que tenían uno propio.
select pg_temp.parchar_20261207215000(
  'retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)',
  'Lo que se escribe manda',
  $v$    v_cp := v_cp || jsonb_build_object(lower(p_producto_id::text), p_costo);
$v$,
  $n$    v_cp := v_cp || jsonb_build_object(lower(p_producto_id::text), p_costo)
      -- Lo que se escribe manda: la talla o color de esta tanda que tenía un costo propio guardado pasa a tener el escrito (20261207215000).
      || coalesce((select jsonb_object_agg(lower(w ->> 'variante_id'), p_costo)
                     from jsonb_array_elements(v_vars) w
                    where v_cp ? lower(w ->> 'variante_id')), '{}'::jsonb);
$n$
);

-- Llevar al stock, 2 de 2: anota lo que reemplazó, en la prenda y en esas tallas.
select pg_temp.parchar_20261207215000(
  'retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)',
  'en la prenda y en las tallas con costo propio',
  $v$           when p_costo is null or p_costo = (v_k.costos_prendas ->> lower(p_producto_id::text))::numeric then k.costos_reemplazados
           else jsonb_strip_nulls(k.costos_reemplazados || jsonb_build_object(
                  lower(p_producto_id::text) || '|' || trim_scale(p_costo), (v_k.costos_prendas ->> lower(p_producto_id::text))::numeric))
$v$,
  $n$           when p_costo is null then k.costos_reemplazados
           -- Lo que cada guardado tenía antes, en la prenda y en las tallas con costo propio de la tanda (20261207215000).
           else jsonb_strip_nulls(k.costos_reemplazados || coalesce((
                  select jsonb_object_agg(cl.clave || '|' || trim_scale(p_costo), (v_k.costos_prendas ->> cl.clave)::numeric)
                    from (select lower(p_producto_id::text) as clave
                          union
                          select lower(w ->> 'variante_id') from jsonb_array_elements(v_vars) w
                           where v_k.costos_prendas ? lower(w ->> 'variante_id')) cl
                   where (v_k.costos_prendas ->> cl.clave)::numeric is distinct from p_costo), '{}'::jsonb))
$n$
);

reset lock_timeout;

-- ============================================================================
-- VUELTA (solo si hace falta): quitar el «-- » de cada línea desde `set lock_timeout` hasta `reset lock_timeout`, pegar y después repegar
-- 20261207204000.
-- ============================================================================
-- set lock_timeout = '3s';
-- do $vuelta$
-- declare
--   v_def text := pg_get_functiondef('retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)'::regprocedure);
-- begin
--   v_def := regexp_replace(v_def, '\n      -- Lo que se escribe manda.*?''\{\}''::jsonb\);\n', E';\n');
--   v_def := regexp_replace(v_def, '           when p_costo is null then k\.costos_reemplazados\n.*?is distinct from p_costo\), ''\{\}''::jsonb\)\)\n',
--     E'           when p_costo is null or p_costo = (v_k.costos_prendas ->> lower(p_producto_id::text))::numeric then k.costos_reemplazados\n'
--     || E'           else jsonb_strip_nulls(k.costos_reemplazados || jsonb_build_object(\n'
--     || E'                  lower(p_producto_id::text) || ''|'' || trim_scale(p_costo), (v_k.costos_prendas ->> lower(p_producto_id::text))::numeric))\n');
--   execute v_def;
-- end;
-- $vuelta$;
-- reset lock_timeout;
