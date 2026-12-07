# Ficha al milímetro — Corregir lo que salió, sin empezar de nuevo (Recibir mercadería)

2026-12-07. Cambio 1 de la prueba de «Llevar al stock» (`docs/formidable/recibir-salida-anticipada.md`, re-análisis), aprobado por Felipe
con su maqueta. Solo pantalla: la base sigue siendo `corregir_salida` (deshace) y `llevar_al_stock_ahora` (vuelve a meter).

Propósito: que quien metió una tanda mal la arregle sin volver a escribir lo que sí estaba bien.
Piezas del repo (ADR-0358): `<Aviso tono="exito">` para la franja; `<Modal>` + `pildora-cayla` con `aria-pressed` para elegir qué quedó
mal; `<BotonEditar>`, `<BotonImprimir>`, `<Chip>`, `<Punto>`; la tabla es la de siempre (`TallasDeLaPlaca` en `HojaRepartir`) y la
confirmación, la de siempre (`LlevarAlStock`). No hay ninguna pieza dibujada a mano ni nueva.

## Espacio
- Franja: arriba de la columna «lo que se cuenta», a 16 px de sus bordes (`.rc-panel` de 22 px de radio; la franja trae el suyo,
  `--radius-campo`). Datos a la izquierda y botones a la derecha; si no caben, los botones bajan (`flex-wrap`, 8 px).
- Opciones: dos columnas, 8 px entre ellas, 44 px de alto (`min-h-11`), píldora (999 px).
- Con el dedo: `pildora-cayla`, `btn-cayla` y `.area-dedo` ya llegan a 44 px (`app/estilos/tacto.css`).

## Tipografía
- La del sistema: título del aviso 14 px semibold; datos en 14–16 px (`text-detalle`/`text-sm`); píldoras 14 px; cifras `tabular-nums`.
- Nada por debajo de 13 px ni a mano.

## Color
- Los de las piezas: aviso de éxito (franja y título verde profundo), píldora elegida en tinta con su ✓, texto secundario `text-secundario`.
- Sin color nuevo; el punto de la prenda es dato (`<Punto>`), igual en claro y oscuro.

## Estados
| Estado | Franja | Opciones de «¿Qué quedó mal?» |
|---|---|---|
| default | aviso de éxito | píldora clara, letra `taupe` |
| hover | solo los botones (los suyos) | `@media (hover: hover)` de `pildora-cayla` |
| focus-visible | anillo común | anillo común |
| active | el de `btn-cayla` | el de la píldora |
| selected | no aplica | `aria-pressed="true"`: tinta con ✓ |
| disabled | no aplica (si ya no se puede corregir, lo dice la hoja con «Ir a Ajustar stock») | apagadas mientras guarda |
| loading | no aplica | «Corrigiendo…» en el botón que confirma (`<Boton cargando>`) |
| error | no aplica | el motivo que da la base, en `<Aviso tono="error">` sobre los botones |
| read-only | no aplica | no aplica |
| vacío | la franja no existe si no entró nada | sin elegir: la guía pide «Elige qué quedó mal» |
| quieto | aparece sin bajar | sin transición |

## Movimiento
- El de las piezas: el aviso baja 4 px en 280 ms con su franja (`vacio-aviso-buscador.css`); la hoja, la regla de modales. Nada nuevo.
- Quieto (ADR-0625): todo aparece sin moverse.

## Texto
- Franja: «Acaba de entrar al stock» · botones «Corregir» e «Imprimir etiquetas».
- Hoja: título «¿Qué quedó mal?»; bajada «{prenda}: N salen del stock hasta que las lleves.» (una: «sale … la lleves»); opciones
  «Talla», «Color», «Cantidad», «Precio o costo», «Era otra prenda», «Otra cosa»; con «Otra cosa», el campo «¿Qué pasó?».
- De vuelta en la tabla (mover son dos pasos y se dicen los dos): «Quítalas de {talla o color} y ponlas donde van.» (una: «Quítala de …
  y ponla donde va.»; varias casillas: «Quita las mal puestas y ponlas donde van.»); «Corrige la cantidad y vuelve a llevar.»; «Revisa y
  vuelve a llevar al stock.»; «Reparte las que sí son; agrega las otras.»; y la línea «Si imprimiste sus etiquetas, bótalas».
- Con talla o color y la tabla sin cuadrar, el pie dice solo «Quita N de donde estaban.» o «Faltan N por poner.»: no ofrece cambiar lo
  contado.
- Arriba de la prenda, mientras siga fuera: «N todavía no están en el stock» (`<Aviso tono="atencion" chico>`). Si la pantalla no se pudo
  releer tras corregir: «Se corrigió, pero la pantalla no se actualizó» con «Actualizar» (`<Aviso tono="error">`).
- Si se cierra sin tocar la tabla, la tarjeta dice «El reparto de antes de corregir», «Revísalo antes de llevar al stock.», sus chips y
  «Revisar el reparto» (sin botón para llevar desde ahí).
- Lo que guarda la base en `corregida_motivo`: la etiqueta elegida; «Otra cosa: <lo escrito>» (para poder contarlas después).

## Accesibilidad
- Opciones: grupo con nombre «Qué quedó mal» y `aria-pressed` en la elegida (WCAG 1.4.1, 4.1.2): no depende solo del color (✓).
- La franja es `role="status"`: el lector anuncia lo que entró.
- Teclado: Tab recorre opciones y botones; Escape cierra la hoja (regla de modales).

## A dónde vuelve (visto al construir)
| Qué quedó mal | Lo que se abre |
|---|---|
| Talla, color, cantidad, otra cosa | la tabla de siempre, ya escrita, con todos los colores y tallas del modelo (lo mal puesto suele ir a uno en cero) |
| Precio o costo | directo «Llevar N al stock», con costo y precio |
| Era otra prenda | «¿Qué prenda es?»; si de ese modelo quedaban otras sin llevar, la tabla, sin lo que salió |

- Sin aviso de esquina al corregir: lo que se abre dice qué pasó (la relectura retiraba el aviso a medio leer).
- La franja se queda hasta la siguiente tanda o hasta corregirla. En el celular, al cerrar «ya están en el stock» la pantalla sube hasta ella.
- Mientras la tabla se guarda sola, el botón que confirma dice «Guardando…» en vez de dejar mandar algo viejo.
- **La tabla vuelve escrita, pero no se guarda** (salvo con «Precio o costo», donde las tallas estaban bien): la base la dejó sin tallas y así
  sigue hasta que alguien la toque o la lleve desde la tabla. Si nadie lo hace, al cerrar entra sin tallas, nunca con las que se dijo que
  estaban mal.

## Qué cambió con la prueba a ciegas y el ataque (2026-12-07)
- Quien movía de S a M escribía 3 en M sin quitar los de S y la pantalla le ofrecía «corrige lo contado a 6»: ahora dice «Quita 3 de donde estaban».
- «Bota las etiquetas» salía aunque no se hubieran impreso: ahora «Si imprimiste sus etiquetas, bótalas».
- Cerrar sin volver a llevar dejaba las unidades fuera del stock sin decirlo: ahora lo dice arriba de la prenda.
- Corrigiendo con la red cortada a medias, el modelo desaparecía de la lista sin mensaje: ahora «Se corrigió, pero la pantalla no se actualizó».
- La tabla que volvía se guardaba sola con el reparto equivocado: ahora no se guarda hasta que la toquen.

## Propuestas
Ninguna.
