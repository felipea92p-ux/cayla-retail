-- Corrección de DATOS (no de esquema) — 2026-12-16, envío ENV-000049 (Tienda TRU): el Vestido Diva (VES-0051) quedó contado dos veces.
-- YA APLICADO en producción el 2026-12-16 por MCP, a pedido de Felipe. Verificado: 18 vestidos contados, 13 Diva recibidas, 13 en
-- stock, una sola tanda vigente de 13.
--
-- Qué pasó: a las 17:53 entraron 13 al stock desde la línea «sin marca» del envío. A las 17:54 se le puso marca a la prenda en
-- Productos y dejó de salir en el buscador de esa línea. A las 18:10 se sacaron las 13 con «Ajustar stock» y a las 18:13 se volvieron
-- a recibir desde una línea nueva, con marca (corregida y vuelta a llevar a las 18:23). «Ajustar stock» no le avisa al envío: este
-- seguía creyendo que las primeras 13 habían entrado. Decía 31 vestidos (son 18) y ofrecía 26 etiquetas (son 13 prendas).
-- El stock de la prenda estaba bien: 13 en el Almacén de tienda.
--
-- Qué cambia (lo mismo que habrían hecho «Ajustar stock» +13 y «Corregir» sobre la tanda de las 17:53):
--   · se devuelve el ajuste de las 18:10 (+13): no faltaba ninguna prenda;
--   · la tanda de las 17:53 queda corregida (−13, «correccion_recepcion», en su mismo lote) y lo recibido se guarda en
--     `despacho_salidas.recibidos_archivados`;
--   · la línea «sin marca» queda en 0 y el costo que se le había escrito (S/ 40) pasa a la línea con marca.
-- Lo que NO cambia: el stock (13 antes y después), el costo de la prenda (S/ 40), la tanda de las 18:23 y el envío, que sigue
-- abierto. No se borra ningún movimiento.
--
-- Cómo se probó antes de aplicarlo: este mismo bloque con un `raise exception` al final, que devuelve el resultado en el mensaje y
-- deshace todo. `set constraints all immediate` adelanta los candados diferidos (que la línea cuadre, la actividad).
--
-- Es un solo bloque: si algo no está como se espera, no se aplica nada. Pegarlo dos veces falla sin cambiar nada.
do $$
declare
  v_envio       constant uuid := '8742969d-43aa-4227-bca8-86b6c7690c2a';  -- ENV-000049
  v_tru         constant uuid := '0cb726d8-758f-4483-9134-796c66e97a78';  -- Tienda TRU
  v_almacen     constant uuid := 'fbccb347-1d1f-4066-80be-de79df0bffb1';  -- su Almacén de tienda
  v_diva        constant uuid := '8606e4f7-0154-475e-9ba0-d7d4a86f33c0';  -- VES-0051
  v_vestidos    constant uuid := 'e9bd0d41-646e-4925-8b68-a000932f7579';
  v_sobra       constant uuid := '0a7f4eb8-aa8b-40c6-9644-1eee47aa488e';  -- tanda de las 17:53
  v_queda       constant uuid := '895f9142-b36a-4f9b-b4c0-ecbfb856fc1d';  -- tanda de las 18:23
  v_linea_sobra constant uuid := '392e08c3-c50e-4871-b3ce-e3e77e0e6f29';  -- línea sin marca
  v_linea_queda constant uuid := 'fd6a464c-2792-4f60-9dd2-4f3bbdb840e9';  -- línea acuarela store
  v_quien       constant uuid := '13ef8ea3-7bd4-4522-bae0-264c087ece5f';  -- Felipe, que pidió la corrección
  v_salida      retail.despacho_salidas;
  v_l           jsonb;
  v_var         uuid;
  v_q           integer;
  v_lote        uuid;
  v_mov         uuid;
  n             integer;
  v_suma        integer;
begin
  set local lock_timeout = '3s';

  -- Todo sigue como estaba cuando se analizó.
  perform 1 from retail.despachos d where d.id = v_envio and d.estado = 'abierto' for update;
  if not found then raise exception 'ENV-000049 ya no está abierto'; end if;
  select * into v_salida from retail.despacho_salidas where id = v_sobra and despacho_id = v_envio for update;
  if v_salida.id is null or v_salida.corregida_en is not null or v_salida.unidades <> 13 or v_salida.producto_id <> v_diva then
    raise exception 'La tanda de las 17:53 no está como se esperaba';
  end if;
  if not exists (select 1 from retail.despacho_salidas s where s.id = v_queda and s.corregida_en is null and s.unidades = 13) then
    raise exception 'La tanda de las 18:23 no está como se esperaba';
  end if;
  if not exists (select 1 from retail.despacho_conteos k where k.id = v_linea_sobra and k.contadas = 13
                   and jsonb_array_length(coalesce(k.separado -> 'prendas', '[]'::jsonb)) = 0) then
    raise exception 'La línea sin marca no está como se esperaba';
  end if;
  select count(*), coalesce(sum(m.cantidad), 0) into n, v_suma
    from retail.movimientos m join retail.variantes v on v.id = m.variante_id
   where v.producto_id = v_diva and m.ubicacion_id = v_tru and m.tipo = 'ajuste'
     and m.created_at >= '2026-12-16 23:10:00+00' and m.created_at < '2026-12-16 23:11:00+00';
  if n <> 7 or v_suma <> -13 then raise exception 'El ajuste de las 18:10 no es el de 13 prendas'; end if;
  if exists (select 1 from retail.movimientos m join retail.variantes v on v.id = m.variante_id
              where v.producto_id = v_diva and m.created_at > '2026-12-16 23:23:52+00') then
    raise exception 'La Diva se movió después de las 18:23: revisar antes de corregir';
  end if;

  for v_l in select l from jsonb_array_elements(v_salida.lineas) l loop
    v_var := (v_l ->> 'variante_id')::uuid;
    v_q := (v_l ->> 'cantidad')::integer;
    v_lote := (select m.lote_id from retail.despacho_recibidos r join retail.movimientos m on m.id = r.movimiento_id
                where r.id = any (v_salida.recibidos) and r.variante_id = v_var limit 1);

    -- 1. Devolver el ajuste de las 18:10.
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, usuario_id, nota)
    values (v_var, v_tru, v_almacen, 'ajuste', v_q, 'otro', v_quien,
            'Corrección de ENV-000049: se devuelve el ajuste de las 18:10, no faltaba ninguna prenda')
    returning id into v_mov;
    perform retail.fn_aplicar_movimiento(v_mov);

    -- 2. Sacar la tanda que sobra, igual que «Corregir» (con su costo devuelto por el libro).
    insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, lote_id, usuario_id, nota)
    values (v_var, v_tru, v_almacen, 'salida', v_q, 'correccion_recepcion', v_lote, v_quien,
            'Se corrigió lo que salió de ENV-000049: contada dos veces')
    returning id into v_mov;
    perform retail.fn_devolver_costo_de_tanda(v_sobra, v_var, v_q, v_mov);
    perform retail.fn_aplicar_movimiento(v_mov);
  end loop;

  -- 3. La tanda queda corregida y lo que había recibido se guarda en ella.
  update retail.despacho_salidas
     set corregida_en = now(), corregida_por = v_quien, corregida_token = gen_random_uuid(),
         corregida_motivo = 'Otra cosa: contada dos veces (ya entró por la línea con marca)',
         recibidos_archivados = (select jsonb_agg(to_jsonb(r)) from retail.despacho_recibidos r where r.id = any (v_salida.recibidos))
   where id = v_sobra;
  perform set_config('retail.corrigiendo_salida', 'si', true);
  delete from retail.despacho_recibidos r where r.id = any (v_salida.recibidos);
  get diagnostics n = row_count;
  perform set_config('retail.corrigiendo_salida', '', true);
  if n <> 7 then raise exception 'Se esperaban 7 filas recibidas en la tanda y había %', n; end if;

  -- 4. La línea sin marca queda en 0; su costo pasa a la línea con marca.
  update retail.despacho_conteos
     set contadas = 0, separado = '{"prendas": [], "nuevas": []}'::jsonb, version = version + 1
   where id = v_linea_sobra;
  update retail.despacho_conteos
     set costos_prendas = coalesce(costos_prendas, '{}'::jsonb) || jsonb_build_object(v_diva::text, 40), version = version + 1
   where id = v_linea_queda;

  perform retail.fn_actividad_anotar(
    'recibir', 'despacho_salida_corregida',
    'corrigió lo que salió de ENV-000049: 13 de Vestido Diva. Estaba contada dos veces',
    v_quien, null, v_tru, null, 'despachos', v_envio::text, now(),
    jsonb_build_object('despacho_id', v_envio, 'salida_id', v_sobra, 'motivo', 'contada dos veces'), 'vivo');

  set constraints all immediate;

  -- Comprobaciones: el stock no cambió y el envío ya dice la verdad.
  select coalesce(sum(s.cantidad), 0) into n from retail.stock s join retail.variantes v on v.id = s.variante_id
   where v.producto_id = v_diva and s.ubicacion_id = v_tru;
  if n <> 13 then raise exception 'La Diva quedaría con % en Trujillo y son 13', n; end if;
  if exists (select 1 from jsonb_array_elements(v_salida.lineas) l
              left join retail.stock s on s.variante_id = (l ->> 'variante_id')::uuid and s.ubicacion_id = v_tru and s.sububicacion_id = v_almacen
             where coalesce(s.cantidad, 0) <> (l ->> 'cantidad')::integer) then
    raise exception 'Alguna talla o color no queda como estaba en el Almacén';
  end if;
  if exists (select 1 from retail.variantes v where v.producto_id = v_diva and v.costo is distinct from 40) then
    raise exception 'El costo de la Diva cambiaría';
  end if;
  select sum(k.contadas) into n from retail.despacho_conteos k where k.despacho_id = v_envio and k.categoria_id = v_vestidos;
  if n <> 18 then raise exception 'El envío quedaría con % vestidos contados y son 18', n; end if;
  select coalesce(sum(r.cantidad), 0) into n from retail.despacho_recibidos r join retail.variantes v on v.id = r.variante_id
   where r.despacho_id = v_envio and v.producto_id = v_diva;
  if n <> 13 then raise exception 'El envío quedaría con % Diva recibidas y son 13', n; end if;
end $$;

-- Verificación (solo lectura), para después de aplicarlo:
-- select (select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = '8742969d-43aa-4227-bca8-86b6c7690c2a'
--           and k.categoria_id = 'e9bd0d41-646e-4925-8b68-a000932f7579') as vestidos_contados,
--        (select sum(s.cantidad) from retail.stock s join retail.variantes v on v.id = s.variante_id
--          where v.producto_id = '8606e4f7-0154-475e-9ba0-d7d4a86f33c0' and s.ubicacion_id = '0cb726d8-758f-4483-9134-796c66e97a78') as diva_en_trujillo,
--        (select jsonb_agg(s.unidades) from retail.despacho_salidas s where s.despacho_id = '8742969d-43aa-4227-bca8-86b6c7690c2a'
--           and s.producto_id = '8606e4f7-0154-475e-9ba0-d7d4a86f33c0' and s.corregida_en is null) as tandas_vigentes;
