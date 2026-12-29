# Auditoría al milímetro — «Llevar al stock»: el costo de antes, al lado de la caja · 2026-12-29 · rama `claude/busy-shaw-a68f5a`

Medido: la hoja real (`LlevarAlStock`) en `next dev`, en una página temporal con respuestas de la base inventadas, en Chrome a 1280 × 900 y 375 × 812, en claro y en oscuro, con mouse, dedo y teclado: 27 comprobaciones, 27 bien. Ficha: `docs/milimetro/costo-de-antes-al-recibir.md`.
Resumen: 0 graves · 0 medias · 1 leve.

| Qué | Medida |
|---|---|
| Lo que salta | nada: al llegar la respuesta (1,5 s de demora) y al tocar «Costó igual», lo de abajo queda en su lugar |
| Desborde | ninguno a 1280 ni a 375 px |
| «Costó igual» | 106 × 40 con mouse, 106 × 44 con el dedo |
| Teclado | Enter en «Costó igual» deja el cursor en la caja que llenó |
| Sin la base | la caja sale igual, sin referencia y sin error |

## Lo que se arregló al mirarla
- «Si no lo sabes, déjalo vacío» quedaba bajo «¿Dónde vale?» y parecía hablar de eso: ahora nombra el costo, y sale solo mientras falte y se pueda dejar vacío.
- Al llegar la respuesta, lo de abajo bajaba 4 px: el lugar reservado mide lo que mide el botón.
- El botón se va al tocarlo y con el teclado se perdía el cursor.

## Queda (de antes de este cambio)
- Leve: junto a la foto, con las cajas abiertas, queda un hueco bajo la categoría y la marca.

## No medido
Safari (su motor no está instalado en esta Mac), un celular de verdad y el recorrido completo de Recibir con una base.
