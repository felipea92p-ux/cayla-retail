# Auditoría al milímetro — El `<Chip>` en oscuro sobre el vidrio · 2026-12-21 · rama `claude/upbeat-swirles-5f4158` (sobre `415f5dc86`)

Medido: el ERP local (`next dev` en `localhost:3012`, base local), cuenta admin (Tienda Lima), 1440 px, **oscuro**, con las animaciones apagadas; Vender también a 375 px, en oscuro y en claro.
Alcance: el `<Chip>` (`components/ui/Chip.tsx`) con lente de color (pizarra, ámbar, neutro, verde y rojo) sobre cada superficie de vidrio del ERP. «apagado»
y «tinta» no llevan lente de color y quedan fuera. Sigue al «No medido» de `2026-12-21-insignia-de-estacion.md` (PR #2163). Midió, propuso tres arreglos, Felipe eligió la A, y se aplicó y se volvió a medir.
Resumen: antes, 26 de 159 lugares no llegaban a 4,5:1 en oscuro (6 graves, bajo 4:1, el peor 3,38; 20 medias, entre 4 y 4,5); con la opción A que eligió Felipe, 0 de 152 (el peor, 5,04) · 0 graves · 0 medias · 0 leves.

## La respuesta corta
**Antes, no: en oscuro, el chip con su lente de color no pasaba 4,5:1 sobre casi ningún vidrio. Con la opción A que eligió Felipe, sí: en
las 152 pantallas y hojas medidas de nuevo, el peor da 5,04.** Lo de antes: sobre la página sin vidrio pasaba (pizarra 5,10). Sobre una
tabla o una tarjeta de vidrio claro baja a 4,29, dentro de una hoja a 4,40, en la fila abierta de una tabla a 3,38, en una tarjeta dentro de una hoja
a 3,71 y en la tarjeta Serena con el mouse encima a 2,97. Pizarra es el peor tono, después vienen rojo, verde y ámbar, y el neutro es el que mejor
aguanta. Las tres opciones de abajo arreglaban el oscuro sin tocar el claro.

## La causa
- **El problema:** la letra del chip es su tono pleno (pizarra `#a2b8cd`), y el fondo es la lente: el mismo tono al 22 % arriba y al 12 % abajo, sobre
  lo que haya debajo (la regla oscura de la lente en `apps/web/app/estilos/vidrio/pantalla.css`, hoy en la línea 286). En claro la lente se apoya en una base de vidrio blanco al 75 %
  (`pantalla.css:234`), así que lo de debajo casi no cuenta. En oscuro no tiene base: es transparente.
- **Por qué en oscuro se nota:** en oscuro el vidrio (`--color-vidrio`, `#33302a`) es más claro que la página (`--color-crema`, `#1c1a17`). Cada
  receta de vidrio aclara lo que tiene debajo, y la lente suma su tono encima. El fondo de la letra sube y el contraste baja. Sobre el vidrio
  opaco, pizarra da 4,11. Una fila con el mouse encima o una tarjeta Serena al pasar el mouse suman tinta (que en oscuro es crema) y bajan aún más.
- **En el negocio:** es como pegar la etiqueta de precio en tinta clara sobre una bolsa casi del mismo tono. Sobre la mesa oscura se lee, pero en el
  estante claro ya no. La etiqueta tiene que traer su propio fondo, y no lo traía: la opción A se lo da.
- **Cómo se ve mal hecho:** «En camino», «A medias» o «Vencida» se leen bien en la lista y se apagan justo cuando la fila se abre o el mouse pasa encima,
  que es cuando la persona los está mirando.

## Lugar por lugar (medido en el ERP local)
Cada chip visible se midió de dos maneras: **Real** es la letra contra el píxel más claro de su relleno en la captura (con el desenfoque y todo lo que
de verdad se pintó). **Compuesto** es el peor caso que pide `lib/vidrio-contraste.test.ts`: cada punta de la lente sobre la superficie real de
alrededor (un anillo de píxeles a 2–4 px del chip). Se reprueba bajo 4,5:1 (WCAG 1.4.3; la letra es de 13 px, `text-xs`).

Medido en un recorrido de las 110 pantallas que la cuenta admin abre y de 107 escenarios con una hoja, un cajón o una lista abiertos: 251 chips
con lente de color, en 159 lugares. Fallaban 26, en esta tabla agrupados en 20 filas (el ticket de Vender se repite en seis escenarios de cobro y
Rendimiento en dos anclas). El **después** es la opción A, medida igual en las mismas pantallas y escenarios: 253 chips en 152 lugares, ninguno
bajo 4,5 y el peor en 5,04.

| Lugar | Superficie | Tono | Antes: real / compuesto | Después: real / compuesto | Archivo |
|---|---|---|---|---|---|
| Finanzas ▸ Dinero ▸ Conciliación, «Falta el saldo» (la lista «Tus bancos») | un banco de la lista, en una tarjeta | pizarra | 3,61 / **3,38** | 5,28 / 5,04 | `components/finanzas/CuentasDinero.tsx:447` |
| La hoja «Apariencia» (al pie del menú), «Automático» | tarjeta dentro de una hoja | pizarra | 3,45 / **3,39** | 5,28 / 5,05 | `components/HojaApariencia.tsx:51` |
| Clientes ▸ la ficha de un cliente, «Solo ficha» | hoja | pizarra | 3,51 / **3,41** | 5,28 / 5,05 | `components/clientas/FichaDelCliente.tsx` (el tono, en `lib/clientas-lista-reglas.ts:200`) |
| Tienda web ▸ Vitrina ▸ la hoja de un modelo, «2 sin foto propia» | hoja | ámbar | 4,03 / **3,74** | 5,79 / 5,40 | `components/vitrina/VitrinaModeloHoja.tsx:227` |
| Recibir ▸ elegir el proveedor, «Admin · queda a tu nombre» | hoja | pizarra | 4,02 / **3,90** | 5,42 / 5,15 | `components/ComboResponsable.tsx:125` |
| Clientes ▸ la ficha, su actividad, «Aprobada» | hoja | pizarra | 4,02 / **3,90** | 5,42 / 5,15 | `components/ClientaFichaModal.tsx` |
| Existencias ▸ el cajón de una prenda, «Talla S» | hoja | neutro | 4,12 / **4,00** | 6,68 / 6,48 | `components/existencias/PanelTalla.tsx:821` |
| Configuración ▸ Metas, «rige hoy» | bloque de la pantalla en vidrio | ámbar | 4,37 / **4,17** | 5,81 / 5,49 | `components/vistas-config/VistaMetas.tsx` |
| Compras ▸ Proveedores ▸ vista rápida, «Sin datos de pago» | cajón | ámbar | 4,25 / **4,20** | 5,81 / 5,50 | `components/ProveedorVistaRapida.tsx:85` |
| Compras ▸ Proveedores ▸ vista rápida, «Frena compras» | cajón | ámbar | 4,32 / **4,22** | 5,75 / 5,50 | `components/ProveedorVistaRapida.tsx` |
| Compras ▸ Plan de compra, «N.º 1» | tabla de vidrio claro | pizarra | 4,50 / **4,32** | 5,50 / 5,23 | `components/plan-compra/FilaCategoria.tsx` |
| Finanzas ▸ Resumen, «Sin la planilla» | bloque de la pantalla en vidrio | pizarra | 4,50 / **4,32** | 5,44 / 5,23 | `components/finanzas/bolsillos/SaldoLibre.tsx:85` |
| Productos ▸ Revisar precios, «39 % más barata» | tabla de vidrio claro | pizarra | 4,50 / **4,32** | 5,44 / 5,23 | `components/RevisarPreciosLista.tsx:123` |
| Rendimiento, «Encargada» | tabla viva (vidrio claro) | pizarra | 4,50 / **4,32** | 5,44 / 5,23 | `components/rendimiento/TablaRendimiento.tsx:107` |
| Finanzas ▸ Resumen, «Sin campañas» | bloque de la pantalla en vidrio | pizarra | 4,56 / **4,36** | 5,44 / 5,24 | `components/finanzas/InversionMercaderia.tsx:140` |
| Ventas ▸ Reportes ▸ Empresas, «Boleta» | tabla de vidrio claro | pizarra | 4,56 / **4,36** | 5,44 / 5,24 | `components/reportes-ventas/DetallePorEmpresa.tsx:60` |
| Vender ▸ el ticket al cobrar (efectivo, tarjeta, Yape, factura, dos medios), «Admin · queda a tu nombre» | la placa del ticket | pizarra | 4,58 / **4,36** | 5,44 / 5,24 | `components/ComboResponsable.tsx:125` |
| «Mi perfil», «Activo» | la hoja «Mi perfil» (vidrio Completo) | verde | 4,74 / **4,41** | 5,83 / 5,54 | `components/PerfilModal.tsx:282` |
| Ventas ▸ Historial, «Tuvo cambio» | placa Serena | pizarra | 4,65 / **4,43** | 5,50 / 5,25 | `components/HistorialVentasLista.tsx` |
| Finanzas ▸ Reportes ▸ Flujo, «Empezaste con S/ …» | la placa del informe | pizarra | 4,65 / **4,48** | 5,50 / 5,26 | `components/finanzas/estados/EstadoEnInforme.tsx` |

Antes y después en tres de estos lugares, a la izquierda la lente de antes y a la derecha la A:
`capturas/2026-12-21-chip-oscuro-antes-despues-conciliacion.jpg`, `-antes-despues-hoja-apariencia.jpg` y `-antes-despues-plan-fila-encima.jpg`.
Vender a 375 px (PL-105), en el cobro: `capturas/2026-12-21-chip-oscuro-vender-375-oscuro.jpg` y `-vender-375-claro.jpg`; el chip
«Admin · queda a tu nombre» da 5,53 real en oscuro y 5,62 en claro.

**`color/medir.js`, tal cual**, en oscuro y con la A: Compras ▸ Plan, Conciliación, la hoja «Apariencia» y la ficha del cliente, 0 textos que fallan
(74, 83, 9 y 47 medidos). Ese medidor lee la lente por sus puntas pero solo reprueba si ni la mejor llega, y no ve el desenfoque: por eso la
tabla de arriba se armó con los píxeles de la captura y con cada punta compuesta sobre la superficie real.

**Con el mouse encima** (medido en vivo, `page.mouse` sobre la fila): Compras ▸ Plan de compra, «N.º 1», pizarra, pasa de 4,32 a **3,80**
(`components/plan-compra/FilaCategoria.tsx`), y Compras ▸ Proveedores, «Frena compras», ámbar, pasa de 4,68 a **4,10**. Con la A, las mismas
filas con el mouse encima dan 5,13 y 5,48.

**Por superficie, en lo medido** (antes: lugares que fallaban de los medidos, y el peor compuesto): la tarjeta o el bloque, 1 de 29 (3,38); la
tarjeta dentro de una hoja, 1 de 1 (3,39); la hoja, 5 de 36 (3,41); el bloque de la pantalla en vidrio, 3 de 22 (4,17); el cajón, 2 de 2 (4,20);
la tabla de vidrio claro, 3 de 13 (4,32); la tabla viva, 2 de 3 (4,32); la placa del ticket, 6 de 6 (4,36); la placa Serena, 1 de 3 (4,43).
Sobre la página sin vidrio, 0 de 19 (5,13); sobre las superficies de Finanzas (`fin-superficie`, `fin-unidad`), 0 de 13 (4,77 o más).

## Por receta: el peor caso compuesto (modelo, como `lib/vidrio-contraste.test.ts`)
Cada punta de la lente oscura (`pantalla.css:283`) sobre cada receta de `vidrio/recetas.css`, sobre el Lienzo arriba y abajo (o, en lo que flota,
sobre lo que pueda pasar por detrás). Se usa el color-mix premultiplicado del PR #2163. La letra de cada tono es la de `Chip.tsx` (neutro: `text-taupe`,
que `tema.css` lleva a `secundario`). Cifras de hoy:

| Superficie (receta) | pizarra | ámbar | neutro | verde | rojo |
|---|---|---|---|---|---|
| La página (el Lienzo), sin vidrio | 5,10 | 5,49 | 6,71 | 5,46 | 5,30 |
| Vidrio claro: tabla, tarjeta de cifra, resumen de sede, bloque en vidrio (`--vidrio-claro-fondo`) | **4,29** | 4,62 | 5,78 | 4,60 | **4,48** |
| Fila de una tabla con el mouse encima | **3,72** | **4,00** | 5,09 | **3,98** | **3,88** |
| Fila abierta de una tabla, con su cajón a la vista (`aria-current`) | **3,38** | **3,64** | 4,69 | **3,62** | **3,53** |
| Placa: nota, fila de una hoja, tarjeta de configuración (`--placa-fondo`) | **4,26** | 4,59 | 5,74 | 4,56 | **4,45** |
| Placa Serena: historial, inicio, insumos, comprobantes, catálogo (`--serena-fondo`) | **4,37** | 4,70 | 5,86 | 4,68 | 4,56 |
| Placa Serena con el mouse encima (`--serena-fondo-encima`; Catálogo ▸ Atributos) | **2,97** | **3,20** | **4,18** | **3,18** | **3,10** |
| Lámina de vidrio, Plan del piso (`--lamina-vidrio-fondo`) | **4,27** | 4,60 | 5,76 | 4,58 | **4,46** |
| Placa del ticket y del paso, Vender y Órdenes (`--ticket-placa-fondo`) | **4,31** | 4,64 | 5,80 | 4,62 | 4,50 |
| Hoja (`<Modal>`) sobre el velo (`--vidrio-hoja-fondo`) | **4,40** | 4,73 | 5,90 | 4,71 | 4,59 |
| Tarjeta dentro de una hoja (`.card-cayla` → `--placa-fondo`) | **3,71** | **4,00** | 5,09 | **3,98** | **3,88** |
| Tabla dentro de una hoja (`--lamina-fondo`) | 4,69 | 5,05 | 6,25 | 5,03 | 4,89 |
| Vidrio claro dentro de una hoja, y el pie pegado | **4,17** | **4,49** | 5,63 | **4,46** | **4,35** |
| Cajón lateral sin velo, con la página detrás | **4,27** | 4,60 | 5,76 | 4,58 | **4,46** |
| Tarjeta dentro de un cajón sin velo | **3,61** | **3,90** | 4,97 | **3,87** | **3,78** |
| Lo que flota (lista de un combo, cabecera, cajón de un módulo, isla), con la página detrás | **4,22** | 4,54 | 5,69 | 4,52 | **4,40** |
| Globo de una tabla (TablaViva), con la página detrás | **4,29** | 4,62 | 5,78 | 4,60 | **4,48** |
| Extremo: lista de un combo con un botón primario (crema, en oscuro) justo detrás | **3,11** | **3,35** | **4,36** | **3,33** | **3,24** |
| Extremo: cajón sin velo con un botón primario detrás | **2,71** | **2,93** | **3,87** | **2,91** | **2,83** |
| Extremo: globo de tabla con un botón primario detrás | **1,85** | **2,00** | **2,77** | **1,99** | **1,91** |
| Menos transparencia o modo liviano (todo el vidrio es papel opaco) | 4,77 | 5,14 | 6,34 | 5,11 | 4,97 |

En negrita, lo que no llega a 4,5. Los extremos suponen un botón primario entero justo detrás del vidrio. El desenfoque lo reparte, así que son una
cota: la lista de un combo sobre un botón primario, medida en la lámina, dio 3,29 (el modelo dice 3,11).

## Las opciones, y lo que eligió Felipe: A
Las tres cambian **solo el oscuro** y una sola regla, la oscura de la lente en `pantalla.css` (B suma la letra de cada tono en ese mismo bloque). No hay token ni
receta nuevos, ni un hex. Lámina con las piezas reales del ERP (sus clases, en la base local) y los chips de verdad, Hoy · A · B · C:
`capturas/2026-12-21-chip-oscuro-opciones-oscuro.jpg`, `-opciones-claro.jpg` (en claro las cuatro columnas salen iguales) y
`-opciones-oscuro-cerca.jpg` (acercamiento de las filas fila abierta, tarjeta Serena con el mouse encima, hoja y tarjeta dentro de una hoja).

| | Qué cambia | Peor caso en las superficies de todos los días (modelo) | Extremos (modelo) | Peor medido en la lámina | Cómo se ve |
|---|---|---|---|---|---|
| **Hoy** | — | 2,97 (17 de 20 superficies fallan) | 1,85 | 3,04 | La lente de color, translúcida |
| **A · La lente sobre la página** | la lente se tiñe sobre la crema al 85 %: `color-mix(in srgb, var(--tono-chip) 22%, color-mix(in srgb, var(--color-crema) 85%, transparent))` arriba y lo mismo al 12 % abajo | **4,92** (0 fallan) | **4,55** | 4,96 | El mismo chip; sobre el vidrio se ve como una ventanita oscura teñida de su tono. Es la receta del claro, con la base del oscuro |
| **B · Más translúcida, letra más clara** | lente al 10 % → 5 % y la letra del tono al 60 % con tinta (`color-mix(in srgb, var(--color-pizarra) 60%, var(--color-tinta))`; el neutro, tinta plena) | **4,63** (0 fallan) | 2,63 | 4,72 | Sigue de vidrio, casi sin tinte; los tonos pasan a pastel y se parecen más entre sí |
| **C · Solo menos tinte** | lente al 8 % → 4 %, la letra igual | 3,67 (2 fallan: la fila abierta y la tarjeta Serena con el mouse encima) | 2,05 | 3,84 | El más parecido a hoy, con menos color de fondo |

**Felipe eligió A mirando la lámina (2026-12-21).** Era la recomendada, por tres razones. Es la única que pasa en todas las superficies, también en
los extremos. Hace en oscuro lo mismo que el claro (el tono sobre una base propia) en vez de depender de lo que haya debajo. Y el chip se ve igual
sobre cualquier vidrio, así que la colaboradora no lo aprende dos veces. B y C dejaban el chip a merced de lo que pase por detrás.

**Lo que trae:** la regla de `pantalla.css` es de las piezas que **se miran** en Dynamic (no viajan solas): queda como **tarea en Dynamic**, que
cambia su chip igual. No cambia cómo funciona el chip. El mismo PR suma un candado a `lib/vidrio-contraste.test.ts` («el chip de estado se lee sobre
cualquier vidrio, en oscuro»: cada tono sobre las 16 superficies de esta tabla, en el peor punto de la lente), que con la lente de antes falla con
las mismas cifras de la tabla por receta, para que ninguna receta nueva lo vuelva a bajar. La decisión, en ADR-0596 (actualización 2026-12-21 (b)).

## Revisado y descartado
- **Chips tapados por otra pieza, que no se midieron:** en Finanzas ▸ Dinero, en Rendimiento y en Vender, el globo de la guía (`aside.guia-oferta`)
  tapa el chip al entrar (6 chips); en Inventario ▸ Frescura y en Finanzas ▸ Gastos, la lista abierta del combo tapaba el chip de abajo (2); en
  Balance, el calendario abierto (1). No es del chip; el globo de la guía tapando la tabla de Finanzas ▸ Dinero queda anotado en el backlog.
- **Un chip que envuelve en dos líneas** (Conciliación, «Todo revisado al …»): la muestra del relleno tomó letra y daba 2,49. Se usó su cifra
  compuesta (4,77) y la captura: pasa.
- **Los «profundos» que ya existen no alcanzan:** pizarra no tiene `-profundo`, y en oscuro `--color-ambar-profundo` y `--color-verde-profundo` aclaran
  poco (ámbar sube de 3,20 a 3,61 en su peor superficie). Por eso B mezcla el tono con tinta en vez de usar el profundo.
- **Menos transparencia y modo liviano:** todo el vidrio pasa a papel opaco y el chip pasa en los cinco tonos (pizarra 4,77).
- **Claro:** ninguna opción lo toca (las cuatro columnas de la lámina en claro son idénticas). No se auditó el claro aquí.

## No medido
- **375 px:** solo escritorio, a 1440.
- **Otras cuentas:** solo admin. Una pantalla que la cuenta admin no ve, o que en la base local no tiene datos que dibujen un chip, no aparece en la
  tabla: 71 de las 110 pantallas no dibujaron ningún chip con lente de color. Lo que no se vio lo cubre la tabla por receta.
- **Rutas con id (`[id]`):** solo las que abre algún escenario.
- **Escenarios que no abrieron:** de los 148 con una hoja, un cajón o una lista, 36 no llegaron a abrir lo que dicen (su botón cambió o tardó
  más que su espera) y 5 (Compras ▸ Fondos) redirigen a Compradores. Ningún chip quedó dentro de una lista flotante abierta: la lista del
  combo se midió en el modelo y en la lámina.
- **La fila abierta y la tarjeta Serena con el mouse encima en una pantalla real:** se midieron en la lámina (clases reales: `aria-current` en la fila;
  el color de `:hover` puesto a mano, porque no se puede posar el mouse en cuatro a la vez) y en el modelo. En vivo solo se midieron dos filas con el
  mouse encima (arriba).
- **El vidrio que dobla** (`data-dobla-activa`): las capturas son de Chromium sin ventana, y no se comprobó si ahí se activa. Lo de debajo del canto
  puede cambiar un poco; el centro, no.
