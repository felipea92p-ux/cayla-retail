# ADR-0767 · Las consultas de cada pantalla se cuentan solas, pueden tener tope y tienen presupuesto

- **Fecha:** 2026-12-22 · **Estado:** construido y probado en local, sin navegador. **Sin migración**: solo web y CI. El paso del CI
  y los dos comandos de `package.json` los suma quien integra (abajo, «Para quien integra»).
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
  - `CONSULTAS_AVISO_DESDE` cambia el umbral en los dos entornos. En `0` no se escribe ninguna línea; y si tampoco hay tope (parte
    2), el cliente de Supabase se crea exactamente como antes de este ADR.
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
  módulo interno, sin promesa de seguir igual en la versión que viene. `cookies()` es la puerta pública del mismo almacén.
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

**Actualización 2026-12-30 (ADR-0786).** La prueba de carga (`scripts/carga/tormenta.mjs --a-la-vez-por-apertura N`) midió el tope con el
cupo de lecturas pesadas encendido y el pool de la API en 15, mientras tres computadoras abren Finanzas: sin tope, la lectura liviana
de control tarda 566 ms de p95; con 6, 296 ms; con 4, 61 ms. En el ERP local, con 4, la pantalla completa tardó entre 4 % menos y
10 % más, y el tramo de base de siete de diez pantallas creció entre 11 y 102 ms. El número a probar pasa a ser `4`; el experimento de
abajo no cambia, y el tope sigue apagado de fábrica.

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

## 3. El presupuesto de consultas por pantalla, en el CI

El contador muestra el número. Falta que nadie lo pueda subir sin enterarse.

DECIDÍ:

- **Medir corriendo la carga de datos de verdad, no leyendo el código.** Un proceso de Node carga la página y los layouts de cada
  pantalla, los arma como los arma Next, y las peticiones las arma `supabase-js` contra una base de mentira. El número lo da el
  contador de la parte 1, por su línea `consultas_por_peticion`: es el mismo que se ve en `next dev` al abrir la pantalla.
- **Cómo se carga una pantalla sin Next** (`scripts/rendimiento/consultas/`): dos ganchos de Node (`module.registerHooks`) resuelven
  `@/` y pasan cada `.ts`/`.tsx` a JavaScript con el compilador de TypeScript. Un archivo `"use client"` no se carga: para el
  servidor es una referencia, igual que en Next. Lo de Next que una pantalla usa para armarse (`cookies()`, `headers()`,
  `redirect()`, `unstable_cache`, `after()`) y `cache()` de React son seis archivos chicos que hacen lo mismo que el de verdad.
  Un recorrido corre cada Server Component que encuentra y no entra en los de cliente.
- **La base de mentira responde con la forma de PostgREST.** Una tabla responde las filas del escenario, con sus filtros simples.
  Una función sin respuesta en el escenario responde vacío según lo que devuelve: lista si su migración dice `returns table` o
  `returns setof`, y `null` si devuelve un valor. Sale de leer `supabase/migrations/` (2.488 funciones), no de los tipos
  generados, que van atrás: una función nueva llega con su migración en el mismo PR.
- **El escenario es uno y es fijo** (`escenario.mjs`): una líder que no es Admin, parada en su tienda, con la caja abierta y la de
  ayer cerrada, un miércoles a las 10 de la mañana de Lima. Todo lo demás está vacío. El reloj queda quieto: el número no depende
  del día en que se mide.
- **Cada pantalla se mide sin el marco y con los layouts de su módulo.** Next no vuelve a armar el marco al cambiar de pantalla;
  el marco tiene su propio número.
- **Dos números por pantalla:** con la copia del catálogo ya guardada (casi todas las visitas) y con la copia vacía (la primera
  visita después de que alguien cambió un producto). Así se ve lo que ahorra pasar una lectura a `conCopiaPorVersion`.
- **Lo aceptado vive en `scripts/rendimiento/consultas.json`**, pantalla por pantalla y consulta por consulta. No lleva fecha ni
  commit: una línea que cambia siempre haría chocar a dos PR que no se tocan.
- **Sin holgura.** Una consulta de más frena. La cuenta es exacta (datos fijos, reloj quieto, tres corridas idénticas), así que no
  hay ruido que perdonar, y quien agrega la consulta es quien la mira. Frenan también una pantalla que no se pudo armar, una sin
  número y un número de una pantalla que ya no se mide. Pedir menos no frena: avisa para aceptar el número nuevo.
- **El mensaje dice qué pantalla, cuánto y cuáles:**
  `✗ /caja: 31 consultas (aceptadas 30); de más: fn_gastos_de_caja → excede`
- **Se acepta con un comando**, `node scripts/rendimiento/consultas.mjs --aceptar`, que reescribe el archivo y dice qué cambió
  («/caja: 30 consultas, 30 con la copia vacía (antes 26 y 26)»). `--ver /caja` lista las consultas de una pantalla.
- **Corre en su propio paso del CI**, `node --test scripts/rendimiento/consultas.test.mjs`: no necesita base ni navegador. Su
  parte pura (qué frena, qué dice el mensaje, que el archivo esté entero) corre con las pruebas de la web, en
  `apps/web/lib/presupuesto-consultas.test.ts`, en medio segundo.

DESCARTÉ:

- **Un escáner estático** de los sitios de llamada alcanzables desde cada pantalla (la opción b). No se rompe con los datos, pero
  cuenta sitios, no consultas: no ve una consulta dentro de un bucle, ni las tres páginas de `leerTodas`, ni lo que `cache()` o la
  copia evitan, ni cuál de las dos ramas de un `if` corre. Y lo que no entiende (una función pasada como argumento) lo deja de
  contar sin avisar. El medidor falla a la vista y con mensaje; el escáner se equivocaría callado.
- **Medir dentro de las pruebas de la web.** Medir carga 512 archivos y ocupa unos 400 MB durante unos 6 segundos. La suite de la
  web no puede cargar con eso (el 2026-12-22 la máquina se quedó sin memoria corriéndola varias veces a la vez). Y sus pruebas no
  tienen el alias `@/` (agregarlo le cambia a Knip qué pruebas reconoce).
- **Vite o el propio Next para cargar las pantallas.** Uno no es dependencia directa del repo; el otro es levantar un servidor.
- **Una holgura del 25 %, como la de los bloques.** Dejaría pasar a Inicio de 48 a 60. La de los bloques existe porque el
  planificador mete ruido; aquí no hay.
- **Un escenario con una tienda llena** (ventas, productos, traslados). Cada fila tiene que traer las columnas que leen todas las
  pantallas que consultan esa tabla: son datos que hay que mantener con cada cambio de pantalla. Se agrega de a una fila, cuando
  hace falta ver una lectura (así entró la caja de ayer).

SE ROMPE SI:

- Una pantalla pasa a necesitar un dato para dibujarse: la medida falla y dice cuál («no se pudo armar: No se pudo leer el resumen
  de esta caja…»). Se le da en `escenario.mjs`.
- Una consulta solo se hace cuando hay filas (los nombres de quienes registraron cada movimiento): con el escenario vacío no
  ocurre, así que el candado no la ve. Una tienda de verdad pide algunas más que estos números.
- Next cambia cómo arma una pantalla (otro nombre para `unstable_cache`, otra forma de `cookies()`): hay que ajustar la simulación
  de ese archivo. `lib/consultas-por-peticion-next.test.ts` prueba contra el Next de verdad las dos cosas de las que depende el número.
- El Node del CI es anterior a 22.15 (no trae `module.registerHooks`): el medidor lo dice y no mide. Hoy `.nvmrc` pide 24.

### Los números de hoy

Medidos sobre el commit `7d4567194` más este ADR. «Informe» es la cuenta hecha a mano el 2026-12-22, leyendo el código.

| Pantalla | Consultas | Con la copia vacía | Informe |
|---|---|---|---|
| Marco | 11 | 11 | 11 |
| Inicio (`/`) | 48 | 48 | ~42 |
| Caja (`/caja`), abierta | 30 | 30 | ~38 |
| Vender (`/vender`) | 35 | 38 | ~35 |
| Existencias (`/inventario`) | 24 | 27 | ~35 |
| Recibir (`/recibir`) | 18 | 21 | ~29 |
| Productos (`/productos`) | 17 | 18 | ~26 |
| Traslados (`/inventario/traslados`) | 11 | 11 | ~26 |

El marco y Vender coinciden con el informe. Inicio da más (48 contra ~42). Las otras cinco dan menos: una parte son lecturas que
solo ocurren con filas (en Caja el informe contó `fn_nombres_personas` cinco veces; con este escenario son dos). El informe no guardó
la lista de consultas de cada pantalla, así que la diferencia no se pudo cotejar una por una.

Con este escenario ninguna pantalla repite una lectura idéntica: las tablas que aparecen dos veces (`colores` en Vender) se piden
con columnas o filtros distintos, y por eso viajan las dos. Sin tope, Caja lanza 16 consultas a la vez y Vender 15.

## Cómo se verificó

Todo en local, sin navegador y sin base.

**El contador (parte 1)**

- `lib/consultas-por-peticion.test.ts` (43 casos con los del tope): qué nombre lleva cada consulta, que la promesa devuelta es la
  misma y el cuerpo queda sin leer, las idénticas, y con `supabase-js` de verdad que la línea no lleva el DNI, la búsqueda ni el id
  que sí viajaron hacia la base.
- `lib/consultas-por-peticion-servidor.test.ts` (17 casos, Next de mentira): una medición por petición, el umbral, `after` una sola
  vez, y qué pasa cuando `after` o `headers()` lanzan.
- `lib/consultas-por-peticion-next.test.ts` (10 casos, Next y React de verdad): la llave, dos peticiones a la vez sin mezclarse, la
  línea después de cerrar la respuesta, y las lecturas idénticas dentro y fuera de un armado.

**El tope (parte 2)**

- En `lib/consultas-por-peticion.test.ts`, «el tope de consultas a la vez» (16 casos): nunca más de N en vuelo, también respondiendo
  en desorden; la fila sale en el orden pedido; una que falla, una que el `fetch` rechaza en el acto y una cancelada dejan su turno;
  una consulta que espera a otra no se traba; la que esperó sale en su contexto; apagado (sin valor, `0`, negativo, con decimales)
  las 40 salen en el acto con la promesa de su `fetch`; y con `supabase-js` de verdad, 12 consultas con tope 4 llegan de a 4.
- **Control por mutación**, con el tope roto a propósito: si no frena, 10 pruebas en rojo; si la fila sale al revés, 4; si una
  consulta que falla no deja su turno, 2.
- En las otras dos: la variable, una fila por petición, las dos cosas apagadas, y dentro de una petición de Next de verdad las
  cinco consultas viajan de a dos y cada una ve los encabezados de su petición.
- **Con las pantallas de verdad.** Armadas con el medidor de la parte 3 y el tope en 1, en 2 y en 8, las 8 pantallas se arman
  completas, piden exactamente las mismas consultas que sin tope y nunca pasan del tope (Caja lanza 16 a la vez sin él). El caso con
  el tope en 2 quedó como prueba en `scripts/rendimiento/consultas.test.mjs`.

**El presupuesto (parte 3)**

- `node --test scripts/rendimiento/consultas.test.mjs` (7 casos, 12 s): las 8 pantallas se arman con el escenario y quedan dentro de
  lo aceptado; lo que dice el contador cuadra con lo que le llegó a la base de mentira en las 8, con la copia vacía y con la copia
  guardada.
- **El control.** `scripts/rendimiento/consultas/control/` es una pantalla hecha para esto, con las piezas de una de verdad (su
  layout, `createClient`, `cache()`, la copia por versión, un Server Component de adentro, una lectura idéntica). Pide 6 consultas
  y 7 con la copia vacía. Con `?deMas=1` un componente de adentro pide una más, y el candado sale en rojo:
  `✗ control: 7 consultas (aceptadas 6); de más: fn_nombres_personas → excede`.
- **Una pantalla que falla a medias no ensucia a la siguiente.** La petición simulada viaja con el contexto, como en Next: lo que
  una pantalla dejó corriendo al fallar sigue siendo suyo. Control: con la petición guardada en una variable suelta (como estuvo en
  la primera versión del medidor), esa prueba sale en rojo, porque las lecturas sueltas se le cuentan a la pantalla siguiente.
- `apps/web/lib/presupuesto-consultas.test.ts` (16 casos, medio segundo): qué frena y qué no, el mensaje, y que `consultas.json`
  tenga un número por pantalla con sus cuentas cuadradas.
- Tres corridas seguidas, con el huso y el idioma de la terminal cambiados, dan los mismos números.

**El conjunto**

- Con el contador solo (el primer commit), la suite entera de la web pasó: 1.045 archivos, 170.817 pruebas. Ahí salió en rojo un
  vigía (`lib/catch-pagina-dinamica.test.ts`: un `try` alrededor de `headers()`), y se corrigió.
- Con el tope y el presupuesto la suite entera no se volvió a correr: la máquina se quedó sin memoria ese día. Se corrieron estas
  pruebas y los vigías que miran `lib/` (`relleno-silencioso`, `catch-pagina-dinamica`, `arquitectura-cliente-servidor`,
  `antes-de-declarar`), `eslint` de los archivos tocados y el chequeo de tipos de la web.

## Qué queda sin verificar

- **No se probó en un navegador ni con `next dev`** (regla de esta tanda). Las pruebas usan las fábricas de petición de Next y su
  armado de pantallas, no su servidor. Que la línea aparezca al abrir Caja, y que dé el número de `consultas.json` con una tienda
  vacía, lo ve quien integra.
- **Si el tope gana.** No se midió: para eso es el experimento. En local no hay 2 núcleos compartidos ni el pool de PostgREST de
  producción, así que una medida de aquí no diría nada.
- **El costo del contador en producción.** Por consulta son unas sumas, dos lecturas del reloj y, en una lectura, armar una llave
  de texto con su dirección y sus encabezados.
- **Sentry guarda cada `console.*` del servidor como miga del pedido** (`limpiarMiga` le deja el texto). En producción esta línea se
  escribe cuando la respuesta ya salió, así que solo acompañaría a un error posterior de la misma petición. Lleva una ruta sin
  datos, nombres de tabla y números. Para que no quede ni como miga hay que filtrarla en `lib/errores-reglas.ts`, que es de ADR-0424.
- **El medidor no corrió con Node 24**, que es el del CI: en esta máquina solo hay Node 26. `module.registerHooks` existe desde
  22.15, pero la primera corrida del CI es la que lo confirma.
- **Knip y la suite entera con los tres commits** no se corrieron. Los archivos nuevos de `scripts/` son `.mjs` sin dependencias de
  paquetes, y la pantalla de control es `.tsx` para que Knip no la lea (importa `@/…`, que desde la raíz no resuelve).

## Lo construido

| Pieza | Archivo |
|---|---|
| El contador y el tope (lógica pura) | `apps/web/lib/consultas-por-peticion.ts` |
| A qué petición pertenece cada consulta, y la línea | `apps/web/lib/consultas-por-peticion-servidor.ts` |
| Dónde se conecta | `apps/web/lib/supabase/server.ts`, `apps/web/lib/copia-por-version.ts` |
| Sus pruebas | `apps/web/lib/consultas-por-peticion.test.ts`, `…-servidor.test.ts`, `…-next.test.ts` |
| El presupuesto: medir, comparar, aceptar | `scripts/rendimiento/consultas.mjs`, `consultas.json` |
| Cargar una pantalla sin Next | `scripts/rendimiento/consultas/cargador.mjs`, `recorrer.mjs`, `medir.mjs` |
| Next y React, simulados | `consultas/next-headers.mjs`, `next-navigation.mjs`, `next-cache.mjs`, `next-server.mjs`, `react-cache.mjs`, `peticion.mjs`, `cliente.mjs` |
| La base de mentira y el escenario | `consultas/base.mjs`, `consultas/escenario.mjs` |
| La pantalla de control | `consultas/control/` |
| Sus pruebas | `scripts/rendimiento/consultas.test.mjs`, `apps/web/lib/presupuesto-consultas.test.ts` |

## Para quien integra

- **El paso del CI** (`.github/workflows/ci.yml`, job «Tipos y candados», después de «Escáneres de rendimiento y observabilidad»):
  ```yaml
        - name: Presupuesto de consultas por pantalla
          if: ${{ !cancelled() && steps.instalar.outcome == 'success' }}
          run: node --test scripts/rendimiento/consultas.test.mjs
  ```
- **Los comandos** (`package.json` de la raíz, junto a `rendimiento:aceptar`):
  ```json
  "rendimiento:consultas": "node scripts/rendimiento/consultas.mjs",
  "rendimiento:consultas:aceptar": "node scripts/rendimiento/consultas.mjs --aceptar",
  ```
- **Los números se vuelven a aceptar** después de juntar las ramas que bajan consultas: `node scripts/rendimiento/consultas.mjs --aceptar`.
