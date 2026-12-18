# ADR-0748 · La guía de remisión también va en vehículo propio, y sale aunque no haya un traslado registrado

- **Fecha:** 2026-12-16 (act. 2026-12-17, abajo) · **Estado:** construido y probado en LOCAL y contra el **sandbox real de Lucode**. **La migración `20261216225000` está PEGADA en producción**
  (2026-12-16, con el OK de Felipe; ver «Cómo se pega»). Rama `claude/guia-remision-privado-y-sin-traslado`; número reservado con `pnpm reservar adr`.
- **Decide:** Felipe, 2026-12-16: «verifica exactamente qué campos pide la SUNAT y si tenemos todos los mínimos viables; el primero que veo que no está es elegir el transporte
  privado. Al realizar el traslado ahí mismo te debería llevar a generar la guía con esa misma información. Hay veces que en Taller no registran lo que realizan, así que debe
  haber un botón de emitir guía de remisión dentro de Traslados que no tenga en cuenta lo que se realiza en el Taller: solo se selecciona la cantidad y todo lo necesario.»
  Con tres respuestas suyas: la guía sin traslado declara **la categoría y la cantidad** («SUNAT pide solo que se indique si es blusa o la categoría, la cantidad y el peso; no es
  necesario el modelo»); los destinos son **solo sedes de CAYLA**; vehículos y conductores se **guardan y se eligen**.
- **Toca:** ADR-0745 (la guía de un traslado, que este amplía), ADR-0239 (la sede que recibe cuenta a ciegas), ADR-0284 (guía de foco), ADR-0290 (sugerencias), ADR-0386 (lo que SUNAT
  aceptó no retrocede).

## El problema

La guía de ADR-0745 tenía dos huecos. Uno legal: solo sabía de **transporte público** (Marvisur), y una caja que va en la camioneta de CAYLA también necesita guía, con otros datos.
Otro de operación: la guía solo nacía de **un traslado registrado** en el ERP, y el Taller a veces manda cajas sin registrarlas; para esas no había cómo sacarla, y volvían al
portal de SUNAT.

## Lo que pide SUNAT (leído el 2026-12-16)

Art. 19 del Reglamento de Comprobantes de Pago (RS 007-99), en el texto de la RS 188-2010 actualizado por la RS 000123-2022, para la guía del remitente:
- **Num. 6:** con transporte público, la fecha de entrega de los bienes al transportista; con **transporte privado, la fecha de inicio del traslado**.
- **Num. 7a:** la descripción de los bienes, su cantidad y unidad de medida. Felipe decidió declarar la **categoría** (p. ej. «Camisas y Blusas», 12 unidades): el texto dice
  «descripción detallada», así que es una decisión de CAYLA, no una lectura literal. Si el contador pide más detalle, la guía de un traslado ya declara modelo por modelo.
- **Num. 8, transporte privado:** el **número de placa** del vehículo y, del conductor, **tipo y número de documento, apellidos y nombres, y número de licencia de conducir**.
- **Num. 10:** indicar si el traslado se hace en **vehículos de categoría M1 o L** (autos y motos): con eso la placa y el conductor dejan de ser obligatorios. Se guarda por vehículo.
- Lucode lo traduce a `modalidad_de_transporte: "02"`, `fecha_inicio_de_traslado` (sin ella, 422), `vehiculos[{numero_de_placa}]`, `conductores[{tipo_de_documento,
  numero_de_documento, nombres, apellidos, numero_licencia_conducir}]` e `indicador_vehiculo_m1_l`.

**El sandbox acepta una guía privada sin vehículo ni conductor** (no llega a SUNAT, así que no lo valida). El ERP sigue la norma, no al sandbox: los pide siempre, salvo M1/L.

## Lo que se decide

DECIDÍ:
1. **Una sola función reserva toda guía: `reservar_guia_remision`.** La de un traslado (como antes) o una **sin traslado**, entre dos sedes de CAYLA, con transporte público (el RUC de la
   empresa) o privado (la placa y el documento del conductor). `reservar_guia_traslado` queda con su firma de siempre y llama a la nueva con transporte público: la web publicada la usa.
2. **La guía sin traslado no mueve stock.** Declara líneas por categoría (`categoria_id` y cantidad; la guía guarda el prefijo como código interno). Es un papel legal, no un movimiento:
   lo que el Taller no registró sigue sin registrar, y la guía dice «Sin traslado: no movió el stock».
3. **Vehículos y conductores se guardan** (`retail.vehiculos` por placa, `retail.conductores` por documento) y se eligen de una lista; el conductor se trae del padrón por su DNI y, si
   el padrón no responde, se escribe a mano. Uno nuevo lo da de alta cualquiera con acceso; **uno ya guardado solo lo cambia un líder**, porque su nombre y su placa salen en el papel
   legal (el mismo criterio que la empresa de transporte, migración `20261216215000`). Lo que dice la guía se COPIA al reservarla (`vehiculo` y `conductor` en `jsonb`), como el resto.
4. **La forma del transporte la cierra la base** con un `check` (`guias_remision_segun_modalidad`): pública con empresa y fecha de entrega; privada con vehículo, conductor y fecha de inicio.
   No se puede guardar una guía a medias.
5. **La fecha es hoy o mañana** para las dos modalidades (ADR-0745, act. 2026-12-16: la guía vale ese día y el siguiente).
6. **Una guía sin traslado se pide con su clave.** La hoja manda una `clave_emision` (un UUID por hoja abierta) y la base, si ya hay una guía con esa clave, devuelve esa misma. Nació de
   `/chaos`: tres clics a la vez daban tres guías legales con tres números. La guía de un traslado ya tenía su candado (una por traslado).
7. **La sede que recibe no la ve** (ADR-0239): ni en la lista ni por su id. La sede que envía y el líder sí.
8. **Al enviar un traslado, la hoja de la guía se abre sola** con lo que el traslado ya dice (de dónde, adónde, qué va) y la modalidad que sugiere el camino (misma provincia y con
   vehículo guardado: vehículo propio; si no, empresa). Solo si la sede que envía tiene serie y las dos tienen sus datos; si no, el traslado sale igual y queda «sin guía».
9. **En pantalla:** «Guías de remisión» en la cabecera de Traslados lleva a la lista (`/inventario/traslados/guias`); dentro, «Nueva guía de remisión» abre la hoja sin traslado en dos
   fases (qué va: de dónde, adónde y las categorías; cómo viaja). La hoja es ancha en escritorio, con la vista previa «Así sale la guía» al costado; a 375 la vista previa va plegada
   arriba. El aviso de Traslados quedó en una línea («La caja N salió sin guía» y «Emitir»).

## Dónde vive

- Base: `supabase/migrations/20261216225000_guia_de_remision_privada_y_sin_traslado.sql`; prueba `scripts/pruebas/guia_de_remision_traslados.mjs` (casos 13, 14, 14b y 15; 88 casos).
- Servidor: `lib/transmitir-guia.ts` (`emitirGuia`, `transmitirGuia`), `app/api/lucode/guia/route.ts`, `lib/lucode.ts` (`payloadGuiaDe`, 01 y 02), `lib/guias-remision-reglas.ts`
  (placa, licencia, DNI, la fecha según la modalidad), `lib/guias-remision-lecturas.ts`, `lib/sugerencias-guia-remision.ts` (la modalidad sugerida).
- Pantalla: `components/guia-remision/HojaEmitirGuia.tsx` (con el alta de empresa, vehículo y conductor), `TarjetasOpcion.tsx`, `AsiSaleLaGuia.tsx`, `ListaDeGuias.tsx`,
  `EmitirGuiaSinTraslado.tsx`, `GuiaDelTraslado.tsx`; rutas `app/(app)/inventario/traslados/guias/` y `guias/[id]`; `TrasladoEnviado.tsx`.

## Prueba en el sandbox (2026-12-16)

Con el token de CAYLA S.A.C., entorno sandbox: una guía **privada sin traslado** del Taller a Tienda Lima (T001-7001) salió **aceptada**; su PDF dice «Modalidad: Transporte privado»,
«Vehículo: ABC123», «Conductor: Gonzales Macedo, Juan Vinicio - DNI 47101979 - LICENCIA Q43101919» y «1 CMS Camisas y Blusas NIU 12.00». Dos traslados reales de la base local
abrieron la hoja solos, sugirieron empresa (Lima a Trujillo) y salieron aceptados (T003-7001 y 7002). Sin `fecha_inicio_de_traslado` el sandbox responde 422.

## Cómo se pega en producción (hecho el 2026-12-16)

En el SQL Editor, en DOS PARTES y en orden, cada una con su `lock_timeout` y repetible: la PARTE 1 es el `alter` de `guias_remision` (columnas, el índice de la clave, los `check`); la
PARTE 2, las tablas nuevas y las funciones, sin políticas (las tablas solo se leen por funciones `security definer`). Después, `pnpm datos:generar:produccion`. Hasta pegarla, la web
publicada sigue con `reservar_guia_traslado` y la guía pública: esta rama no se publica antes que su migración.

**Pegada el 2026-12-16** con `execute_sql` del conector de Supabase, en sus dos partes (producción tenía 0 guías). Verificado: las 9 funciones con la misma huella que en local
(`left(md5(pg_get_functiondef(oid)),10)`: `reservar_guia_remision` 191efa5219, `reservar_guia_traslado` d40d701afe, `registrar_vehiculo` 65e566e3ca, `registrar_conductor` 04dd8d5ecb,
`fn_guias_remision` 9b8698cc09, `fn_guia_remision` a0b546e4f9, `fn_sedes_para_guia` 066e59baf8, `fn_vehiculos_para_guia` 9beb75bf40, `fn_conductores_para_guia` f71115f94b), ninguna
ejecutable por `anon`, `vehiculos` y `conductores` con RLS y 0 políticas, y los tres `check` nuevos en `guias_remision`. Sin fila en `schema_migrations`, como las anteriores.

## Falta (dicho sin adornos)

- Emitir una guía privada real (la migración ya está pegada).
- Tienda LIM sigue sin estar declarada como anexo (ADR-0745): no emite ni recibe guías.
- Que el contador confirme que la categoría alcanza como «descripción detallada» en la guía sin traslado.
- Lo de ADR-0745 que sigue abierto: reintento automático, anular una guía.

## Actualización 2026-12-17: la primera guía privada real, T003-1, y lo que dejó

**Lo que pasó.** Felipe emitió en producción T003-1 (Tienda AQP a Tienda TRU, una prenda, en su vehículo P1C358 dado de alta como «Auto o moto») y SUNAT la **rechazó**. Lucode
solo dice «El documento fue rechazado por SUNAT, compruebe sus datos»: ni su API (`/api/v3/status`) ni su panel («Ver JSON» da `undefined`) traen el código, y la constancia no se
puede bajar. El XML firmado (público) muestra la causa: llevaba la marca `SUNAT_Envio_IndicadorTrasladoVehiculoM1L` **y además** la placa y el conductor. El catálogo de errores de
SUNAT tiene los dos rechazos exactos —**3354** «No debe ingresar informacion de vehiculo principal» y **3455** «No debe ingresar informacion del conductor principal»— y las librerías
que emiten guías para SUNAT omiten vehículo y conductor con esa marca (Greenter, `guia-misma-empresa.php`: motivo 04, privado, M1 o L, sin los dos). El anexo de la RS 123-2022 dice
que con M1 o L «no es obligatorio»; la validación de SUNAT va más allá y los rechaza. El sandbox de Lucode los aceptaba (T001-7001), por eso no se vio antes. El ERP, además,
siguió diciendo «Enviada» de una guía rechazada: solo preguntaba si alguien apretaba el botón.

**Lo que se decide (Felipe: «arregla todos esos campos… y en el sistema se debe poder descargar la guía como PDF»):**

1. **En un auto o una moto, la guía sale solo con la marca** (`payloadGuiaDe`, `lib/lucode.ts`): sin `vehiculos` ni `conductores`. El ERP igual guarda la placa y quién maneja
   (son de CAYLA, no del papel), y «Así sale la guía» dice «Auto o moto, sin placa ni conductor» (`viajaEnDicho`). En un vehículo de carga, todo sigue igual.
2. **Una guía rechazada se corrige con el SIGUIENTE número de su serie** (migración `20261217201000`; cambia la decisión 4 de ADR-0745, «con el mismo número»): Lucode ya tiene el
   número rechazado y contesta «fue emitido anteriormente» a uno que ya tiene (ADR-0378), así que reenviarlo dejaba la guía trabada. El número rechazado queda anotado en
   `guias_remision.rechazos` (serie, número, motivo, ambiente, cuándo) y la pantalla dice «Reemplaza a T003-1 (rechazada por SUNAT)». Una rechazada no se reenvía tal cual (`409`).
3. **El ERP pregunta solo cómo va una guía enviada**: al abrirla (`POST /api/lucode/guia/consultar`, sin loader y sin responsable, porque leer no firma nada) y en el trabajo
   programado de cada 5 minutos (`GET /api/lucode/reintentar` → `consultarGuiasEnTramite`, las enviadas de los últimos 2 días, 3 por pasada). «Preguntar a SUNAT cómo va» ya no
   pide elegir quién consulta.
4. **«Descargar PDF»** junto a «Imprimir la guía», solo de una guía aceptada (`GET /api/lucode/guia/pdf?id=`): el servidor lo baja de Lucode —y solo de Lucode,
   `pdfDeLucodePermitido`— y lo entrega como `Guia-de-remision-T003-2.pdf`. Un enlace a otro dominio se abre, no se descarga.

**Cómo se verificó.** `lucode.test.ts` (auto o moto sin placa ni conductor; vehículo de carga con los dos), `transmitir-guia.test.ts` (consulta sola, barrido, rechazada que no se
reenvía), `guias-remision-reglas.test.ts`, y `pnpm pruebas:guia-de-remision-traslados` (90 casos: la rechazada sale con el número siguiente, anota el rechazo, no gasta dos
números). En el navegador, con el Lucode falso que ahora rechaza lo que SUNAT rechaza: T001-7009 en auto o moto salió aceptada y se descargó su PDF; T001-7010, rechazada, se corrigió
y salió como T001-7011 con «Reemplaza a T001-7010».

**Pegada el 2026-12-17** (con el OK de Felipe), en sus dos partes con `execute_sql`: `reservar_guia_remision` con huella `19edf7c481`, igual que en local; la columna
`rechazos` (`jsonb`, no nula, `'[]'`) y su `check`; `anon` no la ejecuta; `reservar_guia_traslado` sin cambios (`d40d701afe`). T003-1 quedó intacta (rechazada, `rechazos` vacío) y la
serie T003 en 2.

**Falta.** Corregir T003-1 desde el ERP cuando se publique esta rama (saldrá como T003-2). Confirmar que la P1C358 es de verdad M1 (auto) y no N1
(camioneta de carga): si es N1, se marca como «Vehículo de carga» y la guía lleva placa y conductor.

## Actualización 2026-12-17 (b): la hoja por pasos, con tarjetas y un borrador antes de emitir

Felipe, mirando «Cómo viaja»: «Es otro vehículo» y «Es otra persona» no se notaban y gastaban su propio renglón; pidió todo en la misma línea, sin
«Así sale la guía» al costado («le damos más espacio al contenido»), con íconos como «Cómo viaja», y **un borrador de la guía antes de emitir,
como hace SUNAT**. Queda así (`HojaEmitirGuia.tsx`):

- **Pasos:** sin traslado, «Qué va» → «Cómo viaja» → «Revisa la guía»; de un traslado (o al corregir), «Cómo viaja» → «Revisa la guía». La hoja usa
  todo su ancho.
- **Tarjetas con ícono** (`TarjetasOpcion`) para la empresa de transporte, el vehículo (auto o moto, o de carga) y quién maneja, con la tarjeta
  punteada «+ Otro…» en la misma fila, que abre el alta. El día es «Hoy» o «Mañana» (lo único que SUNAT acepta), con el peso y los bultos al lado.
- **«Revisa la guía»** (`BorradorDeGuia`, lógica pura en `lib/guias-remision-borrador.ts`): el papel con lo que va a SUNAT. Lleva quién la emite
  y la recibe (la misma empresa), el motivo y las fechas. Lleva también las dos sedes con su anexo, dirección y ubigeo, cómo viaja (en un auto o una
  moto dice que no van placa ni conductor, igual que `payloadGuiaDe`) y lo que lleva. Ahí se elige quién la emite, sobre «No se puede deshacer», y
  recién ahí se emite. La empresa y las direcciones las lee `leerPapelDeGuia` (`configuracion_empresa`, `ubicacion_datos_fiscales`): sin ellas, el
  borrador dice «—» y la guía igual sale con lo que tiene la base.
- `AsiSaleLaGuia.tsx` se borró.

## Actualización 2026-12-17 (c): la guía impresa por el ERP, con el QR de SUNAT

Felipe: «¿el sistema puede generar un PDF más elaborado, como se hace con las boletas, manteniendo todos los datos relevantes y sobre todo el QR?».
Se leyó el QR del PDF de Lucode, el de T003-1 en producción y el de una guía del sandbox: solo abre ese mismo PDF en su web, no es un código
de SUNAT. La RS 255-2015, art. 6 (texto de la RS 000123-2022), dice que con un PSE se exhibe el QR «generado por el contribuyente a partir de
la información proporcionada por la SUNAT en el CDR». Esa información es una dirección `https` de `sunat.gob.pe` en
`DocumentResponse/DocumentReference/DocumentDescription` de la constancia (así la lee también `alonso804/sunat-sdk`, que habla directo con
SUNAT). Felipe eligió: **«QR de SUNAT»**.

- **El papel** (`GuiaImpresa`, `app/estilos/guia-remision-impresa.css`): A4 como `BoletaA4`, con el logo, la caja del RUC con la guía y su
  número, quien la emite y la recibe, el motivo, las fechas (con la hora del XML firmado), las dos sedes con su anexo, dirección y ubigeo, el
  transporte, lo que lleva, las observaciones, el QR y el código de verificación. Lo que dice sale de la guía guardada (`entradaDelPapel` →
  `armarBorrador`, lo mismo que el borrador de la hoja). En el sandbox dice «De prueba: sin valor legal».
- **El QR** (`lib/guia-impresa-reglas.ts`, `lib/guia-impresa.ts`): el servidor baja de Lucode la constancia y el XML, y solo de Lucode
  (`urlDeLucodePermitida`). Si la constancia no trae el QR o Lucode no responde, el papel sale con el enlace de Lucode y la pantalla lo avisa;
  nunca se inventa un QR.
- **Dónde:** `/inventario/traslados/guias/[id]/imprimir`, solo con una guía aceptada. «Imprimir la guía» (en la guía y al enviar un traslado)
  lleva ahí; se imprime o se guarda en PDF desde la ventana de impresión, con el nombre «Guia-de-remision-T003-2». El PDF de Lucode queda en
  «Para el contador».
- **Falta:** confirmar con la primera guía ACEPTADA de producción (T003-2) que la constancia que guarda Lucode trae ese texto. T003-1 fue rechazada
  y la constancia del sandbox es de prueba. Si no lo trae, el papel sale con el enlace de Lucode y lo dice.

## Actualización 2026-12-17 (d): dar de baja, el auto o la moto sin datos, y la hoja y el papel sin espacio perdido

Felipe, al usar la hoja nueva: «que se pueda anular la guía», «si es un auto privado no es necesario que salga para seleccionar los datos, está
de más; debería poder elegirse qué tipo de transporte propio es», las tarjetas de «Quién la lleva» «ocupan demasiado espacio», «Listo: sigue
revisar la guía» puede ir junto a la flecha, la guía impresa sale «sin márgenes casi» y su pantalla «ocupa demasiado espacio».

- **Dar de baja** (`20261217224000`). La baja de una GRE se hace SOLO en SUNAT Operaciones en Línea, con la clave SOL (RS 255-2015, art. 8, texto
  de la RS 000123-2022): cuando no se inició el traslado, o cuando cambió el destinatario antes de llegar. Lucode no tiene servicio para darla de
  baja (su `/api/v3/voided` es de facturas y notas; `docs.apisunat.pe`, leído el 2026-12-17). El ERP la **anota**: «Dar de baja» en una guía
  aceptada abre una hoja con los dos motivos de SUNAT, «Ya la di de baja en SUNAT» y quién lo anota (`registrar_baja_guia_remision`: la sede que
  la envió o un líder, una sola vez). La guía queda «Dada de baja» (`estado = 'anulado'`, `baja_motivo`, `baja_en`, `baja_por`), una respuesta
  tardía de Lucode no la devuelve atrás, su traslado vuelve a pedir guía (`fn_traslados_sin_guia`) y «Emitir otra guía» la reemplaza con el número
  siguiente de la serie, como a una rechazada. La dada de baja queda en `rechazos` con `tipo: baja` y su hash, XML y constancia: fue un documento
  válido.
- **Cómo viaja, en tres**: empresa de transporte, **auto o moto propio** (sin placa ni conductor: no se piden, no se guardan, y la base ya no los
  exige para un M1 o L; `reservar_guia_remision` recibe `p_auto_o_moto`) o **camioneta o camión** (placa y conductor, lado a lado). Un vehículo
  nuevo se da de alta solo como de carga.
- **La hoja**: tarjetas en una fila de 56 px con el ícono en un círculo (`TarjetasOpcion`), el nombre más corto que trae el padrón para una
  empresa (`nombreCortoDeEmpresa`), y el pie en UNA fila: la flecha y lo que sigue a la izquierda, los botones a la derecha.
- **El papel**: su propia página, `@page guia-remision`, con 20 mm arriba y a los lados (la de la boleta deja 12). En pantalla, la hoja A4 entera
  achicada al alto de la pantalla, con «Al imprimir» (papel, márgenes, nombre del PDF) y los enlaces del contador al lado.

Lo que no cambia: el ERP no manda nada a SUNAT para dar de baja; la baja la hace quien tiene la clave SOL.

**Pegada en producción** el 2026-12-17 con el OK de Felipe, en sus dos partes; verificada por la huella de cada función y cada `check` contra la base local.
