-- ============================================================================
-- 20261213183000 — Una diferencia de dinero que no se puede explicar (ADR-0742)
--
-- EL PROBLEMA PRIMERO. Al cuadrar contra el banco queda a veces un monto que nadie sabe explicar. No había cómo anotarlo: se ponía como
-- «aporte del dueño» (le infla el capital) o como un depósito que no existió. Felipe eligió (2026-12-13) que quede «visible como por
-- explicar, con fecha y monto».
--
-- CONTRATO (Liskov)
--   PROMETE: el líder anota `faltante_por_explicar` (la plata sale de una cuenta) o `sobrante_por_explicar` (entra a una cuenta), con motivo.
--            El saldo de la cuenta cambia, así que cuadra con el banco (también el saldo anotado hoy antes de dejarla); el Diario la lleva a 1689 (activo) o 4698 (pasivo), nunca a
--            resultados ni al capital; el Balance las muestra en dos líneas que no se restan; la comprobación del Balance las mira por dos
--            caminos; el flujo de caja les da su categoría; el cierre del mes avisa (no frena) cuántas quedan. Se resuelve como todo
--            movimiento: se anula con motivo y se anota lo que de verdad pasó.
--   ASUME:   los saldos de arranque y las cuentas de dinero ya existen.
--   FALLA:   `42501` si quien anota no es líder; `P0001` sin motivo (hint `motivo_por_explicar`), en un cajón, una tarjeta, «por abonar» o un
--            fondo, o con una fecha anterior al saldo de la cuenta o al arranque (hint `diferencia_antes_del_saldo`).
--   NO HACE: no mueve datos: los ajustes que ya se anotaron como aporte siguen así hasta que alguien los anule y los anote de nuevo. No
--            resuelve con fecha de hoy: con el mes cerrado, hay que reabrirlo para anular.
--
-- DECIDÍ dos tipos de movimiento y dos cuentas contables. DESCARTÉ marcar un aporte o un retiro (seguiría moviendo el capital), la cuenta
-- 6599 (saldría como ganancia o pérdida del mes), una tabla aparte (el libro de dinero no la vería y el saldo seguiría sin cuadrar) y una sola
-- cuenta que reste faltantes contra sobrantes (dos errores opuestos se esconderían).
-- SE ROMPE SI el mes de la diferencia se cierra antes de explicarla: anular queda bloqueado hasta reabrir el mes (lo avisa el cierre).
--
-- CÓMO. Parches anclados sobre las funciones VIVAS (el patrón de 20261029011000): cada uno aborta sin cambiar nada si el texto que espera no
-- está exactamente una vez. Una sola parte: un `alter table` con candado corto, sin políticas ni triggers. Se puede pegar dos veces.
-- CÓMO VERIFICAR. pnpm pruebas:dinero-por-explicar
-- CÓMO SE PEGA. Una sola parte, en el SQL Editor, ANTES de publicar la web de este cambio (la web nueva ofrece tipos que la base vieja rechaza).
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function pg_temp.reemplazar_por_explicar(p_firma text, p_viejo text, p_nuevo text)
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
    raise exception '% cambió desde que se escribió esta migración: se esperaba 1 aparición de «%» y hay %. Regenera el reemplazo desde su definición real.',
      p_firma, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ---------- 1. Los dos tipos ----------
do $tipos$
declare
  v_def text := (select pg_get_constraintdef(c.oid) from pg_constraint c
                  where c.conname = 'movimientos_dinero_tipo_check' and c.conrelid = 'retail.movimientos_dinero'::regclass);
  v_conocidos text[] := array['aporte', 'prestamo', 'retiro', 'devolucion_prestamo', 'deposito', 'abono_tarjeta', 'pago_tarjeta',
    'entre_cuentas', 'entrega_fondo', 'devolucion_fondo', 'faltante_fondo_asumido', 'faltante_fondo_deuda', 'pago_deuda_fondo',
    'pago_planilla', 'pago_sunat', 'pago_claure'];
  v_otro text;
begin
  if position('sobrante_por_explicar' in coalesce(v_def, '')) > 0 then
    return;
  end if;
  -- Si otra migración agregó un tipo que esta lista no tiene, recrear el candado lo borraría: mejor no hacer nada y decirlo.
  for v_otro in select t.m[1] from regexp_matches(v_def, '''([a-z_]+)''', 'g') as t(m) loop
    if not (v_otro = any (v_conocidos)) then
      raise exception 'ADR-0742: movimientos_dinero ya acepta «%», que esta migración no conoce. Agrégalo a sus listas antes de pegarla.', v_otro;
    end if;
  end loop;
  alter table retail.movimientos_dinero
    drop constraint movimientos_dinero_tipo_check,
    add constraint movimientos_dinero_tipo_check check (tipo in (
      'aporte', 'prestamo', 'retiro', 'devolucion_prestamo', 'deposito', 'abono_tarjeta', 'pago_tarjeta', 'entre_cuentas',
      'entrega_fondo', 'devolucion_fondo', 'faltante_fondo_asumido', 'faltante_fondo_deuda', 'pago_deuda_fondo',
      'pago_planilla', 'pago_sunat', 'pago_claure', 'faltante_por_explicar', 'sobrante_por_explicar')),
    drop constraint movimientos_dinero_puntas,
    add constraint movimientos_dinero_puntas check (
      case
        when tipo in ('aporte', 'prestamo', 'pago_deuda_fondo', 'sobrante_por_explicar') then cuenta_origen_id is null and cuenta_destino_id is not null
        when tipo in ('retiro', 'devolucion_prestamo', 'faltante_fondo_asumido', 'faltante_fondo_deuda', 'pago_planilla', 'pago_sunat', 'pago_claure', 'faltante_por_explicar') then
          cuenta_origen_id is not null and cuenta_destino_id is null
        else cuenta_origen_id is not null and cuenta_destino_id is not null and cuenta_origen_id <> cuenta_destino_id
      end);
end
$tipos$;

-- Sin lo que se vio, nadie puede explicarla después: el motivo es parte de la fila. Y nunca nace de una caja (el cajón tiene su cierre).
do $motivo$
begin
  if not exists (select 1 from pg_constraint where conname = 'movimientos_dinero_por_explicar' and conrelid = 'retail.movimientos_dinero'::regclass) then
    alter table retail.movimientos_dinero add constraint movimientos_dinero_por_explicar
      check (tipo not in ('faltante_por_explicar', 'sobrante_por_explicar')
             or (referencia is not null and btrim(referencia) <> '' and caja_movimiento_id is null and caja_ingreso_id is null));
  end if;
end
$motivo$;

-- ---------- 2. Sus dos cuentas contables (dos, para que un faltante nunca tape un sobrante) ----------
insert into retail.cuentas (codigo, nombre, tipo, orden) values
  ('1689', 'Faltantes de dinero por explicar', 'activo', 4),
  ('4698', 'Sobrantes de dinero por explicar', 'pasivo', 44)
on conflict (codigo) do nothing;

-- ---------- 3. El candado de cada fila ----------
select pg_temp.reemplazar_por_explicar('retail.fn_movimientos_dinero_validar()',
$v$  if new.tipo = 'pago_deuda_fondo' then$v$,
$n$  -- ADR-0742: una diferencia que no se puede explicar. Falta (sale) o sobra (entra) en UNA cuenta y no va a ninguna otra: el Diario la
  -- lleva a la 1689 o a la 4698. El cajón no entra: su diferencia se cuenta al cerrar la caja.
  if new.tipo in ('faltante_por_explicar', 'sobrante_por_explicar') then
    if not retail.fn_es_lider() then
      raise exception 'Solo el líder anota una diferencia por explicar.' using errcode = '42501';
    end if;
    if coalesce(case new.tipo when 'faltante_por_explicar' then v_o.tipo else v_d.tipo end, '') not in ('banco', 'caja_fuerte', 'por_rendir') then
      raise exception 'Una diferencia por explicar va en un banco, una caja fuerte o lo entregado al líder. La de un cajón se anota al cerrar la caja.'
        using errcode = 'P0001';
    end if;
    -- Antes de estas dos fechas la plata no cambia el saldo ni entra al Diario: quedaría anotada en el aire.
    if new.fecha < greatest(coalesce(v_o.saldo_desde, v_d.saldo_desde), retail.fn_fecha_de_arranque()) then
      raise exception 'Con esa fecha la diferencia no cambiaría el saldo de la cuenta: usa una desde el %.',
        to_char(greatest(coalesce(v_o.saldo_desde, v_d.saldo_desde), retail.fn_fecha_de_arranque()), 'DD/MM/YYYY')
        using errcode = 'P0001', hint = 'diferencia_antes_del_saldo';
    end if;
    new.ubicacion_id := coalesce(v_o.ubicacion_id, v_d.ubicacion_id);
    return new;
  end if;

  if new.tipo = 'pago_deuda_fondo' then$n$);

-- ---------- 4. La puerta: registrar ----------
select pg_temp.reemplazar_por_explicar('retail.registrar_movimiento_dinero(text, numeric, uuid, uuid, date, text, numeric, uuid, uuid, uuid)',
$v$'prestamo', 'retiro', 'devolucion_prestamo', 'deposito',$v$,
$n$'prestamo', 'faltante_por_explicar', 'sobrante_por_explicar', 'retiro', 'devolucion_prestamo', 'deposito',$n$);

select pg_temp.reemplazar_por_explicar('retail.registrar_movimiento_dinero(text, numeric, uuid, uuid, date, text, numeric, uuid, uuid, uuid)',
$v$  v_actor := retail.fn_actor_persona_id(true);$v$,
$n$  -- ADR-0742: lo que no se puede explicar se anota con lo que se vio.
  if p_tipo in ('faltante_por_explicar', 'sobrante_por_explicar') then
    if v_ref is null then
      raise exception 'Escribe qué viste: sin eso nadie puede explicarlo después.' using errcode = 'P0001', hint = 'motivo_por_explicar';
    end if;
    if 'cajon' in (coalesce(v_o.tipo, ''), coalesce(v_d.tipo, '')) then
      raise exception 'La diferencia de un cajón se anota al cerrar la caja.' using errcode = 'P0001';
    end if;
  end if;

  v_actor := retail.fn_actor_persona_id(true);$n$);

-- ---------- 5. Cómo se llama ----------
select pg_temp.reemplazar_por_explicar('retail.fn_texto_movimiento_dinero(text)',
$v$    when 'pago_sunat' then 'Pago a SUNAT (IGV)'$v$,
$n$    when 'pago_sunat' then 'Pago a SUNAT (IGV)'
    when 'faltante_por_explicar' then 'Falta plata por explicar'
    when 'sobrante_por_explicar' then 'Sobra plata por explicar'$n$);

-- ---------- 6. El Diario: 1689 y 4698, nunca resultados ni capital ----------
-- Se cambia de DÓNDE salen las dos cuentas (los cruces del principio), no los `case` de más abajo: varias migraciones anteriores se
-- apoyan en esos textos tal cual y, partidos, ya no se podrían volver a pegar. La punta que falta (nadie sabe cuál es) la pone esta fila.
select pg_temp.reemplazar_por_explicar('retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])',
$v$left join retail.cuentas_dinero o on o.id = d.cuenta_origen_id$v$,
$n$left join lateral (select x.cuenta_contable, x.nombre from retail.cuentas_dinero x where x.id = d.cuenta_origen_id
                         union all select '4698'::text, 'lo que falta explicar'::text where d.tipo = 'sobrante_por_explicar') o on true$n$);

select pg_temp.reemplazar_por_explicar('retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])',
$v$left join retail.cuentas_dinero de on de.id = d.cuenta_destino_id$v$,
$n$left join lateral (select x.cuenta_contable, x.nombre from retail.cuentas_dinero x where x.id = d.cuenta_destino_id
                         union all select '1689'::text, null::text where d.tipo = 'faltante_por_explicar') de on true$n$);

-- ---------- 7. La comprobación del Balance, por dos caminos ----------
-- Va al principio de la unión: el final y los renglones del medio son apoyo de migraciones anteriores.
select pg_temp.reemplazar_por_explicar('retail.fn_bal_otro_camino(date)',
$v$select d.cuenta_contable, sum(d.saldo) from retail.fn_bal_dinero(p_corte) d group by d.cuenta_contable$v$,
$n$-- ADR-0742: cada diferencia por explicar que sigue en pie, en su cuenta.
  select case d.tipo when 'faltante_por_explicar' then '1689' else '4698' end,
         case d.tipo when 'faltante_por_explicar' then d.monto else -d.monto end
    from retail.movimientos_dinero d
   where d.estado = 'vigente' and d.tipo in ('faltante_por_explicar', 'sobrante_por_explicar') and d.fecha <= p_corte
  union all
  select d.cuenta_contable, sum(d.saldo) from retail.fn_bal_dinero(p_corte) d group by d.cuenta_contable$n$);

select pg_temp.reemplazar_por_explicar('retail.fn_conciliacion_contable(date)',
$v$(20, '201', array['201'],$v$,
$n$(16, '1689', array['1689'], 'Faltantes de dinero por explicar', 'contra cada diferencia anotada que sigue sin resolver', 1),
      (17, '4698', array['4698'], 'Sobrantes de dinero por explicar', 'contra cada diferencia anotada que sigue sin resolver', -1),
      (20, '201', array['201'],$n$);

-- ---------- 8. El flujo de caja: su propia línea, no «entre cuentas» ----------
select pg_temp.reemplazar_por_explicar('retail.fn_flujo_lineas(date, date)',
$v$when d.tipo = 'pago_claure' then 'pago_claure'$v$,
$n$when d.tipo = 'pago_claure' then 'pago_claure'
                when d.tipo in ('faltante_por_explicar', 'sobrante_por_explicar') then d.tipo$n$);

select pg_temp.reemplazar_por_explicar('retail.fn_flujo_lado(text)',
$v$('entre_cuentas', 'faltantes_caja', 'aperturas_caja')$v$,
$n$('entre_cuentas', 'faltantes_caja', 'aperturas_caja', 'faltante_por_explicar', 'sobrante_por_explicar')$n$);

-- ---------- 9. El cierre del mes avisa (no frena): cerrado el mes, para explicarla hay que reabrirlo ----------
select pg_temp.reemplazar_por_explicar('retail.fn_cierre_mes_estado(date)',
$v$select 'empresa'::text, null::uuid, 12, 'arranque'$v$,
$n$select uni.alc, uni.uid, 12, 'dinero_por_explicar', false, false, jsonb_build_object('n', px.n, 'monto', px.monto)
      from uni
     cross join lateral (select count(*) as n, coalesce(sum(d.monto), 0) as monto from retail.movimientos_dinero d
                          where d.estado = 'vigente' and d.tipo in ('faltante_por_explicar', 'sobrante_por_explicar')
                            and d.fecha between v_mes and v_fin and d.ubicacion_id is not distinct from uni.uid) px
     where px.n > 0
    union all
    select 'empresa'::text, null::uuid, 12, 'arranque'$n$);

-- ---------- 10. El cuadre con el banco ----------
-- ADR-0652 congela lo que se había movido hoy al anotar el saldo. Una diferencia por explicar no es algo que pasó después: es reconocer
-- un hueco que ya estaba. Por eso no entra al congelado y se suma en vivo: al dejarla desde el cuadre de hoy, ese cuadre cuadra; al
-- anularla, vuelve a descuadrar.
create or replace function retail.fn_por_explicar_del_dia(p_cuenta uuid, p_fecha date)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $f$
  select coalesce(sum(case md.tipo when 'sobrante_por_explicar' then md.monto else -md.monto end), 0)
    from retail.movimientos_dinero md
   where md.estado = 'vigente' and md.fecha = p_fecha
     and ((md.tipo = 'sobrante_por_explicar' and md.cuenta_destino_id = p_cuenta)
       or (md.tipo = 'faltante_por_explicar' and md.cuenta_origen_id = p_cuenta));
$f$;
revoke all on function retail.fn_por_explicar_del_dia(uuid, date) from public, anon, authenticated;

select pg_temp.reemplazar_por_explicar('retail.registrar_conciliacion(uuid, date, numeric, text)',
$v$where l.cuenta_id = p_cuenta_id and l.fecha = p_fecha), 0)$v$,
$n$where l.cuenta_id = p_cuenta_id and l.fecha = p_fecha), 0)
                - retail.fn_por_explicar_del_dia(p_cuenta_id, p_fecha)$n$);
select pg_temp.reemplazar_por_explicar('retail.fn_conciliacion(uuid, date)',
$v$coalesce(cc.movido_del_dia, (select sum(l.monto) from libro l where l.fecha = cc.fecha), 0) as saldo_sistema$v$,
$n$coalesce(cc.movido_del_dia + retail.fn_por_explicar_del_dia(cc.cuenta_id, cc.fecha), (select sum(l.monto) from libro l where l.fecha = cc.fecha), 0) as saldo_sistema$n$);
select pg_temp.reemplazar_por_explicar('retail.fn_conciliacion(uuid, date)',
$v$l.fecha = cc.fecha), 0) - cc.movido_del_dia$v$,
$n$l.fecha = cc.fecha), 0) - cc.movido_del_dia - retail.fn_por_explicar_del_dia(cc.cuenta_id, cc.fecha)$n$);
select pg_temp.reemplazar_por_explicar('retail.fn_conciliacion(uuid, date)',
$v$'lineas', coalesce(($v$,
$n$'por_explicar', (select jsonb_build_object(
        'falta', coalesce(sum(md.monto) filter (where md.tipo = 'faltante_por_explicar' and md.cuenta_origen_id = p_cuenta_id), 0),
        'sobra', coalesce(sum(md.monto) filter (where md.tipo = 'sobrante_por_explicar' and md.cuenta_destino_id = p_cuenta_id), 0))
      from retail.movimientos_dinero md
     where md.estado = 'vigente' and md.fecha <= v_hasta and md.tipo in ('faltante_por_explicar', 'sobrante_por_explicar')),
    'lineas', coalesce(($n$);
select pg_temp.reemplazar_por_explicar('retail.fn_conciliacion_cuentas()',
$v$coalesce(ul.movido_del_dia, (select sum(l.monto) from libro l where l.cuenta_id = c.id and l.fecha = ul.fecha), 0)$v$,
$n$coalesce(ul.movido_del_dia + retail.fn_por_explicar_del_dia(c.id, ul.fecha), (select sum(l.monto) from libro l where l.cuenta_id = c.id and l.fecha = ul.fecha), 0)$n$);

-- ---------- 11. Todo quedó ----------
do $verificar$
declare
  v_falta text;
begin
  v_falta := (select string_agg(x.firma, ', ') from (values
      ('retail.fn_movimientos_dinero_validar()', 'faltante_por_explicar'),
      ('retail.registrar_movimiento_dinero(text, numeric, uuid, uuid, date, text, numeric, uuid, uuid, uuid)', 'motivo_por_explicar'),
      ('retail.fn_texto_movimiento_dinero(text)', 'sobrante_por_explicar'),
      ('retail.fn_asientos_dinero_y_caja(date, date, boolean, uuid[])', 'sobrante_por_explicar'),
      ('retail.fn_bal_otro_camino(date)', '1689'),
      ('retail.fn_conciliacion_contable(date)', '4698'),
      ('retail.fn_flujo_lineas(date, date)', 'faltante_por_explicar'),
      ('retail.fn_flujo_lado(text)', 'sobrante_por_explicar'),
      ('retail.fn_cierre_mes_estado(date)', 'dinero_por_explicar'),
      ('retail.registrar_conciliacion(uuid, date, numeric, text)', 'fn_por_explicar_del_dia'),
      ('retail.fn_conciliacion(uuid, date)', 'por_explicar'),
      ('retail.fn_conciliacion_cuentas()', 'fn_por_explicar_del_dia')
    ) x(firma, marca)
   where position(x.marca in pg_get_functiondef(x.firma::regprocedure)) = 0);
  if v_falta is not null then
    raise exception 'ADR-0742: estas funciones no quedaron con la diferencia por explicar: %', v_falta;
  end if;
  if (select count(*) from retail.cuentas where codigo in ('1689', '4698')) <> 2 then
    raise exception 'ADR-0742: faltan las cuentas 1689 y 4698';
  end if;
end
$verificar$;
