---
paths:
  - "apps/web/lib/**/*.ts"
  - "apps/web/components/**/*.tsx"
---

## Los sondeos no insisten (regla — ADR-0758, actualización del 2026-12-30)

**El problema.** El 2026-12-30 la base dejó de responder 11 minutos y cada pestaña abierta le siguió preguntando al ritmo de siempre: sin tiempo
de espera, sin mirar si la pregunta anterior había vuelto y con los reintentos de supabase-js encima. Medido en Vender con la caja abierta y la
base cortada: 327 pedidos en poco más de tres minutos por pestaña. Cada pregunta de más le quita una conexión a quien está cobrando.

- **Un sondeo es toda pregunta a la base que nadie pidió con un toque** (un reloj, un latido, un aviso que llega). Uno nuevo se suscribe al pulso
  de la pestaña (`suscribirAlPulso`) o, si no cabe en el pulso, usa `sondeoSuelto` (`lib/sondeo-suelto.ts`). Nunca un `setInterval` propio
  contra la base.
- **Cada pedido de sondeo se corta a los 10 s:** `.abortSignal(corteDeSondeo())`; una lectura por páginas, con `conCorteEnCadaRpc`; un GET,
  además, sin el reintento de supabase-js (`.retry(false)`). Lo que TOMA o guarda (`tomar_impresion`, `tomar_etiquetas`) no se corta: cortar
  la espera en el navegador no deshace la toma en la base.
- **Ninguno sale si el anterior no volvió, y el que falla se espacia:** el doble cada vez, hasta uno por minuto, con un desfase al azar
  (`esperaDeRespaldo`). La pieza suscrita al pulso le dice cómo le fue con su propia pregunta: `anotar(bien)`.
- **«No responde» no es «responde que no»** (`leerRespuestaDelPulso`). A todos se los espacia solo cuando la base no responde: sin red, cortada
  por tiempo, un 5xx o un 429. Si responde que no —la función no está, o una migración la dejó rota— la base no está lenta: cada pieza sigue a
  su ritmo de siempre por su cuenta.
- **Un tropiezo no es una caída.** Tras una falla, al pulso se lo prueba al compás siguiente (5 o 10 s) y después al doble cada vez, hasta una
  vez por minuto. Cuando responde, todas las piezas reciben lo suyo en ese viaje y vuelven a su ritmo.
- **Con la pestaña oculta no se pregunta,** salvo las estaciones de impresión, que imprimen sin que nadie mire.

Vigilan: `lib/sondeos-que-no-insisten.test.ts` (lee los fuentes: un pedido sin corte, un `setInterval` nuevo contra la base o una pieza suscrita
que no anota lo ponen en rojo), `lib/pulso-de-pestana.test.ts` y `lib/sondeo-suelto.test.ts`. En el navegador se mide cortando `/rest/v1/`
(cómo, en la actualización de ADR-0758).
