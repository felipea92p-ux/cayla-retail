# La tienda en Navidad: maqueta navegable (2026-12-22)

Cinco direcciones para vestir la tienda online sin sobrecargarla, sobre **las 31 páginas reales**. No toca `apps/tienda`, ni la base, ni producción.

```bash
python3 -m http.server 3033 --bind 127.0.0.1 --directory docs/maquetas/tienda-navidad-2026-12
```

Abre <http://127.0.0.1:3033/>. Se elige página por página («Me quedo con este»), se mezclan diseños y «Copiar mi elección» deja el texto para pegar en el chat.

| Dirección | Qué lleva |
|---|---|
| Hilo dorado | Un hilo de costura con tres esferas y una estrella. La más discreta |
| Flor de Nochebuena | Las flores que ya están en la portada pasan a ser la flor de diciembre, con pino |
| Noche de luces | Una serie bajo la cabecera y en el arco; se prende una vez al llegar |
| Cinta de regalo | Cinta de satén y lazo; en «¡Lo separaste!» el pedido queda como un regalo |
| Tejido andino | Una faja tejida con chaska y rombos |

Dos intensidades (sutil y más festiva) y dos fechas: **Año Nuevo** usa los mismos adornos en dorado y marfil, para no rehacer nada el 26.

- **Reglas:** ningún adorno recibe toques, tapa un texto o tapa una prenda; lo legal solo lleva el pie y el anuncio; con «reducir movimiento» todo queda quieto.
- **Real:** páginas, prendas, precios y fotos públicas de cayla.pe (solo lectura, 2026-12-22). **De prueba:** perfil, pedidos y «¡Lo separaste!» salen de la tienda en local con una cuenta inventada.
- **La capa** es `navidad.css` + los huecos que pone `navidad.js`: es lo que pasaría a `apps/tienda`. Los adornos (`adornos/`) se modelaron en 3D para este repo (`herramientas/adornos-3d.html`), sin imágenes de terceros.
- **`herramientas/`:** `capturar.cjs` y `armar.py` rehacen las páginas; `medir-choques.cjs` mide si un adorno pisa un texto en 1440, 1280 y 390 px. Son de la sesión: sus rutas se ajustan antes de usarlas.
