# ADR-0739 — El Taller como centro de inversión: cuánto rinde, cuánto tiene que entregar y qué ve en su teléfono

- **Pegado en producción (2026-12-10):** todas las migraciones de este ADR ya están en producción (PR #2131): donde abajo dice «sin pegar», era antes de esa fecha. Se pegaron en orden de versión, cada una en su transacción, después de un ensayo en producción que terminó en excepción a propósito (383 de 383 huellas esperadas); al terminar, las mismas 383 coinciden.
- **Fecha:** 2026-12-08 · **Estado:** **decidido por Felipe (2026-12-08). La 8a (cuánto rinde en el Balance) está construida y probada en local:
  migración `20261208225000_lo_que_rinde_el_taller.sql` y prueba `pnpm pruebas:lo-que-rinde-el-taller`, sin pegar. La 8b (su equilibrio y el
  cambio de sus ventas en el Resumen) también, solo en la web. La 8c (Escenarios con una sola tienda) también: migración
  `20261208232000_entregas_del_taller_por_tienda.sql` y prueba `pnpm pruebas:entregas-del-taller`, sin pegar. La 8d (corregir el mes normal y el
  margen) también: migración `20261208233000_parametros_del_taller.sql` y prueba `pnpm pruebas:parametros-del-taller`, sin pegar. La 9 (las ventas
  del Taller en su teléfono) también: migración `20261208234000_ventas_del_taller.sql` y prueba `pnpm pruebas:ventas-del-taller`, sin pegar.** Son las actividades 8 y 9 de
  la opción A (ADR-0733).
- **Números reservados (ADR-0381):** ADR-0739 y las migraciones `20261208225000`, `20261208232000`, `20261208233000` y `20261208234000` (`pnpm
  reservar`, rama `claude/business-units-empresa-40d327`).
- **Complementa:** ADR-0733 (el precio del Taller), ADR-0734 (la venta interna; su decisión 20 dejó para aquí ver al Taller como un negocio
  completo) y ADR-0738 (el reparto con tres candados; lo a prueba en la 2097).

## El problema

Desde la 3b el Taller vende a las tiendas (ADR-0734), y desde la actividad 7 decide qué les manda, con tres candados (ADR-0738). Felipe decidió el
2026-12-04 que decide también sus máquinas y su local (respuesta 3 del informe): es un **centro de inversión**, la unidad que responde por su
utilidad y por el capital que usa. Pero el ERP lo seguía mirando como antes de vender:
- en el Balance de cada sede, su «rinde» decía «sin medir», y su mercadería no contaba la tela, las órdenes a medio hacer ni lo que está a prueba
  en las tiendas;
- en el Resumen, su equilibrio decía «todavía no se calcula» y no se veía cómo cambiaron sus ventas;
- en Escenarios, que una sola tienda venda más no le llegaba al Taller.

## Lo que decidió Felipe (2026-12-08)

**1. Lo que tiene metido el Taller es «todo lo suyo».**
- DECIDÍ: sus máquinas (a su valor de hoy, ya restado el desgaste), la tela y los avíos del estante (241), lo gastado en las órdenes a medio hacer
  (231), sus prendas en el almacén y lo que le costó lo que está a prueba en las tiendas (2097), menos sus facturas por pagar.
- DESCARTÉ: contarlo como una tienda (solo máquinas y prendas). Comprar tela de más no bajaría su rinde: acumular tela parecería gratis.
- SE ROMPE SI la tela se compra y se anota fuera del Taller sin pasar por un gasto o un comprobante (un regalo de un proveedor, una tela que vuelve
  de una tienda): no entra a la 241 y el rinde sale más alto de lo que es.

**2. Lo que ve el Taller en su teléfono: ventas y cobros.** (Actividad 9.)
- DECIDÍ: este mes, cuánto entregó a cada tienda, cuánto ya cobró, cuánto sigue a prueba, lo devuelto y si le alcanza para su mes; sin sus gastos
  uno por uno.
- DESCARTÉ: su resultado completo (mostraría la planilla del Taller a quien tenga el teléfono) y solo la lista de entregas (no sabría cuánto le
  falta cobrar ni si su mes se paga).
- SE ROMPE SI alguien del Taller necesita ver un gasto para entender por qué no le alcanza: lo pregunta a quien ve Finanzas.

**3. La actividad 8 se parte en cuatro cortes, y la 9 va al final:** 8a, cuánto rinde en el Balance; 8b, su equilibrio y el cambio de sus ventas en
el Resumen; 8c, Escenarios con una sola tienda; 8d, corregir el mes normal y el margen del Taller sin abrir el precio de una orden.

## Lo que decidió la arquitectura

**4. La misma cuenta que una tienda.** El rinde del Taller es la utilidad del mes ÷ lo invertido, a 4 decimales, si lo invertido es más que cero.
- DESCARTÉ: el beneficio residual (la utilidad menos un cargo por el capital a una tasa). Pide una tasa que hoy nadie fijó, y pondría al Taller con
  otra regla que las tiendas: el Balance dejaría de comparar sedes con la misma vara.
- SE ROMPE SI el Taller deja de comprar una máquina que conviene porque bajaría su rinde de este mes (el defecto conocido del ROI). Con un solo
  Taller lo decide Felipe mirando; con varios centros que compiten por capital, convendría el residual.

**5. La tela, las órdenes y lo a prueba se leen del diario.** Su saldo al corte: el de arranque más lo asentado desde el arranque, como el
Balance general. Una línea de esas cuentas anotada fuera de un Taller (o sin sede), y el saldo de arranque, van al primer Taller (el mismo que usan
los pagos del Taller, `20261107021000`).
- DESCARTÉ: armarlas de nuevo con los lotes de tela y las órdenes, como la mercadería sale del stock. La 241 y la 231 no tienen otro registro que el
  diario, y una segunda cuenta de lo mismo se separaría de la primera sin que nadie lo viera.
- SE ROMPE SI el Resumen pasa de un segundo: el mes abierto del diario se rearma dos veces (el estado de resultados y esto). Solo se lee si en la
  lista hay un Taller, y los meses cerrados salen de su foto (`diario_cerrado`).

**6. Una sede que debe más de lo que tiene no «rinde».** Con lo invertido en cero o menos, la pantalla dice «Debe más de lo que tiene: no hay
rinde que medir», y la recomendación de una sede deja de decir «Lo invertido rinde». La sede que no devuelve lo invertido puede ser el Taller.

## La 8a, como quedó (2026-12-08)

Migración `20261208225000_lo_que_rinde_el_taller.sql` y prueba `pnpm pruebas:lo-que-rinde-el-taller` (18 casos y un control que ve la regresión),
sin pegar.
- **La base:** `fn_balance_por_tienda_de` y `fn_balance_por_tienda` suman tres columnas al final: `telas` (241), `en_proceso` (231) y `a_prueba`
  (2097), con cifra solo en un Taller. Entran a lo invertido y el Taller tiene su rinde. La firma cambia, así que las dos se borran y se crean.
  `fn_balance_general` con una sede lista esas tres líneas cuando tienen cifra.
- **La web:** «Lo que tiene una sede» es una sola función (`tieneLaSede`, `lib/balance-reglas.ts`). La usan la página del Balance y Estados
  financieros. En la tabla de sedes, la mercadería del Taller suma todo lo suyo, con una línea al pie que lo dice. Mirando el Taller solo, sus
  prendas (en su almacén y a prueba) y su «Tela, avíos y órdenes en curso» van aparte. El archivo para el contador separa las dos columnas.
- **Medido en local** (base de prueba con un arranque de demo): el Taller tiene 26,342.76 en prendas, 49.08 a prueba, 470.00 de tela y 166.93 en
  órdenes. Su mercadería suma 27,028.77, y con 37,453.20 de facturas lo invertido da −10,424.43 al céntimo, igual que la base.

## La 8b, como quedó (2026-12-08)

Solo web, sin migración.
- **Su equilibrio** (`lib/equilibrio-mes-reglas.ts`): el Taller tiene el suyo, con la misma cuenta que una tienda (sus gastos del mes entero ÷ su
  margen %), dicho «a las tiendas»: «Te faltan S/ X vendidos a las tiendas para pagar todo lo de diciembre», «Desde ahí, cada S/ 100 que les
  vendes a las tiendas te dejan S/ M». Sin ventas o sin margen, lo dice con sus palabras («Revisa el precio del Taller»). La tarjeta del mes ahora
  muestra el motivo cuando el equilibrio no se puede calcular también en el Taller.
- **El cambio de sus ventas** (`ResumenFinanzas.tsx`): la flecha contra el mes pasado sale también en el Taller.
- **Lo que más se movió** (`lib/resumen-cambios-reglas.ts`): si este mes gana, el titular dice «Te deja», como la pregunta del Resumen; si no,
  «Cuesta». El veredicto del cambio de ventas habla de él: «El Taller gana más porque les vende más a las tiendas (+14 %)…».
- **Sin IGV** (`ventaParaDecir`, `lib/igv-ventas-reglas.ts`): con ventas y ni un sol de IGV, la cifra se rotula «sin IGV». Antes el Taller salía
  «con IGV» sin llevarlo.
- DECIDÍ: «vendidos a las tiendas», no «cobrados». Desde la 7b lo que el Taller cuenta como venta es lo cobrado (lo pedido y lo a prueba que ya se
  vendió); lo a prueba sin vender no es venta, así que «vender» es exacto.
- SE ROMPE SI el Taller empieza a venderle a otras tiendas de afuera (respuesta 9 del informe): sus ventas llevarían IGV y la frase «a las tiendas»
  dejaría de ser toda la verdad.

## La 8c, como quedó (2026-12-08)

Migración `20261208232000_entregas_del_taller_por_tienda.sql` y prueba `pnpm pruebas:entregas-del-taller` (6 casos), sin pegar.
- **La base:** `fn_entregas_del_taller(desde, hasta)` dice, por tienda, lo que el Taller le entregó a su precio menos lo que le devolvió: la 1699
  del lado de la tienda en el diario (la venta interna la abona, la vuelta la carga). Lo que suman las tiendas es lo que el Taller tiene en la 1699.
- **La web:** «¿Y si…?» lee esas entregas del mismo mes de partida (`getEntregasDelTaller`) y `factorDelTaller` mueve al Taller con la parte de la
  tienda elegida: si TRU se llevó el 75 % y vende 10 % más, el Taller vende 7,5 % más; si TRU cierra, pierde ese 75 %. «Venta interna» se mueve
  con él. Sin la lectura (la base aún no la tiene o no responde), una sola tienda no le llega al Taller, como antes: no se pierde nada.
- DECIDÍ: la parte de cada tienda en lo **entregado**, no en lo cobrado. DESCARTÉ partir la 7019 por tienda: la vuelta se asienta en el
  movimiento del Taller y no dice a qué tienda va sin una segunda regla. SE ROMPE SI una tienda recibe mucho a prueba y vende poco: su parte en lo
  entregado pesa más que en lo cobrado, y la palanca le pasa al Taller algo de más.

## La 8d, como quedó (2026-12-08)

Migración `20261208233000_parametros_del_taller.sql` y prueba `pnpm pruebas:parametros-del-taller` (14 casos, con dos personas a la vez), sin pegar.
Ficha: `docs/milimetro/precio-del-taller.md` (2026-12-08).
- **El hallazgo:** el margen con que arranca el sugerido (10 %, Felipe 2026-12-04) no se podía cambiar desde ninguna parte: `fijar_precio_taller`
  guarda el margen de cada precio, nunca el de arranque. Y el mes normal solo se corregía mientras se ponía el precio de una orden.
- **La base:** `fn_parametros_taller` lee las dos cifras y quién las cambió; `guardar_parametros_taller` las cambia, firma con el responsable y deja
  cada cambio en `configuracion_historial`. Guardar lo mismo no deja nada; dos personas a la vez se esperan y su historia encadena.
- **La web:** «Precio sugerido» en la cabecera de Producción ▸ Órdenes abre una hoja con las dos cifras (el mes normal, opcional), quién y
  Guardar. El error de una cifra sale al dejar el campo. Lo opcional lo dice su etiqueta.
- DECIDÍ: el mismo permiso que poner el precio (el líder, o quien ve Producción parado en el Taller). DESCARTÉ solo el líder: el Taller decide su
  precio (centro de inversión) y estas cifras son de cómo lo calcula. SE ROMPE SI alguien del Taller sube el margen para cobrarles más a las
  tiendas: sube el sugerido, pero el precio lo fija una persona con su motivo, y la tienda devuelve lo que no vende (ADR-0738).
- **Medido en el navegador** (base de prueba, parado en el Taller): la hoja lee 10 % y el mes vacío; guardar 700 y 12 deja dos filas en la
  historia; cinco toques seguidos a «Guardar» dejan un solo cambio; la × aparece solo si no pudo leer.

## La 9, como quedó (2026-12-08)

Migración `20261208234000_ventas_del_taller.sql` y prueba `pnpm pruebas:ventas-del-taller` (9 casos), sin pegar. Ficha: `docs/milimetro/ventas-del-taller.md`.
- **La base:** `fn_ventas_del_taller(taller, mes)`, con el permiso de Producción (la gente del Taller no tiene «Reportes financieros»): por tienda, lo
  entregado y lo devuelto (la 1699 de la tienda), lo cobrado y su costo (la 7019 y la 691 del Taller) y lo que sigue a prueba (la 4697, desde la
  primera caja). Cada línea del Taller va a su tienda por la línea de la tienda del mismo asiento, o por su movimiento (lo a prueba que se vendió).
  Lo cobrado de todas cuadra con la 7019 del mes. El gasto de un mes va en una sola cifra (la regla del precio sugerido), sin la planilla aparte.
- **La web:** Producción ▸ Ventas (`/produccion/ventas`), en el menú después de Órdenes, para quien trabaja en el Taller y para el líder (sin
  `verDinero`). El mes en la URL (`?m=`); tres cifras («Cobrado», «Sigue a prueba», «Para pagar tu mes») y la tabla por tienda, que en el
  teléfono pone el rótulo delante de cada cifra. «Para pagar tu mes» usa la cuenta del equilibrio de todo el ERP (`puntoDeEquilibrio`, a la
  centena de arriba). Su guía interactiva y su línea en el menú (la fotografía del menú cambió a propósito).
- DECIDÍ: el gasto del último período con planilla, no el del mes en curso. DESCARTÉ el del mes en curso: a mitad de mes la planilla no está y
  «ya te alcanza» sería falso. SE ROMPE SI la planilla deja de llegar desde Dynamic: la tarjeta dice «Falta la planilla del Taller para saberlo».
- **Medido en el navegador** (base de prueba, parado en el Taller, diciembre): cobrado S/ 192, a prueba S/ 144, Trujillo con 336 entregados; a
  375 px no desborda y cada cifra de la tabla lleva su rótulo.

## SQL para producción

En orden, después de la 7c (`20261208205000`), en cualquier ventana: no lo lee nada de lo anterior.
1. **`20261208225000_lo_que_rinde_el_taller.sql`**, una sola parte. Borra y crea dos funciones de lectura y reemplaza por ancla dos líneas de
   `fn_balance_general`. Sin políticas, sin `alter` de tablas y sin `drop trigger`. Se puede pegar dos veces.
   - Antes, preguntar: `select count(*) from pg_proc where proname = 'fn_balance_por_tienda_de' and pronamespace = 'retail'::regnamespace;` → 1.
   - Después, comprobar: `select pg_get_function_result('retail.fn_balance_por_tienda(date)'::regprocedure) like '%a_prueba numeric%';` → true.
   - Si después se vuelve a pegar `20261114005000`, falla («cannot change return type»): se vuelve a pegar esta después.
2. **`20261208232000_entregas_del_taller_por_tienda.sql`**, una sola parte, en cualquier momento después de la 7c. Crea una función de lectura.
   - Después, comprobar: `select count(*) from pg_proc where proname = 'fn_entregas_del_taller' and pronamespace = 'retail'::regnamespace;` → 1.
   - Mientras no esté, «¿Y si…?» funciona como antes (la web la pide y, si falla, sigue sin ella).
3. **`20261208233000_parametros_del_taller.sql`**, una sola parte, en cualquier momento después de la 3a. Crea dos funciones.
   - Después, comprobar: `select count(*) from pg_proc where proname in ('fn_parametros_taller', 'guardar_parametros_taller') and pronamespace = 'retail'::regnamespace;` → 2.
   - Mientras no esté, la hoja «Precio sugerido» dice que no pudo leer y no guarda nada.
4. **`20261208234000_ventas_del_taller.sql`**, una sola parte, después de la 7c. Crea una función de lectura.
   - Después, comprobar: `select count(*) from pg_proc where proname = 'fn_ventas_del_taller' and pronamespace = 'retail'::regnamespace;` → 1.
   - Mientras no esté, Producción ▸ Ventas dice que no pudo leer las ventas.
