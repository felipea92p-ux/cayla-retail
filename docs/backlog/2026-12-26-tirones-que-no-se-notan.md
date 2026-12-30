## 🔦 Los tirones que no se notan (2026-12-26, ADR-0778 act.) — solo web, sin migración; rama `claude/tirones-que-no-se-notan`

- [x] La luz del mouse de Configuración: mide primero, escribe después y solo donde alcanza. 54 → 100 cuadros y 22 → 1 tirones en «Empresa y
      tiendas» (procesador 4× más lento). Idéntica píxel a píxel en cinco posiciones, claro y oscuro. Prueba `lib/luz-del-mouse.test.ts`.
- [x] Descartados con medición, sin cambios: el viaje de Movimientos y los globitos ocultos de `BarrasTiempo`.
- [ ] **Lo decide Felipe (se nota):** el desenfoque de la cabecera y de los bloques que se desplazan en Inicio, Historial de ventas,
      Rendimiento y Configuración. Solo pesa sin tarjeta gráfica; el modo liviano no se enciende solo en esos equipos (mira la memoria).
- [ ] **Sin medir:** Safari, y lo que tarda en abrirse una hoja en una versión compilada (en desarrollo hubo un cuadro de ~1 s).
