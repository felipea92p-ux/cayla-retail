## Las lecturas pesadas hacen fila (2026-12-30) — rama `claude/consultas-eficientes`, ADR-0786

Etapa 1 de cinco del estudio del 30 de diciembre, después de que la base dejara de responder 11 minutos.

### Hecho
- [x] El cupo en la base: `retail.fn_cupo_de_lectura_pesada` y `retail.cupo_de_lecturas` (`20261230230000`, nace apagado). Piden turno `fn_asientos`,
  `fn_dinero_libro_armar`, `fn_resumen_finanzas_partes`, `fn_costo_estimado_resumen` y `fn_finanzas_confianza`. `pnpm pruebas:cupo-de-lecturas-pesadas`.
- [x] La web hace fila: una lectura rechazada (`PT429`) se reintenta sola y en orden; ningún pedido a la base espera más de 20 s; el panel dice
  «Finanzas está ocupada. Reintenta en un momento.» (`lib/lectura-ocupada.ts`).
- [x] «Te toca» se pide 1 vez al recorrer cinco pantallas de Finanzas (antes, 5), y `PreciosEnVivo` no rehace las pantallas bajo `/finanzas`.
- [x] La tormenta (`pnpm carga:tormenta`, `scripts/carga/TORMENTA.md`): el guion del 30 de diciembre cae por memoria sin cupo y pasa con cupo;
  también mide el tope de consultas a la vez por petición (`--a-la-vez-por-apertura`).
- [x] La guía de emergencia (`docs/datos/08-OPERACION.md` §6.4) y la regla (`.claude/rules/lecturas-pesadas.md`).

### Falta
- [x] **`20261230230000` está en producción desde el 2027-01-02** (03:13 de Lima, tiendas cerradas), apagada y comprobada (ADR-0786, paso 2). El
  diccionario está al día con la tabla y la función nuevas (`cupo_de_lecturas` vive con el diario, en Urraca).
- [x] **El cupo está encendido desde el 2027-01-02** (03:42 de Lima, con la web ya publicada; ADR-0786, paso 4). Comprobado en producción: una
  lectura del diario toma su turno, y una transacción que escribe o una lectura sin cuenta no hacen fila.
- [ ] **La prueba con tres computadoras** (ADR-0786, paso 5): abrir Finanzas desde tres equipos a la vez y ver que las pantallas se llenan o dicen
  «Finanzas está ocupada», con la consulta de candados del paso 5. En producción solo se probó una lectura a la vez.
- [ ] **El pool de la API en 15** (Supabase ▸ Data API ▸ Settings; hoy 40). Se puede hacer ya. No bajarlo a 10 sin el cupo encendido: medido, sin
  cupo las lecturas livianas esperaron hasta 6,8 s. Con 15 y sin cupo no está medido.
- [ ] **Decidir el tope de consultas a la vez por petición** (`CONSULTAS_A_LA_VEZ`, ADR-0767; hoy apagado). Medido en la tormenta con el cupo
  encendido y el pool en 15: sin tope, mientras tres computadoras abren Finanzas la venta de control tarda 479 ms de p95 (máximo 1,2 s); con 4,
  144 ms. En local, con 4, el tramo de base de siete de diez pantallas creció entre 11 y 102 ms. Se prueba en Vercel con el antes y el después de
  ADR-0767; la etapa 2 quita la ráfaga de raíz.
- [ ] **Etapa 2 — Finanzas lee lo ya calculado.** La foto del diario también del mes en curso hasta ayer; una foto vencida se rehace una vez y no
  por cada lector; una llamada por pantalla. Lo primero: recibir mercadería vence las fotos de todos los meses aunque el costo no cambie
  (`fn_recalcular_costo_variante` y el disparador `diario_vence` de `variantes`).
- [ ] **Etapa 3 — el mismo arreglo fuera de Finanzas,** por peso medido: `fn_envio_conteos` (14 % del tiempo de base en un rato normal), el stock
  que baja entero con cada venta en Vender, Caja y Existencias que se rehacen con cada venta, `fn_productos_pagina`, Inicio, Análisis, Frescura, y
  las 18 lecturas que arman el libro del dinero sin pasar por el cupo.
- [ ] **Etapa 4 — el candado:** la tormenta en el CI para toda pantalla con lecturas pesadas, presupuesto para las 150 pantallas (hoy 8), el
  registro de consultas lentas para el rol de la API y las alertas de memoria.
- [ ] **Los sondeos no insisten:** rama `claude/sondeos-que-no-insisten`, lista y sin PR. Toca Vender: falta probarla a mano y a 375 px.
- [ ] `PreciosEnVivo` no anota su resultado al pulso nuevo de esa rama: se conecta cuando las dos estén en `main`.
- [ ] La ruta `/api/finanzas/te-toca` paga tres lecturas que no usa (`fn_plata_del_dueno`, las cajas abiertas y `fn_depositos_estimados`).
- [ ] `GastosPulso` rehace la pantalla de Gastos con cada tarjeta que se clasifica.
- [ ] Dynamic comparte la base y el pool, y abre unas 500 veces al día un tablero de unas 30 lecturas: pide la misma auditoría en su repositorio.
