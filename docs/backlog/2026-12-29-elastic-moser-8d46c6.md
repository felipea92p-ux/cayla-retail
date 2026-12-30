## 🧾 Recibir mercadería en tres toques (2026-12-30, ADR-0781) — web y tres migraciones; rama `claude/elastic-moser-8d46c6`

- [x] Portada, mesa, «¿Cuál es?», prenda nueva, colores y tallas, cierre, envío cerrado y cerrar juntos. Probado en local con la cuenta del Admin y la de la tienda, de 360 a 1920 px,
  claro y oscuro, y en el motor de Safari. Auditoría: `docs/milimetro/auditorias/2026-12-30-recibir-en-tres-toques.md`.
- [x] Prueba ciega con la cuenta de la tienda: terminó a la primera en 19 toques (antes, 35). Lo que la detuvo se arregló: `docs/formidable/recibir-en-tres-toques.md`.
- [x] «Prenda nueva» después de que Felipe la probó (2026-12-30): nombres libres, tejido y patrón a la vista con «Todos», «Foto con el celular» y el «?» de «Costo».
- [ ] **POR PEGAR en producción, con el OK de Felipe,** enteras y en este orden: `20261229233000_la_portada_de_recibir_en_una_lectura.sql`,
  `20261230045000_precio_al_recibir_sin_repartir_todo.sql` y `20261230193000_foto_de_la_prenda_nacida_en_el_envio.sql`. Al 2026-12-30 las funciones que parchan la segunda y la tercera son
  idénticas en producción (md5 `1f38a10a8b7bbac6009c107c63d1469a` y `99e72eca7bdee3947b775e85a278d455`). Sin la primera, la portada lee como antes; sin la segunda, llevar una parte de lo contado
  con precio nuevo se rechaza; sin la tercera, la primera prenda nueva de cada categoría se crea sin su foto y un aviso lo dice. Después: `pnpm datos:refrescar` para el diccionario.
- [ ] **Decide Felipe:** dos personas contando la misma prenda. Hoy gana la última y la pantalla dice qué talla revisar. Propuesta: juntar talla por talla y avisar solo si tocaron la misma.
- [ ] **Sin probar:** una colaboradora de verdad, un iPhone de verdad, la cámara de «Leer etiqueta», la impresora de etiquetas, «Papeles» en un envío que los tenga y «Corregir el proveedor» desde la mesa.

Observado y no tocado:
- [ ] Un envío «En camino» conserva la cara de antes.
- [ ] La pestaña «Cerrados» lee los 50 últimos (`TERMINADOS_MAXIMO`, `lib/por-terminar-reglas.ts`): al pasar de ahí, los viejos no se encuentran.
- [ ] «Bajar al piso» corta el ejemplo de su buscador a 360 px (`BajarAlPisoForm.tsx`). Conviene correr `textos:cortados` en el resto del ERP.
- [ ] El panel de «Filtros» de la lista no se cierra con Escape si se eligió con el mouse.
- [ ] Quedan «·» y café en piezas de Recibir que no se tocaron (`ComoSeCerro`, `FormularioRecepcion`, `TarjetasRecepcion`, `HojaPrenda`).
