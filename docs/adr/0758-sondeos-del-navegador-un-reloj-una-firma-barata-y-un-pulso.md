# ADR-0758 · Los sondeos del navegador: un reloj por pestaña, una firma de campañas barata y un pulso

- **Fecha:** 2026-12-22, terminado el 2026-12-23 · **Estado:** los tres pasos construidos. El paso 1 es solo web. El paso 2 es la migración
  `20261223013000_campanas_firma_barata.sql` y el paso 3 la migración `20261223014000_pulso.sql` más la web que la usa. Las dos migraciones
  están **pegadas en producción desde el 2026-12-23**, en su orden: primero la 013000, después la 014000, y recién entonces la web. Respecto de `20261223035000`
  (los vocabularios, ADR-0765), en cualquier orden.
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
   siguen trabajando ocultas, como antes. **Callar la petición no es callar el aviso:** sin sesión la insignia de la estación sigue
   diciendo «sin conexión con la cola» y el combo «no se pudo leer», como cuando la base rechazaba la pregunta.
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
5. **La migración comprueba la cobertura en la base donde se pega.** Las cuatro listas leen dieciocho tablas; antes de cambiar
   `campanas_firma` revisa que las dieciocho tengan encendido su disparador de contador (los seis del catálogo vienen de migraciones
   anteriores). Si en esa base falta uno, aborta nombrando la tabla y no aplica nada. Sin esto, una diferencia entre producción y el
   repo dejaría a la caja con un precio propio viejo sin que nada avisara.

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
tienda, mediana de 3 corridas dentro de un ROLLBACK): de 2,9 s y **152.496 bloques** a 0,1 ms y **42 bloques** por llamada.

## Paso 3 · Un pulso por pestaña (`20261223014000_pulso.sql` y `lib/pulso-de-pestana*.ts`)

**El problema.** Cada pieza que necesita saber «¿cambió algo?» tenía su propio reloj y su propia petición: el marco, Vender, los tickets
del piso, el combo «Responsable», la caja y las dos estaciones de impresión. Cada petición paga un costo fijo aunque la respuesta sea
«nada»: la conexión, la sesión, y en la base la pregunta «¿quién eres y qué puedes ver?», que es casi todo lo que cuesta un sondeo
(`fn_ve_modulo` lee 69 de los 76 bloques del sondeo de tickets).

**El concepto.** Un pulso es una sola pregunta periódica que trae varias respuestas cortas, y cada pieza hace su trabajo de verdad solo
si su respuesta cambió. La pestaña tiene UN reloj; en cada latido junta lo que le toca a cada pieza y lo pide en una petición.
**Analogía CAYLA:** en vez de que la cajera, la del probador y la del almacén crucen la tienda cada una a preguntar lo suyo, pasa una sola
con la lista de preguntas y vuelve con todas las respuestas. **Mal hecho** se vería así: un pulso que además toma la boleta por imprimir
(un sondeo que escribe y bloquea), o uno que late al ritmo de la pieza más lenta y deja a la caja sin enterarse de un ticket por 20 s.
Para volver a verlo: `supabase/migrations/20261223014000_pulso.sql` (la función) y `apps/web/lib/pulso-de-pestana.ts` (el reloj).

DECIDÍ:

1. **`retail.fn_pulso(tienda, señales, caja)`**, estable y de solo lectura, devuelve una clave por señal pedida: `catalogo`, `campanas`
   (la llave del paso 2), `tickets` (la lista entera, que casi siempre viene vacía), `impresiones` y `etiquetas` (`{hay, pendientes}`),
   `turno` (una huella) y `caja` (el sello). La web pide en cada latido solo las señales de las piezas a las que les toca.
2. **Nadie se entera más tarde que antes** (mientras la base responde; cuando no responde, ver la actualización del 2026-12-30, al final).
   Cada pieza declara su periodo de siempre; el reloj late al ritmo de la más rápida y atiende a
   cada una a más tardar cuando se cumple el suyo (`aQuienesLesToca`, `proximaVez`). La que después del latido tiene que ir a buscar algo
   (la lista de turno, la boleta, las campañas) hace dos viajes donde antes hacía uno: su próximo latido se adelanta lo que tardó este
   (`adelanto`), para que el segundo no se sume. Una pieza que se monta late al llegar, y todas laten al volver a la pestaña, a la
   ventana o a la red. Con la pestaña oculta solo laten las estaciones, como antes.
3. **Cada señal se protege como la función que reemplaza.** «¿Opera esta sede?» y «¿ve Vender?» se preguntan una vez por latido a las
   mismas puertas de siempre. Una señal que la cuenta no puede leer viene en `null`, y la pantalla pregunta entonces a la función de
   siempre, que la rechaza como siempre.
4. **El pulso nunca toma ni bloquea.** `tomar_impresion` y `tomar_etiquetas` siguen siendo quienes toman el trabajo; la estación las
   llama cuando el pulso dice que hay algo, y una vez por minuto aunque diga que no (la mirada de respaldo).
5. **La huella de turno junta lo que `fn_asesoras_de_turno` lee**, no lo que devuelve: las marcas y jornadas de hoy en la sede, las
   personas y quiénes tienen acceso. Si hay alguien por traer de Dynamic (ADR-0746), la señal calla (`null`) y el combo pide la lista en
   cada vuelta, como siempre: a esa persona solo la trae la lista, y si el alta falla se reintenta cada 20 s, no cada minuto.
6. **El pulso sabe cuándo dejó de ser de fiar.** Lleva anotada la huella (md5 del cuerpo) de las seis funciones que copia y la mira en
   cada latido (`fn_pulso_funciones_cambiadas`): si una ya no es la que se comparó, porque otra migración la cambió o porque en esa base
   nunca fue la del repo, su señal calla y la pantalla le pregunta a la función. Se pierde el ahorro, nunca una boleta ni un permiso.
7. **La migración comprueba sus disparadores en la base donde se pega.** El pulso dice «no cambió nada» mirando dos contadores. Antes de
   crear nada revisa, tabla por tabla y por su nombre, que las 13 del catálogo y las 12 de campañas tengan encendido su disparador; si
   falta uno, aborta nombrándola. No cuenta cuántas hay: hoy en producción son 12 las que suben la versión del catálogo y con los
   vocabularios (ADR-0765) serán 19, y esa migración se puede pegar antes o después.
8. **Una petición compartida no puede volverse un solo punto donde todo se calla.** Cuatro defensas:
   - **Una señal trabada no atrasa a las demás.** Con `public.marcajes` tomada por una migración de Dynamic antes esperaba solo el combo.
     El pulso no espera un candado más de medio segundo (`lock_timeout` de la función) y cada señal de la sede va en su propio bloque.
   - **Si el pulso no está o falla, cada pieza sondea como antes.** Sin la función en la base se reintenta a los 5 min, a los 10 y así
     hasta una vez por hora (cada intento es un 404 en la consola); si una petición falla, a los 30 s.
   - **Un pulso que falló está en duda:** se lo vuelve a probar sin que nadie lo espere (`responder`, la sonda). Sin esto, uno colgado
     hacía esperar un compás entero cada 30 s: un ticket pasaba de 5 a 10 s y una boleta de 10 a 20 s.
   - **El tiempo se cuenta con un reloj que solo avanza** (`relojDelPulso`), no con la hora del equipo. Con `Date.now()`, el día que
     Windows corrige la hora una hora hacia atrás la pestaña se quedaba muda una hora; los `setInterval` de antes ni se enteraban.

DESCARTÉ:

- **Que el pulso tome la boleta si la hay.** Tomar escribe y bloquea una fila; un sondeo que escribe no puede correr en solo lectura.
- **Una huella de stock dentro del pulso.** `fn_stock_huella` recorre el stock de toda la tienda (88 ms con un año de datos); un contador
  de stock ya se descartó por los bloqueos entre traslados. Se queda con su sondeo (fila 5), igual que el barrido del piso (fila 10), que
  vive en una sola pantalla.
- **Saltar la pregunta de identidad cuando la cola está vacía.** Ahorra casi todo el costo del latido, pero le diría a una cuenta sin
  permiso que en esa tienda no hay tickets esperando.
- **Un periodo fijo para toda la pestaña.** A 5 s, el marco preguntaría el doble que hoy; a 10 s, los tickets llegarían tarde.
- **Descontar medio segundo fijo por el segundo viaje.** Alcanza con la base normal, no con la base lenta. Lo que tardó el último viaje, sí.
- **Volver a los sondeos sueltos cuando la base está lenta.** Quitaría un viaje, pero le pondría 51 peticiones por minuto en vez de 19 a una
  base que ya no da abasto.
- **La huella de turno en SQL estático** (guarda su plan): 0,1 ms menos por latido. No compensa apartarse de cómo el repo lee las tablas de
  Dynamic.
- **Coordinar el pulso entre pestañas.** Sigue valiendo lo dicho en el paso 1.

SE ROMPE SI:

- **`tomar_impresion` o `tomar_etiquetas` cambian cuándo toman un trabajo y el pulso no.** Con la huella anotada, la señal calla sola y
  la estación vuelve a preguntarle a la cola en cada vuelta; la prueba sale en rojo hasta que alguien compare de nuevo y vuelva a crear
  `fn_pulso` con la huella nueva. Y la estación pregunta igual cada minuto.
- **`fn_asesoras_de_turno` empieza a leer otra tabla.** Igual: la señal de turno calla hasta que alguien mire. Y el combo pide la lista
  entera cada minuto y cada vez que alguien lo abre.
- **Alguien cambia una de esas funciones y anota la huella nueva sin comparar.** La huella dice «es la misma función», no «el pulso dice
  lo mismo»: eso lo dicen los casos de la prueba.
- **Alguien apaga o borra un disparador de los contadores después de pegar.** El contador deja de subir y nadie avisa. Volver a pegar la
  migración lo dice.
- **Una pieza nueva vuelve a poner su propio `setInterval` contra la base.** Se suscribe con `suscribirAlPulso` y, si le hace falta una
  señal nueva, la suma a `fn_pulso` protegida como su función.
- **Una pieza compara la hora de un latido con `Date.now()`.** Lo vigila `lib/pulso-de-pestana.test.ts`.
- **Alguien quita `fn_campanas_llave`.** El pulso deja de responder `campanas` y cada pieza vuelve a `campanas_firma`.

### Qué cambia → cuánto tardaba en verse → cuánto tarda ahora

Medido, no deducido: un simulador (fuera del repo, de una sola vez) corrió el código de verdad de las piezas, el de hoy (`7f2023cbf`) y el
nuevo, contra una base de mentira que tarda 0,2 s en responder y con el reloj simulado. 300 cambios por fila, cada uno en un momento al azar.
Cada celda es el **peor caso** en segundos (el típico es la mitad).

| Qué cambia | Dónde se ve | Antes | Ahora |
|---|---|---|---|
| El precio de una prenda (también el propio de la tienda), o una campaña | Cualquier pantalla | 10,1 | 10,1 |
| Se activa un 3x2 o un monto | Cualquier pantalla | **no se veía** hasta recargar | 10,1 |
| Precio, campaña, 3x2 o precio propio | Vender con la caja abierta | 10,0 a 10,3 | 10,1 |
| Una campaña o una oferta | Apartar | 10,0 | 10,1 |
| El piso manda un ticket | Vender | 5,1 | 5,1 |
| Alguien marca asistencia (también quien llega nuevo de Dynamic) | El combo «Responsable» | 20,1 | 19,9 |
| Una venta o un movimiento | Caja (con el aviso en vivo, 1,1 y 1,1) | 5,1 | 5,1 |
| El piso pide una boleta | Estación de la caja, pestaña atrás (con el aviso en vivo, 1,2 y 1,2) | 10,2 | 10,2 |
| El celular pide etiquetas | Estación del almacén, pestaña atrás | 5,2 | 5,2 |
| Se cae la red, vuelve, o vence la sesión | La insignia de la estación | 10,1 | 10,2 |
| El stock; el barrido del piso | Vender, Apartar, Cambios; Barrido | sin cambio | sin cambio |

Ninguno empeora: las diferencias de una décima son del muestreo. **Lo que sí se nota, y solo con la base muy lenta** (3 a 5 s por
respuesta): las dos estaciones, si además no tienen el aviso en vivo, tardan unos 2 s más (de 12,5 a 14,6 y de 8,2 a 10,8), y el combo 1 s,
por el viaje extra. Vender, en cambio, se entera antes (de 13 a 17 s, a entre 11 y 13).

**Cuando algo falla** (el mismo simulador): si `fn_pulso` responde con error, lo mismo que antes; si se cuelga, atrasa a las piezas un
compás (5 o 10 s) UNA vez, y después lo mismo que antes; si el equipo corrige su hora una hora hacia atrás, los cuatro avisos siguen
llegando en 4 a 14 s.

### Compatibilidad en los dos sentidos

- **La web publicada con las dos migraciones pegadas:** mismas 51 y 12 peticiones por minuto y mismos tiempos. `campanas_firma` responde un
  texto con otra forma, así que al pegar cada pestaña abierta se rehace una vez; y desde ahí ve también los 3x2.
- **La web nueva sin `fn_pulso`, o sin ninguna de las dos:** cada pieza vuelve sola a su sondeo de antes, con los mismos tiempos. En la
  consola queda un 404 al abrir la pestaña, tres más en la primera hora y uno por hora después.

### Lo que cuesta un latido

`node scripts/pruebas/pulso.mjs --base <copia con un año de datos> --medir`: 200 repeticiones por caso, como una integrante con el módulo
Vender, 21.901 ventas y 7.310 marcas en la tienda. El mínimo de cinco corridas, con la máquina cargada: los milisegundos sirven para comparar
entre filas. Los bloques son los de las cuatro últimas corridas, iguales en todas.

| Una petición | Mínimo | Bloques |
|---|---|---|
| El pulso del marco (catálogo y campañas) | 0,07 ms | 43 |
| El pulso de Vender, latido de 5 s (tickets) | 1,2 ms | 82 |
| El pulso de Vender, latido de 10 s (tickets, catálogo y campañas) | 1,3 ms | 125 |
| El pulso de Vender, latido de 20 s (lo anterior y el turno) | 2,5 ms | 175 |
| El pulso de la estación de la caja; de la del almacén; de Caja | 1,1 ms; 0,6 ms; 0,6 ms | 76; 33; 38 |
| El pulso con las siete señales | 3,0 ms | 221 |
| Antes: `fn_tickets_compartidos` | 1,0 ms | 76 |
| Antes: `fn_asesoras_de_turno` | 2,8 ms | 275 |
| Antes: `tomar_impresion`; `tomar_etiquetas`; `fn_sello_caja` | 1,0 ms; 0,5 ms; 0,3 ms | 73; 31; 20 |
| Antes: `fn_precios_en_sede`, la lista entera (cada 10 s en Vender) | 6,1 ms | 513 |
| La pregunta de identidad sola: `fn_ve_modulo`; `fn_puede_operar_ubicacion` | 1,1 ms; 0,5 ms | 69; 28 |

**Un latido cuesta poco más que UNA de las preguntas que reemplaza**, porque casi todo es la pregunta de identidad, que antes pagaba cada
sondeo por su cuenta. El de 20 s, con todo, cuesta menos que preguntar solo la lista de turno.

### Peticiones por minuto de una pestaña

Contadas por el simulador en una hora sin que cambie nada.

| La pestaña | Antes | Con el pulso |
|---|---|---|
| Vender con la caja abierta (con el aviso en vivo) | **51** (46) | **19** (14) |
| Apartar | **39** | **13** |
| Caja con la caja abierta | **24** | **12** |
| Existencias, o una pantalla cualquiera | **12** | **6** |
| La estación de la caja, a la vista | **18** | **7** |
| La estación de la caja, pestaña atrás | **6** | **7** |
| La estación de etiquetas, pestaña atrás | **12** | **14** |
| Una pestaña quieta (oculta) | **0** | **0** |

En las dos estaciones con la pestaña atrás el pulso no ahorra peticiones: cambia una llamada que puede tomar un trabajo por una de solo
lectura, y suma la mirada de respaldo. Con las cifras del informe (24 h de producción), el techo queda en unas 72 mil peticiones al día contra
las 112 mil de hoy: 13 mil menos del marco, 28 mil menos de las listas de Vender, 2,6 mil menos de turno y hasta 4 mil más de las estaciones.

### Antes → después, sondeo por sondeo

| # | Sondeo | Antes | Después |
|---|---|---|---|
| 1 | El marco (precios y campañas) | 2 peticiones cada 10 s | 1 latido cada 10 s; `campanas_firma` ya no recalcula la lista (paso 2) |
| 2 | Vender (precios, campañas, 3x2, montos, precios propios) | 5 peticiones cada 10 s | En el latido; las listas, solo cuando cambia la llave |
| 3 | Apartar (campañas y ofertas) | 3 peticiones cada 10 s | En el latido; las listas, al entrar y cuando cambia la llave |
| 4 | Tickets del piso | 1 cada 5 s | La lista llega en el latido de 5 s |
| 5 | Stock en vivo | 1 cada 10 s (60 s con el aviso) | Igual (fuera del pulso) |
| 6 | El sello de Caja | 1 cada 5 s | En el latido de 5 s |
| 7 | Quién está de turno | 1 cada 20 s por cada combo montado | Una huella en el latido de 20 s; la lista, cuando cambia y 1 vez por minuto |
| 8 | Estación de la caja | `tomar_impresion` cada 10 s | Un latido cada 10 s; `tomar_impresion`, cuando hay una boleta y 1 vez por minuto |
| 9 | Estación de etiquetas | `tomar_etiquetas` cada 5 s | Un latido cada 5 s; `tomar_etiquetas`, cuando hay una tanda y 1 vez por minuto |
| 10 | Barrido del piso | 1 cada 5 s | Igual (fuera del pulso) |
| — | Cualquiera de los diez, sin sesión | Seguía, con error | No sale la petición (paso 1) |

El aviso en vivo de ADR-0603 y ADR-0759 (Broadcast de `stock` y `ventas`) no cambia: sigue adelantando a Caja, a la estación y al stock, y el
pulso es su respaldo.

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

## Verificado (2026-12-23, sobre `main` de hoy más las actividades ya integradas)

- **Paso 3, la base.** `node scripts/pruebas/pulso.mjs --base <copia>`: 91 de 91 en tres copias: la integrada, una «como producción hoy» (12
  tablas suben la versión del catálogo) y una con un año de datos. Corre en solo lectura y no toma ningún bloqueo que no sea de lectura.
  Para seis cuentas (el líder, una integrante en su tienda, la misma sin Vender, una de otra tienda, una terminal de ventas y una cuenta
  que no es del equipo) y tres sedes, cada señal viene en `null` si y solo si su función de siempre rechaza, y si no, dice lo mismo. En
  doce estados de las colas, «hay» coincide con lo que `tomar_impresion` y `tomar_etiquetas` tomarían. En dieciocho escenarios de turno,
  cuando la lista cambia la señal cambia. El candado de cobertura aborta en seis bases rotas distintas, y pega en los dos órdenes. Con una
  tabla tomada por otra sesión, esa señal calla en medio segundo y las otras seis responden. Dieciocho controles salen en rojo.
- **Paso 3, la web.** `lib/pulso-de-pestana.test.ts`, `lib/pulso-de-pestana-reglas.test.ts` y `lib/turno-compartido.test.ts`: 66 en verde. En
  60 pestañas al azar (más de cinco mil preguntas), ninguna pieza espera más que su periodo. Dieciséis cambios a propósito en el motor y en la
  lista de turno (sin la sonda, sin los topes, sin la mirada de respaldo…) hacen fallar cada uno su prueba.
- **Paso 2.** `node scripts/pruebas/campanas_firma_barata.mjs`: 74 de 74, con los vocabularios pegados y sin pegar. En 45 escenarios la llave
  cambia siempre que cambia la firma de antes. Desde ADR-0765 una sede que cambia de nombre también la mueve: cuesta una relectura.
  `node scripts/pruebas/campanas_por_sede.mjs`: 21 de 21, con su caso 12 puesto al día (ya no exige que sea el md5 de la lista).
- **Alrededor.** Las pruebas de precios en vivo, caja en vivo, cambios en vivo, tickets, responsable, estaciones y stock, y los vigías
  (`espera-reglas`, `relleno-silencioso`, `antes-de-declarar`, `arquitectura-cliente-servidor`, `sin-punto-medio`, `guias` y otros), en
  verde. `tsc --noEmit` de la web y `eslint` de los archivos tocados, limpios.

## No verificado

- **En el navegador.** El pulso, el reloj compartido y el corte sin sesión no se abrieron en pantalla. Lo que hay que mirar: en Vender con
  la caja abierta, la pestaña de red muestra un `fn_pulso` cada 5 s y ninguna lista mientras nada cambia; al poner una etiqueta de campaña
  desde otra pestaña, la caja la muestra en unos 10 s. El simulador no reproduce cómo Chrome espacia los temporizadores de una pestaña
  oculta: conviene dejar la estación atrás unos 10 minutos y pedir una boleta.
- **Que las seis funciones que el pulso copia sean en producción las del repo.** Si una no lo es, su señal calla y esa pieza sondea como hoy.
  Se ve con `select * from retail.fn_pulso_funciones_cambiadas();` después de pegar (vacío es lo normal).
- **La forma de las tablas de Dynamic en producción** (`public.marcajes`, `jornadas`, `personas` con su `cuenta_de_servicio`). La huella de
  turno se probó contra el remedo local. Si allá no calzan, la señal viene en `null` y el combo pregunta como siempre.
- **El cruce de medianoche de la huella de turno.** `now()` no se puede mover dentro de una transacción; el día es el primer campo de la
  huella, y las marcas de ayer y de anoche sí se probaron.
- **Las peticiones al día después del cambio, y cuántos de los 113 errores diarios de «permission denied» quedan.** Se ven en los registros
  de la API después de publicar.

## Actualización 2026-12-30 · Cuando la base no responde, nadie insiste

- **Estado:** construido, solo web (sin migración). Rama `claude/sondeos-que-no-insisten`.
- **Pidió:** Felipe, después de la caída de la base del 2026-12-30 («no volver a repetir ningún error; analiza si hay otra parte en el sistema
  que también requiera una mejora de esas»). **Acompaña a:** ADR-0786 (las lecturas pesadas hacen fila), que ataca lo que tumbó la base; esto
  ataca lo que la web hacía mientras estaba caída.

### El problema

El 30 de diciembre la base de producción dejó de responder 11 minutos. Mientras tanto, cada pestaña abierta del ERP le siguió preguntando
igual o más que en un día normal. El pulso se cortaba por tiempo y cada pieza volvía a su sondeo suelto al ritmo de siempre: sin tiempo de
espera, sin mirar si la pregunta anterior había vuelto, y con los tres reintentos que supabase-js hace por dentro a cada lectura. Es lo
contrario de lo que necesita una base que intenta levantarse: cada pregunta ocupa una conexión que le falta a quien está cobrando.

El paso 3 lo había dejado así a propósito («nadie se entera más tarde que antes», decisión 2). Esa regla es la correcta mientras la base
responde, y la equivocada cuando no.

**Medido en `main`, en el navegador, cortando los pedidos a la base durante 190 s (Vender con la caja abierta):**

| Lo que pasa | Pedidos de una pestaña | A la vez | El más largo |
|---|---|---|---|
| La base rechaza la conexión | 327 (98, 104 y 104 por minuto) | 5 | — |
| La base no contesta (colgada) | 71 | 22 | 182 s |

Con la base cortada, 146 de los 327 eran las filas de `stock` y de `variantes`, pedidas de nuevo cada vez con sus reintentos. Con la base
colgada, el barrido del piso llegó a tener unos 40 pedidos suyos esperando a la vez.

**El concepto: retroceso.** Un reloj fijo le pregunta a la base cada tantos segundos sin importar qué pasó con la pregunta anterior; mientras
todo anda, no se nota. El día que la base no da abasto, ese reloj es parte del problema: las preguntas se apilan, cada una ocupa una conexión, y
cuantas más hay, más tarda en volver. Retroceder es lo contrario: la pregunta que falla hace que la siguiente espere el doble, y así hasta un
tope; la primera que sale bien devuelve el ritmo. **Analogía CAYLA:** la vendedora que va al almacén a preguntar «¿llegó la talla?» no manda a
otra detrás mientras la primera no vuelve; si le dicen «estamos con un camión», no vuelve a los diez segundos: vuelve a los veinte, a los
cuarenta, y de ahí cada minuto, hasta que le contestan. **Mal hecho** se ve así: `setInterval(preguntar, 10_000)`. Para volver a verlo:
`apps/web/lib/sondeo-suelto.ts` (el reloj que no insiste) y `esperaDeRespaldo` en `apps/web/lib/pulso-de-pestana-reglas.ts`.

### DECIDÍ

1. **Todo pedido de sondeo se corta a los 10 s** (`corteDeSondeo`). Con `AbortController` y no con `AbortSignal.timeout`: este último corta
   con un `TimeoutError`, que postgrest-js reintenta hasta tres veces en un GET. Las lecturas por tabla, además, sin el reintento de
   supabase-js (`.retry(false)`). Lo que TOMA un trabajo (`tomar_impresion`, `tomar_etiquetas`) no se corta: dejar de esperar en el navegador
   no deshace la toma en la base, y la boleta quedaría tomada sin que nadie la imprima.
2. **Ninguna pregunta sale si la anterior no volvió.** El stock en vivo, el barrido del piso y el Observatorio dejan su `setInterval` y usan
   `sondeoSuelto`; los tickets del piso y el recordatorio de cierre llevan su propia guarda.
3. **La que falla se espacia:** el doble de su periodo, el doble de eso, y así hasta una vez por minuto, con un desfase al azar de ±20 % para
   que las pestañas no vuelvan todas en el mismo segundo (`esperaDeRespaldo`). Con el pulso fallando, cada pieza pregunta por su cuenta con esa
   regla; y la pieza a la que le falla su propia pregunta se lo dice al pulso (`anotar`), que espacia sus latidos aunque el pulso ande bien.
4. **«No responde» no es «responde que no»** (`leerRespuestaDelPulso`). A todas las piezas se las espacia solo cuando la base no respondió,
   con la misma lectura que usa el resto del ERP (`esFalloDeLaBase`, ADR-0450): sin red, cortada por tiempo, un 5xx, un 429. Si la base
   responde que no —la función no está, la cuenta no puede llamarla, o una migración la dejó rota y devuelve un error en milisegundos— no
   está lenta: la pestaña queda sin pulso y cada pieza sigue a su ritmo de siempre por su cuenta. Sin esto, una `fn_pulso` rota dejaba a todas
   las pestañas de todas las tiendas a una pregunta por minuto con la base perfecta, y nada lo avisaba: el ticket del piso habría llegado a la
   caja hasta un minuto tarde.
5. **Un tropiezo no es una caída.** Tras la primera falla, al pulso se lo vuelve a probar al compás de la pestaña (5 s en Vender y Caja, 10 s
   en las demás) y después al doble cada vez, hasta una vez por minuto. Una sola falla casi siempre es la red de la tienda, el celular que
   vuelve de estar guardado o la computadora que despierta: probando recién a los 30 s (lo que traía el paso 3), cada tropiezo habría dejado
   la pantalla medio minuto a media marcha. Cuando el pulso responde, todas las piezas reciben lo suyo en ese viaje y vuelven a su ritmo.
6. **Volver a la pestaña con el pulso fallando prueba el pulso** (no más de una vez cada 10 s), en vez de mandar a cada pieza a preguntar por
   su cuenta.
7. **Una respuesta lenta no adelanta el latido que sigue** (`adelanto`): antes, cuanto más tardaba la base, más seguido se le preguntaba a
   las piezas de dos viajes.
8. **El recordatorio de cierre no le pide nada al servidor con la pestaña oculta.** Es un aviso que se mira; cada lectura le cuesta al
   servidor entre cinco y siete consultas, y antes seguía en cada pestaña del equipo, también de noche. Al volver a verla, pide en el acto.

### DESCARTÉ

- **Dejarlo como estaba y confiar en el cupo de ADR-0786.** El cupo pone en fila las lecturas pesadas. Las de un sondeo son livianas y no
  pasan por él; lo que hacen es ocupar conexiones.
- **Pausar los sondeos del todo mientras la base no responde, con un botón «Reintentar».** Una tienda no puede quedar esperando a que
  alguien toque: con una pregunta por minuto la pantalla se recupera sola.
- **Un interruptor en el servidor que corte las llamadas a la base.** Los sondeos salen del navegador directo a la API de la base; no pasan
  por el servidor de la web.
- **Que la pregunta de una pieza que sale bien devuelva el ritmo a todas.** Con la base lenta pero viva, las piezas volverían al ritmo de
  siempre justo cuando menos conviene. Quien decide es el pulso, que es la pregunta más liviana.
- **Seguir probando el pulso cada 30 s.** Ver la decisión 5.

### SE ROMPE SI

- Alguien agrega una pregunta de fondo con su propio `setInterval`, o sin corte, o se suscribe al pulso sin anotar cómo le fue: el candado
  `lib/sondeos-que-no-insisten.test.ts` lee los fuentes y sale en rojo.
- PostgREST cambia con qué estado responde un error de la base: `leerRespuestaDelPulso` tiene sus casos uno por uno, y ante la duda lee
  «falla» (espaciar de más atrasa un rato; insistirle a una base que no da abasto la termina de tumbar).
- Se sube el tope de un minuto: es lo más que una pantalla tarda en enterarse de que la base volvió.

### Lo que se paga

- **Después de una caída de verdad, hasta un minuto sin refrescar.** Es el costo de no insistir. Medido después de 190 s sin base: entre 20 y 56 s según la pieza (el pulso volvió a responder a los 37 s con la base
  colgada y a los 56 s con la base cortada). Volver a la ventana o a la pestaña prueba el pulso en el acto.
- **Tres o cuatro pedidos livianos de más por pestaña en el primer minuto de una caída:** las pruebas del pulso que salen pronto. Es lo que
  cuesta que un tropiezo no dure medio minuto.
- **Si `fn_pulso` responde con un error, nadie se entera:** la pestaña sigue sin pulso, como el día que la función no existía. Falta un aviso
  (está en el backlog).

### Verificado (2026-12-30)

- **Pruebas.** `lib/pulso-de-pestana.test.ts`, `lib/pulso-de-pestana-reglas.test.ts`, `lib/sondeo-suelto.test.ts`, `lib/turno-compartido.test.ts`
  y el candado `lib/sondeos-que-no-insisten.test.ts`: 174 en verde. En 40 pestañas al azar con caídas, mientras el pulso falla ninguna pieza
  pregunta más seguido que 1,6 veces su periodo ni espera más de un minuto. Diecisiete cambios a propósito en las reglas (el intervalo no
  crece, se pide con la pestaña oculta, un pedido sin corte, una pieza que no anota, la prueba otra vez a los 30 s, un «no» leído como
  caída…) hacen fallar cada uno su prueba.
- **En el navegador** (Chromium, base local, Vender con una caja abierta de prueba que no deja escribir), cortando los pedidos a la base
  190 s, sin recargar:

  | Lo que pasa | `main` | Esta rama |
  |---|---|---|
  | La base rechaza la conexión | 327 pedidos (98, 104 y 104 por minuto a la base), hasta 5 a la vez | 32 pedidos (13, 8 y 5 por minuto), hasta 3 a la vez |
  | La base no contesta (colgada) | 71 pedidos, hasta 22 a la vez, el más largo 182 s | 27 pedidos (12, 5 y 5 por minuto), hasta 5 a la vez, el más largo 10 s |

  En las otras pantallas, medido antes de las decisiones 4 y 5 (que suman dos o tres pruebas del pulso): el barrido del piso, de 82 pedidos a
  21 con la base cortada y de 44 a 12 con la base colgada; Caja, de 53 a 20; el Observatorio (250 s), de 66 a 24. En ninguna corrida hubo
  errores de página, y la pantalla siguió en pie sin recargar.

- **Un tropiezo de 3 s:** el latido que cayó en el corte falló y los tickets preguntaron una vez por su cuenta; 4,8 s después se probó el pulso,
  respondió, y desde ahí hubo un latido cada 5 s y ninguna pregunta suelta.
- **La función rota** (`fn_pulso` respondiendo un 400 con su código, la base sana): en 90 s, `fn_pulso` se pidió una vez (respondió el 400) y no se insistió; los
  tickets siguieron cada 5 s (18 veces), y los precios de Vender y el stock cada 10 s. Fueron 75 pedidos a la base: lo mismo que una pestaña sin
  pulso. Leído como una caída, los tickets se habrían mirado a los 0, 10, 30 y 70 s.
- **La pieza del marco** (montada en todas las pantallas), con la base colgada: en `/productos`, sus dos lecturas salieron 3 veces en
  100 s y cada una se cortó a los 10 s (sin el corte quedaban en vuelo entre 150 y 180 s); 9 pedidos a la base en total, nunca más de 3 a la
  vez. Al volver la base, el pulso respondió a los 4 s.
- **A 375 px:** `/vender` no se desborda y no tiene errores de página.

### No verificado

- **Las dos estaciones de impresión en el navegador:** activarlas toma trabajos de verdad. Las cubren el candado y las pruebas del motor.
- **Con una caja abierta de verdad:** la de la medición es de prueba (la web local la ve abierta y no deja escribir).
- **El stock con el aviso en vivo conectado** (una vuelta de cada seis): la base local no lo tiene.
- **Con Turbopack y en producción.** La web local se levantó con webpack.
- **Cuántas veces al día falla un solo latido en una tienda.** No hay registro; es lo que diría cuánto pesa la decisión 5.
