## Cola de ventas, venta tardía y vigías (2026-12-29) — rama `claude/system-stack-architecture-2ebd65`, ADR-0780

### Hecho
- [x] Una venta, una llave en el navegador; sube desde cualquier pantalla; «Reintentar»; la sesión o la caja que faltan son espera, no rechazo.
- [x] La venta tardía queda en su turno (`20261229224000`, `pnpm pruebas:venta-tardia`) y Finanzas no la cuenta dos veces.
- [x] La foto de un producto nuevo no se borra del equipo hasta saber que subió, ni queda repetida si se pierde la respuesta.
- [x] Vigías: direcciones puestas (ensayo: el ERP y la tienda responden) y rojo si falta configuración. SQL en producción siempre pide permiso.

### Falta
- [x] `20261229224000` pegada en producción el 2026-12-29 y diccionario al día (2547 huellas iguales a producción).
- [ ] **Fusionar el PR #2210:** hasta entonces las tiendas siguen con la cola de antes; solo la base ya sabe recibir una venta tardía.
- [ ] **Felipe:** el secreto `SUPABASE_LLAVE_METRICAS` del vigía de capacidad (`SUPABASE_REF` ya está). Hasta entonces abre un aviso y queda en rojo una vez.
- [ ] **Felipe:** un monitor externo sobre `/api/salud`, con aviso al teléfono. GitHub corre el vigía cada unas 6 horas, no cada 5 minutos.
- [ ] **Mirar cada equipo de caja** antes y después de publicar: las ventas que ya estaban rechazadas siguen ahí, ahora con «Reintentar».
- [ ] Que «Descartar» una venta deje registro en la base (quién, cuánto, por qué).
- [ ] Dos cajas sin red que venden más de lo que hay (ADR-0013), y una venta cuyo precio cambió antes de subir: la base las rechaza y solo se ven en ese equipo.
- [ ] En la lista del Historial de cierres, decir también que un sobrante ya está explicado (hoy se ve al abrir el detalle).
- [ ] La foto del conteo que no entra por espacio falla en silencio (`lib/fotos-del-conteo-aparato.ts:58-60`).
- [ ] Extender la prueba de paridad del CI al descuento de campaña y a las ofertas de grupo (hoy solo el redondeo compara TypeScript con la base).
