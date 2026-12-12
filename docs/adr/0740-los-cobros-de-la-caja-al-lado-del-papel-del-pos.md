# ADR-0740 · Los cobros de la caja, al lado del papel del POS

- **Fecha:** 2026-12-12 · **Estado:** construido; **la migración `20261212163000` está en producción desde el 2026-12-12**. La web, sin publicar.
- **Decide:** Felipe, 2026-12-12: «que salgan en el mismo orden para que puedan comparar lado con lado, que salga el precio y el número de prendas».
- **Toca:** ADR-0186 (cierre con traslado), ADR-0191 (tablero de Caja), ADR-0429 (la máquina que cobra) y ADR-0629 (depósitos pago por pago).

## El problema

«Cerrar caja» solo cuadraba el efectivo. Lo cobrado por QR (Izipay) y con tarjeta (Vendemás) se compara con el papel que imprime la máquina, y el
ERP no tenía esa lista: un cobro anotado con otro medio se buscaba venta por venta.

## Lo que se decide

DECIDÍ:
1. **Una lectura, `fn_cobros_de_caja`,** con las tres fuentes que pasan por el POS: ventas, adelantos de apartados y diferencias de cambios que paga el
   cliente. Son las de `fn_pos_pagos_por_depositar`, pero por caja y sin ser líder.
2. **Un grupo por medio y máquina.** La de la tienda sale aunque no tenga cobros: si el papel trae uno y aquí no hay ninguno, se anotó con otro medio.
   Una venta de dos medios deja en cada grupo su parte. Una anulada sale aparte y no suma.
3. **Cada línea:** puesto, boleta, hora, prendas y monto, del primero al último. El orden se voltea y cada aparato lo recuerda por grupo.
4. **El ticket sale por la térmica de siempre** (`imprimirBoleta`). Lleva el nombre de la máquina, nunca su marca, y dice que no es comprobante.
5. **El total del papel es opcional, va aparte y después de `cerrar_caja`.** Si falla, la caja ya quedó cerrada y la hoja lo dice. `caja_cuadres_pos` solo
   agrega filas y guarda también lo que sumaba CAYLA en ese momento.

DESCARTÉ:
- **Pedir el N.º de referencia del voucher al cobrar:** daría un cruce exacto, pero suma un paso a cada venta. Felipe no lo quiso.
- **Meter el total del POS en `cerrar_caja`:** un dato opcional no debe poder frenar el cierre del efectivo.
- **Que el POS sin cuadrar impida cerrar:** si la máquina no imprime, la tienda no podría cerrar.

SE ROMPE SI:
- **Los períodos no coinciden.** CAYLA cuenta desde que se abrió la caja; según sus términos, Izipay cierra el lote solo a las 21:00. El ticket dice
  desde y hasta qué hora cuenta.
- **Hay ventas sin conexión por subir:** no están en la lista hasta que suben.
- **Dos cobros del mismo monto seguidos:** se distinguen por el puesto y la hora.

## De dónde sale el formato

El «Reporte Por Tarjetas» de Izipay trae referencia, tarjeta, tipo y monto por línea, **sin la hora de cada cobro** (documentación de Napse/Linx, «VTOL EMVKIT PERU
IZIPAY 2.0.X», 2023). Falta ver un papel real con cobros por QR y uno de Vendemás.

## Producción (2026-12-12)

Pegada por el conector de Supabase con el OK de Felipe, en una transacción y con su versión registrada. Antes, un ensayo deshecho sobre las últimas 40 cajas
reales: 1.202 cobros, ninguno repetido, y los totales por medio iguales a los de `venta_pagos` en todas (55 ms las 40). Después: las tres funciones con la misma
huella que en local, `anon` sin acceso, la tabla cerrada y vacía, y una lectura con su anotación probadas y deshechas. Falta refrescar el diccionario.

## Cómo se verifica

`pnpm pruebas:caja-cobros-y-cuadre-pos` (21 comprobaciones, ROLLBACK) y `lib/cobros-caja-reglas.test.ts`. En local, Trujillo: una venta QR, una con tarjeta
y una mixta; se cerró con 350 en el papel de Izipay contra 369.70 y el cuadre quedó en el detalle del cierre.
