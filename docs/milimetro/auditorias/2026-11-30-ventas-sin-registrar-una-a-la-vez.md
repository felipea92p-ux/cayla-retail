# Auditoría al milímetro — Ventas sin registrar «Una a la vez» (`/inventario/por-regularizar`) · 2026-11-30 · `claude/regularizar-prendas-sin-registrar-781fa6`

Medido en local (base compartida del seed, cuenta Admin, Tienda Lima con 4 ventas sin registrar inventadas) con los medidores de
`/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, cargados como `<script>` desde una carpeta temporal del servidor
de maquetas (borrada después), sobre la pantalla entera a 1440 × 900 en claro y quieto (de fábrica); el contraste en claro y oscuro con
`tema:auditar`. Ficha de diseño: `docs/milimetro/ventas-sin-registrar-una-a-la-vez.md`.

Resumen: **1 grave (arreglado) · 0 medias · 3 leves (2 arregladas)** · lo heredado de piezas anteriores, abajo.

## Hallazgos

| # | Severidad | Qué | Dónde | Medido | Regla | Estado |
|---|---|---|---|---|---|---|
| 1 | Grave | La diferencia de precio sobre la foto de una prenda sin unidades no se lee | `.vsr-dif` dentro de `.vsr-ct[data-sin-unidades] .vsr-ct-foto` | 2,56:1 en claro, 4,37:1 en oscuro (mín. 4,5) | [Norma] WCAG 1.4.3 | Arreglado: la opacidad 0,6 apaga solo la foto, no las etiquetas (`ventas-sin-registrar.css`); `tema:auditar` vuelve con 0 en oscuro |
| 2 | Leve | Texto de lectura a 13 px en «Una a la vez» | «Aquí aparece la prenda que elijas» (`.vsr-sl-vacio`) y «Búscala entre todas las prendas del catálogo» | 13 px | regla del repo (ADR-0691: lo que se lee no baja de 14) | Arreglado: 14 px dentro de `.vsr-turno` |
| 3 | Leve | Párrafo de 146 caracteres por línea | aviso de la cola de arranque (`PorRegularizarLista`, `ul` de avisos) | ≈146 por línea | [Práctica] medida 45–80 | Arreglado: `max-w-prose` |
| 4 | Leve | `CifraQueCuenta` de la franja arranca en 0 aunque las animaciones estén apagadas | `FranjaAvance` | se vio «0 ventas por identificar» un instante | ADR-0625 (quieto es quieto) | Pendiente, anotado en `docs/backlog/2026-11-30-regularizar-prendas-sin-registrar-781fa6.md` |

## Lo que salió limpio
- Estados (`/milimetro`): 0 hover fuera de `(hover: hover)` nuevos, 0 apagados sin motivo, 0 «Cargando…» a mano, 0 bucles.
- Movimiento: 0 animaciones en quieto; la entrada de la venta (`vsr-tn-entra`, `--t-cambio`) se apaga con quieto y con `prefers-reduced-motion`.
- Textos: sin fallas medibles. Cifras: todas las que piden `tabular-nums` lo tienen.
- Espacio: 0 blancos bajo 24 px que fallen AA.

## Heredado (de antes de este PR, no se tocó)
- La píldora «Pendientes» elegida sale 1,07:1 en `tema:auditar`: está sobre el vidrio con degradado y el medidor no ve su fondo real (`imagen: true`); es la píldora decidida (`pildora-cayla[aria-pressed]`), que mide `lib/vidrio-contraste.test.ts`.
- 96 valores de espacio fuera de la escala de 4, casi todos en piezas de la mesa de ADR-0360 (`.vsr-sug`, `.vsr-dif`, `barra-avance`).

## Lo que no se midió
- El anillo de foco recorrido con `{ foco: true }` y el medidor de gráficos (no hay gráficos en la pantalla).
- 375 px con los medidores (sí se recorrió la guía a 375 px en oscuro y se midió que no desborda).
