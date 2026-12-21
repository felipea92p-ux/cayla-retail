# Auditoría al milímetro — «Ajustar stock»: el aviso «Entró por ENV-…» · 2026-12-16 · rama `claude/sweet-yalow-c0b57d`

Pieza: la ya decidida «Avisos y notas» (`<Aviso tono="atencion">`, `.claude/rules/unificar.md`); no se dibuja ninguna pieza nueva. Vista en la planilla de
Existencias (debajo de la tabla) y en la ventana completa «Ajustar inventario» (bajo las tallas).
Medido: 1440×900 claro y 375×812 oscuro con `color/referencia/medir.js` y `milimetro/referencia/medir.js` (raíz en el aviso), y a ojo en 375 claro y oscuro.
Servidor: `next dev` de esta worktree contra la base local, con dos envíos abiertos de prueba.
Resumen: 0 graves · 0 medias · 0 leves del aviso; 1 hallazgo que ya existía, de otra pieza.

![Dos envíos, 375 claro](capturas/2026-12-16-ajustar-aviso-envio-375.jpg)
![La planilla a 1440](capturas/2026-12-16-ajustar-aviso-envio-1440.jpg)

## Lo medido
- Texto: 0 bajo 4.5:1 en claro ni en oscuro. Título y frase a 14 px (el tamaño de la pieza).
- Quieto (lo de fábrica): sin animaciones en bucle. Sin desborde horizontal a 375.
- Las celdas de la planilla no se mueven cuando aparece: va debajo (ADR-0185).
- Con dos envíos los enlaces pasan bajo la frase (a la derecha no caben a 375) con 12 px entre líneas; son `btn-enlace`, que con el dedo `tacto.css` lleva a 44.

## Del sistema, sin tocar
- El paso de cantidad de la planilla: su relleno contra el fondo da 1.09:1 (`controlFalla` del medidor de color), igual que antes de este cambio.

## Sin medir
- `tema:auditar` (no hay escenario registrado para la planilla), el foco del teclado y los medidores de espacio y tipografía.
