-- ============================================================================
-- 20261201163000_libro_reclamaciones_telefono_y_domicilio_opcionales.sql — CAYLA V2 · Libro de Reclamaciones · PARTE 6: teléfono y
-- domicilio opcionales (ADR-0679, actualización 2026-12-01; revisión `docs/legal/2026-12-01-libro-reclamaciones-revision.md`; Felipe
-- eligió «opcionales» el 2026-12-01)
--
-- EL PROBLEMA PRIMERO. La hoja de la tienda online no se guardaba sin teléfono ni domicilio. El reglamento (DS 011-2011-PCM, art. 5,
-- según el DS 006-2014-PCM) dice que la hoja se tiene por no presentada solo si faltan el nombre, el DNI, el domicilio O el correo, la
-- fecha o el detalle. Pedir más como obligatorio es poner una traba que la ley no pone (y el art. 4 pide al proveedor ayudar a que el
-- reclamo entre). El correo sigue obligatorio: es por donde se manda la copia y la respuesta (art. 4-B y art. 6).
--
-- ANALOGÍA CAYLA. En el libro de papel de la tienda, si la clienta no quiere dejar su dirección, la hoja igual vale: la encargada no le
-- puede negar el libro por eso.
--
-- QUÉ HACE
--   1. `hojas_reclamacion.consumidor_domicilio` y `consumidor_telefono` aceptan null. Sus restricciones de forma siguen: lo que se escribe
--      se valida igual (un check con null pasa).
--   2. `tienda_registrar_hoja_reclamacion`: vacío es null; si se escribe, se valida como antes. Lo demás de la función no cambia (se
--      partió de la definición de producción, idéntica a la de 20261118170000: md5 59c004eaed3d9f4aee5847c734f9056b).
--
-- DECIDÍ: los datos de quien representa a un menor siguen obligatorios (el reglamento los nombra uno por uno para ese caso).
-- DESCARTÉ: hacer opcional el correo (sin correo no hay cómo mandar la copia ni la respuesta del libro virtual).
--
-- PRODUCCIÓN. APLICADA el 2026-12-01 con el OK de Felipe (en una transacción, registrada con esta misma versión en
-- schema_migrations; la función quedó idéntica a la de la base local probada: md5 98c286f36eecce0a4c5b28afacb601fa). Idempotente, sin
-- políticas, sin `drop trigger`, sin `select … into` dentro de un texto entre comillas. El `alter` tocó una tabla sin filas (0 hojas).
--
-- VERIFICACIÓN (solo lectura, después de pegar):
--   select column_name, is_nullable from information_schema.columns where table_schema = 'retail' and table_name = 'hojas_reclamacion'
--      and column_name in ('consumidor_domicilio', 'consumidor_telefono');                           → las dos YES
-- ============================================================================

set search_path = retail, public, extensions;
set lock_timeout = '3s';

do $guarda$
begin
  if to_regprocedure('retail.fn_libro_reclamaciones_codigo()') is null then
    raise exception 'Faltan las partes anteriores del Libro de Reclamaciones: pega antes 20261118145000 a 20261118170000.';
  end if;
end
$guarda$;

-- ---------- 1. Las columnas ----------
alter table retail.hojas_reclamacion
  alter column consumidor_domicilio drop not null,
  alter column consumidor_telefono drop not null;

comment on column retail.hojas_reclamacion.consumidor_domicilio is 'El domicilio del cliente, si lo dio (opcional desde 20261201163000: el reglamento pide domicilio O correo, y el correo es obligatorio).';
comment on column retail.hojas_reclamacion.consumidor_telefono is 'El teléfono del cliente, si lo dio (opcional desde 20261201163000).';

-- ---------- 2. Guardar la hoja ----------
create or replace function retail.tienda_registrar_hoja_reclamacion(p_datos jsonb, p_usuario_web_id uuid, p_ip_hash text, p_marca uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = retail, public
as $$
declare
  v_ip text := nullif(btrim(coalesce(p_ip_hash, '')), '');
  v_id uuid;
  v_cuenta uuid;
  v_anio smallint := extract(year from (now() at time zone 'America/Lima'))::smallint;
  v_numero integer;
  v_razon text;
  v_ruc text;
  v_ubicacion uuid;
  v_ubicacion_nombre text;
  v_ubicacion_direccion text;
  v_tipo text;
  v_bien_tipo text;
  v_nombre text;
  v_tipo_doc text;
  v_doc text;
  v_domicilio text;
  v_telefono text;
  v_correo text;
  v_menor boolean;
  v_apoderado text;
  v_ap_tipo_doc text;
  v_ap_doc text;
  v_ap_domicilio text;
  v_ap_telefono text;
  v_ap_correo text;
  v_monto numeric;
  v_monto_texto text;
  v_descripcion text;
  v_detalle text;
  v_pedido text;
begin
  if p_marca is null or p_datos is null or jsonb_typeof(p_datos) <> 'object' then
    return jsonb_build_object('estado', 'invalido', 'campo', 'marca');
  end if;

  -- La misma marca: la hoja que ya se guardó (un segundo toque o un reintento), sin contarla otra vez.
  v_id := (select h.id from retail.hojas_reclamacion h where h.marca = p_marca);
  if v_id is not null then
    return jsonb_build_object('estado', 'registrada', 'id', v_id, 'repetida', true,
                              'codigo', (select h.codigo from retail.hojas_reclamacion h where h.id = v_id));
  end if;

  -- Lo que llega, limpio. Un campo que no viene o viene vacío queda null y lo frena su validación.
  v_tipo       := lower(btrim(coalesce(p_datos ->> 'tipo', '')));
  v_bien_tipo  := lower(btrim(coalesce(p_datos ->> 'bien_tipo', '')));
  v_nombre     := retail.fn_recomendacion_texto(replace(coalesce(p_datos ->> 'nombre', ''), E'\n', ' '));
  v_tipo_doc   := lower(btrim(coalesce(p_datos ->> 'tipo_documento', '')));
  v_doc        := upper(regexp_replace(coalesce(p_datos ->> 'documento', ''), '[^0-9A-Za-z]', '', 'g'));
  v_domicilio  := retail.fn_recomendacion_texto(replace(coalesce(p_datos ->> 'domicilio', ''), E'\n', ' '));
  -- Teléfono y domicilio, opcionales (art. 5 del reglamento: la hoja vale con nombre, DNI, domicilio O correo, fecha y detalle).
  v_telefono   := nullif(regexp_replace(coalesce(p_datos ->> 'telefono', ''), '[^0-9+]', '', 'g'), '');
  v_correo     := lower(btrim(coalesce(p_datos ->> 'correo', '')));
  -- Solo «true» marca a un menor: un valor raro no lanza un error, cuenta como no.
  v_menor      := coalesce(p_datos ->> 'menor_de_edad', '') = 'true';
  v_apoderado  := case when v_menor then retail.fn_recomendacion_texto(replace(coalesce(p_datos ->> 'apoderado', ''), E'\n', ' ')) end;
  -- Quien representa a un menor: los mismos datos que el consumidor (Anexo I del DS 011-2011-PCM; informe legal 2026-11-18).
  v_ap_tipo_doc  := case when v_menor then lower(btrim(coalesce(p_datos ->> 'apoderado_tipo_documento', ''))) end;
  v_ap_doc       := case when v_menor then upper(regexp_replace(coalesce(p_datos ->> 'apoderado_documento', ''), '[^0-9A-Za-z]', '', 'g')) end;
  v_ap_domicilio := case when v_menor then retail.fn_recomendacion_texto(replace(coalesce(p_datos ->> 'apoderado_domicilio', ''), E'\n', ' ')) end;
  v_ap_telefono  := case when v_menor then regexp_replace(coalesce(p_datos ->> 'apoderado_telefono', ''), '[^0-9+]', '', 'g') end;
  v_ap_correo    := case when v_menor then lower(btrim(coalesce(p_datos ->> 'apoderado_correo', ''))) end;
  v_descripcion := retail.fn_recomendacion_texto(coalesce(p_datos ->> 'bien_descripcion', ''));
  v_detalle    := retail.fn_recomendacion_texto(coalesce(p_datos ->> 'detalle', ''));
  v_pedido     := retail.fn_recomendacion_texto(coalesce(p_datos ->> 'pedido', ''));
  v_monto_texto := nullif(btrim(coalesce(p_datos ->> 'monto', '')), '');

  if v_tipo not in ('reclamo', 'queja') then
    return jsonb_build_object('estado', 'invalido', 'campo', 'tipo');
  end if;
  if v_nombre is null or char_length(v_nombre) not between 3 and 120 then
    return jsonb_build_object('estado', 'invalido', 'campo', 'nombre');
  end if;
  if v_tipo_doc not in ('dni', 'ce', 'pasaporte')
     or (v_tipo_doc = 'dni' and v_doc !~ '^[0-9]{8}$')
     or (v_tipo_doc <> 'dni' and v_doc !~ '^[A-Z0-9]{6,12}$') then
    return jsonb_build_object('estado', 'invalido', 'campo', 'documento');
  end if;
  if v_domicilio is not null and char_length(v_domicilio) not between 5 and 200 then
    return jsonb_build_object('estado', 'invalido', 'campo', 'domicilio');
  end if;
  if v_telefono is not null and v_telefono !~ '^\+?[0-9]{6,15}$' then
    return jsonb_build_object('estado', 'invalido', 'campo', 'telefono');
  end if;
  if char_length(v_correo) > 254 or v_correo !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return jsonb_build_object('estado', 'invalido', 'campo', 'correo');
  end if;
  if v_menor and (v_apoderado is null or char_length(v_apoderado) not between 3 and 120) then
    return jsonb_build_object('estado', 'invalido', 'campo', 'apoderado');
  end if;
  if v_menor and (v_ap_tipo_doc not in ('dni', 'ce', 'pasaporte')
                  or (v_ap_tipo_doc = 'dni' and v_ap_doc !~ '^[0-9]{8}$')
                  or (v_ap_tipo_doc <> 'dni' and v_ap_doc !~ '^[A-Z0-9]{6,12}$')) then
    return jsonb_build_object('estado', 'invalido', 'campo', 'apoderado_documento');
  end if;
  if v_menor and (v_ap_domicilio is null or char_length(v_ap_domicilio) not between 5 and 200) then
    return jsonb_build_object('estado', 'invalido', 'campo', 'apoderado_domicilio');
  end if;
  if v_menor and v_ap_telefono !~ '^\+?[0-9]{6,15}$' then
    return jsonb_build_object('estado', 'invalido', 'campo', 'apoderado_telefono');
  end if;
  if v_menor and (char_length(v_ap_correo) > 254 or v_ap_correo !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then
    return jsonb_build_object('estado', 'invalido', 'campo', 'apoderado_correo');
  end if;
  if v_bien_tipo not in ('producto', 'servicio') then
    return jsonb_build_object('estado', 'invalido', 'campo', 'bien_tipo');
  end if;
  if v_monto_texto is not null then
    if v_monto_texto !~ '^[0-9]{1,7}([.][0-9]{1,2})?$' then
      return jsonb_build_object('estado', 'invalido', 'campo', 'monto');
    end if;
    v_monto := v_monto_texto::numeric;
    if v_monto > 1000000 then
      return jsonb_build_object('estado', 'invalido', 'campo', 'monto');
    end if;
  end if;
  if v_descripcion is null or char_length(v_descripcion) not between 3 and 300 then
    return jsonb_build_object('estado', 'invalido', 'campo', 'bien_descripcion');
  end if;
  if v_detalle is null or char_length(v_detalle) not between 10 and 3000 then
    return jsonb_build_object('estado', 'invalido', 'campo', 'detalle');
  end if;
  if v_pedido is null or char_length(v_pedido) not between 3 and 1000 then
    return jsonb_build_object('estado', 'invalido', 'campo', 'pedido');
  end if;
  -- La firma del libro virtual: declara que lo escrito es correcto (guía del Indecopi; informe legal 2026-11-18). Solo «true».
  if coalesce(p_datos ->> 'conforme', '') <> 'true' then
    return jsonb_build_object('estado', 'invalido', 'campo', 'conforme');
  end if;

  -- La tienda: solo una de las que hoy se ven en la web (una escondida o un id cualquiera, no). Su nombre y su dirección de ese día.
  if nullif(btrim(coalesce(p_datos ->> 'ubicacion_id', '')), '') is not null then
    begin
      v_ubicacion := (p_datos ->> 'ubicacion_id')::uuid;
    exception when invalid_text_representation then
      return jsonb_build_object('estado', 'invalido', 'campo', 'ubicacion');
    end;
    if not (v_ubicacion = any (retail.fn_tienda_sedes_web())) then
      return jsonb_build_object('estado', 'invalido', 'campo', 'ubicacion');
    end if;
    for v_ubicacion_nombre, v_ubicacion_direccion in
      select coalesce(nullif(btrim(dw.nombre_web), ''), u.nombre), nullif(btrim(dw.direccion), '')
        from retail.ubicaciones u
        left join retail.ubicacion_datos_web dw on dw.ubicacion_id = u.id
       where u.id = v_ubicacion
    loop
      exit;
    end loop;
  end if;

  -- El tope por conexión (con huella). Un candado por huella: dos envíos a la vez de la misma conexión se turnan.
  if v_ip is not null then
    perform pg_advisory_xact_lock(hashtext('retail.hojas_reclamacion:' || v_ip));
    -- Pudo guardarse mientras esperaba el candado (dos toques a la vez con la misma marca).
    v_id := (select h.id from retail.hojas_reclamacion h where h.marca = p_marca);
    if v_id is not null then
      return jsonb_build_object('estado', 'registrada', 'id', v_id, 'repetida', true,
                                'codigo', (select h.codigo from retail.hojas_reclamacion h where h.id = v_id));
    end if;
    if (select count(*) from retail.hojas_reclamacion_intentos i
         where i.ip_hash = v_ip and i.creado_en > now() - interval '1 hour') >= 5 then
      return jsonb_build_object('estado', 'limite');
    end if;
    insert into retail.hojas_reclamacion_intentos (ip_hash) values (v_ip);
    delete from retail.hojas_reclamacion_intentos
     where id in (select i.id from retail.hojas_reclamacion_intentos i where i.creado_en < now() - interval '1 day' order by i.id limit 200);
  end if;

  -- La cuenta, si tiene sesión y su cuenta está abierta (si no, la hoja va sin cuenta: igual se guarda).
  if p_usuario_web_id is not null then
    v_cuenta := (select w.id from retail.cuentas_web w where w.usuario_web_id = p_usuario_web_id and w.cerrada_en is null);
  end if;

  v_razon := retail.tienda_libro_reclamaciones_datos() ->> 'razon_social';
  v_ruc := retail.tienda_libro_reclamaciones_datos() ->> 'ruc';

  -- El número, en la misma transacción: si el insert falla, el contador vuelve atrás y no queda un salto.
  v_numero := retail.fn_siguiente_correlativo('LR-' || v_anio::text);

  insert into retail.hojas_reclamacion (
    anio, numero, marca, cuenta_web_id, proveedor_razon_social, proveedor_ruc, proveedor_domicilio,
    ubicacion_id, ubicacion_nombre, ubicacion_direccion,
    consumidor_nombre, consumidor_tipo_documento, consumidor_documento, consumidor_domicilio, consumidor_telefono, consumidor_correo,
    menor_de_edad, apoderado_nombre, bien_tipo, bien_monto, bien_descripcion, tipo, detalle, pedido,
    libro_codigo, apoderado_tipo_documento, apoderado_documento, apoderado_domicilio, apoderado_telefono, apoderado_correo, conforme)
  values (
    v_anio, v_numero, p_marca, v_cuenta, v_razon, v_ruc, retail.fn_libro_reclamaciones_domicilio(),
    v_ubicacion, v_ubicacion_nombre, v_ubicacion_direccion,
    v_nombre, v_tipo_doc, v_doc, v_domicilio, v_telefono, v_correo,
    v_menor, v_apoderado, v_bien_tipo, v_monto, v_descripcion, v_tipo, v_detalle, v_pedido,
    retail.fn_libro_reclamaciones_codigo(), v_ap_tipo_doc, v_ap_doc, v_ap_domicilio, v_ap_telefono, v_ap_correo, true)
  returning id into v_id;

  return jsonb_build_object('estado', 'registrada', 'id', v_id, 'repetida', false,
                            'codigo', lpad(v_numero::text, 6, '0') || '-' || v_anio::text);
end;
$$;

-- ---------- 3. Permisos (los mismos de antes) ----------
revoke all on function retail.tienda_registrar_hoja_reclamacion(jsonb, uuid, text, uuid) from public, anon, authenticated;
grant execute on function retail.tienda_registrar_hoja_reclamacion(jsonb, uuid, text, uuid) to tienda_web;
