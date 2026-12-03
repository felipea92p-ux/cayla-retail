## ⏱️ Por qué demora cada módulo (2026-12-03) — solo web, sin migración; rama `claude/modulos-performance-optimization-d579de`

Medido en producción con `query_logs` (`edge_logs`, últimas 24 h: `response.origin_time` de cada pedido a la base) y `pg_stat_statements`.
Las lecturas de tablas van bien (mediana < 0,2 s): lo lento son una docena de funciones de la base.

- [x] **Producción ▸ Resumen** (~6,7 s medidos a las 12:03 de Lima): ya no lee el motor de demanda (6 consultas pesadas que no muestra) y el ritmo
      de las 4 sedes sale al empezar, en paralelo. Prueba: `lib/decision-produccion.test.ts`.
- [x] **Producción ▸ Órdenes** (líder): el consejo de «Nueva orden» sale al empezar y «lo que falta recibir» entra a la primera ronda de lecturas.
- [ ] **Sin medir tras publicar:** repetir la consulta de ráfagas (`fn_resumen_variantes_json` por cada 2 s, contando `fn_demanda_sede` y
      `fn_motor_demanda_preparacion`) y comparar: el Resumen debe mostrar ráfagas de 4 ritmos SIN motor y cada ritmo cerca de 1–2 s, no 3,3–4,5 s.
- [ ] **Órdenes, el resto:** el consejo de «Nueva orden» (10 consultas pesadas) se calcula aunque la hoja esté cerrada. Pasarlo como promesa y
      leerlo con `use()` dentro de «Nueva orden», con un `<Suspense>` de sección: la lista sale en ~1 s. Pide `/milimetro` (el esqueleto de la hoja).
- [ ] **Base (pide migraciones y el OK de Felipe para pegarlas):**
  - `fn_demanda_sede` (2,5 s) y `fn_motor_demanda_preparacion` (1,9 s) llaman `fn_item_es_de_claure` (`security definer` + `search_path`) por fila:
    el mismo patrón que volvió 100 veces más lento a Tráfico (2026-10-31). Copia `pg_temp` sin ajustes y medir antes de reescribir.
  - `fn_ordenes_produccion_lista` (0,8–1,7 s) llama `fn_orden_produccion` y `fn_tela_pendiente_de_la_orden` (las dos `security definer`) por orden.
  - `fn_resumen_variantes_json` (0,7–1,8 s por sede, sola): Producción solo usa ventas de 30 días y stock de hoy; una función de la red en una
    pasada evitaría 4 cálculos completos de Existencias.
- [ ] **Los demás módulos (mediana en producción, 24 h):** Análisis `fn_analisis_sede` 2,5 s; Rendimiento `fn_rendimiento_persona_dias` 1,6 s y
      `fn_rendimiento_serie` 1,5 s; Frescura `fn_frescura_sede` 1,1 s; Existencias `fn_piso_plan_lectura` 1 s; Recibir `listar_compras_operativo`
      0,8 s; Productos `fn_productos_facetas` 0,7 s + `fn_productos_listado` 0,55 s (~230 veces al día: lo que más tiempo total suma).
      De `pg_stat_statements` (media histórica): Finanzas ▸ Resumen `fn_resumen_finanzas` 3,8 s, `fn_presupuesto_vs_real` 3,4 s,
      `fn_flujo_caja_real_dias` 3,2 s; Historial de prenda `fn_historial_prenda` 3,8 s; Proveedores `fn_proveedores` 2,1 s.
- [x] `scripts/rendimiento/ui.mjs`, `arboles.mjs` y `observabilidad.mjs` no imprimían nada si la ruta del repo tiene un espacio («Proyectos /»):
      su guarda comparaba `import.meta.url` (con `%20`) contra `process.argv[1]` (con espacio). Ahora usan `pathToFileURL`, como `presupuesto.mjs`.
