# Auditoría al milímetro — /cambios y /devoluciones · 2026-12-16 · claude/actualizar-copia-local-9775eb 108b7c63c

Resumen: 0 graves · 3 medias (las tres anteriores a la rama) · 5 leves (1 de esta rama) · 2 decididos a propósito

Medido: 1440×900 claro vivo · 375×812 claro · 1440 oscuro · quieto. Servidor: `http://localhost:3010`, base local con datos inventados.
Vistas: Cambios (lista, prenda, reemplazo, prenda sin reemplazo, confirmación) y Devoluciones (lista, prendas, detalle, confirmación). Nada se
confirmó ni se guardó. Se corrieron los mismos `referencia/medir.js` de las siete skills, inyectados con Playwright; `/graficos` no aplica (no hay
gráficos).

## Lo que salió limpio
- Contraste de texto y de controles: 0 fallas en claro y en oscuro (`/color`).
- Blancos de menos de 24 px (WCAG 2.5.8): 0. Radios invertidos: 0.
- Espaciado de texto (WCAG 1.4.12): 0 recortes y 0 pisadas en las nueve vistas, a 1440 y a 375.
- Foco con teclado: anillo o halo en todos los controles recorridos, incluidas las piezas nuevas (turnos, «Esta no se cambia», «Cambiar
  prendas», «No se lleva otra por esta»), en claro y oscuro.
- Con las animaciones apagadas no se mueve nada.

## Graves
Ninguno.

## Medias (ya estaban antes de esta rama)
1. Los nudos de la tira de pasos miden 34 px de ancho con el dedo — `components/FlujoGuiado.tsx` (`posv-nudo`, `h-[34px] w-[34px]`) — medido 34×68 —
   regla 44 px (ADR-0611, mejora 5) — [Norma] WCAG 2.5.5 (AAA) — va a `/espacio`.
2. Los puntos de color del reemplazo se dibujan de 40 px — `components/CambioReemplazo.tsx` (`h-10 w-10`) — regla: los puntos de color se dibujan de
   44 (Felipe 2026-11-16) — va a `/espacio`.
3. «Sin documento sale a «Cliente varios»» se lee a 13 px — `components/cambios-documentos/ComprobantesDelCambio.tsx` — regla: lo que se lee no baja
   de 14 (ADR-0358, «La letra de lectura») — va a `/tipografia`.

## Leves
1. **De esta rama:** la balanza compacta usa `gap: 14px` (fuera de la escala de 4) — `app/estilos/vidrio/posventa.css`.
2. El botón del paso dice solo «Continuar» (`/textos`, genérico).
3. El título del detalle de Devoluciones tiene interlineado 1,33 en celular.
4. Una línea de la confirmación de Devoluciones pasa de 80 caracteres (≈91) en escritorio.
5. En tres bloques el aire de adentro es mayor que el de afuera (lista de Cambios, «Impacto» y «Venta»).

## Decidido a propósito
- La aguja y el hilo de la tira de pasos se mueven en bucle y duran más de 500 ms, igual que el anillo de «Lo que revisa el sistema»
  (ADR-0123).
- Los pasos a los que todavía no se llega están apagados; su nombre accesible dice «pendiente».

## Marcado por un medidor y descartado al comprobarlo
- «No se lleva otra por esta» mide 24 px según `/espacio`: con toques reales a 375 px responde en el centro y 8 px arriba y abajo, y cambia la
  marca una sola vez (la etiqueta lleva `area-dedo`).
- «Lo que el cliente cuente» sin anillo: al enfocarlo, su borde pasa a tinta y aparece el halo de campo.
- «Con defecto o uso…» en dos líneas es una tarjeta de opción con descripción, no el rótulo de un botón.

## Sin medir
- El ticket de «Cambio registrado» y la devolución enviada (exigen guardar).
- La cámara del celular y la guía interactiva.
- El foco con teclado de la hoja de anular una venta.
