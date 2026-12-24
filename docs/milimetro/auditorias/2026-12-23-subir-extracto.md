# Auditoría al milímetro — Subir extracto · 2026-12-23 · rama `claude/wizardly-benz-301ff3`

Medido: el ERP local (`next dev`), la hoja «Subir extracto» de Finanzas ▸ Dinero con datos inventados y una base de mentira en el navegador, a
1024×768 en claro y en oscuro y a 375 px en claro, con las animaciones apagadas. Alcance: lo que cambió (el aviso «un depósito anotado no calza»,
el lote de Vendemás sin botón y sus textos).
Resumen: 0 graves · 0 medias · 2 leves (las dos ya estaban).

| Qué | Medida |
|---|---|
| Contraste de texto y de controles | 0 fallos en claro y en oscuro; dos «no concluyente» en oscuro (el chip «Cuadra» y un botón), leídos a ojo |
| Desborde a 375 px | ninguno (la hoja mide 361 de 361) |
| Espacio | 0 valores fuera de escala, 0 blancos bajo 24 px que fallen |
| Letra | 13, 14 y 16 px, y el título de la hoja; nada bajo 14 en lo que se lee |

## Lo que se arregló al mirarla
- **El lote que ya no se puede registrar decía «la comisión es …» justo encima de «no lo registres como comisión».** Ahora dice «faltan …», y esa
  línea separa la fecha de la sede con «en», no con «·».

## Queda
- Leve: «Usar otro extracto» mide 21 px de alto; pasa por la separación a su alrededor. No cambió.
- Leve: el resumen «Qué trajo» y la línea de un QR que no llegó todavía separan con «·». No cambiaron; Finanzas aún no está en la lista de módulos limpios.

## No medido
El anillo de foco con teclado (`{ foco: true }`).
