# El ERP hoy: cómo modela al Taller como unidad de negocio (gente, gastos, ingresos, costo de lo que entrega)

> **Corrección del 2026-12-03 (Felipe):** la premisa de esta investigación decía que el Taller no fija el precio, no elige qué fabricar, no compra la tela ni define su plantilla. Es al revés: **el Taller fija el precio de sus prendas (que pasa a ser el costo de la tienda al registrarse en Recibir mercadería), elige qué fabricar según tendencias y demanda, compra su tela, avíos e insumos y define su plantilla.** Lo que aquí se concluya sobre la base contraria no vale; el informe en `reports/` ya está corregido.


- **Fecha:** 2026-12-03. **Alcance:** solo lectura. Repo en `main` (`86dcd7d9e`) y producción (`vovjyyiafkxteijimpuy`, schema `retail`).
- **Mediciones en producción:** conector de Supabase, solo `select`, el 2026-12-03 entre 17:41 y 17:55 (hora de Lima). Ninguna escritura, ningún bloqueo.
  Sin nombres de personas ni sueldos individuales: solo totales por unidad y conteos.
- **Límite de la medición:** `fn_estado_resultados` (y `fn_diario`, `fn_asientos`) preguntan quién mira (`fn_ve_diario_de_todo()`); el conector no
  tiene cuenta y la función da `false` (medido: `lider=false`, `planilla_visible=false` a las 17:42:21), así que llamarla devuelve el error 42501.
  **No la rodeé** (no simulé un JWT ni la llave de servicio). La fila «Taller» se **reconstruyó** de las tablas de origen (planilla, gastos, activos)
  y se contrastó con la foto del diario (`retail.diario_foto_lineas`, que existe para oct y nov pero `fn_foto_diario_vale` da `false`: está
  desactualizada). Las dos fuentes dan las mismas cifras para el Taller.

---

## 1. Qué es «el Taller» en la base

**Es una fila de `retail.ubicaciones`, y nada más.** No existe en el modelo un concepto de «unidad de negocio» ni de «centro de costo» distinto de la
ubicación.

| Hecho | Evidencia |
|---|---|
| El Taller es la ubicación `18c5091c-…` «Taller», `tipo = 'taller'`, activa, `sede_dynamic_id = 24cca02b-…`, `carga_inicial_hasta = 2026-10-31`. Las otras tres son tiendas (TRU, AQP, LIM). | Consulta `select id, nombre, tipo, activo, sede_dynamic_id, carga_inicial_hasta from retail.ubicaciones` (17:41). |
| `ubicaciones.tipo` solo admite `tienda`, `almacen`, `taller`. Columnas: `id, nombre, tipo, activo, created_at, sede_dynamic_id, meta_venta_diaria, fondo_caja, hora_cierre, whatsapp_numero, carga_inicial_hasta`. **No tiene dirección** (ADR-0547:37 ya lo decía). | `pg_get_constraintdef` de `ubicaciones_tipo_check`; `information_schema.columns`. |
| ADR-0198 fija «unidad de negocio = una `ubicacion`» y Felipe lo confirmó el 2026-09-18. | `docs/adr/0198-…md:31-40`. |
| `fn_estado_resultados` arma sus filas así: cada ubicación es `unidad = 'taller'` si su tipo es `taller`, si no `'tienda'`; más una fila **«De la empresa»** (`ubicacion_id = null`) y una **«CAYLA»** consolidada que es la suma exacta de las anteriores. | Definición viva (`pg_get_functiondef`, 17:42); en el repo `supabase/migrations/20260925130000_finanzas_diario_y_estado_de_resultados.sql:743-748` y `20261114005000_estado_de_resultados_una_vez.sql:131`. |
| `grep` de `unidad_negocio`, `centro de costo`, `centro_costo` en migraciones y `apps/web/lib`: **cero** columnas o tablas. «Centro de costo» aparece solo en un ADR (`0275:28`: «el Taller se mide contra maquilar afuera (centro de costo), no como una tienda con utilidad inventada»). | `grep -rn` (este documento). |

**«De la empresa», CCO y OTRU.** En retail **no existen como ubicaciones**. Son sedes de Dynamic (`public.sedes`: `CCO` «Central» y `OTRU` «Oficina TRU»,
las dos `tipo = 'central'`, sin `ubicacion` de retail asociada). Todo lo que en retail no tiene sede (`gastos.ubicacion_id` es nullable) y la planilla de
CCO y OTRU cae en la fila «De la empresa» (`fn_planilla_periodos`: sin `ubicacion` mapeada y sin `sede_tipo = 'taller'` → `null`). No se reparte entre
unidades (D-32; el texto en pantalla lo dice: `apps/web/components/finanzas/EstadoResultadosPanel.tsx:233`, «No se reparten entre tiendas»).

**Trampa de nombres medida:** en Dynamic, la sede con código **`LIM` es el Taller** («Taller LIM», `tipo = 'taller'`); la Tienda LIM tiene código `003`.
El código lo sabe y lo comenta (`fn_planilla_provision_calc`: «su código `LIM` NO es la tienda de Lima»; `apps/web/lib/eficiencia.ts:18`).

**CLAURE.** Es otra **empresa** (tabla `retail.empresas`: `cayla` con sedes TRU, AQP, Taller y LIM; `claure` solo con Tienda LIM). No es una unidad de
CAYLA: su venta no suma a CAYLA (ADR-0560) y comparte gastos de Tienda LIM con un **porcentaje por categoría** (`retail.gasto_reparto_aliadas` /
`gasto_reparto_claure`: alquiler 50 %, luz 50 %, mantenimiento 50 %, agua, internet, bolsas, limpieza y servicios básicos 100 %). **Es el único
mecanismo de reparto de gastos que existe en el ERP**, y es entre empresas, no entre unidades de CAYLA (consultas de 17:50; migraciones
`20261029044000_claure_gastos_por_empresa.sql` y `20261121171000_campanas_y_gastos_por_aliada.sql`).

---

## 2. Su gente

**Hay dos fuentes distintas de «quién es del Taller», y hoy no coinciden.**

1. **En retail** (acceso, terminal, permisos): `colaboradores.ubicacion_asignada_id = Taller`. Medido: **5 cuentas activas** (2 `colaborador`,
   1 `integrante`, 2 `lider`).
2. **En la planilla** (lo que cuesta): Dynamic, por la sede con que quedó cada boleta del período (`public.v_planilla_pagada.sede_codigo`).
   `retail.planilla_por_sede` agrega por sede y período; `fn_planilla_periodos` la lleva a la ubicación por `ubicaciones.sede_dynamic_id`, y si una sede
   de `tipo = 'taller'` no está mapeada, cae en el primer Taller (`20260925130000:155-170`, línea 163). Así la planilla de `LIM` llega al Taller.

**El cruce de las dos (conteos, sin nombres; 17:47-17:48):**

| Período de planilla | Personas en la planilla del Taller (`LIM`) | De ellas, con cuenta de retail en… |
|---|---|---|
| 28-sep → 28-oct | 4 | 3 en Taller, 1 sin cuenta de retail |
| 29-oct → 28-nov | 5 | 3 en Taller, 1 sin cuenta, **1 en Tienda LIM** |

Y al revés: de las 5 cuentas de retail asignadas al Taller, **1 cobra con sede `OTRU`** (va a «De la empresa», no al Taller). De las 2 cuentas de
Tienda LIM, 1 cobra en `CCO` y 1 en `LIM` (= Taller). Personas activas con sede base `LIM` en Dynamic: 6 (3 con `en_planilla = true`, 3 sin).

**Consecuencia:** en noviembre, 1 de las 5 personas que se cargan al Taller trabaja (según retail) en Tienda LIM, y la Tienda LIM no tiene ninguna línea
de planilla en su Estado de resultados (oct y nov, medido en la foto del diario). Es el mismo patrón que ADR-0453 encontró en AQP y resolvió moviendo la
sede base en Dynamic (`docs/adr/0453-…md:164-166`). **A confirmar con Felipe:** si esa persona es del Taller y apoya a Lima, o es de Lima.

**¿El costo de planilla es el real (ADR-0474)? Sí.** La vista `retail.planilla_por_sede` (definición viva, 17:44; repo
`supabase/migrations/20261106235000_planilla_cuenta_toda_sede.sql:66-79`) calcula
`costo_total = neto pagado + AFP/ONP + renta de 4.ª + EsSalud + provisiones (grati, CTS, vacaciones, bonif. extraordinaria) − lo ya provisionado que se pagó como bono`.
Es lo que el diario asienta en la cuenta 62 del Taller (`fn_asientos`, regla `planilla`, con la fecha de **fin** del período). La planilla del mes
abierto se estima con `fn_planilla_provision_calc` (ADR-0453), con el mismo mapeo del Taller.

**Planilla del Taller por período (costo real, totales de la unidad):**

| Período (29 → 28) | Personas | Costo total | Mes en que la asienta el diario |
|---|---|---|---|
| 29-jul → 28-ago | 5 | S/ 5,974.70 | ago (antes de `inicio_finanzas = 2026-10-01`: no entra a Finanzas) |
| 29-ago → 27-sep | 3 | S/ 3,512.11 | sep (no entra) |
| 28-sep → 28-oct | 4 | **S/ 5,982.12** | **oct** |
| 29-oct → 28-nov | 5 | **S/ 6,030.93** | **nov** |

(Consulta a `retail.planilla_por_sede`, 17:44. La planilla de diciembre está abierta: aún no hay período pagado.)

**Quién la ve:** `planilla_por_sede` es `security_invoker`: solo quien es admin o líder **en Dynamic** ve filas. Sin eso, el Estado de resultados del
Taller sale **sin planilla** y lo avisa (`planilla_visible`), y Eficiencia dice «falta» (`apps/web/lib/eficiencia.ts:9-14`).

---

## 3. Sus gastos

**Regla de asignación: un gasto es del Taller si `gastos.ubicacion_id = Taller`.** No hay otra. Su cuenta sale de la categoría
(`categorias_gasto.cuenta_pcge`). Activos fijos: `activos_fijos.ubicacion_id`; la depreciación se asienta en la ubicación del activo (regla
`depreciacion`, cuenta 681).

**Gastos del Taller registrados (vigentes), 17:49:**

| Mes | Categoría | Monto | Cuenta |
|---|---|---|---|
| oct | Consumibles del Taller (pago a una persona «por cosas del Taller», 28-oct) | S/ 4,200.00 | 656 |
| oct | Internet · Taller | S/ 90.00 | 636 |
| nov | Consumibles del Taller (reembolso, 5-nov) | S/ 1,377.90 | 656 |
| nov | Internet · Taller | S/ 90.00 | 636 |

**Lo que falta:** el Taller tiene un **gasto fijo programado de alquiler** «Módulos para Taller», **S/ 2,100 al mes**, día 28, sin comprobante, creado
el 22-oct (`retail.gastos_fijos`), y **no hay ningún gasto de alquiler registrado en el Taller ni en oct ni en nov** (consulta de `gastos` con
`categoria = 'alquileres'` por sede: solo AQP, TRU y LIM). Tampoco hay luz ni agua del Taller (ni programadas ni registradas). Compras con
`compras.ubicacion_gestion_id` = Taller: 0.

**Activos fijos del Taller:** 12 activos vigentes (8 de maquinaria S/ 15,327.10; 1 de cómputo S/ 2,499; 2 mejoras del local S/ 581.70; 1 mueble
S/ 920) = **S/ 19,327.80**, depreciación **≈ S/ 192.31 al mes** (diario: S/ 192.30 oct, S/ 192.31 nov). 4 anulados (los que ADR-0594 pasó a gasto).

**Gastos compartidos:** **no se reparten.** La planilla de CCO y OTRU y los gastos sin sede (software, gastos bancarios, gastos del CEO, viajes de
compra, luz e internet de la Oficina TRU…) quedan en «De la empresa». Medido en la foto del diario: «De la empresa» oct = S/ 18,433.73
(S/ 13,722.73 de planilla CCO+OTRU + S/ 4,711.00 de gastos); nov = S/ 23,854.88 (S/ 10,258.09 + S/ 13,596.79). Ninguna regla manda una parte al
Taller ni a las tiendas (D-32, `DECISIONES-2026-09-12.md:208-209`; `apps/web/lib/recorrido-plata-reglas.ts:15-18`: «Su parte del Taller y de la Empresa
no se le carga (no se reparte, D-32)»).

**Insumos (tela, avíos): son inventario y costo de la prenda, no gasto del Taller.** El diario los lleva así (definiciones vivas de
`fn_asientos_pagos_taller` y `fn_asientos_produccion`; repo `20261107021000_pagos_del_taller_en_el_diario.sql` y `20261106171000_produccion_en_el_diario.sql`):

- pago de una factura de tela/avíos → **241 Materias primas** (activo); pago de un servicio de afuera (costura, ploteo…) → **231 Productos en proceso**;
- tela cortada para una orden → de 241 a 231 al costo de su lote;
- prenda que entra al stock → de 231 a **201 Mercaderías**, al costo de la orden.

Nada de eso toca el Estado de resultados del Taller. Los **consumibles** (agujas, hilo general, aceite, tiza) sí son gasto del Taller desde ADR-0594
(categoría `consumibles_taller`, 656), y no entran al costo de la prenda.

---

## 4. Sus ingresos

**Confirmado: hoy el Taller no tiene ningún ingreso en ninguna pantalla ni función.**

| Pieza buscada | Qué hay | Quién la usa |
|---|---|---|
| Cuenta `7012` «Ventas de producción propia (Taller)» | Existe en `retail.cuentas` (`ingreso`, sección `ventas`), sembrada en `20260924235000_…:63`. | **Ninguna función la asienta** (búsqueda en todas las funciones de `retail` en producción, 17:53). Toda venta va a `7011` (regla `venta` de `fn_asientos`, medida en su definición). La web solo la lista como cuenta de ingreso posible (`apps/web/lib/resultados-reglas.ts:208,504`). Líneas con 7012/711/211 en la foto del diario: **0**. |
| `711` Variación de productos terminados, `211` Productos terminados | Existen (`20260924235000:64`). | Nadie. La producción propia entra a **201 Mercaderías**, no a 211. |
| `retail.cotizaciones_maquila` | Existe (`20260922160000_cotizaciones_maquila.sql`), **0 filas** (17:53). Columnas: `categoria_id, precio_maquila, fecha_cotizacion, vigente_hasta, proveedor_referencia…` | Se carga en `/produccion/cotizaciones-maquila` (solo líder; fuera del menú, se llega por un enlace en Abastecimiento ▸ Proveedores ▸ Servicios y tarifas, `components/proveedores-produccion/ServiciosYTarifas.tsx:165`). |
| `fn_cotizacion_maquila_vigente(categoria)` | Existe (`20261031150000_…:24`). | **Nadie la llama**: ni otra función de `retail` (17:53) ni la web (solo se cita en comentarios de `lib/cotizaciones-maquila-reglas.ts:19,28,48`). Su propia migración lo dice: «La usará D-80 ("ingreso simulado" del Taller = prendas despachadas × esta cotización) cuando esa pieza se construya; hoy no la llama nadie todavía» (`20260922160000:38-41`). |
| «ingreso simulado», «precio de referencia» del Taller | Solo en documentos (D-80, ADR-0547). | `fn_precio_referencia` existe pero es otra cosa (el aviso de costo dudoso en Recibir, `20261115204000`). |
| `apps/web/lib/eficiencia-reglas.ts` | Mide costo, no ingreso. Su línea 11 dice que la comparación contra la cotización «la DESCARTÓ Felipe el 2026-09-22», lo que contradice la segunda enmienda de D-31. | `/produccion/eficiencia`. |

En pantalla, el Taller aparece siempre como **«no vende»** (`EstadoResultadosPanel.tsx:230,250`; `lib/estados-ganancias.ts:160,201`;
`lib/recorrido-plata-reglas.ts:101-106,116`: «El Taller y la Empresa no venden: se pagan con lo que dejan las tiendas»).

**Y aunque se construyera mañana, hoy daría 0 con cualquiera de las dos reglas propuestas:**
- con D-80 (al **despachar**): **0 traslados han salido del Taller jamás** (ver §5);
- con ADR-0547 (al **vender** una prenda propia): las variantes de OP-2/3/4 vendieron **0** unidades; las de OP-1 vendieron 40 (S/ 2,366.90 con IGV)
  pero no cuentan como «propias» con la regla de ADR-0547:134 (exige un movimiento con `produccion_id`, y OP-1 se cerró «ya estaban», sin movimiento).

---

## 5. El costo que viaja con la prenda

**`cerrar_produccion` escribe tela + avíos + servicios de afuera, y nada más.**

- `producciones.costo_unitario` es una columna generada: `round((costo_tela + costo_avios + costo_maquila) / coalesce(cantidad_buenas, cantidad_plan), 2)`
  (`supabase/migrations/20260915130000_produccion_del_taller.sql:93-95`).
- `cerrar_produccion` (definición viva, 17:47; repo `20261014160000_produccion_cierre_al_stock_y_costos_del_taller.sql:83` y `:246-248`) toma la tela y los
  avíos del libro de insumos, los servicios de lo devengado por fase (`fn_costo_servicios_orden`), y por cada talla buena inserta un movimiento `entrada`
  con `motivo = 'produccion'` en **la ubicación del Taller** y llama `fn_recalcular_costo_variante(variante, cantidad, costo_unitario, 'produccion', mov)`:
  el costo de la orden entra al **promedio ponderado** de `variantes.costo` (D-45).
- **Planilla y gastos del Taller: 0 en el costo de la prenda** (P-31, ADR-0400 punto 5). Además, en las 4 órdenes cerradas **avíos = S/ 0.00**
  (no se descontó ningún avío; solo hay consumo de tela en el libro de insumos).

**Las órdenes (17:45-17:55):**

| Orden | Estado | Ingreso al stock | Buenas | Tela | Avíos | Servicios | Costo por prenda |
|---|---|---|---|---|---|---|---|
| OP-1 | terminada | `ya_estaba` (sin movimiento, sin fecha de ingreso) | 57 | 761.92 | 0 | 135.27 | 15.74 |
| OP-2 | terminada | movimiento, 5-nov | 16 | 31.96 | 0 | 235.20 | 16.70 |
| OP-3 | terminada | movimiento, 5-nov | 54 | 327.24 | 0 | 79.50 | 7.53 |
| OP-4 | terminada | movimiento, 5-nov | 69 | 470.48 | 0 | 94.50 | 8.19 |
| OP-5, 6, 7 | en proceso (desde 30-oct y 4-nov) | — | (plan 68 + 156 + 156 = 380) | 0 | 0 | 0 | — |

Total cerrado: **196 prendas buenas, S/ 2,136.07** (tela 1,591.60 + servicios 544.47). Entraron al stock por producción **139** (OP-2 a 4,
S/ 1,238.88; el diario las asienta en la 201 por S/ 1,238.93). Las 32 variantes no tenían stock previo, así que su `variantes.costo` quedó igual al
costo de la orden.

**Los traslados no llevan valor.** `transferencia_items` = `id, transferencia_id, variante_id, cantidad, movimiento_id` (sin precio ni costo);
`movimientos` no guarda valor. En el diario, un traslado normal **no mueve la 201** entre ubicaciones; solo se asienta lo que faltó al cerrarlo
(`merma_traslado`, cuenta 6951, en la sede que envió). La venta asienta 7011 / 691 / 201 en la tienda que vende, al costo sellado en
`venta_items.costo_unitario`. Resultado: la 201 del Taller sube con cada cierre y nunca baja; la de la tienda baja al vender sin haber subido (por eso un
Balance por unidad sale parcial, como ya advertía ADR-0198:42-47).

**Lo que ha salido del Taller hacia las sedes: nada.** Todos los movimientos con `ubicacion_id` o `ubicacion_destino_id` = Taller: **una sola fila
agregada**, 32 entradas `produccion` del 5-nov por 139 prendas. Traslados con origen Taller: **0 prendas** (corrección del coordinador, 2026-12-03 ~18:10: hay 3 traslados con origen Taller del 17-sep, los tres sin líneas; el de AQP sigue `en_transito`). Stock hoy en el Taller: **139 prendas, 32 variantes,
S/ 1,238.93 al costo, S/ 8,326.10 a precio de etiqueta con IGV** (17:46). Es exactamente lo que ADR-0730 llama «lo quieto».

---

## 6. Las pantallas que muestran al Taller como negocio

| Pantalla | Ruta y archivo | Qué cifra muestra del Taller | De dónde sale |
|---|---|---|---|
| **Finanzas ▸ Estados financieros** (Ganancias y pérdidas) | `/finanzas/reportes`; `app/(app)/finanzas/reportes/page.tsx`, `components/finanzas/EstadoResultadosPanel.tsx`, `lib/resultados.ts` | Una **columna «Taller»** con subtítulo «no vende» (`:250`): ventas 0, costo 0, y gastos de operación (planilla 62 + depreciación 681 + gastos). Nota fija: «**El Taller no le vende a las tiendas**: el costo de cada prenda entra en la tienda que la vende. Su columna es lo que gasta para producir (planilla, **local**, máquinas)» (`:230`). Solo quien «ve todo»; la planilla solo si es admin/líder en Dynamic. | `fn_estado_resultados` → `fn_diario` → `fn_asientos` (o la foto del mes). |
| **Finanzas ▸ Resumen** | `/finanzas/resumen`; `lib/resumen-finanzas-reglas.ts` (`TipoVer` incluye `taller`), `lib/recorrido-plata-reglas.ts`, `lib/estados-ganancias.ts` | El Taller como un **hilo de salida** («Taller») del recorrido de la plata; mirando solo el Taller, el modo «sostiene»: cómo lo pagan las tiendas. Texto: «El Taller no vende: sus prendas pasan a las tiendas a su costo. Esto es lo que costó tenerlo abierto» (`estados-ganancias.ts:201`). | `fn_estado_resultados` / `fn_resumen_finanzas`. |
| **Finanzas ▸ Cierre de mes** | `/finanzas/cierre` | El Taller cierra su mes como unidad (ADR-0198). **0 períodos cerrados** en producción (`retail.periodos` vacía, 17:42). | `cerrar_periodo`. |
| **Producción ▸ Resumen** | `/produccion`; `app/(app)/produccion/page.tsx` | **Ninguna cifra de dinero** desde el 2026-11-26 (`page.tsx:42`: «el Resumen ya no muestra dinero de las órdenes ni de los insumos»). Lleva la pestaña «Eficiencia». | — |
| **Producción ▸ Eficiencia** | `/produccion/eficiencia` (pestaña del Resumen, no fila del menú: `lib/menu.ts:274-277`); `app/(app)/produccion/eficiencia/page.tsx`, `lib/eficiencia.ts`, `lib/eficiencia-reglas.ts`, `components/EficienciaTallerPanel.tsx` | Por **período de planilla (29 → 28)**: órdenes cerradas, prendas buenas, materiales y servicios por prenda, **conversión por prenda = (planilla + gastos del Taller) ÷ prendas buenas**, costo por prenda = suma, «en qué se fue la plata». Solo líder y parado en el Taller. **Sin depreciación** y **sin ingreso ni comparación con el mercado**. | `planilla_por_sede` (`sede_tipo = 'taller'`), `fn_gastos_lista` (Taller), órdenes con `inventariado_at` (`eficiencia/page.tsx:30`). |
| **«Costo del Taller por mes» (R8 de ADR-0400)** | — | **No construido**: sigue como pendiente en `docs/backlog/2026-10-16-production-orders-research-e19797.md:6`. Lo más parecido es Eficiencia, que no es por mes calendario. | — |
| **Cotizaciones de maquila** | `/produccion/cotizaciones-maquila` | Lista de cotizaciones por categoría y su vigencia. Hoy vacía. No alimenta ninguna cifra. | `cotizaciones_maquila`. |

**Lo que Eficiencia mostraría hoy (reconstruido con su misma regla, 17:51):**

| Período | Órdenes cerradas | Buenas | Materiales + servicios | Planilla | Gastos del Taller | Conversión por prenda | Costo por prenda |
|---|---|---|---|---|---|---|---|
| 28-sep → 28-oct | 0 | — | — | 5,982.12 | 4,290.00 | — (sin prendas) | — |
| 29-oct → 28-nov | 3 (OP-2 a 4) | 139 | 1,238.88 (8.91 por prenda) | 6,030.93 | 1,467.90 | **53.95** | **62.86** |

Contexto: esas 139 prendas tienen un precio de etiqueta promedio de S/ 59.90 con IGV (≈ S/ 50.76 sin IGV al 18 %). La conversión está **inflada** porque
divide el costo del período solo entre las prendas de órdenes que **cerraron** en él: deja fuera las 57 de OP-1 (sin fecha de ingreso) y las 380 en
proceso (OP-5 a 7), en las que también trabajó la gente del Taller. En octubre el Taller cortó la tela de OP-1 a 4 (30 y 31 de octubre) pero no cerró
nada: ese mes sale con costo y sin prendas.

---

## 7. Medición en producción (resumen de cifras)

Todas: 2026-12-03, 17:41-17:55 Lima, conector de solo lectura.

**Fila «Taller» del Estado de resultados (reconstruida; coincide con la foto del diario):**

| Mes | Ventas | Costo de lo vendido | Planilla (62) | Depreciación (681) | Otros gastos | **Resultado** | Peso contra las ventas de CAYLA* |
|---|---|---|---|---|---|---|---|
| oct 2026 | 0 | 0 | 5,982.12 | 192.30 | 4,290.00 | **−10,464.42** | 9.2 % de S/ 113,421.05 |
| nov 2026 | 0 | 0 | 6,030.93 | 192.31 | 1,467.90 | **−7,691.14** | 7.1 % de S/ 108,559.59 |

\* Ventas sin IGV de las tres tiendas en la foto del diario (oct: TRU 74,898.36 + AQP 37,510.83 + LIM 1,011.86; nov: 76,469.46 + 30,504.42 + 1,585.71).
Sin el alquiler del Taller (S/ 2,100 al mes programados y no registrados), ambos meses salen más chicos de lo real.

| Medida | Resultado |
|---|---|
| Colaboradores del Taller hoy | 5 cuentas de retail (4 cobran en `LIM` = Taller, 1 en `OTRU`); 6 personas activas con sede base `LIM` en Dynamic; 5 en la última planilla del Taller (1 con cuenta en Tienda LIM). |
| Planilla del Taller (costo real) | sep (28-ago→27-sep): S/ 3,512.11 · 3 personas (fuera de Finanzas); oct: S/ 5,982.12 · 4; nov: S/ 6,030.93 · 5. |
| Gastos asignados al Taller | oct S/ 4,290.00; nov S/ 1,467.90; alquiler programado S/ 2,100/mes sin registrar. |
| Órdenes cerradas | 4 (196 buenas, S/ 2,136.07); 3 en proceso (380 planeadas, S/ 0 de costo anotado). |
| Prendas trasladadas Taller → sedes | **0** (ningún traslado con origen Taller, ningún movimiento de salida). Valor: S/ 0. |
| Stock en el almacén del Taller | 139 prendas, 32 variantes, S/ 1,238.93 al costo; S/ 8,326.10 a precio con IGV. |
| Pagos del Taller a proveedores | oct: S/ 4,319.00 de tela (241) y S/ 344.00 de servicios (231); nov: S/ 88.00 de servicios. Compras de tela en el libro de insumos: S/ 9,519.04 (28-oct a 17-nov). |
| Cotizaciones de maquila | 0. |
| Períodos cerrados | 0 (ningún mes cerrado, ni por unidad ni consolidado). |

**Para que Felipe vea la fila «Taller» oficial:** el SQL Editor tampoco tiene cuenta (daría el mismo 42501). Se ve en la web: Finanzas ▸ Estados
financieros, mes de octubre y de noviembre, columna «Taller», con su cuenta de líder. Para reproducirla en el SQL Editor sin la función:

```sql
-- Fila «Taller» por mes, de las tablas de origen (lo mismo que asienta fn_asientos)
with m as (select * from (values (date '2026-10-01', date '2026-10-31'), (date '2026-11-01', date '2026-11-30')) x(ini, fin)),
t as (select id from retail.ubicaciones where tipo = 'taller')
select m.ini as mes,
  (select coalesce(sum(costo_total), 0) from retail.planilla_por_sede p where p.sede_tipo = 'taller' and p.fecha_fin between m.ini and m.fin) as planilla,
  (select coalesce(sum(monto_total), 0) from retail.gastos g where g.estado = 'vigente' and g.ubicacion_id in (select id from t) and g.fecha between m.ini and m.fin) as gastos,
  (select coalesce(sum(debe - haber), 0) from retail.diario_foto_lineas f where f.ubicacion_id in (select id from t) and f.cuenta = '681' and f.fecha between m.ini and m.fin) as depreciacion_foto
from m order by 1;
```

---

## 8. Contradicciones

### Entre documentos (y con lo que pide Felipe ahora)

1. **D-31 (`DECISIONES-2026-09-12.md:187-206`)**: «El Taller NO le vende a las tiendas… se mide por eficiencia… y contra una cotización real de maquila».
   **Felipe hoy**: el Taller tiene «sus propios ingresos». D-31 está vigente en lo contable y nadie lo enmendó (la tercera enmienda de ADR-0547:173-177 está
   escrita pero espera su OK).
2. **D-80 (`DECISIONES-2026-09-21-menu-comercial.md:235-243`) contra ADR-0547 (`:117-122`), en el momento del ingreso.** D-80: «ingreso simulado =
   prendas **despachadas** × la cotización». ADR-0547 (propuesto) **descarta** reconocerlo «al entregar la prenda a la tienda» y recomienda «**al
   venderse**». **Lo que Felipe dice ahora («conforme el taller les hace llegar las prendas a las sedes») coincide con D-80 y contradice la
   recomendación de ADR-0547.** La migración de la cotización también se escribió para D-80 (`20260922160000:38-41`).
3. **Quién paga el ingreso.** D-80: «las tiendas ven esa misma cifra como su costo de referencia». Felipe: ingresos «**proporcionados por CAYLA**».
   Si el que paga es CAYLA (la fila «De la empresa») y no la tienda, las tiendas siguen decidiendo con el costo real (el riesgo que ADR-0547:101-108 quería
   evitar) y el consolidado cuadra en el mismo mes sin calcular «utilidad no realizada» (la razón por la que ADR-0547 descartó el «al entregar»). **Es una
   lectura a confirmar con Felipe, no una decisión.**
4. **Qué precio.** D-82 y la tabla `cotizaciones_maquila` guardan el precio de **coser** (servicio). ADR-0547 propone un precio de **prenda terminada**
   de mayorista (con tela). P-01: la tela la pone CAYLA. Sin resolver (pregunta 1 de ADR-0547:144-145).
5. **ADR-0275:28** (2026-09-28, CAYLA Global): «el Taller se mide contra maquilar afuera (centro de costo), no como una tienda con utilidad inventada».
   Contradice el pedido actual de medirlo como un negocio con ingresos.
6. **Las dos enmiendas de D-31.** La primera (21/22-sep) descartó la cotización; la segunda la revivió el mismo día. Siguen diciendo «descartada»:
   `apps/web/lib/eficiencia-reglas.ts:11` y `docs/datos/modulos/10-produccion-del-taller.md:53`. ADR-0547:169 ya lo anotó como limpieza pendiente.
7. **D-81 (`DECISIONES-2026-09-21-menu-comercial.md:245-249`)** mete «mano de obra del modelo (`productos.costo_mano_obra`)» en el costo de la prenda.
   **P-31 y ADR-0400:438-439** la sacan («costo limpio»; el costo del Taller se ve aparte por mes). La columna `productos.costo_mano_obra` **no existe**
   en producción (17:55). Manda P-31; D-81 quedó viejo en ese punto.
8. **`docs/datos/modulos/10-produccion-del-taller.md:374-385`** (última edición 2026-09-21) dice que no existe la referencia de maquila, que no existe la
   eficiencia y que nada de Producción llega al libro. Las tres ya no son ciertas (`cotizaciones_maquila` desde el 22-sep; `/produccion/eficiencia`;
   `fn_asientos_produccion` y `fn_asientos_pagos_taller` desde el 6 y 7-nov).
9. **`docs/datos/modulos/12-contabilidad.md`** (de la era V1, «última revisión 2026-09-12») dice que la unidad de negocio son las «sedes» con un
   `asientos.unidad_id` que incluye `CCO` (`:42`, `:124`, `:571-572`), que el libro está «construido pero apagado» y que la cuenta es `702`
   (`:545-547`). Hoy: el diario es derivado (ADR-0198), la unidad es la `ubicacion`, **CCO no es ubicación** (lo sin sede es `ubicacion_id = null`,
   «De la empresa») y la cuenta es `7012`.
10. **ADR-0547:34 y :183** dicen «no hay ninguna orden cerrada». Ya hay 4 cerradas (3 con ingreso al stock el 5-nov).
11. **ADR-0594:3** dice que la migración de la categoría de consumibles «NO está en producción». Sí está: hay gastos `consumibles_taller` en oct y nov.
12. **ADR-0453:166** dice «Tienda LIM no tiene personas en Dynamic»; hoy 1 persona con cuenta en Tienda LIM cobra en la planilla del Taller y otra en CCO.
13. **`CLAUDE.md` del repo** dice que en producción `colaboradores.rol` solo acepta `lider` y `colaborador`; hoy hay 5 filas con `integrante`
    (1 en el Taller). Fuera del tema, pero es una afirmación vieja.

### Entre documentos y código

14. **`EstadoResultadosPanel.tsx:230`** dice que la columna del Taller incluye «planilla, **local**, máquinas». El local (alquiler S/ 2,100/mes) **no
    está registrado** en oct ni en nov.
15. **Dos definiciones de «lo que cuesta el Taller» (Brooks: el mismo problema resuelto dos veces).** Estados financieros: planilla por **mes en que
    termina** el período + gastos por mes calendario + **depreciación**. Eficiencia: por **período de planilla (29 → 28)**, **sin depreciación**,
    dividido solo entre prendas de órdenes **cerradas** en el período. Para el mismo noviembre dan S/ 7,691.14 y S/ 7,498.83.
16. **ADR-0547:134** (la regla «prenda propia = variante con un movimiento de producción») deja fuera a OP-1: 57 prendas hechas por el Taller, 40 ya
    vendidas (S/ 2,366.90 con IGV), que no se atribuirían al Taller.
17. **PCGE:** la producción propia entra a `201 Mercaderías` y se vende por `7011`; `211` y `7012` existen sin uso. Es consistente con D-31 pero es
    pregunta abierta del contador (ADR-0547:161).
18. **La 231 no se vacía con OP-1:** su tela (S/ 761.92) entró a 231 al cortar, pero como OP-1 se cerró «ya estaban», no hay movimiento de producción
    que la saque a 201. Además los servicios entran a 231 por lo **pagado** (S/ 432 hasta nov) y salen por lo **devengado** en el costo de la orden
    (S/ 544.47 en las 4 órdenes). La 231 del diario no cuadra con «lo que está en proceso». Detalle contable, no de esta auditoría.

---

## Lo que el ERP hace bien

- **El Taller ya es una unidad con su propia columna** en el Estado de resultados, su cierre de mes propio y su lugar en el consolidado, que es una
  suma exacta (ADR-0198; `fn_estado_resultados`).
- **Su planilla es la real** (bruto + EsSalud + provisiones, ADR-0474), llega sola de Dynamic por la sede de tipo `taller` y se asienta en su columna.
- **Sus activos se deprecian en su columna** (S/ 192.31 al mes) y sus **consumibles** son gasto del Taller, no de la prenda (ADR-0594).
- **La tela y los servicios son inventario** (241 → 231 → 201) y viajan con la prenda al costo real, por promedio ponderado (D-45). El costo de la
  prenda está limpio de planilla, como pidió P-31.
- **Los gastos sin sede no se reparten a ciegas** («De la empresa» aparte, D-32), y existe un precedente de reparto por porcentaje y categoría
  (CAYLA↔CLAURE) que podría reutilizarse si algún día se decide repartir.
- **La pieza del precio ya tiene casa**: `cotizaciones_maquila` + `fn_cotizacion_maquila_vigente` (append-only, con vigencia, nunca inventa un valor) y
  una pantalla para cargarla.
- Medición honesta: sin planilla visible, Eficiencia y Estados financieros dicen «falta» en vez de inventar.

## Lo que falta

- **Cualquier ingreso del Taller**: ni la lente de gestión de ADR-0547 ni el ingreso simulado de D-80 están construidos; 0 cotizaciones; nadie llama
  `fn_cotizacion_maquila_vigente`; 7012 sin uso.
- **El hecho que lo dispararía no ha pasado**: 0 traslados Taller → sede. Las 139 prendas siguen en el almacén del Taller desde el 5-nov.
- **El alquiler del Taller** (S/ 2,100/mes programados, 0 registrados) y su luz/agua: el resultado del Taller está subestimado.
- **Una sola medida de «costo del Taller por mes»** (R8 de ADR-0400 sin construir): Eficiencia no es por mes calendario, no lleva depreciación y reparte
  el costo solo entre las órdenes que cerraron (octubre sale sin prendas; noviembre, inflado a S/ 53.95 por prenda).
- **Asignación de personas**: 1 persona de la planilla del Taller tiene su cuenta en Tienda LIM, y 1 cuenta del Taller cobra como OTRU.
- **Avíos en el costo**: S/ 0 en las 4 órdenes cerradas.
- Dirección del Taller (R10 de ADR-0400) y guía de remisión (D-83): un traslado Taller → tienda aún no tiene punto de partida legal en el sistema.

## Lo que contradice al pedido de Felipe

- **Toda la doctrina y todos los textos de pantalla dicen lo contrario**: «El Taller no le vende a las tiendas», «no vende», «lo cubren las tiendas»,
  «centro de costo» (D-31, ADR-0275, `EstadoResultadosPanel.tsx:230`, `estados-ganancias.ts:201`, `recorrido-plata-reglas.ts:116`). Con el ERP de hoy,
  el Taller **solo puede salir en pérdida**: −S/ 10,464.42 en octubre y −S/ 7,691.14 en noviembre.
- **El momento del ingreso**: Felipe lo pone **al llegar las prendas a las sedes**; la única propuesta escrita y vigente (ADR-0547) lo pone **al vender** y
  descarta expresamente el momento de la entrega. D-80, más vieja, sí lo ponía al despachar.
- **Quién lo paga**: Felipe dice «proporcionados por CAYLA»; D-80 lo carga a las tiendas como su costo de referencia. Si es CAYLA, el diseño es más
  simple (la contrapartida va a «De la empresa» y se cancela en el mismo mes) que cualquiera de las dos propuestas escritas. Hay que preguntarlo.
- **Su gente**: Felipe habla de «su propia gente»; el ERP la decide por la sede de la boleta en Dynamic, no por la ubicación de la cuenta en retail, y hoy
  las dos difieren en 2 personas.


## Agregado del coordinador (2026-12-03, ~18:15–18:40 Lima, solo lectura): la puerta de Recibir

- Existe el proveedor **«CAYLA SAC»** (`retail.proveedores`, creado 2026-09-19) con 42 productos y 5 marcas. Tiene **6 recepciones** (`retail.lotes`) por Recibir mercadería, todas en noviembre: 1-nov Tienda TRU 4 prendas; 6-nov Tienda TRU 264 (dos lotes ligados a un despacho); 14-nov Tienda LIM 31. **299 prendas**, ≈ S/ 8,002 al costo actual, **ninguna ligada a una orden de producción** (`movimientos.produccion_id` nulo). 0 compras o facturas de CAYLA SAC.
- Esas recepciones escriben `costo_historial` con origen `compra` (110 filas, 167 prendas, costo unitario promedio S/ 28.83, de 16 a 85): **el precio del Taller se vuelve `variantes.costo`**, como dijo Felipe.
- Las variantes recibidas así vendieron en noviembre 299 prendas, costo de ventas **S/ 7,725.00**, S/ 14,096.11 con IGV (incluye stock anterior de esas variantes).
- Los productos de CAYLA SAC también llegan por recepciones de otros proveedores (confeccionistas de afuera): 138 prendas de una S.A.C., 15 de dos personas naturales y 184 «Por confirmar».
- Consecuencia: la fila Taller gasta planilla e insumos y no registra el ingreso de lo que entregó por Recibir, mientras la tienda carga el precio del Taller como costo de ventas: el consolidado cuenta dos veces el costo de hacer esas prendas.
- Los 3 traslados con origen Taller (17-sep) no tienen líneas; el de AQP sigue `en_transito`.
