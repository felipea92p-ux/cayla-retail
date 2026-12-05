# ADR-0734 — Dos costos: lo que está en el Taller vale lo que le costaron sus órdenes, y lo que está en una tienda, su costo de tienda

- **Fecha:** 2026-12-04 · **Estado:** **«Dos costos», elegido por Felipe (2026-12-04), para la actividad 3 de la opción A (ADR-0733). La parte 3a
  (los dos costos) está construida y probada en local: migración `20261204202000_dos_costos_taller_y_tienda.sql` y prueba `pnpm pruebas:dos-costos`.
  La parte 3b (la venta interna: el ingreso del Taller cuando una tienda recibe) también: migración `20261204224000_venta_interna_del_taller.sql`
  y prueba `pnpm pruebas:venta-interna-taller`. Ninguna está pegada en producción. Van con las migraciones de las 9 actividades, al final y en
  orden, después de integrar el PR #2098 (ver «Choque con el PR #2098»). La 3b no se pega sola: va con la actividad 4, en la misma ventana (ver
  «Lo que no hace la 3b»). La parte 3c
  («Devolver al Taller») se suma a este ADR.**
- **Números reservados (ADR-0381):** ADR-0734 y las migraciones `20261204202000` y `20261204224000` (`pnpm reservar`, rama
  `claude/business-units-empresa-40d327`).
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
- **«Devolver al Taller»**, para una falla que la tienda devuelve. Lo construye la 3b.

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

**5. Revertir un cierre devuelve el costo del Taller.**
- DECIDÍ: `fn_revertir_costo_del_cierre`, reescrita.
  - Devuelve el costo del Taller a lo que era antes de ese cierre, si nada más entró ahí después y si el costo es el que dejó el cierre. Si no, frena
    con las pistas de siempre: `revertir_costo_mezclado` y `revertir_costo_desalineado`.
  - El de tienda sigue la regla de la entrada.
  - Un cierre de antes de los dos costos (sin fila del Taller) se revierte como siempre, con el costo único. Antes de devolver el costo de tienda,
    abre cada Taller en el costo de antes del cierre: si no, el disparador de la decisión 3 congelaría en el Taller el costo que se está deshaciendo.
- DESCARTÉ: no dejar revertir los cierres de antes de pegar. Las órdenes ya cerradas en producción se quedarían sin reversa.
- SE ROMPE SI: se pegan esta migración y la del PR #2098 sin integrarlas. Las dos reescriben la reversión del cierre, y la que se pegue última
  borra la otra: o la reversión vuelve al costo único, o deshacer una tanda deja de devolver el costo. Por eso se integran antes de pegar.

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

## Estados imposibles que cierra la base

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

## Lo que no hace

- No pone precio ni ingreso del Taller: una caja pasa entre los dos costos a su costo, sin precio. Eso es la 3b.
- No cambia el costo con que se vende: las ventas siguen leyendo `variantes.costo` (decisión 1).
- No cambia lo que ya pasó. Antes de la primera fila del Taller, `fn_costo_en_al` da el costo único de entonces, y los meses cerrados quedan iguales.
- No toca la web. Existencias y el balance cambian sus números solos.
- La pestaña «Costo» de la prenda no muestra el costo del Taller, y llama «compra» a una fila 'traslado' (`apps/web/lib/costo-prenda-reglas.ts`,
  backlog).

## Lo que no hace la 3b

- **No quita del consolidado el margen de lo que las tiendas todavía no venden.** Es la actividad 4, que se construye sobre la 3b y se pega con
  ella. Sin la 4, CAYLA gana de más ese margen. En la base local, una caja de 4 blusas a S/ 32, que al Taller le costaron S/ 21.50, subió la utilidad de diciembre de CAYLA en
  S/ 42 (128 − 86) sin que ninguna tienda vendiera una. La renta del año (`apps/web/lib/renta-anual.ts`) lee el consolidado: pegada sin la
  actividad 4, contaría ese margen como ganancia.
- **No revierte la venta cuando una tienda le devuelve prendas al Taller.** La caja de vuelta no lleva precio y cruza al costo de tienda, como en
  la 3a. El margen del viaje completo sale bien: el Taller la recibe a lo que la tienda pagó y, si la vuelve a mandar, gana cero con ella. Pero su
  venta y su costo cuentan el viaje dos veces. Lo arreglan la 3c («Devolver al Taller», por falla) y la actividad 7 (devolver lo que no se vende).
- **No cambia lo que ya pasó.** Solo una caja con precio (actividad 2) genera asientos, y esas recién existen al pegar.
- **No muestra al Taller como un negocio completo** (decisión 20): actividad 8.

## Choque con el PR #2098 (ADR-0735)

El PR #2098 (abierto, sin fusionar el 2026-12-04) también reescribe cómo se devuelve un costo:

- Crea `fn_revertir_costo_de_entrada`, que responde 'revertido', 'sin_fila', 'mezclado' o 'desalineado', y hace que `fn_revertir_costo_del_cierre`
  le delegue.
- Con su migración `20261204205000`, deshacer una tanda de «Llevar al stock» (`corregir_salida`) devuelve el costo por el libro.
- Su candado del CI, `pnpm migraciones:costo-solo-por-sus-puertas`, solo deja escribir `variantes.costo` a cinco funciones, y
  `fn_revertir_costo_del_cierre` no es una de ellas.

Esta rama se fusiona después, así que la integración se hace aquí:

1. Traer main con el #2098.
2. Reservar una versión de migración posterior a `20261204205000`, mover ahí esta migración y renombrar con ella `_deshacer_20261204202000.mjs` y
   sus imports.
3. Pasar la regla de dos costos a `fn_revertir_costo_de_entrada`, con las mismas cuatro respuestas, una rama para la fila del Taller y otra para la
   apertura de los cierres de antes. `fn_revertir_costo_del_cierre` queda como su delegado, sin escribir `variantes.costo`.
4. Hacer que deshacer una tanda devuelva el costo del Taller.
5. Agregar a ADR-0067 su actualización por este ADR, después de la de ADR-0735.

Si el #2098 se cierra sin fusionar, el paso 5 se hace igual antes de abrir el PR de esta rama.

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

## SQL para producción

1. **El orden.**
   - Va después de `20261204175000` (ADR-0733), que se pega después de publicar la web.
   - Va después de integrar el #2098 (ver arriba).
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
4. **Si después se vuelve a pegar una migración anterior** que toca estas funciones, se vuelve a pegar esta entera.
5. **Después de pegar:** `pnpm datos:generar:produccion` y `pnpm datos:comparar`.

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
