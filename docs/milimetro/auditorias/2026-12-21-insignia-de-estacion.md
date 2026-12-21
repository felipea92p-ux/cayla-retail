# Auditoría al milímetro — La insignia de las estaciones de impresión · 2026-12-21 · rama `claude/sharp-neumann-19f313`

Medido: la insignia de la estación de etiquetas en `/inventario` y la de la caja, en la base local, a 1440 y 375 px, en claro y en oscuro,
con las animaciones apagadas y encendidas, y en su versión maciza (modo liviano). Alcance: la insignia (`components/impresion/InsigniaDeEstacion.tsx`)
y su vidrio (`--vidrio-flota-letra-fondo`); el resto de la pantalla no cambió. Cierra la «Media 1» de la auditoría de la cola de etiquetas
(`2026-12-21-cola-de-etiquetas-al-almacen.md`, rama `claude/objective-blackwell-5746ef`).
Resumen: 0 graves · 0 medias · 0 leves.

## Piezas (el árbol de `/milimetro`)
- La insignia es `<Chip>` (familia `estado`, decidida el 2026-10-07): pizarra si la estación trabaja y ámbar si no llega a su cola. No cambia.
- Las dos estaciones dibujaban la misma insignia copiada a mano. Ahora es una sola pieza, `InsigniaDeEstacion`, y `lib/vidrio-contraste.test.ts`
  falla si una de las dos la vuelve a dibujar con un `<Chip>` propio.
- El vidrio es una receta nueva de `vidrio/recetas.css`, `--vidrio-flota-letra-fondo`: el de lo que flota, más tapado. Tiene su versión maciza en
  `recetas.css`, `aguanta.css` y `liviano.css`.

## La decisión (Felipe, opción A)
Sobre el vidrio de siempre (`--vidrio-flota-fondo`, 74 % en claro y 88 % en oscuro) solo pasa el contorno de tinta. La neutra, el rojo y el ámbar
de «sin conexión» no llegan, y en oscuro ni el vidrio opaco alcanza (4,13:1), porque la lente de color del chip lo aclara. Se armaron las tres
opciones en vivo, con las clases reales, sobre un mismo vidrio más tapado:

| Peor caso medido | Claro: normal / sin conexión | Oscuro: normal / sin conexión |
|---|---|---|
| Hoy | 3,16 ✗ / 3,31 ✗ | 3,11 ✗ / 3,33 ✗ |
| **A · La de hoy, más tapada (elegida)** | **4,69 / 4,92** | **4,88 / 5,21** |
| B · Neutra | 7,29 / 4,92 | 6,44 / 5,21 |
| C · Contorno de tinta | 16,16 / 4,92 | 12,28 / 5,21 |

Capturas de la lámina: `capturas/2026-12-21-insignia-estacion-opciones-claro.jpg` y `-opciones-oscuro.jpg`. Para la receta se probaron, en claro,
el vidrio del 88 al 96 % (al 92 % quedaba en 4,52, sin margen) y, en oscuro, el vidrio, el papel y la crema del 88 al 100 %.

## Medido (la insignia real, después)
- **Contraste `[Norma]` WCAG 1.4.3.** Peor caso, con una tarjeta de tinta debajo en claro y una clara en oscuro: 4,69 en claro y 4,88 en oscuro;
  «sin conexión», 4,92 y 5,21. Sobre el fondo de siempre: 5,17 en claro y 5,34 en oscuro. Las dos estaciones dan las mismas cifras en los cuatro
  estados: la de la caja se midió con su cola simulada (vacía y caída), para no tomar boletas de la base local. Antes y después, sobre la tarjeta
  oscura: `capturas/2026-12-21-insignia-estacion-antes-claro.png`, `-despues-claro.png`, `-antes-oscuro.png` y `-despues-oscuro.png`; «sin conexión»:
  `-sin-conexion-claro.png` y `-sin-conexion-oscuro.png`; la de la caja, `-caja-claro.png`.
- **Versión maciza** (modo liviano; vale lo mismo con «menos transparencia» y «más contraste»): papel opaco y sin desenfoque. Da 4,94 en claro y 4,79
  en oscuro, pase lo que pase por detrás.
- **`color/medir.js`** sobre la pantalla, a 1440 px en claro y en oscuro: 0 textos que fallan; la insignia no aparece.
- **`milimetro/medir.js`** con `raiz` en la insignia: 0 apagados, 0 errores, 0 seleccionados y 0 bucles, también con las animaciones encendidas.
  La insignia no tiene animaciones propias.
- **`espacio`, `movimiento` y `textos`**: nada sobre la insignia. Mide 221 × 35 px y cabe entera a 375 px.

## Revisado y descartado
- `tipografia/medir.js` la lista en «lectura chica» (13 px): es el escalón de las insignias (ADR-0691, `text-xs`), no un párrafo de lectura.
- A 375 px la insignia cae encima de la isla de abajo de Existencias (`barra-abajo`). Su lugar no cambió en este PR, y una estación nunca corre
  en un teléfono: solo en la ventana de etiquetas o de la caja, o en la Mac con el ayudante (`EstacionDeEtiquetas.tsx`). Aun así, sobre la isla
  da 4,72:1.
- Dos `:hover` fuera de `@media (hover: hover)` (`.barra-t`, `.parecidas-punto`): son globales, de antes, y `hover-con-mouse` pasa.

## No medido
- El foco: la insignia no recibe el foco (es un `role="status"` con `pointer-events: none`).
- Con una foto de colores detrás: se midieron los extremos de la paleta (tinta, crema, papel y el Lienzo), que acotan lo que puede pasar.
- **Fuera del alcance, a mirar:** en oscuro, el `<Chip>` pizarra sobre el vidrio de lo que flota de siempre queda en 4,2–4,3:1 aun sobre el fondo
  de la página (columna «Hoy» de la lámina). Si otras pantallas lo ponen sobre vidrio en oscuro, puede pasarles lo mismo. No se midió fuera de
  esta pieza.
