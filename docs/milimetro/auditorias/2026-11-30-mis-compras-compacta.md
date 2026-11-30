# Auditoría al milímetro — Compras ▸ Mis compras, versión compacta · 2026-11-30 · `claude/redesign-web-mobile-ui-845ef1`

Medido en local, sin base (servidor del worktree contra `127.0.0.1:9`), sobre una página temporal que dibuja `MesaDeLaRonda` y la cabecera
con datos inventados (los de la captura de Felipe del 30/11 con nombres de personas cambiados, y un caso de 50 movimientos). Medidores de
`/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos`, cargados con Playwright (Chrome sin pantalla): 1440 × 900 claro
y oscuro, 375 × 812 claro, en quieto (de fábrica). Capturas a 375, 1024, 1440 y 1920 px: el cuerpo no se desborda en ninguna.

Resumen: **0 graves · 1 media (arreglada) · 3 leves** · lo heredado, abajo.

## Graves

Ninguno. Contraste: 94 textos medidos en claro y en oscuro, 0 fallan. Blancos: 0 bajo 24 px con mouse. Estados: 0 apagados, 0 ocupados que
se pulsan, 0 errores, 0 etiquetas faltantes. Movimiento: 0 animaciones nuevas, 0 bucles. Cifras: todas con `tabular-nums` y alineadas.

## Media

- **La cabecera de cada día medía 42 px de alto a 375 px** (con el dedo pide 44): `ListaPorDia` · `CabeceraDelDia`. Arreglado con `min-h-11`.

## Leves

- El título de «Lo que sigue» (serif de 28 px) va con interlineado 1.25: es un título de dos líneas en el celular, a propósito.
- En las filas del celular, los chips de estado quedan más lejos del monto que del texto (proximidad): la fila los pone en su propia línea
  bajo el texto, como la lista de antes.
- El chip pizarra «Compras la revisa» en oscuro da 4.39 a 5.41 según el fondo (no concluyente): es la pieza `<Chip>` de siempre, no cambió.

## Heredado (no lo tocó este cambio)

- `/textos` marca «S/0.00» pegado en la cifra grande de la billetera: son dos piezas (`S/` chico y la cifra en serif), igual que antes.

## Sin medir

- El foco con teclado (`{ foco: true }`) y `/graficos` (no hay gráficos nuevos). La guía interactiva no se recorrió con `guias:recorrer`
  (pide la base con el seed); su huella y su prueba están al día.
