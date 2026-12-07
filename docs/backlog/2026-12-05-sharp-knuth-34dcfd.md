## 🧪 Las pruebas del reparto entre proveedores prueban el motor vivo (2026-12-05) — sin migración; rama `claude/sharp-knuth-34dcfd`

`scripts/pruebas/proveedor_reparto.mjs`, `proveedor_prendas_origen.mjs` y `proveedores_ventas_diarias.mjs` (ADR-0521 act. c) pegaban
`20261026194000_proveedor_reparto_entre_proveedores.sql` al empezar su transacción (y `20261024231000…` o `20261026172000…`). Pero
`20261107202000_rendimiento_reparto_por_proveedor.sql` (ADR-0622) había reescrito el reparto y sus lecturas encima de un motor,
`fn_proveedor_reparto_de(p_proveedor_id, p_ventas_desde)`, que es lo que corre producción desde el 2026-11-07. Las tres daban verde
sobre la versión de octubre.

- [x] **El diagnóstico, con md5 dentro de la transacción.** Después del repegado, `fn_proveedor_reparto()`, `fn_proveedor_prendas_base`,
  `fn_proveedores_ventas_diarias` y `fn_proveedor_tallas_sedes` ya no llamaban al motor (su cuerpo del 26-oct). En
  `proveedor_prendas_origen`, además, `fn_proveedores_rendimiento()` pasaba de `db9672fc…` (la base) a `b5cae17f…`: el cuerpo de
  `20261024231000`, sin el ritmo de `20261024234000`. Las filas no lo delatan: ADR-0622 comprobó con md5 que las dos versiones dan las
  mismas.
- [x] **Ya no pegan nada.** Corren lo que deja la base: en el CI, todas las migraciones. Siguen con ROLLBACK siempre y con todas sus
  comprobaciones de antes.
- [x] **Cada transacción dice qué versión corrió** (`scripts/pruebas/_reparto_vivo.mjs`, compartido por las tres). Escribe dos líneas:
  `motor|ok` si el motor existe y las cuatro funciones de ADR-0622 lo llaman, y `huella|<md5>`, la huella de cuerpo, security
  definer y permisos de las ocho funciones del reparto y sus lecturas. La huella tiene que ser igual a la de la base, que se toma fuera de
  toda transacción. La transacción de la llave, que tiene que fallar, corre el chequeo antes de lo que falla, y una transacción que no
  llega a escribirlo también da rojo.
- [x] **«Toda la base» con una prenda de dos proveedores.** La base del CI tiene 48 variantes en el reparto y 0 con dos o más
  proveedores, así que el «toda la base» de antes solo ejercitaba el atajo de un proveedor (n=1). Producción (solo lectura,
  2026-12-05): 141 de 3,521 tallas tienen dos o más proveedores, y 443 de 4,086 filas de venta pasan por la regla.
- [x] **Tres promesas nuevas** sobre los atajos que agregó ADR-0622:
  - El reparto de cada proveedor, `fn_proveedor_reparto_de(id, null)`, es exactamente su parte del reparto de todos (`except all` en los
    dos sentidos, sobre todos los proveedores).
  - El de «solo las ventas desde» es el reparto de todos desde ese momento, con toda su historia: el corte cae entre las dos ventas de
    después del segundo proveedor.
  - El motor (security definer) no lo ejecutan ni anon ni authenticated.
- [x] **Rojo comprobado** en una base privada con todas las migraciones y el seed:
  - (a) Repegar lo viejo pone motor y huella en rojo en las tres: motor nombra las cuatro funciones; huellas `3284318a…` y `7b8c274f…`
    contra la de la base, `6cf6f5e1…`.
  - (b) Con el #2105 aplicado, repegar `20261107202000` encima deja el motor en verde y pone la huella en rojo (base `2a2fb0b7…`,
    transacción `6cf6f5e1…`): deshacer un arreglo posterior también se ve.
  - (c) Mutante 1, `<` → `<=` en el paso del mayor resto: solo lo atrapa «toda la base» con la prenda (`ventas-descuadradas|2`; sin la
    prenda, 0).
  - (d) Mutante 2, sin el filtro de «desde» en la rama de dos o más proveedores: solo lo atrapa la comprobación nueva
    (`desde|1|1|true`).
- [x] **Ninguna promesa falla sobre la versión viva**, ni con main (motor `4c2f1fed…`) ni con el #2105 aplicado (`a4499b15…`): 16, 10 y
  9 comprobaciones en verde, en 0.4 s, 0.7 s y 0.5 s en la base privada.
- [x] **Ninguna otra prueba repega una de las ocho funciones del reparto.** La única otra migración nombrada por pruebas que menciona el
  reparto, `20261029041000`, lo hace en un comentario.
- [ ] **El #2105 está en producción y no en main.** El motor de producción tiene md5 `a4499b15…`, el de `20261205150000` (PR #2105,
  `claude/reparto-desempata-por-orden`, el desempate de `costo_inicial` por `orden`), y el de main es `4c2f1fed…`. Hasta que se
  fusione, el CI prueba la versión de main. Cuando entre, estas tres pruebas la probarán sin tocarlas, porque no pegan nada.
- [ ] **El mismo error, confirmado, en las pruebas de CLAURE.** `_deshacer_0622.mjs` vuelve a pegar entero
  `20261107171000_rendimiento_lecturas_de_tienda.sql` (`REHACER_0622`), y eso borra el parche anclado de
  `20261121173000_cifras_de_cayla_sin_ninguna_aliada.sql` (ADR-0683) en `fn_calidad`, `fn_club_compras_netas` y `fn_observatorio`.
  - Medido en la base privada, emulando el preludio de `claure_inicio_y_observatorio.mjs`: los tres md5 cambian (`fn_calidad`
    `f52950d2…` → `e4d06862…`), y el filtro vivo `where e.id <> retail.fn_empresa_casa_id() and e.cuenta_corriente_desde is not null`
    («cualquier aliada») vuelve a `where e.clave = 'claure' and e.activo …` («solo CLAURE»).
  - Usan el mismo `REHACER_0622` otras seis pruebas: `claure_analisis_y_motores`, `claure_club_y_clientes`,
    `claure_rendimiento_y_metas`, `finanzas_arranque`, `fondo_sale_al_gastarse` y `mercaderia_pagada_balance`.
  - Con el seed, que solo tiene a CLAURE como aliada, las dos versiones dan lo mismo: por eso nadie lo vio.
- [ ] **El candado que falta (sistémico).** 205 de las 557 pruebas leen alguna migración, y hay 8 ayudantes `_deshacer_*` porque
  repegar lo viejo choca con lo nuevo. Nada en el CI avisa cuando una prueba deja una función en una versión que ya no es la de la base.
  `_reparto_vivo.mjs` lo resuelve para el reparto. Generalizarlo podría ser:
  - un candado estático que cruce las migraciones que pega cada prueba con las funciones que redefine una migración posterior de main;
  - o la misma huella de antes y de después, en las pruebas que repegan.
