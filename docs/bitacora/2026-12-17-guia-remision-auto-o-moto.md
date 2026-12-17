## 2026-12-17 (SUNAT rechazó la primera guía en auto o moto: ahora sale bien, se corrige con otro número y se descarga en PDF)
Qué hice: leí el XML de T003-1, rechazada en producción. Llevaba la marca de «auto o moto» junto con la placa y el conductor, y SUNAT no los admite juntos (errores 3354 y 3455).
Ahora la guía en auto o moto sale solo con la marca. Una rechazada se corrige con el número siguiente de su serie y deja anotado el que se rechazó. El ERP pregunta solo cómo va
una guía enviada: al abrirla y cada 5 minutos. «Descargar PDF» baja el papel de una guía aceptada con su número en el nombre. El Lucode falso ahora rechaza lo mismo que SUNAT.
Por qué así: Lucode no da el código de SUNAT por ninguna vía, y el sandbox aceptaba lo que producción rechaza. Lucode ya tenía guardado el número rechazado, así que reenviarlo
dejaba la guía trabada. Por eso la corrección sale con otro número.
Felipe se lleva: pegué la migración `20261217201000` en producción con su OK (huella igual a la de local). Al publicarse, T003-1 se corrige desde el ERP y sale como T003-2. La guía nunca más se queda en «Enviada» cuando SUNAT ya contestó.
ADR-0748, actualización del 2026-12-17.

## 2026-12-17 (b) (La hoja de la guía, por pasos y con borrador)
Qué hice: rediseñé la hoja como pidió Felipe. La empresa, el vehículo, quién maneja y el día se eligen con tarjetas con ícono, y «+ Otro…» va en la
misma fila. Saqué la vista previa del costado. El último paso es «Revisa la guía»: el borrador con lo que va a SUNAT, y recién ahí se emite.
Por qué así: lo que se elegía con un combo más un enlace suelto se veía poco y gastaba espacio. El borrador permite revisar todo antes de lo que no
se deshace, y dice lo mismo que se manda (en auto o moto, sin placa ni conductor).
Felipe se lleva: una hoja que se entiende tocando, y el papel completo antes de emitir. Probado en local de punta a punta (T001-7012), a 1280 y a 375 px.

## 2026-12-17 (c) (La guía impresa por el ERP, con el QR de SUNAT)
Qué hice: el ERP imprime su propia guía en A4, como la boleta, con todos los datos y el QR de SUNAT. Ese QR sale de la constancia que SUNAT
devuelve al aceptarla, que el servidor baja de Lucode. Se imprime o se guarda en PDF con el número de la guía en el nombre.
Por qué así: el QR del PDF de Lucode solo abre ese PDF. La norma pide el que SUNAT entrega en su constancia, que es el que lee un
fiscalizador. Si la constancia no lo trae, sale el enlace de Lucode y se avisa.
Felipe se lleva: un papel con la marca de CAYLA, las sedes con su anexo y un QR que vale ante SUNAT. Falta confirmarlo con T003-2, la primera
guía aceptada de producción.

