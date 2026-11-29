# ADR-0723 — Pruebas de punta a punta de los caminos del dinero, informativas en el CI

**Fecha:** 2026-11-29. **Estado:** aceptado como **check informativo** (no está en el ruleset `main-protegida`). Se revisa a los 14
días de fusionado para decidir si pasa a obligatorio (ver «Cuándo pasa a obligatorio»). Rama `claude/pruebas-dinero-ci-8d690e`.
Nace de la propuesta E de `docs/investigacion/2026-11-19-ecc-reglas-que-chocan.md`.

## Contexto

Todo lo que se probaba en un navegador era local y manual: `/chaos`, `/flujo-de-negocio`, `guias:recorrer`, `tema:auditar`. Ningún
workflow corría Playwright. El CI revisaba tipos, lint, pruebas sin base, las RPC contra Postgres y que la web compilara, pero ninguna
pieza tocaba una pantalla de verdad. Así, un botón de cobrar roto podía llegar a la tienda: el 2026-11-26 «Cerrar caja» se cayó
en Lima porque el modal leía una variable antes de declararla (PR #2038), y ningún check lo vio.

Los cuatro caminos más caros de romper son vender y cobrar, cerrar la caja, devolver con nota de crédito y trasladar. Las pruebas de
navegador son frágiles, así que empiezan informativas: se cuentan sus rojos dos semanas antes de que puedan frenar una fusión.

## Decisión

### 1. Cinco pruebas, una por camino (y Vender también en el celular)

Viven en `apps/web/e2e/` y corren con `pnpm --filter web e2e` (`@playwright/test` 1.63.0, la misma versión del `playwright` que el
repo ya usaba). Cada una entra con la cuenta del seed (felipe, Admin y Líder) y recorre la pantalla como una persona:

| Prueba | Camino | Qué exige en la base |
|---|---|---|
| `vender.e2e.ts` | Vender en Tienda Lima, efectivo con S/ 200, boleta sin DNI | Una venta nueva (ni cero ni dos), sus pagos suman lo vendido, la prenda sale del piso por un movimiento, la boleta sale **una sola vez** al Lucode falso y queda aceptada, y la caja espera ese efectivo (no el vuelto). |
| `vender-celular.e2e.ts` | La misma venta a 375 px, con S/ 30 por Yape y el resto en efectivo | Los dos pagos suman lo vendido, la caja espera **solo** el efectivo (el Yape no entra al cajón) y la página no se desborda a lo ancho. |
| `devolver.e2e.ts` | Devolver entera una venta con boleta aceptada, reembolso en efectivo | La devolución queda aprobada desde esa caja, la prenda vuelve al piso, la caja resta el reembolso y la nota de crédito anula la boleta por lo devuelto, sin salir dos veces. |
| `trasladar.e2e.ts` | El Taller manda dos blusas a Tienda Trujillo; Trujillo las cuenta a ciegas y las recibe | Salen del Taller al enviar, no aparecen en Trujillo mientras van en camino, y entran al piso las mismas dos que salieron. |
| `cerrar-caja.e2e.ts` | Cerrar la caja de Trujillo tras una venta en efectivo | «Debería haber» es lo que calcula `fn_calcular_esperado_caja`, contar esa cifra dice «Cuadra exacto», y el cierre guarda lo esperado y lo contado sin diferencia. |

**Además, cada prueba mira la base entera** con las 30 invariantes de `/chaos` (`scripts/chaos/invariantes.mjs`, la misma definición):
foto antes, y al terminar falla si hay una violación nueva (`e2e/fixtures.ts`). Lo grave de un camino del dinero no es la pantalla
caída, es el descuadre que nadie ve. Se comprobó que el vigía no está ciego: una prueba que suma 1 a un stock a mano sale en rojo con
«INV-01 (stock_igual_a_movimientos): 1 nueva».

**Cada prueba prepara su punto de partida con las funciones del ERP** (abrir la caja, bajar una prenda al piso con `mover_interno`,
reponer con «Ajustar stock», registrar la serie de nota de crédito que el seed no trae, vender por la base lo que otra prueba necesita
devolver) **y mide lo que cambió**, nunca un número fijo. Así son independientes entre sí y se repiten sobre la misma base: en local
corrieron una docena de veces seguidas sin reiniciarla. Se buscan las piezas por su papel y su nombre (`getByRole`, como las lee un
lector de pantalla) y, donde la pantalla no los tiene, por los `data-guia` de las guías interactivas, nunca por clases de estilo.

### 2. Sin servicios de afuera: el Lucode falso que ya existía

La nota de crédito solo sale si SUNAT aceptó antes la boleta, y sin envío nada se acepta. No se inventó un atajo: se usa el modo
simulado que ya existía, **el Lucode falso del ADR-0378** (`scripts/pruebas/lucode_falso.mjs`). Playwright lo levanta solo; responde
ACEPTADO desde esta máquina y anota cada envío, así que la prueba exige además que cada comprobante salga **una sola vez** (un doble
envío es un doble documento ante SUNAT y no se deshace). `lib/lucode.ts` solo lo acepta con `next dev` y hacia localhost: un build de
producción lo ignora, y eso **no se tocó**. Por eso el ERP de las pruebas corre con `next dev`. El padrón DNI/RUC va apagado
(`PADRON_SUNAT_PUBLICO=no`), y el navegador corta todo pedido que no vaya a esta máquina y lo anota en el informe.

### 3. Una base desechable, y candados para no tocar otra

En el CI, la base es la del runner, con las migraciones de la rama y el seed (datos inventados): muere con el job. Las pruebas de
Postgres apagan el login y la API (`SIN_SERVICIOS`); este job los necesita, así que levanta su propia base y solo apaga lo que no usa
(correo, panel, metadatos y almacenamiento de fotos). `e2e/entorno.ts` se niega a correr si el ERP no es local, o contra la base local
compartida (`supabase_db_cayla-retail`) fuera del CI: estas pruebas venden y cierran la caja de verdad, y en esa base escriben otras
sesiones. En una máquina se usa una base aislada (receta en `apps/web/e2e/README.md`).

### 4. Cuándo corren: por lo que las pantallas usan, no por carpetas

`scripts/ci/alcance.mjs` escribe `caminos_dinero=si|no` con `scripts/ci/caminos-del-dinero.mjs`: sí, si el PR cambia algo que
alcanzan, siguiendo imports, las pantallas de los cuatro caminos y el login (con sus `layout.tsx`, `proxy.ts` y las rutas `/api/…` que
llaman por `fetch`); una migración que nombra una función que esas piezas llaman o una tabla del dinero; o lo que arma el entorno
(las pruebas, el seed, el Lucode falso, el detector de invariantes, los paquetes, las dependencias, el CI). Por carpetas se escaparía
lo que más rompe: un cambio al `<Modal>` del cobro no está en `vender/`. Ante la duda, corren. Solo en `pull_request`: ni en la
cola de fusión ni en `main`, porque el check no frena nada.

**Medido:** las pantallas usan 848 de los 2 812 archivos de `app/`, `components/` y `lib/` (30 %). Sobre los últimos 100 PR
fusionados (15 al 23 de noviembre), **79 las habrían corrido**: 57 por un archivo que usan, 19 por el entorno y 3 por una migración.

### 5. Informativo: se ve el rojo, no frena

El job «Caminos del dinero (navegador)» no está en el ruleset, así que un rojo se ve en el PR pero no impide fusionar. **No lleva
`continue-on-error`**: escondería justo el rojo que hay que contar. Tiene un reintento: una prueba que pasa a la segunda queda como
«pasó al reintento» en el resumen de la corrida y el job queda verde, así que lo que se cuenta como rojo es lo que falló dos veces
seguidas. Capturas y trazas, solo si falla, como artefacto de 7 días (el repo es público, pero la base es la del seed). El Chrome es el
que ya trae el runner: no se baja ningún navegador.

**Las pruebas observan, no cambian reglas.** Si una encuentra un error de dinero o de stock, se anota y se le dice a Felipe; no se
«arregla» la prueba para que pase ni se toca la regla en el mismo PR.

## Lo que cuesta

- **Minutos de runner: ~3 min 30 s por corrida.** Medido en la primera corrida del PR #2070 (2026-11-29): 3 min 25 s en total, de los
  que 82 s son levantar la base con login y API, 13 s arrancar el ERP y 85 s las cinco pruebas (con la primera compilación de cada
  pantalla en `next dev`); en local, con el ERP ya compilado, las cinco tardan ~36 s. Terminó antes que los checks obligatorios del
  mismo PR, así que **no alarga la espera para fusionar**. Con el ritmo de noviembre (100 PR fusionados en 8 días, 79 de ellos lo
  corrían) son unas 10 corridas al día, más las de cada push extra a un PR: del orden de **35 a 70 minutos de runner por día**.
  El repo es público, así que los minutos de los runners estándar de GitHub no se cobran (ADR-0345 los contaba cuando era privado).
  Lo que sí cuesta es ocupar un runner más por PR, de los que GitHub deja correr a la vez, mientras corren los checks obligatorios.
- **Mantenerlas.** Una pantalla que cambia el nombre de un botón que la prueba usa la rompe: se arregla la prueba en el mismo PR, como
  la guía interactiva. Por eso se eligieron nombres visibles y no clases.

## Cuándo pasa a obligatorio

A los **14 días** de fusionado este ADR, alguien corre `node scripts/ci/rojos-caminos-dinero.mjs --desde <fecha de la fusión>`: lista
cuántas veces corrió el check en los PR y cada rojo con su enlace. Cada rojo se clasifica aquí abajo como **falso** (la prueba o el
entorno: un tiempo agotado, Docker, un selector frágil) o **real** (el código rompió un camino).

**Propuesta (la decide Felipe):** pasa a obligatorio si corrió al menos **10 veces** y tuvo como máximo **1 rojo falso**. Entonces se
suma a los checks exigidos de `main-protegida` y su `if:` se abre también a `merge_group` (la cola espera los checks obligatorios).
Si hay más rojos falsos, se arreglan sus causas y se cuentan otras dos semanas. El umbral y el paso al ruleset son de Felipe.

| Fecha | PR | Rojo | ¿Falso o real? | Causa |
|---|---|---|---|---|
| (se llena al revisar) | | | | |

## Lo que encontraron al construirse (anotado, sin arreglar aquí)

Ninguna prueba encontró un error de dinero ni de stock. Dos cosas para Felipe:

1. **La nota de crédito no sale «al abrir Comprobantes».** Al aprobar una devolución, la pantalla dice «Sale a SUNAT con la siguiente
   venta o al abrir Comprobantes», pero el barrido de la cola (`fn_tomar_comprobantes_para_reintento`) solo toma un comprobante
   pendiente con más de 2 minutos de creado. Sale igual, después; la frase promete más de lo que pasa.
2. **El seed no se parece a producción en las series.** Le da a Tienda Trujillo la misma serie B001 que a Lima (su primera boleta choca
   con una de Lima: `comprobantes_tipo_serie_numero_key`) y no trae ninguna serie de nota de crédito (una devolución de una venta con
   boleta aceptada queda registrada pero no se aprueba). Ya estaba anotado en `docs/flujos/venta/`; las pruebas lo rodean (la venta de
   Trujillo va sin comprobante y la serie de nota de crédito se registra con `registrar_serie_comprobante`).

## Alternativas descartadas

- **`next build` y `next start`**, más parecido a producción: el Lucode falso no vale ahí, y abrirlo a un build de producción
  debilitaría el candado del ADR-0378. Sin él no hay nota de crédito que probar.
- **Marcar la boleta «aceptada» a mano en la base** para poder devolver: es inventar a SUNAT, y salta justo el envío que la prueba
  tiene que mirar.
- **Correr por carpetas** (`vender/`, `caja/`…): barato, pero ciego a lo compartido. **Correr siempre**: ~20 % más de corridas sin
  ninguna posibilidad de romper un camino.
- **`continue-on-error`**: el PR se vería verde aunque falle, y los rojos no se podrían contar.

## Cómo se verificó

- En local, contra una base aislada (`cayla-retail-e2e`, puertos 62421/62422, CLI 2.118.0 como el CI) y el ERP con `next dev`: las
  cinco en verde, repetidas varias veces sobre la misma base; en modo CI (`CI=true`, con el reintento, el Lucode falso levantado por
  Playwright y los informes JSON y HTML) también.
- El vigía de invariantes, con una prueba que rompe un stock a propósito: rojo con INV-01. Los candados: se niegan a correr contra la
  base compartida y contra una dirección que no es local.
- `node --test scripts/ci/caminos-del-dinero.test.mjs scripts/ci/rojos-caminos-dinero.test.mjs scripts/ci/alcance.test.mjs`, Knip,
  tipos y lint en verde.
- En el CI del PR #2070: «Caminos del dinero (navegador)» en verde a la primera (5 pasaron, 0 fallaron, 0 al reintento), en 3 min 25 s.
  La misma corrida destapó un choque con `scripts/migraciones/deriva-diaria.test.mjs`, que lee el primer `SUPABASE_CLI` y `SIN_SERVICIOS`
  de `ci.yml`: el job usa nombres propios (`SUPABASE_CLI_E2E`, `SIN_SERVICIOS_E2E`) y `caminos-del-dinero.test.mjs` exige que su CLI sea
  la misma versión que el de las pruebas de Postgres.
