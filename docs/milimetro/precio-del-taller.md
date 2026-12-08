# Ficha al milímetro: «Precio del Taller» (hoja y tarjeta)

## 2026-12-04 · diseñar (ADR-0733, actividad 1)

**Qué es.** El precio al que el Taller le entrega un modelo a las tiendas (ADR-0733). Lo fija el Taller con ayuda de un sugerido. Tiene dos partes:
- **La hoja «Precio del Taller»** se abre sola al guardar una orden de lote en el almacén del Taller, y también desde la tarjeta.
- **La tarjeta «Precio del Taller»** va en la página de la orden, bajo «Costo», cuando la orden está terminada y no es muestra.

**Para quién:** gente del Taller, **desde el teléfono** y sin conocer el sistema (Felipe, 2026-12-04). Por eso se diseña a 375 px primero, con un solo campo que importa, y lo demás detrás del «?».

### Árbol (reglas 1–3): todas las piezas ya existen

| Parte | Pieza del repo | Rama |
|---|---|---|
| La hoja | `<Modal variante="hoja">` con su ×, `pie-hoja-fijo` | regla 1 (ADR-0136, ADR-0358) |
| El precio | `CampoMonto` (48 px, serif, `S/` fijo), dentro de `<CampoGuiado>` | regla 1 («Campos y combos de una hoja») |
| «Usar S/ 28» | `btn-cayla btn-sutil btn-chico`: cambia el campo de un toque | regla 1 («Enlaces», ronda 9) |
| Prendas de un mes normal (solo si falta) | `CampoTexto` con `inputMode="numeric"` | regla 1 |
| Por qué cambia (solo si ya había precio y es otro) | `CampoTexto`, con la regla del motivo de la casa (`problemaDeMotivoCambio`) | regla 1 |
| Sugerido, antes y afuera | `<Pares>` + `<ParDato>`: el nombre arriba y el valor abajo | regla 1 (ADR-0708) |
| De qué sale el sugerido | `<AyudaCampo>` («?»), con la cuenta en palabras | regla 1 («Poco texto a la vista») |
| Quién lo fija | `<ComboResponsable>` (`useResponsable`) | regla del repo (ADR-0280) |
| Lo que falta y qué sigue | `useGuiaCampos` + `<CampoGuiado>` + `<PieGuia>` | regla del repo (ADR-0284) |
| Cancelar y Guardar | `pie-acciones`; en el celular, mitades | regla 1 |
| La tarjeta | `<TituloSeccion>` + `<Pares>`, en el bloque `op-bloque` como «Costo» | regla 1 |

Ningún color, letra ni movimiento propio: las piezas traen los suyos (tokens de `globals.css`, `--t-resp`/`--t-hoja`, versión quieta incluida).

### Estados

| Estado | La hoja | La tarjeta |
|---|---|---|
| default | El campo vacío, el sugerido a la vista con «Usar S/ X» | «S/ 28 por prenda» y «Cambiar», o «Sin precio» y «Poner precio» |
| hover | El de cada pieza, dentro de `@media (hover: hover)` | El de `btn-enlace` |
| focus-visible | El halo de la caja que se enciende | El de `btn-enlace` |
| active | El de `Boton` (100 ms) | El de `btn-enlace` |
| selected | No aplica: no hay nada que quede elegido | No aplica |
| disabled | «Guardar» no se apaga por lo que falta: lo dice cada campo (ADR-0611). Solo se apaga mientras guarda | No aplica |
| cargando | Un solo loader mientras lee el contexto (ADR-0149) | Se lee en el servidor con la página |
| vacío | Sin costo de la orden no hay sugerido: «Todavía no se puede sugerir: la orden no tiene costo». El campo sigue abierto | «Sin precio» |
| error de dato | Bajo el campo: «Escribe el precio por prenda» y «Cuenta por qué cambia» | — |
| error de la base | Al leer: `<Aviso tono="error">` en la hoja, sin campos. Al guardar: el aviso de `traducirError` con «confirmar antes de repetir» | «No pude leer el precio» sin tumbar la página |
| éxito | Aviso «Precio de {modelo}: S/ 28 por prenda» y se cierra | Muestra el nuevo precio tras refrescar |

### Texto (pocas palabras)

- Título: «Precio del Taller». Subtítulo: «{Modelo}: a cuánto se lo entregas a las tiendas».
- Campo: «Precio por prenda». Botón: «Usar S/ {sugerido}».
- Pares: «Hoy» (si el modelo ya tiene precio), «Sugerido», «Antes en {categoría}» (S/ 16 a S/ 25) y «Afuera en {categoría}» (S/ 21.49 en promedio). Un par sin dato no se dibuja.
- «?» del sugerido: «Costo de esta orden S/ 11.40, más el gasto del Taller S/ 13.70 por prenda (un mes normal de 700 prendas), más 10 %, redondeado al sol».
- Si falta el mes normal: «¿Cuántas prendas cose el Taller en un mes normal?», con el pie «Se pregunta una vez».
- Si el precio vigente es otro: «Antes: S/ 25. ¿Por qué cambia?».
- Botones: «Ahora no» y «Guardar precio».

### Cómo se mide

- 375 px, 1440 px y oscuro en el navegador, con la base local (`preview_start`).
- `lib/precio-taller-reglas.test.ts` para la cuenta del sugerido.
- `lib/guia-de-foco.test.ts`, `lib/sugerir.test.ts`, `lib/unificar.test.ts`, `lib/letra-suelta.test.ts` y `lib/esquina-suelta.test.ts` siguen verdes.

## 2026-12-04 · auditar (lo que se midió al construir)

`/milimetro` no está cargada en esta sesión (el worktree nació antes de que llegara a `main`), así que esto se midió a mano con la lista de la ficha:

- **375 px, claro y oscuro** (base local, OP de lote terminada). La tarjeta muestra «A las tiendas S/ 27 por prenda» y «Último cambio: Subió la
  tela». La hoja entra entera sin desplazarse con el pie fijo; «Ahora no» y «Guardar precio» van en mitades. En oscuro, todo sale de los tokens.
- **Un hallazgo, ya arreglado:** al entrar por «Cambiar», la hoja no decía cuánto cobra hoy el Taller. Solo mostraba el sugerido (S/ 24) y quien
  entraba no sabía de qué precio partía (S/ 27). Ahora el primer par es «Hoy S/ 27» (`paresDelPrecio`).
- **Otro hallazgo, ya arreglado:** un porqué hecho solo de caracteres que no se ven (U+200B pegado de WhatsApp) pasaba como porqué. Ahora la base
  (`fn_sin_invisibles`) y la web (`claveTexto`) lo leen vacío.
- **Un tercero, ya arreglado (lo atajó el candado `lib/enter-no-guarda.test.ts` al commitear):** un Enter en el precio o en el porqué guardaba
  la hoja. Ahora el `<form>` lleva `onKeyDown={enterNoGuarda}`: guardar es tocar «Guardar precio». Visto en el navegador.
- **Sin medir en el navegador:** la hoja que se abre sola al guardar un lote en el almacén. La base local no tenía una orden abierta con sus pasos
  hechos; la cubren el código y la prueba de `abrePrecioAlGuardar`.
- Candados verdes: `guia-de-foco`, `sugerir`, `unificar`, `letra-suelta`, `esquina-suelta`, `tema-colores`, `tema-tokens`, `sin-punto-medio`,
  `relleno-silencioso`, `antes-de-declarar`, `arquitectura-cliente-servidor`, `hojas-escape`, `espera-reglas` y `guias`.

## 2026-12-04 · diseñar y auditar (ADR-0733, actividad 2): el precio en «Nuevo traslado» y en el pase

**Qué es.** Lo que sale del Taller hacia una tienda lleva el precio del Taller. «Nuevo traslado» dice en cada línea a cuánto sale la prenda o,
si su modelo no tiene precio, lo avisa y deja ponerlo ahí mismo. El reverso del pase dice cuánto vale la caja a ese precio.

**Para quién:** la gente del Taller que arma la caja, desde el teléfono. Quien la recibe ve el valor de la caja solo si ve costos.

### Árbol: ninguna pieza nueva

| Parte | Pieza del repo | Rama |
|---|---|---|
| Falta el precio | `<Aviso chico>` bajo la línea, en el lugar del error de la línea (uno u otro, nunca los dos) | regla 1 («Avisos») |
| «Poner precio» | `Boton peso="fantasma" className="btn-chico"` en la `accion` del aviso | regla 1 (acción chica) |
| La hoja | `PrecioDelTallerModal` de la actividad 1, dibujada fuera del `<form>` del traslado | regla 1 (una función, una pieza) |
| El precio de la línea | La misma frase de la cantidad: «de 13, a S/ 31 cada una» | regla 1 (frase, sin «·») |
| El valor de la caja | Un `<p className="tp-dato">` del reverso, bajo lo que va en la caja | regla 1 (dato del pase) |
| La guía | Paso opcional «El precio del Taller», ancla `nuevo-traslado.precio-taller` | regla del repo (ADR-0389) |

### Estados

| Estado | Nuevo traslado | El reverso del pase |
|---|---|---|
| default | Con precio: «1 de 13, a S/ 31 cada una». Sin precio: aviso en tono de atención con «Poner precio» | «Al precio del Taller, la caja vale S/ 128.» y, a quien ve los costos del Taller, «Al Taller le costó S/ 86, sin contar su gente ni su local.» |
| al pedir enviar sin precio | El aviso pasa a tono de error, el cursor va a esa línea y la caja no sale | — |
| quien no puede ponerlo | «…: pídeselo a quien lleva Producción.», sin botón | — |
| vacío | Una prenda que el Taller no cosió (comprada, o solo muestra) no dice precio ni aviso | Una caja entre tiendas no dice nada |
| conteo a ciegas | — | No se muestra: el total diría cuántas prendas vienen |
| sin costo (una talla que el Taller no cosió, de un modelo que sí) | — | «A alguna prenda le falta el costo de su orden.» |
| error de la base | Si la lectura del formulario falla, no hay aviso y la base frena el envío con el nombre del modelo | Si falla la lectura, no se dibuja |
| éxito | Al guardar el precio, el aviso se va, la línea dice el precio y el formulario conserva lo elegido | — |

### Cómo se midió (base local, `preview_start`)

- **1440 px:** casaca cosida sin precio → aviso → «Enviar» frenado (aviso en rojo) → «Poner precio» → «Usar S/ 31» → «Guardar precio» → la
  línea dice el precio y la caja sale. Con la regla del costo de la decisión 10 de ADR-0733, una blusa cosida solo en el Taller, 4 prendas a
  S/ 32: el reverso dice «la caja vale S/ 128. Al Taller le costó S/ 86, sin contar su gente ni su local.». Sin la cola, los S/ 42 de
  diferencia se leían como margen: el costo de la orden no lleva el sueldo ni el local del Taller.
- **375 px:** el aviso y «Poner precio» caben en la línea; el botón mide 44 px; la hoja sube desde abajo; la línea queda «1 de 15, a S/ 28 cada
  una».
- **Oscuro:** el aviso, el botón y el dato del pase salen de los tokens.
- **Un hallazgo, ya arreglado:** al principio el precio iba en otro texto al lado de la cantidad y se leía «de 13 S/ 31 cada una», como si fueran
  otra cifra. Ahora es una sola frase (`textoPrecioDeLinea`).

## 2026-12-08 · diseñar la hoja «Precio sugerido» (ADR-0739, actividad 8d)

**Qué es.** La hoja donde el Taller corrige las dos cifras con que se calcula el precio que le propone el sistema: cuántas prendas cose en un mes
normal (su gasto fijo se reparte entre ellas) y el margen con que arranca. Antes el mes normal solo se corregía mientras se ponía el precio de una
orden, y el margen no se podía cambiar. Se abre desde la cabecera de Producción ▸ Órdenes. **Para quién:** la gente del Taller y Felipe, también
desde el teléfono: 375 px primero.

### Árbol (reglas 1–3): todas las piezas ya existen

| Parte | Pieza del repo | Rama |
|---|---|---|
| Lo que la abre | `<BotonEditar onClick>` «Precio sugerido», en `acciones` de `<EncabezadoPagina>` (versalitas, lo pone el lugar) | regla 1 (`accion.editar`, 2026-10-14) |
| La hoja | `<Modal tamano="angosta">` sin ×: guarda, así que su salida es «Cancelar» | regla 1 (`modal`, ADR-0136) |
| Prendas en un mes normal | `CampoTexto` con `inputMode="numeric"`, opcional («(opcional)» en su etiqueta), dentro de `<CampoGuiado>` | regla 1 (`campo`) |
| Margen | `CampoTexto` con `inputMode="decimal"`, obligatorio | regla 1 (`campo`) |
| Quién lo cambia | `<ComboResponsable compacto>` (`useResponsable`) | regla del repo (ADR-0161, ADR-0280) |
| Lo que falta y qué sigue | `useGuiaCampos` + `<CampoGuiado>` + `<PieGuia>` | regla del repo (ADR-0284) |
| Cancelar y Guardar | `pie-hoja-fijo` + `pie-acciones`; `<Boton peso="fantasma">` y `<Boton peso="primario" confirma cargando>`; en el celular, mitades | regla 1 (`accion.cancelar`, `accion.guardar`) |
| No se pudo leer | `<Aviso tono="error">` en la hoja, sin campos | regla 1 (`aviso`) |

Ningún color, letra, esquina ni movimiento propio: las piezas traen los suyos. `/espacio`, `/tipografia`, `/color` y `/movimiento` no dan valores
nuevos porque no hay pieza nueva; sus medidas se toman en la auditoría al terminar (375 px, 1440 px, oscuro y quieto).

### Estados

| Estado | Qué se ve | Qué se anuncia | Cómo se mide | Nivel |
|---|---|---|---|---|
| default | Los dos campos con lo de hoy («700», «10») | etiqueta de cada campo | `medir.js` · contraste | `[Norma]` 1.4.3 |
| hover | El de cada pieza, solo con `(hover: hover)` | — | `lib/hover-con-mouse.test.ts` | regla del repo |
| focus-visible | El halo de la caja que se enciende; en los botones, `--foco-*` | — | `medir.js { foco: true }` | `[Norma]` 2.4.7 |
| active | El de `Boton` (100 ms) | — | en vivo | `[Práctica]` |
| selected | No aplica: no hay nada que quede elegido | — | — | — |
| disabled | «Guardar» no se apaga por lo que falta: al tocarlo, cada campo dice su error y el foco va al primero. Solo se apaga mientras guarda | `disabled` solo con `cargando` | `lib/boton-confirma.test.ts` | regla del repo (ADR-0611) |
| loading | «Guardando…» con el hilo, sin cambiar de ancho; el loader único se suma | `aria-busy` | `medir.js` · cargando | regla del repo (ADR-0149, ADR-0358) |
| error | Bajo su campo, al salir de él: «Escribe cuántas prendas, de 1 a 100,000.» y «El margen va de 0 a menos de 100.» | `aria-invalid` + `aria-describedby` (`<Campo tono="error">`) | `medir.js` · errores | `[Norma]` 3.3.1 |
| read-only | No aplica: todo lo que se ve se puede cambiar | — | — | — |
| vacío | Un Taller sin fila: margen 10 y el mes normal vacío; su etiqueta dice «(opcional)» (lo opcional lo dice su texto, ADR-0284) | — | `medir.js` · etiquetas | `[Evidencia]` Baymard |
| quieto | Las piezas responden con color; solo el hilo de «Guardando…» se mueve | — | `data-movimiento="quieto"` | `[Norma]` 2.3.3 |

### Texto (pocas palabras)

- Botón: «Precio sugerido». Título: «Precio sugerido». Bajada: «Cómo se calcula el precio que te propone».
- «Prendas en un mes normal (opcional)», pie: «Su gasto fijo se reparte entre ellas.»
- «Margen (%)», pie: «Se suma a lo que cuesta cada prenda.»
- Botones: «Cancelar» y «Guardar». Mientras guarda: «Guardando…».
- Al guardar: «Precio sugerido: 700 prendas al mes y 12 % de margen.» Sin cambios: «No cambió nada.»
- No se pudo leer: «No se pudo leer cómo se sugiere el precio. Vuelve a abrir la hoja en un rato.»

### Si guarda

Doble toque: la base deja lo mismo y no escribe una fila más en la historia (`pnpm pruebas:parametros-del-taller`, caso 1). Dos personas a la vez:
la segunda espera a la primera y su historia encadena (caso 4). Base caída: el aviso de `traducirError` y la hoja sigue abierta con lo escrito.
`/chaos` corre al terminar.
