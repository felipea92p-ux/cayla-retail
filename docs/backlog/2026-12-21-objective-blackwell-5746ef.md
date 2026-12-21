## 🏷️ Etiquetas y rótulos desde el celular: salen en la Brother del almacén (2026-12-21, ADR-0670 act. 2026-12-21) — rama `claude/objective-blackwell-5746ef`

- [x] La cola de etiquetas y rótulos en la base: `retail.impresiones_etiquetas` + `pedir_etiquetas`, `pedir_rotulos`, `tomar_etiquetas`, `marcar_etiquetas`, `fn_etiquetas_estado` (`pnpm pruebas:cola-de-etiquetas`, 48 casos).
- [x] El celular manda desde Etiquetas de precio, la hoja «Ya están en el stock» de Recibir y Rótulos; la estación del almacén imprime sola (ventana `?ventana=etiquetas` o Mac con el ayudante que ve la Brother).
- [x] **En producción desde el 2026-12-21** (OK de Felipe, `apply_migration`, versión `20261221224525`): tabla, candados, índices, permisos y huellas de las cinco funciones verificados, idénticos al repo.
- [ ] Refrescar el diccionario para que `impresiones_etiquetas` entre (`pnpm datos:refrescar` → su consulta de 110 KB en producción → `pnpm datos:refrescar <archivo>`, `pnpm datos:generar:produccion`, `pnpm datos:comparar`, `pnpm datos:aviario`). Mientras tanto `datos:comparar` dice que sus cinco funciones son «posteriores a la foto» del 2026-12-10, sin romper nada.
- [ ] En cada almacén con Brother: abrir una vez el ERP con `/etiquetas-de-precio?ventana=etiquetas` en su Chrome con `--kiosk-printing`, quitarle la suspensión a esa computadora y probar en papel una tanda desde el celular (etiquetas, con rótulo y un rótulo suelto).
- [ ] La estación de etiquetas no tiene interruptor en pantalla para apagarla en un equipo (nace encendida, `cayla-estacion-de-etiquetas`); agregarlo si alguna vez hace falta.
- [ ] Correr `/chaos`, `/formidable` y `tema:auditar` sobre lo nuevo (no se corrieron: se probó en el navegador y con la prueba de Postgres).
