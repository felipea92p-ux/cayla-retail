## 2026-12-13 (El candado de ayudantes `pg_temp` ve también la llamada ambigua)
Qué hice: `pnpm migraciones:pg-temp` ahora se pone rojo cuando dos ayudantes del mismo nombre aceptan la misma llamada porque el más largo trae DEFAULT. Solo scripts, pruebas y notas; no toca la base ni ninguna migración.
Por qué así: Postgres falla con `42725 is not unique` solo cuando todas las migraciones corren en una sesión, y el CI de un PR aplica las nuevas una por sesión: salía verde y habría roto `main` al fusionar.
Felipe se lleva: el aviso llega en el PR, nombrando los dos archivos, en vez de en el PR siguiente de otra persona.
