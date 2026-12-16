# Auditoría al milímetro — /vender, el buscador que filtra las tarjetas · 2026-12-14 · rama `claude/optimistic-wiles-9ada45`

Medido: 1440×900 claro vivo · 375×812 claro · 1440 oscuro · 1440 quieto, buscando «blusa». Raíz: `section[aria-label="Escanear o buscar prendas"]`.
Servidor: página temporal con `PuntoDeVenta` y 16 variantes de ejemplo (sin base: el dev de esta worktree no tiene `.env.local`), borrada antes del commit.
Resumen: 0 graves · 1 media · 0 leves abiertas; 1 grave corregida en el camino; 5 hallazgos de antes de este cambio.

![Buscando «blusa», 1440 claro](capturas/2026-12-14-vender-buscador.png)

## Graves
Ninguna abierta.

Corregida: el texto de una tarjeta sin stock salía bajo 4.5:1 porque la tarjeta entera iba al 55 %: «4 en LIM y 2 en AQP» 2,75:1 (claro) y 3,8:1
(oscuro), «Apartada» 2,33:1, las tallas 2,15:1. Buscando, ahora se apaga solo la foto (`apagaSoloLaFoto`, `TarjetaPrenda.tsx`), como ya se hacía con lo que
está en el almacén. Medido otra vez: ninguno de esos textos falla. `[Norma]` WCAG 1.4.3 → /color.

## Medias
1. «Solo con stock» se apaga mientras se busca y el medidor no le encuentra motivo ligado (`aria-describedby` o `title`). El motivo está a la vista, a su
   derecha («5 prendas, con y sin stock»), pero `<Interruptor>` (`components/ui/campos.tsx`) no recibe un `aria-describedby`. Sumarlo cambia una pieza que
   Dynamic mira: queda para cuando Felipe lo decida. Regla del repo sin prueba (ADR-0611, mejora 4) → /milimetro.

## Decidido a propósito o de antes de este cambio (sin severidad aquí)
- El punto de color elegido «solo lo dice ARIA» (`button.vg-punto`, WCAG 1.4.1): la tarjeta de ADR-0323; no lo toca este cambio.
- «BLUSAS» dentro del ícono sin foto (`MosaicoPrenda`, 9,5 px, 1,4:1) y el nombre del color sobre una foto apagada («Verde» 3,4:1): las mismas piezas de siempre.
- «AGREGAR · NEGRO» cortado y con «·» (`BotonAgregar`): de antes; Vender todavía no está en `sin-punto-medio.test.ts`.
- `S/89.00` según `/textos` (montoMal): sale de `money()`, la regla de todo el ERP.
- Espacio: `columnGap` 14 de `.pv-grilla` y el `mt-auto` del pie: de antes.

## Lo que salió bien
Foco: 25 piezas medidas, ninguna sin anillo ni tapada. Tipografía: ninguna lectura bajo 14 px, cifras tabulares. Celular: ningún blanco bajo 44 px, ancho 375
sin desborde. Quieto: 0 animaciones en bucle.

## Sin medir
- `/graficos`: no hay gráficos.
- `/movimiento` grabando: la entrada de las tarjetas al escribir (`anim-entra`, la misma de siempre) no se grabó.
- Con el catálogo real de TRU (unas 1.500 prendas): ni el tiempo de cada tecla ni la grilla larga.
