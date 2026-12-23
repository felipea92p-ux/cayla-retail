# ADR-0758 · Los sondeos del navegador: un reloj por pestaña, una firma de campañas barata y un pulso

- **Fecha:** 2026-12-22 · **Estado:** pasos 1 y 2 construidos. El paso 1 es solo web. El paso 2 es la migración
  `20261223013000_campanas_firma_barata.sql`, **sin pegar en producción**: la pega Felipe. El paso 3 se suma a este mismo ADR con su commit.
- **Pidió:** Felipe, al aprobar las correcciones del informe de rendimiento (`docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md`,
  hallazgo H3).
- **Sigue a:** ADR-0363 (precios en vivo en todo el ERP), ADR-0603 (el aviso por WebSocket de `stock` y `ventas`), ADR-0701 (tickets del piso a la
  caja), ADR-0670 (la estación de impresión), ADR-0690 (barrido del piso), ADR-0305 (recordatorio de cierre), ADR-0161 (el combo «Responsable») y
  ADR-0622 (medir con volumen y no cambiar ninguna respuesta).

## El problema

El navegador del ERP hace **112 mil peticiones al día** a la base, y casi todas son la misma pregunta: «¿cambió algo?». Medido el 2026-12-22 en
los registros de la API de producción (24 h): `fn_catalogo_version` 18.620, `tomar_impresion` 17.576, `tomar_etiquetas` 14.033, `campanas_firma`
12.990, `fn_tickets_compartidos` 11.053, cuatro listas de Vender unas 5.800 cada una, `fn_asesoras_de_turno` 3.863 y `fn_stock_huella` 2.098.
Una pestaña de Vender con la caja abierta hace unas 50 por minuto.

Contra eso, lo que de verdad cambia: campañas y etiquetas, 119 escrituras al día (las reglas de campaña, ninguna en 40 días); impresiones y tickets,
26 escrituras contra unos 36 mil sondeos.

**Analogía CAYLA.** Es como si cada vendedora caminara al almacén cada 10 segundos a preguntar «¿llegó algo?», y cada una por su cuenta: la que
arma el ticket, la que mira precios y la que espera una boleta. Casi siempre la respuesta es «no». Lo que sigue hace que vaya una sola, con una
sola pregunta corta, y que nadie camine cuando la tienda está cerrada para esa cuenta.

## La tabla de sondeos (leída del código, `apps/web`)

«Sondeo de fondo» es el que corre solo mientras la pantalla está abierta. «Espera acotada» la arranca una acción de la persona y termina sola.
La columna «Oculta» dice si sigue con la pestaña atrás; «Sin sesión», lo que pasaba **antes** de este ADR.

### Sondeos de fondo que van a la base desde el navegador

| # | Dónde (archivo) | Qué pide | Cada | En qué pantallas y cuentas | Qué hace si cambió | Oculta | Sin sesión (antes) |
|---|---|---|---|---|---|---|---|
| 1 | `components/PreciosEnVivo.tsx` | `fn_catalogo_version` y `campanas_firma` | 10 s | El marco: toda pantalla del ERP, toda cuenta. Se aparta en Vender con la caja abierta | `router.refresh()` de la pantalla abierta (unas 40 consultas) | No | Seguía: 2 errores cada 10 s |
| 2 | `lib/usePreciosEnVivo.ts` | `fn_catalogo_version`, `campanas_vigentes`, `fn_precios_en_sede`, `ofertas_de_grupo_vigentes`, `ofertas_de_monto_vigentes` (y `variantes` si subió la versión) | 10 s | Vender con la caja abierta | Corrige la grilla y el ticket armado, y avisa | No | Seguía: 5 errores cada 10 s |
| 3 | `lib/useOfertasAlDia.ts` | `campanas_vigentes`, `ofertas_de_grupo_vigentes`, `ofertas_de_monto_vigentes` | 10 s | Apartar (con la caja abierta) | `router.refresh()` si cambió algo de las prendas a la vista | No | Seguía |
| 4 | `lib/useTicketsDelPiso.ts` | `fn_tickets_compartidos` | 5 s | Vender con la caja abierta, si la cuenta ve los tickets del piso | Pinta la lista de tickets que esperan | No | Seguía |
| 5 | `lib/useStockEnVivo.ts` | `fn_stock_huella` y, si cambió, `stock` de la sede | 10 s (60 s con el aviso en vivo conectado) | Vender, Apartar y Cambios con la caja abierta | Corrige el stock en pantalla | No | Seguía |
| 6 | `lib/useCajaEnVivo.ts` | `fn_sello_caja` | 5 s | Caja con la caja abierta | `router.refresh()` | No | Seguía, con retroceso |
| 7 | `lib/useDeTurno.ts` | `fn_asesoras_de_turno` | 20 s | **Uno por cada `useResponsable()` montado** (228 archivos lo usan): toda pantalla que guarda, salvo el Admin y las terminales con firma de respaldo | Actualiza el combo «Responsable» | No | Seguía |
| 8 | `components/impresion/EstacionActiva.tsx` | `tomar_impresion` (toma un trabajo) | 10 s | El marco, solo en la computadora que imprime boletas sin cuadro (la ventana «CAYLA Caja» o la Mac con la ticketera) | Imprime la boleta y la marca | **Sí** | Seguía: «sin conexión con la cola» |
| 9 | `components/impresion/EstacionDeEtiquetasActiva.tsx` | `tomar_etiquetas` (toma un trabajo) | 5 s | El marco, solo en la computadora del almacén que imprime en la Brother sin cuadro | Imprime la tanda y la marca | **Sí** con el ayudante; sin él, no | Seguía |
| 10 | `components/barrido-piso/BarridoPiso.tsx` | `fn_barrido_piso_estado` | 5 s | Solo la pantalla Barrido del piso | Se suma al barrido abierto o lo cierra | No | Seguía |

### Sondeos de fondo que no van a la base desde el navegador

| # | Dónde | Qué pide | Cada | Dónde corre | Sin sesión |
|---|---|---|---|---|---|
| 11 | `components/RecordatorioCierreCaja.tsx` | `GET /api/caja/recordatorio` (el servidor lee la caja) | 60 s con el aviso a la vista; 5 min si no | El marco, solo cuentas que pueden cerrar caja. Sigue oculta | La barrera (`proxy.ts`) responde 401 sin tocar la base |
| 12 | `components/observatorio/Observatorio.tsx` | `GET /api/observatorio` | 30 s | Inicio del Admin, pestaña a la vista | 401 de la barrera |
| 13 | `components/guia-remision/AvisoDeGuias.tsx` | `POST /api/lucode/guia/consultar` | 30 s | El marco, solo si este navegador tiene guías esperando a SUNAT; a la vista | 401 de la barrera |
| 14 | `components/SinConexion.tsx` | `/auth/v1/health` | 20 s | El marco, solo mientras el navegador dice «sin red» | No necesita sesión |
| 15 | `components/VersionNueva.tsx` | la versión publicada (a Vercel, no a la base) | 5 min | El marco, a la vista | No toca la base |
| 16 | `components/CronometroDelClic.tsx` | manda tiempos (`/api/tiempos`), si hay | 30 s | El marco | No toca la base |
| 17 | `lib/ayudante-de-boletas.ts` | `http://127.0.0.1:9631/estado` (el ayudante local) | 30 s | Mac o Windows de escritorio | No toca la base |
| 18 | `components/PuntoDeVenta.tsx`, `lib/useColaOffline.ts` | sube lo guardado sin conexión, si hay | 30 s | Vender y las pantallas con cola | No es un sondeo: es una escritura pendiente |

### Esperas acotadas (las arranca la persona y terminan solas)

| # | Dónde | Qué pide | Cada | Hasta |
|---|---|---|---|---|
| 19 | `components/punto-de-venta/useEsperaDelCartel.ts` | `resumen_clienta_caja` | 3 s | Que el cliente se una al club, o 10 min |
| 20 | `components/recepcion-conteo/FotoPorQr.tsx` | `fn_fotos_por_qr_llegadas` | 2,5 s | Que llegue la foto o venza el código |
| 21 | `components/impresion/colaDeLaCaja.ts` | `fn_impresion_estado` | 3 s los primeros 3 min; después 20 s | Que salga la boleta, o 3 h. Sigue oculta |
| 22 | `components/impresion/colaDelAlmacen.ts` | `fn_etiquetas_estado` | igual | Que salga la tanda, o 3 h. Sigue oculta |
| 23 | `components/cambios-documentos/DocumentosDelTicket.tsx` | `comprobantes` del cambio | 3 s | Que SUNAT conteste, o 30 s |
| 24 | `components/punto-de-venta/EnviarBoleta.tsx` | `comprobantes` de la venta | 2 s | Que llegue el PDF, o 20 s |
| 25 | `components/RefrescoTrasCorte.tsx` | `/auth/v1/health` | con retroceso | Que la base responda tras un guardado sin respuesta |

## Paso 1 · Los sondeos de Vender y del marco (solo web)

DECIDÍ:

1. **Un solo reloj de turno por pestaña y sede** (`lib/turno-compartido.ts`, con su prueba). La lista de quién está de turno vive en un solo
   lugar y todos los combos «Responsable» montados la leen de ahí. El primero que escucha arranca el reloj de 20 s y el último lo apaga. Cada
   combo que se monta sigue preguntando al llegar; abrir el combo y «Actualizar lista» siguen preguntando ya; volver a la pestaña, a la ventana
   o a la red, también. Una lectura igual a la anterior ya no repinta ningún combo.
2. **Ningún sondeo que va a la base corre sin sesión** (`lib/sesion-del-navegador.ts`): los diez de fondo (filas 1 a 10) y las cuatro esperas
   que llaman una función (filas 19 a 22) preguntan primero si el navegador tiene sesión. Es la misma lectura de cookies que supabase-js hace
   antes de cada petición; sin sesión no sale la petición. Los que se pausan con la pestaña oculta se siguen pausando, y las dos estaciones
   siguen trabajando ocultas, como antes.
3. **Vender pregunta la firma de las campañas antes de bajar la lista** (`lib/usePreciosEnVivo.ts`, reglas en
   `lib/precios-en-vivo-reglas.ts`). Con la misma firma de la última lectura buena, la lista no viaja (en el Aniversario eran 2.518 filas y
   unos 420 KB cada 10 s por caja). La firma se recuerda solo si otra, pedida después de la lista, dice lo mismo: un cambio que fue y volvió no
   deja a la caja con la lista intermedia (la misma regla de la huella del stock).
4. **El refresco automático no se salta en ninguna pantalla.** Ver «Lo que se midió y no se construyó».

DESCARTÉ:

- **Que Vender deje de leer los 3x2, los montos y los precios propios mientras la firma no cambie.** `campanas_firma` es el md5 de la lista de
  «% menos» por prenda: un 3x2 o un monto que se activa no la cambia, y la caja lo omitiría hasta recargar (la base rechazaría el cobro con
  `venta_grupo_omitido`, que es el error que esas lecturas vinieron a quitar). Los precios propios dependen además de `familias.entra_a_motores`,
  que hoy no sube la versión del catálogo. Con la firma de hoy solo una de las cuatro listas se puede saltar sin perder un cambio; las otras tres
  se saltan en el paso 3, con una llave que sí las cubre.
- **Un reloj de turno para toda la pestaña sin importar la sede.** Una hoja puede pedir el responsable de otra sede; cada sede tiene su lista.
- **Callar también lo que la persona pide con un toque cuando no hay sesión.** «Actualizar lista» se intenta igual: así el combo dice «no se pudo
  leer» en vez de quedarse mudo.
- **Coordinar varias pestañas del mismo equipo** (una sola pregunta para las tres). Pide un candado entre pestañas (`navigator.locks` o un
  `SharedWorker`) y una pestaña congelada por el navegador lo dejaría tomado; las pestañas ocultas ya no sondean, salvo las dos estaciones.

SE ROMPE SI:

- **Alguien vuelve a poner un `setInterval` propio contra `fn_asesoras_de_turno`:** vuelve a haber un reloj por pieza. La lista se pide con
  `useDeTurno` (o `useResponsable`), nunca directo.
- **Un sondeo nuevo no pregunta `haySesion()`:** vuelve a dar «permission denied» cada pocos segundos cuando la sesión vence.
- **`campanas_firma` deja de cambiar cuando cambia la lista de campañas:** la caja se quedaría con la lista vieja. Lo cuida la prueba de la base
  de esa función (`pnpm pruebas:campanas-por-sede`, caso 12).

## Paso 2 · La firma de campañas, barata (`20261223013000_campanas_firma_barata.sql`)

**El problema.** `campanas_firma(tienda)` era el md5 de `campanas_vigentes(tienda)`: para responder «¿cambió?» resolvía todas las variantes de
la tienda contra todas las campañas y ofertas. 43 ms por llamada en producción (7.872 al día, el 5,6 % del tiempo de la base). Con un año de
datos y un Aniversario, **segundos y 152 mil bloques** por llamada.

**El concepto.** Para saber si algo cambió no hace falta volver a calcularlo: alcanza con anotar cada vez que alguien lo toca. Un contador que
sube con cada escritura dice «cambió» en una lectura de una fila. Lo que un contador no ve es el paso del tiempo (una campaña que empieza mañana
no escribe nada): por eso la llave lleva también el día. **Analogía CAYLA:** en vez de revisar prenda por prenda todo el piso para saber si
cambió una etiqueta de descuento, se mira el número de la última hoja del cuaderno donde se anota cada cambio de etiquetas, y la fecha de hoy.
**Mal hecho** se vería así: un contador en `stock` o en `ventas`, donde cada venta tendría que esperar a la anterior para subirlo.

DECIDÍ:

1. **Un contador de campañas** (`retail.campanas_version`, una fila) que sube por un disparador **por sentencia** en las 12 tablas de campañas,
   ofertas y etiquetas de prenda (`etiquetas`, `variante_etiquetas`, `etiqueta_categorias`, `campana_sedes`, `campana_reglas` y sus seis tablas
   hijas, y `empresas`). Es el patrón de `catalogo_version` (20260923184300). Ninguna de esas tablas la escribe una venta.
2. **La llave** (`retail.fn_campanas_llave()`): `v<versión del catálogo>.c<versión de campañas>.d<día de Lima>.f<firma de las funciones>`.
   - La versión del catálogo cubre `variantes`, `productos` y `categorias`, que ya la suben: no reciben otro disparador.
   - `familias` pasa a subir la versión del catálogo: su «entra a los motores» decide qué prenda admite precio 0 y qué alcanza un monto de toda
     la compra, y no lo cubría ningún contador.
   - El día alcanza porque todas las vigencias son por día (`date` y días de la semana) y todo el árbol toma el tiempo de `fn_hoy_lima()`.
   - La firma de las funciones (`pg_proc.xmin`, como en la huella de la tienda web): una migración que cambia la regla de qué campaña rige
     cambia la lista sin escribir en ninguna tabla.
3. **`campanas_firma(tienda)` devuelve esa llave.** Conserva su nombre, sus argumentos y sus permisos. La web publicada solo compara el texto
   con el anterior, así que sigue funcionando sin tocarla.
4. **La llave cubre más que la firma de antes:** también las ofertas de grupo, los montos y los precios propios de la tienda. Es lo que deja
   que, en el paso 3, la caja no baje ninguna de sus cuatro listas mientras la llave no cambie.

DESCARTÉ (con su porqué en la migración): un disparador en `stock`, `ventas` o `movimientos`; una suma de hashes de las tablas en cada sondeo;
guardar el md5 y recalcularlo solo al subir el contador (la función tendría que escribir); ordenar los candados de los dos contadores tomando
la fila del catálogo desde el disparador de campañas (una corrección de datos sobre `etiquetas` dejaría esperando a Recibir mercadería); y
repetir en la llave la regla de «qué campaña rige ahora», que sería una segunda copia de `fn_campanas_en_sede`.

**Cambia una decisión de ADR-0363.** Aquel ADR descartó «una versión de precios en la base (migración con disparadores en etiquetas)» por dos
razones: era un cambio de esquema para ahorrar una lectura, y no vería las campañas que empiezan o terminan por fecha. La segunda ya no aplica
(el día va en la llave), y la primera cambió de tamaño: esa lectura es hoy el 5,6 % del tiempo de la base.

**Lo que cambia para quien la sondea:** la llave cambia SIEMPRE que cambiaría la firma de antes, y además cuando alguien pone una insignia que
no es campaña, renombra una campaña o toca una campaña de otra tienda. Eso cuesta una relectura (en el marco, un `router.refresh()`), no un
dato viejo. Las tablas de campañas se escriben 119 filas al día; el número de sentencias, que es lo que cuenta, es menor.

SE ROMPE SI:

- **Una función del árbol empieza a leer una tabla nueva y nadie le pone el disparador.** La prueba recorre el árbol en la base y falla con el
  nombre de la tabla.
- **Una campaña u oferta gana vigencia por hora.** La prueba falla si una tabla de campañas gana una columna de hora o si el árbol mira el reloj
  por otro lado que `fn_hoy_lima()`.
- **Una función escribe primero en campañas y después en el catálogo** mientras otra lo hace al revés: la base aborta una por interbloqueo.
  Hoy las tres que escriben en los dos lados lo hacen en el mismo orden; la prueba lo vigila.
- **Alguien carga datos con los disparadores apagados:** al terminar hay que subir el contador a mano.

**Medido** (`node scripts/pruebas/campanas_firma_barata.mjs --base <copia con volumen> --medir`; 24.060 variantes, 4.286 en campaña en la
tienda, mediana de 3 corridas dentro de un ROLLBACK). Los milisegundos dependen de la carga de la máquina; los bloques, no.

| | Antes (md5 de la lista) | Después (la llave) |
|---|---|---|
| Con un Aniversario y cinco ofertas | 2,3 a 15 s · **152.465 bloques** | 0,3 a 0,6 ms · **45 bloques** |
| Sin ninguna campaña vigente | 5,6 ms · 64 bloques | 0,3 a 0,6 ms · 45 bloques |

## Lo que se midió y no se construyó: saltar el refresco en las pantallas sin catálogo

El pedido era saltar el `router.refresh()` automático solo donde es comprobable que no se ve nada del catálogo ni de precios. Se comprobó con
un programa (no quedó en el repo: es de una sola vez) que, para cada una de las 150 pantallas de `app/(app)`, sigue los imports del lado
servidor, junta lo que le pide a la base (`.rpc`, `.from` y los recursos incrustados) y recorre el árbol de cada función en `pg_proc` hasta sus
tablas. Una pantalla «no toca el catálogo» si no llega a ninguna de las 12 tablas que suben `catalogo_version` ni a las 13 que alimentan las
campañas.

- **129 de 150 pantallas leen el catálogo o las campañas en el servidor.** Entre ellas, todas las que quedan abiertas el día entero: Inicio,
  Vender, Caja (`fn_ventas_del_dia` llega a `variantes`), Existencias, Recibir, Productos, Traslados y Finanzas ▸ Resumen.
- **21 no lo leen:** Actividad, Historial de caja, Colaboradores, Comprobantes (Hoy, Este mes, Por reintentar y Series), SIRE, Beneficios del
  club, Proveedores de producción, Libro de reclamaciones, Recomendaciones, Presupuesto, Escenarios, Efectivo, «Elige sede», «Sin acceso» y
  cuatro que solo redirigen. Ninguna es una pantalla en la que alguien se queda horas.
- **Y en ninguna el refresco es invisible de verdad.** El marco de toda pantalla trae datos que ese mismo refresco pone al día: los contadores
  del menú («Traslados», «Pedidos web») y las reglas del precio sugerido (`fn_reglas_de_precio`, que lee `marcas`). Saltarlo obligaría a
  dejarlo pendiente y hacerlo al llegar a otra pantalla, y de rebote esas 21 dejarían de recibir lo demás que hoy se actualiza con cada
  refresco (los comprobantes del día, quién está de turno).

Con la duda, se queda: no se salta en ninguna. La ganancia posible era de una fracción chica de los refrescos, a cambio de un estado nuevo en
una pieza que corre en todas las pantallas. La palanca de verdad es otra y la decide Felipe (ver «Decisiones para Felipe»).

## Decisiones para Felipe

- **Que una foto o un código de barras no rehagan todas las pantallas.** `catalogo_version` sube 294 veces al día y cada subida rehace la
  pantalla abierta en cada pestaña. Separar «cambió un precio» de «cambió otra cosa del catálogo» pide un segundo contador en `variantes` y
  decidir qué pantallas escuchan cuál. **Ganas:** la mayoría de esos refrescos desaparece. **Pagas:** un cambio de nombre o de foto ya no
  llega solo a las pantallas abiertas hasta que la persona navega.
- **Juntar las ráfagas.** Quien guarda veinte fotos seguidas hace que cada pestaña se rehaga hasta doce veces en dos minutos. Esperar unos
  20 s de calma antes de rehacer las junta en una. **Pagas:** un precio cambiado tarda hasta 30 s en verse en las pantallas que no son Vender.

## Verificado

- **Paso 2.** `node scripts/pruebas/campanas_firma_barata.mjs --base <copia con un año de datos>`: 72 de 72. En 45 escenarios (cada tabla del
  árbol, las sedes de una campaña, prendas que entran y salen, cuatro cruces de día y el reemplazo de una función) la llave cambia siempre; en
  36 de ellos cambió la firma de antes, y en los otros 9 cambió algo que la firma de antes no veía. Sin cambios no cambia. Cinco controles
  (una llave sin el contador, sin el día, sin la versión del catálogo, sin la firma de funciones, y un disparador apagado) salen en rojo, cada
  uno en su escenario. La migración se pegó dos veces en una transacción, y el candado md5 rechaza una `campanas_firma` ajena.
  `node scripts/pruebas/campanas_por_sede.mjs --base <la misma>`: 21 de 21, con su caso 12 puesto al día (ya no exige que sea el md5 de la lista).
- **Paso 1.** `pnpm --filter web exec vitest run lib/turno-compartido.test.ts lib/precios-en-vivo-reglas.test.ts lib/precios-en-vivo-firma.test.ts`: en
  verde. La prueba del reloj compartido arma tres combos de la misma sede y exige una sola pregunta por vuelta, que el último en irse apague
  el reloj, que sin sesión o con la pestaña oculta no se pregunte, y que una lectura vieja no pise a una más nueva.
- Los vigías que miran estos archivos: `relleno-silencioso`, `antes-de-declarar`, `arquitectura-cliente-servidor`, `stock-en-vivo-olvidar`,
  `apartada-cableado`, `stock-una-sola-cifra` y `vidrio-contraste`, en verde. `eslint` de los archivos tocados, limpio.

## No verificado

- **En el navegador.** El reloj compartido, la firma antes de la lista y el corte sin sesión no se abrieron en pantalla: los verifica la sesión
  principal al integrar.
- **Los 113 errores diarios de «permission denied».** Se dedujo del código que vienen de sondeos sin sesión; cuántos quedan se ve en los
  registros de la API después de publicar.
