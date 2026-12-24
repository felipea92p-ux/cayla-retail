# ADR-0759 · El aviso en tiempo real va por Broadcast, no por «Postgres Changes»

- **Fecha:** 2026-12-22 · **Estado:** construido. De sus dos migraciones, `20261223015000` está **pegada en producción desde el
  2026-12-23** y ya avisa; `20261223020000` **falta a propósito**: va con la web nueva publicada y nadie en la de antes. Suma el hook `useCambiosEnVivo` y sus reglas.
- **Pedido:** Felipe aprobó corregir los hallazgos del informe de rendimiento del 2026-12-22
  (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, H4).
- **Cambia:** el transporte que eligió ADR-0603. **No cambia su alcance** (solo Vender, Existencias y Caja), ni «el socket solo
  avisa», ni los sondeos de respaldo.
- **Sigue a:** el ADR 0006 de Dynamic (su migración 0604), que ya usa este camino en el mismo proyecto de Supabase.

## El problema

ADR-0603 publicó `retail.stock` y `retail.ventas` en `supabase_realtime` y la web se suscribió a sus cambios («Postgres Changes»).
Medido en producción en 40 días, `realtime.list_changes` es **el 13,3 % de todo el tiempo de la base**: 4,08 millones de llamadas,
35.585 s, 8,7 ms y 1.640 bloques por llamada, para unas 7 pestañas. Es la sentencia que más tiempo consume de toda la base, y el
vigía de rendimiento no la ve porque corre con el rol interno de Supabase.

Por qué cuesta tanto: en ese modo, mientras haya **una** pestaña suscrita, el servicio llama a `realtime.list_changes` más de una
vez por segundo. Cada llamada decodifica con `wal2json` **todo** lo que la base escribió desde la anterior (también lo de Dynamic) y
comprueba la regla de lectura por cada suscriptor y cada cambio. El costo no depende de cuánto se vende: depende de que alguien
tenga la pestaña abierta.

## Decisión

DECIDÍ: el mismo aviso sale por **Broadcast desde la base**. Un disparador llama a `realtime.send`, que agrega una fila a
`realtime.messages`; el servicio la transmite al canal privado de esa sede, y el permiso para escuchar se comprueba **una vez**, al
unirse al canal. Es lo que la documentación de Supabase recomienda («Broadcast… is the recommended method for scalability and
security»; de «Postgres Changes» dice que «does not scale as well as Broadcast»).

1. **Disparadores por sentencia** en `retail.stock` y `retail.ventas` (`retail.fn_tiempo_real_avisar`). Por cada sede que la
   sentencia tocó mandan un aviso al canal `retail:sede:<ubicacion_id>`, con el nombre de la tabla como evento. Como mucho **un
   aviso por transacción, tabla y sede**: una venta de cinco prendas escribe cinco veces en `stock` y avisa una. La marca es
   `retail.tiempo_real_avisado`, local a la transacción (si la transacción o un tramo se deshace, la marca y el aviso se deshacen
   juntos). Una sentencia que no tocó filas no avisa.
2. **El aviso no lleva datos:** `{"tabla": "stock"}` y el `id` que le pone Realtime. Ni cantidades, ni montos, ni personas, ni
   prendas. Dice cuándo leer; qué se lee lo sigue decidiendo la pantalla, con su lectura y sus permisos de siempre.
3. **Una venta jamás falla ni se frena por el aviso.** Sin el Realtime de Supabase (el local y el CI) el disparador no hace nada.
   `realtime.send` atrapa sus errores y el disparador atrapa cualquier otro; si falla una vez, no vuelve a intentarlo en esa
   transacción (una venta de veinte prendas paga un intento, no veinte). Y dentro del disparador un candado se espera **250 ms
   como mucho** (ver «El candado de `realtime.messages`»).
4. **Quién escucha lo dice una función:** `retail.fn_tiempo_real_puede_escuchar(canal)`. Solo canales `retail:sede:<uuid>`, solo
   cuentas con acceso a Retail (`fn_tiene_acceso_retail`) y solo la sede que esa cuenta ya lee en `stock` y `ventas`
   (`fn_puede_operar_ubicacion`, que es lo que dicen `stock_select` y `ventas_select`: el líder todas; cada integrante y cada
   terminal, la suya). No copia la regla: compone las dos funciones que ya existen. La política `retail_tiempo_real_escuchar` de
   `realtime.messages` solo la llama. No se toca la política de Dynamic (`tiempo_real_escuchar`): las permisivas se suman con «o»,
   y cada función contesta «no» a los canales que no conoce.
5. **Nadie manda avisos desde el navegador.** No hay política de INSERT y el disparador no se ejecuta desde la API.
6. **La web** (`lib/useCambiosEnVivo.ts`, `lib/cambios-en-vivo-reglas.ts`) conserva su interfaz: las pantallas no cambian.
   - Abre **un canal privado por sede y pestaña**, compartido por todo lo que escucha esa sede (antes, uno por pieza). Con
     Broadcast el nombre del canal es lo que se escucha, y cada unión a un canal privado es una consulta de permisos a la base.
   - Antes de unirse deja la sesión en el socket (`realtime.setAuth()`, como pide la documentación de Supabase para canales
     privados): sin eso, el primer canal de una pestaña recién abierta puede salir como anónimo y el servidor lo rechaza.
   - Ya **no se suscribe a «Postgres Changes» en ningún caso**; una prueba recorre la web y falla si alguien lo vuelve a usar.
   - Un corte de red lo reintenta la librería. Si el servidor cierra el canal (la sesión venció con la pestaña dormida), se abre
     otro a los 10 s. Si dice «sin permiso», no se insiste cada 10 s (cada intento es una consulta a la base): se vuelve a
     preguntar a los 5 minutos. Mientras tanto `conectado` es falso y la pantalla sigue con su sondeo, como hoy sin socket.
   - Sin nadie que escuche, el canal se cierra a los 30 s (ir de Vender a Caja no lo cierra y lo reabre).
   - Sin `ubicacionId` ya no escucha «todo lo que la cuenta ve»: los canales son por sede. Ninguna pantalla lo usaba así.

DESCARTÉ:
- **`realtime.broadcast_changes`**, que manda la fila entera: cantidades y montos viajarían por un segundo canal con su propio
  control de permisos.
- **Un aviso por fila:** una carga de 200 tallas serían 200 avisos.
- **Un canal para todas las sedes:** cada caja releería con las ventas de las otras tiendas, y una integrante sabría cuándo vende
  otra sede.
- **Un contador de stock por sede** (ya descartado antes por bloqueos entre traslados cruzados): aquí cada aviso es una fila
  nueva; no se actualiza ninguna fila compartida.
- **Dejar la identidad de réplica de `stock` de fábrica** después de sacarla de la publicación. Ver «Lo que no se hizo».
- **Soltar el canal con la pestaña oculta.** La estación que imprime en la caja trabaja minimizada y necesita el aviso; y un canal
  de Broadcast unido y callado no le cuesta nada a la base (ya no hay sondeo).

SE ROMPE SI:
- Alguien vuelve a suscribir una pantalla a «Postgres Changes» o publica otra tabla en `supabase_realtime`: vuelve el sondeo de
  todo el registro. Lo frenan `lib/cambios-en-vivo-reglas.test.ts` (la web) y la prueba de base (la publicación).
- `realtime.send` cambia de firma: el disparador deja de avisar, en silencio. Las pantallas siguen por su sondeo; se ve en la lista
  de comprobación de abajo (filas en `realtime.messages`).
- Cambian `stock_select` o `ventas_select` y no la regla del canal: la prueba compara, cuenta por cuenta, las sedes que escucha
  con las que la base le deja leer.
- Ningún cliente se conecta al servicio durante días: las particiones diarias de `realtime.messages` las crea una conexión, no
  `realtime.send`. Sin partición el aviso no sale (un WARNING por transacción) y la venta se guarda igual. Las terminales de Dynamic
  se conectan todos los días.

## Lo que cuesta, medido

En una copia local, la misma venta 320 veces por configuración (cada una en su transacción), con un `realtime.send` igual al del
servicio y `realtime.messages` particionada y con sus dos índices. La máquina estaba cargada: los bloques no dependen de eso; de
los milisegundos se da la mediana.

| Venta | Medida | Sin los disparadores (hoy) | Con el aviso | Sin Realtime (local, CI) | Si `realtime.send` falla |
|---|---|---|---|---|---|
| 1 prenda | ms (mediana) | 19,6 | 19,3 | 19,2 | 19,7 |
| 1 prenda | bloques | 346 | 358 | 346 | 346 |
| 5 prendas | ms (mediana) | 54,0 | 56,4 | 54,0 | 55,9 |
| 5 prendas | bloques | 1.221 | 1.233 | 1.221 | 1.221 |

De punta a punta la diferencia queda dentro del ruido. Lo que sí se puede contar es el tiempo **dentro** del disparador
(`track_functions`): 0,35 ms por venta de una prenda (2 llamadas, 2 avisos) y entre 0,5 y 0,9 ms por venta de cinco (6 llamadas, 2
avisos), de los cuales `realtime.send` es 0,2 a 0,3 ms. Sin Realtime, 0,05 a 0,17 ms. Son **12 bloques más por venta** (el 1 % al
3,5 %) contra los 1.640 bloques por llamada, más de una vez por segundo, que deja de hacer `realtime.list_changes`.

### El candado de `realtime.messages`

El aviso es una fila de la misma transacción, así que la transacción tiene tomada `realtime.messages` (sin exclusividad) hasta
confirmar. El servicio borra una vez al día la partición de hace tres días, y para eso pide la tabla en exclusiva: si en ese
instante hay una transacción larga que ya avisó, el borrado espera, y los avisos nuevos hacen cola detrás de él.

Por eso `fn_tiempo_real_avisar` lleva `set lock_timeout = '250ms'`: si no consigue el candado, `realtime.send` falla, lo atrapa, y
se pierde ese aviso (la pantalla se entera por su sondeo). Medido con dos sesiones, una con la tabla tomada en exclusiva: **con el
tope la venta tardó 0,6 s** y se guardó, con dos WARNING; **sin el tope esperó 7,7 s**, hasta que la otra sesión soltó. En
producción, pasados 8 s, esa venta se habría cortado.

Lo que cambia para Dynamic: sus avisos no tienen ese tope (su 0604), y desde ahora las transacciones de Retail que tocan `stock`
o `ventas` también toman esa tabla. Una transacción larga de Retail, justo cuando el servicio borra la partición, demoraría un
marcaje lo que a ella le falte para terminar. Las de Retail duran milisegundos; el riesgo es una carga grande a esa hora.

## Cómo llega a producción

Todo lo pega Felipe. El orden importa.

1. **Pegar `20261223015000`**, sus tres partes por separado y en orden. La web de hoy no se entera: sigue por la publicación.
2. **Publicar la web.** Necesita el paso 1 para que el aviso llegue. Si se publicara antes no se rompe nada: los canales contestan
   «sin permiso», `conectado` queda en falso y las pantallas siguen con su sondeo de siempre; cada pestaña vuelve a preguntar a
   los 5 minutos y se engancha sola cuando la migración ya está.
3. **Comprobar** (lista de abajo).
4. **Esperar a que no queden pestañas con la web de antes** (o recargarlas).
5. **Pegar `20261223020000`.**

### Lista de comprobación

Después del paso 1, con la web de hoy todavía publicada:

```sql
-- a) 6 disparadores encendidos ('O') y 2 políticas (la de Dynamic, intacta)
select c.relname, t.tgname, t.tgenabled from pg_trigger t join pg_class c on c.oid = t.tgrelid
 where t.tgname like 'tiempo\_real\_al\_%' and c.relnamespace = 'retail'::regnamespace order by 1, 2;
select polname, polcmd, pg_get_expr(polqual, polrelid) from pg_policy where polrelid = 'realtime.messages'::regclass order by 1;

-- b) después de la primera venta o movimiento de stock: una fila por transacción, tabla y sede, sin datos
select topic, event, payload - 'id' as contenido, private, extension, inserted_at
  from realtime.messages where topic like 'retail:sede:%' order by inserted_at desc limit 20;
-- esperado: contenido = {"tabla": "stock"} o {"tabla": "ventas"}, private = true, extension = 'broadcast'
```

- En los registros de Postgres, buscar `SendingBroadcastMessage` (el aviso de `realtime.send` cuando no pudo insertar) y
  `fn_tiempo_real_avisar` (el del disparador). Esperado: ninguno.
- Si (b) no trae filas después de una venta: el aviso no está saliendo. No se rompe nada, pero no se sigue al paso 2.

Después del paso 2, con la web nueva:

- En una caja, con las herramientas del navegador (Red ▸ WS): una unión a `realtime:retail:sede:<uuid>` con `"private": true`
  que contesta `ok`, y al vender en otro equipo, una trama `broadcast` con evento `stock` y otra con `ventas`. Vender relee su
  stock en ~1 s y Caja adelanta su sondeo.
- En los registros de Realtime, buscar `retail:sede` con `Unauthorized` o `RlsPolicyError`. Esperado: ninguno para cuentas con
  acceso a esa sede.
- **Cuántas pestañas siguen en la web de antes** (cada suscripción a los cambios de una tabla es una fila; Dynamic no tiene):

```sql
select count(*), min(created_at) from realtime.subscription;
```

- Cuando esa cuenta llega a 0, el servicio deja de sondear solo, unos 10 a 11 minutos después (lo dice su código: espera 10 min
  sin suscriptores). Se ve así, leyendo dos veces con 5 minutos de diferencia:

```sql
select calls, round(total_exec_time) as ms, now() as leido from pg_stat_statements where query ilike '%realtime.list_changes%';
-- esperado: `calls` deja de crecer
select slot_name, active from pg_replication_slots where slot_name like 'supabase_realtime%';
-- esperado: el del sondeo de cambios ya no está activo; el de `realtime.messages` (Broadcast) sigue, es el de siempre
```

Después del paso 5: el `resultado` dice «QUEDÓ BIEN»; `select * from pg_publication_tables where pubname = 'supabase_realtime'`
no trae tablas de `retail`; `select relreplident from pg_class where oid = 'retail.stock'::regclass` sigue en `f`; y al día
siguiente `calls` de `realtime.list_changes` sigue igual.

### Las pestañas con la web de antes

Una pestaña abierta con la web de antes sigue en «Postgres Changes» hasta que se recarga. Mientras las tablas sigan publicadas,
funciona como hoy (y mantiene vivo el sondeo). Si se pega la segunda migración con esa pestaña abierta, el servicio le quita la
suscripción en menos de un minuto pero **su canal sigue unido**: la web de antes cree que el aviso funciona. El peor caso para
esa persona, por pantalla:

| Pantalla | Con el aviso | Sin socket (respaldo de siempre) | Pestaña de antes, si se pega la segunda con ella abierta |
|---|---|---|---|
| Vender, Apartar, Cambios | ~1 s | relee cada 10 s | **cada 60 s** (con el canal unido sondea una vuelta de cada seis) |
| Caja | al instante | cada 5 s | cada 5 s (su sondeo no depende del canal) |
| Existencias | ~3 s | no se actualiza sola | **no se actualiza sola** hasta recargar |
| La estación que imprime en la caja | al instante | cada 10 s | cada 10 s |

Además esa pestaña vuelve a encender el sondeo cada vez que abre una pantalla, y con la publicación vacía
`realtime.list_changes` decodifica los cambios de todas las tablas para descartarlos (leído en el código del servicio, no medido).

Por eso `20261223020000` **aborta sin cambiar nada** si `realtime.subscription` todavía tiene suscripciones de `stock` o `ventas`,
y dice cuántas. Se vuelve a pegar cuando esas pestañas se recargaron. Si Felipe decide pegarla igual, se antepone
`set local retail.tiempo_real_con_pestanas_viejas = 'si';` en la misma pegada.

### Cómo se deshace

- **Los avisos:** `alter table retail.stock disable trigger tiempo_real_al_insertar;` (y `_al_actualizar`, `_al_borrar`; lo mismo
  en `retail.ventas`). Las pantallas vuelven solas a su sondeo. La política se quita aparte, sola en su pegada:
  `drop policy if exists retail_tiempo_real_escuchar on realtime.messages;`.
- **La publicación:** pegar otra vez `20261102212000` (ADR-0603), que primero asegura la identidad de réplica de `stock` y después
  publica las dos tablas. La web nueva no la usa; solo sirve si además se vuelve a la web de antes.

## Lo que no se hizo y por qué

- **`alter table retail.stock replica identity default`.** Estaba en el plan: con la tabla fuera de la publicación, la identidad
  completa ya no hace falta. Medido en la copia, 2.000 cambios de stock: **227 bytes de registro por cambio con identidad completa,
  140 con la de fábrica**. Son 72 a 87 bytes por cambio; con el movimiento de hoy (menos de mil cambios de stock al día), unos
  0,1 MB diarios. A cambio vuelve a armar el incidente del 2026-11-02: `stock` no tiene llave primaria, y con identidad de fábrica
  rechaza todo UPDATE (toda venta) el día que alguien la publique otra vez sin devolverle antes la identidad. En el panel de
  Supabase eso es un clic. No gana lo que arriesga, así que la identidad se queda en `full`. Si un día se decide, el orden es:
  fuera de la publicación primero, `replica identity default` después; y para volver, `replica identity full` primero y publicar
  después. La prueba recorre ese orden y también reproduce el incidente.
- **Apagar los canales públicos del proyecto** («Allow public access to channels», en Realtime ▸ Settings). Con eso apagado, una
  pestaña con la web de antes es rechazada al unirse (`PrivateOnly`), cae a su sondeo de 10 s en vez de quedarse muda, y no puede
  volver a encender `realtime.list_changes`. Dynamic y la web nueva solo usan canales privados. Es un ajuste del proyecto
  compartido y lo decide Felipe.
- **Sumar al vigía de rendimiento el rol interno de Realtime** (lo pide el informe en H4): va aparte.
- **Existencias sigue sin sondeo de respaldo** (ADR-0603): si el canal no une, no se actualiza sola. No cambió.

## Verificación

- `node scripts/pruebas/tiempo_real_broadcast.mjs` (47 casos): los avisos exactos de una venta, de dos ventas en una transacción,
  de un traslado y de una sentencia que toca tres sedes; el contenido sin datos; la venta que se guarda aunque `realtime.send`
  lance (un solo intento); el tope del candado dentro del disparador; sin `realtime.send` y sin Realtime; nueve cuentas contra tres sedes, comparadas con lo que la base les
  deja leer en `stock` y `ventas`, con la política de Dynamic al lado; nadie manda avisos; las dos migraciones pegadas dos veces;
  el aborto con pestañas de antes; el deshacer; y que, con todo aplicado, ninguna tabla de retail queda publicada. Cinco controles
  (con algo roto a propósito el resultado cambia) y, aparte, la migración alterada a mano dos veces: sin mirar la sede en la regla
  del canal, 4 casos en rojo; sin la marca de la transacción, 4 en rojo.
- `lib/cambios-en-vivo-reglas.test.ts` (34 casos): el canal compartido, la sesión antes de unirse, el corte, el cierre, «sin
  permiso», el cierre diferido; que el canal y los eventos de la web son los de la migración; y que ningún archivo de la web usa
  «Postgres Changes» (con un archivo sembrado, sale en rojo).

**No se pudo probar en local:** el aviso de punta a punta, del disparador al navegador. El servicio de tiempo real no corre en
local ni en el CI (`[realtime] enabled = false`); la prueba lo imita con el mismo cuerpo de `realtime.send` y pregunta el permiso
como lo pregunta el servicio. Lo que el servicio hace con una suscripción cuando su tabla sale de la publicación, y el mensaje
exacto de «sin permiso», salen de leer su código y el de Dynamic, no de verlo correr. Se comprueba con la lista de arriba.
