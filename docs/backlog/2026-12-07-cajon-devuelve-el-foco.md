## ⌨️ Hojas: el cajón también devuelve el foco (2026-12-07, ADR-0736 actualización) — solo web, sin migración; rama `claude/cajon-devuelve-el-foco`

Sigue a `claude/modal-devuelve-el-foco` (#2120, fusionado, y el candado en #2122): `<Cajon>` era la última pieza de `FALTAN`.

- [x] **`<Cajon>`** llama a `useFocoDeVuelta` como `<Modal>` (`enlazar` en el ref, `alCerrar` en `onCloseAutoFocus`) y suma
  `alCerrarEnfocar` (opcional), el de `<Modal>`, para otro destino. Salió de `FALTAN`, que quedó vacía (el candado lo exige).
- [x] **Tráfico no pierde su vuelta a la última prenda que se miró:** su cajón pasa de prenda con ↑ ↓ y un temporizador propio de 50 ms
  devolvía el foco a la fila de la última, solo si el foco se había perdido. El cajón ahora llega antes y el temporizador ya no hacía
  nada: medido, caía en la prenda que abrió el cajón (la 1, no la 4). Ahora le pide la fila con `alCerrarEnfocar` y el temporizador se
  borró (`trafico/usePrendaAbierta.tsx`). Medido después con la tabla real: la 4 con teclado y con mouse; sin flechas, la que abrió.
- [x] **Libro de reclamaciones y Recomendaciones, después de pasar de registro con ↑ ↓:** al cerrar, el foco vuelve a la fila que abrió el
  cajón, no a la del registro que se miraba (antes caía en `<body>`: no es una regresión). Arreglo, como Tráfico: anotar al cerrar la fila
  del registro abierto y pasarla como `alCerrarEnfocar` (`LibroPantalla.tsx`, `RecomendacionesPantalla.tsx`). **Hecho en
  `claude/cajon-vuelve-a-la-fila-mirada`**; ahí siguen las otras cinco pantallas que pasan de registro.
- [x] **El gancho devuelve el mismo objeto mientras la hoja vive** (`useMemo`, como `useHojaArrastre`): desde #2120 el `ponerHoja` de
  `<Modal>` cambiaba en cada redibujo. No rearmaba el arrastre porque Radix fija el ref de la hoja (`Presence`); ahora no depende de eso.
- [x] **Medido** con el teclado, antes y después: con velo, sin velo (foco afuera y adentro), una hoja abierta desde el cajón (se cierra
  sola, o las dos a la vez); con mouse; en oscuro; con animaciones (el foco llega a los 251 ms); a 375 px con dedo y con «atrás».
  `/milimetro auditar`: 0 graves, 0 medias, 0 leves.
- [ ] **Cajón sin velo, cuando el foco pasa a otra fila y después entra al cajón:** al cerrarse vuelve a la fila que lo abrió, no a la
  última. Hoy ningún cajón usa `velo={false}`; si alguno lo usa, se mira de nuevo (idea: al entrar el foco al cajón, recordar de dónde
  vino).
- [ ] **Bajar el cajón con el dedo y Safari/WebKit**: sin medir aquí (el panel manda clics, no gestos). El gesto usa el mismo camino que
  la ×; Safari ya está en el backlog de `claude/modal-devuelve-el-foco` («Medir en aparatos reales»).
- [ ] **CAYLA Dynamic:** `components/ui/` es de las dos apps; queda como tarea allá (lo que cambia está al final de ADR-0736).
