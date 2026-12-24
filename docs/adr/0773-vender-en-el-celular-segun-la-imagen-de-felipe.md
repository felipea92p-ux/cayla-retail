# ADR-0773 — Vender en el celular: el mostrador blanco y rojo de la imagen de Felipe

- **Fecha:** 2026-12-23 · **Estado:** construido y probado en local · solo web, **sin migración** · rama `claude/adoring-jackson-b723ff`.
- **Pedido de Felipe:** que Vender en el celular tenga el diseño y los colores de una imagen que mandó, con el logo en su rojo real y los botones en el
  rojo de la imagen, y «solo para celular». Lo eligió mirando `docs/maquetas/vender-celular-2026-12/segun-tu-imagen/` y dijo «Sí, constrúyelo».
- **Cambia, solo bajo 640 px:** ADR-0596 (el vidrio «Serena»), ADR-0169 (los colores salen solo de los tokens), ADR-0564 («Separé una dañada» a la vista)
  y la decisión del 2026-09-26 de tener «Apartados» en la fila de arriba.

## El problema

En el celular, Vender abría en el catálogo y el ticket vivía detrás de una barra. Arriba había cuatro botones que casi nunca se usan durante una venta.

## Decisión

**Bajo 640 px, el ticket es la pantalla.** Desde 640 px (tablet y computadora) no cambia nada.

1. **Las prendas de la venta a la vista** y, fijo abajo, cómo agregar otra: «Escanear QR» (el botón principal), Buscar, Catálogo y Sin registrar.
2. **«Cobrar» con el total**, encima de una barra con Venta, Apartados, Caja y Más.
   Entre la lista y eso van el total y ocho acciones, cuatro por fila y todas a la vista: Cliente, Descuento, Bolsa, A la caja, Apartar, En espera, Cupón y
   Nota. Primero iban en una fila que se deslizaba; Felipe la vio y las últimas «se pierden».
3. **«Más» guarda lo que se usa poco:** Separé una dañada, Cambios, Devoluciones, Historial, Proformas, Impresión y Cerrar caja.
4. **La cámara deja cobrar:** muestra las prendas leídas y el total, con «Listo» y «Cobrar».
5. **«Ventas de hoy» se puede tapar** con el ojo; lo recuerda cada equipo.
6. **«Quién atiende» va sobre la lista** y se sigue pidiendo dentro del cobro.
7. **«−» con una sola unidad quita la prenda**, y un aviso ofrece «Deshacer».

**La excepción de color.** Fondo blanco y botones `#e10f1f`, escritos como variables `--mv-*` en `app/estilos/vidrio/vender-celular.css` y en ningún otro
lugar. No es permiso para otra pantalla. En modo oscuro el fondo, las líneas y la letra vuelven a los tokens; el botón conserva su rojo.

## Lo que no cambia

El cobro, el stock, los comprobantes, los tickets en espera, «Mandar a la caja» y los permisos usan las mismas funciones que la computadora:
`MostradorCelular` solo dibuja y llama a `PuntoDeVenta`. Las hojas de cobro y de descuento siguen como estaban. La cámara de Apartados, también.

## Lo que se paga

- «Separé una dañada» y la impresión pasan de un toque a dos.
- En la cabecera de Vender en el celular ya no salen la lupa ni «Pregúntale a CAYLA».
- Vender en el celular ya no se parece al resto del ERP: quien pasa a otra pantalla ve cambiar el fondo.
- Hay dos dibujos del ticket que mantener: el del celular y el de la tablet y la computadora.

## Verificado

Con datos inventados y sin base, en Chrome: ver `docs/milimetro/auditorias/2026-12-23-vender-celular-mostrador.md`. Falta probarlo en un iPhone con Safari
y con la cámara de verdad.
