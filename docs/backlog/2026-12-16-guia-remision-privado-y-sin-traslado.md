## 🚚 Guía de remisión en vehículo propio y sin traslado (2026-12-16, ADR-0748) — migración pegada; rama `claude/guia-remision-privado-y-sin-traslado`

- [x] Base: `reservar_guia_remision` (de un traslado o sin traslado, pública o privada), `vehiculos`, `conductores`, sus altas y lecturas, `fn_guia_remision`, `fn_guias_remision`, `fn_sedes_para_guia`; la clave de emisión que hace idempotente la guía sin traslado (`20261216225000`). 88 casos en `pnpm pruebas:guia-de-remision-traslados`.
- [x] Servidor: el payload de Lucode con modalidad 02 (vehículo, conductor, fecha de inicio, M1/L), `transmitir-guia.ts` generalizado, la ruta acepta guía sin traslado.
- [x] Pantalla: `/inventario/traslados/guias` (la lista) y `guias/[id]`, la hoja en dos fases con alta de vehículo y conductor, la hoja que se abre sola al enviar un traslado, el aviso de Traslados en una línea, el camión del pase que ya no tapa la sede.
- [x] Probado contra el sandbox real de Lucode el 2026-12-16: privada sin traslado (T001-7001) y dos traslados (T003-7001, 7002), aceptadas; el PDF dice placa, conductor y licencia.
- [x] Revisiones: `/milimetro` (`docs/milimetro/auditorias/2026-12-16-guia-remision-privado-y-sin-traslado.md`), modo oscuro, el recorredor de guías, `/focus`, `/sugerir`, `/chaos` (semilla 20261216: 2 hallazgos, arreglados) y `/formidable` rápido.
- [x] **`20261216225000` pegada en producción el 2026-12-16** (dos partes, con el OK de Felipe): las 9 funciones con la misma huella que en local.
- [ ] Actualizar `docs/datos/generado/` con el próximo volcado (`pnpm datos:generar:produccion`, `pnpm datos:comparar`).
- [ ] Emitir una guía privada REAL con la camioneta y revisarla en SUNAT.
- [ ] Que el contador confirme que la categoría alcanza como «descripción detallada» en la guía sin traslado.
- [ ] `/formidable` con prueba ciega y con alguien del Taller (este fue el modo rápido).
- [ ] Tienda LIM: declararla como anexo para que emita y reciba guías (ADR-0745).
