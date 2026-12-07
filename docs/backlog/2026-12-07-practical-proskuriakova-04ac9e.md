## 🕰️ CI de todo el repo en rojo por la fecha: el plan de compra y sus tres ventanas (2026-12-07) — solo pruebas, sin migración ni web; rama `claude/practical-proskuriakova-04ac9e`

- [x] **Causa raíz, con el log del CI de `main` (run 47855951216):** `pruebas:plan-compra` L1 (curva 7 en vez de 3) y L2 (`vendido_30` 7
  en vez de 3), y `pruebas:motores-familias-apagadas` M2 (`8,0,5,0` en vez de `4,0,4,0`). El commit `6b6855965` pasó verde el 5-dic y
  salió rojo el 7-dic; entre el verde y el rojo de `main` solo cambiaron archivos de Finanzas en la web. Las dos pruebas leen el plan
  sembrado «Diciembre 2026» (1 al 31 de diciembre) con una venta de fecha FIJA, el 5-dic al mediodía, y otras RELATIVAS (hace 10 y 5
  días). `fn_plan_compra` cuenta la campaña por sus fechas y los 30 y 90 días desde `now()`: desde el 5-dic al mediodía la venta «de la
  campaña» ya era pasado reciente y entraba en las tres; desde el 6-dic, la anotada de hace 5 días entraba en la campaña. Con la venta de
  hace 10 días habría pasado lo mismo desde el 11-dic.
- [x] **Arreglo (solo las pruebas; `fn_plan_compra` cuenta bien):** dentro de la transacción de cada caso (ROLLBACK), la campaña se corre a
  «hace 150 a 121 días» y su venta queda hace 135 días. Las tres ventanas ya no se cruzan, sea el día que sea. Si el plan no está, el caso
  falla con el motivo (`returning … \gset` en `plan_compra.mjs`; `pg_temp.campana_lejos()` con `if not found` en
  `motores_familias_apagadas.mjs`), en vez de medir en silencio con las fechas sembradas. Comprobado: con el plan renombrado, L1, M1 y M2
  salen en rojo.
- [x] **Verificado con la hora de hoy** en un Postgres 17 privado con las 1,315 migraciones y el seed: `pruebas:plan-compra` 29/29,
  `pruebas:motores-familias-apagadas` 15/15. Las versiones de `main` dan el rojo exacto del CI (control).
- [x] **Barrido con reloj adelantado** (una dylib que adelanta `gettimeofday` y `CLOCK_REALTIME` en un Postgres privado, solo en local)
  en 9 fechas: 7, 11, 22 y 31-dic (23:30 de Lima, ya 1-ene en UTC), 1-ene, 10-mar, 1-may y 15-dic de 2027, y
  29-feb-2028. Las dos nuevas, verdes en las nueve. Las de `main`, rojas del 7-dic al 1-ene y verdes desde marzo, cuando la venta fija ya
  queda a más de 90 días: eso confirma que fallaba la fecha.
- [x] **El mismo patrón en otras pruebas:** 24 suites más de `scripts/pruebas/` mezclan una fecha fija de 2026-2027 con
  `now()`/`fn_hoy_lima()`. En la familia del plan: `plan_compra_pagos` y `plan_compra_calendario` (campañas fijas del 11 al 25-dic).
  Fuera de ella: Finanzas, POS, CLAURE, puentes y banco. Barrerlas con el mismo reloj, sobre todo antes del 22-dic y del 1-ene, diría
  cuál es la próxima en ponerse roja. *Hecho el mismo 7-dic: todas las pruebas de Postgres del CI con el reloj adelantado hasta enero de
  2029, y las que tienen una fecha fija hasta 2031; caducaban tres en diciembre, tres más entre 2028 y 2031 y tres escenas de 2030-2031
  que caían en su mes, y se arreglaron; un candado frena las nuevas (`docs/backlog/2026-12-07-wonderful-sinoussi-9fd49f.md`).*
