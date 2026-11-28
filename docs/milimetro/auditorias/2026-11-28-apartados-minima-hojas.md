# Auditoría al milímetro — las hojas de Apartados en la «Mínima» · 2026-11-28 · `claude/apartados-minima-hojas`

Medido en local con la página de prueba de la maqueta (datos inventados, una base de mentira: ni producción, ni una sesión, ni la base
compartida; sin imprimir ni abrir WhatsApp), con los medidores de `/milimetro` (y su foco con Tab real), `/espacio`, `/tipografia`,
`/color` y `/textos`, sobre las seis hojas que cambian en ADR-0720 (actividades 8 a 10): «Apartado registrado», «Apartado entregado»,
devolver el adelanto, abonar, cancelar el apartado y «Escribirles a los 3». Anchos y temas: 1440 × 900 en claro y en oscuro; 1024 × 768;
375 × 812 con el dedo.

Resumen: **1 media arreglada · 0 graves ni medias abiertas** · lo heredado, abajo.

## Media (arreglada)

- **Abonar y devolver en el celular:** los cinco medios en una fila cortaban «Efectivo» («Efecti…», `/textos` · `cortados`). Van en tres
  columnas bajo 640 px, como pedía la maqueta (`ModalesApartado.tsx`).

## Foco

Se tocaron con Tab los controles de las seis hojas: todos toman el foco, ninguno queda tapado y el pie de cada hoja queda pegado abajo.

## Decidido a propósito

- **«Escribirles a los 3»:** cada fila deja el estado debajo del nombre cuando no cabe al lado (en el celular, siempre). `/textos` lo cuenta
  como «botón en dos renglones», pero es la fila de una lista, no un botón de acción.
- **El código del apartado y un celular no se parten** al final de un renglón (en las tareas y en el mensaje de WhatsApp).

## Heredado, no tocado

- **El dinero con `money()`** («S/66.00»), como todo el módulo; `/textos` pide `soles`.
- **El aviso de la esquina** (`aviso-det`) y el pie de un combo (`CampoSelect`, «Queda «sin cuenta»…») van a 13 px: piezas del sistema.
- **«Monto del abono»** no lleva borde de control (su caja es la raya de abajo) y los medios de abonar se distinguen solo por color en
  oscuro (1,18:1): pieza de la hoja de abonar de antes.
- **La foto sin foto** y **`<Pestanas>`**, como en la auditoría de Apartar.

## Sin medir

- `pnpm --filter web tema:auditar` y `guias:recorrer`: necesitan la base local con sesión.
- Lo que sale impreso (la constancia, la boleta): no se imprimió nada.

Capturas a 375 px: `capturas/2026-11-28-apartados-minima-hojas/`.
