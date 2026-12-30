# ADR-0735 · Deshacer una tanda de «Llevar al stock» devuelve el costo por el libro

- **Fecha:** 2026-12-04 · **Estado:** construido, probado en una base privada con todas las migraciones y **pegado en producción el 2026-12-05** (ver «Producción», más abajo).
- **Decide:** Felipe, 2026-12-04: «Sí, construirlo», sobre la propuesta con que cerró la auditoría de quién escribe `variantes.costo` (felipea92p-ux/cayla-retail#2097).
- **Toca:** ADR-0067 (el libro del costo; lleva su nota al pie), ADR-0614 (la puerta de devolver el costo de un cierre del Taller, ahora compartida), ADR-0393 y ADR-0608 (Llevar al stock, la salida anticipada) y ADR-0515 (correcciones del costo).

## El problema

ADR-0067 promete una cosa que el comentario de `costo_historial` dice en una frase: `variantes.costo` es la caché del último `costo_resultante` del libro, igual que `stock` es caché de `movimientos`. De los ocho caminos que escriben el costo de una talla, siete la cumplen y uno no: **deshacer una tanda de «Llevar al stock»** (`corregir_salida`). Entrar la tanda sí deja su fila en el libro (pasa por `fn_recepcion_entrar` → `fn_recalcular_costo_variante`); deshacerla devolvía el número con un `update` propio y sin fila.

Con números: una talla tiene 10 prendas a S/ 20; entra una tanda de 10 a S/ 30, el costo pasa a S/ 25 y el libro anota 25. Se deshace la tanda: el stock vuelve a 10 y `variantes.costo` a S/ 20, pero el último `costo_resultante` del libro sigue en S/ 25. Eso rompía cuatro cosas:

1. `fn_costo_variante_al`, con la que el Balance valora lo que sale, respondía S/ 25 para cualquier fecha posterior, con la prenda a S/ 20.
2. «Corregir la última compra» de esa talla quedaba bloqueado (`costo_desalineado`).
3. La compra siguiente anotaba `costo_anterior = 20` sobre una fila que decía 25: la cadena rota que `fn_resumen_variantes` marca `alterado`, y que ninguna pantalla muestra.
4. El Balance valoraba la salida de la corrección con un costo que no era el de lo que salió: en el ejemplo, la entrada vale S/ 300 y la salida se valuaba a S/ 25 (el promedio del libro), S/ 250; unos S/ 50 «sin explicar todavía» en la cuenta 201 Mercaderías.

## Lo que se decide

DECIDÍ: que deshacer una tanda devuelva el costo **por la misma puerta** que ya usa deshacer un cierre del Taller (ADR-0614), generalizada. Queda una fila `origen = 'reversion'` en `costo_historial` que apunta a la entrada de la tanda (`revierte_movimiento_id`) y lleva el movimiento de la salida; `variantes.costo` vuelve al `costo_anterior` de esa entrada. Solo se devuelve si la tanda es lo último que movió el costo de esa talla y el costo sigue siendo el que dejó: si después entró otra compra u otra tanda (`revertir_costo_mezclado`) o algo lo movió por fuera (`revertir_costo_desalineado`), **se rechaza y no queda nada escrito**; en orden inverso sí se puede deshacer todo.
DESCARTÉ: (1) dejarlo como está: el Balance y «corregir la última compra» siguen leyendo un costo que ya no es el real y el único detector no lo ve nadie; (2) no devolver el costo al deshacer: libro y `variantes.costo` quedarían de acuerdo, pero lo que queda en el estante se valuaría con el costo de una tanda que ya salió; (3) recalcular al revés, con cantidad negativa, dentro de `fn_recalcular_costo_variante`: resolvería también la compra que entra en medio, pero abre una dirección nueva en la función del núcleo del costo, y con ventas de por medio inventa costos (lo mismo que ADR-0614 descartó); (4) copiar la lógica del cierre dentro de `corregir_salida`: dos reglas para lo mismo, que se separarían en el primer cambio.
SE ROMPE SI: (a) entre la tanda y su corrección entra otra compra de la misma talla: antes el costo no se restauraba y nadie lo veía, ahora la corrección se niega (es el cambio que Felipe aprobó; quien deshace ve un aviso con el camino: «Ajustar stock»); (b) dos sedes deshacen la misma talla a la vez: lo cubre el bloqueo de fila que ya toma `fn_bloquear_en_orden` (`for no key update`, por id) antes de entrar al ciclo, el mismo que toma `fn_recalcular_costo_variante`; (c) hay tandas ya deshechas en producción sin su fila: esto no las repara (ver «El pasado»); (d) alguien corrigió a mano la última compra (ADR-0515) y el costo ya no es el del libro: la corrección se detiene con «desalineado», como en el cierre del Taller.

## Cómo queda (dos pasos, en dos commits)

1. **Refactor, sin cambiar lo que hace nadie:** `fn_revertir_costo_de_entrada(variante, cantidad, movimiento de la entrada, movimiento de la salida) → text`, la regla de devolver el costo de una entrada en UN lugar (`revertido`, `sin_fila`, `mezclado` o `desalineado`; no habla con nadie). `fn_revertir_costo_del_cierre` conserva firma, permisos, pistas y frases, letra por letra: solo busca el cierre de su orden y le pregunta a la puerta. Las 11 pruebas de ADR-0614 siguen en verde sin tocar una aserción.
2. **El cambio:** `fn_devolver_costo_de_tanda(tanda, variante, cantidad, movimiento de la salida) → void` busca la entrada de esa talla entre lo que la tanda recibió, le pregunta a la puerta y, si la rechaza, lo dice con palabras de la tanda. `corregir_salida` la llama **antes** de sacar las prendas (la fila de reversión cuenta el stock que todavía las incluye) en lugar de su `update` propio; el resto de la función no cambia. Una tanda que entró sin costo (llega con la factura) no tiene fila: no hay nada que devolver. Una tanda deshacible nunca está unida a una factura ni trae dañadas, así que tiene UNA fila recibida por talla.

Contrato de las dos funciones nuevas (Liskov): está en la cabecera de la migración. Ninguna se llama desde la web; ambas son `security definer` sin permiso para `anon` ni `authenticated`.

## Lo que ve quien deshace

- Costo mezclado: «Después de esta tanda entró otra compra o se llevó otra tanda de *(código)*, y el costo de esa prenda ya se mezcló. Si fue otra tanda, corrige esa primero; si no, saca las prendas con «Ajustar stock».» La hoja de «Corregir lo que salió» (`CorregirSalida`, `LlevarAlStock.tsx`) muestra el botón «Ir a Ajustar stock», el mismo que ya traían `salida_ya_bajo` y `salida_no_se_deshace`.
- Costo desalineado: «El costo de *(código)* no es el que dejó esta tanda: no se devuelve para no pisarlo. Avisa al líder.»
- El caso normal no cambia nada a la vista: se deshace, el costo vuelve y la fila queda en el libro.

## El Balance

`fn_bal_causas_mercaderia` valora cada movimiento con la fila del libro que lleva su `movimiento_id`. La fila de reversión lleva el de la salida y copia el costo unitario de la entrada, así que la salida de la corrección vale lo que valió su entrada y el par no deja nada sin explicar: el caso B1 de la prueba, con el ejemplo de arriba (10 a S/ 20 y 10 a S/ 30), deja el Balance en −200, lo que vale lo que quedó, y la fila de reversión con S/ 30. `fn_costo_variante_al` queda como estaba: lee el libro, y el libro ya es coherente.

## El pasado

**#2098 no reparó lo que ya había pasado** (lo reparable se arregló aparte el 2026-12-07: ver «La reparación»). Una tanda que se deshizo antes de este pegado no tiene fila de reversión, y una fila retroactiva caería al final del libro (`orden` es una identidad `GENERATED ALWAYS`: no se puede insertar en medio).

**Cuánto es** (medido en producción, solo lectura, el 2026-12-04; recontadas las tandas el 2026-12-05, ya con el cambio pegado):

- **14 de 205 tandas** se habían deshecho (del 2026-11-17 al 2026-12-04): 84 líneas (una por talla y tanda), 179 prendas, ninguna con su fila `reversion`. Tras pegar seguían siendo 14: ya no crece.
- **56 de las 84 líneas dejaron marca en el libro** (48 + 8); en las otras 28 no se ve nada.
  - **48 eslabones rotos:** la compra siguiente partió del costo restaurado sobre una fila que todavía decía el de la tanda. No mueve dinero y ninguna pantalla lo muestra.
  - **8 tallas con el costo de hoy distinto del último del libro:** les bloqueaba «Corregir la última compra» y `fn_costo_variante_al` respondía con el costo de una tanda que ya no existe. Cada una tiene una sola fila en el libro (la de la tanda); al medir, 7 no tenían prendas.
- **S/ 5.75 netos de diferencia en el Balance** (cuenta 201 Mercaderías): 4 de las 84 líneas, la mayor de S/ 2.00. Es solo la entrada contra la salida de cada línea deshecha: no cuenta lo que vino después, unos S/ 50 de la única talla con prendas (ver «La reparación»).
- **La regla nueva no habría negado ninguna** de las 14 (no entró otra compra ni otra tanda antes de deshacerlas), y **no hay un quinto camino**: las 8 y los 48 salen de tandas deshechas.

Para volver a contar (solo lectura):

```sql
-- 1. Tandas ya deshechas y el costo que se restauró.
select s.id, s.corregida_en,
       l ->> 'variante_id'   as variante_id,
       l ->> 'costo_antes'   as costo_antes,
       l ->> 'costo_despues' as costo_despues
from retail.despacho_salidas s
cross join lateral jsonb_array_elements(s.lineas) as l
where s.corregida_en is not null
order by s.corregida_en;

-- 2. Tallas cuyo costo de hoy no es el último del libro (la caché que ADR-0067 promete).
select v.id, v.codigo, v.costo as costo_hoy, u.costo_resultante as ultimo_del_libro,
       u.origen, u.created_at as desde
from retail.variantes v
cross join lateral (
  select h.costo_resultante, h.origen, h.created_at
  from retail.costo_historial h
  where h.variante_id = v.id
  order by h.orden desc
  limit 1
) u
where v.costo is distinct from u.costo_resultante
order by u.created_at desc;
```

Si la 2 devuelve tallas que están en la 1, es este caso; si devuelve otras, hay un quinto camino que la auditoría no vio. Desde la reparación no devuelve ninguna.

**Trampa para quien repare:** al deshacer, `corregir_salida` borra las filas de la tanda en `despacho_recibidos` y las guarda en `despacho_salidas.recibidos_archivados` (jsonb). De una tanda ya deshecha a su entrada en el libro se llega por ahí; por `despacho_recibidos`, las 84 líneas salen «sin fila».

**La reparación** (2026-12-07, ≈ 10:53 hora de Lima, con el OK de Felipe; por el conector de Supabase, en dos transacciones que se detienen si la lista no es la que se midió. Los archivos quedan fuera del repo porque llevan códigos y costos de prendas). Alcanzó a las 8 tallas cuyo costo no era el último de su libro, y no todas se arreglan igual:

- **Las 7 sin prendas:** se escribió la fila `reversion` que faltó, con los números que habría puesto `fn_revertir_costo_de_entrada`, fechada el día de la reparación (cae al final del libro, donde le toca).
- **La que tiene prendas** (entraron por un ajuste después de deshacer la tanda, y los libros las contaron al costo de la tanda): una reversión habría dejado esas prendas sin costo, su valor sin explicar en el Balance y la próxima compra promediada hacia abajo. Se puso su costo en lo que dice su libro, que es el de las demás tallas del modelo. Es una escritura directa de `variantes.costo` (el Catálogo no la permite en una talla con libro) que devuelve el invariante de ADR-0067 en vez de romperlo; queda en el historial de la prenda, sin usuario.

**Verificado después** (solo lectura): ninguna talla del ERP tiene un costo distinto del último de su libro; el libro creció en 7 filas; ninguna otra talla cambió de costo y las 8 conservan su stock y sus movimientos; el cambio de costo marcó el diario para recalcularse, como cualquier compra. La pantalla del Balance no se miró (pide el permiso de «Estados financieros»).

Las que ya tuvieron otra compra después (las 48) tienen la cadena rota en medio y no se arreglan agregando al final; los S/ 5.75 siguen. Nada de esto formó parte de #2098.

**Otra reparación: la que volvió a entrar sin costo** (2026-12-29, 18:53 hora de Lima, con el OK de Felipe; por el conector, en una sola sentencia que se detiene si la prenda cambió). Una prenda entró con costo, su tanda se deshizo (el libro quedó en S/ 0, bien) y la misma mercadería volvió a entrar por otro envío **sin costo**, así que esa entrada no dejó fila. `corregir_costo_de_compra` la rechaza (no queda ninguna compra vigente que corregir) y `fn_recalcular_costo_variante` ya no sirve: con la prenda en stock promediaría con el cero.

- Se escribió la fila `compra` que faltó, con los números de una prenda que llega y ninguna antes, **fechada en su entrada**: es la última por `orden` y también por fecha, así que `fn_bal_stock` y `fn_bal_causas_mercaderia` responden lo mismo a cualquier corte. Con la fecha de hoy, los cortes anteriores la habrían contado a cero.
- Solo la talla que tenía stock. Las otras tres ya se habían vendido con costo 0: ponerles la fila sin tocar esas ventas deja su valor «sin explicar» en la 201 (probado). Felipe: las ventas hechas no se tocan.
- No se repite por un envío: desde `20261229232000` (ADR-0699 act. c) la base no deja entrar una prenda sin costo.

## Producción

- **Qué se pega:** el archivo `supabase/migrations/20261204205000_deshacer_una_tanda_devuelve_el_costo.sql` entero. Solo funciones: sin tablas, sin políticas, sin `drop trigger`, una sola parte, con `set lock_timeout = '3s'`. Sin ventana: reemplazar funciones solo espera a otro cambio de esa misma función y las tandas en curso siguen. El parche de `corregir_salida` lee su definición **viva**: si ya está aplicado lo salta; si el ancla no está o aparece más de una vez, aborta con el motivo y no cambia nada (todo va en una transacción).
- **Verificación (solo lectura, tras pegar):**

```sql
select to_regprocedure('retail.fn_devolver_costo_de_tanda(uuid,uuid,integer,uuid)') is not null as puerta_de_la_tanda,
       position('fn_devolver_costo_de_tanda' in pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure)) > 0 as corregir_la_llama,
       position('set costo' in pg_get_functiondef('retail.corregir_salida(uuid,text,uuid)'::regprocedure)) = 0 as sin_update_propio;
-- debe dar: t | t | t
```

- **Ensayado** en una copia descartable de una base con todas las migraciones anteriores (Postgres 17): pegado en una sola transacción, re-pegado idempotente (la definición de `corregir_salida` queda idéntica), verificación `t | t | t`, y el camino de vuelta completo (abajo) deja la huella de las 2.313 funciones de `retail` idéntica a la de antes de pegar, y se puede volver a pegar después de volver.
- **Camino de vuelta**, en este orden: (1) el bloque comentado al final de la migración, copiado sin su «-- » inicial, vuelve a poner el `update` de antes en `corregir_salida`; (2) pegar de nuevo `20261105213000_revertir_cierre_restaura_el_costo.sql` devuelve el cuerpo de antes de `fn_revertir_costo_del_cierre`; (3) recién entonces, borrar las dos funciones nuevas (las dos últimas líneas del archivo; antes del paso 2, `fn_revertir_costo_del_cierre` todavía usa la segunda). Las filas de reversión que ya se escribieron se quedan: el libro es append-only y cada una cuadra con su costo.
- **Es lo que cambia con el pegado:** desde ese momento, deshacer una tanda cuyo costo ya se mezcló se rechaza en vez de dejar el costo sin tocar.
- **En uso real** (visto el 2026-12-07, solo lectura): 2 tandas se deshicieron después del pegado; sus 9 líneas dejaron su fila `reversion` y cada prenda dice lo mismo que su libro.
- **Pegado el 2026-12-05, ≈ 10:00 (hora de Lima), por el conector de Supabase, a pedido de Felipe.** Una sola transacción: el contenido ejecutable del archivo (sin su encabezado ni el bloque «Cómo se deshace», que son comentarios) más una guardia de solo lectura al final que revierte todo si las huellas no son las de la prueba hecha en la copia privada. El conector recibe el texto, no el archivo; la guardia es lo que asegura que no difiere ni una letra. Antes, una sonda de solo lectura: el ancla de `corregir_salida` aparecía una sola vez, nada estaba parchado, las dos funciones nuevas no existían y las 24 columnas que usan existen. Después: `t | t | t`, las cuatro huellas de las funciones iguales a las de la copia privada, y las tres funciones internas sin permiso de ejecución para `anon` ni `authenticated`.
- **Cuidado: no repegar las dos migraciones anteriores que redefinen estas funciones.** `20261104005000_salida_anticipada_de_un_modelo.sql` (define `corregir_salida` entera, con su `update` propio del costo) y `20261105213000_revertir_cierre_restaura_el_costo.sql` (define `fn_revertir_costo_del_cierre` entera) usan `create or replace` con el cuerpo de antes: pegarlas después de esta devuelve la función a la versión vieja, sin ningún error, y el costo vuelve a quedar sin rastro en el libro. Se arregla pegando otra vez `20261204205000` (se puede repetir). La deriva diaria, que compara producción con lo que arma el CI, lo marcaría en rojo, pero recién al día siguiente. Pegar `20261105213000` solo sirve a propósito: es el paso 2 del camino de vuelta.

## Actualización 2026-12-07 · El costo que el envío tenía guardado

**El hueco que quedaba.** Deshacer devolvía el costo de la ficha, pero no el que «Llevar al stock» guarda en el envío (`despacho_conteos.costos_prendas`). La tanda siguiente en la que nadie escribía costo entraba con el descartado, y la hoja de cerrar el envío lo traía escrito y se lo ponía a todas las unidades. En producción, de 16 veces que se volvió a llevar tras deshacer, 13 lo reusaron sin escribirlo; no se vio ninguno mal puesto.

DECIDÍ (negocio, 2026-12-07): al deshacer **por «Precio o costo»**, el costo con el que entró la tanda deja de estar guardado y vuelve el de antes (o ninguno). Por talla, color o cantidad se conserva.
DESCARTÉ: (1) soltarlo siempre: cada corrección de talla obligaba a escribir el costo otra vez; (2) dejarlo y avisar en la pantalla: la única defensa era que alguien leyera el aviso.
SE ROMPE SI: lo que estaba mal era el costo y se elige otro motivo (se queda guardado, como antes), o cambia el texto del botón «Precio o costo» sin cambiar la comparación en `corregir_salida` (la regla deja de activarse, sin error).

**Cómo queda** (`20261207204000`). Para devolver «el de antes» hay que haberlo anotado: `despacho_conteos.costos_reemplazados` guarda qué reemplazó cada costo escrito (`{"<producto_id>|<costo nuevo>": <anterior>}`). `llevar_al_stock_ahora` lo anota; `corregir_salida`, solo con ese motivo, llama a `fn_envio_soltar_costo_de_tanda` (interna), que toma los costos con los que de verdad entró la tanda (sus recibidos), suelta también el guardado por talla y color, respeta un costo escrito después y reencadena para que uno descartado no vuelva. Una columna y no un cálculo sobre las tandas: el «de antes» puede haberlo dejado otra pantalla, que no escribe tandas.

**La pantalla** (va con la migración, sobre la de corregir). Al volver de «Precio o costo», si la base soltó el costo la hoja lo dice bajo la caja, «Habían entrado a S/ X. Usar ese costo», y con la caja vacía la guía lo pide («Sin elegir: El costo»). No lo exige, porque puede llegar con la factura: donde ya era obligatorio (envío con guía, modelo que no venía en ella) sigue siéndolo. Quien corrigió solo el precio de venta lo recupera con un toque. Vale también para quien no ve el dinero de Compras: con «Recibir» alcanza para poner el costo (ADR-0393). Publicada antes de pegar el SQL no cambia nada, porque la línea solo sale si el costo propuesto cambió.

DECIDÍ: ofrecer el costo anterior en la confirmación que vuelve de corregir.
DESCARTÉ: (1) hacerlo obligatorio: frenaría a quien todavía no tiene la factura; (2) que la lista de lo que salió traiga el costo de cada tanda: pide cambiar la base y mostrar dinero en un lugar más.
SE ROMPE SI: se cierra esa confirmación sin llevar y se vuelve a abrir desde la tarjeta: la línea ya no sale (la caja sigue sin el costo descartado); y un modelo repartido en varias líneas de la guía puede no mostrarla.

**Límites.** Una tanda llevada antes de pegar la migración no tiene anotado qué reemplazó: al deshacerla por ese motivo el costo se suelta y la caja sale sin él. No toca el precio de venta cambiado en la misma hoja.

**Pruebas.** `pnpm pruebas:costo-descartado-al-deshacer` (12 casos, en la tanda de Postgres del CI); de los 11 primeros, contra la base de antes fallan 7, y quitando a mano cada una de las seis piezas de la migración algún caso se pone rojo. El 12.º comprueba que quien solo tiene «Recibir» deshace y vuelve a poner el costo (se pone rojo si se le quita ese permiso). La regla de la línea, en `recepcion-correccion-reglas.test.ts`; la hoja se probó en la app contra un Postgres desechable. Repegar `20261104005000` borra este parche junto con el de arriba: se arregla pegando otra vez `20261204205000` y `20261207204000`.

**Producción.** Sin pegar (2026-12-07). Se pega antes de fusionar: la pantalla que manda ese motivo (la de «Corregir») ya está en `main`, y lo que este cambio le suma a la hoja solo aparece cuando la base ya soltó el costo; sin esa línea, la hoja publicada muestra el costo de antes, el de la factura o la caja vacía. Es una sola parte, repetible, sin políticas ni disparadores; la web publicada no cambia mientras el motivo no sea exactamente «Precio o costo». Sonda de solo lectura ese día: las dos funciones que parcha son idénticas, letra por letra, a las de la base donde se probó; ensayados el pegado repetido y la vuelta, que deja las dos como estaban.

## Actualización 2026-12-07 (b) · Lo que se escribe al llevar manda sobre el costo de la talla

**El hueco.** Al cerrar un envío se puede poner un costo por talla y color (`costos_prendas = {variante_id: costo}`, 20261028234000). Si el envío se reabre, ese costo sigue guardado y manda sobre el de la prenda, que es el único que escribe «Llevar al stock»: se escribía S/ 25 y la S entraba a S/ 40, sin aviso, y su ficha quedaba así (reproducido en un Postgres desechable). En producción, ese día (solo lectura): ningún envío tenía costo por talla, hubo una sola reapertura y ninguna tanda afectada. No había hecho daño todavía.

DECIDÍ (negocio, 2026-12-07): **lo que se escribe al llevar manda**: las tallas de esa tanda entran a ese costo y pasa a ser el suyo; las que no salen conservan el suyo; sin escribir, todo como antes.
DESCARTÉ: (1) que mande el de la talla y la hoja lo avise: desde ahí no se podría corregir y pedía cambiar la pantalla; (2) dejarlo: si pasa, no se nota.
SE ROMPE SI: se deja la caja sin tocar creyendo que su número vale para todas (una talla con costo propio sigue con el suyo y la hoja no lo muestra), o se escribe un solo costo para una tanda de tallas que de verdad cuestan distinto.

**Cómo queda** (`20261207215000`, encima de la de arriba). `llevar_al_stock_ahora`, con un costo escrito, reescribe el guardado de las tallas de la tanda que tenían uno propio (no inventa uno donde no había) y anota lo reemplazado en `costos_reemplazados`, ahora también por `variante_id`; `fn_envio_soltar_costo_de_tanda` trata igual el de la talla y el de la prenda. La web no cambia: la hoja ya manda el costo solo cuando alguien lo escribe.

**Pruebas.** Casos T1–T9 de `pnpm pruebas:costo-descartado-al-deshacer` (21 en total); 7 fallaban sin la migración. Probado también sobre una base armada desde cero, pegando dos veces y con la vuelta (seguida de repegar `20261207204000`, deja las dos funciones como estaban).

**Producción.** Sin pegar. Va después de `20261207204000` (se detiene si falta). Repegar `20261207204000` después de esta devuelve, sin error, la función que suelta a la versión anterior: se arregla repegando `20261207215000`.

## Pruebas

`pnpm pruebas:costo-deshacer-salida` (`scripts/pruebas/costo_deshacer_salida.mjs`, 12 casos, en la tanda de Postgres del CI):

- **Lo que se promete.** El ejemplo del problema (T1: 10 a S/ 20 y 10 a S/ 30 dejan S/ 25; quien solo tiene «Recibir» deshace la segunda y el costo vuelve a S/ 20, con UNA fila de reversión), el orden inverso de dos tandas (T2), lo que lee la pestaña «Costo» (T3), el Balance sin residuo (B1), una tanda sin costo (S1) y una de dos tallas (S2).
- **Lo que se rechaza.** Otra tanda encima (R1), otra compra encima (R3) y el costo movido por fuera (R4) no dejan NADA escrito, comparado fila por fila antes y después; el aviso va en palabras de tienda (R2); y un doble clic no repite la reversión (S3).
- **El candado de la migración (M1).** Se vuelve a cargar sin error, las funciones internas no las llama la cuenta y `corregir_salida` sí llama a la puerta nueva.

Contra la base de antes de la migración, 11 de los 12 casos fallan (solo S1, la tanda sin costo, no cambia). Seis mutaciones a mano de la migración (sin el rechazo de «mezclado», sin el de «desalineado», la reversión después de sacar las prendas, la salida a otro costo, el costo sin restaurar, buscar en cualquier tanda) las matan 6 de 6: cada una pone en rojo entre 1 y 4 casos. Con la migración aplicada pasan también las 33 suites cercanas (costo, recibir, envío, Balance y catálogo; entre ellas esta, la de ADR-0614 y `envio_sin_aviso`); el resto lo corre el CI.

## El candado (tercer commit, aparte)

DECIDÍ: un candado en el CI que pone en rojo una migración nueva que escriba `variantes.costo` fuera de las puertas que dejan su rastro. Es el «se rompe si alguien agrega un cuarto camino de escritura» que ADR-0067 ya había previsto y nadie vigilaba: `corregir_salida` lo agregó el 2026-11-04 y pasó un mes sin que ninguna prueba ni pantalla lo notara.
DESCARTÉ: (1) un disparador en `variantes` que rechace todo cambio de `costo` que no venga de una puerta: lo haría cumplir en la base viva, pero cada puerta tendría que marcar la sesión antes de escribir (una cosa más que se puede olvidar), crearlo pide un candado breve sobre una tabla que la tienda usa y cambia lo que pasa en producción; es otra decisión, con su propio ensayo, y queda como el siguiente paso si el candado de texto se queda corto; (2) una prueba de Postgres que ejecute cada función y compare el libro con el costo: no llega a todas (catálogo y fusión piden datos que la prueba no arma) y avisaría con la base ya armada, no sobre el archivo del PR; (3) no vigilar nada: ya costó un mes.
SE ROMPE SI: alguien escribe el costo con un `update` armado en texto (`format()` más `execute`) o desde una función que llama a otra que sí lo escribe, que el texto no deja ver; o quien se topa con el rojo agrega su función a `PERMITIDAS` sin que su camino deje rastro en el libro (el diff de esa lista es lo que revisa quien aprueba el PR).

**Qué mira.** `scripts/migraciones/costo-solo-por-sus-puertas.mjs` lee cada archivo de `supabase/migrations/` sin comentarios y busca las tres formas de escribir la columna: `update … variantes … set costo = …` (con alias, con otras columnas al lado, con `set (a, costo) = …`), `insert … on conflict … do update set costo = …` y `merge … update set costo = …`. Dice en qué función está cada una, o «(suelta)» si no está en ninguna. Una migración nueva solo puede escribirlo dentro de una de las cinco funciones de `PERMITIDAS`: `fn_recalcular_costo_variante` y `fn_revertir_costo_de_entrada` (las dos puertas del libro), `corregir_costo_de_compra` (ADR-0515; su rastro es `costo_correcciones`), `catalogo_actualizar_producto` (ADR-0668, el costo declarado, solo en tallas sin costo oficial) y `fusionar_productos` (ADR-0650, ídem). Las 22 migraciones que ya escribían el costo el 2026-12-04 (25 escrituras: las versiones viejas de `corregir_salida`, `recibir_lote`, `recibir_compras` y `cerrar_produccion`, y esta misma, que lleva la línea vieja dentro del texto de su reemplazo anclado) quedan en `LEGADO` con su cuenta exacta: una escritura más en cualquiera sale rojo, y una prueba compara la lista con las migraciones una por una, así que no se pudre.

**Dónde corre.** En «Pruebas sin base» del CI (`pnpm test`), que corre en todo PR, también en uno que solo agrega una migración: `apps/web/lib/costo-solo-por-sus-puertas.test.ts` importa el escáner (su única definición), como `antes-de-declarar.test.ts` con el suyo. Sin paso nuevo en `ci.yml`. A mano: `pnpm migraciones:costo-solo-por-sus-puertas`.

**Cómo se probó.** Contra las 1.346 migraciones de esta rama: cero rojos. La prueba tiene diez casos: cada forma de escribir el costo (incluida la coma de adentro de un paréntesis), lo que no es escribirlo (`where costo = …`, `costo_dudoso`, otra tabla, un `variantes_algo`, lo que viene después del `from`, comentarios, un texto con «uno, costo = 1» adentro, el `insert` que nace con su costo), la línea que el 2026-11-04 rompió el invariante (la prueba lee la migración original de `corregir_salida`), las puertas, el legado exacto y su tope. Quince mutaciones a mano del escáner, cada una rompe una sola cosa, las matan 15 de 15 (la primera vuelta dejó viva una, `variantes_algo` tratada como `variantes`; se agregó el caso que la mata). Y tres carpetas de ejemplo con el comando real: una función que escribe el costo (rojo: archivo, línea y función), una puerta permitida (verde) y un archivo del legado con una escritura de más (rojo).

## Límites que se dejan dichos

- El candado lee texto: no ve un `update` armado con `format()` y `execute`, una función que llama a otra que sí escribe el costo, ni la API de un líder (política `variantes_write_lider`, que solo alcanza a las tallas sin costo oficial). Es una red para que un camino nuevo no entre sin que alguien lo decida, no una demostración; el disparador en la base (descartado arriba) es el siguiente paso si hace falta.
- Si la última compra se corrigió a mano (ADR-0515, `costo_correcciones`), `variantes.costo` ya no es el del libro y deshacer la tanda se detiene con «desalineado»: conservador, igual que el cierre del Taller.
- `fn_costo_variante_al` no lee `costo_correcciones`: queda anotado en el backlog, sin aprobar. (El otro retoque que se anotó, desempatar por `orden` y no por `created_at`, lo hizo `20261205143000`, ya en producción.)
- `anular_compra` y `reabrir_envio` no devuelven costo. Si deberían es otra pregunta, y sigue abierta.
- La pregunta del contador sobre qué entra al costo (la 3 de ADR-0547) no es de este cambio.
