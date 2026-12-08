-- ============================================================================
-- 20261205150000_reparto_costo_inicial_desempata_por_orden.sql — CAYLA V2 (2026-12-05; ADR-0521 act. c, ADR-0622, ADR-0614, ADR-0734 decisión 8)
-- El reparto por proveedor toma como «costo de antes de la primera compra» el de la primera fila del libro que LLEGÓ, no el de una cualquiera de las
-- que empatan en la hora. Es la misma regla que `20261205143000` le puso a `fn_costo_variante_al`.
--
-- EL PROBLEMA PRIMERO. `fn_proveedor_reparto_de` es lo que Compras ▸ Proveedores sabe de cada proveedor: lo que trajo, lo que se vendió y lo que
-- queda. Arma `costo_inicial`: por talla, el `costo_anterior` de la primera fila de `costo_historial`, que es el costo que la talla tenía antes de su
-- primera compra. Con él valúa la carga inicial (la fila «carga»: lo que la talla ya tenía antes de que el sistema anotara compras) y, si no hay otro
-- dato, una recepción. Elegía esa primera fila ordenando por `created_at` y, si empataban, por `id`, que es un uuid al azar. Pero `created_at` es la
-- hora en que EMPEZÓ la transacción: si la primera compra de una talla trae dos líneas (dos facturas), sus dos filas tienen la misma hora y decide
-- el uuid. Cuando gana la segunda, el «costo de antes» sale del medio de la compra. Ejemplo: la talla costaba 15; en la misma compra llegan 10 a 20
-- (queda en 20) y 10 a 30 (queda en 25). Si ganaba la segunda fila, la carga inicial de 20 prendas valía 400 en vez de 300.
--
-- DECIDÍ: la primera fila que LLEGÓ, `order by ch.variante_id, ch.orden` (la identidad que ADR-0614 agregó porque `created_at` no alcanza). Su
--   `costo_anterior` es el costo que la talla tenía antes de cualquier compra. Es la regla de `20261205143000` y de ADR-0734 (decisión 8).
-- DESCARTÉ: seguir ordenando por hora y desempatar por `orden` (`created_at, orden`). Arregla el empate dentro de una compra, pero no el cruce de
--   dos: la que empezó antes espera el candado de la talla (`fn_recalcular_costo_variante` la bloquea) y escribe DESPUÉS, con una hora anterior.
--   Su `costo_anterior` ya es lo que dejó la otra compra, y ordenando por hora sería «la primera».
-- SE ROMPE SI: alguien agrega al libro una fila con una hora anterior a las que ya están (una carga retroactiva): no sería la primera que llegó. Hoy
--   ningún camino lo hace: el libro solo agrega al final (ADR-0735, «El pasado»). Y si alguien vuelve a pegar `20261107202000`, que recrea la
--   función entera desde su texto, el arreglo se pierde sin aviso: hay que volver a pegar esta después.
--
-- CUÁNTO MUEVE (producción, solo lectura, 2026-12-05): de las 1,045 tallas con libro, en ninguna la primera fila por hora es distinta de la primera
-- que llegó, y ninguna empata en su primera hora. No cambia ninguna cifra del reparto. Cambia lo que venga: la próxima talla cuya primera compra
-- traiga dos líneas.
--
-- CONTRATO (Liskov)
--   PROMETE: lo mismo que antes, con el `costo_inicial` de cada talla igual al `costo_anterior` de la primera fila del libro que llegó.
--   NO HACE: no cambia la firma, ni la seguridad (security definer; nadie la ejecuta desde afuera), ni ninguna otra línea de la función.
--
-- POR QUÉ UN REEMPLAZO ANCLADO (ADR-0377): la función tiene casi 300 líneas y cambia una. El reemplazo se hace sobre la definición viva: no pisa nada
-- que alguien le haya agregado después, y se niega (excepción, nada aplicado) si el ancla no aparece exactamente una vez.
--
-- PRODUCCIÓN. Una sola parte, re-ejecutable (si el texto nuevo ya está, no hace nada). Sin tablas, políticas ni disparadores (ADR-0195 no aplica). El
-- cuerpo vivo es el de main (md5 `4c2f1fed6dc6bd74f4655d8b3bbeb353`, comprobado el 2026-12-05) y el ancla aparece una vez. La web no cambia: se pega
-- antes o después de publicar.
-- ANTES DE PEGAR (solo lectura):
--   select md5(prosrc) from pg_proc where oid = 'retail.fn_proveedor_reparto_de(uuid,timestamptz)'::regprocedure;
--     → 4c2f1fed6dc6bd74f4655d8b3bbeb353 (si da otro, alguien la cambió: no pegues y avisa).
-- VERIFICACIÓN (solo lectura, tras pegar):
--   select position('order by ch.variante_id, ch.orden' in prosrc) > 0 and position('ch.created_at, ch.id' in prosrc) = 0
--     from pg_proc where oid = 'retail.fn_proveedor_reparto_de(uuid,timestamptz)'::regprocedure;   → t
--   y la consulta de ANTES DE PEGAR → a4499b15e38c6fdef99df8eafffc1d88 (medido en una base con todas las migraciones; pegarla otra vez no la cambia).
-- CÓMO SE DESHACE: el mismo reemplazo al revés (el texto nuevo por `    order by ch.variante_id, ch.created_at, ch.id`) o volver a pegar
-- `20261107202000` entera.
-- ============================================================================

set lock_timeout = '3s';

-- Reemplaza `p_viejo` por `p_nuevo` en la función viva; `p_viejo` tiene que aparecer exactamente una vez. Si `p_nuevo` ya está, no hace nada.
create or replace function pg_temp.reemplazar_anclado(p_firma text, p_viejo text, p_nuevo text)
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
    raise exception '% cambió desde que se escribió esta migración: el ancla aparece % veces (se esperaba 1). Regenera el reemplazo desde su definición real.',
      p_firma, v_n;
  end if;
  execute replace(v_def, p_viejo, p_nuevo);
end;
$f$;

-- El costo de antes de la primera compra de cada talla: la primera fila que LLEGÓ, no la de hora más temprana.
select pg_temp.reemplazar_anclado(
  'retail.fn_proveedor_reparto_de(uuid,timestamptz)',
  $v$    order by ch.variante_id, ch.created_at, ch.id$v$,
  $v$    -- 20261205150000: la primera fila que LLEGÓ (`orden`). `created_at` es la hora en que empezó la transacción y empata entre las líneas de una compra.
    order by ch.variante_id, ch.orden$v$
);

reset lock_timeout;
