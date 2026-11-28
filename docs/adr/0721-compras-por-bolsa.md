# ADR-0721 — Compras por bolsa: cada bolsa lleva su número, Compras la apunta al pagar y la tienda la recibe casi igual que hoy

- **Fecha:** 2026-11-28 · **Estado:** ACEPTADO por Felipe el 2026-11-28 (aprobó la maqueta). **Paso 1 construido** en la rama
  `claude/simplificar-compras-6b111f` (ver «Lo construido», abajo); sus tres migraciones están **en producción desde el 2026-11-28**
  (pegadas con el OK de Felipe, antes de publicar la web: solo agregan, y la web de hoy no las nota). Número reservado con
  `pnpm reservar adr` (ADR-0381).
- **Pidió:** Felipe, 2026-11-27: «hay un gran problema en compras… está siendo un poco tedioso para compras registrar todo, y en recibir
  mercadería lo están haciendo sin aviso». Y después: «como todo llega en un fardo, a veces identificar qué bolsa pertenece a qué proveedor es
  complicado; también conocer el precio de venta es otro problema, y el costo».
- **Maqueta:** `docs/maquetas/compras-por-bolsa-2026-11/` (índice tocable, con capturas reales de Recibir y un interruptor «Hoy / Con las
  bolsas»).
- **Sigue a:** ADR-0393 (recibir contando; el envío sin aviso), ADR-0480 (Compras simple), ADR-0604 (contar modelo por modelo), ADR-0636
  (unir una recepción sin aviso con su compra), ADR-0676 (los envíos en una tarjeta), ADR-0700 (reglas del precio sugerido).

## El problema (medido en producción, solo lectura, 2026-11-27; las cifras quedan fuera del repo, ADR-0552)

1. **Compras registra días después de comprar**, en tandas para ponerse al día, y no en el puesto.
2. **La mercadería llega antes que el aviso.** La tienda abre casi todo «sin aviso», adivina el proveedor y escribe el costo.
3. **Cada prenda se trabaja tres veces:** la tienda la anota al recibir, Compras la escribe al registrar y alguien une a mano el papel con lo
   recibido (`compra_papel_llegadas`).
4. **«Mandar a la tienda» es otro paso aparte** que también queda pendiente.
5. **La identidad de la bolsa se pierde en el fardo:** nadie sabe qué bolsa es de qué proveedor.
6. **Un solo precio por ticket es la minoría:** más de la mitad de los papeles traen prendas a precios distintos, así que «total entre
   prendas» no da el costo de cada modelo.

## La decisión

```
DECIDÍ:     Cada bolsa que sale de Lima lleva un número (sticker numerado). Compras la apunta en el celular al pagar, sin escribir
            prenda por prenda ni el precio de venta. La tienda ve la bolsa desde ese momento y la recibe en la MISMA pantalla de hoy, con
            tres piezas nuevas. El costo de cada modelo lo escribe quien cuenta, mirando la foto del ticket.
DESCARTÉ:   (B) Pasar todo por el Taller de Lima como almacén: un día más y una persona dedicada; demasiado para 3 tiendas.
            (C) Pulir lo de hoy («guardar es mandar», IA que lee el ticket): no resuelve qué bolsa es de quién; si Compras sigue
            registrando tarde, la tienda sigue recibiendo sin aviso.
            Que Compras copie las líneas del ticket (cantidad y precio): Felipe eligió que el costo lo ponga la tienda al contar.
SE ROMPE SI: en Lima no pegan el sticker o mezclan proveedores o tiendas en una bolsa. La puerta «Sin aviso» de hoy sigue para eso, así
            que nada se traba, pero vuelve el trabajo a ciegas. Y si la tienda no corrige el costo cuando el ticket mezcla precios, el
            total cuadra pero el margen por modelo queda mal: el cierre avisa si los costos no suman el ticket.
```

## Lo que se decidió, pieza por pieza (Felipe, 2026-11-27 y 28)

### Compras, en el celular (Mis compras)

- **«Apuntar una bolsa»:** foto del ticket, marca (con su proveedor debajo), total del ticket y cuántas prendas.
- **«¿Cuándo se paga?» Ahora o Después.** Con «Ahora», «¿Cuánto pagaste?» viene igual al total y se cambia si se pagó una parte (la ayuda lo
  dice en el lugar). Abajo, siempre, lo pendiente con ese proveedor («Queda pendiente pagarle S/ 160 a …»), que pasa a «Por pagar» como hoy.
  En la lista, la bolsa dice «Falta pagar S/ 160 a …».
- **«¿A qué tienda va?» Una o varias.** Con varias, «¿Cuánto va a cada tienda?»: prendas, monto (se reparte solo por prendas y se corrige) y el
  sticker de cada bolsa; la suma tiene que dar el ticket. El papel y el pago son uno; la mercadería, una bolsa por tienda.
- **Tipo de papel** en un toque; la serie y el número salen de la foto después.
- **Número del sticker:** los stickers vienen numerados en un rollo; un número repetido se rechaza.
- **Al final del día, «Mandar los fardos»:** un fardo por tienda, con su guía (opcional). Se toca al entregarlos en la agencia. Las bolsas ya
  se veían en Recibir como «Por salir» desde que se apuntaron.
- La ronda y la plata de quien compra no cambian.

### La tienda, en Recibir mercadería (casi igual, Felipe 2026-11-28: «no quiero que con el cambio se confundan»)

1. **La lista:** el fardo es una fila más, como las de hoy, con su «Recibir», antes de llegar.
2. **El contador:** una franja con las bolsas del fardo («0412 Kero 0 de 24»). Se toca la que se cuenta y lo contado queda de su proveedor: se
   va el «elegir el proveedor a ciegas». Como Compras ya no anota prenda por prenda, las categorías muestran solo lo contado, como hoy en un
   envío sin aviso (sin «dijeron»).
3. **El modelo:** «Costo de una, según el ticket», con «Ver el ticket» (la foto de Compras). Viene con el promedio de la bolsa como punto de
   partida. Al lado, el total del ticket y el costo ya puesto, sin forzar a que «cuadre».
4. **El cierre:** la misma «Revisa y cierra». Compara lo contado con lo que dice la bolsa y pregunta qué pasó con lo que falta: «No vino del
   proveedor» (queda en «Nos debe» con lo que sobró del ticket), «Se perdió en el camino», «Vino en otra bolsa» u «Otro». Si los costos no
   suman el ticket, lo avisa antes de pasar al stock.
5. **«Sin aviso»** se queda igual, para una bolsa sin sticker.
6. **Ticket repartido entre tiendas:** cada tienda recibe su bolsa con su parte (prendas y lo que costaron).

## Prueba ciega (2026-11-28)

Dos rondas, con una compradora y una colaboradora de tienda simuladas, sin contexto, sobre capturas de la maqueta. La primera trabó en el fardo
de AQP, el pago parcial, dónde se ve la deuda y capturas que se contradecían. La segunda, en el costo con prendas que faltan y dónde decir lo
que falta. Todo quedó corregido en la maqueta. Pendiente: probarlo con una compradora y una colaboradora reales (ADR-0350).

## Lo que queda por decidir al construir

- **Cómo se guarda la bolsa:** como un papel con su llegada anunciada (reusar `compra_papeles`, `despachos`, `despachos_sin_aviso` y
  `compra_papel_llegadas`) o con una tabla propia de bolsas. Se decide con `/rigor` antes de la primera migración.
- **La primera semana:** solo en TRU, con stickers desde antes de activar la franja, y la puerta «Sin aviso» intacta.
- Toca Compras, Recibir y la base a la vez: cada migración espera el OK de Felipe para producción.

## Lo construido (paso 1, 2026-11-28)

Cuatro actividades, un commit cada una (`/construir`):

1. **Apuntar una bolsa** (`20261128171000`): tabla `compra_bolsas` (solo por funciones, RLS sin políticas), `apuntar_bolsas` (papel + una bolsa
   por tienda, idempotente por el id del papel, sticker que no se repite entre bolsas vigentes, las bolsas suman el ticket, lo pagado de 0 al
   total y con cómo se pagó) y `fn_bolsas_del_papel`. Pantalla `/compras/mi-plata/bolsa` (`ApuntarBolsa.tsx`), con guía de foco y guía
   interactiva; «Apuntar una bolsa» reemplaza a «Apunte de compras» en la mesa de la ronda (Felipe: una sola forma de registrar).
   **«¿Cómo pagaste?»** (Yape, efectivo o transferencia) no estaba en la maqueta: la base lo exige con algo pagado, y Felipe lo aprobó.
2. **Repartir entre tiendas** (sin migración): el reparto de prendas, monto (por prendas, lo escrito manda) y sticker por tienda.
3. **Mandar los fardos** (`20261128172000`): se reusó la hoja «Mandar a la tienda» que la compradora ya conoce (un envío por tienda, con su
   código para avisar) en vez de dibujar otra; `mandar_compras_a_tienda` lleva las bolsas por salir.
4. **La tienda ve lo que viene** (`20261128173000`): la fila del fardo en Recibir dice sus bolsas, prendas, marcas y proveedor; la hoja previa,
   «Trae 2 bolsas (0412, 0420) · 36 prendas · Kero».

**Decisión técnica (mía, 2026-11-28): un fardo de solo bolsas nace «sin aviso» hasta el paso 2.** Recibir cuenta sin líneas solo un envío
marcado en `despachos_sin_aviso` (17 funciones lo preguntan). Mientras no llegue la franja de bolsas al contador, el fardo se marca así (con el
proveedor puesto si todas sus bolsas son de uno) y la tienda lo cuenta exactamente como hoy; la lista sí lo muestra como un fardo con sus bolsas,
no como «llegó sin aviso». Un fardo que además lleva líneas de compras de antes sale con aviso y sus bolsas se cuentan como lo que no venía en la
guía (solo durante la transición). **Se rompe si** el paso 2 no llega: la unión papel↔recepción seguiría a mano (ADR-0636), como hoy.

**Medido y atacado (2026-11-28):** `/milimetro` sin graves (`docs/milimetro/auditorias/2026-11-28-compras-por-bolsa.md`) y `/chaos` sin estados
imposibles (semilla 721, `docs/chaos/README.md`). Sus dos hallazgos se arreglaron el mismo día con el OK de Felipe: `apuntar_bolsas` atrapa el choque de
dos guardados en el mismo instante y responde como si el segundo hubiera llegado después (la misma bolsa, «ya se guardó con otros datos» o «el
sticker ya está en otra bolsa»), y **una bolsa nunca cuesta S/ 0** (Felipe: «S/ 0 no»; la pantalla, la función y el candado de la tabla,
`monto > 0`), porque la tienda recibiría prendas sin costo.

**En producción (2026-11-28, Felipe: «Tú pégalas»):** las tres migraciones, en orden y parte por parte, con el conector y cada una en su
transacción. Las funciones enteras (`apuntar_bolsas`, `fn_bolsas_del_papel`, `mandar_compras_a_tienda`) tienen en producción la misma huella
(md5 del cuerpo) que en el archivo; los reemplazos anclados de las cuatro lecturas pasaron sus candados, y tres de ellas dan la misma
definición entera que la base local donde se probaron (la cuarta, `fn_mis_envios`, difería solo porque la local guardaba un resto de una
versión anterior del reemplazo; la de producción es la del archivo).

**Falta:** refrescar la foto del diccionario (`docs/datos/generado/`, por diferencia: su consulta pesa ~105 KB y se trae desde el SQL Editor), la prueba con una compradora y una
colaboradora reales, y los pasos 2 (la franja de bolsas en el contador) y 3 (costo por modelo y cierre por bolsa).
