# Auditoría al milímetro — Caja más clara (`/caja`) · 2026-12-30 · rama `claude/pantallas-por-mejorar`

Medido: `/caja` con la caja abierta (Lima con ventas, Trujillo sin ventas) y sus hojas, en la compilación de producción sobre un banco local propio. Chromium a 1440 claro y
oscuro y a 375 claro; mirado también a 768, 1024, 1280 y 1920, y con el motor de Safari de la Mac a 1440 y 375.
Resumen: 0 graves · 3 medias arregladas · 2 leves abiertas · 5 decididos a propósito.

| Qué | 1440 claro | 1440 oscuro | 375 claro |
|---|---|---|---|
| Texto con poco contraste | 0 de 107 | 0 de 107 | 0 (medido por píxeles) |
| Blancos chicos (24 px con mouse, 44 con dedo) | 0 | no aplica | 0 |
| Cifras sin columna, montos que se parten | 0 | no aplica | 0 |
| Foco invisible, flojo o tapado (45 controles) | 0 | 0 | no aplica |
| Desborde a lo ancho | 0 | 0 | 0 |

- **Letra:** siete tamaños a 1440 px (13, 14, 16, 21, 28, 44 y 46); antes, quince. A 375 px son ocho, todos de la escala o de exhibición.
- **Movimiento:** con las animaciones encendidas, 20 piezas entran una vez y todo queda quieto a los 660 ms; ningún bucle. Con «menos movimiento», 0. Tiempos sueltos: 0.
- **Contraste sobre el degradado, por píxeles:** en claro, el mínimo es 4,87 (la cifra grande en mostaza) y 5,82 en letra chica; en oscuro, 3,61 en esa cifra de 44 px, que
  pide 3, y 6,42 en letra chica. A 375 px, con el titular a 28 px (también pide 3): 3,46 en claro y 3,16 en oscuro; en letra chica, 5,36 y 6,16. `tema:auditar` marca textos sobre el degradado que no alcanza a ver: revisados uno por uno, pasan.

## Se arregló

| Peso | Dónde | Antes | Ahora |
|---|---|---|---|
| Media | «Dónde ganas y dónde pierdes» a 375 px | 16 px adentro contra 8 afuera: el grupo se leía partido | 16 y 16 |
| Media | «Cómo cerró cada día» en la vista de respaldo, a 1440 px | se salía 68 px de su tarjeta (venía de antes) | cabe: mira el ancho de su tarjeta |
| Media | Bajo el título, a 375 px en Safari | 20 px vacíos donde no hay botones | 0 |

## Decidido a propósito

- **7, 9, 14, 18 y 22 px** en la cuenta del cajón, la insignia de cambio y el titular: son los de la maqueta que Felipe aprobó.
- **El titular a 28 px con interlineado 1,14** en el celular: es una frase de exhibición de dos líneas, no lectura.
- **El anillo y la barra de avance «sin contraste»:** el medidor lee el arco contra sí mismo; su pista y su cifra van sobre la tinta del titular.
- **«CLAURE» en mayúsculas:** es el nombre de la marca.
- **«Vender» se corta a 320 px** en la barra de abajo; a 360 px entra completo.

## Leves, abiertas

- El nombre de un movimiento muy largo se corta con «…» en computadora; entero sale en su detalle.
- «de S/ 4,137 de ayer», dentro del anillo, va a 13 px con interlineado 1,25: a 14 no entra en el hueco.

## Prueba ciega

Un agente sin contexto, en el papel de una vendedora en su primer día, miró dos capturas. Acertó cómo va el día, de dónde sale el efectivo del cajón, con qué botón
se registra un gasto, dónde abrir una venta y cómo se cierra. Su duda «Ver los 12, ¿12 qué?» se arregló: en computadora dice «Ver los 12 movimientos». Quedan para que
Felipe las vea en uso: «Te faltan S/ 2,358» junto a «S/ 1,509 por debajo» son dos medidas (el día entero y a esta hora), y «POS» no lo conoce quien recién entra.

Capturas: `capturas/2026-12-30-caja-mas-clara-1-computadora.jpg` y `capturas/2026-12-30-caja-mas-clara-2-celular-y-oscuro.jpg`.

## Sin medir

- Un iPhone de verdad y el equipo de una tienda.
