# ADR-0370 — Precio propio por sede

- **Fecha:** 2026-10-09
- **Estado:** aceptado y **en producción** (las 4 migraciones, 2026-10-09, por el MCP de Supabase)
- **Decidió:** Felipe (qué y quién); Claude (cómo se guarda y se aplica)

## Contexto

En Arequipa a veces se vende una prenda a otro precio que en Trujillo. El ERP tenía un solo precio por variante
(`variantes.precio`) para todas las sedes, y las dos salidas que quedaban mentían: cambiar el precio de todas las tiendas, o
dar un «descuento» en la caja donde no lo hay. Felipe pidió que el precio por sede fuera **notorio y no confuso**.

## Decisión

**Un precio de sede reemplaza al general en esa tienda. No es un descuento ni un recargo: el cliente ve un solo precio.**

Decisiones de Felipe (2026-10-09):

1. **Quién:** quien ve el módulo «Productos» lo pone, **solo en su propia tienda** (el líder, en cualquiera). Es una acción dentro
   de Editar producto: no es un módulo (ADR-0306). La cuenta de almacén de la tienda puede hacerlo si su rol ve Productos.
2. **Alcance:** la prenda entera (todas sus variantes al mismo precio). Se guarda por variante para que el candado de la venta
   compare variante contra variante, como siempre.
3. **Duración:** vale hasta que alguien lo quite. Lo temporal ya lo cubren las campañas.

Candados que acompañan la decisión 1: motivo obligatorio, firma del Responsable (ADR-0162), aviso (sin bloquear) si el precio se
aleja más de un 30 % del general, y todo queda en el Historial de la prenda y en Actividad.

## Cómo se construyó

- **Base** (`20261010100000`): `retail.precios_sede`, con una fila vigente por variante y sede (índice parcial). Nunca se borra ni
  se edita: cambiar archiva la vigente y crea otra, y quitar la archiva. RLS está encendido y sin políticas: solo se lee y escribe por
  funciones `security definer`. La única regla del precio es **`fn_precio_en_sede(variante, sede)`**: el de la sede si existe, si
  no el general. Se escribe solo con `poner_precio_sede` y `quitar_precio_sede`, que bloquean la prenda (`for update`) para que dos
  pestañas a la vez se pongan en fila. Se lee con `fn_precios_sede_producto` (la ficha) y `fn_precios_en_sede` (las pantallas de
  una tienda).
- **Todo lo que fija o compara un precio usa `fn_precio_en_sede`**, cada función con un reemplazo anclado de una línea:
  `registrar_venta` (`20261010100200`), `separar_prendas`, `editar_separacion`, `registrar_cambio`, `crear_proforma` y
  `regularizar_prenda` (`20261010100300`). La campaña, el club y los topes de descuento se calculan sobre ese precio. Sin precios
  propios, todo es idéntico a antes. `pnpm pruebas:precio-sede` trae un guardián que falla si una de las seis deja de usarla.
- **Actividad** (`20261010100100`): `fn_actividad_precio_sede` dice «precio propio en Tienda Trujillo S/ 79.90 → S/ 89.90» en vez
  del JSON crudo.

## Cómo se ve (notorio, no confuso)

| Lugar | Qué se ve |
|---|---|
| Editar producto ▸ Variantes y precios | El bloque «Precio por tienda»: «Se vende a S/ 79.90 en todas las tiendas», o una fila por tienda con su precio, la insignia «Precio propio», el general, desde cuándo, quién y por qué, con «Cambiar» y «Quitar». La hoja «Precio distinto en una sede» tiene guía de foco y un ejemplo de motivo que sigue la tienda elegida (`/sugerir`). |
| Vender | El precio de la tienda; bajo él, «Precio de Lima», solo para la colaboradora. La boleta no cambia. El sondeo de 10 s también relee los precios propios (poner uno no sube la versión del catálogo). |
| Apartados, Cambios, Proformas, Ventas sin registrar | El precio de la tienda que corresponde (la de la venta, en Ventas sin registrar; la elegida, en la hoja de Proforma). |
| Catálogo ▸ Productos | «2 precios» junto al precio; al pasar el mouse y para el lector de pantalla, «Otro precio en Lima S/ 84.90». |
| Existencias | El precio de la sede que se mira, con «Precio de esta tienda» debajo. |
| Etiquetas impresas | El precio de la tienda donde se imprime (todos los orígenes, también lotes y producción). |
| Traslados | El pase avisa qué prendas llegan con una etiqueta que en destino no vale. Al recibir, «Imprimir etiquetas con el precio de aquí» va primero. |
| Historial de la prenda y Actividad | «puso precio propio en Tienda Trujillo · S/ 79.90 → S/ 89.90 · «motivo»». |

## Descartado

- **Una regla por porcentaje** («AQP +8 % en blusas»): da precios como S/ 128.29 y nadie sabe de dónde salen. Se fijan precios
  exactos.
- **Precio por talla y color en la sede:** son 12 casillas por blusa, y con una cuenta compartida es fácil dejar una sin cambiar:
  la misma prenda tendría dos precios en la misma tienda.
- **Fecha de término automática:** un día el precio cambiaría sin que nadie lo toque y la etiqueta colgada quedaría mintiendo.
- **Columna nueva en `variantes`:** una por sede no escala y obliga a tocar el núcleo (principio 1). La tabla aparte solo guarda
  las excepciones.

## Producción

Pegar en este orden: `20261010100000` → `20261010100100` → `20261010100200` → `20261010100300` → `20261010100400` (una prenda con precio propio frena «eliminar») → `20261010100500` (poner o quitar un precio de sede sube la versión del catálogo: toda pantalla abierta se pone al día sola). Ninguna tiene políticas ni
`drop trigger`; todas son re-ejecutables y fallan sin tocar nada si una función viva cambió. La web nueva se puede publicar antes o
después: sin la tabla, lee cero precios propios y cobra el general, que es lo mismo que exige la base vieja.

**Aplicadas en producción el 2026-10-09** con `apply_migration` (que registra la hora de aplicación como versión, no la del
archivo): `20261010002553 precio_propio_por_sede`, `20261010002608 precio_sede_en_actividad`, `20261010002617
venta_cobra_precio_de_sede`, `20261010002633 apartados_cambios_proformas_precio_de_sede`. Antes de aplicarlas se comprobó que cada
ancla calzaba en producción (1, 1, 1, 1, 1, 2 apariciones). Después: las seis funciones usan `fn_precio_en_sede`, `precios_sede`
vacía y con RLS encendido. El 2026-10-10 se sumaron `20261010125615 precio_sede_frena_eliminar_producto` y `20261010125617
precio_sede_sube_version_del_catalogo`, verificadas (renglón 22 en `fn_producto_historia`, disparador de versión en `precios_sede`). Y `20261010130947
precio_sede_cambiar_solo_el_motivo` (archivo `20261010100600`): corregir solo el motivo no se guardaba; lo destapó la prueba ciega de
`/formidable` (`docs/formidable/catalogo-precio-por-tienda.md`).

## Cómo se verifica

`pnpm pruebas:precio-sede` (20 escenarios: permisos, archivo, historial, Actividad, venta real en Trujillo, proforma, guardián),
`pnpm pruebas:registrar-venta`, `pruebas:separaciones`, `pruebas:registrar-cambio`, `pruebas:prendas-por-regularizar`. En el
navegador: Editar producto (poner, avisar, quitar), Vender a escritorio y a 375 px, Apartados a 375 px, Productos, Existencias,
Etiquetas y un traslado en camino.

## Actualización 2026-10-10 — el precio es de la PRENDA, no de cada variante (FAL-0008)

**Qué pasó.** En producción, con FAL-0008 «Falda Short Lois Rayas»: 22:35 Felipe puso AQP a S/ 79.90 (la prenda estaba a 69.90);
22:36 la tabla de precios pasó a 79.90 en sus 9 variantes; 22:37 puso TRU a S/ 69.90. Felipe quería «AQP 79.90 y TRU 69.90» y vio
«3 precios» y 79.90 en todas partes. La caja cobraba bien (AQP 79.90, TRU 69.90); lo que fallaba era el diseño y la pantalla:

- El precio de una tienda se guardaba **una fila por variante** y nada lo mantenía al día: cambiar la tabla dejaba un «precio propio»
  igual al de la prenda (AQP), y una talla o un color nuevo, una talla reactivada o un alta al vuelo del Conteo nacían sin fila y se
  vendían en esa tienda al precio de la prenda (dos precios de la misma prenda en la misma caja, lo que este ADR quería impedir).
- Toda pantalla mostraba el precio de la prenda, no el de la tienda elegida: en TRU la tarjeta decía 79.90 y la caja cobraba 69.90.
- «3 precios» contaba tiendas más uno, no precios distintos; «Las demás tiendas: S/ 79.90» bajo AQP era falso (TRU estaba a 69.90).
- Además, la auditoría de ese día encontró que **Apartar** guardaba la línea al precio de la prenda aunque cobraba el de la tienda (la
  venta del apartado nacía descuadrada al entregarse; 0 casos en producción) y que un **cambio de talla** de la misma prenda cobraba o
  devolvía la diferencia entre tiendas.

**Decisiones de Felipe (2026-10-10).** Al cambiar el precio de la prenda, **preguntar al guardar** qué pasa en cada tienda con precio
propio. Mostrar grande **el precio de la tienda elegida arriba** (catálogo, vista rápida, cabecera de la ficha, orden y filtro). Un
**cambio de la misma prenda vale lo que se pagó**: otra talla o color se cobra al precio de la tienda donde se compró; otra prenda, al
de la tienda donde se cambia. En pantalla no se dice «general» ni «sugerido»: «precio de la prenda» (el de la tabla) y «precio propio»
(el de una tienda).

**Cómo se arregló.**
- `20261011100000_precio_de_tienda_por_prenda.sql`: tabla `precios_sede_prenda` (una por prenda y tienda; se archiva, nunca se borra
  ni se edita; `vigente_desde` no se reinicia al corregir solo el motivo). `fn_precio_en_sede` (misma firma) busca por la prenda: toda
  variante, también la que nazca mañana, vale ese precio. Un disparador **diferido** en `variantes` (`fn_precio_sede_depurar`) quita al
  final de la transacción el precio de tienda que quedó igual al de la prenda en todas sus tallas activas («Quedó igual al precio de la
  prenda»); diferido para no quitarlo en un estado intermedio de un guardado talla por talla. `precios_sede` queda como historia (sus
  vigentes pasan a la tabla nueva y se archivan; un disparador impide escribirle). Actividad: «puso precio propio en TRU: S/ 69.90 (antes
  S/ 79.90, el de la prenda)».
- `20261011100100_apartar_con_el_precio_de_la_tienda.sql`: la segunda lectura de `separar_prendas` (se puede pegar antes de la
  web). `20261011100200_cambiar_y_filtrar_con_el_precio_de_la_tienda.sql`: `fn_precio_para_cambio` en `registrar_cambio` y
  `fn_productos_filtro` con el precio de la tienda (el listado ordena y las facetas cuentan sobre él); va JUNTO con la web nueva.
- Web: la ficha muestra **cada tienda con su precio** (`preciosEnCadaTienda`); la hoja «Revisa y guarda» dice qué pasa en cada tienda y
  deja **igualar** las que tienen precio propio (`tiendasAlCambiarPrecio`, `quitar_precio_sede` después del guardado); la insignia cuenta
  precios distintos y dice «AQP y LIM S/ 79.90 · TRU S/ 69.90»; la tarjeta, la tabla, `/buscar` y la cabecera de la ficha muestran el
  precio de la tienda elegida; poner o quitar un precio dice cuántas prendas de esa tienda llevan la etiqueta vieja y ofrece imprimirlas.

**Revisión adversaria (2026-10-10, antes de pegar en producción).** Se corrigió: la migración anota en el historial las tallas cuyo
precio de tienda cambia al pasar a la tabla nueva (POL-0023: Blanco y Tostado, de 45.90 a 39.90 en AQP); «Eliminar producto» nombra la
tabla vieja y la nueva en una sola fila; `fn_precios_en_sede` sigue devolviendo solo las variantes que cambian de precio (para que
Vender y Existencias no marquen «Precio de AQP» donde no cambia nada); las anclas de los reemplazos no llevan la palabra que el SQL
Editor confunde con una tabla nueva; y las migraciones van en tres partes: `100000` y `100100` (Apartar) antes de la web, `100200`
(Cambios y filtro) junto con ella. En la web: el paso «¿Qué se lleva?» de Cambios muestra el mismo precio que la diferencia;
«Igualar» corre justo después del guardado principal (si después falla el stock, no se pierde); agregar o desactivar una talla al
mismo precio no se toma por un cambio de precio; la vista previa de etiquetas usa el precio de la tienda que queda; la insignia cuenta
el rango de una prenda con precio por talla como un precio aparte; Cambios lee también el precio de una tienda cerrada.

**Descartado.** Mantener la fila por variante y reconciliarla desde cada función que escribe `variantes` (catalogo_actualizar_producto,
censo_crear_variante, crear_producto_con_variantes, abrir_produccion_con_modelo_nuevo…): son ocho puertas y la siguiente que se abra
lo vuelve a romper; con la fila por prenda el estado imposible deja de existir.

**Datos en producción.** Las vigentes de FAL-0008 (AQP 79.90, TRU 69.90) y POL-0023 (AQP 39.90) pasan una a una; la de AQP en FAL-0008
es igual al precio de la prenda y se archiva sola. En la caja no cambia ningún cobro.

**En producción (2026-10-11):** Felipe pegó `20261011100000` y `20261011100100`; verificado con lecturas: FAL-0008 TRU 69.90 y AQP 79.90
(sin precio propio), POL-0023 AQP 39.90 en sus 9 colores (Blanco y Tostado anotados), disparador activo, `precios_sede` sin vigentes.
`20261011100200` (Cambios y filtro) también se pegó el 2026-10-11 y se verificó (`registrar_cambio` usa `fn_precio_para_cambio`).

**Parte 4 (2026-10-11, del CI del PR #948):** el disparador diferido se encolaba en cualquier cambio de `variantes` y dejaba eventos
pendientes: un `alter table variantes` en la misma transacción fallaba («pending trigger events»; dos suites de pruebas, y lo haría una
migración que toque `variantes` y después la altere). `20261011100300_depurar_precio_de_tienda_solo_si_la_prenda_tiene.sql` lo cambia
por uno con `when (fn_producto_tiene_precio_de_tienda(new.producto_id))`: en un disparador de restricción el WHEN se evalúa al momento,
así que solo las prendas con precio de tienda dejan algo pendiente. El viejo queda apagado, no borrado (`drop trigger` está vedado en
producción y Postgres no reemplaza un disparador de restricción). Pegada en producción el 2026-10-11 y verificada.

**Piso de costo (decidido por Felipe el 2026-10-11): un precio de tienda no puede quedar por debajo del costo, para nadie.**
`20261011110000_precio_de_tienda_no_baja_del_costo.sql` reemplaza `poner_precio_sede`: si el precio es MENOR que el costo de cualquiera de las
tallas activas de la prenda (el precio vale para todas, manda la que más cuesta), se rechaza con «Ese precio queda por debajo de lo que
cuesta la prenda. Para liquidar usa una campaña», sin decir cuánto cuesta (el costo es dato con permiso). Justo en el costo sí se puede, y
quitar el precio de una tienda nunca se frena. La hoja «Precio distinto en una sede» lo dice antes de guardar a quien ve costos (cuenta
como «falta» en la guía) y «Precio por tienda» marca «Bajo el costo» un precio que quedó bajo el costo porque el costo subió con una compra
(la base solo frena al ponerlo; el de la caja se mide en cada venta).
- **Se eligió bloquear a TODOS, líder incluido, y no «bloquear salvo un líder con motivo».** Datos de producción del 2026-10-11: las 1.212
  prendas activas tienen costo; en 90 días hubo 261 líneas vendidas y 0 bajo el costo (ni por campaña, club o descuento); las 4 campañas
  vigentes no dejan nada bajo el costo; pueden poner precio de tienda 26 de las 27 personas activas (12 integrantes en su tienda y 14
  líderes en cualquiera). Razones: la caja ya prohíbe vender bajo el costo a todos (la excepción haría del precio de tienda una puerta más
  abierta que la caja); el precio de tienda no vence («vale hasta que alguien lo quite») y liquidar es temporal, para eso está la campaña
  (con fechas y, si se quiere, de una sola tienda: `etiquetas.sedes_permitidas`); y la regla no estorba a nadie hoy.
- **Dos consecuencias que se aceptaron (revisión del 2026-10-11).** (1) **Cambiar solo el motivo, o volver a guardar, un precio que ya quedó
  bajo el costo también se rechaza:** es volver a poner un precio bajo el costo; se sale subiéndolo o quitándolo (igualar al precio de la
  prenda es quitar y siempre se puede). (2) **El piso es un oráculo del costo para quien no lo ve:** el mensaje no dice cuánto cuesta, pero
  aceptar o rechazar sí; una integrante sin permiso de dinero que prueba precios llega al costo por tanteo (unos 8 intentos). La caja tiene
  el mismo oráculo con `venta_descuento_bajo_costo`. No hay arreglo barato que no abra otra puerta (un piso que depende de quién pregunta
  es peor); la salida, si no se acepta, es limitar el precio de tienda a quien ve el dinero, y es decisión de permisos de Felipe.
- **Sin tope extra para una integrante, a propósito.** La caja limita su descuento a 10 % (los integrantes tienen `tope_descuento_pct =
  10`) y un precio de tienda no tiene tope, pero con el piso lo peor que puede pasar es margen 0 % (hoy el típico es 47 % y el 10 % más
  bajo, 37 %); todo queda firmado y en Actividad; las dos bajadas reales fueron de 12 y 13 %. Agregarlo después es una migración chica que
  no toca datos; se revisa si las integrantes empiezan a usarlo seguido.

**Cómo se verifica.** `pnpm pruebas:precio-sede` (44 escenarios; nuevos: el piso de costo —líder, integrante, justo en el costo, talla que más cuesta, NaN, igualar y quitar—, talla nueva y reactivada, igual a la prenda se quita solo y no
a medio guardado, Apartar, cambio de la misma prenda, filtro), `pruebas:separaciones` (80), `pruebas:registrar-cambio` (21),
`pruebas:registrar-venta` (28), `eliminar_producto.mjs` (40). En el navegador (local): Lima 89.90 y TRU 69.90 en Blusa Emma, subir la
tabla a 89.90 → la hoja dijo «Lima ya estaba a S/ 89.90: queda igual…» y «Trujillo se queda en S/ 69.90» con su casilla; en TRU la
tarjeta dijo «S/ 69.90 · 2 precios».

## Actualización 2026-10-11 — las pantallas de UNA tienda usan el precio de ESA tienda

La auditoría del 2026-10-10 dejó cinco pantallas que mostraban o calculaban con el precio de la prenda donde debía ir el de la tienda.
Cuatro se corrigieron, **solo en la web, sin migración**, con las piezas que ya existen (`getPreciosPorSede`, `fn_precios_en_sede`):

| Pantalla | Qué cambia |
|---|---|
| Inicio de Almacén ▸ «Nuevo en el catálogo» | El precio de la tarjeta es el de la sede de la cuenta, con céntimos (S/ 69.90, no «S/ 70»), y dice «Precio de esta tienda» cuando es el propio, como Existencias. `armarNuevos` recibe el mapa entero y elige la sede aquí: ninguna pantalla puede pasar el de otra tienda por error. |
| Análisis de la sede | «a precio de venta» (Piso y Quieta), «Ganas por cada una» y el precio del subtítulo usan el precio de MI tienda (`conPreciosDeMiTienda`); de las otras tiendas no se lee precio. Si no se puede leer el precio propio, la pantalla lo dice en sus «fallas» y usa el de la prenda. `fn_analisis_sede` no cambia (una función viva con tres parches y suites que los deshacen). |
| Dañadas (Liquidada) | El «precio de liquidación» que se precarga es el de la caja de esa tienda, que es donde se cobra (`precioEnLaSede`). Sigue sin piso de costo, a propósito (ADR-0071). |
| Campañas ▸ aviso «Por debajo del costo» | Mide el precio MÁS BAJO entre la prenda y las tiendas con precio propio (la campaña vale en todas) y dice cuál es ese precio y dónde: «Falda Emma (FAL-0008) · precio más bajo: S/ 69.90 en Trujillo» (un hecho, no una causa: si la prenda sola también queda bajo el costo, el texto no insinúa que arreglar esa tienda basta). Sigue sin bloquear (decisión del 2026-09-18). El supuesto del «peor caso» —que `precio − descuento` no decrece con el precio— lo prueba una propiedad exhaustiva en céntimos. |

### Producción: el margen se mide con el precio MÁS BAJO de cualquier tienda (Felipe, 2026-10-11)

Producción medía el margen con el precio MÁS ALTO de la prenda (`OrdenProduccion.precioVenta`): con una tienda que vende más barato decía «Gana» donde esa
caja deja «Al filo». **Decidido por Felipe entre tres:** dejarlo, **el precio más bajo de cualquier tienda** (el elegido: la vara prudente, si ahí todavía gana,
gana en todas) o un promedio (descartado: un promedio escondería justo la tienda donde se pierde).

- **Qué cambia (solo web, sin SQL):** `precioPropioMasBajo` (`lib/precio-sede-reglas.ts`) busca, entre todas las tallas del modelo y todas las tiendas, el precio propio
  más bajo si queda bajo el de la grilla; `precioParaMargen` (`lib/produccion-reglas.ts`) lo usa para el semáforo, el «margen promedio» y la hoja de Nueva orden.
  `precioVenta` no cambia (sigue siendo el de la grilla, el que dice «precio de venta» y «se vende a»).
- **Solo el líder:** el margen es del líder, así que `produccion/ordenes/page.tsx` lee los precios de las tiendas (`getPreciosDeLasTiendas`) solo para él. Si no se
  pueden leer, el margen sigue con el precio de la grilla (principio 9).
- **Cómo se ve:** la tarjeta dice «Al filo 57% · en Trujillo», las terminadas «en Trujillo» junto al color, el panel «el margen usa S/ 69.90, el precio propio de
  Trujillo» y la hoja «se vende a S/ 79.90 (S/ 69.90 en Trujillo)». Nunca solo con el mouse encima: el color cambia y el motivo está escrito.
- **Lo vigila** `lib/produccion-reglas.test.ts`: la regla, el reparto a cada orden, el promedio y una prueba de código que exige que todo `semaforoMargen(` de una
  pantalla pase por `precioParaMargen` (si no, una pantalla nueva volvería a medir con la grilla a secas).
- **Precio por talla:** se compara el precio propio más bajo de cualquier talla con el precio MÁS ALTO de las tallas. Hoy cada tienda vende todas las tallas a un
  mismo precio, así que es lo mismo; si algún día cambia, es la lectura prudente.

## Actualización 2026-10-28 — una combinación (color y talla) puede valer distinto en una tienda

**El problema.** Al cerrar un envío, quien recibe quería poner el costo y el precio por color y talla, y el precio de una tienda era de la prenda entera (decisión del 2026-10-10): para que una talla
valiera otra cosa en Trujillo, toda la prenda tendría que valerla. Felipe eligió (2026-10-28) que la tienda también pueda tener precio por combinación, y que se pruebe en local antes de producción.

**La decisión: una capa de excepciones encima, no volver a una fila por variante.** `fn_precio_en_sede(variante, sede)` —la única regla que leen Vender, la caja, Apartados, Cambios, Proformas, Ventas sin
registrar y la tienda web— ahora busca, de arriba abajo: (0) la talla de obsequio vale 0; (1) **la excepción de esa combinación en esa tienda** (`precios_sede_variante`, nueva); (2) el precio de la prenda en esa tienda
(`precios_sede_prenda`); (3) el general (`variantes.precio`). **Con la capa vacía todo precio sale igual que ayer, así que no se migra ningún dato de producción** (la prueba `pruebas:precio-sede-variante` lo compara
una a una en todas las combinaciones y sedes, con su mutante). Ninguna función que cobra se tocó.

**Por qué una capa y no copiar el precio a cada sede.** Copiar el general a una fila por tienda y combinación congela la grilla (al cambiarla, las tiendas dejan de seguirla): el error que esta decisión corrigió el 2026-10-10.
Aquí una combinación nueva simplemente hereda el precio de su prenda, una talla que se apaga archiva su excepción, y una excepción que queda igual a lo de abajo se quita sola
(`fn_precio_sede_variante_depurar`, en el mismo disparador diferido que ya depuraba el precio de la prenda).

**Reglas de la capa.** Una sola vigente por combinación y tienda; se archiva, nunca se borra ni se edita. `poner_precio_sede_variantes` (todo o nada) lleva los candados del precio de la prenda (módulo, tienda abierta, solo
la tuya) y los de cada combinación (es de la prenda y activa, no es de obsequio, de más de 0 a S/ 5 000, no baja del costo de esa talla). **Un precio nuevo de la prenda en una tienda archiva sus excepciones en esa
tienda** («toda la prenda pasa a valer esto aquí»); quitar el precio de la prenda NO las toca. Lo que muestra precios por tienda las ve: `fn_precios_en_sede`, `fn_producto_historia` (las excepciones hacen que la prenda
no se pueda eliminar), `fn_productos_filtro` y `fn_producto_tiene_precio_de_tienda`; `fn_precios_sede_variantes_producto` las lista para la ficha.

**Lo que dejó de ser cierto.** «Hoy cada tienda vende todas las tallas a un mismo precio» (actualización del 2026-10-11, Producción): ya puede haber tallas distintas. `precioPropioMasBajo` y el margen de
Producción miran talla por talla, así que siguen bien. Las pantallas que armaban «un precio por tienda» con la primera talla que encontraban se corrigieron (ADR-0393, act. 2026-10-28 (c)).

**Costo medido** (Postgres local, 157 200 llamadas): ayer 1,54 s; con la capa vacía 1,75 s (+14 %, ≈ +1,3 µs por llamada); con 120 excepciones vigentes 2,13 s (+38 %). Una carga del catálogo de la tienda web llama
a la regla ≈ 3 500 veces: ≈ +5 ms. `pnpm pruebas:tienda-rapida` no se pudo usar: ya falla en la base local compartida con o sin este cambio (los mismos 7 casos). El índice parcial único sirve también a la lectura.

**Descartado:** reescribir `fn_precio_en_sede` entera (otra migración ya la parchó; el reemplazo anclado se detiene si la viva cambia); que quitar el precio de la prenda borre también las excepciones (una excepción es un
precio absoluto que se ve y se quita aparte); dejar que una excepción cobre un obsequio.

**Migraciones (en producción: el volcado de `docs/datos/generado/` ya las trae).** `20261028230000_precio_de_tienda_por_combinacion_capa.sql` (tabla, disparadores y la regla), `20261028232000_precio_de_tienda_por_combinacion_escribir_y_leer.sql`
(escribir, limpieza sola, lectores) y `20261028234000_recepcion_costo_y_precio_por_combinacion.sql` (la recepción). Cada una es UNA parte, re-ejecutable, sin políticas ni `drop trigger`; se pegan en ese orden, después de
`20261026164000` (costo por prenda), `20261026180000` y `20261028182000`. Verificación: el bloque final de cada una falla si algo no quedó, y el md5 de `fn_precio_en_sede` local es `4c387dff06a6de9fa802f87c03eed16c`.
**Escribir una migración que una prueba vieja recarga:** un reemplazo anclado no puede tocar el texto que otro reemplazo anclado ya espera intacto (las suites de recepción recargan las migraciones históricas sobre la base ya
migrada); por eso la historia de la prenda se ancla en el renglón de ANTES y el regalo de «Otro» descarta los costos en la rama del regalo, no dentro del texto de ADR-0519.


## Actualización 2026-12-24 — la terminal elige si el precio cambia toda la prenda, un color o una talla

**El problema.** Felipe, en una terminal de Trujillo, quiso cambiar el precio de un solo color y no pudo: desde el 2026-10-27, escribir en cualquier casilla de Editar producto ▸
Precios cambiaba toda la prenda. La base ya sabía guardar un precio por color y talla (la capa del 2026-10-28), pero solo «Recibir» la usaba. Un líder no tenía el problema: escribe
casilla por casilla o con «Cambiar en bloque», y cambia el precio de la prenda en todas las tiendas.

**La decisión (Felipe 2026-12-24).** Sobre la tabla, un selector: «Cambiar el precio de» **Todo**, **Un color** o **Una talla**. Dice a qué alcanza lo que se escribe; se ofrece solo lo que distingue algo
(con un solo color no sale «Un color») y arranca en «Todo», como siempre. Vale solo en su tienda. La primera decisión de este ADR descartó el precio por talla y color porque son
12 casillas y es fácil olvidar una: aquí se escribe una vez y cambian todas las del color o la talla.

**Lo que se cuida: lo que se ve es lo que se cobra.** El precio de la prenda en la tienda y los de color y talla viven en dos tablas, y el segundo gana. Poner un precio NUEVO de la prenda
borra los de color y talla, pero volver al de siempre no los toca: escribir S/ 49.90 en «Todo», con Negro a S/ 59.90, se veía bien en las ocho casillas y la caja seguía
cobrando 59.90. `planPrecioAqui` (`lib/precio-aqui-reglas.ts`) compara variante por variante lo que se veía con lo que quedaría y quita lo que sobra. Lo prueba una propiedad: 1 125
combinaciones de precio propio, excepciones y lo escrito, aplicadas a una base en miniatura.

**Cómo se guarda.** Unas pocas llamadas seguidas, todas funciones que ya existían (sin migración): `poner_precio_sede` o `quitar_precio_sede`, después `poner_precio_sede_variantes`
(todo o nada) y `quitar_precio_sede_variante`. Quitar va aparte porque volver al precio de la prenda nunca se frena por el costo. Si una falla, lo que entró queda guardado, se vuelve a
leer y el siguiente «Revisar y guardar» manda solo lo que falta; un corte de red también relee, y una relectura que falla deja lo que ya se sabía. El piso del costo es el de cada variante, no el de la que más cuesta.

**De paso.** El aviso de reimprimir etiquetas mira los precios por color y talla (antes solo el de la prenda), las etiquetas de lo que entró salen con el suyo recién guardado, y la
cabecera da el rango: «S/ 49.90–59.90 en TRU».

**Descartado.** Una función nueva que guarde todo en una sola llamada (otra migración de dinero para un caso que se retoma solo); una cuarta opción «Una casilla» (Felipe pidió tres; se
agrega sin tocar la base si hace falta); y ofrecer el selector al líder, que ya cambia un color o una talla con «Cambiar en bloque».
