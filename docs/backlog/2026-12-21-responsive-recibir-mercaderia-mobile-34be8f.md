## 📱 Recibir mercadería en el teléfono (2026-12-21) — rama `claude/responsive-recibir-mercaderia-mobile-34be8f`

Felipe mandó capturas de su teléfono con 7 observaciones (y una octava sobre los avisos de la portada). Hecho en esta rama: ver
`docs/bitacora/2026-12-21-responsive-recibir-mercaderia-mobile-34be8f.md`.

### Pendiente

- [ ] Probar en un teléfono real (Android e iPhone): el teclado con «Ya la tenemos» (el buscador sube y el pie se aparta), «Añadir foto»
      con cámara o galería, y la vibración de − y + (el iPhone no vibra: ahí confirma el destello).
- [x] Corridos en paralelo `/milimetro`, `/formidable`, `/chaos`, `tema:auditar` y `guias:recorrer` (2026-12-21); lo grave del caos
      quedó en `mover_modelo_al_contar`.
- [x] **En producción desde el 2026-12-21** (OK de Felipe, `apply_migration`, registrada como `20261221233119`): las dos funciones existen,
      `authenticated` la llama y `anon` no, corre como su dueña, y `fn_clave_de_modelo` junta «Polo␣invisible␣␣Mar» en «polo mar».
- [ ] **El texto de `fn_clave_de_modelo` y `mover_modelo_al_contar` en producción no es idéntico al del repo:** al mandarlo, la herramienta
      convirtió los `\u200B…` en los caracteres invisibles de verdad. Funcionan igual, pero sus huellas difieren y el check «SQL pegado»
      lo marcaría. Falta volver a escribir las dos con los códigos tal cual (`create or replace`, se repite sin efecto).
- [ ] Después: `pnpm datos:generar:produccion` y `pnpm datos:comparar` (con el volcado nuevo, `docs/datos/generado/COMO-REFRESCAR.md`).
- [ ] Propuestas de `/formidable` (esperan a Felipe): «¿Qué llegó?» pregunta primero «¿ya la venden o es nueva?»; la prenda más arriba en el
      teléfono (cabecera, trayecto y «Algo no dice de quién es» se comen media pantalla); el lápiz junto al nombre.
- [x] Arreglados (2026-12-21): los blancos de menos de 44 px con el dedo (el «⋯» redondo responde en 44 como «Volver»; los tachos de la lista
      medían 28 y 32 porque su regla de 44 estaba escrita antes que la de base; la × de cada talla y «¿Llegó algo dañado?»), el punto
      «Negro» en oscuro (el filo de la galería), «Contó Felipe Al…» (primer nombre, el entero en su globo), la galería de a tres (marca y
      código en su línea), el resumen de categoría en tres renglones, el texto largo sin espacios del vacío de «Ya la tenemos», y los dos
      pasos de la guía de `/recibir` que se saltaban a 375 px (pasos solo del celular sobre la primera tarjeta).
- [ ] Esperan a Felipe: «No se puede deshacer» seguido de «Deshacer» al quitar un modelo; la hoja de tallas sin «Listo».
- [ ] Los botones de envíos a medias de `/recibir` dicen su frase solo al lector y al pasar el mouse: en el teléfono solo se ve el número.
- [ ] La fecha de la cabecera (`EncabezadoPagina`) se parte en tres renglones a 375 px («LUNES, 21 DE / DICIEMBRE, 16:26 / ENV-001252»). Es
      pieza de todo el ERP: lo decide Felipe para todos los módulos.
- [ ] El texto de ejemplo del combo del proveedor al cerrar («Busca el proveedor o agrégalo») se corta a 375 px.
- [ ] `components/ui/MenuAcciones.tsx` cambió (la zona de 44 px del «⋯» redondo con el dedo): pieza que mira Dynamic, queda como tarea allá.
- [ ] `PaginaEstable` deja de reservar aire en el teléfono solo dentro de Recibir (`<SinReservaEnCelular>`). Si Felipe lo quiere en todo
      el ERP, basta montarlo en el layout de `(app)`: es una decisión que toca todos los módulos.
