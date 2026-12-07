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
