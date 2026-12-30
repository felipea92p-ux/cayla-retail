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
