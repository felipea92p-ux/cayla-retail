# Auditoría al milímetro — Caja: «Cerrar caja», los cobros por medio de pago y los filtros (`/caja`, `/caja/historial`)

Medido: 1440×900 y 1280×900 en claro, 375×812 en claro y en oscuro (Browser) · `tema:auditar` con admin y terminal de ventas, sus escenarios incluidos · `guias:recorrer` de Caja a 1440 y 375.
Resumen: **0 graves · 0 medias · 0 leves abiertas del cambio** · 5 medias corregidas en el camino · 1 decidido a propósito · 3 heredados, abajo.

## Graves
Ninguno.

## Medias (las cinco, corregidas en la rama)
1. El selector de orden se cortaba a 375 px («Primero arriba | Último arriba») — `DetalleDeCobros.tsx` — ahora «Arriba: Primero | Último», 181 px de 181.
2. Los dos combos de «Movimientos del turno» bajaban de renglón a 375 px — `CajaAbiertaPanel.tsx` — «Ver» y «Pago» caben en uno.
3. «Ver todos los cobros» era un enlace chico dentro de una tarjeta de 250 px — `CerrarCajaModalV2.tsx` — es una fila completa de 70 px de alto con su total.
4. La franja del pie fijo se veía sin nada que desplazar — el pie se fija solo con la lista abierta.
5. Un total del papel ilegible («abc») se ignoraba en silencio — el campo lo dice al salir, el grupo lleva su chip y «Continuar» se detiene.

## Leves
Ninguna abierta. Ningún texto de lo nuevo baja de 13 px; lo que se toca mide de 28 a 94 px de alto.

## Decidido a propósito
- La hoja pasa de «mediana» (576) a «ancha» (768): lo pidió Felipe el 2026-12-12.

## Heredado (de antes de la rama; este PR no lo cambia)
- «Cerrar caja» sigue `pendiente` en la guía de foco (`lib/guia-de-foco-pantallas.ts`). El campo nuevo es opcional y lo dice su etiqueta.
- Los «·» de «Paso 1 de 3 · Contar» y de las filas de movimientos (regla S10): Caja todavía no está en la lista de `sin-punto-medio.test.ts`.
- `tema:auditar` marca la hora de «Hoy contra ayer» (`cmp-sobre`) como 1:1 en oscuro, con la advertencia «sobre imagen o degradado»: es de ADR-0319.

## Sin medir
- El ticket en una ticketera real: se revisó el dibujo con las reglas de impresión, no el papel.
- El área de toque con `pointer: coarse` (`tacto:medir`).
