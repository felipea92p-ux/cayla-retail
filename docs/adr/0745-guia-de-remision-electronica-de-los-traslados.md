# ADR-0745 · La guía de remisión electrónica de un traslado sale desde el ERP, por Lucode

- **Fecha:** 2026-12-15 · **Estado:** construido y probado en LOCAL (base, servidor y pantalla, contra un Lucode falso). **La migración está PEGADA en producción** (2026-12-15, Felipe lo pidió; ver
  abajo). **Probado contra el sandbox real de Lucode el 2026-12-15** (ver «Prueba en el sandbox»). Los datos de las sedes y Marvisur están cargados. **Falta** cargar las series, publicar la web y emitir una guía real con un traslado pequeño: nada de eso está hecho. Rama `claude/lucode-internal-remission-guides-a85694`; número reservado con `pnpm reservar adr`.
- **Decide:** Felipe, 2026-12-15: «quiero empezar a construir para que se pueda realizar guías de remisión; las tiendas y el taller están bajo el mismo RUC y los envíos se
  realizan con un courier aparte (Marvisur) normalmente». Con Marvisur, que el sistema traiga sus datos con solo el RUC. Alcance: cualquier traslado entre sedes.
- **Toca:** ADR-0005/ADR-0009 (Lucode como PSE), ADR-0068 (traslados en dos fases), ADR-0239 (la sede que recibe cuenta a ciegas), ADR-0242 (la guía impresa para contar),
  ADR-0386 (lo que SUNAT aceptó no retrocede), ADR-0675 (lo que responde SUNAT lo escribe el servidor). Cierra la decisión abierta 1 de ADR-0707 y el pendiente D-83 de
  `docs/datos/DECISIONES-2026-09-21-menu-comercial.md`.

## El problema

Mover una caja del Taller a una tienda exige, por ley, una guía de remisión que viaje con ella. Hasta hoy esa guía se sacaba a mano en el portal de SUNAT: el ERP movía el stock
(`iniciar_traslado`) y no sabía que la guía existía, así que nada decía qué traslados la tenían y cuáles no. Lucode (el PSE que ya transmite las boletas) emite guías de remisión
remitente por el mismo token (`POST /api/v3/dispatches`, motivo 04 «traslado entre establecimientos de la misma empresa», transporte público).

## Lo que se decide

DECIDÍ:
1. **La guía es un documento que CUELGA de un traslado, no parte de él.** Tablas nuevas (`guias_remision`, `series_guias`, `transportistas`); `transferencias` y todo el núcleo del
   stock quedan como están (principio 1). Un traslado tiene, como mucho, una guía (llave única).
2. **La guía no frena el traslado** (principio 9). La caja ya salió: si Lucode o SUNAT no responden, la guía queda `pendiente` con el motivo anotado y se reenvía a mano. El
   traslado muestra «Falta guía» y la lista de Traslados avisa de las que faltan.
3. **El número se reserva ANTES de hablar con SUNAT**, con `for update` sobre la serie de la sede que envía, como los comprobantes. Lo que dice la guía (de dónde sale, adónde llega,
   quién transporta, qué lleva) se COPIA al reservarla: si cambia la dirección de una sede, la guía ya emitida no se reescribe.
4. **Una guía enviada o aceptada no se toca; una pendiente o rechazada se corrige con el mismo número**, volviendo a pedirla con los datos nuevos (como un comprobante rechazado).
   Una guía aceptada nunca retrocede (ADR-0386). Una guía ya enviada se CONSULTA, no se reenvía: el mismo número otra vez es «fue emitido anteriormente», que tampoco se toma por rechazo.
5. **La respuesta de SUNAT la escribe SOLO el servidor** (`actualizar_transmision_guia`, solo `service_role`; ADR-0675). Las tablas no se leen ni se escriben por la API: RLS encendido
   sin una sola política, todo por funciones `security definer`.
6. **La sede que recibe no ve la guía.** Lleva cantidades y la recepción cuenta a ciegas (ADR-0239): la leen la sede que envía y los líderes. El papel con cantidades viaja con la caja
   y lo lleva el courier; eso la ley lo exige. Dentro del ERP el conteo sigue a ciegas.
7. **El transportista es una tabla, con Marvisur por defecto.** Quien da de alta una empresa escribe su RUC y el padrón de SUNAT (`/api/padron`, ADR-0008) trae su nombre. El registro
   MTC y la autorización, que el padrón no trae, son opcionales y solo viajan si se tienen.
8. **El peso se propone, no se inventa:** el catálogo no guarda peso por prenda. La hoja propone 0.3 kg por prenda (`PESO_SUGERIDO_POR_PRENDA_KG`; Felipe lo bajó de 0.4 el 2026-12-15, con el dato de la guía EG07-12) y se corrige;
   lo escrito se lee tal cual y nunca se «arregla» en silencio.

DESCARTÉ:
- **Ensanchar `series_comprobantes`:** su check solo admite cuatro tipos y está en uso en producción (un `alter` sobre una tabla viva).
- **Guardar solo el número de guía en el traslado** (como `envios.numero_guia`): ese es el papel del courier de FUERA, no la guía que CAYLA emite.
- **Que `iniciar_traslado` emita la guía:** ataría el movimiento de stock a una red externa; se sale a SUNAT desde el servidor, después de guardar.
- **Anular guías y vehículo propio (conductor y placa) en esta entrega:** las guías no se dan de baja como una boleta (se emite otra) y hoy todo va por courier. Quedan en BACKLOG.

SE ROMPE SI:
- Una sede manda mercadería y nadie emite su guía: el sistema lo muestra pero no lo impide, a propósito.
- SUNAT rechaza una guía por un dato de la sede (ubigeo, código de establecimiento): se corrige el dato de la sede y se reenvía la guía (pide los datos de nuevo y los copia otra vez).
- Lucode cambia la forma de `/api/v3/dispatches`: su documentación ya mintió antes en las notas y en la anulación. **El payload sale del ejemplo de la documentación, y el sandbox lo aceptó el 2026-12-15.**
  Su tabla de campos y su ejemplo se contradicen (`motivo_traslado` / `motivo_de_traslado`, `tipo_transporte` / `modalidad_de_transporte`, hora `HH:mm` / `HH:mm:ss`): se mandó lo del ejemplo y funcionó.
- Los datos de las sedes no están cargados: sin dirección, ubigeo de 6 números y código de establecimiento de 4, la reserva frena con su pista (`sede_sin_datos_de_guia`) antes de gastar un número.

## Dónde vive

| Pieza | Archivo |
|---|---|
| Base (tablas y funciones; 3 partes, ninguna política) | `supabase/migrations/20261215200000_guia_de_remision_de_traslados.sql` |
| Prueba de la base (47 casos, ROLLBACK) | `scripts/pruebas/guia_de_remision_traslados.mjs` (`pnpm pruebas:guia-de-remision-traslados`, en la lista del CI) |
| El adaptador de Lucode | `apps/web/lib/lucode.ts` (`payloadGuiaDe`, `emitirGuiaLucode`, `consultarGuiaLucode`) |
| Reglas puras (estado, validación, peso, traducción) | `apps/web/lib/guias-remision-reglas.ts`, `sugerencias-guia-remision.ts` |
| Reservar y transmitir | `apps/web/lib/transmitir-guia.ts`, lecturas en `guias-remision-lecturas.ts`, ruta `POST /api/lucode/guia` |
| Pantalla | `/inventario/traslados/guia-de-remision/[id]`, `components/guia-remision/` (la hoja «Emitir» y el estado) |
| Enlaces | «Emitir guía de remisión» al enviar (`TrasladoEnviado`), «Guía de remisión» en el pase (`ReversoPase`), aviso «Faltan guías» en la lista de Traslados |
| Lucode falso | `scripts/pruebas/lucode_falso.mjs` (ahora también `/api/v3/dispatches`) |

## Cómo se pega en producción (con Felipe; NO hecho)

1. **Antes de la migración:** probar una guía en el sandbox de Lucode. **HECHO el 2026-12-15** (ver «Prueba en el sandbox»): el plan la incluye y el MTC no es obligatorio para Lucode.
2. **La migración, por partes** (cada una con su `lock_timeout`, repetible; la parte 1 es un `alter` y la 2 son tablas y funciones nuevas, sin políticas). **HECHO el 2026-12-15** con
   `execute_sql` del conector de Supabase, en dos llamadas (sin fila en `schema_migrations`). Verificado: las 9 funciones tienen la misma huella md5 (`pg_get_functiondef`) que en local, los mismos
   permisos (las dos de SUNAT solo `service_role`; ninguna para `anon`) y las 3 tablas tienen RLS sin políticas y sin acceso de `authenticated` ni `anon`. Ese día no se cargó ningún dato.
   **Datos de las sedes cargados el 2026-12-15** (de la consulta RUC de SUNAT que pasó Felipe, con `execute_sql` directo a `ubicacion_datos_fiscales`): Taller = anexo 0003 (La Victoria, ubigeo 150115),
   Tienda AQP = 0002 (Arequipa, 040101), Tienda TRU = 0001 (Trujillo, 130101). El 0004 (almacén de TRU) no cuenta. **Tienda LIM no está declarada como anexo**: sin fila, y no se pueden emitir guías
   hacia ni desde ella hasta declararla en SUNAT. Para TRU se reemplazó lo que había (`LT. 26 MZ. Q URB. SAN ANDRES V ETAPA`, 130111, Víctor Larco Herrera) por la dirección del anexo 0001; solo
   Configuración ▸ Empresa lee esa tabla (los tickets usan `NEXT_PUBLIC_EMISOR_DIRECCION`). **Marvisur cargado el mismo día**, de la guía EG07-12 (Taller → AQP, 2026-12-04): `AREQUIPA EXPRESO MARVISUR EIRL`, RUC 20498189637, registro MTC `042152CNG`, por defecto. Sigue sin cargar la serie de cada
   sede: se carga cuando la primera guía pase en el sandbox.
- **Lo que enseña la guía EG07-12 (hecha en el portal de SUNAT):** (1) su serie `EG07` es de SUNAT SOL; las de Lucode son `T…` (la documentación de Lucode usa `T001` para guías remitente y `V001` para
  transportista): prefijos distintos, no chocan, y cada serie lleva su propio correlativo; (2) SUNAT pide el **número de registro del MTC del transportista** en esa guía (el padrón no lo trae): por eso
  `transportistas` lo guarda; (3) el peso real fue 18 kg para 64 prendas, unos 0.28 kg por prenda (la sugerencia de la hoja era 0.4 y Felipe la bajó a 0.3); (4) el Taller agrupa por modelo y color con las tallas en la
  descripción («NO SHORT BLANCO - TALLAS S:3 M:3 L:3», 10 líneas para 64 prendas), y la guía del ERP lleva una línea por talla: más líneas, mismos datos. Agrupar como ellos es un cambio chico, a decidir.
3. **Cargar los datos**, con las funciones (solo un líder): `registrar_datos_de_sede_para_guia` (código de establecimiento, dirección y ubigeo de Taller y de cada tienda),
   `registrar_serie_guia` (una serie `T…` por sede que envía) y `registrar_transportista` (Marvisur, por defecto). La serie hay que revisar si se crea también en el panel de Lucode.
4. **La web, después** de que la migración esté en producción: la lista de Traslados lee `fn_traslados_sin_guia` y, si la función no existe, no dibuja el aviso (no se cae).
5. **Una guía real** con un traslado pequeño, revisarla en la consulta de SUNAT, y recién entonces `LUCODE_ENTORNO=produccion` ya lo está (es el mismo de los comprobantes).

## Prueba en el sandbox (2026-12-15, con el token de CAYLA S.A.C. de Felipe)

- **El token es el mismo** en sandbox y en producción: `sandbox.apisunat.pe` lo acepta (uno inventado da 401). Comparten servidor (la misma IP) pero **no sus registros**: una boleta real de producción
  (B004-148) no existe en el sandbox y una de la prueba de septiembre (B001-21) sí. El entorno lo decide solo la dirección a la que se llama (`LUCODE_ENTORNO`, que por defecto es `sandbox`).
- **Guía `T001-3` (Taller 0003 → Tienda TRU 0001, Marvisur, 1 prenda, 0.3 kg):** `ACEPTADO` a la primera, con hash, XML, constancia (CDR) y **PDF** (`.../dispatch/pdf/a4/...-09-T001-3`). La respuesta trae
  `payload.estado`, así que no hace falta preguntar para saber si fue aceptada (la consulta sigue ahí para las que queden «enviadas»). El PDF dice «Guía de remisión remitente electrónica T001 - 000003»,
  con partida y llegada, transportista, motivo, peso y QR.
- **Sin el registro MTC también la acepta** (`T001-4`, mismo caso): para Lucode es opcional. SUNAT lo pide en el portal; el sandbox no habla con SUNAT, así que con una empresa de transporte nueva
  hay que confirmarlo con la primera guía real.
- **La serie `T001` no hizo falta crearla en ningún panel** y el sandbox aceptó el número 3 sin haber visto el 1 y el 2.
- **El PDF muestra el domicilio fiscal** de CAYLA (MZA. 26 LOTE. 26 URB. SAN ANDRES V ETAPA, Víctor Larco Herrera) arriba: es el 0000. La dirección que estaba cargada para TRU antes de ADR-0745 era esa.

## Falta (dicho sin adornos)

- Cargar en producción la serie de cada sede que envía (propuesta: Taller `T001`, TRU `T002`, AQP `T003`) y publicar la web (PR pendiente).
- Emitir una guía REAL con un traslado pequeño, con `LUCODE_ENTORNO=produccion` (el de Vercel), y revisarla en el panel de Lucode y en SUNAT. El sandbox no habla con SUNAT.
- Tienda LIM no está declarada como anexo: declararla y pasar su dirección.
- El código de establecimiento y los datos de las sedes los tiene Felipe; hoy solo Trujillo tiene fila en `ubicacion_datos_fiscales` (ADR-0730, punto 19).
- **La obligación de llevar guía (leído en SUNAT el 2026-12-15):** el Reglamento de Comprobantes de Pago, capítulo V, art. 17, dice que «la guía de remisión sustenta el traslado de bienes entre
  distintas direcciones, salvo lo dispuesto en el artículo 21» y que debe emitirse «en forma previa al traslado»; el art. 18 obliga al propietario o poseedor de los bienes al inicio del
  traslado, incluida la «remisión entre establecimientos de una misma empresa»; y el art. 21 (las excepciones) no incluye el traslado entre locales propios. Con transporte público, el
  remitente emite su guía y el transportista la suya (`orientacion.sunat.gob.pe/01-definicion-y-aspectos-generales`); la R.S. 000108-2026/SUNAT (art. 4.2) deja al transportista sin
  obligación de emitir la suya si la guía del remitente consigna, entre otros datos, la fecha de inicio del traslado: lo confirma Marvisur. **Lo que NO se pudo confirmar en texto oficial:**
  que la guía deba ser la ELECTRÓNICA para una empresa que ya emite boletas electrónicas, y desde cuándo se sanciona (fuentes secundarias dicen que desde julio de 2026, con tolerancia hasta el
  31 de agosto de 2026). Lo confirma el contador; el camino por Lucode es la guía electrónica.
- **Estado de producción al 2026-12-15 (solo lectura):** la empresa es CAYLA S.A.C. (RUC en `configuracion_empresa`); solo Tienda TRU tiene dirección y ubigeo en `ubicacion_datos_fiscales`
  (sin código de establecimiento); Taller, Tienda AQP y Tienda LIM no tienen fila. Las tablas de esta migración no existían y todo de lo que depende sí.
- Reintento automático de las guías pendientes (hoy se reenvían a mano, desde el botón de la guía), anular una guía, y vehículo propio: BACKLOG.
- El diccionario de datos (`docs/datos/generado/`) se actualiza cuando la migración esté en producción y se refresque el volcado.

## Actualización 2026-12-15 (b): lo que encontraron las pruebas de uso

`/chaos` (semilla 20261215, `docs/chaos/README.md`) y `/milimetro` usaron mal la pantalla a propósito. Cuatro decisiones salieron de ahí, todas en la app:

1. **La fecha de entrega no puede pasar de 30 días desde hoy** (`DIAS_MAXIMOS_PARA_ENTREGAR`, `errorDeEmisionDeGuia`, y `max` en el calendario de la hoja). Un año tecleado de más (2062) o una fecha de
   mentira (2999) pasaban y salían a SUNAT. Los 30 días son una decisión de CAYLA, no una regla de SUNAT: la caja se entrega hoy o en estos días.
2. **La nota de la guía se limpia antes de guardarla** (`limpiarNotaDeGuia`): sin caracteres de control (invalidan el XML que viaja a SUNAT y el nulo tumba a la base), sin los invisibles que invierten o esconden
   el texto, con un solo espacio entre palabras; y no pasa de 250 letras, dicho con una frase (`errorDeNotaDeGuia`) y no con el texto del `check` de Postgres.
3. **Una guía que ya salió no se toca, y quien la pidió con otros datos lo sabe** (`datosQueNoSalieron`): la respuesta trae `salioCon` y la hoja dice «La guía T001-4 ya había salido. Salió con 0.3 kg y 1 bulto,
   no con lo que escribiste.». Con los mismos datos (doble clic, reintento) no hay aviso: es la misma guía.
4. **La sede que recibe no lee que «todavía no hay guía»:** no puede saber si existe (ADR-0239), así que lee «La guía de este traslado es de Taller. Viaja con la caja que envía.», que es cierto exista o no.

Lo que `/chaos` también dejó escrito para Felipe, porque es de la base (funciones y permisos, migración nueva): un hallazgo de seguridad (ver chat), el tope de fecha en `reservar_guia_traslado` y las frases de sus `check`.

## Actualización 2026-12-16: la guía vale hoy o mañana

Felipe: «la guía de remisión una vez efectuada solo tiene validez ese mismo día y el siguiente, puedes validarlo con SUNAT». Lo que se pudo confirmar y lo que no:

- **Confirmado en el texto de SUNAT** (RS 000123-2022, que modifica el art. 34 de la RS 097-2012): la guía se envía a SUNAT antes de que empiece el traslado, dentro del plazo del numeral 12.1 b)
  del art. 12 (hoy: el día de emisión o el siguiente), y **antes de que salga la caja hay que tener la constancia en estado aceptada**.
- **Confirmado en el sandbox de Lucode** (2026-12-16): la fecha de emisión tiene que ser **la de hoy** («El campo fecha de emisión debe ser la fecha de hoy», con ayer, hace 2 y hace 5 días). La fecha de
  entrega a 30 días sí la aceptó.
- **No confirmado:** un número de días de validez del papel en ruta. La RS dice que SUNAT, al intervenir, «podrá considerar un plazo prudencial» desde la fecha de inicio del traslado. El tope de
  «hoy o mañana» es la regla de CAYLA que Felipe dio.

Decisiones:

1. **La fecha de entrega es hoy o mañana** (`DIAS_MAXIMOS_PARA_ENTREGAR = 1`, calendario de la hoja, y la base: `20261216214000`). Reemplaza los 30 días de la actualización anterior.
2. **Una guía que no llegó a SUNAT se fecha de hoy antes de reenviarla.** Antes conservaba su fecha original y al día siguiente quedaba trabada para siempre. «Enviar a SUNAT» la vuelve a reservar con sus
   mismos datos; si la entrega ya pasó, pide corregirla. Si hubo un envío que el ERP dio por perdido, primero se le pregunta a Lucode si la tiene: si la tiene, se guarda lo que diga SUNAT y no se toca.
3. **Solo se imprime una guía aceptada** («Imprimir la guía», en otra pestaña; negro solo si es real). El XML y la constancia quedan «para el contador».
4. **El aviso sale después de releer la pantalla** (`lib/useRefrescarYAvisar.ts`): al revés duraba un instante y nadie lo leía (éxito y error).
5. Los `check` de la tabla (peso, bultos, nota) se dicen con frases de tienda también al llamar a la función directo.

6. **Una empresa de transporte ya guardada solo la cambia un líder** (`20261216215000`): su nombre se copia al papel legal. Cualquiera sigue dando de alta un RUC nuevo.

Las dos migraciones (`20261216214000` y `20261216215000`) se pegaron en producción el 2026-12-16, con el OK de Felipe, y se verificaron por la huella de cada función contra la base local.
Queda: si una guía aceptada no salió hoy ni mañana, el ERP todavía no permite emitir otra para el mismo traslado (anular una guía está en BACKLOG).

## Actualización 2026-12-22: la hoja no espera a SUNAT, SUNAT te busca

Reemplaza la espera de 45 s de la hoja (2026-12-17). Felipe: «la funcionalidad de tener que esperar […] está por las puras, porque demora unos 5 minutos». Medido en producción con las guías del
2026-12-17: T002-2 recibió unas 14 preguntas en 45 s sin respuesta y salió aceptada a los 5 min 22 s; T002-1, a los 5 min 56 s como mucho. El Lucode falso contestaba al instante y por eso no se vio.

1. **La hoja termina apenas Lucode recibe la guía** («Enviada a SUNAT», «Listo»). Si SUNAT contesta en ese mismo envío, muestra la aceptada con su PDF o el rechazo, como antes.
2. **`<AvisoDeGuias />`** (una vez, en `app/(app)/layout.tsx`) avisa en cualquier pantalla: aceptada con «Descargar PDF», rechazada con «Corregir», un minuto a la vista. Pregunta cada 30 s los
   primeros 15 min y después cada 5 min, hasta 2 días, sin loader y solo con la pestaña a la vista. Con dos ventanas abiertas avisa una sola (`navigator.locks`).
3. **La lista de guías en espera vive en el aparato** (`lib/guias-esperando-sunat.ts`): avisa a quien la emitió ahí. Sin ella no se pierde nada: el barrido guarda la respuesta y la pantalla la muestra.

Descartado: alargar la espera (deja a la persona mirando un loader por minutos) y un aviso guardado en la base para todos (una tabla más, para algo que la lista de guías ya dice).
