# 2026-12-17 — Productos encuentra lo descontinuado cuando se lo busca

- Felipe no encontraba `CHA-0011-NEG-L` en Productos: el chaleco está descontinuado desde el 15-12 (marcado desde Tienda LIM), con 3 unidades de esa talla en TRU, y la lista abre solo con activas.
- Ahora, si lo escrito en el buscador no calza con ninguna activa y sí con descontinuadas, se muestran y el conteo lo dice (`muestraDescontinuadas`, `apps/web/lib/productos-stock.ts`). Sin búsqueda, todo sigue igual.
- Sin migración ni cambio de datos en producción.
