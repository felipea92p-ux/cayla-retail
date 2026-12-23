## 🏦 Depósito de la máquina: guardar sin sorpresas (2026-12-23) — migración 20261223213000; rama `claude/deposito-sin-medias-guardado`

- [x] Por días, `registrar_abono_pos` no guarda si los días marcados suman otra cosa que lo que la hoja mostró (`cobrado_cambio`); la hoja vuelve a leer y conserva lo marcado. Prueba: `pnpm pruebas:deposito-guardado`.
- [x] El mismo envío con otro contenido se rechaza (`token_reusado`) en el depósito por días y por pagos, en Pagar a SUNAT, en la planilla y en retiros; un depósito deshecho ya no vuelve como recién hecho. El doble clic devuelve lo mismo que antes.
- [ ] Pegar la migración 20261223213000 en producción (con el OK de Felipe). Va después de la 20261223194000 o antes: no dependen.
- [ ] «Cuadrar depósitos» (`cuadrar_deposito_maquina`, `reemplazar_deposito_estimado`) devuelve el resultado anterior para el mismo envío sin comparar el contenido. No se tocó.
