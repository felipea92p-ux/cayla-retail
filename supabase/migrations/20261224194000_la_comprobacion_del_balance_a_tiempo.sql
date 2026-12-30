-- ============================================================================
-- 20261224194000 — La comprobación del Balance termina a tiempo (ADR-0777)
--
-- EL PROBLEMA PRIMERO. Al pie del Balance hay una comprobación: cada cuenta del diario contra lo que dice el sistema por otro camino (la caja contra
-- cada cajón, la mercadería contra el stock por su costo…). La hace `fn_conciliacion_contable`, y en producción no terminaba en los 8 s que da la API,
-- ni sola: la página decía «no se pudo leer la comprobación» y nadie sabía si el Balance cuadraba.
--
-- LO QUE CAMBIA (ninguna cifra cambia: es la misma cuenta, preguntada por conjunto y no fila por fila).
--   1. `fn_bal_por_recibir` (lo facturado que no llegó) recorría TODAS las entradas de mercadería por cada línea de factura. Ahora suma lo recibido de
--      cada línea de una pasada. Era lo más caro: con los datos de hoy, casi la mitad del tiempo.
--   2. `fn_bal_causas_mercaderia` preguntaba de quién era, cuánto costaba y con qué factura llegó cada movimiento, uno por uno, también las ventas y los
--      traslados, que ninguna causa mira. Ahora esos no se leen, y el dueño y el costo salen en la misma consulta.
--   3. `fn_bal_stock_lineas` preguntaba de quién era cada movimiento posterior al corte. Ahora sale en la misma consulta. Lo usan también el Balance de
--      cada sede y el margen del Taller sin vender.
--   4. El libro del dinero se armaba tres veces (al corte, al punto de partida y para buscar las causas). Ahora una, con las piezas de ADR-0769.
--   5. Los activos y el IGV de las compras se leían dos veces en la misma consulta, y a la mercadería que cuadra se le buscaban causas que nadie mostraba.
--
-- DECIDÍ hacerlo con reemplazos anclados y no pegando las funciones enteras: son 450 líneas que no cambian. El candado comprueba antes que cada cuerpo
--   es el de `main` y, al final, que el nuevo es, byte por byte, el que se probó.
-- DECIDÍ escribir la regla del costo (`fn_costo_en_al`) y la del dueño (`fn_dueno_del_movimiento`) dentro de la consulta, como ya hace `fn_bal_stock`
--   con el costo (ADR-0761): llamarlas fila por fila era lo caro. `pnpm pruebas:comprobacion-de-balance-a-tiempo` las compara con las de verdad.
-- DESCARTÉ subir el corte de 8 s: la consulta seguiría ocupando un núcleo de los dos que tiene la base.
-- DESCARTÉ guardar el resultado de la comprobación: es un dato derivado que diría «cuadra» de un momento que ya pasó.
-- SE ROMPE SI alguien cambia `fn_costo_en_al`, `fn_costo_variante_al` o `fn_dueno_del_movimiento` y no lo cambia aquí; o si una causa nueva de mercadería
--   necesita las salidas por venta, cambio, traslado o producción revertida, que `fn_bal_causas_mercaderia` ya no lee. La prueba se pone roja en los dos.
--
-- CÓMO SE PEGA. Una sola parte, que se puede pegar dos veces. No toma ninguna tabla. La web no depende de esto: antes o después de publicar.
--   Con las tiendas cerradas, en este orden: `verificar-20261224194000-cifras.sql` (dos cierres, solo huellas), esta migración,
--   `verificar-20261224194000.sql` (seis filas en «ok») y otra vez la de cifras, que tiene que dar lo mismo.
--
-- VOLVER ATRÁS. `node scripts/pruebas/_deshacer_20261224194000.mjs --imprimir` escribe el SQL que devuelve las siete funciones a su texto de antes.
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
      ('retail.fn_bal_stock_lineas(date,uuid[])', 'a89f46da11f2b378f89fdc6f4ef2ab43', '20cce33be330fd6e11d7b5153afd38ef'),
      ('retail.fn_bal_por_recibir(date)', '165e6c287e25da5cf6256f6bce0e1135', '753ef1ce813cce74d01b53c3f1ad9a82'),
      ('retail.fn_bal_causas_mercaderia(date,date)', 'c75e1b6957dc5a251ba2d617c338953e', 'fe581838316a539288c73cae4350793d'),
      ('retail.fn_bal_dinero(date)', '501c20becdabb8a4e8e38ed3fc0eef75', 'ce180405959783375d2bca4b3a3b8a27'),
      ('retail.fn_bal_causas_dinero(date,date)', 'da669f89f0f50663e946e98f10faf27a', 'd3930f04d0ade56d3ea77d4adcfd46fa'),
      ('retail.fn_bal_otro_camino(date)', 'de0e5b95050e5fedfe6b4995d9637de9', 'dc36e661e91a5f55ecf9ff36859e41db'),
      ('retail.fn_conciliacion_contable(date)', 'b0b3376831b8ed2039410613011a2db7', '66279ce01f2bb4589dcbcc48f80892b4')
    ) as t(firma, de_main, nueva)
  loop
    v_md5 := (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma));
    if v_md5 is null then
      raise exception '20261224194000: falta % (¿se pegaron las migraciones anteriores?). No se cambió nada.', v.firma;
    end if;
    if v_md5 not in (v.de_main, v.nueva) then
      raise exception '20261224194000: % cambió (md5 %; se esperaba % de main). Mira qué cambió antes de pegar. No se cambió nada.', v.firma, v_md5, v.de_main;
    end if;
  end loop;
  if to_regprocedure('retail.fn_dinero_libro_al(date,retail.dinero_libro_armado)') is null then
    raise exception '20261224194000: falta el libro del dinero armado una vez (ADR-0769, 20261223214000). No se cambió nada.';
  end if;
end
$candado$;

-- 2. El ayudante: toma el cuerpo de una función viva, le hace los cambios anclados (cada texto tiene que estar UNA vez) y la crea con su misma
--    cabecera o, si se le da otra, con esa. Si ya no trae el primer texto, es la nueva (el candado de arriba lo comprobó) y no hace nada.
create or replace function pg_temp.comprobacion_cambiar(p_firma text, p_cabecera text, p_cambios text[])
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
      raise exception '20261224194000: en % se esperaba una vez «%» y está % veces. No se cambió nada.', p_firma, p_cambios[i], v_n;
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

-- 3. La mercadería al corte: de quién es cada movimiento posterior, en la misma consulta.
select pg_temp.comprobacion_cambiar('retail.fn_bal_stock_lineas(date,uuid[])', null,
  array[
    $v$          from retail.movimientos m cross join fin
         where m.created_at >= fin.t and m.tipo in ('entrada', 'salida', 'ajuste')
           -- ADR-0734 (antes de la 4): con una lista de prendas, el dueño se pregunta solo para ellas (es lo caro de esta cuenta).
           and (p_variantes is null or m.variante_id = any (p_variantes))
           and m.ubicacion_id in (select u.id from retail.ubicaciones u where retail.fn_sede_con_dos_empresas(u.id))
           and retail.fn_dueno_del_movimiento(m.empresa_id, m.ubicacion_id, m.variante_id) <> retail.fn_empresa_casa_id()$v$,
    $n$          from retail.movimientos m
          join retail.variantes va on va.id = m.variante_id
          join retail.productos p on p.id = va.producto_id
          cross join fin
         where m.created_at >= fin.t and m.tipo in ('entrada', 'salida', 'ajuste')
           and (p_variantes is null or m.variante_id = any (p_variantes))
           and m.ubicacion_id in (select d.id from de_dos d)
           -- 20261224194000: la regla de `fn_dueno_del_movimiento` en una sede con dos empresas, sin llamarla fila por fila: el dueño sellado en el
           -- movimiento; si no, el de la prenda; si no, la casa. Si cambia esa función, cambia también aquí.
           and coalesce(m.empresa_id, p.empresa_id, (select retail.fn_empresa_casa_id())) <> (select retail.fn_empresa_casa_id())$n$,
    $v$  actual as (select s.variante_id, s.ubicacion_id, sum(s.cantidad)::bigint as q from retail.stock s group by 1, 2),$v$,
    $n$  actual as (select s.variante_id, s.ubicacion_id, sum(s.cantidad)::bigint as q from retail.stock s group by 1, 2),
  -- 20261224194000: las sedes con dos empresas, preguntadas una vez por sede.
  de_dos as materialized (select u.id from retail.ubicaciones u where retail.fn_sede_con_dos_empresas(u.id)),$n$
  ]);

-- 4. Lo facturado que no llegó: lo recibido de cada línea, de una pasada.
select pg_temp.comprobacion_cambiar('retail.fn_bal_por_recibir(date)', null,
  array[
    $v$    left join lateral (select sum(m.cantidad) as q from retail.movimientos m
                        where m.tipo = 'entrada' and m.created_at < fin.t
                          and (m.compra_item_id = ci.id
                               or (m.compra_item_id is null and exists (
                                     select 1 from retail.compra_item_recibido_antes a join retail.despacho_recibidos r on r.id = a.despacho_recibido_id
                                      where a.compra_item_id = ci.id and m.id in (r.movimiento_id, r.movimiento_danada_id))))) rc on true$v$,
    $n$    left join recibido rc on rc.linea = ci.id$n$,
    $v$  with fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t)$v$,
    $n$  with fin as (select ((p_corte + 1)::timestamp at time zone 'America/Lima') as t),
  -- 20261224194000: lo que llegó de cada línea, de una pasada (se recorrían todas las entradas por cada línea). Una entrada dice su línea ella misma o,
  -- si el comprobante se completó después de recibir, la dice `compra_item_recibido_antes`. El `union` a secas cuenta cada entrada una vez por línea.
  recibido as (
    select x.linea, sum(x.cantidad) as q
      from (select m.compra_item_id as linea, m.id, m.cantidad
              from retail.movimientos m cross join fin
             where m.compra_item_id is not null and m.tipo = 'entrada' and m.created_at < fin.t
            union
            select a.compra_item_id, m.id, m.cantidad
              from retail.compra_item_recibido_antes a
              join retail.despacho_recibidos r on r.id = a.despacho_recibido_id
              cross join lateral (values (r.movimiento_id), (r.movimiento_danada_id)) e(movimiento_id)
              join retail.movimientos m on m.id = e.movimiento_id
              cross join fin
             where m.compra_item_id is null and m.tipo = 'entrada' and m.created_at < fin.t) x
     group by x.linea
  )$n$
  ]);

-- 5. Las causas de mercadería: solo los movimientos que alguna causa mira, con su dueño y su costo en la misma consulta.
select pg_temp.comprobacion_cambiar('retail.fn_bal_causas_mercaderia(date,date)', null,
  array[
    $v$           coalesce((select h.costo_unitario_nuevo from retail.costo_historial h where h.movimiento_id = m.id),
                    retail.fn_costo_en_al(m.variante_id, m.ubicacion_id, m.created_at)) as c_mov,$v$,
    $n$           -- 20261224194000: el costo sellado con el movimiento o, si no tiene, la regla de `fn_costo_en_al` escrita aquí para no llamarla fila por
           -- fila: en un Taller, su último costo hasta ese instante; si no, el último de la prenda; si no, el que tenía antes de su primera compra;
           -- si no, el de hoy; si no, 0. Si cambian esa función o `fn_costo_variante_al`, cambia también aquí (y en `fn_bal_stock`).
           coalesce((select h.costo_unitario_nuevo from retail.costo_historial h where h.movimiento_id = m.id),
                    case when u.tipo = 'taller' then
                      (select h.costo_resultante from retail.costo_taller_historial h
                        where h.variante_id = m.variante_id and h.ubicacion_id = m.ubicacion_id and h.created_at <= m.created_at order by h.orden desc limit 1) end,
                    (select h.costo_resultante from retail.costo_historial h
                      where h.variante_id = m.variante_id and h.created_at <= m.created_at order by h.orden desc limit 1),
                    (select h.costo_anterior from retail.costo_historial h
                      where h.variante_id = m.variante_id and h.created_at > m.created_at order by h.orden asc limit 1),
                    va.costo, 0) as c_mov,$n$,
    $v$      from retail.movimientos m cross join lim
     where m.created_at >= lim.ini and m.created_at < lim.fin and m.tipo in ('entrada', 'salida', 'ajuste')
       -- ADR-0558: lo que entra o sale de mercadería de otro dueño (CLAURE) no es de CAYLA: no se explica contra su 201.
       and not (retail.fn_sede_con_dos_empresas(m.ubicacion_id)
                and retail.fn_dueno_del_movimiento(m.empresa_id, m.ubicacion_id, m.variante_id) <> retail.fn_empresa_casa_id())$v$,
    $n$      from retail.movimientos m
      join retail.variantes va on va.id = m.variante_id
      join retail.productos p on p.id = va.producto_id
      join retail.ubicaciones u on u.id = m.ubicacion_id
      cross join lim
     where m.created_at >= lim.ini and m.created_at < lim.fin and m.tipo in ('entrada', 'salida', 'ajuste')
       -- 20261224194000: lo que salió por venta, cambio, traslado o por revertir una producción no lo mira ninguna causa de abajo, y es la mayoría.
       and not (m.tipo = 'salida' and coalesce(m.motivo, '') in ('venta', 'cambio', 'traslado_salida', 'reversion_produccion'))
       -- ADR-0558: lo que entra o sale de mercadería de otro dueño (CLAURE) no es de CAYLA: no se explica contra su 201.
       -- 20261224194000: la regla de `fn_dueno_del_movimiento`, como en `fn_bal_stock_lineas`.
       and not (m.ubicacion_id in (select d.id from de_dos d)
                and coalesce(m.empresa_id, p.empresa_id, (select retail.fn_empresa_casa_id())) <> (select retail.fn_empresa_casa_id()))$n$,
    $v$  mv as (
    select m.*,$v$,
    $n$  -- 20261224194000: las sedes con dos empresas, preguntadas una vez por sede.
  de_dos as materialized (select u.id from retail.ubicaciones u where retail.fn_sede_con_dos_empresas(u.id)),
  mv as (
    select m.*,$n$
  ]);

-- 6. El dinero: los mismos cuerpos, que ahora pueden recibir el libro ya armado (ADR-0769). Las de siempre quedan como envoltorios.
select pg_temp.comprobacion_cambiar('retail.fn_bal_dinero(date)',
  $cabecera$create or replace function retail.fn_bal_dinero_de(p_corte date, p_libro retail.dinero_libro_armado)
returns table(cuenta_dinero_id uuid, tipo text, cuenta_contable text, ubicacion_id uuid, nombre text, saldo numeric, caja_abierta boolean, saldo_inicial numeric, saldo_desde date)
language sql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_dinero_libro(p_corte) l where$v$,
    $n$from retail.fn_dinero_libro_al(p_corte, p_libro) l where$n$
  ]);
create or replace function retail.fn_bal_dinero(p_corte date)
returns table(cuenta_dinero_id uuid, tipo text, cuenta_contable text, ubicacion_id uuid, nombre text, saldo numeric, caja_abierta boolean, saldo_inicial numeric, saldo_desde date)
language sql
stable
set search_path = retail, public, extensions
as $$
  select * from retail.fn_bal_dinero_de(p_corte, null)
$$;

select pg_temp.comprobacion_cambiar('retail.fn_bal_causas_dinero(date,date)',
  $cabecera$create or replace function retail.fn_bal_causas_dinero_de(p_desde date, p_hasta date, p_libro retail.dinero_libro_armado)
returns table(cuenta text, clave text, texto text, monto numeric, acepta boolean)
language plpgsql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_dinero_libro(p_hasta) l where$v$,
    $n$from retail.fn_dinero_libro_al(p_hasta, p_libro) l where$n$
  ]);
create or replace function retail.fn_bal_causas_dinero(p_desde date, p_hasta date)
returns table(cuenta text, clave text, texto text, monto numeric, acepta boolean)
language sql
stable
set search_path = retail, public, extensions
as $$
  select * from retail.fn_bal_causas_dinero_de(p_desde, p_hasta, null)
$$;

-- 7. El otro camino: con el libro que le den, y los activos leídos una vez.
select pg_temp.comprobacion_cambiar('retail.fn_bal_otro_camino(date)',
  $cabecera$create or replace function retail.fn_bal_otro_camino_de(p_corte date, p_libro retail.dinero_libro_armado)
returns table(cuenta text, saldo numeric)
language sql stable set search_path = retail, public, extensions$cabecera$,
  array[
    $v$from retail.fn_bal_dinero(p_corte) d group by$v$,
    $n$from retail.fn_bal_dinero_de(p_corte, p_libro) d group by$n$,
    $v$
  -- ADR-0742: cada diferencia por explicar que sigue en pie, en su cuenta.$v$,
    $n$
  with activos as materialized (select a.cuenta, a.costo, a.depreciacion from retail.fn_bal_activos(p_corte) a)
  -- ADR-0742: cada diferencia por explicar que sigue en pie, en su cuenta.$n$,
    $v$sum(a.costo) from retail.fn_bal_activos(p_corte) a group by$v$,
    $n$sum(a.costo) from activos a group by$n$,
    $v$sum(a.depreciacion) from retail.fn_bal_activos(p_corte) a)$v$,
    $n$sum(a.depreciacion) from activos a)$n$
  ]);
create or replace function retail.fn_bal_otro_camino(p_corte date)
returns table(cuenta text, saldo numeric)
language sql
stable
set search_path = retail, public, extensions
as $$
  select * from retail.fn_bal_otro_camino_de(p_corte, null)
$$;

-- 8. La comprobación: arma el libro una vez, no busca causas de una mercadería que cuadra y lee una vez el IGV de las compras.
select pg_temp.comprobacion_cambiar('retail.fn_conciliacion_contable(date)', null,
  array[
    $v$from retail.fn_bal_otro_camino(v_corte) o$v$,
    $n$from retail.fn_bal_otro_camino_de(v_corte, v_libro) o$n$,
    $v$from retail.fn_bal_otro_camino(v_arr - 1) o$v$,
    $n$from retail.fn_bal_otro_camino_de(v_arr - 1, v_libro) o$n$,
    $v$from retail.fn_bal_causas_dinero(v_arr, v_corte) c;$v$,
    $n$from retail.fn_bal_causas_dinero_de(v_arr, v_corte, v_libro) c;$n$,
    $v$calculadas UNA vez (leen el libro de F3)
begin$v$,
    $n$calculadas UNA vez (leen el libro de F3)
  v_libro retail.dinero_libro_armado;   -- 20261224194000: el libro del dinero hasta el corte, armado UNA vez; al punto de partida se lee el mismo, cortado
begin$n$,
    $v$    v_dia := '{}'::jsonb; v_n_desc := 0; v_dif_desc := 0; v_desc := '[]'::jsonb;
  end if;$v$,
    $n$    v_dia := '{}'::jsonb; v_n_desc := 0; v_dif_desc := 0; v_desc := '[]'::jsonb;
  end if;

  v_libro := retail.fn_dinero_libro_armar(v_corte, null);$n$,
    $v$    elsif r.clave = '201' then$v$,
    $n$    elsif r.clave = '201' and abs(v_dif) >= 0.005 then   -- 20261224194000: la que cuadra no muestra causas: no se buscan$n$,
    $v$    execute $q$
      select coalesce($v$,
    $n$    execute $q$
      with compras as materialized (select c.igv, c.origen from retail.fn_impuestos_compras($1, $2) c where c.da_credito)
      select coalesce($n$,
    $v$(select sum(c.igv) from retail.fn_impuestos_compras($1, $2) c where c.da_credito), 0)$v$,
    $n$(select sum(c.igv) from compras c), 0)$n$,
    $v$(select sum(c.igv) from retail.fn_impuestos_compras($1, $2) c where c.da_credito and c.origen = 'taller'), 0)$v$,
    $n$(select sum(c.igv) from compras c where c.origen = 'taller'), 0)$n$
  ]);

comment on function retail.fn_bal_dinero_de(date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0777). El cuerpo de fn_bal_dinero, que puede recibir el libro del dinero ya armado hasta ese día o más allá.';
comment on function retail.fn_bal_causas_dinero_de(date, date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0777). El cuerpo de fn_bal_causas_dinero, que puede recibir el libro del dinero ya armado hasta ese día o más allá.';
comment on function retail.fn_bal_otro_camino_de(date, retail.dinero_libro_armado) is
  'USO INTERNO (ADR-0777). El cuerpo de fn_bal_otro_camino, que puede recibir el libro del dinero ya armado hasta ese día o más allá.';

-- 9. Permisos: todas son internas menos la comprobación, que queda como estaba.
revoke all on function retail.fn_bal_dinero_de(date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_bal_causas_dinero_de(date, date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_bal_otro_camino_de(date, retail.dinero_libro_armado) from public, anon, authenticated;
revoke all on function retail.fn_bal_dinero(date) from public, anon, authenticated;
revoke all on function retail.fn_bal_causas_dinero(date, date) from public, anon, authenticated;
revoke all on function retail.fn_bal_otro_camino(date) from public, anon, authenticated;

-- 10. Que haya quedado lo que se probó, byte por byte: si algo no calza, se deshace todo.
do $final$
declare
  v record;
begin
  for v in
    select * from (values
      ('retail.fn_bal_stock_lineas(date,uuid[])', '20cce33be330fd6e11d7b5153afd38ef'),
      ('retail.fn_bal_por_recibir(date)', '753ef1ce813cce74d01b53c3f1ad9a82'),
      ('retail.fn_bal_causas_mercaderia(date,date)', 'fe581838316a539288c73cae4350793d'),
      ('retail.fn_bal_dinero(date)', 'ce180405959783375d2bca4b3a3b8a27'),
      ('retail.fn_bal_dinero_de(date,retail.dinero_libro_armado)', '93407e8f59e034bff715f1544ae91916'),
      ('retail.fn_bal_causas_dinero(date,date)', 'd3930f04d0ade56d3ea77d4adcfd46fa'),
      ('retail.fn_bal_causas_dinero_de(date,date,retail.dinero_libro_armado)', 'a706cd67750df2597434e352ba207647'),
      ('retail.fn_bal_otro_camino(date)', 'dc36e661e91a5f55ecf9ff36859e41db'),
      ('retail.fn_bal_otro_camino_de(date,retail.dinero_libro_armado)', '99675e2172e86fc5c1056a56f05826fc'),
      ('retail.fn_conciliacion_contable(date)', '66279ce01f2bb4589dcbcc48f80892b4')
    ) as t(firma, nueva)
  loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma)) is distinct from v.nueva then
      raise exception '20261224194000: % no quedó como la que se probó. No se cambió nada.', v.firma;
    end if;
  end loop;
end
$final$;
reset lock_timeout;
select '20261224194000 · QUEDÓ BIEN: la comprobación del Balance pregunta por conjunto y arma el libro del dinero una vez' as resultado;
