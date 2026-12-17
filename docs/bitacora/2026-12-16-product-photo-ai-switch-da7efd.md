## 2026-12-16 — «Catálogo con IA», donde se sube la foto en Editar producto

- **Qué pasaba:** desde Productos se entra a Editar y la foto se sube en el panel grande de la derecha; el interruptor estaba solo en «3 · Fotos», que entra plegada. Quien cambiaba la foto ahí no veía la opción y subía sin IA.
- **Qué se hizo:** el mismo interruptor (`InterruptorCatalogoIA`, un solo estado) bajo la foto grande; también lo usa ahora «Fotos por color». Paso nuevo en la guía y una prueba que exige el interruptor donde se abra la hoja de la IA.
- **Verificado:** en local, encendido desde el panel abre «Foto de catálogo · Beige» y el otro interruptor queda igual; 375 px y oscuro. No se preparó ninguna foto con OpenAI. `tema:auditar`: 0 hallazgos solo en oscuro; `guias:recorrer` en verde. Batería completa en verde.
