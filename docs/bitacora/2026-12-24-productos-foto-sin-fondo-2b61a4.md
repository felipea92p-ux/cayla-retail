## 2026-12-24 (La foto sin fondo: el aviso ya no manda a esperar cuando falta saldo)

Qué hice: cuando OpenAI rechaza la foto por la cuenta (sin saldo, límite de gasto o facturación inactiva), la tienda lee «La foto de catálogo
no está disponible ahora. Avísale a tu líder.» en vez de «Muchas fotos seguidas. Prueba en un minuto.». Cambió solo `mensajeParaTienda`
(`apps/web/lib/openai-imagen-reglas.ts`), con su prueba.

Por qué así: OpenAI usa el mismo 429 para «vas muy rápido» y para «se acabó el saldo», y solo el código los distingue. El ERP conocía uno
(`insufficient_quota`); hoy documenta seis más. Un 429 sin código conocido sigue pidiendo esperar, como antes.

Felipe se lleva: el freno del ERP no fue la causa (el 24-12 hubo como mucho 4 pedidos en un minuto y el tope es 12). La última foto con IA se
guardó el 23-12 a las 17:14. Que sea saldo o límite de gasto es lo más probable, pero no está confirmado: falta ver el código en Vercel o la
cuenta de OpenAI.
