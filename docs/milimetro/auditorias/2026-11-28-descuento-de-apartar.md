# Al milímetro: el descuento de Apartar, con la hoja de Vender · 2026-11-28 · `claude/descuento-design-inconsistency-4830bf`

Auditoría (`auditar`, al terminar) del descuento de Apartados ▸ «Por apartar» después de pasarlo a las piezas del descuento de Vender
(`PanelDescuento`, `HojaDeDescuento`, `PieDeDescuento`; ADR-0584, act. 2026-11-28) y del «%» que vuelve a cada fila (`LineaDelTicket`).
Medido en local con la página de prueba de la maqueta: datos inventados, una base de mentira, sin producción, sin sesión y sin la base
compartida. Con los medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos` sobre la hoja
(`window.__milimetro.raiz`): 1440 × 900 en claro y en oscuro, quieto y vivo; 375 × 812 con el dedo.

Resumen: **1 hallazgo medio abierto** (el nombre de la prenda se corta en «¿A qué prendas?» y se lleva la talla); lo demás, sin hallazgos o decidido a propósito.

## Árbol (reglas 1–3)

- **Pieza del repo, sin dibujo nuevo:** la hoja del descuento de Vender tal cual (decidida por Felipe el 2026-11-02, maqueta
  `docs/maquetas/descuento-hoja-2026-11/`, «A · Hoja lateral»). En el escritorio, la hoja lateral sobre lo escaneado; en el celular y en
  «Editar apartado», `<Modal tamano="mediana" conCerrar>` con el mismo cuerpo y el mismo pie.
- **El único cambio en Vender:** `todo` («Todo el ticket» / «Todo el apartado») y la columna de la lista con `minmax(0, 1fr)`, para que el
  precio no se corte (`vidrio/vender.css`).

## Hallazgos

| # | Severidad | Qué | Dónde | Medido | Regla | A quién va |
|---|---|---|---|---|---|---|
| 1 | Media | El nombre de la prenda se corta con «…» y se pierde la talla: «Pantalón Cayla Lino, moka…» | `PanelDescuento.tsx:106` (`truncate`), con el nombre largo que le pasa Apartar (`prendaEntera`) | `textos/medir.js` · `cortados`: 2 de 2 filas, a 1440 y a 375 | `/textos`: un texto cortado no se lee · `[Práctica]` | Felipe: dos renglones en la fila (cambia también Vender) o la talla aparte |

## Decidido a propósito (no es hallazgo)

- **«S/59.90», sin espacio** (`textos/medir.js` · `montoMal`): es el formato del ERP desde V1 (`lib/money.ts:1`).
- **Espacio fuera de escala** (13, 14, 10,6 y 14,4 px en `.hoja-cobro-paso`, `.pv-desc-fila`, `.pv-desc-pie`): son los de la hoja de cobro y del
  descuento de Vender, de diseño propio («el cobro de Vender conserva…», `esquinas.md`), sin tocar en este PR.
- **El segmento «Porcentaje / Monto en S/»** cambia solo de color al elegirse (`color/medir.js`, 1,24:1 gota contra pozo): es `SegmentoDeslizante`,
  pieza decidida; lo elegido también se anuncia.
- **Sin animación de entrada:** la hoja se muestra de frente, como la de Vender (Felipe 2026-11-02, `vidrio/vender.css:488`). Las animaciones que
  midió `movimiento/medir.js` con el movimiento vivo son de lo que queda detrás (el vacío de lo escaneado y el fondo de la página de prueba).

## Medido sin hallazgos

- **Estados** (`milimetro/medir.js`, con y sin `foco`): 0 apagados sin motivo (el «Aplicar descuento» apagado dice debajo qué falta, con
  `aria-describedby`), 0 errores sin ligar, 0 etiquetas faltantes, 0 focos sin anillo ni tapados.
- **Color:** 45 textos medidos en claro y 45 en oscuro, 0 fallan WCAG; los 10 de «segunda mirada» APCA pasan de 6:1. 0 controles bajo 3:1.
- **Letra:** nada de lectura bajo 14 px, ninguna etiqueta bajo 13, cifras tabulares donde se piden.
- **Espacio:** 0 blancos bajo 24 px con mouse y 0 bajo 44 px con el dedo (375 px, `pointer: coarse`); 0 radios invertidos.

## Estados

Pieza: `PanelDescuento` + `PieDeDescuento` (Vender), rama del árbol: decidida.

| Estado | Qué se ve | Qué se anuncia | Cómo se midió |
|---|---|---|---|
| default | los tres pasos y el pie con «Quedaría en —» | la hoja se llama «Descuento» | `milimetro/medir.js` |
| hover | el de `btn-cayla`, `pildora-cayla` y la fila, solo con mouse | — | pieza decidida |
| focus-visible | el anillo de `btn-cayla`; en los campos, el halo | — | `medir.js { foco: true }` |
| active | el de `btn-cayla` (se encoge) | — | pieza decidida |
| selected | la casilla marcada y la píldora del % elegido | `aria-checked`, `aria-pressed` | `medir.js` · seleccion |
| disabled | «Aplicar descuento» apagado hasta tener cuánto y por qué, con el motivo debajo | `disabled` + `aria-describedby` | `medir.js` · apagados |
| loading | no aplica: aplicar no guarda; se guarda al apartar | — | — |
| error | lo dice el motivo bajo el botón; la base vuelve a exigirlo al apartar (`fn_exigir_descuento_manual`) | `aria-live="polite"` | recorrido |
| read-only | no aplica | — | — |
| vacío | «—» en «Quedaría en» y en el botón | — | captura |
| quieto | la hoja aparece igual (no tiene entrada); el ✓ de la casilla aparece sin dibujarse | — | `data-movimiento="quieto"` |

## Lo que no se midió

`tema:auditar`, `guias:recorrer` y «Editar apartado ▸ Descuento» en el navegador: piden la base local con una sesión. La hoja que sube es la
misma pieza que se midió en el celular.

## Capturas

- `capturas/2026-11-28-descuento-de-apartar/hoja-1440-claro.jpg`: la hoja lateral a 1440 px.
- `capturas/2026-11-28-descuento-de-apartar/hoja-1440-oscuro.jpg`: en oscuro.
- `capturas/2026-11-28-descuento-de-apartar/hoja-375.jpg`: la hoja que sube, a 375 px.
