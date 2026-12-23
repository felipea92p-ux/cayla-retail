## 📦 Cerrar envíos sin aviso sin fricción e Ingresos por envío (2026-12-22, ADR-0752) — construido; SQL en producción; falta fusionar; rama `claude/shipment-closure-income-org-abe437`

**Estado (2026-12-22):** las partes 1, 2 y 4 están construidas y probadas en local, un commit cada una. **Las dos migraciones están en
producción desde el 2026-12-22;** la web sale al fusionar. La parte 3 sigue sin decidir. Cómo quedó y en qué cambió frente al plan de abajo: `docs/adr/0752-…md`, «Cómo quedó» (manda sobre el plan).

### Falta

- [x] PR #2174, abierto con `/abrir-pr`.
- [x] Pegadas en producción el 2026-12-22 con el OK de Felipe: `20261222195000` y después `20261222200000`. Cada función nueva tiene la huella del
  archivo, y las cuatro que se cambiaron solo tienen el cambio.
- [ ] Refrescar el diccionario (`pnpm datos:refrescar`, `pnpm datos:generar:produccion`, `pnpm datos:comparar`): necesita Docker, que ese día no respondía.
- [ ] Medir el contraste de Ingresos en oscuro: `tema:auditar` con los escenarios `movimientos.ingresos`, `.envio` y `.detalle`.
- [ ] Al fusionar, mirar los envíos sin aviso abiertos: 12 de los 14 estaban trabados por el proveedor.
- [ ] La parte 3 (que cerrar no se quede para después) y las preguntas del final.

### Cómo retomar (otra máquina u otra cuenta)

1. `git fetch origin && git switch claude/shipment-closure-income-org-abe437` (o un worktree sobre esa rama). **Sigue en esta rama:** los
   números reservados son suyos (`git ls-remote --tags origin 'reserva/*'` los muestra); en otra rama el CI los pone en rojo. Si hace falta
   otra rama, reserva números nuevos con `pnpm reservar migracion` / `pnpm reservar adr` y renumera.
2. Trae main: `git merge origin/main`.
3. Lee, en orden: `CLAUDE.md`, el ADR-0752, este archivo, `docs/adr/0393-recibir-contando-primero-sobre-el-envio.md` y las migraciones
   `supabase/migrations/20261107192000_proveedor_por_linea_sin_aviso.sql` y `20261110141000_completar_lote_por_confirmar_por_marca.sql`.
4. **Las funciones de la base se parchan sobre su definición VIVA** (`select pg_get_functiondef('retail.<función>(<tipos>)'::regprocedure)`),
   con reemplazos anclados como `20261107192000`, nunca copiando el archivo del repo. Producción es el proyecto Supabase `cayla-dynamic`,
   schema `retail`.
5. Vuelve a mirar los datos antes de decidir nada (envejecen): las consultas están al final.

### Reservado para esta rama

- [x] Migración `20261222195000` → Recibir (proveedor sugerido, lo sin marca «Por confirmar», lista de Compras).
- [x] Migración `20261222200000` → Ingresos por envío.
- [x] ADR-0752 (escrito como decisión; actualizarlo al construir).

### Decisiones de Felipe (2026-12-22)

- [x] Marca con dos o más proveedores activos → **se pone solo el que la trajo la última vez**, con «Cambiar». Nunca recibida → se pregunta.
- [x] Lo sin marca → **el envío se cierra igual**; lo sin marca queda en el lote «Por confirmar» y **Compras le pone el proveedor después,
  desde una lista**.
- [x] Ingresos → agrupar las prendas **por fecha y por el envío** en que llegaron (el pedido; el diseño es propuesta, abajo).

### Parte 1 — El proveedor de la marca se pone solo (migración `20261222195000`)

- [x] `retail.fn_proveedor_sugerido_de_marca(p_marca_id uuid) returns uuid`, `stable security definer`, `set search_path = retail, public,
  extensions`, `revoke all … from public, anon, authenticated`:
  1. el único proveedor activo y no `por_confirmar` de `marca_proveedores`;
  2. si hay varios: el `proveedor_id` de la línea de `despacho_conteos` con esa marca del envío CERRADO más reciente
     (`despachos.estado = 'cerrado'`, `order by cerrado_en desc`), si ese proveedor sigue activo, no `por_confirmar` y unido a la marca;
  3. si no: `null`.
  Datos esperados hoy: Lady Girl → Francisco Ramos; CAYLA → CAYLA S.A.C.; Strend → Industrias GC SAC; Mias → Mirla Esther Machuca
  Huacaychuco; La Femme 21 y Urusshyle → `null`.
- [x] `guardar_conteo_envio(uuid,uuid,integer,jsonb,integer,integer,uuid,uuid,uuid)`: reemplazo anclado de
  `v_prov := retail.fn_proveedor_unico_de_marca(v_marca);` por `fn_proveedor_sugerido_de_marca` (1 aparición; confirmar en la viva).
- [x] `cerrar_conteo_envio(uuid,integer,jsonb,text,uuid)`: antes del candado `envio_sin_proveedor`, en un envío sin aviso, para cada
  `marca_id` NO nula con líneas contadas (`despacho_item_id is null and contadas > 0 and proveedor_id is null`) cuyo sugerido no es
  `null`: `perform retail.poner_proveedor_de_marca(<despacho>, <marca>, <sugerido>)`. Esa función ya toma el envío `for update`, mueve lo
  del lote «Por confirmar», registra el vínculo y anota en Actividad. Confirmar que llamarla desde `cerrar` no choca con el candado que
  `cerrar` ya tomó (mismo `for update`, misma transacción: no debería).
- [x] Lectura nueva `retail.fn_proveedores_sugeridos_del_envio(p_despacho_id uuid) returns jsonb`: `[{marca_id, proveedor: {id, nombre},
  motivo: 'unico' | 'ultima_vez'}]` para las marcas del envío con líneas contadas sin proveedor. Mismos permisos que `fn_envio_conteos`.
  El prefijo `fn_` ya es lectura para el loader (`lib/espera-reglas.ts`).
- [x] Web: `lib/recepcion-conteo.ts` lee la sugerencia (si la RPC no existe todavía —la web se publica antes que el SQL—, sin
  sugerencias: igual que hoy). `deQuienLlego` (`lib/recepcion-conteo-reglas.ts:1281`) recibe los sugeridos: una fila sin proveedor toma
  el sugerido, `camposDelCierre` la cuenta hecha. En `CerrarEnvio.tsx` (`proveedorDelGrupo`, ~línea 722) se ve como hoy se ve un proveedor
  puesto por su marca: el nombre y «Cambiar». Con pruebas en `lib/recepcion-conteo-reglas.test.ts` (bloque «de quién llegó», ~línea 1522).
- [x] Prueba de Postgres (en `scripts/pruebas/`, y en la lista `PRUEBAS` de `scripts/ci/pruebas-postgres.mjs`): marca con uno; con dos y
  una recepción cerrada; con dos sin historia; línea contada «vieja» sin proveedor que se completa al cerrar; un proveedor desactivado no
  se sugiere.

### Parte 2 — Lo sin marca cierra «Por confirmar» y Compras lo completa (misma migración)

- [x] **Primero leer** la definición viva de `cerrar_conteo_envio`: qué hace con lo contado que todavía no está en el stock cuando su línea
  no tiene proveedor. Hoy no puede pasar (el candado lo frena); al permitirlo, eso tiene que entrar al lote «Por confirmar» del envío
  (el proveedor con `proveedores.por_confirmar = true`; un lote por envío, `lotes_despacho_proveedor_unico`), igual que «Llevar al stock»
  antes de cerrar.
- [x] `cerrar_conteo_envio`: el candado `envio_sin_proveedor` deja de contar las líneas con `marca_id is null`.
- [x] Función para Compras: poner el proveedor de lo sin marca de un envío **cerrado** (hoy `poner_proveedor_de_marca` exige
  `estado = 'abierto'`). Reusar su forma de mover el lote «Por confirmar» (incluido el apagado del candado de `movimientos` solo en la
  transacción, ADR-0393 act. 2026-11-10). Permiso propuesto: `fn_puede_ver_dinero_de_compras()`, como `corregir_proveedor_envio`.
  Firma con `fn_actor_persona_id(true)` y `<ComboResponsable>`.
- [x] Lectura de la lista: envíos cerrados con lote «Por confirmar» (cuántas prendas, de qué categorías, cuándo, sede).
- [x] **Preguntar a Felipe dónde vive la lista y cómo se ve** (`/milimetro diseñar` antes de escribir la pantalla). Propuesta: un aviso
  con su cifra en Compras y una hoja con la lista; y en Recibir ▸ Terminados, la fila con la insignia «Falta proveedor».
- [x] La guía de «Revisa y cierra» y su aviso dejan de pedir el proveedor de lo sin marca (`camposDelCierre`, el texto de
  `ContarEnvio.tsx:1238`, «Al cerrar eliges el proveedor de esa marca»).
- [x] Prueba de Postgres: cerrar con lo sin marca sin proveedor (entra al lote «Por confirmar»); Compras lo pone después (los
  movimientos pasan al lote real, el stock no se mueve); sin permiso, no.

### Parte 3 — Que cerrar no se quede para después (PROPUESTAS, nada decidido)

Por qué no cierran: 12 de 14 abiertos ya están enteros en el stock, así que cerrar no cambia nada que se vea. Con las partes 1 y 2, lo
único que queda para cerrar casi siempre es «Quién cierra» y el botón. Antes de construir, preguntar a Felipe cuál de estas:

- [ ] En Recibir (`components/recepcion-envio/EnviosDeLaSede.tsx`, `lib/envios-de-la-sede-reglas.ts`), un envío sin aviso abierto y entero
  en el stock deja de decir «Contando» y dice «Por cerrar» (en ámbar si lleva días: `DIAS_PARA_RESALTAR`).
- [ ] Al abrir un «Llegó sin aviso» nuevo con envíos de la sede listos para cerrar, la puerta lo dice con su número y lleva a cerrarlos.
- [ ] Cerrar en un toque desde la fila cuando no queda nada por decidir (una hoja corta: «Quién cierra» y «Cerrar»).
- [ ] (No propuesto aún) que el sistema cierre solo: descartado en el ADR por ahora; cerrar firma el conteo.
- [ ] Recordar `/chaos` (la pantalla guarda), `/focus`, `/formidable` y `/guia` de Recibir.

### Parte 4 — Ingresos por fecha y por envío (migración `20261222200000`)

- [x] `retail.fn_ingresos_por_envio(p_ubicacion_id uuid, p_desde date, p_hasta date) returns jsonb`, mismos candados que
  `fn_ingresos_por_modelo` (módulo `movimientos`, `fn_puede_operar_ubicacion`, rango ≤ 400 días, frontera a medianoche de Lima, costo solo
  con `fn_puede_ver_dinero_de_compras`). Agrupa las entradas `carga_inicial` y `recepcion` en:
  - **un envío** (`movimientos.lote_id → lotes.despacho_id → despachos`): número (`fn_envio_numero_texto`), día, abierto o cerrado, sin
    aviso o de Compras, proveedores, guía, prendas, y sus modelos;
  - **un ingreso sin comprobante** (lote sin envío): `lotes.fecha_recepcion`, proveedor, guía;
  - **la carga inicial** (sin lote), por día.
  Cada grupo trae sus modelos con la misma forma que `fn_ingresos_por_modelo` (variantes por color y talla, precio, costo).
- [x] Web: en la pestaña Ingresos (`app/(app)/inventario/movimientos/page.tsx` → `PaginaIngresos`; `components/ingresos/`), un
  `SegmentoEnlaces` «Por envío | Por modelo» (`?agrupar=modelo`; «Por envío» de fábrica, que es lo que se pidió). Cada día con
  `<SeparadorDia>`; cada envío, un bloque con su número, proveedores y prendas, y sus modelos con la fila y la matriz que ya existen
  (`IngresosTabla`, `MatrizIngreso`); el buscador filtra modelos y deja los envíos con coincidencias; el número lleva al envío
  (`/recibir/envio/[id]`) si la cuenta ve Recibir. Lógica pura en `lib/ingresos-envio-reglas.ts` con su prueba.
- [x] Movimientos está en la lista de «Separar sin punto» (`lib/sin-punto-medio.test.ts`): ningún «·» entre datos.
- [x] `/milimetro diseñar` antes; `/guia` (huella `lib/guias/huellas/inventario.movimientos.json`), `/formidable`, `/sugerir` al terminar.
- [x] Prueba de Postgres con un envío, un ingreso sin comprobante y una carga inicial en el rango; sin permiso de costo, sin costo.

### Al cerrar cada parte

- [ ] `docs/ARQUITECTURA.md` (RPC nuevas), `pnpm datos:generar:produccion` y `pnpm datos:comparar` cuando se aplique en producción.
- [ ] **Pegar en producción solo con el OK de Felipe**, en partes (`set lock_timeout = '3s'`, idempotente, sin políticas ni `drop trigger`).
- [ ] PR con `/abrir-pr`. Las tres pantallas no son de celular obligatorio, pero Recibir se usa en tablet: revisar a 768 px.
- [ ] Bitácora de esta rama (`docs/bitacora/2026-12-22-shipment-closure-income-org-abe437.md`) y este archivo al día.

### Pendiente de preguntar a Felipe

- [ ] El #35 (cerrado hoy con «Proveedor borrar» en lo sin marca): pasarlo a «Por confirmar» con una corrección en `docs/datos/correcciones/`.
- [ ] Anular el #34 (abierto desde el 28-11, 0 contadas) y revisar el #4 (12 contadas y 0 en stock desde el 3-11).
- [ ] La parte 3 entera y dónde vive la lista de la parte 2.

### Consultas de solo lectura para volver a mirar (producción)

```sql
-- Envíos sin aviso abiertos, por marca: líneas sin proveedor y cuántos proveedores tiene la marca.
select d.numero, coalesce(m.nombre, '(sin marca)') marca, sum(k.contadas) contadas,
       count(*) filter (where k.proveedor_id is null) lineas_sin_prov,
       (select count(*) from retail.marca_proveedores mp join retail.proveedores pr on pr.id = mp.proveedor_id
         and pr.activo and not coalesce(pr.por_confirmar, false) where mp.marca_id = k.marca_id) prov_activos
  from retail.despachos d join retail.despachos_sin_aviso s on s.despacho_id = d.id
  join retail.despacho_conteos k on k.despacho_id = d.id and k.despacho_item_id is null and k.contadas > 0
  left join retail.marcas m on m.id = k.marca_id
 where d.estado = 'abierto' group by d.numero, m.nombre, k.marca_id order by d.numero, marca;

-- Cuánto de cada abierto ya está en el stock.
select d.numero, d.abierto_en::date,
       (select sum(k.contadas) from retail.despacho_conteos k where k.despacho_id = d.id) contadas,
       (select coalesce(sum(r.cantidad), 0) from retail.despacho_recibidos r where r.despacho_id = d.id) en_stock
  from retail.despachos d join retail.despachos_sin_aviso s on s.despacho_id = d.id
 where d.estado = 'abierto' order by d.numero;
```
