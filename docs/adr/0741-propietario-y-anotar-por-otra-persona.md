# ADR-0741 · Propietario: anotar por otra persona en «Mis compras»

- **Fecha:** 2026-12-13 · **Estado:** construido y probado en local. **La migración NO está en producción y la web no está publicada.**
- **Pedido (Felipe):** «darle todos los permisos a la cuenta de Felipe para que pueda registrar las compras de mercadería, gastos y demás»
  de quienes compran, porque a veces olvidan anotarlo; «un nivel propietario».
- **Elegido por Felipe (preguntas del mismo día):** actuar por cualquiera · «tú y quien yo elija» · ver su pantalla · lo anotado queda
  revisado.
- **Toca:** ADR-0178 (escalón Admin), ADR-0162 (responsable), ADR-0480 (compras simple), ADR-0362 (fondo por rendir).

## El problema

La plata de un fondo solo la mueve su titular, y «Mis compras» muestra lo de la cuenta que entró. La salida que quedaba era entrar con la
cuenta ajena: todo quedaba firmado como si lo hubiera hecho la otra persona, sin forma de saber después quién lo tecleó.

## Lo que se decide

DECIDÍ: un escalón **Propietario**, aparte de Líder y de Admin, con su lista (`retail.propietarios`, la maneja un Propietario en
Colaboradores ▸ Roles y accesos), que puede **anotar por otra persona** dentro de «Mis compras». La persona elegida viaja en el pedido
(encabezado `x-por-cuenta-de`) y la base la honra solo si: la cuenta es Propietaria, la función está en la lista cerrada
`retail.funciones_por_otra_persona` (20, todas de Mis compras) y la otra persona compra (activa y con el módulo, una ronda o un fondo, o
Líder, que compra por su rol). La lista se llena al final de la parte 3: entre pegar una parte y otra el modo todavía no existe.
Lo anotado es **de la persona** (su plata, su ronda, su compra) y **lo firma el Propietario**: las columnas de «quién lo registró» guardan
su persona, queda una constancia en `retail.anotaciones_por_otra_persona` y la fila dice «lo anotó {nombre}».

DESCARTÉ: **entrar con la cuenta de la otra persona** (todo queda a su nombre y no se distingue); **dar el permiso a todo Admin** (hoy son
cinco cuentas y Felipe quiere elegir quién toca plata ajena); **un permiso general que valga en cualquier función** (con un solo error
alcanzaría ventas, colaboradores o confirmaciones; la lista cerrada falla rechazando); **sumar un parámetro «por quién» a cada función**
(veinte firmas cambiadas, y la web publicada de antes dejaría de funcionar).

SE ROMPE SI: una función nueva de Mis compras guarda «quién lo hizo» en una columna y nadie le pone el disparador `fn_firma_quien_anota`
(quedaría a nombre de la persona), o alguien suma a la lista cerrada una función que aprueba o entrega plata.

## Cómo funciona

| Pieza | Qué hace |
|---|---|
| `retail.fn_por_cuenta_de()` | Por quién se actúa en esta llamada, o nada. Rechaza en voz alta si no corresponde |
| `retail.fn_persona_de_la_cuenta()`, `fn_actor_persona_id(true)` | Con el modo activo devuelven a la persona elegida (la titular) |
| `retail.fn_firma_quien_anota()` (disparador) | Reescribe `registrado_por`, `creada_por`, `abierta_por`, `cerrado_por`, `reabierto_por`, `corregida_por`, `anotada_por`, `confirmada_por` con la cuenta que entró |
| `retail.anotar_plata_por_otra_persona()` | Anota la plata y la confirma de una vez, con el modo apagado para confirmar |
| `retail.fn_por_quien_anotar()`, `fn_anotaciones_por_otra_persona()` | El selector y las marcas de la pantalla |
| `retail.fn_firma_orden_por_otra()` (disparador) | Al anular o corregir una compra en el modo, `anulada_por` y `actualizada_por` dicen quién fue |
| `retail.fn_anoto_la_compra()` | «Quien compró no recibe» alcanza también a quien la anotó por otra persona (recibir, unir y el rastro en Actividad) |
| cookie `cayla_por_otra_persona` (2 h, solo `/compras`) | Recuerda quién anota y por quién, entre pantallas; otra cuenta no la hereda |
| `sessionStorage` de la pestaña | Si la página vuelve con otra persona o con ninguna (dos horas, otra pestaña), avisa «Dejaste de anotar por …» antes de dejar guardar |

**El modo no se cae en silencio.** Si `fn_por_quien_anotar` falla con alguien ya elegido, Mis compras muestra el error en vez de volver a lo
propio. Definir una prenda en el modo alcanza solo las compras de esa persona, y repetir un envío de plata cambiando de persona se rechaza.

No se reescriben dos columnas porque dicen de quién es la cosa y no quién la tecleó: `despachos.despachado_por` (los envíos de la persona)
y `ordenes_compra.creada_por` («recibió quien compró»).

El gasto oficial de un viaje (`retail.gastos`) también sigue «registrado por» la persona, porque el tope de la planilla de movilidad se
cuenta por esa columna (`fn_no_deducibles_de`). Quién lo tecleó queda en la constancia; Finanzas muestra el nombre de ella y la marca
«lo anotó» solo se ve en «Mis compras».

## Consecuencias que conviene tener presentes

- **Si el Propietario le anota plata a alguien, no puede aprobarle la rendición de esa plata** (la regla de «quien entrega no aprueba»,
  la misma de cuando la entrega en mano). La aprueba otra persona con «Fondos por rendir»; si la titular es líder, otro Admin.
- **La plata anotada no se anula**, ni la propia ni la de otra persona. Elegir mal a la persona en «Me dieron plata» queda escrito; por eso
  el botón la nombra («Anotar S/ 50.00 a Sandra»). La anulación es el siguiente paso y espera el OK de Felipe.
- **El alcance es «Mis compras».** Pagar desde el fondo de otra persona en Gastos, Por pagar o Taller sigue cerrado.
- Un registro sin papel sigue saliendo como pendiente, igual que si lo hubiera anotado su dueña.
- **Qué quiere decir «queda revisado», en la práctica.** La plata queda confirmada en el acto. Las compras y los gastos no tienen un visto
  aparte: pasan solos a los libros con las mismas condiciones que los de su dueña (ADR-0574: el gasto, al terminar el día y si ya hay una
  compra; la compra, cuando llegó la mercadería). Mientras tanto la pantalla dice «En revisión», y lo que no puede pasar solo (le falta un
  dato) queda en «Revisar compras», también para quien lo tecleó.

## Sin decidir (espera a Felipe)

Cosas que antes pedían dos personas y con este modo puede hacer una sola. Hoy quedan permitidas:

- **Terminar el día de otra persona y después recibir esa devolución** (o pagar lo que puso). `recibir_cierre_compras` solo mira que quien
  recibe no sea la titular, no quién declaró el cierre.
- **Anotar gastos o compras pagados de su fondo y después aprobar su rendición.** `fn_rendicion_quien_no_aprueba` solo frena a quien le
  entregó plata, no a quien tecleó el gasto. Lo mismo con un gasto o un papel por completar: `revisar_gasto_compra` y
  `completar_papel_compra` solo miran que quien revisa no sea la titular.

Si se quiere mantener las dos personas, son condiciones en esas funciones; el costo es que hace falta otra persona con el permiso.

Otras dos cosas menores que quedan como están:

- **Un Líder que deja de serlo y vuelve a serlo recupera Propietario solo** (la lista no se toca al bajarlo; mientras no es Líder no puede).
- **La pantalla de Recibir y «Revisar compras» no avisan de antemano** a quien anotó la compra por otra persona («tú la compraste»). La base
  igual lo frena al abrir el envío y Actividad lo anota.

## Cómo se aplica en producción (con OK de Felipe)

1. Pegar en el SQL Editor las tres partes de `20261213182000`, **una por una**, en orden.
2. Tras la parte 1: `select p.nombres, p.apellidos from retail.propietarios x join public.personas p on p.id = x.persona_id where x.quitado_at is null;`
   tiene que devolver solo a Felipe Alvarez (la siembra lo busca por nombre, Admin y Líder; si no lo encuentra, la lista queda vacía y
   nadie puede nada).
3. Recién entonces, publicar la web. La web de antes sigue funcionando con la base nueva.

## Probado

- `pnpm pruebas:propietarios`: quién puede, por quién, en qué funciones, firmas, constancia, compra, reintento de plata, gasto y compra,
  cierre y reapertura del día, gasto oficial, persona inactiva y persona que no compra.
- La base armada desde cero con todas las migraciones en una sola sesión (Postgres 17, sin Docker). Así salió un choque que habría dejado el
  CI en rojo para todos: el ayudante `pg_temp` de esta migración se llamaba igual que el de 56 anteriores y con un parámetro opcional de más.
- `pnpm pruebas:actor-firma` (30/30) con las funciones nuevas declaradas entre las que miran la cuenta.
- Los 11 puntos donde la migración engancha en funciones que ya existen se contaron en producción (solo lectura, 2026-12-13): coinciden.
- Navegador local: elegir persona, aviso, «Me dieron plata» (la base frena una caja sin saldo), guardar plata y un gasto por otra
  persona con su «Lo anotó Felipe», terminar su día, el aviso «Dejaste de anotar por …» con «Volver a …» y «Seguir con lo mío», 375 px y
  modo oscuro. A 375 px ese aviso salía con una letra por renglón (los dos botones le quitaban el ancho al texto): corregido.
- En pantalla, además: anotar una compra por otra persona (con doble clic en guardar queda una sola, a su nombre y firmada por quien la
  tecleó) y sumar y quitar un Propietario.
- Revisión adversaria con agentes: encontró que las columnas de autoría quedaban a nombre de la persona (corregido con el disparador), que
  el modo podía caerse solo a las dos horas, que «quien compró no recibe» se saltaba anotando por otro, y lo de «Sin decidir».
