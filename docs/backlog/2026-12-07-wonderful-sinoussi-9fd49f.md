## 🕰️ Pruebas de Postgres que caducan solas con el calendario: barrido con reloj adelantado y candado `fechas-fijas` (2026-12-07) — solo pruebas, CI y docs, sin migración ni web; rama `claude/wonderful-sinoussi-9fd49f`

Sigue a #2112 (el plan de compra en rojo el 7-dic en `main` y en todos los PR). Pregunta: ¿cuál es la próxima prueba que se pondrá
roja sin que nadie la toque, solo porque avanza el calendario?

- [x] **Inventario.** En `main`, 84 de los 582 archivos de `scripts/pruebas/` tienen una fecha fija de 2025 en adelante
  (`'2026-12-05'`, `make_date(2027, …)`) y 63 de ellos también usan el reloj (`now()`, `current_date`, `fn_hoy_lima()`, `new Date()`…).
  Mezclar las dos es la condición de la bomba: la prueba pasa hasta que el calendario cruza la fecha fija. Las fechas que la base ya trae
  (el calendario de estaciones sembrado hasta el 21-dic-2028, el plan «Diciembre 2026», las ventas que el seed siembra «hoy») no se ven en
  el texto de la suite: por eso el barrido corrió la lista entera del CI, no solo las 63.
- [x] **Método (solo local, nunca la base compartida ni producción).** Un Postgres 17 privado por fecha, con todas las migraciones y
  el seed, nacido 30 minutos antes de esa fecha como la base del CI, en hora de Lima. El reloj de Postgres lo adelanta una dylib que suma
  un desfase a `gettimeofday` y `CLOCK_REALTIME`; el de Node, un `--import` que corre `Date`. Si el reloj se aleja más de 20 minutos de
  su fecha, la base se reinicia en esa fecha (así el 31-dic 23:30 no cruza la medianoche a mitad del barrido). La columna de control es
  la hora real: lo que sale rojo también hoy es del arnés, no del calendario.
- [x] **Primera vuelta: las 542 pruebas del CI en seis fechas** (hoy, 11-dic, 22-dic, 26-dic, 31-dic 23:30 de Lima —ya 1-ene en UTC— y
  1-ene-2027). Por el calendario caen tres, las de la tabla, en su versión de `main`; nada más cambia de una fecha a otra. Las tres
  arregladas, corridas otra vez en esas fechas, cada una en una base nueva: verdes en las cinco.
- [x] **Bordes, con una base nueva en cada hora** (tabla «Verificación»): cada suite de `main` pasa justo antes de su fecha y cae justo
  después; la arreglada pasa en las dos.
- [x] **Lo que trajo `main` el mismo día** (dos suites nuevas, `danadas-estado-en-palabras` y `proveedor-reparto-desempate`, y tres
  cambiadas del reparto; a la tarde, `resumen-desempate-por-orden` con su migración, que parcha las dos funciones del resumen, y las
  suites de esas funciones, `fn-resumen-comparacion` y `fn-resumen-variantes`): verdes el 11, 22 y 31-dic (23:30) y el 1-ene-2027.
- [x] **Segunda vuelta: 2027, las 544 pruebas del CI** (15-ene, 1-feb, 1-mar, 15-abr, 1-jun y 1-ago).
  Ninguna roja del calendario: solo las ocho del arnés, las mismas que con la hora de hoy. Las tres arregladas, verdes en las seis.
- [x] **Tercera vuelta: el horizonte lejano** (22-dic-2027, 1-mar-2028, 1-sep-2029 y 2-ene-2031 con las 81 suites del CI que tienen
  una fecha fija; 1-jul-2028 y 2-ene-2029 con las 544, porque el calendario de estaciones sembrado termina el 21-dic-2028). Caen tres
  más, lejos: `temporadas` desde el 1-ene-2028, `compras-candados-y-token` el 1-ene-2030 y el volumen de `estado-resultados` al llegar
  2031. Se arreglaron igual, en la prueba (sus filas en la tabla, después de `impuestos`).
- [x] **Cuarta y quinta vuelta: dentro de las «escenas en el futuro».** 22 suites arman su escena en 2029, 2030 o 2031, lejos de hoy,
  para que nada más caiga adentro. Con el reloj a mitad de cada mes de escena (13 fechas, de dic-2029 a dic-2031, las 81 suites con
  fecha fija) caen tres, todas por lo mismo: cuando el calendario llega al mes de la escena, lo que el seed siembra «hoy» cae adentro y
  cambia las cifras hechas a mano. Pasado el mes, vuelven a verde solas, pero eran cuatro meses con el CI de todo el equipo en rojo.
  Se arreglaron también en la prueba: el año de la escena, contado desde hoy (las tres últimas filas de la tabla).
- [x] **Sexta vuelta: las tres escenas, con su año contado desde hoy**, cada fecha en una base nueva: hoy con la hora real, 11, 22 y
  26-dic, 31-dic 23:30 y 1-ene-2027 00:30 (el año de la escena cambia ahí), 15-mar-2027 (la escena de `perdidas` cae en 2032, bisiesto)
  y, en el mes de cada escena vieja, 20-ago, 20-sep y 20-oct-2030 y 15-mar-2031 (la de `perdidas`, en 2036, también bisiesto). Las
  arregladas, verdes en las 11; la versión de `main`, corrida al lado en la misma base, roja solo en su mes (tabla «Verificación»). No
  hace falta barrer más fechas: la escena queda siempre a más de tres años de hoy, así que lo del seed ya no puede caer adentro.

| Suite | Caducaba | Por qué | Arreglo (solo la prueba) |
|---|---|---|---|
| `pruebas:plan-compra-descuento` (S2, S3) | 16-dic-2026 00:00 de Lima | S2 y S3 guardaban una oferta del 15 al 16-dic-2026, dentro de una campaña del 11 al 25-dic y de un plan de diciembre, todo fijo. `guardar_campana_regla` rechaza, con razón, una oferta que empieza antes de hoy: desde el 16-dic la prueba ya no podía guardarla. | El plan, la campaña y las ofertas se cuentan desde hoy dentro de la transacción del caso, anidados como antes: el plan, de hoy − 10 a hoy + 20; la campaña, de hoy a hoy + 14; la oferta, de mañana a hoy + 7 (una semana entera: cae cualquier día de la semana que se elija). S1 dice las fechas de la campaña como «hoy+0» y «hoy+14». |
| `pruebas:frescura-lectura` (T4j) | 21-dic-2026 15:50 de Lima | Esperaba que el fin de estación de una blusa de primavera que llega HOY quedara en el futuro. Eso solo vale mientras hoy cae en primavera: desde que empieza el verano del calendario sembrado, una llegada de hoy es de la primavera que acaba de terminar (la regla de `fn_ocurrencia_temporada`: fuera de su estación, la aparición más cercana). Se habría vuelto verde sola el 8-may-2027 (desde ahí la primavera que viene queda más cerca que la que pasó; verde comprobado el 1-jun) y roja otra vez desde el 21-dic-2027 (comprobado el 22-dic). | La prueba compara con «la de hoy»: el fin de la aparición de la primavera que la regla le da a una llegada de hoy (`fn_ocurrencia_temporada('primavera', now())`), como ya hace CV_FIN en T4. Sigue distinguiendo lo que importa: la orden cerrada otra vez manda el cierre de hoy y deja atrás el fin del lote de 2025. |
| `pruebas:impuestos` (14b) | 1-ene-2027 00:00 de Lima (la base del CI nacida desde ese momento) | Probaba el cambio de año con 2026 → 2027 fijos. El seed siembra una boleta «hoy»: con la base nacida el 1-ene-2027 cae en enero, y la cuenta de enero daba 5 067.71 en vez de 5 000. | El cambio de año es el del año que viene contado desde hoy (`extract(year from fn_hoy_lima()) + 1`), dentro de la transacción del caso: el seed nunca cae a ningún lado del cambio. El chequeo de diciembre pasa de «al menos 10 000» a exactamente 10 000. |
| `pruebas:temporadas` (T8) | 1-ene-2028 00:00 de Lima | El preludio de cada caso siembra el año siguiente al de hoy si el calendario no lo trae. Hasta el 31-dic-2027 ese año (2028) ya está sembrado; desde el 1-ene-2028 lo siembra el preludio y su revisión de orden, que es diferida, queda pendiente en la transacción. T8 vuelve a pegar la migración ahí mismo, y Postgres no deja su `alter table` con una revisión pendiente («pending trigger events»). | El preludio corre esa revisión en el momento y la deja diferida otra vez (`set constraints retail.temporada_fechas_orden immediate`, luego `deferred`): lo sembrado queda como un calendario ya guardado, que es lo que el preludio quería imitar. |
| `pruebas:compras-candados-y-token` (emisión futura) | 1-ene-2030 00:00 de Lima | Probaba que se rechaza una factura emitida en el futuro con una fecha fija, el 1-ene-2030: ese día deja de ser futura. | La emisión va a tres años de hoy (`fn_hoy_lima() + interval '3 years'`), dentro de la transacción del caso. Sale del `LEGADO`: ya no tiene fechas fijas. |
| `pruebas:estado-resultados` (V1, el volumen) | Al llegar 2031 (verde el 31-dic-2030 a mediodía, roja el 2-ene-2031) | Sembraba un año de datos sintéticos en 2031 y los apartaba con «desde el 1-ene-2031», dando por hecho que ahí no vivía nada más. Con la base nacida en 2031, lo que el seed siembra «hoy» cae en ese año: la siembra lo toma también y choca («duplicate key … devolucion_items»). | El año del volumen es el de hoy + 5, dentro de la transacción: en 2026 da 2031, como antes. Su `LEGADO` bajó de 145 a 122 (con la escena, abajo, sale). |
| `pruebas:estado-resultados` (E6, E1, T1: la escena) | Agosto, septiembre y octubre de 2030 (verde otra vez desde noviembre) | Su escena vive de agosto a octubre de 2030 para que nada más caiga adentro, con cifras hechas a mano. Con la base del CI nacida en uno de esos meses, lo que el seed siembra «hoy» cae dentro del mes de la escena y cambian las cifras de agosto (E6), septiembre (E1) y octubre (T1). | El año de la escena es el de hoy + 4, calculado por la base dentro de la transacción del caso (`anioEscena(4)` de `scripts/pruebas/_escena_futura.mjs`, en los ayudantes que comparten la escena, las campañas y el volumen); cada fecha se escribe `fecha("09-10")` u `hora("09-05 12:00")`. En 2026 da 2030: el SQL que corre hoy es el mismo y las cifras no se tocaron. Sale del `LEGADO` (122 fechas fijas). |
| `pruebas:cuadre-ventas-finanzas` (la escena) | Septiembre y octubre de 2030 | Lo mismo: su escena de septiembre y octubre de 2030 recibe las ventas que el seed siembra «hoy», y las filas del cuadre de esos meses cambian. | `anioEscena(4)`, como `estado-resultados`. Sale del `LEGADO` (38). |
| `pruebas:perdidas` (F3: la escena) | Marzo de 2031 | Lo mismo con su escena de marzo de 2031 (febrero es el mes de comparación): lo del seed cae en marzo y cambia lo que F3 suma. | `anioEscena(5)`: en 2026 da 2031. Ese año puede ser bisiesto (2032, 2036), así que el último de febrero se escribe `fecha("03-01") - 1` y no el 28, y la merma de las 23:50 del último de febrero (M13, la que revisa R4) es el 1-mar menos diez minutos. Sale del `LEGADO` (105). |

**Verificación en los bordes** (una base nueva nacida 30 minutos antes de cada hora; «de `main`» es la versión de antes del arreglo):

| Hora de Lima | De `main` | Arreglada |
|---|---|---|
| 15-dic-2026 23:40 | `plan-compra-descuento` verde | verde |
| 16-dic-2026 00:40 | `plan-compra-descuento` **roja** (S2, S3) | verde |
| 21-dic-2026 15:45 | `frescura-lectura` verde | verde |
| 21-dic-2026 15:55 | `frescura-lectura` **roja** (T4j) | verde |
| 1-ene-2027 00:20 (base nacida el 31-dic 23:50) | `impuestos` verde | verde |
| 1-ene-2027 00:45 (base nacida el 1-ene 00:15) | `impuestos` **roja** (14b) | verde |
| 15-mar-2027 12:00 | — | las tres escenas verdes; la de `perdidas` cae en 2032, bisiesto |
| 1-jun-2027 12:00 | `frescura-lectura` verde (se habría arreglado sola) | verde |
| 22-dic-2027 12:00 | `frescura-lectura` **roja** otra vez | verde |
| 31-dic-2027 23:30 | `temporadas` verde | verde |
| 1-ene-2028 00:30 | `temporadas` **roja** (T8) | verde |
| 31-dic-2029 23:30 | `compras-candados-y-token` verde | verde |
| 1-ene-2030 00:30 | `compras-candados-y-token` **roja** (emisión futura) | verde |
| 20-ago-2030 12:00 | `estado-resultados` **roja** (E6) | verde |
| 20-sep-2030 12:00 | `estado-resultados` **roja** (E1) y `cuadre-ventas-finanzas` **roja** | verdes |
| 20-oct-2030 12:00 | `estado-resultados` **roja** (T1) y `cuadre-ventas-finanzas` **roja** | verdes |
| 31-dic-2030 12:00 | `estado-resultados` verde | verde |
| 2-ene-2031 12:00 | `estado-resultados` **roja** (V1) | verde |
| 15-mar-2031 12:00 | `perdidas` **roja** (F3) | verde, con su escena en 2036 |

Las tres de la tercera vuelta, arregladas, pasan también hoy (en una base nueva) y en las 13 fechas de la cuarta y quinta vuelta; ahí
solo caía la escena de `estado-resultados`, arreglada en la sexta. `impuestos` y `frescura-lectura`, verdes en las 19 fechas lejanas.
Las escenas de agosto a octubre de 2030 y de marzo de 2031 no tienen un «justo antes»: caen el mes entero, y fuera de su mes la versión
de `main` salía verde en las 13 fechas de la cuarta y quinta vuelta.

- [x] **Rojas que no son del calendario.** Ocho suites salen rojas también con la hora real; son límites del arnés local, no del CI:
  `tienda-inicio` y `precio-sede` (la base local ordena con la colación C y no con la `en_US` de Supabase: «Zz Inicio e» queda después de
  la H), `empresas-aliadas-lucode` (sin Vault de Supabase), `vigia-rendimiento` (sin `pg_stat_statements`), `presupuesto-rendimiento` y
  `productos-facetas-demanda` (sin el rol `supabase_admin`), `nombre-del-padron` (busca el contenedor de Supabase) y
  `partes-sin-deadlock` (sin `supautils`, una política no toma `auth` ni `storage`). En las cinco que corren a medias, los casos rojos son los mismos en todas
  las fechas; ninguna de las ocho tiene una fecha fija. `danadas-concurrencia` no corre en el CI (pide `BASE_DESECHABLE=1`).
- [x] **Las funciones de la base cuentan bien en los nueve casos.** `guardar_campana_regla` no deja crear una oferta que empieza antes de
  hoy; `fn_impuestos_panel` toma el año de `fn_hoy_lima()`; `fn_frescura_sede` toma el fin de estación de la última llegada a CAYLA con
  `fn_ocurrencia_temporada`, como dice su comentario; `registrar_compra` rechaza una emisión posterior a hoy; el orden del calendario se
  revisa diferido a propósito (con todas las filas escritas), y nadie siembra el calendario en la misma transacción en que pega su
  migración; el Estado de resultados, el cuadre y las pérdidas suman todo lo del período, como deben: una venta que el seed siembra
  «hoy» es una venta de su mes. Lo que caducaba era lo que cada prueba daba por cierto sobre «hoy».
- [x] **Candado `scripts/ci/fechas-fijas.mjs`** (paso «Pruebas sin fecha que caduca» del trabajo «Tipos y candados» del CI): una suite
  nueva que mezcla una fecha fija con el reloj sale en rojo, con el archivo y las líneas, y su aviso dice cómo arreglarla: la fecha
  relativa a hoy o, si es una escena «en el futuro», `scripts/pruebas/_escena_futura.mjs`. Las 58 que todavía mezclan quedan en su
  `LEGADO` con su número exacto de fechas fijas (1,425 en total; salieron al arreglarse `compras-candados-y-token`, `estado-resultados`,
  `cuadre-ventas-finanzas` y `perdidas`): si una suma una, rojo; si una baja, pide bajar el número («la lista no miente», como
  `relleno-silencioso`). Lee el texto y no mira el calendario: no se pone rojo solo. La regla, en `.claude/rules/pruebas.md` (se carga
  al abrir una prueba) y en el índice de `CLAUDE.md`.
- [x] **Las escenas en el futuro, con su año contado desde hoy.** Tres suites caían mientras el calendario estaba en el mes de su
  escena (comprobado con el reloj a mitad de cada mes; los demás meses barridos, verdes):
  - `pruebas:estado-resultados`: agosto (E6), septiembre (E1) y octubre (T1) de 2030.
  - `pruebas:cuadre-ventas-finanzas`: septiembre y octubre de 2030.
  - `pruebas:perdidas`: marzo de 2031 (F3).

  Arregladas en el segundo PR de esta rama (después de #2113) con `scripts/pruebas/_escena_futura.mjs`: la base calcula el año de la
  escena dentro de la transacción del caso (hoy + 4; en `perdidas`, + 5) y cada fecha de la escena se escribe desde ahí. En 2026 da el
  mismo 2030 y 2031 de antes, así que las cifras hechas a mano no se tocaron. Dos cuidados que salieron al moverlas: psql no reemplaza variables dentro de un texto entre
  `$$` (ahí la fecha entra con `format('…%L…')`), y el año de la escena puede ser bisiesto (el último de febrero es `fecha("03-01") - 1`).
  Las otras 18 suites con una escena en 2029-2031 no caían en ninguna de las 13 fechas, y ninguna deja datos guardados (`commit`): una
  escena que se mueve no puede chocar con ellas.
- [ ] **Lo que el candado no ve, y nadie vuelve a mirar.** El reloj que una función usa por dentro (`fn_plan_compra` y su `now()`, la
  bomba de #2112), un año pasado como número (`crear_plan_compra_propio(…, 2027)`) y las fechas que la base ya trae. De las nueve de hoy,
  dos no las habría visto ningún candado de texto: frescura (lo que caducaba era una regla con calendario) y temporadas (el calendario
  sembrado se acaba en 2028). Este barrido es una foto del 7-dic; solo correr las suites con el reloj adelantado, cada tanto, encuentra la
  próxima. Propuesta: un vigía programado del CI.
