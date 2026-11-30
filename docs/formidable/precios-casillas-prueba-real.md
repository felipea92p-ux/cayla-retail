# Prueba con una colaboradora real — «¿Qué tiene esta prenda?» (versión A, PR #2073)

**Quién:** Fernanda · **Cuándo:** 2026-11-30 · **Observa:** Felipe · **Dura:** unos 10 minutos.
**Dónde:** el ERP **local** de Felipe (datos inventados, nada llega a producción). Esta versión todavía no está publicada, y la regla de la
prueba ciega es no probar nunca en producción (`.claude/skills/formidable/referencia/prueba-ciega.md`).

Es la «pasada 2» de `/formidable`: se mira lo que Fernanda **hace**, no lo que opina. Quien observa **no ayuda ni explica**, aunque se trabe.
Si pregunta «¿qué es esto?», esa pregunta es el hallazgo: se anota y se le dice «haz lo que harías si yo no estuviera».

## Antes de que llegue (5 min, Felipe)

1. Pídele a Claude «abre el local para la prueba de Fernanda»: levanta el ERP con la rama del PR y deja abierta la pantalla de inicio.
   (La base local de prueba es la de e2e; si no responde, Claude la revisa antes.)
2. Entra con la cuenta de prueba (`felipe@cayla.local`) y deja la sede **Tienda Trujillo**.
3. Ten a mano un cronómetro y esta hoja. No le muestres esta hoja a Fernanda.

## Lo que le dices (solo esto, en voz alta)

> «Estoy probando una parte nueva del sistema. No te estoy evaluando a ti: si algo no se entiende, es culpa del sistema. Hazlo como lo harías
> sola, en voz alta: dime qué piensas mientras lo haces. Yo no te voy a ayudar, solo anoto.»

## Las tareas (léeselas una por una, tal cual)

**Tarea 1.** «Llegó una chompa de alpaca, lisa, de la marca CAYLA. Ninguna tienda de Trujillo la tiene y te la piden mucho por Instagram. Te
costó S/ 45. Regístrala en el sistema y decide a cuánto la vas a vender.»

> Lo que se mira: ¿llega a Catálogo ▸ Productos ▸ Nuevo producto? En el paso del precio, ¿marca «Nadie la tiene» y «En tendencia» por su cuenta?
> ¿Ve que la tela ya vino marcada? ¿Usa el «Precio sugerido»? (No hace falta que la cree: si llega a decidir el precio, basta.)

**Tarea 2.** «Antes de decidir: ¿por qué el sistema te sugiere ese precio? ¿Cuánto sube por cada cosa que tiene la chompa?»

> Lo que se mira: ¿abre algún «?» de las casillas, o pasa el mouse por encima? ¿Encuentra los soles («En esta prenda suma S/ …»)?

**Tarea 3.** «Ahora busca la Casaca Ximena. Tiene un forro muy bueno y botones de metal. ¿Qué harías para que el sistema lo tome en cuenta, y
cuánto te sugiere venderla después?»

> Lo que se mira: ¿llega a Editar producto? ¿Encuentra «¿Qué tiene esta prenda?» y marca «Acabado y confección»? ¿Lee la línea «Objetivo /
> Sugerido» y ve que cambia? ¿Abre el «?» del sugerido? (Marcar una casilla aquí se guarda al momento, pero es la base de prueba.)

## Al terminar (3 preguntas, sin ayudar a contestar)

1. «¿Qué crees que significa el "+3 %" al lado de cada casilla?» (Lo correcto: sube lo que te queda de ganancia; **no** es «3 % más de precio».)
2. «¿Qué es el "Sugerido"? ¿Lo tienes que usar?» (Lo correcto: el precio que propone el sistema; es una sugerencia, decide ella.)
3. «¿Para qué sirven los dibujitos al lado de cada casilla?» (Solo anota lo que diga.)

## Hoja de anotación

| Medida | Tarea 1 | Tarea 2 | Tarea 3 |
|---|---|---|---|
| ¿La terminó sin pedir ayuda? (sí / no) | | | |
| Tiempo (min) | | | |
| ¿Retrocedió o se perdió? ¿Dónde? | | | |
| Dudas (en qué palabra o en qué parte) | | | |
| Palabras que no entendió | | | |
| Tocó algo que no quería | | | |

| Pregunta final | Lo que contestó | ¿Lo entendió? |
|---|---|---|
| «+3 %» | | |
| «Sugerido» | | |
| Los dibujitos | | |

## Después

Dale esta hoja llena a Claude («aquí está la prueba de Fernanda»): la pasa al informe de `/formidable`, propone los 3 cambios que más ayuden y espera
tu OK antes de tocar nada. Lo que se toque del precio (los +3 %, los pesos por casilla) sigue siendo decisión tuya.
