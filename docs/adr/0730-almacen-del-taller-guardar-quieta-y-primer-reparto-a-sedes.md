# ADR-0730 — El almacén del Taller: guardar lo terminado, avisar lo quieto y proponer el primer reparto a las sedes

- **Fecha:** 2026-12-02 · **Estado:** **decisiones de Felipe aceptadas (20 preguntas, 2026-12-02). Pasos 1, 2 y 3 construidos el 2026-12-03 (solo web, sin
  migraciones; pruebas verdes y vistos en local); la OP-7 se corrigió en producción desde la pantalla el mismo día. Los pasos 4 a 6, sin construir.** Cada paso se construye y se verifica por separado; los que cambian la base en
  producción esperan su OK aparte (CLAUDE.md, «Reglas de ejecución»).
- **Número reservado (ADR-0381):** ADR-0730 (`pnpm reservar adr`, rama `claude/taller-workflow-management-ac6f99`).
- **Investigación:** `docs/investigacion/2026-12-02-taller-produccion-y-almacen/` (`00-flujo-actual.md` y `reports/Producción y almacén del taller.md`).
- **Cambia:** el nombre del botón «Pasar al stock» (ADR-0400, ADR-0708). **Reabre:** P-34 y P-35 (la tienda destino deja de ser un dato sin consecuencia
  en las reposiciones). **Complementa:** ADR-0551 (las tres etapas de una prenda), ADR-0141 (la forma de una reserva), ADR-0547 (el Taller como mayorista,
  que sigue propuesto y no se toca), ADR-0377 (familias fuera de los motores).

## El problema, medido en producción (solo lectura, 2026-12-02)

1. **139 prendas de 3 modelos nuevos llevan 27 días en el almacén del Taller sin salir.** El motor de reposición (`repartirFalta`,
   `apps/web/lib/produccion-decision-reglas.ts:129-134`) devuelve 0 sin ritmo de venta, y un modelo nuevo no lo tiene. La etapa `terminada` lo esconde de
   Vender y del Catálogo: ninguna sede lo ve ni lo pide.
2. **La OP-6 (156 prendas) tiene todos sus pasos hechos desde el 17-nov y nadie pulsó «Pasar al stock».** Esas prendas existen y no figuran en ningún
   inventario. Felipe leía «Pasar al stock» como «mandar a una sede»; el botón en realidad las guarda en el almacén del Taller.
3. **La OP-5 lleva 33 días sin avance y la OP-7, 28.** La lista de Órdenes ya las marca («N días sin moverse», desde 4 días, `DIAS_SIN_MOVERSE`,
   ADR-0400) y pone la OP-6 en el tramo «Listas para el stock». El aviso existía; lo que no funcionó fue el nombre del botón (punto 2).
4. **Ninguna orden tiene fecha de entrega ni tienda destino**, aunque las casillas existen desde el 5-nov.
5. **El Ploteo no se marca nunca** y la OP-7 tiene «ojal_y_boton», gemelo de «ojales_botones».

Las cifras envejecen: se vuelven a medir antes de construir cada paso.

## Las decisiones (Felipe, 2026-12-02)

**Órdenes y pasos**

1. **Una orden sin ningún avance en 7 días pide atención.** Felipe eligió 7 sin saber que la regla ya existía con 4 (`DIAS_SIN_MOVERSE`, ADR-0400);
   al saberlo, confirmó el 2026-12-03: «Súbela a 7». Cambia ADR-0400 («Pantallas», punto 1).
2. **«Pasar al stock» se llama «Guardar en el almacén del Taller»** y se ofrece en el momento en que alguien del Taller marca el último paso. Lo puede hacer
   el Taller, sin un líder. Guardar no es repartir: la prenda queda en el almacén del Taller hasta que se decide su sede.
3. **«Ojal y botón» y «Ojales y botones» son el mismo proceso.** Se unifican, y el alta de un proceso nuevo dice cuál ya existe (ADR-0576).
4. **El Ploteo no está claro** («tal vez a veces no se hace, o se olvidaron de marcarlo»): no frena la orden y se confirma con el Taller.

**Fecha y destino**

5. **La fecha de entrega la propone el sistema** (la apertura más lo que tarda de verdad el Taller; hoy, 8 a 9 días en las tres órdenes cerradas) y se
   puede cambiar.
6. **La fecha de entrega es «terminada y guardada en el almacén del Taller»**, no «llega a la tienda»: mide solo al Taller.
7. **El destino depende del motivo de la orden:** una reposición sabe a qué sede va desde que se abre; un modelo nuevo se reparte al terminar.

**El primer reparto de un modelo nuevo**

8. **El sistema propone y Felipe aprueba** a qué sede va lo del almacén del Taller y cuánto.
9. **La primera tanda va a Trujillo y Arequipa a la vez.** En los últimos 30 días vendieron el 69 % y el 29 % de las prendas; Lima, el 2 %.
10. **La cantidad por sede sigue a lo que vende cada sede**, con al menos 1 por talla y color.
11. **Se queda alrededor de un 30 % en el almacén del Taller** como reserva.
12. **La reserva repone a la sede que se queda sin tallas, y a los 21 días el sistema pregunta qué hacer con lo que queda.**
13. **Lo que vende cada sede se mide por la categoría del modelo** (blusas, chalecos…), y Felipe puede elegir otro modelo como referencia.
14. **Lima recibe un modelo nuevo si sobra reserva** después de reponer a Trujillo y Arequipa.

**El almacén del Taller**

15. **Hoy las prendas se quedan en el Taller por falta de espacio en la tienda o porque nadie decidió.** Ninguna espera un lanzamiento ni una venta al por mayor.
16. **En las sedes no hay encargadas que aprueben:** todas las colaboradoras usan las terminales con los mismos permisos. El espacio en tienda lo pesa
    Felipe al aprobar el reparto (decisión 8); no hay tope de prendas por sede por ahora.

**Venta al por mayor**

17. **Sin fecha.** Primero se ordena el reparto a las sedes propias.
18. **Las sedes propias ganan:** al mayorista solo se le ofrece lo que sobra de la reserva.
19. **Si el Taller está declarado como establecimiento anexo en el RUC, lo ve Felipe con el contador.** Hoy no tiene datos fiscales en el sistema
    (`ubicacion_datos_fiscales`: solo Trujillo).

## El orden de construcción

Cada paso es un corte vertical que se prueba en el navegador con datos de prueba antes del siguiente.

| Paso | Qué hace | Toca | Se detiene a confirmar |
|---|---|---|---|
| 1 ✅ | «Pasar al stock» se llama «Guardar en el almacén del Taller» (botón, hoja `PasarAlStockModal`, tramo «Listas para el stock» → «Listas para guardar», guía) y se ofrece al marcar el último paso; `DIAS_SIN_MOVERSE` pasa a 7 | web (`orden-pagina-reglas.ts`, `ordenes-lista-reglas.ts`, `AccionesDeLaOrden.tsx`, guías y huellas) | no: solo web, sin cambiar qué se puede hacer |
| 2 ✅ | Fecha de entrega propuesta al abrir y «Atrasada» cuando se pasa | web; la fecha ya es columna de `producciones` | no |
| 3 ✅ | Ploteo que no frena; un solo «Ojales y botones» (después de Costura); «Existe también» al crear un proceso | web; la OP-7 se corrige desde su pantalla, sin migración | sí: corregir la OP-7 y apagar «Ojal y botón» escribe en producción |
| 4 | Primer reparto: una regla nueva en `apps/web/lib/`, aparte de `repartirFalta` (que no cambia), para modelos en etapa `terminada` sin ventas; propone por sede y talla con las decisiones 9 a 14, y Felipe aprueba creando el traslado | web; pregunta a `fn_categoria_entra_a_motores` | no: propone, no mueve stock solo |
| 5 | La reserva del almacén del Taller con dueño y fecha, que se suelta para reponer y avisa a los 21 días | base (la forma de ADR-0141) | **sí**: cambio de esquema en producción |
| 6 | Venta al por mayor | base, Lucode, guía de remisión | **sí**: dinero real y comprobante con validez legal; antes, el RUC del Taller |

## El paso 1, como quedó (2026-12-03)

- **El nombre es uno:** `TEXTO_GUARDAR_EN_EL_ALMACEN` (`apps/web/lib/orden-pagina-reglas.ts`). La hoja pregunta «¿Guardamos las prendas en el almacén
  del Taller?», su botón dice «Guardar N en el almacén» y su frase dice «sin ir todavía a ninguna sede». El chip de la orden pasa de «Lista para
  pasar al stock» a «Lista para guardar» y de «Pasó al stock» a «Guardada en el Taller»; el tramo de la lista, a «Listas para guardar»; el aviso de
  éxito, a «N prendas de X quedaron guardadas en el almacén del Taller», con «Quedan en el Taller hasta que decidas a qué sede van».
- **Se ofrece donde se terminó el último paso:** el botón y sus hojas viven en una sola pieza, `components/orden-pagina/GuardarEnElAlmacen.tsx`, que usan
  la cabecera (`AccionesDeLaOrden`) y el paso abierto de la ruta (`RutaViva`, con «Todos los pasos están hechos.»). Cuándo sale en el paso lo decide
  `ofreceGuardarEnElPaso`: el último paso, con todas las fases que cuentan terminadas y para quien puede operar la orden; es el mismo momento de `queSigue`.
- **La base no cambió:** `cerrar_produccion` sigue diciendo «No puedes pasar al stock % de %» si rechaza; la web lo dice como «No puedes guardar…» y lo
  frena antes de mandar. Se alinea cuando una migración toque esa función.
- **Lo que «stock» sigue nombrando:** la muestra «no entra al stock» y la reversión «saca del stock»: ahí «stock» es el inventario, no una sede.

## Los pasos 2 y 3, como quedaron (2026-12-03)

- **La fecha de entrega llega propuesta** (`lib/orden-entrega-reglas.ts`). Lo que tarda el Taller es la mediana, de la apertura al guardado, de las últimas 10
  órdenes para vender que se guardaron con su stock; quedan fuera las muestras, las «de antes» (`ya_estaba`) y las abiertas y guardadas el mismo día (un
  registro de algo ya hecho). Mediana y no promedio: con pocas órdenes, una olvidada (la OP-6, 15 días sin guardar) arrastraría la promesa. En producción
  da 9 días (OP-2, OP-3 y OP-4); sin ninguna orden para medir, 10, dicho como «Estimado». `NuevaOrdenProduccionForm` llena «Fecha de entrega» con hoy más
  eso, solo en una orden para vender; se puede cambiar, no quitar. Un borrador que no la tocó la vuelve a calcular el día que se retoma. La lista la mide con
  las órdenes que ya trae: sin lectura nueva. «Atrasada» ya existía (`orden-pagina-reglas.ts`, `ordenes-lista-reglas.ts`) y no cambió.
- **El Ploteo ya no frenaba en la base** (20261019192000: una fase que se marca no entra a la cadena, deja de ser «actual» apenas empieza un paso posterior y
  `cerrar_produccion` no la mira). Frenaba en la pantalla: con todo hecho menos el Ploteo, la ruta abría el Ploteo «Por hacer» y escondía «Guardar en el
  almacén del Taller» del último paso (la forma de la OP-6). Ahora `faseAbiertaDeLaRuta` no abre sola una fase que se marca, y `hitoQuedoAtras` hace que
  la ruta diga «Sin marcar» y «No frena la orden. Márcalo si se hizo»; se puede seguir marcando. La cabecera dice «los pasos terminaron».
- **«Existe también» al crear un proceso** (ADR-0576, vocablo `proceso`): en el catálogo (`ProcesoModal`) y en «Otro proceso…» (`AgregarPasoModal`), lo que
  ya existe y se parece frena el alta hasta que se elige el que existe o se contesta «es otro». Escribir «Ojal y botón» muestra «Ojales y botones».
- **Los ojales van después de coser** (Felipe, 2026-12-03: «Después de coser»). El del catálogo, «Ojales y botones» (secuencia 35, después de Costura), está
  bien puesto; el que sobra es «Ojal y botón» (secuencia 17, antes de Costura), que solo usa la OP-7.
- **La OP-7 se corrige sin migración**, con lo que ya existe y deja historia: en su página, quitar el paso «Ojal y botón» y agregar «Ojales y botones»; en
  Proveedores ▸ Servicios y tarifas, apagar «Ojal y botón» (apagar no borra: el proceso queda, sin ofrecerse en órdenes nuevas). Quitar un paso
  (`quitar_paso_orden`, ADR-0551) borra la fila de esa fase solo si no tiene nada anotado (ni avance, ni salida, ni vuelta, ni marca) y deja la Actividad
  `produccion_paso_quitado` con quién y cuándo; el de la OP-7 no tenía nada. **Hecho el 2026-12-03** con el OK de Felipe: la OP-7 va Ploteo, Corte,
  Habilitado, Costura, Ojales y botones, Planchado, y «Ojal y botón» quedó apagado, sin ninguna orden que lo use.

## Lo que no cambia

- `repartirFalta` sigue siendo la reposición de lo que ya se vende.
- `cerrar_produccion` no cambia de firma ni de efecto: guardar en el almacén del Taller sigue escribiendo la `entrada` con motivo `produccion` en la
  ubicación Taller. Cambia el nombre y el momento en que se ofrece.
- La etapa `terminada` sigue escondiendo lo nuevo de Vender hasta que llega a una sede.
- Traslados sigue siendo la única forma de mover prendas del Taller a una sede: el reparto propone el traslado, no lo reemplaza.

## Se rompe si

- El botón se renombra y la guía de Producción no se pone al día en el mismo PR (`lib/guias.test.ts`).
- La regla del primer reparto suma más prendas de las que hay en el almacén del Taller, o deja una sede con una curva de tallas incompleta: su prueba exige
  que la propuesta sume exactamente lo que hay entre sedes y reserva.
- Se propone un traslado a una sede sin datos de venta de esa categoría: la regla cae al reparto 69/29 de la sede, nunca a cero.
