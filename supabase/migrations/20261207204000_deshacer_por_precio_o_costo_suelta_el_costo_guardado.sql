-- ============================================================================
-- Deshacer una tanda por «Precio o costo» suelta el costo que el envío tenía guardado (ADR-0735, act. 2026-12-07).
--
-- EL PROBLEMA. «Llevar al stock» guarda el costo escrito en `despacho_conteos.costos_prendas` y la tanda siguiente lo reusa. `corregir_salida`
-- devolvía el costo de la ficha, pero dejaba ese guardado: volver a llevar sin escribir nada entraba con el costo descartado, y al cerrar el
-- envío la pantalla lo traía escrito y se lo ponía a todas las unidades.
--
-- LA REGLA (decidida el 2026-12-07). Al deshacer una tanda **por «Precio o costo»**, el costo con el que entró deja de estar guardado y vuelve el
-- que había antes (o ninguno). Por otro motivo (talla, color, cantidad…) se conserva: nadie dijo que estuviera mal.
--
-- CÓMO. Para devolver «el de antes» hay que haberlo anotado: `despacho_conteos.costos_reemplazados` guarda qué costo reemplazó cada costo
-- escrito, como {"<producto_id>|<costo nuevo>": <costo anterior>}.
--   · `llevar_al_stock_ahora` (parche anclado): anota el reemplazo cuando alguien escribe un costo distinto del guardado.
--   · `fn_envio_soltar_costo_de_tanda` (nueva, interna): suelta el costo con el que entró una tanda y devuelve el anterior.
--   · `corregir_salida` (parche anclado): la llama solo si el motivo es el texto del botón «Precio o costo».
--
-- CONTRATO de `fn_envio_soltar_costo_de_tanda`
--   PROMETE: tras ella, el envío no vuelve a ofrecer ninguno de los costos con los que entró la tanda; un costo escrito después no se pisa.
--   ASUME:   que la llama `corregir_salida` dentro de su transacción, con el envío bloqueado y los recibidos de la tanda ya archivados.
--
-- CÓMO SE PEGA: todo junto, una vez. No trae políticas ni disparadores; el `alter` agrega una columna con valor por defecto (instantáneo) y
-- espera como mucho 3 s. Se puede repetir: la columna usa `if not exists` y cada parche se salta si ya está. Si un ancla no está en la función
-- viva, aborta con el motivo y no se aplica nada.
-- MIENTRAS TANTO: la web publicada no cambia. La regla solo se activa con el motivo exacto «Precio o costo» (el botón de la pantalla que
-- pregunta qué quedó mal); cualquier otro motivo sigue como hoy. Una tanda llevada antes de pegar esto no tiene anotado qué reemplazó: al
-- deshacerla por «Precio o costo» el costo se suelta y la caja sale sin él.
--
-- ANTES DE PEGAR (solo lectura):
--   select to_regprocedure('retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)') is not null as llevar,
--          to_regprocedure('retail.corregir_salida(uuid,text,uuid)') is not null as corregir,
--          to_regprocedure('retail.fn_envio_soltar_costo_de_tanda(uuid)') is null as sin_aplicar;   → t | t | t
-- DESPUÉS DE PEGAR (solo lectura):
--   select position('costos_reemplazados' in pg_get_functiondef('retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)'::regprocedure)) > 0 as llevar_anota,
--          position('fn_envio_soltar_costo_de_tanda' in pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure)) > 0 as corregir_suelta,
--          has_function_privilege('authenticated', 'retail.fn_envio_soltar_costo_de_tanda(uuid)', 'execute') as la_llama_la_cuenta;   → t | t | f
--
-- CÓMO SE DESHACE: el bloque comentado al final quita los dos parches. La columna y la función nueva pueden quedarse: nada más las usa.
-- ============================================================================

set lock_timeout = '3s';

alter table retail.despacho_conteos
  add column if not exists costos_reemplazados jsonb not null default '{}'::jsonb
  constraint despacho_conteos_costos_reemplazados_objeto check (jsonb_typeof(costos_reemplazados) = 'object');

comment on column retail.despacho_conteos.costos_reemplazados is
  'Qué costo reemplazó cada costo escrito en «Llevar al stock»: {"<producto_id>|<costo nuevo>": <costo anterior>}. Con esto, deshacer una tanda por «Precio o costo» devuelve el anterior a costos_prendas.';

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
    -- El guardado por talla y color: «Llevar al stock» nunca lo escribe, así que no hay uno anterior que devolver.
    if (v_prendas ->> v_malo.variante)::numeric = v_malo.costo then
      v_prendas := v_prendas - v_malo.variante;
    end if;
    -- El de la prenda: vuelve el que reemplazó. Si lo guardado ya es otro, se escribió después y se queda.
    v_vuelve := (v_antes ->> (v_prenda || '|' || trim_scale(v_malo.costo)))::numeric;
    if (v_prendas ->> v_prenda)::numeric = v_malo.costo then
      v_prendas := case when v_vuelve is null then v_prendas - v_prenda
                        else v_prendas || jsonb_build_object(v_prenda, v_vuelve) end;
    end if;
    -- Un costo descartado no vuelve más: quien lo había reemplazado pasa a apuntar a lo que había antes de él.
    v_antes := v_antes - (v_prenda || '|' || trim_scale(v_malo.costo));
    v_antes := jsonb_strip_nulls(coalesce(
      (select jsonb_object_agg(e.key, case when split_part(e.key, '|', 1) = v_prenda and (e.value #>> '{}')::numeric = v_malo.costo
                                           then to_jsonb(v_vuelve) else e.value end)
         from jsonb_each(v_antes) e), '{}'::jsonb));
    -- Si alguien volvió a escribir un costo anterior, el paso de arriba lo deja apuntándose a sí mismo: eso no es un «antes».
    if (v_antes ->> (v_prenda || '|' || trim_scale(v_vuelve)))::numeric = v_vuelve then
      v_antes := v_antes - (v_prenda || '|' || trim_scale(v_vuelve));
    end if;
  end loop;

  update retail.despacho_conteos k
     set costos_prendas = v_prendas, costos_reemplazados = v_antes
   where k.id = v_conteo.id;
end;
$$;

revoke all on function retail.fn_envio_soltar_costo_de_tanda(uuid) from public, anon, authenticated;
comment on function retail.fn_envio_soltar_costo_de_tanda(uuid) is
  'Interna: al deshacer una tanda por «Precio o costo», el envío deja de ofrecer el costo con el que entró y vuelve el que había antes. La llama corregir_salida (ADR-0735, act. 2026-12-07).';

-- Ayudante de esta migración (vive solo en esta sesión): reemplaza un texto de una función VIVA sin pisar otros parches. Si la función ya trae
-- la marca, no hace nada.
create or replace function pg_temp.parchar_20261207204000(p_firma text, p_marca text, p_viejo text, p_nuevo text)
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

-- Llevar al stock: anota qué reemplazó el costo escrito.
select pg_temp.parchar_20261207204000(
  'retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)',
  'costos_reemplazados',
  $v$         costos_prendas = v_cp,
         version = k.version + 1
$v$,
  $n$         costos_prendas = v_cp,
         -- Qué reemplazó el costo escrito: si la tanda se deshace por «Precio o costo», vuelve (20261207204000).
         costos_reemplazados = case
           when p_costo is null or p_costo = (v_k.costos_prendas ->> lower(p_producto_id::text))::numeric then k.costos_reemplazados
           else jsonb_strip_nulls(k.costos_reemplazados || jsonb_build_object(
                  lower(p_producto_id::text) || '|' || trim_scale(p_costo), (v_k.costos_prendas ->> lower(p_producto_id::text))::numeric))
         end,
         version = k.version + 1
$n$
);

-- Deshacer una tanda: si el motivo fue la plata, el envío suelta ese costo.
select pg_temp.parchar_20261207204000(
  'retail.corregir_salida(uuid,text,uuid)',
  'fn_envio_soltar_costo_de_tanda',
  $v$     and k.extra_posicion is not distinct from v_salida.extra_posicion;
$v$,
  $n$     and k.extra_posicion is not distinct from v_salida.extra_posicion;

  -- Deshecha por «Precio o costo» (el texto del botón): el costo con el que entró deja de estar guardado en el envío y vuelve el que había
  -- antes. Por talla, color o cantidad se conserva: nadie dijo que estuviera mal (20261207204000).
  if lower(v_motivo) = 'precio o costo' then
    perform retail.fn_envio_soltar_costo_de_tanda(p_salida_id);
  end if;
$n$
);

reset lock_timeout;

-- ============================================================================
-- VUELTA (solo si hace falta): quitar el «-- » de cada línea desde `set lock_timeout` hasta `reset lock_timeout` y pegar.
-- ============================================================================
-- set lock_timeout = '3s';
-- do $vuelta$
-- begin
--   -- Cada expresión quita exactamente las líneas que agregó el parche: las funciones quedan como antes, letra por letra.
--   execute regexp_replace(pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure),
--     '\n  -- Deshecha por «Precio o costo».*?  end if;\n', '');
--   execute regexp_replace(pg_get_functiondef('retail.llevar_al_stock_ahora(uuid,uuid,integer,integer,uuid,jsonb,numeric,boolean,uuid)'::regprocedure),
--     '         -- Qué reemplazó el costo escrito.*?         end,\n', '');
-- end;
-- $vuelta$;
-- reset lock_timeout;
