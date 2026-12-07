/**
 * Una escena «en el futuro» con el año contado desde hoy (#2112, `.claude/rules/pruebas.md`, «Pruebas sin fecha que caduca»).
 *
 * EL PROBLEMA. Hay suites que arman su escena en un mes lejano (septiembre de 2030, marzo de 2031) para que nada más caiga adentro y
 * las cifras calculadas a mano salgan exactas. Con el año fijo, eso vale hasta que el calendario llega a ese mes: la base del CI nace
 * ese día, lo que el seed siembra «hoy» cae dentro de la escena y las cifras cambian. Con el reloj adelantado (7-dic-2026),
 * `estado_resultados`, `cuadre_ventas_finanzas` y `perdidas` salían rojas de agosto a octubre de 2030 y en marzo de 2031.
 *
 * QUÉ PROMETE. El año de la escena es el de hoy más `adelante`, calculado por la base dentro de la transacción del caso, en la
 * variable de psql `anio_escena`. En 2026 da el mismo año de antes, así que las cifras a mano no cambian, y la escena queda siempre
 * igual de lejos de hoy. `fecha("09-10")` escribe un día de la escena; `hora("09-05 12:00")`, una hora de Lima (UTC−5 todo el año).
 * Para una escena de hoy o de ayer, la hermana es `_reloj_lima.mjs`.
 *
 * QUÉ ASUME. Que `anioEscena()` corrió antes en la misma sesión de psql. Dentro de un texto entre `$$` psql no reemplaza variables:
 * ahí va `format('…%L…', ${fecha(…)})`. Y que la escena no depende del día de la semana ni de que febrero tenga 28 días, porque el
 * año de la escena puede ser bisiesto: el último de febrero se escribe `(${fecha("03-01")} - 1)`.
 */

/** Guarda en `anio_escena` el año de hoy más `adelante`. Va dentro de la transacción del caso, antes de cualquier `fecha()` u `hora()`. */
export const anioEscena = (adelante) => `select extract(year from retail.fn_hoy_lima())::int + ${adelante} as anio_escena \\gset\n`;

/** Un día de la escena: `fecha("09-10")` es el 10-sep del año de la escena (un `date`). */
export const fecha = (mesDia) => `(:'anio_escena' || '-${mesDia}')::date`;

/** Una hora de Lima en la escena: `hora("09-05 12:00")` es el 5-sep a mediodía de Lima (un `timestamptz`). */
export const hora = (mesDiaHora) => `(:'anio_escena' || '-${mesDiaHora}-05')::timestamptz`;
