# Auditoría al milímetro — Estados financieros: el cuadro por sede de «Ganancias y pérdidas ▸ Ver más» (`/finanzas/reportes`) · 2026-12-05 · `claude/pensive-gauss-e25e20`

Medido: 1440×900 claro quieto (con foco por teclado y sin él) · 1440 claro vivo · 1440 oscuro (con foco por teclado) · 375×812 claro con dedo (`pointer: coarse`) · 1024×768 claro.
Con CAYLA fija (segunda parte, el mismo día): 1024×900 claro y oscuro, con foco por teclado · 1024 claro vivo · 1280, 768, 600 y 375 px deslizando el cuadro. Servidor: local, base privada con el seed, cuenta de líder, «Todas» las sedes.
Con el nombre corto de la 6392 (tercera parte, 2026-12-07): 1440 con y sin «Comparar», 1280 con «Comparar» y 375 px, en una página de prueba bajo `/login` que dibuja el cuadro real con cifras inventadas; «de dónde sale» abierto en la cifra de CAYLA.
Resumen: **0 graves · 0 medias · 1 leve del cambio** · 4 decididos a propósito · 7 cosas heredadas, abajo.

Se usaron los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, y `medir-oficio.js` de `/formidable`, pasados con
Playwright en Chrome sin ventana al ancho exacto. La raíz fue `[data-guia="fin-ganamos.cuadro"]`. Los medidores que no aceptan raíz se corrieron
sobre la página entera y aquí solo cuenta lo que cae en el cuadro. Para medir el ancho con producción, los datos de producción se simularon en
la página copiando la tabla real: tres tiendas, Taller, «De la empresa» y CAYLA, cifras de 5 y 6 dígitos, «en parte provisionado» en Planilla,
y con «Comparar» y «Venta interna». La simulación no escribe en la base.

Lo que cambia el PR:
- El concepto y la nota bajo una cifra se parten en líneas; las cifras no (`white-space: nowrap` y `tabular-nums` siguen en `.fin-eerr td`).
- «% de la venta» va una vez, en la columna del concepto, y cada celda lleva solo su porcentaje.
- Sale el `min-width: 860px` del spike.
- Las celdas se alinean por su primera línea (`vertical-align: baseline`, la cifra que se toca en `inline-flex` en columna).
- Seis textos pasan de café (`taupe`) a `--color-secundario` (ADR-0694).
- CAYLA se queda fija a la derecha cuando el cuadro se desliza, con la caja entre 480 y 899 px (a 1024 px con el lateral abierto, por
  ejemplo), con el fondo opaco de lo pegado. Y el foco con Tab ya no queda debajo de una columna fija (`scroll-padding` en la caja que se
  desliza; la que mide es una nueva, `fin-eerr-marco`).

## El ancho, antes y después (Chrome sin ventana; la caja mide 15 px más que en una ventana con barra de desplazamiento)

| Ancho | Datos | Caja | Tabla antes | Tabla después | CAYLA |
|---|---|---|---|---|---|
| 1440 | locales (2 tiendas) | 1042 | 1084 | 1042 | se ve (914→1042) |
| 1440 | producción | 1042 | 1344 | 1042 | se ve (911→1042); el concepto largo en 2 líneas |
| 1440 | producción, «Comparar» y «Venta interna» | 1042 | 1460 | 1042 | se ve (921→1042); el concepto largo en 3 líneas |
| 1366 | producción | 968 | — | 968 | se ve |
| 1280 | producción | 882 | — | 882 | se ve |
| 1920 | locales y producción con todo | 1522 | 1522 | 1522 | se ve |
| 1280 | producción, «Comparar» y «Venta interna» | 882 | — | 948 | se desliza 66 px, con el concepto y CAYLA fijos (770→882) |
| 1024 | locales / producción | 626 | — | 663 / 833 | se desliza, con el concepto (0→176) y CAYLA (514→626) fijos; entre los dos, 338 px |
| 768 | producción | 390 | — | 833 | se desliza, con el concepto fijo; CAYLA al final (fija, entre las dos quedarían 102 px) |
| 600 | producción | 526 | — | 1072 | se desliza, con el concepto (0→152) y CAYLA (366→526) fijos; entre los dos, 214 px |
| 375 | locales / producción | 301 | 812 / — | 639 / 1072 | se desliza, con el concepto fijo; CAYLA al final |

Alineación (el pie de la primera línea de cada celda, fila por fila): 0 px de salto en todos los casos de la tabla. Antes, con las celdas
centradas, la cifra de Planilla quedaba 11,5 px por debajo de su concepto a 1440 px. Con «Comparar» también se corrían Ventas, Margen bruto y
Utilidad operativa (9,8 a 11,5 px), y a 375 px la cifra de Comisiones quedaba 42,5 px más abajo.

## Medido

| Medidor | 1440 claro | 375 con dedo | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | 0 apagados, 0 errores, 0 esperas a mano, 0 etiquetas faltantes; con foco por teclado, 11 medidos, 0 sin anillo, 0 flojos, 0 tapados | igual, sin foco | igual; con foco por teclado, 11 medidos, 0 sin anillo |
| `/espacio` | 0 blancos bajo 24 px | 0 blancos del cuadro bajo 44 px (la cifra se dibuja de 43,5 × 24 y su área de `tacto.css` es de 44) | — |
| `/tipografia` | 0 montos que se parten, 0 cifras sin tabulares, 0 columnas sin alinear, 0 interlineados cortos | igual | — |
| `/color` | 140 textos, 0 fallan | — | 140 textos, 0 fallan; 2 de segunda mirada APCA que pasan WCAG («Comparar con noviembre», 6,94:1, y el rol de la cabecera) |
| `/movimiento` | el cuadro no anima nada; las 65 animaciones de la página son de otras secciones | — | — |
| `/textos` | sin fallas en el cuadro | sin fallas en el cuadro | — |
| `/formidable` rápido (`medir-oficio.js`) | 0 con poco contraste, 0 textos chicos | 0 con poco contraste, 0 textos chicos | — |

## CAYLA fija a la derecha (segunda parte, el mismo día)

Felipe: «Sí, deja CAYLA fija en este PR». Medido con los datos de producción simulados, al inicio, a la mitad y al final del deslizamiento:

| Medidor | 1024 claro | 1024 oscuro |
|---|---|---|
| Dónde queda CAYLA | 514→626 en los tres puntos, sin tocar el concepto (0→176) | igual |
| Fondo de CAYLA | opaco en las cinco clases de fila (encabezado, línea, subtotal, total y porcentaje) | igual |
| Foco con Tab por las 70 cifras | 70 enteras a la vista; antes del relleno, 17 tapadas del todo y 1 a medias. Con «Comparar» y «Venta interna», 70 de 70 | — |
| `/milimetro` (estados), con foco por teclado | 11 medidos, 0 sin anillo, 0 flojos, 0 tapados | igual |
| `/color` | 132 textos, 0 fallan | 132 textos, 0 fallan; 2 de segunda mirada APCA, fuera del cuadro |
| `/espacio` | 0 blancos bajo 24 px | — |
| `/tipografia` | 0 cifras sin tabulares, 0 columnas sin alinear, 0 montos que se parten | — |
| `/formidable` rápido (`medir-oficio.js`) | 0 con poco contraste, 0 textos chicos | igual |
| `/movimiento` | el cuadro no anima nada (las 65 animaciones son de otras secciones) | — |

En el teléfono se probó fijarla, solo en la página y sin guardarlo: con producción a 375 px, CAYLA (141→301) tapaba 11 px del concepto
(0→152) y ninguna sede se veía nunca, porque todas pasaban por debajo (captura 16). Por eso el umbral de 480 px.

## El nombre corto de la 6392 (tercera parte, 2026-12-07)

Felipe: «Usa «Comisiones de máquinas (estimadas)» para la 6392». La base local de la sesión ya no existía, así que se midió en una página de
prueba bajo `/login` que dibuja el cuadro real (`EstadoResultadosPanel`) con cifras inventadas con la forma de producción: tres tiendas,
Taller, «De la empresa» y CAYLA, en una caja del ancho que mide en la pantalla. El antes se midió en la misma página con el nombre largo en
esa celda: es el mismo cuadro y cambia solo el texto.

| Ancho (caja) | Antes | Ahora |
|---|---|---|
| 1440 (1042) | 2 líneas; el concepto mide 410 px y les quita 97 a las cifras | 1 línea; 313 px |
| 1440 con «Comparar» | 2 líneas; 369 px | 1 línea; 296 px |
| 1280 (882) con «Comparar» | 3 líneas | 2 líneas |
| 375 (301; el concepto fijo mide 152 px) | 5 líneas; la fila, 124 px de alto | 3 líneas; 82 px |

En las cuatro, la tabla mide lo mismo que su caja (a 375 se desliza, como antes) y CAYLA se ve entera. «De dónde sale» de la cifra de CAYLA
(captura 17) dice «Sale de venta_pagos cobrados con la máquina: …; se ajusta al depositar: …», y sus 5 líneas van bajo «Comisión estimada de
lo cobrado con la máquina, que sale al depositar», ya no bajo `comision_estimada`. Suman S/ 642, lo mismo que la celda. Lo vigilan dos
pruebas de `lib/resultados-reglas.test.ts`.

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

1. **Con Tab, alguna cifra queda a medias, debajo de una columna fija o en el borde de la caja; ninguna, tapada del todo.** A 600 px (caja
   de 526), 6 de 70; a 768 (caja de 390, solo el concepto fijo), 14 de 70, con la mitad a la vista; a 375, 1 de 70; a 1024 con los datos
   locales, 1 de 10, con el 81 % a la vista. Con producción a 1024, 70 de 70 enteras. Pasa WCAG 2.4.11 (AA), pero no la 2.4.12 (AAA).
   Chrome no corre una cifra que ya se ve en parte, aunque sea un poco; arreglarlo pediría correr la tabla desde JavaScript al recibir el foco.

## Decidido a propósito

1. **El concepto se parte en dos o tres líneas a 1440 px con datos de producción.** Es el precio de que CAYLA entre: «Comisiones de máquinas, estimadas (se ajustan al depositar)» ocupa 2 líneas, y 3 con «Comparar» y «Venta interna». Un nombre más corto para ese concepto queda como decisión de Felipe (backlog de la rama). **El 2026-12-07 Felipe eligió «Comisiones de máquinas (estimadas)»:** a 1440 px ocupa una línea, también con «Comparar» (sección «El nombre corto de la 6392»).
2. **La nota bajo una cifra se parte en dos líneas** («en parte / provisionado», «+12,345 / vs nov.»), con su propio interlineado (`--text-xs--line-height`): las dos líneas se leen como una sola nota. La fila de Planilla crece; las cifras no se parten nunca.
3. **Las cifras se alinean con la primera línea del concepto**, no con su centro. Cuando el concepto ocupa dos líneas, la segunda queda colgando debajo de la cifra, como en un estado financiero impreso.
4. **CAYLA no se fija con la caja bajo 480 px: en el teléfono ni a 768 px con el lateral abierto.** Entre el concepto y CAYLA fijos tiene que
   verse entera al menos una columna de cifras. En el teléfono quedaban de −11 a 69 px y a 768 px, 102 px; la columna más angosta mide 106.
   Felipe había dicho que sí también para el teléfono; al verlo medido, lo confirmó: «Así está bien».

## Heredado (no lo cambia este PR)

1. El relleno de las celdas (`8px 14px`) sale de la escala de 4 px. Viene del spike. Leve.
2. El anillo de foco de la cifra es `--color-rojo` (2 px, separado 2 px), no `--foco-color` (ADR-0351). Se ve y mide bien en claro y en oscuro, pero es distinto del resto del ERP. Leve.
3. `button.fin-eerr-celda` lleva `border-radius: 4px`, fuera de la escala de esquinas (ADR-0698). Leve.
4. Quedan 53 textos en café (`taupe`) en `finanzas.css` (ADR-0694). Aquí se cambiaron los 6 de las reglas que se tocaron.
5. En la cabecera del cuadro, «Comparar con noviembre» y «Toca una cifra para ver de qué filas sale» están más separados entre sí (24 px) que del cuadro (12 px) (`/espacio`, proximidad). Leve.
6. Bajo 640 px la tabla mide lo que piden sus columnas (`width: max-content`), así que la nota de Planilla no se parte y, con producción, cada columna mide 160 px. Se desliza con el concepto fijo, como antes.
7. El subtítulo de cada columna junta dos datos con «·» («suma de todo · cerrado» bajo CAYLA), y «Separar sin punto» (ADR-0716) lo pide con estructura. El panel solo cambió de sangría en esa línea. Finanzas todavía no está en la lista de módulos limpios de `lib/sin-punto-medio.test.ts`: entra cuando Felipe apruebe el módulo.

## Sin medir

- `/graficos`: el cuadro no tiene gráficos.
- La prueba a ciegas de `/formidable`: el cambio no mueve ni renombra nada que se toque, solo el ancho y la alineación. El informe de la pantalla sigue siendo `docs/formidable/finanzas-estados-financieros.md`.
- Producción real: los anchos con producción son de una simulación en la página, con cifras del tamaño de las de producción.
- Safari: el foco con Tab y el relleno (`scroll-padding`) se midieron solo en Chrome. Safari ni siquiera pone el foco en un botón al tocarlo
  con el mouse.
- La 6392 con «Venta interna» a la vista: la página de prueba no tiene esa columna. Tampoco se midió en oscuro: el cambio es solo de texto.

Capturas: `docs/milimetro/auditorias/capturas/2026-12-05-finanzas-cuadro-por-sede/` (antes y después a 1440 con producción, después en oscuro,
con «Comparar» y «Venta interna», con datos locales a 1440 y 1920, a 375 en claro y oscuro, y el foco por teclado). De CAYLA fija: 11, antes
a 1024 con producción; 12 y 13, después, al inicio y al final del deslizamiento; 14, en oscuro; 15, el foco con Tab en la cifra de Taller,
que antes quedaba debajo de CAYLA; 16, la prueba en el teléfono, que no se hizo. De la 6392: 17, «de dónde sale» de la cifra de CAYLA.
