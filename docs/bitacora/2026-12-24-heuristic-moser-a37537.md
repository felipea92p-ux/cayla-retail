## 2026-12-24 (Un trabajo programado sin permiso ya no llega a producción)
Qué hice: una prueba que revisa, para cada trabajo programado, que la llave del servidor pueda usar las funciones que llama. Hoy son 15 rutas y 31 funciones, todas con permiso, también en producción.
Por qué así: lee el código de cada ruta y lo compara con una lista; un trabajo nuevo sin declarar, o una función sin permiso, sale en rojo con su nombre.
Felipe se lleva: el fallo de las bajas de empresas aliadas, que se repitió cada madrugada sin que nadie lo viera, ahora se ve antes de publicar. No hay nada que pegar en producción.
