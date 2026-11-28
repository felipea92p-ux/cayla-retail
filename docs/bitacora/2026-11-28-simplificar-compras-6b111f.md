## 2026-11-28 (Compras por bolsa: diagnóstico, maqueta aprobada y ADR-0721)
Qué hice: medí en producción por qué Recibir abre casi todo «sin aviso» (Compras registra días después y la mercadería llega antes), propuse tres caminos y Felipe eligió «cada bolsa lleva su número»; armé la maqueta (`docs/maquetas/compras-por-bolsa-2026-11/`) con el apunte en el celular, un fardo por tienda y Recibir casi igual sobre capturas reales, la pasé por dos pruebas ciegas y Felipe la aprobó.
Por qué así: la identidad de la bolsa se pierde en el fardo y cada prenda se escribía tres veces; con el número en la bolsa, Compras apunta lo mínimo al pagar, la tienda ve qué viene y sigue usando la pantalla que ya conoce.
Felipe se lleva: el ADR-0721 con todo lo decidido; falta construirlo en pasos (apunte y fardos, franja de bolsas, costo y cierre por bolsa), probarlo con una compradora y una colaboradora reales, y arrancar solo en TRU.

## 2026-11-28 (Compras por bolsa: paso 1 construido)
Qué hice: en cuatro commits, «Apuntar una bolsa» con su sticker y su guía, el reparto entre tiendas, «Mandar a la tienda» llevando las bolsas, y la fila del fardo en Recibir con sus bolsas y prendas; tres migraciones probadas en una base local propia (15 casos de base y las pruebas del repo en verde).
Por qué así: el papel y la plata no cambian, la hoja de mandar es la que la compradora ya conoce y la tienda cuenta el fardo como hoy cuenta uno sin aviso hasta que llegue la franja de bolsas.
Felipe se lleva: la rama lista para revisar; falta su OK para pegar las tres migraciones, `/milimetro` y `/chaos` antes del PR, y los pasos 2 y 3 del ADR-0721.

## 2026-11-28 (Compras por bolsa: al milímetro y caos)
Qué hice: medí «Apuntar una bolsa» a 1440 y 375, claro y oscuro, con el teclado y con movimiento (0 graves; arreglé la proximidad del tipo de papel a 375) y la ataqué con `/chaos` (semilla 721) en el navegador y en la base: 0 estados imposibles, doble clic, respuesta perdida y ráfagas en «Mandar» dejan una sola bolsa y un solo fardo.
Por qué así: lo grave de una compra mal guardada no se ve en la pantalla sino en la base (dos papeles, una bolsa en dos fardos), así que cada ataque terminó mirando las invariantes más cuatro propias de las bolsas.
Felipe se lleva: dos hallazgos que decide él: dos guardados en el mismo instante muestran el error crudo de Postgres, y una bolsa con prendas puede costar S/ 0 en el reparto.

## 2026-11-28 (Compras por bolsa: los dos hallazgos del caos)
Qué hice: con el OK de Felipe, `apuntar_bolsas` atrapa el choque de dos guardados en el mismo instante (responde la misma bolsa, «ya se guardó con otros datos» o «el sticker ya está en otra bolsa») y una bolsa ya no puede costar S/ 0 (pantalla, función y tabla); primero las pruebas que fallaban, después el arreglo, y otra vez el ataque con la semilla 721.
Por qué así: el choque solo se ve con dos conexiones que confirman, así que su prueba commitea y corre aparte en una base desechable; S/ 0 lo decidió Felipe porque la tienda recibiría prendas sin costo.
Felipe se lleva: el paso 1 sin hallazgos abiertos; falta su OK para pegar las tres migraciones, el PR y la prueba con personas reales.

## 2026-11-28 (Compras por bolsa: las tres migraciones en producción)
Qué hice: con el «Tú pégalas» de Felipe, pegué `20261128171000`, `172000` y `173000` en producción, parte por parte, cada una en su transacción, y comprobé las huellas de las funciones contra el archivo.
Por qué así: solo agregan (una tabla nueva, dos funciones nuevas y lecturas que suman campos), así que la web de hoy no las nota y la nueva puede publicarse encima; las huellas prueban que lo pegado es lo probado.
Felipe se lleva: la base lista para el PR; falta abrirlo, refrescar la foto del diccionario y probarlo con personas reales.
