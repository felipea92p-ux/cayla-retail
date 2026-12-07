# ADR-0627 — La cola de fusión en `main`

**Fecha:** 2026-11-07 · **Estado:** aceptado, sin encender: GitHub no ofrece la cola en un repo de cuenta personal, y por ahora
`main` sigue con la rama al día (act. 2026-12-07, al final) ·
**Relacionados:** ADR-0259 (el CI según lo que toca el PR), ADR-0345 (el push a `main` no repite lo que el PR ya corrió),
ADR-0381 (números reservados), ADR-0383 (qué construye Vercel)

## El problema

El ruleset `main-protegida` exige la rama al día con `main` (`strict_required_status_checks_policy`) para fusionar. Con
varias sesiones fusionando a la vez, `main` recibe un PR cada pocos minutos, y el CI de un PR tarda ~5 minutos. El
2026-11-07 el PR #1696 (la avalancha del probador de la tienda) quedó en verde cuatro veces seguidas y nunca entró: cada vez
que terminaba su CI, `main` ya había avanzado (8, 29… commits), GitHub lo marcaba «out-of-date» y la fusión automática se
quedaba esperando. Ponerlo al día otra vez solo reiniciaba la carrera. Nadie puede saltarse la regla (`gh pr merge --admin`
lo rechaza: el ruleset no tiene «bypass actors»), y está bien que así sea.

## La decisión

**`main` usa la cola de fusión de GitHub (merge queue).** Un PR en verde entra a la fila; GitHub arma un commit con el
`main` de ese momento más el PR (y los que van antes en la fila), corre ahí los checks obligatorios y, si pasan, deja
**ese mismo commit** en `main`. Nadie persigue a `main` a mano y lo que llega a `main` es exactamente lo que se probó.

Lo que cambió en el repo para que la cola funcione (este ADR):

- **`ci.yml` escucha `merge_group`.** Sin el evento, los checks obligatorios («Tipos, lint y pruebas», «Pruebas de RPC
  contra Postgres») nunca se reportarían en el commit de la cola y todo PR esperaría para siempre.
- **`scripts/ci/alcance.mjs` mide la cola como un PR** (`seMideComoPr`): `HEAD^1` es la base de la cola y `HEAD` lo que
  quedará en `main`, así que el alcance (`nada` / `web` / `completo`) y si se compila salen de lo que cambia el PR. Corre lo
  mismo que en el PR, pero sobre la combinación de verdad.
- **`sql-pegado.yml` escucha `merge_group` y responde en verde sin revisar.** El check es obligatorio por la protección
  clásica de `main`; la cola no trae migraciones ni casilla propias, y el PR ya lo pasó para entrar. Su grupo de
  `concurrency` cae en `github.ref` cuando no hay número de PR: con un grupo vacío, todas las filas se cancelarían entre sí.
- **El candado de reservas no juzga en la cola** (`ramaQueSeRevisa` devuelve vacío en `merge_group`): la rama de la cola,
  `gh-readonly-queue/main/pr-…`, no es dueña de ninguna reserva, y el PR ya las revisó con su rama de verdad.
- **Vercel no construye vista previa de la rama de la cola** (`scripts/ci/vercel-ignorar.mjs`): la prueba el CI y, si pasa,
  producción construye `main`. La tienda ya no construía vistas previas.
- **Las tandas de Postgres reservan los puertos de la base** (`sysctl net.ipv4.ip_local_reserved_ports=54420-54429`). Caían
  en el rango de puertos salientes de Linux y una conexión de la instalación a veces tomaba el 54422 («address already in
  use»): pasó dos veces el 2026-11-07, y con la cola cada tanda en rojo frena la fila entera.
  **Act. 2026-12-07 (Felipe):** la reserva no alcanzó. Con ella puesta cayeron 5 tandas entre el 13-nov y el 7-dic, las cinco
  con el reintento también caído: la reserva solo frena préstamos nuevos, y el 54422 ya lo tenía una conexión anterior al
  paso. Se reemplazó por mover el puerto, solo en el CI: la base se publica en el 24422 (`SUPABASE_DB_PORT`) y la API de los
  caminos del dinero en el 24421 (`SUPABASE_API_PORT`), por debajo del rango que Linux presta (32768–60999). El choque ya no
  puede pasar. `scripts/ci/levantar-base.mjs` comprueba que quedaron ahí, y si un intento cae por un puerto ocupado, deja
  escrito quién lo tenía. En cada máquina sigue el 54422.
- **El push a `main` sigue sin repetir lo probado (ADR-0345).** Su premisa era «el árbol de `main` es el que se probó»; con la
  cola obligatoria eso se cumple por construcción, también con «Require branches to be up to date» apagado.

## Cómo se activa (lo hace Felipe, en este orden)

> **Act. 2026-12-07:** estos pasos sirven solo después de mudar el repo a una organización. Antes de eso, el paso 2 no aparece
> en Settings, y el paso 3 no se sigue: sin la cola, «rama al día» es lo único que protege `main`. Al mudar, el paso 2 cambia
> a 1 grupo en construcción, en lugar de 5. Detalle en «Act. 2026-12-07», al final.

1. Fusionar el PR de este ADR (todavía con la regla de hoy).
2. Settings ▸ Rules ▸ `main-protegida` ▸ **«Require merge queue»**: método **Merge** (el CI del push reconoce
   «Merge pull request #N …», `vieneDeUnPr`), agrupación «todos en verde», hasta 5 en construcción, sin espera mínima, 60 min
   de tope por check.
3. En la misma regla, **apagar «Require branches to be up to date»**: con la cola ya no hace falta (la cola prueba contra el
   `main` de verdad) y mantenerlo vuelve a pedir «Update branch» antes de entrar a la fila.
4. Un PR entra a la fila con «Merge when ready» o con la fusión automática activada. Los PR que hoy esperan «out-of-date»
   (como #1696) entran sin ponerse al día.

## Cómo falla, y hacia dónde

- **Si la cola se apaga y se deja `strict` apagado:** ADR-0345 pierde su premisa (un PR podría fusionarse sin haberse probado
  con el `main` actual). Hay que volver a encender «Require branches to be up to date» o revertir el recorte del push.
- **Si un workflow obligatorio nuevo nace sin `merge_group`:** la cola espera para siempre. `scripts/ci/alcance.test.mjs` exige
  el evento en `ci.yml` y `sql-pegado.yml`; uno nuevo se suma a esa prueba.
- **Si la cola elige otro método (squash):** el asunto del commit en `main` sería «título (#N)», que `vieneDeUnPr` también
  reconoce; no rompe nada.

## Qué se descartó

- **Seguir con `strict` y reintentar «Update branch»:** perdió la carrera cuatro veces seguidas el 2026-11-07, y cada vuelta
  gasta ~5 minutos de Actions.
- **Agregar «bypass actors» para fusionar a mano:** destraba un PR, pero vuelve opcional la regla que protege `main`, y la carrera
  sigue para todos los demás.
- **Apagar `strict` sin cola:** más rápido, pero un PR entraría sin probarse junto con lo último de `main`, y ADR-0345 quedaría
  sin premisa.

## Act. 2026-12-07 (Felipe): la cola no se puede encender en este repo

**Lo que pasó.** La cola nunca corrió: del 23-nov al 7-dic hubo 506 corridas del CI, y ninguna fue de `merge_group`. No fue
un olvido. GitHub solo ofrece la cola en los repos públicos de una **organización**, o en los privados con Enterprise Cloud, y
`cayla-retail` es de la cuenta personal `felipea92p-ux` (`gh api repos/felipea92p-ux/cayla-retail -q .owner.type` → `User`).
Felipe lo confirmó en Settings: «Require merge queue» no aparece. ADR-0259 y ADR-0381 ya lo decían; este ADR lo pasó por alto.
Lo que cambió en el CI no estorba y queda puesto: el CI escucha `merge_group`, aunque hoy ese evento nunca llega. Los informes
del 2026-11-19 (`docs/investigacion/2026-11-19-…`) le atribuyen a la cola que un PR tarde 20 minutos de mediana en entrar,
pero esa cifra salió con la regla «rama al día».

**Lo que cuesta seguir sin cola.** Se midió sobre las corridas de `ci.yml` del 23-nov al 7-dic. Una corrida cuenta como
«traer `main`» cuando su commit es `Merge branch 'main'…` o `Merge remote-tracking branch 'origin/main'…`.

- Entraron 141 PR: hasta 20 en un día y hasta 5 en una hora.
- De 366 corridas del CI en PR, 169 (46 %) solo traían `main`. 94 de ellas llegaron con el PR en
  verde: la última corrida terminada antes de traer `main` había pasado. Las 169 sumaron 991 minutos de CI.
- 99 de los 141 PR (70 %) trajeron `main` al menos una vez. 19 la trajeron tres o más veces, y el #1993, seis.
- El CI en verde tarda 5 minutos de mediana (8,5 en el p90).
- En plata no cuesta, porque el repo es público y los runners estándar son gratis. Cuesta espera y atención: alguien tiene
  que notar que el PR quedó atrás, traer `main` y esperar otra vuelta.
- Lo que compra la regla: de esas 94 vueltas, 80 pasaron, 10 se cancelaron, 1 seguía corriendo al medir y 3
  quedaron en rojo. Dos de esas 3 fueron choques reales entre PR que pasaban por separado (la prueba de esquinas de ADR-0698). La
  tercera cayó en las pruebas de Postgres.

**Hoy `main` lo protege la regla «rama al día», no la cola.** ADR-0345 (el push a `main` no repite lo probado) y ADR-0648
(Vercel publica sin revisar tipos) dan por hecho que el árbol de `main` es el que se probó, y hoy eso lo garantiza `strict`.
Si se apagara «Require branches to be up to date» sin tener cola, Vercel publicaría a las tiendas combinaciones de PR que nadie
probó juntas.

**La decisión (Felipe, 2026-12-07):** por ahora `main` sigue como está, con la rama al día y sin cola. Felipe lo vuelve a ver
el 2026-12-08. Si decide mudar el repo, ya eligió el nombre de la organización, `cayla-pe` (`cayla` lo usa otra cuenta), y el
plan: arrancar gratis y medir a las dos semanas si el CI espera máquina.

Se compararon tres caminos, con la opinión de un escéptico independiente:

- **Mudar a una organización y encender la cola.** Es el que recomendé.
  - Gana: un PR en verde entra solo, probado con el `main` de ese momento. Además, el código pasa a ser de CAYLA y no de una
    cuenta personal: dos dueños, 2FA obligatoria y roles para cada persona.
  - Paga: la mudanza de abajo, y en plan gratis el tope baja a 20 trabajos a la vez.
  - La cola casi no ahorra corridas: cambia unas 1,2 vueltas de «traer `main`» por PR por una corrida de la cola. Lo que gana
    es que nadie persigue a `main`.
- **Apagar «rama al día» y poner la puerta en el despliegue.** Es el que propuso el escéptico.
  - Gana: no hay mudanza ni costo mensual.
  - Paga: los choques que hoy atrapa la regla (2 en 15 días) llegarían a `main`, y mientras `main` siga en rojo, el CI de
    cada PR nuevo sale rojo por algo ajeno.
  - La puerta todavía no existe. «Deployment Checks» de Vercel espera checks que el CI le reporta con `repository_dispatch`,
    lo que pide un workflow nuevo. Hasta tenerlo, Vercel publica lo que llegue a `main` sin revisar tipos.
- **Dejarlo como está.** Es el elegido por ahora.
  - Gana: cero trabajo y cero riesgo.
  - Paga: unas 11 vueltas de «traer `main`» por día.

### La mudanza, lista para cuando se decida

Este inventario se hizo el 2026-12-07 con `gh api` y la CLI de Vercel, sin cambiar nada:

| Qué | Al transferir el repo | Qué hacer |
|---|---|---|
| PR (abiertos incluidos), issues, historial y etiquetas git, incluidas las 2370 `reserva/*` | Viajan con el repo | Nada |
| Secretos de Actions: `DERIVA_LLAVE` (lo usa el check obligatorio «SQL pegado») y `VERCEL_DEPLOY_HOOK` | Siguen asociados al repo, según la documentación de GitHub | Revisar que estén |
| Variables `SUPABASE_URL` y `SUPABASE_ANON_KEY`, y los 8 environments que crea Vercel (sin reglas) | La documentación no lo dice | Anotarlas antes y revisarlas después. Los environments los vuelve a crear Vercel |
| Ruleset `main-protegida` (id 23629061) y protección clásica (tres checks, con «SQL pegado») | La documentación no lo dice | Copiarlos antes con `gh api …/rulesets/23629061` y `gh api …/branches/main/protection`. Si faltan, se rehacen (el comando está en CONTRIBUTING §2.4) |
| Colaboradores: 1 administrador y 4 con escritura | Siguen | Invitarlos a la organización, en un equipo con escritura |
| Vercel: equipo `cayla`, plan Pro (acepta repos de organización), proyectos `cayla-retail` y `cayla-tienda` | El proyecto puede quedar con error y dejar de publicar hasta reconectarlo | Instalar la app de Vercel en `cayla-pe` con acceso a `cayla-retail`. En cada proyecto ▸ Settings ▸ Git, si el repo conectado marca error, desconectarlo y conectar `cayla-pe/cayla-retail` |
| Deploy Hook del vigía de Vercel (ADR-0425) | Puede perderse al reconectar | Si falta, crear otro (rama `main`) y reemplazar `VERCEL_DEPLOY_HOOK`. Probarlo en Actions ▸ «Vigía de Vercel» ▸ Run workflow, con «Probar el Deploy Hook» marcado (`gh workflow run vigia-vercel.yml -f probar_hook=true`) |
| Remotes de las máquinas | git, la web y la API redirigen al repo nuevo | En la carpeta principal de cada máquina: `git remote set-url origin https://github.com/cayla-pe/cayla-retail.git` (las worktrees comparten el remote) |
| Código y documentos | — | Un PR que cambie los respaldos `GITHUB_REPOSITORY ?? "felipea92p-ux/cayla-retail"` de `scripts/ci/vigia-capacidad.mjs`, `vigia-salud.mjs` y `vigia-vercel.mjs`, y el comando de CONTRIBUTING §2.4. Las pruebas y los enlaces de bitácora, backlog y ADR no se tocan: redirigen |
| Webhooks, deploy keys, Pages e integración de GitHub con Supabase o Sentry | No hay. Sentry sube los mapas de código con su propio token | Nada |
| `cayla-dynamic`, también público y de la cuenta personal | — | Puede mudarse después, con los mismos pasos |

El orden lo sigue Felipe, fuera del horario de tiendas y sin PR entrando:

1. Copiar el ruleset, la protección clásica y las variables a un archivo fuera del repo. Lo puede hacer una sesión con `gh api`.
2. Crear la organización `cayla-pe` en plan gratis, con un segundo dueño. La 2FA obligatoria se activa después de confirmar
   que las 5 personas la tienen, porque GitHub saca de la organización a quien no la tenga.
3. Transferir el repo: Settings ▸ General ▸ Transfer.
4. En Vercel, instalar su app en la organización, reconectar los dos proyectos y revisar el Deploy Hook.
5. Revisar secretos, variables, ruleset y protección, y rehacer lo que falte.
6. Cambiar el remote en cada máquina y abrir el PR de los respaldos.
7. Encender la cola con «Cómo se activa», con un cambio: **1 grupo en construcción**, en lugar de 5, con hasta 5 PR por
   grupo. Una corrida completa son 14 trabajos, y una organización gratuita corre 20 a la vez. Hoy la cuenta corre hasta 40:
   el 26-nov llegó a 37 a la vez.
8. A las dos semanas, medir igual que arriba. Las vueltas de «traer `main`» deberían ser casi cero. La espera por máquina en
   la hora pico (de `created_at` a `started_at` de cada trabajo) dice si hace falta GitHub Team: 60 trabajos a la vez, por
   US$4 por miembro al mes.

**Se rompe si…**

- **El repo vuelve a ser privado** (está pendiente para la fase de seguridad). En una organización gratuita se pierden el
  ruleset y la cola. El ruleset vuelve con Team; la cola, solo con Enterprise Cloud.
- **Alguien crea otro repo con el nombre viejo** (`felipea92p-ux/cayla-retail`): se borran las redirecciones.
- **Vercel no reconecta:** producción deja de publicarse. El vigía abre «Producción atrás de main» a los 3 minutos, y por eso
  la mudanza se hace fuera del horario de tiendas.

**También se descartó**, además de los tres caminos de arriba:

- La cola casera: un workflow con token propio que pone al día un PR a la vez. Sigue en serie y gasta las mismas vueltas.
- Las colas de terceros (Mergify, Aviator): otra dependencia con permiso de escritura y de saltarse la regla sobre `main`.

Las dos ya estaban en ADR-0381.
