## 📦 «Llevar al stock»: que equivocarse se corrija solo (2026-12-07) — cambio 1 construido; rama `claude/happy-aryabhata-f91c30`

El detalle, las cifras y las notas están en `docs/formidable/recibir-salida-anticipada.md` (re-análisis 2026-12-07).

- [x] **1. Corregir sin empezar de nuevo** (Felipe: «solo el 1»): lo último que entró a la vista, motivo con seis botones y la tabla
  precargada. Solo pantalla (ADR-0608 act. 2026-12-07).
- [ ] Probarlo con una colaboradora real en la tienda, y en un mes contar los motivos de `corregida_motivo` para decidir 2 y 3.
- [ ] **Decide Felipe — 2. Ver lo que entra antes de apretar**: fila y talla marcadas, color y talla en grande en la confirmación. Solo pantalla.
- [ ] **Decide Felipe — 3. Precio y etiquetas sin deshacer**: toca una función de dinero (`cambiar_precios_en_recepcion`).
- [ ] **Mirar en el piso** las prendas cuyo precio cambió en las 24 h posteriores a su tanda (16 casos, sin verificar): pueden tener la etiqueta vieja.
- [ ] Aparte: tallas «Estándar» mezcladas con tallas reales (unas 22 prendas), colores con nombres parecidos, la tabla de tallas a 375 px y el
  «S/ 0.00» del precio mientras carga.
- [ ] Salió al construir el 1, de antes y sin tocar:
  - `corregir_salida` no devuelve el costo que quedó en la línea del envío si ese costo estaba mal (toca dinero: lo decide Felipe).
  - Si la pantalla no puede releer tras otra acción, sigue mostrando la lectura vieja sin decirlo.
  - A 375 px la hoja de tallas crece con el primer «+» y el botón se mueve; la matriz se desplaza de costado (el encabezado oculto «Quitar»
    se sale de `.rc-matriz-caja`); el título largo de una hoja toca la ×.
  - En todo el ERP: un doble clic en un botón fuera de la hoja la abre y la cierra al instante.
  - Textos: «Faltan 1 por repartir», «1 de Top Flores ya están en el stock», y los «·» que quedan en Recibir.
