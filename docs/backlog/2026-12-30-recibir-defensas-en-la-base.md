## 🧾 Recibir: lo que cuidaba solo la pantalla lo cuida también la base (2026-12-30, ADR-0781) — rama `claude/recibir-defensas-en-la-base`

- [x] Migración `20261230221000_recibir_defensas_en_la_base.sql`, pegada dos veces seguidas en local sin error. Sus siete anclas aparecen una sola vez en las funciones de producción
  (leído el 2026-12-30, sin escribir nada).
- [x] `pnpm pruebas:recibir-defensas`: 47 de 47. Sin la migración fallan 32, que es lo que la migración arregla.
- [x] En el navegador, en local: el precio no queda si el stock falla y entra con él al segundo toque; una respuesta perdida no duplica el stock; una pantalla atrasada no vuelve a
  repartir lo que ya entró; «Anular» frena si alguien contó con la hoja abierta y relee; una línea nueva con la respuesta perdida no se crea dos veces; la portada dice «1 dañada aparte».
- [x] **EN PRODUCCIÓN desde el 2026-12-30, con el OK de Felipe.** Las cuatro funciones quedaron iguales a las probadas en local (md5 de su definición; en
  `cancelar_recepcion_envio`, md5 sin comentarios: producción ya la tenía sin cinco líneas de comentario del repo). `llevar_al_stock_con_precio` sin permiso para `anon`.
  La portada leyó los 37 envíos de Trujillo en 0,18 s, todos con su dato de dañadas. Diccionario al día (2552 huellas iguales a producción).
- [ ] **Fusionar después de #2218.** Cuando #2218 esté en `main`: «Update branch» una vez, esperar el verde y sacar este PR de borrador.
- [ ] **Si algún día se repega** `20261229233000`, `20261013171000` o `20261103173000`, repegar `20261230221000` después: son reemplazos sobre la función viva y el repegado los quita.

No cambiado, lo decide Felipe:
- [ ] El precio nuevo se mide contra el costo de catálogo de antes, no contra el que entra. La pantalla avisa «Pierdes S/ X» y deja seguir.
- [ ] Un reintento con el mismo código y otro precio responde «ya había entrado» y deja el precio de la primera vez. La pantalla lo dice.

Sin probar:
- [ ] iPhone y Safari de verdad, y dos aparatos reales a la vez (se armó en orden, en una transacción, y en el navegador cortando la respuesta).
- [ ] «Anular» desde la lista de envíos (el botón del envío vacío de hace días): se probó desde dentro del envío, que usa la misma hoja.
- [ ] «Sin marca» en «Cerrar los N» en pantalla: mi banco no tiene un envío así. Lo cubre la base (caso P1).
