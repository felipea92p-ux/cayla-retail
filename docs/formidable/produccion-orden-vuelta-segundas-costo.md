# Formidable · Producción ▸ La orden: la vuelta con cobro, el destino de las segundas y el costo con el Taller   (`/produccion/ordenes/[numero]`)

- **Fecha / SHA:** 2026-12-04 · `05dc40c8c` (rama `claude/taller-huecos-del-recorrido`, PR #2093, ADR-0732) · **Dispositivo que manda:** escritorio
  (Mac mini del Taller); 375 px pesa algo más que en otras pantallas de Producción porque la hoja de segundas «vive en el celular del Taller»
  (`20261203214000`, decisión d).
- **Pregunta que debería resolver:** la vuelta, «¿qué volvió de la maquila y qué se le cobra?»; las segundas, «¿a dónde va cada prenda fallada?»; el
  costo, «¿cuánto nos cuesta cada prenda, con y sin el Taller?». **Protagonista:** el dinero en el costo y en el cobro, la prenda en las dos hojas.
- **Veredicto en una línea:** las dos hojas se completan al primer intento y sin errores. La tarjeta de costo no explica su cifra real y **puede decir
  «al volver» de un servicio que sí volvió** (lo encontró el escéptico; es de este PR).
- **Entorno:** banco propio (`supabase_db_cayla-taller-flujo`, web en `localhost:3096`), orden inventada OP-002135, cuenta `admin-taller` (Admin del
  Taller). Las pruebas que guardaron se deshicieron con la foto `formidable-origen` (restaurada idéntica). Los ciegos con Sonnet 5.5 los frenó el
  filtro de la API (`reasoning_extraction`) antes de empezar; con el OK de Felipe se repitieron con Opus.

## Notas (0–10)

| Eje | Vuelta | Segundas | Costo | Evidencia |
|---|---|---|---|---|
| 1 Sin manual | 7 | 7 | 5 | [Observado] ciegas con Opus: vuelta y segundas al primer intento, 0 errores, 8 y 4 dudas; costo «terminó en parte», 6 dudas. Real: sin probar |
| 2 Una pregunta, una respuesta | 8 | 9 | 7 | [Medido] una sola acción primaria en cada hoja; el título de la vuelta es la pregunta |
| 3 Simplicidad profunda | 8 | 8 | 4 | [Observado] el ciego no supo de dónde sale el real de «Costura afuera» (44.25 = 7 × 6.50 − 1.25 cobrado); «al cerrar» no da cifra |
| 4 Lenguaje de tienda | 6 | 7 | 6 | [Observado] «Faltaron» (¿perdida o no vino en el paquete?), «Anotar vuelta» para lo que no volvió, «la tela y los avíos» sin tela; «Quedan 1 de 1» |
| 5 Contenido primero | 7 | 8 | 8 | [Opinión] la tabla por talla y color manda en la vuelta; el monto manda en el costo |
| 6 Lo difícil, a un toque | 7 | 8 | 5 | [Medido] «Con el Taller» sin planilla no tiene «?» ni enlace (`CostoDeLaOrden.tsx:59-63`); Eficiencia sí lo explica |
| 7 Perdonar antes que preguntar | 8 | 9 | n/a | [Medido] el cobro se decide aparte y se resume («Se descuenta S/ 1.25»); el destino tiene «Deshacer» |
| 8 Quitar antes de agregar | 6 | 7 | 7 | [Opinión] el párrafo bajo la tabla de la vuelta ocupa 3 líneas; con 1 por decidir, «Cuántas» pide escribir 1 |
| 9 De punta a punta | 6 | 6 | 4 | [Observado] la Historia no dice el cobro ni el destino (los dos ciegos dudaron si se guardó); [Medido] el «al volver» falso; «Falta la planilla» no dice dónde |
| **Leyes (promedio)** | **7,0** | **7,6** | **5,7** | el costo tiene dos leyes en 4 (3 y 9) |
| **Oficio visual** | **9** | **9** | **9** | [Medido] 1 de 10 comprobaciones falla: a 375 px «Sí, se le cobra / No» mide 35,5 px con el dedo (`segmento-campo__op`, pieza compartida sin regla en `tacto.css`) |

Oficio, en detalle [Medido a 1440, 1024 y 375, `medir-oficio.js` acotado a cada superficie]: contraste 0 fallas, texto mínimo 13 px, 4 tamaños de letra,
0 rojos, una acción primaria por hoja, alturas parejas por fila. Los «bordes casi alineados» (1 px entre la cabecera de la tabla y su borde) y los huecos
de 1 px del costo son bordes, no desvíos. Las esquinas son las de ADR-0698 (6, 10 y 14, más la píldora). Teclado [Observado en `/focus`]: Tab en orden de
pantalla, Enter no guarda, Esc cierra. Sin medir: el anillo de foco y las sombras.

## Los 3 cambios de mayor impacto

1. **La fila del servicio dice la verdad del cobro.** Antes: «Costura afuera · 10 × S/ 6.50 · 44.25», sin decir de dónde sale el 44.25. Y si lo
   cobrado iguala o pasa lo que se le debe, dice «al volver» en gris aunque el servicio volvió (`orden-pagina-reglas.ts:1296`: `hayVuelta` exige
   `devengado > 0`, y la base lo deja en 0 con `greatest(…, 0)`, `20261203213000` l.383). Después: «al volver» solo si nada volvió todavía; el real
   muestra lo devengado aunque sea 0.00, y su detalle dice «7 × S/ 6.50, menos S/ 1.25 que se le cobró». Lo cobrado ya llega a la página
   (`fn_fases_de_orden` devuelve `cobrado`), solo falta leerlo en `leerOrdenPagina`. **Leyes 3, 1 y 9.** Se verifica con una prueba en
   `orden-pagina-reglas.test.ts` (vuelta con 1 buena y un cobro mayor que la tarifa) y en el navegador. **Esfuerzo:** S. **Quién decide:** Felipe
   (cómo se ve el dinero; no cambia ninguna cuenta ni la base).
2. **La Historia cuenta el destino de las segundas y dice bien los números.** Antes: anotar «1 a remate» no deja nada en la Historia, y la vuelta dice
   «1 segundas · 1 faltantes». Después: una entrada «Segundas: 1 a remate (Feria del sábado)» con quién y cuándo, armada en la web con lo que
   `getSegundasDeOrden` ya trae, y la frase de la vuelta rehecha en la web desde sus números («1 segunda, 1 faltante»). **Leyes 9 y 4.** Lo que no
   alcanza sin la base: el cobro de cada vuelta en su entrada (pide cambiar `fn_orden_produccion`) y un destino deshecho (la lectura trae solo los
   vivos). **Esfuerzo:** M. **Quién decide:** Felipe.
3. **«Faltaron» dicho como pérdida, ahora que cuesta plata.** Antes: «Faltaron», y la pregunta «¿Le cobras … de la prenda que falta?»; el ciego dudó
   si era «se perdió» o «no vino en este paquete», y cobrar lo que llega después es un error de dinero. Después: la opción dice «No volvieron» y la
   pregunta, «… de la prenda que no va a volver»; si llega después, se anula la vuelta (ya se puede, y anularla suelta el cobro). **Ley 4.** Textos
   solamente, sin base; mueve la huella de la guía. **Esfuerzo:** S. **Quién decide:** Felipe (el nombre lo usa también la Historia de órdenes viejas).

## Lo que sobra (ley 8)

- El párrafo bajo la tabla de la vuelta (3 líneas: cuánto queda afuera, cómo anotar lo que no volvió bueno y qué es la raya) repite lo que dicen los
  segmentos. Se podría dejar la primera frase y llevar el resto al «?». Heredado de main.
- Con 1 sola segunda por decidir, la caja «Cuántas» pide escribir un 1 que es el único valor posible.

## Lo que no pediste y importa más

**Lo cobrado de más no se ve en ninguna parte.** Si el material de lo perdido vale más que lo que se le debe a la maquila, la base deja lo devengado en 0
y el exceso queda solo en `cobrado`; la migración lo promete «a la vista», pero ninguna pantalla lo muestra. Es dinero a favor de CAYLA que nadie va a
reclamar (está en el backlog como «Un cobro mayor que lo que se le debe»). El cambio 1 lo vuelve visible en la fila; decidir qué se hace con él es de
Finanzas.

## Lista aparte (no se ejecuta)

1. «Quedan 1 de 1 por decidir»: sin singular (`destino-segundas-reglas.ts:171`; falla también con «1 de 5»). Este PR. Arreglo de una línea.
2. «Con el Taller — Falta la planilla del Taller» no dice dónde se ve ni por qué: la planilla viene de Dynamic y el texto junta tres causas (período sin
   pagar, Dynamic no la muestra, falta la vista). Un «?» como el de Eficiencia (`EficienciaTallerPanel.tsx:163`). Este PR.
3. La pregunta de cobro dice «la tela y los avíos» aunque la orden no tenga tela declarada (`cobro-de-faltantes-reglas.ts:44-53`). Caso del banco, pero
   posible en la vida real. La web sabe por `p.insumos` si hay tela.
4. `segmento-campo__op` a 44 px con el dedo en `tacto.css` (pieza compartida; ya propuesto en `/milimetro`, espera el OK).
5. Vuelta: un faltante en una talla sin nada afuera deja «Con esto no queda nada afuera» y «Anotar vuelta de 2» con 1 afuera; la guía lo dice en el pie,
   bajo el pliegue. Heredado.
6. «al cerrar» en «Por prenda ▸ Real»: no da cifra hasta cerrar; un «hasta hoy» no pide base, pero es decisión de negocio. Heredado.
7. `debidoAntesDelCobro` no descuenta un exceso de cobro anterior: con un sobre-cobro previo, «Se descuenta S/ X» puede exagerar
   (`cobro-de-faltantes-reglas.ts:71-76`). Este PR, menor.

**Refutados por el escéptico:** «Admin · queda a tu nombre» confunde (solo sale porque la cuenta de prueba es Admin; una colaboradora ve su nombre);
la página «tarda» tras anotar (es el indicador de `next dev` y el `router.refresh()`, sin optimismo a propósito); «Sigue: Cuántas» mide 28 px (su área
de toque es de 44 px por `tacto.css`).

## Prueba ciega (Opus, 3 agentes sin el repo, manejando el navegador por HTTP)

| Medida | Vuelta («la prenda que se llevó a arreglar se perdió») | Segundas («la blusa fallada va al remate») | Costo («¿cuánto cuesta cada blusa, con el Taller?») |
|---|---|---|---|
| Lectura de 5 s | coincide: «anotar lo que pasó con la prenda que sigue afuera, con “Vuelta”» | coincide: «la segunda pendiente; tocar el botón para decidir a dónde va» | coincide: «la ficha de la orden; bajar al detalle del costo» |
| Primer intento | sí | sí | en parte: dio el estimado (7.75) y supo que «Con el Taller» no tiene cifra |
| Pasos | 8 (mínimo 6) | 8 (mínimo 5; 3 fueron para comprobar) | 7 |
| Dudas | 8: «Vuelta» para lo que no volvió; «Faltaron» ambiguo; «Anotar vuelta de 1»; «la tela y los avíos» sin tela; la Historia no dice el cobro | 4: qué es «segunda»; si «Cuántas» se llenaba solo; «Admin»; la Historia no muestra el destino | 6: «S/ 56.75 de S/ 77.50»; «al cerrar»; de dónde sale 44.25; quién anota la planilla; columna «Tela» sin tela |
| Palabras no entendidas | Ploteo, Habilitado (del oficio, no del cambio) | «Por kilo», «Admin» | «al cerrar», «planilla del Taller», Ploteo, Habilitado |
| Errores evitables | 0 | 0 | 0 de riesgo (abrió «?» de la orden y «Datos», salió con Cancelar) |

## Antes de decir «listo»

- **Concurrencia:** probada en `/chaos` (semilla 2093): dos y diez sesiones por la última prenda y por la última segunda, el mismo token desde dos
  conexiones; una sola gana.
- **Caída externa:** en `/chaos`: red cortada y respuesta perdida, sin doble anotación (`vistaDelEnvio`).
- **Persona sin contexto:** ciega con Opus en las tres tareas (arriba). Colaboradora real: sin probar.

## Después de los cambios (2026-12-04, `466dd368c`, con el OK de Felipe)

Felipe eligió los tres cambios y los arreglos 1, 2 y 3 de la lista aparte. Hechos así (sin cambios en la base):

1. **El costo dice el cobro.** La fila del servicio dice «10 × S/ 6.50 · Confecciones Prueba EIRL, menos S/ 1.25 que se le cobró»; si lo cobrado
   pasa lo que se le debía, agrega «(S/ X más de lo que se le debía)», así lo cobrado de más queda a la vista. «Al volver» sale solo si no volvió nada
   (lo que salió y ya no está afuera; en una fase que se marca, la marca): el real dice «0.00» con el servicio de vuelta y lo cobrado cubriéndolo todo.
   La página lee `cobrado` de `fn_fases_de_orden` (`textoDelCobro`, `orden-pagina-reglas.ts`).
2. **La Historia.** La vuelta dice «7 buenas, 1 segunda y 1 no volvió» (`detalleDeVueltaEnHistoria`: cambia solo el comienzo que arma la base; el
   porqué, la guía y la nota quedan como venían). Cada destino vivo de las segundas es una entrada: «Destino de las segundas · 2 segundas a donación:
   Parroquia del barrio», con quién y cuándo (`entradaDeDestino`). Sigue sin la base: el cobro de cada vuelta en su entrada y los destinos deshechos.
3. **«No volvieron».** El segmento, la caja («Cuántas no volvieron de»), la pregunta («… de la prenda que no volvió»), el aviso al anotar, el renglón
   de la ruta de un servicio y la guía interactiva. Se eligió «no volvió» y no «no va a volver»: es lo que pasó, y si llega después se anula la vuelta.

Arreglos de la lista aparte: «Queda 1 de 7» y «La segunda está por decidir» en vez de «Quedan 1 de 1»; «Con el Taller» sin tasa trae su «?», que
dice qué es la fila y qué falta según la causa (planilla sin pagar o que la cuenta no ve en Dynamic, ningún período cerrado, ninguna prenda buena),
también en la ficha de «Nueva orden»; y la pregunta de cobro y la línea del descuento nombran solo lo que la orden lleva («los avíos», «la tela» o las
dos; sin ninguno, «el material»).

**Vuelto a medir** (Medido, mismo medidor, mismos tres anchos, 0 escrituras; el banco quedó idéntico a `formidable-origen`): las mismas fallas que
antes salvo dos. La tarjeta de costo suma un «texto chico»: el «?» de `<Ayuda>` mide 10,5 px, como en toda pieza `<Ayuda>` del ERP (es un ícono, no
texto de lectura). La hoja de la vuelta pasa de 3 a 4 «bordes casi alineados» porque «No volvieron» es más ancho que «Faltaron». La Historia, medida
por primera vez: 0 fallas de contraste, texto o radios. Guía interactiva: `guias:recorrer` en verde (48 pasos) y huella aceptada (solo cambió el nombre
del segmento de cobro). `tema:auditar` de la vuelta con cobro: 0 hallazgos solo en oscuro.

**Notas nuevas** (Opinión: sin repetir la prueba ciega). Vuelta: ley 4 de 6 a 7, ley 9 de 6 a 7 → **7,2**. Segundas: ley 4 de 7 a 8, ley 9 de 6 a 7
→ **7,9**. Costo: ley 1 de 5 a 6, ley 3 de 4 a 7, ley 4 de 6 a 7, ley 6 de 5 a 7, ley 9 de 4 a 6 → **6,9**. Oficio sin cambio (9 · 9 · 9). Lo que
queda abajo en el costo es «al cerrar» en «Por prenda ▸ Real» (lista aparte 6, decisión de negocio).

## Historial

| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-12-04 | `05dc40c8c` | vuelta 7,0 · segundas 7,6 · costo 5,7 | 9 · 9 · 9 | — (3 propuestos, esperan a Felipe) |
| 2026-12-04 | `466dd368c` | vuelta 7,2 · segundas 7,9 · costo 6,9 (Opinión, sin repetir la ciega) | 9 · 9 · 9 | los 3 cambios, y los arreglos 1, 2 y 3 de la lista aparte |
