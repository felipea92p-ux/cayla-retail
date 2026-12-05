# Auditoría al milímetro — Estados financieros: el cuadro por sede de «Ganancias y pérdidas ▸ Ver más» (`/finanzas/reportes`) · 2026-12-05 · `claude/pensive-gauss-e25e20`

Medido: 1440×900 claro quieto (con foco por teclado y sin él) · 1440 claro vivo · 1440 oscuro (con foco por teclado) · 375×812 claro con dedo (`pointer: coarse`) · 1024×768 claro. Servidor: local, base privada con el seed, cuenta de líder, «Todas» las sedes.
Resumen: **0 graves · 0 medias · 0 leves del cambio** · 3 decididos a propósito · 6 cosas heredadas, abajo.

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

## El ancho, antes y después (Chrome sin ventana; la caja mide 15 px más que en una ventana con barra de desplazamiento)

| Ancho | Datos | Caja | Tabla antes | Tabla después | CAYLA |
|---|---|---|---|---|---|
| 1440 | locales (2 tiendas) | 1042 | 1084 | 1042 | se ve (914→1042) |
| 1440 | producción | 1042 | 1344 | 1042 | se ve (911→1042); el concepto largo en 2 líneas |
| 1440 | producción, «Comparar» y «Venta interna» | 1042 | 1460 | 1042 | se ve (921→1042); el concepto largo en 3 líneas |
| 1366 | producción | 968 | — | 968 | se ve |
| 1280 | producción | 882 | — | 882 | se ve |
| 1920 | locales y producción con todo | 1522 | 1522 | 1522 | se ve |
| 1024 | locales / producción | 626 | — | 663 / 833 | se desliza, con el concepto fijo |
| 375 | locales / producción | 301 | 812 / — | 639 / 1072 | se desliza, con el concepto fijo |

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

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

Ninguna del cambio.

## Decidido a propósito

1. **El concepto se parte en dos o tres líneas a 1440 px con datos de producción.** Es el precio de que CAYLA entre: «Comisiones de máquinas, estimadas (se ajustan al depositar)» ocupa 2 líneas, y 3 con «Comparar» y «Venta interna». Un nombre más corto para ese concepto queda como decisión de Felipe (backlog de la rama).
2. **La nota bajo una cifra se parte en dos líneas** («en parte / provisionado», «+12,345 / vs nov.»), con su propio interlineado (`--text-xs--line-height`): las dos líneas se leen como una sola nota. La fila de Planilla crece; las cifras no se parten nunca.
3. **Las cifras se alinean con la primera línea del concepto**, no con su centro. Cuando el concepto ocupa dos líneas, la segunda queda colgando debajo de la cifra, como en un estado financiero impreso.

## Heredado (no lo cambia este PR)

1. El relleno de las celdas (`8px 14px`) sale de la escala de 4 px. Viene del spike. Leve.
2. El anillo de foco de la cifra es `--color-rojo` (2 px, separado 2 px), no `--foco-color` (ADR-0351). Se ve y mide bien en claro y en oscuro, pero es distinto del resto del ERP. Leve.
3. `button.fin-eerr-celda` lleva `border-radius: 4px`, fuera de la escala de esquinas (ADR-0698). Leve.
4. Quedan 53 textos en café (`taupe`) en `finanzas.css` (ADR-0694). Aquí se cambiaron los 6 de las reglas que se tocaron.
5. En la cabecera del cuadro, «Comparar con noviembre» y «Toca una cifra para ver de qué filas sale» están más separados entre sí (24 px) que del cuadro (12 px) (`/espacio`, proximidad). Leve.
6. Bajo 640 px la tabla mide lo que piden sus columnas (`width: max-content`), así que la nota de Planilla no se parte y, con producción, cada columna mide 160 px. Se desliza con el concepto fijo, como antes.

## Sin medir

- `/graficos`: el cuadro no tiene gráficos.
- La prueba a ciegas de `/formidable`: el cambio no mueve ni renombra nada que se toque, solo el ancho y la alineación. El informe de la pantalla sigue siendo `docs/formidable/finanzas-estados-financieros.md`.
- Producción real: los anchos con producción son de una simulación en la página, con cifras del tamaño de las de producción.

Capturas: `docs/milimetro/auditorias/capturas/2026-12-05-finanzas-cuadro-por-sede/` (antes y después a 1440 con producción, después en oscuro,
con «Comparar» y «Venta interna», con datos locales a 1440 y 1920, a 375 en claro y oscuro, y el foco por teclado).
