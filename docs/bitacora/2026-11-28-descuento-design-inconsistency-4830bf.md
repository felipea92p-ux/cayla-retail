## 2026-11-28 (Apartados: el descuento es el mismo de Vender)
Qué hice: el descuento de Apartar y de «Editar apartado» pasó a la hoja de Vender (pasos «¿A qué prendas?», «¿Cuánto?», «¿Por qué?» y el pie con «Quedaría en»); en el escritorio entra al costado con «Por apartar» a la vista, en el celular sube desde abajo, y el botón es el «% Aplicar descuento» del ticket (ADR-0584, act. 2026-11-28).
Por qué así: la hoja de Apartar era una copia del 2026-10-30 que no siguió a Vender cuando cambió; una función, una pieza (ADR-0358). Las cuentas del apartado no se tocaron.
Qué se rompería sin esto: la colaboradora aprendía dos descuentos distintos para lo mismo, y con un nombre largo la lista cortaba el precio (también en Vender, ya arreglado).

## 2026-11-28 (Apartados: el «%» vuelve a cada prenda, como en Vender)
Qué hice: cada prenda de «Por apartar» lleva otra vez el «%» junto a su precio («−10 %» en rojo si tiene descuento) y, en el celular, su botón «%»; se quitó la opción `sinPorcentaje` de `LineaDelTicket`, que solo usaba Apartar.
Por qué así: Felipe pidió que la fila se vea como la de Vender; el «%» se había quitado esa misma mañana con la Mínima (ADR-0720, actividad 5).
Qué se rompería sin esto: la fila de Apartar seguiría siendo distinta a la de Vender para lo mismo.
