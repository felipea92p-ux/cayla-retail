## 🌐 La tienda online toma `tienda.cayla.pe` (2026-10-16, ADR-0408 act. 2026-10-16) — solo configuración y documentos, sin migración ni pantalla

- [x] Decisión de Felipe: la tienda nueva tiene su subdominio, `tienda.cayla.pe`; `cayla.pe` y `www.cayla.pe` siguen siendo Shopify. Documentada
      en ADR-0408 y con paso a paso en `docs/tienda/DOMINIO-DE-LA-TIENDA.md` (DNS medido de GoDaddy, orden, verificación y vuelta atrás).
- [x] Código: nada que cambiar (la tienda toma su dirección de la petición; el ERP, de `TIENDA_URL`). Se sumó a `acceso-web-reglas.test.ts`
      el caso `https://tienda.cayla.pe/`.
- [ ] **Felipe, en este orden** (detalle en la guía): (1) Vercel ▸ `cayla-tienda` ▸ Domains: `tienda.cayla.pe`; (2) Supabase de clientes: Site URL
      `https://tienda.cayla.pe/nueva-contrasena` y Redirect URLs `https://tienda.cayla.pe/**`; (3) GoDaddy: un `CNAME` `tienda` al valor de Vercel
      (no se toca nada más); (4) cuando `curl -sI https://tienda.cayla.pe` diga `server: Vercel`, `TIENDA_URL=https://tienda.cayla.pe` en el ERP
      y volver a publicarlo.
- [ ] **Esto reemplaza dos pendientes del 2026-10-15** (`2026-10-15-tienda-catalogo-rapido.md`, «Direcciones del proyecto de clientes» y
      `TIENDA_URL`): si no se han hecho, se hacen con `tienda.cayla.pe`, no con `cayla-tienda.vercel.app`.
- [ ] **Cuando `cayla.pe` mismo pase a la tienda nueva (decisión de Felipe, no de hoy)** hace falta antes: qué hacer con Shopify (pedidos,
      clientes, plan); `robots.txt` y `sitemap.xml` en la tienda (hoy dan 404); y redirecciones 301 desde las direcciones de Shopify
      (mapa de sitio del 2026-10-16: 51 prendas `/products/…`, 42 colecciones `/collections/…`, 25 páginas `/pages/…`, el blog), que exigen el
      cruce entre el nombre de Shopify y el producto del ERP. Qué se redirige y qué se deja caer lo decide Felipe.
- [ ] **Lo impreso dice `www.cayla.pe`** (boleta, `emisor.ts`) o `cayla.pe` (etiquetas) y sigue apuntando a Shopify. Cuando la tienda nueva sea la
      que venda, decidir a dónde apuntan (`NEXT_PUBLIC_EMISOR_WEB`).
- [ ] **Correo de «Cambió el correo de tu cuenta»** (pendiente del 2026-10-15) dice «escríbenos a caylaperu@gmail.com»: ¿pasarlo a una dirección
      `@cayla.pe`?
