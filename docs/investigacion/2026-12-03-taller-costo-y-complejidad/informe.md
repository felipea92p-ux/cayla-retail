# El Taller de CAYLA frente a otros sistemas: costo, segundas, maquila y avíos

**2026-12-03. Pidió Felipe:** «revisa otros sistemas de taller para ver qué tan complejos somos con respecto a los demás, teniendo en
cuenta que esto está adaptado a CAYLA». Y sobre las segundas: «necesito que investigues, ya que actualmente no tengo mucho conocimiento
de cómo funciona un taller».

**Qué complementa.** El informe del 2026-12-02 (rama `claude/taller-workflow-management-ac6f99`,
`docs/investigacion/2026-12-02-taller-produccion-y-almacen/`) ya cubrió almacén, reparto a tiendas, órdenes quietas y avance (WIP) en
Odoo, Katana, MRPeasy, SAP, Business Central, AIMS360, Oracle, Nextail, Zara, ApparelMagic y Uphance. La investigación del 2026-10-13
(`docs/investigacion/2026-10-13-produccion-rediseno/README.md`) cubrió la ruta de fases, la tercerización por fase y la tela. Aquí no se
repite nada de eso: este informe mira el **costo de la prenda**, las **segundas**, la **maquila con su kit** y **cuándo salen los avíos**.

**Cómo leer las marcas.**

- **[inferencia]**: conclusión de este informe que ninguna fuente dice tal cual.
- **[marketing]**: lo que un proveedor dice de su propio producto, sin verificación.
- **[solo resumen del buscador]**: frase vista en el resultado de búsqueda; la página no se pudo abrir o no se leyó entera.
- **[versión antigua]**: documentación de una versión anterior del producto.
- **[no verificado hoy]**: fuente citada por una investigación anterior del repo que hoy no se pudo abrir (bloqueo del sitio).

**Cifras de CAYLA.** El flujo del Taller descrito en el pedido se midió el 2026-12-03 en una **base de prueba con datos inventados**; este
informe no usa cifras de esa base. Las pocas cifras reales que aparecen son del informe del 2026-12-02 (medidas en producción ese día) o
estimaciones escritas en `docs/datos/15-COMO-OPERA-CAYLA.md`, y se dice cuál es cuál.

**Ya decidido por Felipe (2026-12-03), no se discute aquí:**

1. La mano de obra entra al costo de la prenda con la tasa del último período: (planilla del Taller + gastos) ÷ prendas buenas.
2. Los faltantes de la maquila los decide en cada vuelta la persona que tiene el módulo de Producción: cobrar o no la tela y los avíos perdidos.
3. Los avíos salen del estante en Habilitado.

Para cada una, el informe dice qué hacen los demás y qué cuidar al construirla.

---

## 1. Conclusión primero

**La escala.** De lo más simple a lo más complejo, los sistemas de taller se ordenan en cinco peldaños **[inferencia, armada con las
fuentes de la tabla]**:

| Peldaño | Qué es | Cómo costea una prenda |
|---|---|---|
| 1. Cuaderno u hoja de cálculo | Lo que usa la mayoría de talleres chicos | Tela + avíos + servicio por prenda. Planilla y alquiler van aparte, en el resultado del mes |
| 2. Programa de inventario con recetas | Katana o MRPeasy en su uso básico | Materiales de la receta + un costo por hora de cada operación |
| 3. MRP de pyme completo | Odoo, MRPeasy, Business Central | Ruta de operaciones, costo por hora de cada puesto, subcontratación con envío de materiales, calidad por lote, estimado contra real |
| 4. ERP de confección mediano | AIMS360, ApparelMagic, Uphance | Lo anterior más matriz talla y color, hoja de corte y un contratista por etapa |
| 5. ERP de planta grande | Para plantas con muchas líneas de costura (WFX, BlueCherry, Lectra o SAP de moda; de los tres primeros no encontré manuales públicos) | Minutos estándar por operación (como la guía CBI), tarjetas por bulto, pago a destajo, costo estándar con cuentas de variación |

**Dónde está CAYLA: entre el 3 y el 4, con el flujo físico de un 4 y el costo de un 1.** **[inferencia]**

- **El flujo físico ya es de peldaño 4.** Ruta de fases con quién hace cada una, Salida y Vuelta de la maquila por talla y color con buenas,
  segundas y faltantes, tela por lote, tarifa del servicio que se devenga sola. Es lo que AIMS360 vende como «cada etapa con su propio
  contratista» **[marketing]** ([AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)).
- **El costo era de peldaño 1.** Tela + avíos + maquila ÷ buenas, sin la gente ni los gastos del Taller. Odoo, Katana, MRPeasy y Business
  Central meten las dos cosas en el costo de cada orden (sección 4.A). Con la decisión final de Felipe del 2026-12-03, CAYLA muestra ese
  número al lado del costo («Con el Taller»), como una tasa por prenda en vez de horas por operación. No lo mete dentro del costo: la
  planilla ya va al resultado del mes y se contaría dos veces (ADR-0732, decisión 1).
- **La alerta de costo ya es de peldaño 3 o más.** Odoo, Katana y MRPeasy muestran estimado contra real en un informe, pero no frenan nada
  (sección 4.E). CAYLA pide la firma del líder antes de que un costo raro entre al promedio. Es más protección que la de un MRP de pyme.

**Lo que tiene de más para 3 tiendas y 1 taller: poco.** **[inferencia]** El informe del 2026-12-02 ya señaló lo único claro: pasos que
nadie marca (el Ploteo). El riesgo de «de más» no está en lo construido sino en lo que tienta agregar. **No conviene adoptar:**

- minutos estándar por operación con estudio de tiempos (sirven para pagar a destajo y balancear una línea de muchas costureras);
- costo estándar con cuentas de variación (pide un contador de costos dedicado);
- lotes de calidad con muestreo estadístico (sirven para despachos de miles de prendas a un comprador);
- tarjetas por bulto con lector en cada operación (ya descartadas en el informe del 2026-12-02).

**Lo que le falta, en orden de valor:** **[inferencia]**

1. **Que cada segunda tenga un destino registrado.** Hoy se anota en la Vuelta, no entra al stock y su costo lo pagan las buenas. Pero la
   prenda sigue existiendo en el Taller y el sistema no sabe dónde está ni qué pasó con ella. Es la pregunta abierta de Felipe; va completa
   en la sección 3.
2. **Que la mano de obra entre sin romper dos cosas** (decidido; sección 4.A): un mes flojo no debe disparar el costo, y la alerta de costo
   no debe saltar en cada cierre solo porque cambió la forma de calcular.
3. **Que el kit de Habilitado sepa devolver lo que sobra** (decidido; sección 4.D).
4. **Que el cobro de un faltante llegue a Por pagar como descuento al proveedor, con su motivo** (decidido; sección 4.C).

---

## 2. Comparación

Cada celda en pocas palabras. La fuente de cada afirmación está en la sección que la desarrolla.

| Capacidad | CAYLA hoy | Odoo 18 | Katana | MRPeasy | ERP de confección (AIMS360 y otros) | Práctica peruana |
|---|---|---|---|---|---|---|
| **Costo con mano de obra** | No entra; decidido que entre (tasa del último período por prenda) | Sí: costo por hora del puesto y de cada persona × tiempo | Sí: costo por hora × tiempo de cada operación | Sí: tiempo × costo por hora de cada persona, más pago por pieza | Sí: tarifa o mano de obra de la ficha del modelo por etapa **[marketing]**; minutos estándar × costo por minuto (guía CBI) | Materia prima + insumos + mano de obra (guías y tesis); el servicio se cobra por prenda |
| **Gastos del taller** | Solo en Eficiencia (lectura mensual); decidido que entren | Dentro del costo por hora del puesto | Dentro del costo por hora («mantenimiento, luz») | «Tasa de gastos aplicada» por hora de cada puesto | Dentro del costo por minuto o del precio de la maquila | Gastos indirectos repartidos; NIC 2 los pide en el costo del inventario |
| **Maquila con kit** | Salida y Vuelta por talla y color; los avíos aún no viajan registrados | Reabastecer al subcontratista: los materiales van a su ubicación y se consumen al recibir | Orden de compra tercerizada; los materiales se siguen en la ubicación del contratista | Dos formas: envío desde la orden de compra, o la operación hecha por el proveedor | Un contratista por etapa; la tela sale al cortar y los avíos al coser **[marketing]** | La maquila recibe cortes habilitados y entrega prendas cosidas |
| **Faltantes cobrados** | Decidido: lo decide en cada vuelta quien tiene Producción | No documentado | No documentado | No documentado | No documentado | Sin norma pública; lo fija el trato |
| **Segundas** | Anotadas con motivo; no entran al stock; costo a las buenas | Desecho a una ubicación virtual; subproducto con parte del costo | No encontré nada | Lote «rechazado» aparte: se repara con orden de servicio o se da de baja | Almacén o modelo «dañado» aparte **[marketing]**; grado B en ubicación aparte (Uphance) | Primera, segunda e incompletos; se arregla lo que se puede |
| **Cuándo salen los avíos** | Al cerrar la orden; decidido que salgan en Habilitado | Al terminar la orden, o antes con «recoger componentes» | Al terminar, o al recogerlos (complemento de pago) | Reservados y reportados como consumidos en la orden | «En la etapa que los usa» **[marketing]** | El habilitador prepara el trabajo antes de la línea |
| **Alerta de variación** | Sí: más de 2× o menos de 2/3 del costo promedio, cero o mayor que el precio; firma el líder | Dos columnas, estimado y real; sin aviso | Recalcula al terminar; sin aviso | Informe planificado contra real; sin aviso | No encontré documentación pública | No encontré |
| **Ruta de fases** | 5 fases y opcionales, con quién hace cada una | Operaciones de la receta | Operaciones de producción | Ruta por puestos | Etapas con contratista | Corte, habilitado, bordado, confección, acabado |
| **WIP** | Por fase y por talla y color («afuera» = salidas − vueltas) | Por estado de la orden y ubicación del subcontratista | Por estado y avance parcial | Por operaciones reportadas | Por etapa y contratista **[marketing]** | Informe semanal de prendas en proceso |

---

## 3. Cómo funciona un taller de confección, explicado para el dueño

Esta sección habla en lenguaje de tienda. Responde la pregunta de Felipe sobre las segundas: de dónde salen, qué se hace con ellas, quién
las paga y qué le conviene a CAYLA.

### 3.1 De dónde salen las segundas

Una «segunda» es una prenda que salió con una falla que limita su uso: una mancha que no sale, un hueco, una falla de la tela o del proceso.
Así la define una tesis sobre los talleres externos de una exportadora limeña ([UNMSM, Pérez Gao 2017](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)).
No es lo mismo que una prenda **con arreglo**: la misma tesis separa el «zurcido» (una puntada saltada o un picado de aguja que se arregla a
mano) y la «compostura» (una costura mal hecha que se rehace a máquina). Esas vuelven a ser de primera.

Las fallas nacen en seis lugares. Los tipos salen de un manual de calidad de confección
([INFLIBNET, defectos por etapa](https://ebooks.inflibnet.ac.in/hsp08/chapter/apparel-quality-analysis-common-defects-in-spreading-cutting-bundling-sewing-pressing-and-finishing-quality-control-in-apparel-production/))
y de la tesis limeña:

1. **La tela ya trae fallas.** Huecos, hilos de otro color metidos en el tejido, tonos distintos de una orilla a otra. Hasta la tela «de
   primera» las trae: un fabricante colombiano explica que la norma de calidad A permite hasta 45 «puntos» de falla por cada 100 metros, y
   recomienda **sacar las fallas al cortar o reponer la pieza** para no fabricar segundas. Y advierte: **una vez cortada la tela, no acepta
   reclamos** ([Coltejer, manual de calidad](https://www.coltejer.com.co/subidos/manual_calidad.pdf)). En la exportadora limeña, el 1 % de
   segundas venía «mayormente por tela» ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)).
2. **El corte.** Piezas deformes porque la cuchilla estaba sin filo, piezas de una talla mezcladas con otra, piezas de distinto tono en un
   mismo paquete (cuando dos capas de la tela no tenían el mismo color) ([INFLIBNET](https://ebooks.inflibnet.ac.in/hsp08/chapter/apparel-quality-analysis-common-defects-in-spreading-cutting-bundling-sewing-pressing-and-finishing-quality-control-in-apparel-production/)).
3. **La costura, en la maquila.** Puntadas saltadas o rotas, costuras fruncidas, hilo de otro color, picados de aguja ([INFLIBNET](https://ebooks.inflibnet.ac.in/hsp08/chapter/apparel-quality-analysis-common-defects-in-spreading-cutting-bundling-sewing-pressing-and-finishing-quality-control-in-apparel-production/)).
   En la exportadora limeña, el 27,6 % de las prendas volvió de la costura necesitando un arreglo, y se arregló ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)).
4. **Las manchas.** Aceite de la máquina de coser, suciedad, óxido. Pueden venir de la tela, del corte, del bordado o estampado o de la
   costura. En la tesis, una de cada cuatro prendas tenía alguna mancha, y casi todas salieron con un desmanche ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)).
5. **El tallaje.** La prenda no da la medida. Pasa por un molde mal hecho, un trazo o un corte inexacto, una tela que encoge o estira, o
   costuras más anchas de lo debido ([INFLIBNET](https://ebooks.inflibnet.ac.in/hsp08/chapter/apparel-quality-analysis-common-defects-in-spreading-cutting-bundling-sewing-pressing-and-finishing-quality-control-in-apparel-production/)).
   Esta casi nunca se arregla: una manga corta no se alarga **[inferencia]**.
6. **El planchado.** Prenda quemada o con marcas de agua ([INFLIBNET](https://ebooks.inflibnet.ac.in/hsp08/chapter/apparel-quality-analysis-common-defects-in-spreading-cutting-bundling-sewing-pressing-and-finishing-quality-control-in-apparel-production/)).

**Lo que esto le dice al dueño.** **[inferencia]** Saber dónde nació la falla decide quién la paga (3.3). Por eso la anotación útil no es
«segunda», sino «segunda por tela», «por corte», «por costura», «por mancha» o «por talla».

### 3.2 Qué se hace en la práctica con una segunda

De la salida más barata a la más cara para la marca **[inferencia sobre el orden]**:

1. **Arreglarla y que vuelva como buena.** Es lo primero que hace un taller serio. En la exportadora limeña, de cada 100 prendas
   inspeccionadas, 72 salieron de primera a la primera, 28 necesitaron un arreglo de costura y volvieron a ser de primera, y las segundas
   definitivas fueron cerca del 1 %. Las manchas se recuperaron «casi en su totalidad» con desmanche
   ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)). MRPeasy hace lo mismo en el sistema:
   lo rechazado se «repara» con una orden de servicio y vuelve como un lote nuevo
   ([MRPeasy, control de calidad](https://www.mrpeasy.com/resources/user-manual/settings/system/professional-functions/quality-control)).
2. **Venderla como segunda, a precio rebajado.** Es el destino clásico: la prenda con una falla de apariencia se vende con descuento en vez
   de botarse ([Wikipedia, Factory second](https://en.wikipedia.org/wiki/Factory_second)). La regla que repiten los sistemas de moda es
   **separarla físicamente y que nunca se mezcle con la de precio completo**: Uphance manda la prenda de grado B «a outlet», en una ubicación
   propia que «nunca vuelve» al disponible de precio completo **[blog del proveedor]**
   ([Uphance](https://www.uphance.com/blog/what-is-a-returns-disposition-workflow-and-why-it-affects-inventory-trust/)); AIMS360 la manda
   a un almacén o a un modelo «dañado» **[marketing]** ([AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)).
   En Lima el canal natural son los remates y saldos de fin de temporada: Gamarra organiza ferias «Outlet» con descuentos de hasta 80 %
   **[solo resumen del buscador]** ([Perú Retail](https://www.peru-retail.com/tag/gamarra-outlet/)). Ese canal es de saldos de temporada,
   no de segundas; no encontré una fuente sobre venta de segundas de marca en Perú.
3. **Venderla por kilo.** Lo que no sirve como prenda se vende como trapo industrial o «guaipe», por kilos, a ferreterías y empresas de
   limpieza, o a recicladoras. Una tesis de Arequipa estudió ese negocio con la merma de tela de una confeccionista
   ([UCSM, merma de tela](https://repositorio.ucsm.edu.pe/bitstreams/04d100a6-e210-4c98-903d-1b817dfec1e3/download)). La tesis habla de
   retazos de corte; que una segunda sin arreglo siga el mismo camino es **[inferencia]**.
4. **Donarla.** Para SUNAT, regalar mercadería es un «retiro de bienes» y paga IGV como si fuera una venta, salvo que vaya a una entidad
   calificada como perceptora de donaciones y se cumplan sus condiciones **[solo resumen del buscador]**
   ([SUNAT, informe 153-2013](https://www.sunat.gob.pe/legislacion/oficios/2013/informe-oficios/c153-2013.pdf);
   [SUNAT Orientación, donaciones e IGV](https://orientacion.sunat.gob.pe/6878-04-3-tratamiento-de-las-donaciones-de-bienes-y-prestacion-de-servicios-gratuitos-respecto-del-impuesto-general-a-las-ventas-e-impuesto-selectivo-al-consumo)).
   Es tema del contador.
5. **Desecharla.** Para que la pérdida se descuente del impuesto a la renta, SUNAT pide destruir la mercadería ante notario o juez de paz y
   avisarle con al menos dos días hábiles de anticipación ([SUNAT, informe 000095-2023](https://www.sunat.gob.pe/legislacion/oficios/2023/informe-oficios/i000095-2023-7T0000.pdf)).
   Botarla sin ese trámite es perder la prenda y además no poder descontarla **[inferencia]**. Como tendencia: en la Unión Europea, desde
   julio de 2026, las empresas grandes ya no pueden destruir ropa sin vender **[solo resumen del buscador]**
   ([Comisión Europea](https://environment.ec.europa.eu/news/ban-destruction-unsold-clothes-and-shoes-enters-application-2026-07-17_en)).
   No aplica en Perú.

**Cuánto es normal.** No hay una cifra pública única. Las referencias que encontré:

| Referencia | Cifra | Qué mide |
|---|---|---|
| Exportadora limeña, talleres externos ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)) | ~1 % | Segundas definitivas, después de arreglar |
| La misma exportadora | 27,6 % | Prendas que necesitaron un arreglo de costura (y lo tuvieron) |
| Exportadores en general ([Online Clothing Study](https://onlineclothingstudy.com/2013/10/what-is-cut-to-ship-ratio-in-apparel.html)) | 2 a 5 % | Prendas que se cortan de más para cubrir las que se dañan |
| Guía de costeo CBI ([CBI](https://www.cbi.eu/market-information/apparel/how-calculate-cost-price-apparel-item)) | 3 a 6 % tela, 2 % avíos | Desperdicio de material que se suma al costo, no segundas |
| CAYLA, R-31 de `docs/datos/15-COMO-OPERA-CAYLA.md` | menos de 3 % | Lo que se pierde entre el corte y la prenda vendible. **Es una estimación**, no una medida |

**Lectura para CAYLA.** **[inferencia]** Si de una vuelta de la maquila vuelven más de 3 de cada 100 como segundas definitivas, algo anda
mal (la tela, el corte o ese taller), y vale la pena mirarlo. Por debajo de eso es el ruido normal de un taller.

### 3.3 Quién paga la segunda que hizo la maquila

**No hay una regla escrita en Perú: lo fija el trato con cada taller.** Es lo que ya anotó ADR-0400 («en Lima no hay norma: lo fija la
relación»). La investigación del 2026-10-13 citó un estudio de CAF y ADEX según el cual las exportadoras limeñas liquidan el faltante como
descuento al maquilero **[no verificado hoy]**
([CAF/ADEX, «La confección del progreso»](https://scioteca.caf.com/bitstream/handle/123456789/437/La_confeccion_del_progreso._Subcontratacion_en_el_sector_de_textiles_de_exportacion_en_el_Peru.pdf)).
Tampoco encontré un modelo de contrato público, en Perú ni afuera.

Lo que sí se repite es **la regla de la mano**: cada uno responde por lo que hizo.

- **Falla de costura: la paga la maquila.** Un fabricante que cose para marcas escribe que, cuando la marca pone la tela, el taller responde
  solo por su trabajo de corte y costura **[marketing]** ([Shanghai Garment](https://shanghaigarment.com/?p=10201)). En la práctica, la
  maquila primero **arregla sin cobrar** (compostura o zurcido); si no tiene arreglo, no se le paga esa prenda, y la marca puede además
  pedirle la tela y los avíos que se perdieron **[inferencia]**. CAYLA ya hace la primera parte: a la maquila se le paga solo lo bueno.
- **Falla de tela: la paga la marca, salvo que reclame antes de cortar.** El proveedor de tela no acepta reclamos de tela ya cortada
  ([Coltejer](https://www.coltejer.com.co/subidos/manual_calidad.pdf)). Si la tela de una prenda venía fallada, ni la maquila ni el
  proveedor la pagan: la paga CAYLA **[inferencia]**.
- **Falla de corte: la paga quien corta.** En CAYLA corta el Taller (o un servicio de corte, si esa fase se manda afuera), así que la paga
  CAYLA o ese servicio **[inferencia]**.

### 3.4 Recomendación para CAYLA

**[inferencia en toda esta parte]**. Con la merma estimada en menos de 3 % y órdenes de 16 a 156 prendas (informe del 2026-12-02), una
orden deja unas pocas segundas. No justifica un sistema pesado. Sí justifica que **ninguna prenda exista en el Taller sin que el sistema
sepa dónde está**: es el principio de «una sola fuente de verdad» del propio ERP.

1. **Arreglar primero, también lo de la maquila.** Dentro del Taller ya existe: en «Terminé», una prenda puede ir a «arreglo» y volver al
   paso anterior (ADR-0570). Lo que falta es lo mismo para la maquila: en la Vuelta, una opción «vuelve a la maquila para arreglo», **sin
   tarifa nueva**. ADR-0570 descartó restar el arreglo de la fase anterior porque la prenda saldría otra vez y se pagaría dos veces; una
   salida de arreglo sin tarifa evita ese doble pago. *Por qué:* en la única cifra peruana encontrada, de cada 29 prendas con falla, 28 se
   recuperaron arreglándolas.
2. **El motivo, de una lista corta, no de texto libre:** tela, corte, costura, mancha, talla. *Por qué:* el motivo decide quién paga (3.3),
   y con texto libre nadie puede sumar «cuántas segundas por costura tuvo este taller este año».
3. **Quién paga, con la misma regla que Felipe ya decidió para los faltantes.** Si el motivo es costura, la persona que tiene Producción
   decide en esa vuelta si le cobra a la maquila la tela y los avíos de esa prenda; si es tela o corte, no hay a quién cobrarle. *Por qué:*
   una sola manera de decidir, en el mismo lugar, para faltantes y segundas.
4. **La segunda definitiva tiene un destino que se registra:** remate, por kilo, donación o destrucción ante notario. *Por qué:* hoy la
   prenda queda en el Taller sin que nada la cuente; puede venderse sin boleta, perderse o regalarse sin que nadie lo sepa, y donar o
   destruir tienen reglas de SUNAT (3.2).
5. **Para venderla con boleta, que entre al stock como prenda aparte, a costo cero, y solo para el remate.** Aparte de la prenda buena,
   para que no se mezcle con la de precio completo ni baje su costo promedio. A costo cero, porque su costo ya lo pagaron las buenas (como
   hoy); la NIC 2 admite justo eso para un subproducto de poco valor (sección 4.B). *Ojo:* esto toca catálogo, stock y Vender, el núcleo
   del sistema; ADR-0400 lo dejó como «otra obra». Por eso va en dos pasos: primero los puntos 1 a 4, que no tocan el núcleo; este punto 5,
   solo si Felipe lo pide.
6. **Un aviso cuando una vuelta trae más de 3 % de segundas.** *Por qué:* 3 % es la estimación de CAYLA (R-31) y está en línea con las
   referencias de 3.2. Por debajo, es ruido; por encima, hay que hablar con ese taller o revisar esa tela.

**Lo que no recomiendo:** inspección por muestreo estadístico ni lotes de calidad. Sirven a quien despacha miles de prendas a un comprador
que rechaza el lote entero; en CAYLA, la persona que recibe la vuelta ya ve prenda por prenda.

---

## 4. Las decisiones, una por una

### 4.A Mano de obra y gastos del Taller (decidido)

**Qué hacen los demás.** Todos los sistemas revisados meten la gente y los gastos en el costo de cada orden. Lo hacen con una tarifa por
tiempo.

- **Odoo 18.** Cada puesto de trabajo tiene un costo por hora del puesto y otro por persona. El costo real usa el costo por hora de cada
  persona que trabajó. El costo del producto se vuelve el promedio de las órdenes terminadas
  ([Odoo 18, costos de la orden](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/mo_costs.html)).
- **Katana.** Costo de cada operación = tiempo real × costo por hora. El costo por hora puede incluir sueldos, mantenimiento y luz del puesto
  ([Katana, costos de operaciones](https://support.katanamrp.com/en/articles/5967098-entering-production-operations-costs)). Al terminar la
  orden, el costo real se reparte por igual entre las unidades producidas
  ([Katana, costos de fabricación](https://support.katanamrp.com/en/articles/5914362-manufacturing-costs-for-products)).
- **MRPeasy.** Tres partes: materiales, mano de obra (tiempo × costo por hora de cada persona, más un pago por pieza si lo hay) y gastos
  aplicados (la tarifa por hora del puesto, que cubre «amortización, mantenimiento, electricidad»). Al terminar, se recalcula con los
  tiempos reportados ([MRPeasy, rutas](https://www.mrpeasy.com/resources/user-manual/stock/items/details/routings/);
  [MRPeasy, puestos](https://www.mrpeasy.com/resources/user-manual/production-planning/work-stations/details)).
- **Business Central.** Costo = material + capacidad (gente y máquina) + subcontratación + gastos de capacidad + gastos de fabricación. Los
  gastos se ponen como porcentaje, como monto fijo por unidad, o los dos
  ([Microsoft Learn, costo estándar](https://learn.microsoft.com/en-us/dynamics365/business-central/finance-about-calculating-standard-cost)).
- **La confección, por minuto.** La guía de CBI arma un costo por minuto: (mano de obra directa + indirecta + gastos del año) ÷ minutos
  disponibles. El costo de coser una prenda es minutos estándar × costo por minuto × un margen de eficiencia (1,25 en su ejemplo)
  ([CBI](https://www.cbi.eu/market-information/apparel/how-calculate-cost-price-apparel-item)). De WFX, BlueCherry, Gerber y Lectra no
  encontré documentación pública de costeo que se pudiera leer.
- **La contabilidad lo pide.** La NIC 2 dice que el costo de un inventario fabricado incluye la mano de obra directa y una parte, calculada
  de forma sistemática, de los gastos indirectos de producción, fijos y variables (párrafo 12)
  ([NIC 2, texto en español](https://www.gub.uy/ministerio-economia-finanzas/sites/ministerio-economia-finanzas/files/2020-06/nic_02.pdf)).
  La Ley del Impuesto a la Renta define el costo de producción como materiales directos, mano de obra directa y costos indirectos de
  fabricación **[solo resumen del buscador]** ([SUNAT, LIR cap. V](https://www.sunat.gob.pe/legislacion/renta/ley/capv.pdf)).

**Actualización (2026-12-03, ADR-0732).** Felipe eligió primero meter la tasa en el costo de la prenda. Al ver que la planilla ya va al
resultado del mes y quedaría contada dos veces, la decisión final fue mostrarla **al lado**, como «Con el Taller», sin cambiar el costo. La
tasa sale de los últimos 3 períodos cerrados, ponderados por prendas buenas, y no del último: eso resuelve el punto 1 de abajo. El punto 2 ya
no aplica, porque el costo promedio no cambia de base. Lo que sigue explica la tasa, que es la misma.

**Cómo calza lo decidido.** La tasa de Felipe, (planilla + gastos) ÷ buenas, es la «tasa de carga del taller» por prenda.
Es la versión más simple del costo por minuto de CBI: no mide minutos, reparte por prenda **[inferencia]**. Su límite es que una casaca y un
polo cargan la misma mano de obra. Para 3 tiendas y 1 taller con prendas de esfuerzo parecido, alcanza; si un día pesa, el arreglo es un
factor por categoría, no un estudio de tiempos **[inferencia]**.

**Qué cuidar al construirla.** **[inferencia]**

1. **Un período flojo.** La NIC 2 dice que el gasto fijo por prenda «no se incrementará como consecuencia de un nivel bajo de producción»;
   lo que no se reparte va a gasto del período (párrafo 13). Con la tasa del último período, un mes de pocas buenas sube la tasa. Según el
   informe del 2026-12-02, en producción no se abre una orden nueva desde el 4-nov. Pregunta para el contador: qué hacer con la tasa cuando
   el último período tuvo pocas prendas (por ejemplo, tomar un período más largo o un mínimo de prendas). La decisión no cambia; cambia de
   qué período sale la tasa.
2. **El cambio de base y la alerta de costo.** El costo promedio de hoy no tiene mano de obra. El primer cierre de cada modelo con mano de
   obra subirá, y si la mano de obra pesa tanto como la tela y la maquila, puede pasar el doble y disparar la alerta de ADR-0298 en cada
   cierre. Conviene una fecha de corte y que la alerta compare contra un costo comparable.
3. **Una sola cuenta.** Eficiencia ya calcula planilla y gastos ÷ buenas por mes (`apps/web/lib/eficiencia-reglas.ts`). El cierre debe
   leer esa misma cuenta, no hacer otra.
4. **Si la planilla no llega.** La planilla viene de Dynamic. Si no responde, el cierre no debe quedar trabado ni inventar: usa la última
   tasa conocida y lo deja dicho.

### 4.B Segundas

La recomendación completa está en la sección 3.4. Aquí, lo que hacen los sistemas.

- **Odoo.** La prenda fallada se «desecha»: sale del inventario físico hacia una ubicación virtual de desecho. Una prenda terminada solo se
  desecha con la orden cerrada ([Odoo 19, desecho en fabricación](https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/workflows/scrap_manufacturing.html)).
  Odoo también permite «subproductos» con una parte del costo; en la versión estándar esa parte se escribe a mano **[solo resumen del
  buscador]** ([Cybrosys, subproductos en Odoo 18](https://www.cybrosys.com/blog/how-to-analyse-the-cost-share-of-by-products-in-odoo-18)).
- **MRPeasy.** Con control de calidad, lo producido queda «en espera». Lo rechazado pasa a un lote propio «rechazado», que no se puede
  vender, y se repara con una orden de servicio (vuelve como lote nuevo) o se da de baja
  ([MRPeasy, control de calidad](https://www.mrpeasy.com/resources/user-manual/settings/system/professional-functions/quality-control)).
- **Katana.** No encontré en su ayuda una forma de registrar segundas o calidad B.
- **AIMS360.** Lo recibido con daño va a un almacén de daños o a un modelo «dañado» **[marketing]**
  ([AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)).
- **Uphance.** Grado B: ubicación propia, fuera del disponible de precio completo **[blog del proveedor]**
  ([Uphance](https://www.uphance.com/blog/what-is-a-returns-disposition-workflow-and-why-it-affects-inventory-trust/)).
- **La contabilidad.** La NIC 2 (párrafo 14) dice que un subproducto de poco valor se mide a su valor neto de venta y ese monto se resta del
  costo del producto principal ([NIC 2](https://www.gub.uy/ministerio-economia-finanzas/sites/ministerio-economia-finanzas/files/2020-06/nic_02.pdf)).
  Llevado a CAYLA **[inferencia]**: que las buenas paguen el costo de las segundas (lo de hoy) es correcto mientras la segunda valga poco.
  Si un día se venden en cantidad, lo que se cobre por ellas debería bajar el costo de las buenas.

**CAYLA frente a ellos.** **[inferencia]** CAYLA ya separa la segunda de la buena y le pide un motivo, como MRPeasy. Lo que todos los
demás tienen y CAYLA no es **un lugar donde la segunda sigue existiendo** (la ubicación virtual de Odoo, el lote rechazado de MRPeasy, el
almacén de daños de AIMS360). En CAYLA, la segunda desaparece del sistema al anotarla.

### 4.C Maquila con kit y faltantes (decidido)

**Cómo mandan el kit los demás.**

- **Odoo.** El producto lleva una receta de tipo «subcontratación». Al confirmar la compra al maquilador, se crea un envío de componentes a
  una «ubicación de subcontratación»; al recibir el producto, los componentes se consumen ahí
  ([Odoo 18, reabastecer al subcontratista](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/subcontracting/subcontracting_resupply.html)).
- **Katana.** Una «orden de compra tercerizada»: cada línea suma la tarifa del contratista y el costo de los materiales, que se siguen en una
  ubicación propia de ese contratista ([Katana, fabricación por contrato](https://support.katanamrp.com/en/articles/6186028-basics-of-contract-manufacturing)).
  Si solo una parte se manda afuera (como la costura en CAYLA), Katana arma una cadena de productos intermedios y al final suma
  «materiales, operaciones internas y tarifas del contratista»
  ([Katana, tercerización parcial](https://support.katanamrp.com/en/articles/6215435-partially-outsourced-manufacturing)).
- **MRPeasy.** Dos formas. Una: el envío de materiales sale desde la orden de compra, y el costo es precio de la orden + materiales
  enviados. Otra: el proveedor figura como un «puesto» de la ruta; los materiales se reportan como consumidos en la orden y lo que cobra el
  proveedor se suma como gasto de fabricación
  ([MRPeasy, subcontratación](https://www.mrpeasy.com/resources/user-manual/settings/system/professional-functions/subcontracting)).
- **Business Central.** Un puesto de trabajo de subcontratación con su proveedor; al recibir, se registra la salida y el consumo de la
  orden. Mover materiales y prendas a medio hacer al subcontratista necesita una extensión de la edición Premium **[solo resumen del
  buscador]** ([Microsoft Learn, subcontratación](https://learn.microsoft.com/en-ca/dynamics365/business-central/production-how-to-subcontract-manufacturing)).
- **En Lima.** La maquila «recibe las prendas cortadas y habilitadas y las entrega cosidas» (investigación del 2026-10-13, con fuentes de
  SENATI y MINEDU).

**Los faltantes.** **Ninguno de los cuatro documenta un cobro automático al maquilador.** Las páginas de recepción de Katana y de Odoo no
dicen qué pasa si vuelven menos unidades o si el contratista pierde material
([Katana, recibir una orden tercerizada](https://support.katanamrp.com/en/articles/6186067-receiving-an-outsourced-purchase-order-opo);
[Odoo 18](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/subcontracting/subcontracting_resupply.html)).
Se resuelve afuera, con una nota de crédito del proveedor o un descuento en su pago **[inferencia: no lo encontré documentado]**. La
decisión de Felipe (lo decide en cada vuelta quien tiene Producción) es la forma manual de lo mismo, y es lo que corresponde cuando no hay
norma y lo fija el trato (sección 3.3).

**Qué cuidar al construirla.** **[inferencia]**

1. **Saber cuánto vale lo perdido.** Para cobrar la tela y los avíos de un faltante hay que saber qué llevaba cada prenda. Con los avíos
   saliendo en Habilitado (4.D), el kit por prenda queda registrado y el monto sale solo: faltantes × (tela por prenda + avíos por prenda).
2. **Que el cobro llegue a Por pagar** como un descuento al proveedor con su motivo, no como una nota suelta.
3. **Lo que no se cobra, ¿a dónde va?** Hoy lo cargan las buenas. La NIC 2 (párrafo 16) dice que las cantidades **anormales** de desperdicio
   no entran al costo del inventario: van a gasto del período
   ([NIC 2](https://www.gub.uy/ministerio-economia-finanzas/sites/ministerio-economia-finanzas/files/2020-06/nic_02.pdf)). Una pérdida normal
   (dentro del 3 % de R-31) puede seguir en las buenas; una vuelta con muchos faltantes no debería inflar el costo de la prenda. Es pregunta
   para el contador.

### 4.D Cuándo salen los avíos del estante (decidido: en Habilitado)

**Qué hacen los demás.**

- **Business Central** tiene las cuatro formas y escribe sus ventajas
  ([Microsoft Learn, descuento de componentes](https://learn.microsoft.com/en-us/dynamics365/business-central/production-how-to-flush-components-according-to-operation-output)):
  - **Todo al empezar la orden.** Sirve con pocas fallas, pocas operaciones y material que se usa al principio.
  - **Al empezar una operación.** El material sale recién en la operación que lo usa; sirve cuando hay componentes que no se necesitan
    hasta el final.
  - **Al terminar una operación.** Sale según las unidades que esa operación terminó de verdad.
  - **Todo al cerrar la orden.** Menos registro. Su desventaja, dicha por Microsoft: con el descuento automático «puede que no registres
    con exactitud, o ni te enteres» de lo que se desperdició. Y mientras no se descuenta, otras órdenes creen que el material está
    disponible.
- **AIMS360.** «Se entrega la lista de materiales en la etapa que la consume»: la tela al cortar y los avíos al coser **[marketing]**
  ([AIMS360](https://www.aims360.com/features-integrations/production-process-tracking)).
- **Katana** (complemento de pago). «Recoger» los materiales de una orden los saca del stock ese día y nadie más puede usarlos. Al cerrar,
  lo que sobró vuelve al estante ([Katana, recoger materiales](https://support.katanamrp.com/en/articles/11172448-picking-ingredients-for-a-manufacturing-order-mo)).
  Sin el complemento, se descuenta al terminar la orden con las cantidades reales
  ([Katana, completar una orden](https://support.katanamrp.com/en/articles/5914331-completing-a-manufacturing-order)).
- **Odoo.** En dos pasos, primero se «recogen componentes» hacia el lugar de fabricación y después se fabrica
  ([Odoo 18, fabricación en dos pasos](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/two_step_manufacturing.html)).
- **En la confección peruana.** El «habilitador» prepara el trabajo para entrar a la línea, registra los paquetes y alimenta cada puesto
  ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)). Habilitar es armar el kit que acompaña al corte.

| Momento | Ganas | Pagas |
|---|---|---|
| Al habilitar (el kit) | El estante dice la verdad desde ese día; el kit viaja con el corte y, si se pierde, se sabe qué se perdió | Hay que devolver lo que sobra; un paso más para el Taller |
| En la fase que lo usa | El avío sale recién cuando se usa (los botones, en Ojales y botones) | Cada fase debe registrar su consumo |
| Al cerrar (lo de hoy) | Nadie registra nada en el camino | El estante miente mientras la orden está abierta; la pérdida no se ve |

**Cómo calza lo decidido.** **[inferencia]** Habilitado es el «recoger» de Katana y la «entrega en la etapa que consume» de AIMS360, con el
nombre que ya usa la confección peruana. Encaja con la maquila: el kit sale del estante y viaja con el corte.

**Qué cuidar al construirla.** **[inferencia]**

1. **Devolver lo que sobra.** Al cerrar, lo que quedó del kit vuelve al estante, como hace Katana.
2. **El kit por lo cortado, no por lo planeado.** Si se cortaron 3 de más o de menos, el kit acompaña a lo que de verdad pasa a Habilitado.
3. **Lo que va a la maquila sigue siendo de CAYLA.** Los avíos del kit quedan «afuera» con las prendas hasta la Vuelta; así el faltante sabe
   qué avíos se perdieron (4.C).
4. **Un botón que se rompe se repone del estante** y se registra como consumo extra de la orden, no como un ajuste suelto.

### 4.E Alerta de variación de costo

**Qué hacen los demás.**

- **Odoo** muestra dos columnas, costo estimado de la orden y costo real; no encontré aviso ni color cuando se separan
  ([Odoo 18](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/mo_costs.html)).
- **MRPeasy** tiene un informe de eficiencia con materiales, gastos y mano de obra planificados contra reales, por unidad; la página no
  menciona alertas ([MRPeasy, estadísticas](https://www.mrpeasy.com/resources/user-manual/production-planning/statistics/)).
- **Katana** recalcula el costo con lo usado de verdad al terminar; no encontré aviso.
- **Business Central** compara costo esperado contra real con un porcentaje de desviación, en un informe de órdenes
  **[solo resumen del buscador]** ([Microsoft Learn, informe 99000791](https://learn.microsoft.com/en-au/Dynamics365/business-central/reports/report-99000791)).
  Con costo estándar, la diferencia (real − estándar) se registra como variación por tipo: material, capacidad, subcontratación, gastos
  ([Microsoft Learn, variación](https://learn.microsoft.com/en-us/dynamics365/business-central/design-details-variance)).
- **SAP** compara el costo nuevo contra el precio vigente antes de actualizarlo, con umbrales en porcentaje y en monto, y marca con un
  semáforo lo que se pasa **[solo resumen del buscador, versión antigua]**
  ([SAP Help, Price versus Cost Estimate](https://help.sap.com/doc/6297d7531a4d414de10000000a174cb4/1610%20002/en-US/9aa6d7531a4d414de10000000a174cb4.html)).

**CAYLA frente a ellos.** **[inferencia]** La regla de ADR-0298 compara el costo nuevo por prenda contra el costo promedio vigente (más del
doble, menos de 2/3, cero o igual o mayor que el precio de venta) y pide la firma del líder. Se parece al semáforo de SAP y va un paso más
allá, porque frena antes de entrar al promedio. Ninguno de los MRP de pyme revisados frena. Lo que le falta frente a Odoo y Business
Central es la otra comparación: **contra lo que la propia orden estimaba al abrirse** (tela del plan, tarifa de la maquila y, desde ahora,
la tasa de mano de obra). Esa comparación dice el porqué del desvío: «la tela rindió menos», «hubo más segundas». Y el aviso de la sección
4.A: al entrar la mano de obra, la banda va a saltar por el cambio de base, no por un error.

### 4.F La práctica peruana, en resumen

- **La ruta** se escribe «corte, habilitado, bordado, confección, acabado» (investigación del 2026-10-13, SENATI).
- **El habilitador** prepara y entrega el trabajo a la línea; al final cuenta, empaqueta y liquida la orden
  ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)).
- **Lo que vuelve del taller externo** se revisa al 100 % y se clasifica en primera, segunda e incompletos
  ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)). Es la misma Vuelta de CAYLA.
- **El avance (WIP)** se informa una vez por semana, con un diagrama de fechas por orden
  ([UNMSM](https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf)).
- **El servicio de confección se cobra por prenda**, calculado con minutos × valor del minuto (investigación del 2026-10-13, fuentes
  externas sin verificar). No encontré tarifas públicas actuales de Gamarra.
- **El costo en una MYPE** se arma con materia prima, insumos y mano de obra, con los gastos generales aparte **[solo resumen del buscador]**
  ([Perú Cámaras, guía de costos](https://perucamaras.org.pe/pdf/bv/2.%20Guia%20Practica%20para%20el%20calculo%20de%20Costos%20de%20Produccion%20y%20determinacion%20de%20precios.pdf);
  la página hoy da error 404).
- **La merma de tela** se vende por kilo como guaipe o trapo industrial
  ([UCSM](https://repositorio.ucsm.edu.pe/bitstreams/04d100a6-e210-4c98-903d-1b817dfec1e3/download)).
- **Lo fiscal** (NIC 2, Ley del Impuesto a la Renta, desmedros, donaciones e IGV) aparece en las secciones 3.2, 4.A y 4.C, y todo es tema
  del contador.

**Lo que no encontré.** Un modelo de contrato peruano de servicio de confección, una norma sobre faltantes o segundas de la maquila, y
tarifas públicas actuales por prenda. Las cifras de Lima que circulan en el repo son de la investigación del 2026-10-13 y están marcadas
ahí como no verificadas.

---

## 5. Fuentes

**Del repo (leídas el 2026-12-03):** `docs/investigacion/2026-12-02-taller-produccion-y-almacen/00-flujo-actual.md` y
`reports/Producción y almacén del taller.md` (rama `origin/claude/taller-workflow-management-ac6f99`);
`docs/investigacion/2026-10-13-produccion-rediseno/README.md`; `docs/adr/0133-produccion-modulo-propio-conectado-con-compras.md`;
`docs/adr/0298-un-costo-fuera-de-lo-normal-se-confirma-antes-de-entrar-al-promedio.md`;
`docs/adr/0400-produccion-la-orden-con-sus-fases-quien-las-hace-y-su-tela.md`;
`docs/adr/0474-el-costo-de-planilla-es-el-costo-real.md`; `docs/adr/0570-produccion-que-se-corrige-y-se-registra-facil.md`;
`docs/datos/15-COMO-OPERA-CAYLA.md` (R-30, R-31); `apps/web/lib/eficiencia-reglas.ts`.

**Odoo**

- Costos de la orden de fabricación (18.0): https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/mo_costs.html
- Reabastecer al subcontratista (18.0): https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/subcontracting/subcontracting_resupply.html
- Fabricación en dos pasos (18.0): https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/two_step_manufacturing.html
- Desecho en fabricación (19.0): https://www.odoo.com/documentation/19.0/applications/inventory_and_mrp/manufacturing/workflows/scrap_manufacturing.html
- Subproductos y su parte del costo, Cybrosys [solo resumen del buscador]: https://www.cybrosys.com/blog/how-to-analyse-the-cost-share-of-by-products-in-odoo-18

**Katana**

- Costos de operaciones: https://support.katanamrp.com/en/articles/5967098-entering-production-operations-costs
- Costos de fabricación: https://support.katanamrp.com/en/articles/5914362-manufacturing-costs-for-products
- Fabricación por contrato: https://support.katanamrp.com/en/articles/6186028-basics-of-contract-manufacturing
- Tercerización parcial: https://support.katanamrp.com/en/articles/6215435-partially-outsourced-manufacturing
- Recibir una orden tercerizada: https://support.katanamrp.com/en/articles/6186067-receiving-an-outsourced-purchase-order-opo
- Recoger materiales para una orden: https://support.katanamrp.com/en/articles/11172448-picking-ingredients-for-a-manufacturing-order-mo
- Completar una orden: https://support.katanamrp.com/en/articles/5914331-completing-a-manufacturing-order

**MRPeasy**

- Rutas: https://www.mrpeasy.com/resources/user-manual/stock/items/details/routings/
- Puestos de trabajo: https://www.mrpeasy.com/resources/user-manual/production-planning/work-stations/details
- Subcontratación: https://www.mrpeasy.com/resources/user-manual/settings/system/professional-functions/subcontracting
- Control de calidad: https://www.mrpeasy.com/resources/user-manual/settings/system/professional-functions/quality-control
- Estadísticas: https://www.mrpeasy.com/resources/user-manual/production-planning/statistics/

**Business Central y SAP**

- Costo estándar: https://learn.microsoft.com/en-us/dynamics365/business-central/finance-about-calculating-standard-cost
- Variación: https://learn.microsoft.com/en-us/dynamics365/business-central/design-details-variance
- Descuento de componentes: https://learn.microsoft.com/en-us/dynamics365/business-central/production-how-to-flush-components-according-to-operation-output
- Informe 99000791 [solo resumen del buscador]: https://learn.microsoft.com/en-au/Dynamics365/business-central/reports/report-99000791
- Subcontratación [solo resumen del buscador]: https://learn.microsoft.com/en-ca/dynamics365/business-central/production-how-to-subcontract-manufacturing
- SAP, Price versus Cost Estimate [solo resumen del buscador, versión antigua]: https://help.sap.com/doc/6297d7531a4d414de10000000a174cb4/1610%20002/en-US/9aa6d7531a4d414de10000000a174cb4.html

**Sistemas y guías de confección**

- AIMS360, seguimiento de producción [marketing]: https://www.aims360.com/features-integrations/production-process-tracking
- Uphance, clasificación por grado [blog del proveedor]: https://www.uphance.com/blog/what-is-a-returns-disposition-workflow-and-why-it-affects-inventory-trust/
- CBI, cómo calcular el costo de una prenda: https://www.cbi.eu/market-information/apparel/how-calculate-cost-price-apparel-item
- Online Clothing Study, cortar de más: https://onlineclothingstudy.com/2013/10/what-is-cut-to-ship-ratio-in-apparel.html
- INFLIBNET, defectos por etapa: https://ebooks.inflibnet.ac.in/hsp08/chapter/apparel-quality-analysis-common-defects-in-spreading-cutting-bundling-sewing-pressing-and-finishing-quality-control-in-apparel-production/
- Coltejer, manual de calidad de tela: https://www.coltejer.com.co/subidos/manual_calidad.pdf
- Shanghai Garment, responsabilidad en CMT [marketing]: https://shanghaigarment.com/?p=10201
- Wikipedia, Factory second: https://en.wikipedia.org/wiki/Factory_second

**Perú y contabilidad**

- Tesis UNMSM, talleres externos de una exportadora (Pérez Gao, 2017): https://eventosindustrial.unmsm.edu.pe/upg_old/archivos/TESIS2018/MAESTRIA/tesis8.pdf
- Tesis UCSM, merma de tela como guaipe (2021): https://repositorio.ucsm.edu.pe/bitstreams/04d100a6-e210-4c98-903d-1b817dfec1e3/download
- NIC 2, texto en español (copia del MEF de Uruguay; la del MEF del Perú no abrió): https://www.gub.uy/ministerio-economia-finanzas/sites/ministerio-economia-finanzas/files/2020-06/nic_02.pdf
- NIC 2, MEF del Perú (no abrió hoy): https://www.mef.gob.pe/contenidos/conta_publ/con_nor_co/vigentes/nic/SpanishRedBV2019_NIC02_GVT.pdf
- Ley del Impuesto a la Renta, capítulo V [solo resumen del buscador]: https://www.sunat.gob.pe/legislacion/renta/ley/capv.pdf
- SUNAT, informe 000095-2023 (desmedros): https://www.sunat.gob.pe/legislacion/oficios/2023/informe-oficios/i000095-2023-7T0000.pdf
- SUNAT, informe 153-2013 (retiro de bienes) [solo resumen del buscador]: https://www.sunat.gob.pe/legislacion/oficios/2013/informe-oficios/c153-2013.pdf
- SUNAT Orientación, donaciones e IGV [solo resumen del buscador]: https://orientacion.sunat.gob.pe/6878-04-3-tratamiento-de-las-donaciones-de-bienes-y-prestacion-de-servicios-gratuitos-respecto-del-impuesto-general-a-las-ventas-e-impuesto-selectivo-al-consumo
- Perú Retail, Gamarra Outlet [solo resumen del buscador]: https://www.peru-retail.com/tag/gamarra-outlet/
- Perú Cámaras, guía de costos [solo resumen del buscador; hoy da 404]: https://perucamaras.org.pe/pdf/bv/2.%20Guia%20Practica%20para%20el%20calculo%20de%20Costos%20de%20Produccion%20y%20determinacion%20de%20precios.pdf
- CAF/ADEX, «La confección del progreso» [no verificado hoy: el sitio bloquea la descarga]: https://scioteca.caf.com/bitstream/handle/123456789/437/La_confeccion_del_progreso._Subcontratacion_en_el_sector_de_textiles_de_exportacion_en_el_Peru.pdf
- Comisión Europea, prohibición de destruir ropa sin vender [solo resumen del buscador]: https://environment.ec.europa.eu/news/ban-destruction-unsold-clothes-and-shoes-enters-application-2026-07-17_en
