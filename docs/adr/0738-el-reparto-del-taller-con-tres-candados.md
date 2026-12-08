# ADR-0738 — El reparto lo decide el Taller, con tres candados: el pedido de la sede, lo de más a prueba y la devolución hasta 90 días

- **Fecha:** 2026-12-08 · **Estado:** **decidido por Felipe (2026-12-08); sin construir.** Es la actividad 7 de la opción A (ADR-0733). Se
  construye en tres cortes (abajo), cada uno con su ADR o su actualización de este.
- **Número reservado (ADR-0381):** ADR-0738 (`pnpm reservar`, rama `claude/business-units-empresa-40d327`).
- **Cambia:** la decisión 8 de ADR-0730 («El sistema propone y Felipe aprueba a qué sede va lo del almacén del Taller y cuánto»). Desde aquí el
  reparto lo decide el Taller (Felipe, 2026-12-04, respuesta 2 del informe), y lo que el Taller cobra lo limitan las sedes con su pedido. La
  decisión 16 de ADR-0730 («el espacio en tienda lo pesa Felipe al aprobar el reparto») pasa a pesarlo la sede al confirmar su pedido.
- **Complementa:** ADR-0733 (el precio del Taller y la venta interna), ADR-0734 (la venta interna al recibir, decisión 20; la falla que vuelve al
  Taller, 3c; la cuarentena, 3d) y ADR-0730 (las reglas de reparto 9 a 14, que pasan a ser la propuesta del pedido).

## El problema

Si el Taller decide el reparto y cobra cuando la sede recibe (ADR-0734, decisión 20), puede fabricarse ingreso mandando prendas: nadie en una
sede aprueba nada, porque todas las colaboradoras usan las terminales con los mismos permisos (ADR-0730, decisión 16). Lo medido el
2026-12-08 en producción (solo lectura): nunca ha salido una prenda del Taller por un traslado (solo hay 3 traslados vacíos de prueba del
17-sep), en su almacén esperan 139 prendas de 3 modelos desde el 5-nov y no existe ningún «pedido de la sede al Taller».

El informe propuso tres candados, leyendo la NIIF 15 al revés (`docs/investigacion/2026-12-03-taller-unidad-de-negocio/`, §3): se cobra contra
un pedido, la sede puede devolver con reverso, y se cobra lo menor entre lo pedido y lo recibido conforme. Felipe eligió cómo es cada uno.

## Lo que decidió Felipe (2026-12-08)

**1. El pedido: el sistema propone y la sede confirma.**
- DECIDÍ: el sistema propone, por sede, cuánto de cada talla y color, con lo que vende cada sede (las reglas 9 a 14 de ADR-0730: la venta de la
  categoría, al menos 1 por talla y color, la reserva del Taller). Alguien de la sede lo confirma o lo baja desde el teléfono, y lo confirmado es
  el pedido. El Taller ve los pedidos y arma sus traslados contra ellos.
- DESCARTÉ: que un líder pida por las sedes (vuelve a pasar por Felipe lo que quiso soltar, y sin él las prendas siguen quietas) y que la sede
  arme su pedido sola (nadie en la tienda tiene el dato de lo que vende cada talla; sin propuesta, casi nunca se pediría).
- SE ROMPE SI quien confirma en la sede acepta todo lo propuesto sin mirar: el pedido vale lo que vale esa persona, porque en las sedes todos
  tienen los mismos permisos. El candado 3 (lo de más) y el 2 (la devolución) cubren el empuje; este no cubre el descuido.

**2. Lo que el Taller manda de más se queda a prueba y lo cobra cuando se vende.**
- DECIDÍ: al recibir, lo que pasa de lo pedido entra a la tienda y se vende como cualquier prenda, pero no es ingreso del Taller hasta que se
  vende. Así se cobra lo menor entre lo pedido y lo recibido conforme, sin mandar nada de vuelta.
- DESCARTÉ: que lo de más vuelva al Taller en el mismo traslado. Es más simple, pero cada error de conteo pagaría un pasaje de ida y vuelta.
- SE ROMPE SI no se lleva, por sede, qué prendas siguen «a prueba»: sin esa cuenta, lo de más se cobraría al recibir y el candado no existiría.
  Queda por decidir (al construirlo): cuando una sede tiene de la misma talla y color pagadas y a prueba, cuál se vende primero.

**3. Una sede puede devolver lo que no vende hasta 90 días desde que llegó, y se le revierte al precio con que llegó.**
- DECIDÍ: dentro de 90 días desde que la sede recibió la caja, una devolución al Taller deshace el ingreso de esas prendas, al precio con que
  llegaron (como la falla de la 3c). Son 90 días por la misma vara con que Frescura mide una prenda (`DIAS_VARA_DEL_MES`): una temporada.
- DESCARTÉ: 30 días (con un modelo nuevo casi no se sabe todavía si se vende; la tienda cargaría el riesgo de lo que el Taller eligió fabricar) y
  sin plazo (el ingreso del Taller nunca quedaría firme).
- SE ROMPE SI una sede devuelve el día 89 lo que llegó en una temporada floja: el resultado de un mes del Taller baja hasta tres meses después.
  Queda por decidir (al construirlo): qué pasa con una devolución después de los 90 días (hoy, ADR-0734 3a, entra al Taller a su costo de tienda).

## Cómo se construye: tres cortes

| Corte | Qué queda demostrable | Toca |
|---|---|---|
| 7a | El pedido: una sede ve la propuesta en el teléfono, la confirma o la baja, y el Taller la ve. Sin dinero todavía. | base (el pedido y sus líneas), web (propuesta y confirmación, 375 px primero) |
| 7b | El Taller manda contra el pedido; al recibir, cobra lo pedido y lo de más queda a prueba, que se cobra al venderse | base (la venta interna de la 3b cuenta contra el pedido; la cuenta «a prueba»), Estados financieros |
| 7c | La devolución hasta 90 días revierte el ingreso al precio con que llegó | base (el reverso, como la 3c), web (devolver desde la tienda) |

Cada corte se prueba de punta a punta en local antes del siguiente. Sus migraciones se pegan con las demás de la opción A, al final y en orden.
