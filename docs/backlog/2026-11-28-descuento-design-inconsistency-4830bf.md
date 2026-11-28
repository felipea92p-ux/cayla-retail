## 🏷️ Apartados: el descuento de Vender (2026-11-28, ADR-0584 act.) — solo web, sin migración; rama `claude/descuento-design-inconsistency-4830bf`

- [x] Apartar (escritorio): la hoja lateral de Vender sobre lo escaneado; la ×, el velo y Esc la cierran. Probado en local con datos inventados a 1280 y 1024 px, en claro y oscuro: 10 % a todo, S/ 10 a una prenda, 20 % pide el argumento, «Quitar descuento».
- [x] Apartar (celular, 375 px): la misma pieza en la hoja que sube. Precios enteros.
- [x] «Todo el apartado» en vez de «Todo el ticket»; precios que se cortaban en «¿A qué prendas?» (también en Vender).
- [x] Guías de Vender y Apartados al día (huellas aceptadas); el registro de la guía de foco ya no lista la hoja vieja.
- [ ] **Sin probar en el navegador:** «Editar apartado ▸ Descuento» (usa la misma hoja que sube, con lo que el apartado ya llevaba en «Quedaría en»).
- [ ] **Diferencia con la regla de la guía de foco:** el botón «Aplicar descuento» de Vender se apaga mientras falta algo (dice debajo qué); la hoja vieja de Apartados no se apagaba. Ahora los dos hacen lo que hace Vender. Si debe pasar a `confirma`, es un cambio de la pieza de Vender: decide Felipe.
- [ ] **Sin pasar:** `/milimetro auditar`, `/formidable`, `/chaos` de la hoja en Apartados.
