## 2026-12-21 (Etiquetas y rótulos desde el celular: salen en la Brother del almacén)
Qué hice: el celular ya no intenta imprimir en la Brother. En Etiquetas de precio, en la hoja «Ya están en el stock» de Recibir y en Rótulos,
su botón dice «Imprimir N en el almacén» y manda la tanda a una cola nueva de la sede (`retail.impresiones_etiquetas`, migración
20261221215000). La computadora del almacén, la que ya imprime en la Brother sin cuadro, la toma, vuelve a leer el precio de hoy de la base,
la imprime sola y la marca impresa. El celular dice «N en la cola del almacén» → «N impresas en el almacén». Es la forma de la cola de boletas
(ADR-0670), con su actualización del 2026-12-21.
Por qué así: el Bluetooth de la QL-1110NWB solo lo usan las apps de Brother, y por Wi-Fi el celular no sabe cortar el rollo a 40,1 mm (salía
larga o girada, como la Mac antes del ayudante). La computadora del almacén ya tiene el driver calibrado. Del celular viaja qué imprimir y nunca
el precio, y cada toque lleva su token: un doble toque no imprime dos veces.
Felipe se lleva: probado en local con dos pestañas (celular a 375 px y almacén): etiquetas, etiquetas con rótulo, la tanda de Recibir y un rótulo
«todas en uno», más la prueba de Postgres (48 casos, con dos toques y dos estaciones a la vez). Falta pegar la migración en producción (con su OK),
abrir una vez el ERP con `?ventana=etiquetas` en el Chrome del almacén y probarlo en papel.

## 2026-12-21 (La cola de etiquetas, en producción)
Qué hice: con el OK de Felipe («Pega la migración en prod») apliqué `20261221215000_cola_de_etiquetas.sql` en producción por el MCP de Supabase
(`apply_migration`, registrada como `20261221224525`). Antes, en solo lectura: ni la tabla ni las funciones existían y sí todo de lo que dependen.
Después: la tabla con RLS y sin políticas, 11 candados, 3 índices, cero filas, las cinco funciones sin permiso para `anon` y con la misma huella que
en la base local.
Por qué así: es una sola parte (tabla y funciones nuevas, nada vivo se toca), como la cola de boletas. El diccionario de datos queda para un refresco
aparte (`pnpm datos:refrescar`): su consulta pesa 110 KB, y el CI no depende de él.
Felipe se lleva: el celular ya puede mandar etiquetas cuando se publique la web. Falta abrir una vez el ERP con `?ventana=etiquetas` en el Chrome del
almacén y probarlo en papel.
