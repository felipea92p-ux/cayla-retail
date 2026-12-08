## 2026-12-07 (Recibir ▸ «Llegó sin aviso», con las 10 observaciones de Felipe)
Qué hice: Felipe recorrió Recibir en local, dictó 10 observaciones (`docs/backlog/2026-12-07-modulo-recibir-mercaderia-c0e6df.md`) y eligió seis caras en la maqueta (`docs/maquetas/recibir-sin-aviso-2026-12/`), y se construyeron. En «Fotos y colores» (1B) queda la carta de colores de siempre, y si no hay fotos, solo la carta. «Agregar talla o color» (1b A) se abre debajo, en la misma hoja. En la fila hay un solo botón, «Crear o asociar» (2A). «¿Esta prenda ya existe?» (3A) es una galería con tu foto junto al buscador, sin autocompletar el nombre que se anotó al contar. «Precio» (4A) quedó en dos cajas con el sugerido y la IA, sin el margen ni la nota de la web. «Llevar al stock» (5A) es una ficha con la foto, el costo y el precio a la vista y un «Cambiar» chico. Además, el costo que se escribe al crear llega a «Llevar al stock», la foto del conteo pasa a la prenda y quien recibe puede pasarla por la IA. Lo que ya entró al stock tiene su botón de etiquetas, y en Etiquetas de precio se puede sumar un rótulo por modelo, con un interruptor que arranca apagado y se recuerda. «Llegó sin aviso» quedó con el texto mínimo.
Por qué así: el costo se perdía. Viajaba en memoria al cierre del envío y no a «Llevar al stock», así que la prenda entraba con costo 0 sin que nadie lo notara. Ahora cada dato se escribe una vez, y en lo que sigue solo se ve, con «Cambiar» si hace falta. Buscar por el nombre anotado escondía la prenda que ya existía y terminaba en prendas repetidas. «Fotos y colores» es la misma pieza en Recibir y en Nuevo producto, como pidió Felipe.
Felipe se lleva: para probarlo, `http://localhost:3010/recibir/envio/99e830fd-7fa3-4f8a-afd2-3ce2a7b1fa9d`. Tiene límites. El costo que se ve escrito vive en el aparato, no en la base. La foto del conteo se pierde si se recarga la página. En local la IA no se ve, porque no hay `OPENAI_API_KEY`. Guardar fotos sigue pidiendo Productos o Atributos: abrirlo a quien solo recibe cambia la política de la base en producción y queda para su decisión.

## 2026-12-07 (Recibir ▸ «Llegó sin aviso»: /milimetro, /formidable, /chaos y la guía)
Qué hice: pasé las hojas de «Llegó sin aviso» por `/milimetro`, `/formidable` (con una prueba ciega), `/chaos`, `tema:auditar` y `/guia`, y arreglé lo que ya manda una regla del repo. «¿Llegó algo sin aviso?» tiene «Cancelar» y «Empezar a contar» a la derecha. «Todo listo» se fue de esa hoja y de «Llevar al stock». En «Llevar al stock», la prenda sin foto sale sobre su color y no sobre arena. La flecha «Volver» de «Crear la prenda» ya no se estira en el celular. «Todavía ninguno» sube a 14 px y, con una sola prenda, «Reparte las 1» y otras tres frases hablan en singular. El paso «¿Llegó algo sin aviso?» de la guía se saltaba sin avisar (también en main) porque su ancla quedaba en una caja vacía; ahora está en el botón. `tema:auditar` no encontró nada que falle solo en oscuro. Todo se verificó con Playwright a 1440 en claro y en oscuro y a 375, y la base local quedó igual a la foto `chaos-origen`.
Por qué así: lo que una regla del repo ya decidió se hace sin esperar. Lo que cambia cómo se ve algo que Felipe no ha mirado, o toca dinero, espera su OK. Por eso siguen abiertos los 3 cambios de Formidable, F3 y F4 (piezas que comparte Nuevo producto) y los 24 textos en café de `recibir-mesa.css`, que oscurecen el texto de todo Recibir.
Felipe se lleva: en `/chaos` (semilla 1207) resistieron 27 de 29 ataques, sin ningún estado imposible. El único que toca dinero es el #1: el costo escrito al crear la prenda se pierde sin aviso si no es un número con punto («-5», «S/ 25», «1,299.50»). Lo decide él, igual que guardar ese costo en la base y no en el aparato. Los informes: `docs/milimetro/auditorias/2026-12-07-recibir-sin-aviso.md`, `docs/formidable/recibir-sin-aviso.md` y, solo en local, `.chaos/informes/recibir-sin-aviso-2026-12-07.md`.

## 2026-12-07 (Recibir ▸ «Llegó sin aviso»: la ronda de arreglos, del 1 al 17)
Qué hice: arreglé todo lo que Felipe anotó, empezando por dinero y stock. El costo escrito al crear la prenda va al envío en la base
(`anotar_costo_al_recibir`). Las fotos de la prenda que llega las guarda quien recibe, sin revisión (`anotar_fotos_al_recibir`); las dos
migraciones esperan su OK para producción (ADR-0737). Contar espera «Siguiente» en «¿Cuántas llegaron?», y la flecha vuelve en todos los pasos.
La foto que se toma al contar se ve en grande arriba de «Cómo es», se cambia y se le quita el fondo ahí, la IA se paga una vez por foto, queda en
el aparato hasta crear la prenda y sigue a la prenda creada en la lista. «Ya en stock» trae la foto de cada prenda. En la pantalla, el foco abre en
el primer campo; la galería guarda el lugar de cuatro tarjetas y «Crear como nueva» espera a que se vean las que ya existen. Lo creado en este
envío ya no dice «Re stock», y lo que ya estaba dice «Reposición». El aviso del proveedor quedó en una línea con «?». «+ acompañante» pasó a
«+ Mezclar con…», también en Nuevo producto. Arreglé el título que se cortaba (F3) y el buscador de colores (F4). Los 24 textos en café de
Contar pasaron a `--color-secundario` y el pie de «Ya en stock» y de todas las tablas, a 14 px. Los «·» elegidos pasaron a frase o paréntesis,
también en el pie de la guía de foco.
Por qué así: el costo y las fotos vivían en el navegador, y una prenda entraba sin costo o sin foto según en qué aparato se siguiera. La base es la
única que todos ven. Las dos funciones solo suman y solo a lo que se recibe: abrir la política de `producto_fotos` habría dejado tocar las fotos de
cualquier prenda. La foto contada se perdía por la llave de la fila, que pasaba del nombre a la prenda al crearla. Por esa misma causa, «Tallas y
colores» no se abría solo después de crear.
Felipe se lleva: todo se probó en local con Playwright y la IA simulada, sin pagar pedidos: la prenda se creó con su foto sin fondo como principal y
el costo quedó en el envío. Pasan las pruebas de base (11/11 y 11/11), las 169 702 de la web, los tipos y Knip. La auditoría al milímetro de la
pieza nueva dio 0 hallazgos (`docs/milimetro/auditorias/2026-12-07-foto-de-la-prenda-al-crear.md`), y la guía del envío recorre bien a 1440 y a
375 en oscuro. Falta su OK para pegar las dos migraciones en producción.

## 2026-12-08 (Recibir ▸ las dos migraciones de ADR-0737, en producción)
Qué hice: con el OK de Felipe pegué en producción `20261207224000` (el costo de la prenda que llega, en el envío) y `20261207225000` (las fotos que guarda
quien recibe), por el conector de Supabase, con el texto entero de cada archivo. Antes comprobé, solo leyendo, que estaban las funciones de apoyo y
las 14 columnas que usan. Después verifiqué que las tres funciones nuevas tienen el mismo md5 que en local, los mismos permisos (`authenticated` sí,
`anon` no) y corren como su dueña. Refresqué el diccionario por diferencia: 9 grupos cambiaron, 3 míos y 6 de otras ramas ya pegadas. Las 2383 huellas
coinciden.
Por qué así: el refresco por diferencia normal pide mandar las 2381 huellas locales (107 KB). Comparé por tandas (grupo y primera letra) y bajé al detalle
solo de las 4 tandas distintas. El paso final de `datos:refrescar` vuelve a calcular todas las huellas y las compara, así que un grupo olvidado no habría
pasado.
Felipe se lleva: las funciones ya están en producción, pero la web que las usa sigue en esta rama, sin commit. Hasta que se publique, producción hace lo de
antes: el costo queda en el aparato y las fotos solo las guarda quien edita el catálogo.
