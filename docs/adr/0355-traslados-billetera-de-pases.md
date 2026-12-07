# ADR-0355 · Traslados como billetera de pases (la opción D)

- **Fecha:** 2026-10-06 · **Estado:** construido en la rama `claude/simular-traslados-sedes-999c9c` (cinco actividades, un commit cada una, más el
  cierre). **Sin migración y sin cambios en producción**: solo web. Verificado: `tsc`, ESLint y las pruebas de `apps/web` en verde (372 archivos);
  el flujo completo contra la base local (contar a ciegas, comparar, confirmar al piso y al almacén, cerrar con nota, anular, enviar un pedido y
  «No la tengo») con Playwright a 1.280 y a 375 px, en claro y en oscuro; el auditor del tema (ADR-0336) en 0 hallazgos.
- **Pedido:** Felipe, 2026-10-06: «No me gusta para nada ese diseño, es muy poco visual y tiene mucho texto que casi nadie se parará a leer». Seis
  maquetas en dos rondas (`docs/maquetas/traslados-visual-2026-10/`, con una prueba ciega de la segunda). Eligió la **D · Pases**: «Me gusta la D,
  implementa tal cual en el sistema».
- **Número:** se escribió como ADR-0354 durante la obra (así lo dicen los mensajes de sus commits); al cerrar, `main` ya tenía un ADR-0354 (historial
  de la prenda) y este pasó al **0355**.
- **Reemplaza:** la disposición de ADR-0242 D-1 («Hoy te toca» como bandeja de tarjetas + la lista con buscador). **Complementa:** ADR-0239 (recibir a
  ciegas, D-129 a D-132), ADR-0242 D-3 y D-6.1, ADR-0328 (la firma de quien recibe), ADR-0353 (el lenguaje visual de Movimientos), ADR-0136
  (movimiento), ADR-0284 (guía de foco).

## El problema

La pantalla de Traslados era una lista de filas con chips, cifras y párrafos. Quien está en la tienda con una caja en la mano no la leía: no sabía cuál
era la suya, si ya había llegado ni qué le tocaba. Los pedidos de otras sedes vivían en una tarjeta aparte, encima, con otra forma.

## Decisiones

**1. Cada traslado es un pase de abordar, y la pantalla es una billetera** (`components/traslados-pases/`, `lib/traslados-pases-reglas.ts`).
DECIDÍ: a la izquierda, los pases apilados en tres pestañas —**Te llegan · Envías · Terminadas**— con lo que te toca arriba, un contador ámbar por
pestaña, un anillo del día («Te tocan 3 cosas hoy») y un buscador chico; a la derecha, el pase grande: de qué sede a cuál en letras grandes, el camión
en su punto del viaje, tres datos y un botón. Elegir un pase **navega** a `/inventario/traslados/<id>`: el grupo de rutas `(billetera)` deja la
billetera en el layout y el pase en la página. ← → pasa de caja; en celular se ve una cosa a la vez.
ES COMO ESTÁ PORQUE los enlaces que ya existen (Movimientos, el WhatsApp de la otra sede, «Ver el traslado» al enviar) tienen que seguir abriendo SU
caja, y «atrás» del navegador tiene que funcionar. DESCARTÉ el pase abierto solo con estado del cliente: rompía todos esos enlaces.

**2. El pase gira: al frente se mira, al reverso se hace** (`ReversoPase.tsx`, `useRecepcion.ts`, `lib/traslados-reverso-reglas.ts`).
DECIDÍ: el botón del frente da vuelta el pase. En el reverso se cuenta (− / +, la pistola o la cámara con `EscanerConteo`), se compara al terminar
(«venían 3 · llegaron 2», y nombra lo que no cuadró: «Faltó 1 Falda Ariana M rosado»), se elige piso o almacén y se confirma; el líder escribe la
nota y cierra con la diferencia; quien envió anula con su motivo. Al terminar, el pase vuelve al frente, le cae un **sello de goma** (RECIBIDA, FALTÓ
ALGO, CON NOTA, ANULADA, ENVIADO, NO LA TENGO) y se abre la siguiente caja que te toca.
La lógica de recibir es **la misma** del panel anterior, movida tal cual a `useRecepcion`: guardado por casilla en fila sin el loader (`x-espera: no`),
reintento al volver la red, envío de lo pendiente al salir, firma de ADR-0328, prenda de más. Se borran `TrasladoDetallePanel`, el recorrido y las
tres ventanas (confirmar, cerrar, anular): lo que decían («Entran 14 prendas al piso…», «Se da por perdida 1 prenda…») va escrito en el reverso.
**Conteo a ciegas (D-130) intacto:** un pase que te llega nunca dice cuántas prendas trae; `esCiego` es la única puerta y lo enviado aparece recién
al terminar de contar.

**3. Los códigos de sede salen del nombre.** «Tienda TRU» → TRU; el Taller se escribe entero (la prueba ciega no entendió «TAL»); una sede sin código
en el nombre («Tienda Lima» en la base local) queda sin «Tienda». DESCARTÉ `public.sedes.codigo` de Dynamic: el de Lima es «003».

**4. Pedidos entre sedes y «Para enviar» también son pases** (`lib/traslados-pedidos-pases-reglas.ts`, `PasePedido.tsx`, `Escenario.tsx`).
DECIDÍ: lo que otra sede te pide va en **Envías** como «LIM te pide 3 prendas», con «No la tengo» y «Enviar a LIM» (maqueta D); lo que subiste para
mandar, como «Para enviar a LIM»; lo que tú pediste, en **Te llegan** mientras siga abierto o pida avisar al cliente o «¿sigue en pie?», y en
**Terminadas** al responderse. Abren en `/inventario/traslados/pedido-<id>` y `enviar-<sede>`; un pedido que ya salió vuelve a la billetera.
Las reglas no cambian: `accionesDe`, `estadoVisible*`, `paraQuien` (el lado que envía nunca ve el nombre del cliente) y las mismas RPC. «Subir al
almacén», «Avisar al cliente» y «¿Sigue en pie?» siguen en sus ventanas. Se borra la tarjeta `PedidosEntreSedes`.

**5. El anillo y el menú cuentan lo mismo.** «Te tocan N» es `numeroDelMenuTraslados`: lo que llega por recibir o revisar (`contarRequierenAccion`)
más lo que te piden (`contarTePiden`). «Para enviar» y lo que pediste se ven pero no suman (como decidió Felipe el 2026-10-04). «Hechas hoy» es lo que
la sede confirmó o cerró hoy como destino y lo que anuló hoy como origen; un pedido respondido no cuenta porque la lista no trae la hora de la
respuesta. Lo exigen dos pruebas.

**6. «Lo siguiente» es el botón del pase recién recibido.** «Bajar estas al piso» o «Imprimir etiquetas» (la regla de ADR-0242 D-6.1, sin cambios)
pasan a ser el botón grande, con su frase encima; «Ver lo que llegó» queda al lado. Si la caja todavía pide revisar, ese botón manda.

**7. Movimiento: excepción a ADR-0136, aprobada por Felipe** («implementa tal cual», 2026-10-06), como la de Movimientos (ADR-0353): el pase que gira,
el sello que cae, las letras que giran como en un aeropuerto al abrir el pase, el camión que corre hasta su punto y el anillo que se llena. Todo corre
**una vez**, con `--ease-cayla`, sin rebote; nada en bucle salvo la señal del atraso (late tres veces y queda quieto). Todo se apaga con
`prefers-reduced-motion`.

**8. El QR y «Guía» en el pase de salida** (actualizado el 2026-10-06). Durante la obra quedaron fuera: dependían de la guía impresa de
ADR-0242 D-3, que no existía, y un QR que no lleva a nada sería peor que ninguno. Ya existe (rama `claude/traslados-guia-impresa`, ver la
actualización de ADR-0242): el frente del pase que sale lleva el QR «va en la caja», como en la maqueta, y el reverso, «Guía» junto a
«Avisar por WhatsApp». Ninguno de los dos dice cuántas van.

## Lo que se mira para saber que funciona

- `lib/traslados-pases-reglas.test.ts`, `traslados-reverso-reglas.test.ts`, `traslados-pedidos-pases-reglas.test.ts`, `sugerencias-traslados.test.ts`.
- La guía de foco: el pase y la billetera, `aplicada` (`lib/guia-de-foco-pantallas.ts`): al contar, la prenda que sigue se enciende y el pie nombra las
  que faltan, con la misma regla que apaga «Terminé de contar» (lo exige una prueba).
- `pnpm --filter web tema:auditar -- --cuenta admin --ruta '/inventario/traslados,/inventario/traslados/[id]' --escenarios`: 0 hallazgos.

## Lo que queda abierto

- ~~**La guía impresa con QR** (ADR-0242 D-3)~~: construida el 2026-10-06 (punto 8 y la actualización de ADR-0242).
- **PR #808** («Colgar en el piso», ADR-0339) cambia textos de Traslados que aquí no se tocaron («Bajar estas al piso»): al fusionar, gana su texto.
- **`/formidable`** sobre el pase: ver la bitácora del día.

## Actualización 2026-12-05 · Al sellar, el frente dice lo mismo que el sello (rama `claude/charming-shtern-773999`)

**El problema.** El 2026-12-04, en local, las cajas 205 y 339 quedaron con el sello RECIBIDA puesto y el frente diciendo todavía «Viene hacia
ti», con «Si ya llegó, ábrela y cuéntala». El sello lo ponía el navegador al instante, con una regla aparte que leía solo el conteo
(`selloAlConfirmar`); el nombre y el botón eran los de la página que el servidor armó antes de recibir, y se ponían al día recién con el
`router.refresh()` de `sellar`: 0,4 s después sin animaciones, 2,3 s con ellas, más lo que tarde la red (en local, con el servidor
compilando, varios segundos). Dos fuentes para un mismo pase: el sello decía «terminada» y el frente, «en camino».

DECIDÍ: al sellar, el reverso arma el frente como queda con **la misma función que usa el servidor** (`vistaDelPase`), sobre los datos del
pase corregidos con lo que respondió la base: `paseAlSellar` (`lib/traslados-pases-reglas.ts`) recibe el desenlace —lo que devolvió
`confirmar_traslado` («cerrada» o «recibido_con_diferencia») y lo contado; al cerrar con nota, lo que faltó y lo que sobró
(`consecuenciaCierre`); o la anulación— y devuelve el frente y el sello, que sale de ese frente. `PaseTraslado` dibuja ese frente desde
que se sella hasta que llega la página nueva (la reconoce porque trae otra `vista`), y desde ahí manda el servidor. El sello sigue cayendo
a su tiempo: al instante sin animaciones, a los 720 ms con ellas, al terminar de girar.
ES COMO ESTÁ PORQUE lo que se ve antes y después de la página nueva sale de la misma función: si el navegador y el servidor llegaran a
decir cosas distintas, lo dice una prueba antes que una tienda (`traslados-pases-reglas.test.ts`, «al sellar…», que recorre los siete
desenlaces en cuatro contextos). De paso quedan iguales al servidor dos sellos que no lo eran: un cierre con nota que deja prendas de más
por revisar ya no queda con «CON NOTA» (cae «LLEGÓ DE MÁS» y se levanta con la página nueva, como «FALTÓ ALGO»), y un cierre en el que el
líder corrigió el conteo hasta que todo coincidió dice RECIBIDA y «Recibida completa».
DESCARTÉ esconder el frente hasta la página nueva (la caja desaparecería justo cuando la persona la mira) y refrescar al instante (la red
y el servidor siguen tardando, y con animaciones la página llegaría a mitad del giro).
SE ROMPE SI `confirmar_traslado` deja de devolver `resultado`, o si `vistaDelPase` empieza a leer un dato que `paseAlSellar` no corrige
(una hora que la base calcula distinto, un campo nuevo del detalle): el frente de esos segundos y el de después volverían a diferir.

**Lo que no cambia:** la billetera de la izquierda (la lista, el anillo y las pestañas) llega aparte, en el layout, y se pone al día con
la página nueva; el pedido que se sella (`PasePedido`) tampoco arma su frente. Los dos quedan en `docs/backlog/2026-12-05-charming-shtern-773999.md`.

## Actualización 2026-12-07 · Al sellar, también la billetera, el pedido y «Ver lo que llegó» (rama `claude/sleepy-hopper-9dea31`)

**El problema.** Desde el 2026-12-05 el frente de la caja dice lo mismo que su sello, pero tres cosas seguían esperando la página nueva
(0,4 s sin animaciones, 2,3 s con ellas, más la red): la billetera de la izquierda (desde 800 px: el mini pase seguía en «Te llegan» como
«Viene hacia ti», y el anillo y las pestañas no contaban la caja), el pedido sellado (ENVIADO, NO LA TENGO o CANCELADO con «No la tengo» y
«Enviar» todavía en su frente) y «Ver lo que llegó», que en ese hueco daba vuelta al reverso de contar.

DECIDÍ: una sola cuenta al sellar, la misma que hará la página nueva. `cajaAlSellar` y `pedidoAlSellar` (`lib/traslados-billetera-reglas.ts`)
devuelven de una vez cómo quedó el pase (la caja con lo contado, la nota o el motivo, `trasladoTrasDesenlace`; el pedido con sus prendas
enviadas o canceladas, `pedidoTrasRespuesta`), su frente (`vistaDelPase`, `vistaDelPedido`), su sello y su lugar en la billetera
(`paseDeCaja`, `paseDePedido`). La billetera lo acomoda con `billeteraAlSellar`: sale de donde estaba y entra donde le toca, ordenado y
contado con las funciones de `componerBilletera`, que desde el commit anterior de esta rama arma también la del servidor. El reverso se
queda con la caja sellada: «Ver lo que llegó» abre lo que llegó, con su nota o su motivo. Cada pieza recuerda sobre qué página se calculó
y vale mientras siga siendo esa: la página nueva trae otra, y desde ahí manda el servidor. Si la escena pasa a la siguiente caja que te
toca, la pestaña abierta y sus vecinos siguen siendo los de antes (la billetera no salta a Terminadas para volver enseguida).
ES COMO ESTÁ PORQUE lo que se dibuja antes y después de la página nueva sale de las mismas funciones puras, y las pruebas «al sellar…» de
`traslados-billetera-reglas.test.ts` exigen que la billetera sellada sea la que el servidor compondría con lo que guardó la base: al
confirmar (completa y con diferencia), cerrar con nota, anular, enviar un pedido y responder «No la tengo».
DESCARTÉ refrescar la billetera aparte apenas se sella (otra petición que tarda lo mismo: el hueco no se cierra, solo se corre), esconder
la billetera o el pase hasta la página nueva (desaparecerían justo cuando la persona los mira) y restar a mano en la billetera («uno menos
en Te llegan»): sería una segunda regla, y tarde o temprano diría otra cosa que el servidor.
SE ROMPE SI `componerBilletera` empieza a leer un dato que `cajaAlSellar` o `pedidoAlSellar` no corrigen (un campo nuevo de la caja o del
pedido, una hora que calcula la base), o si una RPC cambia lo que guarda sin que cambien `trasladoTrasDesenlace` o `pedidoTrasRespuesta`:
la billetera de esos segundos y la de después volverían a diferir. Si la página nueva no llega nunca (el servidor no responde), la
pantalla se queda con lo que respondió la base: no muestra nada que no se haya guardado.

**De paso, un 404 de casi dos meses.** El /chaos de Inventario del 2026-10-14 (bd445768d) le pidió a `[id]/page.tsx` que la dirección
entera fuera un uuid. Un pedido (`pedido-<uuid>`) y «Para enviar» (`enviar-<uuid>`) también son pases, así que desde ese día daban «Esta
pantalla no existe» al abrirlos desde la billetera, y también al pasar a uno de ellos después de sellar otro pase. `esDireccionDePase` mira
el uuid que sigue al prefijo; lo que no es de un pase sigue siendo 404 sin preguntar a la base (commit aparte, con su prueba).

**Lo que sigue esperando la página nueva** (anotado en `docs/backlog/2026-12-07-sleepy-hopper-9dea31.md`): el «2 de 5» bajo el pase (a
propósito, ver arriba), el número del menú lateral, «Lo siguiente» de una caja recién recibida (la frase de dónde quedó y los botones
«Imprimir etiquetas» o «Bajar estas al piso»: piden saber si ves Existencias y qué prendas tienen aquí otro precio, que hoy solo arma el
servidor), el nombre de quien cerró o anuló, el número de la caja en que salió un pedido y la fila del sobrante de un cierre con nota.
