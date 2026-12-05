-- ============================================================================
-- 20261205144000_sobrante_sale_de_la_fila_sin_lugar.sql — CAYLA V2 (ADR-0404, actualización 2026-12-05)
--
-- EL PROBLEMA PRIMERO. Trujillo recibe una caja del Taller y cuenta una blusa de más. Quien revisa elige «Salió del Taller sin
-- anotarse» y `resolver_sobrante_traslado` responde «Taller no tiene esa prenda libre en el sistema», aunque la tenga. Buscaba de
-- dónde descontarla con `stock join sububicaciones`: un join interno, que deja fuera las filas de stock sin sububicación. El Taller
-- no tiene lugares (ni piso, ni almacén, ni racks): todo su stock vive en la fila sin lugar (32 filas y 139 prendas, medido en
-- producción el 2026-12-05, solo lectura), y de esa fila sale cada caja suya, porque `iniciar_traslado` descuenta de
-- `fn_sububicacion_por_defecto(origen, 'traslado_salida')`, que en el Taller es nula. Lo único que quedaba era decir «No sé de dónde
-- salió»: la prenda aparecía en la tienda sin bajar en el Taller. En producción todavía no hay ningún sobrante: salta la primera vez.
--
-- LA DECISIÓN. La fila sin lugar cuenta como un lugar más del origen, como ya la cuentan el motor de stock (`fn_aplicar_movimiento`,
-- con `is not distinct from`), el candado de stock (`fn_bloquear_en_orden`, con `nulls first`) y los pedidos (`20261005130100` y
-- `20261014235000`: «en una sede sin piso ni almacén, la fila sin lugar»). Tres cambios en el mismo tramo, por reemplazo anclado:
--   1. `left join` en vez de `join`, y la cuarentena se deja fuera con `is distinct from`: con `<>`, la fila sin lugar daría nulo y
--      también quedaría fuera.
--   2. El lugar de envío primero, comparado con `is not distinct from`. Con `=`, la fila sin lugar daría nulo, y un nulo va PRIMERO en
--      un `order by … desc`: en una tienda le ganaría al almacén. En el Taller, su lugar de envío ES la fila sin lugar.
--   3. «La tiene» lo dice una bandera propia (`v_la_tiene`), no que la sububicación elegida sea nula: en la fila sin lugar es nula y
--      la prenda está.
--   `fn_sobrante_viaja` y `fn_aplicar_movimiento` no cambian: ya aceptan una sububicación de origen nula (es lo que escribe cada caja
--   del Taller), y `fn_bloquear_en_orden` ya bloquea la fila sin lugar antes de mirar cuánto queda libre.
--
-- CONTRATO (Liskov)
--   PROMETE: «salió del origen» descuenta del origen cuando una fila suya, con lugar o sin él y nunca la cuarentena, tiene libre lo que
--            sobró; elige primero el lugar de envío del origen. Lo demás de la función queda igual: firma, permisos, mensajes,
--            pistas y lo que devuelve.
--   ASUME:   `resolver_sobrante_traslado` con este tramo como lo dejó `20261014180000` (huella del cuerpo `ed69ca62…`, igual en una base
--            solo-main y en producción el 2026-12-05). La rama de ADR-0734 (sin fusionar) parcha por ancla OTRO tramo (el candado, antes
--            de «-- ADR-0190: stock primero»): los dos parches se pegan en cualquier orden y quedan los dos.
--   NO HACE: no junta stock de varias filas (2 prendas de más repartidas 1 en la fila sin lugar y 1 en un rack siguen sin alcanzar,
--            como antes) y no mueve el stock del Taller a ningún lugar.
--
-- CÓMO SE PEGA. Una sola parte. Una sola función, por reemplazo anclado: sin políticas, sin `drop trigger`, sin `alter` de tablas.
-- Re-ejecutable: si el texto nuevo ya está, no hace nada; si el tramo viejo cambió, se detiene sin tocar nada. El texto que se inserta
-- no lleva ninguna lectura con asignación a una variable.
-- ============================================================================
set lock_timeout = '3s';

-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente `p_veces` veces. Si `p_nuevo` ya está,
-- no hace nada. Nombre propio: todas las migraciones corren en una sola conexión y dos ayudantes `pg_temp` iguales chocarían.
create or replace function pg_temp.reemplazar_sobrante_sin_lugar(p_firma text, p_viejo text, p_nuevo text, p_veces integer default 1)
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

select pg_temp.reemplazar_sobrante_sin_lugar(
  'retail.resolver_sobrante_traslado(uuid,text,text)',
  $v$    -- Sale de donde el origen la tenga libre: primero su lugar de envío, después cualquiera menos la cuarentena.
    v_sub_origen := (
      select st.sububicacion_id
        from stock st join sububicaciones sb on sb.id = st.sububicacion_id
       where st.ubicacion_id = s.ubicacion_origen_id and st.variante_id = s.variante_id
         and sb.tipo <> 'cuarentena'
         and st.cantidad - coalesce(st.cantidad_apartada, 0) >= s.cantidad
       order by (st.sububicacion_id = fn_sububicacion_por_defecto(s.ubicacion_origen_id, 'traslado_salida')) desc, st.cantidad desc
       limit 1);
    if v_sub_origen is null then
      raise exception '% no tiene esa prenda libre en el sistema para descontarla. Si no salió de allá, elige «No sé de dónde salió».', v_origen
        using errcode = 'P0001', hint = 'sobrante_origen_sin_stock';
    end if;$v$,
  $v$    -- Sale de donde el origen la tenga libre: primero su lugar de envío, después cualquiera menos la cuarentena.
    -- ADR-0404 (act. 2026-12-05): también de la fila sin lugar, la de una sede sin piso ni almacén como el Taller: de ahí salió la
    -- caja (`iniciar_traslado`). Por eso `left join` e `is distinct from`; el lugar de envío se compara con `is not distinct from`
    -- (en el Taller ES la fila sin lugar; con `=` daría nulo, y un nulo va primero en un `desc`); y «la tiene» lo dice `v_la_tiene`,
    -- no la sububicación, que en esa fila es nula.
    declare
      v_la_tiene boolean := false;
    begin
      for v_sub_origen in
        select st.sububicacion_id
          from stock st left join sububicaciones sb on sb.id = st.sububicacion_id
         where st.ubicacion_id = s.ubicacion_origen_id and st.variante_id = s.variante_id
           and sb.tipo is distinct from 'cuarentena'
           and st.cantidad - coalesce(st.cantidad_apartada, 0) >= s.cantidad
         order by (st.sububicacion_id is not distinct from fn_sububicacion_por_defecto(s.ubicacion_origen_id, 'traslado_salida')) desc,
                  st.cantidad desc
         limit 1
      loop
        v_la_tiene := true;
      end loop;
      if not v_la_tiene then
        raise exception '% no tiene esa prenda libre en el sistema para descontarla. Si no salió de allá, elige «No sé de dónde salió».', v_origen
          using errcode = 'P0001', hint = 'sobrante_origen_sin_stock';
      end if;
    end;$v$
);

reset lock_timeout;

-- CAMINO DE VUELTA (no se corre aquí): el mismo ayudante con los dos textos intercambiados. Devuelve este tramo a como estaba y deja
-- intacto cualquier otro parche de la función (el de ADR-0734 incluido). Va listo para pegar en la sección «SQL para producción» de
-- su PR, probado en una base privada: después de él, la huella del cuerpo vuelve a `ed69ca62…`.
