# Auditoría al milímetro — Estados financieros: «Prendas que aparecieron» en «Ganancias y pérdidas» (`/finanzas/reportes`) · 2026-12-07 · `claude/6392-junto-a-la-639`

Medido: 1440×900 claro, quieto y vivo, con foco por teclado y sin él · 1440 oscuro, con foco por teclado · 375×812 claro con dedo (`pointer: coarse`).
Resumen: **0 graves · 1 media, arreglada en este PR · 1 leve** · 3 decididos a propósito · 5 cosas heredadas, abajo.

Solo lo nuevo de la rama. La 6959 (sobrantes de inventario) sale de «Otros gastos» y tiene su propia línea, «Prendas que aparecieron»,
justo después de «Te queda de las prendas», sumando. Sale en tres piezas que ya existían: una fila del informe (`InformeEstado`), su
tarjeta (`ParteEstado`, en verde y fuera de la barra) y un tramo de la cascada de «Ver más» (`CascadaEstados`). No se dibujó ninguna pieza
nueva ni se tocó un `.tsx` o un `.css`: el cambio vive en `lib/ganamos-reglas.ts` y `lib/estados-ganancias.ts` (ADR-0585, actualización
2026-12-07 b).

Cómo se midió: la base local ya no existe, así que una página de prueba bajo `/login` (no se subió) dibujó el informe (`EstadoEnInforme`) y
«Ver más» (`MasDeGanancias`) reales con cifras inventadas con la forma de un mes de producción, en una caja de 1042 px a 1440 (la de la
pantalla) y de 301 px a 375. Lleva un tope de prueba porque sin topes «Ver más» no dibuja la cascada, y hoy producción no tiene topes
cargados. Los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento`, `/textos` y `/graficos` corrieron enteros,
tal cual están en el repo, en el panel del navegador al ancho exacto. La raíz de `/milimetro` fue la página de prueba entera, que solo tiene
esas dos piezas.

## Medido

| Medidor | 1440 claro | 375 con dedo | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | 0 apagados, 0 errores, 0 etiquetas faltantes, 0 esperas escritas a mano; con foco por teclado, 15 medidos, 0 sin anillo, 0 flojos, 0 tapados | 0 apagados, 0 errores | con foco por teclado, 15 medidos, 0 sin anillo, 0 flojos, 0 tapados |
| `/espacio` | 0 blancos bajo 24 px; la fila nueva del informe mide 58 px, como «Sueldos» | 3 blancos bajo 44 px, ninguno de la línea nueva (heredado 1) | — |
| `/tipografia` | 0 textos de lectura bajo 14 px, 0 cifras sin tabulares, 0 columnas sin alinear, 0 montos que se parten | igual | — |
| `/color` | 91 textos, 0 fallan, 0 avisos APCA | — | 91 textos, 0 fallan; ningún aviso APCA en la línea nueva |
| `/movimiento` | vivo: 50 animaciones, 0 bucles, todo quieto a los 1370 ms; quieto: 0 animaciones | — | — |
| `/textos` | sin fallas | 7 botones en dos líneas, entre ellos «Prendas que aparecieron» (leve 1); «Nombres del contador» se corta (heredado 3) | — |
| `/graficos` | la cascada no es una pieza del sistema (diseño propio, ADR-0611) y el medidor no la reconoce. La barra nueva es `--color-verde`: 6,1:1 contra el crema | — | `--color-verde` del oscuro (`#9ccb8d`): 9,4:1 contra el fondo |

El contraste de la barra se calculó con la fórmula de WCAG sobre los tokens, no sobre el píxel (el vidrio deja pasar un poco del fondo).
Pasa con holgura el 3:1 de un gráfico (WCAG 1.4.11). En oscuro, la primera pasada de `/color` dio 61 avisos APCA y la segunda 0: eran las
cifras rojas del resultado, fuera de la línea nueva.

## Graves

Ninguno.

## Medias

1. **La nota bajo el nombre, en la cascada, decía en 20 palabras lo que se explica al abrir.** «No entró plata: es mercadería que apareció
   en un conteo o un ajuste de stock, al costo de ese día.» A 1440 px ocupaba 3 renglones; a 375 px, 6 renglones, y el tramo medía 216 px
   de alto. Además repetía el nombre («apareció»). Rompe «Poco texto a la vista» (`pantallas.md`, Felipe 2026-11-13: el nombre y, como
   mucho, una línea de 8 palabras), una regla del repo sin prueba. **Arreglada en este PR:** la nota a la vista es «No entró plata: quedó
   en el stock.» (7 palabras), y lo que explica de dónde salen y cuánto valen se lee al abrir la fila del informe: «Aparecieron al contar
   o al ajustar el inventario, y cuentan a su costo. No entró plata.» Medido después: 1 renglón a 1440 px; a 375 px, 2 renglones y 132 px
   de alto, lo mismo que «Desgaste de máquinas y muebles». Lo vigila una prueba nueva de `lib/ganamos-reglas.test.ts` («su nota a la
   vista cabe en una línea»), que falló con la nota larga.

## Leves

1. **A 375 px, «Prendas que aparecieron» se parte en dos líneas en el informe.** Les pasa igual a «Lo que vendiste», «− Local y servicios» y
   «− Otros gastos»: la columna del nombre es angosta a ese ancho y cualquier nombre de ese largo se parte. No se cambió el nombre.

## Decidido a propósito

1. **La fila nueva no lleva la rayita de peso bajo su nombre.** Las que restan la llevan; esta suma, y su tarjeta va fuera de la barra
   (`enBarra: 0`), como «Te queda de las prendas».
2. **Va en verde** (la barra de la cascada y la tarjeta), porque suma, igual que el resultado cuando se gana. La cifra va en tinta, como las
   demás, con «+S/» en la cascada.
3. **Hoy Felipe la ve en el informe, no en la cascada.** «Ver más» solo dibuja la cascada cuando hay topes cargados, y producción no tiene.

## Heredado (no lo cambia este PR)

1. Con el dedo, a 375 px, los nombres del informe que se abren miden de 24 a 27 px de alto («− Mercadería» 122×24, «− Sueldos» 97×24,
   «Perdiste» 88×27). Están bajo los 44 px de ADR-0611 (mejora 5), aunque pasan los 24 px de WCAG 2.5.8 (AA). El nombre nuevo se parte en
   dos líneas y por eso queda más alto.
2. La nota bajo cada nombre de la cascada y el porcentaje del informe van en café (`rgb(128, 92, 76)`), no en `text-secundario` (ADR-0694).
   Pasan el contraste.
3. «Nombres del contador» se corta a 375 px (`/textos`).
4. 42 valores salen de la escala de 4 px en el informe y la cascada: el relleno de 9 px en `.fin-casc-fila`, la separación de 14 px de la
   leyenda, los 18 px de las celdas y los 26 px de la placa. Son del diseño propio de Estados financieros (ADR-0611).
5. Las barras de la cascada crecen en 600 ms (`fin-casc-crece`, con 70 ms de desfase entre una y otra) y el filo de «Ver más» tarda 768 ms,
   sobre los 500 ms de ADR-0136. La barra nueva entra con las demás y alarga la cascada 70 ms. Quieto no se mueve nada.

## Sin medir

- 1920 px: la página de prueba fija la caja en 1042 px, la de 1440. A 1920 la caja de la pantalla mide 1522 px, así que la fila tiene más
  aire.
- La captura en oscuro: las medidas en oscuro están arriba, pero el panel no dejó correr el script que cambiaba el tema para la foto.
- Safari, la prueba a ciegas de `/formidable` y la guía interactiva. No cambia ningún control: no hay `data-guia` nuevo y la fila se abre
  como las demás.
- Producción real: las cifras son inventadas, con la forma y el tamaño de un mes de producción.

Capturas: `docs/milimetro/auditorias/capturas/2026-12-07-finanzas-prendas-que-aparecieron/`. La 01 es el informe a 1440 con la fila nueva
abierta. La 02 es la cascada a 1440 con la nota corta, y la 03 la misma cascada a 375 px.
