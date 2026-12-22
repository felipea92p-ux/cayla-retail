## 🏷️ El `<Chip>` se lee en oscuro sobre cualquier vidrio (2026-12-21, ADR-0596 act. 2026-12-21 (b); sigue al «No medido» del PR #2163) — solo web, sin migración; rama `claude/upbeat-swirles-5f4158`

- [x] Medido en el ERP local, en oscuro: 110 pantallas y 107 escenarios con hojas, cajones y listas, el peor caso compuesto por receta y una lámina con las piezas reales
  (`docs/milimetro/auditorias/2026-12-21-chip-en-oscuro-sobre-vidrio.md`). El chip con lente de color no pasaba 4,5:1 sobre casi ningún vidrio.
- [x] Felipe eligió mirando la opción A (la lente sobre la página): la regla oscura de la lente en `apps/web/app/estilos/vidrio/pantalla.css`.
  Medido otra vez: 0 de 152 lugares bajo 4,5:1 (antes 26 de 159; el peor pasa de 3,38 a 5,04); Vender a 375 px, 5,53 en oscuro y 5,62 en claro.
- [x] Candado en `lib/vidrio-contraste.test.ts` («el chip de estado se lee sobre cualquier vidrio, en oscuro»): falla con la lente de antes.
- [ ] **Dynamic:** cambiar su chip igual (`vidrio/pantalla.css` se mira, no viaja solo).
- [x] **Aparte, visto de paso:** en Finanzas ▸ Dinero, el globo de la guía (`aside.guia-oferta`) tapaba los chips «Sin cuenta» de la tabla de medios.
  Arreglado el 2026-12-22 en la rama `claude/guia-oferta-no-tapa` (`docs/backlog/2026-12-22-guia-oferta-no-tapa.md`).
