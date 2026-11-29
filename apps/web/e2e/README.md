# Pruebas de punta a punta de los caminos del dinero

Un navegador de verdad (Playwright) recorre lo más caro de romper del ERP y, al final de cada camino, mira la base: vender y
cobrar, devolver con nota de crédito, trasladar y cerrar la caja. El porqué, cuándo corren en el CI y cuándo pasan a obligatorias:
[ADR-0723](../../../docs/adr/0723-pruebas-de-punta-a-punta-de-los-caminos-del-dinero.md).

| Prueba | Qué exige |
|---|---|
| `vender.e2e.ts` | Una venta en efectivo con boleta en Tienda Lima: una venta nueva, sus pagos suman lo vendido, la prenda sale del piso, la boleta queda pendiente (nada sale a SUNAT) y la caja espera ese efectivo. |
| `vender-celular.e2e.ts` | La misma venta a 375 px, con Yape y efectivo: los dos pagos suman lo vendido, la caja espera solo el efectivo (el Yape no entra al cajón) y la página no se desborda a lo ancho. |

Cada prueba, además, saca la foto de las invariantes de `/chaos` (`scripts/chaos/invariantes.mjs`) antes de empezar y falla si
al terminar hay una violación nueva (`fixtures.ts`). Y corta en el navegador todo pedido que no vaya a esta máquina.

## Las reglas

- **Observan, no cambian reglas.** Si una prueba encuentra un error de dinero o de stock, se anota y se le dice a Felipe: no se
  «arregla» la prueba para que pase ni se toca la regla en el mismo PR.
- **Solo contra una base desechable con el seed.** Escriben de verdad. `entorno.ts` se niega a correr fuera de localhost o contra la
  base local compartida (`supabase_db_cayla-retail`) fuera del CI.
- **Sin servicios de afuera.** El ERP corre sin `LUCODE_TOKEN` (el comprobante queda «pendiente de enviar») y con
  `PADRON_SUNAT_PUBLICO=no` (el padrón apagado).
- **Capturas y traza solo si una prueba falla**, en `e2e/.resultados/` (fuera de git). Como la base es la del seed, no hay datos reales.
- **Cada prueba prepara su punto de partida** (abre la caja, baja una prenda al piso) con las mismas funciones del ERP, y mide lo
  que cambió, nunca un número fijo: se pueden repetir sobre la misma base.

## Correrlas en local

1. **Una base aislada**, nunca la compartida. Copia `supabase/` a una carpeta de trabajo y, en su `config.toml`, cambia
   `project_id` (p. ej. `cayla-retail-e2e`) y suma 8000 a cada puerto (`54421` → `62421`, `54422` → `62422`…). Copia
   `supabase/0000_local_stub_dynamic.sql.example` a `migrations/0000_local_stub_dynamic.sql` dentro de esa copia y arráncala con
   la misma versión del CLI que el CI (unos 6 minutos):

   ```bash
   npx supabase@2.118.0 start -x mailpit,postgres-meta,studio,storage-api --workdir <carpeta>
   ```

2. **El ERP contra esa base.** En `apps/web/.env.local`, `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:62421`, la
   `PUBLISHABLE_KEY` que imprimió el paso 1 y `PADRON_SUNAT_PUBLICO=no`, sin `LUCODE_TOKEN`. Luego `pnpm --filter web dev`.

3. **Las pruebas**, con la dirección del ERP y el contenedor de la base aislada:

   ```bash
   E2E_BASE_URL=http://localhost:3000 E2E_DB_CONTENEDOR=supabase_db_cayla-retail-e2e pnpm --filter web e2e
   ```

   Una sola: `pnpm --filter web e2e vender`. Para ver una que falló: `pnpm --filter web exec playwright show-trace <trace.zip>`.

`E2E_NAVEGADOR_CANAL=chrome` usa el Chrome instalado en vez del Chromium de Playwright (así corre en el CI).
