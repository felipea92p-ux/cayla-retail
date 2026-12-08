## 📦 Recibir mercadería: lo que Felipe anota usándola (2026-12-07) — rama `claude/modulo-recibir-mercaderia-c0e6df`

Felipe recorre `/recibir` en local como usuario, sobre todo **«Llegó sin aviso»**, y va anotando lo que hay que cambiar. Aquí se juntan
sus observaciones tal como las dijo; al terminar el recorrido se ordenan por importancia antes de tocar código.

**Criterio para todo el módulo (Felipe, 2026-12-07):** «todo lo que se escriba sea lo mínimo necesario a mostrar e importante». Es la regla
«Poco texto a la vista» (`.claude/rules/pantallas.md`, 2026-11-13), que ningún test vigila y por eso se coló aquí.

### Decisiones de Felipe antes de empezar (2026-12-07)

- **Llevar al stock (7):** la ficha muestra la foto, el costo y el precio que se escribieron al crear; un «Cambiar» chico los abre ahí mismo.
  Si el costo quedó vacío, dice «Sin costo».
- **Paso «Precio» (4):** quedan el precio sugerido y «Proponer precio» con IA; **se quitan** «Te quedan… (margen)» y la nota «No sale en la
  web hasta publicarla».
- **«Fotos y colores» (3, 5, 6):** el cambio va a **Recibir y a Catálogo ▸ Nuevo producto** (una sola pieza).
- **Maquetas antes de construir:** el bloque «Fotos y colores» (3, 5, 6), la ficha de «Llevar al stock» (7), el paso «Crear o asociar» (2),
  el paso «Precio» compacto (4) y la hoja «¿Esta prenda ya existe?» (2). Lo demás se construye directo.
- **Foto con IA (8):** quien recibe la puede usar **aunque no tenga el módulo Productos** (hoy `POST /api/fotos/catalogo` lo exige).
- **Imprimir etiquetas (9):** el botón va en la fila de lo que ya entró al stock y manda **esas** prendas («5 entraron» → 5 etiquetas).
- **Rótulo (10):** **uno por modelo**, antes de las etiquetas de esa prenda; el interruptor **arranca apagado y recuerda** lo último en cada aparato.

### Caras elegidas en la maqueta (Felipe 2026-12-07, `docs/maquetas/recibir-sin-aviso-2026-12/`)

- **1 Fotos y colores: B («Sin foto, abierta»)**, con dos cambios suyos: **elegir los colores se ve como hoy** (la carta de colores que ya
  existe, no una nueva), y **si no hay ninguna foto, solo está la carta** (sin la lista ni «Con foto» delante).
- **1b Agregar talla o color: A** (se abre debajo de la tabla, en la misma hoja).
- **2 Crear o asociar: A** (un botón «Crear o asociar» en la fila, que abre primero las parecidas).
- **3 ¿Ya existe?: A** (galería: tu foto junto al buscador y las prendas de a cuatro).
- **4 Precio: A** (dos cajas; bajo el precio, el sugerido y «Proponer precio»).
- **5 Llevar al stock: A** (ficha con foto a la izquierda, costo y precio a la derecha; la hoja pasa a `mediana`).

### Orden de trabajo (por importancia)

1. **7 + 4 — el costo se pierde y se pide dos veces.** Es dinero: una prenda entra al stock con costo 0 sin que nadie lo note.
2. **2 — la búsqueda por el nombre anotado esconde la prenda que ya existe.** Termina en prendas repetidas en el catálogo.
3. **8 — la foto del conteo se pierde** (y la IA para quien recibe).
4. **9 y 10 — imprimir las etiquetas de lo que entró, con su rótulo.**
5. **3, 5 y 6 — «Fotos y colores»**, después de que Felipe elija en la maqueta.
6. **1 — el texto de «Llegó sin aviso»**, y el criterio de texto mínimo en todo lo que se toque.

### Observaciones

- [x] **1. Hoja «¿Llegó algo sin aviso?»: demasiado texto que nadie lee** (`components/recepcion-conteo/LlegoSinAviso.tsx`). Hoy ~110 palabras
  a la vista. Propuesta, ~20:
  - Fuera la bajada de la hoja (27 palabras): el título ya lo dice.
  - Fuera el pie del interruptor «Casi siempre llega de varios…» (23): el estado lo dice el interruptor.
  - Fuera la nota del pie (37). Lo único útil («lo de otra sede se recibe en Traslados») pasa detrás del «?» del título.
  - «Todo listo: ábrelo y cuenta.» repite el botón «Empezar a contar»: se acorta o se quita si `PieGuia` lo permite.
  - Fuera, junto al botón «Sin aviso» de la pantalla, la línea «¿Llegó algo sin aviso? Ábrelo aquí.»: repite el botón.

- [x] **2. Paso «Crear la prenda» y hoja «¿Esta prenda ya existe?»: se ve mal, sobra texto y busca por el nombre anotado**
  - **Tarjeta del paso 2** (`components/recepcion-conteo/TarjetaDeTallas.tsx:105`): «Es una prenda nueva: créala» + «Con la prenda creada,
    repartes sus tallas y la llevas al stock. Así se vende hoy.» Felipe: «demasiado horrible» y texto innecesario. Debe decir **crear o
    asociar**, porque lo que se abre primero son las sugerencias de prendas que ya existen. (Mío: el relleno rosado se lee como error.)
  - **Hoja «¿Esta prenda ya existe?»** (`components/recepcion-conteo/YaExisteLaPrenda.tsx`): abre con el buscador lleno con el nombre que se
    anotó al contar («Chaleco xd») y dice «No hay chalecos de Mia Rose que digan…». Felipe: **no se autocompleta por el nombre**; abre
    mostrando las prendas de esa categoría y marca, y el nombre se busca solo si la persona lo escribe. Porque al contar se puede poner
    cualquier nombre y después la prenda ya no se encuentra.
  - (Mío) En la misma hoja: «Chaleco xd · Mia Rose · Chalecos · 5 prendas» separa con «·» (regla ADR-0716); «Tu foto. Compárala con las de
    abajo.» sobra; «Crearla como nueva» y «No está, crearla como nueva» son dos botones para lo mismo.

- [x] **3. Crear la prenda ▸ «Fotos y colores»: «Elegir sin foto» escondido y abre otra hoja**
  (`components/alta-producto/FotosYColores.tsx:451` y `:713`, dentro de `components/recepcion-envio/HojaPrenda.tsx`)
  - Felipe: casi nunca eligen con foto, así que **«sin foto» tiene que verse tanto como la foto** (hoy es un enlace chico bajo la tarjeta).
  - Al tocarlo **abre otra hoja encima** (la carta de colores) y eso confunde demasiado: debe **cambiar solo la parte de las imágenes,
    dentro de la misma hoja**.
  - (Mío) `FotosYColores` es la misma pieza de Catálogo ▸ Nuevo producto: cambiarla aquí la cambia allá. Decidir si va en las dos.

- [x] **4. Crear la prenda ▸ paso «Precio»: espacio mal usado, y el costo y el precio se piden más de una vez**
  - Felipe: **optimizar el espacio** del paso (cabecera con frase, «¿Cuánto cuesta?», pies bajo cada campo, «Sugerido» suelto a la
    derecha, «Te quedan S/ 15.42 · 61 %», «Proponer precio» + «Nunca baja de tu objetivo», nota «No sale en la web…», «Todo listo…»).
  - Felipe: **es la primera vez que lo pide y más adelante lo vuelve a pedir: eso es un error.** Un dato se pide una sola vez.
  - (Mío, por confirmar cuando Felipe llegue ahí) el código lo respalda: «Llevar al stock ahora» (`LlevarAlStock.tsx:37-44`) vuelve a pedir
    costo y deja cambiar el precio de venta; el cierre del envío (`CerrarEnvio.tsx`) también trabaja costos; y `PreciosDeVenta.tsx` los
    pide para lo identificado en «Para después». Hay que trazar el camino completo de «sin aviso» y dejar **un solo lugar** para cada dato.

- [x] **5. «Tallas y colores» (repartir) ▸ «Agregar talla o color»: otra hoja encima, colores sin su foto y mucho texto**
  (`components/recepcion-conteo/TallasDeLaPlaca.tsx`, `components/recepcion-envio/HojaPrenda.tsx`, `components/alta-producto/FotosYColores.tsx:664`)
  - Felipe: igual que la 3, **«Elegir sin foto» no cambia de hoja**: se queda en la misma.
  - Felipe: **los colores que la prenda ya tiene salen como tarjetitas sin foto** («Arena con gris piedra, marrón y negro» partido en cinco
    líneas, «Ya la tiene», «Cambiar»), y **no se ve la foto que se subió antes**, aunque el bloque se llama «Fotos y colores».
  - Felipe: **optimizar espacio y texto.** La línea del final basta con **«Elige una talla o color»** (hoy: «Elige una talla o un color que la
    prenda todavía no tenga.»). Sobran también la bajada («Marca las tallas y los colores que llegaron: la tabla muestra justo esos. Lo que la
    prenda todavía no tiene se crea aquí.»), «Las que tiene y las que llegaron» y «Listo: la tabla va a mostrar lo que marcaste.».
  - (Mío) La hoja de repartir también carga texto: «Reparte las 5 que contaste: cuántas llegaron de cada talla y color. Se guarda solo cuando
    cuadra.» y «0 de 5 · Reparte las 5» dicen lo mismo dos veces. Y la tabla no cabe: sale una barra de desplazamiento horizontal con solo
    3 tallas. «Agregar talla o color» abre una hoja sobre otra hoja.

- [x] **6. «Fotos y colores»: las tarjetas se acomodan horrible** (`components/alta-producto/FotosYColores.tsx`)
  - Felipe: hoy es una grilla con tarjetas de alto distinto (las sin foto, chicas; las con foto, enormes; «Otra foto» del tamaño de una
    foto). **Una debajo de otra (lista vertical)**, con la **foto chica** (miniatura) que **se ve completa al tocarla**.
  - (Mío) En la tarjeta sin foto, la «×» y el globito «Otra foto» tapan el nombre del color. Es la misma pieza de Nuevo producto (ver la 3).
  - **Felipe: se hacen maquetas para evaluar cómo se ve mejor** antes de construirlo. Van juntas con la 3 y la 5 (sin foto en la misma hoja,
    colores con su foto): es el mismo bloque.

- [x] **7. «Llevar … al stock»: vuelve a pedir costo y precio, y el costo de la creación se perdió** (`components/recepcion-conteo/LlevarAlStock.tsx`)
  - Confirma la 4: después de crear la prenda con costo S/ 10 y precio S/ 30, la hoja trae el precio pero **el costo vacío (S/ 0.00)**.
  - **Causa (verificada en el código y en la base local):** el costo que se escribe al crear NO va a la base (`HojaPrenda.tsx:208-209`, la
    prenda nace con el de la línea, y sin aviso no hay línea: `variantes.costo` = 0.00 en las 4 variantes de «Chaleco Camelia»). Se guarda
    en memoria con `onCostoEscrito` (`HojaPrenda.tsx:476-477`) **solo para que el cierre del envío lo traiga puesto**, y «Llevar al stock
    ahora» —el botón principal desde ADR-0645— no lo recibe. El dato viaja a una puerta y no a la otra.
  - Felipe: en vez de volver a pedirlos, **mostrar la ficha: la foto (que se agranda al tocarla) y, a la derecha, el costo y el precio**,
    con lo que se escribió al crear.
  - (Mío) Texto de sobra: «Entran al almacén de Tienda Lima ahora. El envío sigue abierto: lo demás se sigue contando.», «Si no sabes el
    costo, déjalo vacío: llega con la factura.», «Todo listo.»; la lista separa con «·» («Frambuesa · S»).

- [x] **8. La foto que se tomó al contar se pierde al crear la prenda** (`YaExisteLaPrenda.tsx:160` la muestra como «Tu foto»; `HojaPrenda.tsx`)
  - Felipe: la foto tomada al inicio, antes de crear la prenda, **no pasa a la prenda nueva**: hay que volver a tomarla y se pierde el tiempo.
  - Debe pasar sola a la prenda y **dejar elegir si se pasa por la IA** (quitar el fondo, como en Catálogo ▸ Editar producto: foto de catálogo
    con IA, ADR-0659, `POST /api/fotos/catalogo`; sin `OPENAI_API_KEY` la opción no se dibuja).

- [x] **9. «Lo que llegó»: imprimir las etiquetas solo de lo que ya entró al stock**
  - Felipe: dentro de la fila del modelo («Chaleco Camelia · 5 entraron · En stock») debe haber **un botón para imprimir las etiquetas de
    esas prendas**, y solo de esas. Hoy solo se imprime en el momento, con «Llevar e imprimir»; después no hay cómo.
  - (Mío) Ya existe la dirección que arma esas etiquetas (`urlEtiquetasDeLaTanda`, `lib/recepcion-salida-reglas.ts`) y `<BotonImprimir>`
    («Imprimir etiquetas»): es poner el botón, no construir el cálculo.

- [x] **10. Etiquetas de precio: imprimir también el rótulo con el nombre, todo de una vez** (`app/(app)/etiquetas-de-precio/page.tsx`)
  - Felipe: en el módulo de etiquetas, **una opción para sumar el rótulo con el nombre de la prenda** y que salga **todo junto, en una sola
    impresión**. Es **un interruptor (`<Interruptor>`) que dice «Imprimir rótulo de la prenda»**, sin línea debajo.
  - (Mío) El rótulo ya existe como pantalla aparte: Rótulos de anaquel (`/rotulos`, ADR-0366, `components/ImprimirRotulos.tsx`,
    `lib/rotulos-reglas.ts`), y sale en el **mismo papel** que la etiqueta de precio (62 × 40,1 mm en la Brother). Juntarlos en una tanda es
    viable sin cambiar de papel. Toca otro módulo (Etiquetas y Rótulos), no solo Recibir: el que entra desde Recibir (la 9) lo hereda.

### Lo que queda (2026-12-07, al cerrar; con los números que Felipe usa para elegir)

Ya se corrieron `/milimetro`, `/formidable`, `/chaos`, `tema:auditar` y `guias:recorrer`, y los arreglos por regla están hechos y verificados.
El antes y el después de cada punto se le explicó a Felipe en el chat. Orden recomendado: primero 1, 4, 2, 3 y 6; después el 12.

**De pantalla**
1. **El costo se pierde sin aviso** (`/chaos` #1, gravedad 2, dinero). Si en «Crear la prenda» se escribe el costo como «-5», «S/ 25» o
   «1,299.50», se tira en silencio: `HojaPrenda.tsx:508-509` solo pasa un número mayor que 0. El precio sí avisa. El arreglo es que el
   costo avise bajo su campo, como el precio. **Espera el OK de Felipe.**
2. **«Seguir» sin tallas no dice qué falta** (`/chaos` #2, gravedad 4).
3. **Al abrir «Crear la prenda», el foco cae en el paso de tallas** y no en el primer campo (`/chaos` #3, gravedad 4).
4. **La galería salta** (Formidable, cambio 1). Al llegar las prendas parecidas, «Crear como nueva» baja unos 300 px: el clic se pierde, o se
   crea la prenda sin haber visto la que ya existía.
5. **Palabras que no se entendieron** (Formidable, cambio 2):
   - «Re stock» en una prenda creada en este mismo envío.
   - El aviso del proveedor, de 24 palabras.
   - «+ acompañante»: la palabra nueva la elige Felipe, y también cambia en Nuevo producto.
6. **Lo normal no se escribe** (Formidable, cambio 3):
   - «Sin costo» en ámbar a quien no ve el dinero.
   - «Pedir otra vez a la IA» cuando la IA está apagada.
   Cambia cómo se muestra el costo: **espera el OK de Felipe.**
7. **F3: el título de «Crear la prenda» se corta arriba al cambiar de paso.** Parece de antes de esta rama. La pieza es de Nuevo producto.
8. **F4: el texto del buscador de colores no cabe en la hoja mediana.** La pieza es de Nuevo producto.
9. **24 textos en café en `app/estilos/vidrio/recibir-mesa.css`.** ADR-0694 pide pasarlos a `--color-secundario` al tocar el archivo, pero
   eso oscurece el texto de todo Recibir, Contar incluido: Felipe lo ve antes.
10. **Letra a 13 px:**
    - `.rc-stock-pie` («Entró el … Corregir N»), solo de Recibir.
    - `TABLA.pie` (`components/ui/Tabla.tsx`) va aparte: es el pie de todas las tablas y un cambio ahí se mira en Dynamic.
11. **Los «·» de Recibir:**
    - «Camisas y Blusas · Sin marca», en la placa.
    - «3 entraron · 1 talla».
    - «Repartidas 1 de 2 · falta 1».
    - «Sin elegir: El nombre · puedes seguir así», en `PieGuia`: este sale en toda la guía de foco.

**Decide Felipe (cambian la base de producción)**
12. **El costo escrito al crear vive en el aparato** (`localStorage`), no en la base. En otro aparato llega vacío y la ficha dice «Sin costo».
    Se puede guardar en el envío, en `despacho_conteos.costos_prendas`, que «Llevar al stock» ya lee primero, pero eso cambia una función de la
    base. Es el arreglo de fondo del 1.
13. **Guardar fotos a quien solo recibe.** Quien ve Recibir ya puede usar la IA para la foto, pero guardarla sigue pidiendo
    `fn_puede_editar_catalogo` (líder, o un rol con Productos o Atributos). Abrirlo cambia la política de `producto_fotos` en producción.

**Pueden esperar**
14. **La foto del conteo se pierde al recargar** la página: vive en la pantalla del envío y no se sube hasta crear la prenda.
15. **«Llevar al stock», modo «Cambiar»:**
    - Una vez abierta, la ficha no vuelve a cerrarse: no hay «Listo».
    - La línea del margen sigue separando con «·» (`LineaMargen`, de `components/ui`, compartida con Dynamic). Felipe solo decidió quitarla
      en el paso Precio.

**Ya en marcha:** INV-03 (`venta_descuenta_lo_que_vendio`) salió ciega en la autoprueba del detector de `/chaos`. Lo arregla el PR #2117 (rama
`claude/eloquent-roentgen-a95b18`). Ese PR dejó una pregunta de stock para Felipe: si «regularizar» debe rechazar una línea que ya descontó su
prenda.

### Segunda ronda: Felipe prueba antes de arreglar (2026-12-07, tarde)

- [x] **16. Contar de a una con «+»: el primer clic pasa al paso siguiente.** Hecho: «Cuántas» espera «Siguiente» (Enter y «Llegaron las N» también), la flecha vuelve con candado (ADR-0699 act. b).
  - Felipe agregó una prenda sin aviso y tocó «+» para contar de una en una. Con un solo clic pasó al paso siguiente («Crear la prenda»).
    Sus palabras: «No debe ser así. Tiene que haber botones para pasar de etapa o regresar.»
  - **Causa (código):** el paso «¿Cuántas llegaron?» se da por hecho apenas hay un número (`hayConteo` en
    `lib/recepcion-pasos-reglas.ts:51`), y la placa siempre abre el primer paso que no está hecho (`ContarEnvio.tsx:853-856`). «Cambiar»
    reabre el número solo mientras lo contado no cambie, así que el siguiente «+» lo vuelve a cerrar.
  - Viene de main (ADR-0699, forma A, 2026-11-24), no de esta rama.
  - (Mío) El ERP ya tiene la pieza para esto. En Contar de Recibir, «Anterior» va junto a «Listo, siguiente» (ADR-0604). En los demás paso a
    paso, la flecha redonda `<Volver>` va junto a «Siguiente» (`unificar.md`, «Anterior y siguiente de un paso a paso»).
  - **Dudas para el final:**
    - ¿Todos los pasos esperan su «Siguiente», o solo «¿Cuántas llegaron?»?
    - En un envío con aviso, ¿«Llegaron las N» pasa sola de paso o también espera?
    - ¿Enter en el número cuenta como «Siguiente»?
    - ¿Qué hace «Anterior» cuando algo ya entró al stock? Hoy lo contado no puede bajar de eso.

- [x] **17. La foto que se subió al contar no se ve después de crear la prenda.** Hecho: la foto grande en «Cómo es», en el aparato hasta crear, sigue a la prenda creada, y «Ya en stock» con su foto (ADR-0737).
  - Felipe subió la foto en la tarjeta del modelo, creó la prenda y la llevó al stock. La fila quedó con el ícono de chompa sobre su color, sin
    la foto. Sus palabras: «Si yo subí la imagen a una prenda antes de crearla, al momento de crearla esa imagen se pierde, debería poder
    visualizarse si esa imagen es la que se desea para la prenda, cambiar la imagen y ahí mismo si ya se desea aplicar la IA para acomodar la
    imagen.»
  - **La foto no se perdió: se guardó.** En la base local, «515615» (creada hoy a las 16:34) tiene su foto principal, de color Nude
    (`producto_fotos`, `es_principal = true`).
  - **Causa (código), en dos partes:**
    1. **Ya en el stock, la fila nunca dibuja la foto.** `FilaYaEnStock` pasa siempre `fotoUrl={null}`
       (`components/recepcion-conteo/CategoriasAcordeon.tsx:185`). Viene de main (2026-11-07, `d3ceee99d9`), no de esta rama.
    2. **Al crear la prenda, la foto queda escondida en el paso 2.** Solo se ve en «Tallas y colores» ▸ «Fotos y colores», como una fila chica
       con su color (`HojaPrenda.tsx:839-842`); en «Cómo es» y en el precio no aparece. Ahí se puede quitar, pero no cambiar por otra en el
       mismo lugar. La IA es un interruptor para todas las fotos (`InterruptorCatalogoIA`, `HojaPrenda.tsx:632-636`), no un botón de esa foto,
       y en local ni aparece porque no hay `OPENAI_API_KEY`.
  - Lo que pide: al crear la prenda, ver la foto para confirmar que es la que quiere, cambiarla ahí mismo y, ahí mismo, pasarla por la IA.
  - (Mío) La tarjeta del modelo ya tiene «Cambiar foto» y el interruptor «sin fondo» de la IA (`PlacaDelModelo.tsx:417` y `:438-442`): se pueden
    reusar en «Crear la prenda» en vez de dibujar otra pieza.
  - La #8 de la primera ronda («la foto del conteo pasa a la prenda») sí funciona: la foto pasa y se guarda. Lo que falta es verla.
  - **Dudas para el final:**
    - ¿Dónde quieres ver la foto al crear la prenda: arriba de la hoja en los tres pasos, o solo en el primero?
    - Si la cambias ahí, ¿cambia también la de la tarjeta del modelo?
    - ¿La fila «Ya en stock» debe mostrar la foto de la prenda, también en las que ya existían?
    - La IA cobra por foto: ¿se aplica solo cuando la pides, o arranca encendida?

### Ronda de arreglos (2026-12-07, noche): qué se hizo y qué queda

Hecho y probado en local (bitácora del mismo día): 1 y 12 (el costo, en el envío: `anotar_costo_al_recibir`), 2, 3 (foco), 4 (galería), 5 («Reposición»,
el aviso del proveedor, «+ Mezclar con…»), 6, 7 (F3), 8 (F4), 9 (24 textos a `--color-secundario`), 10 (`.rc-stock-pie` y `TABLA.pie` a 14 px),
11 (los «·» elegidos), 13 (las fotos al recibir: `anotar_fotos_al_recibir`), 14 (la foto en el aparato), 15, 16 y 17.

Queda abierto:
- [x] **Pegar en producción** `20261207224000_recibir_costo_al_crear_la_prenda.sql` y `20261207225000_recibir_fotos_al_crear_la_prenda.sql`: pegadas
  el 2026-12-08 con el OK de Felipe, verificadas por md5 y con el diccionario refrescado (ADR-0737, «Producción»).
- [ ] Ya con las dos en producción: cuando esta rama esté publicada, quitar los respaldos de «la función no existe» (`esFuncionAusente`): el `insert` directo a `producto_fotos` en
  `HojaPrenda.subirFotos`, el `GET` de `app/api/fotos/catalogo/route.ts` que vuelve a `fn_puede_editar_catalogo` y el costo que queda en el aparato.
- [ ] El cierre del envío (`CerrarEnvio.tsx`) dice «Reposición» también en lo creado en este envío: no sabe qué prendas nacieron aquí
  (`usePrendasCreadas` vive en Contar).
- [ ] Los demás «·» de Recibir: la cabecera de cada categoría («13 contadas · 5 modelos · 2 ya entraron», `resumenDeCategoria`), «Dijeron 8 · Contaste
  10 · Sobran 2», `CerrarEnvio`, `EnvioCerrado`, `DetalleDelModelo`, `ObservacionesDeLinea` y `CorregirCategoriaModelo`. Sumar Recibir a la lista de
  `lib/sin-punto-medio.test.ts` lo aprueba Felipe.
- [ ] `<Interruptor>` apagado no llega a 3:1 contra la hoja (1,11:1, sin borde): es la pieza decidida, va a `/unificar` para todo el ERP.
- [ ] La galería de «¿Esta prenda ya existe?» reserva una fila de cuatro tarjetas: con dos filas o más de resultados la hoja igual crece (el botón ya
  está apagado mientras se mueve, así que el clic no se pierde).
- [ ] Con «Sí, es esta» (asociar a una prenda que ya existe), la foto tomada al contar no se suma a esa prenda.
