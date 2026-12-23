## 🏦 Cuadrar depósitos: no dar por guardado otro envío (2026-12-23) — migración 20261223222000; rama `claude/cuadrar-depositos-sin-medias`

- [x] `cuadrar_deposito_maquina`: el mismo envío devuelve lo de siempre; con otra máquina, otros días u otro neto se rechaza (`token_reusado`), y un depósito deshecho ya no se anuncia como recién cuadrado. Prueba: `pnpm pruebas:cuadrar-mismo-envio`.
- [x] `reemplazar_deposito_estimado`: un estimado ya cambiado solo se «repite» si el monto, la fecha y la nota son los guardados (`ya_reemplazado`), también desde otra hoja u otra persona. Misma prueba.
- [x] La web muestra el aviso, pone al día lo de atrás y, tras un cuadre con respuesta, estrena llave para esa máquina.
- [x] Migración 20261223222000 en producción el 2026-12-23 con el OK de Felipe: las dos funciones quedaron con las huellas esperadas (`26bc1088…` y `a9094e0c…`), con los mismos permisos.
