## 🧵 La hoja que sigue al dedo y el menú que se despliega, sin entrecortarse (2026-12-26, ADR-0778) — solo web, sin migración; rama `claude/modal-scroll-mobile-responsive-545486`

- [x] Medido antes de tocar: Chromium a 375 × 812, táctil, procesador 4× más lento y sin tarjeta gráfica, con un dedo enviado por el
      protocolo del navegador. Bajar «Registrar cliente» con el dedo: 34 cuadros/s, 48 tirones, 775 elementos rehechos por cuadro.
- [x] Después, la misma medición: 56 cuadros/s, 8 tirones y 4 elementos rehechos por cuadro; el paseo de 2 s, de 160 tirones a 15.
- [x] `[style]` fuera del `:has()` de la tabla de Finanzas (`fin-tabla-ancho-propio`). Comprobado en caliente: una escritura de estilo
      rehacía 680 de 692 elementos; sin la regla, 1 o 2.
- [x] Tres reglas que rehacían la página entera, reescritas sin cambiar a quién alcanzan: la pieza de una campaña (`lc-pieza-con-toque`)
      y el documento del cobro (`> :not(:only-child)`). El rótulo de la sede en Vender del celular se nombra (`data-marco-sede-rotulo`).
- [x] La hoja no lleva lente ni ancla bajo 640 px (`Modal.tsx`); en escritorio la lente sigue (comprobado a 1440 px: activa).
- [x] Prueba `lib/fluidez-selectores.test.ts` (10 casos) y los comandos `fluidez:selectores` y `fluidez:medir`. Regla en
      `.claude/rules/fluidez.md` y su fila en el índice de `CLAUDE.md`.
- [x] Visto a 375 px con animaciones encendidas: la hoja sigue al dedo, vuelve si se suelta antes del tercio, se cierra con un tirón y
      lo de atrás queda sin estilos; el menú despliega su grupo; la cabecera de Vender dibuja «Tienda Trujillo» en su píldora. Sin
      errores de consola.
- [ ] **Sin probar en el iPhone ni en el motor de Safari.** Esta Mac no tiene Xcode ni el WebKit de Playwright. Si ahí sigue
      entrecortado, lo siguiente es medir en WebKit (el gesto de la hoja: `useHojaArrastre`).
- [ ] Siete reglas con un `:has()` seguido de una etiqueta (`b`, `h2`, `li`, `svg` y los tres «a lo que llega el Tab no queda bajo el
      pie»): alcanzan a todos los elementos de esa etiqueta. Contadas en `ETIQUETA_PENDIENTES`; la lista solo baja.
- [ ] Al abrir y al cerrar una hoja la página se rehace una vez (Radix apaga los clics del `<body>`, y la regla del velo mira a su
      hermana con `:has()`): no es el arrastre, queda anotado.
- [ ] Dynamic: quitar la lente y el ancla de la hoja bajo 640 px y pasar sus hojas de estilo por `fluidez/selectores.mjs`.
