## 2026-12-15 (La guía de remisión de un traslado sale desde el ERP, por Lucode)
Qué hice: investigué que Lucode emite guías de remisión (`POST /api/v3/dispatches`, motivo 04, transporte público) y construí todo: tablas, funciones y prueba de la base (47 casos), el adaptador de
Lucode, la reserva y transmisión en el servidor, la pantalla `/inventario/traslados/guia-de-remision/[id]` con su hoja «Emitir», el aviso de «Faltan guías» en Traslados y la guía interactiva. Todo
verificado en local contra un Lucode falso: emitir, preguntar a SUNAT, caída de Lucode (queda pendiente y se reenvía) y 375 px.
Por qué así: la guía cuelga del traslado y no lo frena (la caja ya salió); el número se reserva antes de hablar con SUNAT y lo que dice se copia al emitirla; la respuesta de SUNAT solo la escribe el servidor.
Felipe se lleva: puede emitir la guía de un traslado sin entrar a SUNAT. **Todavía no sirve en producción:** falta probar contra el sandbox de Lucode (¿incluye guías tu plan? ¿pide el MTC de Marvisur?), pegar la
migración y cargar el código de establecimiento, la dirección y el ubigeo de cada sede, la serie y Marvisur. ADR-0745.

Vuelta de revisiones (2026-12-15): pasé la pantalla y su hoja por `/milimetro`, el modo oscuro, el recorredor de guías y `/chaos` (28 ataques, semilla 20261215). Salieron y quedaron arreglados en la app: la
fecha de entrega sin tope (2999 pasaba; ahora 30 días), una segunda pestaña que recibía «aceptada» con sus datos descartados (ahora «ya había salido, con 0.3 kg y 1 bulto»), la nota con texto crudo de la base y con
caracteres de control o invisibles que viajaban a SUNAT (ahora se limpia y cabe en 250 letras), y la sede que recibe leyendo «todavía no tiene guía» cuando sí existía. Abiertos y de Felipe, en la base:
un hallazgo de seguridad (ver chat) y la fecha sin tope en la función. `/formidable` queda por hacer.

## 2026-12-16 (La guía vale hoy o mañana, y reenviarla al día siguiente ya no la traba)
Qué hice: apliqué los 3 cambios de `/formidable` (imprimir la guía solo si está aceptada, la hoja de «Preguntar» dice la verdad, «?» en «Enviada»), puse el tope de entrega en hoy o mañana, arreglé el
reintento de una guía de otro día y los avisos que duraban un instante. Pegué en producción `20261216214000` (fechas) y `20261216215000` (una empresa de transporte guardada solo la cambia un líder).
Por qué así: Lucode solo acepta la emisión de hoy (probado en su sandbox) y SUNAT exige la guía aceptada antes de que salga la caja.
Felipe se lleva: **no entregar la caja hasta que diga «Aceptada por SUNAT»**; la base de producción ya está lista para fusionar el PR. ADR-0745.
