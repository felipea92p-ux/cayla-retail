# Auditoría al milímetro — Recibir ▸ Contar: la cabeza de la placa del modelo y el aviso flotante «Acaba de entrar al stock» (`/recibir/envio/[id]`) · 2026-12-08 · `claude/recursing-einstein-e675bc` (PR #2128)

Medido: 1440×900 claro (quieto y vivo), 1440 oscuro y 375×812 con puntero grueso. Lo medido fue solo `.rc-placa-cabeza` y `.rc-tanda-flota` (`window.__milimetro.raiz`).
Se usaron los medidores de /milimetro (estados, y foco con un Tab real), /espacio, /tipografia, /color, /movimiento y /textos.
**Servidor: un andamio temporal** bajo `/login/zz-…` que dibuja la `PlacaDelModelo` y la `FranjaDeLaTanda` reales con datos inventados (Blusa Mar, foto tomada,
«Quitar fondo» prendido, una tanda de 7 colores). No había base local con datos. Ya se borró.
En oscuro, el andamio no tiene el fondo del marco y el `<html>` queda transparente. El medidor de color tomaba blanco como fondo y daba 18 textos en falla, hasta
la tinta plena en 3.05. Con el fondo de la app puesto (`var(--color-crema)` en `<html>`), dio 0 fallas.
Resumen: **0 graves · 0 medias · 0 leves abiertas del cambio** · 2 medias corregidas en el camino · 2 decididos a propósito · 4 heredados, abajo.

## Graves
Ninguno. Lo medido:
- Ningún texto falla 1.4.3, en claro ni en oscuro.
- La × nueva del aviso y los botones de la foto tienen anillo de foco de 2 px y nada fijo los tapa (2.4.7, 2.4.11).
- A 375, la × del aviso llega a 44 px con el dedo (`area-dedo`).
- No hay lectura bajo 14 px.

## Medias (las dos, corregidas en la rama)
1. **El renglón de la foto separaba con 14 px**, fuera de la escala de 4. Dónde: `.rc-placa-foto-acciones` de `app/estilos/vidrio/recibir-mesa.css`. Medido por /espacio:
   `columnGap` 14. Regla: escala de espacio de /espacio [Práctica]. **Corregida:** `gap: 8px 12px`. Después: `columnGap` 12 px.
2. **El lápiz del nombre se leía como una acción de la foto.** Dónde: `.rc-placa-derecha` con `align-content: space-between`, que dejaba el lápiz a 56 px de
   «Guardado» y a 12 px del renglón de la foto. Medido por /espacio: `proximidadRota` «adentro 56.3 px > afuera 12 px». Regla: proximidad (Gestalt) [Práctica].
   **Corregida:** `align-content: start; gap: 4px`. «Guardado» y el lápiz quedan juntos arriba. Después: `proximidadRota` vacío.

## Leves
Ninguna del cambio.

## Decididos a propósito
- **El aviso pega su vidrio al flotar.** `.rc-tanda-flota > .aviso-linea` usa `--vidrio-flota-fondo`, `--vidrio-flota-filtro` y `--vidrio-flota-sombra`, en vez de la
  placa del `<Aviso>`, porque flota sobre lo que corre (regla de `vidrio.md`). No se le sumó `useVidrioQueDobla`: es un aviso pegado dentro del panel, no una pieza
  del marco. Queda para cuando Felipe lo quiera.
- **El aviso de `<Aviso>` entra con su animación de siempre** (`cayla-aviso-linea-entra`, 280 ms, una vez). Quieto: 0 animaciones.

## Heredados (no los tocó este PR)
- `button «Quitar la foto de Blusa Mar»` (`BotonQuitarFoto grande`): el anillo de foco mide 1:1 contra su propio fondo de tinta, y el botón mide 36×36 con el dedo
  (bajo 44). Va a /color y /espacio, en `components/alta-producto/FotosAlta.tsx`.
- `.rc-placa-acciones` separa sus lápices con `gap: 2px 14px`: 14 está fuera de la escala de 4.
- `p.aviso-linea-tit` lleva `margin-top: 1px` (pieza `<Aviso>`), `div.rc-suma` lleva `padding: 3px`, y `<LineaDeDatos>` separa con 14 px (pieza decidida, ADR-0716).
- `<Chip tono="pizarra">` «Nuevo» en oscuro sale no concluyente (entre 4.42 y 5.69 sobre el vidrio).

## Sin medir
- La pantalla real con un envío de verdad (no hay base local con datos).
- `tema:auditar`, que necesita la sesión y la base.
- `/chaos`: el aviso no guarda nada. Su × solo lo esconde en la pantalla y «Corregir» sigue en la fila «En stock».

## Actualización del mismo día: el aviso flotante ya no existe
Felipe lo encontró invasivo. «Acaba de entrar al stock» ahora es un aviso de esquina (`avisar.exito`, pieza decidida «Avisos y notas», ADR-0358), que sale al
cerrar la hoja de la tanda y se va solo. No se dibujó ninguna pieza nueva. Se quitaron `.rc-tanda-flota`, `.rc-tanda-x` y `.rc-con-flota`, la `FranjaDeLaTanda` y el
paso «recien-entro» de la guía. Lo medido arriba sobre el aviso flotante queda como historia.
Medido en el andamio a 1024 px: la tarjeta queda arriba a la derecha (x 656, y 16, 352 × 113 px) con «Acaba de entrar al stock», «10 de Crop Manga Corta
Cuello V, en 7 colores» y «Corregir». «Corregir» responde, y la tarjeta se va sola a los 7,3 s.
