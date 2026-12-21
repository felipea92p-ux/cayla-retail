## 2026-12-14 · El día de la compra al anotar en «Mis compras»

- [ ] Pegar en producción `supabase/migrations/20261215000000_mis_compras_fecha_del_papel.sql` **antes** de fusionar (sin él, elegir otro día da error; anotar con hoy sigue igual).
- [ ] Después de pegar: refrescar el diccionario (`pnpm datos:generar:produccion`, con un volcado nuevo).
- [ ] Antes de cerrar un mes, que Compras complete los papeles fechados en él: su pago lleva la fecha del papel.
- [ ] Un papel anotado por bolsa todavía no se puede completar (`completar_papel_compra` responde `papel_sin_prendas`: faltan los pasos 2 y 3 del ADR-0721). Para que una compra cuya mercadería ya llegó entre a los libros, se anota prenda por prenda en `/compras/mi-plata/compra` y se une con su recepción.
- [ ] No se puede corregir la fecha de un papel ya anotado; si hace falta, es un cambio aparte.
