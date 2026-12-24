# Prendas en consignación (BHKM): etiquetar sin catálogo y que la plata no sea de CAYLA

**Estado:** análisis con las decisiones de negocio de Felipe (2026-12-21, tres rondas de preguntas). **Nada construido, nada en la base.**
Lo que falta para construir es su OK al camino recomendado y el visto del contador en tres puntos (al final).
**Relacionados:** ADR-0179 (prenda sin registrar: vender sin catálogo), ADR-0180 y ADR-0463 (la etiqueta de precio y su encabezado por
empresa), ADR-0558, ADR-0560 y ADR-0638 (CLAURE: consignación, fuera de las cifras de CAYLA, IGV que pone CAYLA), ADR-0670 (estación de
impresión), ADR-0306 (un módulo es una entrada del menú).

## El problema

Una persona (hoy un solo dueño, **BHKM**) deja prendas suyas para que CAYLA las venda en sus tiendas. La plata de lo vendido es del dueño y se
le paga después. Hoy el ERP solo tiene dos formas de poner una prenda en la tienda, y ninguna sirve:

- **Darla de alta en el catálogo** (Nuevo producto): de 1 a 2 minutos por prenda, una ficha de producto por cada prenda única, y la venta
  cuenta como ingreso de CAYLA en Finanzas, metas, Rendimiento y el club.
- **Venderla como «Prenda sin registrar»** (ADR-0179): no tiene etiqueta ni código, y en caja se inventa la descripción y el precio en hora
  punta. Además entra a la cola de almacén, que espera unirla a una prenda del catálogo que no va a existir nunca.

Lo que se pide: **etiquetarla al instante** (precio y categoría, más talla y color) sin pasar por el catálogo, y que el sistema sepa que lo
cobrado **no es de CAYLA**.

## Lo que decidió Felipe (2026-12-21)

| Pregunta | Respuesta |
|---|---|
| ¿Cuánto se le devuelve al dueño? | **El 100 %** de lo que pagó el cliente. CAYLA no se queda con comisión. |
| ¿Cómo se le paga? | **Se acumula** un saldo y se le paga cuando viene, en efectivo o por transferencia, anotando cada pago. |
| ¿Quién pone el IGV (la boleta sale con el RUC de CAYLA)? | **CAYLA.** Confirmado con el número a la vista: de cada S/ 100, CAYLA pone S/ 15.25 de IGV, y además la comisión del POS si pagan con tarjeta. |
| Descuento en caja o campaña | **Lo asume el dueño**: se le paga lo que el cliente realmente pagó. |
| ¿Qué dice arriba la etiqueta? | **«BHKM»**, en letras notorias: no hay SKU y las colaboradoras tienen que ver al toque que esa prenda es distinta. |
| ¿Qué se anota al etiquetar? | **Categoría, talla, color y precio.** |
| Devolución o cambio del cliente | **Como cualquier prenda**: la prenda vuelve a la tienda y el saldo del dueño baja. |
| ¿BHKM es una sigla o un dueño? | **Es un solo dueño**, por ahora. |
| Si se pierde, se la roban o se daña | **CAYLA le paga el precio de la etiqueta.** Es una pérdida de CAYLA. |
| ¿Suma a metas, Rendimiento y el club? | **No, y tampoco a los ingresos ni a ninguna cifra de CAYLA.** |

**Lo que eso significa en plata, con un ejemplo.** Una prenda de BHKM se vende en S/ 100:

| | Monto |
|---|---|
| Lo que paga el cliente | S/ 100.00 |
| Lo que CAYLA le debe a BHKM | S/ 100.00 |
| IGV que CAYLA le paga a SUNAT (100 ÷ 1.18 × 0.18) | S/ 15.25 |
| Comisión del POS, si pagó con tarjeta (~4 %) | ~S/ 4.00 |
| **Lo que gana CAYLA** | **−S/ 15.25 (−S/ 19.25 con tarjeta)** |

Vender lo de BHKM es, a propósito, un costo para CAYLA. El sistema no lo esconde: sale en Finanzas como un gasto con nombre propio.

## Lo que ya existe y se reusa

- **Vender una línea sin catálogo** (ADR-0179): `registrar_venta` ya acepta una línea con la variante centinela «Cargo especial», precio
  libre y `descripcion_libre`. Esa línea **no mueve stock** y el comprobante la manda a SUNAT con su descripción
  (`apps/web/lib/transmision-reglas.ts:102`). La consignación usa el mismo camino con una centinela propia.
- **El modal «Etiqueta en vivo»** de la prenda sin registrar (`apps/web/components/PrendaSinRegistrarModal.tsx`): categoría con su ícono, las
  tallas de esa categoría con las habituales adelante, color y precio, con la etiqueta armándose al lado. La pantalla de etiquetar sale de
  ahí.
- **La etiqueta de precio** (`apps/web/components/EtiquetaPrecio.tsx`, 40,1 × 62 mm, ADR-0180): el encabezado ya cambia por empresa
  (colibrí para CAYLA, el nombre para CLAURE, ADR-0463), y el QR lleva el código que lee la caja. «BHKM» es un encabezado más.
- **La estación de impresión** (ADR-0670, y el PR #2164 abierto hoy, con el ayudante de Windows): la tanda de BHKM se imprime por la
  misma cola, sin nada nuevo.
- **«Esta línea no es de CAYLA»**: en producción, **33 funciones** dejan fuera lo de CLAURE preguntando
  `retail.fn_item_es_de_claure(venta_item, sede, fecha)` (consultado en vivo hoy: Inicio, Observatorio, Rendimiento, metas, Comercial,
  Análisis, club, ficha del cliente, Historial, Pérdidas…). Dos de ellas (`fn_lineas_de_claure` y `fn_claure_de_hoy`) son la cuenta con
  Claudia; las otras 31 son filtros.
- **El Diario se corrige en un solo lugar** (ADR-0558 y ADR-0560): `fn_asientos_claure` se une a `fn_asientos` con una línea y reclasifica
  lo vendido de CLAURE de «Ventas» (7011) a lo que se le debe. Estado de resultados, Resumen, Balance y Cierre de mes leen el Diario y
  quedan bien solos.
- **Pagar a un tercero**: `movimientos_dinero` ya tiene el tipo `pago_claure`, que sale de un banco, es append-only y lo registra solo el líder
  (`supabase/migrations/20261029011000_pagar_a_claure.sql`). En efectivo, Caja ya tiene salidas de caja que se clasifican
  («¿Qué fue esta salida?», `apps/web/lib/clasificar-egreso.ts`).

## Tres caminos

**A. «Prenda BHKM»: una fila por prenda física, fuera del catálogo y del stock (recomendado).** Una tabla propia guarda cada prenda
etiquetada, con su código (`BHKM-0042`), su sede, categoría, talla, color, precio y estado. La caja la escanea y la vende con una
centinela, como la prenda sin registrar.
- Ganas: se etiqueta en segundos. El catálogo, el stock, Existencias, la tienda online y los motores de decisión no se enteran de que
  existe. No se puede vender dos veces, porque la prenda está en una fila con su estado. Y cuando llegue un segundo dueño es una fila más.
- Pagas: es una pieza nueva (dos tablas y unas cinco funciones), y hay que parchar `registrar_venta`, devoluciones y cambios, que son las
  funciones más delicadas del sistema. Un conteo de piso no la ve, salvo que se le enseñe (paso 5).

**B. BHKM como tercera «empresa», con una ficha de catálogo automática por prenda.** Se reusa lo de CLAURE: `productos.empresa_id`,
`stock_dueno` y el dueño en cada movimiento.
- Ganas: el stock, los conteos, los traslados, las devoluciones y los cambios funcionan sin parches.
- Pagas: llena el catálogo de fichas de una sola unidad («Blusa M beige BHKM» × 200). Además, sumar BHKM a una sede la vuelve «sede con dos
  empresas» (ADR-0542): desde ese día **cada alta, ajuste y recepción de esa tienda pregunta «¿De quién es?»**. Y la cuenta con Claudia
  (`fn_lineas_de_claure`) empezaría a sumar las ventas de BHKM, porque la regla de CLAURE es «cualquier empresa que no sea la casa». Es
  rehacer ADR-0542 para algo que Felipe pidió justamente sin catálogo.

**C. Solo una casilla «Es de BHKM» en la prenda sin registrar.** Sin etiqueta: la caja anota categoría, talla, color y precio al cobrar.
- Ganas: es lo más barato de construir.
- Pagas: no hay etiqueta, que es lo que se pidió. Nadie sabe qué prendas de BHKM hay en la tienda ni cuáles faltan, el precio lo decide
  quien cobra y una pérdida no se puede pagar porque nunca se supo que la prenda estaba.

**DECIDÍ: A.** Es lo único que cumple las cuatro cosas del pedido a la vez: etiquetar al instante, no pasar por el catálogo, no vender dos
veces la misma prenda y que la plata no sea de CAYLA.
**DESCARTÉ: B**, porque convierte a cada tienda donde esté BHKM en una sede de dos dueños y llena el catálogo. **DESCARTÉ: C**, porque no
hay etiqueta ni control de lo que hay en la tienda.

## El camino recomendado, pieza por pieza

### 1. Los datos

```
retail.consignantes            -- hoy una fila: BHKM
  id, nombre, sigla ('BHKM', única, 2 a 6 letras mayúsculas), celular, activo, siguiente_numero

retail.prendas_consignadas     -- una fila por prenda física
  id, consignante_id, codigo ('BHKM-0042', único), ubicacion_id (la sede donde está),
  categoria_id, talla_id, color_codigo, precio (> 0),
  estado: en_tienda | vendida | devuelta_al_dueno | perdida,
  venta_item_id (único; obligatorio si y solo si está vendida),
  monto_perdida (obligatorio si y solo si está perdida),
  etiquetada_por (fn_actor_persona_id), created_at

retail.prendas_consignadas_historia   -- append-only: etiquetada, precio_cambiado, vendida,
  prenda_id, evento, venta_item_id,  --   devuelta_por_cliente, anulada, devuelta_al_dueno, perdida
  monto, persona_id, created_at
```

- **Por qué una tabla de dueños con una sola fila:** la sigla, el nombre y el número siguiente viven en un lugar, no escritos en el código.
  Mientras haya un solo dueño, ninguna pantalla pregunta «¿de quién es?»: la pregunta aparece sola cuando haya dos. Es una tabla chica, no
  una construcción para un volumen que no existe (principio 5).
- **Cero estados imposibles (principio 2), con candados en la base y no en la pantalla:** no hay vendida sin su línea de venta, ni una línea
  de venta con dos prendas, ni una prenda vendida dos veces (la fila se bloquea al vender y tiene que estar `en_tienda` y en esa sede), ni
  precio 0.
- **El saldo con BHKM se calcula, no se guarda** (principio 4, como con Claudia): lo cobrado en sus líneas vigentes, más sus pérdidas, menos
  lo pagado.
- **No entra a `stock` ni a `movimientos`:** son el inventario de CAYLA. El estado de la prenda y su historia son el libro de lo que es de
  BHKM.

### 2. Etiquetar al instante

En **Recibir ▸ pestaña «BHKM»**. Recibir ya es la entrada de almacén (ADR-0113) y ahí viven otras pestañas, como «Por regularizar»
(ADR-0179). No hace falta un módulo nuevo (ADR-0306): la ve quien tiene Recibir.

```
┌─ Etiquetar prendas de BHKM ─────────────────────────────────┬──────────────────┐
│ Categoría  [Blusas] [Polos] [Pantalones] [Vestidos] [+]     │     B H K M      │
│ Talla      [S] [M] [L] [XL]        · Única                  │                  │
│ Color      [● Negro] [● Beige] [● Blanco] [Buscar…]         │   Talla  M       │
│ Precio     S/ [ 89.00 ]   usados hoy: [59] [79] [89]        │   Blusa  Beige   │
│                                                             │   S/ 89.00       │
│            [ Agregar  ⏎ ]   [ +1 igual ]                    │   ▣ BHKM-0042    │
├─────────────────────────────────────────────────────────────┴──────────────────┤
│ Tanda (7):  Blusa M Beige S/ 89 ×3 · Polo S Negro S/ 59 ×2 · Vestido L … ×2   │
│                                              [ Imprimir 7 etiquetas ]          │
└────────────────────────────────────────────────────────────────────────────────┘
```

- **Lo que no cambia, se queda puesto.** Después de «Agregar», la categoría, la talla, el color y el precio siguen elegidos: se toca solo lo
  que cambia. Una prenda igual a la anterior es **un toque** («+1 igual»), y una distinta, **de 3 a 4 toques y el precio**. Unos 5 segundos
  por prenda, contra 1 o 2 minutos de un alta en el catálogo.
- **Las listas salen de las que ya existen:** las tallas, de las de la categoría, con las habituales adelante (las mismas reglas de
  `lib/prenda-sin-registrar-reglas.ts`); los colores, de la lista de colores. Los precios usados en la tanda quedan como chips.
- **Se guarda todo junto:** «Imprimir 7 etiquetas» llama una sola vez a la base (`etiquetar_prendas_consignadas`), que crea las 7 filas con sus
  códigos correlativos en una transacción y las manda a la estación de impresión. Si la impresora falla, las filas ya existen y se
  reimprimen desde la lista. Si falla la base, no se imprime nada que no exista.
- **Abajo, la lista «En tienda»:** cada prenda de BHKM con su código, su sede, desde cuándo está y su estado. Desde ahí se reimprime, se
  cambia el precio (reimprime solo y la etiqueta de antes deja de valer), se devuelve al dueño (en tanda) o se marca perdida (solo el líder).

**La etiqueta** es el mismo papel de 40,1 × 62 mm, con tres diferencias. Arriba dice **BHKM** en letra grande, en lugar del colibrí. Muestra
solo su talla, porque no hay un «modelo» con tallas hermanas. Y el QR y el código escrito son `BHKM-0042`. La pistola Zebra y la cámara lo
leen como cualquier otro.

### 3. Vender

- Vender carga, junto con el catálogo, las prendas de BHKM **en tienda de esa sede** (son decenas, no miles). Si se escanea `BHKM-0042` o
  se escribe «BHKM» en el buscador, aparece la prenda con un chip **BHKM** y su precio de etiqueta. Como la lista está cargada, también se
  vende sin conexión, igual que lo demás.
- La línea viaja con la **centinela «Prenda en consignación»** y el id de la prenda. El parche de `registrar_venta` (anclado sobre la
  versión viva, nunca copiando un archivo: ADR-0179, «Se rompe si») bloquea la fila, exige que esté `en_tienda` y en esa sede, la marca
  `vendida` con su línea y no mueve stock.
- **El descuento se permite** y lo asume BHKM: se le debe lo que realmente pagó el cliente por esa línea.
- **La boleta sale con el RUC de CAYLA** por el total, con la línea «Blusa talla M beige». Es el mismo camino de la prenda sin registrar: **no
  cambia nada de SUNAT ni de Lucode.**
- Si la misma etiqueta se escanea otra vez, dice: «BHKM-0042 ya se vendió el 21-dic en TRU».

### 4. Devoluciones, cambios y anulaciones: como cualquier prenda

- **Anular la venta** y **devolver la prenda** la regresan a `en_tienda` y bajan el saldo de BHKM. Si ya se le había pagado, el saldo queda
  negativo («BHKM le debe a CAYLA S/ X» o se descuenta del próximo pago), visible en su cuenta.
- **En un cambio, la plata sigue a la prenda que se lleva el cliente**, la misma regla que Felipe fijó para CLAURE (ADR-0560, regla 4). Si el
  cliente devuelve una de BHKM y se lleva una de CAYLA, BHKM pierde esa venta y CAYLA la gana, y al revés.
- Son los parches más delicados: las devoluciones y los cambios tocan comprobantes. Van en su propio paso, con sus pruebas.

### 5. La plata: el Diario y las cifras de CAYLA

**El Diario** suma `fn_asientos_consignacion`, que se une a `fn_asientos` con una línea, el patrón de `fn_asientos_claure`. La venta de
S/ 100 del ejemplo:

| Asiento | Debe | Haber |
|---|---|---|
| La regla de siempre (no se toca) | 101/104 Caja o banco 100.00 | 4011 IGV 15.25 · 7011 Ventas 84.75 |
| Reclasificación BHKM (nueva) | 7011 Ventas 84.75 · 64x IGV asumido por consignación 15.25 | 46x Por pagar a BHKM 100.00 |
| Pago a BHKM | 46x Por pagar a BHKM 100.00 | 101 Caja (efectivo del cajón) o 104 Banco |
| Pérdida de una prenda de BHKM | 6951 Pérdidas 89.00 (su precio de etiqueta) | 46x Por pagar a BHKM 89.00 |

Así, las ventas de CAYLA quedan en 0, el gasto en 15.25 con nombre propio y la deuda con BHKM en 100, que es lo que Felipe decidió.
La comisión del POS ya es gasto de CAYLA y no cambia. La devolución del cliente es el asiento contrario. El Estado de resultados, el Resumen,
el Balance y el Cierre de mes lo leen del Diario sin tocarlos.

**Fuera de las cifras de CAYLA, en un solo lugar.**
DECIDÍ: una regla nueva, `retail.fn_item_no_es_de_cayla(venta_item, sede, fecha)`, que es «es de CLAURE **o** es de un dueño en
consignación». Una migración reemplaza la llamada en las **31 funciones de filtro** que hoy preguntan `fn_item_es_de_claure` y aborta sin
cambiar nada si alguna no tiene el texto esperado. Las dos de la cuenta con Claudia siguen preguntando solo por CLAURE.
DESCARTÉ: (a) **cambiar por dentro `fn_item_es_de_claure` para que también diga «sí» a BHKM**, porque toca solo 2 funciones pero el
nombre mentiría para siempre, y la cuenta con Claudia sumaría lo de BHKM si alguien la usa sin saberlo. (b) **Filtrar en la web**, porque
cada pantalla tendría su propia regla y cuadrarían distinto (lo mismo que descartó ADR-0560).
SE ROMPE SI: una función nueva de métricas lee `venta_items` sin preguntar `fn_item_no_es_de_cayla`. Por eso entra una prueba que falla si
alguna función de filtro sigue llamando a `fn_item_es_de_claure` directo. Y cuando llegue un tercero (CAYLA KIDS, las «empresas aliadas» de
la investigación del 2026-11-21), se cambia solo esta regla.

**Qué muestra cada pantalla** (la regla de CLAURE, ADR-0560 regla 7, más «tampoco ingresos»):

| Muestra lo de BHKM | No lo cuenta |
|---|---|
| Caja y su cierre (es plata del cajón), Historial de ventas (con chip BHKM), Comprobantes e Impuestos (CAYLA lo declara) | Finanzas como ingreso, Inicio, Observatorio, Rendimiento, metas, Comercial, Análisis, motores, club y puntos, ficha del cliente |

Un ticket que solo tiene prendas de BHKM no cuenta como venta de CAYLA. Uno mixto cuenta solo por sus líneas de CAYLA. El cliente no gana
puntos del club por una prenda de BHKM.

### 6. Pagarle a BHKM

En **Cuentas y dinero ▸ pestaña «BHKM»**, como la de CLAURE (no es otro módulo):

- **Su saldo y de dónde sale:** lo vendido (fecha, prenda, sede y lo cobrado), lo devuelto por clientes, lo perdido y lo pagado.
- **«Pagar a BHKM»**, solo el líder, con un monto que puede ser parcial y elegir de dónde sale:
  - **Efectivo del cajón de una sede:** queda como una salida de esa caja ya clasificada «Pago a BHKM», y el cierre de caja la espera.
  - **Transferencia desde una cuenta de CAYLA:** un `movimientos_dinero` de tipo `pago_consignacion`, con el n.º de operación (el patrón de
    `pago_claure`).
- **La liquidación para el dueño:** una hoja que se imprime o se comparte con lo vendido desde el último pago y el monto pagado. Es lo que BHKM
  firma o guarda.

### 7. Lo que no se vende y lo que se pierde

- **Devolver al dueño** (en tanda, desde «En tienda»): la prenda pasa a `devuelta_al_dueno`. No mueve plata.
- **Marcar perdida, robada o dañada** (solo el líder, con un motivo): pasa a `perdida` y se le debe su precio de etiqueta (decisión de
  Felipe). En el Diario es una pérdida de CAYLA (6951) y sale en Pérdidas con su origen.

## Se rompe si

- **Vender BHKM llega a producción antes que la reclasificación y la regla `fn_item_no_es_de_cayla`.** Cada venta inflaría las ventas, las
  metas y el club de CAYLA hasta que entren. Por eso van juntas, en el mismo paso.
- **Se cierra un mes con ventas de BHKM y sin la reclasificación.** El Diario de un mes cerrado se congela (`diario_cerrado`), y ese mes
  quedaría con lo de BHKM como ingreso para siempre. La primera venta de BHKM va después de pegar el paso 2.
- **Alguien reescribe `registrar_venta`, devoluciones o cambios copiando un archivo.** Sus versiones vivas no están en ningún archivo. Todo
  cambio va como parche anclado sobre la definición viva (ADR-0179).
- **Una etiqueta vieja sigue en la prenda después de cambiar el precio.** La caja cobra el precio de la base. Por eso cambiar el precio
  reimprime en el acto y la fecha impresa dice cuál manda (como las etiquetas de CAYLA, ADR-0180).
- **Llega un segundo dueño y se le pone BHKM a todo.** La sigla es del dueño. El segundo tendrá la suya, y la pantalla preguntará de quién es.

## Para el contador (antes de pegar el paso 2)

1. **¿Qué papel respalda el pago a BHKM?** Si BHKM es una persona sin RUC, ¿hace falta una liquidación de compra o un recibo? Sin papel, el
   pago puede no ser deducible y el IGV asumido no tiene crédito.
2. **El IGV que CAYLA pone por BHKM** ¿es un gasto (64x, no deducible) o algo recuperable? Para CLAURE se lleva en la 1673 contra sus
   facturas (ADR-0638), pero BHKM no factura.
3. **La cuenta de la deuda**, ¿46 (tercero) o 47 (relacionada)? Quedará provisional, como la 479 de CLAURE.

## Plan por pasos verificables

| Paso | Qué entra | Cómo lo verificas tú |
|---|---|---|
| 1. Etiquetar e imprimir | Las tres tablas, `etiquetar_prendas_consignadas`, la pestaña Recibir ▸ BHKM, el papel con «BHKM» y la lista «En tienda» | Etiquetas 10 prendas en menos de un minuto y salen de la Brother con BHKM arriba y su código. Nada aparece en Productos ni en Existencias. |
| 2. Vender y la plata | Escanear en Vender, el parche de `registrar_venta`, `fn_asientos_consignacion`, `fn_item_no_es_de_cayla` en las 31 funciones y la pestaña Cuentas y dinero ▸ BHKM (solo el saldo) | Vendes una de S/ 100: sale la boleta, Caja la cuenta, el Inicio y Rendimiento no suben, Finanzas muestra 0 de venta y 15.25 de IGV asumido, y BHKM tiene un saldo de S/ 100. La misma etiqueta otra vez dice «ya se vendió». A 375 px en el celular. |
| 3. Devoluciones, cambios y anulaciones | Los parches de devolución, cambio y `anular_venta` | Devuelves la prenda: vuelve a «En tienda» y el saldo baja a 0. Cambio BHKM ↔ CAYLA: la plata sigue a la prenda que se lleva el cliente. |
| 4. Pagar, devolver al dueño y perder | El pago en efectivo o por transferencia, la liquidación, devolver al dueño y marcar perdida | Pagas S/ 100 del cajón: el cierre de caja lo espera y el saldo queda en 0. Una prenda perdida suma su precio al saldo y sale en Pérdidas. |
| 5. Conteos (si hace falta) | El conteo y el cuadre de piso reconocen un código BHKM («es de BHKM, no se cuenta») y una revisión de «qué prendas de BHKM hay» | Escaneas una BHKM en un conteo y no sale «no encontrada». |

Cada pantalla pasa por lo obligatorio del repo: `/milimetro diseñar` antes del código, `/focus`, `/sugerir`, `/guia`, `/chaos` (los pasos 1
a 4 guardan) y `/formidable`. Los pasos 2 y 3 tocan Vender, Cambios y Devoluciones: van con captura a 375 px. **Las migraciones de los pasos
2 y 3 tocan las funciones de venta y del Diario en producción: las pega Felipe por partes, con su OK, después de las pruebas en local.**
