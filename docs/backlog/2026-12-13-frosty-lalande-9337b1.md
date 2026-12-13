# 2026-12-13 · Propietario y anotar por otra persona (ADR-0741)

## No está en producción
- [ ] Pegar `20261213182000_propietario_y_anotar_por_otra_persona.sql` (tres partes, una por una) y verificar la siembra (ADR-0741).
- [ ] Publicar la web después de la base.
- [ ] Refrescar el diccionario de datos (`pnpm datos:generar:produccion`): tablas `propietarios`, `funciones_por_otra_persona` y
      `anotaciones_por_otra_persona`.

## Falta, decide Felipe
- [ ] **Anular lo anotado por error** (la plata anotada no se anula, ni la propia). Recomendado antes de usarlo mucho.
- [ ] Pagar desde el fondo de otra persona fuera de «Mis compras» (Gastos, Por pagar, Taller).
- [ ] Pasos de la guía interactiva para el selector y para «Propietarios» (las huellas están al día; las guías no lo explican).
- [ ] **Dos personas o una** (ADR-0741, «Sin decidir»): hoy quien anota por otra puede también recibir su devolución, revisar lo que él
      tecleó y aprobar su rendición.
- [ ] `/formidable` (se entiende en 5 s) y `/chaos` completo (red caída, dos pestañas a la vez): de lo de `/chaos` ya se vio en pantalla
      el doble clic al anotar una compra. En pantalla también falta «corregir» una compra o un gasto en el modo.
- [ ] El candado `pg-temp-sin-choque` no ve choques por parámetros opcionales (tarjeta propuesta).
