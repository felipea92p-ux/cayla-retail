# 2026-12-24 — El precio de un solo color o de una sola talla, desde la terminal

- **Qué:** en Editar producto ▸ Precios, una terminal elige si el precio que escribe cambia toda la prenda, un color o una talla. Solo vale en su tienda. Sin migración: usa las funciones del 2026-10-28.
- **Por qué:** Felipe quiso cambiar un color en Trujillo y la tabla cambiaba toda la prenda. Reglas en `apps/web/lib/precio-aqui-reglas.ts`; decisión en ADR-0370, act. 2026-12-24.
- **Ojo:** el precio por color gana al de la prenda en la tienda. «Todo» los iguala todos, también cuando se escribe el precio que la tienda ya tenía.
