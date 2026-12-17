## 🚚 La hoja de la guía por pasos y la guía impresa con el QR de SUNAT (2026-12-17, ADR-0748 act. b y c) — rama `claude/guia-remision-hoja-y-papel`

- [x] La hoja por pasos: tarjetas con ícono y «+ Otro…» en la misma fila, sin la vista previa del costado, y «Revisa la guía» (el borrador) antes de emitir.
- [x] La guía impresa por el ERP (A4 con la marca, las sedes con su anexo y el QR de SUNAT de la constancia), en `/inventario/traslados/guias/[id]/imprimir`.
- [ ] Con T003-2 aceptada: confirmar que la constancia de Lucode trae el QR de SUNAT (la pantalla avisa si salió el de Lucode) e imprimirla en la tienda.
- [ ] Correr `guias:recorrer` y `tema:auditar` de la hoja nueva (no se corrieron: lectura de capturas).
