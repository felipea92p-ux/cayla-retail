# Auditoría al milímetro — /inventario/movimientos, cajón «Qué pasó» (paso «Se regularizó …») · 2026-11-30 · claude/gracious-williams-ab84bb f37be54a1
Medido: 1440×900 claro quieto y vivo · 375×812 claro · 1440 oscuro     Servidor: http://localhost:3011 (base local)
Resumen: 0 graves · 0 medias · 1 leve (de antes) · 2 decididos a propósito

Pieza auditada: el cajón de un movimiento (`[data-guia="movimientos.cajon"]`) con el paso nuevo que suma `pasoDeRegularizacion`
(`apps/web/lib/movimientos-cajon.ts`). El paso usa la lista que ya existía (`BloquePasos`, `components/CajonMovimiento.tsx`): sin estilos,
colores ni tamaños nuevos. Medidores: milimetro, espacio, tipografia, color, movimiento y textos, con `raiz` en el cajón.

## Graves
Ninguno.

## Medias
Ninguna. El medidor marca «Movimiento anterior» apagado sin motivo a la vista: es la flecha ↑ del pie del cajón en el primer registro
(«1 de 12»), de la pieza `<Cajon>`, y no cambió en este PR.

## Leves
1. Interlineado 1,25 en «piso y almacén juntos» (`span.block.text-sm.leading-tight`, `components/CajonMovimiento.tsx`, bloque «En toda la
   tienda») a 375 px — de antes de este PR — va a /tipografia.

## Decidido a propósito
- Los sellos y trayectos de Movimientos animan 800–900 ms una vez (ADR-0353, lista de excepciones de ADR-0136).
- Los dos rojos en vista son el sello y el ícono de tipos de Movimientos (`movimientos.tipos`), no del cajón.

## Lo medido del paso nuevo
- 375 px: «Se regularizó hoy, a las 09:47» ocupa 281 px de 375, en una línea, sin cortarse; 14 px (`text-detalle`, escalón de ADR-0691).
- Claro y oscuro: 28 textos medidos en el cajón, 0 fallan contraste.
- Espacio: 0 blancos bajo 24 px, 0 valores fuera de escala dentro del cajón.
- Sin «·» ni otro signo: frase con «a las» (ADR-0716; Movimientos está en la lista de módulos limpios y `sin-punto-medio.test.ts` pasa).

## Sin medir
- El foco (`{ foco: true }`): el paso no es un control; el cajón no cambió.
- `graficos`: el cajón no tiene gráficos.
