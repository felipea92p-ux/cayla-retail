# ADR-0729 — Ganancias y pérdidas dice lo que paga tu saldo a favor de IGV, debajo del resultado del contador

- Estado: construido en la rama `claude/igv-favor-estado-resultados-7ae151`, sin migración. Decisión de Felipe, 2026-11-30.
- Completa: ADR-0624 (la regla pareja del IGV), que se queda. Relacionados: ADR-0620 (el saldo a favor en el Balance), ADR-0433 (el costo de la carga inicial trae IGV).
- Código: `apps/web/lib/saldo-favor-ganancias-reglas.ts` (+ su prueba), `lib/estados-ganancias.ts` (`filasDelSaldo`, `notaDelSaldo`), `lib/impuestos.ts` (`getMesIgv`),
  `app/(app)/finanzas/reportes/page.tsx`.

## El problema primero

Noviembre (al 30) decía «Vas perdiendo −S/ 29,573.06». Esa cifra resta los S/ 19,724.80 de IGV de las ventas, porque el IGV es de SUNAT (ADR-0624). Pero CAYLA tiene saldo a favor
(S/ 41,878 al 1-nov, ADR-0620): ese IGV no sale de la caja, SUNAT lo descuenta del saldo. Felipe lo marcó como error «en más de una ocasión». La pantalla tenía razón en el libro y no
decía lo que pasa en la plata.

Medido en producción el 2026-11-30 (solo lectura), para separar lo que es IGV de lo que no:

- Los gastos de noviembre traen S/ 72.17 de IGV en S/ 30,448: no hay IGV escondido en los gastos.
- La mercadería de noviembre (S/ 72,896 de costo en 2,794 unidades): S/ 24,497 son prendas de la carga inicial, que traen IGV en el costo si se compraron con factura (ADR-0433);
  S/ 10,002 mezclan carga inicial y recepción. Lo recibido en el sistema es casi todo nota de venta o sin comprobante (S/ 42,291 en papeles sin factura contra S/ 19,071 con factura): ese costo no
  tiene IGV que recuperar. Lo que puede sobrar de IGV en la mercadería es, como mucho, unos S/ 4,000–5,000 y espera las facturas del contador (entrega 2 de ADR-0624).

## DECIDÍ

**Dos líneas: libro y caja (Felipe, entre tres opciones).** El resultado del contador no cambia. Debajo van:

```
Perdiste                          −S/ 29,573.06   (el libro)
Lo paga tu saldo a favor           S/ 19,724.80
En la caja, faltó                 −S/  9,848.26
```

- **Lo que paga el saldo** es cuánto bajó el saldo a favor en el mes (`saldo_anterior − saldo_a_favor` de `fn_impuestos_panel`), la misma cifra que Impuestos ya dice
  («tu saldo a favor bajó S/ X»), y nunca más que el IGV de la fila «IGV de tus ventas». Si el saldo se acaba a mitad de mes, paga solo lo que quedaba.
- **Solo CAYLA entera y un mes.** El saldo es de la empresa: no se reparte entre sedes. Solo la columna de ahora: las de antes llevan «—», porque no se leyeron de Impuestos.
- **La cifra grande sigue siendo la del contador**; la nota de la derecha empieza con «Tu saldo a favor paga S/ 19,724.80 de ese IGV: en la caja, faltan S/ 9,848.26.»
- Abrir la fila dice cuánto queda a favor y que, cuando se acabe, ese IGV se paga en efectivo, con el enlace a Impuestos.
- Pide el módulo Impuestos (`fn_impuestos_panel`): sin él, o si la base no responde, las dos filas no se dibujan y la pantalla queda como antes.

## DESCARTÉ

- **Una sola cifra sin restar el IGV** (volver a ADR-0620): el número grande diría −9,848, pero cuando se acabe el saldo (~enero) el resultado caería unos S/ 20,000 sin que cambie
  el negocio, no cuadraría con el contador ni con la renta, y contaría el saldo dos veces en Patrimonio (ya subió el capital en el arranque).
- **Dejarlo como estaba:** la pantalla seguía diciendo que pierdes 29 mil cuando la caja ve 10 mil.
- **Corregir ahora el costo de la carga inicial:** es la otra mitad del IGV, pero no se sabe qué prendas se compraron con factura; sin el documento del contador sería inventar.

## SE ROMPE SI

- **Impuestos y el Diario cuentan IGV distinto** (comprobantes contra la 4011): el tope «nunca más que el IGV de tus ventas» evita que la caja muestre más de lo que se vendió,
  pero unos soles de diferencia pueden quedar.
- **Se mira el mes en curso con compras con factura:** el saldo baja menos que el IGV de las ventas (las compras lo suben), y la línea dice lo que bajó, no el IGV entero. Es lo
  correcto para la caja: el IGV de esas compras sí salió de la plata, al proveedor.
- **Se acaba el saldo:** las filas desaparecen solas y el resultado del libro pasa a ser también el de la caja.

## Actualización 2026-12-01: la cifra grande es la de la caja (Felipe)

Al ver noviembre publicado, Felipe: «ese 29,601 me sigue haciendo ruido y me dice que somos un fracaso». Se pasó a la opción que antes quedó segunda para la cifra grande:

- **La cifra grande, la frase, el chip y la línea de meses dicen la caja** (resultado + lo que pagó el saldo a favor), solo con todas las sedes y un mes. La frase empieza con «En la caja, …».
- **La del contador va en la nota:** «Para el contador perdiste S/ 29,601.31: tu saldo a favor paga S/ 17,017.21 de IGV.» La tabla no cambia: «Perdiste» (libro), «Lo paga tu saldo a favor», «En la caja».
- **El chip compara caja contra caja:** el mes de antes suma lo que pagó su saldo, del historial de Impuestos (`saldoDelMes`, tope en el IGV de sus comprobantes). En el mes en curso no hay chip: lo de antes es «a esta fecha» y lo de Impuestos es del mes entero.
- **La línea de meses** suma a cada mes lo que pagó su saldo, con la misma lectura (`getIgvDeLosMeses`, con `cache`).

SE ROMPE SI: se acaba el saldo a favor. La cifra grande baja de golpe (unos S/ 17–20 mil al mes) sin que cambie el negocio. La frase lo dice porque empieza con «En la caja», y la nota deja de nombrar al contador.

**El saldo de partida:** el PDT 621 de octubre (presentado el 13-nov) dice casilla 184 = **S/ 49,421** a favor (IGV de ventas 20,214, crédito de compras 7,600). El arranque del ERP tenía 41,878, porque en octubre solo veía S/ 59 de crédito. Lo que pagó el saldo en noviembre no cambia (alcanza de sobra); lo que **queda** sí. Corregirlo es cargar la casilla 184 en Configuración ▸ Impuestos, como Felipe decidió el 2-nov.
