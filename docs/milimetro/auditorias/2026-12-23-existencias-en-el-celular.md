# Auditoría al milímetro — Existencias en el celular (`/inventario`) · 2026-12-23 · `claude/mobile-inventory-experience-04f043`

Medido: `/inventario` con seis medidores del set (estados, espacio, tipografía, color, textos y movimiento; sin gráficos en la pantalla),
con Playwright inyectando cada `referencia/medir.js` entero, más `tacto:medir`, `tema:auditar` y `guias:recorrer`. Servidor de la rama contra
la base local, cuenta Líder en Tienda Lima. Vistas: 375 × 812 claro, oscuro y con el menú «⋯» abierto; 1440 × 900 claro.

Resumen: **0 graves · 0 medias · 3 leves** (dos ya estaban).

## Lo que se midió

| Medidor | Vista | Resultado (Medido) |
|---|---|---|
| estados (`milimetro`) | 375 claro y oscuro; 1440 | 0 apagados, 0 errores, 0 sin etiqueta; con `{ foco: true }`, 39 controles a 375 y 80 a 1440: 1 anillo flojo |
| espacio | 375, menú, 1440 | «Escanear prenda» mide 52 px y queda a 32 px del borde; el bloque usa los 343 px útiles |
| tipografía | 375 | cinco tamaños: 13 · 14 · 16 · 18 y el título de 30; nada bajo 13 px |
| textos | 375, menú, 1440 | sin fallas |
| movimiento | 375 vivo | 2 animaciones, sin bucles; todo quieto a los 1,4 s |
| contraste (`tema:auditar`) | 375, oscuro, con 14 estados | 0 hallazgos solo en oscuro |
| tacto (`tacto:medir`) | 375 con el dedo | solo las tallas de un modelo con cuatro: 35 × 82 px |
| guía (`guias:recorrer`) | 375 y 1440 | 23 y 36 pasos, en verde |

## Lo que se arregló en el camino

- La letra de «Escanear prenda» en oscuro daba 1,9:1 (crema fija sobre el rojo claro del oscuro): pasó a `crema`, que se invierte.
- El botón medía 44 px porque `tacto.css` le ganaba a su hoja: su alto vive ahora en `vidrio/barras.css`.
- En «Colgar varias» los − y + medían 20 px y la última talla salía cortada: filas por talla para el dedo (`VariasEnCelular`).

## Leves

1. **Las tallas de un modelo con cuatro** miden 35 px de ancho con el dedo (82 de alto). La tarjeta entera abre la misma prenda.
2. **El anillo de foco del atajo puesto** («Todo») casi no se separa de su relleno: 1:1 a 375 y 1,07:1 a 1440. Viene de la píldora compartida.
3. **Pasos fuera de la escala de 4 px** (3, 5, 9 y 14) en la tarjeta Vitrina (ADR-0589). La mayoría son de antes.

## Sin medir

- El medidor de color no leyó los textos a 375 px (una capa le tapaba 60); ahí el contraste lo dio `tema:auditar`.
- La banda «Barrido en curso» y el atajo «Por colgar» en el celular: la base local no tiene esos casos.
