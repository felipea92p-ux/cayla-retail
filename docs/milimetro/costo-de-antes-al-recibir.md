# Ficha al milímetro — El costo de antes, al lado de la caja del costo («Llevar al stock»)

## 2026-12-29 · rama `claude/busy-shaw-a68f5a`

Felipe, al ver prendas sin costo en producción: «se vuelve a recibir esa misma prenda, entonces sería una reposición, pero igual debería pedir costo,
ya que ese precio de compra puede variar en cada compra». Y después: «¿estaría correcto que muestre el costo anterior?». Eligió **«Al lado, caja
vacía»**: la caja del costo a la vista y vacía, con «La última vez» y «Costó igual»; sigue opcional.

**Rama del árbol:** todas las piezas existen y están decididas; no se dibuja ninguna.

| Parte | Pieza | Decidida |
|---|---|---|
| La caja del costo, junto a la del precio | `<PrecioDePrenda sinNombre>` (`CampoTexto`), la de siempre: solo cambia cuándo se ve | ADR-0519, Felipe 2026-11-07 («el costo y el precio siempre deben salir juntos») y 2026-11-12 (mismo tamaño, lado a lado) |
| «La última vez costó…» | una línea de `text-sm text-secundario`, como «Habían entrado a S/ …» en el mismo lugar | ADR-0735, ADR-0694 |
| «Costó igual» | `btn-cayla btn-secundario btn-chico`, el mismo peso que «Usar S/ …» del costo dudoso (`AvisoCostoDudoso`) | ADR-0358 (`boton`) |
| «Sigue: El costo» | la guía de la hoja (`useGuiaCampos`), como `sugerido`: avisa, nunca frena | ADR-0284 |

**Qué hace.** Al abrir la hoja sin costo escrito, las cajas salen abiertas (antes: un chip «Sin costo» y la caja detrás de «Cambiar»). Con el costo
ya escrito al crear la prenda, la ficha queda cerrada como la eligió Felipe el 2026-12-07.

## Texto (de /textos)

| Caso | Texto | Regla |
|---|---|---|
| la prenda tiene una compra | «La última vez costó S/ 45.00, el 3 de diciembre.» (o «hoy», «ayer») | frase con la palabra que une (ADR-0716); dice «costó» porque va bajo dos cajas, costo y precio |
| la última compra fue con factura (se guarda sin IGV) | lo que se pagó: «La última vez costó S/ 45.00», no S/ 38.14 | es lo que la persona va a escribir (la base del papel, ADR-0668) |
| sin compra, con costo en su ficha | «En su ficha cuesta S/ 20.00.» | no dice «la última vez»: nadie registró esa compra |
| sin compra, tallas con costos distintos | «En su ficha cuesta de S/ 18.00 a S/ 20.00.» sin botón | un solo toque no puede poner dos costos |
| costo en 0 o sin dato | nada | «S/ 0» no es un costo: es que no se sabe |
| botón | «Costó igual» | lo que diría la persona, no «Usar» |
| ayuda, solo mientras falte y se pueda | «Si no sabes el costo, déjalo vacío.» (antes: «…llega con la factura») | la factura no pone el costo de lo que ya entró: la frase prometía algo que no pasa |

## Espacio (de /espacio)

La línea va bajo las dos cajas, a todo el ancho, con el botón a la derecha: `flex items-center gap-x-3`. Reserva 40 px de alto
(`sm:min-h-10`, el del botón; 48 en el celular, donde la frase va en dos líneas) mientras se lee y después de tocar «Costó igual»: lo de abajo no salta. A 375 px la frase se parte en dos líneas y el botón
queda a su lado.

## Color y letra (de /color y /tipografia)

`text-sm` (16 px) en `secundario`; el monto en `text-tinta` con `tabular-nums`. Sin tamaños ni colores a mano.

## Estados

| Estado | Qué se ve | Cómo se mide |
|---|---|---|
| leyendo | el lugar reservado, vacío (sin «Cargando…», ADR-0149) | a ojo, con la red lenta |
| con costo de antes, caja vacía | la frase y «Costó igual» | navegador |
| caja con algo escrito | la frase, sin el botón (no pisa lo escrito) | navegador |
| sin costo de antes, o la base no respondió | nada: la caja vacía | prueba y navegador |
| hover · focus-visible · active | los de `btn-cayla`; al tocarlo el botón se va y, con el teclado, el cursor queda en la caja que llenó | Tab en el navegador |
| disabled · selected · read-only · loading | no aplica: escribe en la caja, no guarda | — |
| error | el de la caja (`problema`), sin cambios | — |
| quieto | igual: no agrega movimiento | `data-movimiento="quieto"` |

Accesibilidad: el botón dice a qué prenda y a cuánto (`aria-label`, 2.5.3: empieza con su texto visible); 44 px con el dedo (`tacto.css`).

## 2026-12-29 (b) · costo y precio obligatorios, con lo último al lado

Felipe: «el costo debe ser ingresado manualmente siempre y el precio de venta también, pero que muestre los últimos»; si nadie sabe el costo, «no entra
al stock». Reemplaza arriba lo de «opcional», la fila «Sigue: El costo» como `sugerido` y la ayuda «déjalo vacío», que ya no existe.

**Rama del árbol:** ninguna pieza nueva. La línea del precio es la misma de la del costo (`LoUltimo` en `PrecioDePrenda.tsx`).

| Caso | Texto | Regla |
|---|---|---|
| precio de hoy | «Hoy se vende a S/ 129.90.» con «Queda igual» | dice «hoy», no «la última vez»: es el que rige ahora |
| tallas con precios distintos | «Hoy se vende de S/ 49.90 a S/ 59.90.»; al tocar, la caja dice «Queda igual» | un «S/ 0.00» con su visto mentía |
| la tienda vende a otro precio | «Hoy en Tienda Trujillo se vende a S/ …» | solo si es distinto del de todas |
| falta | «Falta el costo.» · «Falta el precio.» bajo su caja, al intentar llevar | el error de un dato va bajo su campo |
| «Para después» | «Sin los dos, no entra al stock.» | una línea, 7 palabras |
| título a 375 px | «Precio» a la vista, «Precio de venta» para el lector | con su marca se partía en dos líneas y desnivelaba las cajas |

**Medido** en Chrome, hojas reales con respuestas inventadas, 1280 × 900 y 375 × 812, claro y oscuro: 42 comprobaciones, 42 bien. Las dos cajas al mismo
nivel; «Costó igual» 106 × 44 y «Queda igual» 111 × 44 con el dedo (40 con mouse); al llegar la respuesta (1,5 s) nada salta. **No medido:** Safari, un
celular de verdad, el recorrido completo con una base.

## Parte (c) — el regalo en «Para después» (2026-12-29)

Lo que se cerró como regalo de fuera de la guía no pide costo: el grupo se titula «Precio de venta», dice «Es un regalo: entra con costo S/ 0.00.» y deja
una sola caja. Mirado en Chrome a 1280 y 375 px, en claro y en oscuro.

- **Arreglado:** con la marca de la guía, «Precio de venta» no cabía en su caja de 144 px y se partía en dos líneas, repitiendo el título del grupo. A la vista va
  «Precio» (el lector sigue oyendo «Precio de venta»). Vale también para «Separar», que usa la misma caja.
- Sin piezas, colores ni tamaños nuevos. Sin medir en Safari.
