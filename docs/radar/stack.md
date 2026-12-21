# Radar · stack (al 2026-12-21)

Alcance: lo salido o anunciado en ~12 meses (dic-2025 → dic-2026) para Next.js, React, PostgreSQL, Supabase, Vercel, herramientas, plataforma web e IA, filtrado por lo que le sirve a un ERP de 3 tiendas + 1 taller (Next.js 16.5.2 + Supabase con RLS/RPC + Vercel). Refresco semanal del 2026-12-21 sobre el del 2026-12-07: solo cambia lo publicado o descubierto desde el 2026-12-07.
Anillos (ThoughtWorks): **ADOPTAR** · **PROBAR** · **EVALUAR** · **ESPERAR**.

Contexto que cambia el anillo de varias entradas, medido en el repo el 2026-11-13 y revisado contra `pnpm-lock.yaml` el 2026-11-16, el 2026-11-23, el 2026-12-07 y el 2026-12-21 (solo lectura; el único cambio de versión en el repo desde el 2026-11-23 es `next` 16.4.6 → **16.5.2** en `apps/web` y `apps/tienda`, el 2026-12-16, commit «fix(seguridad): sube Next.js a 16.5.2»):
- Ya en uso: `proxy.ts` (no `middleware.ts`), `getClaims()` (5 archivos; quedan 7 con `auth.getUser`, recuento del 2026-11-13; un grep del 2026-12-21 sobre `apps/` y `packages/` sin pruebas da 4 y 15, con otro criterio: no comparable sin rehacer el del 13), llaves `PUBLISHABLE_KEY`, `useEffectEvent` (4 archivos), `document.startViewTransition` a mano (3 archivos el 2026-11-13; 5 en el grep del 2026-12-21), `BarcodeDetector` (`EscanerCamara.tsx`), Tailwind 4.3.2 (lockfile), pnpm 12.4.1, **Next 16.5.2 (ERP y tienda, desde el 2026-12-16; trae el parche de seguridad del 15 de diciembre)**. El CI fija el CLI de Supabase en `supabase@2.118.0` (`ci.yml`, `deriva-diaria.yml`).
- Versiones del repo (declarada · resuelta en el lockfile) frente a lo último en npm (`npm view`, consultado 2026-12-21): **next 16.5.2 → 16.5.3** (16.5.2 el 2026-12-15 con el parche de seguridad; 16.5.3 el 2026-12-17 solo con tres arreglos llevados a la línea estable, sin avisos de seguridad; canary 16.6.0-canary.28, sin 16.6 estable; la línea 15 recibió el mismo parche en 15.5.31); react/react-dom 19.2.4 → 19.3.1 (sin cambio; solo canarios de 19.3); @supabase/supabase-js ^2.45 · 2.110.6 → **2.121.0 (2026-12-21)** (2.120.1 el 2026-12-15); @supabase/ssr ^0.12.3 · 0.12.3 → 0.12.7 (sin cambio desde 2026-09-08); @sentry/nextjs 10.76.2 → 11.29.0 (2026-12-21; **la línea 10 volvió a recibir parches: 10.78.1 el 2026-12-14 y 10.78.2 el 2026-12-16**); zod ^3.25.76 · 3.25.76 → 4.6.7 (sin cambio); typescript ^5 · 5.9.3 → **7.1.2 (7.1 final, 2026-12-17)** (diaria 7.2.0-dev.20261217.1); vitest ^4.1.10 · 4.1.10 → 5.1.2 (sin cambio; 5.2.0-beta.3 el 2026-12-16; 4.x: 4.1.12); vite (transitiva) 8.1.5 → 8.4.5 (2026-12-21); turbo ^2.5 · 2.10.5 → 2.11.17 (2026-12-17); tailwindcss 4.3.2 → 4.3.5 (sin cambio); knip ^6.41 → 6.57.0 (2026-12-19); pnpm 12.4.1 → 12.30.1 (2026-12-17; 13.0.0-alpha.0 el 2026-12-11); CLI `supabase` 2.118.0 (fijado en el CI) → 3.7.0 (2026-12-17; 3.6.0 el 2026-12-10; 3.8.0-beta.12; `v2.stable` 2.122.1 sin cambio; 4.0.0-next.152); `@anthropic-ai/sdk` → 1.23.0 (2026-12-18); `@anthropic-ai/claude-agent-sdk` → 0.3.353 (2026-12-18); `ai` → 7.1.16 (2026-12-20); `@modelcontextprotocol/sdk` 1.32.3 (2026-12-17); oxlint 1.98.0 (2026-12-14); Biome 2.6.11 (2026-12-12).
- **Avisos de seguridad sobre el lockfile (`pnpm audit`, 2026-12-21; 2 críticos, 6 altos, 16 moderados, 3 bajos; el 2026-12-07 eran 1 · 6 · 14 · 3), todos en herramientas de desarrollo o de build, ninguno en el código que corre en producción.** Siguen los de la semana pasada: `zod` 3.25.76 de `apps/tienda` (GHSA-mrhx-c7xc-m3w5, alto); `vitest`/`@vitest/mocker` 4.1.10 (GHSA-82fw-gwwq-j7x9 y GHSA-qxg6-89mg-rqv8, moderados; arreglo 4.1.12); cinco de `vite` 8.0.0–8.1.5 (`server.fs.allow`, `launch-editor`; arreglo 8.1.6); `js-yaml` 4.3.0 (dos altos de CPU, vía `eslint`); `cross-spawn` 7.0.6 (un crítico y dos altos, **solo Windows**, vía `eslint`); `fast-uri` 3.1.8 (cuatro), `terser` 5.51.2, `glob` 13.0.6 (tres) y `minimatch` (dos), del build de Sentry y de typescript-eslint. **Nuevos en el conteo de esta semana:** `vite` 8.1.5 — **GHSA-p4f5-76q4-ffq7 (crítico, CVSS 4.0 9.1, CVE-2026-140097: ejecución remota de código a través del módulo virtual `__vite-browser-external`, solo si el servidor de desarrollo de Vite se expone a la red con `--host` o `server.host`)**, publicado por Vite el 2026-11-10 pero recién en el conteo de esta semana; arreglo `vite` 8.1.7 (o 8.2.5, 8.3.7, y cualquier 8.4.x), así que **el piso de Vite pasa de 8.1.6 a 8.1.7**; y `semver` — GHSA-rfgr-cjwv-66j6 (moderado, ReDoS al leer rangos) en 7.8.5 (vía `eslint-config-next` → typescript-eslint) y 6.3.1 (vía `next` → `styled-jsx` → `@babel/core`, solo en el build); arreglo 7.8.6 y 6.3.2. Vitest 4.1.12 acepta `vite` `^6 || ^7 || ^8`, así que un `pnpm update vitest vite` deja Vite en 8.4.x y cierra los seis de Vite. Las máquinas de desarrollo y el CI corren en macOS/Linux y el repo no expone el servidor de Vite a la red (Vitest corre en Node, sin Browser Mode), así que nada de esto alcanza a producción. **`next@16.5.2`: la base de avisos de npm (consulta `/-/npm/v1/security/advisories/bulk`) no devuelve ningún aviso de Next para 16.5.2, pero tampoco para 16.4.6 ni 16.5.1, que sí están dentro de los ocho avisos del 15 de diciembre:** la base de npm todavía no los cargó, así que `pnpm audit` no sirve como alarma para Next esta semana; la fuente fue la página de avisos del repositorio de Next y sus notas de versión (§1). `react@19.2.4`, `@supabase/*`, `typescript`, `turbo`, `tailwindcss` y `@sentry/nextjs` siguen sin avisos en esa base al 2026-12-21. La API de avisos de GitHub (`gh api /repos/vercel/next.js/security-advisories` y la global `/advisories`) responde que la sesión solo tiene acceso a sus repositorios configurados; las páginas públicas de avisos de github.com sí abrieron.
- Postgres de producción: el proyecto Supabase está en Postgres 17 (major_version 17, también en local). **Postgres 18 todavía no está en Supabase hospedado** (sin anuncio oficial al 2026-12-21; la Launch Week 16 de Supabase, del 7 al 11 de diciembre, no lo trajo; fuente secundaria: issues públicos que dicen que hospedado sigue en 17) y **PostgreSQL 19 salió GA el 2026-11-19**, así que todo lo de PG18/PG19 queda en EVALUAR o ESPERAR.

## Tabla resumen

| Novedad | Tecnología | Anillo |
|---|---|---|
| Parche de seguridad de diciembre (16.5.2) — adoptado en el repo el 2026-12-16 | Next.js | ADOPTAR |
| Cache Components + Partial Prefetching (y caché entre despliegues en 16.5) | Next.js | PROBAR |
| Barreras de error con `catchError` y `retry()` | Next.js | PROBAR |
| Resiliencia de red `experimental.useOffline` | Next.js | EVALUAR |
| React Compiler 1.0 (y su versión en Rust) | Next.js / React | PROBAR |
| `next upgrade --agent` y aviso `agentUpgrade: 'security'` (16.5 suma `--ci`) | Next.js | ADOPTAR |
| `ensureStatic` para la tienda online (↑ 2026-11-23, cruza con Vercel) | Next.js | ADOPTAR |
| Optimizador de imágenes en modo seguro (experimental, 16.5) | Next.js | EVALUAR |
| `useEffectEvent` | React 19.2 | ADOPTAR |
| `<Activity>` | React 19.2 | PROBAR |
| `<ViewTransition>` estable (React 19.3) | React 19.3 | PROBAR |
| Postgres 18 en Supabase (AIO, skip scan, EXPLAIN) | PostgreSQL / Supabase | EVALUAR |
| `uuidv7()` | PostgreSQL 18 | EVALUAR |
| `OLD`/`NEW` en `RETURNING` | PostgreSQL 18 | EVALUAR |
| Columnas generadas virtuales | PostgreSQL 18 | EVALUAR |
| Restricciones temporales `WITHOUT OVERLAPS` | PostgreSQL 18 | EVALUAR |
| PostgreSQL 19 (GA el 2026-11-19) | PostgreSQL 19 | ESPERAR |
| Apagar las llaves heredadas `anon`/`service_role` (retiro movido a inicios de 2027) | Supabase | ADOPTAR |
| Llaves de firma JWT asimétricas + `getClaims()` en todo | Supabase | ADOPTAR |
| La Data API ya no expone tablas nuevas sola | Supabase | ADOPTAR |
| supabase-js 2.45 → 2.121 | Supabase | ADOPTAR |
| Branching 2.0 (ramas sin Git) | Supabase | PROBAR |
| Declarative Schemas 2.0 y desarrollo local sin Docker | Supabase | EVALUAR |
| Advisors de salud, Database Connections y `query_logs` | Supabase | ADOPTAR |
| Supabase Queues (pgmq) + Cron | Supabase | PROBAR |
| Realtime Broadcast from Database | Supabase | PROBAR |
| Passkeys en Supabase Auth (beta) | Supabase | EVALUAR |
| Servidor MCP propio de la app | Supabase | EVALUAR |
| CLI de Supabase v3 (local por defecto) | Supabase | EVALUAR |
| Launch Week 16: MCP con acceso acotado, versiones en Storage y Connected Logs — nuevo | Supabase | PROBAR |
| Fluid compute + precio por CPU activa | Vercel | ADOPTAR |
| Rolling Releases | Vercel | PROBAR |
| Vercel Workflows (Workflow SDK 5, ya en `gru1`) | Vercel | PROBAR |
| BotID | Vercel | PROBAR |
| AI Gateway con presupuestos | Vercel | EVALUAR |
| TypeScript 6.0 (el puente) | TypeScript | ADOPTAR |
| TypeScript 7.0/7.1 (compilador nativo en Go; 7.1 final el 2026-12-17) | TypeScript | PROBAR |
| Zod 4 (↑ por el aviso de memoria en <4.6.6) | Zod | ADOPTAR |
| Tailwind v4.2/v4.3 (scrollbar, gutter, logical, `font-features`) | Tailwind | ADOPTAR |
| Vitest 5 (y Browser Mode con capturas; 4.1.12 y Vite ≥ 8.1.7 por avisos, uno crítico) | Vitest | PROBAR |
| Oxlint con análisis por tipos estable (vs. Biome 2) | Lint | PROBAR |
| Almacén virtual global de pnpm + raíces extra de Next 16.4 | pnpm / Next.js | PROBAR |
| Turborepo 2.9–2.11 (`--affected` componible, caché) | Turborepo | PROBAR |
| Sentry SDK v11 (y Logs GA) | Sentry | EVALUAR |
| CSS Anchor Positioning (Baseline) | Web | PROBAR |
| Navigation API (Baseline) | Web | EVALUAR |
| `field-sizing: content` (Baseline 2026) | Web | ADOPTAR |
| View Transitions entre documentos | Web | ESPERAR |
| Animaciones guiadas por scroll (↑, Baseline octubre 2026) | Web | PROBAR |
| `<select>` personalizable (`appearance: base-select`) | Web | ESPERAR |
| Temporal (fechas y zonas horarias; Safari 27.3 en beta) | Web / JS | EVALUAR |
| WebUSB / Web Serial para la impresora térmica | Web | PROBAR |
| Barcode Detection API | Web | EVALUAR |
| Local-first: Zero 1.0, Electric 1.0, PowerSync | Sync | ESPERAR |
| Salidas estructuradas de Claude (GA) | IA | ADOPTAR |
| PDF + Files API GA + visión de alta resolución (facturas) | IA | PROBAR |
| Caché de prompt automática | IA | ADOPTAR |
| Claude Agent SDK | IA | EVALUAR |
| Especificación MCP 2026-07-28 y MCP Apps | IA | EVALUAR |
| AI SDK 7 (7.1) | IA | EVALUAR |

Conteo: ADOPTAR 16 · PROBAR 21 · EVALUAR 19 · ESPERAR 4 — **60 entradas**.

Cambios del refresco 2026-12-21: **lo urgente de la semana pasada ya está hecho.** El repo subió a **Next 16.5.2 el 2026-12-16** (ERP y tienda), un día después del parche, así que la entrada «Next 16.5 antes del parche del 15-dic» pasa a **«Parche de seguridad de diciembre (16.5.2) — adoptado en el repo el 2026-12-16»** (sigue en ADOPTAR, ahora como hecho). Lo que trajo el parche, verificado en las notas de versión de 16.5.2 y en la página de avisos del repositorio de Next (github.com): **ocho avisos, cinco altos y tres moderados** —no los 8 altos + 1 medio + 1 bajo del anuncio previo—, todos con rango 16.0.0–16.5.1 y arreglados en **16.5.2**; además salió un backport a la línea 15 (**15.5.31**), cosa que el radar anterior descartaba (16.4 no recibió nada). Para este ERP en Vercel, lo que de verdad aplicaba eran el XSS por precarga de `<Link>` con `href` influido desde afuera (GHSA-v7pf-f7p7-pj9g) y el bypass del `proxy` con parámetros repetidos (GHSA-v3w4-h9c5-whmh, que no alcanza al repo porque la autorización vive en RLS, RPC y `exigirModulo`); los altos de imágenes, `distDir` y HEAD en streaming se describen para servidores propios. **16.5.3 (2026-12-17)** no trae seguridad: el repo puede esperar al próximo parche. **Entra** «Launch Week 16 de Supabase» (MCP con acceso acotado por proyecto y confirmación antes de cambios riesgosos, versiones de archivos en Storage y Connected Logs; PROBAR, con detalle solo de fuente secundaria porque supabase.com no abre desde esta sesión) y, para respetar el tope de 60, **sale** «OrioleDB, Multigres y Pipelines» (ESPERAR): sin novedad en dos meses, OrioleDB se elige al crear un proyecto y no aplica al proyecto compartido con Dynamic, y lo demás es para un volumen que no llega (principio 5). No sube ni baja ningún anillo: el optimizador de imágenes en modo seguro se queda en EVALUAR aunque el parche tocó el optimizador (dos avisos altos), porque ambos se describen para servidores propios y en Vercel la optimización la hace la plataforma. Se corrigen **TypeScript** (7.1 final el 2026-12-17, npm 7.1.2: se cae el motivo de esperar por la API), **Vitest/Vite** (aviso crítico GHSA-p4f5-76q4-ffq7 de Vite: el piso pasa a 8.1.7), **Sentry** (la línea 10 volvió a recibir parches: 10.78.1 y 10.78.2), **MCP** (Claude ya recibe imágenes de herramientas MCP remotas, beta del 2026-12-18; SDK 1.32.3), la fecha de retiro de las llaves `anon`/`service_role` (reconfirmada: «inicios de 2027», sin día) y las versiones de supabase-js, CLI de Supabase, Turborepo, pnpm, knip, Oxlint/Biome y la IA. `pnpm audit` pasa de 1 · 6 · 14 · 3 a **2 · 6 · 16 · 3** (crítico, altos, moderados, bajos), todo en herramientas: lo nuevo es el crítico de Vite (solo con el servidor de desarrollo expuesto a la red) y dos ReDoS moderados de `semver`. Ojo: la base de avisos de npm **aún no tiene los avisos de Next del 15 de diciembre** (no marca ni 16.4.6), así que el conteo no los refleja. Para vigilar sin entrada propia: Vercel exigirá segundo factor en todas las cuentas desde el 2027-01-20 (fuente secundaria: resumen semanal de Vercel; revisar las cuentas que publican el ERP y la tienda), Vercel CI como «Deployment Check» (el repo usa GitHub Actions, sin efecto), Firefox 162 estable el 2026-12-15 (fuente secundaria, sin cambio para las entradas web) y el retiro de Claude Opus 4.5 el 2027-01-22 (sin efecto: el repo usa modelos 5.5).

Cambios del refresco 2026-11-23: sube `ensureStatic` (PROBAR → ADOPTAR, por el cruce con Vercel: los fallos de prerender de la tienda pasaron de cientos a más de doce mil en la semana); sube «Animaciones guiadas por scroll» (EVALUAR → PROBAR: Baseline «recién disponible» desde octubre con Firefox 159; el radar anterior lo daba fuera de Baseline); PostgreSQL 19 pasa de RC2 a GA (2026-11-19) y sigue en ESPERAR porque Supabase no ofrece ni PG18; Vercel Workflows se actualiza a Workflow SDK 5 (cifrado de extremo a extremo y ejecución en todas las regiones, incluida `gru1`); el arreglo de Vitest sube a 4.1.12 por un aviso nuevo (GHSA-qxg6-89mg-rqv8) y cinco de Vite; Branching 2.0 exige desde el 2026-11-12 un token con alcance para fusionar a producción; se corrigen versiones de supabase-js, CLI de Supabase, Sentry, Turborepo, pnpm, knip y la IA. No entró ni salió ninguna entrada: sigue en 60 (el tope), y nada de la semana justificaba reemplazar una.

Cambios del refresco 2026-11-16: entra «CLI de Supabase v3»; sube Zod 4 (PROBAR → ADOPTAR); sube `ensureStatic` (EVALUAR → PROBAR, por los errores de prerender de la tienda en Vercel); se corrige Cache Components (la tienda ya lo usa); el parche 16.4.5 queda adoptado; se corrigen versiones y fechas de React, PostgreSQL 19, supabase-js, TypeScript, Vitest, Turborepo, pnpm, Sentry, Tailwind, Oxlint/Biome y la IA. No salió ninguna entrada.

---

## 1. Next.js

### Parche de seguridad de diciembre (16.5.2) — adoptado en el repo el 2026-12-16
- **Qué es:** el parche de seguridad programado de Next del martes 15 de diciembre, que el radar anterior pedía preparar subiendo a 16.5. Según las notas de versión de **16.5.2** y la página de avisos del repositorio de Next (las dos leídas en github.com), son **ocho avisos: cinco altos y tres moderados** —el anuncio previo del 2026-12-01 hablaba de 8 altos, 1 medio y 1 bajo más uno de la integración con Vercel; esa cifra no se confirma—. Altos: GHSA-4f2j-f7g9-g3gf (credenciales de la plataforma filtradas por cadenas de `redirect` en Server Actions; listado en las notas de versión, su página de aviso devuelve 404 desde aquí), GHSA-rq6j-fh97-5944 (un `distDir` propio dentro de `public/` sirve artefactos del build y la llave de cifrado de Server Actions; el `.next` por defecto no está afectado), GHSA-88fg-wmqf-r2vf (DoS por `HEAD` automático en Route Handlers que hacen streaming y no exportan `HEAD`), GHSA-8887-pcm3-cj28 (DoS del optimizador de imágenes con un TIFF armado; 16.5.2 devuelve los TIFF sin optimizar) y GHSA-7v27-pfr2-q832 (DoS del optimizador de imágenes en servidores propios). Moderados: GHSA-v7pf-f7p7-pj9g (XSS por la precarga de un `<Link>` cuyo `href` controla alguien de afuera, sin necesidad de clic), GHSA-v3w4-h9c5-whmh (bypass de autorización en el `proxy` con un parámetro de consulta repetido) y GHSA-ccxq-p9j9-rxm5 (la descarga de fuentes de Turbopack confía en autoridades de certificación comprometidas). Una fuente secundaria dice que desde este parche Next **ya no clasifica como vulnerabilidad un bypass del `proxy` (middleware)**: lo trata como bug común; no se pudo leer en el anuncio oficial.
- **Versión / fecha:** **16.5.2 el 2026-12-15** (rangos afectados 16.0.0–16.5.1; los avisos verificados uno por uno dicen «arreglado en 16.5.2»); backport a la línea 15 en **15.5.31** el mismo día (rango 15.x según el aviso; el radar anterior decía que solo saldría para 16.5.x: corregido); 16.4 no recibió parche. **16.5.3 el 2026-12-17**: tres cambios llevados a la línea estable (`@next/mcp` vuelve a publicarse, una guía de webpack → Turbopack y una prueba de los parámetros repetidos), sin avisos de seguridad. No hay 16.6 estable (canary 16.6.0-canary.28). Historia: el parche de noviembre (16.4.5) quedó adoptado el 2026-11-13 con 16.4.6; 16.5.0 salió el 2026-12-02 con builds de Turbopack más rápidos, `turbopackGc` por defecto, caché entre despliegues, `next build --analyze` y `next upgrade --ci`.
- **Anillo:** ADOPTAR — **ya adoptado en el repo el 2026-12-16** (`apps/web` y `apps/tienda` en `next@16.5.2`, commit «fix(seguridad): sube Next.js a 16.5.2»), un día después del aviso. No hace falta 16.5.3 por seguridad; entra con el próximo `pnpm update` normal. Lo que queda abierto es vigilar el siguiente parche: la base de avisos de npm todavía no tiene estos ocho (no marca ni 16.4.6), así que `pnpm audit` no sirve de alarma para Next y la fuente sigue siendo la página de avisos de GitHub y el aviso `agentUpgrade: 'security'`.
- **Dónde le serviría a este ERP:** las dos apps. En Vercel, lo que de verdad aplicaba: el XSS de `<Link>` (en el ERP los `href` salen de rutas propias; revisar cualquier `href` armado con datos que escribe una persona o un cliente, p. ej. enlaces de la tienda armados desde parámetros) y el de credenciales en `redirect` de Server Actions. El bypass del `proxy` no alcanza al repo: la autorización vive en RLS, en las RPC `security definer` y en `exigirModulo` de cada `layout.tsx`, no en el `proxy.ts` (que es justo lo que el aviso recomienda). Los de imágenes, `distDir` y `HEAD` se describen para servidores propios (los avisos no dicen si Vercel estaba expuesto).
- **Costo o riesgo:** ya pagado. Si Next deja de tratar los bypass del `proxy` como vulnerabilidades, **ningún permiso nuevo debe depender solo del `proxy.ts`**: esa regla ya existe de hecho en el repo (`exigirModulo`, RLS) y conviene dejarla dicha.
- **Fuente:** https://github.com/vercel/next.js/releases/tag/v16.5.2 (2026-12-15); https://github.com/vercel/next.js/releases/tag/v16.5.3 (2026-12-17); https://github.com/vercel/next.js/security/advisories (lista del 2026-12-15) y los avisos GHSA-v3w4-h9c5-whmh, GHSA-88fg-wmqf-r2vf, GHSA-rq6j-fh97-5944, GHSA-8887-pcm3-cj28 y GHSA-v7pf-f7p7-pj9g abiertos uno por uno (rangos, CVSS y condiciones); https://registry.npmjs.org/next (16.5.2 2026-12-15, 15.5.31 2026-12-15, 16.5.3 2026-12-17); https://dev.to/muhammad_rauf_94e46dca55a/nextjs-december-2026-security-release-1652-15531-triage-guide-for-self-hosted-vercel-1hlo y https://vinish.dev/nextjs-december-2026-security-release-16-5-2-15-5-31 (fuentes secundarias; el cambio de política sobre el `proxy`) — consultado 2026-12-21. nextjs.org y netlify.com no abren desde esta sesión. Anteriores: https://nextjs.org/blog/upcoming-nextjs-security-release-december-2026 (2026-12-01) y https://nextjs.org/blog/next-16-5 (2026-12-02), leídos vía buscador — consultado 2026-12-07.

### Cache Components + Partial Prefetching («Instant Navigations»)
- **Qué es:** el nuevo modelo de Next: nada se cachea solo; con `'use cache'` + `cacheLife` se marca qué parte de la pantalla puede guardarse (en el navegador y en el servidor), y Partial Prefetching precarga la «cáscara» de la ruta para que el clic en un enlace pinte al instante. Trae herramientas de desarrollo: *Instant Insights* (avisa qué navegación no es instantánea), *Navigation Inspector* y el ayudante `instant()` para Playwright. **16.5 suma:** caché entre despliegues (una función con `'use cache: remote'` reutiliza lo guardado por el despliegue anterior si su código, sus dependencias y las variables de entorno que lee no cambiaron) y precarga por enlace (un enlace de alta intención puede precargar todo lo cacheado de su destino; la sintaxis `prefetch="navigation"` sale de una fuente secundaria).
- **Versión / fecha:** estable con dos banderas (`cacheComponents`, `partialPrefetching`); recomendado para toda app desde 16.4 (2026-10-06); caché entre despliegues y precarga por enlace en 16.5 (2026-12-02); **será el modelo por defecto en Next 17** (anunciado, sin fecha).
- **Anillo:** PROBAR **para el ERP**. Es el futuro obligatorio del framework y los avisos de noviembre muestran que el caché por inquilino aún tiene aristas. **Corrección del 2026-11-16:** el radar del 13 decía «el repo no lo usa»; `apps/tienda` lo tiene encendido (`cacheComponents` + `partialPrefetching`, ADR-0432). Lo que falta es el ERP (`apps/web`). En producción, la tienda registra en Vercel errores repetidos de «valor inestable (`Date.now()`/`new Date()`) durante el prerender» en el catálogo, la ficha de prenda, el inicio y los looks (cientos por semana), más fetch rechazados al cerrar el prerender: el modelo exige que lo que depende de la hora se mueva a pedido o al cliente, y esa es la lección para un piloto en el ERP.
- **Dónde le serviría a este ERP:** las pantallas de lectura que cambian poco entre clics (Catálogo ▸ Productos, Análisis, Estados financieros): navegar entre ellas sin esqueleto. La sede va en la URL (`?sede=`) en Finanzas, lo que encaja con caché por parámetro. Piloto acotado: un módulo de solo lectura.
- **Costo o riesgo:** cambia cómo se escribe cada página (Suspense obligatorio alrededor de lo dinámico). Riesgo de negocio: cachear algo que depende de la sesión/RLS y servirlo a otra cuenta; el caché nunca debe guardar resultados de RPC con permisos. Choca con el loader global (ADR-0149) y las reglas de espera; hay que medir. La caché entre despliegues le sirve a la tienda (catálogo que no cambia entre publicaciones, ~6 por hora): menos recomputo tras cada despliegue; en el ERP agrava el riesgo de servir un dato viejo, porque lo guardado sobrevive a la publicación.
- **Fuente:** https://nextjs.org/blog/next-16-4 (2026-10-06); https://nextjs.org/blog/next-16-3 (2026-08-03) — consultado 2026-11-13; `apps/tienda/next.config.ts` y errores de ejecución de Vercel (últimos 7 días) — consultado 2026-11-16; https://nextjs.org/blog/next-16-5 (2026-12-02; leído vía buscador) y https://medium.com/@onix_react/release-next-js-16-5-d9495f4ac2e6 (fuente secundaria) — consultado 2026-12-07.

### Barreras de error con `catchError` y `retry()`
- **Qué es:** una barrera de error propia (`catchError` de `next/error`) que no rompe `notFound`/`redirect` y trae `retry()` para volver a pedir los Server Components que fallaron, sin recargar la página.
- **Versión / fecha:** estable en 16.3 (2026-08-03).
- **Anillo:** PROBAR. Bajo costo y encaja con el principio 9 (degradarse con gracia).
- **Dónde le serviría a este ERP:** las barreras de error con Aventurero y `/sin-base` (ADR-0450): un «Reintentar» que rehace solo la sección caída (p. ej. una tarjeta de cifras de Inicio) en vez de toda la pantalla.
- **Costo o riesgo:** bajo; convivir con `error.tsx` existentes y con `<RefrescoTrasCorte />` (ADR-0411).
- **Fuente:** https://nextjs.org/blog/next-16-3 (2026-08-03) — consultado 2026-11-13.

### Resiliencia de red `experimental.useOffline`
- **Qué es:** con la bandera, una navegación, fetch o Server Action que pierde la red queda pendiente y se reintenta al volver la conexión; el hook `useOffline()` dice si se está sin red.
- **Versión / fecha:** experimental desde 16.3 (2026-08-03).
- **Anillo:** EVALUAR. Experimental, y el repo ya resolvió el problema a su manera (ADR-0411, «Sin conexión»).
- **Dónde le serviría a este ERP:** reemplazar código propio de `<RefrescoTrasCorte />` y la píldora «Sin conexión» por la pieza del framework, el día que sea estable.
- **Costo o riesgo:** reintentar una Server Action que guarda (cobrar, ajustar stock) es peligroso si la RPC no es idempotente: hay que comprobar que la llamada no se duplique antes de encenderlo.
- **Fuente:** https://nextjs.org/blog/next-16-3 (2026-08-03) — consultado 2026-11-13.

### React Compiler 1.0 (y su versión en Rust)
- **Qué es:** el compilador que memoiza componentes solo (menos `useMemo`/`useCallback` a mano). 1.0 es estable; Next 16.3/16.4 agregan una versión experimental en Rust dentro de Turbopack (34–46 % menos tiempo hasta la primera pantalla en `next dev` en v0).
- **Versión / fecha:** compilador estable 1.0 (2025-10-07); opción `reactCompiler: true` en Next 16; Rust experimental (`turbopackRustReactCompiler`) desde 16.3, mejorado en 16.4.
- **Anillo:** PROBAR. Estable, pero el repo tiene pantallas con mucho movimiento y efectos (`useEffect` que dependen de identidad); la propia nota de React advierte que la memoización puede cambiar cuándo corre un efecto.
- **Dónde le serviría a este ERP:** pantallas pesadas en el cliente: el ticket de Vender, la planilla de «Ajustar stock», la vista rápida de Productos, Análisis. Las reglas nuevas de `eslint-plugin-react-hooks` (`set-state-in-effect`, `refs`) sirven aunque no se encienda el compilador.
- **Costo o riesgo:** encender por carpeta y fijar versión exacta; medir con las pruebas de movimiento (`*-movimiento.test.ts`) y el recorredor de guías.
- **Fuente:** https://react.dev/blog/2025/10/07/react-compiler-1 (2025-10-07); https://nextjs.org/blog/next-16-4 (2026-10-06) — consultado 2026-11-13.

### `next upgrade --agent` y aviso `agentUpgrade: 'security'`
- **Qué es:** un comando que prepara para el agente de código las guías de migración, codemods y pasos de verificación de una versión a otra; y una opción que, al correr `next dev`/`next build`, avisa cuando hay una versión que corrige vulnerabilidades de la instalada.
- **Versión / fecha:** 16.4 (2026-10-06); `agentUpgrade` es experimental, por defecto `'security'`. **16.5 (2026-12-02) suma `next upgrade --ci`:** instala un flujo de GitHub Actions en el que un agente de código sube la versión y abre un PR cuando sale una nueva.
- **Anillo:** ADOPTAR para `--agent` y el aviso `'security'`. Costo casi cero y el repo se trabaja con Claude Code; habría avisado del 16.4.1 desactualizado, y ahora que `pnpm audit` no ve los avisos de Next del 15 de diciembre (la base de npm no los cargó al 2026-12-21), es la alarma más directa dentro del flujo de trabajo. `--ci` queda fuera por ahora: todo PR del repo se abre con `/abrir-pr` (reservas, choques, pruebas), y un PR abierto por un flujo de Actions se saltaría eso.
- **Dónde le serviría a este ERP:** el ritual de sesión: el aviso sale solo en `next dev`. El salto a 16.5.2 ya se hizo (2026-12-16); para Next 17, `npx next@canary upgrade --agent=latest`.
- **Costo o riesgo:** ninguno con `'security'`. No encender `agentFeedback` (requiere telemetría y envía reportes; el repo es público).
- **Fuente:** https://nextjs.org/blog/next-16-4 (2026-10-06) — consultado 2026-11-13; https://nextjs.org/blog/next-16-5 (2026-12-02; leído vía buscador) — consultado 2026-12-07.

### `ensureStatic` para la tienda online
- **Qué es:** `export const ensureStatic = 'navigation' | 'prefetch' | 'shell'` hace fallar el build si un componente dinámico se cuela en una ruta que debía ser estática.
- **Versión / fecha:** 16.4 (2026-10-06), dentro de Cache Components.
- **Anillo:** ADOPTAR (↑ desde PROBAR el 2026-11-23; antes ↑ desde EVALUAR el 2026-11-16). La tienda ya tiene Cache Components (ADR-0432), así que el requisito estaba cumplido. El 2026-11-16 Vercel mostraba cientos de fallos por semana de rutas de la tienda que leen la hora durante el prerender; el 2026-11-23 eran más de doce mil en la semana, casi todos en la ficha de prenda y en «arma tu look». Es exactamente lo que `ensureStatic` frenaría en el build, cuesta una línea por ruta y el error crece: ya no es un piloto. **2026-12-21:** con Next ya en 16.5.2 siguen igual: unos quince mil quinientos fallos en la semana (unos trece mil en la ficha de prenda y unos dos mil trescientos en «arma tu look», más unas decenas en el catálogo y las páginas fijas). Subir de versión no los arregla; los arregla el cambio de código que `ensureStatic` vigila, y por eso sigue en ADOPTAR (Vercel, errores de ejecución de los últimos 7 días — consultado 2026-12-21).
- **Dónde le serviría a este ERP:** las vitrinas y fichas de producto de `apps/tienda`: garantizar que sigan siendo estáticas (menos cómputo en la factura de Vercel, ADR-0648).
- **Costo o riesgo:** bajo: una línea por ruta, empezando por la ficha de prenda; el primer build probablemente falle y obligue a mover el `Date.now()` a su `<Suspense>` o al cliente, que es justo el arreglo. Es de `apps/tienda`, sin efecto en el ERP.
- **Fuente:** https://nextjs.org/blog/next-16-4 (2026-10-06) — consultado 2026-11-13; errores de ejecución de Vercel del proyecto de la tienda (últimos 7 días) — consultado 2026-11-16.

### Optimizador de imágenes en modo seguro (experimental) — nuevo
- **Qué es:** una implementación alternativa del optimizador de `next/image`, pensada para imágenes de origen no confiable: decodificadores de imagen escritos en lenguajes con memoria segura, el trabajo en un proceso aparte y, en Linux, una caja de arena `seccomp`. Viaja como dependencia de Next (`@next/safe-image-optimization` 0.0.5 en 16.5.1).
- **Versión / fecha:** experimental en Next 16.5 (2026-12-02); antes asomaba en canary.
- **Anillo:** EVALUAR. Experimental y versión 0.0.x; pero el optimizador ya tuvo un aviso en noviembre (bypass de SVG) y es el tipo de pieza donde suelen caer los avisos de seguridad.
- **Dónde le serviría a este ERP:** `ImagenDePrenda` (ADR-0168) y las fotos de catálogo que suben los colaboradores o genera la IA (ADR-0659): imágenes que nadie revisa antes de que el optimizador las abra. En la tienda, las fotos de las fichas.
- **Costo o riesgo:** la bandera exacta no se pudo leer (nextjs.org no abre desde esta sesión); el costo en CPU del proceso aparte, en Vercel, sin medir. **El parche del 15 de diciembre sí tocó el optimizador** (GHSA-8887-pcm3-cj28, DoS con un TIFF armado, y GHSA-7v27-pfr2-q832, DoS en servidores propios; ambos altos y arreglados en 16.5.2), pero **no sube**: los dos avisos se describen para servidores propios y en Vercel la optimización de `next/image` la hace la plataforma, no el proceso de Next, así que el modo seguro no protege nada que el repo exponga hoy. Subiría si la tienda o el ERP salieran de Vercel o si un aviso futuro alcanzara a Vercel.
- **Fuente:** https://nextjs.org/blog/next-16-5 (2026-12-02; leído vía buscador); https://techbytes.app/posts/nextjs-165-release-faster-turbopack-builds/ (fuente secundaria); https://registry.npmjs.org/next (dependencias de 16.5.1) — consultado 2026-12-07; https://github.com/vercel/next.js/security/advisories/GHSA-8887-pcm3-cj28 (2026-12-15) — consultado 2026-12-21.

## 2. React

### `useEffectEvent`
- **Qué es:** un hook para que un efecto lea siempre el valor más reciente de props/estado sin tener que reiniciarse cuando ese valor cambia.
- **Versión / fecha:** estable en React 19.2 (2025-10-01).
- **Anillo:** ADOPTAR. Ya está en 4 archivos del repo; falta volverlo la forma estándar.
- **Dónde le serviría a este ERP:** suscripciones y temporizadores que leen estado: la pregunta cada 5 min de «Hay una versión nueva», el aviso de cierre de caja, `useEscapeLibre`, los atajos de teclado de las hojas. Evita dependencias falsas en `useEffect`.
- **Costo o riesgo:** bajo. Funciona con `eslint-plugin-react-hooks` reciente.
- **Fuente:** https://react.dev/blog/2025/10/01/react-19-2 (2025-10-01) — consultado 2026-11-13.

### `<Activity>`
- **Qué es:** un componente que oculta una parte de la pantalla sin desmontarla (modo `hidden`/`visible`): conserva su estado y puede pre-renderizar en segundo plano.
- **Versión / fecha:** estable en React 19.2 (2025-10-01).
- **Anillo:** PROBAR. No se usa en el repo; tiene encaje claro en pestañas con estado caro.
- **Dónde le serviría a este ERP:** pestañas que hoy pierden lo escrito o se vuelven a cargar al cambiar (pestañas de Análisis, de Configuración, pasos de Nuevo producto, «Contar» de Recibir): volver a la pestaña con todo como estaba.
- **Costo o riesgo:** lo oculto sigue ocupando memoria; los efectos se pausan al ocultar (revisar temporizadores y animaciones de ADR-0136).
- **Fuente:** https://react.dev/blog/2025/10/01/react-19-2 (2025-10-01) — consultado 2026-11-13.

### `<ViewTransition>` estable (React 19.3)
- **Qué es:** un componente que anima entradas, salidas, movimientos y cambios de tamaño usando la View Transition API del navegador, con tipos de transición (`addTransitionType`) y animación del paso de Suspense a contenido. 19.3 también trae Fragment refs, `browser()` (sacar un componente del render en servidor) y soporte de Trusted Types.
- **Versión / fecha:** estable en React 19.3 (2026-09-09); Next 16.4 la incluye.
- **Anillo:** PROBAR. El repo llama a `document.startViewTransition` a mano en 3 lugares (Observatorio, tema, Inicio de almacén).
- **Dónde le serviría a este ERP:** reemplazar esos tres usos manuales por la pieza de React; animar el cambio de vista GRILLA/TABLA o una fila que se abre, sin escribir `flushSync`.
- **Costo o riesgo:** subir `react`/`react-dom` de 19.2.4 a 19.3.1 (sigue siendo la última en npm al 2026-12-07; no hay 19.4 anunciada ni entrada nueva en el blog de React; Next 16.5 no la exige). Debe respetar «Las animaciones arrancan apagadas» (ADR-0625): envolver con `useQuieto()` y pasar por ADR-0136 antes de cualquier animación nueva. Nota de seguridad: 19.3.1 es también el parche del RCE en `react-server-dom-*` (GHSA-xqc2-xf4c-x3h3, crítico, publicado 2026-10-14 y sumado a la base de avisos el 2026-11-10); el ERP no se ve afectado porque Next trae su propia copia del runtime de RSC y ese fallo lo corrigió Next 16.4.1 (GHSA-673q-mjm6-r5xr). El repo no instala `react-server-dom-*` aparte.
- **Fuente:** https://react.dev/blog/2026/09/09/react-19-3 (2026-09-09) — consultado 2026-11-13; https://github.com/advisories/GHSA-xqc2-xf4c-x3h3 (2026-10-14) y https://github.com/advisories/GHSA-673q-mjm6-r5xr (2026-10-14) — consultado 2026-11-16.

## 3. PostgreSQL

### Postgres 18 en Supabase (AIO, skip scan, EXPLAIN con buffers)
- **Qué es:** PG18 trae E/S asíncrona (hasta 3× en lecturas), *skip scan* en índices B-tree de varias columnas (usa el índice aunque la consulta no filtre la primera columna), `EXPLAIN ANALYZE` con buffers por defecto y `pg_upgrade` que conserva estadísticas.
- **Versión / fecha:** PG18 estable el 2025-09-25 (última menor 18.7, 2026-11-12). **En Supabase hospedado aún no está** al 2026-12-21 (la Launch Week 16, del 7 al 11 de diciembre, terminó sin anunciarlo; fuente secundaria: issues públicos de proyectos que lo siguen): el último comentario del personal (2026-05-04) habla de «eventualmente en 2026», y no hay entrada en el changelog que lo active; los proyectos nuevos siguen naciendo en 17 (fuente secundaria para esto último). Con PG19 ya GA, Supabase queda dos versiones mayores atrás.
- **Anillo:** EVALUAR. Es la puerta de todas las entradas de PG18 de abajo; no depende de nosotros.
- **Dónde le serviría a este ERP:** las RPC de listado y Análisis que filtran por `(ubicacion_id, variante_id, …)` sin la primera columna (skip scan); el vigía `/api/salud` se beneficia de lecturas más rápidas.
- **Costo o riesgo:** la subida la decide Supabase y afecta al proyecto de Dynamic entero (retail vive en su schema). Reindexar `pg_trgm` y FTS tras el upgrade; `md5` deprecado.
- **Fuente:** https://www.postgresql.org/about/news/postgresql-18-released-3142/ (2025-09-25); https://github.com/orgs/supabase/discussions/42681 (comentario 2026-05-04) — consultado 2026-11-13; https://pulore.com/postgresql-end-of-life y https://www.webhound.ai/p/cloud-databases-adding-postgresql-18-support-in-2026-8se2lb (fuentes secundarias) — consultado 2026-11-23; búsqueda sin novedad (discusión #42681 y changelog vía buscador) — consultado 2026-12-07; https://supabase.com/launch-week (Launch Week 16, leída vía buscador) y https://github.com/NicolaiDolmer/CyclingZone/issues/6529 (fuente secundaria) — consultado 2026-12-21.

### `uuidv7()`
- **Qué es:** función nativa que genera UUID ordenados por tiempo: mejor localidad en índices que `gen_random_uuid()` en tablas que solo crecen.
- **Versión / fecha:** PG18 (2025-09-25).
- **Anillo:** EVALUAR. Espera PG18 en Supabase; no justifica migrar ids existentes.
- **Dónde le serviría a este ERP:** las tablas append-only de alto volumen: `movimientos`, líneas de venta, logs de comprobantes SUNAT. Solo para tablas nuevas.
- **Costo o riesgo:** el UUIDv7 deja ver la hora de creación en el id (no usar en ids que salgan en URLs públicas de la tienda si eso importa). Zod 4 ya trae `z.uuidv7()`.
- **Fuente:** https://www.postgresql.org/about/news/postgresql-18-released-3142/ (2025-09-25) — consultado 2026-11-13.

### `OLD`/`NEW` en `RETURNING`
- **Qué es:** `UPDATE … RETURNING old.cantidad, new.cantidad` devuelve el valor de antes y el de después en la misma sentencia (también en `INSERT`, `DELETE`, `MERGE`).
- **Versión / fecha:** PG18 (2025-09-25).
- **Anillo:** EVALUAR. Espera PG18 en Supabase.
- **Dónde le serviría a este ERP:** las RPC que actualizan el snapshot `stock` y escriben el `movimiento`: obtener «antes/después» sin un `SELECT … FOR UPDATE` previo, y el «Deshacer» de los avisos sin otra lectura.
- **Costo o riesgo:** reescribir RPC `security definer` delicadas (stock y caja son decisión de Felipe).
- **Fuente:** https://www.postgresql.org/about/news/postgresql-18-released-3142/ (2025-09-25) — consultado 2026-11-13.

### Columnas generadas virtuales
- **Qué es:** columnas calculadas al leer (no ocupan disco) y ahora el tipo por defecto de `GENERATED ALWAYS AS`.
- **Versión / fecha:** PG18 (2025-09-25).
- **Anillo:** EVALUAR. Espera PG18; ojo con el cambio de valor por defecto.
- **Dónde le serviría a este ERP:** derivados simples que hoy se repiten en vistas o en `lib/*.ts`: margen = precio − costo, nombre visible de la variante (modelo + color + talla).
- **Costo o riesgo:** un `GENERATED … ` escrito sin `STORED` cambia de comportamiento entre versiones; las migraciones nuevas deben decir `STORED` o `VIRTUAL` explícito.
- **Fuente:** https://www.postgresql.org/about/news/postgresql-18-released-3142/ (2025-09-25) — consultado 2026-11-13.

### Restricciones temporales `WITHOUT OVERLAPS`
- **Qué es:** `PRIMARY KEY (sede_id, vigencia WITHOUT OVERLAPS)` impide en la base que dos rangos de fechas se pisen; `PERIOD` hace lo mismo en llaves foráneas.
- **Versión / fecha:** PG18 (2025-09-25); PG19 suma `UPDATE/DELETE … FOR PORTION OF`.
- **Anillo:** EVALUAR. Encaja con el principio 2 (estado imposible = esquema mal), pero espera PG18.
- **Dónde le serviría a este ERP:** campañas y precios con vigencia (dos campañas en la misma categoría y fechas), turnos/asistencia, metas por mes: hoy se cuidan con validación en RPC; esto lo vuelve un candado de la base.
- **Costo o riesgo:** requiere `btree_gist`; Supabase avisó que índices `btree_gist` pueden requerir reindexado tras sus parches (2026-09-25).
- **Fuente:** https://www.postgresql.org/about/news/postgresql-18-released-3142/ (2025-09-25); https://supabase.com/changelog (entrada 2026-09-25) — consultado 2026-11-13.

### PostgreSQL 19 (GA)
- **Qué es:** `INSERT … ON CONFLICT DO SELECT … RETURNING` (devuelve la fila que chocó), `GROUP BY ALL`, `FOR PORTION OF`, inserciones con FK hasta 2× más rápidas, `REPACK CONCURRENTLY`, `WAIT FOR LSN`, autovacuum paralelo, la extensión `pg_plan_advice` (guiar planes de consulta) y réplica lógica de secuencias; JIT apagado y `lz4` por defecto; se quita la autenticación RADIUS.
- **Versión / fecha:** Beta 1 el 2026-06-04; RC1 el 2026-10-15; RC2 el 2026-11-12; **GA (19.0) el 2026-11-19**, unas seis semanas más tarde de lo planeado; soporte hasta noviembre de 2031. Se cayeron del alcance SQL/PGQ (consultas de grafos) y el encendido de checksums en línea, que pasan a candidatos de PG20. El anuncio oficial existe (lo indexa el buscador), pero postgresql.org no se pudo abrir desde esta sesión: la lista de funciones sale de fuentes secundarias.
- **Anillo:** ESPERAR. Ya es GA, pero Supabase aún no ofrece ni PG18; el día que llegue, convendrá saltar directo a 19 si Supabase lo permite.
- **Dónde le serviría a este ERP:** `ON CONFLICT DO SELECT` simplifica RPC idempotentes (doble clic en «Cobrar», ADR-0356); inserts con FK más rápidos ayudan a `movimientos`.
- **Costo o riesgo:** ninguno hoy; vigilar.
- **Fuente:** https://www.postgresql.org/about/news/postgresql-19-released-3449/ (2026-11-19; visto en el buscador, no abierto); https://www.postgresql.org/about/news/postgresql-19-beta-1-released-3313/ (2026-06-04) — consultado 2026-11-13; https://tecadmin.net/postgresql-19-released/ y https://www.linuxcompatible.org/story/postgresql-19-released-key-features-changes-and-upgrade-guide (fuentes secundarias) — consultado 2026-11-23.

## 4. Supabase

### Apagar las llaves heredadas `anon`/`service_role`
- **Qué es:** Supabase reemplaza las llaves JWT de larga vida por `sb_publishable_…` (respeta RLS) y `sb_secret_…` (salta RLS, bloqueada en navegadores). Las heredadas siguen vivas hasta que se apagan a mano en *Settings ▸ API Keys*.
- **Versión / fecha:** nuevas llaves disponibles desde 2025. **Corrección del 2026-12-07:** la guía oficial de llaves y la de migración ahora dicen que `anon` y `service_role` se retiran **«a inicios de 2027»** (early 2027), ya no «a fines de 2026»; sigue sin día exacto. Es la segunda vez que la fecha se corre. **Reconfirmado el 2026-12-21:** las dos guías siguen diciendo «early 2027», sin día; la Launch Week 16 no trajo novedad sobre esto.
- **Anillo:** ADOPTAR. Baja la presión (ya no son cinco semanas, son unos meses), pero no el motivo: las llaves heredadas son JWT de larga vida y apagarlas es seguridad, no solo cumplir un plazo. Las páginas de terceros que dicen «31 de diciembre de 2026» quedaron desactualizadas.
- **Dónde le serviría a este ERP:** el repo ya usa `PUBLISHABLE_KEY` (7 archivos); falta confirmar que `lib/supabase-admin.ts` use una `sb_secret_` y no el JWT `service_role`, revisar Vercel, CI, scripts y vigías, y luego **apagar las heredadas**. Ojo: el proyecto es el de Dynamic, así que apagar afecta a Dynamic también.
- **Costo o riesgo:** decisión que toca dos sistemas (regla de «más de un módulo»): coordinar con Dynamic antes de apagar.
- **Fuente:** https://supabase.com/docs/guides/api/api-keys ; https://supabase.com/blog/jwt-signing-keys (2025-07-14) — consultado 2026-11-13; https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys — consultado 2026-11-16; https://agentdeals.dev/shutdowns/supabase-2026-12-31-supabase-legacy-api-keys (fuente secundaria, fecha no confirmada) — consultado 2026-11-23; https://supabase.com/docs/guides/getting-started/api-keys y https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys («early 2027»; leídas vía buscador, supabase.com no abre desde esta sesión); https://getvoroa.com/blog/supabase-api-keys-deprecation/ (fuente secundaria) — consultado 2026-12-07; mismas dos guías oficiales vía buscador (siguen en «early 2027») — consultado 2026-12-21.

### Llaves de firma JWT asimétricas + `getClaims()` en todo
- **Qué es:** con llaves asimétricas, `getClaims()` verifica el token localmente con Web Crypto (llave pública en caché) en vez de llamar a Auth como `getUser()`.
- **Versión / fecha:** lanzado el 2025-07-14; proyectos existentes migrados el 2025-10-01.
- **Anillo:** ADOPTAR. Ya en 5 archivos; quedan 7 con `auth.getUser`.
- **Dónde le serviría a este ERP:** `proxy.ts`, `exigirModulo` y los layouts: una llamada de red menos por pantalla, y la sesión se valida aunque Auth no responda (principio 9, ADR-0450).
- **Costo o riesgo:** `getClaims()` no detecta una cuenta suspendida hasta que expire el token; donde importe (suspender a alguien al instante) mantener `getUser` o verificar contra `colaboradores`.
- **Fuente:** https://supabase.com/blog/jwt-signing-keys (2025-07-14) — consultado 2026-11-13.

### La Data API ya no expone tablas nuevas sola
- **Qué es:** las tablas nuevas del schema `public` ya no quedan expuestas automáticamente a la Data API/GraphQL: requieren `grant` explícito. Por defecto en proyectos nuevos desde 2026-05-30 y **aplicado a todos desde 2026-10-30**. También: `pg_graphql` deja de activarse solo y el OpenAPI no se entrega a la llave anónima.
- **Versión / fecha:** anunciado 2026-04-28; vigente 2026-10-30.
- **Anillo:** ADOPTAR (como regla de migraciones).
- **Dónde le serviría a este ERP:** una tabla nueva leída desde el navegador o con `.from()` necesita su `grant` en la migración. Las que solo se leen por RPC `security definer` siguen igual (y es lo más seguro, ya es la convención del repo).
- **Costo o riesgo:** «la tabla no aparece» parecerá un bug de RLS; documentarlo en CLAUDE.md junto a las reglas del SQL Editor.
- **Fuente:** https://supabase.com/changelog (entradas 2026-04-28, 2026-01-26, 2026-02-17) — consultado 2026-11-13.

### supabase-js 2.45 → 2.121
- **Qué es:** 2.119.0 (2026-11-04) reintenta solo los GET/HEAD a PostgREST ante errores transitorios (desde 2026-04-20), infiere tipos de funciones `SETOF` en `.select()`, y PostgREST v14 da ~20 % más rendimiento en GET.
- **Versión / fecha:** estable; las librerías dejaron Node 20 el 2026-06-30 y exigirán TypeScript ≥ 5.0 desde 2027-01-31.
- **Anillo:** ADOPTAR. El repo declara `^2.45.0` y el lockfile resuelve 2.110.6; la última es **2.121.0 (2026-12-21)** (2.120.1 el 2026-12-15); sus notas no se leyeron (supabase.com no abre desde esta sesión), así que no se sabe qué traen (`@supabase/ssr`: 0.12.3 → 0.12.7, sin cambio desde 2026-09-08). Ningún aviso de seguridad para esas versiones en la base de avisos de npm al 2026-12-21. La Launch Week 16 rehízo los SDK oficiales de Flutter, Swift y Python y sumó uno de Go; el de JavaScript no figura entre los rediseñados (fuente secundaria).
- **Dónde le serviría a este ERP:** las RPC de listado y búsquedas: menos errores visibles por un corte breve; tipos mejores en `packages/database`.
- **Costo o riesgo:** bajo (misma versión mayor). Revisar que el reintento no aplique a nada que escriba (solo GET/HEAD, según Supabase) y que `datos:comparar` siga verde. Desde el 2026-11-10 Supabase retira cuatro cifrados viejos de TLS 1.2 en sus API HTTP (no toca la conexión directa a Postgres): sin efecto en Vercel, pero un script antiguo podría notarlo.
- **Fuente:** https://supabase.com/changelog (entradas 2026-04-20, 2025-12-11, 2025-10-22, 2026-05-08, 2026-07-10) — consultado 2026-11-13; https://registry.npmjs.org/@supabase/supabase-js (2.119.0, 2026-11-04); https://supabase.com/changelog (cifrados TLS, 2026-11-10; leído vía buscador) — consultado 2026-11-16; https://registry.npmjs.org/@supabase/supabase-js (2.119.2, 2026-11-19) — consultado 2026-11-23; https://registry.npmjs.org/@supabase/supabase-js (2.120.0, 2026-11-30) — consultado 2026-12-07; https://registry.npmjs.org/@supabase/supabase-js (2.120.1 2026-12-15, 2.121.0 2026-12-21) — consultado 2026-12-21.

### Branching 2.0 (ramas sin Git)
- **Qué es:** ramas de base creadas desde el panel, CLI o API, sin conectar GitHub: copian schema, funciones y configuración (no los datos) y se fusionan a producción desde el panel con revisión de cambios.
- **Versión / fecha:** anunciado 2025-07-16 (vista previa); desde 2026-05-07 las ramas funcionan sin Git por defecto; 2026-10-15 migraciones y funciones más rápidas en ramas.
- **Anillo:** PROBAR. Ataca el dolor más caro del repo: pegar migraciones en el SQL Editor de producción (deadlocks, prefijo `retail.`, líneas agregadas).
- **Dónde le serviría a este ERP:** ensayar una migración «partida en partes» (ADR-0195) en una rama idéntica a producción antes de pegarla; probar la segunda llave que tumbó Existencias (memoria del 2026-11-10).
- **Costo o riesgo:** la rama copia el proyecto de Dynamic entero; roles creados en el panel no se copian; costo por rama (no publicado en el anuncio; ver precios). Requiere coordinación con Dynamic. **Cambio desde el 2026-11-12:** fusionar una rama a producción exige un token personal con alcance («Production Branches: Read-write»); un token viejo sin alcance falla (fuente secundaria: resumen del changelog vía buscador).
- **Fuente:** https://supabase.com/blog/branching-2-0 (2025-07-16); https://supabase.com/changelog (2026-05-07) — consultado 2026-11-13; https://supabase.com/changelog (2026-11-12; leído vía buscador, supabase.com no abre desde esta sesión) — consultado 2026-11-23.

### Declarative Schemas 2.0 y desarrollo local sin Docker
- **Qué es:** el schema vive como archivos SQL en el repo y `pg-delta` genera la migración por diferencia; y una pila local que corre como procesos nativos (sin Docker), varias por carpeta.
- **Versión / fecha:** anunciados en Supabase Select 2026 (2026-10-02); local sin Docker en alfa (apagado por defecto).
- **Anillo:** EVALUAR. Muy nuevo y choca con la forma actual (migraciones con reservas `pnpm reservar migracion`, reemplazos anclados).
- **Dónde le serviría a este ERP:** las pilas locales compartidas entre sesiones (puertos 54621…, «base local con huecos»): una pila por worktree sin Docker reduciría choques.
- **Costo o riesgo:** alfa; cambiar el flujo de migraciones toca ADR-0381 y los candados del CI.
- **Fuente:** https://supabase.com/blog/supabase-select-2026-recap (2026-10-02) — consultado 2026-11-13.

### Advisors de salud, Database Connections y `query_logs`
- **Qué es:** avisos automáticos de tasa de error en Data API, Auth, Storage y Edge Functions; una vista de sesiones, consultas largas o bloqueadas (con cancelar/terminar); y una herramienta MCP `query_logs` para leer logs desde el agente.
- **Versión / fecha:** health checks 2026-09-18; resto en Select 2026 (2026-10-02), activos por defecto.
- **Anillo:** ADOPTAR. Costo cero y encajan con ADR-0450 (la base caída) y la skill de observabilidad.
- **Dónde le serviría a este ERP:** ver en el panel la consulta que se queda colgada (deadlocks del SQL Editor, `40P01`); el CLAUDE.md ya usa `query_logs` para diagnosticar pegados raros. Se complementa con Connected Logs (Launch Week 16, entrada propia).
- **Costo o riesgo:** ninguno; respetar «acceso de lectura a producción» (transacción de solo lectura).
- **Fuente:** https://supabase.com/blog/supabase-select-2026-recap (2026-10-02); https://supabase.com/changelog (2026-09-18) — consultado 2026-11-13.

### Supabase Queues (pgmq) + Cron
- **Qué es:** colas durables dentro de Postgres (`pgmq`) y tareas programadas (`pg_cron`) administradas desde el panel.
- **Versión / fecha:** lanzadas en Launch Week 13 (2024-12-10; anterior a la ventana de 12 meses, se incluye por encaje); `pgmq` 1.5.1 cambió `delay` (2025-10-08).
- **Anillo:** PROBAR. Mantiene la cola junto a los datos, con la misma transacción que la venta.
- **Dónde le serviría a este ERP:** la cola de comprobantes a transmitir a SUNAT vía Lucode: la venta encola en la misma transacción y un trabajador reintenta con espera creciente; avisos programados (cierre de caja, apartados vencidos).
- **Costo o riesgo:** decidir dónde corre el trabajador (Edge Function, Vercel Cron o Workflows). Todo lo que da validez legal a un comprobante requiere OK de Felipe.
- **Fuente:** https://supabase.com/changelog (entradas 2024-12-10 y 2025-10-08) — consultado 2026-11-13.

### Realtime Broadcast from Database
- **Qué es:** emitir mensajes de Realtime desde un disparador de Postgres (con autorización RLS sobre `realtime.messages`), en vez de escuchar cambios de tablas enteras; desde junio 2026 acepta cargas binarias.
- **Versión / fecha:** anunciado en el resumen de marzo 2025 (2025-04-08; anterior a la ventana); binario 2026-06-11; el schema `realtime` quedó bloqueado a cambios el 2026-07-14.
- **Anillo:** PROBAR.
- **Dónde le serviría a este ERP:** avisos de stock y traslados en camino entre sedes, el Observatorio y «N mirando ahora» sin consultar cada X segundos; la caja que otra pantalla cerró.
- **Costo o riesgo:** cada mensaje cuenta en el plan; RLS de `realtime.messages` debe calzar con `fn_ve_modulo`.
- **Fuente:** https://supabase.com/changelog (entradas 2025-04-08, 2026-06-11, 2026-07-14) — consultado 2026-11-13.

### Passkeys en Supabase Auth (beta)
- **Qué es:** inicio de sesión sin contraseña con WebAuthn (huella, Face ID, llave del equipo).
- **Versión / fecha:** beta desde 2026-05-28.
- **Anillo:** EVALUAR. Beta, y el login lo comparte Dynamic.
- **Dónde le serviría a este ERP:** colaboradores en el Mac mini de la sede: entrar con la huella en vez de escribir contraseña, más seguro en un equipo compartido.
- **Costo o riesgo:** coordinar con Dynamic (mismo Auth); terminales sin persona necesitan otro camino.
- **Fuente:** https://supabase.com/changelog (2026-05-28) — consultado 2026-11-13.

### Servidor MCP propio de la app
- **Qué es:** exponer un servidor MCP de la propia aplicación para que los usuarios conecten su agente (Claude, etc.), limitado por el Auth y las políticas RLS de la app; con autorización administrada por empresa (Okta primero).
- **Versión / fecha:** anunciado en Select 2026 (2026-10-02); autorización empresarial GA para Team/Enterprise.
- **Anillo:** EVALUAR.
- **Dónde le serviría a este ERP:** que Felipe o un encargado pregunte desde Claude «¿cuánto vendió AQP esta semana?» y la respuesta pase por las mismas RPC y RLS que la pantalla.
- **Costo o riesgo:** superficie nueva de acceso a datos; cualquier herramienta que escriba queda fuera hasta decidirlo.
- **Fuente:** https://supabase.com/blog/supabase-select-2026-recap (2026-10-02) — consultado 2026-11-13.

### CLI de Supabase v3 (local por defecto)
- **Qué es:** versión mayor del CLI: `db push`, `db pull`, `db dump`, `migration list`, `gen types` y los comandos de storage apuntan a la base **local** salvo `--remote`; todo lo que cambia un proyecto hospedado pregunta antes (por defecto «No», y en CI falla sin `--yes`); un solo `--remote` reemplaza a `--linked`, `--project-ref` y `--db-url`; las variables `SUPABASE_*` le ganan a `config.toml`; se quitan comandos y claves deprecados.
- **Versión / fecha:** 3.0.0 el 2026-11-02; npm `supabase` **3.7.0** (`latest`, 2026-12-17; 3.6.0 el 2026-12-10; 3.8.0-beta.12 en `beta` y 4.0.0-next.152 en `next`); quien necesite quedarse en v2 usa el canal `v2.stable` (2.122.1, sin cambio desde 2026-11-02). v3 es ya el valor por defecto para instalaciones nuevas. El 4.0 en `next` pasó de ~96 a 152 prereleases en dos semanas: otra mayor no lejana, otra razón para fijar versión en la documentación.
- **Anillo:** EVALUAR. El CI ya fija `supabase@2.118.0`, así que no se rompe solo; pero `npx supabase start` sin versión (lo que piden `scripts/migraciones/README.md` y `verificar.mjs`) ya baja v3 en una máquina nueva.
- **Dónde le serviría a este ERP:** «local por defecto» y la confirmación antes de tocar lo hospedado encajan con la regla de no aplicar a producción sin OK; las pilas locales compartidas entre sesiones ganan si v3 corre igual. Mientras tanto, conviene que la documentación diga la versión fija igual que el CI.
- **Costo o riesgo:** revisar la guía de migración (precedencia de configuración, motor de diff) antes de subir el pin del CI; v2 no avisa de esos cambios. Proyectos hospedados no cambian.
- **Fuente:** https://supabase.com/changelog/supabase-cli-v3 (2026-11-02); https://supabase.com/docs/guides/local-development/cli/migrating-to-v3 — consultado 2026-11-16; https://registry.npmjs.org/supabase (dist-tags y fechas) — consultado 2026-11-23, 2026-12-07 y 2026-12-21.

### Launch Week 16: MCP con acceso acotado, versiones en Storage y Connected Logs — nuevo
- **Qué es:** lo de la Launch Week 16 (7–11 de diciembre) que toca a este ERP, de cinco lanzamientos. (1) **Acceso acotado para el MCP de Supabase** (2026-12-09): limitar un agente a los proyectos elegidos y pedir confirmación antes de cambios riesgosos. (2) **Storage Versioning** (2026-12-08): recuperar un archivo después de borrarlo o sobrescribirlo. (3) **Connected Logs** (2026-12-11): seguir una misma petición o un mismo usuario a través de los logs de los distintos servicios. Lo demás de la semana no aplica: SDK oficiales rediseñados (Flutter, Swift, Python, Go nuevo, Kotlin y Terraform adoptados), Realtime Replay GA y un programa de socios con acceso a la base por un rol propio y tokens cortos (PostgresAI de primer socio).
- **Versión / fecha:** anunciados del 2026-12-07 al 2026-12-11. Disponibilidad por plan, precio de las versiones de Storage y si el acceso acotado del MCP es por token o por servidor: **no verificados** (supabase.com no abre desde esta sesión; todo sale del buscador y de fuentes secundarias).
- **Anillo:** PROBAR. El acceso acotado del MCP es el que más pesa: el equipo trabaja con el MCP de Supabase sobre el proyecto de Dynamic (que es el de producción), con herramientas que pueden aplicar migraciones y correr SQL; limitarlo a un proyecto y exigir confirmación encaja con la regla de no tocar producción sin OK de Felipe. Pasa a ADOPTAR el día que se lea la documentación oficial y se confirme cómo se configura.
- **Dónde le serviría a este ERP:** el MCP del desarrollo (Claude Code) acotado a lectura sobre el proyecto de producción; Storage Versioning para las fotos de catálogo (una foto real reemplazada por la de IA, ADR-0659, o borrada por error, se recupera); Connected Logs para seguir una venta que falló de la Server Action a la RPC y a Auth, junto a `query_logs` y los Advisors.
- **Costo o riesgo:** las versiones de Storage ocupan espacio (y probablemente cuestan); el proyecto es compartido con Dynamic, así que encender versiones en un bucket o cambiar el acceso del MCP se coordina con Dynamic. Connected Logs no debe llevar a guardar nombres ni DNI en logs (ADR-0424).
- **Fuente:** https://supabase.com/launch-week (Launch Week 16; leído vía buscador, supabase.com no abre desde esta sesión); https://www.youtube.com/watch?v=4uC614LqHVc («Announcing Supabase MCP: Scoped Access») y https://www.youtube.com/watch?v=JAzx44tEw_w (socios), títulos vistos en el buscador; https://postgres.ai/blog/20261209-supabase-trusted-partner (2026-12-09, fuente secundaria) — consultado 2026-12-21.

## 5. Vercel

### Fluid compute + precio por CPU activa
- **Qué es:** las funciones atienden varias peticiones a la vez y solo se cobra la CPU mientras el código corre (no mientras espera a la base), desde US$0,128/h de CPU activa más memoria aprovisionada.
- **Versión / fecha:** estable; precio por CPU activa por defecto en Hobby/Pro desde 2025-06-25; Fluid es el modo por defecto de proyectos nuevos.
- **Anillo:** ADOPTAR. Encaja con ADR-0648 (costos de Vercel): las RPC pasan casi todo el tiempo esperando a Postgres.
- **Dónde le serviría a este ERP:** las Server Actions y rutas que llaman RPC, Lucode y apis.net.pe: esa espera no se cobra como CPU.
- **Costo o riesgo:** verificar en el panel que ambos proyectos estén en Fluid; vigilar la memoria aprovisionada. Visto el 2026-11-16 con el conector de Vercel (solo lectura): los dos proyectos corren en Node 24.x y en `gru1` (São Paulo, `vercel.json`); el conector no muestra si Fluid está encendido, así que esa verificación sigue pendiente en el panel. La tienda registró esta semana cortes por el tope de 60 s en el catálogo, los looks y el envío de avisos push.
- **Fuente:** https://vercel.com/blog/introducing-active-cpu-pricing-for-fluid-compute (2025-06-25) — consultado 2026-11-13.

### Rolling Releases
- **Qué es:** publicar una versión nueva a un porcentaje del tráfico por etapas, comparando errores y Web Vitals contra la versión anterior antes de pasarla a todos.
- **Versión / fecha:** GA el 2025-06-25; Pro: un proyecto sin costo extra.
- **Anillo:** PROBAR. Útil, pero con ~6 publicaciones por hora el escalonado se superpone; mejor para cambios de riesgo.
- **Dónde le serviría a este ERP:** publicar una versión que cambia Vender o Caja a una sede primero; convive con «Hay una versión nueva» (ADR-0422) y la protección de versiones.
- **Costo o riesgo:** la regla de no mezclar versiones viejas/nuevas en una pestaña debe revisarse con dos versiones en producción a la vez.
- **Fuente:** https://vercel.com/changelog/rolling-releases-are-now-generally-available (2025-06-25) — consultado 2026-11-13.

### Vercel Workflows (ejecución durable)
- **Qué es:** funciones de larga duración escritas como código normal (`"use workflow"` / `"use step"`) donde cada paso terminado se guarda y se reintenta solo; pueden dormir minutos o meses o esperar un evento externo.
- **Versión / fecha:** GA el 2026-04-17 (TypeScript); **Workflow SDK 5, «listo para producción», destacado en el resumen semanal de Vercel del 2026-11-16**: cifra cada carga de extremo a extremo antes de salir del código (automático en Vercel) y, a diferencia de v4 (que corría todo en `iad1`, EE. UU.), despliega su infraestructura en todas las regiones de Functions; más recuperación ante cortes de red intermitentes. SDK de Python sigue en beta.
- **Anillo:** PROBAR. Primer encaje fuerte con el principio 9 sin montar infraestructura. v5 quita dos objeciones: los pasos ya corren en `gru1` (São Paulo, donde están los dos proyectos) en vez de cruzar a EE. UU., y los datos de un comprobante viajan cifrados.
- **Dónde le serviría a este ERP:** la transmisión a SUNAT por Lucode: emitir → esperar respuesta → reintentar con espera → marcar aceptado/rechazado, sobreviviendo a cortes y publicaciones; el cierre de mes de Finanzas.
- **Costo o riesgo:** amarra el flujo a Vercel (choca con el principio 6 si no se aísla la regla en `lib/`); precio por pasos/colas. Cualquier cosa que dé validez legal a un comprobante: OK de Felipe. Workflows corre sobre **Vercel Queues** (beta pública desde 2026-02-27, desde US$0,60 por millón de operaciones, entrega «al menos una vez»), que salió del radar el 2026-12-07 como entrada propia: solo importa si se adopta Workflows, y la RPC consumidora debe ser idempotente; sin Workflows, la cola de SUNAT va mejor en Supabase Queues.
- **Fuente:** https://community.vercel.com/t/a-new-programming-model-for-durable-execution/38569 (2026-04-17); https://vercel.com/docs/workflows — consultado 2026-11-13; https://vercel.com/blog/workflow-sdk-5 y https://community.vercel.com/t/vercel-weekly-november-16-2026/1000000284 (2026-11-16; vistos en el buscador, vercel.com no abre desde esta sesión) — consultado 2026-11-23.

### BotID
- **Qué es:** un CAPTCHA invisible (Kasada) que separa humanos de bots en rutas valiosas, con un componente cliente y `checkBotId()` en el servidor.
- **Versión / fecha:** GA el 2025-06-25; luego para todos los frameworks y con directorio de bots verificados.
- **Anillo:** PROBAR, en la tienda online; en el ERP no hace falta (todo está detrás de sesión).
- **Dónde le serviría a este ERP:** `apps/tienda`: el pedido, el registro al club y la consulta DNI/RUC (ADR-0008, de pago en apis.net.pe): evita que un bot gaste la consulta.
- **Costo o riesgo:** el precio por verificación no aparece en el anuncio; verificar en la documentación.
- **Fuente:** https://vercel.com/changelog/vercel-botid-is-now-generally-available (2025-06-25) — consultado 2026-11-13.

### AI Gateway con presupuestos
- **Qué es:** una sola API para cientos de modelos con conmutación entre proveedores, sin recargo al precio de lista; en Ship 2026 sumó presupuestos por llave, proyecto, usuario o equipo, inferencia solo en EE. UU. y retención cero.
- **Versión / fecha:** GA en agosto de 2025 (2025-08-21 según Vercel); presupuestos anunciados el 2026-10-15.
- **Anillo:** EVALUAR. El repo llama a Claude directo con `@anthropic-ai/sdk`.
- **Dónde le serviría a este ERP:** el «precio propuesto con IA» tiene un tope de US$20/mes: un presupuesto de AI Gateway lo haría cumplir afuera del código y daría respaldo si la API de Anthropic no responde.
- **Costo o riesgo:** otra dependencia en el camino de la IA; los datos pasan por Vercel.
- **Fuente:** https://vercel.com/changelog/ai-gateway-is-now-generally-available ; https://vercel.com/blog/vercel-ship-2026-recap (2026-10-15) — consultado 2026-11-13.

## 6. Herramientas: TypeScript, Zod, Tailwind, pruebas, lint, monorepo, Sentry

### TypeScript 6.0 (el puente)
- **Qué es:** la última versión sobre el compilador en JavaScript: cambia valores por defecto (`strict: true`, `module: esnext`, `types: []`) y depreca `baseUrl`, `moduleResolution: node` y otros, para preparar 7.0.
- **Versión / fecha:** estable el 2026-03-23.
- **Anillo:** ADOPTAR. Es el paso obligatorio antes de 7.x y el repo sigue en `^5` (5.9.3 al 2026-12-21).
- **Dónde le serviría a este ERP:** todo el monorepo (`apps/web`, `apps/tienda`, `packages/*`): dejar los `tsconfig` listos para el compilador nativo.
- **Costo o riesgo:** declarar `types` explícitos (`["node", …]`), quitar `baseUrl` si existe; Knip y typescript-eslint deben aceptar 6.0.
- **Fuente:** https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/ (2026-03-23) — consultado 2026-11-13.

### TypeScript 7.0/7.1 (compilador nativo en Go)
- **Qué es:** el compilador portado a Go, ~10× más rápido (VS Code: 125,7 s → 10,6 s) y con menos memoria; Next 16.3 ya puede usarlo para revisar tipos en `next build`.
- **Versión / fecha:** estable el 2026-07-08 (npm 7.0.2); **7.1 final el 2026-12-17** (npm **7.1.2** = `latest`; el anuncio oficial y la cuenta de TypeScript lo dan por publicado ese día; tres semanas tarde frente al plan del 2026-11-24). Antes: **7.1 beta el 2026-10-20** devuelve la API programática (`typescript/sync`, `typescript/async`, `typescript/fs`, `typescript/ast`) y corrige una regresión de memoria. **7.1 RC el 2026-12-04** (npm `rc` = 7.1.1-rc; perdió la fecha final planeada del 2026-11-24): Microsoft la daba por completa y la final llegó dos semanas después, como estaba dicho. Suma «content mappers» (revisar código incrustado en otros formatos), un objetivo `es2026` estable, importaciones en fase de código fuente, una compilación experimental a WebAssembly, ~25 % más rápido y menos memoria que 7.0, y **chequeos más estrictos en tipos condicionales distributivos, que pueden destapar errores nuevos**. Una fuente secundaria suma a los cambios que pueden romper los tipos del DOM actualizados en `lib.d.ts`.
- **Anillo:** PROBAR. El CI hace `pnpm typecheck` en cada PR de la cola de fusión (ADR-0648): es donde más se gana. Con 7.1 final y la API de vuelta se cae el principal motivo para esperar, **pero falta que typescript-eslint y Knip declaren soporte para 7.1** (no se encontró anuncio al 2026-12-21); el orden sigue siendo 5.9 → 6.0 → 7.1, con 6.0 como primer paso independiente.
- **Dónde le serviría a este ERP:** `pnpm typecheck` del CI y del editor; acelera el ciclo de cada PR.
- **Costo o riesgo:** typescript-eslint y Knip usan la API de TypeScript: hasta que confirmen 7.1, siguen con 6.0 vía `@typescript/typescript6` (`tsc6`). Los chequeos más estrictos de condicionales distributivos pueden destapar errores en tipos genéricos de `packages/shared`. Cambio de inferencia de *template literals* con emojis (rompe utilidades que cuentan unidades UTF-16; revisar `lib/emojis-del-mensaje.ts`).
- **Fuente:** https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/ (2026-07-08); https://nextjs.org/blog/next-16-3 (2026-08-03) — consultado 2026-11-13; https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/ (2026-10-20); https://registry.npmjs.org/typescript (dist-tags) — consultado 2026-11-23; https://devopen.io/typescript-7-1-release-date/ (fuente secundaria, plan de fechas) — consultado 2026-11-23; https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-rc/ (2026-12-04; leído vía buscador, devblogs no abre desde esta sesión); https://windowsforum.com/news/typescript-7-1-rc-restores-compiler-api-adds-framework-content-mappers-and-experimental-wasm.455377/ (fuente secundaria); https://registry.npmjs.org/typescript (7.1.1-rc, 2026-12-04) — consultado 2026-12-07; https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/ (2026-12-17; leído vía buscador, devblogs no abre desde esta sesión); https://x.com/typescript/status/2133681675066581416 (2026-12-17); https://getvoroa.com/blog/typescript-7-1-rc/ (fuente secundaria, cambios que rompen); https://registry.npmjs.org/typescript (7.1.2, 2026-12-17) — consultado 2026-12-21.

### Zod 4
- **Qué es:** reescritura 6–14× más rápida al validar y con ~100× menos trabajo para el chequeo de tipos; trae `z.toJSONSchema()`, metadatos (`.meta()`), un solo parámetro `error`, formatos de primer nivel (`z.iso.date()`, `z.email()`, `z.uuidv7()`), `z.stringbool()` y Zod Mini.
- **Versión / fecha:** estable desde 2025-07-08 (raíz `"zod"` = v4); hoy 4.6.7 (2026-10-12).
- **Anillo:** ADOPTAR (↑ desde PROBAR el 2026-11-16). Motivo: el aviso **GHSA-mrhx-c7xc-m3w5** (alto, CVSS 7.5, publicado 2026-10-01) dice que un arreglo con restricciones junta todos los errores sin tope y una entrada grande agota la memoria; su rango es `<4.6.6` y **no hay parche para 3.x**, así que el 3.25.76 del repo queda dentro del rango. Ojo: 3.25.76 trae `zod/v4` como subruta, pero ese código es el de 4.0, no el 4.6.6 parchado; el arreglo real es depender de `zod@^4.6.6`. El repo ya tiene `zod@4.6.7` en el lockfile por una dependencia transitiva.
- **Dónde le serviría a este ERP:** `packages/shared` (enums y esquemas compartidos); generar el JSON Schema de las salidas estructuradas de Claude desde el mismo esquema Zod; validaciones de montos y fechas.
- **Costo o riesgo:** `message` → `error`, cambios en `.default()` y en errores; `apps/tienda` y `packages/shared` están en `^3.23`. Prioridad por exposición: primero los esquemas que validan lo que llega de afuera sin sesión (pedidos y formularios de `apps/tienda`, rutas `api/`); en el ERP todo va detrás de sesión, lo que baja el riesgo pero no lo quita. No se verificó en el código de Zod 3 que el fallo exista allí: el rango lo afirma la base de avisos.
- **Fuente:** https://zod.dev/v4 ; https://zod.dev/v4/versioning (actualización 2025-07-08) — consultado 2026-11-13; https://github.com/advisories/GHSA-mrhx-c7xc-m3w5 (2026-10-01) — consultado 2026-11-16.

### Tailwind v4.2/v4.3 (scrollbar, gutter, logical, `font-features`)
- **Qué es:** 4.2 trajo propiedades lógicas, `font-features-*`, el plugin de webpack y las paletas `mauve/olive/mist/taupe`; 4.3 trae utilidades de scrollbar (`scrollbar-thin`, `scrollbar-thumb-*`, `scrollbar-gutter-stable`), `@container-size`, `zoom-*` y `@variant` compuesto.
- **Versión / fecha:** 4.3 el 2026-05-08 (el lockfile tiene 4.3.2; npm 4.3.5, publicada 2026-11-06; sin avisos de seguridad).
- **Anillo:** ADOPTAR. Ya instalado: es usar lo que hay.
- **Dónde le serviría a este ERP:** `scrollbar-gutter-stable` en hojas y tablas que scrollean, para que las columnas no salten cuando aparece la barra (ADR-0185 «la página no se encoge»); `tabular-nums` en cifras de caja y finanzas; `@container-size` para tarjetas de gráficos.
- **Costo o riesgo:** la paleta nueva `taupe-50…950` de Tailwind convive con el token del repo `--color-taupe`: `bg-taupe-200` sería un color fuera de la paleta CAYLA; conviene que `lib/tema-colores.test.ts` lo atrape. `start-*`/`end-*` quedan deprecados por `inset-s-*`/`inset-e-*`.
- **Fuente:** https://tailwindcss.com/blog/tailwindcss-v4-3 (2026-05-08) — consultado 2026-11-13.

### Vitest 5 (y Browser Mode con capturas)
- **Qué es:** 5.0 se enfoca en velocidad (hasta 53 % más rápido), *Trace View* en Browser Mode, `vi.when` y `vitest doctor`; desde 4.0 el Browser Mode es estable y trae `toMatchScreenshot` (regresión visual) y `expect.schemaMatching` (valida contra Zod).
- **Versión / fecha:** 4.0 el 2025-10-22; 5.0 el 2026-09-03; 5.1 el 2026-11-02; 5.1.1 el 2026-11-18; **5.1.2 el 2026-11-25**, sin cambio al 2026-12-21 (5.2.0-beta.3 el 2026-12-16); la línea 4 sigue en 4.1.12. **Vite 8.4 (2026-11-26; hoy 8.4.5, 2026-12-21)** cambia la revisión de `server.fs` de lista de bloqueo a **lista de permitidos** y agrega `server.fs.strict: 'extended'`: es la respuesta de fondo a la familia de avisos `server.fs.allow` de noviembre.
- **Anillo:** PROBAR para v5. Aparte, **ya**: el lockfile resuelve `vitest@4.1.10`, dentro del aviso GHSA-82fw-gwwq-j7x9 (moderado, publicado 2026-08-18: el mock con redirección de `@vitest/mocker` deja leer archivos locales a un cliente del WebSocket del servidor de desarrollo). **Nuevo esta semana:** GHSA-qxg6-89mg-rqv8 (moderado, CVSS 4.7, CVE-2026-112949: el registro manual de un mock por el WebSocket del servidor de desarrollo mete la URL sin escapar en el código generado, inyección en el navegador del desarrollador) afecta a `@vitest/mocker` < 4.1.12 (y 5.0.0-beta.1 a < 5.0.3). Por eso **el piso ahora es 4.1.12**, no 4.1.11; ese mismo salto trae `vite` ≥ 8.1.6 y cierra los cinco avisos de Vite que `pnpm audit` marca en el lockfile (`server.fs.allow`, `launch-editor`). Un `pnpm update vitest` sin salto mayor. Solo afecta a máquinas de desarrollo con el servidor de Vitest o Vite abierto, no a producción. **Nuevo en el conteo del 2026-12-21: GHSA-p4f5-76q4-ffq7 de Vite (crítico, CVSS 4.0 9.1, CVE-2026-140097)**: ejecución remota de código por el módulo virtual `__vite-browser-external` (el código vulnerable está en Rolldown), **solo si el servidor de desarrollo se expone a la red** (`--host` o `server.host`); afecta a `vite` 4.0–6.4.5, 7.0–7.3.7, 8.0–8.1.6, 8.2.0–8.2.4 y 8.3.0–8.3.6; arreglado en 6.4.6, 7.3.8, **8.1.7**, 8.2.5 y 8.3.7 (y toda 8.4.x). Lo publicó Vite el 2026-11-10, pero recién entró al conteo de `pnpm audit` esta semana. **El piso de Vite pasa de 8.1.6 a 8.1.7.** Vitest 4.1.12 acepta `vite` `^6 || ^7 || ^8`, así que basta `pnpm update vitest vite` (Vite queda en 8.4.x). El repo corre Vitest en Node, sin Browser Mode ni servidor expuesto, así que el riesgo real es bajo; pero es un crítico en el lockfile y su arreglo cuesta una línea. El lockfile sigue en 4.1.10/8.1.5 al 2026-12-21.
- **Dónde le serviría a este ERP:** CI más rápido; regresión visual de piezas del sistema (`<Chip>`, `<TarjetaCifra>`, hoja Serena) en claro y oscuro, hoy revisadas a ojo con `tema:auditar`.
- **Costo o riesgo:** requiere Node ≥ 22.12 y Vite ≥ 6.4; `clearMocks` pasa a `true` por defecto y las aserciones `resolves`/`rejects` sin `await` fallan (puede destapar pruebas que pasaban sin probar nada).
- **Fuente:** https://vitest.dev/blog/vitest-5 (2026-09-03); https://vitest.dev/blog/vitest-4 (2025-10-22) — consultado 2026-11-13; https://github.com/advisories/GHSA-82fw-gwwq-j7x9 (2026-08-18) — consultado 2026-11-16; https://github.com/advisories/GHSA-qxg6-89mg-rqv8 y https://github.com/advisories/GHSA-rq7h-c2jc-7f22 (`pnpm audit` contra la base de npm; detalle y CVE leídos en issues de terceros vía buscador) — consultado 2026-11-23; https://vite.dev/blog/announcing-vite8-4 (2026-11-26; leído vía buscador, vite.dev no abre desde esta sesión); https://registry.npmjs.org/vitest y https://registry.npmjs.org/vite (dist-tags y fechas) — consultado 2026-12-07; https://github.com/vitejs/vite/security/advisories/GHSA-p4f5-76q4-ffq7 (2026-11-10; rangos y condiciones), `pnpm audit` y https://registry.npmjs.org/vitest/4.1.12 (rango de `vite`) — consultado 2026-12-21.

### Oxlint con análisis por tipos estable (vs. Biome 2)
- **Qué es:** linter en Rust 50–100× más rápido que ESLint; desde julio 2026 su análisis por tipos (motor `tsgolint` sobre TS 7) es estable y cubre 59 de las 61 reglas con tipos de typescript-eslint. Biome 2 también suma reglas con tipos, pero con menos cobertura.
- **Versión / fecha:** Oxlint 1.0 (2025-06-10); análisis por tipos estable (2026-07-22); hoy **1.98.0 (2026-12-14)**. Biome **2.6.11 (2026-12-12)**. Solo parches y menores semanales; ningún anuncio en los blogs en la ventana; sin cambio de anillo.
- **Anillo:** PROBAR Oxlint como primer paso rápido en el CI; Biome no (formateador y linter a la vez es un cambio mayor sin ganancia clara aquí).
- **Dónde le serviría a este ERP:** `pnpm lint` en el CI y antes de cada PR (`/abrir-pr`): segundos en vez de minutos.
- **Costo o riesgo:** reglas propias de `eslint-config-next` que Oxlint no tenga; correr los dos un tiempo.
- **Fuente:** https://oxc.rs/blog/2026-07-22-type-aware-linting-stable (2026-07-22); https://oxc.rs/blog/2025-06-10-oxlint-stable (2025-06-10) — consultado 2026-11-13; https://registry.npmjs.org/oxlint y https://registry.npmjs.org/@biomejs/biome — consultado 2026-12-07 y 2026-12-21.

### Almacén virtual global de pnpm + raíces extra de Next 16.4
- **Qué es:** pnpm puede compartir las dependencias instaladas entre proyectos y worktrees (almacén virtual global); Next 16.4 agrega `turbopackAdditionalRoots` para seguir esos enlaces fuera de la raíz del proyecto.
- **Versión / fecha:** pnpm 12 (12.0 en ~agosto 2026; hoy **12.30.1, 2026-12-17**; 12.30.0 (2026-12-16) acelera la resolución de paquetes que publican muchas versiones; 12.21 dejó de releer el `package.json` de proyectos sin cambios en instalaciones repetidas; **13.0.0-alpha.0 el 2026-12-11**, la próxima mayor asoma; el repo usa 12.4.1, sin avisos de seguridad en la base de npm al 2026-12-21); raíces extra experimentales en Next 16.4 (2026-10-06); integración automática anunciada para más adelante.
- **Anillo:** PROBAR. El repo trabaja con muchos worktrees en paralelo (`.claude/worktrees/*`), cada uno con su `node_modules`.
- **Dónde le serviría a este ERP:** abrir un worktree nuevo sin reinstalar todo: menos disco y minutos por sesión de Claude Code.
- **Costo o riesgo:** experimental del lado de Next; el CI y Vercel no lo necesitan.
- **Fuente:** https://pnpm.io/blog/releases/12.0 ; https://pnpm.io/global-virtual-store ; https://nextjs.org/blog/next-16-4 (2026-10-06) — consultado 2026-11-13; https://github.com/pnpm/pnpm/releases (12.30.0, 2026-12-16; leído vía buscador) y https://registry.npmjs.org/pnpm (12.30.1, 13.0.0-alpha.0) — consultado 2026-12-21.

### Turborepo 2.9–2.11 (`--affected` componible, caché)
- **Qué es:** 2.9 (2026-03-25) acelera hasta 96 % y deja `turbo query` estable; 2.10 (2026-06-24) permite combinar `--affected` con `--filter` y agrega hash diferido y limpieza de caché local; 2.11 (2026-09-18).
- **Versión / fecha:** estable; npm **2.11.17 (2026-12-17)** (2.11.15 el 2026-12-15, 2.11.16 el 2026-12-16), parches de la línea 2.11; sin menor nueva en la ventana. Vercel publicó soporte OIDC para la caché remota de Turborepo (políticas «OIDC Policies for CLI Access»), útil solo si el CI usara la caché remota con token (hoy no).
- **Anillo:** PROBAR. El repo declara `^2.5.0` y el lockfile resuelve 2.10.5, que ya está fuera de los dos avisos de mayo (GHSA-3qcw-2rhx-2726 y GHSA-hcf7-66rw-9f5r, corregidos en 2.9.14). Conviene subir el piso declarado a `^2.9.14` para que nadie resuelva una versión vulnerable.
- **Dónde le serviría a este ERP:** el CI: correr solo las pruebas de `apps/tienda` o `apps/web` que el PR toca (`--affected --filter=web`).
- **Costo o riesgo:** 2.9 trae deprecaciones previas a 3.0; revisar `turbo.json`.
- **Fuente:** https://turborepo.dev/blog (entradas 2026-03-25, 2026-06-24, 2026-09-18) — consultado 2026-11-13; https://github.com/advisories/GHSA-3qcw-2rhx-2726 y https://github.com/advisories/GHSA-hcf7-66rw-9f5r (2026-05-14) — consultado 2026-11-16; https://registry.npmjs.org/turbo (2.11.14, 2026-12-06; 2.11.17, 2026-12-17 — consultado 2026-12-21); https://vercel.com/changelog/turborepo-and-remote-cache-now-support-openid-connect-oidc (fecha no visible; leído vía buscador) — consultado 2026-12-07.

### Sentry SDK v11 (y Logs GA)
- **Qué es:** v11 envía los spans en streaming por defecto, instrumenta en el build (mejor en Vercel), y reemplaza `sendDefaultPii` por `dataCollection` **con valores por defecto más permisivos**; los Logs de Sentry son GA (5 GB/mes incluidos).
- **Versión / fecha:** v11.0 el 2026-09-23 (hoy **11.29.0, 2026-12-21**: seis menores en dos semanas); **la línea 10 volvió a recibir parches**: `v10` = **10.78.2** (10.78.1 el 2026-12-14, 10.78.2 el 2026-12-16: un arreglo de deduplicación de eventos, sin seguridad ni nada de Next 16.5); el radar anterior la daba por estancada. Sentry sigue sin publicar fecha de fin de soporte para v10; Logs GA el 2025-09-03. v11 exige Next ≥ 14 y Node ≥ 20.19. Sin avisos de seguridad para `@sentry/nextjs@10.76.2` en la base de npm al 2026-12-07; sí los hay, y suben esta semana, en dependencias de su plugin de webpack que solo corren en el build: `fast-uri` (cuatro), `glob` (varios), `minimatch` y, **nuevo, `terser` 5.51.2 (GHSA-6jpm-p5cq-9q44, moderado: el mapa de fuentes de entrada filtra el código)**.
- **Anillo:** EVALUAR. El repo está en 10.76.2 y su ADR-0424 prohíbe mandar sesión, búsquedas o DNI.
- **Dónde le serviría a este ERP:** trazas completas de una venta lenta; logs estructurados con ids (nunca nombres) de la integración con Lucode y apis.net.pe.
- **Costo o riesgo:** al subir, fijar `dataCollection` explícito y restrictivo, o la versión nueva mandará más datos de los permitidos (en v11 un `dataCollection` sin fijar lo recoge todo); cambian nombres de spans (alertas y tableros). Que v10 siga recibiendo parches baja la presión de saltar a v11; los avisos del build (`fast-uri`, `terser`, `glob`, `minimatch`) se limpian con un `pnpm update` de sus transitivas o con `pnpm.overrides`, sin cambiar de mayor.
- **Fuente:** https://sentry.io/changelog/javascript-sdk-v11/ (2026-09-23); https://docs.sentry.io/platforms/javascript/guides/nextjs/migration/v10-to-v11/ ; https://sentry.io/changelog/logs-are-generally-available/ (2025-09-03) — consultado 2026-11-13; https://registry.npmjs.org/@sentry/nextjs (dist-tags) y `pnpm audit` — consultado 2026-12-07; https://github.com/getsentry/sentry-javascript/releases/tag/10.78.2 (2026-12-16) y https://registry.npmjs.org/@sentry/nextjs (10.78.1, 10.78.2, 11.29.0) — consultado 2026-12-21.

## 7. Plataforma web

### CSS Anchor Positioning (Baseline)
- **Qué es:** posicionar un elemento flotante (lista, globo, menú) pegado a otro solo con CSS, con cambio de lado automático si no cabe.
- **Versión / fecha:** Baseline «recién disponible» con Firefox 147 (enero 2026); Safari 27 ajustó valores por defecto; sigue en Interop 2026.
- **Anillo:** PROBAR, en una pieza chica.
- **Dónde le serviría a este ERP:** el globo de vidrio del «?» de `<AyudaCabecera>` o un tooltip, antes de tocar los combos (que hoy cuelgan su lista con `useDestinoFlotante`/`usePosicionLista` y las reglas de ADR-0211).
- **Costo o riesgo:** los cambios de Safari 27 muestran que aún se mueve; mantener respaldo para Safari viejo en las sedes.
- **Fuente:** https://web.dev/blog/web-platform-01-2026 (enero 2026); https://web.dev/blog/interop-2026 — consultado 2026-11-13.

### Navigation API (Baseline)
- **Qué es:** una API moderna para interceptar y manejar navegaciones y el historial (incluye el botón «atrás») en apps de una sola página.
- **Versión / fecha:** Baseline «recién disponible» a inicios de 2026 (Firefox 147, Safari 26.2).
- **Anillo:** EVALUAR. Next maneja el historial por su cuenta; mezclar es riesgoso.
- **Dónde le serviría a este ERP:** `useAtrasCierraLaHoja` (ADR-0528) hoy apila entradas de historial para que «atrás» cierre la hoja; la Navigation API permitiría interceptarlo sin entradas falsas.
- **Costo o riesgo:** posibles choques con el router de Next; probar solo bajo 640 px.
- **Fuente:** https://web.dev/blog/baseline-navigation-api ; https://web.dev/baseline/2026 — consultado 2026-11-13.

### `field-sizing: content` (Baseline 2026)
- **Qué es:** una propiedad CSS que hace que un `textarea` o `input` crezca con su contenido, sin JavaScript.
- **Versión / fecha:** Baseline en 2026 (listado por web.dev); Safari 27 corrigió un recorte en inputs numéricos.
- **Anillo:** ADOPTAR. Una línea de CSS con respaldo natural (si no se soporta, queda del tamaño fijo).
- **Dónde le serviría a este ERP:** las hojas que editan mensajes de WhatsApp (`<FilaEmojis>`), notas de una venta, descripciones de producto.
- **Costo o riesgo:** mínimo; ponerle `max-block-size` para que no empuje el pie (`pie-hoja-fijo`).
- **Fuente:** https://web.dev/baseline/2026 ; https://webkit.org/blog/18325/webkit-features-for-safari-27-0/ — consultado 2026-11-13.

### View Transitions entre documentos
- **Qué es:** animar el paso de una página a otra en navegaciones completas (multi-página), con solo CSS.
- **Versión / fecha:** en Chrome 126 y Safari 18.2; Firefox solo tiene las de una sola página (144, octubre 2025) y tipos SPA (147); foco de Interop 2026.
- **Anillo:** ESPERAR. El ERP navega como SPA (App Router); lo que aplica es `<ViewTransition>` de React.
- **Dónde le serviría a este ERP:** quizá en la tienda online (fichas de producto), cuando Firefox lo tenga.
- **Costo o riesgo:** ninguno hoy.
- **Fuente:** https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/147 ; https://web.dev/blog/interop-2026 — consultado 2026-11-13.

### Animaciones guiadas por scroll
- **Qué es:** `animation-timeline: scroll()/view()` anima según el desplazamiento, sin JavaScript y fuera del hilo principal.
- **Versión / fecha:** **Baseline «recién disponible» desde octubre de 2026**, al sumarse Firefox 159 (Chrome y Safari ya lo tenían); era foco de Interop 2026. **Corrección:** el radar anterior decía que no figuraba en Baseline.
- **Anillo:** PROBAR (↑ desde EVALUAR el 2026-11-23). Ya corre en los tres motores sin JavaScript y fuera del hilo principal; con `@supports (animation-timeline: view())` el navegador viejo de una sede simplemente no anima.
- **Dónde le serviría a este ERP:** «Tienda web ▸ Tráfico» (estaciones que entran al verse) y las piezas que «entran una vez al verse» hoy con IntersectionObserver.
- **Costo o riesgo:** debe pasar por ADR-0136 y ADR-0625 (animaciones apagadas por defecto: con `data-movimiento` apagado, `movimiento.css` las deja en 0,01 ms); probar primero en una pieza que ya «entra una vez al verse» y comparar con su IntersectionObserver. Safari de iPhone viejos en las sedes: mantener el respaldo.
- **Fuente:** https://web.dev/blog/interop-2026 ; https://web.dev/baseline/2026 — consultado 2026-11-13; https://web.dev/blog/web-platform-10-2026 (octubre 2026; visto en el buscador) — consultado 2026-11-23.

### `<select>` personalizable (`appearance: base-select`)
- **Qué es:** un `<select>` nativo que se puede estilizar por completo (lista, ícono, marca de elegido) manteniendo accesibilidad y teclado del navegador.
- **Versión / fecha:** Chrome desde 2025; Safari 27 (septiembre 2026); Firefox solo tras bandera (149+).
- **Anillo:** ESPERAR. Sin Firefox, y el repo prohíbe el `<select>` nativo (ADR-0209) porque ya tiene `Desplegable`/`ComboBuscable` con buscador y paginado.
- **Dónde le serviría a este ERP:** podría volver a ser la base de `Desplegable` el día que sea Baseline, reduciendo código propio.
- **Costo o riesgo:** reabrir la regla de ADR-0209 es decisión de Felipe.
- **Fuente:** https://webkit.org/blog/18325/webkit-features-for-safari-27-0/ ; https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/149 — consultado 2026-11-13.

### Temporal (fechas y zonas horarias)
- **Qué es:** la API nueva de JavaScript para fechas, horas y zonas horarias, inmutable y sin las trampas de `Date`.
- **Versión / fecha:** Firefox 139 (2025), Chrome 144 (2026-01-13), Node.js 26 (LTS desde el 2026-10-28) sin bandera; **Safari estable aún no** (Safari 27.2 pasa 2 de 6 735 pruebas de Temporal). **Novedad de noviembre:** las notas de la beta de **Safari 27.3** dicen «Added support for Temporal» (fuente secundaria: un comentario en el issue de Interop que cita esas notas; no se leyeron las notas de Apple). Si 27.3 sale estable con eso, Temporal queda en los tres motores.
- **Anillo:** EVALUAR. Sigue sin estar en un Safari estable; el día que 27.3 salga con Temporal, pasa a PROBAR (con polyfill para los iPhone que no actualizan).
- **Dónde le serviría a este ERP:** «el día de la tienda» en hora de Lima, cierres de caja, vencimiento de apartados, meses de Finanzas: hoy se arma con `Date` y desplazamientos a mano.
- **Costo o riesgo:** requiere polyfill para Safari; en el servidor depende de la versión de Node.
- **Fuente:** https://developer.chrome.com/release-notes/144 (2026-01-13); https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Temporal — consultado 2026-11-13; https://github.com/web-platform-tests/interop/issues/1381 (comentario de noviembre de 2026; leído vía buscador, fuente secundaria para lo de Safari 27.3) — consultado 2026-12-07.

### WebUSB / Web Serial para la impresora térmica
- **Qué es:** APIs para hablar directo desde la página con un dispositivo USB o serial (impresora de tickets ESC/POS, cajón de dinero, balanza), con permiso del usuario y sin drivers.
- **Versión / fecha:** experimentales y de disponibilidad limitada: solo navegadores Chromium (Chrome/Edge); Firefox y Safari no (MDN). Sin novedad mayor en la ventana: se incluye por pedido explícito.
- **Anillo:** PROBAR, en una sede con Chrome.
- **Dónde le serviría a este ERP:** imprimir el ticket de Vender en la térmica sin el diálogo de impresión del navegador, y abrir el cajón al cobrar.
- **Costo o riesgo:** amarra la sede a Chrome; cada modelo de impresora tiene su dialecto ESC/POS; dejar siempre el camino de impresión normal como respaldo (`<BotonImprimir>`).
- **Fuente:** https://developer.mozilla.org/en-US/docs/Web/API/WebUSB_API ; https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API — consultado 2026-11-13.

### Barcode Detection API
- **Qué es:** detectar códigos (EAN-13, Code 128, QR) en una imagen o video de la cámara, nativo del navegador.
- **Versión / fecha:** experimental, de disponibilidad limitada, no Baseline (MDN); el repo ya la usa con detección en `EscanerCamara.tsx`.
- **Anillo:** EVALUAR. No hay cambio de estado en la ventana; mantener el respaldo.
- **Dónde le serviría a este ERP:** el escáner de cámara de Vender, Recibir y Contar; confirmar con `getSupportedFormats()` en el equipo real de cada sede.
- **Costo o riesgo:** sin soporte en Firefox/Safari; el lector USB (que teclea) sigue siendo el camino principal.
- **Fuente:** https://developer.mozilla.org/en-US/docs/Web/API/Barcode_Detection_API — consultado 2026-11-13.

### Local-first: Zero 1.0, Electric 1.0, PowerSync
- **Qué es:** motores que sincronizan una copia local de la base en el navegador para leer y escribir sin red y reconciliar después.
- **Versión / fecha:** Electric 1.0 GA (2025-03-17; luego se unió a Databricks, 2026-08-11); Zero 1.0 «primera versión estable» (fecha no indicada en su nota), hoy 1.12, con soporte de Supabase desde 0.20; PowerSync SDK web 2.6 (noviembre 2026) y migración de Sync Rules a Sync Streams.
- **Anillo:** ESPERAR. Escribir sin conexión en stock o caja abre conflictos que el principio 2 no tolera, y el RLS/RPC actual no se traslada solo.
- **Dónde le serviría a este ERP:** solo lectura sin red (consultar catálogo o precios en una sede caída).
- **Costo o riesgo:** reescritura de permisos fuera de RLS; otra pieza de infraestructura.
- **Fuente:** https://electric.ax/blog ; https://zero.rocicorp.dev/docs/release-notes/1.0 ; https://powersync.com/blog — consultado 2026-11-13.

## 8. IA en el desarrollo y dentro del producto

### Salidas estructuradas de Claude (GA)
- **Qué es:** Claude devuelve JSON que cumple un esquema garantizado por decodificación restringida (`output_config.format`) o herramientas «estrictas».
- **Versión / fecha:** beta 2025-11-14; **GA el 2026-01-29** en la API de Claude.
- **Anillo:** ADOPTAR. Encaja con lo ya construido (precio propuesto con IA) y evita parsear texto.
- **Dónde le serviría a este ERP:** «precio propuesto con IA», extracción de datos de una factura de proveedor, clasificación de gastos; el esquema puede salir de Zod 4 (`z.toJSONSchema()`).
- **Costo o riesgo:** bajo; el SDK del repo (`@anthropic-ai/sdk` ^1.3; npm 1.23.0, 2026-12-18) ya es de la línea nueva. Retiros que no tocan al repo (usa `claude-haiku-5-5`, `claude-sonnet-5-5` y `claude-opus-5-5`): Claude Sonnet 4.5 quedó retirado de la API el 2026-11-30 (las llamadas devuelven error), Opus 4.5 se retira el 2027-01-22 y el modo rápido de Opus 4.8 se quitó el 2026-11-30.
- **Fuente:** https://platform.claude.com/docs/en/release-notes/overview (entradas 2025-11-14 y 2026-01-29) — consultado 2026-11-13; https://platform.claude.com/docs/en/release-notes/overview.md (entradas 2026-11-23 y 2026-11-30) — consultado 2026-12-07.

### PDF + Files API GA + visión de alta resolución (facturas)
- **Qué es:** Claude lee PDF (texto e imagen) e imágenes; la Files API (subir una vez, referenciar) salió de beta; desde Opus 4.7 la visión acepta imágenes de hasta 2 576 px por lado, mejor para documentos.
- **Versión / fecha:** Files API y Skills sin beta el 2026-08-19; alta resolución desde 2026-04-16.
- **Anillo:** PROBAR, con un piloto acotado.
- **Dónde le serviría a este ERP:** «Recibir contra factura»: foto o PDF de la factura del proveedor → líneas propuestas (RUC, artículo, cantidad, costo) con salida estructurada, para que la persona confirme; no reemplaza la confirmación humana.
- **Costo o riesgo:** costo por página/token (fijar tope como el de US$20/mes); los datos del proveedor salen a la API; dinero y stock esperan el OK de Felipe.
- **Fuente:** https://platform.claude.com/docs/en/release-notes/overview (entradas 2026-04-16 y 2026-08-19) — consultado 2026-11-13.

### Caché de prompt automática
- **Qué es:** con un solo `cache_control` en la petición, la API guarda sola el último bloque cacheable y lo va moviendo; los aciertos de caché cuestan una fracción de la entrada.
- **Versión / fecha:** lanzada el 2026-02-19; bajadas de precio de lectura de caché en 2026-09 y 2026-10.
- **Anillo:** ADOPTAR. Una línea de cambio.
- **Dónde le serviría a este ERP:** el precio propuesto con IA repite las mismas instrucciones y el contexto de categoría en cada prenda: cachearlo baja el costo bajo el tope mensual. Para lotes grandes, la Message Batches API cuesta 50 % menos.
- **Costo o riesgo:** ninguno funcional.
- **Fuente:** https://platform.claude.com/docs/en/release-notes/overview (entradas 2026-02-19, 2026-09-01, 2026-10-07) — consultado 2026-11-13.

### Claude Agent SDK
- **Qué es:** la misma infraestructura de Claude Code empaquetada como SDK (TypeScript y Python) para construir agentes con herramientas, permisos y contexto.
- **Versión / fecha:** lanzado junto a Claude Sonnet 4.5 (2025-09-29); npm `@anthropic-ai/claude-agent-sdk` **0.3.353 (2026-12-18)**, aún en 0.x: dieciséis parches en dos semanas, sin anuncio de 1.0 al 2026-12-21. En noviembre sus ganchos sumaron `onFailure: block` (si el gancho falla, la acción se detiene) y se quitó el cliente MCP v1 (fuente secundaria). Aparte, la plataforma sumó un proveedor de Terraform en beta (2026-12-03) y Claude Managed Agents en Amazon Bedrock (2026-12-01): nada de eso cambia el encaje aquí.
- **Anillo:** EVALUAR.
- **Dónde le serviría a este ERP:** dentro del desarrollo, automatizar skills del repo fuera de la sesión (p. ej. `/chaos` o `/revision` programados); dentro del producto, un asistente de búsqueda en lenguaje natural que llame solo RPC de lectura.
- **Costo o riesgo:** versión 0.x con cambios frecuentes; un agente que escribe en producción está fuera de discusión sin OK de Felipe.
- **Fuente:** https://www.anthropic.com/engineering/building-agents-with-the-claude-agent-sdk ; https://www.anthropic.com/news/claude-sonnet-4-5 — consultado 2026-11-13; https://releasebot.io/updates/anthropic/claude-code (fuente secundaria) — consultado 2026-11-16; https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk (0.3.330) — consultado 2026-11-23; https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk (0.3.337, 2026-12-04) y https://platform.claude.com/docs/en/release-notes/overview.md (entradas 2026-12-01 y 2026-12-03) — consultado 2026-12-07; https://registry.npmjs.org/@anthropic-ai/claude-agent-sdk (0.3.353, 2026-12-18) — consultado 2026-12-21.

### Especificación MCP 2026-07-28 y MCP Apps
- **Qué es:** la nueva versión del protocolo MCP: núcleo sin estado, autorización endurecida, marco formal de extensiones; MCP Apps permite que un servidor muestre interfaz interactiva en el cliente.
- **Versión / fecha:** especificación final el 2026-07-28; MCP Apps 2026-01-26; autorización empresarial 2026-06-18; MCP pasó a la Agentic AI Foundation (2025-12-09).
- **Anillo:** EVALUAR.
- **Dónde le serviría a este ERP:** si se construye el servidor MCP propio de la app (entrada de Supabase), nacería sobre esta versión; el equipo ya usa MCP (Supabase) en el desarrollo.
- **Costo o riesgo:** el SDK MCP de TypeScript está en **1.32.3 (2026-12-17)**, parche. **Nuevo:** desde el 2026-12-18 la API de Claude recibe en beta las **imágenes que devuelve una herramienta MCP remota** (antes llegaban como un aviso de texto), con un encabezado beta; le sirve a un servidor propio que devuelva, por ejemplo, la foto de una prenda (fuente secundaria: resumen de las notas de versión de Anthropic). El SDK de Swift pasó a nivel 1 (sin efecto aquí); los conectores de Claude ya negocian la versión 2026-07-28 por defecto (fuente secundaria). No hay revisión nueva de la especificación: **el roadmap oficial confirma que la próxima apunta al 2027-03-30** (reemplaza una meta anterior de diciembre de 2026) y es la primera del ciclo semestral (SEP-3398, últimos martes de marzo y septiembre). Roots, Sampling y Logging quedan deprecados (SEP-2577, fuente secundaria). Un servidor propio no debería apoyarse en esas tres. Seguir la versión que soporte cada cliente.
- **Fuente:** https://blog.modelcontextprotocol.io/ (entradas 2026-07-28, 2026-01-26, 2026-06-18) — consultado 2026-11-13; https://releasebot.io/updates/modelcontextprotocol (fuente secundaria) — consultado 2026-11-23; https://modelcontextprotocol.io/development/roadmap (leído vía buscador, el sitio no abre desde esta sesión); https://www.taskade.com/blog/mcp-protocol-history (fuente secundaria, SEP-3398) — consultado 2026-12-07; https://registry.npmjs.org/@modelcontextprotocol/sdk (1.32.3, 2026-12-17); https://releasebot.io/updates/anthropic (imágenes de MCP remoto, 2026-12-18; fuente secundaria) y https://blog.modelcontextprotocol.io/ (SDK de Swift, 2026-12-17; leído vía buscador) — consultado 2026-12-21.

### AI SDK 7 (7.1)
- **Qué es:** el SDK de Vercel para IA en TypeScript: `WorkflowAgent` (agente durable sobre Workflows), `HarnessAgent` (correr Claude Code u otros agentes por una sola API), telemetría nueva, timeouts finos; solo ESM y Node 22+. **7.1 suma** `steer()` y `queue()` para corregir un `generateText`/`streamText`/agente mientras corre, reintento de streams, `experimental_decide` (varias preguntas tipadas —elección, puntaje, sí/no— sobre un mismo estado en una sola llamada, con respuestas validadas), un «modo código» que corre JS/TS escrito por el modelo en una caja QuickJS, lotes en segundo plano y más adaptadores de agentes de código.
- **Versión / fecha:** AI SDK 6 (fines de 2025) y AI SDK 7 estable en junio de 2026 (2026-06-25 según una página de Vercel); **7.1 el 2026-12-03** (npm 7.1.0 el 2026-12-03; hoy **7.1.16, 2026-12-20**, solo parches). Una fuente secundaria reporta `HarnessAgent` v2 (2026-12-16) con ejecución durable, recuperación ante caídas y aprobación de herramientas; no verificado en vercel.com. Desde 7.1, cadencia fija: una menor por mes y una mayor por año, en junio.
- **Anillo:** EVALUAR. El repo usa `@anthropic-ai/sdk` directo, que basta para un solo proveedor; casi todo lo nuevo de 7.1 es experimental.
- **Dónde le serviría a este ERP:** solo si se quiere cambiar de proveedor sin tocar código, o un agente durable sobre Vercel Workflows. `experimental_decide` encaja con clasificar gastos o proponer la categoría de una prenda, pero las salidas estructuradas de Claude (ADOPTAR) ya lo resuelven sin otra capa. La cadencia fija ayuda a planear: AI SDK 8 caería en junio de 2027.
- **Costo o riesgo:** una capa más entre el ERP y el modelo; migración con codemod si se adopta. El «modo código» ejecuta código escrito por el modelo: fuera de discusión cerca de dinero o stock.
- **Fuente:** https://vercel.com/blog/ai-sdk-7 ; https://vercel.com/blog/ai-sdk-6 — consultado 2026-11-13; https://vercel.com/blog/ai-sdk-7-1 (2026-12-03; leído vía buscador, vercel.com no abre desde esta sesión); https://alphasignal.ai/news/vercel-s-ai-sdk-7-1-lets-developers-steer-and-fix-agents-mid-run (fuente secundaria); https://registry.npmjs.org/ai (7.1.0 y 7.1.1) — consultado 2026-12-07; https://registry.npmjs.org/ai (7.1.16, 2026-12-20); https://appdevelopermagazine.com/harnessagent-v2-adds-durable-execution/ (fuente secundaria) — consultado 2026-12-21.
