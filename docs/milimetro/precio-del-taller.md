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
