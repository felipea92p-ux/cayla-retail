# ADR-0786 — Las lecturas pesadas hacen fila

- **Fecha:** 2026-12-30 · **Estado:** construido y probado en local en la rama `claude/consultas-eficientes`. La migración
  `20261230230000_las_lecturas_pesadas_hacen_fila.sql` **está en producción desde el 2027-01-02** (pegada a las 03:13 de Lima, con las tiendas
  cerradas), la web se publicó a las 03:33 y **el cupo está encendido desde las 03:42** de ese día. Falta el pool de la API en 15 (paso 1) y
  la prueba con tres computadoras (paso 5).
  Número reservado con `pnpm reservar adr`.
- **Pidió:** Felipe, después de la caída del 2026-12-30: que no vuelva a pasar, que tres computadoras puedan abrir el Balance a la vez, y antes de
  arreglar, estudiar cómo lo resuelven las empresas que mueven millones de consultas. Aprobó empezar por esta etapa.
- **Es la etapa 1 de cinco («el cinturón»):** protege, no acelera. La que acelera es la etapa 2 (Finanzas lee lo ya calculado).
- **Sigue a:** ADR-0450 (la base se cae sin llevarse al ERP), ADR-0633 (la foto del diario), ADR-0661, ADR-0761, ADR-0769, ADR-0774 y ADR-0777
  (Finanzas bajo el tope de 8 s), ADR-0767 (consultas por pantalla), ADR-0758 (sondeos y refresco por catálogo).
- **Cambia:** de ADR-0758, que el refresco por catálogo ya no rehace las pantallas de Finanzas; de ADR-0767, que el cliente de Supabase del servidor
  ya no se crea nunca sin `fetch` propio.

## El problema

El 2026-12-30, de 15:31 a 15:42, la base de producción dejó de responder: las cajas no podían cobrar ni entrar. Volvió al reiniciarla.

1. **Cada pantalla de Finanzas rehace la contabilidad del mes.** El libro diario no se guarda: `fn_asientos` lo genera al leer (ADR-0198). La foto
   de ADR-0633 solo cubre los meses terminados; el mes en curso se arma entero cada vez, y una pantalla lo arma entre 2 y 5 veces mientras lanza de
   13 a 30 lecturas a la vez.
2. **Nada ponía fila.** La API deja entrar 40 consultas a la vez en una máquina de 2 núcleos. Unas nueve aperturas en dos minutos y medio dejaron
   más de 150 lecturas pesadas compitiendo: ninguna terminaba antes del corte de 8 s, se perdía lo trabajado y la pantalla volvía a pedir.
3. **La memoria no se devuelve.** Cada conexión que pasa por Finanzas retiene decenas de MB mientras vive (medido: unos 60 MB en producción, hasta
   120 en la prueba de carga), y eran 40.
4. **Había multiplicadores.** «Te toca» pedía unas 22 lecturas en cada cambio de ruta dentro de Finanzas; `PreciosEnVivo` rehacía la pantalla
   abierta con cada cambio del catálogo; y a esa hora se recibía mercadería, que vence las fotos del diario de todos los meses.
5. **Nadie había probado varias a la vez.** Cada lectura, sola, pasaba sus pruebas y tardaba entre 0,5 y 2,4 s. Las siete rondas anteriores
   (ADR-0761 a ADR-0777) abarataron una función o una pantalla; ninguna limitó cuántas corren a la vez entre peticiones.

Que la base se trabó por falta de memoria es lo más probable; no quedó registro que lo confirme.

## La decisión

**DECIDÍ**

- **Un cupo dentro de la base.** `retail.fn_cupo_de_lectura_pesada()` y la tabla de una fila `retail.cupo_de_lecturas` (`activo`, `a_la_vez` 2,
  `en_fila` 4, `por_cuenta` 2, `espera_ms` 4000). Es el único punto por el que pasan todas las lecturas, venga de la instancia de Vercel que venga,
  y queda detrás del permiso de cada función. Con candados de aviso de transacción: corren `a_la_vez`; hasta `en_fila` esperan su turno en orden
  hasta `espera_ms`; cada cuenta ocupa a lo más `por_cuenta` lugares (así dos pestañas de la misma cuenta no se llevan la fila); la que no cabe se
  va en el acto con `PT429` (HTTP 429).
- **Solo las lecturas de una cuenta hacen fila.** El cupo rige en la transacción de solo lectura de una cuenta de la API. Cobrar, cerrar un periodo,
  un cron o la llave de servicio no esperan nunca detrás de un reporte.
- **Dónde se pide turno:** en las dos bases compartidas, `fn_asientos` (el diario en vivo) y `fn_dinero_libro_armar` (el libro del dinero), y al
  entrar en `fn_resumen_finanzas_partes` (atrapa los errores de cada parte: sin esto se tragaba el rechazo), `fn_costo_estimado_resumen` y
  `fn_finanzas_confianza` (pesan solas y no pasan por las bases). La regla: pide turno toda lectura que arma el diario o el libro del dinero, y toda
  la que sola pase de unos 300 ms con el volumen de producción. Leer la foto de un mes terminado no pide turno: es barato.
- **La web no insiste.** En el cliente de Supabase del servidor, por petición, una lectura rechazada espera en una fila y se vuelve a pedir en orden,
  probando de a una (`lib/lectura-ocupada.ts`). La web no lleva lista de funciones pesadas: la base decide y la web obedece. Ningún pedido a la base
  espera más de 20 s (servidor y navegador). Si la lectura no entra en su plazo, el panel dice «Finanzas está ocupada. Reintenta en un momento.»,
  nunca un cero. Un rechazo no va a Sentry.
- **Dos multiplicadores menos.** «Te toca» se pide al abrir Finanzas, al cambiar de sede, tras guardar y al volver a la pestaña después de 5
  minutos; no en cada cambio de ruta. `PreciosEnVivo` no rehace las pantallas bajo `/finanzas`; al salir de Finanzas hace un solo refresco si el
  catálogo cambió.
- **La tormenta es la vara.** `scripts/carga/tormenta.mjs` reproduce la caída contra una base con los límites de producción y mide, mientras tanto,
  una lectura liviana y una venta de control. Es la prueba que primero falla.
- **Nace apagado, con freno de mano.** Se enciende con un `update`. Con `a_la_vez = 0` pausa toda lectura pesada sin publicar nada
  (`docs/datos/08-OPERACION.md` §6.4).
- **El tope de consultas a la vez por petición (ADR-0767) queda medido y sigue apagado.** En la tormenta, con `CONSULTAS_A_LA_VEZ=4` la caja no
  espera conexión mientras tres computadoras abren Finanzas. Encenderlo es de Felipe, con el experimento de ADR-0767: a cambio, cada pantalla del
  ERP manda sus consultas de a cuatro (abajo, lo que costó en local).

**DESCARTÉ**

- **Guardar los asientos al contabilizar** (como SAP u Odoo). Toca todas las funciones que escriben ventas, compras y caja, y contradice ADR-0198.
  La etapa 2 extiende la foto, que da el mismo efecto de lectura sin tocar cómo se registra una venta.
- **La puerta `db_pre_request` de PostgREST.** Corre antes de todos los pedidos, incluida la caja: un error ahí tumba lo que se quiere proteger.
- **Candados de sesión, o esperar sin tope.** Uno de sesión se queda pegado con el pool; quien espera sin tope ocupa una conexión y reproduce la
  caída.
- **Una lista de funciones pesadas en la web.** Dos listas que mantener; la base ya sabe cuál es pesada.
- **`a_la_vez = 1`.** Medido: a la mitad de ritmo, 15 lecturas de 172 no entraron en su plazo.
- **Un pool más grande.** Medido con 20 conexiones: las lecturas livianas tardaron más, no menos, y la memoria retenida crece con cada conexión.
- **Subir el corte de 8 s, o subir de máquina ahora.** Lo primero deja acumular más trabajo; lo segundo se paga cada mes y no quita la causa.
- **Encender el tope por petición de fábrica, en el código.** ADR-0767 lo descartó y pide medir dos días en producción antes y después. La
  tormenta mide la base; no mide cuánto más tarda cada pantalla del ERP en producción, y en local el tramo de base de varias creció.
- **Poner turno ya a las 18 lecturas que arman el libro del dinero por otro camino** (`fn_conciliacion_cuentas`, `fn_cuentas_dinero_saldos`,
  `fn_compradores`…). Varias son de Compras, cuyas pantallas todavía no saben decir «ocupada». Van en la etapa 3, medidas.

**SE ROMPE SI**

- Una lectura pesada nueva no pide turno, o envuelve en `when others` un camino con turno sin pedirlo al entrar. La prueba trae un vigía para lo
  segundo y fija la lista de puntos.
- Alguien toma el cupo con un candado de sesión o con uno que espera sin `lock_timeout`.
- Las claves de los candados (`720101`, `720102`, `720110 + n`, en la forma de dos enteros) chocan con las de la otra aplicación que comparte la
  base.
- Una función que hoy lee pasa a escribir (volátil): deja de hacer fila sin avisar.
- Se enciende el cupo antes de publicar la web: los rechazos se verían como errores genéricos.
- Se achica el pool de la API sin encender el cupo: medido, con 10 conexiones y sin cupo las lecturas livianas esperaron hasta 6,8 s.

## Cómo se probó

- **`pnpm pruebas:cupo-de-lecturas-pesadas`** (90 comprobaciones, con varias sesiones a la vez): apagado no toma candados; dos corren y la tercera
  de otra cuenta espera y entra en orden; la tercera de la misma cuenta se rechaza en 3 ms; fila llena, rechazo en 4 ms; espera vencida a su hora;
  en pausa rechaza siempre; escritura, llave de servicio y editor SQL no hacen fila; una transacción toma un solo lugar; tras un error no queda
  candado; cada función da lo mismo, byte por byte, con el cupo encendido que apagado. **El control:** con el cuerpo anterior de `fn_asientos`, 26
  de 82 comprobaciones salen rojas.
- **Con PostgREST de verdad (local):** una función estable llamada por POST corre en solo lectura, y el rechazo llega como HTTP 429 con
  `"code":"PT429"` y el motivo en `details`.
- **La web:** `lib/lectura-ocupada.test.ts` (76), las del `fetch` por petición con Next y React de verdad, las de «Te toca» (49) y las del refresco
  por catálogo (30). Los cambios a propósito en la lógica ponen en rojo alguna prueba.
- **En el navegador, contra la base local,** en tres estados. Apagado y encendido: todo carga, y tres pestañas a la vez también; «Te toca» se pide
  1 vez en Resumen → Ganancias → Balance → Flujo → Patrimonio (antes, 5). En pausa: cada pantalla dice la frase una sola vez, en la pieza de
  siempre, y a 375 px no desborda.
- **La tormenta,** en una base aparte con 2 núcleos, 4 GB y volumen calibrado contra los tiempos de producción. Una corrida por combinación.

  El guion del 30 de diciembre, dos vueltas:

  | Sin cupo, pool 40 | Con cupo, pool 15 | Con cupo, pool 10 |
  |---|---|---|
  | **Rojo:** Postgres cae por memoria (99,5 %), 27 lecturas cortadas, 22 controles fallidos | **Verde:** 332 de 332 lecturas, memoria 52 %, control liviano p95 12 ms | **Verde:** 332 de 332, memoria 38 %, p95 7 ms |

  Tres computadoras en las mismas pantallas. Sin cupo y con el pool en 40, **rojo:** 54 de 153 lecturas cortadas a los 8 s. Con cupo entran las
  180 de 180 en todas las corridas y ninguna pierde su plazo; cambia cuánto espera lo demás mientras tanto. El límite del control liviano es 500 ms
  de p95 y 2 s de máximo:

  | Con cupo | Sin tope por petición | Tope 6 | Tope 4 |
  |---|---|---|---|
  | Pool 15, lectura liviana de control (p95 y máximo) | **Rojo:** 566 ms y 1,6 s | Verde: 296 ms y 889 ms | **Verde: 61 ms y 280 ms** |
  | Pool 15, venta de control (p95 y máximo) | 479 ms y 1,2 s | 845 ms y 864 ms | 144 ms y 158 ms |
  | Pool 10, lectura liviana de control (p95 y máximo) | **Rojo:** 910 ms y 2,3 s | Verde: 338 ms y 867 ms | Verde: 181 ms y 527 ms |
  | Las lecturas livianas de la propia pantalla de Finanzas, pool 15 (p95) | 1,1 s | 2,5 s | 2,9 s |
  | La pantalla completa más lenta, pool 15 | 12,5 s | 13,1 s | 12,9 s |
  | Memoria más alta, pool 15 y pool 10 | 48 % y 35 % | 50 % y 34 % | 48 % y 36 % |

  El tope no acorta ni alarga la pantalla de Finanzas: mueve la espera de la caja a las lecturas livianas de quien pidió el reporte.
- **El tope en el ERP local** (`CONSULTAS_A_LA_VEZ=4`, `next dev`, una medición por pantalla, segunda visita): Inicio, Vender, Caja, Productos,
  Recibir, Compras, Cambios, Devoluciones, Análisis y el Resumen de Finanzas pasaron de lanzar entre 9 y 28 consultas a la vez a 4. La pantalla
  completa tardó entre 4 % menos y 10 % más (de 846–1 284 ms a 886–1 238 ms). El tramo de base creció en siete de las diez, entre 11 y 102 ms
  (Inicio de 156 a 233 ms; el Resumen de 432 a 534 ms), y en las otras tres no cambió. No está medido en producción.

## Lo que no resuelve

- **No acelera.** Con tres personas en Finanzas a la vez, las pantallas se llenan por turno (hasta 13 s la lectura más lenta en la tormenta). Es la
  etapa 2.
- **Sin el tope por petición, la caja espera un poco mientras tres computadoras abren Finanzas** (venta de control: p95 479 ms, máximo 1,2 s; en
  un rato normal, unos 100 ms). Ejecutar la lectura de control toma 33 ms; lo que tarda es conseguir conexión, porque cada apertura lanza decenas
  de lecturas a la vez. Nada se corta y la memoria no sube. Lo quita de raíz la etapa 2 (una llamada por pantalla); mientras tanto, la palanca es
  `CONSULTAS_A_LA_VEZ=4`.
- **La memoria retenida por conexión sigue ahí** (unos 120 MB por conexión en la tormenta). La acota el tamaño del pool, no el cupo.
- **El orden de llegada es por turno, no global:** una lectura que espera el turno 1 no toma el turno 2 si se libera antes.
- **Los sondeos durante una caída** van en otra rama (`claude/sondeos-que-no-insisten`).

## Pegarla y encenderla (lo hace Felipe, con las tiendas cerradas)

1. El pool de la API en 15 (Supabase ▸ Data API ▸ Settings ▸ «Pool size»; hoy 40). Se puede hacer ya, antes que todo lo demás: acota la memoria
   que retienen las conexiones a 15 en vez de 40. No está medido con 15 y sin cupo; no bajarlo a 10 sin el cupo encendido (medido: las lecturas
   livianas esperaron hasta 6,8 s).
2. Pegar `20261230230000`: una sola parte. Se niega si alguna de las cinco funciones ya no es la de `main`. No cambia nada: el cupo queda apagado.
   **Hecho el 2027-01-02 a las 03:13 de Lima.** Las cinco funciones quedaron con el texto que se probó, y la tabla y la función del cupo, iguales a
   las de la copia local (huella por huella). La fila: `false | 2 | 4 | 2 | 4000`. Leyendo como una cuenta del equipo, en una transacción de solo
   lectura: el diario del 30 y 31 de diciembre trae 2 491 líneas, el libro del dinero 1 730, y el Resumen entero responde sin ninguna parte en
   falla; nadie toma candados del cupo.
3. Publicar la web de este PR. Antes de eso no se enciende. **Hecho el 2027-01-02 a las 03:33 de Lima** (`main` con el PR fusionado).
4. Encender: `update retail.cupo_de_lecturas set activo = true where clave = 'pesadas';`
   **Hecho el 2027-01-02 a las 03:42 de Lima,** por pedido de Felipe. Comprobado ahí mismo, leyendo como una cuenta del equipo: una lectura del
   diario en una transacción de solo lectura toma sus tres candados (720101 el turno, 720102 la admisión y 720111 el lugar de la cuenta) y trae
   las mismas 2 491 líneas que con el cupo apagado; una transacción que puede escribir y una lectura sin cuenta no toman ninguno. El pool de la
   API seguía en 40 (32 conexiones abiertas). No se probó todavía con varias lecturas a la vez: es el paso 5.
5. Abrir Finanzas desde tres computadoras a la vez: las pantallas se llenan o dicen «Finanzas está ocupada»; `/api/salud` y una venta de prueba
   responden normal. Mientras cargan, esta consulta muestra los lugares tomados (la clave 720101 es el turno). Si con Finanzas cargando no sale
   ninguna fila, el cupo no está actuando: avisar antes de dar el paso por hecho.
   ```sql
   select classid as clave, objid as lugar, granted as tomado, count(*) from pg_locks
    where locktype = 'advisory' and classid between 720101 and 720142 group by 1, 2, 3 order by 1, 2;
   ```
6. Opcional, para que la caja no espere mientras varias personas abren Finanzas: en Vercel, `CONSULTAS_A_LA_VEZ=4` en Production y «Redeploy»,
   con el antes y el después de ADR-0767 («El experimento»). Se apaga borrando la variable.

**Volver atrás:** apagar con `update retail.cupo_de_lecturas set activo = false where clave = 'pesadas';`. Para quitar las llamadas de las cinco
funciones, `node scripts/pruebas/_deshacer_20261230230000.mjs --imprimir` escribe el SQL que las devuelve a su texto de antes.
