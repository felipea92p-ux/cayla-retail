# Darle destino a cada prenda terminada

Los programas líderes para fábricas y talleres de confección resuelven el problema del Taller de CAYLA con dos ideas que hoy le faltan al ERP: **le ponen nombre y contador al momento «terminada pero sin cerrar»** y **tratan el primer reparto de un modelo nuevo como un proceso distinto de la reposición**. Odoo llama «To Close» a la orden con todos sus pasos hechos, MRPeasy la deja en «Paused» si nadie la finaliza y SAP separa «producción confirmada» de «orden cerrada». La OP-6 de CAYLA, con 156 prendas, los cinco pasos hechos desde el 17-nov y sin «Pasar al stock», está exactamente en ese estado, solo que sin nombre ni aviso. En el almacén, SAP, Oracle, Nextail y Zara reparten lo nuevo «empujándolo» con una regla fija o con productos parecidos, sin esperar ventas, y guardan el resto como una reserva con nombre y fecha de liberación. El motor de CAYLA (`repartirFalta`) solo «tira» cuando hay ritmo de venta, así que por diseño devuelve cero para las **139 prendas de 3 modelos nuevos que llevan 27 días quietas en el Taller**; además, la etapa `terminada` las esconde de Vender y del Catálogo, y ninguna sede las pide. A CAYLA no le falta un modelo estadístico. Le falta que **cada prenda del Taller lleve una decisión registrada**: va a tal sede, se guarda hasta tal fecha o queda libre para reponer. Esa decisión depende de números que solo Felipe puede fijar: qué sede recibe primero lo nuevo, cuántas unidades por talla y cuánto se queda en el Taller. La venta mayorista a otras tiendas se ordena en todos los sistemas con un solo «disponible» por talla (lo físico menos lo comprometido) y una regla escrita de quién gana cuando falta. En Perú exige además factura y guía de remisión con motivo «Venta» desde un establecimiento declarado en el RUC, y hoy el Taller no tiene dirección fiscal en el sistema: por eso es el último paso, no el primero. La adopción va en siete pasos verificables; los tres primeros se calculan con datos que el ERP ya guarda.

*Cómo leer este informe.* Las cifras de CAYLA salen de `00-flujo-actual.md`, medidas en producción el 2026-12-02. Envejecen: hay que volver a medirlas antes de actuar. En las fuentes de afuera:

- **[marketing]**: lo que un proveedor afirma de su propio producto, sin verificación independiente.
- **[solo resumen del buscador]**: una frase vista en el resultado de búsqueda, sin abrir la página completa.
- **[versión antigua]**: documentación anterior a la versión vigente del producto.
- **[inferencia]**: una conclusión de este informe que ninguna fuente dice tal cual.

Lo que va sin marca es documentación técnica del proveedor o un artículo académico leído directamente. La ruta de pasos de la orden, la tercerización por paso, la tela y el costeo ya se estudiaron en `docs/investigacion/2026-10-13-produccion-rediseno/README.md` y `docs/investigacion/2026-10-16-ordenes-de-produccion-proceso-real/README.md`, y se decidieron en ADR-0400 y ADR-0551. Aquí no se repiten.

## La orden terminada sin cerrar tiene nombre en todos los sistemas

Todos los programas revisados separan dos momentos: **«se terminó de fabricar»** y **«se cerró y entró al stock»**. Saben que entre uno y otro se traban las órdenes, y por eso le ponen nombre a ese hueco. En Odoo 18 la orden pasa sola al estado «To Close» cuando todas sus operaciones están hechas, y el tablero de fabricación trae un contador propio de órdenes en ese estado ([Odoo 18, mrp_production.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/mrp_production.py); [Odoo 18, stock_picking.py](https://github.com/odoo/odoo/blob/18.0/addons/mrp/models/stock_picking.py)). MRPeasy deja la orden en «Paused» cuando quien hizo la última operación pulsó «Finish» sin finalizar la orden ([MRPeasy, Manufacturing Orders](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/)). SAP S/4HANA distingue «última operación confirmada» y «todo lo terminado ya entró al almacén» del cierre técnico **[solo resumen del buscador]** ([SAP Learning, estados de la orden](https://learning.sap.com/courses/manage-production-orders-in-sap-s-4hana-manufacturing/stating-the-functionality-of-system-and-user-statuses)). Business Central exige pasar la orden a «Finished» para cerrar el ciclo del costo ([Microsoft Learn, About production orders](https://learn.microsoft.com/en-us/dynamics365/business-central/production-about-production-orders)).

| Sistema | Cómo llama a «terminada, falta cerrar» | Qué la saca de ahí |
|---|---|---|
| Odoo 18 | «To Close», con contador en el tablero | El botón «Close Production» en la tarjeta del último paso |
| MRPeasy | «Paused» (última operación hecha, orden sin finalizar) | «Finish production»; en el kiosco, reportar la última operación la cierra sola |
| Katana | No existe: al completar todas las operaciones, la orden pasa sola a «Done» | Automático, salvo productos con lote |
| SAP S/4HANA | Confirmada y entregada, antes del cierre técnico | El cierre técnico, a mano |
| Business Central | «Released» con salida registrada | La acción «Change Status» a «Finished» |
| CAYLA hoy | Sin nombre ni contador | «Pasar al stock» (`cerrar_produccion`), que nadie pulsó en la OP-6 en 15 días |

**La OP-6 es el caso de manual.** No es que a CAYLA le pase y a los grandes no. Una entrada de la comunidad de SAP describe que las órdenes que la gente de planta deja a medias se «blanquean» con el cierre técnico **[solo resumen del buscador; la página devolvió 403]** ([SAP Community](https://community.sap.com/t5/enterprise-resource-planning-blog-posts-by-members/do-you-whitewash-your-production-orders/ba-p/13491754)). La diferencia es que ellos lo ven en un contador y CAYLA no.

Los sistemas achican ese hueco de dos maneras:

- **Cierre automático.** Katana y el kiosco de MRPeasy cierran la orden solos al completarse la última operación ([Katana, Production operation statuses](https://support.katanamrp.com/en/articles/5914345-production-operation-statuses)).
- **Cierra quien termina.** Odoo pone el botón de cierre en la tarjeta del último paso, así que la persona que termina es la que cierra ([Odoo 18, Shop Floor](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/shop_floor/shop_floor_overview.html)).

A CAYLA le conviene la segunda **[inferencia]**. «Pasar al stock» pide las prendas buenas por talla y color, y lleva el costo real al costo promedio de la prenda: es un momento que necesita una persona. Hasta Katana, que cierra solo, se detiene y pide confirmar cuando lo producido no coincide con lo planeado ([Katana, Completing a MO](https://support.katanamrp.com/en/articles/5914331-completing-a-manufacturing-order)).

**El atraso, en cambio, los sistemas solo lo miden contra una fecha, y en CAYLA ninguna orden la tiene.**

- **Odoo.** El contador «Late» cuenta solo las órdenes confirmadas cuya fecha de inicio ya pasó. Una orden en curso sin movimiento hace un mes no aparece como atrasada, solo como «en progreso». La fecha límite no es obligatoria: Odoo la llena sola con la fecha de la venta cuando se fabrica contra pedido, o con «hoy más el tiempo de fabricación» cuando se repone. Una orden creada a mano queda sin fecha ([Odoo 18, Delayed MOs](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/reporting/delayed.html)).
- **Katana.** Puede calcular la fecha sola con la capacidad semanal del taller **[solo resumen del buscador]** ([Katana, production deadlines](https://support.katanamrp.com/en/articles/5914341-managing-production-deadlines)).

Las dos rutas evitan depender de que alguien escriba la fecha. Eso explica algo que se ve en CAYLA: las casillas de fecha, destino y motivo existen desde el 5-nov y nadie las llenó en ninguna orden **[inferencia]**.

**Ningún sistema revisado trae de fábrica un aviso de «N días sin avance»**, y no hay fuente que lo confirme ni lo descarte. Es justo lo que le falta a CAYLA:

- la OP-5 se cortó el 30-oct y lleva 33 días sin nada después;
- la OP-7 lleva 28 días sin un solo avance.

El dato para construirlo ya existe: `produccion_avances` guarda cada «Terminé N» con su `hecho_en` y su `created_at`. La pieza no tiene que inventar nada; solo tiene que mirar la última fecha **[inferencia]**.

El blog de un proveedor de software de confección describe el mismo patrón de falla. Cuando el avance se carga en tandas, el registro va 48 a 72 horas atrás de la realidad, y los atrasos los descubre ventas, no producción **[marketing: blog de Uphance, 2026-07-06]** ([Uphance, Track WIP across apparel factories](https://uphance.com/blog/track-wip-across-apparel-factories/)). CAYLA registró todo en tres rachas (27–30 oct, 4–5 nov, 17 nov) y después se detuvo. Es la misma forma.

**Capturar menos, no más.** Las técnicas documentadas para que la gente del taller registre poco coinciden en una idea: se registra un hito y los pasos de antes se dan por hechos.

- **SAP.** Al confirmar una operación marcada como hito, se confirman solas las anteriores **[versión antigua: ayuda 4.7, confirmada en el curso actual de S/4]** ([SAP Help, Milestone confirmation](https://help.sap.com/saphelp_470/helpdata/en/b1/c04d69439a11d189410000e829fbbd/content.htm)).
- **Oracle.** Las operaciones que no son «punto de conteo» se descuentan solas **[versión antigua]** ([Oracle BOM, Routings](https://docs.oracle.com/cd/A60725_05/html/comnls/us/bom/rtgref01.htm)).
- **MRPeasy.** Tiene «Finish production as planned»: un encargado de producción cierra aunque falten operaciones por reportar, y lo que falta queda marcado con una nota ([MRPeasy, MO Details](https://www.mrpeasy.com/resources/user-manual/production-planning/manufacturing-orders/details/)).
- **Una fábrica de confección y tejido.** Quien construyó su sistema interno cuenta que el registro tenía que tomar menos de 30 segundos en un aparato modesto, o la gente lo abandonaba **[opinión de primera mano, sin métricas]** ([DEV Community](https://dev.to/mominali/building-an-in-house-garments-erp-lessons-from-the-factory-floor-2l0d)).

El **Ploteo**, que nunca se marca aunque el Corte sí, es el caso de libro de una operación que no debería ser punto de conteo. Pero ADR-0551 lo hace nacer como servicio cobrado por orden. Sacarlo de la ruta borraría también su cobro; darlo por hecho al registrar el Corte conserva la línea **[inferencia]**.

El paso «ojal_y_boton» de la OP-7, gemelo del «ojales_botones» del catálogo, tiene una causa concreta. La regla que vigila el alta de un proceso nuevo (`problemaDeNombreDeProceso`, en `apps/web/lib/procesos-reglas.ts:30-36`) solo rechaza un nombre idéntico una vez quitados tildes y espacios. Por eso «Ojal y botón» pasa al lado de «Ojales y botones». El remedio ya existe en el repo: la regla «Existe también» (ADR-0576, `existentesParecidos`).

La **planificación de capacidad** puede esperar. La versión más liviana documentada es la de Katana: horas productivas por semana del taller, por ejemplo 3 personas × 33 horas = 99 horas, más el tiempo estándar por prenda, comparado con las horas reales de los últimos 7 días ([Katana, weekly throughput](https://support.katanamrp.com/en/articles/5914334-how-to-set-the-weekly-throughput)). Pero en el Taller no se abre una orden nueva desde el 4-nov. El cuello hoy no es la capacidad: es cerrar y repartir **[inferencia]**. Las tarjetas por bulto con lector en cada operación de BlueCherry responden al pago a destajo de plantas grandes **[marketing]** ([CGS, BlueCherry Shop Floor Control](https://www.cgsinc.com/node/1393)), y nada justifica ese costo con lotes de 16 a 156 prendas.

## El primer reparto de lo nuevo no espera ventas

Todos los sistemas de asignación separan dos procesos:

- **La asignación** (en inglés, *push*: empujar) reparte una cantidad fija. Es típica de un producto nuevo.
- **La reposición** (*pull*: tirar) reacciona a la venta.

SAP enumera los casos de empuje: la **primera distribución de un artículo nuevo**, el stock remanente y la moda de una sola vez. Los resuelve con cifras decididas en el centro, sin conocer el requerimiento de cada tienda **[versión antigua: ayuda 4.6C]** ([SAP Help, Quantity Allocation (Push)](https://help.sap.com/saphelp_46C/helpdata/EN/06/ca988bb79d11d28cb5080009d10d9a/content.htm)). Blue Yonder dice combinar empuje para lo nuevo y la escasez, y tirón para la demanda continua **[marketing]** ([Blue Yonder](https://info.blueyonder.com/retail-planning-category-management/what-is-allocation-and-replenishment)). Zara usa dos modelos distintos: uno para el envío inicial de lo nuevo y otro para la reposición semanal ([Gallien et al., Operations Research 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html); [Caro y Gallien, MIT](https://dspace.mit.edu/handle/1721.1/39810)).

**Un motor que solo reacciona al ritmo de venta es la mitad «tirón» sin la mitad «empuje»: por diseño, nunca propone el primer envío** **[inferencia]**. Ese es el motor de CAYLA:

- `repartirFalta` (`apps/web/lib/produccion-decision-reglas.ts:129-134`) devuelve 0 para trasladar y 0 para producir cuando el modelo no tiene ritmo.
- El modelo cae en «Sin ventas todavía».
- El botón «Llevar a tienda» de `HojaModelo.tsx` solo aparece si hay una cantidad sugerida.
- A eso se suma la regla de visibilidad de ADR-0551 (decisión 8, `fn_producto_etapa`): una prenda `terminada` no se ve en Vender, en el Catálogo ni en la tienda web hasta que llegue a una sede.

El círculo queda cerrado: nadie la ve, nadie la pide, y el motor espera ventas que solo pueden ocurrir después del primer envío.

**Asignar sin historia no exige un modelo estadístico.** Las fuentes muestran tres maneras, de la más pesada a la más liviana:

- **Pronóstico.** Nextail arma el «First Allocation» con un pronóstico por talla, tienda y día, hecho con **productos comparables** y **grupos de tiendas parecidas**. Su propia ayuda admite que ese pronóstico no es muy preciso, pero sirve para repartir **[solo resumen del buscador]** ([Nextail, First allocation forecast](https://help.nextail.co/en/first-allocation-algorithm-part-i-forecast); [Nextail, Introduction to First Allocation](https://help.nextail.co/en/introduction-to-first-allocation)).
- **Productos parecidos.** El módulo de Oracle para artículos nuevos sugiere **tres «like items»** (productos parecidos) por cada artículo nuevo y permite ponderarlos **[solo resumen del buscador]** ([Oracle IPO, New Item](https://docs.oracle.com/en/industries/retail/retail-inventory-planning-optimization-cloud/24.1.101.0/ipoim/appendix-new-item-configuration-guide.htm)). En Zara, los comparables **los elegían los compradores**, no una máquina ([UNC Kenan-Flagler](https://www.kenan-flagler.unc.edu/news/thats-sooo-last-week/)).
- **Regla fija.** Oracle Allocation tiene el método «Corporate»: reglas fijas, sin estacionalidad, como «semanas de stock ideales» por tienda ([Oracle Retail Allocation, Overview](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm)).

Esa regla fija es la puerta de entrada para una marca de tres sedes. Toolio vende la misma idea como «push all» (sembrar todas las tiendas al lanzar) frente a «hold back» (guardar profundidad para perseguir a los ganadores), con valores por defecto guardados para no decidir cada vez desde cero **[marketing]** ([Toolio](https://www.toolio.com/initial-allocation-product-launch)).

**Cuánto mandar** también tiene forma publicada, aunque no número:

- **Cobertura.** Para Nextail, el primer envío debe cubrir la demanda **hasta que llegue la primera reposición**: los días de cobertura tienen que ser al menos el tiempo de traslado más el periodo entre envíos, o la tienda queda vacía antes de que llegue lo siguiente ([Nextail, Allocation timeline](https://help.nextail.co/en/allocation-timeline-and-cycles)).
- **Corrida mínima.** El mínimo de exhibición se expresa como unidades mínimas más un porcentaje mínimo de la curva de tallas. El ejemplo publicado es un pantalón con 5 unidades y 45 % de la curva: 5 unidades de XL no lo cumplen. Una variante es «número de tallas menos 3»: con 5 tallas, 2 unidades.
- **Advertencia.** Si el stock no alcanza para cumplir ese mínimo, el sistema puede no mandar nada a esa tienda, aunque haya demanda ([Nextail, Display Conditions](https://help.nextail.co/en/visual-rules)).
- **Talla clave.** En Zara, una referencia sale de exhibición cuando se agota una de sus tallas clave ([Caro y Gallien, MIT](https://dspace.mit.edu/handle/1721.1/39810)).

Para un taller que entrega por unidad, el «paquete» útil no es una caja cerrada: es la **corrida mínima de tallas por sede** **[inferencia]**.

Con las cifras de CAYLA, solo para dimensionar **[inferencia]**: 139 prendas entre 3 modelos son unas 46 por modelo. Una siembra de 5 por modelo en cada sede usa 15 por modelo (un tercio) y deja unas 31 en el Taller como reserva. La regla «tallas menos 3» daría apenas 2 por modelo y sede, es decir, dos tallas sueltas: demasiado poco para exhibir. Ninguna fuente da el número correcto para CAYLA; solo la forma de la regla.

Y hay un dato propio que pesa en el «a dónde»: **el 98 % de las prendas vendidas en los últimos 30 días salió de Trujillo (69 %) y Arequipa (29 %), y el Taller está en Lima** (producción, solo lectura, 2026-12-02; `docs/datos/15-COMO-OPERA-CAYLA.md`, R-32, lo estimaba en cerca del 80 %). Dejar lo nuevo en Lima porque queda cerca contradice dónde están los clientes **[inferencia]**.

**Quién decide.** El caso Zara deja una lección directa:

- **Antes:** los encargados de tienda recibían cada semana la oferta del almacén y pedían por talla. Como su paga y su carrera dependían de la venta de su tienda, pedían de más. El equipo del almacén recortaba los pedidos a mano.
- **Desde 2007:** un modelo central decide con esos pedidos **más** la venta pasada **[solo extracto del artículo]** ([Caro y Gallien, Operations Research 2010](https://core.ac.uk/download/4404451.pdf)).
- **Resultado:** el nuevo proceso subió la venta entre 3 y 4 % en el experimento de campo ([Caro et al., Interfaces 2010](https://ideas.repec.org/a/inm/orinte/v40y2010i1p71-84.html)). Las cifras en dólares difieren entre los dos artículos; el porcentaje coincide.

En CAYLA, el pedido de la encargada de sede sería un insumo y la decisión sería central, de Felipe **[inferencia]**. Hoy ni siquiera existe el insumo: la etapa `terminada` le esconde el modelo a la sede. Que las encargadas vean lo nuevo del Taller antes de que llegue, sin poder venderlo, cambia la decisión 8 de ADR-0551, y eso lo decide Felipe.

**El destino en la orden** es la última pieza de esta sección.

- **Lo que permiten los sistemas.** Oracle acepta una orden de compra como origen de un reparto, así el siguiente movimiento se conoce antes de que llegue la mercadería ([Oracle Retail Allocation, Overview](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm)). SAP parte una misma recepción, por ejemplo 100 piezas: 60 se despachan directo y 40 se guardan **[versión antigua]** ([SAP Help, Processing Methods](https://help.sap.com/saphelp_46c/helpdata/en/86/37e613f09b11d18ca1080009d10d9a/content.htm)).
- **Cuándo conviene cada cosa.** Un estudio académico concluye que decidir antes o después de recibir depende sobre todo de cuán incierta es la demanda ([Tang y Yan, Omega 2010](https://ideas.repec.org/a/eee/jomega/v38y2010i3-4p192-202.html)). Zara, con producción propia, reparte después de producir y desde su almacén, para decidir con la venta de los primeros días ([Gallien et al., 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html)).
- **Ningún sistema revisado tiene un campo «tienda destino» en la orden de producción.** El destino se modela como el origen de la demanda (una venta, una regla de reposición) y lo físico lo decide el almacén.

CAYLA sí tiene `producciones.tienda_destino_id` desde el 5-nov (`supabase/migrations/20261105234000_datos_al_abrir_y_cambiar_orden.sql`). Pero, por decisión expresa (P-34, P-35), es un dato que no reparte stock ni decide prioridades y no reemplaza a Traslados. La propia respuesta de Felipe a P-34 dejó abierto «cómo conviven». Un destino sin consecuencia no es una preasignación, y por eso nadie lo llena **[inferencia]**. Para una novedad, la evidencia empuja a preasignar solo la siembra. Para una reposición de algo que ya se vende, el destino al abrir es confiable **[inferencia]**.

## Lo que se queda en el almacén siempre lleva dueño y fecha

En el software de asignación, la reserva central es **un parámetro explícito**: una cantidad o un porcentaje que se aparta y no se reparte en esa vuelta.

- **Oracle** la llama «HoldBack Quantity»: se escribe al crear cada asignación y esas unidades no cuentan como disponibles para ella ([Oracle Allocation 14.1.1, cap. 3](https://docs.oracle.com/cd/E76467_01/alloc/pdf/1411/html/ug/chapter3.htm)).
- **Toolio** fija un porcentaje de reserva en la estrategia, que también sirve para apartar stock para la tienda web **[solo resumen del buscador]** ([Toolio Help, Allocation holdback](https://help.toolio.com/en/articles/8467210-allocation-holdback)).

**Nadie publica un porcentaje estándar.** Las cifras que circulan son de practicantes y piden cuidado:

- **70/30 por defecto, 80/20 en básicos y 50/50 en moda.** Hablan de cuánto **comprometer de la compra o producción** antes de la temporada, no de cuánto guardar físicamente en el almacén, y el propio autor aclara que no existe un porcentaje universal ([Eightx, 2026](https://eightx.co/blog/preseason-inventory-buying)).
- **«Guardar 15 a 25 % de una colección nueva».** Sale de un sitio espejo de baja confiabilidad y no debe usarse como referencia ([fuente no verificada](https://wairbkp.mediya.dev/?p=15997)).

Lo que sí tiene evidencia de campo es **el valor de guardar**. El estudio de Zara sobre el envío inicial de productos nuevos plantea el dilema: un primer envío grande evita perder ventas en los primeros días, y guardar en el almacén permite reponer después de ver la venta temprana. Su sistema, que pronostica, observa la venta y vuelve a repartir, se probó en todo el mundo con **34 artículos en 2012**: dio cerca de **+2 % de venta en la temporada y −4 % de unidades sin vender** al cierre ([Gallien et al., Operations Research 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html)). La nota de la universidad redondea +2,2 % y −4,3 % ([UNC Kenan-Flagler](https://www.kenan-flagler.unc.edu/news/thats-sooo-last-week/)). Qué fracción retuvo Zara en el almacén no aparece en lo que se pudo leer.

La reserva también tiene **cuándo se libera**:

- se marca para que la reposición no se la coma, se le pone una ventana (por ejemplo, la semana de lanzamiento) y lo no usado vuelve al disponible al cerrarse la ventana ([Racklify](https://racklify.com/encyclopedia/apparel-allocation-vs-replenishment-when-to-use-each/));
- lo apartado que nadie retira en su plazo «tiene que volver» al disponible ([Uphance, allocation rules](https://uphance.com/blog/what-is-an-allocation-rule-and-how-to-write-a-good-one/));
- en Nextail, lo que no fue en el envío inicial se decide en la primera y la segunda reposición ([Nextail, Allocation timeline](https://help.nextail.co/en/allocation-timeline-and-cycles)).

**La reserva no es stock olvidado: es una cantidad con nombre, decidida al repartir y con una fecha o un evento para liberarla.** El stock que se queda en el almacén sin esa decisión es justo lo que las métricas de antigüedad tratan como problema **[inferencia]**.

Esas métricas miden la edad **en días desde la recepción**:

- **Radial** lista los artículos con más de 30 días ([Radial, Aged Inventory](https://docs.radial.com/rra-help/Content/fulfillment/03-inventory/r01-aged-inventory-details.htm)).
- **Shopify** considera sana una edad de 60 a 90 días y «muerto» el stock a los 180 ([Shopify, Inventory aging report](https://www.shopify.com/retail/inventory-aging-report)).
- **ResaleAI** marca en amarillo el tramo de 91 a 180 días ([ResaleAI](https://resaleai.freshdesk.com/support/solutions/articles/154000045079-what-is-the-aging-backstock-report-)).

Ni Oracle, ni SAP, ni Blue Yonder, ni Nextail documentan una alerta de «sin asignar en el almacén» con un umbral: el umbral lo pone cada operador.

En CAYLA:

- **Las 139 prendas.** Entraron al Taller el 5-nov y **cruzan los 30 días el 5-dic**.
- **Si sale la OP-6.** Al pasar al stock, el Taller queda con **295 prendas** en la misma situación.
- **El traslado a Arequipa.** Figura «en tránsito» desde el 17-sep, hace 76 días: o llegó y nadie lo cerró, o se perdió. La edad tiene que mirar también los traslados abiertos.
- **El tiempo de traslado.** La investigación del 2026-10-16 encontró que Traslados registra cuándo se confirmó la caja, no cuándo llegó. Nadie sabe cuántos días tarda una prenda del Taller a Trujillo o a Arequipa, y ese número es justo el que pide la regla de cobertura de Nextail.

Aun sin medirlo, un taller propio a días de sus sedes, y no a meses de una fábrica lejana, hace que guardar en el Taller cueste poco. Eso favorece sembrar poco y reponer rápido. Apuntan en esa dirección el practicante, para quien un tiempo de entrega corto es lo que permite una reserva real, y el estudio de Zara, que justifica guardar en el almacén por la opción de reponer después de ver la venta **[inferencia: ninguno de los dos habla de un taller como el de CAYLA]** ([Eightx](https://eightx.co/blog/preseason-inventory-buying); [Gallien et al.](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html)).

CAYLA ya tiene, construida y en producción, la forma exacta de una reserva con dueño y fecha: el **apartado** de ADR-0141.

- **Cómo funciona.** Un segundo contador en la misma fila del stock (`stock.cantidad_apartada`), con `disponible = cantidad − cantidad_apartada`, y una tabla `apartados` que guarda para quién es y hasta cuándo.
- **Por qué se hizo así.** Su razón escrita es la misma de los sistemas de asignación: una reserva sin dueño ni fecha bloquea la prenda para siempre sin que nadie lo note. El conteo físico no se toca, y `movimientos` sigue siendo la única verdad.

Para la reserva del Taller, la forma ya existe. Lo que falta es decidir su dueño (una sede, o «reserva del Taller») y el evento que la libera **[inferencia]**.

## Vender a otra tienda exige un solo disponible por talla

No hay una fórmula única de «disponible para vender» (ATS, del inglés *available to sell*), pero todas comparten el mismo esqueleto: **lo físico menos lo comprometido**, y a veces **más lo que entra con fecha**.

- **ApparelMagic** publica sus fórmulas en su propio blog. «Disponible ya» es el inventario menos los pedidos abiertos. El ATS suma la producción en curso y lo que viene en camino ([ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)).
- **JOOR**, una plataforma de pedidos mayoristas, define lo comprometido como lo ya asignado a mayoristas, a la venta directa y a otros canales, y recomienda una sola fuente central de inventario para todos ([JOOR, 2026](https://www.joor.com/insights/ats-inventory-real-time-visibility-wholesale)).
- **Uphance** propone un ATS distinto por canal: al de venta directa le resta lo comprometido al mayorista dentro de su ventana de despacho y las **reservas para reponer** **[blog del proveedor]** ([Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)).
- **SAP Business One** calcula lo disponible a la fecha pedida **[versión antigua: ayuda 9.2]** ([SAP B1 Help](https://help.sap.com/saphelp_sbo92/helpdata/en/44/fd93c593202463e10000000a1553f7/content.htm)).

El cálculo es siempre **por talla y color**. AIMS360 lo dice expresamente: un pedido cubierto a nivel de modelo puede estar descubierto en la talla M ([AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)).

Los sistemas distinguen **tres estados de una misma prenda física**:

- **reservada**: cuenta contra el disponible, pero se puede soltar;
- **asignada a una línea**: comprometida por talla, todavía sin separar;
- **separada en el almacén**.

**El stock solo baja con el despacho o la factura.** En ApparelMagic, el inventario es lo recibido más lo devuelto menos lo despachado ([ApparelMagic](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)). Odoo reserva al confirmar, a mano o N días antes de la entrega, según el tipo de operación, y eso vale también para los traslados internos ([Odoo 18, Reservation methods](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/shipping_receiving/reservation_methods.html)). Business Central permite reservar contra el inventario o contra una orden de producción que todavía no termina ([Microsoft Learn, reservar artículos](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)). Es el mismo principio que CAYLA ya sigue: `movimientos` es la única verdad, solo la salida mueve el saldo, y la reserva vive aparte, como el apartado **[inferencia]**.

**Quién gana cuando falta** se resuelve con tres mecanismos, de menor a mayor complejidad **[inferencia]**:

1. **Orden de llegada, con reserva al confirmar.** Es lo que hacen de fábrica Odoo y SAP Business One.
2. **Un porcentaje publicado al canal mayorista.** NuORDER exige fijar qué porcentaje del inventario se ofrece antes de sincronizarlo **[solo resumen del buscador; la página devolvió 403]** ([NuORDER, AIMS integration](https://helpdesk.nuorder.com/hc/en-us/articles/205675469-AIMS-integration)).
3. **Grupos con nombre más un orden de prioridad.** Uphance protege una porción mayorista «que el e-commerce no puede tocar», ordena los canales por compromiso firmado, costo de fallar y valor de la relación, y solo activa ese orden cuando lo disponible de una talla baja de **dos semanas de demanda**. Según su blog, la regla resuelve cerca del 90 % de los casos **[blog del proveedor, sin verificar]** ([Uphance, Channel priority](https://www.uphance.com/blog/channel-priority-when-stock-runs-low/)).

Business Central lo vuelve un ajuste ([Microsoft Learn](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)):

- **«Basic»:** asigna solo si alcanza para todos.
- **«Equally»:** con 12 en stock y dos pedidos, 6 y 6.
- **«By Customer Priority»:** según un número de prioridad en la ficha del cliente.

**Ninguna fuente documenta un ERP que trate la reposición de tiendas físicas propias como demanda con prioridad frente a un pedido de terceros.** Lo más cercano es la «reserva para reponer» de Uphance.

Vender contra producción que todavía no termina es lo último que adopta una marca chica **[inferencia]**. AIMS360 solo lo permite si la fecha del pedido cae después de la fecha de término de la producción ([AIMS360](https://www.aims360.com/features-integrations/intelligent-allocation)). Eso exige órdenes con fecha confiable, y en CAYLA hoy ninguna orden la tiene.

**En Perú, la venta mayorista desde el Taller pide dos documentos por despacho:**

- **La factura.** El comprador la necesita para sustentar su costo y su crédito fiscal, y lleva su RUC ([SUNAT Orientación, Factura](https://orientacion.sunat.gob.pe/node/474)).
- **La guía de remisión remitente con motivo «Venta».** La emite el dueño de la mercadería al iniciar el traslado. Desde el **13-jul-2022** la factura ya no sustituye a la guía cuando traslada el vendedor o el comprador ([SUNAT Orientación, Excepciones](https://orientacion.sunat.gob.pe/04-excepciones-en-la-emision-de-guia-de-remision-remitente)). La guía es electrónica como regla general, lleva el código del establecimiento de partida y, cuando se tiene, la serie y número de la factura ([RS 000123-2022/SUNAT](https://www.sunat.gob.pe/legislacion/superin/2022/123-2022.pdf)).

Los traslados entre establecimientos de una misma empresa usan otro motivo, y sus direcciones de partida y llegada deben estar declaradas en el RUC **[versión antigua: texto de 2006, modificado después]** ([RS 064-2006/SUNAT](https://www.sunat.gob.pe/legislacion/superin/2006/064.htm)).

Quedan preguntas para el contador:

- si el Taller está declarado como establecimiento anexo;
- cuándo nace la obligación de emitir la factura;
- si la factura todavía sustenta el traslado en algún caso. Un resumen del buscador sobre una página de SUNAT que no abrió lo afirmaba, y eso contradice lo que SUNAT Orientación marca como derogado;
- si la RS 000108-2026 cambia algo para una venta nacional de prendas ([RS 000108-2026/SUNAT](https://www.sunat.gob.pe/legislacion/superin/2026/000108-2026.pdf)).

En CAYLA la venta a otra tienda **no existe**, y no hay que confundirla con ADR-0547:

- **ADR-0547** es un precio de referencia interno para medir al Taller *como si* fuera un mayorista que le vende a las sedes propias. Está propuesto y nada está construido. No emite comprobantes ni aparta prendas.
- **Lo que ADR-0547 midió del Taller.** Su verificación del 2026-10-27 encontró que el Taller no tiene dirección en `ubicacion_datos_fiscales`, donde solo Trujillo la tenía. Hay que volver a medirlo.

Sin ese dato no hay código de establecimiento para la guía. La factura por Lucode (ADR-0005, ADR-0009) da validez legal a un comprobante, y por regla del repo eso se confirma con Felipe antes de construirse.

El riesgo de modelado es concreto: si el disponible para el mayorista no resta lo que les toca a las sedes, la misma prenda se promete dos veces. Todas las fuentes lo evitan con **un solo número de compromiso por talla que leen todos los canales** **[inferencia]**. Con 46 prendas por modelo, un solo pedido de dos docenas se llevaría la mitad del modelo antes de que llegue a una tienda propia.

## Siete pasos para el Taller, cada uno con su decisión de negocio

El orden sigue una lógica de riesgo creciente:

1. **Pasos 1 a 3:** hacer visible lo que ya está trabado. Se calculan con datos que el ERP guarda hoy, sin cambiar ninguna tabla.
2. **Pasos 4 y 5:** la regla del primer reparto, y que el destino y la fecha al abrir sirvan de algo. Cruzan Producción con Inventario y Traslados.
3. **Pasos 6 y 7:** la reserva y la venta mayorista. Cambian la base en producción y, en el 7, la validez legal de un comprobante.

Cada paso se prueba en el navegador con las cifras de hoy antes de pasar al siguiente.

| Paso | Qué resuelve, con la cifra de hoy | Piezas que ya existen | Lo que decide Felipe | Cómo se verifica |
|---|---|---|---|---|
| **1. Órdenes que avisan** | La OP-6 lleva 15 días lista sin «Pasar al stock»; la OP-5 y la OP-7 llevan 33 y 28 días sin avance. **Corrección del 2026-12-02: los dos estados ya existen** en la lista de Órdenes (ADR-0400): el tramo «Listas para el stock», que es el «To Close» de Odoo, y «N días sin moverse», desde 4 días (`DIAS_SIN_MOVERSE` en `apps/web/lib/orden-pagina-reglas.ts`). La OP-6 ya salía en los dos. Lo que falló es el nombre: «Pasar al stock» se leía como «mandar a una sede». Este paso es renombrarlo «Guardar en el almacén del Taller» (ADR-0730). «Pasar al stock» se ofrece cuando alguien registra el último paso, como el botón de cierre de Odoo en la tarjeta del último paso | `produccion_fases`, `produccion_avances` (`hecho_en`, `created_at`), `cerrar_produccion`, la página de la orden y el Resumen de `/produccion` | Desde cuántos días una orden cuenta como quieta (ninguna fuente da el número). Quién puede pulsar «Pasar al stock» después del último paso: quien lo registró o solo un líder | En local, con copia de los datos: la OP-6 sale «Lista» con 15 días, la OP-5 «Quieta hace 33 días», la OP-7 «hace 28 días»; una orden con un paso pendiente no sale como lista |
| **2. Pasos que nadie marca** | El Ploteo nunca se marca; la OP-7 tiene «ojal_y_boton» junto a «ojales_botones». El Ploteo se da por hecho al registrar el Corte (el hito de SAP y Oracle) sin perder su cobro por orden. El alta de un proceso nuevo muestra los nombres parecidos | La ruta de cinco pasos (ADR-0551), `problemaDeNombreDeProceso` (`apps/web/lib/procesos-reglas.ts:30-36`), `existentesParecidos` y `<ExisteTambien>` (ADR-0576) | Si el Ploteo lo hace siempre el servicio y antes del corte. Si los dos nombres de ojales y botones son el mismo proceso | Registrar el Corte en una orden de prueba deja el Ploteo hecho con la misma fecha; escribir «Ojal y botón» en «Otro proceso…» muestra que ya existe «Ojales y botones» |
| **3. Edad del stock del Taller** | Las 139 prendas entraron el 5-nov y cruzan los 30 días el 5-dic; el traslado a Arequipa lleva 76 días en tránsito. Se mide la edad desde la entrada al Taller, por tramos, y la de cada traslado abierto | `movimientos` (tipo `entrada`, motivo `produccion`, ubicación Taller), `transferencias`, Existencias | El umbral del aviso (Radial usa 30 días; nadie publica uno para talleres) y quién lo recibe. Qué pasó con el traslado del 17-sep (lo confirma la encargada de la sede de Arequipa) | Existencias muestra los 3 modelos con 27 días y el aviso aparece al cruzar el umbral; el traslado a Arequipa sale con 76 días |
| **4. Primer reparto de lo nuevo** | `repartirFalta` devuelve 0 para los 3 modelos porque no tienen ritmo. Una regla aparte, solo para modelos en etapa `terminada` sin ventas, propone por sede y talla una siembra (la corrida mínima de tallas) y deja el resto como reserva del Taller. «Llevar a tienda» deja de depender del ritmo | Un `*-reglas.ts` nuevo en `apps/web/lib/` con su prueba, junto a `produccion-decision-reglas.ts`; `repartirFalta` no se toca y sigue siendo la reposición. También `HojaModelo.tsx` y `fn_producto_etapa`. Si el «parecido» sale de la venta de la categoría, la regla pregunta a `retail.fn_categoria_entra_a_motores` (ADR-0377) | Qué sede recibe primero lo nuevo (el 98 % de lo vendido en 30 días salió de Trujillo y Arequipa). Cuántas unidades por talla por sede. Cuánto se queda en el Taller. Si el «parecido» de cada modelo lo elige él (como los compradores de Zara) o sale de la categoría | Para los 3 modelos, la propuesta suma exactamente 139 entre sedes y reserva, ninguna sede recibe una corrida incompleta y «Llevar a tienda» aparece con una cantidad |
| **5. Destino y fecha que sirvan** | Ninguna orden tiene destino, motivo ni fecha. Al pasar al stock, la orden propone el traslado a su `tienda_destino_id`; una novedad sin destino toma la propuesta del paso 4. La fecha nace propuesta, como en Odoo (apertura más los días reales del Taller), para que «atrasada» exista | `producciones.tienda_destino_id`, `motivo_orden` y `urgente` (migración `20261105234000`), `cerrar_produccion` y Traslados. Las OP-2, OP-3 y OP-4 tardaron 8 a 9 días de abrir a terminar (son solo tres órdenes) | Reabrir P-34 y P-35, que dejaron el destino como dato sin consecuencia. Si la fecha queda obligatoria o solo propuesta | Una orden de prueba con destino Arequipa, al pasar al stock, propone un traslado a Arequipa con sus cantidades por talla; una orden con la fecha vencida sale «Atrasada» |
| **6. Reserva con dueño y fecha** | Lo que queda en el Taller deja de estar «sin decisión»: cada unidad queda asignada a una sede, reservada hasta una fecha o evento, o libre para reponer | La forma de `apartados` y `stock.cantidad_apartada` (ADR-0141): dueño y fecha límite, sin tocar el conteo físico ni `movimientos` | Cuándo se libera la reserva: en una fecha fija o al primer envío de reposición. Es un cambio de esquema en producción y se confirma antes | El disponible del Taller es lo físico menos lo apartado y lo reservado; una reserva vencida vuelve sola a libre y queda registrada |
| **7. Venta mayorista** | Hoy no existe, y ADR-0547 es otra cosa (precio interno, propuesto). Un pedido con cliente con RUC, reserva al confirmar, despacho como único hecho que baja el stock, factura por Lucode y guía con motivo «Venta» | `movimientos` (salida), la reserva del paso 6, la integración con Lucode (ADR-0005, ADR-0009) | Orden de llegada o protección de las sedes, y con qué cupo por talla. Declarar el Taller como establecimiento en el RUC, con el contador. Precio y condiciones de pago | Un pedido mayorista no puede tomar unidades reservadas para sedes; el disponible por talla cuadra con lo físico menos lo comprometido; la guía sale con el código del Taller como punto de partida |

**Lo que no conviene adoptar todavía:**

- **Pronóstico estadístico** al estilo de Nextail o Zara. Con tres sedes y tres modelos nuevos alcanza una regla fija más el «parecido» que elija Felipe; el método «Corporate» de Oracle muestra que los grandes también reparten así cuando no hay historia.
- **Planificación de capacidad.** Tiene sentido cuando vuelvan a abrirse órdenes.
- **Terminales por bulto en la planta.**
- **Venta contra producción en curso.** Necesita fechas que hoy no existen.
- **Herramientas de gran retail:** cajas por curva fija, multas por incumplir la ventana, EDI y portales mayoristas.

**Gobierno.** Los pasos 4 y 5 cruzan Producción con Inventario y Traslados, así que son decisiones de más de un módulo: llevan su ADR el mismo día. El paso 6 cambia el esquema en producción y el 7 da validez legal a un comprobante ante SUNAT; por la regla del repo, los dos se detienen y se confirman con Felipe antes de construirse.

## Conclusión

El hallazgo que cambia la lectura del problema: **las 139 prendas quietas no son un problema de ventas ni de producción, sino un vacío de decisión que el propio diseño fabrica.** Un motor que solo repone lo que ya se vende, una etapa que esconde lo nuevo de las sedes y un campo de destino sin consecuencia producen, juntos, prendas que nadie ve, nadie pide y nadie reparte. Los sistemas líderes evitan ese vacío con dos hábitos más que con inteligencia artificial. Todo momento intermedio tiene nombre y contador («To Close», «Paused», antigüedad desde la recepción). Y toda unidad del almacén central tiene dueño y fecha: asignada, reservada hasta tal día o libre. El mismo patrón explica por qué ninguna orden de CAYLA tiene fecha ni destino aunque las casillas existan desde el 5-nov. Los programas que funcionan no esperan que alguien escriba la fecha: la derivan de la venta, del tiempo de fabricación o de la capacidad. **Un dato que no dispara nada no se llena.**

La venta mayorista, vista con esa lente, es un tercer interesado en las mismas 46 prendas por modelo, y llega antes de que existan las reglas que protegen a los dos primeros: las sedes propias y la reserva del Taller. Por eso va al final y con dos condiciones previas que no son de software: una regla escrita de quién gana cuando falta y el Taller declarado como establecimiento ante SUNAT. Lo más barato y de mayor efecto está al principio. Dos estados calculados con datos que ya existen sacan a la luz la OP-6 y las órdenes quietas. Una regla de primer reparto con tres números de Felipe mueve las 139 prendas antes de que crucen los 30 días el 5-dic.
