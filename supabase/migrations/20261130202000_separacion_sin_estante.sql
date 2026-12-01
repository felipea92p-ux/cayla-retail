-- Apartados sin estante numerado (ADR-0726, Felipe 2026-11-30). Deshace la asignación de 20260927110000 (ADR-0236).
--
-- EL PROBLEMA. Cada apartado nuevo recibía un número «A-01, A-02…» que el sistema inventaba: el más bajo libre de su
-- tienda. Ninguna tienda tiene lugares marcados con esos números, así que el rótulo no ayudaba a encontrar la prenda y
-- hacía creer que existía un estante configurado en alguna parte.
--
-- LA DECISIÓN. El disparador `separaciones_estante` se apaga: los apartados nuevos nacen sin estante. La pantalla ya no
-- lo muestra. No se borra nada: la columna `separaciones.estante` queda con lo que ya tenía (historia de los apartados
-- de antes) y `buscar_separaciones` la sigue devolviendo; nadie la lee.
--
-- PRODUCCIÓN. Una sola sentencia: `alter table … disable trigger` (no toma las tablas de auth/storage como `drop trigger`;
-- ver `scripts/migraciones/sin-drop-trigger.mjs`). Sin políticas. Una sola parte. Idempotente: apagar un disparador ya
-- apagado no falla. Se deshace con `alter table retail.separaciones enable trigger separaciones_estante;`.

set lock_timeout = '3s';
set search_path = retail, public, extensions;

alter table retail.separaciones disable trigger separaciones_estante;
