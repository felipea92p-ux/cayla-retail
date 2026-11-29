# Auditoría al milímetro — «¿Qué tiene esta prenda?» versión A, en Editar producto · 2026-11-29 · `claude/casillas-precio-iconos`

Medido en local (base de e2e, cuenta Admin del seed, sin guardar nada) con los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color` y
`/textos`, cargados por `fetch` desde `apps/web/public/__milimetro` (borrados después), sobre la pieza (`[data-guia="editar.que-tiene"]`):
1440 × 900 en claro y oscuro; 375 × 812 mirado en captura; Nuevo producto mirado en el navegador (íconos, hover, soles del «?»).

Resumen: **0 graves · 0 medias · 0 leves** en la pieza · lo heredado de la pantalla, abajo.

## La pieza
- Letra en la escala: «Objetivo» y «Sugerido» 13 px, los valores 18 px con `tabular-nums`, los nombres 16 px, «+3 %» 14 px tabular.
- Íconos lucide de 20 px en su `vd-lente` de 32 px, sin `strokeWidth`; la fila marcada en `vd-marca`, la otra en `vd-placa`.
- Estados: 0 apagados, 0 ocupados que se pulsan, 0 errores, 0 etiquetas faltantes; foco medido en sus 11 controles, sin anillo flojo ni tapado.
- Color: 87 textos en claro y en oscuro, 0 fallan; ninguno de los 9 controles que fallan es de la pieza.
- Movimiento: fondo, filo y color del ícono en 200 ms con `--ease-cayla`; quieto de fábrica (ADR-0625).

## Heredado de la pantalla (no es de este cambio)
- 9 cajas de stock (`caja-cayla «0»`, Variantes y Stock por talla) con borde y relleno a 1.06:1. — `/color`.
- El segmento «Unidades» solo cambia de color al elegirse. — `/color`.
- «Lo que hay hoy en esta sede…» a 13 px y el botón «Falta tejido y 2 más…» partido en dos líneas. — `/tipografia`, `/textos`.

## Sin medir
- `/movimiento` con medidor (se revisó en el código: 200 ms, sin bucle).
- La línea «Objetivo / Sugerido» en «Compré ropa» en el navegador (misma pieza que en Editar).
