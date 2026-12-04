# ADR-0734 — Dos costos: lo que está en el Taller vale lo que le costaron sus órdenes, y lo que está en una tienda, su costo de tienda

- **Fecha:** 2026-12-04 · **Estado:** **«Dos costos», elegido por Felipe (2026-12-04), para la actividad 3 de la opción A (ADR-0733). La parte 3a
  (los dos costos) está construida y probada en local: migración `20261204202000_dos_costos_taller_y_tienda.sql` y prueba `pnpm pruebas:dos-costos`.
  Su SQL no está pegado en producción. Va con las migraciones de las 9 actividades, al final y en orden, y después de integrar el PR #2098 (ver
  «Choque con el PR #2098»). La parte 3b (el ingreso del Taller y «Devolver al Taller») se suma a este ADR.**
- **Números reservados (ADR-0381):** ADR-0734 y la migración `20261204202000` (`pnpm reservar`, rama `claude/business-units-empresa-40d327`).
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

## Lo que no hace

- No pone precio ni ingreso del Taller: una caja pasa entre los dos costos a su costo, sin precio. Eso es la 3b.
- No cambia el costo con que se vende: las ventas siguen leyendo `variantes.costo` (decisión 1).
- No cambia lo que ya pasó. Antes de la primera fila del Taller, `fn_costo_en_al` da el costo único de entonces, y los meses cerrados quedan iguales.
- No toca la web. Existencias y el balance cambian sus números solos.
- La pestaña «Costo» de la prenda no muestra el costo del Taller, y llama «compra» a una fila 'traslado' (`apps/web/lib/costo-prenda-reglas.ts`,
  backlog).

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
