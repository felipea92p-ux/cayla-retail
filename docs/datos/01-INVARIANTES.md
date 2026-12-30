# Invariantes — lo que la base hace imposible

> **Qué es esto:** la lista corta de estados que la base de CAYLA **rechaza**, con el
> nombre exacto de cada candado para que puedas buscarlo, y en qué base está puesto.
> Después, la lista igual de importante de lo que **todos creen que está prohibido y
> no lo está**.
>
> **Cuándo se lee:** antes de tocar una tabla, no después. La mitad de lo que ibas a
> validar en el formulario ya está resuelto abajo; la otra mitad no está resuelta en
> ninguna parte, y ahí es donde se rompe el negocio.
>
> **Qué NO es:** el detalle campo por campo (eso es `generado/DICCIONARIO-RETAIL.md`)
> ni el porqué de cada módulo (eso son los 14 archivos de `modulos/`). Aquí solo va el
> candado, su nombre y qué pasa sin él.
>
> Todo verificado el **2026-09-12 contra la base de producción real**, no contra la
> documentación previa.

---

## El problema que resuelve esta página

Una tienda no se rompe porque a un `if` le falte un caso. Se rompe porque un sábado a
las 7 de la tarde alguien vendió la última blusa Aurora M vino dos veces y el sistema
dijo que sí. Desde ese momento el stock miente, el conteo del lunes "encuentra" un
faltante que nunca existió, y nadie puede decir en qué minuto empezó la mentira.

Lo único que sobrevive a un cambio de framework, a una pantalla nueva o a un agente de
IA escribiendo código es que **la base se niegue**. Un `if` en React protege una
pantalla. Un `check` en Postgres protege el negocio.

Es el principio 2 de `CLAUDE.md`: *si el inventario puede quedar en un estado
imposible, el diseño está mal, no el código.*

---

## Cómo leer las tablas

**"Quién lo impide" tiene tres niveles y no valen lo mismo:**

| Nivel | Qué es | Qué tan fuerte |
|---|---|---|
| **Regla de tabla** (`check`, `unique`, llave primaria) | La base se niega venga el dato de donde venga | Máximo. Ni el editor SQL lo esquiva sin tirarlo abajo primero, y eso queda escrito |
| **Índice único parcial** | Igual de fuerte, pero solo sobre las filas que cumplen una condición (solo las cajas abiertas, solo el contenedor de tipo almacén) | Máximo, dentro de su condición |
| **Guardia dentro de una función** (`security definer`) | La función se niega y explica por qué, en idioma CAYLA (ADR-0022) | Fuerte **solo si entras por la función**. Quien escriba directo en la tabla la esquiva |

**"Dónde"** dice en qué base está puesto: **las dos** (tu máquina y las tiendas),
**producción** (solo las tiendas) o **local** (solo tu máquina — y entonces lo que
pruebas no es lo que corre en Trujillo).

Los nombres de la columna "Nombre exacto" se buscan tal cual:
`grep -rn "<nombre>" supabase/`.

---

## 1 · Candados que existen de verdad

### Inventario — el núcleo

| Qué no puede pasar | Quién lo impide | Nombre exacto | Dónde | Qué pasaría sin esto |
|---|---|---|---|---|
| Que el piso de venta quede en negativo | Regla de tabla **+** guardia que bloquea la fila antes de restar (`for update`) y avisa en castellano, incluido el ajuste negativo | `stock_cantidad_no_negativa` · `fn_aplicar_movimiento` (`unificacion/27_ajuste_con_signo.sql:182` y `:208`; local `0045_ajuste_con_signo.sql:185` y `:214`) | **Las dos** | Vender dos veces la última prenda. El stock deja de ser un número y pasa a ser una opinión; el conteo del mes ya no cierra nunca |
| Que el almacén de la sede quede en negativo | Regla de tabla + la misma guardia, rama almacén | `stock_almacen_cantidad_no_negativa` · `unificacion/27_ajuste_con_signo.sql:147` | **Las dos** | Lo mismo, pero peor: nadie mira el almacén hasta el censo, así que el error vive meses |
| Dos filas de stock para la misma prenda en la misma sede | Llave primaria compuesta | `stock_pkey (variante_id, sede_id)` · `stock_almacen_pkey` | **Las dos** | Dos verdades sobre la misma blusa en la misma tienda. Cada pantalla mostraría la que le tocó |
| Un movimiento de **cero** unidades, o una entrada/salida negativa | Regla de tabla | `movimientos_cantidad_coherente` | **Las dos** | El historial se llena de ruido y una entrada negativa disfrazada de ajuste rompe la reconstrucción del stock. Solo el `ajuste` lleva signo — **ADR-0023** |
| Inventar un tipo de movimiento (por ejemplo `venta`) | Regla de tabla | `movimientos_tipo_check` (`entrada`, `salida`, `ajuste`, `traslado`) | **Las dos** | Una salida de stock "por venta" sin pasar por caja. Lo vendido y lo descontado dejarían de cuadrar — por eso la venta tiene tabla y función propias |
| Dos almacenes en una misma sede | Índice único parcial | `contenedores_un_almacen_por_sede` (sobre `sede_id`, solo `tipo='almacen'`) | **Las dos** | "Lo guardado" dejaría de ser un número y pasaría a ser una búsqueda — **D-38** |
| Meter mercadería en un contenedor de otra sede | Guardia en la función | `fn_aplicar_movimiento` → *"El contenedor % no pertenece a la sede %"* (`unificacion/27:137`) | **Las dos** | Stock de Arequipa guardado en una caja de Trujillo. El almacén contaría prendas que no están ahí |
| Un costo del Taller anotado en una tienda | Disparador de tabla | `costo_taller_historial_solo_del_taller` (`fn_exigir_ubicacion_taller`) · `20261204202000_dos_costos_taller_y_tienda.sql` | **Local** (sin pegar, ADR-0734) | Una tienda con dos costos: lo que vale ahí dependería del libro que lea cada pantalla |
| Cambiar o borrar una fila del costo del Taller | Disparador de tabla | `costo_taller_historial_sin_update` (pista `costo_taller_inmutable`) | **Local** (sin pegar, ADR-0734) | El balance y el diario de un mes cerrado cambiarían sin rastro: se reescribiría lo que valía el Taller |
| Una apertura que mueve el costo o trae prendas, una entrada sin prendas, una reversión sin lo que revierte, un costo infinito | Reglas de tabla | `costo_taller_historial_apertura_quieta` · `_apertura_sin_movimiento` · `_entra_algo` · `_reversion_coherente` · `_montos_finitos` | **Local** (sin pegar, ADR-0734) | Una apertura que «mueve» el costo cambiaría lo que vale el Taller sin que nada entrara, y el balance no lo podría explicar |
| Leer o escribir el costo del Taller por fuera de las funciones | RLS sin políticas + `revoke` (la tabla y la vista `costo_taller_hoy`) | PARTE 5 de `20261204202000_dos_costos_taller_y_tienda.sql` | **Local** (sin pegar, ADR-0734) | La tienda vería lo que le costó al Taller, y una lectura por PostgREST se saltaría `fn_ve_costos_del_taller` |
| La foto del diario de un mes cerrado que no ve una venta interna del Taller corregida después | Disparador de tabla | `diario_vence` en `precios_taller`, `transferencia_items_taller` y `traslado_sobrantes` · `20261204224000_venta_interna_del_taller.sql` | **Local** (sin pegar, ADR-0734) | El mes cerrado seguiría mostrando la venta interna de antes de la corrección, y nadie sabría que su foto quedó vieja |
| Que una falla devuelta al Taller deshaga más prendas de una caja de las que trajo, o más de las que lleva su línea | Disparador de tabla, bajo el candado de la variante (el de `fn_recalcular_costo_variante`, ADR-0188) | `vuelta_al_taller_valida` (pistas `vuelta_de_mas`, `vuelta_mas_que_la_linea`, `vuelta_no_corresponde`, `vuelta_sin_caja`) · `20261205003000_falla_vuelve_al_taller.sql` | **Local** (sin pegar, ADR-0734) | Dos fallas de la misma prenda devueltas a la vez le restarían al Taller dos veces la misma venta: su venta del mes bajaría por prendas que nunca le cobró |
| Una vuelta al Taller con un costo de tienda que alguien eligió, o sin él | Regla de tabla + el mismo disparador (lo pone con el costo de tienda del momento e ignora lo que le pasen) | `vueltas_al_taller.costo_tienda` `not null` · `vuelta_al_taller_valida` | **Local** (sin pegar, ADR-0734) | El asiento de la tienda daría de baja la prenda a un valor inventado, y su 201 dejaría de decir lo mismo que su stock |
| Una prenda «Devuelta al Taller» sin la caja en que volvió, o una línea de caja con dos prendas dañadas | Regla de tabla + índice único parcial | `prendas_danadas_taller_coherente` · `prendas_danadas_vuelta_item_key` | **Local** (sin pegar, ADR-0734) | Dañadas diría que volvió sin que nadie sepa en qué caja, y anular esa caja no podría devolverla a la lista |
| Una caja de falla anulada con su prenda fuera de Dañadas | Disparador de tabla | `falla_vuelve_a_danadas_si_se_anula` (en `transferencias`) | **Local** (sin pegar, ADR-0734) | La prenda volvería a la cuarentena de la tienda sin aparecer en Dañadas: nadie la decidiría |
| Cambiar o borrar lo que una caja de vuelta deshizo | Disparador de tabla | `vuelta_al_taller_inmutable` (pista `vuelta_inmutable`) | **Local** (sin pegar, ADR-0734) | La venta del Taller de un mes cerrado subiría o bajaría sin una caja que lo explique |
| Una prenda en la cuarentena del Taller que no volvió de una tienda por falla, o que sale de ahí sin su desenlace | Disparador de restricción diferido (corre al final de la transacción, solo para lo que toca la cuarentena) | `movimientos_cuarentena_del_taller_solo_fallas` (pista `cuarentena_del_taller_solo_fallas`) · `20261207171000_cuarentena_del_taller.sql` | **Local** (sin pegar, ADR-0734) | Una prenda buena guardada «en cuarentena» o una con falla sacada a mano quedaría lista para viajar a una tienda sin que nadie dijera si se arregló |
| Una falla del Taller anotada sin la caja en que volvió, con una prenda de más o ya resuelta al nacer | Disparador de tabla | `fallas_del_taller_valida` (pistas `falla_del_taller_sin_entrada`, `falla_del_taller_unidad`, `falla_del_taller_nace_resuelta`) | **Local** (sin pegar, ADR-0734) | La lista de Producción pediría decidir sobre prendas que nunca llegaron |
| Un desenlace sin el movimiento que saca la prenda de la cuarentena, o con uno que no calza | Regla de tabla + índice único parcial + el mismo disparador | `fallas_del_taller_resuelta_coherente` · `fallas_del_taller_salida_key` · pista `falla_del_taller_salida_no_calza` | **Local** (sin pegar, ADR-0734) | Diría «Se arregló» con la prenda todavía en la cuarentena, o una baja sin la pérdida en el stock |
| Resolver dos veces la misma prenda, o cambiar o borrar una ya resuelta | Candado de la prenda en el Taller (ADR-0190) + disparador de tabla | `resolver_falla_del_taller` (pista `falla_del_taller_ya_resuelta`) · `fallas_del_taller_inmutable` | **Local** (sin pegar, ADR-0734) | Dos personas que la resuelven a la vez sacarían dos prendas por una: el Taller perdería en el stock una que sigue ahí |
| Leer o escribir las fallas del Taller por fuera de las funciones | RLS sin políticas | `fallas_del_taller` (la leen `fn_fallas_del_taller` y `resolver_falla_del_taller`) | **Local** (sin pegar, ADR-0734) | Una tienda vería las fallas de las demás, y una escritura por PostgREST se saltaría el permiso de Producción |
| Una baja del Taller sin destino, un destino en una prenda que no se dio de baja, otro destino que remate, por kilo, donación o destrucción, o una donación o una destrucción sin su nota | Regla de tabla (las pistas, en la función) | `fallas_del_taller_baja_con_destino` · `fallas_del_taller_destino_valido` · `fallas_del_taller_destino_con_nota` (pistas `falla_del_taller_destino`, `falla_del_taller_destino_sin_nota`) | **Local** (sin pegar, ADR-0734, decisión 43) | Una prenda dada de baja sin que nadie sepa si se remató, se vendió por kilo, se donó o se destruyó; una donación sin a quién ni una destrucción sin acta |
| Una baja del Taller anotada a otra pérdida que la que la persona confirmó | Comprobación en la función, con el candado del costo de la prenda (ADR-0188) tomado | `resolver_falla_del_taller` (`p_costo_visto`, pista `falla_del_taller_costo_cambio`) | **Local** (sin pegar, ADR-0734, decisión 44) | Si en el medio cerraba en el Taller una orden de esa prenda, la baja se anotaba al costo nuevo: la pérdida registrada no era la que se confirmó |
| Leer o escribir `vueltas_al_taller` por fuera de las funciones, o ver la foto vieja de un mes cerrado | RLS sin políticas + `revoke` de las funciones de adentro + `diario_vence` en la tabla | `20261205003000_falla_vuelve_al_taller.sql` | **Local** (sin pegar, ADR-0734) | La web podría anotar una vuelta sin caja ni candado, y el mes cerrado no vería una vuelta corregida después |
| Decir que fue automático un movimiento que firmó una persona, o uno escrito antes; o cambiar esa marca | Disparador de tabla + RLS sin políticas (la escriben los procesos que sueltan prendas solos) | `movimientos_automaticos_solo_al_escribir` (pistas `movimiento_automatico_ajeno`, `movimiento_automatico_fijo`) · `movimientos_automaticos_proceso_check` | **Local** (sin pegar, ADR-0776) | Cualquiera taparía después un movimiento sin autor diciendo que lo hizo el sistema, y nadie lo buscaría |

> El porqué de cada uno —los dos bolsillos, el ruteo al almacén, cómo se reconstruye
> todo desde el historial— está en `modulos/05-inventario-y-movimientos.md`.

### Caja, venta y conteo

| Qué no puede pasar | Quién lo impide | Nombre exacto | Dónde | Qué pasaría sin esto |
|---|---|---|---|---|
| Dos cajas abiertas a la vez en una sede | Índice único parcial | `cajas_sede_abierta_unique` (sobre `sede_id`, solo `estado='abierta'`) | **Las dos** | El cierre del día no cuadra contra nada: las ventas caen repartidas entre dos cajas y el efectivo contado no tiene con qué compararse |
| Vender en una caja ya cerrada | Guardia en la función | `registrar_venta` → *"Esta caja ya esta cerrada"* (`unificacion/37_registrar_venta_p_nota.sql:72`) | **Las dos** | Ventas cayendo en el día de ayer, después de que alguien ya contó la plata y la depositó |
| Cobrar dos veces el mismo carrito cuando se corta la red y la cajera reintenta | Índice único **+** rama de token dentro de la función | `ventas_token_cliente_key` · `registrar_venta(..., p_token)` | **Las dos** | El reintento cobra de nuevo y descuenta el stock de nuevo. Es el escenario diario de una tienda con internet malo — **ADR-0032** y **ADR-0033** |
| Dos conteos abiertos sobre el mismo sitio | Índice único parcial sobre **(sede, ubicación)** | `conteos_un_abierto_por_sede` | **Las dos** | Dos personas contando la misma tienda y cerrando con números distintos. ⚠️ La unicidad incluye `ubicacion`: una sede sí puede tener a la vez un conteo de piso y uno de almacén, a propósito |
| Contar dos veces la misma prenda dentro de un conteo | Regla de tabla | `conteo_lineas_conteo_id_variante_id_key` | **Las dos** | El censo infla el inventario con el doble de lo que hay |
| Un conteo "cerrado" sin fecha de cierre, o uno abierto con ella | Regla de tabla | `conteos_cierre_coherente` | **Las dos** | Un conteo que no es ni abierto ni cerrado. Nadie sabe si ya se aplicó al stock — **ADR-0027** |
| Un conteo ambiguo (alcance por categoría **y** por contenedor a la vez) | Regla de tabla | `conteos_alcance_coherente` | **Las dos** | "¿Qué estamos contando?" respondido de dos formas. El cierre ajustaría prendas que nadie miró |
| Cerrar un conteo sin ninguna prenda contada | Guardia en la función (hint `conteo_vacio`) | `cerrar_conteo` → *"Este conteo no tiene ninguna prenda contada: no se cierra…"* (`20260923120000_conteo_vacio_no_se_cierra.sql`) | **Las dos** (producción desde el 2026-09-22) | Un conteo que no miró nada queda como «cerrado sin diferencias» y se lee como un inventario perfecto — **ADR-0174** |

### Comprobantes y libro contable

| Qué no puede pasar | Quién lo impide | Nombre exacto | Dónde | Qué pasaría sin esto |
|---|---|---|---|---|
| Emitir una **factura sin RUC** | Regla de tabla | `comprobantes_factura_requiere_ruc` | **Las dos** | SUNAT la rechaza y la clienta empresa se queda sin crédito fiscal. Se descubre días después, con el correlativo ya quemado |
| Dos comprobantes con el mismo tipo, serie y número | Regla de tabla **+** reserva del correlativo bloqueando la fila de la serie | `comprobantes_tipo_serie_numero_key` · `fn_reservar_numero_serie` (usa `for update`, `unificacion/17_facturacion_completa.sql:108`) | **Las dos** | Dos boletas 0001-000123. Es observación directa de SUNAT y no hay forma elegante de arreglarlo después |
| Una nota sobre un comprobante que SUNAT todavía no aceptó | Disparador de tabla | `comprobantes_valida_nota_referencia` → `fn_valida_nota_referencia_aceptada` (`unificacion/17:223`) | **Las dos** | Anular contra la nada: una nota que refiere a una boleta que SUNAT terminó rechazando |
| Anular un comprobante sin decir por qué | Regla de tabla | `comprobantes_anulado_tiene_motivo` | **Las dos** | Anulaciones mudas. Al mes nadie recuerda si fue error de la cajera o devolución — **ADR-0016** |
| Un comprobante transmitido sin saber si fue a pruebas o a SUNAT de verdad | Regla de tabla | `comprobantes_transmitido_tiene_entorno` | **Las dos** | Creer que una boleta de prueba es real — **ADR-0015** |
| Un asiento contable **descuadrado** (Σdebe ≠ Σhaber) | Disparador de restricción, diferido al final de la transacción | `asiento_lineas_cuadra` → `fn_asiento_cuadra` (`unificacion/08_funciones_finanzas.sql:23`) | **Las dos** | Un libro diario que no cuadra es un libro que el contador tira entero. ⚠️ Este cuadra el **total**; la línea individual está desprotegida en producción — ver §2 |

### Compras — el dinero

| Qué no puede pasar | Quién lo impide | Nombre exacto | Dónde | Qué pasaría sin esto |
|---|---|---|---|---|
| Que quien no es líder lea los montos de Compras (totales, deuda, pagos, costo por línea, notas de crédito, escaneos) directo de la API | Política de lectura sobre las tablas y el bucket de Storage, todas con la MISMA regla | `fn_puede_ver_dinero_de_compras()` en `compras_select`, `compra_items_select`, `compra_pagos_select`, `compra_adjuntos_select`, `compra_notas_credito_select` y `retail_compras_adjuntos_select` (Storage) — migración `20260919161000_dinero_de_compras_tablas_solo_lider.sql` | **Las dos** (producción desde el 2026-09-19, ADR-0126) | Un integrante con su sesión pide por la API cuánto se debe a proveedores y cuánto cuesta la mercadería de su sede. La pantalla lo escondía; la base no |
| Que alguien lea el historial del costo de cada compra (`costo_historial`) directo de la API | Sin permiso de lectura para la tienda; RLS encendido y sin reglas: se lee solo por funciones `security definer` que preguntan `fn_puede_ver_dinero_de_compras()` (`fn_costo_de_la_prenda`, `fn_costo_de_las_tallas`, …), igual que `variantes.costo` | migración `20261109140000_costo_de_compras_solo_por_funciones.sql` (ADR-0631 act. b) | **Las dos** (producción desde el 2026-11-09) | El costo de lo que llegó en cada compra se leería por un camino distinto al de las pantallas, con otra regla |
| Que quien no es líder reciba dinero de una función de resumen | Guardia dentro de la función (primera instrucción) | `fn_exige_dinero_de_compras` en `resumen_compras`, `resumen_compras_extra`, `deuda_por_vencimiento`, `salidas_caja_30d`, `por_pagar_tramos` — migración `20260919160000_dinero_de_compras_lectura_operativa.sql` | **Las dos** (producción desde el 2026-09-19, ADR-0126) | Las mismas cifras por otra puerta. Ojo: fuerte **solo si entras por la función** — por eso va junto con la política de arriba |
| Que otra migración le quite el candado a una de esas cinco funciones al recrearla | Rutina que lo vuelve a poner (idempotente) **+** prueba que falla si alguna queda sin candado | `fn_aplicar_candado_de_dinero()` (correrla tras pegar cualquier migración de Compras; `{}` = todo con candado) · `pnpm pruebas:dinero-compras` | **Las dos** (producción desde el 2026-09-19, ADR-0126) | El hueco se reabre en silencio: una función reescrita desde una copia vieja no lleva el candado y nadie lo nota hasta que alguien lee lo que no debía |

> El integrante recibe mercadería sin ver dinero por `listar_compras_operativo` y `lineas_compra_operativo`: una lista de
> **permitidos** (devuelven solo las columnas operativas), no de tapados. Si Compras agrega una columna de dinero mañana,
> queda cerrada por omisión — **ADR-0126**. Lo que **no** cubre: el costo por prenda (`fn_productos.costo`) y los datos
> bancarios de `proveedores` son legibles por cualquier sesión (ver §2).

### Compras — el reparto entre tiendas (ADR-0139, verificado en producción el 2026-09-20)

Una factura puede traer mercadería para varias tiendas y cada una recibe lo suyo (`compra_item_destinos`: línea × tienda ×
cantidad). Esto es lo que la base hace cumplir:

| Qué no puede pasar | Quién lo impide | Nombre exacto | Dónde | Qué pasaría sin esto |
|---|---|---|---|---|
| Que lo repartido a las tiendas de una línea no sume su cantidad (12 + 8 de 24) | *Constraint trigger* **diferido**: se valida al confirmar la transacción, así `registrar_compra` inserta la línea y su reparto juntos | `compra_items_reparto_cuadra` (en `compra_items`) y `compra_item_destinos_cuadra` (en `compra_item_destinos`), con `fn_compra_item_reparto_cuadra` — migración `20260919172000_reparto_compra_por_tienda.sql` | producción | Mercadería facturada que ninguna tienda podría recibir completa, o tiendas con más de lo facturado: el stock y la deuda dejarían de contar lo mismo |
| Que una tienda reciba más de lo que le tocó de una línea (y se «coma» la parte de otra) | Guardia dentro de `recibir_compras` (con el `for update` sobre la línea); `recibir_envio` la llama | tope por tienda: «a … le tocan N de esta línea, ya recibió N y cerró N» | producción | Trujillo recibiría las 24 de una línea repartida 12/12 y el Taller se quedaría sin poder recibir nada, sin que nadie lo notara |
| Que se reasigne mercadería que la tienda ya recibió o cerró como faltante | Guardia dentro de la función; solo líder (`fn_puede_registrar_compras`) | `reasignar_reparto_compra` — «solo se mueve lo que aún no recibió ni cerró» | producción | Unidades ya entradas al stock de una tienda quedarían asignadas a otra: recibido mayor que asignado |
| Que alguien escriba directo el reparto o su bitácora saltándose la suma y el rastro | RLS activo **sin** políticas de escritura (solo SELECT) + la bitácora es inmutable | `compra_item_destinos`, `compra_reasignaciones` (`authenticated` sin INSERT/UPDATE/DELETE) y `compra_reasignaciones_inmutables` | producción | Un reparto sin pasar por la RPC no dejaría rastro y podría no sumar |

> Lo que **no** cubre: quién es «líder» para reasignar sigue siendo una sola función (`fn_puede_registrar_compras`); y la suma se
> valida **al confirmar**, no fila a fila (dentro de una transacción el reparto puede estar a medias, y eso es a propósito).
> Un comprobante de **una** sola tienda también tiene reparto (de una tienda): no hay caso especial al leer.

### Proveedores — datos de pago (ADR-0134, 2026-09-19)

| Qué no puede pasar | Quién lo impide | Nombre exacto | Dónde | Qué pasaría sin esto |
|---|---|---|---|---|
| Un CCI que no tenga 20 dígitos exactos, o con letras | Regla de tabla | `proveedores_cci_formato` en `proveedores` | **Producción** (aplicada 2026-09-19) y local | Una transferencia a un destino que el banco rechaza o, peor, que existe y no es el del proveedor |
| Un celular de billetera que no sea de 9 dígitos que empiezan con 9 (o que traiga `+51`) | Regla de tabla | `proveedores_celular_billetera_formato` | **Producción** y local | Yapear a un número que no existe o a otro dueño |
| Una billetera que no sea Yape o Plin, vacía, o con más de 2 entradas | Regla de tabla | `proveedores_billeteras_validas` | **Producción** y local | Una app inventada que la pantalla no sabe abrir |
| Un celular sin app, o una app sin celular | Regla de tabla | `proveedores_billetera_coherente` | **Producción** y local | Un destino de dinero a medias: la pantalla no sabría qué mostrar |
| Un titular de menos de 2 o más de 120 caracteres | Regla de tabla | `proveedores_titular_largo` | **Producción** y local | El control anti-error («compara este nombre con el que muestra el banco») pierde sentido |
| Que alguien que no es líder cambie las cuentas de un proveedor | Guardia dentro de la función (primera instrucción) | `fn_es_lider()` en `guardar_cuentas_proveedor(uuid,text,text,text[],text)`; sin EXECUTE para `anon` | **Producción** y local | Un integrante desviando un pago cambiando un CCI |

> Lo que **no** impide: que el líder cambie un CCI sin dejar rastro (no hay bitácora), ni que dos fichas compartan el mismo CCI
> (no hay índice único a propósito: un mismo dueño puede tener dos fichas legítimas). Ver la sección 2 y ADR-0134.

### Identidad y catálogo

| Qué no puede pasar | Quién lo impide | Nombre exacto | Dónde | Qué pasaría sin esto |
|---|---|---|---|---|
| Una cuenta de acceso que apunte a dos personas | Regla de tabla, del lado de Dynamic | `personas_auth_user_id_key` en `public.personas` (en local la misma regla se llama `personas_auth_user_id_unique`, `0006_...sql`) | **Las dos, con dos nombres** | Ya pasó: un `insert` corrido cuatro veces dejó una cuenta inutilizable, y la pantalla no falla con "no existe" sino con "hay más de una", que es peor de diagnosticar — **ADR-0002**. Recuerda que `retail.personas` es una **vista** sobre Dynamic: el candado vive allá |
| Un rol inventado | Tipo enumerado de Postgres | `rol_usuario` (`admin`, `supervisor_sede`, `integrante`), en `public.personas.rol` | **Producción**. En local es otra cosa: `rol text check (rol in ('lider','integrante'))`, `0001_init.sql:30` | Roles escritos a mano que ninguna política reconoce. ⚠️ Ojo al detalle: **los dos vocabularios ni siquiera coinciden** — lo que local llama `lider`, producción lo llama `admin`. Ver §2 |
| Inventar un código o un tipo de sede | Reglas de tabla, **distintas a cada lado** | Local: `sedes_codigo_check` con lista fija · `sedes_tipo_check` (`0020_contabilidad_cimientos.sql:17-23`). Producción: `retail.sedes` es una **vista**, así que manda Dynamic — `sedes_codigo_formato` (`^[A-Z0-9]{2,8}$`), `sedes_codigo_key`, `chk_sede_tipo` — más `sede_meta_tipo_check` del lado de retail | **Las dos, con reglas que no coinciden** | ⚠️ El candado local hace cumplir el vocabulario **equivocado**: su lista fija incluye `CORP` y las tres sedes `-ALM`, y **D-20 dice que la corporativa se llama `CCO`**. Los tipos tampoco calzan: Dynamic acepta `central/taller/tienda` y `sede_meta` acepta `tienda/fabrica/corporativo/almacen` |
| Dos variantes iguales del mismo producto (misma talla, mismo color) | Índice único sobre la identidad: talla por id (lista cerrada), color por código, y «Sin color» / «sin talla» cuentan como un valor más; activa o no (una desactivada se reactiva, no se repite) | `variantes_identidad_unica` — `(producto_id, talla_id, color_codigo) nulls not distinct` (`20260929045000_corregir_siempre_color_y_talla_de_variantes.sql`, ADR-0263 D-138; vuelve el candado de ADR-0069, que se había ido con la columna `talla` el 17-sep y lo reemplazó `variantes_producto_talla_color_unico`, un UNIQUE común que dejaba pasar dos «Sin color S»; ese UNIQUE se borra) | **Local**; producción al pegar `20260929045000` (hasta entonces producción tiene solo el UNIQUE común) | "Blusa Aurora M vino" existiendo dos veces, con el stock repartido. La clienta la ve agotada mientras hay 4 en la otra fila |
| El color, la talla o el código de una variante cambiados por la API, sin rastro y sin recalcular el código | Disparador de tabla: una sesión de la API (`authenticated`/`anon`) no cambia `color_codigo`, `talla_id`, `codigo` ni `producto_id` con un update directo; solo las funciones SECURITY DEFINER (la corrección desde la ficha, que deja historial y deja el código viejo sonando en `codigos_barras`) | `variantes_identidad_solo_por_funcion` → `fn_variante_identidad_solo_por_funcion()` (42501, hint `identidad_variante`); el camino oficial es `fn_corregir_identidad_variante` (`20260929045000`, ADR-0263 D-136/D-137) | **Local**; producción al pegar `20260929045000` (hasta entonces tiene el candado del ADR-0258, `variantes_identidad_sin_historia`, que solo frena las variantes con historia: una sin historia todavía se cambia con un update directo) | Una Negro S «corregida» a Azul por la API: la etiqueta nueva sigue diciendo …-NEG-S, el análisis cuenta Azul lo vendido como Negro y nadie sabe quién lo cambió («hueco 3») |
| Dos colores que son el mismo escrito distinto (`Vino`, `vino `, `VINO`) | Índice único sobre la **clave normalizada** del nombre | `colores_clave_unica` sobre `fn_clave_texto(nombre)` · más `colores_nombre_key` | **Las dos** | El vocabulario de color se ensucia solo y "ventas por familia de color" deja de significar algo — **ADR-0024** |
| Una familia de color, o un prefijo de categoría, fuera de norma | Reglas de tabla | `colores_familia_color_check` (9 familias) · `categorias_prefijo_formato` (`^[A-Z]{3}$`) · `categorias_prefijo_unico` | **Las dos** | Los códigos cortos nacerían con dos formas distintas conviviendo, y los reportes de tendencia agruparían por un texto libre |
| Un código de barras apuntando a dos prendas | Regla de tabla | `codigos_barras_codigo_key` | **Las dos** | La pistola de la caja cobra una prenda por otra |
| Dos productos o dos variantes con el mismo código corto | Índices únicos | `productos_codigo_unico` · `variantes_codigo_unico` · `variantes_sku_key` | **Las dos** | El código corto deja de servir para lo único que sirve: nombrar una prenda en voz alta por teléfono entre sedes — **ADR-0025** |
| Correr dos veces la misma importación de catálogo | Índice único parcial | `importaciones_token_unico` (solo cuando `token` no es nulo) | **Las dos** | 900 prendas duplicadas de una sola pasada, y cada una con su stock propio |
| Dos versiones de la taxonomía activas | Índice único parcial | `taxonomia_una_sola_activa` | **Las dos** | Dos traducciones distintas del mismo catálogo conviviendo — **ADR-0030** |

---

## 2 · Invariantes que solo sostiene la costumbre

Esto es lo que **todos creen que la base impide y la base no impide**. Ninguna fila de
aquí es una queja: son huecos con nombre, para que nadie construya encima creyendo que
hay piso.

| Qué SÍ puede pasar hoy | Quién debería impedirlo | Lo único que hay en su lugar | Dónde | Qué se rompe cuando pasa |
|---|---|---|---|---|
| **Borrar o editar un movimiento pasado** | Un disparador que rechace `update` y `delete` sobre `movimientos`, más `force row level security` | Nada estructural. **(1)** `movimientos` no tiene política de `UPDATE` ni de `DELETE` — se salva **por omisión, no por decisión**. **(2)** En local, `0004_grants.sql:11` le concede `update` y `delete` a `authenticated` sobre todas las tablas, y `seed.sql:49` va más lejos: `grant all ... to anon, authenticated, service_role`. En producción **ningún archivo del repo concede permisos de tabla sobre `retail`** — pero se le preguntó a la base el 2026-09-12 y la respuesta es que `authenticated` tiene sobre `retail.movimientos` **`UPDATE`, `DELETE` y `TRUNCATE`**. Y esto importa más de lo que parece: **la seguridad por fila NO se aplica a `TRUNCATE`**. Las políticas gobiernan `select`/`insert`/`update`/`delete`; `truncate` las ignora y vacía la tabla entera. O sea que el permiso para borrar toda la historia de un golpe existe hoy, y lo único que lo frena es que la API web no expone ese verbo — una propiedad de la API, no una garantía de la base. **(3)** **Ninguna tabla tiene `force row level security`** (`grep -rn "force row level security" supabase/` no devuelve nada), así que las **41 funciones que corren como dueño** se saltan las políticas por fila enteras. **(4)** No hay ningún disparador sobre `movimientos`: los únicos del repo son los siete `set_updated_at`, `comprobantes_valida_nota_referencia` y `fn_asiento_cuadra` | **Las dos** | Es el peor de todos. `movimientos` es la única fuente desde la que se reconstruye `stock` (`recalcular_stock`). Si se corrompe, no hay de dónde reconstruir nada. **D-22 ordena poner el candado de verdad** — las cuatro piezas están abajo |
| **Una línea de asiento con `debe` y `haber` a la vez, o en negativo** | `linea_debe_xor_haber`, `check (debe >= 0)`, `check (haber >= 0)` | Existen en **local** (`0020_contabilidad_cimientos.sql:115-119`) y **no existen en producción**: allá `retail.asiento_lineas` tiene solo su llave primaria y dos llaves foráneas (`unificacion/06_contabilidad_produccion.sql:105-112`) | ⚠️ **Solo local** | El cuadre total se cumple sobre basura: una línea con `debe = -100` y `haber = -100` **cuadra perfecto**. El libro pasa el control y no significa nada. `docs/ARQUITECTURA.md:318` promete ese `check` como si estuviera puesto en todas partes — **no lo está**. Hoy sale barato cerrarlo: `asiento_lineas` tiene **0 filas** en producción |
| **Un movimiento que dice pertenecer a una venta que no existe** | La llave foránea `movimientos.venta_id → ventas.id` | Existe en local (`0010_stock_concurrencia.sql:19-20`); en producción la columna se declaró suelta, `venta_id uuid,` sin `references` (`unificacion/05_operacion.sql:216`) | ⚠️ **Solo local** | Lo vendido y lo descontado dejan de poder cruzarse fila por fila, que es justo lo que hace falta para devoluciones (**D-34**) |
| **`movimientos.motivo` con cualquier texto** | Un `check` con vocabulario cerrado, o una tabla de motivos | Nada. En producción `movimientos` solo tiene `movimientos_tipo_check`, `movimientos_canal_check`, `movimientos_cantidad_coherente` y su llave primaria — **ningún candado sobre `motivo`**. El catálogo de motivos vive únicamente en TypeScript (`packages/shared/src/enums.ts:29`) y el formulario ofrece además un campo de **texto libre** (`MovimientoModal.tsx:210`) | **Las dos** | Dos cosas. Una: agrupar el historial por motivo deja de ser confiable — "venta", "Venta" y "venta online" son tres motivos distintos. Dos: rompe la fila de abajo |
| **`stock.ultima_venta` que se queda congelada** | Que "esto fue una venta" salga de un dato estructurado (el `venta_id`, el tipo), no de comparar un texto | `fn_aplicar_movimiento` lo decide con una **comparación exacta de texto**: `ultima_venta = case when m.motivo = 'venta' then m.created_at else ultima_venta end` (`unificacion/27_ajuste_con_signo.sql:197`, local `0045:200`). Una `V` mayúscula, un espacio de más o un motivo más descriptivo y la fecha **no se toca, en silencio** | **Las dos** | Se cae **"qué se está quedando"**, uno de los tres números que Felipe mira primero (**D-52**). Una prenda que se vende todos los días puede aparecer como muerta hace seis meses, y la rebaja se decide sobre una mentira |
| **Recalcular o reescribir el `codigo` de un producto** | Algo que niegue el `update` sobre esa columna | Nada. **ADR-0025 dice textualmente que el código "se asigna una vez y nunca se recalcula"** — y eso lo sostiene solo la disciplina de quien escribe el SQL: `productos_update_lider` permite editar cualquier columna, incluida `codigo`, y no hay disparador que lo impida. Lo único puesto es la unicidad (`productos_codigo_unico`), que no dice nada sobre cambiarlo | **Las dos** | El código corto es lo que se dice por teléfono entre sedes y lo que va impreso en la etiqueta. Si se recalcula al reclasificar, la etiqueta pegada en la prenda deja de existir en el sistema |
| **Cerrar un mes y seguir escribiendo en él** | Un candado de período contable | No existe ninguna tabla ni función: `periodos_contables`, `cerrar_periodo`, `cerrar_mes` no aparecen ni en `supabase/migrations/` ni en `supabase/unificacion/` | **Las dos** | El contador cuadra marzo y en abril alguien registra un gasto con fecha de marzo. Lo cuadrado se descuadra solo — **D-23**. Las cinco puertas abiertas están en `modulos/11-finanzas-operativas.md` |
| **Editar una caja ya cerrada** | Que la política de `update` mire el estado | ~~`cajas_update` en producción permite editar cualquier caja de tu sede~~ **Cerrado** (verificado 2026-09-23, solo lectura): en producción `retail.cajas` solo tiene `cajas_select`; sin política de UPDATE nadie reescribe un cierre por la API. En la base local tampoco existe (solo `cajas_select`); la vieja era `cajas_update_propia_sede`, `0007_finanzas.sql:66` | **Las dos** | El cierre de caja es el tercero de los tres números de **D-52**, y hoy se puede reescribir después de contado |
| **Que el candado de permisos deje pasar a quien no tiene sede** | Que un candado devuelva `false` cuando no sabe, nunca `NULL` | Producción está **cerrada**: `retail.puede_operar_sede` usa `coalesce(...)` (`unificacion/03_candados.sql:76-79`). **Local está abierto**: `fn_puede_operar_sede` (`0012_rpc_valida_sede.sql:15-26`) devuelve `NULL` si la persona no tiene sede, y **las 35 llamadas** que hay en `supabase/migrations/` usan el patrón `if not fn_puede_operar_sede(...) then raise` — y **`not NULL` no es true**: la excepción no se dispara y el permiso pasa solo | ⚠️ **Solo local** | Al revés de lo que se suponía: **el hueco está en tu máquina, no en las tiendas**. Una prueba local puede pasar un candado que producción sí frena, y al revés |
| **Que un integrante no vea el costo de cada prenda** | Que `fn_productos` y las pantallas del catálogo escondan `costo` a quien no es líder, como ya se hace con el dinero de Compras (ADR-0126) | Nada. `fn_productos` devuelve `costo` y `precio` a cualquier usuario con sesión y el catálogo no lo oculta: el costo unitario por prenda lo ve hoy un integrante **por diseño del catálogo, no por decisión**. Cerrarlo toca Inventario, Productos y Vender a la vez, así que ADR-0126 no lo toca | **Producción** (verificado 2026-09-19) | Quien vende ve cuánto le cuesta la mercadería a CAYLA y con cuánto margen la vende. Solo Felipe decide si eso está bien |
| **Que un integrante no lea los datos bancarios de un proveedor** | Una política de `proveedores` (o un candado por columna) que deje `banco`, `cuenta_bancaria` y, desde 2026-09-19, `cci`, `celular_billetera`, `billeteras` y `titular_cuenta` solo al líder | Nada. `proveedores_select` es `auth.role() = 'authenticated'`: cualquier usuario con sesión lee RUC, teléfono, contacto, **banco y cuenta bancaria** de todos los proveedores directo de la tabla (las funciones `fn_proveedores*` sí enmascaran, pero la tabla no) | **Producción** (verificado 2026-09-19) | Un dato bancario a la vista de todo el personal. Es del módulo de Proveedores; Felipe decidió (2026-09-19) resolverlo al final del proyecto, las cinco columnas de pago juntas o ninguna (ADR-0134). Además, no hay bitácora de cambios de cuenta |
| **Cuatro niveles de permiso que en realidad son dos** | Que los candados lean los cuatro niveles del acta (Admin · Líder de equipo · Integrante · Solo lectura, **D-12**) | Producción distingue dos: `retail.es_lider()` es `coalesce(public.fn_rol_actual() = 'admin', false)` — **el rol `supervisor_sede` no pasa ningún candado de `retail`**. `retail.es_supervisor()` existe y **no la usa ni una política, ni una RPC, ni una pantalla**. *Solo lectura* no existe en ninguna parte | **Las dos** (local con otro vocabulario: `lider` / `integrante`) | Hoy **solo Felipe puede dar de alta catálogo en las tiendas**: `productos_insert_lider`, `variantes_insert_lider`, `categorias_insert_lider` y `colores_insert_lider` exigen `es_lider()` = `admin`. El contador externo no puede recibir acceso sin darle poder de escritura, y el permiso temporal para cubrir otra sede (**D-14**) no tiene dónde apoyarse |

### El caso grave: lo que la documentación promete y producción no tiene

De todo lo anterior, uno solo es de la familia "lo escrito miente": el
**`linea_debe_xor_haber` de `asiento_lineas`**. `docs/ARQUITECTURA.md:318` lo da por
puesto. Está en tu máquina y **no está en las tiendas**. Cualquiera que lea la
documentación, pruebe en local y vea que la base rechaza la línea torcida, va a
concluir —razonablemente y en falso— que producción también la rechaza.

Es además el ejemplo perfecto de la brecha real entre las dos bases, que **no es "local
va adelante"**: producción tiene tablas y funciones vivas que ningún archivo del repo
crea, y al mismo tiempo le faltan candados que el repo sí escribe. Reconstruir
producción desde el repo daría una base **distinta** de la real. Eso está medido en
`modulos/14-plataforma-y-esquema.md` y `generado/DRIFT.md`.

### Por qué nada de esto se arregla "validando en la pantalla"

Porque la pantalla no es la única puerta. Hoy escriben en producción: la aplicación
web, las 56 funciones del esquema `retail`, el editor SQL (**D-11**) y, de aquí en
adelante, cualquier agente de IA que trabaje en este repo. Una validación en React
protege a la persona que usa esa pantalla. No protege al inventario.

Y hay un detalle que lo empeora: **no existe ni una sola prueba automática sobre el
núcleo de stock** (**D-25**). Los cuatro errores de esa familia que se encontraron este
año se encontraron leyendo SQL a mano.

---

## La regla de oro

> **Si un estado imposible se puede alcanzar, el diseño está mal — no el código.**

No se parcha con una validación más arriba. No se parcha con "acordémonos de no
hacerlo". Se corrige donde vive el problema: el esquema, la política de fila o la
función.

La prueba para saber de qué lado estás es una sola pregunta:

> *Si mañana alguien pega un `insert` a mano en el editor SQL de producción, ¿el estado
> malo entra?*

Si la respuesta es **sí**, no tienes un invariante: tienes una costumbre. Y las
costumbres se pierden cuando entra gente nueva, cuando alguien tiene prisa un sábado, o
cuando un agente de IA escribe código correcto contra un modelo permisivo.

El orden importa: **un candado se pone antes de que la tabla tenga datos sucios.**
Poner `check (cantidad >= 0)` sobre una tabla que ya tiene filas en negativo falla, y
entonces hay que limpiar a mano con el negocio corriendo. Por eso hoy cerrar el hueco
de `asiento_lineas` cuesta un `alter table` (0 filas) y cerrar el de `movimientos`
cuesta pensarlo bien (28 filas y contando).

---

## Cómo se corrige un error sin borrar historia (D-22)

**No se borra: se escribe lo contrario.**

Alguien registra la recepción de un lote y anota **10 blusas que nunca llegaron** —
venían en la guía, la caja llegó incompleta y nadie lo notó hasta el día siguiente. La
tentación es entrar a la base y borrar esa fila.

| Paso | Qué se escribe |
|---|---|
| El error, que **se queda** | `tipo='entrada'`, `cantidad=10`, del 12-09, con su `usuario_id` |
| La corrección, que **se agrega** | `tipo='ajuste'`, `cantidad=-10`, `motivo='corrige la entrada del 12-09, el lote llegó incompleto'` |
| Resultado en `stock` | 10 − 10 = **el número queda correcto** |
| Resultado en el historial | Se ven **las dos filas**, cada una con quién y cuándo |

Borrar la fila mala haría lo contrario: número bien, historia mentirosa. Nadie podría
explicar después por qué el conteo de esa noche no cuadró, ni por qué el proveedor
factura 10 unidades que el sistema dice que nunca entraron. Es la lógica del libro
contable: un asiento equivocado se corrige con un contra-asiento, **no con corrector
líquido**.

**Dos avisos para no equivocarse de herramienta:**

- **No uses una `salida` con `motivo='merma'` para "arreglar" el número.** Eso afirma
  que la mercadería se perdió, cuando lo que pasó es que el sistema estaba equivocado —
  y ensucia para siempre el cálculo de merma. La merma es una pérdida real; la
  corrección es un error de captura.
- **La base ya permite el ajuste negativo** (`movimientos_cantidad_coherente`,
  ADR-0023), pero **la pantalla todavía no**: `MovimientoModal.tsx:149` tiene `min={1}`
  y `packages/shared/src/schemas.ts:20` exige `positive()`. Hasta que se cambien esas
  dos líneas, la corrección solo se puede escribir desde el editor SQL.

**Lo que falta para que D-22 esté cumplido son cuatro piezas, no una:**

1. Un disparador `before update or delete on movimientos` que siempre rechace, con un
   mensaje que diga qué hacer en su lugar.
2. `alter table movimientos force row level security`, para que tampoco las funciones
   que corren como dueño lo esquiven.
3. Quitarle `update` y `delete` sobre `movimientos` al rol `authenticated`
   (`0004_grants.sql:11` y `seed.sql:49` en local) — y **primero mirar qué tiene
   concedido de verdad en producción**, que no está escrito en ningún archivo del repo.
4. El gemelo de producción, con el prefijo `retail.` en cada tabla (`CLAUDE.md`, *Cómo
   aplicar SQL a producción*).

Y la salida de emergencia queda abierta a propósito: el candado **frena a la aplicación,
no a Felipe**. Desde el editor SQL de producción se puede desactivar un minuto, corregir
y volver a activar — y esa mano deja rastro (**D-11**). Dicho con las palabras de la
decisión: **imposible por accidente, posible a propósito y con rastro.**

---

## Antes de tocar una tabla: la lista de cuatro

1. **¿Qué estado imposible estoy habilitando?** Escríbelo en una frase. Si no puedes,
   todavía no entiendes el cambio.
2. **¿Ese estado lo impide la base o lo impide la costumbre?** Busca el nombre en la
   §1. Si no está ahí, está en la §2 — o en ninguna parte.
3. **¿Lo estoy poniendo en el nivel más fuerte posible, y en las dos bases?** Regla de
   tabla antes que guardia de función; guardia antes que validación de pantalla. Y un
   candado que solo está en local no es un candado: es una diferencia.
4. **¿Queda escrito?** Un candado nuevo necesita su ADR el mismo día (**D-10**), su
   línea en este archivo y su fila en el diccionario generado (`pnpm datos:generar`).
   Un candado que nadie sabe que existe se termina borrando porque "estaba estorbando".

---

*Este archivo lo gobiernan **D-21** (el pasado se reconstruye), **D-22** (el historial
se vuelve inmutable de verdad, y el error se corrige escribiendo lo contrario), **D-23**
(el mes se cierra con llave), **D-25** (pruebas sobre el núcleo de stock antes del
censo), **D-34** (venta y comprobante se unen), **D-38** (un almacén por sede),
**D-12** y **D-14** (los cuatro niveles de permiso y el permiso temporal), **D-11** (la
salida de emergencia con rastro) y **D-16** (las dos bases se describen lado a lado).
Verificado el 2026-09-12 contra el esquema `retail` del proyecto de producción. Si
alguna decisión cambia, se corrige primero en `DECISIONES-2026-09-12.md`.*
