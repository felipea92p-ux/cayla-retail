# Auditoría al milímetro — `/produccion/insumos` ▸ «Llegó una compra» · 2026-12-13 · `claude/production-module-audit-52dfc7`

Medido: 1440×900 claro · 375×812 claro · 1440×900 oscuro · quieto     Servidor: http://localhost:3132 (Supabase propio con las migraciones de la rama y el seed; la compra no se registra: la llamada que guarda se corta)

Resumen: 0 graves · 2 medias abiertas (2 corregidas) · 3 leves abiertas (1 corregida)

Estados recorridos: recién abierta, llena (tela por kilo), precio muy bajo, «El precio de cada uno», nota de venta y «faltan datos».

## Graves

Ninguno. Sin desborde horizontal ni nada fuera de la hoja en los tres anchos; 0 textos bajo contraste en claro y en oscuro; a 375 px nada se toca en menos de 44 px.

## Medias

Corregidas en este PR:

1. «Sale a» y «Subtotal» iban sin IGV y no lo decían, bajo un total con IGV — `[data-guia="prod-ingreso.lineas"]` · `LlegoUnaCompraModal.tsx` — medido: total S/ 432.20 → «Sale a S/ 3.43», «Subtotal S/ 366.27» — regla: una cifra dice qué es — [Práctica] — `/textos`. Ahora con factura dicen «, sin IGV»; con nota de venta o sin papel ninguna lo dice (tampoco «Precio», que antes decía «sin IGV» donde no hay IGV).
2. El valor «Nota de venta» salía cortado («Nota de ven…») — paso 2, `CompraDelInsumo.tsx` — medido: columna de 9rem — regla: lo elegido se lee entero — [Práctica] — `/espacio`. Venía de antes. Columna a 10.5rem.

Abiertas, las dos de antes de este PR:

3. Al tocar «Registrar la compra» con la hoja vacía, el cursor va a «Cantidad» mientras el error dice «Elige qué llegó en cada línea», y ese error queda bajo «Agregar otra tela o avío», lejos del combo vacío — el bloque guiado `lineas` envuelve las líneas y el botón — regla: el campo pendiente dice su error y recibe el cursor (ADR-0611, mejora 4) — [Práctica] — `/focus`.
4. El interruptor apagado («Todavía no tengo la factura») mide 1,1:1 de relleno contra su fondo y no tiene borde — `button.interruptor` — regla: 3:1 en lo que identifica un control — [Norma] AA a confirmar (su perilla y su etiqueta lo identifican) — `/color`. Es la pieza única `<Interruptor>`: se decide para toda la familia, no aquí.

## Leves

Corregida en este PR:

- A 375 px «S/ 3.43 el metro» se partía en dos renglones: «Sale a» ocupa ahora también la columna vacía de la «×».

Abiertas:

1. A 375 px se parten en dos «El precio de cada uno» (nuevo), «Por metro», «Por rollo» y «Queda por pagar» (de antes) — `textos` → `botonEnDos` — se leen y miden 44 px o más. No se acortó: «El precio de cada uno» lo nombran el ADR-0707, la ayuda y un error.
2. El borde rojo de un campo en error mide 2,4–2,5:1 — pieza compartida de los campos; el error también se dice en texto — `/color`.
3. «Sale de la ficha; corrígelo si mediste otro.» tiene interlineado 1,25 cuando cae en dos renglones (columna angosta) — pie compartido de `<Campo>` — `/tipografia`.

## Decidido a propósito

- El foco de un campo lo dibuja su caja (borde de tinta y halo), no un `outline` en el `input` (ADR-0351, act. 2026-11-05). El medidor lo marca porque mira el `input`.
- El medidor dice que la opción elegida de «¿Qué sabes?», «Se compró» y «¿Ya la pagaste?» «solo cambia de color»: falso positivo, `Segmentado` (`components/ui/campos.tsx`) le pone una raya debajo.
- «Registrar la compraRegistrando…» como texto del botón: `<Boton cargando>` guarda las dos palabras para no cambiar de ancho.

## Sin medir

- Con las animaciones encendidas («vivo»): solo se midió quieto, que es como arranca el ERP.
- El recorrido con Tab (`foco: true`), 1920 px y un teléfono real.
- El estado mientras guarda y la respuesta de la base: nada se registró.
- `tema:auditar` completo; el oscuro se midió con `color/referencia/medir.js` sobre la hoja.
- La guía interactiva no se recorrió (`guias:recorrer`); su huella se aceptó porque solo cambió cómo se arma el nombre del campo de precio.
- En cada estado la consola muestra un `ERR_CONNECTION_REFUSED` sin identificar.
