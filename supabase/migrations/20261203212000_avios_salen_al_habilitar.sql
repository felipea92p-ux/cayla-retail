-- ============================================================================
-- 20261203212000_avios_salen_al_habilitar.sql — CAYLA V2 (Felipe, 2026-12-03)
-- Los avíos salen del estante cuando el Taller anota «Terminé» del Habilitado
--
-- EL PROBLEMA PRIMERO. Desde 20261106003000 los avíos declarados (botones, etiquetas, cierres: `insumos.tipo = 'avio'`) salen del estante recién al CERRAR la
-- orden (`fn_descontar_avios_al_cerrar`). Mientras la orden está abierta el estante miente: dice tener los botones que ya están en el kit que acompaña al corte,
-- otra orden los cuenta como libres y una pérdida no se ve hasta semanas después. El Habilitado es justo el paso en que alguien arma ese kit y lo entrega con el
-- corte: ahí es donde de verdad salen del estante.
--
-- LA DECISIÓN (Felipe, 2026-12-03; lo que hacen Katana, «recoger», y AIMS360, «la etapa que consume»). Al anotar «Terminé» de la fase Habilitado (`clave =
-- 'habilitado'`, la hace el taller), por cada avío de la orden la META es lo que piden las prendas habilitadas HASTA AHORA: consumo por prenda × prendas de ese
-- color (o de toda la orden si el avío no tiene color) con un avance neto en Habilitado (lo deshecho resta), redondeado como el cierre (hacia arriba en un avío
-- que se cuenta entero; a 3 decimales en el resto). Sale la meta menos lo que la orden ya consumió de ese avío (consumo − devolución), el lote más antiguo primero,
-- con el candado por (avío, sede). Si el estante no alcanza, sale lo que hay, NO frena (la prenda ya se habilitó: frenarla por un dato de botones es peor que un
-- aviso) y la respuesta dice lo que faltó. Los consumos vuelven junto a los de la tela en `consumo_ids`: el «Deshacer» del aviso, que ya existía, los devuelve a su
-- lote. La lista `avios` ({insumo_id, nombre, cantidad, unidad, falto}) es para el aviso de la pantalla.
--
-- TODO CAMINO QUE BAJA LAS HABILITADAS DEVUELVE SU PARTE (revisado: `deshacer_avance`, `deshacer_termine`, «Eliminar» y «Corregir» del historial, «Restaurar»,
-- `agregar_paso_tarde`, `anular_vuelta`, `anular_produccion`, `revertir_produccion`). Se arregla en la fuente, no en el cierre: así el estante dice la verdad
-- en todo momento, no solo al final. Una sola regla, `fn_produccion_avios_al_dia`, que corre después de cada escritura del Taller sobre el Habilitado:
--   · si la meta SUBIÓ (anotar, restaurar, corregir hacia arriba) sale lo que falte hasta la meta;
--   · si la meta BAJÓ («Deshacer» suelto, «Eliminar», corregir hacia abajo) vuelve al estante lo que bajó la meta, sin pasar de lo consumido de más sobre la meta
--     nueva (si el estante no alcanzó al habilitar, no se devuelve lo que nunca salió), al lote de donde salió lo último y a su mismo costo.
-- `deshacer_termine` (el «Deshacer» del aviso) NO usa la regla: devuelve exactamente los consumos que le pasan, a su lote, enlazados con `deshace_id`, y el estante
-- queda como antes del «Terminé». Para no devolver dos veces, sus avances se deshacen con `fn_produccion_deshacer_avance(id, false)` (el cuerpo de siempre de
-- `deshacer_avance`, sin la regla); `deshacer_avance` suelto es ese mismo cuerpo con la regla.
-- Lo que no cambia: `anular_produccion` ya devuelve todo lo consumido que no es tela decidida (los avíos del kit vuelven); `revertir_produccion` no toca insumos
-- (lo cosido sigue cosido); `anular_vuelta` y `registrar_vuelta` son de un Habilitado hecho por un servicio, que no descuenta nada al habilitar (sigue como hoy:
-- al cerrar); `agregar_paso_tarde` con un Habilitado olvidado SUBE las habilitadas y no descuenta: lo completa el cierre, como hoy.
--
-- EL CIERRE NO CAMBIA. `fn_descontar_avios_al_cerrar` sigue completando hasta buenas × consumo: con el Habilitado anotado no queda nada por descontar (las buenas
-- nunca pasan de las habilitadas) y no descuenta dos veces; una orden sin Habilitado, o con el Habilitado afuera, descuenta al cerrar como siempre. El kit de una
-- prenda que se perdió después del Habilitado sigue consumido: ya se cosió o se perdió con ella.
--
-- CONTRATO (Liskov)
--   PROMETE: después de cada escritura del Taller sobre el Habilitado, el consumo neto de cada avío de la orden sigue a la meta de las habilitadas (si había con
--            qué al subir; nunca devuelve lo que no salió). Un reintento con el mismo token no descuenta dos veces (sale por «repetido» antes). Ninguna firma
--            cambia: `anotar_termine_con_tela` devuelve además `avios`, y en `consumo_ids` también los de los avíos.
--   ASUME:   quien llama tiene tomado el candado de la orden (`produccion:<id>`) y validó permisos y responsable (`fn_produccion_operar_fase`). El consumo por
--            talla (`consumo_por_talla`) no entra, como en el cierre: manda `consumo_por_prenda`.
--   NO HACE: no toca la tela (esa se mide con «cuánto quedó»), no frena por estante corto, no escribe en la nota de la orden (eso lo hace el cierre si al final
--            sigue faltando), no cambia `fn_descontar_avios_al_cerrar` ni `cerrar_produccion`.
--
-- PRODUCCIÓN. Una sola parte, re-ejecutable: solo funciones (`create or replace`) y sus permisos. Sin políticas, sin `alter`, sin `drop`. Las firmas de siempre no
-- cambian (ninguna sobrecarga nueva). Se puede pegar antes o después de publicar la web: la web de antes ya devuelve en «Deshacer» todos los `consumo_ids` que
-- recibe, y la clave `avios` nueva la ignora.
-- VERIFICACIÓN:
--   select position('fn_produccion_avios_al_dia' in pg_get_functiondef('retail.anotar_termine_con_tela(uuid,jsonb,text,date,jsonb,jsonb,uuid)'::regprocedure)) > 0;  → t
--   select count(*) from pg_proc where pronamespace = 'retail'::regnamespace and proname in ('fn_produccion_avios_meta', 'fn_produccion_avios_al_dia', 'fn_produccion_deshacer_avance');  → 3
-- CÓMO SE DESHACE: volver a pegar las definiciones de `anotar_termine_con_tela` y `deshacer_termine` de 20261031014000, `deshacer_avance` de 20261014155000 y
-- `corregir_anotacion_orden`, `eliminar_anotacion_orden` y `restaurar_anotacion_orden` de 20261029173000 (o su versión viva de antes de esta migración), y después
-- `drop function retail.fn_produccion_avios_al_dia(uuid, jsonb, uuid), retail.fn_produccion_avios_meta(uuid), retail.fn_produccion_deshacer_avance(uuid, boolean)`.
-- Lo que ya salió del estante se queda (es un consumo real); el cierre no lo vuelve a descontar.
-- ============================================================================

set lock_timeout = '3s';

-- ----------------------------------------------------------------------------
-- La meta de cada avío: lo que piden las prendas habilitadas hasta ahora ({insumo_id: meta}).
-- ----------------------------------------------------------------------------
create or replace function retail.fn_produccion_avios_meta(p_produccion_id uuid)
returns jsonb
language sql
stable
set search_path = retail, public, extensions
as $$
  -- Habilitadas = la suma neta de los avances de la fase Habilitado (un «Deshacer» o una corrección escriben su fila en negativo), por color si el avío tiene
  -- color. El redondeo es el del cierre (`fn_descontar_avios_al_cerrar`), sobre la suma de todas las filas del avío: así el cierre nunca ve un faltante de redondeo.
  select coalesce(jsonb_object_agg(t.insumo_id::text, t.meta), '{}'::jsonb)
    from (
      select pi.insumo_id,
             case when retail.fn_unidad_se_cuenta_entera(i.unidad_medida) then ceil(sum(pi.consumo_por_prenda * coalesce(h.n, 0)))
                  else round(sum(pi.consumo_por_prenda * coalesce(h.n, 0)), 3) end as meta
        from retail.produccion_insumos pi
        join retail.insumos i on i.id = pi.insumo_id and i.tipo = 'avio'
        left join lateral (
          select sum(a.cantidad) as n
            from retail.produccion_avances a
            join retail.produccion_fases f on f.id = a.fase_id
            join retail.variantes v on v.id = a.variante_id
           where f.produccion_id = p_produccion_id and f.clave = 'habilitado'
             and (pi.color_codigo is null or v.color_codigo = pi.color_codigo)
        ) h on true
       where pi.produccion_id = p_produccion_id
       group by pi.insumo_id, i.unidad_medida
    ) t;
$$;

revoke all on function retail.fn_produccion_avios_meta(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- La regla: el estante sigue a las prendas habilitadas. Sube → sale lo que falte; baja → vuelve lo que bajó.
-- ----------------------------------------------------------------------------
create or replace function retail.fn_produccion_avios_al_dia(p_produccion_id uuid, p_meta_antes jsonb, p_actor uuid)
returns jsonb
language plpgsql
set search_path = retail, public, extensions
as $$
declare
  v_ubicacion uuid; v_meta jsonb; v_a record; v_antes numeric; v_ahora numeric; v_ya numeric; v_hay numeric; v_toma numeric; v_falto numeric;
  v_devolver numeric; v_vuelve numeric; v_parte numeric; v_l record; v_previos uuid[]; v_consumos uuid[] := '{}';
  v_salieron jsonb := '[]'::jsonb; v_devueltos jsonb := '[]'::jsonb; v_movio boolean := false;
begin
  -- Solo si el Habilitado de esta orden lo hace el Taller. Un Habilitado afuera (o ninguno) sigue como antes: los avíos salen al cerrar.
  if not exists (select 1 from retail.produccion_fases f where f.produccion_id = p_produccion_id and f.clave = 'habilitado' and f.quien = 'taller') then
    return jsonb_build_object('consumo_ids', '[]'::jsonb, 'avios', '[]'::jsonb, 'devueltos', '[]'::jsonb);
  end if;
  v_ubicacion := (select p.ubicacion_id from retail.producciones p where p.id = p_produccion_id);
  v_meta := retail.fn_produccion_avios_meta(p_produccion_id);

  for v_a in
    select i.id as insumo_id, i.nombre, i.unidad_medida
      from retail.insumos i
     where i.tipo = 'avio' and i.id in (select pi.insumo_id from retail.produccion_insumos pi where pi.produccion_id = p_produccion_id)
     order by i.id
  loop
    v_antes := coalesce((coalesce(p_meta_antes, '{}'::jsonb) ->> v_a.insumo_id::text)::numeric, 0);
    v_ahora := coalesce((v_meta ->> v_a.insumo_id::text)::numeric, 0);
    if v_ahora = v_antes then
      continue;
    end if;
    -- Los candados del estante de ese avío en la sede, por avío en orden de id: el de la hoja «Tela y avíos» y del «Deshacer» ('estante:') y el del cierre
    -- ('insumo:'), siempre en ese orden. Recién con ellos tomados se lee cuánto consumió ya la orden y cuánto hay.
    perform pg_advisory_xact_lock(hashtextextended('estante:' || v_a.insumo_id::text || ':' || v_ubicacion::text, 0));
    perform pg_advisory_xact_lock(hashtextextended('insumo:' || v_a.insumo_id::text || ':' || v_ubicacion::text, 0));
    v_ya := coalesce((select sum(case when mi.tipo = 'consumo' then mi.cantidad else -mi.cantidad end) from retail.movimientos_insumo mi
                       where mi.produccion_id = p_produccion_id and mi.insumo_id = v_a.insumo_id and mi.tipo in ('consumo', 'devolucion')), 0);

    if v_ahora > v_antes then
      -- Más prendas habilitadas: sale lo que falte hasta la meta (lo ya consumido cuenta, como en el cierre). Lo que no hay, no frena: se dice.
      if v_ya >= v_ahora then
        continue;
      end if;
      v_hay := coalesce((
        select sum(l.cantidad_ingresada
                   - coalesce((select sum(m.cantidad) from retail.movimientos_insumo m where m.insumo_lote_id = l.id and m.tipo in ('consumo', 'merma')), 0)
                   + coalesce((select sum(m.cantidad) from retail.movimientos_insumo m where m.insumo_lote_id = l.id and m.tipo = 'devolucion'), 0))
          from retail.insumo_lotes l where l.insumo_id = v_a.insumo_id and l.ubicacion_id = v_ubicacion), 0);
      v_toma := least(v_ahora - v_ya, greatest(v_hay, 0));
      if retail.fn_unidad_se_cuenta_entera(v_a.unidad_medida) then
        v_toma := floor(v_toma);
      end if;
      v_falto := (v_ahora - v_ya) - v_toma;
      if v_toma > 0 then
        -- Los consumos que escribe este avío: los que no estaban antes (la orden está bajo su candado; nadie más le escribe ahora).
        v_previos := array(select mi.id from retail.movimientos_insumo mi
                            where mi.produccion_id = p_produccion_id and mi.insumo_id = v_a.insumo_id and mi.tipo = 'consumo');
        perform retail.fn_insumo_consumir_peps(p_produccion_id, v_a.insumo_id, v_ubicacion, v_toma, 'Salió con el Habilitado', p_actor);
        v_consumos := v_consumos || array(select mi.id from retail.movimientos_insumo mi
                                           where mi.produccion_id = p_produccion_id and mi.insumo_id = v_a.insumo_id and mi.tipo = 'consumo'
                                             and mi.id <> all (v_previos) order by mi.created_at, mi.id);
        v_movio := true;
      end if;
      v_salieron := v_salieron || jsonb_build_object('insumo_id', v_a.insumo_id, 'nombre', v_a.nombre, 'unidad', v_a.unidad_medida,
                                                     'cantidad', trim_scale(v_toma), 'falto', trim_scale(v_falto));
    else
      -- Menos prendas habilitadas: vuelve lo que bajó la meta, sin pasar de lo consumido de más sobre la meta nueva (lo que nunca salió no vuelve).
      v_devolver := least(v_antes - v_ahora, v_ya - v_ahora);
      if v_devolver <= 0 then
        continue;
      end if;
      v_vuelve := v_devolver;
      -- Al lote de donde salió lo último (al revés que PEPS), al costo con que salió: lo mismo que haría un «Deshacer» de ese consumo.
      for v_l in
        select mi.insumo_lote_id, mi.costo_unitario, sum(case when mi.tipo = 'consumo' then mi.cantidad else -mi.cantidad end) as neto
          from retail.movimientos_insumo mi
          join retail.insumo_lotes lo on lo.id = mi.insumo_lote_id
         where mi.produccion_id = p_produccion_id and mi.insumo_id = v_a.insumo_id and mi.tipo in ('consumo', 'devolucion')
         group by mi.insumo_lote_id, mi.costo_unitario, lo.fecha_ingreso, lo.created_at
        having sum(case when mi.tipo = 'consumo' then mi.cantidad else -mi.cantidad end) > 0
         order by max(mi.created_at) filter (where mi.tipo = 'consumo') desc nulls last, lo.fecha_ingreso desc, lo.created_at desc, mi.insumo_lote_id
      loop
        exit when v_vuelve <= 0;
        v_parte := least(v_l.neto, v_vuelve);
        insert into retail.movimientos_insumo (insumo_id, insumo_lote_id, ubicacion_id, tipo, cantidad, costo_unitario, produccion_id, usuario_id, nota)
          values (v_a.insumo_id, v_l.insumo_lote_id, v_ubicacion, 'devolucion', v_parte, v_l.costo_unitario, p_produccion_id, p_actor,
                  'Volvió al estante: hay menos prendas habilitadas');
        v_vuelve := v_vuelve - v_parte;
      end loop;
      v_movio := true;
      v_devueltos := v_devueltos || jsonb_build_object('insumo_id', v_a.insumo_id, 'nombre', v_a.nombre, 'unidad', v_a.unidad_medida,
                                                       'cantidad', trim_scale(v_devolver - v_vuelve));
    end if;
  end loop;

  -- D-47 + F3b: el costo de tela y avíos de la orden es lo consumido menos lo devuelto.
  if v_movio then
    perform retail.fn_recalcular_costo_insumos_produccion(p_produccion_id);
  end if;
  return jsonb_build_object('consumo_ids', to_jsonb(v_consumos), 'avios', v_salieron, 'devueltos', v_devueltos);
end;
$$;

revoke all on function retail.fn_produccion_avios_al_dia(uuid, jsonb, uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- «Terminé» (con su tela): en el Habilitado, además, salen los avíos del kit.
-- ----------------------------------------------------------------------------
create or replace function retail.anotar_termine_con_tela(p_fase_id uuid, p_lineas jsonb, p_nota text default null, p_hecho_en date default null,
                                                          p_fallas jsonb default null, p_tela jsonb default null, p_token uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare v_op record; v_hecho timestamptz; v_r jsonb; v_t jsonb; v_total integer; v_con_falla integer; v_hay_tela boolean; v_meta jsonb; v_av jsonb;
begin
  -- Permisos y orden en proceso primero (también para un reintento: un token no abre la puerta a quien no puede operar la orden).
  select * into v_op from retail.fn_produccion_operar_fase(p_fase_id);
  if retail.fn_produccion_envio_repetido('anotar_termine_con_tela', p_token,
       md5(row(p_fase_id, p_lineas, p_nota, p_hecho_en, p_fallas, p_tela)::text)) then
    return jsonb_build_object('repetido', true, 'fases', retail.fn_fases_de_orden(v_op.produccion_id));
  end if;
  if retail.fn_fase_es_hito(v_op.clave) then
    raise exception 'La fase «%» no cuenta prendas: se marca como hecha, no se anota «Terminé»', retail.fn_fase_nombre(v_op.clave) using hint = 'fase_es_hito';
  end if;
  if v_op.quien <> 'taller' then
    raise exception 'La fase «%» la hace %: lo que vuelve se anota en la Vuelta, no como avance', retail.fn_fase_nombre(v_op.clave), coalesce(v_op.proveedor_nombre, 'un servicio')
      using hint = 'fase_de_servicio';
  end if;
  -- Un candado por orden (ADR-0190): dos «Terminé» a la vez se forman en fila y el segundo ve el saldo real.
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_op.produccion_id::text, 0));
  -- 20261203212000: en el Habilitado se mira la meta de los avíos ANTES de anotar, para saber cuánto subió.
  if v_op.clave = 'habilitado' then
    v_meta := retail.fn_produccion_avios_meta(v_op.produccion_id);
  end if;
  v_hecho := retail.fn_produccion_fecha_real(v_op.produccion_id, p_hecho_en);
  v_r := retail.fn_produccion_escribir_termine(p_fase_id, p_lineas, p_fallas, p_nota, v_hecho, v_op.actor);
  v_total := (v_r ->> 'buenas')::integer;
  v_con_falla := (v_r ->> 'con_falla')::integer;

  v_hay_tela := p_tela is not null and jsonb_typeof(p_tela) = 'array' and jsonb_array_length(p_tela) > 0;
  if v_hay_tela then
    -- El candado de la fila de la orden, como `anotar_insumos_de_la_orden`: una hoja «Tela» abierta a la vez espera.
    perform 1 from retail.producciones p where p.id = v_op.produccion_id for update;
    v_t := retail.fn_produccion_anotar_tela(v_op.produccion_id, v_op.ubicacion_id, p_tela, 'al terminar el corte', v_op.actor, v_op.numero);
  end if;

  -- 20261203212000: el kit sale del estante con las prendas habilitadas (lo que no alcanza no frena: vuelve en `avios.falto`).
  if v_meta is not null then
    v_av := retail.fn_produccion_avios_al_dia(v_op.produccion_id, v_meta, v_op.actor);
  end if;

  -- Actividad (ADR-0207): sin montos. Si falla, lo anotado igual queda.
  begin
    perform retail.fn_actividad_anotar(
      'produccion', 'produccion_avance',
      'terminó ' || retail.fn_actividad_cuantas(v_total, 'prenda', 'prendas') || ' de ' || retail.fn_fase_nombre(v_op.clave)
        || case when v_con_falla > 0 then ' (' || retail.fn_actividad_cuantas(v_con_falla, 'con falla', 'con falla') || ')' else '' end
        || ' de la ' || retail.fn_produccion_numero_texto(v_op.numero),
      v_op.actor, retail.fn_actividad_terminal_ahora(), v_op.ubicacion_id, v_op.ubicacion_id,
      'produccion', v_op.produccion_id::text, now(),
      jsonb_build_object('produccion_id', v_op.produccion_id, 'numero', v_op.numero, 'fase_id', p_fase_id, 'fase', v_op.clave, 'cantidad', v_total,
                         'con_falla', v_con_falla, 'hecho_en', v_hecho, 'avios', coalesce(v_av -> 'avios', '[]'::jsonb)),
      'vivo');
  exception when others then
    raise warning 'actividad: no se anotó el avance de la orden % (%)', v_op.numero, sqlerrm;
  end;
  return jsonb_build_object(
    'repetido', false,
    'fases', retail.fn_fases_de_orden(v_op.produccion_id),
    'avance_ids', v_r -> 'avance_ids',
    'falla_ids', v_r -> 'falla_ids',
    -- Los consumos de la tela y los de los avíos, juntos: «Deshacer» devuelve cada uno a su lote.
    'consumo_ids', coalesce(v_t -> 'consumo_ids', '[]'::jsonb) || coalesce(v_av -> 'consumo_ids', '[]'::jsonb),
    'tela', coalesce(v_t -> 'lineas', '[]'::jsonb),
    'avios', coalesce(v_av -> 'avios', '[]'::jsonb),
    'buenas', v_total,
    'con_falla', v_con_falla);
end;
$$;

revoke all on function retail.anotar_termine_con_tela(uuid, jsonb, text, date, jsonb, jsonb, uuid) from public, anon;
grant execute on function retail.anotar_termine_con_tela(uuid, jsonb, text, date, jsonb, jsonb, uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Deshacer un avance: el cuerpo de siempre de `deshacer_avance`, con la regla de los avíos a elección de quien llama.
-- ----------------------------------------------------------------------------
create or replace function retail.fn_produccion_deshacer_avance(p_avance_id uuid, p_avios boolean)
returns jsonb
language plpgsql
set search_path = retail, public, extensions
as $$
declare v_a record; v_op record; v_motivo text; v_siguiente uuid; v_meta jsonb;
begin
  select a.id, a.fase_id, a.variante_id, a.cantidad, a.origen into v_a from retail.produccion_avances a where a.id = p_avance_id;
  if v_a.id is null then
    raise exception 'Ese avance no existe' using hint = 'avance_inexistente';
  end if;
  select * into v_op from retail.fn_produccion_operar_fase(v_a.fase_id);
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_op.produccion_id::text, 0));
  v_motivo := retail.fn_produccion_avance_deshacible(p_avance_id);
  if v_motivo = 'deshacer_origen' then
    raise exception 'Lo que volvió de un servicio o un Deshacer no se deshace: se corrige con otra anotación' using hint = v_motivo;
  elsif v_motivo = 'deshacer_ya_hecho' then
    raise exception 'Ese avance ya se deshizo' using hint = v_motivo;
  elsif v_motivo = 'deshacer_no_es_el_ultimo' then
    raise exception 'Solo se deshace el último avance de % en %: deshaz primero el más reciente',
      retail.fn_produccion_variante_texto(v_a.variante_id), retail.fn_fase_nombre(v_op.clave) using hint = v_motivo;
  elsif v_motivo = 'deshacer_ya_avanzo' then
    v_siguiente := retail.fn_produccion_fase_siguiente(v_a.fase_id);
    raise exception 'Las prendas de ese avance ya pasaron a %: no se puede deshacer',
      (select retail.fn_fase_nombre(f.clave) from retail.produccion_fases f where f.id = v_siguiente) using hint = v_motivo;
  elsif v_motivo is not null then
    raise exception 'Ese avance no se puede deshacer' using hint = v_motivo;
  end if;
  -- 20261203212000: en el Habilitado, la meta de los avíos antes de deshacer (solo si esta llamada devuelve los avíos; `deshacer_termine` los devuelve por id).
  if p_avios and v_op.clave = 'habilitado' then
    v_meta := retail.fn_produccion_avios_meta(v_op.produccion_id);
  end if;
  insert into retail.produccion_avances (fase_id, variante_id, cantidad, origen, deshace_id, hecho_por, created_at)
    values (v_a.fase_id, v_a.variante_id, -v_a.cantidad, 'deshacer', p_avance_id, v_op.actor, clock_timestamp());
  if v_meta is not null then
    perform retail.fn_produccion_avios_al_dia(v_op.produccion_id, v_meta, v_op.actor);
  end if;
  begin
    perform retail.fn_actividad_anotar(
      'produccion', 'produccion_avance_deshecho',
      'deshizo ' || retail.fn_actividad_cuantas(v_a.cantidad, 'prenda terminada', 'prendas terminadas') || ' de '
        || retail.fn_fase_nombre(v_op.clave) || ' de la ' || retail.fn_produccion_numero_texto(v_op.numero),
      v_op.actor, retail.fn_actividad_terminal_ahora(), v_op.ubicacion_id, v_op.ubicacion_id,
      'produccion', v_op.produccion_id::text, now(),
      jsonb_build_object('produccion_id', v_op.produccion_id, 'numero', v_op.numero, 'fase_id', v_a.fase_id, 'fase', v_op.clave,
                         'avance_id', p_avance_id, 'cantidad', v_a.cantidad),
      'vivo');
  exception when others then
    raise warning 'actividad: no se anotó el deshacer de la orden % (%)', v_op.numero, sqlerrm;
  end;
  return retail.fn_fases_de_orden(v_op.produccion_id);
end;
$$;

revoke all on function retail.fn_produccion_deshacer_avance(uuid, boolean) from public, anon, authenticated;

create or replace function retail.deshacer_avance(p_avance_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  -- 20261203212000: suelto, un avance del Habilitado devuelve al estante los avíos de sus prendas.
  return retail.fn_produccion_deshacer_avance(p_avance_id, true);
end;
$$;

revoke all on function retail.deshacer_avance(uuid) from public, anon;
grant execute on function retail.deshacer_avance(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- «Deshacer» del aviso: las prendas, las fallas y lo que salió del estante (tela y avíos), cada consumo a su lote.
-- ----------------------------------------------------------------------------
create or replace function retail.deshacer_termine(p_avance_ids uuid[], p_falla_ids uuid[], p_consumo_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_prod uuid; v_o record; v_id uuid; v_m record; v_neto numeric; v_actor uuid; v_devuelto numeric := 0; v_n integer := 0;
  v_tela boolean := false; v_avios boolean := false; v_que text;
begin
  -- La orden de este «Terminé»: la de la primera pieza. Todas tienen que ser de la misma.
  v_prod := coalesce(
    (select f.produccion_id from retail.produccion_avances a join retail.produccion_fases f on f.id = a.fase_id where a.id = (p_avance_ids)[1]),
    (select f.produccion_id from retail.produccion_fallas fa join retail.produccion_fases f on f.id = fa.fase_id where fa.id = (p_falla_ids)[1]),
    (select mi.produccion_id from retail.movimientos_insumo mi where mi.id = (p_consumo_ids)[1]));
  if v_prod is null then
    raise exception 'No hay nada que deshacer' using hint = 'deshacer_vacio';
  end if;
  if exists (select 1 from unnest(coalesce(p_avance_ids, '{}')) x(id)
              where not exists (select 1 from retail.produccion_avances a join retail.produccion_fases f on f.id = a.fase_id where a.id = x.id and f.produccion_id = v_prod))
     or exists (select 1 from unnest(coalesce(p_falla_ids, '{}')) x(id)
              where not exists (select 1 from retail.produccion_fallas fa join retail.produccion_fases f on f.id = fa.fase_id where fa.id = x.id and f.produccion_id = v_prod))
     or exists (select 1 from unnest(coalesce(p_consumo_ids, '{}')) x(id)
              where not exists (select 1 from retail.movimientos_insumo mi where mi.id = x.id and mi.produccion_id = v_prod and mi.tipo = 'consumo')) then
    raise exception 'Lo que quieres deshacer no es todo de la misma orden' using hint = 'deshacer_ajeno';
  end if;

  -- Los candados de siempre: la orden (la misma llave que «Terminé») y su fila (la misma que la hoja «Tela»).
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_prod::text, 0));
  select p.id, p.ubicacion_id, p.estado, p.numero into v_o from retail.producciones p where p.id = v_prod for update;
  perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
  if v_o.estado <> 'en_proceso' then
    raise exception 'La orden ya no está en proceso: no se puede deshacer' using hint = 'orden_cerrada';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién deshace' using errcode = '42501', hint = 'responsable_requerido';
  end if;

  -- Las prendas y las fallas: cada una con su regla de siempre (la última, que no haya pasado a la fase siguiente…). Los avances sin la regla de los avíos
  -- (20261203212000): lo que salió del estante con este «Terminé» vuelve abajo, consumo por consumo, y no se devuelve dos veces.
  foreach v_id in array coalesce(p_avance_ids, '{}') loop
    perform retail.fn_produccion_deshacer_avance(v_id, false);
  end loop;
  foreach v_id in array coalesce(p_falla_ids, '{}') loop
    perform retail.deshacer_falla(v_id);
  end loop;

  -- La tela y los avíos: cada consumo vuelve a su lote, una sola vez, y la orden nunca queda con más devuelto que consumido de ese insumo.
  for v_m in
    select mi.id, mi.insumo_id, mi.insumo_lote_id, mi.ubicacion_id, mi.cantidad, mi.costo_unitario, i.nombre, i.tipo
      from retail.movimientos_insumo mi join retail.insumos i on i.id = mi.insumo_id
     where mi.id = any (coalesce(p_consumo_ids, '{}')) order by mi.insumo_id, mi.id
  loop
    perform pg_advisory_xact_lock(hashtextextended('estante:' || v_m.insumo_id::text || ':' || v_m.ubicacion_id::text, 0));
    if exists (select 1 from retail.movimientos_insumo d where d.deshace_id = v_m.id) then
      raise exception '% ya volvió al estante', v_m.nombre using hint = 'deshacer_ya_hecho';
    end if;
    v_neto := coalesce((select sum(case when mi.tipo = 'consumo' then mi.cantidad else -mi.cantidad end) from retail.movimientos_insumo mi
                         where mi.produccion_id = v_prod and mi.insumo_id = v_m.insumo_id and mi.tipo in ('consumo', 'devolucion')), 0);
    if v_neto < v_m.cantidad then
      raise exception 'Ya devolviste parte de % de esta orden: deshacer devolvería de más. Corrígelo desde «Tela y avíos»', v_m.nombre
        using hint = 'deshacer_tela_ya_devuelta';
    end if;
    insert into retail.movimientos_insumo (insumo_id, insumo_lote_id, ubicacion_id, tipo, cantidad, costo_unitario, produccion_id, usuario_id, nota, deshace_id)
      values (v_m.insumo_id, v_m.insumo_lote_id, v_m.ubicacion_id, 'devolucion', v_m.cantidad, v_m.costo_unitario, v_prod, v_actor,
              'Volvió al estante al deshacer lo anotado', v_m.id);
    v_devuelto := v_devuelto + v_m.cantidad;
    v_n := v_n + 1;
    v_tela := v_tela or v_m.tipo = 'tela';
    v_avios := v_avios or v_m.tipo = 'avio';
  end loop;
  if v_n > 0 then
    perform retail.fn_recalcular_costo_insumos_produccion(v_prod);
    v_que := case when v_tela and v_avios then 'la tela y los avíos' when v_avios then 'los avíos' else 'la tela' end;
    begin
      perform retail.fn_actividad_anotar(
        'produccion', 'produccion_tela_devuelta',
        'devolvió al estante ' || v_que || ' de lo que se deshizo en la ' || retail.fn_produccion_numero_texto(v_o.numero),
        v_actor, retail.fn_actividad_terminal_ahora(), v_o.ubicacion_id, v_o.ubicacion_id,
        'produccion', v_prod::text, now(),
        jsonb_build_object('produccion_id', v_prod, 'numero', v_o.numero, 'consumo_ids', to_jsonb(p_consumo_ids), 'cantidad', v_devuelto,
                           'tela', v_tela, 'avios', v_avios),
        'vivo');
    exception when others then
      raise warning 'actividad: no se anotó la devolución de la orden % (%)', v_o.numero, sqlerrm;
    end;
  end if;
  return retail.fn_fases_de_orden(v_prod);
end;
$$;

revoke all on function retail.deshacer_termine(uuid[], uuid[], uuid[]) from public, anon;
grant execute on function retail.deshacer_termine(uuid[], uuid[], uuid[]) to authenticated;

-- ----------------------------------------------------------------------------
-- «Corregir» del historial: si toca el Habilitado, el estante sigue a lo corregido (sube o baja).
-- ----------------------------------------------------------------------------
create or replace function retail.corregir_anotacion_orden(p_ids uuid[], p_lineas jsonb, p_fallas jsonb, p_hecho_en date, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_fase uuid; v_op record; v_motivo text; v_antes jsonb; v_hecho timestamptz; v_dia_antes date; v_r jsonb; v_despues jsonb; v_pone uuid[]; v_id uuid;
  v_total_antes integer; v_total_despues integer; v_meta jsonb;
begin
  v_fase := coalesce((select a.fase_id from retail.produccion_avances a where a.id = any (p_ids) limit 1),
                     (select fa.fase_id from retail.produccion_fallas fa where fa.id = any (p_ids) limit 1));
  if v_fase is null then
    raise exception 'Esa anotación no existe' using hint = 'cambio_inexistente';
  end if;
  select * into v_op from retail.fn_produccion_operar_fase(v_fase);
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_op.produccion_id::text, 0));
  v_motivo := retail.fn_produccion_motivo_cambio(p_motivo);
  v_antes := retail.fn_produccion_termine_vivo(p_ids);
  if (p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0)
     and (p_fallas is null or jsonb_typeof(p_fallas) <> 'array' or jsonb_array_length(p_fallas) = 0) then
    raise exception 'Si no quedó nada de esa anotación, usa «Eliminar»' using hint = 'corregir_vacio';
  end if;

  -- El día: si no cambió, se queda el momento de antes (no el de hoy); si cambió, el día nuevo con las mismas reglas que «¿Cuándo lo terminaste?».
  v_dia_antes := ((v_antes ->> 'hecho')::timestamptz at time zone 'America/Lima')::date;
  if p_hecho_en is null or p_hecho_en = v_dia_antes then
    v_hecho := (v_antes ->> 'hecho')::timestamptz;
  else
    v_hecho := retail.fn_produccion_fecha_real(v_op.produccion_id, p_hecho_en);
  end if;

  -- 20261203212000: en el Habilitado, la meta de los avíos antes de corregir.
  if v_op.clave = 'habilitado' then
    v_meta := retail.fn_produccion_avios_meta(v_op.produccion_id);
  end if;
  perform retail.fn_produccion_deshacer_termine(p_ids, v_op.actor);
  v_r := retail.fn_produccion_escribir_termine(v_fase, p_lineas, p_fallas, v_antes ->> 'nota', v_hecho, v_op.actor);
  perform retail.fn_produccion_exigir_cadena(v_fase);

  v_pone := array(select jsonb_array_elements_text(v_r -> 'avance_ids')::uuid union all select jsonb_array_elements_text(v_r -> 'falla_ids')::uuid);
  v_despues := retail.fn_produccion_termine_vivo(v_pone);
  if v_despues -> 'buenas' = v_antes -> 'buenas' and v_despues -> 'fallas' = v_antes -> 'fallas'
     and ((v_despues ->> 'hecho')::timestamptz at time zone 'America/Lima')::date = v_dia_antes then
    raise exception 'No cambiaste nada: si estaba bien, cierra sin guardar' using hint = 'corregir_sin_cambios';
  end if;
  -- 20261203212000: el estante sigue a lo corregido (más habilitadas, salen; menos, vuelven).
  if v_meta is not null then
    perform retail.fn_produccion_avios_al_dia(v_op.produccion_id, v_meta, v_op.actor);
  end if;

  insert into retail.produccion_cambios (produccion_id, fase_id, accion, objeto, quita_ids, pone_ids, antes, despues, texto, hecho_por, created_at)
    values (v_op.produccion_id, v_fase, 'corregir', 'termine', p_ids, v_pone, v_antes, v_despues, v_motivo, v_op.actor, clock_timestamp())
    returning id into v_id;
  v_total_antes := coalesce((select sum((x ->> 'cantidad')::integer) from jsonb_array_elements(v_antes -> 'buenas') x), 0);
  v_total_despues := coalesce((select sum((x ->> 'cantidad')::integer) from jsonb_array_elements(v_despues -> 'buenas') x), 0);
  perform retail.fn_produccion_actividad_cambio(v_op.fase_id, v_op.actor, 'produccion_anotacion_corregida',
    'corrigió lo terminado en ' || retail.fn_fase_nombre(v_op.clave) || ' (' || v_total_antes || ' → ' || v_total_despues || '): ' || v_motivo, v_id);
  return retail.fn_fases_de_orden(v_op.produccion_id);
end;
$$;

revoke all on function retail.corregir_anotacion_orden(uuid[], jsonb, jsonb, date, text) from public, anon;
grant execute on function retail.corregir_anotacion_orden(uuid[], jsonb, jsonb, date, text) to authenticated;

-- ----------------------------------------------------------------------------
-- «Eliminar» del historial: si quita prendas del Habilitado, sus avíos vuelven al estante.
-- ----------------------------------------------------------------------------
create or replace function retail.eliminar_anotacion_orden(p_ids uuid[], p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare v_marca record; v_fase uuid; v_op record; v_motivo text; v_antes jsonb; v_id uuid; v_total integer; v_meta jsonb;
begin
  if p_ids is null or cardinality(p_ids) = 0 then
    raise exception 'Elige qué anotación quieres eliminar' using hint = 'cambio_sin_anotacion';
  end if;
  select m.id, m.fase_id, m.deshace_id, m.nota, m.created_at into v_marca from retail.produccion_fase_marcas m where m.id = p_ids[1];
  v_fase := coalesce(v_marca.fase_id,
                     (select a.fase_id from retail.produccion_avances a where a.id = any (p_ids) limit 1),
                     (select fa.fase_id from retail.produccion_fallas fa where fa.id = any (p_ids) limit 1));
  if v_fase is null then
    raise exception 'Esa anotación no existe' using hint = 'cambio_inexistente';
  end if;
  select * into v_op from retail.fn_produccion_operar_fase(v_fase);
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_op.produccion_id::text, 0));
  v_motivo := retail.fn_produccion_motivo_cambio(p_motivo);

  if v_marca.id is not null then
    -- La marca de Ploteo: la viva, una sola.
    -- 20261031160000 (ADR-0586 act. 2): quitarla es de un líder.
    if not coalesce(retail.fn_es_lider(), false) then
      raise exception 'Quitar la marca de «%» es de un líder: pídele a un líder que lo haga con su cuenta', retail.fn_fase_nombre(v_op.clave)
        using errcode = '42501', hint = 'marca_solo_lider';
    end if;
    if cardinality(p_ids) <> 1 or v_marca.deshace_id is not null then
      raise exception 'Un Deshacer no se elimina: se corrige con otra anotación' using hint = 'cambio_origen';
    end if;
    if retail.fn_produccion_marca_viva(v_fase) is distinct from v_marca.id then
      raise exception 'Esa marca ya se deshizo o se cambió: mira la historia' using hint = 'cambio_ya_deshecho';
    end if;
    insert into retail.produccion_fase_marcas (fase_id, deshace_id, hecho_por, created_at) values (v_fase, v_marca.id, v_op.actor, clock_timestamp());
    insert into retail.produccion_cambios (produccion_id, fase_id, accion, objeto, quita_ids, antes, texto, hecho_por, created_at)
      values (v_op.produccion_id, v_fase, 'eliminar', 'marca', p_ids, jsonb_build_object('fase_id', v_fase, 'hecho', v_marca.created_at, 'nota', v_marca.nota),
              v_motivo, v_op.actor, clock_timestamp())
      returning id into v_id;
    perform retail.fn_produccion_actividad_cambio(v_op.fase_id, v_op.actor, 'produccion_anotacion_eliminada', 'quitó la marca de ' || retail.fn_fase_nombre(v_op.clave) || ': ' || v_motivo, v_id);
    return retail.fn_fases_de_orden(v_op.produccion_id);
  end if;

  -- 20261203212000: en el Habilitado, la meta de los avíos antes de eliminar.
  if v_op.clave = 'habilitado' then
    v_meta := retail.fn_produccion_avios_meta(v_op.produccion_id);
  end if;
  v_antes := retail.fn_produccion_termine_vivo(p_ids);
  perform retail.fn_produccion_deshacer_termine(p_ids, v_op.actor);
  perform retail.fn_produccion_exigir_cadena(v_fase);
  -- 20261203212000: las prendas que ya no están habilitadas devuelven su kit al estante.
  if v_meta is not null then
    perform retail.fn_produccion_avios_al_dia(v_op.produccion_id, v_meta, v_op.actor);
  end if;
  insert into retail.produccion_cambios (produccion_id, fase_id, accion, objeto, quita_ids, antes, texto, hecho_por, created_at)
    values (v_op.produccion_id, v_fase, 'eliminar', 'termine', p_ids, v_antes, v_motivo, v_op.actor, clock_timestamp())
    returning id into v_id;
  v_total := coalesce((select sum((x ->> 'cantidad')::integer) from jsonb_array_elements(v_antes -> 'buenas') x), 0)
           + coalesce((select sum((x ->> 'cantidad')::integer) from jsonb_array_elements(v_antes -> 'fallas') x), 0);
  perform retail.fn_produccion_actividad_cambio(v_op.fase_id, v_op.actor, 'produccion_anotacion_eliminada',
    'eliminó ' || retail.fn_actividad_cuantas(v_total, 'prenda anotada', 'prendas anotadas') || ' de ' || retail.fn_fase_nombre(v_op.clave) || ': ' || v_motivo, v_id);
  return retail.fn_fases_de_orden(v_op.produccion_id);
end;
$$;

revoke all on function retail.eliminar_anotacion_orden(uuid[], text) from public, anon;
grant execute on function retail.eliminar_anotacion_orden(uuid[], text) to authenticated;

-- ----------------------------------------------------------------------------
-- «Restaurar» lo eliminado: si vuelven prendas al Habilitado, su kit vuelve a salir del estante.
-- ----------------------------------------------------------------------------
create or replace function retail.restaurar_anotacion_orden(p_cambio_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare v_c record; v_op record; v_motivo text; v_r jsonb; v_pone uuid[]; v_id uuid; v_marca uuid; v_meta jsonb;
begin
  select c.id, c.fase_id, c.accion, c.objeto, c.antes into v_c from retail.produccion_cambios c where c.id = p_cambio_id;
  if v_c.id is null then
    raise exception 'Ese cambio no existe' using hint = 'cambio_inexistente';
  end if;
  if v_c.accion <> 'eliminar' then
    raise exception 'Solo se restaura lo eliminado' using hint = 'restaurar_no_es_eliminar';
  end if;
  select * into v_op from retail.fn_produccion_operar_fase(v_c.fase_id);
  perform pg_advisory_xact_lock(hashtextextended('produccion:' || v_op.produccion_id::text, 0));
  v_motivo := retail.fn_produccion_motivo_cambio(p_motivo);
  if exists (select 1 from retail.produccion_cambios r where r.restaura_id = p_cambio_id) then
    raise exception 'Eso ya se restauró' using hint = 'restaurar_ya_hecho';
  end if;

  if v_c.objeto = 'marca' then
    -- 20261031160000 (ADR-0586 act. 2): restaurar una marca quitada deshace la decisión de un líder: también es de un líder.
    if not coalesce(retail.fn_es_lider(), false) then
      raise exception 'Restaurar la marca de «%» es de un líder: pídele a un líder que lo haga con su cuenta', retail.fn_fase_nombre(v_op.clave)
        using errcode = '42501', hint = 'marca_solo_lider';
    end if;
    if retail.fn_produccion_marca_viva(v_c.fase_id) is not null then
      raise exception '«%» ya está marcada como hecha', retail.fn_fase_nombre(v_op.clave) using hint = 'marca_ya_hecha';
    end if;
    insert into retail.produccion_fase_marcas (fase_id, nota, hecho_por, created_at)
      values (v_c.fase_id, v_c.antes ->> 'nota', v_op.actor, clock_timestamp()) returning id into v_marca;
    v_pone := array[v_marca];
  else
    -- 20261203212000: en el Habilitado, la meta de los avíos antes de restaurar.
    if v_op.clave = 'habilitado' then
      v_meta := retail.fn_produccion_avios_meta(v_op.produccion_id);
    end if;
    v_r := retail.fn_produccion_escribir_termine(v_c.fase_id, v_c.antes -> 'buenas',
             case when jsonb_array_length(v_c.antes -> 'fallas') > 0 then v_c.antes -> 'fallas' end,
             v_c.antes ->> 'nota', (v_c.antes ->> 'hecho')::timestamptz, v_op.actor);
    v_pone := array(select jsonb_array_elements_text(v_r -> 'avance_ids')::uuid union all select jsonb_array_elements_text(v_r -> 'falla_ids')::uuid);
    if v_meta is not null then
      perform retail.fn_produccion_avios_al_dia(v_op.produccion_id, v_meta, v_op.actor);
    end if;
  end if;

  insert into retail.produccion_cambios (produccion_id, fase_id, accion, objeto, pone_ids, despues, texto, restaura_id, hecho_por, created_at)
    values (v_op.produccion_id, v_c.fase_id, 'restaurar', v_c.objeto, v_pone, v_c.antes, v_motivo, p_cambio_id, v_op.actor, clock_timestamp())
    returning id into v_id;
  perform retail.fn_produccion_actividad_cambio(v_op.fase_id, v_op.actor, 'produccion_anotacion_restaurada',
    'restauró lo eliminado de ' || retail.fn_fase_nombre(v_op.clave) || ': ' || v_motivo, v_id);
  return retail.fn_fases_de_orden(v_op.produccion_id);
end;
$$;

revoke all on function retail.restaurar_anotacion_orden(uuid, text) from public, anon;
grant execute on function retail.restaurar_anotacion_orden(uuid, text) to authenticated;
