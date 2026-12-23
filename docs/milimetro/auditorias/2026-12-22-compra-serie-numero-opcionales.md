# Auditoría al milímetro — Apunte de compras ▸ Serie y Número del papel (`/compras/mi-plata/compra`, paso 3) — 2026-12-22, rama `claude/angry-elion-840970`

Medido en local (base del seed, cuenta de líder en Tienda Lima), en el panel del navegador, con los medidores de `/milimetro` (con `foco: true`), `/espacio`,
`/tipografia`, `/color` y `/textos` a 375 px en claro, y las posiciones de los dos campos a 375, 1280 y 1440 px. `/movimiento` y `/graficos` no se corrieron:
la pieza no trae movimiento nuevo ni gráficos.
Resumen: 0 graves y 0 medias abiertas de la pieza; corregida en el camino 1 media (en escritorio «Número · opcional» partía en dos líneas y desalineaba las cajas).

## Pieza (el árbol de `/milimetro`)
Los dos campos que ya estaban (`<CampoGuiado>` + `<CampoTexto caja>`). Cambia su título («· opcional» mientras los dos están vacíos) y cómo se acomodan:
lado a lado si la columna mide 21 rem o más; si no, uno bajo otro. Ninguna pieza nueva, ningún color ni movimiento nuevo.

## Medido
- **Acomodo:** 375 px, columna de 343: 154 + 177, misma altura. 1440 px, columna de 339: 152 + 175, misma altura. 1280 px, columna de 259: uno bajo otro. Sin desborde a 375 ni a 1280.
- **Letra:** título a 16 px, «Sigue» a 13 px (el piso de la escala).
- **Contraste** (calculado sobre el fondo compuesto): «Serie» y «Número» 15.36:1 y «· opcional» 8.48:1, en claro y en oscuro. El medidor de `/color` no midió
  textos en su pasada (los dio por tapados), por eso se calcularon aparte.
- **Foco:** 2 controles, los dos con anillo, ninguno tapado.
- **Estados:** vacíos los dos, la guía dice «puedes seguir así»; con uno solo, el otro pasa a obligatorio y dice su error debajo al guardar.

## No es de esta pieza (ya estaba)
- La ayuda del pie de la guía («Si se lee en el papel, cópiala.») va a 13 px: es el estilo de `<PieGuia>` en todo el ERP.
- A 375 px la bajada «… · paso 3 de 3» se corta y el botón «Paga Compras» ocupa dos líneas.

Capturas: `capturas/2026-12-22-compra-serie-numero-375.jpg`, `capturas/2026-12-22-compra-guardada-sin-numero-375.jpg`.
