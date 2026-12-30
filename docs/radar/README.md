# Radar de innovación

**Último refresco:** 2026-12-28 · **Próximo:** 2027-01-04 (cada lunes, con la rutina semanal; con más de 14 días, `/innovar` avisa)

El radar es la memoria de «lo último» que usa `/innovar` (ADR-0651): lo que salió en el stack del ERP y lo que hacen hoy los mejores, cada cosa
con su fuente, su fecha y un anillo que dice qué tan lista está **para CAYLA** (3 tiendas + 1 taller), no para el mundo en general. Existe para
que cada corrida de `/innovar` no pague una investigación web entera y para que dos corridas digan lo mismo.

| Archivo | Qué tiene |
|---|---|
| [`stack.md`](stack.md) | Novedades de Next.js, React, PostgreSQL, Supabase, Vercel, TypeScript, Zod, Tailwind, herramientas, la plataforma web y la IA |
| [`referentes.md`](referentes.md) | Patrones de los referentes: retail y ERP para el **qué** (Shopify POS, Square, Lightspeed, Odoo, NetSuite…) y software de primer nivel para el **cómo** (Linear, Stripe, Vercel, Apple…) |

## Cómo se lee

**Anillos** (los del radar de ThoughtWorks, aterrizados a este volumen):
- **ADOPTAR**: maduro, encaja ya en este stack y cuesta poco. `/innovar` puede proponerlo en «Ahora».
- **PROBAR**: vale un piloto acotado en una pantalla o un módulo.
- **EVALUAR**: vigilar y entender, sin construir.
- **ESPERAR**: inmaduro o no conviene a este volumen. El porqué queda escrito para no reabrirlo cada semana.

**Horizonte** (en los referentes): `ahora` se construye con el stack actual en días o semanas; `visión` es una apuesta de meses o depende de
algo externo.

**Lo que no es:** una lista de cosas que hay que hacer. Una entrada en ADOPTAR dice que la herramienta está lista, no que CAYLA la necesite: la
propuesta concreta, con su escenario de negocio, la arma `/innovar` y la decide Felipe en `docs/innovacion/README.md`.

## Cómo se refresca

`/innovar radar` (a mano o desde la rutina semanal de cada lunes). El método y los dos prompts de investigación están en
`.claude/skills/innovar/referencia/radar.md`. Cada refresco agrega su sección al tope del registro de abajo.

## Registro de cambios

### 2026-12-28
Refresco semanal (rutina del lunes, semana de fiestas): dos investigaciones en paralelo limitadas a lo publicado desde el 2026-12-21, más una mirada
de solo lectura a Vercel y Supabase. Sin cambios de versión en el repo desde el 2026-12-21 (`next` 16.5.2, `vite` 8.1.5, `pnpm` 12.4.1).

- **Avisos de seguridad que tocan versiones del repo:**
  - nuevo: **GHSA-jg5c-8mvg-5wph** (crítico) en **pnpm 12.0.0–12.9.x**: con una versión armada en el manifiesto de una dependencia, pnpm escribe
    fuera del almacén virtual global. Toca al `pnpm@12.4.1` del repo, pero **solo se dispara con `enable-global-virtual-store` encendido**, y el
    repo no lo enciende. Lo arregla pnpm **12.10.0** (hoy 12.31.0): cambiar `packageManager`. Confirmado en la base de avisos de npm el 2026-12-28
    (la API de avisos de GitHub respondió 403).
  - `pnpm audit` pasa de 2 · 6 · 16 · 3 a **3 · 6 · 15 · 3** (crítico, altos, moderados, bajos), todo en desarrollo o build. Sigue pendiente el
    crítico de vite 8.1.5 (GHSA-p4f5-76q4-ffq7, arreglo 8.1.7) de la semana pasada. Next 16.5.2: sin avisos nuevos después del 15-dic.
- **Stack** (60 entradas: ADOPTAR 19 · PROBAR 22 · EVALUAR 16 · ESPERAR 3):
  - nuevo: **pnpm ≥ 12.10 por el aviso crítico del almacén virtual global** (ADOPTAR).
  - nuevo: **Adaptive Dark Mode de Safari 27.3: declarar `color-scheme`** (ADOPTAR): Safari oscurece por su cuenta las páginas claras que no declaran
    `color-scheme`; el ERP no lo declara en claro, y la boleta y el color de una prenda no deben oscurecerse (ADR-0336). Falta confirmar si viene
    encendido por defecto.
  - nuevo: **Segundo factor obligatorio en Vercel desde el 2027-01-20** (ADOPTAR; fuente secundaria): no rompe el CI (el vigía usa el Deploy Hook),
    sí el panel, el CLI y el conector de cada persona sin segundo factor.
  - ↑ **Temporal**, de EVALUAR a PROBAR: Safari 27.3 (estable el 2026-12-14) lo trae y ya está en los tres motores.
  - salió: **Optimizador de imágenes en modo seguro** (EVALUAR; en Vercel no protege nada que el repo exponga), **View Transitions entre documentos**
    (ESPERAR; el ERP navega como SPA y ya tiene `<ViewTransition>`) y **Passkeys en Supabase Auth** (EVALUAR; sin novedad desde mayo y atado al
    login compartido con Dynamic), por el tope de 60.
  - Corregidos, mismo anillo: salidas estructuradas de Claude (los modelos 5.6 del 2026-12-21 traen un `stop_reason` nuevo cuando el esquema no se
    cumple: tratarlo antes de subir; el repo usa 5.5); TypeScript 7.1 (typescript-eslint 8.77 sigue pidiendo `<6.1`; Knip no depende de la API de
    TypeScript, el radar anterior se equivocaba); Navigation API (`closedby` en `<dialog>` en Safari 27.3); MCP. Versiones al día: vite 8.4.6, CLI
    de Supabase 3.8.0, pnpm 12.31.0, knip 6.59.0, Oxlint 1.100.0, Biome 2.6.12, AI SDK 7.1.21. Postgres 18 sigue sin estar en Supabase hospedado y las
    llaves `anon`/`service_role` se retiran «a inicios de 2027», sin día (documentación de Supabase, consultada 2026-12-28).
- **Referentes** (53 patrones: ADOPTAR 20 · PROBAR 22 · EVALUAR 10 · ESPERAR 1): ninguno entró, subió, bajó ni salió.
  - **50 · Código de producto SUNAT**, lo de más peso, sigue en ADOPTAR: varios PSE y una revista contable dicen que el **rechazo por código de
    producto pasó del 1-ene-2027 al 1-ene-2028** con una actualización de diciembre de las reglas de validación. Solo fuentes secundarias (no se
    encontró el texto de SUNAT): preguntarle a Lucode qué fecha aplica antes del 1-ene. Si se confirma, el próximo refresco lo baja a PROBAR.
  - **25:** la regla de 2027 de **una nota de crédito por comprobante** sigue en pie para el 1-ene-2027 (página de SUNAT modificada el 14-dic); no se
    postergó.
  - Corregidos, mismo anillo: 2 (Odoo 20 sugiere el mín/máx por demanda), 43 (Vercel saca las investigaciones con IA de Observability Plus para
    equipos nuevos desde el 22-dic) y 53 (sin Edition Winter '27 al 28-dic).
- **Lo que se vio en producción** (últimos 7 días, solo lectura):
  - **Tienda (Vercel):** los fallos por leer la hora durante el prerender bajan a **unos seis mil en la semana** (unos cinco mil cien en la ficha de
    prenda, unos novecientos en «arma tu look»), más unos cientos de `use cache` rechazados al terminar el prerender y unas decenas de tiempos
    agotados del probador. Baja con el tráfico de fiestas, no por una versión: `ensureStatic` sigue en ADOPTAR y ninguna novedad de la semana los
    arregla sola.
  - **ERP (Vercel):** lo más frecuente son tiempos agotados de la base en Finanzas ▸ Resumen (unas 25 veces) y, nuevo desde el 23-dic, la foto de
    catálogo con IA rechazada por el proveedor por falta de saldo (unas 20 veces; la pantalla sube la foto real, como pide el principio 9). Siguen la
    tarea diaria de empresas por el permiso de función que le falta, el vigía de invariantes (una regla leve y algún tiempo agotado) y un par de tiempos
    agotados hacia el PSE. Son arreglos del ERP o de la cuenta, no del radar.
  - **ERP y tienda (Sentry):** no se pudo mirar: el conector pidió volver a iniciar sesión.
  - **Configuración:** Node 24.x, Fluid compute encendido y región `gru1` en el ERP y la tienda; Postgres 17.6 en producción.
  - Ninguna propuesta del tablero de innovación pasa a `vencida`: ninguna dependía de Temporal ni de las tres entradas que salieron.
- **Límites:** desde esta sesión no abrieron webkit.org, vercel.com, supabase.com, nextjs.org, postgresql.org, nubefact.com ni ecovis-info.com.pe, y la
  API de avisos de GitHub respondió 403; lo de ahí viene del buscador o de las páginas públicas de github.com, y está marcado en cada entrada.

### 2026-12-21
Refresco semanal (rutina del lunes): dos investigaciones en paralelo limitadas a lo publicado desde el 2026-12-07 (la rutina del 2026-12-14 no dejó
refresco), más una mirada de solo lectura a Vercel y Supabase. En el repo, **Next pasó de 16.4.6 a 16.5.2** el 2026-12-16 (ERP y tienda); lo demás
sigue igual.

- **Avisos de seguridad que tocan versiones del repo:**
  - nuevo: **GHSA-p4f5-76q4-ffq7** (crítico) en **vite 8.0.0–8.1.6**: ejecución de código a distancia, solo si el servidor de desarrollo de Vite
    queda abierto a la red. El repo resuelve vite 8.1.5 (vía vitest) en desarrollo y pruebas; no corre en producción. Lo arregla vite **8.1.7**
    (también 8.2.5, 8.3.7 u 8.4.x), con `pnpm update vitest vite`. Confirmado en la base de avisos de npm el 2026-12-21.
  - nuevo: GHSA-rfgr-cjwv-66j6 (moderado, ReDoS) en `semver` 7.8.5 y 6.3.1, solo en herramientas de build.
  - `pnpm audit` pasa de 1 · 6 · 14 · 3 a **2 · 6 · 16 · 3** (crítico, altos, moderados, bajos), todo en desarrollo o build. Siguen zod 3.25.76
    (GHSA-mrhx-c7xc-m3w5), vitest 4.1.10 (arreglo en 4.1.12), cross-spawn (solo Windows), js-yaml, fast-uri, terser, glob y minimatch.
  - **Next:** el parche del 15 de diciembre trajo **8 avisos (5 altos y 3 moderados)** para 16.0.0–16.5.1, arreglados en **16.5.2**: el repo ya
    lo tiene desde el 16-dic y no le queda aviso pendiente en Next. Hubo backport a la línea 15 (15.5.31), no a 16.4. 16.5.3 (17-dic) no trae
    seguridad. Ojo: la base de avisos de npm todavía no los tiene, así que `pnpm audit` esta semana no sirve de alarma para Next (avisos leídos en
    las páginas públicas de github.com; la API de avisos de GitHub respondió 403).
- **Stack** (60 entradas: ADOPTAR 16 · PROBAR 21 · EVALUAR 19 · ESPERAR 4):
  - «Next 16.5 antes del parche de seguridad del 15-dic» pasa a **«Parche de seguridad de diciembre (16.5.2) — adoptado en el repo el 2026-12-16»**
    (mismo anillo). Se corrige el radar anterior: el parche sí tuvo backport, pero a la 15, no a la 16.4.
  - nuevo: **Launch Week 16 de Supabase: MCP con acceso acotado, versiones en Storage y Connected Logs** (PROBAR; detalles con fuente secundaria).
  - salió: **OrioleDB, Multigres y Pipelines** (ESPERAR), por el tope de 60: dos meses sin novedad, no aplica a un proyecto compartido con Dynamic y
    apunta a un volumen que CAYLA no tiene (principio 5).
  - Corregidos, mismo anillo: TypeScript 7.1 salió final el 2026-12-17 (falta soporte declarado de typescript-eslint y Knip); el piso de Vite sube a
    8.1.7; Sentry volvió a parchar la línea 10 (10.78.2); MCP (imágenes de herramientas remotas en beta en la API de Claude, fuente secundaria);
    las llaves `anon`/`service_role` se retiran «a inicios de 2027», sin día. Versiones al día: supabase-js 2.121.0, CLI de Supabase 3.7.0,
    turbo 2.11.17, pnpm 12.30.1, knip 6.57, Oxlint 1.98, Biome 2.6.11, AI SDK 7.1.16.
  - Postgres 18 sigue sin estar en Supabase hospedado (su documentación, consultada 2026-12-21, solo guía hasta Postgres 17).
- **Referentes** (53 patrones: ADOPTAR 20 · PROBAR 22 · EVALUAR 10 · ESPERAR 1):
  - nuevo: **55 · Pedir el respaldo del gasto en el momento, con lo demás ya rellenado** (PROBAR, ahora; Brex Assistant, 9-dic): para el gasto rápido
    de Caja y la lista de gastos «sin respaldo» de Finanzas. El canal por WhatsApp queda como visión.
  - salió: **34 · Turnos propuestos con pronóstico de ventas** (ESPERAR), el de menor valor: la planilla vive en Dynamic, el horario de pocas personas
    por sede se arma bien a mano y no tuvo novedad en dos semanas. El número queda reservado.
  - Corregidos, mismo anillo: **25, lo de más peso:** desde el 1-ene-2027 una nota de crédito modifica **un solo** comprobante y su importe no puede
    superar el del comprobante (rechazo según los PSE): un cambio o una devolución con prendas de dos boletas sale como dos notas (página de SUNAT
    leída por el buscador y PSE, fuentes secundarias). También 1, 3, 15 (sorteo de boletas: registro hasta el 2-feb-2027), 18 (Shopify perdona una
    parte del saldo: en CAYLA sería un descuento con permiso), 19, 22, 23, 41, 45 (Vercel CI como Deployment Check) y 50 (sin prórroga al 21-dic,
    quedan 11 días) y 53 (sin Edition Winter '27 al 19-dic).
- **Lo que se vio en producción** (últimos 7 días, solo lectura):
  - **Tienda (Vercel):** los fallos por leer la hora durante el prerender siguen igual con Next 16.5.2: **unos quince mil quinientos en la semana**
    (unos trece mil en la ficha de prenda, unos dos mil trescientos en «arma tu look»), más unas decenas de `fetch` y `use cache` rechazados al
    terminar el prerender, tiempos agotados del probador y unas decenas de fallos por el tope de conexiones del usuario de la tienda. Subir de versión
    no los arregló: `ensureStatic` sigue en ADOPTAR por eso, y ninguna novedad de la semana los resuelve sola.
  - **ERP (Vercel):** lo más frecuente sigue siendo el refresco de sesión vencido en el `proxy` (ruido). La tarea diaria de empresas sigue fallando cada
    día por el permiso de función que le falta; nuevo desde el 11-dic, el vigía de invariantes se pasa del tiempo de la base cada día y Finanzas ▸
    Resumen tuvo media docena de tiempos agotados; unos pocos tiempos agotados hacia el PSE al emitir. Son arreglos del ERP, no del radar.
  - **ERP y tienda (Sentry):** no se pudo mirar: el conector pidió volver a iniciar sesión.
  - **Configuración:** Node 24.x en el ERP; Postgres 17.6 en producción.
  - Ninguna propuesta del tablero de innovación pasa a `vencida`: ningún anillo subió ni bajó, y ninguna propuesta dependía de las dos entradas que
    salieron.
- **Límites:** desde esta sesión no abrieron nextjs.org, supabase.com, sunat.gob.pe, linear.app ni devblogs.microsoft.com, y la API de avisos de
  GitHub respondió 403; lo de ahí viene del resumen del buscador o de las páginas públicas de github.com, y está marcado en cada entrada.

### 2026-12-07
Refresco semanal (rutina del lunes): dos investigaciones en paralelo limitadas a lo publicado desde el 2026-11-23 (la rutina del 2026-11-30 no dejó
refresco), más una mirada de solo lectura a Vercel, Sentry y Supabase. Sin cambios de versión en el repo desde el 2026-11-23.

- **Avisos de seguridad que tocan versiones del repo:**
  - **Next anunció para el martes 15 de diciembre un parche de seguridad (8 avisos altos, 1 medio y 1 bajo, más 1 medio en su integración con
    Vercel) que sale solo para la línea 16.5.x.** El repo y la tienda están en 16.4.6: hay que pasar a 16.5 antes del 15 para recibirlo con un
    parche y no con un salto apurado. Los avisos todavía no tienen GHSA (se publican ese día), así que no se pudieron verificar en la base de avisos;
    el anuncio se leyó vía buscador (nextjs.org no abre desde esta sesión) y una fuente secundaria confirma que no habrá parche para 16.4. Que 16.5.0
    (2026-12-02) y 16.5.1 (2026-12-07) existen sí se confirmó en el registro de npm.
  - `pnpm audit` pasa de 0 · 4 · 10 · 3 a **1 · 6 · 14 · 3** (crítico, altos, moderados, bajos), todo en herramientas de desarrollo o de build:
    nuevos `cross-spawn` 7.0.6 vía `eslint` (GHSA-ghv9-86vm-4v8m crítico, GHSA-m6qr-m48x-3xhh y GHSA-w3gc-668g-rf8f altos; los tres solo en
    Windows), `terser` 5.51.2 vía el build de Sentry (GHSA-6jpm-p5cq-9q44) y más avisos de `glob`/`minimatch`. Siguen zod 3.25.76, vitest 4.1.10 y
    vite 8.1.5. Para `next@16.4.6` y `react@19.2.4` la base de npm sigue en cero. La API de avisos de GitHub respondió 403: todo sale de la base de npm.
- **Stack** (60 entradas: ADOPTAR 16 · PROBAR 20 · EVALUAR 19 · ESPERAR 5):
  - nuevo: **Next 16.5 antes del parche de seguridad del 15-dic** (ADOPTAR, con fecha). Reemplaza a «Parche de seguridad 16.4.5», ya adoptado;
    su historia queda dentro de la entrada nueva.
  - nuevo: **Optimizador de imágenes en modo seguro** (EVALUAR; experimental en 16.5).
  - salió: **Vercel Queues (beta pública)**, por el tope de 60: sin novedad en la semana y ya cubierta por Vercel Workflows (corre sobre ella) y por
    Supabase Queues (`pgmq`), que el radar prefiere para la cola de SUNAT.
  - Corregidos, mismo anillo: las llaves heredadas `anon`/`service_role` de Supabase se retiran «a inicios de 2027» según su guía (antes «a fines de
    2026»); Cache Components suma en 16.5 la caché entre despliegues (`'use cache: remote'`); TypeScript 7.1 RC (2026-12-04); AI SDK 7.1; la próxima
    especificación de MCP apunta al 2027-03-30; Temporal en la beta de Safari 27.3 (fuente secundaria). Versiones al día: supabase-js 2.120.0, CLI de
    Supabase 3.5.0, Sentry 11.23.0, vitest 5.1.2, turbo 2.11.14, pnpm 12.26.0, knip 6.53.0.
  - Postgres 18 sigue sin estar en Supabase hospedado (confirmado en su documentación el 2026-12-07); su Launch Week 16 corre del 7 al 11 de diciembre.
- **Referentes** (53 patrones: ADOPTAR 20 · PROBAR 21 · EVALUAR 10 · ESPERAR 2):
  - nuevo: **54 · Ensayar sin efecto antes de aplicar un cambio en lote** (PROBAR, ahora; Linear Automations, 3-dic): la misma función con un modo
    ensayo que muestra qué filas cambiarían y su efecto, sin escribir. Para la rebaja en lote, el mín/máx por categoría y los traslados propuestos.
  - ↑ **50 · Código de producto SUNAT por categoría**, de PROBAR a ADOPTAR (solo guardar el código por categoría, sin enviarlo a Lucode): quedan 25
    días para el 1-ene-2027 y no apareció prórroga; el rechazo reemplaza a las observaciones desde el 25-nov (fuente secundaria). Que viaje en el
    comprobante sigue esperando al contador, a Lucode y a Felipe.
  - Corregidos, mismo anillo: 1, 5 y 22 (Square: pedido automático al proveedor, etiquetas desde el equipo de mano para todos el 8-dic, Squaremates
    con preguntas en lenguaje natural), 10 (un error abierto de Odoo 20 al descontar stock en lote al cerrar la sesión: cada venta, su movimiento),
    15 (sorteo de boletas con DNI de SUNAT, nov-2026 a ene-2027), 23 (conectores MCP limitados por rol en Linear y NetSuite), 25 (7 días para
    comunicar una baja desde 2027), 27 (terminó la gracia de la guía de remisión), 41 y 53.
- **Lo que se vio en producción** (últimos 7 días, solo lectura):
  - **Tienda (Vercel):** los fallos por leer la hora durante el prerender siguen subiendo: **unos catorce mil en la semana** (más de doce mil en la
    ficha de prenda y unos dos mil en «arma tu look»), más unas decenas de `fetch` rechazados al terminar el prerender. `ensureStatic` sigue en ADOPTAR
    por eso. Además, unas decenas de fallos por el tope de conexiones del usuario de la tienda y tiempos agotados del probador: ninguna novedad del
    stack los arregla.
  - **ERP (Vercel):** sigue dominando el refresco de sesión vencido en el `proxy` (ruido). Nuevo desde el 27-nov: una tarea programada diaria de
    empresas falla cada día por un permiso de función que le falta; además la consulta diaria a SIRE vuelve rechazada, el vigía de invariantes repite
    una regla leve y quedan unos pocos tiempos agotados en Ventas sin registrar. Son arreglos del ERP, no del radar.
  - **ERP (Sentry):** lo más frecuente son cortes hacia el servicio local de impresión de la sede en Etiquetas de precio (unas 650 veces) y peticiones
    canceladas en Vender ▸ Historial (unas 430, desde el 30-nov), más cortes de red en Caja. Ninguna novedad del stack los arregla. La tienda sigue
    sin proyecto propio en Sentry.
  - **Configuración:** Node 24.x en el ERP y en la tienda; Postgres 17.6 en producción; el asesor de salud de Supabase no marca nada.
  - Ninguna propuesta del tablero de innovación pasa a `vencida` esta semana (ninguna dependía del 50 ni de Next 16.5).
- **Límites:** desde esta sesión no abrieron nextjs.org, supabase.com, vercel.com, react.dev, postgresql.org, changelog.shopify.com, squareup.com ni
  linear.app, y la API de avisos de GitHub y OSV respondieron 403; lo de ahí viene del resumen del buscador y está marcado en cada entrada.

### 2026-11-23
Refresco semanal (rutina del lunes): dos investigaciones en paralelo limitadas a lo publicado desde el 2026-11-16, más una mirada de solo lectura a
Vercel, Sentry y Supabase. Ninguna versión nueva de `next` (16.4.6 sigue siendo `latest`) ni aviso para next, react, @supabase/*, typescript, turbo,
tailwindcss ni `@sentry/nextjs`.

- **Avisos de seguridad que tocan versiones del repo** (confirmados en la base de avisos de npm el 2026-11-23; todos de desarrollo o de build, ninguno
  corre en producción):
  - nuevo: **GHSA-qxg6-89mg-rqv8** (moderado) en `@vitest/mocker` `<4.1.12`: el arreglo mínimo de vitest sube de 4.1.11 a **4.1.12** (el repo
    está en 4.1.10).
  - nuevo: cinco avisos de **vite 8.0.0–8.1.5** (el repo resuelve 8.1.5, por vitest): GHSA-587h-7wmj-h5pm (alto, solo Windows),
    GHSA-rq7h-c2jc-7f22, GHSA-r825-w8mm-5pxw, GHSA-698v-4r3x-3vcv (moderados) y GHSA-9jrq-w75r-8gcw (bajo). Llega el arreglo (8.1.6) al subir
    vitest a 4.1.12.
  - siguen abiertos: zod 3.25.76 (GHSA-mrhx-c7xc-m3w5, alto) y vitest 4.1.10 (GHSA-82fw-gwwq-j7x9). En indirectas de build: `js-yaml`, `fast-uri`,
    `glob` y `minimatch` (vía eslint, typescript-eslint y el plugin de webpack de Sentry).
- **Stack** (60 entradas: ADOPTAR 16 · PROBAR 20 · EVALUAR 19 · ESPERAR 5):
  - ↑ **`ensureStatic`**, de PROBAR a ADOPTAR, por el cruce con Vercel (abajo).
  - ↑ **Animaciones guiadas por scroll**, de EVALUAR a PROBAR: Baseline «recién disponible» desde octubre (Firefox 159). Corrige el radar anterior.
  - **PostgreSQL 19** salió GA el 2026-11-19; sigue en ESPERAR porque Supabase hospedado no ofrece ni PG18.
  - **Vercel Workflows**: Workflow SDK 5, listo para producción y en todas las regiones (también `gru1`). Mismo anillo.
  - **Branching de Supabase**: fusionar a producción exige un token con alcance propio desde el 2026-11-12 (fuente secundaria).
  - Versiones al día: supabase-js 2.119.2, CLI de Supabase 3.3.0, Sentry 11.16.0, vitest 5.1.1, turbo 2.11.13, knip 6.48.0, pnpm 12.23.0; TypeScript 7.1
    RC sin salir; MCP sin especificación nueva.
- **Referentes** (52 patrones: ADOPTAR 19 · PROBAR 21 · EVALUAR 10 · ESPERAR 2):
  - nuevo: **52 · Ventas cortadas por atributo de la prenda (tejido, color, talla) sin contar doble** (PROBAR, ahora; Shopify Analytics y Sidekick,
    17-nov). Encajaría en Análisis.
  - nuevo: **53 · Congelar el mostrador en temporada alta: solo arreglos** (ADOPTAR, ahora; Shopify POS 11.18/11.19 solo con arreglos hasta fin de año).
    Para Vender, Caja, Cambios y Devoluciones en diciembre; la ventana la decide Felipe.
  - ↑ **50 · Código de producto SUNAT por categoría**, de EVALUAR a PROBAR: faltan 39 días para el 1-ene-2027 y el paso barato (guardar el código por
    categoría sin enviarlo a Lucode) no tiene riesgo. Que viaje en el comprobante espera al contador, a Lucode y a Felipe. El Catálogo 25 volvió a la
    versión 14 (fuentes secundarias).
  - Corregidos, mismo anillo: 5 (Square imprime etiquetas desde el equipo de mano), 12 (Odoo 20, fuente secundaria), 15, 20, 25, 27, 37, 46 (Apple:
    guía de tacto en Mac, respalda no esconder nada solo tras el hover) y 49.
- **Lo que se vio en producción** (últimos 7 días, solo lectura):
  - **Tienda (Vercel):** los fallos por leer la hora durante el prerender crecieron de cientos a **más de doce mil en la semana** (sobre todo la ficha
    de prenda y «arma tu look»), más fallos de `fetch` rechazados al terminar el prerender en las páginas fijas (tiendas, cambios, club, privacidad).
    Es justo lo que `ensureStatic` frena en el build: por eso sube a ADOPTAR.
  - **ERP (Vercel):** sigue dominando el refresco de sesión vencido en el `proxy` (ruido de sesiones viejas); además unas 20 esperas agotadas del PSE,
    tiempos agotados de consulta en Tráfico de la tienda web, Ventas sin registrar y Proveedores, y un aviso diario del vigía de invariantes (una
    regla leve). Ninguna novedad del stack los arregla.
  - **ERP (Sentry):** dominan los «Failed to fetch» del navegador en Vender, Productos y Caja, hacia la base y hacia un servicio local del equipo de la
    sede; son cortes de red que ya cubre ADR-0411. La tienda sigue sin proyecto propio en Sentry.
  - **Configuración:** Node 24.x en el ERP; Postgres 17.6 en producción; el asesor de salud de Supabase no marca nada.
  - Ninguna propuesta del tablero de innovación pasa a `vencida` esta semana.
- **Límites:** desde esta sesión no abrieron changelog.shopify.com, squareup.com, elperuano.pe, postgresql.org, supabase.com ni vercel.com, y la API de
  avisos de GitHub respondió 403; lo de ahí viene del resumen del buscador (marcado como fuente secundaria) y los avisos se confirmaron en la base de
  npm, que replica la de GitHub.

### 2026-11-16
Refresco semanal (rutina del lunes): dos investigaciones en paralelo limitadas a lo publicado desde el 2026-11-13, más una mirada de solo lectura a
Vercel, Sentry y Supabase. Semana tranquila en el stack: ninguna versión mayor ni aviso nuevo para `next@16.4.6`, `react@19.2.4`, supabase-js,
`@sentry/nextjs@10.76.2` ni pnpm 12.4.1.

- **Avisos de seguridad que tocan versiones del repo** (no son de esta semana, pero el radar del 13 no los tenía; confirmados en la base de avisos de
  npm el 2026-11-16): **zod 3.25.76** cae en GHSA-mrhx-c7xc-m3w5 (alto, `<4.6.6`, sin parche para 3.x: agotamiento de memoria al validar
  colecciones grandes con restricciones) y **vitest 4.1.10** en GHSA-82fw-gwwq-j7x9 (moderado, solo máquinas de desarrollo; se corrige con 4.1.11).
- **Stack** (60 entradas: ADOPTAR 15 · PROBAR 20 · EVALUAR 20 · ESPERAR 5):
  - nuevo: **CLI de Supabase v3** (EVALUAR): local por defecto y confirmación antes de tocar lo hospedado. El CI fija 2.118.0, pero un
    `npx supabase` sin versión ya baja v3.
  - ↑ **Zod 4**, de PROBAR a ADOPTAR, por el aviso de arriba.
  - ↑ **`ensureStatic`**, de EVALUAR a PROBAR, por el cruce con Vercel (abajo).
  - **Parche de Next 16.4.5**: adoptado en el repo el 2026-11-13 (16.4.6).
  - **Cache Components**, corregido: el radar del 13 decía que el repo no lo usaba, y `apps/tienda` lo tiene encendido desde ADR-0432. Sigue en
    PROBAR para el ERP.
  - Fechas y versiones al día en PostgreSQL 19 (GA prevista el 2026-11-19, fuente secundaria), TypeScript 7.1 beta, supabase-js, Sentry 10.x,
    Vitest, Turborepo y la IA.
- **Referentes** (50 patrones: ADOPTAR 18 · PROBAR 19 · EVALUAR 11 · ESPERAR 2):
  - nuevo: **50 · Código de producto SUNAT por categoría** (EVALUAR, ahora). SUNAT llevó al 1-ene-2027 el rechazo por código de producto faltante;
    no está claro si alcanza a la ropa. Fuentes secundarias: hay que confirmarlo con el contador y con Lucode.
  - nuevo: **51 · El carrito web del cliente, visible en el mostrador** (EVALUAR, visión; Shopify POS 11.14).
  - salió: **36 · Local-first**, fundido en el 10 (vender sin internet), que era lo único aplicable a este volumen. El número queda reservado.
  - Corregidos, mismo anillo: 1, 3 y 22 (Lightspeed pasó de «próximamente» a beta por invitación, y Squaremates es la entrada por defecto del
    panel de Square), 25 (calendario SUNAT 2027) y 39 (Notion deshace a nivel de API).
- **Lo que se vio en producción** (últimos 7 días, solo lectura):
  - **Tienda (Vercel):** el error más repetido es el del valor inestable (la hora) leído durante el prerender en catálogo, ficha de prenda, inicio
    y looks, cientos de veces por semana, más cortes por el tope de 60 s. Es lo que `ensureStatic` atraparía en el build, y por eso subió.
  - **ERP (Vercel):** lo más frecuente sigue siendo el refresco de sesión vencido en el `proxy`, que es ruido de sesiones viejas. Además, tiempos
    agotados de consulta en Finanzas ▸ Resumen y en Proveedores, y unos pocos cortes del PSE. Ninguna novedad del stack los arregla. Van al tablero
    de innovación (el vigía de rendimiento ya está en curso), no al radar.
  - **ERP (Sentry):** dominan los «Failed to fetch» del navegador contra la base (etiquetas, rótulos, productos, vender). Son cortes de red de las
    sedes que ya cubre ADR-0411.
  - La tienda no tiene proyecto propio en Sentry.
  - **Configuración:** Node 24.x y región `gru1` en los dos proyectos. Postgres 17 en producción (Postgres 18 sigue sin estar en Supabase
    hospedado: confirmado en su documentación).
  - Ninguna propuesta del tablero de innovación pasa a `vencida` esta semana.
- **Límites:** desde esta sesión no abrieron nextjs.org, react.dev, supabase.com, postgresql.org, vercel.com, linear.app ni
  changelog.shopify.com. Lo de ahí viene del resumen del buscador y está marcado como fuente secundaria donde corresponde.

### 2026-11-13 — primer radar
Armado desde cero con dos investigaciones en paralelo (stack y referentes), con fuentes primarias consultadas ese día.
- **Stack:** 59 entradas (ADOPTAR 14 · PROBAR 20 · EVALUAR 20 · ESPERAR 5). La que más urge es **el parche de seguridad de Next 16.4.5/16.4.6**: el
  repo está en 16.4.1 y hay siete avisos de severidad media del 2026-11-03 (verificados en los avisos de GitHub). Postgres 18 todavía no está en
  Supabase hospedado, así que lo suyo queda en EVALUAR o ESPERAR.
- **Referentes:** 49 patrones (34 de retail y ERP · 15 de software de primer nivel; ADOPTAR 18 · PROBAR 19 · EVALUAR 9 · ESPERAR 3; 35 «ahora» y
  14 «visión»). Lo que no se pudo confirmar en la fuente primaria (Toast y NetSuite respondieron 403, algunas fuentes peruanas son secundarias)
  está marcado en cada entrada y al final del archivo.
