-- ============================================================================
-- 20261205143000_costo_al_instante_desempata_por_orden.sql — CAYLA V2 (2026-12-05; ADR-0067, ADR-0614, ADR-0734 decisión 8)
-- El costo de una prenda en un instante toma la última fila del libro que LLEGÓ, no una cualquiera de las que empatan en la hora
-- (ADR-0734, «Dos costos: el Taller y la tienda», está en revisión en la rama `claude/business-units-empresa-40d327`; su decisión 8 es la
-- misma regla para el costo del Taller y llama a esta función sin redefinirla.)
--
-- EL PROBLEMA PRIMERO. `fn_costo_variante_al` es el costo de una talla en un instante: con él se valúan el Balance a una fecha y las líneas
-- del diario que no guardan su costo (mermas, sobrantes, cambios, pérdidas). Tomaba la última fila de `costo_historial` hasta ese instante
-- ordenando SOLO por `created_at`. Pero `created_at` es la hora en que EMPEZÓ la transacción (`now()`): una compra que trae dos líneas de la
-- misma talla (dos facturas) escribe dos filas con la misma hora, y Postgres devolvía cualquiera de las dos; en la práctica, la primera.
-- Ejemplo: había 0 prendas a 15; en la misma compra llegan 10 a 20 y 10 a 30. El costo quedó en 25 (`variantes.costo`), pero la función decía
-- 20 a esa hora, y 20 en vez de 15 un instante antes.
--
-- DECIDÍ: «la última fila» es la última que LLEGÓ: entre las filas con hora hasta el instante, la de mayor `orden` (la identidad que ADR-0614
--   agregó porque `created_at` no alcanza); antes de la primera, el `costo_anterior` de la primera que llegó después. Es la regla de ADR-0734
--   (decisión 8) para el costo del Taller (`fn_costo_en_al`) y el orden en que ya leen el libro `fn_costo_historial_efectivo` y el costo
--   dudoso. Así, a la hora de ahora, la función dice lo mismo que `variantes.costo` siempre que el costo se haya movido por el libro. Hoy no
--   lo cumplen 8 tallas (las de tandas deshechas sin su fila, ADR-0735), y no lo cumplirá una corrección de ADR-0515: vive en
--   `costo_correcciones`, que esta función no lee (pendiente de la auditoría del 2026-12-04; hoy hay 0 correcciones).
-- DESCARTÉ: ordenar por `created_at` y desempatar por `orden` (`order by created_at desc, orden desc`). Arregla el empate dentro de UNA
--   transacción, pero no el cruce de dos: la que empezó antes espera el candado de la talla (`fn_recalcular_costo_variante` la bloquea) y
--   escribe DESPUÉS, sobre lo que dejó la otra, con una hora anterior. Ordenando por hora, la función tomaría la fila que quedó vieja: no
--   coincidiría con `variantes.costo` ni con `fn_costo_en_al`. Es lo que ADR-0734 descartó, con el mismo argumento.
-- SE ROMPE SI: (1) una transacción empieza antes de un corte y escribe su fila después: a una hora entre las dos, el costo ya incluye la compra
--   que escribió primero (igual en `fn_costo_en_al`; ADR-0734 lo anota). (2) Alguien agrega al libro una fila con una hora anterior a filas que
--   ya existen (una carga retroactiva): contaría como la última. Hoy ningún camino lo hace: los dos que escriben el libro
--   (`fn_recalcular_costo_variante`, `fn_revertir_costo_del_cierre`) usan `now()`, y el libro solo agrega al final (ADR-0735, «El pasado»).
--
-- CUÁNTO MUEVE (producción, solo lectura, 2026-12-05): 1,380 filas en el libro, 1,045 tallas, como mucho 6 filas por talla; 0 empates de hora
-- en una misma talla y 0 pares donde `orden` contradiga a `created_at` (de 335). Con esos datos la regla nueva y la vieja eligen la misma fila
-- para cualquier instante: no cambia ninguna cifra pasada, no hay meses cerrados y las fotos del diario (octubre y noviembre, ADR-0633) siguen
-- valiendo. Cambia lo que venga: la próxima compra con dos líneas de la misma talla.
--
-- CONTRATO (Liskov)
--   PROMETE: el costo de la talla en ese instante: el `costo_resultante` de la última fila que llegó con hora hasta ese instante; si no hay
--            ninguna, el `costo_anterior` de la primera que llegó después; sin libro, `variantes.costo`; si la talla no existe, 0.
--   ASUME:   que el libro solo crece al final (`orden` es una identidad y `fn_costo_historial_inmutable` impide editar o borrar).
--   NO HACE: no cambia la firma, ni quién la llama (solo el dueño: corre dentro de funciones del sistema), ni el lenguaje (sigue `sql stable`).
--
-- PRODUCCIÓN. Una sola parte, re-ejecutable: una función (`create or replace`) y su comentario. Sin tablas, políticas ni disparadores (ADR-0195
-- no aplica). No tiene parches vivos: el cuerpo de producción es el de `20260925130000` (md5 `bb1a7e4ae09503dc77195870fc1c2191`, comprobado
-- el 2026-12-05) y ninguna migración la parcha por ancla. La web no la llama: se pega antes o después de publicar.
-- ANTES DE PEGAR (solo lectura):
--   select md5(prosrc) from pg_proc where oid = 'retail.fn_costo_variante_al(uuid,timestamptz)'::regprocedure;
--     → bb1a7e4ae09503dc77195870fc1c2191 (si da otro, alguien la cambió: no pegues y avisa).
-- VERIFICACIÓN (solo lectura, tras pegar):
--   select position('order by h.orden desc' in prosrc) > 0 and position('order by h.created_at' in prosrc) = 0
--     from pg_proc where oid = 'retail.fn_costo_variante_al(uuid,timestamptz)'::regprocedure;   → t
--   y la consulta de ANTES DE PEGAR → 62a3cc6007065c3ae5b050010a7dc405 (medido en una base con todas las migraciones).
-- CÓMO SE DESHACE: volver a pegar la definición de `20260925130000_finanzas_diario_y_estado_de_resultados.sql` (`fn_costo_variante_al`, sola).
-- ============================================================================

set lock_timeout = '3s';

create or replace function retail.fn_costo_variante_al(p_variante_id uuid, p_instante timestamptz)
returns numeric language sql stable set search_path = retail, public, extensions as $$
  select coalesce(
    (select h.costo_resultante from retail.costo_historial h
      where h.variante_id = p_variante_id and h.created_at <= p_instante order by h.orden desc limit 1),
    (select h.costo_anterior from retail.costo_historial h
      where h.variante_id = p_variante_id and h.created_at > p_instante order by h.orden asc limit 1),
    (select v.costo from retail.variantes v where v.id = p_variante_id),
    0);
$$;
comment on function retail.fn_costo_variante_al(uuid, timestamptz) is
  'ADR-0067: el costo de una talla en un instante. La última fila de costo_historial que LLEGÓ (mayor orden) con hora hasta ese instante; si no hay, el costo_anterior de la primera que llegó después; sin libro, variantes.costo; si no existe, 0. created_at es la hora en que empezó la transacción y no desempata (20261205143000; la regla de ADR-0734, decisión 8).';
revoke all on function retail.fn_costo_variante_al(uuid, timestamptz) from public, anon, authenticated;

reset lock_timeout;
