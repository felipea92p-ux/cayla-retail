# Auditoría al milímetro — Registrar comprobante de una orden (IGV) · 2026-12-23 · rama `claude/igv-doble-factura-de-orden`

Medido: la pantalla real de `/compras/ordenes/comprobante/[id]` (`RegistrarComprobanteOrden`) en `next dev`, montada en una página temporal con una
orden inventada (10 × S/ 50.00) y sin base, a 1440×900 en claro y en oscuro y a 375×812 en claro, con las animaciones apagadas. Alcance: lo que
cambió (el segmento «IGV de la factura», su línea de ayuda, «con IGV» o «sin IGV» en el costo y «Subtotal sin IGV»).
Resumen: 0 graves · 0 medias · 2 leves (las dos ya estaban).

| Qué | Medida |
|---|---|
| Contraste de texto y de controles | 0 fallos en claro, en oscuro y a 375 px |
| Foco con teclado | 27 de 27 controles con anillo, ninguno tapado |
| Desborde a 375 px | ninguno (375 de 375; el segmento, 300 de 300) |
| Espacio | 0 blancos bajo 24 px; el único bajo 44 px con el dedo es «Quitar el renglón» |
| Letra | nada por debajo de 13 px |
| Pieza | `SegmentoDeslizante` en forma «campo», la misma de «Qué papel te dieron» y «Cómo se paga» |

## Lo que se arregló al mirarla
- La línea de ayuda del IGV usa `text-secundario`, no el café.

## Queda
- Leve: «Quitar el renglón» mide 38×44 a 375 px. No cambió.
- Leve: «Polos · Kero» y «1 renglón · 10 unidades» separan con «·». No cambiaron.

## No medido
La pantalla con una base y una sesión de verdad, el movimiento con las animaciones encendidas y `guias:recorrer`.
