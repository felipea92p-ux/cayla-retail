## 🔔 Los avisos que no se alcanzaban a leer (2026-12-16, ADR-0146 act.) — solo web, sin migración; rama `claude/friendly-proskuriakova-b3a429`

- [x] Medido antes y después con un observador sobre la pila: Vitrina, Proveedores y Procesos del Taller, de 1 ms a 4–7 s; el «Deshacer» viejo no vuelve tras una segunda acción.
- [x] Regla única en `lib/avisos-reglas.ts` (`vigilarSiSeVio`), con pruebas que fallan sin el arreglo.
- [ ] **Sin medir:** el resto de pantallas que juntan aviso y refresco (hasta unos 185 archivos, por cercanía de líneas); comparten el mecanismo.
- [ ] CAYLA Dynamic: llevar a mano `components/ui/Avisos.tsx` y `lib/avisos-reglas.ts`.
- [ ] Cuando entre el PR #2142: `lib/useRefrescarYAvisar.ts` y `refrescarYAvisar` de Sellos ya no son necesarios (no estorban); decidir si se retiran.
