## 🚚 La guía en auto o moto, la rechazada que sale con otro número y el PDF (2026-12-17, ADR-0748 act.) — rama `claude/guia-remision-auto-o-moto`

- [x] Causa del rechazo de T003-1 (producción): la marca M1 o L con placa y conductor. `payloadGuiaDe` ya no los manda con la marca; «Así sale la guía» dice «Auto o moto, sin placa ni conductor».
- [x] Base: la rechazada se corrige con el número siguiente y anota el rechazo en `guias_remision.rechazos` (`20261217201000`). 90 casos en `pnpm pruebas:guia-de-remision-traslados`.
- [x] Servidor: `POST /api/lucode/guia/consultar` (sin responsable), el cron de cada 5 minutos pregunta por las enviadas, `GET /api/lucode/guia/pdf` (solo de Lucode, solo aceptadas).
- [x] Pantalla: la guía enviada se pregunta sola al abrirse, «Descargar PDF», «Reemplaza a T003-1», «Corregir y emitir de nuevo». Probado en el navegador con el Lucode falso (T001-7009 a 7011).
- [ ] **Pegar `20261217201000` en producción** (dos partes: columna y función; sin políticas). Hasta entonces, corregir T003-1 desde el ERP la reenviaría con su mismo número.
- [ ] Corregir T003-1 desde el ERP en producción (saldrá T003-2) y revisarla en la consulta de SUNAT.
- [ ] Confirmar en la tarjeta de propiedad que la P1C358 es M1 (auto). Si es N1 (camioneta de carga), marcarla como «Vehículo de carga».
- [ ] `docs/datos/generado/` con el próximo volcado (la columna `rechazos`).
