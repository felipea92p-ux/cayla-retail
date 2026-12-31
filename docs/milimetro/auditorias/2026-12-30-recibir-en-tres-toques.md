# Auditoría al milímetro — Recibir: la portada, la mesa y el cierre · 2026-12-30 · rama `claude/elastic-moser-8d46c6`

Medido: `/recibir` y `/recibir/envio/[id]` en `next dev` con una base local propia, con la cuenta del Admin y la de la tienda. Chromium de 360 a 1920 px, con mouse y con el dedo, claro y oscuro; el motor de Safari a 1440, 1366 y 375. Medidores de color, espacio, estados, textos, tipografía, tacto, tema y textos cortados, en la pantalla recién abierta y en 22 estados abiertos (hojas, menús, paneles).
Resumen: 0 graves · 0 medias · 2 leves.

| Qué | Medida |
|---|---|
| Textos cortados | 0 de 3.730 en la pantalla recién abierta (8 anchos); 0 de unos 41.000 con las hojas abiertas, salvo uno de otro módulo (abajo) |
| Contraste del texto | 0 fallas en claro y en oscuro, en 12 estados |
| Lo que se toca con el dedo | 44 px o más en 11 estados a 375 px |
| Lo que se toca con el mouse | nada bajo 24 px |
| Foco | siempre a la vista; ninguna casilla queda detrás del pie ni de la cabecera |
| Letra | cinco escalones; lo más chico, 13 px; interlineado y medida sin fallas |
| Rojo en la pantalla | 0 piezas en la mesa: queda para el error |
| Desborde a lo ancho | ninguno entre 360 y 1920 px |

## Lo que se arregló al medir
- **Tocar «S/» o el borde de la caja del precio no llevaba a escribir.** En el celular, con «Queda igual» adentro, el campo dejaba 13 px donde tocar: ahora la caja entera lleva a escribir.
- **En el celular, «Siguiente» del teclado llevaba a una casilla tapada por el pie.** Ahora queda a la vista: recorridas las 18 de una prenda.
- «Vale en solo Tienda …» dibujaba dos flechas: queda la de la pieza.
- El borde de las casillas del celular iba al 55 %: va entero, como en la maqueta y como pide la regla (3:1).
- El «0» de una casilla vacía bajaba del tono más tenue que se lee: usa `tenue`, sin otra opacidad encima.
- La respuesta de la IA sobre el precio partía «propues-ta» en una columna angosta: va a lo ancho, bajo el costo y el precio.
- «Llenar todas con…» no se podía deshacer: entra en la memoria de «Deshacer».
- Dos avisos decían que una prenda sin tallas «entra al almacén»; no entra hasta tenerlas, y ahora lo dicen.

## A propósito
- Las siete medidas fuera de los múltiplos de 4 (5, 7, 9, 14, 18, 22 y 26 px) son las de la maqueta que Felipe aprobó.
- La casilla con prendas es oscura entera: el estado lo dice el fondo y el número, no un borde.
- La opción elegida («+1», «Contar») se distingue por la gota y su filo, como en todo el ERP.

## Queda
- Leve: el nombre fijo («Falda») y lo que se escribe después no comparten la línea base por 1 px.
- Leve, de otro módulo: en «Bajar al piso» a 360 px, el ejemplo del buscador se corta 42 px (`BajarAlPisoForm.tsx`).

## No medido
Un iPhone de verdad, la cámara de «Leer etiqueta» y la impresora de etiquetas. Sin capturas aquí: la base de prueba lleva nombres de marcas que no van en un repositorio público.
