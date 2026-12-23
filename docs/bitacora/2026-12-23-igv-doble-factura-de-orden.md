## 2026-12-23 (la factura de una orden de compra ya no suma el IGV dos veces)

Qué hice: al registrar la factura de una orden, la pantalla ponía el precio de la orden, que ya trae el IGV, en una caja «sin IGV» y le sumaba
el 18 %: una orden de S/ 500 quedaba debiendo S/ 590. Ahora el IGV viene «Incluido» y se separa: el total es el de la orden (S/ 500) y a la
base viaja el costo sin IGV (42.37). «Aparte» queda para el papel que trae los costos sin IGV, y «No lleva» para una factura sin IGV; al
cambiar entre ellos, el costo que puso la orden se reescribe y el que escribió la persona se queda.

Por qué así: la decisión 6 del ADR-0362 ya lo pedía («los precios incluyen IGV» separa base e IGV) y se construyó al revés. La base está bien:
pide los costos sin IGV y no cambió, así que no hay migración. El stock tampoco estaba mal: su costo sale de la orden, no del papel.

Felipe se lleva: un precio sin decir si trae IGV es un dato a medias. Las facturas de órdenes registradas antes de hoy pueden tener la deuda
18 % más alta; no se tocaron.
