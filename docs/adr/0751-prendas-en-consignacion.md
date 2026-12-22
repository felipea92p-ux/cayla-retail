# ADR-0751 — Prendas en consignación: una fila por prenda física, fuera del catálogo y del stock de CAYLA

- **Fecha:** 2026-12-21 y 2026-12-22 · **Decidió:** Felipe (diez decisiones de negocio en tres rondas de preguntas, «Sí, el paso 1» y «Sí,
  empieza» con la lista de cinco actividades) · **Estado:** paso 1 construido y verificado en local. **La migración
  `20261222013000_prendas_en_consignacion.sql` no está en producción:** dos partes que pega Felipe por separado y en orden (la 1, tablas y
  funciones nuevas; la 2, la cola del almacén), sin políticas, y después se publica la web. Los pasos 2 a 5 están en el análisis.
- **Análisis y decisiones:** `docs/investigacion/2026-12-21-prendas-en-consignacion-bhkm.md`. **Ficha:** `docs/milimetro/etiquetar-prendas-bhkm.md`.
- **Relacionados:** ADR-0179 (prenda sin registrar: vender sin catálogo con una centinela), ADR-0180 y ADR-0463 (la etiqueta de precio y su
  encabezado por empresa), ADR-0558, ADR-0560 y ADR-0638 (CLAURE: consignación y fuera de las cifras de CAYLA), ADR-0670 (la cola de etiquetas
  del almacén y «Imprimir en el almacén»), ADR-0306 (un módulo es una entrada del menú), ADR-0358 (una función, una pieza).

## El problema

Un dueño (hoy BHKM) deja prendas suyas para que CAYLA las venda; la plata es suya y se le paga después. El ERP solo sabía poner una prenda en la
tienda dándola de alta en el catálogo (una ficha por prenda única, 1 a 2 minutos, y su venta contaba como ingreso de CAYLA) o vendiéndola como
prenda sin registrar (sin etiqueta: el precio lo inventa la caja). Felipe: etiquetarla al instante con categoría, talla, color y precio, sin
catálogo, y con «BHKM» arriba en el papel.

## Decisión

DECIDÍ:
1. **Una fila por prenda física** (`retail.prendas_consignadas`), con su código `BHKM-0001` (la sigla del dueño y un correlativo), su sede,
   categoría, talla, color, precio y estado. **No entra a `productos`, `variantes`, `stock` ni `movimientos`**: son el inventario de CAYLA
   (principio 4). El estado y la historia (`prendas_consignadas_historia`, solo se agrega) son el libro de lo que es del dueño.
2. **Los dueños en una tabla** (`retail.consignantes`, hoy una fila): la sigla y el correlativo viven ahí, no escritos en el código. Con un solo
   dueño, la pantalla no pregunta de quién es.
3. **El modelo entero desde el paso 1** (principio 1): los estados de vender, devolver al dueño y perder, y sus candados (vendida ⇔ su línea de
   venta, perdida ⇔ lo que se le reconoce), aunque sus funciones lleguen en los pasos 2 a 4. Así no hay que alterar una tabla en uso después.
4. **El correlativo con la fila del dueño bloqueada** (`for update`): dos tandas a la vez nunca repiten un código ni dejan huecos, y un
   reintento con el mismo token espera al primero y encuentra lo que guardó. **Un token por tanda**: el mismo token devuelve la misma tanda.
5. **Vive dentro de Recibir mercadería** (`/recibir/consignacion`, con su botón en la cabecera de Recibir), no como un módulo nuevo: es lo que
   llega a la tienda de otra forma (ADR-0306). Solo en una tienda: el Taller no vende.
6. **El papel es la misma etiqueta de 40,1 × 62 mm** (ADR-0180) con la sigla del dueño en una banda negra arriba (Felipe: «unas siglas que
   sean notorias»), su talla sola y el QR con su código. La pantalla la muestra en vivo mientras se llena («Al guardar» en el lugar del código).
7. **Corregir y anular una etiqueta en tienda, con historia** (actividad 3). Corregir cambia categoría, talla, color o precio y vuelve a
   imprimir la etiqueta con el mismo código (la de antes deja de valer); la historia guarda lo de antes y lo de después. Anular es para una
   etiqueta hecha por error, con su motivo, y la prenda deja de estar en la tienda (nunca se borra). **Quién:** el mismo día, quien tiene
   Recibir en esa tienda; de otro día, solo el líder (la decisión por defecto que Felipe aprobó con la lista). Una prenda que ya no está en la
   tienda no se corrige ni se anula.
8. **Desde el celular, por la cola del almacén** (actividad 4, ADR-0670): con «Imprimir en el almacén» (prendido de fábrica en el aparato sin
   mouse), guardar o reimprimir manda **la lista de prendas** a la cola de la sede (`pedir_etiquetas_consignacion`, `impresiones_etiquetas.consignadas`),
   nunca su precio: la estación lo lee de la base al imprimir (`fn_etiquetas_consignadas`, con el permiso de operar la sede, sin pedir
   Recibir), igual que las etiquetas de CAYLA. `tomar_etiquetas` devuelve una columna más al final (la estación vieja la ignora) y su parte de
   la migración aborta si alguien cambió esa función desde la cola. Cómo va lo mandado lo dice el mismo `<Chip>` que en Etiquetas de precio y
   Rótulos, en el pie de la cabecera.

DESCARTÉ:
- **El dueño como tercera «empresa» con una ficha de catálogo por prenda** (el camino de CLAURE, ADR-0542): llena el catálogo de fichas de una
  unidad, vuelve a la tienda una «sede de dos empresas» (cada alta y cada ajuste preguntaría «¿de quién es?») y la cuenta con Claudia sumaría
  lo del dueño.
- **Solo una casilla «es de BHKM» en la prenda sin registrar**: sin etiqueta ni control de lo que hay en la tienda, y el precio lo decide caja.
- **Un módulo nuevo en el menú**: habría nacido solo para el líder; quien recibe la mercadería ya tiene Recibir.
- **Mandar el precio en el pedido a la cola**: una tanda que espera en la cola saldría con el precio de cuando se pidió aunque se haya corregido
  después; la estación lo lee al imprimir.
- **Editar la etiqueta en su lugar sin historia**: el dueño no podría saber qué precio tenía su prenda cuando se vendió.

SE ROMPE SI:
- **Se vende una prenda BHKM antes del paso 2:** la caja no reconoce el código. No se cuelgan prendas BHKM en el piso hasta publicar el paso 2.
- **Se borra una prenda o se edita su historia:** los disparadores lo rechazan. Una etiqueta hecha por error se anula.
- **Alguien escribe en `prendas_consignadas` sin pasar por sus funciones:** no puede (RLS sin políticas, sin permisos de tabla); si lo hiciera un
  SQL a mano, los candados de la tabla siguen valiendo.
- **Se pega la parte 2 antes que la 1, o sin la cola de etiquetas (`20261221215000`):** la parte 2 lo detecta y aborta sin cambiar nada.

## Verificación

- `pnpm pruebas:consignacion`: 90/90, cada caso en su transacción con ROLLBACK: guardar, permisos, topes, el token, dos sesiones de verdad a la
  vez (control: sin el `for update`, dos tandas chocan), corregir, anular (de otro día, solo el líder) y la cola (13 casos). `cola_de_etiquetas`
  sigue en 48/48.
- En el navegador (local): una tanda de 10 guardada como BHKM-0001 a BHKM-0010, firmada, sin tocar el catálogo ni el stock; la etiqueta con su
  banda «BHKM» y el QR con su código; corregir y reimprimir; anular con motivo. Desde una pantalla de 375 px, una tanda de 2 que imprimió una
  estación en otro navegador (la cola quedó «impresa»); el chip ámbar con «Reintentar» con la red cortada.
- La guía interactiva (11 pasos en escritorio, 12 a 375 px con «Desde el celular»), en claro y en oscuro, ida y vuelta.
- `/chaos` (semilla 2212): 26 ataques, 24 resistieron, 0 estados imposibles. Los dos de gravedad 2 se cerraron el mismo día con el OK de Felipe,
  cada uno con su prueba y repetido con la misma semilla: **una tanda es de su sede** (cambiar de sede con algo armado pregunta «¿Salir sin
  guardar?» y la pantalla nace vacía en la sede nueva, como Recibir) y **el precio se lee como todo monto del ERP** (`leerMontoPlata`,
  ADR-0419: «1,299.50» y «1.299,50» son 1299.50). Tablero: `docs/chaos/README.md`. `/milimetro`:
  `docs/milimetro/auditorias/2026-12-22-prendas-de-bhkm.md`. `/formidable`: `docs/formidable/recibir-consignacion.md` (leyes 8,0 y oficio 8
  tras sus tres cambios: el «listo» y el interruptor del almacén junto a «Guardar», y la talla que pasa la luz al color).
