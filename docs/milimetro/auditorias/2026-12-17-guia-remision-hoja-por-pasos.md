# Auditoría al milímetro — La hoja «Emitir guía de remisión», por pasos y con borrador · 2026-12-17 · rama `claude/guia-remision-auto-o-moto`

Observado: 1280×860 claro y 375×812 claro, en `/inventario/traslados/guias` (la hoja sin traslado, sus tres pasos), con `next dev` de esta
worktree, la base local y el Lucode falso. Felipe pidió: los «Es otro…» más notorios y en la misma línea, sin la vista previa del costado, con
íconos como «Cómo viaja», y un borrador antes de emitir («como hace SUNAT»). Los medidores de Playwright no se corrieron: es lectura de capturas.
Resumen: 0 graves · 0 medias · 2 leves abiertas; 2 medias corregidas en el camino.

![«Cómo viaja», 1280: vehículo, quién maneja y el día en tarjetas](capturas/2026-12-17-hoja-como-viaja-1280.jpg)
![La empresa de transporte en tarjetas, 1280](capturas/2026-12-17-hoja-empresa-1280.jpg)
![El borrador, 1280](capturas/2026-12-17-hoja-borrador-1280.jpg)
![«Cómo viaja», 375: dos tarjetas por fila](capturas/2026-12-17-hoja-como-viaja-375.jpg)
![El borrador, 375](capturas/2026-12-17-hoja-borrador-375.jpg)

## Piezas (el árbol de `/milimetro`)
- **Las tarjetas** son `TarjetasOpcion` (ADR-0748, la tarjeta de «Abrir conteo»), la misma de «Cómo viaja la caja» y de las sedes: ícono de 20 px,
  título de 16 px, línea de 14, ✓ en un punto de tinta. Nueva solo la tarjeta punteada **«+ Otro…»**: misma forma y alto (4,75 rem), borde punteado
  en `borde-control` (pasa 3:1), fuera del `radiogroup` porque no se elige: abre el formulario (`aria-expanded`). Un `<Boton>` sutil habría sido la
  pieza de «agregar», pero Felipe pidió que se vea como las tarjetas («como lo haces para seleccionar empresa de transporte»).
- **El día** dejó el calendario (`CampoFecha`) por dos tarjetas, «Hoy» y «Mañana», con su fecha: SUNAT solo acepta esas dos (ADR-0745).
- **El borrador** es papel (`.papel-fijo`, como «Así sale la guía», que se fue): no se oscurece. Filas de un dato por línea, celdas para lo corto,
  `<Chip tono="ambar">Borrador</Chip>`; sin `<table>` (la familia «Tablas»): una lista. Sobre los botones, `<AvisoNoSeDeshace />` («Lo peligroso»).

## Graves
Ninguna.

## Medias
Ninguna abierta.

Corregidas, vistas otra vez:
1. **A 375 el borrador partía el RUC en dos** («2060596455 / 0»): el rótulo a la izquierda se comía el ancho. En el celular va arriba de su dato. `[Práctica]` /espacio.
2. **A 375 cada vehículo y cada persona ocupaba una fila entera** y la hoja se alargaba: ahora van de a dos. `[Práctica]` /espacio.

## Leves
1. Una razón social larga («AREQUIPA EXPRESO MARVISUR EIRL») ocupa tres líneas en su tarjeta a 1280: es el nombre que SUNAT tiene registrado y se
   lee entero; no se corta. `[Práctica]` /textos.
2. En el celular la flecha de volver baja a su propia fila bajo los botones (así lo hace `PieAcciones` en todo el ERP); en `next dev` la tapa el
   ícono «N» de Next, que no existe en producción.

## Decidido a propósito
- El responsable («Quién la emite») pasó al último paso, junto al borrador y al botón que emite: es quien firma lo que sale.
- «Revisar la guía» frena en «Cómo viaja» lo que la base no aceptaría (fecha, peso, transporte): el error se dice donde se corrige, no en el borrador.
