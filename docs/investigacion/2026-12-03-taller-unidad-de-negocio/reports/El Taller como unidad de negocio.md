# El Taller ya vende, pero sin ingreso

*Corregido el 2026-12-03.* La primera versión partía de una premisa equivocada, tomada de P-01 y D-31: que el Taller no fija el precio, no elige qué fabricar, no compra sus insumos ni define su plantilla. Felipe aclaró que hace las cuatro cosas, y el informe se rehízo sobre eso.

El Taller de CAYLA es un **centro de utilidad de verdad**: decide qué fabricar, a qué precio entrega, qué insumos compra y con cuánta gente trabaja, que son justo las decisiones que definen a un centro de utilidad. Y **ya le vende a las tiendas**: el 1, 6 y 14 de noviembre las sedes recibieron 299 prendas del proveedor «CAYLA SAC» por Recibir mercadería, y el precio del Taller se volvió el costo de cada prenda. Falta la otra mitad: la fila del Taller no registra ese ingreso, así que el ERP le muestra solo pérdida (−S/ 7,691.14 en noviembre, sin los S/ 2,100 de alquiler) y **el consolidado cuenta dos veces la mano de obra y los gastos del Taller**, una como gasto del Taller y otra dentro del costo de ventas de la tienda: en noviembre, entre S/ 2,600 y 5,300 de los S/ 7,725 de costo de esas prendas **[supuesto]**. Además, la misma prenda entra por dos puertas: Producción la guarda a costo de material y Recibir la trae al precio del Taller, sin orden, y las dos escriben en un solo `variantes.costo`. La propuesta: ingreso del Taller cuando la sede recibe, a un precio fijado por modelo antes de coser y con tope en lo que cobra un confeccionista de afuera; una sola puerta (orden → traslado con precio y costo real); y una línea que quite del consolidado el margen del Taller aún en tiendas, porque los libros (NIC 2, art. 20 de la LIR) piden costo real. A sus precios de hoy, el Taller cubre sus costos con unas 620 a 700 prendas al mes **[supuesto]**; en octubre y noviembre hizo, como mucho, unas 325 al mes. La primera pregunta para Felipe es quién hizo esas 299 prendas y cuándo.

*Cómo leer este informe.* Las cifras de CAYLA se midieron en producción el **2026-12-03**, solo lectura, entre 17:41 y 17:55 y entre 18:15 y 18:40 (Lima); envejecen. Todo **SUPUESTO** está marcado. En lo peruano, **[a]** es confirmado en el texto de la norma, **[b]** fuente profesional, prensa o resumen del buscador, y **[c]** lo debe confirmar el contador. **[practicante]** marca un blog de la industria.

## 1. Quien decide surtido y precio es un centro de utilidad

Si una blusa sale cara, la culpa puede ser de quien la cosió lento, de quien compró una tela cara o de quien decidió hacer 16 en vez de 160. La contabilidad responde con el **centro de responsabilidad**: una parte de la empresa cuyo líder responde solo por las cifras que puede mover. El tipo lo definen las decisiones que la unidad toma de verdad: un centro de costo decide insumos para un volumen dado; uno de utilidad decide además la mezcla de insumos, la mezcla de productos y el precio; uno de inversión, además, el capital ([MIT OCW 15.521, basado en Zimmerman](https://ocw.mit.edu/courses/15-521-management-accounting-and-control-spring-2003/c42ce70a50f6304337c1ace69b7c713e_web_class4.pdf)).

| Tipo | Qué decide | Cómo se le mide | En CAYLA |
|---|---|---|---|
| **Costo estándar** | Insumos, para un volumen que decide otro | **Variaciones** contra el estándar ([ACCA F5](https://www.accaglobal.com/uk/en/student/exam-support-resources/fundamentals-exams-study-resources/f5/technical-articles/performance-measurement.html)) | Lo que la versión anterior creía del Taller |
| **Costo discrecional** | Gastos sin relación óptima con lo producido | Cumplir su presupuesto ([OpenStax en español, solo resumen](https://espanol.libretexts.org/Bookshelves/Negocio/Contabilidad/Libro%3A_Contabilidad_Gerencial_(OpenStax)/09%3A_Contabilidad_de_Responsabilidad_y_Descentralizaci%C3%B3n/9.04%3A_Describir_los_tipos_de_centros_de_responsabilidad)) | «De la empresa» |
| **Ingreso** | Ventas, sin responder por su costo | Ventas contra meta | Una tienda que no elige surtido ni precio |
| **Utilidad** | Además, surtido y precio | **Utilidad controlable** ([ACCA P5](https://www.accaglobal.com/gb/en/student/exam-support-resources/professional-exams-study-resources/p5/technical-articles/divisional-performance-management.html)) | **El Taller, por lo que dijo Felipe** |
| **Seudo-utilidad** | Vende solo adentro, a un precio que fija otro | Una «utilidad» que depende de ese precio (Benke y Edwards, 1981, por cita en [Springer](https://rd.springer.com/chapter/10.1007/978-1-4899-7138-8_22)) | El Taller, si Felipe le fijara el precio |
| **Inversión** | Además, el capital | Retorno sobre la inversión ([ACCA F5](https://www.accaglobal.com/uk/en/student/exam-support-resources/fundamentals-exams-study-resources/f5/technical-articles/performance-measurement.html)) | El Taller, si también decide máquinas y local (pregunta 3) |

Hay un matiz. Una enciclopedia que cita a Anthony y Govindarajan define el centro de utilidad por sus ventas «in an external product market» ([Palgrave, espejo](https://springerlink.bibliotecabuap.elogim.com/10.1057/978-1-349-94848-2_676-1)), y el Taller solo le vende a CAYLA. Lo que lo salva de ser un seudo-centro es que **su comprador sí puede comprar afuera, y lo hace**: productos de la lista de «CAYLA SAC» también llegaron por recepciones de confeccionistas de afuera (138 prendas de MIYAN 777 S.A.C., 15 de dos personas naturales y 184 de un proveedor «Por confirmar»). Es la disciplina de **Zara**: sus 21 fábricas competían contra ofertas de proveedores externos ([Fraiman y Singh, Columbia, 2002, p. 4](https://geographyfieldwork.com/ZARA%20Case%20INSPECTION.pdf)); un artículo de HBR las describe como centros de beneficio independientes ([Ferdows y otros, 2004, fragmento](https://edisciplinas.usp.br/mod/resource/view.php?id=4441723)) **[b]**. Eccles predice transferencias a costo por mandato en la empresa integrada ([Kirby, Glasgow, 2007](https://theses.gla.ac.uk/85668/1/10835400.pdf)), pero con un comprador que no puede ir afuera.

Un centro de utilidad necesita **datos para decidir qué fabricar**: venta por modelo, categoría, talla y sede; lo quieto; lo que se agota. ADR-0730 ya mide la venta por categoría para el reparto (decisión 13); esa cuenta, a la vista del Taller, es lo que pidió Felipe. Así se ve mal hecho: un Taller que «gana» porque subió el precio de un modelo que ya estaba en la tienda, sin coser más rápido ni elegir mejor.

## 2. El resultado por escalones separa a la persona de la unidad

El formato de ACCA ordena los costos por quién los controla. En su ejemplo (millones de dólares), ingresos de 529 menos lo que controla el gerente dejan una **utilidad controlable de 106**; menos lo que decide la central para esa división, una **atribuible de 78**; menos las asignaciones, 35. **Con la controlable se evalúa a quien dirige; con la atribuible, a la unidad** ([ACCA P5](https://www.accaglobal.com/gb/en/student/exam-support-resources/professional-exams-study-resources/p5/technical-articles/divisional-performance-management.html)). Como el Taller define su plantilla y compra sus insumos, ahora la planilla y los consumibles son suyos.

Noviembre con la opción A de la sección 7 (**ilustrativo**):

| Escalón | Noviembre 2026 (S/) | Responde |
|---|---|---|
| Ingreso: 299 prendas recibidas en sedes, a su costo actual (el precio del Taller promediado) | +8,002 | Lo pagan las tiendas, como su costo |
| − Material de esas prendas: **SUPUESTO** S/ 11 por prenda, el promedio de las órdenes cerradas | −3,289 | Taller |
| − Planilla, consumibles e internet | −7,499 | Taller |
| **= Margen controlable** | **−2,786** | Evalúa a quien encabeza el Taller |
| − Alquiler 2,100 (sin registrar) y depreciación 192 | −2,292 | Taller o Felipe, según quién decide local y máquinas |
| **= Margen atribuible** | **−5,078** | Dice si el Taller conviene |
| − Gastos de la empresa | no se reparten (S/ 23,854.88; D-32) | Solo informativo |
| Aparte: 139 prendas terminadas el 5-nov, esperando reparto | sin precio en el sistema | Quien decide el reparto |

Contra los −9,791 que el ERP mostraría con el alquiler, la diferencia (≈ S/ 4,700) es el ingreso que falta menos el material: la misma cifra que hoy el consolidado cuenta dos veces. Aun con su ingreso, el Taller pierde: 299 prendas no cubren un mes de planilla y local (y pudieron hacerse antes de noviembre: el cuadro ilustra la forma). La cifra sola no basta: un centro de utilidad puede mejorar su mes empujando prendas o bajando la calidad ([OpenStax 9.4](https://openstax.org/books/principles-managerial-accounting/pages/9-4-describe-the-effects-of-various-decisions-on-performance-evaluation-of-responsibility-centers)); Kaplan la acompaña con entrega a tiempo, calidad y uso de la capacidad ([MAAW, Kaplan 1983](https://maaw.info/ArticleSummaries/ArtSumKaplan83.htm)): para el Taller, devoluciones por falla, consumo de tela contra la ficha y prendas por mes.

## 3. El precio lo fija el Taller; el momento y el reparto deciden la conducta

El **precio interno** (o de transferencia) es lo que una unidad le «cobra» a otra de la misma empresa sin que salga plata. El mínimo es lo que cuesta una prenda más (con capacidad ociosa, el material); el máximo, lo que el comprador pagaría afuera. Dentro del rango el total de CAYLA no cambia: cada sol más suma a una unidad lo que resta a la otra ([ACCA PM](https://www.accaglobal.com/uk/en/student/exam-support-resources/fundamentals-exams-study-resources/f5/technical-articles/trans-pricing.html); [OpenTuition CIMA P2](https://opentuition.com/cima/cima-p2/notes/cima-p2-6-transfer-pricing/)).

| Método | Qué falla | Para el Taller |
|---|---|---|
| Mercado | Exige mercado del producto; con capacidad ociosa es demasiado alto ([OpenTuition](https://opentuition.com/cima/cima-p2/notes/cima-p2-6-transfer-pricing/)) | Existe a medias: confeccionistas de afuera hacen modelos de CAYLA |
| Costo real (± margen) | Pasa la ineficiencia al comprador y premia gastar más | Si el Taller cobra «lo que le costó la orden», la tienda paga sus meses flojos |
| Costo estándar + margen | El margen quita incentivo a bajar costos | Aceptable si el estándar se fija antes |
| Negociado, dual o en dos partes | Tiempo directivo; con el dual las unidades suman más que la empresa ([ACCA APM](https://accaglobal.com/vn/en/student/exam-support-resources/professional-exams-study-resources/p5/technical-articles/transfer-pricing.html)) | Innecesario si el Taller fija y el mercado pone el tope |
| **Precio propio por modelo, con tope de mercado** | Exige fijarlo antes de coser y compararlo | La forma que describe Felipe, ordenada |

**Cuándo y cuánto.** Las fuentes prefieren precios **predeterminados** y congelados por temporada: recalcularlos con el costo real de cada orden traslada la ineficiencia al comprador ([OpenTuition](https://opentuition.com/cima/cima-p2/notes/cima-p2-6-transfer-pricing/)). Hoy el precio aparece recién al registrar la recepción, y Producción no tiene dónde anotarlo. Su tope es lo que cobra un confeccionista de afuera por un modelo comparable, menos lo que la venta interna ahorra (ACCA APM); CAYLA ya tiene esos precios en sus recepciones. El otro filo: con el Taller a menos de la mitad de su capacidad, comprar afuera un modelo que el Taller podía coser le cuesta a CAYLA el precio de afuera para ahorrarse solo el material, unos S/ 11 **[supuesto]**. Hacer o comprar se decide con las dos cifras al lado ([OpenStax 10.3](https://openstax.org/books/principles-managerial-accounting/pages/10-3-evaluate-and-determine-whether-to-make-or-buy-a-component)).

**El momento.** El ingreso interno se registra cuando se transfiere la prenda ([LibreTexts 9.09](https://espanol.libretexts.org/Bookshelves/Negocio/Contabilidad/Libro%3A_Contabilidad_Gerencial_(Lumen)/09%3A_Contabilidad_de_Responsabilidad_para_Centros_de_Costos%2C_Ganancias_e_Inversiones/9.09%3A_Precios_de_Transferencia)). Felipe lo pone al recibir la sede, y ahora se sostiene: como el Taller decide qué fabrica, el riesgo de una prenda que nadie quiere es suyo hasta entregarla.

| Momento | Noviembre en CAYLA | Riesgo |
|---|---|---|
| Al guardar en el almacén del Taller | 139 prendas (OP-2 a OP-4), sin precio | Ingreso antes de que alguien las pida |
| **Al recibir la sede** (Felipe) | 299 prendas, ≈ S/ 8,002 | Empuje, si el Taller decide el reparto |
| Al venderse (ADR-0547) | 299 vendidas de esas variantes, costo S/ 7,725 (incluye stock anterior) | Es una consignación ([NIIF 15, B77–B78](https://standards.aasb.gov.au/node/128)): le carga al Taller rebajas y exhibición que no decide |

**El candado no es la recepción, es el reparto.** En las sedes nadie aprueba: todas usan los mismos permisos (ADR-0730, decisión 16), y la recepción confirma cantidad y estado, no decide comprar. Hoy el reparto lo aprueba Felipe (decisión 8): el Taller no puede fabricarse ingreso mandando prendas, pero carga una demora ajena, porque las 139 quietas esperan «por falta de espacio en la tienda o porque nadie decidió» (decisión 15). Si el reparto pasa al Taller, hacen falta tres candados que salen de la NIIF 15 leída al revés **[inferencia]**: se abona contra un pedido, la sede puede devolver con reverso, y se abona la menor cifra entre lo pedido y lo recibido conforme. En los dos casos, una devolución por falla de confección revierte el ingreso.

**El margen no realizado.** Mientras una prenda del Taller siga en tienda, su margen interno no es ganancia de CAYLA ([Deloitte, vía resumen](https://www.deloitte.com/us/en/services/consulting/articles/profit-in-inventory-elimination-intercompany-accounting.html)). Se quita línea por línea: cada traslado guarda su precio y su costo real. El error típico confunde margen sobre costo con margen sobre precio: con 14,040 en inventario y 20 % sobre el costo, se quitan 14,040 × 20/120 = **2,340**, no 2,808 ([OpenTuition, vía resumen](https://opentuition.com/topic/provision-for-unrealised-profit/)). Hoy no se puede calcular: ni la recepción de «CAYLA SAC» ni el traslado guardan el costo real.

**La capacidad ociosa** ahora es del Taller, que define su plantilla. La NIC 2 (párr. 13) y Cooper y Kaplan la muestran aparte, sin cargarla a las prendas ([MAAW, Cooper y Kaplan, 1992](https://maaw.info/ArticleSummaries/ArtSumCooperKaplan1992.htm)).

## 4. Un solo RUC: la venta interna es de gestión y los libros van a costo real

| Tema | Lo que dice la norma | Conf. | Para CAYLA |
|---|---|---|---|
| Costo de la prenda fabricada | NIC 2 (norma contable de inventarios), párr. 10, 12 y 13: material, mano de obra directa e indirectos a capacidad normal; lo no absorbido es gasto ([MEF, NIC 2](https://mef.gob.pe/contenidos/conta_publ/con_nor_co/niif/NIC_2_BV2024_IRACH.pdf)) | [a] | Hoy unas prendas valen solo material (Producción) y otras el precio del Taller con su margen (Recibir): **ninguna es el costo de la norma** |
| Marco aplicable | NIIF para PYMES ([MEF, RCNC 045-2010](https://www.mef.gob.pe/contenidos/conta_publ/conse_norm/resolucion/RESOLUCION_CNC045_2010EF94.pdf)), de 150 a 2,300 UIT ([Gestión](https://gestion.pe/opinion/sunat-impuestos-mas-empresas-estaran-obligadas-a-aplicar-las-niif-que-implicancias-tiene-noticia/)) | [a]/[b] | Con ≈ S/ 110 mil al mes sin IGV, CAYLA caería ahí; su Sección 13 sigue la misma lógica [c] |
| Costo tributario | LIR, art. 20: materiales + mano de obra directa + indirectos ([SUNAT, LIR cap. V](https://www.sunat.gob.pe/legislacion/renta/ley/capv.pdf)) | [a] | El margen del Taller no es costo computable |
| Registro de costos | Reglamento LIR, art. 35: según ingresos en UIT (S/ 5,500 en 2026), Registro de Costos, inventario permanente o solo inventario físico; al balance, las existencias van «necesariamente» a costo real ([SUNAT, Reglamento cap. IX](https://www.sunat.gob.pe/legislacion/renta/regla/cap9.pdf); [D.S. 301-2025-EF](https://busquedas.elperuano.pe/api/visor_html/2469116-1)) | [a] | Si el contador valoriza el inventario con el costo del ERP, arrastra el margen del Taller [c] |
| Plan de cuentas | PCGE 2019: centros de costo en la 79 y el elemento 9 ([gob.pe](https://cdn.www.gob.pe/uploads/document/file/315820/PCGE_2019.pdf)); la 71 registra la producción propia a costo ([ULADECH](https://files.uladech.edu.pe/docente/32943518/Contabilidad_II/Sesion_8/Dinamica_Elemento7.pdf)) | [b] | La venta interna no es una venta; en los libros, la prenda propia entra a costo [c] |
| Traslado Taller → sede | Motivo «traslado entre establecimientos de una misma empresa», con partida y llegada en el RUC ([SUNAT, RCP cap. V](https://www.sunat.gob.pe/legislacion/comprob/regla/capituloV.pdf)); guía de remisión electrónica para todo traslado desde julio de 2026 ([modelo.pe](https://modelo.pe/blog/guia-de-remision-electronica-gre-2026-obligatoria/)) | [a]/[b] | El ERP lo registra como «compra a CAYLA SAC»; el Taller **no tiene dirección en el sistema** y, si no es **establecimiento anexo**, cada guía incumple [c] |
| IGV y precios de transferencia | Venta = transmisión de propiedad a título oneroso ([SUNAT, Reglamento IGV](https://www.sunat.gob.pe/legislacion/igv/regla/cap2.pdf)); art. 32-A, entre personas vinculadas ([SUNAT, LIR](https://www.sunat.gob.pe/legislacion/renta/ley/capv.pdf)) | [a] | Un RUC es una sola persona: el precio interno es libre y no lleva IGV [c] |
| Taller como otra empresa | Ley 32353: sanciona a quien «divida sus unidades empresariales» (art. 4) ([Congreso](https://leyes.congreso.gob.pe/Documentos/2021_2026/ADLP/Texto_Consolidado/32353-TXM.pdf)); el Régimen MYPE Tributario suma a las vinculadas ([SUNAT](https://emprender.sunat.gob.pe/ruc/regimenes-tributarios-mype/regimen-mype-tributario)) | [a] | Un centro de utilidad tienta a separarlo; volvería el traslado una venta con factura, IGV y precios de transferencia [c] |

**El ingreso del Taller vive solo en la gestión**, pero su precio ya entra a los libros por la puerta de atrás: se vuelve `variantes.costo`, y la venta asienta su costo con ese valor (`venta_items.costo_unitario` → 691 y 201). El punto legal de mayor consecuencia sigue siendo **declarar el Taller como establecimiento anexo**.

## 5. El ERP registra la mitad de una venta

El Taller es una fila de `retail.ubicaciones` con `tipo = 'taller'`; una unidad de negocio es una ubicación (`docs/adr/0198-los-estados-financieros-salen-de-un-diario-derivado-y-se-congelan-al-cerrar-el-mes.md:31-40`), y `fn_estado_resultados` suma una fila por ubicación más «De la empresa» (`supabase/migrations/20260925130000_finanzas_diario_y_estado_de_resultados.sql:743-748`).

| | Producción | Recibir mercadería con «CAYLA SAC» |
|---|---|---|
| Qué hace | `cerrar_produccion` guarda la prenda en el almacén del Taller | La sede recibe de un proveedor con el nombre de la empresa (creado el 19-sep; 42 productos, 5 marcas) |
| A qué costo | Tela y servicios, avíos en S/ 0, sin planilla: S/ 7.53 a 16.70 por prenda | Precio del Taller: S/ 28.83 en promedio (16 a 85), en 110 filas de historial «compra»; otras 75 líneas no dejaron historial |
| Cuánto | 196 buenas: 139 en el almacén desde el 5-nov y 57 de la OP-1, que «ya estaban» | 299 prendas: 1-nov TRU 4, 6-nov TRU 264, 14-nov LIM 31 (≈ S/ 8,002) |
| Ligada a una orden | Sí | No: `movimientos.produccion_id` nulo en las 299 |
| Qué suma a la fila del Taller | Nada | Nada; tampoco deja cuenta por pagar (0 compras) |

| Mes | Planilla (62) | Depreciación (681) | Otros gastos | Resultado en el ERP | Con el alquiler programado |
|---|---|---|---|---|---|
| Oct | 5,982.12 (4 personas) | 192.30 | 4,290.00 | **−10,464.42** | −12,564.42 |
| Nov | 6,030.93 (5 personas) | 192.31 | 1,467.90 | **−7,691.14** | −9,791.14 |

**La cuenta duplicada.** La tela y los avíos no son gasto del Taller: son inventario (241 → 231 → 201). Lo que sí va a su fila es la planilla, los consumibles (dos reembolsos «por cosas del Taller», S/ 4,200 el 28-oct y S/ 1,377.90 el 5-nov), el internet y la depreciación. Cuando una tienda vende una prenda de «CAYLA SAC», su costo de ventas es el precio del Taller, que ya incluye esa mano de obra, esos gastos y un margen: el consolidado cuenta dos veces la conversión y resta un margen que no es costo de nadie. En noviembre, las variantes recibidas así vendieron 299 prendas con costo de S/ 7,725 (S/ 25.84 cada una) y ≈ S/ 11,946 de venta sin IGV. Con el material de las órdenes medidas (S/ 11 en promedio, de 8 a 17) **[supuesto]**, entre **S/ 2,600 y 5,300** de esos S/ 7,725 (unos S/ 4,400 con el promedio) son conversión ya gastada o margen interno. La cifra exacta no se puede saber sin el costo real de cada prenda: esas variantes también traen stock anterior y prendas de confeccionistas de afuera, que no se duplican.

**Un costo, dos significados.** `variantes.costo` es uno solo por prenda, no por ubicación, y lo alimentan las dos puertas por promedio ponderado (D-45): Producción con material y Recibir con el precio del Taller. Hoy no se cruzan, porque las 32 variantes de Producción no tenían stock previo, pero la primera vez que un modelo entre por las dos, su costo no será ni material ni precio. Si la tela de las 299 se compró como insumo y nunca salió por una orden, además sigue en el inventario de materias primas.

**Lo demás.** El alquiler «Módulos para Taller» (S/ 2,100 al mes, programado desde el 22-oct) **no se registró** ni en octubre ni en noviembre, ni hay luz ni agua. La gente sale de dos fuentes que difieren en 2 personas (la cuenta de retail y la sede de la boleta en Dynamic, donde `LIM` es el Taller). Del almacén del Taller no salió nada: hay 3 traslados del 17-sep sin líneas, y el de AQP sigue «en tránsito». «Eficiencia» reparte el período solo entre las prendas de órdenes cerradas (S/ 53.95 por prenda en noviembre) y no coincide con Estados financieros (7,498.83 contra 7,691.14). Hay **0 meses cerrados**. Y **la doctrina contradice al negocio**: D-31 y ADR-0275:28 llaman al Taller «centro de costo»; P-01 dice que la tela la pone CAYLA; ADR-0547 pone el ingreso al vender; las pantallas dicen «no vende» (`apps/web/components/finanzas/EstadoResultadosPanel.tsx:230`, `apps/web/lib/recorrido-plata-reglas.ts:116`, `apps/web/lib/estados-ganancias.ts:201`).

### La capacidad: entre 15 % y 47 %, según quién hizo las 299

| Supuesto | Valor |
|---|---|
| Colaboradores directos (cortan, cosen, planchan) | **SUPUESTO** 3 a 4 (la planilla tuvo 4 personas en octubre y 5 en noviembre) |
| Minutos pagados por persona | 12,480 al mes (48 h × 52 ÷ 12); **SUPUESTO** 92 % de presencia |
| Eficiencia normal | **SUPUESTO** 50 %: una línea típica rinde 50–65 % ([Scan ERP, practicante](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)) |
| Minuto estándar por prenda (tiempo de una persona calificada a ritmo normal) | **SUPUESTO** 20 a 25 min |
| Prendas de oct–nov | 352 por Producción (196 cerradas y 156 de la OP-6 con sus pasos hechos); **hasta 651** si las 299 de «CAYLA SAC» se hicieron en el Taller en esos meses (594 si las 57 de la OP-1 están entre ellas) |

| Uso de la capacidad normal en 2 meses | 3 directos (34,445 min) | 4 directos (45,926 min) |
|---|---|---|
| Solo lo que pasó por Producción (352) | 20–26 % | 15–19 % |
| Más las 299, si las hizo el Taller en oct–nov (651) | 38–47 % | 28–35 % |

El titular anterior, «una cuarta parte», ya no vale: el uso va de 15 % a 47 % según una respuesta de Felipe, y con solo 2 directos y las 651 pasaría de la mitad (57–71 %). **El punto de equilibrio** dice más. Con el costo mensual promedio, S/ 11,200 con alquiler y sin luz ni agua, y un aporte de S/ 16 a 18 por prenda (precio de S/ 27 a 29 menos S/ 11 de material) **[supuesto]**, el Taller cubre sus costos con **unas 620 a 700 prendas al mes**: entre dos tercios y la totalidad de su capacidad normal. Con material de S/ 15, harían falta 800 a 930. En octubre y noviembre hizo como mucho unas 325 al mes. A sus precios de hoy, el Taller solo se paga trabajando cerca de su capacidad, o con precios más altos, hasta donde el mercado se lo permita.

## 6. Siete errores, del más caro al más barato

| # | Qué está mal aplicado | Evidencia | Consecuencia |
|---|---|---|---|
| 1 | Venta interna a medias: la tienda carga el precio del Taller y el Taller no registra el ingreso | 299 prendas recibidas; fila del Taller con ingreso 0 | El consolidado cuenta dos veces la conversión (≈ S/ 2,600–5,300 en noviembre **[supuesto]**) y el Taller solo puede salir en pérdida |
| 2 | Dos puertas y un costo con dos significados | Producción a material, Recibir a precio, sin orden; un solo `variantes.costo` | Nadie sabe el costo real de las 299; la ganancia de cada tienda depende de por qué puerta entró la prenda |
| 3 | Libros fuera de la norma, en las dos direcciones | Prendas a solo material y prendas con margen; avíos en S/ 0 | Inventario y costo de ventas sin el costo de la NIC 2 y del art. 20 |
| 4 | El Taller decide sin datos ni precio previo | El precio aparece al recibir; Producción no lo anota; 0 cotizaciones; nada compara contra MIYAN 777 | Se decide hacer o comprar sin ver las dos cifras |
| 5 | Costo incompleto y gente cruzada | Alquiler sin registrar (S/ 4,200 en dos meses), sin luz ni agua; 2 personas cruzadas | Toda cifra del Taller sale corta |
| 6 | Doctrina y pantallas contrarias al negocio | D-31, P-01, ADR-0275:28, ADR-0547, «no vende» | La próxima pieza se construiría sobre la premisa equivocada, como pasó con la primera versión de este informe |
| 7 | El traslado no tiene respaldo legal ni valor | Taller sin dirección; 3 traslados sin líneas; la venta interna figura como «compra» | La guía del primer reparto saldría sin punto de partida válido |

## 7. Completar la venta interna, con una sola puerta

La lectura corregida (centro de utilidad, venta interna a medias, dos puertas, ingreso al recibir) **resiste en lo central**, con cinco precisiones. Primera: la planilla y los consumibles van a la fila del Taller, pero **la tela y los avíos no**, porque son inventario; lo duplicado es la conversión más el margen, no los insumos. Segunda: **la recepción no es el candado**, porque en las sedes nadie aprueba (decisión 16); el candado es quién aprueba el reparto, y eso choca con que el Taller decida qué fabricar (pregunta 2). Tercera: **`variantes.costo` es uno por prenda**; no puede valer a la vez costo real en el Taller y precio en la tienda, así que el costo real tiene que viajar en la línea del traslado. Cuarta: la duplicación **solo se puede acotar** hasta saber quién hizo las 299. Quinta: con 2 directos la capacidad usada pasaría de la mitad.

| | **A · Venta interna completa** | **B · Solo lente de gestión** | **C · Centro de costo estándar** |
|---|---|---|---|
| Ingreso del Taller | Al recibir la sede, a su precio por modelo fijado antes de coser | El mismo, solo en un reporte | Costo estándar de conversión, sin margen |
| Costo de la tienda (`variantes.costo`) | El precio del Taller (como hoy) | Costo real; el precio nunca entra | Costo real |
| Puerta | Orden → almacén del Taller → traslado con precio y costo real; «CAYLA SAC» deja de usarse | Igual, sin precio en el traslado | Igual |
| Consolidado y libros | Línea «margen del Taller aún en tiendas», línea por línea; libros con el costo real de Producción | Sin eliminación | Sin eliminación |
| **Ganas** | Calza con cómo opera el negocio; corrige el consolidado | Libros limpios sin cálculo extra | Simple y ya pensada |
| **Pagas** | Precio por modelo antes de coser, precio y costo en cada línea del traslado, una eliminación mensual | Cambiar Recibir y contradecir el margen que hoy miran las tiendas | Ignora que el Taller fija precio y surtido; no arregla la duplicación si Recibir sigue igual |

**Recomendación: A**, después de responder quién hizo las 299 y quién decide el reparto: respeta lo que el Taller decide y arregla el error más caro. Producción no sobra: es la contabilidad de costos del Taller; el traslado es su venta.

```
DECIDÍ (propuesta): completar la venta interna. El Taller fija el precio de cada modelo antes de abrir
  la orden; la prenda sale por una sola puerta (orden → almacén del Taller → traslado que lleva precio
  y costo real); cuando la sede recibe, el Taller registra el ingreso y la tienda toma el precio como
  costo; el consolidado resta el margen del Taller que sigue en tiendas, línea por línea; los libros
  usan el costo real de Producción. El proveedor «CAYLA SAC» deja de usarse para prendas del Taller.
DESCARTÉ: el lente de gestión (B), porque obliga a que el precio del Taller nunca sea el costo de la
  tienda, que es como el negocio ya opera; y el centro de costo estándar (C), porque mide como si
  Felipe decidiera precio, surtido, insumos y plantilla, cuando los decide el Taller.
SE ROMPE SI: el Taller sube el precio de un modelo ya entregado (de S/ 28 a S/ 40) y las 264 prendas
  de un despacho como el del 6-nov le suman ≈ S/ 3,170 más sin coser una puntada más rápido, mientras
  la tienda ve caer su margen sin vender distinto. Por eso el precio se congela por modelo y
  temporada, y el tope es lo que cobra afuera un confeccionista por un modelo comparable.
```

Dinero, costo y stock son decisiones de Felipe: este informe propone, no decide. **Si no respondes, no se construye nada.**

## 8. Trece preguntas que cambian lo que se construye

| # | Para | Pregunta | Qué cambia |
|---|---|---|---|
| 1 | Felipe | ¿Las 299 prendas de «CAYLA SAC» las hizo el Taller? ¿En qué meses? ¿Por qué no pasaron por una orden? | La capacidad (15 % o 47 %) y el tamaño de la duplicación |
| 2 | Felipe | ¿Quién decide el reparto: el Taller, que decide qué fabricar, o Felipe (ADR-0730, decisión 8)? | El candado contra el empuje y quién carga las prendas quietas |
| 3 | Felipe | ¿El Taller decide también máquinas y local? | Centro de utilidad o de inversión; si alquiler y depreciación son controlables |
| 4 | Felipe | ¿El Taller fija solo el precio al que entrega, o también el de etiqueta? | Cuánto de la cadena es suyo |
| 5 | Felipe | ¿Cómo fija hoy su precio, y lo compara con lo que cobran MIYAN 777 y los otros confeccionistas? | El tope y la regla de hacer o comprar |
| 6 | Felipe | ¿Cuántas personas cortan, cosen o planchan, y con qué jornada? | La capacidad real |
| 7 | Felipe | ¿Se paga el alquiler de S/ 2,100 desde octubre? ¿Y luz y agua? | El costo del Taller |
| 8 | Felipe | Las 2 personas cruzadas, ¿son del Taller? | La planilla de cada fila |
| 9 | Felipe | ¿El Taller venderá al por mayor o coserá para terceros? | Venta real o empresa aparte |
| 10 | Contador | ¿Valorizas el inventario con el costo del ERP? ¿Cuánto facturó CAYLA en 2025 y qué marco aplica? | Si el margen del Taller ya está en los libros; registros del art. 35 |
| 11 | Contador | ¿El inventario debe llevar la conversión (NIC 2, Sección 13, art. 20)? ¿Cómo se trata la capacidad ociosa para renta? | El costo real que entregaría Producción |
| 12 | Contador | ¿El Taller es establecimiento anexo? ¿Con qué motivo sale la guía de un envío que el ERP llama «compra a CAYLA SAC»? | Que el primer reparto sea legal |
| 13 | Contador | ¿Sin IGV, renta ni art. 32-A en el traslado interno? ¿Régimen laboral del Taller? | Cifra solo de gestión; el costo por minuto |

**Respuestas de Felipe (2026-12-04).**

1. Sí las hizo el Taller, también antes de octubre. No pasaron por una orden porque registrarla es tedioso, la gente del Taller no sabe usar el sistema y el módulo llegó tarde. Por eso el sistema del Taller tiene que ser claro, con poco texto y pensado primero para el teléfono, que es lo que más usan.
2. El reparto lo decide el Taller. Eso reemplaza la decisión 8 de ADR-0730 y obliga a poner los tres candados de la §3.
3. El Taller decide también sus máquinas y su local: es un centro de inversión.
4. Fija solo el precio al que entrega; la etiqueta la fija la tienda.
5. Hoy suma lo que le costó la prenda y agrega un margen ligero. Felipe pide que el sistema le proponga el precio de cada prenda terminada, con lo gastado en la orden y el promedio de prendas parecidas, para la venta interna y la mayorista.
6. Producen 3 o 4 personas a tiempo completo. Con eso, la capacidad usada en octubre y noviembre no pasa de 28–47 %, aun si las 299 fueran de esos meses.
7. El alquiler de S/ 2,100 se paga desde octubre e incluye luz y agua.
8. De las 2 personas cruzadas, la de la planilla del Taller es del Taller. La otra es una cuenta de prueba de quien desarrolla el sistema y se queda en Oficina TRU.
9. Hoy no le vende a nadie de afuera. A CAYLA siempre le entrega volúmenes de mayorista, y se planea venderle a otras tiendas cuando el sistema funcione y sea rentable.
10. El contador lleva su propio costo; los libros no dependen del ERP.
11. Felipe entiende que basta el material. Hay que confirmarlo con el contador, porque la NIC 2 y el art. 20 de la LIR piden también la conversión.
12. El Taller está declarado como establecimiento anexo. Quedan dos preguntas para el contador sobre los anexos y el motivo de la guía hacia Lima.
13. Microempresa (REMYPE): sin gratificación ni CTS, y 15 días de vacaciones. La parte del IGV, la renta y el art. 32-A queda para el contador.

## 9. Ocho pasos, cada uno con su prueba

| # | Paso | Decide | Cómo se verifica |
|---|---|---|---|
| 1 | Responder las preguntas 1 a 3 | Felipe | Rango de capacidad y de duplicación reducido a una cifra |
| 2 | Registrar el alquiler de octubre y noviembre; programar luz y agua si se confirman; corregir en Dynamic la sede base de las 2 personas | Felipe | Columna Taller: octubre −12,564.42, noviembre −9,791.14; planilla y cuentas coinciden |
| 3 | Medir, solo lectura, el precio del Taller contra el de MIYAN 777 y los demás por modelo comparable, con el historial de costo | Arquitectura | Una tabla por categoría con las dos cifras |
| 4 | Medir, solo lectura, cuánto stock de las variantes de «CAYLA SAC» queda en tiendas y a qué costo | Arquitectura | El margen no realizado de hoy, con su rango |
| 5 | Reunión con el contador (preguntas 10 a 13) | Felipe | Respuestas escritas en un ADR |
| 6 | Con 1 a 5 hechos y el OK: ADR y migración de la opción A (precio por modelo en la orden, precio y costo en la línea del traslado, ingreso al recibir, línea de eliminación, bloqueo de «CAYLA SAC» sin orden) | Felipe | Prueba: Taller más tiendas menos la eliminación da ventas menos costo real menos gastos, al céntimo |
| 7 | Mostrar al Taller la venta por modelo, categoría, talla y sede (la cuenta de ADR-0730, decisión 13) | Felipe | Quien encabeza el Taller la ve sin entrar a Finanzas |
| 8 | Corregir la doctrina y los textos: D-31, P-01, ADR-0275:28, ADR-0547, `EstadoResultadosPanel.tsx:230`, `recorrido-plata-reglas.ts:116`, `estados-ganancias.ts:201`, `eficiencia-reglas.ts:11` | Arquitectura | Ningún texto dice que el Taller «no vende» |

## Conclusión

El Taller ya hace lo que hace un centro de utilidad: elige qué coser, pone su precio, compra sus insumos, arma su equipo y entrega a las tiendas a ese precio. El ERP lo registra a medias: la tienda paga el precio como costo, pero el Taller nunca cobra, y por eso aparece como gasto puro mientras el consolidado cuenta dos veces su mano de obra. El error más caro no es de presentación: CAYLA mide hoy peor de lo que gana, y nadie compara el precio del Taller con el de un confeccionista de afuera, la prueba de mercado que Zara usaba con sus fábricas.

La salida no inventa nada: completar el asiento que ya existe, por una sola puerta, con un precio fijado antes de coser y el costo real al lado para los libros. Así el Taller verá que a sus precios de hoy se paga recién cerca de su capacidad normal, y que llenarla, o subir el precio hasta donde el mercado lo permita, depende de decisiones que ahora son suyas.
