-- Rebobina `retail.apuntar_bolsas` al estado de ANTES de 20261215000000 (nueve datos, sin la fecha del papel), para las pruebas que vuelven a
-- pegar migraciones viejas de «Mis compras» en una base que ya trae la nueva. Pegar encima la versión de nueve dejaría dos firmas y toda llamada
-- sería ambigua; y el parche de 20261213182000 busca la de nueve. Idempotente: sin la de diez, no hace nada.
do $mig$
declare
  v_def text;
begin
  if to_regprocedure('retail.apuntar_bolsas(uuid,uuid,uuid,text,numeric,text,numeric,text,jsonb,date)') is null then
    return;
  end if;
  v_def := pg_get_functiondef('retail.apuntar_bolsas(uuid,uuid,uuid,text,numeric,text,numeric,text,jsonb,date)'::regprocedure);
  v_def := replace(v_def, ', p_fecha date DEFAULT NULL::date)', ')');
  v_def := regexp_replace(v_def, '  -- La fecha del papel, el día en que compró \(20261215000000\).*?(  -- El papel de siempre)', '\1');
  v_def := replace(v_def, 'c.id, c.huella, c.persona_id, c.fecha from', 'c.id, c.huella, c.persona_id from');
  v_def := replace(v_def, ' or (p_fecha is not null and v_existente.fecha <> p_fecha)', '');
  v_def := replace(v_def, 'coalesce(p_fecha, retail.fn_hoy_lima()), v_huella', 'retail.fn_hoy_lima(), v_huella');
  drop function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb, date);
  execute v_def;
  revoke all on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb) from public, anon;
  grant execute on function retail.apuntar_bolsas(uuid, uuid, uuid, text, numeric, text, numeric, text, jsonb) to authenticated;
end $mig$;
