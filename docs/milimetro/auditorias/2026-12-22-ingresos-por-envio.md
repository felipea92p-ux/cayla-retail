# Auditoría al milímetro — Ingresos por envío · 2026-12-22 · rama `claude/shipment-closure-income-org-abe437`

Medido: el ERP local (`next dev` en `localhost:3010`, base propia), cuenta admin en Tienda Trujillo, `/inventario/movimientos?vista=ingresos&p=90`
a 375, 768, 1024, 1440 y 1920 en claro; en oscuro, a 375 con la guía. Alcance: el segmento, el buscador, los días y las filas de envío, cerradas y
abiertas. La tabla de adentro ya existía. Ficha: `docs/milimetro/ingresos-por-envio.md`.
Resumen: 0 graves · 0 medias · 1 leve (antes: 1 media, los botones empujaban las prendas; y 1 leve, el mes repetido).

| Qué | Medida |
|---|---|
| Desborde a 375 | ninguno; ningún texto cortado; ningún `id` repetido con dos envíos abiertos |
| Alto de la fila a 375 | de 48 a 121 px (mínimo pedido: 44) |
| Letra | 13, 14 y 16 px, de la escala; 13,5 px viene de una pieza que ya existía |

## Lo que se arregló al mirarla
- **Al abrir un envío, seis controles iban antes que la primera prenda.** Ahora van «Ver el envío» y «Más» en una línea; la frase y los globos de la
  tabla salen solo si se filtra o si hay más de 6 modelos (`dentro` en `<TablaViva>`).
- **«Del 12 de noviembre al 14 de noviembre» subía la fila a 196 px.** Dice «del 12 al 14 de noviembre».

## Queda
- Leve: las opciones de `<SegmentoEnlaces>` miden 36 px de alto a 375, dentro de su caja. Es la pieza única, igual en todas las pantallas.
