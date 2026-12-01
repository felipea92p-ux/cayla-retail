# Auditoría al milímetro — Ventas ▸ Apartados sin estante numerado · 2026-11-30 · `claude/apartar-estantes-origen-7efa11`

Medido en local, en un banco Supabase propio con todas las migraciones y `seed.sql`, con la cuenta de prueba del seed. Se hizo un apartado
de verdad desde la pantalla (APT-LIM-0001, cliente inventado) y después, a propósito, se le puso `estante = 'A-01'` en la base para comprobar
que un apartado de antes tampoco lo muestra. Medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos` sobre
`/vender/apartados` ▸ Pendientes: 1440 × 900 claro, 1440 × 900 oscuro (`/milimetro` y `/color`) y 375 × 812 claro (`/milimetro`, `/espacio`,
`/tipografia`), en quieto (de fábrica). Recorrido a ojo: Pendientes (1440 y 375), Entregar (375), el detalle (375), Opciones y
«Apartado registrado».

Resumen: **0 graves · 0 medias · 0 leves** nuevas; el cambio solo quita piezas · lo heredado, abajo.

## Lo que cambió, comprobado

- Pendientes, a 1440 y a 375 px: sin columna ni ficha «Estante», aunque el apartado tenga `A-01` en la base. A 375 px el cuerpo no se desborda.
- Entregar y el detalle: sin «Estante A-01». Opciones: sin «Estante «Apartados»»; el resto de funciones y el texto final («un abono») bien.
- «Apartado registrado»: «Guárdala en «Apartados» del almacén, no en el piso.». En la base, el apartado nuevo nació con `estante` vacío.

## Graves, medias y leves nuevas

Ninguna. Estados: 0 apagados, 0 errores, 0 etiquetas faltantes en los tres tamaños. Blancos: 0 bajo 24 px con mouse, 0 bajo 44 px con el dedo.
Letra: 0 lectura bajo 14 px, 0 cifras sin `tabular-nums`, 0 montos partibles. Movimiento: 0 animaciones, 0 bucles.

## Heredado (no lo trae este cambio)

- `button.interruptor` (Compacta, Letra grande): relleno contra fondo 1.11 en `/color` (la norma pide 3 para un control). Es la pieza de siempre.
- La pestaña elegida («Pendientes») cambia solo de color (gota contra pozo 1.24).
- `/textos` marca «S/75.00» y «S/74.90» como `montoMal` en la barra de la tabla.
- Oscuro: `/color` dio 6 textos bajo 4.5 (cabeceras de la tabla y el marco) al cambiar el tema con `data-tema`; no concluyente, sin `tema:auditar`.

## Sin medir

`tema:auditar`, el foco con `{ foco: true }`, Historial y Entregar a 1440.

Capturas: `capturas/2026-11-30-apartados-sin-estante/`.
