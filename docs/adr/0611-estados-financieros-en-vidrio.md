# ADR-0611 · Estados financieros en vidrio: una cifra, una frase y un gráfico sobre hilos

- **Fecha:** 2026-11-05 · **Estado:** aceptado y construido, en la rama `claude/estados-financieros-vidrio` (9 actividades que Felipe aprobó). La migración `20261105230000` se pegó en producción el 2026-11-05 con su OK; la pantalla llega a las tiendas al fusionar el PR.
- **Decide:** Felipe, mirando dos rondas de referencias y la maqueta `docs/maquetas/finanzas-eeff-vidrio-2026-11/`.
- **Toca:** ADR-0585 (Estados financieros, que este rediseño reemplaza en su forma, no en sus datos ni permisos), ADR-0596 (vidrio «Serena»), ADR-0169
  (paleta), ADR-0136 (movimiento), ADR-0493 (El telar) y ADR-0358 (una función, una pieza).

## El problema

Felipe: el submódulo es de los más importantes y «no dice mucho» en sus vistas. Hoy hay siete vistas en una barra y cada estado carga varias tarjetas.
Pidió algo gráfico, entendible para cualquiera, sofisticado, con muchas animaciones, sin conceptos raros y serio. Además opina que el vidrio actual del
ERP es «algo pobre». La propia receta da la causa en `app/estilos/vidrio/recetas.css`: «con el fondo tan parejo el desenfoque casi no se ve».

## Lo que se decidió

| Tema | Decisión | De dónde sale |
|---|---|---|
| Sensación | Neobanco moderno, con material y luz | Pregunta 1; descartó Mercury y Linear por planos, eligió LifeStats y Revolut |
| Protagonista | La cifra y una frase que la interpreta | Pregunta 4 |
| Densidad | Muy poca información a la vista; lo demás, plegado | Pregunta 5 |
| Nombres | El nombre real del estado, sin las preguntas de ADR-0585 | Pregunta 9 |
| Navegación | Pestañas fijas | Eligió mirando la maqueta, contra la portada que se abre |
| Letra de las cifras | Inter | Eligió mirando, contra DM Sans |
| Fondo | Hilos: hilos finos que fluyen, con un hilo rojo | Eligió mirando, entre ocho estilos |
| Gráficos | Línea y área, cascada, tubos; categorías a la vista. Sin río de flujo | Marcas de las dos rondas |
| Temas | Claro y oscuro al mismo nivel | Pregunta 3 |

**Fechas (Felipe, 2026-11-05):** pidió poder elegir fechas específicas. `<SelectorMes>` cede su lugar a un calendario de vidrio con atajos y meses: rango en
Ganancias, Flujo y Patrimonio; una sola fecha en Balance. Lo demás de Finanzas sigue con su mes.

## Las excepciones a las reglas, y por qué

- **ADR-0596, una receta nueva y no otro vidrio suelto.** El vidrio con filo de luz, brillo que sigue al mouse y borde que desvía se agrega a `recetas.css`
  como receta propia. **Se usa solo en Estados financieros: no cambia ninguna pieza del resto del ERP.** Llevarlo a todo el sistema es otra decisión,
  porque toca todos los módulos. Felipe (2026-11-05): se hará después de construir Estados financieros, con las demás mejoras visuales (ver el backlog de esta rama). La regla de que una hoja no lleva `backdrop-filter` no cambia: la receta es de las placas de la pantalla.
- **Letra.** Inter entra por `next/font` solo en el layout de `/finanzas/reportes`, y solo para las cifras. El ERP sigue con DM Sans y EB Garamond.
- **ADR-0169, colores.** El fondo y sus hilos salen de los tokens, leídos del CSS al pintar. El hilo rojo cuenta como uno de los dos acentos rojos de la
  pantalla. Rojo en texto chico: `rojo-profundo` en claro y un rojo aclarado en oscuro, porque el token `rojo` no alcanza 4,5:1 sobre el vidrio.
- **ADR-0136, movimiento.** Excepción con su lista y su prueba, como las demás: el filo de luz que corre una vez, las cifras que ruedan, la línea que se
  dibuja, las columnas que crecen, los tubos que se llenan y los hilos que se reacomodan al cambiar de pestaña. Sin rebote ni bucle; todo se apaga con
  `prefers-reduced-motion`. El brillo y un desplazamiento de pocos píxeles siguen al mouse, sin moverse solos.
- **Se mantienen sin excepción:** `<EncabezadoPagina>`, la mesa de mando del telar con su sede en la URL, `<Pestanas>` (su gota ya fluye),
  `<Chip>`, los botones del sistema, permisos y lecturas.

## Lo que cuesta

- Cada placa lleva `backdrop-filter`: de 4 a 5 por pantalla. Una tabla o grilla larga no usa esta receta.
- El borde que desvía solo se ve en navegadores Chromium. En otro navegador queda el vidrio sin esa curva.
- Falta medir la fluidez en el Mac mini de la tienda. Si no alcanza, se apaga primero el borde que desvía.

## Lo que se descartó

- **Portada que se abre:** Felipe prefirió pestañas fijas.
- **Fondos Arena, Atardecer, Rojo, Dunas, Ventana, Trama y Niebla:** comparados en la maqueta. El rojo como fondo se lee además como pérdida.
- **Las capturas de referencia en el repo:** son de terceros y el repo es público. Viven en un tablero privado.

## Las mejoras de los componentes, ya en el ERP (2026-11-05)

Salieron de comparar los componentes con otros sistemas (`docs/investigacion/2026-11-05-componentes-frente-a-sistemas.html`) y de probarlas en la maqueta. Felipe ordenó: «Empieza por 1 a 5 y luego elijo
"rápido" para avanzar hasta la 8 y dejar la 9 para el final». **Valen para todo el ERP, no solo para Finanzas**, y son independientes de la reconstrucción de Estados financieros.

| # | Qué | Dónde vive | Alcance real |
|---|---|---|---|
| 1 | Guardar con algo pendiente lleva al campo y dice el error ahí | `useGuiaCampos` (`revisar`, `errorDe`, `marcarError`), `CampoGuiado` | Toda hoja con guía que use `confirma`; `marcarError` solo en Registrar gasto |
| 2 | Lo mal escrito se avisa al salir y se va al corregirlo | `useValidarAlSalir`, `lib/validar-al-salir.ts` | Gastos, `ConsultaDocumento`, `EntradaMonto`; los `<input>` con `CLASE_MONTO_ILEGIBLE` no se marcan con el foco |
| 3 | El monto se ve con miles y dos decimales al salir | `montoParaMostrar` | `CampoMonto` (31 archivos) y `EntradaMonto` (4). Los `<input>` propios con `atributosMontoTexto` o `CLASE_MONTO_ILEGIBLE` (17 archivos), no |
| 4 | El botón no se apaga por lo que falta | `<Boton confirma={guia}>` | 117 botones en 100 archivos |
| 5 | Con el dedo, 44 px | `app/estilos/tacto.css`, `pnpm --filter web tacto:medir` | Medido en 8 rutas a 375 px. Fuera: los puntos de color de Existencias, que no caben sin pisarse |
| 6 | Cuatro tiempos con nombre, ritmo «Rápido» | `--t-resp`, `--t-cambio`, `--t-hoja`, `--t-momento` | Piezas del sistema. Las excepciones de ADR-0136 siguen con los suyos |
| 7 | Vidrio macizo con menos transparencia o más contraste | Final de `recetas.css` | Automático en todo el ERP |
| 8 | Fechas con límites, fechas cortas y teclado en el mes | `CampoFecha` (`min`, `max`), `lib/campo-fecha-reglas.ts`, `SelectorMes` | Límites puestos en Registrar gasto y en las etiquetas. 18 archivos siguen con `type="date"` del navegador |
| 9 | Tabla | «Compacta» en `TablaViva` | Solo esto por ahora: ver abajo |

**Decisiones que se tomaron al construir.** Lo mostrado nunca dice otra cifra: como cada pantalla lee lo escrito a su manera, por defecto solo se da formato a lo que todas leen igual, y lo ambiguo se queda como
se escribió. El límite de una fecha no borra lo tipeado: si lo borrara, un «Hasta» opcional se guardaría vacío mientras la pantalla muestra un error, y por eso la validación de quien usa el campo sigue mandando.
Al poner límites a un rango solo se limita «Hasta»: si «Desde» también tuviera tope, mover una temporada hacia adelante obligaría a cambiar primero el final.

**La mejora 9: lo que decidió Felipe (2026-11-05),** mirando los pros y contras de cada opción:

- **Más tablas con encabezado fijo y orden: después.** `TablaViva` sigue solo en Rendimiento y Movimientos ▸ Ingresos, y 75 tablas son `<Tabla>`. Primero se implementa el diseño de Estados financieros; recién después se llevan las mejoras de componentes y de visuales al resto de los módulos. Lo que falta está anotado, con sus archivos, en `docs/backlog/2026-11-05-financial-statements-redesign-afaa35.md`.
- **Otro lote: no, por ahora.** Marcar varias filas ya existe en Por pagar («Pagar juntos»), Productos, Existencias y Apartados. Si la tienda lo pide en otra pantalla, se hace con ese caso real.
- **Editar en la fila: no.** Toda corrección sigue en su hoja, con responsable y «antes → ahora», y el monto de un gasto no se corrige ni ahí (ADR-0588).
- **Esqueleto de carga: no cambia nada.** Sigue el loader único, y el esqueleto parcial de una sección que ADR-0149 ya admite.

## Lo que se decidió al construirla

La maqueta decía cómo se ve; esto es lo que salió al conectarla con los datos reales.

- **Una sola fecha para los cuatro estados, en la URL** (`lib/estados-periodo.ts`). Un mes entero es `?mes=` (el de hoy no se escribe); otras fechas suman `?desde=&hasta=`. `mes` es siempre el mes de `hasta`, porque viaja al
  resto de Finanzas. Balance mira `hasta`, y la URL vieja con `?corte=` se sigue leyendo.
- **El calendario se cierra al aplicar,** distinto de la maqueta: cada elección rehace la pantalla, así que quedarse abierto taparía justo lo que se quiso ver. Lo escrito a mano pide «Ver»; lo tocado se aplica solo.
- **Un mes en curso se compara con los mismos días del mes pasado,** no con el mes entero: comparar cinco días contra treinta siempre daría «bajó».
- **Una pieza común, `<EstadoVidrio>`** (`components/finanzas/estados/`): cifra, frase, gráfico, partes con su detalle y libro del contador. Las reglas de cada estado viven en `lib/estados-ganancias.ts`, `estados-flujo.ts`,
  `estados-balance.ts` y `estados-patrimonio.ts`, con su prueba; lo común, en `lib/estados-partes.ts`.
- **Lo que está en cero no se dibuja,** salvo el resultado. «Faltaron» tiene su tarjeta y no su tramo en la barra, porque la barra reparte lo que se gastó.
- **Balance compara solo contra un cierre que también cuadre.** Compararlo con uno que no cuadra daría una diferencia sin sentido. Las filas de cada sede no muestran su caja abierta (ADR-0186).
- **`?forma=formal` se retira.** El formato formal de cada estado se abre ahí mismo («Ver el formato formal», `LibroDelContador`), y una URL vieja solo muestra el estado. No se perdió nada: el cuadro por sede con «De dónde sale», comparar con el mes
  anterior, semana a semana, el cuadro por columna y los saldos de arranque siguen en «Ver más». Los avisos graves del Estado de resultados (rojo y ámbar) se ven bajo la cifra, sin abrir nada.
- **El aviso de costo estimado (tarea 28 de «Las 36 de Finanzas») se mudó con el rediseño.** Llegó a `main` en `GanamosPanel`, que este rediseño reemplaza: ahora es un `<Aviso>` bajo la cifra de Ganancias y pérdidas, con las fechas del calendario, su paso opcional en la guía y su botón a «Registrar el costo real».
- **«Para el contador» es un botón con menú** (`MenuContador`, `opcionesDelContador`): los saldos por cuenta, el libro diario y las descargas de cada archivo.
- **«Qué te recomiendo» va a todo el ancho,** no en una columna al costado como en la maqueta: la columna dejaba muy poco lugar a la barra. Dentro de esa placa, el botón de cada recomendación va bajo el texto: a su lado, a 375 px, el texto quedaba en una columna de una palabra.
- **Los puntos de «días con más ventas» salen de `fn_rendimiento_serie`,** así que solo los ve quien tiene Rendimiento; los demás ven el calendario sin puntos. Es una lectura de apoyo, por `GET /finanzas/reportes/periodo`, con `x-espera: no`: si falla, el calendario funciona igual.
- **La lente (el borde que desvía) solo se aplica** en Chromium, desde 760 px, sin «reducir movimiento», sin «reducir transparencia» y sin «más contraste». En otro caso, queda el mismo vidrio sin esa curva.
- **Fuera de la pieza del sistema, a propósito:** la línea de los meses (`LineaDeMeses`), la barra que se explora (`TuboDePartes`) y el calendario (`SelectorPeriodo`) son de esta pantalla, por la maqueta que Felipe eligió. Lo anotan `docs/unificar/grafico.linea.md`,
  `grafico.barra.md` y `mes.md`.

**Una función nueva en la base: `retail.fn_patrimonio_en_fechas(p_desde, p_hasta)`** (migración `20261105230000`; solo lee, `security definer`, con el mismo candado de `fn_patrimonio_cambios`; sin `alter` ni políticas). Se pegó en producción el 2026-11-05, con el OK de Felipe y antes de fusionar. Se comprobó que lo pegado era idéntico al archivo (SHA-256 y md5 del cuerpo), que `anon` no la puede ejecutar y que `authenticated` sí. Sin ella, un mes entero funcionaría igual con
`fn_patrimonio_cambios`, y solo fallarían, con su mensaje, otras fechas y la comparación del mes en curso.

**Lo que Felipe aprobó tras la prueba ciega (2026-11-05):** el calendario dice cómo se usa («Toca el primer día y luego el último. Se aplica solo»); una pérdida se dice en soles («por cada S/ 100 que vendiste, faltaron S/ 177»), con la tarjeta «Perdiste» y los porcentajes «de lo vendido»; y el tubo del Balance nombra sus lados («Debes … + tuyo …»). Además, el detalle de «Ganaste» en Patrimonio avisa que no trae los sueldos estimados que Ganancias y pérdidas ya resta: las dos cifras pueden diferir en un mes con sueldos sin pagar, y no se igualaron porque eso es tema del contador.

**Con el dedo, un tramo angosto de la barra sigue siendo angosto** (de 7 a 42 px): su ancho es la proporción, que es el dato. La tarjeta de abajo hace lo mismo y mide 44 px; WCAG 2.5.8 admite ese caso (control equivalente).

## Cómo se verificó

Local, base `54421`, con los datos del seed y, solo para mirar, datos inventados que nunca se commitearon.

- **Cada actividad** se abrió en un navegador sin ventana (el panel estaba oculto). Se probaron meses con pérdida, rangos, sede, Empresa, fecha de inicio, «reducir movimiento» y descarga. `pnpm pruebas:patrimonio-cambios`: 34 comprobaciones.
- **Guías** (`guias:recorrer`): las cinco pasan con datos reales y con los inventados, a 1440 y 375 px, y a 1440 en oscuro.
- **Contraste** (`tema:auditar`, 15 vistas a 1440 y 15 a 375, con calendario, detalle, libro y «Ver más»): 0 hallazgos solo en oscuro. Lo heredado del claro que queda es falso positivo: «Registrar gasto», «Ver» y el día elegido tienen fondo degradado, que el detector no lee. Lo real se corrigió:
  el «S/ 0» de la línea, el rojo y el verde sobre el tinte y en las partes apagadas, y el aviso rojo del calendario en la hoja del celular.
- **Ancho:** 0 desbordes en 1920, 1440, 1024 y 375, en claro y oscuro, sin errores de consola.
- **Dedo** (`tacto:medir`): solo quedan los tramos de la barra. **Ciega y notas:** `docs/formidable/finanzas-estados-financieros.md`.
- **No medido:** la fluidez en el Mac mini (lente, desenfoque y lienzos que se mueven). Si no alcanza, se apaga primero la lente.

## Actualización 2026-11-06 — camino «A · El informe»

Felipe miró la pantalla en producción y la rechazó («qué horrible forma de mostrarme cada estado financiero»): la cifra gigante, los hilos cruzando detrás de los números
y el Balance enterrado bajo siete tarjetas de comprobación. Eligió mirando el camino **A · El informe** entre tres (`docs/maquetas/estados-financieros-2026-11-rediseno/`).

- **Cada estado es un informe**: una fila por concepto, con sus subtotales y su total, la columna de ahora y las de antes (un período que no se pudo leer es «—», nunca un
  cero), y cuánto pesa cada fila contra la de referencia (lo vendido, lo que tienes). Una fila se abre en su lugar con qué es y de qué está hecha; «Nombres del contador»
  cambia las palabras, no las cifras. Reemplaza a las tarjetas de partes y al «formato formal» (eran dos maneras de decir lo mismo). Piezas: `lib/estados-informe.ts`,
  `InformeEstado`, `EstadoEnInforme`. Es un `<table>` a propósito (un estado contable con columnas, no registros), con su excepción en `unificar/familias.mjs`.
- **A la derecha, la respuesta**: la cifra (ya no a 148 px), la frase, el chip contra antes, el gráfico del estado y lo que hay que saber.
- **Sin tela de Hilos ni lentes**: las cifras se leen sobre el fondo del ERP, en la placa Serena. Las variables `--hilos-*` de `recetas.css` se quedan (contrato de familia con
  Dynamic: quitarlas abre una tarea allá).
- **El Balance que no cuadra se dice en una línea**: qué no cuadra y por cuánto, cada comprobación como un chip, de dónde sale la diferencia con su enlace y la lista
  completa a un toque.
- **Errores corregidos el mismo día**: la comparación «octubre a esta fecha» salía sin sueldos (la base los pone en el mes donde termina el período de Dynamic) y exageraba la
  caída: ahora lleva la parte de los días corridos (`sueldosAEstaFecha`); la frase de un mes en curso dice que el mes recién empieza; la raya del cero ya no se sale del
  gráfico; todos los montos van con céntimos (también `solesBalance`).
- **No verificado en el navegador** (la base local no tiene `fn_patrimonio_cambios` ni un Balance que no cuadre): Cambios en el patrimonio y la vista del bloqueo. Ganancias
  y Flujo sí, a 1440 px.

## Actualización 2026-11-16 — Mejora 5: los íconos y los puntos de color se DIBUJAN de 44 px con el dedo (Felipe, decisión 2B)

Felipe miró en el celular, lado a lado, las tres formas de llegar a 44 px (la demo del responsive, capturas reales a 375 px) y eligió **«B · Dibujo de
44 px»** para los íconos y los puntos de color. En `app/estilos/tacto.css` (solo `pointer: coarse`) quedan tres formas: lo que tiene sitio crece
(`min-height`); **los íconos (la gota del tema y de las animaciones, `.icono-fila` —el ⋯, el lápiz, copiar—, la × de una hoja o un cajón y los botones de
ícono de la cabecera) y los puntos de color (`.vg-punto` de Vender y la Grilla, `.vitrina-punto` de Existencias) miden 44 px dibujados**; y lo que va
dentro de una frase o de otra pieza de 44 (las tallas, el interruptor, el enlace en una frase, la ✕ de un filtro, la × del buscador, `.area-dedo` en un
botón sin clase) conserva su dibujo y agranda su área con el `::after`. La chapa de Existencias (una línea de 96 px sobre la foto) entra justa con dos
puntos; con tres o más se desliza de lado (`safe center`), nunca corta un color ni agranda la tarjeta. Con mouse no cambia nada (medido: 26 y 16 px).

- **DECIDÍ:** dibujar de 44 lo que es un ícono o un punto de color; el área invisible solo para lo que vive dentro de una frase o de otra pieza.
- **DESCARTÉ:** el área invisible para todo (la «A» de la demo), porque los puntos de color quedaban en 30 px de ancho para no quitarle el toque al vecino.
- **SE ROMPE SI:** una prenda de Existencias tiene muchos colores: la chapa se desliza y los últimos quedan fuera de la vista hasta deslizarla (siguen a un toque; «+N» abre todos).

## Actualización 2026-11-17 — Mejora 5: «Filtros» y «Ordenar» en solo ícono también se DIBUJAN de 44 px con el dedo (Felipe)

Al pasar «Filtros» del Historial a solo ícono en el celular, la auditoría `/milimetro` midió que la píldora solo ícono
(`pildora-filtro-icono-celular`: «Filtros» con `soloIcono` y «Ordenar» con `soloIconoEnCelular`, bajo 640 px) dibujaba un círculo de 38 px con su
botón de 44 adentro, al lado de píldoras y buscadores que con el dedo miden 44. Felipe confirmó igualarla. Entró a la lista de íconos dibujados de
44 de `app/estilos/tacto.css` (solo `pointer: coarse`). Medido a 375 px táctil en Historial, Productos, Existencias, Categorías y la Vitrina: 44 × 44,
mismo alto y mismo borde superior que su fila, sin scroll lateral. Desde 640 px (medido a 700 táctil) la píldora entera sigue en 109,8 × 44. Con mouse
no cambia nada.

- **DECIDÍ:** sumar la clase a la regla `min-width` / `min-height` de 44 px que ya tienen los íconos de fila, la × y los de la cabecera.
- **DESCARTÉ:** un bloque propio con `width` y `height` de 44 dentro de un `@media (max-width: 639.98px)`, porque `lib/tacto.test.ts` exige un solo
  `@media` en la hoja (todo vive en `pointer: coarse`) y el `min-` ya da el mismo resultado: desde 640 px la píldora mide lo que su botón.
- **SE ROMPE SI:** una barra del celular junta el buscador con tres o más de estos íconos: cada uno le quita 6 px al buscador (en la Vitrina quedó en
  151 px y «Busca un modelo» ya se cortaba antes del cambio).

## Actualización 2026-12-05 — El cuadro por sede entra entero a 1440 px: las palabras se parten, las cifras no

En «Ganancias y pérdidas ▸ Ver más», el cuadro por sede ponía `white-space: nowrap` en todas sus celdas y tenía el `min-width: 860px` del spike.
El ancho de cada columna lo daba su texto más largo en una sola línea: el concepto «Comisiones de máquinas, estimadas (se ajustan al
depositar)» (424 px), la nota «en parte provisionado» bajo cada cifra de Planilla y «52,7 % de la venta» repetido en cada celda. Medido con
Chrome sin ventana a 1440 px, en una caja de 1042 px (1027 con la barra de desplazamiento a la vista), la tabla medía 1084 px con los
datos locales, 1344 px con los de producción (tres tiendas, Taller, «De la empresa» y CAYLA, simulados en la página solo para medir) y
1460 px con «Comparar» y la columna «Venta interna» de ADR-0734. En los tres casos, CAYLA, la columna que más importa, quedaba fuera de la
vista. Cambia, frente al spike (`docs/maquetas/finanzas-2026-09/src/finanzas.css`):

1. El concepto parte su nombre en líneas (`white-space: normal`, `text-wrap: pretty`) y nunca baja de 11rem.
2. La nota bajo una cifra parte en dos líneas parejas (`text-wrap: balance`) con su propio interlineado (`--text-xs--line-height`).
3. «% de la venta» se dice una vez, en la columna del concepto, y cada celda solo lleva su porcentaje. Si ninguna columna tiene ventas,
   la fila no se dibuja.
4. Sin ancho mínimo fijo: la tabla mide lo que piden sus columnas.
5. Las celdas se alinean por su primera línea (`vertical-align: baseline`). La cifra que se toca es una columna flexible
   (`inline-flex` en columna), porque la línea base de un bloque es su última línea, la nota, y no la cifra. Con las celdas centradas,
   una cifra quedaba hasta 11,5 px por debajo de su concepto a 1440 px (Planilla) y 42,5 px a 375 (Comisiones).
6. «El café no es texto» (ADR-0694) en las reglas que se tocaron: subtotales, fila del porcentaje y `.fin-delta` pasan de `taupe` a
   `--color-secundario`. Quedan 53 en el resto de `finanzas.css`.

Medido después (`lib/finanzas-eerr-ancho.test.ts` vigila las cinco primeras): a 1440 px la tabla mide lo mismo que su caja con datos locales, con
los de producción y con «Comparar» y «Venta interna». CAYLA queda entera a la vista y no hay ningún salto entre el concepto y sus cifras.
A 1920 px igual. A 375 px se sigue deslizando, con el concepto fijo, pero con datos locales ahora mide 639 px en vez de 812. La auditoría al milímetro,
con las capturas: `docs/milimetro/auditorias/2026-12-05-finanzas-cuadro-por-sede.md`.

- **DECIDÍ:** partir las palabras (concepto y nota) y decir el porcentaje una vez. Las cifras siguen en una línea y en columna
  (`tabular-nums`).
- **DESCARTÉ:** partir solo el concepto, que era lo que pedía la tarea. Con los datos de producción la tabla seguía en 1096 a 1181 px en una
  caja de 1027, porque el ancho también lo daban la nota y el porcentaje de cada celda. También descarté dejar CAYLA fija a la derecha: una
  segunda columna fija le quita espacio a las demás sin resolver que el concepto era lo más ancho. Queda como mejora para los anchos donde la
  tabla todavía se desliza (Felipe la pidió ese mismo día: ver la actualización siguiente).
- **SE ROMPE SI:** aparece una octava columna de cifras, por ejemplo una cuarta tienda con «Venta interna» y «Comparar» a la vista. Cada
  columna no baja de unos 115 px (la cifra más larga, o «De la empresa», que no se parte), así que 11rem más 8 × 115 suman unos 1100 px en
  una caja de 1027 a 1042 px a 1440. La tabla vuelve a deslizarse y, como la caja mide más de 900 px, el concepto no se queda fijo.

## Actualización 2026-12-05 (b) — CAYLA se queda a la derecha cuando el cuadro se desliza

Felipe, al ver el cuadro: «Sí, deja CAYLA fija en este PR». Desde 1280 px el cuadro entra entero, pero a 1024 px con el lateral abierto la
caja mide 626 px y la tabla 663 (datos locales) u 833 (producción): CAYLA, la última columna, quedaba fuera de la vista hasta deslizar. Cambia:

1. Con la caja entre 480 y 899 px, CAYLA queda fija a la derecha (`position: sticky; right: 0`), con el fondo de lo pegado (`vd-pegado`:
   6 % de tinta sobre papel, opaco) y una línea a su izquierda. Al pasar el mouse, la gota va sobre ese fondo y no en su lugar. Las filas de
   subtotal del concepto fijo pasan de 5 % a 6 %, para que las dos columnas fijas lleven el mismo fondo.
2. En el teléfono no se fija. Ahí la caja mide de 301 a 356 px. Con el concepto (152 px) y CAYLA (112 a 160 px) fijos, entre los dos
   quedaban de −11 a 69 px. Con los datos de producción a 375 px, CAYLA tapaba 11 px del concepto y ninguna sede se veía nunca: todas
   pasaban por debajo (captura 16 de la auditoría). Tampoco se fija a 768 px con el lateral abierto (caja de 390 px): entre las dos quedaban
   102 px, y ninguna columna de cifras mide menos de 106.
3. El foco con Tab. El navegador trae a la vista la cifra que recibe el foco, pero no sabe que hay una columna fija encima. A 1024 px, 17 de
   las 70 cifras quedaban tapadas del todo: debajo del concepto al pasar a la fila siguiente, debajo de CAYLA al avanzar por la fila. Ahora la
   caja que se desliza le dice al navegador qué parte está tapada (`scroll-padding`: 11rem a la izquierda, 9.5rem en el teléfono, y 10rem
   a la derecha). Esa caja no puede preguntar por su propio ancho, así que la que mide es una nueva que la envuelve (`fin-eerr-marco`).
   Un `scroll-margin` en cada cifra no alcanzaba: Chrome no corre una cifra que ya se ve, aunque sea en parte.

Medido después con Chrome sin ventana. A 1024 px, CAYLA queda en 514→626 al inicio, a la mitad y al final del deslizamiento, sin tocar el
concepto (0→176). Entre las dos quedan 338 px, de dos a tres sedes enteras, en claro y en oscuro. Con Tab y los datos de producción, las 70
cifras quedan enteras a la vista, también con «Comparar» y «Venta interna»; con los datos locales, 1 de 10 queda con el 81 % a la vista. En
ningún ancho medido (375, 600, 768 y 1024 px) una cifra queda tapada del todo; a medias quedan 1 de 70 a 375 px, 6 a 600 y 14 a 768. A 1280
px con todas las columnas, la tabla se desliza 66 px y CAYLA ahora se ve. A 1366, 1440 y 1920 px no cambia nada: la tabla entra entera.
`lib/finanzas-eerr-celular.test.ts` vigila el umbral de 480 px, los fondos macizos, la gota y el relleno del foco. La auditoría, con las
capturas 11 a 16: `docs/milimetro/auditorias/2026-12-05-finanzas-cuadro-por-sede.md`.

- **DECIDÍ:** fijar CAYLA solo con la caja de 480 px o más, con el fondo de lo pegado y el relleno que saca el foco de debajo de las dos
  columnas fijas.
- **DESCARTÉ:** fijarla también en el teléfono, como se le preguntó a Felipe: CAYLA tapaba el concepto y ninguna sede se veía. También
  descarté poner CAYLA de segunda columna solo en el teléfono: el orden de un estado financiero cambiaría de un aparato a otro. Felipe, al verlo
  medido: «Así está bien». En el teléfono CAYLA queda al final y se ve al deslizar.
- **SE ROMPE SI:** el concepto, CAYLA y la columna más ancha suman más de 480 px. Pasaría, por ejemplo, con una nota de más de dos palabras
  bajo la cifra de CAYLA en un teléfono horizontal (bajo 640 px la tabla mide cada columna en una sola línea), o con una sede de nombre largo
  que no se parte. Con la caja entre 480 y unos 520 px, entre las dos columnas fijas no se vería ninguna sede entera. Y, como antes, si la
  caja mide más de 899 px y la tabla se desliza (la octava columna de arriba), no se queda fija ninguna de las dos.

## Actualización 2026-12-07 — En el cuadro, la 6392 se llama «Comisiones de máquinas (estimadas)»

Felipe eligió el nombre: «Usa «Comisiones de máquinas (estimadas)» para la 6392». El cuadro lo toma de `NOMBRE_GASTO`
(`apps/web/lib/resultados-reglas.ts`), como el resto de las cuentas de gasto, y `retail.cuentas` sigue diciendo «Comisiones de máquinas,
estimadas (se ajustan al depositar)», que es lo que lee el contador. Lo de «se ajustan al depositar» pasó a «de dónde sale», que hasta hoy
explicaba la 6392 como a cualquier gasto (facturas de proveedor y sus notas de crédito) y agrupaba sus líneas bajo la palabra interna
`comision_estimada`. Ahora dice que sale de lo cobrado con la máquina, con la tarifa de ese día, el mismo día de la venta, y que al depositar
sale lo estimado y entra lo real en Comisiones bancarias (639).

Medido en una página de prueba con el cuadro real y cifras inventadas con la forma de producción (tres tiendas, Taller, «De la empresa» y
CAYLA). El antes, en la misma página, con el nombre largo en esa celda:

| Ancho (caja) | Antes | Ahora |
|---|---|---|
| 1440 (1042) | 2 líneas; el concepto mide 410 px | 1 línea; 313 px |
| 1440 con «Comparar» | 2 líneas; 369 px | 1 línea; 296 px |
| 1280 (882) con «Comparar» | 3 líneas | 2 líneas |
| 375 (301; el concepto fijo mide 152 px) | 5 líneas; la fila, 124 px de alto | 3 líneas; 82 px |

- **DECIDÍ:** el nombre corto solo en la pantalla, y la explicación en «de dónde sale», donde se lee al tocar la cifra.
- **DESCARTÉ:** renombrar la cuenta en `retail.cuentas`. Es el plan de cuentas del contador, el cambio es en producción, y el contador
  perdería justo la nota de que la cuenta se ajusta.
- **SE ROMPE SI:** `fn_diario` marca la 6392 con una regla que no sea `comision_estimada`: «de dónde sale» volvería a mostrar la palabra
  interna. Y el resumen de «Ganancias y pérdidas» sigue diciendo el nombre largo en «Otros gastos», porque lee el plan de cuentas y no
  `NOMBRE_GASTO`: queda en el backlog de la rama.
