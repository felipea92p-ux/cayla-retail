# Venta mayorista desde el almacén propio y reglas de disponible (ATS/ATP, reservas, asignación, prioridad por canal)

Notas de investigación, 2026-12-02. Alcance: cómo los ERP de moda (AIMS360, ApparelMagic, BlueCherry, Uphance), las plataformas de pedido B2B (JOOR, NuORDER) y los ERP generales (Odoo, SAP Business One, Business Central) dejan que una marca con tiendas propias venda también al por mayor desde un mismo inventario. Al final van una sección corta de Perú (SUNAT) y lo adaptable a un taller.

Advertencias generales sobre las fuentes:
- Casi todo lo de AIMS360, ApparelMagic, Uphance y JOOR es **contenido del propio proveedor** (centro de ayuda, blog o página de producto). Describe lo que el sistema dice hacer, no una verificación independiente.
- BlueCherry (CGS) no publica documentación funcional abierta. No encontré su definición de ATS ni su lógica de asignación (ver Gaps).
- Las páginas de ayuda de NuORDER y algunas de SUNAT (cpe.sunat.gob.pe) devolvieron 403 al abrirlas. Lo que cito de ellas sale del extracto del buscador y lo marco así.
- Fechas: indico la de cada fuente cuando la página la trae. Lo anterior a 2025 va marcado como «antiguo».

---

## 1. «Available to Sell» (ATS) y «Available to Promise» (ATP): definiciones exactas, por estilo/color/talla, y venta contra WIP con ventanas de despacho

### Takeaway
No hay una fórmula única. Los ERP de moda calculan el ATS como **existencia + producción en curso (WIP) + en tránsito − pedidos abiertos**, por talla, para poder vender contra la producción futura. Los ERP generales separan dos cifras: el **disponible ahora**, que es la existencia menos lo comprometido, y el **ATP con fecha**, que es la existencia más las entradas programadas menos lo comprometido hasta la fecha pedida. La diferencia de fondo está en si se suman las entradas futuras y hasta qué fecha.

### Cited Findings
**ApparelMagic.** Publica sus fórmulas de inventario. La página no tiene fecha; el pie dice «Copyright © 2026».
- Inventario: `Inventory = Everything received + Everything returned (via Credit Memos) − Everything shipped (via Invoices)`. Es una cifra que se deriva de los eventos: recibido, devuelto y despachado. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- Ventas abiertas: `Open Sales = Open Customer Order Items`. Disponible ya: `Avail Now = Qty Inventory − Open Sales`. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- WIP: `WIP = Open Manufacturing Project Items + Open Finished Goods PO Items`. Es decir, las órdenes de producción abiertas más las órdenes de compra de producto terminado abiertas. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- En tránsito: «Units designated as in transit on receivers». — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- **Available to Sell:** `Qty Inventory + Qty WIP + Qty In-Transit − Qty Open Sales − BOM Demand Pass-Through − Bundle Demand Pass-Through`. Los dos últimos términos restan la demanda que consumen los kits y bundles. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- **Available to Allocate:** `Qty Inventory − (Qty Allocated + Qty Picked)`. «Allocated» y «Picked» son estados distintos de una misma unidad física, que sigue en inventario hasta que el pedido se despacha completo. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- «Need to Buy» se define como el inverso de la disponibilidad negativa, ajustado por mínimos de reposición. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)

**JOOR.** Plataforma de pedido B2B; artículo del 17-ago-2026.
- Define el ATS como el stock «physically available, unreserved, and ready to be allocated to a new order». Fórmula: `ATS = On-Hand Stock + Incoming Purchase Orders − Committed/Reserved Stock`. — [JOOR, ATS inventory](https://www.joor.com/insights/ats-inventory-real-time-visibility-wholesale)
- Lo comprometido «includes inventory already allocated to wholesale buyers, DTC orders, or marketplace channels». Recomienda una sola fuente central de inventario para todos los canales. — [JOOR, ATS inventory](https://www.joor.com/insights/ats-inventory-real-time-visibility-wholesale)

**Uphance.** Blog del 1-jun-2026, actualizado el 27-nov-2026. Propone **un ATS distinto para cada canal**:
- ATS del canal directo (DTC) = existencia − compromisos mayoristas dentro de la ventana de despacho − reservas de reposición − pedidos DTC sin despachar − colchón de seguridad. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)
- ATS mayorista = lo mismo, más las órdenes de compra o producción que llegan dentro de la ventana de despacho, menos lo apartado para DTC. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)
- La asignación debe correr «against the rolling ship window, not against the full open order book». Así no se retienen para el mayorista unidades con despacho lejano. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)

**AIMS360.** Página revisada el 20-oct-2026.
- La «intelligent allocation» asigna existencia y/o WIP a pedidos de clientes. Cada perfil elige si toma de la existencia, del WIP o de ambos. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)
- **Regla de fechas contra WIP:** la fecha de término del pedido tiene que ser posterior a la fecha de término del WIP. Contra existencia, la fecha de inicio o de término del pedido tiene que ser posterior a la fecha que se asigna. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)
- Por defecto solo considera pedidos no vencidos y WIP futuro. Los pedidos vencidos y el WIP vencido se incluyen solo si se activa la opción. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)
- «Allocation happens down to the size level on each order line». Que coincidan estilo y color no basta para dar el pedido por cubierto. El sistema no sobreasigna existencia ni WIP. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)

**NuORDER.** Plataforma de pedido B2B. La página de ayuda devolvió 403; lo que sigue sale de los extractos del buscador.
- Tiene tres tipos de disponibilidad. «Prebook» son estilos que aún no entran a producción y aceptan reservas futuras ilimitadas. «Immediate» es la existencia actual. «Future» es lo que llega con fecha. — [NuORDER, Prebook, Immediate, and Future availability overview](https://helpdesk.nuorder.com/hc/en-us/articles/203123355)
- En el archivo de inventario, una fila de prebook va con la cantidad en blanco. — [NuORDER, Inventory data overview](https://helpdesk.nuorder.com/hc/en-us/articles/115004734343)
- Las ventanas de despacho tienen un largo por defecto y uno mínimo. Para lo inmediato, «PERIOD START» es hoy o se deja en blanco. — [NuORDER, Inventory data template](https://helpdesk.nuorder.com/hc/en-us/articles/115005443846)
- En la integración con AIMS hay que fijar primero qué **% de unidades** queda disponible en NuORDER; sin ese valor el inventario no se sincroniza. Solo un almacén se sincroniza. — [NuORDER, AIMS integration](https://helpdesk.nuorder.com/hc/en-us/articles/205675469-AIMS-integration)

**SAP Business One.** Ayuda de la versión 9.2; es documentación **antigua** (cerca de 2016), pero el concepto se mantiene.
- `Available = In Stock + Ordered − Committed from the current date to the requested delivery date`. El «Available Quantity» es lo disponible para entregar en la fecha pedida, en el almacén elegido. — [SAP B1 Help 9.2, Item Availability Check](https://help.sap.com/saphelp_sbo92/helpdata/en/44/fd93c593202463e10000000a1553f7/content.htm)
- La revisión automática de disponibilidad salta cuando la cantidad del pedido supera lo disponible a la fecha de entrega. Ofrece estas salidas: Continue; Change to Available Quantity; Change to Earliest Availability (copia la fecha más temprana a la línea); ver el informe ATP; ver otros almacenes; artículos alternativos; borrar la fila. — [SAP B1 Help 9.2](https://help.sap.com/saphelp_sbo92/helpdata/en/44/fd93c593202463e10000000a1553f7/content.htm)

**Business Central.** Doc. del 16-nov-2026.
- El **ATP** «calculates dates based on the reservation system»: revisa las cantidades **no reservadas** en inventario frente a la producción, compras, traslados y devoluciones planificados. — [Microsoft Learn, Calculate order promising dates](https://learn.microsoft.com/en-us/dynamics365/business-central/sales-how-to-calculate-order-promising-dates)
- El **CTP** (Capable to Promise) es un «what if» solo para lo que no está en inventario ni en órdenes programadas. Calcula la fecha más temprana si hubiera que producirlo o comprarlo. Al aceptar la fecha se crean una línea de planificación y una reserva. — [Microsoft Learn, Calculate order promising dates](https://learn.microsoft.com/en-us/dynamics365/business-central/sales-how-to-calculate-order-promising-dates)
- Un artículo entra al cálculo de compromiso de fechas solo si está marcado como «Critical». — [Microsoft Learn, Calculate order promising dates](https://learn.microsoft.com/en-us/dynamics365/business-central/sales-how-to-calculate-order-promising-dates)

### Inferences
- El denominador común de todas las fuentes es: **físico − comprometido**, más opcionalmente **lo que entra con fecha**. Vender contra producción futura equivale a sumar el WIP **con su fecha de término** y exigir que la ventana del pedido la cubra (regla de AIMS360).
- El cálculo es siempre por **SKU = estilo + color + talla**. AIMS360 lo hace explícito: un pedido cubierto a nivel de estilo puede estar descubierto en la talla M.
- La fórmula de ApparelMagic (inventario = recibido + devuelto − despachado) muestra que **el inventario de estos sistemas es un saldo derivado de documentos**. ATS y ATP son cálculos encima de ese saldo, no columnas que se editan.

### Gaps
- **Conflicto de convenciones.** ApparelMagic y JOOR **suman** las entradas (WIP o compras); según el extracto del buscador, el blog de Shopify las **resta** (`ATS = On hand − (Outstanding POs + Outstanding sales + Future sales)`, [Shopify, ATS inventory](https://www.shopify.com/retail/ats-inventory)). Esa versión parece un error conceptual; no abrí la página para confirmarlo.
- **SAP B1.** La misma página de ayuda define «Ordered» como cantidad pedida por clientes, pero su ejemplo (una OC de 10, pedidos de 6 y 5, disponible 4) solo cuadra si «Ordered» son órdenes de compra y «Committed» pedidos de venta. No lo pude resolver con la doc. abierta.
- **BlueCherry.** No encontré su definición de ATS. Las fichas públicas (Capterra, SourceForge) solo listan «Allocation» y «allocation rules» como funciones ([SourceForge, ApparelMagic vs BlueCherry](https://www.sourceforge.net/software/compare/ApparelMagic-vs-BlueCherry)).
- **AIMS360.** Los resultados de búsqueda mencionan un informe «Open to Sell by Date (OTS)», pero no encontré una página que lo defina con su fórmula.

---

## 2. Reserva vs. asignación vs. picking: cuándo un pedido mayorista aparta unidades, cuándo queda asignado en firme y cómo se libera (fechas de cancelación, ventanas start/cancel)

### Takeaway
Los sistemas distinguen tres estados de una misma unidad física:
- **reservada o comprometida**: cuenta contra el disponible, pero no tiene caja ni ubicación;
- **asignada**: comprometida a una línea concreta, a nivel de talla, sin pickear todavía;
- **pickeada**: ya separada en el almacén.

La unidad **sale del inventario recién al despachar o facturar**. La liberación ocurre al cancelar la reserva o el pick ticket. En moda, además, la «cancel date» del pedido mayorista marca el límite después del cual el comprador puede rechazar la mercadería.

### Cited Findings
**AIMS360.**
- «Allocated goods are committed, not picked». Los pick tickets se crean desde la asignación y se pueden modificar o cancelar, y entonces esas unidades se pickean para otro pedido. Después del picking vienen el empaque, el etiquetado y la factura. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)
- Plantillas de asignación. Las **estáticas** fijan las líneas exactas elegidas. Las **dinámicas** guardan el orden y el filtro, de modo que cada corrida toma los pedidos que cumplen en ese momento. Las corridas quedan registradas: qué se asignó a qué pedido. La asignación inteligente, una vez activada en una base, no se puede desactivar. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)

**ApparelMagic.**
- Lleva «Allocated» y «Picked» como estados separados. `Avail to Alloc = Inventory − (Allocated + Picked)`. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- Permite cumplir pedidos por fecha de vencimiento más temprana, prioridad del cliente, disponibilidad por estilo u orden personalizado, y desasignar y reasignar pedidos sueltos o por lote. Esto sale del extracto del buscador sobre su página de fulfillment. — [ApparelMagic, Apparel Order Fulfillment Software](https://apparelmagic.com/?p=15742)

**Odoo 18.0.** La reserva se configura **por tipo de operación**, en Inventory › Configuration › Operations Types, con tres métodos:
- «At Confirmation»: reserva al confirmar el pedido, solo si hay stock.
- «Manually»: la disponibilidad se revisa y se reserva a mano.
- «Before scheduled date»: reserva N días antes de la fecha de entrega. Las transferencias marcadas con estrella pueden reservar antes («days before when starred»). Este método no existe en recepciones.
- Fuente: [Odoo 18 docs, Reservation methods](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/shipping_receiving/reservation_methods.html)

**Business Central.** Doc. de reservas de 2025-06-10.
- Se puede reservar contra **inventario** o contra **suministro entrante**: líneas de compra, órdenes de producción, traslados. Hay acciones «Auto Reserve», «Reserve from Current Line» y «Cancel Reservation from Current Line». La reserva se cambia o se cancela desde «Reservation Entries». — [Microsoft Learn, How to reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)
- El campo «Reserved from stock» indica si una línea u orden se puede despachar o pickear. — [Microsoft Learn, How to reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)
- La «Reservation Worksheet» reserva y asigna en lote; por ejemplo, producción semanal y ventas a diario. — [Microsoft Learn, How to reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)

**SAP B1.** Fuente de learning.sap.com, citada vía extracto del buscador.
- Al confirmar la disponibilidad en el pedido, la cantidad queda **committed**. La entrega (delivery) baja después la existencia y lo comprometido a la vez. — [SAP Learning, Automating the Sales Process](https://learning.sap.com/courses/managing-logistics-in-sap-business-one/automating-the-sales-process-with-pick-and-pack-availability-checking-and-the-document-generation-wizard)

**Ventanas start/cancel.** Glosario de SPS Commerce, actualizado el 26-ago-2026.
- «Start Ship Date» es la fecha más temprana en que un transportista puede recoger la mercadería del proveedor para ese pedido; despachar antes desordena la recepción del retailer. — [SPS Commerce, Fashion Supply Chain Glossary](https://www.spscommerce.com/community/articles/a-fashion-supply-chain-glossary-for-retail-compliance-and-apparel-terminology)
- «Cancel Date» es «the last day a retailer will accept a shipment»; si se pasa, el comprador puede rechazar la mercadería. «Ship Window» es el plazo entre las dos fechas. — [SPS Commerce, Fashion Supply Chain Glossary](https://www.spscommerce.com/community/articles/a-fashion-supply-chain-glossary-for-retail-compliance-and-apparel-terminology)

**Liberación por fecha (Uphance, blog del 16-jul-2026).**
- Una orden de compra aprobada con ventana de despacho se trata como un contrato. Las unidades retenidas para un pedido comprometido que no se libera a su fecha de corte **vuelven automáticamente** al siguiente canal del ranking. Una consulta mayorista que no se convirtió en orden de compra no tiene derecho al stock. — [Uphance, Channel priority when stock runs low](https://www.uphance.com/blog/channel-priority-when-stock-runs-low/)
- Toda orden de compra tiene fecha de cancelación. Los pedidos que no alcanzan el umbral de llenado antes de la cancelación se marcan para que el comprador los recorte. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)

### Inferences
- La secuencia que comparten los sistemas es: **pedido confirmado → reserva o compromiso (cuenta contra el disponible) → asignación por talla (pick ticket) → picking → empaque → factura o despacho (recién aquí baja el inventario)**.
- La reserva es «blanda»: se puede cancelar o mover. El despacho es «duro»: genera un documento y un movimiento.
- Las fechas de la ventana cumplen dos funciones: **limitan qué existencia o WIP puede asignarse** (AIMS360, Uphance) y **limitan cuánto tiempo se retiene una unidad** antes de liberarla (Uphance).

### Gaps
- No encontré en documentación oficial (AIMS360, ApparelMagic, Odoo, Business Central) una **liberación automática de la reserva al vencer la cancel date**. Uphance la describe como política recomendada, no como un campo de configuración documentado.
- La página de Odoo 18 abierta no trata «unreserve» ni la cantidad pronosticada (forecasted). La de entrega en tres pasos devolvió 404.

---

## 3. Prioridad entre tiendas propias (retail/DTC) y cuentas mayoristas: cantidades protegidas, reglas por canal, orden de llegada vs. clientes prioritarios

### Takeaway
El patrón dominante es **un solo inventario con «pools» con nombre**: lo comprometido al mayorista se protege y el canal propio ve el resto. Además, hay un **ranking explícito de clientes o canales** que solo se activa cuando el stock escasea. Los ERP generales lo implementan con un campo de **prioridad del cliente** y una política de reparto (completo, proporcional o por prioridad). Las plataformas B2B publican solo un **porcentaje** del inventario.

### Cited Findings
**Pool protegido.**
- Uphance llama al pool mayorista protegido «the architectural piece most brands miss»: esas unidades van en un pool «separate, named, protected… that ecommerce cannot touch». — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)
- Ejemplo de Uphance: 1.200 en existencia, 900 comprometidos a mayoristas y 100 reservados para una cuenta clave dejan 200 para el canal directo. Que esos 200 sean compartidos o exclusivos del canal directo es una decisión de política. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)

**Ranking por canal (Uphance, 16-jul-2026).**
- Orden por defecto: EDI mayorista con ventana comprometida → cuentas especializadas clave con orden de compra abierta → portal B2B de cuentas establecidas → DTC a precio completo → marketplace → canales de descuento. — [Uphance, Channel priority](https://www.uphance.com/blog/channel-priority-when-stock-runs-low/)
- Criterios de ese orden: compromiso contractual primero, luego el costo de fallar, luego el valor de la relación. — [Uphance, Channel priority](https://www.uphance.com/blog/channel-priority-when-stock-runs-low/)
- **Disparador**: la asignación por prioridad se activa cuando lo disponible en la red para un SKU baja de **dos semanas de demanda futura**. Se mide por SKU porque las tallas M y L llegan antes al umbral. — [Uphance, Channel priority](https://www.uphance.com/blog/channel-priority-when-stock-runs-low/)
- Un dueño (jefe de operaciones o de mayorista) tiene la autoridad de excepción. El artículo estima que la regla resuelve cerca del 90 % de los casos. — [Uphance, Channel priority](https://www.uphance.com/blog/channel-priority-when-stock-runs-low/)

**Niveles de cliente y desempates (Uphance).**
- Nivel 1: cuentas estratégicas, protegidas «at any cost». Nivel 2: el grueso, llenado hasta una tasa publicada. Nivel 3: oportunistas (off-price), que toman lo que sobra. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)
- Criterios de nivel: volumen anual, historial de pago, tasa de chargebacks, cumplimiento, valor estratégico. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)
- Desempate dentro de un nivel: fecha de recepción de la orden de compra → fecha de despacho pedida → qué pedido sale más completo con el stock actual → tamaño de la cuenta. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)
- Respuesta a una producción que sale corta, decidida y escrita de antemano: prorratear el nivel 2, mantener entero el nivel 1 y recortar el nivel 3, o avisar al planificador. Toda excepción deja registro: quién aprobó, cuándo, asignación original y nueva, motivo y unidades. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)

**AIMS360.**
- Criterios de prioridad: fecha de término, fecha de ingreso del pedido, pedidos factorizados, **prioridad del cliente** (número menor va primero), estado del pedido (abiertos antes que en espera) y campos propios. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)
- Orden sugerido: fecha de término → factorizados → prioridad del cliente → fecha de ingreso como desempate. Primero asigna a los pedidos prioritarios a nivel de talla y luego reparte el resto. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)

**Business Central.** Políticas de reparto de la Reservation Worksheet:
- «Basic (No Conflicts)»: asigna solo si toda la demanda se cubre completa; si no alcanza, no asigna y se hace a mano.
- «Equally»: reparte por igual (con 12 en stock, 6 y 6).
- «By Customer Priority»: según el campo **Priority** de la ficha del cliente.
- Fuente: [Microsoft Learn, How to reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)

**NuORDER.** Exige fijar el **% de unidades** que se publica en la plataforma mayorista antes de sincronizar. Esto sale del extracto del buscador. — [NuORDER, AIMS integration](https://helpdesk.nuorder.com/hc/en-us/articles/205675469-AIMS-integration)

**JOOR.** Recomienda una fuente central única; lo comprometido incluye mayorista, DTC y marketplaces. — [JOOR, ATS inventory](https://www.joor.com/insights/ats-inventory-real-time-visibility-wholesale)

### Inferences
- Hay tres mecanismos, de menor a mayor complejidad:
  1. **orden de llegada** con reserva al confirmar (lo que hacen por defecto Odoo y SAP B1);
  2. **porcentaje o cupo publicado** al canal mayorista (NuORDER);
  3. **pools con nombre más ranking más disparador por SKU** (Uphance, AIMS360).
- En todas las fuentes, la prioridad es **por SKU (talla)** y **dentro de una ventana de fechas**, nunca a nivel de estilo ni sobre todo el libro de pedidos.
- Para una marca cuyas «tiendas propias» se abastecen por traslado interno, el canal propio cumple el papel del «DTC» de estas fuentes: su reposición es demanda que compite con el pedido mayorista. Uphance la resta como «replenishment reserves».

### Gaps
- No encontré documentación oficial de un ERP que trate el **traslado a tiendas propias** como demanda con prioridad configurable frente a pedidos de terceros. Las fuentes hablan de DTC/e-commerce, no de reposición de tiendas físicas propias.
- Uphance no da porcentajes ni colchones numéricos: rechaza el stock de seguridad como solución. No hay cifras de referencia de la industria.

---

## 4. Particularidades mayoristas en moda: prepacks y curvas de talla, mínimos, listas de precios por cliente, line sheets, crédito, chargebacks y devoluciones

### Takeaway
En moda, el pedido mayorista se arma en **prepacks**: una proporción fija de tallas por estilo y color que en AIMS360 **no es stock aparte**, solo una forma de pedir. El pedido trae una **ventana start/cancel**. El cliente tiene **condiciones de crédito y precio propias**. Las devoluciones van con **autorización (RA/RMA) atada a la factura** y nota de crédito. Los chargebacks son multas del retailer por incumplir: faltantes, fuera de ventana, rotulado.

### Cited Findings
**Prepacks.**
- AIMS360 (actualizado el 7-nov-2026): un prepack es «a set size breakdown for one style and color that wholesale buyers order as one unit», también llamado ratio pack. Se fija por escala de tallas (p. ej. 1-2-2-1) y se usa «in order entry and as minimum order quantities». — [AIMS360, Case pack vs prepack vs bundle](https://www.aims360.com/fashion-business-resources/case-pack-vs-prepack-vs-bundles-apparel-software-erp)
- En AIMS360, «A prepack is a selling ratio, not separate stock: the units stay in inventory by size». En cambio, el **case pack** es un número de estilo propio, con inventario y WIP propios. El **bundle** no tiene stock: su disponible es el mínimo de (disponible del componente ÷ unidades que usa). — [AIMS360, Case pack vs prepack vs bundle](https://www.aims360.com/fashion-business-resources/case-pack-vs-prepack-vs-bundles-apparel-software-erp)
- Si falta stock al armar cajas, AIMS360 deja elegir «All or Nothing, Allow Fewer or Ignore Stock». La caja y sus unidades tienen que estar en el mismo almacén. «Scan and Pack» empaca por prepack. — [AIMS360, Case pack vs prepack vs bundle](https://www.aims360.com/fashion-business-resources/case-pack-vs-prepack-vs-bundles-apparel-software-erp)
- SPS Commerce define el prepack de otra forma: «a fixed assortment of various sizes and colors contained within a single shipping carton». Puede **mezclar colores**, a diferencia de AIMS360, que lo limita a un estilo y color. También define la «Size Curve» como la proporción de tallas según la demanda esperada. — [SPS Commerce Glossary](https://www.spscommerce.com/community/articles/a-fashion-supply-chain-glossary-for-retail-compliance-and-apparel-terminology)

**Line sheet, pre-book y OTB** (SPS Commerce).
- Line sheet: «a concise sales tool used in wholesale that provides buyers with essential product details».
- Pre-book: pedidos de retailers por productos que aún no entran a producción.
- Open-to-buy: el presupuesto de compra del comprador para un periodo.
- Market week: la semana en que se toman los pedidos de temporada.
- Fuente: [SPS Commerce Glossary](https://www.spscommerce.com/community/articles/a-fashion-supply-chain-glossary-for-retail-compliance-and-apparel-terminology)

**Otros términos comerciales** (SPS Commerce).
- «Allowance»: descuento o crédito pactado.
- «Markdown Money»: pago del proveedor al retailer para compensar la rebaja.
- «Floor-Ready»: mercadería que llega con etiquetas, UPC y ganchos.
- Fuente: [SPS Commerce Glossary](https://www.spscommerce.com/community/articles/a-fashion-supply-chain-glossary-for-retail-compliance-and-apparel-terminology)

**Prioridad del cliente.** Business Central guarda la prioridad del cliente en un campo **Priority** de la ficha y la usa para repartir el stock escaso. — [Microsoft Learn, How to reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)

**Devoluciones mayoristas (AIMS360, 30-jul-2025).**
- El RMA es «the official process that authorizes and tracks the return». Se crea por factura, por cliente o por estilo, y las notas de crédito van «tied to invoices». — [AIMS360, Returns/RMA](https://www.aims360.com/fashion-business-resources/apparel-erp-returns-rma-management-wholesale-retail-dtc)
- Destino según el estado de la prenda: reingreso o castigo, con códigos de daño y envío a reparación. Motivos configurables con sub-motivos. — [AIMS360, Returns/RMA](https://www.aims360.com/fashion-business-resources/apparel-erp-returns-rma-management-wholesale-retail-dtc)
- El crédito se puede aplicar a facturas abiertas, dejar sin aplicar o devolver. Devoluciones, créditos y chargebacks de tiendas por departamento llegan por EDI. — [AIMS360, Returns/RMA](https://www.aims360.com/fashion-business-resources/apparel-erp-returns-rma-management-wholesale-retail-dtc)

**Chargebacks y despachos parciales.**
- SPS Commerce vincula el incumplimiento de la ventana de despacho con «compliance chargebacks». — [SPS Commerce Glossary](https://www.spscommerce.com/community/articles/a-fashion-supply-chain-glossary-for-retail-compliance-and-apparel-terminology)
- Uphance usa la tasa de chargebacks como criterio para el nivel del cliente. Fija por nivel un umbral de llenado de línea: por debajo, el despacho parcial se retiene y no se libera. — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)
- La política define qué sustituciones se permiten (una talla arriba o abajo dentro del mismo color) y cuáles no (ni estilo ni color base). — [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/)

### Inferences
- Para el inventario, el prepack es una **regla de venta y empaque**, no un artículo aparte: el disponible sigue contándose por talla y el prepack solo obliga a reservar varias tallas juntas. El case pack, en cambio, sí se trata como SKU propio.
- Chargebacks, EDI, ASN y markdown money son mecánica de **grandes retailers** (tiendas por departamento). Con tiendas multimarca pequeñas, lo esperable es pedido simple, precio pactado y condición de pago; esto es una inferencia y no está verificado en el mercado peruano.

### Gaps
- **Listas de precios por cliente y términos de crédito.** No abrí una página oficial que los documente con detalle. Los resultados de búsqueda sobre AIMS360 mencionan precios por cuenta, talla y cantidad, límites de crédito y condiciones de pago, y factoring ([AIMS360, ERP for wholesale distributors](https://www.aims360.com/business-models/erp-for-wholesale-distributors)), sin verificar en la página completa.
- **Pedido mínimo (MOQ).** No encontré una definición estándar. AIMS360 solo dice que el prepack puede funcionar como mínimo.
- **Penalidades de chargeback.** No hay cifras verificables: varían por retailer y solo aparecieron en términos comerciales de terceros que no abrí.

---

## 5. Flujo documental: pedido de venta → pick ticket → packing list → factura → despacho; cómo sale el stock del almacén de fábrica

### Takeaway
El flujo estándar es:
1. **pedido** (compromete);
2. **asignación** (por talla);
3. **pick ticket**;
4. **picking y empaque**, con packing list / scan & pack y ASN si el cliente lo exige;
5. **factura y despacho**.

El stock físico **baja con el documento de salida** (despacho/entrega o factura), no con el pedido ni con el pick ticket.

### Cited Findings
- **ApparelMagic.** El inventario se mueve solo con documentos: sube con recepciones y notas de crédito (devoluciones) y baja con las facturas (despachos). La unidad sigue físicamente en inventario hasta que el pedido se despacha completo. — [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- **ApparelMagic.** Define los pick tickets como «slips of paper that tell you what to pick off your shelves and pack for shipment». Listan el artículo, la cantidad y el estilo exacto. Esto sale de su guía de inventario en PDF, creada en marzo de 2022 (**antigua**). — [ApparelMagic, Clothing Inventory Management Guide (PDF)](https://apparelmagic.com/wp-content/uploads/ApparelMagic-Clothing-Inventory-Management-Guide.pdf)
- **AIMS360.** La asignación compromete sin pickear. El pick ticket nace de la asignación y luego vienen el empaque, el etiquetado y la factura. Si se cancela el pick ticket, las unidades quedan libres para otro pedido. — [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)
- **Extensiv (3PL).** Su integración con ApparelMagic puede asignar, crear pick tickets, crear facturas y registrar pagos. Esto sale del extracto del buscador. — [Extensiv, ApparelMagic OMS](https://help.extensiv.com/366928-apparelmagic-oms/1624727-apparelmagic-oms-overview)
- **SAP B1.** La entrega (delivery) baja a la vez la existencia y lo comprometido. Esto sale del extracto del buscador. — [SAP Learning](https://learning.sap.com/courses/managing-logistics-in-sap-business-one/automating-the-sales-process-with-pick-and-pack-availability-checking-and-the-document-generation-wizard)
- **Business Central.** Calcula las fechas así: `Shipment Date + Outbound Whse. Handling Time = Planned Shipment Date` y `Planned Shipment Date + Shipping Time = Planned Delivery Date`. Los tiempos de manipulación de almacén se configuran por ubicación (Location Card). Si no hay stock pickeable en la fecha de despacho, avisa con un stock-out warning. — [Microsoft Learn, Calculate order promising dates](https://learn.microsoft.com/en-us/dynamics365/business-central/sales-how-to-calculate-order-promising-dates)
- **Odoo.** El método de reserva también se puede aplicar a traslados internos, órdenes de fabricación y reparaciones; cada tipo de operación tiene el suyo. — [Odoo 18, Reservation methods](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/shipping_receiving/reservation_methods.html)

### Inferences
- En todos los sistemas, **el traslado a tienda propia y la venta a un tercero usan el mismo esqueleto**: reservar → pickear → documento de salida. Cambian el documento de salida (traslado interno o factura más guía) y el destino (otra ubicación propia o un cliente).
- Que el stock baje con el despacho o la factura cuadra con un libro de movimientos donde la salida es el único hecho que mueve el saldo. La reserva vive aparte, como compromiso.

### Gaps
- No pude abrir la doc. de Odoo de entrega en 3 pasos (pick → pack → ship; devolvió 404), así que no cito en qué paso Odoo baja el stock.
- No encontré una fuente oficial que describa el **packing list** como documento separado en ApparelMagic o AIMS360. AIMS360 lo menciona como algo que Scan & Pack verifica junto al ASN, pero solo en extractos del buscador.

---

## 6. Perú: documentos para una venta B2B despachada desde un taller que es establecimiento del mismo RUC (factura electrónica y guía de remisión remitente)

### Takeaway
- La venta a otra empresa lleva **factura**, porque el comprador necesita sustentar costo o gasto y crédito fiscal, y debe consignar su RUC.
- Si el vendedor traslada los bienes, el **propietario al inicio del traslado** emite la **guía de remisión remitente** (hoy electrónica, GRE) con motivo «Venta».
- Desde el **13-jul-2022**, la factura ya **no sustituye** a la guía en los traslados a cargo del vendedor o del comprador.
- El taller como punto de partida tiene que ser un **establecimiento declarado en el RUC**.
- Los traslados del taller a las tiendas propias usan el motivo «Traslado entre establecimientos de la misma empresa».

### Cited Findings
**Factura** (orientación SUNAT).
- Se emite «En operaciones entre empresas y/o personas que necesitan acreditar costo o gasto para efecto tributario», para sustentar el IGV y «poder ejercer… el derecho al crédito fiscal». — [SUNAT Orientación, 02. Factura](https://orientacion.sunat.gob.pe/node/474)
- Requiere el «Número de RUC del adquiriente o usuario». — [SUNAT Orientación, 02. Factura](https://orientacion.sunat.gob.pe/node/474)

**Quién emite la guía remitente** (texto de 2006, **antiguo** y modificado después).
- El art. 18 num. 1.1 del Reglamento de Comprobantes de Pago dice que la emite «El propietario o poseedor de los bienes al inicio del traslado, con ocasión de su transferencia», e incluye la «remisión entre establecimientos de una misma empresa». — [SUNAT, RS 064-2006/SUNAT (Cap. V RCP)](https://www.sunat.gob.pe/legislacion/superin/2006/064.htm)
- **Motivos de traslado** de la guía remitente: venta, compra, devolución, consignación, importación, exportación y «Traslado entre establecimientos de la misma empresa», entre otros. — [SUNAT Orientación, 02. Guía de Remisión Remitente](https://orientacion.sunat.gob.pe/02-guia-de-remision-remitente); [RS 064-2006, art. 19 num. 1.4](https://www.sunat.gob.pe/legislacion/superin/2006/064.htm)

**Establecimientos declarados en el RUC.**
- En el traslado entre establecimientos de una misma empresa, las direcciones de partida y llegada deben estar «declaradas en el Registro Único de Contribuyentes» (art. 20 num. 3.2 del texto de 2006). — [RS 064-2006](https://www.sunat.gob.pe/legislacion/superin/2006/064.htm)
- La guía consigna el domicilio fiscal y el del establecimiento del punto de emisión. — [SUNAT Orientación, 02. Guía de Remisión Remitente](https://orientacion.sunat.gob.pe/02-guia-de-remision-remitente)

**Fin de la factura como sustento del traslado.**
- Según la página de SUNAT, eran excepciones a la guía el traslado a cargo del comprador (sustentado con la factura), el traslado a cargo del vendedor (factura con placa, licencia y direcciones) y la liquidación de compra.
- Las tres figuran como **derogadas** por el num. 1.1 de la Única Disposición Complementaria Derogatoria de la **RS 000123-2022/SUNAT**, desde el **13.07.2022**.
- Sigue **vigente** solo el traslado por consumidores finales, sustentado con boleta o ticket.
- Fuente: [SUNAT Orientación, 04. Excepciones GRR](https://orientacion.sunat.gob.pe/04-excepciones-en-la-emision-de-guia-de-remision-remitente)

**RS 000123-2022/SUNAT** (08-jul-2022, vigente desde el 13-jul-2022; el párrafo 1.6 de su Disposición Derogatoria, desde el 01-dic-2022).
- Fija que «la regla general para la emisión de las guías de remisión sea electrónica».
- Designa emisores electrónicos de GRE en forma progresiva (art. 7, anexo X).
- Contenido de la GRE remitente:
  - modalidad de traslado (privado o público) y datos del destinatario;
  - motivo, y en «venta con entrega a terceros», los datos del comprador y del destinatario;
  - «código de establecimiento del punto de partida y el código de establecimiento del punto de llegada»;
  - fecha de inicio del traslado (transporte privado) o de entrega al transportista (público);
  - la **serie y número de la factura** relacionada, «cuando se cuente con dicha información»;
  - en transporte privado, la placa, el documento, el nombre y la licencia del conductor;
  - en transporte público, el RUC del transportista.
- Fuente: [SUNAT, RS 000123-2022/SUNAT (PDF)](https://www.sunat.gob.pe/legislacion/superin/2022/123-2022.pdf)

**RS 000108-2026/SUNAT** (29-may-2026).
- Según su título, «modifica los sujetos obligados a emitir la guía de remisión remitente, incorpora un documento relacionado con el traslado de mercancía extranjera, establece nuevos supuestos para emitir la guía de remisión electrónica por evento y otros».
- Sus considerandos tratan sobre todo de agencias de aduana y terminales portuarios.
- Fuente: [SUNAT, RS 000108-2026/SUNAT (PDF)](https://www.sunat.gob.pe/legislacion/superin/2026/000108-2026.pdf)

**Oportunidad de emisión (análogo).** Para la GRE de **bienes fiscalizados** (no aplica a prendas), la RS 271-2013 manda emitir la guía antes del inicio del traslado en transporte privado, y antes de entregar los bienes al transportista en transporte público. — [SUNAT, Preguntas frecuentes GRE-BF (PDF)](https://orientacion.sunat.gob.pe/sites/default/files/inline-files/PreguntasFrecuentesGREAspectosGenerales1012.pdf)

### Inferences
- La venta mayorista desde el taller produce **dos documentos SUNAT por despacho**: la factura electrónica al cliente con RUC (vía el PSE que ya transmite comprobantes) y la GRE remitente con motivo «Venta». La guía referencia la factura y lleva como punto de partida el código de establecimiento del taller.
- El traslado taller → tienda propia ya lleva GRE con motivo «Traslado entre establecimientos de la misma empresa». La venta a un tercero cambia el motivo, el destinatario (RUC del cliente) y añade la factura.
- Si se despacha por courier o empresa de transporte (transporte público), el transportista emite además su propia GRE transportista. La GRE remitente lleva entonces el RUC del transportista.
- Si alguna vez se entrega en **consignación** a tiendas de terceros, ese es un motivo de traslado distinto («consignación»), sin venta en ese momento. Las devoluciones de clientes mayoristas tienen su motivo («devolución») y, en lo comercial, una nota de crédito.

### Gaps (puntos abiertos para el contador)
1. **¿El taller está declarado como establecimiento anexo en el RUC?** Sin eso no tiene código de establecimiento para el punto de partida de la GRE.
2. **¿Cuándo nace la obligación de emitir la factura en venta de bienes?** En la entrega o en el pago, lo que ocurra primero (RCP art. 5). No lo verifiqué en el texto vigente, y define si la factura se emite al despachar o al confirmar un pedido con adelanto.
3. **¿La factura sigue sustentando el traslado en algún caso?** Un extracto del buscador sobre una página de cpe.sunat.gob.pe, que devolvió 403, sostenía que el remitente podía sustentar el traslado con su factura electrónica («FE-remitente»). Eso **contradice** lo que SUNAT Orientación marca como derogado desde el 13-jul-2022. Hay que confirmarlo con el contador y con el texto vigente del RCP.
4. **Qué exige el motivo «Traslado entre establecimientos».** El ítem d) de la RS 123-2022 (códigos de establecimiento de partida y llegada) no se pudo leer completo: el texto extraído del PDF perdió la frase que dice a qué motivo aplica. Hay que confirmar si es obligatorio para traslados internos, para ventas o para ambos.
5. **Plazo de emisión de la GRE remitente general.** Lo que cito de «antes del inicio del traslado» es para bienes fiscalizados. Hay que confirmar la regla general vigente.
6. **RS 000108-2026.** Confirmar que no cambia nada para una venta nacional de prendas. Solo leí su título y considerandos.
7. **Un pedido mayorista con adelanto o pago anticipado.** Confirmar el tratamiento (factura por anticipo y luego factura final con deducción) si se vende contra producción futura con depósito.

---

## 7. Lo adaptable a un taller que algún día venderá al por mayor: conceptos mínimos y orden en que una marca pequeña suele adoptarlos

### Takeaway
Lo mínimo común a todos los sistemas revisados cabe en siete conceptos. En orden de dependencia:
1. **cliente mayorista** con RUC, condiciones de pago y prioridad;
2. **pedido mayorista** con líneas por SKU y ventana de despacho;
3. **disponible por SKU en el almacén del taller** = físico − comprometido;
4. **reserva** como compromiso que se puede cancelar, separada del movimiento;
5. **despacho** como el único hecho que baja el stock, con factura y GRE;
6. **regla de prioridad** frente a la reposición de las tiendas propias: pool protegido o ranking;
7. después, **venta contra producción futura** (WIP con fecha), **prepacks** y **devoluciones con RA/RMA**.

Chargebacks, EDI, ASN y porcentajes publicados en plataformas B2B corresponden a una escala que una marca pequeña no necesita al inicio.

### Cited Findings
- El inventario como saldo derivado de documentos (recibido + devuelto − despachado), con «Allocated» y «Picked» como estados aparte: [ApparelMagic, 10 Formulas](https://apparelmagic.com/blog/10-formulas-to-calculate-fashion-inventory-with-apparelmagic/)
- Disponible con fecha = existencia + entradas − comprometido hasta la fecha pedida: [SAP B1 Help 9.2](https://help.sap.com/saphelp_sbo92/helpdata/en/44/fd93c593202463e10000000a1553f7/content.htm). ATP = lo no reservado más los recibos planificados: [Microsoft Learn, order promising](https://learn.microsoft.com/en-us/dynamics365/business-central/sales-how-to-calculate-order-promising-dates)
- La reserva se puede cancelar y se puede hacer contra inventario o contra suministro entrante, como una orden de producción: [Microsoft Learn, How to reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)
- El método de reserva es configurable por tipo de operación (al confirmar, manual, N días antes) y aplica también a traslados internos: [Odoo 18, Reservation methods](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/shipping_receiving/reservation_methods.html)
- Prioridad del cliente como campo, con política de reparto completo, igual o por prioridad: [Microsoft Learn, How to reserve items](https://learn.microsoft.com/en-us/dynamics365/business-central/inventory-how-to-reserve-items)
- Pool mayorista protegido y con nombre, ranking por canal, disparador de dos semanas por SKU, registro de excepciones: [Uphance, Wholesale Allocation Policy](https://uphance.com/blog/wholesale-allocation-policy-that-holds-up/); [Uphance, Channel priority](https://www.uphance.com/blog/channel-priority-when-stock-runs-low/)
- Venta contra WIP solo si la fecha del pedido es posterior a la fecha de término del WIP, asignando por talla y sin sobreasignar: [AIMS360, Intelligent Allocation](https://www.aims360.com/features-integrations/intelligent-allocation)
- El prepack como proporción de venta, no como stock separado: [AIMS360, Case pack vs prepack](https://www.aims360.com/fashion-business-resources/case-pack-vs-prepack-vs-bundles-apparel-software-erp)
- RMA atado a la factura y nota de crédito aplicable a facturas abiertas: [AIMS360, Returns/RMA](https://www.aims360.com/fashion-business-resources/apparel-erp-returns-rma-management-wholesale-retail-dtc)
- Ventana start/cancel como contrato del pedido mayorista: [SPS Commerce Glossary](https://www.spscommerce.com/community/articles/a-fashion-supply-chain-glossary-for-retail-compliance-and-apparel-terminology)
- En Perú, factura más GRE remitente con motivo «Venta» desde un establecimiento declarado; la factura ya no sustituye a la guía desde el 13-jul-2022: [SUNAT Orientación, Excepciones](https://orientacion.sunat.gob.pe/04-excepciones-en-la-emision-de-guia-de-remision-remitente); [RS 000123-2022](https://www.sunat.gob.pe/legislacion/superin/2022/123-2022.pdf)

### Inferences
Orden probable de adopción para una marca pequeña. Es inferencia: ninguna fuente lo describe como secuencia.

1. **Venta mayorista de existencia ya terminada, a orden de llegada.**
   - El cliente con RUC queda registrado.
   - El pedido reserva al confirmarse, como «At Confirmation» de Odoo o el compromiso de SAP B1.
   - El despacho emite factura y GRE y baja el stock del taller.
   - El disponible del taller = físico − reservado (traslados pendientes a tiendas + pedidos mayoristas).
   - La reserva vive separada del libro de movimientos: no lo toca hasta el despacho.
2. **Protección de las tiendas propias.**
   - Antes de abrir el disponible al mayorista, se aparta un cupo por SKU para la reposición de las tiendas: el «replenishment reserve» de Uphance.
   - Alternativa más simple: publicar al mayorista solo un porcentaje, como hace NuORDER.
   - Requiere una regla escrita de quién gana cuando falta, y un registro de las excepciones.
3. **Ventana de despacho y liberación.**
   - El pedido mayorista lleva fecha de inicio y de cancelación.
   - Las reservas vencidas vuelven al disponible, como en la regla de corte de Uphance.
4. **Prepacks y mínimos.**
   - El pedido mayorista se captura en curvas de talla (p. ej. 1-2-2-1).
   - El stock sigue contándose por talla.
5. **Venta contra producción futura.**
   - El disponible a una fecha suma las órdenes de producción del taller con su fecha de término.
   - El pedido mayorista solo puede reservar contra una producción que termina antes de su ventana (regla de AIMS360).
   - Exige que las órdenes de producción tengan fecha confiable y cantidades por talla.
6. **Devoluciones mayoristas.** Autorización previa (RA), atada a la factura, más nota de crédito y GRE con motivo «devolución».
7. **Lo de gran retail, solo si llega:** chargebacks, EDI y ASN, portal B2B (JOOR/NuORDER) y factoring.

Riesgo de modelado que las fuentes dejan ver: si el disponible para el mayorista se calcula sin restar lo comprometido a las tiendas propias, el mismo par de prendas puede prometerse dos veces. Todas las fuentes resuelven esto con **un solo número de compromiso por SKU que leen todos los canales** (JOOR, Uphance).

### Gaps
- No encontré una fuente que describa **en qué orden** adoptan estas capacidades las marcas pequeñas. El orden de arriba se deduce de las dependencias entre conceptos, no está citado.
- No encontré casos documentados de **talleres peruanos** que vendan al por mayor con un ERP, ni costumbres locales de pedido mínimo, ventana o condición de pago entre tiendas multimarca en Lima.
