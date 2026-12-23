# Auditoría al milímetro — Cambios ▸ con qué se paga la diferencia (`/cambios`, pasos 3 y 4) — 2026-12-22, rama `claude/wonderful-goodall-o5nzvc`

Segunda pasada el mismo día, con la diferencia partida entre dos medios (ADR-0753). Medido en local (base del seed, cuenta de líder en Tienda Lima) con los medidores de `/milimetro` (con `foco: true`), `/espacio`, `/tipografia`,
`/color` y `/textos`, enteros, corridos con Playwright en Chromium: 1440 claro y oscuro, y 375 claro. `/movimiento` no se corrió: la pieza no
trae movimiento nuevo.
Resumen: 0 graves, 0 medias y 0 leves abiertas de la pieza; corregida en el camino 1 grave (el anillo de foco de las fichas era rojo).

## Pieza (el árbol de `/milimetro`)
`<FichasMedioVarias>` es la misma ficha cuando se puede elegir más de una (botones con `aria-pressed`, todos con Tab), en el mismo archivo. Los montos usan `EntradaMonto`, la de la hoja de cobro, en la
`caja-campo` del sistema. Lo demás no es nuevo: `<FichasMedio>` (`components/ui/FichasMedio.tsx`), las fichas acostadas de la hoja de cobro de Vender que ya usan el gasto rápido,
Mis compras y los pedidos web, en lugar de un `Desplegable`. `components/CambioMedio.tsx` solo junta la pregunta y las fichas para los dos lugares
donde Cambios la hace: una prenda (paso «Reemplazo») y varias prendas (confirmación).

## Medido
- **Ficha:** 213 × 50 px a 1440, 95 × 50 a 1024 y 84 × 50 a 375; ningún nombre cortado («Transf.» en la ficha angosta); la página no se desborda.
- **Letra:** 13 px en la ficha (el piso de la escala) y 16 px en la pregunta.
- **Foco:** 6 fichas, ninguna sin anillo ni tapada. El anillo era `--color-rojo`, contra ADR-0351 («el foco nunca es rojo»); el combo que se
  reemplaza sí cumplía. Ahora `.hoja-cobro-medio:focus-visible` usa los tokens `--foco-*`: 15.4:1 en claro. Llega también a Vender y a las demás pantallas con fichas.
- **Con dos medios:** 8 controles, ninguno sin foco visible ni sin nombre; el cursor cae en el monto del segundo; a 375 px «(resto)» cabe en la línea y las cajas quedan alineadas.
- **Teclado:** todo se elige con Tab y Espacio. Con la caja cerrada y una diferencia en efectivo, «Revisar el cambio» deja
  el foco en la ficha «Efectivo»; con Yape, sigue.
- **Oscuro:** `tema:auditar` con el escenario nuevo `cambios.medio`, a 1440 y 375: 0 hallazgos solo en oscuro.

## No es de esta pieza (ya estaba)
«no queda aquí» en una talla sin stock mide 2.89:1 en claro (`CambioReemplazo.tsx`, `opacity-70` sobre el hueco punteado). No se tocó.

Capturas: `capturas/2026-12-22-cambios-medio-*.jpg`.
