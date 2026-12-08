# Formidable · Recibir ▸ «Llegó sin aviso»: Sin aviso, ¿Esta prenda ya existe?, Crear la prenda y Llevar al stock   (`/recibir`, `/recibir/envio/[id]`)

- **Fecha / SHA:** 2026-12-07 · `3b465ae13` + los cambios sin commit de la rama `claude/modulo-recibir-mercaderia-c0e6df` · **Dispositivo que manda:** escritorio (Recibir es de almacén); 375 px se adapta
- **Pregunta que debería resolver (1 frase):** «Llegó algo que nadie avisó: ¿ya lo tenemos, cómo lo creo y cómo lo pongo a la venta?» · **Protagonista:** la prenda
- **Veredicto en una línea:** «Alguien nuevo lo termina solo y a la primera (35 toques), pero pierde un clic cuando carga la galería y no entiende tres palabras.»
- **Antecedente:** [recibir-salida-anticipada](recibir-salida-anticipada.md) (2026-11-03): Crear la prenda y «Llevar al stock ahora», antes de esta rama.
- **Cómo se midió:** medidor de oficio (`medir-oficio.js`) solo sobre la hoja abierta, a 1440 × 900, 1024 × 768 y 375 × 812 (con puntero grueso); un vigía de saltos (posición de la hoja y del botón cada 30 a 50 ms) con la red frenada 1,5 s; una prueba ciega (Sonnet, navegador local, datos inventados) y un escéptico (Sonnet, solo código, medidas y base local) que revisó 20 hallazgos: 10 confirmados, 7 matizados, 2 refutados y 1 que no se pudo verificar. **Sin colaboradora real.**
- **Cómo se nombran los hallazgos:** F1 a F20 son los que revisó el escéptico; E1 a E3, los que él encontró: E1, se puede crear la prenda antes de ver la galería; E2, «Sin costo» en ámbar a quien no ve el dinero; E3, `text-taupe` en letra nueva.

## Notas (0–10)

| Eje | Nota | Evidencia |
|---|---|---|
| 1 Sin manual | 7 | [Observado] ciega: terminó a la primera, sin retroceder ni ayuda, en 35 toques; 8 dudas y 1 clic perdido (F1) · real: sin probar (tope 8) |
| 2 Una pregunta, una respuesta | 7 | [Medido] cada hoja tiene un solo botón negro · [Observado] dudó entre «Solo llevar» y «Llevar e imprimir», y entre «Bajar al piso» y «Seguir contando» |
| 3 Simplicidad profunda | 6 | [Observado] «3 de 3 Cuadra con lo contado» es un veredicto que entendió; pero «Re stock» da un veredicto equivocado sobre una prenda recién creada (F11) y «Algo no dice de quién es…» muestra el problema crudo (F12) |
| 4 Lenguaje de tienda | 5 | [Observado] no entendió «asociar», «acompañante» ni «Re stock»; adivinó «propuesta apagada» e ignoró «Sugerido S/ 56.90» |
| 5 Contenido primero | 7 | [Medido] «Llevar al stock» es una ficha con foto, costo y precio, y la galería muestra fotos; pero una prenda sin foto sale sobre arena y no sobre su color (F10) |
| 6 Lo difícil, a un toque | 6 | [Medido] el porqué del sugerido («Llega a tu objetivo de N %», `HojaPrenda.tsx:878`) y el de «+ acompañante» viven solo en un `title`: con el dedo no se ven; lo del proveedor está a la vista y no detrás del «?» (F12) |
| 7 Perdonar antes que preguntar | 8 | [Medido] solo se confirma lo que mueve stock («Llevar al stock») y lo que puede repetir una prenda («¿Esta prenda ya existe?»); nada optimista en costo ni stock |
| 8 Quitar antes de agregar | 6 | [Medido] «Todo listo.» al pie de dos hojas (F9), «Sin costo» en ámbar a quien no ve el dinero (E2), «Pedir otra vez a la IA» con la IA apagada (F14), un aviso de 24 palabras (F12) |
| 9 De punta a punta | 5 | [Medido] la galería no reserva su lugar mientras carga: el botón baja 306 px y se puede crear sin haberla visto (F1, E1); el título del paso 2 queda cortado (F3); el buscador de colores corta su texto (F4); «Sin aviso» no tiene salida a la vista (F8) |
| **Leyes (promedio)** | **6,3** | ninguna ley bajo 5 |
| **Oficio visual** | **7** | [Medido] 4 de 14 comprobaciones fallan: texto mínimo (13 px de lectura en «Todavía ninguno…», F19), alineación (la galería entra 2–3 px, F7), alturas de una fila en Crear (medida, fila sin identificar) y orden de la hoja (F8 y F3). Sin blocker: el contraste pasa en todo (0 fallas) y el foco se ve (2 px de tinta). |

## Los 3 cambios de mayor impacto

1. **La galería guarda su lugar y «Crear como nueva» la espera** (F1 y E1).
   - **Antes:** «¿Esta prenda ya existe?» abre sin nada debajo del buscador; cuando llegan las parecidas, la hoja crece de 253 a 571 px y «Crear como nueva» baja 306 px. La ciega tocó el botón justo cuando se movía y su clic no hizo nada. Y quien lo toca antes de que llegue la galería crea la prenda sin haber visto la que ya existía: la prenda repetida que este rediseño quería evitar.
   - **Después:** mientras busca, la galería dibuja cuatro tarjetas vacías del mismo alto; «Crear como nueva» dice «Buscando…» y espera la primera respuesta. Si la búsqueda falla, se enciende igual, para que una caída no frene la recepción.
   - **Ley:** 9 y 1. **Se verifica:** con la red frenada 1,5 s, el botón no se mueve (vigía de saltos) y no se puede tocar antes de ver la galería; se repite la ciega.
   - **Esfuerzo:** S. **Decide:** Felipe (presentación, y el botón cambia de comportamiento mientras busca).
2. **Las palabras que no se entendieron** (F11, F12 y F15).
   - **Antes:** «Re stock» junto a la prenda que se acaba de crear en este envío (`tipoDeParada` la llama reposición porque ya tiene su prenda); «Algo no dice de quién es. Cuenta igual: al cerrar eliges el proveedor de esa marca (pregúntale a Compras). Lo demás lo dice su marca.»; la píldora «Verde + acompañante».
   - **Después:** una prenda creada en este envío no lleva chip (es nueva); la que ya existía dice «Reposición». El aviso del proveedor queda en una línea («Algo no dice su proveedor: lo eliges al cerrar») y el resto va detrás del «?». Para «acompañante», una palabra de tienda que Felipe elija; esa pieza también es de Nuevo producto (ADR-0643).
   - **Ley:** 4 y 3. **Se verifica:** la ciega repetida no marca esas palabras.
   - **Esfuerzo:** M. Saber que la prenda nació en este envío pide un dato que hoy no se guarda (el escéptico no encontró ninguno en `despacho_conteos`); la salida más corta es comparar cuándo se creó la prenda con cuándo se abrió el envío. **Decide:** Felipe.
3. **Lo normal no se escribe en «Llevar al stock» y en «Precio»** (E2 y F14).
   - **Antes:** a quien no ve el dinero, en un envío sin aviso, la ficha le dice «Costo: Sin costo» en ámbar, una alarma que no puede resolver porque el costo llega con la factura (`LlevarAlStock.tsx:351`). Con la IA apagada (sin clave o sin cupo del mes), el precio dice «La propuesta está apagada. Ponlo tú.» y aun así ofrece «Pedir otra vez a la IA».
   - **Después:** sin permiso de dinero, la ficha no dibuja el costo. «Pedir otra vez» sale solo cuando reintentar sirve (la IA no respondió, se negó o respondió mal), y nunca sin clave ni sin cupo.
   - **Ley:** 8 y 3. **Se verifica:** con una cuenta de integrante (sin dinero) la ficha muestra solo el precio; sin `OPENAI_API_KEY` no aparece el botón de reintentar.
   - **Esfuerzo:** S. **Decide:** Felipe, con OK obligatorio porque toca cómo se muestra el costo.

## Lo que sobra (ley 8)
- «Todo listo.» al pie de «Sin aviso» y de «Llevar al stock»: el botón ya lo dice (Poco texto, punto 5). Se quita por regla: ver «Arreglos por regla».
- «Costo: Sin costo» en ámbar para quien no ve el dinero: es lo normal en un envío sin aviso (cambio 3).
- «Pedir otra vez a la IA» cuando la IA está apagada: no hay nada que reintentar (cambio 3).
- «Re stock» en una prenda creada en el mismo envío: dice lo contrario de lo que pasó (cambio 2).
- Las 24 palabras del aviso del proveedor: una línea basta, lo demás va detrás del «?» (cambio 2).

## Lo que no pediste y importa más
**El costo que se escribe al crear la prenda vive solo en ese navegador** (`localStorage`, `lib/recepcion-cierre-borrador.ts:8`). Si otra persona lleva la prenda al stock desde otro equipo, o se borra el navegador, la prenda entra sin costo (S/ 0): justo el problema que esta rama quería cerrar. La base ya tiene dónde guardarlo (`despacho_conteos.costos_prendas`, que «Llevar al stock» lee primero); escribirlo ahí al crear la prenda cambia una función de la base. Toca dinero: lo decide Felipe.

## Arreglos por regla (ya decididos por una regla del repo; se hacen sin esperar)
**Hechos y verificados el 2026-12-07** con Playwright, a 1440 en claro y en oscuro y a 375 en claro: los seis de abajo, y dos más que salieron en `/milimetro` (la flecha «Volver» de «Crear la prenda», que bajo 640 px se estiraba de borde a borde, y «Reparte las 1» con sus singulares). Las medidas están en `docs/milimetro/auditorias/2026-12-07-recibir-sin-aviso.md`. F19 cambia `ElegirColores`, que comparten siete hojas (Nuevo producto entre ellas): ahí también sube a 14 px. F3 y F4 siguen esperando el OK.

- **F8:** «Sin aviso» lleva «Cancelar» y «Empezar a contar» a la derecha, en `pie-acciones` (`unificar.md`, «Cancelar y el pie de una hoja» y «Las hojas»: una hoja que guarda tiene una salida a la vista). Hoy el botón queda a 29 px del borde izquierdo y a 345 del derecho.
- **F9:** `listo={null}` en «Sin aviso» (`LlegoSinAviso.tsx:295`) y en «Llevar al stock» (`:415` y `:698`).
- **F10:** `colorHex` en el `<SinFoto>` de «Llevar al stock» (ADR-0333).
- **F19:** «Todavía ninguno…» de 13 a 14 px (`unificar.md`, «La letra de lectura»).
- **F20:** el nombre del buscador para el lector dice «sin marca» con la misma frase de `deQue` (hoy arma «de Sin marca», `ElegirPrendaExistente.tsx:150`).
- **E3:** `text-taupe` → `text-secundario` en las dos líneas nuevas (`ElegirPrendaExistente.tsx:179`, `ImprimirEtiquetasPrecio.tsx:298`; ADR-0694: el café no es texto). Se ve igual: `tema.css` ya lo traducía.
- **Con el OK de Felipe, por ser defectos de piezas que comparte Nuevo producto:** F3 (el paso abre con el título a la vista: desplazar la hoja a su inicio en vez de llevar la fila de pasos al borde) y F4 (el texto del buscador de colores cabe en la hoja mediana).

## Lista aparte (no se ejecuta)
1. **F16** «Solo llevar» / «Llevar e imprimir»: la ciega dudó; es decisión de Felipe (2026-11-14, `LlevarAlStock.tsx:55`). Dato, no defecto.
2. **F13** «Crear o asociar»: la ciega no conocía «asociar» y lo dedujo bien. Felipe eligió ese botón en la maqueta (cara 2A). Si lo reabre, «Crear o buscar» evita el verbo.
3. **Alturas de una fila en los tres pasos de Crear:** el medidor marca una fila con controles de distinto alto en cada paso; falta identificar cuál (pieza de Nuevo producto).
4. **F7** la galería entra 2–3 px más que el buscador (`recibir-mesa.css:445`, `padding: 2px`). Antes de quitarlo hay que comprobar que el foco de la primera columna no se corte.
5. **F14 (resto):** con «Se acabó lo de este mes» (`tope`) reintentar tampoco sirve; entra en el cambio 3.
6. **«Bajar prendas al piso» con las líneas en 0:** es a propósito (se escanea lo que se baja, ADR-0237); abrir con la cantidad puesta sería una decisión de Felipe, en otro módulo.
7. **2–3 s de pantalla gris** tras varios botones: es el loader de guardado (ADR-0149) en local, con `next dev` compilando; medirlo en producción antes de tocar nada.
8. **Chrome y piezas del sistema** (no bajan la nota): el título de `<Modal>` corrido 1 px; F2, la hoja que se pinta arriba un cuadro antes de centrarse (`Modal.tsx` + `HojasAlCentro.tsx`), sin verificar.

### Lo que el escéptico refutó o achicó
| Hallazgo | Veredicto | Razón |
|---|---|---|
| F6 buscador y campo de 42 px a 375 | REFUTADO | Los 42 px son del `<input>` de adentro; su caja mide 44 con puntero grueso (`tacto.css:11-27`) |
| F17 «Bajar al piso» en 0 | REFUTADO | A propósito: las líneas entran «por escanear» (ADR-0237) |
| F5 blancos de 19,5 a 22,8 px con mouse | MATIZADO, casi refutado | Cumplen la excepción de espaciado de WCAG 2.5.8 (16 px entre ellos); con el dedo, `tacto.css` los lleva a 44 |
| F18 seis tamaños de letra | MATIZADO | Son los escalones de la escala de ADR-0691 y el título de la hoja; el umbral de 4 es opinión del método |
| F2 la hoja salta al centro | NO VERIFICABLE | Las actualizaciones de React son síncronas; el muestreo pudo leer la animación de entrada. Hace falta un video |
| F13, F15, F16 | MATIZADO | Decisiones de Felipe o piezas de Nuevo producto: dato de vocabulario, no defecto |

## Prueba ciega

| Pregunta | Resultado |
|---|---|
| Lectura de 5 s | Correcta: «la pantalla donde se anotan las cajas y paquetes que llegan a la tienda… lo siguiente es tocar ese botón [Sin aviso]» |
| Primer intento | Sí, sin retroceder ni pedir ayuda; un clic perdido en «Crear como nueva» |
| Pasos | 35 toques o clics y 3 escrituras sin clic: Sin aviso → Empezar a contar → Agregar lo que llegó → categoría y nombre → 3 → Crear o asociar → Crear como nueva (2 veces) → Seguir → S, M, «verde» → Seguir → costo 30 y precio 79.90 → Crear y contar → Repartir (S 1, M 2) → Llevar 3 al stock → Solo llevar → Bajar al piso → +, +, + → Confirmar |
| Dudas (textuales) | «Crear o asociar»: «no sabía qué era "asociar"» · las 3 prendas de la galería: «no estaba segura de si… eran la mía» · «LA MARCA… Déjala vacía si no tiene»: «no estaba segura de que eso fuera correcto» · «Algo no dice de quién es…»: «no entendí qué me tocaba hacer» · «Solo llevar» / «Llevar e imprimir»: «dudé cuál elegir» · «Bajar al piso» / «Seguir contando»: dudó · «Bajar prendas al piso»: «no sabía que tenía que tocar "+" a mano» · la lista de colores siguió abierta: «dudé si ya estaba elegido el color» |
| Palabras no entendidas | «asociar», «acompañante», «Re stock»; a medias: «propuesta apagada», «Sugerido S/ 56.90»; bien leídas: «Faltan tallas», «Repartir tallas y colores», «almacén» frente a «piso» |
| Errores evitables | El primer clic en «Crear como nueva» no hizo nada (la hoja creció al llegar la galería) · 2–3 s de pantalla gris tras «Empezar a contar», «Agregar y contar», «Seguir» y «Llevar 3 al stock» · en «Bajar prendas al piso» sumó a mano |
| ¿Terminó? | Sí: «Se bajaron 3 prendas al piso de Tienda Lima». No comprobó que el envío siguiera abierto ni que las blusas se vean en Vender |

## Antes de decir «listo»
- **Concurrencia:** sin probar. Dos personas que crean la misma prenda sin aviso desde dos equipos pueden repetirla: la galería solo muestra lo creado antes de abrirse. Lo ataca `/chaos`, en la familia de concurrencia.
- **Caída externa:** si la base no responde, el ERP manda a `/sin-base` (ADR-0450). Si la IA del precio no responde o no tiene clave, se escribe el precio a mano [Observado: en local, sin `OPENAI_API_KEY`]. Si la búsqueda de la galería falla, hoy no se dibuja nada y se puede crear igual; el cambio 1 lo deja así a propósito.
- **Persona sin contexto:** la ciega lo respondió: terminó a la primera, con 8 dudas. Colaboradora real: sin probar.

## Historial
| Fecha | SHA | Leyes | Oficio | Cambios cerrados |
|---|---|---|---|---|
| 2026-12-07 | `3b465ae13` + rama sin commit | 6,3 | 7 | Arreglos por regla F8, F9, F10, F19, F20 y E3, hechos y verificados (las notas son de antes); los 3 cambios, F3 y F4 esperan el OK de Felipe |
