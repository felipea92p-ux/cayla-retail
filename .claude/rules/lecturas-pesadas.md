---
paths:
  - "supabase/migrations/**"
  - "apps/web/lib/**/*.ts"
  - "apps/web/app/(app)/finanzas/**"
  - "apps/web/components/finanzas/**"
  - "scripts/carga/**"
---

## Las lecturas pesadas hacen fila (regla — ADR-0786, Felipe 2026-12-30)

**El problema.** El 2026-12-30 la base dejó de responder 11 minutos: varias pantallas de Finanzas abiertas seguidas lanzaron más de 150 lecturas
pesadas a la vez sobre una máquina de 2 núcleos, y nada les ponía fila. Cada lectura, sola, pasaba sus pruebas; nadie había probado varias a la vez.

- **Toda lectura pesada pide turno en la base.** La que arma el diario o el libro del dinero ya lo hace por sus dos bases (`fn_asientos`,
  `fn_dinero_libro_armar`). Una función de lectura (`STABLE`) que la API pueda llamar y que sola pase de unos 300 ms con el volumen de producción
  llama `perform retail.fn_cupo_de_lectura_pesada();` después de comprobar su permiso y antes de su primer trabajo. La que envuelve en `when others`
  un camino con turno lo pide al entrar: si no, se traga el rechazo y la web no hace fila. Un punto nuevo entra a la lista de
  `scripts/pruebas/cupo_de_lecturas_pesadas.mjs` con sus casos (sin ellos, la prueba sale roja).
- **Las escrituras no hacen fila.** El cupo solo rige en la transacción de solo lectura de una cuenta: cobrar, cerrar un periodo o un trabajo de
  fondo nunca esperan detrás de un reporte.
- **El rechazo es `PT429`** (HTTP 429, con el motivo en `details`). En el servidor lo reintenta sola la fila de `lib/lectura-ocupada.ts`; en la
  pantalla se dice la frase de ese archivo, nunca un cero ni un vacío. Una lectura nueva de Finanzas arma su falla con `fallaDeLectura` o
  `fallaSiOcupada`, y una lista de fallas pasa por `sinFallasRepetidas`. La web no lleva lista de funciones pesadas: la base decide.
- **Varias a la vez se mide con la tormenta** (`pnpm carga:tormenta`, `scripts/carga/TORMENTA.md`): abre la pantalla desde tres computadoras
  contra una base con los límites de producción y mide, mientras tanto, una lectura liviana y una venta de control.
- **El freno de mano:** `update retail.cupo_de_lecturas set a_la_vez = 0 where clave = 'pesadas';` pausa toda lectura pesada sin publicar nada
  (`docs/datos/08-OPERACION.md` §6.4).

Vigilan: `pnpm pruebas:cupo-de-lecturas-pesadas`, `lib/lectura-ocupada.test.ts`, `node --test scripts/carga/tormenta.test.mjs`.
