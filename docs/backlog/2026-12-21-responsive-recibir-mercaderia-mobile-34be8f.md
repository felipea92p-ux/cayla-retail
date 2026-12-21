## 📱 Recibir mercadería en el teléfono (2026-12-21) — rama `claude/responsive-recibir-mercaderia-mobile-34be8f`

Felipe mandó capturas de su teléfono con 7 observaciones (y una octava sobre los avisos de la portada). Hecho en esta rama: ver
`docs/bitacora/2026-12-21-responsive-recibir-mercaderia-mobile-34be8f.md`.

### Pendiente

- [ ] Probar en un teléfono real (Android e iPhone): el teclado con «Ya la tenemos» (el buscador sube y el pie se aparta), «Añadir foto»
      con cámara o galería, y la vibración de − y + (el iPhone no vibra: ahí confirma el destello).
- [x] Corridos en paralelo `/milimetro`, `/formidable`, `/chaos`, `tema:auditar` y `guias:recorrer` (2026-12-21); lo grave del caos
      quedó en `mover_modelo_al_contar`.
- [ ] **Pegar `20261221224000_mover_modelo_al_contar.sql` en producción (espera el OK de Felipe).** Una parte, sin tablas ni políticas,
      idempotente. Sin ella, «Editar» con otra categoría o marca responde que no puede (la función no existe). Después:
      `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
- [ ] Propuestas de `/formidable` (esperan a Felipe): «¿Qué llegó?» pregunta primero «¿ya la venden o es nueva?»; la prenda más arriba en el
      teléfono (cabecera, trayecto y «Algo no dice de quién es» se comen media pantalla); el lápiz junto al nombre.
- [ ] De antes, vistos en esta ronda: blancos de menos de 44 px con el dedo («Más acciones» 34, tachos de la lista 28 y 32, la × de cada
      talla 24, «¿Llegó algo dañado?» 24 de alto); «No se puede deshacer» seguido de «Deshacer» al quitar un modelo; la hoja de tallas sin
      «Listo»; en oscuro, el punto del color «Negro» casi no se ve; a 375 px la guía de `/recibir` se salta «En qué va cada uno» y «Cuánto se
      recibió» (sus anclas son cabeceras de columna).
- [ ] Los botones de envíos a medias de `/recibir` dicen su frase solo al lector y al pasar el mouse: en el teléfono solo se ve el número.
- [ ] La fecha de la cabecera (`EncabezadoPagina`) se parte en tres renglones a 375 px («LUNES, 21 DE / DICIEMBRE, 16:26 / ENV-001252»). Es
      pieza de todo el ERP: lo decide Felipe para todos los módulos.
- [ ] El texto de ejemplo del combo del proveedor al cerrar («Busca el proveedor o agrégalo») se corta a 375 px.
- [ ] `PaginaEstable` deja de reservar aire en el teléfono solo dentro de Recibir (`<SinReservaEnCelular>`). Si Felipe lo quiere en todo
      el ERP, basta montarlo en el layout de `(app)`: es una decisión que toca todos los módulos.
