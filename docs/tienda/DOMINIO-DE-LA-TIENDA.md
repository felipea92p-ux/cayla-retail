# Ponerle a la tienda su dirección: `tienda.cayla.pe`

Decidido con Felipe el 2026-10-16 (ADR-0408, «Actualización 2026-10-16»). La tienda nueva vive hoy en `cayla-tienda.vercel.app`; este documento
le agrega **`tienda.cayla.pe`**. `cayla.pe` y `www.cayla.pe` no se tocan: siguen abriendo la tienda de Shopify.

**Lo ejecuta Felipe** (GoDaddy, Vercel y Supabase son sus cuentas). Del lado del código no hay nada que cambiar: la tienda toma su dirección
de la petición (`origenDeLaPeticion`, `apps/tienda/lib/mi-cuenta-servidor.ts`) y el ERP la lee de la variable `TIENDA_URL`.

## Cómo está hoy (medido el 2026-10-16, `dig` y `curl`)

| Registro en GoDaddy (`ns31/ns32.domaincontrol.com`) | Valor de hoy | Qué hacer |
|---|---|---|
| `CNAME` · `tienda` | no existe (ni hay comodín `*`) | **Agregar**, al valor que muestre Vercel |
| `A` · `@` (`cayla.pe`) | `23.227.38.65` (Shopify) | **No tocar** |
| `CNAME` · `www` | `shops.myshopify.com` (Shopify) | **No tocar** |
| `MX` · `@` | `mx.zoho.com` (10), `mx2.zoho.com` (20), `mx3.zoho.com` (50) | **No tocar**: es el correo de `@cayla.pe` |
| `TXT` · `@` | SPF de Zoho, verificaciones de Google, Zoho, Facebook y Microsoft | **No tocar** |
| `MX` y `TXT` · `send` | Amazon SES (los correos de Resend: invitaciones del ERP y `tienda@cayla.pe`) | **No tocar** |
| `TXT` · `resend._domainkey` | la llave DKIM de Resend | **No tocar** |
| `TXT` · `_dmarc` | `v=DMARC1; p=none; …` | **No tocar** |
| `CNAME` · `retail` | `…vercel-dns-017.com` (el ERP) | **No tocar** |

Es un registro nuevo: nadie tiene guardada una respuesta vieja de `tienda.cayla.pe`, así que se ve en minutos, y la vuelta atrás es borrarlo.

## Paso a paso

### A. Preparar (no cambia nada de lo que ve la gente)

1. **Vercel ▸ proyecto `cayla-tienda` ▸ Settings ▸ Domains ▸ Add.** Escribe `tienda.cayla.pe` (Production). Vercel dirá «Invalid
   Configuration» y mostrará el `CNAME` exacto que quiere (un nombre largo que termina en `vercel-dns-….com`, como el de `retail`): **anótalo**.
2. **Supabase ▸ proyecto de clientes `cayla-tienda-clientes` ▸ Authentication ▸ URL Configuration.**
   - **Site URL:** `https://tienda.cayla.pe/nueva-contrasena`
   - **Redirect URLs:** agrega `https://tienda.cayla.pe/**` (deja `https://cayla-tienda.vercel.app/**` hasta terminar). Con ese comodín quedan
     cubiertas `/nueva-contrasena`, `/restablecer-acceso` y `/cuenta/correo`.

   Hazlo ANTES del paso 3: si lo olvidas, el enlace de «Olvidé mi contraseña» y el del cambio de correo caen en una página que no existe.

### B. El registro (GoDaddy ▸ cayla.pe ▸ DNS ▸ Agregar)

3. Tipo **`CNAME`**, nombre **`tienda`** (solo eso, sin `.cayla.pe`), valor **el que anotaste de Vercel**, vida 600 s o la de siempre. Guarda.
   No edites ni borres ningún otro registro.
4. Espera unos minutos. En Vercel ▸ Domains, `tienda.cayla.pe` pasa a **«Valid Configuration»** y Vercel emite el certificado solo. Compruébalo
   desde una terminal:

```bash
curl -sI https://tienda.cayla.pe | grep -iE "^(HTTP|server)"
```

   Debe decir `HTTP/2 200` y `server: Vercel`. Si dice que no resuelve, el registro aún no llegó: espera y repite.

### C. El ERP (solo cuando el paso 4 ya responde)

5. **Vercel ▸ proyecto del ERP (`cayla-retail`) ▸ Settings ▸ Environment Variables.** Crea (o edita, si ya existe con la dirección de
   `vercel.app`) **`TIENDA_URL`** = `https://tienda.cayla.pe` para **Production**, sin «/» al final.
6. Vercel solo la aplica en la **siguiente publicación**: Deployments ▸ la última de Production ▸ ⋯ ▸ **Redeploy**.

   Si la pones antes de que el subdominio conteste, «Restablecer acceso» en la ficha de un cliente dice «el pedido quedó, pero la tienda online
   no respondió» (el pedido no se pierde: el cliente pide su código desde la tienda). No rompe nada, solo no manda el código.

### D. Verificar (cinco minutos, en el celular también)

7. `https://tienda.cayla.pe` abre la portada de la tienda nueva.
8. **Entrar ▸ «Olvidé mi contraseña»** con un correo de prueba: el enlace del correo debe empezar con `https://tienda.cayla.pe/nueva-contrasena`.
9. En el ERP, **Clientes ▸ una ficha con cuenta en la tienda ▸ Restablecer acceso** (con un cliente de prueba): debe decir que el código
   salió, no «la tienda online no respondió».
10. `https://cayla.pe` sigue abriendo Shopify y un correo a tu `@cayla.pe` sigue llegando (no se tocó, pero se mira una vez).

### E. Después

- Quien entró a la tienda en `cayla-tienda.vercel.app` tendrá que volver a entrar: la sesión es por dirección. `vercel.app` sigue funcionando
  como respaldo.
- Cuando todo ande una semana, saca `https://cayla-tienda.vercel.app/**` de las direcciones permitidas de Supabase.
- Lo impreso (`www.cayla.pe` en las boletas, `cayla.pe` en las etiquetas) no cambia: sigue apuntando a Shopify. Cuando la tienda nueva sea la
  que venda, se decide a dónde apuntan (ver abajo).

## Si algo sale mal: vuelta atrás

Borra el `CNAME` `tienda` en GoDaddy y, si ya lo habías cambiado, `TIENDA_URL` → `https://cayla-tienda.vercel.app` y vuelve a publicar el ERP.
Nada de la base, del correo ni de Shopify se tocó.

## Más adelante: cuando `cayla.pe` mismo pase a la tienda

No es de hoy y es decisión de Felipe. Cambia mucho más, por eso se hace aparte:

- GoDaddy: el `A` de `@` y el `CNAME` de `www` pasan al valor de Vercel (el correo de Zoho y Resend no se tocan); en Vercel, `www.cayla.pe`
  redirige a `cayla.pe`; `TIENDA_URL` y Supabase se actualizan al apex.
- Shopify deja de verse en `cayla.pe`: decidir qué pasa con sus pedidos, clientes y plan.
- Sus direcciones dejan de existir (mapa de sitio del 2026-10-16: **51 prendas** `/products/…`, **42 colecciones**, **25 páginas** y el
  blog). La tienda nueva no tiene `robots.txt` ni `sitemap.xml` (`/robots.txt` y `/sitemap.xml` dan 404 hoy), ni redirecciones 301 desde ellas.
  Eso se prepara antes; ver `docs/backlog/2026-10-16-tienda-en-subdominio.md`.

## Lo que no pude verificar yo

- El **valor exacto** que pide Vercel para el `CNAME`: lo muestra su panel; la API de Vercel de esta sesión respondió 403, así que no pude
  leerlo ni confirmar si el proyecto `cayla-tienda` ya tiene algún dominio propio.
- Si `TIENDA_URL` ya existe en el ERP y con qué valor (el pendiente del 2026-10-15 la daba por no puesta).
