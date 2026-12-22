# Auditoría al milímetro — Recibir ▸ Prendas de BHKM (`/recibir/consignacion`, Corregir y Anular) — 2026-12-22, rama `claude/cayla-consignment-labeling-36db4c`

Medido en local (`localhost:3110`, cuenta de prueba Felipe en Tienda Lima, base local con 13 prendas de BHKM en tienda) con los medidores de
`/milimetro` (estados, y una segunda pasada con `foco: true`), `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, cada archivo
`.claude/skills/*/referencia/medir.js` entero, corrido con Playwright en Chromium (el mismo navegador y el mismo código que pegarlo en
`javascript_tool`). Vistas: 1440 × 900 claro con movimiento, 375 × 812 claro, 1440 oscuro, 1440 quieto, y las hojas Corregir y Anular a 1440
(Anular también a 375). Con el dedo: `tacto:medir` (todo se toca en 44 px o más). En oscuro: `tema:auditar` con dos cuentas y los tres
escenarios nuevos (`consignacion.mas`, `.corregir`, `.anular`): 0 hallazgos solo en oscuro.
Resumen: 0 graves, 0 medias y 3 leves abiertas; corregidas en el camino 1 grave (la guardia del Enter en Corregir y Anular) y 1 media (el estado de la cola con otra pieza que sus hermanas).

## Piezas (el árbol de `/milimetro`)
- Cabecera `<EncabezadoPagina>` con su `<Volver>`; el estado de la cola del almacén va en su `pie` con `<Chip>` (pizarra en la cola, verde
  impresa, ámbar con «Reintentar»), igual que Etiquetas de precio y Rótulos.
- «Imprimir en el almacén»: `<Interruptor>` en una `vd-placa`, calcado de Etiquetas de precio (`components/ImprimirEtiquetasPrecio.tsx:380`).
- Campos: `ComboBuscable` (categoría y color), `pildora-cayla` (talla), `CampoMonto` con sus chips de precios usados, guía de foco
  (`CampoGuiado` + `PieGuia`), `<Boton confirma cargando>`; la tanda y «En tienda» en `<Tabla>` con `fila()`, `<LineaDeDatos>`,
  `<PasoCantidad>`, `<BotonImprimir>` y `<MenuAcciones>`; las hojas en `<Modal>` con `<AvisoNoSeDeshace>` en Anular.
- Nada nuevo en `vidrio/` ni en `components/ui/`: no cambia el diseño de Dynamic.

## Medido
- **Estados:** 0 apagados sin motivo, 0 ocupados que se puedan pulsar, 0 selecciones que solo dice ARIA, 0 errores sin su campo, 0 controles sin
  nombre, 0 bucles. **Foco:** 57 controles: 0 sin anillo, 0 con el anillo flojo, 0 tapados.
- **Contraste (`/color`):** 0 textos que fallan de 51 a la vista en claro; en oscuro, 0 (5 en «segunda mirada» APCA que pasan WCAG: el «S/» del
  campo, el rol del marco y la nota del ayudante, ninguno de esta pantalla).
- **Letra:** 0 lecturas bajo 14 px, 0 etiquetas bajo 13, cinco tamaños (13 · 14 · 16 · 21 · 46), cifras de la tabla en `tabular-nums`.
- **Espacio:** 0 blancos bajo 24 px que fallen, 0 radios invertidos, controles de 40 px (44 con el dedo).
- **Movimiento:** 26 animaciones con movimiento, todo quieto a los 3,97 s; 0 bucles. Quieto: 0.

## Graves
Ninguna abierta. Corregida en el camino: Corregir y Anular nacieron sin la guardia del Enter (`lib/enter-no-guarda.test.ts`): un Enter en el
motivo «Otro» anulaba la etiqueta, que no se deshace. Ahora llevan `onKeyDown={enterNoGuarda}` (commit `418ea5f16`), probado con teclado.

## Medias
Ninguna abierta. Corregida en el camino: el estado de lo mandado a la cola del almacén se decía con un aviso de esquina («en la cola») y un
`<Aviso>` rojo (el error), mientras Etiquetas de precio y Rótulos lo dicen con el `<Chip>` de `caraDelPedido` en el `pie` de la cabecera. Una
función, una pieza (ADR-0358): ahora es el mismo chip (commit `199e7b769`), probado a 375 px con la red cortada, en la cola e impresa.

## Leves
1. **Proximidad a 375 px:** dentro de «Etiquetar», los campos se separan 24 px entre sí y quedan a 16 px del título: el bloque se lee menos junto
   que su borde. `div.mt-4` en `components/consignacion/EtiquetarPrendas.tsx` — medido adentro 24 > afuera 16 — `[Práctica]` Gestalt
   (proximidad) — va a `/espacio`.
2. **«Todavía no cambiaste nada.» en verde** al pie de Corregir: es el tono de «Todo listo», y lo que dice no es un logro.
   `components/consignacion/CorregirPrendaModal.tsx` (`PieGuia listo`) — `[Práctica]` — va a `/color` y `/formidable` (decidir si se calla o
   va en `text-secundario`).
3. **Montos de 4 cifras sin separador de miles** en la tanda y en «En tienda» (`S/ 1299.50`, no `S/ 1,299.50`): `PrendasEnTienda.tsx:71`
   (`toFixed(2)`). El ERP no tiene un formato único de soles (hay varios, y algunos son así); con precios de prenda bajo S/ 1,000 no se ve —
   va a `/textos`.

## Decidido a propósito
- El papel de la etiqueta y su vista previa (`EtiquetaPrecio`): medidas en milímetros (11,3 · 4,5 · 4,9 · 5,7 · 6,8 · 2,3 · 83,1 · 1,5 ·
  7,6 px), «S/0.00» sin espacio (el «S/» va en su `<small>` con margen) y la banda «BHKM» con su espaciado: es papel que se imprime, no
  interfaz (`modo-oscuro.md`, punto 3).
- La placa de «Imprimir en el almacén» con 14 px arriba y abajo: la misma de Etiquetas de precio.
- `loading.tsx` con `<EsperaPantalla />` más la silueta en `animate-pulse`: el patrón de `recibir/loading.tsx`.

## Lo que el medidor marca y no es hallazgo
- `esperaEscritaAMano` en «Guardar e imprimir», «Guardar y reimprimir» y «Anular etiqueta»: es `<Boton cargando>` (la pieza de
  `accion.guardar`), que guarda «Guardando…» oculto para no cambiar de ancho. El medidor no mira si ese texto está oculto.
- `mayusculasAMano` en BHKM-0001…: son códigos, un dato.
- Las animaciones marcadas (el trazo de 520 y 900 ms de `<Vacio>` y del aviso del responsable, la lupa del combo con `ease`, el halo del
  campo, el Lienzo de 1 400 ms, el hilo de la guía) son de piezas del sistema.
- Los «heredados» de `tema:auditar` en `btn-primario`: su relleno es una imagen y el medidor lee el fondo de la página (1:1).

## Sin medir
- `/graficos`: la pantalla no tiene gráficos.
- El foco con `foco: true` solo a 1440 claro.
- Los estados que exigen guardar (Guardando…, Imprimiendo…, «No sabemos si se guardó», el chip de la cola) se probaron a mano en el
  navegador, no con el medidor. Doble clic y base caída: `/chaos` del mismo día (`docs/chaos/README.md`), que resistió.
