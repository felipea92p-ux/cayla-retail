# ADR-0768 — La serie y el número no son obligatorios al anotar una compra

- **Fecha:** 2026-12-22 · **Estado:** construido y probado en local · solo web, **sin migración** · rama `claude/angry-elion-840970`.
- **Pedido (2026-12-22):** «La serie y número no son obligatorios». Al anotar las compras de diciembre quedaron dos facturas sin guardar porque la foto no
  deja leer el número, y la pantalla no dejaba seguir.
- **Cambia:** [ADR-0574](0574-compras-solo-ve-historial.md), decisión 3 («Serie y número al comprar»). La pantalla los pedía como obligatorios en factura y boleta.

## El problema

La base nunca los exigió al anotar: `registrar_compra_rapida` acepta los dos o ninguno en factura y boleta (así quedó para las pantallas de antes). La pantalla sí,
así que un papel con el número borroso no se podía anotar, o invitaba a inventar un número, que es peor: el libro de compras quedaría con un comprobante que no existe.

## Decisión

**En «Apunte de compras», la serie y el número de una factura o boleta son opcionales. Se escriben los dos o ninguno.**

- Vacíos los dos: se guarda. La guía los sigue recomendando («sugerido»: dice «Sigue», no frena). Los campos dicen «· opcional».
- Uno solo escrito: se pide el otro, con las mismas reglas de siempre (serie de letras y números hasta 8; número de solo dígitos hasta 12), que son las de la base.
- Nota de venta y «sin papel»: igual que antes.

## Lo que pasa después con esa compra (no cambia)

- **No pasa sola a los libros** (`fn_papel_pasa_solo` devuelve `false` sin serie o número). Se queda «por completar» y aparece en **Compras ▸ Revisar** (`fn_revisar_compras`
  no filtra por número).
- **La completa Compras** copiando la serie y el número de la foto o del papel (`completar_papel_compra`, que **sí** los exige). Si de verdad no se pueden leer, hace falta
  el papel o una constancia del proveedor: la base no inventa uno.
- La pantalla de «Compra guardada» ya no promete que pasa sola: dice «Compras le pone la serie y el número».

## Lo que se pierde (dicho sin adornos)

Vuelve a haber facturas que dependen de una persona de Compras, justo lo que ADR-0574 quiso evitar. Se acepta porque la alternativa era no anotar la compra (y su plata no
bajaría del fondo de quien compró). El duplicado («ese comprobante ya está registrado») solo se detecta cuando el número existe: una factura sin número puede anotarse dos veces.

## Verificado

- Producción (solo lectura, 2026-12-22): `registrar_compra_rapida` acepta serie y número vacíos; `compra_papeles` no tiene restricción sobre ellos; ya había 3 facturas y 2
  boletas por completar sin número.
- `scripts/pruebas/compras_simple_historial.mjs` ya prueba que la base guarda sin serie ni número.
- `lib/compra-rapida-reglas.test.ts`: opcional sin ninguno, se pide el otro si hay uno, y se valida lo escrito.
