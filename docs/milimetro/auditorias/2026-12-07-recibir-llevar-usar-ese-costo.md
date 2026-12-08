# Auditoría al milímetro — Recibir mercadería ▸ Llevar al stock: pedir el costo que se soltó al corregir · 2026-12-07 · `claude/zealous-nobel-34fb7c`

Medido: hoja «Llevar al stock» al volver de «Corregir ▸ Precio o costo», en claro y oscuro (quieto), y a 375×812 en oscuro con dedo (`pointer: coarse`). Servidor local contra un Postgres desechable, con datos inventados.
Resumen: **0 graves · 0 medias · 0 leves del cambio** · 1 cosa heredada, abajo.

Cambia una línea bajo el costo («Habían entrado a S/ 33.00. Usar ese costo», con `btn-enlace`) y el pie de la guía, que con la caja vacía
dice «Sin elegir: El costo» en vez de «Todo listo.». No hay pieza nueva.

## Medido

| Medidor | Claro | Oscuro | 375 con dedo |
|---|---|---|---|
| `/color` | 19 textos y 1 control medidos, 0 fallan | 0 fallas en la línea, el enlace y el pie | — |
| `/tipografia` | línea y enlace a 16 px, 0 hallazgos propios | igual | la línea cabe en un renglón |
| `/espacio` | enlace de 111×28 px | — | área de toque de 44 px (`btn-enlace`, `tacto.css`) |
| `/milimetro` (estados) | anillo de foco de 2 px; Enter sobre el enlace llena la caja y no guarda; el foco queda en la hoja | 0 hallazgos propios | — |
| `/textos` | 0 hallazgos propios | — | — |
| `/movimiento` | no aplica: no se mueve nada nuevo | — | — |

## Heredado (no es de este cambio)

El selector «Solo Tienda Lima / Todas las sedes» marca lo elegido solo con color (`PrecioDePrenda.tsx`).
