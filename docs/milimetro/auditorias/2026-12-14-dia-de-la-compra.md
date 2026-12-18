# Auditoría al milímetro — Mis compras, el día de la compra · 2026-12-14 · rama `claude/mystifying-kirch-16e4dd`

Medido: 1440×900 claro · 375×812 claro · 1440 oscuro · 1440 quieto, con la pieza cerrada («Compraste hoy, dd/mm») y abierta con un error.
Raíz: `[data-guia="compra.fecha"]` (`components/mi-plata/DiaDelPapel.tsx`). Servidor local de esta rama con una base propia y el seed.
Resumen: 0 graves · 0 medias · 0 leves de esta pieza; 2 corregidas en el camino; 2 hallazgos del campo de fecha de todo el ERP, de antes de este cambio.

Pantallas: `/compras/mi-plata/bolsa` y `/compras/mi-plata/compra`.

## Graves, medias y leves
Ninguna abierta.

Corregidas al mirarla:
- El texto de ayuda tapaba el porqué del rechazo: con una fecha de hace más de un año no se veía ningún aviso (WCAG 3.3.1).
- «Cambiar el día» dejaba el cursor en una caja que ya traía la fecha de hoy y lo tecleado se ignoraba. La caja se abre vacía y en modo estricto.

## Decidido a propósito o de antes de este cambio (sin severidad aquí)
- El borde de un campo con error mide 2,4:1 en claro y 2,7:1 en oscuro (`.caja-campo[data-tono="error"]`, `campos-y-casillas.css`); el porqué va
  además con ícono y texto. Es la cara de error de todos los campos (WCAG 1.4.11): se decide por `/unificar`, no aquí.
- El botón «Abrir calendario» mide 20×20 (`CampoFecha`): el área de toque de toda fecha del ERP (WCAG 2.5.8).

## Lo que salió bien
Foco: 3 piezas medidas, ninguna sin anillo ni tapada. Textos sin fallas medibles. Sin movimiento nuevo. A 375 px sin desborde y «Compré hoy» de 44 px de alto.
