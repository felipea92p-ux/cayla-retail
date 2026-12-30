# ADR-0776 · Lo que el sistema mueve solo queda escrito como del sistema

- **Fecha:** 2026-12-24 · **Estado:** en el repo, **no está en producción**: `20261224193000_lo_que_mueve_el_sistema_queda_escrito.sql` espera el OK
  de Felipe y se pega con las tiendas cerradas. La web funciona antes y después.
- **Pidió:** Felipe, el 2026-12-24: «Arregla todo lo que no se contempló». Venía de la primera ronda completa del vigía de invariantes, que mostró
  INV-10 en «viola».
- **Sigue a:** ADR-0632 y ADR-0757 (el vigía), ADR-0356 (las invariantes), ADR-0166 y ADR-0426 (los apartados y los pedidos web que vencen solos),
  ADR-0328 act. 15 (el conteo sin persona), ADR-0288 act. k (se dice «cliente»), ADR-0622 (candado md5).

## El problema

Un apartado vence, nadie vino, y de madrugada el sistema suelta la prenda. Ese movimiento no lo firma nadie porque nadie lo hizo. El trabajo está
bien; lo que falta es que lo diga.

En el libro, ese movimiento se ve **igual** que uno que perdió a su autor: `usuario_id` vacío, y nada más. INV-10 («todo movimiento lo firma una
persona») marcaba los dos. Medido en producción el 2026-12-24, solo lectura, sobre 24.813 movimientos:

| Sin persona | Cuántos | Qué son |
|---|---|---|
| Apartados que vencieron | 2 | los soltó el trabajo de la madrugada, el 14-nov y el 8-dic |
| Pedido web sin pagar | 2 | un pedido de dos prendas que se anuló solo, el 29-nov |
| Conteos del 30-sep | 9 | de los primeros días: una terminal podía cerrar un conteo sin elegir responsable. Se cerró el 4-oct |

Un aviso que también salta por lo que está bien se deja de mirar. El día que un movimiento de verdad no se pueda explicar, sería el número 14.

## Los caminos automáticos

Leídos de las funciones de la base, no de memoria: 40 escriben en `movimientos`. Desde lo que corre sin persona (las 31 funciones que llaman los
trabajos programados, la tienda web y lo público) solo se llega a escribir por tres sitios:

| Función | Cuándo | Proceso |
|---|---|---|
| `fn_vencer_separaciones_resumen` | el apartado con adelanto venció hace más de 2 días: cada madrugada, y también al abrir Apartados | `apartado_vencido` |
| `fn_vencer_apartados_de_todas` | lo mismo, para el apartado simple de Existencias | `apartado_vencido` |
| `fn_anular_pedidos_web_sin_pagar` | el pedido web se confirmó y no llegó ningún pago en el plazo | `pedido_web_sin_pagar` |

El apartado simple todavía no se había disparado sin persona en producción. `liberar_apartado`, `fn_cerrar_reserva_de_pedido`,
`entregar_pedido_web` y `enviar_pedido_web_desde` insertan la misma liberación, pero siempre las pulsa alguien.

## Decisión

**DECIDÍ**

- **Una tabla al costado, `retail.movimientos_automaticos`**: una fila por movimiento que hizo el sistema, con el proceso que lo hizo. La escribe ese
  proceso, en la misma operación que mueve la prenda. Es la única forma de decir «fue automático».
- **Solo al escribir el movimiento, y solo si no lo firmó nadie.** Un disparador lo exige. Así nadie calla después un movimiento sin explicación, ni le
  quita el suyo a una persona. Tampoco se edita, y no la lee ni la escribe nadie de afuera.
- **Los 4 que ya estaban se reconocen una sola vez**, en la migración, por lo que dejó la operación: la misma hora, nadie que la cierre y el plazo que
  el proceso exige. Nunca por la nota. Ningún movimiento se toca.
- **INV-10 acepta lo declarado y marca lo demás.** Los 9 conteos quedan fuera por lo que son: un conteo, desde una terminal, antes del 5 de octubre.
  Uno de hoy sale.
- **La línea base de INV-10 se fija en la migración.** Al cambiar su consulta, el vigía la habría dado por no medida, y la primera ronda habría
  aceptado en silencio lo que encontrara.
- **La pantalla de Movimientos y su Excel dicen quién lo hizo, siempre:** la persona, «Automático» o «Sin responsable» (las mismas palabras de
  Conteos). Antes, el detalle callaba y el Excel decía «Sistema» en los dos últimos casos. Es la única pantalla que dice quién hizo un movimiento; el
  detalle de un apartado ya decía «Se liberó solo».
- **Las notas nuevas dicen «el cliente».** Ningún código busca ese texto; solo una prueba, que ahora mira las dos formas. Las guardadas no cambian.
- **La marca viaja con su movimiento** al eliminar un producto con historia y en la purga: se respalda y se restaura.

**DESCARTÉ**

- **Una columna en `movimientos`.** El libro no se edita, así que no podría decir nada de los que ya están, que son los que hay que explicar. Y toca la
  tabla que escribe cada venta.
- **Firmar con quien apartó la prenda**, o con una persona llamada «Sistema». Quien la apartó no la soltó: el libro mentiría.
- **Deducirlo.** Falta de persona no alcanza: una terminal puede dejar una acción sin responsable. El motivo tampoco: alguien puede marcar «venció» o
  «no pagó» a mano. Y la nota es para leerla, no para decidir.
- **Que la base rechace un movimiento sin persona ni marca.** Un camino que no vi dejaría una tienda sin vender. El vigía avisa a la mañana siguiente
  sin frenar a nadie.
- **Aceptar las 13 a mano** (`fn_invariantes_aceptar`). Cada apartado que venza sumaría otra.

**SE ROMPE SI**

- Un proceso nuevo mueve stock solo y no se declara. Lo ven dos: `pnpm pruebas:movimientos-automaticos` antes de publicar, con el nombre de la función
  y el camino, e INV-10 en producción a la madrugada siguiente. El proceso nuevo suma su nombre al check `movimientos_automaticos_proceso_check`.
- Una función arma su SQL como texto (`execute format(…)`) para llamar a otra: la prueba lee nombres y no la vería. INV-10, sí.
- Se vuelve a pegar una versión vieja de las siete funciones que cambian. La migración lo frena con su md5; un pegado suelto, no.

## Cómo se probó

- `pnpm pruebas:movimientos-automaticos` (38 casos, todo en ROLLBACK): los tres procesos por donde de verdad entran; lo que INV-10 tiene que marcar;
  quién puede declarar; la historia y lo que se le parece; los caminos leídos de la base; y volver atrás y volver a pegar.
- **Rota a propósito:** un proceso que deja de declarar, un trabajo nuevo sin declarar, un movimiento escrito sin la columna de la persona y una
  INV-10 que se conforma con el tipo. Las cuatro salen rojas.
- INV-10 ganó su autoprueba en `/chaos`: antes decía «sin autoprueba».
- Las suites vecinas (apartados, pedidos web, movimientos, vigía, purga, eliminar producto) dan lo mismo antes y después, en una base sembrada como la
  del CI.
- Tres suites vuelven a pegar `20261028153000`, que comprueba el texto de `fn_movimientos` antes de parcharla, y con esta migración puesta se
  negaba. Ahora deshacen esta, pegan la suya y la rehacen (`PEGAR_DE_NUEVO_AUTOMATICOS`, en `scripts/pruebas/_deshacer_20261224193000.mjs`). Quien
  vuelva a cambiar una de las siete funciones usa lo mismo.
- La regla de la historia se corrió contra producción, solo lectura: reconoce los 4 y ninguno más. INV-10 quedaría en 0.

## Pegarla en producción

Una sola parte, con las tiendas cerradas: crea una llave hacia `movimientos`, que frena sus escrituras menos de un segundo. Se puede pegar dos veces.
Al final dice «QUEDÓ BIEN» y `sin_explicar` 0. Después, `supabase/migrations/verificar-20261224193000.sql` comprueba diez cosas sin escribir nada.

Si la web se publica antes, la pantalla dice «Automático» también en los 9 conteos viejos, hasta que se pegue.

**Volver atrás:** `node scripts/pruebas/_deshacer_20261224193000.mjs --imprimir` escribe el SQL que devuelve las siete funciones a su texto de antes. La
tabla y la regla de INV-10 se quedan: la tabla guarda lo que pasó. Lo que el sistema suelte mientras tanto se reconoce al volver a pegar.
