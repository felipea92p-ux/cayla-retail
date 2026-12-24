# Auditoría al milímetro — la cámara de «Escanear prenda» (`/inventario`) · 2026-12-23 · `claude/escanear-prenda-celular`

Medido con Playwright y un video simulado de etiquetas, cuenta Líder en Tienda Lima, base local. Vistas: 375 × 812 claro y oscuro,
360 × 640 oscuro, 320 × 568 claro y 1440 × 900 claro.

Resumen: **0 graves · 0 medias · 1 leve**.

| Qué | Vista | Resultado (Medido) |
|---|---|---|
| La cámara no se reinicia al cambiar de modo | 375 y 360 | las aperturas no suben al pasar a «Bajar en tandas» ni al leer |
| La bandeja no salta | 375 | 224 a 225 px en todos sus estados |
| Nada se sale | 320, 375, 1440 | 0 piezas fuera del ancho |
| Tacto | 375 con el dedo | − y + de 48 px; «Listo» de 48; el selector de 44 (sus opciones, 36 adentro) |
| Contraste (`tema:auditar`) | `existencias.camara`, `bajar.camara`, `cuadrar.camara` | 0 hallazgos solo en oscuro |
| Guía (`guias:recorrer`) | 375 | 23 pasos, en verde |

## Lo que se arregló en el camino

- «Escribir el código» (sin permiso de cámara) no se leía: negro sobre negro en oscuro. Pasó a `boton-sobre-video` en los tres visores.
- El «+» de Bajar al piso no volvía a sumar una prenda que se había bajado a 0 (`pasoDeCantidad`).
- «La tengo en la mano: corregir y colgar» se cortaba a 375 px: ahora dice «La tengo en la mano».
- A 320 px, «Bajar en tandas» tocaba el borde de su píldora.

## Leve

1. **Las opciones del selector** miden 36 px dentro de su caja de 44, como en todo el ERP.

## Capturas

- `capturas/2026-12-23-escanear-prenda-375.jpg`: ver la prenda, bajar en tandas, con tres prendas y la lista al tocar «Listo».
- `capturas/2026-12-23-escanear-prenda-vender-cambios-375.jpg`: Vender en claro y oscuro, y Vender y Cambios sin permiso de cámara.
