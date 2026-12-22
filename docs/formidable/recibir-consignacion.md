# Formidable · Compras ▸ Recibir mercadería ▸ Prendas de BHKM   (`/recibir/consignacion`, con Corregir y Anular)

- **Fecha / SHA:** 2026-12-22 · `5bb92faca` (rama `claude/cayla-consignment-labeling-36db4c`, ADR-0751) · **Dispositivo que manda:** escritorio
  (la computadora de la tienda, con mouse); el celular manda solo para «Imprimir en el almacén».
- **Alcance:** etiquetar una tanda, la etiqueta en vivo, «Guardar e imprimir», «En tienda» con «Reimprimir» y el «⋯», y las hojas Corregir y Anular.
  Base local con 13 prendas de BHKM en Tienda Lima.
- **Pregunta que debería resolver (1 frase):** «Llegaron prendas de BHKM: ¿cómo les pongo su etiqueta de precio y las imprimo, ya?»
  · **Protagonista:** la prenda y su etiqueta.
- **Veredicto en una línea:** «Se entiende en 5 s y se termina a la primera, con la etiqueta en vivo como guía; le falta decir el «listo» donde se toca «Guardar», que el interruptor del almacén no empuje la pantalla y que la luz de la guía no se quede en la talla ya elegida.»

> Sin escéptico aparte (para no sumar costo, como en las corridas anteriores de Recibir): cada hallazgo se contrastó con el código y el DOM, y
> los refutados van abajo. Un agente ciego (Opus). La prueba corrió con «Imprimir en el almacén» prendido, para que no se abriera el diálogo de
> impresión del navegador: las etiquetas fueron a la cola del almacén. Lo que guardó el ciego se deshizo con la foto de la base
> (`estado.mjs`, «formidable-origen»): la base quedó idéntica.

## Notas (0–10)
| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 7 | [Observado] ciego: la tarea entera a la primera (3 prendas, 2 de ellas iguales), 22 toques para un mínimo de ~21, 1 clic perdido, 0 deshacer · real: sin probar (la ley 1 no pasa de 8 sin ella) |
| 2 Una pregunta, una respuesta | 8 | [Medido] una sola acción principal a 1440 y a 375 px · [Observado] el interruptor «Imprimir en el almacén», arriba de todo, le hizo dudar dónde se imprime |
| 3 Simplicidad profunda | 9 | [Observado] confirmó cada elección mirando la etiqueta en vivo («la etiqueta mostró TALLA S», «S/ 45.00») |
| 4 Lenguaje de tienda | 7 | [Observado] entendió «Tanda», «Sigue», «Reimprimir», «En tienda», «cola del almacén»; dudó con «Neutro» (la familia del color en el combo), «Eres admin. Guardas a tu nombre, sin autorización.» (pieza del sistema) y «almacén» sin saber dónde queda |
| 5 Contenido primero | 8 | [Medido] la etiqueta de papel es lo más visible del bloque y la lista lleva el ícono y el color de cada prenda |
| 6 Lo difícil, a un toque | 7 | [Medido] el «?» del título y el «⋯» de cada prenda (Corregir, Anular) · el interruptor del almacén no tiene su «?» |
| 7 Perdonar antes que preguntar | 8 | [Medido] la tanda se corrige antes de guardar (−, +, el tacho); solo Anular pregunta, con «No se puede deshacer»; una etiqueta de hoy se anula sin pedir permiso |
| 8 Quitar antes de agregar | 8 | [Medido] lo que sobra es del sistema (el aviso del ayudante de la Mac, la nota «Eres admin…»), no de la pantalla |
| 9 De punta a punta | 6 | [Observado] el «listo» salió arriba, fuera de la vista («Una persona normal habría tenido que subir a buscarlo»); un clic perdido porque la pantalla bajó al aparecer el interruptor · [Medido] `/chaos`: cambiar de sede con la tanda armada la guarda en la otra sede, y «1,299.50» queda en S/ 1.29 |
| **Leyes (promedio)** | **7,5** | ley 9 en 6 |
| **Oficio visual** | **7** | [Medido] a 1440: de 8 comprobaciones, las que fallan son del papel de la etiqueta (letra en mm), del marco y de etiquetas solo para el lector; lo propio: el título «Etiquetar» 3 px corrido del campo · [Observado] la pantalla se mueve al aparecer el interruptor (un clic perdido) · `tacto:medir`: todo en 44 px con el dedo |

## Los 3 cambios de mayor impacto (los tres de presentación; hechos el mismo día con el OK de Felipe, `1613c955e`)

1. **El «listo» donde se tocó «Guardar».** Antes: con «Imprimir en el almacén», lo único que dice cómo quedó es el chip del pie de la
   cabecera, arriba y fuera de la vista; el aviso «3 etiquetas de BHKM guardadas» dura unos segundos en la esquina. → Después: el mismo
   `<Chip>` de la cola (pizarra en la cola, verde impresa, ámbar con «Reintentar») también junto a «Guardar e imprimir», donde la persona está
   mirando; el de la cabecera se queda para quien vuelve a la pantalla. **Ley:** 9 y 7. **Se verifica:** la ciega otra vez, sin subir a
   buscarlo. **Esfuerzo:** S. **Nació:** la actividad 4 (`PantallaConsignacion.tsx`).
2. **«Imprimir en el almacén» junto al botón que imprime, sin empujar la pantalla.** Antes: aparece arriba de todo después de cargar (el
   servidor no sabe si es un celular), baja lo demás 70 px y el primer clic cae en el vacío. → Después: en el pie de la tanda, al lado de
   «Guardar e imprimir», donde se decide cómo sale, con un «?» que dice qué es «el almacén» («la computadora con la Brother de tu tienda»).
   **Ley:** 2, 6 y 9. **Se verifica:** medir que nada se mueve al cargar a 375 px y con el interruptor prendido; la ciega sin el clic
   perdido. **Esfuerzo:** S.
3. **Elegir una talla pasa la luz al color.** Antes: Talla lleva `retiene="fila"` (`CamposPrenda.tsx:111`): la luz y la palabra «Sigue» se
   quedan en Talla hasta salir de la fila, y el ciego dudó si la talla había quedado. → Después: sin `retiene`: una talla se elige de un toque
   y la luz pasa al color en el acto (Corregir lo hereda). **Ley:** 1 y 9. **Se verifica:** elegir S y ver «Sigue» en Color; la ciega sin esa
   duda. **Esfuerzo:** S.

## Lo que sobra (ley 8)
- Nada propio de la pantalla. Lo que no ayuda a decidir viene del sistema: el aviso del ayudante de la Mac (`AvisoAyudanteMac`) en cada
  pantalla que imprime, y la nota «Eres admin. Guardas a tu nombre, sin autorización.» de `ComboResponsable` (el ciego no supo si «sin
  autorización» era que le faltaba permiso). Si se toca, es en sus piezas, para todo el ERP.

## Lo que no pediste y importa más
**Que nadie cuelgue una prenda BHKM en el piso antes del paso 2.** La pantalla etiqueta y la caja todavía no reconoce el código: una clienta
llega con la prenda y no se puede cobrar. Hasta publicar el paso 2, la etiqueta se imprime pero la prenda espera en el almacén (ADR-0751, SE
ROMPE SI). Conviene decírselo a las tiendas el día que se publique esto, o publicar el paso 1 y el 2 juntos.

## Lista aparte (no se ejecuta)
1. `/chaos` #1 (g2): cambiar de sede con la tanda armada la guarda en la sede nueva; arreglo: `key` por sede y `useSalidaSinGuardar`, como Recibir.
2. `/chaos` #2 (g2): el precio se lee con `precioEscribible` y no con `leerMontoPlata` (ADR-0419): «1,299.50» queda en 1.29 y «69.» se rechaza.
3. Al cambiar de categoría, el color se queda (a propósito: la prenda que sigue suele parecerse) y sigue con su ✓; el ciego dudó si era el de la
   blusa o el del pantalón y lo cambió a tiempo. Mirar con una colaboradora real antes de tocarlo.
4. No hay «cuántas» antes de «Agregar»: el ciego lo descubrió después, en la tanda. Funciona; no se agrega otro campo sin evidencia real.
5. «Todavía no cambiaste nada.» al pie de Corregir sale en verde, el tono de «listo» (`/milimetro`, leve 2).
6. «Neutro» junto a cada color del combo (la familia del color): pieza compartida de los colores, para todo el ERP.
7. Montos de 4 cifras sin separador de miles en la tanda y en «En tienda» (`/milimetro`, leve 3).

## Prueba ciega
Agente ciego (Opus), escritorio 1024 × 768, sesión de Felipe en Tienda Lima, «Imprimir en el almacén» prendido. Tarea: «Llegaron tres prendas de
BHKM, una marca que la tienda vende por encargo: dos blusas blancas talla S a S/ 45 cada una y un pantalón negro talla 30 a S/ 79.90. Ponles
su etiqueta de precio y mándalas a imprimir.»

| Medida | Resultado | Pasa |
|---|---|---|
| Lectura de 5 s | «Sirve para hacer las etiquetas de precio de las prendas de BHKM… se llenan Categoría, Talla, Color y Precio, y a la derecha se ve cómo va a salir la etiqueta… lo que sigue es apretar Agregar» | sí |
| Primer intento | la terminó sin retroceder ni pedir ayuda; guardó BHKM-0015 y 0016 (blusa S blanca, S/ 45) y BHKM-0017 (pantalón 30 negro, S/ 79.90), comprobado en la base | sí |
| Pasos | 22 toques (17 clics y 5 escrituras) para un mínimo de ~21 | sí |
| Dudas | el interruptor «Imprimir en el almacén»; cómo decir «dos» antes de «Agregar»; «Sigue» que se quedó en Talla; el color que se quedó al cambiar a Pantalones; «sin autorización»; si se imprimió, hasta encontrar el chip arriba | 6 dudas |
| Palabras no entendidas | «Neutro» (la interpretó bien como familia del color); «almacén» (no supo dónde queda) | 2 |
| Errores evitables | 1: el primer clic en Categoría cayó en el vacío porque la pantalla bajó al aparecer el interruptor | no |

Textual: «No vi ningún mensaje donde estaba mirando… Bajo el título había aparecido "3 etiquetas en la cola del almacén". Una persona normal
habría tenido que subir a buscarlo.»

## Antes de decir «listo»
- **Concurrencia:** dos tandas a la vez nunca repiten un código (el correlativo con candado, probado con dos sesiones de verdad en
  `pnpm pruebas:consignacion`); corregir en una pestaña una prenda que otra anuló dice «Esa prenda ya no está en la tienda» (`/chaos` NAV-05).
- **Caída externa:** sin respuesta de la base, «No sabemos si se guardó» y la tanda queda trabada hasta reintentar con el mismo token (0
  duplicados, `/chaos` RS-01 y RS-03); sin la cola, el chip ámbar con «Reintentar»; sin el ayudante de la Brother, el diálogo de Chrome con su aviso.
- **Persona sin contexto:** un agente ciego la terminó a la primera (arriba); con una colaboradora real, sin probar.

## Re-medición tras los cambios (2026-12-22, `1613c955e`)
Con el OK de Felipe («Arréglalos todos»), los tres cambios y los dos hallazgos de `/chaos` de la lista aparte (1 y 2). La prueba ciega **no se
repitió**: lo de abajo es [Medido] en el navegador local, a 375 px con «Imprimir en el almacén» prendido de fábrica.
1. **El «listo» junto a «Guardar»:** al guardar desde el celular, «1 etiqueta en la cola del almacén» sale encima de «Guardar e imprimir», a la
   vista, con su «Reintentar» si no se pudo mandar; la cabecera conserva el mismo chip, sin el botón. [Medido]
2. **El interruptor junto al botón que imprime:** ya no aparece arriba; el desplazamiento al cargar (CLS) mide **0** a 375 px, la categoría
   empieza en y = 316 y el interruptor queda 52 px sobre «Guardar», con su «?» (la pieza `<Ayuda>`: el «?» se dibuja de 14 px y se toca en 44,
   `tacto:medir`). La guía movió «Desde el celular» junto a «Guardar»: 11 pasos en escritorio y 12 a 375 px en oscuro, ida y vuelta. [Medido]
3. **La talla pasa la luz al color:** al tocar «S», con el foco todavía en la S, «Sigue» ya está en Color y el pie dice «Sigue: Color». [Medido]
- De la lista aparte: cambiar de sede con una tanda armada ahora pregunta «¿Salir sin guardar?» y, al confirmar, la pantalla nace vacía en la
  sede nueva (`5b16bc056`); el precio se lee con `leerMontoPlata`: «1,299.50» y «1.299,50» son S/ 1,299.50, «69.» es 69, «12.500» pide
  escribirlo de nuevo y «-0.01» dice «mayor que cero» (`7e89a75af`). Los dos con su prueba de regresión y el mismo ataque repetido.
- Notas nuevas: ley 2 de 8 a 9 (el interruptor ya no compite arriba), ley 6 de 7 a 8 (el «?» del almacén), ley 9 de 6 a 8 (el «listo» a la
  vista, nada se mueve al cargar, los dos hallazgos de `/chaos` cerrados); oficio de 7 a 8 (CLS 0). La ley 1 sigue en 7 hasta repetir la ciega
  o probar con una colaboradora real. Capturas antes y después a 375 px, en local: `.chaos/formidable/consignacion-375-*.jpg`.

## Historial
| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-12-22 | `5bb92faca` | 7,5 | 7 | — (primera medición) |
| 2026-12-22 | `1613c955e` | 8,0 | 8 | los 3 cambios, más los 2 de `/chaos` (ciega sin repetir) |
