-- ============================================================================
-- 20261216215000 — Una empresa de transporte ya guardada solo la cambia un líder (ADR-0745, actualización 2026-12-16)
--
-- LA REGLA. El nombre de la empresa de transporte se copia al papel legal de la guía de remisión, así que cambiarlo es cosa de un líder.
--
-- CONTRATO (Liskov)
--   PROMETE: cualquiera con acceso da de alta un RUC NUEVO (es lo que hace la hoja de la guía). Sobre un RUC ya guardado, quien no es líder
--            no cambia nada: si está activo la función lo devuelve tal cual, y si está desactivado se lo dice. Un líder sigue pudiendo
--            corregir el nombre y los registros, dejarlo por defecto y volver a activarlo.
--   NO HACE: no comprueba contra SUNAT el nombre de un RUC nuevo (lo trae la pantalla del padrón).
--
-- CÓMO VERIFICAR. pnpm pruebas:guia-de-remision-traslados
-- CÓMO SE PEGA. De una sola vez, sin tablas ni políticas. Se puede repetir. Pegada en producción el 2026-12-16.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function retail.registrar_transportista(
  p_ruc text, p_razon_social text,
  p_numero_registro_mtc text default null, p_numero_autorizacion text default null, p_codigo_entidad_autorizadora text default null,
  p_predeterminado boolean default false
) returns text
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_ruc text := btrim(coalesce(p_ruc, ''));
  v_lider boolean;
  v_antes record;
begin
  perform retail.fn_actor_persona_id(true);
  if not retail.fn_tiene_acceso_retail() then
    raise exception 'No tienes acceso para registrar un transportista' using errcode = '42501';
  end if;
  if v_ruc !~ '^[0-9]{11}$' then
    raise exception 'El RUC del transportista son 11 números';
  end if;
  if p_razon_social is null or btrim(p_razon_social) = '' then
    raise exception 'Falta el nombre de la empresa de transporte';
  end if;
  v_lider := retail.fn_es_lider();
  if p_predeterminado and not v_lider then
    raise exception 'Solo un líder puede elegir el transportista que sale por defecto' using errcode = '42501';
  end if;

  if not v_lider then
    -- Alta de un RUC nuevo y nada más: «do nothing» cierra también la carrera de dos altas del mismo RUC a la vez.
    insert into retail.transportistas (ruc, razon_social, numero_registro_mtc, numero_autorizacion, codigo_entidad_autorizadora)
      values (v_ruc, btrim(p_razon_social), nullif(btrim(p_numero_registro_mtc), ''), nullif(btrim(p_numero_autorizacion), ''),
              nullif(btrim(p_codigo_entidad_autorizadora), ''))
      on conflict (ruc) do nothing;
    for v_antes in select t.activo from retail.transportistas t where t.ruc = v_ruc loop
      exit;
    end loop;
    if not v_antes.activo then
      raise exception 'Esa empresa de transporte está desactivada: pídele a un líder que la active' using errcode = '42501';
    end if;
    return v_ruc;
  end if;

  if p_predeterminado then
    update retail.transportistas set predeterminado = false, updated_at = now() where predeterminado and ruc <> v_ruc;
  end if;
  insert into retail.transportistas (ruc, razon_social, numero_registro_mtc, numero_autorizacion, codigo_entidad_autorizadora, predeterminado)
    values (v_ruc, btrim(p_razon_social), nullif(btrim(p_numero_registro_mtc), ''), nullif(btrim(p_numero_autorizacion), ''),
            nullif(btrim(p_codigo_entidad_autorizadora), ''), coalesce(p_predeterminado, false))
    on conflict (ruc) do update
      set razon_social = excluded.razon_social,
          numero_registro_mtc = coalesce(excluded.numero_registro_mtc, retail.transportistas.numero_registro_mtc),
          numero_autorizacion = coalesce(excluded.numero_autorizacion, retail.transportistas.numero_autorizacion),
          codigo_entidad_autorizadora = coalesce(excluded.codigo_entidad_autorizadora, retail.transportistas.codigo_entidad_autorizadora),
          predeterminado = retail.transportistas.predeterminado or excluded.predeterminado,
          activo = true,
          updated_at = now();
  return v_ruc;
end;
$$;
revoke all on function retail.registrar_transportista(text, text, text, text, text, boolean) from public, anon;
grant execute on function retail.registrar_transportista(text, text, text, text, text, boolean) to authenticated;
