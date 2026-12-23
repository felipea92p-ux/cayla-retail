## 🏦 Cuadrar depósitos: no dar por guardado otro envío (2026-12-23) — migración 20261223222000; rama `claude/cuadrar-depositos-sin-medias`

- [x] `cuadrar_deposito_maquina`: el mismo envío devuelve lo de siempre; con otra máquina, otros días u otro neto se rechaza (`token_reusado`), y un depósito deshecho ya no se anuncia como recién cuadrado. Prueba: `pnpm pruebas:cuadrar-mismo-envio`.
- [x] `reemplazar_deposito_estimado`: un estimado ya cambiado solo se «repite» si el monto, la fecha y la nota son los guardados (`ya_reemplazado`), también desde otra hoja u otra persona. Misma prueba.
- [x] La web muestra el aviso, pone al día lo de atrás y, tras un cuadre con respuesta, estrena llave para esa máquina.
- [ ] Pegar la migración 20261223222000 en producción (entera, se puede pegar dos veces): espera el OK de Felipe. Las dos funciones de producción eran iguales a las del repo el 2026-12-23.
