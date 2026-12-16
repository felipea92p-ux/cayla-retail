## 🔎 Vender: el buscador filtra las tarjetas (2026-12-14, ADR-0744) — solo web, sin migración; rama `claude/optimistic-wiles-9ada45`

- [x] Maqueta aprobada por Felipe (`docs/maquetas/vender-buscador-tarjetas-2026-12/`).
- [x] Reglas con sus pruebas: palabras en cualquier orden, tarjetas de la búsqueda, Enter que no adivina.
- [x] Probado en local con prendas de ejemplo, en escritorio y a 375 px: buscar, Enter, código a mano, lector, chip y hoja de la prenda.
- [x] `/milimetro auditar /vender` (`docs/milimetro/auditorias/2026-12-14-vender-buscador-tarjetas.md`): 1 grave corregida, 1 media abierta.
- [ ] Ligar el motivo de «Solo con stock» apagado (`<Interruptor>` sin `aria-describedby`; toca `components/ui/`, lo mira Dynamic).
- [ ] `guias:recorrer vender` en un banco con datos.
- [ ] Probarlo con el catálogo real de TRU (unas 1.500 prendas) y el lector en la tienda.
