# Auditoría al milímetro — Recibir mercadería ▸ Contar: corregir lo que salió sin empezar de nuevo · 2026-12-07 · `claude/happy-aryabhata-f91c30`

Medido: 1440×900 claro quieto (con y sin foco) · 1440 claro vivo · 1440 oscuro · 1024×768 · 375×812 claro con dedo (`pointer: coarse`). Servidor: local, pantalla montada sin base, con datos inventados.
Resumen: **0 graves · 0 medias · 0 leves del cambio** · 3 decididos a propósito · 5 cosas heredadas, abajo.

Se midieron las tres piezas que cambia: la franja «Acaba de entrar al stock», la hoja «¿Qué quedó mal?» y la tabla de tallas y colores que
vuelve ya escrita. Medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`. Nada guardó en ninguna base.

## Medido

| Medidor | 1440 claro | 375 con dedo | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados y foco) | franja y hojas: 34 controles con foco, 0 sin anillo, 0 tapados, 0 esperas a mano propias | — | — |
| `/espacio` | 0 blancos bajo 24 px | opciones 159×44, botones de la franja 112×44 y 175×44, 0 blancos del cambio bajo 44 | — |
| `/tipografia` | hojas: 0 hallazgos; franja: 0 propios | igual | — |
| `/color` | 0 textos y 0 controles fallan | — | 0 textos fallan (franja y «¿Qué quedó mal?») |
| `/movimiento` | quieto: 0 animaciones; vivo: las dos del `<Aviso>` (entrada 280 ms y ✓ que se dibuja 520 ms) | — | — |
| `/textos` | sin fallas propias (marca nombres de prenda como «Mayúscula De Título») | — | — |

Franja: 646×89 a 1440, 431×121 a 1024 (de un panel de 540 de alto), 309×177 a 375. Sin desborde horizontal en ningún ancho.

**Cómo se midió el oscuro:** al cambiar `data-tema` desde la consola, en este panel las transiciones de color quedan sin terminar y el
medidor reportaba 38 textos «en 1:1» que no existen. Se terminan antes de medir: `document.getAnimations().forEach((a) => a.finish())`.

## Añadido después de medir

La tarjeta «El reparto de antes de corregir» (`TarjetaDeTallas`, estado `por-revisar`) usa la misma `rc-tarjeta` ámbar de los otros
estados, sin estilo nuevo. Se miró a 375 px en claro, sin desborde; no pasó por los medidores ni se vio en oscuro.

## Decididos a propósito

1. La franja no se va sola: se queda hasta corregir esa tanda o hasta que entre otra. Corregir es lo que hace falta justo después.
2. «Corrigiendo…» sale como «espera escrita a mano» en el medidor: es `<Boton cargando textoCargando>`, que apila las dos palabras.
3. En la tabla, «−» apagado en cero y el cursor dibujado con el halo de la caja: son `<PasoCantidad>` tal como es.

## Heredado (ya estaba; no se tocó)

1. «·» como separador en la lista de tallas («Rosado · S»), en «3 de 3 · Cuadra con lo contado» y en «Llevar al stock ahora · 3».
2. A 375, la tabla de tallas se mueve de lado dentro de la hoja: el título oculto «Quitar» se escapa de `.rc-matriz-caja`, que es
   `position: static`. Arreglo: `position: relative`.
3. A 375, un título largo de hoja llega a tocar la × («Tallas y colores de Top Flores»).
4. «Faltan 1 por repartir» y «1 de Top Flores ya están en el stock»: sin singular.
5. Dos líneas de 14 px con interlineado 1,35 en la ficha del modelo, y la insignia «Admin · queda a tu nombre» en 4,22:1 no concluyente en oscuro.
