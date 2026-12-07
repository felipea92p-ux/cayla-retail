## ⌨️ Hojas: el foco vuelve a quien abrió la hoja (2026-12-07, ADR-0736) — solo web, sin migración; rama `claude/modal-devuelve-el-foco`

Pedido por la actividad 3d de ADR-0734: que `<Modal>` devuelva el foco a quien la abrió al cerrarse, sin que cada pantalla lo pida.

- [x] **Causa:** `<Modal>` no tiene disparador (es controlada), así que Radix intentaba devolverle el foco a uno que no existe y el foco
  caía en `<body>`. De 448 usos (336 archivos, más 6 de `<ModalRuta>`), solo los 81 que pasaban `alCerrarEnfocar` (63 archivos) lo
  resolvían.
- [x] **Arreglo:** `lib/hojas-foco-de-vuelta.ts` decide (puro: `cadenaAlAbrir`, `aQuienDevolverElFoco`) y
  `components/ui/useFocoDeVuelta.ts` le pregunta al documento: recuerda a quien abrió en el primer render, devuelve el foco solo si se
  perdió, sigue la cadena si quien abrió se fue con otra hoja, no hace nada en el ensayo del modo estricto. `<Modal>` la llama sin
  cambiar sus props.
- [x] **`MenuAcciones`:** el foco vuelve al «⋯» antes de la acción (el «menú de acciones» de WAI-ARIA), para que la hoja que abre lo
  recuerde.
- [x] **`ComboBuscable`:** con el foco que vuelve no despliega su lista (`esFocoQueVuelve()`); lo encontró la medición en el navegador.
- [x] **Pruebas y medición:** 15 casos de la decisión en `lib/hojas-foco-de-vuelta.test.ts`. En el navegador local, antes (código de `main`) y después:
  hoja sin destino, con `alCerrarEnfocar`, dos apiladas, menú, paso reemplazado, Vender, `<ModalRuta>` y combo, con teclado, mouse y
  dedo, en claro y en oscuro. `/milimetro auditar`: 0 graves, 1 media corregida.
- [x] **Candado** (la segunda mitad de `lib/hojas-foco-de-vuelta.test.ts`, con el OK de Felipe): toda pieza que arme su propio
  `Dialog.Content` llama a `useFocoDeVuelta` (`enlazar` en el ref, `alCerrar` en `onCloseAutoFocus`); la deuda (`FALTAN`: solo `Cajon`)
  solo baja. Comprobado que atrapa una hoja sin el gancho, un `onCloseAutoFocus` que no es el suyo y una entrada vieja en `FALTAN`.
- [x] **`<Cajon>` devuelve el foco** (15 usos en 15 archivos, contados de nuevo; antes decía 20 en 18): hecho en la rama `claude/cajon-devuelve-el-foco` (su backlog:
  `docs/backlog/2026-12-07-cajon-devuelve-el-foco.md`); salió de `FALTAN`, que quedó vacía. `CapaDeFiltro` no entra: es un `Popover` de
  Radix, que ya devuelve el foco a su disparador.
- [ ] **«¿Salir sin guardar?» sobre otra hoja abre con el foco en «Salir sin guardar»** (heredado, medido igual en `main`): el
  `autoFocus` de «Seguir editando» corre mientras la trampa de foco de la hoja de abajo sigue activa y se lo quita; después Radix enfoca
  lo primero. Un Enter sin mirar descarta lo anotado. Idea: que `<Modal>` respete el `autoFocus` de su contenido en `onOpenAutoFocus`.
- [ ] **Limpiar `alCerrarEnfocar` que apuntan a quien abrió:** ya sobran (no hacen daño); una pasada que los quite deja el prop solo
  para «otro destino».
- [ ] **Medir en aparatos reales:** el teclado en pantalla de Android al volverle el foco a un campo de texto (el combo que crea), y
  Safari/WebKit con teclado.
- [ ] **CAYLA Dynamic:** `components/ui/` es de las dos apps; queda como tarea allá (lo que cambia está al final de ADR-0736).
