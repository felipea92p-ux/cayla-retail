-- ============================================================================================================
-- 20261215212000 — Cambiar varias prendas en una tanda con una sola cuenta · PARTE 2 de 3: las funciones (ADR-0747)
--
-- EL PROBLEMA PRIMERO (Felipe, 2026-12-15): un cliente trae VARIAS prendas de una misma boleta y se lleva otras. Hasta hoy cada prenda era un
-- cambio aparte: su diferencia, su nota de crédito, su comprobante nuevo. Felipe pidió UNA sola cuenta: la diferencia de toda la tanda se
-- cobra o se devuelve una vez, y sale un comprobante nuevo y una nota de crédito. Y decidió (con la misma voz) dos límites: cada prenda que
-- trae necesita una que se lleva, y todas son de la misma boleta. (Felipe amplió lo primero ese mismo día, ver ADR-0747: una prenda puede volver
-- SIN reemplazo propio si otra de la tanda se lleva algo; su valor se resta de la cuenta del conjunto. Parte 4.)
--
-- QUÉ HACE (parte 2). Cuatro cosas, de abajo hacia arriba en este archivo:
--   1. `fn_documentos_del_cambio` gana UNA guardia: dentro de una tanda no emite; anota lo suyo (cambio, líneas nuevas, total nuevo) para que
--      la tanda emita UNA vez al final. Fuera de una tanda no cambia nada (la marca es `retail.en_tanda`, de la transacción).
--   2. `fn_documentos_de_la_tanda`: la regla de `fn_documentos_del_cambio` pero sobre el conjunto. La suma de lo pagado por todas las prendas
--      que trae, la suma de lo que se lleva, UN comprobante nuevo (todas las líneas) y UNA nota de crédito (una línea por prenda que trae),
--      colgados del primer cambio. Motivo 06 si la tanda cubre toda la boleta; si no, 07.
--   3. `registrar_cambio_tanda(sede, prendas que trae, medio, token, motivo, cliente)`: llama a `registrar_cambio_varias` UNA VEZ POR CADA
--      PRENDA QUE TRAE, todas en la misma transacción (todo o nada), y al final emite los documentos de la tanda. Cada prenda que trae queda
--      como un cambio de los de siempre: su entrada (al piso o a cuarentena), sus salidas, su diferencia, todos sus candados, sus disparadores.
--      El token de la tanda es el del primer cambio; los demás llevan uno derivado (md5 del token y su posición).
--   4. `previsualizar_documentos_tanda`: lo mismo que `previsualizar_documentos_cambio`, sobre el conjunto, para decirlo antes de confirmar.
--   Y `fn_resolver_intento` aprende `registrar_cambio_tanda` («revisar si se guardó»): el token de la tanda es el del primer cambio.
--
-- DECIDÍ: componer, no copiar. Todas las reglas de una prenda (permiso de sede, plazo, línea bloqueada, candados en orden, caja, precio del
--   mismo modelo ADR-0655, prenda sin precio ADR-0385…) viven en `registrar_cambio_varias`, tal como está HOY en producción. La tanda no las
--   repite: las llama. Una regla que se agregue allá llega aquí sola. Por eso la tanda no toca el dinero ni el stock: lo hace cada cambio.
--   Lo único que la tanda hace por su cuenta son los CANDADOS: los toma todos juntos y en orden antes de la primera fila, porque el orden de
--   cada llamada solo vale para sus prendas (ADR-0194; lo encontró /chaos el 2026-12-16 y lo cuidan los casos 23 y 24 de su prueba).
-- DECIDÍ: la diferencia de cada cambio es la de SU prenda (lo que se lleva por ella menos lo que pagó); la del conjunto es la suma. El medio
--   de pago es uno solo para todos: lo que se cobra o se devuelve en total. El cajón se revisa al final de la transacción
--   (`cambios_efectivo_no_negativo` es diferida), así que el orden de las prendas no importa: cuenta el neto.
-- DECIDÍ: los documentos cuelgan del PRIMER cambio (comprobantes.cambio_id, cambio_notas.cambio_id), como los de un cambio de una prenda. Los
--   demás cambios de la tanda no tienen documentos propios: la tanda es el grupo `coalesce(tanda_id, id)` (INV-30, parte 3).
-- DECIDÍ: sin diferencia neta (la suma da cero) no sale ningún documento, igual que un cambio de una prenda sin diferencia.
-- DESCARTÉ: escribir `registrar_cambio_tanda` como una copia de `registrar_cambio_varias`: ~200 líneas duplicadas que se separarían de la
--   original en cuanto alguien la parche (le pasó a ADR-0655 y ADR-0671 en menos de un mes). Y descartado también un solo cambio con la
--   cantidad y la línea de varias prendas: cada lector de `cambios.venta_item_id` (disponible, devoluciones, caja, Claure, metas) tendría que
--   aprender que un cambio devuelve varias líneas.
-- DECIDÍ (Felipe, 2026-12-15, la misma tarde): una prenda de la tanda puede volver SIN llevarse otra por ella («traer dos y llevarse una más
--   cara»), siempre que OTRA fila de la tanda sí se lleve algo. La fila queda como un cambio de los de siempre con `salidas = []`: su entrada,
--   su diferencia (menos lo que pagó por ella) y `variante_nueva_id` nulo. Solo la tanda lo permite (`retail.tanda_fila_sin_prenda`, una marca
--   de la transacción que pone esta función justo antes de esa fila) y la parte 4 lo vuelve imposible fuera de una tanda con prenda nueva
--   (un disparador diferido). Un cambio sin ninguna salida en toda la tanda es una devolución y se rechaza (`tanda_sin_prenda_nueva`).
--
-- SE ROMPE SI: se agrega otra salida de `registrar_cambio_varias` (otro `return`) que se salte `fn_documentos_del_cambio`: la tanda no
--   encontraría lo anotado de ese cambio y se rechaza entera («La tanda no reunió…»), sin dejar nada. Y si alguien llama a `registrar_cambio`
--   (la de una sola prenda, no la de varias) desde otra función con `retail.en_tanda` puesta: no emitiría ni anotaría nada; hoy solo la
--   pone esta función y la quita antes de volver.
--
-- PRODUCCIÓN. Una parte, idempotente (`create or replace` + dos reemplazos anclados que se reconocen puestos): no toma tablas en exclusiva
-- ni toca políticas. Requiere la parte 1. Sin `select … into` dentro de un texto entre comillas (los anclados no lo llevan; los cuerpos van
-- entre $f$ … $f$). Después se pega la parte 3 (el vigía).
-- ============================================================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'retail' and table_name = 'cambios' and column_name = 'tanda_id') then
    raise exception 'Falta retail.cambios.tanda_id: pega antes 20261215211000_cambio_tanda_parte1_columna.sql.';
  end if;
  if to_regprocedure('retail.fn_documentos_del_cambio(uuid, jsonb, numeric, jsonb)') is null then
    raise exception 'Falta retail.fn_documentos_del_cambio: pega antes las migraciones de ADR-0671 (20261116212000 y 20261116213000).';
  end if;
end $$;

-- El mismo ayudante de `20261021192000_cambio_varias_prendas_parte4_revisar_envio.sql` (mismo nombre, mismos parámetros): reemplaza un texto
-- de una función viva, solo si aparece las veces esperadas, y no hace nada si el texto nuevo ya está.
create or replace function pg_temp.reemplazar(p_firma text, p_viejo text, p_nuevo text, p_veces integer)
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
    raise exception '% cambió desde que se escribió esta migración: se esperaban % apariciones de «%» y hay %. Regenera el reemplazo desde su definición real.',
      p_firma, p_veces, p_viejo, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- ------------------------------------------------------------------------------------------------------------
-- 1 · La guardia de `fn_documentos_del_cambio`: dentro de una tanda, anota y vuelve.
-- ------------------------------------------------------------------------------------------------------------
select pg_temp.reemplazar('retail.fn_documentos_del_cambio(uuid, jsonb, numeric, jsonb)',
$v$  -- Mismo precio, o el mismo modelo en otra talla o color sin diferencia: no se emite nada (decisión de Felipe).$v$,
$n$  -- ADR-0747: dentro de una tanda cada cambio llega aquí con lo suyo y no emite nada: anota (cambio, líneas nuevas, total nuevo) y vuelve. La
  -- tanda emite UNA vez, con todo junto, al terminar (`registrar_cambio_tanda` → `fn_documentos_de_la_tanda`).
  if coalesce(current_setting('retail.en_tanda', true), '') = 'si' then
    perform set_config('retail.tanda_pendientes',
      (coalesce(nullif(current_setting('retail.tanda_pendientes', true), ''), '[]')::jsonb
        || jsonb_build_object('cambio_id', p_cambio_id, 'items', p_items_nuevo, 'total', p_total_nuevo))::text, true);
    return;
  end if;
  -- Mismo precio, o el mismo modelo en otra talla o color sin diferencia: no se emite nada (decisión de Felipe).$n$,
1);

-- ------------------------------------------------------------------------------------------------------------
-- 2 · Los documentos de la tanda: la regla de `fn_documentos_del_cambio`, sobre el conjunto.
-- ------------------------------------------------------------------------------------------------------------
create or replace function retail.fn_documentos_de_la_tanda(p_lead uuid, p_ids uuid[], p_pendientes jsonb, p_cliente jsonb)
returns void
language plpgsql
security definer
set search_path to 'retail', 'public', 'extensions'
as $f$
declare
  v_c retail.cambios%rowtype;
  v_venta uuid;
  v_orig retail.comprobantes%rowtype;
  v_hay_orig boolean;
  v_tipo text; v_tdoc text; v_ndoc text; v_nom text;
  v_n integer; v_dif numeric; v_pagado numeric; v_total_nuevo numeric; v_items jsonb;
  v_igv numeric; v_nuevo uuid; v_problema text; v_es_total boolean;
begin
  select * into v_c from retail.cambios where id = p_lead;
  if not found then raise exception 'El cambio % no existe', p_lead; end if;
  select count(*), coalesce(sum(c.diferencia), 0) into v_n, v_dif from retail.cambios c where c.id = any (p_ids);
  if v_n <> cardinality(p_ids) then
    raise exception 'La tanda no reunió a todos sus cambios (% de %).', v_n, cardinality(p_ids);
  end if;
  -- Sin diferencia en el conjunto: no se emite nada (como un cambio de una prenda sin diferencia).
  if v_dif = 0 then return; end if;
  v_venta := (select vi.venta_id from retail.venta_items vi where vi.id = v_c.venta_item_id);
  if coalesce((select v.es_prueba from retail.ventas v where v.id = v_venta), false) then return; end if;

  -- Lo que anotó cada cambio al llegar a `fn_documentos_del_cambio`: sus líneas nuevas y su total, los mismos que dieron su diferencia.
  if p_pendientes is null or jsonb_typeof(p_pendientes) <> 'array' or jsonb_array_length(p_pendientes) <> cardinality(p_ids)
     or exists (select 1 from unnest(p_ids) i where not exists (select 1 from jsonb_array_elements(p_pendientes) e where (e ->> 'cambio_id')::uuid = i)) then
    raise exception 'La tanda no reunió lo que anotó cada uno de sus cambios: se rechaza entera.';
  end if;
  v_total_nuevo := round((select sum((e ->> 'total')::numeric) from jsonb_array_elements(p_pendientes) e), 2);
  v_items := (select jsonb_agg(i order by array_position(p_ids, (e ->> 'cambio_id')::uuid), o)
                from jsonb_array_elements(p_pendientes) e, jsonb_array_elements(e -> 'items') with ordinality as t(i, o));
  v_pagado := round((select sum(round((vi.precio_unitario - vi.descuento_unitario) * c.cantidad, 2))
                       from retail.cambios c join retail.venta_items vi on vi.id = c.venta_item_id where c.id = any (p_ids)), 2);

  -- Los montos que llegan son los que dieron las diferencias; se comprueba que cuadren antes de reservar nada.
  if v_total_nuevo is null or round(v_total_nuevo - v_pagado, 2) <> round(v_dif, 2) then
    raise exception 'El comprobante nuevo de la tanda (S/ %) menos lo pagado (S/ %) no da la diferencia del conjunto (S/ %).',
      v_total_nuevo, v_pagado, v_dif;
  end if;
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0
     or round((select sum(((e ->> 'precio_unitario')::numeric - coalesce((e ->> 'descuento_unitario')::numeric, 0)) * (e ->> 'cantidad')::numeric)
                 from jsonb_array_elements(v_items) e), 2) <> v_total_nuevo then
    raise exception 'Las líneas del comprobante nuevo de la tanda no suman su total (S/ %).', v_total_nuevo;
  end if;

  v_orig := retail.fn_original_del_cambio(v_venta);
  v_hay_orig := v_orig.id is not null;
  -- La original se bloquea ANTES de decidir con su estado (las carreras R1 a R3 de /chaos de ADR-0671): quien la libere o la anule después
  -- espera a esta tanda y ve su nota.
  if v_hay_orig then
    perform 1 from retail.comprobantes where id = v_orig.id for update;
    v_orig := (select c from retail.comprobantes c where c.id = v_orig.id);
  end if;

  -- El comprobante nuevo: el mismo tipo que el original (sin original, boleta) y, por defecto, el mismo cliente. En una boleta o una nota
  -- de venta se puede cambiar (un regalo); una factura va siempre al mismo RUC.
  v_tipo := case when v_hay_orig then v_orig.tipo else 'boleta' end;
  v_tdoc := coalesce(case when v_hay_orig then v_orig.cliente_tipo_doc end, 'sin_documento');
  v_ndoc := case when v_hay_orig then v_orig.cliente_num_doc end;
  v_nom := case when v_hay_orig then v_orig.cliente_nombre end;
  if p_cliente is not null and v_tipo <> 'factura' then
    v_tdoc := coalesce(nullif(btrim(p_cliente ->> 'tipo_doc'), ''), 'sin_documento');
    v_ndoc := case when v_tdoc = 'sin_documento' then null else nullif(btrim(p_cliente ->> 'num_doc'), '') end;
    v_nom := nullif(btrim(p_cliente ->> 'nombre'), '');
  end if;
  v_problema := retail.fn_problema_cliente_del_cambio(v_tipo, v_tdoc, v_ndoc, v_total_nuevo, v_nom);
  if v_problema is not null then
    raise exception '%', v_problema using errcode = '22023', hint = 'documento_invalido';
  end if;

  v_igv := case when v_tipo = 'nota_venta' then 0 else round(v_total_nuevo - v_total_nuevo / 1.18, 2) end;
  v_nuevo := retail.emitir_comprobante(v_c.ubicacion_id, v_tipo, v_total_nuevo - v_igv, v_igv, v_total_nuevo, null,
                                       v_tdoc, v_ndoc, v_nom, v_items, p_lead);
  update retail.comprobantes set cambio_id = p_lead where id = v_nuevo and cambio_id is null;

  -- La nota de crédito sobre la original: solo si es una boleta o factura viva y lo devuelto se pagó. UNA nota con una línea por prenda que
  -- trae (ADR-0382: solo lo devuelto). Motivo 06 si la tanda cubre toda la venta; si no, 07.
  if v_hay_orig and v_orig.tipo in ('boleta', 'factura') and v_orig.estado not in ('anulado', 'no_emitido') and v_pagado > 0 then
    v_es_total := not exists (select 1 from retail.venta_items vi
                               where vi.venta_id = v_venta
                                 and vi.cantidad <> coalesce((select sum(c.cantidad) from retail.cambios c where c.id = any (p_ids) and c.venta_item_id = vi.id), 0));
    insert into retail.cambio_notas (cambio_id, comprobante_original_id, motivo, items, total, usuario_id)
      values (p_lead, v_orig.id, case when v_es_total then '06' else '07' end,
              (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                        'variante_id', vi.variante_id, 'cantidad', c.cantidad,
                        'precio_unitario', vi.precio_unitario, 'descuento_unitario', vi.descuento_unitario,
                        'descripcion_libre', (select pr.descripcion from retail.prendas_por_regularizar pr
                                               where pr.venta_item_id = vi.id limit 1))) order by array_position(p_ids, c.id))
                 from retail.cambios c join retail.venta_items vi on vi.id = c.venta_item_id where c.id = any (p_ids)),
              v_pagado, v_c.usuario_id);
    perform retail.fn_emitir_nota_del_cambio(p_lead);
  end if;
end;
$f$;

comment on function retail.fn_documentos_de_la_tanda(uuid, uuid[], jsonb, jsonb) is
  'ADR-0747: los documentos de una TANDA de cambios con diferencia neta: UN comprobante nuevo (todas las líneas que se llevó) y UNA nota de crédito (una línea por prenda que trajo), colgados del primer cambio. La llama solo registrar_cambio_tanda, en su misma transacción.';

-- ------------------------------------------------------------------------------------------------------------
-- 3 · La tanda: un cambio de siempre por cada prenda que trae, todos juntos, y los documentos una vez.
-- ------------------------------------------------------------------------------------------------------------
create or replace function retail.registrar_cambio_tanda(
  p_ubicacion_id uuid, p_cambios jsonb, p_metodo_pago_diferencia text default null,
  p_token uuid default null, p_motivo text default null, p_cliente jsonb default null
)
returns uuid
language plpgsql
security definer
set search_path = retail, public, extensions
as $f$
declare
  v_n integer; v_i integer; v_e jsonb;
  v_items uuid[] := '{}'; v_item uuid;
  v_ids uuid[] := '{}'; v_id uuid; v_lead uuid; v_token_i uuid;
  v_existente retail.cambios%rowtype;
  v_ventas integer; v_encontradas integer;
  v_pendientes jsonb;
  v_orden integer[] := '{}'; v_k integer;
begin
  if not fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No tienes permiso para hacer cambios en esa ubicación';
  end if;
  if p_cambios is null or jsonb_typeof(p_cambios) <> 'array' then
    raise exception 'Indica qué prendas trae el cliente' using hint = 'tanda_mal_armada';
  end if;
  v_n := jsonb_array_length(p_cambios);
  if v_n > 10 then
    raise exception 'Una tanda lleva hasta 10 prendas que trae el cliente' using hint = 'tanda_demasiadas';
  end if;
  if v_n < 2 then
    raise exception 'Una tanda son al menos dos prendas que trae el cliente: con una sola es un cambio de siempre.' using hint = 'tanda_necesita_dos';
  end if;

  -- Cada prenda que trae: su línea de venta, cuántas unidades, su estado, su motivo (opcional: si no, el de la tanda) y lo que se lleva por ella.
  -- Lo demás lo revisa `registrar_cambio_varias`.
  for v_i in 0 .. v_n - 1 loop
    v_e := p_cambios -> v_i;
    if jsonb_typeof(v_e) <> 'object'
       or coalesce(v_e ->> 'venta_item_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       or coalesce(v_e ->> 'cantidad', '1') !~ '^[0-9]{1,4}$'
       or jsonb_typeof(v_e -> 'salidas') is distinct from 'array' then
      raise exception 'Las prendas de la tanda vienen mal armadas: cada una lleva su línea de venta, su cantidad, su estado y lo que se lleva por ella'
        using hint = 'tanda_mal_armada';
    end if;
    v_item := (v_e ->> 'venta_item_id')::uuid;
    if v_item = any (v_items) then
      raise exception 'Una prenda no puede estar dos veces en la misma tanda' using hint = 'tanda_prenda_repetida';
    end if;
    v_items := v_items || v_item;
  end loop;

  -- Al menos una prenda se lleva algo: una tanda donde nadie se lleva nada es una devolución, y la plata se devuelve por Devoluciones.
  if not exists (select 1 from jsonb_array_elements(p_cambios) e where jsonb_array_length(e -> 'salidas') > 0) then
    raise exception 'Alguna prenda de la tanda tiene que llevarse algo: si el cliente no se lleva nada, es una devolución.' using hint = 'tanda_sin_prenda_nueva';
  end if;

  -- Una sola boleta: todas las líneas son de la misma venta.
  select count(distinct vi.venta_id), count(*) into v_ventas, v_encontradas from retail.venta_items vi where vi.id = any (v_items);
  if v_encontradas <> v_n then
    raise exception 'Alguna de las prendas de la tanda no existe' using hint = 'tanda_mal_armada';
  end if;
  if v_ventas <> 1 then
    raise exception 'Todas las prendas de una tanda tienen que ser de la misma compra' using hint = 'tanda_de_dos_compras';
  end if;

  -- El token sigue al contenido: el mismo token con otra tanda se rechaza (token_reusado). Las prendas se normalizan por línea para que el
  -- orden en que llegan no cambie la huella.
  perform retail.fn_intento_con_huella('registrar_cambio_tanda', p_token, md5(jsonb_build_array(
    p_ubicacion_id, (select jsonb_agg(e order by e ->> 'venta_item_id') from jsonb_array_elements(p_cambios) e),
    p_metodo_pago_diferencia, p_motivo)::text || coalesce(p_cliente::text, '')));
  if p_token is not null then
    select * into v_existente from retail.cambios where token_cliente = p_token;
    if found then return v_existente.id; end if;
  end if;

  -- Los candados de TODA la tanda, de una vez y en el orden de siempre (ADR-0194), antes de mover nada: las líneas de la boleta por id (como las
  -- devoluciones) → la caja → las prendas que vuelven y las que salen, por id. Cada fila los vuelve a pedir después y ya los tiene. Sin esto, la
  -- tanda los tomaba fila por fila y se esperaba en círculo con otra tanda o con una venta de las mismas prendas (`deadlock detected`).
  perform 1 from retail.venta_items vi where vi.id = any (v_items) order by vi.id for no key update;
  perform 1 from retail.cajas c where c.ubicacion_id = p_ubicacion_id and c.estado = 'abierta' for share;
  -- Una prenda mal escrita no se castea aquí: la rechaza `registrar_cambio_varias` con su mensaje.
  perform retail.fn_bloquear_en_orden(p_ubicacion_id, array(
    select vi.variante_id from retail.venta_items vi where vi.id = any (v_items)
    union
    select (s ->> 'variante_id')::uuid
      from jsonb_array_elements(p_cambios) e, jsonb_array_elements(e -> 'salidas') s
     where coalesce(s ->> 'variante_id', '') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'), true);

  -- Un cambio de los de siempre por cada prenda que trae, todos en esta transacción. Mientras corren, `fn_documentos_del_cambio` no emite:
  -- anota lo suyo en `retail.tanda_pendientes` (variables de la transacción, que se deshacen si algo falla).
  -- El orden: primero las prendas que se llevan algo (la primera es la que lleva los documentos) y después las que vuelven sin reemplazo propio.
  for v_i in 0 .. v_n - 1 loop
    if jsonb_array_length(p_cambios -> v_i -> 'salidas') > 0 then v_orden := v_orden || v_i; end if;
  end loop;
  for v_i in 0 .. v_n - 1 loop
    if jsonb_array_length(p_cambios -> v_i -> 'salidas') = 0 then v_orden := v_orden || v_i; end if;
  end loop;
  perform set_config('retail.en_tanda', 'si', true);
  perform set_config('retail.tanda_pendientes', '[]', true);
  for v_k in 1 .. v_n loop
    v_i := v_orden[v_k];
    v_e := p_cambios -> v_i;
    v_token_i := case when p_token is null then null when v_k = 1 then p_token else md5(p_token::text || ':' || (v_k - 1))::uuid end;
    -- Una prenda que vuelve sin reemplazo propio: `registrar_cambio_varias` acepta cero prendas solo con esta marca, puesta para ESA línea.
    perform set_config('retail.tanda_fila_sin_prenda',
      case when jsonb_array_length(v_e -> 'salidas') = 0 then v_e ->> 'venta_item_id' else '' end, true);
    v_id := retail.registrar_cambio_varias(
      p_venta_item_id => (v_e ->> 'venta_item_id')::uuid,
      p_ubicacion_id => p_ubicacion_id,
      p_salidas => v_e -> 'salidas',
      p_cantidad => coalesce((v_e ->> 'cantidad')::integer, 1),
      p_metodo_pago_diferencia => p_metodo_pago_diferencia,
      p_token => v_token_i,
      -- Cada prenda que trae lleva su propio motivo (la cajera la cambia «por turnos»); `p_motivo` es el de las que no lo traen.
      p_motivo => coalesce(nullif(v_e ->> 'motivo', ''), p_motivo),
      p_condicion => coalesce(v_e ->> 'condicion', 'vendible'),
      p_cliente => null);
    v_ids := v_ids || v_id;
  end loop;
  perform set_config('retail.tanda_fila_sin_prenda', '', true);
  v_lead := v_ids[1];
  v_pendientes := nullif(current_setting('retail.tanda_pendientes', true), '')::jsonb;
  perform set_config('retail.en_tanda', '', true);
  perform set_config('retail.tanda_pendientes', '', true);

  -- Los cambios que siguen al primero se anotan como de su tanda, y los documentos salen UNA vez.
  update retail.cambios set tanda_id = v_lead where id = any (v_ids[2:cardinality(v_ids)]);
  perform retail.fn_documentos_de_la_tanda(v_lead, v_ids, v_pendientes, p_cliente);

  return v_lead;
end;
$f$;

comment on function retail.registrar_cambio_tanda(uuid, jsonb, text, uuid, text, jsonb) is
  'ADR-0747: cambia VARIAS prendas que trae el cliente (de la misma boleta) por lo que se lleva, en un solo guardado y con una sola cuenta: un cambio de los de siempre por cada prenda que trae (registrar_cambio_varias), y UN comprobante nuevo y UNA nota de crédito para el conjunto. Una prenda puede volver sin reemplazo propio (salidas vacías) si otra de la tanda se lleva algo. Devuelve el primer cambio (el primero que se lleva algo).';

-- ------------------------------------------------------------------------------------------------------------
-- 4 · Lo que se dice antes de confirmar: los documentos de la tanda.
-- ------------------------------------------------------------------------------------------------------------
create or replace function retail.previsualizar_documentos_tanda(p_lineas jsonb, p_ubicacion_id uuid, p_total_nuevo numeric,
                                                                 p_cliente jsonb default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'retail', 'public', 'extensions'
as $f$
declare
  v_venta uuid;
  v_orig retail.comprobantes%rowtype;
  v_hay_orig boolean;
  v_tipo text; v_tdoc text; v_ndoc text; v_nom text;
  v_pagado numeric; v_dif numeric; v_nota text; v_problema text;
  v_n integer; v_ventas integer; v_encontradas integer;
begin
  if not retail.fn_puede_operar_ubicacion(p_ubicacion_id) then
    raise exception 'No tienes permiso para hacer cambios en esa ubicación' using errcode = '42501';
  end if;
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then
    raise exception 'Indica las prendas de la tanda' using hint = 'tanda_mal_armada';
  end if;
  v_n := jsonb_array_length(p_lineas);
  if v_n > 10 then
    raise exception 'Una tanda lleva hasta 10 prendas que trae el cliente' using hint = 'tanda_demasiadas';
  end if;
  -- Antes de convertir nada: cada línea con su código y sus unidades (hasta las compradas), ninguna repetida, y un total que sea un monto.
  if exists (select 1 from jsonb_array_elements(p_lineas) e
              where jsonb_typeof(e) <> 'object'
                 or coalesce(e ->> 'venta_item_id', '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                 or coalesce(e ->> 'cantidad', '1') !~ '^[1-9][0-9]{0,3}$')
     or (select count(distinct e ->> 'venta_item_id') from jsonb_array_elements(p_lineas) e) <> v_n
     or p_total_nuevo < 0 or p_total_nuevo > 1000000 then
    raise exception 'Las prendas de la tanda vienen mal armadas' using hint = 'tanda_mal_armada';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lineas) e join retail.venta_items vi on vi.id = (e ->> 'venta_item_id')::uuid
              where coalesce((e ->> 'cantidad')::integer, 1) > vi.cantidad) then
    raise exception 'Se piden más unidades de las que se compraron' using hint = 'tanda_mal_armada';
  end if;
  select count(distinct vi.venta_id), count(*), min(vi.venta_id::text)::uuid,
         round(sum((vi.precio_unitario - vi.descuento_unitario) * coalesce((e ->> 'cantidad')::integer, 1)), 2)
    into v_ventas, v_encontradas, v_venta, v_pagado
    from jsonb_array_elements(p_lineas) e join retail.venta_items vi on vi.id = (e ->> 'venta_item_id')::uuid;
  if v_encontradas <> v_n then raise exception 'Alguna de las prendas de la tanda no existe' using hint = 'tanda_mal_armada'; end if;
  if v_ventas <> 1 then raise exception 'Todas las prendas de una tanda tienen que ser de la misma compra' using hint = 'tanda_de_dos_compras'; end if;
  v_dif := round(coalesce(p_total_nuevo, v_pagado) - v_pagado, 2);
  if v_dif = 0 or coalesce((select v.es_prueba from retail.ventas v where v.id = v_venta), false) then
    return jsonb_build_object('emite', false, 'diferencia', v_dif);
  end if;

  v_orig := retail.fn_original_del_cambio(v_venta);
  v_hay_orig := v_orig.id is not null;
  v_tipo := case when v_hay_orig then v_orig.tipo else 'boleta' end;
  v_tdoc := coalesce(case when v_hay_orig then v_orig.cliente_tipo_doc end, 'sin_documento');
  v_ndoc := case when v_hay_orig then v_orig.cliente_num_doc end;
  v_nom := case when v_hay_orig then v_orig.cliente_nombre end;
  if p_cliente is not null and v_tipo <> 'factura' then
    v_tdoc := coalesce(nullif(btrim(p_cliente ->> 'tipo_doc'), ''), 'sin_documento');
    v_ndoc := case when v_tdoc = 'sin_documento' then null else nullif(btrim(p_cliente ->> 'num_doc'), '') end;
    v_nom := nullif(btrim(p_cliente ->> 'nombre'), '');
  end if;

  v_nota := case
    when not v_hay_orig or v_orig.tipo = 'nota_venta' or v_orig.estado in ('anulado', 'no_emitido') or v_pagado <= 0 then 'no'
    when v_orig.estado = 'aceptado' and v_orig.anulacion_solicitada_at is null then 'ahora'
    else 'despues'
  end;

  v_problema := retail.fn_problema_cliente_del_cambio(v_tipo, v_tdoc, v_ndoc, p_total_nuevo, v_nom);
  if v_problema is null and not exists (select 1 from retail.series_comprobantes s
                                         where s.ubicacion_id = p_ubicacion_id and s.tipo = v_tipo and s.archivada_at is null) then
    v_problema := 'Esta tienda no tiene serie de ' || replace(v_tipo, '_', ' ') || ' activa: regístrala en Facturación.';
  end if;
  if v_problema is null and v_nota <> 'no' then
    if not exists (select 1 from retail.series_comprobantes s
                    where s.ubicacion_id = v_orig.ubicacion_id and s.tipo = 'nota_credito' and s.archivada_at is null
                      and left(s.serie, 1) = case v_orig.tipo when 'boleta' then 'B' else 'F' end) then
      v_problema := 'La tienda de la compra no tiene serie de nota de crédito activa: regístrala en Facturación.';
    elsif round(v_pagado + (select coalesce(sum(n.total), 0) from retail.comprobantes n
                             where n.comprobante_original_id = v_orig.id and n.tipo = 'nota_credito'
                               and n.estado not in ('rechazado', 'anulado')), 2)
          > round(v_orig.total + v_orig.anticipo_deducido, 2) then
      v_problema := 'Las notas de crédito de ' || v_orig.serie || '-' || v_orig.numero || ' ya cubren lo que cobró.';
    end if;
  end if;

  return jsonb_build_object(
    'emite', true,
    'diferencia', v_dif,
    'nuevo', jsonb_build_object('tipo', v_tipo, 'total', round(coalesce(p_total_nuevo, 0), 2),
                                'cliente_tipo_doc', v_tdoc, 'cliente_num_doc', v_ndoc, 'cliente_nombre', v_nom,
                                'editable', v_tipo <> 'factura'),
    'nota', jsonb_build_object('cuando', v_nota, 'total', v_pagado,
                               'original', case when v_hay_orig then v_orig.serie || '-' || v_orig.numero end,
                               'original_tipo', case when v_hay_orig then v_orig.tipo end),
    'problema', v_problema);
end;
$f$;

comment on function retail.previsualizar_documentos_tanda(jsonb, uuid, numeric, jsonb) is
  'ADR-0747: qué documentos va a emitir una tanda de cambios (comprobante nuevo con su cliente, nota de crédito ahora o después) y qué lo impediría, para decirlo antes de confirmar. Solo lee. Lo mismo que previsualizar_documentos_cambio, sobre varias líneas de una misma boleta.';

-- ------------------------------------------------------------------------------------------------------------
-- «Revisar si se guardó»: el token de la tanda es el de su primer cambio, que la rama `registrar_cambio` ya sabe encontrar.
-- ------------------------------------------------------------------------------------------------------------
select pg_temp.reemplazar('retail.fn_resolver_intento(text, uuid)',
$v$'separar_pedido_para_apartar', 'registrar_pago_pedido_web', 'entregar_pedido_web', 'anular_pedido_web_pagado'$v$,
$n$'separar_pedido_para_apartar', 'registrar_pago_pedido_web', 'entregar_pedido_web', 'anular_pedido_web_pagado', 'registrar_cambio_tanda'$n$,
1);

-- ------------------------------------------------------------------------------------------------------------
-- Permisos
-- ------------------------------------------------------------------------------------------------------------
revoke all on function retail.fn_documentos_de_la_tanda(uuid, uuid[], jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function retail.registrar_cambio_tanda(uuid, jsonb, text, uuid, text, jsonb) from public, anon;
grant execute on function retail.registrar_cambio_tanda(uuid, jsonb, text, uuid, text, jsonb) to authenticated, service_role;
revoke all on function retail.previsualizar_documentos_tanda(jsonb, uuid, numeric, jsonb) from public, anon;
grant execute on function retail.previsualizar_documentos_tanda(jsonb, uuid, numeric, jsonb) to authenticated;

select '20261215212000 · ' || case
         when to_regprocedure('retail.registrar_cambio_tanda(uuid, jsonb, text, uuid, text, jsonb)') is not null
          and to_regprocedure('retail.fn_documentos_de_la_tanda(uuid, uuid[], jsonb, jsonb)') is not null
          and to_regprocedure('retail.previsualizar_documentos_tanda(jsonb, uuid, numeric, jsonb)') is not null
          and pg_get_functiondef('retail.fn_documentos_del_cambio(uuid, jsonb, numeric, jsonb)'::regprocedure) like '%retail.en_tanda%'
          and pg_get_functiondef('retail.fn_resolver_intento(text, uuid)'::regprocedure) like '%''registrar_cambio_tanda''%'
         then 'QUEDÓ BIEN: la tanda de cambios (ADR-0747, parte 2)' else 'REVISAR' end as resultado;
