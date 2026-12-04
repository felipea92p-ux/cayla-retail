# ADR-0733 — El Taller como centro de inversión (opción A) y su primer corte: el precio del Taller por modelo, con sugerido

- **Fecha:** 2026-12-04 · **Estado:** **opción A aprobada por Felipe (2026-12-04), con sus 9 actividades. La actividad 1 está construida y probada en
  local (migración `20261204154000_precio_del_taller.sql`, prueba `pnpm pruebas:precio-del-taller`, pantalla vista a 375 px, a 1440 px y en oscuro).
  Su SQL no está pegado en producción: espera el OK de Felipe. Las actividades 2 a 9, sin construir.**
- **Número reservado (ADR-0381):** ADR-0733 y la migración `20261204154000` (`pnpm reservar`, rama `claude/business-units-empresa-40d327`).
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

## Estados imposibles que cierra la base

- Un precio ≤ 0 o desde S/ 100,000 (check).
- Cambiar o borrar un precio ya fijado (disparador `precio_taller_inmutable`).
- Un precio distinto del vigente sin motivo (disparador con candado, `precio_cambio_sin_motivo`). Un motivo hecho solo de espacios o de caracteres
  que no se ven (U+200B, U+FEFF) cuenta como sin motivo (`fn_sin_invisibles`).
- Un precio o un parámetro en algo que no es el Taller (`solo_del_taller`).
- Un precio desde una muestra (`precio_de_muestra`) o desde una orden sin terminar (`precio_orden_no_terminada`).
- Un mes normal fuera de 1 a 100,000 o un margen fuera de 0 a 99 % (check).
- Leer o escribir las tablas por fuera de las funciones (RLS sin políticas y `revoke`).

## Lo que no hace todavía

El precio queda guardado, pero nada lo usa aún. El traslado no lo lleva (actividad 2), nadie registra el ingreso del Taller (actividad 3) y Recibir
sigue aceptando «CAYLA SAC» (actividad 6). Tampoco toca `variantes.costo` ni el stock. Los datos «Antes en {categoría}» y «Afuera en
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

## SQL para producción

Una sola parte: `supabase/migrations/20261204154000_precio_del_taller.sql`. Crea dos tablas y tres funciones nuevas. De las tablas en uso solo toma
un candado corto, por sus llaves foráneas. Se puede pegar dos veces y corre después de `main` del 2026-12-04. Necesita la vista
`retail.planilla_por_sede` de producción; si no está, el sugerido sale sin gasto del Taller. **Espera el OK de Felipe.** Después de pegarlo:
`pnpm datos:generar:produccion` y `pnpm datos:comparar`.
