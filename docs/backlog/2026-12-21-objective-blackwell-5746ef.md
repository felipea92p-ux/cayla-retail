## 🏷️ Etiquetas y rótulos desde el celular: salen en la Brother del almacén (2026-12-21, ADR-0670 act. 2026-12-21) — rama `claude/objective-blackwell-5746ef`

- [x] La cola de etiquetas y rótulos en la base: `retail.impresiones_etiquetas` + `pedir_etiquetas`, `pedir_rotulos`, `tomar_etiquetas`, `marcar_etiquetas`, `fn_etiquetas_estado` (`pnpm pruebas:cola-de-etiquetas`, 48 casos).
- [x] El celular manda desde Etiquetas de precio, la hoja «Ya están en el stock» de Recibir y Rótulos; la estación del almacén imprime sola (ventana `?ventana=etiquetas` o Mac con el ayudante que ve la Brother).
- [ ] **No está en producción:** pegar `supabase/migrations/20261221215000_cola_de_etiquetas.sql` (una sola parte, con el OK de Felipe) y después `pnpm datos:generar:produccion` + `pnpm datos:comparar` para que `impresiones_etiquetas` entre al diccionario.
- [ ] En cada almacén con Brother: abrir una vez el ERP con `/etiquetas-de-precio?ventana=etiquetas` en su Chrome con `--kiosk-printing`, quitarle la suspensión a esa computadora y probar en papel una tanda desde el celular (etiquetas, con rótulo y un rótulo suelto).
- [ ] La estación de etiquetas no tiene interruptor en pantalla para apagarla en un equipo (nace encendida, `cayla-estacion-de-etiquetas`); agregarlo si alguna vez hace falta.
- [ ] Correr `/chaos`, `/formidable` y `tema:auditar` sobre lo nuevo (no se corrieron: se probó en el navegador y con la prueba de Postgres).
