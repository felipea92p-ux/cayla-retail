# ADR-0746 · Quien marca asistencia en Dynamic llega solo a retail y puede elegirse como responsable

- **Fecha:** 2026-12-15 · **Estado:** **la migración está en producción desde el 2026-12-15** (con el OK de Felipe, aplicada y verificada; ver «Aplicada»). **La web (dos textos) todavía no está publicada.**
- **Pedido (Felipe):** personas nuevas con recibo por honorarios no salían para elegirlas como responsables de una operación;
  «toda persona que marque asistencia en Dynamic debería aparecer en retail para poder seleccionarse según la operación que haga,
  ya sea una venta o todo lo que necesite un responsable».
- **Toca:** ADR-0157 y D-70 (el alta de acceso la aprueba un líder), ADR-0161/0162 (el combo «Responsable»), ADR-0091 (retail es
  huésped en Dynamic).

## El problema

Leído en producción el 2026-12-15, solo lectura. En Dynamic hay 9 personas activas con vínculo `rxh` (recibo por honorarios): **6 tienen
fila en `retail.colaboradores` y 3 no**, una del Taller y dos de la Tienda TRU, que marcaban asistencia todos los días (una desde el
7-oct, otra desde el 3-dic y otra con su primer marcaje del mismo día 15). Planilla (17) y practicantes (3) estaban completos: no era
un problema de «los RxH», era que **nada trae a la gente nueva de Dynamic**. Cada fila de `colaboradores` la crea un líder a mano
(`agregar_colaborador`, ADR-0157), y nadie notó que faltaban.

Dos puertas exigen esa fila, no una:

- `fn_asesoras_de_turno`, la lista del combo, parte de `retail.colaboradores`.
- `fn_actor_persona_id(true)`, el guardado, rechaza con «Esa persona no tiene acceso a retail» a quien no la tiene (dos veces: con
  terminal y con sesión).

## Lo que se decide

DECIDÍ: **crear la fila sola**, con `retail.fn_sincronizar_personas_de_dynamic()`, para quien en Dynamic está activo, no es una
cuenta de servicio y marcó asistencia alguna vez. Nace como **Integrante, en la ubicación de su sede, con el tope de descuento de
siempre (10) y en `pendiente_aprobacion`**. Pendiente quiere decir: se puede elegir como responsable (la lista y el guardado solo piden
la fila), pero **no entra al ERP ni ve ningún módulo** hasta que un líder la apruebe en Colaboradores ▸ Pendientes
(`fn_tiene_acceso_retail`, `fn_mi_rol_id` y `fn_persona_actual_resumen` exigen `estado = 'activo'`; medido en la prueba). Así se respeta
D-70 (el acceso lo da un líder) y se cumple lo pedido (quien marca asistencia se puede elegir).

`fn_asesoras_de_turno` llama a la sincronización antes de armar su lista, así quien acaba de marcar aparece en esa misma lectura. Si la
sincronización falla, avisa en el registro de Postgres y la lista sale como siempre.

DESCARTÉ:

- **Arreglar solo la lista.** Aparecerían en el combo y cada guardado fallaría con «sin acceso»: un estado a medias.
- **Quitar la exigencia de fila en las dos puertas** (la persona sería «responsable» sin ser colaboradora). Cerca de 70 funciones leen
  `colaboradores`, y una peor: `registrar_venta` lee `tope_descuento_pct` de esa fila, y **un tope NULL significa «sin tope»**; quien no
  tuviera fila vendería con descuento ilimitado.
- **Crearlas activas.** Les daría entrada al ERP con el rol Integrante sin que nadie lo apruebe, lo que D-70 prohibió expresamente.
- **Un disparador en `public.marcajes` o `public.personas`.** Es escribir en la casa de Dynamic (ADR-0091) y, si fallara, rompería
  el marcaje de asistencia: retail nunca debe poder hacerlo.
- **Un trabajo de `pg_cron`.** Los 3 que hay son de Dynamic; sumar uno de retail es configuración que no vive en las migraciones, mete
  hasta un minuto de espera a la primera vez que alguien marca y, si se detiene, vuelve a dejar gente invisible sin avisar.
- **Filtrar por `tipo_vinculo = 'rxh'`.** El pedido es «toda persona que marque asistencia»; hoy son 3 RxH, mañana puede ser otra.

SE ROMPE SI:

- alguien quita la exclusión de las bajas: «Rechazar alta» y «Quitar» dejarían de valer, porque la próxima lectura recrearía a la
  persona;
- Dynamic renombra `cuenta_de_servicio` o `marcajes.anulada_at`: la función devuelve 0 (no rompe, principio 9) y la gente nueva vuelve
  a quedar fuera sin que nada lo diga: lo cubre la prueba «sin una columna esperada», que solo avisa en un CI con la base de verdad;
- se agrega una persona con sede de Dynamic sin ubicación activa en retail: no entra (un no-líder necesita ubicación) y espera a un
  líder en Colaboradores ▸ Agregar.

## Cómo funciona

| Pieza | Qué hace |
|---|---|
| `retail.fn_sincronizar_personas_de_dynamic()` | Crea la fila (y su alta en el historial, sin autor, con el motivo «Llegó de Dynamic al marcar asistencia») de quien cumple lo de arriba. Idempotente; una persona a la vez (si una falla, las demás llegan y el motivo queda en el registro). Sin EXECUTE para la web |
| `retail.fn_asesoras_de_turno()` | Igual que desde 20260922150000 (comprobado línea por línea) salvo que ya no es `stable` y llama a la sincronización |
| Exclusiones | Quien tiene fila, quien está suspendido, **a quien un líder quitó** (acción `baja` en el historial), cuentas de servicio (las terminales ESTACIÓN), inactivos, quien nunca marcó (una marca anulada no cuenta) y sedes sin ubicación activa |
| La migración | Al final corre la sincronización una vez: trae a las 3 de hoy al pegarla, sin esperar a que alguien abra un combo |
| `origenDeAltaPendiente`, `fraseEvento` (web) | Pendientes dice «Llegó de Dynamic al marcar asistencia el …» en vez de «Lo pidió un líder»; Actividad dice «… llegó de Dynamic al marcar asistencia.» en vez de «ya tenía acceso cuando se empezó a llevar este historial». Una prueba ata el texto de la web al de la migración |

## Consecuencias que conviene tener presentes

- **Los líderes verán «Esperan tu ok» con gente nueva.** Es a propósito: antes nadie veía que faltaban. Aprobar da el rol Integrante
  y entrada al ERP; **Rechazar la quita del combo y no vuelve** (es una baja).
- **Sus ventas cuentan en Rendimiento** desde el primer día (salen de las ventas, no de la fila); **Horas y Metas del equipo solo
  muestran a quien un líder aprobó** (`fn_horas_programadas`, `fn_metas_equipo` exigen `estado = 'activo'`).
- Una lectura del combo ahora puede escribir (la primera vez que alguien marca). Hecho a propósito: sin tabla propia ni trabajo
  programado. Si la lectura corre en una transacción de solo lectura, el intento falla, avisa en el registro y la lista sale igual.

## Sin decidir (espera a Felipe)

- **¿Quien solo debe poder elegirse, sin entrar al ERP, se queda en «Esperan tu ok» para siempre?** Hoy sí: Aprobar le daría entrada
  y Rechazar la sacaría del combo. Si son muchas, el camino es un estado propio («solo responsable») que no aparezca en esa lista;
  toca un CHECK de `colaboradores.estado` y las funciones que lo leen, y no se hace sin verlo.
- **Un hueco que ya existía y que esto no cierra:** `fn_dynamic_disponibles` (el selector de «Agregar») y `fn_colaboradores_pendientes`
  hacen `join auth.users`, así que alguien que marca en el kiosco con PIN pero no tiene cuenta de inicio de sesión no sale ahí. Hoy son
  0 personas (las 3 tenían cuenta); la sincronización sí las crea, pero un líder no las vería en Pendientes.

## Aplicada (2026-12-15)

Se corrió el archivo entero con `execute_sql` sobre cayla-dynamic (no con `apply_migration`, que anotaría una versión de retail en el historial
de migraciones de Dynamic). Antes de aplicar se comprobó que `fn_asesoras_de_turno` de producción era idéntica en código a la del repo
(mismo hash sin comentarios, 68 líneas), que la función nueva no existía y que eran 3 las personas por traer. Después, en solo lectura:

- Las 3 filas existen, `pendiente_aprobacion`, Integrante, una en Taller y dos en Tienda TRU, sin autor, tope 10, con su alta en el historial.
  Ya no queda nadie activo con marca y sin fila; no se creó nada más.
- `fn_asesoras_de_turno` es `volatile` y llama a la sincronización; `authenticated` y `anon` no pueden ejecutar la sincronización y
  `authenticated` sí la lista.
- La consulta que arma la lista, corrida hoy: dos salen «presente»; la tercera ya había marcado su salida del día y no se muestra (la lista
  solo la cuenta), así que aparece al marcar su próxima entrada.
- **No se pudo probar con una sesión real** (la función pide el permiso de un usuario): la primera vez que alguien abra un combo conviene
  ver que las dos presentes salen y que se pueden elegir al guardar.

## Cómo se aplica en producción (con OK de Felipe)

1. Pegar `20261215203000_personas_de_dynamic_llegan_solas.sql` entera en el SQL Editor de cayla-dynamic (es una sola parte: solo
   `create or replace function`, un `revoke` y un `do`; se puede pegar dos veces).
2. Verificar (solo lectura): que las 3 personas tengan fila `pendiente_aprobacion` y su alta en `colaboradores_historial`, y que
   `retail.fn_asesoras_de_turno` las devuelva la próxima vez que marquen.
3. La web se publica con el PR; el combo ya funciona sin ella (solo cambian dos textos).
4. Después: `pnpm datos:generar:produccion` para que `fn_sincronizar_personas_de_dynamic` entre al diccionario.

## Probado

- `pnpm pruebas:personas-de-dynamic-llegan-solas --en-seco`: 19 casos (quién entra, quién no y por qué, idempotencia, historial, Dynamic
  caído, la lista en la misma llamada, aceptar de responsable, que la fila pendiente no da acceso y al aprobar sí, Pendientes, sin
  EXECUTE para la web). **Mutación:** se rompió a propósito cada protección (bajas, suspendidos, cuentas de servicio, marcas anuladas,
  inactivos, haber marcado, sin ubicación, nacer activa, la lista sin llamar, la función abierta a la web) y la prueba la detectó cada
  vez. Dos huecos de la propia prueba salieron así y se cerraron: ahora toda escena exige además **cero avisos** de la sincronización,
  porque el disparador `colaboradores_no_suspendido` rechazaba el insert y un `exception` lo tragaba (la fila quedaba en 0 «por
  casualidad»).
- `fn_asesoras_de_turno` nueva contra la anterior: mismas filas para quien ya estaba; lo único nuevo es la persona sincronizada. Y
  texto idéntico salvo `stable` y el bloque de la llamada.
- Una función `stable` (`fn_observatorio_turno`, la única que la llama) la invoca sin error y la sincronización escribe.
- 26 pruebas de `colaboradores-reglas`, 181 con las vecinas, `typecheck`, validadores de migraciones, paridad con el CI.
- **No probado:** la base local tiene 180 migraciones menos que el repo; el CI, que arma una base nueva, es el juez de las suites
  vecinas. Tampoco se abrió Colaboradores en el navegador (el cambio visible es un `title` y una frase del historial, ambos cubiertos
  por prueba de unidad).
