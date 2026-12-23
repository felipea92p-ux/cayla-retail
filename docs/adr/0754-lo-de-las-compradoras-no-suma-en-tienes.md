# ADR-0754 — Lo que tienen las compradoras no suma en «Tienes»

- **Fecha:** 2026-12-22 · **Decidió:** Felipe («Sí, mostrarla aparte», al cuadrar las cuentas) · **Estado:** construido y probado en local
  con datos inventados; sin migración. Se publica al fusionar.
- **Relacionados:** ADR-0621 (el fondo sale al gastarse y «Por volver de compras»), ADR-0560 (lo de CLAURE no suma), ADR-0716 (separar sin punto).

## El problema

«Tienes en total» (Finanzas ▸ Cuentas y dinero) y «¿Cuánto tienes?» del Resumen sumaban lo entregado a las compradoras para comprar
mercadería. Esa plata ya salió de los bancos y las cajas. Mientras las compras no se registran, la cifra grande se infla y no cuadra con lo
que hay de verdad.

## Decisión

DECIDÍ:
1. **«Tienes» = bancos + en camino + efectivo** (cajas de venta, cajas fuertes y lo que lleva el líder). Sin los fondos de compras.
2. **Los fondos se ven aparte, no desaparecen:** en «Dónde está», un chip «Aparte: S/ X con las compradoras» y el grupo «Compradoras
   (aparte)» en «Mis cuentas» (etapa `compras`: no entra al círculo, a las cuatro tarjetas ni al total); en el Resumen, el mismo chip junto a
   «Libre para usar».
3. **Si una compradora gastó de más, es una deuda:** chip ámbar «Les debes…» en Cuentas y dinero y bolsillo «Les debes a las compradoras»
   en el Resumen. No se netea con lo que tienen las otras.
4. **«Libre para usar» no cambia:** antes el fondo sumaba y se restaba en un bolsillo; ahora ni suma ni se resta.
5. **Donde la tabla mezcla las dos, se suma solo lo tuyo:** el pie de «Estado de las cuentas» (la campana) lo dice «(sin las
   compradoras)»; el grupo «Compradoras (aparte)» suma solo lo positivo (una deuda no se le resta a lo que tienen las demás).

## Qué no cambia

- La base: `fn_cuentas_dinero_saldos`, `fn_flujo_por_volver`, la proyección de caja y el libro. No hay migración.
- Estados financieros: el fondo sigue siendo un activo (cuenta 1413). En el Flujo de efectivo sigue dentro de la plata, y sus frases lo
  dicen («en «Tienes en total» va aparte») en vez de llamarlo «lo que tienes». En Resumen ▸ Movimientos, la nota avisa que lo de las
  compradoras sale ahí recién cuando compran.
- «¿Me alcanza?», los días de caja y el mínimo ya lo excluían (ADR-0621).

Reemplaza la parte de ADR-0621 en la que el fondo quedaba dentro de «Tienes» en Cuentas y dinero y en el Resumen.

## Descartado

- **Dejarlo en el total con una nota:** el número grande seguiría sin cuadrar, que es lo que se pedía.
- **Sacar los fondos de «Mis cuentas»:** se perdería de vista quién tiene cuánto por rendir.

## Cómo se ve mal

El círculo o las cuatro tarjetas vuelven a sumar un fondo, o el total de Cuentas y dinero deja de coincidir con «Tienes» del Resumen.

## Verificación

Pruebas de las reglas (`dinero-*-reglas`, `bolsillos-reglas`), tipos y lint. Pantalla mirada con datos inventados a 1440 y 375 px, en claro
y en oscuro; la campana y los grupos, otra vez tras la revisión. No se probó con la base real.
