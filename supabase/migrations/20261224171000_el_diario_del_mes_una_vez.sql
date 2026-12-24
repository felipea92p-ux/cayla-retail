-- ============================================================================
-- 20261224171000 — El diario del mes se arma una vez por lectura, y cuesta menos armarlo (ADR-0774)
--
-- EL PROBLEMA PRIMERO. Balance (`fn_balance_por_tienda`) y el Resumen de Finanzas (`fn_resumen_finanzas_partes`) todavía pasaban el corte de 8 s
-- de la API cuando alguien abría Finanzas. Los meses terminados salen de su foto en ~20 ms; el mes en curso se arma desde cero, ~1,1 s de
-- procesador cada vez, y Balance lo armaba DOS veces: una para el estado de resultados y otra para la tela y lo que está en proceso en el Taller.
-- Abrir el Resumen lo armaba cuatro veces, en una base de 2 núcleos y con otras veinte consultas al lado.
--
-- LO QUE CAMBIA (ninguna cifra cambia: es la misma cuenta, con menos trabajo repetido).
--   A. Armar el diario cuesta menos:
--      1. `fn_aliada_ventas` preguntaba de quién es CADA línea vendida en CAYLA y después miraba la sede. Ahora primero se queda con las ventas de las
--         sedes de la aliada en esas fechas, y pregunta solo por esas líneas.
--      2. La tasa del IGV se pregunta una vez por DÍA y no una vez por venta (`fn_asientos`) ni por pago con tarjeta (`fn_asientos_dinero_y_caja`).
--      3. `fn_conteo_explicado` lee solo los movimientos de conteo, calcula el costo una vez por movimiento y no por prenda, y las fechas de
--         Finanzas una vez y no por fila. El diario la llama dos veces.
--      4. Dos índices parciales (PARTES 2 y 3): los movimientos de conteo y la comisión que descontó un abono de tarjeta.
--      5. Y dos lecturas que el Resumen pide al mismo tiempo. El cuadre con Ventas (`fn_cuadre_ventas_finanzas`) comparaba cada venta del mes con todas
--         las demás para saber cuáles siguen en pie: el doble de ventas costaba cuatro veces más. El costo estimado (`fn_costo_estimado_resumen`)
--         preguntaba si cada línea vendida es de la aliada, también en las sedes donde la aliada no vende.
--   B. Balance lo arma una vez: dos tipos (`linea_diario` y `diario_armado`: las líneas Y las fechas que cubren, juntas, para que nadie diga que
--      cubren otras) y una puerta, `fn_diario_armar`. `fn_estado_resultados_de` y `fn_balance_por_tienda_de` reciben ese diario; el Resumen se lo pasa
--      al Balance cuando los pide juntos. Lo de antes del mes sigue saliendo de `fn_bal_diario` (la foto).
--
-- DECIDÍ hacerlo con reemplazos anclados y no pegando las funciones enteras: son más de mil líneas que no cambian. El candado comprueba antes que
--   cada cuerpo es el de `main` y, al final, que el nuevo es, byte por byte, el que se probó.
-- DECIDÍ que solo se comparta el diario de quien ve TODO: la cuenta de una sola tienda sigue por el camino de siempre.
-- DESCARTÉ subir el corte de 8 s: la consulta seguiría ocupando un núcleo, y las demás esperarían más.
-- DESCARTÉ (por ahora) guardar una foto diaria del mes en curso: es un dato derivado más que mantener al día y vencer con cada corrección.
-- SE ROMPE SI alguien suma a `fn_perdida_razon` otro motivo que responda 'conteo': `fn_conteo_explicado` filtra antes por los tres de hoy y no lo
--   vería. O si una regla del diario deja de depender solo de la fecha de su línea: partir el rango en «antes del mes» y «el mes» dejaría de dar lo
--   mismo que pedirlo entero (la foto por meses, ADR-0633, ya se apoya en eso). `pnpm pruebas:diario-del-mes-una-vez` vigila las dos cosas.
--
-- CÓMO SE PEGA. Tres partes, cada una por separado y en orden; las tres se pueden pegar dos veces. La PARTE 1 no toma ninguna tabla. Las PARTES 2 y
-- 3 crean un índice cada una y frenan las escrituras de su tabla mientras lo hacen (milésimas de segundo): con las tiendas cerradas. La web no
-- depende de esto: se puede pegar antes o después de publicar.
--
-- VOLVER ATRÁS. `node scripts/pruebas/_deshacer_20261224171000.mjs --imprimir` escribe el SQL que devuelve las diez funciones a su texto de antes.
-- ============================================================================

-- ===== PARTE 1 · Las funciones =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';

-- 1. El candado (ADR-0622): solo se toca una función que sigue siendo la de `main` o que ya es la de esta migración.
do $candado$
declare
  v record;
  v_md5 text;
begin
  for v in
    select * from (values
      ('retail.fn_aliada_ventas(uuid,date,date,boolean,uuid[])', '357b57b4f24a6459af77ecb0e411d58c', '15d1454966a74405213617a9d671d58d'),
      ('retail.fn_conteo_explicado()', '01ba768b823ee90879ae23a54d0aaf06', '02589a87b9c24bde2451b009ce205f6e'),
      ('retail.fn_asientos(date,date,uuid)', 'e5b48a02f026d1ff90d5be918028f5cd', '040f1b9b0a982f64c9c6327659d1830c'),
      ('retail.fn_asientos_dinero_y_caja(date,date,boolean,uuid[])', 'cf7f270f2c7b67a21ad849a6428acfff', '18c57e44f86d7b0a7b5d339c61d2a2be'),
      ('retail.fn_estado_resultados(date,date,uuid)', 'f45ad4c74d95ec12c2f876af31d7cde3', '26edb797becdc4d249f99fb3a73cc26d'),
      ('retail.fn_balance_por_tienda(date)', '39b774054c027a1b45913b831b25220c', '6fcd2a39dc5e54981aa6daeb59effc4d'),
      ('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])', 'c6e3a31fa064a28e7acc5571091cdff4', '579b334e0f54a168004ac6039dda5240'),
      ('retail.fn_cuadre_ventas_finanzas(date,date)', '2b4781c585d287a501aeae59811cdd94', '5acd03c2c138fee2e227d4a10b999966'),
      ('retail.fn_costo_estimado_resumen(date,date,uuid)', '7e5fe9366b89bfb9d11b234aef67b572', '51fb585384dc8855d4c7c6195d976a15')
    ) as t(firma, de_main, nueva)
  loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma));
    if v_md5 is null then
      raise exception '20261224171000: falta % (¿se pegaron las migraciones anteriores?). No se cambió nada.', v.firma;
    end if;
    if v_md5 not in (v.de_main, v.nueva) then
      raise exception '20261224171000: % cambió (md5 %; se esperaba % de main). Mira qué cambió antes de pegar. No se cambió nada.', v.firma, v_md5, v.de_main;
    end if;
  end loop;
  -- El cuerpo del Balance: la función interna de cinco datos (la de main) o la de seis (la de aquí).
  v_md5 := coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('retail.fn_balance_por_tienda_de(date,retail.fila_estado_resultados[],date,date,uuid)')),
                    (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('retail.fn_balance_por_tienda_de(date,retail.fila_estado_resultados[],date,date,uuid,retail.diario_armado)')));
  if v_md5 is null or v_md5 not in ('cb728f95945f0b7a011069730c34c474', 'c60d15584fc2386bbfbddffada57bbe1') then
    raise exception '20261224171000: fn_balance_por_tienda_de cambió o falta (md5 %). Mira qué cambió antes de pegar. No se cambió nada.', v_md5;
  end if;
end
$candado$;

-- 2. Los dos tipos.
do $tipos$
begin
  if to_regtype('retail.linea_diario') is null then
    create type retail.linea_diario as (fecha date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, glosa text);
  end if;
  if to_regtype('retail.diario_armado') is null then
    create type retail.diario_armado as (desde date, hasta date, filas retail.linea_diario[]);
  end if;
end
$tipos$;
comment on type retail.linea_diario is 'ADR-0774: una línea de fn_diario con los ocho datos que leen el estado de resultados y el Balance.';
comment on type retail.diario_armado is 'ADR-0774: el diario de CAYLA entera ya armado y las fechas que cubre. Lo hace fn_diario_armar.';

-- 3. Armarlo una vez.
create or replace function retail.fn_diario_armar(p_desde date, p_hasta date, p_diario retail.diario_armado)
returns retail.diario_armado
language plpgsql
stable
set search_path = retail, public, extensions
as $$
declare
  -- ADR-0332: Finanzas cuenta desde su fecha de inicio, como el estado de resultados.
  v_desde date := greatest(p_desde, coalesce(retail.fn_finanzas_desde(), p_desde));
begin
  -- Solo para quien ve todo: el de una sola tienda no es el de CAYLA.
  if p_hasta < v_desde or retail.fn_ve_diario_de_todo() is not true then
    return null;
  end if;
  if (p_diario).filas is not null and (p_diario).desde = v_desde and (p_diario).hasta = p_hasta then
    return p_diario;
  end if;
  return row(v_desde, p_hasta, array(select row(d.fecha, d.ubicacion_id, d.asiento, d.regla, d.cuenta, d.debe, d.haber, d.glosa)::retail.linea_diario
                                       from retail.fn_diario(v_desde, p_hasta, null) d))::retail.diario_armado;
end
$$;
comment on function retail.fn_diario_armar(date, date, retail.diario_armado) is
  'USO INTERNO (ADR-0774). El diario de CAYLA entera entre dos días, armado una vez; si p_diario ya es el de esas fechas, devuelve ese. '
  'Null para quien no ve todo o si el rango termina antes de que Finanzas empezara: ahí cada función lee el suyo, como siempre.';

-- 4. El ayudante: toma el cuerpo de una función viva, le hace los cambios anclados (cada texto tiene que estar UNA vez) y la crea con su misma
--    cabecera o, si se le da otra, con esa. Si ya no trae el primer texto, es la nueva (el candado de arriba lo comprobó) y no hace nada.
create or replace function pg_temp.diario_una_vez_cambiar(p_firma text, p_cabecera text, p_cambios text[])
returns void
language plpgsql
as $f$
declare
  v_viejo text;
  v_cuerpo text;
  v_n integer;
  i integer;
begin
  v_viejo := (select p.prosrc from pg_proc p where p.oid = to_regprocedure(p_firma));
  if v_viejo is null or position(p_cambios[1] in v_viejo) = 0 then
    return;
  end if;
  v_cuerpo := v_viejo;
  for i in 1 .. cardinality(p_cambios) by 2 loop
    v_n := (length(v_cuerpo) - length(replace(v_cuerpo, p_cambios[i], ''))) / length(p_cambios[i]);
    if v_n <> 1 then
      raise exception '20261224171000: en % se esperaba una vez «%» y está % veces. No se cambió nada.', p_firma, p_cambios[i], v_n;
    end if;
    v_cuerpo := replace(v_cuerpo, p_cambios[i], p_cambios[i + 1]);
  end loop;
  if p_cabecera is null then
    execute replace(pg_get_functiondef(to_regprocedure(p_firma)), v_viejo, v_cuerpo);
  else
    execute p_cabecera || ' as ' || quote_literal(v_cuerpo);
  end if;
end
$f$;

-- 5. Las ventas de la aliada: primero sus sedes y sus fechas, después de quién es cada línea. Los tres pasos van `materialized` a propósito: sin eso
--    Postgres pregunta por el dueño de todas las líneas del mes antes de mirar la sede.
select pg_temp.diario_una_vez_cambiar('retail.fn_aliada_ventas(uuid,date,date,boolean,uuid[])', null,
  array[
    $v$  vt as (
    select v.id, v.ubicacion_id, (v.created_at at time zone 'America/Lima')::date as f,
           sum(vi.subtotal) as tot, sum(vi.costo_unitario * vi.cantidad) as costo
      from retail.ventas v
      join sedes s on s.ubicacion_id = v.ubicacion_id
      join retail.venta_items vi on vi.venta_id = v.id
      cross join lateral (select retail.fn_dueno_de_la_linea(vi.id) = v_claure as es) o
     where o.es and v.created_at >= v_ini and v.created_at < v_fin and not coalesce(v.es_prueba, false)
       and (v.created_at at time zone 'America/Lima')::date >= v_desde
     group by v.id, v.ubicacion_id, v.created_at
  ),$v$,
    $n$  -- 20261224171000: primero lo de sus sedes en esas fechas; de quién es cada línea se pregunta solo sobre eso.
  vt_de_sus_sedes as materialized (
    select v.id, v.ubicacion_id, v.created_at, vi.id as linea, vi.subtotal, vi.costo_unitario, vi.cantidad
      from retail.ventas v
      join sedes s on s.ubicacion_id = v.ubicacion_id
      join retail.venta_items vi on vi.venta_id = v.id
     where v.created_at >= v_ini and v.created_at < v_fin and not coalesce(v.es_prueba, false)
       and (v.created_at at time zone 'America/Lima')::date >= v_desde
  ),
  vt as (
    select v.id, v.ubicacion_id, (v.created_at at time zone 'America/Lima')::date as f,
           sum(v.subtotal) as tot, sum(v.costo_unitario * v.cantidad) as costo
      from vt_de_sus_sedes v
     where retail.fn_dueno_de_la_linea(v.linea) = v_claure
     group by v.id, v.ubicacion_id, v.created_at
  ),$n$,
    $v$  an as (
    select v.id, v.ubicacion_id, (v.anulado_en at time zone 'America/Lima')::date as f,$v$,
    $n$  an_de_sus_sedes as materialized (
    select v.id, vi.id as linea
      from retail.ventas v
      join sedes s on s.ubicacion_id = v.ubicacion_id
      join retail.venta_items vi on vi.venta_id = v.id
     where v.estado = 'anulada' and v.anulado_en >= v_ini and v.anulado_en < v_fin and not coalesce(v.es_prueba, false)
       and (v.created_at at time zone 'America/Lima')::date >= v_desde
  ),
  an as (
    select v.id, v.ubicacion_id, (v.anulado_en at time zone 'America/Lima')::date as f,$n$,
    $v$      from retail.ventas v
      join sedes s on s.ubicacion_id = v.ubicacion_id
      join retail.venta_items vi on vi.venta_id = v.id
      left join retail.venta_anulacion_items ai on ai.venta_item_id = vi.id
      cross join lateral (select retail.fn_dueno_de_la_linea(vi.id) = v_claure as es) o
     where o.es and v.estado = 'anulada' and v.anulado_en >= v_ini and v.anulado_en < v_fin and not coalesce(v.es_prueba, false)
       and (v.created_at at time zone 'America/Lima')::date >= v_desde
$v$,
    $n$      from (select x.linea from an_de_sus_sedes x where retail.fn_dueno_de_la_linea(x.linea) = v_claure) suya
      join retail.venta_items vi on vi.id = suya.linea
      join retail.ventas v on v.id = vi.venta_id
      left join retail.venta_anulacion_items ai on ai.venta_item_id = vi.id
$n$
  ]);

-- 6. Lo que falta en un conteo y tiene explicación.
select pg_temp.diario_una_vez_cambiar('retail.fn_conteo_explicado()', null,
  array[
    $v$  with
  u as (
    select m.id as mov, m.ubicacion_id as ub, m.created_at as t, (m.created_at at time zone 'America/Lima')::date as dia,
           v.producto_id as prod, p.categoria_id as cat, v.talla_id as talla, v.color_codigo as color,
           retail.fn_perdida_lado(m.tipo, m.motivo, m.cantidad) as lado,
           retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at) as costo, g.n
      from retail.movimientos m
      join retail.variantes v on v.id = m.variante_id
      join retail.productos p on p.id = v.producto_id
      cross join lateral generate_series(1, abs(m.cantidad)) as g(n)
     where retail.fn_perdida_razon(m.tipo, m.motivo, m.cantidad) = 'conteo'
       and m.variante_id <> '22222222-2222-4222-8222-222222222222'
       and not retail.fn_movimiento_es_de_claure(m.empresa_id, m.ubicacion_id, m.created_at)
       -- Solo lo que el diario asienta: faltantes desde el corte de mermas, sobrantes desde el de sobrantes.
       and m.created_at >= case when retail.fn_perdida_lado(m.tipo, m.motivo, m.cantidad) = 'perdida'
                                then retail.fn_mermas_asientan_desde() else retail.fn_sobrantes_asientan_desde() end
  ),$v$,
    $n$  with
  -- 20261224171000: las fechas de Finanzas, una vez (eran una consulta por fila).
  fd as materialized (
    select retail.fn_finanzas_desde() as finanzas, retail.fn_mermas_asientan_desde() as mermas, retail.fn_sobrantes_asientan_desde() as sobrantes
  ),
  -- 20261224171000: los movimientos de conteo, con su costo una vez por movimiento y no por prenda. La definición sigue siendo `fn_perdida_razon`; los
  -- tres motivos van además escritos porque así los encuentra su índice (`movimientos_de_conteo_idx`). Un cuarto motivo que diga 'conteo' se suma aquí.
  mc as materialized (
    select m.id, m.ubicacion_id, m.variante_id, m.created_at, m.cantidad,
           retail.fn_perdida_lado(m.tipo, m.motivo, m.cantidad) as lado,
           retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at) as costo
      from retail.movimientos m
     where m.tipo = 'ajuste' and m.motivo in ('conteo', 'conteo_fisico', 'hallazgo_conteo')
       and retail.fn_perdida_razon(m.tipo, m.motivo, m.cantidad) = 'conteo'
       and m.variante_id <> '22222222-2222-4222-8222-222222222222'
       and not retail.fn_movimiento_es_de_claure(m.empresa_id, m.ubicacion_id, m.created_at)
       -- Solo lo que el diario asienta: faltantes desde el corte de mermas, sobrantes desde el de sobrantes.
       and m.created_at >= case when retail.fn_perdida_lado(m.tipo, m.motivo, m.cantidad) = 'perdida'
                                then (select fd.mermas from fd) else (select fd.sobrantes from fd) end
  ),
  u as (
    select m.id as mov, m.ubicacion_id as ub, m.created_at as t, (m.created_at at time zone 'America/Lima')::date as dia,
           v.producto_id as prod, p.categoria_id as cat, v.talla_id as talla, v.color_codigo as color,
           m.lado, m.costo, g.n
      from mc m
      join retail.variantes v on v.id = m.variante_id
      join retail.productos p on p.id = v.producto_id
      cross join lateral generate_series(1, abs(m.cantidad)) as g(n)
  ),$n$,
    $v$       and (retail.fn_finanzas_desde() is null or v.created_at >= (retail.fn_finanzas_desde()::timestamp at time zone 'America/Lima'))$v$,
    $n$       and ((select fd.finanzas from fd) is null or v.created_at >= ((select fd.finanzas from fd)::timestamp at time zone 'America/Lima'))$n$
  ]);

-- 7. La tasa del IGV, una vez por día de venta.
select pg_temp.diario_una_vez_cambiar('retail.fn_asientos(date,date,uuid)', null,
  array[
    $v$  vv as (select vt.*, round(vt.tot - vt.tot / (1 + retail.fn_tasa_igv(vt.f)), 2) as igv from vt),$v$,
    $n$  -- 20261224171000: la tasa del IGV se pregunta una vez por día, no una vez por venta.
  tasa_vt as materialized (select x.f, retail.fn_tasa_igv(x.f) as tasa from (select distinct vt.f from vt) x),
  vv as (select vt.*, round(vt.tot - vt.tot / (1 + tv.tasa), 2) as igv from vt join tasa_vt tv on tv.f = vt.f),$n$
  ]);

-- 8. Y en las comisiones estimadas de las tarjetas, una vez por día de cobro (la de los lotes del período y la de los lotes que cubre cada abono).
select pg_temp.diario_una_vez_cambiar('retail.fn_asientos_dinero_y_caja(date,date,boolean,uuid[])', null,
  array[
    $v$                        + case when t.igv_sobre_tasa then round(round(p.monto * t.tasa_pct / 100, 2) * retail.fn_tasa_igv(p.f), 2) else 0 end$v$,
    $n$                        + case when t.igv_sobre_tasa then round(round(p.monto * t.tasa_pct / 100, 2) * ti.tasa, 2) else 0 end$n$,
    $v$  lotes_est as ($v$,
    $n$  -- 20261224171000: los pagos con tarjeta del período y, aparte, la tasa del IGV de cada día (era una consulta por pago).
  pagos_est as materialized (
    select vp.cuenta_dinero_id as cuenta_id, (v.created_at at time zone 'America/Lima')::date as f, v.ubicacion_id, vp.metodo as medio, vp.monto, m.id as maquina_id
      from retail.venta_pagos vp
      join retail.ventas v on v.id = vp.venta_id
      join retail.pos_maquinas m on m.cuenta_id = vp.cuenta_dinero_id
     where p_todo and v.estado = 'completada' and not coalesce(v.es_prueba, false)
       and v.created_at >= (greatest(p_desde, coalesce(retail.fn_finanzas_desde(), p_desde))::timestamp at time zone 'America/Lima')
       and v.created_at < ((p_hasta + 1)::timestamp at time zone 'America/Lima')
  ),
  tasa_est as materialized (select x.f, retail.fn_tasa_igv(x.f) as tasa from (select distinct p.f from pagos_est p) x),
  lotes_est as ($n$,
    $v$      from (select vp.cuenta_dinero_id as cuenta_id, (v.created_at at time zone 'America/Lima')::date as f, v.ubicacion_id, vp.metodo as medio, vp.monto, m.id as maquina_id
              from retail.venta_pagos vp
              join retail.ventas v on v.id = vp.venta_id
              join retail.pos_maquinas m on m.cuenta_id = vp.cuenta_dinero_id
             where p_todo and v.estado = 'completada' and not coalesce(v.es_prueba, false)
               and v.created_at >= (greatest(p_desde, coalesce(retail.fn_finanzas_desde(), p_desde))::timestamp at time zone 'America/Lima')
               and v.created_at < ((p_hasta + 1)::timestamp at time zone 'America/Lima')) p
$v$,
    $n$      from pagos_est p
      join tasa_est ti on ti.f = p.f
$n$,
    $v$  comision_abonos as ($v$,
    $n$  pagos_abonados as materialized (
    select vp.cuenta_dinero_id as cuenta_id, (v.created_at at time zone 'America/Lima')::date as f, v.ubicacion_id, vp.metodo as medio, vp.monto, m.id as maquina_id
      from (select min(a.fecha) as d0, max(a.fecha) as d1
              from retail.pos_abonos_lotes a
              join retail.movimientos_dinero d on d.id = a.movimiento_dinero_id and d.estado = 'vigente'
             where p_todo and d.fecha between p_desde and p_hasta) w
      join retail.ventas v on v.created_at >= (w.d0::timestamp at time zone 'America/Lima') and v.created_at < ((w.d1 + 1)::timestamp at time zone 'America/Lima')
      join retail.venta_pagos vp on vp.venta_id = v.id
      join retail.pos_maquinas m on m.cuenta_id = vp.cuenta_dinero_id
     where v.estado = 'completada' and not coalesce(v.es_prueba, false)
  ),
  tasa_abonados as materialized (select x.f, retail.fn_tasa_igv(x.f) as tasa from (select distinct p.f from pagos_abonados p) x),
  comision_abonos as ($n$,
    $v$                        + case when t.igv_sobre_tasa then round(round(c.monto * t.tasa_pct / 100, 2) * retail.fn_tasa_igv(c.f), 2) else 0 end$v$,
    $n$                        + case when t.igv_sobre_tasa then round(round(c.monto * t.tasa_pct / 100, 2) * ti.tasa, 2) else 0 end$n$,
    $v$      from (select vp.cuenta_dinero_id as cuenta_id, (v.created_at at time zone 'America/Lima')::date as f, v.ubicacion_id, vp.metodo as medio, vp.monto, m.id as maquina_id
              from (select min(a.fecha) as d0, max(a.fecha) as d1
                      from retail.pos_abonos_lotes a
                      join retail.movimientos_dinero d on d.id = a.movimiento_dinero_id and d.estado = 'vigente'
                     where p_todo and d.fecha between p_desde and p_hasta) w
              join retail.ventas v on v.created_at >= (w.d0::timestamp at time zone 'America/Lima') and v.created_at < ((w.d1 + 1)::timestamp at time zone 'America/Lima')
              join retail.venta_pagos vp on vp.venta_id = v.id
              join retail.pos_maquinas m on m.cuenta_id = vp.cuenta_dinero_id
             where v.estado = 'completada' and not coalesce(v.es_prueba, false)) c
$v$,
    $n$      from pagos_abonados c
      join tasa_abonados ti on ti.f = c.f
$n$
  ]);

-- 9. El estado de resultados: su mismo cuerpo, que ahora puede recibir el diario ya armado. La de siempre queda como envoltorio.
select pg_temp.diario_una_vez_cambiar('retail.fn_estado_resultados(date,date,uuid)',
  $cabecera$create or replace function retail.fn_estado_resultados_de(p_desde date, p_hasta date, p_ubicacion_id uuid, p_diario retail.diario_armado)
returns table(ubicacion_id uuid, unidad text, nombre text, orden integer, ventas_netas numeric, costo_ventas numeric, fletes numeric, mermas numeric, margen_bruto numeric, planilla numeric, depreciacion numeric, gastos_operacion numeric, resultado numeric, igv_ventas numeric, detalle_gastos jsonb, detalle_mermas jsonb, unidades_sin_costo bigint, mermas_sin_costo bigint, asientos_descuadrados bigint, planilla_visible boolean, planilla_nota text)
language plpgsql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$  a as materialized (select * from retail.fn_diario(p_desde, p_hasta, p_ubicacion_id)),$v$,
    $n$  -- 20261224171000: si quien llama ya armó el diario de estas mismas fechas, para CAYLA entera, se lee ese.
  a as materialized (
    select d.ubicacion_id, d.asiento, d.regla, d.cuenta, d.debe, d.haber, d.glosa from unnest((p_diario).filas) d where v_usa_diario
    union all
    select d.ubicacion_id, d.asiento, d.regla, d.cuenta, d.debe, d.haber, d.glosa from retail.fn_diario(p_desde, p_hasta, p_ubicacion_id) d where not v_usa_diario
  ),$n$,
    $v$  v_planilla boolean := retail.fn_planilla_visible();
begin$v$,
    $n$  v_planilla boolean := retail.fn_planilla_visible();
  v_usa_diario boolean;
begin$n$,
    $v$  v_fin := ((p_hasta + 1)::timestamp at time zone 'America/Lima');

  return query$v$,
    $n$  v_fin := ((p_hasta + 1)::timestamp at time zone 'America/Lima');
  v_usa_diario := coalesce(v_todo and (p_diario).filas is not null and (p_diario).desde = p_desde and (p_diario).hasta = p_hasta, false);

  return query$n$
  ]);
create or replace function retail.fn_estado_resultados(p_desde date, p_hasta date, p_ubicacion_id uuid default null)
returns table(ubicacion_id uuid, unidad text, nombre text, orden integer, ventas_netas numeric, costo_ventas numeric, fletes numeric, mermas numeric, margen_bruto numeric, planilla numeric, depreciacion numeric, gastos_operacion numeric, resultado numeric, igv_ventas numeric, detalle_gastos jsonb, detalle_mermas jsonb, unidades_sin_costo bigint, mermas_sin_costo bigint, asientos_descuadrados bigint, planilla_visible boolean, planilla_nota text)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select * from retail.fn_estado_resultados_de(p_desde, p_hasta, p_ubicacion_id, null)
$$;

-- 10. El Balance de cada sede: el diario del mes, una vez, para el estado de resultados y para la tela, lo en proceso y lo a prueba del Taller.
--     La interna de cinco datos se quita: nadie más la llama, y dejar las dos sería tener el cuerpo dos veces.
select pg_temp.diario_una_vez_cambiar('retail.fn_balance_por_tienda_de(date,retail.fila_estado_resultados[],date,date,uuid)',
  $cabecera$create or replace function retail.fn_balance_por_tienda_de(p_corte date, p_er retail.fila_estado_resultados[], p_er_desde date, p_er_hasta date, p_er_ubicacion uuid, p_diario retail.diario_armado)
returns table(ubicacion_id uuid, nombre text, tipo text, caja numeric, caja_visible boolean, mercaderia numeric, activos_fijos numeric, activos_costo numeric, activos_depreciacion numeric, facturas_por_pagar numeric, invertido numeric, ventas_mes numeric, utilidad_mes numeric, rinde numeric, desde date, hasta date, planilla_visible boolean, telas numeric, en_proceso numeric, a_prueba numeric)
language plpgsql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$  v_primer_taller uuid := (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1);
begin$v$,
    $n$  v_primer_taller uuid := (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1);
  -- 20261224171000: el diario del mes que muestra el Balance, armado una vez para las dos cosas que lo leen (solo para quien ve todo).
  v_diario retail.diario_armado;
  v_junto boolean;
  v_tal_hasta date;
begin$n$,
    $v$  return query
  with
  un as materialized ($v$,
    $n$  if v_lider and (not v_usa_er
                  or (v_arr is not null and v_corte >= v_arr
                      and exists (select 1 from retail.ubicaciones u where u.tipo = 'taller' and u.id = any (v_ubics) and u.activo))) then
    v_diario := retail.fn_diario_armar(v_desde, v_corte, p_diario);
  end if;
  v_junto := (v_diario).filas is not null;
  -- Con el mes ya armado, `fn_bal_diario` solo trae lo de antes de él (la foto de los meses terminados).
  v_tal_hasta := case when v_junto then greatest((v_diario).desde - 1, coalesce(v_arr, v_corte)) else greatest(v_corte, coalesce(v_arr, v_corte)) end;
  return query
  with
  un as materialized ($n$,
    $v$           from retail.fn_estado_resultados(v_desde, v_corte, case when v_lider then null else v_ubics[1] end) e$v$,
    $n$           from retail.fn_estado_resultados_de(v_desde, v_corte, case when v_lider then null else v_ubics[1] end, v_diario) e$n$,
    $v$          from retail.fn_bal_diario(coalesce(v_arr, v_corte), greatest(v_corte, coalesce(v_arr, v_corte))) x
         where v_arr is not null and v_corte >= v_arr - 1 and exists (select 1 from un where un.tipo = 'taller')
           and x.fecha <= v_corte and x.cuenta in ('241', '231', '2097')
        union all$v$,
    $n$          from retail.fn_bal_diario(coalesce(v_arr, v_corte), v_tal_hasta) x
         where v_arr is not null and v_corte >= v_arr - 1 and exists (select 1 from un where un.tipo = 'taller')
           and (not v_junto or v_arr < (v_diario).desde)
           and x.fecha <= v_corte and x.cuenta in ('241', '231', '2097')
        union all
        select x.ubicacion_id, x.cuenta, x.debe - x.haber
          from unnest((v_diario).filas) x
         where v_junto and v_arr is not null and v_corte >= v_arr - 1 and exists (select 1 from un where un.tipo = 'taller')
           and x.fecha >= v_arr and x.fecha <= v_corte and x.cuenta in ('241', '231', '2097')
        union all$n$
  ]);
create or replace function retail.fn_balance_por_tienda(p_corte date default null)
returns table(ubicacion_id uuid, nombre text, tipo text, caja numeric, caja_visible boolean, mercaderia numeric, activos_fijos numeric, activos_costo numeric, activos_depreciacion numeric, facturas_por_pagar numeric, invertido numeric, ventas_mes numeric, utilidad_mes numeric, rinde numeric, desde date, hasta date, planilla_visible boolean, telas numeric, en_proceso numeric, a_prueba numeric)
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select * from retail.fn_balance_por_tienda_de(p_corte, null, null, null, null, null)
$$;

-- 11. El Resumen: pedido con el balance, arma el diario del mes una vez y se lo pasa a los dos.
select pg_temp.diario_una_vez_cambiar('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])', null,
  array[
    $v$      v_er := array(select e::retail.fila_estado_resultados from retail.fn_estado_resultados(v_mes, v_hoy, v_ubic) e);$v$,
    $n$      -- 20261224171000: el balance de cada sede lee este mismo diario. Sin balance no hay con quién compartirlo.
      if 'balance' = any (p_partes) and v_ubic is null then
        v_diario := retail.fn_diario_armar(v_mes, v_hoy, null);
      end if;
      v_er := array(select e::retail.fila_estado_resultados from retail.fn_estado_resultados_de(v_mes, v_hoy, v_ubic, v_diario) e);$n$,
    $v$  v_libro retail.dinero_libro_armado;
begin$v$,
    $n$  v_libro retail.dinero_libro_armado;
  -- 20261224171000: el diario del mes de CAYLA entera, armado UNA vez en esta lectura; lo usan `resultados_mes` y `balance`.
  v_diario retail.diario_armado;
begin$n$,
    $v$retail.fn_balance_por_tienda_de(v_hoy, v_er, v_mes, v_hoy, v_ubic) with ordinality b;$v$,
    $n$retail.fn_balance_por_tienda_de(v_hoy, v_er, v_mes, v_hoy, v_ubic, v_diario) with ordinality b;$n$
  ]);

drop function if exists retail.fn_balance_por_tienda_de(date, retail.fila_estado_resultados[], date, date, uuid);

comment on function retail.fn_estado_resultados_de(date, date, uuid, retail.diario_armado) is
  'USO INTERNO (ADR-0774). El cuerpo de fn_estado_resultados, que puede recibir el diario ya armado de esas mismas fechas (CAYLA entera).';
comment on function retail.fn_balance_por_tienda_de(date, retail.fila_estado_resultados[], date, date, uuid, retail.diario_armado) is
  'USO INTERNO (ADR-0661, ADR-0774). El cuerpo de fn_balance_por_tienda, que puede recibir el estado de resultados y el diario del mes ya armados.';

-- 12. El cuadre con Ventas: cada línea del diario trae el estado de hoy de su venta, en vez de buscarlo aparte.
select pg_temp.diario_una_vez_cambiar('retail.fn_cuadre_ventas_finanzas(date,date)', null,
  array[
    $v$  a as materialized (select * from retail.fn_diario(p_desde, p_hasta, null)),
  -- Cada venta del diario con su estado de hoy: el diario registra también las que luego se anularon.
  estado as materialized (
    select v.id, v.estado from retail.ventas v where v.id in (select a.origen_id from a where a.regla = 'venta')
  ),$v$,
    $n$  -- Cada venta del diario con su estado de hoy: el diario registra también las que luego se anularon.
  -- 20261224171000: el estado viene en la misma línea. Buscado aparte, el IGV de las completadas comparaba cada venta con todas las demás.
  a as materialized (
    select d.ubicacion_id, d.regla, d.cuenta, d.debe, d.haber, v.estado
      from retail.fn_diario(p_desde, p_hasta, null) d
      left join retail.ventas v on d.regla = 'venta' and v.id = d.origen_id
  ),$n$,
    $v$    select a.ubicacion_id as u, a.regla, e.estado, sum(a.haber - a.debe) as monto$v$,
    $n$    select a.ubicacion_id as u, a.regla, a.estado, sum(a.haber - a.debe) as monto$n$,
    $v$
      left join estado e on a.regla = 'venta' and e.id = a.origen_id
     group by a.ubicacion_id, a.regla, e.estado$v$,
    $n$
     group by a.ubicacion_id, a.regla, a.estado$n$,
    $v$      from a join estado e on e.id = a.origen_id
     where a.regla = 'venta' and a.cuenta = '4011' and e.estado = 'completada'$v$,
    $n$      from a
     where a.regla = 'venta' and a.cuenta = '4011' and a.estado = 'completada'$n$
  ]);

-- 13. El costo estimado: si una línea es de la aliada se pregunta solo en las sedes donde ella vende. Es la primera condición de
--     `fn_item_es_de_claure` (ADR-0583), mirada una vez por lectura y no una vez por línea.
select pg_temp.diario_una_vez_cambiar('retail.fn_costo_estimado_resumen(date,date,uuid)', null,
  array[
    $v$  v_fin timestamptz;
begin$v$,
    $n$  v_fin timestamptz;
  -- 20261224171000: las sedes donde vende una aliada con cuenta corriente; en las demás ninguna línea es suya.
  v_con_aliada uuid[] := array(select es.ubicacion_id from retail.empresa_sedes es join retail.empresas e on e.id = es.empresa_id
                                where e.id <> retail.fn_empresa_casa_id() and e.cuenta_corriente_desde is not null);
begin$n$,
    $v$       and not retail.fn_item_es_de_claure(vi.id, v.ubicacion_id, v.created_at)$v$,
    $n$       and not (v.ubicacion_id = any (v_con_aliada) and retail.fn_item_es_de_claure(vi.id, v.ubicacion_id, v.created_at))$n$
  ]);

-- 14. Permisos: las internas, cerradas; las dos de siempre, como estaban.
revoke all on function retail.fn_diario_armar(date, date, retail.diario_armado) from public, anon, authenticated;
revoke all on function retail.fn_estado_resultados_de(date, date, uuid, retail.diario_armado) from public, anon, authenticated;
revoke all on function retail.fn_balance_por_tienda_de(date, retail.fila_estado_resultados[], date, date, uuid, retail.diario_armado) from public, anon, authenticated;
revoke all on function retail.fn_estado_resultados(date, date, uuid) from public, anon;
revoke all on function retail.fn_balance_por_tienda(date) from public, anon;
grant execute on function retail.fn_estado_resultados(date, date, uuid) to authenticated;
grant execute on function retail.fn_balance_por_tienda(date) to authenticated;

-- 15. Que haya quedado lo que se probó, byte por byte: si algo no calza, se deshace todo.
do $final$
declare
  v record;
begin
  for v in
    select * from (values
      ('retail.fn_aliada_ventas(uuid,date,date,boolean,uuid[])', '15d1454966a74405213617a9d671d58d'),
      ('retail.fn_conteo_explicado()', '02589a87b9c24bde2451b009ce205f6e'),
      ('retail.fn_asientos(date,date,uuid)', '040f1b9b0a982f64c9c6327659d1830c'),
      ('retail.fn_asientos_dinero_y_caja(date,date,boolean,uuid[])', '18c57e44f86d7b0a7b5d339c61d2a2be'),
      ('retail.fn_estado_resultados(date,date,uuid)', '26edb797becdc4d249f99fb3a73cc26d'),
      ('retail.fn_balance_por_tienda(date)', '6fcd2a39dc5e54981aa6daeb59effc4d'),
      ('retail.fn_resumen_finanzas_partes(uuid,boolean,text[])', '579b334e0f54a168004ac6039dda5240'),
      ('retail.fn_cuadre_ventas_finanzas(date,date)', '5acd03c2c138fee2e227d4a10b999966'),
      ('retail.fn_costo_estimado_resumen(date,date,uuid)', '51fb585384dc8855d4c7c6195d976a15'),
      ('retail.fn_balance_por_tienda_de(date,retail.fila_estado_resultados[],date,date,uuid,retail.diario_armado)', 'c60d15584fc2386bbfbddffada57bbe1'),
      ('retail.fn_estado_resultados_de(date,date,uuid,retail.diario_armado)', '0d13d7e53533055680483505e5a82956'),
      ('retail.fn_diario_armar(date,date,retail.diario_armado)', '2d2bede2a4dfda5b31e848a524a43a62')
    ) as t(firma, nueva)
  loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma)) is distinct from v.nueva then
      raise exception '20261224171000: % no quedó como la que se probó. No se cambió nada.', v.firma;
    end if;
  end loop;
end
$final$;
reset lock_timeout;

-- ===== PARTE 2 · El índice de los movimientos de conteo =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';
create index if not exists movimientos_de_conteo_idx on retail.movimientos (created_at)
  where tipo = 'ajuste' and motivo in ('conteo', 'conteo_fisico', 'hallazgo_conteo');
comment on index retail.movimientos_de_conteo_idx is 'ADR-0774: lo lee fn_conteo_explicado (el diario, dos veces por armado). Los tres motivos son los que fn_perdida_razon llama «conteo».';
reset lock_timeout;

-- ===== PARTE 3 · El índice de la comisión que descontó un abono =====
set search_path = retail, public, extensions;
set lock_timeout = '3s';
create index if not exists movimientos_dinero_gasto_comision_idx on retail.movimientos_dinero (gasto_comision_id) where gasto_comision_id is not null;
comment on index retail.movimientos_dinero_gasto_comision_idx is 'ADR-0774: por cada gasto, el diario busca si lo descontó un abono de tarjeta.';
reset lock_timeout;
select '20261224171000 · QUEDÓ BIEN: el diario del mes se arma una vez en Balance y en el Resumen, y armarlo cuesta menos' as resultado;
