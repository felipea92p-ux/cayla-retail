# Ficha al milímetro: «Ingresos por envío» (2026-12-22, ADR-0752)

Propósito: encontrar lo que llegó junto. Se busca por el día o por el envío, y al tocarlo se ven sus prendas.

Pieza del repo: todo son piezas ya decididas («Una función, una pieza», ADR-0358). No se dibuja ninguna nueva.

| Parte | Pieza | Rama del árbol |
|---|---|---|
| «Por envío» o «Por modelo» | `<SegmentoEnlaces>` (`?agrupar=modelo`), junto al período | decidida (`segmento`) |
| Buscar | `<Buscador>` | decidida (`buscador`) |
| El día | `<SeparadorDia>` con las prendas de ese día a la derecha | decidida (`titulo-seccion`) |
| Cada envío | una fila de `<Tabla>` que se abre en su lugar, como la prenda de «Terminados» en Recibir | decidida (`tabla`) |
| Lo que trajo | la tabla de Ingresos que ya existe (`IngresosTabla`), sin su buscador: se ordena, se baja a Excel y se imprime solo ese envío | ya existía |
| Ir al envío | `<BotonVer chico>`, si la cuenta ve Recibir | decidida (`accion.ver`) |

## Espacio, tipografía, color y movimiento

Heredados. Entre días, 24 px; entre el día y su tarjeta, 8 px. La fila: la flecha que gira 90° al abrir (300 ms), el envío en seminegrita, de quién
llegó debajo, y las prendas a la derecha con cifras tabulares. Bajo 640 px las prendas quedan a la derecha y el resto se apila.

## Estados

| Estado | Qué se ve |
|---|---|
| default | los envíos cerrados, el más nuevo arriba: se lee la lista antes que las prendas |
| selected | la fila abierta, con un tinte y su flecha girada; `aria-expanded` |
| buscando | solo los envíos con coincidencias; si son 3 o menos, abiertos, y la fila dice «12 de 685 prendas» |
| vacío | `<Vacio>`: «No entró nada en los últimos 7 días» o «Nada coincide con …», con «Limpiar» |
| error | `<Aviso>` y, debajo, la lista por modelo, que se lee aparte |
| cortado por las fechas | «120 de 685 prendas: el resto entró en otras fechas» |
| disabled | no aplica: nada se guarda aquí |
| quieto | la flecha y la apertura sin recorrido (lo traen las piezas) |

## Texto

| Dónde | Texto |
|---|---|
| segmento | «Por envío», «Por modelo» |
| buscador | «Busca un modelo, un envío o un proveedor» |
| envío | «ENV-000049»; con el chip «Abierto» si aún se recibe |
| sin envío | «Sin envío» |
| carga inicial | «Stock inicial» |
| de quién | «Tejidos Norte y Lady Girl»; «Proveedor por confirmar» |
| varios días | «Entró del 16 al 19 de diciembre» |

## Accesibilidad

La fila es un `<button>` con `aria-expanded` y `aria-controls`; mide 44 px o más. El día es un título (`h3`).
