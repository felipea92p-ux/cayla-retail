# ADR-0743 · En un envío compartido, solo frena la unión lo que entró de esa compra

- **Fecha:** 2026-12-14 · **Estado:** construido y probado en una base desechable. **La migración `20261214060000` NO está en producción.**
- **Decide:** arquitecto, sobre la tarea del cuadre de mercadería contra compras del 14-dic-2026.
- **Toca:** ADR-0636 (unir una recepción «sin aviso» con su compra), ADR-0605 (lo contado no es stock), ADR-0362 (recepción).

## El problema

Varias compras de una tienda viajan juntas en un envío. ENV-000017 (Trujillo) trae nueve compras de ocho proveedores y recibió las 12 prendas
de **una** sola con «llevar al stock ahora». La guarda de ADR-0636 miraba el envío entero (`cualquier fila en despacho_recibidos`), así que las
otras ocho no se podían unir a su recepción «sin aviso» ni dar por llegadas, aunque varias ya estaban en el stock. Si la tienda las recibía por
el envío, entraban dos veces.

## Lo que se decide

DECIDÍ:
1. **Frena solo lo de esa compra** (`fn_union_envio_motivo`, la usan la unión, «dar por llegada» y la lista de parejas):
   sus líneas con algo recibido o prendas de más de su mismo proveedor ya recibidas (`union_envio_ya_recibido`); un envío cerrado (igual);
   anotaciones en sus líneas —una tanda, una observación, un pendiente, una diferencia, una separación, una bolsa— (`union_envio_con_historia`).
2. **Sin nada en el stock, como hasta hoy:** el envío se anula y nace otro con las demás compras.
3. **Con stock de otra compra, las líneas de esta salen del envío** (`fn_compra_sacar_de_envio`): primero se copian, con su conteo, a
   `despacho_items_sacados` (tabla nueva, inmutable) y después se borran. Es el único borrado permitido y la base lo exige: marca de la
   transacción **y** copia hecha. El envío sigue abierto, su nota dice qué salió y por qué, y cierra sin faltante por esas prendas.
4. **Lo contado de más de su proveedor y sin recibir queda en 0** (copiado): pueden ser las mismas prendas que ya entraron, y al cerrar
   entrarían otra vez.
5. **No se toca** lo recibido, `movimientos`, `stock`, costos ni las líneas de las otras compras.

DESCARTÉ:
- **Cerrar el envío con lo recibido:** anota como faltante (y «nos debe») todo lo de las otras compras y ya no deja recibir lo que sí falta.
- **Anular el envío y abrir otro:** un envío que metió stock no se puede anular, y mover lo recibido obliga a tocar `movimientos`.
- **Marcar las líneas como retiradas (una columna):** cada lector de `despacho_items` (conteo, cierre, Recibir, Órdenes, tope) tendría que
  aprender a saltarlas; uno que se olvide vuelve a pedirlas o a marcarlas como faltantes.
- **Dejar la línea en cantidad 0:** el candado exige más de 0 y lo ya contado saldría como sobrante.

SE ROMPE SI:
- En el envío viajan dos compras del **mismo** proveedor y las prendas de más contadas eran de la que se queda: quedan en 0 y hay que volver a
  contarlas. No es stock y la copia está guardada.
- La tienda recibió por el envío prendas de esta compra anotándolas como «de más» de **otro** proveedor: la guarda no puede saberlo y la unión
  pasa. Lo frena solo quien compara la compra con lo que llegó.
- Una compra con una tanda deshecha en sus líneas queda en `union_envio_con_historia` y no hay pantalla para resolverla: la resuelve una persona
  con un script.

## Carreras

Todo pasa en una transacción. La unión toma el envío con `for update`; «llevar al stock ahora» también, y guardar un conteo lo toma `for share`.
Si la tienda lleva al stock esas prendas mientras se une, gana quien llegó primero: o la unión responde `union_envio_ya_recibido`, o la tienda
recibe «recarga la pantalla» porque la línea ya no está. Probado con dos sesiones.

## Cómo se verifica

`pnpm pruebas:unir-recepcion-con-compra` (42 casos; U26 a U33 y L7 son de este ADR). En producción, después de
pegar la migración: la consulta de «VERIFICACIÓN» de su encabezado.
