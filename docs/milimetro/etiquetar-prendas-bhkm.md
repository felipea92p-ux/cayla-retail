# Ficha al milímetro — Etiquetar prendas de BHKM (2026-12-21)

Propósito: que quien recibe las prendas de BHKM (un dueño que deja ropa en consignación) arme una tanda en segundos con categoría, talla,
color y precio, vea la etiqueta tal como va a salir y la guarde. Sin catálogo: cada prenda física es una fila con su código `BHKM-0001`
(análisis y decisiones de Felipe: `docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md`).

Pieza del repo: **no es una pieza nueva.** Es una pantalla armada con piezas decididas, más una variante del papel de la etiqueta.
Diseñada leyendo el código, antes de escribirla (sin servidor). Las medidas se confirman con `/milimetro auditar /recibir/consignacion`
en la actividad 5.

| Parte | Pieza | Rama del árbol |
|---|---|---|
| Cabecera | `<EncabezadoPagina sede titulo="Prendas de BHKM" volver={<Volver href="/recibir" a="Recibir mercadería" />}>` | decidida (2026-10-14) |
| La entrada desde Recibir | `<BotonEnlace>` en `acciones` de la cabecera de Recibir: «Prendas de BHKM» con el ícono de la etiqueta (`Tag`), no la impresora (la impresora es solo de lo que imprime ya) | decidida (`accion.ver` y `accion.imprimir`, 2026-10-13/14) |
| Categoría | `<ComboBuscable caja>` con el ícono de la categoría (`IconoCategoria`, por prefijo) | decidida (`combo`, 2026-10-13) |
| Talla | botones `pildora-cayla` con `aria-pressed`: las habituales de la categoría adelante, «Otras de …» debajo; «Única» sola y ya puesta | decidida (`selected`: «ahumado denso con su ✓», estados.md) |
| Color | `<ComboBuscable caja>` con la cápsula del color | decidida (`combo`) |
| Precio | `<CampoMonto>` (la caja de 48 px) y debajo, como chips, los precios ya usados en esa categoría | decidida (`campo`, 2026-10-13) |
| «+ Agregar» | `<Boton confirma={guia}>` (fantasma, con su «+»): el negro queda solo para «Guardar», el paso que guarda | decidida (`boton`, `accion.nuevo`) |
| La etiqueta en vivo | `<EtiquetaPrecio>`, el papel real de 40,1 × 62 mm (`data-papel`: no se oscurece) | existente (ADR-0180) |
| La tanda | `<Tabla>` + `<Encabezado>` + `fila()`/`celda()`; cuántas con `<PasoCantidad tamano="fila">`; quitar con el tacho de la pantalla de etiquetas | decidida (`tabla`, `cantidad`) |
| Responsable y guardar | `<ComboResponsable>`, `<PieGuia>`, `<Boton peso="primario" cargando confirma>` en `pie-acciones` | decidida |
| En tienda | `<TituloSeccion cuenta>` + `<Tabla>`; la prenda con `<MiniaturaPrenda>` (ícono de la categoría sobre su color) y `<LineaDeDatos>` (talla, color) | decidida (`titulo-seccion`, `linea-de-datos`) |
| Vacío | `<Vacio tamano="chico">` en la tanda y en «En tienda» | decidida (`vacio`) |
| Papel: encabezado BHKM | **variante nueva del papel**: «BHKM» en letra negra gruesa de 18 pt, invertida (crema sobre una banda tinta) a todo el ancho del encabezado | nueva, solo papel (no es una pieza de pantalla; ver «Papel») |

## Espacio
- Ancho completo (ADR-0462). A 1280 px o más: dos columnas en la placa de etiquetar, los campos a la izquierda (`minmax(0,1fr)`) y la etiqueta
  en vivo a la derecha (su ancho de papel, 40,1 mm ≈ 152 px, más 24 px de aire). Bajo 1280, una columna: la etiqueta va arriba de «Agregar».
- Bloques: la placa de etiquetar, la tanda y «En tienda», separados 24 px (`space-y-6`). Dentro de la placa, 16 px entre campos (`space-y-4`).
- Píldoras de talla: 40 px de alto (`pildora-cayla`), 6 px entre ellas (`gap-1.5`); con el dedo, 44 px (`app/estilos/tacto.css`).
- Esquinas: la placa `rounded-tarjeta` (22), las tablas las traen; nada a mano (ADR-0698).
- Columnas de la tanda: prenda `minmax(0,1fr)`, precio `6rem`, cuántas `9rem`, quitar `2.75rem`. Bajo lo que piden, la tabla pasa sola a su
  forma de celular (`corteDePlantilla`).

## Tipografía
- Títulos de bloque: `<TituloSeccion>` (serif 21 px). Rótulos de campo: los de `<Campo>` y `CampoGuiado` (versalitas 13 px).
- La prenda en una fila: 16 px (`text-sm`); talla y color, 14 px (`text-detalle`) con `<LineaDeDatos>`. Precios `tabular-nums`.
- El código `BHKM-0001`: 14 px, `tabular-nums`, en `text-secundario`.
- Nada bajo 13 px (ADR-0691); ningún tamaño a mano.

## Color
- Solo tokens. La placa de etiquetar es `vd-placa`; las tablas, su vidrio claro. Sin beige plano (ADR-0596).
- Talla elegida: el ahumado denso de `pildora-cayla[aria-pressed]` con su ✓ (no solo color).
- El código BHKM no lleva color propio: la diferencia con las prendas de CAYLA la dice el papel (la banda BHKM), no la pantalla.
- La guía de foco nunca en rojo (ADR-0284): el rojo es solo de un error que devuelve la base.

## Estados
| Estado | Campos (categoría, color, precio) | Píldora de talla | «+ Agregar» | «Guardar N etiquetas» | Fila de la tanda |
|---|---|---|---|---|---|
| default | la caja hueso que se enciende | `pildora-cayla` | fantasma con «+» | primario | fila de tabla |
| hover | lo de la caja (dentro de `(hover: hover)`) | lo de la píldora | `.mov-boton` | `.mov-boton` | el de `.fila-cayla` |
| focus-visible | el halo de la caja | `--foco-*` (2 px, sep. 2 px) | anillo | anillo | anillo en − + y el tacho |
| active | — | — | onda (`<OndaBotones>`) | onda | — |
| selected | no aplica: un combo muestra su valor | `aria-pressed="true"` + ✓ | no aplica | no aplica | no aplica |
| disabled | mientras guarda | mientras guarda | **no se apaga por lo que falta** (`confirma`): al tocarlo, cada campo dice qué le falta | igual: con la tanda vacía, lleva a «Agregar» | mientras guarda |
| loading | — | — | no guarda en la base | `<Boton cargando>` «Guardando…» | — |
| error | bajo su campo (`guia.errorDe`) | bajo el grupo | — | el de la base en `<Aviso tono="error">` sobre los botones | — |
| read-only | no aplica | no aplica | no aplica | no aplica | no aplica: «En tienda» es la lista que se lee |
| vacío | la etiqueta del campo siempre visible; «Busca la categoría» es instrucción | «Primero la categoría» en una placa | — | — | `<Vacio tamano="chico">`: «Arma la tanda arriba» |
| quieto | sin el hilo que se dibuja: la luz queda fija | sin transición | el hilo de «Guardando…» sigue (señal) | igual | la fila nueva aparece sin subir |

## Movimiento
- Al agregar: la fila nueva entra con `data-recien` (respira en verde una vez, lo de `.fila-cayla`); si suma a una fila igual, la cifra de
  `<PasoCantidad>` cambia sin animación propia. Nada en bucle.
- La etiqueta en vivo cambia al instante (es papel: no se anima).
- Quieto (`data-movimiento="quieto"`, de fábrica): nada se mueve; solo el hilo de «Guardando…».

## Texto (`/textos`)
- Título: «Prendas de BHKM». La «?» de la cabecera: «Prendas que BHKM deja para vender. Cada una lleva su código BHKM: no entran al catálogo
  ni al stock de CAYLA.»
- Bloques: «Etiquetar», «Tanda» (con su cuenta), «En tienda» (con su cuenta).
- Botones: «+ Agregar» y «Guardar 7 etiquetas» (la cuenta dentro: dice lo que va a pasar).
- Pie de la guía: «Sigue: Color (quedan 2 más)»; listo: «Lista para agregar.».
- Aviso al guardar: «7 etiquetas de BHKM guardadas: BHKM-0001 a BHKM-0007».
- Sin «·» entre datos (ADR-0716): la prenda es «Blusa» y debajo talla y color con `<LineaDeDatos>`.

## Papel (la etiqueta BHKM)
- Mismo papel de 40,1 × 62 mm y la misma hoja de impresión (`HojaEtiquetasPrecio`): una sola hoja para todas las etiquetas (ADR-0180).
- Encabezado: la banda tinta a todo el ancho con «BHKM» en crema, letra gruesa: se distingue a un metro de una de CAYLA (colibrí) y de una de
  CLAURE (su nombre en tinta). Térmica: la banda negra es lo más notorio que la Brother imprime, sin gris (no hay gris en la térmica).
- Sin «Tallas del modelo»: no hay modelo. Dice «Talla» y la suya.
- Prenda (la categoría), color, precio, QR y el código escrito: como cualquier etiqueta. Sin campaña ni insignias (no aplican en el paso 1).
- `letra-fija` y `esquina-fija` donde el papel lo pida (no es interfaz).

## Accesibilidad
- 1.3.1 y 4.1.2: los grupos de talla con `role="group"` y `aria-label="Talla"`; cada píldora con `aria-pressed`. Se verifica con `read_page`.
- 1.4.1: lo elegido no depende solo del color (✓). 1.4.3 y 1.4.11: los de las piezas (las miden `vidrio-contraste.test.ts` y `tema-tokens.test.ts`).
- 2.1.1: todo con teclado: Enter en el precio agrega (como en la prenda sin registrar). Se verifica en el navegador.
- 2.5.8: 24 px mínimo, 44 con el dedo (`tacto:medir`).
- 3.3.1: el error junto a su campo, con texto.

## Fuentes
- Regla del repo: ADR-0358 (piezas), ADR-0284 (guía de foco), ADR-0290 (sugerencias), ADR-0691 (letra), ADR-0698 (esquinas), ADR-0716 (sin «·»),
  ADR-0180 (el papel), ADR-0463 (el encabezado por empresa).
- `[Norma]` WCAG 2.2: 1.3.1, 1.4.1, 1.4.3, 1.4.11, 2.1.1, 2.5.8, 3.3.1, 4.1.2.
- `[Práctica]` Recordar la última elección para lo que se repite (tanda de prendas iguales): NN/g, «Reduce interaction cost».

## Propuestas
Ninguna: la pantalla no choca con una regla del repo.

## Ajustes al construir (2026-12-21)
- **Sin «+1 igual».** El «+» de cada fila de la tanda suma una igual, y para cualquier fila, no solo la última: el botón repetía lo mismo con
  menos alcance (ley 8 de `/formidable`, quitar antes de agregar).
- **El precio se vacía al agregar**, con el cursor en él; la categoría, la talla y el color se quedan. Cada prenda lleva su precio a conciencia,
  y los ya usados en la categoría están a un toque (sus chips). Con el precio guardado de la anterior, una prenda distinta salía con un precio
  que nadie escribió.
- **El precio lleva el título del bloque** (`CampoGuiado`), como los demás campos; la etiqueta del `<CampoMonto>` queda solo para el lector.
- **La cápsula del color en la lista del combo** necesita `inline-block`: en línea no tenía ancho y no se veía (medido en el navegador).
- **La talla sola va chica** (`etq-tallas etq-unica`, como «Talla única»): a todo el ancho era una segunda banda negra que competía con la
  de la sigla (medido en la vista previa, 2026-12-22).
- **La vista previa no inventa un código:** el pie dice «Al guardar» y el lugar del QR es un recuadro punteado (`etq-qr-previo`, con el
  color del papel: sin negro escrito a mano). El código lo pone la base.
- **«En tienda» sin la columna de la fecha:** «Hoy», «Ayer» o «Hace 5 días» va con la talla y el color (`<LineaDeDatos>`, ícono del reloj).
  Con su columna, a 1024 px el nombre de la prenda se cortaba en «Camis…».
