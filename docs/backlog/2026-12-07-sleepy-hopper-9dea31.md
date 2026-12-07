## 🛂 Traslados: al sellar, la billetera, el pedido y «Ver lo que llegó» dicen lo mismo que el sello (2026-12-07, ADR-0355 act. 2026-12-07) — solo web, sin migración; rama `claude/sleepy-hopper-9dea31`

Lo que dejó abierto `docs/backlog/2026-12-05-charming-shtern-773999.md`: desde el 2026-12-05 el frente de la caja cambia junto con su
sello, pero la billetera de la izquierda, el pedido sellado y «Ver lo que llegó» seguían esperando la página nueva (0,4 s sin
animaciones, 2,3 s con ellas, más la red).

- [x] **Causa:** la billetera vive en el layout (`(billetera)/layout.tsx`) y solo se pone al día con el `router.refresh()`; el pedido
  sellado (`PasePedido`) no armaba su frente; el reverso de la caja leía los datos de la página vieja, así que en el hueco seguía siendo
  el de contar.
- [x] **Arreglo:** `cajaAlSellar`, `pedidoAlSellar` y `billeteraAlSellar` (`lib/traslados-billetera-reglas.ts`) devuelven de una vez el
  pase como quedó (`trasladoTrasDesenlace`, `pedidoTrasRespuesta`), su frente (`vistaDelPase`, `vistaDelPedido`), su sello y su lugar en
  la billetera, con las mismas funciones que arman la del servidor (`componerBilletera`, primer commit de la rama, solo refactor).
  `PaseTraslado` le pasa la billetera sellada a `Billetera` (`useAlSellarEnBilletera`), que la muestra mientras la página siga siendo la
  misma; el reverso se queda con la caja sellada y `PasePedido` arma su frente sellado. Sin migración.
- [x] **De paso, un 404 desde el 2026-10-14** (commit aparte): `[id]/page.tsx` pedía que la dirección entera fuera un uuid (bd445768d),
  así que un pedido (`pedido-<uuid>`) y «Para enviar» (`enviar-<uuid>`) daban «Esta pantalla no existe» al abrirlos desde la billetera.
  `esDireccionDePase` (`lib/traslados-pedidos-pases-reglas.ts`) mira el uuid que sigue al prefijo; lo demás sigue siendo 404 sin
  preguntar a la base.
- [x] **Pruebas:** 10 nuevas «al sellar…» en `traslados-billetera-reglas.test.ts` (recibida completa, con diferencia, cerrada con nota con
  una de más, anulada, una caja de otras sedes, enviar lo que te piden, «No la tengo», cancelar lo que pediste también cuando se pidió
  hace más de una semana, dos sellos seguidos y el pase de la billetera igual al grande): cada una exige que la billetera sellada sea la
  que el servidor compondría con lo que guardó la base. Las de `traslados-pases-reglas.test.ts` pasan a una tabla de 7 desenlaces por 4
  sedes que exige además que el reverso ya no sea el de contar. Una de `esDireccionDePase`. Todo `apps/web` en verde (1008 archivos,
  169 679 pruebas); `tsc`, `knip` y `knip:produccion` limpios.
- [x] **En el navegador, base local** (sesiones de Tienda Trujillo y del Taller), con la página nueva retrasada a propósito: a 1440 px sin
  animaciones, confirmar completa (Nº 3), con diferencia (Nº 4), confirmar y cerrar con nota en el mismo hueco (Nº 5), enviar un pedido,
  responder «No la tengo» y anular desde el Taller (Nº 9); a 375 px sin animaciones (Nº 6) y a 1440 y 375 px con animaciones (Nº 7 y 8),
  con «Ver lo que llegó» en el hueco. La lista, el anillo y las pestañas cambian entre 80 y 160 ms después del sello, y la página nueva
  trae los mismos números.
- [ ] **El «2 de 5» bajo el pase** sigue contando la pestaña de antes hasta la página nueva. Es a propósito: si la escena pasa a la
  siguiente caja que te toca, la billetera no salta a Terminadas para volver enseguida.
- [ ] **El número del menú lateral** («Traslados» con su cuenta) se pone al día con la página nueva: lo arma el layout de la app, no la
  billetera.
- [ ] **«Lo siguiente» de una caja recién recibida** (dónde quedaron las prendas, «Imprimir etiquetas», «Bajar estas al piso») llega con
  la página nueva: pide saber si la cuenta ve Existencias y qué prendas tienen aquí otro precio, que hoy solo arma el servidor
  (`loSiguienteDeLaRecepcion` en `EscenarioPase`). Si la escena se queda en la misma caja (era la última), el botón principal cambia
  cuando llega la página.
- [ ] **Lo que numera o nombra la base** llega con la página nueva: quién cerró o anuló, el número de la caja en que salió un pedido y la
  fila del sobrante de un cierre con nota.
- [ ] **Anular una caja que llevaba un pedido para apartar:** `anular_traslado` devuelve ese pedido a «pedido», pero la billetera sellada
  no lo sabe; vuelve a «Te piden» (y al anillo) recién con la página nueva.
- [ ] **De antes, no de este cambio:** Terminadas lee solo las 30 cajas más recientes; si la página tarda y la persona da vuelta a un pase
  en ese hueco, el paso solo a la siguiente caja se lo lleva; la fecha del sello sale del reloj del navegador.
