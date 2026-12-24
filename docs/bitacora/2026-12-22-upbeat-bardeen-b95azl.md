## 2026-12-22 (La guía para montar el ERP en una computadora vuelve a funcionar)
Qué hice: `README.md`, `CONTRIBUTING.md` y `apps/web/.env.example` piden `npx -y supabase@2.118.0`, la versión del CI, en vez de `npx supabase` a secas.
Por qué así: sin versión, `npx` baja la 3.7.0, que rechaza `supabase/config.toml` (`inbucket` ya no existe, ahora es `local_smtp`) y no levanta la base. Se fijó
la versión en vez de cambiar el `config.toml` porque el CI corre con la 2.118.0 y lo local tiene que ser lo mismo que revisa el CI.
Felipe se lleva: con esa versión, un contenedor limpio llegó hasta Inicio con la cuenta de prueba. Pasar a la 3.x es otra decisión: se cambia en el CI y en la guía a la vez.
