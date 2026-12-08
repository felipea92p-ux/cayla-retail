# Ficha al milímetro — La foto de la prenda en «Crear la prenda que llegó»

## 2026-12-07 · rama `claude/modulo-recibir-mercaderia-c0e6df`

Felipe, al recibir algo sin aviso: «si yo subí la imagen a una prenda antes de crearla, al momento de crearla esa imagen se pierde; debería poder
visualizarse si esa imagen es la que se desea para la prenda, cambiar la imagen y ahí mismo, si ya se desea, aplicar la IA». Eligió: **la foto
grande arriba del primer paso («Cómo es»), con «Cambiar foto» y quitar el fondo con IA; «Fotos y colores» sigue chica; el interruptor arranca como
lo último que elegiste.**

**Rama del árbol:** todas las piezas existen y están decididas; no se dibuja ninguna. Es la caja de la foto de la placa de Contar
(`PlacaDelModelo.tsx`) con la foto a tamaño de tarjeta:

| Parte | Pieza | Decidida |
|---|---|---|
| La foto, 3:4 | `<FotoDePrenda>` (`components/ui/FotoDePrenda.tsx`): sin foto, el ícono de su categoría (ADR-0333) | ADR-0333 |
| «Cargando foto…» / «Quitando el fondo…» | la franja `.rc-placa-foto-estado` con `<HiloEnEspera>` (la misma de Contar, `TEXTO_DEL_ESTADO`) | ADR-0699 |
| «Cambiar foto» | `<label class="btn-cayla btn-secundario btn-chico mov-boton">` con la cámara y su `<input type=file capture>`, como en Contar | ADR-0358 (`boton`) |
| «Quitar fondo» | `<Interruptor>` con el destello (`Sparkles`), el mismo texto que en Contar | ADR-0358 (`casilla`) |
| Volver a cambiarla después de «Fotos y colores» | `btn-cayla btn-enlace` «Cambiarla en Fotos y colores» (una acción chica que corrige una sola cosa) | ADR-0358 (`enlace`) |

**Qué hace.** Mientras la foto contada no entró a «Fotos y colores» (el paso 2), se cambia y se le quita el fondo aquí mismo; lo que se elige aquí
es lo que entra allá (con su versión sin fondo, sin pagarla dos veces: si la IA todavía trabaja, «Fotos y colores» espera esa misma respuesta).
Ya adentro, el paso 1 muestra la foto principal de la prenda y «Cambiarla en Fotos y colores» lleva al paso 2, donde vive cada foto con su
color. Sin foto contada, el paso 1 no cambia.

## Texto (de /textos)

| Dónde | Texto | Regla |
|---|---|---|
| botón | «Cambiar foto» | el mismo de Contar (una función, una pieza) |
| interruptor | «Quitar fondo» | el mismo de Contar; su `title` explica: «Con IA: maniquí invisible, sin fondo. Apagado, queda tu foto tal cual.» |
| franja | «Cargando foto…», «Quitando el fondo…» | `TEXTO_DEL_ESTADO` |
| enlace (paso 2 ya visto) | «Cambiarla en Fotos y colores» | acción chica, nombra adónde lleva |
| lector | `alt` vacío en la foto (la acompaña el título del paso); el `<input>` dice «Foto de la prenda» | WCAG 1.1.1 |

Nada más a la vista («Poco texto a la vista»): ni una bajada ni un rótulo «Foto».

## Espacio (de /espacio)

- Dos columnas: la foto (8 rem en el celular, 13 rem desde `sm`, 3:4) y a su derecha los controles uno bajo otro, con 12 px entre ellos y 16 px
  entre columnas. A 375 px la hoja deja 325 px útiles = 128 + 16 + 181 para «Cambiar foto» (≈ 140 px) y «Quitar fondo» (≈ 160 px, en una línea:
  `whitespace-nowrap`). Medido en el navegador: con 11 rem y con 9 rem, «Quitar fondo» se partía en dos líneas; con 8 rem termina a 16 px del borde.
- Va arriba de todo en el paso 1, antes de «Igual que la anterior»: es lo primero que se mira para describir la prenda.
- Su alto lo da la foto (≈ 169 px en el celular, 277 px en escritorio): el interruptor que aparece cuando llega el permiso no corre el formulario.

## Color y letra (de /color y /tipografia)

Solo lo de las piezas: borde `tinta/10` y `vd-hundido` en la foto, la franja en `papel` al 86 % con texto en `tinta` (13 px, `--text-xs`), el
botón y el interruptor con su borde de control. Sin tamaños ni colores a mano.

## Estados

Pieza: la caja de la foto + sus dos controles · rama del árbol: decidida (piezas de arriba)

| Estado | Qué se ve | Se anuncia | Cómo se mide |
|---|---|---|---|
| default | la foto 3:4, «Cambiar foto», «Quitar fondo» con su estado | nombre de cada control | Playwright: la foto carga (`naturalWidth > 0`) |
| hover | los de `btn-cayla` y del interruptor, dentro de `(hover: hover)` | — | `lib/hover-con-mouse.test.ts` |
| focus-visible | el anillo de la escala en el botón y el interruptor | — | Tab en el navegador |
| active | `.mov-boton` (se encoge, onda) | — | a ojo |
| selected | el interruptor prendido (tinta) | `aria-checked` | Playwright |
| disabled | mientras se crea la prenda, los dos; el interruptor también mientras la foto se abre | `disabled` | Playwright |
| loading | la franja «Cargando foto…» o «Quitando el fondo…» con el hilo (sigue con las animaciones apagadas: `data-senal`) | `aria-busy` en la caja, `role=status` en la franja | Playwright |
| error | la foto que no abre: aviso de error de la pantalla (`avisar.error`), queda la anterior; la IA que no responde: aviso, queda tu foto y el interruptor se apaga | aviso | `/chaos` |
| read-only | después de «Fotos y colores»: la foto sin controles, con «Cambiarla en Fotos y colores» | — | Playwright |
| vacío | no aplica: sin foto contada no se dibuja | — | — |
| quieto | sin la entrada animada del paso; la franja sigue | — | `data-movimiento="quieto"` |

Accesibilidad: 1.1.1 (alt vacío decorativo + input con nombre), 2.1.1 (todo con teclado: el `label` del archivo se activa con Enter/Espacio
porque envuelve un `input`), 1.4.11 (bordes de control 3:1), 4.1.2 (interruptor con `role=switch` y `aria-checked`).
