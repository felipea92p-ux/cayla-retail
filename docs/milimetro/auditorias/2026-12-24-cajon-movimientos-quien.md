# Auditoría al milímetro — /inventario/movimientos ▸ cajón del detalle, renglón «Quién» · 2026-12-24 · rama `claude/apartados-automaticos-con-firma-0d23d4`

Medido: 1440 × 900 claro y oscuro, 375 × 812 claro, quieto. La pantalla real en `next dev` contra una base local propia con tres casos armados por su camino de verdad: un apartado vencido que soltó el trabajo de la madrugada, un pedido web que se anuló solo por falta de pago y un apartado que alguien soltó desde una terminal sin elegir responsable.

Resumen: 0 graves · 0 medias · 1 leve (ya estaba).

**Qué cambió:** el renglón «Quién» ya no desaparece. Dice el nombre de la persona, «Automático» (lo hizo el sistema solo) o «Sin responsable» (nadie firmó y nadie lo declaró). Es la misma lista de «Dónde / Quién» de antes, sin piezas nuevas ni estilos nuevos.

| Qué | Medida |
|---|---|
| Letra | 14 px sobre 21, los dos renglones |
| Contraste | 15 textos medidos en claro y 15 en oscuro, 0 fallan |
| Alineación | «Dónde» y «Quién» en la misma columna de 64 px; el valor empieza a 12 px |
| Desborde | ninguno, ni de la página ni del cajón, a 1440 y a 375 px |
| Con el dedo | 0 blancos bajo 44 px a 375 px |
| Color y movimiento | nada nuevo; el estado lo dice la palabra, no un color |
| Texto | «Automático» y «Sin responsable» salen iguales en el cajón y en la columna «Quién» del Excel |

## Leves
1. La frase de la cifra («prenda liberada: vuelve a estar a la venta») en dos líneas va a 1,38 de interlineado a 375 px, y lo cómodo es 1,4 — `CajonMovimiento.tsx`, `Hero` — [Práctica]. Ya estaba; no se tocó.

## Decidido a propósito
- «Quién» sale siempre, también cuando no hay nombre: un renglón que falta no se nota, y es justo lo que hay que ver (ADR-0776).

## Sin medir
El foco (no se tocó ningún control), Safari y un celular de verdad.
