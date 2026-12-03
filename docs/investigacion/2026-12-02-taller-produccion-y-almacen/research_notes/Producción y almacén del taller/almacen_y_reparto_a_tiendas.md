# Almacén central (o de fábrica) y reparto a tiendas: asignación inicial, reposición, reserva central y antigüedad del stock

Notas de investigación, 2026-12-02. Etiquetas de calidad de fuente usadas abajo:
**[académico]** artículo revisado por pares o tesis; **[doc. proveedor]** documentación técnica del software;
**[marketing proveedor]** página comercial; **[práctica]** blog o guía de practicante; **[extracto]** frase vista en el
resultado del buscador, cuya página no se pudo abrir (403/404/401), así que no se leyó en contexto.

## 1. Asignación inicial vs. reposición: cómo la definen y ejecutan Oracle, SAP, Blue Yonder, Nextail, Onebeat y Toolio, y con qué insumos asignan un estilo nuevo sin historia

### Takeaway
Todos los sistemas revisados separan dos procesos: la **asignación** (empuje, *push*), que reparte una cantidad fija o
limitada, típicamente un producto nuevo, y la **reposición** (tirón, *pull*), que reacciona a la venta. Para un estilo sin
historia, ningún sistema espera a que haya ventas: pronostica con la historia de **productos parecidos** (*like item* o
*comparable*), agrupa tiendas en **clusters/grados** y fija la cantidad para cubrir **hasta que llegue la primera reposición**.

### Cited Findings
**Definiciones generales**
- La asignación reparte inventario a canales, tiendas o *drops* según demanda y disponibilidad, y sirve para eventos con
  cantidades fijas o limitadas: lanzamientos de temporada, ediciones limitadas, reseteos de temporada. La reposición es
  «cíclica y disparada por transacciones»: rellenos diarios o semanales y traslados automáticos DC→tienda cuando el stock
  cae bajo el punto de pedido. [práctica] — [Racklify, «Apparel Allocation vs Replenishment» (2026)](https://racklify.com/encyclopedia/apparel-allocation-vs-replenishment-when-to-use-each/)
- Blue Yonder define la asignación como el empuje inicial de cuánto de cada artículo va a qué tiendas/DC según plan,
  capacidad y demanda esperada, y dice que su motor combina lógica «Push» (artículos nuevos y escasez) y «Pull» (demanda
  continua) en un solo motor con restricciones. [marketing proveedor] — [Blue Yonder, What is Allocation and Replenishment](https://info.blueyonder.com/retail-planning-category-management/what-is-allocation-and-replenishment); [Blue Yonder, Allocation & Replenishment](https://blueyonder.com/solutions/retail-planning-and-category-management/allocation-and-replenishment)

**SAP Retail (allocation table)**
- La tabla de asignación (*allocation table*) es una herramienta de planificación con la que la oficina central planifica,
  controla y monitorea los suministros a tiendas y centros de distribución; bajo el principio de empuje, una cantidad total
  se reparte entre receptores según reglas, ratios o estrategias. Cada posición lista artículos, origen, receptores,
  cantidades, fechas de entrega al DC y a tiendas, y el método de proceso (cross-docking o entrega directa a tienda). [doc. proveedor] — [SAP Help 4.6C, Allocation](https://help.sap.com/saphelp_46c/helpdata/en/12/085290470311d1894a0000e8323352/content.htm); [SAP Help, Components of an Allocation Table](https://help.sap.com/saphelp_46C/helpdata/EN/12/0852aa470311d1894a0000e8323352/content.htm)
- SAP enumera los casos de uso de la asignación por empuje: **primera distribución de un artículo nuevo**, mercadería
  promocional, **distribución de stock remanente** y artículos de moda de una sola vez. La distribución se hace con «cifras
  de planificación determinadas centralmente», sin conocer el requerimiento de cada receptor. [doc. proveedor] — [SAP Help, Requirements Planning: Quantity Allocation (Push)](https://help.sap.com/saphelp_46C/helpdata/EN/06/ca988bb79d11d28cb5080009d10d9a/content.htm)
- Las tiendas también pueden abastecerse desde stock ya existente en el DC, rebajándolo con pedidos de traslado; las tablas
  se crean en WA01 y los documentos de seguimiento en WA08. [práctica] — [SAP Community, Overview on allocation table process (2013)](https://blogs.sap.com/2013/12/03/overview-on-allocation-table-process/)

**Oracle Retail Allocation**
- Tipos de asignación: **Standard** (se eligen a mano artículos, origen y destinos), **What-if** (parte de unidades infinitas o
  de una cantidad dada para medir la demanda real de los destinos, y puede generar una orden de compra borrador) y
  **Scheduled** (plantilla con calendario que genera asignaciones «hijas»). [doc. proveedor] — [Oracle Retail Allocation Cloud, Allocation Overview (latest)](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm)
- Métodos para calcular la necesidad de cada destino: *Sales History*; *Forecast*; *Plan* («usualmente usado en temporada»);
  *Receipt Plan* («generalmente usado para asignar en pre-temporada»); *History and Plan*; *Plan Re-project* (re-pronostica el
  plan según venta real vs. plan); **Corporate** (reglas predefinidas no temporales, «por ejemplo, asignaciones iniciales a una
  tienda nueva basadas en semanas de stock ideales»); y *Manual*. [doc. proveedor] — [Oracle, Allocation Overview](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm)
- Para artículos sin historia, Oracle permite basar la asignación en «datos parecidos» (*User Merchandise Level Selection*):
  cualquier combinación de niveles de jerarquía e ítems individuales, ponderados (ejemplo de la doc.: historia de la
  subclase Z al 50 % y del ítem A al 75 %). [doc. proveedor] — [Oracle, Allocation Overview](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm)
- El plug-in *New Item* de Oracle Inventory Planning Optimization identifica ítems y tiendas nuevos, calcula ítems parecidos
  elegibles por similitud de atributos (deben compartir nivel de jerarquía) y **sugiere tres *like items* por ítem nuevo/tienda**;
  también admite cargar los *like items* y *like stores* a mano. [doc. proveedor, extracto] — [Oracle IPO 24.1, Appendix: New Item Configuration Guide](https://docs.oracle.com/en/industries/retail/retail-inventory-planning-optimization-cloud/24.1.101.0/ipoim/appendix-new-item-configuration-guide.htm)
- Los destinos se pueden elegir por lista de tiendas, rasgo, grupo, **lista de grados de tienda (*Store Grade List*)**, tienda
  o almacén individual. [doc. proveedor] — [Oracle Allocation 14.1.1 User Guide, cap. 3](https://docs.oracle.com/cd/E76467_01/alloc/pdf/1411/html/ug/chapter3.htm)

**Nextail**
- *First Allocation* responde «cuántas unidades de un producto nuevo enviar a cada tienda en cada SKU» antes de que exista
  historia; usa un pronóstico probabilístico «hiper-local» por SKU-tienda-día y una optimización global que maximiza ingreso
  bruto con niveles de servicio, precios locales, valor del inventario del almacén y reglas logísticas/comerciales. Entrega
  dos propuestas: una por demanda y otra que respeta los objetivos de planificación. [doc. proveedor] — [Nextail, Introduction to First Allocation](https://help.nextail.co/en/introduction-to-first-allocation)
- El pronóstico de un producto nuevo se arma con **ítems comparables**; la propia ayuda dice que no es muy preciso pero sirve
  para asignar. Los **clusters de tiendas** suplen la falta de datos por tienda, se calculan con la venta promedio por
  producto y agrupan por desempeño, no solo por volumen. [doc. proveedor, extracto] — [Nextail, First allocation Algorithm I: Forecast](https://help.nextail.co/en/first-allocation-algorithm-part-i-forecast); [Nextail, Store clusters (legacy)](https://help.nextail.co/en/legacy/store-clusters)
- Regla de cobertura: las cantidades de asignación inicial (IAQ) deben cubrir la demanda **hasta que llegue la primera
  reposición**; el horizonte de planificación (días de cobertura objetivo) debe ser **≥ lead time + periodo de revisión**
  (frecuencia de envío), si no la tienda probablemente queda en quiebre antes del reabastecimiento. La asignación inicial
  supone stock previo = 0; el envío n es la asignación inicial, n+1 la 1.ª reposición, n+2 la 2.ª, y desde ahí rige una
  revisión periódica con punto de pedido y nivel objetivo dinámicos. [doc. proveedor] — [Nextail, Allocation timeline and cycles](https://help.nextail.co/en/allocation-timeline-and-cycles)

**Toolio**
- Asigna lo nuevo con pronóstico y clusters de tiendas, modela la venta esperada con productos comparables (sirve «con cero
  historia»), curvas de lanzamiento por semana o canal, curvas de talla, y opciones «push all» (sembrar tiendas al lanzar) y
  «hold back» (guardar profundidad en reserva para perseguir ganadores); guarda valores por defecto de stock de seguridad,
  ciclo de pedido y curvas de venta. La reposición es un motor aparte que «reacciona a ventas, estacionalidad y promociones».
  [marketing proveedor] — [Toolio, Initial Allocation & Product Launch](https://www.toolio.com/initial-allocation-product-launch)

**Blue Yonder**
- Determina las cantidades iniciales de productos nuevos analizando la historia del *Like Item* («¿cómo le fue al vestido
  floreado del año pasado?») y agrupa tiendas por comportamiento («Fashion Forward» vs. «Conservative»), no solo por
  geografía. [marketing proveedor] — [Blue Yonder, What is Intelligent Allocation](https://info.blueyonder.com/retail-planning-category-management/what-is-blue-yonder-intelligent-allocation)

**Onebeat**
- No se encontró documentación pública de Onebeat sobre asignación inicial. Un caso de estudio dice que analiza cada SKU a
  diario y gestiona *buffers* dinámicos tanto en tienda como en almacén. [marketing proveedor] — [casestudies.com, Odara con Onebeat](https://www.casestudies.com/company/onebeat/case-study/a-leading-beauty-company-improved-cash-management)

### Inferences
- El patrón común es: estilo nuevo → módulo de asignación (empuje) alimentado por *like items* + grado/cluster de tienda +
  curva de talla; recién después del primer ciclo, el estilo pasa al motor de reposición. Un motor que solo reacciona a
  tasa de venta (como describe el contexto de CAYLA) es exactamente el «Pull» sin el «Push»: por diseño, nunca propondrá
  el primer envío.
- Los métodos *Receipt Plan* (pre-temporada) y *Corporate* (semanas de stock ideales) de Oracle muestran que asignar sin
  historia no exige modelo estadístico: puede ser una regla fija por grado de tienda.

### Gaps
- No se pudo leer la ayuda vigente de Nextail sobre parámetros de First Allocation (404 en «First Allocation – Parameters» y
  «How does the First Allocation module work?»); solo extractos legacy.
- Onebeat: sin documentación pública de asignación inicial.
- SAP S/4HANA for Fashion («Retail Allocation Management», «Automated Store Allocation»): no se leyó su lógica de grados ni
  de productos parecidos; solo la doc. clásica de *allocation table*.

## 2. Reserva central («holdback» / reserva en el DC): qué porcentaje se guarda, cómo se decide y cuándo se libera

### Takeaway
En el software, la reserva es un parámetro explícito (cantidad o % «no disponible» para la asignación actual) que el
asignador fija por asignación; **no hay un porcentaje estándar publicado**. La razón es la misma en todas las fuentes: el
stock en el almacén conserva la opción de mandar más a la tienda que resulte vender, y Zara midió ese trade-off en campo.
Se libera cuando se observa la venta temprana (primera reposición) o cuando vence la ventana de la reserva.

### Cited Findings
- Oracle: en la columna *HoldBack Quantity* se ingresa «la cantidad que quieres mantener sin asignar en el almacén. Esta
  cantidad no se considera disponible para la asignación actual»; se puede dar como cantidad o porcentaje. [doc. proveedor] — [Oracle Allocation 14.1.1 User Guide, cap. 3](https://docs.oracle.com/cd/E76467_01/alloc/pdf/1411/html/ug/chapter3.htm)
- Toolio: el porcentaje de *holdback* se fija en la estrategia de asignación y topa todo el inventario disponible; otra razón
  de uso es limitar stock en tiendas para reservarlo a la venta web. [doc. proveedor, extracto: la página devolvió 401] — [Toolio Help, Allocation holdback](https://help.toolio.com/en/articles/8467210-allocation-holdback)
- Nextail presenta como práctica una «asignación inicial más inteligente que preserva flexibilidad mediante *holdback*
  estratégico en el almacén». [marketing proveedor, extracto] — [Nextail, Agile Merchandising for Fashion (white paper)](https://offers.nextail.co/hubfs/Agile%20Merchandising%20For%20Fashion%20-%20White%20Paper.pdf)
- Zara (envío inicial de productos nuevos): envíos iniciales grandes reducen ventas perdidas en los primeros días críticos
  del ciclo de vida, pero guardar stock en el almacén permite reponer con flexibilidad una vez observada la venta temprana.
  El sistema de apoyo (actualización de pronóstico con datos + optimización dinámica del reparto en el tiempo) se probó en un
  experimento de campo mundial con **34 artículos en la temporada 2012**: **≈ +2 % de venta de temporada y ≈ −4 % de unidades
  sin vender** al final de la temporada regular. [académico] — [Gallien, Mersereau, Garro, Dapena Mora y Nóvoa Vidal, «Initial Shipment Decisions for New Products at Zara», Operations Research 63(2), 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html)
- La nota de prensa de la universidad da +2,2 % de venta y −4,3 % de artículos que terminaron en liquidación, sobre «casi
  tres docenas» de artículos; el estudio empezó en 2010. [práctica: nota institucional] — [UNC Kenan-Flagler, «That's sooo last week»](https://www.kenan-flagler.unc.edu/news/thats-sooo-last-week/)
- **Porcentajes encontrados (ninguno es estándar):**
  - 60–80 % de la compra de temporada comprometida antes de la temporada y 20–40 % guardado como *open-to-buy* para
    recompras; 70/30 por defecto; 80/20 para básicos y 50/50 para moda/tendencia; por segmento: básicos 75–85 %, núcleo de
    temporada 60–75 %, moda o experimentales 40–60 %. Si producción + tránsito supera la mitad de la ventana de venta, subir
    el compromiso hacia 80 %. El autor aclara que «no hay un porcentaje universal publicado». Ojo: habla de **comprometer
    compra/producción**, no de reserva física en el DC. [práctica] — [Eightx (M. Putra), Preseason inventory buying, 2026-06-09](https://eightx.co/blog/preseason-inventory-buying)
  - «Un punto de partida común es retener 15–25 % del inventario de una colección nueva» para reponer a tiendas que venden
    rápido. [práctica, extracto de un sitio espejo de baja confiabilidad; no verificado] — [«How fashion retailers can manage limited stock allocation…»](https://wairbkp.mediya.dev/?p=15997)
  - Ejemplo de reserva por canal: 40 % de un *drop* limitado de botas apartado para preventa online y el resto repartido a
    tiendas por demanda. [práctica] — [Racklify](https://racklify.com/encyclopedia/apparel-allocation-vs-replenishment-when-to-use-each/)
- **Cuándo se libera:** marcar lo asignado como reservado para que la reposición no lo consuma, definir ventanas de corte
  (p. ej., semana de lanzamiento), conciliar a diario y **liberar las unidades reservadas no usadas al pool de reposición al
  cerrar la ventana**. [práctica] — [Racklify](https://racklify.com/encyclopedia/apparel-allocation-vs-replenishment-when-to-use-each/)
- Las unidades asignadas que no se recogen dentro de una ventana definida «tienen que volver» al pool disponible. [práctica] — [Uphance, What is an allocation rule](https://uphance.com/blog/what-is-an-allocation-rule-and-how-to-write-a-good-one/)
- En Nextail, lo que no va en la asignación inicial queda para los envíos n+1, n+2 (reposiciones) que se recalculan cada
  periodo de revisión. [doc. proveedor] — [Nextail, Allocation timeline and cycles](https://help.nextail.co/en/allocation-timeline-and-cycles)

### Inferences
- La reserva no es «stock olvidado»: en los sistemas es una cantidad con nombre, decidida al crear la asignación y con
  fecha o evento de liberación (primera reposición, fin de ventana). El stock que queda en el almacén **sin** esa decisión
  explícita es lo que las fuentes de antigüedad (sección 5) tratan como problema.
- El argumento de Eightx sobre *lead time* aplica al revés para un taller propio: con lead time corto entre taller y tienda,
  la reserva central es barata de mantener, porque se puede reponer rápido.

### Gaps
- No se encontró una fuente primaria (documentación de proveedor o estudio) que publique un % típico de *holdback* en el DC
  para moda; las cifras 15–25 % y 70/30 son de practicantes y la primera viene de un sitio dudoso.
- No se pudo leer el texto completo de Gallien et al. (2015) para saber qué fracción del stock inicial envió Zara a tiendas
  vs. retuvo en el almacén.

## 3. Pre-asignación al crear la orden de compra/producción (cross-dock, pre-distribución) vs. asignación después de recibir: pros, contras y cuándo se usa cada una

### Takeaway
Los sistemas permiten asignar contra una orden de compra o un aviso de envío **antes** de que llegue la mercadería
(pre-distribución/cross-dock) o **desde el stock del almacén** después de recibirla (post-distribución/putaway), e incluso
partir una misma recepción entre ambos. Pre-asignar ahorra manipulación y tiempo pero exige un pronóstico confiable; asignar
después conserva flexibilidad. La elección depende de la incertidumbre de la demanda y de los costos de manipular y de
quiebre.

### Cited Findings
- Oracle acepta como origen de una asignación: stock del almacén, órdenes de compra, ASN, traslados, BOL y asignaciones
  aprobadas hacia un almacén; así «el siguiente movimiento puede comunicarse al centro de distribución antes de que el
  inventario llegue y se guarde como stock del almacén». [doc. proveedor] — [Oracle, Allocation Overview](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm)
- Oracle distingue el cálculo pre-temporada (*Receipt Plan*) del de temporada (*Plan*, *History and Plan*, *Plan Re-project*). [doc. proveedor] — [Oracle, Allocation Overview](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm)
- SAP define tres métodos de proceso en el DC: **cross-docking** (de la recepción al despacho sin almacenar; sube la rotación
  y baja costos de almacenaje), **flow-through** (se re-empaca por destino tras recibir) y **putaway** (se guarda en una
  ubicación y se despacha después). Una recepción puede partirse: ejemplo de 100 piezas, 60 a cross-docking y 40 a
  flow-through. [doc. proveedor] — [SAP Help, Merchandise Distribution: Processing Methods](https://help.sap.com/saphelp_46c/helpdata/en/86/37e613f09b11d18ca1080009d10d9a/content.htm)
- Comparación académica de pre-distribución vs. post-distribución en cross-docking con traslados entre tiendas: cuál conviene
  es «muy sensible» a la incertidumbre de la demanda, al costo unitario de operar el cross-dock y a los costos unitarios de
  mantener inventario y de quiebre. [académico] — [Tang y Yan, «Pre-distribution vs. post-distribution for cross-docking with transshipments», Omega 38(3-4), 2010](https://ideas.repec.org/a/eee/jomega/v38y2010i3-4p192-202.html)
- Fuentes de práctica describen la pre-distribución como la más rápida (casi sin manipulación en el muelle) pero dependiente
  de coordinación y de pronosticar bien el destino final; la post-distribución da flexibilidad a cambio de clasificar al
  recibir. [práctica, extracto; no se verificó cuál de las dos páginas dice cada frase] — [Shopify, Cross-dock warehouse](https://www.shopify.com/blog/cross-dock-warehouse); [Red Stag, What is cross-docking](https://redstagfulfillment.com/what-is-cross-docking/)
- Para preventas, se recomienda atar cada línea a una orden de fábrica con fecha esperada de llegada al DC y **re-asignar
  automáticamente si esa fecha se mueve**. [práctica] — [Uphance](https://uphance.com/blog/what-is-an-allocation-rule-and-how-to-write-a-good-one/)
- Zara, con producción propia y dos almacenes centrales, mantiene el reparto **después** de producir y desde el almacén,
  precisamente para decidir con la venta temprana (ver secciones 2 y 4). [académico] — [Gallien et al., 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html); [Caro et al., Interfaces 2010](https://ideas.repec.org/a/inm/orinte/v40y2010i1p71-84.html)

### Inferences
- Para un estilo **nuevo** (alta incertidumbre), la evidencia empuja a no fijar el 100 % del destino en la orden: pre-asignar
  una parte (la siembra mínima por tienda) y dejar el resto como stock del almacén a decidir con venta temprana. Es la
  versión «partir la recepción» de SAP aplicada a destinos.
- Un campo «sede destino» opcional en la orden, sin valor por defecto ni consecuencia si queda vacío, no es pre-asignación
  en el sentido de estos sistemas: en ellos la asignación contra OC genera el movimiento siguiente apenas llega la
  mercadería.

### Gaps
- No se encontró un estudio que compare pre-asignación vs. post-asignación específicamente para una marca con taller propio
  (lead time interno de días).

## 4. El modelo Inditex/Zara: todo pasa por distribución central, envíos dos veces por semana, los encargados piden y el centro decide; cantidades de prueba y velocidad de reacción

### Takeaway
En Zara toda la producción pasa por almacenes centrales y cada tienda recibe envíos dos veces por semana. Los encargados de
tienda **piden**, pero desde 2007 un modelo de optimización central decide cuánto mandar usando esos pedidos más la venta
pasada, porque los encargados pedían de más. Los productos nuevos tienen su propio modelo de envío inicial, que pronostica
con productos comparables elegidos por los compradores y retiene stock en el almacén para reaccionar a la venta temprana.

### Cited Findings
- Zara decide cada envío desde **sus dos almacenes centrales a ~1.500 tiendas** con modelos de investigación de operaciones
  que miran el surtido de tallas de cada tienda; el experimento de campo estimó **+3–4 % de venta**, equivalentes a
  ~US$233 M de utilidad (2007) y US$353 M de ingreso adicional (2008). [académico] — [Caro, Gallien, Díaz, García, Corredoira, Montes, Ramos y Correa, «Zara Uses Operations Research to Reengineer Its Global Distribution Process», Interfaces 40(1), 2010](https://ideas.repec.org/a/inm/orinte/v40y2010i1p71-84.html)
  - **Conflicto de cifras:** un extracto del texto del artículo en Operations Research reporta el +3–4 % como «US$275 M de
    ingreso adicional en 2007». [académico, extracto] — [Caro y Gallien, «Inventory Management of a Fast-Fashion Retail Network», Operations Research 58(2), 2010 (PDF core.ac.uk)](https://core.ac.uk/download/4404451.pdf). Las cifras en dólares difieren entre los dos artículos; el +3–4 % coincide.
- Regla de exhibición: **una referencia se retira de exhibición cuando se agota una de sus tallas clave**; el modelo predice la
  venta por tienda y periodo según pronóstico, stock inicial por talla y esa política, y un programa entero mixto fija los
  envíos que maximizan la venta sujeta al stock disponible. El nuevo proceso subió ventas, **bajó traslados entre tiendas** y
  **subió el % de tiempo en exhibición**. [académico] — [Caro y Gallien, MIT DSpace (working paper)](https://dspace.mit.edu/handle/1721.1/39810)
- Proceso anterior: los encargados recibían una oferta semanal de lo disponible en el almacén y devolvían cantidades
  pedidas (posiblemente cero) por talla de cada artículo; un equipo del almacén conciliaba todos los pedidos «modificándolos
  (típicamente bajándolos)». Como la compensación y la carrera del encargado dependían de la venta de su tienda,
  «frecuentemente pedían cantidades mayores a su necesidad real». El nuevo proceso usa los pedidos de los encargados **más**
  la venta pasada para pronosticar, y decide con ese pronóstico y el stock de cada artículo y tienda. [académico, extracto] — [Caro y Gallien, Operations Research 2010 (core.ac.uk)](https://core.ac.uk/download/4404451.pdf)
- El equipo de asignación del almacén se mantuvo en ~60 personas a inicios de 2007 pese al crecimiento. [extracto] — [INFORMS, Zara O.R. Success Story](https://www.informs.org/Impact/O.R.-Analytics-Success-Stories/Zara-Uses-Operations-Research-to-Reengineeer-Its-Global-Distribution-Process)
- Envíos **dos veces por semana** a cada tienda; modelos de optimización deciden qué artículos y tallas van a cada tienda; la
  mayoría de productos se fabrica en tiradas limitadas; ~15 días de idea a tienda; las instalaciones mueven ~2,5 millones de
  prendas por semana. [libro de texto] — [Saylor, «Information Systems: A Manager's Guide…» v2.0, sección «Don't Guess, Gather Data»](https://saylordotorg.github.io/text_information-systems-a-managers-guide-to-harnessing-technology-v2.0/s07-02-don-t-guess-gather-data.html)
- **Productos nuevos (cantidades iniciales):** el problema es cuánto mandar a cada tienda con demanda incierta; envíos
  iniciales grandes evitan ventas perdidas en los primeros días, retener en el almacén permite reponer tras ver la venta;
  el sistema actualiza el pronóstico con la venta observada y re-optimiza el reparto en el tiempo; +2 % venta, −4 % no
  vendido (34 artículos, 2012). [académico] — [Gallien et al., Operations Research 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html)
- Como los artículos nuevos no tenían historia, **los compradores de Zara eligieron productos comparables**, y el equipo
  modeló cómo se relacionaba su desempeño con la demanda. [práctica: nota institucional] — [UNC Kenan-Flagler](https://www.kenan-flagler.unc.edu/news/thats-sooo-last-week/)
- La tesis del mismo proyecto pronostica con productos similares, agrega datos por cluster de tiendas, produce pronósticos
  como distribución (con el error relativo típico del pasado), y usa programación dinámica que asume que el pronóstico mejora
  tras las primeras ventas; bajó el error de pronóstico >30 % y en simulación subió la venta inicial >12 %. [académico, tesis] — [Garro, MIT 2011](https://dspace.mit.edu/handle/1721.1/66072)
- Materiales de caso (calidad baja: diapositivas y copias en Scribd) describen que los encargados pedían a La Coruña unas dos
  veces por semana con PDA, y que un equipo central equilibraba pedidos con el stock del DC. [extracto, baja calidad] — [resultados de búsqueda, p. ej. Scribd «ZARA case»](https://www.scribd.com/doc/43380706/40000094-ZARA)

### Inferences
- Zara separa explícitamente dos decisiones con dos modelos: **envío inicial de lo nuevo** (Gallien 2015) y **reposición
  semanal de lo existente** (Caro y Gallien 2010). La segunda no resuelve la primera.
- El pedido del encargado es un **insumo**, no la decisión: el centro decide porque el encargado tiene incentivo a pedir de
  más. Con tres sedes, el mismo riesgo aparece si cada sede «pide» lo nuevo sin un tope central.
- La regla de «tallas clave» explica por qué mandar pocas unidades sueltas no sirve: si falta una talla clave, la prenda deja
  de exhibirse y su venta cae, aunque haya stock.

### Gaps
- No se pudo abrir el HBR «Rapid-Fire Fulfillment» (Ferdows, Lewis y Machuca, 2004, seminal) ni el caso HBS «Zara: IT for
  Fast Fashion» (McAfee, 2004); los detalles de horario de pedido y plazos de 24–48 h quedan solo en fuentes secundarias.
- No se encontró la cantidad concreta de «unidades de prueba» que Zara manda por tienda para un estilo nuevo, ni en cuántos
  días decide escalar o cortar; los artículos académicos lo modelan pero los abstracts no lo cuantifican.

## 5. Métricas para el stock que se queda en el DC o la fábrica: días en el DC, alertas de «sin asignar», tramos de antigüedad y reglas de «muerto en el almacén»

### Takeaway
Las herramientas de almacén miden la antigüedad en **días desde la recepción** y la muestran por tramos (más de 30 días,
60–90, 91–180, 180 o más como stock muerto). No se encontró una alerta estándar de «stock sin asignar» con umbral publicado
en los sistemas de asignación; lo más cercano es que la reserva tenga ventana de liberación y conciliación diaria. Además,
los mínimos de exhibición mal calibrados son una causa documentada de stock que se queda en el almacén.

### Cited Findings
- El *Inventory Aging Report* muestra la edad, en días, del inventario guardado en un centro de distribución. [doc. proveedor] — [Expeditors, Inventory Aging Report](https://help.expeditors.com/globalhelp/visibilityprod/Inventory_Aging_Report.htm)
- El reporte *Aged Inventory* de Radial lista ítems con **más de 30 días** en inventario; su campo *Rcv Days Aged* = días entre hoy
  y la última recepción del SKU. [doc. proveedor] — [Radial, R01 Aged Inventory Details](https://docs.radial.com/rra-help/Content/fulfillment/03-inventory/r01-aged-inventory-details.htm)
- Un reporte de antigüedad de trastienda marca en amarillo los tramos de **91 a 180 días** y su equipo dice que hizo «mucho
  más fácil» la asignación de primavera-verano. [doc. proveedor] — [ResaleAI, Aging Backstock Report](https://resaleai.freshdesk.com/support/solutions/articles/154000045079-what-is-the-aging-backstock-report-)
- Una antigüedad sana suele estar entre **60 y 90 días**; un ítem típicamente no se considera *dead stock* hasta los **180
  días**. [práctica] — [Shopify, Inventory aging report](https://www.shopify.com/retail/inventory-aging-report); [Shopify, Aged inventory](https://www.shopify.com/retail/aged-inventory)
- Métricas de resultado usadas en Zara: % de tiempo en exhibición, traslados entre tiendas y unidades sin vender al cierre de
  temporada. [académico] — [Caro y Gallien, MIT DSpace](https://dspace.mit.edu/handle/1721.1/39810); [Gallien et al., 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html)
- Conciliar asignaciones a diario y liberar la reserva no usada al cerrar su ventana. [práctica] — [Racklify](https://racklify.com/encyclopedia/apparel-allocation-vs-replenishment-when-to-use-each/)
- **Causa documentada de stock retenido:** en Nextail, si el stock es insuficiente para cumplir las condiciones de exhibición
  (mínimo de unidades y cobertura de tallas), el sistema «puede no enviar nada» a esa tienda aunque haya demanda; además, si
  no se cumplen, trata el producto como no exhibido y pone su demanda pronosticada en cero. La propia ayuda desaconseja usar
  esas condiciones salvo que las tiendas de verdad retiren prendas bajo un mínimo. [doc. proveedor] — [Nextail, Display Conditions (Visual Rules)](https://help.nextail.co/en/visual-rules)

### Inferences
- Con los datos de CAYLA (139 unidades de 3 estilos nuevos, 27 días en el taller, 0 enviadas): con envíos de dos veces por
  semana como en Zara, 27 días equivalen a unos 7–8 ciclos de envío sin decisión; y el stock está a días de cruzar el umbral
  de «más de 30 días» que usa Radial.
- Las métricas que las fuentes usan para el almacén son de **edad desde la recepción**; para un taller, la fecha equivalente
  sería la del ingreso del producto terminado al stock del taller.

### Gaps
- No se encontró documentación de Oracle, SAP, Blue Yonder ni Nextail que defina una alerta de «stock sin asignar en el DC»
  con umbral en días; tampoco un indicador estándar de «días en DC» para moda con valores de referencia.

## 6. Cómo lo hacen en la práctica las marcas de moda pequeñas e integradas verticalmente (pocas tiendas + taller propio)

### Takeaway
La evidencia específica para marcas de 3–5 tiendas con taller propio es escasa. Lo que sí aparece: a esa escala la
planificación manual funciona, conviene partir una colección nueva en varios envíos pequeños, sembrar las tiendas y
guardar el resto para perseguir lo que vende, y fijar defaults (curva de talla, cobertura, mínimo) para no decidir cada vez
desde cero.

### Cited Findings
- La planificación manual puede funcionar para un minorista de moda pequeño con pocos canales o locales; se complica a
  medida que crecen SKU y locales. [práctica, extracto] — [ApparelMagic, Inventory Allocation for Fashion Brands](https://apparelmagic.com/?p=20716)
- Al asignar una colección nueva completa a las tiendas, es mejor partirla en **una serie de envíos más pequeños**. [doc. proveedor, extracto: la página dio 404] — [Nextail, I need to introduce a new collection](https://help.nextail.co/en/i-need-to-introduce-a-new-collection.-how-can-i-set-it-up)
- Para lo novedoso o de moda: «comprometer poco y planear perseguir solo a los ganadores»; un lead time corto es lo que
  permite tener una reserva real. [práctica] — [Eightx](https://eightx.co/blog/preseason-inventory-buying)
- Defaults guardados (stock de seguridad, ciclo de pedido, curvas de venta) para estandarizar cada lanzamiento; «push all»
  vs. «hold back». [marketing proveedor] — [Toolio](https://www.toolio.com/initial-allocation-product-launch)
- Las tiendas nuevas en «gran apertura» reciben asignación máxima, para impactar y para medir su potencial. [libro de texto] — [LibreTexts, Retail Management 11.2 Merchandise Allocations](https://biz.libretexts.org/Bookshelves/Marketing/Retail_Management_(Lumen)/11%3A_Merchandise_Management/11.02%3A_Merchandise_Allocations)
- Para *drops*, asignar desde una tirada o cantidad retenida aparte y bloquear que otro canal la «tome prestada»; si las
  excepciones superan ~5 % de los pedidos, reescribir la regla en vez de seguir corrigiendo a mano. [práctica] — [Uphance](https://uphance.com/blog/what-is-an-allocation-rule-and-how-to-write-a-good-one/)

### Inferences
- El modelo Zara (producción propia → todo a un almacén central → envíos frecuentes → el centro decide con datos de
  tienda) es la versión a escala grande de lo mismo que tiene CAYLA (taller propio con almacén → 3 sedes). La diferencia
  es de herramientas, no de estructura.

### Gaps
- No se encontraron fuentes confiables (casos, entrevistas, documentación) de marcas con 3–5 tiendas y taller propio que
  publiquen su regla concreta de primer reparto (p. ej., «N unidades por talla por tienda»). Las reglas de la sección 8 se
  arman con lo que publican los sistemas y la academia, no con casos de marcas de ese tamaño.
- Calendarios de lanzamiento/*drops* en marcas pequeñas: no se encontró fuente específica.

## 7. Curvas de talla por tienda y lógica de packs (prepacks vs. unidades sueltas) en la asignación

### Takeaway
La curva de talla por tienda es el % de la demanda por talla, calculado con la venta reciente y con respaldo a un nivel más
agregado cuando la tienda vende poco. El mínimo de exhibición se expresa como **unidades mínimas + cobertura mínima de la
curva**, para que no lleguen, por ejemplo, 5 XL. Los prepacks bajan el costo de manipular pero desajustan tallas por tienda.

### Cited Findings
- En Oracle, el perfil de talla es el ratio derivado de ventas históricas que decide cuántas unidades de cada talla van a cada
  tienda, y aplica solo a ítems de moda. [doc. proveedor, extracto] — [Oracle, Size Profiles](https://docs.oracle.com/cd/F31267_01/doc.191/f31269/sizeprofiles.htm)
- En Oracle Allocation, *Size Profile* (ratio de tallas de la tienda) es la opción por defecto; la alternativa *Selling Curve*
  deriva la curva de la historia de venta (solo para la regla *History*, a nivel padre, padre/diff o ítem). [doc. proveedor] — [Oracle Allocation 14.1.1, cap. 3](https://docs.oracle.com/cd/E76467_01/alloc/pdf/1411/html/ug/chapter3.htm)
- Tope de exceso por SKU: con *Limit SKU Overages* = 50 %, una necesidad de 10 unidades en talla S permite asignar hasta
  10 + 10×0,5 = **15**. [doc. proveedor] — [Oracle Allocation 14.1.1, cap. 3](https://docs.oracle.com/cd/E76467_01/alloc/pdf/1411/html/ug/chapter3.htm)
- Múltiplo de cálculo por tienda: *Each*, *Inner*, *Case*, *Pallet*. Con un pack no vendible de una unidad de cada uno de 3 ítems,
  una necesidad de 60 unidades solo admite **15 packs (45 unidades)**. [doc. proveedor] — [Oracle Allocation 14.1.1, cap. 3](https://docs.oracle.com/cd/E76467_01/alloc/pdf/1411/html/ug/chapter3.htm)
- Nextail calcula la curva de talla una vez por semana con la venta de los **últimos 60 días**, por tienda y familia-sección-set
  de tallas, y sube a un nivel más amplio cuando la tienda tiene pocas ventas. [doc. proveedor, extracto legacy] — [Nextail, How is the size curve calculated](https://help.nextail.co/en/legacy/how-is-the-size-curve-calculated)
- Condiciones de exhibición de Nextail: *Minimum Units* (`MinUnitsPerProduct`), *Minimum Size Run Coverage %* (`MinSizesPercentage`,
  antes *Size Curve Weight*) y *Units over Size Run* (`UnitsOverSizeNumber`: con −3, 10 tallas exigen 7 unidades y 5 tallas
  exigen 2). Ejemplo: pantalón con mínimo 5 unidades y 45 % de cobertura; XL pesa ~6 %, así que 5 XL no cumplen; sí cumplen
  XS+S+L (48 %), XS+M (45 %), M+S (50 %). Cumplir puede forzar envío de tallas de baja demanda (riesgo de sobrestock). [doc. proveedor] — [Nextail, Display Conditions](https://help.nextail.co/en/visual-rules)
- Blue Yonder define la curva de talla como el desglose porcentual de la demanda por talla, que varía por categoría y
  geografía, y llama «surtido roto» al stock en el riel pero no en las tallas que el cliente quiere. [marketing proveedor, extracto] — [Blue Yonder, What is size scaling](https://info.blueyonder.com/retail-planning-category-management/what-is-size-scaling)
- La optimización de prepacks de Oracle busca bajar costos de manipulación, minimizar la mala asignación y equilibrar la
  complejidad de muchas configuraciones; respeta mínimos de presentación, especificaciones del proveedor y límites de
  almacenaje. [doc. proveedor, extracto] — [Oracle AI Foundation, Pre-Pack Optimization](https://docs.oracle.com/en/industries/retail/ai-foundation-cloud-service/25.2.301.0/aifug/pre-pack.htm)
- La demanda por talla varía por tienda; con prepacks genéricos se envía de más o de menos de una talla; una salida es
  agrupar tiendas con comportamiento de talla similar y definir packs por cluster. [marketing proveedor, extracto] — [o9 Solutions, Automating size curves and pack execution](https://o9solutions.com/articles/automating-size-curves-and-pack-execution)

### Inferences
- Para un taller propio que produce y entrega por unidad, el pack no es una restricción del proveedor: el envío puede ser
  por unidad suelta, y el «pack» útil es la **corrida mínima de tallas** por tienda (el mínimo de exhibición).
- Con pocas tiendas y poca venta por estilo, una curva por tienda calculada con 60 días se queda sin datos: las fuentes
  resuelven eso subiendo al nivel de categoría o de cadena.

### Gaps
- No se encontró un punto de equilibrio cuantificado entre prepack y unidades sueltas para tiendas chicas de moda.

## 8. Lo adaptable a 3 tiendas y un taller (reglas concretas observadas, con números donde la fuente los da)

### Takeaway
Las reglas que aparecen una y otra vez, todas simples: (1) separar el **primer reparto de lo nuevo** del motor de
reposición; (2) sin historia, usar **2–3 productos parecidos** o una regla fija por grado de tienda; (3) mandar lo que
cubra **hasta el siguiente envío** con una **corrida mínima de tallas**; (4) dejar una **reserva con nombre y fecha de
liberación**; (5) el encargado de sede **pide**, el centro **decide**; (6) medir la **edad desde que entró al almacén** y
alertar a los 30 días.

### Cited Findings
- **Regla 1, dos procesos:** asignación por empuje para «primera distribución de un artículo nuevo» y «stock remanente»
  (SAP); motor «Push» para nuevos + «Pull» para demanda continua (Blue Yonder); en Zara, un modelo para el envío inicial de
  lo nuevo y otro para la reposición semanal. — [SAP Push](https://help.sap.com/saphelp_46C/helpdata/EN/06/ca988bb79d11d28cb5080009d10d9a/content.htm); [Blue Yonder](https://info.blueyonder.com/retail-planning-category-management/what-is-allocation-and-replenishment); [Gallien et al. 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html); [Caro y Gallien](https://dspace.mit.edu/handle/1721.1/39810)
- **Regla 2, sin historia:** Oracle sugiere **3 *like items*** por ítem nuevo por similitud de atributos y permite ponderarlos
  (p. ej., 50 % subclase + 75 % ítem); en Zara los **compradores eligen los comparables**; alternativa sin modelo: regla
  *Corporate* de «semanas de stock ideales» por tienda. — [Oracle IPO New Item](https://docs.oracle.com/en/industries/retail/retail-inventory-planning-optimization-cloud/24.1.101.0/ipoim/appendix-new-item-configuration-guide.htm); [Oracle Allocation Overview](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm); [UNC Kenan-Flagler](https://www.kenan-flagler.unc.edu/news/thats-sooo-last-week/)
- **Regla 3, cuánto mandar:** cobertura del primer envío **≥ lead time + periodo de revisión** (Nextail); con envíos dos veces
  por semana (Zara), eso es poco stock por tienda y frecuente. — [Nextail timeline](https://help.nextail.co/en/allocation-timeline-and-cycles); [Saylor/Zara](https://saylordotorg.github.io/text_information-systems-a-managers-guide-to-harnessing-technology-v2.0/s07-02-don-t-guess-gather-data.html)
- **Regla 4, mínimo de exhibición:** unidades mínimas + % mínimo de la curva de tallas (ejemplo publicado: **5 unidades y 45 %**;
  o «nº de tallas − 3»: 5 tallas → 2 unidades, 10 tallas → 7); en Zara la prenda sale de exhibición si falta una **talla
  clave**. Advertencia: un mínimo más alto que el stock disponible hace que **no se envíe nada** a esa tienda. — [Nextail Display Conditions](https://help.nextail.co/en/visual-rules); [Caro y Gallien](https://dspace.mit.edu/handle/1721.1/39810)
- **Regla 5, reserva central:** cantidad o % explícito «sin asignar en el almacén» (Oracle *HoldBack*); se libera en el
  siguiente ciclo de reposición o al cerrar la ventana de la reserva (Racklify, Uphance). Números de practicantes, no
  estándar: retener **15–25 %** de una colección nueva (fuente dudosa); comprometer **50/50** en moda/tendencia y **80/20** en
  básicos (aplicado a compra/producción). Evidencia de campo del valor de retener: **+2 % venta, −4 % no vendido** en Zara. — [Oracle cap. 3](https://docs.oracle.com/cd/E76467_01/alloc/pdf/1411/html/ug/chapter3.htm); [Racklify](https://racklify.com/encyclopedia/apparel-allocation-vs-replenishment-when-to-use-each/); [Uphance](https://uphance.com/blog/what-is-an-allocation-rule-and-how-to-write-a-good-one/); [mediya.dev (no verificado)](https://wairbkp.mediya.dev/?p=15997); [Eightx](https://eightx.co/blog/preseason-inventory-buying); [Gallien et al. 2015](https://ideas.repec.org/a/inm/oropre/v63y2015i2p269-286.html)
- **Regla 6, quién decide:** el pedido del encargado entra como dato, el centro decide y recorta, porque el encargado tiende a
  pedir de más. — [Caro y Gallien, OR 2010 (core.ac.uk, extracto)](https://core.ac.uk/download/4404451.pdf)
- **Regla 7, colección nueva en tandas:** partir una colección nueva en una serie de envíos pequeños. — [Nextail (extracto)](https://help.nextail.co/en/i-need-to-introduce-a-new-collection.-how-can-i-set-it-up)
- **Regla 8, antigüedad:** edad = días desde la última recepción; tramos usados: **>30 días** (Radial), **60–90 días** sano,
  **91–180** amarillo (ResaleAI), **180 días** stock muerto (Shopify). — [Radial](https://docs.radial.com/rra-help/Content/fulfillment/03-inventory/r01-aged-inventory-details.htm); [ResaleAI](https://resaleai.freshdesk.com/support/solutions/articles/154000045079-what-is-the-aging-backstock-report-); [Shopify](https://www.shopify.com/retail/inventory-aging-report)
- **Regla 9, destino en la orden:** se puede asignar contra la orden antes de recibir (Oracle: OC/ASN como origen) y partir
  una misma recepción entre «despachar ya» y «guardar» (SAP: 100 → 60 cross-dock + 40 a otro flujo); si la fecha de llegada se
  mueve, re-asignar. — [Oracle](https://docs.oracle.com/en/industries/retail/retail-allocation-cloud/latest/ralim/allocation-overview.htm); [SAP Processing Methods](https://help.sap.com/saphelp_46c/helpdata/en/86/37e613f09b11d18ca1080009d10d9a/content.htm); [Uphance](https://uphance.com/blog/what-is-an-allocation-rule-and-how-to-write-a-good-one/)

### Inferences
- Aritmética de ejemplo con los datos de CAYLA (solo para dimensionar, no es diseño): 139 unidades / 3 estilos ≈ 46 por
  estilo. Con la regla «nº de tallas − 3» y 5 tallas, la siembra sería de solo 2 unidades por estilo por sede (una talla
  cada una en apenas dos tallas); con «5 unidades y 45 %» serían 5 por estilo por sede, es decir 3 sedes × 5 = 15 por estilo (~33 %), y quedarían
  ~31 por estilo (~67 %) en el taller como reserva con nombre. Las fuentes no dan el número correcto para CAYLA; solo la forma
  de la regla.
- Las 9 reglas comparten una idea: el stock en el almacén siempre tiene **una decisión registrada** (asignado a una sede,
  reservado hasta una fecha o evento, o liberado para reposición). Lo que falla en el caso descrito es la ausencia de esa
  decisión, no la falta de un modelo estadístico.
- Con un taller a pocos días de las sedes, el costo de retener en el taller es bajo (lead time corto), lo que según Eightx y
  Gallien et al. favorece sembrar poco y reponer rápido.

### Gaps
- Ninguna fuente da el número de unidades por talla por tienda «correcto» para una marca de 3 tiendas; tampoco hay un %
  estándar de reserva publicado por un proveedor de software.
- No se verificó si existe una regla publicada de «máximo de días que un producto nuevo puede quedarse sin asignar» en algún
  sistema; en las fuentes revisadas, la antigüedad se mide pero el umbral lo fija cada operador.
