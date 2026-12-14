# ADR-0734 — Dos costos: lo que está en el Taller vale lo que le costaron sus órdenes, y lo que está en una tienda, su costo de tienda

- **Pegado en producción (2026-12-10):** todas las migraciones de este ADR ya están en producción (PR #2131): donde abajo dice «sin pegar», era antes de esa fecha. Se pegaron en orden de versión, cada una en su transacción, después de un ensayo en producción que terminó en excepción a propósito (383 de 383 huellas esperadas); al terminar, las mismas 383 coinciden.
- **Fecha:** 2026-12-04 · **Estado:** **«Dos costos», elegido por Felipe (2026-12-04), para la actividad 3 de la opción A (ADR-0733). La parte 3a
  (los dos costos) está construida y probada en local: migración `20261204202000_dos_costos_taller_y_tienda.sql` y prueba `pnpm pruebas:dos-costos`.
  La parte 3b (la venta interna: el ingreso del Taller cuando una tienda recibe) también: migración `20261204224000_venta_interna_del_taller.sql`
  y prueba `pnpm pruebas:venta-interna-taller`. La parte 3c («Devolver al Taller»: una falla vuelve al Taller y deshace su venta) también:
  migración `20261205003000_falla_vuelve_al_taller.sql` y prueba `pnpm pruebas:falla-vuelve-al-taller`. Ninguna está pegada en producción. Van
  con las migraciones de las 9 actividades, al final y en orden. El PR #2098 (ADR-0735) ya está integrado (2026-12-07): la regla de los dos costos
  al deshacer una entrada vive en su puerta, migración `20261207234000_dos_costos_al_deshacer_una_entrada.sql` (ver «Choque con el PR #2098»), sin
  pegar. La 3b no se pega
  sola: va con la actividad 4, en la misma ventana (ver «Lo que no hace la 3b»). Antes de la 4, las líneas del Balance (decisiones 29 y 30):
  migración `20261205151000_lineas_del_balance.sql` y prueba `pnpm pruebas:lineas-del-balance`, también sin pegar. La actividad 4 (el consolidado
  quita el margen del Taller en las prendas que las tiendas no vendieron, decisiones 31 a 34) está construida y probada en local: migración
  `20261205152000_margen_del_taller_sin_vender.sql` y prueba `pnpm pruebas:margen-sin-vender`, sin pegar. La parte 3d (la cuarentena del Taller,
  elegida por Felipe el 2026-12-05, decisiones 35 a 44) también: migración `20261207171000_cuarentena_del_taller.sql`, prueba
  `pnpm pruebas:cuarentena-del-taller` y su lista en Producción ▸ Órdenes, sin pegar. La 3c se pega con ella, en la misma ventana. La 5a-1 (una
  orden sin tela anotada entra con costo estimado, decisiones 45 a 48) también: migración `20261208001000_orden_con_costo_estimado.sql`, prueba
  `pnpm pruebas:orden-costo-estimado` y la hoja «Guardar en el almacén», sin pegar. La 5a-2 (completar el costo, decisiones 49 a 51) también:
  migración `20261208140000_completar_el_costo_de_una_orden.sql`, la misma prueba y la hoja «Completar el costo», sin pegar. La 5b (la orden
  desde el teléfono, decisiones 52 a 54) es solo de pantalla: sin migración. La actividad 6 (una sola puerta: Recibir deja de aceptar «CAYLA
  SAC», decisiones 55 y 56) está construida y probada en local: migración `20261208173000_una_sola_puerta_del_taller.sql` y prueba
  `pnpm pruebas:una-sola-puerta-del-taller`, sin pegar.**
- **Números reservados (ADR-0381):** ADR-0734 y las migraciones `20261204202000`, `20261204224000`, `20261205003000`, `20261205151000`,
  `20261205152000` (la de la actividad 4), `20261207171000` (la de la 3d), `20261207234000` (la integración con ADR-0735), `20261208001000` (la 5a-1), `20261208140000` (la 5a-2) y `20261208173000` (la actividad 6) (`pnpm reservar`,
  rama `claude/business-units-empresa-40d327`).
- **Cambia:** ADR-0067. El costo de una prenda era uno solo, el promedio ponderado de todas sus sedes; ahora son dos. También cambia la decisión 10
  de ADR-0733: el costo real de lo que sale del Taller pasa a ser el costo del Taller.
- **Complementa:** ADR-0188 (el orden de los candados), ADR-0298 (el costo atípico), ADR-0515 (corregir el costo de la última compra), ADR-0668 (el
  costo declarado hasta la primera compra) y ADR-0404 (la prenda de más).

## El problema

Hasta hoy una prenda tiene un solo costo en todo el ERP: `variantes.costo`, el promedio ponderado de ADR-0067. Cada compra y cada cierre de orden lo
recalculan con todas las prendas iguales de todas las sedes. Con el Taller como unidad de negocio, eso ya no sirve.

Un ejemplo. La tienda de Lima tiene 60 casacas compradas a S/ 64, y el Taller cierra una orden de 20 iguales que le costaron S/ 18. Con un solo
costo, la casaca pasa a costar (60 × 64 + 20 × 18) ÷ 80 = S/ 52.50 en todas partes. La tienda «abarata» lo que compró y el Taller «encarece» lo que
cosió.

El problema crece en la actividad 3b. Cuando la tienda reciba al precio del Taller, con su margen, ese precio se mezclaría con el costo de las
órdenes de lo que todavía está en el Taller. El Taller se vería con un margen sobre su propio stock.

## Lo que decidió Felipe (2026-12-04)

- **«Dos costos».** Lo que está en el Taller vale lo que le costaron sus órdenes; lo que está en una tienda, su costo de tienda.
- **«Devolver al Taller»**, para una falla que la tienda devuelve. Lo construye la 3c. En sus palabras: desde Dañadas, una prenda que vino del
  Taller vuelve en una caja marcada «Falla»; cuando el Taller la recibe, se le resta el precio con que la entregó. Queda escrito que fue falla
  (sirve para medir la calidad del Taller) y no se mezcla con devolver lo que no se vende (actividad 7). «Sacar a arreglar» sigue igual: la
  prenda vuelve a la tienda y no resta nada.
- **«Cuarentena del Taller» (2026-12-05)**, para la prenda que vuelve por falla. Entra a una cuarentena del Taller y no se puede enviar hasta que
  alguien la marque «Se arregló» (vuelve a su stock) o la dé de baja. Así nunca vuelve sin arreglar a una tienda, y el Taller ve sus fallas
  juntas, lo que mide su calidad. Lo construye la 3d, después de la actividad 4.

## Las decisiones de la 3a

**1. El costo del Taller vive en su propio libro, que solo agrega filas.**
- DECIDÍ:
  - `retail.costo_taller_historial` guarda cada cambio del costo de una prenda en un Taller. Tiene la forma de `costo_historial`, más la sede.
  - El costo de hoy es su última fila (vista `retail.costo_taller_hoy`). Sin filas, la prenda vale en el Taller su costo de tienda.
  - El costo de tienda sigue en `variantes.costo`, con su libro `costo_historial`, como siempre.
  - Así toda prenda tiene un costo en cada sede, sin una segunda copia que mantener.
- DESCARTÉ:
  - Una columna `costo_taller` en `variantes`, o una tabla `(prenda, Taller, costo)` que se actualiza. Es una copia que puede quedar distinta del
    libro, y `variantes` es núcleo.
  - Un costo para cada sede. Las tiendas compran a los mismos proveedores y se pasan prendas a diario: separarlas cambiaría el margen de cada venta
    y de cada traslado entre tiendas, sin que nadie lo pidiera.
- SE ROMPE SI: el Taller empieza a vender directo, como mayorista (ADR-0547). La venta toma `variantes.costo` (el costo de tienda), no el del Taller.
  Hoy el Taller no vende: 0 ventas, medido el 2026-12-04.

**2. Lo que entra, entra al costo de la sede donde entra.**
- DECIDÍ: `fn_recalcular_costo_variante` mira la sede del movimiento.
  - En una tienda, promedia con lo que hay fuera de los talleres.
  - En un Taller (el cierre de una orden, una caja que llega), promedia con lo que ese Taller tenía, a su costo, y escribe la fila del Taller.
  - El cierre sigue escribiendo su fila en `costo_historial`, porque la leen el diario de Producción, la reversión, la historia de la prenda y el
    precio del Taller. Pero el costo de tienda no cambia por él.
  - La excepción: si fuera de los talleres no queda ninguna prenda, el costo de tienda sigue al del Taller. Así la ficha, el catálogo y los precios
    dicen lo que de verdad cuesta.
  - Hoy las 32 tallas y colores cosidos están solo en el Taller: para ellas nada cambia.
- DESCARTÉ:
  - Que el cierre deje de escribir `costo_historial`: habría que cambiar cinco lectores más, sin ganar nada.
  - Que el costo de tienda nunca siga al Taller: una prenda que solo existe en el Taller mostraría en la ficha un costo viejo, o 0.
- SE ROMPE SI: fuera de los talleres no queda ninguna prenda, pero hay una caja viajando entre dos tiendas. El costo de tienda sigue al del Taller, y
  la caja, al llegar, vale el costo del Taller. Pasaba igual con un solo costo: el promedio nunca contó lo que viaja.

**3. El costo del Taller se separa solo cuando hace falta.**
- DECIDÍ:
  - Al pegar no se copia nada.
  - El disparador `trg_costo_taller_se_separa` corre después de que cambia `variantes.costo` de una prenda con libro. Abre una fila «apertura», con
    el costo de ANTES, en cada Taller donde la prenda tiene stock y todavía no tiene filas. Así una compra en Lima no cambia lo que vale algo que
    está en el Taller.
  - Una prenda sin libro no se separa: su costo es el declarado en la ficha, o el que eligió una fusión (ADR-0668). Corregirlo en la ficha corrige
    los dos.
- DESCARTÉ:
  - Abrir al pegar una fila por cada prenda con stock en el Taller. Cada prenda que llegue después sin pasar por un cierre necesitaría su apertura
    igual; el disparador cubre los dos casos con una sola regla.
  - Que cada función que escribe el costo abra la fila ella misma. Hoy son cinco, y la sexta se olvidaría.
- SE ROMPE SI: alguien corrige costos en lote con `session_replication_role = replica`, que apaga los disparadores. Lo que está en el Taller sin
  filas cambia de costo con la tienda, sin apertura, y el balance lo ve como una diferencia sin causa.

**4. Una caja que cruza entre el Taller y una tienda conserva su valor.**
- DECIDÍ: el disparador `trg_costo_cruza_al_entrar` corre al insertarse la entrada de un traslado.
  - Promedia la caja en el costo de su destino con lo que costaba al salir.
  - Si salió del Taller, usa el costo real que la caja congeló al enviarse (ADR-0733). Si no, el costo de su sede en el instante en que salió
    (`fn_costo_en_al`).
  - Su fila es 'traslado', un origen nuevo en `costo_historial`.
  - Lo que sale de un costo entra igual al otro: el balance solo ve el redondeo.
  - Entre dos tiendas no hace nada, como siempre.
  - Con una prenda sin libro tampoco hace nada: su costo declarado vale igual en los dos lados. Recalcularlo lo volvería oficial sin que nadie
    comprara nada, y la ficha ya no dejaría corregirlo.
  - **Desde la 3b**, una línea que salió del Taller con precio entra a la tienda a ese precio (decisión 13). Lo de arriba sigue valiendo para una
    línea sin precio, para la caja que vuelve al Taller y para la prenda de más que no venía en la caja.
- DESCARTÉ:
  - Que la caja entre al costo del destino sin promediar. Cada caja haría aparecer o desaparecer la diferencia: 10 casacas a S/ 18 que entran a una
    tienda que las tiene a S/ 64 «ganarían» S/ 460 sin que nadie vendiera nada.
  - Promediar al salir, en `iniciar_traslado`: mientras viaja, la caja no está en ninguna sede.
- SE ROMPE SI: el Taller cierra otra orden de esa talla y color mientras la caja viaja. La caja entra con el costo que congeló al salir, pero el
  balance vale lo que viaja al costo del Taller de ese día. La diferencia sale sin causa. Con un solo costo pasaba lo mismo con una compra durante el
  viaje (backlog).

**5. Revertir un cierre (y deshacer una tanda) devuelve el costo de la sede donde entró.**
- DECIDÍ: la regla vive en la puerta de ADR-0735, `fn_revertir_costo_de_entrada`, reescrita con los dos costos en `20261207234000`. La 3a la
  escribía en `fn_revertir_costo_del_cierre` (ver «Choque con el PR #2098»). El cierre de una orden y una tanda de «Llevar al stock» le preguntan a
  la misma puerta, que responde según dónde entró la prenda:
  - Entró a un Taller con los dos costos: devuelve el costo de ESE Taller a lo que era antes de la entrada, si nada más entró ahí después y si el
    costo es el que dejó. Si no, frena con las pistas de siempre: `revertir_costo_mezclado` y `revertir_costo_desalineado`. El de tienda sigue la
    regla de la entrada.
  - Entró a una tienda: devuelve el costo de tienda, como antes. Su fila cuenta solo lo que hay fuera de los talleres, que es lo que vale a ese
    costo: así el balance no ve una diferencia sin causa.
  - Entró a un Taller antes de los dos costos (un cierre de antes de pegar, sin fila del Taller): se revierte como siempre, con el costo único.
    Antes de devolver el costo de tienda, abre cada Taller en el costo de antes de la entrada: si no, el disparador de la decisión 3 congelaría en
    el Taller el costo que se está deshaciendo.
- DESCARTÉ:
  - No dejar revertir los cierres de antes de pegar. Las órdenes ya cerradas en producción se quedarían sin reversa.
  - Dejar la regla en `fn_revertir_costo_del_cierre`, como la escribió la 3a. En producción la 3a se pega después de ADR-0735 y pisaría su delegado
    con una función que escribe `variantes.costo` por su cuenta (el candado `costo-solo-por-sus-puertas` la rechaza). Y deshacer una tanda que
    entró al Taller seguiría devolviendo el costo de tienda.
- SE ROMPE SI: una tienda deshace una tanda después de que el Taller cerró una orden de esa misma talla y color. La orden deja su fila en
  `costo_historial` (decisión 2), y para la tienda es una entrada posterior: la puerta responde «mezclado» aunque la orden no le movió el costo
  de tienda. Frena de más, nunca de menos, y la salida es «Ajustar stock», como cuando entra otra compra. Si pasa seguido, se afina mirando solo
  las filas que movieron el costo de tienda.

**6. Cada sede vale a su costo en todo lo que valoriza.**
- DECIDÍ: usan el costo de la sede de cada prenda:
  - Existencias;
  - el balance (stock, en tránsito y sus causas);
  - el conteo;
  - las pérdidas, también las del camino;
  - las mermas y sobrantes del diario, la carga inicial y lo de Producción;
  - el estado de resultados.

  Son reemplazos anclados, no funciones recreadas. `pg_temp.reemplazar_dos_costos` exige que el texto viejo aparezca exactamente las veces
  esperadas, y si el nuevo ya está, no hace nada.
- DESCARTÉ: recrear esas funciones enteras. Varias llevan parches vivos de otras ramas, y recrearlas los borraría.
- SE ROMPE SI: alguien vuelve a pegar después una migración vieja que recrea entera una de esas funciones. Queda con un solo costo, sin error.
  - Por eso el encabezado de la migración pide volver a pegarla entera después.
  - El caso 11 de la prueba pone en rojo el CI si Existencias o el balance dejan de leer el costo de su sede.

**7. Lo de hoy, con una vista; lo de una fecha, con PL/pgSQL.**
- DECIDÍ:
  - Lo de hoy se lee de a muchas prendas, uniendo la vista `costo_taller_hoy` una sola vez: `coalesce(costo del Taller, variantes.costo)`.
  - Lo de una fecha, fila por fila, con `fn_costo_en_al`, en PL/pgSQL. En un Taller con filas hasta ese instante, toma su última fila. Si no, toma
    el costo único de entonces (`fn_costo_variante_al`): así los meses pasados no cambian.
  - Medido de nuevo el 2026-12-04, en la base local, con 8,141 filas de stock (el volumen de producción):

    | Lectura | Dos costos | Un solo costo |
    |---|---|---|
    | Existencias | 13 ms | 12 ms |
    | El balance de hoy | 9.5 ms | 9 ms |
    | El balance de ayer | 105 ms | 94 ms |
- DESCARTÉ:
  - Preguntar `fn_costo_en` fila por fila, que fue la primera versión. Llevaba Existencias de 12 a 180 ms: Postgres no puede meter una función SQL
    así dentro de la consulta, y la llamaba 8,000 veces para que cambiaran 32 filas.
  - La lectura a una fecha en SQL. Postgres preparaba de nuevo la función de adentro en cada fila: de 735 a 1,021 ms.
- SE ROMPE SI: el libro del Taller pasa de unas 100,000 filas. La vista recorre todo el libro en cada lectura. Al pegar empieza vacío; el estimado a
  tres años es de unas 10,000 (unas 600 tallas y colores al año, pocas filas cada una), y eso sigue en milisegundos.

**8. «La última fila» es la que llegó última.**
- DECIDÍ:
  - La vista y `fn_costo_en_al` toman la última fila por orden de llegada (`orden`, una identidad), con el índice
    `(variante_id, ubicacion_id, orden desc)`.
  - A una fecha, toman la última que llegó con `created_at` hasta ese instante.
- DESCARTÉ: ordenar por `created_at`, que es la hora en que empezó la transacción. Dos transacciones que se cruzan escriben en un orden y con sus
  horas al revés: la que empezó antes espera el candado de la prenda y escribe después. Ordenando por hora, «hoy» tomaría 22 y «a esta hora» 20. Es
  el caso 6 de la prueba, que con la regla vieja sale en rojo.
- SE ROMPE SI: una transacción empieza antes de la medianoche y escribe su fila después. Esa fila cuenta en el balance de ayer. Pasa igual con
  `costo_historial` desde ADR-0067.

**9. Recibir una caja que cambia de costo toma los candados en el orden del ERP.**
- DECIDÍ: cuando la caja cambia de costo, estas tres bloquean la variante antes que el stock, en el orden de ADR-0188 (líneas de compra →
  variantes → stock):
  - `confirmar_traslado`;
  - `cerrar_traslado_con_diferencia`;
  - `resolver_sobrante_traslado`, la prenda de más que «salió del origen» (ADR-0404).
- DESCARTÉ: dejar que el recálculo bloquee la variante desde el disparador, después del stock. Una compra y una recepción de la misma prenda al
  mismo tiempo se esperarían en círculo, y Postgres cortaría una.
- SE ROMPE SI: una función nueva recibe traslados sin tomar ese orden. Ninguna prueba lo ensaya con dos sesiones reales a la vez (backlog).

**10. El costo atípico de un cierre se compara con el del Taller.**
- DECIDÍ: `cerrar_produccion` pregunta por el costo atípico (ADR-0298) comparando contra el costo del Taller de la orden (`fn_costo_en`), que es el
  promedio al que la orden entra.
- DESCARTÉ: compararlo con el costo de tienda. Con el precio del Taller (3b), ese costo lleva su margen, y toda orden normal saldría «bajó mucho»: en
  el caso 8, 18 contra 64.
- SE ROMPE SI: es la primera orden de una talla y color que también se compra. Mientras el Taller no tiene filas, su costo es el de tienda (lo
  comprado), y la orden puede salir «bajó mucho». Se confirma una vez, y desde ahí el Taller tiene el suyo.

**11. «Corregir la última compra» no toca lo que vive en el Taller.**
- DECIDÍ: `fn_costo_compra_corregible`, `previsualizar_correccion_de_costo` y `corregir_costo_de_compra` (ADR-0515) se niegan, con la pista
  `costo_del_taller`, si la compra entró a un Taller o si la última fila es una caja que cruzó. La vista previa no da números, y el aviso dice por
  qué.
- DESCARTÉ: corregir desde ahí el costo del Taller. Rehacer su promedio pide su propia fila y su propio aviso, y hoy no hay ninguna compra recibida
  en el Taller (medido el 2026-12-04).
- SE ROMPE SI: el Taller empieza a recibir prendas compradas. Una mal anotada no se podría corregir desde «Costo» (backlog).

**12. Nadie lee el costo del Taller por fuera.**
- DECIDÍ:
  - El libro y su vista tienen RLS sin políticas y `revoke` a `authenticated` y `anon`.
  - Las funciones nuevas solo se pueden llamar desde funciones `security definer`.
  - Quien ve costos los lee por esas funciones.
- DESCARTÉ: dar lectura de la vista a quien ve costos. La regla de quién ve el costo del Taller (`fn_ve_costos_del_taller`) vive en las funciones, y
  una vista leída por PostgREST se la saltaría.
- SE ROMPE SI: alguien escribe una función de lectura nueva, sin `security definer`, que lee la vista. No da error: ve la vista vacía y vale todo el
  Taller al costo de tienda. El caso 11 de la prueba la pone en rojo en el CI.

## Las decisiones de la 3b: la venta interna

El problema: desde la actividad 2 cada caja que sale del Taller lleva su precio y lo que le costó, pero nadie los usaba. La tienda recibía al costo
del Taller, el Taller no registraba ningún ingreso y su columna del estado de resultados solo tenía gastos. Así no se sabe si el Taller gana o
pierde. La 3b hace que una tienda le compre al Taller cuando recibe su caja.

**13. La caja del Taller entra a la tienda a su precio, como una compra.**
- DECIDÍ:
  - `fn_costo_cruza_al_entrar` (el disparador de la decisión 4, reescrito) mira primero el precio de la línea (`fn_precio_del_taller`). Con precio,
    la prenda entra al costo de tienda a ese precio y se promedia con lo que la tienda ya tenía, como una compra. También una prenda sin libro: desde
    ahí su costo de tienda es oficial, como después de su primera compra.
  - Sin precio, todo sigue como en la decisión 4.
  - El costo de la tienda y su asiento (decisión 14) leen el mismo precio, de la misma función.
- DESCARTÉ: que la tienda reciba al costo del Taller y la venta viva solo en el diario. El costo de la tienda y su asiento dirían montos distintos,
  y el margen de cada venta en la tienda no contaría lo que le cobra el Taller.
- SE ROMPE SI: se abre una puerta para cambiar el precio de una línea ya enviada. Hoy no la hay (`precio_taller_inmutable`,
  `envio_taller_inmutable`, ADR-0733). Si se abre, el costo de la tienda queda con el precio viejo y el diario, que se arma al leerlo, con el nuevo.

**14. La venta se asienta el día en que la tienda recibe, por lo recibido, y cada sede cuadra sola.**
- DECIDÍ: `fn_asientos_venta_interna`, unida al diario vivo (`fn_asientos`):
  - en el Taller, la venta a su precio (1699 contra 7019) y la prenda que sale a su costo de salida (691 contra 201);
  - en la tienda, la prenda que entra al precio (201 contra 1699).

  La 201 de cada sede sigue siendo el valor de su stock. La 1699 es lo que las tiendas le deben al Taller: en CAYLA suma cero. Lo que faltó en la
  caja no se vende: es merma del traslado en el Taller, a su costo (`fn_perdidas_de_traslados`).
- DESCARTÉ:
  - Un asiento que cruce sedes (debe en la tienda, haber en el Taller). Cuadra en CAYLA pero no en cada sede, y `fn_asientos_descuadrados`
    atribuye cada asiento a una sola sede.
  - Asentar al enviar. Mientras viaja, la caja no está en ninguna sede, y lo que se pierde en el camino se habría vendido sin llegar.
- SE ROMPE SI: alguien cuadra la 1699 contra el banco. Es un número de gestión: nadie le paga al Taller.

**15. La venta del Taller va a la 7019, no a la 7012.**
- DECIDÍ: dos cuentas de gestión nuevas. La 7019 «Venta interna del Taller a las tiendas» es de la sección «ventas», para que la columna del Taller
  la muestre. La 1699 es «Entre sedes».
- DESCARTÉ: la 7012 «Ventas de producción propia (Taller)». Con un solo RUC los libros van a costo real (informe de ADR-0733, §4), y la 7012 queda
  para cuando el Taller le venda a alguien de afuera (ADR-0547).
- SE ROMPE SI: el contador exporta el diario a SUNAT sin quitar la 7019 ni la 1699.

**16. CAYLA no se vende a sí misma: una columna «Venta interna».**
- DECIDÍ: el estado de resultados suma una columna más, «Venta interna». No tiene sede, sale solo para quien ve todo y solo si la hubo. Resta de
  las ventas y del costo lo que el Taller les vendió a las tiendas, y CAYLA sigue siendo la suma de sus columnas. Además:
  - El cuadre de Ventas con Finanzas deja fuera la 7019: no es una venta a un cliente.
  - El presupuesto le deja a esa columna su línea de ventas, sin topes de gasto. Sin sede, igual que «De la empresa», habría tomado sus topes.
- DESCARTÉ: restar solo dentro de CAYLA. El presupuesto y varias pantallas suman las columnas para armar CAYLA, y la venta interna habría inflado
  sus ventas.
- SE ROMPE SI: un lector nuevo trata toda fila sin sede como «De la empresa», como hacía el presupuesto. O una pantalla nueva suma solo las sedes y
  llama a eso CAYLA: contaría dos veces lo que el Taller les vendió a las tiendas.

**17. La prenda de más se vende al costo del día en que salió.**
- DECIDÍ: la prenda de más que «salió del origen» (ADR-0404), de una talla y color que venía en la caja, también se vende al precio de su línea.
  Su costo es el del Taller en el instante en que salió (`fn_costo_en_al`), no el que la caja congeló al enviarse. Una talla o un color que no
  venía en la caja no tiene precio: cruza al costo del Taller, sin venta (decisión 4).
- DESCARTÉ: el costo congelado. Si el Taller cerró otra orden de esa talla y color en el medio, su stock bajó a otro costo y el balance no cuadraría
  (caso 6 de la prueba: 21 contra 18).
- SE ROMPE SI: una prenda de más se resuelve sin `resolver_sobrante_traslado`, sin su fila en `traslado_sobrantes`. El asiento toma el costo
  congelado y, si el Taller cosió otra orden en el medio, el balance muestra la diferencia sin causa.
- **Cambia con ADR-0738 (7b-1, 2026-12-08):** la prenda de más ya no es venta del Taller al recibirse: llegó de más que lo pedido, así que queda
  a prueba (su precio a la 4697 y su costo, el de su día, a la 2097) y se cobra al venderse (7b-2). El costo del día sigue igual.

**18. La foto del diario se entera de las tres tablas nuevas.**
- DECIDÍ: el disparador `diario_vence` (ADR-0633) en `precios_taller`, `transferencia_items_taller` y `traslado_sobrantes`, las tres tablas que
  el diario lee desde la 3b.
- DESCARTÉ: dejarlas sin vigilar porque en el día a día no cambian. Una corrección a mano de un mes pasado no vencería su foto, y el mes cerrado
  seguiría mostrando la venta de antes. `pnpm pruebas:foto-diario` exige el disparador en toda tabla que el diario lee.
- SE ROMPE SI: la 3c («Devolver al Taller») hace que el diario lea otra tabla y no le pone el disparador. La prueba de la foto lo pone en rojo.

**19. La migración no cambia la ruta de búsqueda de quien la pega.**
- DECIDÍ: todo va con `retail.` adelante, como en la 3a, sin `set search_path` de sesión.
- DESCARTÉ: `set search_path = retail, public, extensions;` al inicio. Se queda puesta en la pestaña del SQL Editor, y `pg_get_functiondef`
  escribe distinto los tipos según esa ruta: la prueba de «pegar dos veces deja todo igual» veía funciones distintas sin que ninguna cambiara.
- SE ROMPE SI: alguien agrega a esta migración una función o una tabla sin `retail.`. En el SQL Editor de producción se crearía en el `public` de
  Dynamic.

**20. La web cambia solo lo que mueve una cifra o vuelve falsa una frase.**
- DECIDÍ:
  - `esLugar` (`apps/web/lib/resultados-reglas.ts`): lo que lista o reparte por sede deja fuera a CAYLA y a «Venta interna». Lo que suma
    columnas la incluye, para que las filas sumen CAYLA: el cuadro por sede de Estados financieros y «Cada sede, junta» del Resumen.
  - «De dónde sale» explica las ventas y el costo del Taller y de «Venta interna».
  - Escenarios: si todas las tiendas venden más, el Taller les entrega más, y su venta y su costo se mueven con ellas.
  - «A dónde va la plata», mirando todo: las prendas cuentan a lo que le costaron a CAYLA, no al precio del Taller, y el Taller sale con lo que
    gasta fuera de las prendas. Mirando el Taller, lo que deja entra como una entrada, si gana.
  - El Resumen del Taller pregunta según el signo: «¿Cuánto te deja el Taller?» si gana, «¿Cuánto cuesta…?» si no.
  - «El Taller no vende» pasa a «no les vende a clientes» o «no les cobra a clientes». Las guías de Estados financieros y del Resumen dicen qué
    es «Venta interna».
- DESCARTÉ: ver al Taller como un negocio completo: su equilibrio, lo que rinde en el Balance, el cambio de sus ventas en el Resumen y la palanca de
  una sola tienda en Escenarios. Es la actividad 8; meterlo aquí mezclaría dos cortes.
- SE ROMPE SI: una pantalla nueva filtra `unidad !== "consolidado"` para listar sedes. Mostraría «Venta interna» como una sede más, sin caja ni
  gente.

## Las decisiones de la 3c: la falla vuelve al Taller

El problema: desde la 3b el Taller cobra cada caja que una tienda recibe. Si una prenda de esa caja sale con una falla de confección, no había cómo
deshacer esa venta. La tienda la sacaba a arreglar o la botaba, y el Taller se quedaba con el ingreso de una prenda que no servía. Mandarla de
vuelta en una caja común tampoco servía: la caja no lleva precio, cruza al costo de tienda (3a) y la venta y el costo del Taller cuentan el viaje
dos veces. Antes de la 3c se movió a una sola función qué es una venta interna y cuánto vale (`fn_venta_interna_de`, commit aparte): la 3b la usa
para sumar y la 3c para restar, así nunca se resta un precio distinto del que se sumó.

**21. «Devolver al Taller» es un desenlace más de Dañadas, con una caja propia.**
- DECIDÍ:
  - `devolver_danada_al_taller` saca la prenda de la cuarentena de la tienda y la manda al Taller en una caja de una línea. La nota de la caja
    siempre empieza con «Falla: » y sigue con la nota de quien la manda, o el motivo del reporte.
  - La prenda dañada queda en un estado nuevo, `devuelta_taller`, con la línea de esa caja (`prendas_danadas.vuelta_item_id`).
  - Lo hace quien ve Existencias, como «Devolver al proveedor» (decisión 60), y firma quién lo hizo.
  - El botón sale solo en la prenda que puede volver: llegó del Taller con precio a esa tienda, queda venta por deshacer y no está afuera
    arreglándose (`fn_danadas_al_taller`). Si la web no encuentra la función, la lista sale igual, sin el botón.
- DESCARTÉ: que la tienda arme una caja común en «Nuevo traslado» y diga en la nota que es falla. Una caja común no sabe qué venta deshace ni
  sale de la cuarentena, y la prenda seguiría en Dañadas sin desenlace.
- SE ROMPE SI: alguien manda una falla por «Nuevo traslado». Cruza al costo de tienda, como en la 3a, y la venta del Taller no se deshace.

**22. Deshace las ventas más nuevas primero, con tope por caja.**
- DECIDÍ:
  - `vueltas_al_taller` guarda qué ventas internas deshace cada línea y cuántas prendas de cada una, en orden.
  - El reparto (`fn_vuelta_reparto`) toma las ventas del Taller de la venta más nueva, de la más nueva a la más vieja. A cada una le resta hasta
    lo que le queda por devolver (`fn_ventas_internas_por_devolver`: lo que trajo menos lo que ya volvió en cajas no anuladas).
  - Si dos ventas llegaron en el mismo instante, desempata el libro de costos de la tienda. Nunca al azar.
  - La misma función decide si el botón se muestra y qué se guarda: una sola regla.
- DESCARTÉ:
  - El precio de la última caja, sin tope. Podría restar más prendas a un precio de las que se entregaron a ese precio.
  - Las cajas más viejas primero. Lo que queda en la tienda es lo último que llegó, porque lo de antes se vendió primero.
- SE ROMPE SI: una tienda guarda en el almacén lo viejo y vende lo nuevo. La falla de una caja vieja se restaría al precio de la nueva. Son
  iguales mientras el Taller no cambie el precio del modelo.

**23. La venta se deshace el día en que el Taller recibe, por lo recibido.**
- DECIDÍ:
  - El diario asienta la regla `vuelta_al_taller` al recibir, como la 3b asienta la venta al recibir la tienda. En el Taller, al revés que la
    venta: 7019 contra 1699 al precio, y 201 contra 691 a lo que vuelve a su existencia.
  - Solo deshace lo que entró. Lo que no llegó es merma del traslado en la tienda, como en toda caja.
  - Lo contado de más (ADR-0404) no deshace nada: `fn_vuelta_recibida` pregunta a la recepción qué entrada es la de la línea, no a la hora.
- DESCARTÉ:
  - Deshacer al enviar. Mientras viaja, la caja no está en ninguna sede, y si se pierde en el camino el Taller habría devuelto la venta de una
    prenda que nunca recibió.
  - Preguntar por la hora. Dos entradas de una misma transacción llevan la misma hora, y la prueba lo encontró.
- SE ROMPE SI: alguien cambia la recepción para que una línea entre al stock en dos movimientos (hoy entra una sola vez, D-129). Mientras la
  recepción no anota cuál es su entrada, cada uno deshace desde la primera venta, y el Taller devolvería dos veces la misma.

**24. La prenda vuelve al Taller a lo que le costó cuando la vendió, y el diario lee ese valor, no lo recalcula.**
- DECIDÍ:
  - `fn_costo_cruza_al_entrar` (la de la 3b, reescrita) promedia la prenda en el costo del Taller a lo que le costó cuando salió. Si deshace
    cajas de costos distintos, a su promedio. Lo que llegue de más en esa línea cruza como siempre.
  - El asiento del Taller lee la fila del libro del Taller que escribió esa entrada.
- DESCARTÉ: recalcular el costo en el asiento. Un promedio redondeado a céntimos no siempre es la suma de sus partes, y el diario y la
  existencia dirían cifras distintas.
- SE ROMPE SI: una vuelta se recibe con los disparadores apagados (una corrección en lote con `session_replication_role = replica`). No
  queda fila del libro del Taller, el diario no asienta la vuelta y el Taller conserva la venta.

**25. La tienda da de baja la prenda a lo que valía en ella al salir, congelado en la vuelta.**
- DECIDÍ:
  - En la tienda, la vuelta asienta 1699 al precio (ya no le debe esa prenda al Taller) y 201 a lo que valía en la tienda cuando salió. La
    diferencia con el precio va a su costo de ventas (691).
  - Ese valor se congela al salir, en `vueltas_al_taller.costo_tienda`. Lo pone el disparador `vuelta_al_taller_valida`, bajo el candado de la
    variante, e ignora lo que le pasen.
- DESCARTÉ:
  - Devolverla al precio rehaciendo el promedio de la tienda, como una compra al revés. Sería otro escritor de `variantes.costo`, que el
    candado del PR #2098 deja en cinco puertas, y un promedio con cantidad negativa, que no existe.
  - Buscar ese valor después por la hora (`fn_costo_al_salir`). Dos filas del libro de tienda con la misma hora no dicen cuál fue la última,
    y el asiento salía con el costo de otra entrada.
- SE ROMPE SI: la tienda compró la misma talla y color a un precio muy distinto. Esa diferencia, que hoy son céntimos de redondeo, saldría
  entera en su costo de ventas del mes de la vuelta.

**26. Si la caja se anula antes de llegar, la prenda vuelve a Dañadas.**
- DECIDÍ: el disparador `falla_vuelve_a_danadas_si_se_anula` (en `transferencias`) devuelve la prenda a `en_cuarentena`, sin caja.
  `anular_traslado` ya devuelve el stock a la cuarentena; la caja anulada y su línea quedan, con lo que deshacía. Lo que la caja deshacía deja de contar solo, porque las cajas anuladas no restan.
- DESCARTÉ: que la vuelta guarde su propio estado. Habría dos lugares que dicen si la caja sigue en pie.
- SE ROMPE SI: una caja se anula con otra puerta que no cambia `transferencias.estado` a 'anulada'. La prenda quedaría «Devuelta al Taller» sin
  viajar.

**27. La caja se marca «Falla» por su nota, y la marca no dice más que eso.**
- DECIDÍ:
  - El pase lee la marca de la nota (`esCajaDeFalla`, `apps/web/lib/traslados-pases-reglas.ts`). La franja del pase y la del pase chico de la
    lista dicen «Falla», con contorno de tinta y no en ámbar, porque la franja ya es ámbar cuando la caja se atrasa.
  - Quien recibe ve la marca antes de contar, pero no la nota. El conteo es a ciegas (ADR-0239), y la nota podría decir cuántas vienen
    («las 2 tienen…»). La nota se lee en «Lo que llegó», al terminar de contar.
  - La prueba de la web lee la migración y se pone en rojo si el SQL deja de escribir «Falla: ».
- DESCARTÉ:
  - Leer `vueltas_al_taller`. No tiene políticas, y haría falta otra función solo para una marca.
  - Una columna nueva en `transferencias`. Sería cambiar una tabla en uso para algo que la nota ya dice.
- SE ROMPE SI: alguien escribe a mano «Falla: …» en una caja común. Se marca igual, aunque no deshace ninguna venta: dice lo mismo que su
  nota. El dinero no depende de la marca.

**28. En pantalla, «caja Nº»; en la actividad, «traslado N».**
- DECIDÍ:
  - El aviso de Dañadas dice «va en la caja Nº 339, marcada «Falla», en Traslados», porque Traslados la llama así y ahí se la busca.
  - La línea de actividad dice «(traslado 339)», como las demás líneas de traslados.
- DESCARTÉ: «Traslado 339» en Dañadas. La persona buscaría un nombre que Traslados no muestra.
- SE ROMPE SI: Traslados cambia cómo llama a sus pases. El aviso de Dañadas quedaría con el nombre viejo.

## Antes de la actividad 4: las líneas del Balance

El problema: la actividad 4 quita del consolidado el margen del Taller que sigue en las tiendas. Para eso necesita saber, a una fecha, cuántas
prendas de cada talla y color tenía CAYLA en cada tienda y viajando. Esa cuenta ya existía una sola vez, dentro del Balance (`fn_bal_stock` y
`fn_bal_transito`): el stock de hoy menos lo que se movió después, sin lo que en una sede es de CLAURE y con lo vendido por la web. Pero salía
sumada por sede y en soles, no por prenda.

**29. La cuenta de prendas al corte sale de una sola función, y el Balance solo la valoriza (`20261205151000_lineas_del_balance.sql`).**
- DECIDÍ:
  - `fn_bal_stock_lineas(fecha, prendas)`: la mercadería de CAYLA al corte, por prenda y sede. Es el cuerpo que tenía `fn_bal_stock`, tal cual,
    sin la última consulta. La lista de prendas es opcional: sin ella, cuenta todas (lo que pide el Balance); con ella, devuelve solo las
    suyas (lo que pedirá la 4).
  - `fn_bal_transito_lineas(fecha)`: lo que viaja al corte, por prenda y sede de donde salió. Es el cuerpo de `fn_bal_transito`, sin la
    valorización.
  - `fn_bal_stock` y `fn_bal_transito` leen esas líneas y las valorizan como antes, cada sede a su costo. No cambia ninguna cifra.
  - Las dos funciones nuevas son de uso interno, como las del Balance: ni authenticated ni anon las ejecutan.
  - El cuerpo viejo se reemplaza ENTERO, y la migración lo lleva copiado tal cual de la base. Si alguien lo cambió en vivo, aborta en vez de
    pisarlo. El 2026-12-05 producción tenía las dos funciones iguales a las del repo antes de la 3a: ningún parche vivo.
- DESCARTÉ: copiar la cuenta en la función de la 4, con una prueba que avise si las dos copias se separan. El día que cambie una regla del stock
  al corte (como cuando entró CLAURE, ADR-0558), una copia quedaría vieja. El consolidado restaría el margen de prendas que el Balance ya no
  cuenta, y la prueba solo vería el caso que alguien pensó.
- SE ROMPE SI: alguien vuelve a pegar una migración vieja que parcha `fn_bal_stock` o `fn_bal_transito` por ancla (`20260927160000`,
  `20261015053000`, `20261015115000`, `20261028212000` o la 3a). No encuentra su texto y aborta entera. Eso es lo que se quiere: el Balance no
  vuelve a una cuenta vieja. Para volver a pegarla, primero se deshace esta y después se vuelve a pegar. `scripts/pruebas/_deshacer_20261205151000.mjs`
  lo hace dentro de las pruebas, y la 3a y la 3b lo llaman en sus ayudantes.

**30. La cuenta de prendas acepta una lista, y con ella pregunta el dueño solo de esas prendas.**
- El problema, medido en producción el 2026-12-05 (solo lectura, `explain analyze`): contar todas las prendas al 1 de octubre tomó 8.7 s. Casi
  todo es `fn_dueno_del_movimiento`, que pregunta si cada movimiento desde el corte es de CLAURE: 16,855 llamadas, una por movimiento de las
  sedes con dos empresas. Con una lista de 30 prendas, la misma cuenta tomó 86 ms.
- DECIDÍ: la lista filtra dos veces. Antes de preguntar el dueño de cada movimiento (lo caro) y al final, en la consulta que suma. Lo de en medio
  no cambia: cada parte de la cuenta agrupa por prenda y sede, así que quitar una prenda no mueve el número de otra.
- DESCARTÉ que la 4 pida la cuenta entera y filtre después. El estado de resultados la pediría dos veces (al empezar y al terminar el periodo):
  unos 17 s más para un periodo que empieza en octubre, y el Balance otros tantos, para prendas que en su mayoría no llevan margen del Taller.
- SE ROMPE SI una regla futura del stock al corte resta de una prenda lo que se movió en otra (un juego que se arma con dos prendas, por
  ejemplo): el filtro de antes de preguntar el dueño se llevaría esa resta. Hoy no hay ninguna. `pruebas:balance-claure` compara la cuenta
  con lista y sin ella, hoy y ayer, con lo de CLAURE, y `pruebas:lineas-del-balance` en las cuatro fechas: las dos verían la diferencia.
- Lo que no arregla: el Balance a una fecha pasada sigue pidiendo la cuenta entera, y paga esos 8.7 s hoy, desde antes de esta migración (la
  parte de CLAURE, `20261028212000`). Es otro arreglo, con su propia tarea.

## Las decisiones de la actividad 4: el margen del Taller en prendas sin vender

El problema: desde la 3b una tienda recibe la prenda del Taller a su precio, y el Taller registra esa venta. «Venta interna» le quitaba a CAYLA esa
venta y el mismo monto del costo, y eso solo vale para lo que la tienda ya vendió. Lo que sigue en el estante vale, en los libros de la tienda, al
precio del Taller. Lleva adentro una ganancia del Taller que CAYLA todavía no gana, porque nadie de afuera pagó por esa prenda. El estado de
resultados de CAYLA la contaba como ganancia, y el Balance, como mercadería. Un ejemplo: el Taller cose 20 a S/ 18 y le manda 10 a Lima a S/ 30.
Antes de que Lima venda una sola, CAYLA mostraba S/ 120 de ganancia. Cuando Lima vende 4, su costo real es 4 × 18 = 72, y CAYLA mostraba un costo
de cero.

**31. El margen se anota cuando cambia el costo, en una tabla que solo agrega filas (`20261205152000_margen_del_taller_sin_vender.sql`).**
- DECIDÍ:
  - `margen_en_costo_tienda` guarda, junto a cada fila del historial de costo de tienda, la parte de ese costo que es margen del Taller. La
    escribe el disparador `anota_margen` en la misma transacción que la fila de costo, con la prenda bloqueada.
  - Se promedia igual que el costo. Una caja del Taller con precio suma su cantidad por (precio − lo que le costó al Taller); una compra suma cero.
    Una reversión de una entrada deja el margen de antes. Una entrada al Taller no lo cambia, salvo si afuera no quedaba nada: entonces es cero,
    como el costo del Taller.
  - `fn_margen_sin_vender_al(fecha)` dice cuánto vale ese margen al cierre de un día, en lo que las tiendas tienen y en lo que viaja desde una
    tienda. Usa las cantidades del Balance (`fn_bal_stock_lineas` y `fn_bal_transito_lineas`, decisión 29). Lo que está en el Taller, o viaja
    desde él, no lleva margen.
  - El relleno de la migración anota lo que ya pasó, en orden y con la misma regla.
- DESCARTÉ calcularlo al leer, recorriendo el historial de costo desde el principio. Cada estado de resultados y cada Balance lo recorrería entero,
  y «Cambios en el patrimonio» de 24 meses, 25 veces. El historial crece unas 1.3 mil filas al mes.
- SE ROMPE SI algo cambia el costo de tienda sin dejar una fila en `costo_historial` (un `update variantes set costo` suelto): el margen no se
  entera. Hoy solo lo hace `fusionar_productos` (ver «Lo que no hace la actividad 4»).

**32. Un solo margen por prenda, promediado como su costo de tienda.**
- DECIDÍ un margen por talla y color, como el costo de tienda, que es uno para todas las tiendas (3a).
- DESCARTÉ un margen por sede o por caja (capas). No cuadraría con el costo promediado que usan los libros, y el Balance restaría algo que la 201 no
  tiene.
- SE ROMPE SI las tiendas pasan a tener costos distintos de la misma prenda.

**33. Se quita en la columna «Venta interna» y en una línea del Balance, sin asiento.**
- DECIDÍ:
  - En el estado de resultados, el costo de «Venta interna» es la venta interna menos lo que creció el margen sin vender en esas fechas. Su
    resultado es lo que cambió ese margen, y CAYLA sigue siendo la suma de sus columnas. Solo lo ve quien ve todo.
  - En el Balance, la línea «Margen del Taller en prendas sin vender», negativa y junto a la mercadería, sale solo si hay margen. Lo de los meses
    anteriores sale de las utilidades acumuladas, y lo del mes, del resultado del mes. El Balance sigue cuadrando.
  - En «Cambios en el patrimonio», lo tuyo y la ganancia bajan igual que en el Balance y el estado de resultados.
- DESCARTÉ un asiento de consolidación en el diario. El diario es la suma de los libros de las sedes, y ese asiento no es de ninguna: ensuciaría la
  201 de alguna.
- SE ROMPE SI alguien arma CAYLA sumando solo las sedes, sin la columna «Venta interna». El presupuesto ya la suma desde la 3b, y Escenarios desde
  esta (decisión 34).

**34. En la web, «Venta interna» cierra la cuenta de CAYLA, pero no es una sede.**
- DECIDÍ:
  - «Lo que dejó cada sede» la suma al final, sin enlace, con una línea que dice qué hizo (`queHizoVentaInterna`): «Margen del Taller en prendas
    sin vender» si resta, «Margen del Taller en prendas ya vendidas» si suma. Así las filas suman la cifra de CAYLA.
  - No entra a la cuenta de las sedes que alimenta las recomendaciones («ninguna sede pierde»).
  - «Te quedó» (Ganancias) y «Ganaste» (Patrimonio) dicen lo mismo en una frase, según el signo.
  - «De dónde sale» del costo de «Venta interna» y de CAYLA suma un grupo con lo que cambió el margen (`margenSinVenderDe`: el costo menos la venta
    de esa columna). Las líneas del diario no lo traen, porque no es un asiento.
  - El Balance pone la línea dentro de «Mercadería y telas».
  - Escenarios mueve «Venta interna» con la palanca de ventas, igual que al Taller (es su espejo), y CAYLA suma lo que resta.
- DESCARTÉ dejar «Venta interna» fuera de la cascada, como hasta la 3b. Con la 4 su resultado deja de ser cero, y las sedes ya no sumarían lo que
  dice CAYLA.
- SE ROMPE SI una pantalla nueva arma la lista de sedes con `porSede` y espera que sume lo de CAYLA: le falta «Venta interna».

## Las decisiones de la 3d: la cuarentena del Taller

El problema: desde la 3c una prenda con falla vuelve al Taller y el Taller deja de tener esa venta. Pero al llegar entraba a su stock como
cualquier prenda terminada: la próxima caja podía llevarla otra vez a una tienda, con precio nuevo, sin que nadie la hubiera arreglado. Y si no
tenía arreglo, no había dónde decirlo. Felipe eligió el 2026-12-05 una cuarentena del Taller: la prenda no sale de ahí hasta que alguien de
Producción diga «Se arregló» o la dé de baja (`20261207171000_cuarentena_del_taller.sql`).

**35. Una tabla propia para las fallas del Taller, con una fila por prenda.**
- DECIDÍ:
  - `fallas_del_taller` anota cada prenda que entra a la cuarentena del Taller: la entrada de su caja, cuál es dentro de la caja («1 de 2») y,
    al resolverse, su desenlace, la salida que lo hizo, la nota y quién firmó.
  - La cuarentena es una sububicación «Cuarentena» del Taller, como la de cada tienda. Nace con la primera falla que llega
    (`fn_cuarentena_del_taller`).
- DESCARTÉ:
  - Reusar Dañadas (`prendas_danadas`). Sus desenlaces son de una tienda (liquidar, donar, devolver al proveedor, sacar a arreglar afuera) y los
    decide Existencias, no Producción. En el Taller, «Se arregló» y «No estaba dañada» llevan al almacén, que el Taller no tiene. Es el mismo
    lugar y otro proceso: la tienda decide qué hace con una pérdida, y el Taller rehace o descarta su propio trabajo.
  - Una fila con cantidad por caja. De tres que vuelven, una se arregla y dos no, y la fila tendría que partirse.
- SE ROMPE SI:
  - vuelve un lote entero en una caja: serían cien filas iguales que alguien resuelve de una en una. Hoy una caja de falla lleva una prenda
    dañada de Dañadas, que casi siempre es una.
  - el Taller tiene que recibir compras con prendas dañadas. Hoy no puede: la compra se rechaza, como antes de la 3d, cuando no tenía cuarentena.

**36. La falla entra a la cuarentena por un disparador, no en cada puerta que recibe.**
- DECIDÍ: `movimientos_falla_entra_a_la_cuarentena_del_taller` desvía a la cuarentena la entrada de una caja de falla a un Taller, y
  `movimientos_falla_queda_anotada_en_el_taller` le crea sus filas. Las tres puertas que reciben (`confirmar_traslado`,
  `cerrar_traslado_con_diferencia` y `fn_sobrante_viaja`) no cambian. Lo contado de más no es falla: entra al stock (ADR-0404).
- DESCARTÉ ponerlo en las tres puertas. Una cuarta se lo saltaría, y `confirmar_traslado` ni lee la sububicación de la caja.
- SE ROMPE SI una puerta nueva anota la recepción antes de insertar su entrada: el disparador la tomaría por lo contado de más, y la regla de la
  decisión 37 rechazaría la recepción entera.

**37. Una sola regla cuida todo lo que toca esa cuarentena, y se revisa al terminar la operación.**
- DECIDÍ:
  - `movimientos_cuarentena_del_taller_solo_fallas`, un disparador diferido: a la cuarentena del Taller solo entra una falla con sus filas, y
    solo sale el desenlace de una de ellas. Ni una caja, ni un movimiento suelto, ni un ajuste. Que no se vende ni se aparta ya lo dicen las
    guardas de toda cuarentena.
  - Se revisa al final porque el desenlace anota su fila después de crear su movimiento.
  - Su `when` pregunta al insertar si el movimiento toca la cuarentena de un Taller (`fn_es_cuarentena_de_taller`), y solo eso queda pendiente
    de revisar.
- DESCARTÉ:
  - Una guarda por cada salida prohibida, como en las tiendas. Dejaba pasar un movimiento suelto con motivo de cuarentena
    (`registrar_movimiento` acepta la sububicación y el motivo), y el estante y la lista se separaban sin que nadie lo viera.
  - Filtrar solo por «tiene sububicación». Cada movimiento de una tienda dejaba la revisión pendiente, y un `alter table retail.movimientos` en
    la misma operación fallaba («pending trigger events»). Lo hacen dos funciones que producción ya usa,
    `corregir_proveedor_de_una_marca_y_unir_con_faltante` y `completar_lote_por_confirmar_por_marca`. Lo encontró la suite completa (ver «Cómo
    se verifica»).
- SE ROMPE SI:
  - una función adelanta las restricciones diferidas (`set constraints … immediate`) entre el movimiento de un desenlace y su fila. Hoy ninguna
    del camino lo hace.
  - una función que apaga un disparador de `movimientos` también recibe o resuelve una falla del Taller en la misma operación. Hoy solo lo hacen
    las dos de compras, que no tocan el Taller.

**38. Resuelve quien ve Producción y opera el Taller, y firma quien lo hizo.**
- DECIDÍ:
  - `resolver_falla_del_taller` pide lo mismo que toda escritura de Producción (`fn_produccion_exigir_operar`): ver el módulo y operar ese
    Taller (ser líder, o tenerlo como sede). Firma con `fn_actor_persona_id(true)`: el Taller exige responsable, así que firma quien se eligió en
    el combo y está de turno.
  - La lista (`fn_fallas_del_taller`) solo trae los Talleres que la cuenta puede leer, con la prenda, la tienda, el número de la caja y lo que
    dijo la tienda.
  - Lo decidí por el precedente de Felipe del 2026-12-04, «Todos los que usan Producción», sin volver a preguntarle.
- DESCARTÉ Existencias, como en Dañadas. Es de las tiendas, y quien decide si una costura se rehace es el Taller.
- SE ROMPE SI quien arregla en el Taller no tiene Producción en su rol: tiene que pedirle a otra persona que lo marque, y la firma dice quién
  marcó, no quién cosió.

**39. «Se arregló» vuelve al stock sin costo nuevo; «Dar de baja» es pérdida del Taller, a su costo.**
- DECIDÍ:
  - «Se arregló» mueve la prenda de la cuarentena a donde entra lo que llega al Taller. Su costo no cambia: arreglarla es trabajo del mes del
    Taller.
  - «Dar de baja» la saca como prenda dañada que se botó (`cuarentena_se_boto`, la misma salida que «Se botó» en Dañadas), a lo que le cuesta
    al Taller. Pérdidas la cuenta como dañada, el estado de resultados le resta su costo al Taller y a CAYLA, y el balance lo explica.
  - La nota es opcional en los dos: lo que tiene la prenda ya lo dijo la tienda. Desde la decisión 43, una baja que va a donación o a
    destrucción pide la suya (para quién; el acta o quién la vio), como las segundas.
- DESCARTÉ:
  - Cargarle la baja a la tienda. La 3c ya deshizo la venta, y la prenda volvió al costo del Taller.
  - Sumarle el arreglo al costo de la prenda. No hay un dato de cuánto costó: el hilo y la hora de la costurera ya están en el mes del Taller.
- SE ROMPE SI la falla resulta ser de la tienda (se manchó en el piso): igual la paga el Taller. Para eso la tienda tiene «Se botó» en Dañadas,
  en vez de devolverla.

**40. La misma prenda no se resuelve dos veces.**
- DECIDÍ:
  - La función toma el stock de la prenda en el Taller en el orden de siempre (`fn_bloquear_en_orden`, ADR-0190) y después el candado de la
    fila. Quien llega segundo espera. Si es otra persona, recibe «Esta prenda ya se resolvió: se dio de baja.», y la pantalla vuelve a leer
    la lista sola, así que no se le pide recargar.
  - Cada intento lleva su marca (`p_token`, `fn_intento_con_huella`), y la marca se mira con la fila ya tomada. Así, el mismo intento dos
    veces responde lo que ya se hizo, sin moverla otra vez, aunque el segundo llegue mientras el primero guarda. La misma marca con otra nota
    se rechaza. La 3c ya lo hacía así: toma la prenda y después mira la marca (`devolver_danada_al_taller`).
  - Resuelta, la fila no cambia ni se borra (`fallas_del_taller_inmutable`).
- DESCARTÉ mirar la marca antes de tomar la fila, como nació la 3d. El mismo intento que llegaba mientras el primero guardaba no la veía
  todavía, y recibía «ya se resolvió» por algo que él mismo pidió. Lo encontró `/chaos` y Felipe pidió arreglarlo (2026-12-07).
- SE ROMPE SI alguien limpia `intentos_con_token` sin mirar la fecha de cada marca (hoy nadie la limpia): un reintento de ese momento ya no
  encuentra la suya y recibe «ya se resolvió» en vez de lo hecho. Tampoco así se mueve nada dos veces: lo frena el estado de la fila.

**41. La lista vive en Producción ▸ Órdenes, en un aviso que solo aparece cuando hay algo que decidir.**
- DECIDÍ:
  - Arriba de las órdenes va un aviso: «3 prendas volvieron con falla. No salen del Taller hasta revisarlas.», con «Revisar». Abre la
    hoja «Prendas con falla». Cada prenda trae su miniatura, lo que anotó la tienda, de qué tienda volvió y cuál es dentro de su caja. Debajo
    van dos botones, «Se arregló» y «Dar de baja» (`components/fallas-del-taller/FallasDelTaller.tsx`).
  - Cada botón pide confirmar, con una nota opcional y quién lo anota. Quién lo anota se elige una vez por visita, no en cada prenda.
  - La confirmación pregunta («¿Se arregló esta prenda?», «¿Dar de baja esta prenda?»), dice en una línea qué pasa («Vuelve al almacén del
    Taller, lista para enviar.», «Sale del Taller como pérdida de S/ 18.00.», decisión 42) y su botón repite la acción, nunca «Sí». El lugar se dice «almacén del
    Taller», como el botón que cierra una orden. Un error se dice dentro de ella, sobre los botones; un corte de red dice que reintentar no
    lo duplica, porque la marca sigue a la nota. Al cerrarla, el foco vuelve a la lista: al botón que la abrió o, si la prenda se resolvió, a
    la que queda en su lugar (ficha al milímetro, `docs/milimetro/fallas-del-taller.md`).
  - Solo «Dar de baja» dice «No se puede deshacer». «Se arregló» tampoco se deshace, pero la prenda sigue en el Taller y, si la falla vuelve, la
    tienda la devuelve otra vez.
  - Está pensada para el teléfono (la gente del Taller usa el celular y no conoce el sistema). Los dos botones van bajo cada prenda: a 375 px
    en mitades, y en escritorio alineados con el texto. Al abrir la confirmación, el cursor no salta a la nota, que abriría el teclado para
    algo opcional.
  - Cuando se resuelve la última, la hoja no desaparece bajo el dedo: dice «Listo: no queda ninguna por decidir.» y se cierra con su ×.
  - Si la lista no se puede leer, un aviso lo dice, como las demás lecturas de Producción, y las órdenes se ven igual. Si la base todavía no
    tiene la función (la web se publicó antes que el SQL), no hay lista y nada más cambia.
  - Mientras se arma una «Nueva orden», los avisos de arriba se callan: ahí no se decide nada de esto.
- DESCARTÉ:
  - Una pantalla o un módulo nuevo. Un módulo es una entrada del menú (ADR-0306), y esto aparece de vez en cuando, dentro del trabajo de
    Producción. Nadie busca una pantalla que casi siempre está vacía.
  - Resolver con un toque, sin confirmar. «Dar de baja» saca la prenda como pérdida, y ninguna de las dos se deshace.
  - Dañadas o Existencias, que son de las tiendas (decisión 38).
- SE ROMPE SI:
  - llegan decenas de fallas a la vez: la hoja es una lista sin filtros ni búsqueda. Hoy una caja de falla trae una o dos prendas (decisión 35).
  - quien arregla no tiene Producción en su rol: no ve el aviso (decisión 38).

**42. «Dar de baja» dice cuánto pierde el Taller, y lo ve quien ve los costos de la orden (Felipe, 2026-12-07: «a quien ve costos»).**
- DECIDÍ:
  - La confirmación dice la cifra en su misma línea: «Sale del Taller como pérdida de S/ 18.00.». Es lo que la prenda le cuesta hoy al Taller
    (`fn_costo_en`), la misma cifra que la baja anota (decisión 39). La lista la trae en cada prenda (`costo` en `fn_fallas_del_taller`).
  - Va en toda fila sin otra pregunta, porque ya es la misma regla: la lista se filtra con `fn_produccion_puede_leer`, que es el `ve_costos`
    de `fn_orden_produccion` (líder, o Producción y operar esa sede). Quien ve la prenda ya ve lo que costó su orden.
  - Sin costo (o en cero), la frase de siempre, sin cifra: no promete una pérdida de S/ 0.00. «Se arregló» no dice cifra: no cambia el costo.
- DESCARTÉ:
  - Preguntar aparte si ve costos. Hoy daría siempre que sí, y sería un segundo candado que nadie prueba.
  - La cifra en la fila de la lista. Se lee cuando se va a decidir la baja, no antes: en la lista sería un número más en cada prenda.
  - Calcularla en la web. La base es la que anota la baja, así que la base dice cuánto: la prueba exige que la lista y la baja den lo mismo.
- SE ROMPE SI ver los costos se separa de ver Producción (un integrante del Taller que arregla y no debe ver costos): la lista mostraría la
  cifra igual. Está escrito junto a la función, para que ese cambio también la tape aquí.

**43. «Dar de baja» anota a dónde va la prenda, con los cuatro destinos de las segundas (Felipe, 2026-12-07: «La baja anota su destino»).**
- DECIDÍ:
  - La confirmación de la baja pide «A dónde va»: remate, por kilo, donación o destrucción, las mismas cuatro palabras y el mismo orden que el
    destino de las segundas de una orden (ADR-0732). Una prenda que no se arregla y la que sale fallada de una orden terminan en el mismo lugar,
    y se dicen igual.
  - Como en las segundas, la donación pide para quién y la destrucción, el acta o quién la vio; en remate y por kilo la nota es opcional. La
    caja de la nota cambia su título, su pie y su ejemplo según el destino, con el ejemplo dicho para una prenda («Ej. al reciclador del
    mercado», sin los «3 kg» de un lote).
  - El destino vive en la fila de la prenda (`fallas_del_taller.destino`) y lo cuidan tres reglas de la tabla, aun saltándose la función: toda
    baja lleva uno y nada más lo lleva (`fallas_del_taller_baja_con_destino`), solo los cuatro (`fallas_del_taller_destino_valido`), y la
    donación o la destrucción con su nota (`fallas_del_taller_destino_con_nota`).
  - La salida sigue siendo `cuarentena_se_boto`, a lo que la prenda le cuesta al Taller (decisión 39). El destino va en la nota del movimiento
    («Falla sin arreglo: se dio de baja en el Taller, por kilo (al reciclador del mercado)»), en la actividad de Producción y en lo que
    responde la función. Entra en la huella del intento: el mismo intento con otro destino se rechaza.
  - «Se arregló» no lleva destino: la prenda vuelve al almacén del Taller. Su confirmación queda igual que antes.
- DESCARTÉ:
  - Un motivo de movimiento por destino (`cuarentena_a_remate`…). Cada motivo nuevo lo tienen que conocer Pérdidas, el Kardex y el diario, y la
    pérdida es la misma vaya a donde vaya.
  - Anotarlo en la tabla de las segundas (`produccion_segundas_destinos`). Allí se cuentan cantidades contra una orden; una falla es una prenda
    que ya tiene su fila.
  - Pedirlo después, en otra pantalla. La prenda sale de la cuarentena con la baja: después, nadie volvería a mirarla.
- SE ROMPE SI un remate o una venta por kilo trae plata: no entra por aquí, igual que en las segundas. La pérdida queda completa y lo cobrado no
  lo anota nadie. Si un día se cobra seguido, es un ingreso del Taller que pide su propia pantalla, no una nota.

**44. «Dar de baja» se frena si la pérdida cambió desde que se mostró (Felipe, 2026-12-07: «Baja con el costo visto»).**
- DECIDÍ:
  - La confirmación manda la cifra que mostró (`p_costo_visto`, el `costo` de la lista). La función la compara al céntimo con lo que la prenda
    le cuesta ahora al Taller. Si cambió (en el medio cerró en el Taller una orden de esa prenda, entró una compra o se deshizo un cierre), no
    anota nada y dice la nueva: «La pérdida cambió a S/ 26.01 mientras mirabas. Revísala y vuelve a confirmar.». Una confirmación sin cifra
    cuya prenda ahora tiene costo también se frena.
  - La compara con la prenda tomada. El candado de la prenda es el de su costo (ADR-0188), el mismo que toman el cierre de una orden, una
    compra, un traslado que cambia de costo y deshacer un cierre: mientras la baja lo tiene, nadie cambia la cifra que comprobó.
  - Va después de la marca del intento: el mismo pedido que ya se guardó responde lo hecho aunque el costo cambie después. Una baja frenada no
    deja marca (se deshace entera), y la cifra entra en la huella: confirmar con la cifra nueva es otro intento.
  - En la pantalla, la confirmación se queda abierta con el destino y la nota, dice el error y la lista se vuelve a leer: la línea de la
    pérdida pasa a la cifra nueva y volver a tocar «Dar de baja» la manda. La confirmación siempre dice la prenda como la lista la tiene
    ahora (`eleccionViva`), así que si la página ya se puso al día sola (los precios en vivo miran cada 10 s si cambió el catálogo, y
    esperan mientras el cursor está en una caja de texto), la cifra nueva aparece antes de confirmar y no hay freno.
  - «Se arregló» no manda cifra: no pierde nada.
- DESCARTÉ:
  - Anotarla al costo de ahora sin mirar. La persona dijo sí a S/ 23.76 y quedaban anotados S/ 26.01.
  - Anotarla a la cifra vista. El costo de una prenda en el Taller es uno solo: una baja a otra cifra dejaría el stock valorizado distinto de
    lo que salió.
  - Leer la cifra nueva del mensaje para mostrarla. La lista ya la trae, y la confirmación muestra la de la lista: una sola fuente.
- SE ROMPE SI un cambio de costo empieza antes que la baja y toma el candado de la prenda después (una ventana de milisegundos): el diario
  valoriza cada salida por la hora en que empezó (`fn_costo_en_al`) y le daría a la baja el costo nuevo. Es de cómo el diario lee la hora,
  igual para toda salida del Taller.

## Las decisiones de la 5a: el costo estimado (Felipe, 2026-12-07)

**El problema.** El 7-dic la orden 6 del Taller (Pantalón Linen, 156 prendas, cosidas desde el 17-nov) y la 7 (Short Linen, 156) seguían fuera del
almacén: sin tela anotada, su costo sale sin tela (S/ 0) y la única salida era que un líder la dejara pasar sin tela y firmara «el costo es
correcto». Las prendas existen, el Taller no puede trasladarlas ni venderlas, y el costo cero entraría al promedio de la prenda en todas las sedes.
Felipe eligió «El sistema lo estima», que la orden quede «costo por completar» hasta que se anote la tela, que lo haga quien opera Producción, y que
la diferencia, al completarlo, vaya al Taller ese mes en una línea propia de su costo («Las dos, seguidas» y «Línea propia en su costo»).

**45. Una orden sin tela anotada entra al almacén con un costo estimado, que la base calcula y la pantalla muestra antes.**
- DECIDÍ:
  - El estimado es el costo por prenda de lo que el Taller ya cosió: la suma de la tela, los avíos y los servicios de sus órdenes cerradas, entre
    sus prendas buenas. Del mismo modelo, si el Taller ya lo cosió; si no, de su categoría; si no, de todo ese Taller. Con lo de producción el
    7-dic: la 6 a S/ 10.90 (todo el Taller, 4 órdenes y 196 prendas) y la 7 a S/ 16.70 (su categoría, la orden 2).
  - Lo calcula la base al guardar (`cerrar_produccion_con_costo_estimado`) y entra al stock, al libro y al diario como el costo de la orden. La
    hoja lo pide antes a `fn_costo_estimado_de_la_orden` y manda la cifra que mostró: si cambió en el medio (cerró otra orden), no guarda nada y
    dice la nueva, como la decisión 44.
  - Solo cuando de verdad falta la tela: la orden tiene una tela sin anotar o no declaró ninguna, no es una muestra y sus prendas entran al stock.
    Con la tela anotada, el estimado no se ofrece y la base lo rechaza (`costo_estimado_no_hace_falta`).
  - La regla del costo atípico sigue igual, con el estimado en vez del costo sin tela.
- DESCARTÉ:
  - Dejarla quieta hasta que alguien anote la tela: la 6 lleva tres semanas así.
  - Entrar sin tela con la firma del líder: el costo casi cero entra al promedio de la prenda en todas las sedes y al margen de cada venta.
  - Que la pantalla mande el costo: lo pondría quien guarda. La base lo recalcula; la cifra de la pantalla solo sirve para frenar si cambió.
- SE ROMPE SI el modelo que se estima es de una tela mucho más cara que lo cosido antes (lino contra algodón): el estimado sale bajo, las prendas
  se venden con un margen que no es, y la diferencia aparece entera el mes en que se anota la tela (decisión 48). Mientras más tarde se anote, más
  grande el salto.

**46. El promedio solo cuenta órdenes con su costo completo.**
- DECIDÍ: cuentan las órdenes cerradas del mismo Taller con prendas buenas y costo mayor que cero. Quedan fuera las muestras, las que un líder dejó
  pasar sin tela y las que entraron con costo estimado y no se completaron: su costo no tiene tela, y meterlas bajaría el promedio con cada orden
  que se estima.
- DESCARTÉ: el promedio de todas las órdenes cerradas. Cada orden estimada empujaría hacia abajo a la siguiente.
- SE ROMPE SI todas las órdenes completas del Taller son de otro tipo de prenda y la nueva es de una categoría sin historia: cae al promedio del
  Taller entero, que mezcla polos con abrigos. Por eso la hoja dice de dónde sale («de este modelo», «de su categoría», «de todo el Taller»).

**47. Lo guarda quien opera Producción, sin pedir a un líder.**
- DECIDÍ: cualquiera que pueda guardar la orden en el almacén puede hacerlo con el estimado. Quien opera Producción en ese Taller ya ve sus costos
  (`fn_ve_costos_del_taller`: el líder, o quien ve Producción y opera la sede), así que ve la cifra y la manda. Si el estimado sale fuera de lo
  normal, la regla del costo atípico pide a un líder, como siempre.
- DESCARTÉ: solo el líder. Es lo que dejó quietas las órdenes: Claudia lleva el Taller y no es líder.
- SE ROMPE SI alguien usa el estimado para saltarse anotar la tela por costumbre: la orden queda «costo por completar» a la vista del líder
  (5a-2) hasta que se anote.

**48. La orden guarda su estimado en una tabla propia, `produccion_costo_estimado`, que solo agrega y cierra.**
- DECIDÍ: una fila por cada vez que una orden entró con estimado: la cifra, de dónde salió (modelo, categoría o Taller), cuántas órdenes y
  prendas lo respaldan, cuántas buenas entraron, quién y cuándo. Una orden tiene a lo más un estimado vivo. La fila no se borra ni se cambia: solo
  se completa (5a-2) o se marca revertida (si se revierte la orden). Revertir una orden estimada la deja otra vez pidiendo su tela.
- DESCARTÉ: columnas nuevas en `producciones`. Es una tabla en uso de todo Producción: alterarla en producción la toma un momento, y un estimado
  que se cambia en el lugar no deja rastro de qué se estimó.
- SE ROMPE SI alguien cierra una orden por fuera de esta puerta con la tela sin anotar: el candado de la tela (ADR-0570) lo frena igual, salvo el
  permiso del líder, que sigue existiendo.

**49. «Completar el costo» es una hoja nueva en la orden, y lo hace todo de una vez (Felipe, 2026-12-07: «Una hoja nueva»).**
- DECIDÍ: la página de una orden «costo por completar» lleva el aviso «Costo por completar» con «Completar el costo». La hoja pide la tela que se usó
  y los metros (una o varias telas del estante del Taller), muestra el costo real, a cuánto entraron y qué pasa con la diferencia, y quién anota.
  `completar_costo_de_la_orden` declara la tela si la orden no la tenía, la anota con `fn_produccion_anotar_tela` (la misma de «¿Cuánto quedó en el
  estante?»: candado del estante, saldo y lotes), deja el costo real en la orden y el estimado completado. Todo o nada. La diferencia que se mostró
  se comprueba al céntimo, como las decisiones 44 y 45.
- DESCARTÉ: reabrir «Declarar tela y avíos» y «¿Cuánto quedó?» para la orden guardada. Tres pasos, y entre uno y otro la orden queda con tela
  anotada y el estimado sin cerrar.
- SE ROMPE SI la tela de la orden ya salió del estante por otro camino (alguien la anotó en otra orden, o la dio de baja): el estante no alcanza y la
  hoja lo dice; la orden queda por completar hasta que se corrija el estante.

**50. La diferencia va al Taller el día que se completa, en la cuenta 6919, y no cambia el costo de las prendas.**
- DECIDÍ:
  - La 6919 «Ajuste del costo estimado de las órdenes del Taller» está en el costo de ventas. El día que se completa, la diferencia va del Taller a
    la 6919 contra la 231 (a la inversa si la tela costó menos). Con la tela que entra a la 231 y la prenda que salió al estimado, la 231 de esa
    orden queda en cero.
  - En Estados financieros se ve en su propia línea dentro de «Mercadería»: «Ajuste del costo estimado», junto a «La ropa vendida» (Felipe: «Línea
    propia en su costo»). La lee `fn_ajuste_costo_estimado_por_sede` desde el mismo diario del Estado de resultados, sin cambiar lo que este devuelve.
  - El libro del Taller, el stock y las ventas ya hechas no cambian.
- DESCARTÉ: revalorizar las prendas con una fila en el libro del Taller. Parte del lote ya se vendió o salió a una tienda, y reescribir su costo
  cambiaría márgenes de meses ya mirados.
- SE ROMPE SI la tela se anota meses después y la diferencia es grande: el mes en que se completa carga el costo de prendas vendidas antes, y su
  margen se ve peor que lo que fue. Por eso la orden queda a la vista hasta que se complete.

**51. Una orden con su costo completado no se revierte.**
- DECIDÍ: `revertir_produccion` la frena con su frase (`revertir_costo_completado`): la tela ya salió del estante y la diferencia está en el diario.
  Una talla que salió mal se corrige con «Ajustar stock».
- DESCARTÉ: revertirla deshaciendo también la tela y el ajuste. Serían tres reversiones encadenadas sobre algo que ya está en el diario.
- SE ROMPE SI de verdad hay que deshacer una orden completada (se registró con otro modelo): hoy no hay camino en la pantalla, y lo tendría que
  arreglar el líder a mano.

## Las decisiones de la 5b: la orden desde el teléfono (Felipe, 2026-12-08)

La gente del Taller anota desde el celular. Medido en local con una orden de 156 prendas (3 tallas por 5 colores, como la orden 6 de producción) a
375 px: cada paso pedía abrir su hoja y confirmar lo que ya venía escrito (2 toques por paso, 10 para los 5 pasos); la tabla de tallas medía 347 px
en una caja de 311, con «Total» fuera y celdas de 48×36; y el botón del paso que toca quedaba a 1,102 px, bajo tres filas de botones de la cabecera.
Felipe eligió las tres recomendadas: «Un toque con Deshacer», «Sin "Total", celdas de 44» y «Juntarlos en "Más"».

**52. «Terminé las N» anota de un toque todo lo que falta del paso; el aviso trae «Deshacer» y «Por talla» abre la hoja de siempre.**
- DECIDÍ: el botón del paso anota exactamente lo que la hoja traería sin tocar nada (`termineDeUnToque`, `lib/termine-de-un-toque-reglas.ts`:
  `cantidadesQueFaltan` por la misma `lineasDeModeloExistente`), con el día de hoy, por la misma `anotar_termine_con_tela` y con su token. El aviso
  es el mismo de la hoja, ahora en una sola pieza (`avisarElTermine`, `components/orden-pagina/avisoDelTermine.ts`), y su «Deshacer» es el mismo
  `deshacer_termine`. No hay toque, y el botón abre la hoja como antes, cuando la hoja tendría algo que preguntar o avisar: el corte con una tela
  sin anotar (pregunta cuánto quedó en el estante) o el de una orden sin tela declarada (avisa que no se descuenta nada); y cuando el
  responsable no vino puesto (una terminal compartida): la hoja tiene el combo.
- DESCARTÉ: la hoja de siempre, precargada. Se ve lo que se anota antes de anotarlo, pero son 2 toques por paso y la tabla de tallas en cada
  uno, para confirmar algo que en el Taller casi siempre es «todo».
- SE ROMPE SI la persona toca «Terminé las 96» cuando solo terminó 80: queda anotado de más hasta que toque «Deshacer» (7 segundos como mínimo en
  el aviso) o lo corrija con el lápiz de «Lo anotado aquí». Las prendas siguen en el Taller: no mueve stock de una sede ni dinero. La demo de la
  guía no lo toca: «termine» entró a los verbos que el piloto nunca toca (`lib/guias/reglas.ts`).

**53. En el teléfono la tabla de tallas pierde «Total», sus celdas suben a 44 de alto y, con 4 tallas o más, cada color es una tarjeta.**
- DECIDÍ: solo en las hojas de la orden (`MatrizCantidades` con `soloCantidades`). Bajo 640 px la columna «Total» sale (el total ya lo dice el
  botón, «Terminé 156»); con el dedo la caja mide 44 de alto; con 4 tallas o más (y sin «+ Talla», que vive en el encabezado de Nueva orden),
  cada color pasa a una tarjeta con sus tallas en columnas de 48 px o más (`matriz-por-color`, al final de `app/estilos/orden-pagina.css`). Es la
  MISMA tabla dibujada de otra forma: no hay una segunda copia de las cajas.
- DESCARTÉ: una tarjeta por color siempre. Cabe con cualquier número de tallas, pero con 3 tallas se pierde la vista de todo junto, que es
  como se revisa un lote.
- SE ROMPE SI un modelo trae 6 tallas o más: en 375 px caben 5 por fila y la sexta baja a otra (sigue sin deslizar de lado). Y en Nueva orden, con
  «+ Talla», la tabla de 4 tallas o más se sigue deslizando de lado en el teléfono.

**54. En el teléfono, «Cambiar cantidades», «Datos», el tipo y «Anular orden» van en «Más».**
- DECIDÍ: las mismas hojas, desde el menú único del ERP (`<MenuAcciones texto="Más">`, «Anular orden» en rojo profundo). En la computadora
  no cambia nada.
- DESCARTÉ: dejarlos a la vista. Todo se ve, pero hay que bajar para llegar al paso de hoy cada vez.
- SE ROMPE SI alguien busca «Anular» en el teléfono: está un toque más adentro. Medido: el botón del paso subió de 1,102 a 958 px, y en 812 px
  todavía no entra en la primera pantalla; lo que falta lo ocupa la ruta vertical (5 pasos, unos 330 px) y la tarjeta de cifras.

## Las decisiones de la actividad 6: una sola puerta (Felipe, 2026-12-08)

Medido en producción (solo lectura, 2026-12-08): «CAYLA SAC» lo llevan 55 modelos y solo 1 tiene una orden del Taller; hay anillos, bolsas y
14 chompas creadas el 7-dic. Ese día entraron por él 14 prendas en Tienda AQP, en 11 lotes «Llegó con el alta del producto»: Felipe confirmó
que las hizo el Taller, igual que las 299 de noviembre. Seis funciones crean una recepción (`recibir_lote`, `recibir_envio`, `recibir_compras`,
`fn_recepcion_entrar`, `poner_proveedor_de_marca`, `corregir_proveedor_de_marca`), y las altas con llegada pasan por ellas. Seis marcas están
vinculadas a «CAYLA SAC». No había ningún envío a medio contar con él. Felipe eligió «Para todo» y «No: espera el traslado».

**55. Ningún lote nuevo con el proveedor del Taller, por ninguna puerta y sin excepción.**
- DECIDÍ: un disparador en `retail.lotes` (`trg_lotes_no_del_taller`): un lote nuevo, o uno al que se le cambia el proveedor, no puede llevar el
  alias del Taller. El alias sale de `taller_parametros.proveedor_alias_id` (actividad 1) por `fn_proveedor_es_del_taller`, que corre como dueña
  porque esa tabla tiene RLS sin políticas. El mensaje dice qué hacer: «Lo que hace el Taller ya no entra por Recibir: llega por Traslados,
  desde su almacén.» Una recepción vieja con el alias se sigue editando, y su proveedor se puede corregir a otro.
- DESCARTÉ: validar en cada una de las seis funciones. Son seis copias de la misma regla, y la séptima que se escriba no tiene que acordarse.
  DESCARTÉ también la válvula de un líder con motivo: cada vez que se usara, esas prendas contarían su confección dos veces.
- SE ROMPE SI el Taller manda una caja sin registrarla: la tienda no la puede ingresar hasta que el Taller la mande por Traslados. Y si alguien
  da de alta otro proveedor para el Taller («Taller CAYLA»): el candado conoce un solo alias. Lo cuidan Proveedores (solo quien lo administra
  agrega uno) y el aviso de parecidos.

**56. «CAYLA SAC» se archiva y las tres puertas dicen por dónde llega lo del Taller.**
- DECIDÍ: la migración lo deja `activo = false`. Así sale solo de las listas, porque Recibir y Nuevo producto ya leen solo los activos, la marca
  ya no lo sugiere (`fn_proveedor_unico_de_marca`) y crear o reactivar un producto con él ya se rechaza (`fn_validar_marca_proveedor`). Editar
  uno de sus 55 modelos sigue funcionando: Editar producto solo manda el proveedor si cambió. «Llegó mercadería» y el aviso de proveedor de
  Nuevo producto suman «Lo del Taller llega por Traslados.»; la hoja «¿Llegó algo sin aviso?» ya lo decía de las otras sedes y ahora nombra
  al Taller.
- DESCARTÉ: borrar el proveedor. Tiene historia (17 recepciones y 55 modelos), y aquí nada se borra.
- SE ROMPE SI uno de esos 55 modelos se descontinúa y se quiere reactivar: la base pide un proveedor activo y Editar producto no deja dejarlo
  vacío. Habría que ponerle su proveedor real; si es del Taller, no hay uno que poner.

## Estados imposibles que cierra la base

- Una recepción nueva con el proveedor del Taller, por cualquier puerta (`trg_lotes_no_del_taller`, actividad 6).
- Un costo del Taller anotado en una tienda (`costo_taller_historial_solo_del_taller`).
- Cambiar o borrar una fila del libro del Taller (`costo_taller_inmutable`).
- Una fila mal formada, cerrada por los checks `apertura_quieta`, `apertura_sin_movimiento`, `entra_algo`, `reversion_coherente` y
  `montos_finitos`:
  - una apertura que trae prendas, mueve el costo o viene de un movimiento;
  - una entrada sin prendas;
  - una reversión sin lo que revierte;
  - un costo negativo o infinito.
- Dos filas del Taller por el mismo movimiento (`movimiento_id` único).
- Leer o escribir el libro o su vista por fuera de las funciones (RLS sin políticas y `revoke`).
- Un costo declarado que se vuelve oficial porque una caja cruzó (decisión 4).

Desde la 3b:
- La tienda con una prenda del Taller a un costo y su asiento a otro: los dos leen el mismo precio (`fn_precio_del_taller`).
- El Taller dando de baja una prenda a un costo y asentándola a otro: el asiento y el cruce sin precio leen el mismo costo de salida
  (`fn_costo_al_salir`, el que la caja congeló, ADR-0733); la prenda de más, el de su día (decisión 17).
- La venta interna contada como venta de CAYLA: «Venta interna» la resta y el cuadre de Ventas no la mira (decisión 16).
- Un asiento de una sola sede descuadrado: el del Taller cuadra solo (1699 = 7019 y 691 = 201), y el de la tienda también (201 = 1699).
- La foto de un mes cerrado que no ve una venta interna corregida después (decisión 18).
- Llamar por fuera `fn_precio_del_taller`, `fn_costo_al_salir` o `fn_asientos_venta_interna`: `revoke` a `public`, `anon` y `authenticated`; las
  usan el disparador y el diario, que son `security definer`.

Desde la 3c:
- Deshacer más prendas de una caja del Taller de las que trajo, o más de las que lleva la línea de vuelta: `vuelta_al_taller_valida`, con el
  candado de la variante (el de `fn_recalcular_costo_variante`, ADR-0188). Dos vueltas de la misma prenda se esperan, y la segunda ve lo que
  guardó la primera.
- Una vuelta que no sabe a cuánto salió de la tienda, o a un valor que alguien eligió: `costo_tienda` no admite nulo y lo pone el disparador.
- Una prenda «Devuelta al Taller» sin su caja, o una línea con dos prendas dañadas: `prendas_danadas_taller_coherente` y
  `prendas_danadas_vuelta_item_key`.
- Una caja anulada con su prenda fuera de Dañadas: `falla_vuelve_a_danadas_si_se_anula`.
- Restarle al Taller un precio distinto del que se le sumó: la venta y la vuelta leen `fn_venta_interna_de`.
- Un diario del Taller que dice otra cifra que su existencia: el asiento lee la fila del libro del Taller (decisión 24).
- Cambiar o borrar lo que una vuelta deshizo: `vuelta_al_taller_inmutable`. Si fue un error, se anula la caja.
- La foto de un mes cerrado que no ve una vuelta: `diario_vence` en `vueltas_al_taller`.
- Leer o escribir `vueltas_al_taller` por fuera de las funciones: RLS sin políticas, y `revoke` de las funciones de adentro.

Desde la actividad 4:
- CAYLA con ganancia por mandarse prendas a sí misma. El margen de lo que no se vendió afuera sale de su costo y de su patrimonio.
- Un Balance que no cuadra por la consolidación. La mercadería y el patrimonio bajan en el mismo número, que sale de una sola cuenta (`mg`).
- El margen de una fila de costo, cambiado o borrado después: `margen_inmutable`. Dos márgenes para una fila: su llave es la fila de costo.
- Un margen que apunta a una fila de costo que no existe: llave foránea.
- Una fila de costo nueva sin su margen: la anota el disparador en la misma transacción, con la prenda bloqueada.
- Leer o escribir el margen por fuera: RLS sin políticas, y `revoke` de la tabla, de sus funciones y del disparador.

Desde la 3d:
- Mandar a una tienda, vender, apartar o ajustar una falla sin resolver: de la cuarentena del Taller solo sale un desenlace
  (`movimientos_cuarentena_del_taller_solo_fallas`).
- Una prenda en el estante sin su fila en la lista, o al revés. La fila nace con la entrada, una por prenda y nunca más de las que entraron
  (`fallas_del_taller_valida`). Sale con el movimiento que saca esa prenda de esa cuarentena, con el motivo de su desenlace
  (`fallas_del_taller_inmutable`). Un movimiento resuelve una sola fila (índice único).
- Resolver dos veces la misma prenda, o cambiar o borrar lo resuelto: `fallas_del_taller_inmutable`, con el candado de la fila.
- Anotar como falla del Taller algo que no volvió por falla: la fila pide la entrada de la caja de una falla a la cuarentena de un Taller.
- Leer o escribir `fallas_del_taller` por fuera: RLS sin políticas, y `revoke` de las funciones de adentro y de los disparadores.
- Una baja sin destino, un destino en una prenda que no se dio de baja, otro destino que los cuatro, o una donación o una destrucción sin su
  nota (decisión 43): `fallas_del_taller_baja_con_destino`, `fallas_del_taller_destino_valido` y `fallas_del_taller_destino_con_nota`, en la
  tabla.
- Una baja anotada a otra pérdida que la que se confirmó (decisión 44): `resolver_falla_del_taller` compara la cifra vista con la de ahora, con
  el candado del costo de la prenda tomado. Es la única que escribe la fila: la tabla no se escribe por fuera.

## Lo que no hace

- No pone precio ni ingreso del Taller: una caja pasa entre los dos costos a su costo, sin precio. Eso es la 3b.
- No cambia el costo con que se vende: las ventas siguen leyendo `variantes.costo` (decisión 1).
- No cambia lo que ya pasó. Antes de la primera fila del Taller, `fn_costo_en_al` da el costo único de entonces, y los meses cerrados quedan iguales.
- No toca la web. Existencias y el balance cambian sus números solos.
- La pestaña «Costo» de la prenda no muestra el costo del Taller, y llama «compra» a una fila 'traslado' (`apps/web/lib/costo-prenda-reglas.ts`,
  backlog).

## Lo que no hace la 3b

- **No quita del consolidado el margen de lo que las tiendas todavía no venden.** Es la actividad 4 (decisiones 31 a 34), que se construye sobre
  la 3b y se pega con ella. Sin la 4, CAYLA gana de más ese margen. En la base local, una caja de 4 blusas a S/ 32, que al Taller le costaron S/ 21.50, subió la utilidad de diciembre de CAYLA en
  S/ 42 (128 − 86) sin que ninguna tienda vendiera una. La renta del año (`apps/web/lib/renta-anual.ts`) lee el consolidado: pegada sin la
  actividad 4, contaría ese margen como ganancia.
- **No revierte la venta cuando una tienda le devuelve prendas al Taller.** La caja de vuelta no lleva precio y cruza al costo de tienda, como en
  la 3a. El margen del viaje completo sale bien: el Taller la recibe a lo que la tienda pagó y, si la vuelve a mandar, gana cero con ella. Pero su
  venta y su costo cuentan el viaje dos veces. Lo arreglan la 3c («Devolver al Taller», por falla, ya construida) y la actividad 7 (devolver
  lo que no se vende).
- **No cambia lo que ya pasó.** Solo una caja con precio (actividad 2) genera asientos, y esas recién existen al pegar.
- **No muestra al Taller como un negocio completo** (decisión 20): actividad 8.

## Lo que no hace la 3c

- **No le pone Dañadas al Taller.** La prenda entra a su stock, para arreglarla y volver a mandarla, o darla de baja. En el Taller nada la
  distingue de una buena: en producción el Taller no tiene ningún lugar, ni cuarentena (2026-12-04), así que entra sin lugar, como todo su
  stock, y Dañadas no se puede usar ahí. Si el Taller la vuelve a mandar sin arreglar, la tienda la recibe y le paga su precio otra vez. Felipe
  eligió una cuarentena del Taller (2026-12-05): la construyó la 3d (decisiones 35 a 44), y con ella la falla entra a esa cuarentena y no al
  stock. La 3c no se pega sin ella.
- **No deshace lo que no llegó.** Es merma del traslado en la tienda, como en toda caja.
- **No devuelve lo que no se vende.** Es la actividad 7.
- **No cambia el costo de tienda de las prendas que se quedan** (decisión 25).
- **No sirve para una prenda que el Taller no le cobró a esa tienda.** Una prenda de antes de la 3b, una comprada o una que ya volvió entera no
  tiene el botón: no hay venta que deshacer. Sigue con los desenlaces de siempre.
- **No deja devolver una prenda que salió a arreglar** hasta que vuelva («Sacar a arreglar», ADR-0564).

## Lo que no hace la actividad 4

Lo de abajo es lo principal; la lista entera, con su porqué, está en el encabezado de la migración («LÍMITES»).
- **No cambia los libros de ninguna sede.** La tienda sí pagó ese precio: su 201 y su costo de ventas siguen igual. Tampoco cambia el diario, ni
  las columnas del Taller y de las tiendas.
- **No corrige lo que ya pasó:** el relleno lo anota.
- **La merma no se separa.** Una prenda del Taller que se pierde en una tienda sale de la 201 a su costo de tienda y cuenta toda como merma, y el
  consolidado resta su margen del costo, no de la merma. El resultado es exacto; lo que se corre, en ese margen, es el reparto entre costo y
  merma.
- **Lo que una tienda devuelve al Taller sin precio** (lo que no se vende, actividad 7) entra al Taller a su costo de tienda: su margen pasa al
  costo del Taller y deja de restarse. La actividad 7 la devolverá a su precio, como la falla.
- **`fusionar_productos` pierde el margen de la prenda que se fusiona:** fija el costo de la que queda sin una fila de costo.
- **Una falla que vuelve al Taller (3c) puede mover el resultado de CAYLA ese día.** Sale de la tienda con el margen promedio de la prenda, y el
  Taller la recibe a lo que le costó su caja. Si las cajas costaron distinto, CAYLA se mueve esa diferencia (1.40 en la prueba, por dos prendas
  de cajas a 18 y a 20.31) y vuelve al revés cuando la tienda vende las que le quedan. Quitarlo pediría costear por caja (capas).
- **Redondeo:** el costo de tienda se guarda con 2 decimales y el margen con 6. El consolidado se puede correr un céntimo.

## Lo que no hace la 3d

- **No cobra ni descuenta el arreglo.** El hilo y la hora de la costurera son parte del mes del Taller (decisión 39).
- **No devuelve la prenda a la tienda.** Arreglada, vuelve al stock del Taller y sale en una caja nueva, con su precio.
- **«Se arregló» no se deshace.** Si fue un error, la prenda queda en el stock del Taller, y la tienda que la reciba la puede devolver otra vez.
- **Existencias no dibuja la cuarentena del Taller.** El Taller no separa piso y almacén: su «dañado» queda vacío y su total ya no la cuenta. La
  lista vive en Producción.
- **No pasa a la cuarentena lo que un Taller recibió por falla antes de la 3d.** Se queda en su stock. En producción no hay nada así (la 3c no
  está pegada), y moverlo sería justo lo que la regla rechaza.
- **No le pone Dañadas al Taller** (decisión 35).
- **No anota lo que se cobra en un remate o por kilo** (decisión 43). La baja es pérdida completa, como en las segundas.
- **No cierra la carrera de milisegundos del diario** (decisión 44). Un cambio de costo que empezó antes que la baja y toma la prenda después le
  da a la baja, en el diario, el costo nuevo. Pasa igual con toda salida del Taller.

## Choque con el PR #2098 (ADR-0735)

El PR #2098 se fusionó en `main` y su migración `20261204205000` ya está en producción. También reescribe cómo se devuelve un costo:

- Crea `fn_revertir_costo_de_entrada`, que responde 'revertido', 'sin_fila', 'mezclado' o 'desalineado', y hace que `fn_revertir_costo_del_cierre`
  le delegue.
- Deshacer una tanda de «Llevar al stock» (`corregir_salida`) devuelve el costo por el libro, por esa misma puerta.
- Su candado del CI, `pnpm migraciones:costo-solo-por-sus-puertas`, solo deja escribir `variantes.costo` a cinco funciones, y
  `fn_revertir_costo_del_cierre` no es una de ellas.

**Cómo se integró (2026-12-07, al traer `main` a esta rama).**

1. Se trajo `main` con el #2098.
2. El plan era mover la 3a a una versión posterior a `20261204205000`. No se pudo: `pnpm reservar migracion` solo da una versión después de todas
   las usadas, y la 3a tiene que ir antes de la 3b y de las demás de esta rama, que la usan. En su lugar, la regla salió de la 3a (su sección 3 ya
   no reescribe `fn_revertir_costo_del_cierre`) y entró a una migración nueva, `20261207234000`, que va después de las dos en cualquier orden.
3. `fn_revertir_costo_de_entrada` tiene la regla de los dos costos, con las mismas cuatro respuestas y tres caminos (decisión 5).
   `fn_revertir_costo_del_cierre` queda como el delegado de ADR-0735, sin escribir `variantes.costo`. Solo cambia su frase de «mezclado», que
   ahora nombra también un traslado: con dos costos, una falla que una tienda devuelve al Taller también mezcla el costo del Taller.
4. Deshacer una tanda devuelve el costo del Taller sin tocar nada más: `fn_devolver_costo_de_tanda` le pregunta a la misma puerta.
5. ADR-0067 suma su actualización por este ADR, después de la de ADR-0735.

**El orden ya no importa.** En local y en el CI las migraciones corren por nombre (la 3a antes de ADR-0735); en producción ADR-0735 ya está y la
3a va después. Se armaron dos bases, una en cada orden, y se compararon objeto por objeto: cada función con sus permisos y su comentario, cada
disparador, vista, política, columna, restricción e índice de `retail` y `public`. Las 11,405 huellas son iguales. De las migraciones de `main`
que se cruzan por fecha con las de esta rama, solo `20261205144000` toca una función que la 3a también parcha (`resolver_sobrante_traslado`), y
las dos conmutan. `20261207204000` y `20261207215000` (las de «Llevar al stock») no tocan nada de esta rama: da igual si se pegan antes o después.

## Cómo se verifica

**`pnpm pruebas:dos-costos`: 41 casos.** Cubren:
- La orden entra al Taller sin mezclarse con la tienda.
- Sin libro: la ficha corrige los dos costos, la primera compra los separa, y la caja que cruza no vuelve oficial el costo declarado.
- La tienda sigue al Taller cuando no queda nada afuera.
- La caja que cruza, en los dos sentidos: conserva su valor, y el balance solo ve el redondeo.
- Las lecturas a una fecha, también con dos transacciones cruzadas.
- Revertir con una compra después, y revertir un cierre de antes.
- El costo atípico y «Corregir la última compra».
- Los permisos, y que el libro no se cambia.
- Que la migración se pega dos veces sin cambiar nada.
- La forma de las lecturas: la vista una vez, PL/pgSQL, y ninguna lectura sin `security definer`.

**Mutaciones.** Con la regla vieja de cada cosa, el caso que la cuida sale en rojo. Se corrieron en rondas separadas, para que una no tape a otra:
- ordenar «a una fecha» por hora: 22 contra 20;
- dar lectura de la vista a la cuenta;
- una función sin `security definer` que lee la vista (estas tres, juntas: 36 de 41);
- Existencias fila por fila: 36 de 41. Además, volver a pegar la migración se frena, porque su ancla ya no está, como debe;
- la caja sin libro: 38 de 41 con el disparador de antes.

**Las pruebas de Postgres que ya existían.**
- 13 se ajustaron a la regla nueva:
  - el cierre se mide en el costo del Taller;
  - la compra promedia con lo de afuera;
  - las que borran o fusionan prendas conocen el libro del Taller;
  - las que vuelven a pegar migraciones viejas deshacen y rehacen los reemplazos anclados con `_deshacer_20261204202000.mjs`.
- `produccion_revertir_costo` ya no vuelve a pegar la migración de ADR-0614: la devolvería al costo único.
- La lista completa de pruebas de Postgres del CI, en local: 533 de 542 en verde. Las 9 en rojo son las mismas que fallan en `main` en esta máquina:
  dependen del entorno (la bóveda de Lucode, tiempos medidos, servicios de afuera). Ninguna es nueva.

**En el navegador, con la base local (Existencias).**
- Antes de la compra: Taller S/ 23,863.35, Lima S/ 8,698.00 y Trujillo S/ 2,986.77.
- Lima compra 10 faldas a S/ 40, de una talla y color que también está en el Taller. La tienda pasa de S/ 24.90 a S/ 34.97, y el Taller se queda en
  S/ 24.90.
- La pantalla dice: Taller S/ 23,863.35 (igual), Lima S/ 9,047.70 y Trujillo S/ 3,037.12.
- Con un solo costo, el Taller habría subido a S/ 23,938.80 sin que nada entrara.

**La 3b: `pnpm pruebas:venta-interna-taller`, 27 casos.** Cubren:
- Con la tienda vacía, la caja de 10 a S/ 30 entra a 30 y el Taller sigue en 18.
- El diario, el día en que la tienda recibe: la venta y el costo en el Taller, la entrada en la tienda, y cada asiento cuadra en su sede.
- El estado de resultados: el Taller vende 300 y le cuesta 180, «Venta interna» resta 300 y 300, y el cuadre de Ventas no ve nada nuevo.
- Con 60 compradas a S/ 64 en la tienda, la caja se promedia al precio (59.14), y el balance explica la diferencia con el redondeo.
- Recibir 8 de 10: los asientos van por lo recibido, y lo que faltó es merma del traslado en el Taller, a su costo.
- La prenda de más se vende al costo del día en que salió (21), no al congelado (18).
- La caja de vuelta no asienta venta, y entre dos tiendas no pasa nada.
- El presupuesto: CAYLA no vende más, el Taller sí, y «Venta interna» no tiene topes.
- Los permisos, y que la migración se pega dos veces, se deshace y se rehace, también al volver a pegar la 3a.

`pnpm pruebas:dos-costos` (41 casos) ahora recibe la caja del Taller a su precio.

**Mutaciones de la 3b.** Con cada pieza deshecha, su caso sale en rojo (en cada ronda, además, los 3 de «se pega dos veces»):
- sin el costo del día de la prenda de más: 5 de 27;
- sin la columna «Venta interna» del estado de resultados: 8;
- sin sacar la 7019 del cuadre de Ventas: 4;
- sin quitarle los topes en el presupuesto: 4.

**La lista completa de pruebas de Postgres, con la 3b:** 534 de 543 en verde. Las 9 en rojo son las mismas de la 3a, con los mismos errores.
`pnpm pruebas:foto-diario` pasa con los disparadores de la decisión 18; sin ellos salía en rojo.

**La web:** 1,008 archivos de pruebas (169,686 casos), los tipos y el estilo, sin errores. Pruebas nuevas en `resultados-reglas`, `sedes-juntas`,
`recorrido-plata`, `resumen-telar`, `flujo-caja`, `presupuesto`, `ganamos`, `igv-ventas`, `cuadre-ventas`, `estados-ganancias`,
`equilibrio-mes` y `bolsillos`.

**En el navegador, con la base local y la 3b pegada.**
- Trujillo recibe la caja 205: 4 blusas a S/ 32, que al Taller le costaron S/ 21.50. Antes de confirmar, la pantalla dice cuánto vale la caja al
  precio del Taller (S/ 128) y cuánto le costó al Taller (S/ 86).
- El diario: en el Taller, 1699 128 / 7019 128 y 691 86 / 201 86; en Trujillo, 201 128 / 1699 128.
- Estados financieros de diciembre, mirando todo: el Taller vende 128 y le cuesta 86 (deja 42). «Venta interna» resta 128 de las ventas y 128 del
  costo. «De dónde sale» explica las dos columnas. «Cada sede, junta», en el Resumen, suma lo mismo que CAYLA.
- El Resumen del Taller pregunta «¿Cuánto te deja el Taller en diciembre?» (S/ 42), y su caja dice que no les cobra a clientes.

**La 3c: `pnpm pruebas:falla-vuelve-al-taller`, 56 casos en 10 bloques.** Cubren:
- La prenda dañada que llegó del Taller con precio aparece para volver, y deja de aparecer cuando vuelve. Al recibirla, el Taller deshace su venta
  y su costo, y cada asiento cuadra en su sede.
- Una falla de 2 deshace primero la caja más nueva (1 a S/ 36) y después la otra (1 a S/ 30). Vuelve al Taller al promedio de lo que le costaron,
  y el diario dice lo mismo que la existencia. El balance explica los céntimos con el redondeo del promedio.
- No aparecen: más de las que el Taller le vendió a esa tienda, una prenda de proveedor ni una que salió a arreglar.
- El Taller cuenta 1 de 2: la caja queda con diferencia y deshace solo lo que llegó.
- Al anular la caja, la prenda vuelve a «En cuarentena», sin caja, y lo que deshacía queda libre.
- El mismo intento dos veces responde la misma caja. Sin responsable, de otra sede o sin Existencias, responde 42501 con su frase.
- Dos fallas, una por caja. Un insert directo que pasa de lo que trajo la caja se rechaza, y lo que valía en la tienda lo pone la red: un insert
  que trae 999 guarda 30.
- Nadie llama por fuera las funciones de adentro ni los disparadores.
- El Taller cuenta 2 cuando volvió 1: la de más no deshace otra venta (ADR-0404).
- La migración se pega dos veces, y se vuelve a pegar después de la 3a o de la 3b sin perder la vuelta.

**Mutaciones de la 3c.** Con cada pieza deshecha, su caso sale en rojo (en cada ronda, además, los 3 de «se pega dos veces»):
- el reparto sin tope por caja: 7 de 56;
- el reparto que empieza por la caja más vieja: 10;
- el reparto sin desempate por el libro: 7;
- el diario que recalcula el costo del Taller en vez de leer el libro: 3;
- el asiento de la tienda que busca su costo por la hora, sin congelarlo: 6;
- la red que acepta el costo de tienda que le pasen: 1;
- la red sin el tope de la línea: 3;
- la red sin lo que le queda a la venta: 1;
- la prenda de más que también deshace: 4;
- «por devolver» que cuenta las cajas anuladas: 2;
- anular sin devolver la prenda a Dañadas: 4;
- «Devolver al Taller» que deja pasar la que salió a arreglar: 4;
- el costo al entrar que no mira la vuelta: 11;
- la red sin el candado de la variante: ninguno con una sola sesión. Lo ve la carrera.

**La carrera, con dos sesiones de verdad.**
- Dos «Devolver al Taller» a la vez, con lugar para una: la segunda espera a la primera y se rechaza (`danada_al_taller_sin_venta`). Queda una
  vuelta, y la otra prenda sigue en Dañadas.
- Dos inserts directos contra la misma venta, con el candado: el segundo espera y se rechaza (`vuelta_de_mas`).
- Lo mismo sin el candado: los dos pasan, y una caja a la que le quedaba 1 deshace 2.

**Tres pruebas de antes aprendieron la 3c.** La primera corrida de la lista completa dio 532 de 544: las 9 del entorno y estas tres.
- `pruebas:perdidas`: «devuelta_taller» no es una salida de cuarentena. La prenda sale en una caja, con la `traslado_salida` de todo traslado.
  Una verificación nueva lo vigila.
- `pruebas:eliminar-producto-con-historia`: `vueltas_al_taller` frena el borrado, como las tablas que cuelgan de un traslado.
- `pruebas:danadas-reportar-arreglar`: `prendas_danadas` tiene ahora 16 reglas.

Con las tres al día, la lista completa da 535 de 544 en verde. Las 9 en rojo son las mismas del entorno de la 3a y la 3b.

**La web:** 1,008 archivos de pruebas (169,696 casos), los tipos, el estilo y Knip, sin errores. Pruebas nuevas en `traslados-pases-reglas`
(la marca «Falla», que no revela nada en la cuenta a ciegas), `danadas-reglas` y `resultados-reglas`.

**En el navegador, con la base local y la 3c pegada.**
- Trujillo devuelve 1 blusa de la caja 205 (S/ 32) desde Dañadas. Sale la caja Nº 339, marcada «Falla», en la lista y en su frente, a 800 px, a
  375 px y en oscuro.
- El Taller la cuenta a ciegas, sin ver la nota. Después de contar, «Lo que llegó» la muestra.
- El diario del 4 de diciembre: en el Taller, 7019 32 / 1699 32 y 201 21.50 / 691 21.50; en Trujillo, 1699 32 / 201 32.
- Estados financieros de diciembre, el Taller: vende 96 (128 − 32), con la línea «Fallas que volvieron al Taller», y su margen es S/ 32 (32,8 %).

**Las líneas del Balance: `pnpm pruebas:lineas-del-balance`, 19 casos en 2 bloques.** Cubren:
- el Balance da lo mismo antes y después del cambio a cuatro fechas (mañana, hoy, ayer y hace una semana), en cada sede y en lo que viaja, con
  todo lo que la base ya tenía: ninguna fila distinta;
- las líneas dicen lo que el Balance cuenta. Hoy, la prenda de la escena tiene 10 en el Taller y 2 en Lima. Ayer y hace una semana, solo las 5
  de Lima, a S/ 25, lo que costaban esos días. Lo que viaja sale de su sede de origen: 10 × 18 + 3 × 40 = 300;
- con una lista de prendas, las mismas líneas que la cuenta entera, solo las de la lista, en las cuatro fechas;
- la migración se pega dos veces, se deshace y se rehace. Rehacer la 3a y volver a pegar la de CLAURE pasan por esta capa sin cambiar nada;
- nadie ejecuta las líneas por fuera.

**Mutaciones.** Cuatro, cada una sola, y las cuatro salen en rojo: lo que viaja contado en su destino; a una fecha pasada, lo de hoy sin
deshacer; a una fecha pasada, el costo de hoy; la lista sin su filtro final.

**`pruebas:balance-claure`, dos casos nuevos (18 en total).** Con prendas de CAYLA y de CLAURE vendidas en Lima, la cuenta con lista resta lo
ajeno igual que la cuenta entera, hoy y ayer. Si lo ajeno de esas prendas no se revierte, la lista se separa de la cuenta entera: un mutante lo
comprueba.

**Cinco pruebas de antes aprendieron la nueva capa.** Los ayudantes de la 3a y la 3b la deshacen y la rehacen. `pedidos-web-entregar` y
`pedidos-web-anular` miran las funciones nuevas en sus huellas, y `valor-inventario-existencias` vuelve a pegar la de CLAURE por el ayudante.
`pedidos-web-anular --mutantes` tiene un mutante en rojo desde antes: su texto ya no está en `fn_pedido_web_reglas()`. Tiene su propia tarea.

**La lista completa de pruebas de Postgres, con las líneas:** 536 de 545 en verde. Las 9 en rojo son las mismas del entorno de la 3a, la 3b y la
3c. `migraciones:partes-sin-deadlock` y `sin-drop-trigger` pasan con la migración nueva, y las 120 pruebas de `scripts/ci/` también.

**La actividad 4: `pnpm pruebas:margen-sin-vender`, 31 casos en 11 bloques.** El Taller cose 20 a S/ 18 y les pone precio 30, y Lima las vende a 150.
Cubren:
- Mientras la caja viaja desde el Taller no hay margen. Lima, vacía, la recibe: el margen es 30 − 18 = 12, y lo que no vendió lleva 10 × 12 = 120.
- El estado de resultados: «Venta interna» resta 300 de las ventas y 180 del costo, y CAYLA no cambia. El Balance: la 201 sube 120, la línea del
  margen resta 120, y ni el activo ni el patrimonio cambian. «Cambios en el patrimonio», tampoco. Con el rol de la API se lee lo mismo.
- Lima vende 4: el costo de CAYLA es el real (4 × 18 = 72), y Taller + Lima + «Venta interna» = lo que Lima vendió − 72, al céntimo.
- Un rango que empieza mañana no ve venta interna ni margen, y uno desde ayer ve lo mismo que hoy.
- Con 60 compradas a S/ 64 en Lima, el margen se promedia como el costo: (60 × 0 + 10 × 12) / 70 = 1.714286, y las 70 llevan 120.
- Lo que viaja de Lima a Trujillo sigue llevando su margen, y lo del Taller no.
- Deshacer una compra en Lima devuelve el margen al de antes.
- El relleno anota lo que ya pasó igual que el disparador, y el margen anotado no se cambia ni se borra.
- Nadie lo lee por fuera. La migración se pega dos veces, se deshace y se rehace, también al volver a pegar la 3b y la 3a.

**Mutaciones**, dentro de la misma prueba. Cada una cambia una cifra de arriba, y la prueba lo comprueba: sin promediar, sin la regla de la
reversión, contando lo del Taller, sin lo que viaja y sin restar lo de antes del rango.

**Las pruebas de antes que aprendieron la 4.**
- `venta-interna-taller` y `falla-vuelve-al-taller` esperan ahora el costo real de CAYLA. Antes esperaban el costo bajado por el margen, que era
  justo lo que faltaba quitar.
- Las que vuelven a pegar migraciones viejas deshacen primero la capa del margen y la rehacen al final (`_deshacer_20261205152000.mjs`). Son los
  ayudantes de la 3a, la 3b y las líneas del Balance, y `mercaderia-pagada-balance`, que vuelve a pegar el Balance de ADR-0636.

**La lista completa de pruebas de Postgres, con la 4:** 538 de 546 en verde en la corrida completa. La única roja nueva, `mercaderia-pagada-balance`,
pasa con su arreglo (18 de 18). Las otras 7 ya fallaban antes de la 4: dependen de esta máquina. `migraciones:partes-sin-deadlock` y
`sin-drop-trigger` pasan con la migración nueva.

**La web:** 1,008 archivos de pruebas (169,705 casos), los tipos, el estilo y Knip, sin errores. Pruebas nuevas en `resultados-reglas`,
`ganamos-reglas`, `estados-ganancias`, `estados-patrimonio`, `balance-reglas`, `vale-reglas` y `flujo-caja-reglas`.

**En el navegador, con la base local y la 4 pegada.** El Taller cose 20 a S/ 18, manda 10 a Lima a S/ 30, y Lima vende 4 a S/ 150.
- Estados financieros de diciembre, mirando todo: «Venta interna» resta 300 de las ventas y 228 del costo, y deja −72, el margen de las 6 que Lima
  no vendió. «De dónde sale» lo explica: −300 + 72 en «Venta interna», y 344 − 300 + 180 − 98 + 72 = 198 en el costo de CAYLA.
- «Lo que dejó cada sede» cierra con «Venta interna» −72, y las filas suman lo de CAYLA: 202.93 + 247.76 + 120.00 − 4.07 − 72.00 = 494.62.
- «Ganaste», en Patrimonio, da lo mismo, con su fila y su frase.
- El Balance cuadra, y «Mercadería y telas» se abre con la línea «Margen del Taller en prendas sin vender −S/ 72.00».
- Escenarios no se pudo ver: proyecta desde noviembre, y la base local no tiene datos de ese mes. Lo cubre `flujo-caja-reglas.test.ts`.
- `/milimetro auditar`, a 1440 y 375 px, en claro y en oscuro: 0 graves, 0 medias y 0 leves del cambio
  (`docs/milimetro/auditorias/2026-12-07-margen-taller-sin-vender.md`).

**La 3d: `pnpm pruebas:cuarentena-del-taller`, 57 casos en 11 bloques.** Cubren:
- El Taller no tenía cuarentena y nace con la primera falla. Las 2 prendas de una caja entran a la cuarentena y no al stock, cada una con su fila
  («1 de 2», «2 de 2»). La lista de Producción las muestra con la prenda, la tienda, el número de la caja, lo que dijo la tienda y lo que le
  costó al Taller (18).
- Nada más saca la falla ni mete otra cosa: ni una caja de 17 cuando hay 16 afuera, ni un movimiento suelto, un ajuste, un movimiento interno,
  una caja directa desde la cuarentena o una venta. Las 16 de afuera sí viajan.
- «Se arregló»: vuelve al stock, la fila queda firmada, el movimiento es interno, el costo no cambia y la prenda ya puede viajar.
- «Dar de baja»: sale como dañada que se botó. El Taller pierde 18 (lo que le costó), CAYLA lo mismo, el balance lo explica y queda en la
  actividad de Producción, sin montos. Lo que la lista decía que perdía es lo que pierde (decisión 42).
- La baja anota su destino (decisión 43): la fila, la nota del movimiento, la actividad y la respuesta dicen a dónde fue. Una baja sin destino
  o con otro, un arreglo con destino y una donación o una destrucción sin su nota se rechazan, cada uno con su frase, y la tabla tampoco los
  guarda si alguien se salta la función.
- El mismo intento dos veces responde lo mismo, y la marca se mira con la prenda ya tomada (decisión 40). Con otra nota o con otro destino se
  rechaza, y cada error tiene su frase.
- La baja con la cifra vista (decisión 44). Si en el medio cierra en el Taller una orden de esa prenda (de S/ 18.00 a S/ 20.29), la baja con la
  cifra vieja y la que no mostró cifra se frenan con «La pérdida cambió a S/ 20.29 mientras mirabas. Revísala y vuelve a confirmar.», sin mover
  nada y sin dejar marca. Con la cifra nueva pasa, y el Taller pierde 20.29. La cifra se compara al céntimo y entra en la huella del intento;
  se mira después de la marca, así que el mismo pedido, repetido después de otro cambio de costo, recibe lo hecho. La función toma el candado
  del costo de la prenda antes de la fila.
- La fila no cambia ni se borra, no nace de otra entrada ni dos veces, y un movimiento no resuelve dos filas.
- Lo contado de más entra al stock y no es falla. Lo recibido con diferencia entra a la cuarentena por lo que llegó.
- Los permisos. Sin Producción, 42501. En otra sede, 42501, y la lista no muestra el Taller. Sin responsable, 42501 con su frase. De turno en el
  Taller y con su nombre en el combo, la resuelve y firma ella, y ve lo que le costó la prenda porque ve los costos de la orden (decisión 42).
- Nadie llama por fuera las funciones de adentro, la tabla tiene RLS sin políticas y la migración se pega dos veces.
- Una caja que una tienda recibe no deja la regla pendiente: en la misma operación se apaga y se enciende el candado de movimientos.

**Mutaciones de la 3d.** Con cada pieza deshecha, su caso sale en rojo, y la base vuelve a quedar igual (misma huella de funciones):
- la regla sin revisar: bloque 2;
- el desenlace sin su motivo: bloque 6;
- la entrada que no se desvía a la cuarentena: 2 de 41 en verde;
- una fila por caja en vez de una por prenda: bloques 1 y 6;
- sin «ya se resolvió»: bloque 5;
- sin el permiso de Producción: bloque 8;
- la lista sin filtrar por Taller: bloque 8;
- lo contado de más como falla: bloque 7;
- sin la marca del intento: bloque 5;
- la marca mirada antes de los candados, como nació: el caso de la decisión 40, en el bloque 5;
- la lista sin lo que costó la prenda, como nació: los tres casos de la decisión 42, en los bloques 1, 4 y 8;
- la regla con el filtro ancho («tiene sububicación»): el caso 10, con «pending trigger events» (41 de 42);
- la tabla sin las tres reglas del destino (decisión 43): el caso que se las salta, en el bloque 6, y el estante que deja escrito (47 de 49);
- el destino fuera de la huella del intento: «el mismo intento con otro destino se rechaza», en el bloque 4 (47 de 49; cae también «se pega dos
  veces», porque la función ya no es la del archivo).

Las cinco de la decisión 44, con 57 casos (en cada una cae también «se pega dos veces»):
- sin el freno: la baja con la cifra vieja y la que no mostró cifra pasan, y con ellas los casos que siguen en el bloque 11 (50 de 57);
- la cifra comparada antes de la marca: el mismo pedido, repetido después de otro cambio de costo, recibe «cambió» en vez de lo hecho, y la
  función ya no guarda ese orden (54 de 57);
- sin el candado del costo de la prenda: la comprobación de la función, en el bloque 11 (55 de 57);
- la cifra vista sin redondear al céntimo: la baja a S/ 20.29 que llega con una milésima de más se frena, y los casos que siguen (53 de 57);
- la cifra fuera de la huella del intento: el mismo intento con otra cifra se toma por repetido (55 de 57).

**La suite completa encontró dos huecos de la 3d** (547 pruebas en cuatro bases locales, 2026-12-07):
- Con el filtro ancho de la regla (decisión 37) se caían 9 pruebas de otros módulos: bajar-en-mano, las tres de Frescura, club-avisos,
  purgar-producto, eliminar-producto-con-historia y las dos de compras, `envio-sin-aviso` y `unir-recepcion-con-compra`. Con el filtro nuevo
  pasan, y el caso 10 lo cuida.
- `fallas_del_taller` cita a `movimientos` y no estaba clasificada en `pruebas:eliminar-producto-con-historia`. Frena el borrado, como
  `vueltas_al_taller`: toda fila nace de una caja de falla, que ya lo frena.
- Los demás rojos venían de las bases (datos guardados al probar en el navegador) o ya estaban rojos antes de la actividad 4 en este Postgres
  local. En una base limpia pasan.

**Concurrencia, con dos sesiones de verdad** (`psql`: la primera guarda a los 3 s y la segunda entra al segundo):
- La misma prenda, dos personas a la vez: la segunda espera 2,0 s, recibe «Esta prenda ya se resolvió: se arregló.» y hay un solo movimiento.
  Antes del arreglo de la decisión 40, con «Dar de baja» y «Se arregló», ya había una sola salida.
- El mismo intento a la vez: la segunda espera 2,0 s y recibe lo que hizo la primera (`ya_registrada`, el mismo movimiento), sin moverla otra
  vez. Diez a la vez con la misma marca: una la mueve, nueve reciben lo hecho y hay un solo movimiento (decisión 40).
- Dos prendas distintas del mismo modelo: se esperan en el stock del Taller, y el stock termina igual al libro (17).

**La 3d en la web** (2026-12-07; base local con 3 prendas en la cuarentena, cuenta de líder, sede Taller):
- En Producción ▸ Órdenes, el aviso «3 prendas volvieron con falla» y su «Revisar» abren la hoja «Prendas con falla». Cada prenda lleva su
  tienda, su caja, lo que dijo la tienda y sus dos botones. La confirmación pide una nota opcional, y la de «Dar de baja» avisa que no se
  deshace. Visto a 1440 y a 375 px, y en oscuro.
- `/milimetro auditar`: 0 graves, 0 medias y 0 leves del cambio (`docs/milimetro/auditorias/2026-12-07-cuarentena-del-taller.md`).
- `/chaos`, semilla 734: 26 ataques del plan y 2 más. Resistieron 22, sin estados imposibles ni violaciones nuevas de las invariantes. El
  foco que caía en la página al cancelar se arregló en la misma actividad. El mismo intento a la vez recibía «ya se resolvió» en vez de lo
  ya hecho, y la pantalla mostraba el aviso de éxito y el de error juntos. Felipe pidió arreglarlo ese día: la base mira la marca con la
  prenda tomada (decisión 40), y la confirmación manda un solo pedido aunque la toquen dos veces en el mismo instante. Repetido el ataque, sale un
  pedido, ningún error y un movimiento.
- La guía interactiva de Órdenes suma dos pasos («fallas» y «fallas-lista»); `guias:recorrer` pasa sus 27 pasos a 1440 y a 375 px.
- La baja dice su cifra (decisión 42): «Sale del Taller como pérdida de S/ 23.76.», lo que da `fn_costo_en` para esa prenda en la base
  local, y «de S/ 22.29.» para la otra. Cabe en una línea a 1440 y a 375 px (300 de 325 px; con S/ 1,234.50 serían 319), y la cifra
  no se parte de su «S/». «Se arregló» dice lo mismo que antes. Nada se guardó: la base quedó igual a su foto.
- La baja pide a dónde va (decisión 43), a 375 px. Al abrirla, «A dónde va» es lo que sigue y la nota dice «Opcional», sin ejemplo. Tocar «Dar
  de baja» sin elegir no manda nada a la base y dice «Falta: A dónde va». Con «Donación», la nota pasa a «Para quién», se pide y es lo que
  sigue; con «Destrucción», «Acta o quién la vio». Los cuatro ejemplos caben en la caja (el más largo, 222 de 299 px). Una baja «Por kilo»
  con la nota «  al reciclador del mercado  » dejó en la base la fila con `kilo` y la nota sin espacios, el movimiento «…se dio de baja en el
  Taller, por kilo (al reciclador del mercado)» y la actividad «…por kilo: Blusa Emma»; el foco volvió a la misma fila, donde quedaba la otra
  igual. «Se arregló» sigue sin destino y con «Nota (opcional)». La base volvió a su foto.
- La baja con la cifra vista (decisión 44), a 375 px. Con «Dar de baja» abierto en S/ 23.76, «Por kilo» elegido y la nota escrita, se cerró en la
  base otra tanda de esa prenda (S/ 24.45): a los pocos segundos la línea pasó sola a S/ 24.45, porque la página se pone al día cuando cambia el
  catálogo y la confirmación sigue a la lista. Con el cursor en la nota se cerró otra (S/ 26.01) y se tocó «Dar de baja»: la base la frenó, la
  hoja siguió abierta con el destino y la nota, dijo «La pérdida cambió a S/ 26.01 mientras mirabas. Revísala y vuelve a confirmar.» y la línea
  pasó a S/ 26.01. No se movió nada ni quedó marca. Al confirmar otra vez, la baja quedó anotada a S/ 26.01, por kilo y con su nota. La base
  volvió a su foto. Las pruebas de la web: 1,009 archivos (169,755 casos), los tipos y el estilo, sin errores.

**La integración con ADR-0735 (`20261207234000`), al traer `main` (2026-12-07).**
- `pnpm pruebas:costo-deshacer-salida`, 14 casos. Carga las dos migraciones en el orden de producción y suma dos:
  - D1: una tanda que entró al Taller se deshace y el Taller vuelve a su costo de antes (S/ 15, no los S/ 20 de tienda), con su fila de
    reversión. El de tienda no se mueve, el libro sigue encadenado y el Balance no ve nada sin explicar.
  - D2: con prendas en el Taller sin costo propio, deshacer una tanda de la tienda deja al Taller en S/ 25. La fila cuenta 20 (lo de fuera de los
    talleres, no 25) y el Balance no ve nada sin explicar.
- Mutación: con la puerta de un solo costo de ADR-0735 salen en rojo M1, D1 (el Taller se queda en S/ 13.50 y el Balance ve S/ 80 sin
  explicar) y D2 (la fila cuenta 25 y el Balance ve S/ 25).
- `pnpm pruebas:produccion-revertir-costo` (11) mide que el cierre le pregunta a la puerta y que la puerta es la de los dos costos. `dos-costos`
  (41), `venta-interna-taller` (27), `falla-vuelve-al-taller` (56), `margen-sin-vender`, `lineas-del-balance` y `cuarentena-del-taller` siguen en
  verde. `_deshacer_20261204202000.mjs` vuelve a pegar también la puerta al rehacer los dos costos.
- Dos bases, una por nombre y otra en el orden de producción: las 11,405 huellas son iguales (ver «Choque con el PR #2098»).
- La lista completa de pruebas de Postgres del CI, en local: 548 de 554 en verde. Una era de la fusión: la prueba de `main` de la traducción
  única de Dañadas (`danadas-estado-en-palabras`, E2) encontró el `case` propio del aviso de la 3c, que ahora usa `fn_estado_danada_en_palabras`.
  Las otras cinco son del entorno, como en `main`: la bóveda de Lucode, `pg_stat_statements`, los esquemas `auth` y `storage` de Supabase, y la
  colación C de la base local (`tienda-inicio` y `precio-sede`).
- Los candados del CI sin base (versiones, números, `sin-drop-trigger`, `pg_temp`, fechas fijas, `costo-solo-por-sus-puertas` y los demás): en
  verde.

**La 5a-1: `pnpm pruebas:orden-costo-estimado`, 14 casos.** Cubren:
- La migración se pega dos veces; la cuenta llama la lectura y la puerta, nunca las piezas internas ni la tabla.
- El estimado: sin historia no hay; después sale del Taller (S/ 12), de la categoría (S/ 11) y del modelo (S/ 9), en ese orden; pesa por prendas
  (10 a S/ 12 y 30 a S/ 8 dan S/ 9); no cuentan una muestra, una orden que pasó sin tela ni una estimada sin completar.
- Guardar: entra al stock, al libro del Taller y al diario (201) a la cifra estimada, y deja su fila con su respaldo. Si la cifra cambió no guarda
  nada y dice la nueva; sin historia tampoco, con su frase. No se ofrece en una muestra ni en una orden «ya estaban registradas». Dos veces, la
  segunda la encuentra cerrada. La guarda quien opera el Taller sin ser líder; quien no lo opera, no. El costo atípico sigue preguntando. Una orden
  que declaró su tela sin anotarla: el cierre de siempre la frena y con el estimado entra.
- Revertir deja el estimado revertido y la orden pide otra vez su tela; se puede estimar de nuevo. La fila no se cambia ni se borra.

**Mutaciones de la 5a-1.** Sin cada reemplazo anclado, su caso sale en rojo: sin el del candado de la tela, 1 de 14 (G8); sin el del cierre, 7;
sin el de la reversión, 1 (R1).

**En el navegador (375 y 1440 px), con una orden de 156 pantalones sin tela y el Taller con una orden cerrada.**
- La hoja dice «Esta orden no declaró su tela: su costo sale en S/ 0.00 por prenda.» con «Declarar la tela» al lado, y debajo «Costo estimado
  S/ 10.90 / prenda», «Promedio de 1 orden del Taller» y «Queda costo por completar». El pie: «Revisar la orden» y «Guardar con costo estimado».
- Con la hoja abierta se cerró otra orden en la base: al guardar, no se guardó nada, el aviso dijo «El costo estimado cambió a S/ 12.72 mientras
  mirabas.» y la cifra pasó sola a S/ 12.72, «Promedio de 2 órdenes del Taller».
- La base local tiene esa talla a S/ 40, así que la regla del costo atípico preguntó; el líder escribió su porqué y quedó guardada: 156 en el
  almacén, el libro del Taller a S/ 12.72, el diario con S/ 1,984.32 en la 201, el porqué en la nota y la Actividad anotada. En producción las
  tallas de las órdenes 5, 6 y 7 tienen costo 0 y sin libro: con el estimado no salta el atípico (consultado el 2026-12-07).

**La 5a-2: la misma prueba, 22 casos en total (8 nuevos).** Cubren:
- La lectura (el estimado por completar y las telas del estante) y la vista previa, que valora por lotes como al descontar (10 m a S/ 5 y 20 a S/ 8
  son S/ 210) y dice lo que no alcanza.
- Completar descuenta la tela al mismo valor, la declara en la orden, deja el costo real (S/ 10.50) y la diferencia (−S/ 30), y el diario lleva la
  6919 contra la 231 sin tocar el libro del Taller. Si costó más (S/ 770), la 6919 recibe los S/ 530.
- Frena si la diferencia cambió, sin descontar nada. No completa dos veces, ni sin estimado, ni con tela que no alcanza, ni quien no opera el Taller.
- Una orden completada no se revierte, y desde ahí cuenta para el estimado con su costo real (un pantalón de su categoría sale a S/ 10.50).
- La 6919 entra al costo de ventas del Taller y su lectura por sede la separa. Los permisos.
- Mutaciones: sin el reemplazo de `fn_asientos`, el caso del diario sale en rojo; sin el de `revertir_produccion`, el de la reversión.
- La web: 9 pruebas nuevas en `lib/orden-costo-estimado-reglas.test.ts`, 2 en `ganamos-reglas` y 2 en `resultados-reglas`.

**En el navegador (375 y 1440 px).** La orden de 156 guardada a S/ 12.72 muestra «Costo por completar» con «Completar el costo». La hoja ofrece la
tela del estante con cuánto hay («hay 440 m»). Con 187.5 m dice «Costo real S/ 13.65 / prenda», «Entraron a S/ 12.72 / prenda» y «S/ 145.68 más:
van al costo del Taller en diciembre.», lo mismo que da la cuenta a mano (40 m a S/ 9 y 147.5 a S/ 12 son S/ 2,130). Completada, el aviso se va, la
tela de la orden dice 187.5 m usados, el estante queda en 252.5 m, el diario lleva 241 → 231 por S/ 2,130 y 231 → 6919 por S/ 145.68, y en Estados
financieros «Mercadería» se abre en «La ropa vendida» y «Ajuste del costo estimado S/ 145.68».

**La 5b (solo pantalla).** `lib/termine-de-un-toque-reglas.test.ts` (10 casos: lo mismo que la hoja, segundas y perdidas, nada que terminar, el
corte contra el plan, la tela por anotar, la orden sin tela o con solo un forro, Ploteo antes del corte) con tres mutaciones que la prueba atrapa;
`lib/guias/reglas.test.ts` exige que el piloto no toque «Terminé las 156» y sí el «Terminé 156» que abre su hoja. En el navegador, a 375 px, con
órdenes armadas en la base local: «Terminé las 156» con dos toques seguidos anotó 156 en 15 filas una sola vez; el aviso «Terminaste 156 prendas
de Planchado» trajo «Deshacer», que dejó 15 filas contrarias (neto 0) y el paso otra vez en «Te toca». La hoja con 3 tallas mide 311 px en su caja
de 313 (sin deslizar de lado), sin «Total» y con cajas de 54×44; con 5 tallas, tres tarjetas con las 5 tallas en una fila y cajas de 53×44, en claro
y en oscuro. En 1440 px la tabla, «Total», las cajas de 36 y los cuatro botones de la cabecera siguen como antes.

**La actividad 6 (`20261208173000`).** `pnpm pruebas:una-sola-puerta-del-taller`, 10 casos: la migración se pega dos veces y archiva solo el
alias; «Llegó mercadería» con el alias no deja nada y dice el mensaje, con otro proveedor recibe, y aunque alguien reactive el alias lo sigue
rechazando; el alta con llegada (la puerta de las chompas) lo rechaza por inactivo y, reactivado, por el candado, sin dejar la prenda; un
`insert` directo choca; una recepción vieja se edita y se corrige; la marca ya no lo sugiere; la regla lee el alias desde una cuenta normal; sin
alias no hay candado. Tres mutaciones (sin el disparador, sin dueño en la regla, sin archivar) dejan 6, 1 y 3 casos en rojo. La suite del precio
del Taller arma su historia con el disparador apagado. En el navegador, en la hoja «¿Llegó algo sin aviso?», la lista de proveedores ya no trae
«CAYLA SAC» y el pie decía «Lo que manda el Taller u otra sede de CAYLA no entra por aquí: se recibe en Traslados». (Al traer `main` el 2026-12-08 ese pie se fue: Felipe pidió texto mínimo el 2026-12-07 y lo de otra sede, el Taller incluido, lo avisa `AvisoTrasladosEnCamino` cuando hay un traslado en camino.)

## SQL para producción

1. **El orden.**
   - Va después de `20261204175000` (ADR-0733), que se pega después de publicar la web.
   - Va después de `20261204205000` (ADR-0735), que ya está en producción, y enseguida de ella se pega `20261207234000` (ver abajo).
   - No pide web nueva: la 3a no cambia la web.
2. **Cinco partes**, que se pegan por separado y en orden. Cada una se puede pegar dos veces y lleva `lock_timeout = '3s'`; ninguna tiene políticas
   ni `drop trigger`.
   - PARTE 1: el libro del Taller, y el origen 'traslado' en el check de `costo_historial` (candado corto sobre `costo_historial`).
   - PARTE 2: las funciones y el disparador que separa el costo (candado corto sobre `variantes`). Van juntas para que el recálculo nuevo nunca corra
     sin el disparador.
   - PARTE 3: los reemplazos anclados. Si uno no encuentra su texto, la parte entera aborta y no deja nada a medias.
   - PARTE 4: el disparador de la caja que cruza (candado corto sobre `movimientos`).
   - PARTE 5: los permisos.
3. **Antes de pegar**, preguntar a producción si hay alguna compra recibida en el Taller o alguna venta en el Taller. El 2026-12-04 no había
   ninguna. Si aparece alguna, se revisa antes la decisión 11 o la 1.
4. **Si después se vuelve a pegar una migración anterior** que toca estas funciones, se vuelve a pegar esta entera, y después `20261207234000`.
5. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La integración con ADR-0735 (`20261207234000`).**
1. **El orden.**
   - Va después de la 3a, cuyo libro del Taller y funciones usa, y de `20261204205000` (ADR-0735), que ya está en producción. Se pega enseguida
     de la 3a, en la misma ventana: entre las dos, deshacer un cierre o una tanda del Taller devolvería un solo costo.
   - No pide web.
2. **Una sola parte.** Solo dos funciones (`create or replace`): sin tablas, sin políticas y sin `drop trigger`. Lleva `lock_timeout = '3s'`: si
   dice «lock timeout», se repite. Se puede pegar dos veces.
3. **Después de pegar**, la consulta de verificación de su cabecera devuelve `t | t | t`.
4. **Si después se vuelve a pegar** `20261204205000` o `20261105213000`, se vuelve a pegar esta: las dos dejan la puerta con un solo costo.
5. **Cómo se deshace:** volver a pegar `20261204205000` entera. Las filas de reversión que ya se escribieron se quedan: el libro solo agrega filas.
6. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La 3b (`20261204224000`).**
1. **El orden.**
   - Va después de la 3a: reescribe su disparador `fn_costo_cruza_al_entrar`.
   - No se pega sola: va con la actividad 4, en la misma ventana (la 3b primero, la 4 enseguida). Sin la 4, el consolidado y la renta del año
     cuentan el margen de lo que las tiendas no vendieron.
   - No hace falta publicar la web antes. Mientras ninguna tienda reciba una caja con precio no hay asientos ni columna nueva, y las cajas con
     precio nacen con la web de la actividad 2. Pero la web de hoy leería la columna «Venta interna» como una tienda más: la web de este PR tiene
     que estar publicada antes de que llegue la primera caja con precio.
2. **Una sola parte.** Dos cuentas, funciones nuevas, cuatro reemplazos anclados y tres disparadores de la foto del diario (`create or replace
   trigger`). Sin `alter` de tablas en uso, sin políticas y sin `drop trigger`. Lleva `lock_timeout = '3s'`: si dice «lock timeout», se repite. Se
   puede pegar dos veces. Si un reemplazo no encuentra su texto, todo aborta y no queda nada a medias.
3. **Si después se vuelve a pegar la 3a**, se vuelve a pegar esta: la 3a recrea entero el disparador y lo deja sin precio.
4. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La 3c (`20261205003000`).**
1. **El orden.**
   - Va después de la 3b: reescribe enteras `fn_costo_cruza_al_entrar` y `fn_asientos_venta_interna`, que la 3b escribió.
   - Su aviso «ya se resolvió como…» usa la traducción única de Dañadas, `fn_estado_danada_en_palabras` (`20261205145000`, de `main`), que ya
     está en producción y ya dice «Devuelta al Taller» (consultado el 2026-12-07). En local corre antes que ella: PL/pgSQL la busca al correr.
   - Puede ir en la misma ventana que la 3b y la 4, o después. Mientras no esté pegada, nadie puede devolver una falla, y nada más cambia.
   - No se pega sin la 3d (`20261207171000`, en la misma ventana): sin ella, la falla entra al stock del Taller como una prenda buena.
   - La web puede publicarse antes o después. Si se publica antes, Dañadas pregunta `fn_danadas_al_taller` y, sin la función, la lista sale sin el
     botón. Si la migración se pega antes, la web de hoy no conoce el botón y nadie la llama. La marca «Falla» de una caja se lee de su nota y no
     necesita la migración.
2. **Una sola parte.**
   - En `prendas_danadas`: una columna, la regla de estados con «devuelta_taller», otra regla y un índice único. Esto la bloquea un momento: el
     2026-12-04 tenía 39 filas, que la regla revisa en milisegundos.
   - Una tabla nueva, funciones y disparadores (`create or replace trigger`). Uno de ellos está en `transferencias`, así que también la bloquea un
     momento, igual que `transferencia_items` por la referencia de la columna nueva.
   - Sin políticas y sin `drop trigger`. Lleva `lock_timeout = '3s'`: si dice «lock timeout», se repite. Se puede pegar dos veces.
   - `pnpm migraciones:partes-sin-deadlock` y `scripts/migraciones/sin-drop-trigger.mjs` pasan.
3. **Antes de pegar**, preguntar a producción la regla `prendas_danadas_estado_check`. La migración la vuelve a crear con los siete estados que tenía
   el 2026-12-04, más «devuelta_taller». Ese día las filas solo estaban en «en_cuarentena» (34) y «se_arreglo» (5). Si producción sumó un estado
   después, hay que agregarlo a la lista. Si no, la regla se frena, la parte entera aborta y no queda nada a medias.
4. **Si después se vuelve a pegar la 3a o la 3b**, se vuelve a pegar esta. Lo mismo con las tres migraciones que recrean la regla de estados de
   `prendas_danadas` (`20260918070000`, `20261005140000` y `20261110173000`): la dejan sin «devuelta_taller», y si ya hay una prenda así, se
   frenan.
5. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**Las líneas del Balance (`20261205151000`, decisiones 29 y 30).**
1. **El orden.**
   - Va después de la 3c y antes de la actividad 4 (`20261205152000`), en la misma ventana. Reemplaza los cuerpos de `fn_bal_stock` y
     `fn_bal_transito` que deja la 3a.
   - No pide web: no cambia ninguna cifra.
2. **Una sola parte.** Dos funciones nuevas y dos reemplazos de cuerpo entero. Sin `alter` de tablas, sin políticas y sin `drop trigger`. Lleva
   `lock_timeout = '3s'`: si dice «lock timeout», se repite. Se puede pegar dos veces. Si un cuerpo no es el que dejó la 3a, aborta y no queda
   nada a medias. `pnpm migraciones:partes-sin-deadlock` y `scripts/migraciones/sin-drop-trigger.mjs` pasan.
3. **Si después se vuelve a pegar** una migración que parcha `fn_bal_stock` o `fn_bal_transito` por ancla (la 3a, `20261028212000`,
   `20261015115000`, `20261015053000` o `20260927160000`), se frena: no encuentra su texto. Primero se devuelven los dos cuerpos que dejó la 3a
   (la migración los trae, como texto viejo de cada reemplazo), después se pega la vieja y al final esta otra vez. La única que no se frena es
   `20260925170000`, que crea las dos funciones enteras: las devuelve a su primera versión sin avisar, y hay que volver a pegar en orden todo
   lo que vino después (eso ya pasaba antes de esta migración).
4. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La actividad 4 (`20261205152000`, decisiones 31 a 34).**
1. **El orden.**
   - Va después de las líneas del Balance (`20261205151000`), que lee, y de la 3b, cuyo bloque del estado de resultados reemplaza. Se pega en la
     misma ventana que la 3b, enseguida: sin la 4, el consolidado y la renta del año cuentan el margen de lo que las tiendas no vendieron.
   - La web de este PR tiene que estar publicada antes de que llegue la primera caja con precio, como en la 3b. Hasta esa caja el margen es cero y
     nada cambia a la vista. Con la web de hoy, el Balance mostraría la línea suelta, fuera de «Mercadería y telas», y «Lo que dejó cada sede» no
     sumaría lo de CAYLA.
2. **Una sola parte.**
   - Una tabla nueva (RLS encendido y sin políticas: solo la leen funciones `security definer`), funciones nuevas, un disparador (`create or
     replace trigger`), el relleno de lo que ya pasó y reemplazos anclados.
   - Sin `alter` de tablas en uso, sin políticas y sin `drop trigger`.
   - Crear el disparador y la llave toma un candado corto sobre `costo_historial`: una recepción espera ese momento. Lleva `lock_timeout = '3s'`:
     si dice «lock timeout», se repite.
   - Se puede pegar dos veces. Si un reemplazo no encuentra su texto, todo aborta y no queda nada a medias.
   - `pnpm migraciones:partes-sin-deadlock` y `scripts/migraciones/sin-drop-trigger.mjs` pasan.
3. **Si después se vuelve a pegar** una migración anterior que reemplaza el estado de resultados, el Balance o el patrimonio, se pega esta otra vez
   al final. La 3b no hace falta: aborta entera sin cambiar nada, porque su ancla ya no está.
4. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La 3d (`20261207171000`, decisiones 35 a 43).**
1. **El orden.**
   - Va después de la actividad 4 (`20261205152000`) y en la misma ventana que la 3c (`20261205003000`), que no se pega sin ella. Lee la caja de
     la falla que arma la 3c (`prendas_danadas.vuelta_item_id`).
   - Se pega antes de publicar la web de este PR, como la 3c. Mientras la web de hoy siga publicada, no llega ninguna falla: el botón «Devolver
     al Taller» es de esta web. Si la web se publica antes, la lista no aparece (la función no existe, PGRST202) y nada más cambia.
2. **Una sola parte.**
   - Una tabla nueva con dos disparadores (RLS encendido y sin políticas: solo la leen funciones `security definer`), funciones nuevas y tres
     disparadores nuevos en `movimientos`. Los normales, con `create or replace trigger`. El diferido no lo admite, así que se crea solo si no
     existe.
   - Sin `alter` de tablas en uso, sin políticas y sin `drop trigger`. Crear los disparadores toma un candado corto sobre `movimientos`: una
     venta espera ese momento. Lleva `lock_timeout = '3s'`: si dice «lock timeout», se repite.
   - No reescribe ninguna función que ya exista ni mueve stock. Se puede pegar dos veces.
   - `pnpm migraciones:partes-sin-deadlock` y `scripts/migraciones/sin-drop-trigger.mjs` pasan.
3. **Antes de pegar**, preguntar a producción si algún Taller tiene una sububicación. El 2026-12-04 ninguno tenía, ni cuarentena. Si apareció
   una «Cuarentena» en un Taller con stock adentro, la regla de la decisión 37 frena todo lo que la toque, hasta revisarla.
4. **Si después se vuelve a pegar la 3c**, esta no hace falta: no reescribe nada de la 3c.
5. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La 5a-1 (`20261208001000`, decisiones 45 a 48).**
1. **El orden.**
   - Va después de la 3a (reemplaza texto de `cerrar_produccion` que la 3a dejó) y de la 3d. Puede ir en la misma ventana.
   - La web puede publicarse antes o después: sin la migración, la hoja no encuentra la lectura y queda con el freno de la tela de siempre.
2. **Una sola parte.** Una tabla nueva (RLS encendido y sin políticas: solo la leen funciones `security definer`) con su disparador (`create or
   replace trigger`), funciones nuevas y tres reemplazos anclados (`fn_produccion_exigir_tela`, `cerrar_produccion` y `revertir_produccion`). Sin
   `alter` de tablas en uso, sin políticas y sin `drop trigger`. La llave a `producciones` toma un candado corto sobre esa tabla. Lleva
   `lock_timeout = '3s'`: si dice «lock timeout», se repite. Se puede pegar dos veces; si un ancla no aparece una sola vez, aborta entera.
3. **Después de pegar**, la consulta de verificación de su cabecera devuelve `t | t | t | t`.
4. **Si después se vuelve a pegar** una migración que recrea entera `cerrar_produccion`, `revertir_produccion` o `fn_produccion_exigir_tela`, se
   vuelve a pegar esta.
5. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La 5a-2 (`20261208140000`, decisiones 49 a 51).**
1. **El orden.** Va después de la 5a-1 (usa su tabla y reemplaza su texto en `revertir_produccion`), en la misma ventana. La web puede ir antes o
   después: sin la migración, la página no ofrece «Completar el costo» y Estados financieros no separa la línea.
2. **Una sola parte.** Una fila nueva en `cuentas` (la 6919; si ya está, no hace nada), dos disparadores de la foto del diario (`create or replace
   trigger`): en la tabla de la 5a-1 y en `producciones`, este solo si cambia el Taller o el número de una orden, lo único que el diario lee de
   ella (con cada avance, un «Terminé» de una orden de otro mes vencería ese mes sin que su diario cambie); funciones nuevas y dos reemplazos
   anclados (`fn_asientos`, `revertir_produccion`). Sin `alter` de tablas en uso, sin políticas y sin
   `drop trigger`. Lleva `lock_timeout = '3s'`: si dice «lock timeout», se repite. Se puede pegar dos veces.
3. **Después de pegar**, la consulta de verificación de su cabecera devuelve `t | t | t`.
4. **Si después se vuelve a pegar** una migración que recrea entera `fn_asientos` o `revertir_produccion`, se vuelve a pegar esta (y la 5a-1 antes).
5. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

**La actividad 6 (`20261208173000`, decisiones 55 y 56).**
1. **El orden.** Va después de la actividad 1 (`20261204154000`, que crea `taller_parametros` y le pone el alias por su nombre); sin ella, la
   función no se crea y no se aplica nada. Con la web antes o después da lo mismo: la web solo cambia dos frases.
2. **Antes de pegar**, avisar a las tiendas: desde ese momento, lo que hace el Taller ya no se recibe ni se da de alta con «CAYLA SAC»: llega
   por Traslados, desde el almacén del Taller. Y que el Taller lo mande así: con la 5b, un toque por paso y su traslado.
3. **Una sola parte.** Una función, un disparador nuevo en `lotes` (`create or replace trigger`) y `activo = false` en una fila de `proveedores`.
   Sin `alter` de tablas en uso, sin políticas y sin `drop trigger`. Lleva `lock_timeout = '3s'`: si dice «lock timeout», se repite. Se puede
   pegar dos veces.
4. **Después de pegar**, la consulta de verificación de su cabecera devuelve `t | t | t`.
5. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

