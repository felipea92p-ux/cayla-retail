-- ============================================================================
-- 20261208233000_parametros_del_taller.sql — CAYLA V2 (ADR-0739, actividad 8d de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   El precio que sugiere el Taller (ADR-0733) reparte su gasto fijo entre las prendas de un mes normal y le suma un margen. Las dos cifras viven
--   en `taller_parametros`, pero el mes normal solo se podía corregir mientras se ponía el precio de una orden, y el margen con que arranca el
--   sugerido (10 %, Felipe 2026-12-04) no se podía cambiar desde ninguna parte: `fijar_precio_taller` guarda el margen de cada precio, nunca el de
--   arranque. Si el Taller cose más o menos que antes, o decide otro margen, el sugerido quedaba mal hasta que alguien tocara la base.
--
-- QUÉ HACE.
--   1. `fn_parametros_taller(taller)`: el mes normal y el margen de arranque de un Taller, con quién y cuándo los cambió.
--   2. `guardar_parametros_taller(taller, prendas_mes_normal, margen_pct)`: los cambia, firma con el responsable y deja cada cambio en la historia
--      de Configuración (`configuracion_historial`), como ya hacía la hoja del precio con el mes normal. El mismo valor no deja nada.
--
-- CONTRATO (Liskov)
--   PROMETE: el mes normal queda entre 1 y 100,000 prendas (o sin dato) y el margen entre 0 y menos de 100 %; cada cambio queda en la historia
--            con lo de antes y lo de después; repetir el guardado con lo mismo no cambia nada (un doble toque no deja dos filas).
--   ASUME:   `taller_parametros` y su disparador (solo un Taller), de 20261204154000.
--   NO HACE: no cambia ningún precio ya fijado: solo el sugerido de lo que viene.
--
-- DECIDÍ el mismo permiso que poner el precio (`fijar_precio_taller`): el líder, o quien ve Producción parado en ese Taller. DESCARTÉ solo el líder:
-- el Taller decide su precio (ADR-0739, centro de inversión) y estas dos cifras son de cómo lo calcula. SE ROMPE SI alguien del Taller sube el
-- margen para cobrarles más a las tiendas: el sugerido sube, pero el precio lo sigue fijando una persona con su motivo, y la tienda puede
-- devolver lo que no vende (ADR-0738).
-- DECIDÍ que el mes normal pueda quedar sin dato. DESCARTÉ exigirlo: sin él el sugerido dice que le falta ese dato (ya lo hace), que es más
-- honesto que un número inventado.
--
-- CÓMO VERIFICAR. pnpm pruebas:parametros-del-taller.
-- CÓMO SE PEGA. Después de la 3a (20261204154000), en cualquier ventana. Una sola parte: crea dos funciones. Sin políticas, sin `alter`, sin
-- `drop trigger` y sin `select … into` dentro de un texto entre comillas. Se puede pegar dos veces.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.`.
set lock_timeout = '3s';

create or replace function retail.fn_parametros_taller(p_ubicacion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_r jsonb;
begin
  if not exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'taller') then
    raise exception 'Eso no es un Taller.' using errcode = 'P0001', hint = 'solo_del_taller';
  end if;
  if not (coalesce(retail.fn_es_lider(), false) or (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(p_ubicacion_id))) then
    raise exception 'Cómo se sugiere el precio del Taller lo ve quien usa Producción en el Taller.' using errcode = '42501';
  end if;
  v_r := (
    select jsonb_build_object(
             'ubicacion_id', p_ubicacion_id,
             'prendas_mes_normal', tp.prendas_mes_normal,
             'margen_pct', coalesce(tp.margen_pct, 10),
             'actualizado_en', tp.actualizado_en,
             'actualizado_por', (select nullif(concat_ws(' ', pe.nombres, pe.apellidos), '') from public.personas pe where pe.id = tp.actualizado_por))
      from retail.taller_parametros tp where tp.ubicacion_id = p_ubicacion_id);
  -- Un Taller sin fila todavía arranca con el margen de siempre y sin mes normal.
  return coalesce(v_r, jsonb_build_object('ubicacion_id', p_ubicacion_id, 'prendas_mes_normal', null, 'margen_pct', 10, 'actualizado_en', null, 'actualizado_por', null));
end
$$;
comment on function retail.fn_parametros_taller(uuid) is
  'ADR-0739 (8d): el mes normal y el margen con que arranca el precio sugerido de un Taller, con quién y cuándo los cambió.';
revoke all on function retail.fn_parametros_taller(uuid) from public, anon;
grant execute on function retail.fn_parametros_taller(uuid) to authenticated;

create or replace function retail.guardar_parametros_taller(p_ubicacion_id uuid, p_prendas_mes_normal integer, p_margen_pct numeric)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor  uuid;
  v_mes    integer;
  v_margen numeric;
  v_cambio boolean := false;
begin
  if not exists (select 1 from retail.ubicaciones u where u.id = p_ubicacion_id and u.tipo = 'taller') then
    raise exception 'Eso no es un Taller.' using errcode = 'P0001', hint = 'solo_del_taller';
  end if;
  if not (coalesce(retail.fn_es_lider(), false) or (retail.fn_ve_modulo('produccion') and retail.fn_puede_operar_ubicacion(p_ubicacion_id))) then
    raise exception 'Cómo se sugiere el precio del Taller lo cambia quien usa Producción en el Taller.' using errcode = '42501';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Di quién lo cambia.' using errcode = 'P0001', hint = 'sin_responsable';
  end if;
  if p_prendas_mes_normal is not null and (p_prendas_mes_normal < 1 or p_prendas_mes_normal > 100000) then
    raise exception 'Las prendas de un mes normal van de 1 a 100,000.' using errcode = 'P0001', hint = 'mes_normal_invalido';
  end if;
  -- Se compara ya redondeado a 2 decimales, como se guarda: 99.995 sería 100.00 y chocaría con el candado de la tabla (/chaos 2026-12-10).
  if p_margen_pct is null or p_margen_pct < 0 or round(p_margen_pct, 2) >= 100 then
    raise exception 'El margen va de 0 a menos de 100 %%.' using errcode = 'P0001', hint = 'margen_invalido';
  end if;

  -- Un Taller a la vez: dos personas que guardan a la vez no se pisan la historia (la segunda lee lo que dejó la primera).
  insert into retail.taller_parametros (ubicacion_id) values (p_ubicacion_id) on conflict (ubicacion_id) do nothing;
  for v_mes, v_margen in
    select tp.prendas_mes_normal, tp.margen_pct from retail.taller_parametros tp where tp.ubicacion_id = p_ubicacion_id for update
  loop
    exit;
  end loop;

  if v_mes is distinct from p_prendas_mes_normal then
    insert into retail.configuracion_historial (que, detalle, hecho_por)
    values ('taller_prendas_mes_normal', jsonb_build_object('ubicacion_id', p_ubicacion_id, 'antes', v_mes, 'despues', p_prendas_mes_normal), v_actor);
    v_cambio := true;
  end if;
  if v_margen is distinct from round(p_margen_pct, 2) then
    insert into retail.configuracion_historial (que, detalle, hecho_por)
    values ('taller_margen_pct', jsonb_build_object('ubicacion_id', p_ubicacion_id, 'antes', v_margen, 'despues', round(p_margen_pct, 2)), v_actor);
    v_cambio := true;
  end if;
  if v_cambio then
    update retail.taller_parametros
       set prendas_mes_normal = p_prendas_mes_normal, margen_pct = round(p_margen_pct, 2), actualizado_por = v_actor, actualizado_en = now()
     where ubicacion_id = p_ubicacion_id;
  end if;

  return jsonb_build_object('prendas_mes_normal', p_prendas_mes_normal, 'margen_pct', round(p_margen_pct, 2), 'cambio', v_cambio);
end
$$;
comment on function retail.guardar_parametros_taller(uuid, integer, numeric) is
  'ADR-0739 (8d): cambia el mes normal y el margen con que arranca el precio sugerido de un Taller. Firma con fn_actor_persona_id(true); cada cambio va a configuracion_historial; lo mismo no deja nada.';
revoke all on function retail.guardar_parametros_taller(uuid, integer, numeric) from public, anon;
grant execute on function retail.guardar_parametros_taller(uuid, integer, numeric) to authenticated;

reset lock_timeout;
