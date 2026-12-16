## 👥 Quien marca asistencia en Dynamic llega solo a retail (2026-12-15, ADR-0746) — migración `20261215203000` YA está en producción (2026-12-15); la web aún no; rama `claude/dynamic-retail-sync-people-5317f7`

- [x] Diagnóstico en producción (solo lectura): 9 RxH activos, 6 con fila y 3 sin; planilla y practicantes completos. Causa: la fila de `colaboradores` solo la crea un líder a mano y dos puertas la exigen (`fn_asesoras_de_turno` y `fn_actor_persona_id`).
- [x] `fn_sincronizar_personas_de_dynamic` + `fn_asesoras_de_turno` con la llamada; nunca recrea una baja, una suspensión, una cuenta de servicio ni a quien no marcó.
- [x] `pnpm pruebas:personas-de-dynamic-llegan-solas` (19 casos, con mutación de cada protección) y las dos frases de la web con su prueba.
- [x] Migración aplicada en producción con el OK de Felipe y verificada en solo lectura: las 3 quedaron en «Esperan tu ok», dos aparecen hoy en el combo y la tercera ya había marcado su salida.
- [ ] **Ver con una sesión real** que las dos presentes salen en el combo de su sede y se pueden elegir al guardar (la función pide el permiso de un usuario y no se pudo probar así).
- [ ] Publicar la web con el PR (`/abrir-pr`): solo cambian dos textos (Pendientes y Actividad); hasta entonces Pendientes dirá «Lo pidió un líder».
- [ ] **Decisión de Felipe:** quien solo debe poder elegirse (no entrar al ERP) se queda en «Esperan tu ok»; si son muchas, un estado «solo responsable».
- [ ] Hueco que ya existía: `fn_dynamic_disponibles` y `fn_colaboradores_pendientes` hacen `join auth.users` (quien marca con PIN y no tiene cuenta no sale; hoy 0).
- [ ] Correr las suites vecinas contra una base armada de cero (la local tiene 180 migraciones menos): lo hace el CI.
- [ ] `pnpm datos:generar:produccion` (ya está en producción; falta refrescar el volcado, `docs/datos/generado/COMO-REFRESCAR.md`).
