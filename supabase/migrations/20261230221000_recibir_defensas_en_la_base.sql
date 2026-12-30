-- ============================================================================
-- 20261230221000 — Recibir: lo que hoy cuida solo la pantalla lo cuida también la base (ADR-0781, auditoría del 2026-12-30)
--
-- EL PROBLEMA. La auditoría dejó cuatro cosas que la pantalla sola no puede garantizar:
--   1. La portada dice «falta el proveedor» de las prendas «Sin marca» y deja ese envío fuera de «Cerrar los N», aunque el cierre no lo pide
--      (`cerrar_conteo_envio` solo exige proveedor a lo que tiene marca, ADR-0752). Y no sabe cuántas dañadas hay: las cuenta «en el stock».
--   2. `guardar_conteo_envio` es «gana el último»: una pantalla que no vio que una prenda ya entró al stock la vuelve a dejar «por llevar» y
--      puede entrar dos veces. Hoy lo evita solo la pantalla.
--   3. `cancelar_recepcion_envio` no mira lo contado: entre abrir «Anular» y confirmar, otra persona puede haber empezado a contar, y su
--      conteo se descarta sin que nadie lo sepa.
--   4. El precio nuevo se guarda en una llamada y el stock en otra: si la segunda falla, el precio ya cambió y nadie lo dice.
--
-- QUÉ CAMBIA.
--   1. `fn_portada_de_recibir`: «falta el proveedor» solo de lo que tiene marca y nadie a quien proponer; y devuelve `danadas` por envío.
--      `en_stock` y `calza` no cambian (las dañadas entran, a cuarentena): la pantalla resta para decir cuántas están a la venta.
--   2. `guardar_conteo_envio`: con una versión vieja, no deja repartir de una prenda que ya entró al stock de esa línea MÁS de lo que la base
--      tiene por repartir (PT409, `recepcion_ya_entro`). Todo lo demás sigue siendo «gana el último»: dos personas contando a la vez, igual.
--   3. `cancelar_recepcion_envio` lee el encabezado `x-contadas-vistas` (opcional): lo que la hoja «Anular» dijo que se descartaba. Si ya es
--      otro número, rechaza (PT409, `envio_conteo_cambiado`). Sin el encabezado se comporta como hoy. Su firma no cambia.
--   4. `llevar_al_stock_con_precio` (nueva): cambia el precio y lleva al stock en UNA transacción, con las dos funciones de siempre y sus
--      mismas reglas (ninguna regla de precio nueva). Si el stock no entra, el precio no cambia.
--
-- QUÉ NO CAMBIA. Ninguna tabla, ninguna política, ningún disparador, ninguna firma. `llevar_al_stock_ahora` y `cambiar_precios_en_recepcion`
-- quedan como están. La web de hoy sigue funcionando con esta migración pegada: no manda el encabezado ni llama a la función nueva.
--
-- LA MIGRACIÓN VA PRIMERO. La web nueva lleva al stock con precio en UNA llamada a `llevar_al_stock_con_precio`: sin la función, eso falla.
-- Lo demás (portada, guardar, anular) funciona en cualquier orden.
-- CÓMO VERIFICAR. pnpm pruebas:recibir-defensas
-- CÓMO SE PEGA. Entera. Se puede pegar dos veces: cada parte mira si ya está. Si una de las tres funciones que se parchan cambió desde el
-- 2026-12-30 (producción y repo, comparadas ese día), aborta sin tocar nada.
-- ============================================================================
set lock_timeout = '3s';
set search_path = retail, public, extensions;

-- ---- 1. La portada: «Sin marca» no es «falta el proveedor», y las dañadas se dicen. ----
do $migracion$
declare
  v_def text := pg_get_functiondef('retail.fn_portada_de_recibir(uuid)'::regprocedure);
  v_cambios constant text[] := array[
    $v$v.producto_id, v.color_codigo, sum(r.cantidad)::integer as n$v$,
    $v$v.producto_id, v.color_codigo, sum(r.cantidad)::integer as n, coalesce(sum(r.danadas), 0)::integer as danadas$v$,
    $v$select e.despacho_id, sum(e.n)::integer as en_stock from entro e group by 1$v$,
    $v$select e.despacho_id, sum(e.n)::integer as en_stock, sum(e.danadas)::integer as danadas from entro e group by 1$v$,
    $v$             'en_stock', coalesce(s.en_stock, 0),
$v$,
    $v$             'en_stock', coalesce(s.en_stock, 0),
             'danadas', coalesce(s.danadas, 0),
$v$,
    $v$       where q.marca_id is null or retail.fn_proveedor_sugerido_en_envio(q.despacho_id, q.marca_id) is null$v$,
    $v$       where q.marca_id is not null and retail.fn_proveedor_sugerido_en_envio(q.despacho_id, q.marca_id) is null$v$
  ];
  i integer;
begin
  if position(v_cambios[array_length(v_cambios, 1)] in v_def) > 0 then
    return;
  end if;
  for i in 1 .. array_length(v_cambios, 1) / 2 loop
    if (length(v_def) - length(replace(v_def, v_cambios[2 * i - 1], ''))) <> length(v_cambios[2 * i - 1]) then
      raise exception 'fn_portada_de_recibir cambió desde que se escribió esta migración (trozo %): rehace el reemplazo desde su definición viva.', i;
    end if;
    v_def := replace(v_def, v_cambios[2 * i - 1], v_cambios[2 * i]);
  end loop;
  execute v_def;
end;
$migracion$;

-- ---- 2. Guardar lo contado: una versión vieja no vuelve a separar lo que ya entró al stock. ----
do $migracion$
declare
  v_def text := pg_get_functiondef('retail.guardar_conteo_envio(uuid,uuid,integer,jsonb,integer,integer,uuid,uuid,uuid)'::regprocedure);
  v_ancla constant text := $v$    -- Lo que había, si no es lo que viste y no es lo mismo que mandas: es lo que vas a pisar.
$v$;
  v_nuevo constant text := $v$    -- 20261230221000: quien manda una versión vieja no vio lo último de esta línea. Si reparte MÁS de una prenda que ya entró al stock de
    -- esta línea de lo que la base tiene por repartir, la devolvería a «por llevar» y podría entrar dos veces. No se guarda: la pantalla relee.
    if p_version is distinct from v_fila.version and exists (
         select 1
           from jsonb_array_elements(v_sep -> 'prendas') x
          where coalesce((x ->> 'cantidad')::integer, 0) >
                coalesce((select sum(coalesce((y ->> 'cantidad')::integer, 0))
                            from jsonb_array_elements(coalesce(v_fila.separado -> 'prendas', '[]'::jsonb)) y
                           where (y ->> 'producto_id')::uuid = (x ->> 'producto_id')::uuid), 0)
            and exists (select 1
                          from retail.despacho_recibidos r
                          join retail.variantes vr on vr.id = r.variante_id
                         where r.despacho_id = p_despacho_id
                           and r.despacho_item_id is not distinct from v_fila.despacho_item_id
                           and r.extra_posicion is not distinct from v_fila.extra_posicion
                           and vr.producto_id = (x ->> 'producto_id')::uuid)
       ) then
      raise exception 'Una parte de % ya entró al stock mientras contabas: mira lo que falta y vuelve a contar', v_donde
        using errcode = 'PT409', hint = 'recepcion_ya_entro';
    end if;
$v$;
begin
  if position('recepcion_ya_entro' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_ancla, ''))) <> length(v_ancla) then
    raise exception 'guardar_conteo_envio cambió desde que se escribió esta migración: rehace el reemplazo desde su definición viva.';
  end if;
  execute replace(v_def, v_ancla, v_nuevo || v_ancla);
end;
$migracion$;

-- ---- 3. Anular: la hoja dice cuántas contadas vio (encabezado x-contadas-vistas). Sin el encabezado, como hoy. ----
do $migracion$
declare
  v_def text := pg_get_functiondef('retail.cancelar_recepcion_envio(uuid,integer,text)'::regprocedure);
  v_ancla constant text := $v$  perform set_config('retail.cancelando', 'si', true);
$v$;
  v_nuevo constant text := $v$  -- 20261230221000: la hoja «Anular» dice cuántas prendas contadas vio, en el encabezado x-contadas-vistas (como x-responsable: no cambia la
  -- firma de la función). Si ya son otras, alguien contó mientras tanto: su conteo no se descarta sin avisar. Sin el encabezado, como siempre.
  declare
    v_vistas text := btrim(coalesce((nullif(current_setting('request.headers', true), '')::json) ->> 'x-contadas-vistas', ''));
  begin
    if v_vistas <> '' and (v_vistas !~ '^[0-9]{1,6}$' or v_vistas::integer is distinct from
         coalesce((select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = p_despacho_id), 0)::integer) then
      raise exception 'Alguien contó en este envío mientras lo anulabas: mira lo contado y decide de nuevo'
        using errcode = 'PT409', hint = 'envio_conteo_cambiado';
    end if;
  end;

$v$;
begin
  if position('x-contadas-vistas' in v_def) > 0 then
    return;
  end if;
  if (length(v_def) - length(replace(v_def, v_ancla, ''))) <> length(v_ancla) then
    raise exception 'cancelar_recepcion_envio cambió desde que se escribió esta migración: rehace el reemplazo desde su definición viva.';
  end if;
  execute replace(v_def, v_ancla, v_nuevo || v_ancla);
end;
$migracion$;

-- ---- 4. Precio y stock en una sola transacción. ----
create or replace function retail.llevar_al_stock_con_precio(
  p_despacho_id uuid,
  p_despacho_item_id uuid,
  p_extra_posicion integer,
  p_version_conteo integer,
  p_producto_id uuid,
  p_variantes jsonb,
  p_costo numeric,
  p_confirma boolean,
  p_token uuid,
  p_precios jsonb,
  p_alcance text
) returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $funcion$
declare
  v_precio jsonb;
begin
  if retail.fn_ve_modulo('recibir') is not true then
    raise exception 'Llevar al stock necesita el módulo «Recibir mercadería» en tu rol' using errcode = '42501', hint = 'recibir_sin_modulo';
  end if;
  -- El envío en exclusiva desde el principio: es el candado que toma `llevar_al_stock_ahora`. Tomarlo aquí evita que dos llamadas que
  -- empiezan compartiéndolo (el precio lo toma compartido) se esperen la una a la otra al pedirlo entero.
  perform 1 from retail.despachos d where d.id = p_despacho_id for update;

  -- Un reintento de algo que ya entró: el precio quedó aquella vez. Solo se responde lo mismo (o se rechaza, si los datos son otros).
  if exists (select 1 from retail.despacho_salidas s where s.token = p_token) then
    return retail.llevar_al_stock_ahora(p_despacho_id, p_despacho_item_id, p_extra_posicion, p_version_conteo, p_producto_id,
                                        p_variantes, p_costo, p_confirma, p_token);
  end if;

  -- Primero el precio, mientras la prenda sigue separada en este envío (después esa puerta ya no lo acepta). Valida lo de siempre.
  v_precio := retail.cambiar_precios_en_recepcion(p_despacho_id, p_producto_id, p_precios, p_alcance);

  -- Y el stock. Si algo falla aquí, el precio de arriba no queda: todo es una sola transacción.
  return retail.llevar_al_stock_ahora(p_despacho_id, p_despacho_item_id, p_extra_posicion, p_version_conteo, p_producto_id,
                                      p_variantes, p_costo, p_confirma, p_token)
         || jsonb_build_object('precio', v_precio);
end;
$funcion$;

comment on function retail.llevar_al_stock_con_precio(uuid, uuid, integer, integer, uuid, jsonb, numeric, boolean, uuid, jsonb, text) is
  'Recibir (ADR-0781): cambia el precio de venta y lleva la prenda al stock en una sola transacción. Si el stock no entra, el precio no cambia.';

revoke all on function retail.llevar_al_stock_con_precio(uuid, uuid, integer, integer, uuid, jsonb, numeric, boolean, uuid, jsonb, text) from public, anon;
grant execute on function retail.llevar_al_stock_con_precio(uuid, uuid, integer, integer, uuid, jsonb, numeric, boolean, uuid, jsonb, text) to authenticated;

notify pgrst, 'reload schema';

reset search_path;
reset lock_timeout;
