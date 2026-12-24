# Auditoría al milímetro — Editar producto ▸ Precios en una terminal: «Cambiar el precio de» · 2026-12-24 · rama `claude/precio-por-color-cbfe56`

Medido: la pantalla real en `next dev` con la base local, en Chrome a 1440 × 900, 1024 × 768 y 375 × 812, en claro, en oscuro y con teclado. Medidores de las siete skills sobre la sección 4 (sin gráficos).
Resumen: 0 graves · 0 medias · 3 leves.

**Pieza:** `SegmentoDeslizante forma="modo"`, la misma de las pestañas de arriba (decidida, ADR-0358). No se dibujó nada nuevo: lleva delante «Cambiar el precio de», que dice qué hace y evita que se lea como otra fila de pestañas.

| Qué | Medida |
|---|---|
| Contraste en oscuro | 0 hallazgos (`tema:auditar`, escenario `producto.editar-precio-de-un-color`) |
| Desborde | ninguno a 1440, 1024 ni 375 px |
| A 375 px | las tres opciones caben enteras; el control mide 44 px de alto |
| Teclado | Tab entra a la opción elegida, ← → cambian de opción y lo escrito no se pierde |
| Lo que cambia | casillas en ámbar con seminegrita, y su frase bajo la tabla: no depende solo del color |

## Lo que se arregló al mirarla
- «Toda la prenda» no cabía en su cápsula a 375 px: ahora dice «Todo».
- La frase «Lima pasa a vender Negro a S/ 89.90» quedaba bajo «¿Qué tiene esta prenda?», lejos de la casilla que la provoca: ahora va pegada a la tabla.

## Queda (de antes de este cambio)
- Leve: la bajada de la tabla va a 13 px y es texto que se lee (la regla pide 14 como mínimo). Es la misma en las cuatro pestañas.
- Leve: entre la bajada y el selector queda un hueco de unos 80 px en escritorio, porque se reserva el alto de la bajada más larga («Costos») para que la tabla no salte al cambiar de pestaña (ADR-0185).
- Leve: a 375 px las casillas de precio miden 58 × 38.

## No medido
Safari y un celular de verdad.
