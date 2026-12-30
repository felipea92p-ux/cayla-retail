## 2026-12-29 (Las fotos ya tienen cómo copiarse fuera de Supabase, y la recuperación está escrita y ensayada)
Qué hice: `pnpm fotos:copiar`, `fotos:verificar` y `fotos:devolver` (ADR-0783), y `docs/datos/16-RECUPERACION.md` con sus tres consultas para pegar. Lo
ensayé entero en local: volqué una base de ejemplo, la levanté en un proyecto vacío y le devolví 1 256 fotos.
Por qué así: el respaldo diario de Supabase trae la lista de fotos, no las fotos (4 900 archivos, 4,5 GB). Una carpeta en un disco no pide cuenta ni pago, y
se entiende aunque el repo no exista. Un proyecto restaurado dice que tiene todas las fotos y no tiene ninguna: por eso la vuelta abre cada una.
Felipe se lleva: nada de esto protege hasta la primera copia (una llave nueva y un disco externo) y el primer ensayo con un respaldo real (unos US$ 0,33
por 4 horas). La copia no corre sola, y la base sigue sin copia fuera de Supabase.
