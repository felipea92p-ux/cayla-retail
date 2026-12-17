# Auditoría al milímetro — «Catálogo con IA» bajo la foto grande de Editar producto · 2026-12-16 · claude/product-photo-ai-switch-da7efd

Resumen: 0 graves · 0 medias · 0 leves en la fila nueva (lo demás que marcan los medidores en el panel ya estaba)

Alcance: solo la fila nueva de `/productos/[id]/editar` (`components/ficha-producto/PanelDelTaller.tsx`). Pieza del repo:
`InterruptorCatalogoIA` sobre `<Interruptor>` (familia `casilla`, ADR-0358); no se dibujó nada nuevo.

Medido: 1440×900 claro · 375×812 táctil · 1440 oscuro (a la vista). Servidor local, base local; no se pidió ninguna foto a la IA ni se guardó nada.
Medidores: `/milimetro` (estados, con foco) y `/espacio`. **Sin medir:** `/tipografia`, `/color`, `/movimiento` y `/textos` (la letra, el color,
el movimiento y el texto los trae la pieza, ya usada en la misma ficha), y la versión quieta.

| Qué | Medido |
|---|---|
| Foco con teclado | anillo de 2 px en tinta, separado 2 px; nada lo tapa |
| Letra del rótulo | 16 px, 500, tinta |
| Con el dedo | dibujo 38×22, área de toque 44×44; sin desborde a 375 px |
| Aire | 12 px arriba y 14 a los lados, como los puntos de color; sin colores, 14 abajo (probado quitando los puntos) |
| Estados | sin hallazgos en la fila (apagados, cargando, errores, etiquetas, selección) |
| Consola | sin errores |
| Modo oscuro (`tema:auditar`, cuenta admin, 1440) | 0 hallazgos solo en oscuro; 1 heredado del claro |
