-- ============================================================================
-- 20261128225000 — «¿En qué tienda trabajas?»: la sede de partida de quien inició sesión, sin la tienda de relleno
--                  (ADR-0720, actualización 2026-11-28: el aviso de sede al apartar)
--
-- EL PROBLEMA. El 28/10 una líder de Arequipa apartó una prenda con Trujillo elegido en la cabecera (APT-TRU-0007, corregido el
-- 2026-11-28: docs/datos/correcciones/2026-11-28-apt-tru-0007-de-arequipa.sql). Felipe pidió que Apartar pregunte «¿Estás en Tienda TRU?»
-- cuando la tienda elegida no es la de quien aparta. Para eso la web tiene que saber en qué tienda TRABAJA esa persona, y no lo sabe:
--   · `fn_persona_actual_resumen()` (la que lee el marco) le da a un líder sin sede de partida la PRIMERA tienda de la lista como relleno,
--     para que el ERP abra en algún lado. Con ese dato, el aviso le preguntaría «¿Estás en Tienda AQP?» al Admin en cualquier tienda que
--     no fuera Trujillo, y no le preguntaría nada a quien de verdad trabaja en Trujillo y aparta en otra.
--   · `fn_ubicacion_de_partida(persona)` tiene la regla de verdad (la sede asignada en retail o, a un líder, la tienda de su sede de
--     Dynamic), pero es interna: `authenticated` no la ejecuta.
--   · `retail.colaboradores` no la lee cualquier líder (su política pide `fn_puede_gestionar_colaboradores()`).
--
-- ANALOGÍA CAYLA. Para saber si una vendedora está en su tienda, no basta con mirar en qué tienda abrió la caja: hay que mirar en qué
-- tienda está su contrato. Esta función es esa ficha de contrato, de solo lectura y solo la propia.
--
-- CONTRATO
--   PROMETE: `retail.fn_mi_sede_de_partida()` devuelve la sede de partida de la persona de la sesión (la misma regla de
--            `fn_ubicacion_de_partida`, sin copiarla) o `null` si no tiene una: un líder sin sede, una terminal (no es una persona) o
--            una sesión sin persona. Nunca la tienda de relleno.
--   ASUME:   `fn_mi_persona_id()` es la persona de la sesión (null en una terminal) y `fn_ubicacion_de_partida` es la regla de la sede.
--   FALLA:   no lanza: si no hay persona o no tiene sede, `null`.
--   NO HACE: no cambia `fn_persona_actual_resumen` (el marco la sigue usando para abrir en alguna tienda) ni da acceso a otra persona.
--
-- DECIDÍ una función propia y no una clave más en `fn_mi_sesion()`: esa corre en CADA pantalla del ERP (ADR-0657) y el dato solo lo
--        necesita Apartar; si esta falla, Apartar no pregunta y todo lo demás sigue igual (principio 9).
-- SE ROMPE SI alguien cambia `fn_ubicacion_de_partida`: esta la sigue sola, que es lo que se busca. `pnpm pruebas:mi-sesion` prueba
--        el líder sin sede (null aunque el resumen le dé una tienda), la terminal y el líder con sede.
--
-- CÓMO SE PEGA. Una sola parte, solo una función de lectura (`create or replace`) y sus permisos: sin tablas, sin políticas, sin datos.
-- Pegarla dos veces no cambia nada. Mientras no esté, Apartar no pregunta (la web lee el error como «no se sabe»).
-- ============================================================================

set search_path = retail, public, extensions;

create or replace function retail.fn_mi_sede_de_partida()
returns uuid
language sql
stable
security definer
set search_path = retail, public, extensions
as $$
  select retail.fn_ubicacion_de_partida(retail.fn_mi_persona_id());
$$;

comment on function retail.fn_mi_sede_de_partida() is
  'La sede donde trabaja la persona de la sesión (fn_ubicacion_de_partida), o null si no tiene una (líder sin sede, terminal, sin persona). '
  'A diferencia de fn_persona_actual_resumen, nunca la tienda de relleno. La usa Apartar para preguntar «¿Estás en …?» (ADR-0720, act. 2026-11-28).';

revoke all on function retail.fn_mi_sede_de_partida() from public, anon;
grant execute on function retail.fn_mi_sede_de_partida() to authenticated;
