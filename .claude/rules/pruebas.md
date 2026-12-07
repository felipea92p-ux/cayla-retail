---
paths:
  - "scripts/pruebas/**"
  - "scripts/ci/fechas-fijas*"
---

## Pruebas sin fecha que caduca (regla — #2112, 2026-12-07)

**Una suite de `scripts/pruebas/` no mezcla una fecha fija con el reloj.** Una fecha escrita a mano (`'2026-12-05'`, `make_date(2027, …)`)
junto a `now()`, `fn_hoy_lima()` o `new Date()` pasa hoy y se cae sola el día que el calendario cruza la fecha. Como `main` exige el CI en
verde, ese día se bloquean los PR de todo el equipo: pasó el 7-dic con el plan de compra (#2112), y el barrido de ese día encontró tres más
que iban a caer el 16-dic, el 21-dic y el 1-ene, otras tres para 2028, 2030 y 2031, y tres escenas «en el futuro» que caían mientras
el calendario pasaba por su mes (de agosto a octubre de 2030 y marzo de 2031).

- La fecha va relativa a hoy, dentro de la transacción del caso: `retail.fn_hoy_lima() + 3`, `now() - interval '135 days'`, o
  `make_date(extract(year from retail.fn_hoy_lima())::int + 1, 12, 31)` para un cambio de año (`impuestos.mjs` 14b,
  `plan_compra_descuento.mjs`).
- Si lo esperado sale de una regla con calendario (la estación de una prenda), compáralo con lo que esa regla da para hoy, no con «en el
  futuro» (T4j de `frescura_lectura.mjs`).
- Lo que la base ya trae con fecha también caduca: el calendario de estaciones sembrado termina el 21-dic-2028 y el seed siembra ventas
  «de hoy». Si la prueba depende de eso, que arme lo suyo dentro del caso, y que lo armado parezca ya guardado: una revisión diferida
  pendiente hace fallar un `alter table` posterior (`set constraints … immediate`, preludio de `temporadas.mjs`).
- Una escena «en el futuro» también caduca: armada en 2030 para que nada más caiga adentro, el día que el calendario llega a su mes lo
  que el seed siembra «hoy» cae adentro y cambia las cifras. El año de la escena va relativo a hoy, con `scripts/pruebas/_escena_futura.mjs`:
  `anioEscena(4)` dentro de la transacción y cada fecha como `fecha("09-10")` u `hora("09-05 12:00")` (las escenas de
  `estado_resultados.mjs`, `cuadre_ventas_finanzas.mjs` y `perdidas.mjs`); para un año entero, `extract(year from retail.fn_hoy_lima())::int + 5`
  (el volumen de `estado_resultados.mjs`). Ese año puede ser bisiesto: el último de febrero es `fecha("03-01") - 1`, no el 28.

Lo vigila `scripts/ci/fechas-fijas.mjs` (paso «Pruebas sin fecha que caduca» del CI): una suite nueva que mezcla sale en rojo con su
archivo y sus líneas; las que ya mezclaban el 7-dic están en su `LEGADO` con su número exacto de fechas fijas, que no sube y, si baja, se
baja. No ve el reloj que una función usa por dentro ni las fechas del seed: la prueba de verdad es correr la suite con el reloj de la base
adelantado, como se hizo ese día (método y resultados en `docs/backlog/2026-12-07-wonderful-sinoussi-9fd49f.md`).
