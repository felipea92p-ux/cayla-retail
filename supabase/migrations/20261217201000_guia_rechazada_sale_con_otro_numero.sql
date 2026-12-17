-- ============================================================================
-- 20261217201000 — Una guía que SUNAT rechazó se corrige con el siguiente número de su serie (ADR-0748, act. 2026-12-17)
--
-- EL PROBLEMA PRIMERO. La primera guía privada de producción, T003-1 (2026-12-17), salió con la marca de «auto o moto» y además con placa y
-- conductor: SUNAT la rechazó. Corregirla con el MISMO número (lo que hacía la base desde ADR-0745) depende de que Lucode acepte otra vez un
-- número que ya tiene guardado como rechazado, y Lucode contesta «fue emitido anteriormente» a un número que ya tiene (ADR-0378): la guía
-- quedaría trabada en «rechazada» sin forma de salir. Un número rechazado no existe para SUNAT, así que la corrección sale con el siguiente.
--
-- CONTRATO (Liskov)
--   PROMETE: `reservar_guia_remision` hace lo mismo que en 20261216225000, salvo al corregir una guía RECHAZADA: toma el siguiente número de la
--            serie de la sede que envía, anota el número rechazado (con su motivo, su fecha y su ambiente) en `rechazos`, y deja la guía
--            pendiente y limpia de lo que respondió SUNAT, para enviarla como un documento nuevo. Una pendiente sigue con su número.
--   ASUME:   lo mismo de antes (serie de la sede que envía; dirección, ubigeo y código de establecimiento de las dos sedes).
--   NO HACE: no borra el rechazo (queda en `rechazos`); no cambia una guía enviada o aceptada; no anula nada en SUNAT (no hace falta).
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Una guía rechazada que no se puede volver a emitir (Lucode ya tiene ese número).
--   · Dos números gastados por dos correcciones a la vez: la guía se bloquea antes que la serie, y la segunda encuentra la guía ya pendiente.
--
-- CÓMO VERIFICAR. pnpm pruebas:guia-de-remision-traslados
-- CÓMO SE PEGA. En DOS PARTES, en orden, cada una con su `lock_timeout` y repetible: la 1 agrega la columna; la 2 reemplaza la función. Sin
-- políticas.
-- ============================================================================
set search_path = retail, public, extensions;

-- ===== PARTE 1 · dónde queda anotado el número que SUNAT rechazó =====
set lock_timeout = '3s';

alter table retail.guias_remision add column if not exists rechazos jsonb not null default '[]'::jsonb;
alter table retail.guias_remision drop constraint if exists guias_remision_rechazos_lista;
alter table retail.guias_remision add constraint guias_remision_rechazos_lista check (jsonb_typeof(rechazos) = 'array');
comment on column retail.guias_remision.rechazos is
  'Los números con que esta guía salió y SUNAT rechazó, del más viejo al más nuevo: [{ serie, numero, fecha_emision, motivo, entorno, rechazada_en }]. La corrección sale con otro número (20261217201000).';

-- ===== PARTE 2 · la corrección de una rechazada sale con otro número =====
set lock_timeout = '3s';

-- ---------- 6. Reservar (o corregir) una guía, con traslado o sin él ----------
-- Idempotente como antes: una guía enviada o aceptada vuelve igual; una pendiente se corrige con el mismo número y una rechazada con el
-- siguiente de su serie (20261217201000), las dos fechadas de hoy (Lucode no acepta otro día). Con `p_transferencia_id`, la guía del traslado (sus prendas, una línea por prenda). Sin él, una guía
-- entre dos sedes que declara `p_lineas` = [{ categoria_id, cantidad }]. `p_guia_id` corrige una guía ya guardada (con o sin traslado);
-- sin `p_lineas`, la corrección conserva las líneas que tenía.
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
  p_clave uuid default null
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

  -- 4. Pendiente: se corrige lo que dirá, con el mismo número y sin tocar la serie (Lucode nunca la tuvo). Rechazada: SUNAT ya conoce
  --    ese número y Lucode lo tiene guardado como rechazado, así que la corrección sale con el SIGUIENTE número de la serie y el rechazado
  --    queda anotado en `rechazos` (T003-1, 2026-12-17). En los dos casos se emite HOY.
  if v_antes_id is not null then
    if v_antes_estado = 'rechazado' then
      for v_serie, v_numero in select sg.serie, sg.siguiente_numero from retail.series_guias sg where sg.ubicacion_id = v_origen for update loop
        exit;
      end loop;
      if v_serie is null then
        raise exception 'La sede % no tiene serie de guías', v_partida.nombre using hint = 'sede_sin_serie_de_guia';
      end if;
      update retail.series_guias set siguiente_numero = v_numero + 1, updated_at = now() where ubicacion_id = v_origen;
      update retail.guias_remision g
         set rechazos = g.rechazos || jsonb_build_array(jsonb_build_object(
               'serie', g.serie, 'numero', g.numero, 'fecha_emision', g.fecha_emision, 'motivo', g.motivo_rechazo,
               'entorno', g.entorno_transmision, 'rechazada_en', coalesce(g.ultimo_intento_en, g.updated_at))),
             serie = v_serie, numero = v_numero, estado = 'pendiente', entorno_transmision = null, hash = null, xml_url = null,
             cdr_url = null, pdf_url = null, respuesta_lucode = null, motivo_rechazo = null, intentos_transmision = 0,
             ultimo_intento_en = null, ultimo_error = null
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
revoke all on function retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid) from public, anon;
grant execute on function retail.reservar_guia_remision(uuid, uuid, uuid, uuid, jsonb, text, text, text, text, date, numeric, integer, text, uuid) to authenticated;
