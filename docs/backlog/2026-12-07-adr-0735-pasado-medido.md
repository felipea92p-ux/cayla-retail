## 🧾 ADR-0735, el pasado ya medido (2026-12-07) — solo documentos; rama `claude/adr-0735-pasado-medido`

- [x] ADR-0735 «El pasado» con los conteos de producción: 14 de 205 tandas deshechas, 84 líneas, 48 eslabones rotos, 8 tallas con el costo distinto de su libro, S/ 5.75 en el Balance (sin contar unos S/ 50 de la talla con prendas), y la trampa de `recibidos_archivados`. El pendiente de medir queda marcado en `docs/backlog/2026-12-04-costo-corregir-salida-reversion.md`.
- [x] **Prueba con uso real** (2026-12-07, solo lectura): las 2 tandas deshechas después del pegado dejaron sus 9 filas `reversion` y cada prenda coincide con su libro.
- [ ] **Reparar las 8 tallas (decisión de Felipe):** a las 7 sin prendas, la fila `reversion` que faltó; a la que tiene prendas, su costo en lo que dice su libro. SQL y verificación preparados y ensayados en una base privada (fuera del repo); no se corre sin su OK.
- [ ] **Por qué se deshacen tantas tandas:** 16 de 224 al 2026-12-07, la mitad antes de 15 minutos, y en 10 el motivo dice solo «mal». Mirar «Llevar al stock»: lo que alguien no nota queda como stock en la talla o el color equivocado.
