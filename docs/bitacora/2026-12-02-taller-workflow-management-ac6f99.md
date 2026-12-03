## 2026-12-02 (El Taller: el flujo de hoy y cómo ordenan producción y almacén los programas líderes)
Qué hice: medí el Taller en producción (solo lectura) y armé `docs/investigacion/2026-12-02-taller-produccion-y-almacen/`: el flujo actual (`00-flujo-actual.md`), tres frentes de investigación de afuera (control de órdenes, almacén y reparto a tiendas, venta mayorista) y el informe con 7 pasos de adopción.
Por qué así: lo de adentro de la orden (pasos, servicios, tela, costeo) ya estaba estudiado en octubre; lo nuevo era qué pasa DESPUÉS de «Pasar al stock», y ahí los datos mostraron el hueco: 139 prendas de 3 modelos nuevos quietas 27 días en el Taller, porque el motor solo repone lo que ya se vende.
Felipe se lleva: el sistema sabe fabricar y reponer, pero no hace la primera distribución de un modelo nuevo; para construirla faltan tres números suyos (qué sede recibe primero, cuántas por talla, cuánto se queda en el Taller).

## 2026-12-03 (El Taller, paso 1: «Guardar en el almacén del Taller»)
Qué hice: «Pasar al stock» pasó a llamarse «Guardar en el almacén del Taller» en el botón, la hoja, el chip, el tramo de la lista, los avisos y la guía; el botón sale también en el último paso de la ruta, donde se tocó «Terminé», y el aviso de orden quieta subió de 4 a 7 días. Lo vi en local a 1440 y 375 px: con los tres pasos de la OP-379 anotados, el botón sale en el último paso y en la cabecera, y la hoja se abrió y se cerró sin guardar.
Por qué así: la OP-6 quedó 15 días sin cerrar porque «stock» se leía como «mandar a una sede»; el aviso ya existía, el problema era la palabra. Una sola pieza (`GuardarEnElAlmacen`) sirve a la cabecera y al paso, y la base no se tocó.
Felipe se lleva: guardar deja las prendas en el Taller y no las manda a ninguna sede; repartirlas sigue siendo un traslado, y la propuesta de a qué sede va cada una es el paso 4.

## 2026-12-03 (El Taller, pasos 2 y 3: fecha propuesta, Ploteo y procesos repetidos)
Qué hice: «Fecha de entrega» llega llena con lo que tarda de verdad el Taller (9 días en producción); un Ploteo sin marcar ya no esconde «Guardar» del último paso y dice «Sin marcar»; dar de alta un proceso parecido a uno que existe pregunta antes («Ojal y botón» → «Ojales y botones»).
Por qué así: la mediana de las órdenes guardadas no se deja arrastrar por una olvidada; el Ploteo ya no frenaba en la base, solo en la pantalla; la OP-7 se corrige con quitar y agregar paso, que ya existen y dejan historia, sin migración.
Felipe se lleva: la fecha propuesta mide hasta guardar en el Taller, no hasta la tienda; y los ojales van después de coser, así que en la OP-7 se cambia «Ojal y botón» por «Ojales y botones» del catálogo.

## 2026-12-03 (El Taller: caos, modo oscuro y guías del PR #2090)
Qué hice: ataqué con `/chaos` las dos hojas que crean un proceso (17 ataques y 4 directos a la base, semilla 2090), pasé `tema:auditar` por las tres rutas y recorrí las guías de Órdenes, una orden y Proveedores.
Por qué así: crear un proceso escribe en la base, y la hoja de guardar cambió de nombre. El escenario del modo oscuro que buscaba «Pasar al stock» ya no abría nada y pasaba sin medir: ahora busca el botón nuevo, y se sumaron dos escenarios para «Existe también».
Felipe se lleva: ningún estado imposible y 0 hallazgos solo en oscuro, y las guías pasan enteras. Queda un error de este cambio: en «Otro proceso…», un proceso de la otra ruta o fuera de la hoja dice «ya está en la orden» y no es cierto (hallazgo #1 del caos).

## 2026-12-03 (El Taller: los arreglos del caos)
Qué hice: con el OK de Felipe arreglé cuatro hallazgos del caos (#1, #3, #5 y #6). Cada uno lleva su prueba, que falló antes, su commit y el mismo ataque vuelto a correr con la semilla 2090.
Por qué así: cada arreglo es lógica pura en `lib/` y una sola hoja (`salidaDelExistente`, `procesoRepetido`, `despuesDeParaOtro`, `nombreDeProcesoLimpio` sobre el `textoParaBase` de Compras), sin tocar la base.
Felipe se lleva: el botón del que ya existe dice la verdad; el proceso que da de alta otro líder se usa sin recargar; la guía señala «Va después de» cuando ese es el bloqueo; y un nulo pegado ya no muestra el error de Postgres. Quedan dos, que son de la base: el nombre sin letras (#2) y la numeración de la ruta (#4).

## 2026-12-03 (El Taller: al milímetro de una orden, y dos arreglos heredados)
Qué hice: pasé `/milimetro auditar` por la página de una orden y «Agregar un paso ▸ Otro proceso» después de los arreglos del caos. El cambio no dejó hallazgos. Con el OK de Felipe arreglé dos problemas que ya estaban en `main`: «Agregar el paso» se apagaba por lo que faltaba, y con el nombre vacío «Escribe el nombre del proceso.» salía dos veces.
Por qué así: la guía de esa hoja ya conocía cada falta (desde el caos #5), así que bastó quitar el `disabled` y dejar que `confirma={guia}` lleve al campo. Queda «Existe también», que no se arregla llenando un campo. El pie del nombre sale de una sola regla, que comparten las dos hojas que dan de alta un proceso.
Felipe se lleva: ahora el botón responde y dice qué falta en vez de quedar gris, y lo verifiqué en local sin guardar nada. Queda una repetición en la pieza compartida `<PieGuia conFrase>`: con el error ya a la vista bajo el campo, la frase del pie lo repite. Cambiarla toca a varios módulos y es decisión suya.
