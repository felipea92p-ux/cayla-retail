# Auditoría al milímetro — Compras ▸ Mis compras e Historial de rondas, versión «se entiende a la primera» · 2026-11-30 · `claude/mis-compras-clara`

Medido en local, sin base (servidor del worktree contra `127.0.0.1:9`), sobre una página temporal que dibuja `MesaDeLaRonda`, la cabecera y
`HistorialDeRondas` con datos inventados. Medidores de `/milimetro` (también con `{ foco: true }`), `/espacio`, `/tipografia`, `/color`,
`/movimiento` y `/textos`, cargados con Playwright (Chrome sin pantalla): 1440 × 900 claro y oscuro, 375 × 812 claro, en quieto (de fábrica).
Sigue a `2026-11-30-mis-compras-compacta.md`.

Resumen: **0 graves · 1 media (arreglada) · 3 leves** · lo heredado, abajo.

## Graves

Ninguno. Contraste: 83 textos en Mis compras y 29 en el Historial, en claro y en oscuro: 0 fallan. Foco con teclado: 22 + 7 controles,
todos con anillo y ninguno tapado. Blancos: 0 bajo 24 px con mouse. Estados: 0 apagados, 0 ocupados que se pulsan, 0 errores, 0 etiquetas
faltantes. Movimiento: 0 animaciones, 0 bucles. Cifras: todas con `tabular-nums`, 0 columnas sin alinear, 0 montos que se parten.

## Media

- **El Historial seguía diciendo «Compras revisa»** mientras Mis compras ya dice «En revisión» (`ListaDelDia` · `FilaRondaCorta`, y el paso
  «rondas» de su guía): la misma idea con dos nombres. Arreglado: «En revisión» en los dos.

## Leves

- En las filas del celular, los chips de estado quedan más lejos del monto que del texto (proximidad 51 px adentro, 23 px afuera): la fila
  los pone en su propia línea bajo el texto, a propósito.
- El chip pizarra «En revisión» en oscuro da 4.39 a 5.41 según el fondo (no concluyente): es la pieza `<Chip>` de siempre.
- «Anotar una compra» se parte en tres líneas a 375 px, donde las otras dos acciones van en dos: se lee bien y la tecla mide lo mismo.

## Heredado (no lo tocó este cambio)

- `/textos` marca «S/0.00» pegado en la cifra grande de la billetera: son dos piezas (`S/` chico y la cifra en serif), igual que antes.
- La flecha «Volver» del Historial mide 42 × 42 en el celular (pide 44): es la pieza `<Volver>` de todo el ERP.
- Valores de espacio fuera de la escala (1, 3, 5, 14 y 18 px): todos dentro de piezas decididas (`pildora-cayla`, `btn-cayla`, `barra-avance`, la billetera).

## Sin medir

- `/graficos` (no hay gráficos nuevos). La guía interactiva no se recorrió con `guias:recorrer` (pide la base con el seed); su prueba está al día.
