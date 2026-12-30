-- ============================================================================================================
-- 20261230194000 — Una venta descartada deja registro, y tres permisos que sobraban (ADR-0780, act. 2026-12-30; auditoría H9)
--
-- EL PROBLEMA PRIMERO. Una venta cobrada sin internet que la base rechaza (ya no hay stock, el turno no calza) queda en ese equipo con
--   «Reintentar» y «Descartar». «Descartar» la borraba del navegador y nada más: una venta que ya se cobró desaparecía sin decir quién, cuánto ni
--   por qué. Si esa noche sobra plata en la caja, no hay de dónde tirar.
--
-- LO QUE CAMBIA.
--   1. `descartar_venta_guardada` la anota en `retail.actividad` antes de que el equipo la borre: hora de la venta, total, prendas, medios de pago,
--      por qué la rechazó la base, quién la vendió y quién la descartó. Se ve en Equipo ▸ Actividad, que ya existe.
--   2. `venta_pagos`, `cajas` y `comprobantes` ya no le dan a la web permiso de escribir directo. Nadie lo usaba: escriben sus funciones, y las
--      reglas de fila lo negaban igual. Es la segunda llave de la misma puerta.
--   3. Leer y crear una clase de avío pide ser del equipo, no solo tener sesión (las cuentas son las de Dynamic, ADR-0770).
--
-- DECIDÍ anotar en Actividad y no en una tabla nueva: ya guarda quién, cuándo, dónde y un detalle, solo se agrega y tiene su pantalla.
-- DECIDÍ que no frene si en la caja compartida nadie dijo quién es: queda «sin decir quién», con la caja que fue. Frenar aquí haría que la venta se
--   quede trabada en el equipo, y hoy lo que se pierde es todo.
-- DESCARTÉ que la base borre algo o devuelva stock: una venta rechazada nunca entró. Aquí solo se escribe lo que pasó.
-- SE ROMPE SI la pantalla la borra del equipo sin esperar la respuesta: `useColaVentas` solo la quita cuando esta función contestó.
--
-- CÓMO SE PEGA. En dos partes, cada una por separado y en orden. La parte 1 no toma ninguna tabla en uso; la 2 son solo políticas. Las dos se
--   pueden pegar dos veces. La web de antes sigue funcionando después de pegarlas.
-- VOLVER ATRÁS. `drop function retail.descartar_venta_guardada(uuid, uuid, timestamptz, numeric, jsonb, jsonb, text, uuid);`, los tres
--   `grant insert, update, delete … to authenticated` y las dos políticas con `auth.role() = 'authenticated'`.
-- ============================================================================================================

-- ===== PARTE 1 · La función y los permisos =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function retail.descartar_venta_guardada(
  p_ubicacion_id uuid, p_token uuid, p_vendida_en timestamptz, p_total numeric, p_prendas jsonb, p_pagos jsonb, p_rechazo text,
  p_vendio uuid default null
)
returns text
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_persona uuid;
  v_prendas integer;
begin
  if retail.fn_ve_modulo('vender') is not true or not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No puedes descartar ventas de esa tienda' using errcode = '42501', hint = 'descartar_sin_permiso';
  end if;
  if p_token is null or p_total is null or p_total < 0 or p_total > 100000 or jsonb_typeof(p_prendas) is distinct from 'array'
     or jsonb_array_length(p_prendas) not between 1 and 500 or jsonb_typeof(p_pagos) is distinct from 'array' then
    raise exception 'La venta guardada llegó incompleta' using errcode = '22023', hint = 'descartar_incompleta';
  end if;

  -- Dos pestañas, o el mismo toque dos veces: una sola línea por venta.
  perform pg_advisory_xact_lock(hashtextextended('descartar_venta:' || p_token::text, 0));
  -- Si al final sí entró (la subió otra pestaña), no hay nada que descartar: el equipo solo la quita de su lista.
  if exists (select 1 from retail.ventas v where v.token_cliente = p_token) then
    return 'ya_registrada';
  end if;
  if exists (select 1 from retail.actividad a where a.tabla = 'ventas_guardadas' and a.registro_id = p_token::text and a.accion = 'venta_descartada') then
    return 'ya_descartada';
  end if;

  -- En una caja compartida, quién descarta sale del «Responsable». Si nadie lo eligió, se anota igual: queda la caja.
  begin
    v_persona := retail.fn_actor_persona_id(true);
  exception when insufficient_privilege then
    v_persona := null;
  end;
  v_prendas := (select coalesce(sum(greatest((x ->> 'cantidad')::integer, 0)), 0) from jsonb_array_elements(p_prendas) x);

  perform retail.fn_actividad_anotar(
    'vender', 'venta_descartada',
    'descartó una venta sin conexión de ' || retail.fn_actividad_soles(p_total) || ' (' || v_prendas || case when v_prendas = 1 then ' prenda' else ' prendas' end
      || ', cobrada el ' || to_char(p_vendida_en at time zone 'America/Lima', 'DD/MM "a las" HH24:MI') || ') que no pudo entrar: '
      || coalesce(nullif(left(btrim(p_rechazo), 200), ''), 'sin motivo'),
    v_persona, retail.fn_actividad_terminal_ahora(), p_ubicacion_id, null, 'ventas_guardadas', p_token::text, now(),
    jsonb_build_object('total', p_total, 'prendas', p_prendas, 'pagos', p_pagos, 'vendida_en', p_vendida_en, 'vendio', p_vendio, 'rechazo', left(p_rechazo, 500)),
    'vivo');
  return 'descartada';
end;
$$;
comment on function retail.descartar_venta_guardada(uuid, uuid, timestamptz, numeric, jsonb, jsonb, text, uuid) is
  'ADR-0780 (act. 2026-12-30): anota en Actividad una venta cobrada sin conexión que la base rechazó y alguien descarta en su equipo. No toca stock ni caja: '
  'esa venta nunca entró. Responde descartada, ya_descartada o ya_registrada; el equipo la borra solo después.';
revoke all on function retail.descartar_venta_guardada(uuid, uuid, timestamptz, numeric, jsonb, jsonb, text, uuid) from public, anon;
grant execute on function retail.descartar_venta_guardada(uuid, uuid, timestamptz, numeric, jsonb, jsonb, text, uuid) to authenticated;

revoke insert, update, delete on table retail.venta_pagos, retail.cajas, retail.comprobantes from authenticated;

reset lock_timeout;

-- ===== PARTE 2 · Las políticas de las clases de avío (solas: una política toma las tablas de auth y storage, ADR-0195) =====
set lock_timeout = '3s';

alter policy avio_clases_select on retail.avio_clases using ((select retail.fn_tiene_acceso_retail()));
alter policy avio_clases_insert_autenticado on retail.avio_clases with check ((select retail.fn_tiene_acceso_retail()));

reset lock_timeout;
