## 2026-12-30 (Recibir mercadería en tres toques: la portada, la mesa y el cierre)
Qué hice: la maqueta que Felipe aprobó, entera y en un solo PR (ADR-0781). `/recibir` dice qué toca hacer hoy, con fotos, y deja cerrar juntos los envíos completos. Un
envío es una mesa: la lista a un lado, la prenda en la mano al otro, y cada talla se toca o se escribe. Costo y precio se piden ahí mismo, con lo último al lado, y la prenda
entra al stock apenas está completa. Al final una sola pregunta, «¿La caja quedó vacía?». La guía interactiva se reescribió para la mesa.
Por qué así: hoy contar, repartir, poner precio y cerrar eran cuatro pasos sobre todo el envío; por prenda, lo que ya está listo se vende mientras se cuenta lo demás. Nada de
lo que se podía hacer antes se perdió: se inventarió antes de mover. Tres migraciones: una lee la portada de una vez (antes, tres idas a la base), otra deja poner precio nuevo
aunque falte repartir el resto y la tercera guarda la foto de una prenda que se crea antes de contarla. Felipe la probó en local y no encontró el nombre sugerido, la tela ni el QR:
estaban, pero escondidos; volvieron a la vista. Las tres migraciones están en producción desde el 2026-12-30, pegadas con las tiendas recibiendo: no les cambian nada hasta que se fusione la web.
Felipe se lleva: ningún texto cortado entre 360 y 1920 px, medido y con su revisión (`textos:cortados`), porque lo pidió al ver un botón partido; y una decisión abierta: qué
pasa si dos personas cuentan la misma prenda a la vez.

## 2026-12-30 (Auditoría de Recibir: lo que ya entró al stock no vuelve a entrar)
Qué hice: Felipe pidió auditar el PR antes de fusionarlo. Recorrí el flujo entero en local (portada, «¿Cuál es?», prenda nueva, llevar, cerrar, reabrir), medí el diseño a 1440 y
375 px en claro y oscuro, y cinco revisores leyeron el código por partes. Arreglé lo que toca el stock y lo que se veía mal: tras «Llevar al stock», un toque en otra prenda de la misma
línea podía devolver a «por llevar» lo que ya había entrado; un corte de la respuesta al llevar se tomaba por rechazo y soltaba la marca del intento; una prenda nueva ya creada prestaba
su marca a la siguiente; con el precio bajo el costo la mesa no decía que se pierde; una coma en la casilla de talla dejaba «NaN» guardado; y en el celular el aviso de costo quedaba en
seis renglones.
Por qué así: lo primero se reprodujo demorando la relectura y pasaba igual en main, así que el arreglo es de la pantalla, no del PR: la pantalla anota la salida en el acto y la mesa no
recibe toques mientras una prenda entra. La casilla usa la pieza de siempre (`useCantidadEscrita`): lo que no es un número queda a la vista con su porqué, no se vuelve otro número.
Felipe se lleva: lo que la auditoría encontró y no se tocó porque cambia una función de la base o es decisión suya, en el backlog de esta rama, con su archivo y su línea.
