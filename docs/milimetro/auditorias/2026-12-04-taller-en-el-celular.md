# Auditoría al milímetro — El Taller en el celular: la ficha de la orden (`/produccion/ordenes/[numero]`) y las piezas que se tocan con el dedo · 2026-12-04 · `claude/mobile-responsive-testing-b44970`

Medido: 1440×900 claro quieto (con y sin foco) · 1440 claro vivo · 375×812 claro con dedo (`pointer: coarse`) · 1440 oscuro. Servidor: local, sede Taller, cuenta de líder.
Resumen: **0 graves · 0 medias · 0 leves del cambio** · 3 decididos a propósito · 5 cosas heredadas, abajo.

Medido en OP-000003, la orden con más texto: una costura afuera con dos anotaciones y seis telas y avíos. Se usaron los medidores de `/milimetro`, `/espacio`, `/tipografia`,
`/color`, `/movimiento` y `/textos`, pasados con Playwright en Chrome, con la tarjeta del paso como raíz. Las otras pantallas que toca el PR
(Proveedores ▸ Servicios y tarifas, Por pagar, Cotizaciones de maquila, Comprobantes, la hoja del proveedor y «Cambiar cantidades») se
recorrieron antes a 375 px en WebKit y en Chrome con dedo. Ninguna se ensancha más de 375 px, ninguna da un error en la consola y ninguna
tiene un blanco de menos de 44 px. Nada de esto guardó: se abren hojas, no se confirman.

Lo que cambia el PR, visto con el dedo:
- Una grilla con columna `auto` ensanchaba la ficha de la orden a 485 px por el nombre largo del proveedor (`orden-pagina.css`, `minmax(0, 1fr)`).
- Los segmentos, el «Volver», el vacío con filtro y la matriz de la orden llegan a 44 px con dedo.
- Un `<ul>` dentro de `<Aviso chico>` daba error de hidratación al abrir «¿Por qué?» (`PideAtencion`).
- La ficha de la orden muestra solo lo necesario. La tarjeta del paso pasa de 540 a 371 px de alto a 375, y la página de OP-000003 pasa de 576 a 458 palabras.

## Medido

| Medidor | 1440 claro | 375 con dedo | 1440 oscuro |
|---|---|---|---|
| `/milimetro` (estados) | 0 apagados, 0 errores, 0 esperas a mano; con foco, 2 medidos, 0 sin anillo, 0 tapados | igual | igual |
| `/espacio` | 0 blancos bajo 24 px | 0 blancos bajo 44 px | — |
| `/tipografia` | 6 textos de 13 px (detalle de lo anotado, datos de título; ya estaban) | igual, sin líneas de más de 80 | — |
| `/color` | 97 textos, 0 fallan | — | 97 textos, 0 fallan; 1 no concluyente (heredado) |
| `/movimiento` | 1 animación (la entrada del fondo), 0 bucles | — | — |
| `/textos` | sin fallas | 3 cortados con «…», a propósito (abajo) | — |

## Graves

Ninguno.

## Medias

Ninguna.

## Leves

Ninguna del cambio.

## Decidido a propósito

1. **Lo anotado aquí se corta con «…» a 375 px** (`.op-anotado-detalle`, `app/estilos/orden-pagina.css`, bajo 640 px). Felipe 2026-12-04: «lo sigo
   viendo con demasiado espacio». Lo que distingue dos anotaciones (las cantidades y la hora) va al principio, y la historia, justo debajo, trae el
   texto entero. En escritorio no se corta.
2. **El proveedor en la cabecera de la tarjeta se corta con «…»** si no cabe junto al estado, y va sin la forma legal (`lib/razon-social.ts`). El nombre
   entero está en la Salida y en la ficha, y en el `title`. Para el lector, «Afuera:» sigue delante (`sr-only`).
3. **Lo que no se escribe:** «Anotada», «Alcanza», «Avío», el consumo por prenda y la tarifa en la tarjeta del paso. Son lo normal o ya están en
   «Costo» y en la ficha del modelo («Poco texto a la vista», regla 5: lo normal no se escribe).

## Heredado (no lo cambia este PR)

1. El relleno de la tarjeta del paso en escritorio (18 px) y el hueco de sus botones (14 px) salen de la escala de 4 px. Leve; a 375 la tarjeta ya va a 16.
2. El detalle de lo anotado va a 13 px (`--text-xs`, el piso de la escala). Leve; es dato secundario.
3. «En costura · afuera» (el chip de la ficha) queda en 4,39:1 en oscuro. No es concluyente: llega a 5,41 según el fondo. Leve.
4. La entrada del fondo (`marco-lienzo-entra`) dura 1 400 ms. Es del marco, no de esta pantalla.
5. La pantalla sigue separando datos con «·» (ADR-0716): Producción todavía no está en la lista de módulos limpios.

## Sin medir

- `/graficos`: la tarjeta no tiene gráficos.
- Las hojas que se abren desde la tarjeta (Vuelta, Salida, Cambiar quién) no cambian en este PR.
