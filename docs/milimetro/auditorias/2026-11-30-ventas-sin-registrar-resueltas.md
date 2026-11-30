# Auditoría al milímetro — Ventas sin registrar, las resueltas «una a la vez» (`/inventario/por-regularizar`) · 2026-11-30 · `claude/regularizar-resueltas-una-a-la-vez`

Resumen: **0 graves · 0 medias · 1 leve (arreglada)**

Ruta: `/inventario/por-regularizar`, filtros «Regularizadas», «Cerradas» y «Todas». Ficha: `docs/milimetro/ventas-sin-registrar-una-a-la-vez.md`
(«Ampliación»). Medido en local (Chrome del panel), a 1440 × 900, 1024 × 768 y 375 × 812, en claro y en oscuro. La cerrada y la anulada se
vieron en un arnés local con datos inventados (la base local no tiene ninguna y crearlas dispara la actividad y el costo estimado); el arnés
no se commitea.

| Qué | Medida | Regla | Resultado |
|---|---|---|---|
| Letra más chica | 13 px: solo rótulos de `<ParDato>`, versalitas del rótulo y el `<Chip>` | ADR-0691 (13 es el piso, para etiquetas) | ok |
| Lo que se lee | nombre 28 px serif, datos 18 px, frases 16 px | ADR-0691 | ok |
| Contraste del texto | 27 textos medidos en «Regularizadas», ninguno bajo 4,5:1 | WCAG 1.4.3 [Norma] | ok |
| Esquinas | placa 22 px (`--radius-tarjeta`), foto 14 px (`--radius-campo`) a 20 px del borde | ADR-0698 | ok |
| Relleno de la placa | 20 px | múltiplos de 4 | ok |
| Alto mínimo de la mesa | `auto` en una resuelta; el alto de pantalla solo con algo que confirmar | — | arreglado en la auditoría (era aire vacío) |
| «·» y «null» a la vista | ninguno (`lib/por-regularizar-resuelta.test.ts`) | ADR-0716 | ok |
| Teclado | ← → pasan de venta en cualquier filtro; «Reabrir» y ‹ › con foco | WCAG 2.1.1 | ok |
| Oscuro | placa, chip y veredicto legibles; solo tokens | ADR-0336 | ok (mirado) |
| 1024 px | la mesa mide 675 px: una sola columna, la resuelta debajo de la venta, con la foto a 4:3 | ficha | ok |

Hallazgos graves: ninguno. Pendiente de mirar con datos reales: una regularizada con foto real de catálogo (en local ninguna prenda tiene foto).
