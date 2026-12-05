-- ============================================================================
-- 20261204224000_venta_interna_del_taller.sql — CAYLA V2 (ADR-0734, parte 3b; actividad 3 de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   Desde la actividad 2 cada caja que sale del Taller lleva el precio al que el Taller la entrega y lo que le costó. Nadie lo usaba: la tienda
--   recibía la prenda al costo del Taller (3a), el Taller no registraba ningún ingreso y su columna del estado de resultados solo mostraba gastos.
--   Así no se puede saber si el Taller gana o pierde («El Taller ya vende, pero sin ingreso», informe del 2026-12-03).
--
-- QUÉ HACE.
--   1. Cuando una tienda recibe una caja del Taller con precio, la prenda entra a su costo de tienda AL PRECIO DEL TALLER, como una compra
--      (Felipe 2026-12-04, «Dos costos»: «lo que está en una tienda, al precio del Taller»). `fn_costo_cruza_al_entrar` (reescrita) mira primero
--      el precio de la línea; sin precio, todo sigue como en la 3a.
--   2. El diario lo asienta el día en que la tienda recibe (`fn_asientos_venta_interna`, nueva, unida a `fn_asientos`):
--        · en el Taller, la venta a su precio (1699 contra 7019) y la prenda que sale a su costo (691 contra 201);
--        · en la tienda, la prenda que entra al precio del Taller (201 contra 1699).
--      La 201 de cada sede sigue siendo el valor de su stock: la tienda la tiene al precio del Taller y el Taller la dio de baja a su costo. La 1699
--      es lo que las tiendas le deben al Taller: en CAYLA suma cero.
--   3. CAYLA no se vende a sí misma. El estado de resultados suma la columna «Venta interna», que quita esa venta y el mismo monto del costo (el
--      paso 1 de una consolidación; el paso 2, el margen de lo que sigue sin venderse en las tiendas, es la actividad 4). CAYLA sigue siendo la suma
--      de sus columnas: el presupuesto y todo lo que suma columnas queda bien sin tocarlo. El presupuesto solo deja de buscarle topes de gasto a
--      esa columna: no tiene ubicación y habría tomado los de «De la empresa».
--   4. El cuadre de Ventas con Finanzas deja fuera la 7019: no es una venta a un cliente.
--
-- CONTRATO (Liskov)
--   PROMETE: cada entrada de traslado cuya línea salió de un Taller con precio (`transferencia_items_taller`) mueve el costo de tienda a ese precio
--            y deja dos asientos cuadrados del mismo día, uno en el Taller y otro en la tienda, por lo recibido (no por lo enviado). En CAYLA, la
--            columna «Venta interna» los anula y la 1699 suma cero.
--   ASUME:   el precio y el costo real de la línea no cambian después de enviarse (disparador de ADR-0733); las entradas de traslado no se editan
--            ni se borran (movimientos es solo de agregar); `fn_asientos` es la única entrada al diario vivo.
--   NO HACE: no revierte nada cuando una tienda devuelve prendas al Taller (abajo), no quita del consolidado el margen de lo que sigue sin
--            venderse (actividad 4) y no cambia lo que ya pasó: solo una caja con precio (actividad 2) genera asientos, y esas recién existen al pegar.
--            Una talla o un color que no venía en la caja y llega de más («salió del origen») no tiene precio en ella: cruza al costo del Taller,
--            como en la 3a, sin venta.
--
-- LA DEVOLUCIÓN, HASTA LA PARTE 3c. Una caja de una tienda al Taller no lleva precio: cruza como en la 3a, al costo de tienda, y no revierte la
-- venta. El margen del viaje completo sale bien (el Taller la recibe a lo que la tienda pagó y, si la vuelve a mandar, gana cero con ella), pero
-- su venta y su costo cuentan el viaje dos veces. «Devolver al Taller» (la falla, parte 3c) y devolver lo que no se vende (actividad 7) lo
-- revierten a su precio y su costo.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · La tienda con una prenda del Taller a un costo y el diario de la tienda a otro: el costo y el asiento leen el MISMO precio (`fn_precio_del_taller`).
--   · El Taller con un costo de lo entregado distinto del que dio de baja el stock: el asiento y el cruce sin precio leen el MISMO costo de salida
--     (`fn_costo_al_salir`, el que la caja congeló al salir, ADR-0733); la prenda de más que «salió del origen» días después, el de ese día.
--   · Contar la venta interna como venta de CAYLA: la columna «Venta interna» la resta en el estado de resultados y el cuadre no la mira.
--   · Un asiento de una sola sede descuadrado: cada lado cuadra solo (el Taller: 1699 = 7019 y 691 = 201; la tienda: 201 = 1699).
--   · Una foto del diario de un mes cerrado que no ve una venta interna corregida después: las tres tablas nuevas que lee el diario la vencen
--     como las demás (ADR-0633).
--
-- DECIDÍ una cuenta puente de gestión (1699) entre el Taller y la tienda. DESCARTÉ un asiento que cruce sedes (debe en la tienda, haber en el
-- Taller): cuadra en CAYLA pero no en cada sede, y `fn_asientos_descuadrados` atribuye cada asiento a una sola sede. SE ROMPE SI alguien cuadra la
-- 1699 contra el banco: es un número de gestión, nadie le paga.
-- DECIDÍ una columna más en el estado de resultados («Venta interna») en vez de restar dentro de CAYLA. DESCARTÉ restar solo en CAYLA: el
-- presupuesto suma las columnas para armar CAYLA, y la venta interna del Taller habría inflado las ventas de la empresa. SE ROMPE SI un lector
-- nuevo trata toda fila sin ubicación como «De la empresa» (el presupuesto lo hacía: por eso se le quita a esta columna).
-- DECIDÍ la cuenta 7019 y no la 7012 «Ventas de producción propia (Taller)». DESCARTÉ la 7012: con un solo RUC los libros van a costo real (informe
-- §4) y la 7012 queda para cuando el Taller le venda a alguien de afuera. SE ROMPE SI el contador exporta el diario a SUNAT sin quitar la 7019 ni la 1699.
--
-- CÓMO VERIFICAR. pnpm pruebas:venta-interna-taller (y pnpm pruebas:dos-costos, que ahora recibe al precio del Taller).
-- CÓMO SE PEGA. Después de 20261204202000 (la 3a: reescribe su disparador `fn_costo_cruza_al_entrar`). Una sola parte: dos cuentas nuevas,
-- funciones nuevas, reemplazos anclados (sus textos no llevan ninguna lectura con asignación a una variable) y tres disparadores de la foto del
-- diario (`create or replace trigger`, candado corto con `lock_timeout`; si dice «lock timeout», se repite); sin `alter` de tablas en uso, sin
-- políticas y sin `drop trigger`. Se puede pegar dos veces. Si alguna vez se vuelve a pegar la 3a, después se vuelve a pegar ESTA: la 3a recrea
-- entero el disparador y lo dejaría sin precio. Felipe 2026-12-04: las migraciones de las actividades se pegan al final, en orden.
-- ============================================================================
-- Todo va con `retail.` adelante (como la 3a): la migración no cambia la ruta de búsqueda de quien la pega.
set lock_timeout = '3s';

-- ---------- 1. Las dos cuentas de gestión ----------
-- 7019: lo que el Taller le vende a las tiendas. Es de la sección «ventas» para que la columna del Taller la muestre; CAYLA no la cuenta.
-- 1699: lo que las tiendas le deben al Taller por lo que les entregó. En el Taller suma, en la tienda resta, y en CAYLA da cero.
insert into retail.cuentas (codigo, nombre, tipo, seccion_resultados, orden) values
  ('7019', 'Venta interna del Taller a las tiendas (gestión: CAYLA no la cuenta)', 'ingreso', 'ventas', 15),
  ('1699', 'Entre sedes: lo que las tiendas le deben al Taller (gestión: en CAYLA suma cero)', 'activo', null, 4)
on conflict (codigo) do nothing;

-- ---------- 2. El precio y el costo con que una línea salió del Taller ----------
-- Una sola definición para el costo de la prenda (el disparador) y para el diario (el asiento): los dos leen lo mismo.
create or replace function retail.fn_precio_del_taller(p_transferencia_id uuid, p_variante_id uuid)
returns numeric
language sql
stable
set search_path = retail, public, extensions
as $$
  select pt.precio
    from retail.transferencia_items ti
    join retail.transferencia_items_taller tit on tit.transferencia_item_id = ti.id
    join retail.precios_taller pt on pt.id = tit.precio_taller_id
   where ti.transferencia_id = p_transferencia_id and ti.variante_id = p_variante_id
$$;
comment on function retail.fn_precio_del_taller(uuid, uuid) is
  'ADR-0734 (3b): el precio por prenda con que esa talla y color salió del Taller en ese traslado (ADR-0733). Nulo si la línea no salió de un Taller con precio.';

create or replace function retail.fn_costo_al_salir(p_transferencia_id uuid, p_variante_id uuid)
returns numeric
language plpgsql
stable
set search_path = retail, public, extensions
as $$
declare
  v_costo    numeric;
  v_origen   uuid;
  v_salio_en timestamptz;
begin
  -- Si salió del Taller con su costo congelado (ADR-0733), ese.
  v_costo := (select tit.costo_real
                from retail.transferencia_items ti
                join retail.transferencia_items_taller tit on tit.transferencia_item_id = ti.id
               where ti.transferencia_id = p_transferencia_id and ti.variante_id = p_variante_id);
  if v_costo is not null then
    return v_costo;
  end if;
  -- Si no, lo que costaba en su sede al salir: su salida más reciente en este traslado (también la de una prenda de más que «salió del origen»,
  -- ADR-0404) o, sin salida, cuando se armó el traslado.
  v_origen := (select t.ubicacion_origen_id from retail.transferencias t where t.id = p_transferencia_id);
  v_salio_en := coalesce(
    (select max(m.created_at)
       from retail.movimientos m
       left join retail.transferencia_items ti on ti.id = m.transferencia_item_id
       left join retail.transferencia_recepciones trs on trs.id = m.transferencia_recepcion_id
      where coalesce(ti.transferencia_id, trs.transferencia_id) = p_transferencia_id
        and m.variante_id = p_variante_id and m.tipo = 'salida'),
    (select t.created_at from retail.transferencias t where t.id = p_transferencia_id));
  return retail.fn_costo_en_al(p_variante_id, v_origen, v_salio_en);
end
$$;
comment on function retail.fn_costo_al_salir(uuid, uuid) is
  'ADR-0734: lo que costaba esa talla y color al salir de su sede en ese traslado: el costo real que la caja congeló al salir del Taller (ADR-0733) o, si no lo tiene, el costo de su sede en ese instante.';

-- ---------- 3. La caja del Taller entra a la tienda a su precio ----------
-- Reescribe la de la 3a (20261204202000): el precio de la línea va primero. Lo demás, igual.
create or replace function retail.fn_costo_cruza_al_entrar()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_traslado uuid;
  v_origen   uuid;
  v_precio   numeric;
begin
  v_traslado := (select tr.transferencia_id from retail.transferencia_recepciones tr where tr.id = new.transferencia_recepcion_id);
  v_origen := (select t.ubicacion_origen_id from retail.transferencias t where t.id = v_traslado);
  if v_origen is null
     or retail.fn_taller_de_la_sede(v_origen) is not distinct from retail.fn_taller_de_la_sede(new.ubicacion_id) then
    return null;
  end if;
  -- 3b: lo que salió del Taller con precio entra a la tienda a ese precio, como una compra: la tienda le compra al Taller. También la primera vez
  -- de una prenda sin libro: desde ahí su costo de tienda es oficial, como después de su primera compra.
  v_precio := retail.fn_precio_del_taller(v_traslado, new.variante_id);
  if v_precio is not null then
    perform retail.fn_recalcular_costo_variante(new.variante_id, new.cantidad, v_precio, 'traslado', new.id);
    return null;
  end if;
  -- Sin precio (una caja de una tienda al Taller, o algo que el Taller no cosió), como en la 3a. Sin libro, la prenda tiene UN costo, el declarado
  -- (la ficha, una fusión: ADR-0668), y vale lo mismo en el Taller y en la tienda: la caja no cambia nada. Recalcular dejaría una fila 'traslado'
  -- en el libro, y con ella el costo declarado se volvería oficial sin que nadie comprara nada: la ficha ya no dejaría corregirlo.
  if not exists (select 1 from retail.costo_historial h where h.variante_id = new.variante_id) then
    return null;
  end if;
  perform retail.fn_recalcular_costo_variante(new.variante_id, new.cantidad, retail.fn_costo_al_salir(v_traslado, new.variante_id),
                                               'traslado', new.id);
  return null;
end
$$;
comment on function retail.fn_costo_cruza_al_entrar() is
  'ADR-0734: cuando una caja de traslado entra a una sede de otro costo (Taller ↔ tienda). Si la línea salió del Taller con precio (3b), entra a ese precio, como una compra; si no, se promedia en el costo de su destino con lo que costaba en su origen al salir (3a). Entre dos tiendas no hace nada, ni sin precio con una prenda sin libro.';

-- ---------- 4. El diario: la venta interna, el día en que la tienda recibe ----------
-- Por lo RECIBIDO: lo que faltó lo asienta la merma del traslado en la sede que lo envió (`fn_perdidas_de_traslados`), a su costo.
create or replace function retail.fn_asientos_venta_interna(p_desde date, p_hasta date, p_todo boolean, p_ubics uuid[])
returns table(f date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, ot text, oid uuid, glosa text)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  lim as (select (p_desde::timestamp at time zone 'America/Lima') as ini, ((p_hasta + 1)::timestamp at time zone 'America/Lima') as fin),
  e as materialized (
    select m.id, m.ubicacion_id as tienda, t.ubicacion_origen_id as taller, (m.created_at at time zone 'America/Lima')::date as f,
           round(m.cantidad * p.precio, 2) as precio,
           -- Lo que costaba en el Taller: lo que la caja congeló al salir. La prenda de más que «salió del origen» (ADR-0404) salió después,
           -- cuando un líder la revisó, y bajó el stock del Taller a lo que costaba ENTONCES: vale eso (si el Taller cosió otra orden de la
           -- misma prenda en el medio, el costo congelado ya no es el que salió).
           round(m.cantidad * coalesce(
             (select retail.fn_costo_en_al(m.variante_id, t.ubicacion_origen_id, ms.created_at)
                from retail.traslado_sobrantes ts
                join retail.movimientos ms on ms.id = ts.movimiento_salida_id
               where ts.transferencia_id = t.id and ts.variante_id = m.variante_id and ts.movimiento_entrada_id = m.id),
             retail.fn_costo_al_salir(t.id, m.variante_id)), 2) as costo
      from retail.movimientos m
      cross join lim
      join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
      join retail.transferencias t on t.id = tr.transferencia_id
      cross join lateral (select retail.fn_precio_del_taller(t.id, m.variante_id) as precio) p
     where m.created_at >= lim.ini and m.created_at < lim.fin
       and m.tipo = 'entrada' and m.motivo = 'traslado_entrada'
       and p.precio is not null
       and retail.fn_taller_de_la_sede(t.ubicacion_origen_id) is distinct from retail.fn_taller_de_la_sede(m.ubicacion_id)
       and m.variante_id <> '22222222-2222-4222-8222-222222222222'
       and not retail.fn_movimiento_es_de_claure(m.empresa_id, m.ubicacion_id, m.created_at)
       and (p_todo or m.ubicacion_id = any (p_ubics) or t.ubicacion_origen_id = any (p_ubics))
  )
  -- En el Taller: vende a su precio y la prenda sale a su costo.
  select e.f, e.taller, ('venta_interna:' || e.id)::text, 'venta_interna'::text, '1699'::text, e.precio, 0::numeric, 'movimientos'::text, e.id,
         'Lo que la tienda le debe al Taller'::text
    from e where p_todo or e.taller = any (p_ubics)
  union all
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '7019', 0, e.precio, 'movimientos', e.id, 'El Taller la entrega a su precio'
    from e where p_todo or e.taller = any (p_ubics)
  union all
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '691', e.costo, 0, 'movimientos', e.id, 'Lo que le costó al Taller'
    from e where p_todo or e.taller = any (p_ubics)
  union all
  select e.f, e.taller, 'venta_interna:' || e.id, 'venta_interna', '201', 0, e.costo, 'movimientos', e.id, 'Sale del Taller'
    from e where p_todo or e.taller = any (p_ubics)
  union all
  -- En la tienda: la prenda entra al precio del Taller.
  select e.f, e.tienda, 'venta_interna_tienda:' || e.id, 'venta_interna', '201', e.precio, 0, 'movimientos', e.id, 'Entra a la tienda al precio del Taller'
    from e where p_todo or e.tienda = any (p_ubics)
  union all
  select e.f, e.tienda, 'venta_interna_tienda:' || e.id, 'venta_interna', '1699', 0, e.precio, 'movimientos', e.id, 'Se le debe al Taller'
    from e where p_todo or e.tienda = any (p_ubics);
$$;
comment on function retail.fn_asientos_venta_interna(date, date, boolean, uuid[]) is
  'ADR-0734 (3b): lo que el Taller le entrega a una tienda con precio, el día en que la tienda lo recibe. Taller: 1699/7019 al precio y 691/201 al costo de salida. Tienda: 201/1699 al precio. Por lo recibido; lo que faltó es merma del traslado.';

-- ---------- 5. Los reemplazos anclados ----------
-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente `p_veces` veces. Si `p_nuevo` ya está, no hace nada.
create or replace function pg_temp.reemplazar_venta_interna(p_firma text, p_viejo text, p_nuevo text, p_veces integer default 1)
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
  if v_n <> p_veces then
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaban %). Regenera el reemplazo desde su definición real.',
      p_firma, v_n, p_veces;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- 5a. El diario vivo suma la venta interna.
select pg_temp.reemplazar_venta_interna(
  'retail.fn_asientos(date,date,uuid)',
  $v$    union all select * from retail.fn_asientos_conteo_explicado(p_desde, p_hasta, v_todo, v_ubics)$v$,
  $v$    union all select * from retail.fn_asientos_conteo_explicado(p_desde, p_hasta, v_todo, v_ubics)
    -- 20261204224000 (ADR-0734, 3b): lo que el Taller le entrega a una tienda con precio: su venta interna y lo que entra a la tienda.
    union all select * from retail.fn_asientos_venta_interna(p_desde, p_hasta, v_todo, v_ubics)$v$
);

-- 5b. El estado de resultados: la columna «Venta interna» anula en CAYLA lo que el Taller le vende a las tiendas.
select pg_temp.reemplazar_venta_interna(
  'retail.fn_estado_resultados(date,date,uuid)',
  $v$      from por p
  ),
  consolidado as ($v$,
  $v$      from por p
    -- ADR-0734 (3b): «Venta interna». Lo que el Taller le vende a una tienda es venta del Taller (7019) y, cuando la tienda la vende, costo de la
    -- tienda; pero CAYLA no se vende a sí misma. Esta columna quita esa venta y el mismo monto del costo (paso 1 de la consolidación; el margen
    -- de lo que sigue sin venderse es la actividad 4), y CAYLA sigue siendo la suma de las columnas. Solo para quien ve todo, y solo si la hubo.
    union all
    select null::uuid, 'venta_interna'::text, 'Venta interna'::text, 3,
           -x.monto, -x.monto, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric,
           '[]'::jsonb, '[]'::jsonb, 0::bigint, 0::bigint, 0::bigint, null::text
      from (select coalesce(sum(ri.monto), 0) as monto from r ri where ri.cta = '7019') x
     where v_todo and x.monto <> 0
  ),
  consolidado as ($v$
);

-- 5c. El cuadre de Ventas con Finanzas: la venta interna no es una venta a un cliente.
select pg_temp.reemplazar_venta_interna(
  'retail.fn_cuadre_ventas_finanzas(date,date)',
  $v$      join retail.cuentas k on k.codigo = a.cuenta and k.seccion_resultados = 'ventas'$v$,
  $v$      join retail.cuentas k on k.codigo = a.cuenta and k.seccion_resultados = 'ventas'
       -- ADR-0734 (3b): lo que el Taller le vende a una tienda (7019) no es una venta a un cliente: no entra al cuadre con Ventas.
       and k.codigo <> '7019'$v$
);

-- 5d. El presupuesto: la columna «Venta interna» suma en la línea de Ventas de CAYLA, pero no tiene topes de gasto. Sin ubicación, igual que
-- «De la empresa», habría tomado sus topes, sus gastos y sus fijos.
select pg_temp.reemplazar_venta_interna(
  'retail.fn_presupuesto_vs_real_de(date,uuid,date,retail.fila_estado_resultados[],date,date,uuid)',
  $v$     where t.monto is not null or coalesce(gr.monto, 0) <> 0 or coalesce(fp.monto, 0) <> 0$v$,
  $v$     -- ADR-0734 (3b): la columna «Venta interna» no tiene topes de gasto (sin ubicación, tomaría los de «De la empresa»).
     where un.un <> 'venta_interna' and (t.monto is not null or coalesce(gr.monto, 0) <> 0 or coalesce(fp.monto, 0) <> 0)$v$
);

-- ---------- 6. La foto del diario se entera (ADR-0633) ----------
-- El diario lee ahora tres tablas más, y las tres cambian cifras: se vigilan como las demás (las exentas son solo las de permisos y de Dynamic).
-- Una fila de un mes pasado vence la foto desde ese mes. En el día a día no marcan nada: el precio y la línea de la caja nacen el día del envío y
-- no se cambian (`precio_taller_inmutable`, `envio_taller_inmutable`), y la prenda de más genera su asiento el día en que se resuelve. Si se
-- resuelve al mes siguiente, marca el mes en que llegó: esa foto se rehace sin cambiar. Sin esto, una foto vieja no vería una venta interna
-- corregida a mano, y `pnpm pruebas:foto-diario` falla.
create or replace trigger diario_vence after insert or delete or update on retail.precios_taller
  for each row execute function retail.fn_diario_vence();
create or replace trigger diario_vence after insert or delete or update on retail.transferencia_items_taller
  for each row execute function retail.fn_diario_vence();
create or replace trigger diario_vence after insert or delete or update on retail.traslado_sobrantes
  for each row execute function retail.fn_diario_vence();

-- ---------- 7. Los permisos ----------
-- Solo las usan funciones security definer (el disparador y el diario).
revoke all on function retail.fn_precio_del_taller(uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_costo_al_salir(uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_asientos_venta_interna(date, date, boolean, uuid[]) from public, anon, authenticated;

reset lock_timeout;
