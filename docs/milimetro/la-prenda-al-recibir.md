# Ficha al milímetro: la mesa de Recibir (la prenda, la lista y el cierre)

**Pieza:** la pantalla de un envío: a la izquierda lo que trae, a la derecha la prenda en la mano, y sus hojas. **Ruta:** `/recibir/envio/<id>`. **Fecha:** 2026-12-30.
**ADR:** 0781. **Referencia aprobada por Felipe:** `docs/maquetas/recibir-tres-toques-2026-12/`. **Estilos:** `apps/web/app/estilos/vidrio/recibir-{mesa,prenda,lista,cual,campo,cierre}.css`.

La cara la manda la maqueta («Ojo que no está igual», Felipe 2026-12-29): las medidas salen de ella, comparadas una sobre otra al mismo ancho. El material (vidrio,
pozo, gota, tinta) sale de `recetas.css`. Ningún texto se corta, en ningún ancho («Hay que evitar este tipo de errores»): lo mide `pnpm --filter web textos:cortados`.

## Qué piezas se usan

| Parte | Pieza del repo | Nota |
|---|---|---|
| Vuelta, menú y cierre | `<Volver>`, `<MenuAcciones>`, `<Boton>` | «Cerrar envío» es negro solo cuando es lo que sigue |
| Quién recibe | `ComboResponsable` en una píldora | 44 px; bajo 1098 px, solo el escudo |
| Avance | `<BarraAvance>` | ámbar si falta, verde completa |
| Lista | `<Buscador>`, `<DesplegablePildora varias>`, `<BotonVerMas>` | fila propia: una prenda se reconoce por su foto |
| Contar | tablero propio (`TableroDeTallas`) | matriz de tallas: fuera de `<Tabla>` por decisión de `/unificar` |
| De a cuántas | `<SegmentoDeslizante>` | +1, +6, +12 (en el celular, también −1) |
| Costo y precio | la caja de la maqueta (`rm-caja`, pozo) con su último valor debajo | nunca vienen llenos (Felipe 2026-12-29); en «Prenda nueva», `CampoMonto` |
| Colores, tallas, categoría y marca | `CampoDeLista` propio | cuelga del botón; en el celular, hoja entera |
| Hojas | `<Modal>` con `pie-acciones pie-hoja-fijo` | cierre, «Distinto por color o talla», «Anotar algo», etiquetas, historial |
| Guía | `useGuiaCampos`, `<CampoGuiado>`, `<PieGuia>` | en costo, precio, «Prenda nueva» y el cierre |

## Medidas

| Qué | Valor |
|---|---|
| Mesa | lista de 280 a 338 px y el resto para la prenda, 18 entre ellas; 272 y 12 bajo 938 px; una sola columna bajo 760 |
| Alto | la ventana entera menos 16 px; 540 como mínimo |
| Nombre de la prenda | serif 34 px, baja de línea |
| Cuántas van | serif 52 px, cifras alineadas |
| Foto | 4:5, de 180 a 270 px; cede ella antes que una talla baje de 76 px |
| Tablero | color de 138 a 150 px («mantequilla» cabe entera), tallas iguales de 76 px o más, total de 52; cabecera de 42 px |
| Casilla | se escribe a mano; «+» si mide 71 px o más, «−» desde 95 |
| Costo y precio | 44 px de alto, la cifra en 18, su último valor debajo en 13 |
| Llevar al stock | 52 px |
| Fila de la lista | foto de 40 px, nombre en 14 seminegrita, cantidad en 16, estado de 20 px, «⋯» de 36 × 44 |
| Categoría ya en el stock | 60 px, se abre |
| Galería de «¿Cuál es?» | tarjetas de 134 px o más, 12 entre ellas; buscador de 44 px, que baja a su propia línea bajo 1020 px |
| Lista de colores | opción de 40 px (48 con el dedo), buscador de 44 |
| Hoja de cierre | tres cifras de 26 px; una fila por lo que no cuadró, foto de 36 y su motivo de 200 px |
| Textos | 16 lo que se lee, 14 lo que acompaña, 13 rótulos y conteos |
| Esquinas | placa 22, foto y campos 14, miniatura 6, lo de adentro concéntrico |

## Color

- Falta: anillo punteado y cifra en ámbar, siempre con su palabra («Faltan sus tallas»). `[Norma]` WCAG 1.4.1.
- En el stock: visto verde. «Dañada» y lo que falla: rojo profundo. Una cantidad que no cuadra con lo anotado: ámbar.
- Un solo botón negro a la vez: el que sigue. Mientras no se puede llevar, va con tinta al 66 % y dice qué falta («Cuenta las tallas», «Falta el costo»).
- La tela detrás de una foto queda clara también en oscuro. La muestra de un color es dato: no cambia con el tema.

## Estados

| Estado | Qué se ve |
|---|---|
| Se abre con algo a medias | lo que falta contar; si no, lo que ya se puede llevar; si no, lo que falta terminar. Nunca una que no llegó mientras quede otra |
| Envío vacío | «¿Qué hay en la caja?» |
| Contando | el toque suma, la cifra late una vez y queda «Deshacer» |
| Guardando | la mesa sigue viva; si falla, «Una línea no se pudo guardar» con «Reintentar», y salir pregunta |
| Otra persona contó lo mismo | dice qué talla o qué total cambió |
| Otra persona la llevó al stock | se queda en la prenda y lo dice |
| Dañada | se cuenta aparte: no suma al stock, no lleva etiqueta y no baja al piso |
| Todo adentro | «Todo está en el stock» con «Cerrar envío» |
| Cerrado | la misma mesa, de solo lectura, con lo que no cuadró y sus etiquetas |
| Sin las dos funciones nuevas de la base | la misma pantalla, con lo que la base sí manda |

## Movimiento

Los cuatro tiempos con nombre (ADR-0784): la gota y el alto de un panel, `--t-cambio`; lo que entra, `--t-hoja`; la barra que se llena, `--t-momento`. Una vez, sin rebote.
Quieto, todo queda en su lugar.

## Qué pasó con cada función de antes

| Antes | Ahora |
|---|---|
| Quitar una prenda | «Quitar» en la prenda y en el «⋯» de su fila, con «Deshacer» |
| Cambiar o agregar fotos | la foto se toca; «Fotos por color» en el «⋯» |
| Corregir la categoría, la marca o la prenda | «Es otra prenda», con lo contado que pasa entero |
| Tejido y patrón al crear | a la vista en «Prenda nueva», con su muestra y «Todos» |
| Foto de la prenda nueva con otro equipo | «Foto con el celular», el QR (con el dedo, «Tomar foto») |
| Repartir después | «Dejar sus tallas para después», en el «⋯» |
| Contar solo la cantidad | «Contar sin decir cuál» |
| Separar lo que es de dos modelos | «¿Cuál es?» sobre lo contado sin decir cuál |
| Nota de una línea y del envío | «Nota» en la prenda; «Anotar algo del envío» en el «⋯» |
| Papeles, proveedor, historial, anular, cómo se cuenta | el «⋯» del envío |
| Etiquetas y bajar al piso | al llevar cada prenda, y «Elegir etiquetas» y «Bajar al piso» en el «⋯» |
| Corregir lo que ya entró | la prenda en «En el stock», «Corregir» |
| Costos y precios al cerrar | al llevar cada prenda (la base los exige ahí) |
| Lo que faltó o sobró | en la hoja de cierre, una fila por prenda con su motivo |
