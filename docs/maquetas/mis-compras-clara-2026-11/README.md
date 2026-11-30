# Mis compras más clara (maqueta, 2026-11-30)

Felipe: «¿Alguien que ve esto por primera vez sabe qué hacer?». Una prueba ciega (un agente sin contexto, mirando solo la captura) dio
5 de 10. Esta maqueta muestra tres arreglos **probados en el código del PR #2075 pero sin commit en el PR**, capturados con datos inventados:

1. **Qué prenda mandar:** «Lo que sigue» dice de quién es («De Rosa Quispe», `loQueSigue().de`); Por definir dice el proveedor si el nombre no
   lo lleva (`proveedorEnElNombre`).
2. **La plata:** lo que paga Compras dice «No sale de tu plata», sin signo y tenue; «Gastaste» pasa a «Otros gastos»; el día no repite las
   cifras de la tarjeta si toda la plata se movió ese día (`diasConCifras`).
3. **Un solo negro:** mientras falte mandar, «Apuntar una bolsa» no es negra; «Sin categoría/Sin precio» en neutro; la ronda pasa de la
   cabecera a la tarjeta de plata; en el celular las tres acciones van bajo la plata (868 → 469 px).

Con el después la prueba dio 6 de 10. Quedan dudas de vocabulario que decide Felipe: «ronda», «bolsa», «Compras la revisa».
Capturas en `capturas/` (antes y después: PC 1440 claro y oscuro, celular 375 primera pantalla y entero).
