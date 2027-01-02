# La tormenta

La prueba de carga que reproduce la caída de la base del 2026-12-30 (ADR-0786). Son dos archivos: `scripts/carga/tormenta.mjs`, el
conductor, y `scripts/carga/tormenta-guion.mjs`, que dice qué lecturas lanza cada pantalla de Finanzas (si la web cambia lo que
pide, se cambia ahí). Su lógica pura se prueba con `node --test scripts/carga/tormenta.test.mjs` (no necesita base).

## Qué caída reproduce

Unas pocas aperturas seguidas de pantallas de Finanzas lanzaron decenas de lecturas pesadas a una base de 2 núcleos y ~4 GB. Cada
una rearma el libro diario del mes, nada les ponía fila, y cada conexión de la API que las atendió se quedó con memoria que no
devuelve mientras viva. Todo indica que la máquina se quedó sin memoria: dejó de responder, también a lo liviano (el pulso, la
caja, cobrar).

La tormenta hace eso mismo contra una base aparte: hace de pool de la API (N conexiones, fila en orden de llegada, 10 s de espera
por una conexión, 8 s de tope por consulta), abre las pantallas de Finanzas siguiendo un guion (cada apertura lanza las lecturas
de esa pantalla como hoy las pide la web, más la pregunta de «Te toca») y, mientras tanto, mide por el mismo pool un control
liviano cada 250 ms y una venta de control cada 2 s (la venta se deshace: no guarda nada).

## Cómo se prepara

Una base propia, nunca la del stack local que comparten las otras sesiones (el conductor se niega a correr ahí):

```sh
T=/tmp/cayla-tormenta && mkdir -p $T && git archive HEAD supabase | tar -x -C $T     # lo commiteado de la rama
cp $T/supabase/0000_local_stub_dynamic.sql.example $T/supabase/migrations/0000_local_stub_dynamic.sql
# Otro nombre y otros puertos (la base queda en el 54722), para que no choque con el stack de siempre. En Linux: `sed -i -e …`.
sed -i '' -e 's/^project_id = "cayla-retail"/project_id = "cayla-tormenta"/' -e 's/= 544\([0-9][0-9]\)$/= 547\1/' $T/supabase/config.toml
(cd $T && npx supabase@2.118.0 start -x gotrue,kong,mailpit,postgres-meta,postgrest,storage-api,studio)   # solo la base

node scripts/carga/tormenta.mjs --preparar
node scripts/carga/tormenta.mjs --calibrar
```

`--preparar` hace cuatro cosas, y se puede repetir:

1. Le pone al contenedor los límites de producción: 2 núcleos, 4 GB sin intercambio y los ajustes de Postgres de una máquina de
   ese tamaño (`MAQUINA`, en el conductor).
2. Copia la base limpia (`postgres`) a `cayla_tormenta`. La limpia no se toca: de ella sale cada copia nueva.
3. Carga el volumen: la escena «como producción» de `scripts/pruebas/_escena_comprobacion_balance.mjs`, con la actividad
   multiplicada por `--actividad` (4 si no se dice). No es el volumen de producción: es el que hace que cada lectura le cueste a
   esta máquina lo que cuesta allá, porque sus núcleos son más rápidos. Con otra máquina, se calibra de nuevo.
4. Toma la foto del diario de los meses terminados y la deja encendida, como en producción: solo el mes en curso se arma en vivo.

El volumen es relativo a hoy. **Si cambia el mes, hay que preparar de nuevo**: el mes que era «en curso» pasa a leerse de su foto
y el mes nuevo está vacío.

`--calibrar` mide cada lectura del guion sola, con la cuenta del líder: cuánto tarda, y cuántas veces arma el diario y el libro del
dinero. Sirve para comparar con lo medido en producción y para saber qué lecturas son pesadas (`PESADAS`, en el guion).

Para probar una migración que todavía no está en la rama, se aplica a la copia (y otra vez después de cada `--preparar`):

```sh
docker exec -i supabase_db_cayla-tormenta psql -U postgres -d cayla_tormenta -v ON_ERROR_STOP=1 -1 -f - < supabase/migrations/<archivo>.sql
```

## Cómo se corre

Las dos corridas de referencia, con la base como está hoy (pool de 40, sin cupo):

```sh
node scripts/carga/tormenta.mjs --guion 30-dic --pool 40 --vueltas 2      # la que reproduce la caída: cae por memoria (~5 min)
node scripts/carga/tormenta.mjs --guion tres-computadoras --pool 40       # la corta (~1 min y medio)
```

`pnpm carga:tormenta …` es lo mismo. La referencia del guion `30-dic` va con **dos vueltas** porque el día de la caída las
conexiones no estaban recién abiertas: llevaban un rato atendiendo Finanzas y ya tenían memoria retenida. Con una sola vuelta y el
pool limpio la máquina queda al filo de su memoria y unas veces la pasa y otras no; con el pool ya usado, se queda sin memoria.

- `--guion 30-dic`: las catorce aperturas de la tarde de la caída, con sus segundos. Una vuelta dura unos dos minutos y medio.
- `--guion tres-computadoras`: cada pantalla de Finanzas abierta tres veces a la vez, una pantalla cada 15 s.
- `--vueltas 2`: el guion dos veces seguidas con el mismo pool (1 si no se dice).
- `--pool`: cuántas conexiones tiene la API. `--json <archivo>`: todo lo medido, llamada por llamada y segundo a segundo.
- `--a-la-vez-por-apertura N`: cada petición (la página, y aparte la de «Te toca») manda como mucho N lecturas suyas a la vez y las
  demás esperan su turno en orden, como el tope `CONSULTAS_A_LA_VEZ` de la web (ADR-0767). Sin esta marca no hay tope.
- `--sin-reintentos`: ante un rechazo del cupo de lecturas pesadas (PT429) no insiste. Sin esta marca hace lo que la web
  (`apps/web/lib/lectura-ocupada.ts`): fila local por petición, una prueba a la vez y en orden (la que no vuelve en 250 ms se da por
  admitida y deja probar a la siguiente), espera que crece, 20 s de plazo.
- `--te-toca nunca`: las aperturas no lanzan la pregunta de «Te toca».
- `--contenedor` y `--base`: otra base que no sea `cayla_tormenta` en `supabase_db_cayla-tormenta`.

## Cómo se lee

Sale con código 0 si el veredicto es VERDE y 1 si es ROJO. Es ROJO si pasa cualquiera de estas (`UMBRALES`, en el conductor):

| Criterio | Límite |
|---|---|
| Algún control (liviano o venta) falla | ninguno |
| Algún control tarda, contando su espera por una conexión | más de 2 s |
| El p95 del control liviano | más de 500 ms |
| Una lectura, pesada o liviana, se corta por tiempo (57014) | ninguna |
| Una lectura se queda sin conexión (10 s esperando una del pool) | ninguna |
| Una lectura se queda sin lugar: el cupo la rechazó (PT429) y venció su plazo de 20 s sin entrar | ninguna |
| La memoria del contenedor, sin la caché de archivos que se puede soltar | 95 % de su tope, o que el sistema mate un proceso |
| Postgres se reinicia, pierde un proceso o corta conexiones | nunca |

Una lectura cortada a los 8 s es trabajo perdido y un panel caído para quien abrió la pantalla: por eso cuenta aunque sea pesada.
Una lectura que el cupo rechaza y que **entra al reintentar dentro de su plazo no es falla**: es el cupo haciendo su trabajo. El
informe da las tres cuentas por separado (cortadas por tiempo, sin conexión y sin lugar) y, aparte, cuántas entraron tras un rechazo.

Lo que conviene mirar además del color:

- **La memoria que queda al terminar**, por conexión del pool. Es lo que con más probabilidad tumbó a producción: crece con cada
  lectura pesada que una conexión atiende y no baja hasta que la conexión se cierra. Con menos conexiones, menos memoria retenida.
- **El cupo**: el informe dice si la base tiene el cupo de lecturas pesadas y si está encendido. Con el cupo, una lectura pesada o
  termina o se rechaza y vuelve a pedirse: ya no debería cortarse por tiempo.
- **Los avisos**: si el contenedor no tiene los límites de producción, o la foto del diario está apagada, el veredicto no dice nada.

Lo que la tormenta no imita: el resto del tráfico del día, los otros servicios que comparten la máquina de producción (allá
Postgres no tiene toda la memoria para él) y el intercambio a disco. El pool empieza limpio en cada corrida: por eso la referencia
del `30-dic` da dos vueltas.

## Bajarla

```sh
(cd /tmp/cayla-tormenta && npx supabase@2.118.0 stop --no-backup)   # baja el contenedor y borra sus datos
rm -rf /tmp/cayla-tormenta
```
