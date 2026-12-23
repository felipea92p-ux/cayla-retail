## 2026-12-22 (Cambios: la diferencia se paga como en Vender, con uno o varios medios, ADR-0753)
Qué hice: el combo del medio pasó a las fichas de la hoja de cobro y la diferencia se puede partir (S/ 40 en efectivo y S/ 35 por Yape), en el cambio de una prenda y en el de
varias. Un cambio partido guarda sus medios en `cambio_pagos`; Caja, Finanzas, los depósitos del POS y las cuentas con las aliadas leen la vista `cambios_por_medio`.
Por qué así: lo de un solo medio sigue igual (348 filas comparadas antes y después, 0 distintas) y la base exige que los pagos sumen exacto la diferencia.
Felipe se lleva: ya no viene «Efectivo» marcado en Cambios; se elige siempre, como decidió para Vender. El SQL quedó en producción el mismo día, con su OK; para verlo en tienda falta fusionar el PR.
