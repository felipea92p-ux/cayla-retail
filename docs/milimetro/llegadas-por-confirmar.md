# Ficha al milímetro: «Falta decir de quién llegaron» (2026-12-22, ADR-0752)

Propósito: que quien ve el dinero de Compras sepa que hay prendas ya recibidas sin proveedor, y lo diga sin ir a buscarlas.

Pieza del repo: todo son piezas ya decididas («Una función, una pieza», ADR-0358). No se dibuja ninguna nueva.

| Parte | Pieza | Rama del árbol |
|---|---|---|
| Aviso en Compras ▸ Todas las compras | `Aviso tono="atencion"` con `<Boton peso="fantasma">` en `accion` | decidida (`aviso`) |
| La hoja | `<Modal tamano="mediana">`, `pie-hoja-fijo` | decidida (`modal`) |
| De quién llegó cada cosa | `ComboBuscable` dentro de `<Campo>` | decidida (`combo`) |
| Dónde y cuándo | una frase: «Tienda Trujillo, el 22/12 (ENV-002018)» | ADR-0716, casos 1 y 5 |
| Quién lo dice y guardar | `ComboResponsable`, `PieGuia`, `<Boton peso="primario" confirma>` | decididas |

## Espacio, tipografía, color y movimiento

Se heredan de cada pieza. El aviso va entre la cabecera y la tarjeta de filtros (`space-y-6` de la página). En la hoja, cada llegada es un
bloque separado por `divide-y divide-sand`, con 16 px arriba y abajo; desde 640 px, el combo va a la derecha (288 px); en 375 px, debajo.

## Estados

| Estado | Aviso | Hoja |
|---|---|---|
| default | «Falta decir de quién llegaron 4 prendas» | los combos vacíos y sin asterisco: se llena uno o varios |
| vacío | no se dibuja: no hay nada que completar | no aplica |
| no se pudo leer | no se dibuja y queda en el registro del servidor: el resto de Compras sigue | no aplica |
| loading | no aplica | «Guardando…»; no se puede tocar dos veces |
| error | no aplica | `<Aviso tono="error">` que nombra cuál no se guardó; lo ya guardado sale de la lista |
| disabled | no aplica | solo mientras guarda; el botón que confirma no se apaga por lo que falta |
| quieto | el de la pieza | el de la pieza |

## Texto

| Dónde | Texto |
|---|---|
| aviso | «Falta decir de quién llegaron {n} prendas» / «…de quién llegó 1 prenda» |
| botón del aviso | «Completar» |
| título de la hoja | «De quién llegaron» |
| subtítulo | «Ya están en el stock: ni el stock ni el costo cambian.» |
| cada llegada | «{n} prendas sin marca» / «{n} prendas de {marca}», sus modelos y dónde |
| marcador | «Busca el proveedor» |
| si no está | «¿No está en la lista? Agrégalo en Proveedores.» |
| botón | «Guardar» |

El motivo que pide la base lo escribe el sistema («No se sabía al cerrar el envío»): preguntarlo sería una casilla sin decisión.
