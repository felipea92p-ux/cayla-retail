# ADR-0742 · Una diferencia de dinero que no se explica queda «por explicar»

- **Fecha:** 2026-12-13 · **Estado:** construido y probado en local. **La migración `20261213183000` NO está en producción** y la web no está publicada.
- **Decide:** Felipe, 2026-12-13: la diferencia que no se pueda explicar «quede visible como por explicar, con fecha y monto»; ese mismo día aprobó este diseño.
- **Toca:** ADR-0195 (Cuentas y dinero), ADR-0652 (el cuadre se corta al anotar), ADR-0461 (estados financieros).

## El problema

`movimientos_dinero` no tenía cómo decir «falta plata y no sé por qué» en un banco ni en una caja fuerte. Para que el saldo cuadrara se anotaba un aporte
(le infla el capital al dueño) o un depósito que no existió.

## Lo que se decide

DECIDÍ:
1. **Dos tipos de movimiento:** `faltante_por_explicar` (sale de una cuenta) y `sobrante_por_explicar` (entra a una cuenta). Solo el líder, con motivo
   obligatorio, en un banco, una caja fuerte o lo entregado al líder, y con una fecha desde la que la cuenta y el arranque ya cuentan.
2. **Dos cuentas contables:** `1689` Faltantes de dinero por explicar (activo) y `4698` Sobrantes (pasivo). El Balance las muestra por separado.
3. **Ni resultados ni capital.** El Diario las lleva solo a esas cuentas; el flujo de caja les da su categoría; el cierre del mes avisa sin frenar.
4. **Se resuelve como todo movimiento:** se anula diciendo qué fue y se anota lo que de verdad pasó. No hay estado nuevo.
5. **El cuadre del día cuadra al dejarla.** El saldo anotado hoy se congela (ADR-0652), pero una diferencia por explicar no es algo que pasó después: es
   reconocer un hueco que ya estaba. Por eso no entra al congelado y se suma en vivo (`fn_por_explicar_del_dia`). La pantalla lo sigue diciendo:
   «Falta S/ 40.00 por explicar».

DESCARTÉ:
- **Marcar un aporte o un retiro:** seguiría moviendo el capital.
- **La cuenta 6599:** saldría como ganancia o pérdida del mes.
- **Una tabla aparte:** el libro de dinero no la vería y el saldo seguiría sin cuadrar.
- **Una sola cuenta que reste faltantes contra sobrantes:** dos errores opuestos se esconderían.

SE ROMPE SI:
- **El mes de la diferencia se cierra antes de explicarla.** Anular queda bloqueado hasta reabrirlo (el cierre lo avisa antes).
- **Se usa para lo que sí se sabe.** Es un cajón de pendientes: si nadie lo vacía, el Balance deja de decir en qué se fue la plata. Lo frenan el aviso de
  «Pide tu atención», «Hoy te toca» y el cierre, no la base.

## Fuera de alcance

- Los cajones (su diferencia se cuenta al cerrar la caja), la tarjeta de crédito, «por abonar» y los fondos.
- Volver a anotar los ajustes que ya se hicieron como aporte: es de quien lleva la conciliación, después de pegar el SQL.

## Cómo se verifica

`pnpm pruebas:dinero-por-explicar` (36 casos: saldos, Balance, Diario, flujo, cierre, permisos, el cuadre y pegar dos veces).
