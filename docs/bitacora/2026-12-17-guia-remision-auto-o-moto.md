## 2026-12-17 (SUNAT rechazó la primera guía en auto o moto: ahora sale bien, se corrige con otro número y se descarga en PDF)
Qué hice: leí el XML de T003-1, rechazada en producción. Llevaba la marca de «auto o moto» junto con la placa y el conductor, y SUNAT no los admite juntos (errores 3354 y 3455).
Ahora la guía en auto o moto sale solo con la marca. Una rechazada se corrige con el número siguiente de su serie y deja anotado el que se rechazó. El ERP pregunta solo cómo va
una guía enviada: al abrirla y cada 5 minutos. «Descargar PDF» baja el papel de una guía aceptada con su número en el nombre. El Lucode falso ahora rechaza lo mismo que SUNAT.
Por qué así: Lucode no da el código de SUNAT por ninguna vía, y el sandbox aceptaba lo que producción rechaza. Lucode ya tenía guardado el número rechazado, así que reenviarlo
dejaba la guía trabada. Por eso la corrección sale con otro número.
Felipe se lleva: pegué la migración `20261217201000` en producción con su OK (huella igual a la de local). Al publicarse, T003-1 se corrige desde el ERP y sale como T003-2. La guía nunca más se queda en «Enviada» cuando SUNAT ya contestó.
ADR-0748, actualización del 2026-12-17.
