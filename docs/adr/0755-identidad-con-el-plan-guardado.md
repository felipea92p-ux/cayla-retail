# ADR-0755 — «Quién eres» y «qué puedes» con el plan guardado: dos fichas de identidad y las puertas en PL/pgSQL

- **Fecha:** 2026-12-22 · **Estado:** construido, verificado en una copia local y **pegado en producción el 2026-12-23
  por la noche** (`20261223002000_identidad_con_el_plan_guardado.sql`): las 44 cuentas respondieron lo mismo antes y después.
- **Pidió:** Felipe, al aprobar los 13 hallazgos del informe de rendimiento
  (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`). Este es el H6.
- **Sigue a:** ADR-0657 (la identidad en un viaje, la convención «puerta y regla por fila», y `fn_ve_modulo` pendiente «con su
  propia medición»), ADR-0622 (nunca cambia una respuesta; candado md5), ADR-0161 y ADR-0178 (módulos, roles y el escalón Admin),
  ADR-0162 (terminales), ADR-0450 (la base caída no es «sin acceso»).

## El problema

Postgres 17 no guarda el plan de una función `language sql`: la analiza y la planifica en cada llamada, y a las que ella llama, en
cada ejecución. Las puertas de identidad y de permisos de `retail` eran todas así, y casi toda petición pasa por alguna: 138 de las
141 políticas las llaman como `(select fn())` y casi toda función empieza por `fn_exigir_modulo` o `fn_es_lider`.

Medido en producción el 2026-12-22 (informe, H6): planificar «¿es líder?» cuesta 0,43 ms y ejecutarlo 0,08 (en una conexión nueva,
2,07 ms y 402 bloques); `fn_ve_modulo('vender')`, 4,2 ms por cada sitio que la llama; `fn_mi_sesion()`, 15,5 ms de media. Una función
PL/pgSQL, que sí guarda sus planes por conexión, baja de 24,7 ms a 1,6 ms de la primera a la segunda llamada. PostgREST abre una
conexión nueva cada ~7 peticiones.

Además las puertas se llamaban en cadena y cada eslabón volvía a buscar la misma ficha. Contado en la copia local con
`track_functions = 'all'` (funciones llamadas dentro de UNA llamada; antes, cada una se analizaba y planificaba de nuevo):

| Una llamada a… | Cuenta | Antes | Después |
|---|---|---|---|
| `fn_mi_sesion()` | líder | 20 (`fn_terminal_actual` 7 veces, `fn_mi_persona_id` 5) | 9 y 9 lecturas de ficha |
| `fn_mi_sesion()` | integrante | 21 | 9 y 10 lecturas de ficha |
| `fn_mi_sesion()` | terminal | 19 | 8 y 7 lecturas de ficha |
| `fn_ve_modulo('vender')` | líder | 6 | 1 y 1 lectura |
| `fn_ve_modulo('vender')` | integrante | 12 (`fn_mi_rol_id` 5 veces: una por fila) | 2 y 3 lecturas |
| `fn_ve_modulo('vender')` | terminal | 10 | 2 y 2 lecturas |
| `fn_puede_operar_ubicacion(sede)` | integrante | 5 | 4 y 3 lecturas |

**Analogía CAYLA.** Para saber si la vendedora puede abrir la caja, la encargada llamaba a la oficina; y la oficina, en cada llamada,
volvía a buscar en qué estante está el archivador del personal antes de abrir la ficha. Ahora se aprende el camino la primera vez
del día (el plan guardado) y en cada llamada solo abre la ficha.

## Quién llama a quién (antes)

```
fn_mi_sesion ─┬─ fn_es_lider
              ├─ fn_es_admin (si es líder)  ·  fn_mi_rol_id ── fn_terminal_actual (si no lo es)
              ├─ fn_persona_actual_resumen ─┬─ fn_terminal_actual
              │                             └─ fn_ubicacion_de_partida (dos veces)
              ├─ fn_mi_terminal ── fn_terminal_actual
              ├─ fn_modulos_de (regla por fila: Postgres la mete en la consulta)
              ├─ fn_mi_persona_id ── fn_terminal_actual
              └─ fn_mi_pantalla_principal ── fn_mi_persona_id ── fn_terminal_actual
fn_mis_modulos ─┬─ fn_es_lider ├─ fn_es_admin · fn_mi_rol_id ── fn_terminal_actual └─ fn_modulos_de
fn_ve_modulo ─┬─ fn_es_lider ├─ fn_es_admin └─ fn_mi_rol_id (una vez por fila de rol_modulos) ── fn_terminal_actual
fn_exigir_modulo ── fn_ve_modulo
fn_puede_operar_ubicacion ─┬─ fn_es_lider └─ fn_ubicacion_actual_persona ─┬─ fn_terminal_actual └─ fn_ubicacion_de_partida
fn_exigir_tickets_de_sede ─┬─ fn_ve_modulo('vender') └─ fn_puede_operar_ubicacion
fn_tiene_acceso_retail ── fn_terminal_actual (si no es una persona activa)
```

Después, todas las ramas terminan en una de dos fichas (`fn_sesion_persona`, `fn_sesion_terminal`), cuyo plan se guarda una vez
por conexión.

## Decisión

DECIDÍ:

1. **Dos fichas de identidad, nuevas e internas.** `retail.fn_sesion_persona()` devuelve, en una lectura, la persona de la cuenta
   y su colaborador: su id y su rol (sin mirar estados), su nombre, si está activa (persona activa en Dynamic y colaborador activo
   aquí), si es líder y si es Admin. `retail.fn_sesion_terminal()`, la terminal activa de la cuenta en una sede activa, con su rol
   y el nombre y el tipo de su sede. Cada una es **una consulta sin parámetros en PL/pgSQL**: su plan se guarda desde la primera
   llamada de la conexión y le sirve a todas las puertas. Son lo único que busca la identidad por `auth.uid()`. Llevan
   `security definer` y su `search_path`, y nadie de afuera las ejecuta.
2. **Las puertas simples deciden con la ficha.** `fn_es_lider`, `fn_es_admin`, `fn_terminal_actual`, `fn_mi_terminal`,
   `fn_mi_rol_id`, `fn_mi_persona_id`, `fn_tiene_acceso_retail`, `fn_ubicacion_actual_persona`, `fn_puede_operar_ubicacion`,
   `fn_mi_pantalla_principal` y `fn_persona_actual_resumen` pasan a PL/pgSQL. `fn_ubicacion_de_partida` pasa a PL/pgSQL con su
   misma consulta. Cada puerta lee solo la ficha que su camino necesita: «¿es líder?» no toca la terminal. Dos de ellas,
   `fn_tiene_acceso_retail` y `fn_ubicacion_actual_persona`, preguntan por la terminal a la puerta `fn_terminal_actual()` y no
   directo a la ficha: dos migraciones anteriores (`20261004110000` y `20261004213000`) comprueban que «conocen a la terminal»
   leyendo su texto, y tienen que poder volver a pegarse.
3. **Las puertas compuestas guardan SU MISMA consulta.** `fn_mis_modulos` y `fn_mi_sesion` llevan, dentro de PL/pgSQL, la consulta
   de ADR-0657 palabra por palabra. Siguen componiendo las mismas funciones: la regla de cada respuesta vive en un solo lugar.
4. **`fn_ve_modulo` lee la identidad una vez.** La misma regla, en pasos: (es líder Y (no se le quitó O (es del Admin Y es Admin)))
   O lo trae su rol. Antes `fn_mi_rol_id()` iba dentro de la consulta y se evaluaba una vez por fila de `rol_modulos`.
5. **El rol de Dynamic se compara como texto** (`p.rol::text = 'admin'`). `p.rol` es un tipo enumerado, y comparar dos enumerados
   obliga a Postgres a revisar todos los operadores «=» del catálogo: 207 bloques más en cada conexión nueva (777 contra 570,
   medido). Como texto son 10 (580). La respuesta es la misma.
6. **La sede de partida del resumen se calcula una vez.** Escrita dentro del `join`, Postgres la evaluaba dos veces (una para
   armar la tabla de búsqueda y otra para comparar).
7. **El candado de la migración mira tres cosas** antes de cambiar nada: el md5 del cuerpo vivo de cada función (el de main, el de
   producción para `fn_mi_persona_id`, o el nuevo), que cada una siga con los ajustes que la migración le vuelve a escribir, y
   que existan las tres reglas de «a lo más una fila» de las que depende la ficha (`personas.auth_user_id`,
   `terminales.auth_user_id`, `colaboradores.persona_id`). **Y al final comprueba una cuarta:** que el dueño de cada puerta pueda
   ejecutar las dos fichas. Una puerta `security definer` corre como su dueño; si fuera de otro, pegar no daría error y después
   cada llamada sí. Si no se cumple, se deshace todo.
8. **Tres capas en vez de dos.** La convención de ADR-0657 se mantiene y gana una capa debajo:

   | | **Ficha** (nueva) | **Puerta** | **Regla por fila** |
   |---|---|---|---|
   | Qué es | Lo único que busca la identidad por `auth.uid()` | Lo que llama la web o una política | Lo que una puerta evalúa dentro de su consulta |
   | Lenguaje | PL/pgSQL, una consulta sin parámetros | PL/pgSQL si es de identidad o de permisos | SQL sin ajustes (Postgres la mete en la consulta) |
   | Quién la ejecuta | Nadie de afuera | `authenticated` | Nadie de afuera |
   | Cómo se reconoce | Su comentario empieza con `[ficha de identidad]` | — | Su comentario empieza con `[regla por fila]` |

   `fn_modulos_de` y las demás reglas por fila **no se tocan**: PL/pgSQL nunca se mete en la consulta.

DESCARTÉ:

- **Una sola ficha con persona y terminal.** En una conexión nueva, «¿es líder?» pasaría de 588 a 905 bloques (medido): cargaría
  además el catálogo de `terminales` y `ubicaciones`, que esa pregunta no mira.
- **Solo cambiar el lenguaje, cada puerta con su consulta** (el camino más corto). Medido como variante: ver «Lo que se midió».
- **`fn_mi_sesion` como una sola consulta sobre las fichas.** Es lo que ADR-0657 ya había descartado: copiaría en un segundo lugar
  tres reglas (qué rol decide los permisos, cuándo una cuenta es una persona, a qué pantalla aterriza). Lo que deja sobre la mesa
  está medido: dentro de `fn_mi_sesion` las fichas se leen 9 veces y son el 39 % de su tiempo; con dos lecturas bajaría un 30 %
  más. No lo vale: ya baja unas diez veces, y es la puerta donde un error deja a alguien afuera.
- **Sacarle el parámetro a `fn_ve_modulo`** (traer todos los módulos del rol y buscar en la lista). PL/pgSQL planifica a medida
  una consulta con parámetro las 5 primeras veces de cada conexión y después guarda un plan general. La lista evita esas 5
  planificaciones (de 0,02 a 0,09 ms cada una en local), pero lee más filas para siempre. Con una conexión que vive ~7
  peticiones, empata.
- **Cambiar `plan_cache_mode`**, **guardar la sesión unos segundos** (espera a Felipe desde ADR-0657) y **esperar a Postgres 18**.
- **`fn_capacidad_por_modulos` y la familia `fn_puede_*`** (33 funciones): fuera del alcance. Se abaratan solas porque lo que
  llaman ya guarda su plan.

SE ROMPE SI:

- **Alguien quita la regla «una cuenta, una persona»** de `public.personas` (es de Dynamic) o «una cuenta, una terminal». La ficha
  tomaría una fila cualquiera. Lo exige el candado al pegar y lo revisa `pnpm pruebas:identidad-plan-guardado` en el CI.
- **Una migración vieja que recrea una de estas funciones en SQL se vuelve a pegar encima.** No da error: vuelve la lentitud. La
  misma prueba sale en rojo si alguna de las quince deja de ser PL/pgSQL.
- **Una puerta nueva busca la identidad por su cuenta** en vez de preguntarle a la ficha. La acusan los inventarios de
  `actor_firma_las_operaciones.mjs` y `terminales_leen_stock_de_la_red.mjs`.
- **Dynamic cambia el tipo de una columna que la ficha lee** (`personas.id`, `nombres`, `apellidos`). Las conexiones abiertas
  darían «cached plan must not change result type» hasta reconectar. Antes no pasaba (no había plan guardado). Es improbable.
- **Dynamic renombra el valor `admin` de su tipo `rol_usuario`.** Antes `fn_es_admin` daba error; ahora responde `false`.

## Lo que se midió

**Cómo.** Dos copias de la misma plantilla local (el seed), una con las funciones de main y otra con la migración pegada, y
`node scripts/rendimiento/medir-identidad.mjs --base <antes> --contra <después>`. Cada medición se hace en las dos copias, una
detrás de la otra, para que lo que cambie entre las columnas sea la función y no la carga de la máquina. Tres momentos por llamada
y por cuenta (líder y Admin, integrante, terminal de ventas): la **1.ª llamada de una conexión nueva** (15 conexiones), la **2.ª a
la 7.ª** (lo que vive una conexión de PostgREST) y la conexión **caliente** (200 llamadas). Los bloques no dependen de la máquina;
los milisegundos sí, y ese día la máquina estaba cargada (once sesiones a la vez): valen para comparar las dos columnas, no como
cifra absoluta. Cada celda es el rango de las tres cuentas; la tabla cuenta por cuenta está en la entrega de la sesión.

| Función | 1.ª de la conexión, bloques | 2.ª a 7.ª, ms | Caliente, ms | Caliente, bloques | Qué se decidió |
|---|---|---|---|---|---|
| `fn_es_lider()` | 610–611 → 645–648 | 0,17–0,25 → 0,05–0,08 (3 veces) | 0,14–0,18 → 0,04–0,05 (4 veces) | 10–11 → 1–2 | ficha de la persona |
| `fn_es_admin()` | 824–825 → 645–648 | 0,18–0,22 → 0,05–0,08 (3 a 4 veces) | 0,15–0,16 → 0,04–0,05 (3 a 4 veces) | 10–11 → 1–2 | ficha de la persona |
| `fn_mi_rol_id()` | 930 → 647–970 | 0,35–0,51 → 0,06–0,09 (5 a 6 veces) | 0,28–0,34 → 0,04–0,08 (4 a 9 veces) | 12 → 2–3 | las dos fichas |
| `fn_terminal_actual()` | 625–626 → 641–643 | 0,15–0,17 → 0,05–0,06 (3 veces) | 0,12–0,14 → 0,04–0,06 (2 a 4 veces) | 1–2 → 1–2 | ficha de la terminal |
| `fn_mi_persona_id()` | 796 → 647–967 | 0,22–0,23 → 0,05–0,08 (3 a 5 veces) | 0,17–0,20 → 0,04–0,07 (3 a 4 veces) | 2 → 1–3 | las dos fichas |
| `fn_mi_terminal()` | 645–646 → 644–646 | 0,18–0,19 → 0,05–0,06 (3 a 4 veces) | 0,15–0,17 → 0,04–0,05 (3 a 5 veces) | 1–2 → 1–2 | ficha de la terminal |
| `fn_persona_actual_resumen()` | 1127–1157 → 1136–1161 | 0,84–1,06 → 0,15–0,23 (4 a 6 veces) | 0,67–0,78 → 0,09–0,13 (6 a 7 veces) | 13–21 → 3–7 | las dos fichas; la sede de partida, una vez |
| `fn_mi_pantalla_principal()` | 1007–1010 → 653–1080 | 0,67–0,99 → 0,08–0,19 (4 a 13 veces) | 0,60–0,81 → 0,05–0,08 (7 a 12 veces) | 7–10 → 1–5 | PL/pgSQL; pregunta la persona una vez |
| `fn_tiene_acceso_retail()` | 616–914 → 645–973 | 0,23–0,48 → 0,06–0,13 (3 a 4 veces) | 0,15–0,31 → 0,05–0,08 (3 a 4 veces) | 11–12 → 2–3 | ficha de la persona; la terminal, por su puerta y solo si hace falta |
| `fn_ubicacion_actual_persona()` | 927–1135 → 661–1178 | 0,41–0,64 → 0,09–0,36 (2 a 4 veces) | 0,25–0,55 → 0,04–0,15 (4 a 6 veces) | 11–16 → 2–6 | la terminal por su puerta y la persona por su ficha (no estaba en la lista: la llama `fn_puede_operar_ubicacion`) |
| `fn_ve_modulo('vender')` | 1267–1298 → 705–1199 | 1,25–2,89 → 0,12–0,33 (8 a 11 veces) | 1,30–2,62 → 0,06–0,15 (16 a 21 veces) | 36–67 → 3–9 | la identidad una vez, y la regla en pasos |
| `fn_mis_modulos()` | 1261–1365 → 1065–1353 | 1,06–1,29 → 0,23–0,26 (5 veces) | 0,92–1,04 → 0,16–0,18 (6 veces) | 27–29 → 7–9 | su misma consulta, en PL/pgSQL |
| `fn_mi_sesion()` | 1684–1904 → 1616–1647 | 3,17–3,58 → 0,51–0,81 (4 a 6 veces) | 2,60–3,52 → 0,43–0,59 (5 a 8 veces) | 55–60 → 14–24 | su misma consulta, en PL/pgSQL |
| `fn_puede_operar_ubicacion(Trujillo)` | 619–1145 → 650–1165 | 0,36–0,91 → 0,12–0,38 (2 a 5 veces) | 0,30–0,63 → 0,08–0,20 (3 a 5 veces) | 11–26 → 2–7 | PL/pgSQL, sigue sin `security definer` |
| `fn_exigir_modulo('vender')` | 1282–1313 → 708–1198 | 1,12–2,47 → 0,14–0,32 (8 veces) | 1,38–2,14 → 0,10–0,15 (14 a 18 veces) | 36–67 → 3–9 | no se toca (ya era PL/pgSQL) |
| `fn_exigir_tickets_de_sede(Trujillo)` | 1275–1502 → 876–1430 | 1,52–3,58 → 0,22–0,73 (5 a 7 veces) | 1,16–3,20 → 0,14–0,39 (8 a 11 veces) | 48–94 → 6–17 | no se toca (ya era PL/pgSQL) |
| Escena: leer ubicaciones (política «tiene acceso») | 560–724 → 600–782 | 0,35–0,76 → 0,15–0,25 (2 a 3 veces) | 0,37–0,57 → 0,12–0,17 (3 a 4 veces) | 12–23 → 3–5 | — |
| Escena: leer cajas (política «líder o su sede») | 555–1052 → 595–1110 | 0,28–0,93 → 0,12–0,40 (2 a 3 veces) | 0,23–0,84 → 0,10–0,32 (2 a 3 veces) | 12–27 → 3–8 | — |
| Escena: una conexión de 7 peticiones | 2034–2132 → 1861–1911 | 6,80–12,0 → 2,07–3,21 (3 a 4 veces) | 5,20–11,6 → 1,41–1,90 (3 a 8 veces) | 154–301 → 41–87 | — |

**Lo que gana y lo que no.**

- **La primera llamada de una conexión no gana, y sola cuesta algo más.** Ahí casi todo el costo es cargar el catálogo de cada
  tabla (de 600 a 1.900 bloques), y eso no cambia con el lenguaje. Además PL/pgSQL arma su plan guardado esa primera vez: con la
  mediana de 60 conexiones nuevas, «¿es líder?» pasa de 1,9 a 2,3 ms y leer `ubicaciones` de 3,6 a 4,3 ms (entre 0,3 y 0,6 ms
  más; en bloques, de un 3 a un 7 % más). Ese costo es del lenguaje, no de las fichas: con solo cambiar el lenguaje es el mismo
  (2,05 → 2,29 ms). `fn_mi_persona_id` lee un 21 % más de bloques para una persona, porque la ficha trae también al colaborador. Las que
  antes arrastraban ramas que no usaban leen menos desde la primera (`fn_es_admin`, −21 %; `fn_ve_modulo` del líder, −44 %; lo de
  una terminal que antes buscaba además a la persona, −29 %).
- **Desde la segunda llamada, todo.** De 3 a 6 veces las puertas simples (hasta 12 `fn_mi_pantalla_principal`), de 4 a 8
  `fn_mi_sesion`, de 8 a 21 `fn_ve_modulo` y `fn_exigir_modulo`. (Con la máquina más cargada la diferencia crece: en otra corrida
  de ese mismo día, `fn_mi_sesion` de 8 a 10 veces. El plan que no se vuelve a armar es CPU por la que no hay que pelear.)
- **La vida de una conexión de 7 peticiones** (el marco, dos vocabularios, dos lecturas por sede, un permiso de módulo y uno de
  sede, en una conexión nueva): de 14,0–24,5 ms a 11,0–15,0 ms (entre un 21 y un 40 % menos) y de 2.034–2.132 a 1.861–1.911
  bloques (entre un 8 y un 13 % menos). Las siete siguientes en la misma conexión: de 6,8–12,0 ms a 2,1–3,2 ms.
- **Por petición, con la conexión ya usada** (local): una lectura de vocabulario, de 0,37–0,57 a 0,12–0,17 ms; una lectura por
  sede, de 0,23–0,84 a 0,10–0,32 ms; una función que empieza por `fn_exigir_modulo`, de 1,4–2,1 a 0,10–0,15 ms; un sondeo de
  tickets (`fn_exigir_tickets_de_sede`), de 1,2–3,2 a 0,14–0,39 ms; el marco (`fn_mi_sesion`), de 2,6–3,5 a 0,43–0,59 ms. El
  informe estimaba «de 4 a 7 ms menos en casi cada petición» en producción, que es entre 2 y 3 veces más lenta que esta copia
  (allá `fn_mi_sesion` tarda 7,5 ms en caliente y aquí 2,6–3,5): eso es creíble para las funciones con permiso de módulo y para
  el marco, no para una lectura simple con política, que aquí baja entre 0,1 y 0,5 ms.
- **Dónde no conviene:** una conexión que atiende UNA sola lectura simple y se cierra paga los 0,3 a 0,6 ms de más y no recupera
  nada. Se recupera entre la segunda y la cuarta lectura simple, o con la primera función con permiso de módulo.
- **El presupuesto de bloques del CI** (`scripts/rendimiento/presupuesto.json`, misma forma de medir, en la copia local):
  `fn_mi_sesion` 58 → 21 (líder) y 60 → 19 (integrante); `fn_mis_modulos` 27 → 7 y 29 → 8; `fn_persona_actual_resumen` 21 → 7 y
  19 → 5; `fn_es_admin` 11 → 2 y 10 → 2; `fn_mi_pantalla_principal` 7 → 5 y 9 → 4. Ninguna pasa su tope; varias quedan muy por
  debajo y conviene aceptar el número nuevo desde el CI (`pnpm rendimiento:aceptar -- --desde-ci <corrida>`).

**Las variantes, medidas.**

- **Solo cambiar el lenguaje** (cada puerta en PL/pgSQL con su misma consulta, sin fichas; se pegó en una tercera copia y dio las
  mismas huellas). Da casi todo el tiempo: en la escena de 7 peticiones empata con las fichas dentro del ruido (caliente, 1,5–4,1
  ms contra 1,5–2,7). Las fichas se quedan por lo que sí se midió a su favor: `fn_ve_modulo` con la identidad leída una vez es de
  2 a 3 veces más rápida que con solo el lenguaje (0,46–0,84 → 0,16–0,36 ms de la 2.ª a la 7.ª) y en frío el líder carga 699
  bloques en vez de 1.235; la conexión de 7 peticiones lee menos bloques en frío (1.924–2.092 → 1.876–1.919) y en caliente para
  quien no es líder (77–95 → 54–86); y la identidad se busca en un solo lugar en vez de en seis funciones. A cambio, una puerta
  simple sola paga un salto más (unos 30 bloques en frío y 0,01 a 0,03 ms).
- **Una sola ficha**: 905 bloques contra 588 para «¿es líder?» en una conexión nueva.
- **`fn_mi_sesion` en una consulta**: las fichas se leen 9 veces dentro de una llamada y son el 39 % de su tiempo; con dos
  lecturas bajaría un 30 % más.
- **El rol de Dynamic como enumerado o como texto**: 777 bloques contra 580 en una conexión nueva (570 sin esa comparación).

## Cómo se verificó

- **Mismas respuestas.** `node scripts/pruebas/identidad_plan_guardado.mjs` (21 casos): dentro de una transacción pega las
  quince como estaban, le pregunta todo a 23 cuentas, pega la migración y pregunta otra vez. 23 preguntas por cuenta: las quince
  puertas (`fn_ve_modulo` con cada módulo, uno que no existe, vacío y null; `fn_puede_operar_ubicacion` con cada sede),
  `fn_ubicacion_de_partida` con cada persona, las que no cambiaron pero viven de ellas (`fn_exigir_modulo`,
  `fn_exigir_tickets_de_sede`, `fn_actor_persona_id`, `fn_es_terminal`, `fn_capacidad_por_modulos`, `fn_mi_sede_de_partida`, cada
  `fn_puede_*()`), y **cuántas filas ve cada cuenta en cada tabla de retail con política**. Todo igual.
- **El plan guardado no recuerda a quién le respondió.** Las 23 cuentas preguntan en la misma conexión, en un orden y en el
  inverso. Con «¿es líder?» marcada `immutable` (Postgres la congela dentro del plan), la prueba sale en rojo en las cuentas que
  preguntan después de la primera: el control muerde.
- **Las huellas de `mi_sesion.mjs --huellas`** (md5 de las seis respuestas de 17 cuentas): idénticas antes y después.
- **`fn_mi_sesion()` letra por letra**, con el orden de los módulos incluido: igual antes y después para un líder, una
  integrante y una terminal. (La prueba compara los módulos como conjunto, igual que `mi_sesion.mjs`: la web no usa el orden.)
- **La migración**: se pegó dos veces en una transacción (`psql -1`, como el SQL Editor) sobre una copia limpia; el segundo pegado
  no cambia nada. El candado aborta sin tocar nada con otro cuerpo, con otros ajustes, sin la regla «una cuenta, una terminal» y
  con una puerta de otro dueño; y acepta el cuerpo que `fn_mi_persona_id` tiene en producción.
- **`pg_depend`**: de estas funciones solo dependen políticas (80 de `fn_es_lider`, 57 de `fn_ubicacion_actual_persona`, 39 de
  `fn_tiene_acceso_retail`, 2 de `fn_ve_modulo`). Ningún índice, columna generada, `check`, valor por defecto ni vista.
  `create or replace` conserva el identificador de la función, así que las políticas no se tocan.
- **Las 74 suites de `scripts/pruebas` que nombran estas funciones**, contra una copia limpia y contra la misma copia con la
  migración pegada dos veces: ningún resultado ni ningún conteo cambia. 69 en verde antes y después; las otras cinco ya fallaban
  igual en la copia local sin la migración (`cierre_carga_inicial`, `eliminar_producto`, `frescura_lectura`,
  `terminales_leen_proveedores_y_existencias` por `fn_guias_vistas` y `terminales_por_tienda` por un proveedor inactivo del seed).
  Cuatro se pusieron al día porque miraban el TEXTO de estas funciones (ver «Pruebas que cambian»).
- **La huella para producción** (`scripts/migraciones/verificar-identidad-produccion.sql`): con 11 cuentas armadas en la copia,
  la huella de cada una es la misma que da la pregunta hecha cuenta por cuenta, cada una en su sentencia; es igual con las
  funciones de antes y con las de ahora; y con una ficha rota a propósito cambia solo la cuenta afectada (y la fila «todas»).
- **Vigías sin base**: `migraciones:sin-drop-trigger`, `migraciones:pg-temp`, `migraciones:costo-solo-por-sus-puertas` y
  `scripts/ci/fechas-fijas.mjs`, en verde. `migraciones:versiones` avisa que el número lo reservó la rama de la sesión principal.
  `migraciones:partes-sin-deadlock` contra la copia: una sola parte, sin políticas ni `alter` (su canario no vale en una copia).
- **Vitest de la web que recorre las migraciones o nombra estas funciones** (25 archivos, 919 pruebas): en verde.

### Pruebas que cambian

| Prueba | Qué miraba | Qué cambia |
|---|---|---|
| `actor_firma_las_operaciones.mjs` | La lista cerrada de funciones que buscan la cuenta con `auth.uid()` | Entran las dos fichas |
| `terminales_leen_stock_de_la_red.mjs` | El inventario de «puertas propias» que no conocen la terminal | Entra `fn_sesion_persona`; salen `fn_es_lider` y `fn_es_admin` |
| `roles_por_modulo.mjs` | Que, de las de roles, solo `fn_mi_rol_id` buscara la cuenta | Ya ninguna: le pregunta a las fichas |
| `terminales_leen_proveedores_y_existencias.mjs` | Vuelve a pegar `20260930050000`, cuya guardia espera el md5 viejo de `fn_tiene_acceso_retail` | Primero devuelve las quince a como estaban (`_deshacer_20261223002000.mjs`) |

## Qué queda sin verificar

- **Producción, por pantalla.** El 2026-12-23 se pegó, las quince quedaron como se probaron y las 44 cuentas respondieron lo mismo antes y después.
  Cuánto baja cada pantalla allá no se midió.
- **Cuánto baja en producción.** Los milisegundos son de una copia local con el seed (3 personas, 3 sedes) y la máquina cargada.
  Allá `public.personas` tiene 39 columnas, más índices y RLS de Dynamic: la primera llamada de una conexión carga más catálogo que
  aquí, y eso no baja. Se mide con `pg_stat_statements` a las 24 h.
- **Cuántas peticiones vive de verdad una conexión de PostgREST** y cuántas de sus llamadas son la primera: de eso depende si
  producción se parece más a la columna «2.ª a 7.ª» o a la «1.ª».
- **Realtime.** Sus sesiones son largas y evalúan las políticas de `stock` y `ventas` para cada suscriptor: deberían ganar más
  que PostgREST, pero no se midió.
- **Volumen.** Se midió sin volumen. Estas funciones leen tablas de decenas de filas; el plan de cada ficha (dos búsquedas por
  índice único) no depende del tamaño del resto.

## En producción (esperar el OK de Felipe)

1. Antes de pegar, comprobar en producción que las quince siguen como el candado espera (solo lectura):
   ```sql
   select p.oid::regprocedure, md5(p.prosrc), l.lanname, p.prosecdef, p.provolatile, p.proconfig, p.proacl, pg_get_userbyid(p.proowner)
     from pg_proc p join pg_language l on l.oid = p.prolang
    where p.pronamespace = 'retail'::regnamespace
      and p.proname in ('fn_es_lider', 'fn_es_admin', 'fn_terminal_actual', 'fn_mi_terminal', 'fn_mi_rol_id', 'fn_mi_persona_id',
                        'fn_tiene_acceso_retail', 'fn_ubicacion_de_partida', 'fn_ubicacion_actual_persona', 'fn_puede_operar_ubicacion',
                        'fn_mi_pantalla_principal', 'fn_persona_actual_resumen', 'fn_ve_modulo', 'fn_mis_modulos', 'fn_mi_sesion');
   ```
   Si algo no coincide, la migración aborta sola y dice cuál.
2. **Tomar la huella de todas las cuentas** (solo lectura): `scripts/migraciones/verificar-identidad-produccion.sql`. Da una fila
   por cuenta con el md5 de lo que le responden las puertas, y una fila «todas». Con las funciones de antes tarda del orden de
   medio minuto por cada cien cuentas.
3. Pegar `20261223002000_identidad_con_el_plan_guardado.sql` tal cual, de una vez. Solo funciones, permisos y comentarios.
4. **Tomar la huella otra vez.** Tiene que salir igual, fila por fila. Si una cambia, volver atrás (paso 7) y mirar esa cuenta.
5. La web no cambia: puede publicarse antes o después.
6. Medir a las 24 h con `pg_stat_statements`: la media de `fn_mi_sesion` (hoy 15,5 ms) y de `fn_ve_modulo`, y las lecturas con
   piso de 18 a 25 ms del informe (`ubicaciones`, `cajas`, `categorias`). Refrescar el diccionario (`pnpm datos:generar:produccion`).
7. **Para volver atrás:** pegar `scripts/pruebas/_antes_20261223002000.sql` (las quince como estaban).
