# Auditoría al milímetro — El Taller sin huecos (`/produccion/ordenes/[numero]`, `/produccion/ordenes` ▸ Nueva orden) · 2026-12-03 · `claude/taller-huecos-del-recorrido`

Medido en local, en el banco propio (`localhost:3096`, sede Taller, cuenta de líder, datos inventados), con los medidores de `/milimetro`,
`/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, pasados con Playwright en cuatro escenas:

- la página de una orden con una segunda por decidir (OP-002135);
- la hoja «Destino de las segundas»;
- la hoja de la vuelta con un faltante anotado y «Sí, se le cobra» elegido;
- «Nueva orden» con un modelo elegido y 30 prendas.

Vistas: 1440 × 900 en claro (vivo, quieto y con foco), 1440 en oscuro y 375 × 812 táctil. Ninguna escena guardó nada: abren hojas,
escriben y eligen, pero nunca confirman. Una segunda pasada midió con teclado el anillo de foco de las piezas nuevas.

Lo que cambia el PR (ADR-0732):

- el botón «Segundas por decidir (N)» y su hoja (`AccionesDeLaOrden`, `DestinoDeSegundasModal`);
- en la vuelta, las dos preguntas del cobro con su descuento y el segmento «Vuelven a arreglo» (`AnotarVueltaModal`);
- la fila «Con el Taller» en la tarjeta de costo y en la ficha de «Nueva orden» (`CostoDeLaOrden`, `FichaOrden`);
- la ganancia sin IGV de la ficha.

Resumen: **0 graves · 0 medias del cambio · 0 leves del cambio** · 1 de la pieza `segmento-campo` (no llega a 44 px con el dedo) y 6 heredadas.

## Medido

| Medidor | 1440 claro | 375 | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | 2 `:hover` heredados (`.barra-t`, `.parecidas-punto`); 1 «espera escrita a mano» por hoja, falsa (ver abajo); con foco, solo las celdas de la matriz (heredado) | igual | igual |
| `/espacio` | lo fuera de escala, dentro de piezas decididas (`btn-cayla`, `op-paso`, `ol-tramo`) | «Sí, se le cobra» y «No» a 35,5 px de alto (la pieza `segmento-campo`, abajo) | — |
| `/tipografia` | los 13 px son pies de `<Campo>`, el chip del responsable y el pie de la guía (el piso de la escala); 2 frases largas heredadas | el título de `<Modal>` con interlineado 1,10 | — |
| `/color` | 0 textos del cambio bajo 4,5:1; las celdas de la matriz sin borde (heredado) | — | «Falta la planilla del Taller» a 5,2:1 (pasa); 2 chips no concluyentes (heredados) |
| `/movimiento` | 7 a 12 animaciones por escena, todas de una vuelta; ninguna en bucle | — | — |
| `/textos` | sin fallas en las hojas nuevas; 4 campos de consumo con solo placeholder en Nueva orden (heredado) | — | — |

**Foco con teclado (segunda pasada):** «Sí, se le cobra» muestra un contorno de 2 px a 2 px, de tinta al 64 %, y «Remate» uno de 2 px a
2 px, de tinta. Los dos se ven en la captura y cumplen WCAG 2.4.7.

## Del cambio

Nada que arreglar. Las piezas nuevas salen de la tabla «Una función, una pieza»:

- el botón es `btn-cayla`, peso fantasma;
- los destinos son `pildora-cayla`;
- las dos preguntas del cobro son `segmento-campo`;
- la hoja es `<Modal>` con `useGuiaCampos` y `<PieGuia>`;
- el botón que confirma es `<Boton cargando textoCargando>`.

Los textos nuevos no separan con «·».

## De la pieza `segmento-campo` (no la cambia este PR)

1. **No llega a 44 px con el dedo.** A 375 px táctil, «Sí, se le cobra» y «No» miden 35,5 px de alto, igual que «Para vender» y
   «Muestra» de Nueva orden, que ya estaban. `app/estilos/tacto.css` no incluye `.segmento-campo__op` y `tacto/medir.mjs` solo agranda
   `.segmento-cayla`. Pasa WCAG 2.5.8 (24 px), pero no la regla del repo de 44 px con el dedo (ADR-0611, mejora 5).
   - Severidad: media para la pieza.
   - Arreglo propuesto: sumar `.segmento-campo__op` a `tacto.css`, con `pointer: coarse`.
   - Cambia todas las pantallas que usan la pieza, así que espera el OK de Felipe (va por `/unificar`).

## Falsos positivos del medidor

- **«Espera escrita a mano»** en «Anotar destino» y «Anotar vuelta de 1»: el medidor lee la palabra escondida de
  `<Boton cargando textoCargando>` («Anotando…»). Es la pieza decidida, no un texto escrito a mano.
- **El foco «a ojo» de `/color`** en «Sí, se le cobra» y «Remate»: el medidor no lee el anillo porque el foco llegó con un clic. Con
  teclado el anillo está, y se midió arriba.
- **«Columna Real: los bordes derechos varían 1,7 px»** en la tarjeta de costo: medido celda por celda, todas terminan en el mismo píxel
  (955), la fila nueva «Con el Taller» incluida. La diferencia sale de la forma de los dígitos y de «al cerrar», no de la alineación.
- **Contraste 1,2 de «Actividad» y «Taller»** con «Nueva orden» abierta: el medidor mide la cabecera detrás del velo de la hoja.

## Heredado (no lo cambia este PR)

1. **Las celdas de la matriz de tallas** («Cuántas faltaron de Beige en S», «Cuántas prendas de Beige en S») van sin borde ni anillo propio
   (`input.w-12.border-0`); el foco lo dibuja la caja de alrededor. Leve; ya estaba en la auditoría del 2026-12-03 del almacén del Taller.
2. **El chip «Admin · queda a tu nombre»** queda en 4,35 a 4,44:1 en oscuro (no concluyente, hasta 5,5 según el fondo) y separa con «·». Es de
   `<ComboResponsable>`, compartido. Leve.
3. **El pie de la guía** («Sigue: A dónde van · queda 1 más», «Elige a dónde van.» con `text-tinta/80`) es de `<PieGuia>`, compartido.
4. **La línea de la historia de la vuelta** («7 buenas · 1 segundas · 1 faltantes: …») va a ≈101 caracteres por línea a 1440, separa con
   «·» y dice «1 segundas» en plural. Es de la línea de tiempo de la orden. Leve; ya está en el backlog de la rama.
5. **La frase de ayuda de la vuelta** («Con esto no queda nada afuera… Anótalo en “Segundas”, “Faltaron” o “Vuelven a arreglo”») va a ≈93
   caracteres por línea a 1440, por el ancho de la hoja. Leve.
6. **«Volver a Órdenes»** mide 42 × 42 a 375 px. Leve.

## Lo que no se midió

- **La cifra de «Con el Taller»**: el banco no tiene planilla ni períodos cerrados, así que solo se vio el estado «Falta la planilla del
  Taller». La cuenta la cubren `lib/costo-con-taller-reglas.test.ts` y `lib/orden-pagina-reglas.test.ts`.
- **«Con el Taller» a 375 px en Nueva orden**: a ese ancho la ficha se pliega en la barra de abajo, sin las filas de costo, igual que
  antes de este PR.

## Para las hermanas

- `guias:recorrer` de una orden (48 pasos), en escritorio y a 375 px en oscuro: todos los pasos encontraron su pieza, la demo no escribió
  en la base y no quedó ningún modal abierto. Huella aceptada.
- `/chaos` sobre la vuelta con cobro y la hoja de segundas, `/sugerir` en la hoja de segundas y `tema:auditar`: **pendientes**. Lo dice el PR.
