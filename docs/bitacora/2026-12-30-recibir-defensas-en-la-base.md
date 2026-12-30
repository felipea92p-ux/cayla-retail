## 2026-12-30 (Recibir: lo que cuidaba solo la pantalla lo cuida también la base, ADR-0781)
Qué hice: escribí la migración `20261230221000_recibir_defensas_en_la_base.sql` y su parte de pantalla. La portada dice las dañadas aparte y ya no pide proveedor de una línea «Sin
marca». Guardar lo contado rechaza una versión vieja que vuelve a repartir lo que ya entró al stock. «Anular» no descarta lo que alguien contó con la hoja abierta. El precio nuevo y
el stock entran juntos o no entra ninguno (`llevar_al_stock_con_precio`). Y una línea nueva cuya respuesta se pierde no se crea dos veces.
Por qué así: tres partes son reemplazos anclados sobre la función viva (si el ancla no aparece una sola vez, la migración aborta y no cambia nada) y la cuarta es una función nueva, así
que nada de lo que ya funciona cambia de firma. «Anular» lee un encabezado en vez de un parámetro nuevo: la web de hoy sigue anulando igual. No se agregó ninguna regla de precio.
Qué se rompería sin esto: una prenda podía entrar dos veces al stock desde una pantalla atrasada, un precio nuevo quedaba guardado aunque el stock fallara, y «Anular» podía descartar
lo que otra persona acababa de contar.
Felipe se lleva: probado en local con 47 casos en la base (`pnpm pruebas:recibir-defensas`) y en el navegador a 1440 y 375 px. La migración NO está en producción: se pega con su OK y
antes de fusionar, porque la pantalla nueva llama a la función nueva.
