# Backlog — Producción: lo que pagué, lo que usé, a dónde va (ADR-0707)

Hecho: 1a (la cuenta de «lo que pagué») y 1b (la hoja de compra pregunta el total), 2026-12-11. Sin migración.

Pendiente, en orden:

- [ ] Probar la hoja 1b con Claudia sola, con el caso del lino (S/ 4,319 entre 54, 75, 74 y 75 m), antes de la primera migración.
- [ ] 2 · La base recibe el importe por línea y guarda «¿te van a dar factura?» y «Ya tengo el papel» (migración; espera el OK de Felipe).
- [ ] 3 · La encargada del Taller anota la compra completa (permisos; espera el OK de Felipe).
- [ ] 4 · Corregir una compra por pantalla, con deshacer, y arreglar los datos malos (el lote «1 m a S/ 4,319», el lino como saldo inicial, la tela a S/ 0.34).
- [ ] 5 · En la orden: «¿Qué usó esta orden?», avíos menudos como gasto directo y «Lo que costó».
- [ ] 6 · Pasar al stock por tandas con costo estimado; frenar «Anular» con prendas ya pasadas; avisar cuando dos personas editan la misma orden.
- [ ] 7 · Reparto por sede (total por sede, tallas solas). Revisar contra ADR-0730 y ADR-0734, que llegaron después.
- [ ] 8 · Resumen solo con lo que fabrica el Taller (por categoría), tope de la cantidad sugerida y fecha de entrega editable.
- [ ] 9 · «Ponerse al día» en una sola hoja.
- [ ] El lote entra con la fecha de hoy aunque la compra sea de otro día: decidirlo junto con «qué lote se consume».
- [ ] Releer ADR-0707 contra el PR #2131 (el Taller como unidad de negocio, ADR-0733, 0734 y 0738) cuando se fusione: se escribió antes.
- [ ] Al registrar con la hoja vacía, el cursor va a «Cantidad» y no al combo que falta, y su error queda bajo «Agregar otra tela o avío» (auditoría del 13-dic, media 3).
- [ ] El interruptor apagado mide 1,1:1 contra su fondo (auditoría del 13-dic, media 4): es la pieza `<Interruptor>`, se decide para toda la familia.
