# Vender en el celular: menos botones (maqueta, 2026-12-23)

Se abre `index.html`: tres teléfonos que se tocan (Hoy, A y B), con y sin prendas en el ticket. **Felipe no eligió ninguna de estas dos: eligió la
de su imagen, más abajo, que ya está construida (ADR-0773).** Es solo para el celular (menos de 640 px); tablet y escritorio quedan igual.

**Lo que pidió Felipe:** «Apartados», «Separé una dañada» y «Va a la caja» pasan a «Más», y mejor distribución.

**En las dos propuestas:** arriba quedan solo «Hoy» y «Más»; la sede no se repite (ya la dice la cabecera); «Prenda sin registrar» pasa a botón claro
para que haya un solo botón negro. «Más» abre con Apartados y Separé una dañada; la impresión es una loseta más y dice a dónde sale la boleta; la
cifra de hoy sale de la hoja porque ya está arriba.

- **A. Ordenada:** Escanear sigue arriba, con la lupa; debajo, «Prenda sin registrar» y «Ver catálogo». El resto queda vacío.
- **B. Al pulgar (recomendada):** Escanear baja a la isla de abajo; arriba queda el buscador y el catálogo se ve al entrar. Con prendas en el ticket,
  la isla lleva el ticket y un botón redondo para seguir escaneando.

**Lo que cuesta:** apartar lo del ticket pasa de un toque a dos. Revierte en el celular dos decisiones: «Apartados» a la vista (2026-09-26) y «Separé
una dañada» a la vista (ADR-0564). B carga fotos al entrar; hoy el catálogo arranca cerrado.

**Al construir:** las boletas en cola («1 tuya en cola») van como globito ámbar en «Más», o nadie las vería; a 360 px «Prenda sin registrar» queda justa
en B; actualizar la guía de la pantalla (`vender.apartados`, `vender.danada`, `vender.impresion`, `vender.ver-catalogo`) y ADR-0564.

**Cómo está hecha:** «Hoy» es la pantalla real dibujada en local; A y B usan sus mismas piezas y estilos. Los datos son de ejemplo.

## Según la imagen de Felipe (2026-12-23)

`segun-tu-imagen/`: la pantalla principal y el escáner con el diseño de la imagen que mandó Felipe, solo en el celular. `maqueta.html` se toca.
El logo va en su rojo real (`#b8412d`, pedido de Felipe). Los botones y lo activo van con el rojo de su imagen (`#e10f1f`),
no con el del logo: Felipe lo eligió el 2026-12-23 mirando `3-que-rojo.png`.

- **Más** guarda Separé una dañada, Cambios, Devoluciones, Historial, Proformas, Impresión y Cerrar caja.
- **Bajo el total** van Cliente, Descuento, Bolsa, Apartar, En espera y Cupón, que la imagen no muestra y hoy existen.
- **Sería nuevo:** el ojo que oculta la venta de hoy, cobrar desde el escáner y la barra fija de abajo.
- **Construida el 2026-12-23** (ADR-0773): fondo blanco y rojo grande cambian las reglas de color de Vender (van por ADR); la flecha de la sede solo para quien puede cambiarla.

## Con los colores del ERP (2026-12-23): lo que quedó

`con-los-colores-del-erp/`: las rondas que Felipe pidió al ver la pantalla construida. `propuesta.png` (el fondo y el rojo del ERP, la barra nueva; eligió la B),
`propuesta-2.png` y `propuesta-3.png` (dónde van Buscar, Catálogo y Sin registrar; eligió la 4) y **`propuesta-4.png`, la aprobada**: la lupa sola y separada.
