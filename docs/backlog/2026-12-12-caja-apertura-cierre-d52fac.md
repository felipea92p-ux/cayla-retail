## 🧾 Los cobros de la caja al lado del papel del POS (2026-12-12) — rama `claude/caja-apertura-cierre-d52fac`

- [x] Detalle por medio y máquina, ticket y total del papel opcional en Cerrar caja, Caja y el detalle de un cierre (ADR-0740).
- [x] Migración `20261212163000` en producción (2026-12-12).
- [ ] Refrescar el diccionario (`caja_cuadres_pos` y tres funciones): `pnpm datos:refrescar`, `datos:generar:produccion` y `datos:comparar`.
- [ ] Publicar la web: abrir y fusionar el PR.
- [ ] Ver un papel real de Izipay con cobros por QR y uno de Vendemás: confirmar el orden y qué trae cada línea.
- [ ] Imprimirlo en la ticketera de una tienda (en local se revisó el dibujo del papel, no el papel).
