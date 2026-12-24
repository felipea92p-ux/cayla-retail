# ADR-0770 · Cada función que una cuenta puede llamar pregunta si es del equipo, y una prueba lo vigila

- **Fecha:** 2026-12-23 · **Estado:** construido, y su única migración, `20261223220000`, **pegada en producción el 2026-12-23 por la
  noche**: 40 de 40 funciones como se probaron.
- **Pidió:** Felipe, a raíz de la revisión del rendimiento de la base: que ninguna función se olvide de preguntar quién llama, y que algo
  avise si una nueva lo olvida.
- **Sigue a:** `20261015221000` y `20261015222000` (tener sesión no es ser del equipo), ADR-0162 (terminales), ADR-0622 (candado por md5) y
  ADR-0657 (las lecturas anchas son funciones).

## El problema

Retail y Dynamic comparten el proyecto de Supabase, y por eso las cuentas. Una función `security definer` corre como el dueño de la base: las
reglas de fila no la alcanzan. La pregunta «¿esta cuenta es del equipo?» tiene que estar escrita en cada una (hoy, unas 1.150). Hasta aquí
dependía de que cada quien se acordara, y nada avisaba.

## Qué decidí

1. **Medir llamando, no leyendo.** Cada función se llama de verdad como el líder y como cuatro cuentas sin acceso: solo Dynamic, alta
   pendiente, cesada y sin persona. Leer el texto no alcanza: una función puede preguntar y no obedecer, o tener la pregunta más adentro.
2. **Una sola puerta:** `retail.fn_tiene_acceso_retail()`, la misma de la ficha de la prenda, una vez por llamada. Al leer, sin acceso no sale
   ninguna fila; al guardar, `42501`.
3. **Lo que también corre sin persona sigue igual sin sesión** (la tienda web, la semilla, un disparador en una migración, el barrido que
   emite las notas de crédito): `auth.uid() is null or …`.
4. **A las piezas internas se les quita el permiso, no se les pone la puerta.** «¿Es líder?», «¿está de turno?», «¿el mes está cerrado?» son
   respuestas con las que otra regla frena: un «no» que en realidad quiere decir «no te contesto» la abriría.
5. **Lo público se declara con su motivo:** los vocabularios, el IGV, la página del club, las ofertas de hoy, «quién soy». La lista vive en la
   prueba, y una que ya no hace falta sale roja.
6. **La prueba** (`pnpm pruebas:puerta-de-cada-funcion`) arma su propia base y su propia escena, y trae su control: cuatro funciones abiertas a
   propósito que tienen que salir rojas y una con puerta que tiene que salir verde. **Desde el 2026-12-24 (ADR-0775)** mira también las subidas de
   archivos, que no pasan por una función.

## Qué descarté

- **Revisar el texto con una expresión.** No ve la puerta que está un nivel más adentro ni la que se pregunta y no se usa.
- **Cerrar el esquema entero a quien no es del equipo.** Es un interruptor de PostgREST que también frenaría la página del club, la foto de
  perfil y el «quién soy» con que la web decide a dónde mandarte.
- **Poner la puerta en `fn_intento_con_huella`.** La pasa cada venta, y al que vuelve con el mismo identificador al azar y el mismo contenido
  solo se le repite su propia respuesta.

## Cómo se comprobó

- **Con acceso no cambia nada:** las 1.158 funciones llamadas como el líder, una integrante y una terminal, antes y después (5.285 respuestas
  comparadas). Solo cambian las 9 piezas internas, que ya no se pueden llamar desde fuera.
- **Costo:** unas 50 millonésimas de segundo por llamada. Donde se llama fila por fila, unos 43 ms por cada mil (11 ms con la identidad de
  `20261223002000`).
- **El barrido de las notas de crédito** emite igual con la llave del servidor (`cambio_con_comprobantes.mjs`, caso 26).
- **La prueba da lo mismo** en las seis tandas del CI con su orden, sobre bases que ya usaron las demás pruebas, y con la fecha del
  servidor ya en mañana (cada noche, en UTC).
- **La vuelta atrás** (`node scripts/pruebas/puerta_de_cada_funcion.mjs --volver-atras`) deja los mismos cuerpos y permisos de antes, y la
  migración se puede pegar otra vez.

## Se rompe si

- una migración posterior reescribe una de estas funciones copiando un archivo anterior: pierde la puerta (la prueba sale roja);
- alguien le quita el «sin sesión» a una que también corre sin persona: el barrido deja de emitir notas o la tienda web se queda sin precios
  (`tienda_catalogo_version.mjs` y el caso 26 lo ven);
- una pantalla empieza a llamar directo a una pieza interna: recibe «permission denied». Se le da una función propia, con la puerta.
