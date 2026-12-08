-- ============================================================================
-- 20261208140000_completar_el_costo_de_una_orden.sql — CAYLA V2 (ADR-0734, actividad 5a-2, decisiones 49 a 51)
-- Completar el costo de una orden que entró con costo estimado: la tela que se usó y la diferencia, al Taller ese mes
--
-- EL PROBLEMA PRIMERO. Desde la 5a-1 (`20261208001000`) una orden sin tela anotada entra al almacén con un costo estimado y queda «costo por
-- completar». Sin una salida, quedaría así para siempre: la orden ya está cerrada y las hojas de la tela («Declarar tela y avíos», «¿Cuánto quedó en el
-- estante?») solo trabajan con órdenes en proceso. Y la tela que sí se usó seguiría en el estante del Taller, como si nadie la hubiera cortado.
--
-- QUÉ CAMBIA. Felipe eligió «Una hoja nueva» y que la diferencia vaya al Taller ese mes, en una línea propia de su costo (2026-12-07):
--   1. La cuenta 6919 «Ajuste del costo estimado de las órdenes del Taller», en el costo de ventas.
--   2. `fn_costo_por_completar_de_la_orden` (lectura): si la orden está por completar, su estimado y las telas del estante del Taller.
--   3. `fn_completar_costo_vista_previa` (lectura): con las telas y los metros que se escriben, cuánto sale la tela al costo de sus lotes (PEPS), el
--      costo real por prenda y la diferencia. Valora con `fn_insumo_valor_peps`, que sigue los mismos lotes que `fn_insumo_consumir_peps` sin escribir.
--   4. `completar_costo_de_la_orden`: declara la tela que faltaba en la orden, la anota con la misma función que «¿Cuánto quedó?»
--      (`fn_produccion_anotar_tela`: candado del estante, saldo, lotes), recalcula el costo de la orden, frena si la diferencia cambió desde que se
--      mostró y cierra el estimado con el costo real y la diferencia. Todo o nada.
--   5. `fn_asientos_costo_estimado`: el día que se completa, la diferencia va del Taller a la 6919 contra la 231 (a la inversa si fue de más). Se
--      suma a `fn_asientos` con un reemplazo anclado, y su tabla avisa al diario guardado (`diario_vence`); la orden también, solo si cambia su
--      Taller o su número, lo único que el diario lee de ella.
--   6. `revertir_produccion` frena una orden cuyo costo ya se completó: la diferencia ya está en el Taller y la tela ya salió del estante.
--
-- CONTRATO (Liskov)
--   completar_costo_de_la_orden(orden, telas [{insumo_id, usado}], diferencia vista) → {costo_real_por_prenda, diferencia, tela}
--   PROMETE: si la orden está «costo por completar», cada tela alcanza en el estante y la diferencia es la que se mostró, descuenta la tela, deja el
--            costo real en la orden y el estimado completado, y la diferencia queda en el diario de ese día en el Taller. Si algo no se cumple, no
--            escribe nada.
--   ASUME:   que quien llama opera Producción en ese Taller (lo exige) y eligió quién anota (el combo «Responsable»).
--   NO HACE: no cambia el costo de las prendas (el libro, el stock, las ventas ya hechas: decisión 50) ni lo medido del modelo.
--
-- LOS CANDADOS. La orden y su estimado, `for update`: dos «Completar» de la misma orden se turnan y el segundo la encuentra completada. El estante de
-- cada tela, el de `fn_produccion_anotar_tela` (por tela y sede, en orden).
--
-- PRODUCCIÓN. Sin pegar. Va después de la 5a-1 (`20261208001000`): usa su tabla y reemplaza su texto en `revertir_produccion`. UNA parte,
-- re-ejecutable: una fila nueva en `cuentas` (si ya está, no hace nada), un disparador en la tabla de la 5a-1 (`create or replace trigger`), funciones
-- nuevas y dos reemplazos anclados (`fn_asientos`, `revertir_produccion`). Sin `alter` de tablas en uso, sin políticas y sin `drop trigger`. Lleva
-- `lock_timeout = '3s'`: si dice «lock timeout», se repite. La web de este PR puede ir antes o después: sin la migración, la página no encuentra la
-- lectura y no ofrece «Completar el costo».
-- VERIFICACIÓN (solo lectura, tras pegar):
--   select exists (select 1 from retail.cuentas where codigo = '6919' and seccion_resultados = 'costo_ventas') as cuenta,
--          position('fn_asientos_costo_estimado' in pg_get_functiondef('retail.fn_asientos(date,date,uuid)'::regprocedure)) > 0 as diario,
--          position('revertir_costo_completado' in pg_get_functiondef('retail.revertir_produccion(uuid)'::regprocedure)) > 0 as reversion;   → t | t | t
-- CÓMO SE DESHACE: los dos reemplazos se devuelven con sus textos intercambiados; la cuenta y las funciones nuevas pueden quedarse. Un costo ya
-- completado se queda así: la tela salió del estante y la diferencia está en el diario.
-- ============================================================================

set lock_timeout = '3s';

-- ---------- 1. La cuenta de la diferencia ----------
insert into retail.cuentas (codigo, nombre, tipo, seccion_resultados, orden) values
  ('6919', 'Ajuste del costo estimado de las órdenes del Taller', 'gasto', 'costo_ventas', 17)
on conflict (codigo) do nothing;

-- Un estimado que se completa mueve el diario de ese día: el guardado se marca vencido, como con el libro del costo.
create or replace trigger diario_vence after insert or delete or update on retail.produccion_costo_estimado
  for each row execute function retail.fn_diario_vence();
-- Y de la orden, el diario solo lee su Taller y su número (la glosa): la foto se vence si cambia uno de esos dos o si la orden se borra, no con
-- cada avance (un «Terminé» de una orden de otro mes marcaría ese mes como vencido sin que su diario cambie). Lo exige `pnpm pruebas:foto-diario`.
create or replace trigger diario_vence after update of ubicacion_id, numero or delete on retail.producciones
  for each row execute function retail.fn_diario_vence();

-- ---------- 2. Cuánto vale la tela que se usa, sin escribir ----------
-- Los mismos lotes y el mismo orden que `fn_insumo_consumir_peps` (el más viejo primero), sin descontar nada: lo que costaría sacar esa cantidad hoy.
-- Si los lotes no alcanzan, nulo.
create or replace function retail.fn_insumo_valor_peps(p_insumo_id uuid, p_ubicacion_id uuid, p_cantidad numeric)
returns numeric
language plpgsql
stable
set search_path = retail, public, extensions
as $$
declare
  v_lote  record;
  v_saldo numeric;
  v_toma  numeric;
  v_falta numeric := p_cantidad;
  v_valor numeric := 0;
begin
  if p_cantidad is null or p_cantidad <= 0 then
    return null;
  end if;
  for v_lote in
    select l.id, l.costo_unitario from retail.insumo_lotes l
     where l.insumo_id = p_insumo_id and l.ubicacion_id = p_ubicacion_id
     order by l.fecha_ingreso, l.created_at
  loop
    exit when v_falta <= 0;
    v_saldo := (select l.cantidad_ingresada
                       - coalesce((select sum(mi.cantidad) from retail.movimientos_insumo mi where mi.insumo_lote_id = l.id and mi.tipo in ('consumo', 'merma')), 0)
                       + coalesce((select sum(mi.cantidad) from retail.movimientos_insumo mi where mi.insumo_lote_id = l.id and mi.tipo = 'devolucion'), 0)
                  from retail.insumo_lotes l where l.id = v_lote.id);
    if v_saldo > 0 then
      v_toma := least(v_saldo, v_falta);
      v_valor := v_valor + v_toma * v_lote.costo_unitario;
      v_falta := v_falta - v_toma;
    end if;
  end loop;
  if v_falta > 0 then
    return null;
  end if;
  return v_valor;
end;
$$;
revoke all on function retail.fn_insumo_valor_peps(uuid, uuid, numeric) from public, anon, authenticated;
comment on function retail.fn_insumo_valor_peps(uuid, uuid, numeric) is
  'ADR-0734 (5a-2): lo que costaría sacar esa cantidad del estante hoy, por los mismos lotes que fn_insumo_consumir_peps (PEPS), sin escribir. Nulo si no alcanza.';

-- ---------- 3. Lo que lee la página y la hoja ----------
create or replace function retail.fn_costo_por_completar_de_la_orden(p_produccion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o record;
  v_e record;
begin
  for v_o in select p.id, p.ubicacion_id, p.costo_avios, p.costo_maquila from retail.producciones p where p.id = p_produccion_id loop
    perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
    for v_e in select e.* from retail.produccion_costo_estimado e where e.produccion_id = v_o.id and e.revertido_en is null loop
      return jsonb_build_object(
        'por_completar', v_e.completado_en is null,
        'costo_por_prenda', v_e.costo_por_prenda, 'base', v_e.base, 'buenas', v_e.buenas, 'estimado_en', v_e.estimado_en,
        'costo_real_por_prenda', v_e.costo_real_por_prenda, 'diferencia', v_e.diferencia, 'completado_en', v_e.completado_en,
        'avios', v_o.costo_avios, 'servicios', v_o.costo_maquila,
        'telas', coalesce((
          select jsonb_agg(jsonb_build_object('insumo_id', i.id, 'nombre', i.nombre, 'saldo', s.saldo) order by i.nombre)
            from retail.insumos i
           cross join lateral (select retail.fn_insumo_saldo_en(i.id, v_o.ubicacion_id) as saldo) s
           where i.tipo = 'tela' and i.archivado_at is null and s.saldo > 0), '[]'::jsonb));
    end loop;
    return jsonb_build_object('por_completar', false);
  end loop;
  raise exception 'Esa orden no existe' using hint = 'orden_inexistente';
end;
$$;
revoke all on function retail.fn_costo_por_completar_de_la_orden(uuid) from public, anon;
grant execute on function retail.fn_costo_por_completar_de_la_orden(uuid) to authenticated;
comment on function retail.fn_costo_por_completar_de_la_orden(uuid) is
  'ADR-0734 (5a-2): si la orden entró con costo estimado, su estimado (y si ya se completó, el costo real y la diferencia), y las telas con saldo en el estante de su Taller.';

-- Con las telas y los metros escritos: la tela al costo de sus lotes, el costo real por prenda y la diferencia. Lo que no alcanza, lo dice.
create or replace function retail.fn_completar_costo_vista_previa(p_produccion_id uuid, p_telas jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o      record;
  v_e      record;
  v_x      jsonb;
  v_insumo uuid;
  v_usado  numeric;
  v_valor  numeric;
  v_tela   numeric := 0;
  v_total  numeric;
  v_falta  text[] := '{}';
begin
  for v_o in select p.id, p.ubicacion_id, p.costo_avios, p.costo_maquila from retail.producciones p where p.id = p_produccion_id loop
    exit;
  end loop;
  if not found then
    raise exception 'Esa orden no existe' using hint = 'orden_inexistente';
  end if;
  perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
  for v_e in select e.* from retail.produccion_costo_estimado e
              where e.produccion_id = v_o.id and e.revertido_en is null and e.completado_en is null loop
    exit;
  end loop;
  if not found then
    return jsonb_build_object('por_completar', false);
  end if;
  for v_x in select * from jsonb_array_elements(coalesce(p_telas, '[]'::jsonb)) loop
    begin
      v_insumo := nullif(v_x ->> 'insumo_id', '')::uuid;
      v_usado := nullif(btrim(v_x ->> 'usado'), '')::numeric;
    exception when others then
      continue; -- lo que no se entiende todavía no cuenta: la hoja lo marca en su campo
    end;
    continue when v_insumo is null or v_usado is null or v_usado <= 0;
    v_valor := retail.fn_insumo_valor_peps(v_insumo, v_o.ubicacion_id, v_usado);
    if v_valor is null then
      v_falta := v_falta || (select i.nombre from retail.insumos i where i.id = v_insumo);
    else
      v_tela := v_tela + v_valor;
    end if;
  end loop;
  v_total := round(v_tela, 2) + v_o.costo_avios + v_o.costo_maquila;
  return jsonb_build_object(
    'por_completar', true, 'tela', round(v_tela, 2), 'costo_real_por_prenda', round(v_total / v_e.buenas, 2),
    'diferencia', round(v_total - v_e.costo_por_prenda * v_e.buenas, 2), 'no_alcanza', to_jsonb(v_falta));
end;
$$;
revoke all on function retail.fn_completar_costo_vista_previa(uuid, jsonb) from public, anon;
grant execute on function retail.fn_completar_costo_vista_previa(uuid, jsonb) to authenticated;
comment on function retail.fn_completar_costo_vista_previa(uuid, jsonb) is
  'ADR-0734 (5a-2): con las telas y metros escritos, la tela a costo de sus lotes, el costo real por prenda y la diferencia contra el estimado. No escribe.';

-- ---------- 4. Completar el costo ----------
create or replace function retail.completar_costo_de_la_orden(p_produccion_id uuid, p_telas jsonb, p_diferencia_vista numeric)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_o       record;
  v_e       record;
  v_actor   uuid;
  v_x       jsonb;
  v_insumo  uuid;
  v_usado   numeric;
  v_total   numeric;
  v_real    numeric;
  v_dif     numeric;
begin
  -- La orden y su estimado, en ese orden: dos «Completar» se turnan, y el segundo lo encuentra completado.
  for v_o in select p.id, p.ubicacion_id, p.estado, p.numero from retail.producciones p where p.id = p_produccion_id for update loop
    exit;
  end loop;
  if not found then
    raise exception 'Esa orden no existe' using hint = 'orden_inexistente';
  end if;
  perform retail.fn_produccion_exigir_operar(v_o.ubicacion_id);
  for v_e in select e.* from retail.produccion_costo_estimado e where e.produccion_id = v_o.id and e.revertido_en is null for update loop
    exit;
  end loop;
  if not found then
    raise exception 'Esta orden no entró con costo estimado: no hay nada que completar' using hint = 'sin_costo_por_completar';
  end if;
  if v_e.completado_en is not null then
    raise exception 'El costo de esta orden ya se completó' using hint = 'costo_ya_completo';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién anota la tela' using errcode = '42501', hint = 'responsable_requerido';
  end if;
  if p_telas is null or jsonb_typeof(p_telas) <> 'array' or jsonb_array_length(p_telas) = 0 then
    raise exception 'Di qué tela se usó y cuántos metros' using hint = 'completar_sin_tela';
  end if;

  -- La tela que la orden no había declarado se declara con lo que se usó: así la orden dice qué lleva y la anotación es de esta orden.
  for v_x in select * from jsonb_array_elements(p_telas) loop
    begin
      v_insumo := nullif(v_x ->> 'insumo_id', '')::uuid;
      v_usado := nullif(btrim(v_x ->> 'usado'), '')::numeric;
    exception when others then
      raise exception 'Una de las telas o sus metros no se entienden' using hint = 'completar_tela_invalida';
    end;
    if v_insumo is null or not exists (select 1 from retail.insumos i where i.id = v_insumo and i.tipo = 'tela') then
      raise exception 'Elige una tela del estante' using hint = 'completar_tela_invalida';
    end if;
    if v_usado is not null and v_usado > 0
       and not exists (select 1 from retail.produccion_insumos pi where pi.produccion_id = v_o.id and pi.insumo_id = v_insumo) then
      insert into retail.produccion_insumos (produccion_id, insumo_id, consumo_por_prenda, cantidad_plan, nota)
        values (v_o.id, v_insumo, greatest(round(v_usado / v_e.buenas, 3), 0.001), round(v_usado, 3), 'Declarada al completar el costo');
    end if;
  end loop;

  -- La misma anotación que «¿Cuánto quedó en el estante?»: el candado del estante, el saldo y los lotes, y el costo de la orden al día.
  perform retail.fn_produccion_anotar_tela(v_o.id, v_o.ubicacion_id,
    (select jsonb_agg(jsonb_build_object('insumo_id', x ->> 'insumo_id', 'usado', x ->> 'usado')) from jsonb_array_elements(p_telas) x),
    'Completar el costo', v_actor, v_o.numero);

  v_total := (select p.costo_tela + p.costo_avios + p.costo_maquila from retail.producciones p where p.id = v_o.id);
  v_real := round(v_total / v_e.buenas, 2);
  v_dif := round(v_total - v_e.costo_por_prenda * v_e.buenas, 2);
  -- La diferencia que vio quien completa (como las decisiones 44 y 45): si los lotes cambiaron en el medio, no completa y dice la nueva.
  if p_diferencia_vista is distinct from v_dif then
    raise exception 'La diferencia cambió a % mientras mirabas. Revísala y vuelve a completar.', 'S/' || chr(160) || v_dif::text
      using hint = 'costo_completar_cambio', detail = jsonb_build_object('diferencia', v_dif, 'costo_real_por_prenda', v_real)::text;
  end if;

  update retail.produccion_costo_estimado
     set completado_en = clock_timestamp(), completado_por = v_actor, costo_real_por_prenda = v_real, diferencia = v_dif
   where id = v_e.id;

  begin
    perform retail.fn_actividad_anotar(
      'produccion', 'produccion_costo_completado',
      'completó el costo de la ' || retail.fn_produccion_numero_texto(v_o.numero) || ': S/' || chr(160) || v_real::text || ' por prenda (entró a S/'
        || chr(160) || v_e.costo_por_prenda::text || ')',
      v_actor, retail.fn_actividad_terminal_ahora(), v_o.ubicacion_id, v_o.ubicacion_id,
      'produccion', v_o.id::text, now(),
      jsonb_build_object('produccion_id', v_o.id, 'numero', v_o.numero, 'costo_estimado_id', v_e.id, 'costo_real_por_prenda', v_real, 'diferencia', v_dif),
      'vivo');
  exception when others then
    raise warning 'actividad: no se anotó el costo completado de la orden % (%)', v_o.numero, sqlerrm;
  end;

  return jsonb_build_object('costo_real_por_prenda', v_real, 'diferencia', v_dif,
                            'tela', (select p.costo_tela from retail.producciones p where p.id = v_o.id));
end;
$$;
revoke all on function retail.completar_costo_de_la_orden(uuid, jsonb, numeric) from public, anon;
grant execute on function retail.completar_costo_de_la_orden(uuid, jsonb, numeric) to authenticated;
comment on function retail.completar_costo_de_la_orden(uuid, jsonb, numeric) is
  'ADR-0734 (5a-2): anota la tela de una orden que entró con costo estimado, deja su costo real y la diferencia (al Taller ese día, cuenta 6919). Frena si la diferencia cambió desde que se mostró (costo_completar_cambio).';

-- ---------- 5. La diferencia en el diario ----------
-- El día que se completa, en el Taller de la orden: si la tela costó más que lo estimado, la 6919 recibe la diferencia y sale de la 231 (la prenda ya
-- había salido de ahí al estimado); si costó menos, al revés.
create or replace function retail.fn_asientos_costo_estimado(p_desde date, p_hasta date, p_todo boolean, p_ubics uuid[])
returns table (f date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, ot text, oid uuid, glosa text)
language sql
stable
set search_path = retail, public, extensions
as $$
  with lim as (select (p_desde::timestamp at time zone 'America/Lima') as ini, ((p_hasta + 1)::timestamp at time zone 'America/Lima') as fin),
  ajuste as (
    select e.id, p.ubicacion_id, (e.completado_en at time zone 'America/Lima')::date as f, e.diferencia, p.numero
      from retail.produccion_costo_estimado e
      join retail.producciones p on p.id = e.produccion_id
     cross join lim
     where e.completado_en >= lim.ini and e.completado_en < lim.fin and e.diferencia <> 0
       and (p_todo or p.ubicacion_id = any (p_ubics))
  )
  select a.f, a.ubicacion_id, 'costo_estimado:' || a.id, 'costo_estimado', '6919', greatest(a.diferencia, 0), greatest(-a.diferencia, 0),
         'produccion_costo_estimado', a.id,
         case when a.diferencia > 0 then 'La tela que faltaba en el costo de la ' || retail.fn_produccion_numero_texto(a.numero)
              else 'La ' || retail.fn_produccion_numero_texto(a.numero) || ' costó menos que lo estimado' end
    from ajuste a
  union all
  select a.f, a.ubicacion_id, 'costo_estimado:' || a.id, 'costo_estimado', '231', greatest(-a.diferencia, 0), greatest(a.diferencia, 0),
         'produccion_costo_estimado', a.id, 'Se cierra lo que quedó en proceso de la ' || retail.fn_produccion_numero_texto(a.numero)
    from ajuste a
$$;
revoke all on function retail.fn_asientos_costo_estimado(date, date, boolean, uuid[]) from public, anon, authenticated;
comment on function retail.fn_asientos_costo_estimado(date, date, boolean, uuid[]) is
  'ADR-0734 (5a-2, decisión 50): el día que se completa el costo de una orden estimada, la diferencia entre la 6919 y la 231, en su Taller.';

create or replace function pg_temp.reemplazar_20261208140000(p_firma text, p_viejo text, p_nuevo text)
returns void
language plpgsql
as $f$
declare
  v_def text;
  v_n integer;
begin
  v_def := pg_get_functiondef(p_firma::regprocedure);
  if position(p_nuevo in v_def) > 0 then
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

select pg_temp.reemplazar_20261208140000(
  'retail.fn_asientos(date,date,uuid)',
  $v$    union all select * from retail.fn_asientos_venta_interna(p_desde, p_hasta, v_todo, v_ubics)$v$,
  $v$    union all select * from retail.fn_asientos_venta_interna(p_desde, p_hasta, v_todo, v_ubics)
    -- 20261208140000 (ADR-0734, 5a-2): el costo de una orden estimada que se completa: la diferencia, al Taller ese día.
    union all select * from retail.fn_asientos_costo_estimado(p_desde, p_hasta, v_todo, v_ubics)$v$
);

-- La diferencia, por sede, para su línea propia dentro de «Mercadería» en Estados financieros (Felipe: «Línea propia en su costo»). Lee el mismo
-- diario que `fn_estado_resultados` (`fn_diario`: un mes cerrado, de su foto), con sus mismos permisos; el Estado de resultados la sigue sumando en
-- su costo de ventas, y esta lectura solo dice cuánto de ese costo es el ajuste. No cambia lo que devuelve `fn_estado_resultados`.
create or replace function retail.fn_ajuste_costo_estimado_por_sede(p_desde date, p_hasta date)
returns table (ubicacion_id uuid, monto numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  select a.ubicacion_id, sum(a.debe - a.haber)
    from retail.fn_diario(p_desde, p_hasta, null) a
   where a.cuenta = '6919'
   group by a.ubicacion_id
  having sum(a.debe - a.haber) <> 0
$$;
revoke all on function retail.fn_ajuste_costo_estimado_por_sede(date, date) from public, anon;
grant execute on function retail.fn_ajuste_costo_estimado_por_sede(date, date) to authenticated;
comment on function retail.fn_ajuste_costo_estimado_por_sede(date, date) is
  'ADR-0734 (5a-2): cuánto del costo de ventas de cada sede es el ajuste del costo estimado (cuenta 6919), desde el diario de fn_estado_resultados.';

-- ---------- 6. Una orden con su costo completado no se revierte ----------
select pg_temp.reemplazar_20261208140000(
  'retail.revertir_produccion(uuid)',
  $v$  -- 20261208001000 (ADR-0734, decisión 48): el estimado de esta orden queda revertido; al volver a guardarla, pide su tela o un estimado nuevo.$v$,
  $v$  -- 20261208140000 (ADR-0734, decisión 51): una orden con su costo ya completado no se revierte: la tela salió del estante y la diferencia está en el diario.
  if exists (select 1 from retail.produccion_costo_estimado e where e.produccion_id = p_produccion_id and e.revertido_en is null and e.completado_en is not null) then
    raise exception 'Esta orden ya completó su costo: no se revierte. Si una talla salió mal, corrígela con «Ajustar stock».'
      using hint = 'revertir_costo_completado';
  end if;
  -- 20261208001000 (ADR-0734, decisión 48): el estimado de esta orden queda revertido; al volver a guardarla, pide su tela o un estimado nuevo.$v$
);

reset lock_timeout;
