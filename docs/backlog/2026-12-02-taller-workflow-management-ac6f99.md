## 🧵 Taller: almacén ordenado y primer reparto a sedes (2026-12-02, ADR-0730) — rama `claude/taller-workflow-management-ac6f99`

Investigación: `docs/investigacion/2026-12-02-taller-produccion-y-almacen/`. Decisiones de Felipe (20 preguntas): ADR-0730. Las cifras son del
2026-12-02: se vuelven a medir antes de construir cada paso.

- [x] Flujo actual medido en producción (solo lectura): `00-flujo-actual.md`.
- [x] Investigación de afuera (Odoo, Katana, MRPeasy, SAP, Business Central, AIMS360, Oracle Retail Allocation, Nextail, Zara, ApparelMagic, Uphance) e informe.
- [x] 20 preguntas a Felipe, decisiones en ADR-0730.
- [x] **Paso 1 (2026-12-03):** «Pasar al stock» se llama «Guardar en el almacén del Taller» (botón, hoja, chip, tramo «Listas para guardar», avisos, guía y su huella) y se ofrece también en el último paso de la ruta (`GuardarEnElAlmacen`, `ofreceGuardarEnElPaso`). «N días sin moverse» sube de 4 a 7 (Felipe: «Súbela a 7»). Pruebas verdes (997 archivos), tipos y lint limpios.
- [x] **Paso 1, en el navegador (2026-12-03, local, sede Taller, 1440 y 375 px):**
  - Con el OK de Felipe, a la OP-379 se le anotó «Terminé 15» en Corte, Costura y Acabado desde la pantalla, en la base local. Al terminar Acabado, el paso abierto dice «Todos los pasos están hechos.» y ofrece «Guardar en el almacén del Taller»; la cabecera también lo ofrece.
  - La hoja abre con «¿Guardamos las prendas en el almacén del Taller?» y el botón «Guardar 15 en el almacén», y frena por la tela no declarada. Se cerró con Escape: no se guardó nada.
  - En la lista se ven el tramo «Listas para guardar» y el chip «Lista para guardar». La OP-110 dice «Guardada en el Taller» y ofrece «Revertir el cierre».
  - Arreglo de esta pasada: la frase de la hoja eran dos oraciones con un punto en medio; ahora es una («…en el almacén del Taller, sin ir todavía a ninguna sede, y cada talla queda en Movimientos»).
  - Para que `next dev` no se colgara, la caché vieja se apartó a `apps/web/.next/dev-apartada-2026-12-03`; se puede borrar.
  - El único error de consola es local y sin relación: `fn_reglas_de_precio` no existe en esta base.
  - Para el paso 2: «Atrasada» ya se dibuja cuando una orden tiene fecha (la OP-379 local, «era el dom 15 nov»). Lo que falta es proponer la fecha al abrir.
- [x] **Paso 2 (2026-12-03):** «Fecha de entrega» llega llena con hoy más lo que tarda el Taller (`lib/orden-entrega-reglas.ts`: mediana de la apertura al guardado de las últimas 10 órdenes para vender; en producción, 9 días; sin historia, 10 «Estimado»). Se cambia, no se quita. «Atrasada» ya existía. Visto en local (Nueva orden, nivel 2: «Estimado: 10 días», 13-dic).
- [x] **Paso 3 (2026-12-03), en la web:**
  - El Ploteo sin marcar ya no frenaba en la base; en la pantalla escondía «Guardar» del último paso. Ahora la ruta no lo abre solo y dice «Sin marcar» (`hitoQuedoAtras`). Cubierto con pruebas; no se vio en el navegador porque la base local no tiene una orden con Ploteo (crearla escribe en la base local).
  - «Existe también» al dar de alta un proceso, en el catálogo y en «Otro proceso…». Visto en local: «Ojal y botón» muestra «Ojales y botones» y frena el alta (no se guardó nada).
- [x] **Paso 3, en producción (2026-12-03, con el OK de Felipe, desde la pantalla):** los ojales van después de coser (Felipe), así que en la OP-7 se quitó «Ojal y botón» y se agregó «Ojales y botones» (en el Taller, entre Costura y Planchado), y «Ojal y botón» quedó apagado en Servicios y tarifas. Verificado en la base: la ruta de la OP-7 es Ploteo, Corte, Habilitado, Costura, Ojales y botones, Planchado; ninguna orden usa ya `ojal_y_boton`; tres filas en Actividad (`produccion_paso_quitado`, `produccion_paso_agregado`, `proceso_guardado`). No se anotó en la ficha de Short Linen que lleva ojales: «Recordar en la ficha del modelo» se dejó sin marcar porque no se había pedido.
- [ ] **Paso 4:** primer reparto de un modelo nuevo: Trujillo y Arequipa según la venta de la categoría en cada sede, al menos 1 por talla y color, ~30 % de reserva en el Taller, Lima si sobra; Felipe aprueba y se crea el traslado.
- [ ] **Paso 5 (confirmar antes, cambia la base):** reserva del almacén del Taller con dueño y fecha; repone a la sede que se queda sin tallas y pregunta a los 21 días.
- [ ] **Paso 6 (confirmar antes, dinero y SUNAT):** venta al por mayor, sedes propias primero. Antes: el RUC del Taller con el contador.
- [ ] **Operativo, sin sistema:** guardar la OP-6 (156 prendas) en el almacén del Taller; repartir las 139 prendas quietas; confirmar con Arequipa el traslado «en tránsito» desde el 17-sep.
- [ ] **Por confirmar con el Taller:** si el Ploteo se hace siempre o a veces.
