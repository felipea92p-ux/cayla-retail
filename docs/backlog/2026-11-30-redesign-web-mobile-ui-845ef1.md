## 🧾 Mis compras, más compacta (2026-11-30) — solo web, sin migración; rama `claude/redesign-web-mobile-ui-845ef1`

- [x] Maqueta web y celular aprobada por Felipe (`docs/maquetas/mis-compras-compacto-2026-11/`).
- [x] «Lo que sigue» (`LoQueSigue`): el camino en cuatro rayitas, la frase de lo que toca (`loQueSigue`, con prueba) y su botón; «Cerrar mi ronda» vive ahí (`BotonCerrarRonda`).
- [x] El número de la ronda una sola vez, junto al título; la billetera ya no lo repite.
- [x] Las tres acciones en columna (`AccionDelDia compacta`); en el celular, tres botones en fila.
- [x] «En esta ronda» por día (`ListaPorDia`, `diasDeLaLista`): filtro de píldoras, días plegables, platas seguidas juntas, «Lo paga Compras» bajo el monto, buscador desde 16 filas.
- [x] Envíos y «Por definir» en la columna de lo pendiente (plegados en el celular); rondas anteriores en lista corta, con las anotaciones sueltas aparte.
- [x] Guía interactiva al día (pasos «Lo que sigue» y «Ver solo una parte»), huellas aceptadas; pruebas de reglas de pantalla en verde; `/milimetro` auditado (`docs/milimetro/auditorias/2026-11-30-mis-compras-compacta.md`).
- [ ] **Sin probar con una cuenta real** ni con la base local: se midió con datos inventados en una página temporal. Falta mirarla en el ERP con una ronda abierta de verdad.
- [ ] `/formidable`, `/chaos` y `guias:recorrer` sobre `/compras/mi-plata`.
- [ ] Cambia `app/estilos/vidrio/pantalla.css` (`.mc-accion[data-compacta]`): queda como tarea en Dynamic si allá existe la misma pieza.
