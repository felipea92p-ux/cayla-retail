# ADR-0726 — Apartados sin estante numerado

**Fecha:** 2026-11-30. **Estado:** aceptado; migración pegada en producción el 2026-11-30 (`apply_migration`, disparador en `D`). Rama `claude/apartar-estantes-origen-7efa11`. Migración
`supabase/migrations/20261130202000_separacion_sin_estante.sql`. Deshace el paso 3 de ADR-0236.

## Contexto

Desde ADR-0236 (paso 3), cada apartado nuevo recibía un lugar «A-01, A-02…»: el número más bajo libre de su tienda, puesto por el
disparador `separaciones_estante`. No salía de ninguna lista de estantes: el sistema lo inventaba. Ninguna tienda tiene lugares
marcados con esos números, así que el rótulo no ayudaba a encontrar la prenda y hacía creer que había un estante configurado.
Felipe (2026-11-30), al ver de dónde salía: «Entonces quítalo».

## Decisión

- **Base:** el disparador `separaciones_estante` se apaga (`alter table … disable trigger`, nunca `drop trigger`). Los apartados
  nuevos nacen sin estante. La columna `separaciones.estante` y lo que ya tenía se quedan (no se borra historia);
  `buscar_separaciones` la sigue devolviendo y la web ya no la lee.
- **Web:** fuera la columna «Estante» de Pendientes, la ficha de Entregar y la del detalle, y la opción «Estante «Apartados»» de
  Opciones. «Apartado registrado» dice siempre «Guárdala en «Apartados» del almacén, no en el piso.».
- Una tienda que tenía `estante` en `apartados_opciones.apagadas` lo conserva: la base lo sigue aceptando y la web lo ignora.

## Consecuencias

- Al entregar, la prenda se busca por la etiqueta del apartado (su código), como antes de ADR-0236.
- Si algún día las tiendas marcan lugares reales, se vuelve a encender con
  `alter table retail.separaciones enable trigger separaciones_estante;` y se recupera la web de este PR.
