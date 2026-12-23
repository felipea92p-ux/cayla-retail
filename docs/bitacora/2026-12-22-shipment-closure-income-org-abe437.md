## 2026-12-22 (Cerrar un envío sin aviso ya no se traba, e Ingresos se ve por envío: construido en local)
Qué hice: el proveedor de cada marca se pone solo al cerrar (el único, o el que la trajo la última vez, con «Cambiar»); lo sin marca ya no
frena el cierre y Compras lo completa desde un aviso en Todas las compras; y la pestaña Ingresos muestra lo que entró por día y por envío, con
su número, de quién y cuántas prendas, y se busca por modelo, envío, proveedor o guía. Un commit por parte, con su prueba. Las dos migraciones, en producción ese mismo día.
Por qué así: los proveedores se guardan en llamadas aparte y no dentro del cierre, porque ahí se trababan con una venta en curso. Ingresos por
envío no trae dinero: lo toma de la lectura por modelo, así la regla del costo vive en un solo lugar y las dos vistas siempre suman lo mismo.
Felipe se lleva: con su OK se pegaron 20261222195000 y 20261222200000; falta fusionar el PR #2174 y decidir el #35, el #34, el #4 y cómo empujar a cerrar.

## 2026-12-22 (Por qué los envíos sin aviso no se cierran: diagnóstico y decisiones, sin construir todavía)
Qué hice: miré producción (solo lectura). Hay 14 envíos sin aviso abiertos, 12 ya enteros en el stock y 11 trabados por el proveedor.
Las causas son tres: la base pone el proveedor de la marca una sola vez, al contar (Strend y Mias siguen vacías aunque hoy tienen uno
solo); con dos proveedores activos no se adivina (Lady Girl traba 6 envíos); y lo sin marca no tiene de dónde sacarlo (traba 9; el #35
se cerró hoy con «Proveedor borrar»). Felipe decidió: con dos proveedores, el que la trajo la última vez, y lo sin marca cierra
«Por confirmar» para que Compras lo complete. También vi que Ingresos puede agruparse por envío: cada entrada ya guarda su lote y su
envío. Se pausó antes de escribir código; reservé las migraciones 20261222195000 y 20261222200000 y el ADR-0752.
Por qué así: la regla de la marca ya existía (ADR-0393) y fallaba por calcularse una vez; arreglarla en la base cubre lo ya contado y lo
que se cuente. Inventar un proveedor para poder cerrar es peor que dejarlo «Por confirmar» a la vista.
Felipe se lleva: el plan para retomar desde otra máquina en `docs/backlog/2026-12-22-shipment-closure-income-org-abe437.md` y el
porqué en `docs/adr/0752-recibir-cierra-solo-con-el-proveedor-de-la-marca-y-lo-sin-marca-por-confirmar.md`. Quedan por preguntarle
el #35, el #34 y el #4, y cómo empujar a cerrar.
