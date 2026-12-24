# ADR-0774 · El diario del mes se arma una vez por lectura, y armarlo cuesta menos

- **Fecha:** 2026-12-24 · **Estado:** en producción la base: `20261224171000_el_diario_del_mes_una_vez.sql` se pegó el 2026-12-24 a las 13:52, en sus tres
  partes, con el OK de Felipe. La web cambia en una lectura y funciona antes y después.
- **Pidió:** Felipe, después de ver que Balance y Resumen seguían pasando el corte de 8 segundos con las migraciones del 23 ya pegadas. Aprobó la
  propuesta («Sí, avanza»): abaratar el diario, que Balance reutilice el que ya se leyó y que la web no repita la consulta que se cayó.
- **Sigue a:** ADR-0761 (Finanzas bajo el tope), ADR-0769 (el libro del dinero, una vez), ADR-0633 (la foto del diario), ADR-0661 (el Resumen por
  partes), ADR-0739 (lo que rinde el Taller), ADR-0622 (candado md5).
- **Cambia algo ya decidido:** ADR-0761 descartó que el balance y el estado de resultados compartieran el diario, por el costo de tocar funciones
  que muchas pruebas vuelven a pegar. Aquí se hace, con el ayudante que ADR-0769 estrenó.

## El problema

El **diario** es la lista de asientos de la que salen todas las cifras de Finanzas. Los meses terminados se leen de su foto en unos 20 ms. El mes en
curso se arma desde cero cada vez: unas 12.800 líneas en diciembre y **1,0 a 1,1 segundos de procesador** en producción. Y se armaba de más:

- **Balance lo armaba dos veces:** una para la utilidad del mes y otra para la tela y las órdenes a medio hacer del Taller. Eran unos 2 s de sus 2,2.
- **Abrir el Resumen lo armaba cuatro veces**, junto a otras veinte consultas, en una base de 2 núcleos.
- **Al caerse una, la web pedía más.** El 24-dic a las 11:02 las dos lecturas del mes murieron a los 8 s; en ese instante la página pidió aparte el
  balance y el estado de resultados, que son lo mismo otra vez. Balance falló 2 de 2.

No falta memoria ni disco: es todo procesador. Por eso subir el corte de 8 s no arregla nada: la consulta seguiría ocupando un núcleo y las demás
esperarían más.

## Decisión

**DECIDÍ**

- **Armarlo cuesta menos**, con la misma cuenta:

  | Qué | Antes | Medido en producción, solo lectura |
  |---|---|---|
  | Ventas de una empresa aliada | preguntaba de quién era cada línea vendida en CAYLA y después miraba la sede | 359,6 → 8,5 ms |
  | Tasa del IGV de las ventas | una vez por venta; ahora, una vez por día | 57,0 → 5,3 ms |
  | Lo que explica un conteo | leía todos los movimientos y calculaba el costo por prenda | 154,4 → 89,6 ms |
  | IGV de la comisión con tarjeta | una vez por pago; ahora, una vez por día | 36,2 → 7,3 ms |

  Son consultas sueltas, cada una con el mismo md5 de sus filas. Dentro del diario pesan menos que sueltas, así que no se suman.
- **Dos lecturas que el Resumen pide al mismo tiempo también cuestan menos.** Aparecieron al medir varias juntas, y las dos salen en los registros del
  24-dic. El cuadre con Ventas (`fn_cuadre_ventas_finanzas`: 3,3 s de promedio ese día y un corte a los 8) comparaba cada venta del mes con todas las
  demás para saber cuáles siguen en pie: con el doble de ventas costaba cuatro veces más. El costo estimado (`fn_costo_estimado_resumen`, que se pide
  una vez por tienda, otra para CAYLA y otra dentro del medidor de confianza) preguntaba si cada línea es de la aliada, también donde ella no vende.
- **Balance lo arma una vez.** `retail.diario_armado` lleva las líneas **y las fechas que cubren, juntas**: si fueran dos datos sueltos, alguien podría
  decir que cubren otras. `fn_diario_armar` lo arma, o devuelve el que le dan si es de esas mismas fechas. `fn_estado_resultados_de` y
  `fn_balance_por_tienda_de` lo reciben; el Resumen se lo pasa al balance cuando los pide juntos.
- **Solo se comparte el de quien ve todo.** La cuenta de una sola tienda sigue por el camino de siempre.
- **La web no repite lo que se cayó.** Si la lectura del mes falla, sus dos bloques lo dicen («no se pudo leer», nunca un cero) y la página no pide
  aparte el balance ni el estado de resultados. Los sigue pidiendo si la lectura llegó sin ellos (`fallaDelGrupo`, `lib/resumen-finanzas-partes.ts`).

**DESCARTÉ**

- **Subir el corte de 8 s.** Arriba está el porqué.
- **Guardar una foto diaria del mes en curso.** Bajaría más, pero es un dato derivado que hay que vencer con cada venta anulada o gasto corregido.
  Es el siguiente paso si el volumen crece; cambiaría el punto 1 de ADR-0633.
- **Pegar las funciones enteras.** Son más de mil líneas que no cambian. Van con reemplazos anclados y un candado md5 antes y después.

**SE ROMPE SI**

- Alguien suma a `fn_perdida_razon` otro motivo que responda «conteo»: `fn_conteo_explicado` filtra antes por los tres de hoy y no lo vería.
- Una regla del diario deja de depender solo de la fecha de su línea: partir el rango en «antes del mes» y «el mes» daría otra cosa que pedirlo entero.
- Una migración posterior parcha el cuerpo de `fn_estado_resultados`: desde aquí vive en `fn_estado_resultados_de`, y ahí se ancla.

## Varias consultas juntas: qué se logró y qué no

Medido en una base local del tamaño de producción (7.413 ventas, 2.057 en diciembre), con 2 núcleos, las mismas consultas y el mismo orden que la web.
Los tiempos están llevados a producción por lo que tarda el mismo diario en cada lado (1.050 contra 370 ms) y el corte es el de 8 s.

| Qué se abre a la vez | La más lenta, antes | La más lenta, después | Cortadas a los 8 s |
|---|---|---|---|
| Un Resumen | 7,7 s | **1,5 s** | 0 → 0 de 34 |
| Dos Resúmenes | 8 s (cortada) | **2,5 s** | 9 de 74 → 0 de 68 |
| La página de Balance, sin su comprobación | 8 s (cortada) | **2,9 s** | 6 → 0 de 20 |
| Un Resumen y Balance, sin su comprobación | 8 s (cortada) | 4,2 s | 8 → 0 de 54 |
| Dos Resúmenes y Balance, sin su comprobación | 8 s (cortada) | 7,3 s | 17 de 92 → 0 de 88 |

(Dos vueltas de cada una; las cuentas suman las dos.) La meta era que ninguna pasara de 4 s. **Se cumple en las tres primeras y no en las dos últimas:**
ahí ya no se corta ninguna, pero 2 de 54 y 9 de 88 pasan de 4 s.

**Lo que queda, y no es de esta migración:** la comprobación de Balance (`fn_conciliacion_contable`) no termina en 8 s en producción ni pidiéndola sola.
La página la pide dos veces y, mientras corre, ocupa lo que las demás necesitan. Pregunta de quién es y cuánto costó cada movimiento, uno por uno.
Además, la página de Balance todavía arma el mismo diario del mes en cuatro consultas distintas. Van aparte, en el backlog.

## Cómo se probó

- **`pnpm pruebas:diario-del-mes-una-vez`** (39 de 39): 392 lecturas comparadas byte por byte con las funciones de `main`. Son cuatro cuentas (líder,
  integrante, terminal y una que no existe) y cinco configuraciones: la de siempre, con la foto de un mes vencida; el arranque a mitad de este mes, a
  mitad de un mes con foto, y mañana; y Finanzas empezando este mes, sin foto. Cuenta cuántas veces se arma el diario, y quince versiones rotas a propósito salen distintas: si no, la comparación no probaría nada.
- **Las 127 pruebas de Finanzas y su vecindad**, con la migración puesta en una base limpia y `main` al día: todas en verde.
- **La web:** cinco pruebas nuevas de `fallaDelGrupo`, vistas fallar antes de escribirla.

Muchas pruebas vuelven a pegar migraciones viejas que buscan un texto que ya cambió. `_deshacer_20261224171000.mjs` deshace esta antes y la vuelve a
poner después, solo si las demás capas ya están como en `main`.

## Pegarla en producción

1. Con las tiendas cerradas, las PARTES 1, 2 y 3, cada una por separado. La 1 no toma ninguna tabla; la 2 y la 3 crean un índice cada una.
2. La PARTE 1 se niega si alguna función ya no es la de `main`, y al final comprueba el md5 de las que deja.
3. Comparar Balance y Resumen antes y después, y mirar los cortes del día siguiente al abrir Finanzas.

**Hecho el 2026-12-24 a las 13:52.** Felipe pidió pegarla en ese momento, con cajas abiertas: la PARTE 1 no toma tablas y las otras dos crean un índice
cada una sobre tablas chicas (5 MB y 176 kB). Ningún error en los registros. Leídas por la cuenta del líder con corte al 23 de diciembre, las cuatro
lecturas dieron lo mismo byte por byte, y una sola a la vez tardan:

| Lectura | Antes | Después |
|---|---|---|
| Balance de cada sede | 2,3 s | 1,0 s |
| Cuadre con Ventas | 2,0 s | 0,5 s |
| Estado de resultados | 1,0 s | 0,5 s |
| Costo estimado | 0,5 s | 0,1 s |

**Volver atrás:** `node scripts/pruebas/_deshacer_20261224171000.mjs --imprimir` escribe el SQL que devuelve las diez funciones a su texto de antes.
