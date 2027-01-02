# Auditoría al milímetro — Finanzas, el aviso «Finanzas está ocupada» · 2026-12-30 · rama `claude/consultas-eficientes`

Medido: 1440 × 900 claro · 1440 oscuro · 375 × 812 claro (con dedo), en Balance, Resumen y Ganancias y pérdidas con el cupo en pausa, con los
medidores de `.claude/skills/*/referencia/medir.js`. Servidor: `next dev` con la base local. La skill no estaba cargada en la sesión: se siguió su
`SKILL.md` a mano, con sus mismos medidores.
Resumen: 0 graves · 0 medias · 0 leves · 1 decidido a propósito.

**Qué cambia:** un texto. Cuando la base rechaza una lectura pesada por ocupada (ADR-0786), el aviso que ya existía (`aviso-linea`,
`role="alert"`) dice «Finanzas está ocupada. Reintenta en un momento.» en vez de «No se pudo leer…». Ni pieza nueva, ni medidas, ni colores.

| Qué | Medida |
|---|---|
| Letra del aviso | 14 px, en la escala |
| Contraste del texto, en claro y en oscuro (53 textos de la pantalla) | 0 bajo 4.5:1 |
| Veces que sale la frase por pantalla | 1 (Balance, Resumen, Ganancias y pérdidas, Flujo) |
| Desborde a 375 px | 0 px; el aviso parte en dos líneas |
| Movimiento | 0 animaciones |
| Textos | sin fallas medibles |

## Decidido a propósito
- La frase nombra a Finanzas aunque el cupo vale para toda lectura pesada: hoy solo piden turno lecturas de Finanzas. Cuando otra pantalla pida
  turno, su frase se decide ahí.

## Para mirar, sin severidad
- En oscuro, ocho textos de la pantalla pasan la norma y quedan justos en la segunda medida (APCA). Ninguno es el aviso; ya estaban.
- El medidor de espacio marca valores fuera de escala dentro de piezas ya decididas de la pantalla. El aviso no añade ninguno.

## Sin medir
- Un lector de pantalla de verdad. El aviso lleva `role="alert"`.
- Patrimonio con datos: en la base local corta antes («Faltan los saldos de arranque»). Su aviso de «no se pudo comprobar si el Balance cuadra» no
  cambió.

Capturas: `capturas/2026-12-30-finanzas-ocupada-1440.png`, `capturas/2026-12-30-finanzas-ocupada-1440-oscuro.png` y
`capturas/2026-12-30-finanzas-ocupada-375.png`.
