# ADR-0067 — El costo de una variante pasa de "último recibido" a promedio ponderado

**Numeración:** nació como ADR-0063 en esta rama; al fusionar con `main` ese número ya lo
tenía "Vuelve la venta sin red" (0063-vuelve-la-venta-sin-red-cola-offline-adaptada-a-v2.md,
de la fusión de 5 sesiones de Venta). Se renumera a 0067, el primero libre tras 0066.

**Fecha:** 2026-09-16
**Estado:** Aplicado en local Y en producción (`20260916090000_costo_promedio_ponderado.sql`,
aplicada contra `cayla-dynamic` vía MCP de Supabase con autorización explícita de Felipe,
verificada contra `pg_proc`/`information_schema` en producción tras aplicar).
**Afecta:** tabla nueva `retail.costo_historial`, función nueva
`retail.fn_recalcular_costo_variante` (llamada por las tres funciones que ya escribían
`variantes.costo`: `recibir_lote`, `recibir_compras`, `cerrar_produccion` — las tres
`drop`+`create` para reordenar su cuerpo, mismo comportamiento salvo el costeo), función
nueva de lectura `retail.fn_costo_historial`, y una rama nueva en el trigger de
`retail.fn_registrar_cambio_producto` (ADR-0059) para que el cambio de costo se sume al
historial de producto que ya existe. **Ninguna tabla existente cambia de forma.**

## Contexto

D-45 (`docs/datos/DECISIONES-2026-09-12.md:229-232`) quedó abierta el 12-sep: el costo de
una variante se sobre-escribía con el último valor recibido, sin promediar. Posición de
Felipe en ese momento: *"es un tema contable, existen métodos, no sé si es necesario ese
nivel de detalle ahora"*. El 16-sep, al elegir piezas inspiradas en una comparación contra
NetSuite, Felipe decidió cerrarla: promedio ponderado, aplicado igual a compras y a
cierres de producción del Taller — con el requisito explícito de poder **identificar y
reconocer qué operación causó cada cambio de costo**, no solo el número final.

Auditoría antes de tocar nada: tres funciones distintas escriben `variantes.costo` hoy
(`recibir_lote`, `recibir_compras`, `cerrar_produccion` — este último no estaba en el
radar inicial, encontrado al grepear cada `set costo =` del repo), las tres con el mismo
patrón de sobre-escritura ciega, sin leer costo ni stock previos.

## Decisión

1. **Una sola función calcula el promedio, las tres funciones de escritura la llaman.**
   `fn_recalcular_costo_variante(variante_id, cantidad_nueva, costo_unitario_nuevo,
   origen, movimiento_id)` centraliza `costo_nuevo = ((stock_previo × costo_anterior) +
   (cantidad_nueva × costo_unitario_nuevo)) / (stock_previo + cantidad_nueva)`, con
   `costo_unitario_nuevo` directo cuando `stock_previo = 0` (variante nueva o agotada,
   evita dividir por cero). Antes la misma sobre-escritura vivía copiada tres veces.
2. **Se llama ANTES de `fn_aplicar_movimiento`, no después.** El `insert into movimientos`
   no toca `stock` — solo `fn_aplicar_movimiento` lo hace. Llamar la función de costo
   antes de esa línea captura el stock previo sin la cantidad nueva ya sumada; llamarla
   después habría contado la cantidad nueva dos veces en el promedio.
3. **`costo_historial` es un ledger append-only nuevo, espejo de `movimientos` para el
   costo** — mismo trigger de inmutabilidad que ya usa `historial_producto_cambios`
   (reusado, no duplicado). Guarda los 4 insumos de la fórmula por fila
   (`stock_previo`, `costo_anterior`, `cantidad_nueva`, `costo_unitario_nuevo`,
   `costo_resultante`), `origen` (`compra`/`produccion`, acotado) y `movimiento_id` — una
   sola FK, no una FK polimórfica propia con columnas `lote_id`/`compra_id`/
   `produccion_id`: `movimientos` ya resuelve "qué proceso exacto" (tiene esas tres
   columnas), duplicarlas en `costo_historial` sería la misma pregunta resuelta dos veces.
4. **El cambio de costo TAMBIÉN se suma al trigger de `historial_producto_cambios`
   (ADR-0059).** Ese trigger ya anticipaba esto en su propio comentario: *"si mañana se
   quiere auditar otro campo, se agrega al if/elsif a propósito"*. Con una línea (`if
   new.costo is distinct from old.costo then ...`), el cambio simple (de X a Y, cuándo,
   quién) se ve gratis en `/productos/[id]/historial` — sin pantalla nueva. `costo_historial`
   resuelve la pregunta más rica ("por qué, con qué lote/factura/corrida exacta") que ese
   ledger genérico, con solo `valor_anterior`/`valor_nuevo` en texto, no puede cargar sin
   ensuciarse para sus otros dos usos (precio, categoría).
5. **`fn_recalcular_costo_variante` revoca EXECUTE de `public` Y de `authenticated` por
   separado.** A diferencia de `fn_aplicar_movimiento` (repite un delta que ya está en una
   fila real de `movimientos`), esta función acepta un costo arbitrario sin chequear
   ubicación — ejecutable directo, cualquier colaborador podría destrozar el costo global
   de cualquier variante desde la consola del navegador.

## Alternativas descartadas

- **FK polimórfica propia en `costo_historial`** (columnas `lote_id`/`compra_id`/
  `produccion_id`, como el patrón de `movimientos`). Descartada: dos tablas resolviendo la
  misma pregunta ("qué proceso originó esto") de dos formas distintas — el error que este
  proyecto evita a propósito (Integridad Conceptual). `costo_historial` solo necesita
  `movimiento_id`; un join a `movimientos` resuelve el resto.
- **Agregar columnas de costo directo a `historial_producto_cambios`** en vez de una tabla
  aparte. Descartada: dejaría esa tabla con columnas siempre `null` para sus otros dos usos
  (categoría, precio) — el mismo antipatrón de la alternativa anterior, en la otra
  dirección.
- **Revocar EXECUTE solo de `authenticated`.** Insuficiente, encontrado probando en local:
  Postgres otorga EXECUTE a `PUBLIC` automáticamente al crear una función, y por separado
  `0005_grants.sql` tiene `alter default privileges in schema retail grant execute on
  functions to authenticated` — dos fuentes de permiso distintas, hace falta revocar de
  las dos.

## Consecuencias

- El costo de lo ya vendido con el costo viejo **no se recalcula hacia atrás** — el
  promedio ponderado corre desde que esta migración se aplica, hacia adelante.
- `docs/BACKLOG.md:1477-1478` (V1, sobre `finanzas.ts`, ya borrado) ya anotaba que "el
  costo de lo vendido usa el costo VIGENTE, no el del día de la venta — si algún día se
  mueven, distorsiona el histórico". Con el costo moviéndose por cada recepción/cierre a
  partir de ahora (antes era estable), ese riesgo pasa de teórico a real. `costo_historial`
  no lo resuelve solo, pero es la pieza que un reporte futuro necesitaría para reconstruir
  "cuál era el costo el día X" — subir prioridad en BACKLOG cuando se retome.
- **Se rompe si** alguien agrega un cuarto camino de escritura a `variantes.costo` sin
  pasar por `fn_recalcular_costo_variante` — volvería a la sobre-escritura ciega para ese
  camino específico, sin que el resto del sistema se entere.
- No decide el método de costeo del Taller de forma distinta a compras (D-31) — ambos
  entran al mismo promedio. Si algún día se necesita separarlos (ej. para margen por canal
  de abastecimiento), es un cambio de `origen` en la llamada, no de esquema.

## Actualización 2026-12-04 (ADR-0735)

La auditoría de quién escribe `variantes.costo` (felipea92p-ux/cayla-retail#2097) encontró cuatro cosas que este ADR no decía:

1. Las funciones que calculan el costo por esta vía son **cinco**, no tres: `recibir_lote`, `recibir_compras`, `recibir_envio`,
   `fn_recepcion_entrar` y `cerrar_produccion`.
2. `fn_costo_historial` se retiró el 2026-10-28 (`20261028003000_retirar_funciones_sin_llamador.sql`). Hoy el libro se lee con
   `fn_costo_historial_efectivo` (con las correcciones de ADR-0515 aplicadas) y el costo a una fecha, con `fn_costo_variante_al`.
3. **El invariante**, como lo dice el comentario de la tabla: `variantes.costo` es la caché del último `costo_resultante` del libro.
   Fuera de `fn_recalcular_costo_variante` lo cambian solo caminos con su propio rastro: deshacer un cierre del Taller
   (`fn_revertir_costo_del_cierre`, ADR-0614), corregir la última compra (`costo_correcciones`, ADR-0515) y, solo en tallas sin
   compras, el costo declarado a mano (ADR-0668 A3).
4. **El «cuarto camino» que el último punto de «Consecuencias» temía existió:** `corregir_salida` (deshacer una tanda de «Llevar al
   stock», 2026-11-04) devolvía el costo con un `update` propio y sin fila. Desde ADR-0735 lo devuelve por la misma puerta que el cierre
   del Taller (`fn_revertir_costo_de_entrada`): deja una fila `reversion` en el libro y se niega si el costo ya se mezcló con otra
   compra u otra tanda. Las tandas que se deshicieron antes de ese cambio no tienen su fila: se miden aparte (ADR-0735, «El pasado»).

## Actualización 2026-12-07 (ADR-0734)

Desde ADR-0734 una prenda tiene **dos costos**, no uno:

1. **El de tienda** sigue en `variantes.costo`, con el invariante de arriba: es la caché del último `costo_resultante` de `costo_historial`.
   Promedia solo lo que entra a una tienda, con lo que hay fuera de los talleres.
2. **El del Taller** vive en su propio libro, `costo_taller_historial`, que solo agrega filas. El de hoy es su última fila en cada Taller
   (`costo_taller_hoy`, `fn_costo_taller`); sin filas, la prenda vale en el Taller su costo de tienda. Lo que valoriza una sede pregunta
   `fn_costo_en` (hoy) o `fn_costo_en_al` (a una fecha).
3. `fn_recalcular_costo_variante` promedia al costo de la sede donde entra la prenda. Una entrada al Taller deja su fila en los dos libros, y el
   costo de tienda solo la sigue si fuera de los talleres no queda ninguna.
4. Devolver el costo de una entrada (deshacer un cierre o una tanda) sigue pasando por la puerta de ADR-0735, `fn_revertir_costo_de_entrada`. Desde
   `20261207234000` devuelve el costo de la sede donde entró.
5. Una caja que cruza entre el Taller y una tienda se promedia al entrar con lo que costaba al salir (`fn_costo_cruza_al_entrar`, origen
   `traslado`).
