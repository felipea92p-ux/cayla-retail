## 2026-12-04 (El Taller se usa bien desde el celular, y la ficha de la orden muestra solo lo necesario)
Qué hice: recorrí con WebKit (Safari) y Chrome con dedo, a 375 px, las 11 órdenes, Comprobantes, Proveedores, Por pagar y Cotizaciones. Arreglé:
- la ficha de la orden, que se ensanchaba a 485 px por el nombre del proveedor (una grilla `auto` → `minmax(0, 1fr)`);
- los toques de menos de 44 px (segmentos, «Volver», el vacío con filtro, la matriz de la orden);
- un error de hidratación al abrir «¿Por qué?» (`PideAtencion`);
- los nombres cortados con «…» en Por pagar, Servicios y Cotizaciones.
Después, por pedido de Felipe («solo mostrar información necesaria», «demasiado espacio»), la ficha de la orden quedó más liviana:
- la tarjeta del paso pasa de 540 a 371 px de alto;
- OP-000003 pasa de 576 a 458 palabras.
Por qué así: lo normal no se escribe («Anotada», «Alcanza», «Avío»), lo que ya está en otra parte no se repite (la tarifa vive en Costo, quién anotó en Historia) y, en el celular, una anotación es un renglón con «…» porque la historia, justo debajo, la trae entera. La forma legal del proveedor («S.A.C.») sale con una regla pura y probada (`lib/razon-social.ts`), no a mano.
Felipe se lleva: el Taller sin desbordes ni toques chicos en el celular y una ficha de orden un 20 % más corta. Para probar en móvil sin instalar nada: Playwright con WebKit (no dibuja el vidrio, que se ve transparente solo ahí). Para verlo igual que en el iPhone: el Simulador de iOS o el iPhone con el Inspector Web de Safari.
