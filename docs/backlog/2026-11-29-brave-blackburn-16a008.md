## 🎯 Cuánto acierta el plan de campaña (2026-11-29, ADR-0695) — construido, sin migración; rama `claude/brave-blackburn-16a008`

### Hecho

- [x] `medirAcierto` (sesgo, WMAPE, piso del azar Poisson, mínimo 30, agotadas aparte) con su prueba.
- [x] `aciertoDelPlan` + `textosDelAcierto` en Resultados, con su prueba; la sección `AciertoDelPlan` bajo el cierre y la nota en curso.
- [x] Paso de la guía interactiva de Resultados; `/milimetro` (0 graves) y `/formidable` rápido.

### Sin hacer (dicho sin adornos)

- [ ] **Verla con datos reales:** ninguna campaña con plan terminó; «Diciembre 2026» cierra el 31 dic (una sola categoría con plan al 2026-11-23).
- [ ] **Prueba ciega y con una colaboradora** cuando cierre esa campaña (ver `docs/formidable/plan-resultados-acierto.md`).
- [ ] **Medir el motor de demanda de Producción** (`lib/demanda-reglas.ts`, sección 5): Felipe decidió no mostrarlo en Nueva orden. Si se
      retoma, sin migración (lectura de 56 días − la de 28) y solo donde el motor habla (hoy AQP, desde el 2026-11-13).
