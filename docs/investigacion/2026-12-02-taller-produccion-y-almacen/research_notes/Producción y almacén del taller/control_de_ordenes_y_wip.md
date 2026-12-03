# Control de órdenes de producción y WIP: cómo lo hacen Odoo, Katana, MRPeasy, SAP, Business Central y los sistemas de confección

Notas de investigación, 2026-12-02. Fuentes: documentación oficial de cada proveedor cuando se pudo leer. Lo que es marketing del proveedor va marcado **[marketing]**. Lo que salió solo de un resumen de búsqueda (página no abierta entera) va marcado **[resumen de búsqueda]**. Las versiones viejas van marcadas **[versión antigua]**.

Versiones revisadas: Odoo 18.0 (documentación y código fuente de la rama 18.0); Business Central (página de Microsoft Learn actualizada el 2026-06-02); Katana y MRPeasy (centros de ayuda actuales, sin fecha por artículo); SAP Business One (ayuda de la versión 9.2, más un curso actual de learning.sap.com); SAP S/4HANA (cursos de learning.sap.com y KBA); AIMS360, Uphance, ApparelMagic, WFX y BlueCherry (páginas del proveedor; el blog de Uphance es del 2026-07-06).

---

## 1. Estados de la orden de producción en cada sistema, qué dispara cada cambio y quién lo hace

### Takeaway
Todos los sistemas separan «se terminó de fabricar» de «se cerró y entró a stock». Odoo lo hace explícito con el estado **To Close**. MRPeasy deja la orden en **Paused** cuando se terminó la última operación pero nadie la finalizó. SAP S/4 separa CNF/DLV de TECO/CLSD. Ese hueco entre los dos momentos es justo donde se queda trabada una orden si nadie la cierra. Casi todos los cambios de estado los dispara el registro en piso (iniciar u operar) y no alguien cambiando el estado a mano; la excepción es Business Central, donde todo cambio pasa por la acción «Change Status».

### Cited Findings

**Odoo 18 (MRP)**
- El campo `state` de `mrp.production` tiene seis valores: `draft` (Draft), `confirmed` (Confirmed), `progress` (In Progress), `to_close` (To Close), `done` (Done) y `cancel` (Cancelled). Texto de ayuda en el código: «In Progress: The production has started (on the MO or on the WO)» y «To Close: The production is done, the MO has to be closed» — [Odoo 18 mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py)
- `_compute_state` pasa la orden a `progress` sola en tres casos: alguna orden de trabajo (WO) está en progreso o terminada, `qty_producing` es mayor que cero, o algún componente está marcado como `picked`. Pasa a `to_close` cuando todas las WO están `done`/`cancel`; si no hay WO, cuando `qty_producing` ≥ `product_qty`. Docstring: «to_close: The quantity produced is greater than the quantity to produce and all work orders has been finished» — [Odoo 18 mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py)
- Flujo manual documentado: el usuario crea la MO (Manufacturing ‣ Operations ‣ Manufacturing Orders ‣ New), la BoM llena las pestañas Components y Work Orders, y el usuario pulsa **Confirm**. Cada WO se maneja con **Start** (arranca un cronómetro) y **Done**. Al final, **Produce All** marca la MO como Done y registra el producto terminado en inventario — [Odoo 18 One-step manufacturing](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/one_step_manufacturing.html)
- En la app Shop Floor, el botón del pie de la tarjeta dice **Mark as Done** mientras quedan WO y **Close Production** en la última. «Clicking Close Production closes both the work order and the MO», salvo que haga falta un control de calidad a nivel de MO — [Odoo 18 Shop Floor overview](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html)

**Katana**
- Estados de la MO: **Not started** (por defecto; los ingredientes quedan *Committed* y el producto *Expected*), **Work in progress** (no mueve inventario), **Blocked** («Production is paused due to an issue»; no mueve inventario), **Partially complete** (una parte entra a stock) y **Done** («fully completed and marked with a completion date»; el stock de terminado sube por la cantidad completa y los ingredientes bajan por lo realmente usado) — [Katana: MO production statuses](https://support.katanamrp.com/en/articles/5914349-manufacturing-order-production-statuses)
- El estado se cambia desde la pestaña Schedule de la pantalla Make o desde la tarjeta de la MO — [Katana: MO production statuses](https://support.katanamrp.com/en/articles/5914349-manufacturing-order-production-statuses)
- Las operaciones tienen su propio estado: Not started, In progress (arranca el cronómetro), Paused, Blocked y Completed (no se puede fechar hacia atrás). Si al menos una operación está In Progress o Completed, la MO pasa sola a In Progress. Cuando todas están completadas, «the MO status automatically changes to Done». El inventario solo se mueve cuando la MO entera pasa a Done — [Katana: Production operation statuses](https://support.katanamrp.com/en/articles/5914345-production-operation-statuses)
- Excepción: si el producto o sus ingredientes llevan lote, la MO **no** se completa sola al terminar las operaciones en la Shop Floor App. Hay que abrirla en la web, asignar los lotes y marcarla Done — [Katana: Completing a MO](https://support.katanamrp.com/en/articles/5914331-completing-a-manufacturing-order)
- Volver la MO a un estado anterior «reverses all inventory changes» — [Katana: Completing a MO](https://support.katanamrp.com/en/articles/5914331-completing-a-manufacturing-order)

**MRPeasy**
- MRPeasy asigna los estados solo: **New** (solo con aprobación de órdenes activada), **Not scheduled**, **Scheduled** (los productos pasan a «Planned»), **In progress** (cuando un operario pulsa Start en la primera operación), **Paused**, **Done**, **Shipped/Closed** (opcionales, al escribir a mano una fecha de despacho o de cierre) y **Archived** — [MRPeasy: Manufacturing Orders](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/)
- **Paused** cubre dos casos: un operario pausa una operación, o termina la última operación y pulsa Finish en «My production plan» sin finalizar la orden. En general, una MO en progreso sin operaciones activas se ve como Paused — [MRPeasy: Manufacturing Orders](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/)
- **Done** llega de tres maneras: el operario pulsa «Finish production» en My production plan; se reporta la última operación en el Internet-kiosk; o un jefe de producción pulsa «Finish production as planned» — [MRPeasy: Manufacturing Orders](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/)
- Para deshacer un cierre está el botón «Return to production». Solo lo ve quien tiene el permiso «Lock handler» — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)

**SAP Business One** [versión antigua: ayuda 9.2; los estados siguen iguales en el curso actual]
- Los estados son **Planned**, **Released**, **Closed** y **Canceled**. En Planned no se pueden emitir componentes ni reportar avance, pero la orden se puede editar. Released significa que se liberó al piso. Closed: «when you cannot add any new transactions to it», y se cierra «when production is completed». Solo se puede cancelar una orden en Planned o Released — [SAP B1 9.2 Help: Production Order](https://help.sap.com/saphelp_sbo92/helpdata/en/68/9975f9caea438ba98206fce1573bcb/content.htm)
- Hay tres tipos de orden: Standard (desde la lista de materiales), Special (reparación o actividades sin BoM; componentes cargados a mano) y Disassembly — [SAP B1 9.2 Help](https://help.sap.com/saphelp_sbo92/helpdata/en/68/9975f9caea438ba98206fce1573bcb/content.htm)
- Al cerrar se genera un asiento que cuadra las cuentas de inventario en las empresas con inventario perpetuo. La cancelación solo vale para órdenes sin transacciones **[resumen de búsqueda]** — [SAP Learning: Running the production process in SAP B1](https://learning.sap.com/courses/managing-logistics-in-sap-business-one/running-the-production-process-in-sap-business-one); [SAP KBA 3325930](https://userapps.support.sap.com/sap/support/knowledge/en/3325930)

**SAP S/4HANA (referencia)** [resumen de búsqueda]
- La secuencia de estados del sistema es CRTD (creada) → REL (liberada; permite confirmar y recibir mercadería) → PCNF (parcialmente confirmada) → CNF (última operación confirmada por última vez = producción terminada) → DLV (todo lo terminado ya entró a almacén) → TECO (cierre técnico: libera reservas y capacidad; todavía admite confirmaciones) → CLSD (Controlling terminó con la orden) — [SAP Learning: System and user statuses](https://learning.sap.com/courses/manage-production-orders-in-sap-s-4hana-manufacturing/stating-the-functionality-of-system-and-user-statuses); [SAP KBA 3801196](https://userapps.support.sap.com/sap/support/knowledge/en/3801196)
- Un post de la comunidad SAP advierte que TECO «whitewashes» la orden porque tapa los estados PCNF y PDLV incorrectos que dejan los operarios de piso — [SAP Community: Do you whitewash your production orders?](https://community.sap.com/t5/enterprise-resource-planning-blog-posts-by-members/do-you-whitewash-your-production-orders/ba-p/13491754). La página devolvió 403; la cita sale del resumen de búsqueda.

**Microsoft Dynamics 365 Business Central**
- Los estados son **Simulated**, **Planned**, **Firm Planned**, **Released** y **Finished**. «You can't change the status of a production order manually»: se usa la acción **Change Status** o la página Change Production Order Status, que cambia varias órdenes a la vez. Con varias órdenes con salida o consumo parcial, el sistema pide confirmar cada una — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
- Las órdenes Planned las borra la siguiente corrida de planificación. Las Firm Planned no. Released es la única en la que se registran consumo y salida reales, y el *flushing* automático solo corre en Released. Finished no se puede modificar; se puede reabrir **una sola vez** con «Reopen» — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
- Pasar a Finished «is an important task in completing the costing lifecycle»: recién después se ajusta y concilia el costo — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)

**Sistemas de confección**
- AIMS360 no maneja estados fijos: cada tipo de producción (cut ticket, OC de producción, teñido de prenda) tiene una plantilla de **etapas** con dependencias. El avance se registra moviendo cantidades de una etapa a otra, no marcando casillas. La etapa final se marca completa y se confirma en qué almacén entró el inventario — [AIMS360: Production process tracking](https://www.aims360.com/features-integrations/production-process-tracking)
- Uphance describe el ciclo así: se crea la orden desde el tech pack, se emite a la fábrica, se actualiza el WIP y se recibe. Las etapas son corte, costura, acabado y despacho **[marketing]** — [Uphance: Production management](https://uphance.com/production-management/)

### Inferences
- Odoo («To Close»), MRPeasy («Paused» tras la última operación), SAP S/4 (CNF/DLV antes de TECO) y Business Central (Released con salida registrada pero sin pasar a Finished) tienen todos un estado intermedio de **terminada pero no cerrada**. Es un estado que los sistemas *reconocen* como riesgo y por eso le ponen nombre. La orden de CAYLA terminada pero sin cerrar 15 días es exactamente este estado.
- Katana y el Internet-kiosk de MRPeasy eliminan ese estado: cuando se completa la última operación, la orden se cierra sola. Odoo lo acerca con el botón «Close Production» en la tarjeta de la última WO.

### Gaps
- No se pudo leer el código de `button_mark_done` de Odoo 18 (la página se cortó), así que no está confirmado si las advertencias de consumo `warning`/`strict` bloquean el cierre o solo avisan.
- No se pudo abrir el post de SAP Community (403). La cita sobre TECO viene del resumen de búsqueda.

---

## 2. Cómo detectan y señalan las órdenes atrasadas o atascadas, y si la fecha de entrega es obligatoria

### Takeaway
Los sistemas detectan bien el **atraso contra una fecha** (inicio vencido o fecha límite vencida). No encontré ninguno que, de fábrica, avise «sin actividad hace N días». Lo más cercano son los contadores por estado: el «To Close» y el «In Progress» de Odoo, el «Paused» de MRPeasy y el «Blocked» manual de Katana. En Odoo la fecha límite **no** es obligatoria y una MO creada a mano queda sin ella. Katana, en cambio, puede calcularla sola a partir de la capacidad semanal, así que nunca queda vacía.

### Cited Findings

**Odoo 18**
- En el modelo de la MO, `date_start` es `required=True` («Date you plan to start production or date you actually started production»). `date_deadline` es informativa, se calcula desde los movimientos de producto terminado y **no** es obligatoria («Informative date allowing to define when the manufacturing order should be processed at the latest») — [Odoo 18 mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py)
- `is_delayed` vale verdadero si la MO está en confirmed, progress o to_close y su fecha límite ya pasó o es anterior a `date_finished` — [Odoo 18 mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py)
- El tablero de Manufacturing (tipos de operación) trae cinco contadores: `count_mo_todo` (state = confirmed), `count_mo_waiting` (reservation_state = waiting), `count_mo_late` (**`date_start` < hoy y state = confirmed**), `count_mo_in_progress` (state = progress) y `count_mo_to_close` (state = to_close) — [Odoo 18 mrp/models/stock_picking.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/stock_picking.py)
- La documentación de atrasos aclara que «The MO deadline is not the same as the MO end date»: la fecha de fin es el inicio programado más la duración de todas las operaciones. El filtro Late muestra las MO cuya fecha de fin programada pasa la fecha límite, y la fecha límite se pinta en rojo. De dónde sale la fecha límite: en Make To Order, de la fecha de entrega de la orden de venta; en reposición, de hoy más el Manufacturing Lead Time. Hay además los filtros «Delayed Productions» y «Late Availability» (componentes que llegan después de la fecha límite) — [Odoo 18: Delayed MOs](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/reporting/delayed.html)

**Katana**
- Cada MO tiene un **Production deadline**, su fecha esperada de término. Se puede poner a mano o dejar que Katana la estime con la capacidad. En modo automático no se puede editar a mano. La prioridad de la MO afecta la disponibilidad de ingredientes y el cálculo de la fecha límite **[resumen de búsqueda]** — [Katana: Managing production deadlines](https://support.katanamrp.com/en/articles/5914341-managing-production-deadlines)
- **Blocked** es un estado manual para producción frenada por un problema. Por operación también existe Blocked (por ejemplo, falta material) — [Katana: MO production statuses](https://support.katanamrp.com/en/articles/5914349-manufacturing-order-production-statuses); [Katana: Production operation statuses](https://support.katanamrp.com/en/articles/5914345-production-operation-statuses)

**MRPeasy**
- La fecha de entrega (due date) es opcional. Si no está definida y la cantidad sube, las operaciones se programan desde la hora actual. Si está definida y hay programación hacia atrás, las operaciones terminan lo más tarde posible antes de esa fecha — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)
- La página de MO no describe un indicador de atraso de la orden. Lo más cercano es el estado de materiales «Delayed», cuando los insumos llegan después del inicio planificado — [MRPeasy: Manufacturing Orders](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/)
- Las operaciones que quedan abiertas de noche se pausan solas entre la 1 y las 3 am — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)

**SAP**
- El riesgo documentado por la comunidad es que órdenes con PCNF/PDLV dejadas por los operarios se «blanquean» con TECO **[resumen de búsqueda]** — [SAP Community](https://community.sap.com/t5/enterprise-resource-planning-blog-posts-by-members/do-you-whitewash-your-production-orders/ba-p/13491754)

**Business Central**
- Las órdenes planificadas y las firmes salen de la planificación con cantidad, fecha de liberación y **fecha de vencimiento (due date)**. La planificación se corre típicamente una vez por semana — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)

**Confección**
- AIMS360: cada etapa tiene fecha estimada y fecha real. Los pasos de notificación (aprobaciones) pueden llevar una tarea con responsable, fecha límite, prioridad y recordatorio. La página **no** describe una alerta de etapa atrasada, aunque dice que se ve «which vendors run late» — [AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)
- Uphance (blog, 2026-07-06): por cada hito, registrar fecha planificada, fecha real, fábrica responsable y responsable interno, más un estado de excepción (on track, at risk, slipped, recovered). El sistema debería marcar el desfase solo, contra las fechas planificadas y la ventana de despacho. Afirma que con sistema el riesgo se ve 3–6 semanas antes y con hojas de cálculo 7–14 días antes **[marketing, sin verificar]** — [Uphance: Track WIP across apparel factories](https://uphance.com/blog/track-wip-across-apparel-factories/)
- ApparelMagic: «See the impact of production delays on related sales deadlines» **[marketing]** — [ApparelMagic: Apparel manufacturing](https://apparelmagic.com/apparel-manufacturing/)

### Inferences
- El «Late» del tablero de Odoo solo cuenta órdenes **confirmadas que no arrancaron** (inicio < hoy). Una orden en progreso sin actividad hace 28 días no aparece como atrasada: solo suma en «In Progress». Si además no tiene fecha límite (como las órdenes de CAYLA), `is_delayed` tampoco la detecta.
- Sin fecha límite no hay atraso que medir. Odoo la rellena sola cuando la orden nace de una venta (MTO) o de una regla de reposición (lead time). Katana la calcula con la capacidad. Las dos rutas evitan depender de que alguien la escriba.

### Gaps
- No encontré en ninguno de los sistemas revisados una alerta nativa de «sin avance en N días» (antigüedad del WIP por última actividad). No hay fuente que la confirme ni que la descarte.
- No verifiqué si la due date es obligatoria en SAP B1, Katana (en modo manual) ni Business Central.
- No revisé los «cues» del Role Center de Business Central para órdenes atrasadas.

---

## 3. Cómo se reporta la producción terminada: cierre único o por operación, parciales, merma, «produce lo que hay y cierra», diferencias de cantidad

### Takeaway
Hay dos maneras de reportar. En una, el reporte por operación solo mide tiempo y avance, y el inventario se mueve **una sola vez**, en el cierre (Katana, Odoo). En la otra, la salida se registra en ciertos puntos (SAP, Business Central). Todos permiten producción parcial: Katana tiene «Partially complete», Odoo genera un backorder y AIMS360 mueve cantidades entre etapas. Todos tienen alguna forma de que un encargado cierre con lo planificado o con lo que hay: «Finish production as planned» en MRPeasy, flushing hacia atrás al pasar a Finished en Business Central, «Finish Order Without Output» con castigo de la merma en Business Central.

### Cited Findings

**Odoo 18**
- En Shop Floor, la línea «Register Production» registra cantidad y lote, y el botón «# Units» llena sola la cantidad completa de la MO para que el operario no la escriba. Ese paso hay que completarlo en la primera WO — [Odoo 18 Shop Floor](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html); [Odoo 18 One-step manufacturing](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/one_step_manufacturing.html)
- La merma va por el menú de engranaje de la tarjeta: «sends components to a scrap location when they are found to be defective» — [Odoo 18 Shop Floor](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html)
- Backorder: el código detecta las MO con cantidad pendiente (`_get_quantity_to_backorder`) y abre el asistente `mrp.action_mrp_production_backorder`, salvo que esté activo `skip_backorder` — [Odoo 18 mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py)
- Consumo de componentes: el campo `consumption` toma tres valores, `flexible` (Allowed, el de fábrica), `warning` (Allowed with warning) y `strict` (Blocked). Si no es flexible, compara lo esperado contra lo consumido y abre `mrp.action_mrp_consumption_warning` — [Odoo 18 mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py)

**Katana**
- Si la cantidad planificada y la real no coinciden, al cerrar aparece una ventana que pide confirmar cuántas unidades se terminaron y actualizar ingredientes y operaciones. El stock sube por la cantidad **real** producida. Los ingredientes bajan por el uso real, y el desperdicio o el sobreuso queda registrado — [Katana: Completing a MO](https://support.katanamrp.com/en/articles/5914331-completing-a-manufacturing-order)
- Completar en parcial: se pasa a «Partially complete», se escribe la «Completed quantity» y esas unidades entran a stock. La ventana trae prellenada la parte de la receta, que se puede corregir. En Make-to-Order, lo completado no puede pasar de lo que pide la venta vinculada. El consumo real recién se aplica «when the MO is fully completed». Para el cierre final: Done, cantidad final, ingredientes reales y tiempos reales, todo prellenado y editable — [Katana: Partially completing a MO](https://support.katanamrp.com/en/articles/5914314-partially-completing-a-manufacturing-order)

**MRPeasy**
- «Finish production as planned» marca la orden como Done aunque queden operaciones sin reportar o materiales sin reservar. Consume solo los materiales reservados. Las operaciones con hora planificada ya pasada se dan por reportadas con sus tiempos estimados; las futuras se reprograman hacia atrás desde el momento del clic. Si faltan materiales obligatorios, queda una marca «Important notice» con una nota — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)
- Antes de arrancar, la cantidad se cambia libremente. Después, según el ajuste «MO partial completion», cambia la cantidad de la cabecera o la cantidad reportada en la última operación. Cambiar la cantidad después de arrancar actualiza el lote destino, pero no los materiales ni las operaciones — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)
- Merma: si lo desechado no va a stock, se reportan **solo las unidades buenas**. Si va a stock, hay dos opciones: Control de Calidad (reportar buenas más desechadas y rechazar las desechadas en la inspección) o BoM con co-producto (reportar lo desechado como otro producto) — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)

**SAP Business One** [versión antigua: 9.2]
- Con el método de emisión **Backflush**, «SAP Business One automatically issues item transactions for the needed component items» al reportar una unidad completa. Con **Manual**, se emite componente por componente. Cada reporte de avance mete producto terminado a inventario (con FIFO, cada reporte abre una capa de costo) — [SAP B1 9.2 Help](https://help.sap.com/saphelp_sbo92/helpdata/en/68/9975f9caea438ba98206fce1573bcb/content.htm)
- El documento **Receipt from Production** recibe el producto terminado y descarga los componentes backflush **[resumen de búsqueda]** — [SAP Learning: SAP B1 production](https://learning.sap.com/courses/managing-logistics-in-sap-business-one/running-the-production-process-in-sap-business-one)

**SAP S/4 (milestones)**
- Una *control key* puede marcar una operación como **milestone**. Al confirmarla, las operaciones anteriores se confirman solas hasta el milestone previo. Las que ya estaban confirmadas a mano no cambian. Las sub-operaciones siempre se confirman a mano [versión antigua: ayuda 4.7, confirmado en el curso S/4 de learning.sap.com] — [SAP Help 4.7: Milestone confirmation](https://help.sap.com/saphelp_470/helpdata/en/b1/c04d69439a11d189410000e829fbbd/content.htm); [SAP Learning: Confirming production orders (S/4)](https://learning.sap.com/learning-journeys/exploring-business-processes-in-sap-s4-hana-discrete-shopfloor-control/confirming-production-orders_d5811bf4-fb07-411d-8bdb-0f9cec11e4db)

**Business Central**
- La salida se registra con un método por centro de trabajo: **Manual** (diario de salida), **Forward** (registra la salida y el tiempo esperados al liberar la orden) o **Backward** (los registra al pasar la orden a Finished). El consumo de componentes tiene los mismos tres métodos. Las routing link codes atan el consumo a una operación concreta — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
- Los métodos se pueden combinar: por ejemplo, salida automática y un diario de salida solo para registrar la merma del producto o el tiempo extra. El **Production Journal** junta consumo y salida en una sola pantalla, se abre desde la orden ya prellenado y muestra abajo lo ya registrado — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
- Desde 2025 wave 1: el ajuste «Finish Order Without Output» (Manufacturing Setup) y el interruptor «Allow Finishing Prod. Order with no output» permiten cerrar una orden con consumo pero sin salida, por ejemplo por merma real, castigando el WIP acumulado a una cuenta de ajuste. Una orden así no se puede reabrir — [MS Learn: Cancel production orders that have consumption](https://learn.microsoft.com/en-gb/dynamics365/business-central/production-cancel-production-orders-that-have-consumption); [Release plan 2025 wave 1](https://learn.microsoft.com/en-us/dynamics365/release-plan/2025wave1/smb/dynamics365-business-central/cancel-production-orders-that-have-consumption)

**Confección**
- AIMS360: «If 600 of 1,000 units finish cutting, move 600 to sewing and leave 400 in cutting». Las posiciones se guardan por estilo, color y talla, y los movimientos son registros manuales. Se recibe «per size against the job». Lo dañado va a un almacén de dañados o a un estilo «dañado». El mismo mecanismo sirve cuando un contratista devuelve por tandas — [AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)
- ApparelMagic: «Manage partial deliveries» y «Track raw materials issued and returned» **[marketing, sin detalle del flujo]** — [ApparelMagic](https://apparelmagic.com/apparel-manufacturing/)

### Inferences
- Patrón común: el reporte intermedio por operación es **informativo** (tiempo, avance) y el movimiento de inventario ocurre en un punto definido. En Katana y Odoo es el cierre. En SAP B1 es cada reporte de avance. En Business Central es la salida registrada o el flujo hacia atrás al pasar a Finished.
- Con las diferencias de cantidad, los sistemas preguntan al cerrar (Katana) o permiten cerrar igual dejando una marca (MRPeasy «Important notice», Odoo `flexible`). Ninguno impide cerrar por una diferencia, salvo que se configure (Odoo `strict`).

### Gaps
- No verifiqué el texto exacto de la ventana de backorder de Odoo 18 («Create backorder» / «No backorder»): la página de documentación devolvió 404.
- No encontré cómo se registra la merma con motivo estructurado en Katana.

---

## 4. Cómo minimizan la captura en piso: apps de piso, códigos de barras, iniciar y parar con un toque, backflush, reportar solo hitos

### Takeaway
Las técnicas documentadas para capturar menos son cinco: tarjetas por orden en una tablet con iniciar y terminar de un toque y la cantidad prellenada (Odoo Shop Floor, Katana Shop Floor App, kiosco de MRPeasy); **backflush** (los componentes se descuentan solos con la cantidad producida); **hitos o puntos de conteo**, donde confirmar un paso confirma los anteriores (SAP milestone, reporting point, count points de Oracle); **flujo de salida hacia atrás** (Business Central registra la salida esperada al cerrar); y el «cerrar como planificado» del encargado (MRPeasy). En confección de volumen, BlueCherry usa tarjetas de bulto que se pasan por un lector en cada operación, pero es para plantas grandes.

### Cited Findings
- **Odoo Shop Floor:** tiene una página con una tarjeta por cada MO lista para arrancar (confirmada y con componentes disponibles), páginas por centro de trabajo, «My WO» y un panel de operarios donde se activa a la persona y se toca el encabezado de la WO para arrancarla (empieza el cronómetro). Las instrucciones se abren solas. Se puede instalar en el Chrome de la estación para limitar el acceso al resto de Odoo — [Odoo 18 Shop Floor](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html)
- **Katana:** los estados se cambian desde la tarjeta de la MO o desde la pestaña Tasks, y «Both locations sync automatically with the Shop Floor App». Las tareas se asignan a Resources (estaciones o personas) — [Katana: Production operation statuses](https://support.katanamrp.com/en/articles/5914345-production-operation-statuses)
- **MRPeasy:** en «My production plan» los operarios reportan consumo y avance en tiempo real. En el Internet-kiosk, los materiales reservados se consumen solos al reportar terminada la última operación, y la MO se cierra sola. Los tiempos salen de los eventos de iniciar, pausar y terminar — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/); [MRPeasy: Manufacturing Orders](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/)
- **Backflush (definición atribuida al APICS Dictionary, 8.ª ed.):** «deduction from inventory records of component parts used in an assembly or subassembly, by exploding the bill of materials by the production count of assemblies produced» — [Infor CSI: About backflushing and control points](https://docs.infor.com/csi/10.x/en-us/csbiolh/inventory_user_cl_sl/lsm1454144447322.html)
- **Count points (Oracle):** las operaciones *count point* son donde se controlan los movimientos de unidades. Las que no son count point «must be defined as backflush operations» [versión antigua: Oracle Applications 11] — [Oracle BOM: Routings reference](https://docs.oracle.com/cd/A60725_05/html/comnls/us/bom/rtgref01.htm)
- **Reporting point (SAP, manufactura repetitiva):** es una operación marcada como milestone en la ruta. En el backflush por reporting point se descuentan todos los materiales consumidos entre dos reporting points [versión antigua: 4.6C] — [SAP Help: Overview of reporting points](https://help.sap.com/saphelp_46c/helpdata/en/5f/1f9d934aee11d189740000e8322d00/content.htm)
- **Milestone confirmation (SAP):** confirmar un milestone confirma solas las operaciones anteriores — [SAP Help 4.7](https://help.sap.com/saphelp_470/helpdata/en/b1/c04d69439a11d189410000e829fbbd/content.htm)
- **Business Central:** el flujo Forward o Backward de salida y consumo evita los diarios. «You can use any combination of automatic flushing and manually recorded information» — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
- **SAP B1:** el método de emisión Backflush descuenta los componentes al reportar el avance — [SAP B1 9.2 Help](https://help.sap.com/saphelp_sbo92/helpdata/en/68/9975f9caea438ba98206fce1573bcb/content.htm)
- **BlueCherry Shop Floor Control (CGS, antes Leadtec):** cada bulto lleva una tarjeta que se pasa por la misma terminal en cada operación. Los tiempos y la producción se registran solos y alimentan el cálculo de pago por incentivo. En JA Apparel (Joseph Abboud) reemplazó el «traditional manual work ticket system» del área de costura. CGS dice tener más de 200 000 terminales instaladas y un ROI de 100 % en 6–12 meses **[marketing; resumen de búsqueda de PDFs del proveedor]** — [CGS: BlueCherry Shop Floor Control](https://www.cgsinc.com/node/1393); [CGS: SFC data sheet (PDF)](https://www.cgsinc.com/sites/default/files/media/resources/pdf/BlueCherry-Data-Sheet-SFC-v5.pdf); [CGS: Joseph Abboud (PDF)](https://www.cgsinc.com/sites/default/files/media/resources/pdf/CGS_BC_Joseph_Abboud.pdf)
- **WFX Smart Factory:** es un MES para moda con control de producción en vivo (salida, KPI, estados de órdenes, eficiencia de línea) en apps y pantallas de TV **[marketing]** — [WFX: Fashion MES](https://worldfashionexchange.com/fashion-mes-software)
- **Uphance (blog):** recomienda que la fábrica actualice directamente desde un portal móvil con «one-tap milestone entries», con email o WhatsApp como respaldo. «The coordinator stops being a data-entry clerk and becomes an exception manager» — [Uphance blog](https://uphance.com/blog/track-wip-across-apparel-factories/)
- **Práctica en una fábrica de confección y tejido (opinión de primera mano):** el supervisor debe poder registrar la producción «in under ~30 seconds on a modest device». Se sacaron los campos no esenciales, los pasos siguen el orden físico y se pide confirmación antes de guardar. Un mismo identificador acompaña al material por todas las etapas — [DEV Community: Building an in-house garments ERP](https://dev.to/mominali/building-an-in-house-garments-erp-lessons-from-the-factory-floor-2l0d)

### Inferences
- La disciplina mínima viable que comparten estos sistemas es registrar el **arranque** (para que la orden pase sola a «en progreso») y el **cierre con cantidad buena**, más la merma si la hay. Los pasos intermedios son opcionales o se infieren (milestone, backflush, «finish as planned»).
- Las tarjetas de bulto con terminal (BlueCherry) responden a pago a destajo y a volumen de planta. No hay evidencia de que ese costo de captura se justifique en lotes de 16–156 prendas.

### Gaps
- No encontré una guía publicada de APICS/ASCM con una «disciplina mínima de registro para talleres pequeños». La definición formal de «count point» del APICS Dictionary no se pudo verificar; solo aparecen las definiciones de Oracle y SAP.
- No verifiqué si las apps de piso de Katana y Odoo leen códigos QR o de barras de la orden (traveler) para abrir la tarjeta.

---

## 5. Hacer para stock o hacer contra pedido: cómo se vincula la orden con su destino al crearla

### Takeaway
En todos los sistemas el vínculo se fija **al crear** la orden y trae la fecha con él. Katana tiene dos tipos de MO y la de pedido queda «permanently linked» a la venta. Odoo saca la fecha límite de la venta (MTO) o del lead time (reposición). Business Central reserva y rastrea la orden hasta su origen solo si nace de la planificación o de una venta. AIMS360 asigna pedidos de clientes contra la producción.

### Cited Findings
- **Katana:** las MO son make-to-order o make-to-stock. La MO creada con el botón «Make to order» en la pantalla Sell queda vinculada sola a la venta y «permanently linked». La prioridad se sincroniza en ambos sentidos y la cantidad de una MO MTO vinculada no se puede cambiar **[resumen de búsqueda]** — [Katana: Make to order workflow](https://support.katanamrp.com/en/articles/5908804-make-to-order-workflow); [Katana: Manufacturing orders](https://support.katanamrp.com/en/articles/5914371-manufacturing-orders). La API tiene `linked_manufacturing_order_id` en la línea de venta y un endpoint para desvincular sin borrar ninguna de las dos órdenes — [Katana API: unlink MO](https://developer.katanamrp.com/reference/unlinkmanufacturingorder)
- **Katana:** en MTO, la cantidad completada en parcial no puede pasar de lo que pide la venta — [Katana: Partially completing a MO](https://support.katanamrp.com/en/articles/5914314-partially-completing-a-manufacturing-order)
- **Odoo 18:** la fecha límite de la MO sale de la fecha de entrega de la venta (MTO) o de hoy más el Manufacturing Lead Time (reposición). Creada a mano, queda vacía — [Odoo 18: Delayed MOs](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/reporting/delayed.html)
- **Business Central:** las órdenes se reservan y rastrean solas hasta su origen cuando se crean desde Planning Worksheet, Sales Order Planning, Order Planning o Replan. «If you create production orders by other means, they aren't automatically reserved and tracked.» En MTO es típico crear la orden Released apenas se ingresa la venta — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
- **AIMS360:** «Customer orders can be allocated against that production», y las unidades terminadas entran al inventario desde donde se despachan esos pedidos — [AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)
- **ApparelMagic:** sus compras por pedido crean «a direct connection between customer demand and your purchasing activities» **[marketing]** — [ApparelMagic](https://apparelmagic.com/apparel-manufacturing/)
- **Uphance (blog):** recomienda registrar, junto al WIP, el compromiso aguas abajo (minorista o venta directa) y la ventana de despacho — [Uphance blog](https://uphance.com/blog/track-wip-across-apparel-factories/)

### Inferences
- En los sistemas revisados, el destino se modela como **origen de la demanda** (venta, regla de reposición, plan). No encontré un campo «sede o tienda destino» en la orden de producción: el destino físico lo decide el almacén donde entra el terminado o la transferencia posterior.

### Gaps
- No encontré documentación sobre órdenes de producción con destino a varias tiendas (reparto por sede al crearla) en ninguno de los sistemas.
- La página de MTO de Odoo 18 devolvió 404, así que no está verificado el campo exacto que muestra el vínculo (Source/origin).

---

## 6. Planificación de capacidad liviana para equipos chicos

### Takeaway
Lo más cercano a «carga semanal contra capacidad semanal» es la **Weekly throughput** de Katana: horas productivas por semana del taller, por ejemplo 3 personas × 33 h = 99 h. Con el tiempo planificado por producto, Katana calcula la fecha límite de cada orden y la contrasta con lo real de los últimos 7 días. Odoo y MRPeasy usan centros o estaciones de trabajo con Gantt. AIMS360 declara que **no** calcula capacidad.

### Cited Findings
- **Katana:** la weekly throughput es «the total number of productive hours your workshop can use for production operations in a typical week», sin pausas ni tiempo administrativo. Ejemplo: 3 × 33 = 99 h. Se configura en Make ‣ Configure deadlines ‣ «Calculate production deadlines». Junto con el tiempo planificado por producto, estima cuándo termina cada MO. La ventana muestra «Last 7 days actual» (horas reales de las MO completadas la semana pasada) para recalibrar — [Katana: How to set the weekly throughput](https://support.katanamrp.com/en/articles/5914334-how-to-set-the-weekly-throughput)
- **Odoo:** los centros de trabajo sirven para «track costs, make schedules, plan capacity, organize equipment, and track efficiency». Por defecto usan un horario de 40 h por semana. Hay vista Gantt de planificación por centro de trabajo — [Odoo docs (master): Work centers](https://www.odoo.com/documentation/master/applications/inventory_and_mrp/manufacturing/advanced_configuration/using_work_centers.html); [Odoo 18: Work centers](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/advanced_configuration/using_work_centers.html)
- **Odoo:** un módulo de terceros afirma que «Standard Odoo schedules production with infinite capacity» **[afirmación de un tercero que vende el arreglo]** — [Odoo Apps: finite_capacity_scheduler 18.0](https://apps.odoo.com/apps/modules/18.0/finite_capacity_scheduler)
- **MRPeasy:** por defecto programa hacia adelante, en el primer hueco con materiales y estaciones libres. Las estaciones (máquina, banco, mesa) definen la capacidad y se agrupan. Hay Gantt por orden y por estación, y al arrastrar una orden revisa materiales y capacidad. La programación hacia atrás es del plan Enterprise **[página de producto]** — [MRPeasy: Production scheduling](https://www.mrpeasy.com/production-scheduling)
- **Business Central:** las órdenes planificadas y firmes muestran la carga por centro de trabajo o centro de máquina. La planificación de abastecimiento se corre «typically once a week» — [MS Learn: About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
- **AIMS360:** dice explícitamente que no programa máquinas ni líneas y que no calcula la capacidad de la fábrica — [AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)
- **Uphance:** su ficha del módulo de producción menciona un «capacity calendar» **[marketing, resumen de búsqueda]** — [Uphance: Production management](https://uphance.com/production-management/)

### Inferences
- Para un taller de 3–5 personas, el modelo de Katana (una sola cifra de horas por semana, más el tiempo estándar por prenda, más la comparación con lo real) es el único documentado que no exige modelar centros de trabajo ni secuenciar.

### Gaps
- No encontré guías de proveedor que *recomienden* explícitamente carga contra capacidad semanal en lugar de programación finita para equipos chicos. El de Katana es un diseño, no una recomendación escrita.
- No se confirmó si la programación de MRPeasy es finita de verdad: su FAQ «What is finite resource scheduling?» no se pudo leer.

---

## 7. Guías o casos publicados de adopción en talleres de confección pequeños: qué falla y qué funciona

### Takeaway
No encontré estudios rigurosos sobre talleres de confección de menos de 10 personas. Las fuentes disponibles son de proveedores o de practicantes, y coinciden en tres cosas. Falla la captura que frena al operario: la abandonan. Falla el reporte en lote, que va 48–72 h atrás de la realidad. Y fallan las herramientas paralelas (WhatsApp, hojas de cálculo). Funciona registrar por evento, con un toque o en menos de 30 s, y un coordinador que gestiona excepciones en vez de digitar.

### Cited Findings
- El riesgo subestimado es la gente: pasar del hábito y las hojas de cálculo al registro explícito. Las herramientas que frenan al operario se abandonan. Antes del sistema: lotes perdidos entre tejido y teñido porque «the system of record is a notebook». Lo que sirvió: observar el piso antes de programar, registrar en menos de 30 s, un solo identificador por material en todas las etapas, y registrar la entrega entre áreas en un solo paso sin volver a digitar **[opinión de primera mano, sin métricas]** — [DEV Community (Momin Ali)](https://dev.to/mominali/building-an-in-house-garments-erp-lessons-from-the-factory-floor-2l0d)
- Uphance (2026-07-06): critica la actualización en lote de los lunes; cada hito debería verse el mismo día que se registra. «Status calls and WhatsApp threads are not tracking; they are archaeology.» El tracker va 48–72 h atrás de la realidad, y los atrasos los descubre ventas, no producción. Una o dos fábricas se manejan en hoja de cálculo «if the styles are simple and the ship windows are forgiving»; «Three factories is a job» **[blog de proveedor]** — [Uphance blog](https://uphance.com/blog/track-wip-across-apparel-factories/)
- Unionwear (confección, EE. UU.): migró a un ERP en la nube (Rootstock, en vivo desde enero de 2014) por duplicación de esfuerzo y falta de integración. Planeaba que los operarios reportaran producción desde cualquier dispositivo con Wi-Fi, incluidos rendimiento y tela usada, pero era un plan a futuro y no se reporta el resultado [versión antigua: ~2014] — [CIO: How cloud ERP gave a manufacturing operation a boost](https://www.cio.com/article/246381/how-cloud-erp-gave-a-manufacturing-operation-a-boost.html)
- MRPeasy (blog de proveedor): uno de los errores más grandes de los fabricantes chicos es subestimar la capacitación inicial y continua, porque «low-quality data inevitably leads to low-quality outcomes» — [MRPeasy: ERP implementation mistakes](https://www.mrpeasy.com/blog/erp-implementation-mistakes/)
- SAP (guía para pymes): la resistencia puede descarrilar la implementación; el personal necesita capacitación y comunicación **[marketing]** — [SAP: ERP for small manufacturing companies](https://www.sap.com/resources/erp-for-small-manufacturing-companies)
- En empresas grandes también pasa: los operarios dejan órdenes en PCNF/PDLV y se tapan con TECO **[resumen de búsqueda]** — [SAP Community](https://community.sap.com/t5/enterprise-resource-planning-blog-posts-by-members/do-you-whitewash-your-production-orders/ba-p/13491754)
- BlueCherry en JA Apparel reemplazó los tickets manuales de trabajo en costura por tarjetas de bulto con terminal **[caso del proveedor]** — [CGS: Joseph Abboud (PDF)](https://www.cgsinc.com/sites/default/files/media/resources/pdf/CGS_BC_Joseph_Abboud.pdf)

### Inferences
- El patrón de falla de CAYLA (se registra en ráfagas y después nada; una etapa que nunca se registra) coincide con lo que describen las fuentes: registro en lote, desfasado y sin un responsable de las excepciones.

### Gaps
- No encontré estudios académicos ni casos documentados de talleres de confección de 3–10 personas que hayan adoptado un MRP (ni en Perú ni en Latinoamérica).
- No encontré guías de proveedor dirigidas a «microtalleres».

---

## 8. Lo adaptable a un taller de 3–5 personas

### Takeaway
Doce patrones concretos que aparecen en los sistemas revisados y que no exigen la infraestructura de una planta grande. Es una lista de lo observado, no un diseño para CAYLA.

### Cited Findings
1. **Ponerle nombre y contador al «terminada, falta cerrar».** Odoo tiene el estado `to_close` y un contador `count_mo_to_close` en su tablero. MRPeasy muestra Paused cuando la última operación terminó y la orden no se finalizó — [Odoo stock_picking.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/stock_picking.py); [MRPeasy: Manufacturing Orders](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/)
2. **Que el cierre lo haga quien termina el último paso.** Odoo pone «Close Production» en la tarjeta de la última WO; Katana pasa la MO a Done sola al completar todas las operaciones; el Internet-kiosk de MRPeasy finaliza al reportar la última operación — [Odoo Shop Floor](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html); [Katana](https://support.katanamrp.com/en/articles/5914345-production-operation-statuses); [MRPeasy](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)
3. **Que un encargado pueda «cerrar como planificado».** MRPeasy da por reportadas las operaciones pasadas con sus tiempos estimados y marca lo que falta con una nota. Business Central registra la salida esperada al pasar a Finished (flujo hacia atrás) — [MRPeasy: MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/); [MS Learn](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)
4. **Registrar solo hitos y que los pasos previos se den por hechos.** Así funcionan el milestone de SAP, el reporting point de SAP y las operaciones sin count point de Oracle, que van con backflush — [SAP Help 4.7](https://help.sap.com/saphelp_470/helpdata/en/b1/c04d69439a11d189410000e829fbbd/content.htm); [Oracle](https://docs.oracle.com/cd/A60725_05/html/comnls/us/bom/rtgref01.htm)
5. **El paso «iniciar» mueve el estado.** En Odoo, MRPeasy y Katana, la orden pasa sola a «en progreso» con el primer inicio de operación; nadie cambia el estado a mano — [Odoo mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py); [MRPeasy](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/); [Katana](https://support.katanamrp.com/en/articles/5914345-production-operation-statuses)
6. **Cantidad prellenada.** El botón «# Units» de Odoo llena la cantidad completa; Katana prellena ingredientes y tiempos y pide confirmar solo si algo difiere — [Odoo Shop Floor](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html); [Katana: Completing a MO](https://support.katanamrp.com/en/articles/5914331-completing-a-manufacturing-order)
7. **Avance parcial por cantidad, no por casilla.** AIMS360 mueve 600 de 1 000 de corte a costura, por talla y color. Katana pasa a «Partially complete» y lo terminado entra a stock — [AIMS360](https://www.aims360.com/features-integrations/production-process-tracking); [Katana](https://support.katanamrp.com/en/articles/5914314-partially-completing-a-manufacturing-order)
8. **Merma: reportar solo las buenas, o las malas como otra salida.** Así lo hacen MRPeasy, Odoo (scrap con ubicación de merma), AIMS360 (almacén de dañados) y Business Central (cerrar sin salida castigando el WIP) — [MRPeasy](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/); [Odoo Shop Floor](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html); [AIMS360](https://www.aims360.com/features-integrations/production-process-tracking); [MS Learn](https://learn.microsoft.com/en-gb/dynamics365/business-central/production-cancel-production-orders-that-have-consumption)
9. **Fecha límite que nunca nace vacía.** Odoo la toma de la venta (MTO) o del lead time (reposición); Katana la calcula con la capacidad semanal — [Odoo: Delayed](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/reporting/delayed.html); [Katana: Weekly throughput](https://support.katanamrp.com/en/articles/5914334-how-to-set-the-weekly-throughput)
10. **Capacidad en una sola cifra.** Horas productivas por semana (personas × horas) más el tiempo estándar por prenda, comparado con las «Last 7 days actual» — [Katana](https://support.katanamrp.com/en/articles/5914334-how-to-set-the-weekly-throughput)
11. **Cada etapa puede tener su contratista y recibir por tandas** (servicios tercerizados). En AIMS360 cada etapa tiene un proveedor preferido o abierto, y se recibe en parcial contra el trabajo — [AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)
12. **Registrar por evento en menos de 30 s, con los pasos en el orden físico.** El coordinador pasa a gestionar excepciones (on track, at risk, slipped) en vez de digitar — [DEV Community](https://dev.to/mominali/building-an-in-house-garments-erp-lessons-from-the-factory-floor-2l0d); [Uphance blog](https://uphance.com/blog/track-wip-across-apparel-factories/)

### Inferences
- Ningún sistema revisado resuelve de fábrica el caso «28 días sin actividad»: el atraso que detectan es contra una fecha. Una alerta por antigüedad de la última actividad habría que construirla. La pieza de datos para hacerlo existe en todos: el último inicio o fin de operación registrado.
- Un paso que nunca se registra (como el ploteo en CAYLA) es el caso de manual para tratarlo como operación **sin punto de conteo**: se da por hecho cuando se registra el siguiente hito (patrón de milestone o backflush). La otra opción es sacarlo de la ruta.

### Gaps
- No se investigó la subcontratación nativa de Odoo («Subcontracting») ni la de Business Central, que modelan pasos tercerizados con un servicio de por medio.
- No hay evidencia publicada de qué tan bien funcionan estos patrones en talleres de 3–5 personas: son diseños de producto, no resultados medidos.
