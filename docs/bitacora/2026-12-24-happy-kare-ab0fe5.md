## 2026-12-24 (La revisión diaria de producción mira también quién sube y quién ve los archivos)

Qué hice: la comparación de cada mañana entre producción y `main` suma las políticas de archivos de Retail (`deriva.sql` y la migración
`20261224200000`): hoy son 15. Las de Dynamic siguen afuera. «SQL pegado» ya reconoce una migración que solo cambia una de esas políticas.

Por qué así: entran con la misma regla que las demás políticas y con una clave propia, así que ninguna otra línea cambia. También cuenta una
política que no nombre ningún bucket, porque abre los de Retail. La consulta vive en dos lugares, el repo y producción, y tienen que decir lo
mismo: por eso la migración se pega justo antes de fusionar (ADR-0251, act. 2026-12-24).

Felipe se lleva: si alguien cambia en el panel quién puede subir o ver una foto, la revisión siguiente avisa. Antes decía «igual». Falta
pegar la migración, con las tiendas cerradas.
