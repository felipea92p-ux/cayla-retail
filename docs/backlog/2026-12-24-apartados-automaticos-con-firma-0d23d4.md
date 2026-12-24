## 🔏 Lo que el sistema mueve solo queda escrito como del sistema (2026-12-24, ADR-0776) — rama `claude/apartados-automaticos-con-firma-0d23d4`

- [x] Los tres procesos que sueltan prendas solos (apartado con adelanto vencido, apartado simple vencido, pedido web sin pagar) lo declaran en
      `retail.movimientos_automaticos`, en la misma operación. INV-10 acepta lo declarado y marca lo demás.
- [x] Movimientos (el detalle y el Excel) dice siempre quién lo hizo: la persona, «Automático» o «Sin responsable».
- [x] Las notas nuevas de una liberación dicen «el cliente».
- [x] `pnpm pruebas:movimientos-automaticos` (38 casos), rota a propósito de cuatro maneras; INV-10 ganó su autoprueba en `/chaos`.
- [ ] **`20261224193000_lo_que_mueve_el_sistema_queda_escrito.sql` no está en producción.** Se pega con las tiendas cerradas y el OK de Felipe, en una
      sola parte. Después, `supabase/migrations/verificar-20261224193000.sql`: las diez filas tienen que decir «ok».
- [ ] A la mañana siguiente de pegarla: el vigía da INV-10 en «limpia», y el primer apartado que venza sale como «Automático» en Movimientos.
- [ ] Refrescar el diccionario de datos en el siguiente volcado (una tabla nueva).
- [ ] La Actividad todavía escribe «la clienta» en sus líneas de apartados (`fn_actividad_separacion`): «se liberó solo el apartado … de la clienta».
      Es otra función y otra pantalla (ADR-0288 act. k).
