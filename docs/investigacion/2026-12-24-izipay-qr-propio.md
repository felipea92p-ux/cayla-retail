# QR propio en Vender con la API de Izipay — investigación (2026-12-24)

**Estado:** investigación terminada, nada construido. **Espera la respuesta escrita de Izipay** (§7). Todo se leyó el 2026-12-24 en
páginas públicas; no se hizo ningún cobro de prueba porque hacen falta credenciales de comercio.

**El pedido (Felipe):** que el ERP genere su propio QR con la API de Izipay para vender desde el teléfono o la computadora, sin el POS.

## 1. Veredicto

**Técnicamente se puede; comercialmente, hoy no, salvo una excepción de Izipay.** El QR interoperable existe en su formulario web, pero
sus términos reservan ese paquete para comercios con más de S/ 200,000 al mes **por la pasarela online**. CAYLA cobra por POS y no
tiene pasarela integrada. No se construye nada hasta tener el sí por escrito.

Mientras tanto, la app de Izipay ya genera un QR con el monto desde el celular, sin POS y sin conexión al ERP.

## 2. Lo que Izipay ofrece

| Pieza | Qué hace | Fuente |
|---|---|---|
| QR en el formulario web | `config.order.payMethod` acepta `QR`. «Disponible solo para SDK web». El formulario puede ir incrustado, en ventana o con redirección. | [5], [6], [7] |
| Token de sesión | `POST /security/v1/Token/Generate`, desde el servidor. Dura 15 minutos y sirve una vez. | [1] |
| Aviso de pago | `POST` a `urlIPN`, con `payloadHttp` y `signature` (base64). La clave Hash del panel es la que calcula la firma. | [8], [9] |
| Consulta de una orden | `POST /orderinfo/v1/Transaction/Search`. | [1] |
| Anulación y devolución | `POST /cancel/api/Transaction/Cancel` y `POST /refund/v1/Transaction/Refund`. | [1] |
| Link de pago por API | `POST /paymentlink/api/v1/process/generate`, con vencimiento, `urlIpn` y medios `CARD`, `QR`, `YAPE_CODE`, `PAGO_PUSH`, según lo que el comercio tenga habilitado. | [1] |
| Ambiente de pruebas | `sandbox-api-pw.izipay.pe` y `sandbox-checkout.izipay.pe`. | [1], [7] |

**Ningún endpoint documentado devuelve el QR** (ni texto, ni imagen). La API de autorización acepta `payMethod: qr`, pero su respuesta no
trae ningún campo con el código: el QR lo dibuja el formulario de Izipay. No se podría pintar con el estilo de CAYLA.

**Un link de pago convertido en QR no serviría en el mostrador** (deducción, sin probar): ese QR lleva una dirección web, que se abre con la
cámara, y no un código de pago que Yape o Plin reconozcan. Sí serviría para vender a distancia.

## 3. Lo que lo frena

1. **Volumen mínimo.** «Tarjetas, QR, Código Yape y Apple pay, Plin Interbank. Disponible para clientes con un volumen de ventas mensual
   a través de la pasarela online: Mayor a S/. 200,000», y «sujeto a revisión». [2], pág. 27. El PDF vigente es del 15-dic-2026 (el
   buscador devuelve uno más viejo, con la misma condición).
2. **Costo.** Pasarela online, tarjeta nacional: 3.44 % + IGV, más S/ 0.69 + IGV por operación [2]. **La comisión del QR online no está
   publicada.** El QR del POS le cuesta a CAYLA 2.38 % + IGV, y nada los primeros ~10 días del mes (ADR-0429, ADR-0629). Si el QR online
   pagara como tarjeta:

   | Venta | QR en el POS | QR online |
   |---|---|---|
   | S/ 50 | S/ 1.40 | S/ 2.84 |
   | S/ 100 | S/ 2.81 | S/ 4.87 |
   | S/ 150 | S/ 4.21 | S/ 6.90 |

   Además, para conservar sus beneficios de QR, Izipay pide que «las transacciones de QR deben pasar por el POS» [2], pág. 33.
3. **Datos del cliente.** El formulario pide como obligatorios nombre, apellido, correo, teléfono, dirección, ciudad, departamento,
   código postal y documento [6]. En un mostrador eso frena la fila. Hay que preguntar si se pueden mandar los de la tienda.
4. **Sin anulación.** «El servicio de Cobro con QR no acepta anulaciones de las ventas realizadas» [2], pág. 33. **Se contradice** con la API,
   que lista `QR` entre los medios de la anulación [1]. Falta que Izipay lo aclare.
5. **La tarjeta física sigue necesitando el POS.** La app cobra tarjeta acercándola al celular, hasta S/ 800 [2], pág. 29. Teclear la
   tarjeta del cliente en un formulario web no es una salida: es más caro y abre contracargos.

## 4. Opciones

| Opción | A favor | En contra |
|---|---|---|
| **A. App de Izipay en el celular** | Existe hoy; QR dinámico de S/ 1 a S/ 1,500 (en POS, hasta S/ 2,500) [2] | Sin conexión al ERP: se anota a mano, con el mismo riesgo de marcar «Yape». No se encontró si cada colaboradora puede tener su usuario. |
| **B. QR de Izipay dentro de Vender** | Lo pedido: monto exacto, confirmación automática, sin «QR anotado como Yape» | Depende de que Izipay lo habilite (§3) |
| **C. QR de Culqi dentro de Vender** | `POST /v2/orders` devuelve `qr`, la URL de la imagen; hay evento `order.status.changed`. No se vio volumen mínimo. | Otro proveedor y otra cuenta puente que cuadrar; mínimo S/ 6; pide nombre, correo y teléfono; 3.44 % a 3.99 % + US$ 0.20 [3], [4] |

De Culqi **falta confirmar** si permite usar ese QR en venta presencial, si el QR lo leen todas las billeteras, su tope por billetera (un
proyecto de terceros dice S/ 500, sin respaldo oficial) y cómo se devuelve un pago hecho con QR: su API de devoluciones pide un cargo
(`charge_id`), no una orden.

## 5. Recomendación

1. **Ahora:** probar la app de Izipay en una sola tienda.
2. **En paralelo:** enviar las preguntas del §7 al ejecutivo.
3. **Si Izipay acepta por escrito:** construir la opción B, con el POS de respaldo.
4. **Si no acepta:** pedir a Culqi las confirmaciones del §4 antes de decidir por la C.

## 6. Qué cambiaría en el ERP si se construye

- **Un «cobro en espera».** Hoy la venta se registra recién al confirmar. Con QR propio hace falta un estado previo que no mueva stock ni
  emita boleta, que venza solo y que se convierta en venta una única vez cuando llega el aviso.
- **La venta se confirma con el aviso firmado, nunca con lo que diga el navegador** (misma regla que ADR-0408, decisión 9). Si el aviso no
  llega, se pregunta por la orden a Izipay antes de dejar cobrar de nuevo.
- **El aviso repetido no duplica.** `retail.fn_registrar_aviso_pasarela_pedido_web` ya lo resuelve para los pedidos web, por proveedor y
  referencia; Vender necesitaría la suya con la misma idea.
- **Cuando paga y la venta ya no está** (venció, se canceló): queda «por revisar», nunca se pierde.
- **Sin internet no hay QR propio.** La cola sin conexión de Vender (ADR-0063) sigue solo con los medios de hoy.
- **Finanzas:** el QR online paga otra comisión y puede abonarse distinto. Necesita su propia tarifa en `pos_tarifas`, y revisar si es otra
  máquina con su cuenta puente (ADR-0429).
- **Las llaves viven solo en el servidor.** Es dinero real: la construcción espera el OK de Felipe.

## 7. Preguntas para el ejecutivo de Izipay

> Queremos mostrar el QR interoperable (SDK web, `payMethod: QR`) en nuestro sistema de caja, para ventas presenciales en tienda.
>
> 1. ¿Nos lo habilitan sin llegar a S/ 200,000 al mes por la pasarela?
> 2. ¿Qué comisión tendría ese QR y mantenemos los días sin comisión?
> 3. ¿Podemos enviar los datos de la tienda en lugar de los del cliente?
> 4. ¿Cuánto dura el QR y cómo se devuelve un pago?
> 5. ¿Cada colaboradora puede tener su usuario en la app, sin acceso al saldo?

## 8. Lo que no se pudo verificar

- Un cobro real, y cómo se ve el QR incrustado en Vender a 375 px.
- Cuánto dura el QR del formulario, y si Izipay reintenta el aviso cuando el servidor no responde.
- La comisión y el plazo de abono del QR online.
- Una conexión del ERP con el POS (mandarle el monto). La investigación del 2026-11-16 la miró, pero quedó solo en la conversación y no se
  pudo recuperar; su manual es confidencial y no entra al repo.

## Fuentes (leídas el 2026-12-24)

1. Izipay, especificación de su API REST: https://developers.izipay.pe/yaml/api-v1-esp.yaml (la muestra https://developers.izipay.pe/api/)
2. Izipay, términos y condiciones, PDF del 15-dic-2026: https://cdnwebb.izipay.pe/content-manager/pdfs/terminos/326/terminos
3. Culqi, especificación de su API: https://apidocs.culqi.com/apiculqi.yaml
4. Culqi, precios: https://culqi.com/precios/
5. Izipay, tabla de valores: https://developers.izipay.pe/value-table/
6. Izipay, parámetros del SDK web: https://developers.izipay.pe/web-core/modalidades/parameters/
7. Izipay, inicio rápido y modo embebido: https://developers.izipay.pe/web-core/quickstart/ · https://developers.izipay.pe/web-core/modalidades/embebido/
8. Izipay, aviso de pago: https://developers.izipay.pe/web-core/notifications/
9. Izipay, credenciales: https://developers.izipay.pe/credentials/

Antes de esta: `2026-09-23-tarjeta-pos-y-canal-online.md` (POS, conciliación y canal online).
