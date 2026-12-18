-- ============================================================================
-- 20261217224000 — La guía en auto o moto sin vehículo ni conductor, y la guía dada de baja en SUNAT (ADR-0748, act. 2026-12-17 d)
--
-- EL PROBLEMA PRIMERO. (1) En un auto o una moto (categoría M1 o L) SUNAT no admite la placa ni el conductor junto a la marca (T003-1,
-- rechazada): la hoja igual los pedía, y la base los exigía para todo transporte privado. Felipe: «si es un auto privado no es necesario que
-- salga para seleccionar los datos, está de más». (2) Una guía aceptada que hay que anular (no salió la caja, o cambió el destinatario) no
-- tenía cómo: SUNAT solo deja darla de baja en SUNAT Operaciones en Línea con la clave SOL (RS 255-2015, art. 8, texto de la RS 000123-2022), y
-- Lucode no tiene servicio para eso. El ERP la seguía mostrando «Aceptada» y el traslado no podía sacar otra.
--
-- CONTRATO (Liskov)
--   PROMETE: `reservar_guia_remision` acepta `p_auto_o_moto`: con él, la guía privada no lleva ni guarda vehículo ni conductor (solo la marca
--            M1 o L). Sin él, lo de antes (vehículo y conductor guardados, la marca la dice el vehículo). Una guía dada de baja se vuelve a
--            emitir con el SIGUIENTE número de su serie, como una rechazada, y la baja queda en `rechazos` con `tipo: baja`.
--            `registrar_baja_guia_remision` anota que una guía ACEPTADA se dio de baja en SUNAT (qué pasó, quién y cuándo): la sede que la
--            envió o un líder, una sola vez. Una guía dada de baja no vuelve atrás con una respuesta tardía de Lucode, y su traslado vuelve a
--            la lista de los que no tienen guía.
--   ASUME:   la baja ya se hizo en SUNAT Operaciones en Línea: el ERP la anota, no la manda (no hay servicio para eso).
--   NO HACE: no da de baja nada en SUNAT; no borra la guía (queda con su número, su XML y su constancia).
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Una guía privada sin vehículo ni conductor que no es de auto o moto: el `check` por modalidad.
--   · Una guía «dada de baja» sin fecha de baja, o con fecha de baja y otro estado: `guias_remision_baja_completa`.
--   · Una baja de una guía que SUNAT no aceptó (no hay nada que dar de baja) o de otra sede.
--
-- CÓMO VERIFICAR. pnpm pruebas:guia-de-remision-traslados
-- CÓMO SE PEGA. En DOS PARTES, en orden, cada una con su `lock_timeout` y repetible: la 1 cambia la tabla (columnas y `check`); la 2, las
-- funciones. Sin políticas.
-- ============================================================================
set search_path = retail, public, extensions;

-- ===== PARTE 1 · la guía admite el auto o la moto sin vehículo, y la baja =====
set lock_timeout = '3s';

alter table retail.guias_remision
  add column if not exists baja_motivo text,
  add column if not exists baja_en timestamptz,
  add column if not exists baja_por uuid;
alter table retail.guias_remision
  drop constraint if exists guias_remision_estado_check,
  drop constraint if exists guias_remision_segun_modalidad,
  drop constraint if exists guias_remision_baja_completa;
alter table retail.guias_remision
  add constraint guias_remision_estado_check check (estado in ('pendiente', 'enviado', 'aceptado', 'rechazado', 'anulado')),
  -- Público: transportista y fecha de entrega. Privado: fecha de inicio y, salvo en un auto o una moto, vehículo y conductor.
  add constraint guias_remision_segun_modalidad check (
    (modalidad_transporte = '01' and transportista_ruc is not null and transportista is not null and fecha_entrega_transportista is not null)
    or (modalidad_transporte = '02' and fecha_inicio_traslado is not null and (vehiculo_m1_l or (vehiculo is not null and conductor is not null)))),
  add constraint guias_remision_baja_completa check ((estado = 'anulado') = (baja_en is not null) and (baja_en is null) = (baja_motivo is null));
comment on column retail.guias_remision.baja_motivo is
  'Por qué se dio de baja en SUNAT Operaciones en Línea (RS 255-2015, art. 8): «No se inició el traslado» o «Cambió el destinatario» (20261217224000).';
comment on column retail.guias_remision.baja_en is 'Cuándo se anotó en el ERP que la guía se dio de baja en SUNAT.';
comment on column retail.guias_remision.baja_por is 'Quién anotó la baja (el responsable del combo, `fn_actor_persona_id(true)`).';

-- ===== PARTE 2 · las funciones =====
set lock_timeout = '3s';

-- La de 14 argumentos se reemplaza por la de 15: dos con el mismo nombre confundirían a la API («Could not choose a best candidate»). La web
-- publicada la llama con nombres y sin `p_auto_o_moto`, que tiene valor por defecto: sigue andando.
drop function if exists retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid);

create or replace function retail.reservar_guia_remision(
  p_transferencia_id uuid default null,
  p_guia_id uuid default null,
  p_ubicacion_origen_id uuid default null,
  p_ubicacion_destino_id uuid default null,
  p_lineas jsonb default null,
  p_modalidad text default '01',
  p_transportista_ruc text default null,
  p_placa text default null,
  p_conductor_documento text default null,
  p_fecha date default null,
  p_peso_bruto numeric default null,
  p_bultos integer default null,
  p_observaciones text default null,
  p_clave uuid default null,
  p_auto_o_moto boolean default null
) returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_hoy date := retail.fn_hoy_lima();
  v_antes_id uuid;
  v_antes_estado text;
  v_antes_transferencia uuid;
  v_antes_origen uuid;
  v_antes_destino uuid;
  v_transferencia uuid;
  v_t_id uuid;
  v_t_anulado timestamptz;
  v_origen uuid;
  v_destino uuid;
  v_transportista jsonb;
  v_transportista_ruc text;
  v_vehiculo jsonb;
  v_conductor jsonb;
  v_m1_l boolean := false;
  v_tr record;
  v_ve record;
  v_co record;
  v_empresa record;
  v_partida record;
  v_llegada record;
  v_serie text;
  v_numero integer;
  v_items jsonb;
  v_guia uuid;
  v_placa text := upper(regexp_replace(coalesce(p_placa, ''), '[[:space:]-]', '', 'g'));
begin
  v_actor := retail.fn_actor_persona_id(true);

  -- 1. ¿Qué guía es? Una ya guardada (para corregirla), la de un traslado, o una nueva sin traslado.
  if p_guia_id is not null then
    for v_antes_id, v_antes_estado, v_antes_transferencia, v_antes_origen, v_antes_destino in
        select g.id, g.estado, g.transferencia_id, g.ubicacion_origen_id, g.ubicacion_destino_id from retail.guias_remision g where g.id = p_guia_id for update loop
      exit;
    end loop;
    if v_antes_id is null then
      raise exception 'No encontramos esa guía';
    end if;
    v_transferencia := v_antes_transferencia;
  else
    v_transferencia := p_transferencia_id;
  end if;

  -- Una guía sin traslado se pide con su clave: si ya llegó (doble clic, reintento), es esa misma guía. Dos pedidos a la vez con la misma
  -- clave hacen cola en el candado y el segundo la encuentra.
  if p_guia_id is null and v_transferencia is null and p_clave is not null then
    perform pg_advisory_xact_lock(hashtext('guia_remision:' || p_clave::text));
    for v_antes_id, v_antes_estado, v_antes_origen, v_antes_destino in
        select g.id, g.estado, g.ubicacion_origen_id, g.ubicacion_destino_id from retail.guias_remision g where g.clave_emision = p_clave for update loop
      exit;
    end loop;
  end if;

  if v_transferencia is not null then
    -- El traslado se bloquea mientras se reserva: dos personas a la vez hacen cola y la segunda encuentra la guía de la primera.
    for v_t_id, v_origen, v_destino, v_t_anulado in
        select t.id, t.ubicacion_origen_id, t.ubicacion_destino_id, t.anulado_en from retail.transferencias t where t.id = v_transferencia for update loop
      exit;
    end loop;
    if v_t_id is null then
      raise exception 'No encontramos ese traslado';
    end if;
    if p_guia_id is null then
      for v_antes_id, v_antes_estado in select g.id, g.estado from retail.guias_remision g where g.transferencia_id = v_transferencia for update loop
        exit;
      end loop;
    end if;
  else
    if v_antes_id is not null and p_ubicacion_origen_id is not null and p_ubicacion_origen_id <> v_antes_origen then
      raise exception 'La sede que envía no se cambia: la serie de la guía es suya';
    end if;
    v_origen := coalesce(v_antes_origen, p_ubicacion_origen_id);
    v_destino := coalesce(p_ubicacion_destino_id, v_antes_destino);
    if v_origen is null or v_destino is null then
      raise exception 'Elige de qué sede sale la caja y a cuál llega';
    end if;
    if v_origen = v_destino then
      raise exception 'La sede que envía y la que recibe no pueden ser la misma';
    end if;
  end if;

  if not (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(v_origen)) then
    raise exception 'Solo la sede que envía, o un líder, puede emitir esta guía' using errcode = '42501';
  end if;
  if v_t_anulado is not null then
    raise exception 'Este traslado está anulado: no lleva guía';
  end if;

  -- Una guía que ya está en manos de SUNAT (enviada o aceptada) no se toca: se devuelve tal cual.
  if v_antes_id is not null and v_antes_estado in ('enviado', 'aceptado') then
    return v_antes_id;
  end if;

  -- 2. Lo que se valida, con las frases de la hoja.
  if p_modalidad is null or p_modalidad not in ('01', '02') then
    raise exception 'Elige cómo viaja la caja: con una empresa de transporte o en vehículo propio';
  end if;
  if p_fecha is null or p_fecha < v_hoy then
    raise exception '%', case when p_modalidad = '01' then 'La fecha en que se entrega la caja al transportista no puede ser anterior a hoy'
                              else 'La fecha en que sale la caja no puede ser anterior a hoy' end;
  end if;
  if p_fecha > v_hoy + 1 then
    raise exception '%', case when p_modalidad = '01' then 'La caja se entrega hoy o mañana: la guía no vale para después'
                              else 'La caja sale hoy o mañana: la guía no vale para después' end;
  end if;
  -- «NaN» es mayor que cualquier número para Postgres, y 0.0004 se guardaría como 0.
  if p_peso_bruto is null or p_peso_bruto = 'NaN'::numeric or p_peso_bruto < 0.001 then
    raise exception 'Falta el peso de la caja en kilos';
  end if;
  if p_peso_bruto >= 100000 then
    raise exception 'Ese peso no parece una caja';
  end if;
  if p_bultos is null or p_bultos < 1 then
    raise exception 'Falta cuántos bultos van';
  end if;
  if p_bultos >= 10000 then
    raise exception 'Esos bultos no parecen una caja';
  end if;
  if length(btrim(coalesce(p_observaciones, ''))) > 250 then
    raise exception 'La nota no puede pasar de 250 letras';
  end if;

  if p_modalidad = '01' then
    for v_tr in select t.ruc, t.razon_social, t.numero_registro_mtc, t.numero_autorizacion, t.codigo_entidad_autorizadora
                  from retail.transportistas t where t.ruc = p_transportista_ruc and t.activo loop
      exit;
    end loop;
    if v_tr.ruc is null then
      raise exception 'Ese transportista no está registrado' using hint = 'transportista_desconocido';
    end if;
    v_transportista_ruc := v_tr.ruc;
    v_transportista := jsonb_build_object('ruc', v_tr.ruc, 'denominacion', v_tr.razon_social, 'numero_registro_mtc', v_tr.numero_registro_mtc,
                                          'numero_autorizacion', v_tr.numero_autorizacion, 'codigo_entidad_autorizadora', v_tr.codigo_entidad_autorizadora);
  elsif coalesce(p_auto_o_moto, false) then
    -- En un auto o una moto (categoría M1 o L) la guía no lleva placa ni conductor: SUNAT los rechaza junto a la marca (errores 3354 y
    -- 3455, T003-1). No se piden ni se guardan (Felipe 2026-12-17: «si es un auto privado no es necesario que salga para seleccionar los datos»).
    v_m1_l := true;
    v_vehiculo := null;
    v_conductor := null;
  else
    for v_ve in select v.placa, v.categoria_m1_l from retail.vehiculos v where v.placa = v_placa and v.activo loop
      exit;
    end loop;
    if v_ve.placa is null then
      raise exception 'Ese vehículo no está registrado' using hint = 'vehiculo_desconocido';
    end if;
    for v_co in select c.tipo_documento, c.numero_documento, c.nombres, c.apellidos, c.licencia
                  from retail.conductores c where c.numero_documento = upper(btrim(coalesce(p_conductor_documento, ''))) and c.activo loop
      exit;
    end loop;
    if v_co.numero_documento is null then
      raise exception 'Ese conductor no está registrado' using hint = 'conductor_desconocido';
    end if;
    v_vehiculo := jsonb_build_object('placa', v_ve.placa);
    v_m1_l := v_ve.categoria_m1_l;
    v_conductor := jsonb_build_object('tipo_documento', v_co.tipo_documento, 'numero_documento', v_co.numero_documento,
                                      'nombres', v_co.nombres, 'apellidos', v_co.apellidos, 'licencia', v_co.licencia);
  end if;

  for v_empresa in select c.ruc, c.razon_social from retail.configuracion_empresa c limit 1 loop
    exit;
  end loop;
  if v_empresa.ruc is null or v_empresa.ruc !~ '^[0-9]{11}$' or btrim(coalesce(v_empresa.razon_social, '')) = '' then
    raise exception 'Faltan el RUC y el nombre de la empresa en la configuración' using hint = 'empresa_sin_datos';
  end if;

  for v_partida in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_origen loop
    exit;
  end loop;
  if coalesce(v_partida.direccion, '') = '' or coalesce(v_partida.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_partida.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', coalesce(v_partida.nombre, 'elegida')
      using hint = 'sede_sin_datos_de_guia';
  end if;

  for v_llegada in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_destino loop
    exit;
  end loop;
  if coalesce(v_llegada.direccion, '') = '' or coalesce(v_llegada.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_llegada.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', coalesce(v_llegada.nombre, 'elegida')
      using hint = 'sede_sin_datos_de_guia';
  end if;

  -- 3. Lo que va. Del traslado: una línea por prenda. Sin traslado: una línea por categoría (Felipe 2026-12-16).
  if v_transferencia is not null then
    v_items := (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'codigo_interno', coalesce(va.codigo, va.sku, left(va.id::text, 8)),
                 'descripcion', btrim(p.referencia || coalesce(' ' || co.nombre, '') || coalesce(' talla ' || ta.valor, '')),
                 'unidad_de_medida', 'NIU',
                 'cantidad', x.cantidad)
               order by p.referencia, va.codigo), '[]'::jsonb)
        from (select ti.variante_id, sum(ti.cantidad)::integer as cantidad
                from retail.transferencia_items ti where ti.transferencia_id = v_transferencia group by ti.variante_id) x
        join retail.variantes va on va.id = x.variante_id
        join retail.productos p on p.id = va.producto_id
        left join retail.colores co on co.codigo = va.color_codigo
        left join retail.tallas ta on ta.id = va.talla_id);
    if jsonb_array_length(v_items) = 0 then
      raise exception 'Este traslado no tiene prendas: no hay nada que declarar en la guía';
    end if;
  elsif p_lineas is null and v_antes_id is not null then
    -- Corregir sin decir las líneas (volver a enviar otro día): se quedan las que tenía.
    v_items := (select g.items from retail.guias_remision g where g.id = v_antes_id);
  else
    if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
      raise exception 'Agrega al menos una categoría con su cantidad';
    end if;
    if jsonb_array_length(p_lineas) > 50 then
      raise exception 'Una guía lleva como mucho 50 líneas';
    end if;
    if exists (select 1 from jsonb_array_elements(p_lineas) l
                where jsonb_typeof(l) <> 'object' or coalesce(l ->> 'cantidad', '') !~ '^[0-9]{1,5}$' or (l ->> 'cantidad')::integer < 1) then
      -- El mismo tope de la hoja (/chaos 2026-12-16: la base aceptaba 999 999).
      raise exception 'Cada categoría lleva una cantidad de 1 a 99999';
    end if;
    if exists (select 1 from jsonb_array_elements(p_lineas) l
                 left join retail.categorias c on c.id::text = l ->> 'categoria_id' and c.activo
                where c.id is null) then
      raise exception 'Una de las categorías ya no existe';
    end if;
    v_items := (
      select jsonb_agg(jsonb_build_object('codigo_interno', coalesce(c.prefijo, left(c.id::text, 8)), 'descripcion', c.nombre,
                                          'unidad_de_medida', 'NIU', 'cantidad', x.cantidad, 'categoria_id', c.id) order by c.nombre)
        from (select l ->> 'categoria_id' as categoria_id, sum((l ->> 'cantidad')::integer)::integer as cantidad
                from jsonb_array_elements(p_lineas) l group by 1) x
        join retail.categorias c on c.id::text = x.categoria_id);
  end if;

  -- 4. Pendiente: se corrige lo que dirá, con el mismo número y sin tocar la serie (Lucode nunca la tuvo). Rechazada o dada de baja: SUNAT
  --    ya conoce ese número, así que la guía nueva sale con el SIGUIENTE número de la serie y el anterior queda anotado en `rechazos`, con su
  --    tipo (`rechazo` o `baja`). En todos los casos se emite HOY.
  if v_antes_id is not null then
    if v_antes_estado in ('rechazado', 'anulado') then
      for v_serie, v_numero in select sg.serie, sg.siguiente_numero from retail.series_guias sg where sg.ubicacion_id = v_origen for update loop
        exit;
      end loop;
      if v_serie is null then
        raise exception 'La sede % no tiene serie de guías', v_partida.nombre using hint = 'sede_sin_serie_de_guia';
      end if;
      update retail.series_guias set siguiente_numero = v_numero + 1, updated_at = now() where ubicacion_id = v_origen;
      update retail.guias_remision g
         set rechazos = g.rechazos || jsonb_build_array(jsonb_build_object(
               'tipo', case when g.estado = 'anulado' then 'baja' else 'rechazo' end,
               'serie', g.serie, 'numero', g.numero, 'fecha_emision', g.fecha_emision,
               'motivo', case when g.estado = 'anulado' then g.baja_motivo else g.motivo_rechazo end,
               'entorno', g.entorno_transmision,
               'rechazada_en', case when g.estado = 'anulado' then g.baja_en else coalesce(g.ultimo_intento_en, g.updated_at) end,
               -- Lo que SUNAT y Lucode dejaron de esa guía no se pierde al volver a emitir: una dada de baja fue un documento válido.
               'baja_por', g.baja_por, 'hash', g.hash, 'xml_url', g.xml_url, 'cdr_url', g.cdr_url, 'pdf_url', g.pdf_url)),
             serie = v_serie, numero = v_numero, estado = 'pendiente', entorno_transmision = null, hash = null, xml_url = null,
             cdr_url = null, pdf_url = null, respuesta_lucode = null, motivo_rechazo = null, intentos_transmision = 0,
             ultimo_intento_en = null, ultimo_error = null, baja_motivo = null, baja_en = null, baja_por = null
       where g.id = v_antes_id;
    end if;
    update retail.guias_remision
       set fecha_emision = v_hoy,
           ubicacion_destino_id = v_destino,
           modalidad_transporte = p_modalidad,
           fecha_entrega_transportista = case when p_modalidad = '01' then p_fecha end,
           fecha_inicio_traslado = case when p_modalidad = '02' then p_fecha end,
           transportista_ruc = v_transportista_ruc,
           transportista = v_transportista,
           vehiculo = v_vehiculo,
           conductor = v_conductor,
           vehiculo_m1_l = v_m1_l,
           destinatario = jsonb_build_object('tipo_de_documento', '6', 'numero_de_documento', v_empresa.ruc, 'denominacion', v_empresa.razon_social,
                                             'direccion', v_llegada.direccion),
           punto_partida = jsonb_build_object('sede', v_partida.nombre, 'ubigeo', v_partida.ubigeo, 'direccion', v_partida.direccion,
                                              'codigo_establecimiento', v_partida.codigo_establecimiento),
           punto_llegada = jsonb_build_object('sede', v_llegada.nombre, 'ubigeo', v_llegada.ubigeo, 'direccion', v_llegada.direccion,
                                              'codigo_establecimiento', v_llegada.codigo_establecimiento),
           items = v_items, peso_bruto_total = p_peso_bruto, numero_bultos = p_bultos,
           observaciones = nullif(btrim(p_observaciones), ''), updated_at = now()
     where id = v_antes_id;
    return v_antes_id;
  end if;

  -- 5. El número: la fila de la serie se bloquea hasta el final, como en los comprobantes.
  for v_serie, v_numero in select sg.serie, sg.siguiente_numero from retail.series_guias sg where sg.ubicacion_id = v_origen for update loop
    exit;
  end loop;
  if v_serie is null then
    raise exception 'La sede % no tiene serie de guías', v_partida.nombre using hint = 'sede_sin_serie_de_guia';
  end if;
  update retail.series_guias set siguiente_numero = v_numero + 1, updated_at = now() where ubicacion_id = v_origen;

  insert into retail.guias_remision (
    transferencia_id, clave_emision, ubicacion_origen_id, ubicacion_destino_id, serie, numero, fecha_emision, modalidad_transporte,
    fecha_entrega_transportista, fecha_inicio_traslado, transportista_ruc, transportista, vehiculo, conductor, vehiculo_m1_l,
    destinatario, punto_partida, punto_llegada, items, peso_bruto_total, numero_bultos, observaciones, creado_por)
  values (
    v_transferencia, case when v_transferencia is null then p_clave end, v_origen, v_destino, v_serie, v_numero, v_hoy, p_modalidad,
    case when p_modalidad = '01' then p_fecha end, case when p_modalidad = '02' then p_fecha end,
    v_transportista_ruc, v_transportista, v_vehiculo, v_conductor, v_m1_l,
    jsonb_build_object('tipo_de_documento', '6', 'numero_de_documento', v_empresa.ruc, 'denominacion', v_empresa.razon_social,
                       'direccion', v_llegada.direccion),
    jsonb_build_object('sede', v_partida.nombre, 'ubigeo', v_partida.ubigeo, 'direccion', v_partida.direccion,
                       'codigo_establecimiento', v_partida.codigo_establecimiento),
    jsonb_build_object('sede', v_llegada.nombre, 'ubigeo', v_llegada.ubigeo, 'direccion', v_llegada.direccion,
                       'codigo_establecimiento', v_llegada.codigo_establecimiento),
    v_items, p_peso_bruto, p_bultos, nullif(btrim(p_observaciones), ''), v_actor)
  returning id into v_guia;

  return v_guia;
end;
$$;
revoke all on function retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid, boolean) from public, anon;
grant execute on function retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid, boolean) to authenticated;


-- ---------- 7. Lo que respondió SUNAT (solo el servidor) ----------
-- Una guía aceptada no retrocede (ADR-0386), y una dada de baja tampoco: una respuesta tardía de Lucode no la vuelve «aceptada».
create or replace function retail.actualizar_transmision_guia(
  p_guia_id uuid, p_estado text, p_entorno text, p_respuesta jsonb default null,
  p_hash text default null, p_xml_url text default null, p_cdr_url text default null, p_pdf_url text default null,
  p_motivo_rechazo text default null
) returns void
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actual text;
begin
  if p_estado not in ('enviado', 'aceptado', 'rechazado') then
    raise exception 'El estado % no es una respuesta de SUNAT', p_estado;
  end if;
  if p_entorno not in ('sandbox', 'produccion') then
    raise exception 'El entorno % no existe', p_entorno;
  end if;
  v_actual := (select g.estado from retail.guias_remision g where g.id = p_guia_id for update);
  if v_actual is null then
    raise exception 'No encontramos esa guía';
  end if;
  if v_actual = 'anulado' or (v_actual = 'aceptado' and p_estado <> 'aceptado') then
    return;
  end if;
  update retail.guias_remision
     set estado = p_estado,
         entorno_transmision = p_entorno,
         respuesta_lucode = coalesce(p_respuesta, respuesta_lucode),
         hash = coalesce(p_hash, hash),
         xml_url = coalesce(p_xml_url, xml_url),
         cdr_url = coalesce(p_cdr_url, cdr_url),
         pdf_url = coalesce(p_pdf_url, pdf_url),
         motivo_rechazo = case when p_estado = 'rechazado' then p_motivo_rechazo else null end,
         intentos_transmision = intentos_transmision + 1,
         ultimo_intento_en = now(),
         ultimo_error = null,
         updated_at = now()
   where id = p_guia_id;
end;
$$;
revoke all on function retail.actualizar_transmision_guia(uuid, text, text, jsonb, text, text, text, text, text) from public, anon, authenticated;
grant execute on function retail.actualizar_transmision_guia(uuid, text, text, jsonb, text, text, text, text, text) to service_role;

-- Un intento que no llegó a SUNAT: la guía sigue pendiente y queda dicho por qué. Nunca toca una aceptada ni una dada de baja.
create or replace function retail.registrar_fallo_transmision_guia(p_guia_id uuid, p_error text)
returns void
language sql
security definer
set search_path = retail, public, extensions
as $$
  update retail.guias_remision
     set intentos_transmision = intentos_transmision + 1,
         ultimo_intento_en = now(),
         ultimo_error = left(coalesce(p_error, 'Sin detalle'), 500),
         updated_at = now()
   where id = p_guia_id and estado not in ('aceptado', 'anulado')
$$;
revoke all on function retail.registrar_fallo_transmision_guia(uuid, text) from public, anon, authenticated;
grant execute on function retail.registrar_fallo_transmision_guia(uuid, text) to service_role;

-- ---------- 8. Los traslados que salieron y no tienen guía vigente ----------
-- Una guía dada de baja ya no sostiene el traslado: vuelve a la lista para sacar otra.
create or replace function retail.fn_traslados_sin_guia()
returns table (transferencia_id uuid, numero integer, ubicacion_origen_id uuid, ubicacion_destino_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select t.id, t.numero, t.ubicacion_origen_id, t.ubicacion_destino_id, t.created_at
    from retail.transferencias t
    join retail.series_guias sg on sg.ubicacion_id = t.ubicacion_origen_id and t.created_at >= sg.created_at
   where t.anulado_en is null
     and not exists (select 1 from retail.guias_remision g where g.transferencia_id = t.id and g.estado <> 'anulado')
     and (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(t.ubicacion_origen_id))
   order by t.created_at
$$;
revoke all on function retail.fn_traslados_sin_guia() from public, anon;
grant execute on function retail.fn_traslados_sin_guia() to authenticated;

-- ---------- 9. Anotar que una guía se dio de baja en SUNAT ----------
-- La baja de una GRE se hace SOLO en SUNAT Operaciones en Línea, con la clave SOL (RS 255-2015, art. 8): cuando aún no se inició el traslado,
-- o cuando cambió el destinatario antes de llegar. El ERP no puede mandarla (Lucode no tiene ese servicio); la anota, para que la guía deje de
-- valer aquí y el traslado pueda sacar otra. Idempotente: la misma baja dos veces devuelve la guía sin cambiarla.
create or replace function retail.registrar_baja_guia_remision(p_guia_id uuid, p_motivo text)
returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_id uuid;
  v_estado text;
  v_origen uuid;
  v_motivo text := case p_motivo
                     when 'no_se_inicio' then 'No se inició el traslado'
                     when 'cambio_destinatario' then 'Cambió el destinatario'
                   end;
begin
  v_actor := retail.fn_actor_persona_id(true);
  for v_id, v_estado, v_origen in
      select g.id, g.estado, g.ubicacion_origen_id from retail.guias_remision g where g.id = p_guia_id for update loop
    exit;
  end loop;
  if v_id is null then
    raise exception 'No encontramos esa guía';
  end if;
  if not (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(v_origen)) then
    raise exception 'Solo la sede que envió la guía, o un líder, la puede dar de baja' using errcode = '42501';
  end if;
  if v_estado = 'anulado' then
    return v_id;
  end if;
  if v_estado <> 'aceptado' then
    raise exception 'Solo se da de baja una guía aceptada por SUNAT: esta no lo está' using hint = 'guia_no_aceptada';
  end if;
  if v_motivo is null then
    raise exception 'Elige por qué se dio de baja: no se inició el traslado, o cambió el destinatario';
  end if;
  update retail.guias_remision
     set estado = 'anulado', baja_motivo = v_motivo, baja_en = now(), baja_por = v_actor, updated_at = now()
   where id = v_id;
  return v_id;
end;
$$;
revoke all on function retail.registrar_baja_guia_remision(uuid, text) from public, anon;
grant execute on function retail.registrar_baja_guia_remision(uuid, text) to authenticated;
