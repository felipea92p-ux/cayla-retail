# 2026-11-29 — «¿Qué tiene esta prenda?» versión A (ADR-0700 act. 2026-11-29 b)

- [x] Cuenta del desglose (`desglosarSugerido`, `precioSiSeMarca`) e íconos por código (`lib/rasgos-de-prenda.ts`), con pruebas.
- [x] La pieza: ícono en lente, fila que se enciende, «?» con soles, hover solo aquí, línea «Objetivo / Sugerido» con desglose en soles.
- [x] Conectada en Nuevo producto (sin la línea), «Compré ropa», Editar producto y Recibir.
- [ ] **PR:** con `/abrir-pr`, encima del #2072 (o después de fusionarlo).
- [ ] **`/chaos`:** sin correr; la pieza no cambia lo que se guarda (Editar sigue guardando al marcar con la misma función).
- [ ] **`/formidable` con prueba ciega** de la pieza nueva (íconos y línea) con colaboradoras.
- [ ] **Decisiones de Felipe** (sin construir): pesos distintos por casilla; «En tendencia» que vence; guardar con cada precio el sugerido visto,
  sus casillas y la versión de la regla, para calibrar el 3 con ventas.
- [ ] **Dynamic:** `components/ui/AyudaCabecera.tsx` ganó la prop opcional `abrirAlPasar` y `<Ayuda>` pasa `mas`: queda como tarea allá si
  Dynamic usa esas piezas.
