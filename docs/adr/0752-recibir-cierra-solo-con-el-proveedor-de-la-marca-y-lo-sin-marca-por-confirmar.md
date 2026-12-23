# ADR-0752 · Al cerrar un envío sin aviso, el proveedor de cada marca se pone solo; lo sin marca cierra «Por confirmar»; Ingresos agrupa por envío

- **Fecha:** 2026-12-22 · **Estado:** **construido, y las dos migraciones aplicadas en producción el 2026-12-22 con el OK de Felipe** (comprobadas
  por la huella de cada función). La web sale al fusionar el PR #2174. Lo hecho y lo que cambió frente a este plan está en «Cómo quedó»; lo
  pendiente, en `docs/backlog/2026-12-22-shipment-closure-income-org-abe437.md`.
- **Rama:** `claude/shipment-closure-income-org-abe437`. Números reservados para esta rama: migraciones `20261222195000` (Recibir) y
  `20261222200000` (Ingresos), y este ADR. Hay que seguir en esta rama: en otra, el CI pone en rojo los números que reservó esta.
- **Pedido (Felipe, 2026-12-22):** «Estoy intentando cerrar varios envíos en Recibir mercadería que ya pasaron, pero me pide los
  proveedores de marcas que ya se tiene registrado quién la trae, y no se selecciona automáticamente. Además, como cerrar el envío es
  muy tedioso, nunca lo cierran al terminar de contar: lo dejan abierto y pasan a recibir uno nuevo. Y quisiera que en Ingresos, dentro
  de Movimientos, todas las prendas estén asociadas por fecha y por el envío en el que se recibieron juntas, para que a las chicas les
  sea más fácil buscar.»
- **Toca:** ADR-0393 (Recibir contando, act. 2026-11-07 c: cada línea con su proveedor; act. 2026-11-10: el lote «Por confirmar»),
  ADR-0635 (Recibir crea proveedor y marca), ADR-0749 (la prenda se queda en su línea).

## El problema, con los datos (producción, solo lectura, 2026-12-22)

- **14 envíos sin aviso abiertos** (el más viejo, ENV #4, del 3 de noviembre). **12 ya tienen todo en el stock**: cerrarlos es solo
  papeleo, por eso nadie siente que haga falta. **11 están trabados por el proveedor.** Desde el 28 de noviembre no se cerraba ninguno
  sin aviso, hasta el #35, que se cerró hoy.
- **La base pone el proveedor UNA vez, al contar.** `guardar_conteo_envio` (migración `20261107192000`) toma el único proveedor activo
  de la marca (`retail.fn_proveedor_unico_de_marca`) en el momento en que se guarda la línea. Si en ese momento la marca tenía dos y
  después quedó con uno, la línea sigue vacía para siempre. Caso real: «CAYLA SAC» (sin RUC) estaba unido a Strend, Mias, Ivanana y
  Divas, y se desactivó; Strend (envíos #36 y #41) y Mias (#38) siguen pidiendo proveedor aunque hoy tienen uno solo.
- **Marcas con dos proveedores activos no se adivinan.** Lady Girl (Francisco Ramos la trajo las 3 veces que se cerró; «Ropa en
  tendencia» se le unió el 29 de noviembre y nunca la trajo) traba 6 envíos (#36, #38, #40, #41, #49 y #50). También CAYLA
  (CAYLA S.A.C. y MIYAN 777; el #35 de hoy se cerró con CAYLA S.A.C.), La Femme 21 (#46 y #51, nunca recibida) y Urusshyle (#39, nunca
  recibida; sus dos proveedores se le unieron con un minuto de diferencia el 14 de noviembre).
- **Por qué se acumulan proveedores por marca:** `poner_proveedor_de_marca` registra en `marca_proveedores` cada proveedor que se elige
  al cerrar («la próxima vez se sabe solo»), pero nunca quita el anterior. Una elección distinta, o una equivocada que se corrige, deja
  la marca con dos para siempre, y desde ahí `fn_proveedor_unico_de_marca` ya no responde.
- **Lo sin marca no tiene de dónde sacar su proveedor.** Traba 9 de los 14 (#4, #26, #38, #40, #41, #42, #46, #49 y #51). Hoy el #35 se
  cerró eligiendo el proveedor «Proveedor borrar» para lo sin marca, solo para poder cerrarlo: un dato inventado.
- **Otros dos abiertos raros:** #34 (0 prendas contadas, abierto desde el 28 de noviembre) y #4 (12 contadas y 0 en stock desde el
  3 de noviembre). Ver «Pendiente de preguntar».
- **Ingresos (Movimientos) cuenta por modelo y por rango de fechas** (`retail.fn_ingresos_por_modelo`): no dice en qué envío llegó cada
  prenda. El dato existe: `movimientos.lote_id` → `lotes.despacho_id` → `despachos`. En los últimos 60 días: recepción con envío,
  2.529 filas y 4.460 prendas; recepción con lote pero sin envío (ingreso sin comprobante), 800 filas y 910 prendas; carga inicial sin
  lote, 354 filas y 603 prendas.

## Las decisiones

1. **Con un solo proveedor activo, la marca lo pone sola, también en lo que ya se contó** (no es decisión de negocio, es el arreglo de
   la causa: la regla de ADR-0393 ya decía eso y fallaba por calcularse una sola vez).
2. **Con dos o más proveedores activos, se pone solo el que la trajo la última vez** (Felipe, 2026-12-22, eligió esta opción
   entre «quien la trajo la última vez» y «seguir preguntando»). La pantalla lo muestra ya elegido con «Cambiar» al lado. Si la marca
   nunca se recibió con ninguno de ellos, se sigue preguntando. Esto revierte el «entonces no se adivina» de `20261107192000`.
3. **Lo sin marca deja de trabar el cierre: el envío se cierra y lo sin marca queda en el lote «Por confirmar»; Compras le pone el
   proveedor después, desde una lista** (Felipe, 2026-12-22, eligió esta opción entre «cerrar y Compras lo completa», «se sigue
   pidiendo al cerrar» y «pedirlo al contar»). Nadie más inventa un proveedor para poder cerrar.
4. **Ingresos agrupa por fecha y por envío** (lo pidió Felipe). Cómo se ve es propuesta de la sesión, sin confirmar: ver el plan.

## Cómo se construye (resumen; el detalle está en el backlog)

- **Migración `20261222195000`:** `retail.fn_proveedor_sugerido_de_marca(marca)` (el único activo; si hay varios, el de la recepción
  cerrada más reciente de esa marca, si sigue activo y unido a ella; si no, `null`). `guardar_conteo_envio` la usa en lugar de
  `fn_proveedor_unico_de_marca` (reemplazo anclado). `cerrar_conteo_envio`, antes del candado `envio_sin_proveedor`, le pone a cada
  marca sin proveedor su sugerido con `poner_proveedor_de_marca` (que ya mueve lo del lote «Por confirmar» y anota en Actividad), y el
  candado deja de contar las líneas sin marca. Una lectura `fn_proveedores_sugeridos_del_envio` para que «Revisa y cierra» lo muestre
  elegido. Una función para que Compras ponga el proveedor de lo sin marca de un envío ya cerrado.
- **Migración `20261222200000`:** `retail.fn_ingresos_por_envio(sede, desde, hasta)`, con los mismos permisos que
  `fn_ingresos_por_modelo`.
- **Web:** «Revisa y cierra» (`components/recepcion-conteo/CerrarEnvio.tsx`, `lib/recepcion-conteo-reglas.ts` → `deQuienLlego`), la
  lista de Compras de lo «Por confirmar», y la pestaña Ingresos (`components/ingresos/`, `lib/ingresos*.ts`).
- **Producción:** ambas migraciones se pegan solo con el OK de Felipe (CLAUDE.md, «Reglas de ejecución»).

## Cómo quedó (2026-12-22)

Donde el plan de arriba y esto no coinciden, manda esto.

- **El proveedor sugerido** (`20261222195000`): `fn_proveedor_sugerido_en_envio` manda primero el que ya se eligió para esa marca en ese envío;
  si no hay, `fn_proveedor_sugerido_de_marca` (el único activo o el de la última recepción cerrada). La pantalla lo lee dentro de
  `fn_envio_conteos` (`sugeridos`): no hizo falta otra lectura.
- **Se guarda al tocar «Cerrar», en una llamada aparte por marca, y no dentro de `cerrar_conteo_envio`.** Ponerlo mueve filas del libro de
  movimientos, y hacerlo en la misma transacción que sube el stock se traba con una venta en curso. Si se corta a la mitad, lo ya puesto queda
  puesto y el reintento sigue desde ahí.
- **Lo sin marca** entra al lote «Por confirmar» del envío, también lo que todavía no estaba en el stock al cerrar.
- **Compras lo completa** en Todas las compras: un aviso con su cifra («Falta decir de quién llegaron 4 prendas») y una hoja con la lista.
  La lista es `fn_llegadas_por_confirmar` (quien ve el dinero de Compras). Guardar usa `corregir_proveedor_de_marca`, que ya existía y servía
  para un envío cerrado: no se escribió una función nueva. Volver a guardar lo que ya quedó no se muestra como error.
- **Ingresos por envío** (`20261222200000`): `fn_ingresos_por_envio` reparte las MISMAS entradas que `fn_ingresos_por_modelo` y no trae
  dinero; la pantalla junta las dos (`lib/ingresos-envio-reglas.ts`), así la regla de quién ve el costo vive en un solo lugar. Un envío
  recibido en varios días es una fila, en el día en que empezó a entrar; si las fechas elegidas lo cortan, dice «120 de 685 prendas». «Por
  envío» es lo que se abre; «Por modelo» queda a un toque.
- **Si dos personas de Compras le ponen proveedores distintos a lo mismo a la vez,** se guardan en fila y queda el segundo, con los dos en
  Actividad. No se frenó: es la misma función de «Corregir el proveedor», y corregir es su trabajo.
- **Corrección del diagnóstico:** los envíos con alguna línea sin proveedor eran 12 de 14, no 11.

## Descarté

- **Calcular el proveedor solo en la web:** la regla ya vive en la base (`guardar_conteo_envio`, `cerrar_conteo_envio`) y la pantalla la
  espeja; dos lugares para la misma regla se separan.
- **Ponerlo al leer (`fn_envio_conteos`):** una lectura no escribe.
- **Que la pantalla guarde los sugeridos apenas se abre «Revisa y cierra»:** escribiría solo por mirar, y necesita «Quién cierra»
  elegido antes.
- **El proveedor «con más productos» de la marca como regla para dos proveedores:** Felipe eligió «quien la trajo la última vez».
- **Cerrar solo (el sistema) los envíos que ya están en el stock:** no se propuso a Felipe todavía; cerrar firma el conteo y nadie lo
  revisó. Queda como pregunta (ver el backlog, parte 3).

## Se rompe si

- Un proveedor deja de traer una marca y otro empieza: la primera recepción nueva sale con el de antes y alguien tiene que tocar
  «Cambiar». Desde ahí, «la última vez» ya es el nuevo.
- Se elige mal un proveedor al cerrar: la próxima recepción de esa marca lo repite. Lo frena «Cambiar» a la vista y «Corregir el
  proveedor» después de cerrar.
- Nadie atiende la lista de «Por confirmar» de Compras: lo sin marca queda sin proveedor (el stock está bien; falta a quién se le
  compró). Mejor eso, visible, que un «Proveedor borrar».

## Pendiente de preguntar a Felipe

- Qué hacer con el #35 de hoy, cerrado con «Proveedor borrar» en lo sin marca (pasarlo a «Por confirmar» con una corrección en
  `docs/datos/correcciones/`, sin borrar nada).
- Anular el #34 (vacío) y revisar el #4 (contado, nada en stock, desde el 3 de noviembre).
- Cómo empujar a cerrar (parte 3 del backlog): las propuestas están ahí, ninguna está decidida.
- ~~Dónde vive la lista de «Por confirmar» de Compras y quién la ve.~~ Construido como se propuso (ver «Cómo quedó»).
