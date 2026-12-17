## 2026-12-16 (La guía de remisión también va en vehículo propio, y sale aunque el Taller no haya registrado el traslado)
Qué hice: leí lo que pide SUNAT (art. 19 del Reglamento de Comprobantes) y sumé lo que faltaba: la guía en vehículo propio (placa, conductor con su licencia, fecha de inicio y el aviso de auto o moto), con
vehículos y conductores guardados; la guía sin traslado (categoría y cantidad, sin mover stock) desde «Guías de remisión», la lista nueva de Traslados; y la hoja que se abre sola al enviar un traslado. La hoja quedó
ancha en escritorio, en dos fases y con la vista previa al costado; a 375 px, todo en una columna. Probado contra el sandbox real de Lucode: privada sin traslado y dos traslados, aceptadas.
Por qué así: una sola función reserva toda guía y la base cierra que no quede a medias (`check` por modalidad); `/chaos` encontró que tres clics a la vez daban tres guías legales, y ahora la hoja manda una
clave que la base reconoce.
Felipe se lleva: el Taller saca su guía aunque no registre el traslado, y la camioneta propia ya tiene su guía. Pegué la migración `20261216225000` en producción con su OK (dos partes, huellas iguales a las de local): el PR queda listo para fusionar. ADR-0748.
