# Auditoría al milímetro — Productos: el conteo cuando lo buscado está descontinuado · 2026-12-17 · rama `claude/chaleco-producto-visibility-8bf945`

Medido: `/productos?q=<código de una prenda descontinuada>` en la base local, a 1024 y 375 px, en claro. Alcance: solo la frase nueva
(«1 producto descontinuado, ninguno activo»); el resto de la pantalla no cambió.
Resumen: 0 graves · 0 medias · 0 leves.

## Piezas (el árbol de `/milimetro`)
- No hay pieza nueva: la frase se suma al párrafo del conteo que ya existía (`components/FiltrosProductos.tsx`) y hereda su letra y su color.
- La tarjeta ya traía su insignia «Descontinuado».

## Medido
- Letra 16 px, renglón 24 px.
- Contraste 8.45:1 sobre el fondo de la página (claro).
- Un renglón a 1024 y a 375 px, sin desborde horizontal.
- El conteo sigue dentro de `aria-live="polite"`; la frase nueva va en el mismo párrafo.

## No medido
- Modo oscuro: la frase no trae color propio.
- Movimiento y estados: es texto, no se toca ni se mueve.
