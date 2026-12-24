# ADR-0773 — Vender en el celular: el mostrador, según la imagen de Felipe

- **Fecha:** 2026-12-23 · **Estado:** construido y probado en local · solo web, **sin migración** · rama `claude/adoring-jackson-b723ff`.
- **Pedido de Felipe:** que Vender en el celular tenga el diseño de una imagen que mandó, «solo para celular». Primero lo eligió en blanco y con el rojo de
  esa imagen (`docs/maquetas/vender-celular-2026-12/segun-tu-imagen/`). El mismo día, al verlo construido, pidió el fondo y el rojo del ERP, otra barra
  de abajo y otra distribución, y lo aprobó mirando `docs/maquetas/vender-celular-2026-12/con-los-colores-del-erp/propuesta-4.png`.
- **Cambia, solo bajo 640 px:** ADR-0564 («Separé una dañada» a la vista) y la decisión del 2026-09-26 de tener «Apartados» en la fila de arriba.

## El problema

En el celular, Vender abría en el catálogo y el ticket vivía detrás de una barra. Arriba había cuatro botones que casi nunca se usan durante una venta.

## Decisión

**Bajo 640 px, el ticket es la pantalla.** Desde 640 px (tablet y computadora) no cambia nada.

1. **Las prendas de la venta a la vista.** Arriba, fijo bajo la cabecera, cómo agregar una prenda sin etiqueta: una lupa sola, sin texto, y al lado
   Catálogo y Sin registrar. Abajo, también fijos, «Escanear QR» y «Cobrar» con el total.
2. **La barra de abajo es para esta venta:** Cliente, Descuento, Apartar y Más. Sin prendas, los tres primeros van apagados. Antes llevaba a otras
   pantallas (Venta, Apartados, Caja).
3. **«Más» guarda lo demás, en dos grupos.** Esta venta: Bolsa, Mandar a la caja, En espera, Cupón y Nota. La tienda: Apartados, Caja, Separé una
   dañada, Cambios, Devoluciones, Historial, Proformas, Impresión y Cerrar caja. Una acción corre cuando la hoja ya se cerró.
4. **La cámara deja cobrar:** muestra las prendas leídas y el total, con «Listo» y «Cobrar».
5. **«Ventas de hoy» se puede tapar** con el ojo; lo recuerda cada equipo.
6. **«Quién atiende» va sobre la lista** y se sigue pidiendo dentro del cobro.
7. **«−» con una sola unidad quita la prenda**, y un aviso ofrece «Deshacer».

**El color.** Todo sale de los tokens del ERP. «Cobrar» va en rojo lleno con letra crema (4,8 a 1) y «Escanear QR», en borde rojo: Felipe pidió que se
distingan. De noche, «Cobrar» conserva el rojo de día, porque el rojo claro del tema no contrasta con la letra. El rojo aparece en el logo y en esos
dos botones: uno más que el máximo de ADR-0169, por decisión de Felipe y solo en esta pantalla.

## Lo que no cambia

El cobro, el stock, los comprobantes, los tickets en espera, «Mandar a la caja» y los permisos usan las mismas funciones que la computadora:
`MostradorCelular` solo dibuja y llama a `PuntoDeVenta`. Las hojas de cobro y de descuento siguen como estaban. La cámara de Apartados, también.

## Lo que se paga

- «Separé una dañada», la impresión, la bolsa, «Mandar a la caja», «En espera», el cupón y la nota quedan a dos toques.
- En la cabecera de Vender en el celular ya no salen la lupa ni «Pregúntale a CAYLA».
- Hay dos dibujos del ticket que mantener: el del celular y el de la tablet y la computadora.

## Verificado

Con datos inventados y sin base, en Chrome: ver `docs/milimetro/auditorias/2026-12-23-vender-celular-mostrador.md`. Falta probarlo en un iPhone con Safari
y con la cámara de verdad.
