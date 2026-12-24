## 2026-12-24 (La foto de una prenda dañada: subirla pide el mismo permiso que registrarla)

Qué hice: la subida del archivo pregunta lo mismo que `registrar_foto_danada`: ve Existencias y opera la sede de esa dañada (`20261224192000`, una
política, sola). La prueba de ADR-0770 mira ahora también las subidas de los diez buckets de Retail, y quedó vacía su lista de lo que iba en camino.

Por qué así: el archivo se guarda en dos pasos, y si los dos no piden lo mismo queda un archivo suelto que nadie ve. La política usa solo
funciones: una tabla ahí ataría las subidas de los demás buckets a su permiso (ADR-0775).

Felipe se lleva: quien hoy reporta con foto sigue igual, probado con el código de la pantalla y con cada tipo de cuenta. Ya está en producción
desde hoy. Si mañana alguien crea una subida sin preguntar por el permiso, el CI se pone rojo y dice cuál es.
