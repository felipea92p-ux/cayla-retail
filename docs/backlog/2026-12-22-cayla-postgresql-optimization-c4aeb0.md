## 🔬 Rendimiento de la base: Retail, tienda web y Dynamic (2026-12-22 y 23) — en producción; rama `claude/cayla-postgresql-optimization-c4aeb0`

Informe: `docs/investigacion/2026-12-22-rendimiento-de-la-base-retail-y-dynamic.md` (los H de abajo son sus secciones; lo que cambió al
construir, en su «8 bis»). **Hecho en el código no es pegado en producción:** qué migración está pegada lo dice la tabla del final.

- [x] Estudio previo y medición de producción en solo lectura.
- [x] **H1 y H11 · Dynamic:** 172 políticas preguntan quién eres una vez por consulta, y la Bandeja relee solo lo que cambió (PR 793 de Dynamic, fusionado el 2026-12-23; sus migraciones 0645 y 0646, pegadas y verificadas ese día).
- [x] **H2 · `fn_productos_por_etapa`** desde las prendas con orden hacia afuera, y Productos en un solo viaje (`fn_productos_pagina`, ADR-0756).
- [x] **H3 · Sondeos:** un pulso por pestaña (`fn_pulso`), la firma de campañas por contadores y un solo reloj de turno (ADR-0758).
- [x] **H4 · Tiempo real por Broadcast** (ADR-0759). Falta sacar `stock` y `ventas` de la publicación, cuando nadie use la web anterior.
- [x] **H5 · Menos consultas por pantalla:** vocabularios guardados por versión, lecturas compartidas, `leerTodas` de a una página y un presupuesto por pantalla en el CI (ADR-0764, 0765, 0766 y 0767).
- [x] **H6 · Puertas de identidad en PL/pgSQL** (ADR-0755).
- [x] **H7 · Tienda web:** lo estable aparte de los niveles de stock (ADR-0760).
- [x] **H9 · Vigía de invariantes por pasos** (ADR-0757) y las lecturas de Finanzas y de análisis que rozaban el tope de 8 segundos (ADR-0761 y 0762).
- [x] **H10 · Trabajos de fondo** que escriben solo lo que cambió, y el vigía de rendimiento con su poda (ADR-0757).
- [x] **H13 · Higiene** (ADR-0763).

**Falta:**
- [x] Quince de las diecisiete migraciones de Retail, pegadas en producción el 2026-12-23 por la noche (tabla de abajo), con sus controles antes y después. Ya están la `022000`, que pide la tienda, y la `035000`, que pide la web.
- [x] **`20261223032000`** (higiene de índices), pegada en producción el 2026-12-24 al mediodía: los dos índices viejos ya no están, el nuevo quedó válido y una lectura de un día de `retail.trafico_web` entra por él.
- [x] **H4, parte 2 · `20261223020000`, pegada el 2026-12-24** (saca `stock` y `ventas` de la publicación): con el OK de Felipe y la llave del ADR-0759, porque la caja de Arequipa y un celular seguían en la web de antes.
- [ ] **Confirmar que `realtime.list_changes` sigue apagado** (anotado el 2026-12-24): se detuvo a los 18 segundos de pegarla, pero una pestaña con la web de antes lo vuelve a encender al abrir una pantalla. Con esos dos equipos recargados, sus llamadas (4.349.085 a las 12:51) ya no deben crecer de un día a otro.
- [ ] **El tope de consultas a la vez por pantalla** (ADR-0767) queda construido y apagado: se enciende con una variable cuando haya una semana de medidas con lo demás puesto.
- [ ] **H12 · Medir la red desde las tres sedes** antes de pensar en mover la región.
- [ ] **H8 · Precios y campañas** se siguen resolviendo dentro de cada función: con las tablas de hoy no se nota; mirar cuando haya más campañas vivas a la vez.
- [ ] Los demás lectores de vocabularios (tejidos y patrones de la ficha, los del Taller) siguen con su consulta.
- [ ] `tienda_catalogo_version()` se puede borrar cuando la tienda nueva lleve unos días.
- [x] **El libro del dinero, una sola vez por lectura:** hecho aparte, en el ADR-0769 (PR 2186), y en producción desde el 2026-12-23.
- [ ] El Balance arma dos veces el diario del mes en curso (ADR-0761). Guardar cada noche el saldo de las cuentas del Taller lo evitaría; primero, medir en producción cuánto quedó.
- [ ] `fn_conciliacion_contable` no termina en 110 s con un año de datos (medido en local; hoy producción tiene tres meses).
- [ ] «De dónde sale» baja el diario entero del período (3,9 MB un mes) para mostrar una cifra: si pesa, pedir solo las cuentas de esa cifra (ADR-0761).
- [ ] **Análisis en la sede donde opera la aliada** le pregunta el dueño a cada línea de toda su historia, y crece con ella (ADR-0762, «Lo que queda»). Decisión de Felipe: escribir esa regla también dentro del ayudante, o que Análisis mire solo una parte de la historia.
- [ ] `fn_demanda_sede` sigue cerca de 1,3 s con un año de datos (2,2 s con la máquina cargada): es la que menos bajó (ADR-0762).
- [ ] Una semana después de pegar, volver a leer `pg_stat_statements` de lo corregido y comparar con las tablas del informe.
- [ ] Una glosa del diario dice «La clienta pagó la diferencia»; en pantalla se dice «cliente» (ADR-0288).
- [ ] Dynamic: la Bandeja del equipo y «Mi bandeja» en una sola petición cada una (borradores en el PR 793).

**Migraciones de Retail, en el orden en que se pegan** (partes = trozos que se pegan por separado; «pegada» se marca al hacerlo):

| Migración | Qué es | Partes | Cuándo | Pegada |
|---|---|---|---|---|
| `20261223032000` | Higiene: índice de `trafico_web` y dos repetidos | 1 | con las tiendas cerradas | sí, 2026-12-24 (de día, con el OK de Felipe) |
| `20261223004000` | `fn_productos_por_etapa` | 1 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223010000` | Vigía de invariantes por pasos | 1 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223011000` | La foto del diario escribe solo lo que cambió | 1 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223012000` | Vigía de rendimiento con su poda | 2 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223024000` | Finanzas bajo el tope | 4 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223025000` | El libro diario en una lectura | 1 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223030000` | Historial de una prenda y frescura | 1 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223031000` | Rendimiento, Análisis, plan de compra y demanda | 1 | con las tiendas cerradas | sí, 2026-12-23 |
| `20261223035000` | Los vocabularios suben la versión del catálogo | 1 | corre al guardar una ficha: **antes de publicar la web** | sí, 2026-12-23 |
| `20261223005000` | Productos en un solo viaje | 1 | antes o después de la web | sí, 2026-12-23 |
| `20261223002000` | Identidad con el plan guardado | 1 | corre en cada petición: con la huella de las cuentas antes y después | sí, 2026-12-23 |
| `20261223015000` | Tiempo real por Broadcast | 3 | corre en cada venta | sí, 2026-12-23 |
| `20261223013000` | La firma de campañas por contadores | 1 | corre al editar una campaña | sí, 2026-12-23 |
| `20261223014000` | El pulso | 1 | después de la `013000` | sí, 2026-12-23 |
| `20261223022000` | Las huellas y los niveles de la tienda | 1 | **antes de publicar la tienda** | sí, 2026-12-23 |
| `20261223020000` | Saca `stock` y `ventas` de la publicación | 1 | con la web publicada y nadie en la de antes | sí, 2026-12-24 (con dos equipos en la de antes y el OK de Felipe) |
