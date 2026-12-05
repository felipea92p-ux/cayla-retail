-- ============================================================================
-- 20261205003000_falla_vuelve_al_taller.sql — CAYLA V2 (ADR-0734, parte 3c; actividad 3 de ADR-0733)
--
-- EL PROBLEMA PRIMERO.
--   Desde la 3b, cuando una tienda recibe una caja del Taller con precio, el Taller registra esa venta. Pero si una prenda de esa caja sale con
--   una falla de confección, no había cómo deshacerla: la tienda la sacaba a arreglar o la botaba, y el Taller se quedaba con el ingreso de
--   una prenda que no servía. Mandarla de vuelta en una caja común tampoco: una caja de una tienda al Taller no lleva precio, cruza al costo de
--   tienda y la venta y el costo del Taller cuentan el viaje dos veces (ADR-0734, «Lo que no hace la 3b»).
--
-- QUÉ HACE (Felipe 2026-12-04, «Devolver al Taller»: «se le resta el precio con que la entregó»).
--   1. «Devolver al Taller», en Dañadas (`devolver_danada_al_taller`): saca la prenda de la cuarentena de la tienda y la manda al Taller en una
--      caja propia, de una línea, cuya nota empieza con «Falla:». La prenda dañada queda «Devuelta al Taller», con la línea de esa caja.
--   2. Esa línea dice qué ventas del Taller deshace (`vueltas_al_taller`): las cajas con precio que esa tienda recibió de esa prenda, de la más
--      nueva a la más vieja, sin pasar nunca de las prendas que trajo cada una. Lo que está en la tienda es lo último que llegó (lo de antes se
--      vendió primero): la falla salió, casi siempre, de la caja más nueva.
--   3. Cuando el Taller la recibe, la prenda entra a lo que le costó cuando la vendió (`fn_costo_cruza_al_entrar`; si deshace cajas de costos
--      distintos, a su promedio), y el diario deshace la venta por lo recibido (`fn_asientos_venta_interna`, regla «vuelta_al_taller»):
--        · en el Taller, al revés que la 3b: 7019 contra 1699 al precio, y 201 contra 691 a lo que volvió a su existencia;
--        · en la tienda, ya no le debe esa prenda (1699 al precio), la prenda sale a lo que valía en la tienda cuando salió (201, como toda
--          salida; la vuelta lo congela en ese momento, `costo_tienda`) y la diferencia con el precio va a su costo de ventas (691).
--   4. Si la caja se anula antes de llegar, la prenda vuelve a Dañadas (`fn_falla_vuelve_a_danadas`) y lo que deshacía queda libre.
--
-- CONTRATO (Liskov)
--   PROMETE: una prenda dañada que llegó del Taller con precio vuelve al Taller en una caja que el Taller recibe como cualquier otra; al
--            recibirla, el Taller deja de tener esa venta y ese costo, por lo recibido, y nunca se deshacen más prendas de una caja de las que
--            trajo. Cada asiento cuadra en su sede y la 1699 sigue sumando cero en CAYLA.
--   ASUME:   las entradas de la 3b, su precio y su costo no cambian (ADR-0733 y la 3b); una caja no se edita, solo se recibe, se cierra o se
--            anula; cada tienda tiene su cuarentena.
--   NO HACE: no le pone Dañadas al Taller (la prenda entra a su stock, para arreglarla y volver a mandarla con un precio nuevo, o darla de baja);
--            no deshace lo que no llegó (es merma del traslado en la tienda, como en toda caja); no devuelve lo que no se vende (actividad 7) y
--            no cambia el costo de tienda de las prendas que se quedan.
--
-- ESTADOS IMPOSIBLES QUE CIERRA
--   · Deshacer más prendas de una caja del Taller de las que trajo: lo revisa `vuelta_al_taller_valida` con el candado de la variante (el de
--     `fn_recalcular_costo_variante`, ADR-0188), y la misma cuenta decide qué se muestra (`fn_vuelta_reparto`).
--   · Una prenda «Devuelta al Taller» sin su caja, o una línea con dos prendas dañadas: `prendas_danadas_taller_coherente` y un índice único.
--   · Una caja anulada con su prenda fuera de Dañadas: el disparador de la anulación la devuelve.
--   · Restar al Taller un precio distinto del que se le sumó: la venta (3b) y la vuelta leen la misma función (`fn_venta_interna_de`).
--   · Un diario del Taller que no dice lo mismo que su existencia: el asiento lee la fila del libro del Taller que escribió la entrada, no la
--     vuelve a calcular (un promedio redondeado a céntimos no siempre es la suma de sus partes).
--   · Una vuelta que no sabe a cuánto salió de la tienda, o a un valor que alguien eligió: `costo_tienda` no admite nulo y lo pone el disparador
--     con el costo de tienda del momento, bajo el candado de la variante; lo que le pasen se ignora.
--   · Cambiar o borrar lo que una vuelta deshizo: `vuelta_al_taller_inmutable`.
--   · Una foto del diario de un mes cerrado que no ve una vuelta: `diario_vence` en la tabla nueva (ADR-0633).
--
-- DECIDÍ que la prenda salga de la tienda a lo que valía en ella y la diferencia con el precio vaya a su costo de ventas. DESCARTÉ devolverla al
-- precio rehaciendo el promedio de la tienda (una compra al revés): las que quedan valdrían justo, pero sería otro escritor de `variantes.costo`
-- (el candado del PR #2098 deja cinco puertas) y un promedio con cantidad negativa, que no existe. Lo que viaja ya se valora al costo de la tienda
-- (`fn_bal_transito`), así que el balance cuadra. SE ROMPE SI la tienda compró la misma talla y color a un precio muy distinto: esa diferencia,
-- que hoy son céntimos de redondeo, saldría entera en su costo de ventas del mes de la vuelta.
-- DECIDÍ deshacer las cajas más nuevas primero, con tope por caja. DESCARTÉ el precio de la última caja sin tope (podría restar más prendas a un
-- precio de las que se entregaron a ese precio) y las cajas más viejas primero (lo que queda en la tienda es lo último que llegó). SE ROMPE SI
-- una tienda guarda en el almacén lo viejo y vende lo nuevo: la falla de una caja vieja se restaría al precio de la nueva (iguales mientras el
-- Taller no cambie el precio del modelo).
-- DECIDÍ congelar lo que valía la prenda en la tienda al salir (`vueltas_al_taller.costo_tienda`), como la caja del Taller congela su costo al
-- salir (ADR-0733): el dato se toma cuando ocurre el hecho. DESCARTÉ buscarlo después por la hora (`fn_costo_al_salir`): dos filas del libro de
-- tienda con la misma hora no dicen cuál fue la última, y el asiento de la tienda salía con el costo de otra entrada (la prueba lo encontró:
-- dentro de una transacción todas llevan la misma hora). SE ROMPE SI una vuelta se escribe en otra transacción que su salida y entre las dos
-- cambió el costo de tienda: hoy solo `devolver_danada_al_taller` las escribe, en la misma transacción que la salida.
--
-- CÓMO VERIFICAR. pnpm pruebas:falla-vuelve-al-taller (y pnpm pruebas:venta-interna-taller, pruebas:dos-costos).
-- CÓMO SE PEGA. Después de 20261204224000 (la 3b). Una sola parte, sin políticas y sin `drop trigger`: una columna, una regla y un índice nuevos en
-- `prendas_danadas` (candado corto con `lock_timeout`; si dice «lock timeout», se repite), una tabla nueva, funciones y disparadores. Se puede
-- pegar dos veces. Si alguna vez se vuelve a pegar la 3a o la 3b, después se vuelve a pegar ESTA: las dos reescriben enteras funciones que esta
-- cambia. Lo mismo con las tres que recrean la regla de estados de `prendas_danadas` (20260918070000, 20261005140000 y 20261110173000): la
-- dejan sin «devuelta_taller», y si ya hay una prenda así, se frenan. Felipe 2026-12-04: las migraciones de las actividades se pegan al final,
-- en orden.
-- ============================================================================

-- Sin `set search_path` de sesión (decisión 19 de ADR-0734): todo lleva `retail.` y la sesión de quien pega queda como estaba.
set lock_timeout = '3s';

-- ---------- 1. La venta interna de una entrada ----------
-- Si ese movimiento es lo que una tienda recibió de una caja del Taller con precio: de qué Taller vino, a qué tienda entró, cuántas prendas, y a
-- cuánto por prenda las vendió el Taller y le costaron. Si no lo es, ninguna fila. Las mismas condiciones y los mismos valores que la 3b.
create or replace function retail.fn_venta_interna_de(p_movimiento_id uuid)
returns table(taller uuid, tienda uuid, transferencia_id uuid, variante_id uuid, cantidad integer, instante timestamptz, precio numeric, costo numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  select t.ubicacion_origen_id, m.ubicacion_id, t.id, m.variante_id, m.cantidad, m.created_at, p.precio,
         -- Lo que le costó al Taller: lo que la caja congeló al salir. La prenda de más que «salió del origen» (ADR-0404) salió después, cuando un
         -- líder la revisó, y bajó el stock del Taller a lo que costaba ENTONCES: vale eso (si el Taller cosió otra orden de la misma prenda en el
         -- medio, el costo congelado ya no es el que salió).
         coalesce(
           (select retail.fn_costo_en_al(m.variante_id, t.ubicacion_origen_id, ms.created_at)
              from retail.traslado_sobrantes ts
              join retail.movimientos ms on ms.id = ts.movimiento_salida_id
             where ts.transferencia_id = t.id and ts.variante_id = m.variante_id and ts.movimiento_entrada_id = m.id),
           retail.fn_costo_al_salir(t.id, m.variante_id))
    from retail.movimientos m
    join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
    join retail.transferencias t on t.id = tr.transferencia_id
    cross join lateral (select retail.fn_precio_del_taller(t.id, m.variante_id) as precio) p
   where m.id = p_movimiento_id
     and m.tipo = 'entrada' and m.motivo = 'traslado_entrada'
     and p.precio is not null
     and retail.fn_taller_de_la_sede(t.ubicacion_origen_id) is distinct from retail.fn_taller_de_la_sede(m.ubicacion_id)
     and m.variante_id <> '22222222-2222-4222-8222-222222222222'
     and not retail.fn_movimiento_es_de_claure(m.empresa_id, m.ubicacion_id, m.created_at)
$$;
comment on function retail.fn_venta_interna_de(uuid) is
  'ADR-0734 (3c): si ese movimiento es la entrada a una tienda de una caja del Taller con precio (una venta interna, 3b): de qué Taller, a qué tienda, cuántas prendas y a cuánto por prenda las vendió el Taller y le costaron. Si no lo es, ninguna fila. Una sola definición para el asiento de la venta (3b) y su devolución (3c).';

-- ---------- 2. «Devuelta al Taller», un desenlace más de Dañadas ----------
-- Con la línea de la caja en que volvió: sin línea no hay desenlace, y una línea lleva una sola prenda dañada.
alter table retail.prendas_danadas add column if not exists vuelta_item_id uuid references retail.transferencia_items(id);
comment on column retail.prendas_danadas.vuelta_item_id is
  'ADR-0734 (3c): la línea de la caja en que esta prenda volvió al Taller por falla («Devolver al Taller»). Solo con estado devuelta_taller; si la caja se anula, vuelve a nulo y la prenda a la cuarentena.';
alter table retail.prendas_danadas drop constraint if exists prendas_danadas_estado_check;
alter table retail.prendas_danadas add constraint prendas_danadas_estado_check check (estado = any (array[
  'en_cuarentena'::text, 'liquidada'::text, 'se_boto'::text, 'donada'::text, 'devuelta_proveedor'::text, 'se_arreglo'::text,
  'no_estaba_danada'::text, 'devuelta_taller'::text]));
alter table retail.prendas_danadas drop constraint if exists prendas_danadas_taller_coherente;
alter table retail.prendas_danadas add constraint prendas_danadas_taller_coherente check ((estado = 'devuelta_taller') = (vuelta_item_id is not null));
create unique index if not exists prendas_danadas_vuelta_item_key on retail.prendas_danadas (vuelta_item_id) where vuelta_item_id is not null;

-- ---------- 3. Lo que deshace cada caja de vuelta ----------
-- Cada fila: cuántas prendas de una línea de una caja de una tienda al Taller deshacen qué venta interna (la entrada de la 3b), en el orden en que
-- se eligieron. La línea se recibe en ese orden. Solo de agregar: si fue un error, se anula la caja y la fila deja de contar.
create table if not exists retail.vueltas_al_taller (
  transferencia_item_id uuid not null references retail.transferencia_items(id),
  orden                 smallint not null check (orden > 0),
  entrada_id            uuid not null references retail.movimientos(id),
  cantidad              integer not null check (cantidad > 0),
  costo_tienda          numeric(12,2) not null check (costo_tienda >= 0),
  created_at            timestamptz not null default now(),
  primary key (transferencia_item_id, orden),
  unique (transferencia_item_id, entrada_id)
);
create index if not exists vueltas_al_taller_entrada_idx on retail.vueltas_al_taller (entrada_id);
-- Solo la leen y la escriben funciones security definer: seguridad de filas encendida y sin políticas.
alter table retail.vueltas_al_taller enable row level security;
comment on table retail.vueltas_al_taller is
  'ADR-0734 (3c): qué ventas internas del Taller (entradas con precio a una tienda, 3b) deshace cada línea de una caja que una tienda le devuelve al Taller, y cuántas prendas de cada una, en orden. Una venta nunca se deshace por más prendas de las que trajo (sin contar las cajas anuladas).';
comment on column retail.vueltas_al_taller.costo_tienda is
  'ADR-0734 (3c): lo que valía cada prenda en la tienda cuando salió (el costo de tienda de ese momento). Lo pone el disparador vuelta_al_taller_valida, nunca quien escribe la fila; el asiento de la tienda lo lee de aquí.';

-- Lo que le queda por devolver a cada venta interna de una prenda en una tienda: lo que trajo menos lo que ya volvió en cajas no anuladas.
create or replace function retail.fn_ventas_internas_por_devolver(p_tienda uuid, p_variante uuid)
returns table(entrada_id uuid, taller uuid, queda integer, instante timestamptz)
language sql
stable
set search_path = retail, public, extensions
as $$
  select m.id, v.taller,
         (v.cantidad - coalesce((select sum(a.cantidad)
                                   from retail.vueltas_al_taller a
                                   join retail.transferencia_items ti on ti.id = a.transferencia_item_id
                                   join retail.transferencias t on t.id = ti.transferencia_id
                                  where a.entrada_id = m.id and t.estado <> 'anulada'), 0))::integer,
         v.instante
    from retail.movimientos m
    cross join lateral retail.fn_venta_interna_de(m.id) v
   where m.ubicacion_id = p_tienda and m.variante_id = p_variante
     and m.tipo = 'entrada' and m.motivo = 'traslado_entrada' and m.transferencia_recepcion_id is not null
$$;
comment on function retail.fn_ventas_internas_por_devolver(uuid, uuid) is
  'ADR-0734 (3c): cada venta interna de esa prenda a esa tienda (3b), con su Taller y cuántas prendas le quedan por devolver: lo que trajo menos lo que ya volvió en cajas no anuladas.';

-- Qué ventas deshace una vuelta de N prendas: las del Taller de la venta más nueva, de la más nueva a la más vieja, cada una hasta lo que le
-- queda. Sin filas si no alcanza. La usan el botón (si se muestra) y la vuelta (qué guarda): una sola regla.
create or replace function retail.fn_vuelta_reparto(p_tienda uuid, p_variante uuid, p_cantidad integer)
returns table(orden integer, entrada_id uuid, taller uuid, cantidad integer)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  -- La más nueva es la que llegó después; si dos llegaron en el mismo instante, la que el libro de costos de la tienda anotó después (toda venta
  -- interna deja su fila ahí al entrar: `fn_costo_cruza_al_entrar`). Nunca al azar.
  v as (select x.entrada_id, x.taller, x.queda, x.instante,
               (select h.orden from retail.costo_historial h where h.movimiento_id = x.entrada_id) as libro
          from retail.fn_ventas_internas_por_devolver(p_tienda, p_variante) x
         where x.queda > 0),
  -- Una caja va a un solo Taller: el de la venta más nueva.
  t as (select v.taller from v order by v.instante desc, v.libro desc nulls last, v.entrada_id desc limit 1),
  o as (select v.entrada_id, v.taller, v.queda,
               coalesce(sum(v.queda) over (w rows between unbounded preceding and 1 preceding), 0) as antes,
               row_number() over w as n
          from v join t on t.taller = v.taller
        window w as (order by v.instante desc, v.libro desc nulls last, v.entrada_id desc))
  select o.n::integer, o.entrada_id, o.taller, least(o.queda, p_cantidad - o.antes)::integer
    from o
   where o.antes < p_cantidad
     and p_cantidad > 0
     and (select coalesce(sum(o2.queda), 0) from o o2) >= p_cantidad
   order by o.n
$$;
comment on function retail.fn_vuelta_reparto(uuid, uuid, integer) is
  'ADR-0734 (3c): qué ventas internas deshace la vuelta al Taller de N prendas de esa prenda en esa tienda: las del Taller de la venta más nueva, de la más nueva a la más vieja, cada una hasta lo que le queda. Sin filas si no alcanza.';

-- La última red: lo que se guarda calza con su caja y no pasa de lo que trajo la venta. Con el candado de la variante, dos vueltas de la misma
-- prenda se esperan y la segunda ve lo que guardó la primera.
create or replace function retail.fn_vuelta_al_taller_valida()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  v_linea record;
  v_queda integer;
  v_costo numeric;
begin
  select ti.variante_id, ti.cantidad, t.ubicacion_origen_id as tienda, t.ubicacion_destino_id as taller, t.estado
    into v_linea
    from retail.transferencia_items ti join retail.transferencias t on t.id = ti.transferencia_id
   where ti.id = new.transferencia_item_id;
  if not found or v_linea.estado = 'anulada' then
    raise exception 'Esa línea no es de una caja que siga en pie.' using hint = 'vuelta_sin_caja';
  end if;
  -- El candado de la variante (el de fn_recalcular_costo_variante) y, bajo él, el costo de tienda de este momento: lo que valía al salir.
  select v.costo into v_costo from retail.variantes v where v.id = v_linea.variante_id for no key update;
  v_queda := (select x.queda from retail.fn_ventas_internas_por_devolver(v_linea.tienda, v_linea.variante_id) x
               where x.entrada_id = new.entrada_id and x.taller = v_linea.taller);
  if v_queda is null then
    raise exception 'La caja no le devuelve esa venta al Taller: es otra prenda, otra tienda u otro Taller, o esa entrada no fue una venta del Taller.'
      using hint = 'vuelta_no_corresponde';
  end if;
  if new.cantidad > v_queda then
    raise exception 'De esa caja del Taller quedan % por devolver: no pueden volver %.', v_queda, new.cantidad using hint = 'vuelta_de_mas';
  end if;
  if (select coalesce(sum(a.cantidad), 0) from retail.vueltas_al_taller a where a.transferencia_item_id = new.transferencia_item_id)
     + new.cantidad > v_linea.cantidad then
    raise exception 'Esa línea de la caja lleva % en total: no deshace más.', v_linea.cantidad using hint = 'vuelta_mas_que_la_linea';
  end if;
  new.costo_tienda := v_costo;
  return new;
end
$$;
create or replace trigger vuelta_al_taller_valida before insert on retail.vueltas_al_taller
  for each row execute function retail.fn_vuelta_al_taller_valida();

create or replace function retail.fn_vuelta_al_taller_inmutable()
returns trigger
language plpgsql
set search_path = retail, public, extensions
as $$
begin
  raise exception 'Lo que deshace una caja de vuelta al Taller no se cambia ni se borra: si fue un error, se anula la caja.'
    using hint = 'vuelta_inmutable';
end
$$;
create or replace trigger vuelta_al_taller_inmutable before update or delete on retail.vueltas_al_taller
  for each row execute function retail.fn_vuelta_al_taller_inmutable();
-- El diario la lee: una fila de un mes pasado vence su foto (ADR-0633). En el día a día no marca nada (nace hoy y no se cambia).
create or replace trigger diario_vence after insert or delete or update on retail.vueltas_al_taller
  for each row execute function retail.fn_diario_vence();

-- ---------- 4. Lo que el Taller recibe de una vuelta ----------
-- Para una entrada de traslado al Taller: cuántas prendas de cada venta deshace, y a qué precio y costo. Solo deshace la entrada de la línea:
-- una línea entra al stock una sola vez (D-129), hasta lo enviado (ADR-0404), y la recepción anota esa entrada apenas la crea (mientras entra,
-- todavía no la anotó). Cada venta ocupa su tramo en el orden de la vuelta y la entrada cubre las primeras: lo que no llegó no deshace nada (es
-- merma del traslado en la tienda). Lo contado de más entra después, si un líder decide que salió de la tienda (ADR-0404), con la misma
-- recepción ya anotada con otra entrada: tampoco deshace nada. Se pregunta a la recepción y no a la hora: dos entradas de una misma
-- transacción llevan la misma hora.
create or replace function retail.fn_vuelta_recibida(p_movimiento_id uuid)
returns table(entrada_id uuid, cantidad integer, precio numeric, costo numeric, costo_tienda numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  m as (
    select m.id, m.variante_id, m.cantidad, tr.transferencia_id
      from retail.movimientos m
      join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
     where m.id = p_movimiento_id and m.tipo = 'entrada' and m.motivo = 'traslado_entrada'
       and (tr.movimiento_id is null or tr.movimiento_id = m.id)
  ),
  a as (
    select v.entrada_id, v.cantidad, v.costo_tienda, sum(v.cantidad) over (order by v.orden) - v.cantidad as desde
      from m
      join retail.transferencia_items ti on ti.transferencia_id = m.transferencia_id and ti.variante_id = m.variante_id
      join retail.vueltas_al_taller v on v.transferencia_item_id = ti.id
  )
  select a.entrada_id, (least(a.desde + a.cantidad, m.cantidad) - a.desde)::integer, vi.precio, vi.costo, a.costo_tienda
    from a
    cross join m
    cross join lateral retail.fn_venta_interna_de(a.entrada_id) vi
   where a.desde < m.cantidad
$$;
comment on function retail.fn_vuelta_recibida(uuid) is
  'ADR-0734 (3c): para la entrada de una línea de traslado al Taller (la que su recepción anota, D-129), cuántas prendas de cada venta interna deshace, en el orden de vueltas_al_taller, con su precio y su costo por prenda (fn_venta_interna_de) y lo que valían en la tienda al salir (vueltas_al_taller.costo_tienda). Ninguna fila si la línea no es una vuelta o si es la entrada de una prenda de más (ADR-0404).';

-- ---------- 5. La prenda vuelve al costo del Taller con que salió ----------
-- Reescribe la de la 3b (20261204224000): agrega la vuelta. Lo demás, igual.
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
  v_vuelta   integer;
  v_valor    numeric;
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
  -- 3c: lo que una tienda le devuelve al Taller de lo que le compró (una falla) vuelve a lo que le costó al Taller cuando la vendió: su costo queda
  -- como si no hubiera salido. Lo que llegue de más en esa línea cruza como siempre, a lo que valía en la tienda.
  v_vuelta := (select coalesce(sum(r.cantidad), 0) from retail.fn_vuelta_recibida(new.id) r);
  if v_vuelta > 0 then
    v_valor := (select sum(r.cantidad * r.costo) from retail.fn_vuelta_recibida(new.id) r);
    if new.cantidad > v_vuelta then
      v_valor := v_valor + (new.cantidad - v_vuelta) * retail.fn_costo_al_salir(v_traslado, new.variante_id);
    end if;
    perform retail.fn_recalcular_costo_variante(new.variante_id, new.cantidad, round(v_valor / new.cantidad, 2), 'traslado', new.id);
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
  'ADR-0734: cuando una caja de traslado entra a una sede de otro costo (Taller ↔ tienda). Si la línea salió del Taller con precio (3b), entra a ese precio, como una compra; si es una falla que vuelve al Taller (3c), a lo que le costó cuando la vendió; si no, se promedia en el costo de su destino con lo que costaba en su origen al salir (3a). Entre dos tiendas no hace nada, ni sin precio con una prenda sin libro.';

-- ---------- 6. El diario: la venta interna y su vuelta ----------
-- La venta (3b), el día en que la tienda recibe; la vuelta (3c), el día en que el Taller recibe. Las dos por lo recibido: lo que faltó es merma del
-- traslado en la sede que lo envió (`fn_perdidas_de_traslados`), a su costo.
create or replace function retail.fn_asientos_venta_interna(p_desde date, p_hasta date, p_todo boolean, p_ubics uuid[])
returns table(f date, ubicacion_id uuid, asiento text, regla text, cuenta text, debe numeric, haber numeric, ot text, oid uuid, glosa text)
language sql
stable
set search_path = retail, public, extensions
as $$
  with
  lim as (select (p_desde::timestamp at time zone 'America/Lima') as ini, ((p_hasta + 1)::timestamp at time zone 'America/Lima') as fin),
  e as materialized (
    select m.id, v.tienda, v.taller, (m.created_at at time zone 'America/Lima')::date as f,
           round(v.cantidad * v.precio, 2) as precio, round(v.cantidad * v.costo, 2) as costo
      from retail.movimientos m
      cross join lim
      cross join lateral retail.fn_venta_interna_de(m.id) v
     where m.created_at >= lim.ini and m.created_at < lim.fin
       and m.tipo = 'entrada' and m.motivo = 'traslado_entrada' and m.transferencia_recepcion_id is not null
       and (p_todo or v.tienda = any (p_ubics) or v.taller = any (p_ubics))
  ),
  -- La vuelta: lo que el Taller recibió de una falla. `costo`: a cuánto volvió a la existencia del Taller (su fila del libro del Taller: lo que
  -- le costó, promediado entre las cajas que deshace y redondeado como todo costo; así el diario y la existencia dicen lo mismo). `en_tienda`: lo
  -- que valían esas prendas en la tienda cuando salieron, congelado en la vuelta (lo mismo que valía lo que viajaba, `fn_bal_transito`).
  d as materialized (
    select m.id, t.ubicacion_destino_id as taller, t.ubicacion_origen_id as tienda, (m.created_at at time zone 'America/Lima')::date as f,
           round(sum(r.cantidad * r.precio), 2) as precio,
           sum(r.cantidad) * h.costo_unitario_nuevo as costo,
           round(sum(r.cantidad * r.costo_tienda), 2) as en_tienda
      from retail.movimientos m
      cross join lim
      join retail.transferencia_recepciones tr on tr.id = m.transferencia_recepcion_id
      join retail.transferencias t on t.id = tr.transferencia_id
      join retail.costo_taller_historial h on h.movimiento_id = m.id
      cross join lateral retail.fn_vuelta_recibida(m.id) r
     where m.created_at >= lim.ini and m.created_at < lim.fin
       and m.tipo = 'entrada' and m.motivo = 'traslado_entrada'
       and (p_todo or t.ubicacion_destino_id = any (p_ubics) or t.ubicacion_origen_id = any (p_ubics))
     group by m.id, t.ubicacion_destino_id, t.ubicacion_origen_id, m.created_at, h.costo_unitario_nuevo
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
    from e where p_todo or e.tienda = any (p_ubics)
  -- La vuelta (3c). En el Taller, al revés que la venta: se le resta lo que cobró y la prenda vuelve a lo que le costó.
  union all
  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '7019', d.precio, 0, 'movimientos', d.id, 'La falla vuelve: se resta lo que cobró'
    from d where p_todo or d.taller = any (p_ubics)
  union all
  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '1699', 0, d.precio, 'movimientos', d.id, 'La tienda ya no le debe esa prenda'
    from d where p_todo or d.taller = any (p_ubics)
  union all
  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '201', d.costo, 0, 'movimientos', d.id, 'Vuelve al Taller a lo que le costó'
    from d where p_todo or d.taller = any (p_ubics)
  union all
  select d.f, d.taller, 'vuelta_al_taller:' || d.id, 'vuelta_al_taller', '691', 0, d.costo, 'movimientos', d.id, 'Se le quita lo que le costó'
    from d where p_todo or d.taller = any (p_ubics)
  union all
  -- En la tienda: ya no le debe esa prenda al Taller; sale a lo que valía en la tienda y la diferencia con el precio va a su costo de ventas.
  select d.f, d.tienda, 'vuelta_al_taller_tienda:' || d.id, 'vuelta_al_taller', '1699', d.precio, 0, 'movimientos', d.id, 'Ya no le debe esa prenda al Taller'
    from d where p_todo or d.tienda = any (p_ubics)
  union all
  select d.f, d.tienda, 'vuelta_al_taller_tienda:' || d.id, 'vuelta_al_taller', '201', 0, d.en_tienda, 'movimientos', d.id, 'Sale de la tienda a lo que valía en ella'
    from d where p_todo or d.tienda = any (p_ubics)
  union all
  select d.f, d.tienda, 'vuelta_al_taller_tienda:' || d.id, 'vuelta_al_taller', '691', greatest(d.en_tienda - d.precio, 0),
         greatest(d.precio - d.en_tienda, 0), 'movimientos', d.id, 'Diferencia entre lo que valía en la tienda y el precio del Taller'
    from d where (p_todo or d.tienda = any (p_ubics)) and d.en_tienda <> d.precio;
$$;
comment on function retail.fn_asientos_venta_interna(date, date, boolean, uuid[]) is
  'ADR-0734: la venta interna del Taller (3b), el día en que la tienda recibe: Taller 1699/7019 al precio y 691/201 al costo de salida; tienda 201/1699 al precio. Y su vuelta por falla (3c), el día en que el Taller recibe: Taller 7019/1699 al precio y 201/691 al costo; tienda 1699 al precio, 201 a lo que valía en ella y la diferencia en 691. Por lo recibido. Qué es una venta interna y cuánto vale: fn_venta_interna_de.';

-- ---------- 7. «Devolver al Taller» ----------
create or replace function retail.devolver_danada_al_taller(p_id uuid, p_nota text, p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
declare
  pd retail.prendas_danadas%rowtype;
  v_nota text := nullif(btrim(coalesce(p_nota, '')), '');
  v_repetido boolean;
  v_actor uuid;
  v_taller uuid;
  v_hay integer;
  v_cuarentena uuid;
  v_traslado uuid;
  v_numero integer;
  v_item uuid;
  v_mov uuid;
  v_desc text;
begin
  if p_token is null then
    raise exception 'Falta la marca de este intento. Cierra la ventana y vuelve a abrirla.' using hint = 'danada_al_taller_sin_token';
  end if;
  -- Lo hace quien ve Existencias, como «Devolver al proveedor» (decisión 60, Felipe 2026-10-15): un desenlace de Dañadas que no es una pérdida.
  if retail.fn_ve_modulo('existencias') is not true then
    raise exception 'Devolver al Taller una prenda dañada necesita el módulo Existencias en tu rol'
      using errcode = '42501', hint = 'danada_al_taller_sin_modulo';
  end if;
  if char_length(v_nota) > 200 then
    raise exception 'La nota va hasta 200 letras' using hint = 'danada_al_taller_nota_larga';
  end if;

  -- La prenda, con candado: dos personas que la deciden a la vez se esperan, y la segunda ve lo que hizo la primera.
  select * into pd from retail.prendas_danadas where id = p_id for update;
  if not found then
    raise exception 'Esa prenda dañada ya no está en la lista. Recarga la pantalla.' using hint = 'danada_al_taller_no_existe';
  end if;

  -- El token sigue al contenido: el mismo token con otra prenda u otra nota se rechaza; el mismo pedido repetido (se perdió la respuesta)
  -- devuelve lo hecho, sin error.
  v_repetido := exists (select 1 from retail.intentos_con_token i where i.operacion = 'devolver_danada_al_taller' and i.token = p_token);
  perform retail.fn_intento_con_huella('devolver_danada_al_taller', p_token, md5(jsonb_build_array(p_id, v_nota)::text));
  if pd.estado <> 'en_cuarentena' then
    if v_repetido and pd.estado = 'devuelta_taller' then
      return (select jsonb_build_object('ya_registrada', true, 'id', pd.id, 'unidades', pd.cantidad, 'traslado_id', t.id, 'numero', t.numero,
                                        'taller', u.nombre)
                from retail.transferencia_items ti
                join retail.transferencias t on t.id = ti.transferencia_id
                join retail.ubicaciones u on u.id = t.ubicacion_destino_id
               where ti.id = pd.vuelta_item_id);
    end if;
    raise exception 'Esta prenda ya se resolvió como «%». Recarga la pantalla.',
      case pd.estado when 'se_arreglo' then 'Se arregló' when 'liquidada' then 'Liquidada' when 'se_boto' then 'Se botó'
                     when 'donada' then 'Donada' when 'devuelta_proveedor' then 'Devuelta al proveedor'
                     when 'devuelta_taller' then 'Devuelta al Taller' when 'no_estaba_danada' then 'No estaba dañada' else pd.estado end
      using hint = 'danada_al_taller_ya_resuelta';
  end if;
  if not retail.fn_puede_operar_ubicacion(pd.ubicacion_id) then
    raise exception 'No puedes devolver al Taller una prenda de esa tienda: no es tu sede.' using errcode = '42501', hint = 'danada_al_taller_sin_tienda';
  end if;
  if pd.en_arreglo_desde is not null and pd.arreglo_volvio_en is null then
    raise exception 'Esta prenda salió a arreglar. Cuando vuelva, la devuelves al Taller desde aquí.' using hint = 'danada_al_taller_en_arreglo';
  end if;
  v_actor := retail.fn_actor_persona_id(true);
  if v_actor is null then
    raise exception 'Elige quién hace esta operación' using errcode = '42501', hint = 'responsable_requerido';
  end if;

  -- Candados en orden (ADR-0190): la variante (el de `fn_recalcular_costo_variante`, ADR-0188: dos vueltas de la misma prenda se esperan) y su
  -- stock en la tienda. Recién después se mira cuánto queda por devolver.
  perform retail.fn_bloquear_en_orden(pd.ubicacion_id, array[pd.variante_id], true);

  v_taller := (select r.taller from retail.fn_vuelta_reparto(pd.ubicacion_id, pd.variante_id, pd.cantidad) r limit 1);
  if v_taller is null then
    v_hay := (select coalesce(sum(x.queda), 0) from retail.fn_ventas_internas_por_devolver(pd.ubicacion_id, pd.variante_id) x where x.queda > 0);
    if v_hay = 0 then
      raise exception 'Esta prenda no le llegó del Taller con precio a esta tienda, o ya volvieron todas: no hay una venta del Taller que deshacer. Elige otro destino.'
        using hint = 'danada_al_taller_sin_venta';
    end if;
    raise exception 'Del Taller le quedan a esta tienda % de esta prenda por devolver, y aquí hay %. Elige otro destino.', v_hay, pd.cantidad
      using hint = 'danada_al_taller_no_alcanza';
  end if;

  -- La caja: de la cuarentena de la tienda al Taller, con una línea. La nota lo dice, para quien la recibe.
  v_cuarentena := (select s.id from retail.sububicaciones s where s.ubicacion_id = pd.ubicacion_id and s.tipo = 'cuarentena');
  insert into retail.transferencias (ubicacion_origen_id, ubicacion_destino_id, estado, creado_por, nota)
  values (pd.ubicacion_id, v_taller, 'en_transito', v_actor, left('Falla: ' || coalesce(v_nota, pd.motivo_reporte, 'vuelve al Taller'), 200))
  returning id, numero into v_traslado, v_numero;
  insert into retail.transferencia_items (transferencia_id, variante_id, cantidad)
  values (v_traslado, pd.variante_id, pd.cantidad)
  returning id into v_item;
  insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, transferencia_item_id, usuario_id, nota)
  values (pd.variante_id, pd.ubicacion_id, v_cuarentena, 'salida', pd.cantidad, 'traslado_salida', v_item, v_actor, 'Vuelve al Taller por falla')
  returning id into v_mov;
  perform retail.fn_aplicar_movimiento(v_mov);
  update retail.transferencia_items set movimiento_id = v_mov where id = v_item;

  -- Qué ventas deshace: la misma regla que decidió mostrar el botón.
  insert into retail.vueltas_al_taller (transferencia_item_id, orden, entrada_id, cantidad)
  select v_item, r.orden, r.entrada_id, r.cantidad from retail.fn_vuelta_reparto(pd.ubicacion_id, pd.variante_id, pd.cantidad) r;

  update retail.prendas_danadas
     set estado = 'devuelta_taller', vuelta_item_id = v_item, movimiento_salida_id = v_mov, resuelto_por = v_actor, resuelto_en = now(),
         nota = coalesce(v_nota, pd.nota)
   where id = p_id;

  -- Actividad (ADR-0207), sin montos. Si falla, igual queda.
  v_desc := left('devolvió al Taller por falla ' || pd.cantidad || ' de '
                 || coalesce((select p.referencia from retail.variantes v join retail.productos p on p.id = v.producto_id where v.id = pd.variante_id),
                             'una prenda')
                 || ' (traslado ' || v_numero || ')', 300);
  begin
    perform retail.fn_actividad_anotar('existencias', 'danada_devuelta_taller', v_desc, v_actor, retail.fn_actividad_terminal_ahora(),
                                       pd.ubicacion_id, v_taller, 'prendas_danadas', pd.id::text, now(),
                                       jsonb_build_object('prenda_danada_id', pd.id, 'traslado_id', v_traslado, 'cantidad', pd.cantidad),
                                       'vivo');
  exception when others then
    raise warning 'actividad: no se anotó la vuelta al Taller de la prenda dañada % (%)', pd.id, sqlerrm;
  end;

  return jsonb_build_object('ya_registrada', false, 'id', pd.id, 'unidades', pd.cantidad, 'traslado_id', v_traslado, 'numero', v_numero,
                            'taller', (select u.nombre from retail.ubicaciones u where u.id = v_taller));
end
$$;
comment on function retail.devolver_danada_al_taller(uuid, text, uuid) is
  'ADR-0734 (3c), «Devolver al Taller»: saca de la cuarentena de la tienda una prenda dañada que llegó del Taller con precio y la manda al Taller en una caja propia («Falla: …»), que deshace sus ventas más nuevas (vueltas_al_taller). La venta se deshace cuando el Taller la recibe. Necesita Existencias y quién lo hace.';

-- Qué prendas de la cuarentena de una sede pueden volver al Taller ahora (el botón): las que llegaron del Taller con precio, si alcanza, y que no
-- están afuera arreglándose.
create or replace function retail.fn_danadas_al_taller(p_ubicacion_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = retail, public, extensions
as $$
begin
  if retail.fn_ve_modulo('existencias') is not true then
    raise exception 'Ver qué prendas dañadas pueden volver al Taller necesita el módulo Existencias en tu rol'
      using errcode = '42501', hint = 'danada_al_taller_sin_modulo';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', pd.id, 'taller_id', r.taller, 'taller', u.nombre) order by pd.created_at, pd.id)
      from retail.prendas_danadas pd
      cross join lateral (select x.taller from retail.fn_vuelta_reparto(pd.ubicacion_id, pd.variante_id, pd.cantidad) x limit 1) r
      join retail.ubicaciones u on u.id = r.taller
     where pd.ubicacion_id = p_ubicacion_id
       and pd.estado = 'en_cuarentena'
       and (pd.en_arreglo_desde is null or pd.arreglo_volvio_en is not null)
  ), '[]'::jsonb);
end
$$;
comment on function retail.fn_danadas_al_taller(uuid) is
  'ADR-0734 (3c): las prendas de la cuarentena de esa sede que pueden volver al Taller por falla ahora (llegaron del Taller con precio, alcanza lo que queda por devolver y no están afuera arreglándose), con el Taller al que van.';

-- ---------- 8. Si la caja se anula, la prenda vuelve a Dañadas ----------
-- `anular_traslado` devuelve el stock al lugar de donde salió (la cuarentena); esto devuelve la prenda dañada a la lista. Lo que deshacía la caja
-- deja de contar solo: las cajas anuladas no restan de lo que queda por devolver.
create or replace function retail.fn_falla_vuelve_a_danadas()
returns trigger
language plpgsql
security definer
set search_path = retail, public, extensions
as $$
begin
  update retail.prendas_danadas pd
     set estado = 'en_cuarentena', vuelta_item_id = null, movimiento_salida_id = null, resuelto_por = null, resuelto_en = null
    from retail.transferencia_items ti
   where ti.transferencia_id = new.id and pd.vuelta_item_id = ti.id and pd.estado = 'devuelta_taller';
  return null;
end
$$;
create or replace trigger falla_vuelve_a_danadas_si_se_anula after update of estado on retail.transferencias
  for each row when (new.estado = 'anulada' and old.estado is distinct from 'anulada')
  execute function retail.fn_falla_vuelve_a_danadas();

-- ---------- 9. Los permisos ----------
-- Las funciones de adentro solo las usan las security definer (el disparador, el diario, la vuelta); las de disparador no se llaman sueltas.
revoke all on function retail.fn_venta_interna_de(uuid) from public, anon, authenticated;
revoke all on function retail.fn_asientos_venta_interna(date, date, boolean, uuid[]) from public, anon, authenticated;
revoke all on function retail.fn_ventas_internas_por_devolver(uuid, uuid) from public, anon, authenticated;
revoke all on function retail.fn_vuelta_reparto(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function retail.fn_vuelta_recibida(uuid) from public, anon, authenticated;
revoke all on function retail.fn_costo_cruza_al_entrar() from public, anon, authenticated;
revoke all on function retail.fn_vuelta_al_taller_valida() from public, anon, authenticated;
revoke all on function retail.fn_vuelta_al_taller_inmutable() from public, anon, authenticated;
revoke all on function retail.fn_falla_vuelve_a_danadas() from public, anon, authenticated;
-- Las dos de la pantalla: con sesión.
revoke all on function retail.devolver_danada_al_taller(uuid, text, uuid) from public, anon;
grant execute on function retail.devolver_danada_al_taller(uuid, text, uuid) to authenticated;
revoke all on function retail.fn_danadas_al_taller(uuid) from public, anon;
grant execute on function retail.fn_danadas_al_taller(uuid) to authenticated;

reset lock_timeout;
