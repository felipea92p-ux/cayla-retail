## 🚚 Guía de remisión electrónica de los traslados (2026-12-15, ADR-0745) — con migración sin pegar; rama `claude/lucode-internal-remission-guides-a85694`

- [x] Base: `guias_remision`, `series_guias`, `transportistas`, `codigo_establecimiento` y 10 funciones, en 3 partes sin políticas (`20261215200000`). 47 casos en `pnpm pruebas:guia-de-remision-traslados` (en el CI).
- [x] Servidor: adaptador de Lucode (`payloadGuiaDe`, `emitirGuiaLucode`, `consultarGuiaLucode`), `transmitir-guia.ts`, ruta `POST /api/lucode/guia`; el Lucode falso entiende `/api/v3/dispatches`. Pruebas con vitest.
- [x] Pantalla: `/inventario/traslados/guia-de-remision/[id]` y su hoja, aviso «Faltan guías» en Traslados, enlaces desde el traslado enviado y el pase; guía de foco y guía interactiva.
- [x] Verificado en el navegador en local: emitir, preguntar a SUNAT (queda aceptada con su PDF), Lucode caído (queda pendiente con su motivo y se reenvía con el mismo número) y a 375 px.
- [x] **Probado contra el sandbox real de Lucode el 2026-12-15** con el token de CAYLA: guía `T001-3` aceptada con XML, constancia y PDF; sin el registro MTC también la acepta; la serie no hizo falta crearla en ningún panel. Ver el ADR-0745.
- [ ] **Emitir una guía REAL** (`LUCODE_ENTORNO=produccion`) con un traslado pequeño después de publicar la web, y revisarla en SUNAT: el sandbox no habla con SUNAT.
- [x] **Migración pegada en producción el 2026-12-15** (`execute_sql`, dos partes; 9 funciones con la misma huella que en local; RLS sin políticas). Sin datos cargados.
- [x] **Cargado en producción el 2026-12-15:** código de establecimiento, dirección y ubigeo de Taller (0003), Tienda AQP (0002) y Tienda TRU (0001), de la consulta RUC de SUNAT. TRU tenía otra dirección (San Andrés V Etapa, 130111): se reemplazó.
- [ ] **Falta cargar en producción:** una serie `T…` por sede que envía (se cargan cuando pase la primera guía en el sandbox, para que el aviso «Faltan guías» no moleste antes) (Marvisur ya está cargado, con su registro MTC, desde la guía EG07-12). **Tienda LIM no está declarada como anexo en SUNAT**: declararla y pasarnos su dirección.
- [ ] Actualizar `docs/datos/generado/` cuando la migración esté en producción (`pnpm datos:generar:produccion`, `pnpm datos:comparar`).
- [x] Peso por prenda: la hoja propone 0.3 kg (`PESO_SUGERIDO_POR_PRENDA_KG`, Felipe 2026-12-15). Queda por decidir si se guarda un peso por modelo.
- [ ] Reintento automático de las guías pendientes (hoy a mano), anular una guía (se emite otra), vehículo propio (conductor y placa) y la guía de los repartos del Taller en lote.
- [ ] Confirmar con el contador si la guía electrónica ya es obligatoria para todo traslado (fuentes secundarias dicen que desde julio de 2026).
- [ ] No se corrió el recorredor de guías (`guias:recorrer`) ni `/chaos` ni `/formidable`: el navegador de Playwright no está instalado en esta máquina.
- [ ] Decidir si la guía agrupa por modelo y color con las tallas en la descripción, como lo hace el Taller en el portal de SUNAT (hoy: una línea por talla),.
