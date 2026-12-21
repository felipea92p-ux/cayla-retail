# Formidable · Inventario ▸ Recibir mercadería ▸ contar un envío EN EL TELÉFONO   (`/recibir/envio/[id]` a 375 px)

- **Fecha / SHA:** 2026-12-21 · `464252c42` (rama `claude/responsive-recibir-mercaderia-mobile-34be8f`, «Recibir mercadería pensado para el teléfono»)
  · **Dispositivo que manda:** 375 px (lo pidió Felipe para esta rama; el escritorio tiene su propio informe en [recibir-envio](recibir-envio.md))
- **Alcance:** la placa de contar, y sus hojas «Editar» (el lápiz), «¿Qué llegó? ▸ Ya la tenemos» y «Tallas y colores». Envío ENV-001252 (sin aviso), base local.
- **Pregunta que debería resolver (1 frase):** «¿Qué llegó en esta caja, cuántas de cada talla y color, y ya lo puedo vender?» · **Protagonista:** la prenda
- **Veredicto en una línea:** «Se entiende en 5 s y las tallas se leen bien en el teléfono, pero la prenda empieza a media pantalla, "Ya la tenemos" se
  esconde detrás de un formulario de prenda nueva y el lápiz quedó lejos del nombre que corrige.»

> Sin escéptico aparte (Felipe pidió rapidez): cada hallazgo se contrastó con el código y el DOM; los refutados van abajo. Un agente ciego (Sonnet).
> Lo que el ciego guardó (tallas S5/M5, «Polo Marea», «Vestido Antonella» ×2) se devolvió a mano y se comprobó en la base: el envío quedó como estaba.

## Notas (0–10)
| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 6 | [Observado] ciega: completó las 3 tareas, ~30 toques para un mínimo de ~19; «Ya la tenemos» con un retroceso, el lápiz tras un toque perdido · real: sin probar |
| 2 Una pregunta, una respuesta | 7 | [Medido] una `btn-primario` por vista; [Observado] en «Tallas y colores» el único botón es «Llevar 10 al stock» y el ciego dudó si había que tocarlo para terminar |
| 3 Simplicidad profunda | 8 | [Observado] veredictos de una línea: «10 de 10 · Cuadra con lo contado», «Repartidas las 10», «Todo contado» |
| 4 Lenguaje de tienda | 6 | [Observado] no entendió «Algo no dice de quién es: cuenta igual» (¿qué es «algo»?), «Crear o asociar», «Admin · queda a tu nombre»; [Medido] «No se puede deshacer» y después «Deshacer» |
| 5 Contenido primero | 5 | [Medido] la placa empieza en y = 436 de 812; en «Ya la tenemos» la galería empieza en y = 539 y el pie la tapa desde y = 699: quedan 160 px y los nombres de la fila (y 694–730) quedan debajo del pie |
| 6 Lo difícil, a un toque | 7 | [Medido] «?» con área de 44 px; en el teléfono la frase de «Es nueva / Ya la tenemos» pasó a `sr-only` sin «?» (aceptable: el nombre basta) |
| 7 Perdonar antes que preguntar | 6 | [Medido] «Llevar al stock» confirma con su hoja (bien); quitar un modelo pregunta «¿Quitar…? No se puede deshacer» y luego ofrece «Deshacer»; «Cancelar» en «¿Qué llegó?» abierto desde la Lista no vuelve a la Lista |
| 8 Quitar antes de agregar | 6 | [Medido] la cabecera (3 renglones de sede/fecha/envío, título de 46 px, bandeja, aviso de 78 px) ocupa el 54 % de la primera vista; «Contó Felipe Alvarez» en su propia fila; la «←» sola en su fila cuando los pasos ya tienen «Cambiar» |
| 9 De punta a punta | 6 | [Medido] «Editar» abre con el nombre enfocado y seleccionado (en Android, teclado arriba) aunque el commit quiso lo contrario; al elegir desde la Lista con la página bajada, se aterriza a mitad de la placa, sin el nombre; el vacío de «Ya la tenemos» está bien dicho |
| **Leyes (promedio)** | **6,3** | ley 5 en 5 |
| **Oficio visual** | **6** | [Medido] a 375 px con puntero grueso: 5 de 9 comprobaciones pasan. Fallan: blancos bajo 44 px (−/+ de tallas 36 × 36, × de talla 24 × 24, «Más acciones» 34 × 34), un hueco de 13 px, 6 tamaños de letra en la placa, 9 radios distintos |

## Los 3 cambios de mayor impacto (esperan el OK de Felipe; los tres son de presentación)

1. **«¿Qué llegó?»: la pregunta «¿ya la venden o es nueva?» primero, no un formulario de prenda nueva.**
   Antes: abre con 4 campos de prenda nueva (categoría, nombre, marca, descripción) y «Es nueva / Ya la tenemos» aparece recién al elegir categoría, con
   «Es nueva» marcada (`components/recepcion-conteo/NuevoModelo.tsx:241` `{categoria && (…rc-opciones…)}` y `:320` `{!existe && (…)}`). En «Ya la tenemos»,
   «De qué marca», el buscador y el pie dejan 160 px de galería. → Después: las dos opciones arriba, antes que la categoría; los campos de la nueva, solo con
   «Es nueva»; en «Ya la tenemos», la marca se elige dentro del buscador y la galería arranca en la mitad de arriba, con el nombre de la primera fila a la vista.
   **Ley:** 1 y 5. **Se verifica:** la misma tarea c de la ciega, sin retroceso; medido, la galería ocupa ≥ 40 % del alto y la primera fila con su nombre queda
   sobre el pie. **Esfuerzo:** M. **Nació:** previo (el orden); el commit sumó la galería de a tres y el pie que se aparta solo al escribir.
2. **La prenda arriba en el teléfono.** Antes: la placa empieza en y = 436 (de 812): sede, fecha y número en 3 renglones, «Recibir mercadería» en 46 px, la bandeja
   de 4 estados y el aviso «Algo no dice de quién es: cuenta igual.» (`ContarEnvio.tsx:1240`, 78 px). → Después: en el teléfono, una línea con el número del
   envío y su estado, sin la bandeja grande; el aviso como un chip «Proveedor por confirmar» con su «?» que explica. Meta: la placa antes de y = 220.
   **Ley:** 5, 8 y 4. **Se verifica:** medir `.rc-placa` top ≤ 220 a 375 × 812 y que la foto, el nombre y el paso abierto entren en la primera vista. **Esfuerzo:** M.
   **Nació:** previo (el commit no tocó la cabecera).
3. **El lápiz junto al nombre, y elegir en la Lista lleva a la prenda.** Antes: el commit pasó el lápiz al final de la fila «Añadir foto · Contó Felipe Al…»
   (`app/estilos/vidrio/recibir-mesa.css:419-424`); el ciego tocó el nombre en la Lista esperando editarlo y encontró el lápiz junto a «Contó…». Y al elegir
   un modelo con la página bajada, la vista no sube: `elegirEnLaLista` solo desplaza si la placa quedó por debajo de la mitad
   (`ContarEnvio.tsx:474`, `top > innerHeight / 2`), no si quedó arriba. → Después: el lápiz al lado del título (`PlacaDelModelo.tsx:446`), «Contó…/Guardado»
   en la fila de la foto; y al elegir, la vista sube a la cabeza de la placa también cuando quedó arriba. **Ley:** 1 y 9. **Se verifica:** tarea b de la ciega
   con 0 toques perdidos; elegir «Polo Mar» con la página bajada deja su nombre a la vista. **Esfuerzo:** S. **Nació:** el lápiz, con este commit; la vista, previo.

## Lo que sobra (ley 8)
- «Contó Felipe Alvarez» en una fila sola cuando no hay «Añadir foto» (reposición): cabe en la fila de los datos.
- La «←» «Volver al paso anterior» sola en su fila del paso 3 (`PlacaDelModelo.tsx:305`): los pasos 1 y 2 ya tienen «Cambiar».
- «Llenar todas con» en una prenda de un color y tres tallas: ayuda con muchos colores, no con uno.

## Lo que no pediste y importa más
**La hoja «Tallas y colores» no tiene «Listo»: su único botón es «Llevar 10 al stock».** Lo repartido se guarda solo y se sale con la ×, pero eso no se ve;
el ciego dudó si para terminar había que tocar el botón que mueve stock. La hoja de confirmación evita el accidente, pero la pregunta sobra. Propuesta:
«Listo» (cierra; ya quedó guardado) y «Llevar al stock ahora» como segundo botón, sin cambiar qué hace ninguno.

## Lista aparte (no se ejecuta)
1. **[Nació con el commit] «Editar» abre el teclado en el teléfono.** `EditarModelo.tsx:136` pone `autoFocus={!enCelular}`, pero Radix enfoca el primer control
   al abrir (`Modal.tsx:313`, sin `focoEnLaHoja`): medido, el nombre queda enfocado y seleccionado. En Android sube el teclado y tapa categoría y marca, que es
   justo lo que el comentario quería evitar. Arreglo de una línea: `focoEnLaHoja` en el teléfono.
2. **[Previo] «¿Quitar Vestido Antonella? … No se puede deshacer»** (`QuitarModelo.tsx:16`, `AvisoNoSeDeshace`) y al quitar, el aviso ofrece «Deshacer»
   (`ContarEnvio.tsx:631`). O se quita la pregunta y queda el Deshacer (ley 7), o el texto deja de decir lo que no es.
3. **[Previo] «Cancelar» en «¿Qué llegó?» abierto desde la Lista** deja en la placa, no en la Lista: el ciego tuvo que tocar «Lista» otra vez.
4. **[Previo, ahora en el teléfono] Blancos chicos en «Tallas y colores»:** la × de cada talla mide 24 × 24 sin área de dedo (`recibir-mesa.css:541`) y está
   pegada a su nombre; − y + miden 36 × 36 (`PasoCantidad`, pieza compartida: el comentario de `campos-y-casillas.css` dice que crece a 44 px con el dedo, y
   medido no crece). «Más acciones de este envío», 34 × 34 sin área (`RecibirContando.tsx:439`).
5. **[Previo] «Crear o asociar»:** «asociar» no es de tienda; «Crear la prenda o elegir una que ya existe».
6. **[Nació con el commit, decisión de Felipe] Los avisos de la portada como botón con solo el número** (`recibir/page.tsx`): lo que significa («va a Tienda
   Trujillo, 6 de 12 ya en stock, desde hace 4 días») vive en `title` y `aria-label`, que en el teléfono no se ven. Se respeta lo que pidió Felipe; el toque
   lleva al envío, que lo dice. Solo se anota.
7. **[Previo] `text-taupe`** en «Sale ya; lo demás se sigue contando» (`LlevarAlStock.tsx:333`): la regla de los tres tonos pide `text-secundario`.

**Lo que el commit dejó bien (medido):** las tallas en tarjetas por color se leen a 375 px sin desplazarse de lado (la hoja mide lo que muestra, sin
desborde); «¿Pasó algo?» quedó en botones a su medida de 44 px; «Añadir foto» ya no lleva `capture` (`PlacaDelModelo.tsx:513-522`: cámara o galería; la cámara
no se pudo probar en el emulador); «Cambiar» y «Editar tallas» tienen área de 44 px aunque se vean de 21.

**Refutados al contrastar:** «Salió» con contraste 1,22 : 1 (el medidor sumó el fondo del círculo; a la vista es café sobre hueso, ≈ 5 : 1); «Cambiar» de 21 px,
«?» de 14 px y «←» de 34 px (todos tienen su `::before`/`::after` de 44 px, comprobado con `elementFromPoint`); los toques repetidos a «Lista» del ciego (coincidieron
con «Compiling…» del servidor de desarrollo: no verificable).

## Prueba ciega (2026-12-21, Sonnet, cuenta de Felipe en Tienda Lima, base local, 375 × 812)
Tarea en palabras de tienda: «a) di de qué talla y color son los 10 vestidos Sofía; b) el "Polo Mar" se llama "Polo Marea": corrígelo; c) venían 2 de un modelo
que la tienda ya vende: agrégalo y pon 2. No cierres la recepción».

| Medida | Resultado | ¿Pasa? |
|---|---|---|
| Lectura de 5 s | «la pantalla donde la tienda recibe una caja; sigue repartir las 10 por talla y color y luego Revisar y cerrar» | sí |
| Primer intento | a: sí · b: sí, con un toque perdido (tocó el nombre en la Lista) · c: no, retrocedió («Agregar lo que llegó» parecía solo para lo nuevo) | no |
| Pasos | ~30 toques y 2 desplazamientos para un mínimo de ~19 | no |
| Dudas | 7: «Algo no dice de quién es», «Llevar 10 al stock» al repartir, «Agregar lo que llegó», «Crear o asociar», «Reposición»/«Nuevo», dónde se cambia el nombre, «Cancelar» que cerró la Lista | — |
| Palabras no entendidas | «algo» (en el aviso), «Admin · queda a tu nombre»; interpretó bien «Reposición», «Nuevo», «Llevar al stock», «Faltan tallas» | no |
| Errores evitables | 3: el nombre en la Lista no edita; «Agregar lo que llegó» abre un formulario de prenda nueva; «Cancelar» la sacó de la Lista | no |

## Antes de decir «listo»
- **Concurrencia:** sin probar. `despacho_conteos` lleva `version` (sube con cada guardado), que apunta a control de versión, pero no se probó con dos cuentas.
- **Caída externa:** sin probar en esta pasada (base caída, red lenta al guardar el conteo).
- **Persona sin contexto:** la ciega (Sonnet) terminó las tres tareas con un retroceso y un toque perdido; colaboradora real: sin probar.

## Historial
| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-12-21 | `464252c42` (Recibir pensado para el teléfono) | 6,3 · ley 5: 5 · ley 1: 6 | 6 (375 px) | — (3 propuestos, esperan el OK) |
