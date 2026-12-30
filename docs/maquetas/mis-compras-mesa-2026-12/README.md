# Mis compras, con el estilo de Recibir

Maqueta navegable de `/compras/mi-plata`. Pedido de Felipe (2026-12-29): «Mira el estilo de recepción de mercadería… hay que mejorar "mis compras", realízame maqueta de cómo quedaría».
Usa las mismas piezas de `docs/maquetas/recibir-tres-toques-2026-12/`: `estilos.css` es una copia sin tocar y lo propio vive en `mis-compras.css`.

- **Verla:** abre `index.html`, o arma un solo archivo con `node docs/maquetas/mis-compras-mesa-2026-12/armar.mjs`.
- **Atajos:** `index.html?ir=anotar&vista=celular&tema=oscuro`. Los estados están en `IR`, en `funciones.js`.
- **Estado:** aprobada por Felipe el 2026-12-29 («Aprobada, constrúyela»). Se construye por partes: ADR-0782.

## Qué cambia

1. **La plata primero.** Lo que queda para comprar es lo más grande. Debajo, la cuenta completa; cada parte filtra la lista.
2. **Anotar es una mesa de dos lados**, no una hoja larga: a la izquierda lo anotado, a la derecha la compra. En el celular son dos pestañas.
3. **Lo que quedará se ve antes de guardar**, mientras se escribe el total.
4. **«¿Cuándo se paga?» y «¿Cómo pagaste?» son una sola pregunta:** Yape, Efectivo, Transferencia o Aún no.
5. **Cada bolsa es una fila** con su tienda y su sticker. «Otra tienda» reparte las prendas y el monto con la regla de hoy (`repartoVigente`).
6. **Ofrece el sticker que toca** («Es el 0411»), porque el rollo viene numerado.
7. **Se manda a todas las tiendas en una sola hoja**, cada una con sus fardos y su código.
8. **Una sola lista** con cuatro pestañas: Esta ronda, Mis envíos, Rondas anteriores y Prendas por completar.

## Qué se conserva

Todas las funciones de hoy. El botón «Todas las funciones» de la maqueta las lista y lleva a cada una (tabla `TODO` de `funciones.js`).
Tampoco se agregó lo que hoy no existe: desde aquí no se crea una marca ni un proveedor, y no se anula una compra.

## Qué es inventado

Personas, marcas, proveedores, montos, stickers y códigos son ejemplos. WhatsApp, la cámara y copiar solo se simulan.

## Qué se midió para decidir

Producción, solo lectura y sin nombres, 2026-12-29: 249 papeles de compra (128 notas de venta, 55 sin papel, 50 facturas, 16 boletas), 103 con foto y **ninguna bolsa anotada todavía** con el
flujo por bolsa (ADR-0721). Por eso no se propone leer el ticket con IA: más de la mitad son notas de venta, y muchas compras no traen papel.

## Lo que decide Felipe antes del código

- **Mandar todo junto:** hoy cada tienda se manda por separado (`mandar_compras_a_tienda`). Si una falla a mitad de camino, hay que decir cuáles salieron y cuáles no.
- **El sticker sugerido:** la maqueta sigue la numeración de quien compra. Si dos personas usan el mismo rollo, el número sugerido puede no ser el que sigue.

- **Qué prenda faltó en un envío:** hoy el ERP solo sabe cuántas faltaron (`faltaron`), no de qué compra. La maqueta dice lo mismo y no promete más.

## Revisión del 2026-12-29 («que no existan bugs y que esté todo completamente entendible»)

- **Fallos corregidos:** el día elegido no se guardaba (compra y plata); lo anotado se perdía al ver las compras de otra persona y volver, y después dos compras compartían número interno; la plata recibida
  entre una ronda y otra se borraba al reabrir; una compra a medias se perdía al salir; al anular, las prendas de una ronda ya cerrada no volvían; una bolsa que ya salió dejaba cambiar de tienda; aceptaba montos de miles de millones.
- **Alineado con el ERP:** el banco se pregunta solo con transferencia; «¿De dónde salió?», solo al anotar por otra persona y si no fue por banco (ADR-0741), y ahí entra ya confirmada. Tope de S/ 1,000,000 (`MONTO_MAXIMO_PLATA`).
- **Prueba ciega:** dos agentes sin contexto, uno en computadora y otro en celular, con encargos de tienda. Los dos terminaron; un toque falló porque los botones bajaban mientras se escribía. De ahí salieron: el espacio reservado,
  «Pagaste» en vez de «Compraste», «el área de Compras», «Seguir sin foto», «¿En cuántos fardos?», «Prendas por completar» y el aviso de lo que falta pagar al cerrar. **No se repitió con agentes después de corregir.**

## Verificado

Los 31 estados en computadora (1440 y 1920), en celular, en oscuro y con mucho volumen, sin errores. Recorrido completo en los dos tamaños, 28 casos dirigidos y 63,000 toques al azar que comprueban, después de cada uno, que la plata,
las prendas, los stickers y los envíos cuadren. Letra desde 13 px y zona de toque de 44 px a 375 px. **Falta:** Safari, el iPhone y personas reales; se probó en Chromium.
