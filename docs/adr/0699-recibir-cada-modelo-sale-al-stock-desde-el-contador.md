# ADR-0699 — Recibir: cada modelo sale al stock desde el contador

- **Fecha:** 2026-11-24 · **Estado:** actividad 1 construida y verificada en local; actividad 2 construida y probada en local; 2c (foto por QR) y 4 (temporada y etiquetas) construidas; migraciones `20261124161000` y `20261124165000` **EN PRODUCCIÓN** desde el 2026-11-24 (OK de Felipe, verificadas por md5 contra la base local); PR #2001 en borrador, sin fusionar.
- **Rama:** `claude/mejora-recepcion-mercaderia-2c864b`. Número reservado con `pnpm reservar adr`.
- **Relacionados:** ADR-0393 (Recibir contando primero, «Por terminar»), ADR-0645 (Contar en dos mitades: «lo nuevo queda para después»),
  ADR-0260 (los puntos de avance de Nuevo producto), ADR-0389 (guías interactivas).
- **Maqueta:** `docs/maquetas/recibir-terminar-en-el-contador/index.html`. **Plan:** `docs/backlog/2026-11-24-mejora-recepcion-mercaderia-2c864b.md`.

## El problema

Felipe (2026-11-24): «que no tengan luego que ir a otro apartado para terminar de recibir mercadería». En el código, la razón era una
decisión: ADR-0645 contestó sola la pregunta de cada modelo nuevo con «queda para después» (`modoDeTallas`, `lib/recepcion-tallas-reglas.ts`).
Crear la prenda era un botón fantasma en la tarjeta de tallas, y el envío se cerraba con lo nuevo contado pero fuera del stock. Eso es justo lo
que llena «Por terminar» (ADR-0393), que obliga a volver otro día. Además, la placa numeraba dos pasos («1 · cuántas», «2 · tallas»), y
crear y llevar al stock no aparecían como pasos.

## La decisión

```
DECIDÍ:     Cada modelo muestra arriba de su placa los pasos que le faltan para venderse (Cuántas → Crear, solo si es nueva → Tallas →
            Llevar), con la pieza de los puntos de avance que ya usa Nuevo producto. Una prenda nueva ya contada tiene como botón
            principal «Crear la prenda»; dejarla para después sigue a un toque y se puede deshacer. La línea de avance del envío dice
            cuántas prendas ya están a la venta, porque contar no es terminar.
DESCARTÉ:   (1) Quitar «Por terminar» y obligar a crear todo antes de cerrar: un fardo de 135 prendas con una sola persona a las 7 de
            la noche se cerraría mal o no se cerraría, y lo contado quedaría sin registro. (2) Dibujar una tira de pasos propia, como
            la maqueta: sería una segunda forma de lo mismo (ADR-0358); los puntos de Nuevo producto ya resuelven estados, toques y
            movimiento.
SE ROMPE SI: un envío trae 20 modelos nuevos y quien recibe no tiene acceso a crear prendas en el catálogo. El botón principal le
            pide algo que no puede terminar, y tiene que tocar «Dejar para después» en cada uno. Si pasa, el botón tiene que leer el
            permiso (`fn_puede_editar_catalogo`) antes de ofrecer crear.
```

## Lo que cambia

- `lib/recepcion-pasos-reglas.ts` (nuevo, con su prueba): los pasos del modelo en orden. Nunca hay dos abiertos, lo anterior al abierto
  está hecho, «Llevar» no se abre desde la tira (pide costo y quién con su botón) y un modelo que no llegó no muestra pasos.
- `botonPrincipal` (`lib/recepcion-tallas-reglas.ts`): una nueva manda su tarjeta, salvo `nuevaParaDespues`.
- `TarjetaDeTallas`: la nueva tiene «Crear la prenda» (primario) y «Dejar para después». Lo dejado para después mantiene la cara de antes.
- `PuntosAvance`: prop `etiqueta` (el nombre del conjunto para el lector de pantalla); sus anclas de guía no cambian.
- `cifrasDelResumen` suma `enStock`; `AvanceDelEnvio` dice «N ya a la venta».
- Con la tira a la vista, los números de los bloques de la placa se esconden: un marcador para lo mismo (ADR-0260).

## Lo que sigue (plan)

Actividades 2 a 5 del plan: la foto primero, la galería «¿ya la tenemos?» con el enlace al catálogo (la hoja «¿Esta prenda ya existe?» ya
muestra las prendas de la categoría con su foto cuando no hay coincidencia por nombre), temporada y etiquetas al crear, y quitar lo que
sobra. La comparación por foto con IA va después, solo como sugerencia (Felipe 2026-11-24).

## Actividad 2 · La foto primero (2026-11-24)

```
DECIDÍ:     Un modelo nuevo que todavía no tiene prenda lleva «Tomar foto» en su placa (en el celular abre la cámara). La foto le pone
            cara al modelo en la lista y en la placa, y al crear la prenda entra sola a «Fotos y colores»: de ella sale su color, como
            si se hubiera elegido ahí. Vive en el navegador mientras la pantalla está abierta.
DESCARTÉ:   (1) Un paso «Qué es» obligatorio antes de contar, como en la maqueta: frenaría el conteo de cada modelo nuevo, y lo que
            más se repite al abrir un fardo es contar. (2) Subir la foto apenas se toma: no hay prenda a la que colgarla
            (`producto_fotos` pide un producto), y una foto suelta en el almacén es basura si el modelo termina siendo una prenda
            que ya existía.
SE ROMPE SI: alguien toma las fotos de 15 modelos y recarga la página antes de crearlos: se pierden y hay que volver a tomarlas.
            Si pasa seguido, guardarlas en el navegador (IndexedDB) por envío y modelo.
```

Quien no tiene permiso de fotos del catálogo igual ve la foto para reconocer el modelo; la hoja de crear no la sube, como hoy.

## Actividad 2c · La foto con el celular, por QR y sin sesión (2026-11-24)

Felipe eligió que el celular suba la foto **sin entrar al ERP** («Sin sesión (B)»), después de ver la alternativa con sesión.

```
DECIDÍ:     El QR trae un permiso de 32 caracteres al azar que vale para UN modelo de UN envío abierto, vence a los 10 minutos y sube
            como mucho 3 fotos (lo exige la tabla, no el código). La base guarda solo su huella sha256. El celular abre `/foto/<permiso>`
            y sube a `POST /api/foto-qr/<permiso>`, que revisa la forma del permiso, su vigencia y la firma del archivo (no su nombre)
            con la llave de servicio, y la guarda en un almacén privado SIN políticas. La computadora pregunta cada 2,5 s
            (`fn_fotos_por_qr_llegadas`, sin loader), la recoge por `GET /api/recibir/foto-qr/<archivo>` (con sesión: solo la cuenta
            que pidió el QR) y el servidor la borra del almacén al entregarla.
DESCARTÉ:   (A) El celular con su sesión del ERP: era la recomendada (nadie sin cuenta sube nada) y Felipe prefirió cero pasos.
            (C) Abrirle el almacén o una función a `anon`: una política mal puesta abriría más que una foto; con la ruta, la única
            puerta es una.
SE ROMPE SI: alguien fotografía el QR de la pantalla del almacén y, en esos 10 minutos, sube 3 fotos que no son de la prenda: el
            modelo queda con una foto ajena hasta que se cambie. Lo acota el tope de 3, el vencimiento y que la foto solo entra
            al catálogo cuando alguien crea la prenda mirándola.
```

**Si algo no responde:** sin `SUPABASE_SERVICE_ROLE_KEY` o con la base caída, el celular dice «No se pudo subir la foto» y la computadora
sigue esperando; una foto que la base no anotó se borra en el acto. **Pendiente:** los permisos vencidos quedan como filas (no se borran
datos); las fotos nunca recogidas quedan en el almacén privado hasta una limpieza que todavía no existe.

## Actividades 3, 5 y 5a · Igual a la maqueta, con las piezas del ERP (2026-11-24)

Felipe: «que se vea similar a la maqueta cumpliendo la unificación de diseño». Lo que cambió:
- **La cabecera de categoría, en una línea** (`CategoriasAcordeon`, `vidrio/recibir-mesa.css`): el nombre a la izquierda, cómo va a la
  derecha y el avance como un filo de 4 px al pie (antes, una barra de 11 px bajo el nombre y la baldosa de la categoría). 44 px de alto.
- **La foto de cada modelo en la lista, de 60 px** (antes 44): la prenda manda sobre la categoría.
- **«¿Esta prenda ya existe?» con la galería primero** (`ElegirPrendaExistente`, `galeriaSiNoHay`): si el nombre que anotó Compras no
  coincide con ninguna, se ven todas las de su categoría y marca («No hay «…». ¿Es alguna de estas?»), con la foto que se tomó arriba
  para comparar y «Ver el catálogo» en otra pestaña (`/productos?cat=…&marca=…`). Antes decía «No hay…» y había que tocar «Ver todas».
  **Actualización 2026-12-07 (Felipe):** la hoja ya no busca por el nombre anotado al contar: abre siempre vacía, con toda su categoría
  y marca a la vista, y se busca por nombre solo si la persona lo escribe. El nombre puede ser cualquiera («Chaleco xd») y buscar por él
  escondía la prenda que ya existía. Se quitó `galeriaSiNoHay` y `busquedaInicial`.
- **El aviso de Admin**, mientras se cuenta, deja su franja y va detrás del «?» de la chapa «Admin · queda a tu nombre». Antes de abrir el
  envío sigue a la vista.
- **«Por terminar» sale del camino** (`Trayecto`): cuatro paradas; «Por terminar» se dibuja solo si el envío de verdad quedó ahí.

Lo que NO se copió de la maqueta, a propósito: las cajitas de los pasos (se quedan los puntos de Nuevo producto, ADR-0358) y un paso «Qué
es» obligatorio (actividad 2).

## Actividad 4 · Temporada y etiquetas al crear la prenda (2026-11-24)

Felipe eligió «con migración» frente a un segundo paso desde la pantalla. Esto revierte lo decidido el 2026-11-03 («temporada e insignias se
ponen después en Productos»).

```
DECIDÍ:     Una función nueva, `preparar_prenda_al_recibir_con_ficha`, que llama a `preparar_prenda_al_recibir` tal cual y, en la MISMA
            transacción, le pone a la prenda recién creada su temporada (ADR-0246) y sus etiquetas (aprobadas y activas, en todas sus
            variantes, como `crear_producto_con_variantes`). Revisa la temporada y las etiquetas ANTES de crear: si algo no vale, no se
            crea nada. La hoja la llama solo si se eligió alguna; si no, la de siempre.
DESCARTÉ:   (1) Ampliar la firma de `preparar_prenda_al_recibir` de 14 a 16 parámetros: se construyó y se probó, y rompió las suites de
            Postgres, porque once migraciones la reemplazan por ancla con su firma de 14 y las suites las vuelven a cargar; se deshizo en
            la base local (quedó idéntica a la de antes, comparada línea por línea). (2) Un segundo paso desde la pantalla: podía dejar la
            prenda creada sin su temporada.
SE ROMPE SI: alguien cambia lo que devuelve `preparar_prenda_al_recibir` (`variantes` → la prenda): la función nueva no encuentra la
            prenda y frena con `recepcion_ficha_sin_prenda`, sin crear nada.
```

En la pantalla: «Temporada y etiquetas», plegado como en Nuevo producto, en el paso «Cómo es» de «Crear la prenda» (las mismas piezas,
`ElegirTemporada` y `ElegirEtiquetas`). La consulta de etiquetas es una sola para Nuevo producto y Recibir (`consultaEtiquetasAlta`).

## Los pasos, como camino y no como opción (2026-11-24, tarde)

Felipe, mirando la maqueta con los pasos como fichas arriba: «si lo pones arriba como una opción puede que ni se den cuenta». Se mostraron dos
formas guiadas y eligió la **A**: los pasos son el cuerpo de la placa, uno bajo otro. El que toca está abierto, lo hecho queda en una línea
con su resumen y «Cambiar», y lo que viene, apagado. Se quitó la tira de puntos (`PuntosAvance` volvió a ser solo de Nuevo producto, sin la
prop `etiqueta`). Y, a su pedido, **al pasar a otro paso la placa lo centra y lo enciende** con la luz de la guía de foco, y con mouse el
cursor queda en su botón principal.

En la app, los pasos de una prenda nueva son Cuántas → Crear → Tallas → Llevar. La pregunta «¿ya la tenemos?» va al abrir «Crear la prenda»,
después de contar, y no como paso 1 como en la maqueta: ligar el modelo a una prenda que ya existe con 0 contadas hoy pierde el vínculo (el
hallazgo 1c del plan, la misma raíz del «No llegó falso»), así que contar primero es lo que no deja datos a medias.

## Actualización 2026-12-07 — Un dato se pide una vez (Felipe, «Llegó sin aviso»)

Felipe, al crear una prenda sin aviso: el costo y el precio «se piden la primera vez y más adelante lo vuelve a pedir: eso es un error». Y el
costo, además, se perdía: viajaba en memoria al cierre del envío (`onCostoEscrito`) y no a «Llevar al stock ahora», así que la prenda
entraba con costo 0. Ahora el costo escrito al crear se guarda en el borrador del envío (`lib/recepcion-cierre-borrador.ts`, en este
navegador) y llega a las dos puertas. **«Llevar al stock» es una ficha (cara 5A de `docs/maquetas/recibir-sin-aviso-2026-12/`)**: la foto
a la izquierda (se ve entera al tocarla, `FotoQueSeAgranda`), el costo y el precio a la derecha y un «Cambiar» chico que abre los campos ahí
mismo. Sin costo dice «Sin costo» en ámbar; si el precio no calza (bajo el costo, o pide revisar), los campos se abren solos. La hoja pasa a
`mediana`. En el mismo recorrido, la fila dice **«Crear o asociar»** (cara 2A) y lo que ya entró al stock tiene **su botón de etiquetas**
(`urlEtiquetasDeLaTanda`).

**Se rompe si** la prenda se crea en un aparato y se lleva al stock en otro: el costo no está en la base y la ficha dice «Sin costo». Guardarlo
en la base, antes de que exista la línea del envío, es un cambio de esquema que decide Felipe.

## Actualización 2026-12-07 (b) — «Siguiente» y volver, y la foto que se toma al contar (Felipe, segunda ronda de «Llegó sin aviso»)

**Los pasos esperan.** Felipe contó de una en una con «+» y el primer toque lo pasó a «Crear la prenda»: «no debe ser así. Tiene que haber botones
para pasar de etapa o regresar». El paso «Cuántas» se daba por hecho apenas había un número y la placa abría el siguiente sola. Ahora la persona dice
qué paso mira (`elegido`, `lib/recepcion-pasos-reglas.ts`). «¿Cuántas llegaron?» queda abierto mientras se cuenta y solo avanza con «Siguiente»; Enter y
«Llegaron las N» cuentan como «Siguiente». Crear, Tallas y Llevar siguen avanzando solos al hacerse (Felipe eligió que solo «Cuántas» espere). La flecha
redonda de volver (`<Volver>`, como todo paso a paso) va en todos los pasos, «con candado»: lo contado nunca baja de lo que ya entró al stock (el
`minimo` del Dial), y a «Crear» no se vuelve porque la prenda ya existe (cambiarla es «Es otra prenda»). `navegacionDelPaso` decide adónde va la flecha
y si va «Siguiente».

**La foto que se toma al contar** se ve en grande arriba de «Cómo es» al crear la prenda, se cambia y se le quita el fondo ahí mismo, queda guardada en
el aparato hasta crearla y sigue a la prenda creada en la lista. El detalle está en ADR-0737, «La foto que se toma al contar, de punta a punta».

## Actualización 2026-12-29 — El costo que falta sale a la vista, con lo que costó la última vez (Felipe, por la Blusa Anémona)

**Lo que pasaba.** Con la ficha del 2026-12-07, una prenda sin costo mostraba un chip «Sin costo» y su caja quedaba detrás de «Cambiar». En lo que
llega sin aviso el costo es opcional, así que eso no «pedía atención» y la ficha no se abría sola. Medido en producción (solo lectura): modelos que ya
existían y volvieron a entrar sin costo, 1 de 132 entre el 7-nov y el 8-dic y **75 de 108 desde el 8-dic**. Las 1.045 unidades sin costo de esas
semanas entraron todas por esta hoja, antes de cerrar el envío.

```
DECIDÍ:     (Felipe, «al lado, caja vacía») Sin costo, las cajas de costo y precio salen abiertas y la del costo, vacía. Al lado, lo que costó la última
            vez y «Costó igual», que lo escribe de un toque. Sigue siendo opcional: la guía lo pide como «sugerido» y no frena.
            Se dice la última COMPRA y no el costo de hoy, que es un promedio y puede ser un monto que nadie pagó (Pantalón Cayla Lino: se compró a
            S/ 28 y S/ 45, y su ficha dice hasta S/ 40.75). Sin ninguna compra registrada, «En su ficha cuesta S/ 20.00». En 0, nada.
            Lo comprado con factura se guarda sin IGV: se dice lo que se pagó (S/ 45.00, no S/ 38.14), porque es lo que la persona va a escribir.
DESCARTÉ:   (1) Traer el costo de antes ya escrito en la caja: una subida pasaría sin que nadie la mire, y es justo lo que se quiere saber en cada
            compra. (2) Hacerlo obligatorio con «No lo sé»: Felipe no lo eligió. (3) Una función nueva en la base: `fn_costo_de_la_prenda` (Historial ▸
            Costo) ya trae las compras con su fecha y su corrección, y la puede leer quien recibe.
SE ROMPE SI: `fn_costo_anterior_en_papel` cambia cómo suma el IGV: la hoja reconoce una compra con factura porque el costo de hoy en papel es justo lo
            guardado más el IGV (calza en los 5 modelos que hoy tienen ahí su última compra). Si deja de calzar, diría lo guardado sin IGV.
```

Lógica en `lib/costo-de-antes-reglas.ts` (con su prueba), lectura en `useUltimaCompra`, línea en `PrecioDePrenda` (`deAntes`). Si la base no responde, la
caja sale igual, sin referencia. La ayuda ya no promete que el costo «llega con la factura»: nada lo pone solo en lo que ya entró.

## Actualización 2026-12-29 (b) — Sin costo y sin precio de venta, la prenda no entra al stock (Felipe)

Reemplaza el «sigue siendo opcional» de la actualización de arriba. Felipe, sobre la maqueta de Recibir: «el costo debe ser ingresado manualmente
siempre y el precio de venta también, pero que muestre los últimos». Y a qué pasa si nadie sabe el costo: **«No entra al stock»**.

```
DECIDÍ:     Al volver a recibir una prenda, costo y precio salen vacíos, con lo último al lado: «La última vez costó S/ 45.00, el 3 de diciembre» con
            «Costó igual», y «Hoy se vende a S/ 129.90» con «Queda igual». Sin los dos no se lleva: cada caja dice «Falta el costo.» o «Falta el precio.».
            Un 0 no es un costo. Vale en las tres salidas de un envío al stock: «Llevar al stock», «Para después» y el cierre.
            Lo que ya se escribió PARA ESTA COMPRA no se pregunta dos veces y llega puesto: el costo de la orden, el escrito al crear la prenda, el de la
            tanda anterior del mismo envío y lo que había al volver de «Corregir».
            «Queda igual» es una marca, no un número: sirve también para tallas con precios distintos y para la bolsa de obsequio (S/ 0).
CON SALIDA: Un regalo que no venía en la guía entra a S/ 0, porque quien cierra dijo que es un regalo. Lo contado sin identificar no entra todavía, así
            que no pide costo. Una prenda dañada sí lo pide: se pagó igual.
AL CERRAR:  Se exige el costo de cada prenda que entra en ese momento; el precio de venta no se pregunta, se ve el de hoy (o el escrito) en su detalle.
            Desde el 8-dic entró 0 por el cierre (2.170 prendas, todas por «Llevar al stock»).
DESCARTÉ:   (1) Traer el último costo o precio ya escrito: Felipe pidió que se ponga a mano. (2) «No lo sé» como salida: Felipe eligió que no entre.
            (3) Exigirlo ya al contar: quien cuenta puede no saberlo; la puerta es el stock.
SE ROMPE SI: alguien llama a la base por fuera de estas pantallas: `llevar_al_stock_ahora`, `resolver_pendiente_envio` y `cerrar_conteo_envio` todavía
            aceptan un costo vacío en lo que llega sin aviso. El candado en la base es otra migración y la decide Felipe. (Resuelto: act. c, abajo.)
```

Nuevo producto ya cumplía: 446 prendas entraron por ahí desde el 8-dic y ninguna sin costo. `LlegoMercaderia.tsx` (motor viejo, `recibir_lote`) todavía
dice que el costo es opcional; en producción no se llega a esa pantalla y no se tocó. La regla vive en `lib/costo-y-precio-al-recibir.ts`, con su prueba.

De paso, al cerrar un envío con aviso, el costo de una prenda que no venía en la guía se quedaba con la primera cifra escrita para las demás de su
línea (se escribía 26 y las otras heredaban 2): ahora siguen lo que se termina de escribir.

## Actualización 2026-12-29 (c) — La base también lo exige (Felipe: «Candado en la base»)

Cierra el «SE ROMPE SI» de la actualización (b). Felipe pidió prepararlo y no tocar producción sin su sí.

```
DECIDÍ:     La pregunta va en la puerta única al stock de un envío (`fn_recepcion_entrar`), no en cada función que la usa: llevar una tanda, cerrar el
            envío y terminar lo que quedó para después pasan por ahí, y la próxima que se escriba también. Antes de escribir nada, mira cada prenda que
            entra: su costo mayor que S/ 0 y su precio de venta en esa tienda. Si falta, nombra la prenda: «Falta el costo de Chompa Alba y de 2 prendas
            más. Sin costo no entra al stock.» (`recepcion_falta_costo`, `recepcion_falta_precio`).
CON SALIDA: Las mismas de la pantalla: el regalo de fuera de la guía entra a S/ 0, y una bolsa se vende a S/ 0 (`fn_categoria_admite_precio_cero`). Un envío
            se sigue cerrando con lo que falta detallar o crear: su costo se pide cuando entra.
DE PASO:    El regalo al que le faltaban las tallas al cerrar pedía un costo mayor que S/ 0 en «Para después» y no había cómo meterlo. Ahora la hoja dice «Es un
            regalo: entra con costo S/ 0.00.» y solo pide el precio (`quedoComoRegalo`). En producción no hay ninguno todavía.
NO CUBRE:   Nuevo producto con mercadería (`crear_producto_con_llegada`) y `recibir_lote` (el Taller, los insumos) no pasan por esta puerta. Lo que ya entró sin
            costo se queda como está.
DESCARTÉ:   (1) Un candado en la tabla `despacho_recibidos`: tiene entradas de antes sin costo, y la fila sola no sabe decir que es un regalo.
            (2) Repetir la pregunta en las tres funciones: la cuarta se la olvidaría.
SE ROMPE SI: alguien cambia qué cuenta como «falta» en `lib/costo-y-precio-al-recibir.ts` y no en `fn_recepcion_lo_que_falta`, o al revés: la pantalla dejaría
            pasar lo que la base rechaza (se vería el motivo en la hoja, pero después de tocar el botón).
```

Migración `20261229232000`, en producción desde el 2026-12-29 (con el sí de Felipe), DESPUÉS de publicar la web de #2209: la de antes deja vacío lo que la base rechaza. Prueba:
`pnpm pruebas:sin-costo-ni-precio-no-entra` (17 casos; 11 fallan sin el candado). Medido en producción antes de pegarla (2026-12-29, solo lectura): ninguna
prenda activa quedaría frenada por su precio, y las 49 anotaciones «para después» de envíos cerrados pedirán su costo al terminarlas, como ya hace la pantalla.
