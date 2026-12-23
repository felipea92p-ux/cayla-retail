# ADR-0753 — La diferencia de un cambio se paga con uno o varios medios, como en Vender

- **Fecha:** 2026-12-22 · **Estado:** construido, y **su SQL en producción desde el 2026-12-22** (con el OK de Felipe); la web, al fusionar el PR #2173 · rama `claude/wonderful-goodall-o5nzvc`.
- **Pedido (Felipe, 2026-12-22):** «en Cambios, al pagar si hay diferencia, que se puedan poner varios métodos de pago, más intuitivo, como en punto de venta; ahí es un
  simple combo y no se ve muy bien la opción». Con la pantalla ya cambiada a las fichas, confirmó partir el pago: «Sí, partir el pago».
- **Sigue a:** ADR-0053 (la diferencia cuadra la caja), ADR-0470 (una prenda por varias), ADR-0671 (los comprobantes de un cambio), ADR-0747 (la tanda).
- **Números:** ADR-0753; migraciones `20261222231000`, `232000` y `233000`. **Sin reserva:** la sesión de la nube no puede crear etiquetas en GitHub; se tomaron los libres
  que calcula `scripts/reservar/reservar.mjs`.

## El problema

El cliente cambia una falda por un vestido y debe S/ 75.00: da S/ 40.00 en efectivo y S/ 35.00 por Yape. Un cambio guardaba **un** medio
(`cambios.metodo_pago_diferencia`) y **una** cuenta, así que se anotaba todo como uno solo y el cajón o el Yape quedaban descuadrados por la otra mitad.

## Decisión

DECIDÍ: **un cambio partido dice `'mixto'` y sus medios viven en `cambio_pagos`; quien suma plata por medio lee la vista `cambios_por_medio`.**

- **Lo de siempre no se toca.** Un cambio de un solo medio sale por las mismas funciones, con las mismas filas. La vista lo devuelve idéntico.
- **`registrar_cambio_con_pagos` compone, no copia:** llama a `registrar_cambio_varias` o `registrar_cambio_tanda` y anota los pagos en la misma transacción. Si lo
  anotado no suma exacto la diferencia **de la base**, no queda nada (`pagos_no_cuadran`).
- **El candado es de la base** (principio 2): un disparador diferido exige que los pagos sumen la diferencia, en su mismo sentido y con caja si hubo efectivo. Lo escrito no se
  edita ni se borra. El cajón nunca queda en negativo. INV-32 lo vigila cada madrugada.
- **La cuenta de una tanda.** Los pagos son de toda la cuenta y cada prenda es su propio cambio. Lo que va en contra (una prenda que vuelve sin reemplazo) se anota entero en un
  medio, el efectivo si está, y **nunca en tarjeta o QR si hay otro**: la máquina esperaría un depósito que no es. Lo demás se llena en orden. Cada fila cuadra y cada medio suma lo que
  de verdad se movió.
- **La pantalla es la regla de Vender** (`lib/cambio-pagos-reglas.ts` usa sus mismas funciones): un toque cobra todo con ese medio, tocar otro parte la cuenta y el que no se escribió se queda con
  el resto. **Nada viene marcado**, como Felipe decidió para Vender el 2026-09-14. Antes venía «Efectivo», y un olvido quedaba en el cajón. Si falta elegir, se dice y el foco va hasta allá.
- **La web pregunta antes de ofrecerlo** (`fn_cambio_acepta_varios_medios`): publicada antes que el SQL, deja elegir un solo medio, como hoy.

DESCARTÉ:
- **Guardar el primer medio en vez de `'mixto'`:** un lector sin actualizar le cargaría la diferencia entera a ese medio y nadie lo notaría. Con `'mixto'` lo deja fuera, y se ve.
- **Mover todos los cambios a `cambio_pagos`:** reescribe historia sellada sin ganar nada.
- **Un parámetro `p_pagos` en las tres funciones de siempre:** cambiar su firma obliga a borrarlas y crearlas mientras la web publicada las llama.
- **«¿Con cuánto paga?» y el vuelto, «¿con qué máquina?» y el n.º de operación**, que Vender sí pregunta: no se pidieron. La máquina sigue siendo la de defecto de la tienda.

SE ROMPE SI:
- Alguien escribe una función que suma plata filtrando `cambios.metodo_pago_diferencia`: no verá los cambios partidos. Lo para el caso 16 de `pnpm pruebas:cambio-varios-medios`.
- Se pega la parte 2 sin la 1, o la 3 sin la 1: cada una lo revisa y se detiene con su mensaje.

## El concepto: una vista como puerta única

Doce lecturas sumaban la diferencia de los cambios por medio, cada una a su manera. Enseñarle a cada una que ahora hay dos lugares donde mirar es repetir doce veces la misma regla, y la
que se olvide descuadra en silencio. Una **vista** es una consulta con nombre: se le pregunta como a una tabla y ella junta los dos lugares.

En CAYLA es el cuaderno de caja del turno: el encargado no abre cada ticket para saber cuánto entró por Yape, lee la columna «Yape», ya separada. Mal hecho sería que cada quien sume los tickets por su
cuenta. Para verlo: `supabase/migrations/20261222231000_cambio_varios_medios_parte1_tabla.sql` (`create or replace view retail.cambios_por_medio`).

## Pruebas

- **Lo de hoy no cambia:** con 26 cambios de un solo medio, diez lecturas (cajón, cobros, libro de cuentas, flujo, asientos, depósitos del POS, aliadas) antes y después de la migración: 348 filas, **0 distintas**.
- `pnpm pruebas:cambio-varios-medios`: 17 grupos de casos, con 40 tandas al azar de dos a cinco medios.
- 133 suites vecinas, cada tanda en su propia copia de la base: 132 en verde. La que falta, `lecturas_rapidas_y_cambio`, pide una base de carga que no estaba.
  Tres se pusieron al día: `fuera_de_cayla` (clasifica la tabla nueva), `caja_efectivo_no_negativo` (un disparador más) y `reversa_de_cobro_por_su_cuenta` (su autoprueba ancla en el texto de `fn_asientos`).
- Web: `lib/cambio-pagos-reglas.test.ts`, con 4.000 secuencias al azar de toques, montos y diferencias que cambian.
- Navegador, a 1440 y 375 px y en oscuro: una prenda (S/ 10.50 + S/ 9.50) y una tanda que devuelve S/ 4.90 (tarjeta y efectivo). Caja sumó solo la parte en efectivo.
- A propósito mal: seis clics de golpe, la respuesta que se pierde, montos imposibles, el precio que cambia a mitad de camino, 16 envíos con la misma marca y 16 cajas por la misma prenda.

## Producción

Tres archivos, en orden. El primero va en **dos** pegados (la política, sola). La web se puede publicar antes o después.

**Pegado el 2026-12-22, entre las 19:01 y las 19:26** (Claude, con `execute_sql` y el OK de Felipe), cada parte en su transacción:
- **Antes, en solo lectura:** 15 de las 17 funciones de las que depende eran iguales, letra por letra, a las probadas. Las otras dos (`fn_calcular_esperado_caja` y
  `fn_cuenta_sellada`) solo diferían en comentarios; la parte 2 se ensayó en local sobre el texto exacto de producción. Ninguna función de allá leía el medio sin estar en la lista.
- **Después:** las 17 funciones con la huella esperada, anónimo sin permiso y nadie escribe en `cambio_pagos` directo. El esperado de las 210 cajas cerradas y los 54 cambios, idénticos, y se siguió vendiendo.
- **De la parte 3 se pegó solo la fila de INV-32:** las otras 31 reglas ya eran idénticas a la siembra. INV-32 da cero hallazgos.
