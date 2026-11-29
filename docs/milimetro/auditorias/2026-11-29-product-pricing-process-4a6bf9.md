# Auditoría al milímetro — Recibir ▸ hoja «Es nueva», paso Precio: «Tiene … (+N %)» y «Sugerido S/ …» · 2026-11-29 · `claude/product-pricing-process-4a6bf9`

Medido en local (base de e2e, cuenta Admin del seed, con un envío de prueba que se borró después) con los medidores de `/milimetro`,
`/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, cargados por `fetch` desde `apps/web/public/__milimetro` (borrados
después), solo sobre la fila nueva (`window.__milimetro.raiz`): a 1440 × 900 en claro y oscuro, a 375 × 812, y en quieto (de fábrica) y
vivo. Lo demás que tocó el PR no cambia nada que se vea fuera de esta fila: el ámbar y «revisar precio» de Contar y Cerrar usan la misma
`LineaMargen` y el mismo texto de antes, solo con otro objetivo.

Resumen: **0 graves · 0 medias · 1 leve** · lo heredado de la hoja, abajo.

## La pieza

- «Tiene Nadie la tiene, En tendencia y Tela que se nota (+9 %)»: `text-detalle` (14 px) en `text-secundario`, la lista con
  `listaDicha()` y la suma entre paréntesis (sin «·», regla «Separar sin punto»), con el `<Ayuda>` del sistema. No es interactiva.
- «Sugerido S/ 67.90»: `btn-cayla btn-sutil btn-chico`, el mismo atajo de «Compré ropa» (una función, una pieza); `aria-pressed` cuando el
  precio escrito es el sugerido, y su `title` dice el objetivo. Solo llena el campo: no guarda.

## Graves

Ninguno. Estados: 0 apagados, 0 ocupados que se pulsan, 0 errores, 0 etiquetas faltantes; foco medido en los 2 controles (`{ foco: true }`),
sin anillo flojo ni tapado. Color: 31 textos y 2 controles en claro y en oscuro, 0 fallan. Blancos: 0 bajo 24 px con mouse y 0 bajo 44 con
dedo (375 px, el «?» y el botón con el área de `tacto.css`; el botón mide 145 × 44). Textos: sin fallas.

## Medias

Ninguna.

## Leves

1. A 375 px la fila mide 15 px más que su caja (328 contra 313) por el área invisible de tacto del «?». No corre de lado (la página mide
   375, igual que la pantalla) y el `<form>` de la hoja ya medía 24 px de más antes de este cambio. — `/espacio`.

## Decidido a propósito

- «Sugerido» en oscuro sale «no concluyente» para el medidor de color porque va sobre vidrio: es `btn-sutil`, cuyo contraste mide
  `lib/vidrio-contraste.test.ts`.
- El movimiento de la fila es solo el de sus piezas del sistema (`.mov-boton` del botón, el «?»): la fila no agrega animación propia.

## Heredado de la hoja (no es de este cambio)

- Los pies «El de esta compra.» y «Lo sugirió quien compró.» a 13 px (lectura bajo 14). — `/tipografia`.
- La bajada de la hoja («Chompas · CAYLA. Se crea en el catálogo…») con unas 97 letras por línea a 1440 px. — `/tipografia`.
- `rc-placa-cabeza` con más aire adentro (16 px) que afuera (13 px), y un `gap` de 4.8 px en el contador «Llegaron … de 4». — `/espacio`.
- Detrás de la hoja, Contar anima `width` y `left` en 1200 ms y un punto late con `ease-in-out` (sus filas en ADR-0136 las revisa `/movimiento`).

## Sin medir

- `/graficos`: la pieza no tiene gráficos.
- La propuesta de la IA respondiendo: está apagada en local.
