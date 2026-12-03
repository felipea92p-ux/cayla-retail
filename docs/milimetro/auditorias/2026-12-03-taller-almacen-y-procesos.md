# Auditoría al milímetro — Taller: guardar en el almacén, la fecha propuesta y los procesos (`/produccion/ordenes`, `/produccion/ordenes/[numero]`, `/produccion/proveedores?vista=tarifas`) · 2026-12-03 · `claude/taller-workflow-management-ac6f99`

Medido en local (`localhost:3010`, sede Taller, cuenta de líder) con los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`,
`/movimiento` y `/textos`, pasados con Playwright en seis escenas: la lista de órdenes, la hoja «Nueva orden» (con la fecha de entrega
propuesta), la página de una orden, la hoja «Guardar en el almacén del Taller», «Nuevo proceso» escribiendo «Ojal y botón» (el «Existe
también») y «Agregar un paso ▸ Otro proceso» con el mismo nombre. Vistas: 1440 × 900 en claro (quieto, con foco y vivo), 1440 en oscuro y
375 × 812. Ninguna escena guardó nada: abren hojas y escriben, nunca confirman.

Lo que cambia el PR: el paso final de una orden guarda en el almacén del Taller (`GuardarEnElAlmacen`, `PasarAlStockModal`), la orden quieta
avisa a los 7 días, «Nueva orden» propone la fecha de entrega, el Ploteo sin marcar no frena la ruta (`RutaViva`) y crear un proceso dice qué
ya existe (`ProcesoModal`, `AgregarPasoModal`).

Resumen: **0 graves · 1 media del cambio, arreglada en el PR · 0 leves del cambio** · 7 cosas heredadas, abajo.

## Medido

| Medidor | 1440 claro | 375 | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | 2 `:hover` (dentro de `@media (hover: hover)`, los cubre `hover-con-mouse`); 1 «espera escrita a mano» por escena, falsa (ver abajo) | igual | igual |
| `/espacio` | 0 blancos bajo 24 px del cambio; los fuera de escala, dentro de piezas decididas (`ol-tramo`, `segmento-campo`, `btn-cayla`) | 0 bajo 44 px con dedo del cambio | — |
| `/tipografia` | los 13 px son pies de `<Campo>` y chips (el piso de la escala); 1 frase a ≈79 caracteres por línea | 1 título de hoja con interlineado 1,10 (la pieza `<Modal>`) | — |
| `/color` | 0 textos del cambio fallan; las celdas de la matriz de tallas sin borde (heredado) | — | 1 no concluyente (chip heredado, 4,35:1) |
| `/movimiento` | 7 a 10 animaciones por escena, todas de una vuelta, `--ease-cayla`, ninguna en bucle | — | — |
| `/textos` | sin fallas del cambio | sin fallas | — |

## Del cambio

1. **Media, arreglada: el costo por prenda se partía en tres líneas a 375 px** en el resumen de «Guardar en el almacén del Taller»
   («S/ 6.67», «/», «prenda»), porque la frase de al lado lo apretaba. Ahora, bajo 640 px, la cifra va en su propia línea bajo la frase y
   nunca se parte (`shrink-0 whitespace-nowrap`); desde 640 px sigue a la derecha
   (`apps/web/components/orden-pagina/PasarAlStockModal.tsx`, la fila `prod-orden-stock.resumen`). Verificado con captura a 375 y 1440.

## Falsos positivos del medidor

- **«Espera escrita a mano»** en «Abrir orden», «Agregar el paso» y «Guardar 15 en el almacén»: el medidor lee la palabra escondida de
  `<Boton cargando textoCargando>` («Abriendo…», «Agregando…», «Guardando…»). Es la pieza decidida, no un texto a mano.
- **Contraste 1,2 de «Actividad» y «Taller» en la cabecera** con «Nueva orden» abierta: el medidor mide la cabecera detrás del velo de la
  hoja. Sin la hoja, la misma cabecera pasa en la lista de órdenes.

## Heredado (no lo cambia este PR)

1. **Las celdas de la matriz de tallas** («Cuántas prendas de Beige en S», en Nueva orden y en la hoja de guardar) van sin borde ni anillo
   de foco propio (`input.w-12.border-0`); el foco lo dibuja la caja de `PasoCantidad` alrededor. Leve; es la forma de las matrices de
   tallas, que «Tablas» deja aparte.
2. **El chip «Admin · queda a tu nombre»** queda en 4,35:1 en oscuro (no concluyente, hasta 5,36 según el fondo) y separa con «·». Leve; es
   de `<ComboResponsable>`, compartido por todo el ERP.
3. **«No, «Ojal y botón» es otro proceso»** mide 22,8 px de alto: es el enlace de `<ExisteTambien>`, la pieza decidida (ADR-0576), con su
   área de dedo de 44 px en pantalla táctil.
4. **El título de la hoja a 375 px** («¿Guardamos las prendas en el almacén del Taller?») va con interlineado 1,10: es el de `<Modal>`.
5. **«Atrasada · era el dom 15 nov»** y **«Pide atención · entrega pasada»** separan con «·» (ADR-0716). Producción no está aún en la
   lista `MODULOS` de `sin-punto-medio.test.ts`. Media cuando se limpie el módulo.
6. **El aviso «Esta orden no declaró qué tela lleva…»** va a ≈81 caracteres por línea a 1440. Leve.
7. **La frase del resumen de guardar** va a ≈79 caracteres por línea a 1440, en el borde de la medida cómoda. Leve.

## Lo que no se midió

- **El paso Ploteo «Sin marcar»** (el estado nuevo de `RutaViva`): en la base local ninguna orden tiene Ploteo, así que no se pudo dibujar.
  Lo cubren las pruebas de `lib/orden-pagina-reglas.test.ts`; en producción se vio la OP-7 con su ruta (ADR-0730).

## Para las hermanas

- `/chaos` sobre `ProcesoModal` y `AgregarPasoModal` (2026-12-03, semilla 2090): se corrieron 17 ataques y 4 directos a la base, y
  resistieron 12. No quedó ningún estado imposible. Hay dos hallazgos de gravedad 2 (uno de este cambio) y cuatro de gravedad 4. Están en
  el tablero `docs/chaos/README.md`; el informe completo es local (`.chaos/`).
- `pnpm --filter web tema:auditar` con las tres rutas y sus escenarios (2026-12-03), a 1440 en claro y oscuro: **0 hallazgos solo en
  oscuro** en 32 visitas, y 48 heredados del claro.
  - El escenario de la hoja de guardar buscaba «Pasar al stock» y ya no abría nada: ahora busca «Guardar en el almacén del Taller».
  - Se sumaron dos escenarios: «Existe también» en «Nuevo proceso» y en «Agregar un paso ▸ Otro proceso».
  - Diez escenarios no abrieron porque la base local no tiene con qué: fases de servicio, Ploteo, un paso opcional, una tarifa
    vigente. El PR no quitó ninguno de esos botones.
- `guias:recorrer` de Órdenes (28 pasos), una orden (48) y Proveedores (26), el 2026-12-03: todos los pasos encontraron su pieza. La
  demo no escribió en la base y no quedó ningún modal abierto. Se miraron las capturas de la hoja de guardar.
