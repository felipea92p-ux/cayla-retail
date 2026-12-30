## Recuperación y copia de fotos (2026-12-29) — rama `claude/recuperacion-y-copia-de-fotos`, ADR-0783

### Hecho
- [x] Copia de fotos incremental, verificable y con vuelta; nunca borra ni pisa. 22 pruebas y un ensayo contra un Storage de verdad, en local.
- [x] Paso a paso de recuperación (`docs/datos/16-RECUPERACION.md`) y sus tres consultas, con `pnpm pruebas:recuperacion-consultas` en el CI.

### Falta
- [ ] **Felipe:** la primera copia. Una llave secreta `copia-fotos` y un disco externo (sección 5 del capítulo 16).
- [ ] **Felipe:** el primer ensayo con un respaldo real, en una mañana tranquila (~US$ 0,33 por 4 horas; se borra al terminar), y llenar la tabla.
- [ ] **Felipe:** mirar en Database ▸ Backups la fecha de la última copia y si hay PITR.
- [ ] Decidir si la copia de fotos corre sola en la nube (Cloudflare R2 u otro). Hoy, si nadie la lanza, envejece en silencio.
- [ ] Sacar la base de Supabase cada cierto tiempo: hoy, si el proyecto desaparece, desaparecen sus respaldos.
- [ ] Decidir si se copian también los documentos de Dynamic (contratos, boletas, expedientes; ~87 MB).
- [ ] Con la contadora: cómo se registran las ventas del hueco entre el respaldo y el problema, sin emitir otra boleta.
