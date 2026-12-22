## 2026-12-21 (Prendas en consignación de BHKM: cómo etiquetarlas sin catálogo y que su plata no sea de CAYLA)
Qué hice: analicé cómo etiquetar y vender prendas de un tercero (BHKM) sin pasar por el catálogo, con diez decisiones de negocio de Felipe
en tres rondas de preguntas, y dejé el camino y su plan en cinco pasos en `docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md`.
Por qué así: una fila por prenda física con su código (`BHKM-0042`), vendida con una centinela como la prenda sin registrar (ADR-0179), y
la plata fuera de CAYLA con el patrón de CLAURE: el Diario se reclasifica en un solo lugar y una regla, `fn_item_no_es_de_cayla`, toma el
lugar de `fn_item_es_de_claure` en las 31 funciones de filtro que hoy hay en producción (consultado en vivo, solo lectura).
Felipe se lleva: vender lo de BHKM le cuesta a CAYLA el 15.25 % de IGV de cada venta (confirmado por él), más el POS. No se construyó nada.

## 2026-12-22 (Prendas en consignación, paso 1: etiquetar e imprimir sin catálogo, construido y verificado en local)
Qué hice: `/recibir/consignacion` («Prendas de BHKM», ADR-0751) en cinco actividades: guardar una tanda con su código BHKM-0001 (una fila por
prenda, fuera del catálogo y del stock), la etiqueta con la banda «BHKM» y su vista previa, corregir y anular con historia, imprimir desde el
celular por la cola del almacén, y el cierre (guía, `/focus`, `/sugerir`, `/milimetro`, `/chaos`, `/formidable`, oscuro). 90/90 en la suite.
Por qué así: lo del dueño no entra al inventario de CAYLA (principio 4) y tiene su propio libro; el correlativo con candado y un token por tanda
para que dos personas o un reintento nunca repitan un código; la cola manda la lista de prendas y la estación lee el precio al imprimir.
Con el OK de Felipe se cerraron los dos hallazgos de `/chaos` (la tanda es de su sede; el precio se lee como todo monto) y los tres cambios
de `/formidable` (el «listo» y el interruptor junto a «Guardar», la talla que pasa la luz): leyes de 7,5 a 8,0.
La migración quedó en producción el mismo día (la pegó Claude a pedido de Felipe, parte 1 y parte 2; los 9 md5 iguales al repo) y el PR
#2170 está abierto. Pendiente: fusionar y publicar; no se cuelga una prenda BHKM en el piso hasta el paso 2.
