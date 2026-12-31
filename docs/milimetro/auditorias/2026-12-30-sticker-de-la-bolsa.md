# Auditoría al milímetro — Mis compras ▸ Anotar una compra, la caja del sticker · 2026-12-30 · rama `claude/hopeful-bartik-dc9c2f`

Resumen: 0 graves · 0 medias · 0 leves (1 corregida)

Ruta: `/compras/mi-plata/bolsa`, bloque «¿A qué tienda va?» / «Una bolsa por tienda» (`components/mi-plata/mesa/FormularioDeCompra.tsx`).
Alcance: auditoría corta de un cambio de textos y de valor inicial. No hay pieza, estilo ni movimiento nuevo.

## Qué cambió
- El prefijo de la caja: «Sticker» pasa a «Sticker n.º».
- En una compra nueva la caja nace con el número que sigue en el rollo (regla pura `bolsasVigentes`, con su prueba).
- Una línea de ayuda junto al título con varias tiendas, y la nota bajo la caja con una sola.

## Cómo se miró
Página de prueba temporal con datos inventados, sin base, en el navegador del panel (Chromium): 1024 px en claro y en oscuro, y 375 px en claro, con una y con dos tiendas. Solo capturas: no se midió contraste ni alto con números.

## Hallazgos
| Sección | Qué | Resultado |
|---|---|---|
| Piezas | `CampoTexto caja` con `antes`, `CampoGuiado ayuda`, `mcm-nota`: las que ya usaba la pantalla | sin pieza nueva (ADR-0358) |
| Texto | «Revisa que sea el pegado en la bolsa» (8 palabras), «Revisa que cada número sea el pegado» (7), «El número del sticker de cada una» (7) | dentro de «Poco texto a la vista»; una de 9 palabras se acortó |
| Espacio | A 375 px la ayuda del título baja a dos líneas bajo «Una bolsa por tienda»; nada se corta ni se monta | aceptable |
| Color | Solo tokens heredados de las piezas; en oscuro la ayuda y el número se leen | sin medir con número |
| Estados | vacía (sin bolsa anterior), puesta por el sistema, escrita, borrada (vuelve «Usar el …»), repetida (aviso de siempre) | vistos: puesta, escrita y borrada |
| Movimiento | ninguno nuevo | no aplica |

## Sin revisar
- Safari/WebKit y un teléfono real.
- La pantalla real con sesión y base: se vio el formulario suelto, con el contenedor de la mesa.
- El modo corregir (no cambia: ahí no se rellena nada).
