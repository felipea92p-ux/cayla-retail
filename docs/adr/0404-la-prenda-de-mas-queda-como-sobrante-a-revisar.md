# ADR-0404 · La prenda de más de un traslado queda como sobrante a revisar, fuera del stock

- **Fecha:** 2026-10-14 · **Estado:** construido y verificado en local (suite de base con control, vitest completo, la pantalla en un
  Chrome sin cabeza en escritorio, 375 px y oscuro, la guía interactiva recorrida y un ataque de concurrencia). **Las dos migraciones
  están en producción** desde el 2026-10-14 (con el OK de Felipe), verificadas por md5. Rama `claude/traslado-sobrante-5c56e1`, PR #1076.
- **Decisión de Felipe (2026-10-14):** «que la prenda de más entre como sobrante a revisar». Al preguntarle: tres salidas para la
  revisión, y mientras espera, la prenda queda **fuera del stock** (no se vende).
- **Cambia:** ADR-0173 (el cierre con diferencia metía al stock todo lo contado, D-129). **Complementa:** ADR-0356 y ADR-0401 (`/chaos` de
  Inventario: la «prenda de más» era el único hallazgo de gravedad 1 que quedaba, INV-08), ADR-0161 (permisos por módulo), ADR-0284 (guía
  de foco), ADR-0389 (guías interactivas).

## El problema

Lima envía 2 blusas a Trujillo y Trujillo cuenta 3 (o encuentra en la caja una prenda que no venía). Al cerrar el traslado con la
diferencia, las 3 entraban al stock de Trujillo y Lima seguía con su número: aparecía una prenda que no salió de ninguna sede. Además
se podía vender antes de que nadie supiera de dónde vino. En producción no había pasado nunca (4 traslados al 2026-10-14), pero
`/chaos` lo dejó como estado imposible (INV-08).

## La decisión

**Al cerrar con diferencia** (`cerrar_traslado_con_diferencia`), de cada prenda entra al stock hasta lo **enviado**. Lo contado de más
(y una prenda que no venía en la caja, entera) queda en `retail.traslado_sobrantes` como **por revisar**: no suma a Existencias ni se
puede cobrar. Lo que faltó (de menos) sigue igual: se da por perdido.

**La revisión** (`resolver_sobrante_traslado(sobrante, decisión, nota)`), de a una prenda, en el pase del traslado:

| Decisión | Qué pasa con el stock | Cómo lo leen los reportes |
|---|---|---|
| Salió de [origen] sin anotarse | Sale del origen (donde la tenga libre, primero su lugar de envío; nunca de la cuarentena) y entra al destino | Dos movimientos del traslado (`traslado_salida` / `traslado_entrada`): Movimientos los muestra con el número del traslado y Pérdidas no ve ni pérdida ni aparición, porque la prenda viajó |
| No sé de dónde salió | Entra al **almacén** del destino como «Encontré prendas», por `registrar_movimiento` (la única puerta de ese motivo: solo suma, pide nota) | Pérdidas: «apareció, a mano», igual que Ajustar |
| Me equivoqué al contar | Nada | Nada |

Pide una nota (5 a 200 letras) y quién lo decide (el combo Responsable, ADR-0162). Si el origen no tiene la prenda libre en el
sistema, «salió de allá» se rechaza y dice que se elija «No sé de dónde salió». Pedir dos veces lo mismo devuelve lo mismo
(`ya_registrado`); otra decisión sobre una ya revisada se rechaza diciendo qué se decidió. Dos personas a la vez: la segunda espera
a la primera y recibe «ya se revisó».

**Quién revisa:** el mismo permiso que cierra la diferencia (`fn_puede_ajustar_inventario`: un líder, o quien tiene Existencias,
Conteos o Traslados, ADR-0161), en la sede que recibió. La sede que envió lo ve («Llegó de más · la revisa TRU») pero no decide.

**En la pantalla:** el pase dice «Llegó de más · revísala», queda en *Te llegan* con su botón «Revisar lo que sobró» y suma al
número del menú; al reverso, la sección «Llegó de más» (`components/traslados-pases/SobrantesPase.tsx`) con la guía de foco. Antes de
cerrar, la consecuencia ya no dice que lo de más «también entra»: dice que queda por revisar, sin entrar al stock.

## Lo que cambia en la base

- `20261014175000` (parte 1): la tabla `traslado_sobrantes`, con un candado que hace imposible una decisión sin los movimientos que la
  cumplen (o con movimientos que no le tocan). RLS encendido sin políticas: solo la tocan funciones `security definer`.
- `20261014180000` (parte 2): los dos movimientos de «salió del origen» viven en una función interna (`fn_sobrante_viaja`), aparte de
  la revisión: una función que escribe «Encontré prendas» no puede tener su propio `insert into movimientos` (lo vigila
  `pruebas:cierre-carga-inicial`). El cierre nuevo (reemplazo entero con candado de md5: si alguien cambió la función, se detiene sin tocar
  nada), la revisión, las lecturas `fn_sobrantes_de_traslado` y `fn_sobrantes_por_revisar`, y un reemplazo anclado en
  `fn_perdidas_de_traslados` para que lo enviado cuente la salida de una prenda que no venía en la caja.
- INV-08 de `/chaos` pasa a vigilar que **lo que entra por un traslado salió por él** (contar de más ya no es una violación).

## Descarté

- **Que salga sola del origen** (la otra opción que se le mostró a Felipe): da por cierto lo que muchas veces es un error de conteo.
- **Que entre al stock y la revisión solo corrija:** el stock queda inflado mientras nadie revisa, y se puede vender una prenda que
  después resulta no ser de esa sede.
- **Una sububicación «por revisar» (como la cuarentena de las dañadas):** más piezas para el mismo resultado; la prenda está físicamente
  en la tienda, pero para el sistema no existe hasta revisarla, y eso alcanza.
- **Agregar la prenda a la línea del envío al decir «salió del origen»:** reescribía lo que dice la guía impresa y disparaba «Para
  enviar» (`trg_para_enviar_al_salir`). Basta con enlazar los movimientos.

## Se rompe si

- Un conteo de la sede que recibió encuentra la prenda antes de que se revise: la registra como hallazgo y, si después se revisa como
  «salió del origen», entraría dos veces. Es raro (el pase lo pide primero, con número en el menú); si pasa, la revisión correcta es
  «Me equivoqué al contar».
- Alguien vuelve a pegar una versión vieja de `cerrar_traslado_con_diferencia`: lo de más volvería a entrar al stock. Lo vigila
  `pruebas:traslado-sobrantes` (con control) y la INV-08.

## Cómo se pega en producción

Dos partes, en orden, cada una sola: `20261014175000` (crea una tabla nueva, ninguna en uso) y después `20261014180000` (solo
funciones). Sin políticas ni `drop trigger`. Antes: comprobar que `cerrar_traslado_con_diferencia` y `fn_perdidas_de_traslados` siguen
con el md5 del 2026-10-14 (`96c5a2…` y `6d7973…`, iguales en local y producción ese día). **Se pegan ANTES de fusionar la web:** la
web nueva pide `fn_sobrantes_de_traslado` y `fn_sobrantes_por_revisar` (si faltan, el pase se abre igual, sin la sección), y la web de
hoy funciona igual con la base nueva. Después: el volcado de `docs/datos/generado/` (tabla nueva) y su pájaro.

## Actualización (2026-12-05) — «Salió del origen» también descuenta de la fila sin lugar (el Taller)

**El problema.** La búsqueda de «donde la tenga libre» unía `stock` con `sububicaciones` con un `join` que deja fuera la fila sin
lugar, y una sede sin piso ni almacén guarda todo su stock justo ahí: el Taller (en producción, el 2026-12-05: 139 prendas en 32 filas
sin lugar y ninguna sububicación; las tiendas tienen todo su stock con lugar). De esa fila sale su caja: `iniciar_traslado` envía desde
`fn_sububicacion_por_defecto(origen, 'traslado_salida')`, que en el Taller es nulo. Una caja del Taller que llegara con una prenda de
más no se podía revisar como «Salió del Taller»: se rechazaba («Taller no tiene esa prenda libre…») aunque la tuviera, y solo quedaba
«No sé de dónde salió», que deja al Taller contando una prenda que ya no está y la muestra en Pérdidas como aparecida. No había pasado:
`traslado_sobrantes` tenía 0 filas ese día.

**El arreglo** (`20261205144000`, un reemplazo anclado de ese tramo, sin recrear la función):

1. `left join` y `sb.tipo is distinct from 'cuarentena'`: la fila sin lugar entra; la cuarentena sigue fuera.
2. El lugar de envío se compara con `is not distinct from`. En el Taller ese lugar ES la fila sin lugar; con `=` la comparación da
   nulo, y un nulo va primero en un orden descendente: en Lima la fila sin lugar le habría ganado al almacén.
3. «La tiene» lo dice una bandera (`v_la_tiene`), no `v_sub_origen is null`: en la fila sin lugar, nulo es la respuesta correcta y no
   «no la encontré».

`fn_sobrante_viaja` y `fn_aplicar_movimiento` ya aceptaban la fila sin lugar (comparan con `is not distinct from`, y `stock` la hace
única con `nulls not distinct`): no cambian. El candado de ADR-0190 (bloquear el stock antes de buscar) tampoco: dos revisiones a la
vez sobre la última prenda libre del Taller, ensayadas con dos sesiones y COMMIT reales, terminan con la segunda esperando a la primera
y recibiendo `sobrante_origen_sin_stock`; el stock nunca quedó negativo. Las otras cuatro funciones vivas que unen `stock` con
`sububicaciones` sin `left` (las tres del piso y la de la cuarentena en `fn_fusion_productos_plan`) preguntan por un tipo de lugar que
la fila sin lugar no es: están bien así.

```
DECIDÍ: que «Salió del origen» busque también en la fila sin lugar, primero el lugar de envío del origen
  (en el Taller, esa fila) y nunca la cuarentena.
DESCARTÉ: darle al Taller un almacén y mudar allá sus 139 prendas, porque es una migración de datos en
  producción que toca Producción, Recibir y Traslados a la vez, y lo que entra por Producción volvería a
  caer en la fila sin lugar; el motor de stock ya trata esa fila como una más.
SE ROMPE SI: un sobrante de 2 prendas encuentra al origen con 1 en la fila sin lugar y 1 en un lugar:
  ninguna fila sola alcanza y se rechaza, igual que antes con dos lugares. Hoy el Taller no tiene lugares;
  repartir la salida entre filas es otro cambio.
```

**La vigila** `pruebas:traslado-sobrante-sin-lugar`, que prueba la función viva (no re-pega la migración del 2026-10-14, como hace
`pruebas:traslado-sobrantes`), con control: sin el arreglo, el caso del Taller se rechaza.

**Cómo se pega:** una sola parte (una función; ninguna tabla ni política), re-ejecutable: si el tramo nuevo ya está, no hace nada; si
el tramo viejo no aparece exactamente una vez, se detiene sin tocar nada. Antes, `md5(prosrc)` de
`resolver_sobrante_traslado(uuid,text,text)` debe dar `ed69ca62…` (producción el 2026-12-05); después, `f6b56c76…`, o `e97299db…` si
ya se pegó el parche de ADR-0734 tal como estaba ese día, que cambia otro tramo de la misma función (los dos órdenes dan lo mismo). Sin
volcado de `docs/datos/generado/`: la firma no cambia. El camino de vuelta va en la sección «SQL para producción» del PR.

**En producción desde el 2026-12-05, 09:52 (Lima)**, por el conector de Supabase (registro `20261205145236`), con la sonda y un ensayo
previos; verificada por huella: `f6b56c76…`, con el mismo dueño, `security definer`, `search_path` y permisos.
