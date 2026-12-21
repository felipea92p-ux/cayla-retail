## 📱 Recibir mercadería en el teléfono (2026-12-21) — rama `claude/responsive-recibir-mercaderia-mobile-34be8f`

Felipe mandó capturas de su teléfono con 7 observaciones (y una octava sobre los avisos de la portada). Hecho en esta rama: ver
`docs/bitacora/2026-12-21-responsive-recibir-mercaderia-mobile-34be8f.md`.

### Pendiente

- [ ] Probar en un teléfono real (Android e iPhone): el teclado con «Ya la tenemos» (el buscador sube y el pie se aparta), «Añadir foto»
      con cámara o galería, y la vibración de − y + (el iPhone no vibra: ahí confirma el destello).
- [ ] Correr `/milimetro auditar /recibir/envio/[id]`, `/formidable`, `/chaos` (la hoja «Editar», que ahora mueve un modelo entre
      líneas), `tema:auditar` (las tarjetas de tallas y el destello, en oscuro) y `guias:recorrer` a 375 px.
- [ ] La fecha de la cabecera (`EncabezadoPagina`) se parte en tres renglones a 375 px («LUNES, 21 DE / DICIEMBRE, 16:26 / ENV-001252»). Es
      pieza de todo el ERP: lo decide Felipe para todos los módulos.
- [ ] El texto de ejemplo del combo del proveedor al cerrar («Busca el proveedor o agrégalo») se corta a 375 px.
- [ ] `PaginaEstable` deja de reservar aire en el teléfono solo dentro de Recibir (`<SinReservaEnCelular>`). Si Felipe lo quiere en todo
      el ERP, basta montarlo en el layout de `(app)`: es una decisión que toca todos los módulos.
