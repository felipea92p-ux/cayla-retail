# Auditoría al milímetro — Vender: descartar una venta que no pudo subir · 2026-12-30 · rama `claude/controles-que-prueban`

Medido: `next dev` contra una base local aislada, Chromium a 375 × 812 (claro y oscuro) y a 1440 × 900.
Resumen: 0 graves · 0 medias · 0 leves nuevos.

**Qué cambió:** el texto de la confirmación, que ahora dice lo que pasa («No entra a la caja ni al stock. Queda anotada en Actividad»), un segundo texto
si no se pudo anotar, y los dos botones apagados mientras guarda. Ni medidas, ni colores, ni botones nuevos: la huella de la guía no cambia.

| Qué | Medida |
|---|---|
| Desborde a 375 px | 0 |
| Botones | los mismos (`btn-cayla`), con su alto táctil |
| Con la red cortada | la venta sigue en el equipo y lo dice |
| Con red | se anota, y recién entonces sale del equipo |

Capturas: `capturas/2026-12-30-descartar-venta-375.png` y `capturas/2026-12-30-descartar-venta-sin-red-375-oscuro.png`.
