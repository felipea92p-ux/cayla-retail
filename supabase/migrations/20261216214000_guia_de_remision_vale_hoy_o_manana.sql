-- ============================================================================
-- 20261216214000 — La guía de remisión vale hoy o mañana, y al corregirla se fecha de hoy (ADR-0745, actualización 2026-12-16)
--
-- EL PROBLEMA PRIMERO. Dos cosas de `reservar_guia_traslado` (20261215200000, ya en producción):
--   1. Una guía que no salió a SUNAT, o que SUNAT rechazó, conservaba su fecha de emisión original al corregirla. Lucode solo acepta la de HOY
--      («El campo fecha de emisión debe ser la fecha de hoy», comprobado en su sandbox): al día siguiente quedaba trabada para siempre.
--   2. La fecha de entrega al transportista no tenía tope: «infinity» o un año tecleado mal pasaban. Felipe (2026-12-16): la guía solo vale
--      ese día y el siguiente; y SUNAT pide enviarla antes de que salga la caja, el día de emisión o el siguiente (art. 34 de la
--      RS 097-2012, texto de la RS 000123-2022).
--
-- CONTRATO (Liskov)
--   PROMETE: lo mismo que antes (una guía por traslado, el mismo número al corregir, una enviada o aceptada no se toca) y además: la fecha de
--            entrega es hoy o mañana; corregir una guía pendiente o rechazada le pone la fecha de emisión de hoy; y un peso, unos bultos o una
--            nota imposibles se dicen con las mismas frases que la pantalla, no con el texto crudo de la tabla.
--   ASUME:   quien reenvía una guía de otro día pregunta antes a Lucode si ya la tiene (lo hace `apps/web/lib/transmitir-guia.ts`): la base
--            no puede saberlo.
--   NO HACE: no toca las guías ya guardadas ni su fecha hasta que alguien las corrija.
--
-- CÓMO VERIFICAR. pnpm pruebas:guia-de-remision-traslados
-- CÓMO SE PEGA. De una sola vez: es un `create or replace` de una función, sin tablas ni políticas. Se puede repetir.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function retail.reservar_guia_traslado(
  p_transferencia_id uuid, p_transportista_ruc text, p_fecha_entrega date,
  p_peso_bruto numeric, p_bultos integer, p_observaciones text default null
) returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_actor uuid;
  v_t record;
  v_guia uuid;
  v_antes record;
  v_tr record;
  v_empresa record;
  v_partida record;
  v_llegada record;
  v_serie text;
  v_numero integer;
  v_items jsonb;
  v_hoy date := retail.fn_hoy_lima();
begin
  v_actor := retail.fn_actor_persona_id(true);

  -- El traslado se bloquea mientras se reserva: dos personas a la vez hacen cola y la segunda encuentra la guía de la primera.
  for v_t in select t.id, t.ubicacion_origen_id, t.ubicacion_destino_id, t.anulado_en
               from retail.transferencias t where t.id = p_transferencia_id for update loop
    exit;
  end loop;
  if v_t.id is null then
    raise exception 'No encontramos ese traslado';
  end if;
  if not (retail.fn_es_lider() or retail.fn_puede_operar_ubicacion(v_t.ubicacion_origen_id)) then
    raise exception 'Solo la sede que envía, o un líder, puede emitir la guía de este traslado' using errcode = '42501';
  end if;
  if v_t.anulado_en is not null then
    raise exception 'Este traslado está anulado: no lleva guía';
  end if;

  -- Una guía que ya está en manos de SUNAT (enviada o aceptada) no se toca: se devuelve tal cual. Una pendiente o rechazada se corrige abajo.
  for v_antes in select g.id, g.estado from retail.guias_remision g where g.transferencia_id = p_transferencia_id loop
    exit;
  end loop;
  if v_antes.id is not null and v_antes.estado in ('enviado', 'aceptado') then
    return v_antes.id;
  end if;

  if p_fecha_entrega is null or p_fecha_entrega < v_hoy then
    raise exception 'La fecha en que se entrega la caja al transportista no puede ser anterior a hoy';
  end if;
  if p_fecha_entrega > v_hoy + 1 then
    raise exception 'La caja se entrega hoy o mañana: la guía no vale para después';
  end if;
  -- «NaN» es mayor que cualquier número para Postgres, y 0.0004 se guardaría como 0: los dos se dicen aquí y no en el candado de la tabla.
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

  for v_tr in select t.ruc, t.razon_social, t.numero_registro_mtc, t.numero_autorizacion, t.codigo_entidad_autorizadora
                from retail.transportistas t where t.ruc = p_transportista_ruc and t.activo loop
    exit;
  end loop;
  if v_tr.ruc is null then
    raise exception 'Ese transportista no está registrado' using hint = 'transportista_desconocido';
  end if;

  for v_empresa in select c.ruc, c.razon_social from retail.configuracion_empresa c limit 1 loop
    exit;
  end loop;
  if v_empresa.ruc is null or v_empresa.ruc !~ '^[0-9]{11}$' or btrim(coalesce(v_empresa.razon_social, '')) = '' then
    raise exception 'Faltan el RUC y el nombre de la empresa en la configuración' using hint = 'empresa_sin_datos';
  end if;

  for v_partida in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_t.ubicacion_origen_id loop
    exit;
  end loop;
  if coalesce(v_partida.direccion, '') = '' or coalesce(v_partida.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_partida.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', v_partida.nombre
      using hint = 'sede_sin_datos_de_guia';
  end if;

  for v_llegada in select u.nombre, f.direccion, f.ubigeo, f.codigo_establecimiento
                     from retail.ubicaciones u left join retail.ubicacion_datos_fiscales f on f.ubicacion_id = u.id
                    where u.id = v_t.ubicacion_destino_id loop
    exit;
  end loop;
  if coalesce(v_llegada.direccion, '') = '' or coalesce(v_llegada.ubigeo, '') !~ '^[0-9]{6}$'
     or coalesce(v_llegada.codigo_establecimiento, '') !~ '^[0-9]{4}$' then
    raise exception 'A la sede % le faltan la dirección, el ubigeo o el código de establecimiento para la guía', v_llegada.nombre
      using hint = 'sede_sin_datos_de_guia';
  end if;

  -- Las prendas que van, una línea por prenda (una variante repetida en el traslado se suma).
  v_items := (
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'codigo_interno', coalesce(va.codigo, va.sku, left(va.id::text, 8)),
               'descripcion', btrim(p.referencia || coalesce(' ' || co.nombre, '') || coalesce(' talla ' || ta.valor, '')),
               'unidad_de_medida', 'NIU',
               'cantidad', x.cantidad)
             order by p.referencia, va.codigo), '[]'::jsonb)
      from (select ti.variante_id, sum(ti.cantidad)::integer as cantidad
              from retail.transferencia_items ti where ti.transferencia_id = p_transferencia_id group by ti.variante_id) x
      join retail.variantes va on va.id = x.variante_id
      join retail.productos p on p.id = va.producto_id
      left join retail.colores co on co.codigo = va.color_codigo
      left join retail.tallas ta on ta.id = va.talla_id);
  if jsonb_array_length(v_items) = 0 then
    raise exception 'Este traslado no tiene prendas: no hay nada que declarar en la guía';
  end if;

  -- Pendiente o rechazada: se corrige lo que dirá, con el mismo número y sin tocar la serie. Se emite HOY: Lucode no acepta otro día.
  if v_antes.id is not null then
    update retail.guias_remision
       set fecha_emision = v_hoy,
           fecha_entrega_transportista = p_fecha_entrega,
           transportista_ruc = v_tr.ruc,
           transportista = jsonb_build_object('ruc', v_tr.ruc, 'denominacion', v_tr.razon_social, 'numero_registro_mtc', v_tr.numero_registro_mtc,
                                              'numero_autorizacion', v_tr.numero_autorizacion, 'codigo_entidad_autorizadora', v_tr.codigo_entidad_autorizadora),
           destinatario = jsonb_build_object('tipo_de_documento', '6', 'numero_de_documento', v_empresa.ruc, 'denominacion', v_empresa.razon_social,
                                             'direccion', v_llegada.direccion),
           punto_partida = jsonb_build_object('sede', v_partida.nombre, 'ubigeo', v_partida.ubigeo, 'direccion', v_partida.direccion,
                                              'codigo_establecimiento', v_partida.codigo_establecimiento),
           punto_llegada = jsonb_build_object('sede', v_llegada.nombre, 'ubigeo', v_llegada.ubigeo, 'direccion', v_llegada.direccion,
                                              'codigo_establecimiento', v_llegada.codigo_establecimiento),
           items = v_items, peso_bruto_total = p_peso_bruto, numero_bultos = p_bultos,
           observaciones = nullif(btrim(p_observaciones), ''), updated_at = now()
     where id = v_antes.id;
    return v_antes.id;
  end if;

  -- El número: la fila de la serie se bloquea hasta el final, como en los comprobantes.
  for v_serie, v_numero in select sg.serie, sg.siguiente_numero from retail.series_guias sg
                            where sg.ubicacion_id = v_t.ubicacion_origen_id for update loop
    exit;
  end loop;
  if v_serie is null then
    raise exception 'La sede % no tiene serie de guías', v_partida.nombre using hint = 'sede_sin_serie_de_guia';
  end if;
  update retail.series_guias set siguiente_numero = v_numero + 1, updated_at = now() where ubicacion_id = v_t.ubicacion_origen_id;

  insert into retail.guias_remision (
    transferencia_id, ubicacion_origen_id, serie, numero, fecha_emision, fecha_entrega_transportista,
    transportista_ruc, transportista, destinatario, punto_partida, punto_llegada, items,
    peso_bruto_total, numero_bultos, observaciones, creado_por)
  values (
    p_transferencia_id, v_t.ubicacion_origen_id, v_serie, v_numero, v_hoy, p_fecha_entrega,
    v_tr.ruc,
    jsonb_build_object('ruc', v_tr.ruc, 'denominacion', v_tr.razon_social, 'numero_registro_mtc', v_tr.numero_registro_mtc,
                       'numero_autorizacion', v_tr.numero_autorizacion, 'codigo_entidad_autorizadora', v_tr.codigo_entidad_autorizadora),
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
revoke all on function retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text) from public, anon;
grant execute on function retail.reservar_guia_traslado(uuid, text, date, numeric, integer, text) to authenticated;
