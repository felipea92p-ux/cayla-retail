# Auditoría al milímetro — Qué pantallas del ERP se ven menos profesionales · 2026-12-30 · rama `claude/pantallas-por-mejorar`

Medido: 126 pantallas y pestañas de `apps/web` a 1440 px, con un detector de textos encimados o cortados a 1280, 1440, 1920 y 375 px (Chromium, tema claro, `next start` de `main` en `d9c482782`, banco propio con ventas, compras y gastos inventados)
Resumen: 7 graves · 5 medias · 4 pantallas para rediseñar y 8 arreglos sueltos; nada se cambió.

No se cambió código. No se miraron las hojas y modales, el modo oscuro, `/global`, `/recibir/envio/[id]`, `/produccion/ordenes/[numero]` ni `/tienda-web/campanas/[id]`.
Las pantallas del Taller y de la Tienda web estaban casi sin datos: solo se vio su estado vacío.

## Para rediseñar (primero la maqueta)

| Orden | Pantalla | Peso | Evidencia |
|---|---|---|---|
| 1 | Finanzas ▸ Resumen (`/finanzas/resumen`) | Grave | 4.495 px de alto (5 pantallas), 1.025 palabras, 13 tamaños de letra. En «A dónde va la plata» la leyenda cae a una palabra por línea y el monto se escribe encima (32 px a 1440, 47 a 1280); a 1280 se corta el porcentaje. «Vendido por sede» y «A dónde va la plata» quedan medio vacías |
| 2 | Finanzas ▸ Cuentas y dinero (`/finanzas/dinero` y `/conciliacion`) | Grave | El total no cabe en el anillo y tapa su «S/»; «Registrar movimiento» sale dos veces a la vista; en «Cuadrar con el banco» conviven «S/ -20,850.08» y «−S/ 20,850», y a 1280 el monto pisa el texto de al lado |
| 3 | Cómo va cada tienda (`/comercial`) y Qué se devuelve (`/comercial/calidad`) | Grave | **Cifra errónea:** sin metas cargadas, «Proyección al cierre» de todas las tiendas dice S/ 0.00 (`consolidar`, `lib/comercial-reglas.ts`, solo suma las tiendas con meta). Tarjetas a distinta altura, «u.» sola en su línea, un tercio del ancho vacío |
| 4 | Ventas ▸ Caja (`/caja`) | Media | 16 tamaños de letra, el máximo del ERP; el contenido empieza a los 345 px; «Cerrar caja» dos veces a la vista y la barra tapa «Cómo te pagaron» |

## Arreglos sueltos

| Pantalla | Peso | Evidencia |
|---|---|---|
| Reportes ▸ Ranking de prendas | Grave | «+12.5 %» y «Quedan 29 en tiendas» se pisan 21 px en las 10 filas, a 1280, 1440 y 1920 |
| Finanzas ▸ Estados financieros | Grave | A 1440 la columna «De lo vendido» sale cortada 15 px, y el globo del gráfico tapa el aviso |
| Inventario ▸ Traslados | Grave | El sello «Recibida» tapa el nombre de quien envía; cuatro botones iguales, sin uno principal |
| Tienda web ▸ Conf. Tienda | Grave | «Mié» y «Dom» chocan con la barra del horario |
| Inventario ▸ Movimientos, a 375 px | Media | Los nombres de las prendas se cortan: «Blusa Emma,…» |
| Compras ▸ Proveedores | Media | El porcentaje toca su anillo |
| Buscar en el catálogo | Media | El botón queda 20 px más abajo que su caja |
| Catálogo ▸ Insignias | Media | Las tarjetas se montan y cortan «En 30 días» |

**La barra flotante de abajo** (vista en Finanzas ▸ Resumen, Cuentas y dinero, y Caja) repite botones que ya están arriba y tapa lo que hay detrás.
Conviene decidirla una sola vez para todas.

Capturas marcadas: `capturas/2026-12-30-por-mejorar-*.jpg`.
