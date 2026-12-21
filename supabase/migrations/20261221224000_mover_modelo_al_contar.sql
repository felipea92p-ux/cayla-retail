-- ============================================================================
-- 20261221224000_mover_modelo_al_contar.sql — CAYLA V2 · Recibir (Felipe 2026-12-21)
-- Pasar un modelo contado a otra categoría o marca en UNA sola transacción.
--
-- EL PROBLEMA PRIMERO. «Editar» (el lápiz de un modelo agregado al contar) ahora cambia también su categoría y su marca. Cada línea del envío es
-- una categoría con una marca, así que cambiarlas es pasar el modelo, con lo contado, a otra línea. La pantalla lo hacía con dos guardados
-- sueltos (`guardar_conteo_envio` en la línea de destino y en la de origen), y /chaos (semilla 2112) los rompió:
--   · con un corte de red entre los dos, el origen quedó sin el modelo y el destino nunca lo recibió: el envío bajó de 8 a 5 contadas;
--   · si la respuesta de crear la línea nueva se perdía y se reintentaba, el modelo quedaba contado dos veces (11 en vez de 8);
--   · dos toques en «Guardar» en el mismo instante crearon dos líneas con lo contado.
-- Un envío con prendas perdidas o contadas dos veces es un estado imposible (principio 2): no se arregla en la pantalla.
--
-- LA REGLA. `mover_modelo_al_contar` hace las dos escrituras en una transacción, llamando a `guardar_conteo_envio` (con todas sus reglas: módulo,
-- quién firma, sede, envío abierto, lo que ya entró al stock) primero en el destino y después en el origen. Si algo falla, no queda nada.
--   · El destino lo elige la base, no la pantalla: la línea de la guía con esa categoría y marca (del mismo proveedor), o la de fuera de la guía
--     con esa categoría, marca y proveedor; si no hay, una nueva. Así un reintento encuentra la línea que ya creó.
--   · Se puede pedir dos veces sin daño: si el modelo ya no está en su línea y está en el destino con su nombre nuevo, responde lo que hay con
--     `ya_estaba = true`, sin escribir. El envío se toma en exclusiva al empezar, así que dos pedidos a la vez van uno detrás del otro.
--   · Lo de la línea de destino que no tiene modelo (lo contado sin decir cuál) se respeta: su conteo sube justo lo que trae el modelo.
--   · El nombre se compara sin mayúsculas, sin espacios de más y sin caracteres invisibles (`fn_clave_de_modelo`): «Polo  Mar» y «Polo Mar» son el
--     mismo, y un espacio de ancho cero no hace dos «Blusa Caos» iguales a la vista.
--
-- DESCARTÉ
--   · Una tabla de pedidos con su token (como `cerrar_conteo_envio`): el movimiento ya se reconoce por su resultado (el modelo está en el destino
--     y no en el origen), sin guardar nada más.
--   · Reescribir las reglas de `guardar_conteo_envio` aquí: se llaman, así una regla nueva de esa función vale también al mover.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte: dos funciones nuevas, sin tablas, políticas ni triggers, idempotente
-- (`create or replace`). No cambia firmas de nada que ya exista: la web de hoy funciona antes y después.
-- ============================================================================

set lock_timeout = '3s';

-- El nombre de un modelo como se compara: sin mayúsculas, sin espacios de más y sin caracteres invisibles (U+200B, U+200C, U+200D, U+2060, U+FEFF).
-- Los cinco van escritos TAL CUAL dentro de E'…' (no se ven): así quedaron en producción, y la huella del check «SQL pegado» compara
-- el texto de la función. Escribirlos como \uXXXX la cambia sin cambiar qué hace.
create or replace function retail.fn_clave_de_modelo(p_nombre text)
returns text
language sql
immutable
set search_path = retail, public
as $$
  select lower(regexp_replace(btrim(translate(coalesce(p_nombre, ''), E'​‌‍⁠﻿', '')), '\s+', ' ', 'g'));
$$;
revoke all on function retail.fn_clave_de_modelo(text) from public, anon, authenticated;

-- v_nombre quita los mismos cinco invisibles (U+200B, U+200C, U+200D, U+2060, U+FEFF), escritos tal cual como arriba.
create or replace function retail.mover_modelo_al_contar(
  p_despacho_id uuid,
  p_origen_item_id uuid,
  p_origen_extra integer,
  p_nombre text,
  p_nombre_nuevo text,
  p_nota text,
  p_categoria_id uuid,
  p_marca_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_despacho retail.despachos;
  v_origen retail.despacho_conteos;
  v_destino retail.despacho_conteos;
  v_dest_item uuid;
  v_prov uuid;
  v_clave text := retail.fn_clave_de_modelo(p_nombre);
  v_nombre text := regexp_replace(btrim(translate(coalesce(p_nombre_nuevo, ''), E'​‌‍⁠﻿', '')), '\s+', ' ', 'g');
  v_clave_nueva text;
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_modelo jsonb;
  v_movido jsonb;
  v_cant integer;
  v_sep_origen jsonb;
  r_origen jsonb;
  r_destino jsonb;
begin
  if retail.fn_ve_modulo('recibir') is not true then
    raise exception 'Contar un envío necesita el módulo «Recibir mercadería» en tu rol' using errcode = '42501', hint = 'recibir_sin_modulo';
  end if;
  if v_nombre = '' then
    raise exception 'Escribe cómo se llama el modelo' using hint = 'modelo_sin_nombre';
  end if;
  if (p_origen_item_id is null) = (p_origen_extra is null) or p_categoria_id is null then
    raise exception 'No se sabe de qué línea sale el modelo o adónde va: recarga la pantalla' using hint = 'conteo_linea';
  end if;
  v_clave_nueva := retail.fn_clave_de_modelo(v_nombre);

  -- El envío, en exclusiva: dos pedidos a la vez (dos toques, un reintento) van uno detrás del otro, y el segundo ve lo que dejó el primero.
  select d.* into v_despacho from retail.despachos d where d.id = p_despacho_id for no key update;
  if not found then
    raise exception 'Ese envío no existe' using hint = 'envio_no_existe';
  end if;

  -- La línea de donde sale.
  if p_origen_item_id is not null then
    select k.* into v_origen from retail.despacho_conteos k
     where k.despacho_id = p_despacho_id and k.despacho_item_id = p_origen_item_id
       for update;
  else
    select k.* into v_origen from retail.despacho_conteos k
     where k.despacho_id = p_despacho_id and k.despacho_item_id is null and k.extra_posicion = p_origen_extra
       for update;
  end if;
  if not found then
    raise exception 'Esa línea ya no está anotada: recarga la pantalla' using hint = 'conteo_extra_no_existe';
  end if;
  -- Su proveedor: el de la línea de fuera de la guía, o el de la orden de la línea de la guía.
  v_prov := coalesce(v_origen.proveedor_id, (
    select o.proveedor_id from retail.despacho_items di
      join retail.orden_compra_items i on i.id = di.orden_compra_item_id
      join retail.ordenes_compra o on o.id = i.orden_compra_id
     where di.id = v_origen.despacho_item_id));

  -- Adónde va: la línea de la guía con esa categoría y marca (del mismo proveedor, si se sabe) o, si no hay, la de fuera de la guía con esa categoría,
  -- marca y proveedor. Si tampoco hay, se crea al guardar.
  select di.id into v_dest_item
    from retail.despacho_items di
    left join retail.orden_compra_items i on i.id = di.orden_compra_item_id
    left join retail.ordenes_compra o on o.id = i.orden_compra_id
   where di.despacho_id = p_despacho_id and di.categoria_id = p_categoria_id and di.marca_id is not distinct from p_marca_id
     and (v_prov is null or o.proveedor_id is not distinct from v_prov)
   order by di.id
   limit 1;
  if v_dest_item is not null then
    select k.* into v_destino from retail.despacho_conteos k
     where k.despacho_id = p_despacho_id and k.despacho_item_id = v_dest_item
       for update;
  else
    select k.* into v_destino from retail.despacho_conteos k
     where k.despacho_id = p_despacho_id and k.despacho_item_id is null
       and k.categoria_id = p_categoria_id and k.marca_id is not distinct from p_marca_id and k.proveedor_id is not distinct from v_prov
     order by k.extra_posicion
     limit 1
       for update;
  end if;

  -- El modelo, en su línea.
  select n into v_modelo
    from jsonb_array_elements(coalesce(v_origen.separado -> 'nuevas', '[]'::jsonb)) n
   where retail.fn_clave_de_modelo(n ->> 'descripcion') = v_clave
   limit 1;
  if v_modelo is null then
    -- Ya se movió (un reintento, o el segundo de dos toques): responde lo que hay, sin escribir.
    if v_destino.id is not null and exists (
      select 1 from jsonb_array_elements(coalesce(v_destino.separado -> 'nuevas', '[]'::jsonb)) n
       where retail.fn_clave_de_modelo(n ->> 'descripcion') = v_clave_nueva
    ) then
      return jsonb_build_object('origen', retail.fn_envio_conteo_json(v_origen), 'destino', retail.fn_envio_conteo_json(v_destino), 'ya_estaba', true);
    end if;
    raise exception 'Ese modelo ya no está en su línea: recarga la pantalla' using hint = 'modelo_no_esta';
  end if;

  -- En el destino no puede haber otro con el mismo nombre: se juntarían dos conteos en uno. En su misma línea, tampoco otro que no sea él.
  if v_destino.id is not null and v_destino.id <> v_origen.id then
    if exists (
      select 1 from jsonb_array_elements(coalesce(v_destino.separado -> 'nuevas', '[]'::jsonb)) n
       where retail.fn_clave_de_modelo(n ->> 'descripcion') = v_clave_nueva
    ) then
      raise exception 'Ya hay un modelo «%» en esa categoría y marca: cámbiale el nombre antes de pasarlo', v_nombre using hint = 'modelo_repetido';
    end if;
  elsif v_destino.id = v_origen.id and v_clave_nueva <> v_clave then
    if exists (
      select 1 from jsonb_array_elements(coalesce(v_origen.separado -> 'nuevas', '[]'::jsonb)) n
       where retail.fn_clave_de_modelo(n ->> 'descripcion') = v_clave_nueva
    ) then
      raise exception 'Ya hay un modelo «%» en esa categoría y marca: cámbiale el nombre antes de pasarlo', v_nombre using hint = 'modelo_repetido';
    end if;
  end if;

  -- El modelo como queda: lo contado, con su nombre y su descripción nuevos (deja de ser un nombre provisional).
  v_cant := coalesce((v_modelo ->> 'cantidad')::integer, 0);
  v_movido := jsonb_build_object('cantidad', v_cant, 'descripcion', v_nombre)
              || case when v_nota is not null then jsonb_build_object('nota', v_nota) else '{}'::jsonb end;
  v_sep_origen := jsonb_set(coalesce(v_origen.separado, '{"prendas": [], "nuevas": []}'::jsonb), '{nuevas}', coalesce((
    select jsonb_agg(n) from jsonb_array_elements(coalesce(v_origen.separado -> 'nuevas', '[]'::jsonb)) n
     where retail.fn_clave_de_modelo(n ->> 'descripcion') <> v_clave), '[]'::jsonb));

  -- La misma línea (la categoría y la marca ya eran estas): solo cambia el nombre.
  if v_destino.id = v_origen.id then
    r_origen := retail.guardar_conteo_envio(p_despacho_id, v_origen.despacho_item_id, v_origen.contadas,
                  jsonb_set(v_sep_origen, '{nuevas}', (v_sep_origen -> 'nuevas') || jsonb_build_array(v_movido)), v_origen.version,
                  case when v_origen.despacho_item_id is null then v_origen.extra_posicion end);
    return jsonb_build_object('origen', r_origen, 'destino', r_origen, 'ya_estaba', false);
  end if;

  -- Primero entra al destino; después sale del origen. Los dos en esta transacción.
  if v_destino.id is not null then
    r_destino := retail.guardar_conteo_envio(p_despacho_id, v_destino.despacho_item_id, v_destino.contadas + v_cant,
                   jsonb_set(v_destino.separado, '{nuevas}', coalesce(v_destino.separado -> 'nuevas', '[]'::jsonb) || jsonb_build_array(v_movido)),
                   v_destino.version, case when v_destino.despacho_item_id is null then v_destino.extra_posicion end);
  elsif v_dest_item is not null then
    -- La línea de la guía que todavía no se contó.
    r_destino := retail.guardar_conteo_envio(p_despacho_id, v_dest_item, v_cant,
                   jsonb_build_object('prendas', '[]'::jsonb, 'nuevas', jsonb_build_array(v_movido)), null, null);
  else
    r_destino := retail.guardar_conteo_envio(p_despacho_id, null, v_cant,
                   jsonb_build_object('prendas', '[]'::jsonb, 'nuevas', jsonb_build_array(v_movido)), null, null, v_prov, p_categoria_id, p_marca_id);
  end if;
  r_origen := retail.guardar_conteo_envio(p_despacho_id, v_origen.despacho_item_id, v_origen.contadas - v_cant, v_sep_origen, v_origen.version,
                case when v_origen.despacho_item_id is null then v_origen.extra_posicion end);

  return jsonb_build_object('origen', r_origen, 'destino', r_destino, 'ya_estaba', false);
end;
$$;
revoke all on function retail.mover_modelo_al_contar(uuid, uuid, integer, text, text, text, uuid, uuid) from public, anon;
grant execute on function retail.mover_modelo_al_contar(uuid, uuid, integer, text, text, text, uuid, uuid) to authenticated, service_role;

reset lock_timeout;
