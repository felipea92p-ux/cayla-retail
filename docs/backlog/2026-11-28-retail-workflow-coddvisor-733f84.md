## 🔒 Producción pide el módulo y, sin sesión, solo cinco funciones (2026-11-28, ADR-0722) — PR #2069, migración EN PRODUCCIÓN

### Hecho

- [x] **N.º 21:** `abrir_produccion` y `abrir_produccion_con_modelo_nuevo` sin EXECUTE para `authenticated`, `anon` ni PUBLIC.
- [x] **N.º 22:** `cerrar_produccion`, `anular_produccion`, `revertir_produccion`, `set_etapa_produccion`, `registrar_consumo_insumo`,
  `devolver_insumo_de_produccion` y `recibir_insumo` llaman a `fn_produccion_exigir_operar`.
- [x] **N.º 33:** sin sesión, solo `fn_club_pagina`, `fn_club_puntos_vigentes`, `fn_club_textos_legales`, `fn_salud` y
  `huellas_catalogo`, como producción. Las funciones nuevas se cierran en su migración (`revoke … from public, anon`).
- [x] Prueba `pruebas:candado-produccion-y-anon` (13/13) en el CI, con control que deshace el arreglo y muestra el hueco.

### Pendiente

- [x] **`20261128233000` pegada en producción** (2026-11-28, con el OK de Felipe, antes de fusionar): una transacción por el conector;
  su comprobación pasó y una lectura aparte dio las siete funciones con el módulo, las dos de abrir cerradas a la sesión, 5 para `anon`,
  83 para `tienda_web` y 1 287 para `authenticated` (antes 1 289). El volcado de `docs/datos/generado/` no cambia: guarda firmas, no
  cuerpos ni permisos.
- [ ] El N.º 23 de la auditoría (traslados, conteos, ventas, apartados, cambios y devoluciones no preguntan el módulo en la base) sigue
  abierto.
