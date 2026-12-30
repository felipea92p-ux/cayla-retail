# ADR-0777 · La comprobación del Balance termina a tiempo

- **Fecha:** 2026-12-24 · **Estado:** lista para pegar, **no está en producción**: `20261224194000_la_comprobacion_del_balance_a_tiempo.sql`. La web cambia
  en dos lecturas y funciona igual antes y después de pegarla.
- **Pidió:** Felipe, al cerrar la revisión de rendimiento de la base: «arregla todo lo que no se contempló». La comprobación quedó anotada en ADR-0774 como
  lo que faltaba.
- **Sigue a:** ADR-0195 F7 (el Balance y su comprobación), ADR-0619 (el Balance que no cuadra se dice en una línea), ADR-0761 (Finanzas bajo el tope),
  ADR-0769 (el libro del dinero, una vez), ADR-0774 (el diario del mes, una vez), ADR-0622 (candado md5).

## El problema

Al pie del Balance hay una **comprobación**: cada cuenta del diario contra lo que dice el sistema por otro camino. La caja contra cada cajón, la mercadería
contra el stock por su costo, lo que se debe contra las facturas. La hace `fn_conciliacion_contable`, y la API corta a los 8 segundos.

En producción no terminaba ni sola. La página decía «no se pudo leer la comprobación», así que **nadie sabía si el Balance cuadraba**. Y mientras corría
ocupaba uno de los dos núcleos de la base, los mismos con los que venden las tiendas.

La causa era una sola, repetida: **preguntar fila por fila**.

- Por cada línea de factura recorría todas las entradas de mercadería, para saber cuánto de esa línea ya llegó.
- Por cada movimiento preguntaba de quién era la prenda, cuánto costaba ese día y con qué factura entró. También por las ventas y los traslados, que
  ninguna causa mira y son la mayoría.
- Armaba el libro del dinero tres veces, y leía dos veces los activos y el IGV de las compras.

La página, además, pedía a la vez la comprobación de hoy y las de los dos cierres anteriores. Y pedía el estado de resultados del mes, que son dos consultas
que arman el diario entero, solo para saber si había sueldos sin provisionar.

## Decisión

**DECIDÍ**

- **Preguntar por conjunto.** Son siete funciones, con la misma cuenta. Medido en local, una detrás de otra, en una base del tamaño de producción
  (procesador, en ms):

  | Pieza | Antes | Después |
  |---|---|---|
  | Lo facturado que no llegó (`fn_bal_por_recibir`) | 2.279 | 4 |
  | Por qué difiere la mercadería (`fn_bal_causas_mercaderia`) | 1.626 | 78 |
  | La mercadería a una fecha pasada (`fn_bal_stock_lineas`) | 535 | 62 |
  | El otro camino entero, hoy (usa las de arriba) | 2.511 | 59 |
  | El diario desde el arranque (no se toca) | 238 | 258 |
  | **La comprobación de hoy** | **4.822** | **517** |
  | La del cierre de noviembre | 3.595 | 255 |

- **El libro del dinero, una vez.** Con las piezas de ADR-0769: el cuerpo de `fn_bal_dinero`, `fn_bal_causas_dinero` y `fn_bal_otro_camino` vive ahora en su
  `…_de`, interna, que recibe el libro ya armado.
- **No buscar causas de lo que cuadra.** Si la mercadería cuadra, nadie muestra sus causas: ya no se calculan.
- **La página espera a la comprobación de hoy antes de pedir los cierres de antes**, que solo sirven para comparar. Y si no hay Balance que dibujar, no los
  pide.
- **La página ya no pide el estado de resultados del mes.** El aviso «Sin sueldos provisionados» sale de la provisión, que ya estaba leída, y si la cuenta ve
  la planilla lo dice lo de cada tienda. De 14 consultas de Finanzas por apertura quedan 12.

**DESCARTÉ**

- **Subir el corte de 8 s.** La consulta seguiría ocupando un núcleo y las demás esperarían más.
- **Guardar el resultado de la comprobación.** Diría «cuadra» de un momento que ya pasó, justo en la pantalla que existe para saberlo.
- **Pegar las funciones enteras.** Son unas 450 líneas que no cambian. Van con reemplazos anclados y un candado md5 antes y después.
- **Una sola lectura de Balance por partes, como la del Resumen (ADR-0661).** Dejaría el diario del mes en una consulta. Con esto quedan tres: la
  comprobación, el Balance y lo de cada tienda. Pide partir otras dos funciones y un respaldo en la web: es otra obra, medida en el backlog de esta rama.

**SE ROMPE SI**

- Alguien cambia la regla del costo (`fn_costo_en_al`, `fn_costo_variante_al`) o la del dueño (`fn_dueno_del_movimiento`) y no la cambia también en estas
  consultas, que la llevan escrita adentro. Llamarlas fila por fila era lo caro. La prueba las compara con las de verdad y se pone roja.
- Una causa nueva de mercadería necesita las salidas por venta, cambio, traslado o producción revertida: `fn_bal_causas_mercaderia` ya no las lee. Hay un
  caso para eso.
- Una migración posterior parcha el cuerpo de `fn_bal_dinero`, `fn_bal_causas_dinero` o `fn_bal_otro_camino`: desde aquí se ancla en su `…_de`.

## Qué se logró y qué no

**La meta se cumple:** menos de 2 s sola, y ningún corte al abrir Balance, ni con un Resumen a la vez.

- **Sola, en producción: 1,4 s** (entre 1,3 y 1,5 en nueve vueltas). Es un cálculo, porque la función todavía no está ahí: el tiempo local, llevado a
  producción con lo que tarda el mismo diario en cada lado. Lo respalda lo que sí se midió allá, en solo lectura: el diario desde el arranque, 683 ms, y las
  tres consultas nuevas, 87, 52 y 3 ms.
- **Al abrir la página.** Con 2 núcleos, las mismas consultas en el mismo orden que la web, los tiempos llevados a producción y el corte de 8 s:

  | Qué se abre a la vez | La comprobación, antes | Después | Consultas cortadas |
  |---|---|---|---|
  | Balance | cortada, 10 de 10 veces | **2,0 s** (la peor, 2,4) | 53 de 150 → 0 de 192 |
  | Balance y un Resumen | cortada, 10 de 10 | **4,6 s** (la peor, 5,3); hasta 6,6 con la máquina cargada | 73 de 310 → 0 de 580 |
  | Balance y dos Resúmenes | cortada, 10 de 10 | todavía se corta, 9 de 10 | 106 de 468 → 53 de 452 |

- **Las dos mitades hacen falta.** Con la función nueva y la página de antes, Balance solo tarda 4,0 s, y con un Resumen al lado se cortó 2 de 6 veces.
- **Con dos Resúmenes a la vez no alcanza.** Son unas 45 consultas para dos núcleos. Se cortan la mitad que antes, pero la comprobación es casi siempre una
  de ellas. La página lo dice, como hoy, y nunca pone un cero en su lugar.
- **Con más volumen.** En una base con 142.950 ventas (unos seis años al ritmo de hoy) la comprobación pasa de 11,3 a 2,1 s de procesador en local, que en
  producción serían unos 5,4 s sola. Ahí volvería a estar cerca del corte: lo que crece es el diario del mes en curso, que se arma desde cero.

## Cómo se probó

- **`pnpm pruebas:comprobacion-de-balance-a-tiempo`** (41 de 41): 37 comparaciones byte por byte con las funciones de `main`. Cubren hoy, cierre de mes,
  mitad de mes y antes del arranque, con un descuadre sembrado en cada cuenta y con las cuatro clases de cuenta. Las causas de la mercadería se comparan día
  por día. También cuenta que el libro del dinero se arme una vez. Veinte versiones rotas a propósito salen distintas: si no, la comparación no probaría nada.
- **Con otras semillas y otros días:** veinte variantes de la escena, todas iguales.
- **Las 121 pruebas de Finanzas y su vecindad** en bases como las del CI. Cuatro nombraban un texto que cambió de lugar y se pusieron al día. Las que vuelven
  a pegar migraciones viejas deshacen esta antes y la vuelven a poner después (`_deshacer_20261224194000.mjs`).
- **La página de antes contra la nueva, en el navegador:** 57 vistas con el texto completo, líder, integrante y terminal, en hoy, dos cierres, antes del
  arranque y cada tienda. Todas iguales. Si se cae el estado de resultados, la nueva sí dice los sueldos sin provisionar, que antes se callaba.

## Una imprecisión que ya estaba y no se tocó

Unas pocas recepciones tienen dos líneas de factura con costos distintos. Para explicar una diferencia de mercadería, `fn_bal_causas_mercaderia` toma una
de las dos, sin orden. No mueve el Balance ni dice si cuadra: solo el monto de una explicación («Mercadería recibida antes de la fecha de su factura»), y
solo en un corte anterior a esas facturas. Hoy no cambia nada en los cortes de hoy ni del cierre de noviembre. Lo decide Felipe.

## Pegarla en producción

1. Con las tiendas cerradas, porque el paso siguiente corre la comprobación vieja, que ocupa un núcleo. (La caja del Taller puede figurar abierta: no cuenta.)
2. Correr `supabase/migrations/verificar-20261224194000-cifras.sql` y guardar la respuesta. Solo lee.
3. Pegar la migración: una sola parte, que no toma ninguna tabla. Se niega si alguna función ya no es la de `main`.
4. Correr `supabase/migrations/verificar-20261224194000.sql`: seis filas, todas en «ok».
5. Volver a correr la del paso 2: tiene que dar lo mismo, huella por huella, en los cierres de octubre y noviembre.

**Volver atrás:** `node scripts/pruebas/_deshacer_20261224194000.mjs --imprimir` escribe el SQL que devuelve las siete funciones a su texto de antes.
