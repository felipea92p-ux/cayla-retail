# ADR-0747 — Cambiar varias prendas que trae el cliente en una tanda, con una sola cuenta

- **Fecha:** 2026-12-15 · **Estado:** construido y probado en local (la base y la pantalla), **sin pegar en producción** (espera el OK de Felipe) ·
  rama `claude/actualizar-copia-local-9775eb`.
- **Pedido (Felipe, 2026-12-15):** «si se quiere realizar un cambio de varias prendas en una sola tanda, no se puede».
- **Decidió Felipe (2026-12-15), con las dos preguntas del diseño:**
  1. **Una sola cuenta.** Si el cliente trae varias prendas de una boleta, se compara todo lo que trae contra todo lo que se lleva y se cobra o
     devuelve UNA diferencia, con UN solo juego de comprobantes (una nota de crédito por lo devuelto y un comprobante nuevo por lo llevado).
  2. **Cada prenda que trae necesita una que se lleva** (la que sobra se devuelve aparte en Devoluciones, como dice R-37: devolver plata es lo
     último) y **todas son de la misma boleta**.
- **Sigue a:** ADR-0470 (una prenda por varias), ADR-0655 (el mismo modelo conserva su descuento), ADR-0671 (un cambio con diferencia emite sus
  comprobantes), ADR-0380 (la diferencia es contra lo pagado).
- **Ampliado por Felipe (2026-12-15), con la tanda ya armada:** «la clienta quiere cambiar dos prendas y solo llevarse una que es más cara». Una prenda
  de la tanda puede volver **sin llevarse otra por ella**, y su valor se resta de la cuenta; autorizó el cambio de esquema que eso pide (ver «Una prenda
  sin reemplazo», abajo). Sigue en pie que alguna prenda tiene que llevarse algo: si nadie se lleva nada, es una devolución.
- **Números:** ADR reservado (`reserva/adr-0747`); migraciones `20261215211000`, `212000`, `213000` y `214000` reservadas.

## El problema

Un cambio guarda UNA línea de venta que vuelve (`cambios.venta_item_id`) por una o varias que salen (`cambio_salidas`). Un cliente que trae tres
prendas de la misma boleta y se lleva otras tenía que hacer tres cambios, con tres diferencias que cobrar, tres notas de crédito y tres
comprobantes nuevos, y la cajera emparejaba a mano cada prenda con su reemplazo.

## Decisión

DECIDÍ: **una tanda es un cambio de los de siempre por cada prenda que trae, todos en una sola transacción, más un solo juego de documentos.**
`registrar_cambio_tanda` llama a `registrar_cambio_varias` una vez por cada prenda que trae. Cada cambio queda como cualquier otro: su entrada
(al piso o a cuarentena), sus salidas, su diferencia, todos sus candados y disparadores. Lo único nuevo en los datos es `cambios.tanda_id`: en el
2.º cambio en adelante, el id del 1.º. La tanda es el grupo `coalesce(tanda_id, id)`.

- **Una sola cuenta.** La diferencia de cada cambio es la de SU prenda (lo que se lleva por ella menos lo que pagó); la del conjunto es la suma.
  Un solo medio de pago para todos. El cajón se revisa al final de la transacción (`cambios_efectivo_no_negativo` es diferida): el orden de las
  prendas no importa, cuenta el neto.
- **Los documentos salen una vez, colgados del primer cambio.** `fn_documentos_del_cambio` gana una guardia: dentro de una tanda anota lo suyo
  (cambio, líneas nuevas, total nuevo) en una variable de la transacción y vuelve; al final, `fn_documentos_de_la_tanda` (la misma regla, sobre el
  conjunto) emite UN comprobante nuevo con todas las líneas y UNA nota de crédito con una línea por prenda que trae. Motivo 06 si la tanda cubre toda
  la boleta; si no, 07. Sin diferencia neta, ningún documento.
- **La pantalla la arma POR TURNOS** (Felipe, la misma tarde: «ir por turnos, ya que no se entiende cómo hacer eso ahora»). Cada prenda que trae es
  un turno, «Prenda 1 de 2», con la MISMA pantalla de un cambio de una prenda: su motivo, cómo vuelve, qué se lleva por ella (una o varias, con el
  escáner siempre atento) y su diferencia. Nadie reparte nada: lo que la cajera ve en cada turno es lo que se manda, y la base vuelve a calcular
  cada fila con sus mismas reglas. Una tira arriba dice en cuál va y cuáles están listas, y se puede saltar a cualquiera. Cada prenda lleva su
  motivo propio (`p_cambios[].motivo`; el de la tanda es el de las que no lo traen). El medio de pago es de toda la cuenta y se elige una vez, en
  la confirmación, que muestra una balanza por prenda y el total.
- **Por defecto se cambian todas.** Al abrir una compra de varias prendas desde «Prenda», todas las que se pueden cambiar vienen marcadas
  (`marcadasPorDefecto`); quien trae una desmarca las otras. Quien llega directo a UNA prenda (desde la lista o escaneándola) ve arriba «Esta compra
  tiene otra prenda: Cambiar las dos / Solo esta» (`OfertaDeTanda`): un toque, sin ir a buscar un «Agregar prenda». «Esta no se cambia» saca una
  prenda de la tanda sin perder lo armado de las demás.
- **Token.** El token de la tanda es el del primer cambio (así «revisar si se guardó» lo encuentra por la rama de siempre); los demás llevan un
  token derivado (md5 del token y su posición). El mismo token con otra tanda se rechaza (`token_reusado`).
- **Los candados (ADR-0194).** La tanda compone `registrar_cambio_varias` en todo menos en esto: antes de la primera fila toma, de una vez y en el
  orden de siempre, las líneas de la boleta por id (como las devoluciones), la caja, y las prendas que vuelven y las que salen (`fn_bloquear_en_orden`,
  con las variantes). El orden de cada llamada solo vale para sus prendas: fila por fila, dos tandas cruzadas o una tanda contra una venta normal
  terminaban en `deadlock detected` (`/chaos` 2026-12-16: 400 de 800 entre tandas y la mitad de las ventas en la carrera adversaria; con el arreglo,
  800 de 800 y 240 de 240).
- **El vigía.** INV-30 mira el conjunto: la suma de las diferencias y de lo pagado por todas las prendas, solo en el cambio que lleva los
  documentos. Un cambio de una prenda es su propio conjunto: sin cambios para todo lo de antes.

### Una prenda sin reemplazo («traer dos y llevarse una más cara»)

El caso: la blusa (pagó S/ 69.90) y la falda (S/ 74.90) por una casaca de S/ 179.90. Son dos prendas que vuelven y una que sale: el cliente paga
S/ 35.10, no S/ 110.00 y S/ 74.90 por separado. Se resuelve así, y la parte 4 de la base (`20261215214000`) lo hace posible:

- **La fila de la falda es un cambio de los de siempre con CERO prendas que salen.** Su entrada (al piso o a cuarentena), su diferencia (lo que se
  lleva por ella, que es nada, menos lo que pagó: −74.90) y `cambios.variante_nueva_id` **nulo**. Sumada a la de la casaca (+110.00) da la cuenta real.
  Los documentos no cambian de forma: UNA nota de S/ 144.80 por las dos que volvieron y UNA boleta de S/ 179.90 por la que se lleva.
- **Solo dentro de una tanda con otra fila que sí se lleva algo.** Tres candados, de afuera hacia adentro: (1) `registrar_cambio_tanda` rechaza una tanda
  donde nadie se lleva nada (`tanda_sin_prenda_nueva`: es una devolución); (2) `registrar_cambio_varias` acepta cero prendas solo con la marca que la
  tanda pone para ESA línea (`retail.tanda_fila_sin_prenda`), fuera de una tanda sigue pidiendo «Indica qué prendas se lleva»; (3) un disparador diferido
  (`cambios_sin_prenda_en_tanda`) deshace la transacción entera si una fila sin prenda nueva termina fuera de una tanda cuyo primer cambio sí se lleva
  algo. Es el candado de la base, no una validación de la pantalla.
- **El orden.** La tanda procesa primero las filas que se llevan algo y después las que vuelven sin reemplazo: el primer cambio, que lleva los documentos
  y el token, siempre es de una prenda con reemplazo.
- **Los lectores.** Casi todos leen cada cambio como `coalesce(cambio_salidas.variante_id, cambios.variante_nueva_id)`. Cinco se tropezaban con el
  nulo y se parchan con reemplazos anclados: Análisis, Demanda y el plan del piso (una prenda sin reemplazo no vende nada nuevo), los asientos (su
  costo regresa al inventario, 201 contra 691) y la actividad (dice «sin llevarse otra por ella», no «se le devolvió»). **Claure, Caja y las metas no se
  tocan:** cada fila cuenta como si fuera un cambio suelto (la de la casaca, +110.00; la de la falda, una devolución abonada a la cuenta) y sumadas dan la
  cuenta real; con todo cobrado en cuentas, Claure ve 179.90 como debe ser.
- **El vigía.** INV-31 (`cambio_sin_prenda_nueva_cuadra`): una fila sin prenda nueva tiene como diferencia exactamente lo que pagó por ella en negativo,
  no tiene prendas que salen (ni en `cambio_salidas` ni en el stock), su entrada es lo devuelto, y sigue dentro de una tanda con prenda nueva. INV-30
  sigue mirando el conjunto, ahora con sus filas sin prenda.
- **La pantalla.** En el turno de la prenda que vuelve sin reemplazo, un interruptor «No se lleva otra por esta» (solo si otra prenda de la tanda sí se
  lleva algo): esconde lo que se lleva y dice «Se resta de la cuenta S/ 74.90». Su ficha dice «Sin prenda nueva». Escanear una prenda en ese turno apaga
  el interruptor (escanear es llevársela). **«Esta no se cambia» sigue siendo otra cosa:** la prenda que el cliente se queda, fuera de la tanda.
  El medio de pago se pide si ALGUNA fila mueve plata, también cuando el neto da cero (la base lo exige por fila).

DESCARTÉ:
- **Copiar `registrar_cambio_varias` dentro de la tanda** (~200 líneas): se separaría de la original en cuanto alguien la parche (le pasó a ADR-0655
  y ADR-0671 en menos de un mes). Componer, no copiar: una regla que se agregue a un cambio llega a la tanda sola.
- **Un solo cambio con varias líneas devueltas** (una tabla hija `cambio_devueltas`): cada lector de `cambios.venta_item_id` (lo disponible, las
  devoluciones, la caja, Claure, las metas) tendría que aprender que un cambio devuelve varias líneas; el riesgo de contar una prenda dos veces es
  el de ADR-0122.
- **Que la prenda sin reemplazo apunte a la prenda de otra fila** (`variante_nueva_id` igual a la de la casaca, sin salidas): todo lector que cuenta lo
  que sale como `coalesce(cambio_salidas.variante_id, variante_nueva_id)` (Análisis, Demanda, el plan del piso) la contaría DOS veces. Con nulo, el lector
  que no se parchó falla hacia lo seguro: una unión interna la deja fuera, un filtro la ignora.
- **Una tabla `cambio_devueltas` con varias líneas devueltas en un solo cambio** y **mandar la prenda que sobra por Devoluciones**: lo primero obliga a
  cada lector de `cambios.venta_item_id` a aprender que un cambio devuelve varias líneas (el riesgo de contar una prenda dos veces, ADR-0122); lo
  segundo es otra aprobación, otro reembolso y dos cuentas donde Felipe pidió una.
- **Prenda por prenda** (cada una con su diferencia y sus documentos): lo que ya existía y lo que Felipe no quería.
- **Repartir lo que se lleva entre las prendas que trae con un algoritmo** (la primera versión de esta misma ADR, `emparejarSalidas`): la cajera veía
  una sola lista de lo que se llevaba y no entendía a qué prenda correspondía cada una, ni cómo agregar la segunda («sí o sí tienes que hacer clic
  en agregar prenda y eso confunde»). Los turnos lo dicen sin que nadie tenga que adivinar.

SE ROMPE SI:
- Alguien agrega otra salida de `registrar_cambio_varias` (otro `return`) que se salte `fn_documentos_del_cambio`: la tanda no encontraría lo anotado de
  ese cambio y se rechaza entera («La tanda no reunió…»), sin dejar nada.
- Se arma una tanda por otro camino que no pone `tanda_id`: el vigía vería los cambios que siguen al primero como cambios con diferencia y sin documentos.
- Alguien escribe un lector nuevo de `cambios.variante_nueva_id` (o de `coalesce(cambio_salidas.variante_id, variante_nueva_id)`) sin pensar en el nulo: una
  unión interna lo deja fuera (bien) y un `left join` lo contaría como una venta de «nada» (mal, como los tres que se parchan en la parte 4). INV-31 mira las
  filas sin prenda nueva, no a quien las lee.
- **Lo que queda provisional (decisión de Felipe, ADR-0671):** `fn_diferencias_de_cambio` (la fuente de las metas, todavía sin lector) cuenta la diferencia
  de cada cambio con su signo: en una tanda con una prenda que sube y otra que baja (o que vuelve sin reemplazo), suma a quien atiende lo que sube y le resta a quien vendió lo que
  baja, en vez del neto. No cambia ninguna cifra que alguien mire hoy.

## Pruebas

- `pnpm pruebas:registrar-cambio-tanda` (hasta el caso 25, ROLLBACK): dos prendas por dos con la suma de las diferencias; los documentos salen una vez (una
  boleta nueva y una nota 06 con las dos prendas, nuevo − nota = la diferencia, ningún otro cambio con documentos); una fila sube y otra baja en
  efectivo; todo o nada (si una prenda falla no queda nada, y la marca de tanda no se pega); el mismo token no duplica y con otra tanda se rechaza;
  «revisar si se guardó»; una sola boleta, de 2 a 10 prendas; boleta sin aceptar (la nota queda por emitir y el barrido la emite una vez); nota 07 con
  solo las prendas de la tanda; prenda con defecto a cuarentena; sin diferencia, sin documentos; un regalo; venta de prueba; INV-30 sobre el conjunto;
  y un cambio suelto después de una tanda sigue emitiendo; y cada prenda con su propio motivo (una por talla, otra por defecto: solo esa va a
  cuarentena, y un defecto que vuelve al piso se rechaza sin dejar nada). **La prenda sin reemplazo** (casos 18 a 22): dos por una más cara con la
  fila nula, sus salidas en cero y su diferencia en negativo; los documentos una vez (una nota por las dos, una boleta por la que se lleva);
  una tanda donde nadie se lleva nada se rechaza; fuera de una tanda no se puede (sin marcas, con una sola marca, y forzando las dos lo para el
  disparador diferido); dos por una más barata en efectivo (neto −44.90 y el cajón lo refleja); la actividad, los asientos (201 y 691 por el costo
  de la que volvió), Análisis, Demanda y el plan del piso corren sin tropezar; e INV-31 grita si se rompe la diferencia o se saca la fila de su tanda.
  `vigia_invariantes` (31 invariantes) en verde sobre una copia limpia. **Casos 23 y 24, con dos sesiones:** la tanda pide sus candados (prendas y
  líneas) en orden antes de su primera fila, contra otra sesión que los toma en orden. **Caso 25:** la vista previa rechaza diez formas mal armadas
  con su mensaje.
- Las suites vecinas, contra una copia de la base con todo aplicado: `registrar_cambio` (29), `registrar_cambio_varias` (26),
  `cambio_con_comprobantes` (24), su vigía (34), `cambio_mismo_modelo`, `cambio_sin_precio`, `patrimonio_cambios`, `candado_dinero_caja_cambios_devoluciones`,
  `vigia_invariantes`, `actividad`: todas en verde.
- Web: `lib/cambio-tanda-reglas.test.ts` (la cuenta de cada fila y su suma, los parámetros con su motivo, las revisiones, lo marcado por defecto, el
  turno que queda al sacar una prenda y la oferta de cambiar todas), y el conjunto entero en verde.
- A mano, en el navegador (escritorio y 375 px), contra la base local: (1) una compra de tres prendas abierta desde su tarjeta: las tres vienen marcadas;
  (2) «Esta no se cambia» deja dos turnos; (3) llegar a una prenda suelta de una compra de dos muestra «Cambiar las dos»; (4) dos prendas, cada una con su
  motivo (`talla_chica` y `talla_grande` en la base), sin diferencia: dos cambios, el segundo con `tanda_id`; (5) blusa por pantalón y falda por falda
  beige: «Total a cobrar S/ 30.00» con el medio elegido una vez, UNA nota de crédito por S/ 144.80 y UNA boleta nueva por S/ 174.80, y el ticket lo dice;
  (6) a 375 px las fichas y las balanzas caben sin desborde; (7) **blusa y falda por una casaca**, con «No se lleva otra por esta» en la falda: «Total a
  cobrar S/ 35.10» (S/ 110.00 y −S/ 74.90), una nota de S/ 144.80 y una boleta de S/ 179.90, la fila de la falda con `variante_nueva_id` nulo, y la
  lista de compras dice «Cambiada sin llevarse otra: su valor sumó a la cuenta»; a 375 px el interruptor y la balanza caben sin desborde.

## La prueba en el sandbox de Lucode (pendiente, antes de fusionar)

Qué falta probar: **una nota de crédito 07 con DOS líneas** y su boleta nueva. Se hace en local, como la de ADR-0671 (la vista previa de Vercel no
tiene la clave). La compra de prueba tiene **tres** prendas y el cliente trae dos: si trajera todas, saldría una nota 06 y no la 07.

**La clave es la misma del sandbox y de producción** (una por RUC). Lo único que la vuelve prueba es `LUCODE_ENTORNO=sandbox`, que además es el valor
cuando la variable falta. Con `produccion` los documentos irían a SUNAT de verdad.

1. **Felipe** agrega en `apps/web/.env.local` estas dos líneas (la clave se copia del panel de Lucode; no se pega en el chat):
   `LUCODE_TOKEN=…` y `LUCODE_ENTORNO=sandbox`.
2. **Antes de emitir** se comprueba que el entorno sea `sandbox` y se reinicia la web local para que lea las variables.
3. **Base local:** se archivan las series de Tienda Lima (boleta y nota de crédito) y se crean `B092` y `BC92` (las `B091` y `BC91` ya se usaron en la
   prueba de ADR-0671). Ensayado en una transacción que se revirtió: sale `B092-1`, `BC92-1` (07, dos líneas, S/ 154.80) y `B092-2` (S/ 179.90).
4. **Vender** (Tienda Lima, caja abierta): Blusa Emma negra M, Falda Renata negra M y Pantalón Carla negro 30, con boleta y sin documento. Esperar a que
   la boleta diga **Aceptado**.
5. **Cambios** con esa boleta: traer la blusa y la falda. Por la blusa se lleva la Casaca Xime negra M; en la falda, «No se lleva otra por esta».
   Total a cobrar S/ 25.10. Confirmar.
6. **Listo si** la nota `BC92-1` (motivo 07, dos líneas) y la boleta `B092-2` quedan **Aceptado**, y el vigía (INV-30 e INV-31) sigue en cero.
   Si SUNAT rechaza algo, no se fusiona: se anota el mensaje y se corrige.
7. **Al terminar** se devuelven las series de la base local y Felipe quita las dos líneas de `.env.local`.

## Producción

**Base pegada en producción el 2026-12-16** (Felipe lo pidió). Cada parte llevó al final una comprobación que la deshacía si alguna función no quedaba
con el mismo cuerpo que la probada; las 12 quedaron idénticas y el vigía (INV-30 e INV-31) en cero sobre los 45 cambios que había. De la parte 3 se
escribieron solo INV-30 e INV-31: las otras 29 ya estaban iguales. **Sigue pendiente, antes de publicar la web,** lo mismo que se hizo con ADR-0671:
**la primera nota 07 con DOS prendas** se prueba en el sandbox de Lucode (hasta hoy solo se transmitió una con una prenda). Las partes, en el orden en
que se pegaron:
1. `20261215211000_cambio_tanda_parte1_columna.sql`: `cambios.tanda_id` y su índice (un `alter table` de una tabla chica, solo).
2. `20261215212000_cambio_tanda_parte2_funciones.sql`: la guardia de `fn_documentos_del_cambio`, `fn_documentos_de_la_tanda`, `registrar_cambio_tanda`,
   `previsualizar_documentos_tanda` y `registrar_cambio_tanda` en `fn_resolver_intento` (dos reemplazos anclados que se reconocen puestos).
3. `20261215213000_cambio_tanda_parte3_vigia.sql`: INV-30 mira el conjunto y se suma INV-31 (siembra completa regenerada; su línea base se rearma en la próxima corrida).
4. `20261215214000_cambio_tanda_parte4_sin_reemplazo.sql`: **dos partes.** La 1 quita el `not null` de `cambios.variante_nueva_id` (un `alter table` de una tabla en uso: la
   única que la toma) y crea el disparador diferido; la 2 son funciones (`registrar_cambio_varias` acepta cero prendas con la marca de la tanda, y los cinco
   lectores parchados con reemplazos anclados que se reconocen puestos). Se pega parte por parte. **Es un cambio de esquema de producción: lo autorizó
   Felipe para construirlo y para pegarlo.**

El orden con la web no importa si la base va primero: sin la función, la pantalla de una tanda diría el error de la base. **Si la web llega antes
que la base, Cambios sigue como antes con una prenda; con dos, «registrar_cambio_tanda» no existe y el cambio no se guarda (error claro, sin
efectos).** La base ya está primero. Falta refrescar el volcado y correr `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
