## ⌨️ Hojas: el cajón también devuelve el foco (2026-12-07, ADR-0736 actualización) — solo web, sin migración; rama `claude/cajon-devuelve-el-foco`

Sigue a `claude/modal-devuelve-el-foco` (#2120, fusionado, y el candado en #2122): `<Cajon>` era la última pieza de `FALTAN`.

- [x] **`<Cajon>`** llama a `useFocoDeVuelta` como `<Modal>` (`enlazar` en el ref, `alCerrar` en `onCloseAutoFocus`); su API no cambia.
  Salió de `FALTAN`, que quedó vacía (el candado lo exige).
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
