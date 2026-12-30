## 🧾 Recibir mercadería en tres toques (2026-12-30, ADR-0781) — web y tres migraciones; rama `claude/elastic-moser-8d46c6`

- [x] Portada, mesa, «¿Cuál es?», prenda nueva, colores y tallas, cierre, envío cerrado y cerrar juntos. Probado en local con la cuenta del Admin y la de la tienda, de 360 a 1920 px,
  claro y oscuro, y en el motor de Safari. Auditoría: `docs/milimetro/auditorias/2026-12-30-recibir-en-tres-toques.md`.
- [x] Prueba ciega con la cuenta de la tienda: terminó a la primera en 19 toques (antes, 35). Lo que la detuvo se arregló: `docs/formidable/recibir-en-tres-toques.md`.
- [x] «Prenda nueva» después de que Felipe la probó (2026-12-30): nombres libres, tejido y patrón a la vista con «Todos», «Foto con el celular» y el «?» de «Costo».
- [x] **Las tres migraciones, EN PRODUCCIÓN (2026-12-30, con el OK de Felipe):** `20261229233000_la_portada_de_recibir_en_una_lectura.sql`,
  `20261230045000_precio_al_recibir_sin_repartir_todo.sql` y `20261230193000_foto_de_la_prenda_nacida_en_el_envio.sql`. Las cuatro funciones quedaron idénticas a las probadas en local (md5
  de su definición) y sin permiso para `anon`. La portada leyó los 36 envíos de Trujillo en 0,15 s. Diccionario al día.
- [ ] **Al fusionar:** quien tenga el paso «Cerrar» a medias (precios de venta, costos por talla o color, proveedor) lo vuelve a escribir: la mesa ya no lee ese borrador. Lo contado no se
  pierde. Conviene fusionar con las tiendas cerradas.
- [ ] **Decide Felipe:** dos personas contando la misma prenda. Hoy gana la última y la pantalla dice qué talla revisar. Propuesta: juntar talla por talla y avisar solo si tocaron la misma.
- [ ] **Sin probar:** una colaboradora de verdad, un iPhone de verdad, la cámara de «Leer etiqueta», la impresora de etiquetas, «Papeles» en un envío que los tenga y «Corregir el proveedor» desde la mesa.

Observado y no tocado:
- [ ] Un envío «En camino» conserva la cara de antes.
- [ ] La pestaña «Cerrados» lee los 50 últimos (`TERMINADOS_MAXIMO`, `lib/por-terminar-reglas.ts`): al pasar de ahí, los viejos no se encuentran.
- [ ] «Bajar al piso» corta el ejemplo de su buscador a 360 px (`BajarAlPisoForm.tsx`). Conviene correr `textos:cortados` en el resto del ERP.
- [ ] El panel de «Filtros» de la lista no se cierra con Escape si se eligió con el mouse.
- [ ] Quedan «·» y café en piezas de Recibir que no se tocaron (`ComoSeCerro`, `FormularioRecepcion`, `TarjetasRecepcion`, `HojaPrenda`).

Auditoría del 2026-12-30: encontrado y no arreglado (lo arreglado está en la bitácora).

Pide una migración nueva y el OK de Felipe:
- [ ] La portada cuenta «Sin marca» como «falta el proveedor» (`fn_portada_de_recibir`, `20261229233000`): un envío con prendas sin marca queda fuera de «Cerrar los N», aunque al cerrar
  no se pide (ADR-0752).
- [ ] `guardar_conteo_envio` es «gana el último»: la defensa de fondo contra volver a separar lo que ya entró es que rechace una versión vieja cuando el stock de la línea cambió. Hoy lo
  cuida la pantalla.
- [ ] «Contar sin decir cuál» y «Es otra prenda» no llevan marca: reintentar tras un corte puede crear otra línea fuera de la guía (`ContarEnvio.tsx`, `crearModelo`).
- [ ] `cancelar_recepcion_envio` no mira lo contado: entre abrir «Anular» y confirmar, alguien puede haber empezado a contar. La hoja ya relee al abrirse.
- [ ] La portada dice «N de M en el stock» contando las dañadas (`fn_portada_de_recibir`): la mesa y el envío cerrado ya las restan.
- [ ] El precio se guarda antes que el stock y en otra llamada (`useLlevarAlStock.ts`): si el stock falla después, el precio nuevo ya quedó y nadie lo dice. Y se valida contra el costo
  de antes, no contra el que entra.

De la pantalla: los nueve puntos se reprodujeron en local y se arreglaron el 2026-12-30 (el detalle, en la bitácora). Queda:
- [x] «Distinto por color o talla»: tras llevar una parte, lo que queda conserva los costos distintos.
- [x] «Crear y contar» espera la foto del celular que todavía está llegando. Probado con su regla, no con una cámara.
- [ ] La foto que no sube no se puede reintentar (`PrendaNueva.tsx`).
- [x] «Cerrar envío» ya no pone en 0 una línea que se contó en otro aparato: relee antes y lo dice.
- [x] Si falla la lectura de los envíos por recibir, la portada lo dice en vez de «Nada por terminar».
- [x] «Cerrar juntos»: una respuesta perdida repite el mismo cierre con la misma marca, y un envío con nota o guía escrita no se cierra en bloque.
- [x] «Bajar al piso» desde la mesa pregunta «¿Salir sin guardar?».
- [x] Las dañadas ya no se dicen «en el stock» en la mesa ni en el envío cerrado. La portada, arriba (pide migración).
- [x] Con 0 repartidas, el hilo «Sigue» ya no marca Costo.
- [x] Un precio escrito antes de que llegue «el de hoy» espera a que llegue; «Queda igual» con tallas a precios distintos mide el margen con el más bajo.
