# ADR-0733 — El Taller como centro de inversión (opción A) y su primer corte: el precio del Taller por modelo, con sugerido

- **Pegado en producción (2026-12-10):** todas las migraciones de este ADR ya están en producción (PR #2131): donde abajo dice «sin pegar», era antes de esa fecha. Se pegaron en orden de versión, cada una en su transacción, después de un ensayo en producción que terminó en excepción a propósito (383 de 383 huellas esperadas); al terminar, las mismas 383 coinciden.
- **Fecha:** 2026-12-04 · **Estado:** **opción A aprobada por Felipe (2026-12-04), con sus 9 actividades. Las actividades 1 y 2 están construidas y
  probadas en local (migraciones `20261204154000_precio_del_taller.sql` y `20261204175000_traslado_con_precio_del_taller.sql`, pruebas
  `pnpm pruebas:precio-del-taller` y `pnpm pruebas:traslado-con-precio-del-taller`, pantallas vistas a 375 px, a 1440 px y en oscuro). Su SQL no
  está pegado en producción: Felipe pega las migraciones de las 9 actividades juntas al final, en orden. La actividad 3 está en ADR-0734: la 3a
  (dos costos), la 3b (la venta interna: el Taller cobra su precio cuando una tienda recibe su caja) y la 3c («Devolver al Taller»: una falla
  vuelve al Taller y le resta lo que cobró) están construidas. La 3d (la cuarentena del Taller para esa falla, elegida por Felipe el
  2026-12-05) y las actividades 4 a 9, sin construir; la 3d va después de la 4.**
- **Números reservados (ADR-0381):** ADR-0733 y las migraciones `20261204154000` y `20261204175000` (`pnpm reservar`, rama
  `claude/business-units-empresa-40d327`).
- **Investigación:** `docs/investigacion/2026-12-03-taller-unidad-de-negocio/` (informe, notas y las 13 respuestas de Felipe en su §8).
- **Cambia:** la decisión 8 de ADR-0730 («Felipe aprueba el reparto»): el reparto lo decide el Taller (se construye en la actividad 7, con sus candados).
  **Complementa:** ADR-0730 (guardar en el almacén del Taller), ADR-0400 (la página de la orden), ADR-0547 (el Taller como mayorista, que sigue
  propuesto: el precio de esta actividad es el de la venta interna), ADR-0280 (quién firma), ADR-0284 y ADR-0290 (guía y sugerencias de la hoja).

## El problema

El Taller ya le vende a las tiendas, pero a medias. Fija el precio de sus prendas, elige qué fabricar, compra sus insumos y define su plantilla, y
en noviembre 299 prendas suyas entraron a TRU y LIM por Recibir mercadería con el proveedor «CAYLA SAC», con su precio como costo. Ninguna estaba
ligada a una orden. La fila del Taller gasta su planilla y no registra ningún ingreso, así que el consolidado cuenta dos veces la confección de esas
prendas. Además, el precio lo calcula alguien a mano («lo que costó más un margen ligero») y el sistema no lo guarda en ningún lado: aparece recién
cuando una tienda lo anota al recibir.

## Lo que decidió Felipe (2026-12-04)

- **El Taller es un centro de inversión.** Decide precio, surtido, insumos, plantilla, reparto a las sedes, sus máquinas y su local. Se mide por su
  utilidad y por lo que rinde el capital que usa.
- **Opción A: completar la venta interna.** Nueve actividades, en este orden (cada una es un corte que se prueba de punta a punta):
  1. El precio del Taller por modelo, con un sugerido, al guardar en su almacén; pensado para el teléfono. **(Este ADR la construye.)**
  2. El traslado lleva el precio y el costo real por línea.
  3. El ingreso del Taller se registra cuando la sede recibe; una falla devuelta lo revierte.
  4. El consolidado quita el margen de lo que sigue sin venderse en las tiendas.
  5. Abrir y cerrar una orden desde el teléfono.
  6. Una sola puerta: Recibir deja de aceptar «CAYLA SAC».
  7. El reparto, con tres candados (contra un pedido de la sede, con devolución y reverso, por lo menor entre lo pedido y lo recibido conforme).
  8. El Taller como centro de inversión (alquiler y depreciación como costos suyos, lo que rinde su capital).
  9. El Taller ve sus ventas en el teléfono.
- **Reglas del dinero del precio:**
  - El gasto fijo del Taller se reparte entre las prendas de **un mes normal**.
  - El margen arranca en **10 %**.
  - El Taller cambia el precio **cuando quiera, con motivo**, y el cambio nunca toca las prendas ya entregadas.
  - Ven el sugerido y fijan el precio **todos los que usan Producción** en el Taller (y el líder).
- **El Taller trabaja desde el teléfono, con pocas palabras:** su gente no conoce el sistema. Todo lo del Taller se diseña primero a 375 px.

## Las decisiones de la actividad 1

**1. Una tabla de precios que solo agrega filas, por modelo.**
- DECIDÍ: `retail.precios_taller` guarda cada precio que fija el Taller (modelo, Taller, orden, precio, el sugerido que vio, sus partes, motivo, quién y
  cuándo). Nada se cambia ni se borra; el vigente es la última fila del modelo. `retail.taller_parametros` guarda, por Taller, el mes normal, el margen y
  el alias con que entraba por Recibir («CAYLA SAC»).
- DESCARTÉ: una columna `precio_taller` en `productos`, porque pisaría el precio anterior y el «¿por qué cambió?» se quedaría sin historia. Además,
  cambiar `productos` (núcleo, en uso) por algo que puede vivir afuera va contra el núcleo mínimo.
- SE ROMPE SI: un segundo Taller fija precio al mismo modelo. Hoy hay uno solo; con dos, el vigente sería el último de cualquiera de los dos y habría que
  leerlo por `(producto_id, ubicacion_id)`.

**2. La cuenta del sugerido vive en la web; la base guarda lo que se vio.**
- DECIDÍ: el sugerido es (costo de la orden por prenda + gasto del Taller por prenda) × (1 + margen), hacia arriba al sol, en céntimos enteros
  (`apps/web/lib/precio-taller-reglas.ts:calcularSugerido`). El gasto por prenda es el gasto del mes dividido entre las prendas de un mes normal. La
  base guarda el sugerido y sus partes como referencia, igual que `orden_compra_items.precio_venta_sugerido`.
- DESCARTÉ: calcularlo en la base, porque la hoja cambia el sugerido mientras se escribe el mes normal y una ida y vuelta por cada tecla, desde un
  teléfono, es lenta. El precio que vale es el que escribe la persona, no el sugerido.
- SE ROMPE SI: alguien necesita el sugerido fuera de esta hoja (por ejemplo, un reporte). Entonces la cuenta tiene que vivir en un solo lugar y
  la web lo pide.

**3. El gasto del mes es la regla de Eficiencia.**
- DECIDÍ: la planilla del último período cerrado del Taller (`retail.planilla_por_sede`, la vista de Dynamic) más los gastos vigentes del Taller
  en esas mismas fechas. Es la misma regla de Producción ▸ Eficiencia (`lib/eficiencia-reglas.ts`).
- DESCARTÉ: inventar otra cifra de «costo del Taller por mes». Ya hay dos que no cuadran (R8 de ADR-0400), y la actividad 8 las vuelve una sola.
- SE ROMPE SI: la planilla deja de vivir en Dynamic. Si la vista no responde, el sugerido sale sin gasto del Taller y la hoja dice qué le falta:
  se degrada, no se cae ni inventa.

**4. El mes normal se pregunta una vez.**
- DECIDÍ: si `taller_parametros.prendas_mes_normal` está vacío, la hoja lo pregunta sin frenar el guardado («Se pregunta una vez»). Al guardar, queda
  con quién lo dijo y una línea en `configuracion_historial`. El dato se escribe donde nace (regla del dato en el momento del hecho).
- DESCARTÉ: calcularlo de las órdenes cerradas, porque hoy hay muy pocas para que el promedio signifique algo, y uno de 3 o 4 meses dispararía
  el sugerido cada vez que el Taller tiene un mes flojo.
- SE ROMPE SI: el Taller cambia mucho de tamaño. Hoy no hay pantalla para corregir el mes normal: lo trae la actividad 8.

**5. Quién y cuándo.**
- DECIDÍ: fija el precio el líder, o quien ve Producción y opera el Taller (`fn_es_lider() or (fn_ve_modulo('produccion') and
  fn_puede_operar_ubicacion(taller))`), la misma puerta de los costos de la orden. Solo en una orden de lote terminada: una muestra no va a las tiendas.
  Firma con `fn_actor_persona_id(true)` y la hoja usa `<ComboResponsable>`.
- DESCARTÉ: solo el líder, porque Felipe eligió «Todos los que usan Producción».
- SE ROMPE SI: alguien del Taller sin cuenta propia usa la cuenta de otro. La firma dice quién tocó, no quién decidió.

**6. Dos personas a la vez, el mismo modelo.**
- DECIDÍ: el disparador de `precios_taller` toma un candado por modelo (`pg_advisory_xact_lock`) antes de leer el vigente y fecha la fila con
  `clock_timestamp()` después del candado. Así, quien llega segundo ve el precio del primero y, si el suyo es otro, la base le pide el motivo. Un
  `token_cliente` hace que el doble toque devuelva el precio que ya quedó.
- DESCARTÉ: confiar en que la web pide el motivo, porque las dos hojas se abrieron sin precio y ninguna lo habría pedido.
- SE ROMPE SI: alguien inserta en `precios_taller` sin pasar por el disparador. Nadie puede: RLS sin políticas y `revoke`.

**7. La hoja se abre sola al guardar un lote, y la página se refresca al cerrarla.**
- DECIDÍ: `PasarAlStockModal` llama a `alGuardarLote` cuando entra un lote nuevo al almacén (`abrePrecioAlGuardar`: no una muestra, no si ya estaba) y
  `GuardarEnElAlmacen` abre `PrecioDelTallerModal`. La página se refresca al cerrar la hoja, con o sin precio.
- DESCARTÉ: refrescar al guardar, porque desmonta el botón y con él la hoja que se iba a abrir.
- SE ROMPE SI: alguien cierra la pestaña con la hoja abierta. La orden ya quedó guardada y el precio se pone después desde la tarjeta «Precio del
  Taller» («Sin precio» → «Poner precio»).

## Las decisiones de la actividad 2: lo que sale del Taller lleva su precio y su costo real

Felipe eligió el 2026-12-04, en dos preguntas: sin precio, «Se frena y lo pone ahí», y el costo real, «Promedio de sus órdenes».

**8. Una tabla al lado de la línea, llenada por un disparador.**
- DECIDÍ: `retail.transferencia_items_taller` guarda, por cada línea de un traslado que sale del Taller hacia otra sede de un modelo que cosió
  (`fn_es_modelo_del_taller`: una orden de lote terminada ahí), la fila vigente de `precios_taller` y el costo real por prenda. La llena el
  disparador `trg_traslado_precio_del_taller` (AFTER INSERT en `transferencia_items`), que corre dentro de la transacción de `iniciar_traslado`.
- DESCARTÉ: columnas nuevas en `transferencia_items`, porque es del núcleo del stock y casi todas sus filas (los traslados entre tiendas) las
  tendrían vacías. DESCARTÉ también recrear `iniciar_traslado`, que tiene parches de varias ramas encima. Y DESCARTÉ copiar el precio en la
  línea: la fila de `precios_taller` no cambia nunca, así que guardar su id ya lo congela.
- SE ROMPE SI: una función nueva que arma traslados atrapa el error de esta revisión para seguir con las otras líneas. La caja saldría con una
  prenda del Taller sin precio.

**9. Sin precio, la caja no sale, y se pone ahí mismo.**
- DECIDÍ: la base frena la caja entera con la pista `traslado_sin_precio_taller` y el nombre del modelo. Antes de eso, el formulario lo dice en la
  línea («Este modelo todavía no tiene precio del Taller.») y «Poner precio» abre la hoja de la actividad 1 sin salir del traslado. Al guardar el
  precio, la línea dice «1 de 13, a S/ 31 cada una» y la caja sale. Quien no puede fijar el precio lee a quién pedírselo.
- DESCARTÉ: dejar salir la caja y ponerle el precio después, porque ese precio llegaría a prendas ya entregadas, y Felipe decidió que un cambio de
  precio nunca las toca. Además, el ingreso de la actividad 3 no tendría con qué contarse.
- SE ROMPE SI: quien manda la caja no ve Producción y nadie que la ve está a mano. La caja espera; el aviso dice a quién pedírselo.

**10. El costo real es el costo de la prenda en el ERP, si el Taller la cosió.**
- DECIDÍ: `fn_costo_real_taller` devuelve `variantes.costo` de esa talla y color, el promedio ponderado que el ERP lleva para toda prenda
  (ADR-0067), si alguna orden del Taller la cosió y no se revirtió. Es el «promedio de sus órdenes» que eligió Felipe: cada orden que se cierra
  mezcla su costo con el de lo que ya había, y revertir la última devuelve el de antes (`fn_revertir_costo_del_cierre`). Así, el reverso del
  pase, el margen de la tienda y el consolidado de la actividad 4 usan una sola cifra. Una talla que el Taller no cosió sale sin costo, y el
  detalle dice «A alguna prenda le falta el costo de su orden.»: nunca lo inventa.
- DESCARTÉ: contar solo las capas de las últimas órdenes que cubren lo que hay en el almacén, que fue la primera versión de esta actividad. Es
  otro método (se parece a PEPS) y la misma prenda tendría dos costos: uno en el traslado y otro en el resto del ERP. DESCARTÉ también el promedio
  simple de todas las órdenes, por lo mismo.
- SE ROMPE SI: esa talla y color también entra por compra (Recibir con «CAYLA SAC» o con un proveedor). Su costo mezcla lo comprado con lo
  cosido: en la base local, una casaca comprada a S/ 64 y cosida a S/ 18 sale con S/ 55,88. En producción no había ninguna así el 2026-12-04
  (32 tallas y colores cosidos, una orden cada uno, sin compras). La actividad 6 cierra la entrada por «CAYLA SAC», pero no la de los
  confeccionistas de afuera, que traen los mismos modelos (investigación del 2026-12-03): el día que el Taller cosa uno de ellos con su orden,
  los dos costos se mezclan. Felipe lo decide antes de la actividad 4 y antes de pegar esta migración, porque lo guardado en una caja ya no
  cambia (backlog).
- **Cambiada por ADR-0734 (2026-12-04, «Dos costos»):** el costo real es el costo del Taller (`fn_costo_taller`: lo que le costaron sus órdenes), no
  `variantes.costo`. Lo comprado en una tienda ya no se mezcla con lo cosido; solo una compra recibida EN el Taller entraría a su costo.

**11. La caja no espera al precio que se está cambiando.**
- DECIDÍ: el disparador no toma el candado por modelo de la actividad 1: lee el precio vigente ya guardado. Una caja que sale mientras alguien
  cambia el precio sale con el que estaba (prueba K: no espera, menos de 1 s).
- DESCARTÉ: tomar el candado, porque cada envío del Taller esperaría a quien está fijando un precio en otro teléfono.
- SE ROMPE SI: el Taller corrige un precio equivocado justo cuando sale la caja. Esa caja se lleva el anterior, y se corrige con la devolución de
  la actividad 3, nunca reescribiendo la línea.

**12. Quién ve el precio y el costo.**
- DECIDÍ: el reverso del pase dice cuánto vale la caja al precio del Taller a quien opera el origen o el destino y ve costos de prenda o los del
  Taller. Lo que le costó al Taller, solo a quien ve los costos del Taller (`fn_ve_costos_del_taller`), y dicho entero: «Al Taller le costó
  S/ 86, sin contar su gente ni su local.». El costo de una orden es su tela, sus avíos y sus servicios de afuera; el sueldo y el local del
  Taller se ven aparte, por mes (ADR-0400, ADR-0597). Sin decirlo, la diferencia con lo que vale la caja se lee como un margen que el Taller no
  tiene. Durante el conteo a ciegas no se muestra:
  el total diría cuántas prendas vienen.
- DESCARTÉ: mostrárselo a todo el que ve el traslado, porque la tienda que recibe sabría el costo del Taller.
- SE ROMPE SI: una tienda necesita el precio para su propio margen antes de que exista el ingreso del Taller (actividad 3). Hoy lo ve quien ve
  costos de prenda.

## Estados imposibles que cierra la base

- Un precio ≤ 0 o desde S/ 100,000 (check).
- Cambiar o borrar un precio ya fijado (disparador `precio_taller_inmutable`).
- Un precio distinto del vigente sin motivo (disparador con candado, `precio_cambio_sin_motivo`). Un motivo hecho solo de espacios o de caracteres
  que no se ven (U+200B, U+FEFF) cuenta como sin motivo (`fn_sin_invisibles`).
- Un precio o un parámetro en algo que no es el Taller (`solo_del_taller`).
- Un precio desde una muestra (`precio_de_muestra`) o desde una orden sin terminar (`precio_orden_no_terminada`).
- Un mes normal fuera de 1 a 100,000 o un margen fuera de 0 a 99 % (check).
- Leer o escribir las tablas por fuera de las funciones (RLS sin políticas y `revoke`).
- (Actividad 2) Una prenda que el Taller cosió y sale hacia una tienda sin precio del Taller: la caja entera no sale (`traslado_sin_precio_taller`).
- (Actividad 2) Una línea con el precio de otro modelo, o con dos precios: el precio se busca por el modelo de esa misma línea, y la llave es la línea.
- (Actividad 2) Cambiar o borrar el precio o el costo con que salió una caja (disparador `envio_taller_inmutable`). Anular la caja no lo borra.

## Lo que no hace todavía

El precio ya viaja con la caja (actividad 2), pero nadie registra todavía el ingreso del Taller (actividad 3) y Recibir sigue aceptando «CAYLA
SAC» (actividad 6, construida en ADR-0734, decisiones 55 y 56: un candado en `lotes` y el alias archivado). Nada de esto toca `variantes.costo` ni el stock. Una caja que vuelve de una tienda al Taller no lleva precio, y si el Taller
la manda otra vez, la línea nueva guarda su propio precio: la actividad 3 tiene que contar el ingreso por línea recibida, no por prenda, y
revertirlo con la devolución, para no contarlo dos veces. Los datos «Antes en {categoría}» y «Afuera en
{categoría}» de la hoja son referencia: lo que el Taller cobró antes (su precio vigente por modelo o, si no tiene, lo último que entró por Recibir
con su alias, en los últimos 365 días) y lo que cobran los de afuera (Recibir con otros proveedores, en los últimos 180 días, ponderado por cantidad).

## Cómo se verifica

- `pnpm pruebas:precio-del-taller`: 38 casos (quién, qué orden, precio y motivo, inmutable, token, mes normal, contexto). Con `BASE_DESECHABLE=1`,
  42: suma la carrera de dos sesiones a la vez. Sin el candado, la carrera falla.
- `apps/web/lib/precio-taller-reglas.test.ts` y `lib/sugerencias-precio-taller.test.ts`: la cuenta del sugerido en céntimos, los textos y la guía.
- En el navegador, con la base local: OP de lote terminada → «Poner precio» → sugerido S/ 13 sin mes normal y S/ 24 al escribir 700 → «Usar S/ 24»
  → «Guardar precio» → la tarjeta dice «S/ 24 por prenda». «Cambiar» a 27 pide el porqué; con «Subió la tela», la tarjeta dice «Último cambio: Subió
  la tela» y la base tiene dos filas. Visto a 375 px, a 1440 px y en oscuro.
- No se probó en el navegador la hoja que se abre sola al guardar en el almacén: la base local no tenía una orden abierta con sus pasos hechos. La
  cubren el código y la prueba de `abrePrecioAlGuardar`.
- Actividad 2: `pnpm pruebas:traslado-con-precio-del-taller`, 33 casos (sin precio no sale nada, el precio vigente y congelado, el costo de la
  prenda en el ERP sin la orden revertida, una talla que el Taller no cosió sale sin costo, lo comprado y la muestra salen sin precio, entre
  tiendas no se pide, inmutable, nadie lee la tabla por fuera, las dos lecturas con cada rol). Con `BASE_DESECHABLE=1`, 37: suma la carrera de
  una caja que sale mientras el Taller cambia el precio.
  Las pruebas de Postgres de traslados que ya existían siguen en verde, y `pruebas:produccion-punta-a-punta` ahora le pone precio al modelo
  antes de mandar la caja y revisa que sus dos líneas salgan con precio y costo.
- Actividad 2, en el navegador con la base local: desde el Taller, una casaca cosida y sin precio → la línea lo avisa → «Enviar» no sale y el aviso
  se pone en rojo → «Poner precio» abre la hoja sobre el traslado → «Usar S/ 31» → «Guardar precio» → el formulario conserva sede, prenda y
  cantidad, y la línea dice «1 de 13, a S/ 31 cada una» → sale la caja con S/ 31. Visto a 1440 px, a 375 px (la hoja sube desde abajo y «Poner
  precio» mide 44 px) y en oscuro. Sin la lectura del formulario (PostgREST sin las funciones nuevas), la página abre igual y la base frena el
  envío. Con la regla del costo de la decisión 10, una blusa cosida solo en el Taller (6 a S/ 21,50, precio S/ 32): 4 prendas → la línea dice
  «de 6, a S/ 32 cada una» → la base guardó S/ 32 y S/ 21,50, y el reverso del pase dice «Al precio del Taller, la caja vale S/ 128. Al Taller le
  costó S/ 86, sin contar su gente ni su local.».

## SQL para producción

Felipe decidió el 2026-12-04 que las migraciones de las 9 actividades se pegan juntas al final, en orden. Las de este ADR, hasta ahora:

1. `supabase/migrations/20261204154000_precio_del_taller.sql`. Crea dos tablas y tres funciones nuevas. De las tablas en uso solo toma un
   candado corto, por sus llaves foráneas. Necesita la vista `retail.planilla_por_sede` de producción; si no está, el sugerido sale sin gasto del
   Taller.
2. `supabase/migrations/20261204175000_traslado_con_precio_del_taller.sql`. Crea una tabla, tres funciones y un disparador en
   `transferencia_items` (`create or replace trigger`, candado corto, con `lock_timeout`). Va después de la 1, porque usa `precios_taller`.

Las dos se pueden pegar dos veces. **La 2 no se pega antes que la web.** Desde que se pega, un modelo que el Taller cosió no sale hacia una
tienda hasta que tenga precio, y el precio solo se pone desde la web nueva. El 2026-12-04 había en producción tres modelos así, con 139 prendas
en el almacén del Taller. El orden que no frena al Taller ni un día:

1. Pegar la 1 (la web de hoy no la usa: no molesta).
2. Fusionar y esperar a que la web nueva esté publicada. Sin la 2, la web nueva no avisa ni frena: la caja sale como hoy, sin precio.
3. El Taller les pone precio a sus modelos desde la página de cada orden.
4. Pegar la 2.

Si la 2 se pega antes del paso 2, las cajas del Taller con prendas que cosió no salen y nadie tiene dónde ponerles precio hasta que se publique
la web. Después de pegar: `pnpm datos:generar:produccion` y `pnpm datos:comparar`.
