## 🔑 Cada función pregunta si la cuenta es del equipo (2026-12-23, ADR-0770) — migración `20261223220000`; rama `claude/amazing-ardinghelli-14eced`

- [x] Las 1.158 funciones que una cuenta puede llamar, llamadas de verdad como el líder y como cuatro cuentas sin acceso.
- [x] La pregunta en 31 funciones, y 9 piezas internas que ya solo llama la base. Con acceso nada cambia: 5.285 respuestas comparadas, antes y después.
- [x] La prueba `pnpm pruebas:puerta-de-cada-funcion`, con su control y la lista de las públicas a propósito.
- [x] Caso 26 de `cambio_con_comprobantes.mjs`: el barrido de las notas de crédito sigue emitiendo con la llave del servidor.
- [x] `20261223220000` pegada en producción el 2026-12-23: 40 de 40 funciones como se probaron, y al equipo le responde lo mismo que antes.
- [x] Cuando lleguen a `main` las migraciones del ADR-0758 y del ADR-0762: vaciar `EN_CAMINO` de la prueba (ella misma avisa) y no seguir por la
      puerta en la cobertura de `campanas_firma_barata.mjs` y `tienda_huellas.mjs`, como ya hace `tienda_catalogo_version.mjs`. Las dos coberturas
      llegaron con el PR; `EN_CAMINO` se vació el 2026-12-24 (rama `claude/fotos-danadas-solo-equipo-f5df2a`).
