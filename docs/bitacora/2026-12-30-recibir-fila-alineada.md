# 2026-12-30 — Recibir: las filas de envíos vuelven a alinearse

- **Qué:** la columna de botones de la fila mide 160 px fijos (`recibir-portada.css`), en vez de `auto`.
- **Por qué:** con «Seguir» y «Cerrar» (PR #2223) la columna medía distinto según la fila, y las de un solo botón corrían su fecha y su barra.
- **Verificado:** pruebas de estilo; Felipe lo ve en producción.
