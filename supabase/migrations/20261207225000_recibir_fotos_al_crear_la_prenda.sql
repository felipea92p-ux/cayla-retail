-- ============================================================================
-- 20261207225000_recibir_fotos_al_crear_la_prenda.sql — CAYLA V2 · ADR-0737
-- Recibir: quien recibe guarda las fotos de la prenda que llegó, sin el permiso del catálogo. ESPERA EL OK DE FELIPE: abre una escritura.
--
-- EL PROBLEMA PRIMERO. Al crear la prenda que llegó (Recibir ▸ «Crear la prenda que llegó») o al sumarle tallas y colores, sus fotos van a
-- `producto_fotos`, y esa tabla solo deja escribir a quien edita el catálogo (`fn_puede_editar_catalogo`: el líder, o un rol con Productos o
-- Atributos). Quien solo ve Recibir —lo normal en una sede— podía tomar la foto al contar y pasarla por la IA, pero al crear la prenda la
-- pantalla ni la pedía: la prenda quedaba sin foto hasta que alguien de Productos la subiera, y la foto tomada se perdía.
-- Felipe, 2026-12-07: «en la prenda, y nadie revisa ni aprueba: cualquiera puede hacerlo».
--
-- QUÉ CAMBIA
--   · `fn_puede_guardar_fotos_al_recibir()`: la regla, en un solo lugar. Quien edita el catálogo, o quien ve Recibir. La pantalla la pregunta
--     (`GET /api/fotos/catalogo`) para saber si ofrece las fotos.
--   · `anotar_fotos_al_recibir(envío, prenda, fotos)` anota en la prenda las fotos ya subidas al almacén (`retail-productos-fotos`), en ese orden
--     y detrás de las que ya tiene; la primera es la principal solo si la prenda no tiene una (la regla que la pantalla aplicaba,
--     `lugarDeLasFotosNuevas`, ahora en la base). Sin revisión ni aprobación: la foto queda en la prenda.
--   Candados: la regla de arriba, el envío abierto, quién recibe (`fn_actor_persona_id(true)`), la sede (`fn_recepcion_exigir`), la prenda de
--   la categoría de una línea del envío (de la guía o de fuera de ella), cada foto un archivo que de verdad está en el almacén de fotos de
--   prendas (no una dirección de afuera), su color uno que existe, y de 1 a 20 fotos por vez. Lo repetido (un doble clic, un reintento) no se
--   anota dos veces.
--
-- LO QUE NO CAMBIA: la política de `producto_fotos` (quien no edita el catálogo sigue sin escribir en ella directo: no cambia ni quita fotos, ni
-- pone fotos a una prenda que no está recibiendo), el almacén (ya dejaba subir a toda cuenta de retail) y Productos. La prenda que crea quien no
-- edita el catálogo sigue naciendo pendiente (ADR-0371): eso no cambia.
--
-- DESCARTÉ
--   · Abrir la política de `producto_fotos` a quien ve Recibir: le dejaría poner, cambiar o quitar fotos de CUALQUIER prenda desde la consola, y
--     una política se pega en producción aparte y al final (deadlocks, `sql-produccion.md`). La función solo suma, y solo a lo que se recibe.
--   · Una cola «por revisar» para las fotos de Recibir: Felipe dijo que nadie revisa.
--
-- CÓMO SE PEGA EN PRODUCCIÓN (con el OK de Felipe). UNA parte, idempotente: dos funciones nuevas, sin tablas en uso, sin políticas ni `drop trigger`.
-- Después: `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

create or replace function retail.fn_puede_guardar_fotos_al_recibir()
returns boolean
language sql
stable
set search_path = retail, public, extensions
as $$
  select retail.fn_puede_editar_catalogo() or coalesce(retail.fn_ve_modulo('recibir'), false);
$$;

comment on function retail.fn_puede_guardar_fotos_al_recibir() is
  'ADR-0737: quién guarda las fotos de la prenda que se recibe (quien edita el catálogo o quien ve Recibir). La usan anotar_fotos_al_recibir y GET /api/fotos/catalogo.';

revoke all on function retail.fn_puede_guardar_fotos_al_recibir() from public, anon;
grant execute on function retail.fn_puede_guardar_fotos_al_recibir() to authenticated, service_role;

create or replace function retail.anotar_fotos_al_recibir(
  p_despacho_id uuid,
  p_producto_id uuid,
  p_fotos jsonb
) returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_despacho retail.despachos;
  v_categoria uuid;
  v_referencia text;
  v_desde integer;
  v_hay_principal boolean;
  v_foto jsonb;
  v_url text;
  v_ruta text;
  v_color text;
  v_anotadas integer := 0;
  v_ya_estaban integer := 0;
begin
  if retail.fn_puede_guardar_fotos_al_recibir() is not true then
    raise exception 'Guardar las fotos necesita el módulo «Recibir mercadería» en tu rol' using errcode = '42501', hint = 'recibir_sin_modulo';
  end if;
  if p_despacho_id is null or p_producto_id is null then
    raise exception 'Falta el envío o la prenda: recarga la pantalla' using hint = 'recepcion_fotos';
  end if;
  if p_fotos is null or jsonb_typeof(p_fotos) <> 'array' or jsonb_array_length(p_fotos) not between 1 and 20 then
    raise exception 'Van de 1 a 20 fotos por vez' using hint = 'recepcion_fotos';
  end if;

  -- Candados en el orden de los demás (ADR-0190): primero el envío, después la prenda. El envío, compartido: espera a un cierre en curso sin
  -- frenar a otra foto; la prenda, para que dos pedidos a la vez no elijan dos principales (sin frenar a quien le suma una talla).
  select d.* into v_despacho from retail.despachos d where d.id = p_despacho_id for share;
  if not found then
    raise exception 'Ese envío no existe' using hint = 'envio_no_existe';
  end if;
  if v_despacho.estado <> 'abierto' then
    raise exception 'Este envío ya no se está contando: recarga la pantalla' using hint = 'envio_no_abierto';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién hace esta operación' using errcode = '42501', hint = 'responsable_requerido';
  end if;
  perform retail.fn_recepcion_exigir(v_despacho.id, v_despacho.ubicacion_destino_id, v_actor);

  select p.categoria_id, p.referencia into v_categoria, v_referencia from retail.productos p where p.id = p_producto_id for no key update;
  if not found then
    raise exception 'Esa prenda no existe: recarga la pantalla' using hint = 'recepcion_prenda_ajena';
  end if;
  -- La prenda es de lo que se recibe: de la categoría de una línea del envío, de la guía o de fuera de ella.
  if not exists (select 1 from retail.despacho_items di where di.despacho_id = p_despacho_id and di.categoria_id = v_categoria)
     and not exists (select 1 from retail.despacho_conteos k where k.despacho_id = p_despacho_id and k.categoria_id = v_categoria) then
    raise exception 'Esa prenda no es de este envío: recarga la pantalla' using hint = 'recepcion_prenda_ajena';
  end if;

  -- Detrás de las que ya tiene; la primera que se anota es la principal solo si la prenda no tiene una.
  select coalesce(max(f.orden) + 1, 0), coalesce(bool_or(f.es_principal), false) into v_desde, v_hay_principal
    from retail.producto_fotos f where f.producto_id = p_producto_id;

  for v_foto in select x from jsonb_array_elements(p_fotos) x loop
    v_url := nullif(btrim(v_foto ->> 'url'), '');
    v_color := nullif(btrim(v_foto ->> 'color_codigo'), '');
    -- La dirección pública de un archivo del almacén de fotos de prendas, y ese archivo existe (la misma lectura que `registrar_recorte`).
    v_ruta := substring(split_part(coalesce(v_url, ''), '?', 1) from '/storage/v1/object/public/retail-productos-fotos/(.+)$');
    if v_ruta is null or not exists (select 1 from storage.objects o where o.bucket_id = 'retail-productos-fotos' and o.name = v_ruta) then
      raise exception 'Una foto no llegó al almacén: vuelve a subirla' using hint = 'recepcion_foto_no_existe';
    end if;
    if v_color is not null and not exists (select 1 from retail.colores c where c.codigo = v_color) then
      raise exception 'Ese color ya no existe: recarga la pantalla' using hint = 'recepcion_foto_color';
    end if;
    if exists (select 1 from retail.producto_fotos f where f.producto_id = p_producto_id and f.url = v_url) then
      v_ya_estaban := v_ya_estaban + 1;
      continue;
    end if;
    insert into retail.producto_fotos (producto_id, url, orden, es_principal, color_codigo)
    values (p_producto_id, v_url, v_desde + v_anotadas, not v_hay_principal and v_anotadas = 0, v_color);
    v_anotadas := v_anotadas + 1;
  end loop;

  -- Quién las guardó queda en la actividad del envío.
  if v_anotadas > 0 then
    begin
      perform retail.fn_actividad_anotar(
        'recibir', 'despacho_fotos_anotadas',
        'guardó ' || v_anotadas || case when v_anotadas = 1 then ' foto de ' else ' fotos de ' end || coalesce(v_referencia, 'una prenda')
          || ' en ' || retail.fn_envio_numero_texto(v_despacho.numero),
        v_actor, retail.fn_actividad_terminal_ahora(), v_despacho.ubicacion_destino_id, null,
        'despachos', p_despacho_id::text, now(),
        jsonb_build_object('despacho_id', p_despacho_id, 'producto_id', p_producto_id, 'fotos', v_anotadas),
        'vivo');
    exception when others then
      raise warning 'actividad: no se anotaron las fotos de una prenda del envío % (%)', p_despacho_id, sqlerrm;
    end;
  end if;

  return jsonb_build_object('anotadas', v_anotadas, 'ya_estaban', v_ya_estaban);
end;
$$;

comment on function retail.anotar_fotos_al_recibir(uuid, uuid, jsonb) is
  'ADR-0737: las fotos de la prenda que se recibe, anotadas en producto_fotos por quien recibe (sin el permiso del catálogo ni revisión). Solo suma, detrás de las que ya tiene; la principal solo si no había.';

revoke all on function retail.anotar_fotos_al_recibir(uuid, uuid, jsonb) from public, anon;
grant execute on function retail.anotar_fotos_al_recibir(uuid, uuid, jsonb) to authenticated, service_role;

reset search_path;
reset lock_timeout;
