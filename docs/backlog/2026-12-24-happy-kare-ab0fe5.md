## 🔎 La revisión diaria mira también las políticas de archivos de Retail (2026-12-24, ADR-0251) — migración `20261224200000`; rama `claude/happy-kare-ab0fe5`

- [x] `deriva.sql` y `retail.huellas_catalogo` suman las políticas de `storage.objects` de Retail. Las de Dynamic siguen afuera.
- [x] «SQL pegado» reconoce una migración que solo cambia una política de archivos. Probado con `20261224192000`: ✗ sin pegar, ✓ contra la
      producción de hoy (solo lectura).
- [ ] **POR PEGAR:** `20261224200000` entera en el SQL Editor, con las tiendas cerradas. Correr su verificación, marcar la
      casilla y fusionar enseguida. Después, Actions ▸ «Deriva diaria» ▸ Run workflow debe salir en verde.
- [ ] `huellas_catalogo` tarda 1,2 s en promedio en producción y su peor vuelta fue de 2,9 s; la llave pública se corta a los 3 s. Un día
      lento, la revisión y «SQL pegado» dirían «no se pudo leer producción». No viene de este cambio (suma entre 3 y 6 ms). Trabajo aparte.
