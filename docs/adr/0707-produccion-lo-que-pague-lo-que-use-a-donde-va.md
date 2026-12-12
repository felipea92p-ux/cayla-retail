# ADR-0707 — Producción: «lo que pagué, lo que usé, a dónde va»

**Fecha:** 2026-11-26 · **Estado:** diseño aceptado por Felipe (11 decisiones, abajo); **construidas las actividades 1a y 1b** (la cuenta
pura, sin pantalla ni migración). Reabre **ADR-0400 P-27** («el lote pasa al stock una sola vez»). Nada de este ADR está en producción.

## Contexto

Felipe pidió auditar todo Producción para hacerlo más práctico, intuitivo y flexible. Se hizo con 17 agentes de solo lectura en dos
rondas (6 auditores + 3 escépticos; después 3 lectores, 3 diseños con enfoques distintos y 2 jueces), con producción consultada en
vivo (solo lectura) y con la transcripción de la reunión del 17-nov en la que Claudia, que lleva el Taller, usó el módulo delante del equipo.

**Lo medido en producción el 2026-11-26:**

- 7 órdenes en un mes; 268 filas de avance anotadas en **4 días distintos**. El módulo se llena en tandas, después de los hechos.
- Las 4 órdenes terminadas (cargadas con ayuda) tienen tela; las **3 abiertas tienen 0 telas, 0 avíos y costo 0**. Avíos: S/ 0.00 en las 7.
- Ninguna orden tiene fecha de entrega, y una vez abierta la orden no hay cómo ponerla.
- 31 telas y **3 avíos** en el catálogo. 23 lotes entraron como «saldo inicial», 7 como «compra», **1 con factura**.
- Esa única compra con factura está anotada como **«1.000 metro a S/ 4,319.00 el metro»**: el total, escrito donde iba el precio.
- El lino de las dos órdenes abiertas de lino (278 m) entró como «saldo inicial» el día de la reunión, aunque era una compra reciente.
  Una compra sirve a **dos** órdenes. Es posible que sea la misma tela que el bulto de S/ 4,319, contada dos veces (no confirmado).
- Una tela a S/ 0.34 el metro.

**Lo que dijo Claudia (17-nov):** sabe anotar ploteo, corte, habilitado y quién lo hizo; no supo «agregar la tela y los avíos»
(«¿dónde lo registro?»); calcula el costo en sus hojas: tela + botones + servicios, entre las prendas que salen; no encontró dónde decir
cuántas prendas van a cada sede; vio en el Resumen cosas que «no son de taller, son compras».

**La causa, en una frase:** el sistema pregunta lo que quien anota no sabe (precio por metro sin IGV, metros por prenda, cuánto quedó en
el rollo) y no pregunta lo que sí sabe (cuánto pagó, cuántos metros llegaron, cuántas prendas van a cada sede).

## Decisión

Tres actos separados, cada uno con la pregunta que la persona sí puede contestar:

1. **Comprar** — «Compré tela o avíos»: qué, cuántos metros por color, **cuánto pagué en total**, con qué pagué, «¿te van a dar factura?».
   El costo por metro lo calcula el sistema. La compra entra al estante **sin saber de órdenes**.
2. **Usar** — desde la orden, «¿qué usó esta orden?»: elegir tela del estante y decir los metros, con lo del plan ya escrito. Los avíos
   menudos van como **gasto directo de la orden** («Botones · S/ 60»), sin ficha ni conteo.
3. **Repartir** — al pasar al stock, por tandas: total por sede (Trujillo, Arequipa, Lima, se quedan en el Taller) y el sistema reparte
   tallas y colores en proporción a lo terminado.

La orden muestra siempre «Lo que costó»: tela + avíos + servicios, entre N prendas, con «falta anotar» donde esté vacío.

### Lo que decidió Felipe (2026-11-26)

| # | Tema | Decisión |
|---|---|---|
| 1 | Qué fabrica el Taller | Se marca **por categoría**. |
| 2 | Cuándo se anota | Se diseña para anotar **en tandas** («Ponerse al día»). |
| 3 | Pasar al stock | **Por tandas.** Reabre ADR-0400 P-27. |
| 4 | Prendas hechas con costo incompleto | **Entran al stock**; la orden queda «costo por completar». |
| 5 | Quién anota la compra | **Claudia, completa** (qué, cuánto, precio y pago). Contra la recomendación de separar llegada y precio. |
| 6 | Fecha de entrega | **Sugerida sola y editable** después. |
| 7 | Factura | La hoja **pregunta cada vez** «¿Te van a dar factura?» (Sí / No / No sé). |
| 8 | Avíos menudos | **Gasto directo de la orden.** |
| 9 | Costo mientras falta | La prenda sale con un **costo estimado**; al cerrar se corrige lo que queda en stock. |
| 10 | Reparto | **Total por sede**, tallas solas. |
| 11 | Sueldos y alquiler en el costo | Sin respuesta: quedan fuera del costo (ADR-0597) y se muestran aparte. |

### Decisiones de diseño

**DECIDÍ:** la compra entra al estante y cada orden dice lo que usó.
**DESCARTÉ:** «Compré para esta orden» en un solo acto (la idea de la reunión y mi primera propuesta), porque el lino sirve a dos
órdenes: obliga a repartir la compra entre órdenes en el momento de pagar, descuenta la tela antes de cortarla, y desde ese instante el
lote ya tiene consumo y no se puede corregir con las funciones que existen.
**SE ROMPE SI:** dos órdenes usan el mismo color y hay dos lotes a precios distintos: la que se anota primero se lleva el lote más viejo
(el consumo es por antigüedad). Queda como decisión abierta 2.

**DECIDÍ:** la primera pantalla no lleva migración: la hoja de hoy aprende a recibir «lo que pagué» y calcula el costo por metro.
**DESCARTÉ:** que la base reciba el importe por línea desde el primer día, porque obliga a recrear tres funciones de dinero que ya llevan
cinco parches anclados, antes de saber si la hoja le sirve a quien la usa.
**SE ROMPE SI:** una sola línea pasa de 100 unidades y su parte no se puede escribir como costo por unidad a 4 decimales: queda hasta un
céntimo de diferencia. La hoja lo dice antes de guardar; el arreglo de fondo es la actividad 2.

**DECIDÍ:** «costo por completar» y tandas son un solo mecanismo: la orden sigue abierta mientras pasan prendas y el costo se fija una
vez, al cerrar.
**DESCARTÉ:** reescribir hacia atrás el costo de lo ya vendido cuando llega el dato, porque el libro del costo exige un movimiento por
fila y la regla ya escrita es «lo mezclado no se reescribe».
**SE ROMPE SI:** se venden prendas de un modelo nuevo, sin costo anterior ni plan, antes de cerrar la orden: no hay de dónde estimar.

## Actividades, en orden

Cada una es un corte que se puede probar; las que tocan dinero, stock o permisos esperan el visto bueno de Felipe antes de migrar.

| # | Actividad | Migración |
|---|---|---|
| 1a | La cuenta de «lo que pagué» (`lib/compra-pagada-reglas.ts`). **Hecha.** | no |
| 1b | La hoja de compra pregunta cuánto llegó y el total de la compra; aviso de precio raro; el día real de la compra. **Hecha el 2026-12-11** (ver «Actividad 1b», abajo). | no |
| 2 | La base recibe el importe por línea; «¿te van a dar factura?»; «Ya tengo el papel» | sí |
| 3 | Claudia anota la compra completa (botones, lectura de proveedores y funciones, en las tres capas) | sí · permisos |
| 4 | Corregir una compra ya anotada por pantalla, y arreglar los datos malos de hoy | sí |
| 5 | En la orden: «¿Qué usó esta orden?», gasto directo de avíos y «Lo que costó» | sí |
| 6 | Pasar al stock por tandas con costo estimado; frenar «Anular» si ya pasaron prendas | sí · stock y costo |
| 7 | Reparto por sede dentro de la hoja de pasar al stock | por definir |
| 8 | Resumen solo con lo que fabrica el Taller; tope a la cantidad sugerida; fecha de entrega editable | sí |
| 9 | «Ponerse al día»: varios pasos atrasados en una hoja | sí |

## Decisiones abiertas

1. **Guía de remisión y «venta interna» Taller → tienda.** Depende de si el Taller y las tiendas comparten RUC; lo define el contador.
   El reparto de la actividad 7 mueve prendas y costo y no emite ningún papel.
2. **Qué lote se consume** cuando dos órdenes usan la misma tela a dos precios: por antigüedad (hoy) o al promedio del estante.
3. **Los pagos guardados de meses ya cerrados.** `comprobantes_produccion.fecha_contable` (20261109144000) existe para eso; falta
   comprobar que el candado del mes cerrado la respeta en un comprobante nuevo con fecha vieja.
4. **Un total mal escrito** que ya salió de un fondo por rendir: no se verificó que anular el comprobante devuelva el saldo del fondo.
5. **Los S/ 4,319 y el lino:** si son la misma tela, cuál de los dos ingresos se elimina. Lo sabe Claudia.

## Se rompe si

- Se construye la actividad 6 sin decidir de dónde sale el costo estimado de un modelo nuevo.
- Alguien recrea `registrar_comprobante_produccion` o `recibir_comprobante_produccion` desde su archivo base: llevan parches anclados
  de cinco migraciones posteriores (ver el mapa en la bitácora); hay que leer la definición viva antes.
- La cuenta de Claudia en la Mac del Taller entra como terminal: `fn_fondo_para_pagar` no deja pagar desde un fondo en una terminal.

## Cómo se verifica

- Actividad 1a: `pnpm --filter web exec vitest run lib/compra-pagada-reglas.test.ts` → 17 pruebas; el lino real (S/ 4,319 entre 54, 75,
  74 y 75 m) suma S/ 4,319.00 y lo que la base redondea vuelve a sumar lo mismo.
- Antes de la primera migración: una prueba con Claudia sola frente a la hoja de la actividad 1b, con el caso del lino. Los nombres de
  los botones se deciden con lo que ella entienda, no con lo que se eligió en este ADR.

## Actividad 1b (2026-12-11): la hoja pregunta el total

«Llegó una compra» abre con «¿Qué sabes?»: **El total** (de fábrica) o **El precio de cada uno** (la hoja de antes, sin cambios). Con
«El total», cada línea pide solo cuánto llegó, un campo pide el total de la compra y la hoja dice a cuánto sale cada línea. A la base
llega lo mismo de siempre (cantidad y costo por línea): **sin migración**.

  DECIDÍ: un interruptor de dos caminos en la misma hoja, y que el IGV lo decida el papel que ya se elige en el paso 2 (con factura en
          la mano el total trae IGV; sin papel o con nota de venta, todo es costo).
  DESCARTÉ: una pregunta nueva «¿te van a dar factura?» en esta actividad, porque la base todavía no sabe guardar «factura por llegar»
            (actividad 2) y la hoja habría prometido algo que no se registra.
  SE ROMPE SI: la factura llega después de anotar la compra sin papel: el costo queda 18 % arriba hasta que se corrija. Lo cierra la
               actividad 2; hasta entonces el interruptor dice «queda provisional y sin IGV hasta que llegue».

Reglas que salieron al construirla (`compraPorTotal`, en `lib/insumo-compra-reglas.ts`):

- **El total se reparte solo entre cosas que se miden igual.** Tela y botones en la misma compra no se reparten por cantidad: la hoja
  pide el precio de cada uno.
- **Se debe lo que la persona escribió, o la hoja no promete.** La base guarda un costo por unidad a 4 decimales, no el importe. Si
  ningún costo devuelve justo la parte de una línea (pasa con más de 100 unidades: 347 m y S/ 1,800 dan 1,799.99), la hoja lo dice en
  el campo del total y manda a «El precio de cada uno», en vez de registrar un total distinto o una factura que la base rechaza. La
  cuenta se hace con los decimales exactos de la base, no en coma flotante. **Esto deja fuera de «El total» a muchas compras por kilo y
  a los avíos por cientos: lo cierra la actividad 2**, cuando la base reciba el importe de cada línea.
- **El precio raro avisa, no frena:** menos de S/ 1 el metro, o cinco veces más o menos que el último ingreso de esa tela. Solo en telas.
- **El día de la compra se puede cambiar** (nunca a futuro ni vacío: se dice en el campo). Es la fecha del papel y, si la compra ya se
  pagó, **también la del pago** (Felipe 2026-12-11: «día de la compra»): quien anota una semana después pagó ese día, no hoy. La base
  lo acepta (un pago no puede ser anterior a la emisión ni futuro); si ese día cae en un mes ya cerrado, la base lo rechaza y lo dice.
  **El lote sigue entrando con la fecha de hoy**, así que el orden en que se gasta la tela no cambia (decisión abierta «qué lote se consume»).
- **El 18 % de IGV vive en un solo lugar** (`lib/comprobantes-produccion-reglas.ts`); antes lo llevaban escrito cuatro archivos.

Verificado: 50 pruebas de las dos reglas y una revisión de tres ejes con escéptico (9 defectos confirmados y arreglados); en el navegador a 375 px y en escritorio con un andamio sin base (la hoja real con datos
inventados): reparto, aviso de precio raro, día futuro rechazado y lo que se manda a `registrar_compra_de_insumos`
(54 m y S/ 432.20 → costo 8.0037, que la base redondea a 432.20). **No verificado: contra una base real, ni con Claudia, ni en el navegador después de los arreglos de la revisión (el aviso del total que no sale exacto y el del día).**
