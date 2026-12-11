# 2026-12-11 — Producción: la hoja de compra pregunta el total (ADR-0707, actividades 1a y 1b)

- **Qué se hizo:** «Llegó una compra» abre preguntando cuánto llegó de cada tela y cuánto costó todo; la hoja saca el precio de cada línea al céntimo, avisa si sale raro y deja poner el día real de la compra. «El precio de cada uno» deja la hoja como era. Sin migración.
- **Por qué así:** quien compra para el Taller sabe el total, no el precio por metro sin IGV; la única compra con factura quedó como «1 metro a S/ 4,319». El diseño completo (comprar, usar, repartir) y las 11 decisiones de Felipe están en ADR-0707.
- **Qué falta:** probarla con Claudia sola antes de la primera migración; después, la actividad 2 (la base guarda «factura por llegar»). La primera versión de esta rama se perdió sin subir el 26-nov y se rehízo desde el registro de la sesión.
