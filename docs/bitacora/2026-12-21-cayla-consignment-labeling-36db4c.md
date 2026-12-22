## 2026-12-21 (Prendas en consignación de BHKM: cómo etiquetarlas sin catálogo y que su plata no sea de CAYLA)
Qué hice: analicé cómo etiquetar y vender prendas de un tercero (BHKM) sin pasar por el catálogo, con diez decisiones de negocio de Felipe
en tres rondas de preguntas, y dejé el camino y su plan en cinco pasos en `docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md`.
Por qué así: una fila por prenda física con su código (`BHKM-0042`), vendida con una centinela como la prenda sin registrar (ADR-0179), y
la plata fuera de CAYLA con el patrón de CLAURE: el Diario se reclasifica en un solo lugar y una regla, `fn_item_no_es_de_cayla`, toma el
lugar de `fn_item_es_de_claure` en las 31 funciones de filtro que hoy hay en producción (consultado en vivo, solo lectura).
Felipe se lleva: vender lo de BHKM le cuesta a CAYLA el 15.25 % de IGV de cada venta (confirmado por él), más el POS. No se construyó nada.
