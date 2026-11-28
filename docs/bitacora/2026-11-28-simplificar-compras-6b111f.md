## 2026-11-28 (Compras por bolsa: diagnóstico, maqueta aprobada y ADR-0721)
Qué hice: medí en producción por qué Recibir abre casi todo «sin aviso» (Compras registra días después y la mercadería llega antes), propuse tres caminos y Felipe eligió «cada bolsa lleva su número»; armé la maqueta (`docs/maquetas/compras-por-bolsa-2026-11/`) con el apunte en el celular, un fardo por tienda y Recibir casi igual sobre capturas reales, la pasé por dos pruebas ciegas y Felipe la aprobó.
Por qué así: la identidad de la bolsa se pierde en el fardo y cada prenda se escribía tres veces; con el número en la bolsa, Compras apunta lo mínimo al pagar, la tienda ve qué viene y sigue usando la pantalla que ya conoce.
Felipe se lleva: el ADR-0721 con todo lo decidido; falta construirlo en pasos (apunte y fardos, franja de bolsas, costo y cierre por bolsa), probarlo con una compradora y una colaboradora reales, y arrancar solo en TRU.

## 2026-11-28 (Compras por bolsa: paso 1 construido)
Qué hice: en cuatro commits, «Apuntar una bolsa» con su sticker y su guía, el reparto entre tiendas, «Mandar a la tienda» llevando las bolsas, y la fila del fardo en Recibir con sus bolsas y prendas; tres migraciones probadas en una base local propia (15 casos de base y las pruebas del repo en verde).
Por qué así: el papel y la plata no cambian, la hoja de mandar es la que la compradora ya conoce y la tienda cuenta el fardo como hoy cuenta uno sin aviso hasta que llegue la franja de bolsas.
Felipe se lleva: la rama lista para revisar; falta su OK para pegar las tres migraciones, `/milimetro` y `/chaos` antes del PR, y los pasos 2 y 3 del ADR-0721.
