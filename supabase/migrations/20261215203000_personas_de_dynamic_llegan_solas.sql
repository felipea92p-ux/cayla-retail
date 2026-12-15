-- Quien marca asistencia en Dynamic llega solo a retail y puede elegirse como responsable (ADR-0746).
--
-- EL PROBLEMA (2026-12-15). Tres personas con recibo por honorarios (una del Taller y dos de la Tienda TRU; 9 en total con ese
-- vínculo, 6 ya registradas) marcaban asistencia en Dynamic todos los días y no salían en el combo «Responsable» de retail.
-- No faltaba nada del lado de Dynamic: faltaba la fila de cada una en `retail.colaboradores`, y esa fila solo la crea un líder a mano
-- (`agregar_colaborador`, ADR-0157). Nada trae a la gente nueva de Dynamic: la última alta manual fue antes de que ellas llegaran,
-- y nadie se dio cuenta de que faltaban. Dos puertas exigen esa fila:
--   · `fn_asesoras_de_turno` (la lista del combo) parte de `retail.colaboradores`;
--   · `fn_actor_persona_id(true)` (el guardado) rechaza con «Esa persona no tiene acceso a retail» a quien no la tiene.
-- Arreglar solo la lista las mostraría y cada guardado fallaría: un estado a medias. Y quitarle la fila a las dos puertas sería
-- peor: `registrar_venta` lee `tope_descuento_pct` de `colaboradores`, y un tope NULL significa «sin tope».
--
-- LO QUE HACE. `retail.fn_sincronizar_personas_de_dynamic()` crea la fila de quien, en Dynamic, está activo, no es una cuenta de
-- servicio (las terminales ESTACIÓN) y marcó asistencia alguna vez; nace como Integrante, en la ubicación de su sede, con el tope
-- de descuento de siempre (10) y en `pendiente_aprobacion`. Pendiente quiere decir: se puede elegir como responsable (la lista
-- y el guardado solo piden la fila), pero NO entra al ERP ni ve ningún módulo hasta que un líder la apruebe en Colaboradores ▸
-- Pendientes (D-70 / ADR-0157; `fn_tiene_acceso_retail`, `fn_mi_rol_id` y `fn_persona_actual_resumen` exigen `estado = 'activo'`).
-- `fn_asesoras_de_turno` la llama antes de armar la lista, así quien acaba de marcar aparece en esa misma lectura, sin esperar
-- a nadie ni dejar un trabajo programado dentro de la casa de Dynamic.
--
-- LO QUE NUNCA HACE (a propósito):
--   · no vuelve a crear a quien un líder quitó (`colaboradores_historial` con acción `baja`: «Rechazar alta» y «Quitar») ni a
--     quien está suspendido: esas son decisiones de un líder y una sincronización no las deshace;
--   · no toca a quien ya tiene fila (ni su rol, ni su estado, ni su ubicación);
--   · no crea a nadie cuya sede de Dynamic no tenga una ubicación activa en retail (un no-líder necesita ubicación);
--   · no escribe ni dispara nada en las tablas de Dynamic (retail es huésped, ADR-0091): solo las lee, con SQL dinámico
--     (el stub local no tiene `marcajes`) y, si Dynamic no tiene la forma esperada, devuelve 0 sin romper (principio 9).
--
-- QUIÉN LA PUEDE LLAMAR. Nadie desde la web: sin EXECUTE para `authenticated` ni `anon`. La llama `fn_asesoras_de_turno`, que es
-- `security definer`, y esta migración la corre una vez al final para traer a las tres de hoy.
--
-- QUÉ MÁS CAMBIA. `fn_asesoras_de_turno` deja de ser `stable` (ahora puede escribir), con el mismo cuerpo de siempre; si la
-- sincronización falla, avisa en el registro de Postgres y la lista sale igual que antes.
--
-- Se pega entera en el SQL Editor de producción: solo `create or replace function`, un `revoke` y un `do`, sin `alter` de tablas
-- ni políticas (CLAUDE.md, «Políticas y deadlocks»).

set search_path = retail, public, extensions;

create or replace function retail.fn_sincronizar_personas_de_dynamic()
returns integer
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_llegaron integer := 0;
  r record;
begin
  begin
    -- `public.personas` y `public.marcajes` son de Dynamic: SQL dinámico, para que un Postgres sin ellas (el local, ADR-0033)
    -- cree la función igual. La ubicación de la sede sale con la misma regla de `fn_ubicacion_de_partida`: la tienda primero.
    for r in execute $q$
      select p.id as persona_id,
             (select u.id from retail.ubicaciones u
               where u.sede_dynamic_id = p.sede_base_id and u.activo
               order by (u.tipo = 'tienda') desc, u.created_at asc
               limit 1) as ubicacion_id
      from public.personas p
      where p.estado = 'activo'
        and not p.cuenta_de_servicio
        and not exists (select 1 from retail.colaboradores c where c.persona_id = p.id)
        and not exists (select 1 from retail.colaboradores_suspendidos s where s.persona_id = p.id)
        and not exists (select 1 from retail.colaboradores_historial h where h.persona_id = p.id and h.accion = 'baja')
        and exists (select 1 from public.marcajes m where m.persona_id = p.id and m.anulada_at is null)
    $q$
    loop
      continue when r.ubicacion_id is null;
      -- Una persona a la vez: si una falla, las demás llegan igual (y el motivo queda en el registro, no se traga).
      begin
        insert into retail.colaboradores (persona_id, agregado_por, rol, ubicacion_asignada_id, estado)
          values (r.persona_id, null, 'integrante', r.ubicacion_id, 'pendiente_aprobacion')
          on conflict (persona_id) do nothing;
        if found then
          -- Sin autor (`por` nulo): no la creó un líder. El motivo es el texto que `fraseEvento` (la web) reconoce.
          insert into retail.colaboradores_historial (persona_id, accion, por, rol, ubicacion_nueva_id, motivo)
            values (r.persona_id, 'alta', null, 'integrante', r.ubicacion_id, 'Llegó de Dynamic al marcar asistencia');
          v_llegaron := v_llegaron + 1;
        end if;
      exception when others then
        raise warning 'No se pudo traer a la persona % desde Dynamic: %', r.persona_id, sqlerrm;
      end;
    end loop;
  exception when undefined_table or undefined_column then
    -- Dynamic no tiene la forma que esta función espera (local sin su stub, o un cambio allá todavía no reflejado aquí).
    return 0;
  end;
  return v_llegaron;
end;
$$;

comment on function retail.fn_sincronizar_personas_de_dynamic() is
  'ADR-0746: crea en retail.colaboradores (Integrante, pendiente_aprobacion) a quien marcó asistencia en Dynamic y no tiene fila. Solo la llama fn_asesoras_de_turno. Nunca recrea una baja ni una suspensión.';

revoke all on function retail.fn_sincronizar_personas_de_dynamic() from public, anon, authenticated;

-- ---------- fn_asesoras_de_turno: igual que en 20260922150000, más la llamada de arriba y sin `stable` ----------
create or replace function retail.fn_asesoras_de_turno(p_ubicacion_id uuid)
returns table (
  persona_id uuid,
  nombre_corto text,
  estado_ahora text,
  es_de_esta_sede boolean
)
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_sede_dynamic_id uuid;
  v_hoy date := (now() at time zone 'America/Lima')::date;
begin
  if not fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No tienes permiso para consultar el turno de esa ubicación';
  end if;

  select u.sede_dynamic_id into v_sede_dynamic_id from ubicaciones u where u.id = p_ubicacion_id;

  -- Sin enlace a una sede real de Dynamic (ej. Almacén Principal, o el Taller antes de
  -- enlazarse): no hay turno que leer. Tabla vacía, nunca error.
  if v_sede_dynamic_id is null then
    return;
  end if;

  -- ADR-0746: quien marcó asistencia y todavía no tiene fila en retail llega ahora, antes de armar la lista. Si falla (o si la
  -- lectura corre en una transacción de solo lectura), el aviso queda en el registro y la lista sale como siempre.
  begin
    perform retail.fn_sincronizar_personas_de_dynamic();
  exception when others then
    raise warning 'No se pudo traer a las personas nuevas de Dynamic: %', sqlerrm;
  end;

  begin
    return query execute $q$
      with candidatos as (
        select c.persona_id, p.nombres, p.apellidos, p.sede_base_id
        from retail.colaboradores c
        join public.personas p on p.id = c.persona_id
        where p.estado = 'activo'
          and (
            p.sede_base_id = $2
            or exists (
              select 1 from public.marcajes m
              where m.persona_id = c.persona_id and m.sede_id = $2 and m.anulada_at is null
                and coalesce(m.fecha_jornada, (m.timestamp_marca at time zone 'America/Lima')::date) = $1
            )
            or exists (
              select 1 from public.jornadas j
              where j.persona_id = c.persona_id and j.sede_id = $2 and j.fecha = $1
            )
          )
      ),
      ultima_marca as (
        select distinct on (m.persona_id) m.persona_id, m.tipo
        from public.marcajes m
        where m.sede_id = $2 and m.anulada_at is null
          and coalesce(m.fecha_jornada, (m.timestamp_marca at time zone 'America/Lima')::date) = $1
        order by m.persona_id, m.timestamp_marca desc
      ),
      jornada_hoy as (
        select j.persona_id, j.estado from public.jornadas j
        where j.sede_id = $2 and j.fecha = $1
      ),
      resultado as (
        select
          cd.persona_id as persona_id,
          cd.nombres || ' ' || left(cd.apellidos, 1) || '.' as nombre_corto,
          case
            when um.tipo = 'salida_final' then 'salio'
            when um.tipo in ('entrada', 'retorno_almuerzo', 'retorno_personal', 'retorno_tramite', 'retorno_medico', 'retorno_otro') then 'presente'
            when um.tipo is not null then 'en_pausa'
            when jh.estado in ('cerrada', 'auto_cerrada_pendiente', 'revisada') then 'salio'
            when jh.estado = 'en_pausa' then 'en_pausa'
            when jh.estado = 'abierta' then 'presente'
            else 'programada'
          end as estado_ahora,
          (cd.sede_base_id = $2) as es_de_esta_sede
        from candidatos cd
        left join ultima_marca um on um.persona_id = cd.persona_id
        left join jornada_hoy jh on jh.persona_id = cd.persona_id
      )
      select persona_id, nombre_corto, estado_ahora, es_de_esta_sede
      from resultado
      order by (estado_ahora = 'programada'), (estado_ahora = 'salio'), nombre_corto
    $q$ using v_hoy, v_sede_dynamic_id;
  exception when undefined_table or undefined_column then
    -- Dynamic no está disponible tal como esta función lo espera (ej. local sin el stub de
    -- ADR-0033, o un cambio de forma en producción todavía no reflejado acá). Nunca se rompe
    -- la venta por esto: se degrada a "sin sugerencia", igual que una sede sin datos.
    return;
  end;
end;
$$;

-- Quien ya estaba en Dynamic y marca desde antes de esta migración llega ahora, sin esperar a que alguien abra un combo.
do $$
begin
  perform retail.fn_sincronizar_personas_de_dynamic();
end;
$$;
