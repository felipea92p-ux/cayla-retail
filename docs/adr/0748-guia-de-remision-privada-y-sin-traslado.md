# ADR-0748 · La guía de remisión también va en vehículo propio, y sale aunque no haya un traslado registrado

- **Fecha:** 2026-12-16 · **Estado:** construido y probado en LOCAL y contra el **sandbox real de Lucode**. **La migración `20261216225000` está PEGADA en producción**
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
