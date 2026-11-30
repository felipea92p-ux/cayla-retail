## 2026-11-30 — Apartados sin estante numerado (ADR-0726)

- El «A-01, A-02…» de Apartados lo inventaba un disparador (el número libre más bajo de la tienda); no había estantes reales detrás.
- Se quitó de Pendientes, Entregar, el detalle y Opciones; la migración `20261130202000` apaga el disparador sin borrar la columna.
- Falta pegar la migración en producción (una sentencia, con OK de Felipe).
