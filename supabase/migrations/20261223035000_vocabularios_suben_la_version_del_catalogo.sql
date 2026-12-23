-- ============================================================================
-- 20261223035000_vocabularios_suben_la_version_del_catalogo.sql — CAYLA V2 (ADR-0765; sigue a 20260923184300)
--
-- EL PROBLEMA (medido en producción el 2026-12-22, informe de rendimiento, hallazgo H5). Cada pantalla del ERP le hace entre 26 y 42
-- consultas a una base de 2 núcleos, y varias son siempre las mismas listas: las sedes (26 lugares del código las leen), las familias
-- (16), los proveedores (14), los tejidos (9), los patrones (8), las sububicaciones y las tallas de cada categoría. No pesan (`categorias`,
-- 52 filas, tarda 0,6 ms sola), pero cada una ocupa una conexión y un turno de núcleo: en producción su media es de 34 ms, casi todo espera.
-- En 40 días se escribieron: `ubicaciones` 0 veces, `familias` 0, `sububicaciones` 0, `patrones` 0, `tejidos` 4 y `proveedores` 32.
--
-- LO QUE HACE. La web guarda esas listas entre visitas con la misma llave del catálogo (`retail.catalogo_version`, que la base sube
-- en cada escritura; `apps/web/lib/vocabularios.ts`). Para eso, escribir en una de estas tablas tiene que subir esa versión: se les pone
-- el MISMO disparador por sentencia que ya tienen `categorias`, `colores`, `tallas` y `marcas` (`fn_catalogo_cambio`). Así una sede, una
-- familia o un proveedor nuevo se ve en la petición siguiente, lo haya creado la pantalla, una función, el SQL Editor o Dynamic.
--
-- DECIDÍ sumar estas siete porque cumplen las dos condiciones:
--   1. Se escriben poco (las cifras de arriba; `categoria_tallas` solo la escribe `actualizar_categoria_ejes`, la pantalla de Categorías
--      y el alta de un producto, que ya sube la versión por `productos`).
--   2. Ningún flujo de venta, stock o caja las escribe. Se buscó en el cuerpo de todas las funciones de `retail` y `public` quién hace
--      insert, update, delete o truncate sobre cada una (y en la web quién las escribe directo). Solo las tocan pantallas de
--      configuración y de catálogo:
--        · ubicaciones: fijar_cierre_carga_inicial, guardar_hora_cierre_tienda, guardar_metas_tienda, guardar_whatsapp_tienda.
--        · familias: Catálogo ▸ Familias (`/api/productos/familias`).
--        · sububicaciones: definir_lugar_danadas y, una sola vez por Taller, fn_cuarentena_del_taller (busca antes de crear).
--        · proveedores: registrar_proveedor y sus hermanas (de recepción, de orden, de gasto: buscan antes de crear),
--          actualizar_proveedor, cambiar_tipo_proveedor, desactivar_proveedor, reactivar_proveedor, guardar_cuentas_proveedor.
--        · tejidos y patrones: Catálogo ▸ Atributos (`/api/productos/tejidos`, `/patrones`) y marcar_tejido_que_se_nota.
--        · categoria_tallas: actualizar_categoria_ejes.
--      Importa porque el disparador es por SENTENCIA: sube la versión aunque la sentencia no toque ninguna fila, y cada subida
--      refresca las pantallas abiertas (`<PreciosEnVivo />`). Una tabla que una venta escribiera no puede llevarlo.
--
-- DESCARTÉ
--   · `etiquetas`, `temporadas` y `empresas`: ningún lector de `vocabularios.ts` las usa (las etiquetas se leen con sus categorías y
--     su vigencia, las temporadas y las empresas por funciones propias). Un disparador sin lector solo suma subidas de versión.
--     Además `empresas` la escribe la tarea de cada madrugada (`fn_aplicar_bajas_de_aliadas`) mientras una baja siga detenida:
--     subiría la versión todos los días con el mismo aviso.
--   · `categoria_tejidos` y `categoria_patrones`: hoy ningún lector las guarda. El día que `getEjesPorCategoria` salga de la copia
--     se suman igual (las escribe la misma función que `categoria_tallas`).
--   · Un contador aparte para los vocabularios: sería otra pregunta a la base en cada pantalla. La versión del catálogo ya se pregunta.
--
-- SE ROMPE SI
--   · Una función de venta, stock o caja empieza a escribir una de estas tablas (aunque sea un `update` que no cambia nada): subiría
--     la versión en cada venta y todas las pantallas abiertas se refrescarían. `pnpm pruebas:vocabularios-version` lo vigila.
--   · La web se publica ANTES de pegar esto: las listas quedarían guardadas con una versión que estas tablas todavía no suben, y un
--     cambio se vería recién con la siguiente escritura del catálogo (o en una hora). Por eso esta migración va primero.
--   · Alguien cambia la política de lectura de una de estas tablas para que dependa de la cuenta o de la sede: la copia se comparte
--     entre todas las cuentas con acceso a Retail, así que esa tabla ya no podría guardarse. La misma prueba lo vigila.
--
-- Con `create or replace trigger`, nunca `drop trigger` (`.claude/rules/sql-produccion.md`, «Políticas y deadlocks»). Se puede pegar
-- dos veces. Una sola parte, sin políticas ni funciones nuevas. No cambia ninguna respuesta: solo hace que la versión suba más.
-- Prueba: `node scripts/pruebas/vocabularios_version.mjs`.
-- ============================================================================

set lock_timeout = '3s';
set search_path = retail, public, extensions;

create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.ubicaciones
  for each statement execute function retail.fn_catalogo_cambio();

create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.familias
  for each statement execute function retail.fn_catalogo_cambio();

create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.sububicaciones
  for each statement execute function retail.fn_catalogo_cambio();

create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.proveedores
  for each statement execute function retail.fn_catalogo_cambio();

create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.tejidos
  for each statement execute function retail.fn_catalogo_cambio();

create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.patrones
  for each statement execute function retail.fn_catalogo_cambio();

create or replace trigger catalogo_version_cambio
  after insert or update or delete or truncate on retail.categoria_tallas
  for each statement execute function retail.fn_catalogo_cambio();
