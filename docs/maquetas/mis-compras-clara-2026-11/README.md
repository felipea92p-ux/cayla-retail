# Mis compras más clara (maqueta, 2026-11-30)

Felipe: «¿Alguien que ve esto por primera vez sabe qué hacer?». Una prueba ciega (un agente sin contexto, mirando solo la captura) dio
5 de 10. Esta maqueta muestra tres arreglos **construidos en el PR #2075** (Felipe aprobó la versión 3: «procede y sube todo»), capturados con datos inventados:

1. **Qué prenda mandar:** «Lo que sigue» dice de quién es («De Rosa Quispe», `loQueSigue().de`); Por definir dice el proveedor si el nombre no
   lo lleva (`proveedorEnElNombre`).
2. **La plata:** lo que paga Compras dice «No sale de tu plata», sin signo y tenue; «Gastaste» pasa a «Otros gastos»; el día no repite las
   cifras de la tarjeta si toda la plata se movió ese día (`diasConCifras`).
3. **Un solo negro:** mientras falte mandar, «Apuntar una bolsa» no es negra; «Sin categoría/Sin precio» en neutro; la ronda pasa de la
   cabecera a la tarjeta de plata; en el celular las tres acciones van bajo la plata (868 → 469 px).

**Versión 2** (Felipe: «ajusta y muéstrame la maqueta»): «Anotar una compra» en vez de «Apuntar una bolsa», «En revisión» en vez de
«Compras la revisa» y «Cerrar mi ronda» oculto mientras falte mandar. La nota de la prueba baila (5, 6, 5): lo que cuenta es que 5 de las
15 dudas de la primera prueba ya no aparecen. Quedan dudas de vocabulario que decide Felipe: «ronda», «bolsa», «Compras la revisa».
Capturas en `capturas/` (antes y después: PC 1440 claro y oscuro, celular 375 primera pantalla y entero).

**Versión 3** (aprobada): «ronda» se queda y se explica detrás del «?»; «La paga Compras»; «Usaste todo: pide más plata»; «Opcional» junto a
Por definir en PC. Las capturas `despues-*` son de esta versión.
