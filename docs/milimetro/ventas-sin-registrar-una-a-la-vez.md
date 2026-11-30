# Ficha al milímetro — Ventas sin registrar, «Una a la vez» (2026-11-30)

Propósito: que quien regulariza vea UNA venta sin registrar en grande, compare con pocas prendas grandes que dicen qué calza y qué no, elija la
suya y pase sola a la siguiente. Maqueta elegida por Felipe: `docs/maquetas/ventas-sin-registrar-2026-11/index.html?v=a`. Línea base: 8
regularizadas de ~1.600 en diez semanas (`docs/innovacion/2026-11-30-ventas-sin-registrar.md`): la pantalla tiene que invitar a usarse.

Pieza del repo: **no es una pieza nueva**; es un modo de la mesa que ya existe (`MesaRegularizar`, ADR-0360) para el filtro «Pendientes».
Rama del árbol por cada parte:

| Parte | Pieza | Rama |
|---|---|---|
| Cabecera de pantalla | `<EncabezadoPagina>` (ya está) | decidida (2026-10-14) |
| «Venta 3 de 12» con ‹ › | la navegación del `<Cajon>` (`components/ui/Cajon.tsx:357`): cifra en `text-xs tabular-nums`, botones de 32 px con `area-dedo`; aquí con flechas a los lados (‹ ›) porque las ventas pasan de lado | forma A (la única que existe) |
| La venta de turno | placa de vidrio (`vd-placa`), `MosaicoPrenda` (ADR-0333), título serif, `<LineaDeDatos>` no: talla y color van como dos datos grandes con su rótulo (`<ParDato>`, ADR-0708) | decidida (2026-11-26) |
| Las candidatas | `TarjetaCandidata` (ADR-0360) más grande, con el veredicto de cuatro datos (`veredictoDe`) y «Es esta» a la vista | existente, se agranda |
| Confirmar (prenda real, «¿Cómo estaba?», responsable, «Regularizar») | `PuenteUnion` sin su bloque «Lo que anotó caja» (ya está a la izquierda): `<ComboResponsable>`, `<Boton peso="primario" cargando>`, `<PieGuia>` | existente |
| Buscar otra prenda | `<Buscador>` (ya en `PanelPrendas`) | decidida (2026-10-08) |
| Vacío | `<Vacio>` y `TodoCuadrado` (ya están) | decidida (2026-10-08) |

## Espacio
- Dos columnas dentro de la tarjeta de la lista: venta a la izquierda (340 px), prendas a la derecha (el resto). Bajo 860 px de ancho de la
  mesa, una sola columna: venta, prendas y confirmar, en ese orden. (medido en la mesa: el ancho de la caja, `ResizeObserver`, no el de la ventana)
- Separación entre columnas 20 px; dentro de la venta, 14 px entre bloques (múltiplos de 4, `/espacio`).
- Esquinas: la placa de la venta `rounded-tarjeta` (22); la miniatura grande a 12 px del borde → `rounded-md` (22 − 12 = 10, ADR-0698).
- Las tarjetas de prenda, en grilla de `minmax(200px, 1fr)`: tres por fila a 1440 px con el menú abierto.

## Tipografía
- Categoría de la venta: serif, `text-[32px]` no: exhibición desde 22 px (ADR-0691) → `font-serif` 32 px con su clase de la hoja, no a mano en el JSX.
- Precio cobrado: serif 38 px, `tabular-nums`. Talla y color: 18 px (`text-lg`) en `<ParDato grande>`.
- Quién y cuándo: 16 px (`text-sm`, lo que se lee), en `text-secundario`.
- En la tarjeta de prenda: nombre 18 px (`text-lg`), precio 18 px `tabular-nums`, «N en TRU» y el veredicto 14 px (`text-detalle`). Nada bajo 13 px.

## Color
- Solo tokens. Veredicto: verde (`--color-verde`) solo con «Calza en todo, también el precio»; ámbar (`--color-ambar`) si la prenda es la misma con algo
  distinto; neutro si es otra prenda (ya lo hace `.vsr-veredicto[data-tono]`). «Sugerida»: el chip verde de siempre (`.vsr-sug`).
- Sin rojo en la pantalla salvo error (la guía de foco nunca usa rojo, ADR-0284).

## Estados (de /milimetro)
| Estado | La venta de turno | Una tarjeta de prenda | «Regularizar» |
|---|---|---|---|
| default | placa con la venta | borde `sand`, veredicto | aparece al elegir prenda |
| hover | — | borde taupe, sube 3 px (ya existe, dentro de `(hover: hover)`) | `.mov-boton` |
| focus-visible | ‹ › con el anillo de `--foco-*` | anillo de `--foco-*` | anillo |
| active | — | `scale` de `.mov-boton` no: la tarjeta marca elegida | onda |
| selected | — | `aria-pressed="true"`: borde tinta y «Elegida» en vez de «Es esta» (no solo color) | — |
| disabled | ‹ en la primera, › en la última, con `disabled` | mientras guarda (`guardando`) | `<Boton confirma>`: no se apaga por lo que falta |
| loading | — | — | `<Boton cargando>` «Guardando…» |
| error | el error de la base con `avisar.error`; «otra persona ya la regularizó» relee la lista | — | — |
| read-only | no aplica: lo regularizado sigue en «Regularizadas» con su `ResumenResuelta` | — | — |
| vacío | «Todo cuadrado» si no queda ninguna; con filtros, el vacío de siempre | «Ninguna calza»: el buscador abajo | — |
| quieto | sin animación de paso; el cambio de venta es inmediato | sin subir 3 px | el hilo de «Guardando…» sigue (señal) |

## Movimiento
- Al pasar a la siguiente: la venta entra con un fundido de `--t-cambio` y `--ease-cayla`; sin animación con `data-movimiento="quieto"` (ADR-0625).
  Nada en bucle. El sello «Unidas» del puente se conserva (ya existe).

## Texto
- «Venta 3 de 12» (sin «·»); ‹ › con `aria-label` «Venta anterior» y «Venta siguiente».
- Rótulos de la venta: «Se vendió», «Talla», «Color», «cobrado»; quién y cuándo en una frase: «Micaela, el sábado 29 a las 9:42».
- En la tarjeta: «Es esta» o «Elegida». El veredicto es el de `veredictoDe`.
- Atajos: ← → cambian de venta (no si se escribe en un campo).

## Accesibilidad
- 2.1.1 Teclado: ‹ › y ← → (ignorados dentro de un campo). Se verifica con teclado en local.
- 4.1.2: la tarjeta elegida con `aria-pressed`; la cifra «Venta 3 de 12» en un `aria-live="polite"`.
- 1.4.3: contraste de los textos sobre la placa (lo mide `tema:auditar` al cerrar).

## Fuentes
- [Práctica] Una tarea por pantalla (Odoo conciliación bancaria, un movimiento a la vez con sus candidatas: referencia de `/innovar`, mirada A).
- Regla del repo: «Una función, una pieza» (ADR-0358), «Guía de foco» (ADR-0284), «Poco texto a la vista».

## Propuestas
- Ninguna que cambie una regla.
