# Ficha al milímetro: «Prendas con falla» del Taller (aviso, hoja y confirmación)

## 2026-12-07 · diseñar (ADR-0734, parte 3d)

**Qué es.** Cuando una tienda devuelve una prenda por falla, la prenda entra a la cuarentena del Taller. No sale de ahí hasta que alguien de
Producción decide, prenda por prenda:
- «Se arregló»: vuelve al stock del Taller.
- «Dar de baja»: sale como pérdida del Taller.

Ninguna de las dos se deshace (`fallas_del_taller_inmutable`; ADR-0734, decisión 41 y «Lo que no hace la 3d»). La pieza tiene tres partes:
- **El aviso**, bajo `<EncabezadoPagina>` en Producción ▸ Órdenes. Solo aparece si hay alguna prenda por decidir.
- **La hoja «Prendas con falla»**, con una fila por prenda y sus dos botones.
- **La confirmación de cada prenda**, apilada sobre la hoja.

**Para quién.** Integrantes del Taller, que la usan desde el teléfono y sin conocer el sistema: se diseña a 375 px primero y se revisa a 1440.
Solo llega quien está parado en el Taller, líder incluido (`page.tsx:44-45`). Quien ve la lista también la puede resolver, porque
`fn_produccion_puede_leer` y `fn_produccion_exigir_operar` piden lo mismo (`20261014154000_produccion_fases_y_tela_de_la_orden.sql:306-325`).
Por eso no hay un estado de «solo mirar».

**Cómo se midió (Medido).**
- Primera pasada, antes del borrador: se clonó el `<Aviso>` real en la pantalla y se armaron filas de prueba dentro de una hoja real.
- Segunda pasada, sobre el borrador `components/fallas-del-taller/FallasDelTaller.tsx`, con 3 prendas en la base local. Se midió a 1440 y a
  375 px (puntero táctil), en claro y en oscuro, con el movimiento quieto, que es el de fábrica de este aparato.
- Se abrieron las dos confirmaciones y se cancelaron. No se guardó nada: las 3 prendas siguen pendientes.

### Árbol: ninguna pieza nueva

| Parte | Pieza del repo | Rama |
|---|---|---|
| El aviso | `<Aviso tono="atencion" titulo accion>` (`components/ui/Aviso.tsx:48`) con «Revisar» `<Boton peso="fantasma">` | decidida 2026-10-08 (familia `aviso`) |
| Si no se pudo leer | `<Aviso tono="error" chico>` con el texto de `tolerar` adentro, como `ClientasPanel.tsx:198` | decidida (familia `aviso`) |
| La hoja | `<Modal conCerrar tamano="mediana">`: solo lista y abre; la × es su única salida | decidida 2026-10-14 (familia `modal`) |
| La prenda | `<MiniaturaPrenda tamano="md">` con `colorHex` y `categoriaDe` (`PrendaCelda.tsx:40`) | regla «La prenda sin foto» (ADR-0333) |
| El nombre | `prendaDicha` («Blusa Emma, negro, talla M», `lib/lista-dicha.ts:24`) | ADR-0716, fila 7 |
| Lo que anotó la tienda | `textoDeLoQueTiene(tipo, nota)` (`danadas-reglas.ts:543`), con paréntesis en vez de «·» (P4) | ADR-0716, fila 5 |
| De dónde volvió y cuál es de su caja | `<LineaDeDatos>` (`MapPin` «Volvió de», `Package` «En su caja»; lo vacío no se dibuja) | decidida 2026-11-27 |
| Los dos botones de la fila | `<Boton peso="primario">` «Se arregló» primero, y `<Boton peso="peligro">` «Dar de baja» | «Lo peligroso»; el orden, ADR-0640 (`ResolverDanadosModal.tsx:822`) |
| Separar las filas | `divide-y divide-sand`: una raya, sin placa por fila | `/espacio` y `/color` (ver Color) |
| La confirmación | `<Modal focoEnLaHoja>` angosta con `pie-hoja-fijo` > `pie-acciones`; en la baja, `<AvisoNoSeDeshace />` sobre los botones | «Lo peligroso» (2026-10-07); ADR-0734, decisión 41 |
| La nota | `CampoTexto` «Nota (opcional)», `maxLength={200}`, sin ejemplo | «Campos y combos de una hoja» |
| Quién lo anota | `<ComboResponsable compacto>` dentro de `<CampoGuiado id="quien">`; se elige una vez por visita | ADR-0161, ADR-0162, ADR-0718 |
| Lo que falta | `useGuiaCampos` + `<CampoGuiado>` + `<Boton confirma={guia}>`; `<PieGuia>` solo mientras falte algo | ADR-0284, ADR-0611 (mejora 4); `FichaColaborador.tsx:127` |
| Mientras guarda | `<Boton cargando textoCargando>` y el loader único | `accion.guardar`, ADR-0149 |
| Error al guardar | `<Aviso tono="error">` dentro de la confirmación, sobre los botones | familia `aviso`; patrón 7 de `/textos` |
| Éxito | `avisar.exito(titulo, { detalle })` | ADR-0146, ADR-0149 |

Ningún color, letra, esquina ni movimiento es propio: todo lo traen las piezas.

### Texto (de `/textos`): cada texto, literal

Lo que no está marcado como cambio ya está así en el borrador.

| Parte | Texto | Regla |
|---|---|---|
| Aviso, título | «3 prendas volvieron con falla»; con una, «1 prenda volvió con falla» (`tituloDeLasFallas`) | un hecho concreto, que sigue siendo cierto días después |
| Aviso, detalle | **Cambio:** «No salen del Taller hasta revisarlas.»; con una, «No sale del Taller hasta revisarla.». Hoy dice «No salen del Taller hasta que digas qué pasó.» | «Poco texto», punto 1: 8 palabras como máximo, y hoy son 9. «Qué pasó» no dice qué se decide; «revisarlas» repite el botón. La decisión 41 cita el texto de hoy: se corrige ahí también |
| Aviso, acción | «Revisar» | patrón 1: el aviso ya dice qué |
| Aviso, si no se leyó | «No se pudo cargar la lista de prendas con falla. Lo demás de esta pantalla sí está al día.» (`tolerar`). **Cambio:** va como texto de un `<Aviso tono="error" chico>`; hoy son 19 palabras como título, en negrita | familia `aviso`; `ClientasPanel.tsx:198` |
| Hoja, título | «Prendas con falla» | decisión 41; es una lista, no una acción |
| Hoja, subtítulo | **Cambio:** ninguno. Hoy repite el título del aviso, y la lista ya muestra cuántas son | «Poco texto», puntos 4 y 5 |
| Fila | «Blusa Emma, negro, talla M»; «Descosido (costura abierta en la manga)»; «Tienda Lima»; «1 de 2», solo si la caja trajo más de una | ADR-0716 |
| Fila, botones | «Se arregló» y «Dar de baja» | las palabras de la base (`se_arreglo`, `de_baja`) y de Dañadas (ADR-0640) |
| Hoja vacía, tras resolver la última | «Listo: no queda ninguna por decidir.». La hoja queda abierta hasta su ×, para no desaparecer bajo el dedo | `<Vacio tamano="chico">`; decisión 41 |
| Confirmación de la baja | **Cambio:** título «¿Dar de baja esta prenda?» (hoy, «Dar de baja»); subtítulo «Blusa Emma, negro, talla M»; bajada «Sale del stock como pérdida del Taller.» (hoy, «Sale del Taller como pérdida, a lo que le costó.») | patrón 10: el título pregunta y la bajada dice la consecuencia en 7 palabras, sin «a lo que le costó» |
| Confirmación del arreglo | **Cambio:** título «¿Se arregló esta prenda?»; bajada «Vuelve al stock y ya se puede enviar.» (hoy, «Vuelve a su almacén y ya se puede enviar.») | el Taller no tiene almacén (ADR-0734, decisión 35); la base dice «vuelve a su stock» |
| Confirmación, campo | «Nota (opcional)», sin ejemplo | así lo escribe el repo (el patrón 4 dice «· opcional»: ver P3); sin ejemplo, `/sugerir` no tiene nada que seguir |
| Confirmación, aviso | «No se puede deshacer» (`<AvisoNoSeDeshace />`), solo en la baja | decisión 41: «Se arregló» tampoco se deshace, pero la prenda sigue en el Taller y, si la falla vuelve, la tienda la devuelve |
| Confirmación, botones | Baja: «Cancelar» y «Dar de baja» (mientras guarda, «Dando de baja…»). **Cambio** en el arreglo: «Cancelar» y «Se arregló» (mientras guarda, «Guardando…»); hoy dice «Sí, se arregló» | patrón 10 y `textos/referencia/patrones.md:21`: el botón dice lo que pasa, nunca «Sí» |
| Éxito de la baja | **Cambio:** «Prenda dada de baja», con el detalle «Blusa Emma, negro, talla M». Hoy dice «Se dio de baja» | patrón 8: «<cosa> <participio>» |
| Éxito del arreglo | **Cambio:** «Prenda arreglada», con el detalle «Blusa Emma, negro, talla M». Hoy dice «Volvió al almacén del Taller» | patrón 8; sin «almacén» |
| Error al guardar | Va en la confirmación (ver Estados). Con corte de red: «Se cortó la conexión mientras se intentaba dar de baja la prenda: no podemos confirmar si llegó a guardarse. Antes de volver a intentarlo, revisa si ya aparece registrado.». En la del arreglo dice «anotar el arreglo». **Cambio:** hoy las dos dicen «anotar qué pasó con la prenda» | `traducirError` (`error-escritura.ts:844`), con un contexto por desenlace |
| Ya la resolvió otra persona | «Esta prenda ya se resolvió: se dio de baja.» (o «se arregló.») | mensaje de la base (`20261207171000_cuarentena_del_taller.sql:384`), sin «Recarga la pantalla.» (cambio 12) |
| Falta quién | Bajo el combo: «Elige quién anota esto.» (`camposDeResolver`) | guía de foco |

### Espacio (de `/espacio`)

| Medida | 1440 px | 375 px (táctil) | De dónde sale |
|---|---|---|---|
| Aviso | 1108 × 70; título y detalle en 1 línea cada uno | 343 × 110; título y detalle en 2 líneas cada uno, con una columna de texto de 171 px | Medido. De la pieza: padding 12 16 12 12, radio 14 (`--radius-campo`) e ícono de 36 (`notas-avisos-combos.css:37-52`) |
| «Revisar» | 82 × 40 | 82 × 44 | Medido; 44 con el dedo (`tacto.css`) |
| Aire del aviso | 24 px bajo la cabecera y 24 sobre el camino de cifras | igual (`space-y-6`) | Medido a 1440 |
| Hoja | 576 × 454, padding 28, radio 32 | 375 × 588 desde abajo (borde de arriba en y = 225), padding 24, radio 26 26 0 0, × de 44 × 44 | Medido; `mediana` y `rounded-hoja`, 26 al flotar en el celular (ADR-0698) |
| Fila | 518 × 99 (122 si el nombre se parte), padding 14 0. Los botones al lado dejan de 204 a 221 px al texto | 325 × 154; columna de texto de 233 px, con el nombre más largo en 1 línea; botones en mitades de 159 × 44, con 8 px entre ellas | Medido |
| Miniatura | 44 × 44, radio 10 | igual | Medido; `md` (`PrendaCelda.tsx:51`) |
| Confirmación | 448 × 427 (angosta); botones de 40 px de alto | 375 × 506 desde abajo, sin scroll (504/504); pie fijo de 139 px; botones en mitades de 159 × 44 | Medido |

**Cambios de espacio, con su porqué:**
1. **A 1440, los botones bajan bajo el texto** (`FallasDelTaller.tsx:107`: se quitan `sm:flex-row sm:items-center sm:gap-4`).
   - Hoy, con los botones al lado, el texto queda en 204 a 221 px y «Blusa Valentina, rosado, talla S» se parte en 2 líneas (Medido).
   - Debajo, el texto tiene 462 px (518 − 44 − 12) y el nombre cabe en una.
   - Los botones van a su ancho natural (`sm:flex-none`, como hoy), alineados con el texto (`sm:pl-14`: 56 px, la miniatura más su separación),
     y «Se arregló» va primero.
   - Es la misma fila del celular, así que hay un caso menos. La fila crece unos 50 px (estimado, sin medir) y la hoja corre por dentro, como
     en el teléfono.
2. **Los paddings entran en la escala de 4:**
   - `py-3.5` (14 px, `:107`) pasa a `py-3`, como la fila hermana de Dañadas (`ResolverDanadosModal.tsx:757`).
   - `mt-3.5` (`:197`) pasa a `mt-4`.
3. **El aviso de fallas se esconde mientras «Nueva orden» está abierta**, como el aviso del borrador (`OrdenesLista.tsx:379` y `:382`).
   - Abierto, empuja el formulario hacia abajo justo cuando la persona está en otra cosa.
   - Los dos avisos van juntos, a 12 px (`space-y-3`), y no a 24 px como si fueran dos secciones.
4. **Sin placa por fila.** El borrador ya usa una raya, y está bien:
   - En la primera pasada, una fila con `vd-placa` dejaba a 375 px 229 px al texto y mitades de 141 px a los botones. Con raya son 233 y 159
     (Medido).
   - En oscuro, sobre la placa, «Dar de baja» quedaba no concluyente (ver Color).

### Tipografía (de `/tipografia`)

| Texto | Tamaño y peso | Pieza |
|---|---|---|
| Título y detalle del aviso | 14/600 y 14/400 | la pieza `<Aviso>` |
| «Revisar» | 13/500 | la acción de un aviso (Medido) |
| Título de la hoja | serif de 27 px (25 en el celular) | `hoja.css:48-50` |
| Nombre de la prenda | 16/600 con interlineado de 24; a 375, el más largo cabe en 1 línea | `text-sm font-semibold` (Medido) |
| Lo que anotó la tienda | **Cambio:** 14 en `text-tinta`; hoy es 14 en `text-secundario` (`:112`) | es el dato del que depende la decisión: va en el tono del dato (ADR-0694), sin salir del escalón del detalle de una fila |
| Datos de la fila y «1 de 2» | 14 en `text-secundario` | `<LineaDeDatos>` |
| Botones | 14, letra normal | «Botones»: en hojas y filas, 14 px (ADR-0691) |
| Campo «Nota» | 16 en el celular, para que el iPhone no haga zoom; 14 en escritorio | Medido |

El nombre se queda en 16. `letra.md` pide 18 para el título de una fila, pero `unificar.md` («La letra de lectura») pide 16. Con 16 el nombre
cabe en 1 línea a 375 (Medido). Ver P2.

### Color (de `/color`)

- **Medido con `medir.js`:**
  - En claro, ningún texto falla: 51 de la pantalla con el aviso a 1440, 19 de la hoja, 9 de la confirmación de la baja y 8 de la del arreglo.
  - En oscuro, medido tras esperar 2,5 s, ninguno de los 19 textos de la hoja falla.
  - El único que falla no es de esta pieza. En la confirmación a 375, el chip de `ComboResponsable` («… · queda a tu nombre», 13 px) da de
    3.44 a 4.34:1 en oscuro; en claro, de 3.0 a 5.25 (no concluyente).
- **Del aviso (primera pasada, la misma pieza):** título de 6.44 a 6.51:1 y detalle de 7.9:1. El texto de «Revisar» da de 6.6 a 7.0:1, y su
  borde `borde-control`, de 3.54 a 3.58:1 (WCAG 1.4.11).
- **Rojo:** no hay ninguna pieza en `--color-rojo` a la vista. «Dar de baja» va en `rojo-profundo`, y `<AvisoNoSeDeshace />` no gasta el
  presupuesto de rojo (2 como máximo).
- **Por qué no lleva placa por fila:** en oscuro, sobre una `vd-placa` dentro de la hoja, «Dar de baja» medía de 4.08 a 5.36:1 (no
  concluyente). Con raya, pasa. `vidrio-contraste.test.ts` no prueba la placa sobre la hoja (P7).
- **APCA (solo informa):** en oscuro, «No se puede deshacer» da Lc −49 y la etiqueta «Nota (opcional)», Lc −50.

### Estados (de `/milimetro`)

| Estado | El aviso | La fila (hoja) | La confirmación | Cómo se mide |
|---|---|---|---|---|
| default | Ámbar con su ícono, título, una línea y «Revisar» | Miniatura, nombre, lo que anotó la tienda, datos y dos botones | Pregunta, prenda, consecuencia, nota, quién, Cancelar y el botón negro; en la baja, además, «No se puede deshacer» | `medir.js`, arriba |
| hover | El de `btn-secundario`, solo dentro de `@media (hover: hover)` | El de cada botón; el negro pasa a rojo profundo | igual | `hover-con-mouse.test.ts` |
| focus-visible | El anillo de la pieza | Al abrir, el foco va a la × (Medido a 1440 y a 375). **Cambio:** cada botón lleva `aria-describedby` con el id del nombre de su prenda | Al abrir, el foco va a la hoja y no a la nota (`focoEnLaHoja`), así el teclado del teléfono no tapa los botones (Medido). **Cambio:** al cancelar, el foco caía a `<body>` (Medido). Debe volver al botón que la abrió (`alCerrarEnfocar`) o, si se resolvió, ir al primer botón de la fila siguiente o a la hoja | `medir.js { foco: true }`, abriendo con el teclado |
| active | `scale: 0.97` y la onda (`.mov-boton`, `globals.css:1799`) | igual | igual | a ojo |
| selected | No aplica: nada queda elegido | No aplica | No aplica | — |
| disabled | No aplica | No aplica: abrir nunca se apaga | El negro no se apaga por lo que falta (`confirma={guia}`): sin quién, el combo dice su error y toma el foco. Solo se apaga mientras guarda | `boton-confirma.test.ts` |
| loading | — | — | «Dando de baja…» o «Guardando…» con su hilo y sin cambiar de ancho, más el loader. La hoja no se cierra mientras guarda (`bloqueado`) | `/chaos` (doble toque) |
| error | Si no se leyó, el aviso de `tolerar` en su lugar: nunca un silencio que parezca «no volvió ninguna». Sin la función en la base (PGRST202), calla a propósito (decisión 41; ver abajo) | — | **Cambio:** el error va en un `<Aviso tono="error">` dentro de la hoja, sobre los botones, y se queda hasta que se cierra; la nota escrita se conserva. Hoy es `avisar.error` (`:177`): sale en la esquina, lejos de los botones, y se va a los 8 s (`avisos-reglas.ts:15`) | `medir.js`, errores |
| error: ya resuelta | — | La fila sale al releer | La hoja se cierra, sale `avisar.aviso` con el mensaje de la base y la lista se relee (`trasElError` → «releer») | `/chaos` (dos personas) |
| error: corte de red | — | — | El aviso en la hoja; `<RefrescoTrasCorte />` rehace la pantalla cuando la base vuelve. **Cambio:** la marca de intento sigue a la nota (abajo) | `/chaos` (red) |
| read-only | No aplica: quien ve la lista la puede resolver | No aplica | No aplica | `page.tsx:44-45` |
| vacío | Sin prendas, no hay aviso | Tras la última: «Listo: no queda ninguna por decidir.» | — | — |
| quieto | Aparece sin bajar 4 px | La hoja aparece sin subir | Igual; solo sigue el hilo de «Guardando…» (`data-senal`) | `data-movimiento="quieto"` (de fábrica) |

**La marca de intento sigue a la nota** (cambio en `FallasDelTaller.tsx:161`). Hoy hay una marca por cada vez que se abre la confirmación.
- **El problema:** la red se corta, la persona corrige la nota y vuelve a tocar. La base compara la huella (prenda, desenlace y nota) y
  responde `token_reusado`: «Lo que mandas ahora no es lo que se mandó la primera vez…» (`20261013200000_token_sigue_al_contenido_parte1.sql:84`).
  Nadie del Taller entiende esa frase.
- **La regla es una sola:** misma nota, misma marca; nota distinta, marca nueva.
  - Con la misma nota, la base responde lo mismo que la primera vez (decisión 40).
  - Con otra nota, si el primer intento sí llegó, el segundo recibe «ya se resolvió» y la lista se relee.

**El silencio de PGRST202 (Observado en local el 7 de diciembre).** Si la base no conoce `fn_fallas_del_taller`, `getFallasDelTaller` devuelve
«ninguna» (`lib/fallas-del-taller.ts:19`).
- Es a propósito: la web puede salir antes que el SQL, y sin la 3d no hay cuarentena (decisión 41).
- Pero en local la 3d estaba aplicada y PostgREST no había recargado su lista de funciones. La pantalla calló 3 prendas retenidas, sin error.
- Al pegar la 3d en producción, se corre `notify pgrst, 'reload schema';` y se mira que el aviso salga.

**Con el doble toque y con la base caída.**
- El doble toque lo frenan cuatro cosas: la confirmación manda un solo pedido aunque la toquen dos veces en el mismo instante, el botón se
  apaga mientras guarda, el loader tapa la pantalla y la base mira la marca de intento con la prenda ya tomada (decisión 40).
- Si la base no responde al leer, sale el aviso de `tolerar` y las órdenes se ven igual.
- Si no responde al guardar, la hoja lo dice y no promete nada.
- `/chaos` lo probó el 2026-12-07 (semilla 734). Dos toques en el mismo instante mandaban dos pedidos, y el segundo decía «ya se resolvió»
  junto al éxito. Ese día se arregló: la confirmación manda uno solo, y el mismo intento que llega dos veces recibe lo hecho.

### Movimiento (de `/movimiento`)

- **Aviso:** entra bajando 4 px en 280 ms (`notas-avisos-combos.css:46`, `vacio-aviso-buscador.css:234`). El de error destella una vez en
  900 ms (`notas-avisos-combos.css:48-49`).
- **Hoja y confirmación:** el `<Modal>` de siempre (ADR-0136).
  - En escritorio, el velo y la hoja que sube 18 px, con su contenido en cascada.
  - En el celular, la hoja llega desde el borde en 460 ms, se va en 300, se baja con el dedo y aleja lo de atrás (`docs/unificar/hoja-movil.md`).
  - La confirmación se apila sobre la hoja, y «atrás» cierra la de arriba (`useAtrasCierraLaHoja`).
- **Botones:** `.mov-boton`.
- **La fila resuelta** sale de la lista sin animación propia: la salida de la confirmación cubre ese momento, y el aviso de éxito llega
  después del loader. No se agrega movimiento.
- **Quieto (de fábrica, ADR-0625):** nada se desplaza; solo siguen el hilo de «Guardando…» y el loader.
- **Sin medir:** si la confirmación apilada también entra quieta en el modo quieto.

### Gráfico

No aplica.

### Accesibilidad

- **1.4.3 y 1.4.11, contraste:** Medido; ver Color.
- **2.4.3, orden del foco:** al abrir la hoja va a la ×, y al abrir la confirmación va a la hoja (Medido). Al cancelar se pierde (cambio de
  arriba).
- **2.4.6 y 1.3.1, botones con nombre:** el lector de pantalla dice «Se arregló» tres veces sin decir de qué prenda. La solución es un
  `aria-describedby` hacia el nombre, sin cambiar la palabra que se ve (2.5.3).
- **2.5.8, tamaño:** con el dedo, «Revisar» mide 82 × 44, las mitades 159 × 44 y la × 44 × 44 (Medido).
- **1.4.10, sin desborde a 375:** la confirmación cabe sin scroll (504/504, Medido).
- **3.3.1, errores:** el error de una hoja que sigue abierta va dentro de ella, junto a lo que lo causó; el aviso de esquina se va a los 8 s
  (cambio de arriba). Si falta quién, el error va bajo el combo (`confirma`).
- **4.1.3, mensajes de estado:** los avisos de éxito son `role=status`. El error de la hoja, `<Aviso tono="error">`, es `role=alert`.

### La nota y la guía de foco

- **La nota es opcional en los dos desenlaces**, como dice la decisión 39.
  - DESCARTÉ pedirla en la baja. Lo que tiene la prenda ya lo dijo la tienda (tipo y nota), y una línea obligatoria escrita en el celular,
    sin formación, se llena con «.» o con «x».
  - SE ROMPE SI la tienda marcó «Otro» sin nota (`textoDeLoQueTiene` devuelve vacío): la baja queda sin ningún porqué escrito.
- **La guía de foco:** la hoja de la lista no tiene campos. La confirmación la lleva, y el único campo que cuenta es quién lo anota; la nota
  nunca cuenta como «falta».
  - Piezas: `useGuiaCampos` + `<CampoGuiado id="quien">` + `<Boton confirma={guia}>`, y `<PieGuia>` solo mientras falte algo
    (`{(guia.faltan.length > 0 || !guia.puedeConfirmar) && <PieGuia guia={guia} conFrase />}`).
  - Sigue declarada `aplicada`.
  - DESCARTÉ declararla `no-aplica` como Anular la orden (`guia-de-foco-pantallas.ts:434`). Quien entra con una cuenta compartida no trae a
    nadie puesto, y la guía es lo que le dice que falta y lo lleva al combo.
  - SE ROMPE SI dos integrantes se pasan el mismo celular a mitad de la visita. Quién lo anota se elige una vez por visita, así que lo que
    resuelve la segunda queda a nombre de la primera. El combo compacto lo muestra en cada confirmación, pero nada más lo frena.

### Lo que cambiaría del borrador (de más a menos grave)

Cada uno tiene su porqué en la sección de arriba; aquí van en orden y con su línea:
1. **El error de la escritura va dentro de la confirmación** (`:177`), en un `<Aviso tono="error">` sobre los botones. Solo «ya se resolvió»
   cierra la hoja y relee la lista. En la esquina, el error se va a los 8 s, lejos de lo que la persona tiene que decidir.
2. **«almacén» pasa a «stock»** (`:185`, `:203`). El Taller no tiene almacén (decisión 35), y quien lo busque no lo va a encontrar.
3. **La marca de intento sigue a la nota** (`:161`).
4. **El foco vuelve al botón que abrió la confirmación** (`alCerrarEnfocar`), y cada botón de la fila dice de qué prenda es
   (`aria-describedby`, `:122-127`).
5. **Lo que anotó la tienda lleva su tipo y va en tinta** (`:112`). La base devuelve `tipo_dano`, pero `leerFallas` no lo lee
   (`fallas-del-taller-reglas.ts:65-101`), y el tipo es el dato que dirá dónde falla el Taller.
6. **`<PieGuia>` solo mientras falte algo** (`:208`). Con quién ya puesto, hoy dice «Todo listo.» en verde, y en la baja lo dice justo
   encima de «No se puede deshacer» (Medido). Lo normal no se escribe.
7. **La confirmación pregunta, y su botón no dice «Sí»** (`:194`, `:224`). Las bajadas quedan en 7 palabras (`:203`).
8. **A 1440, los botones bajan bajo el texto** (`:107`), y el padding entra en la escala de 4 (`:107`, `:197`).
9. **Menos texto a la vista:**
   - el detalle del aviso, en 6 palabras (`:65`);
   - la hoja, sin subtítulo (`:99`);
   - la falla al leer, como texto de un `<Aviso tono="error" chico>` (`:48`).
10. **El aviso de fallas se esconde con «Nueva orden» abierta** y va a 12 px del aviso del borrador (`OrdenesLista.tsx:379`).
11. **`confirmarAntesDeRepetir: true` sobra** (`:177`): ya es el comportamiento de siempre (`error-escritura.ts:829`).
12. **Las frases de la base no piden recargar.** «Recarga la pantalla.» sobra en `falla_del_taller_no_existe` y en
    `falla_del_taller_ya_resuelta` (`20261207171000_cuarentena_del_taller.sql:360` y `:384`), porque la lista se relee sola. Se cambia antes
    de pegar la migración, junto con su prueba (`scripts/pruebas/cuarentena_del_taller.mjs`) y con la decisión 40, que cita la frase.
    Hecho el 2026-12-07, con el arreglo de la decisión 40.

### Lo que se queda del borrador

- La raya entre filas, sin placa, y los botones en mitades a 375.
- «Se arregló» primero y en negro, como en Dañadas (ADR-0640, Felipe: «que sea más notable y accesible»).
- El foco: va a la × al abrir la lista y a la hoja al abrir la confirmación (`focoEnLaHoja`). La nota no se enfoca sola y mide 16 px en el
  celular.
- Una sola forma de confirmación para los dos desenlaces. «Se arregló» también se confirma, así que nadie manda al stock una prenda sin
  arreglar de un solo toque.
- Quién lo anota se elige una vez por visita.
- La hoja no se cierra mientras guarda (`bloqueado`), y la hoja vacía no desaparece bajo el dedo.
- «No se puede deshacer», solo en la baja (decisión 41).
- La guía, declarada `aplicada` en `lib/guia-de-foco-pantallas.ts`.

### Hallazgos de paso (no son de esta pieza)

- **`ComboResponsable compacto`:** su chip («… · queda a tu nombre», 13 px) no llega a 4.5:1 en oscuro dentro de una hoja apilada (de 3.44 a
  4.34). Además, separa con «·».
- **«Ver todo el historial», de la hoja de Actividad:** da 4.2:1 en oscuro (13 px/600; Medido en la primera pasada).

### Cómo se mide

- **En el navegador:** `medir.js` de `/color`, a 1440 y a 375 px, con puntero táctil, en claro y en oscuro.
  - **Tras cambiar de tema, se esperan 2,5 s antes de medir.** Justo después del cambio, el botón negro todavía tiene la letra del claro, crema
    sobre crema, y da un 1:1 falso. A los 0,7 s el medidor seguía dando 1:1; a los 2,5 s ya era rgb(28,26,23) sobre crema y pasaba (Medido).
  - **El foco de la × se mide abriendo con el teclado.** Si se abre con el mouse, `:focus-visible` no se enciende y el medidor dice «sin
    outline».
- **Candados:** `guia-de-foco`, `boton-confirma`, `unificar`, `letra-suelta`, `esquina-suelta`, `tema-colores`, `tema-tokens`, `hojas-atras`,
  `hojas-escape`, `relleno-silencioso`, `antes-de-declarar` y `guias` (las anclas `prod-ordenes.fallas*` ya están).
- **Antes de terminar:**
  - `tema:auditar`, con la hoja y la confirmación como escenarios (`tema/escenarios/registro.mjs`).
  - `tacto:medir`, `/focus` y `/guia`.
  - `/chaos`: doble toque, dos personas sobre la misma prenda, corte de red con la nota cambiada, y 375 px.
- **Al pegar la 3d en producción:** `notify pgrst, 'reload schema';` y mirar que el aviso salga (ver «El silencio de PGRST202»).

### Fuentes

- **[Norma]:** WCAG 2.2, criterios 1.3.1, 1.4.3, 1.4.10, 1.4.11, 2.4.3, 2.4.6, 2.5.3, 2.5.8, 3.3.1 y 4.1.3.
- **[Práctica]:**
  - NN/g 2018: confirmar solo lo grave, y que el botón diga lo que pasa (patrón 10 de `/textos`).
  - Carbon: un aviso ocupa dos renglones como máximo (`/textos`, D.3).
- **Reglas del repo:** ADR-0136, 0149, 0284, 0333, 0358, 0611, 0625, 0640, 0691, 0694, 0698 y 0716, y ADR-0734 (decisiones 35, 39, 40 y 41, y
  «Lo que no hace la 3d»).

### Propuestas (esperan a Felipe; van al tablero con `/milimetro proponer`)

- **P1. El aviso baja su acción bajo el texto cuando su caja es angosta.**
  - Hoy, a 375, este aviso ocupa 4 renglones (2 + 2) en una columna de 171 px, y `/textos` (D.3) pide dos como máximo. Con la acción abajo
    mide 343 × 122, con 1 + 1 renglones y 265 px de texto (Medido en la primera pasada).
  - Va en la pieza, con `@container`, y se borran las tres copias hechas a mano: `telar.css:566`, `plan-piso.css:208` y
    `recepcion-conteo.css:209`.
  - Toca `components/ui/Aviso.tsx`: hay que decirle a Felipe qué cambia en Dynamic.
- **P2. Una sola medida para el título de una fila.** `letra.md` dice 18, y `unificar.md` («La letra de lectura») dice 16.
- **P3. El «·» que quedó en reglas y piezas viejas.** El patrón 4 de `/textos` y la fila `etiqueta-campo` dicen «· opcional», pero el repo
  escribe «(opcional)». El chip de `ComboResponsable` también separa con «·». ADR-0716 los reemplaza.
- **P4. Dañadas y esta lista dicen lo mismo de la misma forma.** `textoDeLoQueTiene` (`danadas-reglas.ts:547`) pasa de «Etiqueta · nota» a
  «Etiqueta (nota)». Es una sola función, así que Dañadas de las tiendas cambia igual; hay que decirlo en el PR.
- **P5. `medir.js` de `/color` avisa cuando el tema acaba de cambiar.** Espera a que no queden transiciones corriendo, o lo dice, y así evita
  el 1:1 falso.
- **P6. «Se botó» de Dañadas también se confirma.** Es el mismo desenlace (`cuarentena_se_boto`) que aquí se confirma con «No se puede
  deshacer», y allá se hace de un toque. Es de Existencias.
- **P7. `vidrio-contraste.test.ts` prueba también la placa sobre la hoja.** Hoy compone los botones sobre la página, el papel y la hoja
  (`:137-141`). Sobre una placa dentro de una hoja, «Dar de baja» midió 4.08 en oscuro.

### Para Felipe (negocio: no se decide en la ficha)

1. **¿Ve el monto quien ve costos?** El patrón 10 pide la consecuencia con cifras: «Sale del stock como pérdida del Taller: S/ 38». Hoy
   `fn_fallas_del_taller` no devuelve el costo, y quién ve costos es una decisión de permisos. **Respondida el 2026-12-07: sí, a quien ve
   costos** (la sección de abajo).
2. **¿El Taller solo bota lo que da de baja?** La base lo anota como botado (`cuarentena_se_boto`, decisión 39). En Dañadas, la tienda elige
   entre «Se botó» y «Donada». Si el Taller dona una prenda o la vende como segunda, ese destino no queda escrito; y una venta de segunda no
   encontraría la prenda en el stock.

Ya está decidido, y la ficha lo respeta: la nota es opcional en los dos desenlaces (decisión 39), y «Se arregló» no dice «No se puede
deshacer» (decisión 41).

## 2026-12-07 · aplicada: lo que cambió al construirla

Se aplicaron los cambios 1 a 11; el 12 espera a Felipe. Tres salieron distintos, con su porqué:

- **«almacén» se queda (el cambio 2 se revirtió).** Todo Producción llama «almacén del Taller» al lugar donde quedan las prendas: el botón
  que cierra una orden dice «Guardar en el almacén del Taller» (`lib/guias/pantallas/produccion.ts:1030`), y la guía lo repite en nueve
  lugares. La decisión 35 habla de la sububicación «almacén» de una tienda, que el Taller no tiene, no del nombre que la gente del Taller ya
  usa. Dos palabras para el mismo lugar harían dudar. Quedan «Vuelve al almacén del Taller, lista para enviar.» y «Sale del Taller como
  pérdida.», y una prueba exige que ningún texto diga «stock» a secas.
- **La falla al leer va como `<Aviso tono="info" chico>` (cambio 9).** Así dicen las otras lecturas toleradas de Producción
  (`NuevaOrdenProduccionForm.tsx:1019` y `:1139`, `AgregarPasoModal.tsx:405`, `CambiarQuienModal.tsx:196`); el rojo es de lo que no se
  pudo guardar. Lo demás de la pantalla sigue al día, y la base igual impide enviar una prenda en cuarentena.
- **El corte de red dice `TEXTO_INCIERTO` (cambio 1).** «Se cortó la conexión. No cambies nada. Reintentar no lo duplica.»
  (`lib/intento-reglas.ts`) es la frase de toda pantalla con token, en vez de las 30 palabras de `traducirError`. Hasta saber qué pasó, la
  nota y quién quedan quietos y solo se reenvía lo mismo, como en Ajustar inventario. Aquí es cierto porque la marca sigue a la nota
  (cambio 3).


## 2026-12-07 · la baja dice cuánto se pierde (Felipe: «a quien ve costos»)

Felipe respondió la pregunta 1 de «Para Felipe»: la cifra se ve, y la ve quien ve los costos de la orden. Hoy es la misma regla que ver
esta lista (`fn_produccion_puede_leer` es el `ve_costos` de `fn_orden_produccion`), así que va en toda fila sin otra pregunta (ADR-0734,
decisión 42).

| Parte | Texto | Regla |
|---|---|---|
| Confirmación de la baja, bajada | «Sale del Taller como pérdida de S/ 18.00.» (`textosDelDesenlace`, con `soles`); sin costo, «Sale del Taller como pérdida.» | patrón 10: la consecuencia con su cifra, en la misma línea y en 8 palabras; la cifra es lo que la base anota al darla de baja (`fn_costo_en`) |
| Confirmación del arreglo, bajada | sin cambio: «Vuelve al almacén del Taller, lista para enviar.» | arreglarla no cambia el costo (decisión 39) |

- **Espacio y letra:** la misma línea de 16 px en `text-secundario`; solo cambia su contenido. A 375 px mide 300 de 325 px y cabe en una
  línea; con S/ 1,234.50 serían 319. «S/» y la cifra van unidos por un espacio que no se parte (`soles`), así que si un día salta de renglón,
  salta entera.
- **Color:** sin cambio de token ni de fondo; la auditoría de hoy ya lo midió (0 fallan, en claro y en oscuro).
- **Por qué no en la fila de la lista:** la cifra se lee al decidir la baja. En la lista sería un número más en cada prenda («Poco texto»,
  punto 5).
- **Lo que vigila:** `lib/fallas-del-taller-reglas.test.ts` (la frase con la cifra, sin cifra cuando no hay costo, y 8 palabras o menos
  con cualquier cifra) y `scripts/pruebas/cuarentena_del_taller.mjs` (la lista trae 18 y la baja pierde lo mismo que la lista dijo).
