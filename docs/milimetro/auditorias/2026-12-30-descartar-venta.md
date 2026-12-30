# Auditoría al milímetro — Vender, el aviso «no pudo subir»: confirmar y fallar el descarte · 2026-12-30 · rama `claude/controles-que-prueban`

Medido: 1440 × 900 claro · 1440 oscuro · 1440 quieto · 375 × 812 claro (con dedo), con los medidores de `.claude/skills/*/referencia/medir.js` sobre la pieza
sola. Servidor: `next dev` con la base local. La skill no estaba cargada en la sesión: se siguió su `SKILL.md` a mano, con sus mismos medidores.
Resumen: 0 graves · 0 medias (1 corregida) · 0 leves · 1 decidido a propósito.

**Qué cambia:** el texto de la confirmación («No entra a la caja ni al stock. Queda anotada en Actividad»), el mensaje si no se pudo anotar, y el estado
«Descartando…». Ni medidas, ni colores, ni botones nuevos.

| Qué | Medida |
|---|---|
| Texto, 4 medidos en claro y en oscuro | 0 bajo 4.5:1 |
| Foco del teclado, 2 controles en tres vistas | 0 sin anillo, 0 tapados |
| Botones con dedo (375 px) | 44 px |
| Espacios y radios | 0 fuera de escala |
| Letra | 13 y 16 px, dentro de la escala |
| Desborde | 0 px |
| Quieto | 0 animaciones |
| Mientras guarda | `aria-busy`, dice «Descartando…», no se puede pulsar dos veces |

## Media, corregida
1. Mientras guardaba, «Sí, descartar» se apagaba sin decir qué hacía. Regla del repo (ADR-0351, estado «loading»). Ahora es `<Boton cargando textoCargando="Descartando…">`.

## Decidido a propósito
- El monto va sin espacio («S/159.80»): lo escribe `money` (`lib/money.ts`) en toda la caja desde V1. El medidor de textos lo marca.

## Para mirar, sin severidad
- En oscuro, dos textos pasan la norma y quedan justos en la segunda medida (APCA). Son `text-tinta/70` y `text-rojo-profundo`, que la pieza ya usaba.
- «Cancelar» se apaga mientras se guarda: es lo que se quiere, dura lo que la respuesta.

## Sin medir
- Un lector de pantalla de verdad. El mensaje de error lleva `role="alert"`.

Capturas: `capturas/2026-12-30-descartar-venta-375.png` y `capturas/2026-12-30-descartar-venta-sin-red-375-oscuro.png`.

Guía de Vender recorrida después del cambio (`guias:recorrer`, 1440 claro y 375 oscuro): 4 pasos en verde, no escribe en la base. No cambia qué explica.
