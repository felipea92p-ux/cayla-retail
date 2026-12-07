## ⌨️ Hojas: el cajón vuelve a la fila que se miraba (2026-12-07, ADR-0736 actualización (2)) — solo web, sin migración; rama `claude/cajon-vuelve-a-la-fila-mirada`

Sigue a `claude/cajon-devuelve-el-foco` (#2125, fusionado), que dejó pendientes Libro de reclamaciones y Recomendaciones.

- [x] **Libro de reclamaciones y Recomendaciones piden la fila del registro que se miraba** (`LibroPantalla.tsx` → `HojaCajon.tsx`,
  `RecomendacionesPantalla.tsx` → `RecomendacionHoja.tsx`): la anotan en su `cerrar`, la vacían en su `abrir` y se la pasan a `<Cajon>`
  como `alCerrarEnfocar`. Medido: ↓ ↓ ↓ y Escape, la 4 (antes la 1); cruzando de página, la que se miraba (antes `<body>`); con mouse,
  sin anillo; a 375 px con dedo y con «atrás», sin anillo y a la vista.
- [x] **Vigía en `lib/hojas-foco-de-vuelta.test.ts`:** todo elemento que recibe `navegacion=` u `onNavegar=` recibe también
  `alCerrarEnfocar=` (deuda en `SIN_VUELTA_A_LA_FILA`, solo baja), y ningún `setTimeout`/`requestAnimationFrame`/`queueMicrotask` devuelve
  el foco preguntando por `activeElement` y `document.body` (reconoce el código viejo de Tráfico).
- [x] **ADR-0736 corregido:** los cajones que pasan de registro son ocho, no tres.
- [ ] **Las cinco pantallas de `SIN_VUELTA_A_LA_FILA`**, con su cajón: Movimientos (`MovimientosLista.tsx` → `CajonMovimiento.tsx`),
  Gastos (`GastosPanel.tsx`), Por pagar (`PorPagarLista.tsx` → `PorPagarVistaRapida.tsx`), Proveedores (`ProveedoresPanel.tsx` →
  `ProveedorVistaRapida.tsx`) y Recepciones (`RecepcionesCompraLista.tsx` → `RecepcionVistaRapida.tsx`). Hoy, al recorrer con ↑ ↓ y
  cerrar, el foco vuelve a la fila que abrió el cajón, o a `<body>` si las flechas cambiaron de página. El arreglo es el de Libro: anotar
  la fila en `cerrar` y pasarla; cada una sale de la lista al aprender (el vigía lo exige). Medir cada una con el teclado, como aquí.
- [ ] **Recomendaciones, abierta con el botón del nombre** (dentro de la fila) **y cerrada sin pasar de registro:** el foco queda en la
  fila, no en el botón (antes, en el botón). El mismo registro, una parada de Tab antes. Idea para decidir con Felipe: en
  `lib/hojas-foco-de-vuelta.ts`, si quien abrió sigue en el documento y vive dentro de lo pedido, gana quien abrió (es el punto exacto de
  ese lugar). Cambia el contrato de `alCerrarEnfocar` para todas las hojas que lo usan: antes, revisar una por una a qué apunta cada una.
- [ ] **El vigía no ve** la navegación pasada con `{...props}` o con otro nombre, ni un temporizador que llama a una función con nombre
  (ADR-0736, actualización (2), «SE ROMPE SI»). Si aparece un caso, se amplía la lectura.
