## 📱 El Taller en el celular y la ficha de la orden liviana (2026-12-04) — solo web, sin migración; rama `claude/mobile-responsive-testing-b44970`

- [x] Las 11 órdenes, Comprobantes, Proveedores, Por pagar y Cotizaciones a 375 px en WebKit y en Chrome con dedo: 375/375 de ancho, 0 errores en la consola y 0 toques de menos de 44 px.
- [x] Ficha de la orden: la grilla no se ensancha con un proveedor de nombre largo (`orden-pagina.css`).
- [x] Toques de 44 px con dedo: segmentos (`campos.tsx`, `tacto.css`), «Volver» (`Volver.tsx`), vacío con filtro y matriz de cantidades de la orden (Nuevo producto no cambia: lo fija su prueba golden).
- [x] Error de hidratación de «¿Por qué?» en una orden que pide atención (`<ul>` dentro de `<Aviso chico>`).
- [x] La ficha de la orden muestra solo lo necesario: la tarjeta del paso pasa de 540 a 371 px de alto y OP-000003 pasa de 576 a 458 palabras. La auditoría está en `docs/milimetro/auditorias/2026-12-04-taller-en-el-celular.md`.
- [ ] **Dynamic:** `components/ui/Volver.tsx` (el área de toque, de 42 a 44 px) y `components/ui/campos.tsx` (la clase `segmentado-cayla` en `Segmentado`) quedan como tarea allá. Cambia cómo se ven, no cómo funcionan.
- [ ] **Insumos** sigue siendo la pantalla más cargada del Taller: 1053 palabras a 375 px.
- [ ] El detalle de una Salida repite el nombre del proveedor. Ese texto viene armado de la base: se cambia allá, no en la pantalla.
- [ ] El mismo error de hidratación queda en Finanzas: el `<p>` dentro del aviso «Esta comisión se ve rara» (`components/finanzas/CuentasDinero.tsx`). Tiene su propia tarea.
