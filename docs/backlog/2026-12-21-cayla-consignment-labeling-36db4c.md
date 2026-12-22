## 🏷️ Prendas en consignación de BHKM (2026-12-21 y 22) — paso 1 construido en local, **no está en producción**; rama `claude/cayla-consignment-labeling-36db4c`

Análisis y decisiones de negocio de Felipe en `docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md`.

- [x] Decisiones de Felipe: 100 % al dueño, CAYLA pone el IGV (confirmado con el número), descuento lo asume el dueño, saldo acumulado que se paga al venir, etiqueta «BHKM» con categoría, talla, color y precio, devoluciones y cambios como cualquier prenda, pérdida a precio de etiqueta y nada suma a las cifras de CAYLA.
- [x] OK de Felipe al camino A («Prenda BHKM»: una fila por prenda física, fuera del catálogo y del stock) — «Sí, el paso 1» y «Sí, empieza» (ADR-0751).
- [ ] Contador: qué papel respalda el pago a BHKM, si el IGV asumido es gasto (64x) y si la deuda va a la 46 o a la 47 (antes del paso 2).
- [x] Paso 1: etiquetar e imprimir (`/recibir/consignacion`, ADR-0751): guardar una tanda, la etiqueta «BHKM», corregir y anular con historia, imprimir desde el celular por la cola del almacén. 90/90 en `pnpm pruebas:consignacion`.
- [ ] **Producción (Felipe):** pegar `supabase/migrations/20261222013000_prendas_en_consignacion.sql` en el SQL Editor en dos pegados, **primero la PARTE 1 y después la PARTE 2** (la 2 necesita la cola de etiquetas `20261221215000`, que ya está, y aborta sola si `tomar_etiquetas` cambió); después se publica la web. Las tablas nuevas entran al diccionario (`pnpm datos:generar:produccion`) recién cuando estén en producción.
- [ ] `/chaos` (semilla 2212), dos hallazgos de gravedad 2 esperan el OK de Felipe: cambiar de sede con una tanda armada la guarda en la sede nueva sin preguntar (arreglo: `key` por sede + `useSalidaSinGuardar`, como Recibir), y el precio «1,299.50» / «1.299,50» queda en S/ 1.29 (arreglo: leerlo con `leerMontoPlata`, ADR-0419).
- [ ] `/milimetro` (3 leves) y `/formidable` (3 cambios propuestos): esperan el OK de Felipe; informes en `docs/milimetro/auditorias/2026-12-22-prendas-de-bhkm.md` y `docs/formidable/recibir-consignacion.md`.
- [ ] Probar con una colaboradora real (la prueba ciega de `/formidable` fue con un agente) y en la Brother real con el ayudante de la Mac y de Windows.
- [ ] Paso 2: vender y la plata, juntos (parche de `registrar_venta`, `fn_asientos_consignacion`, `fn_item_no_es_de_cayla` en 31 funciones). Antes de la primera venta de BHKM y antes de cerrar el mes.
- [ ] Paso 3: devoluciones, cambios y anulaciones.
- [ ] Paso 4: pagar (efectivo del cajón o transferencia), liquidación, devolver al dueño y marcar perdida.
- [ ] Paso 5: el conteo y el cuadre de piso reconocen un código BHKM.
- [ ] Coordinar con el PR #2164 (estación de etiquetas y ayudante de Windows) si sigue abierto: este paso toca `components/impresion/colaDelAlmacen.ts` y `EstacionDeEtiquetasActiva.tsx`.
