# 2026-12-15 · Quien marca asistencia en Dynamic llega solo a retail (ADR-0746)

Qué hice: `fn_sincronizar_personas_de_dynamic` crea la fila de quien marcó asistencia y no la tenía (Integrante, `pendiente_aprobacion`, sin autor), y `fn_asesoras_de_turno` la llama antes de armar el combo; Pendientes y Actividad lo dicen con palabras.
Por qué así: 3 de los 9 con recibo por honorarios no salían de responsable porque cada fila la crea un líder a mano y nada trae a la gente nueva; pendiente se elige pero no entra al ERP, así que D-70 (el acceso lo aprueba un líder) sigue en pie.
Qué se rompería sin esto: arreglar solo la lista dejaba el guardado rechazando con «sin acceso», y quitar la exigencia de fila dejaba vender con tope de descuento NULL, que es «sin tope».

# 2026-12-15 · ADR-0746 aplicado en producción

Qué hice: corrí la migración entera en cayla-dynamic con el OK de Felipe, tras comprobar que `fn_asesoras_de_turno` de producción era idéntica en código a la del repo; las 3 personas quedaron como Integrante pendiente.
Por qué así: `execute_sql` y no `apply_migration`, para no anotar una versión de retail en el historial de migraciones de Dynamic; verifiqué filas, historial, permisos y la consulta del combo, todo en solo lectura.
Qué se rompería sin esto: seguirían sin salir de responsable hasta que un líder las diera de alta a mano, y la próxima persona nueva de Dynamic repetiría lo mismo.
