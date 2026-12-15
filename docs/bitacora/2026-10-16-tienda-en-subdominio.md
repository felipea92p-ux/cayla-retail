## 2026-10-16 (La tienda online toma `tienda.cayla.pe`: el paso a paso y lo que sí es código)
Qué hice: Felipe pidió ponerle a la tienda nueva (la de `cayla-tienda.vercel.app`) la dirección de CAYLA. Primero entendí que `cayla.pe` mismo
pasaba a la tienda y lo documenté; Felipe prefirió un subdominio y confirmó `tienda.cayla.pe`, así que reescribí todo. Busqué la dirección vieja
en el código y no está escrita en ningún lado: en Clientas, «Restablecer acceso» la lee de la variable `TIENDA_URL` del ERP en Vercel, y la tienda
saca la suya de la petición. Lo de código fue una prueba (`urlDelEnvio("https://tienda.cayla.pe/")`), el comentario de `.env.example` y el README
de la tienda; lo demás es configuración de Felipe. Medí el DNS de hoy (GoDaddy: `A` y `www` apuntan a Shopify; el correo está en Zoho y Resend en
`send`; `tienda` no existe) y escribí `docs/tienda/DOMINIO-DE-LA-TIENDA.md` con el orden, la verificación y la vuelta atrás. ADR-0408 lleva la
decisión.
Por qué así: el subdominio agrega un solo registro y no toca nada de lo que funciona hoy (Shopify, el correo, los envíos de Resend); la vuelta
atrás es borrarlo. Mover `cayla.pe` hacía desaparecer Shopify de golpe y perder sus 51 + 42 + 25 direcciones sin `sitemap.xml` ni redirecciones. El
orden protege lo que no se puede perder: primero Vercel y Supabase (no cambian lo que ve la gente), después el `CNAME` y recién cuando el
subdominio contesta, `TIENDA_URL`; si esa variable apunta a otra cosa, «Restablecer acceso» dice «la tienda no respondió» y el pedido queda guardado.
Felipe se lleva: una guía de 10 pasos que hace él en Vercel, Supabase y GoDaddy, con vuelta atrás inmediata. No verificado: el valor exacto que pide
Vercel para el `CNAME` (la API de Vercel de esta sesión dio 403) ni el valor actual de `TIENDA_URL`.
