# ADR-0784 · Los cuatro tiempos con nombre, en todo el ERP

- **Estado:** construido el 2026-12-29. Extiende ADR-0611 (mejora 6) y no toca las excepciones de ADR-0136.
- **Pidió:** Felipe, 2026-12-29, después de elegir los tiempos de Comprobantes mirando `docs/maquetas/movimiento-rebote-2026-12`: «quiero pasar,
  hacer o evaluar todo lo que ya tenemos en el ERP de una sola vez, no quiero ir parte por parte».

## El problema

El ERP tenía los cuatro tiempos con nombre (`--t-resp` 100, `--t-cambio` 160, `--t-hoja` 260, `--t-momento` 480) y casi nadie los usaba: 1.439 de 1.700
duraciones del CSS eran números sueltos, con 72 valores distintos, más unas 200 utilidades `duration-…` y un ajuste de fábrica de 260 ms que
gobernaba todo `transition-colors`. La curva sí era una sola; el ritmo, no: dos chevrones iguales giraban en 200 y en 300 ms.

## Lo que se decidió

1. **Se elige por lo que hace la pieza, no por el número más cercano.** Color, borde o sombra al pasar o tocar: `--t-resp`. Algo que cambia de lugar, se
   abre o se va: `--t-cambio`. Algo que entra: `--t-hoja`. Una barra que se llena, un trazo, una cifra que cuenta: `--t-momento`.
2. **Una fila de piezas entra con 18 ms entre una y otra** (había de 14 a 150), y lo que se llena no espera a nada.
3. **`--default-transition-duration` es `--t-resp`.** Lo que se mueve lo dice: `duration-(--t-cambio)`.
4. **Lo que anima o espera desde JavaScript usa `lib/tiempos-con-nombre.ts`** (`T_CAMBIO`, `T_HOJA`, `T_MOMENTO`), cruzado con el CSS por la prueba.
5. **Tres familias conservan sus propios tiempos**, con nombre y motivo en `tema/tiempos-sueltos.mjs`:
   - las **coreografías que Felipe aprobó** (ADR-0136 y su lista). Se evaluaron: 22 de sus 864 duraciones pasan de 1,2 s;
   - la **hoja, el cajón y el lateral** (ADR-0479), en pareja con el gesto del dedo y su temporizador. Va aquí el
     despliegue de un grupo del menú (460 ms y su cascada), que Felipe pidió más pausado porque el corto era «muy brusco»;
   - los **destellos de «mira aquí»** (una fila recién guardada, un campo que falta): duran para que se alcancen a ver, de 0,9 a 3,4 s, y solo cambian color,
     halo u opacidad.

## Lo que se descartó

- **Ir módulo por módulo:** Felipe pidió lo contrario, y a medias el ERP tendría dos ritmos por meses.
- **Llevar cada número al más cercano:** 200 ms de un color y 200 ms de un acordeón no son lo mismo.
- **Pasar también las excepciones:** las eligió él, pieza por pieza y mirando.
- **Un quinto tiempo para los destellos:** es una decisión suya; queda propuesto en el backlog.

## Se rompe si

- Un temporizador en pareja con una clase vuelve a escribir su número: el elemento se iría antes o después de su salida.
- Una duración decide otra cosa que el movimiento. Pasaba en Etiquetas de precio: el guardia contra el doble clic era «lo que dura la salida + 120 ms» y al
  acortarla habría dejado quitar dos filas con un doble clic. Ahora tiene su propio número (`MS_DOBLE_TOQUE`).

## Cómo se vigila

`lib/tiempos-con-nombre.test.ts`, con `tema/tiempos-sueltos.mjs` como definición única: cero números sueltos fuera de las excepciones, y los de JavaScript iguales a
los del CSS. `pnpm --filter web tema:tiempos` lista lo que falte.
