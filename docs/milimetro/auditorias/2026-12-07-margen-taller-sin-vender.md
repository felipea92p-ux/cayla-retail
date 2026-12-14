# Auditoría al milímetro — Estados financieros: el margen del Taller en prendas sin vender (ADR-0734, actividad 4) · 2026-12-07 · `claude/business-units-empresa-40d327`

Medido: 1440×900 claro (quieto y vivo, con y sin foco) · 375×812 claro (teléfono) · 1440×900 oscuro (también las dos hojas «De dónde sale»). Servidor: local, cuenta de líder, vista de todas las sedes.
Resumen: **0 graves · 0 medias · 0 leves del cambio** · 4 decididos a propósito · 7 cosas heredadas, abajo.

Medido en la base local con un caso armado para esto. El Taller cosió 20 prendas a S/ 18, mandó 10 a Lima a S/ 30, y Lima vendió 4 a S/ 150.
Quedan 6 sin vender en Lima con S/ 12 de margen del Taller cada una: S/ 72. Se usaron los medidores de `/milimetro`, `/espacio`, `/tipografia`,
`/color`, `/movimiento`, `/textos` y `/graficos`, pasados con el navegador integrado. Los que miden toda la página se filtraron a los textos
que cambió la actividad, buscando cada elemento por su propio texto. Nada de esto guardó: solo se abren filas y hojas.

Lo que cambia la actividad, a la vista:
- **«Lo que dejó cada sede»** (`/finanzas/reportes`): cierra con la fila «Venta interna», sin enlace. Su línea dice «Margen del Taller en prendas
  sin vender», o «… ya vendidas» si suma. Su barra va en café, y las filas suman la cifra de CAYLA: 202.93 + 247.76 + 120.00 − 4.07 − 72.00 = 494.62.
- **«Te quedó»** (Ganancias) y **«Ganaste»** (Patrimonio) suman una frase sobre lo que hizo «Venta interna». La frase cambia con el signo.
- **Balance general:** «Mercadería y telas» se abre con la línea «Margen del Taller en prendas sin vender −S/ 72.00».
- **«De dónde sale»** del costo de «Venta interna» y de CAYLA: un grupo nuevo con el mismo nombre (VI: −300 + 72; CAYLA: 344 − 300 + 180 − 98 + 72 = 198).
- **La nota bajo la tabla:** «Venta interna» resta esa venta y el margen del Taller en lo que las tiendas aún no venden.
- **La guía interactiva:** el paso «Lo que dejó cada sede» dice que «Venta interna» no es una sede.

## Medido

| Medidor | 1440 claro | 375 claro | 1440 oscuro | Quieto |
|---|---|---|---|---|
| `/milimetro` (estados) | 0 apagados, 0 errores. Con foco: 4 medidos (las sedes), 0 sin anillo, 0 flojos, 0 tapados. La fila «Venta interna» no toma el foco, porque no lleva a ningún lado | igual | igual; también en las dos hojas | 0 en bucle |
| `/espacio` | 0 en lo que cambió | 0 en lo que cambió; ninguna de las tres pantallas se ensancha más de 375 px | — | — |
| `/tipografia` | 0 en lo que cambió | 0 en lo que cambió | — | — |
| `/color` | 0 fallan en lo que cambió | — | 0 fallan. El detalle de la fila nueva queda en 4.52:1 (mínimo 4.5, segunda mirada: APCA Lc −48). La nota bajo la tabla da «no concluyente» (heredado, abajo) | — |
| `/movimiento` | la barra de «Venta interna» crece como las demás (`fin-casc-crece`, 600 ms, una vez) | — | — | 0 animaciones |
| `/textos` | 0 en lo que cambió | — | — | — |
| `/graficos` | 0 en la cascada | — | 0 en la cascada | — |

A 375 px, la fila «Venta interna» mide 111 px de alto y las de las sedes 78, porque su línea ocupa dos renglones. El monto no se corta (`nowrap`,
21 px). En el Balance, la línea nueva ocupa dos renglones de 14 px dentro de 261 px de ancho.

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

Ninguna del cambio.

## Decidido a propósito

1. **«Venta interna» no es una sede.** Va al final de la lista, sin «›» y sin enlace: no hay una página de esa columna. Tampoco entra a la cuenta
   de las sedes que alimenta las recomendaciones («ninguna sede pierde»). Solo se suma a la lista que se ve, para que sume el total.
2. **La línea de la fila dice qué hizo, según el signo** (`queHizoVentaInterna`): siete palabras, dentro del tope de ocho de «Poco texto a la vista».
   Si el margen sin vender creció, la fila resta. Si bajó (las tiendas vendieron lo de antes), suma.
3. **La barra va en café, no en el color de una sede:** no es un lugar. El monto va escrito al lado, así que el color no es la única forma de leerlo.
4. **La barra crece 600 ms, como las otras filas:** es la excepción escrita de Estados financieros (`.claude/rules/movimiento-excepciones.md`,
   ADR-0611 / ADR-0136 act. 2026-11-05 b).

## Heredado (no lo cambia esta actividad)

1. **La nota (`nota-cayla`) escribe su texto en café** (`apps/web/app/globals.css:763`, `color: var(--color-taupe)`). En oscuro, sobre la placa de
   vidrio de Estados financieros, el medidor la dio «no concluyente» en una de dos pasadas: estimó 3.73:1 contra un mínimo de 4.5. En la otra
   pasada no la marcó. El fondo es vidrio sobre un degradado de arriba abajo, así que cambia con la posición. En claro pasa. La nota «De la
   empresa», que ya estaba, lleva el mismo color (`rgb(196, 168, 152)` en oscuro) sobre la misma placa. ADR-0694 ya lo dice: el texto en café
   escrito en un CSS pasa a `secundario` cuando se toca su archivo. Queda como tarea aparte.
2. **El detalle de una fila de la cascada también va en café** (`apps/web/app/estilos/estados-financieros.css:52-55`): 4.52:1 en oscuro, al filo.
   Lo usan todas las filas con detalle de «Te quedó» («Vendiste con IGV», «Sueldos»…). Va en la misma tarea.
3. **Dos `:hover` fuera de `@media (hover: hover)`** en piezas globales (`.barra-t:hover .barra-t-globo`, `.parecidas-punto:hover::after`).
4. **Cinco botones de las filas de «Te quedó»** («Vendiste con IGV», «Lo que vendiste», «−Mercadería», «−Otros gastos», «Te quedó») miden 24 a
   27 px de alto: bajo 44 px con el dedo.
5. **La cabecera de «De dónde sale» muestra la cifra sin signo** (S/ 228 para −S/ 228). La hoja separa datos con «·», y Finanzas todavía no está
   en la lista de módulos limpios de ADR-0716.
6. **La fuente del costo de CAYLA nombra una columna de la base** («Sale de venta_items.costo_unitario; …»): jerga a la vista (ley 4 de `/formidable`).
7. **El detalle que se abre en Patrimonio lleva un relleno de arriba fuera de la escala de 4 px** (`.estados-informe-detalle`).

## Sin medir

- **Escenarios** (Flujo de caja): proyecta desde noviembre, y la base local no tiene datos de ese mes. Lo cubre `lib/flujo-caja-reglas.test.ts`.
- **El caso en que «Venta interna» suma** (las tiendas venden más de lo que reciben): no se armó en la base local. Lo cubren
  `lib/ganamos-reglas.test.ts`, `lib/estados-ganancias.test.ts` y `lib/estados-patrimonio.test.ts`, con los dos signos.
- `/focus`, `/sugerir` y `/chaos` no aplican: la actividad no agrega campos, ejemplos ni nada que guarde. `/guia`: solo cambió el texto de un
  paso. La huella no cambia y `lib/guias.test.ts` pasa.
