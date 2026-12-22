## 🏷️ Prendas en consignación de BHKM (2026-12-21 y 22) — paso 1 construido en local, **no está en producción**; rama `claude/cayla-consignment-labeling-36db4c`

Análisis y decisiones de negocio de Felipe en `docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md`.

- [x] Decisiones de Felipe: 100 % al dueño, CAYLA pone el IGV (confirmado con el número), descuento lo asume el dueño, saldo acumulado que se paga al venir, etiqueta «BHKM» con categoría, talla, color y precio, devoluciones y cambios como cualquier prenda, pérdida a precio de etiqueta y nada suma a las cifras de CAYLA.
- [x] OK de Felipe al camino A («Prenda BHKM»: una fila por prenda física, fuera del catálogo y del stock) — «Sí, el paso 1» y «Sí, empieza» (ADR-0751).
- [ ] Contador: qué papel respalda el pago a BHKM, si el IGV asumido es gasto (64x) y si la deuda va a la 46 o a la 47 (antes del paso 2).
- [x] Paso 1: etiquetar e imprimir (`/recibir/consignacion`, ADR-0751): guardar una tanda, la etiqueta «BHKM», corregir y anular con historia, imprimir desde el celular por la cola del almacén. 90/90 en `pnpm pruebas:consignacion`.
- [x] **Producción:** `20261222013000_prendas_en_consignacion.sql` pegada el 2026-12-22 (por Claude, a pedido de Felipe): la PARTE 1 y después la PARTE 2, cada una en su transacción; verificado que los 9 md5 son iguales a los del repo, la columna `consignadas` y los candados de la cola. Falta fusionar #2170 para publicar la web.
- [ ] **Diccionario de datos:** refrescar la foto de producción (`pnpm datos:refrescar`, `docs/datos/generado/COMO-REFRESCAR.md`; la foto es del 2026-12-10, así que trae también lo pegado por otros PR) y después `pnpm datos:generar:produccion`, `pnpm datos:aviario` (las tres tablas nuevas necesitan su pájaro) y `pnpm datos:comparar`.
- [x] `/chaos` (semilla 2212): los dos de gravedad 2 cerrados con el OK de Felipe, con su prueba y el mismo ataque repetido (la tanda es de su sede: `key` por sede + `useSalidaSinGuardar`; el precio con `leerMontoPlata`, ADR-0419).
- [x] `/formidable`: los 3 cambios hechos con el OK de Felipe y medidos (leyes 7,5 → 8,0; oficio 7 → 8). Falta repetir la prueba ciega o, mejor, probar con una colaboradora real.
- [ ] `/milimetro`, 3 leves sin tocar (esperan a Felipe): la proximidad a 375 px en «Etiquetar», «Todavía no cambiaste nada.» en verde al pie de Corregir, y los montos de 4 cifras sin separador de miles en la tanda y en «En tienda» (`docs/milimetro/auditorias/2026-12-22-prendas-de-bhkm.md`).
- [ ] Probar con una colaboradora real (la prueba ciega de `/formidable` fue con un agente) y en la Brother real con el ayudante de la Mac y de Windows.
- [ ] Paso 2: vender y la plata, juntos (parche de `registrar_venta`, `fn_asientos_consignacion`, `fn_item_no_es_de_cayla` en 31 funciones). Antes de la primera venta de BHKM y antes de cerrar el mes.
- [ ] Paso 3: devoluciones, cambios y anulaciones.
- [ ] Paso 4: pagar (efectivo del cajón o transferencia), liquidación, devolver al dueño y marcar perdida.
- [ ] Paso 5: el conteo y el cuadre de piso reconocen un código BHKM.
- [ ] Coordinar con el PR #2164 (estación de etiquetas y ayudante de Windows) si sigue abierto: este paso toca `components/impresion/colaDelAlmacen.ts` y `EstacionDeEtiquetasActiva.tsx`.
