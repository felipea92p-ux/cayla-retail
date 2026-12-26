---
paths:
  - "apps/web/app/**/*.css"
  - "apps/web/fluidez/**"
  - "apps/web/components/ui/Modal.tsx"
  - "apps/web/components/ui/useHojaArrastre.ts"
  - "apps/web/components/ui/fondoDeLaHoja.ts"
---

## Ningún selector hace rehacer la página (regla — ADR-0778, Felipe 2026-12-26)

**Felipe, bajando una hoja con el dedo: «se entrecorta todo y eso se ve horrible».** Medido a 375 px: en cada cuadro el navegador rehacía el
estilo de 680 de los 692 elementos de la página. No era el desenfoque: eran dos formas de escribir un selector. Vale para toda hoja de
estilos nueva o editada:

1. **Nunca `[style]` en un selector** (ni `[style*="…"]`, ni en una variante a mano de Tailwind). Un selector que mira el atributo `style`
   dentro de un `:has()` hace que CADA estilo escrito desde código (`el.style.transform = …`: la hoja que sigue al dedo, lo de atrás que
   se aleja, la marca del menú, una cifra que cuenta) rehaga la página entera. Lo que una pieza quiere decir con su `style`, lo dice con
   una clase.
2. **Después de un `:has()`, el último tramo nombra una clase, un id o un atributo.** `.tarjeta:has(> .toque) > *` y
   `.fila:has(.x) > :not(.y)` hacen que tocar un grupo del menú (`aria-expanded`), abrir una hoja (`aria-hidden`) o enfocar un campo
   rehaga la página entera, en TODAS las pantallas, no solo donde vive esa regla. Un último tramo que solo nombra una etiqueta (`span`,
   `button`) alcanza a todos los de esa etiqueta. Se arregla casi siempre de una de dos formas: **que lo diga quien lo sabe** (el
   componente pone una clase y el `:has()` sobra) o **llevar el `:has()` al último tramo** (`.caja > :not(:only-child)` en vez de
   `.caja:has(> :nth-child(2)) > *`). Un `:has()` en el último tramo (`.caja:has(.x) { … }`) no cuesta: solo se rehace ese elemento.
   `<html>`, `<body>` y `<main>` cuentan como nombrados (hay uno solo). Lo que solo vale al imprimir (`@media print`) no cuenta.
3. **Una hoja no lleva `anchor-name` mientras se mueve.** El ancla de la lente (ADR-0681) cuesta un recálculo de posiciones y dos pintados
   por cada cuadro en que la hoja se mueve: bajo 640 px `<Modal>` no dibuja ni la lente ni el ancla. Una pieza nueva que se ancle a algo que
   se mueve con el dedo, tampoco.

**Cómo se hace cumplir:** `apps/web/lib/fluidez-selectores.test.ts`, con `apps/web/fluidez/selectores.mjs` como definición única
(`pnpm --filter web fluidez:selectores` lista lo que hay). Cero con `[style]` y cero que rehagan la página entera; los que alcanzan a toda
una etiqueta y venían de antes están en `ETIQUETA_PENDIENTES`, una lista que solo baja. Lo que de verdad necesita la forma ancha lo dice
justo arriba de su regla: `/* has-ancho: <por qué, 10 letras o más> */`.

**Cómo se mide** (antes de dar por buena una pieza que se mueve con el dedo o que anima escribiendo estilos desde código):
`pnpm --filter web fluidez:medir` (solo contra localhost, con la cuenta del seed). Manda un dedo de verdad por el protocolo del
navegador y dice a cuántos elementos les rehace el estilo cada cuadro: mover una hoja debe dar 4 o 5. Los conteos no dependen de la
máquina; los cuadros por segundo sí, y solo sirven para comparar dos corridas seguidas. **Chromium no es Safari:** lo que toque el gesto
de la hoja o del menú se prueba también en un iPhone (ADR-0715 midió el velo en WebKit).
