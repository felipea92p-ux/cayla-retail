## 2026-12-16 («Ajustar stock» avisa cuando la prenda entró por un envío que sigue abierto)
Qué hice: al restar una prenda que entró por «Llevar al stock» de un envío abierto de la sede, las dos hojas de Ajustar dicen «Entró por ENV-…» con el enlace al envío (`fn_envios_abiertos_de_las_prendas`, migración 20261217015000, sin pegar en producción). No frena el guardado.
Por qué así: el ajuste no toca el envío (ENV-000049 quedó en 31 vestidos en vez de 18). Si Recibir ya no puede deshacer la tanda (bajó al piso o se vendió, que en producción es la mayoría), no manda a corregir allá: dice que el envío la seguirá contando.
Felipe se lleva: el aviso solo aparece cuando el SQL esté pegado. Lo que Recibir no puede deshacer sigue sin forma de salir de la cuenta del envío.
