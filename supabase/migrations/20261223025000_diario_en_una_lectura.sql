-- ============================================================================
-- 20261223025000 — El libro diario pedido en UNA lectura (ADR-0761; hallazgo H9 del informe de rendimiento del 2026-12-22)
--
-- EL PROBLEMA PRIMERO. La web lee `fn_diario` en dos lugares: «De dónde sale» de una cifra del estado de resultados y el libro diario del
-- contador. PostgREST corta cualquier respuesta en 1.000 filas, así que la web lo pide por páginas (`leerRpcPorPaginas`), de a tres a la vez,
-- y CADA página vuelve a calcular la función entera: la base arma el diario del mes, lo ordena y devuelve mil filas; para las mil siguientes,
-- lo arma de nuevo. Un mes de producción tiene unas 5.400 líneas: seis cálculos del diario para una sola lectura, tres a la vez contra dos
-- núcleos. Medido en una copia con un año de datos (el mes en curso tiene 39.651 líneas): UNA página cuesta 158.900 bloques, lo
-- mismo que el diario entero, y hacen falta 40.
--
-- LO QUE CAMBIA. Una puerta nueva, `fn_diario_entero(desde, hasta, sede)`: llama UNA vez a `fn_diario` y devuelve todas sus líneas en un
-- solo valor `json` (un arreglo), que PostgREST no corta. Son las mismas filas, con las mismas columnas y en el mismo orden con que hoy las
-- pagina la web (`ORDEN_DIARIO`: fecha, asiento, cuenta, debe, haber, origen, regla, sede, glosa). `fn_diario` no se toca: la siguen usando
-- el estado de resultados, el balance y la web publicada.
--
-- DECIDÍ que la puerta sea un envoltorio de `fn_diario` y no una copia: los permisos (quién ve qué sede, la planilla solo para quien la ve en
--   Dynamic), los meses cerrados y la foto del diario los resuelve `fn_diario`, una sola vez, y aquí no se repite nada de eso.
-- DECIDÍ un objeto por línea, con las columnas por su nombre (como la fila que devuelve PostgREST): la web lo lee con el mismo
--   `leerLineaDiario` de siempre. DESCARTÉ un arreglo por posiciones (pesa un tercio): habría dos formas de leer una línea del diario.
-- DECIDÍ `json` y no `jsonb`: aquí solo se arma y se manda. Con 39.651 líneas, 0,83 a 0,90 s contra 1,01 a 1,16 s, y pesa 6 % menos.
-- DESCARTÉ un tope de líneas o de días. El libro del contador pide un mes y «De dónde sale», el período que se mira (casi siempre un mes, a veces
--   desde que Finanzas cuenta). Cada línea pesa 314 bytes: un mes de hoy son 1,7 MB y un año, unos 20 MB, que viajan comprimidos a menos de una
--   décima parte; son los mismos bytes que ya bajaban por páginas. Un tope convertiría una lectura lenta en un error antes de tiempo, y el corte
--   de 8 s ya hace de freno. Si un período largo empieza a pesar, lo que toca es pedir solo las cuentas de la cifra (un argumento más).
-- SE ROMPE SI alguien cambia las columnas de `fn_diario`: la puerta las devuelve tal cual, así que la web las vería cambiar igual que hoy.
--
-- CÓMO SE PEGA. Una sola parte: una función nueva con sus permisos (los de `fn_diario`: la llama quien tiene sesión; ni `anon` ni nadie de
-- afuera). Sin tablas, sin políticas. Se puede pegar dos veces. ORDEN: antes o después de publicar la web; la web nueva pregunta por esta
-- puerta y, si la base todavía no la tiene, lee por páginas como hoy.
-- ============================================================================
set search_path = retail, public, extensions;
set lock_timeout = '3s';

create or replace function retail.fn_diario_entero(p_desde date, p_hasta date, p_ubicacion_id uuid default null)
returns json
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  -- El orden es el de `ORDEN_DIARIO` de la web (`apps/web/lib/resultados-reglas.ts`): todas las columnas que distinguen una línea de otra.
  select coalesce(json_agg(d order by d.fecha, d.asiento, d.cuenta, d.debe, d.haber, d.origen_id, d.regla, d.ubicacion_id, d.glosa), '[]'::json)
    from retail.fn_diario(p_desde, p_hasta, p_ubicacion_id) d;
$$;

comment on function retail.fn_diario_entero(date, date, uuid) is
  'ADR-0761: el libro diario de un rango en UNA lectura (un arreglo json que PostgREST no corta en 1.000 filas). Las mismas filas de fn_diario, con sus permisos, en el orden con que la web las paginaba.';

revoke all on function retail.fn_diario_entero(date, date, uuid) from public, anon;
grant execute on function retail.fn_diario_entero(date, date, uuid) to authenticated;

do $comprobar$
begin
  if not has_function_privilege('authenticated', 'retail.fn_diario_entero(date, date, uuid)', 'execute')
     or has_function_privilege('anon', 'retail.fn_diario_entero(date, date, uuid)', 'execute') then
    raise exception '20261223025000: fn_diario_entero no quedó con los permisos de fn_diario.';
  end if;
end
$comprobar$;

reset lock_timeout;
select '20261223025000 · QUEDÓ BIEN: el libro diario se puede pedir en una sola lectura (fn_diario_entero)' as resultado;
