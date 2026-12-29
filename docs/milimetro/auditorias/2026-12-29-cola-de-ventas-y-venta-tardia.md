# Auditoría al milímetro — Vender ▸ aviso de ventas guardadas, Caja ▸ Cerrar caja y Detalle de un cierre · 2026-12-29 · rama `claude/system-stack-architecture-2ebd65`

Medido: las pantallas reales en `next dev` con una base local aislada, en Chromium a 1440 × 900 y 375 × 812, en claro y en oscuro. Medidores de
estados, espacio, tipografía, color y textos sobre cuatro momentos: el aviso con una venta por subir y otra rechazada, la pregunta de «Descartar», el
cierre con ventas por subir y el detalle de un cierre con una venta tardía. Sin gráficos nuevos: la cascada es la de siempre.
Resumen: 0 graves · 0 medias · 3 leves.

**Piezas:** ninguna nueva. «Reintentar» es `btn-secundario`, al lado de «Descartar» (`btn-peligro`), como ya estaba; el cierre usa `<Aviso>` y `<Chip>`.

| Qué | Medida |
|---|---|
| Contraste, claro y oscuro | sin fallas en lo cambiado; el más justo, «Nada» en oscuro, 5.45:1 (pide 4.5) |
| `tema:auditar` en `/vender`, `/caja` y `/caja/historial` | 0 hallazgos solo en oscuro (18 heredados del claro, de antes) |
| Desborde | ninguno a 1440 ni a 375 px, en los cuatro momentos |
| Guías | `guias:recorrer`: vender 23 pasos (18 a 375 px) y caja 22, en verde |

## Lo que se arregló al mirarla
- A 375 px el motivo del rechazo quedaba en una columna de una palabra por renglón: ahora toma todo el ancho y los botones bajan a su línea.
- El aviso de arriba decía «1 no pudo subir: revísalas»: ahora concuerda.
- El aviso pedía «No cierres esta pestaña», que ya no es cierto: ahora dice que no hace falta cobrarla otra vez.

## Queda
- Leve: el aviso de «1 venta guardada» llega a unos 84 caracteres por línea a 1440 px, y el del cierre a 93 (lo cómodo es 75).
- Leve: «subió después del cierre» va en la segunda línea de cada movimiento, a 13 px, como el resto de esa lista (de antes).
- Leve: esa segunda línea separa con «·», como el resto de esa lista (de antes; la pantalla no está en la lista de módulos ya limpios).

## No medido
Movimiento (no cambió nada que se mueva), Safari, un celular de verdad y un lector de pantalla.
