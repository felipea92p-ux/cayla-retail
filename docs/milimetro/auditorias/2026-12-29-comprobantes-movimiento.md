# Auditoría al milímetro — Compras ▸ Por pagar y el detalle de una factura: movimiento · 2026-12-29 · rama `claude/transitions-dev-analysis-bb7d13`

Medido: `next dev` con la base local, en Chromium. 1440 × 900 claro (con foco en Por pagar), 375 × 812 claro, 1440 oscuro y quieto. Medidores de estados, espacio, tipografía, color y movimiento.
Resumen: 0 graves · 1 media de antes, espera a Felipe · 2 leves de antes.

**Qué cambió:** solo el movimiento (ADR-0136, act. 2026-12-29). Medidas, letra, color y textos quedan iguales; no hay botones ni campos nuevos.

| Pieza | Antes | Ahora, medido en pantalla |
|---|---|---|
| Contenido del detalle en cascada | 500 ms, 55 ms entre piezas | 260 ms, 18 ms entre piezas: la última termina a los 426 ms |
| Conectores de la línea de tiempo | 1.000 ms y 650 de espera | 480 ms, sin espera |
| Medio de pago (hoja de pago) | 200 ms | 100 ms, `--ease-cayla` |
| Pago nuevo y su tinte | 600 y 1.800 ms | 260 y 480 ms |
| Cifras de Por pagar | contaban en 800 ms | saltan, 600 ms y hasta 130 de espera (excepción) |
| Hito «Pago» al quedar pagada | latido de 500 ms | gira, sube y se pasa, 500 ms (excepción) |
| Quieto | | 0 animaciones de más de 1 ms y ningún dígito viejo a la vista |
| Oscuro | | `tema:auditar` en Por pagar: 0 hallazgos solo en oscuro |
| Desborde | | ninguno a 1440 ni a 375 px |

## Medias (de antes de este cambio)
1. `<BarraAvance>` («Recepción» y «Pago») tarda 760 ms y espera 180, escritos a mano (`app/estilos/avance-anillo-copiar.css`). La comparten muchas pantallas: lo decide Felipe (`docs/backlog/2026-12-29-transitions-dev-analysis.md`).

## Leves (de antes de este cambio)
1. Una frase de «Reparto por tienda» llega a unos 91 caracteres por línea a 1440 px (cómodo: hasta 80).
2. La opción elegida de «Por urgencia / Por proveedor» se separa de su pozo 1,24:1 en claro y 1,65:1 en oscuro.

## Decidido a propósito
- El rebote y el desenfoque de las dos excepciones. Mientras salta, unos 150 ms, el monto no se lee.
- El medidor de color cuenta 19 rojos en Por pagar: es la cifra de «Vencido» partida en dígitos, una sola pieza a la vista.

## Sin medir
- El momento de «Pagada» se vio con las piezas reales y datos inventados, sin registrar un pago en la base local.
- Las filas de Órdenes de compra: la base local no tiene órdenes. Lo cuida la prueba.
- El foco dentro de la hoja del detalle (no cambió), Safari y el equipo de una sede.
