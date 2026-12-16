-- ============================================================================
-- 20261215211000 — Cambiar varias prendas en una tanda con una sola cuenta · PARTE 1 de 3: la columna (ADR-0747)
--
-- EL PROBLEMA. Un cliente que trae VARIAS prendas de una misma boleta y se lleva otras no podía cambiarlas juntas: cada prenda era un cambio
--   aparte, con su diferencia que cobrar o devolver, su nota de crédito y su comprobante nuevo. Felipe pidió (2026-12-15) UNA sola cuenta: la
--   diferencia de toda la tanda se cobra o se devuelve una vez, y sale un comprobante nuevo y una nota de crédito.
--
-- LO QUE HACE ESTA PARTE (solo esquema; las funciones van en la parte 2 y el vigía en la 3):
--   `cambios.tanda_id`: en cada cambio de una tanda que NO es el primero, el id del primero. El primero (y todo cambio de una sola prenda)
--   lo deja en null. La tanda es el grupo `coalesce(tanda_id, id)`: nadie que lea `cambios` fila por fila tiene que aprender nada, porque cada
--   prenda que se trae queda como un cambio de los de siempre (su entrada, sus salidas, su diferencia).
--
-- CÓMO SE PEGA. Una sola ejecución, ANTES de la parte 2. Idempotente. `lock_timeout` 3 s: agregar la columna con su llave toma un candado
--   breve sobre `cambios` (una tabla chica); si choca con un cambio en curso, se vuelve a pegar igual. Sin políticas ni disparadores (ADR-0195).
-- ============================================================================

set lock_timeout = '3s';

alter table retail.cambios add column if not exists tanda_id uuid references retail.cambios(id);

comment on column retail.cambios.tanda_id is
  'ADR-0747: en el 2.º cambio de una tanda en adelante, el id del 1.º (el que lleva el token, la diferencia del conjunto en sus documentos y su nota de crédito). Null en el 1.º y en todo cambio de una sola prenda.';

create index if not exists cambios_tanda_idx on retail.cambios (tanda_id) where tanda_id is not null;

select '20261215211000 · QUEDÓ BIEN: cambios.tanda_id (cambio por varias prendas que trae, ADR-0747)' as resultado
 where exists (select 1 from information_schema.columns where table_schema = 'retail' and table_name = 'cambios' and column_name = 'tanda_id');
