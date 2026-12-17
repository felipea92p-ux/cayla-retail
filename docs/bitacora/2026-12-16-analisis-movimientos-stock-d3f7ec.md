## 2026-12-16 (Recibir: la Vestido Diva contada dos veces, y la prenda que se salía de su línea)
Qué hice: rastreé ENV-000049, lo cuadré en producción (18 vestidos, 13 Diva, stock igual; `docs/datos/correcciones/2026-12-16-env-000049-vestido-diva-contada-dos-veces.sql`) y escribí la migración `20261217004000` (ADR-0749), **que todavía no está en producción**.
Por qué así: la prenda dejaba de ser «de la línea» al ponerle marca en Productos, y la salida fue «Ajustar stock», que no le avisa al envío. Ahora lo que ya está en una línea se queda; agregar algo nuevo sigue estricto.
Felipe se lleva: la corrección se ensayó sin guardar antes de aplicarla y no borra movimientos. Sin la migración nueva las pruebas fallan con el mismo mensaje que vio la tienda; con ella, 50 de 50.
