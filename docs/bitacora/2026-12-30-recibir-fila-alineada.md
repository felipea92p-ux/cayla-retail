# 2026-12-30 — Recibir: las filas de envíos vuelven a alinearse

- **Qué:** la columna de botones de la fila mide 160 px fijos (`recibir-portada.css`), en vez de `auto`.
- **Por qué:** con «Seguir» y «Cerrar» (PR #2223) la columna medía distinto según la fila, y las de un solo botón corrían su fecha y su barra.
- **Verificado:** pruebas de estilo; Felipe lo ve en producción.
- **También:** todo envío por cerrar trae «Seguir» y «Cerrar» (el que pide decidir algo entra al envío con cualquiera de los dos), y en la prenda ya en el stock el total, «En el stock» y cuándo entró suben a la cabecera, a la derecha del nombre (`EnElStock.tsx`, `recibir-lista.css`). Sin mirar en el navegador.
