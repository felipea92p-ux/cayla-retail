## «Ajustar stock» avisa de un envío abierto (2026-12-16) — con migración; rama `claude/sweet-yalow-c0b57d`

- [x] Aviso en la planilla y en la ventana completa al restar una prenda que entró por una tanda vigente de un envío abierto de la sede.
- [ ] **POR PEGAR en producción:** `supabase/migrations/20261217015000_envios_abiertos_de_las_prendas.sql` (una parte, una función; sin ella la web no muestra el aviso y «Ajustar» funciona igual).
- [ ] Después de pegarla: refrescar el diccionario (`pnpm datos:generar:produccion`, `pnpm datos:comparar`).
- [ ] **Sin resolver:** si la tanda ya no está entera en el almacén, `corregir_salida` la rechaza y el envío sigue contando lo que se restó con Ajustar. El 2026-12-16 en producción: 174 de 218 tandas vigentes. Falta decidir cómo se le descuenta a un envío lo que ya salió.
- [ ] No avisa de lo que entró al cerrar un envío que después se reabrió (Recibir tampoco lo deshace; el 2026-12-16 no había ninguno abierto así).
