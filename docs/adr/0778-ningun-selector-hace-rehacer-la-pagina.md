# ADR-0778 · Ningún selector hace rehacer la página: la hoja que sigue al dedo y el menú que se despliega dejan de entrecortarse

- **Fecha:** 2026-12-26 · **Estado:** construido; solo web, sin migración.
- **Pidió:** Felipe: «cuando hago scroll hacia abajo en el modal para quitarlo, se ve como que se entrecorta todo y eso se ve horrible […]
  también suele pasar cuando se despliegan las pestañas del menú lateral».
- **Sigue a:** ADR-0479 (la hoja del celular sigue al dedo y aleja lo de atrás), ADR-0623 (fluidez: lo que se desplaza no se desenfoca),
  ADR-0681 (el vidrio que dobla: la lente de la hoja) y ADR-0715 (el velo propio, medido en el motor de Safari).

## El problema

Se midió como en ADR-0623: Chromium a 375 × 812 con pantalla táctil, el procesador 4 veces más lento y sin tarjeta gráfica (un teléfono
modesto), con un dedo de verdad enviado por el protocolo del navegador. En Fichas, con «Registrar cliente» abierta:

| Qué se hizo | Cuadros/s | Tirones (más de 33 ms) | Elementos rehechos por cuadro |
|---|---|---|---|
| El dedo baja la hoja 120 px y la suelta | 34 | 48 | 775 (toda la página) |
| El dedo la pasea 2 s sin soltar | 29 | 160 | 775 |
| El dedo lleva el menú hacia la izquierda | 32 | 34 | 680 |

Casi todo el tiempo de cada cuadro se iba en **recalcular estilos**, no en pintar ni en el desenfoque: por cada cuadro el navegador
rehacía el estilo de todos los elementos de la página. Tres causas, cada una comprobada quitándola en caliente:

1. **Un selector miraba el atributo `style` dentro de un `:has()`** (`finanzas.css`, desde el 2026-11-16):
   `.fin-tabla-wrap:has(> .fin-tabla:not(…, [style]))`. Con eso, cada estilo escrito desde código (`el.style.transform = …`, que es como
   la hoja sigue al dedo, como lo de atrás se aleja y como el menú ubica su marca) cuenta para el navegador como «cambió algo que un
   `:has()` mira». Una sola escritura rehacía 680 de 692 elementos; sin la regla, 1 o 2. Ninguna tabla llevaba ese `style`: la
   excepción no hacía nada.
2. **Tres reglas tenían un `:has()` seguido de un último tramo que no nombra nada** (`… :has(> .toque) > :not(.toque)`,
   `… div:has(> :nth-child(2)) > *`). El navegador guarda una sola lista, compartida por todos los `:has()` de la página, de a quién
   rehacer cuando un `:has()` cambia de respuesta; un último tramo sin clase, id ni atributo mete ahí «todo lo de abajo», y como `<html>`
   y `<body>` también tienen reglas con `:has()`, «abajo» es la página entera. Por eso tocar un grupo del menú (`aria-expanded`), abrir
   una hoja (`aria-hidden`) o enfocar un campo rehacía la página completa (681 elementos; 602 al enfocar).
3. **La hoja llevaba `anchor-name` también en el celular.** Es el ancla de su lente de vidrio (ADR-0681), que solo vale en escritorio con
   la hoja quieta. Una hoja con ancla cuesta un recálculo de posiciones y dos pintados por cada cuadro en que se mueve, aunque sus
   ancladas no se vean.

## Qué decidí

1. **Ningún selector mira `[style]`.** La tabla de Finanzas que trae su propio ancho lo dice con la clase `fin-tabla-ancho-propio`.
2. **Después de un `:has()`, el último tramo nombra una clase, un id o un atributo.** Las tres reglas se reescribieron sin cambiar a
   quién alcanzan ni cuánto pesan en la cascada: la pieza de una campaña dice ella misma que tiene toque (`lc-pieza-con-toque`, la pone
   `PanelDeDescuento`), y «los hijos de una caja con dos o más» del documento del cobro se dice `> :not(:only-child)`. El rótulo de la
   sede en la cabecera de Vender se nombra (`data-marco-sede-rotulo`) en vez de `> span`, que alcanzaba a los 191 `<span>` de la página.
3. **En el celular la hoja no lleva lente, ni hermanas, ni ancla** (`conLente` pide `!enCelular` en `Modal.tsx`). En escritorio no cambia.
4. **Una prueba lo vigila y un comando lo mide.** `apps/web/fluidez/selectores.mjs` es la definición única de las dos formas;
   `lib/fluidez-selectores.test.ts` exige cero selectores con `[style]` y cero que rehagan la página entera, en las 140 hojas de estilo.
   Lo que solo vale al imprimir no cuenta (el navegador no lo carga en pantalla). `pnpm --filter web fluidez:medir` repite la medición
   del dedo en local.

## Resultado

El mismo equipo modesto simulado, la misma pantalla:

| Qué se hizo | Cuadros/s | Tirones (más de 33 ms) | Elementos rehechos por cuadro |
|---|---|---|---|
| El dedo baja la hoja 120 px y la suelta | 56 (antes 34) | 8 (antes 48) | 4 (antes 775) |
| El dedo la pasea 2 s sin soltar | 55 (antes 29) | 15 (antes 160), ninguno de más de 50 ms (antes 124) | 4 |
| El dedo lleva el menú hacia la izquierda | 48 (antes 32) | 28 (antes 34), 6 de más de 50 ms (antes 28) | 3 (antes 680) |
| Tocar un grupo del menú | — | — | 156 a 206 en el cuadro del toque (antes 680, toda la página) |

Los recálculos de posiciones mientras el dedo lleva la hoja bajaron de uno por cuadro a los pocos cuadros en que el asa se estira (de 57
a 18 en el primer caso). Las causas 1 y 2 se multiplicaban: con la regla de `[style]` puesta de nuevo sobre el código ya arreglado, cada
cuadro rehace 179 elementos (no 775) y el paseo de 2 s da 91 a 163 tirones. Los conteos no dependen de la máquina; los cuadros por
segundo sí (se midieron dos veces seguidas, con y sin la regla, para compararlos en las mismas condiciones).

## Qué descarté

- **Quitar el desenfoque del velo o no mover lo de atrás mientras el dedo lleva la hoja.** Era la sospecha inicial (ADR-0623), pero la
  medición dice que el desenfoque no es lo que frena, y lo de atrás que acompaña al dedo es lo que Felipe eligió mirando (ADR-0479).
- **Juntar los movimientos del dedo en uno por cuadro y ceder el gesto cuando el navegador ya lo tomó.** Son cambios al gesto que no se
  pueden comprobar sin un iPhone; en Chromium el gesto ya llega una vez por cuadro.
- **Reescribir los tres «a lo que llega el Tab no queda bajo el pie»** (`… :has(.pie-hoja-fijo) :is(a[href], button, input…)`): alcanzan
  a todos los controles de la página, no a la página entera. Pasarlos a una variable cambia quién gana en la cascada frente a otros
  márgenes de desplazamiento (el de la nota de Vender), y cada pie pegado habría que volver a medirlo.
- **Tocar la regla del velo** (`[data-state="open"]:has(+ div > .hoja-serena)`): solo cuesta al abrir y al cerrar una hoja, y Radix ya
  rehace la página en ese momento al apagar los clics del `<body>`.

## Lo que queda

- Siete reglas con un último tramo que solo nombra una etiqueta (`b`, `h2`, `li`, `svg` y los tres de arriba). No rehacen la página
  entera, pero alcanzan a todos los elementos de esa etiqueta. Están contadas en `ETIQUETA_PENDIENTES` de la prueba: la lista solo baja.
- **No se midió en el motor de Safari.** Esta Mac no tiene Xcode (no hay simulador de iPhone) ni el WebKit de Playwright. Las tres
  causas son de cómo se escriben los selectores y valen para cualquier navegador, pero el número de arriba es de Chromium (Chrome y
  Android). Si en el iPhone sigue entrecortado, lo siguiente es medir ahí.

## Se rompe si

- Alguien escribe un selector con `[style]`, o un `:has()` seguido de `> *` o de `:not(…)`: la prueba lo pone en rojo y dice cuál.
- Una hoja vuelve a llevar `anchor-name` bajo 640 px: la prueba lee `Modal.tsx`.
- Una tabla de Finanzas con ancho propio (un `style` en la `<table>`) no lleva `fin-tabla-ancho-propio`: pasaría a fichas mirando su
  tarjeta, como las demás. Hoy no hay ninguna.

## Para Dynamic

`components/ui/Modal.tsx` está en la lista de lo que Dynamic mira: allá queda como tarea quitar la lente y el ancla de la hoja bajo
640 px, y revisar sus hojas de estilo con `fluidez/selectores.mjs` (no depende de nada de Retail).

## Actualización 2026-12-26: la luz de Configuración, y dos sospechas que la medición descartó

Con la causa principal arreglada, Felipe pidió buscar los mismos tirones en otras partes y arreglar «lo que no se nota». Se midieron 36
pantallas a 375 px y 13 en escritorio, y de ahí salieron tres sospechas. Cada una se probó encendida y apagada antes de quedarse:

| Sospecha | Qué dijo la medición | Qué se hizo |
|---|---|---|
| La luz que sigue al mouse en Configuración | «Empresa y tiendas», 50 pasos del mouse con el procesador 4× más lento: 54 cuadros y 22 tirones; ahora 100 y 1. Elementos rehechos: 18.231 → 4.227 | Arreglada |
| El viaje de Movimientos (el punto y el sello de cada fila) | Suma ~200 recálculos al bajar, pero baratos: con todo quieto hay los mismos tirones (5 y 7) que con todo encendido (6 y 9) | No se toca |
| Los globitos ocultos de las barras (30 en Historial de ventas) | Con y sin desenfoque dan lo mismo (30 y 33 tirones contra 33 y 29): Chromium ya no dibuja lo que está a `opacity: 0` | No se toca |

**La luz (`useLuzDelMouse`).** Medía un bloque, le escribía, medía el siguiente: cada medida obligaba a recalcular la página. Y escribía en
todos los bloques aunque la luz no les llegara. Ahora mide todos, después escribe, y solo en los que la luz alcanza (`lib/luz-del-mouse.ts`,
240 px: el círculo más grande se apaga a los 231); al que deja de alcanzar le escribe una última vez para que se apague. Se ve idéntica:
comparada píxel a píxel con el código anterior en cinco posiciones, en claro y en oscuro. `lib/luz-del-mouse.test.ts` falla si el círculo del CSS
crece más que el alcance.

**Lo que se aprendió.** Muchos recálculos no son un tirón. Antes de cambiar una animación que Felipe eligió mirando, se apaga entera y se mide:
si los tirones siguen, no era ella.

**Lo que sigue pesando** en una computadora sin tarjeta gráfica es el desenfoque del vidrio visible (la cabecera y los bloques que se
desplazan): sin él, esas pantallas pasan de 20-23 a 49-60 cuadros/s. Cambia el aspecto, así que lo decide Felipe. Con tarjeta gráfica, Inicio y
Configuración van a 58-60 al desplazarse.
