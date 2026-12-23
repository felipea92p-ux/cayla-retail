# ADR-0757 — Los trabajos de fondo terminan siempre, avisan si no, y escriben solo lo que cambió

- **Fecha:** 2026-12-22 · **Estado:** construido en una rama local; **nada pegado en producción todavía**. Tres migraciones
  (`20261223010000`, `20261223011000`, `20261223012000`) y un cambio de la web (las rutas `/api/salud/invariantes` y `/api/salud/rendimiento`).
- **Nace de:** los hallazgos **H9** (el control de invariantes se corta) y **H10** (los trabajos de fondo reescriben tablas enteras) de
  `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`. Felipe aprobó corregir los 13 hallazgos del informe.
- **Relacionados:** ADR-0632 (el vigía diario de invariantes), ADR-0633 (la foto del diario por mes), ADR-0656 (el vigía de
  rendimiento), ADR-0622 (reescribir sin cambiar una respuesta, con candado md5), ADR-0424 (Sentry), ADR-0322 (el Observatorio).

## El problema

Tres trabajos corren solos contra la base, y los tres tenían el mismo defecto: **hacían todo de una vez, cambiara algo o no.**

| Trabajo | Cada cuánto | Lo medido en producción (40 días) |
|---|---|---|
| El vigía de invariantes (`fn_correr_invariantes`) | 1 vez al día | Terminó 31 veces (5,75 s de media, 7,9 s la peor, 268 mil bloques). **Unas 9 no terminó**: PostgREST corta a los 8 s, la transacción se deshace entera y no queda ni una fila. Nadie se enteró |
| La foto del diario (`rehacer_fotos_diario`) | 5 minutos, y todas a las 4:00 | 11.626 llamadas y **1,6 GB** de registro de escritura. `diario_foto_lineas` tiene 22 mil filas y lleva 4,9 millones de inserciones y otros tantos borrados |
| El vigía de rendimiento (`fn_foto_rendimiento`) | 1 hora | 936 llamadas, **691 MB** de registro y 4,3 MB de archivos temporales por llamada. `rendimiento_estado` (1.153 filas) se reescribe entera; `rendimiento_fotos` ya es la tabla más pesada de la base (97 mil filas, 30 MB) y crece ~0,75 MB por día sin tope |

Entre la foto del diario y el vigía de rendimiento escriben cerca del 60 % de todo lo que escribe una base de 235 MB.

Todo se midió en una copia de `main` con un año de operación (`scripts/carga/01_volumen.sql`: 131 mil ventas, 407 mil movimientos,
144 mil filas de stock, 12 meses de fotos del diario con 617 mil líneas). La máquina estuvo muy cargada durante las mediciones: valen
los **bloques, las filas escritas y los bytes de registro**; los milisegundos son de referencia.

## Parte 1 — El vigía de invariantes termina siempre, y avisa si no (`20261223010000`)

### Dónde se iba el tiempo

Cada invariante medida con el envoltorio de la función, con un año de datos:

| Invariante | Tiempo | Bloques | Por qué |
|---|---|---|---|
| INV-29, la foto del diario contra el diario en vivo | 37,5 s | 1,46 millones | Arma el diario de **todos** los meses con foto en una sola sentencia: un mes más cada mes |
| INV-23, el stock por dueño | 11,2 s | 2,02 millones | Llama a `fn_reparto_de_la_fila` y a `fn_sede_con_dos_empresas` **por cada fila de `stock`** (144 mil veces) |
| INV-10, movimientos sin responsable | 1,8 s | 9 mil | En la copia, los 407 mil movimientos sintéticos no tienen responsable (en producción son 9): no cuenta |
| INV-02, INV-22, INV-03, INV-01, INV-07 | 0,2 a 0,7 s cada una | 16 mil a 398 mil | Recorren ventas y movimientos enteros; crecen despacio |
| Las otras 20 que se miran | menos de 0,1 s cada una | | |

Sumadas, 52,8 s: INV-29 e INV-23 son el 92 %. La corrida entera en una llamada, con la máquina cargada y guardando sus resultados:
110 s y 8,4 millones de bloques.

DECIDÍ:

1. **Una ronda por pasos.** El trabajo programado ya no llama a una función que mira todo: abre una ronda
   (`fn_invariantes_abrir_ronda`), mira **una invariante por llamada** (`fn_correr_invariante(ronda, invariante, parte)`) y cierra
   (`fn_invariantes_cerrar_ronda(ronda, sin_mirar)`). Cada llamada es su propia transacción con su propio tope de tiempo: una lenta ya no
   tumba a las demás. La ruta (`lib/vigia-invariantes-ronda.ts`) las recorre de a una, nunca en paralelo, con 240 s de presupuesto
   (`maxDuration = 300`); lo que se corta o no llega a su turno se le dice a la base al cerrar.
2. **Queda escrito.** `invariantes_rondas`: una fila por ronda, con cuándo empezó, cuándo terminó, qué le tocaba mirar (`plan`), qué no
   llegó a mirar por tiempo (`sin_mirar`) y con qué tope corrieron sus pasos (`tope`). `invariantes_corridas.ms`: cuánto tardó cada
   invariante. Las rondas de antes se copian de `invariantes_corridas` (todas terminaron: las que no, no dejaron filas) y cada fila queda
   atada a su ronda con una llave foránea.
3. **Lo que no se pudo mirar es `error`, no un estado nuevo.** Es exactamente «no se pudo mirar»: el Observatorio («Regla que el vigía no
   pudo mirar») y Sentry ya lo dicen, y la web publicada no conoce otro valor. Una apagada o una que necesita sesión sigue saliendo `omitida`.
4. **Una ronda es completa si terminó y no dejó nada sin mirar.** `fn_invariantes_estado` suma `ultima_completa_en`. «El vigía no corre» se
   cuenta desde ahí: si cada madrugada se corta la misma invariante, a las 26 h la lente dice «El vigía no corre» con la lista de lo que no
   se mira. Y **avisa a Sentry** (el canal que ya existe, ADR-0424) desde dos lugares: la ruta del vigía al cerrar su ronda, y la ruta de
   rendimiento, que corre **cada hora** y pregunta por el vigía (si la ruta del vigía ni siquiera llega a correr, alguien más lo dice).
   Los dos avisos llevan el mismo nombre, así que Sentry los junta en uno.
5. **INV-29 por partes, un mes por llamada.** Una invariante puede declarar sus partes (`invariantes.partes_sql`, `parte_sql`): la ruta mira
   una parte por llamada y la base las junta al final (la suma de las filas y la unión de las huellas). `fn_foto_del_diario_distinta(mes)`
   es `fn_fotos_del_diario_distintas()` para un mes. Su costo deja de depender de cuántos meses hay.
6. **INV-23 en una pasada.** `fn_stock_dueno_descuadres` lee `stock` y `stock_dueno` una vez, agrupa por prenda, sede y sububicación, y le
   pregunta a cada sede con reparto (no a cada fila) si tiene dos empresas. Las mismas filas, **2,02 millones de bloques → 1.781** (11,2 s
   → 0,2 s). La regla de `fn_reparto_de_la_fila` queda escrita en dos lugares: lo dice su comentario y lo vigila la prueba.
7. **Un tope propio de 60 s** en la definición de `fn_correr_invariantes` y de `fn_correr_invariante` (`set statement_timeout = '60s'`):
   PostgREST lo aplica a la transacción antes de llamar. No se puede probar en local (en `psql` ese ajuste no alarga una sentencia ya en
   curso). Por eso cada paso **anota el tope con que de verdad corrió** (`invariantes_rondas.tope`): se lee al día siguiente de pegar.
8. **Un tope de 1.000 huellas por invariante** (`fn_invariantes_tope`). El vigía sigue cada estado imposible uno por uno, por su huella;
   sirve para decenas. En la copia con volumen, INV-10 traía 406 mil: cada madrugada guardaba un arreglo de unos 14 MB en
   `invariantes_corridas`, 406 mil filas en `invariantes_conocidas`, y la resta «lo conocido que ya no aparece» era cuadrática (la segunda
   ronda no terminó en más de 5 minutos). Pasado el tope la invariante sale `error` diciendo cuántas filas la violan, sin guardar una sola
   huella: avisa cada madrugada hasta que se corrija la regla o el dato, o se apague. La resta se reescribió como conjunto (`except`).
   En producción la invariante que más tiene es INV-10, con 9.

DESCARTÉ:
- **Subir el tope del rol de PostgREST:** alargaría el corte de todas las pantallas, no solo el de este trabajo.
- **Un `set local statement_timeout` por invariante dentro de la función:** Postgres arma el reloj al empezar la sentencia de afuera; un
  cambio a media sentencia no lo mueve (lo dijo ADR-0632 y sigue siendo cierto). El único tope de verdad por invariante es que cada una
  sea su propia sentencia.
- **Mirar INV-29 solo algunos meses por noche:** cambia cuándo se entera Felipe de una foto mala. Por partes mira todos, cada noche.
- **Guardar las huellas en su propia tabla con índice:** con cien mil hallazgos serían cien mil filas por madrugada; el problema no es
  dónde se guardan, es que una lista de cien mil no se revisa una por una.
- **Un aviso nuevo (correo, WhatsApp, un issue):** ya hay dos canales que Felipe mira; el hueco era que nadie los disparaba.

SE ROMPE SI: alguien cambia la consulta de INV-29 sin cambiar su `parte_sql` (lo ataja `pruebas:vigia-invariantes-ronda`, que exige que
por partes y entera den lo mismo); Vercel deja de correr TODOS los trabajos programados a la vez (ni el vigía ni la ruta de cada hora
avisan: queda la lente del Observatorio, que se calcula al abrirla); o una invariante legítima pasa de 1.000 hallazgos conocidos (sale
`error` cada madrugada: hay que corregir su regla, como se hizo con INV-03).

**Después, con un año de datos y la máquina cargada:** una ronda por pasos mira las 31 en 42 llamadas (87 s en total). INV-29 son 12
llamadas, la más lenta de 6,3 s; INV-23, menos de 0,5 s; ninguna otra pasa de 3,3 s (salvo INV-10, que en esa copia cuenta 406 mil filas
en 15 s y sale `error` por el tope). Ningún paso se acerca a los 60 s, y solo el de INV-10, que en producción tiene 9 filas, pasa de 8.

## Parte 2 — La foto del diario escribe solo lo que cambió (`20261223011000`)

`tomar_foto_diario(mes)` borraba todas las líneas del mes y las volvía a insertar. La señal para no recalcular ya existía y se usa (las
marcas de `diario_vencido_marcas`: sin marcas, la vuelta de cada 5 minutos no toca nada). El costo estaba en dos lugares: cada marca
reescribía el mes entero (o todos, si era de configuración), y la vuelta de las 4:00 reescribía todos los meses, cambiara algo o no.

DECIDÍ:
1. **Comparar y escribir la diferencia, en una sola sentencia.** El diario del mes se arma una vez, se compara con lo guardado por el texto
   de la fila entera (`row(…)::text`: `10.5` y `10.50` son iguales para Postgres pero no son el mismo texto, y la foto tiene que quedar
   idéntica a la de antes), contando las copias de una línea repetida. Lo que es **la misma línea** (fecha, sede, asiento, regla, cuenta y
   origen) con otro monto o glosa se **cambia en su lugar**; lo nuevo se agrega; lo que sobra se quita. Sin diferencia no escribe nada: ni
   una línea, ni la fila de `diario_fotos`.
2. **Una comprobación al final de cada mes:** la cuenta y la suma de las huellas de lo guardado tienen que ser las del diario recién
   armado. Si no, la función aborta sin guardar nada (el mes queda vencido y `fn_diario` lo arma en vivo, como siempre). Es dinero.
3. **El mismo protocolo de vueltas** (ADR-0633): un candado para una sola vuelta a la vez, la marca más alta anotada al empezar, se borran
   solo las marcas que vio. Se suma un candado **por mes** en `tomar_foto_diario`: dos tomas del mismo mes a la vez podían duplicar líneas.
4. **Sin tabla temporal** (crearla escribe en el catálogo en cada llamada) y con 32 MB de memoria de trabajo propia: un mes se compara
   sin archivos temporales.
5. `diario_fotos.tomada_en` pasa a decir cuándo se **escribió** la foto por última vez. No lo lee ninguna función ni pantalla.

DESCARTÉ:
- **No recalcular la madrugada si no hay marcas:** la vuelta de las 4:00 existe para lo que ninguna marca ve (una regla que depende del
  día, una tabla que se escapó de la vigilancia). Se sigue armando todo; lo que cambia es que ya no escribe.
- **`except all`:** trata `10.5` y `10.50` como iguales; la foto dejaría de ser idéntica a la de antes.
- **Rediseñar la tabla con una llave por línea:** la leen las funciones de Finanzas, que otra tarea está tocando.

SE ROMPE SI: `fn_asientos` devuelve una columna más (la foto y la comparación nombran sus diez columnas) o alguien escribe en
`diario_foto_lineas` por fuera de estas dos funciones mientras se compara.

**Antes → después, con un año de datos (12 meses, 617 mil líneas):**

| Vuelta | Antes: filas escritas | Antes: registro | Después: filas | Después: registro |
|---|---|---|---|---|
| Cada 5 minutos, sin marcas | 0 | 0 | 0 | 0 |
| La madrugada, sin que nada cambie | 617.438 borradas y 617.438 insertadas | **262 MB** (1,86 millones de registros) | **0** | **0** |
| Una venta del mes pasado deja de contar | 54.000 borradas y 53.995 insertadas | 25,6 MB | **5 borradas** | 13,5 kB (8 registros) |
| Cambia el costo de una prenda (vence todos los meses) | 617.433 y 617.433 | 292,9 MB | 0 (el diario no cambió) | 0 |

La madrugada lee además 1,54 millones de bloques en vez de 4,99 millones, y ya no usa archivos temporales (antes, 346 MB). La tabla
pasaba de 102 MB a 201 MB con una sola vuelta de madrugada, hasta que el autovacuum limpiaba. Una salvedad medida: la vuelta que sigue a
un borrado masivo del algoritmo de antes todavía poda esas páginas al leerlas (en la copia, 7,3 MB una sola vez, sin tocar una fila); la
siguiente escribió 30 kB (4 páginas) y cero filas.

## Parte 3 — El vigía de rendimiento deja de reescribirse (`20261223012000`)

DECIDÍ:
1. **La memoria en el lugar.** `fn_foto_rendimiento` lee `pg_stat_statements` una vez y, en una sola sentencia, guarda la foto y pone al
   día `rendimiento_estado`: cambia las filas cuyas cifras cambiaron, agrega las nuevas y quita las que ya no están. La memoria queda
   **exactamente** como la dejaba el algoritmo de antes. Sin tabla temporal, y con 32 MB de memoria de trabajo propia: la lectura de
   `pg_stat_statements` (5.000 consultas con su texto) ya no va a un archivo temporal.
2. **La retención.** `fn_rendimiento_compactar(días)`, que llama la foto de cada hora (de a 3 días por llamada): deja **por hora los
   últimos 30 días** y, de ahí para atrás, **una fila por día** por función o tabla y rol. Lo compactado se marca en la corrida
   (`rendimiento_corridas.compactada_en`).
3. **El tiempo real también se mide.** Una función del esquema `realtime` llamada de entrada (`realtime.list_changes`, el 13 % del tiempo
   de la base) sale como `realtime_<función>` con el rol que la corre. El candado del `rol` de `rendimiento_fotos` deja pasar a un rol de
   Supabase **solo** con un nombre `realtime_…`. Lo de siempre se nombra igual: ninguna cifra que ya se mostraba cambia.
4. **Lo que ya existía y la memoria no conocía no deja fila la primera vez.** El día que se pega esto, `realtime.list_changes` lleva 40
   días contando: su primera foto le habría cargado a una hora 4,1 millones de llamadas. Entra a la memoria y desde la foto siguiente se
   resta como cualquiera. Una consulta de verdad nueva se sigue contando entera, como siempre.

**La retención borra telemetría vieja, a propósito.** No es un dato del negocio: son mediciones de cuánto tardó cada función. De un día
de hace más de 30 se pierde **el detalle por hora**. Se conserva, exacto: las llamadas, los milisegundos, las filas y los bloques del día
(son sumas), el récord del día (el mayor `ms_max`) y de cuándo a cuándo cubre. `fn_rendimiento_antes_despues` no cambia. Para un pegado
de los últimos 30 días, con su ventana dentro de esos 30 días, da exactamente lo mismo; para uno más viejo, el día del pegado ya no se
puede partir en antes y después (queda fuera de los dos lados, como ya pasaba con la hora del pegado).

**Cuánto borra la primera corrida.** Lo de más de 30 días. Al 2026-12-22 las fotos empiezan el 2026-11-13: son unos 9 días, a ~2.400
filas por día, del orden de **22 mil filas por hora que pasan a ser unos cientos por día**, de las 97 mil. Compacta 3 días por hora, así
que termina en unas 3 horas. La cifra exacta se cuenta antes de pegar (solo lectura):

```sql
select count(*) as filas_por_hora_que_se_van,
       count(distinct (f.hasta at time zone 'America/Lima')::date) as dias,
       (select count(*) from (select 1 from retail.rendimiento_fotos g
                               where (g.hasta at time zone 'America/Lima')::date < (now() at time zone 'America/Lima')::date - 30
                               group by (g.hasta at time zone 'America/Lima')::date, g.nombre, g.tipo, g.rol) x) as filas_por_dia_que_quedan
  from retail.rendimiento_fotos f
 where (f.hasta at time zone 'America/Lima')::date < (now() at time zone 'America/Lima')::date - 30;
```

De ahí en adelante la tabla deja de crecer ~2.400 filas por día: se queda en los 30 días por hora más unos cientos por día.

DESCARTÉ: borrar lo viejo sin resumir (se pierde comparar un pegado de hace dos meses); particionar por mes (con menos de cien mil filas
no gana nada); guardar el texto o el `queryid` de la consulta de tiempo real (el vigía guarda solo nombres y números).

SE ROMPE SI: Supabase cambia el nombre del esquema `realtime` o deja de llamar a sus funciones de entrada (dejaría de salir, sin error); o
alguien lee `rendimiento_fotos` esperando una fila por hora en fechas viejas (lo dice `compactada_en`).

**Antes → después**, con un `pg_stat_statements` de prueba del tamaño de producción (1.153 consultas medidas; en la hora cambian 313,
entran 20 y salen 10):

| | Antes | Después |
|---|---|---|
| Filas de la memoria escritas en la hora | 1.163 insertadas y 1.153 borradas | 20 insertadas, 313 cambiadas y 10 borradas |
| Registro de escritura de la foto | 467 kB (4.237 registros) | 163 kB (1.458 registros) |
| Archivos temporales (con el `pg_stat_statements` local, 4.813 consultas) | 3,3 MB | 0 |
| La memoria y la foto | | idénticas (md5) |

Lo que queda del registro son las filas de historia de esa hora (164 en la prueba), que es lo que el vigía tiene que guardar.

## Cómo se verificó

| Prueba | Qué exige | Casos |
|---|---|---|
| `scripts/pruebas/vigia_invariantes_ronda.mjs` (nueva) | Por pasos = de una llamada, invariante por invariante (md5 de estado, total, nuevas y huellas); INV-29 por partes = entera; una lenta no tumba a las demás y queda marcada; una ronda vieja hace saltar el aviso; el tope de 1.000; el protocolo; quién puede; INV-23 = la de antes con cada tipo de descuadre; con `safeupdate` cargado | 45, con 4 controles |
| `scripts/pruebas/foto_diario_diferencia.mjs` (nueva) | La foto queda idéntica (md5 de la tabla ordenada) a la del algoritmo de antes tras una venta nueva, una anulada, un gasto, una devolución, un mes vacío y el cambio de mes; sin cambios no escribe nada; la misma línea se cambia en su lugar; la red aborta; dos a la vez; con `safeupdate` | 28, con 2 controles |
| `scripts/pruebas/vigia_rendimiento_retencion.mjs` (nueva) | La memoria es la de antes y lo que no cambió no se reescribe; lo que ya existía no deja fila la primera vez; el tiempo real; la retención conserva las sumas y no toca los últimos 30 días; con `safeupdate` | 29, con 4 controles |
| `vigia_invariantes.mjs`, `foto_diario.mjs`, `vigia_rendimiento.mjs` (puestas al día) | Pegan además la migración nueva: sin eso devolvían las funciones a su primera versión y probaban un cuerpo que ya no es el de la base | 23, 48 y 25 |

Cada control rompe algo a propósito dentro de la transacción y exige que la comparación salga roja.

## Lo que no se pudo verificar

- **Que el PostgREST de producción aplique el tope de 60 s de la función.** Después de la primera madrugada con la web nueva:
  `select empezo_en, termino_en, modo, tope, sin_mirar from retail.invariantes_rondas order by empezo_en desc limit 3;`. `tope = '1min'`
  (o `60s`): lo aplica. `tope = '8s'`: no; cada paso tiene los 8 s del rol, que con INV-23 reescrita e INV-29 por meses alcanzan.
- **Cuánto tarda cada invariante en producción.** Desde la primera ronda:
  `select invariante_id, estado, ms from retail.invariantes_corridas where corrida_id = (select id from retail.invariantes_rondas order by empezo_en desc limit 1) order by ms desc nulls last;`
- **El rol y el texto con que corre `realtime.list_changes` en producción.** La regla no depende del rol. Para verlo:
  `select r.rolname, left(s.query, 80), s.calls from extensions.pg_stat_statements s join pg_roles r on r.oid = s.userid where s.query ~ 'realtime\.' order by s.calls desc limit 5;`
- **El techo de `maxDuration` del plan de Vercel.** La ruta pide 300 s; `/api/fotos/catalogo` ya usa 150.
- **La pantalla.** El Observatorio no se abrió en el navegador: la lente no cambia de texto, solo desde cuándo cuenta.

## Cómo se pega (cada una por separado, en el SQL Editor de cayla-dynamic)

1. `20261223010000_vigia_de_invariantes_por_pasos.sql`, entera. Termina en «QUEDÓ BIEN».
2. `20261223011000_foto_del_diario_escribe_lo_que_cambio.sql`, entera.
3. `20261223012000_vigia_de_rendimiento_sin_reescribirse.sql`: **PARTE 1** (las tablas) y después **PARTE 2** (las funciones).

Las tres llevan candado md5: si una función no tiene en la base el cuerpo de `main` ni el de la migración, abortan sin cambiar nada. Se
pegan **antes** de publicar la web; la web publicada hoy sigue funcionando con ellas. La web nueva publicada antes de pegar también: si la
base no tiene la ronda por pasos, corre como antes.

## Lo que queda (decide Felipe)

- **INV-29 y la vuelta de las 4:00 arman el mismo diario con media hora de diferencia.** Si la vuelta de las 4:00 (que ya compara) anotara
  qué meses encontró distintos, INV-29 podría leer eso en vez de volver a armarlos. Cambia el orden de los trabajos y quién avisa.
- **La vuelta que rehace las fotos sigue siendo una sola llamada.** Con un año de datos arma los 12 meses en 52 s (y hasta 210 s con la
  máquina cargada): no entra en los 8 s. En producción hoy son 3 meses chicos. Antes de que crezca: el tope de 60 s en esa función, o un
  mes por llamada como INV-29.
- **El texto de la lente.** Cuando hay rondas incompletas, «Última revisión hace N h» cuenta desde la última **completa**. Diría mejor
  «Última revisión completa hace N h».
