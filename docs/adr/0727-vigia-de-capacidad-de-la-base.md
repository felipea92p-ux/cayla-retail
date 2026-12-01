# ADR-0727 — Un vigía avisa cuando a la base le falta memoria, CPU, conexiones o disco

- **Fecha:** 2026-11-30 · **Estado:** propuesto. Felipe pidió el vigía el 2026-11-30 («Sí, el vigía», después de elegirlo entre cuatro
  arreglos). Construido en la rama `claude/supabase-database-state-2e2b3e`. Número reservado con `pnpm reservar adr` (ADR-0381). Sin
  migración: no toca la base, solo la lee desde afuera. Lo enciende Felipe (ver «Lo que falta y es de Felipe»).
- **Sigue a:** ADR-0450 (el vigía de salud: ¿responde la base?), ADR-0425 (el Vigía de Vercel, de donde viene el patrón), CLAUDE.md
  principio 9 («todo puede fallar»).

## El problema

El 2026-11-30 el panel de Supabase pintó la tarjeta **«Memory commitment: 3,48 GB — PROBLEMATIC»**, con picos de ~4,2 GB contra una línea
de 4,77 GB. No había forma de saber si era grave sin abrir la base a mano. Medido ese día (todo de solo lectura):

| Qué | Cifra | De dónde |
|---|---|---|
| RAM de la máquina (Medium) | 4,05 GB | `node_memory_MemTotal_bytes`, Metrics API |
| **Libre de verdad** | 2,73 GB a media tarde, 1,6 GB más tarde | `node_memory_MemAvailable_bytes` |
| Prometida a los procesos / su tope | 94 % a media tarde; **105 % una hora después, con 60 % de la memoria libre** | `node_memory_Committed_AS_bytes` / `node_memory_CommitLimit_bytes` (tope 3,10 GB) |
| Caché compartida reservada / usada | 1 GB / 207 MB | `shared_buffers` / `node_memory_Shmem_bytes` (la base pesa 190 MB) |
| Una conexión de PostgREST | 10 MB típica, 23 MB tocando las 510 tablas | `pg_backend_memory_contexts` de una conexión que repitió sus consultas |
| Conexiones abiertas / tope | 58 / 120 | `pg_stat_database_num_backends` / `max_connections` |
| Disco de datos (`/data`) | 1,5 GB libres de 2,1 GB (73 %) | `node_filesystem_*_bytes` |
| CPU | 3 % de promedio en 18 días; carga de 15 min 0,17 con 2 núcleos | `pg_stat_statements`, `node_load15` |
| «out of memory» en 24 h | 0 | `query_logs` |

Dos lecturas de la misma tarjeta, y las dos tienen parte de razón:

- **Supabase la documenta como aviso adelantado de un «out of memory»** («Reports ▸ Memory commitment»): cruzar el tope de forma sostenida es
  «vivir de prestado», y lo que la hace subir son olas de conexiones o consultas grandes a la vez.
- **Pero en esta máquina el tope no se hace cumplir.** `Committed_AS` es lo que el núcleo de Linux prometió a los procesos, no lo que ocupan.
  La misma tarde pasó de 94 % a 105 % de su tope con el 60 % de la RAM libre y sin un solo error: si el núcleo lo hiciera cumplir, no podría
  pasarlo (los pedidos de memoria fallarían). El tope de la lista (3,10 GB) tampoco coincide con la línea roja del gráfico (~4,2 GB); no se
  averiguó por qué.

Mirar esa tarjeta sola asusta sin motivo; no mirar nada deja pasar el día en que de verdad falte. Lo que faltaba era **una alarma que mire las
cifras que importan, cada una con su umbral, y calle lo demás.**

## La decisión

**Un vigía en GitHub Actions** (`.github/workflows/vigia-capacidad.yml`, lógica y pruebas en `scripts/ci/vigia-capacidad.mjs`), igual al de
salud: cada 15 minutos lee la Metrics API de Supabase y mira cinco cifras, todas como **proporción** para que sigan valiendo si la máquina
crece:

| Cifra | Métrica | Alarma | Calma |
|---|---|---|---|
| Memoria libre de verdad | `MemAvailable / MemTotal` | bajo 15 % | desde 20 % |
| Memoria comprometida | `Committed_AS / CommitLimit` | **solo informa** | — |
| Carga de la CPU | `node_load15 / núcleos` | desde 100 % | hasta 80 % |
| Conexiones | `pg_stat_database_num_backends / tope` | desde 80 % | hasta 70 % |
| Disco libre | `avail / size` de `/data` | bajo 10 % | desde 15 % |

- **Un aviso por episodio.** Si alguna cifra cruza su alarma, abre el aviso «Base al límite (vigía de capacidad)» con todas las cifras y qué
  mirar de lo que cruzó, y deja la corrida en rojo (GitHub manda el correo). Mientras siga abierto no repite.
- **Se cierra solo en calma.** El hueco entre alarma y calma evita que una cifra que baila en el borde abra y cierre avisos cada 15 minutos.
- **La comprometida solo informa.** Se escribe en cada corrida (la tendencia queda en los resúmenes de Actions) pero no abre avisos ni impide
  cerrarlos: pasa su tope casi a diario sin fallar, y una alarma ahí sonaría todas las tardes. El riesgo de quedarse sin memoria lo dice la
  memoria libre. Primero se empezó con la alarma al 100 %; la prueba contra producción del mismo día la hizo sonar con la base sana, y se
  cambió. Si algún día se quiere que avise, el umbral se elige mirando su historia, no a ojo.
- **El disco avisa bajo 10 % libre** porque Supabase lo agranda solo al llegar a 90 % usado (como mucho una vez cada 6 horas): si sigue bajo
  10 %, es que no alcanzó.
- **La CPU es la de 15 minutos.** Un pico de un minuto (una migración pegada, el respaldo nocturno) no debe despertar a nadie. `node_load15`
  ya es un promedio y no necesita guardar nada entre corridas. Es una aproximación: Linux cuenta lo que espera CPU y lo que espera disco.
- **El tope de conexiones sale de la RAM.** La lista no trae `max_connections`; se usa la tabla de Supabase por tamaño de máquina
  (`TOPE_POR_MEMORIA`: Micro 60, Small 90 y Medium 120 están medidos en producción), y si algún día la lista lo trae, manda ese.
- **Lo que no le toca no lo avisa.** Si la lista de métricas no contesta, lo anota y queda en verde: la caída la avisa el vigía de salud
  (ADR-0450). Si una cifra no viene, queda «sin dato», no abre aviso y se arregla el vigía. Si Supabase rechaza la llave (401/403), abre otro
  aviso, «Vigía de capacidad sin llave», una sola vez.
- **El repo es público.** Los avisos y el registro llevan proporciones, tamaños y frases fijas: nunca la dirección, la referencia ni la llave.

### Por qué así y no de otra forma

- **No la tarjeta de Supabase sola.** Mide una cosa, con un umbral que en esta máquina se roza todos los días.
- **No Grafana Cloud** (la integración de un clic de Supabase). Es otra cuenta y otro panel que alguien tiene que mirar; el vigía usa el
  correo de GitHub que ya llega por el de salud y el de Vercel (principio 11). Si un día se quiere un tablero con historia, Grafana se suma
  sobre la misma Metrics API sin quitar esto.
- **No subir la máquina ahora.** Con un tercio de la RAM usada y la CPU al 3 % de promedio, pagar más no compraría nada. El vigía dice cuándo sí.

## Lo que se paga

- **La llave tiene poder completo sobre la base.** Supabase no da una llave que solo lea métricas: la Metrics API pide una `sb_secret_…`, que
  salta las reglas por fila. Por eso vive como secreto de GitHub, la usa solo este trabajo, el trabajo corre solo programado o a mano (nunca
  en un pull request) y no la escribe en ningún registro. Conviene crear una llave solo para esto (nombre `metricas`), así se puede revocar
  sin tocar las demás.
- **Llega tarde unos minutos.** GitHub puede atrasar un trabajo programado, y la CPU es un promedio de 15 minutos. Para capacidad, que se
  degrada en horas o días, alcanza; para una caída, está el vigía de salud cada 5 minutos.
- **Los nombres de las métricas pueden cambiar** (la Metrics API está en beta). Si cambian, la cifra queda «sin dato» y se ve en el resumen
  de la corrida; no hay avisos falsos.

## Lo que falta y es de Felipe

1. Crear la llave en Supabase ▸ Project Settings ▸ API Keys ▸ Secret keys (nombre `metricas`).
2. En GitHub ▸ Settings ▸ Secrets and variables ▸ Actions: la variable `SUPABASE_REF` y el secreto `SUPABASE_LLAVE_METRICAS`.
3. Correrlo una vez a mano (Actions ▸ Vigía de capacidad ▸ Run workflow, con «ensayo») y mirar que las cinco cifras salgan con número.

## Cómo se verifica

- `node --test scripts/ci/vigia-capacidad.test.mjs`: 27 pruebas con los nombres y cifras reales del 2026-11-30 (las cuatro que avisan dan «bien» y la comprometida sobre su tope no avisa;
  memoria libre al 10 % abre un aviso y solo uno; la calma lo cierra; la llave rechazada abre su propio aviso; ningún texto lleva dirección
  ni llave). Corren en el CI («Qué construye Vercel»).
- Contra producción, desde la Mac, con la llave en el portapapeles:
  `SUPABASE_REF=<ref> SUPABASE_LLAVE_METRICAS=$(pbpaste) node scripts/ci/vigia-capacidad.mjs --solo-medir`.
