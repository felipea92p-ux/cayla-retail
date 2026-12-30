# Ficha al milímetro: Mis compras, una mesa

**Piezas:** las dos placas de arriba («Te queda para comprar» y lo que sigue), la tarjeta única con sus pestañas, la etiqueta de la bolsa y el papel de la
compra. **Ruta:** `/compras/mi-plata`. **Fecha:** 2026-12-29. **ADR:** 0782. **Referencia aprobada por Felipe:** `docs/maquetas/mis-compras-mesa-2026-12/`.
**Estilos:** `apps/web/app/estilos/vidrio/mis-compras.css` (prefijo `mcs-`).

La cara la manda la maqueta, medida por medida (en Recibir, la primera versión se armó con la tabla de siempre y Felipe la devolvió: «Ojo que no está
igual»). Las piezas del ERP se usan donde dan esa misma cara, y aquí reciben su medida.

## Qué piezas se usan

| Parte | Pieza del repo | Nota |
|---|---|---|
| Cabecera | `<EncabezadoPagina detalle acciones accionesCelular>` | el número de la ronda y desde cuándo va, en la línea de arriba; el botón negro, uno solo |
| Botón del teléfono | `<BarraDeAbajo sola>` | la isla es el botón |
| Avance de la plata | `<BarraAvance>` | 8 px, lisa; ámbar cuando ya se usó todo |
| Botones de las placas | `<Boton>` y `<BotonEnlace>` | gota clara: el negro es de la cabecera |
| Pestañas | `<SegmentoDeslizante forma="modo">` | cuatro lugares distintos, cada uno con cuántos tiene |
| Buscador | `<Buscador>` | 44 px; busca en la pestaña que se mira |
| Filtros | `<DesplegablePildora varias anchoMinimo={290}>` | botón redondo de 44 px con cuántos hay puestos |
| Lo puesto | `<FiltroPuesto>` y `<BotonLimpiar>` | en su franja, bajo la barra |
| Estados | `<Chip>` | ámbar lo que ella hace, pizarra lo que hace Compras |
| Más filas | `<BotonVerMas>` | de a 12 |

## Medidas (de la maqueta)

| Qué | Valor |
|---|---|
| Placas | 1 a 1,35 con 18 px entre ellas y 400 px como mínimo la de la plata; una sobre otra bajo 760 px de contenido |
| Relleno de la placa | 26 × 28 px; 18 × 20 en el teléfono |
| Cifra de la plata | serif 92 px (66 en el teléfono); con más de seis cifras, 64 y 56 |
| Titular | serif 38 px (28 en el teléfono) |
| Etiqueta de la bolsa | 84 px (68 en el teléfono), franja de 22, número en 21; 46 px en la fila de un envío |
| Papel de la compra | 36 px, 4:5 |
| Fila de un movimiento | 48 · 1,1fr · 0,8fr · 1,1fr · 150 px; 62 de alto; 18 entre columnas |
| Fila de un envío o una ronda | 48 · 1,2fr · 0,7fr · 1,2fr · 110 px |
| Línea del día | 48 px |
| Pestañas | 44 px en total; 52 con el dedo |
| Textos | 16 px lo que se lee, 14 lo que acompaña, 13 el rótulo y los conteos |
| Esquinas | placa y tarjeta 22, parte de la plata 10, etiqueta y sticker 6 |

## Color

- La etiqueta y el papel son papel de verdad (`papel-fijo`): quedan claros también en oscuro, porque así se ven en la mano.
- «Falta mandar» en ámbar y «Compras la confirma» en pizarra: el color dice de quién es lo que falta, y la palabra también (WCAG 1.4.1 `[Norma]`).
- La plata que entra, en `verde-profundo` y con «+»; la que sale, en tinta y con «−». Nada en rojo: deberle a la compradora no es un error suyo.

## Estados

| Estado | Qué se ve |
|---|---|
| Ronda abierta sin compras | «Anota lo primero que compres» |
| Falta mandar | «Falta mandar 57 prendas», las etiquetas de esas bolsas y «Mandar a …» |
| Todo mandado | «Todo está mandado» y «Cerrar mi ronda» |
| Sin ronda, con una anterior | «¿Sales a comprar?», cómo quedó la última y «Reabrirla» si Compras todavía no recibió el cierre |
| La primera vez | «Abre tu primera ronda»; no hay tarjeta de abajo porque no hay qué listar |
| Puso de su bolsillo | el rótulo pasa a «CAYLA te debe» y una línea dice cómo se arregla |
| Compra anotada prenda por prenda | su etiqueta dice «12 prendas» donde iría el número del sticker |
| No se leyó su plata / sus envíos | un aviso que lo dice; nunca «S/ 0» ni «no mandaste nada» |
| Anotando por otra persona | todo habla de ella («Le queda», «Sus envíos») |

## Movimiento

Las placas entran una vez (420 ms, `--ease-cayla`, sin rebote); una etiqueta sube 3 px al pasar el mouse (160 ms); la gota de las pestañas fluye. Con
«reducir movimiento», nada.
