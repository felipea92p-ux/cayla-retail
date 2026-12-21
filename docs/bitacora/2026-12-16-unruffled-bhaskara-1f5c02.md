## 2026-12-16 (El check «Al milímetro» ya no da verde por una captura)
Qué hice: `scripts/milimetro/casilla.mjs` solo cuenta la casilla que dice «pasó por `/milimetro`»; en felipea92p-ux/cayla-retail#2144 bastó la de los 375 px, que enlazaba una captura en `docs/milimetro/`.
Por qué así: buscar `/milimetro` suelto confunde una ruta de carpeta con la casilla; ahora una prueba marca cada casilla del formulario y falla si sus palabras dejan de coincidir.
Felipe se lleva: un verde de este check solo vale si alguien marcó esa frase; quien reescriba la línea (como «Al milímetro: …») verá rojo y el mensaje le dice qué marcar.
