# ADR-0767 · Las consultas de cada pantalla se cuentan solas, y pueden tener tope

- **Fecha:** 2026-12-22 · **Estado:** construido y probado en local, sin navegador. **Sin migración**: solo web y CI.
- **Pedido (Felipe):** corregir lo que encontró el análisis de rendimiento de la base
  (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`, hallazgo H5, «para que no vuelva»).
- **Gemelo de:** ADR-0656 (el presupuesto de BLOQUES por función). **Toca:** ADR-0424 (qué puede salir a un registro), ADR-0766
  (`leerTodas` pide la primera página sola), ADR-0657 (la identidad en un viaje).

## El problema

Cada pantalla del ERP le hace decenas de consultas a una base de 2 núcleos. Leído en el código el 2026-12-22: Inicio ~42, Caja ~38,
Vender ~35, Existencias ~35, Recibir ~29, Productos ~26, Traslados ~26, y 11 del marco. Medido en la base: 512 segundos al día con 30
o más peticiones del servidor en el mismo segundo (el máximo, 87), y lecturas de 1 ms con una media de 35 ms porque esperan su turno.

Nadie lo veía. No había nada que contara cuántas consultas hace una pantalla: las cifras de arriba salieron de leer el código a mano.
Y nada avisa cuando una pantalla pasa a hacer más.

## 1. El contador por petición

DECIDÍ:

- **Se cuenta en el `fetch` del cliente de Supabase del servidor** (`lib/supabase/server.ts`). Todo lo que la web le pide a la base
  desde el servidor pasa por ahí. El cliente con token de la copia por versión (`lib/copia-por-version.ts`) recibe el mismo `fetch`:
  sus lecturas se cuentan con las de su petición. La lógica es pura y vive en `lib/consultas-por-peticion.ts`; lo de Next, en
  `lib/consultas-por-peticion-servidor.ts`.
- **La llave de una petición es el objeto que devuelve `await cookies()`.** `createClient()` ya lo tiene en la mano, así que no se
  agrega ninguna espera. Leído en `node_modules/next` 16.5.2 (`server/request/cookies.js`, `server/async-storage/request-store.js`):
  Next guarda cada petición en su `AsyncLocalStorage` y el almacén de cookies se crea una vez por petición. Comprobado con el código
  de Next de verdad (sus fábricas de petición, su `cookies()`, su `headers()` y su `after()`), sin servidor:
  - en una pantalla y en una ruta `/api`, el mismo objeto todas las veces, también después de esperar; en otra petición, otro;
  - una acción de servidor tiene dos (el de la acción y el de la pantalla que se vuelve a armar): deja dos líneas;
  - fuera de una petición, `cookies()` y `after()` lanzan: ahí `createClient()` ya fallaba antes de esto.
- **Se anota el nombre, nunca lo que se pasó.** De la dirección se toma el tramo que nombra la tabla (`cajas`) o la función
  (`fn_mi_sesion`); lo que va detrás del «?» (filtros, ids, búsquedas) se descarta, y el cuerpo no se mira. Escribir en una tabla lleva
  el verbo (`PATCH cajas`). Lo que no es de la base (Auth, Storage) ni se cuenta ni se toca.
- **Una lectura idéntica a otra de la misma pantalla no cuenta como viaje.** Mientras arma una pantalla, Next responde la segunda
  lectura igual (misma dirección, mismos encabezados, sin señal propia) con lo que trajo la primera
  (`server/lib/dedupe-fetch.js`, que envuelve al `fetch` global en `patch-fetch.js`). Comprobado con el armado de pantallas de React
  que trae Next: de 8 peticiones, con tres lecturas idénticas, a la base le llegan 6; fuera de un armado (una ruta `/api`, una acción)
  le llegan las 8. El contador hace la misma cuenta y lo dice aparte («idénticas que no viajaron»). Para saber si Next está juntando,
  pregunta lo mismo que Next: si `cache()` de React recuerda en este momento. Las funciones por POST nunca se juntan.
- **La línea se escribe con `after()`**, cuando la respuesta ya salió, como `existencias_tramos`. Es `console.info`, como
  `copia_por_version_lectura`:
  - en desarrollo, una por petición que consulte algo:
    `consultas /caja: 38 a la base (14 a la vez, 412 ms); repetidas: cajas ×5, fn_nombres_personas ×5; idénticas que no viajaron: 3`
  - en producción, solo desde 30 consultas (`AVISO_DESDE_EN_PRODUCCION`, la vara del informe), como registro:
    `{"evento":"consultas_por_peticion","ruta":"/caja","total":38,"identicas":3,"a_la_vez":14,"ms":412,"consultas":{"cajas":5,…}}`
    Se busca con `vercel logs --query consultas_por_peticion`. Una petición liviana no llama a `after` ni escribe nada.
  - `CONSULTAS_AVISO_DESDE` cambia el umbral en los dos entornos. En `0` no se cuenta nada y el cliente de Supabase se crea
    exactamente como antes.
- **La ruta sale sin datos.** La pantalla pedida la anota `proxy.ts` en `x-cayla-ruta`. Se le quita lo que va detrás del «?» y cada
  tramo que no es un nombre de ruta (letras y guiones) sale como `[id]`: `/clientas/[id]`. Lista blanca, como en ADR-0424.
- **La consulta no cambia.** Mismo `fetch` (el global del momento de cada consulta, que es el que Next ya envolvió), los mismos
  argumentos y la misma promesa de vuelta. No se espera nada nuevo ni se lee el cuerpo de ninguna respuesta. Si contar falla, la
  consulta sale igual.

DESCARTÉ:

- **`cache()` de React como alcance de la petición.** Solo recuerda mientras se arma una pantalla. En una ruta `/api` o en una
  acción devuelve algo nuevo en cada llamada (leído en `react-server-dom-turbopack-server`, y comprobado: `cache()` no recuerda fuera
  de un armado). Habría contado bien las pantallas y nada de lo demás.
- **Importar el `AsyncLocalStorage` interno de Next** (`work-unit-async-storage.external`). Da la petición directo, pero es un
  módulo interno: ya cambió de nombre entre Next 14 y 15. `cookies()` es la puerta pública del mismo almacén.
- **Un `AsyncLocalStorage` propio.** Habría que abrirlo donde empieza cada petición, y eso solo lo controla Next.
- **Envolver el `fetch` global.** Contaría también Lucode, el padrón y Sentry, y quedaría por debajo de lo que Next junta, pero toca
  todo lo que sale del servidor.
- **Contar en la base.** `pg_stat_statements` no sabe a qué petición pertenece cada consulta.
- **Programar `after()` en toda petición.** En producción solo se programa al llegar al umbral.
- **Mandarlo a Sentry.** Es una medida, no un error: una pantalla pesada no es una pantalla rota. El contador no importa Sentry ni
  `capturarError` (hay una prueba que lo exige).

SE ROMPE SI:

- Una versión de Next deja de devolver el mismo objeto de `cookies()` dentro de una petición: cada cliente contaría por su lado y
  saldrían muchas líneas chicas. `lib/consultas-por-peticion-next.test.ts` lo prueba con el código de Next: sale en rojo al subir de
  versión, antes de publicar.
- Next deja de juntar las lecturas idénticas, o cambia con qué las distingue: el contador diría menos de lo que viaja. La misma
  prueba compara lo que el contador dice con lo que le llega a la base.
- Alguien crea un cliente de Supabase del servidor que no pasa por `createClient()` ni recibe `fetchDeLaPeticion()`: sus consultas
  no se cuentan. Hoy son el de la llave de servicio (trabajos programados) y el anónimo del Club, que no arman pantallas del ERP.

## 2. Un tope de consultas a la vez por petición, apagado de fábrica

Una petición que lanza 40 consultas juntas ocupa para ella todas las conexiones. PostgREST abre una conexión nueva cuando todas
están ocupadas: son unas 19 mil al día, una cada 7 peticiones, y una conexión nueva arranca en frío (24,7 ms la primera llamada a una
función contra 1,6 ms la segunda). La idea: que de cada petición viajen pocas a la vez y las demás esperen en el servidor de la web,
no en la base. **No está medido que gane.** Por eso nace apagado y se enciende con una variable.

DECIDÍ:

- **`CONSULTAS_A_LA_VEZ=8`** lo enciende. Sin la variable, en `0` o con algo que no es un entero, no hay tope: el `fetch` devuelve la
  promesa del `fetch` de verdad, llamado en el acto, igual que con el contador solo. Con la línea en `0` y sin tope, el cliente de
  Supabase se crea sin `fetch` propio, como antes de este ADR.
- **Va en el mismo `fetch` del contador** y la fila es de cada petición: una petición nunca espera por las consultas de otra.
- **Las que no caben esperan en fila, en el orden en que se pidieron.** Al volver una, su turno pasa directo a la primera de la
  fila: una consulta que llega después no se le adelanta, y nunca hay más de N en vuelo.
- **El turno se deja cuando llega la respuesta**, con éxito o con error. No cuando se termina de leer el cuerpo: PostgREST ya soltó
  su conexión, y así no se envuelve ninguna respuesta.
- **Cancelar.** Una consulta cancelada en vuelo deja su turno; cancelada en la fila, sale de la fila sin ocuparlo; y la que ya venía
  cancelada falla en el acto. Las tres fallan con el motivo de su señal, como el `fetch`.
- **Lo que no es de la base (Auth, Storage) y la lectura idéntica que Next junta no hacen fila** ni ocupan turno.
- **La consulta que esperó sale dentro de su propio contexto**, no en el de la consulta que le dejó el turno: Next sabe a qué petición
  y a qué copia guardada pertenece un `fetch` por el contexto en que se llama.
- **Cada línea dice con qué tope corrió**, cuántas esperaron y cuánto (`tope`, `esperaron`, `ms_en_espera`), para comparar el
  antes y el después con el mismo registro.

DESCARTÉ:

- **Un tope de todo el servidor** (todas las peticiones juntas). Una pantalla pesada dejaría esperando a las livianas, que es lo
  contrario de repartir. El tope entre personas ya existe y es de la base: el pool de PostgREST (H5, punto 6, otro experimento).
- **Encenderlo de fábrica.** En una pantalla que hoy lanza 40 juntas, la consulta 40 pasa a salir después de cuatro tandas. Si la
  base las atendía bien a la vez, eso es más espera, no menos.
- **Dejar el turno al terminar de leer el cuerpo.** Habría que envolver cada respuesta.
- **Una librería (`p-limit`).** Son 40 líneas, y hacía falta pasar el turno directo y atender la cancelación en la fila.

SE ROMPE SI:

- El tope es muy bajo (1 o 2): cada pantalla pasa a pedir casi en fila, que es lo que ADR-0622 quitó.
- Una consulta no vuelve nunca: ocupa su turno hasta que la base la corta (8 s). Con 8 colgadas, las demás de esa petición esperan
  detrás. Sin tope las demás salían igual, aunque la pantalla esperaba a las colgadas de todos modos.

### El experimento

Qué número: `8`. Con 2 núcleos, 8 consultas de una misma petición ya son cuatro por núcleo.

**Antes** (dos días hábiles con la web de este ADR publicada y el tope apagado):

1. **El tramo de base de cada pantalla.** `vercel logs --query consultas_por_peticion`: por `ruta`, la mediana y el percentil 95 de
   `ms`, y `a_la_vez`. Para ver más pantallas, `CONSULTAS_AVISO_DESDE=20`.
2. **Lo que espera una lectura trivial.** En la base, con el vigía de ADR-0656:
   ```sql
   select nombre, sum(llamadas) as llamadas, round(sum(ms_total) / sum(llamadas), 1) as ms_media
     from retail.rendimiento_fotos
    where hasta > now() - interval '48 hours' and nombre in ('ubicaciones', 'cajas', 'categorias', 'fn_mi_sesion')
    group by 1;
   ```
   Hoy `categorias` tarda 0,6 ms como mínimo y 34 ms de media: la diferencia es cola.
3. **Las ráfagas.** En los registros de la API, los segundos con 30 o más peticiones del servidor (hoy 512 al día; el máximo, 87).
4. **Las conexiones nuevas de PostgREST** (hoy unas 19 mil al día): la consulta «Conexiones nuevas de PostgREST» del apéndice del
   informe, tomada al inicio y al final de cada tramo.
5. **Lo que espera la persona**, si el cronómetro del clic (ADR-0654) tiene datos: `tiempo_de_pantalla` por pantalla.

**Encender:** en Vercel, `CONSULTAS_A_LA_VEZ=8` en Production y «Redeploy» (una variable vale desde la siguiente publicación; no se
toca código). **Después:** los mismos cinco números, otros dos días hábiles. Las líneas de después traen `"tope":8`.

**Se queda encendido si** baja la media de las lecturas triviales y bajan las ráfagas y las conexiones nuevas, sin que el
percentil 95 de `ms` de ninguna pantalla suba más de un 10 %. **Se apaga si** el tramo de las pantallas sube y lo demás no baja:
era la base la que las atendía bien a la vez.

**Apagar:** borrar la variable (o ponerla en `0`) y «Redeploy». Si urge, volver a la publicación anterior en Vercel también lo
apaga: esa publicación no tiene la variable.

## Cómo se verificó (parte 1)

- `lib/consultas-por-peticion.test.ts` (24 casos): qué nombre lleva cada consulta, que la promesa devuelta es la misma y el cuerpo
  queda sin leer, las idénticas, y con `supabase-js` de verdad que la línea no lleva el DNI, la búsqueda ni el id que sí viajaron.
- `lib/consultas-por-peticion-servidor.test.ts` (12 casos, Next de mentira): una medición por petición, el umbral, `after` una sola
  vez, y qué pasa cuando `after` o `headers()` lanzan.
- `lib/consultas-por-peticion-next.test.ts` (9 casos, Next y React de verdad): la llave, dos peticiones a la vez sin mezclarse,
  la línea después de cerrar la respuesta y las lecturas idénticas dentro y fuera de un armado.

## Cómo se verificó (parte 2)

- `lib/consultas-por-peticion.test.ts`, «el tope de consultas a la vez» (16 casos, y 3 más de la línea y las variables): nunca más de N en vuelo, también respondiendo
  en desorden; la fila sale en el orden pedido; una que falla, una que el `fetch` rechaza en el acto y una cancelada dejan su turno;
  una consulta que espera a otra no se traba; la que esperó sale en su contexto; apagado (sin valor, `0`, negativo, con decimales)
  las 40 salen en el acto con la promesa de su `fetch`; y con `supabase-js` de verdad, 12 consultas con tope 4 llegan de a 4.
- **Control por mutación**, con el tope roto a propósito: si no frena, 10 pruebas en rojo; si la fila sale al revés, 4; si una
  consulta que falla no deja su turno, 2.
- `lib/consultas-por-peticion-servidor.test.ts` (5 casos más): la variable, una fila por petición, y las dos cosas apagadas.
- `lib/consultas-por-peticion-next.test.ts` (1 caso más): dentro de una petición de Next de verdad, las cinco consultas viajan de a
  dos y cada una ve los encabezados de su petición.

## Qué queda sin verificar (parte 1)

- **No se probó en un navegador ni con `next dev`** (regla de esta tanda): que la línea aparezca al abrir Caja lo verifica quien
  integra. Las pruebas usan las fábricas de petición de Next, no su servidor.
- **Sentry guarda cada `console.*` del servidor como miga del pedido** (`limpiarMiga` le deja el texto). En producción esta línea se
  escribe cuando la respuesta ya salió, así que solo acompañaría a un error posterior de la misma petición. Lleva una ruta sin
  datos, nombres de tabla y números. Para que no quede ni como miga hay que filtrarla en `lib/errores-reglas.ts`, que es de ADR-0424.
- El costo en producción no se midió. Por consulta son unas sumas, dos lecturas del reloj y, en una lectura, armar una llave de
  texto con su dirección y sus encabezados.

## Qué queda sin verificar (parte 2)

- **Si el tope gana.** No se midió: para eso es el experimento. En local no hay 2 núcleos compartidos ni el pool de PostgREST de
  producción, así que una medida de aquí no diría nada.
