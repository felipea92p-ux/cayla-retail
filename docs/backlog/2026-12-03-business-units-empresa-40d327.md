## 🧵 El Taller como unidad de negocio (2026-12-03) — opción A aprobada el 2026-12-04 (ADR-0733); actividad 1 construida; rama `claude/business-units-empresa-40d327`

Informe: `docs/investigacion/2026-12-03-taller-unidad-de-negocio/reports/El Taller como unidad de negocio.md` (notas en `research_notes/`).
Cifras medidas en producción el 2026-12-03, entre 17:41 y 18:40 (Lima), solo lectura. Envejecen.
Corregido el mismo día: el Taller fija precio, elige qué fabricar, compra sus insumos y define su plantilla (Felipe). Por eso es un centro de utilidad, no un centro de costo.

**Respuestas de Felipe a las 13 preguntas (2026-12-04).** El Taller decide también el reparto a las sedes, sus máquinas y su local, así que es un **centro de inversión**. Fija solo el precio al que entrega (la etiqueta la fija la tienda) y lo calcula como su costo más un margen ligero. Producen 3 o 4 personas a tiempo completo, en régimen de microempresa (REMYPE). El alquiler de S/ 2,100 se paga desde octubre e incluye luz y agua. Las 299 prendas de «CAYLA SAC» las hizo el Taller, también antes de octubre. No pasaron por una orden porque registrarla es tedioso, la gente del Taller no sabe usar el sistema y el módulo llegó tarde. Hoy no le vende a nadie de afuera, pero se planea venderle al por mayor a otras tiendas cuando el sistema funcione y sea rentable.

- [x] Investigación de teoría (centros de responsabilidad, precio interno, marco peruano, costeo de un taller) y auditoría del ERP con cifras de producción.
- [x] Hallazgo medido: el proveedor «CAYLA SAC» tiene 299 prendas recibidas en TRU y LIM en noviembre, ninguna ligada a una orden. Su precio entra a `variantes.costo` (origen `compra`), pero la fila del Taller no tiene ese ingreso, así que el consolidado duplica la confección.
- [x] Felipe respondió las 13 preguntas (resumen arriba; detalle en la §8 del informe).
- [x] **Felipe eligió A (venta interna completa) el 2026-12-04**, con 9 actividades y las reglas del dinero del precio (ADR-0733).
- [x] **Actividad 1: el precio del Taller por modelo, con sugerido** (ADR-0733). Construida y probada en local: migración `20261204154000_precio_del_taller.sql`, `pnpm pruebas:precio-del-taller` (42 casos), tarjeta y hoja en la página de la orden, vistas a 375 px y en oscuro.
- [ ] **Felipe: OK para pegar `20261204154000_precio_del_taller.sql` en producción, antes de fusionar.** Después: `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
- [ ] Actividad 1, sin medir en el navegador: la hoja que se abre sola al guardar un lote en el almacén (hace falta una orden abierta con sus pasos hechos).
- [ ] Actividad 2: el traslado lleva el precio del Taller y el costo real por línea.
- [ ] Actividad 3: el ingreso del Taller se registra cuando la sede recibe; una falla devuelta lo revierte.
- [ ] Actividad 4: el consolidado quita el margen de lo que sigue sin venderse en las tiendas.
- [ ] Actividad 5: abrir y cerrar una orden desde el teléfono.
- [ ] Actividad 6: una sola puerta; Recibir deja de aceptar «CAYLA SAC».
- [ ] Actividad 7: el reparto con tres candados (abajo).
- [ ] Actividad 8: el Taller como centro de inversión (abajo); con ella, una pantalla para corregir el mes normal y el margen del Taller.
- [ ] Actividad 9: el Taller ve sus ventas en el teléfono.
- [ ] **ADR que reemplaza la decisión 8 de ADR-0730:** el reparto lo decide el Taller, no Felipe. Con eso el Taller podría fabricarse ingreso mandando prendas, y hacen falta tres candados: se abona contra un pedido de la sede, la sede puede devolver con reverso, y se abona lo menor entre lo pedido y lo recibido conforme. Una devolución por falla de confección revierte el ingreso.
- [ ] **Centro de inversión:** el alquiler y la depreciación pasan a ser costos que el Taller controla. Su medida suma cuánto rinde el capital que usa: máquinas, tela, avíos y prendas en su almacén.
- [x] **Precio sugerido del Taller (pedido de Felipe), hecho en la actividad 1 con lo que se puede medir hoy: costo de la orden, gasto del Taller por prenda de un mes normal y 10 %; «antes» y «afuera» van como referencia. Los minutos de su gente, el congelado por temporada y el tope de afuera quedan para cuando haya datos.** Lo pedido: al terminar una orden, el sistema propone el precio de cada prenda. Lo arma con lo que costó la orden (tela, avíos, servicios y **los minutos de su gente**), el promedio de prendas parecidas de antes y un margen. Sirve para la venta interna y para la mayorista de mañana. Se congela por modelo y temporada, y su tope es lo que cobra un confeccionista de afuera por algo parecido.
- [ ] **El Taller trabaja desde el teléfono:** todo lo del Taller se diseña primero a 375 px, con pocas palabras, para gente que no conoce el sistema. Si registrar sigue siendo tedioso, las prendas seguirán entrando por Recibir como «CAYLA SAC».
- [ ] **Felipe:** registrar el alquiler del Taller de octubre y noviembre (S/ 4,200, con luz y agua incluidas). La columna del Taller queda en octubre −12,564.42 y noviembre −9,791.14.
- [ ] **Felipe (Dynamic):** la persona de la planilla del Taller que tiene cuenta de Tienda LIM es del Taller, así que hay que corregir su sede base. La cuenta del Taller que cobra como Oficina TRU es de prueba, de quien desarrolla el sistema: se queda en Oficina TRU y no cuenta como gente del Taller.
- [ ] **Contador:** dos preguntas sobre los establecimientos anexos declarados ante SUNAT y el motivo de la guía de remisión hacia la tienda de Lima, antes del primer reparto. El detalle no va en este repo público.
- [ ] **Contador:** Felipe entiende que para valorizar el inventario basta el material. La NIC 2 (párr. 10 y 12) y el art. 20 de la LIR piden también la mano de obra directa y los costos indirectos de producción. El contador lleva su propio costo: hay que confirmar con él cuál usa.
- [ ] **Contador:** ¿el traslado del Taller a una sede va sin IGV, renta ni art. 32-A por ser el mismo RUC?
- [ ] ERP: `retail.ubicacion_datos_fiscales` no tiene columna para el código de anexo SUNAT de cada sede. Hace falta antes de emitir la primera guía del Taller.
- [ ] Traslado Taller → AQP vacío y «en tránsito» desde el 17-sep (prueba de la puesta en marcha): cerrarlo o anularlo con motivo.
- [ ] Una sola cifra de «costo del Taller por mes» (R8 de ADR-0400). Hoy, para noviembre, Estados financieros dice S/ 7,691.14 y Eficiencia S/ 7,498.83.
- [ ] Corregir los textos que dicen lo contrario: P-01 y D-31 («la tela la pone CAYLA»), ADR-0547, ADR-0275:28 («centro de costo»), ADR-0730 decisión 8 («Felipe aprueba el reparto»), `apps/web/lib/eficiencia-reglas.ts:11`, `docs/datos/modulos/10-produccion-del-taller.md:374-385`, `docs/datos/modulos/12-contabilidad.md` y `EstadoResultadosPanel.tsx:230`. Va junto con la decisión de Felipe, en su ADR.
